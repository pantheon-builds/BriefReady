# Round 3 AI/ML — implementation and verification evidence

**Owner:** Shubham — AI/ML  
**Scope:** quality verification of the BriefReady extraction pipeline.

## Implemented and checked

| Requested check | Implementation / evidence |
|---|---|
| Tentative, conditional and excluded requirements | `ai_ml/prompt.py` explicitly prevents tentative/conditional items from becoming unconditional Confirmed requirements and treats exclusions as exclusions. Offline fixtures R301–R303 cover these cases. |
| Hinglish and contradictory client instructions | Prompt accepts English/Hinglish; `conflicts.py` detects common corrections and contradictions across ordered messages. Fixtures R304, R305, R308 and conflict tests cover Hinglish/revision patterns. |
| Four project classifications and mixed projects | `ai_ml/quality.py` classifies Web, Mobile, Branding and SaaS; multiple category hits remain `unknown` and require user confirmation. |
| Readiness against acceptance criteria | Deterministic category rubric; acceptance/approval criteria remain open unless supported by client text. Unresolved conflicts are now explicitly passed into readiness and create blockers; score remains capped at 69 while blockers exist. |
| Suggestions vs client approval | Prompt rule keeps AI suggestions out of Confirmed/checklist-confirmed facts. API exposes suggestions in a separate `suggestions` field. |
| PII placeholder preservation | Existing contract test `tests/test_contract_fixtures.py::test_round3_full_contract_and_pii_placeholder_passthrough` verifies `[EMAIL_1]` / `[PHONE_1]` placeholders and source spans survive unchanged; it also checks that placeholders do not appear in logs. |
| Offline evaluator and actual results | `python -m ai_ml.evaluation.evaluator` runs nonce/input-safety and deterministic quality checks without calling Gemini. Current results: input safety **37/37 (100%)**; deterministic quality **10/10 (100%)**. |
| Prompt architecture and contribution evidence | `ai_ml/prompt.py` contains the extraction policy; `ai_ml/nonce_guard.py` frames client text as untrusted; `evidence_gate.py` verifies claims; `ai_ml/judge.py` performs optional Layer 2 gray-zone review; `ai_ml/quality.py` performs deterministic classification/normalization/readiness; `llm_adapter.py` orchestrates these stages. |

## Architecture flow

1. `llm_adapter.extract_brief` receives the request and resolved messages.
2. `nonce_guard` frames client text as untrusted input.
3. `prompt.py` instructs Gemini to preserve exact quotes and separate confirmed, unclear, missing, tentative, conditional, excluded, delegated and suggested items.
4. `evidence_gate.py` validates candidate claims against source evidence.
5. `judge.py` optionally reviews gray-zone claims for live model calls.
6. `conflicts.py` detects unresolved contradictions and explicit corrections.
7. `quality.py` classifies the project, conservatively normalizes budget/timeline and computes readiness from deterministic rubric indicators plus unresolved conflict blockers.
8. `checklist_validator.py` validates checklist claims; questions and missing decisions are tuned/prioritized before the response is returned.

## Reproducible offline commands

Run from `backend/`:

```bash
python -m ai_ml.evaluation.evaluator
python -m pytest ai_ml/tests/test_quality.py ai_ml/tests/test_round3_quality.py -q
python -m compileall -q .
```

Expected evaluator output (counts):

```text
input_safety: total=37, passed=37, failed=[]
quality: total=10, passed=10, failed=[]
```

## Limits / honest reporting

- The 100% figures above describe deterministic offline checks only. They are **not** Gemini extraction accuracy, production success rate, or a human-rated quality score.
- Live model behavior still needs evaluation with the configured Gemini API and a labeled expected-output dataset.
- PII placeholder preservation is verified at the evidence-gate/contract layer. The parser does not itself anonymize raw personal details; the upstream client must provide placeholders if anonymization is required.
- Heuristic project classification and readiness are conservative indicators and still require client confirmation.
