'use client';

import { useState } from 'react';
import type { ChecklistItem } from '@/types/brief';
import InlineEditableText from './InlineEditableText';

interface ChecklistPanelProps {
  items: ChecklistItem[];
  autoFocusId: string | null;
  onClearAutoFocus: () => void;
  onToggle: (id: string) => void;
  onUpdate: (id: string, text: string) => void;
  onMove: (idx: number, dir: -1 | 1) => void;
  onReorder: (fromIdx: number, toIdx: number) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
}

export default function ChecklistPanel({
  items,
  autoFocusId,
  onClearAutoFocus,
  onToggle,
  onUpdate,
  onMove,
  onReorder,
  onDelete,
  onAdd,
}: ChecklistPanelProps) {
  const [justCheckedId, setJustCheckedId] = useState<string | null>(null);
  const [dragHandleId, setDragHandleId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
        <span className="text-[12px] text-[var(--ink-muted)]">Deliverable progress · confirmation status shown separately</span>
        <button
          type="button"
          onClick={onAdd}
          className="text-[12.5px] font-medium text-[var(--confirmed)] hover:underline cursor-pointer"
        >
          + Add item
        </button>
      </div>
      <div className="divide-y divide-[var(--border)]">
        {items.length === 0 ? (
          <p className="py-5 text-[13.5px] text-[var(--ink-muted)] italic">
            No deliverables listed yet. Click “+ Add item” above.
          </p>
        ) : (
          items.map((item, idx) => {
            const done = item.status === 'done';
            const popping = justCheckedId === item.id;
            const needsConfirm =
              item.verificationStatus === 'to_be_confirmed' ||
              item.verificationStatus === 'unclear';
            return (
              <div
                key={item.id}
                draggable={dragHandleId === item.id}
                onDragStart={(e) => {
                  if (dragHandleId !== item.id) {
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
                className={`doc-row py-3.5 flex items-center gap-3 group ${
                  dragIdx === idx ? 'opacity-45' : ''
                } ${overIdx === idx && dragIdx !== idx ? 'border-t-2 border-t-[var(--confirmed)]' : ''}`}
              >
                <span
                  onMouseDown={() => setDragHandleId(item.id)}
                  onMouseUp={() => setDragHandleId(null)}
                  className="hidden sm:inline-flex shrink-0 text-[var(--ink-muted)] opacity-0 group-hover:opacity-60 cursor-grab active:cursor-grabbing select-none text-[12px] leading-none"
                  title="Drag to reorder"
                  aria-hidden="true"
                >
                  ⋮⋮
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onToggle(item.id);
                    setJustCheckedId(item.id);
                    setTimeout(() => setJustCheckedId((cur) => (cur === item.id ? null : cur)), 320);
                  }}
                  className={`shrink-0 w-[18px] h-[18px] rounded-[5px] border transition-all flex items-center justify-center cursor-pointer ${
                    done
                      ? 'bg-[var(--confirmed)] border-[var(--confirmed)] text-[var(--on-confirmed)]'
                      : 'border-[var(--border-strong)] hover:border-[var(--ink)]'
                  } ${popping ? 'check-pop' : ''}`}
                  aria-pressed={done}
                  aria-label="Toggle deliverable"
                >
                  {done && (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline
                        points="20 6 9 17 4 12"
                        className={popping ? 'check-stroke' : ''}
                        style={popping ? { strokeDasharray: 24 } : undefined}
                      />
                    </svg>
                  )}
                </button>
                <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <InlineEditableText
                    value={item.text}
                    placeholder="Type a deliverable item…"
                    autoFocus={autoFocusId === item.id}
                    onAutoFocused={onClearAutoFocus}
                    onCommit={(nextVal) => onUpdate(item.id, nextVal)}
                    onCancelEmpty={() => onUpdate(item.id, '')}
                    className={`flex-1 min-w-[160px] text-[14.5px] leading-snug px-1 -mx-1 ${
                      done ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'
                    }`}
                  />
                  {needsConfirm && (
                    <span className="shrink-0 text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-[var(--unclear-bg)] text-[var(--unclear)] border border-amber-500/25">
                      To be confirmed
                    </span>
                  )}
                </div>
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
                    disabled={idx === items.length - 1}
                    onClick={() => onMove(idx, 1)}
                    className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-25 cursor-pointer"
                    aria-label="Move down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--missing)] hover:bg-[var(--missing-bg)] cursor-pointer"
                    aria-label="Delete deliverable"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6L6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
