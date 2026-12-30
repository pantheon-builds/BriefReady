import pytest

from config import Settings
from release_preflight import validate

ENV = {"PORT": "8000", "GEMINI_MODEL": "synthetic-model"}
GOOD = Settings(app_env="production", cors_origins="https://briefready.example.com",
                gemini_api_key="synthetic-present-key")


def test_valid_hosted_config():
    assert validate(GOOD, ENV) == []


@pytest.mark.parametrize("origin", ["*", "http://app.example.com", "https://localhost",
                                    "https://127.0.0.1", "https://app.example.com/",
                                    "https://app.example.com/path", "https://u:p@app.example.com",
                                    "https://app.example.com?x=1", "https://*.vercel.app",
                                    "https://app.example.com, http://localhost:3000"])
def test_invalid_production_origin(origin):
    assert validate(GOOD.model_copy(update={"cors_origins": origin}), ENV)


@pytest.mark.parametrize("key", ["", "  ", "your-gemini-api-key-here", "placeholder"])
def test_missing_or_placeholder_key(key):
    assert validate(GOOD.model_copy(update={"gemini_api_key": key}), ENV)


def test_required_runtime_settings():
    assert validate(GOOD, {})
    assert validate(GOOD, {**ENV, "PORT": "65536"})
    assert validate(GOOD, {**ENV, "FORWARDED_ALLOW_IPS": "127.0.0.1, *"})
    assert validate(GOOD.model_copy(update={"app_env": "development"}), ENV)
    assert validate(GOOD.model_copy(update={"llm_max_retries": 2}), ENV)
    assert validate(GOOD.model_copy(update={"llm_timeout_seconds": 40}), ENV)
