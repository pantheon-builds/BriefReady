// Real browser-to-loopback API. No network interception. See backend/tests/local_qa_server.py.
const path=require('node:path'),assert=require('node:assert/strict');
const dep=process.env.BROWSER_TEST_MODULES||'/tmp/br-browser/node_modules';
const {chromium}=require(path.join(dep,'playwright-core')),binary=require(path.join(dep,'@sparticuz/chromium'));
(async()=>{
const b=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args.filter(x=>x!=='--single-process'),headless:true});
try{
const p=await b.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
const errors=[],calls=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(r.url().includes('127.0.0.1:8765/api/'))calls.push({url:r.url(),payload:r.postDataJSON()})});p.on('dialog',d=>d.accept());
await p.goto('http://127.0.0.1:3017',{waitUntil:'domcontentloaded',timeout:120000});
await p.locator('#entry-textarea').fill('QA fixture: Build a contact form. Budget ₹18k. Actually make it ₹12k instead.');
await p.locator('#verify-btn').click();await p.getByText('Scope readiness',{exact:true}).waitFor({timeout:90000});
assert(await p.locator('.quote-chip').count()>=1);await p.locator('.quote-chip').first().click();assert(await p.locator('mark.is-pinned').count());
assert(await p.getByText('Explicit correction',{exact:true}).count());
console.log('PASS local HTTP verified extraction, correction, evidence');
await p.locator('#new-brief-btn').click();await p.locator('#entry-textarea').waitFor();
await p.getByRole('button',{name:'Import WhatsApp .txt / .zip'}).click();
await p.getByLabel('Chat export').setInputFiles({name:'qa.txt',mimeType:'text/plain',buffer:Buffer.from('29/12/26, 10:30 am - Client: QA fixture: Build a contact form. Email qa@example.com\n29/12/26, 10:31 am - Me: I can deliver next week')});
await p.getByRole('button',{name:'Use reviewed excerpt'}).click();await p.getByPlaceholder('Name in exported chat').fill('Me');await p.locator('#verify-btn').click();await p.getByText('Scope readiness',{exact:true}).waitFor({timeout:90000});
assert(calls.some(c=>c.url.endsWith('/parse-whatsapp')));
assert(calls.every(r=>!JSON.stringify(r.payload).includes('qa@example.com')));
assert(calls.some(c=>c.url.endsWith('/extract')&&c.payload.messages?.some(m=>m.sender==='freelancer')));
console.log('PASS local HTTP real WhatsApp parser, masked multi-message extract');
await p.locator('#new-brief-btn').click();await p.locator('#entry-textarea').waitFor();
await p.locator('#entry-textarea').fill('Build a logo and brand guidelines for a small business.');
await p.locator('#verify-btn').click();await p.getByText('Fallback mode:',{exact:true}).waitFor({timeout:90000});
assert.equal(await p.locator('.quote-chip').count(),0);console.log('PASS local HTTP missing-key safe fallback');
assert.deepEqual(errors,[]);console.log('PASS zero browser runtime errors');
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
