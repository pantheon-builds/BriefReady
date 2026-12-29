"""7-step deterministic Layer 1 evidence gate (<15ms, zero external dependencies).

shortcut: uses stdlib difflib + pure-Python date/currency normalizer instead of
rapidfuzz/dateparser; swap in if fuzz throughput or natural-language dates expand.
"""

from __future__ import annotations

import difflib
import re
from datetime import date, timedelta

from schemas import (
    BlockedClaim,
    BriefResponse,
    ChecklistItem,
    ClaimType,
    ClientMessage,
    ConfirmedItem,
    GateStats,
    LLMDraft,
    MissingItem,
    QuestionItem,
    SourceSpan,
    UnclearItem,
)
from spans import resolve_quote_span

_ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff]")
_WORD_RE = re.compile(r"[a-zA-Z0-9\u0900-\u097f]+")

_STOPWORDS = frozenset(
    {
        "a", "an", "the", "is", "are", "was", "were", "be", "to", "of", "in", "on", "at",
        "for", "with", "and", "or", "it", "this", "that", "as", "by", "from", "ok", "okay",
        "hi", "hey", "hello", "yes", "no", "hai", "ka", "ki", "ke", "aur", "ek", "bhi",
        "mein", "se", "ko", "par", "pe", "budget", "timeline", "scope", "need", "want",
    }
)

_GENERIC_TITLES = frozenset({"project brief", "untitled", "new project", "brief", "client brief"})

_NEGATION_TOKENS = frozenset(
    {
        "not", "no", "never", "without", "skip", "exclude",
        "nahi", "nahin", "nhi", "nai", "mat", "mana", "bina", "hata",
    }
)
_NEGATION_PHRASES_RE = re.compile(
    r"(?i)\b(?:don'?t\s+(?:need|want)|do\s+not\s+(?:need|want)|not\s+needed|no\s+need\s+for)\b"
)
# Harmless quality/reassurance idioms whose "no" never negates an adjacent deliverable.
_BENIGN_NO_IDIOMS_RE = re.compile(
    r"(?i)\bno\s+(?:bugs?|errors?|crashes?|lag|downtime|delays?|hidden\s+(?:fees?|charges?)|"
    r"worries|problems?|issues?|spam|pressure)\b"
)
_UNCERTAINTY_RE = re.compile(
    r"(?i)\b(?:tbd|tbc|maybe|perhaps|possibly|might|could|pending|not\s+decided|"
    r"ideally|if\s+possible|if\s+time|agar\s+time|hopefully|probably|try\s+to|"
    r"nice\s+to\s+have|optional|considering|thinking\s+of|around|approx|approximately|"
    r"roughly|about|asap|soon|quickly|thoda|shayad|abhi\s+nahi|abhi\s+fix\s+nahi|"
    r"pakka\s+nahi|baad\s+mein|dekhenge)\b"
)
_ASSENT_RE = re.compile(
    r"(?i)\b(?:yes|ok|okay|done|confirmed|haan|han|theek\s+hai|thik\s+hai|pakka|final|approved)\b"
)

_AMBIGUOUS_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})(?!\d|/\d{2,4}|\s*(?:aspect\s+)?ratio\b)")
_MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}
_MONTH_PATTERN = "|".join(sorted(_MONTHS, key=len, reverse=True))

_NUM_UNIT_RE = re.compile(
    r"(?i)(?<![a-zA-Z0-9])(?:₹|rs\.?\s*|inr\s*)?(\d+(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*"
    r"(cr|crore|crores|lakh|lakhs|lac|lacs|l|k)?(?![a-zA-Z])"
)
_SHORT_SLASH_RE = re.compile(r"\b\d{1,2}/\d{1,2}\b")
_DMY_SLASH_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{2,4})\b")
_ISO_DATE_RE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
_DAY_MONTH_RE = re.compile(rf"(?i)\b(\d{{1,2}})\s+({_MONTH_PATTERN})(?:\s+(\d{{4}}))?\b")
_MONTH_DAY_RE = re.compile(rf"(?i)\b({_MONTH_PATTERN})\s+(\d{{1,2}})(?:,?\s+(\d{{4}}))?\b")


def _strip_zero_width(text: str) -> str:
    return _ZERO_WIDTH_RE.sub("", text)


def _content_tokens(text: str) -> set[str]:
    return {
        tok.casefold()
        for tok in _WORD_RE.findall(text)
        if tok.casefold() not in _STOPWORDS and len(tok) > 1
    }


def _partial_ratio(needle: str, haystack: str) -> float:
    n = _strip_zero_width(needle).strip().casefold()
    h = _strip_zero_width(haystack).casefold()
    if not n or not h:
        return 0.0
    if n in h:
        return 100.0
    if len(n) > len(h):
        return difflib.SequenceMatcher(None, n, h).ratio() * 100.0
    step = max(1, len(n) // 8)
    best = 0.0
    for start in range(0, len(h) - len(n) + 1, step):
        window = h[start : start + len(n)]
        score = difflib.SequenceMatcher(None, n, window).ratio() * 100.0
        if score > best:
            best = score
        if best >= 99.0:
            break
    return best


def _extract_clauses(text: str) -> list[str]:
    return [c.strip() for c in re.split(r"[.,;!?\n]+", text) if c.strip()]


def _find_source_clause(msg_text: str, quote: str) -> str:
    raw_q = _strip_zero_width(quote).strip().casefold()
    stripped_q = raw_q.strip(" .,;!?")
    for clause in _extract_clauses(msg_text):
        if stripped_q and stripped_q in _strip_zero_width(clause).casefold():
            return clause
    # Fallback when the quote itself spans punctuation: expand only to enclosing sentence bounds.
    idx = msg_text.casefold().find(raw_q) if raw_q else -1
    if idx >= 0:
        left_candidates = [msg_text.rfind(sep, 0, idx) for sep in (".", ";", "!", "?", "\n")]
        start = max(left_candidates) + 1
        end_pos = idx + len(raw_q)
        # Skip trailing punctuation inside the quote itself when searching right bound.
        right_hits = [pos for sep in (".", ";", "!", "?", "\n") if (pos := msg_text.find(sep, end_pos)) != -1]
        end = min(right_hits) if right_hits else len(msg_text)
        return msg_text[start:end].strip()
    return msg_text


def _has_clause_negation(clause: str, quote: str, window: int = 6) -> bool:
    if _NEGATION_PHRASES_RE.search(clause):
        return True
    cleaned_clause = _BENIGN_NO_IDIOMS_RE.sub(" ", clause)
    clause_tokens = [t.casefold() for t in _WORD_RE.findall(cleaned_clause)]
    quote_tokens = [t.casefold() for t in _WORD_RE.findall(quote)]
    if not clause_tokens or not quote_tokens:
        return False

    # Find first occurrence of quote tokens in clause tokens; scan +/- window around them.
    match_start = None
    q_len = len(quote_tokens)
    for i in range(max(1, len(clause_tokens) - q_len + 1)):
        if clause_tokens[i : i + q_len] == quote_tokens:
            match_start = i
            break
    if match_start is None:
        return any(tok in _NEGATION_TOKENS for tok in clause_tokens)

    left = max(0, match_start - window)
    right = min(len(clause_tokens), match_start + q_len + window)
    return any(tok in _NEGATION_TOKENS for tok in clause_tokens[left:right])


def _has_adjacent_clause_negation(msg_text: str, quote: str) -> bool:
    clauses = _extract_clauses(msg_text)
    low_q = quote.strip().casefold()
    for idx, clause in enumerate(clauses):
        if low_q and low_q in clause.casefold():
            for adj in (idx - 1, idx + 1):
                if 0 <= adj < len(clauses):
                    adj_tokens = {t.casefold() for t in _WORD_RE.findall(clauses[adj])}
                    if adj_tokens & _NEGATION_TOKENS:
                        return True
            break
    return False


def _has_uncertainty(text: str) -> bool:
    return bool(_UNCERTAINTY_RE.search(text))


def _has_ambiguous_date(quote: str) -> bool:
    for match in _AMBIGUOUS_DATE_RE.finditer(quote):
        a, b = int(match.group(1)), int(match.group(2))
        if 1 <= a <= 31 and 1 <= b <= 31 and (a <= 12 or b <= 12):
            return True
    return False


def _canonical_value(num_str: str, unit_raw: str | None) -> str:
    value = float(num_str.replace(",", ""))
    unit = (unit_raw or "").casefold()
    if unit == "k":
        value *= 1000
    elif unit in {"l", "lakh", "lakhs", "lac", "lacs"}:
        value *= 100000
    elif unit in {"cr", "crore", "crores"}:
        value *= 10000000
    return str(int(value)) if value.is_integer() else f"{value:g}"


def _extract_canonical_numbers(text: str) -> set[str]:
    # Ignore dates, short slash ratios (16/9, 5/1), and version tags (v2) when matching numbers.
    masked = _DMY_SLASH_RE.sub(" ", text)
    masked = _SHORT_SLASH_RE.sub(" ", masked)
    masked = _ISO_DATE_RE.sub(" ", masked)
    masked = _DAY_MONTH_RE.sub(" ", masked)
    masked = _MONTH_DAY_RE.sub(" ", masked)
    results: set[str] = set()
    for match in _NUM_UNIT_RE.finditer(masked):
        num_str, unit = match.group(1), match.group(2)
        if unit is None and len(num_str.replace(",", "")) == 1 and num_str in {"0", "1"}:
            # Skip tiny lone articles/counters like "1" unless explicitly a currency.
            prefix = masked[max(0, match.start() - 3) : match.start()]
            if not re.search(r"(?i)(?:₹|rs\.?|inr)", prefix):
                continue
        results.add(_canonical_value(num_str, unit))
    return results


def _normalize_hinglish_dates(text: str, today: date | None = None) -> str:
    ref = today or date.today()
    out = re.sub(r"(?i)\baaj\b", ref.isoformat(), text)
    out = re.sub(r"(?i)\bkal\b", (ref + timedelta(days=1)).isoformat(), out)
    out = re.sub(r"(?i)\bparso\b", (ref + timedelta(days=2)).isoformat(), out)
    out = re.sub(r"(?i)\bagle\s+hafte\b", (ref + timedelta(days=7)).isoformat(), out)
    return out


def _extract_canonical_dates(text: str) -> set[str]:
    norm = _normalize_hinglish_dates(text)
    dates: set[str] = set()
    for y, m, d in _ISO_DATE_RE.findall(norm):
        dates.add(f"{int(d):02d}-{int(m):02d}")
    for p1, p2, _y in _DMY_SLASH_RE.findall(norm):
        # DMY default.
        dates.add(f"{int(p1):02d}-{int(p2):02d}")
    for d, mon, _y in _DAY_MONTH_RE.findall(norm):
        dates.add(f"{int(d):02d}-{_MONTHS[mon.casefold()]:02d}")
    for mon, d, _y in _MONTH_DAY_RE.findall(norm):
        dates.add(f"{int(d):02d}-{_MONTHS[mon.casefold()]:02d}")
    return dates


def _token_overlap(claim_text: str, source_text: str) -> float:
    c_tokens = _content_tokens(claim_text)
    if not c_tokens:
        return 1.0
    s_tokens = _content_tokens(source_text)
    if not s_tokens:
        return 0.0
    return len(c_tokens & s_tokens) / len(c_tokens)


def _client_assented_after(
    messages: list[ClientMessage],
    cited_indices: list[int],
    window: int = 3,
) -> bool:
    if not cited_indices:
        return False
    last_idx = max(cited_indices)
    for msg in messages[last_idx + 1 : last_idx + 1 + window]:
        if msg.sender.strip().casefold() == "client" and _ASSENT_RE.search(msg.text):
            return True
    return False


def _passes_min_quote_length(quote: str, claim_type: ClaimType | None) -> bool:
    cleaned = _strip_zero_width(quote).strip()
    if len(cleaned) >= 12:
        return True
    tokens = _content_tokens(cleaned)
    required_tokens = 3 if claim_type in {"budget", "timeline", "scope"} else 2
    return len(tokens) >= required_tokens


def resolve_project_title(
    raw_title: str | None,
    client_name: str | None,
    confirmed: list[ConfirmedItem],
    messages: list[ClientMessage],
) -> str | None:
    """Reject generic titles and synthesize a deterministic fallback when needed."""
    cleaned_client = (client_name or "").strip() or None
    if cleaned_client is None:
        for msg in messages:
            if msg.sender.strip().casefold() == "client" and msg.speaker:
                cleaned_client = msg.speaker.strip()
                break

    if raw_title and raw_title.strip():
        candidate = raw_title.strip()
        if candidate.casefold() not in _GENERIC_TITLES:
            return candidate

    top_deliverable = confirmed[0].text.strip() if confirmed else None
    if cleaned_client and top_deliverable:
        return f"{cleaned_client} — {top_deliverable[:48]}"
    if top_deliverable:
        return top_deliverable[:60]
    if cleaned_client:
        return f"{cleaned_client} — Project Scope"
    return None


def compute_gate_stats(
    confirmed: list[ConfirmedItem],
    blocked_claims: list[BlockedClaim],
) -> GateStats:
    """Compute gate counts dynamically on every response — never hard-code zero."""
    ungrounded = sum(1 for item in confirmed if not item.quote.strip() or item.span is None)
    return GateStats(
        confirmed_verified_count=len(confirmed) - ungrounded,
        ungrounded_confirmed_count=ungrounded,
        blocked_claims_count=len(blocked_claims),
    )


def _find_scoped_span(
    quote: str,
    cited_ids: list[str],
    resolved_messages: list[ClientMessage],
    msg_by_id: dict[str, ClientMessage],
) -> tuple[SourceSpan | None, ClientMessage | None, list[str], float]:
    """Match quote inside cited source_msg_ids first, then all messages; allow >=92 fuzzy match."""
    scope_msgs = [msg_by_id[mid] for mid in cited_ids if mid in msg_by_id] if cited_ids else resolved_messages
    if not scope_msgs:
        return None, None, [], 0.0

    # Exact substring pass first (preserves exact Python + UTF-16 span offsets).
    span = resolve_quote_span(quote, scope_msgs)
    if span is not None:
        matched_msg = msg_by_id[span.message_id]
        return span, matched_msg, [matched_msg.id or "msg_1"], 100.0

    # Scoped fuzzy fallback (partial_ratio >= 92), preserving exact slice when case-folded match exists.
    low_q = _strip_zero_width(quote).strip().casefold()
    best_score = 0.0
    best_msg: ClientMessage | None = None
    best_slice: tuple[int, int] | None = None
    for msg in scope_msgs:
        if low_q:
            ci_idx = msg.text.casefold().find(low_q)
            if ci_idx >= 0:
                end_idx = ci_idx + len(low_q)
                best_score = 100.0
                best_msg = msg
                best_slice = (ci_idx, end_idx)
                break
        score = _partial_ratio(quote, msg.text)
        if score > best_score:
            best_score = score
            best_msg = msg
    if best_msg is not None and best_score >= 92.0:
        start_i, end_i = best_slice if best_slice is not None else (0, len(best_msg.text))
        u16_start = len(best_msg.text[:start_i].encode("utf-16-le")) // 2
        u16_end = u16_start + len(best_msg.text[start_i:end_i].encode("utf-16-le")) // 2
        fuzzy_span = SourceSpan(
            message_id=best_msg.id or "msg_1",
            start=start_i,
            end=end_i,
            utf16_start=u16_start,
            utf16_end=u16_end,
        )
        return fuzzy_span, best_msg, [best_msg.id or "msg_1"], best_score
    return None, None, [], best_score


def apply_evidence_gate(
    original_request: str,
    draft: LLMDraft,
    *,
    messages: list[ClientMessage] | None = None,
) -> BriefResponse:
    """Execute the 7-step Layer 1 deterministic gate on every Confirmed candidate.

    Zero unquoted or ungrounded claims can ever remain in `confirmed`.
    """
    resolved_messages = messages or [
        ClientMessage(id="msg_1", sender="client", text=original_request)
    ]
    msg_by_id = {(m.id or f"msg_{i}"): m for i, m in enumerate(resolved_messages, start=1)}
    msg_index = {(m.id or f"msg_{i}"): i - 1 for i, m in enumerate(resolved_messages, start=1)}

    verified_confirmed: list[ConfirmedItem] = []
    verified_unclear: list[UnclearItem] = []
    blocked_claims: list[BlockedClaim] = []
    warnings: list[str] = []
    downgraded_uncertain = 0

    for item in draft.confirmed:
        raw_quote = _strip_zero_width(item.quote or "")
        cited_ids = [mid for mid in item.source_msg_ids if mid in msg_by_id]

        # Step 1: Unquoted Confirmed Block.
        if not raw_quote.strip():
            blocked_claims.append(
                BlockedClaim(
                    id=f"blk_{len(blocked_claims) + 1}",
                    claim=item.text,
                    reason="MISSING_SOURCE_QUOTE",
                    reason_codes=["MISSING_SOURCE_QUOTE"],
                    source_msg_ids=cited_ids,
                )
            )
            continue

        # Step 2: Minimum quote length & scoped match.
        min_len_ok = _passes_min_quote_length(raw_quote, item.claim_type)
        span, matched_msg, matched_ids, _ratio = _find_scoped_span(
            raw_quote, cited_ids, resolved_messages, msg_by_id
        )
        if not min_len_ok or span is None or matched_msg is None:
            codes: list[str] = []
            if not min_len_ok:
                codes.append("QUOTE_TOO_SHORT")
            if span is None:
                codes.append("UNMATCHED_QUOTE")
            # Step 6 check adds UNGROUNDED_DATE alongside short/unmatched quote when applicable.
            claim_dates = _extract_canonical_dates(item.text)
            if claim_dates:
                source_pool = " ".join(msg_by_id[m].text for m in cited_ids) if cited_ids else original_request
                if not claim_dates.issubset(_extract_canonical_dates(source_pool)):
                    codes.append("UNGROUNDED_DATE")
            blocked_claims.append(
                BlockedClaim(
                    id=f"blk_{len(blocked_claims) + 1}",
                    claim=item.text,
                    reason=codes[0],
                    reason_codes=codes,
                    source_msg_ids=cited_ids,
                )
            )
            continue

        active_ids = matched_ids
        clause = _find_source_clause(matched_msg.text, raw_quote)

        # Step 3: Speaker-role authorization (freelancer-only requires client assent within 3 turns).
        cited_roles = {msg_by_id[mid].sender.strip().casefold() for mid in active_ids if mid in msg_by_id}
        if cited_roles == {"freelancer"}:
            cited_indices = [msg_index[mid] for mid in active_ids if mid in msg_index]
            if not _client_assented_after(resolved_messages, cited_indices, window=3):
                downgraded_uncertain += 1
                verified_unclear.append(
                    UnclearItem(
                        id=f"unc_{len(verified_unclear) + 1}",
                        text=item.text,
                        quote_if_available=item.quote,
                        span=span,
                        reason="FREELANCER_ONLY_ASSERTION",
                        source_msg_ids=active_ids,
                        claim_type=item.claim_type,
                        speaker_role="freelancer",
                        polarity=item.polarity,
                        reason_codes=["FREELANCER_ONLY_ASSERTION"],
                    )
                )
                continue

        # Step 4: Full-clause negation & uncertainty (EN + Hinglish).
        if _has_uncertainty(clause) or _has_uncertainty(raw_quote):
            downgraded_uncertain += 1
            verified_unclear.append(
                UnclearItem(
                    id=f"unc_{len(verified_unclear) + 1}",
                    text=item.text,
                    quote_if_available=item.quote,
                    span=span,
                    reason="UNCERTAINTY_IN_SOURCE_CLAUSE",
                    source_msg_ids=active_ids,
                    claim_type=item.claim_type,
                    speaker_role=item.speaker_role or ("client" if "client" in cited_roles else "freelancer"),
                    polarity="uncertain",
                    reason_codes=["UNCERTAINTY_IN_SOURCE_CLAUSE"],
                )
            )
            continue

        if _has_ambiguous_date(raw_quote):
            downgraded_uncertain += 1
            verified_unclear.append(
                UnclearItem(
                    id=f"unc_{len(verified_unclear) + 1}",
                    text=item.text,
                    quote_if_available=item.quote,
                    span=span,
                    reason="ambiguous_date",
                    source_msg_ids=active_ids,
                    claim_type=item.claim_type,
                    speaker_role=item.speaker_role,
                    polarity="uncertain",
                    reason_codes=["AMBIGUOUS_DATE"],
                )
            )
            continue

        if (item.polarity or "positive") == "positive" and _has_clause_negation(clause, raw_quote):
            blocked_claims.append(
                BlockedClaim(
                    id=f"blk_{len(blocked_claims) + 1}",
                    claim=item.text,
                    reason="NEGATION_IN_SOURCE_CLAUSE",
                    reason_codes=["NEGATION_IN_SOURCE_CLAUSE"],
                    source_msg_ids=active_ids,
                )
            )
            continue

        # Step 5: Indian currency & numeric exact match.
        source_text_pool = " ".join(msg_by_id[mid].text for mid in active_ids if mid in msg_by_id)
        claim_nums = _extract_canonical_numbers(item.text)
        if claim_nums:
            source_nums = _extract_canonical_numbers(source_text_pool)
            if not claim_nums.issubset(source_nums):
                blocked_claims.append(
                    BlockedClaim(
                        id=f"blk_{len(blocked_claims) + 1}",
                        claim=item.text,
                        reason="UNGROUNDED_CURRENCY_OR_NUMBER",
                        reason_codes=["UNGROUNDED_CURRENCY_OR_NUMBER"],
                        source_msg_ids=active_ids,
                    )
                )
                continue

        # Step 6: Date exact match (DMY default + Hinglish normalizer).
        claim_dates = _extract_canonical_dates(item.text)
        if claim_dates:
            source_dates = _extract_canonical_dates(source_text_pool)
            if not claim_dates.issubset(source_dates):
                blocked_claims.append(
                    BlockedClaim(
                        id=f"blk_{len(blocked_claims) + 1}",
                        claim=item.text,
                        reason="UNGROUNDED_DATE",
                        reason_codes=["UNGROUNDED_DATE"],
                        source_msg_ids=active_ids,
                    )
                )
                continue

        # Flag gray-zone claims for Layer 2 batched Gemini judge.
        overlap = _token_overlap(item.text, raw_quote)
        low_overlap = overlap < 0.35
        adj_neg = _has_adjacent_clause_negation(matched_msg.text, raw_quote)
        codes = ["LOW_TOKEN_OVERLAP"] if low_overlap else []

        req_id = f"req_{len(verified_confirmed) + 1}"
        verified_confirmed.append(
            ConfirmedItem(
                id=req_id,
                text=item.text,
                quote=item.quote,
                span=span,
                source_msg_ids=active_ids,
                claim_type=item.claim_type,
                speaker_role=item.speaker_role or ("client" if "client" in cited_roles else "freelancer"),
                polarity=item.polarity or "positive",
                normalized_value=item.normalized_value,
                reason_codes=codes,
                low_token_overlap=low_overlap,
                needs_judge=low_overlap or adj_neg,
            )
        )
        if span.total_occurrences > 1:
            warnings.append(
                f"Requirement {req_id} quote appears {span.total_occurrences} times; "
                f"linked to occurrence {span.occurrence + 1} in {span.message_id}."
            )

    for item in draft.unclear:
        span = resolve_quote_span(item.quote_if_available, resolved_messages)
        quote = item.quote_if_available if span is not None else None
        unc_id = f"unc_{len(verified_unclear) + 1}"
        verified_unclear.append(
            UnclearItem(
                id=unc_id,
                text=item.text,
                quote_if_available=quote,
                span=span,
                source_msg_ids=[span.message_id] if span is not None else item.source_msg_ids,
                claim_type=item.claim_type,
                speaker_role=item.speaker_role,
                polarity=item.polarity or "uncertain",
            )
        )
        if span is not None and span.total_occurrences > 1:
            warnings.append(
                f"Item {unc_id} quote appears {span.total_occurrences} times; "
                f"linked to occurrence {span.occurrence + 1} in {span.message_id}."
            )

    missing_items = [
        MissingItem(id=f"mis_{idx}", decision=item.decision)
        for idx, item in enumerate(draft.missing, start=1)
    ]
    checklist_items = [
        ChecklistItem(id=f"chk_{idx}", text=item.text, status=item.status)
        for idx, item in enumerate(draft.checklist, start=1)
    ]
    question_items = [
        QuestionItem(id=f"q_{idx}", question=item.question, priority=item.priority)
        for idx, item in enumerate(draft.questions, start=1)
    ]

    # Step 7: Dynamic gate stats (never hard-coded zero).
    gate_stats = compute_gate_stats(verified_confirmed, blocked_claims)
    client_name = draft.client_name
    if not client_name:
        for msg in resolved_messages:
            if msg.sender.strip().casefold() == "client" and msg.speaker:
                client_name = msg.speaker.strip()
                break
    project_title = resolve_project_title(
        draft.project_title, client_name, verified_confirmed, resolved_messages
    )

    total_flagged = len(blocked_claims) + downgraded_uncertain
    if total_flagged > 0:
        status = "partial"
        parts: list[str] = []
        if blocked_claims:
            noun = "claim was" if len(blocked_claims) == 1 else "claims were"
            parts.append(f"{len(blocked_claims)} ungrounded {noun} blocked by the evidence gate")
        if downgraded_uncertain > 0:
            noun = "claim was" if downgraded_uncertain == 1 else "claims were"
            parts.append(
                f"{downgraded_uncertain} hedged, freelancer-only, or ambiguous {noun} moved to Unclear "
                "with source provenance preserved"
            )
        message = "; ".join(parts) + "."
    else:
        status = "ok"
        message = None

    return BriefResponse(
        project_title=project_title,
        client_name=client_name,
        original_request=original_request,
        messages=resolved_messages,
        confirmed=verified_confirmed,
        unclear=verified_unclear,
        missing=missing_items,
        checklist=checklist_items,
        questions=question_items,
        blocked_claims=blocked_claims,
        gate_stats=gate_stats,
        warnings=warnings,
        status=status,
        message=message,
    )
