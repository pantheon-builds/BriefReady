import type { BriefState, ExtractResponse } from '@/types/brief';
import { buildLocalMockResponse, cleanWhatsAppMetadata, hydrateBriefResponse } from './samples';

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/+$/, '');
const USE_MOCK_FALLBACK = process.env.NEXT_PUBLIC_USE_MOCK_FALLBACK === 'true';
// Backend worst-case latency: 12s primary + 0.5s backoff + 6s retry = 18.5s
const EXTRACT_TIMEOUT_MS = 22_000;

export class ExtractApiError extends Error {
  public readonly isTimeout: boolean;
  constructor(message: string, isTimeout = false) {
    super(message);
    this.name = 'ExtractApiError';
    this.isTimeout = isTimeout;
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
 * Calls POST /api/extract with a 22-second AbortController timeout.
 * When NEXT_PUBLIC_API_BASE_URL is unset in local dev, resolves via the deterministic local mock.
 */
export async function extractBrief(
  rawText: string,
  options: { forceFallback?: boolean } = {}
): Promise<ExtractResult> {
  const { cleaned, cleanedCount } = cleanWhatsAppMetadata(rawText);
  const candidate = (cleaned || rawText).trim();
  const payloadText = candidate.length >= 10 ? candidate : rawText.trim();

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
      brief: hydrateBriefResponse(fb),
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
      brief: hydrateBriefResponse(mock),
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
      body: JSON.stringify({ request_text: payloadText }),
      signal: controller.signal,
    });

    if (!res.ok) {
      if (res.status === 422) {
        throw new ExtractApiError(
          'Request must be between 10 and 8,000 characters (with at least 10 non-whitespace characters).',
          false
        );
      }
      throw new ExtractApiError(`Extraction API returned HTTP ${res.status}`, false);
    }

    const data = (await res.json()) as ExtractResponse;
    if (!data || typeof data.original_request !== 'string') {
      throw new ExtractApiError('Invalid extraction response shape', false);
    }

    const hydrated = hydrateBriefResponse(data);
    return {
      brief: hydrated,
      cleanedWhatsAppCount: cleanedCount,
      usedFallback: hydrated.status === 'fallback',
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    if (isAbort) {
      throw new ExtractApiError('Extraction timed out (22s)', true);
    }
    if (err instanceof ExtractApiError) throw err;
    if (USE_MOCK_FALLBACK) {
      const fb = buildLocalMockResponse(payloadText, true);
      return {
        brief: hydrateBriefResponse(fb),
        cleanedWhatsAppCount: cleanedCount,
        usedFallback: true,
      };
    }
    throw new ExtractApiError('Could not reach the extraction service', false);
  } finally {
    clearTimeout(timer);
  }
}
