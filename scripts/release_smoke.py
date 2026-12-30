#!/usr/bin/env python3
"""Local, no-deploy verification of hosted startup configuration and CORS.

Only health, parser, rejected extraction and CORS preflight are requested;
the synthetic key is never sent to a provider.
"""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
ORIGIN = "https://briefready.example.com"


def request(base, path, *, method="GET", origin=None, payload=None, extra=None):
    headers = dict(extra or {})
    if origin:
        headers["Origin"] = origin
    if payload is not None:
        headers["Content-Type"] = "application/json"
    req = Request(base + path, data=json.dumps(payload).encode() if payload is not None else None,
                  headers=headers, method=method)
    try:
        with urlopen(req, timeout=5) as res:
            return res.status, res.headers, res.read()
    except HTTPError as exc:
        return exc.code, exc.headers, exc.read()


def main():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = os.environ.copy()
    env.update(APP_ENV="production", CORS_ORIGINS=ORIGIN,
               GEMINI_API_KEY="synthetic-local-config-only", GOOGLE_API_KEY="",
               GEMINI_MODEL="synthetic-local-model", PORT=str(port),
               FORWARDED_ALLOW_IPS="127.0.0.1", LLM_TIMEOUT_SECONDS="12",
               LLM_RETRY_TIMEOUT_SECONDS="6", LLM_MAX_RETRIES="1",
               LLM_RETRY_BACKOFF_SECONDS="0.5", GEMINI_THINKING_BUDGET="")
    check = [sys.executable, "release_preflight.py"]
    def preflight(overrides, expected):
        res = subprocess.run(check, cwd=BACKEND, env={**env, **overrides},
                             capture_output=True, text=True, timeout=20)
        assert res.returncode == expected, res.stderr
        assert "synthetic-local-config-only" not in res.stdout + res.stderr
    preflight({}, 0)
    preflight({"GEMINI_API_KEY": ""}, 1)
    preflight({"CORS_ORIGINS": "*"}, 1)
    preflight({"APP_ENV": "development"}, 1)
    preflight({"FORWARDED_ALLOW_IPS": "*"}, 1)
    print("PASS hosted startup guard accepts valid config and rejects incomplete/unsafe config")
    base = f"http://127.0.0.1:{port}"
    proc = subprocess.Popen([sys.executable, "-m", "uvicorn", "main:app", "--host", "127.0.0.1",
                             "--port", str(port), "--workers", "1", "--no-access-log"],
                            cwd=BACKEND, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        for _ in range(80):
            if proc.poll() is not None:
                raise RuntimeError("Production-like server failed to start")
            try:
                status, _, body = request(base, "/health")
                if status == 200:
                    assert json.loads(body) == {"status": "ok"}
                    break
            except OSError:
                time.sleep(.25)
        else:
            raise RuntimeError("Production-like server health timed out")
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert request(base, path)[0] == 404, path
        print("PASS production health and disabled API docs")
        preflight_headers = {"Access-Control-Request-Method": "POST",
                             "Access-Control-Request-Headers": "content-type"}
        status, headers, _ = request(base, "/api/extract", method="OPTIONS",
                                     origin=ORIGIN, extra=preflight_headers)
        assert status == 200 and headers.get("access-control-allow-origin") == ORIGIN
        status, headers, _ = request(base, "/api/extract", method="OPTIONS",
                                     origin="https://unapproved.example.com", extra=preflight_headers)
        assert status == 400 and not headers.get("access-control-allow-origin")
        print("PASS allowed origin and rejected unrelated origin")
        status, headers, body = request(base, "/api/parse-whatsapp", method="POST",
            origin=ORIGIN, payload={"text": "29/12/26, 10:30 am - Client: Build a contact form.\n29/12/26, 10:31 am - Me: Okay.",
                                     "user_sender_name": "Me"})
        assert status == 200 and len(json.loads(body)["messages"]) == 2
        assert headers.get("access-control-allow-origin") == ORIGIN
        assert headers.get("cache-control") == "no-store"
        status, headers, _ = request(base, "/api/extract", method="POST", origin=ORIGIN,
                                     payload={"request_text": "short"})
        assert status == 422 and headers.get("cache-control") == "no-store"
        print("PASS production parser, validation, no-store headers; no AI calls")
    finally:
        proc.terminate()
        logs, _ = proc.communicate(timeout=15)
        assert "synthetic-local-config-only" not in logs
        assert "Build a contact form" not in logs
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
