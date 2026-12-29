# Round 3 — Performance optimization audit

Baseline: b6bdd3b (security audit). Candidate isolated on
qa/round3-performance, no production requests or deployment.

## Findings and fixes

| Finding | Change |
|---|---|
| Winter animation frame callback continually cleared 2D canvases and WebGL even when disabled or entry was hidden | Explicit suspend/resume lifecycle on stage, winter setting, visibility and motion changes. Clear once on suspension; skip inactive resize work. |
| Three.js and the winter engine were loaded and WebGL initialized even on saved-off and reduced-motion starts | Import the engine only when active, enabled, visible and motion permitted; guard asynchronous import completion against stale state/unmount. |
| Luma background captured reduced-motion setting once instead of observing live changes | Subscribe to motion-query changes and cancel/restore its frame loop. |
| Saved winter preference could be restored after an eager chunk request | Gate the import and persistence effect on preference restoration. |
| Light-mode active PII chip measured 4.49:1 contrast in a fresh axe scan | Slightly darken active/hover light-mode chip text only. |

No scene materials, assets, draw algorithms, activity timelines, particle counts,
shadow resolution, export or extraction semantics were changed. Winter code
remains part of the build and loads on demand.

## Build measurement

Same production build configuration and dependencies, loopback API.

| Metric | Baseline | Candidate |
|---|---:|---:|
| Next / first-load JS | 318 kB | 144 kB |
| Unique initial page/layout JS (raw manifest files) | 1,178,061 bytes | 500,053 bytes |
| Same files gzip-compressed individually | 317,921 bytes | 144,320 bytes |

Manifest gzip reduction: approximately 54.6%. These are initial JS assets,
not a claim that the full winter-enabled session downloads 54.6% less;
the deferred chunks are still fetched when winter is active.

## Runtime measurement

The performance test instruments canvas clear calls in production Chromium
for a one-second interval after a 500 ms settle; expected-active checks allow up to 20 seconds for actual frame progress on slow software rendering. It uses a loopback fixture
for extraction and rejects off-machine requests. The --measure flag records
a pre-fix baseline without applying candidate-specific assertions. Counts
are workload indicators, not hardware FPS or power usage.

Baseline counts: snow/frost respectively 2/2 when toggled off, 10/10 in studio,
8/8 on saved-off startup, and one WebGL context creation on saved-off and
reduced-motion starts. Luma continued with 2 clears under live reduced motion.

Final production build results (same application source at 1b060b8):

| State / count | Baseline | Final |
|---|---:|---:|
| Snow/frost clears, winter toggled off | 2 / 2 | 1 / 1 (transition) |
| Snow/frost clears in studio | 10 / 10 | 0 / 0 |
| Snow/frost clears, saved-off startup | 8 / 8 | 0 / 0 |
| WebGL context attempts, saved-off startup | 1 | 0 |
| WebGL context attempts, reduced-motion startup | 1 | 0 |
| Luma clears under live reduced motion | 2 | 0 |

Both deferred winter chunks were absent from the network requests on saved-off
and reduced-motion starts (zero requests for either). Active entry,
toggle resume, motion resume and return to entry all produced actual frames.
The performance check reported no page errors or external requests. Renderer
resources remain cached after a previously active session for fast resumption;
this is a frame-work reduction, not a claim that all GPU memory is released.

## Regression evidence

The final full gate had 12 of 13 stages pass. Winter UI alone initially
failed a fixed 250 ms Pip clock sample after a viewport resize, despite the
correct animation names and winter gear. The test-only timing adjustment
in 386dcfa waits up to 15 seconds for both actual CSS animation clocks to
advance. On the exact same final production build, the entire winter UI
suite then passed 9/9. No application code changed between these runs.
All 13 stages therefore have passing evidence across the full run plus
focused retest; this is not a claim of a single uninterrupted 13/13 run.
Keep the original failing summary and separate passing retest log.

Coverage: 171 backend tests, 47 offline evaluator checks, 43 frontend
unit/integration checks, 50 controlled contract cases, TypeScript and
production build, 15 browser checks, 4 loopback checks, 5 axe views
(no critical/serious issues), 9 winter UI checks on retest, 16 activity
timelines plus deck and cleanup, and performance lifecycle.

The full gate runs the performance regression after the original winter suite.
The build's 2D/3D appearance is protected by its existing winter UI checks
and 16-activity timeline checks.

## Backend review

The request path already runs blocking extraction and parsing outside the
event loop, uses bounded concurrency/rate limits and bounded retries. No
unverified tuning of timeout, concurrency, evidence gating or model configuration
was applied. Actual Gemini latency and quality require the separate live
benchmark with an authorized key. No production latency or physical GPU
benchmark is claimed.
