import json
import logging
import sys
from pathlib import Path
from types import SimpleNamespace

import httpx
from google.genai import errors, types

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from config import Settings
from llm_adapter import _extract_raw_text, extract_brief

DEMO_REQUEST = (
    "Build a modern website quickly for our brand, with a few pages and a contact form."
)
SECRET_KEY = "AIza-SUPER-SECRET-TEST-KEY"


def _settings(**overrides) -> Settings:
    data = {
        "gemini_api_key": SECRET_KEY,
        "gemini_model": "gemini-3.5-flash-lite",
        "llm_timeout_seconds": 12.0,
        "llm_max_retries": 1,
        "llm_retry_backoff_seconds": 0.5,
        "llm_retry_timeout_seconds": 6.0,
    }
    data.update(overrides)
    return Settings(**data)


def _valid_draft_json(quote: str = "a contact form") -> str:
    return json.dumps(
        {
            "confirmed": [{"text": "Include a contact form", "quote": quote}],
            "unclear": [{"text": "Page count is vague", "quote_if_available": "a few pages"}],
            "missing": [{"decision": "Target launch date"}],
            "checklist": [{"text": "Build contact form", "status": "confirmed"}],
            "questions": [{"question": "How many pages are needed?", "priority": "blocker"}],
        }
    )


def _api_error(code: int, retry_after: str | None = None) -> errors.APIError:
    headers = {"Retry-After": retry_after} if retry_after is not None else {}
    response = httpx.Response(status_code=code, headers=headers)
    return errors.APIError(code=code, response_json={"error": {"message": "upstream"}}, response=response)


def test_primary_success_passes_through_evidence_gate() -> None:
    calls: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        return _valid_draft_json("a contact form")

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert calls == [12.0]
    assert result.status == "ok"
    assert result.original_request == DEMO_REQUEST
    assert len(result.confirmed) == 1
    assert result.confirmed[0].quote == "a contact form"


def test_primary_success_with_bad_quote_is_downgraded_by_gate() -> None:
    def caller(_text: str, _settings: Settings, _timeout_s: float) -> str:
        return _valid_draft_json("hallucinated quote")

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert result.status == "partial"
    assert result.confirmed == []
    assert len(result.blocked_claims) == 1
    assert result.blocked_claims[0].reason == "UNMATCHED_QUOTE"
    assert result.gate_stats is not None
    assert result.gate_stats.blocked_claims_count == 1


def test_transient_429_retries_once_with_backoff_and_cap() -> None:
    calls: list[float] = []
    sleeps: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        if len(calls) == 1:
            raise _api_error(429)
        return _valid_draft_json()

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=sleeps.append)

    assert calls == [12.0, 6.0]
    assert sleeps == [0.5]
    assert result.status == "ok"


def test_bounded_retry_after_is_respected() -> None:
    calls: list[float] = []
    sleeps: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        if len(calls) == 1:
            raise _api_error(429, retry_after="2.0")
        return _valid_draft_json()

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=sleeps.append)

    assert calls == [12.0, 6.0]
    assert sleeps == [2.0]
    assert result.status == "ok"


def test_excessive_retry_after_skips_retry_and_returns_fallback() -> None:
    calls: list[float] = []
    sleeps: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        raise _api_error(429, retry_after="60")

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=sleeps.append)

    assert calls == [12.0]
    assert sleeps == []
    assert result.status == "fallback"
    assert result.confirmed == []


def test_transient_503_retries_once_and_recovers() -> None:
    calls: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        if len(calls) == 1:
            raise _api_error(503)
        return _valid_draft_json()

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert calls == [12.0, 6.0]
    assert result.status == "ok"


def test_timeout_retries_once_then_falls_back_safely() -> None:
    calls: list[float] = []
    sleeps: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        raise httpx.ReadTimeout("timed out")

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=sleeps.append)

    assert calls == [12.0, 6.0]
    assert sleeps == [0.5]
    assert result.status == "fallback"
    assert result.confirmed == []
    assert "timed out" in (result.message or "").lower()


def test_network_error_retries_once_then_falls_back() -> None:
    calls: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        raise httpx.ConnectError("connection dropped")

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert calls == [12.0, 6.0]
    assert result.status == "fallback"
    assert result.confirmed == []


def test_invalid_json_does_not_retry_or_leak_raw_output(caplog) -> None:
    raw_bad = '{"confirmed": "BROKEN_RAW_LLM_SENTINEL"'
    calls: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        return raw_bad

    with caplog.at_level(logging.INFO):
        result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert calls == [12.0]
    assert result.status == "fallback"
    assert result.confirmed == []
    assert "BROKEN_RAW_LLM_SENTINEL" not in result.model_dump_json()
    assert "BROKEN_RAW_LLM_SENTINEL" not in caplog.text
    assert DEMO_REQUEST not in caplog.text
    assert SECRET_KEY not in caplog.text


def test_schema_mismatch_does_not_retry() -> None:
    calls: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        return json.dumps({"confirmed": [], "unexpected_field": "bad"})

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert calls == [12.0]
    assert result.status == "fallback"
    assert result.confirmed == []


def test_non_object_json_does_not_retry() -> None:
    calls: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        return '["not", "an", "object"]'

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert calls == [12.0]
    assert result.status == "fallback"
    assert result.confirmed == []


def test_truncated_response_is_rejected_without_retry() -> None:
    truncated = SimpleNamespace(
        candidates=[SimpleNamespace(finish_reason=types.FinishReason.MAX_TOKENS)],
        text='{"confirmed": [',
    )
    calls: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        return _extract_raw_text(truncated)

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert calls == [12.0]
    assert result.status == "fallback"
    assert result.confirmed == []


def test_400_client_error_does_not_retry() -> None:
    calls: list[float] = []

    def caller(_text: str, _settings: Settings, timeout_s: float) -> str:
        calls.append(timeout_s)
        raise _api_error(400)

    result = extract_brief(DEMO_REQUEST, _settings(), caller=caller, sleep_fn=lambda _: None)

    assert calls == [12.0]
    assert result.status == "fallback"
    assert result.confirmed == []


def test_missing_api_key_returns_fallback_without_calling_model(caplog) -> None:
    with caplog.at_level(logging.INFO):
        result = extract_brief(DEMO_REQUEST, _settings(gemini_api_key=""))

    assert result.status == "fallback"
    assert result.confirmed == []
    assert "not configured" in (result.message or "").lower()
    assert DEMO_REQUEST not in caplog.text
