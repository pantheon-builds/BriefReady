'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { BriefState, ClientMessage, CopyFormat, ProjectCategory } from '@/types/brief';
import {
  formatFullBriefPlain,
  manualClaims,
  verifiedClaims,
  computeVerificationSpans,
  sourceDisplay,
} from '@/lib/formatters';
import { previewMask } from '@/lib/piiShield';

export function CloseCrossIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

export function Modal({
  children,
  title,
  subtitle,
  onClose,
  sheet = false,
  alert = false,
}: {
  children: ReactNode;
  title: string;
  subtitle?: string;
  onClose: () => void;
  sheet?: boolean;
  alert?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  const backdropDownRef = useRef(false);
  closeRef.current = onClose;

  useEffect(() => {
    const el = ref.current;
    const trigger = document.activeElement as HTMLElement | null;
    if (el && !el.open) {
      el.showModal();
    }
    document.body.classList.add('r3-modal-open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (el?.open) el.close();
      if (!document.querySelector('dialog[open]')) {
        document.body.classList.remove('r3-modal-open');
      }
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      role={alert ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-label={title}
      className={`r3-modal ${sheet ? 'r3-sheet' : ''}`}
      onCancel={(e) => {
        e.preventDefault();
        closeRef.current();
      }}
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDownRef.current && e.target === e.currentTarget) closeRef.current();
        backdropDownRef.current = false;
      }}
    >
      <div className="r3-sheet-header">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-[var(--ink)] leading-snug">{title}</h2>
          {subtitle && (
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 leading-snug">{subtitle}</p>
          )}
        </div>
        <button
          type="button"
          className="r3-close-btn shrink-0"
          onClick={onClose}
          aria-label="Close dialog"
          title="Close"
        >
          <CloseCrossIcon />
        </button>
      </div>
      <div className="r3-sheet-body">{children}</div>
    </dialog>
  );
}

export function SourcePeek({
  brief,
  claimId,
  onClose,
}: {
  brief: BriefState;
  claimId: string;
  onClose: () => void;
}) {
  const span = computeVerificationSpans(brief).find((s) => s.key === claimId);
  const source = sourceDisplay(brief).text;
  return (
    <Modal title="Matched quote in chat" subtitle="Exact wording from your client message" onClose={onClose} sheet>
      <div className="r3-sheet-section">
        {span ? (
          <div className="whitespace-pre-wrap break-words text-[14px] leading-[1.7] text-[var(--ink)]">
            {source.slice(Math.max(0, span.start - 90), span.start)}
            <mark className="quote-mark quote-mark-confirmed">{span.quote}</mark>
            {source.slice(span.end, span.end + 100)}
          </div>
        ) : (
          <p className="text-[13.5px] text-[var(--ink-muted)]">
            Quote preview unavailable. Re-verify to match exact quotes.
          </p>
        )}
      </div>
    </Modal>
  );
}

const tones = {
  warm: {
    greeting: 'Hi! Quick scope recap so we are aligned:',
    closing: 'Please confirm the open items so we can plan kickoff.',
  },
  crisp: {
    greeting: 'Hello, thank you for the details. Here is the scope recap:',
    closing: 'Please confirm the open items before kickoff.',
  },
  firm: {
    greeting: 'Hello. Please review and confirm this scope in writing:',
    closing: 'Work starts only after outstanding decisions are confirmed.',
  },
};
type Tone = keyof typeof tones;

export function ReplyComposer({
  brief,
  onClose,
  onCopy,
  shield,
}: {
  brief: BriefState;
  onClose: () => void;
  onCopy: (format: CopyFormat, text?: string) => void;
  shield: boolean;
}) {
  const [tone, setTone] = useState<Tone>('warm');
  const [greet, setGreet] = useState(tones.warm.greeting);
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');

  const raw = [
    greet,
    '',
    ...(verifiedClaims(brief).length
      ? ['Confirmed from chat:', ...verifiedClaims(brief).map((i) => '• ' + i.text), '']
      : []),
    ...(manualClaims(brief).length
      ? ['My additions / edits (please confirm):', ...manualClaims(brief).map((i) => '• ' + i.text), '']
      : []),
    ...(brief.conflicts?.length
      ? [
          'Changes / conflicts to confirm:',
          ...brief.conflicts.map(
            (c) => c.topic + ': ' + (c.manualResolution ? 'Chosen: ' + c.manualResolution : c.summary)
          ),
          '',
        ]
      : []),
    'Open decisions:',
    ...brief.missing.map((m) => '• ' + m.decision),
    ...brief.questions.map((q, i) => `${i + 1}. ${q.question}`),
    '',
    tones[tone].closing,
  ].join('\n');

  const body = shield ? previewMask(raw).text : raw;
  const subject = shield
    ? previewMask('Scope recap — ' + brief.title).text
    : 'Scope recap — ' + brief.title;
  const tooLong = encodeURIComponent(body).length > 1900;
  const link =
    channel === 'email'
      ? 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body)
      : 'https://wa.me/?text=' + encodeURIComponent(body);

  return (
    <Modal
      title="Formatted Output Preview"
      subtitle="Draft a clean scope recap to send back to your client"
      onClose={onClose}
    >
      <div className="r3-sheet-section flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Reply tone" className="flex flex-wrap items-center gap-1.5">
          {([
            ['warm', 'Warm / Hinglish'],
            ['crisp', 'Crisp Professional'],
            ['firm', 'Firm Scope-Lock'],
          ] as [Tone, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={tone === key}
              onClick={() => {
                setTone(key);
                setGreet(tones[key].greeting);
              }}
              className="r3-tone-chip"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-lg border border-[var(--border)] p-0.5 text-[11.5px] bg-[var(--surface-subtle)]">
          {([
            ['whatsapp', 'WhatsApp'],
            ['email', 'Email'],
          ] as ['whatsapp' | 'email', string][]).map(([ch, label]) => (
            <button
              key={ch}
              type="button"
              aria-pressed={channel === ch}
              onClick={() => setChannel(ch)}
              className={`px-2.5 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                channel === ch
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="r3-sheet-section">
        <div className="flex items-center justify-between gap-2 mb-1">
          <label htmlFor="r3-reply-greet" className="text-[11.5px] font-medium text-[var(--ink-muted)]">
            Opening line
          </label>
          <button
            type="button"
            onClick={() => setGreet(tones[tone].greeting)}
            className="text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            Reset
          </button>
        </div>
        <input
          id="r3-reply-greet"
          className="w-full bg-transparent border-0 outline-none text-[13.5px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] py-1"
          value={greet}
          onChange={(e) => setGreet(e.target.value)}
        />
      </div>

      <div className="r3-sheet-section bg-[var(--surface-subtle)]/50">
        <pre
          tabIndex={0}
          aria-label="Reply preview"
          className="max-h-[32vh] overflow-y-auto whitespace-pre-wrap break-words text-[13px] leading-[1.6] text-[var(--ink)] m-0"
        >
          {channel === 'email' ? `Subject: ${subject}\n\n` : ''}
          {body}
        </pre>
        {tooLong && (
          <p className="text-[12px] text-[var(--unclear)] mt-2">
            Reply is too long for a direct app link — use Copy preview instead.
          </p>
        )}
      </div>

      <div className="r3-sheet-footer">
        <span className="text-[11.5px] text-[var(--ink-muted)]">Nothing is sent automatically</span>
        <div className="flex items-center gap-2">
          {!tooLong && (
            <a
              className={`r3-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-medium transition-opacity hover:opacity-90 ${
                channel === 'whatsapp'
                  ? 'bg-[#16A34A] text-white'
                  : 'border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
              href={link}
              target={channel === 'whatsapp' ? '_blank' : undefined}
              rel="noopener noreferrer"
            >
              Open in {channel === 'email' ? 'Email' : 'WhatsApp'} ↗
            </a>
          )}
          <button
            type="button"
            className="r3-press px-3.5 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-[12.5px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
            onClick={() =>
              onCopy(
                channel === 'email' ? 'email' : 'questions',
                channel === 'email' ? `Subject: ${subject}\n\n${body}` : body
              )
            }
          >
            Copy preview
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ConversationControls({
  brief,
  open,
  onClose,
  onMessages,
  onCategory,
}: {
  brief: BriefState;
  open: boolean;
  onClose: () => void;
  onMessages: (msgs: ClientMessage[], category?: ProjectCategory) => void;
  onCategory: (cat: ProjectCategory) => void;
}) {
  const [followUp, setFollowUp] = useState('');
  const [sender, setSender] = useState<'client' | 'freelancer'>('client');
  const [category, setCategory] = useState<ProjectCategory>(
    brief.project_classification?.category || 'unknown'
  );
  useEffect(() => {
    setCategory(brief.project_classification?.category || 'unknown');
  }, [brief.project_classification?.category]);
  const messages = brief.messages?.length
    ? brief.messages
    : [{ id: 'msg_1', sender: 'client', text: brief.original_request }];

  const submit = () => {
    if (!followUp.trim() || messages.length >= 20) return;
    const next = [...messages, { id: 'msg_local_' + Date.now(), sender, text: followUp.trim() }];
    setFollowUp('');
    onClose();
    onMessages(next, category === 'unknown' ? undefined : category);
  };

  return (
    <div className={`r3-collapse-grid ${open ? 'is-open' : ''}`}>
      <div className="overflow-hidden">
        <div className="mb-6 py-3 border-y border-[var(--border)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-3 text-[12px]">
              <span className="text-[var(--ink-muted)] font-medium">From:</span>
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  aria-pressed={sender === 'client'}
                  onClick={() => setSender('client')}
                  className={`r3-tab-underline !py-0.5 ${sender === 'client' ? 'is-active' : ''}`}
                >
                  Client
                </button>
                <button
                  type="button"
                  aria-pressed={sender === 'freelancer'}
                  onClick={() => setSender('freelancer')}
                  className={`r3-tab-underline !py-0.5 ${sender === 'freelancer' ? 'is-active' : ''}`}
                >
                  Me
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-muted)]">
                <span>Type:</span>
                <select
                  aria-label="Project type"
                  className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-1.5 py-0.5 outline-none text-[12px] font-medium text-[var(--ink)] cursor-pointer"
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value as ProjectCategory;
                    setCategory(nextCat);
                    onCategory(nextCat);
                  }}
                >
                  <option value="unknown" className="bg-[var(--surface)] text-[var(--ink)]">Auto</option>
                  <option value="web" className="bg-[var(--surface)] text-[var(--ink)]">Web</option>
                  <option value="mobile" className="bg-[var(--surface)] text-[var(--ink)]">Mobile</option>
                  <option value="branding" className="bg-[var(--surface)] text-[var(--ink)]">Branding</option>
                  <option value="saas" className="bg-[var(--surface)] text-[var(--ink)]">SaaS</option>
                </select>
              </label>

              <button
                type="button"
                onClick={onClose}
                className="r3-close-btn"
                aria-label="Close reply box"
                title="Close"
              >
                <CloseCrossIcon />
              </button>
            </div>
          </div>

          <textarea
            rows={2}
            value={followUp}
            onChange={(e) => setFollowUp(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                submit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            aria-label="New reply message"
            placeholder="Paste the client's next reply (e.g., 'Actually budget is ₹15k and no blog needed')…"
            className="w-full bg-transparent border-0 outline-none resize-none text-[14px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />

          <div className="flex items-center justify-between gap-2 pt-2">
            <span className="text-[11.5px] text-[var(--ink-muted)]">
              {messages.length} {messages.length === 1 ? 'message' : 'messages'} in thread
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 rounded-md text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={!followUp.trim() || messages.length >= 20}
                className="r3-press px-3 py-1 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-[12px] font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              >
                Update brief ↵
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SignOffPrint({ brief, shield }: { brief: BriefState; shield: boolean }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (!mounted) return null;
  const titleText = shield ? previewMask(brief.title).text : brief.title;
  const bodyText = shield ? previewMask(formatFullBriefPlain(brief)).text : formatFullBriefPlain(brief);
  return createPortal(
    <article id="r3-print-document" className="hidden">
      <h1>{titleText}</h1>
      <p>Client sign-off draft — review before approval</p>
      <pre>{bodyText}</pre>
      <p>Client approval: ____________________ Date: ____________________</p>
    </article>,
    document.body
  );
}

export function CopyMorphButton({
  children,
  onCopy,
  className,
}: {
  children: ReactNode;
  onCopy: () => Promise<boolean>;
  className: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );
  return (
    <button
      type="button"
      aria-label={copied ? 'Copied' : undefined}
      className={className + ' r3-morph-button ' + (copied ? 'is-copied' : '')}
      onClick={async () => {
        if (await onCopy()) {
          setCopied(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => setCopied(false), 1200);
        }
      }}
    >
      <span>{children}</span>
    </button>
  );
}
