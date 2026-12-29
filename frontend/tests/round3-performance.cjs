// Compare actual canvas work in a production build; never contact an AI provider.
// --measure prints baseline metrics without asserting optimization-specific thresholds.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const dep = process.env.BROWSER_TEST_MODULES || '/tmp/br-browser/node_modules';
const {chromium} = require(path.join(dep, 'playwright-core'));
const binary = require(path.join(dep, '@sparticuz/chromium'));
const fixture = require('./fixtures/railway-round3-synthetic.json')['explicit correction'];
const url = process.env.BRIEFREADY_TEST_URL || 'http://127.0.0.1:3017';
const api = process.env.BRIEFREADY_TEST_API || 'http://127.0.0.1:8765';
const ids = ['prompt-snow-physics', 'prompt-corner-frost', 'luma-canvas'];
const measureOnly = process.argv.includes('--measure');
const manifestPath = path.join(__dirname,'../.next/react-loadable-manifest.json');
const dynamicChunks = measureOnly ? [] : Object.entries(JSON.parse(fs.readFileSync(manifestPath,'utf8')))
  .filter(([key])=>key.includes('WinterPromptOverlay')&&key.includes('winterEngine'))
  .flatMap(([,entry])=>entry.files.filter(f=>f.endsWith('.js')));
if(!measureOnly) assert(dynamicChunks.length>0,'winter engine must have a separate dynamic chunk');
const winterRequests = new WeakMap();
(async () => {
  const browser = await chromium.launch({executablePath: await binary.executablePath(), args: binary.args.filter(x=>x!=='--single-process'),headless:true});
  const errors = [], external = [], metrics = {};
  async function open(reducedMotion='no-preference', savedOff=false) {
    const page = await browser.newPage({viewport:{width:1280,height:800},reducedMotion});
    page.on('pageerror', e=>errors.push(e.message));
    const loaded = new Set();
    winterRequests.set(page,loaded);
    page.on('request', req=>{
      const pathname=new URL(req.url()).pathname;
      for(const chunk of dynamicChunks) if(pathname.endsWith('/'+chunk))loaded.add(chunk);
    });
    await page.addInitScript(({savedOff, ids})=>{
      if(savedOff) localStorage.setItem('briefready_winter','off');
      window.__perf={counts:Object.fromEntries(ids.map(id=>[id,0])),webgl:0};
      const clear=CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect=function(...args) {
        if(ids.includes(this.canvas.id)) window.__perf.counts[this.canvas.id]++;
        return clear.apply(this,args);
      };
      const context=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args) {
        if(this.id==='prompt-characters-layer' && type.startsWith('webgl')) window.__perf.webgl++;
        return context.call(this,type,...args);
      };
    },{savedOff,ids});
    await page.route('**/*', route=>{
      const req=route.request(), target=new URL(req.url());
      if(req.url().startsWith(api+'/')) {
        const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
        if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
        return route.fulfill({status:200,headers,json:target.pathname.endsWith('/health')?{status:'ok'}:fixture});
      }
      if(target.origin===new URL(url).origin)return route.continue();
      external.push(req.url());return route.abort();
    });
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.locator('#entry-textarea').waitFor();
    return page;
  }
  async function sample(page, expectActive=false) {
    await page.waitForTimeout(500);
    const before=await page.evaluate(()=>({...window.__perf.counts}));
    await page.waitForTimeout(1000);
    // Headless software rendering may deliver fewer than one frame/sec when
    // the runner is busy. Wait for real frame progress, not a fixed FPS.
    if(expectActive) await page.waitForFunction(previous=>window.__perf.counts['prompt-snow-physics']>previous,before[ids[0]],{timeout:20000});
    const after=await page.evaluate(()=>({...window.__perf.counts}));
    return Object.fromEntries(ids.map(id=>[id,after[id]-before[id]]));
  }
  const snapshot=page=>page.evaluate(()=>({webgl:window.__perf.webgl,jsRequests:performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.js')).length}));
  const waitActive=page=>page.waitForFunction(()=>window.__perf.counts['prompt-snow-physics']>2,null,{timeout:20000});
  try {
    const page=await open();
    await waitActive(page);
    metrics.active=await sample(page,true);
    await page.locator('#snow-toggle').click();
    await page.waitForFunction(()=>document.body.classList.contains('snow-off'));
    metrics.off=await sample(page);
    await page.locator('#snow-toggle').click();
    await page.waitForFunction(()=>!document.body.classList.contains('snow-off'));
    metrics.resumed=await sample(page,true);
    await page.emulateMedia({reducedMotion:'reduce'});
    metrics.reduced=await sample(page);
    await page.emulateMedia({reducedMotion:'no-preference'});
    metrics.motionResumed=await sample(page,true);
    await page.locator('#entry-textarea').fill('Build a website with contact form. Budget ₹18k. Actually budget ₹12k instead. No payment integration.');
    await page.locator('#verify-btn').click();
    await page.getByText('Scope readiness',{exact:true}).waitFor({timeout:90000});
    metrics.studio=await sample(page);
    await page.locator('#new-brief-btn').click();
    await page.locator('#entry-textarea').waitFor();
    metrics.entryAgain=await sample(page,true);
    await page.close();
    for(const [name,motion,off] of [['startupOff','no-preference',true],['startupReduced','reduce',false]]) {
      const p=await open(motion,off);
      if(off)await p.waitForFunction(()=>document.body.classList.contains('snow-off'));
      metrics[name]={...await sample(p),...await snapshot(p),winterChunkRequests:winterRequests.get(p).size};
      await p.close();
    }
    console.log(JSON.stringify({metrics,errors,external},null,2));
    assert.deepEqual(errors,[]); assert.deepEqual(external,[]);
    if(!measureOnly) {
      for(const state of ['active','resumed','motionResumed','entryAgain']) assert(metrics[state][ids[0]]>0, state+' winter did not run');
      for(const state of ['off','reduced','studio','startupOff','startupReduced']) for(const id of ids.slice(0,2)) assert(metrics[state][id]<=1,state+' '+id+' still working');
      for(const state of ['reduced','studio','startupReduced']) assert(metrics[state][ids[2]]<=1,state+' luma still working');
      for(const state of ['startupOff','startupReduced']) {assert.equal(metrics[state].webgl,0,state+' created a WebGL context');assert.equal(metrics[state].winterChunkRequests,0,state+' fetched deferred winter chunks');}
      console.log('PASS animation performance lifecycle');
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exit(1)});
