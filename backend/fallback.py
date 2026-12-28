from schemas import (
    BriefResponse,
    ChecklistItem,
    ClientMessage,
    GateStats,
    MissingItem,
    QuestionItem,
    ReadinessAssessment,
)

DEFAULT_FALLBACK_MESSAGE = (
    "Automated extraction is temporarily unavailable. "
    "No unverified claims were marked Confirmed. Review your original request and retry."
)


def build_fallback_response(
    original_request: str,
    message: str = DEFAULT_FALLBACK_MESSAGE,
    *,
    messages: list[ClientMessage] | None = None,
) -> BriefResponse:
    """Return a deterministic, schema-valid response with zero Confirmed claims."""
    resolved_messages = messages or [
        ClientMessage(id="msg_1", sender="client", text=original_request)
    ]
    return BriefResponse(
        original_request=original_request,
        messages=resolved_messages,
        confirmed=[],
        unclear=[],
        missing=[
            MissingItem(id="mis_1", decision="Core scope, deliverables, and page/feature count."),
            MissingItem(id="mis_2", decision="Target deadline, budget range, and acceptance criteria."),
        ],
        checklist=[
            ChecklistItem(
                id="chk_1",
                text="Confirm exact scope and deliverables with the client",
                status="to_be_confirmed",
            ),
            ChecklistItem(
                id="chk_2",
                text="Confirm timeline, content ownership, and budget",
                status="to_be_confirmed",
            ),
        ],
        questions=[
            QuestionItem(
                id="q_1",
                question="What exact deliverables or features are required for this project?",
                priority="blocker",
            ),
            QuestionItem(
                id="q_2",
                question="What is your target launch date or deadline?",
                priority="blocker",
            ),
            QuestionItem(
                id="q_3",
                question="What budget range and key constraints should we plan around?",
                priority="high",
            ),
        ],
        conflicts=[],
        blocked_claims=[],
        gate_stats=GateStats(
            confirmed_verified_count=0,
            ungrounded_confirmed_count=0,
            blocked_claims_count=0,
        ),
        warnings=["Extraction fell back to a safe template; manual verification required."],
        status="fallback",
        message=message,
        readiness=ReadinessAssessment(
            score=0,
            label="needs_clarification",
            validated_fields=[],
            open_fields=["scope", "deliverables", "timeline", "budget", "acceptance_criteria"],
            blockers=[
                "Automated extraction was unavailable; review the original request manually.",
                "Confirm the exact deliverables or feature list.",
                "Confirm the target deadline and budget.",
            ],
            scoring="fallback mode; no validated facts available",
        ),
    )
