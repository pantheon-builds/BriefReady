import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from evidence_gate import apply_evidence_gate
from schemas import (
    ChecklistItem,
    ConfirmedItem,
    LLMDraft,
    MissingItem,
    QuestionItem,
    UnclearItem,
)

DEMO_REQUEST = (
    "Build a modern website quickly for our brand, with a few pages and a contact form."
)

HINGLISH_REQUEST = (
    "Bhai ek modern website banwani hai apne streetwear brand ke liye. "
    "Product showcase page, WhatsApp order button, aur ek contact form. "
    "Budget around ₹18k hai aur Diwali se pehle live chahiye."
)


def test_exact_quotes_pass_as_confirmed() -> None:
    draft = LLMDraft(
        confirmed=[
            ConfirmedItem(text="Include a contact form", quote="a contact form"),
            ConfirmedItem(text="Website for brand", quote="website quickly for our brand"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.original_request == DEMO_REQUEST
    assert result.status == "ok"
    assert result.message is None
    assert len(result.confirmed) == 2
    assert result.unclear == []


def test_missing_or_hallucinated_quote_is_downgraded() -> None:
    draft = LLMDraft(
        confirmed=[
            ConfirmedItem(text="Add Razorpay payments", quote="Razorpay checkout link"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert "1 unverified claim was moved to Unclear" in (result.message or "")
    assert result.confirmed == []
    assert result.unclear == [
        UnclearItem(text="Add Razorpay payments", quote_if_available=None)
    ]


def test_altered_case_or_wording_is_downgraded() -> None:
    draft = LLMDraft(
        confirmed=[
            ConfirmedItem(text="Contact form", quote="A Contact Form"),
            ConfirmedItem(text="Modern site", quote="modern site quickly"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert "2 unverified claims were moved to Unclear" in (result.message or "")
    assert result.confirmed == []
    assert len(result.unclear) == 2
    assert all(item.quote_if_available is None for item in result.unclear)


def test_whitespace_only_quote_is_downgraded_even_if_present() -> None:
    source = "Build a website   for our brand with a contact form."
    draft = LLMDraft(
        confirmed=[ConfirmedItem(text="Brand site", quote="   ")]
    )
    result = apply_evidence_gate(source, draft)

    assert result.status == "partial"
    assert result.confirmed == []
    assert result.unclear == [UnclearItem(text="Brand site", quote_if_available=None)]


def test_empty_quote_bypassing_schema_is_still_blocked() -> None:
    untrusted_item = ConfirmedItem.model_construct(text="Unquoted claim", quote="")
    draft = LLMDraft.model_construct(
        confirmed=[untrusted_item],
        unclear=[],
        missing=[],
        checklist=[],
        questions=[],
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert result.confirmed == []
    assert result.unclear == [UnclearItem(text="Unquoted claim", quote_if_available=None)]


def test_mixed_batch_keeps_valid_and_downgrades_invalid() -> None:
    draft = LLMDraft(
        confirmed=[
            ConfirmedItem(text="Contact form", quote="contact form"),
            ConfirmedItem(text="Includes blog", quote="blog section"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert result.confirmed == [ConfirmedItem(text="Contact form", quote="contact form")]
    assert result.unclear == [UnclearItem(text="Includes blog", quote_if_available=None)]


def test_unclear_invalid_quote_is_stripped_while_valid_quote_stays() -> None:
    draft = LLMDraft(
        unclear=[
            UnclearItem(text="Page count vague", quote_if_available="a few pages"),
            UnclearItem(text="Timeline vague", quote_if_available="by next Friday"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "ok"
    assert result.unclear == [
        UnclearItem(text="Page count vague", quote_if_available="a few pages"),
        UnclearItem(text="Timeline vague", quote_if_available=None),
    ]


def test_hinglish_and_rupee_symbol_exact_quotes_pass() -> None:
    draft = LLMDraft(
        confirmed=[
            ConfirmedItem(text="Budget around ₹18k", quote="Budget around ₹18k hai"),
            ConfirmedItem(
                text="Streetwear brand website",
                quote="website banwani hai apne streetwear brand ke liye",
            ),
        ]
    )
    result = apply_evidence_gate(HINGLISH_REQUEST, draft)

    assert result.status == "ok"
    assert len(result.confirmed) == 2


def test_non_quote_sections_are_preserved() -> None:
    draft = LLMDraft(
        confirmed=[ConfirmedItem(text="Contact form", quote="contact form")],
        missing=[MissingItem(decision="Exact deadline")],
        checklist=[ChecklistItem(text="Build contact form", status="confirmed")],
        questions=[QuestionItem(question="How many pages do you need?", priority="blocker")],
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.missing == draft.missing
    assert result.checklist == draft.checklist
    assert result.questions == draft.questions
