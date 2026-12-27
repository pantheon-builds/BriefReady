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


if __name__ == "__main__":
    print(run_input_safety_checks())
