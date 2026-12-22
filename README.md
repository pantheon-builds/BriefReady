# BriefReady — Team Pantheon (CodeUnited India 2026, Round 2)

Zero-login web app that turns messy client messages (WhatsApp, Slack, DM, email) into an editable, quote-verified brief, deliverables checklist, and prioritized client questions.

**Core trust rule:** The LLM is an untrusted drafter. A pure-Python exact-substring evidence gate decides what can be labeled `Confirmed`; unverified quotes are downgraded to `Unclear`.

## Live Deployment (Round 2)
- **Frontend (Vercel):** https://briefready-wheat-nine.vercel.app
- **Backend API (Railway):** https://api-production-91acde54.up.railway.app
- **Health check:** https://api-production-91acde54.up.railway.app/health
- **API docs:** https://api-production-91acde54.up.railway.app/docs
- **Demo Video:** https://drive.google.com/file/d/1GOR35OlMxikuq4hnU8VTYS9QR_ZCYPbm/view

## Structure
- `frontend/` — Next.js 15 + React 19 + TypeScript + Tailwind UI (stateless; dark/light theme preference only in `localStorage`)
- `backend/` — FastAPI + Pydantic v2 API (`GET /health`, `POST /api/extract`), exact-substring evidence gate, bounded Gemini retry/fallback, zero-body metadata logging
- `backend/ai_ml/` — Per-request nonce prompt guard, extraction prompt, question deduplication/prioritization, and 25-case offline input/nonce safety evaluator
- `backend/tests/` — Unit tests for health/CORS, bounds, evidence gate, and LLM failure modes

## Local Setup
1. **Backend:**
   ```bash
   cd backend
   cp .env.example .env
   # Add your GEMINI_API_KEY in backend/.env (never commit .env)
   pip install -r requirements.txt
   uvicorn main:app --reload --workers 1 --no-access-log
   ```
   Defaults to `http://localhost:8000` (`GET /health`, `POST /api/extract`).

2. **Frontend:**
   ```bash
   cd frontend
   npm install
   cp .env.example .env.local
   npm run dev
   ```
   Open `http://localhost:3000`. Keep `NEXT_PUBLIC_USE_MOCK_FALLBACK=false` in production so real backend errors show Retry/fallback UI instead of mock data.

## Production Deployment
- **Backend (Railway):** Root directory `backend`, build `pip install -r requirements.txt`, start `uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1 --no-access-log`, health check `/health`. Set `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_THINKING_BUDGET=` (blank), `LLM_RETRY_TIMEOUT_SECONDS=6.0`, and `CORS_ORIGINS=https://briefready-wheat-nine.vercel.app,http://localhost:3000`.
- **Frontend (Vercel):** Root directory `frontend`. Set `NEXT_PUBLIC_API_BASE_URL=https://api-production-91acde54.up.railway.app` and `NEXT_PUBLIC_USE_MOCK_FALLBACK=false`. Never expose `GEMINI_API_KEY` in the frontend.

## Round 2 Scope
- **Built:** Stateless split-pane workflow, `10–8,000` char validation (no silent truncation), exact-substring evidence gate, nonce-framed Gemini extraction (`response_json_schema`), single transient retry (`12s` primary / `0.5s` backoff / `6s` cap), safe fallback, inline editing + copy (plain, Markdown, email, WhatsApp questions).
- **Deferred to Round 3:** Span-verified source highlighting & conflict detection, project-type readiness rubrics, client-side PII masking & channel exports, saved history.
- **Limitations:** No database/auth/history; the 25-case evaluator checks offline input/nonce safety only (not live Gemini accuracy); question list is capped at 5 deduplicated items post-gate.

## Tech & Verified Versions
- Backend: Python `3.14.7` local (`3.13.18` on Railway), FastAPI `0.141.1` (`0.168.4` on Railway), Pydantic `2.13.5` (`2.14.4` on Railway), Uvicorn `0.53.0` (`0.58.0` on Railway), `google-genai` `2.34.0`, `httpx` `0.28.1` (`0.29.0` on Railway), `pytest` `9.2.0`
- Model: `gemini-3.5-flash-lite` (via `response_json_schema`, `thinking_budget` omitted for Gemini 3.5+)
- Frontend: Next.js `^15.5.31`, React `19.0.0`, TypeScript `5.7.3`, Tailwind CSS `3.4.17`

## Team Roles
- **Ekansh Kalra** — Frontend / UI-UX & team leader
- **Shubham Gupta** — AI/ML prompt, nonce guard, question tuning & evaluation
- **Anand Kumar Behera** — Stateless FastAPI backend, schema contract, evidence gate, fallbacks, zero-body logging & deployment
- **Shivean Bhatt** — Product/research, acceptance criteria, clarification-question rules & testing coordination
