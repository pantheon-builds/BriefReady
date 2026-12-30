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
  // Prefer the selected span when two valid claims overlap.
  const chosen = spans.find(sp => sp.key === pinnedQuote);
  const visibleSpans = chosen ? spans.filter(sp => sp === chosen || sp.end <= chosen.start || sp.start >= chosen.end) : spans;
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
      <div className="px-5 sm:px-7 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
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

        <div className="flex items-center gap-2 shrink-0">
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
              title={brief.messages && brief.messages.length > 1 ? 'Use Conversation & project type to retain speaker attribution' : 'Edit client message'}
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
            className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            title="Hide client message pane"
            aria-label="Hide client message pane"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <div className="source-scroll-body p-5 sm:p-7 overflow-y-auto overscroll-contain max-h-[240px] lg:max-h-none flex-1 min-h-0">
        {mode === 'highlights' ? (
          <p key="highlights" className="mode-enter text-[14.5px] leading-[1.78] text-[var(--ink)] whitespace-pre-wrap">
            {segments.map((seg, i) =>
              seg.quote ? (
                <mark
                  key={`${seg.quote}-${i}`}
                  data-quote={seg.quote}
                  onMouseEnter={() => onHoverQuote(seg.quote || null)}
                  onMouseLeave={() => onHoverQuote(null)}
                  role="button" tabIndex={0}
                  onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPinQuote(seg.quote || null); } }}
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
          <div key="edit" className="mode-enter flex flex-col gap-3">
            <textarea
              rows={7}
              aria-label="Edit client source"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-3 text-base md:text-sm leading-relaxed text-[var(--ink)] outline-none resize-y"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-code text-[11.5px] text-[var(--ink-muted)]">
                {draftText.length} / 8000
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMode('highlights')}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[12.5px] text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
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
                  className="ripple-btn px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
                >
                  Re-verify
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Legend Bar matching locked mock */}
      <div className="px-5 sm:px-7 py-2.5 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[var(--ink-muted)]">
        <div className="flex items-center gap-3.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--confirmed)]" />
            Confirmed quote
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--unclear)]" />
            Unclear wording
          </span>
        </div>
        <span className="hidden sm:inline text-[var(--ink-secondary)]">Click quotes to pin</span>
      </div>
    </aside>
  );
}
