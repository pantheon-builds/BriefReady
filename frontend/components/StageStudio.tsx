'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { BriefState, CopyFormat, StudioTab, ClientMessage, ProjectCategory } from '@/types/brief';
import { formatFullBriefPlain, sourceDisplay, triggerButtonRipple } from '@/lib/formatters';
import { previewMask } from '@/lib/piiShield';
import SourcePane from './SourcePane';
import BriefPanel from './BriefPanel';
import ChecklistPanel from './ChecklistPanel';
import QuestionsPanel from './QuestionsPanel';
import { ConversationControls, ReplyComposer, SignOffPrint, SourcePeek } from './Round3Tools';

const TAB_INDEX: Record<StudioTab, number> = { brief: 0, checklist: 1, questions: 2 };

interface StageStudioProps {
  active: boolean;
  brief: BriefState | null;
  piiEnabled: boolean;
  onTogglePii: () => void;
  onSaveDraft: () => void;
  onHistory: () => void;
  onShare: () => void;
  onReveal: () => void;
  canReveal?: boolean;
  onReverifyMessages: (messages: ClientMessage[], category?: ProjectCategory) => void;
  onOverrideCategory: (category: ProjectCategory) => void;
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
  onCopy: (format: CopyFormat, text?: string) => Promise<boolean>;
  onReverify: (newText: string) => void;
  onRetryFallback: () => void;
  handlers: {
    resolveConflict: (id: string, value: string) => void;
    addTemplate: (decision: string) => void;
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
  piiEnabled,
  onTogglePii,
  onSaveDraft,
  onReverifyMessages,
  onOverrideCategory,
  onHistory,
  onShare,
  onReveal,
  canReveal = false,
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
  const [peekClaim, setPeekClaim] = useState<string | null>(null);
  const [composer, setComposer] = useState(false);
  const [replyBoxOpen, setReplyBoxOpen] = useState(false);
  const [pinnedQuote, setPinnedQuote] = useState<string | null>(null);
  const [hoveredQuote, setHoveredQuote] = useState<string | null>(null);
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const [copyPulse, setCopyPulse] = useState(false);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
    },
    []
  );
  const copyPrimary = async () => {
    if (await onCopy(activeTab === 'questions' ? 'questions' : 'plain')) {
      setCopyPulse(true);
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
      pulseTimer.current = setTimeout(() => setCopyPulse(false), 1200);
    }
  };
  const [forceHighlightsTick, setForceHighlightsTick] = useState(0);
  const [tabSlideClass, setTabSlideClass] = useState('');
  const [activeSec, setActiveSec] = useState<string>('sec-confirmed');

  const prevTabRef = useRef<StudioTab>(activeTab);
  const tabSegRef = useRef<HTMLDivElement | null>(null);
  const tabIndRef = useRef<HTMLDivElement | null>(null);
  const copyWrapRef = useRef<HTMLDivElement | null>(null);
  const copyChevronRef = useRef<HTMLButtonElement | null>(null);
  const rightPaneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPinnedQuote(null);
    setHoveredQuote(null);
    setCopyMenuOpen(false);
    setPeekClaim(null);
    setComposer(false);
    setReplyBoxOpen(false);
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
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setCopyMenuOpen(false);
        copyChevronRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown, true);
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
    if (window.innerWidth < 1024) {
      setPeekClaim(quote);
      return;
    }
    if (sourceCollapsed) onToggleSource(false);
    setForceHighlightsTick((t) => t + 1);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const marks = document.querySelectorAll<HTMLElement>('.studio-pane-left mark[data-quote]');
        for (const el of marks) {
          if (el.dataset.quote === quote) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.classList.remove('ev-pulse');
            void el.offsetWidth;
            el.classList.add('ev-pulse');
            break;
          }
        }
      })
    );
  };

  const handleSourcePin = (key: string | null) => {
    setPinnedQuote(key);
    if (!key) return;
    onChangeTab('brief');
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const row = Array.from(document.querySelectorAll<HTMLElement>('[data-claim-id]')).find(
          (el) => el.dataset.claimId === key
        );
        row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (row) {
          row.classList.remove('ev-pulse');
          void row.offsetWidth;
          row.classList.add('ev-pulse');
        }
      })
    );
  };

  if (!brief) {
    return <section id="stage-studio" className="stage-panel stage-hidden" aria-hidden="true" />;
  }

  const briefCount = brief.confirmed.length + brief.unclear.length + brief.missing.length;
  const doneCount = brief.checklist.filter((i) => i.status === 'done').length;
  const showStatusBanner = usedFallback || brief.status === 'fallback';
  const maskedTokenCount = (sourceDisplay(brief).text.match(/\[(?:EMAIL|UPI|PHONE)_\d+\]/g) || []).length;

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
      {active && peekClaim && (
        <SourcePeek brief={brief} claimId={peekClaim} onClose={() => setPeekClaim(null)} />
      )}
      {active && composer && (
        <ReplyComposer
          brief={brief}
          shield={piiEnabled || !!brief.maskEnabled}
          onClose={() => setComposer(false)}
          onCopy={onCopy}
        />
      )}
      {active && <SignOffPrint brief={brief} shield={piiEnabled || !!brief.maskEnabled} />}

      <SourcePane
        brief={brief}
        collapsed={sourceCollapsed}
        hasSwept={hasSwept}
        pinnedQuote={pinnedQuote}
        hoveredQuote={hoveredQuote}
        forceHighlightsTick={forceHighlightsTick}
        piiEnabled={piiEnabled}
        maskedCount={maskedTokenCount}
        maskLocked={!!brief.maskEnabled}
        canReveal={canReveal}
        onTogglePii={onTogglePii}
        onReveal={onReveal}
        onClose={() => onToggleSource(true)}
        onPinQuote={handleSourcePin}
        onHoverQuote={setHoveredQuote}
        onReverify={onReverify}
      />

      <div
        ref={rightPaneRef}
        onScroll={handleRightPaneScroll}
        className="studio-pane-right flex flex-col min-w-0 min-h-0 bg-[var(--surface)] relative lg:h-full lg:overflow-y-auto overscroll-contain"
      >
        <div className="sticky top-14 lg:top-0 z-20 px-4 sm:px-7 py-2.5 border-b border-[var(--border)] bg-[var(--surface-bar)] backdrop-blur-md flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 order-1 md:order-1">
            {sourceCollapsed && (
              <button
                type="button"
                onClick={() => onToggleSource(false)}
                className="r3-press inline-flex items-center gap-1.5 h-[34px] px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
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
                className={`r3-morph-split inline-flex items-stretch h-[34px] rounded-lg bg-[var(--ink)] text-[var(--bg)] shadow-sm ${
                  copyPulse ? 'is-copied' : 'overflow-hidden'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    triggerButtonRipple(e);
                    void copyPrimary();
                  }}
                  aria-label={copyPulse ? 'Copied' : primaryCopyLabel}
                  className="ripple-btn r3-press inline-flex items-center gap-1.5 px-3 text-[13px] font-medium hover:opacity-90 cursor-pointer"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  <span>{primaryCopyLabel}</span>
                </button>
                <span className="split-divider w-[1px] my-1.5 bg-white/20 shrink-0" aria-hidden="true" />
                <button
                  ref={copyChevronRef}
                  type="button"
                  onClick={() => setCopyMenuOpen((v) => !v)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' && !copyMenuOpen) {
                      e.preventDefault();
                      setCopyMenuOpen(true);
                      requestAnimationFrame(() => {
                        copyWrapRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
                      });
                    }
                  }}
                  className="inline-flex items-center justify-center w-8 hover:opacity-85 transition-opacity cursor-pointer"
                  aria-label="More copy and share options"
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
                onKeyDown={(e) => {
                  const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
                  const idx = items.indexOf(document.activeElement as HTMLButtonElement);
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    items[(idx + 1 + items.length) % items.length]?.focus();
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    items[(idx - 1 + items.length) % items.length]?.focus();
                  } else if (e.key === 'Home') {
                    e.preventDefault();
                    items[0]?.focus();
                  } else if (e.key === 'End') {
                    e.preventDefault();
                    items[items.length - 1]?.focus();
                  }
                }}
                className={`popover-menu ${copyMenuOpen ? 'open' : ''} absolute right-0 top-full mt-1.5 w-60 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-1.5 z-30`}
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
                    tabIndex={copyMenuOpen ? 0 : -1}
                    onClick={() => {
                      setCopyMenuOpen(false);
                      onCopy(fmt);
                    }}
                    className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>{label}</span>
                    <span className="font-mono-code text-[10.5px] text-[var(--ink-muted)]">{hint}</span>
                  </button>
                ))}
                <div className="my-1 border-t border-[var(--border)]" />

                <button
                  type="button"
                  role="menuitem"
                  tabIndex={copyMenuOpen ? 0 : -1}
                  onClick={() => {
                    setCopyMenuOpen(false);
                    onCopy('checklist');
                  }}
                  className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Checklist Only</span>
                  <span className="font-mono-code text-[10.5px] text-[var(--ink-muted)]">List</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={copyMenuOpen ? 0 : -1}
                  onClick={() => {
                    setCopyMenuOpen(false);
                    onCopy('questions');
                  }}
                  className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Questions Reply Only</span>
                  <span className="font-mono-code text-[10.5px] text-[var(--confirmed)]">WA</span>
                </button>

                <div className="my-1 border-t border-[var(--border)]" />

                <button
                  type="button"
                  role="menuitem"
                  tabIndex={copyMenuOpen ? 0 : -1}
                  onClick={() => {
                    setCopyMenuOpen(false);
                    setComposer(true);
                  }}
                  className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] font-medium text-[var(--confirmed)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Preview WhatsApp / Email…</span>
                  <span className="font-mono-code text-[10.5px]">View</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={copyMenuOpen ? 0 : -1}
                  onClick={() => {
                    setCopyMenuOpen(false);
                    const raw = formatFullBriefPlain(brief);
                    const safe = piiEnabled || brief.maskEnabled ? previewMask(raw).text : raw;
                    const trimmed = safe.length > 1600 ? safe.slice(0, 1560) + '\n…' : safe;
                    window.open('https://wa.me/?text=' + encodeURIComponent(trimmed), '_blank', 'noopener,noreferrer');
                  }}
                  className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] font-medium text-[#15803D] dark:text-[#34D399] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Send on WhatsApp</span>
                  <span className="font-mono-code text-[10.5px]">wa.me ↗</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={copyMenuOpen ? 0 : -1}
                  onClick={() => {
                    setCopyMenuOpen(false);
                    onShare();
                  }}
                  className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Share to Slack / Notion…</span>
                  <span className="font-mono-code text-[10.5px] text-[var(--ink-muted)]">Team</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={copyMenuOpen ? 0 : -1}
                  onClick={() => {
                    setCopyMenuOpen(false);
                    window.print();
                  }}
                  className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Client Sign-Off PDF</span>
                  <span className="font-mono-code text-[10.5px] text-[var(--ink-muted)]">Print</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={copyMenuOpen ? 0 : -1}
                  onClick={() => {
                    setCopyMenuOpen(false);
                    onSaveDraft();
                  }}
                  className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Save draft in this tab</span>
                  <span className="font-mono-code text-[10.5px] text-[var(--ink-muted)]">Tab</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={copyMenuOpen ? 0 : -1}
                  onClick={() => {
                    setCopyMenuOpen(false);
                    onHistory();
                  }}
                  className="r3-row-hover w-full text-left px-2.5 py-2 rounded-lg text-[13px] text-[var(--ink)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>Saved Briefs…</span>
                  <span className="font-mono-code text-[10.5px] text-[var(--ink-muted)]">Lock</span>
                </button>
              </div>
            </div>
          </div>

          <div
            ref={tabSegRef}
            className="seg-control order-3 md:order-2 w-full md:w-auto justify-center"
            role="tablist"
            aria-label="Brief workspace views"
            onKeyDown={(e) => {
              const tabs: StudioTab[] = ['brief', 'checklist', 'questions'];
              const i = tabs.indexOf(activeTab);
              const next =
                e.key === 'ArrowRight'
                  ? tabs[(i + 1) % 3]
                  : e.key === 'ArrowLeft'
                  ? tabs[(i + 2) % 3]
                  : e.key === 'Home'
                  ? tabs[0]
                  : e.key === 'End'
                  ? tabs[2]
                  : null;
              if (next) {
                e.preventDefault();
                onChangeTab(next);
                requestAnimationFrame(() => document.getElementById('studio-tab-' + next)?.focus());
              }
            }}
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
                id={'studio-tab-' + tab}
                tabIndex={activeTab === tab ? 0 : -1}
                aria-controls={'studio-panel-' + tab}
                aria-selected={activeTab === tab}
                onClick={() => onChangeTab(tab)}
                className="seg-btn inline-flex items-center justify-center gap-1.5 flex-1 md:flex-initial"
              >
                <span>{label}</span>
                <span
                  key={isQ ? `q-${badgeBumpTick}` : tab}
                  className={`font-mono-code text-[11px] text-[var(--ink-secondary)] ${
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
                <strong>Fallback mode:</strong>{' '}
                {brief.message || 'Drafted deterministically while live extraction was unavailable.'}
              </span>
              <button
                type="button"
                onClick={onRetryFallback}
                className="text-[12.5px] font-medium text-[var(--ink)] underline hover:no-underline cursor-pointer"
              >
                Retry live extraction
              </button>
            </div>
          )}

          <div className="mb-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1
                id="doc-title"
                contentEditable="plaintext-only"
                suppressContentEditableWarning
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={(e) => {
                  const next = e.currentTarget.textContent?.trim() || brief.title;
                  if (next !== brief.title) onUpdateTitle(next);
                }}
                className="inline-editable text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] leading-tight text-[var(--ink)] px-1 -mx-1"
              >
                {brief.title}
              </h1>
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2 py-0.5 rounded-full bg-[var(--confirmed-bg)] text-[var(--confirmed)]">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Verified</span>
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[var(--ink-muted)]">
              <span>{editedStamp}</span>
              <span aria-hidden="true">·</span>
              <span>Click any line to edit</span>
              {activeTab === 'brief' && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    aria-expanded={replyBoxOpen}
                    onClick={() => setReplyBoxOpen((v) => !v)}
                    className="font-medium text-[var(--confirmed)] hover:underline cursor-pointer"
                  >
                    {replyBoxOpen ? 'Close reply box' : '+ Add new reply'}
                  </button>
                </>
              )}
            </div>
          </div>

          {activeTab === 'brief' && (
            <ConversationControls
              key={brief.original_request}
              brief={brief}
              open={replyBoxOpen}
              onClose={() => setReplyBoxOpen(false)}
              onMessages={onReverifyMessages}
              onCategory={onOverrideCategory}
            />
          )}

          <div
            key={activeTab}
            id={'studio-panel-' + activeTab}
            role="tabpanel"
            aria-labelledby={'studio-tab-' + activeTab}
            className={tabSlideClass}
          >
            {activeTab === 'brief' && (
              <BriefPanel
                key={brief.original_request}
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
                onAddTemplate={handlers.addTemplate}
                onResolveConflict={handlers.resolveConflict}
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
                className={`tick-bar block h-[2.5px] rounded-full transition-[width,opacity] duration-150 ${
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
