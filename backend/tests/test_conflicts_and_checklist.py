import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from checklist_validator import validate_checklist
from config import Settings
from conflicts import detect_conflicts
from llm_adapter import extract_brief
from schemas import ChecklistItem, ClientMessage, ConfirmedItem


def test_budget_contradiction_across_messages_is_unresolved() -> None:
    msgs = [
        ClientMessage(id="msg_1", text="Budget is ₹18k for the website."),
        ClientMessage(id="msg_2", text="Our budget is ₹25,000."),
    ]
    conflicts = detect_conflicts(msgs)
    assert len(conflicts) == 1
    c = conflicts[0]
    assert c.topic == "budget"
    assert c.kind == "contradiction"
    assert c.status == "unresolved"
    assert c.current_statement_index is None
    assert [s.message_id for s in c.statements] == ["msg_1", "msg_2"]
    assert all(s.span is not None for s in c.statements)


def test_explicit_budget_correction_is_marked_superseded() -> None:
    msgs = [
        ClientMessage(id="msg_1", text="Budget is ₹18k."),
        ClientMessage(id="msg_2", text="Actually make it ₹25k instead."),
    ]
    conflicts = detect_conflicts(msgs)
    assert len(conflicts) == 1
    c = conflicts[0]
    assert c.kind == "correction"
    assert c.status == "superseded"
    assert c.superseded_statement_index == 0
    assert c.current_statement_index == 1


def test_timeline_and_scope_contradictions_detected() -> None:
    msgs = [
        ClientMessage(id="msg_1", text="Need 3 pages delivered in 5 days."),
        ClientMessage(id="msg_2", text="We want 6 pages delivered in 2 weeks."),
    ]
    conflicts = detect_conflicts(msgs)
    topics = {c.topic for c in conflicts}
    assert topics == {"timeline", "scope"}
    assert all(c.status == "unresolved" for c in conflicts)


def test_deliverable_include_vs_exclude_conflict() -> None:
    msgs = [
        ClientMessage(id="msg_1", text="Please include a blog section."),
        ClientMessage(id="msg_2", text="We don't need a blog section."),
    ]
    conflicts = detect_conflicts(msgs)
    assert len(conflicts) == 1
    assert conflicts[0].topic == "deliverables"
    assert conflicts[0].status == "unresolved"


def test_single_message_internal_correction_detected() -> None:
    msgs = [
        ClientMessage(id="msg_1", text="Build 4 pages. Actually, make it 6 pages."),
    ]
    conflicts = detect_conflicts(msgs)
    assert len(conflicts) == 1
    assert conflicts[0].topic == "scope"
    assert conflicts[0].status == "superseded"


def test_no_false_positive_when_statements_agree() -> None:
    msgs = [
        ClientMessage(id="msg_1", text="Budget is ₹20k for 4 pages."),
        ClientMessage(id="msg_2", text="Confirming ₹20,000 budget and 4 pages."),
    ]
    assert detect_conflicts(msgs) == []


def test_single_budget_range_and_mixed_clause_and_non_deadline_no_false_positives() -> None:
    # Single stated budget range is not a conflict.
    assert detect_conflicts([ClientMessage(id="msg_1", text="Budget is ₹15k to ₹20k.")]) == []
    # Negation attached to 'login' must not flip 'blog' to excluded.
    assert (
        detect_conflicts(
            [
                ClientMessage(id="msg_1", text="Add a blog please."),
                ClientMessage(id="msg_2", text="Add a blog, no login needed."),
            ]
        )
        == []
    )
    # Non-deadline duration ('5 days of vacation') must not conflict with delivery timeline.
    assert (
        detect_conflicts(
            [
                ClientMessage(id="msg_1", text="We need a website in 2 weeks."),
                ClientMessage(id="msg_2", text="Our team has 5 days of vacation."),
            ]
        )
        == []
    )


def test_checklist_links_confirmed_and_downgrades_unlinked() -> None:
    confirmed = [
        ConfirmedItem(id="req_1", text="Add a contact form", quote="contact form"),
    ]
    checklist = [
        ChecklistItem(id="chk_1", text="Build contact form", status="confirmed"),
        ChecklistItem(id="chk_2", text="Configure Stripe subscriptions", status="confirmed"),
        ChecklistItem(id="chk_3", text="Review contact form copy", status="to_be_confirmed"),
    ]
    validated, warnings = validate_checklist(checklist, confirmed)

    assert validated[0].status == "confirmed"
    assert validated[0].linked_requirement_ids == ["req_1"]
    assert validated[1].status == "to_be_confirmed"
    assert validated[1].linked_requirement_ids == []
    assert validated[2].status == "to_be_confirmed"
    assert validated[2].linked_requirement_ids == ["req_1"]
    assert len(warnings) == 1
    assert "chk_2" in warnings[0]


def test_extract_brief_wires_conflicts_and_checklist_validation() -> None:
    msgs = [
        ClientMessage(id="msg_1", text="Build a website with a contact form. Budget is ₹18k."),
        ClientMessage(id="msg_2", text="Our budget is ₹25k."),
    ]
    combined = "\n".join(m.text for m in msgs)

    def caller(_text: str, _settings: Settings, _timeout: float) -> str:
        return json.dumps(
            {
                "confirmed": [{"text": "Add contact form", "quote": "contact form"}],
                "unclear": [],
                "missing": [{"decision": "Exact deadline"}],
                "checklist": [
                    {"text": "Build contact form", "status": "confirmed"},
                    {"text": "Build mobile app", "status": "confirmed"},
                ],
                "questions": [{"question": "Which budget is current?", "priority": "blocker"}],
            }
        )

    result = extract_brief(
        combined,
        Settings(gemini_api_key="test-key"),
        messages=msgs,
        caller=caller,
        sleep_fn=lambda _: None,
    )
    assert len(result.conflicts) == 1
    assert result.conflicts[0].topic == "budget"
    assert result.checklist[0].status == "confirmed"
    assert result.checklist[0].linked_requirement_ids == ["req_1"]
    assert result.checklist[1].status == "to_be_confirmed"
    assert any("unresolved conflict" in w for w in result.warnings)


def test_lakh_and_crore_shorthand_normalizes_in_conflicts_and_quality() -> None:
    from ai_ml.quality import normalize_budget

    assert normalize_budget("Budget is ₹1.5L")["amount"] == 150000.0
    assert normalize_budget("Budget is ₹2cr")["amount"] == 20000000.0

    # Equivalent values must NOT raise a false conflict.
    same = detect_conflicts([
        ClientMessage(id="m001", text="Budget is ₹1.5L"),
        ClientMessage(id="m002", text="Confirmed Rs 1,50,000"),
    ])
    assert same == []

    # Distinct values must normalize properly (not "INR 1.5" vs "INR 2").
    diff = detect_conflicts([
        ClientMessage(id="m001", text="Budget is ₹1.5L"),
        ClientMessage(id="m002", text="Actually make it ₹2L"),
    ])
    assert len(diff) == 1
    assert "INR 150000" in diff[0].summary
    assert "INR 200000" in diff[0].summary
    assert diff[0].superseded_by == "m002"


def test_freelancer_counter_offer_never_supersedes_client_budget() -> None:
    conflicts = detect_conflicts([
        ClientMessage(id="m001", sender="client", speaker="Rahul", text="Budget is ₹20k"),
        ClientMessage(id="m002", sender="freelancer", speaker="Me", text="Actually make it ₹35k"),
    ])
    assert len(conflicts) == 1
    assert conflicts[0].kind == "contradiction"
    assert conflicts[0].status == "unresolved"
    assert conflicts[0].superseded_by is None


def test_do_not_include_triggers_deliverable_conflict() -> None:
    conflicts = detect_conflicts([
        ClientMessage(id="m001", sender="client", text="Build a website with blog and dark mode. Budget ₹30k."),
        ClientMessage(id="m002", sender="client", text="Do not include blog in this phase."),
    ])
    assert len(conflicts) == 1
    assert conflicts[0].topic == "deliverables"
    assert conflicts[0].status == "unresolved"
