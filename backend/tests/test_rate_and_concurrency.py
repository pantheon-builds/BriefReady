import asyncio
import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main
from config import Settings
from fallback import build_fallback_response
from rate_limit import DAY_SECONDS, SlidingWindowRateLimiter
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
    assert limited.json()["code"] == "RATE_LIMITED"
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
    assert resp.json()["code"] == "RATE_LIMITED"
    assert resp.headers.get("Retry-After") == "2"


def test_daily_per_ip_and_global_limits_enforce_and_reset() -> None:
    now = [1000.0]
    limiter = SlidingWindowRateLimiter(
        max_requests=10,
        window_seconds=60.0,
        max_daily_per_ip=2,
        max_global_daily=3,
        clock=lambda: now[0],
    )

    assert limiter.allow("ip-1") == (True, 0)
    assert limiter.allow("ip-1") == (True, 0)
    # Per-IP daily cap hit even after short window resets.
    now[0] += 120.0
    allowed, retry_after = limiter.allow("ip-1")
    assert allowed is False
    assert retry_after >= 1

    # Different IP still gets 1 request before hitting global daily cap (3 total).
    assert limiter.allow("ip-2") == (True, 0)
    allowed_global, retry_global = limiter.allow("ip-3")
    assert allowed_global is False
    assert retry_global >= 1

    # After 24h all counters reset.
    now[0] += DAY_SECONDS + 1.0
    assert limiter.allow("ip-1") == (True, 0)


def test_x_real_ip_takes_precedence_over_x_forwarded_for(monkeypatch) -> None:
    limiter = SlidingWindowRateLimiter(max_requests=1, window_seconds=60.0)
    monkeypatch.setattr(main, "_rate_limiter", limiter)
    monkeypatch.setattr(main, "extract_brief", _stub_extract)

    client = TestClient(main.app)
    body = {"request_text": "Build a website with a contact form."}

    first = client.post(
        "/api/extract",
        json=body,
        headers={"X-Real-IP": "203.0.113.10", "X-Forwarded-For": "198.51.100.1"},
    )
    assert first.status_code == 200

    # Same X-Real-IP with spoofed X-Forwarded-For must still be blocked.
    spoofed = client.post(
        "/api/extract",
        json=body,
        headers={"X-Real-IP": "203.0.113.10", "X-Forwarded-For": "198.51.100.2"},
    )
    assert spoofed.status_code == 429
    assert spoofed.json()["code"] == "RATE_LIMITED"

    # Distinct X-Real-IP is allowed.
    other = client.post(
        "/api/extract",
        json=body,
        headers={"X-Real-IP": "203.0.113.11", "X-Forwarded-For": "198.51.100.1"},
    )
    assert other.status_code == 200


def test_production_disables_swagger_and_openapi() -> None:
    prod_app = main.create_app(Settings(app_env="production"))
    prod_client = TestClient(prod_app)
    assert prod_client.get("/docs").status_code == 404
    assert prod_client.get("/redoc").status_code == 404
    assert prod_client.get("/openapi.json").status_code == 404
    assert prod_client.get("/health").status_code == 200

    dev_app = main.create_app(Settings(app_env="development"))
    dev_client = TestClient(dev_app)
    assert dev_client.get("/docs").status_code == 200
    assert dev_client.get("/openapi.json").status_code == 200


def test_unhandled_error_returns_500_internal_error_without_leak(monkeypatch) -> None:
    def _boom(*_args, **_kwargs):
        raise RuntimeError("sensitive internal detail sentinel")

    limiter = SlidingWindowRateLimiter(max_requests=10, window_seconds=60.0)
    monkeypatch.setattr(main, "_rate_limiter", limiter)
    monkeypatch.setattr(main, "extract_brief", _boom)

    client = TestClient(main.app, raise_server_exceptions=False)
    resp = client.post("/api/extract", json={"request_text": "Build a website with a contact form."})
    assert resp.status_code == 500
    assert resp.json()["code"] == "INTERNAL_ERROR"
    assert "sensitive internal detail sentinel" not in resp.text
