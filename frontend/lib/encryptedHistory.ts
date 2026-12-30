import type { BriefState } from '@/types/brief';
const STORAGE_KEY='briefready_encrypted_history_v1';
const ITERATIONS=310000;
const MAX_RECORDS=10;
export interface HistoryRecord {id:string;savedAt:number;salt:string;iv:string;ciphertext:string;version:1}
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const b64=(b:Uint8Array)=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
const unb64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const buffer=(b:Uint8Array)=>Uint8Array.from(b).buffer;
async function makeKey(pass:string,salt:Uint8Array){
  if(pass.length<12)throw new Error('Use a passphrase of at least 12 characters.');
  const key=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:buffer(salt),iterations:ITERATIONS,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptBrief(brief:BriefState,pass:string):Promise<HistoryRecord>{
  if(!brief.maskEnabled)throw new Error('Only masked briefs can be saved here.');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const id=crypto.randomUUID(),savedAt=Date.now();
  const data=enc.encode(JSON.stringify(brief));
  if(data.length>250000)throw new Error('Brief too large to save.');
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('briefready-v1:'+id+':'+savedAt)},await makeKey(pass,salt),data);
  return {id,savedAt,salt:b64(salt),iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext)),version:1};
}
export async function decryptBrief(record:HistoryRecord,pass:string):Promise<BriefState>{
  try{
    if(record.version!==1||record.ciphertext.length>340000)throw new Error();
    const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:buffer(unb64(record.iv)),additionalData:enc.encode('briefready-v1:'+record.id+':'+record.savedAt)},await makeKey(pass,unb64(record.salt)),buffer(unb64(record.ciphertext)));
    const brief=JSON.parse(dec.decode(data)) as BriefState;
    if(!brief.maskEnabled||typeof brief.title!=='string'||typeof brief.original_request!=='string'||!['ok','partial','fallback'].includes(brief.status)||!['confirmed','unclear','missing','checklist','questions'].every(k=>Array.isArray(brief[k as keyof BriefState])))throw new Error();
    return brief;
  }catch{throw new Error('Wrong passphrase or damaged encrypted brief.');}
}
export function listHistory(storage:Storage=localStorage):HistoryRecord[]{
  const raw=storage.getItem(STORAGE_KEY);if(!raw)return [];
  const records=JSON.parse(raw);
  if(!Array.isArray(records)||records.length>MAX_RECORDS||!records.every(r=>r&&r.version===1&&typeof r.id==='string'&&Number.isFinite(r.savedAt)&&typeof r.salt==='string'&&typeof r.iv==='string'&&typeof r.ciphertext==='string'&&r.ciphertext.length<=340000))throw new Error('Encrypted history is damaged.');
  return records;
}
export function saveHistory(record:HistoryRecord,storage:Storage=localStorage){
  const records=listHistory(storage);if(records.length>=MAX_RECORDS)throw new Error('History is full (10 briefs). Delete an old entry first.');
  storage.setItem(STORAGE_KEY,JSON.stringify([record,...records]));
}
export function deleteHistory(id:string,storage:Storage=localStorage){storage.setItem(STORAGE_KEY,JSON.stringify(listHistory(storage).filter(r=>r.id!==id)));}
