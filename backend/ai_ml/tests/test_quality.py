from ai_ml.quality import classify_project, normalize_budget, normalize_timeline, assess_readiness
from ai_ml.question_tuning import tune_questions

def test_classification_keeps_mixed_unknown():
    assert classify_project("Need a website and Android app")["category"] == "unknown"
    assert classify_project("Need a website")["category"] == "web"

def test_budget_preserves_approximation_and_currency():
    result = normalize_budget("Budget around ₹18k")
    assert result["amount"] == 18000
    assert result["currency"] == "INR"
    assert result["is_approximate"] is True
    assert result["original_text"] == "₹18k"

def test_budget_with_currency_after_amount():
    result = normalize_budget("Budget 40000 INR")
    assert result["amount"] == 40000

def test_relative_deadline_is_not_invented_as_date():
    result = normalize_timeline("Need it live before Diwali")
    assert result["normalized_date"] is None
    assert result["is_ambiguous"] is True

def test_ambiguous_numeric_date_is_not_normalized():
    result = normalize_timeline("Deadline 5/1")
    assert result["normalized_date"] is None

def test_readiness_is_deterministic_and_reports_blockers():
    a = assess_readiness("Build a website", [], [], "web")
    b = assess_readiness("Build a website", [], [], "web")
    assert a == b
    assert "Confirm the target deadline." in a["blockers"]


def test_readiness_caps_score_while_blockers_remain_and_handles_saas_workflows():
    text = (
        "Build a SaaS platform with admin and customer roles, login workflow, "
        "Stripe API integration, security compliance, and acceptance criteria."
    )
    result = assess_readiness(
        text,
        [{"text": text, "quote": text, "polarity": "positive"}],
        [],
        "saas",
    )
    assert "core_workflows" in result["validated_fields"]
    assert result["blockers"]
    assert result["score"] <= 69
    assert result["label"] == "needs_clarification"


def test_readiness_ignores_unconfirmed_and_excluded_raw_text():
    raw = "Maybe build a website with Stripe payment gateway and ₹20k budget, NOT a mobile app."
    result = assess_readiness(
        raw,
        [{"text": "Not a mobile app", "quote": "NOT a mobile app", "polarity": "negative", "claim_type": "exclusion"}],
        [],
        "web",
    )
    assert result["score"] == 0
    assert result["validated_fields"] == []
    assert "Confirm the budget or budget range." in result["blockers"]
    assert "Define the core project scope." in result["blockers"]


def test_classification_uses_word_boundaries():
    assert classify_project("We want an opposite approach with no composite graphics")["category"] == "unknown"

def test_question_deduplication_and_priority():
    result = tune_questions({"questions":[
        {"question":"What is the deadline?","priority":"high"},
        {"question":"what is the deadline?","priority":"blocker"},
        {"question":"What is the budget?","priority":"blocker"}]}, limit=5)
    assert len(result) == 2
    assert result[0]["question"] == "What is the budget?"
