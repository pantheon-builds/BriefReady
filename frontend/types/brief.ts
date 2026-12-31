export type AppStage = 'entry' | 'loading' | 'studio';
export type StudioTab = 'brief' | 'checklist' | 'questions';
export type SourceMode = 'highlights' | 'edit';
export type CopyFormat = 'plain' | 'markdown' | 'email' | 'questions' | 'checklist';
export type PetMode = 'idle' | 'working' | 'happy' | 'error' | 'sleepy' | 'sunlit';
export type VerificationStatus = 'confirmed' | 'unclear' | 'to_be_confirmed';
export type ExtractStatus = 'ok' | 'partial' | 'fallback';
export type Provenance = 'source_verified' | 'user_edited' | 'user_added' | 'system_suggested';
export type ProjectCategory = 'web' | 'mobile' | 'branding' | 'saas' | 'unknown';
export interface ClientMessage { id?: string | null; sender: string; speaker?: string | null; text: string; timestamp?: string | null }
export interface SourceSpan { message_id: string; start: number; end: number; utf16_start: number; utf16_end: number; occurrence?: number; total_occurrences?: number }
export interface ClaimMeta { id?: string | null; span?: SourceSpan | null; source_msg_ids?: string[]; speaker_role?: string | null; reason_codes?: string[]; provenance?: Provenance; originalQuote?: string }
export interface ApiConfirmedItem extends ClaimMeta { text: string; quote: string }
export interface ApiUnclearItem extends ClaimMeta { text: string; quote_if_available?: string | null; reason?: string | null }
export interface ApiMissingItem { id?: string | null; decision: string }
export interface ApiChecklistItem { id?: string | null; text: string; status: VerificationStatus | 'pending' | 'done'; linked_requirement_ids?: string[] }
export interface ApiQuestionItem { id?: string | null; question: string; priority: 'blocker' | 'high' | 'medium' | 'low' | 'High' | 'Medium' }
export interface ConflictStatement { message_id: string; quote: string; value: string; span?: SourceSpan | null }
export interface ConflictItem { id: string; topic: string; kind: 'contradiction' | 'correction'; status: 'unresolved' | 'superseded'; statements: ConflictStatement[]; summary: string; current_statement_index?: number | null; superseded_statement_index?: number | null; superseded_by?: string | null; manualResolution?: string }
export interface GateStats { confirmed_verified_count: number; ungrounded_confirmed_count: number; blocked_claims_count: number }
export interface Readiness { score: number; label: 'ready' | 'needs_clarification'; validated_fields: string[]; open_fields: string[]; blockers: string[]; scoring: string; unresolved_conflict_count?: number }
export interface ProjectClassification { category: ProjectCategory; label: string; matched_categories: ProjectCategory[]; requires_user_confirmation: boolean }
export interface BlockedClaim { id: string; claim: string; reason: string; reason_codes?: string[]; source_msg_ids?: string[] }
export interface ExtractRequest { request_text?: string; messages?: ClientMessage[]; rubric_override?: ProjectCategory; user_sender_name?: string }
export interface ExtractResponse {
  status: ExtractStatus; message?: string | null; title?: string; project_title?: string | null; client_name?: string | null;
  original_request: string; schema_version?: string; messages?: ClientMessage[];
  confirmed: ApiConfirmedItem[]; unclear: ApiUnclearItem[]; missing: ApiMissingItem[];
  checklist: ApiChecklistItem[]; questions: ApiQuestionItem[];
  conflicts?: ConflictItem[]; blocked_claims?: BlockedClaim[]; gate_stats?: GateStats | null; warnings?: string[];
  readiness?: Readiness | null; project_classification?: ProjectClassification | null;
  normalized_budget?: unknown; normalized_timeline?: unknown; suggestions?: string[];
}
export interface ConfirmedItem extends ApiConfirmedItem { id: string }
export interface UnclearItem extends ApiUnclearItem { id: string; quote_if_available: string }
export interface MissingItem extends ApiMissingItem { id: string }
export interface ChecklistItem { id: string; text: string; status: 'pending' | 'done'; verificationStatus?: VerificationStatus; linked_requirement_ids?: string[]; provenance?: Provenance }
export interface ClientQuestion { id: string; question: string; priority: 'High' | 'Medium'; apiPriority?: ApiQuestionItem['priority'] }
export interface BriefState {
  status: ExtractStatus; message?: string | null; title: string; original_request: string;
  confirmed: ConfirmedItem[]; unclear: UnclearItem[]; missing: MissingItem[]; checklist: ChecklistItem[]; questions: ClientQuestion[];
  schema_version?: string; messages?: ClientMessage[]; conflicts?: ConflictItem[]; blocked_claims?: BlockedClaim[];
  gate_stats?: GateStats | null; warnings?: string[]; readiness?: Readiness | null; project_classification?: ProjectClassification | null;
  normalized_budget?: unknown; normalized_timeline?: unknown; suggestions?: string[]; client_name?: string | null; maskEnabled?: boolean; locallyEdited?: boolean;
}
export interface VerificationSpan {
  quote: string; start: number; end: number; type: 'confirmed' | 'unclear'; status: 'EXACT_MATCH' | 'UNCLEAR';
  key?: string; messageId?: string; itemId?: string;
}
