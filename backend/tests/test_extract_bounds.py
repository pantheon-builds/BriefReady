import logging
import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main
from schemas import BriefResponse


def _stub_fallback(original_request: str, _settings, **_kwargs) -> BriefResponse:
    from fallback import build_fallback_response

    return build_fallback_response(original_request, messages=_kwargs.get("messages"))


def test_extract_rejects_9_chars_and_strips_raw_input(caplog) -> None:
    client = TestClient(main.app)
    payload = "short msg"
    assert len(payload) == 9

    with caplog.at_level(logging.INFO):
        response = client.post("/api/extract", json={"request_text": payload})

    assert response.status_code == 422
    assert payload not in response.text
    assert payload not in caplog.text
    assert "input" not in response.json()["detail"][0]


def test_extract_rejects_whitespace_only_over_min_length() -> None:
    client = TestClient(main.app)
    response = client.post("/api/extract", json={"request_text": " " * 25})

    assert response.status_code == 422
    assert "input" not in response.json()["detail"][0]


def test_extract_rejects_8001_chars_without_truncating_or_echoing(caplog) -> None:
    client = TestClient(main.app)
    payload = "a" * 8001

    with caplog.at_level(logging.INFO):
        response = client.post("/api/extract", json={"request_text": payload})

    assert response.status_code == 422
    assert "aaaaa" not in response.text
    assert "aaaaa" not in caplog.text


def test_extract_accepts_exact_10_and_8000_char_boundaries(monkeypatch, caplog) -> None:
    monkeypatch.setattr(main, "extract_brief", _stub_fallback)
    client = TestClient(main.app)

    for length, marker in [(10, "BOUNDARY10"), (8000, "Z" * 8000)]:
        assert len(marker) == length
        with caplog.at_level(logging.INFO):
            response = client.post("/api/extract", json={"request_text": marker})

        assert response.status_code == 200
        parsed = BriefResponse.model_validate(response.json())
        assert parsed.original_request == marker
        assert marker not in caplog.text


def test_extract_rejects_missing_or_extra_fields() -> None:
    client = TestClient(main.app)

    missing = client.post("/api/extract", json={})
    assert missing.status_code == 422

    extra = client.post(
        "/api/extract",
        json={"request_text": "Valid request with enough text.", "unexpected": True},
    )
    assert extra.status_code == 422
    assert "Valid request" not in extra.text


def test_extract_supports_multi_message_input_with_stable_ids(monkeypatch) -> None:
    monkeypatch.setattr(main, "extract_brief", _stub_fallback)
    client = TestClient(main.app)

    response = client.post(
        "/api/extract",
        json={
            "messages": [
                {"sender": "client", "text": "Need a website for our cafe."},
                {"sender": "client", "text": "Budget is around ₹20k."},
            ]
        },
    )
    assert response.status_code == 200
    parsed = BriefResponse.model_validate(response.json())
    assert parsed.schema_version == "3.0"
    assert [m.id for m in parsed.messages] == ["msg_1", "msg_2"]
    assert "Budget is around ₹20k." in parsed.original_request


def test_extract_rejects_duplicate_message_ids() -> None:
    client = TestClient(main.app)
    response = client.post(
        "/api/extract",
        json={
            "messages": [
                {"id": "dup_1", "text": "Need a website soon."},
                {"id": "dup_1", "text": "Actually budget is ₹15k."},
            ]
        },
    )
    assert response.status_code == 422


def test_extract_rejects_both_inputs_and_blank_message_fields() -> None:
    client = TestClient(main.app)
    both = client.post(
        "/api/extract",
        json={
            "request_text": "Hello world 123",
            "messages": [{"text": "Different message here"}],
        },
    )
    assert both.status_code == 422

    blank_id = client.post(
        "/api/extract",
        json={"messages": [{"id": "   ", "text": "Valid message text here."}]},
    )
    assert blank_id.status_code == 422

    blank_text = client.post(
        "/api/extract",
        json={"messages": [{"text": "   "}, {"text": "Valid message text here."}]},
    )
    assert blank_text.status_code == 422
