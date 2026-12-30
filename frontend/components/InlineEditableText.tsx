'use client';

import { useEffect, useRef } from 'react';

interface InlineEditableTextProps {
  value: string;
  placeholder: string;
  autoFocus?: boolean;
  onAutoFocused?: () => void;
  onCommit: (nextValue: string) => void;
  onCancelEmpty?: () => void;
  className?: string;
}

export default function InlineEditableText({
  value,
  placeholder,
  autoFocus = false,
  onAutoFocused,
  onCommit,
  onCancelEmpty,
  className = '',
}: InlineEditableTextProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const cancelledRef = useRef(false);

  // Keep DOM text synchronized with React state whenever not actively editing
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement !== el && el.textContent !== value) {
      el.textContent = value;
    }
  }, [value]);

  // Auto-focus newly added rows immediately
  useEffect(() => {
    if (!autoFocus) return;
    const el = ref.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    onAutoFocused?.();
  }, [autoFocus, onAutoFocused]);

  return (
    <div
      ref={ref}
      role="textbox" aria-label={placeholder} aria-multiline="true"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      data-placeholder={placeholder}
      onInput={(e) => {
        const el = e.currentTarget;
        // Strip browser-inserted <br> when cleared so :empty::before placeholder renders reliably
        if (el.textContent === '' && el.innerHTML !== '') {
          el.innerHTML = '';
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancelledRef.current = true;
          if (!value && onCancelEmpty) {
            onCancelEmpty();
            return;
          }
          e.currentTarget.textContent = value;
          e.currentTarget.blur();
        }
      }}
      onBlur={(e) => {
        const el = e.currentTarget;
        if (cancelledRef.current) {
          cancelledRef.current = false;
          return;
        }
        const trimmed = (el.textContent || '').replace(/\u00A0/g, ' ').trim();
        if (!trimmed) {
          if (!value && onCancelEmpty) {
            onCancelEmpty();
          } else {
            // Restore previous non-empty text in DOM so row never appears blank
            el.textContent = value;
          }
          return;
        }
        if (trimmed !== value) {
          onCommit(trimmed);
        } else if (el.textContent !== value) {
          el.textContent = value;
        }
      }}
      className={`inline-editable ${className}`}
    >
      {value}
    </div>
  );
}
