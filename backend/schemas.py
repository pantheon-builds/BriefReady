from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ChecklistStatus = Literal["confirmed", "unclear", "to_be_confirmed"]
QuestionPriority = Literal["blocker", "high", "medium", "low"]
ResponseStatus = Literal["ok", "partial", "fallback"]
ProjectCategory = Literal["web", "mobile", "branding", "saas", "unknown"]
ConflictTopic = Literal["budget", "timeline", "scope", "deliverables"]
ConflictKind = Literal["contradiction", "correction"]
ConflictStatus = Literal["unresolved", "superseded"]

SCHEMA_VERSION = "3.0"
MIN_REQUEST_CHARS = 10
MAX_REQUEST_CHARS = 8000
MAX_MESSAGES = 20


class _StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ClientMessage(_StrictModel):
    """One ordered message in a multi-message client conversation."""

    id: str | None = Field(default=None, min_length=1, max_length=64)
    sender: str = Field(default="client", min_length=1, max_length=64)
    text: str
    timestamp: str | None = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def validate_non_blank(self) -> "ClientMessage":
        if self.id is not None and not self.id.strip():
            raise ValueError("message id must not be blank.")
        if not self.sender.strip():
            raise ValueError("message sender must not be blank.")
        if not self.text.strip():
            raise ValueError("message text must not be blank.")
        return self


class ExtractRequest(_StrictModel):
    request_text: str | None = None
    messages: list[ClientMessage] | None = None
    rubric_override: ProjectCategory | None = None

    @model_validator(mode="after")
    def validate_input(self) -> "ExtractRequest":
        if self.request_text is None and self.messages is None:
            raise ValueError("Provide either request_text or messages.")
        if self.request_text is not None and self.messages is not None:
            raise ValueError("Provide either request_text or messages, not both.")

        if self.messages is not None:
            if len(self.messages) == 0:
                raise ValueError("messages must contain at least 1 message.")
            if len(self.messages) > MAX_MESSAGES:
                raise ValueError(f"messages must contain at most {MAX_MESSAGES} messages.")
            seen_ids: set[str] = set()
            for msg in self.messages:
                if msg.id is not None:
                    if msg.id in seen_ids:
                        raise ValueError("Duplicate message id provided.")
                    seen_ids.add(msg.id)
            combined = self.combined_text()
        else:
            assert self.request_text is not None
            combined = self.request_text

        # Enforce bounds without mutating or truncating original wording.
        if len(combined) > MAX_REQUEST_CHARS:
            raise ValueError(f"request_text must be at most {MAX_REQUEST_CHARS} characters.")
        if len(combined.strip()) < MIN_REQUEST_CHARS:
            raise ValueError(
                f"request_text must contain at least {MIN_REQUEST_CHARS} non-whitespace characters."
            )
        return self

    def resolved_messages(self) -> list[ClientMessage]:
        """Return ordered messages with stable deterministic IDs (msg_1, msg_2, ...)."""
        if self.messages is not None:
            return [
                msg.model_copy(update={"id": msg.id or f"msg_{idx}"})
                for idx, msg in enumerate(self.messages, start=1)
            ]
        assert self.request_text is not None
        return [ClientMessage(id="msg_1", sender="client", text=self.request_text)]

    def combined_text(self) -> str:
        """Return verbatim request_text for single-message, or joined texts for multi-message."""
        if self.messages is not None:
            return "\n".join(msg.text for msg in self.messages)
        assert self.request_text is not None
        return self.request_text


class SourceSpan(_StrictModel):
    """Exact end-exclusive source span in both Python code points and JS UTF-16 code units."""

    message_id: str = Field(min_length=1)
    start: int = Field(ge=0)
    end: int = Field(ge=0)
    utf16_start: int = Field(ge=0)
    utf16_end: int = Field(ge=0)
    occurrence: int = Field(default=0, ge=0)
    total_occurrences: int = Field(default=1, ge=1)


class ConflictStatement(_StrictModel):
    message_id: str = Field(min_length=1)
    quote: str = Field(min_length=1)
    value: str = Field(min_length=1)
    span: SourceSpan | None = None


class ConflictItem(_StrictModel):
    id: str = Field(min_length=1)
    topic: ConflictTopic
    kind: ConflictKind
    status: ConflictStatus
    statements: list[ConflictStatement] = Field(min_length=2)
    summary: str = Field(min_length=1)
    current_statement_index: int | None = None
    superseded_statement_index: int | None = None


class ProjectClassification(_StrictModel):
    category: ProjectCategory
    label: str = Field(min_length=1)
    matched_categories: list[ProjectCategory] = Field(default_factory=list)
    requires_user_confirmation: bool


class NormalizedBudget(_StrictModel):
    original_text: str = Field(min_length=1)
    currency: str = Field(min_length=1)
    amount: float | None = None
    range: list[float] | None = None
    is_range: bool
    is_approximate: bool
    precision: Literal["approximate", "stated"]


class NormalizedTimeline(_StrictModel):
    original_text: str = Field(min_length=1)
    normalized_date: str | None = None
    is_ambiguous: bool
    kind: Literal["explicit_date", "relative_or_vague"]


class ReadinessAssessment(_StrictModel):
    score: int = Field(ge=0, le=100)
    label: Literal["ready", "needs_clarification"]
    validated_fields: list[str] = Field(default_factory=list)
    open_fields: list[str] = Field(default_factory=list)
    blockers: list[str] = Field(default_factory=list)
    scoring: str = Field(min_length=1)


# --- Untrusted LLM draft schema (sent to Gemini; excludes server-owned IDs/spans/scores) ---


class DraftConfirmedItem(_StrictModel):
    text: str = Field(min_length=1)
    quote: str = Field(min_length=1)


class DraftUnclearItem(_StrictModel):
    text: str = Field(min_length=1)
    quote_if_available: str | None = None


class DraftMissingItem(_StrictModel):
    decision: str = Field(min_length=1)


class DraftChecklistItem(_StrictModel):
    text: str = Field(min_length=1)
    status: ChecklistStatus


class DraftQuestionItem(_StrictModel):
    question: str = Field(min_length=1)
    priority: QuestionPriority


class LLMDraft(_StrictModel):
    """Untrusted candidate structure returned by the LLM before the evidence gate."""

    confirmed: list[DraftConfirmedItem] = Field(default_factory=list)
    unclear: list[DraftUnclearItem] = Field(default_factory=list)
    missing: list[DraftMissingItem] = Field(default_factory=list)
    checklist: list[DraftChecklistItem] = Field(default_factory=list)
    questions: list[DraftQuestionItem] = Field(default_factory=list)


# --- Verified API response models ---


class ConfirmedItem(_StrictModel):
    id: str | None = None
    text: str = Field(min_length=1)
    quote: str = Field(min_length=1)
    span: SourceSpan | None = None


class UnclearItem(_StrictModel):
    id: str | None = None
    text: str = Field(min_length=1)
    quote_if_available: str | None = None
    span: SourceSpan | None = None
    reason: str | None = None


class MissingItem(_StrictModel):
    id: str | None = None
    decision: str = Field(min_length=1)


class ChecklistItem(_StrictModel):
    id: str | None = None
    text: str = Field(min_length=1)
    status: ChecklistStatus
    linked_requirement_ids: list[str] = Field(default_factory=list)


class QuestionItem(_StrictModel):
    id: str | None = None
    question: str = Field(min_length=1)
    priority: QuestionPriority


class BriefResponse(_StrictModel):
    schema_version: str = SCHEMA_VERSION
    original_request: str
    messages: list[ClientMessage] = Field(default_factory=list)
    confirmed: list[ConfirmedItem] = Field(default_factory=list)
    unclear: list[UnclearItem] = Field(default_factory=list)
    missing: list[MissingItem] = Field(default_factory=list)
    checklist: list[ChecklistItem] = Field(default_factory=list)
    questions: list[QuestionItem] = Field(default_factory=list)
    conflicts: list[ConflictItem] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    status: ResponseStatus
    message: str | None = None
    project_classification: ProjectClassification | None = None
    normalized_budget: NormalizedBudget | None = None
    normalized_timeline: NormalizedTimeline | None = None
    readiness: ReadinessAssessment | None = None
    suggestions: list[str] = Field(default_factory=list)


class HealthResponse(_StrictModel):
    status: Literal["ok"]
