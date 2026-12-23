import type { BriefState, VerificationSpan } from '@/types/brief';

export function computeVerificationSpans(brief: BriefState): VerificationSpan[] {
  const src = brief.original_request || '';
  const spans: VerificationSpan[] = [];
  const seen = new Set<string>();

  for (const item of brief.confirmed) {
    if (!item.quote || seen.has(item.quote)) continue;
    const idx = src.indexOf(item.quote);
    if (idx !== -1) {
      seen.add(item.quote);
      spans.push({
        quote: item.quote,
        start: idx,
        end: idx + item.quote.length,
        type: 'confirmed',
        status: 'EXACT_MATCH',
      });
    }
  }

  for (const item of brief.unclear) {
    const q = item.quote_if_available;
    if (!q || seen.has(q)) continue;
    const idx = src.indexOf(q);
    if (idx !== -1) {
      seen.add(q);
      spans.push({
        quote: q,
        start: idx,
        end: idx + q.length,
        type: 'unclear',
        status: 'UNCLEAR',
      });
    }
  }

  return spans.sort((a, b) => a.start - b.start);
}

function checklistSuffix(item: BriefState['checklist'][number]): string {
  return item.verificationStatus === 'to_be_confirmed' || item.verificationStatus === 'unclear'
    ? ' (To be confirmed)'
    : '';
}

export function formatFullBriefPlain(b: BriefState): string {
  const lines: string[] = [b.title.toUpperCase(), ''];
  lines.push('CONFIRMED REQUIREMENTS:');
  if (b.confirmed.length === 0) lines.push('• None confirmed yet');
  b.confirmed.forEach((i) => lines.push(`• ${i.text}${i.quote ? ` ("${i.quote}")` : ''}`));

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

  return lines.join('\n');
}

export function formatFullBriefMarkdown(b: BriefState): string {
  const lines: string[] = [`# ${b.title}`, '', '## Confirmed'];
  b.confirmed.forEach((i) => lines.push(`- ${i.text}${i.quote ? ` — \`"${i.quote}"\`` : ''}`));
  lines.push('', '## Unclear');
  b.unclear.forEach((i) => lines.push(`- ${i.text}`));
  lines.push('', '## Missing Decisions');
  b.missing.forEach((i) => lines.push(`- ${i.decision} *(To be confirmed)*`));
  lines.push('', '## Deliverables');
  b.checklist.forEach((i) => lines.push(`- [${i.status === 'done' ? 'x' : ' '}] ${i.text}${checklistSuffix(i)}`));
  lines.push('', '## Questions for Client');
  b.questions.forEach((q, idx) => lines.push(`${idx + 1}. **[${q.priority}]** ${q.question}`));
  return lines.join('\n');
}

export function formatClientEmail(b: BriefState): string {
  const confirmed = b.confirmed.map((i) => `• ${i.text}`).join('\n') || '• To be confirmed';
  const qs = b.questions.map((q, idx) => `${idx + 1}. ${q.question}`).join('\n');
  return [
    `Subject: Quick scope recap — ${b.title}`,
    '',
    'Hi,',
    '',
    'Thanks for sharing the details! Here is what I have locked in from your message:',
    '',
    confirmed,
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
