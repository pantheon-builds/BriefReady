import json
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from config import Settings
from llm_adapter import extract_brief
from schemas import BriefResponse, ClientMessage


def test_round3_full_contract_and_pii_placeholder_passthrough(caplog) -> None:
    msgs = [
        ClientMessage(
            id="msg_1",
            sender="client",
            text="Build a website for [EMAIL_1] with contact form and WhatsApp button [PHONE_1].",
        ),
        ClientMessage(
            id="msg_2",
            sender="client",
            text="Budget is ₹20k. Actually make it ₹25k instead.",
        ),
    ]
    combined = "\n".join(m.text for m in msgs)

    def caller(_text: str, _settings: Settings, _timeout: float) -> str:
        return json.dumps(
            {
                "confirmed": [
                    {
                        "text": "Send inquiries to [EMAIL_1] via contact form",
                        "quote": "[EMAIL_1] with contact form",
                    },
                    {
                        "text": "Add WhatsApp button for [PHONE_1]",
                        "quote": "WhatsApp button [PHONE_1]",
                    },
                ],
                "unclear": [],
                "missing": [
                    {"decision": "Brand assets and logo ownership"},
                    {"decision": "Exact target launch deadline"},
                ],
                "checklist": [
                    {"text": "Implement contact form for [EMAIL_1]", "status": "confirmed"},
                    {"text": "Build blog CMS", "status": "confirmed"},
                ],
                "questions": [
                    {"question": "What is the exact launch date?", "priority": "blocker"},
                    {"question": "what is the exact launch date?", "priority": "high"},
                ],
            }
        )

    with caplog.at_level(logging.INFO):
        result = extract_brief(
            combined,
            Settings(gemini_api_key="test-key"),
            messages=msgs,
            caller=caller,
            sleep_fn=lambda _: None,
        )

    # Validate full Round 3 schema strictly.
    validated = BriefResponse.model_validate(result.model_dump())
    assert validated.schema_version == "3.0"
    assert [m.id for m in validated.messages] == ["msg_1", "msg_2"]
    assert [c.id for c in validated.confirmed] == ["req_1", "req_2"]

    # PII tokens survive verbatim with exact Python & UTF-16 spans.
    assert "[EMAIL_1]" in validated.confirmed[0].quote
    assert "[PHONE_1]" in validated.confirmed[1].quote
    assert validated.confirmed[0].span is not None
    assert validated.confirmed[0].span.message_id == "msg_1"
    s0 = validated.confirmed[0].span
    assert msgs[0].text[s0.start : s0.end] == validated.confirmed[0].quote

    # Explicit budget correction captured as superseded.
    assert len(validated.conflicts) == 1
    assert validated.conflicts[0].kind == "correction"
    assert validated.conflicts[0].status == "superseded"

    # Checklist validates links and blocks unbacked confirmed item.
    assert validated.checklist[0].status == "confirmed"
    assert validated.checklist[0].linked_requirement_ids == ["req_1"]
    assert validated.checklist[1].status == "to_be_confirmed"

    # Questions deduplicated.
    assert len(validated.questions) == 1
    assert validated.questions[0].id == "q_1"

    # Typed quality metadata populated and readiness capped while blockers remain.
    assert validated.project_classification is not None
    assert validated.project_classification.category == "web"
    assert validated.normalized_budget is not None
    assert validated.normalized_budget.amount == 25000.0
    assert validated.readiness is not None
    assert validated.readiness.score <= 69
    assert validated.readiness.unresolved_conflict_count == 0

    # Zero-body / zero-PII logging invariant.
    assert "[EMAIL_1]" not in caplog.text
    assert "[PHONE_1]" not in caplog.text
    assert "₹25k" not in caplog.text
