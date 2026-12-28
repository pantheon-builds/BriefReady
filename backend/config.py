import os
from functools import lru_cache

from dotenv import load_dotenv
from pydantic import BaseModel, Field

load_dotenv()


def _parse_optional_int(value: str | None) -> int | None:
    if value is None or not value.strip():
        return None
    return int(value)


class Settings(BaseModel):
    app_env: str = "development"
    log_level: str = "INFO"

    # Comma-separated list of allowed frontend origins (no wildcard in production).
    cors_origins: str = "http://localhost:3000"

    # LLM runtime configuration (never log gemini_api_key).
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_temperature: float = Field(default=0.1, ge=0.0, le=2.0)
    gemini_max_output_tokens: int = Field(default=4096, ge=1)
    gemini_thinking_budget: int | None = None

    # Timeout and retry budget (~18.5s worst-case model call time).
    llm_timeout_seconds: float = Field(default=12.0, gt=0.0)
    llm_max_retries: int = Field(default=1, ge=0, le=3)
    llm_retry_backoff_seconds: float = Field(default=0.5, ge=0.0)
    llm_retry_timeout_seconds: float = Field(default=6.0, gt=0.0)

    # Single-worker request protection (returns HTTP 429 RATE_LIMITED when exceeded).
    rate_limit_requests: int = Field(default=10, ge=1)
    rate_limit_window_seconds: int = Field(default=60, ge=1)
    rate_limit_daily_per_ip: int = Field(default=60, ge=1)
    rate_limit_global_daily: int = Field(default=500, ge=1)
    max_concurrent_extractions: int = Field(default=4, ge=1)

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().casefold() == "production"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    app_env = os.getenv("APP_ENV") or os.getenv("ENVIRONMENT") or "development"
    return Settings(
        app_env=app_env,
        log_level=os.getenv("LOG_LEVEL", "INFO"),
        cors_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000"),
        gemini_api_key=os.getenv("GEMINI_API_KEY", ""),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
        gemini_temperature=float(os.getenv("GEMINI_TEMPERATURE", "0.1")),
        gemini_max_output_tokens=int(os.getenv("GEMINI_MAX_OUTPUT_TOKENS", "4096")),
        gemini_thinking_budget=_parse_optional_int(os.getenv("GEMINI_THINKING_BUDGET", "")),
        llm_timeout_seconds=float(os.getenv("LLM_TIMEOUT_SECONDS", "12.0")),
        llm_max_retries=int(os.getenv("LLM_MAX_RETRIES", "1")),
        llm_retry_backoff_seconds=float(os.getenv("LLM_RETRY_BACKOFF_SECONDS", "0.5")),
        llm_retry_timeout_seconds=float(os.getenv("LLM_RETRY_TIMEOUT_SECONDS", "6.0")),
        rate_limit_requests=int(os.getenv("RATE_LIMIT_REQUESTS", "10")),
        rate_limit_window_seconds=int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "60")),
        rate_limit_daily_per_ip=int(os.getenv("RATE_LIMIT_DAILY_PER_IP", "60")),
        rate_limit_global_daily=int(os.getenv("RATE_LIMIT_GLOBAL_DAILY", "500")),
        max_concurrent_extractions=int(os.getenv("MAX_CONCURRENT_EXTRACTIONS", "4")),
    )

