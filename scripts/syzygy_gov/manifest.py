"""Manifest parsing, finding-marker scanning, and D10 verification helpers."""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from datetime import date as iso_date, datetime
import pathlib
import re

from syzygy_gov.digest import sha256_file, sha256_hex

DECISIONS = pathlib.Path(".syzygy/governance/decisions")
CANDIDATES = pathlib.Path(".syzygy/governance/contracts/candidates")

ROW_RE = re.compile(r"^([0-9a-f]{64})  ([^\n]+)$", re.MULTILINE)
FINDING_MARK_RE = re.compile(r"^(\d+)\.\s", re.MULTILINE)
FINDING_BOLD_RE = re.compile(r"^\*\*Finding (\d+)\b", re.MULTILINE)
FINDING_HEADING_RE = re.compile(r"^#{2,6} (\d+) — ", re.MULTILINE)
FENCE_OPEN_RE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")
ATX_HEADING_RE = re.compile(r"^ {0,3}(#{1,6})(?:[ \t]+|$)")

RAW_FINDING_FORMS = (FINDING_MARK_RE, FINDING_BOLD_RE)
DISPOSITION_FINDING_FORMS = (FINDING_MARK_RE, FINDING_BOLD_RE, FINDING_HEADING_RE)

#: Performed PWB behavior-amendment acts whose manifests supersede earlier rows.
BEHAVIOR_ACT_MANIFESTS: tuple[tuple[pathlib.Path, pathlib.Path], ...] = (
    (
        DECISIONS / "PWB-EXACT-SOURCE-RENDER-MODE-AMENDMENT-ACT.md",
        CANDIDATES
        / "pwb-exact-source-render-mode-scenario"
        / "PWB-BEHAVIOR-AMENDMENT-MANIFEST.txt",
    ),
    (
        DECISIONS / "PWB-MACHINE-VIEW-AMENDMENT-ACT.md",
        CANDIDATES
        / "pwb-machine-view-amendment"
        / "PWB-BEHAVIOR-AMENDMENT-MANIFEST.txt",
    ),
    (
        DECISIONS / "PWB-OPENING-BAND-SCENARIO-ACT.md",
        CANDIDATES
        / "pwb-opening-band-scenario"
        / "PWB-OPENING-BAND-SCENARIO-MANIFEST.txt",
    ),
)

#: Packages signed off through the version-tagged recorder; each supersedes the
#: rows it re-patched once its sign-off record and manifest exist in a tree.
VERSIONED_LATER: dict[str, tuple[pathlib.Path, pathlib.Path]] = {
    "pwb-missing-currency-disclosure-scenario": (
        DECISIONS / "PWB-MISSING-CURRENCY-DISCLOSURE-SCENARIO-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-missing-currency-disclosure-scenario"
        / "PWB-MISSING-CURRENCY-DISCLOSURE-MANIFEST.txt",
    ),
    "pwb-dismissal-expiry-amendment": (
        DECISIONS / "PWB-DISMISSAL-EXPIRY-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-dismissal-expiry-amendment"
        / "PWB-DISMISSAL-EXPIRY-MANIFEST.txt",
    ),
    "pwb-container-shape-profile-amendment": (
        DECISIONS / "PWB-CONTAINER-SHAPE-PROFILE-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-container-shape-profile-amendment"
        / "PWB-CONTAINER-SHAPE-PROFILE-MANIFEST.txt",
    ),
    "pwb-item-depth-amendment": (
        DECISIONS / "PWB-ITEM-DEPTH-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-item-depth-amendment"
        / "PWB-ITEM-DEPTH-AMENDMENT-MANIFEST.txt",
    ),
    "pwb-readability-successor": (
        DECISIONS / "PWB-READABILITY-SUCCESSOR-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-readability-successor"
        / "PWB-READABILITY-SUCCESSOR-MANIFEST.txt",
    ),
    "pwb-tree-framing-amendment": (
        DECISIONS / "PWB-TREE-FRAMING-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-tree-framing-amendment"
        / "PWB-TREE-FRAMING-AMENDMENT-MANIFEST.txt",
    ),
    "pwb-anchor-resolution-amendment": (
        DECISIONS / "PWB-ANCHOR-RESOLUTION-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-anchor-resolution-amendment"
        / "PWB-ANCHOR-RESOLUTION-AMENDMENT-MANIFEST.txt",
    ),
    "pwb-class-granular-extraction-amendment": (
        DECISIONS / "PWB-CLASS-GRANULAR-EXTRACTION-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-class-granular-extraction-amendment"
        / "PWB-CLASS-GRANULAR-EXTRACTION-AMENDMENT-MANIFEST.txt",
    ),
    "pwb-accessible-name-amendment": (
        DECISIONS / "PWB-ACCESSIBLE-NAME-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-accessible-name-amendment"
        / "PWB-ACCESSIBLE-NAME-AMENDMENT-MANIFEST.txt",
    ),
    "pwb-opening-index-amendment": (
        DECISIONS / "PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "pwb-opening-index-amendment"
        / "PWB-OPENING-INDEX-AMENDMENT-MANIFEST.txt",
    ),
    "three-surface-poc-governing-intent-amendment": (
        DECISIONS / "THREE-SURFACE-POC-GOVERNING-INTENT-AMENDMENT-SIGNOFF-v1.0.md",
        DECISIONS / "THREE-SURFACE-POC-GOVERNING-INTENT-AMENDMENT-SIGNOFF-v1.0.md",
    ),
    "three-surface-poc-vocabulary-epistemic-amendment": (
        DECISIONS / "THREE-SURFACE-POC-VOCABULARY-EPISTEMIC-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "three-surface-poc-vocabulary-epistemic-amendment"
        / "THREE-SURFACE-POC-VOCABULARY-EPISTEMIC-AMENDMENT-MANIFEST.txt",
    ),
    "three-surface-poc-governedby-reference-amendment": (
        DECISIONS / "THREE-SURFACE-POC-GOVERNEDBY-REFERENCE-AMENDMENT-SIGNOFF-v1.0.md",
        CANDIDATES
        / "three-surface-poc-governedby-reference-amendment"
        / "THREE-SURFACE-POC-GOVERNEDBY-REFERENCE-AMENDMENT-MANIFEST.txt",
    ),
}


def parse_manifest_rows(text: str) -> list[tuple[str, str]]:
    """Return every ``(sha256, path)`` row in ``text``."""
    return ROW_RE.findall(text)


def format_manifest_rows(
    subjects: Sequence[pathlib.Path],
    bodies: Mapping[pathlib.Path, bytes],
) -> str:
    """Format ``sha256  path`` lines in the exact order of ``subjects``."""
    return "".join(f"{sha256_hex(bodies[rel])}  {rel.as_posix()}\n" for rel in subjects)


def strip_fenced_code(text: str) -> str:
    """Blank out CommonMark-fenced code blocks while preserving line count."""
    lines = text.split("\n")
    out: list[str] = []
    i = 0
    n = len(lines)
    while i < n:
        m = FENCE_OPEN_RE.match(lines[i])
        fence_char = m.group(1)[0] if m else None
        fence_len = len(m.group(1)) if m else 0
        info = m.group(2) if m else ""
        is_fence = bool(m) and not (fence_char == "`" and "`" in info)
        if not is_fence:
            out.append(lines[i])
            i += 1
            continue
        out.append("")
        i += 1
        assert fence_char is not None
        close_re = re.compile(
            r"^ {0,3}" + re.escape(fence_char) + "{" + str(fence_len) + r",}\s*$"
        )
        while i < n:
            out.append("")
            closed = bool(close_re.match(lines[i]))
            i += 1
            if closed:
                break
    return "\n".join(out)


def raw_findings_section(text: str, heading: str | None) -> str:
    """Return the one explicitly configured raw-review findings section."""
    if heading is None:
        raise ValueError(
            "act names a disposition record but carries no raw_findings_heading"
        )
    heading_match = ATX_HEADING_RE.match(heading)
    if (
        "\n" in heading
        or "\r" in heading
        or heading_match is None
        or not heading[heading_match.end():].strip(" \t#")
    ):
        raise ValueError(
            "raw_findings_heading is not one exact nonempty ATX heading line"
        )

    lines = strip_fenced_code(text).splitlines()
    starts = [index for index, line in enumerate(lines) if line == heading]
    if not starts:
        raise ValueError(
            "confirmation review is missing its configured raw findings heading"
        )
    if len(starts) != 1:
        raise ValueError(
            "confirmation review carries its configured raw findings heading "
            "more than once"
        )

    start = starts[0]
    rank = len(heading_match.group(1))
    end = len(lines)
    for index in range(start + 1, len(lines)):
        next_heading = ATX_HEADING_RE.match(lines[index])
        if next_heading is not None and len(next_heading.group(1)) <= rank:
            end = index
            break
    return "\n".join(lines[start + 1:end])


def finding_numbers(
    text: str,
    *,
    forms: tuple[re.Pattern[str], ...] = RAW_FINDING_FORMS,
) -> list[int]:
    """Return every finding number opening a line outside fenced code."""
    stripped = strip_fenced_code(text)
    nums: list[int] = []
    for pattern in forms:
        nums += [int(n) for n in pattern.findall(stripped)]
    return nums


def finding_number_set(
    text: str,
    *,
    label: str,
    forms: tuple[re.Pattern[str], ...] = RAW_FINDING_FORMS,
) -> set[int]:
    """Return the unique set of finding numbers, raising on duplicate numbers."""
    seen: set[int] = set()
    dupes: set[int] = set()
    for n in finding_numbers(text, forms=forms):
        (dupes if n in seen else seen).add(n)
    if dupes:
        raise ValueError(
            f"{label} carries a finding number more than once: {sorted(dupes)}"
        )
    return seen


def later_rows(
    root: pathlib.Path,
    path: str,
    *,
    skip_manifest: pathlib.Path | None = None,
    skip_record: pathlib.Path | None = None,
    package_guard: Callable[[pathlib.Path, str], bool] | None = None,
) -> set[str]:
    """Return every digest another performed manifest declares for ``path``."""
    found: set[str] = set()
    sources: list[tuple[pathlib.Path, pathlib.Path]] = [
        pair
        for pair in BEHAVIOR_ACT_MANIFESTS
        if pair[0] != skip_record and pair[1] != skip_manifest
    ]
    for package, pair in VERSIONED_LATER.items():
        if pair[1] == skip_manifest:
            continue
        if package_guard is not None and not package_guard(root, package):
            continue
        sources.append(pair)
    for record, manifest in sources:
        if not (root / record).is_file() or not (root / manifest).is_file():
            continue
        for sha, row_path in ROW_RE.findall((root / manifest).read_text(encoding="utf-8")):
            if row_path == path:
                found.add(sha)
    return found


def rows_hash_tree(
    root: pathlib.Path,
    manifest: pathlib.Path,
    *,
    package_guard: Callable[[pathlib.Path, str], bool] | None = None,
) -> bool:
    """Whether every manifest row matches the tree or a later performed manifest."""
    target = root / manifest
    if not target.is_file():
        return False
    rows = ROW_RE.findall(target.read_text(encoding="utf-8"))
    if not rows:
        return False
    for sha, path in rows:
        file = root / path
        if not file.is_file():
            return False
        actual = sha256_hex(file.read_bytes())
        if actual != sha and actual not in later_rows(
            root, path, skip_manifest=manifest, package_guard=package_guard
        ):
            return False
    return True


# --- D10 read-only manifest and act verification ----------------------------

D10_CANDIDATES = ".syzygy/governance/contracts/candidates/"
D10_DECISIONS = ".syzygy/governance/decisions/"
D10_PACKAGE = D10_CANDIDATES + "governance-simplification-d10/"
D10_MANIFEST = D10_PACKAGE + "MANIFEST.txt"
D10_PROPOSED = D10_PACKAGE + "proposed/"
D10_SUFFIX = ".proposed"
D10_LOG_ROW = D10_PACKAGE + "D10-LOG-ROW.txt"
D10_BOUND_DOCS = (
    "PROPOSAL.md",
    "D10-SEMANTIC-DELTA.md",
    "RETIREMENTS.md",
    "D10-LOG-ROW.txt",
)
D10_MIRRORS = ((".syzygy/governance/contracts/rfcs/", D10_CANDIDATES + "rfcs/"),)
D10_ACT = D10_DECISIONS + "GOVERNANCE-SIMPLIFICATION-D10-ACT.md"
D10_AGGREGATE = D10_DECISIONS + "ACCEPTANCE-ACT-RECORD.md"
D10_LOG = D10_DECISIONS + "DOCTRINE-AMENDMENT-LOG.md"
D10_LABEL = "ADOPT GOVERNANCE SIMPLIFICATION D10"
D10_MARKER = "GOVERNANCE-SIMPLIFICATION-D10-ACT"
D10_INSTANT_RE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z")
D10_ROW_RE = re.compile(r"^([0-9a-f]{64}|absent)  (\S[^\n]*)$")
D10_HEADER = """# GOVERNANCE-SIMPLIFICATION-D10 MANIFEST
# The sha256 of this file is the argument of the owner's phrase.
# [package] binds every package file the act adopts or installs.
# [base] binds the bytes each install target held when this file was built
# ("absent" = a new file); the recorder refuses if a target has moved since.
# Regenerate: python3 scripts/record_governance_simplification_d10.py --write-manifest
"""


def _d10_safe(root: pathlib.Path, rel: str) -> pathlib.Path:
    path = pathlib.Path(rel)
    if path.is_absolute() or ".." in path.parts:
        raise ValueError(f"invalid path: {rel}")
    target = root / path
    if any(p.is_symlink() for p in [target, *target.parents] if p != root.parent):
        raise ValueError(f"symlinked path: {rel}")
    return target


def _d10_read(root: pathlib.Path, rel: str) -> bytes:
    return _d10_safe(root, rel).read_bytes()


def _d10_proposed_files(root: pathlib.Path) -> list[str]:
    base = _d10_safe(root, D10_PROPOSED)
    if not base.is_dir():
        raise ValueError(f"package has no {D10_PROPOSED}")
    return sorted(p.relative_to(root).as_posix() for p in base.rglob("*") if p.is_file())


def d10_targets(rel: str) -> list[str]:
    """Return the install target(s) of one D10 proposed file."""
    if not rel.startswith(D10_PROPOSED) or not rel.endswith(D10_SUFFIX):
        raise ValueError(f"proposed file does not end in {D10_SUFFIX}: {rel}")
    home = rel[len(D10_PROPOSED):-len(D10_SUFFIX)]
    out = [home]
    for source, mirror in D10_MIRRORS:
        if home.startswith(source):
            out.append(mirror + home[len(source):])
    return out


def build_d10_manifest(root: pathlib.Path) -> str:
    """Regenerate the two-section D10 manifest from files under ``root``."""
    package = [D10_PACKAGE + name for name in D10_BOUND_DOCS] + _d10_proposed_files(root)
    lines = [D10_HEADER, "[package]\n"]
    for rel in package:
        lines.append(f"{sha256_hex(_d10_read(root, rel))}  {rel}\n")
    lines.append("[base]\n")
    for rel in _d10_proposed_files(root):
        for target in d10_targets(rel):
            path = _d10_safe(root, target)
            lines.append(
                f"{sha256_hex(path.read_bytes()) if path.is_file() else 'absent'}  {target}\n"
            )
    return "".join(lines)


def parse_d10_manifest(text: str) -> tuple[dict[str, str], dict[str, str]]:
    """Parse ``[package]`` and ``[base]`` rows of a D10 manifest."""
    sections: dict[str, dict[str, str]] = {"[package]": {}, "[base]": {}}
    current: str | None = None
    for line in text.splitlines():
        if line.startswith("#") or not line.strip():
            continue
        if line in sections:
            current = line
            continue
        m = D10_ROW_RE.match(line)
        if not m or current is None:
            raise ValueError(f"manifest line unparseable: {line[:60]!r}")
        sections[current][m.group(2)] = m.group(1)
    return sections["[package]"], sections["[base]"]


def _d10_verify(root: pathlib.Path, *, with_base: bool = True) -> str:
    if not _d10_safe(root, D10_MANIFEST).is_file():
        raise ValueError(f"manifest absent: {D10_MANIFEST}")
    actual = _d10_read(root, D10_MANIFEST)
    package, base = parse_d10_manifest(actual.decode("utf-8"))
    want_package, want_base = parse_d10_manifest(build_d10_manifest(root))
    problems: list[str] = []
    for rel in sorted(set(package) | set(want_package)):
        if package.get(rel) != want_package.get(rel):
            problems.append(f"package file {rel} differs from its manifest row")
    if with_base:
        for rel in sorted(set(base) | set(want_base)):
            if base.get(rel) != want_base.get(rel):
                problems.append(f"install target {rel} has moved since the manifest was built")
        if not problems and actual.decode("utf-8") != build_d10_manifest(root):
            problems.append("manifest differs from exact regeneration")
    if problems:
        raise ValueError("; ".join(problems[:4]))
    return sha256_hex(actual)


def _d10_validate_instant(instant: str) -> None:
    if not D10_INSTANT_RE.fullmatch(instant or ""):
        raise ValueError("invalid act instant")
    try:
        datetime.strptime(instant, "%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        raise ValueError("invalid act instant: not a calendar date") from None


def _d10_log_row(root: pathlib.Path, instant: str) -> str:
    template = _d10_read(root, D10_LOG_ROW).decode("utf-8")
    if template.count("<DATE>") != 2 or not template.startswith("| D10 | "):
        raise ValueError("D10-LOG-ROW.txt is not the expected one-row template")
    return template.replace("<DATE>", instant[:10]).rstrip("\n") + "\n"


def _d10_body(root: pathlib.Path, sha: str, instant: str) -> str:
    _d10_validate_instant(instant)
    files = _d10_proposed_files(root)
    count = sum(len(d10_targets(rel)) for rel in files)
    return f"""# Governance simplification D10 — owner act

Owner: Tzeusy

Act instant: {instant}

Project identity: project:syzygy

Artifact identity: governance-simplification-d10 (doctrine amendment D10 and the successor files it installs)

Act type: adopt doctrine amendment, accept contract amendment, confirm craft amendment and retire clauses, as one indivisible transaction

Provenance: owner-adopted (bootstrap, uncorrelated)

A1 audit-record identity: explicitly absent

The owner performed the act by writing exactly:

```text
{D10_LABEL}: {sha}
```

The argument is the sha256 of {D10_MANIFEST}. It was recomputed at recording and
matched the phrase, and every manifest row, package and base, verified
against the bytes on disk before anything was installed.

Installed: the {len(files)} `proposed/` files the manifest's `[package]`
section binds, at {count} targets, each named by a row of its `[base]`
section (a file under the installed contract tree also lands at its
candidate mirror). The targets are not repeated here: the manifest is the one
list, and its digest is the argument above.

Doctrine log: row D10 appended to `{D10_LOG}`.

Retired and superseded clauses: the package's `RETIREMENTS.md`, bound by its
manifest row.

Supersession relationship: the installed files supersede their previous
bytes. Earlier performed acts, their records and their digests remain
history; they no longer lock the files they bound (RFC3-16 as amended).

Revocation relationship: none.

From this act on, agent adoptions are recorded as rows of the agent
adoption log this act creates, and owner decisions as the owner's words with
their commit (VIS-4 and RFC3-16 as amended); no later adoption needs a typed
phrase or digest.
"""


def _d10_block(content: str) -> str:
    return f"<!-- {D10_MARKER}:BEGIN -->\n{content}<!-- {D10_MARKER}:END -->\n"


def _d10_performed(root: pathlib.Path) -> bool:
    aggregate = _d10_read(root, D10_AGGREGATE).decode("utf-8")
    log = _d10_read(root, D10_LOG).decode("utf-8")
    return (
        _d10_safe(root, D10_ACT).exists()
        or D10_MARKER in aggregate
        or D10_LABEL in aggregate
        or any(line.startswith("| D10 |") for line in log.splitlines())
    )


def _check_d10_adopted_direct(root: pathlib.Path) -> bool:
    """Verify adopted D10 directly from decisions/ and doctrine/vision.md once candidates/ is archived."""
    if not _d10_performed(root):
        return False
    if not _d10_safe(root, D10_ACT).exists():
        raise ValueError("a record carries the act but the dedicated record is absent")
    actual = _d10_read(root, D10_ACT).decode("utf-8")
    m_bind = re.findall(rf"^{re.escape(D10_LABEL)}: ([0-9a-f]{{64}})$", actual, re.M)
    if len(m_bind) != 1:
        raise ValueError(f"{D10_ACT}: expected exactly one binding line")
    sha = m_bind[0]
    aggregate = _d10_read(root, D10_AGGREGATE).decode("utf-8")
    for text, where in ((actual, D10_ACT), (aggregate, D10_AGGREGATE)):
        if [line for line in text.splitlines() if D10_LABEL in line] != [f"{D10_LABEL}: {sha}"]:
            raise ValueError(f"{where}: expected exactly one binding line")
    if (
        any(aggregate.count(f"<!-- {D10_MARKER}:{s} -->") != 1 for s in ("BEGIN", "END"))
        or aggregate.count(_d10_block(actual)) != 1
    ):
        raise ValueError(f"{D10_AGGREGATE}: act section missing, changed or duplicated")
    log = _d10_read(root, D10_LOG).decode("utf-8")
    rows = [line for line in log.splitlines() if line.startswith("| D10 |")]
    if len(rows) != 1:
        raise ValueError(f"{D10_LOG}: expected exactly one D10 row")
    vision = _d10_read(root, ".syzygy/governance/doctrine/vision.md").decode("utf-8")
    if "Four owner classes" not in vision:
        raise ValueError("vision.md does not carry adopted D10 VIS-4 four owner classes")
    return True


def check_d10_recorded(root: pathlib.Path) -> bool:
    """Verify the D10 act record, aggregate section, log row, and manifest (or adopted vision.md)."""
    if not _d10_safe(root, D10_MANIFEST).exists():
        return _check_d10_adopted_direct(root)
    if not _d10_performed(root):
        _d10_verify(root, with_base=True)
        return False
    if not _d10_safe(root, D10_ACT).exists():
        raise ValueError("a record carries the act but the dedicated record is absent")
    sha = _d10_verify(root, with_base=False)
    actual = _d10_read(root, D10_ACT).decode("utf-8")
    m = re.search(r"^Act instant: (.+)$", actual, re.M)
    if not m:
        raise ValueError("dedicated act unparseable")
    instant = m.group(1)
    if actual != _d10_body(root, sha, instant):
        raise ValueError("dedicated act mismatch")
    aggregate = _d10_read(root, D10_AGGREGATE).decode("utf-8")
    for text, where in ((actual, D10_ACT), (aggregate, D10_AGGREGATE)):
        if [line for line in text.splitlines() if D10_LABEL in line] != [f"{D10_LABEL}: {sha}"]:
            raise ValueError(f"{where}: expected exactly one binding line")
    if (
        any(aggregate.count(f"<!-- {D10_MARKER}:{s} -->") != 1 for s in ("BEGIN", "END"))
        or aggregate.count(_d10_block(actual)) != 1
    ):
        raise ValueError(f"{D10_AGGREGATE}: act section missing, changed or duplicated")
    log = _d10_read(root, D10_LOG).decode("utf-8")
    rows = [line for line in log.splitlines() if line.startswith("| D10 |")]
    if rows != [_d10_log_row(root, instant).rstrip("\n")]:
        raise ValueError(f"{D10_LOG}: expected exactly one D10 row, as recorded")
    return True


class D10Verifier:
    """Read-only namespace matching the D10 recorder attributes callers inspect."""

    PACKAGE = D10_PACKAGE
    MANIFEST = D10_MANIFEST
    PROPOSED = D10_PROPOSED
    BOUND_DOCS = D10_BOUND_DOCS
    ACT = D10_ACT
    AGGREGATE = D10_AGGREGATE
    LOG = D10_LOG
    LOG_ROW = D10_LOG_ROW
    LABEL = D10_LABEL
    MARKER = D10_MARKER

    parse_manifest = staticmethod(parse_d10_manifest)
    targets = staticmethod(d10_targets)
    check = staticmethod(check_d10_recorded)
    build_manifest = staticmethod(build_d10_manifest)


# --- Agent adoption ledger table parsing ------------------------------------

AGENT_ADOPTIONS = ".syzygy/governance/decisions/AGENT-ADOPTIONS.md"
ADOPTION_LEDGER_TITLE = "# Agent adoptions"
ADOPTION_TABLE_HEADER = "| Id | Date | Commit | What changed | Why | Revert | Tag |"
ADOPTION_TABLE_DIVIDER = "|---|---|---|---|---|---|---|"
ADOPTION_FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")
ADOPTION_HTML = re.compile(r"<!--|^ {0,3}<[!/?A-Za-z]")


def valid_adoption_date(value: str) -> bool:
    """Whether ``value`` is a valid ISO-8601 ``YYYY-MM-DD`` calendar date."""
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return False
    try:
        iso_date.fromisoformat(value)
        return True
    except ValueError:
        return False


def adoption_table_rows_text(text: str) -> list[str]:
    """Read only the unique canonical ledger table rows outside Markdown fences."""
    title, *lines = text.split("\n")
    if title != ADOPTION_LEDGER_TITLE:
        return []
    rows: list[str] | None = None
    in_table = after_header = False
    fence: str | None = None
    for line in lines:
        marker = ADOPTION_FENCE.fullmatch(line)
        if fence:
            if marker and marker[1].startswith(fence) and not marker[2].strip():
                fence = None
            continue
        if marker and (marker[1][0] == "~" or "`" not in marker[2]):
            fence = marker[1]
            in_table = after_header = False
            continue
        if ADOPTION_HTML.search(line):
            break
        if after_header and line == ADOPTION_TABLE_DIVIDER:
            if rows is not None:
                return []
            rows = []
            in_table = True
        elif line == ADOPTION_TABLE_HEADER:
            in_table = False
        elif in_table and line.startswith("|"):
            rows.append(line)
        else:
            in_table = False
        after_header = line == ADOPTION_TABLE_HEADER
    return rows or []


def adoption_table_rows(root: pathlib.Path) -> list[str]:
    """Read the canonical adoption table rows from ``root / AGENT_ADOPTIONS``."""
    target = pathlib.Path(root) / AGENT_ADOPTIONS
    if not target.is_file():
        return []
    return adoption_table_rows_text(target.read_text(encoding="utf-8"))


# --- Performed-act ledger subject expansion & disposition classification ----

MANIFEST_ANNOTATION_RE = re.compile(r"\s+#\s+\S+")
MANIFEST_VARIANT_RE = re.compile(r"^(.+?)\s+\[variant:\s*([^\]]+)\]$")
VALID_LEDGER_DISPOSITIONS = frozenset({
    "current",
    "superseded",
    "d10-adopted",
    "archived-polaris-v1",
})


def expand_manifest_subject_rows(text: str) -> dict[str, str]:
    """Parse plain manifest rows into repo-relative ``{path: sha256}`` subjects.

    Skips comment-annotated and ``[variant: ...]`` rows, and expands ``rfcs/...``
    rows into both installed (``.syzygy/governance/contracts/``) and candidate
    (``.syzygy/governance/contracts/candidates/``) mirrors.
    """
    subjects: dict[str, str] = {}
    cand_prefix = CANDIDATES.as_posix()
    for sha, raw_path in parse_manifest_rows(text):
        if MANIFEST_ANNOTATION_RE.search(raw_path):
            continue
        if MANIFEST_VARIANT_RE.match(raw_path):
            continue
        if raw_path.startswith("rfcs/"):
            subjects[f".syzygy/governance/contracts/{raw_path}"] = sha
            subjects[f"{cand_prefix}/{raw_path}"] = sha
        else:
            subjects[raw_path] = sha
    return subjects


def is_d10_amended_subject(path: str) -> bool:
    """Whether ``path`` is governed material legally amended post-D10 under VIS-4/RFC3-16."""
    return (
        path.startswith("openspec/changes/three-surface-poc-experience/")
        or path.startswith(".syzygy/governance/doctrine/")
        or path.startswith(".syzygy/governance/contracts/rfcs/")
        or path.startswith(".syzygy/governance/contracts/candidates/rfcs/")
        or path.startswith(".syzygy/governance/contracts/candidates/policy-candidates/")
        or path == ".syzygy/governance/decisions/AGENT-ADOPTIONS.md"
        or path == ".syzygy/governance/decisions/OWNED-REPOSITORIES.md"
    )


def polaris_v1_archive_path(root: pathlib.Path, path: str) -> str | None:
    """Return the archive path under ``openspec/changes/archive/polaris-v1/`` if present."""
    if not path.startswith("openspec/changes/"):
        return None
    rest = path[len("openspec/changes/"):]
    cand = f"openspec/changes/archive/polaris-v1/{rest}"
    if (root / cand).is_file():
        return cand
    return None


def is_polaris_v1_removed_subject(root: pathlib.Path, path: str) -> bool:
    """Whether ``path`` was retired by the Polaris v1 archive (adoption A-442)."""
    disk = root / path
    return path == "docs/design/POLARIS-GENERATOR-DELIVERY.md" or (
        not disk.is_file()
        and (
            path.startswith("openspec/changes/polaris-")
            or path.startswith(
                ".syzygy/governance/declarations/adapter-registry/PUBLIC-GIT-SOURCE-ACQUISITION-"
            )
            or path.startswith(
                ".syzygy/governance/contracts/candidates/public-repo-admission/instances/redis/EGRESS-"
            )
            or path.startswith("docs/polaris-generation/")
        )
    )


def classify_ledger_subject(
    root: pathlib.Path,
    entry_id: str,
    path: str,
    sha: str,
    *,
    later_owners: Sequence[tuple[int, str]] = (),
) -> tuple[dict[str, str], str | None]:
    """Classify one ledger subject into its valid disposition and optional successor id."""
    disk = root / path
    if disk.is_file() and sha256_file(disk) == sha:
        return {"path": path, "sha256": sha, "disposition": "current"}, None

    if later_owners:
        next_id = later_owners[0][1]
        return {"path": path, "sha256": sha, "disposition": "superseded"}, next_id

    if disk.is_file() and is_d10_amended_subject(path):
        return {"path": path, "sha256": sha, "disposition": "d10-adopted"}, None

    archived = polaris_v1_archive_path(root, path)
    if archived is not None:
        return {
            "path": path,
            "sha256": sha,
            "disposition": "archived-polaris-v1",
            "archive_path": archived,
        }, None

    if is_polaris_v1_removed_subject(root, path):
        return {
            "path": path,
            "sha256": sha,
            "disposition": "archived-polaris-v1",
        }, None

    disk_state = "present" if disk.is_file() else "absent"
    raise ValueError(
        f"unclassified subject drift for entry {entry_id!r}: {path} "
        f"(expected {sha[:12]}, disk={disk_state})"
    )
