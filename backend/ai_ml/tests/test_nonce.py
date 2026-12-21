import re
import pytest

from ai_ml.nonce_guard import create_nonce, guard_client_message


def test_nonce_is_16_hex_chars():
    assert re.fullmatch(r"[0-9a-f]{16}", create_nonce())


def test_nonce_changes_between_requests():
    assert create_nonce() != create_nonce()


def test_guard_rejects_short_message():
    with pytest.raises(ValueError):
        guard_client_message("short")


def test_guard_rejects_overlong_message():
    with pytest.raises(ValueError):
        guard_client_message("x" * 8001)


def test_guard_contains_untrusted_boundary():
    message = "Build a website quickly please"
    result = guard_client_message(message)
    assert result.nonce in result.framed_message
    assert message in result.framed_message
    assert "untrusted client-provided data" in result.framed_message
