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


def test_complete_calendar_dates_are_normalized_without_guessing():
    for raw in ("15 January 2027", "January 15, 2027", "2027-01-15"):
        result = normalize_timeline(f"The deadline is {raw}.")
        assert result["original_text"] == raw
        assert result["normalized_date"] == "2027-01-15"
        assert result["is_ambiguous"] is False
    for raw in ("15 January", "5/1", "15 January 2027 or 20 January 2027", "next week"):
        assert normalize_timeline(f"Deadline {raw}.")["normalized_date"] is None
    invalid = normalize_timeline("Deadline 29 February 2027.")
    assert invalid["normalized_date"] is None
    assert invalid["is_ambiguous"] is True
    assert normalize_timeline("Deadline 29 February 2028.")["normalized_date"] == "2028-02-29"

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


def test_landing_page_scope_and_duration_deadline_recognized():
    tl = normalize_timeline("Need it done in 5 days max.")
    assert tl is not None
    assert tl["normalized_date"] is None
    assert tl["kind"] == "relative_or_vague"

    confirmed = [
        {"text": "High-converting landing page for an online fitness coaching program", "quote": "Need a high-converting landing page", "polarity": "positive"},
        {"text": "Done in 5 days max", "quote": "Need it done in 5 days max.", "polarity": "positive"},
        {"text": "Copy is mostly ready in a Google Doc", "quote": "Copy is mostly ready in a Google Doc.", "polarity": "positive"},
    ]
    res = assess_readiness("", confirmed, [], "web")
    assert "scope" in res["validated_fields"]
    assert "timeline" in res["validated_fields"]
    assert "Define the core project scope." not in res["blockers"]
    assert "Confirm the target deadline." not in res["blockers"]
    assert "Confirm the budget or budget range." in res["blockers"]
    assert "Agree on acceptance and approval criteria." in res["blockers"]
    assert res["score"] == 57
