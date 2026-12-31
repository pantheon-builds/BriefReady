'use client';

import { useEffect, useRef, useState } from 'react';
import type { BriefState } from '@/types/brief';
import { Modal } from './Round3Tools';
import {
  encryptBrief,
  decryptBrief,
  listHistory,
  saveHistory,
  deleteHistory,
  type HistoryRecord,
} from '@/lib/encryptedHistory';
import { formatFullBriefMarkdown, formatFullBriefPlain, copyToClipboard } from '@/lib/formatters';
import { previewMask } from '@/lib/piiShield';
import { readChatFile } from '@/lib/chatImport';

const SAMPLE_WA_CHAT = `[12/03/26, 10:14 AM] Priya (Client): Hi! Need a 5-page portfolio website for our studio in Gurgaon before 25th April.
[12/03/26, 10:16 AM] Ekansh: Sure! Do you have brand colors, copy, and hosting ready?
[12/03/26, 10:19 AM] Priya (Client): Budget is around ₹35k total. Need Home, Work, Services, About, and Contact with WhatsApp button.
[12/03/26, 10:21 AM] Priya (Client): Send proposal on priya@vermastudio.in or call 9811223344. Advance UPI can go to priya@okhdfcbank once we lock scope.`;

export function ChatImport({
  senderName = '',
  onSenderName,
  onAccept,
  onClose,
}: {
  senderName?: string;
  onSenderName?: (name: string) => void;
  onAccept: (text: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState<string>('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      generation.current++;
    },
    []
  );

  async function load(file: File) {
    const run = ++generation.current;
    setBusy(true);
    setError('');
    setFileName(file.name);
    try {
      const content = await readChatFile(file);
      if (run === generation.current) setText(content);
    } catch (e) {
      if (run === generation.current) {
        setError(e instanceof Error ? e.message : 'Unable to read chat file.');
      }
    } finally {
      if (run === generation.current) setBusy(false);
    }
  }

  return (
    <Modal
      title="Upload WhatsApp chat"
      subtitle="Stays on your device · Attachments are never uploaded"
      onClose={onClose}
    >
      <div className="r3-sheet-section bg-[var(--surface-subtle)]/40 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group"
        >
          <svg
            className="text-[var(--ink-muted)] group-hover:text-[var(--ink)] transition-colors shrink-0"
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
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span className="text-[12.5px] text-[var(--ink-secondary)] group-hover:text-[var(--ink)] transition-colors truncate">
            {fileName || 'Pick an exported WhatsApp chat (.txt or .zip)…'}
          </span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.zip,text/plain,application/zip"
          className="sr-only"
          aria-label="Choose WhatsApp chat export file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void load(f);
          }}
        />
        <button
          type="button"
          onClick={() => {
            setError('');
            setFileName('sample-whatsapp-chat.txt');
            setText(SAMPLE_WA_CHAT);
          }}
          className="text-[12px] font-medium text-[var(--confirmed)] hover:opacity-80 shrink-0 cursor-pointer"
        >
          Try sample chat
        </button>
      </div>

      {onSenderName && (
        <div className="r3-sheet-section !py-2.5 flex items-center gap-3">
          <label htmlFor="r3-import-sender-name" className="text-[12px] text-[var(--ink-muted)] w-24 shrink-0">
            Your name
          </label>
          <input
            id="r3-import-sender-name"
            type="text"
            maxLength={64}
            value={senderName}
            onChange={(e) => onSenderName(e.target.value)}
            placeholder="Optional — helps tell your replies apart from the client's"
            className="flex-1 bg-transparent border-0 text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-muted)]/70 outline-none"
          />
        </div>
      )}

      {busy && (
        <div className="r3-sheet-section">
          <p role="status" className="text-[13px] text-[var(--ink-secondary)]">
            Reading file on this device…
          </p>
        </div>
      )}

      {error && (
        <div className="r3-sheet-section">
          <p role="alert" className="text-[13px] text-[var(--missing)]">
            {error}
          </p>
        </div>
      )}

      <div className="r3-sheet-section">
        <textarea
          id="r3-import-excerpt"
          rows={6}
          placeholder="Pick a WhatsApp export above or click Try sample chat to preview it before creating the brief…"
          className="w-full bg-transparent border-0 outline-none resize-none font-mono-code text-[12.5px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-muted)]/70"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>

      <div className="r3-sheet-footer">
        <span
          className={`font-mono-code text-[11px] ${
            text.length > 8000 ? 'text-[var(--missing)]' : 'text-[var(--ink-muted)]'
          }`}
        >
          {text.length} / 8000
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
            className="r3-press px-3 py-1 rounded-md bg-[var(--ink)] text-[var(--bg)] text-[12px] font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
            disabled={text.trim().length < 10 || text.length > 8000}
            onClick={() => onAccept(text)}
          >
            Add to brief
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function PiiReveal({
  source,
  restore,
  onClose,
}: {
  source: string;
  restore: (s: string) => string;
  onClose: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const revealed = visible ? restore(source) : '';

  useEffect(() => {
    const hide = () => {
      if (document.hidden) setVisible(false);
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);

  return (
    <Modal
      title="Original contact details"
      subtitle="On this device only · Auto-hides if you switch tabs"
      onClose={onClose}
    >
      <div className="r3-sheet-section flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-[var(--ink-secondary)] flex-1 min-w-[200px]">
          Phone numbers, emails, and UPI IDs stay hidden in exports and saved briefs.
        </p>
        <button
          type="button"
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          className="r3-press shrink-0 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[12.5px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
        >
          {visible ? 'Hide details' : 'Show original details'}
        </button>
      </div>

      {visible && (
        <div className="r3-sheet-section bg-[var(--surface-subtle)]/50">
          <p className="text-[11.5px] font-medium text-[var(--unclear)] mb-2">
            Don’t share your screen while this is visible.
          </p>
          <pre
            className="whitespace-pre-wrap break-words max-h-[42vh] overflow-y-auto text-[13px] leading-[1.65] text-[var(--ink)] m-0"
            tabIndex={0}
          >
            {revealed}
          </pre>
        </div>
      )}
    </Modal>
  );
}

export function TeamExport({ brief, onClose }: { brief: BriefState; onClose: () => void }) {
  const [target, setTarget] = useState<'slack' | 'notion'>('slack');
  const [status, setStatus] = useState('');

  // Extra masking pass even if shield was off for extraction. No raw values sent by this component.
  const content = previewMask(
    target === 'slack' ? formatFullBriefPlain(brief) : formatFullBriefMarkdown(brief)
  ).text;

  const download = () => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'BriefReady-brief.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Markdown file downloaded.');
  };

  return (
    <Modal
      title="Share to Slack or Notion"
      subtitle="Contact details are automatically hidden · Nothing is posted automatically"
      onClose={onClose}
    >
      <div className="r3-sheet-section flex items-center gap-5">
        <button
          type="button"
          aria-pressed={target === 'slack'}
          onClick={() => {
            setTarget('slack');
            setStatus('');
          }}
          className={`r3-tab-underline ${target === 'slack' ? 'is-active' : ''}`}
        >
          Slack
        </button>
        <button
          type="button"
          aria-pressed={target === 'notion'}
          onClick={() => {
            setTarget('notion');
            setStatus('');
          }}
          className={`r3-tab-underline ${target === 'notion' ? 'is-active' : ''}`}
        >
          Notion
        </button>
      </div>

      <div className="r3-sheet-section bg-[var(--surface-subtle)]/50">
        <pre
          tabIndex={0}
          aria-label="Share preview"
          className="whitespace-pre-wrap break-words max-h-[36vh] overflow-y-auto text-[13px] leading-[1.6] text-[var(--ink)] m-0"
        >
          {content}
        </pre>
      </div>

      <div className="r3-sheet-footer">
        <span className="text-[11.5px] text-[var(--confirmed)]" role="status">
          {status || 'Review before pasting'}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {target === 'notion' && (
            <button
              type="button"
              onClick={download}
              className="r3-press px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors cursor-pointer"
            >
              Download .md
            </button>
          )}
          <a
            className="r3-press px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors"
            target="_blank"
            rel="noopener noreferrer"
            href={target === 'slack' ? 'https://app.slack.com/client' : 'https://www.notion.so/'}
          >
            Open {target === 'slack' ? 'Slack' : 'Notion'} ↗
          </a>
          <button
            type="button"
            className="r3-press px-3.5 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-[12.5px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
            onClick={async () =>
              setStatus(
                (await copyToClipboard(content))
                  ? `Copied for ${target === 'slack' ? 'Slack' : 'Notion'}.`
                  : 'Copy failed — select preview manually.'
              )
            }
          >
            Copy for {target === 'slack' ? 'Slack' : 'Notion'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function maskBriefForStorage(brief: BriefState): BriefState {
  if (brief.maskEnabled) return brief;
  const m = (s: string) => previewMask(s).text;
  return {
    ...brief,
    maskEnabled: true,
    title: m(brief.title),
    original_request: m(brief.original_request),
    confirmed: brief.confirmed.map((i) => ({
      ...i,
      text: m(i.text),
      quote: i.quote ? m(i.quote) : i.quote,
      originalQuote: i.originalQuote ? m(i.originalQuote) : i.originalQuote,
    })),
    unclear: brief.unclear.map((i) => ({
      ...i,
      text: m(i.text),
      quote_if_available: i.quote_if_available ? m(i.quote_if_available) : i.quote_if_available,
    })),
    missing: brief.missing.map((i) => ({ ...i, decision: m(i.decision) })),
    checklist: brief.checklist.map((i) => ({ ...i, text: m(i.text) })),
    questions: brief.questions.map((i) => ({ ...i, question: m(i.question) })),
  };
}

export function HistoryDialog({
  brief,
  onRestore,
  onCountChange,
  onClose,
}: {
  brief: BriefState | null;
  onRestore: (b: BriefState) => void;
  onCountChange?: (count: number) => void;
  onClose: () => void;
}) {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [pass, setPass] = useState('');
  const [note, setNote] = useState<{ text: string; isError: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    try {
      const list = listHistory();
      setRecords(list);
      onCountChange?.(list.length);
    } catch {
      setNote({ text: 'Saved briefs could not be read.', isError: true });
    }
    return () => {
      mounted.current = false;
    };
  }, [onCountChange]);

  const action = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      if (mounted.current) {
        setNote({ text: e instanceof Error ? e.message : 'Could not complete action.', isError: true });
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
        setPass('');
      }
    }
  };

  return (
    <Modal
      title="Saved Briefs"
      subtitle="Password-locked on this device · Up to 10 briefs · No cloud sync"
      onClose={onClose}
    >
      <div className="r3-sheet-section">
        <div className="flex items-center justify-between gap-2 mb-1">
          <label htmlFor="r3-history-pass" className="text-[12px] font-medium text-[var(--ink-secondary)]">
            Password (12+ characters)
          </label>
          <span className="text-[11.5px] text-[var(--ink-muted)]">
            {pass.length > 0 ? `${pass.length} chars` : 'Required to lock or open'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="r3-history-pass"
            type="password"
            autoComplete="off"
            placeholder="Enter your password to lock or unlock…"
            className="flex-1 min-w-[180px] bg-transparent border-0 outline-none text-[13.5px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] py-1"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            disabled={busy}
          />
          {brief && (
            <button
              type="button"
              className="r3-press shrink-0 px-3 py-1.5 rounded-lg bg-[var(--ink)] text-[var(--bg)] text-[12px] font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              disabled={busy || pass.length < 12 || records.length >= 10}
              title={
                pass.length < 12
                  ? 'Enter at least 12 characters'
                  : records.length >= 10
                  ? 'Maximum 10 saved briefs reached — delete one first'
                  : 'Lock and save current brief on this device'
              }
              onClick={() =>
                void action(async () => {
                  const safeBrief = maskBriefForStorage(brief);
                  const r = await encryptBrief(safeBrief, pass);
                  if (!mounted.current) return;
                  saveHistory(r);
                  const next = listHistory();
                  setRecords(next);
                  onCountChange?.(next.length);
                  setNote({ text: 'Brief locked and saved on this device (contacts hidden).', isError: false });
                })
              }
            >
              Save current
            </button>
          )}
        </div>
      </div>

      <div className="divide-y divide-[var(--border)] max-h-[34vh] overflow-y-auto">
        {records.length === 0 ? (
          <p className="px-5 py-6 text-[13px] text-[var(--ink-muted)] text-center">
            No saved briefs on this device yet.
          </p>
        ) : (
          records.map((r, i) => (
            <div
              key={r.id}
              className="r3-row-hover px-5 py-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-[var(--ink)]">
                  Saved brief #{records.length - i}
                </p>
                <p className="text-[11.5px] text-[var(--ink-muted)]">
                  {new Date(r.savedAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  className="r3-press px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[12px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  disabled={busy || pass.length < 12}
                  onClick={() =>
                    void action(async () => {
                      const b = await decryptBrief(r, pass);
                      if (mounted.current) onRestore(b);
                    })
                  }
                >
                  Open
                </button>
                {confirmDeleteId === r.id ? (
                  <button
                    type="button"
                    className="px-2 py-1 rounded-md text-[12px] font-medium text-white bg-[var(--missing)] hover:opacity-90 disabled:opacity-40 cursor-pointer"
                    disabled={busy}
                    onClick={() => {
                      setConfirmDeleteId(null);
                      try {
                        deleteHistory(r.id);
                        const next = listHistory();
                        setRecords(next);
                        onCountChange?.(next.length);
                        setNote({ text: 'Saved brief deleted.', isError: false });
                      } catch {
                        setNote({ text: 'Could not delete entry.', isError: true });
                      }
                    }}
                  >
                    Confirm?
                  </button>
                ) : (
                  <button
                    type="button"
                    className="px-2 py-1 rounded-md text-[12px] text-[var(--ink-muted)] hover:text-[var(--missing)] hover:bg-[var(--missing-bg)] disabled:opacity-40 cursor-pointer"
                    disabled={busy}
                    onClick={() => setConfirmDeleteId(r.id)}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {note && (
        <div className="r3-sheet-footer">
          <p
            role={note.isError ? 'alert' : 'status'}
            className={`text-[12px] ${note.isError ? 'text-[var(--missing)]' : 'text-[var(--confirmed)]'}`}
          >
            {note.text}
          </p>
        </div>
      )}
    </Modal>
  );
}
