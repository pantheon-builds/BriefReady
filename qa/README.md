# Round 3 automated regression gate

This is a **local/offline** QA pipeline. It never deploys the site, calls the
production API or requests a real Gemini response. It deliberately clears the
Gemini key in child processes and sets the frontend API URL to loopback.

## Quick start (Linux / WSL 2)

Use Python 3.12 and Node 24 (the locally tested versions). Activate a Python
virtual environment from the repository root:

```bash
python -m venv .venv
source .venv/bin/activate
python scripts/regression.py --install
```

After the first install, run the whole gate with:

```bash
python scripts/regression.py
```

A fast test-only run is available via `--quick` (no production build or browser
tests; not sufficient for release sign-off). The browser dependency lockfile
is deliberately separate from the app. The bundled headless Chromium package
targets Linux, so use WSL 2 on Windows; native Windows/macOS browser runs are
not certified here. The first dependency installation needs network access;
subsequent test execution does not.

## Coverage and artifacts

The runner executes:
1. Backend pytest including the controlled 50-case matrix.
2. Offline evaluator (fails the gate if any check fails).
3. Frontend unit/integration scripts, hosted frontend configuration checks, production-mode loopback release smoke and TypeScript.
4. Cross-layer verification/export contract against the fresh matrix JSONL.
5. Local production build, with no production credentials or endpoint.
6. Fixture browser checks, loopback FastAPI browser tests, fresh axe scans.
7. Winter animation checks: real entry-page snow/frost, toggle, mobile, Pip,
   reduced motion, and a test-only instrumented full timeline of each of the
   16 original Three.js activities. All simulation steps are executed at
   20 simulated frames/sec; GPU draw calls are sampled and expensive shadow maps are disabled in the isolated harness for speed (the production UI uses the original renderer). This checks
   changing transforms, finite geometry transforms, scene objects, rendered
   triangles and nontransparent WebGL pixels, not visual artistry or hardware FPS.
8. Performance lifecycle: a production Chromium run counts canvas work during
   active entry, winter-off, studio, reduced-motion and return-to-entry states,
   and checks that saved-off/reduced-motion starts create no WebGL context.
   The extractor response is a local synthetic fixture; no AI provider is used.

Logs, the synthetic matrix, generated PDF, and machine-readable summary are
written to a new ignored `.qa-results/<UTC timestamp>/` folder per run.
A nonzero exit code means the gate failed. The separate local test server binds
only to 127.0.0.1:8765; Next binds only to 127.0.0.1:3017. Stop any existing
**your own** servers occupying these ports before running; the runner does not
terminate unrelated processes and shuts down the servers it creates.

The optional `BROWSER_TEST_MODULES` environment variable can point at an
already installed equivalent browser dependency directory. Normal execution
uses `qa/browser/node_modules`.

## GitHub Actions

`.github/workflows/regression.yml` runs the same install + full gate on pushes,
PRs and manual dispatch, with read-only repository permissions and no
deployment step or secrets. It uploads QA artifacts even when checks fail.
It only becomes active on GitHub when the team pushes the workflow; local
validation is not a claim that GitHub-hosted CI has already run.

## What this does not prove

- Real Gemini model quality or latency; Shubham's separate live benchmark is
  required.
- Physical-device/Safari behavior, GPU performance, or subjective visual
  quality of every animation frame.
- Successful authenticated Slack/Notion publishing.
- No deployment is performed by this pipeline.

## Live Gemini benchmark (manual opt-in; no deployment)

Use an authorized **local** Gemini key, not the production endpoint. With the
QA Python environment activated, configure `backend/.env` (ignored by Git)
with `GEMINI_API_KEY` and the exact `GEMINI_MODEL` enabled for that key. Do not
commit or share the secret. Alternatively use the terminal-only
`--prompt-key` option, which does not echo or persist the key.

From the repository root:

```bash
python scripts/live_gemini_qa.py --list
python scripts/live_gemini_qa.py --run-live --case 01
python scripts/live_gemini_qa.py --run-live
```

For an interactive key prompt, append `--prompt-key` to the selected run. The
full run verifies the model on its first case and stops if that request falls
back; it also stops after three consecutive service failures. It exercises the
actual local FastAPI extraction route with the real Gemini SDK and optional
Layer 2 judge. It sends only 50 synthetic valid prompts (three invalid offline
test cases are replaced by additional live cases). It may use more than 50
provider requests due to retries and Layer 2 review; check available quota and
billing before running.

Results are in `.qa-results/live-*/results.jsonl` and `summary.json`; records
contain the input, actual response, duration and automated findings. A screen
pass is not a human-rated correctness claim. Review every response for omitted
requirements, unsupported claims, role attribution, corrected values and
question quality. A finding can also be an overly strict wording heuristic.
Use `--case NN` (repeatable) to retest failures after a fix, then rerun all 50
and the full offline regression gate. Never pass this benchmark on fallback
responses or report unattempted cases as passed.
