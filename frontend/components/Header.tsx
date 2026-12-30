'use client';

import type { AppStage } from '@/types/brief';

interface HeaderProps {
  stage: AppStage;
  isDark: boolean;
  isMac: boolean;
  onGoHome: () => void;
  onNewBrief: () => void;
  winterEnabled: boolean;
  onToggleWinter: () => void;
  onOpenCommands: () => void;
  onToggleTheme: () => void;
}

export default function Header({
  stage,
  isDark,
  isMac,
  onGoHome,
  onNewBrief,
  winterEnabled,
  onToggleWinter,
  onOpenCommands,
  onToggleTheme,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b border-[var(--border)] bg-[var(--surface-header)] backdrop-blur-md flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          id="brand-home-btn"
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-2.5 cursor-pointer group shrink-0"
          title="Return to BriefReady start"
        >
          <svg
            width="30"
            height="30"
            viewBox="0 0 64 64"
            fill="none"
            aria-hidden="true"
            className="w-[30px] h-[30px] rounded-[8px] border border-black/10 dark:border-white/15 shadow-sm group-hover:scale-105 transition-transform shrink-0"
          >
            <rect width="64" height="64" rx="16" fill="#111111" />
            <defs>
              <clipPath id="br-bubble-clip">
                <path d="M23 15H41C47.627 15 53 20.373 53 27V30C53 36.627 47.627 42 41 42H33.5L21 51L24.2 41.8C17.9 40.9 13 35.6 13 29.2V27C13 20.373 18.373 15 23 15Z" />
              </clipPath>
            </defs>
            <g clipPath="url(#br-bubble-clip)">
              <polygon points="10,12 56,12 56,24 10,33" fill="#34D399" />
              <polygon points="10,35.6 56,26.6 56,34.4 10,43.4" fill="#FBBF24" />
              <polygon points="10,46 56,37 56,55 10,55" fill="#FB7185" />
            </g>
          </svg>
          <span className="font-semibold tracking-tight text-[15.5px] leading-none">
            <span className="text-[var(--ink)]">Brief</span>
            <span className="text-[var(--confirmed)]">Ready</span>
          </span>
        </button>

        {stage === 'studio' && (
          <div className="hidden sm:flex items-center gap-2 pl-2.5 border-l border-[var(--border)]">
            <button
              id="new-brief-btn"
              type="button"
              onClick={onNewBrief}
              className="whitespace-nowrap text-[13px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] px-2 py-1 rounded-md hover:bg-[var(--surface-subtle)] transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5M12 19l-7-7 7-7" />
              </svg>
              <span>New brief</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3.5">
        <button
          id="cmd-open-btn"
          type="button"
          onClick={onOpenCommands}
          className="inline-flex items-center justify-center gap-1.5 w-8 h-8 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
          title={`Quick commands (${isMac ? '⌘K' : 'Ctrl K'})`}
        >
          <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <span className="sr-only sm:not-sr-only">Commands</span>
          <kbd className="hidden sm:inline font-mono-code text-[10.5px] px-1 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--ink-secondary)]">
            {isMac ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>

        <span
          className="hidden md:inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-muted)]"
          title="No login required. Brief history is optional and local to your browser."
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--confirmed)]" />
          <span>No login · Local history optional</span>
        </span>

        <button
          id="snow-toggle"
          type="button"
          onClick={onToggleWinter}
          className="snow-toggle-btn"
          aria-pressed={winterEnabled}
          aria-label="Toggle winter snow and frost"
          title={winterEnabled ? 'Disable winter snow & frost' : 'Enable winter snow & frost'}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07" />
          </svg>
        </button>

        <button
          id="theme-toggle"
          type="button"
          onClick={onToggleTheme}
          className="theme-switch"
          role="switch"
          aria-checked={isDark}
          aria-label="Toggle dark mode"
          title="Switch light / dark theme"
        >
          <svg className="theme-stars" width="22" height="14" viewBox="0 0 22 14" fill="none" aria-hidden="true">
            <circle className="theme-star-1" cx="4" cy="4" r="1.15" fill="#E4E4E7" />
            <circle className="theme-star-2" cx="12" cy="10.5" r="0.9" fill="#A1A1AA" />
            <path className="theme-star-1" d="M16.5 2.5L17 4L18.5 4.5L17 5L16.5 6.5L16 5L14.5 4.5L16 4L16.5 2.5Z" fill="#F4F4F5" />
          </svg>
          <svg className="theme-day-dots" width="18" height="10" viewBox="0 0 18 10" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="10" height="2.4" rx="1.2" fill="#B8B4A8" />
            <rect x="6" y="6.2" width="10" height="2.2" rx="1.1" fill="#C9C5B9" />
          </svg>
          <span className="theme-switch-thumb" aria-hidden="true">
            <svg className="theme-icon-sun" width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="4" fill="currentColor" fillOpacity="0.18" />
              <path d="M12 2v2.2M12 19.8V22M4.93 4.93l1.55 1.55M17.52 17.52l1.55 1.55M2 12h2.2M19.8 12H22M6.48 17.52l-1.55 1.55M19.07 4.93l-1.55 1.55" />
            </svg>
            <svg className="theme-icon-moon" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          </span>
        </button>
      </div>
    </header>
  );
}
