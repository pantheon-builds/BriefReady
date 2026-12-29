'use client';

import { useState } from 'react';
import type { ClientQuestion } from '@/types/brief';
import InlineEditableText from './InlineEditableText';
import { CopyMorphButton } from './Round3Tools';

interface QuestionsPanelProps {
  questions: ClientQuestion[];
  autoFocusId: string | null;
  onClearAutoFocus: () => void;
  onTogglePriority: (id: string) => void;
  onUpdate: (id: string, text: string) => void;
  onMove: (idx: number, dir: -1 | 1) => void;
  onReorder: (fromIdx: number, toIdx: number) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  onCopyReply: () => Promise<boolean>;
}

export default function QuestionsPanel({
  questions,
  autoFocusId,
  onClearAutoFocus,
  onTogglePriority,
  onUpdate,
  onMove,
  onReorder,
  onDelete,
  onAdd,
  onCopyReply,
}: QuestionsPanelProps) {
  const [popId, setPopId] = useState<string | null>(null);
  const [dragHandleId, setDragHandleId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
        <span className="text-[12px] text-[var(--ink-muted)]">Prioritized blockers first — click priority pill to toggle</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onAdd}
            className="text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
          >
            + Add question
          </button>
          <CopyMorphButton
            onCopy={onCopyReply}
            className="px-3 py-1 rounded-lg bg-[var(--confirmed)] text-[var(--on-confirmed)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
          >
            Copy WhatsApp Reply
          </CopyMorphButton>
        </div>
      </div>

      <div className="divide-y divide-[var(--border)]">
        {questions.length === 0 ? (
          <p className="py-5 text-[13.5px] text-[var(--ink-muted)] italic">
            No client questions yet. Click “+ Add question” above.
          </p>
        ) : (
          questions.map((q, idx) => (
            <div
              key={q.id}
              draggable={dragHandleId === q.id}
              onDragStart={(e) => {
                if (dragHandleId !== q.id) {
                  e.preventDefault();
                  return;
                }
                setDragIdx(idx);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (overIdx !== idx) setOverIdx(idx);
              }}
              onDragLeave={() => setOverIdx((cur) => (cur === idx ? null : cur))}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIdx !== null && dragIdx !== idx) {
                  onReorder(dragIdx, idx);
                }
                setDragIdx(null);
                setOverIdx(null);
                setDragHandleId(null);
              }}
              onDragEnd={() => {
                setDragIdx(null);
                setOverIdx(null);
                setDragHandleId(null);
              }}
              className={`doc-row py-3.5 flex items-start gap-3 group ${
                dragIdx === idx ? 'opacity-45' : ''
              } ${overIdx === idx && dragIdx !== idx ? 'border-t-2 border-t-[var(--confirmed)]' : ''}`}
            >
              <span
                onMouseDown={() => setDragHandleId(q.id)}
                onMouseUp={() => setDragHandleId(null)}
                className="hidden sm:inline-flex mt-1 shrink-0 text-[var(--ink-muted)] opacity-0 group-hover:opacity-60 cursor-grab active:cursor-grabbing select-none text-[12px] leading-none"
                title="Drag to reorder"
                aria-hidden="true"
              >
                ⋮⋮
              </span>
              <button
                type="button"
                onClick={() => {
                  onTogglePriority(q.id);
                  setPopId(q.id);
                  setTimeout(() => setPopId((cur) => (cur === q.id ? null : cur)), 320);
                }}
                className={`mt-0.5 shrink-0 font-mono-code text-[11px] font-medium px-2 py-0.5 rounded-full cursor-pointer transition-colors ${
                  q.priority === 'High'
                    ? 'bg-[var(--missing-bg)] text-[var(--missing)]'
                    : 'bg-[var(--unclear-bg)] text-[var(--unclear)]'
                } ${popId === q.id ? 'pill-pop' : ''}`}
                title="Click to toggle priority"
              >
                {q.priority}
              </button>
              <InlineEditableText
                value={q.question}
                placeholder="Type a question for the client…"
                autoFocus={autoFocusId === q.id}
                onAutoFocused={onClearAutoFocus}
                onCommit={(nextVal) => onUpdate(q.id, nextVal)}
                onCancelEmpty={() => onUpdate(q.id, '')}
                className="flex-1 text-[14.5px] leading-snug text-[var(--ink)] px-1 -mx-1"
              />
              <div className="row-actions shrink-0 flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => onMove(idx, -1)}
                  className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-25 cursor-pointer"
                  aria-label="Move up"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={idx === questions.length - 1}
                  onClick={() => onMove(idx, 1)}
                  className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-25 cursor-pointer"
                  aria-label="Move down"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(q.id)}
                  className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--missing)] hover:bg-[var(--missing-bg)] cursor-pointer"
                  aria-label="Delete question"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
