import type { BriefState, VerificationSpan } from '@/types/brief';

export function sourceDisplay(brief: BriefState) {
  if (brief.schema_version !== '3.0' || !brief.messages?.length) return { text: brief.original_request, offsets: new Map<string, number>() };
  const offsets = new Map<string, number>(); let text = '';
  for (const msg of brief.messages) {
    if (text) text += '\n\n';
    text += (msg.speaker || msg.sender) + ':\n';
    if (msg.id) offsets.set(msg.id, text.length);
    text += msg.text;
  }
  return { text, offsets };
}
export function computeVerificationSpans(brief: BriefState): VerificationSpan[] {
  const { text, offsets } = sourceDisplay(brief);
  const spans: VerificationSpan[] = [];
  const add = (item: BriefState['confirmed'][number] | BriefState['unclear'][number], quote: string, type: 'confirmed'|'unclear') => {
    if (!quote || item.provenance === 'user_edited' || item.provenance === 'user_added' || item.provenance === 'system_suggested') return;
    let start: number, end: number;
    if (brief.schema_version === '3.0') {
      const sp = item.span;
      if (!sp && type === 'unclear') {
        start = text.indexOf(quote); end = start + quote.length;
        if (start < 0 || text.indexOf(quote, end) >= 0) return;
      } else {
        const offset = sp ? offsets.get(sp.message_id) : undefined;
        if (!sp || offset === undefined || !Number.isInteger(sp.utf16_start) || !Number.isInteger(sp.utf16_end)) return;
        const msg = brief.messages?.find(m => m.id === sp.message_id);
        if (!msg || sp.utf16_start < 0 || sp.utf16_end > msg.text.length || sp.utf16_end <= sp.utf16_start ||
            msg.text.slice(sp.utf16_start, sp.utf16_end) !== quote) return;
        start = offset + sp.utf16_start; end = offset + sp.utf16_end;
      }
    } else {
      start = text.indexOf(quote); end = start + quote.length;
      if (start < 0 || text.indexOf(quote, end) >= 0) return; // legacy ambiguous occurrence is not span-verified
    }
    spans.push({ quote, start, end, key: item.id, itemId: item.id, messageId: item.span?.message_id, type,
      status: type === 'confirmed' ? 'EXACT_MATCH' : 'UNCLEAR' });
  };
  brief.confirmed.forEach(i => add(i, i.quote, 'confirmed'));
  brief.unclear.forEach(i => add(i, i.quote_if_available, 'unclear'));
  return spans.sort((a,b) => a.start-b.start || a.end-b.end);
}

export function provenanceLabel(item: BriefState['confirmed'][number]) {
  return item.provenance === 'source_verified' ? 'Verified from chat' : item.provenance === 'user_edited' ? 'Edited by you — reconfirm' : item.provenance === 'user_added' ? 'Added by you — reconfirm' : 'Unverified suggestion — review';
}
export function verifiedClaims(b: BriefState) { return b.confirmed.filter(i => i.provenance === 'source_verified'); }
export function manualClaims(b: BriefState) { return b.confirmed.filter(i => i.provenance !== 'source_verified'); }
function conflictLines(b: BriefState) {
  return (b.conflicts || []).map(c => `• ${c.topic}: ${c.manualResolution ? 'Manual decision (confirm with client): '+c.manualResolution : c.status === 'superseded' ? 'Explicit correction: '+c.summary : 'UNRESOLVED: '+c.summary} — ${c.statements.map(s => s.value).join(' / ')}`);
}
function round3Lines(b: BriefState) {
  const lines: string[] = [];
  if (b.conflicts?.length) lines.push('', 'CONFLICTS / CORRECTIONS:', ...conflictLines(b));
  if (b.readiness && !b.locallyEdited) lines.push('', `READINESS (last extraction): ${Math.min(b.readiness.score, b.conflicts?.some(c=>c.status==="unresolved") ? 69 : 100)}%`, ...b.readiness.blockers.map(x=>'• '+x));
  if (b.locallyEdited) lines.push('', 'Readiness needs re-verification after edits.');
  return lines;
}

function checklistSuffix(item: BriefState['checklist'][number]): string {
  return item.verificationStatus === 'to_be_confirmed' || item.verificationStatus === 'unclear'
    ? ' (To be confirmed)'
    : '';
}

export function formatFullBriefPlain(b: BriefState): string {
  const lines: string[] = [b.title.toUpperCase(), ''];
  lines.push('CONFIRMED REQUIREMENTS:');
  if (verifiedClaims(b).length === 0) lines.push('• None confirmed yet');
  verifiedClaims(b).forEach((i) => lines.push(`• ${i.text}${i.quote ? ` ("${i.quote}")` : ''}`));
  if (manualClaims(b).length) lines.push('', 'MANUAL / UNVERIFIED — PLEASE CONFIRM:', ...manualClaims(b).map(i=>`• ${i.text} (${provenanceLabel(i)})`));

  lines.push('', 'NEEDS CLARIFICATION:');
  if (b.unclear.length === 0) lines.push('• None');
  b.unclear.forEach((i) => lines.push(`• ${i.text}`));

  lines.push('', 'MISSING DECISIONS (To Be Confirmed):');
  if (b.missing.length === 0) lines.push('• None');
  b.missing.forEach((i) => lines.push(`• ${i.decision} — To be confirmed`));

  lines.push('', 'DELIVERABLES CHECKLIST:');
  b.checklist.forEach((i) => lines.push(`${i.status === 'done' ? '[x]' : '[ ]'} ${i.text}${checklistSuffix(i)}`));

  lines.push('', 'QUESTIONS FOR CLIENT:');
  b.questions.forEach((q, idx) => lines.push(`${idx + 1}. [${q.priority}] ${q.question}`));

  return [...lines, ...round3Lines(b)].join('\n');
}

export function formatFullBriefMarkdown(b: BriefState): string {
  const lines: string[] = [`# ${b.title}`, '', '## Confirmed'];
  verifiedClaims(b).forEach((i) => lines.push(`- ${i.text}${i.quote ? ` — \`"${i.quote}"\`` : ''}`));
  if (manualClaims(b).length) lines.push('', '## Manual / Unverified — Please confirm', ...manualClaims(b).map(i=>`- ${i.text} (${provenanceLabel(i)})`));
  lines.push('', '## Unclear');
  b.unclear.forEach((i) => lines.push(`- ${i.text}`));
  lines.push('', '## Missing Decisions');
  b.missing.forEach((i) => lines.push(`- ${i.decision} *(To be confirmed)*`));
  lines.push('', '## Deliverables');
  b.checklist.forEach((i) => lines.push(`- [${i.status === 'done' ? 'x' : ' '}] ${i.text}${checklistSuffix(i)}`));
  lines.push('', '## Questions for Client');
  b.questions.forEach((q, idx) => lines.push(`${idx + 1}. **[${q.priority}]** ${q.question}`));
  return [...lines, ...round3Lines(b)].join('\n');
}

export function formatClientEmail(b: BriefState): string {
  const confirmed = verifiedClaims(b).map((i) => `• ${i.text}`).join('\n') || '• To be confirmed';
  const qs = b.questions.map((q, idx) => `${idx + 1}. ${q.question}`).join('\n');
  return [
    `Subject: Quick scope recap — ${b.title}`,
    '',
    'Hi,',
    '',
    'Thanks for sharing the details! Here is what I have locked in from your message:',
    '',
    confirmed,
    ...(manualClaims(b).length ? ['', 'Updated / added on my end — please confirm:', ...manualClaims(b).map(i=>'• '+i.text)] : []),
    ...round3Lines(b),
    '',
    'Before we finalize the timeline and kick off, could you quickly confirm these points?',
    '',
    qs,
    '',
    'Once confirmed, I’ll send over the final plan.',
    '',
    'Best,',
  ].join('\n');
}

export function formatChecklistText(b: BriefState): string {
  return b.checklist.map((i) => `${i.status === 'done' ? '[x]' : '[ ]'} ${i.text}${checklistSuffix(i)}`).join('\n');
}

export function formatQuestionsReplyText(b: BriefState): string {
  const qs = b.questions.map((q, idx) => `${idx + 1}. ${q.question}`).join('\n');
  return [
    'Thanks for sharing the details! Before we lock scope and start, could you please confirm these quick points?',
    '',
    qs,
    '',
    'Once confirmed, I’ll share the final timeline and kickoff plan.',
  ].join('\n');
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function triggerButtonRipple(e: React.MouseEvent<HTMLElement>): void {
  const btn = e.currentTarget;
  const rect = btn.getBoundingClientRect();
  const circle = document.createElement('span');
  const diameter = Math.max(rect.width, rect.height);
  const radius = diameter / 2;
  circle.style.width = `${diameter}px`;
  circle.style.height = `${diameter}px`;
  circle.style.left = `${e.clientX - rect.left - radius}px`;
  circle.style.top = `${e.clientY - rect.top - radius}px`;
  circle.className = 'ripple-circle';
  btn.appendChild(circle);
  setTimeout(() => circle.remove(), 550);
}
