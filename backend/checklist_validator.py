"""Deterministic checklist validation linked to verified Confirmed requirement IDs."""

from __future__ import annotations

import re

from schemas import ChecklistItem, ConfirmedItem

_STOP_WORDS = {
    "a",
    "an",
    "the",
    "for",
    "and",
    "or",
    "with",
    "to",
    "of",
    "in",
    "on",
    "at",
    "is",
    "be",
    "by",
    "our",
    "we",
    "build",
    "add",
    "create",
    "include",
    "implement",
    "setup",
    "set",
    "up",
    "make",
    "design",
    "page",
    "pages",
    "section",
    "feature",
    "item",
    "new",
    "need",
    "needs",
    "must",
    "should",
    "will",
    "hai",
    "aur",
    "ke",
    "liye",
    "ek",
}


def _tokens(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9₹]+", text.casefold())
    return {w for w in words if len(w) >= 2 and w not in _STOP_WORDS}


def validate_checklist(
    checklist: list[ChecklistItem],
    confirmed: list[ConfirmedItem],
) -> tuple[list[ChecklistItem], list[str]]:
    """Link checklist tasks to verified requirement IDs and block unbacked 'confirmed' tasks.

    - Tasks marked `confirmed` must match at least one verified Confirmed requirement; otherwise
      they are downgraded to `to_be_confirmed` with a deterministic warning.
    - Tasks marked `unclear` or `to_be_confirmed` remain non-confirmed even when linked.
    """
    req_tokens: list[tuple[str, set[str]]] = [
        (req.id or f"req_{idx}", _tokens(f"{req.text} {req.quote}"))
        for idx, req in enumerate(confirmed, start=1)
        if req.polarity != "negative" and req.claim_type != "exclusion"
    ]

    validated: list[ChecklistItem] = []
    warnings: list[str] = []

    for idx, item in enumerate(checklist, start=1):
        chk_id = item.id or f"chk_{idx}"
        item_toks = _tokens(item.text)
        linked = [req_id for req_id, r_toks in req_tokens if item_toks and (item_toks & r_toks)]

        status = item.status
        covered = set().union(*(r_toks for req_id, r_toks in req_tokens if req_id in linked))
        if status == "confirmed" and (not linked or not item_toks.issubset(covered)):
            status = "to_be_confirmed"
            warnings.append(
                f"Checklist item {chk_id} downgraded to to_be_confirmed "
                "(not fully supported by linked verified requirements)."
            )

        validated.append(
            item.model_copy(
                update={
                    "id": chk_id,
                    "status": status,
                    "linked_requirement_ids": linked,
                }
            )
        )

    return validated, warnings
