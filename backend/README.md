# BriefReady Backend (Round 2 MVP)

Stateless FastAPI service for **BriefReady** (Team Pantheon, CodeUnited India 2026). No database, no auth, no saved history, and zero request-body logging.

- **Live API:** https://api-production-91acde54.up.railway.app
- **Health check:** https://api-production-91acde54.up.railway.app/health
- **Interactive docs:** https://api-production-91acde54.up.railway.app/docs

## Structure
- `main.py` — FastAPI app, CORS, metadata-only logging middleware, `422` input stripping, `GET /health`, and `POST /api/extract`
- `config.py` — Environment settings via `python-dotenv` + Pydantic
- `schemas.py` — Strict Pydantic v2 contract (`10..8,000` chars, `extra="forbid"`)
- `evidence_gate.py` — Pure-Python exact-substring verification (`quote in original_request`); downgrades unverified `Confirmed` items to `unclear` with `quote_if_available=None`
- `llm_adapter.py` — Gemini structured extraction boundary (`12s` primary timeout, max `1` retry on transient network/`429`/`5xx` with `0.5s` backoff and `6s` client cap / `>=10s` Gemini server deadline, SDK retries disabled, truncation rejected)
- `ai_ml/` — Per-request nonce framing (`nonce_guard.py`), extraction prompt (`prompt.py`), post-gate question dedup/prioritization (`question_tuning.py`), and 25-case offline safety evaluator
- `fallback.py` — Deterministic, schema-valid fallback with zero `Confirmed` claims
- `tests/` — Offline pytest suite (`test_health.py`, `test_extract_bounds.py`, `test_evidence_gate.py`, `test_llm_failure.py`)

## Local Setup
```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
uvicorn main:app --reload --workers 1 --no-access-log
```

Run tests (requires `pytest`):
```bash
python -m pytest backend/tests/ backend/ai_ml/tests/ -v
```

## Endpoints
- `GET /health` → `{"status": "ok"}`
- `POST /api/extract` → Request: `{"request_text": "..."}` (`10 <= len(strip) ` and `len <= 8000`, no silent truncation)

Response (`BriefResponse`):
- `original_request`: verbatim input string
- `confirmed`: `[{"text": str, "quote": str}]` (exact substring verified)
- `unclear`: `[{"text": str, "quote_if_available": str | None}]`
- `missing`: `[{"decision": str}]`
- `checklist`: `[{"text": str, "status": "confirmed" | "unclear" | "to_be_confirmed"}]`
- `questions`: `[{"question": str, "priority": "blocker" | "high" | "medium" | "low"}]`
- `status`: `"ok" | "partial" | "fallback"`
- `message`: `str | None`

## Environment Variables
See `.env.example`. Never commit `.env` or API keys.

| Variable | Default | Notes |
|---|---|---|
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated frontend origins (set to the Vercel URL in production) |
| `GEMINI_API_KEY` | *(empty)* | Set in host secrets; empty returns safe fallback |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Confirm exact live model ID with Shubham before deploy (`gemini-2.5-flash` deprecated Dec 1, 2026) |
| `GEMINI_TEMPERATURE` | `0.1` | Extraction temperature |
| `GEMINI_MAX_OUTPUT_TOKENS` | `4096` | Truncated output is rejected without retry |
| `GEMINI_THINKING_BUDGET` | *(blank)* | Omitted for Gemini 3/3.5+ models (they use `thinking_level`; `gemini-3.5-flash-lite` defaults to `MINIMAL`) |
| `LLM_TIMEOUT_SECONDS` | `12.0` | Primary attempt timeout (sent to SDK in ms) |
| `LLM_MAX_RETRIES` | `1` | Transient errors only (`429`, `5xx`, timeout, network) |
| `LLM_RETRY_BACKOFF_SECONDS` | `0.5` | Delay before retry (bounded `Retry-After` respected) |
| `LLM_RETRY_TIMEOUT_SECONDS` | `6.0` | Retry attempt timeout cap |

## Render / Railway Deployment
- **Root directory:** `backend`
- **Build command:** `pip install -r requirements.txt`
- **Start command:** `uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1 --no-access-log` (also in `Procfile`)
- **Health check path:** `/health`
- **Required host secrets:** `GEMINI_API_KEY`, `CORS_ORIGINS=https://briefready-wheat-nine.vercel.app,http://localhost:3000`

Keep `--workers 1 --no-access-log` enabled so the service stays single-worker and Uvicorn does not log query strings.

## Verified Versions
- Local: `Python 3.14.7`, `fastapi 0.141.1`, `uvicorn 0.53.0`, `pydantic 2.13.5`, `python-dotenv 1.2.4`, `google-genai 2.34.0`, `httpx 0.28.1`, `pytest 9.2.0`
- Railway production: `Python 3.13.18`, `fastapi 0.168.4`, `uvicorn 0.58.0`, `pydantic 2.14.4`, `python-dotenv 1.2.4`, `google-genai 2.34.0`, `httpx 0.29.0`

## Teammate Handoff Notes
- **Shubham (AI/ML):** `gemini-3.5-flash-lite` is live and verified on Railway via `response_json_schema`. Review/tune `SYSTEM_INSTRUCTION` in `ai_ml/prompt.py` as needed for evaluation cases.
- **Ekansh (Frontend):** Point Vercel `NEXT_PUBLIC_API_BASE_URL` at `https://api-production-91acde54.up.railway.app` and set `NEXT_PUBLIC_USE_MOCK_FALLBACK=false`. Railway `CORS_ORIGINS` already allows `https://briefready-wheat-nine.vercel.app`.
