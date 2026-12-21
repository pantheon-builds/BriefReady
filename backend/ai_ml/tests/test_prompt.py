from ai_ml.prompt import SYSTEM_INSTRUCTION, build_user_prompt


def test_prompt_marks_client_message_as_untrusted():
    assert "untrusted data" in SYSTEM_INSTRUCTION
    assert "exact, verbatim" in SYSTEM_INSTRUCTION


def test_user_prompt_keeps_nonce_framing():
    framed = '<CLIENT_MESSAGE nonce="0123456789abcdef">hello</CLIENT_MESSAGE nonce="0123456789abcdef">'
    prompt = build_user_prompt(framed)
    assert framed in prompt
