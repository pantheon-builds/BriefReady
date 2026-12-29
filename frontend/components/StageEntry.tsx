'use client';

import type { SampleKey } from '@/lib/samples';
import { triggerButtonRipple } from '@/lib/formatters';
import WinterPromptOverlay from './WinterPromptOverlay';

interface StageEntryProps {
  active: boolean;
  winterEnabled: boolean;
  inputText: string;
  piiEnabled: boolean; maskedPreview?: string; maskedCount: number; onTogglePii: () => void;
  userSenderName: string; onSenderName: (name:string)=>void; recoveryAvailable: boolean; onRestoreDraft:()=>void;
  isMac: boolean;
  validationHint: string | null;
  errorMessage: string | null;
  onChangeText: (val: string) => void;
  onPasteClipboard: () => void;
  onSelectSample: (key: SampleKey) => void;
  onVerify: () => void;
  onUseFallback: () => void;
  onImport:()=>void; onHistory:()=>void; importedChat:boolean;
}

const SAMPLE_BUTTONS: { key: SampleKey; label: string }[] = [
  { key: 'demo', label: 'Demo: Website' },
  { key: 'hinglish', label: 'Hinglish WhatsApp' },
  { key: 'agency', label: 'Vague Email' },
  { key: 'landing', label: 'Landing Page DM' },
  { key: 'art_portrait', label: 'Art & Portrait' },
  { key: 'photo_event', label: 'Photo / Event' },
  { key: 'adversarial', label: 'Stress Test' },
];

export default function StageEntry({
  active,
  winterEnabled,
  inputText,
  piiEnabled, maskedPreview, maskedCount, onTogglePii, userSenderName, onSenderName, recoveryAvailable, onRestoreDraft,
  isMac,
  validationHint,
  errorMessage,
  onChangeText,
  onPasteClipboard,
  onSelectSample,
  onVerify,
  onUseFallback,onImport,onHistory,importedChat,
}: StageEntryProps) {
  const charCount = inputText.length;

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

        <div className="prompt-glow-wrap" id="prompt-snow-wrap">
          <div className="prompt-glow-halo" aria-hidden="true" />
          <div className="prompt-glow-ring" aria-hidden="true" />
          <canvas id="prompt-snow-physics" aria-hidden="true" />
          <canvas id="prompt-characters-layer" aria-hidden="true" />
          <div
            id="prompt-sheet-card"
            className="prompt-sheet-card relative z-10 rounded-2xl bg-[var(--surface)] transition-all duration-200 overflow-hidden"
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
                value={inputText}
                onChange={(e) => onChangeText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    onVerify();
                  }
                }}
                placeholder="Paste the raw client message here (English or Hinglish)…"
                className="w-full bg-transparent border-0 outline-none resize-none text-base md:text-sm leading-[1.68] text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-footer)] rounded-b-2xl">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  id="paste-btn"
                  type="button"
                  onClick={onPasteClipboard}
                  className="inline-flex items-center gap-1 text-[12px] font-medium px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-all cursor-pointer"
                  title="Paste from clipboard"
                >
                  <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                    <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                  </svg>
                  <span>Paste</span>
                </button>
                <span className="text-[11.5px] font-medium text-[var(--ink-muted)] mx-0.5">or</span>
                {SAMPLE_BUTTONS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => onSelectSample(s.key)}
                    className="sample-chip text-[12px] font-medium px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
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
                  className="ripple-btn inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-[13.5px] font-medium hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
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

        <div className="r3-entry-tools mt-4 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="r3-chip" onClick={onImport}>Import WhatsApp .txt / .zip</button><button type="button" className="r3-chip" onClick={onHistory}>Encrypted history</button>
            <button type="button" id="r3-pii-toggle-entry" className="r3-chip" aria-pressed={piiEnabled} onClick={onTogglePii}>PII Shield: {piiEnabled ? 'ON' : 'OFF'}{piiEnabled && maskedCount ? ` · ${maskedCount} match(es)` : ''}</button>
            <details className="text-xs text-[var(--ink-muted)]"><summary>Privacy details</summary><p>Supported email, UPI and Indian mobile patterns are masked locally when enabled. Review names and addresses manually. The resulting text is sent to Railway and Gemini for extraction.</p></details>
            {recoveryAvailable && <button type="button" className="r3-chip" onClick={onRestoreDraft}>Restore masked draft</button>}
          </div>
          {piiEnabled && !!inputText && <details className="r3-card text-xs"><summary>Preview text before sending {maskedCount ? `(${maskedCount} masked matches)` : '(no matches detected)'}</summary><p className="whitespace-pre-wrap break-words max-h-40 overflow-auto mt-2">{maskedPreview}</p><p className="mt-2 text-[var(--ink-muted)]">Edit the source above to redact anything missed.</p></details>}
          {importedChat&&<p className="text-xs">Imported excerpt · verify will parse speaker roles before extraction. Edit or trim as needed.</p>}
          <details className="text-xs" open={importedChat||undefined}><summary>WhatsApp chat options</summary><label className="block mt-2">Your display name (optional; separates freelancer and client)<input value={userSenderName} onChange={e=>onSenderName(e.target.value)} maxLength={64} className="r3-input block mt-1" placeholder="Name in exported chat" /></label></details>
        </div>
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
