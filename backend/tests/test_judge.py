import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ai_ml.judge import apply_layer2_judge
from config import Settings
from llm_adapter import extract_brief
from schemas import BriefResponse, ClientMessage, ConfirmedItem, GateStats, SourceSpan


def _make_gray_brief() -> BriefResponse:
    msg1 = ClientMessage(id="m001", sender="client", speaker="Rahul", text="Ek fast web platform banwana hai")
    msg2 = ClientMessage(id="m002", sender="client", speaker="Rahul", text="Online payment zaroor chahiye")
    msg3 = ClientMessage(id="m003", sender="client", speaker="Rahul", text="Dark mode shayad baad mein")
    return BriefResponse(
        original_request="\n".join(m.text for m in (msg1, msg2, msg3)),
        messages=[msg1, msg2, msg3],
        confirmed=[
            ConfirmedItem(
                id="req_1",
                text="Responsive web platform",
                quote="Ek fast web platform banwana hai",
                span=SourceSpan(message_id="m001", start=0, end=31, utf16_start=0, utf16_end=31),
                source_msg_ids=["m001"],
                low_token_overlap=True,
                needs_judge=True,
            ),
            ConfirmedItem(
                id="req_2",
                text="Include Stripe checkout",
                quote="Online payment zaroor chahiye",
                span=SourceSpan(message_id="m002", start=0, end=29, utf16_start=0, utf16_end=29),
                source_msg_ids=["m002"],
                low_token_overlap=True,
                needs_judge=True,
            ),
            ConfirmedItem(
                id="req_3",
                text="Theme customization",
                quote="Dark mode shayad baad mein",
                span=SourceSpan(message_id="m003", start=0, end=26, utf16_start=0, utf16_end=26),
                source_msg_ids=["m003"],
                low_token_overlap=True,
                needs_judge=True,
            ),
        ],
        gate_stats=GateStats(
            confirmed_verified_count=3,
            ungrounded_confirmed_count=0,
            blocked_claims_count=0,
        ),
        status="ok",
    )


def test_judge_skipped_when_no_gray_zone_claims() -> None:
    called = []
    brief = _make_gray_brief()
    brief = brief.model_copy(
        update={"confirmed": [c.model_copy(update={"needs_judge": False}) for c in brief.confirmed]}
    )

    def _caller(_payload: str, _settings: Settings, _timeout: float) -> str:
        called.append(True)
        return "{}"

    out = apply_layer2_judge(brief, Settings(gemini_api_key="k"), judge_caller=_caller)
    assert called == []
    assert out == brief


def test_judge_applies_entails_uncertain_and_blocks_contradicts() -> None:
    brief = _make_gray_brief()

    def _caller(_payload: str, _settings: Settings, _timeout: float) -> str:
        return json.dumps(
            {
                "verdicts": [
                    {"claim_id": "req_1", "verdict": "ENTAILS"},
                    {"claim_id": "req_2", "verdict": "UNGROUNDED"},
                    {"claim_id": "req_3", "verdict": "UNCERTAIN"},
                ]
            }
        )

    out = apply_layer2_judge(brief, Settings(gemini_api_key="k"), judge_caller=_caller)
    assert out.status == "partial"
    assert [c.text for c in out.confirmed] == ["Responsive web platform"]
    assert out.confirmed[0].needs_judge is False
    assert [u.reason for u in out.unclear] == ["JUDGE_UNCERTAIN"]
    assert out.unclear[0].span is not None
    assert [b.reason for b in out.blocked_claims] == ["JUDGE_UNGROUNDED"]
    assert out.gate_stats is not None
    assert out.gate_stats.confirmed_verified_count == 1
    assert out.gate_stats.blocked_claims_count == 1


def test_judge_timeout_or_malformed_json_fails_safe_to_unclear() -> None:
    brief = _make_gray_brief()

    def _bad_caller(_payload: str, _settings: Settings, _timeout: float) -> str:
        return "not valid json {{"

    out = apply_layer2_judge(brief, Settings(gemini_api_key="k"), judge_caller=_bad_caller)
    assert out.status == "partial"
    assert out.confirmed == []
    assert len(out.unclear) == 3
    assert all(u.reason == "JUDGE_UNAVAILABLE" for u in out.unclear)
    assert out.gate_stats is not None
    assert out.gate_stats.confirmed_verified_count == 0


def test_extract_brief_wires_layer2_judge_end_to_end() -> None:
    src = "Bhai ek modern website banwani hai apne streetwear brand ke liye."

    def _draft_caller(_text: str, _settings: Settings, _timeout: float) -> str:
        return json.dumps(
            {
                "project_title": "Project Brief",
                "client_name": "Rahul",
                "confirmed": [
                    {
                        "text": "E-commerce storefront launch",
                        "quote": "website banwani hai apne streetwear brand ke liye",
                    }
                ],
                "unclear": [],
                "missing": [],
                "checklist": [{"text": "Build storefront", "status": "confirmed"}],
                "questions": [],
            }
        )

    def _judge_caller(_payload: str, _settings: Settings, _timeout: float) -> str:
        return json.dumps({"verdicts": [{"claim_id": "req_1", "verdict": "CONTRADICTS"}]})

    out = extract_brief(
        src,
        Settings(gemini_api_key="test-key"),
        caller=_draft_caller,
        judge_caller=_judge_caller,
        sleep_fn=lambda _: None,
    )
    # Anti-generic title guard replaced "Project Brief".
    assert out.project_title != "Project Brief"
    assert out.confirmed == []
    assert out.blocked_claims[0].reason == "JUDGE_CONTRADICTS"
    # Checklist item downgraded because backing requirement was blocked by Layer 2.
    assert out.checklist[0].status == "to_be_confirmed"
    assert out.gate_stats is not None
    assert out.gate_stats.confirmed_verified_count == 0
    assert out.gate_stats.blocked_claims_count == 1


def test_judge_skipped_when_total_timeout_budget_exhausted() -> None:
    called = []
    brief = _make_gray_brief()

    def _caller(_payload: str, _settings: Settings, _timeout: float) -> str:
        called.append(True)
        return "{}"

    out = apply_layer2_judge(
        brief, Settings(gemini_api_key="k"), judge_caller=_caller, timeout_seconds=0.0
    )
    assert called == []
    assert out.confirmed == []
    assert all(u.reason == "JUDGE_UNAVAILABLE" for u in out.unclear)


def test_unresolved_budget_conflict_clears_normalized_budget_and_blocks_readiness() -> None:
    msgs = [
        ClientMessage(id="m001", sender="client", text="Budget is ₹20k. Build a website."),
        ClientMessage(id="m002", sender="client", text="Budget is ₹35k."),
    ]

    def _draft_caller(_text: str, _settings: Settings, _timeout: float) -> str:
        return json.dumps(
            {
                "confirmed": [{"text": "Build a website", "quote": "Build a website"}],
                "unclear": [],
                "missing": [],
                "checklist": [],
                "questions": [],
            }
        )

    out = extract_brief(
        "\n".join(m.text for m in msgs),
        Settings(gemini_api_key="test-key"),
        messages=msgs,
        caller=_draft_caller,
        sleep_fn=lambda _: None,
    )
    assert out.normalized_budget is None
    assert out.readiness is not None
    assert out.readiness.unresolved_conflict_count == 1
    assert any("unresolved client instruction conflict" in b for b in out.readiness.blockers)
