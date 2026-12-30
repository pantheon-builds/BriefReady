# Round 3 local security and privacy audit

Scope: the integrated local branch after `ff12740`. No production requests,
GitHub push, deployments, real Gemini requests, or real client data. This is
a targeted application audit plus public dependency advisory scans, not a full
penetration test or certification.

## Findings and changes

| ID | Finding | Resolution / evidence |
|---|---|---|
| SEC-01 | Request headers were trusted directly for rate-limit identity. | Use the ASGI server's client address (proxy trust belongs in server configuration). Regression changes forwarded headers from the same peer and verifies rejection; a separate peer remains allowed. |
| SEC-02 | Raw body cap for ZIP applied after full buffering; JSON was parsed before size checks. | Bound actual bytes before parsing: extraction 160 KiB, parser JSON 3 MiB, ZIP 15 MiB. Test declared oversize and streamed excess without length. Existing decoded character and message limits remain. |
| SEC-03 | Rejected identities could allocate table entries after daily global quota was exhausted. | Check global quota before allocating new buckets; only persist accepted-client buckets. Regression exercises 2,000 rejected identities. |
| SEC-04 | Damaged ZIP entry CRC/decompression and encrypted files could escape controlled error handling; no member-count guard. | Reject encrypted, corrupt, unsupported and over-1,000-member archives gracefully. Ignore unsafe drive-prefixed members. Offload ZIP/parser work from event loop. |
| SEC-05 | UPI IDs immediately followed by a sentence-ending period could escape the PII shield. | Correct ending boundary without breaking existing email/domain masking. New unit regression uses punctuation and repeated IDs. |
| SEC-06 | API responses carrying potentially sensitive briefs lacked explicit cache prevention. | Add no-store and nosniff on known API routes, including errors. Restrict logged paths to known routes. Frontend adds nosniff and no-referrer. |
| SEC-07 | Editable requirement fields permitted rich HTML paste. | Set contentEditable to plaintext-only; verify browser configuration. Existing inline-edit commit and copy/export logic retained. |
| SEC-08 | Next 15.5.31 nested PostCSS 8.4.31 triggered published advisories. | Targeted dependency override to PostCSS 8.5.35, already present as direct dev dependency. No major Next, React, or Three.js version change. Clean npm ci resolves the patched nested dependency. |

Advisory URLs from npm audit:
- https://github.com/advisories/GHSA-qx2v-qp2m-jg93
- https://github.com/advisories/GHSA-6g55-p6wh-862q
- https://github.com/advisories/GHSA-fxqj-rqcc-2cmp
- https://github.com/advisories/GHSA-r28c-9q8g-f849

The PostCSS findings relate to CSS/source-map handling; the app does not
accept user CSS. The scan did not demonstrate an exploitable live site.

## Existing protections reviewed

- No common Google/GitHub key or private-key signatures in tracked source.
  Credential pattern screening is not comprehensive secret detection.
- No application code stores the Gemini credential in browser variables.
- Evidence gate/nonce and controlled injection regressions remain intact.
  Live-model resistance is not proven by deterministic tests.
- PII Shield defaults on, runs client-side, and raw token mappings remain in
  memory. Masking is pattern-based for email, common Indian phone numbers
  and supported UPI handles: names, addresses, uncommon formats or unknown
  identifiers can still require manual redaction.
- Explicitly saved masked tab drafts are not encrypted; optional encrypted
  history uses PBKDF2 and AES-GCM, with salt/IV per record. Its entry dates
  and count are visible; no passphrase recovery or malicious-browser defense.
- Local ZIP importer bounds compressed and expanded bytes and verifies CRC.
  File/attachments stay in browser in the normal frontend flow.
- Team exports are manual copy/download, not authenticated integrations,
  and provide an additional mask/review step.
- Production OpenAPI/docs disabled by setting APP_ENV=production.
- No broad CSP change was forced; stricter script policies require deliberate
  compatibility work with Next scripts and the winter engine.

## Dependency scans

- Frontend npm audit before patch: 1 high and 1 moderate package findings
  (PostCSS and dependent Next). After lockfile repair: 0 reported.
- Browser QA npm audit: 0 reported findings.
- Python pip-audit against resolved QA requirements: 29 packages,
  0 reported. Runtime ranges are not a frozen deployment lock.
- Advisory results are point-in-time, not proof of absence of vulnerabilities.

## Remaining deployment gate

- Verify actual trusted ingress addresses and Uvicorn forwarding behavior
  before release. Do not wildcard-trust direct clients. Without verified
  proxy setup, multiple end users can share an IP quota.
- Verify approved CORS domains and HTTPS, production environment settings,
  provider project limits and secret visibility at deployment readiness.
- Public unauthenticated API still requires edge limits, provider quotas,
  monitoring, and a single-worker in-memory quota assumption. Body limits
  mitigate buffering but are not a comprehensive DoS defense.
- Keep Shubham's live 50-case run separate from this offline audit. After AI
  fixes, rerun on the final integrated code and full offline regression.
- No deployment, push or production security claim.
