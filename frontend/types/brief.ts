export type AppStage = 'entry' | 'loading' | 'studio';
export type StudioTab = 'brief' | 'checklist' | 'questions';
export type SourceMode = 'highlights' | 'edit';
export type CopyFormat = 'plain' | 'markdown' | 'email' | 'questions';
export type PetMode = 'idle' | 'working' | 'happy' | 'error' | 'sleepy' | 'sunlit';

export type VerificationStatus = 'confirmed' | 'unclear' | 'to_be_confirmed';
export type ExtractStatus = 'ok' | 'partial' | 'fallback';

export interface ApiConfirmedItem {
  text: string;
  quote: string;
}

export interface ApiUnclearItem {
  text: string;
  quote_if_available?: string | null;
}

export interface ApiMissingItem {
  decision: string;
}

export interface ApiChecklistItem {
  text: string;
  status: VerificationStatus | 'pending' | 'done';
}

export interface ApiQuestionItem {
  question: string;
  priority: 'blocker' | 'high' | 'medium' | 'low' | 'High' | 'Medium';
}

export interface ExtractRequest {
  request_text: string;
}

export interface ExtractResponse {
  status: ExtractStatus;
  message?: string | null;
  title?: string;
  original_request: string;
  confirmed: ApiConfirmedItem[];
  unclear: ApiUnclearItem[];
  missing: ApiMissingItem[];
  checklist: ApiChecklistItem[];
  questions: ApiQuestionItem[];
}

export interface ConfirmedItem extends ApiConfirmedItem {
  id: string;
}

export interface UnclearItem {
  id: string;
  text: string;
  quote_if_available: string;
}

export interface MissingItem extends ApiMissingItem {
  id: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  status: 'pending' | 'done';
  verificationStatus?: VerificationStatus;
}

export interface ClientQuestion {
  id: string;
  question: string;
  priority: 'High' | 'Medium';
}

export interface BriefState {
  status: ExtractStatus;
  message?: string | null;
  title: string;
  original_request: string;
  confirmed: ConfirmedItem[];
  unclear: UnclearItem[];
  missing: MissingItem[];
  checklist: ChecklistItem[];
  questions: ClientQuestion[];
}

export interface VerificationSpan {
  quote: string;
  start: number;
  end: number;
  type: 'confirmed' | 'unclear';
  status: 'EXACT_MATCH' | 'UNCLEAR';
}
