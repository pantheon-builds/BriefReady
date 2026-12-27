from ai_ml.evaluation.evaluator import run_input_safety_checks


def test_all_offline_evaluation_inputs_pass_safety_checks():
    result = run_input_safety_checks()
    assert result["total"] == 37
    assert result["passed"] == 37
    assert result["failed"] == []
