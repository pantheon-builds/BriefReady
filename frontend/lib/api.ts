import type { BriefState, ExtractResponse, ExtractRequest, ProjectCategory, ClientMessage } from '@/types/brief';
import { buildLocalMockResponse, cleanWhatsAppMetadata, hydrateBriefResponse } from './samples';

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/+$/, '');
const USE_MOCK_FALLBACK = process.env.NEXT_PUBLIC_USE_MOCK_FALLBACK === 'true';
// Backend worst-case latency: 12s primary + 0.5s backoff + 6s retry = 18.5s
const EXTRACT_TIMEOUT_MS = 40_000;

export class ExtractApiError extends Error {
  public readonly isTimeout: boolean;
  public readonly status?: number;
  constructor(message: string, isTimeout = false, status?: number) {
    super(message);
    this.name = 'ExtractApiError';
    this.isTimeout = isTimeout;
    this.status = status;
  }
}

/**
 * Silent cold-start warm-up ping on app mount (for Render / Railway free tiers).
 */
export function pingHealth(): void {
  if (!API_BASE) return;
  fetch(`${API_BASE}/health`, { method: 'GET', cache: 'no-store' }).catch(() => {
    // Ignore warm-up errors silently
  });
}

export interface ExtractResult {
  brief: BriefState;
  cleanedWhatsAppCount: number;
  usedFallback: boolean;
}

/**
 * Calls POST /api/extract with a 40-second AbortController timeout.
 * When NEXT_PUBLIC_API_BASE_URL is unset in local dev, resolves via the deterministic local mock.
 */
export async function extractBrief(
  rawText: string,
  options: { forceFallback?: boolean; rubricOverride?: ProjectCategory; messages?: ClientMessage[]; maskEnabled?: boolean; userSenderName?: string } = {}
): Promise<ExtractResult> {
  const { cleanedCount } = cleanWhatsAppMetadata(rawText);
  // Preserve original timestamps/speakers so backend parsing and offsets remain correct.
  const payloadText = options.messages ? options.messages.map(m => m.text).join("\n") : rawText.trim();
  const payload: ExtractRequest = options.messages ? { messages: options.messages } : { request_text: payloadText };
  const CATEGORY_LABELS: Record<Exclude<ProjectCategory, 'unknown'>, string> = {
    web: 'Website',
    mobile: 'Mobile App',
    branding: 'Branding',
    saas: 'SaaS',
  };
  const applyCategoryOverride = (brief: BriefState): BriefState => {
    if (!options.rubricOverride || options.rubricOverride === 'unknown') return brief;
    if (brief.project_classification?.category === options.rubricOverride) return brief;
    return {
      ...brief,
      project_classification: {
        category: options.rubricOverride,
        label: CATEGORY_LABELS[options.rubricOverride],
        matched_categories: [options.rubricOverride],
        requires_user_confirmation: false,
      },
    };
  };
  if (options.rubricOverride && options.rubricOverride !== 'unknown') {
    payload.rubric_override = options.rubricOverride;
  }
  if (options.userSenderName && !options.messages) payload.user_sender_name = options.userSenderName;

  if (payloadText.length < 10 || payloadText.length > 8000) {
    throw new ExtractApiError(
      'Request must be between 10 and 8,000 characters (excluding surrounding spaces).',
      false
    );
  }

  if (options.forceFallback) {
    await new Promise((r) => setTimeout(r, 450));
    const fb = buildLocalMockResponse(payloadText, true);
    return {
      brief: applyCategoryOverride({ ...hydrateBriefResponse(fb), maskEnabled: options.maskEnabled }),
      cleanedWhatsAppCount: cleanedCount,
      usedFallback: true,
    };
  }

  // Local UI development mode when backend URL is not configured yet
  if (!API_BASE) {
    if (process.env.NODE_ENV === 'production') {
      throw new ExtractApiError('Backend API URL is not configured', false);
    }
    await new Promise((r) => setTimeout(r, 1150));
    const mock = buildLocalMockResponse(payloadText, false);
    return {
      brief: applyCategoryOverride({ ...hydrateBriefResponse(mock), maskEnabled: options.maskEnabled }),
      cleanedWhatsAppCount: cleanedCount,
      usedFallback: false,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_BASE}/api/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      if (res.status === 422) {
        throw new ExtractApiError(
          'Request must be between 10 and 8,000 characters (with at least 10 non-whitespace characters).',
          false
        );
      }
      const msg = res.status === 429 ? "Rate limited. Wait and retry." : res.status === 504 ? "Extraction timed out. Retry or use safe fallback." : res.status >= 500 ? "Extraction service unavailable. Retry shortly." : `Extraction API returned HTTP ${res.status}`;
      throw new ExtractApiError(msg, res.status === 504, res.status);
    }

    const data = (await res.json()) as ExtractResponse;
    if (!data || typeof data.original_request !== 'string' || !['ok','partial','fallback'].includes(data.status) || !['confirmed','unclear','missing','checklist','questions'].every(k => Array.isArray(data[k as keyof ExtractResponse]))) {
      throw new ExtractApiError('Invalid extraction response shape', false);
    }

    const hydrated = hydrateBriefResponse(data);
    hydrated.maskEnabled = options.maskEnabled;
    return {
      brief: applyCategoryOverride(hydrated),
      cleanedWhatsAppCount: cleanedCount,
      usedFallback: hydrated.status === 'fallback',
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    if (isAbort) {
      throw new ExtractApiError('Extraction timed out (40s)', true);
    }
    if (err instanceof ExtractApiError) throw err;
    if (USE_MOCK_FALLBACK) {
      const fb = buildLocalMockResponse(payloadText, true);
      return {
        brief: applyCategoryOverride({ ...hydrateBriefResponse(fb), maskEnabled: options.maskEnabled }),
        cleanedWhatsAppCount: cleanedCount,
        usedFallback: true,
      };
    }
    throw new ExtractApiError('Could not reach the extraction service', false);
  } finally {
    clearTimeout(timer);
  }
}

/** The caller must mask and review the text before calling. Never sends a ZIP or attachments. */
export async function parseWhatsApp(text:string,userSenderName?:string):Promise<{messages:ClientMessage[];dropped_system_lines:number;date_order:'DMY'|'MDY'}> {
  if(!API_BASE) throw new ExtractApiError('Backend API URL is not configured');
  const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),15000);
  try {
    const res=await fetch(API_BASE+'/api/parse-whatsapp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,...(userSenderName?{user_sender_name:userSenderName}:{})}),signal:ctl.signal});
    if(!res.ok) throw new ExtractApiError(res.status===429?'Chat parser rate limited. Wait and retry.':'Chat parser failed (HTTP '+res.status+').',false,res.status);
    const data=await res.json();
    if(!Array.isArray(data.messages)||!data.messages.length||!data.messages.every((m:ClientMessage)=>typeof m.text==='string'&&!!m.text.trim()&&['client','freelancer'].includes(m.sender))||!['DMY','MDY'].includes(data.date_order)||!Number.isInteger(data.dropped_system_lines)) throw new ExtractApiError('No valid chat messages found.');
    if(data.messages.length>20||data.messages.map((m:ClientMessage)=>m.text).join('\n').length>8000) throw new ExtractApiError('Select a smaller excerpt: maximum 20 messages and 8,000 characters.');
    return data;
  } catch(e){if(e instanceof ExtractApiError)throw e;throw new ExtractApiError('Could not parse the WhatsApp chat. Retry or paste a smaller excerpt.');}finally{clearTimeout(timer);}
}
