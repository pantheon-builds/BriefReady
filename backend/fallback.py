from schemas import BriefResponse, ChecklistItem, MissingItem, QuestionItem

DEFAULT_FALLBACK_MESSAGE = (
    "Automated extraction is temporarily unavailable. "
    "No unverified claims were marked Confirmed. Review your original request and retry."
)


def build_fallback_response(
    original_request: str,
    message: str = DEFAULT_FALLBACK_MESSAGE,
) -> BriefResponse:
    """Return a deterministic, schema-valid response with zero Confirmed claims."""
    return BriefResponse(
        original_request=original_request,
        confirmed=[],
        unclear=[],
        missing=[
            MissingItem(decision="Core scope, deliverables, and page/feature count."),
            MissingItem(decision="Target deadline, budget range, and acceptance criteria."),
        ],
        checklist=[
            ChecklistItem(
                text="Confirm exact scope and deliverables with the client",
                status="to_be_confirmed",
            ),
            ChecklistItem(
                text="Confirm timeline, content ownership, and budget",
                status="to_be_confirmed",
            ),
        ],
        questions=[
            QuestionItem(
                question="What exact deliverables or features are required for this project?",
                priority="blocker",
            ),
            QuestionItem(
                question="What is your target launch date or deadline?",
                priority="blocker",
            ),
            QuestionItem(
                question="What budget range and key constraints should we plan around?",
                priority="high",
            ),
        ],
        status="fallback",
        message=message,
    )
