#!/usr/bin/env python3
"""Split PENDING-OWNER-DECISIONS.md into the live register and its history.

Authorizing direction: GP-Q0 part 3 in
`.syzygy/governance/decisions/OWNER-DIRECTION-GREENFIELD-PARITY-ANSWERS-2026-10-21.md`
(bead `syzygy-bpyt.9.4`, audit finding DE-4).

This module provides:
  1. Structural source-ledger extraction (no hard-coded line numbers or counts).
  2. Idempotent, preimage-guarded, atomic split transformation preserving all
     original row cells and moving dated update blockquotes verbatim into an
     append-only section of `DECISION-HISTORY.md`.
  3. Independent before/after conservation verification across both destinations.
  4. Read-only frozen-premise and conservation ledger emitters.
  5. `--selftest` covering the live corpus, synthetic populated registers
     (open rows, sub-lettered IDs, P-117, resolved rows, P-104 compatibility
     record), idempotency, stale-preimage refusal, and negative failure modes.

Stdlib-only (Python 3.10+), reusing `scripts/syzygy_gov/`.
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
from collections.abc import Mapping, Sequence

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from syzygy_gov.digest import git_blob_oid, sha256_hex  # noqa: E402
from syzygy_gov.gitio import run_git  # noqa: E402
from syzygy_gov.selftest import ExpectRunner, refused  # noqa: E402

PENDING_REL = ".syzygy/governance/decisions/PENDING-OWNER-DECISIONS.md"
HISTORY_REL = ".syzygy/governance/decisions/DECISION-HISTORY.md"
CAP1_VIEWS_REL = (
    ".syzygy/governance/contracts/candidates/scripts/build_capability_1_views.py"
)
CC_SEC_3_DIR_REL = (
    ".syzygy/governance/contracts/candidates/cc-sec-3-attended-session-amendment"
)
CC_SEC_3_RAW_REL = "docs/reviews/R-CC-SEC-3-ATTENDED-SESSION-1-RAW.md"
CC_SEC_3_CAMPAIGN_REL = "docs/review-campaigns/cc-sec-3-attended-session.md"
CC_SEC_3_REVIEW_COMMIT = "1c9acf2e54d4fd385f3098750f3e260c983c7f71"
DEFAULT_SOURCE_COMMIT = "d47ec469917845e339bc460a0d9f217c2d2d7d1b"
DEFAULT_AS_OF = "2026-12-11"

OPEN_HEADING = "## Open, and only the owner can dispose"
COMPAT_HEADING = "## Resolved compatibility record"
MOVED_NOTES_HEADING_PREFIX = (
    "## Register update notes moved from the pending register ("
)
SPLIT_PREAMBLE_MARKER = "live register split from its dated update history"

ROW_ID_RE = re.compile(r"^\|\s*(P-\d+(?:\([a-z]\))?)\s*\|")
DATED_QUOTE_START_RE = re.compile(r"^>\s*\*\*(Updated|Added|Marked)\b")
ASOF_QUOTE_START_RE = re.compile(r"^>\s*\*\*As-of:\s*\d{4}-\d{2}-\d{2}\b")
ASOF_LINE_RE = re.compile(r"As-of:\s*\d{4}-\d{2}-\d{2}\b")
SEPARATOR_ROW_RE = re.compile(r"^\|(?:\s*:?-{3,}:?\s*\|)+\s*$")
BARE_QUOTE_LINE_RE = re.compile(r"^>\s*$")
MOVED_SECTION_RE = re.compile(
    r"^## Register update notes moved from the pending register \(\d{4}-\d{2}-\d{2}\)$",
    re.M,
)
HEX64_RE = re.compile(r"\b[0-9a-fA-F]{64}\b")
PRESERVATION_RE = re.compile(
    r"\b(?:frozen|preserve|preserved|immutable|retires this review|"
    r"SHA256SUMS|digest-bound|append-only|manifest)\b",
    re.I,
)


class SplitError(ValueError):
    """Raised when a register split or verification invariant fails."""


class SplitPreimageError(SplitError):
    """Raised when input bytes do not match an expected preimage digest."""


@dataclasses.dataclass(frozen=True)
class RegisterRow:
    row_id: str
    section: str
    line_no: int
    byte_start: int
    byte_end: int
    raw_line: str
    raw_sha256: str
    cells: tuple[str, ...]
    has_status_col: bool
    original_cells: tuple[str, ...]
    status_cell: str | None


@dataclasses.dataclass(frozen=True)
class QuoteSpan:
    index: int
    section: str
    start_line: int
    end_line: int
    byte_start: int
    byte_end: int
    raw_bytes: bytes
    sha256: str
    dated_starts_count: int
    first_line_preview: str


@dataclasses.dataclass(frozen=True)
class SourceLedger:
    pending_sha256: str
    pending_bytes_len: int
    pending_lines: int
    history_sha256: str
    history_bytes_len: int
    history_lines: int
    rows: tuple[RegisterRow, ...]
    quote_spans: tuple[QuoteSpan, ...]
    open_table_headers: tuple[str, ...]
    open_has_status_col: bool
    has_split_banner: bool


def _parse_pipe_cells(line: str) -> tuple[str, ...]:
    stripped = line.strip()
    if not (stripped.startswith("|") and stripped.endswith("|")):
        raise SplitError(f"malformed GFM table row: {line!r}")
    inner = stripped[1:-1]
    return tuple(cell.strip() for cell in inner.split("|"))


def _format_pipe_row(cells: Sequence[str]) -> str:
    return "| " + " | ".join(cells) + " |\n"


def _format_separator(n_cols: int) -> str:
    return "|" + "|".join("---" for _ in range(n_cols)) + "|\n"


def _line_spans(raw: bytes) -> tuple[str, list[tuple[int, int, int, str]]]:
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise SplitError(f"input is not valid UTF-8: {exc}") from exc
    lines = text.splitlines(keepends=True)
    spans: list[tuple[int, int, int, str]] = []
    offset = 0
    for idx, line in enumerate(lines, 1):
        b_len = len(line.encode("utf-8"))
        spans.append((idx, offset, offset + b_len, line))
        offset += b_len
    return text, spans


def _extract_rows_from_bytes(raw: bytes) -> tuple[list[RegisterRow], tuple[str, ...], bool]:
    _, spans = _line_spans(raw)
    section = "__PREAMBLE__"
    current_headers: tuple[str, ...] = ()
    in_table = False
    open_headers: tuple[str, ...] = ()
    open_has_status = False
    rows: list[RegisterRow] = []

    i = 0
    n = len(spans)
    while i < n:
        line_no, b_start, b_end, line = spans[i]
        stripped = line.rstrip("\r\n")
        if stripped.startswith("## "):
            section = stripped
            current_headers = ()
            in_table = False
            i += 1
            continue

        if (
            stripped.startswith("|")
            and i + 1 < n
            and SEPARATOR_ROW_RE.match(spans[i + 1][3].rstrip("\r\n"))
        ):
            headers = _parse_pipe_cells(stripped)
            current_headers = headers
            in_table = True
            if section == OPEN_HEADING and not open_headers:
                open_headers = headers
                open_has_status = len(headers) >= 2 and headers[1].lower() == "status"
            i += 2
            continue

        if not stripped.startswith("|"):
            in_table = False
            current_headers = ()
            i += 1
            continue

        m = ROW_ID_RE.match(stripped)
        if m:
            cells = _parse_pipe_cells(stripped)
            has_status = (
                in_table
                and len(current_headers) >= 2
                and current_headers[1].lower() == "status"
            )
            if has_status:
                if len(cells) < 2:
                    raise SplitError(f"line {line_no}: status-column row too short")
                orig_cells = (cells[0],) + cells[2:]
                status_val: str | None = cells[1]
            else:
                orig_cells = cells
                status_val = None
            rows.append(
                RegisterRow(
                    row_id=m.group(1),
                    section=section,
                    line_no=line_no,
                    byte_start=b_start,
                    byte_end=b_end,
                    raw_line=line,
                    raw_sha256=sha256_hex(line.encode("utf-8")),
                    cells=cells,
                    has_status_col=has_status,
                    original_cells=orig_cells,
                    status_cell=status_val,
                )
            )
        i += 1

    return rows, open_headers, open_has_status


def extract_source_ledger(
    pending_bytes: bytes,
    history_bytes: bytes,
) -> SourceLedger:
    """Derive the complete row and dated-blockquote ledger from raw bytes."""
    pending_text, spans = _line_spans(pending_bytes)
    history_text, history_spans = _line_spans(history_bytes)
    _ = history_text

    rows, open_headers, open_has_status = _extract_rows_from_bytes(pending_bytes)
    has_split_banner = SPLIT_PREAMBLE_MARKER in pending_text

    quote_spans: list[QuoteSpan] = []
    section = "__PREAMBLE__"
    i = 0
    n = len(spans)
    while i < n:
        line_no, _, _, line = spans[i]
        stripped = line.rstrip("\r\n")
        if stripped.startswith("## "):
            section = stripped
            i += 1
            continue
        if not line.startswith(">"):
            i += 1
            continue

        block_start = i
        while i < n and spans[i][3].startswith(">"):
            i += 1
        block_end = i  # exclusive
        block_lines = spans[block_start:block_end]

        is_leading_status_block = (
            section == "__PREAMBLE__"
            and block_lines[0][3].startswith("> **Status:")
        )

        if is_leading_status_block:
            block_text = "".join(item[3] for item in block_lines)
            has_dated = any(
                DATED_QUOTE_START_RE.match(item[3]) for item in block_lines
            )
            if SPLIT_PREAMBLE_MARKER in block_text and not has_dated:
                continue
            cut_idx: int | None = None
            for idx, item in enumerate(block_lines):
                if ASOF_QUOTE_START_RE.match(item[3]) or DATED_QUOTE_START_RE.match(
                    item[3]
                ):
                    cut_idx = idx
                    break
            if cut_idx is None:
                continue
            sub_lines = block_lines[cut_idx:]
        else:
            has_dated_or_asof = any(
                DATED_QUOTE_START_RE.match(item[3])
                or ASOF_QUOTE_START_RE.match(item[3])
                for item in block_lines
            )
            if not has_dated_or_asof:
                continue
            first_non_bare = 0
            while first_non_bare < len(block_lines) and BARE_QUOTE_LINE_RE.match(
                block_lines[first_non_bare][3]
            ):
                first_non_bare += 1
            if first_non_bare >= len(block_lines):
                continue
            sub_lines = block_lines[first_non_bare:]

        b_start = sub_lines[0][1]
        b_end = sub_lines[-1][2]
        raw_chunk = pending_bytes[b_start:b_end]
        dated_count = sum(
            1 for item in sub_lines if DATED_QUOTE_START_RE.match(item[3])
        )
        quote_spans.append(
            QuoteSpan(
                index=len(quote_spans) + 1,
                section=section,
                start_line=sub_lines[0][0],
                end_line=sub_lines[-1][0],
                byte_start=b_start,
                byte_end=b_end,
                raw_bytes=raw_chunk,
                sha256=sha256_hex(raw_chunk),
                dated_starts_count=dated_count,
                first_line_preview=sub_lines[0][3].strip()[:96],
            )
        )

    return SourceLedger(
        pending_sha256=sha256_hex(pending_bytes),
        pending_bytes_len=len(pending_bytes),
        pending_lines=len(spans),
        history_sha256=sha256_hex(history_bytes),
        history_bytes_len=len(history_bytes),
        history_lines=len(history_spans),
        rows=tuple(rows),
        quote_spans=tuple(quote_spans),
        open_table_headers=open_headers,
        open_has_status_col=open_has_status,
        has_split_banner=has_split_banner,
    )


def _is_resolved_row(row: RegisterRow, resolved_ids: frozenset[str]) -> bool:
    if row.row_id in resolved_ids:
        return True
    if row.section.startswith("## Resolved"):
        return True
    if row.original_cells and (
        row.original_cells[-1].startswith("**Executed.**")
        or row.original_cells[-1].startswith("**Resolved")
    ):
        return True
    return False


def _moved_section_slug(as_of_date: str) -> str:
    return f"register-update-notes-moved-from-the-pending-register-{as_of_date}"


def _render_live_pending(
    *,
    as_of_date: str,
    source_commit: str,
    open_headers: Sequence[str],
    open_rows: Sequence[tuple[RegisterRow, str]],
    compat_headers: Sequence[str],
    compat_rows: Sequence[RegisterRow],
) -> bytes:
    short_commit = source_commit[:9]
    slug = _moved_section_slug(as_of_date)

    orig_headers = list(open_headers) if open_headers else [
        "#",
        "Decision",
        "Class",
        "Owning record",
    ]
    if len(orig_headers) >= 2 and orig_headers[1].lower() == "status":
        live_headers = orig_headers
    else:
        live_headers = [orig_headers[0], "Status"] + orig_headers[1:]

    parts: list[str] = [
        "# Pending owner decisions \u2014 register\n",
        "\n",
        "> **Status: every item below is PENDING. This file decides nothing, adopts\n",
        "> nothing, accepts nothing.** It makes the open owner-class decision queue\n",
        "> explicit and clone-visible. Each row points at the record that owns the\n",
        "> full detail; where this file and an owning record disagree, the record wins\n",
        "> and this file is stale.\n",
        ">\n",
        f"> **As-of: {as_of_date}** \u2014 {SPLIT_PREAMBLE_MARKER}\n",
        "> under GP-Q0 part 3 (`syzygy-bpyt.9.4`,\n",
        "> [`OWNER-DIRECTION-GREENFIELD-PARITY-ANSWERS-2026-10-21.md`](OWNER-DIRECTION-GREENFIELD-PARITY-ANSWERS-2026-10-21.md)).\n",
        "> Under doctrine VIS-4 as amended by D10, this register holds owner-class\n",
        "> decisions only (doctrine; secrets; writes into repositories the owner does\n",
        "> not own and the owned-repository list; exposure beyond the tailnet,\n",
        "> release, deployment or multi-user use). Agent decisions live in\n",
        "> [`AGENT-ADOPTIONS.md`](AGENT-ADOPTIONS.md). Resolved rows, the 2026-11-21\n",
        "> D10 triage, and every dated register update note moved verbatim from this\n",
        "> file live in\n",
        f"> [`DECISION-HISTORY.md`](DECISION-HISTORY.md#{slug});\n",
        f"> pre-split bytes remain in git history at commit `{short_commit}`.\n",
        "\n",
        f"{OPEN_HEADING}\n",
        "\n",
        _format_pipe_row(live_headers),
        _format_separator(len(live_headers)),
    ]

    for row, status_label in open_rows:
        live_cells = [row.original_cells[0], status_label] + list(
            row.original_cells[1:]
        )
        parts.append(_format_pipe_row(live_cells))

    if compat_rows:
        c_headers = list(compat_headers) if compat_headers else orig_headers
        if len(c_headers) >= 2 and c_headers[1].lower() == "status":
            c_headers = [c_headers[0]] + c_headers[2:]
        parts.extend(
            [
                "\n",
                f"{COMPAT_HEADING}\n",
                "\n",
                "Resolved compatibility row(s) retained verbatim here without an inserted\n",
                "status column for compatibility with existing exact-row readers; not open\n",
                "items.\n",
                "\n",
                _format_pipe_row(c_headers),
                _format_separator(len(c_headers)),
            ]
        )
        for row in compat_rows:
            parts.append(row.raw_line)

    parts.extend(
        [
            "\n",
            "**Nothing in this register is self-executing.** An owner decision is\n",
            "recorded from the owner's own words in a dated record in this directory.\n",
        ]
    )

    return "".join(parts).encode("utf-8")


def _render_appended_history(
    *,
    history_bytes: bytes,
    as_of_date: str,
    source_commit: str,
    source_pending_sha256: str,
    moved_rows: Sequence[RegisterRow],
    moved_row_headers: Sequence[str],
    quote_spans: Sequence[QuoteSpan],
) -> bytes:
    if not history_bytes.endswith(b"\n"):
        raise SplitError("DECISION-HISTORY.md must end with a trailing LF newline")

    chunks: list[bytes] = [
        history_bytes,
        (
            f"\n{MOVED_NOTES_HEADING_PREFIX}{as_of_date})\n\n"
            f"Moved verbatim from `PENDING-OWNER-DECISIONS.md` on {as_of_date} under GP-Q0\n"
            "part 3 (`syzygy-bpyt.9.4`,\n"
            "[`OWNER-DIRECTION-GREENFIELD-PARITY-ANSWERS-2026-10-21.md`](OWNER-DIRECTION-GREENFIELD-PARITY-ANSWERS-2026-10-21.md)).\n"
            f"Source commit: `{source_commit}`\n"
            "(`PENDING-OWNER-DECISIONS.md` SHA-256\n"
            f"`{source_pending_sha256}`).\n"
            "Historical counts, caveats, dates, punctuation, and order below are\n"
            "unchanged; nothing here is open or amended.\n"
        ).encode("utf-8"),
    ]

    if moved_rows:
        headers = list(moved_row_headers) if moved_row_headers else [
            "#",
            "Decision",
            "Class",
            "Owning record",
        ]
        if len(headers) >= 2 and headers[1].lower() == "status":
            headers = [headers[0]] + headers[2:]
        table_lines = [
            f"\n### Resolved rows moved from the pending register ({as_of_date})\n\n",
            _format_pipe_row(headers),
            _format_separator(len(headers)),
        ]
        for row in moved_rows:
            table_lines.append(_format_pipe_row(row.original_cells))
        chunks.append("".join(table_lines).encode("utf-8"))

    for span in quote_spans:
        chunks.append(b"\n")
        chunks.append(span.raw_bytes)

    return b"".join(chunks)


def verify_split(
    before_pending: bytes,
    before_history: bytes,
    after_pending: bytes,
    after_history: bytes,
    *,
    resolved_ids: frozenset[str] = frozenset(),
    compat_resolved_ids: frozenset[str] = frozenset(),
) -> list[str]:
    """Independently verify row conservation, quote byte identity, and structure."""
    errors: list[str] = []

    if not after_history.startswith(before_history):
        errors.append(
            "append-only violation: DECISION-HISTORY.md pre-existing bytes were altered"
        )
        history_suffix = b""
    else:
        history_suffix = after_history[len(before_history) :]

    before_ledger = extract_source_ledger(before_pending, before_history)
    after_ledger = extract_source_ledger(after_pending, after_history)
    after_pending_text = after_pending.decode("utf-8")
    after_history_text = after_history.decode("utf-8")

    # Live register structural invariants.
    first_40 = after_pending_text.splitlines()[:40]
    if not any(ASOF_LINE_RE.search(ln) for ln in first_40):
        errors.append(
            "PENDING-OWNER-DECISIONS.md lacks a dated 'As-of: YYYY-MM-DD' within its first 40 lines"
        )
    if OPEN_HEADING not in after_pending_text:
        errors.append(f"PENDING-OWNER-DECISIONS.md lacks required heading {OPEN_HEADING!r}")
    if "DECISION-HISTORY.md" not in after_pending_text:
        errors.append("PENDING-OWNER-DECISIONS.md lacks a link to DECISION-HISTORY.md")
    if not after_ledger.open_has_status_col:
        errors.append(
            "PENDING-OWNER-DECISIONS.md Open table lacks explicit Status column at index 1"
        )

    # Partial application check: no moved dated update quotes may remain in live register.
    remaining_dated = [
        idx
        for idx, ln in enumerate(after_pending_text.splitlines(), 1)
        if DATED_QUOTE_START_RE.match(ln)
    ]
    if remaining_dated or after_ledger.quote_spans:
        errors.append(
            f"partial split: {len(remaining_dated)} dated quote line(s) and "
            f"{len(after_ledger.quote_spans)} quote span(s) still remain in PENDING-OWNER-DECISIONS.md"
        )

    # Repeated application check: moved-notes section header must appear exactly once.
    moved_section_hits = MOVED_SECTION_RE.findall(after_history_text)
    if before_ledger.quote_spans or any(
        _is_resolved_row(r, resolved_ids) and r.row_id not in compat_resolved_ids
        for r in before_ledger.rows
    ):
        if len(moved_section_hits) != 1:
            errors.append(
                f"expected exactly 1 moved register notes section in DECISION-HISTORY.md, "
                f"found {len(moved_section_hits)}"
            )
    elif len(moved_section_hits) > 1:
        errors.append(
            f"repeated application: found {len(moved_section_hits)} moved register notes sections"
        )

    # Verbatim quote-span conservation (byte-identical, multiplicity == 1, preserved order).
    last_pos = -1
    for span in before_ledger.quote_spans:
        occurrences = history_suffix.count(span.raw_bytes)
        if occurrences == 0:
            errors.append(
                f"quote span #{span.index} (lines {span.start_line}-{span.end_line}, "
                f"sha256 {span.sha256[:12]}) missing or altered in DECISION-HISTORY.md"
            )
            continue
        if occurrences > 1:
            errors.append(
                f"quote span #{span.index} (lines {span.start_line}-{span.end_line}) "
                f"duplicated {occurrences} times in DECISION-HISTORY.md"
            )
        pos = history_suffix.find(span.raw_bytes)
        if pos <= last_pos:
            errors.append(
                f"quote span #{span.index} (lines {span.start_line}-{span.end_line}) "
                f"appeared out of chronological order in DECISION-HISTORY.md"
            )
        last_pos = pos

    # Row conservation across both destinations.
    before_by_id: dict[str, RegisterRow] = {}
    for row in before_ledger.rows:
        if row.row_id in before_by_id:
            errors.append(f"duplicate source row id {row.row_id}")
        before_by_id[row.row_id] = row

    after_pending_by_id: dict[str, RegisterRow] = {}
    for row in after_ledger.rows:
        if row.row_id in after_pending_by_id:
            errors.append(f"duplicated row id {row.row_id} in PENDING-OWNER-DECISIONS.md")
        after_pending_by_id[row.row_id] = row

    suffix_rows, _, _ = _extract_rows_from_bytes(history_suffix)
    after_history_by_id: dict[str, RegisterRow] = {}
    for row in suffix_rows:
        if row.row_id in after_history_by_id:
            errors.append(f"duplicated row id {row.row_id} in DECISION-HISTORY.md suffix")
        after_history_by_id[row.row_id] = row

    both_destinations = sorted(set(after_pending_by_id) & set(after_history_by_id))
    for pid in both_destinations:
        errors.append(
            f"duplicated row id {pid} appears in both PENDING-OWNER-DECISIONS.md and DECISION-HISTORY.md"
        )

    after_all_ids = set(after_pending_by_id) | set(after_history_by_id)
    before_ids = set(before_by_id)

    for pid in sorted(before_ids - after_all_ids):
        errors.append(f"deleted row id {pid} missing from both destinations")
    for pid in sorted(after_all_ids - before_ids):
        errors.append(f"unexpected extra row id {pid} not present in source register")

    for pid in sorted(before_ids & after_all_ids):
        src_row = before_by_id[pid]
        if pid in compat_resolved_ids:
            if pid in after_history_by_id:
                errors.append(
                    f"compatibility row {pid} must not be copied into DECISION-HISTORY.md"
                )
            if pid not in after_pending_by_id:
                errors.append(
                    f"compatibility row {pid} missing from PENDING-OWNER-DECISIONS.md"
                )
                continue
            dst_row = after_pending_by_id[pid]
            if dst_row.section != COMPAT_HEADING:
                errors.append(
                    f"compatibility row {pid} must sit under {COMPAT_HEADING!r}, "
                    f"found {dst_row.section!r}"
                )
            if dst_row.has_status_col:
                errors.append(
                    f"compatibility row {pid} must not gain an inserted Status cell"
                )
            if dst_row.raw_line != src_row.raw_line:
                errors.append(
                    f"compatibility row {pid} was not preserved byte-identically"
                )
        elif _is_resolved_row(src_row, resolved_ids):
            if pid in after_pending_by_id:
                errors.append(
                    f"resolved row {pid} must leave PENDING-OWNER-DECISIONS.md "
                    f"(found under {after_pending_by_id[pid].section!r})"
                )
            if pid not in after_history_by_id:
                errors.append(
                    f"resolved row {pid} missing from appended DECISION-HISTORY.md section"
                )
                continue
            dst_row = after_history_by_id[pid]
            if dst_row.original_cells != src_row.original_cells:
                errors.append(
                    f"resolved row {pid} original cells altered in DECISION-HISTORY.md"
                )
        else:
            if pid in after_history_by_id:
                errors.append(
                    f"open row {pid} was unexpectedly moved to DECISION-HISTORY.md"
                )
            if pid not in after_pending_by_id:
                errors.append(f"open row {pid} missing from PENDING-OWNER-DECISIONS.md")
                continue
            dst_row = after_pending_by_id[pid]
            if dst_row.section != OPEN_HEADING:
                errors.append(
                    f"open row {pid} must remain under {OPEN_HEADING!r}, "
                    f"found {dst_row.section!r}"
                )
            if not dst_row.has_status_col or not (dst_row.status_cell or "").strip():
                errors.append(f"open row {pid} lacks an explicit non-empty Status cell")
            if dst_row.original_cells != src_row.original_cells:
                errors.append(
                    f"open row {pid} original cells altered after stripping Status cell"
                )

    return errors


def transform_split(
    pending_bytes: bytes,
    history_bytes: bytes,
    *,
    as_of_date: str,
    source_commit: str,
    resolved_ids: frozenset[str] = frozenset(),
    compat_resolved_ids: frozenset[str] = frozenset(),
    row_statuses: Mapping[str, str] | None = None,
    expect_pending_sha256: str | None = None,
    expect_history_sha256: str | None = None,
) -> tuple[bytes, bytes, SourceLedger]:
    """Perform an idempotent, preimage-guarded split of the pending register."""
    actual_pending_sha = sha256_hex(pending_bytes)
    actual_history_sha = sha256_hex(history_bytes)

    if (
        expect_pending_sha256 is not None
        and actual_pending_sha != expect_pending_sha256.lower()
    ):
        raise SplitPreimageError(
            f"stale PENDING-OWNER-DECISIONS.md preimage: expected "
            f"{expect_pending_sha256.lower()}, got {actual_pending_sha}"
        )
    if (
        expect_history_sha256 is not None
        and actual_history_sha != expect_history_sha256.lower()
    ):
        raise SplitPreimageError(
            f"stale DECISION-HISTORY.md preimage: expected "
            f"{expect_history_sha256.lower()}, got {actual_history_sha}"
        )

    pending_text = pending_bytes.decode("utf-8")
    history_text = history_bytes.decode("utf-8")
    if OPEN_HEADING not in pending_text:
        raise SplitError(f"input register lacks required heading {OPEN_HEADING!r}")

    source = extract_source_ledger(pending_bytes, history_bytes)

    # Check duplicate IDs in source input.
    seen_ids: set[str] = set()
    for row in source.rows:
        if row.row_id in seen_ids:
            raise SplitError(f"duplicate row id {row.row_id} in source register")
        seen_ids.add(row.row_id)

    # Check idempotency: already-split register with nothing left to move is a no-op.
    rows_needing_move = [
        r
        for r in source.rows
        if (r.row_id in compat_resolved_ids and r.section != COMPAT_HEADING)
        or (
            r.row_id not in compat_resolved_ids
            and _is_resolved_row(r, resolved_ids)
        )
    ]
    already_split = (
        not source.quote_spans
        and not rows_needing_move
        and source.open_has_status_col
        and source.has_split_banner
    )
    if already_split:
        return pending_bytes, history_bytes, source

    if MOVED_SECTION_RE.search(history_text):
        raise SplitError(
            "repeated/partial application refused: DECISION-HISTORY.md already "
            "contains a moved register notes section while PENDING-OWNER-DECISIONS.md "
            "still has unmoved content"
        )

    status_map = dict(row_statuses or {})
    open_rows: list[tuple[RegisterRow, str]] = []
    compat_rows: list[RegisterRow] = []
    moved_resolved_rows: list[RegisterRow] = []

    for row in source.rows:
        if row.row_id in compat_resolved_ids:
            compat_rows.append(row)
        elif _is_resolved_row(row, resolved_ids):
            moved_resolved_rows.append(row)
        else:
            status_val = status_map.get(row.row_id) or row.status_cell or "Pending"
            open_rows.append((row, status_val))

    after_pending = _render_live_pending(
        as_of_date=as_of_date,
        source_commit=source_commit,
        open_headers=source.open_table_headers,
        open_rows=open_rows,
        compat_headers=source.open_table_headers,
        compat_rows=compat_rows,
    )
    after_history = _render_appended_history(
        history_bytes=history_bytes,
        as_of_date=as_of_date,
        source_commit=source_commit,
        source_pending_sha256=source.pending_sha256,
        moved_rows=moved_resolved_rows,
        moved_row_headers=source.open_table_headers,
        quote_spans=source.quote_spans,
    )

    errs = verify_split(
        pending_bytes,
        history_bytes,
        after_pending,
        after_history,
        resolved_ids=resolved_ids,
        compat_resolved_ids=compat_resolved_ids,
    )
    if errs:
        raise SplitError("conservation check failed before write: " + "; ".join(errs))

    return after_pending, after_history, source


def _atomic_write_pair(
    pending_path: pathlib.Path,
    after_pending: bytes,
    history_path: pathlib.Path,
    after_history: bytes,
) -> None:
    """Stage both outputs in temp files before atomically replacing both targets."""
    tmp_paths: list[tuple[pathlib.Path, pathlib.Path]] = []
    try:
        for target, content in (
            (pending_path, after_pending),
            (history_path, after_history),
        ):
            fd, raw_tmp = tempfile.mkstemp(
                prefix=f".{target.name}.",
                suffix=".tmp",
                dir=str(target.parent),
            )
            tmp_path = pathlib.Path(raw_tmp)
            try:
                with os.fdopen(fd, "wb") as fh:
                    fh.write(content)
                    fh.flush()
                    os.fsync(fh.fileno())
            except Exception:
                tmp_path.unlink(missing_ok=True)
                raise
            tmp_paths.append((tmp_path, target))
        for tmp_path, target in tmp_paths:
            os.replace(tmp_path, target)
    except Exception:
        for tmp_path, _ in tmp_paths:
            tmp_path.unlink(missing_ok=True)
        raise


def _git_show_blob(repo: pathlib.Path, commit: str, rel: str) -> bytes:
    proc = subprocess.run(
        ["git", "-C", str(repo), "show", f"{commit}:{rel}"],
        capture_output=True,
        check=False,
    )
    if proc.returncode != 0:
        raise SplitError(
            f"git show {commit}:{rel} failed: {proc.stderr.decode('utf-8', 'replace').strip()}"
        )
    return proc.stdout


def build_split_ledger(
    repo: pathlib.Path,
    *,
    source_commit: str,
    as_of_date: str,
) -> dict[str, object]:
    """Build the verifiable before/after conservation ledger for the live split."""
    before_pending = _git_show_blob(repo, source_commit, PENDING_REL)
    before_history = _git_show_blob(repo, source_commit, HISTORY_REL)
    after_pending = (repo / PENDING_REL).read_bytes()
    after_history = (repo / HISTORY_REL).read_bytes()

    before_ledger = extract_source_ledger(before_pending, before_history)
    after_ledger = extract_source_ledger(after_pending, after_history)
    verify_errors = verify_split(
        before_pending, before_history, after_pending, after_history
    )
    second_pending, second_history, _ = transform_split(
        after_pending,
        after_history,
        as_of_date=as_of_date,
        source_commit=source_commit,
    )
    idempotent = second_pending == after_pending and second_history == after_history
    after_history_suffix = (
        after_history[len(before_history) :]
        if after_history.startswith(before_history)
        else b""
    )

    return {
        "schema": "syzygy-pending-register-split-ledger/1",
        "bead": "syzygy-bpyt.9.4",
        "authority": {
            "direction": ".syzygy/governance/decisions/OWNER-DIRECTION-GREENFIELD-PARITY-ANSWERS-2026-10-21.md",
            "clause": "GP-Q0 Part 3, bead 9.4",
            "reaskedGpQ0": False,
        },
        "asOfDate": as_of_date,
        "sourceCommit": source_commit,
        "before": {
            "pending": {
                "path": PENDING_REL,
                "sha256": before_ledger.pending_sha256,
                "gitBlobOid": git_blob_oid(before_pending).decode("ascii"),
                "bytes": before_ledger.pending_bytes_len,
                "lines": before_ledger.pending_lines,
                "rowCount": len(before_ledger.rows),
                "rowIds": [r.row_id for r in before_ledger.rows],
                "movedQuoteSpanCount": len(before_ledger.quote_spans),
                "movedDatedQuoteStartCount": sum(
                    s.dated_starts_count for s in before_ledger.quote_spans
                ),
            },
            "history": {
                "path": HISTORY_REL,
                "sha256": before_ledger.history_sha256,
                "gitBlobOid": git_blob_oid(before_history).decode("ascii"),
                "bytes": before_ledger.history_bytes_len,
                "lines": before_ledger.history_lines,
            },
        },
        "after": {
            "pending": {
                "path": PENDING_REL,
                "sha256": after_ledger.pending_sha256,
                "gitBlobOid": git_blob_oid(after_pending).decode("ascii"),
                "bytes": after_ledger.pending_bytes_len,
                "lines": after_ledger.pending_lines,
                "rowCount": len(after_ledger.rows),
                "rowIds": [r.row_id for r in after_ledger.rows],
                "openTableHeaders": list(after_ledger.open_table_headers),
                "openHasStatusColumn": after_ledger.open_has_status_col,
                "remainingDatedQuoteSpans": len(after_ledger.quote_spans),
            },
            "history": {
                "path": HISTORY_REL,
                "sha256": after_ledger.history_sha256,
                "gitBlobOid": git_blob_oid(after_history).decode("ascii"),
                "bytes": after_ledger.history_bytes_len,
                "lines": after_ledger.history_lines,
                "appendOnlyPrefixIntact": after_history.startswith(before_history),
                "appendedSuffixBytes": len(after_history_suffix),
            },
        },
        "movedQuoteSpans": [
            {
                "index": s.index,
                "section": s.section,
                "startLine": s.start_line,
                "endLine": s.end_line,
                "byteStart": s.byte_start,
                "byteEnd": s.byte_end,
                "bytes": len(s.raw_bytes),
                "sha256": s.sha256,
                "datedStartsCount": s.dated_starts_count,
                "firstLinePreview": s.first_line_preview,
                "occurrencesInAppendedHistory": after_history_suffix.count(s.raw_bytes),
            }
            for s in before_ledger.quote_spans
        ],
        "verification": {
            "passed": not verify_errors and idempotent,
            "errors": verify_errors,
            "secondApplicationNoOp": idempotent,
        },
    }


def _external_sha256(data: bytes, cmd: list[str]) -> str:
    proc = subprocess.run(cmd, input=data, capture_output=True, check=True)
    out = proc.stdout.decode("utf-8").strip()
    m = HEX64_RE.search(out)
    if not m:
        raise SplitError(f"could not parse SHA-256 from {cmd!r}: {out!r}")
    return m.group(0).lower()


def _evaluate_binding_conclusion(
    subject_paths: Sequence[str],
    act_record_hits: Sequence[Mapping[str, object]],
    current_digest_hits: Sequence[Mapping[str, object]],
    independent_current_digest_counts: Mapping[str, int],
) -> dict[str, object]:
    """Fail-closed binding evaluation cross-checking primary and independent sweeps."""
    primary_counts = {
        rel: len({str(h["file"]) for h in current_digest_hits if h["target"] == rel})
        for rel in subject_paths
    }
    disagreements: dict[str, dict[str, int]] = {}
    for rel in subject_paths:
        ind_count = independent_current_digest_counts.get(rel, -1)
        if primary_counts[rel] != ind_count:
            disagreements[rel] = {
                "primaryFiles": primary_counts[rel],
                "independentGitGrepFiles": ind_count,
            }
    bound = (
        bool(act_record_hits)
        or bool(current_digest_hits)
        or bool(disagreements)
    )
    return {
        "primaryVsIndependentCurrentDigestAgree": not disagreements,
        "currentDigestMethodDisagreements": disagreements,
        "independentCurrentDigestHitsTotal": sum(
            independent_current_digest_counts.get(rel, 0) for rel in subject_paths
        ),
        "boundByPerformedOrPreparedOwnerAct": bound,
        "safeToProceedUnderGpQ0Part3": not bound,
    }


def _format_cc_sec_3_disposition(
    *,
    source_commit: str,
    pending_matches_manifest: bool,
    commits_past_review: int | None,
    live_pending_sha: str,
    manifest_pending_sha: str,
    a12_present: bool,
    a13_present: bool,
) -> str:
    if pending_matches_manifest:
        return (
            f"Active reviewed-subject overlap at {source_commit[:9]}: live "
            f"PENDING-OWNER-DECISIONS.md matches SHA256SUMS row 8 "
            f"({manifest_pending_sha[:12]}...) bound by R-CC-SEC-3-ATTENDED-SESSION-1-RAW.md. "
            "Record an additive historical subject-transition receipt retaining all "
            "8 candidate files, raw review, and historical git blob unchanged before "
            "mutating live register bytes; any current-head CC-SEC-3 offering requires "
            "a freshly frozen and reviewed successor."
        )
    distance_phrase = (
        f"has moved {commits_past_review} commit(s) past {CC_SEC_3_REVIEW_COMMIT[:9]}"
        if commits_past_review is not None
        else f"diverged from {CC_SEC_3_REVIEW_COMMIT[:9]}"
    )
    adoption_clause = ""
    if a12_present and a13_present:
        adoption_clause = (
            " Agent adoption A-12 folded P-117 into CC-SEC-3 and A-13 triaged "
            "P-117 out of the register into DECISION-HISTORY.md."
        )
    return (
        "Historical candidate review only; no current-head subject conflict at "
        f"{source_commit[:9]}. Live PENDING-OWNER-DECISIONS.md {distance_phrase} "
        f"(SHA-256 {live_pending_sha[:12]}... != historical manifest "
        f"{manifest_pending_sha[:12]}...).{adoption_clause} "
        "All 8 CC-SEC-3 candidate files, R-CC-SEC-3-ATTENDED-SESSION-1-RAW.md, "
        "docs/review-campaigns/cc-sec-3-attended-session.md, and the historical "
        f"git blob at {CC_SEC_3_REVIEW_COMMIT[:9]} remain preserved byte-for-byte "
        "unchanged. Any future current-head CC-SEC-3 offering requires a freshly "
        "frozen and reviewed successor."
    )


def _format_legacy_p104_note(
    *,
    source_commit: str,
    row_ids: Sequence[str],
    present_legacy_readers: Sequence[str],
) -> str:
    n_rows = len(row_ids)
    has_p104 = "P-104" in row_ids
    if n_rows == 0 and not present_legacy_readers:
        return (
            f"At {source_commit[:9]}, PENDING-OWNER-DECISIONS.md holds 0 P-rows "
            "(P-53, P-104..P-107, and P-117 already left the register prior to this "
            "commit) and 0/2 legacy P-104 readers "
            "(scripts/install_redis_local_agent_sitting.py, "
            "packages/polaris-dossier/src/gate-acts.test.ts) exist in the tracked "
            "tree. No synthetic P-104 row is invented in the live file; "
            "compatibility-row conservation is enforced and fixture-verified in "
            "--selftest."
        )
    readers_desc = (
        ", ".join(present_legacy_readers) if present_legacy_readers else "none"
    )
    return (
        f"At {source_commit[:9]}, PENDING-OWNER-DECISIONS.md holds {n_rows} P-row(s) "
        f"(P-104 present: {has_p104}); tracked legacy P-104 readers present: "
        f"{readers_desc}. Preserve exact P-104 compatibility placement whenever "
        "P-104 or its readers exist."
    )


def build_frozen_premise_ledger(
    repo: pathlib.Path,
    *,
    source_commit: str,
) -> dict[str, object]:
    """Run the dual-method frozen-premise sweep at `source_commit` (read-only)."""
    raw_tree = subprocess.check_output(
        ["git", "-C", str(repo), "ls-tree", "-r", "-z", source_commit]
    )
    tracked_regular: list[str] = []
    non_regular: list[dict[str, str]] = []
    for entry in raw_tree.split(b"\0"):
        if not entry:
            continue
        meta, path_b = entry.split(b"\t", 1)
        mode = meta.split(b" ", 1)[0].decode("ascii")
        rel = path_b.decode("utf-8")
        if mode in ("100644", "100755"):
            tracked_regular.append(rel)
        else:
            non_regular.append({"mode": mode, "path": rel})

    # Independent denominator confirmation via git ls-tree --name-only -r -z.
    ls_names = [
        p.decode("utf-8")
        for p in subprocess.check_output(
            ["git", "-C", str(repo), "ls-tree", "-r", "--name-only", "-z", source_commit]
        ).split(b"\0")
        if p
    ]
    denom_confirmed = len(tracked_regular) + len(non_regular) == len(ls_names)

    subject_paths = [PENDING_REL, HISTORY_REL, CAP1_VIEWS_REL]
    subjects: dict[str, dict[str, object]] = {}
    historical_digests: dict[str, dict[str, list[str]]] = {}

    for rel in subject_paths:
        blob = _git_show_blob(repo, source_commit, rel)
        py_sha = sha256_hex(blob)
        sys_sha = _external_sha256(blob, ["sha256sum"])
        ssl_sha = _external_sha256(blob, ["openssl", "dgst", "-sha256"])
        if not (py_sha == sys_sha == ssl_sha):
            raise SplitError(f"independent SHA-256 mismatch on {rel}")
        commits = run_git(
            repo, "log", "--format=%H", "--follow", source_commit, "--", rel,
            text=True,
            check=True,
        ).stdout.splitlines()
        seen_hist: dict[str, list[str]] = {}
        for c in commits:
            proc = subprocess.run(
                ["git", "-C", str(repo), "show", f"{c}:{rel}"],
                capture_output=True,
                check=False,
            )
            if proc.returncode != 0:
                continue
            h = sha256_hex(proc.stdout)
            seen_hist.setdefault(h, []).append(c)
        historical_digests[rel] = seen_hist
        subjects[rel] = {
            "path": rel,
            "bytes": len(blob),
            "lines": len(blob.splitlines()),
            "sha256": py_sha,
            "sha256ConfirmedBy": ["python:hashlib.sha256", "sha256sum", "openssl dgst -sha256"],
            "gitBlobOid": git_blob_oid(blob).decode("ascii"),
            "historyCommits": len(commits),
            "distinctHistoricalDigests": len(seen_hist),
        }

    # Build lookup for ALL subject paths' current + historical digests.
    lookup_digests: dict[str, tuple[str, bool, str]] = {}
    for rel in subject_paths:
        cur_h = str(subjects[rel]["sha256"])
        for h, cs in historical_digests[rel].items():
            lookup_digests[h] = (rel, h == cur_h, cs[0])

    # Batch-read all blobs at source_commit via git cat-file --batch using a
    # seekable TemporaryFile as stdin (avoids pipe buffer deadlock on 13k+ paths).
    cat_input = "".join(f"{source_commit}:{p}\n" for p in tracked_regular).encode("utf-8")
    with tempfile.TemporaryFile() as stdin_fh:
        stdin_fh.write(cat_input)
        stdin_fh.seek(0)
        proc = subprocess.Popen(
            ["git", "-C", str(repo), "cat-file", "--batch"],
            stdin=stdin_fh,
            stdout=subprocess.PIPE,
        )
        assert proc.stdout is not None

        path_hits: dict[str, list[str]] = {rel: [] for rel in subject_paths}
        basename_hits: dict[str, list[str]] = {rel: [] for rel in subject_paths}
        preservation_citers: dict[str, list[str]] = {rel: [] for rel in subject_paths}
        current_digest_hits: list[dict[str, object]] = []
        historical_digest_hits: list[dict[str, object]] = []
        act_record_paths = {
            ".syzygy/governance/decisions/ACCEPTANCE-ACT-RECORD.md",
            ".syzygy/governance/contracts/candidates/FINAL-FOUNDATIONAL-CONTRACT-ACCEPTANCE-RECORD.md",
            "scripts/syzygy_gov/act_ledger.json",
        }
        act_record_hits: list[dict[str, object]] = []

        for rel in tracked_regular:
            header = proc.stdout.readline().decode("utf-8").strip()
            parts = header.split()
            if len(parts) < 3 or parts[1] != "blob":
                raise SplitError(f"unexpected git cat-file header for {rel}: {header!r}")
            size = int(parts[2])
            data = proc.stdout.read(size)
            proc.stdout.read(1)  # trailing LF
            try:
                txt = data.decode("utf-8")
            except UnicodeDecodeError:
                continue

            for target in subject_paths:
                bn = pathlib.Path(target).name
                if target in txt:
                    path_hits[target].append(rel)
                if bn in txt:
                    basename_hits[target].append(rel)
                    if PRESERVATION_RE.search(txt):
                        preservation_citers[target].append(rel)
                    if rel in act_record_paths:
                        act_record_hits.append({"file": rel, "target": target, "match": "basename"})

            for m in HEX64_RE.finditer(txt):
                d = m.group(0).lower()
                if d in lookup_digests:
                    target, is_cur, latest_commit = lookup_digests[d]
                    line_no = txt.count("\n", 0, m.start()) + 1
                    hit = {
                        "file": rel,
                        "line": line_no,
                        "target": target,
                        "sha256": d,
                        "latestCommitForDigest": latest_commit,
                        "isCurrentAtSourceCommit": is_cur,
                    }
                    if is_cur:
                        current_digest_hits.append(hit)
                    else:
                        historical_digest_hits.append(hit)
                    if rel in act_record_paths:
                        act_record_hits.append({"file": rel, "target": target, "match": f"digest:{d}"})

        proc.wait()
        if proc.returncode != 0:
            raise SplitError("git cat-file --batch exited non-zero")

    # Independent second method for current digests and hit digests: git grep -i -F at source_commit.
    independent_current_digest_counts: dict[str, int] = {}
    for target in subject_paths:
        d = str(subjects[target]["sha256"])
        g = subprocess.run(
            ["git", "-C", str(repo), "grep", "-i", "-F", "-l", d, source_commit],
            capture_output=True,
            text=True,
            check=False,
        )
        hits = [ln for ln in g.stdout.splitlines() if ln.strip()]
        independent_current_digest_counts[target] = len(hits)

    # Confirm historical digest hits via git grep -i -F on every unique hit digest.
    unique_hist_digests = sorted({str(h["sha256"]) for h in historical_digest_hits})
    hist_confirmed_files: set[tuple[str, str]] = set()
    for d in unique_hist_digests:
        g = subprocess.run(
            ["git", "-C", str(repo), "grep", "-i", "-F", "-l", d, source_commit],
            capture_output=True,
            text=True,
            check=False,
        )
        for ln in g.stdout.splitlines():
            if ":" in ln:
                _, fpath = ln.split(":", 1)
                hist_confirmed_files.add((fpath, d))
    python_hist_file_digest_pairs = {
        (str(h["file"]), str(h["sha256"])) for h in historical_digest_hits
    }

    # Verify CC-SEC-3 candidate package and raw review intact at source_commit.
    cc_sums_bytes = _git_show_blob(repo, source_commit, f"{CC_SEC_3_DIR_REL}/SHA256SUMS")
    cc_raw_bytes = _git_show_blob(repo, source_commit, CC_SEC_3_RAW_REL)
    cc_camp_bytes = _git_show_blob(repo, source_commit, CC_SEC_3_CAMPAIGN_REL)
    cc_hist_pending = _git_show_blob(repo, CC_SEC_3_REVIEW_COMMIT, PENDING_REL)
    cc_rows: list[dict[str, object]] = []
    for line in cc_sums_bytes.decode("utf-8").splitlines():
        if not line.strip():
            continue
        expected_sha, rel_path = line.split("  ", 1)
        if rel_path == PENDING_REL:
            live_sha = str(subjects[PENDING_REL]["sha256"])
            hist_sha = sha256_hex(cc_hist_pending)
            cc_rows.append(
                {
                    "path": rel_path,
                    "manifestSha256": expected_sha,
                    "matchesCurrentHead": live_sha == expected_sha,
                    "matchesHistoricalReviewCommitBlob": hist_sha == expected_sha,
                }
            )
        else:
            pkg_blob = _git_show_blob(repo, source_commit, rel_path)
            cc_rows.append(
                {
                    "path": rel_path,
                    "manifestSha256": expected_sha,
                    "matchesCurrentHead": sha256_hex(pkg_blob) == expected_sha,
                }
            )

    source_ledger = extract_source_ledger(
        _git_show_blob(repo, source_commit, PENDING_REL),
        _git_show_blob(repo, source_commit, HISTORY_REL),
    )

    # Derive CC-SEC-3 commit distance, A-12/A-13 presence, and legacy reader presence dynamically.
    anc_proc = run_git(
        repo, "merge-base", "--is-ancestor", CC_SEC_3_REVIEW_COMMIT, source_commit
    )
    if anc_proc.returncode == 0:
        commits_past_cc_sec_3: int | None = int(
            run_git(
                repo,
                "rev-list",
                "--count",
                f"{CC_SEC_3_REVIEW_COMMIT}..{source_commit}",
                "--",
                PENDING_REL,
                text=True,
                check=True,
            ).stdout.strip()
        )
    else:
        commits_past_cc_sec_3 = None

    adoptions_proc = subprocess.run(
        [
            "git",
            "-C",
            str(repo),
            "show",
            f"{source_commit}:.syzygy/governance/decisions/AGENT-ADOPTIONS.md",
        ],
        capture_output=True,
        check=False,
    )
    adoptions_text = (
        adoptions_proc.stdout.decode("utf-8", "replace")
        if adoptions_proc.returncode == 0
        else ""
    )
    a12_present = "| A-12 |" in adoptions_text
    a13_present = "| A-13 |" in adoptions_text

    cc_pending_row = next(
        (r for r in cc_rows if r["path"] == PENDING_REL), None
    )
    cc_pending_matches_head = bool(
        cc_pending_row and cc_pending_row.get("matchesCurrentHead")
    )
    cc_manifest_pending_sha = (
        str(cc_pending_row["manifestSha256"]) if cc_pending_row else ""
    )

    tracked_set = set(tracked_regular)
    legacy_reader_candidates = (
        "scripts/install_redis_local_agent_sitting.py",
        "packages/polaris-dossier/src/gate-acts.test.ts",
    )
    present_legacy_readers = [p for p in legacy_reader_candidates if p in tracked_set]
    row_ids = [r.row_id for r in source_ledger.rows]

    binding_conclusion = _evaluate_binding_conclusion(
        subject_paths,
        act_record_hits,
        current_digest_hits,
        independent_current_digest_counts,
    )

    return {
        "schema": "syzygy-frozen-premise-ledger/1",
        "bead": "syzygy-bpyt.9.4",
        "sourceCommit": source_commit,
        "authority": {
            "direction": ".syzygy/governance/decisions/OWNER-DIRECTION-GREENFIELD-PARITY-ANSWERS-2026-10-21.md",
            "clause": "GP-Q0 Part 3, bead 9.4 (already authorized; not re-asked)",
        },
        "trackedDenominator": {
            "gitLsTreeRegularFiles": len(tracked_regular),
            "gitLsTreeNonRegularEntries": len(non_regular),
            "gitLsTreeNameOnlyTotal": len(ls_names),
            "confirmed": denom_confirmed,
        },
        "predicates": {
            "exactPath": "literal UTF-8 substring match of repo-relative path across all tracked regular files",
            "basename": "literal UTF-8 substring match of file basename across all tracked regular files",
            "currentDigest": "case-insensitive 64-hex token match of current SHA-256, confirmed independently via git grep -i -F",
            "historicalDigest": "case-insensitive 64-hex token match across all git-log --follow historical SHA-256 digests, confirmed independently via git grep -i -F",
            "preservationLanguage": PRESERVATION_RE.pattern,
            "actRecordsAndLedger": sorted(act_record_paths),
        },
        "subjects": subjects,
        "sweepResults": {
            "pathHitsCount": {k: len(v) for k, v in path_hits.items()},
            "basenameHitsCount": {k: len(v) for k, v in basename_hits.items()},
            "preservationLanguageBasenameCitersCount": {
                k: len(v) for k, v in preservation_citers.items()
            },
            "actRecordAndLedgerHits": act_record_hits,
            "currentDigestHits": current_digest_hits,
            "independentGitGrepCurrentDigestCounts": independent_current_digest_counts,
            "historicalDigestHitsCount": len(historical_digest_hits),
            "historicalDigestHitsIndependentSetMatch": (
                python_hist_file_digest_pairs == hist_confirmed_files
            ),
            "historicalDigestHits": historical_digest_hits,
        },
        "ccSec3Disposition": {
            "candidateDir": CC_SEC_3_DIR_REL,
            "manifestPath": f"{CC_SEC_3_DIR_REL}/SHA256SUMS",
            "manifestSha256": sha256_hex(cc_sums_bytes),
            "rawReviewPath": CC_SEC_3_RAW_REL,
            "rawReviewSha256": sha256_hex(cc_raw_bytes),
            "campaignPath": CC_SEC_3_CAMPAIGN_REL,
            "campaignSha256": sha256_hex(cc_camp_bytes),
            "historicalReviewCommit": CC_SEC_3_REVIEW_COMMIT,
            "pendingCommitsPastHistoricalReview": commits_past_cc_sec_3,
            "manifestRows": cc_rows,
            "disposition": _format_cc_sec_3_disposition(
                source_commit=source_commit,
                pending_matches_manifest=cc_pending_matches_head,
                commits_past_review=commits_past_cc_sec_3,
                live_pending_sha=str(subjects[PENDING_REL]["sha256"]),
                manifest_pending_sha=cc_manifest_pending_sha,
                a12_present=a12_present,
                a13_present=a13_present,
            ),
        },
        "currentRegisterStateAtSourceCommit": {
            "openRowCount": len(source_ledger.rows),
            "rowIds": row_ids,
            "movedQuoteSpansCount": len(source_ledger.quote_spans),
            "datedQuoteStartsCount": sum(
                s.dated_starts_count for s in source_ledger.quote_spans
            ),
            "presentLegacyP104Readers": present_legacy_readers,
            "legacyP104AndDossierNote": _format_legacy_p104_note(
                source_commit=source_commit,
                row_ids=row_ids,
                present_legacy_readers=present_legacy_readers,
            ),
        },
        "bindingConclusion": binding_conclusion,
    }


def _synthetic_populated_pair() -> tuple[bytes, bytes]:
    pending = (
        "# Pending owner decisions \u2014 register\n"
        "\n"
        "> **Status: every item below is PENDING. This file decides nothing, adopts\n"
        "> nothing, accepts nothing.**\n"
        ">\n"
        "> **As-of: 2026-08-17** \u2014 refactored (convergence pass).\n"
        ">\n"
        "> **Updated 2026-10-08 (first Redis run blockers):** **P-105, P-106 and P-107\n"
        "> added**: Now **34** rows under the open heading below and **5**\n"
        "> acceptance-act rows, **39** in all.\n"
        "\n"
        "> **Updated 2026-11-04 (CC-SEC-3 draft):** **P-117 added** for attended\n"
        "> session amendment. Now **35** rows total.\n"
        "\n"
        f"{OPEN_HEADING}\n"
        "\n"
        "| # | Decision | Type | Owning record |\n"
        "|---|---|---|---|\n"
        "| P-25(c) | Sub-lettered open decision | doctrine | `DOCTRINE-AMENDMENT-ACTUATOR-DEFINITION.md` |\n"
        "| P-53 | Launch-gate v2.5 resolved row | process | `LAUNCH-GATE-V2.5-AUTHORITY-DECISION.md` |\n"
        "| P-104 | [Observed] **Resolved 2026-10-07:** Redis sitting acts | sitting | `REDIS-LOCAL-AGENT-SITTING-DIRECTION.md` |\n"
        "| P-105 | Resolved blocker 1 | policy | `DOSSIER-BLOCKERS-DECISION-PACKET-2026-10-08.md` |\n"
        "| P-106 | Resolved blocker 2 | policy | `DOSSIER-BLOCKERS-DECISION-PACKET-2026-10-08.md` |\n"
        "| P-107 | Resolved blocker 3 | spec | `DOSSIER-BLOCKERS-DECISION-PACKET-2026-10-08.md` |\n"
        "| P-117 | CC-SEC-3 attended-session candidate packet (unreviewed) | craft | `cc-sec-3-attended-session-amendment/OWNER-DECISION-PACKET.md` |\n"
        "\n"
        "**Nothing in this register is self-executing.** An owner decision is\n"
        "recorded from the owner's own words in a dated record in this directory.\n"
    ).encode("utf-8")

    history = (
        "# Decision history \u2014 resolved rows and register chronology\n"
        "\n"
        "## Resolved on 2026-08-16\n"
        "\n"
        "| # | What happened |\n"
        "|---|---|\n"
        "| P-31 | **Ruled.** Recorded as SDR-34. |\n"
    ).encode("utf-8")
    return pending, history


def run_selftest(repo: pathlib.Path) -> int:
    runner = ExpectRunner()

    # 1. Populated synthetic pre-triage register happy path & exact row/quote conservation.
    syn_pending, syn_history = _synthetic_populated_pair()
    resolved_ids = frozenset({"P-53", "P-105", "P-106", "P-107"})
    compat_ids = frozenset({"P-104"})
    row_statuses = {"P-25(c)": "Pending", "P-117": "Candidate"}

    out_p, out_h, syn_ledger = transform_split(
        syn_pending,
        syn_history,
        as_of_date="2026-12-11",
        source_commit="1234567890abcdef1234567890abcdef12345678",
        resolved_ids=resolved_ids,
        compat_resolved_ids=compat_ids,
        row_statuses=row_statuses,
        expect_pending_sha256=sha256_hex(syn_pending),
        expect_history_sha256=sha256_hex(syn_history),
    )
    errs = verify_split(
        syn_pending,
        syn_history,
        out_p,
        out_h,
        resolved_ids=resolved_ids,
        compat_resolved_ids=compat_ids,
    )
    runner.expect(
        "populated synthetic split passes conservation",
        not errs and len(syn_ledger.rows) == 7 and len(syn_ledger.quote_spans) == 2,
        f"errors={errs}, rows={len(syn_ledger.rows)}, spans={len(syn_ledger.quote_spans)}",
    )

    # 2. Idempotency: second application is an exact byte-for-byte no-op.
    out_p2, out_h2, _ = transform_split(
        out_p,
        out_h,
        as_of_date="2026-12-11",
        source_commit="1234567890abcdef1234567890abcdef12345678",
        resolved_ids=resolved_ids,
        compat_resolved_ids=compat_ids,
        row_statuses=row_statuses,
    )
    runner.expect(
        "second application is an exact byte-for-byte no-op",
        out_p2 == out_p and out_h2 == out_h,
        "identical" if (out_p2 == out_p and out_h2 == out_h) else "changed",
    )

    # 3. Negative: deleted row detected.
    del_p = out_p.replace(
        b"| P-117 | Candidate | CC-SEC-3 attended-session candidate packet (unreviewed) | craft | `cc-sec-3-attended-session-amendment/OWNER-DECISION-PACKET.md` |\n",
        b"",
    )
    assert del_p != out_p
    del_errs = verify_split(
        syn_pending, syn_history, del_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "deleted row (P-117) detected",
        any("deleted row id P-117" in e for e in del_errs),
        del_errs,
    )

    # 4. Negative: duplicated row in live register detected.
    p25_line = b"| P-25(c) | Pending | Sub-lettered open decision | doctrine | `DOCTRINE-AMENDMENT-ACTUATOR-DEFINITION.md` |\n"
    dup_p = out_p.replace(p25_line, p25_line + p25_line, 1)
    assert dup_p != out_p
    dup_errs = verify_split(
        syn_pending, syn_history, dup_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "duplicated row in pending register detected",
        any("duplicated row id P-25(c)" in e for e in dup_errs),
        dup_errs,
    )

    # 5. Negative: duplicated row across both destinations detected.
    p53_open = b"| P-53 | Pending | Launch-gate v2.5 resolved row | process | `LAUNCH-GATE-V2.5-AUTHORITY-DECISION.md` |\n"
    dup_both_p = out_p.replace(p25_line, p25_line + p53_open, 1)
    dup_both_errs = verify_split(
        syn_pending, syn_history, dup_both_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "duplicated row across both destinations (P-53) detected",
        any("both PENDING-OWNER-DECISIONS.md and DECISION-HISTORY.md" in e for e in dup_both_errs),
        dup_both_errs,
    )

    # 6. Negative: altered old cell in live open row detected.
    alt_open_p = out_p.replace(b"(unreviewed)", b"(reviewed)")
    assert alt_open_p != out_p
    alt_open_errs = verify_split(
        syn_pending, syn_history, alt_open_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "altered original cell in open row (P-117) detected",
        any("open row P-117 original cells altered" in e for e in alt_open_errs),
        alt_open_errs,
    )

    # 7. Negative: altered old cell/count in moved resolved row detected.
    alt_res_h = out_h.replace(b"v2.5 resolved row", b"v2.6 resolved row")
    assert alt_res_h != out_h
    alt_res_errs = verify_split(
        syn_pending, syn_history, out_p, alt_res_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "altered original cell in moved resolved row (P-53) detected",
        any("resolved row P-53 original cells altered" in e for e in alt_res_errs),
        alt_res_errs,
    )

    # 8. Negative: lost/changed quote byte (altered historical count in moved quote) detected.
    alt_q_h = out_h.replace(b"Now **34** rows", b"Now **35** rows")
    assert alt_q_h != out_h
    alt_q_errs = verify_split(
        syn_pending, syn_history, out_p, alt_q_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "changed quote byte / altered historical count in moved blockquote detected",
        any("quote span #1" in e and "missing or altered" in e for e in alt_q_errs),
        alt_q_errs,
    )

    # 9. Negative: append-only violation on existing history prefix detected.
    alt_pref_h = out_h.replace(b"SDR-34", b"SDR-35", 1)
    assert alt_pref_h != out_h
    alt_pref_errs = verify_split(
        syn_pending, syn_history, out_p, alt_pref_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "altered existing DECISION-HISTORY.md prefix detected",
        any("append-only violation" in e for e in alt_pref_errs),
        alt_pref_errs,
    )

    # 10. Negative: stale preimage from an appended fresh-main row refused; fresh regenerate retains it.
    appended_pending = syn_pending.replace(
        b"\n**Nothing in this register",
        b"| P-122 | Newly appended fresh-main owner row | doctrine | `NEW-RECORD.md` |\n\n**Nothing in this register",
        1,
    )
    assert appended_pending != syn_pending
    stale_msg = refused(
        lambda: transform_split(
            appended_pending,
            syn_history,
            as_of_date="2026-12-11",
            source_commit="1234567890abcdef1234567890abcdef12345678",
            resolved_ids=resolved_ids,
            compat_resolved_ids=compat_ids,
            expect_pending_sha256=sha256_hex(syn_pending),
            expect_history_sha256=sha256_hex(syn_history),
        ),
        SplitPreimageError,
    )
    runner.expect(
        "stale preimage from appended row (P-122) refused",
        stale_msg is not None and "stale PENDING-OWNER-DECISIONS.md preimage" in stale_msg,
        stale_msg,
    )

    stale_hist_msg = refused(
        lambda: transform_split(
            syn_pending,
            syn_history + b"\n<!-- appended concurrently -->\n",
            as_of_date="2026-12-11",
            source_commit="1234567890abcdef1234567890abcdef12345678",
            resolved_ids=resolved_ids,
            compat_resolved_ids=compat_ids,
            expect_pending_sha256=sha256_hex(syn_pending),
            expect_history_sha256=sha256_hex(syn_history),
        ),
        SplitPreimageError,
    )
    runner.expect(
        "stale DECISION-HISTORY.md preimage refused",
        stale_hist_msg is not None and "stale DECISION-HISTORY.md preimage" in stale_hist_msg,
        stale_hist_msg,
    )

    fresh_p, fresh_h, _ = transform_split(
        appended_pending,
        syn_history,
        as_of_date="2026-12-11",
        source_commit="1234567890abcdef1234567890abcdef12345678",
        resolved_ids=resolved_ids,
        compat_resolved_ids=compat_ids,
        row_statuses=row_statuses,
    )
    fresh_errs = verify_split(
        appended_pending,
        syn_history,
        fresh_p,
        fresh_h,
        resolved_ids=resolved_ids,
        compat_resolved_ids=compat_ids,
    )
    runner.expect(
        "fresh regeneration retains newly appended row (P-122)",
        not fresh_errs and b"| P-122 | Pending | Newly appended fresh-main owner row | doctrine | `NEW-RECORD.md` |" in fresh_p,
        f"errors={fresh_errs}",
    )

    # 11. Negative: partial application (dated quote still left in live register) detected.
    partial_p = out_p.replace(
        f"{OPEN_HEADING}\n".encode("utf-8"),
        f"{OPEN_HEADING}\n\n> **Updated 2026-11-04 (leftover):** partial apply.\n".encode("utf-8"),
        1,
    )
    partial_errs = verify_split(
        syn_pending, syn_history, partial_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "partial application (dated quote remaining in live register) detected",
        any("partial split" in e for e in partial_errs),
        partial_errs,
    )

    # 12. Negative: repeated application (duplicate moved section & quote span) detected.
    repeat_h = out_h + out_h[len(syn_history) :]
    repeat_errs = verify_split(
        syn_pending, syn_history, out_p, repeat_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "repeated application (duplicate moved section / quote span) detected",
        any("expected exactly 1 moved register notes section" in e for e in repeat_errs)
        and any("duplicated 2 times" in e for e in repeat_errs),
        repeat_errs,
    )
    repeat_transform_msg = refused(
        lambda: transform_split(
            syn_pending,
            out_h,
            as_of_date="2026-12-11",
            source_commit="1234567890abcdef1234567890abcdef12345678",
            resolved_ids=resolved_ids,
            compat_resolved_ids=compat_ids,
        ),
        SplitError,
    )
    runner.expect(
        "transform_split refuses repeated apply against already-appended history",
        repeat_transform_msg is not None and "repeated/partial application refused" in repeat_transform_msg,
        repeat_transform_msg,
    )

    # 13. Negative: compatibility row P-104 mutated or placed in Open or copied to history.
    bad_p104_p = out_p.replace(b"Redis sitting acts", b"Redis sitting acts edited")
    bad_p104_errs = verify_split(
        syn_pending, syn_history, bad_p104_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "altered compatibility row (P-104) detected",
        any("compatibility row P-104 was not preserved byte-identically" in e for e in bad_p104_errs),
        bad_p104_errs,
    )
    p104_line = b"| P-104 | [Observed] **Resolved 2026-10-07:** Redis sitting acts | sitting | `REDIS-LOCAL-AGENT-SITTING-DIRECTION.md` |\n"
    copied_p104_h = out_h + b"\n" + p104_line
    copied_p104_errs = verify_split(
        syn_pending, syn_history, out_p, copied_p104_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "compatibility row (P-104) copied into DECISION-HISTORY.md detected",
        any("compatibility row P-104 must not be copied" in e for e in copied_p104_errs),
        copied_p104_errs,
    )

    p104_in_open_p = out_p.replace(
        p25_line, p25_line + p104_line, 1
    ).replace(
        f"\n{COMPAT_HEADING}\n\n"
        "Resolved compatibility row(s) retained verbatim here without an inserted\n"
        "status column for compatibility with existing exact-row readers; not open\n"
        "items.\n\n"
        "| # | Decision | Type | Owning record |\n"
        "|---|---|---|---|\n"
        .encode("utf-8") + p104_line,
        b"",
    )
    p104_open_errs = verify_split(
        syn_pending, syn_history, p104_in_open_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "compatibility row (P-104) placed in Open section detected",
        any("compatibility row P-104 must sit under" in e for e in p104_open_errs),
        p104_open_errs,
    )

    p104_status_p = out_p.replace(
        f"{COMPAT_HEADING}\n\n"
        "Resolved compatibility row(s) retained verbatim here without an inserted\n"
        "status column for compatibility with existing exact-row readers; not open\n"
        "items.\n\n"
        "| # | Decision | Type | Owning record |\n"
        "|---|---|---|---|\n"
        .encode("utf-8") + p104_line,
        f"{COMPAT_HEADING}\n\n"
        "Resolved compatibility row(s) retained verbatim here without an inserted\n"
        "status column for compatibility with existing exact-row readers; not open\n"
        "items.\n\n"
        "| # | Status | Decision | Type | Owning record |\n"
        "|---|---|---|---|---|\n"
        "| P-104 | Resolved | [Observed] **Resolved 2026-10-07:** Redis sitting acts | sitting | `REDIS-LOCAL-AGENT-SITTING-DIRECTION.md` |\n"
        .encode("utf-8"),
        1,
    )
    p104_status_errs = verify_split(
        syn_pending, syn_history, p104_status_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "compatibility row (P-104) with inserted Status cell detected",
        any("compatibility row P-104 must not gain an inserted Status cell" in e for e in p104_status_errs),
        p104_status_errs,
    )

    # Resolved row P-53 left in Open (not moved to history).
    p53_hist_line = b"| P-53 | Launch-gate v2.5 resolved row | process | `LAUNCH-GATE-V2.5-AUTHORITY-DECISION.md` |\n"
    p53_stuck_p = out_p.replace(p25_line, p25_line + p53_open, 1)
    p53_stuck_h = out_h.replace(p53_hist_line, b"", 1)
    p53_stuck_errs = verify_split(
        syn_pending, syn_history, p53_stuck_p, p53_stuck_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "resolved row (P-53) left in Open section detected",
        any("resolved row P-53 must leave PENDING-OWNER-DECISIONS.md" in e for e in p53_stuck_errs),
        p53_stuck_errs,
    )

    # Open row with empty Status cell detected.
    empty_status_p = out_p.replace(b"| P-117 | Candidate |", b"| P-117 |  |", 1)
    empty_status_errs = verify_split(
        syn_pending, syn_history, empty_status_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "open row (P-117) with blank Status cell detected",
        any("open row P-117 lacks an explicit non-empty Status cell" in e for e in empty_status_errs),
        empty_status_errs,
    )

    # Unexpected extra row injected into live register detected.
    extra_row_p = out_p.replace(
        p25_line, p25_line + b"| P-999 | Phantom row | doctrine | `PHANTOM.md` |\n", 1
    )
    extra_row_errs = verify_split(
        syn_pending, syn_history, extra_row_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "unexpected extra row (P-999) detected",
        any("unexpected extra row id P-999" in e for e in extra_row_errs),
        extra_row_errs,
    )

    # 14. Negative: missing structural invariants (As-of, Open heading, Status column, history link).
    no_asof_p = out_p.replace(b"As-of: 2026-12-11", b"Date: unknown")
    no_asof_errs = verify_split(
        syn_pending, syn_history, no_asof_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "missing As-of in first 40 lines detected",
        any("first 40 lines" in e for e in no_asof_errs),
        no_asof_errs,
    )

    no_status_p = out_p.replace(
        b"| # | Status | Decision | Type | Owning record |\n|---|---|---|---|---|\n",
        b"| # | Decision | Type | Owning record |\n|---|---|---|---|\n",
    )
    no_status_errs = verify_split(
        syn_pending, syn_history, no_status_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "missing explicit Status column in Open table detected",
        any("lacks explicit Status column" in e for e in no_status_errs),
        no_status_errs,
    )

    no_link_p = out_p.replace(b"DECISION-HISTORY.md", b"ELSEWHERE.md")
    no_link_errs = verify_split(
        syn_pending, syn_history, no_link_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "missing DECISION-HISTORY.md link detected",
        any("lacks a link to DECISION-HISTORY.md" in e for e in no_link_errs),
        no_link_errs,
    )

    no_open_p = out_p.replace(OPEN_HEADING.encode("utf-8"), b"## Other heading")
    no_open_errs = verify_split(
        syn_pending, syn_history, no_open_p, out_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "missing required Open heading detected",
        any("lacks required heading" in e for e in no_open_errs),
        no_open_errs,
    )

    # 15. Negative: quote-span order inversion detected.
    s0 = syn_ledger.quote_spans[0].raw_bytes
    s1 = syn_ledger.quote_spans[1].raw_bytes
    swapped_h = out_h.replace(s0 + b"\n" + s1, s1 + b"\n" + s0, 1)
    assert swapped_h != out_h
    swap_errs = verify_split(
        syn_pending, syn_history, out_p, swapped_h, resolved_ids=resolved_ids, compat_resolved_ids=compat_ids
    )
    runner.expect(
        "out-of-order moved quote spans detected",
        any("out of chronological order" in e for e in swap_errs),
        swap_errs,
    )

    # 16. Fail-closed binding conclusion & dynamic premise disposition helpers.
    s_paths = [PENDING_REL, HISTORY_REL, CAP1_VIEWS_REL]
    clean_bind = _evaluate_binding_conclusion(
        s_paths, [], [], {PENDING_REL: 0, HISTORY_REL: 0, CAP1_VIEWS_REL: 0}
    )
    runner.expect(
        "binding conclusion clears when primary and independent counts agree at zero",
        clean_bind["boundByPerformedOrPreparedOwnerAct"] is False
        and clean_bind["safeToProceedUnderGpQ0Part3"] is True
        and clean_bind["primaryVsIndependentCurrentDigestAgree"] is True,
        clean_bind,
    )

    ind_only_bind = _evaluate_binding_conclusion(
        s_paths, [], [], {PENDING_REL: 0, HISTORY_REL: 0, CAP1_VIEWS_REL: 1}
    )
    runner.expect(
        "binding conclusion fails closed when independent git grep reports a hit",
        ind_only_bind["boundByPerformedOrPreparedOwnerAct"] is True
        and ind_only_bind["safeToProceedUnderGpQ0Part3"] is False
        and ind_only_bind["primaryVsIndependentCurrentDigestAgree"] is False,
        ind_only_bind,
    )

    prim_disagree_bind = _evaluate_binding_conclusion(
        s_paths,
        [],
        [{"file": "some/manifest.json", "target": CAP1_VIEWS_REL, "sha256": "a" * 64}],
        {PENDING_REL: 0, HISTORY_REL: 0, CAP1_VIEWS_REL: 0},
    )
    runner.expect(
        "binding conclusion fails closed when primary hit disagrees with independent count",
        prim_disagree_bind["boundByPerformedOrPreparedOwnerAct"] is True
        and prim_disagree_bind["safeToProceedUnderGpQ0Part3"] is False
        and prim_disagree_bind["primaryVsIndependentCurrentDigestAgree"] is False,
        prim_disagree_bind,
    )

    both_hit_bind = _evaluate_binding_conclusion(
        s_paths,
        [],
        [{"file": "some/manifest.json", "target": CAP1_VIEWS_REL, "sha256": "a" * 64}],
        {PENDING_REL: 0, HISTORY_REL: 0, CAP1_VIEWS_REL: 1},
    )
    runner.expect(
        "binding conclusion fails closed when both primary and independent agree on a hit",
        both_hit_bind["boundByPerformedOrPreparedOwnerAct"] is True
        and both_hit_bind["safeToProceedUnderGpQ0Part3"] is False
        and both_hit_bind["primaryVsIndependentCurrentDigestAgree"] is True,
        both_hit_bind,
    )

    act_bind = _evaluate_binding_conclusion(
        s_paths,
        [{"file": ".syzygy/governance/decisions/ACCEPTANCE-ACT-RECORD.md", "target": PENDING_REL, "match": "basename"}],
        [],
        {PENDING_REL: 0, HISTORY_REL: 0, CAP1_VIEWS_REL: 0},
    )
    runner.expect(
        "binding conclusion fails closed on act-record hit",
        act_bind["boundByPerformedOrPreparedOwnerAct"] is True
        and act_bind["safeToProceedUnderGpQ0Part3"] is False,
        act_bind,
    )

    overlap_disp = _format_cc_sec_3_disposition(
        source_commit="1c9acf2e54d4fd385f3098750f3e260c983c7f71",
        pending_matches_manifest=True,
        commits_past_review=0,
        live_pending_sha="33b4fa61" + "0" * 56,
        manifest_pending_sha="33b4fa61" + "0" * 56,
        a12_present=False,
        a13_present=False,
    )
    diverged_disp = _format_cc_sec_3_disposition(
        source_commit=DEFAULT_SOURCE_COMMIT,
        pending_matches_manifest=False,
        commits_past_review=12,
        live_pending_sha="023d057a" + "0" * 56,
        manifest_pending_sha="33b4fa61" + "0" * 56,
        a12_present=True,
        a13_present=True,
    )
    runner.expect(
        "CC-SEC-3 disposition branches dynamically on manifest match and commit distance",
        "Active reviewed-subject overlap" in overlap_disp
        and "moved 12 commit(s)" in diverged_disp
        and "A-12" in diverged_disp,
        {"overlap": overlap_disp[:60], "diverged": diverged_disp[:80]},
    )

    pop_note = _format_legacy_p104_note(
        source_commit="1c9acf2e54d4fd385f3098750f3e260c983c7f71",
        row_ids=["P-104", "P-117"],
        present_legacy_readers=["scripts/install_redis_local_agent_sitting.py"],
    )
    empty_note = _format_legacy_p104_note(
        source_commit=DEFAULT_SOURCE_COMMIT,
        row_ids=[],
        present_legacy_readers=[],
    )
    runner.expect(
        "legacy P-104 state note branches dynamically on row count and tracked readers",
        "holds 2 P-row(s) (P-104 present: True)" in pop_note
        and "holds 0 P-rows" in empty_note,
        {"populated": pop_note[:70], "empty": empty_note[:70]},
    )

    # 17. Live repository check against pre-split commit (when reachable in git).
    check_proc = subprocess.run(
        ["git", "-C", str(repo), "cat-file", "-e", f"{DEFAULT_SOURCE_COMMIT}:{PENDING_REL}"],
        capture_output=True,
        check=False,
    )
    if check_proc.returncode == 0:
        live_before_p = _git_show_blob(repo, DEFAULT_SOURCE_COMMIT, PENDING_REL)
        live_before_h = _git_show_blob(repo, DEFAULT_SOURCE_COMMIT, HISTORY_REL)
        live_sim_p, live_sim_h, live_src = transform_split(
            live_before_p,
            live_before_h,
            as_of_date=DEFAULT_AS_OF,
            source_commit=DEFAULT_SOURCE_COMMIT,
        )
        live_sim_errs = verify_split(live_before_p, live_before_h, live_sim_p, live_sim_h)
        live_sim_p2, live_sim_h2, _ = transform_split(
            live_sim_p,
            live_sim_h,
            as_of_date=DEFAULT_AS_OF,
            source_commit=DEFAULT_SOURCE_COMMIT,
        )
        runner.expect(
            "real pre-split d47ec4699 corpus transforms cleanly and idempotently",
            not live_sim_errs
            and live_sim_p2 == live_sim_p
            and live_sim_h2 == live_sim_h
            and len(live_src.quote_spans) == 43,
            f"errors={live_sim_errs}, spans={len(live_src.quote_spans)}, rows={len(live_src.rows)}",
        )

    print(
        f"\n{runner.total} fixtures, {runner.failed} failing "
        "\u2014 a check that cannot fail is not a check"
    )
    return 1 if runner.failed else 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Split and verify PENDING-OWNER-DECISIONS.md and DECISION-HISTORY.md."
    )
    parser.add_argument(
        "--repo",
        type=pathlib.Path,
        default=ROOT,
        help="Repository root (default: parent of scripts/)",
    )
    parser.add_argument(
        "--source-commit",
        default=DEFAULT_SOURCE_COMMIT,
        help=f"Pre-split source commit (default: {DEFAULT_SOURCE_COMMIT})",
    )
    parser.add_argument(
        "--as-of",
        default=DEFAULT_AS_OF,
        help=f"Live register As-of date YYYY-MM-DD (default: {DEFAULT_AS_OF})",
    )
    parser.add_argument("--expect-pending-sha256", default=None)
    parser.add_argument("--expect-history-sha256", default=None)
    parser.add_argument(
        "--write",
        action="store_true",
        help="Atomically write the split PENDING-OWNER-DECISIONS.md and DECISION-HISTORY.md",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify working-tree split against --source-commit and assert idempotency",
    )
    parser.add_argument(
        "--write-split-ledger",
        type=pathlib.Path,
        default=None,
        help="Write the JSON before/after split conservation ledger to PATH",
    )
    parser.add_argument(
        "--write-premise-ledger",
        type=pathlib.Path,
        default=None,
        help="Write the JSON frozen-premise ledger at --source-commit to PATH",
    )
    parser.add_argument(
        "--selftest",
        action="store_true",
        help="Run built-in conservation, idempotency, and negative-detection fixtures",
    )
    args = parser.parse_args(argv)
    repo = args.repo.resolve()

    if args.selftest:
        return run_selftest(repo)

    if args.write_premise_ledger is not None:
        ledger = build_frozen_premise_ledger(repo, source_commit=args.source_commit)
        args.write_premise_ledger.parent.mkdir(parents=True, exist_ok=True)
        args.write_premise_ledger.write_text(
            json.dumps(ledger, indent=2) + "\n", encoding="utf-8"
        )
        print(
            f"wrote frozen-premise ledger to {args.write_premise_ledger} "
            f"(denominator={ledger['trackedDenominator']['gitLsTreeRegularFiles']}, "
            f"bound={ledger['bindingConclusion']['boundByPerformedOrPreparedOwnerAct']})"
        )
        return 0

    if args.write:
        pending_path = repo / PENDING_REL
        history_path = repo / HISTORY_REL
        before_pending = pending_path.read_bytes()
        before_history = history_path.read_bytes()
        after_pending, after_history, source = transform_split(
            before_pending,
            before_history,
            as_of_date=args.as_of,
            source_commit=args.source_commit,
            expect_pending_sha256=args.expect_pending_sha256,
            expect_history_sha256=args.expect_history_sha256,
        )
        if after_pending == before_pending and after_history == before_history:
            print("no-op: register is already split (0 bytes changed)")
            return 0
        _atomic_write_pair(pending_path, after_pending, history_path, after_history)
        print(
            f"split applied: PENDING {len(before_pending)}->{len(after_pending)} bytes "
            f"({source.pending_lines}->{len(after_pending.splitlines())} lines), "
            f"HISTORY {len(before_history)}->{len(after_history)} bytes, "
            f"rows={len(source.rows)}, moved_quote_spans={len(source.quote_spans)}"
        )
        return 0

    if args.write_split_ledger is not None:
        ledger = build_split_ledger(
            repo, source_commit=args.source_commit, as_of_date=args.as_of
        )
        args.write_split_ledger.parent.mkdir(parents=True, exist_ok=True)
        args.write_split_ledger.write_text(
            json.dumps(ledger, indent=2) + "\n", encoding="utf-8"
        )
        ver = ledger["verification"]
        print(
            f"wrote split ledger to {args.write_split_ledger} "
            f"(passed={ver['passed']}, spans={len(ledger['movedQuoteSpans'])})"
        )
        return 0 if ver["passed"] else 1

    if args.check:
        ledger = build_split_ledger(
            repo, source_commit=args.source_commit, as_of_date=args.as_of
        )
        ver = ledger["verification"]
        if not ver["passed"]:
            print("FAIL  pending-register split conservation check:")
            for err in ver["errors"]:
                print(f"  - {err}")
            if not ver["secondApplicationNoOp"]:
                print("  - second application was not a byte-for-byte no-op")
            return 1
        print(
            f"OK    pending-register split conservation verified against {args.source_commit[:9]} "
            f"(rows {ledger['before']['pending']['rowCount']}=={ledger['after']['pending']['rowCount']}, "
            f"moved quote spans {len(ledger['movedQuoteSpans'])}/{len(ledger['movedQuoteSpans'])} byte-identical, "
            f"history prefix intact, second application no-op)"
        )
        return 0

    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
