# Round 3 AI/ML implementation notes

This branch implements the backend-side quality work in Shubham's Round 3 plan.

## Included
- Expanded extraction instructions for explicit/tentative/conditional/excluded/delegated language, corrections, contradictions, preserved budget/date wording, and suggestions-vs-facts separation.
- Deterministic project classification for Web, Mobile, Branding and SaaS. Mixed/unknown requests remain `unknown` and request user confirmation.
- Conservative budget and timeline normalization. Original wording is retained; relative and ambiguous dates are not converted into invented calendar dates.
- Deterministic readiness rubric with validated indicators, open fields, blockers, rationale and a reproducible score. It is not an LLM-generated score.
- Missing-decision prioritization and clarification-question deduplication/priority ordering.
- Offline Round 3 fixtures covering Hinglish, tentative/conditional scope, exclusions, delegated assets, corrections, ambiguous dates, injection-like content and suggestion separation.
- Additive response fields: `project_classification`, `normalized_budget`, `normalized_timeline`, `readiness`, and `suggestions`. Existing response fields remain unchanged.

## Validation
- Python syntax compilation passed for all backend Python files.
- Focused offline tests passed: 16 passed.
- Full backend suite could not be executed in this environment because `google-genai` is not installed and package download/network access was unavailable. Run `pip install -r requirements.txt` then `pytest -q` in the project environment.

## Known limitations / review required
- The current API accepts one combined `request_text`; message-level source attribution for a true multi-message conversation needs an upstream conversation/message contract from the backend owner.
- Date normalization intentionally leaves relative and ambiguous dates unresolved; it does not infer a year or locale.
- Budget normalization handles common INR forms and ranges, but unusual currency/range phrasing should remain in the original wording and be reviewed.
- Classification and readiness are deterministic heuristics, not a substitute for client confirmation. Product/backend owners should review rubric weights and category behavior.
- The existing frontend may ignore the additive fields until its types and panels are updated.
- AI-01 schema agreement and AI-07 rubric weights still require review with the named teammates in the work plan.
