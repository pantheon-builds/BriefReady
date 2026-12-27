"""Pure-Python exact source-span resolution with JS UTF-16 offset conversion."""

from schemas import ClientMessage, SourceSpan


def python_to_utf16_offset(text: str, py_index: int) -> int:
    """Convert a Python code-point index into a JS UTF-16 code-unit offset."""
    return len(text[:py_index].encode("utf-16-le")) // 2


def find_all_occurrences(text: str, quote: str) -> list[int]:
    """Return every start index (Python code points) where quote occurs verbatim in text."""
    positions: list[int] = []
    start = 0
    while True:
        idx = text.find(quote, start)
        if idx == -1:
            break
        positions.append(idx)
        start = idx + 1
    return positions


def resolve_quote_span(
    quote: str | None,
    messages: list[ClientMessage],
    *,
    preferred_occurrence: int = 0,
) -> SourceSpan | None:
    """Resolve a verbatim quote to an exact end-exclusive SourceSpan within one message.

    Matches are ordered across messages (`msg_1`, `msg_2`, ...) and occurrence index.
    Returns None when the quote is blank, empty, or does not occur verbatim in any single message.
    """
    if not quote or not quote.strip():
        return None

    matches: list[tuple[ClientMessage, int]] = []
    for msg in messages:
        for idx in find_all_occurrences(msg.text, quote):
            matches.append((msg, idx))

    if not matches:
        return None

    total = len(matches)
    chosen_idx = preferred_occurrence if 0 <= preferred_occurrence < total else 0
    msg, start = matches[chosen_idx]
    end = start + len(quote)
    utf16_start = python_to_utf16_offset(msg.text, start)
    utf16_end = python_to_utf16_offset(msg.text, end)

    return SourceSpan(
        message_id=msg.id or "msg_1",
        start=start,
        end=end,
        utf16_start=utf16_start,
        utf16_end=utf16_end,
        occurrence=chosen_idx,
        total_occurrences=total,
    )
