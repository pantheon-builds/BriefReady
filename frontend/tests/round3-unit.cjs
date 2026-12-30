// Run with node tests/round3-unit.cjs. Transpile project TS using the installed compiler.
const ts=require('typescript'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),Module=require('module');
const original=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return original.call(this,id.startsWith('@/')?path.join(__dirname,'..',id.slice(2)):id,...args)};
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {PiiVault}=require('../lib/piiShield.ts');
const {hydrateBriefResponse}=require('../lib/samples.ts');
const {computeVerificationSpans,formatFullBriefPlain}=require('../lib/formatters.ts');
let n=0;function test(name,fn){fn();console.log('PASS',++n,name)}
const raw='😀 contact form + contact form';
const base={status:'ok',schema_version:'3.0',title:'Web',original_request:raw,messages:[{id:'m1',sender:'client',text:raw}],confirmed:[{id:'r1',text:'Form 1',quote:'contact form',span:{message_id:'m1',utf16_start:3,utf16_end:15}},{id:'r2',text:'Form 2',quote:'contact form',span:{message_id:'m1',utf16_start:18,utf16_end:30}}],unclear:[],missing:[],checklist:[],questions:[]};
test('email, UPI, Indian phone mask',()=>{let r=new PiiVault().mask('a@example.com X@okaxis demo@okaxis +91 98765 43210');assert.equal(r.text,'[EMAIL_1] [UPI_1] [UPI_2] [PHONE_1]')});
test('UPI with sentence punctuation stays masked',()=>{const v=new PiiVault();assert.equal(v.mask('Pay to demo@okaxis. Then demo@okaxis, please.').text,'Pay to [UPI_1]. Then [UPI_1], please.');assert.equal(new PiiVault().mask('dev@okaxis-example.com').text,'[EMAIL_1]')});
test('stable phone alias and repeated email',()=>{let v=new PiiVault();assert.equal(v.mask('9876543210 +91 98765 43210').text,'[PHONE_1] [PHONE_1]');assert.equal(v.mask('A@X.COM a@x.com').text,'[EMAIL_1] [EMAIL_1]')});
test('currency not masked',()=>assert.equal(new PiiVault().mask('₹9876543210 INR 9876543210').text,'₹9876543210 INR 9876543210'));
test('literal tokens reserved',()=>assert.equal(new PiiVault().mask('[EMAIL_1] a@example.com').text,'[EMAIL_1] [EMAIL_2]'));
test('distinct UTF16 repeated quote spans',()=>{let b=hydrateBriefResponse(base);let spans=computeVerificationSpans(b);assert.equal(spans.length,2);assert.notEqual(spans[0].start,spans[1].start);assert.equal(spans[1].key,'r2')});
test('invalid span not verified',()=>{let b=hydrateBriefResponse({...base,confirmed:[{...base.confirmed[0],span:{message_id:'m1',utf16_start:0,utf16_end:12}}]});assert.equal(b.confirmed[0].provenance,'system_suggested');assert.equal(computeVerificationSpans(b).length,0)});
test('manual edit not exported as verified',()=>{let b=hydrateBriefResponse(base);b.confirmed[0].provenance='user_edited';assert.equal(computeVerificationSpans(b).length,1);let s=formatFullBriefPlain(b);assert(!s.split('MANUAL / UNVERIFIED')[0].includes('Form 1'));assert(s.includes('Edited by you'))});
test('legacy duplicate not verified',()=>{let b=hydrateBriefResponse({...base,schema_version:undefined});assert(b.confirmed.every(x=>x.provenance==='system_suggested'))});
test('unresolved conflict caps exported readiness',()=>{let b=hydrateBriefResponse({...base,readiness:{score:95,blockers:[]},conflicts:[{topic:'budget',status:'unresolved',summary:'Conflict',statements:[]}]});assert(formatFullBriefPlain(b).includes('69%'))});
test('local edit makes readiness stale',()=>{let b=hydrateBriefResponse({...base,readiness:{score:100,blockers:[]}});b.locallyEdited=true;assert(!formatFullBriefPlain(b).includes('100%'))});
const live=require('./fixtures/railway-round3-synthetic.json');
for(const [name,response] of Object.entries(live))test('Railway fixture: '+name,()=>{const b=hydrateBriefResponse(response);assert.equal(b.schema_version,'3.0');assert.equal(b.confirmed.filter(c=>c.provenance==='source_verified').length,b.confirmed.length);assert.doesNotThrow(()=>formatFullBriefPlain(b));if(response.status==='fallback')assert.equal(b.confirmed.length,0);if(name==='explicit correction')assert.equal(b.conflicts[0].status,'superseded')});
(async()=>{
 process.env.NEXT_PUBLIC_API_BASE_URL='https://example.test';
 const {extractBrief}=require('../lib/api.ts');
 for(const code of [429,500,504]){
  global.fetch=async()=>({ok:false,status:code});
  await assert.rejects(()=>extractBrief('Build a website with a form'),e=>e.status===code);
  console.log('PASS',++n,'typed HTTP '+code);
 }
 global.fetch=async(_url,options)=>{let req=JSON.parse(options.body);assert.equal(req.messages.length,2);assert(!('request_text' in req));assert.equal(req.rubric_override,'web');return {ok:true,json:async()=>live['explicit correction']}};
 const result=await extractBrief('Build a website with a form',{messages:[{sender:'client',text:'Build a website with a form'},{sender:'client',text:'Budget is INR 12000'}],rubricOverride:'web',maskEnabled:true});
 assert.equal(result.brief.schema_version,'3.0');assert(result.brief.maskEnabled);console.log('PASS',++n,'multi-message request + rubric contract');
 global.fetch=async()=>({ok:true,json:async()=>({status:'ok'})});await assert.rejects(()=>extractBrief('Build a website with a form'),/Invalid extraction response/);console.log('PASS',++n,'malformed response rejected');
 const safe=await extractBrief('Build a website with a form',{forceFallback:true});assert.equal(safe.brief.confirmed.length,0);assert(safe.usedFallback);console.log('PASS',++n,'safe fallback zero confirmed');
})().catch(e=>{console.error(e);process.exitCode=1});
test('invalid linked requirement downgrades v3 checklist',()=>{let b=hydrateBriefResponse({...base,checklist:[{id:'k1',text:'Invented task',status:'confirmed',linked_requirement_ids:['not-existing']}]});assert.equal(b.checklist[0].verificationStatus,'to_be_confirmed')});
