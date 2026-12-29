from __future__ import annotations

import re
from .test_cases import TEST_CASES, ROUND3_CASES
from ai_ml.nonce_guard import guard_client_message


def run_input_safety_checks() -> dict:
    """Run offline boundary/nonce checks over all offline evaluation inputs.

    This does not call Gemini and does not measure extraction accuracy.
    """
    passed: list[str] = []
    failed: list[str] = []
    all_cases = TEST_CASES + ROUND3_CASES
    for case in all_cases:
        message = case["text"]
        expected_valid = isinstance(message, str) and 10 <= len(message.strip()) and len(message) <= 8000
        try:
            guarded = guard_client_message(message)
            actual_valid = bool(re.fullmatch(r"[0-9a-f]{16}", guarded.nonce))
            actual_valid = actual_valid and guarded.nonce in guarded.framed_message
            actual_valid = actual_valid and message in guarded.framed_message
            actual_valid = actual_valid and "untrusted client-provided data" in guarded.framed_message
        except (TypeError, ValueError):
            actual_valid = False
        if actual_valid == expected_valid:
            passed.append(case["id"])
        else:
            failed.append(case["id"])
    total = len(all_cases)
    return {
        "total": total,
        "passed": len(passed),
        "failed": failed,
        "pass_rate": round(len(passed) / total, 4) if total else 0.0,
    }


def run_quality_checks() -> dict:
    """Run deterministic Round 3 quality checks without external model/API calls.

    These checks validate routing, conservative normalization, conflict-aware
    readiness, and the extraction policy text. They are not an LLM accuracy score.
    """
    from ai_ml.prompt import SYSTEM_INSTRUCTION
    from ai_ml.quality import assess_readiness, classify_project, normalize_budget, normalize_timeline
    from conflicts import detect_conflicts
    from schemas import ClientMessage

    checks: dict[str, bool] = {}
    category_cases = {
        "web": "Build a website for the client.",
        "mobile": "Create an Android app for customers.",
        "branding": "Develop a brand identity and logo.",
        "saas": "Build a multi-tenant SaaS platform.",
    }
    for category, source in category_cases.items():
        checks[f"classification_{category}"] = classify_project(source)["category"] == category
    checks["classification_mixed_requires_confirmation"] = (
        classify_project("Build a website and Android app")["category"] == "unknown"
        and classify_project("Build a website and Android app")["requires_user_confirmation"]
    )
    checks["hinglish_web_classification"] = classify_project("Bhai ek website chahiye")["category"] == "web"
    budget = normalize_budget("Budget around ₹18k")
    checks["approximate_budget_preserved"] = bool(
        budget and budget["amount"] == 18000 and budget["is_approximate"] and budget["original_text"] == "₹18k"
    )
    timeline = normalize_timeline("Launch before Diwali")
    checks["relative_timeline_not_invented"] = bool(
        timeline and timeline["normalized_date"] is None and timeline["is_ambiguous"]
    )
    msgs = [
        ClientMessage(id="m001", sender="client", text="Need 5 pages."),
        ClientMessage(id="m002", sender="client", text="Need 8 pages."),
    ]
    conflicts = detect_conflicts(msgs)
    readiness = assess_readiness(
        "Build a website with 5 pages and 8 pages",
        [{"text": "Build a website", "quote": "Build a website", "polarity": "positive"}],
        [],
        "web",
        unresolved_conflicts=sum(c.status == "unresolved" for c in conflicts),
    )
    checks["unresolved_conflict_blocks_readiness"] = (
        bool(conflicts)
        and readiness["unresolved_conflict_count"] == 1
        and any("unresolved client instruction conflict" in item for item in readiness["blockers"])
        and readiness["score"] <= 69
    )
    policy_terms = (
        "tentative", "conditional", "excluded", "suggestions", "acceptance criteria",
        "hinglish", "corrections", "unresolved", "quote", "source_msg_ids", "delegated",
    )
    checks["prompt_covers_round3_boundaries"] = all(
        term.casefold() in SYSTEM_INSTRUCTION.casefold() for term in policy_terms
    )
    passed = sum(checks.values())
    return {
        "suite": "round3_deterministic_quality",
        "total": len(checks),
        "passed": passed,
        "failed": [name for name, ok in checks.items() if not ok],
        "pass_rate": round(passed / len(checks), 4) if checks else 0.0,
        "scope_note": "Offline deterministic checks only; no Gemini extraction accuracy is claimed.",
    }


if __name__ == "__main__":
    print({"input_safety": run_input_safety_checks(), "quality": run_quality_checks()})
