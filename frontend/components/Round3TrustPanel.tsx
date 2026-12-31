'use client';

import { useState } from 'react';
import type { BriefState } from '@/types/brief';

export default function Round3TrustPanel({
  brief,
  onResolve,
}: {
  brief: BriefState;
  onResolve: (id: string, value: string) => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [warningsOpen, setWarningsOpen] = useState(false);

  const unresolved = (brief.conflicts || []).filter((c) => c.status === 'unresolved' && !c.manualResolution);
  const r = brief.readiness;

  const cCount = brief.confirmed.length;
  const uCount = brief.unclear.length;
  const mCount = brief.missing.length;
  const rawFallbackScore = Math.round(((cCount * 1.0 + uCount * 0.45) / Math.max(1, cCount + uCount + mCount)) * 100);

  const inferredMissingBlockers: string[] = [];
  if (!r || brief.locallyEdited) {
    for (const item of brief.missing) {
      const txt = item.decision || '';
      if (/advance|payment|budget|fee|deposit|rights|ownership|deadline|timeline|cancel|raw/i.test(txt)) {
        inferredMissingBlockers.push(txt.split(/[,&(]/)[0].trim().slice(0, 42));
      }
    }
    if (inferredMissingBlockers.length === 0 && unresolved.length === 0 && mCount > 0) {
      inferredMissingBlockers.push((brief.missing[0]?.decision || 'Missing decision').slice(0, 42));
    }
  }

  const missingBlockers = r && !brief.locallyEdited ? r.blockers : inferredMissingBlockers;
  const blockerCount = missingBlockers.length + unresolved.length;
  const isCapped = blockerCount > 0;
  const baseScore = r && !brief.locallyEdited ? r.score : rawFallbackScore;
  const score = isCapped ? Math.min(baseScore, 60) : Math.max(baseScore, cCount > 0 ? 78 : 0);

  const jumpToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('ev-pulse');
    void el.offsetWidth;
    el.classList.add('ev-pulse');
  };

  return (
    <div className="space-y-4">
      <section id="r3-readiness-bar-wrap" aria-label="Project readiness" className="pt-2.5 border-t border-[var(--border)]/70">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <span className="font-semibold text-[var(--ink)]">Readiness</span>
            <span
              id="r3-readiness-pct"
              className={`font-mono-code font-semibold text-[13.5px] ${
                isCapped ? 'text-[var(--unclear)]' : 'text-[var(--confirmed)]'
              }`}
            >
              {score}%
            </span>
            {isCapped ? (
              <span
                id="r3-readiness-cap-badge"
                className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--unclear-bg)] text-[var(--unclear)]"
              >
                Capped at 60%
              </span>
            ) : (
              <span className="text-[12px] text-[var(--confirmed)] font-medium">Ready to quote</span>
            )}
            {brief.project_classification?.label && (
              <>
                <span className="text-[var(--ink-muted)]" aria-hidden="true">·</span>
                <span className="text-[12.5px] text-[var(--ink-secondary)]">
                  {brief.project_classification.label}
                </span>
              </>
            )}
          </div>

          {r && (
            <button
              type="button"
              onClick={() => setDetailsOpen((v) => !v)}
              aria-expanded={detailsOpen}
              className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
            >
              <span>{detailsOpen ? 'Hide details' : 'Details'}</span>
              <svg
                className={`transition-transform duration-150 ${detailsOpen ? 'rotate-180' : ''}`}
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          )}
        </div>

        <div
          id="r3-readiness-progressbar"
          role="progressbar"
          aria-label="Scope readiness score"
          aria-valuenow={score}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={
            isCapped
              ? `${score} percent, capped at 60 percent due to ${blockerCount} key blocker${blockerCount === 1 ? '' : 's'}`
              : `${score} percent ready`
          }
          className="relative mt-2 h-1.5 w-full rounded-full bg-[var(--border)] overflow-visible"
        >
          <div
            id="r3-readiness-fill"
            className="h-full rounded-full transition-[width,background-color] duration-300"
            style={{
              width: `${score}%`,
              backgroundColor: isCapped ? 'var(--unclear)' : 'var(--confirmed)',
            }}
          />
          {isCapped && (
            <div
              id="r3-readiness-cap-mark"
              title="60% readiness cap until critical blockers are resolved"
              className="absolute top-[-3px] bottom-[-3px] w-[2px] rounded-full bg-[var(--unclear)]"
              style={{ left: '60%' }}
            />
          )}
        </div>

        {isCapped ? (
          <div id="r3-readiness-reason" className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[12.5px] text-[var(--ink-secondary)]">
            <span className="text-[var(--ink-muted)]">
              Resolve {blockerCount} key {blockerCount === 1 ? 'item' : 'items'} before quoting:
            </span>
            {unresolved.length > 0 && (
              <button
                type="button"
                onClick={() => jumpToSection('r3-conflicts')}
                className="text-[var(--unclear)] hover:underline cursor-pointer"
              >
                {unresolved.length} conflicting {unresolved.length === 1 ? 'detail' : 'details'}
              </button>
            )}
            {missingBlockers.slice(0, 3).map((b, i) => (
              <button
                key={i}
                type="button"
                onClick={() => jumpToSection('sec-missing')}
                className="text-[var(--missing)] hover:underline cursor-pointer"
              >
                {b}
              </button>
            ))}
          </div>
        ) : (
          <p id="r3-readiness-reason" className="mt-1.5 text-[12px] text-[var(--ink-muted)]">
            Ready to share with your client for sign-off.
          </p>
        )}

          {r && (
            <div className={`r3-collapse-grid ${detailsOpen ? 'is-open' : ''}`}>
              <div className="overflow-hidden">
                <div className="mt-2.5 pt-2.5 border-t border-[var(--border)] text-[12px] text-[var(--ink-secondary)] space-y-1">
                  <p>
                    <span className="text-[var(--ink-muted)]">Covered:</span>{' '}
                    {r.validated_fields.join(', ') || 'None yet'}
                  </p>
                  <p>
                    <span className="text-[var(--ink-muted)]">Still open:</span>{' '}
                    {r.open_fields.join(', ') || 'None'}
                  </p>
                  {r.scoring && <p className="text-[var(--ink-muted)]">{r.scoring}</p>}
                  {brief.locallyEdited && (
                    <p className="text-[var(--unclear)]">
                      Based on your last check — re-verify to update after edits.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
      </section>

      {!!brief.conflicts?.length && (
        <section id="r3-conflicts" aria-label="Conflicts and changes" className="space-y-3">
          {brief.conflicts.map((c) => {
            const statusText = c.manualResolution
              ? 'Chosen by you · confirm with client'
              : c.status === 'superseded'
              ? 'Updated later in chat'
              : 'Needs your choice';

            return (
              <article key={c.id} className="r3-contradiction-card">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--unclear)]">
                    {c.topic}
                  </h3>
                  <span className="text-[11.5px] text-[var(--ink-muted)]">{statusText}</span>
                </div>

                <p className="text-[13.5px] text-[var(--ink)] mt-1 leading-snug">{c.summary}</p>

                <div className="mt-2 space-y-1.5 text-[12.5px]">
                  {c.statements.map((s, i) => {
                    const label =
                      c.current_statement_index === i && c.status === 'superseded'
                        ? 'Latest'
                        : c.superseded_statement_index === i && c.status === 'superseded'
                        ? 'Earlier'
                        : i === 0
                        ? 'Earlier'
                        : 'Later';
                    return (
                      <div key={i} className="flex flex-wrap items-baseline gap-x-2 text-[var(--ink-secondary)]">
                        <span className="text-[11.5px] font-medium text-[var(--ink-muted)]">{label}:</span>
                        <span className="font-medium text-[var(--ink)]">{s.value}</span>
                        {s.quote && (
                          <span className="text-[12px] text-[var(--ink-muted)]">“{s.quote}”</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {c.manualResolution && (
                  <p className="text-[12px] text-[var(--confirmed)] mt-1.5">
                    Selected: {c.manualResolution} (reconfirm with client)
                  </p>
                )}

                {c.status === 'unresolved' && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {c.statements.map((s, i) => (
                      <button
                        type="button"
                        key={i}
                        onClick={() => onResolve(c.id, s.value)}
                        className="r3-press text-[12px] font-medium px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--ink)] transition-colors cursor-pointer"
                      >
                        Use “{s.value}”
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}

      {!!brief.blocked_claims?.length && (
        <div className="border-t border-[var(--border)] pt-2">
          <button
            type="button"
            onClick={() => setBlockedOpen((v) => !v)}
            aria-expanded={blockedOpen}
            className="w-full flex items-center justify-between gap-2 py-1 text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
          >
            <span>Held back from Confirmed ({brief.blocked_claims.length})</span>
            <span className="text-[11.5px] text-[var(--ink-muted)]">{blockedOpen ? 'Hide' : 'Show'}</span>
          </button>
          <div className={`r3-collapse-grid ${blockedOpen ? 'is-open' : ''}`}>
            <div className="overflow-hidden">
              <div className="pt-1.5 pb-1 space-y-1.5 text-[12.5px] text-[var(--ink-secondary)]">
                {brief.blocked_claims.map((c) => (
                  <p key={c.id}>
                    <span className="text-[var(--ink)]">{c.claim}</span> — {c.reason}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {!!brief.suggestions?.length && (
        <div className="border-t border-[var(--border)] pt-2">
          <button
            type="button"
            onClick={() => setSuggestionsOpen((v) => !v)}
            aria-expanded={suggestionsOpen}
            className="w-full flex items-center justify-between gap-2 py-1 text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
          >
            <span>Suggestions to review ({brief.suggestions.length})</span>
            <span className="text-[11.5px] text-[var(--ink-muted)]">{suggestionsOpen ? 'Hide' : 'Show'}</span>
          </button>
          <div className={`r3-collapse-grid ${suggestionsOpen ? 'is-open' : ''}`}>
            <div className="overflow-hidden">
              <div className="pt-1.5 pb-1 space-y-1 text-[12.5px] text-[var(--ink-secondary)]">
                {brief.suggestions.map((s, i) => (
                  <p key={i}>• {s}</p>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {!!brief.warnings?.length && (
        <div className="border-t border-[var(--border)] pt-2">
          <button
            type="button"
            onClick={() => setWarningsOpen((v) => !v)}
            aria-expanded={warningsOpen}
            className="w-full flex items-center justify-between gap-2 py-1 text-[12.5px] font-medium text-[var(--unclear)] cursor-pointer"
          >
            <span>Notes ({brief.warnings.length})</span>
            <span className="text-[11.5px] text-[var(--ink-muted)]">{warningsOpen ? 'Hide' : 'Show'}</span>
          </button>
          <div className={`r3-collapse-grid ${warningsOpen ? 'is-open' : ''}`}>
            <div className="overflow-hidden">
              <div className="pt-1.5 pb-1 space-y-1 text-[12.5px] text-[var(--ink-secondary)]">
                {brief.warnings.map((w, i) => (
                  <p key={i}>• {w}</p>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
