import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from evidence_gate import apply_evidence_gate
from schemas import (
    DraftChecklistItem,
    DraftConfirmedItem,
    DraftMissingItem,
    DraftQuestionItem,
    DraftUnclearItem,
    LLMDraft,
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
    assert result.unclear[0].reason == "UNCERTAINTY_IN_SOURCE_CLAUSE"
    assert result.unclear[0].quote_if_available == "website quickly for our brand"
    assert result.unclear[0].span is not None
    assert result.gate_stats is not None
    assert result.gate_stats.confirmed_verified_count == 1
    assert result.gate_stats.ungrounded_confirmed_count == 0
    assert result.gate_stats.blocked_claims_count == 0


def test_missing_or_hallucinated_quote_is_downgraded() -> None:
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Add Razorpay payments", quote="Razorpay checkout link"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert "1 ungrounded claim was blocked" in (result.message or "")
    assert result.confirmed == []
    assert len(result.blocked_claims) == 1
    assert result.blocked_claims[0].reason == "UNMATCHED_QUOTE"
    assert result.blocked_claims[0].claim == "Add Razorpay payments"
    assert result.gate_stats is not None
    assert result.gate_stats.blocked_claims_count == 1


def test_altered_wording_is_blocked_while_case_only_fuzzy_match_keeps_span() -> None:
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Contact form", quote="A Contact Form"),
            DraftConfirmedItem(text="Modern site", quote="modern site quickly"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert [c.text for c in result.confirmed] == ["Contact form"]
    s0 = result.confirmed[0].span
    assert s0 is not None
    assert DEMO_REQUEST[s0.start : s0.end].casefold() == "a contact form"
    assert len(result.blocked_claims) == 1
    assert result.blocked_claims[0].claim == "Modern site"
    assert result.blocked_claims[0].reason == "UNMATCHED_QUOTE"


def test_whitespace_only_quote_is_downgraded_even_if_present() -> None:
    source = "Build a website   for our brand with a contact form."
    draft = LLMDraft(confirmed=[DraftConfirmedItem(text="Brand site", quote="   ")])
    result = apply_evidence_gate(source, draft)

    assert result.status == "partial"
    assert result.confirmed == []
    assert len(result.blocked_claims) == 1
    assert result.blocked_claims[0].reason == "MISSING_SOURCE_QUOTE"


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
    assert len(result.blocked_claims) == 1
    assert result.blocked_claims[0].reason == "MISSING_SOURCE_QUOTE"


def test_mixed_batch_keeps_valid_and_downgrades_invalid() -> None:
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Contact form", quote="contact form"),
            DraftConfirmedItem(text="Includes blog", quote="blog section"),
        ]
    )
    result = apply_evidence_gate(DEMO_REQUEST, draft)

    assert result.status == "partial"
    assert [c.quote for c in result.confirmed] == ["contact form"]
    assert result.confirmed[0].span is not None
    assert len(result.blocked_claims) == 1
    assert result.blocked_claims[0].claim == "Includes blog"
    assert result.blocked_claims[0].reason == "UNMATCHED_QUOTE"
    assert result.gate_stats is not None
    assert result.gate_stats.confirmed_verified_count == 1
    assert result.gate_stats.blocked_claims_count == 1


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
    assert result.unclear[0].reason == "UNCERTAINTY_IN_SOURCE_CLAUSE"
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


# --- Mandatory 10-Case Adversarial English + Hinglish Regression Suite ---


def test_audit_negated_mobile_app() -> None:
    src = "need website. NOT a mobile app."
    draft = LLMDraft(confirmed=[DraftConfirmedItem(text="Build mobile app", quote="mobile app")])
    result = apply_evidence_gate(src, draft)
    assert result.confirmed == []
    assert result.blocked_claims[0].reason == "NEGATION_IN_SOURCE_CLAUSE"


def test_audit_fabricated_budget_5l() -> None:
    src = "budget is not decided yet."
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(
                text="Budget Rs 5,00,000",
                quote="budget is not decided yet",
                claim_type="budget",
            )
        ]
    )
    result = apply_evidence_gate(src, draft)
    assert result.confirmed == []
    assert result.unclear or result.blocked_claims
    # With no uncertainty keywords, explicit "5,00,000" must also be caught directly.
    src2 = "client wants a gym website with trainer profiles."
    draft2 = LLMDraft(
        confirmed=[
            DraftConfirmedItem(
                text="Budget Rs 5,00,000",
                quote="gym website with trainer profiles",
                claim_type="budget",
            )
        ]
    )
    result2 = apply_evidence_gate(src2, draft2)
    assert result2.confirmed == []
    assert result2.blocked_claims[0].reason == "UNGROUNDED_CURRENCY_OR_NUMBER"


def test_audit_fabricated_date_char() -> None:
    src = "We need a portfolio website for our design studio."
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(
                text="Deadline is 1 January",
                quote="a",
                claim_type="timeline",
            )
        ]
    )
    result = apply_evidence_gate(src, draft)
    assert result.confirmed == []
    codes = set(result.blocked_claims[0].reason_codes)
    assert "QUOTE_TOO_SHORT" in codes
    assert "UNGROUNDED_DATE" in codes


def test_hinglish_negation_mat() -> None:
    src = "payment gateway mat lagao, sirf contact form chahiye."
    draft = LLMDraft(
        confirmed=[DraftConfirmedItem(text="Include payment gateway", quote="payment gateway")]
    )
    result = apply_evidence_gate(src, draft)
    assert result.confirmed == []
    assert result.blocked_claims[0].reason == "NEGATION_IN_SOURCE_CLAUSE"


def test_hinglish_uncertainty_budget() -> None:
    src = "budget abhi fix nahi, shayad 30k"
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Approved ₹30,000", quote="abhi fix nahi, shayad 30k")
        ]
    )
    result = apply_evidence_gate(src, draft)
    assert result.confirmed == []
    assert result.unclear[0].reason == "UNCERTAINTY_IN_SOURCE_CLAUSE"


def test_indian_currency_pass() -> None:
    src = "max budget 1.5L hai for the responsive website"
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(
                text="Max budget Rs 1,50,000",
                quote="max budget 1.5L hai",
                claim_type="budget",
            )
        ]
    )
    result = apply_evidence_gate(src, draft)
    assert len(result.confirmed) == 1
    assert result.blocked_claims == []
    assert result.gate_stats is not None
    assert result.gate_stats.confirmed_verified_count == 1
    assert result.gate_stats.ungrounded_confirmed_count == 0


def test_unquoted_checklist_blocked() -> None:
    from checklist_validator import validate_checklist
    from schemas import ChecklistItem

    src = "need portfolio site with contact form"
    unquoted = DraftConfirmedItem.model_construct(text="SEO included", quote="")
    draft = LLMDraft.model_construct(
        confirmed=[unquoted],
        unclear=[],
        missing=[],
        checklist=[],
        questions=[],
    )
    result = apply_evidence_gate(src, draft)
    assert result.confirmed == []
    assert result.blocked_claims[0].reason == "MISSING_SOURCE_QUOTE"

    # Unbacked confirmed checklist default must also be downgraded.
    items, _warnings = validate_checklist(
        [ChecklistItem(id="chk_1", text="SEO included", status="confirmed")],
        result.confirmed,
    )
    assert items[0].status == "to_be_confirmed"


def test_freelancer_only_downgraded() -> None:
    from schemas import ClientMessage

    msgs = [
        ClientMessage(id="m001", sender="freelancer", speaker="Me", text="cost ₹15,000 for 5 pages"),
        ClientMessage(id="m002", sender="client", speaker="Rahul", text="Let me check with my partner"),
    ]
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(
                text="Approved cost ₹15,000",
                quote="cost ₹15,000 for 5 pages",
                source_msg_ids=["m001"],
            )
        ]
    )
    result = apply_evidence_gate("\n".join(m.text for m in msgs), draft, messages=msgs)
    assert result.confirmed == []
    assert result.unclear[0].reason == "FREELANCER_ONLY_ASSERTION"


def test_budget_contradiction() -> None:
    from conflicts import detect_conflicts
    from schemas import ClientMessage

    msgs = [
        ClientMessage(id="m001", sender="client", speaker="Rahul", text="budget is ₹20k"),
        ClientMessage(id="m002", sender="client", speaker="Rahul", text="actually make it ₹15k"),
    ]
    conflicts = detect_conflicts(msgs)
    assert len(conflicts) == 1
    assert conflicts[0].topic == "budget"
    assert conflicts[0].status == "superseded"
    assert conflicts[0].superseded_by == "m002"


def test_ios_unicode_and_provenance() -> None:
    from whatsapp_parser import parse_whatsapp_chat

    raw = "\u200e[20/12/2026, 9:41\u202fAM] Rahul: Need a gym website for ₹18k"
    parsed = parse_whatsapp_chat(raw)
    assert parsed.date_order == "DMY"
    assert parsed.messages[0].speaker == "Rahul"
    assert parsed.messages[0].role == "client"
    assert parsed.messages[0].timestamp == "2026-12-20 9:41 AM"
    assert parsed.messages[0].id == "m001"


def test_ratios_short_dates_and_version_tags_do_not_leak_numbers() -> None:
    from evidence_gate import _extract_canonical_numbers

    assert _extract_canonical_numbers("call at 5pm on 5th using v2 and 16/9 ratio") == set()
    assert _extract_canonical_numbers("Deadline 5/1") == set()
    assert _extract_canonical_numbers("Budget ₹1.5L and 20k") == {"150000", "20000"}


def test_benign_no_idioms_do_not_block_valid_deliverable() -> None:
    src = "Build a 5-page website and contact form with no bugs and no hidden fees."
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(text="Contact form", quote="contact form"),
            DraftConfirmedItem(text="5-page website", quote="5-page website"),
        ]
    )
    result = apply_evidence_gate(src, draft)
    assert [c.quote for c in result.confirmed] == ["contact form", "5-page website"]
    assert result.blocked_claims == []

    # Real negation right next to a deliverable must still be blocked.
    src_real = "Build a website, no contact form needed."
    draft_real = LLMDraft(confirmed=[DraftConfirmedItem(text="Contact form", quote="contact form")])
    res_real = apply_evidence_gate(src_real, draft_real)
    assert res_real.confirmed == []
    assert res_real.blocked_claims[0].reason == "NEGATION_IN_SOURCE_CLAUSE"


def test_terminal_punctuation_does_not_inherit_unrelated_exclusion_or_uncertainty():
    source = "Build a contact form. Budget ₹24k. No payment gateway. iOS is optional."
    draft = LLMDraft(confirmed=[
        DraftConfirmedItem(text="Build a contact form", quote="Build a contact form."),
        DraftConfirmedItem(text="Budget ₹24k", quote="Budget ₹24k."),
        DraftConfirmedItem(text="Exclude payment gateway", quote="No payment gateway.", polarity="negative", claim_type="exclusion"),
        DraftConfirmedItem(text="iOS is included", quote="iOS is optional."),
    ])
    result = apply_evidence_gate(source, draft)
    assert len(result.confirmed) == 3
    assert not result.blocked_claims
    assert len(result.unclear) == 1
    assert all(not c.needs_judge for c in result.confirmed)


def test_short_explicit_negative_evidence_is_valid_but_not_positive():
    source = "Deliver 100 edited photos. No video."
    draft = LLMDraft(confirmed=[
        DraftConfirmedItem(text="Exclude video", quote="No video", claim_type="exclusion", polarity="negative"),
        DraftConfirmedItem(text="Deliver video", quote="No video"),
    ])
    result = apply_evidence_gate(source, draft)
    assert [c.text for c in result.confirmed] == ["Exclude video"]
    assert len(result.blocked_claims) == 1


def test_trailing_period_quote_does_not_bleed_into_hedged_neighbor_sentence() -> None:
    src = (
        "Bhai ek modern website banwani hai apne streetwear brand ke liye. "
        "Clean design chahiye, product showcase page, WhatsApp order button, aur ek contact form. "
        "Maybe blog section bhi add kar dena agar time ho. "
        "Budget around ₹18k hai aur Diwali se pehle live chahiye."
    )
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(
                text="Modern website for streetwear brand",
                quote="Bhai ek modern website banwani hai apne streetwear brand ke liye.",
            ),
            DraftConfirmedItem(text="Contact form", quote="aur ek contact form."),
            DraftConfirmedItem(text="Blog section", quote="Maybe blog section bhi add kar dena agar time ho."),
            DraftConfirmedItem(text="Budget around 18k", quote="Budget around ₹18k hai"),
        ]
    )
    res = apply_evidence_gate(src, draft)
    assert [c.text for c in res.confirmed] == [
        "Modern website for streetwear brand",
        "Contact form",
    ]
    assert [u.text for u in res.unclear] == ["Blog section", "Budget around 18k"]
    assert all(u.reason == "UNCERTAINTY_IN_SOURCE_CLAUSE" for u in res.unclear)


def test_multicomma_quote_with_period_does_not_bleed_into_next_negated_sentence() -> None:
    src = (
        "Create a portfolio website for a photographer with 3 pages: Home, Gallery, Contact form. "
        "No login required and zero bugs expected."
    )
    draft = LLMDraft(
        confirmed=[
            DraftConfirmedItem(
                text="Portfolio website with Home, Gallery, and Contact form",
                quote="Create a portfolio website for a photographer with 3 pages: Home, Gallery, Contact form.",
            )
        ]
    )
    res = apply_evidence_gate(src, draft)
    assert len(res.confirmed) == 1
    assert res.blocked_claims == []


def test_bare_assent_quote_recovers_exact_supported_proposal():
    from schemas import ClientMessage
    msgs = [ClientMessage(id='m1', sender='freelancer', text='Include a contact form.'),
            ClientMessage(id='m2', sender='client', text='Yes, confirmed.')]
    draft = LLMDraft(confirmed=[DraftConfirmedItem(text='The client confirmed the inclusion of a contact form.', quote='Yes, confirmed.', source_msg_ids=['m2'])])
    result = apply_evidence_gate(' '.join(m.text for m in msgs), draft, messages=msgs)
    assert len(result.confirmed) == 1
    fact = result.confirmed[0]
    assert fact.quote == msgs[0].text
    assert fact.span.message_id == 'm1'
    assert fact.source_msg_ids == ['m1', 'm2']
    assert not fact.needs_judge


def test_bare_assent_cannot_reanchor_invented_detail():
    from schemas import ClientMessage
    msgs = [ClientMessage(id='m1', sender='freelancer', text='Include a contact form.'),
            ClientMessage(id='m2', sender='client', text='Yes, confirmed.')]
    draft = LLMDraft(confirmed=[DraftConfirmedItem(text='The client confirmed a contact form and Stripe integration.', quote='Yes, confirmed.', source_msg_ids=['m2'])])
    result = apply_evidence_gate(' '.join(m.text for m in msgs), draft, messages=msgs)
    assert all(x.span.message_id == 'm2' and x.needs_judge for x in result.confirmed)


def test_conditional_assent_cannot_reanchor_proposal():
    from schemas import ClientMessage
    msgs = [ClientMessage(id='m1', sender='freelancer', text='Include a contact form.'),
            ClientMessage(id='m2', sender='client', text='Yes, if time allows.')]
    draft = LLMDraft(confirmed=[DraftConfirmedItem(text='Include a contact form.', quote='Yes, if time allows.', source_msg_ids=['m2'])])
    result = apply_evidence_gate(' '.join(m.text for m in msgs), draft, messages=msgs)
    assert not result.confirmed
