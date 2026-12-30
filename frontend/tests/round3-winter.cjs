// Real production UI plus deterministic full-timeline tests of the original winter engine.
// Instrumentation is injected in an isolated test page only; no production test hooks.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dep=process.env.BROWSER_TEST_MODULES||'/tmp/br-browser/node_modules';
const {chromium}=require(path.join(dep,'playwright-core')),binary=require(path.join(dep,'@sparticuz/chromium'));
const url=process.env.BRIEFREADY_TEST_URL||'http://127.0.0.1:3017';
let n=0;
function pass(s){console.log('PASS winter',++n,s)}
(async()=>{
 const browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args.filter(x=>x!=='--single-process'),headless:true});
 try{
  if(!process.argv.includes('--scene-only')){
  const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'no-preference'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  // Reject all off-machine requests even if the entry page changes.
  await page.route('**/*',r=>{const u=new URL(r.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)?r.continue():r.abort()});
  await page.goto(url,{waitUntil:'domcontentloaded'});await page.locator('#entry-textarea').waitFor();
  const snow='#snow-toggle',card='#prompt-sheet-card';
  await page.waitForFunction(()=>document.querySelector('#prompt-snow-physics')?.width>300);
  const pixelHash=()=>page.evaluate(()=>{
    const c=document.querySelector('#prompt-snow-physics'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let count=0,hash=0;for(let i=3;i<a.length;i+=4){if(a[i]){count++;hash=(Math.imul(hash,31)+i+a[i])|0}}
    return {count,hash};
  });
  const first=await pixelHash();await page.waitForTimeout(500);const second=await pixelHash();
  assert(second.count>0&&first.hash!==second.hash,'snow must draw and move');pass('live snow physics canvas draws moving particles');
  const ledge=await page.locator('#prompt-snow-wrap').boundingBox();
  await page.mouse.move(ledge.x+ledge.width*.3,ledge.y-5);
  await page.mouse.down();
  assert.equal(await page.evaluate(()=>document.body.style.cursor),'grabbing');
  await page.mouse.move(ledge.x+ledge.width*.7,ledge.y-5,{steps:12});await page.mouse.up();
  assert.notEqual(await page.evaluate(()=>document.body.style.cursor),'grabbing');
  await page.mouse.move(0,0);pass('interactive snowbank grab, drag and release');
  await page.waitForFunction(()=>document.querySelector('#prompt-sheet-card').classList.contains('is-frosted'),null,{timeout:30000});
  await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('#prompt-characters-layer')).opacity)>.2,null,{timeout:30000});
  const active=await page.evaluate(()=>{
    const c=document.querySelector('#prompt-corner-frost'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    return a.some((v,i)=>i%4===3&&v>0)
  });
  assert(active,'frost must have visible canvas pixels');pass('real idle timer, glacial frost, visible 3D activity');
  await page.locator('#entry-textarea').hover();
  await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('#prompt-characters-layer')).opacity)<.15,null,{timeout:15000});
  await page.locator('#entry-textarea').click();await page.locator('#entry-textarea').fill('Winter test: harmless synthetic prompt.');
  await page.waitForFunction(()=>!document.querySelector('#prompt-sheet-card').classList.contains('is-frosted'));pass('hover fades activity; click/input thaws frost');
  await page.mouse.move(0,0);
  await page.locator(snow).click();await page.waitForFunction(()=>document.body.classList.contains('snow-off'));
  assert.equal(await page.locator(snow).getAttribute('aria-pressed'),'false');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#prompt-snow-physics')).opacity==='0');
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#snow-toggle')?.getAttribute('aria-pressed')==='false');
  await page.locator(snow).click();await page.waitForFunction(()=>!document.body.classList.contains('snow-off'));
  assert.equal(await page.locator(snow).getAttribute('aria-pressed'),'true');pass('winter off/on and saved preference survive reload');
  await page.locator('#theme-toggle').click();await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
  await page.setViewportSize({width:375,height:812});
  // ResizeObserver and the software GPU can take longer than a fixed 500ms.
  // Wait for real viewport containment, not a sleep, and still fail persistent overflow.
  try {
    await page.waitForFunction(()=>{const r=document.querySelector('#prompt-snow-physics').getBoundingClientRect();return document.documentElement.scrollWidth<=innerWidth+1&&r.left>=-1&&r.right<=innerWidth+1},null,{timeout:20000});
  } catch(e) {
    console.error('Mobile overflow diagnostic',await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overs:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>({id:e.id,right:e.getBoundingClientRect().right})).slice(0,12)})));
    throw e;
  }
  await page.waitForFunction(()=>{const c=document.querySelector('#prompt-snow-physics');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)},null,{timeout:15000});pass('dark mode and mobile resize retain snow without horizontal overflow');
  await page.setViewportSize({width:1280,height:800});
  const pip=await page.evaluate(()=>{
    const scarf=document.querySelector('#pet-scarf-tail'),breath=document.querySelector('#pet-breath-puff');
    return {scarf:getComputedStyle(scarf).animationName,breath:getComputedStyle(breath).animationName,gear:getComputedStyle(document.querySelector('#pet-winter-gear')).opacity}
  });
  assert.equal(pip.scarf,'petScarfSway');assert.equal(pip.breath,'petBreathPuff');assert.equal(pip.gear,'1');
  const animationTimes=()=>page.evaluate(()=>['#pet-scarf-tail','#pet-breath-puff'].map(s=>document.querySelector(s).getAnimations()[0]?.currentTime));
  // Viewport changes can restart CSS animations and headless software rendering
  // can stall a fixed 250 ms sample. Require both actual clocks to advance.
  await page.waitForFunction(()=>['#pet-scarf-tail','#pet-breath-puff'].every(s=>typeof document.querySelector(s).getAnimations()[0]?.currentTime==='number'),null,{timeout:15000});
  const a=await animationTimes();
  await page.waitForFunction(before=>['#pet-scarf-tail','#pet-breath-puff'].every((s,i)=>{
    const t=document.querySelector(s).getAnimations()[0]?.currentTime;
    return typeof t==='number'&&t>before[i];
  }),a,{timeout:15000});
  pass('Pip scarf sway and breath animation clocks advance');
  assert.deepEqual(errors,[]);await page.close();

  const reduced=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
  await reduced.goto(url,{waitUntil:'domcontentloaded'});await reduced.locator('#entry-textarea').waitFor();await reduced.locator('#entry-textarea').fill('Reduced motion input must not activate frost.');await reduced.waitForTimeout(6500);
  assert.equal(await reduced.locator(card).evaluate(e=>e.classList.contains('is-frosted')),false);
  assert(await reduced.locator('#prompt-snow-physics').evaluate(c=>!c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)));
  pass('reduced motion disables snowfall and frost timers after input');
  await reduced.emulateMedia({reducedMotion:'no-preference'});
  await reduced.waitForFunction(()=>{const c=document.querySelector('#prompt-snow-physics');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)},{},{timeout:20000});
  await reduced.emulateMedia({reducedMotion:'reduce'});
  await reduced.waitForFunction(()=>{const c=document.querySelector('#prompt-snow-physics');return !c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0)},{},{timeout:20000});
  pass('live motion preference change restarts and stops snowfall');await reduced.close();
  }
  if(!process.argv.includes('--ui-only')){

  // Real WebGL and Canvas2D, with deterministic simulated 20fps timeline updates.
  // Rasterization is sampled once per activity; all simulation steps still execute.
  const scene=await browser.newPage({viewport:{width:1000,height:650},reducedMotion:'reduce'});
  const sceneErrors=[];scene.on('pageerror',e=>sceneErrors.push(e.message));
  await scene.setContent('<style>#prompt-snow-wrap{position:relative;width:640px;margin:140px auto}#prompt-sheet-card{position:relative;height:260px}#prompt-corner-frost{position:absolute;width:100%;height:100%;inset:0}#prompt-characters-layer{position:absolute;top:-112px;width:100%;height:372px;pointer-events:none}</style><div id="prompt-snow-wrap"><canvas id="prompt-snow-physics"></canvas><div id="prompt-sheet-card"><div id="prompt-input-stage"><textarea id="entry-textarea"></textarea></div><canvas id="prompt-corner-frost"></canvas></div><canvas id="prompt-characters-layer"></canvas></div>');
  await scene.addScriptTag({path:require.resolve('three/build/three.min.js')});
  const original=fs.readFileSync(path.join(__dirname,'../lib/winterEngine.js'),'utf8');
  const anchor='  return function destroyWinterEngine() {';
  assert.equal(original.split(anchor).length,2,'instrumentation anchor changed; update test');
  const probe=`
  window.__winterProbe = {
    activities: ACTIVITIES.slice(),
    run(name) {
      if (!threeReady || !renderer3D) throw Error('WebGL not ready');
      activityDeck=[name];
      persistentMarks=[];activityFx=[];
      isFrosted=true;startFreshActivity(activeActivity);
      if (activeActivity!==name) throw Error('activity selection failed');
      // Isolated software-GPU tests sample character geometry, not shadow quality.
      renderer3D.shadowMap.enabled=false;
      const draw=renderer3D.render.bind(renderer3D);
      // Skip rasterizing non-sampled 2D frames, while all simulation updates still run.
      const methods=['beginPath','moveTo','lineTo','stroke','fill','ellipse','arc','fillRect','clearRect','closePath','save','restore'];
      const originals=Object.fromEntries(methods.map(k=>[k,fCtx[k].bind(fCtx)]));
      for(const k of methods)fCtx[k]=(...args)=>{if(sample)return originals[k](...args)};
      let sample=false,frames=0,peak=0,triangles=0,visiblePixels=0;
      const poses=new Set();
      renderer3D.render=(s,c)=>{
        if (!sample) return;
        draw(s,c);frames++;triangles=Math.max(triangles,renderer3D.info.render.triangles);
        const gl=renderer3D.getContext(),pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
        gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        let count=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>4)count++;
        visiblePixels=Math.max(visiblePixels,count);
      };
      try{
        const duration=ACTIVITY_DURATIONS[name];const total=Math.ceil(duration/.05);
        for(let frame=0;frame<=total;frame++){
          const t=Math.min(duration,frame*.05);
          sample=frame===Math.round(total/2);
          const checkPose=frame%100===0||frame===total;
          if(sample)fCtx.clearRect(0,0,fw,fh);
          renderActivity(name,t,1,frame>total/2,.05);
          peak=Math.max(peak,worldGroup.children.length);
          if(checkPose){
            const pose=[];
            worldGroup.traverse(o=>{
              for(const v of [...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()]){
                if(!Number.isFinite(v))throw Error('non-finite transform in '+name);
                pose.push(Math.round(v*1000));
              }
            });
            poses.add(pose.join(','));
          }
        }
        return {name,duration,frames,peak,triangles,visiblePixels,poses:poses.size};
      }finally{for(const k of methods)fCtx[k]=originals[k];renderer3D.render=draw;isFrosted=false;instantClearFrost();}
    },
    deck() { activityDeck=[];const draws=[];for(let i=0;i<17;i++)draws.push(nextRandomActivity(draws.at(-1)));return draws; }
  };
`;
  const instrumented=original.replace("import * as THREE from 'three';","").replace('export function mountWinterPromptEngine','function mountWinterPromptEngine').replace(anchor,probe+anchor);
  await scene.addScriptTag({content:'let qaSeed=7919;Math.random=()=>{qaSeed=(Math.imul(qaSeed,1664525)+1013904223)>>>0;return qaSeed/4294967296;};\n'+instrumented+'\nwindow.__destroyWinter=mountWinterPromptEngine({getActive:()=>true,getWinterEnabled:()=>true});'});
  const names=await scene.evaluate(()=>window.__winterProbe.activities);
  assert.equal(names.length,16);assert.equal(new Set(names).size,16);
  const deck=await scene.evaluate(()=>window.__winterProbe.deck());assert.equal(new Set(deck.slice(0,16)).size,16);assert.notEqual(deck[15],deck[16]);pass('16-activity shuffled deck, no immediate repeat');
  for(const name of names){
    const r=await scene.evaluate(name=>window.__winterProbe.run(name),name);
    assert(r.frames===1&&r.peak>0&&r.triangles>0&&r.visiblePixels>0&&r.poses>1,JSON.stringify(r));
    pass(name+' — full timeline, finite transforms, changing pose and WebGL pixels '+JSON.stringify(r));
  }
  await scene.evaluate(()=>window.__destroyWinter());assert.deepEqual(sceneErrors,[]);
  pass('isolated winter engine cleanup and no runtime exceptions');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
