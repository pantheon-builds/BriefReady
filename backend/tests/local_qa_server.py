"""Loopback-only test server: actual FastAPI with one deterministic synthetic draft.
Never use this file as a production entry point. Other prompts use real missing-key fallback.
"""
import json
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["GEMINI_API_KEY"] = ""
os.environ["CORS_ORIGINS"] = "http://127.0.0.1:3017"
import main
import llm_adapter
from config import Settings

original = main.extract_brief


def qa_extract(text, settings, *, messages, rubric_override=None):
    if "QA fixture" not in text:
        return original(text, settings, messages=messages, rubric_override=rubric_override)
    draft = {
        "project_title": "Local QA website",
        "confirmed": [
            {"text": "Build a contact form", "quote": "Build a contact form.", "source_msg_ids":[messages[0].id]},
        ],
        "checklist": [{"text":"Build contact form","status":"confirmed"}],
        "questions": [{"question":"What is the launch date?","priority":"blocker"}],
    }
    return llm_adapter.extract_brief(text, Settings(gemini_api_key="test-only"), messages=messages,
        rubric_override=rubric_override, caller=lambda *_:json.dumps(draft))


main.extract_brief = qa_extract
app = main.app

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8765)
