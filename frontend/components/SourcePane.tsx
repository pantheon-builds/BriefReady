'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BriefState, SourceMode } from '@/types/brief';
import { computeVerificationSpans, sourceDisplay, triggerButtonRipple } from '@/lib/formatters';

interface SourcePaneProps {
  brief: BriefState;
  collapsed: boolean;
  hasSwept: boolean;
  pinnedQuote: string | null;
  hoveredQuote: string | null;
  forceHighlightsTick: number;
  piiEnabled?: boolean;
  maskedCount?: number;
  maskLocked?: boolean;
  canReveal?: boolean;
  onTogglePii?: () => void;
  onReveal?: () => void;
  onClose: () => void;
  onPinQuote: (quote: string | null) => void;
  onHoverQuote: (quote: string | null) => void;
  onReverify: (newText: string) => void;
}

export default function SourcePane({
  brief,
  collapsed,
  hasSwept,
  pinnedQuote,
  hoveredQuote,
  forceHighlightsTick,
  piiEnabled = false,
  maskedCount = 0,
  maskLocked = false,
  canReveal = false,
  onTogglePii,
  onReveal,
  onClose,
  onPinQuote,
  onHoverQuote,
  onReverify,
}: SourcePaneProps) {
  const [mode, setMode] = useState<SourceMode>('highlights');
  const [draftText, setDraftText] = useState(brief.original_request);
  const segRef = useRef<HTMLDivElement | null>(null);
  const indRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftText(brief.original_request);
    setMode('highlights');
  }, [brief.original_request]);

  useEffect(() => {
    if (forceHighlightsTick > 0) {
      setMode('highlights');
    }
  }, [forceHighlightsTick]);

  useLayoutEffect(() => {
    const syncIndicator = () => {
      const container = segRef.current;
      const ind = indRef.current;
      if (!container || !ind) return;
      const activeBtn = container.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      if (!activeBtn) return;
      const cRect = container.getBoundingClientRect();
      const bRect = activeBtn.getBoundingClientRect();
      if (bRect.width === 0) return;
      ind.style.width = `${bRect.width}px`;
      ind.style.transform = `translateX(${bRect.left - cRect.left - 3}px)`;
    };
    syncIndicator();
    window.addEventListener('resize', syncIndicator);
    return () => window.removeEventListener('resize', syncIndicator);
  }, [mode, collapsed]);

  const spans = computeVerificationSpans(brief);
  const chosen = spans.find((sp) => sp.key === pinnedQuote);
  const visibleSpans = chosen
    ? spans.filter((sp) => sp === chosen || sp.end <= chosen.start || sp.start >= chosen.end)
    : spans;
  const src = sourceDisplay(brief).text;
  const segments: Array<{ text: string; quote?: string; type?: 'confirmed' | 'unclear' }> = [];
  let cursor = 0;

  for (const sp of visibleSpans) {
    if (sp.start < cursor) continue;
    if (sp.start > cursor) segments.push({ text: src.slice(cursor, sp.start) });
    segments.push({ text: src.slice(sp.start, sp.end), quote: sp.key || sp.quote, type: sp.type });
    cursor = sp.end;
  }
  if (cursor < src.length) segments.push({ text: src.slice(cursor) });

  return (
    <aside className="studio-pane-left border-b lg:border-b-0 lg:border-r border-[var(--border)] bg-[var(--surface-pane-left)] flex flex-col min-h-0 lg:h-full lg:overflow-hidden">
      <div className="px-5 sm:px-6 py-3.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Client Message
          </span>
          {pinnedQuote && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--confirmed-bg)] text-[var(--confirmed)]">
              <span>Pinned</span>
              <button
                type="button"
                onClick={() => onPinQuote(null)}
                className="hover:opacity-70 ml-0.5 cursor-pointer"
                aria-label="Clear pinned quote"
              >
                ×
              </button>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onTogglePii && (
            <button
              type="button"
              id="r3-pii-toggle-studio"
              onClick={onTogglePii}
              aria-pressed={piiEnabled}
              title={
                piiEnabled
                  ? 'Phone numbers, emails, and UPI IDs stay hidden in exports'
                  : 'Click to hide phone numbers, emails, and UPI IDs in exports'
              }
              className="r3-pii-pill"
            >
              <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              <span>
                {piiEnabled
                  ? maskedCount > 0
                    ? `Hidden (${maskedCount})`
                    : maskLocked
                    ? 'Contacts hidden'
                    : 'Hide contacts'
                  : 'Hide contacts: Off'}
              </span>
            </button>
          )}

          {canReveal && onReveal && (
            <button
              type="button"
              id="r3-pii-reveal-btn"
              onClick={onReveal}
              className="r3-press inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-1 rounded-md border border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)] hover:border-[var(--border)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              title="Temporarily view original contact details on this device (auto-hides on tab switch)"
            >
              <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>Reveal</span>
            </button>
          )}

          <div ref={segRef} className="seg-control" role="tablist" aria-label="Source view mode">
            <div ref={indRef} className="seg-indicator" />
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'highlights'}
              onClick={() => setMode('highlights')}
              className="seg-btn !py-1 !px-2.5 !text-[12px]"
            >
              Highlights
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'edit'}
              disabled={!!brief.messages && brief.messages.length > 1}
              title={
                brief.messages && brief.messages.length > 1
                  ? 'Use + Add new reply in the brief pane to keep speakers separate'
                  : 'Edit client message'
              }
              onClick={() => {
                setDraftText(brief.original_request);
                setMode('edit');
              }}
              className="seg-btn !py-1 !px-2.5 !text-[12px]"
            >
              Edit
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            title="Hide client message pane"
            aria-label="Hide client message pane"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <line x1="9" y1="3" x2="9" y2="21" />
              <polyline points="15 9 12 12 15 15" />
            </svg>
          </button>
        </div>
      </div>

      <div className="source-scroll-body px-5 sm:px-7 py-5 sm:py-6 overflow-y-auto overscroll-contain max-h-[260px] lg:max-h-none flex-1 min-h-0">
        {mode === 'highlights' ? (
          <p key="highlights" className="mode-enter text-[15px] leading-[1.82] text-[var(--ink)] whitespace-pre-wrap font-normal">
            {segments.map((seg, i) =>
              seg.quote ? (
                <mark
                  key={`${seg.quote}-${i}`}
                  data-quote={seg.quote}
                  onMouseEnter={() => onHoverQuote(seg.quote || null)}
                  onMouseLeave={() => onHoverQuote(null)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onPinQuote(seg.quote || null);
                    }
                  }}
                  onClick={() => onPinQuote(pinnedQuote === seg.quote ? null : seg.quote || null)}
                  className={`quote-mark ${
                    seg.type === 'confirmed' ? 'quote-mark-confirmed' : 'quote-mark-unclear'
                  } ${!hasSwept ? 'animate-sweep' : ''} ${
                    pinnedQuote === seg.quote
                      ? 'is-pinned'
                      : hoveredQuote === seg.quote
                      ? 'is-hovered'
                      : ''
                  }`}
                >
                  {seg.text}
                </mark>
              ) : (
                <span key={i}>{seg.text}</span>
              )
            )}
          </p>
        ) : (
          <div key="edit" className="mode-enter flex flex-col h-full">
            <textarea
              rows={10}
              maxLength={8000}
              aria-label="Edit client source"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full flex-1 bg-transparent border-0 outline-none resize-none text-[15px] leading-[1.78] text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            <div className="pt-4 mt-4 border-t border-[var(--border)] flex items-center justify-between gap-2">
              <span className="font-mono-code text-[11.5px] text-[var(--ink-muted)]">
                {draftText.length} / 8000
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMode('highlights')}
                  className="text-[12.5px] font-medium px-3 py-1.5 rounded-md text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="reverify-btn"
                  type="button"
                  onClick={(e) => {
                    triggerButtonRipple(e);
                    setMode('highlights');
                    onReverify(draftText);
                  }}
                  className="ripple-btn text-[12.5px] font-medium px-3.5 py-1.5 rounded-md bg-[var(--ink)] text-[var(--bg)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Re-verify
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="px-5 sm:px-7 py-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--ink-muted)]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--confirmed-wash)] border-b border-[var(--confirmed)]" />
            <span>Confirmed quote</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-[var(--unclear-wash)] border-b border-dashed border-[var(--unclear)]" />
            <span>Unclear wording</span>
          </span>
        </div>
        <span className="font-mono-code text-[11px]">Click quotes to pin</span>
      </div>
    </aside>
  );
}
