'use client';

import { useEffect, useRef, useState } from 'react';
import type { BriefState } from '@/types/brief';
import { computeVerificationSpans } from '@/lib/formatters';
import InlineEditableText from './InlineEditableText';
import { CopyMorphButton } from './Round3Tools';
import Round3TrustPanel from './Round3TrustPanel';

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
  onCopyQuestions: () => Promise<boolean>;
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
  onAddTemplate: (decision: string) => void;
  onResolveConflict: (id: string, value: string) => void;
}

const MISSING_TEMPLATES: Record<string, string[]> = {
  'Art & Portrait': ['Subject & reference approval', 'Medium & final dimensions', 'Booking advance & revision limits', 'Commercial usage rights', 'Original artwork vs. digital delivery'],
  'Photo / Event': ['Event dates & coverage hours', 'Total shoot fee & booking advance', 'RAW file ownership & turnaround date', 'Venue & drone permissions', 'Cancellation & rescheduling terms'],
  Website: ['Page list & sitemap', 'Domain & hosting ownership', 'Content & copywriting ownership'],
  'Mobile App': ['iOS / Android platforms', 'Test devices & QA scope', 'App Store / Play Store release'],
  Branding: ['Deliverable formats (SVG, PNG, Figma, PDF)', 'Brand guidelines doc vs. logo-only', 'Commercial & font licensing rights'],
  Content: ['Target audience & goal', 'Format & word count', 'Brand voice & reference links', 'Publishing rights & revision policy'],
  SaaS: ['User roles & permissions', 'Third-party integrations', 'Data privacy & security scope'],
};

function defaultTemplateCategory(brief: BriefState): string {
  const cat = brief.project_classification?.category;
  const label = (brief.project_classification?.label || brief.title || '').toLowerCase();
  if (cat === 'mobile') return 'Mobile App';
  if (cat === 'branding') return 'Branding';
  if (cat === 'saas') return 'SaaS';
  if (/portrait|sketch|art|canvas|paint|illustrat/.test(label)) return 'Art & Portrait';
  if (/photo|wedding|shoot|event|video|drone/.test(label)) return 'Photo / Event';
  if (/content|blog|copy|article|script/.test(label)) return 'Content';
  return 'Website';
}

function quietEditCaption(provenance?: BriefState['confirmed'][number]['provenance']) {
  if (provenance === 'user_edited') return 'Edited by you · reconfirm with client';
  if (provenance === 'user_added') return 'Added by you · reconfirm with client';
  if (provenance === 'system_suggested') return 'Suggested · review before quoting';
  return null;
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
  onAddTemplate,
  onResolveConflict,
}: BriefPanelProps) {
  const [templateCat, setTemplateCat] = useState<string>(() => defaultTemplateCategory(brief));
  const [exitingChips, setExitingChips] = useState<Set<string>>(() => new Set());
  const [recentlyAddedDecision, setRecentlyAddedDecision] = useState<string | null>(null);
  const [traceOpen, setTraceOpen] = useState(false);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');
  const chipTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const landTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (traceToggleTick > 0) setTraceOpen((v) => !v);
  }, [traceToggleTick]);

  useEffect(() => {
    setTemplateCat(defaultTemplateCategory(brief));
  }, [brief.project_classification?.category, brief.project_classification?.label]);

  useEffect(() => {
    const timers = chipTimersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      if (landTimerRef.current) clearTimeout(landTimerRef.current);
    };
  }, []);

  const c = brief.confirmed.filter((i) => i.provenance === 'source_verified').length;
  const manualCount = brief.confirmed.length - c;
  const u = brief.unclear.length;
  const m = brief.missing.length;
  const total = Math.max(c + u + m, 1);
  const spans = computeVerificationSpans(brief);
  const exactCount = spans.filter((s) => s.status === 'EXACT_MATCH').length;

  const existingDecisions = new Set(brief.missing.map((item) => item.decision.trim().toLowerCase()));
  const availableTemplates = (MISSING_TEMPLATES[templateCat] || []).filter(
    (t) => !existingDecisions.has(t.trim().toLowerCase())
  );

  const handlePickTemplate = (decision: string) => {
    if (chipTimersRef.current.has(decision)) return;
    setExitingChips((prev) => {
      const next = new Set(prev);
      next.add(decision);
      return next;
    });
    const t = setTimeout(() => {
      chipTimersRef.current.delete(decision);
      setExitingChips((prev) => {
        const next = new Set(prev);
        next.delete(decision);
        return next;
      });
      onAddTemplate(decision);
      setRecentlyAddedDecision(decision);
      if (landTimerRef.current) clearTimeout(landTimerRef.current);
      landTimerRef.current = setTimeout(() => setRecentlyAddedDecision(null), 320);
    }, 150);
    chipTimersRef.current.set(decision, t);
  };

  return (
    <div id="panel-brief" className="space-y-7">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
              <span className="w-2 h-2 rounded-full bg-[var(--confirmed)]" />
              {c} Confirmed{manualCount > 0 ? ` · ${manualCount} edited` : ''}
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
            className="inline-flex items-center gap-1 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] transition-colors cursor-pointer"
            aria-expanded={traceOpen}
          >
            <span id="trace-summary-label">{exactCount} quotes matched</span>
            <svg
              className={`transition-transform duration-150 ${traceOpen ? 'rotate-180' : ''}`}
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

        <div className={`r3-collapse-grid ${traceOpen ? 'is-open' : ''}`}>
          <div className="overflow-hidden">
            <div className="mt-3 pt-3 border-t border-[var(--border)] text-[12.5px] space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                  Quotes matched in chat
                </span>
                <span className="text-[11.5px] text-[var(--confirmed)]">
                  {brief.gate_stats
                    ? brief.gate_stats.ungrounded_confirmed_count === 0
                      ? 'Every confirmed point is word-for-word'
                      : `${brief.gate_stats.ungrounded_confirmed_count} point(s) need manual check`
                    : 'Matched against client message'}
                </span>
              </div>
              {spans.length === 0 ? (
                <p className="text-[var(--ink-muted)]">No exact quotes matched yet.</p>
              ) : (
                spans.map((sp, i) => (
                  <button
                    key={`${sp.start}-${i}`}
                    type="button"
                    onClick={() => onPinQuote(sp.key || sp.quote)}
                    className="r3-row-hover w-full text-left py-1 px-1.5 -mx-1.5 rounded-md flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="text-[var(--ink)] truncate">“{sp.quote}”</span>
                    <span
                      className={`shrink-0 text-[11.5px] font-medium ${
                        sp.type === 'confirmed' ? 'text-[var(--confirmed)]' : 'text-[var(--unclear)]'
                      }`}
                    >
                      {sp.type === 'confirmed' ? 'Exact quote' : 'Needs clarity'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

      </div>

      <Round3TrustPanel brief={brief} onResolve={onResolveConflict} />

      {(() => {
        const editedCount = brief.confirmed.filter((i) => i.provenance === 'user_edited').length;
        const addedCount = brief.confirmed.filter((i) => i.provenance === 'user_added').length;
        const blockedCount = brief.blocked_claims?.length || 0;
        if (editedCount === 0 && addedCount === 0 && blockedCount === 0) return null;
        return (
          <div
            id="r3-gate-strip"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[var(--ink-muted)]"
          >
            {c > 0 && <span id="r3-gate-verified-pill">{c} verified from chat</span>}
            {editedCount > 0 && (
              <span id="r3-gate-edited-pill" className="text-[var(--unclear)] font-medium">
                {editedCount} edited by you
              </span>
            )}
            {addedCount > 0 && (
              <span id="r3-gate-added-pill" className="text-[var(--ink-secondary)] font-medium">
                {addedCount} added by you
              </span>
            )}
            {blockedCount > 0 && (
              <span id="r3-gate-blocked-pill" className="text-[var(--missing)] font-medium">
                {blockedCount} blocked by gate
              </span>
            )}
          </div>
        );
      })()}

      <div id="brief-questions-cta" className="py-2.5 border-y border-[var(--border)] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[var(--confirmed)] shrink-0" />
          <span className="text-[13px] text-[var(--ink)]">
            <strong className="font-semibold">{brief.questions.length}</strong> client{' '}
            {brief.questions.length === 1 ? 'question' : 'questions'} ready to send before quoting
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <CopyMorphButton
            onCopy={onCopyQuestions}
            className="r3-press px-3 py-1.5 rounded-lg bg-[var(--confirmed)] text-[var(--on-confirmed)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
          >
            Copy for WhatsApp
          </CopyMorphButton>
          <button
            type="button"
            onClick={onReviewQuestions}
            className="r3-press px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] text-[12.5px] font-medium transition-colors cursor-pointer"
          >
            Review →
          </button>
        </div>
      </div>

      {/* 1. CONFIRMED */}
      <section id="sec-confirmed" className="scroll-mt-24">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--confirmed)]">
            Confirmed <span className="font-mono-code text-[var(--ink-muted)] ml-1">{brief.confirmed.length}</span>
          </h2>
          <button
            type="button"
            onClick={onAddConfirmed}
            className="text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            + Add
          </button>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {brief.confirmed.length === 0 ? (
            <p className="py-4 text-[13.5px] text-[var(--ink-muted)] italic">
              No confirmed items yet. Click “+ Add” or confirm an unclear/missing item.
            </p>
          ) : (
            brief.confirmed.map((item, idx) => {
              const editNote = quietEditCaption(item.provenance);
              return (
                <div
                  key={item.id}
                  data-claim-id={item.id}
                  onMouseEnter={() => item.quote && onHoverQuote(item.id)}
                  onMouseLeave={() => onHoverQuote(null)}
                  style={!hasSwept ? { animationDelay: `${Math.min(idx, 10) * 22}ms` } : undefined}
                  className={`doc-row py-3.5 flex items-start gap-3 group ${!hasSwept ? 'r3-stagger-in' : ''} ${
                    pinnedQuote && item.id === pinnedQuote ? 'is-pinned-row' : ''
                  } ${hoveredQuote && item.id === hoveredQuote ? 'is-linked-hover' : ''} ${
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
                    {editNote && (
                      <p className="mt-1 text-[11.5px] text-[var(--unclear)]">{editNote}</p>
                    )}
                    {item.originalQuote && (
                      <p className="mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
                        Original wording: “{item.originalQuote}”
                      </p>
                    )}
                    {item.quote && spans.some((sp) => sp.key === item.id) && (
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <button
                          type="button"
                          aria-pressed={pinnedQuote === item.id}
                          onClick={() => onPinQuote(pinnedQuote === item.id ? null : item.id)}
                          className="quote-chip inline-flex items-center gap-1.5 max-w-full text-left text-[12px] text-[var(--confirmed)] hover:underline cursor-pointer"
                        >
                          <span className="opacity-65">↳</span>
                          <span className="truncate">“{item.quote}”</span>
                          {pinnedQuote === item.id && (
                            <span className="shrink-0 text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--confirmed-bg)] text-[var(--confirmed)]">
                              Pinned
                            </span>
                          )}
                        </button>
                        {item.speaker_role && (
                          <span className="text-[11px] text-[var(--ink-muted)]">— {item.speaker_role}</span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="row-actions shrink-0 flex items-center gap-1 pt-0.5">
                    {item.quote && spans.some((sp) => sp.key === item.id) && (
                      <button
                        type="button"
                        aria-pressed={pinnedQuote === item.id}
                        onClick={() => onPinQuote(pinnedQuote === item.id ? null : item.id)}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          pinnedQuote === item.id
                            ? 'text-[var(--confirmed)] bg-[var(--confirmed-bg)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--confirmed)] hover:bg-[var(--confirmed-bg)]'
                        }`}
                        title={pinnedQuote === item.id ? 'Unpin quote' : 'Pin quote in client message'}
                        aria-label={pinnedQuote === item.id ? 'Unpin quote' : 'Pin quote in client message'}
                      >
                        <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill={pinnedQuote === item.id ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 17v5" />
                          <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
                        </svg>
                      </button>
                    )}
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
              );
            })
          )}
        </div>
      </section>

      {/* 2. UNCLEAR */}
      <section id="sec-unclear" className="scroll-mt-24">
        <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--unclear)]">
            Unclear <span className="font-mono-code text-[var(--ink-muted)] ml-1">{u}</span>
          </h2>
          <button
            type="button"
            onClick={onAddUnclear}
            className="text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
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
                data-claim-id={item.id}
                onMouseEnter={() => item.quote_if_available && onHoverQuote(item.id)}
                onMouseLeave={() => onHoverQuote(null)}
                data-bucket="unclear"
                style={!hasSwept ? { animationDelay: `${Math.min(c + idx, 10) * 22}ms` } : undefined}
                className={`doc-row py-3.5 flex items-start gap-3 group ${!hasSwept ? 'r3-stagger-in' : ''} ${
                  pinnedQuote && item.id === pinnedQuote ? 'is-pinned-row' : ''
                } ${hoveredQuote && item.id === hoveredQuote ? 'is-linked-hover' : ''}`}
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
                  {item.quote_if_available && spans.some((sp) => sp.key === item.id) && (
                    <button
                      type="button"
                      aria-pressed={pinnedQuote === item.id}
                      onClick={() => onPinQuote(pinnedQuote === item.id ? null : item.id)}
                      className="quote-chip mt-1 inline-flex items-center gap-1.5 max-w-full text-left text-[12px] text-[var(--unclear)] hover:underline cursor-pointer"
                    >
                      <span className="opacity-65">↳</span>
                      <span className="truncate">“{item.quote_if_available}”</span>
                      {pinnedQuote === item.id && (
                        <span className="shrink-0 text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--unclear-bg)] text-[var(--unclear)]">
                          Pinned
                        </span>
                      )}
                    </button>
                  )}
                </div>
                <div className="row-actions shrink-0 flex items-center gap-1 pt-0.5">
                  {item.quote_if_available && spans.some((sp) => sp.key === item.id) && (
                    <button
                      type="button"
                      aria-pressed={pinnedQuote === item.id}
                      onClick={() => onPinQuote(pinnedQuote === item.id ? null : item.id)}
                      className={`p-1 rounded transition-colors cursor-pointer ${
                        pinnedQuote === item.id
                          ? 'text-[var(--unclear)] bg-[var(--unclear-bg)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--unclear)] hover:bg-[var(--unclear-bg)]'
                      }`}
                      title={pinnedQuote === item.id ? 'Unpin quote' : 'Pin quote in client message'}
                      aria-label={pinnedQuote === item.id ? 'Unpin quote' : 'Pin quote in client message'}
                    >
                      <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill={pinnedQuote === item.id ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 17v5" />
                        <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
                      </svg>
                    </button>
                  )}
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
          <button
            type="button"
            onClick={onAddMissing}
            className="text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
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
              const justLanded =
                recentlyAddedDecision !== null &&
                item.decision.trim().toLowerCase() === recentlyAddedDecision.trim().toLowerCase();
              return (
                <div
                  key={item.id}
                  style={!hasSwept ? { animationDelay: `${Math.min(c + u + idx, 10) * 22}ms` } : undefined}
                  className={`doc-row py-3.5 flex items-start gap-3 group ${!hasSwept ? 'r3-stagger-in' : ''} ${
                    justLanded ? 'r3-row-landed' : ''
                  }`}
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
                      <span className="inline-block mt-1 text-[11px] mobile-read-13 px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--ink-muted)]">
                        To be confirmed
                      </span>
                    </div>
                    {isAnswering ? (
                      <div className="flex items-center gap-1.5 w-full sm:w-auto">
                        <input
                          type="text"
                          autoFocus
                          aria-label={`Agreed answer for ${item.decision || 'missing decision'}`}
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
                            if (!answerDraft.trim()) {
                              setAnsweringId(null);
                              setAnswerDraft('');
                            }
                          }}
                          placeholder="Type agreed answer & press Enter…"
                          className="text-[13px] px-2.5 py-1.5 rounded-md border border-[var(--confirmed)] bg-[var(--surface-subtle)] text-[var(--ink)] outline-none flex-1 sm:w-60"
                        />
                        {answerDraft.trim() && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              onResolveMissing(item.id, answerDraft.trim());
                              setAnsweringId(null);
                              setAnswerDraft('');
                            }}
                            className="r3-press shrink-0 px-2.5 py-1.5 rounded-md bg-[var(--confirmed)] text-[var(--on-confirmed)] text-[12px] font-medium cursor-pointer"
                          >
                            Save
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAnsweringId(item.id);
                          setAnswerDraft('');
                        }}
                        className="r3-press text-[11.5px] mobile-read-13 px-2 py-0.5 rounded-md border border-dashed border-[var(--border-strong)] text-[var(--ink-muted)] hover:text-[var(--confirmed)] hover:border-[var(--confirmed)] hover:bg-[var(--confirmed-bg)] transition-colors shrink-0 cursor-pointer"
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

        {/* Smart Missing-Decision Templates (editorial underlined tabs + auto-hiding hairline chips) */}
        <div className="mt-5 pt-4 border-t border-[var(--border)]">
          <p className="text-[11.5px] font-medium text-[var(--ink-muted)] mb-2">
            Common missing decisions by project type
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--border)] mb-3">
            {Object.keys(MISSING_TEMPLATES).map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={cat === templateCat}
                onClick={() => setTemplateCat(cat)}
                className={`r3-tab-underline ${cat === templateCat ? 'is-active' : ''}`}
              >
                {cat}
              </button>
            ))}
          </div>
          {availableTemplates.length === 0 ? (
            <p className="text-[12px] text-[var(--ink-muted)]">
              All {templateCat} suggestions are already in your brief.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {availableTemplates.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handlePickTemplate(t)}
                  className={`r3-press text-[12px] px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--ink)] transition-colors cursor-pointer ${
                    exitingChips.has(t) ? 'r3-chip-exiting' : ''
                  }`}
                >
                  + {t}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
