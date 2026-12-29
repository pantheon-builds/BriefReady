# BriefReady — Frontend (`frontend/`)

Stateless Next.js 15 (App Router) + TypeScript + Tailwind CSS frontend for **BriefReady** by Team Pantheon (CodeUnited India 2026 — Round 2).

## Quick Start (Local)

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

- If `NEXT_PUBLIC_API_BASE_URL` is blank in `.env.local`, the app runs in local mock mode so you can verify all UI flows immediately.
- Once the FastAPI backend is live (locally on `http://localhost:8000` or deployed on Render/Railway), set `NEXT_PUBLIC_API_BASE_URL` and restart `npm run dev`.

## Production Deployment (Vercel; after release approval)

1. Import the team repository in Vercel and set **Root Directory** to `frontend`.
2. Use Node 24.x and the repository `vercel.json` (lockfile install and hosted-config guard). Set:
   - `NEXT_PUBLIC_API_BASE_URL=https://api-production-91acde54.up.railway.app`
   - `NEXT_PUBLIC_USE_MOCK_FALLBACK=false`
3. Verify the corresponding backend version and exact CORS origin, then follow the [release runbook](../qa/RELEASE_READINESS.md). Preview and production must use their matching backend endpoints. Do not push before checking Git-triggered deployment settings. The frontend can be built locally without contacting the configured API; this does not validate a hosted backend.

## Architecture

- `app/layout.tsx` & `app/globals.css` — Fonts (`Inter`, `Instrument Serif`, `JetBrains Mono`), Editorial Paper light theme, Smoked Graphite dark theme, Pip character tokens, and motion physics.
- `types/brief.ts` — Frozen G0 API contract (`POST /api/extract`) and UI state types.
- `lib/api.ts` — `pingHealth()` cold-start warm-up + `extractBrief()` with 40s `AbortController` timeout and safe schema normalization.
- `components/` — Modular Two-Stage Converter Morph UI (`Header`, `ParticleCanvas`, `StageEntry`, `StageLoading`, `StageStudio`, `SourcePane`, `BriefPanel`, `ChecklistPanel`, `QuestionsPanel`, `CommandPalette`, `PipCompanion`).

### Round 3 optional workflows
- **WhatsApp import**: choose a UTF-8 .txt or supported .zip file, review and trim to 8,000 characters / 20 messages, then verify. The ZIP and media are never uploaded. The reviewed text is masked first if PII Shield is on, then sent to the existing parser and extractor. Enter your exact WhatsApp display name for role attribution.
- **Slack / Notion export**: review the masked preview and copy it, or download Markdown for Notion. Opens the service separately; no automatic posting, OAuth, service tokens, or new backend endpoints.
- **Encrypted history**: opt in with a passphrase (12+ characters). Up to ten masked drafts, encrypted locally using AES-GCM and PBKDF2, no cloud sync. No passphrase recovery. Delete individual entries; date/count are visible in browser storage. The original PII mapping stays in RAM and is not saved.
- **Local PII reveal**: explicit screen-only reveal, hidden on closing or hiding the tab; never changes the evidence offsets or exports.
- Art, photography and content templates are manual decision checklists, not a new scored server rubric.

Regression checks:
```sh
npm ci
node tests/round3-unit.cjs
node tests/round3-integrations.cjs
npx tsc --noEmit
npm run build
```
For fixture-based Chromium QA, install test tools in a temporary directory (not production dependencies):
```sh
npm install --prefix /tmp/br-browser @sparticuz/chromium@143.0.4 playwright-core axe-core
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8765 npm run dev -- --hostname 127.0.0.1 --port 3017
# In a separate terminal:
BROWSER_TEST_MODULES=/tmp/br-browser/node_modules node tests/round3-browser.cjs
```
The browser harness intercepts the fixture API URL; no real customer content or external workspace is posted.
