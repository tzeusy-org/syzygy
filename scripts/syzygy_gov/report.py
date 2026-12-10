"""Shared reporting, GFM table parsing, raw-review matching, and spec-delta helpers."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
import re

DEFAULT_CANDIDATES = ".syzygy/governance/contracts/candidates"

HISTORY_REVIEW_RAW = re.compile(
    r"docs/evidence/polaris-understanding-reconciliation-2026-09-28/"
    r"HISTORY-REVIEW-[1-9][0-9]*-RAW\.md"
)
PEX_ASSESSMENT_RAW = re.compile(
    r"docs/evidence/syzygy-x0j4/m1f/assessment-[0-9]{4}-[0-9]{2}-[0-9]{2}/"
    r"[A-Z0-9]+(?:-[A-Z0-9]+)*-RAW\.md"
)


def is_raw_review(rel: str, candidates: str = DEFAULT_CANDIDATES) -> bool:
    """Whether ``rel`` is a retained verbatim raw review file."""
    candidate_raw = (
        rel.startswith(f"{candidates}/")
        and "reviews" in rel.split("/")[:-1]
    )
    implementation_raw = (
        rel.startswith("docs/reviews/")
        and rel.endswith("-RAW.md")
    )
    return (
        candidate_raw
        or implementation_raw
        or HISTORY_REVIEW_RAW.fullmatch(rel) is not None
        or PEX_ASSESSMENT_RAW.fullmatch(rel) is not None
    )


_GFM_DELIMITER_CELL = re.compile(r"^:?-{3,}:?$")


def _ends_with_unescaped_pipe(text: str) -> bool:
    """Whether ``text`` ends in a pipe preceded by an even slash run."""
    if not text.endswith("|"):
        return False
    backslashes = 0
    for char in reversed(text[:-1]):
        if char != "\\":
            break
        backslashes += 1
    return backslashes % 2 == 0


def gfm_row_cells(line: str) -> tuple[str, ...] | None:
    """Return cells for a plausible GFM table row, or ``None``."""
    leading = line[:len(line) - len(line.lstrip())]
    if (
        not line.strip()
        or "\t" in leading
        or len(line) - len(line.lstrip(" ")) > 3
    ):
        return None

    text = line.strip()
    cells: list[str] = []
    start = 0
    escaped = False
    for i, char in enumerate(text):
        if char == "\\" and not escaped:
            escaped = True
            continue
        if char == "|" and not escaped:
            cells.append(text[start:i].strip())
            start = i + 1
        escaped = False
    cells.append(text[start:].strip())

    if text.startswith("|"):
        cells = cells[1:]
    if _ends_with_unescaped_pipe(text):
        cells = cells[:-1]
    has_boundary = text.startswith("|") or _ends_with_unescaped_pipe(text)
    return (
        tuple(cells)
        if len(cells) >= 2 or (has_boundary and cells)
        else None
    )


def gfm_data_row(line: str) -> bool:
    """Whether ``line`` can continue a recognized GFM table body."""
    leading = line[:len(line) - len(line.lstrip())]
    return (
        bool(line.strip())
        and "\t" not in leading
        and len(line) - len(line.lstrip(" ")) <= 3
    )


def gfm_table_start(
    lines: Sequence[str],
    index: int,
    fenced: Sequence[bool],
) -> int | None:
    """Return the header width when ``lines[index:index + 2]`` starts a table."""
    if index + 1 >= len(lines) or fenced[index] or fenced[index + 1]:
        return None
    header = gfm_row_cells(lines[index])
    delimiter = gfm_row_cells(lines[index + 1])
    if header is None or delimiter is None or len(header) != len(delimiter):
        return None
    if not all(_GFM_DELIMITER_CELL.fullmatch(cell) for cell in delimiter):
        return None
    return len(header)


class ReconciliationReport:
    """Collect formatted rule check outcomes with examined counts and findings."""

    def __init__(self) -> None:
        self.lines: list[str] = []
        self.failed: set[str] = set()
        self.findings: dict[str, list[str]] = {}

    def add(
        self,
        rid: str,
        title: str,
        examined: int,
        findings: Sequence[str],
        note: str = "",
    ) -> None:
        word = "FAIL" if findings else "OK"
        self.findings[rid] = list(findings)
        if findings:
            self.failed.add(rid)
        tail = f" — {note}" if note else ""
        self.lines.append(
            f"{word:5} {rid}  {title} — {examined} examined, "
            f"{len(findings)} findings{tail}"
        )
        self.lines.extend(f"        {f}" for f in findings)

    def warn(
        self,
        rid: str,
        title: str,
        examined: int,
        findings: Sequence[str],
        note: str = "",
    ) -> None:
        tail = f" — {note}" if note else ""
        word = "WARN" if findings else "OK"
        self.findings[rid] = list(findings)
        self.lines.append(
            f"{word:5} {rid}  {title} — {examined} examined, "
            f"{len(findings)} findings{tail}"
        )
        self.lines.extend(f"        {f}" for f in findings)


# --- OpenSpec delta section/requirement parsing -----------------------------

SECTION_HEADER_RE = re.compile(
    r"^## (ADDED|MODIFIED|REMOVED|RENAMED) Requirements[ \t]*$", re.M
)
REQ_HEADER_RE = re.compile(r"^### Requirement: (.+?)[ \t]*$", re.M)
SCENARIO_RE = re.compile(r"^#### Scenario:", re.M)
RENAME_FROM_RE = re.compile(r"^-\s*FROM:\s*`### Requirement:\s*(.+?)`\s*$", re.M)
RENAME_TO_RE = re.compile(r"^-\s*TO:\s*`### Requirement:\s*(.+?)`\s*$", re.M)


class ScenarioCountError(RuntimeError):
    """Raised when an OpenSpec delta file cannot be parsed cleanly."""


@dataclass
class ReqEntry:
    name: str
    scenario_count: int


@dataclass
class FileDelta:
    added: list[ReqEntry] = field(default_factory=list)
    modified: list[ReqEntry] = field(default_factory=list)
    removed: list[str] = field(default_factory=list)
    renamed: list[tuple[str, str]] = field(default_factory=list)

    def section_kinds(self) -> set[str]:
        kinds: set[str] = set()
        if self.added:
            kinds.add("ADDED")
        if self.modified:
            kinds.add("MODIFIED")
        if self.removed:
            kinds.add("REMOVED")
        if self.renamed:
            kinds.add("RENAMED")
        return kinds


def parse_spec_delta_regex(text: str, source: str) -> FileDelta:
    """Parse ADDED/MODIFIED/REMOVED/RENAMED requirement sections from ``text``."""
    delta = FileDelta()
    section_matches = list(SECTION_HEADER_RE.finditer(text))
    if not section_matches:
        raise ScenarioCountError(
            f"{source}: no '## ... Requirements' section headers found (method 1)"
        )
    for i, m in enumerate(section_matches):
        kind = m.group(1)
        start = m.end()
        end = section_matches[i + 1].start() if i + 1 < len(section_matches) else len(text)
        body = text[start:end]
        if kind == "RENAMED":
            froms = RENAME_FROM_RE.findall(body)
            tos = RENAME_TO_RE.findall(body)
            if len(froms) != len(tos):
                raise ScenarioCountError(
                    f"{source}: RENAMED section FROM/TO count mismatch "
                    f"({len(froms)} vs {len(tos)}) (method 1)"
                )
            for old, new in zip(froms, tos):
                delta.renamed.append((old.strip(), new.strip()))
            continue
        req_matches = list(REQ_HEADER_RE.finditer(body))
        for j, rm in enumerate(req_matches):
            rname = rm.group(1).strip()
            rstart = rm.end()
            rend = req_matches[j + 1].start() if j + 1 < len(req_matches) else len(body)
            rbody = body[rstart:rend]
            scount = len(SCENARIO_RE.findall(rbody))
            if kind == "ADDED":
                delta.added.append(ReqEntry(rname, scount))
            elif kind == "MODIFIED":
                delta.modified.append(ReqEntry(rname, scount))
            elif kind == "REMOVED":
                delta.removed.append(rname)
    return delta
