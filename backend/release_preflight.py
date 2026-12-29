"""Hosted startup configuration guard. Never contacts Gemini or prints secrets.

The normal local application still supports missing-key safe fallback. Hosted
startup must explicitly pass these configuration checks before serving traffic.
"""
import ipaddress
import os
import sys
from urllib.parse import urlsplit

from config import Settings, get_settings


def _valid_https_origin(raw: str) -> bool:
    try:
        url = urlsplit(raw)
        host = (url.hostname or "").lower()
        if not (url.scheme == "https" and host and "." in host
                and not url.username and not url.password
                and not url.path and not url.query and not url.fragment
                and raw == f"https://{url.netloc}" and not raw.endswith(":443")):
            return False
        _ = url.port  # validate port syntax
        if host.split(".")[-1] in {"localhost", "local", "internal", "test", "invalid"}:
            return False
        try:
            ipaddress.ip_address(host)
            return False
        except ValueError:
            return not any(c.isspace() for c in host) and "*" not in host
    except (TypeError, ValueError):
        return False


def validate(settings: Settings, env: dict[str, str]) -> list[str]:
    issues = []
    if not settings.is_production:
        issues.append("Set APP_ENV=production.")
    if not settings.cors_origin_list or any(not _valid_https_origin(x) for x in settings.cors_origin_list):
        issues.append("CORS_ORIGINS must contain exact public HTTPS frontend origins, without wildcards, paths, localhost or trailing slashes.")
    key = settings.gemini_api_key.strip()
    if not key or key.casefold() in {"your-gemini-api-key-here", "your_api_key_here", "changeme", "replace_me", "placeholder"}:
        issues.append("Set a real GEMINI_API_KEY in backend-only host secrets.")
    if not env.get("GEMINI_MODEL", "").strip():
        issues.append("Set GEMINI_MODEL explicitly to the model verified by live QA.")
    try:
        port = int(env.get("PORT", ""))
        if not 1 <= port <= 65535:
            raise ValueError
    except ValueError:
        issues.append("PORT must be a valid hosting-assigned TCP port.")
    if "*" in env.get("FORWARDED_ALLOW_IPS", "").split(",") or any(
        item.strip() == "*" for item in env.get("FORWARDED_ALLOW_IPS", "").split(",")
    ):
        issues.append("Do not use wildcard FORWARDED_ALLOW_IPS; verify and configure trusted ingress addresses only.")
    # Worst case: Retry-After can be as long as the retry timeout, plus judge.
    budget = settings.llm_timeout_seconds + settings.llm_max_retries * (
        max(settings.llm_retry_backoff_seconds, settings.llm_retry_timeout_seconds)
        + settings.llm_retry_timeout_seconds
    ) + 6
    if settings.llm_max_retries > 1 or budget >= 40:
        issues.append("Keep retry count at 0 or 1 and worst-case extraction budget below the frontend's 40-second timeout.")
    return issues


def main() -> int:
    try:
        issues = validate(get_settings(), dict(os.environ))
    except Exception:
        # Settings parsing can include values in errors; never print exceptions.
        print("Hosted backend configuration blocked: invalid environment setting.", file=sys.stderr)
        return 1
    if issues:
        print("Hosted backend configuration blocked:\n- " + "\n- ".join(issues), file=sys.stderr)
        return 1
    print("Hosted backend configuration passed (key presence only; no Gemini request).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
