import logging
import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main


def test_health_returns_ok_and_logs_metadata_only(caplog) -> None:
    client = TestClient(main.app)
    with caplog.at_level(logging.INFO, logger="briefready.api"):
        response = client.get("/health?ping=secret-query-sentinel")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert "method=GET" in caplog.text
    assert "path=/health" in caplog.text
    assert "status=200" in caplog.text
    assert "secret-query-sentinel" not in caplog.text


def test_cors_allows_configured_origin_and_blocks_unknown() -> None:
    client = TestClient(main.app)
    allowed_origin = main.settings.cors_origin_list[0]

    allowed = client.options(
        "/api/extract",
        headers={
            "Origin": allowed_origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == allowed_origin
    assert allowed.headers.get("access-control-allow-credentials") is None

    disallowed = client.options(
        "/api/extract",
        headers={
            "Origin": "https://untrusted.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert disallowed.headers.get("access-control-allow-origin") is None
