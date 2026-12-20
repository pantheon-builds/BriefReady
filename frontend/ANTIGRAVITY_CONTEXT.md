# BriefReady Frontend — Antigravity IDE Context & Guardrails

Read this file before making any edits to `frontend/`. This locks the approved Round 2 visual identity, API contract, and scope boundaries for **Team Pantheon (CodeUnited India 2026)**.

## 1. Locked Visual Identity (Do Not Replace)
- **Layout:** Two-Stage Converter Morph (`StageEntry` -> `StageLoading` -> `StageStudio`). Zero SaaS sidebar, zero login wall, zero AI pill badge above the headline.
- **Light Mode (Editorial Paper):** `#FAFAF8` canvas, `#FFFFFF` sheet, `#121210` ink, `#0F766E` Confirmed, `#B45309` Unclear, `#BE123C` Missing.
- **Dark Mode (Smoked Graphite — ZERO blue/purple):** `#1F1F23 -> #161619 -> #111114` gradient, opaque `#1D1D21` / `#17171B` Stage 1 sheet so the orbiting border beam never bleeds inside.
- **Pip Companion (`components/PipCompanion.tsx`):** Boxless floating SVG character in bottom-right corner using dedicated `--pet-*` tokens (never invert in dark mode), reliable `×` tuck button, `!` -> pulsing red dot error morph, and sad frown + shake on error.
- **Loader (`components/StageLoading.tsx` + `components/ParticleCanvas.tsx`):** Promise-driven (runs until `POST /api/extract` resolves or hits 12s timeout). Particles lock onto `#loader-ring-wrap.getBoundingClientRect()` and burst radially when data arrives.

## 2. Frozen G0 API Contract (`POST /api/extract`)
Request:
```json
{ "request_text": "string (10..5000 chars)" }
```
Response:
```json
{
  "status": "ok | fallback",
  "original_request": "string",
  "confirmed": [{ "text": "string", "quote": "string" }],
  "unclear": [{ "text": "string", "quote_if_available": "string | null" }],
  "missing": [{ "decision": "string" }],
  "checklist": [{ "text": "string", "status": "pending | done" }],
  "questions": [{ "question": "string", "priority": "High | Medium" }]
}
```
Also call `GET /health` silently on page mount to wake sleeping Render/Railway instances.

## 3. Strict Round 2 Scope Rules
- **Stateless:** No database, no authentication, no localStorage persistence of client messages (only UI theme preference is saved).
- **3 Buckets Only:** `Confirmed`, `Unclear`, `Missing`. Do NOT add `Conflicts`, `Readiness Score`, `Rubrics`, or `PII Shield` in Round 2 (those are explicitly reserved for Round 3).
- **Full-Result Editing & Live Copy:** Every bucket item, checklist item, question, and title must remain editable, and Copy must always export live edited state.
- **Accessibility:** Keep solid underline on Confirmed quotes and dashed underline on Unclear quotes; keep >= 13px mobile readability floor.
