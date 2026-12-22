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

## Production Deployment (Vercel)

1. Import the team repository in Vercel and set **Root Directory** to `frontend`.
2. Add environment variable:
   - `NEXT_PUBLIC_API_BASE_URL=https://api-production-91acde54.up.railway.app`
   - `NEXT_PUBLIC_USE_MOCK_FALLBACK=false`
3. Deploy and verify the live URL in an **Incognito** window without sign-in.

## Architecture

- `app/layout.tsx` & `app/globals.css` — Fonts (`Inter`, `Instrument Serif`, `JetBrains Mono`), Editorial Paper light theme, Smoked Graphite dark theme, Pip character tokens, and motion physics.
- `types/brief.ts` — Frozen G0 API contract (`POST /api/extract`) and UI state types.
- `lib/api.ts` — `pingHealth()` cold-start warm-up + `extractBrief()` with 22s `AbortController` timeout and safe schema normalization.
- `components/` — Modular Two-Stage Converter Morph UI (`Header`, `ParticleCanvas`, `StageEntry`, `StageLoading`, `StageStudio`, `SourcePane`, `BriefPanel`, `ChecklistPanel`, `QuestionsPanel`, `CommandPalette`, `PipCompanion`).
