"""Deterministic contradiction and explicit-correction detector across ordered messages."""

from __future__ import annotations

import re

from evidence_gate import _has_uncertainty, compute_gate_stats
from schemas import BriefResponse, ClientMessage, ConflictItem, ConflictStatement, UnclearItem
from spans import resolve_quote_span

_CORRECTION_RE = re.compile(
    r"(?i)\b(?:actually|instead|sorry|correction|updated?|revised|make it|"
    r"change(?:d)?\s+(?:it\s+)?to|rather than|no longer|nahi|wait,|ab|kar do|rakhna)\b"
)

# Match a single budget or a stated range ("₹15k to ₹20k") as one entry to avoid false conflicts.
_BUDGET_RE = re.compile(
    r"(?i)(?:₹|rs\.?\s*|inr\s*)\s*(\d[\d,]*(?:\.\d+)?)\s*(cr|crore|crores|lakh|lakhs|lac|lacs|l|k)?"
    r"(?:\s*(?:-|–|to)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(cr|crore|crores|lakh|lakhs|lac|lacs|l|k)?)?"
    r"|(?<![\w])(\d[\d,]*(?:\.\d+)?)\s*(?:inr|rupees)\b"
)

_TIMELINE_DURATION_RE = re.compile(
    r"(?i)\b(?:in|within|deadline(?:\s+is)?|deliver(?:y|ed)?(?:\s+in)?|"
    r"launch(?:\s+in)?|turnaround(?:\s+of)?|takes?)\s+"
    r"(\d+)\s*(day|days|week|weeks|month|months)\b"
)
_TIMELINE_DATE_RE = re.compile(
    r"(?i)\b(?:by|before|until|deadline(?:\s+is)?)\s+"
    r"(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
    r"|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}"
    r"|\d{4}-\d{2}-\d{2}|diwali|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b"
)

_PAGE_COUNT_RE = re.compile(r"(?i)\b(\d+)\s*(page|pages|screen|screens)\b")

_DELIVERABLE_TERMS = (
    "blog",
    "mobile app",
    "dark mode",
    "contact form",
    "payment",
    "razorpay",
    "stripe",
    "dashboard",
    "admin panel",
    "login",
    "ecommerce",
    "e-commerce",
    "newsletter",
)
_EXCLUDE_PREFIX_RE = re.compile(
    r"(?i)\b(?:don'?t (?:need|want|include)|do not (?:need|want|include)|no need for|"
    r"not needed|exclude|skip|remove|drop|cancel|without|no)\b"
)


def _split_clauses(text: str) -> list[str]:
    return [part.strip() for part in re.split(r"(?<=[.!?])\s+|\n+", text) if part.strip()]


def _scale_amount(num_str: str, unit_raw: str | None) -> float:
    value = float(num_str.replace(",", ""))
    unit = (unit_raw or "").casefold()
    if unit == "k":
        value *= 1000
    elif unit in {"l", "lakh", "lakhs", "lac", "lacs"}:
        value *= 100000
    elif unit in {"cr", "crore", "crores"}:
        value *= 10000000
    return value


def _fmt_num(val: float) -> str:
    return str(int(val)) if val.is_integer() else str(val)


def _budget_norm(match: re.Match[str]) -> str:
    if match.group(1):
        low = _scale_amount(match.group(1), match.group(2))
        if match.group(3):
            high_unit = match.group(4) or match.group(2)
            high = _scale_amount(match.group(3), high_unit)
            return f"INR {_fmt_num(low)}-{_fmt_num(high)}"
        return f"INR {_fmt_num(low)}"
    val = _scale_amount(match.group(5), None)
    return f"INR {_fmt_num(val)}"


def _is_term_excluded(low_clause: str, match_start: int) -> bool:
    """Check negation strictly in the local segment immediately preceding the deliverable term."""
    prefix = low_clause[max(0, match_start - 32) : match_start]
    local_segment = re.split(r"[,;]", prefix)[-1]
    return bool(_EXCLUDE_PREFIX_RE.search(local_segment))


def _build_conflict(
    conflict_id: str,
    topic: str,
    entries: list[tuple[str, str, str, bool]],
    messages: list[ClientMessage],
    summary_prefix: str,
) -> ConflictItem | None:
    """entries: list of (message_id, quote, normalized_value, is_correction_clause)."""
    distinct_values: list[str] = []
    for _mid, _q, val, _corr in entries:
        if val not in distinct_values:
            distinct_values.append(val)
    if len(distinct_values) < 2:
        return None

    latest = entries[-1]
    first = next(e for e in reversed(entries[:-1]) if e[2] != latest[2])
    pair = [first, latest]

    statements = [
        ConflictStatement(
            message_id=mid,
            quote=quote,
            value=val,
            span=resolve_quote_span(quote, [m for m in messages if m.id == mid]),
        )
        for mid, quote, val, _corr in pair
    ]
    role_by_id = {(m.id or f"msg_{i}"): m.sender.strip().casefold() for i, m in enumerate(messages, start=1)}
    latest_role = role_by_id.get(latest[0], "client")
    # Only client messages may supersede prior terms; freelancer counter-offers stay unresolved.
    is_correction = latest[3] and latest_role == "client"
    if is_correction:
        return ConflictItem(
            id=conflict_id,
            topic=topic,  # type: ignore[arg-type]
            kind="correction",
            status="superseded",
            statements=statements,
            summary=f"{summary_prefix}: '{first[2]}' superseded by '{latest[2]}'.",
            superseded_statement_index=0,
            current_statement_index=1,
            superseded_by=latest[0],
        )
    return ConflictItem(
        id=conflict_id,
        topic=topic,  # type: ignore[arg-type]
        kind="contradiction",
        status="unresolved",
        statements=statements,
        summary=f"{summary_prefix}: conflicting values '{first[2]}' vs '{latest[2]}'.",
    )


def detect_conflicts(messages: list[ClientMessage]) -> list[ConflictItem]:
    """Detect contradictory or explicitly corrected budget, timeline, scope, and deliverables."""
    budget_entries: list[tuple[str, str, str, bool]] = []
    timeline_entries: list[tuple[str, str, str, bool]] = []
    scope_entries: list[tuple[str, str, str, bool]] = []
    deliverable_map: dict[str, list[tuple[str, str, str, bool]]] = {}

    for msg in messages:
        msg_id = msg.id or "msg_1"
        for clause in _split_clauses(msg.text):
            is_corr = bool(_CORRECTION_RE.search(clause)) and not _has_uncertainty(clause)

            for m in _BUDGET_RE.finditer(clause):
                budget_entries.append((msg_id, m.group(0), _budget_norm(m), is_corr))

            for m in _TIMELINE_DURATION_RE.finditer(clause):
                num = m.group(1)
                unit = m.group(2).casefold().rstrip("s")
                norm = f"{num} {unit}{'s' if num != '1' else ''}"
                timeline_entries.append((msg_id, m.group(0), norm, is_corr))

            for m in _TIMELINE_DATE_RE.finditer(clause):
                norm = " ".join(m.group(1).casefold().split())
                timeline_entries.append((msg_id, m.group(0), norm, is_corr))

            for m in _PAGE_COUNT_RE.finditer(clause):
                num = m.group(1)
                unit = m.group(2).casefold().rstrip("s")
                norm = f"{num} {unit}{'s' if num != '1' else ''}"
                scope_entries.append((msg_id, m.group(0), norm, is_corr))

            low_clause = clause.casefold()
            for term in _DELIVERABLE_TERMS:
                term_match = re.search(rf"\b{re.escape(term)}\b", low_clause)
                if term_match:
                    is_excluded = _is_term_excluded(low_clause, term_match.start())
                    state = f"exclude:{term}" if is_excluded else f"include:{term}"
                    deliverable_map.setdefault(term, []).append((msg_id, clause, state, is_corr))

    conflicts: list[ConflictItem] = []

    def _maybe_add(
        topic: str,
        entries: list[tuple[str, str, str, bool]],
        prefix: str,
    ) -> None:
        item = _build_conflict(f"cnf_{len(conflicts) + 1}", topic, entries, messages, prefix)
        if item is not None:
            conflicts.append(item)

    _maybe_add("budget", budget_entries, "Budget")
    _maybe_add("timeline", timeline_entries, "Timeline")
    _maybe_add("scope", scope_entries, "Scope size")

    for term, entries in deliverable_map.items():
        _maybe_add("deliverables", entries, f"Deliverable ({term})")

    return conflicts


def reconcile_budget_conflicts(brief: BriefResponse, conflicts: list[ConflictItem]) -> BriefResponse:
    """Never let a stale or unresolved budget contribute to verified readiness.

    The existing conflict detector identifies the alternatives; keep only a
    positively verified, exact current amount linked to the current quote.
    Do not create a new Confirmed claim from the detector or promote Unclear.
    """
    budget_conflict = next((c for c in conflicts if c.topic == "budget"), None)
    if budget_conflict is None:
        return brief
    current = (
        budget_conflict.statements[budget_conflict.current_statement_index]
        if budget_conflict.status == "superseded" and budget_conflict.current_statement_index is not None
        else None
    )
    confirmed = []
    unclear = list(brief.unclear)
    for item in brief.confirmed:
        quoted_values = {_budget_norm(m) for m in _BUDGET_RE.finditer(item.quote)}
        claimed_values = {_budget_norm(m) for m in _BUDGET_RE.finditer(item.text)}
        if item.claim_type != "budget" and not (
            quoted_values and (claimed_values or re.search(r"(?i)\bbudget\b", item.text))
        ):
            confirmed.append(item)
            continue
        if (
            current is not None and item.span is not None and current.span is not None
            and item.span.message_id == current.message_id
            and item.span.start <= current.span.start and item.span.end >= current.span.end
            and quoted_values == {current.value}
            and (not claimed_values or claimed_values == {current.value})
        ):
            confirmed.append(item)
            continue
        code = "BUDGET_SUPERSEDED_OR_NOT_CURRENT" if current is not None else "BUDGET_UNRESOLVED_CONFLICT"
        unclear.append(UnclearItem(
            id=f"unc_{len(unclear) + 1}",
            text=item.text,
            quote_if_available=item.quote,
            span=item.span,
            source_msg_ids=item.source_msg_ids,
            claim_type=item.claim_type,
            speaker_role=item.speaker_role,
            polarity="uncertain",
            reason=code,
            reason_codes=[*item.reason_codes, code],
        ))
    if len(confirmed) == len(brief.confirmed):
        return brief
    return brief.model_copy(update={
        "confirmed": [item.model_copy(update={"id": f"req_{i}"}) for i, item in enumerate(confirmed, 1)],
        "unclear": unclear,
        "status": "partial",
        "gate_stats": compute_gate_stats(confirmed, brief.blocked_claims),
        "warnings": [*brief.warnings, "Non-current or unresolved budget evidence was moved to Unclear."],
    })
