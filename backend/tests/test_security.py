import asyncio
from fastapi.testclient import TestClient
import main
from rate_limit import SlidingWindowRateLimiter
from security import RequestBodyLimitMiddleware, _LIMITS


def test_rejects_oversized_body_before_json_parse(monkeypatch):
    monkeypatch.setattr(main, "_rate_limiter", SlidingWindowRateLimiter(20, 60))
    with TestClient(main.app) as client:
        response = client.post("/api/extract", content=b"x" * (_LIMITS["/api/extract"] + 1),
                               headers={"Content-Type": "application/json"})
        assert response.status_code == 413
        assert response.json()["code"] == "PAYLOAD_TOO_LARGE"
        assert response.headers["Cache-Control"] == "no-store"


def test_streamed_body_rejected_without_content_length():
    async def scenario():
        entered = False
        async def app(*_):
            nonlocal entered
            entered = True
        async def receive():
            return {"type": "http.request", "body": b"x" * 100000, "more_body": True}
        sent = []
        async def send(message):
            sent.append(message)
        await RequestBodyLimitMiddleware(app)(
            {"type": "http", "method": "POST", "path": "/api/extract", "headers": []},
            receive, send)
        assert not entered
        assert sent[0]["status"] == 413
    asyncio.run(scenario())


def test_sensitive_responses_not_cacheable(monkeypatch):
    monkeypatch.setattr(main, "_rate_limiter", SlidingWindowRateLimiter(20, 60))
    with TestClient(main.app) as client:
        for payload in [{"request_text": "hi"}, {"request_text": "Build a portfolio website."}]:
            response = client.post("/api/extract", json=payload)
            assert response.headers["Cache-Control"] == "no-store"
            assert response.headers["X-Content-Type-Options"] == "nosniff"


def test_malformed_zip_returns_controlled_client_error(monkeypatch):
    import io
    import zipfile
    monkeypatch.setattr(main, "_rate_limiter", SlidingWindowRateLimiter(20, 60))
    buf = io.BytesIO()
    raw = b"[20/12/2026, 9:41 AM] Client: Build a website."
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_STORED) as z:
        z.writestr("chat.txt", raw)
    corrupted = buf.getvalue().replace(raw, b"X" + raw[1:], 1)
    with TestClient(main.app) as client:
        resp = client.post("/api/parse-whatsapp-zip", content=corrupted)
        assert resp.status_code == 400
        assert resp.json()["code"] == "INVALID_ZIP"
        assert resp.headers["Cache-Control"] == "no-store"


def test_zip_path_and_entry_count_guards():
    import io
    import zipfile
    import pytest
    from whatsapp_parser import extract_chat_text_from_zip
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("C:/unsafe.txt", "not a chat")
    with pytest.raises(ValueError, match="No valid"):
        extract_chat_text_from_zip(b.getvalue())
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        for i in range(1001):
            z.writestr(f"{i}.txt", "text")
    with pytest.raises(ValueError, match="too many"):
        extract_chat_text_from_zip(b.getvalue())


def test_oversized_zip_body_rejected_from_headers(monkeypatch):
    monkeypatch.setattr(main, "_rate_limiter", SlidingWindowRateLimiter(20, 60))
    with TestClient(main.app) as client:
        resp = client.post("/api/parse-whatsapp-zip", content=b"tiny",
                           headers={"Content-Length": str(_LIMITS["/api/parse-whatsapp-zip"] + 1)})
        assert resp.status_code == 413
