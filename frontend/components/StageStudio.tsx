'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BriefState, CopyFormat, StudioTab } from '@/types/brief';
import { triggerButtonRipple } from '@/lib/formatters';
import SourcePane from './SourcePane';
import BriefPanel from './BriefPanel';
import ChecklistPanel from './ChecklistPanel';
import QuestionsPanel from './QuestionsPanel';

const TAB_INDEX: Record<StudioTab, number> = { brief: 0, checklist: 1, questions: 2 };

interface StageStudioProps {
  active: boolean;
  brief: BriefState | null;
  activeTab: StudioTab;
  sourceCollapsed: boolean;
  usedFallback: boolean;
  hasSwept: boolean;
  editedStamp: string;
  auditStamp: string;
  justPromotedId: string | null;
  badgeBumpTick: number;
  traceToggleTick: number;
  autoFocusId: string | null;
  onClearAutoFocus: () => void;
  onChangeTab: (tab: StudioTab) => void;
  onToggleSource: (collapsed: boolean) => void;
  onUpdateTitle: (title: string) => void;
  onCopy: (format: CopyFormat) => void;
  onReverify: (newText: string) => void;
  onRetryFallback: () => void;
  handlers: {
    updateConfirmed: (id: string, text: string) => void;
    deleteConfirmed: (id: string) => void;
    addConfirmed: () => void;
    updateUnclear: (id: string, text: string) => void;
    deleteUnclear: (id: string) => void;
    promoteUnclear: (id: string) => void;
    askUnclear: (id: string) => void;
    addUnclear: () => void;
    updateMissing: (id: string, decision: string) => void;
    deleteMissing: (id: string) => void;
    resolveMissing: (id: string, answer: string) => void;
    addMissing: () => void;
    toggleChecklist: (id: string) => void;
    updateChecklist: (id: string, text: string) => void;
    moveChecklist: (idx: number, dir: -1 | 1) => void;
    reorderChecklist: (fromIdx: number, toIdx: number) => void;
    deleteChecklist: (id: string) => void;
    addChecklist: () => void;
    toggleQuestionPriority: (id: string) => void;
    updateQuestion: (id: string, text: string) => void;
    moveQuestion: (idx: number, dir: -1 | 1) => void;
    reorderQuestion: (fromIdx: number, toIdx: number) => void;
    deleteQuestion: (id: string) => void;
    addQuestion: () => void;
  };
}

export default function StageStudio({
  active,
  brief,
  activeTab,
  sourceCollapsed,
  usedFallback,
  hasSwept,
  editedStamp,
  auditStamp,
  justPromotedId,
  badgeBumpTick,
  traceToggleTick,
  autoFocusId,
  onClearAutoFocus,
  onChangeTab,
  onToggleSource,
  onUpdateTitle,
  onCopy,
  onReverify,
  onRetryFallback,
  handlers,
}: StageStudioProps) {
  const [pinnedQuote, setPinnedQuote] = useState<string | null>(null);
  const [hoveredQuote, setHoveredQuote] = useState<string | null>(null);
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const [forceHighlightsTick, setForceHighlightsTick] = useState(0);
  const [tabSlideClass, setTabSlideClass] = useState('');
  const [activeSec, setActiveSec] = useState<string>('sec-confirmed');

  const prevTabRef = useRef<StudioTab>(activeTab);
  const tabSegRef = useRef<HTMLDivElement | null>(null);
  const tabIndRef = useRef<HTMLDivElement | null>(null);
  const copyWrapRef = useRef<HTMLDivElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPinnedQuote(null);
    setHoveredQuote(null);
    setCopyMenuOpen(false);
  }, [brief?.original_request]);

  useEffect(() => {
    const prev = prevTabRef.current;
    if (prev !== activeTab) {
      setTabSlideClass(TAB_INDEX[activeTab] > TAB_INDEX[prev] ? 'tab-enter-right' : 'tab-enter-left');
      prevTabRef.current = activeTab;
    }
  }, [activeTab]);

  useEffect(() => {
    if (!copyMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (copyWrapRef.current && !copyWrapRef.current.contains(e.target as Node)) {
        setCopyMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCopyMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [copyMenuOpen]);

  useLayoutEffect(() => {
    const syncIndicator = () => {
      const container = tabSegRef.current;
      const ind = tabIndRef.current;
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
  }, [activeTab, active, brief, sourceCollapsed]);

  const handlePinQuote = (quote: string | null) => {
    setPinnedQuote(quote);
    if (!quote) return;
    if (sourceCollapsed) onToggleSource(false);
    setForceHighlightsTick((t) => t + 1);
    requestAnimationFrame(() => {
      const marks = document.querySelectorAll<HTMLElement>('.studio-pane-left mark[data-quote]');
      for (const el of marks) {
        if (el.dataset.quote === quote) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          break;
        }
      }
    });
  };

  if (!brief) {
    return <section id="stage-studio" className="stage-panel stage-hidden" aria-hidden="true" />;
  }

  const briefCount = brief.confirmed.length + brief.unclear.length + brief.missing.length;
  const doneCount = brief.checklist.filter((i) => i.status === 'done').length;
  const isPartial = !usedFallback && brief.status === 'partial';
  const showStatusBanner = usedFallback || brief.status === 'fallback' || brief.status === 'partial';

  const primaryCopyLabel =
    activeTab === 'checklist'
      ? 'Copy Checklist'
      : activeTab === 'questions'
      ? 'Copy Questions'
      : 'Copy Brief';

  const scrollToSec = (id: string) => {
    setActiveSec(id);
    if (activeTab !== 'brief') onChangeTab('brief');
    requestAnimationFrame(() => {
      const target = document.getElementById(id);
      const container = rightPaneRef.current;
      if (!target) return;
      if (container && window.innerWidth >= 1024) {
        const cRect = container.getBoundingClientRect();
        const tRect = target.getBoundingClientRect();
        const nextTop = container.scrollTop + (tRect.top - cRect.top) - 76;
        container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
      } else {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };

  const handleRightPaneScroll = () => {
    const container = rightPaneRef.current;
    if (!container || activeTab !== 'brief') return;
    const cTop = container.getBoundingClientRect().top + 120;
    const ids = ['sec-confirmed', 'sec-unclear', 'sec-missing'];
    let current = ids[0];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top <= cTop) {
        current = id;
      }
    }
    setActiveSec(current);
  };

  return (
    <section
      id="stage-studio"
      className={`stage-panel ${active ? 'stage-active' : 'stage-hidden'} ${
        sourceCollapsed ? 'source-collapsed' : ''
      } relative flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[38%_62%] lg:grid-rows-[minmax(0,1fr)] min-h-[calc(100vh-56px)] lg:h-[calc(100vh-56px)] lg:max-h-[calc(100vh-56px)] lg:overflow-hidden`}
    >
      <SourcePane
        brief={brief}
        collapsed={sourceCollapsed}
        hasSwept={hasSwept}
        pinnedQuote={pinnedQuote}
        hoveredQuote={hoveredQuote}
        forceHighlightsTick={forceHighlightsTick}
        onClose={() => onToggleSource(true)}
        onPinQuote={handlePinQuote}
        onHoverQuote={setHoveredQuote}
        onReverify={onReverify}
      />

      <div ref={rightPaneRef} onScroll={handleRightPaneScroll} className="studio-pane-right flex flex-col min-w-0 min-h-0 bg-[var(--surface)] relative lg:h-full lg:overflow-y-auto overscroll-contain">
        <div className="sticky top-14 lg:top-0 z-20 px-4 sm:px-7 py-2.5 border-b border-[var(--border)] bg-[var(--surface-bar)] backdrop-blur-md flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 order-1 md:order-1">
            {sourceCollapsed && (
              <button
                type="button"
                onClick={() => onToggleSource(false)}
                className="inline-flex items-center gap-1.5 h-[34px] px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M9 3v18" />
                </svg>
                <span>Message</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 order-2 md:order-3 ml-auto md:ml-0">
            {auditStamp && (
              <span className="hidden sm:inline font-mono-code text-[11px] text-[var(--ink-muted)]">
                {auditStamp}
              </span>
            )}

            <div ref={copyWrapRef} className="relative">
              <div
                id="copy-split-group"
                className="inline-flex items-stretch h-[34px] rounded-lg bg-[var(--ink)] text-[var(--bg)] shadow-sm overflow-hidden"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    triggerButtonRipple(e);
                    onCopy(activeTab === 'questions' ? 'questions' : 'plain');
                  }}
                  className="ripple-btn inline-flex items-center gap-1.5 px-3 text-[13px] font-medium hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <span>{primaryCopyLabel}</span>
                </button>
                <span className="split-divider w-[1px] my-1.5 bg-white/20 shrink-0" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setCopyMenuOpen((v) => !v)}
                  className="inline-flex items-center justify-center w-8 hover:opacity-85 transition-opacity cursor-pointer"
                  aria-label="More copy formats"
                  aria-haspopup="menu"
                  aria-expanded={copyMenuOpen}
                >
                  <svg
                    className={`transition-transform duration-150 ${copyMenuOpen ? 'rotate-180' : ''}`}
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
              </div>

              <div
                role="menu"
                className={`popover-menu ${copyMenuOpen ? 'open' : ''} absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-1.5 z-30`}
                style={{ boxShadow: 'var(--shadow-float)' }}
              >
                {(
                  [
                    ['plain', 'WhatsApp / Plain Text', 'Clean'],
                    ['markdown', 'Markdown Brief', '.md'],
                    ['email', 'Client Email Draft', 'Email'],
                  ] as [CopyFormat, string, string][]
                ).map(([fmt, label, hint]) => (
                  <button
                    key={fmt}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCopyMenuOpen(false);
                      onCopy(fmt);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>{label}</span>
                    <span className="font-mono-code text-[10.5px] text-[var(--ink-muted)]">{hint}</span>
                  </button>
                ))}
                <div className="my-1 border-t border-[var(--border)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCopyMenuOpen(false);
                    onCopy('questions');
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Questions Reply Only</span>
                  <span className="font-mono-code text-[10.5px] text-[var(--confirmed)]">WA</span>
                </button>
              </div>
            </div>
          </div>

          <div
            ref={tabSegRef}
            className="seg-control order-3 md:order-2 w-full md:w-auto justify-center"
            role="tablist"
            aria-label="Brief workspace views"
          >
            <div ref={tabIndRef} className="seg-indicator" />
            {(
              [
                ['brief', 'Brief', String(briefCount), false],
                ['checklist', 'Checklist', `${doneCount}/${brief.checklist.length}`, false],
                ['questions', 'Questions', String(brief.questions.length), true],
              ] as [StudioTab, string, string, boolean][]
            ).map(([tab, label, badge, isQ]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                onClick={() => onChangeTab(tab)}
                className="seg-btn inline-flex items-center justify-center gap-1.5 flex-1 md:flex-initial"
              >
                <span>{label}</span>
                <span
                  key={isQ ? `q-${badgeBumpTick}` : tab}
                  className={`font-mono-code text-[11px] opacity-65 ${
                    isQ && badgeBumpTick > 0 ? 'badge-bump' : ''
                  }`}
                >
                  {badge}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 w-full max-w-[740px] mx-auto px-5 sm:px-9 py-7 sm:py-9">
          {showStatusBanner && (
            <div className="mb-6 rounded-xl border border-amber-500/35 bg-[var(--unclear-bg)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--ink)]">
              <span>
                <strong>{isPartial ? 'Partial extraction:' : 'Fallback mode:'}</strong>{' '}
                {brief.message ||
                  (isPartial
                    ? 'Some details could not be fully verified — review unclear items below.'
                    : 'Drafted deterministically while live extraction was unavailable.')}
              </span>
              <button
                type="button"
                onClick={onRetryFallback}
                className="text-[12.5px] font-medium text-[var(--unclear)] hover:underline cursor-pointer"
              >
                Retry live extraction
              </button>
            </div>
          )}

          <div className="mb-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1
                contentEditable
                suppressContentEditableWarning
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={(e) => onUpdateTitle(e.currentTarget.textContent?.trim() || brief.title)}
                className="inline-editable font-serif-editorial text-[30px] sm:text-[34px] leading-tight text-[var(--ink)] px-1 -mx-1"
              >
                {brief.title}
              </h1>
              <span className="font-mono-code text-[11px] text-[var(--ink-muted)]">{editedStamp}</span>
            </div>
          </div>

          <div key={activeTab} className={tabSlideClass}>
            {activeTab === 'brief' && (
              <BriefPanel
                brief={brief}
                hasSwept={hasSwept}
                pinnedQuote={pinnedQuote}
                hoveredQuote={hoveredQuote}
                justPromotedId={justPromotedId}
                traceToggleTick={traceToggleTick}
                autoFocusId={autoFocusId}
                onClearAutoFocus={onClearAutoFocus}
                onPinQuote={handlePinQuote}
                onHoverQuote={setHoveredQuote}
                onCopyQuestions={() => onCopy('questions')}
                onReviewQuestions={() => onChangeTab('questions')}
                onUpdateConfirmed={handlers.updateConfirmed}
                onDeleteConfirmed={handlers.deleteConfirmed}
                onAddConfirmed={handlers.addConfirmed}
                onUpdateUnclear={handlers.updateUnclear}
                onDeleteUnclear={handlers.deleteUnclear}
                onPromoteUnclear={handlers.promoteUnclear}
                onAskUnclear={handlers.askUnclear}
                onAddUnclear={handlers.addUnclear}
                onUpdateMissing={handlers.updateMissing}
                onDeleteMissing={handlers.deleteMissing}
                onResolveMissing={handlers.resolveMissing}
                onAddMissing={handlers.addMissing}
              />
            )}

            {activeTab === 'checklist' && (
              <ChecklistPanel
                items={brief.checklist}
                autoFocusId={autoFocusId}
                onClearAutoFocus={onClearAutoFocus}
                onToggle={handlers.toggleChecklist}
                onUpdate={handlers.updateChecklist}
                onMove={handlers.moveChecklist}
                onReorder={handlers.reorderChecklist}
                onDelete={handlers.deleteChecklist}
                onAdd={handlers.addChecklist}
              />
            )}

            {activeTab === 'questions' && (
              <QuestionsPanel
                questions={brief.questions}
                autoFocusId={autoFocusId}
                onClearAutoFocus={onClearAutoFocus}
                onTogglePriority={handlers.toggleQuestionPriority}
                onUpdate={handlers.updateQuestion}
                onMove={handlers.moveQuestion}
                onReorder={handlers.reorderQuestion}
                onDelete={handlers.deleteQuestion}
                onAdd={handlers.addQuestion}
                onCopyReply={() => onCopy('questions')}
              />
            )}
          </div>
        </div>
      </div>

        {activeTab === 'brief' && (
          <nav
            aria-label="Brief section jump"
            className="hidden xl:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 flex-col gap-2"
          >
            {(
              [
                ['sec-confirmed', 'Confirmed', 'var(--confirmed)'],
                ['sec-unclear', 'Unclear', 'var(--unclear)'],
                ['sec-missing', 'Missing Decisions', 'var(--missing)'],
              ] as [string, string, string][]
            ).map(([secId, label, color]) => (
              <button
                key={secId}
                type="button"
                onClick={() => scrollToSec(secId)}
                aria-label={`Jump to ${label}`}
                className="tick-btn group flex items-center justify-end gap-2 py-1.5 px-1 cursor-pointer"
              >
                <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity text-[11px] font-medium px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink)] shadow-sm whitespace-nowrap">
                  {label}
                </span>
                <span
                  className={`tick-bar block h-[2.5px] rounded-full transition-all ${
                    activeSec === secId ? 'w-6 opacity-100' : 'w-3.5 opacity-60 group-hover:w-5 group-hover:opacity-95'
                  }`}
                  style={{ backgroundColor: color }}
                />
              </button>
            ))}
          </nav>
        )}
    </section>
  );
}
