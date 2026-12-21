'use client';

import { useEffect, useState } from 'react';
import type { BriefState } from '@/types/brief';
import { computeVerificationSpans } from '@/lib/formatters';
import InlineEditableText from './InlineEditableText';

interface BriefPanelProps {
  brief: BriefState;
  hasSwept: boolean;
  pinnedQuote: string | null;
  hoveredQuote: string | null;
  justPromotedId: string | null;
  traceToggleTick: number;
  autoFocusId: string | null;
  onClearAutoFocus: () => void;
  onPinQuote: (q: string | null) => void;
  onHoverQuote: (q: string | null) => void;
  onCopyQuestions: () => void;
  onReviewQuestions: () => void;
  onUpdateConfirmed: (id: string, text: string) => void;
  onDeleteConfirmed: (id: string) => void;
  onAddConfirmed: () => void;
  onUpdateUnclear: (id: string, text: string) => void;
  onDeleteUnclear: (id: string) => void;
  onPromoteUnclear: (id: string) => void;
  onAskUnclear: (id: string) => void;
  onAddUnclear: () => void;
  onUpdateMissing: (id: string, decision: string) => void;
  onDeleteMissing: (id: string) => void;
  onResolveMissing: (id: string, answer: string) => void;
  onAddMissing: () => void;
}

export default function BriefPanel({
  brief,
  hasSwept,
  pinnedQuote,
  hoveredQuote,
  justPromotedId,
  traceToggleTick,
  autoFocusId,
  onClearAutoFocus,
  onPinQuote,
  onHoverQuote,
  onCopyQuestions,
  onReviewQuestions,
  onUpdateConfirmed,
  onDeleteConfirmed,
  onAddConfirmed,
  onUpdateUnclear,
  onDeleteUnclear,
  onPromoteUnclear,
  onAskUnclear,
  onAddUnclear,
  onUpdateMissing,
  onDeleteMissing,
  onResolveMissing,
  onAddMissing,
}: BriefPanelProps) {
  const [traceOpen, setTraceOpen] = useState(false);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');

  useEffect(() => {
    if (traceToggleTick > 0) setTraceOpen((v) => !v);
  }, [traceToggleTick]);

  const c = brief.confirmed.length;
  const u = brief.unclear.length;
  const m = brief.missing.length;
  const total = Math.max(c + u + m, 1);
  const spans = computeVerificationSpans(brief);

  return (
    <div id="panel-brief" className="space-y-8">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
              <span className="w-2 h-2 rounded-full bg-[var(--confirmed)]" />
              {c} Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
              <span className="w-2 h-2 rounded-full bg-[var(--unclear)]" />
              {u} Unclear
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
              <span className="w-2 h-2 rounded-full bg-[var(--missing)]" />
              {m} Missing
            </span>
          </div>
          <button
            type="button"
            onClick={() => setTraceOpen((v) => !v)}
            className="inline-flex items-center gap-1 font-mono-code text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
            aria-expanded={traceOpen}
          >
            <span id="trace-summary-label">{spans.length} quotes matched</span>
            <svg
              className={`transition-transform duration-200 ${traceOpen ? 'rotate-180' : ''}`}
              width="12"
              height="12"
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
        </div>

        <div className="h-1 w-full rounded-full overflow-hidden flex bg-[var(--surface-subtle)] gap-0.5">
          <div id="bar-confirmed" className="h-full bg-[var(--confirmed)]" style={{ width: `${(c / total) * 100}%` }} />
          <div id="bar-unclear" className="h-full bg-[var(--unclear)]" style={{ width: `${(u / total) * 100}%` }} />
          <div id="bar-missing" className="h-full bg-[var(--missing)]" style={{ width: `${(m / total) * 100}%` }} />
        </div>

        {traceOpen && (
          <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 font-mono-code text-[12px] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--border)]">
              <span className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Exact-substring evidence gate
              </span>
              <span className="text-[11px] text-[var(--confirmed)]">0 ungrounded confirmed claims</span>
            </div>
            {spans.length === 0 ? (
              <p className="text-[var(--ink-muted)]">No verbatim quote spans matched.</p>
            ) : (
              spans.map((sp, i) => (
                <div key={`${sp.start}-${i}`} className="flex items-center justify-between gap-3">
                  <span className="text-[var(--ink)] truncate">“{sp.quote}”</span>
                  <span className="shrink-0 flex items-center gap-2">
                    <span className="text-[var(--ink-muted)]">
                      [{sp.start}:{sp.end}]
                    </span>
                    <span className={sp.type === 'confirmed' ? 'text-[var(--confirmed)]' : 'text-[var(--unclear)]'}>
                      {sp.status}
                    </span>
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        <div className="mt-4 px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[var(--confirmed)] shrink-0" />
            <span className="text-[13px] text-[var(--ink)]">
              <strong className="font-semibold">{brief.questions.length}</strong> client questions ready to send before quoting
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCopyQuestions}
              className="px-3 py-1.5 rounded-lg bg-[var(--confirmed)] text-white text-[12.5px] font-medium hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
            >
              Copy for WhatsApp
            </button>
            <button
              type="button"
              onClick={onReviewQuestions}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] text-[12.5px] font-medium transition-colors cursor-pointer"
            >
              Review →
            </button>
          </div>
        </div>
      </div>

      {/* 1. CONFIRMED */}
      <section id="sec-confirmed" className="scroll-mt-24">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--confirmed)]">
            Confirmed <span className="font-mono-code text-[var(--ink-muted)] ml-1">{c}</span>
          </h2>
          <button type="button" onClick={onAddConfirmed} className="text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer">
            + Add
          </button>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {brief.confirmed.length === 0 ? (
            <p className="py-4 text-[13.5px] text-[var(--ink-muted)] italic">
              No confirmed items yet. Click “+ Add” or confirm an unclear/missing item.
            </p>
          ) : (
            brief.confirmed.map((item, idx) => (
              <div
                key={item.id}
                onMouseEnter={() => item.quote && onHoverQuote(item.quote)}
                onMouseLeave={() => onHoverQuote(null)}
                style={!hasSwept ? { animationDelay: `${idx * 45}ms` } : undefined}
                className={`doc-row py-3.5 flex items-start gap-3 group ${!hasSwept ? 'reveal-item' : ''} ${
                  pinnedQuote && item.quote === pinnedQuote ? 'is-pinned-row' : ''
                } ${hoveredQuote && item.quote === hoveredQuote ? 'is-linked-hover' : ''} ${
                  justPromotedId === item.id ? 'row-just-promoted' : ''
                }`}
              >
                <span className="mt-1 shrink-0 w-4 h-4 rounded-full bg-[var(--confirmed-bg)] text-[var(--confirmed)] flex items-center justify-center">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <div className="flex-1 min-w-0">
                  <InlineEditableText
                    value={item.text}
                    placeholder="Type a confirmed requirement…"
                    autoFocus={autoFocusId === item.id}
                    onAutoFocused={onClearAutoFocus}
                    onCommit={(nextVal) => onUpdateConfirmed(item.id, nextVal)}
                    onCancelEmpty={() => onUpdateConfirmed(item.id, '')}
                    className="text-[14.5px] leading-snug text-[var(--ink)] px-1 -mx-1"
                  />
                  {item.quote && (
                    <button
                      type="button"
                      onClick={() => onPinQuote(pinnedQuote === item.quote ? null : item.quote)}
                      className="quote-chip mt-1.5 inline-flex items-center gap-1.5 max-w-full text-left font-mono-code text-[11.5px] text-[var(--confirmed)] hover:underline cursor-pointer"
                    >
                      <span className="opacity-65">↳</span>
                      <span className="truncate">“{item.quote}”</span>
                    </button>
                  )}
                </div>
                <div className="row-actions shrink-0 flex items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onDeleteConfirmed(item.id)}
                    className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--missing)] hover:bg-[var(--missing-bg)] cursor-pointer"
                    aria-label="Remove confirmed item"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6L6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* 2. UNCLEAR */}
      <section id="sec-unclear" className="scroll-mt-24">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--unclear)]">
            Unclear <span className="font-mono-code text-[var(--ink-muted)] ml-1">{u}</span>
          </h2>
          <button type="button" onClick={onAddUnclear} className="text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer">
            + Add
          </button>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {brief.unclear.length === 0 ? (
            <p className="py-4 text-[13.5px] text-[var(--ink-muted)] italic">
              Everything clear — no ambiguous statements remaining.
            </p>
          ) : (
            brief.unclear.map((item, idx) => (
              <div
                key={item.id}
                onMouseEnter={() => item.quote_if_available && onHoverQuote(item.quote_if_available)}
                onMouseLeave={() => onHoverQuote(null)}
                data-bucket="unclear"
                style={!hasSwept ? { animationDelay: `${(c + idx) * 45}ms` } : undefined}
                className={`doc-row py-3.5 flex items-start gap-3 group ${!hasSwept ? 'reveal-item' : ''} ${
                  pinnedQuote && item.quote_if_available === pinnedQuote ? 'is-pinned-row' : ''
                } ${hoveredQuote && item.quote_if_available === hoveredQuote ? 'is-linked-hover' : ''}`}
              >
                <span className="mt-1.5 shrink-0 w-2 h-2 rounded-full bg-[var(--unclear)] ml-1 mr-1" />
                <div className="flex-1 min-w-0">
                  <InlineEditableText
                    value={item.text}
                    placeholder="Type an unclear point…"
                    autoFocus={autoFocusId === item.id}
                    onAutoFocused={onClearAutoFocus}
                    onCommit={(nextVal) => onUpdateUnclear(item.id, nextVal)}
                    onCancelEmpty={() => onUpdateUnclear(item.id, '')}
                    className="text-[14.5px] leading-snug text-[var(--ink)] px-1 -mx-1"
                  />
                  {item.quote_if_available && (
                    <button
                      type="button"
                      onClick={() => onPinQuote(pinnedQuote === item.quote_if_available ? null : item.quote_if_available)}
                      className="quote-chip mt-1.5 inline-flex items-center gap-1.5 max-w-full text-left font-mono-code text-[11.5px] text-[var(--unclear)] hover:underline cursor-pointer"
                    >
                      <span className="opacity-65">↳</span>
                      <span className="truncate">“{item.quote_if_available}”</span>
                    </button>
                  )}
                </div>
                <div className="row-actions shrink-0 flex items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onAskUnclear(item.id)}
                    className="text-[11.5px] mobile-read-13 font-medium px-2 py-0.5 rounded text-[var(--unclear)] hover:bg-[var(--unclear-bg)] cursor-pointer"
                  >
                    + Ask
                  </button>
                  <button
                    type="button"
                    onClick={() => onPromoteUnclear(item.id)}
                    className="text-[11.5px] mobile-read-13 font-medium px-2 py-0.5 rounded text-[var(--confirmed)] hover:bg-[var(--confirmed-bg)] cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteUnclear(item.id)}
                    className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--missing)] hover:bg-[var(--missing-bg)] cursor-pointer"
                    aria-label="Remove unclear item"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6L6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* 3. MISSING DECISIONS */}
      <section id="sec-missing" className="scroll-mt-24">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--missing)]">
            Missing Decisions <span className="font-mono-code text-[var(--ink-muted)] ml-1">{m}</span>
          </h2>
          <button type="button" onClick={onAddMissing} className="text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer">
            + Add
          </button>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {brief.missing.length === 0 ? (
            <p className="py-4 text-[13.5px] text-[var(--ink-muted)] italic">
              All key project decisions are covered.
            </p>
          ) : (
            brief.missing.map((item, idx) => {
              const isAnswering = answeringId === item.id;
              return (
                <div
                  key={item.id}
                  style={!hasSwept ? { animationDelay: `${(c + u + idx) * 45}ms` } : undefined}
                  className={`doc-row py-3.5 flex items-start gap-3 group ${!hasSwept ? 'reveal-item' : ''}`}
                >
                  <span className="mt-1.5 shrink-0 w-2 h-2 rounded-full border-[1.5px] border-[var(--missing)] ml-1 mr-1" />
                  <div className="flex-1 min-w-0 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex-1 min-w-[200px]">
                      <InlineEditableText
                        value={item.decision}
                        placeholder="Type a missing decision…"
                        autoFocus={autoFocusId === item.id}
                        onAutoFocused={onClearAutoFocus}
                        onCommit={(nextVal) => onUpdateMissing(item.id, nextVal)}
                        onCancelEmpty={() => onUpdateMissing(item.id, '')}
                        className="text-[14.5px] leading-snug text-[var(--ink)] px-1 -mx-1"
                      />
                      <span className="inline-block mt-1 font-mono-code text-[11px] mobile-read-13 px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--ink-muted)]">
                        To be confirmed
                      </span>
                    </div>
                    {isAnswering ? (
                      <input
                        type="text"
                        autoFocus
                        value={answerDraft}
                        onChange={(e) => setAnswerDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && answerDraft.trim()) {
                            onResolveMissing(item.id, answerDraft.trim());
                            setAnsweringId(null);
                            setAnswerDraft('');
                          } else if (e.key === 'Escape') {
                            setAnsweringId(null);
                            setAnswerDraft('');
                          }
                        }}
                        onBlur={() => {
                          setAnsweringId(null);
                          setAnswerDraft('');
                        }}
                        placeholder="Type agreed answer & press Enter…"
                        className="text-[13px] px-2.5 py-1.5 rounded-md border border-[var(--confirmed)] bg-[var(--surface-subtle)] text-[var(--ink)] outline-none w-full sm:w-64"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAnsweringId(item.id);
                          setAnswerDraft('');
                        }}
                        className="font-mono-code text-[11.5px] mobile-read-13 px-2 py-0.5 rounded-md border border-dashed border-[var(--border-strong)] text-[var(--ink-muted)] hover:text-[var(--confirmed)] hover:border-[var(--confirmed)] hover:bg-[var(--confirmed-bg)] transition-colors shrink-0 cursor-pointer"
                      >
                        + Set answer
                      </button>
                    )}
                  </div>
                  <div className="row-actions shrink-0 flex items-center gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onDeleteMissing(item.id)}
                      className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--missing)] hover:bg-[var(--missing-bg)] cursor-pointer"
                      aria-label="Remove missing decision"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M18 6L6 18M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
