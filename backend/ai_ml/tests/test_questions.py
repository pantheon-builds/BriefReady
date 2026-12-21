from ai_ml.question_tuning import tune_questions


def test_questions_sorted_and_deduplicated():
    draft = {"questions": [
        {"priority": "low", "question": "When do you need it?"},
        {"priority": "blocker", "question": "Which pages are required?"},
        {"priority": "blocker", "question": "Which pages are required?"},
        {"priority": "high", "question": "What is your budget?"},
    ]}
    result = tune_questions(draft)
    assert len(result) == 3
    assert result[0]["priority"] == "blocker"
    assert result[1]["priority"] == "high"


def test_unknown_priority_defaults_to_medium():
    result = tune_questions({"questions": [{"priority": "urgent", "question": "Clarify scope?"}]})
    assert result == [{"priority": "medium", "question": "Clarify scope?"}]
