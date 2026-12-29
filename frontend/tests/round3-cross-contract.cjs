// Consume the actual local FastAPI matrix outputs (not hand-written UI fixture responses).
const fs=require('node:fs'), path=require('node:path'), ts=require('typescript'), assert=require('node:assert/strict'), Module=require('module');
const original=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return original.call(this,id.startsWith('@/')?path.join(__dirname,'..',id.slice(2)):id,...args)};
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {hydrateBriefResponse}=require('../lib/samples.ts');
const {computeVerificationSpans,formatFullBriefPlain,formatFullBriefMarkdown}=require('../lib/formatters.ts');
const logs=fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(JSON.parse);
assert.equal(logs.length,50);
let n=0;
for(const row of logs){
 if(row.http===422){assert.equal(row.expected.expected,'reject');console.log('PASS contract',++n,row.case,'validation rejected');continue;}
 assert.equal(row.http,200);
 const b=hydrateBriefResponse(row.output);
 assert.equal(b.confirmed.length,row.output.confirmed.length);
 assert(b.confirmed.every(i=>i.provenance==='source_verified'));
 const spans=computeVerificationSpans(b);
 assert.equal(spans.filter(s=>s.type==='confirmed').length,b.confirmed.length);
 assert.doesNotThrow(()=>formatFullBriefPlain(b));assert.doesNotThrow(()=>formatFullBriefMarkdown(b));
 if(row.expected.checklist)assert.equal(b.checklist[0].verificationStatus,row.expected.checklist);
 console.log('PASS contract',++n,row.case);
}
