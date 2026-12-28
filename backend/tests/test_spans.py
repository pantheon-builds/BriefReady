import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from evidence_gate import apply_evidence_gate
from schemas import (
    ClientMessage,
    DraftConfirmedItem,
    LLMDraft,
)
from spans import python_to_utf16_offset, resolve_quote_span


def _utf16_slice(text: str, start_u16: int, end_u16: int) -> str:
    raw = text.encode("utf-16-le")
    return raw[start_u16 * 2 : end_u16 * 2].decode("utf-16-le")


def test_python_and_utf16_offsets_with_emoji_and_rupee() -> None:
    text = "🚀 Launch 🚀 website with ₹18k budget"
    msgs = [ClientMessage(id="msg_1", text=text)]
    quote = "website with ₹18k"

    span = resolve_quote_span(quote, msgs)
    assert span is not None
    assert span.message_id == "msg_1"
    assert text[span.start : span.end] == quote
    assert _utf16_slice(text, span.utf16_start, span.utf16_end) == quote
    # Two astral-plane emojis precede the quote, adding +2 UTF-16 code units.
    assert span.utf16_start == span.start + 2
    assert span.utf16_end - span.utf16_start == len(quote)
    assert python_to_utf16_offset(text, span.start) == span.utf16_start


def test_devanagari_unicode_span_matches_exactly() -> None:
    text = "नमस्ते भाई, एक website और contact form चाहिए।"
    msgs = [ClientMessage(id="msg_1", text=text)]
    span = resolve_quote_span("contact form", msgs)

    assert span is not None
    assert text[span.start : span.end] == "contact form"
    assert _utf16_slice(text, span.utf16_start, span.utf16_end) == "contact form"


def test_duplicate_quote_occurrence_selection_and_warning() -> None:
    text = "Need a contact form on Home and a contact form on Pricing."
    msgs = [ClientMessage(id="msg_1", text=text)]

    first = resolve_quote_span("contact form", msgs, preferred_occurrence=0)
    second = resolve_quote_span("contact form", msgs, preferred_occurrence=1)
    assert first is not None and second is not None
    assert first.total_occurrences == 2
    assert first.occurrence == 0 and second.occurrence == 1
    assert second.start > first.start
    assert text[second.start : second.end] == "contact form"

    draft = LLMDraft(
        confirmed=[DraftConfirmedItem(text="Add contact form", quote="contact form")]
    )
    result = apply_evidence_gate(text, draft, messages=msgs)
    assert result.status == "ok"
    assert result.confirmed[0].span is not None
    assert result.confirmed[0].span.total_occurrences == 2
    assert any("appears 2 times" in w for w in result.warnings)


def test_multi_message_attribution_and_cross_message_rejection() -> None:
    msgs = [
        ClientMessage(id="msg_1", text="Need a modern site for our cafe."),
        ClientMessage(id="msg_2", text="Please add online ordering and QR menu."),
    ]
    span = resolve_quote_span("QR menu", msgs)
    assert span is not None
    assert span.message_id == "msg_2"
    assert msgs[1].text[span.start : span.end] == "QR menu"

    # Quotes stitched across message boundaries must be rejected cleanly.
    cross = resolve_quote_span("cafe.\nPlease add", msgs)
    assert cross is None


def test_blank_and_unmatched_quotes_return_none() -> None:
    msgs = [ClientMessage(id="msg_1", text="Build a landing page with contact form.")]
    assert resolve_quote_span("", msgs) is None
    assert resolve_quote_span("   ", msgs) is None
    assert resolve_quote_span("Razorpay checkout", msgs) is None


def test_gate_downgrades_tentative_approximate_excluded_and_ambiguous_date() -> None:
    text = (
        "Maybe add a blog if time allows. Budget around ₹18k. "
        "Deadline 5/1. We don't need a mobile app. Add a contact form."
    )
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Blog section", quote="Maybe add a blog"),
            DraftConfirmedItem(text="Budget 18k", quote="Budget around ₹18k"),
            DraftConfirmedItem(text="Deadline Jan 5", quote="Deadline 5/1"),
            DraftConfirmedItem(text="Mobile app", quote="don't need a mobile app"),
            DraftConfirmedItem(text="Contact form", quote="a contact form"),
        ]
    )
    result = apply_evidence_gate(text, draft)

    assert result.status == "partial"
    assert [c.quote for c in result.confirmed] == ["a contact form"]
    assert result.confirmed[0].span is not None
    reasons = {u.reason for u in result.unclear}
    assert reasons == {"UNCERTAINTY_IN_SOURCE_CLAUSE", "ambiguous_date"}
    assert [b.reason for b in result.blocked_claims] == ["NEGATION_IN_SOURCE_CLAUSE"]
    # Provenance must be retained on every downgraded verbatim quote.
    assert all(u.quote_if_available is not None and u.span is not None for u in result.unclear)


def test_gate_handles_no_exclusion_could_and_aspect_ratio() -> None:
    text = "no mobile app, could add live chat, 16/9 aspect ratio"
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="No mobile app", quote="no mobile app"),
            DraftConfirmedItem(text="Live chat", quote="could add live chat"),
            DraftConfirmedItem(text="Video aspect ratio", quote="16/9 aspect ratio"),
        ]
    )
    result = apply_evidence_gate(text, draft)
    assert [c.quote for c in result.confirmed] == ["16/9 aspect ratio"]
    assert [b.reason for b in result.blocked_claims] == ["NEGATION_IN_SOURCE_CLAUSE"]
    by_quote = {u.quote_if_available: u.reason for u in result.unclear}
    assert by_quote == {"could add live chat": "UNCERTAINTY_IN_SOURCE_CLAUSE"}
