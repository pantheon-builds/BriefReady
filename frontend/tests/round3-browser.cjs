// Run in a real browser against a local app built with NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8765.
// External test dependencies are optional, installed outside the project.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dep=process.env.BROWSER_TEST_MODULES||'/tmp/br-browser/node_modules';
const {chromium}=require(path.join(dep,'playwright-core'));
const binary=require(path.join(dep,'@sparticuz/chromium'));
const fixture=require('./fixtures/railway-round3-synthetic.json')['explicit correction'];
const url=process.env.BRIEFREADY_TEST_URL||'http://127.0.0.1:3017';
const api=process.env.BRIEFREADY_TEST_API||'http://127.0.0.1:8765';
let count=0;
function pass(name){console.log('PASS browser',++count,name);}
(async()=>{
 const browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args.filter(x=>x!=='--single-process'),headless:true});
 const ctx=await browser.newContext({viewport:{width:1440,height:900},permissions:['clipboard-read','clipboard-write'],reducedMotion:'reduce',acceptDownloads:true});
 const page=await ctx.newPage();const errors=[],requests=[];page.on('pageerror',e=>{errors.push(e.message);console.log('PAGE ERROR',e.message)});
 page.on('dialog',d=>d.accept());
 await page.route(api+'/**',async route=>{
   const req=route.request(),url=req.url(),method=req.method();
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'};
   if(method==='OPTIONS')return route.fulfill({status:204,headers});
   if(url.endsWith('/health'))return route.fulfill({status:200,headers,body:'{"status":"ok"}'});
   const p=req.postDataJSON();requests.push({url,p});
   if(url.endsWith('/parse-whatsapp')){
     assert(!p.text.includes('qa@example.com'));assert(p.text.includes('[EMAIL_1]'));
     return route.fulfill({status:200,headers,json:{date_order:'DMY',dropped_system_lines:0,messages:[{id:'m001',sender:'client',speaker:'Client',text:'Build a contact form; email [EMAIL_1]'}, {id:'m002',sender:'freelancer',speaker:'Me',text:'I can deliver next week'}]}});
   }
   if(url.endsWith('/extract')){
     if(p.messages){assert.equal(p.messages[1].sender,'freelancer');assert(p.messages[0].text.includes('[EMAIL_1]'));const msg=p.messages[0],quote='Build a contact form';return route.fulfill({status:200,headers,json:{...fixture,original_request:p.messages.map(m=>m.text).join('\n'),messages:p.messages,confirmed:[{id:'req_1',text:'Build a contact form',quote,span:{message_id:msg.id,utf16_start:0,utf16_end:quote.length,start:0,end:quote.length}}],conflicts:[],readiness:{...fixture.readiness,score:55},checklist:[]}})}
     return route.fulfill({status:200,headers,json:fixture});
   }
   return route.fulfill({status:404,headers,json:{}});
 });
 const entryResponse=await page.goto(url,{waitUntil:'domcontentloaded',timeout:120000});
 assert.equal(entryResponse.headers()['x-content-type-options'],'nosniff');assert.equal(entryResponse.headers()['referrer-policy'],'no-referrer');pass('privacy and MIME security response headers');
 await page.locator('#entry-textarea').waitFor({timeout:120000});
 await page.locator('#entry-textarea').fill('Build a website with contact form. Budget ₹18k.\nActually budget ₹12k instead. No payment integration.');
 await page.locator('#verify-btn').click();
 await page.getByText('Scope readiness',{exact:true}).waitFor({timeout:90000});
 assert(await page.locator('.quote-chip').count()>=1);assert(await page.getByText('Updated later in chat',{exact:true}).count()>=1);pass('desktop extraction, verified source, correction, readiness');
 await page.locator('.quote-chip').first().click();assert(await page.locator('mark.is-pinned').count()>=1);pass('desktop source-inspector linkage');
 assert(await page.locator('[contenteditable="plaintext-only"]').count()>0);pass('editable requirements accept plain text only');
 await page.getByRole('button',{name:'More copy and share options'}).click();await page.getByRole('menuitem',{name:/Share to Slack \/ Notion/}).click();
 await page.getByRole('dialog',{name:'Share to Slack or Notion'}).waitFor();await page.getByRole('button',{name:'Copy for Slack'}).click();await page.getByText('Copied for Slack.').waitFor();await page.getByRole('button',{name:'Notion',exact:true}).click();const download=page.waitForEvent('download');await page.getByRole('button',{name:'Download .md'}).click();assert.equal((await download).suggestedFilename(),'BriefReady-brief.md');pass('Slack copy, Notion Markdown download');
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'Saved briefs'}).click();await page.getByLabel('Password (12+ characters)').fill('correct horse local passphrase');await page.getByRole('button',{name:'Save current'}).click();await page.getByText('Brief locked and saved on this device (contacts hidden).').waitFor();const data=await page.evaluate(()=>localStorage.getItem('briefready_encrypted_history_v1'));assert(!data.includes('Website Build'));assert(data.includes('ciphertext'));pass('browser encrypted local history');
 await page.keyboard.press('Escape');await page.locator('#new-brief-btn').click();await page.locator('#entry-textarea').waitFor();
 await page.getByRole('button',{name:'Saved briefs'}).click();await page.getByLabel('Password (12+ characters)').fill('correct horse local passphrase');await page.getByRole('button',{name:'Open',exact:true}).click();await page.getByText('Scope readiness',{exact:true}).waitFor();pass('restore encrypted brief');
 await page.getByRole('button',{name:'More copy and share options'}).click();await page.getByRole('menuitem',{name:/Preview WhatsApp \/ Email/}).click();await page.getByRole('dialog',{name:'Formatted Output Preview'}).waitFor();await page.getByRole('radio',{name:'Firm Scope-Lock'}).click();assert(await page.getByText('Work starts only after outstanding decisions are confirmed.',{exact:false}).count());await page.keyboard.press('Escape');pass('tone composer and Escape');
 await page.setViewportSize({width:375,height:812});await page.locator('.quote-chip').first().click();await page.getByRole('dialog',{name:'Matched quote in chat'}).waitFor();await page.keyboard.press('Escape');await page.waitForTimeout(250);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));pass('375px source sheet and horizontal overflow');
 await page.setViewportSize({width:768,height:1024});await page.waitForTimeout(200);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));pass('768px horizontal overflow');
 await page.setViewportSize({width:1440,height:900});await page.locator('#theme-toggle').click();await page.locator('#snow-toggle').click();await page.locator('#theme-toggle').click();await page.locator('#snow-toggle').click();pass('theme and winter controls smoke');
 await page.locator('#new-brief-btn').click();await page.locator('#entry-textarea').waitFor();await page.getByRole('button',{name:'Upload WhatsApp'}).click();
 await page.getByLabel('Choose WhatsApp chat export file').setInputFiles({name:'sample.txt',mimeType:'text/plain',buffer:Buffer.from('29/12/26, 10:30 am - Client: Build a contact form; email qa@example.com\n29/12/26, 10:31 am - Me: I can deliver next week')});
 await page.getByRole('button',{name:'Add to brief'}).click();await page.getByPlaceholder('e.g., Ekansh').fill('Me');await page.locator('#verify-btn').click();await page.getByText('Scope readiness',{exact:true}).waitFor();assert(requests.some(r=>r.url.endsWith('/parse-whatsapp')));assert(requests.every(r=>!JSON.stringify(r.p).includes('qa@example.com')));pass('file import, masked parser then structured extraction');
 await page.getByRole('button',{name:'Reveal',exact:true}).click();await page.getByRole('button',{name:'Show original details'}).click();await page.getByText('qa@example.com',{exact:false}).filter({visible:true}).first().waitFor();await page.getByRole('button',{name:'Hide details'}).click();assert.equal(await page.getByText('qa@example.com',{exact:false}).filter({visible:true}).count(),0);await page.keyboard.press('Escape');pass('local PII reveal and hide without network');
 await page.addScriptTag({path:path.join(dep,'axe-core','axe.min.js')});const report=await page.evaluate(async()=>await window.axe.run());console.log('AXE',JSON.stringify(report.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))));assert(!report.violations.some(v=>['critical','serious'].includes(v.impact)),'serious axe violations remain');
 const pdfPath=path.join(process.env.BRIEFREADY_QA_OUTPUT||require('node:os').tmpdir(),'br-round3-signoff.pdf');await page.emulateMedia({media:'print'});await page.pdf({path:pdfPath,format:'A4'});assert(fs.statSync(pdfPath).size>1000);pass('PDF rendering');
 assert.deepEqual(errors,[]);pass('no browser runtime errors');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
