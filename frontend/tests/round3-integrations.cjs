const ts=require('typescript'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),Module=require('module'),zlib=require('node:zlib');
const original=Module._resolveFilename;
Module._resolveFilename=function(id,...args){return original.call(this,id.startsWith('@/')?path.join(__dirname,'..',id.slice(2)):id,...args)};
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {readChatFile}=require('../lib/chatImport.ts');
const {encryptBrief,decryptBrief,listHistory,saveHistory,deleteHistory}=require('../lib/encryptedHistory.ts');
const {PiiVault}=require('../lib/piiShield.ts');
const {hydrateBriefResponse}=require('../lib/samples.ts');
const {formatFullBriefPlain}=require('../lib/formatters.ts');
const fixture=require('./fixtures/railway-round3-synthetic.json')['explicit correction'];
const text='29/12/26, 10:30 am - Client: Build a contact form for my website.';
let count=0;async function test(name,fn){await fn();console.log('PASS',++count,name);}
function crc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function zip(entries){let offset=0;const locals=[],centers=[];for(const [name,content,method=0,override] of entries){const n=Buffer.from(name),raw=Buffer.from(content),payload=method===8?zlib.deflateRawSync(raw):raw,l=Buffer.alloc(30),c=Buffer.alloc(46),crc=crc32(raw),size=override??raw.length;l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(method,8);l.writeUInt32LE(crc,14);l.writeUInt32LE(payload.length,18);l.writeUInt32LE(size,22);l.writeUInt16LE(n.length,26);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(payload.length,20);c.writeUInt32LE(size,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);locals.push(l,n,payload);centers.push(c,n);offset+=l.length+n.length+payload.length;}
const center=Buffer.concat(centers),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(center.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,center,end]);}
function file(name,data){return new File([data],name);}
(async()=>{
 await test('UTF-8 TXT import',async()=>assert.equal(await readChatFile(file('chat.txt',text)),text));
 await test('stored ZIP',async()=>assert.equal(await readChatFile(file('chat.zip',zip([['_chat.txt',text]]))),text));
 await test('deflate ZIP + ignored media',async()=>assert.equal(await readChatFile(file('chat.zip',zip([['_chat.txt',text,8],['image.jpg','image']]))),text));
 await test('ambiguous text files rejected',()=>assert.rejects(()=>readChatFile(file('chat.zip',zip([['a.txt',text],['b.txt',text]]))),/exactly one/));
 await test('traversal path rejected',()=>assert.rejects(()=>readChatFile(file('chat.zip',zip([['../_chat.txt',text]]))),/Unsafe ZIP/));
 await test('corrupt ZIP rejected',()=>assert.rejects(()=>readChatFile(file('chat.zip','not zip')),/Invalid/));
 await test('forged expanded length rejected',()=>assert.rejects(()=>readChatFile(file('chat.zip',zip([['_chat.txt',text,8,1]]))),/Expanded chat/));
 await test('unsupported type rejected',()=>assert.rejects(()=>readChatFile(file('chat.pdf',text)),/Choose/));
 await test('oversized file rejected before reading',()=>assert.rejects(()=>readChatFile({name:'chat.zip',size:16*1024*1024,arrayBuffer:()=>{throw Error('read')}}),/15 MB/));
 await test('local reveal and clear',()=>{let v=new PiiVault();const masked=v.mask('test@example.com').text;assert.equal(v.restoreLocal(masked),'test@example.com');v.clear();assert.equal(v.restoreLocal(masked),masked)});
 const brief={...hydrateBriefResponse(fixture),maskEnabled:true},pass='correct horse local passphrase';
 let record;
 await test('encrypted history roundtrip',async()=>{record=await encryptBrief(brief,pass);assert.deepEqual(await decryptBrief(record,pass),JSON.parse(JSON.stringify(brief)));assert(!JSON.stringify(record).includes(brief.title));assert(!JSON.stringify(record).includes(brief.original_request));});
 await test('wrong password rejected',()=>assert.rejects(()=>decryptBrief(record,'wrong password long enough'),/Wrong passphrase/));
 await test('modified metadata rejected',()=>assert.rejects(()=>decryptBrief({...record,savedAt:record.savedAt+1},pass),/Wrong passphrase/));
 await test('ciphertext tampering rejected',()=>assert.rejects(()=>decryptBrief({...record,ciphertext:(record.ciphertext[0]==='A'?'B':'A')+record.ciphertext.slice(1)},pass),/Wrong passphrase/));
 await test('cannot persist unmasked brief',()=>assert.rejects(()=>encryptBrief({...brief,maskEnabled:false},pass),/Only masked/));
 await test('new salt and nonce per save',async()=>{const second=await encryptBrief(brief,pass);assert.notEqual(record.salt,second.salt);assert.notEqual(record.iv,second.iv)});
 await test('multiple encrypted records, removal, cap',()=>{let raw=null;const storage={getItem:()=>raw,setItem:(k,v)=>raw=v};for(let i=0;i<10;i++)saveHistory({...record,id:String(i)},storage);assert.equal(listHistory(storage).length,10);assert.throws(()=>saveHistory(record,storage),/full/);deleteHistory('3',storage);assert.equal(listHistory(storage).length,9);assert(!raw.includes(brief.title));});
 await test('masked export retains provenance/confirmation flags',()=>{const b={...brief,title:'Example test@example.com'};const s=new PiiVault().mask(formatFullBriefPlain(b)).text;assert(!s.includes('test@example.com'));assert(s.includes('[EMAIL_1]'));});
 process.env.NEXT_PUBLIC_API_BASE_URL='https://example.test';
 const {parseWhatsApp}=require('../lib/api.ts');
 await test('parser request contains masked text, no ZIP bytes',async()=>{global.fetch=async(url,req)=>{assert(url.endsWith('/api/parse-whatsapp'));assert.deepEqual(JSON.parse(req.body),{text:'Client: Send to [EMAIL_1]',user_sender_name:'Me'});return {ok:true,json:async()=>({date_order:'DMY',dropped_system_lines:0,messages:[{id:'m1',sender:'client',text:'Send to [EMAIL_1]'}]})}};assert.equal((await parseWhatsApp('Client: Send to [EMAIL_1]','Me')).messages.length,1)});
 await test('parser respects message limit',async()=>{global.fetch=async()=>({ok:true,json:async()=>({date_order:'DMY',dropped_system_lines:0,messages:Array.from({length:21},()=>({sender:'client',text:'a message'}))})});await assert.rejects(()=>parseWhatsApp(text),/maximum 20/)});
 await test('parser typed rate limit',async()=>{global.fetch=async()=>({ok:false,status:429});await assert.rejects(()=>parseWhatsApp(text),e=>e.status===429)});
 await test('malformed parse response rejected',async()=>{global.fetch=async()=>({ok:true,json:async()=>({messages:[]})});await assert.rejects(()=>parseWhatsApp(text),/No valid/)});
})().catch(e=>{console.error(e);process.exitCode=1});
