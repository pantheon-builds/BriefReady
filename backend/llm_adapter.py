import json
import logging
import math
import time
from collections.abc import Callable
from typing import Any

import httpx
from google import genai
from google.genai import errors, types
from pydantic import ValidationError

from ai_ml.judge import JudgeCaller, apply_layer2_judge
from ai_ml.nonce_guard import guard_client_message
from ai_ml.prompt import SYSTEM_INSTRUCTION, build_user_prompt
from ai_ml.quality import (
    assess_readiness,
    classify_project,
    normalize_budget,
    normalize_timeline,
    prioritize_missing,
)
from ai_ml.question_tuning import is_redundant_budget_question, tune_questions
from checklist_validator import validate_checklist
from config import Settings
from conflicts import detect_conflicts, reconcile_budget_conflicts
from evidence_gate import apply_evidence_gate
from fallback import build_fallback_response
from schemas import (
    BriefResponse,
    ClientMessage,
    LLMDraft,
    MissingItem,
    NormalizedBudget,
    NormalizedTimeline,
    ProjectCategory,
    ProjectClassification,
    QuestionItem,
    ReadinessAssessment,
)

logger = logging.getLogger("briefready.llm")

# Type alias: receives (original_request, settings, timeout_seconds) and returns raw JSON text.
LLMCaller = Callable[[str, Settings, float], str]


class _DeterministicLLMError(Exception):
    """Non-retryable model output failure (e.g., truncation or empty output)."""


def _extract_raw_text(response: Any) -> str:
    candidates = getattr(response, "candidates", None) or []
    if candidates:
        finish_reason = getattr(candidates[0], "finish_reason", None)
        if finish_reason is not None and (
            finish_reason == types.FinishReason.MAX_TOKENS
            or getattr(finish_reason, "name", None) == "MAX_TOKENS"
        ):
            raise _DeterministicLLMError("truncated_output")

    raw_text = getattr(response, "text", None)
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise _DeterministicLLMError("empty_output")
    return raw_text


def _call_gemini(
    original_request: str, settings: Settings, timeout_seconds: float,
    messages: list[ClientMessage] | None = None,
) -> str:
    # Gemini rejects server deadlines < 10s with 400; enforce exact timeout client-side via httpx.
    server_timeout_ms = max(10_000, int(timeout_seconds * 1000))
    thinking_config = (
        types.ThinkingConfig(thinking_budget=settings.gemini_thinking_budget)
        if settings.gemini_thinking_budget is not None
        else None
    )
    config = types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        temperature=settings.gemini_temperature,
        max_output_tokens=settings.gemini_max_output_tokens,
        response_mime_type="application/json",
        response_json_schema=LLMDraft.model_json_schema(),
        thinking_config=thinking_config,
    )

    # Keep the server-owned request text unchanged for spans, but provide the
    # model with the actual ordered message IDs and roles rather than a bare
    # concatenation. JSON framing can expand escapes beyond the raw input cap.
    if messages is not None:
        framed_payload = json.dumps(
            {"ordered_messages": [{"id": m.id, "sender": m.sender, "text": m.text} for m in messages]},
            ensure_ascii=False,
        )
        guarded = guard_client_message(framed_payload, max_chars=100_000)
    else:
        guarded = guard_client_message(original_request)
    user_prompt = build_user_prompt(guarded.framed_message)
    with httpx.Client(timeout=timeout_seconds) as http_client:
        # Disable SDK-level retries so our bounded retry loop is the sole retry authority.
        client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(
                timeout=server_timeout_ms,
                retry_options=types.HttpRetryOptions(attempts=1),
                httpx_client=http_client,
            ),
        )
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=user_prompt,
            config=config,
        )
    return _extract_raw_text(response)


def _parse_retry_after(exc: errors.APIError) -> float | None:
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None)
    if not headers:
        return None
    raw = headers.get("Retry-After") or headers.get("retry-after")
    if raw is None:
        return None
    try:
        seconds = float(str(raw).strip())
    except ValueError:
        return None
    if not math.isfinite(seconds) or seconds < 0:
        return None
    return seconds


def _classify_error(exc: BaseException) -> tuple[bool, int | None, float | None, str]:
    """Return (is_retryable, http_status, retry_after_seconds, fallback_message)."""
    if isinstance(exc, (_DeterministicLLMError, json.JSONDecodeError, ValidationError)):
        return (
            False,
            None,
            None,
            "The extraction response could not be validated safely. "
            "No unverified claims were marked Confirmed. Please retry.",
        )

    if isinstance(exc, errors.APIError):
        code = getattr(exc, "code", None)
        if code == 429:
            return (
                True,
                code,
                _parse_retry_after(exc),
                "The extraction service is temporarily rate-limited. "
                "No unverified claims were marked Confirmed. Please retry in a moment.",
            )
        if isinstance(code, int) and 500 <= code <= 599:
            return (
                True,
                code,
                _parse_retry_after(exc),
                "The extraction service is temporarily unavailable. "
                "No unverified claims were marked Confirmed. Please retry in a moment.",
            )
        return (
            False,
            code if isinstance(code, int) else None,
            None,
            "Automated extraction could not process this request right now. "
            "No unverified claims were marked Confirmed. Please retry later.",
        )

    if isinstance(exc, (TimeoutError, httpx.TimeoutException)):
        return (
            True,
            None,
            None,
            "The extraction service timed out. "
            "No unverified claims were marked Confirmed. Please retry in a moment.",
        )

    if isinstance(exc, (ConnectionError, OSError, httpx.TransportError)):
        return (
            True,
            None,
            None,
            "A temporary network error interrupted extraction. "
            "No unverified claims were marked Confirmed. Please retry in a moment.",
        )

    return (
        False,
        None,
        None,
        "Automated extraction encountered an unexpected error. "
        "No unverified claims were marked Confirmed. Please retry.",
    )


def _parse_draft(raw_text: str) -> LLMDraft:
    payload = json.loads(raw_text)
    if not isinstance(payload, dict):
        raise _DeterministicLLMError("non_object_json")
    return LLMDraft.model_validate(payload)


def extract_brief(
    original_request: str,
    settings: Settings,
    *,
    messages: list[ClientMessage] | None = None,
    rubric_override: ProjectCategory | None = None,
    caller: LLMCaller | None = None,
    judge_caller: JudgeCaller | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> BriefResponse:
    """Draft with the LLM, verify with the pure-Python evidence gate, or return a safe fallback."""
    resolved_messages = messages or [
        ClientMessage(id="msg_1", sender="client", text=original_request)
    ]
    if caller is None and not settings.gemini_api_key.strip():
        logger.warning("llm_outcome=skipped reason=missing_api_key")
        return build_fallback_response(
            original_request=original_request,
            messages=resolved_messages,
            message=(
                "AI extraction is not configured right now. "
                "No unverified claims were marked Confirmed. Please retry later."
            ),
        )

    max_attempts = 1 + settings.llm_max_retries
    overall_start = time.perf_counter()
    # Reserve total wall-clock budget for extraction + optional retry + Layer 2 judge.
    total_budget_s = (
        settings.llm_timeout_seconds
        + (settings.llm_retry_backoff_seconds + settings.llm_retry_timeout_seconds if settings.llm_max_retries > 0 else 0.0)
        + 6.0
    )
    last_message = (
        "Automated extraction is temporarily unavailable. "
        "No unverified claims were marked Confirmed. Review your original request and retry."
    )
    gated_result: BriefResponse | None = None

    for attempt in range(max_attempts):
        timeout_s = (
            settings.llm_timeout_seconds
            if attempt == 0
            else settings.llm_retry_timeout_seconds
        )
        start = time.perf_counter()
        try:
            raw_text = (
                caller(original_request, settings, timeout_s)
                if caller is not None else
                _call_gemini(original_request, settings, timeout_s, resolved_messages)
            )
            draft = _parse_draft(raw_text)
            duration_ms = (time.perf_counter() - start) * 1000
            gated_result = apply_evidence_gate(
                original_request, draft, messages=resolved_messages
            )
            logger.info(
                "llm_attempt=%d timeout_s=%.1f outcome=success gate_status=%s duration_ms=%.1f",
                attempt + 1,
                timeout_s,
                gated_result.status,
                duration_ms,
            )
            break
        except Exception as exc:
            duration_ms = (time.perf_counter() - start) * 1000
            retryable, http_status, retry_after, fallback_msg = _classify_error(exc)
            last_message = fallback_msg
            has_retry_left = attempt + 1 < max_attempts
            # Zero-body logging: never log prompts, raw output, client text, keys, or exception text.
            logger.warning(
                "llm_attempt=%d timeout_s=%.1f outcome=error error_type=%s "
                "http_status=%s retryable=%s duration_ms=%.1f",
                attempt + 1,
                timeout_s,
                type(exc).__name__,
                http_status,
                retryable and has_retry_left,
                duration_ms,
            )
            if not (retryable and has_retry_left):
                break

            delay = settings.llm_retry_backoff_seconds
            if retry_after is not None:
                # Respect bounded Retry-After; skip retry if it would exceed our retry budget.
                if retry_after > settings.llm_retry_timeout_seconds:
                    logger.warning(
                        "llm_retry=skipped reason=retry_after_exceeds_budget retry_after=%.1f",
                        retry_after,
                    )
                    break
                delay = max(delay, retry_after)
            sleep_fn(delay)

    if gated_result is None:
        return build_fallback_response(
            original_request=original_request,
            messages=resolved_messages,
            message=last_message,
        )

    conflicts = detect_conflicts(resolved_messages)
    gated_result = reconcile_budget_conflicts(gated_result, conflicts)

    # Layer 2 judge runs only for live calls (caller is None) or explicitly injected judge_caller.
    if caller is None or judge_caller is not None:
        elapsed_s = time.perf_counter() - overall_start
        remaining_s = total_budget_s - elapsed_s
        judge_timeout_s = min(6.0, settings.llm_timeout_seconds, remaining_s) if remaining_s >= 1.0 else 0.0
        gated_result = apply_layer2_judge(
            gated_result,
            settings,
            judge_caller=judge_caller,
            timeout_seconds=judge_timeout_s,
        )

    payload = gated_result.model_dump()
    prioritized_missing = prioritize_missing(payload.get("missing", []), original_request)
    validated_checklist, checklist_warnings = validate_checklist(
        gated_result.checklist, gated_result.confirmed
    )
    warnings = list(gated_result.warnings) + checklist_warnings
    unresolved_count = sum(1 for c in conflicts if c.status == "unresolved")
    if unresolved_count > 0:
        noun = "conflict" if unresolved_count == 1 else "conflicts"
        warnings.append(
            f"{unresolved_count} unresolved {noun} detected; confirm current values with client."
        )

    category_data = classify_project(original_request, override=rubric_override)
    budget_data = normalize_budget(original_request)
    timeline_data = normalize_timeline(original_request)
    # Never present the first of several conflicting terms as a final value.
    # For a correction, normalize only the last explicitly corrected statement.
    for conflict in conflicts:
        if conflict.topic not in {"budget", "timeline"}:
            continue
        current = conflict.statements[conflict.current_statement_index].quote if (
            conflict.status == "superseded" and conflict.current_statement_index is not None
        ) else None
        if conflict.topic == "budget":
            budget_data = normalize_budget(current) if current else None
        else:
            timeline_data = normalize_timeline(current) if current else None
    readiness_data = assess_readiness(
        original_request,
        payload.get("confirmed", []),
        prioritized_missing,
        category_data["category"],
        unresolved_conflicts=unresolved_count,
    )
    # Remove only generic budget questions when a current value actually
    # passed evidence verification. Keep specific tax, payment, and scope questions.
    verified_budget = any(
        item.polarity not in {"negative", "uncertain"}
        and item.claim_type != "exclusion"
        and (item.claim_type == "budget" or "budget" in item.text.casefold())
        and normalize_budget(item.quote) is not None
        for item in gated_result.confirmed
    )
    if verified_budget and "budget" in readiness_data["validated_fields"] and budget_data is not None:
        payload["questions"] = [
            q for q in payload["questions"] if not is_redundant_budget_question(q["question"])
        ]
        prioritized_missing = [
            item for item in prioritized_missing
            if item["decision"].strip().rstrip(".").casefold()
            not in {"budget", "exact budget", "final budget", "current budget", "budget confirmation"}
        ]
    tuned_questions = tune_questions(payload, limit=5)
    # Suggestions are explicitly separated from facts and carry no source-evidence status.
    suggestions = (
        ["Ask the client to define measurable acceptance criteria."]
        if "acceptance_criteria" in readiness_data["open_fields"]
        or "approval_criteria" in readiness_data["open_fields"]
        else []
    )

    return gated_result.model_copy(
        update={
            "checklist": validated_checklist,
            "questions": [
                QuestionItem.model_validate({**item, "id": f"q_{idx}"})
                for idx, item in enumerate(tuned_questions, start=1)
            ],
            "missing": [
                MissingItem.model_validate({**item, "id": f"mis_{idx}"})
                for idx, item in enumerate(prioritized_missing, start=1)
            ],
            "conflicts": conflicts,
            "warnings": warnings,
            "project_classification": ProjectClassification.model_validate(category_data),
            "normalized_budget": (
                NormalizedBudget.model_validate(budget_data) if budget_data is not None else None
            ),
            "normalized_timeline": (
                NormalizedTimeline.model_validate(timeline_data) if timeline_data is not None else None
            ),
            "readiness": ReadinessAssessment.model_validate(readiness_data),
            "suggestions": suggestions,
        }
    )
