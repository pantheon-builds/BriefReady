# Round 3 integration checkpoint

Branch: feat/round3-frontend-port. Only frontend source/tests/docs modified. Base main remains 18238a4.

## Features
- Local TXT and bounded ZIP import: accepts stored/deflate UTF-8 text; checks ZIP directory, path, size and CRC; ignores media. Review and trim before sending. Masked text goes to the existing parse endpoint, then structured extraction. Refuses ambiguous multi-speaker imports when no freelancer role is identified.
- Encrypted history: explicitly opted-in, per-record AES-GCM with random nonce, PBKDF2-SHA256 (310,000 iterations) and random salt. Max ten masked drafts, no passphrase recovery/cloud sync; saved dates/entry count are not encrypted. Original PII vault is RAM-only.
- Screen-only PII reveal; hide on closing or tab visibility loss. Never rewrites evidence, offsets, or export payload.
- Slack copy and Notion Markdown download, plus links to open destinations. No automatic posting or token handling. True authenticated posting requires a backend OAuth/token contract.
- Art/photography/content manual readiness templates. Backend scoring remains authoritative, including 69% cap on unresolved conflicts; these are not new backend rubrics.

## Test results (29 Dec 2026)
- 20 prior frontend tests + 22 integration tests passed; TypeScript checks passed.
- Backend pytest: 101 passed (one Starlette deprecation warning), no backend modifications.
- Offline safety evaluator: 37/37 passed.
- 13 Chromium functional checks passed on fixture-based local app, including desktop evidence navigation, copy/export/download, AES history save and reopen, composer, 375/768px horizontal overflow, theme/winter controls, masked import, local reveal/hide, PDF rendering and zero page runtime errors.
- Sign-off PDF text confirmed actual title, verified requirement, open decisions, questions, readiness and signature field.
- Initial axe scan reported three contrast nodes and one label/name mismatch. Targeted fixes applied; check follow-up status at release.
- Individual Winter animation choreography, physical iOS Safari, and external-workspace posting are not certified by the browser harness.

## Live synthetic API smoke checks
- WhatsApp parser: two messages, correct client/freelancer roles, [EMAIL_1] intact.
- Structured extraction: partial, 2 grounded requirements, readiness 43.
- Portrait: ok, 3 grounded requirements, readiness 14.
- Photography: partial, 1 grounded requirement, readiness 0.
- Content: partial, 1 grounded requirement, readiness 29.
The last two require AI quality improvements (not a frontend crash); no real user data or external messages involved.

## Final production build and accessibility rerun
- Exact implementation build with the live Railway base URL: success, 6/6 static pages generated, type checks passed; no deployment.
- Production-build axe scans: entry, light studio, dark studio, team export and encrypted history dialogs all returned zero serious/critical violations. Automated axe scope is limited to those tested views; it is not full WCAG certification.
- Fixed low contrast on teal buttons in dark mode, source legend/tab counters, fallback action, accessible Commands/Pip names, and scrollable reply/export previews. Existing animations are retained.
- Final full functional Chromium rerun on the exact production build: 13/13 passed; imported studio axe scan returned no violations; PDF was rendered again and no browser runtime errors were reported.
- The combined two-commit patch applies cleanly on the original main and produces the same source tree.
