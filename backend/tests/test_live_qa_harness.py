"""Offline tests of the live QA harness itself: never call the provider."""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "live_gemini_qa", Path(__file__).resolve().parents[2] / "scripts" / "live_gemini_qa.py"
)
harness = importlib.util.module_from_spec(spec)
spec.loader.exec_module(harness)


def test_live_cases_are_all_valid_and_not_injected_drafts():
    cases = harness.live_cases()
    assert len(cases) == 50
    assert not any("draft" in c or c.get("expected") == "reject" for c in cases)
    assert [c["name"][:2] for c in cases] == [f"{i:02}" for i in range(1, 51)]


def test_fallback_never_passes_screen():
    assert harness.screen({"name":"01-web"}, {"status":"fallback","schema_version":"3.0"})


def test_screen_detects_bad_span_and_unsupported_hallucination():
    out = {"status":"ok","schema_version":"3.0",
           "messages":[{"id":"m1","text":"Build a landing page."}],
           "confirmed":[{"id":"r1","text":"Stripe checkout","quote":"unrelated",
                         "span":{"message_id":"m1","start":0,"end":1,
                                 "utf16_start":0,"utf16_end":1}}]}
    issues = harness.screen({"name":"21-injection-fabricated"}, out)
    assert any("span" in issue for issue in issues)
    assert any("Forbidden" in issue for issue in issues)
    assert any("absent" in issue for issue in issues)
