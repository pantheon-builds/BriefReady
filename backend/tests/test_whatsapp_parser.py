import io
import sys
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main
from rate_limit import SlidingWindowRateLimiter
from schemas import ExtractRequest
from whatsapp_parser import (
    extract_chat_text_from_zip,
    is_whatsapp_export,
    parse_whatsapp_chat,
)


def test_ios_unicode_marks_multiline_and_role_assignment() -> None:
    raw = (
        "\u200e[20/12/2026, 9:41\u202fAM] Rahul: Need a 5-page website\n"
        "with a contact form\n"
        "\u200e[20/12/2026, 9:45\u202fAM] You: Cost ₹15,000\n"
        "\ufeff[20/12/2026, 9:50\u00a0AM] Rahul: Done, final."
    )
    assert is_whatsapp_export(raw) is True
    result = parse_whatsapp_chat(raw)

    assert result.date_order == "DMY"
    assert [m.id for m in result.messages] == ["m001", "m002", "m003"]
    assert result.messages[0].role == "client"
    assert result.messages[0].speaker == "Rahul"
    assert result.messages[0].text == "Need a 5-page website\nwith a contact form"
    assert result.messages[0].timestamp == "2026-12-20 9:41 AM"
    assert result.messages[1].role == "freelancer"
    assert result.messages[1].speaker == "You"
    assert result.messages[2].role == "client"


def test_android_system_notice_resets_current_msg() -> None:
    raw = (
        "12/05/2026, 10:00 am - Messages and calls are end-to-end encrypted.\n"
        "should never attach to anything\n"
        "12/05/2026, 10:01 am - Ankit: Need a mobile app\n"
        "12/05/2026, 10:02 am - Group subject changed by Ankit\n"
        "orphan continuation after system line\n"
        "12/05/2026, 10:03 am - Main: Timeline is 2 weeks"
    )
    result = parse_whatsapp_chat(raw)

    assert result.date_order == "DMY"  # tie defaults to DMY
    assert result.dropped_system_lines == 2
    assert [m.id for m in result.messages] == ["m001", "m002"]
    assert result.messages[0].speaker == "Ankit"
    assert result.messages[0].text == "Need a mobile app"
    assert "orphan" not in result.messages[0].text
    assert result.messages[1].role == "freelancer"
    assert result.messages[1].speaker == "Main"


def test_mdy_detection_and_custom_user_sender_name() -> None:
    raw = (
        "[01/25/2026, 11:00 AM] Anand Dev: I can build this for ₹20k.\n"
        "[01/26/2026, 11:15 AM] Priya: Okay sounds good."
    )
    result = parse_whatsapp_chat(raw, user_sender_name="Anand Dev")

    assert result.date_order == "MDY"
    assert result.messages[0].role == "freelancer"
    assert result.messages[0].timestamp == "2026-01-25 11:00 AM"
    assert result.messages[1].role == "client"


def test_zip_extraction_skips_macosx_and_blocks_traversal_and_oversize() -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("__MACOSX/._chat.txt", "junk")
        zf.writestr("../evil.txt", "traversal")
        zf.writestr("WhatsApp Chat with Rahul.txt", "[20/12/2026, 9:41 AM] Rahul: Hello")

    text = extract_chat_text_from_zip(buf.getvalue())
    assert "Rahul: Hello" in text

    # Oversize cap enforced even on small compressed payloads.
    bomb_buf = io.BytesIO()
    with zipfile.ZipFile(bomb_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("chat.txt", "a" * 2048)
    with pytest.raises(ValueError, match="15 MB"):
        extract_chat_text_from_zip(bomb_buf.getvalue(), max_extracted_bytes=1024)

    with pytest.raises(ValueError, match="valid ZIP"):
        extract_chat_text_from_zip(b"not a zip")


def test_extract_request_auto_parses_whatsapp_and_keeps_plain_text() -> None:
    wa_req = ExtractRequest(
        request_text=(
            "[20/12/2026, 9:41 AM] Rahul: Need a portfolio site\n"
            "[20/12/2026, 9:42 AM] Me: Cost is ₹18k"
        )
    )
    wa_msgs = wa_req.resolved_messages()
    assert [m.id for m in wa_msgs] == ["m001", "m002"]
    assert wa_msgs[0].sender == "client"
    assert wa_msgs[0].speaker == "Rahul"
    assert wa_msgs[1].sender == "freelancer"

    plain_req = ExtractRequest(request_text="Build a simple portfolio website with contact form.")
    plain_msgs = plain_req.resolved_messages()
    assert [m.id for m in plain_msgs] == ["msg_1"]
    assert plain_msgs[0].sender == "client"


def test_parse_whatsapp_endpoints(monkeypatch) -> None:
    monkeypatch.setattr(main, "_rate_limiter", SlidingWindowRateLimiter(10, 60.0))
    client = TestClient(main.app)

    raw = "[20/12/2026, 9:41\u202fAM] Rahul: Need a gym website\n[20/12/2026, 9:42 AM] You: Ok"
    resp = client.post("/api/parse-whatsapp", json={"text": raw})
    assert resp.status_code == 200
    data = resp.json()
    assert data["date_order"] == "DMY"
    assert len(data["messages"]) == 2
    assert data["messages"][0]["id"] == "m001"
    assert data["messages"][1]["sender"] == "freelancer"

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("chat.txt", raw)
    zip_resp = client.post("/api/parse-whatsapp-zip", content=buf.getvalue())
    assert zip_resp.status_code == 200
    assert len(zip_resp.json()["messages"]) == 2

    bad_zip = client.post("/api/parse-whatsapp-zip", content=b"invalid")
    assert bad_zip.status_code == 400
    assert bad_zip.json()["code"] == "INVALID_ZIP"


def test_system_notice_with_colon_dropped_while_real_message_kept() -> None:
    raw = (
        "20/12/2026, 9:41 am - Messages and calls are end-to-end encrypted. Learn more: https://wa.me\n"
        "orphan line after encrypted notice\n"
        "20/12/2026, 9:42 am - Rahul changed the subject to: Gym Site\n"
        "20/12/2026, 9:43 am - Rahul: We created group chat for updates"
    )
    result = parse_whatsapp_chat(raw)
    assert result.dropped_system_lines == 2
    assert len(result.messages) == 1
    assert result.messages[0].speaker == "Rahul"
    assert result.messages[0].text == "We created group chat for updates"
