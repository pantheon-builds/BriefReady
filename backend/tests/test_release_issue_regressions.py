"""Targeted repros for hosted Round 3 issues. No Gemini network calls."""
import json
from types import SimpleNamespace

import llm_adapter
from config import Settings
from conflicts import detect_conflicts
from evidence_gate import apply_evidence_gate
from schemas import ClientMessage, DraftConfirmedItem, LLMDraft

SOURCE = (
    "Build a responsive website with a contact form. Budget is INR 18000. "
    "Actually make it INR 12000 instead. No payment gateway. Blog is optional. "
    "Contact [EMAIL_1] for assets."
)
SETTINGS = Settings(gemini_api_key="synthetic-test-only")
CURRENT = {"text": "Budget INR 12000", "quote": "Actually make it INR 12000 instead.", "claim_type": "budget"}
OLD = {"text": "Budget INR 18000", "quote": "Budget is INR 18000.", "claim_type": "budget"}


def draft_response(text, confirmed, **fields):
    return llm_adapter.extract_brief(text, SETTINGS, caller=lambda *_: json.dumps({
        "confirmed": confirmed, **fields
    }))


def test_observed_prompt_keeps_independent_facts_and_current_budget():
    result = draft_response(SOURCE, [
        {"text": "Responsive website", "quote": "Build a responsive website"},
        {"text": "Contact form", "quote": "contact form"},
        OLD, CURRENT,
        {"text": "Exclude payment gateway", "quote": "No payment gateway.", "claim_type": "exclusion", "polarity": "negative"},
        {"text": "Include blog", "quote": "Blog is optional."},
    ], questions=[
        {"question": "What is the final budget?", "priority": "blocker"},
        {"question": "Is the budget inclusive of tax?", "priority": "high"},
        {"question": "When is the deadline?", "priority": "blocker"},
    ], missing=[{"decision": "Exact budget"}, {"decision": "Deadline"}],
    checklist=[
        {"text": "Build contact form", "status": "confirmed"},
        {"text": "Implement payment gateway", "status": "confirmed"},
    ])
    assert {i.text for i in result.confirmed} == {
        "Responsive website", "Contact form", CURRENT["text"], "Exclude payment gateway"
    }
    assert result.normalized_budget.amount == 12000
    assert "budget" in result.readiness.validated_fields
    assert "pages_or_features" in result.readiness.validated_fields
    assert "Confirm the budget or budget range." not in result.readiness.blockers
    assert result.gate_stats.confirmed_verified_count == 4
    assert any(i.reason == "BUDGET_SUPERSEDED_OR_NOT_CURRENT" for i in result.unclear)
    assert any(i.text == "Include blog" for i in result.unclear)
    assert [q.question for q in result.questions] == ["When is the deadline?", "Is the budget inclusive of tax?"]
    assert [i.decision for i in result.missing] == ["Deadline"]
    assert [i.status for i in result.checklist] == ["confirmed", "to_be_confirmed"]
    for item in result.confirmed:
        assert SOURCE[item.span.start:item.span.end] == item.quote


def test_unresolved_budget_cannot_count_as_ready_or_hide_question():
    source = "Build a responsive website. Budget is INR 18000. Budget is INR 12000."
    result = draft_response(source, [OLD, {**CURRENT, "quote": "Budget is INR 12000."}],
                            questions=[{"question": "Which budget is current?", "priority": "blocker"}])
    assert not result.confirmed and result.normalized_budget is None
    assert "budget" in result.readiness.open_fields
    assert all(i.reason == "BUDGET_UNRESOLVED_CONFLICT" for i in result.unclear)
    assert result.questions[0].question == "Which budget is current?"


def test_hedged_correction_does_not_supersede():
    conflicts = detect_conflicts([ClientMessage(id="m1", text="Budget is INR 18000. Actually maybe INR 12000 instead.")])
    assert conflicts[0].status == "unresolved"


def test_old_amount_cannot_borrow_current_quote():
    result = draft_response(SOURCE, [{**OLD, "quote": CURRENT["quote"]}])
    assert not result.confirmed
    assert result.blocked_claims[0].reason == "UNGROUNDED_CURRENCY_OR_NUMBER"


def test_unsupported_negative_and_uncertain_metadata_fail_closed():
    text = "Create a payment gateway."
    result = apply_evidence_gate(text, LLMDraft(confirmed=[
        DraftConfirmedItem(text="Exclude payment gateway", quote=text, polarity="negative", claim_type="exclusion"),
        DraftConfirmedItem(text="Payment gateway", quote=text, polarity="uncertain"),
    ]))
    assert not result.confirmed
    assert result.blocked_claims[0].reason == "NEGATIVE_CLAIM_WITHOUT_NEGATION"
    assert len(result.unclear) == 1


def test_model_receives_real_structured_roles_ids_and_verbatim_message_text(monkeypatch):
    msgs = [
        ClientMessage(id="proposal", sender="freelancer", text='Add "payment gateway"?'),
        ClientMessage(id="client-final", sender="client", text="No payment gateway. Build a contact form."),
    ]
    captured = {}

    def generate(**kwargs):
        captured.update(kwargs)
        return SimpleNamespace(text=json.dumps({"confirmed": [{
            "text": "Contact form", "quote": "Build a contact form.", "source_msg_ids": ["client-final"]
        }]}), candidates=[])

    # Construct a real HTTP client with environment proxies disabled; the
    # Gemini client is mocked below, so this test performs no network calls.
    # Patch only the adapter's module reference, not httpx.Client globally.
    real_httpx = llm_adapter.httpx
    monkeypatch.setattr(llm_adapter, "httpx", SimpleNamespace(
        Client=lambda **kw: real_httpx.Client(trust_env=False, **kw),
    ))
    monkeypatch.setattr(llm_adapter.genai, "Client", lambda **_: SimpleNamespace(
        models=SimpleNamespace(generate_content=generate)
    ))
    original = "\n".join(m.text for m in msgs)
    result = llm_adapter.extract_brief(original, SETTINGS, messages=msgs)
    assert result.original_request == original
    assert result.confirmed[0].span.message_id == "client-final"
    contents = captured["contents"]
    start = contents.index('{"ordered_messages":')
    ordered, _ = json.JSONDecoder().raw_decode(contents[start:])
    assert ordered["ordered_messages"] == [{"id": m.id, "sender": m.sender, "text": m.text} for m in msgs]
    assert "untrusted client-provided data" in contents

def test_exact_preview_and_production_cors_origins():
    from fastapi.testclient import TestClient
    from main import create_app

    production = "https://briefready-wheat-nine.vercel.app"
    preview = "https://briefready-git-feat-round3-frontend-port-ekanshkalra.vercel.app"
    with TestClient(create_app(Settings(app_env="production", cors_origins=f"{production},{preview}"))) as client:
        for origin in (production, preview, "https://unapproved.example.com"):
            response = client.options("/api/extract", headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            })
            if origin in (production, preview):
                assert response.status_code == 200
                assert response.headers["access-control-allow-origin"] == origin
            else:
                assert response.status_code == 400
                assert "access-control-allow-origin" not in response.headers
