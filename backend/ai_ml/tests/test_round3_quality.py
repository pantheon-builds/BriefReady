from ai_ml.evaluation.evaluator import run_quality_checks
from ai_ml.prompt import SYSTEM_INSTRUCTION
from ai_ml.quality import assess_readiness, classify_project


def test_all_four_project_classifications_and_mixed_request():
    assert classify_project("Build a website") ["category"] == "web"
    assert classify_project("Create an Android app") ["category"] == "mobile"
    assert classify_project("Create a brand identity") ["category"] == "branding"
    assert classify_project("Build a multi-tenant SaaS dashboard") ["category"] == "saas"
    mixed = classify_project("Build a website and Android app")
    assert mixed["category"] == "unknown"
    assert mixed["requires_user_confirmation"] is True


def test_extraction_prompt_separates_tentative_conditional_and_excluded_scope():
    for term in ("tentative", "conditional", "excluded", "suggestions", "client will provide"):
        assert term.casefold() in SYSTEM_INSTRUCTION.casefold()


def test_hinglish_and_contradictory_instructions_are_explicitly_supported():
    assert classify_project("Bhai ek website chahiye") ["category"] == "web"
    assert "Hinglish" in SYSTEM_INSTRUCTION
    assert "unresolved" in SYSTEM_INSTRUCTION
    assert "corrections" in SYSTEM_INSTRUCTION


def test_readiness_includes_unresolved_conflicts_as_blockers():
    result = assess_readiness(
        "Build a website", [], [], "web", unresolved_conflicts=2
    )
    assert result["unresolved_conflict_count"] == 2
    assert any("2 unresolved" in blocker for blocker in result["blockers"])
    assert result["score"] <= 69
    assert result["label"] == "needs_clarification"


def test_offline_round3_evaluator_passes():
    result = run_quality_checks()
    assert result["failed"] == []
    assert result["passed"] == result["total"]
