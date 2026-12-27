# BriefReady Backend (Round 3 — `schema_version: "3.0"`)

Stateless FastAPI service for **BriefReady** (Team Pantheon, CodeUnited India 2026). No database, no auth, no saved history, and zero request-body / PII logging.

- **Live API:** https://api-production-91acde54.up.railway.app
- **Health check:** https://api-production-91acde54.up.railway.app/health
- **Interactive docs:** https://api-production-91acde54.up.railway.app/docs

## Structure
- `main.py` — FastAPI app, CORS, metadata-only logging middleware, `422` input stripping, per-client rate limit + concurrency semaphore (`429` + `Retry-After`), `GET /health`, and `POST /api/extract`
- `config.py` — Environment settings via `python-dotenv` + Pydantic
- `schemas.py` — Strict Pydantic v2 `schema_version="3.0"` models (backward-compatible with Round 2)
- `spans.py` — Pure-Python exact source spans (`message_id`, end-exclusive Python `start`/`end`, JS UTF-16 `utf16_start`/`utf16_end`, duplicate occurrence tracking)
- `evidence_gate.py` — Verifies verbatim quotes, attaches `SourceSpan`s, downgrades unmatched/tentative/approximate/excluded/ambiguous-date claims to `Unclear` while keeping source provenance
- `conflicts.py` — Deterministic contradiction & explicit-correction detector (`budget`, `timeline`, `scope`, `deliverables`)
- `checklist_validator.py` — Links `confirmed` checklist tasks to verified `req_*` IDs; downgrades unlinked `confirmed` tasks to `to_be_confirmed`
- `rate_limit.py` — In-memory sliding-window rate limiter for single-worker deployment
- `llm_adapter.py` — Gemini extraction boundary (`12s` primary, max `1` retry on transient network/`429`/`5xx`, `0.5s` backoff, `6s` client cap / `>=10s` server deadline, SDK retries disabled, truncation rejected)
- `ai_ml/` — Per-request nonce guard, 17-rule extraction prompt, deterministic project classification/normalization/readiness rubrics (capped at `69` while blockers remain), question tuning, and 37-case offline safety evaluator
- `fallback.py` — Deterministic, schema-valid fallback with zero `Confirmed` claims (`readiness.score=0`)
- `tests/` — Offline pytest suite (`69` tests across backend + `ai_ml/`)

## Local Setup & Tests
```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
uvicorn main:app --reload --workers 1 --no-access-log
```

Run tests:
```bash
python -m pytest backend/tests/ backend/ai_ml/tests/ -v
python -m ai_ml.evaluation.evaluator
```

## API Examples

### Single-message (Round 2 backward-compatible)
```json
POST /api/extract
{
  "request_text": "Build a website with a contact form. Budget is ₹20k."
}
```

### Multi-message (Round 3)
```json
POST /api/extract
{
  "messages": [
    { "sender": "client", "text": "Build a website for [EMAIL_1] with contact form." },
    { "sender": "client", "text": "Budget is ₹20k. Actually make it ₹25k instead." }
  ],
  "rubric_override": "web"
}
```

Key additive Round 3 response fields: `schema_version`, `messages`, `id`/`span` on verified items, `linked_requirement_ids` on checklist items, `conflicts`, `warnings`, `project_classification`, `normalized_budget`, `normalized_timeline`, `readiness`, and `suggestions`.

## Environment Variables
See `.env.example`. Never commit `.env` or API keys.

| Variable | Default | Notes |
|---|---|---|
| `CORS_ORIGINS` | `http://localhost:3000` | Production: `https://briefready-wheat-nine.vercel.app,http://localhost:3000` |
| `GEMINI_API_KEY` | *(empty)* | Set in host secrets; empty returns safe fallback |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Verified live via `response_json_schema` |
| `GEMINI_TEMPERATURE` | `0.1` | Extraction temperature |
| `GEMINI_MAX_OUTPUT_TOKENS` | `4096` | Truncated output is rejected without retry |
| `GEMINI_THINKING_BUDGET` | *(blank)* | Omitted for Gemini 3/3.5+ models |
| `LLM_TIMEOUT_SECONDS` | `12.0` | Primary attempt timeout |
| `LLM_MAX_RETRIES` | `1` | Transient errors only (`429`, `5xx`, timeout, network) |
| `LLM_RETRY_BACKOFF_SECONDS` | `0.5` | Delay before retry (bounded `Retry-After` respected) |
| `LLM_RETRY_TIMEOUT_SECONDS` | `6.0` | Client-side retry cap (server deadline kept `>=10s`) |
| `RATE_LIMIT_REQUESTS` | `20` | Max `/api/extract` calls per client per window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Sliding-window duration |
| `MAX_CONCURRENT_EXTRACTIONS` | `4` | Max simultaneous Gemini calls (`429` when saturated) |

## Railway Deployment & Rollback
- **Root directory:** `backend`
- **Build command:** `pip install -r requirements.txt`
- **Start command:** `uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1 --no-access-log` (`Procfile`)
- **Health check path:** `/health`
- **Rollback steps:**
  1. In Railway dashboard → `briefready-backend` → `api` → **Deployments**, click the previous healthy Round 2 deployment (`d7df1d1` / `212bf11`) and select **Redeploy**.
  2. Verify `GET /health` returns `{"status":"ok"}` and one `POST /api/extract` smoke check returns `200`.

## Known Limitations
- Conflict detection uses conservative deterministic rules for common INR budgets, durations, dates, page/screen counts, and core deliverables.
- Readiness scores are heuristic indicators derived from validated fields and capped at `69` while blockers remain.
- The 37-case `ai_ml.evaluation.evaluator` measures offline input/nonce safety checks only, not live Gemini accuracy.
- Rate limiting is in-memory and scoped to `--workers 1`.
