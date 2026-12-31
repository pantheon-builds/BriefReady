'use client';

import { useEffect, useRef, useState } from 'react';

export interface CommandItem {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  commands: CommandItem[];
  onClose: () => void;
}

export default function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const q = query.trim().toLowerCase();
  const filtered = commands.filter(
    (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
  );

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIdx(0);
      return;
    }
    const previous = document.activeElement as HTMLElement | null;
    document.body.classList.add('r3-modal-open');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRef.current();
      }
      if (e.key === 'Tab') {
        const els = Array.from(
          dialogRef.current?.querySelectorAll<HTMLElement>('input,button:not([disabled])') || []
        );
        const first = els[0];
        const last = els.at(-1);
        if (!first || !last) return;
        const inside = dialogRef.current?.contains(document.activeElement);
        if (!inside) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (!document.querySelector('dialog[open]')) {
        document.body.classList.remove('r3-modal-open');
      }
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const activeIndex = Math.min(selectedIdx, Math.max(filtered.length - 1, 0));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-start justify-center pt-[14vh] px-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Quick commands"
        className="w-full max-w-[480px] rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow-float)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border)]">
          <svg
            className="text-[var(--ink-muted)] shrink-0"
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="text"
            aria-label="Search commands"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (filtered.length > 0) setSelectedIdx((i) => (i + 1) % filtered.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (filtered.length > 0) setSelectedIdx((i) => (i - 1 + filtered.length) % filtered.length);
              } else if (e.key === 'Enter' && filtered[activeIndex]) {
                e.preventDefault();
                const target = filtered[activeIndex];
                onClose();
                target.run();
              }
            }}
            placeholder="Type a command or load a sample…"
            className="w-full bg-transparent border-0 outline-none text-[14px] text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close commands"
            title="Close"
            className="r3-close-btn shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="px-3 py-4 text-[13px] text-[var(--ink-muted)] text-center">No matching commands</p>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => {
                  onClose();
                  cmd.run();
                }}
                className={`r3-row-hover w-full text-left px-3 py-2.5 rounded-lg text-[13.5px] text-[var(--ink)] flex items-center justify-between gap-3 cursor-pointer ${
                  idx === activeIndex ? 'bg-[var(--surface-subtle)]' : ''
                }`}
              >
                <span>{cmd.label}</span>
                <span className="font-mono-code text-[11px] text-[var(--ink-muted)]">{cmd.hint}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
