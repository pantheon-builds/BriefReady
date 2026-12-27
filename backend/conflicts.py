"""Deterministic contradiction and explicit-correction detector across ordered messages."""

from __future__ import annotations

import re

from schemas import ClientMessage, ConflictItem, ConflictStatement
from spans import resolve_quote_span

_CORRECTION_RE = re.compile(
    r"(?i)\b(?:actually|instead|sorry|correction|updated?|revised|make it|"
    r"change(?:d)?\s+(?:it\s+)?to|rather than|no longer|nahi|wait,)\b"
)

_BUDGET_RE = re.compile(
    r"(?i)(?:₹|rs\.?\s*|inr\s*)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakh|lakhs|lac|lacs)?"
    r"|(?<![\w])(\d[\d,]*(?:\.\d+)?)\s*(?:inr|rupees)\b"
)

_TIMELINE_DURATION_RE = re.compile(r"(?i)\b(\d+)\s*(day|days|week|weeks|month|months)\b")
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
_EXCLUDE_CLAUSE_RE = re.compile(
    r"(?i)\b(?:don'?t need|do not need|don'?t want|do not want|no need for|"
    r"not needed|exclude|skip|remove|drop|cancel|no)\b"
)


def _split_clauses(text: str) -> list[str]:
    return [part.strip() for part in re.split(r"(?<=[.!?])\s+|\n+", text) if part.strip()]


def _budget_amount(match: re.Match[str]) -> float:
    num_str = (match.group(1) or match.group(3)).replace(",", "")
    value = float(num_str)
    unit = (match.group(2) or "").casefold()
    if unit == "k":
        value *= 1000
    elif unit in {"lakh", "lakhs", "lac", "lacs"}:
        value *= 100000
    return value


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

    # Keep the first occurrence of the earliest value and the latest occurrence of the newest value.
    first = entries[0]
    latest = next(e for e in reversed(entries) if e[2] != first[2])
    pair = [first, latest]

    statements = [
        ConflictStatement(
            message_id=mid,
            quote=quote,
            value=val,
            span=resolve_quote_span(quote, messages),
        )
        for mid, quote, val, _corr in pair
    ]
    is_correction = latest[3]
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
            is_corr = bool(_CORRECTION_RE.search(clause))

            for m in _BUDGET_RE.finditer(clause):
                amt = _budget_amount(m)
                norm = f"INR {int(amt) if amt.is_integer() else amt}"
                budget_entries.append((msg_id, m.group(0), norm, is_corr))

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
            is_excluded = bool(_EXCLUDE_CLAUSE_RE.search(clause))
            for term in _DELIVERABLE_TERMS:
                if re.search(rf"\b{re.escape(term)}\b", low_clause):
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
