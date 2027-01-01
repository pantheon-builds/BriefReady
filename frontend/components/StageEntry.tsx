'use client';

import type { SampleKey } from '@/lib/samples';
import { triggerButtonRipple } from '@/lib/formatters';
import WinterPromptOverlay from './WinterPromptOverlay';

interface StageEntryProps {
  active: boolean;
  winterEnabled: boolean;
  inputText: string;
  activeSample: SampleKey | null;
  piiEnabled: boolean;
  maskedPreview?: string;
  maskedCount: number;
  onTogglePii: () => void;
  userSenderName: string;
  onSenderName: (name: string) => void;
  recoveryAvailable: boolean;
  onRestoreDraft: () => void;
  onDismissDraft: () => void;
  isMac: boolean;
  validationHint: string | null;
  errorMessage: string | null;
  onChangeText: (val: string) => void;
  onPasteClipboard: () => void;
  onPasteText?: (pasted: string, start: number, end: number) => void;
  onSelectSample: (key: SampleKey) => void;
  onVerify: () => void;
  onUseFallback: () => void;
  onImport: () => void;
  importedChat: boolean;
}

const SAMPLE_BUTTONS: { key: SampleKey; label: string; stress?: boolean }[] = [
  { key: 'demo', label: 'Demo: Website' },
  { key: 'hinglish', label: 'Hinglish WhatsApp' },
  { key: 'agency', label: 'Vague Email' },
  { key: 'landing', label: 'Landing Page DM' },
  { key: 'art_portrait', label: 'Art & Portrait' },
  { key: 'photo_event', label: 'Photo / Event' },
  { key: 'adversarial', label: 'Stress Test', stress: true },
];

function detectInputFormat(text: string): { label: string; words: number } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const hasWaTimestamp =
    /\[\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?,\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\]/.test(trimmed) ||
    /\[\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4},\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s?[APap][Mm])?\]/.test(trimmed) ||
    /\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4},\s*\d{1,2}:\d{2}(?:\s?[APap][Mm])?\s*[-–]\s*[^:\n]+:/.test(trimmed);
  if (hasWaTimestamp) return { label: 'WhatsApp', words };
  if (/^(?:subject|from|to|cc|date):/im.test(trimmed)) return { label: 'Email', words };
  const speakerMatches = Array.from(trimmed.matchAll(/^([A-Z][a-zA-Z0-9 ._-]{1,24}):\s+\S/gm))
    .map((m) => m[1].toLowerCase())
    .filter((s) => !['note', 'budget', 'timeline', 'deadline', 'scope', 'summary', 'details', 'deliverables', 'hi', 'hello', 'dear', 'regards', 'thanks'].includes(s));
  if (speakerMatches.length >= 2) return { label: 'WhatsApp', words };
  if (/^(?:dear|hi\s+team|hello\s+team)\b/im.test(trimmed) || /[\w.+-]+@[\w-]+\.[\w.-]+/.test(trimmed)) {
    return { label: 'Email', words };
  }
  return { label: 'Chat', words };
}

export default function StageEntry({
  active,
  winterEnabled,
  inputText,
  activeSample,
  piiEnabled,
  maskedPreview,
  maskedCount,
  onTogglePii,
  userSenderName,
  onSenderName,
  recoveryAvailable,
  onRestoreDraft,
  onDismissDraft,
  isMac,
  validationHint,
  errorMessage,
  onChangeText,
  onPasteClipboard,
  onPasteText,
  onSelectSample,
  onVerify,
  onUseFallback,
  onImport,
  importedChat,
}: StageEntryProps) {
  const charCount = inputText.length;
  const formatMeta = detectInputFormat(inputText);

  return (
    <section
      id="stage-entry"
      className={`stage-panel ${
        active ? 'stage-active' : 'stage-hidden'
      } flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-16`}
    >
      <div className="w-full max-w-[680px] mx-auto">
        <div className="text-center mb-8 sm:mb-10">
          <h1 className="text-[32px] sm:text-[46px] leading-[1.08] tracking-[-0.03em] font-semibold text-[var(--ink)]">
            Turn messy client chats into a{' '}
            <span className="font-serif-display italic font-normal text-[38px] sm:text-[54px] tracking-[-0.01em] text-[var(--confirmed)]">
              verified brief.
            </span>
          </h1>
          <p className="mt-3.5 text-[14.5px] sm:text-[15.5px] text-[var(--ink-secondary)] max-w-[510px] mx-auto leading-relaxed">
            Paste a WhatsApp message, DM, or email. Every confirmed detail stays anchored to your client’s exact words.
          </p>
        </div>

        {recoveryAvailable && (
          <div
            id="r3-draft-banner"
            role="status"
            className="mb-3.5 rounded-xl border border-[var(--confirmed)]/40 bg-[var(--confirmed-bg)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
          >
            <span className="text-[12.5px] text-[var(--ink)]">
              Recovered an unsaved draft from this browser tab.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRestoreDraft}
                className="r3-press px-2.5 py-1 rounded-md bg-[var(--ink)] text-[var(--bg)] text-[12px] font-medium cursor-pointer"
              >
                Restore draft
              </button>
              <button
                type="button"
                onClick={onDismissDraft}
                className="px-2 py-1 rounded-md text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="prompt-glow-wrap" id="prompt-snow-wrap">
          <div className="prompt-glow-halo" aria-hidden="true" />
          <div className="prompt-glow-ring" aria-hidden="true" />
          <canvas id="prompt-snow-physics" aria-hidden="true" />
          <canvas id="prompt-characters-layer" aria-hidden="true" />
          <div
            id="prompt-sheet-card"
            className="prompt-sheet-card relative z-10 rounded-2xl bg-[var(--surface)] transition-[box-shadow,border-color] duration-200 overflow-hidden"
            style={{ boxShadow: 'var(--shadow-sheet)' }}
          >
            <canvas id="prompt-corner-frost" aria-hidden="true" />
            <div id="prompt-input-stage" className="prompt-input-stage p-5 sm:p-6 pb-3">
              <label htmlFor="entry-textarea" className="sr-only">
                Paste client message
              </label>
              <textarea
                id="entry-textarea"
                rows={6}
                maxLength={8000}
                value={inputText}
                onChange={(e) => onChangeText(e.target.value)}
                onPaste={(e) => {
                  if (!piiEnabled || !onPasteText) return;
                  const pasted = e.clipboardData?.getData('text/plain');
                  if (!pasted) return;
                  e.preventDefault();
                  const start = e.currentTarget.selectionStart ?? inputText.length;
                  const end = e.currentTarget.selectionEnd ?? inputText.length;
                  onPasteText(pasted, start, end);
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    onVerify();
                  }
                }}
                placeholder="Paste the raw client message here (English or Hinglish)…"
                className="w-full bg-transparent border-0 outline-none resize-none text-[15px] leading-[1.68] text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-[var(--border)] flex flex-col gap-2.5 bg-[var(--surface-footer)] rounded-b-2xl">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  id="paste-btn"
                  type="button"
                  onClick={onPasteClipboard}
                  className="r3-press inline-flex items-center gap-1 text-[12px] font-medium px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title="Paste from clipboard"
                >
                  <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                    <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                  </svg>
                  <span>Paste</span>
                </button>
                <button
                  id="import-wa-btn"
                  type="button"
                  onClick={onImport}
                  className="r3-press inline-flex items-center gap-1 text-[12px] font-medium px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                  title="Upload an exported WhatsApp chat (.txt or .zip)"
                >
                  <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <span>Upload WhatsApp</span>
                </button>
                <span className="text-[11.5px] font-medium text-[var(--ink-muted)] mx-0.5">or</span>
                {SAMPLE_BUTTONS.map((s) => {
                  const selected = activeSample === s.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => onSelectSample(s.key)}
                      className={`sample-chip r3-press text-[12px] font-medium px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                        selected
                          ? 'is-selected'
                          : s.stress
                          ? 'r3-warning-chip border-[var(--unclear)]/40 bg-[var(--unclear-bg)] text-[var(--unclear)] hover:border-[var(--unclear)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    id="r3-pii-toggle-entry"
                    aria-pressed={piiEnabled}
                    onClick={onTogglePii}
                    title={
                      piiEnabled && maskedPreview
                        ? 'Hides phone numbers, emails, and UPI IDs on your device before checking'
                        : 'Turn on to hide phone numbers, emails, and UPI IDs on your device'
                    }
                    className="r3-pii-pill"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
                    <span>
                      {piiEnabled
                        ? maskedCount > 0
                          ? `Contacts hidden (${maskedCount})`
                          : 'Hide contacts'
                        : 'Hide contacts: Off'}
                    </span>
                  </button>

                  {formatMeta && (
                    <span className="font-mono-code text-[11px] px-2 py-0.5 rounded-full bg-[var(--confirmed-bg)] text-[var(--confirmed)]">
                      {formatMeta.label} · {formatMeta.words} {formatMeta.words === 1 ? 'word' : 'words'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 ml-auto">
                  <span
                    id="entry-char-count"
                    className={`font-mono-code text-[11.5px] ${
                      charCount >= 7600 ? 'text-[var(--missing)]' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {charCount} / 8000
                  </span>
                  <button
                    id="verify-btn"
                    type="button"
                    onClick={(e) => {
                      triggerButtonRipple(e);
                      onVerify();
                    }}
                    className="ripple-btn r3-press inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-[13.5px] font-medium hover:opacity-90 cursor-pointer"
                  >
                    <span>Verify Brief</span>
                    <span className="hidden sm:inline font-mono-code text-[11px] opacity-65">
                      {isMac ? '⌘↵' : 'Ctrl ↵'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {importedChat && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 px-1 text-[12px] text-[var(--ink-secondary)]">
            <label className="inline-flex flex-wrap items-center gap-2">
              <span className="text-[var(--ink-muted)]">Your WhatsApp name (optional):</span>
              <input
                value={userSenderName}
                onChange={(e) => onSenderName(e.target.value)}
                maxLength={64}
                placeholder="e.g., Ekansh"
                className="bg-transparent border-b border-[var(--border-strong)] focus:border-[var(--ink)] outline-none text-[12.5px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] px-1 py-0.5 w-36"
              />
            </label>
          </div>
        )}

        {validationHint && (
          <p className="mt-3 text-center text-[13px] text-[var(--missing)]" role="alert">
            {validationHint}
          </p>
        )}

        {errorMessage && (
          <div
            className="mt-4 rounded-xl border border-[var(--missing)] bg-[var(--missing-bg)] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            role="alert"
          >
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[var(--ink)]">{errorMessage}</p>
              <p className="text-[12.5px] mobile-read-13 text-[var(--ink-secondary)] mt-0.5">
                Retry after checking the error, or open a safe fallback brief to continue manually.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onVerify}
                className="px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-[12.5px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={onUseFallback}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              >
                Use fallback
              </button>
            </div>
          </div>
        )}

        <WinterPromptOverlay active={active} winterEnabled={winterEnabled} />

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12px] mobile-read-13 text-[var(--ink-muted)]">
          <span>Exact-quote verified</span>
          <span aria-hidden="true">·</span>
          <span>Click any line to edit</span>
          <span aria-hidden="true">·</span>
          <span>Copy clean for WhatsApp &amp; Email</span>
        </div>
      </div>
    </section>
  );
}
