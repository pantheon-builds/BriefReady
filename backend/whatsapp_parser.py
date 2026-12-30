"""Zero-dependency speaker-preserving WhatsApp chat parser (MIT/closed-source safe; no whatstk)."""

from __future__ import annotations

import io
import re
import zipfile
import zlib
from dataclasses import dataclass
from pathlib import PurePosixPath

MAX_ZIP_EXTRACTED_BYTES = 15 * 1024 * 1024  # 15 MB uncompressed cap

_INVISIBLE_MARKS_RE = re.compile(r"[\u200e\u200f\u202a-\u202e\ufeff]")
_SPECIAL_SPACES_RE = re.compile(r"[\u202f\u00a0]")

# Dual iOS bracketed and Android dashed timestamp headers.
_IOS_MSG_RE = re.compile(
    r"^\[(\d{1,2})/(\d{1,2})/(\d{2,4}),\s*"
    r"(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)\]\s*([^:]+?):\s*(.*)$"
)
_IOS_SYS_RE = re.compile(
    r"^\[(\d{1,2})/(\d{1,2})/(\d{2,4}),\s*"
    r"(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)\]\s*(.+)$"
)
_ANDROID_MSG_RE = re.compile(
    r"^(\d{1,2})/(\d{1,2})/(\d{2,4}),\s*"
    r"(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)\s*-\s*([^:]+?):\s*(.*)$"
)
_ANDROID_SYS_RE = re.compile(
    r"^(\d{1,2})/(\d{1,2})/(\d{2,4}),\s*"
    r"(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AaPp][Mm])?)\s*-\s*(.+)$"
)

_FREELANCER_ALIASES = frozenset({"you", "me", "myself", "main", "i"})

# Catch WhatsApp system notices even when they contain a colon (e.g. URLs or subject changes).
_SYSTEM_NOTICE_RE = re.compile(
    r"(?i)^(?:messages and calls are end-to-end encrypted|"
    r"your security code with\b|disappearing messages\b|"
    r"[^:]{1,40}\s+(?:changed the subject|changed this group|created group|"
    r"joined using this group'?s invite link))"
)


@dataclass(frozen=True)
class ParsedMessage:
    id: str
    role: str  # "freelancer" | "client"
    speaker: str
    timestamp: str
    text: str


@dataclass(frozen=True)
class WhatsAppParseResult:
    date_order: str  # "DMY" | "MDY"
    messages: list[ParsedMessage]
    dropped_system_lines: int


def normalize_whatsapp_text(raw: str) -> str:
    """Strip invisible bidi/BOM marks and normalize iOS narrow/non-breaking spaces."""
    cleaned = _INVISIBLE_MARKS_RE.sub("", raw)
    cleaned = _SPECIAL_SPACES_RE.sub(" ", cleaned)
    return cleaned.replace("\r\n", "\n").replace("\r", "\n")


def _match_header(line: str) -> tuple[str, int, int, str, str, str | None, str] | None:
    """Return (kind, p1, p2, year, time_str, sender_or_none, body) or None."""
    for sys_re in (_IOS_SYS_RE, _ANDROID_SYS_RE):
        sm = sys_re.match(line)
        if sm and _SYSTEM_NOTICE_RE.search(sm.group(5)):
            p1, p2, year, time_str, body = sm.groups()
            return ("sys", int(p1), int(p2), year, time_str.strip(), None, body)
    for msg_re in (_IOS_MSG_RE, _ANDROID_MSG_RE):
        m = msg_re.match(line)
        if m:
            p1, p2, year, time_str, sender, body = m.groups()
            return ("msg", int(p1), int(p2), year, time_str.strip(), sender.strip(), body)
    for sys_re in (_IOS_SYS_RE, _ANDROID_SYS_RE):
        m = sys_re.match(line)
        if m:
            p1, p2, year, time_str, body = m.groups()
            return ("sys", int(p1), int(p2), year, time_str.strip(), None, body)
    return None


def _detect_date_order(date_pairs: list[tuple[int, int]]) -> str:
    """Whole-file DMY vs MDY disambiguation; defaults to DMY on ties."""
    dmy_hits = sum(1 for p1, _p2 in date_pairs if p1 > 12)
    mdy_hits = sum(1 for _p1, p2 in date_pairs if p2 > 12)
    if mdy_hits > dmy_hits:
        return "MDY"
    return "DMY"


def _format_timestamp(p1: int, p2: int, year_raw: str, time_str: str, date_order: str) -> str:
    year = int(year_raw)
    if year < 100:
        year += 2000
    day, month = (p2, p1) if date_order == "MDY" else (p1, p2)
    return f"{year:04d}-{month:02d}-{day:02d} {time_str}"


def _assign_role(speaker: str, user_sender_name: str | None) -> str:
    low = speaker.strip().casefold()
    if low in _FREELANCER_ALIASES:
        return "freelancer"
    if user_sender_name and low == user_sender_name.strip().casefold():
        return "freelancer"
    return "client"


def is_whatsapp_export(raw: str) -> bool:
    """Return True if raw text contains at least one iOS or Android WhatsApp message header."""
    text = normalize_whatsapp_text(raw)
    for line in text.split("\n"):
        matched = _match_header(line)
        if matched and matched[0] == "msg":
            return True
    return False


def parse_whatsapp_chat(raw: str, *, user_sender_name: str | None = None) -> WhatsAppParseResult:
    """Parse iOS/Android WhatsApp exports preserving speakers, roles, timestamps, and multi-line text."""
    text = normalize_whatsapp_text(raw)
    lines = text.split("\n")

    # Pass 1: collect all date pairs for whole-file DMY/MDY disambiguation.
    date_pairs: list[tuple[int, int]] = []
    headers: list[tuple[str, int, int, str, str, str | None, str] | None] = []
    for line in lines:
        matched = _match_header(line)
        headers.append(matched)
        if matched is not None:
            date_pairs.append((matched[1], matched[2]))

    date_order = _detect_date_order(date_pairs)

    # Pass 2: assemble messages, dropping system notices and resetting current_msg.
    entries: list[list[str]] = []
    current_msg: list[str] | None = None
    dropped_system = 0

    for line, matched in zip(lines, headers, strict=True):
        if matched is not None:
            kind, p1, p2, year_raw, time_str, sender, body = matched
            if kind == "sys":
                dropped_system += 1
                current_msg = None
                continue
            assert sender is not None
            role = _assign_role(sender, user_sender_name)
            ts = _format_timestamp(p1, p2, year_raw, time_str, date_order)
            current_msg = [role, sender, ts, body]
            entries.append(current_msg)
        elif current_msg is not None:
            current_msg[3] = f"{current_msg[3]}\n{line}" if current_msg[3] else line

    messages = [
        ParsedMessage(
            id=f"m{idx:03d}",
            role=role,
            speaker=speaker,
            timestamp=ts,
            text=body.strip(),
        )
        for idx, (role, speaker, ts, body) in enumerate(entries, start=1)
        if body.strip()
    ]
    return WhatsAppParseResult(
        date_order=date_order,
        messages=messages,
        dropped_system_lines=dropped_system,
    )


def _is_safe_zip_member(filename: str) -> bool:
    if filename.startswith("/") or filename.startswith("\\") or re.match(r"^[A-Za-z]:", filename):
        return False
    posix = PurePosixPath(filename.replace("\\", "/"))
    if any(part == ".." for part in posix.parts):
        return False
    if "__MACOSX" in posix.parts:
        return False
    return True


def extract_chat_text_from_zip(
    zip_bytes: bytes,
    *,
    max_extracted_bytes: int = MAX_ZIP_EXTRACTED_BYTES,
) -> str:
    """Safely extract the primary WhatsApp .txt file from a .zip upload (15 MB cap)."""
    if not zip_bytes:
        raise ValueError("Uploaded ZIP file is empty.")
    try:
        archive = zipfile.ZipFile(io.BytesIO(zip_bytes))
    except zipfile.BadZipFile as exc:
        raise ValueError("Uploaded file is not a valid ZIP archive.") from exc

    with archive:
        if len(archive.infolist()) > 1000:
            raise ValueError("ZIP contains too many entries.")
        txt_members = [
            info
            for info in archive.infolist()
            if not info.is_dir()
            and _is_safe_zip_member(info.filename)
            and info.filename.casefold().endswith(".txt")
        ]
        if not txt_members:
            raise ValueError("No valid .txt chat export found inside the ZIP archive.")

        # Prefer the largest chat transcript; enforce actual read bytes against max_extracted_bytes.
        target = max(txt_members, key=lambda info: info.file_size)
        if target.file_size > max_extracted_bytes:
            raise ValueError("Extracted WhatsApp chat exceeds the 15 MB limit.")

        if target.flag_bits & 1:
            raise ValueError("Encrypted ZIP entries are not supported.")
        chunks: list[bytes] = []
        total = 0
        try:
            with archive.open(target, "r") as handle:
                while True:
                    chunk = handle.read(65536)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > max_extracted_bytes:
                        raise ValueError("Extracted WhatsApp chat exceeds the 15 MB limit.")
                    chunks.append(chunk)
        except (zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError, OSError, zlib.error) as exc:
            raise ValueError("ZIP chat entry is damaged or unsupported.") from exc

    raw_bytes = b"".join(chunks)
    return raw_bytes.decode("utf-8-sig", errors="replace")
