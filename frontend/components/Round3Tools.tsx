'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { BriefState, ClientMessage, CopyFormat, ProjectCategory } from '@/types/brief';
import { formatFullBriefPlain, manualClaims, verifiedClaims, computeVerificationSpans, sourceDisplay } from '@/lib/formatters';
import { previewMask } from '@/lib/piiShield';

export function Modal({children, title, onClose, sheet=false, alert=false}: {children:ReactNode; title:string; onClose:()=>void; sheet?:boolean; alert?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  const closeRef=useRef(onClose); closeRef.current=onClose;
  useEffect(()=>{
    const el=ref.current; const trigger=document.activeElement as HTMLElement | null;
    el?.showModal();
    return ()=>{el?.close(); if(trigger?.isConnected) trigger.focus();};
  },[]);
  return <dialog ref={ref} role={alert?"alertdialog":"dialog"} aria-modal="true" aria-label={title} className={`r3-modal ${sheet?'r3-sheet':''}`} onCancel={e=>{e.preventDefault();closeRef.current();}} onClick={e=>{if(e.target===e.currentTarget) onClose();}}>
    <div className="r3-modal-inner">
      <header className="flex justify-between items-center mb-3 gap-2"><h2 className="font-semibold text-lg">{title}</h2><button type="button" className="r3-chip" onClick={onClose} aria-label="Close dialog">×</button></header>
      {children}
    </div>
  </dialog>;
}
export function SourcePeek({brief,claimId,onClose}:{brief:BriefState;claimId:string;onClose:()=>void}) {
  const span=computeVerificationSpans(brief).find(s=>s.key===claimId);
  const source=sourceDisplay(brief).text;
  return <Modal title="Source evidence" onClose={onClose} sheet>
    {span?<div className="whitespace-pre-wrap break-words text-sm"><p className="text-xs text-[var(--ink-muted)] mb-2">{span.messageId || 'Legacy source'} · exact quote</p>{source.slice(Math.max(0,span.start-90),span.start)}<mark className="quote-mark quote-mark-confirmed">{span.quote}</mark>{source.slice(span.end,span.end+100)}</div>:<p>Source evidence unavailable. Re-verify to inspect exact offsets.</p>}
  </Modal>;
}
const tones={warm:{greeting:'Hi! Quick scope recap so we are aligned:',closing:'Please confirm the open items so we can plan kickoff.'},crisp:{greeting:'Hello, thank you for the details. Here is the scope recap:',closing:'Please confirm the open items before kickoff.'},firm:{greeting:'Hello. Please review and confirm this scope in writing:',closing:'Work starts only after outstanding decisions are confirmed.'}};
type Tone=keyof typeof tones;
export function ReplyComposer({brief,onClose,onCopy,shield}:{brief:BriefState;onClose:()=>void;onCopy:(format:CopyFormat,text?:string)=>void;shield:boolean}) {
  const [tone,setTone]=useState<Tone>('warm'); const [greet,setGreet]=useState(tones.warm.greeting);
  const [channel,setChannel]=useState<'whatsapp'|'email'>('whatsapp');
  const raw=[greet,'',...((verifiedClaims(brief).length)?['Confirmed from chat:',...verifiedClaims(brief).map(i=>'• '+i.text),'']:[]),...((manualClaims(brief).length)?['My additions / edits (please confirm):',...manualClaims(brief).map(i=>'• '+i.text),'']:[]),...((brief.conflicts?.length)?['Conflicts / corrections:',...brief.conflicts.map(c=>c.topic+': '+(c.manualResolution?'Manual choice: '+c.manualResolution:c.summary)),'']:[]),'Open decisions:',...brief.missing.map(m=>'• '+m.decision),...brief.questions.map((q,i)=>(i+1)+'. '+q.question),'',tones[tone].closing].join('\n');
  const body=shield?previewMask(raw).text:raw; const subject=shield?previewMask('Scope recap — '+brief.title).text:'Scope recap — '+brief.title;
  const tooLong=encodeURIComponent(body).length>1900;
  const link=channel==='email'?'mailto:?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body):'https://wa.me/?text='+encodeURIComponent(body);
  return <Modal title="Client reply composer" onClose={onClose}>
    <div className="flex flex-wrap gap-2 mb-3">{([['warm','Warm / Hinglish'],['crisp','Crisp Professional'],['firm','Firm Scope-Lock']] as [Tone,string][]).map(([key,label])=><button key={key} className="r3-chip" type="button" aria-pressed={tone===key} onClick={()=>{setTone(key);setGreet(tones[key].greeting);}}>{label}</button>)}</div>
    <label className="text-xs">Opening greeting<input className="r3-input block w-full mt-1" value={greet} onChange={e=>setGreet(e.target.value)}/></label><button className="r3-chip mt-1" onClick={()=>setGreet(tones[tone].greeting)}>Reset greeting</button>
    <div className="flex gap-2 my-3"><button className="r3-chip" aria-pressed={channel==='whatsapp'} onClick={()=>setChannel('whatsapp')}>WhatsApp preview</button><button className="r3-chip" aria-pressed={channel==='email'} onClick={()=>setChannel('email')}>Email preview</button></div>
    <pre tabIndex={0} aria-label="Reply preview" className="r3-card max-h-[35vh] overflow-auto whitespace-pre-wrap break-words text-sm font-sans">{channel==='email'?'Subject: '+subject+'\n\n':''}{body}</pre>
    <p className="text-xs mt-2 text-[var(--ink-muted)]">Opens a draft in the external composer; nothing is sent automatically. Review the destination and content before sending.</p>
    {tooLong&&<p className="text-xs text-[var(--unclear)] mt-2">Reply too long for a reliable external link. Copy the full reply instead.</p>}
    <div className="flex flex-wrap gap-2 mt-3"><button type="button" className="r3-chip" onClick={()=>onCopy(channel==='email'?'email':'questions',channel==='email'?'Subject: '+subject+'\n\n'+body:body)}>Copy preview</button>{!(tooLong)&&<a className="r3-chip" href={link} target={channel==='whatsapp'?'_blank':undefined} rel="noopener noreferrer">Open in {channel==='email'?'Email':'WhatsApp'} ↗</a>}</div>
  </Modal>;
}
export function ConversationControls({brief,onMessages,onCategory}:{brief:BriefState;onMessages:(msgs:ClientMessage[],category?:ProjectCategory)=>void;onCategory:(cat:ProjectCategory)=>void}) {
  const [followUp,setFollowUp]=useState(''); const [sender,setSender]=useState('client');
  const [category,setCategory]=useState<ProjectCategory>(brief.project_classification?.category || 'unknown');
  const messages=brief.messages?.length?brief.messages:[{id:'msg_1',sender:'client',text:brief.original_request}];
  const submit=()=>{if(!followUp.trim()) return; const next=[...messages,{id:'msg_local_'+Date.now(),sender,text:followUp.trim()}];onMessages(next,category==='unknown'?undefined:category);};
  return <details className="r3-card mb-4 text-sm">
    <summary className="font-medium cursor-pointer">Conversation &amp; project type</summary>
    <div className="mt-2 flex flex-wrap gap-2 items-center"><label className="text-xs">Project type <select className="r3-input" value={category} onChange={e=>setCategory(e.target.value as ProjectCategory)}><option value="unknown">Auto / unknown</option><option value="web">Web</option><option value="mobile">Mobile</option><option value="branding">Branding</option><option value="saas">SaaS</option></select></label><button type="button" className="r3-chip" onClick={()=>onCategory(category)}>Re-assess</button></div>
    <p className="text-xs text-[var(--ink-muted)] my-2">{messages.length} source message(s) · original context retained. Re-extraction replaces generated draft; finish or save edits first.</p>
    <label className="text-xs">Add follow-up from <select value={sender} onChange={e=>setSender(e.target.value)} className="r3-input"><option value="client">Client</option><option value="freelancer">Freelancer (me)</option></select></label>
    <textarea className="r3-input w-full block mt-2" rows={3} value={followUp} onChange={e=>setFollowUp(e.target.value)} aria-label="Follow-up message" placeholder="Paste the next message…"/>
    <button type="button" className="r3-chip mt-2" onClick={submit} disabled={!followUp.trim()||messages.length>=20}>Add &amp; re-verify</button>
  </details>;
}
export function SignOffPrint({brief}:{brief:BriefState}) {
  return typeof document==="undefined" ? null : createPortal(<article id="r3-print-document" className="hidden"><h1>{brief.title}</h1><p>Client sign-off draft — review before approval</p><pre>{formatFullBriefPlain(brief)}</pre><p>Client approval: ____________________ Date: ____________________</p></article>,document.body);
}

export function CopyMorphButton({children,onCopy,className}:{children:ReactNode;onCopy:()=>Promise<boolean>;className:string}) {
  const [copied,setCopied]=useState(false);const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current)},[]);
  return <button type="button" aria-label={copied?"Copied":undefined} className={className+" r3-morph-button "+(copied?"is-copied":"")} onClick={async()=>{if(await onCopy()){setCopied(true);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>setCopied(false),1200)}}}><span>{children}</span></button>;
}
