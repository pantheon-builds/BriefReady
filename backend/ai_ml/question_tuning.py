import re
from typing import Any

PRIORITY_ORDER = {"blocker": 0, "high": 1, "medium": 2, "low": 3}


def tune_questions(draft: dict[str, Any], limit: int = 5) -> list[dict[str, str]]:
    """Deduplicate questions and order them by the API contract's priority levels."""
    questions = draft.get("questions", [])
    cleaned: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in questions:
        if not isinstance(item, dict):
            continue
        question = str(item.get("question", "")).strip()
        priority = item.get("priority", "medium")
        if not question or question.casefold() in seen:
            continue
        seen.add(question.casefold())
        if priority not in PRIORITY_ORDER:
            priority = "medium"
        cleaned.append({"priority": priority, "question": question})
    cleaned.sort(key=lambda item: PRIORITY_ORDER[item["priority"]])
    return cleaned[:max(0, limit)]


def is_redundant_budget_question(question: str) -> bool:
    """Only generic budget questions are redundant; preserve tax/payment/scope clarifications."""
    cleaned = question.strip().rstrip("?.!").casefold()
    return bool(re.fullmatch(
        r"(?:what is (?:the |your |our )?(?:final |current |exact )?budget|"
        r"(?:can|could) you confirm (?:the |your )?(?:final |current |exact )?budget|"
        r"(?:please )?confirm (?:the |your )?(?:final |current |exact )?budget|"
        r"which budget is current)",
        cleaned,
    ))
