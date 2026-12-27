import asyncio
import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main
from fallback import build_fallback_response
from rate_limit import SlidingWindowRateLimiter
from schemas import BriefResponse


def _stub_extract(original_request: str, _settings, **kwargs) -> BriefResponse:
    return build_fallback_response(original_request, messages=kwargs.get("messages"))


def test_sliding_window_rate_limiter_enforces_and_resets() -> None:
    now = [100.0]
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=10.0, clock=lambda: now[0])

    assert limiter.allow("client-a") == (True, 0)
    assert limiter.allow("client-a") == (True, 0)
    allowed, retry_after = limiter.allow("client-a")
    assert allowed is False
    assert retry_after >= 1

    # Different client is unaffected.
    assert limiter.allow("client-b") == (True, 0)

    # Window advances past expiry.
    now[0] = 111.0
    assert limiter.allow("client-a") == (True, 0)


def test_extract_returns_429_when_rate_limit_exceeded_without_blocking_health(monkeypatch) -> None:
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60.0)
    monkeypatch.setattr(main, "_rate_limiter", limiter)
    monkeypatch.setattr(main, "extract_brief", _stub_extract)

    client = TestClient(main.app)
    body = {"request_text": "Build a website with a contact form."}

    assert client.post("/api/extract", json=body).status_code == 200
    assert client.post("/api/extract", json=body).status_code == 200

    limited = client.post("/api/extract", json=body)
    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) >= 1

    # Health checks must never be rate-limited.
    assert client.get("/health").status_code == 200


def test_extract_returns_429_when_concurrency_cap_reached(monkeypatch) -> None:
    limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60.0)
    sem = asyncio.Semaphore(0)
    monkeypatch.setattr(main, "_rate_limiter", limiter)
    monkeypatch.setattr(main, "_concurrency_semaphore", sem)

    client = TestClient(main.app)
    resp = client.post("/api/extract", json={"request_text": "Build a website with a contact form."})
    assert resp.status_code == 429
    assert resp.headers.get("Retry-After") == "2"
