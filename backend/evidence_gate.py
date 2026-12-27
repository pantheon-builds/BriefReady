import re

from schemas import (
    BriefResponse,
    ChecklistItem,
    ClientMessage,
    ConfirmedItem,
    LLMDraft,
    MissingItem,
    QuestionItem,
    UnclearItem,
)
from spans import resolve_quote_span

_EXCLUSION_RE = re.compile(
    r"(?i)\b(?:don'?t need|do not need|don'?t want|do not want|not needed|exclude|skip|no need for|without)\b"
    r"|\bno\s+[a-z]"
)
_TENTATIVE_RE = re.compile(
    r"(?i)\b(?:maybe|perhaps|possibly|might|could|ideally|if possible|if time|agar time|shayad|"
    r"hopefully|probably|try to|nice to have|optional|considering|thinking of|"
    r"around|approx|approximately|roughly|about|asap|soon|quickly|tbd|tbc|thoda)\b"
)
_AMBIGUOUS_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})(?!\d|/\d{2,4}|\s*(?:aspect\s+)?ratio\b)")


def _has_ambiguous_date(quote: str) -> bool:
    for match in _AMBIGUOUS_DATE_RE.finditer(quote):
        a, b = int(match.group(1)), int(match.group(2))
        if 1 <= a <= 31 and 1 <= b <= 31 and (a <= 12 or b <= 12):
            return True
    return False


def _classify_uncertainty(quote: str) -> str | None:
    """Return a downgrade reason when a verbatim quote expresses hedging, exclusion, or ambiguity."""
    if _EXCLUSION_RE.search(quote):
        return "excluded_item"
    if _TENTATIVE_RE.search(quote):
        return "tentative_language"
    if _has_ambiguous_date(quote):
        return "ambiguous_date"
    return None


def apply_evidence_gate(
    original_request: str,
    draft: LLMDraft,
    *,
    messages: list[ClientMessage] | None = None,
) -> BriefResponse:
    """Verify every Confirmed claim against exact source wording, spans, and certainty.

    - Unmatched/blank quotes are downgraded to Unclear with quote_if_available=None and no span.
    - Tentative, approximate, excluded, or ambiguous-date quotes are downgraded to Unclear
      while retaining their exact quote and SourceSpan provenance.
    - Duplicate quotes emit a deterministic disambiguation warning without leaking body text.
    """
    resolved_messages = messages or [
        ClientMessage(id="msg_1", sender="client", text=original_request)
    ]

    verified_confirmed: list[ConfirmedItem] = []
    verified_unclear: list[UnclearItem] = []
    warnings: list[str] = []
    downgraded_unmatched = 0
    downgraded_uncertain = 0

    for item in draft.confirmed:
        span = resolve_quote_span(item.quote, resolved_messages)
        if span is None:
            downgraded_unmatched += 1
            verified_unclear.append(
                UnclearItem(
                    id=f"unc_{len(verified_unclear) + 1}",
                    text=item.text,
                    quote_if_available=None,
                    span=None,
                    reason="unmatched_quote",
                )
            )
            continue

        uncertainty_reason = _classify_uncertainty(item.quote)
        if uncertainty_reason is not None:
            downgraded_uncertain += 1
            unc_id = f"unc_{len(verified_unclear) + 1}"
            verified_unclear.append(
                UnclearItem(
                    id=unc_id,
                    text=item.text,
                    quote_if_available=item.quote,
                    span=span,
                    reason=uncertainty_reason,
                )
            )
            if span.total_occurrences > 1:
                warnings.append(
                    f"Item {unc_id} quote appears {span.total_occurrences} times; "
                    f"linked to occurrence {span.occurrence + 1} in {span.message_id}."
                )
            continue

        req_id = f"req_{len(verified_confirmed) + 1}"
        verified_confirmed.append(
            ConfirmedItem(id=req_id, text=item.text, quote=item.quote, span=span)
        )
        if span.total_occurrences > 1:
            warnings.append(
                f"Requirement {req_id} quote appears {span.total_occurrences} times; "
                f"linked to occurrence {span.occurrence + 1} in {span.message_id}."
            )

    for item in draft.unclear:
        span = resolve_quote_span(item.quote_if_available, resolved_messages)
        quote = item.quote_if_available if span is not None else None
        unc_id = f"unc_{len(verified_unclear) + 1}"
        verified_unclear.append(
            UnclearItem(
                id=unc_id,
                text=item.text,
                quote_if_available=quote,
                span=span,
            )
        )
        if span is not None and span.total_occurrences > 1:
            warnings.append(
                f"Item {unc_id} quote appears {span.total_occurrences} times; "
                f"linked to occurrence {span.occurrence + 1} in {span.message_id}."
            )

    missing_items = [
        MissingItem(id=f"mis_{idx}", decision=item.decision)
        for idx, item in enumerate(draft.missing, start=1)
    ]
    checklist_items = [
        ChecklistItem(id=f"chk_{idx}", text=item.text, status=item.status)
        for idx, item in enumerate(draft.checklist, start=1)
    ]
    question_items = [
        QuestionItem(id=f"q_{idx}", question=item.question, priority=item.priority)
        for idx, item in enumerate(draft.questions, start=1)
    ]

    total_downgraded = downgraded_unmatched + downgraded_uncertain
    if total_downgraded > 0:
        status = "partial"
        parts: list[str] = []
        if downgraded_unmatched > 0:
            noun = "claim was" if downgraded_unmatched == 1 else "claims were"
            parts.append(
                f"{downgraded_unmatched} unverified {noun} moved to Unclear because the "
                "quoted wording did not appear verbatim in the original request"
            )
        if downgraded_uncertain > 0:
            noun = "claim was" if downgraded_uncertain == 1 else "claims were"
            parts.append(
                f"{downgraded_uncertain} hedged, excluded, or ambiguous {noun} moved to Unclear "
                "with source provenance preserved"
            )
        message = "; ".join(parts) + "."
    else:
        status = "ok"
        message = None

    return BriefResponse(
        original_request=original_request,
        messages=resolved_messages,
        confirmed=verified_confirmed,
        unclear=verified_unclear,
        missing=missing_items,
        checklist=checklist_items,
        questions=question_items,
        warnings=warnings,
        status=status,
        message=message,
    )
