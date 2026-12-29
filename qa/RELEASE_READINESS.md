# BriefReady Round 3 — release readiness and deployment runbook

**Do not deploy or push from this audit.** The candidate is local. The current
live Round 2 URLs must not be replaced until coordinated release approval.
The audited GitHub repo is pantheon-builds/BriefReady, default main, public.
Latest remote commit observed: 3c2436192d74b5c2963a4ed1c095d8252c1cb7b0
(backend/AI merge; already included through local integration df86782).
GitHub compare confirmed main is identical to that commit. Its combined
status reports Vercel success and Railway briefready-backend/api success;
no GitHub Actions push workflow runs were returned for that SHA. These
provider status checks are not evidence that the active public domains are
on a particular revision or that actual Gemini requests succeeded.
The remote branch listing contains main and feat/round3-backend; it does not
contain the local feat/round3-frontend-port integration branch. No remote
settings or active deployed revision are inferred from these checks.

## Local verification evidence (29 December 2026)

Candidate application/configuration commit dc255e8. Full regression: **15/15
stages passed in one uninterrupted run**. It included 187 backend tests,
47 deterministic evaluator checks, 43 frontend unit/integration checks,
50 controlled cross-contract cases, hosted configuration tests,
production-mode loopback smoke, TypeScript, production build, 15 browser
checks, 4 real loopback browser checks, 5 accessibility views, 9 winter UI
checks, all 16 3D activities (plus deck and cleanup) and animation lifecycle.
No serious/critical axe issues, runtime errors or off-machine requests in
the lifecycle test. A separate exact Vercel build command passed with the
documented HTTPS backend URL embedded and no loopback QA URL. Initial JS
remained 144 kB. npm lockfile dry-run (offline scratch directory) and pip
dependency dry-run (installed tested environment) passed; neither is a
claim of a fresh hosted install. No valid provider key was used.

The GitHub provider checks are successful on the remote backend merge, but
the actual Vercel/Railway dashboard settings and public endpoint responses
were not directly verified (the public URLs were inaccessible to web
retrieval). No live extraction, push or deployment was executed.

## Release decisions

| Component | Status | Required before release |
|---|---|---|
| Frontend | Local build candidate | Host settings, protected preview against matching R3 backend, final smoke |
| Backend/API | Local production startup, offline contract candidate | Valid key/model, live 50-case QA, Railway config and proxy identity |
| AI/ML | Offline evaluator, code integrated | Shubham's genuine 50-prompt outputs + review + reruns |
| Winter and integrations | Previously verified; full regression repeated | Smoke on actual hosted build including mobile and reduced motion |
| Production release | Hold | Explicit release approval, all gates and rollback plan |

The guard checks presence of a key; it does not authenticate it or verify
model availability. Health alone is not an extraction-quality signal.

## Fixes applied during audit

- Vercel build checks absolute public HTTPS API origin, explicitly disabled
  automatic mock fallback, and absence of secret-like NEXT_PUBLIC variables.
  No change to the local developer build or manually chosen safe fallback.
- Explicit Next.js install/build steps use the npm lockfile; Node 24.x matches
  the tested runtime. API origin is embedded at build time: changing it requires
  a new frontend build.
- Railway Python 3.12 and runtime dependency constraints match the tested
  environment. Keep one worker/replica while rate limiting is process-local.
- Hosted Procfile validates production mode, exact HTTPS CORS origins, presence
  of key and explicit model, valid PORT, no wildcard proxy trust and bounded
  model retry budget before starting Uvicorn. Existing local direct Uvicorn
  startup and missing-key safe fallback remain intact.
- Blank key in example instead of a fake nonempty value. Old production
  localhost CORS documentation removed; local .env.example remains local.
- New offline preflight tests and production-configured loopback smoke are
  included in regression. No real provider request is made.

## 0. Freeze deployment until approved — Shivean / Ekansh / Anand

- Record actual current Vercel + Railway project/environment, deployed
  commit IDs, previous good deployment IDs/URLs, and nonsecret settings.
  Do not paste any API key into chat, tickets, frontend or Git.
- Verify which Git branch each service tracks. Vercel can deploy on pushes,
  even to preview branches; Railway can auto-deploy connected branches.
  Disable/pause Git autodeploy or use an isolated protected staging setup
  before pushing the integration branch. Do not change hosting settings during
  this local audit. Re-enable only following explicit release approval.
- Protect preview URLs from public access while testing; use separate
  preview/staging environment variables. Do not replace production today.
- Confirm exact branch/revision after review. Update local branch with live
  QA fixes first, run full regression, and require CI + manual release approval.
- Repo visibility is currently public. Do not change it without agreement.

## 1. Railway — Anand

Use existing project only after checking its actual settings. Prefer a
separate staging service/environment linked to the candidate and its own
authorized Gemini key/quota. Do not use deprecated railway.json/railway.toml
configuration. The dashboard and Procfile can specify the following:

| Setting | Value |
|---|---|
| Service root | backend |
| Builder | Railpack |
| Runtime | Python 3.12 (file .python-version; remove conflicting override or set RAILPACK_PYTHON_VERSION=3.12) |
| Install/build | python -m pip install -r requirements.txt (Railpack may install automatically) |
| Start | python release_preflight.py && exec uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1 --no-access-log |
| HTTP healthcheck | /health |
| Replicas | 1 |
| PORT | Railway-supplied; do not hardcode |
| Public API | HTTPS domain assigned to this service |
| Wait for CI | Enable after reviewing GitHub workflow; not a substitute for manual release approval |

Backend-only variables (no secrets in this file):

    APP_ENV=production
    LOG_LEVEL=INFO
    CORS_ORIGINS=https://<exact-approved-frontend-origin>
    GEMINI_API_KEY=<authorized key, set securely in Railway>
    GEMINI_MODEL=<exact model confirmed by Shubham's live benchmark>
    GEMINI_TEMPERATURE=0.1
    GEMINI_MAX_OUTPUT_TOKENS=4096
    GEMINI_THINKING_BUDGET=
    LLM_TIMEOUT_SECONDS=12.0
    LLM_MAX_RETRIES=1
    LLM_RETRY_BACKOFF_SECONDS=0.5
    LLM_RETRY_TIMEOUT_SECONDS=6.0
    RATE_LIMIT_REQUESTS=10
    RATE_LIMIT_WINDOW_SECONDS=60
    RATE_LIMIT_DAILY_PER_IP=60
    RATE_LIMIT_GLOBAL_DAILY=500
    MAX_CONCURRENT_EXTRACTIONS=4

Production CORS example: https://briefready-wheat-nine.vercel.app (only after
confirming the actual URL). For protected previews use the exact preview origin
in the staging backend allowlist, not *.vercel.app or a wildcard. Do not
allow localhost in hosted production configuration. No slash after origin.

**Ingress trust is still a hosted verification gate.** Confirm Railway's
actual ingress topology and which forwarded client-IP headers are trustworthy.
Only configure FORWARDED_ALLOW_IPS with verified proxy addresses or CIDRs;
do not guess or use '*'. Test two controlled clients, rate limits, and spoofed
forwarded headers in staging. The app trusts the ASGI address, not arbitrary
client headers; if the host doesn't yield distinct real clients safely,
keep the release blocked and resolve with Anand. Do not loosen the guard.

## 2. Vercel — Ekansh

| Setting | Value |
|---|---|
| Root directory | frontend |
| Framework | Next.js |
| Node | 24.x (package.json engines) |
| Install | npm ci --include=dev |
| Build | npm run release:check && npm run build |
| Output directory | Next.js default |
| Preview variables | Matching R3 staging API origin |
| Production variables | Matching R3 production API origin |

    NEXT_PUBLIC_API_BASE_URL=https://<matching-railway-service-domain>
    NEXT_PUBLIC_USE_MOCK_FALLBACK=false

The existing documented production API is
https://api-production-91acde54.up.railway.app; this is NOT confirmation
that its current deployment serves R3. Do not connect the new UI to an R2
backend and call it R3. Never add any GEMINI or service keys to NEXT_PUBLIC.
No extra database/auth/export integration credentials are required for the
existing copy/download exports and opt-in local encrypted history.

## 3. Shubham — AI/ML acceptance gate

- Verify authorized key and model using the latest integrated branch/ZIP.
- Run scripts/live_gemini_qa.py per qa/README.md: first case then all 50.
- Review actual outputs for unsupported confirmations, correction handling,
  omissions, wrong source spans and fallback/quota failures. Save sanitized
  logs, fix genuine failures, rerun all 50 and offline regression.
- Ensure production key/model has equivalent access; do not share keys.

## 4. After approval only — staging, final rollout, rollback

1. Deploy backend to isolated staging first. Verify health, docs disabled,
   CORS exact match, and R3 schema/fields, then real AI extraction with synthetic
   prompts. HTTPS and secret-free logs must pass. Verify proxy/quotas.
2. Deploy matching protected frontend preview. Record both exact revisions.
   Check initial load, dark/light, winter toggle, saved-off/reduced motion,
   mobile, real verified extraction, conflict correction and source highlight,
   PII shielding, WhatsApp import, questions/checklist, local encrypted
   history, exports, service retry/fallback. No actual private chats.
3. Confirm all release gates, capture team approval, document previous
   working production deployment IDs. Ensure a single fresh CI gate is green.
4. Coordinate production backend then matching frontend quickly (or promote
   reviewed preview to matching prod config). R2 and R3 can differ; avoid
   prolonged mismatched versions. Rebuild with production API URL if changed.
5. Verify public URL in private browser session, production health, actual
   R3 extraction, no fallback on synthetic success case, no console/CORS
   errors and no secret/PII exposure in logs. Confirm mobile/winter checks.
6. If critical failure occurs, stop release and revert **both** services to
   the previously recorded working paired revisions/configuration. Recheck
   R2 smoke, health and URL. Avoid rolling back just one if contracts differ.

No deployment occurred during the audit. Actual dashboard configuration,
clean hosted install, platform ingress behavior, hosted CI and live Gemini
remain unverified until the team executes the approved staging plan.

Hosting references (checked 2026-12-29):
- https://vercel.com/docs/builds/configure-a-build
- https://vercel.com/docs/functions/runtimes/node-js/node-js-versions
- https://vercel.com/docs/project-configuration/project-settings
- https://railpack.com/languages/python
- https://docs.railway.com/deployments/healthchecks
- https://docs.railway.com/deployments/github-autodeploys
- https://docs.railway.com/networking/public-networking/specs-and-limits
- https://docs.railway.com/config-as-code
