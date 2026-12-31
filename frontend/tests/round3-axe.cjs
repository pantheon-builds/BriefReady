const path=require('node:path'),dep=process.env.BROWSER_TEST_MODULES||'/tmp/br-browser/node_modules';
const {chromium}=require(path.join(dep,'playwright-core')),binary=require(path.join(dep,'@sparticuz/chromium')),assert=require('node:assert/strict');
const fixture=require('./fixtures/railway-round3-synthetic.json')['explicit correction'];
(async()=>{
 const b=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args.filter(x=>x!=='--single-process'),headless:true});
 const p=await b.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 await p.route((process.env.BRIEFREADY_TEST_API||'http://127.0.0.1:8765')+'/**',async r=>{const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'GET,POST,OPTIONS'};if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});return r.fulfill({status:200,headers,json:r.request().url().endsWith('/health')?{status:'ok'}:fixture})});
 await p.goto((process.env.BRIEFREADY_TEST_URL||'http://127.0.0.1:3017'),{waitUntil:'domcontentloaded',timeout:180000});await p.locator('#entry-textarea').waitFor({timeout:180000});
 let bad=0;async function scan(title){
   // Fresh scanner per view avoids stale computed styles after theme switches.
   // Wait for two paints and fonts; all serious/critical rules remain enabled.
   await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));delete window.axe;});
   await p.addScriptTag({path:path.join(dep,'axe-core','axe.min.js')});
   const result=await p.evaluate(async()=>await window.axe.run());const v=result.violations.filter(v=>['critical','serious'].includes(v.impact));bad+=v.length;console.log(title,JSON.stringify(v.map(x=>({id:x.id,nodes:x.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))));}
 await scan('entry');await p.locator('#entry-textarea').fill('Build a website with contact form. Budget ₹18k. Actually budget ₹12k instead.');await p.locator('#verify-btn').click();await p.getByText('Scope readiness',{exact:true}).waitFor({timeout:90000});await scan('studio light');
 await p.locator('#theme-toggle').click();
 await p.waitForFunction(()=>document.documentElement.classList.contains('dark')&&getComputedStyle(document.querySelector('#studio-tab-brief > span:first-child')).color==='rgb(246, 246, 247)'&&getComputedStyle(document.querySelector('#stage-studio h1')).color==='rgb(246, 246, 247)');
 await p.waitForTimeout(600);await scan('studio dark');
 await p.getByRole('button',{name:'More copy and share options'}).click();await p.getByRole('menuitem',{name:/Share to Slack \/ Notion/}).click();await scan('team export dialog');await p.keyboard.press('Escape');
 await p.getByRole('button',{name:'Saved briefs'}).click();await scan('encrypted history dialog');await p.keyboard.press('Escape');
 await b.close();assert.equal(bad,0,'serious violations remain');
})().catch(e=>{console.error(e);process.exit(1)});
