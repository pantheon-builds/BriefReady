'use client';
import type { BriefState } from '@/types/brief';

export default function Round3TrustPanel({ brief,onResolve }: {brief: BriefState;onResolve:(id:string,value:string)=>void}) {
  const unresolved = (brief.conflicts || []).filter(c => c.status === 'unresolved');
  const r = brief.readiness;
  const score = r && !brief.locallyEdited ? Math.min(r.score, unresolved.length ? 69 : 100) : null;
  return <div className="space-y-3">
    {brief.schema_version === '3.0' && <section className="r3-card" aria-label="Project readiness">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-sm">Scope readiness</h2>
        <span className="font-mono-code text-lg text-[var(--confirmed)]">{score === null ? '—' : score+'%'}</span>
      </div>
      <p className="text-xs text-[var(--ink-muted)]">{brief.project_classification?.label || 'Unknown project type'} · {score === null ? 'Re-verify to refresh the assessment' : 'Backend assessment · completeness, not AI confidence'}</p>
      {score !== null && <div className="r3-progress mt-2" role="progressbar" aria-label="Scope readiness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score}><div style={{width:score+'%',background:unresolved.length || r?.blockers.length ? 'var(--unclear)' : 'var(--confirmed)'}}/></div>}
      {!!(r?.blockers.length || unresolved.length) && <div className="mt-2 text-xs text-[var(--unclear)]">
        {unresolved.length > 0 && <a href="#r3-conflicts" className="underline">Review {unresolved.length} unresolved conflict(s)</a>}
        {r?.blockers.map((b,i)=><p key={i}><a href="#sec-missing" className="underline">{b}</a></p>)}
      </div>}
      {r && <details className="text-xs mt-2"><summary>Assessment breakdown</summary><p>Validated indicators: {r.validated_fields.join(', ') || 'None'}</p><p>Open fields: {r.open_fields.join(', ') || 'None'}</p><p>{r.scoring}</p>{brief.locallyEdited && <p>These indicators are from the last extraction, not the edited draft.</p>}</details>}
    </section>}
    {!!brief.conflicts?.length && <section className="r3-card" id="r3-conflicts" aria-label="Conflicts and corrections">
      <h2 className="text-sm font-semibold">Conflicts &amp; corrections</h2>
      {brief.conflicts.map(c=><article className="mt-2 border-t border-[var(--border)] pt-2" key={c.id}>
        <div className="flex flex-wrap gap-2 justify-between"><strong className="text-xs uppercase">{c.topic}</strong><span className="text-xs text-[var(--unclear)]">{c.manualResolution ? 'Manual decision — reconfirm' : c.status === 'superseded' ? 'Explicit correction' : 'Unresolved'}</span></div>
        <p className="text-sm my-1">{c.summary}</p>
        {c.statements.map((s,i)=><div key={i} className="text-xs mt-1"><strong>{c.current_statement_index === i && c.status === 'superseded' ? 'Current: ' : c.superseded_statement_index === i && c.status === 'superseded' ? 'Superseded: ' : ''}{s.value}</strong> · {s.message_id}<blockquote className="text-[var(--ink-muted)]">“{s.quote}”</blockquote></div>)}
        {c.manualResolution && <p className="text-xs mt-1">Manual: {c.manualResolution} (still requires client confirmation)</p>}
        {c.status==='unresolved' && <div className="mt-2 flex flex-wrap gap-1">{c.statements.map((s,i)=><button type="button" className="r3-chip" key={i} onClick={()=>onResolve(c.id,s.value)}>Select {s.value} manually</button>)}</div>}
      </article>)}
    </section>}
    {!!brief.blocked_claims?.length && <details className="r3-card"><summary className="text-sm font-semibold">{brief.blocked_claims.length} claims blocked by evidence gate</summary>{brief.blocked_claims.map(c=><p key={c.id} className="text-xs mt-2">{c.claim} — {c.reason}</p>)}</details>}
    {!!brief.suggestions?.length && <details className="r3-card"><summary className="text-sm font-semibold">System suggestions (not confirmed)</summary>{brief.suggestions.map((s,i)=><p key={i} className="text-xs mt-2">{s}</p>)}</details>}
    {!!brief.warnings?.length && <details className="r3-card"><summary className="text-sm font-semibold">Extraction warnings</summary>{brief.warnings.map((s,i)=><p key={i} className="text-xs mt-2">{s}</p>)}</details>}
  </div>;
}
