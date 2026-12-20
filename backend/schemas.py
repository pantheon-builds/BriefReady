from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ChecklistStatus = Literal["confirmed", "unclear", "to_be_confirmed"]
QuestionPriority = Literal["blocker", "high", "medium", "low"]
ResponseStatus = Literal["ok", "partial", "fallback"]

MIN_REQUEST_CHARS = 10
MAX_REQUEST_CHARS = 8000


class _StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ExtractRequest(_StrictModel):
    request_text: str

    @field_validator("request_text")
    @classmethod
    def validate_request_length(cls, value: str) -> str:
        # Enforce bounds without mutating or truncating original wording.
        if len(value) > MAX_REQUEST_CHARS:
            raise ValueError(f"request_text must be at most {MAX_REQUEST_CHARS} characters.")
        if len(value.strip()) < MIN_REQUEST_CHARS:
            raise ValueError(
                f"request_text must contain at least {MIN_REQUEST_CHARS} non-whitespace characters."
            )
        return value


class ConfirmedItem(_StrictModel):
    text: str = Field(min_length=1)
    quote: str = Field(min_length=1)


class UnclearItem(_StrictModel):
    text: str = Field(min_length=1)
    quote_if_available: str | None = None


class MissingItem(_StrictModel):
    decision: str = Field(min_length=1)


class ChecklistItem(_StrictModel):
    text: str = Field(min_length=1)
    status: ChecklistStatus


class QuestionItem(_StrictModel):
    question: str = Field(min_length=1)
    priority: QuestionPriority


class LLMDraft(_StrictModel):
    """Untrusted candidate structure returned by the LLM before the evidence gate."""

    confirmed: list[ConfirmedItem] = Field(default_factory=list)
    unclear: list[UnclearItem] = Field(default_factory=list)
    missing: list[MissingItem] = Field(default_factory=list)
    checklist: list[ChecklistItem] = Field(default_factory=list)
    questions: list[QuestionItem] = Field(default_factory=list)


class BriefResponse(_StrictModel):
    original_request: str
    confirmed: list[ConfirmedItem] = Field(default_factory=list)
    unclear: list[UnclearItem] = Field(default_factory=list)
    missing: list[MissingItem] = Field(default_factory=list)
    checklist: list[ChecklistItem] = Field(default_factory=list)
    questions: list[QuestionItem] = Field(default_factory=list)
    status: ResponseStatus
    message: str | None = None


class HealthResponse(_StrictModel):
    status: Literal["ok"]
