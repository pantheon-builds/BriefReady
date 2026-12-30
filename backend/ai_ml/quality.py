"""Deterministic project classification, normalization and readiness assessment.

All outputs are derived from source text or evidence-gated fields. This module
never promotes model suggestions or inferred details to confirmed facts.
"""
from __future__ import annotations

import re
from typing import Any

from ai_ml.rubrics import CATEGORY_RUBRICS

CATEGORY_TERMS: dict[str, tuple[str, ...]] = {
    "web": (
        r"\bwebsite\b", r"\bweb app\b", r"\bweb application\b", r"\blanding page\b",
        r"\bwebpage\b", r"\bsite\b", r"\be-?commerce\b", r"\bonline store\b", r"\bportal\b",
    ),
    "mobile": (r"\bmobile app\b", r"\bandroid app\b", r"\bios app\b", r"\biphone app\b", r"\bandroid\b", r"\bios\b"),
    "branding": (r"\bbranding\b", r"\bbrand identity\b", r"\blogo\b", r"\bbrand guidelines\b", r"\bvisual identity\b"),
    "saas": (r"\bsaas\b", r"\bsubscription platform\b", r"\bmulti-tenant\b", r"\btenant\b", r"\bdashboard platform\b"),
}
_CATEGORY_NEGATION_RE = re.compile(
    r"(?i)\b(?:not|no|never|without|exclude|skip|nahi|nahin|nhi|nai|mat|mana|bina)\b"
)
_PROVIDED_LOGO_RE = re.compile(
    r"(?i)\b(?:will\s+)?(?:provide|share|send|supply|give|already\s+have)\s+(?:our\s+|the\s+|a\s+)?logo\b"
)
CATEGORY_LABELS = {
    "web": "Web",
    "mobile": "Mobile",
    "branding": "Branding",
    "saas": "SaaS",
    "unknown": "Unknown / mixed",
}

BLOCKER_SCORE_CAP = 69


def classify_project(source: str, override: str | None = None) -> dict[str, Any]:
    # Ignore negated sentences ("NOT a mobile app", "website abhi nahi") and client-provided logos.
    positive_sentences = [
        sent.strip()
        for sent in re.split(r"[.;!?\n]+", source)
        if sent.strip() and not _CATEGORY_NEGATION_RE.search(sent)
    ]
    cleaned = _PROVIDED_LOGO_RE.sub(" ", " ".join(positive_sentences)).casefold()
    hits = [
        key
        for key, patterns in CATEGORY_TERMS.items()
        if any(re.search(pattern, cleaned) for pattern in patterns)
    ]
    if override and override in CATEGORY_LABELS:
        return {
            "category": override,
            "label": CATEGORY_LABELS[override],
            "matched_categories": hits,
            "requires_user_confirmation": override == "unknown",
        }
    category = hits[0] if len(hits) == 1 else "unknown"
    return {
        "category": category,
        "label": CATEGORY_LABELS[category],
        "matched_categories": hits,
        "requires_user_confirmation": category == "unknown",
    }


def normalize_budget(source: str) -> dict[str, Any] | None:
    # Keep original wording; numeric normalization is deliberately conservative.
    pattern = re.compile(
        r"(?i)(?:₹|rs\.?\s*|inr\s*)\s*"
        r"(\d[\d,]*(?:\.\d+)?)\s*(cr|crore|crores|lakh|lakhs|lac|lacs|l|k)?"
        r"(?:\s*(?:-|to)\s*(?:₹|rs\.?\s*|inr\s*)?"
        r"(\d[\d,]*(?:\.\d+)?)\s*(cr|crore|crores|lakh|lakhs|lac|lacs|l|k)?)?"
        r"|(?i:(?<![\w])\d[\d,]*(?:\.\d+)?\s*(?:inr|rupees))"
    )
    match = pattern.search(source)
    if not match:
        # Handle currency-less shorthand preceded by "budget" (e.g. "Budget 1.5L hai").
        bare = re.search(
            r"(?i)\bbudget\s+(?:is\s+|around\s+|approx(?:imately)?\s+|about\s+|roughly\s+)?"
            r"(\d[\d,]*(?:\.\d+)?)\s*(cr|crore|crores|lakh|lakhs|lac|lacs|l|k)\b",
            source,
        )
        if not bare:
            return None
        val = float(bare.group(1).replace(",", ""))
        unit = bare.group(2).casefold()
        mult = 1000 if unit == "k" else 100000 if unit in {"l", "lakh", "lakhs", "lac", "lacs"} else 10000000
        approximate = bool(re.search(r"(?i)around|approx|approximately|about|roughly", bare.group(0)))
        return {
            "original_text": f"{bare.group(1)}{bare.group(2)}",
            "currency": "INR",
            "amount": round(val * mult, 2),
            "range": None,
            "is_range": False,
            "is_approximate": approximate,
            "precision": "approximate" if approximate else "stated",
        }
    raw = match.group(0)
    if match.group(1):
        low = float(match.group(1).replace(",", ""))
        unit = (match.group(2) or "").casefold()
        multiplier = (
            1000
            if unit == "k"
            else 100000
            if unit in {"l", "lakh", "lakhs", "lac", "lacs"}
            else 10000000
            if unit in {"cr", "crore", "crores"}
            else 1
        )
        low = round(low * multiplier, 2)
        high = None
        if match.group(3):
            high = float(match.group(3).replace(",", ""))
            high_unit = (match.group(4) or unit).casefold()
            high_mult = (
                1000
                if high_unit == "k"
                else 100000
                if high_unit in {"l", "lakh", "lakhs", "lac", "lacs"}
                else 10000000
                if high_unit in {"cr", "crore", "crores"}
                else 1
            )
            high = round(high * high_mult, 2)
        amount = low if high is None else None
        value_range = [low, high] if high is not None else None
    else:
        amount_match = re.match(r"[\d,]+(?:\.\d+)?", raw)
        amount = float(amount_match.group(0).replace(",", ""))
        value_range = None
    approximate = bool(
        re.search(
            r"(?i)around|approx|approximately|about|roughly|rough budget",
            source[max(0, match.start() - 35) : match.start()],
        )
    )
    return {
        "original_text": raw,
        "currency": "INR",
        "amount": amount,
        "range": value_range,
        "is_range": value_range is not None,
        "is_approximate": approximate,
        "precision": "approximate" if approximate else "stated",
    }


def normalize_timeline(source: str) -> dict[str, Any] | None:
    # Do not interpret ambiguous numeric dates or relative phrases as calendar dates.
    patterns = [
        r"(?i)\b(?:by|before|until|deadline(?: is)?|launch(?: by)?)\s+([^.!?;\n]{2,55})",
        r"(?i)\b(?:in|within|done\s+in|deliver(?:ed|y)?\s+in)\s+\d+\s*(?:day|days|week|weeks|month|months)(?:\s+max)?\b",
        r"(?i)\b(?:ASAP|soon|next week|next month|this weekend|end of (?:the )?month)\b",
    ]
    for pattern in patterns:
        m = re.search(pattern, source)
        if m:
            raw = m.group(1).strip() if m.lastindex else m.group(0).strip()
            explicit = bool(
                re.search(
                    r"(?i)\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
                    r"|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}"
                    r"|\d{4}-\d{2}-\d{2})\b",
                    raw,
                )
            )
            return {
                "original_text": raw,
                "normalized_date": None,
                "is_ambiguous": not explicit,
                "kind": "explicit_date" if explicit else "relative_or_vague",
            }
    return None


def _has_any(text: str, terms: tuple[str, ...]) -> bool:
    low = text.casefold()
    return any(term in low for term in terms)


def _is_excluded_or_negative(item: dict[str, Any]) -> bool:
    if str(item.get("polarity") or "").casefold() == "negative":
        return True
    if str(item.get("claim_type") or "").casefold() == "exclusion":
        return True
    text = f"{item.get('text', '')} {item.get('quote', '')}"
    return bool(re.search(r"(?i)\b(?:not\s+needed|exclude|excluded|don'?t\s+(?:need|want)|do\s+not\s+(?:need|want))\b", text))


def assess_readiness(
    source: str,
    confirmed: list[dict[str, Any]],
    missing: list[dict[str, Any]],
    category: str,
    unresolved_conflicts: int = 0,
) -> dict[str, Any]:
    # Score strictly from verified positive confirmed claims — never raw/uncertain/excluded text.
    verified_parts = [
        f"{x.get('text', '')} {x.get('quote', '')}"
        for x in confirmed
        if not _is_excluded_or_negative(x)
    ]
    verified_text = " ".join(verified_parts)
    combined = verified_text.casefold()
    rubric = CATEGORY_RUBRICS.get(category, CATEGORY_RUBRICS["unknown"])
    has_flows = _has_any(combined, ("login", "signup", "booking", "checkout", "payment", "order", "flow", "workflow"))
    checks = {
        "scope": _has_any(
            combined,
            (
                "build", "create", "develop", "website", "landing page", "app",
                "platform", "design", "redesign", "store", "portal", "dashboard",
            ),
        ),
        "pages_or_features": _has_any(combined, ("page", "feature", "form", "checkout", "dashboard", "screen", "module")),
        "content_and_assets": _has_any(combined, ("logo", "content", "copy", "image", "asset", "brochure", "provided")),
        "responsive_constraints": _has_any(combined, ("responsive", "mobile", "browser", "android", "ios", "device", "constraint")),
        "acceptance_criteria": _has_any(combined, ("acceptance", "approve", "approved", "success criteria", "revision")),
        "budget": normalize_budget(verified_text) is not None,
        "timeline": normalize_timeline(verified_text) is not None,
        "platforms": _has_any(combined, ("android", "ios", "iphone", "both platforms")),
        "core_flows": has_flows,
        "core_workflows": has_flows,
        "device_constraints": _has_any(combined, ("android", "ios", "device", "tablet", "phone")),
        "brand_scope": _has_any(combined, ("brand", "branding", "identity", "logo")),
        "deliverables": _has_any(combined, ("logo", "guidelines", "website", "packaging", "social kit", "deliverable")),
        "brand_assets": _has_any(combined, ("logo", "font", "color", "palette", "asset", "reference")),
        "usage_constraints": _has_any(combined, ("usage", "print", "digital", "commercial", "license")),
        "approval_criteria": _has_any(combined, ("approve", "approval", "revision", "acceptance")),
        "user_roles": _has_any(combined, ("admin", "user", "role", "customer", "team")),
        "integrations": _has_any(combined, ("api", "integration", "stripe", "razorpay", "payment gateway", "crm")),
        "security_and_constraints": _has_any(combined, ("security", "privacy", "permission", "compliance")),
        "project_type": category != "unknown",
        "constraints": _has_any(combined, ("constraint", "must", "cannot", "only", "required")),
    }
    applicable = [key for key in rubric if key in checks]
    passed = [key for key in applicable if checks[key]]
    blockers: list[str] = []
    if not (checks["scope"] or checks["brand_scope"]):
        blockers.append("Define the core project scope.")
    if not (checks["deliverables"] or checks["pages_or_features"]):
        blockers.append("Confirm the exact deliverables or feature list.")
    if not checks["timeline"]:
        blockers.append("Confirm the target deadline.")
    if not checks["budget"]:
        blockers.append("Confirm the budget or budget range.")
    if not (checks["acceptance_criteria"] or checks["approval_criteria"]):
        blockers.append("Agree on acceptance and approval criteria.")
    if unresolved_conflicts > 0:
        blockers.append(
            f"Resolve {unresolved_conflicts} unresolved client instruction conflict(s) before approval."
        )

    raw_score = round(100 * len(passed) / max(1, len(applicable)))
    # Cap score while blockers remain so an incomplete brief never looks ready.
    score = min(raw_score, BLOCKER_SCORE_CAP) if blockers else raw_score
    return {
        "score": score,
        "label": "ready" if score >= 80 and not blockers else "needs_clarification",
        "validated_fields": passed,
        "open_fields": [key for key in applicable if key not in passed],
        "blockers": list(dict.fromkeys(blockers)),
        "unresolved_conflict_count": max(0, int(unresolved_conflicts)),
        "scoring": "deterministic rubric; verified positive confirmed claims only (capped at 69 while blockers remain)",
    }


def prioritize_missing(missing: list[dict[str, Any]], source: str) -> list[dict[str, Any]]:
    order = ("scope", "deliverable", "approval", "deadline", "timeline", "budget", "constraint", "asset")

    def rank(item: dict[str, Any]) -> tuple[int, str]:
        text = str(item.get("decision", "")).casefold()
        for i, token in enumerate(order):
            if token in text:
                return (i, text)
        return (len(order), text)

    return sorted(missing, key=rank)
