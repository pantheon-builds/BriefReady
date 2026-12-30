# BriefReady Backend (Round 3 — `schema_version: "3.0"`)

Stateless FastAPI service for **BriefReady** (Team Pantheon, CodeUnited India 2026). No database, no auth, no saved history, and zero request-body / PII logging.

- **Live API:** https://api-production-91acde54.up.railway.app
- **Health check:** https://api-production-91acde54.up.railway.app/health
- **Interactive docs:** https://api-production-91acde54.up.railway.app/docs

## Structure
- `main.py` — FastAPI app, `create_app()`, CORS, metadata-only logging middleware, `422` input stripping, ASGI-client-address sliding-window rate limiter + concurrency semaphore (`429 RATE_LIMITED` + `Retry-After`), `500 INTERNAL_ERROR`, production Swagger/OpenAPI disablement (`APP_ENV=production` / `ENVIRONMENT=production`), `GET /health`, `POST /api/parse-whatsapp`, `POST /api/parse-whatsapp-zip`, and `POST /api/extract`
- `whatsapp_parser.py` — Zero-dependency speaker-preserving WhatsApp parser (no `whatstk`/GPL): Unicode normalization, dual iOS/Android headers, system-notice reset, whole-file DMY/MDY disambiguation, role assignment (`m001`, `m002`, …), and safe `.zip` extractor (`15 MB` cap, skips `__MACOSX/`, blocks traversal)
- `config.py` — Environment settings via `python-dotenv` + Pydantic (`APP_ENV` / `ENVIRONMENT` alias, per-IP minute/daily + global daily caps)
- `schemas.py` — Strict Pydantic v2 `schema_version="3.0"` models (backward-compatible with Round 2) with additive `project_title`, `client_name`, `blocked_claims`, `gate_stats`, `superseded_by`, `speaker`, and flat Layer 0 draft metadata
- `spans.py` — Pure-Python exact source spans (`message_id`, end-exclusive Python `start`/`end`, JS UTF-16 `utf16_start`/`utf16_end`, duplicate occurrence tracking)
- `evidence_gate.py` — 7-step deterministic Layer 1 gate (`<15ms`, zero extra deps): blocks unquoted/short/unmatched/negated/ungrounded-currency/ungrounded-date claims into `blocked_claims`, downgrades freelancer-only & EN/Hinglish uncertain claims to `Unclear` with provenance, enforces anti-generic `project_title` fallback, computes dynamic `gate_stats`, and flags gray-zone claims (`needs_judge=True`)
- `conflicts.py` — Deterministic contradiction & explicit-correction detector (`budget`, `timeline`, `scope`, `deliverables`, Hinglish revision cues `ab`/`kar do`/`rakhna`, explicit `superseded_by` ID)
- `checklist_validator.py` — Links `confirmed` checklist tasks to verified `req_*` IDs; downgrades unlinked `confirmed` tasks to `to_be_confirmed`
- `rate_limit.py` — Zero-Redis in-memory `collections.deque` sliding-window limiter (`10/min`, `60/day` per IP, `500/day` global cap) for single-worker deployment
- `llm_adapter.py` — Gemini extraction boundary (`12s` primary, max `1` retry on transient network/`429`/`5xx`, `0.5s` backoff, `6s` client cap / `>=10s` server deadline, SDK retries disabled, truncation rejected) wired to Layer 1 + Layer 2 judge
- `ai_ml/` — Per-request nonce guard, 19-rule Layer 0 extraction prompt, batched Layer 2 gray-zone Gemini judge (`judge.py`), deterministic project classification/normalization/readiness rubrics (capped at `69` while blockers remain), question tuning, and 37-case offline safety and 10-case quality evaluator
- `fallback.py` — Deterministic, schema-valid fallback with zero `Confirmed` claims (`readiness.score=0`, dynamic `gate_stats`)
- `tests/` — Offline pytest suite (`158` tests across backend + `ai_ml/`, including the 50-case prompt matrix, including all 10 mandatory EN + Hinglish adversarial regression cases)

## Local Setup & Tests
```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
uvicorn main:app --reload --workers 1 --no-access-log
```

Run tests:
```bash
python -m pytest tests/ ai_ml/tests/ -v
python -m ai_ml.evaluation.evaluator
```

## Google Gemini SDK

The official `google-genai` SDK is a required backend dependency and is declared in `requirements.txt` (`>=2.0,<3.0`). From the `backend/` directory, install it with `python -m pip install -r requirements.txt`. Verify the active environment with:

```bash
python -c "from google import genai; from google.genai import errors, types; import importlib.metadata as m; print(m.version('google-genai'))"
```

See [`ROUND3_GEMINI_SETUP.md`](ROUND3_GEMINI_SETUP.md) for troubleshooting and Railway setup.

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

Key additive Round 3 response fields: `schema_version`, `project_title`, `client_name`, `messages`, `id`/`span`/`source_msg_ids`/`reason_codes` on verified items, `blocked_claims`, `gate_stats`, `linked_requirement_ids` on checklist items, `conflicts` (incl. `superseded_by`), `warnings`, `project_classification`, `normalized_budget`, `normalized_timeline`, `readiness`, and `suggestions`.

### WhatsApp Parsing Endpoints (Zero LLM Cost)
- `POST /api/parse-whatsapp` — JSON `{ "text": "...", "user_sender_name": "Anand" }` → returns `date_order`, `dropped_system_lines`, and role-tagged `messages` (`m001`, `m002`, …).
- `POST /api/parse-whatsapp-zip` — Raw `.zip` bytes (max `15 MB` extracted text; skips `__MACOSX/`, blocks traversal) with optional `?user_sender_name=` query parameter.
- `POST /api/extract` also auto-parses WhatsApp exports pasted directly into `request_text`.

## Environment Variables
See `.env.example`. Never commit `.env` or API keys.

| Variable | Default | Notes |
|---|---|---|
| `APP_ENV` / `ENVIRONMENT` | `development` | Set to `production` to disable `/docs`, `/redoc`, and `/openapi.json` |
| `CORS_ORIGINS` | `http://localhost:3000` | Production: `https://briefready-wheat-nine.vercel.app` |
| `GEMINI_API_KEY` | *(empty)* | Set in host secrets; empty returns safe fallback |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Verified live via `response_json_schema` |
| `GEMINI_TEMPERATURE` | `0.1` | Extraction temperature |
| `GEMINI_MAX_OUTPUT_TOKENS` | `4096` | Truncated output is rejected without retry |
| `GEMINI_THINKING_BUDGET` | *(blank)* | Omitted for Gemini 3/3.5+ models |
| `LLM_TIMEOUT_SECONDS` | `12.0` | Primary attempt timeout |
| `LLM_MAX_RETRIES` | `1` | Transient errors only (`429`, `5xx`, timeout, network) |
| `LLM_RETRY_BACKOFF_SECONDS` | `0.5` | Delay before retry (bounded `Retry-After` respected) |
| `LLM_RETRY_TIMEOUT_SECONDS` | `6.0` | Client-side retry cap (server deadline kept `>=10s`) |
| `RATE_LIMIT_REQUESTS` | `10` | Max calls per trusted ASGI client address per window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Short sliding-window duration |
| `RATE_LIMIT_DAILY_PER_IP` | `60` | Max calls per IP per 24h |
| `RATE_LIMIT_GLOBAL_DAILY` | `500` | Global daily cap across all IPs |
| `MAX_CONCURRENT_EXTRACTIONS` | `4` | Max simultaneous Gemini calls (`429 RATE_LIMITED` when saturated) |

## Railway Deployment & Rollback
- **Root directory:** `backend`
- **Runtime and build:** Python 3.12 (`.python-version`); `pip install -r requirements.txt` uses Railpack-compatible dependency ranges; the reviewed local snapshot is retained in `constraints-release.txt`.
- **Start command:** `python release_preflight.py && exec uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1 --no-access-log` (`Procfile`). Use the guarded command in Railway if a dashboard override exists.
- **Health check path:** `/health`
- **Rollback steps:**
  1. In Railway dashboard → `briefready-backend` → `api` → **Deployments**, click the previous healthy Round 2 deployment (`d7df1d1` / `212bf11`) and select **Redeploy**.
  2. Verify `GET /health` returns `{"status":"ok"}` and one `POST /api/extract` smoke check returns `200`.

Hosted startup checks configuration and key presence only; a healthy service is not proof of successful Gemini extraction. See [release runbook](../qa/RELEASE_READINESS.md).

## Known Limitations
- Conflict detection uses conservative deterministic rules for common INR budgets, durations, dates, page/screen counts, and core deliverables.
- Readiness scores are heuristic indicators derived from validated fields and capped at `69` while blockers remain.
- The `ai_ml.evaluation.evaluator` measures 37 offline input/nonce safety checks and 10 deterministic quality checks, not live Gemini accuracy.
- Rate limiting is in-memory and scoped to `--workers 1`.


### Proxy trust and request bounds

The application does not trust caller-supplied X-Real-IP or X-Forwarded-For
headers. Configure Uvicorn forwarded-header trust only for verified ingress
proxy addresses/CIDRs, and verify distinct clients resolve correctly before
deployment; otherwise clients behind a shared proxy may share a quota.
Never set wildcard trust on a directly reachable listener.

Raw POST bodies are bounded before JSON/ZIP parsing (160 KiB extraction,
3 MiB parser JSON, 15 MiB ZIP). The existing decoded text and message
limits remain unchanged. Sensitive API responses use no-store and nosniff.
