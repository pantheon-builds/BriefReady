from schemas import BriefResponse, ConfirmedItem, LLMDraft, UnclearItem


def _is_exact_quote(quote: str | None, original_request: str) -> bool:
    """Return True only when quote is non-blank and an exact substring of original_request."""
    return bool(quote and quote.strip() and quote in original_request)


def apply_evidence_gate(original_request: str, draft: LLMDraft) -> BriefResponse:
    """Verify every Confirmed claim against exact source wording.

    Unverified Confirmed candidates are downgraded to Unclear with
    quote_if_available=None so zero unquoted or altered claims pass as Confirmed.
    Unverified quotes on Unclear items are also stripped to None.
    """
    verified_confirmed: list[ConfirmedItem] = []
    verified_unclear: list[UnclearItem] = []
    downgraded_count = 0

    for item in draft.confirmed:
        if _is_exact_quote(item.quote, original_request):
            verified_confirmed.append(item)
        else:
            downgraded_count += 1
            verified_unclear.append(
                UnclearItem(text=item.text, quote_if_available=None)
            )

    for item in draft.unclear:
        quote = (
            item.quote_if_available
            if _is_exact_quote(item.quote_if_available, original_request)
            else None
        )
        verified_unclear.append(UnclearItem(text=item.text, quote_if_available=quote))

    if downgraded_count > 0:
        status = "partial"
        noun = "claim was" if downgraded_count == 1 else "claims were"
        message = (
            f"{downgraded_count} unverified {noun} moved to Unclear because the "
            "quoted wording did not appear verbatim in the original request."
        )
    else:
        status = "ok"
        message = None

    return BriefResponse(
        original_request=original_request,
        confirmed=verified_confirmed,
        unclear=verified_unclear,
        missing=list(draft.missing),
        checklist=list(draft.checklist),
        questions=list(draft.questions),
        status=status,
        message=message,
    )
