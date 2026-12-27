import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from evidence_gate import apply_evidence_gate
from schemas import (
    ConfirmedItem,
    DraftChecklistItem,
    DraftConfirmedItem,
    DraftMissingItem,
    DraftQuestionItem,
    DraftUnclearItem,
    LLMDraft,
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
            DraftConfirmedItem(text="Include a contact form", quote="a contact form"),
            DraftConfirmedItem(text="Website for our brand", quote="website quickly for our brand"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.original_request == DEMO_REQUEST
    assert result.status == "partial"
    assert len(result.confirmed) == 1
    assert result.confirmed[0].id == "req_1"
    assert result.confirmed[0].quote == "a contact form"
    assert result.confirmed[0].span is not None
    assert len(result.unclear) == 1
    assert result.unclear[0].reason == "tentative_language"
    assert result.unclear[0].quote_if_available == "website quickly for our brand"
    assert result.unclear[0].span is not None


def test_missing_or_hallucinated_quote_is_downgraded() -> None:
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Add Razorpay payments", quote="Razorpay checkout link"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert "1 unverified claim was moved to Unclear" in (result.message or "")
    assert result.confirmed == []
    assert result.unclear == [
        UnclearItem(
            id="unc_1",
            text="Add Razorpay payments",
            quote_if_available=None,
            reason="unmatched_quote",
        )
    ]


def test_altered_case_or_wording_is_downgraded() -> None:
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Contact form", quote="A Contact Form"),
            DraftConfirmedItem(text="Modern site", quote="modern site quickly"),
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
    draft = LLMDraft(confirmed=[DraftConfirmedItem(text="Brand site", quote="   ")])
    result = apply_evidence_gate(source, draft)

    assert result.status == "partial"
    assert result.confirmed == []
    assert result.unclear == [
        UnclearItem(
            id="unc_1",
            text="Brand site",
            quote_if_available=None,
            reason="unmatched_quote",
        )
    ]


def test_empty_quote_bypassing_schema_is_still_blocked() -> None:
    untrusted_item = DraftConfirmedItem.model_construct(text="Unquoted claim", quote="")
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
    assert result.unclear == [
        UnclearItem(
            id="unc_1",
            text="Unquoted claim",
            quote_if_available=None,
            reason="unmatched_quote",
        )
    ]


def test_mixed_batch_keeps_valid_and_downgrades_invalid() -> None:
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Contact form", quote="contact form"),
            DraftConfirmedItem(text="Includes blog", quote="blog section"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert result.confirmed == [
        ConfirmedItem(
            id="req_1",
            text="Contact form",
            quote="contact form",
            span=result.confirmed[0].span,
        )
    ]
    assert result.confirmed[0].span is not None
    assert result.unclear == [
        UnclearItem(
            id="unc_1",
            text="Includes blog",
            quote_if_available=None,
            reason="unmatched_quote",
        )
    ]


def test_unclear_invalid_quote_is_stripped_while_valid_quote_stays() -> None:
    draft = LLMDraft(
        unclear=[
            DraftUnclearItem(text="Page count vague", quote_if_available="a few pages"),
            DraftUnclearItem(text="Timeline vague", quote_if_available="by next Friday"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "ok"
    assert result.unclear[0].id == "unc_1"
    assert result.unclear[0].text == "Page count vague"
    assert result.unclear[0].quote_if_available == "a few pages"
    assert result.unclear[0].span is not None
    assert result.unclear[1].id == "unc_2"
    assert result.unclear[1].text == "Timeline vague"
    assert result.unclear[1].quote_if_available is None
    assert result.unclear[1].span is None


def test_hinglish_and_rupee_symbol_exact_quotes_pass() -> None:
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Budget around ₹18k", quote="Budget around ₹18k hai"),
            DraftConfirmedItem(
                text="Streetwear brand website",
                quote="website banwani hai apne streetwear brand ke liye",
            ),
        ]
    )
    result = apply_evidence_gate(HINGLISH_REQUEST, draft)

    assert result.status == "partial"
    assert [c.quote for c in result.confirmed] == [
        "website banwani hai apne streetwear brand ke liye"
    ]
    assert result.confirmed[0].span is not None
    assert result.unclear[0].reason == "tentative_language"
    assert result.unclear[0].quote_if_available == "Budget around ₹18k hai"
    assert result.unclear[0].span is not None


def test_non_quote_sections_are_preserved_with_stable_ids() -> None:
    draft = LLMDraft(
        confirmed=[DraftConfirmedItem(text="Contact form", quote="contact form")],
        missing=[DraftMissingItem(decision="Exact deadline")],
        checklist=[DraftChecklistItem(text="Build contact form", status="confirmed")],
        questions=[DraftQuestionItem(question="How many pages do you need?", priority="blocker")],
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.missing[0].decision == "Exact deadline"
    assert result.missing[0].id == "mis_1"
    assert result.checklist[0].text == "Build contact form"
    assert result.checklist[0].id == "chk_1"
    assert result.questions[0].question == "How many pages do you need?"
    assert result.questions[0].id == "q_1"
