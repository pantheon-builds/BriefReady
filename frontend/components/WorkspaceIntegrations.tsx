'use client';
import {useEffect,useRef,useState} from 'react';
import type {BriefState} from '@/types/brief';
import {Modal} from './Round3Tools';
import {encryptBrief,decryptBrief,listHistory,saveHistory,deleteHistory,type HistoryRecord} from '@/lib/encryptedHistory';
import {formatFullBriefMarkdown,formatFullBriefPlain,copyToClipboard} from '@/lib/formatters';
import {previewMask} from '@/lib/piiShield';
import {readChatFile} from '@/lib/chatImport';

export function ChatImport({onAccept,onClose}:{onAccept:(text:string)=>void;onClose:()=>void}){
  const [text,setText]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++},[]);
  async function load(file:File){
    const run=++generation.current;setBusy(true);setError('');setText(null);
    try{const text=await readChatFile(file);if(run===generation.current)setText(text);}
    catch(e){if(run===generation.current)setError(e instanceof Error?e.message:'Unable to read chat.');}
    finally{if(run===generation.current)setBusy(false)}
  }
  return <Modal title="Import WhatsApp chat" onClose={onClose}>
    <p className="text-sm mb-3">Export a WhatsApp chat without media. Choose its .txt or .zip file. The file and attachments stay in this browser; only the reviewed excerpt is sent when you verify.</p>
    <label className="block text-sm">Chat export<input className="r3-input block mt-2 w-full" type="file" accept=".txt,.zip,text/plain,application/zip" onChange={e=>{const f=e.target.files?.[0];if(f)void load(f)}}/></label>
    {busy&&<p role="status" className="text-sm mt-2">Reading locally…</p>}
    {error&&<p role="alert" className="text-sm mt-2 text-[var(--missing)]">{error}</p>}
    {text!==null&&<><label className="block text-xs mt-3">Review and trim to a relevant excerpt (8,000 characters, at most 20 messages)<textarea rows={8} className="r3-input w-full mt-1" value={text} onChange={e=>setText(e.target.value)}/></label><p className="text-xs">{text.length} / 8000 characters. Set your WhatsApp display name before verification.</p><button className="r3-chip mt-3" disabled={text.trim().length<10||text.length>8000} onClick={()=>onAccept(text)}>Use reviewed excerpt</button></>}
  </Modal>
}

export function PiiReveal({source,restore,onClose}:{source:string;restore:(s:string)=>string;onClose:()=>void}){
  const [visible,setVisible]=useState(false);
  const revealed=visible?restore(source):'';
  useEffect(()=>{const hide=()=>{if(document.hidden)setVisible(false)};document.addEventListener('visibilitychange',hide);return()=>document.removeEventListener('visibilitychange',hide)},[]);
  return <Modal title="Local PII reveal" onClose={onClose}>
    <p className="text-sm">Original values are available only in this tab's memory. Revealing does not change the verified source, offsets, exports, or stored history. Tokens restored from history cannot be unmasked.</p>
    <button type="button" className="r3-chip my-3" aria-pressed={visible} onClick={()=>setVisible(v=>!v)}>{visible?'Hide personal details':'Reveal original details on screen'}</button>
    {visible&&<><p className="text-xs text-[var(--unclear)]">Do not share your screen while this is visible.</p><pre className="r3-card whitespace-pre-wrap break-words max-h-[45vh] overflow-auto text-sm" tabIndex={0}>{revealed}</pre></>}
  </Modal>
}

export function TeamExport({brief,onClose}:{brief:BriefState;onClose:()=>void}){
  const [target,setTarget]=useState<'slack'|'notion'>('slack'),[status,setStatus]=useState('');
  // Extra masking pass even if shield was off for extraction. No raw values sent by this component.
  const content=previewMask(target==='slack'?formatFullBriefPlain(brief):formatFullBriefMarkdown(brief)).text;
  const download=()=>{const url=URL.createObjectURL(new Blob([content],{type:'text/markdown;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='BriefReady-brief.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus('Markdown file downloaded.');};
  return <Modal title="Share with your team" onClose={onClose}>
    <div className="flex gap-2 mb-3"><button className="r3-chip" aria-pressed={target==='slack'} onClick={()=>{setTarget('slack');setStatus('')}}>Slack</button><button className="r3-chip" aria-pressed={target==='notion'} onClick={()=>{setTarget('notion');setStatus('')}}>Notion</button></div>
    <p className="text-xs mb-2">Review this masked export for names or private details not detected by pattern matching. Nothing is posted automatically.</p>
    <pre tabIndex={0} aria-label="Masked export preview" className="r3-card whitespace-pre-wrap break-words max-h-[38vh] overflow-auto text-sm">{content}</pre>
    <div className="flex flex-wrap gap-2 mt-3"><button className="r3-chip" onClick={async()=>setStatus(await copyToClipboard(content)?'Copied. Paste into your chosen workspace.':'Copy failed; select the preview manually.')}>Copy for {target==='slack'?'Slack':'Notion'}</button>{target==='notion'&&<button className="r3-chip" onClick={download}>Download Markdown</button>}<a className="r3-chip" target="_blank" rel="noopener noreferrer" href={target==='slack'?'https://app.slack.com/client':'https://www.notion.so/'}>Open {target==='slack'?'Slack':'Notion'} ↗</a></div>
    <p className="text-xs mt-2" role="status">{status}</p>
  </Modal>
}
export function HistoryDialog({brief,onRestore,onClose}:{brief:BriefState|null;onRestore:(b:BriefState)=>void;onClose:()=>void}){
  const [records,setRecords]=useState<HistoryRecord[]>([]),[pass,setPass]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
  const mounted=useRef(true);useEffect(()=>{mounted.current=true;try{setRecords(listHistory())}catch{setNote('Encrypted history unavailable or damaged.')}return()=>{mounted.current=false}},[]);
  const action=async(fn:()=>Promise<void>)=>{setBusy(true);setNote('');try{await fn()}catch(e){if(mounted.current)setNote(e instanceof Error?e.message:'History operation failed.')}finally{if(mounted.current){setBusy(false);setPass('')}}};
  return <Modal title="Encrypted brief history" onClose={onClose}>
    <p className="text-sm">Optional local history for up to 10 masked briefs. AES-GCM encryption with a passphrase; titles and contents are encrypted. Dates and entry count remain visible in browser storage. No sync or recovery if you forget the passphrase.</p>
    <p className="text-xs my-2">Review your brief for any personal details first. Save only on a trusted device.</p>
    <label className="text-sm block">Passphrase (12+ characters)<input type="password" autoComplete="off" className="r3-input block w-full mt-1" value={pass} onChange={e=>setPass(e.target.value)} disabled={busy}/></label>
    {brief&&<button className="r3-chip mt-2" disabled={busy||pass.length<12||!brief.maskEnabled||records.length>=10} onClick={()=>void action(async()=>{const r=await encryptBrief(brief,pass);if(!mounted.current)return;saveHistory(r);setRecords(listHistory());setNote('Encrypted brief saved.');})}>Save current masked brief</button>}
    <div className="mt-4 space-y-2">{records.length===0?<p className="text-sm">No saved briefs.</p>:records.map((r,i)=><div key={r.id} className="r3-card flex flex-wrap items-center gap-2"><span className="text-xs flex-1">Saved brief {records.length-i} · {new Date(r.savedAt).toLocaleString()}</span><button className="r3-chip" disabled={busy||pass.length<12} onClick={()=>void action(async()=>{const b=await decryptBrief(r,pass);if(mounted.current)onRestore(b)})}>Open</button><button className="r3-chip" disabled={busy} onClick={()=>{if(!window.confirm('Permanently delete this encrypted entry?'))return;try{deleteHistory(r.id);setRecords(listHistory());setNote('Entry deleted.')}catch{setNote('Deletion failed.')}}}>Delete</button></div>)}</div>
    {note&&<p role="status" className="text-sm mt-2">{note}</p>}
  </Modal>
}
