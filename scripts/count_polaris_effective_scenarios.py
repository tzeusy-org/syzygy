#!/usr/bin/env python3
"""Recount the Polaris generation specification's effective scenario total.

Owner direction: `.syzygy/governance/decisions/POLARIS-GATE-SITTING-2026-09-26-DECISION.md`
Sec 5, "Before sign-off, a small script, with its own test, recounts the
effective composition's full scenario total from scratch, so the number the
page asserts is checked rather than carried forward." This is that script,
written for bead `syzygy-dov.23`.

It never edits any governed file. It reads the tree (or, with
`--with-proposed`, a scratch copy of the tree with one candidate package's
`proposed/*.patch` files applied) and independently recomputes, by two
different parsing methods, the scenario total the Polaris generation
capability's effective composition carries.

## What "effective composition" means here

AGENTS.md's Architecture note: "Polaris generation requirement lookup
composes the original `openspec/changes/polaris-manifesto-generation/` with
the explicit `polaris-manifesto-understanding-amendment/` overlay." This
script does not hard-code those two directory names. It globs every
`openspec/changes/*/specs/polaris-generation/spec.md` file, classifies each
by which OpenSpec delta sections it carries (a file with only an
`## ADDED Requirements` section is the base; a file carrying any
`MODIFIED`/`REMOVED`/`RENAMED` section is an overlay applied on top of the
base), and requires exactly one base and exactly one overlay -- refusing to
guess an order if a second overlay ever appears (verification rule 9: an
absence/uniqueness claim needs an enumerated sweep, not an assumption).

A further file with only `## ADDED Requirements` (a change adopted after the
overlay that adds requirements and modifies none) is an addition, applied
after the overlay. The base is then derived, not named: it is the one
ADDED-only file that carries every requirement the overlay MODIFIES, REMOVES
or RENAMES. If none or more than one does, the script refuses.

The explicit declared-source version2.0 amendment follows those additions
only when its existing adoption record, D10 record and reviewed bytes verify.
Its five MODIFIED requirements are counted independently by this tool's two
parsers, with046's declared name change applied before replacement. Invalid
binding inputs refuse counting; a wholly absent historical amendment is inactive.

The explicit URL declared-source version2.1 amendment follows version2.0
when its own adoption binding verifies. Each parser counts its four replacements
and one addition against that predecessor.

The figure-homes-and-fit version2.2 amendment follows them when its own
adoption binding verifies; each parser counts its one replacement (034).

The derived-observed-facts version2.3 amendment follows version2.2 when its
own adoption binding verifies; each parser counts its one replacement (034).

The ledger-packs-thesis version2.4 amendment follows version2.3 when its own
adoption binding verifies; each parser counts its one replacement (034).

The figure-kinds version2.5 amendment follows version2.4 when its own
adoption binding verifies; each parser counts its one replacement (034).

The manifest-recognizers version2.7 amendment follows version2.5 when its own
adoption binding verifies; each parser counts its one replacement (034).

The spec-repairs version2.8 amendment follows version2.7 when its own
adoption binding verifies; each parser counts its one replacement (034).

The computed-maps version2.9 amendment follows version2.8 when its own
adoption binding verifies; each parser counts its one replacement (034).

The record-bounds version2.10 amendment follows version2.9 when its own
adoption binding verifies; each parser counts its one replacement (034).

The spec-corrections version2.11 amendment follows version2.10 when its own
adoption binding verifies; each parser counts its one replacement (034).

The coverage-precheck version2.12 amendment follows version2.11 when its own
adoption binding verifies; each parser counts its one replacement (034).

The infrastructure-recognizers version2.14 amendment follows version2.12 when its
own adoption binding verifies; each parser counts its one replacement (034).

The index-and-task-routes version2.15 amendment follows version2.14 when its own
adoption binding verifies; each parser counts its one replacement (034).

The verify-text version2.21 amendment replaces 033 after the run-tree
read-bounds version2.18 when its own adoption binding verifies; each parser
counts its one replacement (033).

The question-file version2.27 amendment replaces 033 after the verify-text
version2.21 when its own adoption binding verifies; each parser counts its one
replacement (033).
The coverage-hold version 2.28 amendment replaces 035 after the run-tree
read-bounds version 2.18 when its own adoption binding verifies; each parser
counts its one replacement (035).

The declared-source reach version2.6 amendment follows version2.0 when its own
adoption binding verifies; each parser counts its one replacement (046).

The declared-source re-admission version2.13 amendment follows version2.6 when
its own adoption binding verifies; each parser counts its one replacement (046).

## Overlay semantics

Applied in the order the real OpenSpec tool uses at archive time (confirmed
2026-09-26 against `Fission-AI/OpenSpec`'s own
`openspec/specs/openspec-conventions/spec.md`, "Archiving changes with
deltas": RENAMED, then REMOVED, then MODIFIED, then ADDED), matching by
whitespace/case-normalized requirement name:

- RENAMED: `- FROM: \\`### Requirement: X\\`` / `- TO: \\`### Requirement: Y\\``
  renames a requirement already in the composition; its scenario count is
  carried over unchanged.
- REMOVED: drops a requirement (and every scenario under it) from the
  composition entirely.
- MODIFIED: REPLACES a requirement's entire scenario count with the
  overlay's version. It does not add to the predecessor's count -- this is
  the exact mistake this script exists to catch (see the "MODIFIED
  double-count" selftest fixture below).
- ADDED: inserts a new requirement. Colliding with an existing name is a
  fatal finding, not a silent merge.

Any dangling reference (a MODIFIED/REMOVED/RENAMED-FROM naming a requirement
absent from the composition so far, or an ADDED/RENAMED-TO colliding with an
existing one) is a fatal finding: this script fails closed rather than
guessing.

## Two independent methods (verification rule 2)

`parse_regex()` locates section and requirement boundaries with compiled
regular expressions. `parse_manual()` is a hand-written line-by-line state
machine that uses no regular expressions at all. Both run over the exact
same bytes; `build_composition()` composes each parser's output
independently and requires the two composed results to agree member-for-
member before trusting either one.

Usage:
  python3 scripts/count_polaris_effective_scenarios.py
  python3 scripts/count_polaris_effective_scenarios.py --check
  python3 scripts/count_polaris_effective_scenarios.py --check --expect 178
  python3 scripts/count_polaris_effective_scenarios.py --with-proposed \\
      .syzygy/governance/contracts/candidates/polaris-edit-repair-deletion-scenario --check
  python3 scripts/count_polaris_effective_scenarios.py --selftest
"""
from __future__ import annotations

import argparse
import contextlib
import re
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC_CAPABILITY = "polaris-generation"
STATUS_PAGE_REL = "PROJECT-STATUS.md"

SECTION_KINDS = ("ADDED", "MODIFIED", "REMOVED", "RENAMED")
SECTION_HEADER_RE = re.compile(r"^## (ADDED|MODIFIED|REMOVED|RENAMED) Requirements[ \t]*$", re.M)
REQ_HEADER_RE = re.compile(r"^### Requirement: (.+?)[ \t]*$", re.M)
SCENARIO_RE = re.compile(r"^#### Scenario:", re.M)
RENAME_FROM_RE = re.compile(r"^-\s*FROM:\s*`### Requirement:\s*(.+?)`\s*$", re.M)
RENAME_TO_RE = re.compile(r"^-\s*TO:\s*`### Requirement:\s*(.+?)`\s*$", re.M)
STATUS_FIGURE_RE = re.compile(r"([0-9]+) requirements and ([0-9]+) scenarios in the effective composition")
SCREENING_STATUS_PREFIXES = (
    "Before the derived-base screening version is effective, Polaris has ",
    "With the derived-base screening version effective, Polaris has ",
)
SCREENING_STATUS_TOTALS = re.compile(r"([0-9]+) requirements and ([0-9]+) scenarios\.")


class ScenarioCountError(RuntimeError):
    """Raised on any check failure; the CLI prints str(e) and exits 1."""


def normalize_name(name: str) -> str:
    return " ".join(name.split()).casefold()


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


# --------------------------------------------------------------------------
# Method 1: regex-based structural parser.
# --------------------------------------------------------------------------

def parse_regex(text: str, source: str) -> FileDelta:
    delta = FileDelta()
    section_matches = list(SECTION_HEADER_RE.finditer(text))
    if not section_matches:
        raise ScenarioCountError(f"{source}: no '## ... Requirements' section headers found (method 1)")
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
                    f"{source}: RENAMED section FROM/TO count mismatch ({len(froms)} vs {len(tos)}) (method 1)"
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


# --------------------------------------------------------------------------
# Method 2: manual line-by-line state machine. No regular expressions.
# --------------------------------------------------------------------------

def _extract_backtick_requirement_name(line: str, source: str) -> str:
    first = line.find("`")
    last = line.rfind("`")
    if first == -1 or last == -1 or last <= first:
        raise ScenarioCountError(f"{source}: malformed FROM/TO line (method 2): {line!r}")
    inner = line[first + 1 : last]
    prefix = "### Requirement:"
    if not inner.startswith(prefix):
        raise ScenarioCountError(f"{source}: malformed FROM/TO requirement header (method 2): {inner!r}")
    return inner[len(prefix):].strip()


def parse_manual(text: str, source: str) -> FileDelta:
    delta = FileDelta()
    section: str | None = None
    saw_section = False
    cur_name: str | None = None
    cur_count = 0
    pending_from: str | None = None

    def flush() -> None:
        nonlocal cur_name, cur_count
        if cur_name is not None:
            if section == "ADDED":
                delta.added.append(ReqEntry(cur_name, cur_count))
            elif section == "MODIFIED":
                delta.modified.append(ReqEntry(cur_name, cur_count))
            elif section == "REMOVED":
                delta.removed.append(cur_name)
        cur_name = None
        cur_count = 0

    for raw_line in text.split("\n"):
        line = raw_line.rstrip("\r")
        stripped = line.strip()
        section_label = None
        if line.startswith("## "):
            candidate = line[3:].strip()
            for kind in SECTION_KINDS:
                if candidate == f"{kind} Requirements":
                    section_label = kind
                    break
        if section_label is not None:
            flush()
            section = section_label
            saw_section = True
            pending_from = None
            continue
        if section is None:
            continue
        if line.startswith("### Requirement: "):
            flush()
            cur_name = line[len("### Requirement: "):].strip()
            cur_count = 0
            continue
        if section == "RENAMED":
            if stripped.startswith("- FROM:"):
                pending_from = _extract_backtick_requirement_name(stripped, source)
                continue
            if stripped.startswith("- TO:"):
                if pending_from is None:
                    raise ScenarioCountError(f"{source}: RENAMED TO with no preceding FROM (method 2)")
                to_name = _extract_backtick_requirement_name(stripped, source)
                delta.renamed.append((pending_from, to_name))
                pending_from = None
                continue
            continue
        if stripped.startswith("#### Scenario:"):
            if cur_name is not None and section in ("ADDED", "MODIFIED"):
                cur_count += 1
            continue
    flush()
    if not saw_section:
        raise ScenarioCountError(f"{source}: no '## ... Requirements' section headers found (method 2)")
    return delta


# --------------------------------------------------------------------------
# Composition.
# --------------------------------------------------------------------------

def compose(deltas: list[tuple[str, FileDelta]]) -> dict[str, tuple[str, int]]:
    """deltas: [(source_label, FileDelta), ...], base first, overlays after,
    in application order. Returns {normalized_name: (display_name, count)}.
    Raises ScenarioCountError on any dangling reference or collision --
    never silently drops or double-counts a requirement."""
    composed: dict[str, tuple[str, int]] = {}
    findings: list[str] = []
    for idx, (label, delta) in enumerate(deltas):
        if idx == 0:
            if delta.modified or delta.removed or delta.renamed:
                findings.append(f"{label}: base file carries MODIFIED/REMOVED/RENAMED sections")
            for req in delta.added:
                key = normalize_name(req.name)
                if key in composed:
                    findings.append(f"{label}: duplicate base requirement name {req.name!r}")
                    continue
                composed[key] = (req.name, req.scenario_count)
            continue
        # Overlay application order per the OpenSpec archive convention:
        # RENAMED, REMOVED, MODIFIED, ADDED.
        for old, new in delta.renamed:
            key_old = normalize_name(old)
            if key_old not in composed:
                findings.append(f"{label}: RENAMED FROM {old!r} not found in composition")
                continue
            _display, count = composed.pop(key_old)
            key_new = normalize_name(new)
            if key_new in composed:
                findings.append(f"{label}: RENAMED TO {new!r} collides with an existing requirement")
                composed[key_old] = (_display, count)
                continue
            composed[key_new] = (new, count)
        for name in delta.removed:
            key = normalize_name(name)
            if key not in composed:
                findings.append(f"{label}: REMOVED {name!r} not found in composition")
                continue
            del composed[key]
        for req in delta.modified:
            key = normalize_name(req.name)
            if key not in composed:
                findings.append(f"{label}: MODIFIED {req.name!r} has no predecessor in composition")
                continue
            composed[key] = (req.name, req.scenario_count)  # REPLACE, never add.
        for req in delta.added:
            key = normalize_name(req.name)
            if key in composed:
                findings.append(f"{label}: ADDED {req.name!r} collides with an existing requirement")
                continue
            composed[key] = (req.name, req.scenario_count)
    if findings:
        raise ScenarioCountError("composition findings:\n" + "\n".join(f"  - {f}" for f in findings))
    return composed


def _assert_composed_agree(
    composed_1: dict[str, tuple[str, int]],
    composed_2: dict[str, tuple[str, int]],
    label_1: str,
    label_2: str,
) -> None:
    if composed_1 == composed_2:
        return
    keys_1, keys_2 = set(composed_1), set(composed_2)
    diffs: list[str] = []
    for key in sorted(keys_1 - keys_2):
        diffs.append(f"only in {label_1}: {composed_1[key][0]!r} ({composed_1[key][1]} scenarios)")
    for key in sorted(keys_2 - keys_1):
        diffs.append(f"only in {label_2}: {composed_2[key][0]!r} ({composed_2[key][1]} scenarios)")
    for key in sorted(keys_1 & keys_2):
        if composed_1[key] != composed_2[key]:
            diffs.append(f"{key!r}: {label_1}={composed_1[key]!r} vs {label_2}={composed_2[key]!r}")
    raise ScenarioCountError(
        f"the two counting methods disagree ({label_1} vs {label_2}):\n" + "\n".join(f"  - {d}" for d in diffs)
    )


# --------------------------------------------------------------------------
# Discovery and top-level composition build.
# --------------------------------------------------------------------------

def _added_names(path: Path) -> set[str]:
    text = path.read_text(encoding="utf-8")
    return {normalize_name(r.name) for r in parse_regex(text, str(path)).added}


def _referenced_names(path: Path) -> set[str]:
    """Names an overlay needs to exist already: MODIFIED, REMOVED, RENAMED FROM."""
    d = parse_regex(path.read_text(encoding="utf-8"), str(path))
    return ({normalize_name(r.name) for r in d.modified}
            | {normalize_name(n) for n in d.removed}
            | {normalize_name(old) for old, _new in d.renamed})


def discover_composition_files(root: Path) -> list[Path]:
    pattern = f"openspec/changes/*/specs/{SPEC_CAPABILITY}/spec.md"
    candidates = sorted(root.glob(pattern))
    if not candidates:
        raise ScenarioCountError(f"no spec.md files found under {pattern} (rooted at {root})")
    bases: list[Path] = []
    overlays: list[Path] = []
    for p in candidates:
        text = p.read_text(encoding="utf-8")
        kinds = {m.group(1) for m in SECTION_HEADER_RE.finditer(text)}
        if not kinds:
            raise ScenarioCountError(f"{p}: no recognized '## ... Requirements' section found")
        if kinds & {"MODIFIED", "REMOVED", "RENAMED"}:
            overlays.append(p)
        elif kinds == {"ADDED"}:
            bases.append(p)
        else:
            raise ScenarioCountError(f"{p}: unrecognized section shape {sorted(kinds)}")
    additions: list[Path] = []
    if len(bases) > 1 and len(overlays) == 1:
        # A change that only ADDS requirements, adopted after the base, is an
        # addition and not a second base. The base is derived, never named: it
        # is the one ADDED-only file that carries every requirement the
        # overlay MODIFIES, REMOVES or RENAMES. Exactly one must; more or fewer
        # is ambiguity, and the script refuses to guess.
        needed = _referenced_names(overlays[0])
        holders = [b for b in bases if needed and needed <= _added_names(b)]
        if len(holders) == 1:
            additions = sorted(b for b in bases if b != holders[0])
            bases = holders
    if len(bases) != 1:
        raise ScenarioCountError(
            f"expected exactly one base spec.md under {pattern}, found {len(bases)}: "
            f"{[str(b) for b in bases]}"
        )
    if len(overlays) != 1:
        raise ScenarioCountError(
            f"expected exactly one overlay spec.md under {pattern} (this script refuses to guess "
            f"a composition order for more than one overlay), found {len(overlays)}: "
            f"{[str(o) for o in overlays]}"
        )
    return [bases[0], overlays[0], *additions]


@dataclass
class CompositionResult:
    files: list[str]
    per_file: list[tuple[str, FileDelta, FileDelta]]  # label, method-1 delta, method-2 delta
    per_requirement: dict[str, tuple[str, int]]
    total: int
    screening_state: str
    source_example_state: str


def declared_source_amendment(root: Path) -> str | None:
    """Verified text, no historical amendment, or an explicit counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.declared_source_binding(root)
    if records or subjects:
        raise ScenarioCountError("declared-source adoption findings:\n" + "\n".join(records + subjects))
    return text


def url_source_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.url_source_binding(root)
    if records or subjects:
        raise ScenarioCountError("URL declared-source adoption findings:\n" + "\n".join(records + subjects))
    return text


def figure_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.figure_binding(root)
    if records or subjects:
        raise ScenarioCountError("figure homes and fit adoption findings:\n" + "\n".join(records + subjects))
    return text


def derived_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.derived_binding(root)
    if records or subjects:
        raise ScenarioCountError("derived observed facts adoption findings:\n" + "\n".join(records + subjects))
    return text


def ledger_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.ledger_binding(root)
    if records or subjects:
        raise ScenarioCountError("ledger packs thesis adoption findings:\n" + "\n".join(records + subjects))
    return text


def kinds_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.kinds_binding(root)
    if records or subjects:
        raise ScenarioCountError("figure kinds adoption findings:\n" + "\n".join(records + subjects))
    return text


def manifests_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.manifests_binding(root)
    if records or subjects:
        raise ScenarioCountError("manifest recognizers adoption findings:\n" + "\n".join(records + subjects))
    return text


def repairs_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.repairs_binding(root)
    if records or subjects:
        raise ScenarioCountError("spec repairs adoption findings:\n" + "\n".join(records + subjects))
    return text


def maps_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.maps_binding(root)
    if records or subjects:
        raise ScenarioCountError("computed maps adoption findings:\n" + "\n".join(records + subjects))
    return text


def bounds_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.bounds_binding(root)
    if records or subjects:
        raise ScenarioCountError("record bounds adoption findings:\n" + "\n".join(records + subjects))
    return text


def corr_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.corr_binding(root)
    if records or subjects:
        raise ScenarioCountError("spec corrections adoption findings:\n" + "\n".join(records + subjects))
    return text


def coverage_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.coverage_binding(root)
    if records or subjects:
        raise ScenarioCountError("coverage precheck adoption findings:\n" + "\n".join(records + subjects))
    return text


def infra_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.infra_binding(root)
    if records or subjects:
        raise ScenarioCountError("infrastructure recognizers adoption findings:\n" + "\n".join(records + subjects))
    return text


def findpages_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.findpages_binding(root)
    if records or subjects:
        raise ScenarioCountError("index and task routes adoption findings:\n" + "\n".join(records + subjects))
    return text


def subsec_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.subsec_binding(root)
    if records or subjects:
        raise ScenarioCountError("page subsections adoption findings:\n" + "\n".join(records + subjects))
    return text


def hero_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.hero_binding(root)
    if records or subjects:
        raise ScenarioCountError("hero figure adoption findings:\n" + "\n".join(records + subjects))
    return text


def model_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.model_binding(root)
    if records or subjects:
        raise ScenarioCountError("system model adoption findings:\n" + "\n".join(records + subjects))
    return text


def edit_account_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.edit_account_binding(root)
    if records or subjects:
        raise ScenarioCountError("edit and repair accounting adoption findings:\n" + "\n".join(records + subjects))
    return text


def cont_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.cont_binding(root)
    if records or subjects:
        raise ScenarioCountError("containment figure adoption findings:\n" + "\n".join(records + subjects))
    return text


def worth_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.worth_binding(root)
    if records or subjects:
        raise ScenarioCountError("worth-knowing adoption findings:\n" + "\n".join(records + subjects))
    return text


def readers_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.readers_binding(root)
    if records or subjects:
        raise ScenarioCountError("reader's edition adoption findings:\n" + "\n".join(records + subjects))
    return text


def reltype_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.reltype_binding(root)
    if records or subjects:
        raise ScenarioCountError("relation types adoption findings:\n" + "\n".join(records + subjects))
    return text


def readmit_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.readmit_binding(root)
    if records or subjects:
        raise ScenarioCountError("declared-source re-admission adoption findings:\n" + "\n".join(records + subjects))
    return text


def reach_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption
    text, records, subjects = adoption.reach_binding(root)
    if records or subjects:
        raise ScenarioCountError("declared-source reach adoption findings:\n" + "\n".join(records + subjects))
    return text


def raw_read_amendment(root: Path) -> str | None:
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.raw_read_binding(root)
    if records or subjects:
        raise ScenarioCountError("\n".join(records + subjects))
    return text


def treeread_amendment(root: Path) -> str | None:
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.treeread_binding(root)
    if records or subjects:
        raise ScenarioCountError("\n".join(records + subjects))
    return text


def verify_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.verify_binding(root)
    if records or subjects:
        raise ScenarioCountError("verify text adoption findings:\n" + "\n".join(records + subjects))
    return text


def qfile_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.qfile_binding(root)
    if records or subjects:
        raise ScenarioCountError("question file adoption findings:\n" + "\n".join(records + subjects))
    return text


def scripted_grade_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.scripted_grade_binding(root)
    if records or subjects:
        raise ScenarioCountError("scripted benchmark grading adoption findings:\n" + "\n".join(records + subjects))
    return text


def step_measures_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.step_measures_binding(root)
    if records or subjects:
        raise ScenarioCountError("dossier close measures adoption findings:\n" + "\n".join(records + subjects))
    return text


def session_usage_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.session_usage_binding(root)
    if records or subjects:
        raise ScenarioCountError("session usage adoption findings:\n" + "\n".join(records + subjects))
    return text


def qkind_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.qkind_binding(root)
    if records or subjects:
        raise ScenarioCountError("question-kind floor adoption findings:\n" + "\n".join(records + subjects))
    return text


def figplan_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.figplan_binding(root)
    if records or subjects:
        raise ScenarioCountError("figure plan adoption findings:\n" + "\n".join(records + subjects))
    return text


def screening_amendment(root: Path) -> tuple[str, str | None]:
    """Return only a Git-bound, effective derived-base screening subject."""
    import check_spec_reconciliation as adoption

    state, text, records, subjects = adoption.vbase_screening_binding(root)
    if records or subjects:
        raise ScenarioCountError("derived-base screening adoption findings:\n" + "\n".join(records + subjects))
    if state == "effective" and text:
        return state, text
    if state in {"candidate", "staged", "reverted"} and text is None:
        return state, None
    raise ScenarioCountError(f"derived-base screening returned an invalid binding result ({state})")


def source_example_amendment(root: Path) -> tuple[str, str | None]:
    import check_spec_reconciliation as adoption

    state, text, records, subjects = adoption.p5_advice_binding(root)
    if records or subjects:
        raise ScenarioCountError("source-example advice adoption findings:\n" + "\n".join(records + subjects))
    return state, text


def choice_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.choice_binding(root)
    if records or subjects:
        raise ScenarioCountError("choice floor adoption findings:\n" + "\n".join(records + subjects))
    return text


def migpar_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.migpar_binding(root)
    if records or subjects:
        raise ScenarioCountError("migration parity adoption findings:\n" + "\n".join(records + subjects))
    return text


def impfacts_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.impfacts_binding(root)
    if records or subjects:
        raise ScenarioCountError("import facts adoption findings:\n" + "\n".join(records + subjects))
    return text


def walk_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.walk_binding(root)
    if records or subjects:
        raise ScenarioCountError("figure walks adoption findings:\n" + "\n".join(records + subjects))
    return text


def tnames_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.tnames_binding(root)
    if records or subjects:
        raise ScenarioCountError("test-name recognizers adoption findings:\n" + "\n".join(records + subjects))
    return text


def migbound_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.migbound_binding(root)
    if records or subjects:
        raise ScenarioCountError("migration bounds adoption findings:\n" + "\n".join(records + subjects))
    return text


def rough_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.rough_binding(root)
    if records or subjects:
        raise ScenarioCountError("rough-edge markers adoption findings:\n" + "\n".join(records + subjects))
    return text


def doccode_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.doccode_binding(root)
    if records or subjects:
        raise ScenarioCountError("docs and code adoption findings:\n" + "\n".join(records + subjects))
    return text


def impwit_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.impwit_binding(root)
    if records or subjects:
        raise ScenarioCountError("imports corroboration adoption findings:\n" + "\n".join(records + subjects))
    return text


def viewlvl_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.viewlvl_binding(root)
    if records or subjects:
        raise ScenarioCountError("view levels adoption findings:\n" + "\n".join(records + subjects))
    return text


def walkadv_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.walkadv_binding(root)
    if records or subjects:
        raise ScenarioCountError("walk advice adoption findings:\n" + "\n".join(records + subjects))
    return text


def walkerr_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.walkerr_binding(root)
    if records or subjects:
        raise ScenarioCountError("walk errata adoption findings:\n" + "\n".join(records + subjects))
    return text


def codeex_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.codeex_binding(root)
    if records or subjects:
        raise ScenarioCountError("code excerpts adoption findings:\n" + "\n".join(records + subjects))
    return text


def vlerr_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.vlerr_binding(root)
    if records or subjects:
        raise ScenarioCountError("view levels errata adoption findings:\n" + "\n".join(records + subjects))
    return text


def cxerr_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.cxerr_binding(root)
    if records or subjects:
        raise ScenarioCountError("code excerpts errata adoption findings:\n" + "\n".join(records + subjects))
    return text


def idscr_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.idscr_binding(root)
    if records or subjects:
        raise ScenarioCountError("identity screening adoption findings:\n" + "\n".join(records + subjects))
    return text


def wcov_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.wcov_binding(root)
    if records or subjects:
        raise ScenarioCountError("walk coverage adoption findings:\n" + "\n".join(records + subjects))
    return text


def chlog_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.chlog_binding(root)
    if records or subjects:
        raise ScenarioCountError("changelog timeline adoption findings:\n" + "\n".join(records + subjects))
    return text


def cliffs_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.cliffs_binding(root)
    if records or subjects:
        raise ScenarioCountError("cliffs adoption findings:\n" + "\n".join(records + subjects))
    return text


def hpole_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.hpole_binding(root)
    if records or subjects:
        raise ScenarioCountError("hero Poles adoption findings:\n" + "\n".join(records + subjects))
    return text


def hfig_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.hfig_binding(root)
    if records or subjects:
        raise ScenarioCountError("HTML figure kinds adoption findings:\n" + "\n".join(records + subjects))
    return text


def rdep_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.rdep_binding(root)
    if records or subjects:
        raise ScenarioCountError("reading depth adoption findings:\n" + "\n".join(records + subjects))
    return text


def sal_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.sal_binding(root)
    if records or subjects:
        raise ScenarioCountError("salience ranking adoption findings:\n" + "\n".join(records + subjects))
    return text


def rex_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.rex_binding(root)
    if records or subjects:
        raise ScenarioCountError("running example adoption findings:\n" + "\n".join(records + subjects))
    return text


def stf_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.stf_binding(root)
    if records or subjects:
        raise ScenarioCountError("state figures adoption findings:\n" + "\n".join(records + subjects))
    return text


def vscreen_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.vscreen_binding(root)
    if records or subjects:
        raise ScenarioCountError("verdict screening adoption findings:\n" + "\n".join(records + subjects))
    return text


def cleq_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.cleq_binding(root)
    if records or subjects:
        raise ScenarioCountError("claim-ledger equality adoption findings:\n" + "\n".join(records + subjects))
    return text


def tuc_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.tuc_binding(root)
    if records or subjects:
        raise ScenarioCountError("top-unit coverage adoption findings:\n" + "\n".join(records + subjects))
    return text


def stferr_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.stferr_binding(root)
    if records or subjects:
        raise ScenarioCountError("state figure errata adoption findings:\n" + "\n".join(records + subjects))
    return text


def clip_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.clip_binding(root)
    if records or subjects:
        raise ScenarioCountError("CLI and library packs adoption findings:\n" + "\n".join(records + subjects))
    return text


def sizecov_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.sizecov_binding(root)
    if records or subjects:
        raise ScenarioCountError("size and coverage adoption findings:\n" + "\n".join(records + subjects))
    return text


def exprem_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.exprem_binding(root)
    if records or subjects:
        raise ScenarioCountError("example premise adoption findings:\n" + "\n".join(records + subjects))
    return text


def drc_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.drc_binding(root)
    if records or subjects:
        raise ScenarioCountError("declarative recognizers adoption findings:\n" + "\n".join(records + subjects))
    return text


def atlas_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.atlas_binding(root)
    if records or subjects:
        raise ScenarioCountError("atlas pages adoption findings:\n" + "\n".join(records + subjects))
    return text


def pagev_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.pagev_binding(root)
    if records or subjects:
        raise ScenarioCountError("page views adoption findings:\n" + "\n".join(records + subjects))
    return text


def dharv_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.dharv_binding(root)
    if records or subjects:
        raise ScenarioCountError("decision-record harvest adoption findings:\n" + "\n".join(records + subjects))
    return text


def gterm_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.gterm_binding(root)
    if records or subjects:
        raise ScenarioCountError("glossary terms adoption findings:\n" + "\n".join(records + subjects))
    return text


def depview_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.depview_binding(root)
    if records or subjects:
        raise ScenarioCountError("deployment view adoption findings:\n" + "\n".join(records + subjects))
    return text


def figure_a11y_amendment(root: Path) -> str | None:
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.figure_a11y_binding(root)
    if records or subjects:
        raise ScenarioCountError("figure accessibility adoption findings:\n" + "\n".join(records + subjects))
    return text


def tord_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.tord_binding(root)
    if records or subjects:
        raise ScenarioCountError("term order adoption findings:\n" + "\n".join(records + subjects))
    return text


def leanrun_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.leanrun_binding(root)
    if records or subjects:
        raise ScenarioCountError("URL lean run adoption findings:\n" + "\n".join(records + subjects))
    return text


def urlalign_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.urlalign_binding(root)
    if records or subjects:
        raise ScenarioCountError("attended URL supervisor adoption findings:\n" + "\n".join(records + subjects))
    return text


def attended_view_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired operator view, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.attended_view_binding(root)
    if records or subjects:
        raise ScenarioCountError("attended operator view adoption findings:\n" + "\n".join(records + subjects))
    return text


def pillar_accounting_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired operator view, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.pillar_accounting_binding(root)
    if records or subjects:
        raise ScenarioCountError("pillar accounting adoption findings:\n" + "\n".join(records + subjects))
    return text


def architecture_map_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired overview map, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.architecture_map_binding(root)
    if records or subjects:
        raise ScenarioCountError("overview architecture adoption findings:\n" + "\n".join(records + subjects))
    return text


def system_map_inventory_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired candidate inventory, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.system_map_inventory_binding(root)
    if records or subjects:
        raise ScenarioCountError("system map candidate inventory adoption findings:\n" + "\n".join(records + subjects))
    return text


def test_name_layouts_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired test-name revision, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.test_name_layouts_binding(root)
    if records or subjects:
        raise ScenarioCountError("test-name layouts adoption findings:\n" + "\n".join(records + subjects))
    return text


def charts_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired test-name revision, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.charts_binding(root)
    if records or subjects:
        raise ScenarioCountError("quantitative figures adoption findings:\n" + "\n".join(records + subjects))
    return text


def lean_dossier_amendment(root: Path) -> str | None:
    """Verified Lean dossier text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.lean_dossier_binding(root)
    if records or subjects:
        raise ScenarioCountError("Lean dossier adoption findings:\n" + "\n".join(records + subjects))
    return text


def tech_critique_amendment(root: Path) -> str | None:
    """Read the verified critique addition or surface its binding failure."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.tech_critique_binding(root)
    if records or subjects:
        raise ScenarioCountError("Tech Standards Critique adoption findings:\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.tech_critique_rows(root)[0]
        path = adoption.TECH_CRITIQUE_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.TECH_CRITIQUE_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(
                f"Tech Standards Critique adoption findings:\n{identity} pins {pin} ({problem})"
            )
        if failure := adoption.tech_critique_tag_pin_failure(root, commit):
            raise ScenarioCountError(f"Tech Standards Critique adoption findings:\n{failure}")
    return text


def cost_ledger_amendment(root: Path) -> str | None:
    """Read the verified ordinary-close ledger version or surface its binding failure."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.cost_ledger_binding(root)
    if records or subjects:
        raise ScenarioCountError("ordinary-close cost ledger adoption findings:\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.cost_ledger_rows(root)[0]
        path = adoption.COST_LEDGER_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.COST_LEDGER_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"ordinary-close cost ledger adoption findings:\n{identity} pins {pin} ({problem})")
        if failure := adoption.cost_ledger_tag_pin_failure(root, commit):
            raise ScenarioCountError(f"ordinary-close cost ledger adoption findings:\n{failure}")
    return text


def ask_amendment(root: Path) -> str | None:
    """Read the verified ordinary-close ledger version or surface its binding failure."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.ask_binding(root)
    if records or subjects:
        raise ScenarioCountError("checked dossier ask adoption findings:\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.ask_rows(root)[0]
        path = adoption.ASK_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.ASK_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"checked dossier ask adoption findings:\n{identity} pins {pin} ({problem})")
        if failure := adoption.ask_tag_pin_failure(root, commit):
            raise ScenarioCountError(f"checked dossier ask adoption findings:\n{failure}")
    return text


def dossier_report_amendment(root: Path) -> str | None:
    """Require the reviewed report version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.report_binding(root)
    label = "dossier review reports adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.report_rows(root)[0]
        path = adoption.REPORT_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.REPORT_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.REPORT_TAG, "dossier review reports"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_newcomer_amendment(root: Path) -> str | None:
    """Require the reviewed newcomer probe version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.newcomer_binding(root)
    label = "dossier newcomer probe adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.newcomer_rows(root)[0]
        path = adoption.NEWCOMER_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.NEWCOMER_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.NEWCOMER_TAG, "dossier newcomer probe"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_ndepth_amendment(root: Path) -> str | None:
    """Require the reviewed newcomer depth version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.ndepth_binding(root)
    label = "dossier newcomer depth adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.ndepth_rows(root)[0]
        path = adoption.NDEPTH_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.NDEPTH_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.NDEPTH_TAG, "dossier newcomer depth"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_pchrome_amendment(root: Path) -> str | None:
    """Require the reviewed page chrome version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.pchrome_binding(root)
    label = "dossier page chrome adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.pchrome_rows(root)[0]
        path = adoption.PCHROME_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.PCHROME_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.PCHROME_TAG, "dossier page chrome"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_flamegraph_amendment(root: Path) -> str | None:
    """Require the reviewed profile flamegraphs version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.flamegraph_binding(root)
    label = "dossier profile flamegraphs adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.flamegraph_rows(root)[0]
        path = adoption.FLAMEGRAPH_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.FLAMEGRAPH_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.FLAMEGRAPH_TAG, "dossier profile flamegraphs"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_basis_amendment(root: Path) -> str | None:
    """Require the reviewed computed-count basis version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.basis_binding(root)
    label = "dossier computed-count basis adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.basis_rows(root)[0]
        path = adoption.BASIS_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.BASIS_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.BASIS_TAG, "dossier computed-count basis"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_subexp_amendment(root: Path) -> str | None:
    """Require the reviewed subsystem exploration version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.subexp_binding(root)
    label = "dossier subsystem exploration adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.subexp_rows(root)[0]
        path = adoption.SUBEXP_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.SUBEXP_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.SUBEXP_TAG, "dossier subsystem exploration"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_model_label_amendment(root: Path) -> str | None:
    """Require the reviewed session-usage model-label version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.model_label_binding(root)
    label = "dossier session-usage model label adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.model_label_rows(root)[0]
        path = adoption.MODEL_LABEL_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.MODEL_LABEL_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.MODEL_LABEL_TAG, "dossier session-usage model label"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_hsty_amendment(root: Path) -> str | None:
    """Require the reviewed house style version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.hsty_binding(root)
    label = "dossier house style adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.hsty_rows(root)[0]
        path = adoption.HSTY_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.HSTY_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.HSTY_TAG, "dossier house style"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_prose_amendment(root: Path) -> str | None:
    """Require the reviewed prose measures version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.prose_binding(root)
    label = "dossier prose measures adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.prose_rows(root)[0]
        path = adoption.PROSE_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.PROSE_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.PROSE_TAG, "dossier prose measures"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_scorecard_amendment(root: Path) -> str | None:
    """Verified dossier benchmark scorecard text, pending or retired, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.scorecard_binding(root)
    label = "dossier benchmark scorecard adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.scorecard_rows(root)[0]
        path = adoption.SCORECARD_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.SCORECARD_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.SCORECARD_TAG, "dossier benchmark scorecard"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def shape_vocabulary_amendment(root: Path) -> str | None:
    """Verified shape vocabulary text, pending or retired, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.shpv_binding(root)
    label = "shape vocabulary adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.shpv_rows(root)[0]
        path = adoption.SHPV_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.SHPV_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.SHPV_TAG, "shape vocabulary"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_panel_cal_amendment(root: Path) -> str | None:
    """Verified dossier panel calibration text, pending or retired, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.panel_cal_binding(root)
    label = "dossier panel calibration adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.panel_cal_rows(root)[0]
        path = adoption.PANEL_CAL_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.PANEL_CAL_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.PANEL_CAL_TAG, "dossier panel calibration"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_qkcov_amendment(root: Path) -> str | None:
    """Verified dossier question-kind coverage text, pending or retired, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.qkcov_binding(root)
    label = "dossier question-kind coverage adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.qkcov_rows(root)[0]
        path = adoption.QKCOV_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.QKCOV_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.QKCOV_TAG, "dossier question-kind coverage"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_r9_strips_amendment(root: Path) -> str | None:
    """Verified dossier R9 Pole strips and rationale cards text, pending or retired, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.r9_strips_binding(root)
    label = "dossier R9 Pole strips and rationale cards adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.r9_strips_rows(root)[0]
        path = adoption.R9_STRIPS_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.R9_STRIPS_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.R9_STRIPS_TAG, "dossier R9 Pole strips and rationale cards"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_drec_amendment(root: Path) -> str | None:
    """Require the reviewed decision-records version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.drec_binding(root)
    label = "dossier decision records adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.drec_rows(root)[0]
        path = adoption.DREC_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.DREC_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.DREC_TAG, "dossier decision records"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_unchanged_pkt_amendment(root: Path) -> str | None:
    """Require the reviewed unchanged-packet stop version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.unchanged_pkt_binding(root)
    label = "dossier unchanged-packet stop adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.unchanged_pkt_rows(root)[0]
        path = adoption.UNCHANGED_PKT_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.UNCHANGED_PKT_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.UNCHANGED_PKT_TAG, "dossier unchanged-packet stop"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_rrd_amendment(root: Path) -> str | None:
    """Require the reviewed raw-read disclosure delivery version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.rrd_binding(root)
    label = "dossier raw-read disclosure delivery adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.rrd_rows(root)[0]
        path = adoption.RRD_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.RRD_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.RRD_TAG, "dossier raw-read disclosure delivery"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_invfail_amendment(root: Path) -> str | None:
    """Require the reviewed invariants and failure strings version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.invfail_binding(root)
    label = "dossier invariants and failure strings adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.invfail_rows(root)[0]
        path = adoption.INVFAIL_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.INVFAIL_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.INVFAIL_TAG, "dossier invariants and failure strings"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_doccfg_amendment(root: Path) -> str | None:
    """Require the reviewed configuration keys and defaults version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.doccfg_binding(root)
    label = "dossier configuration keys and defaults adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.doccfg_rows(root)[0]
        path = adoption.DOCCFG_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.DOCCFG_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.DOCCFG_TAG, "dossier configuration keys and defaults"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_cbfid_amendment(root: Path) -> str | None:
    """Require the reviewed changed-block fidelity packets version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.cbfid_binding(root)
    label = "dossier changed-block fidelity packets adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.cbfid_rows(root)[0]
        path = adoption.CBFID_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.CBFID_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.CBFID_TAG, "dossier changed-block fidelity packets"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_doccmd_amendment(root: Path) -> str | None:
    """Require the reviewed CLI commands and planted drift version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.doccmd_binding(root)
    label = "dossier CLI commands and planted drift adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.doccmd_rows(root)[0]
        path = adoption.DOCCMD_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.DOCCMD_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.DOCCMD_TAG, "dossier CLI commands and planted drift"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_fastmode_amendment(root: Path) -> str | None:
    """Require the reviewed fast mode version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.fastmode_binding(root)
    label = "dossier fast mode adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.fastmode_rows(root)[0]
        path = adoption.FASTMODE_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.FASTMODE_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.FASTMODE_TAG, "dossier fast mode"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_scout_amendment(root: Path) -> str | None:
    """Require the reviewed rationale scout version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.scout_binding(root)
    label = "dossier rationale scout adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.scout_rows(root)[0]
        path = adoption.SCOUT_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.SCOUT_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.SCOUT_TAG, "dossier rationale scout"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def dossier_liveness_amendment(root: Path) -> str | None:
    """Require the reviewed review-session liveness version and verify its history pin."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.liveness_binding(root)
    label = "dossier review-session liveness adoption findings:"
    if records or subjects:
        raise ScenarioCountError(label + "\n" + "\n".join(records + subjects))
    if text is not None:
        identity, _date, pin, *_remaining = adoption.liveness_rows(root)[0]
        path = adoption.LIVENESS_SPEC
        commit = pin.strip("`")
        state, digest = adoption.read_reviewed_subject_pin(root, commit, path)
        if state != "blob" or digest != adoption.LIVENESS_SUBJECTS[path]:
            problem = "reviewed requirement differs" if state == "blob" else state.replace("-", " ")
            raise ScenarioCountError(f"{label}\n{identity} pins {pin} ({problem})")
        if failure := adoption.reviewed_tag_pin_failure(root, commit, adoption.LIVENESS_TAG, "dossier review-session liveness"):
            raise ScenarioCountError(f"{label}\n{failure}")
    return text


def screening_inputs() -> tuple[str, ...]:
    """Inputs a hypothetical source patch may not change while reusing Git proof."""
    import check_spec_reconciliation as adoption

    union = Path(adoption.VBASE_SCREENING_SPEC).parents[2] / "GOVERNING-DEPENDENCIES.json"
    return (adoption.AGENT_ADOPTIONS, adoption.FIGPLAN_SPEC, adoption.VBASE_SPEC,
            adoption.VBASE_SCREENING_SPEC, union.as_posix(), *adoption.P5_ADVICE_SUBJECTS)


def covhold_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.covhold_binding(root)
    if records or subjects:
        raise ScenarioCountError("coverage hold adoption findings:\n" + "\n".join(records + subjects))
    return text


def term_brief_amendment(root: Path) -> str | None:
    """Verified text, a pending or retired amendment, or a counting refusal."""
    import check_spec_reconciliation as adoption

    text, records, subjects = adoption.term_brief_binding(root)
    if records or subjects:
        raise ScenarioCountError("terminology brief adoption findings:\n" + "\n".join(records + subjects))
    return text


def build_composition(root: Path, *, screening_authority: Path | None = None) -> CompositionResult:
    import check_spec_reconciliation as adoption
    if screening_authority is not None:
        for rel in screening_inputs():
            copied, authority = root / rel, screening_authority / rel
            if (copied.is_file() != authority.is_file()
                    or (copied.is_file() and copied.read_bytes() != authority.read_bytes())):
                raise ScenarioCountError(f"proposed patch changes derived-base screening binding input {rel}")
    authority = screening_authority if screening_authority is not None else root
    screening_state, screening = screening_amendment(authority)
    source_example_state, source_example = source_example_amendment(authority)
    sources = [(path.relative_to(root).as_posix(), path.read_text(encoding="utf-8"))
               for path in discover_composition_files(root)]
    for label, text in ((adoption.DECLARED_SOURCE_SPEC, declared_source_amendment(root)),
                        (adoption.URL_SOURCE_SPEC, url_source_amendment(root)),
                        (adoption.FIGURE_SPEC, figure_amendment(root)),
                        (adoption.DERIVED_SPEC, derived_amendment(root)),
                        (adoption.LEDGER_SPEC, ledger_amendment(root)),
                        (adoption.KINDS_SPEC, kinds_amendment(root)),
                        (adoption.REACH_SPEC, reach_amendment(root)),
                        (adoption.READMIT_SPEC, readmit_amendment(root)),
                        (adoption.MANIFESTS_SPEC, manifests_amendment(root)),
                        (adoption.REPAIRS_SPEC, repairs_amendment(root)),
                        (adoption.MAPS_SPEC, maps_amendment(root)),
                        (adoption.BOUNDS_SPEC, bounds_amendment(root)),
                        (adoption.CORR_SPEC, corr_amendment(root)),
                        (adoption.COVERAGE_SPEC, coverage_amendment(root)),
                        (adoption.INFRA_SPEC, infra_amendment(root)),
                        (adoption.FINDPAGES_SPEC, findpages_amendment(root)),
                        (adoption.SUBSEC_SPEC, subsec_amendment(root)),
                        (adoption.RAW_READ_SPEC, raw_read_amendment(root)),
                        (adoption.TREEREAD_SPEC, treeread_amendment(root)),
                        (adoption.VERIFY_SPEC, verify_amendment(root)),
                        (adoption.QFILE_SPEC, qfile_amendment(root)),
                        (adoption.SCRIPTED_GRADE_SPEC, scripted_grade_amendment(root)),
                        (adoption.STEP_MEASURES_SPEC, step_measures_amendment(root)),
                        (adoption.SESSION_USAGE_SPEC, session_usage_amendment(root)),
                        (adoption.COVHOLD_SPEC, covhold_amendment(root)),
                        (adoption.RELTYPE_SPEC, reltype_amendment(root)),
                        (adoption.HERO_SPEC, hero_amendment(root)),
                        (adoption.READERS_SPEC, readers_amendment(root)),
                        (adoption.CONT_SPEC, cont_amendment(root)),
                        (adoption.MODEL_SPEC, model_amendment(root)),
                        (adoption.EDIT_ACCOUNT_SPEC, edit_account_amendment(root)),
                        (adoption.WORTH_SPEC, worth_amendment(root)),
                        (adoption.TERM_BRIEF_SPEC, term_brief_amendment(root)),
                        (adoption.QKIND_SPEC, qkind_amendment(root)),
                        (adoption.FIGPLAN_SPEC, figplan_amendment(root)),
                        (adoption.VBASE_SCREENING_SPEC, screening),
                        (adoption.P5_ADVICE_SPEC, source_example),
                        (adoption.CHOICE_SPEC, choice_amendment(root)),
                        (adoption.MIGPAR_SPEC, migpar_amendment(root)),
                        (adoption.IMPFACTS_SPEC, impfacts_amendment(root)),
                        (adoption.WALK_SPEC, walk_amendment(root)),
                        (adoption.TNAMES_SPEC, tnames_amendment(root)),
                        (adoption.MIGBOUND_SPEC, migbound_amendment(root)),
                        (adoption.ROUGH_SPEC, rough_amendment(root)),
                        (adoption.DOCCODE_SPEC, doccode_amendment(root)),
                        (adoption.IMPWIT_SPEC, impwit_amendment(root)),
                        (adoption.VIEWLVL_SPEC, viewlvl_amendment(root)),
                        (adoption.WALKADV_SPEC, walkadv_amendment(root)),
                        (adoption.WALKERR_SPEC, walkerr_amendment(root)),
                        (adoption.CODEEX_SPEC, codeex_amendment(root)),
                        (adoption.VLERR_SPEC, vlerr_amendment(root)),
                        (adoption.CXERR_SPEC, cxerr_amendment(root)),
                        (adoption.IDSCR_SPEC, idscr_amendment(root)),
                        (adoption.WCOV_SPEC, wcov_amendment(root)),
                        (adoption.CHLOG_SPEC, chlog_amendment(root)),
                        (adoption.CLIFFS_SPEC, cliffs_amendment(root)),
                        (adoption.HPOLE_SPEC, hpole_amendment(root)),
                        (adoption.HFIG_SPEC, hfig_amendment(root)),
                        (adoption.RDEP_SPEC, rdep_amendment(root)),
                        (adoption.SAL_SPEC, sal_amendment(root)),
                        (adoption.REX_SPEC, rex_amendment(root)),
                        (adoption.STF_SPEC, stf_amendment(root)),
                        (adoption.VSCREEN_SPEC, vscreen_amendment(root)),
                        (adoption.CLEQ_SPEC, cleq_amendment(root)),
                        (adoption.TUC_SPEC, tuc_amendment(root)),
                        (adoption.STFERR_SPEC, stferr_amendment(root)),
                        (adoption.CLIP_SPEC, clip_amendment(root)),
                        (adoption.SIZECOV_SPEC, sizecov_amendment(root)),
                        (adoption.EXPREM_SPEC, exprem_amendment(root)),
                        (adoption.DRC_SPEC, drc_amendment(root)),
                        (adoption.ATLAS_SPEC, atlas_amendment(root)),
                        (adoption.PAGEV_SPEC, pagev_amendment(root)),
                        (adoption.DHARV_SPEC, dharv_amendment(root)),
                        (adoption.GTERM_SPEC, gterm_amendment(root)),
                        (adoption.DEPVIEW_SPEC, depview_amendment(root)),
                        (adoption.TORD_SPEC, tord_amendment(root)),
                        (adoption.FIGURE_A11Y_SPEC, figure_a11y_amendment(root)),
                        (adoption.LEANRUN_SPEC, leanrun_amendment(root)),
                        (adoption.URLALIGN_SPEC, urlalign_amendment(root)),
                        (adoption.ATTENDED_VIEW_SPEC, attended_view_amendment(root)),
                        (adoption.PILLAR_ACCOUNTING_SPEC, pillar_accounting_amendment(root)),
                        (adoption.ARCHITECTURE_MAP_SPEC, architecture_map_amendment(root)),
                        (adoption.SYSTEM_MAP_INVENTORY_SPEC, system_map_inventory_amendment(root)),
                        (adoption.TEST_NAME_LAYOUTS_SPEC, test_name_layouts_amendment(root)),
                        (adoption.CHARTS_SPEC, charts_amendment(root)),
                        (adoption.LEAN_DOSSIER_SPEC, lean_dossier_amendment(root)),
                        (adoption.TECH_CRITIQUE_SPEC, tech_critique_amendment(root)),
                        (adoption.COST_LEDGER_SPEC, cost_ledger_amendment(root)),
                        (adoption.ASK_SPEC, ask_amendment(root)),
                        (adoption.REPORT_SPEC, dossier_report_amendment(root)),
                        (adoption.NEWCOMER_SPEC, dossier_newcomer_amendment(root)),
                        (adoption.NDEPTH_SPEC, dossier_ndepth_amendment(root)),
                        (adoption.PCHROME_SPEC, dossier_pchrome_amendment(root)),
                        (adoption.FLAMEGRAPH_SPEC, dossier_flamegraph_amendment(root)),
                        (adoption.BASIS_SPEC, dossier_basis_amendment(root)),
                        (adoption.SUBEXP_SPEC, dossier_subexp_amendment(root)),
                        (adoption.MODEL_LABEL_SPEC, dossier_model_label_amendment(root)),
                        (adoption.HSTY_SPEC, dossier_hsty_amendment(root)),
                        (adoption.PROSE_SPEC, dossier_prose_amendment(root)),
                        (adoption.SCORECARD_SPEC, dossier_scorecard_amendment(root)),
                        (adoption.SHPV_SPEC, shape_vocabulary_amendment(root)),
                        (adoption.PANEL_CAL_SPEC, dossier_panel_cal_amendment(root)),
                        (adoption.QKCOV_SPEC, dossier_qkcov_amendment(root)),
                        (adoption.R9_STRIPS_SPEC, dossier_r9_strips_amendment(root)),
                        (adoption.DREC_SPEC, dossier_drec_amendment(root)),
                        (adoption.UNCHANGED_PKT_SPEC, dossier_unchanged_pkt_amendment(root)),
                        (adoption.RRD_SPEC, dossier_rrd_amendment(root)),
                        (adoption.INVFAIL_SPEC, dossier_invfail_amendment(root)),
                        (adoption.DOCCFG_SPEC, dossier_doccfg_amendment(root)),
                        (adoption.CBFID_SPEC, dossier_cbfid_amendment(root)),
                        (adoption.DOCCMD_SPEC, dossier_doccmd_amendment(root)),
                        (adoption.FASTMODE_SPEC, dossier_fastmode_amendment(root)),
                        (adoption.SCOUT_SPEC, dossier_scout_amendment(root)),
                        (adoption.LIVENESS_SPEC, dossier_liveness_amendment(root))):
        if text is not None:
            sources.append((label, text))

    per_file: list[tuple[str, FileDelta, FileDelta]] = []
    deltas_1: list[tuple[str, FileDelta]] = []
    deltas_2: list[tuple[str, FileDelta]] = []
    for label, text in sources:
        d1 = parse_regex(text, label)
        d2 = parse_manual(text, label)
        if label == adoption.DECLARED_SOURCE_SPEC:
            # REQ-046 keeps its identity but changes its name in version2.0.
            rename = ("Launch-time consent", "Declared local-source admission")
            deltas_1.append((label + " (REQ-046 rename)", FileDelta(renamed=[rename])))
            deltas_2.append((label + " (REQ-046 rename)", FileDelta(renamed=[rename])))
        per_file.append((label, d1, d2))
        deltas_1.append((label, d1))
        deltas_2.append((label, d2))
    composed_1 = compose(deltas_1)
    composed_2 = compose(deltas_2)
    _assert_composed_agree(composed_1, composed_2, "method 1 (regex)", "method 2 (manual scan)")
    total = sum(count for _name, count in composed_1.values())
    return CompositionResult(
        files=[label for label, _d1, _d2 in per_file],
        per_file=per_file,
        per_requirement=composed_1,
        total=total,
        screening_state=screening_state,
        source_example_state=source_example_state,
    )


def composition_inputs(root: Path) -> list[Path]:
    """Composition files plus the adoption inputs a projected install must keep."""
    import check_spec_reconciliation as adoption
    declared_source_amendment(root)
    url_source_amendment(root)
    figure_amendment(root)
    derived_amendment(root)
    ledger_amendment(root)
    kinds_amendment(root)
    reach_amendment(root)
    readmit_amendment(root)
    manifests_amendment(root)
    repairs_amendment(root)
    maps_amendment(root)
    bounds_amendment(root)
    corr_amendment(root)
    coverage_amendment(root)
    infra_amendment(root)
    findpages_amendment(root)
    subsec_amendment(root)
    raw_read_amendment(root)
    treeread_amendment(root)
    verify_amendment(root)
    covhold_amendment(root)
    reltype_amendment(root)
    qfile_amendment(root)
    scripted_grade_amendment(root)
    step_measures_amendment(root)
    session_usage_amendment(root)
    hero_amendment(root)
    readers_amendment(root)
    cont_amendment(root)
    model_amendment(root)
    edit_account_amendment(root)
    worth_amendment(root)
    term_brief_amendment(root)
    qkind_amendment(root)
    figplan_amendment(root)
    screening_amendment(root)
    source_example_amendment(root)
    choice_amendment(root)
    migpar_amendment(root)
    impfacts_amendment(root)
    walk_amendment(root)
    tnames_amendment(root)
    migbound_amendment(root)
    rough_amendment(root)
    doccode_amendment(root)
    impwit_amendment(root)
    viewlvl_amendment(root)
    walkadv_amendment(root)
    walkerr_amendment(root)
    codeex_amendment(root)
    vlerr_amendment(root)
    cxerr_amendment(root)
    idscr_amendment(root)
    wcov_amendment(root)
    chlog_amendment(root)
    cliffs_amendment(root)
    hpole_amendment(root)
    hfig_amendment(root)
    rdep_amendment(root)
    sal_amendment(root)
    rex_amendment(root)
    stf_amendment(root)
    vscreen_amendment(root)
    cleq_amendment(root)
    tuc_amendment(root)
    stferr_amendment(root)
    clip_amendment(root)
    sizecov_amendment(root)
    exprem_amendment(root)
    drc_amendment(root)
    atlas_amendment(root)
    pagev_amendment(root)
    dharv_amendment(root)
    gterm_amendment(root)
    depview_amendment(root)
    figure_a11y_amendment(root)
    tord_amendment(root)
    leanrun_amendment(root)
    urlalign_amendment(root)
    attended_view_amendment(root)
    pillar_accounting_amendment(root)
    architecture_map_amendment(root)
    system_map_inventory_amendment(root)
    test_name_layouts_amendment(root)
    charts_amendment(root)
    lean_dossier_amendment(root)
    tech_critique_amendment(root)
    cost_ledger_amendment(root)
    ask_amendment(root)
    dossier_report_amendment(root)
    dossier_newcomer_amendment(root)
    dossier_ndepth_amendment(root)
    dossier_pchrome_amendment(root)
    dossier_flamegraph_amendment(root)
    dossier_basis_amendment(root)
    dossier_subexp_amendment(root)
    dossier_model_label_amendment(root)
    dossier_hsty_amendment(root)
    dossier_prose_amendment(root)
    dossier_scorecard_amendment(root)
    shape_vocabulary_amendment(root)
    dossier_panel_cal_amendment(root)
    dossier_qkcov_amendment(root)
    dossier_r9_strips_amendment(root)
    dossier_drec_amendment(root)
    dossier_unchanged_pkt_amendment(root)
    dossier_rrd_amendment(root)
    dossier_invfail_amendment(root)
    dossier_doccfg_amendment(root)
    dossier_cbfid_amendment(root)
    dossier_doccmd_amendment(root)
    dossier_fastmode_amendment(root)
    dossier_scout_amendment(root)
    dossier_liveness_amendment(root)
    paths = adoption.declared_source_inputs(root) | {
        *adoption.FIGURE_A11Y_SUBJECTS,
        adoption.URL_SOURCE_REPLACEMENTS, *adoption.URL_SOURCE_SUBJECTS,
        *adoption.URL_SOURCE_RFC_PATHS, *adoption.FIGURE_SUBJECTS, *adoption.DERIVED_SUBJECTS,
        *adoption.LEDGER_SUBJECTS, *adoption.KINDS_SUBJECTS, *adoption.MANIFESTS_SUBJECTS,
        *adoption.REPAIRS_SUBJECTS, *adoption.MAPS_SUBJECTS, *adoption.BOUNDS_SUBJECTS, *adoption.CORR_SUBJECTS,
        *adoption.COVERAGE_SUBJECTS, *adoption.INFRA_SUBJECTS, *adoption.FINDPAGES_SUBJECTS, *adoption.SUBSEC_SUBJECTS, *adoption.RELTYPE_SUBJECTS, *adoption.HERO_SUBJECTS, *adoption.READERS_SUBJECTS, *adoption.CONT_SUBJECTS, *adoption.MODEL_SUBJECTS, *adoption.WORTH_SUBJECTS,
        *adoption.REACH_SUBJECTS, *adoption.READMIT_SUBJECTS, *adoption.RAW_READ_SUBJECTS, *adoption.TREEREAD_SUBJECTS,
        *adoption.VERIFY_SUBJECTS, *adoption.QFILE_SUBJECTS, *adoption.SCRIPTED_GRADE_SUBJECTS, *adoption.STEP_MEASURES_SUBJECTS, *adoption.SESSION_USAGE_SUBJECTS, *adoption.COVHOLD_SUBJECTS, *adoption.EDIT_ACCOUNT_SUBJECTS,
        *adoption.TERM_BRIEF_SUBJECTS, *adoption.QKIND_SUBJECTS, *adoption.FIGPLAN_SUBJECTS, *screening_inputs(), *adoption.CHOICE_SUBJECTS, *adoption.MIGPAR_SUBJECTS, *adoption.IMPFACTS_SUBJECTS, *adoption.WALK_SUBJECTS, *adoption.TNAMES_SUBJECTS, *adoption.MIGBOUND_SUBJECTS, *adoption.ROUGH_SUBJECTS, *adoption.DOCCODE_SUBJECTS, *adoption.IMPWIT_SUBJECTS, *adoption.VIEWLVL_SUBJECTS, *adoption.WALKADV_SUBJECTS, *adoption.WALKERR_SUBJECTS, *adoption.CODEEX_SUBJECTS, *adoption.VLERR_SUBJECTS, *adoption.CXERR_SUBJECTS, *adoption.IDSCR_SUBJECTS, *adoption.CHLOG_SUBJECTS, *adoption.CLIFFS_SUBJECTS, *adoption.SAL_SUBJECTS, *adoption.REX_SUBJECTS, *adoption.STF_SUBJECTS, *adoption.VSCREEN_SUBJECTS, *adoption.CLEQ_SUBJECTS, *adoption.TUC_SUBJECTS, *adoption.STFERR_SUBJECTS, *adoption.CLIP_SUBJECTS, *adoption.SIZECOV_SUBJECTS, *adoption.EXPREM_SUBJECTS, *adoption.DRC_SUBJECTS, *adoption.ATLAS_SUBJECTS, *adoption.PAGEV_SUBJECTS, *adoption.DHARV_SUBJECTS, *adoption.GTERM_SUBJECTS, *adoption.DEPVIEW_SUBJECTS, *adoption.TORD_SUBJECTS, *adoption.LEANRUN_SUBJECTS, *adoption.URLALIGN_SUBJECTS,
        *adoption.ATTENDED_VIEW_SUBJECTS, *adoption.PILLAR_ACCOUNTING_SUBJECTS,
        *adoption.ARCHITECTURE_MAP_SUBJECTS, *adoption.SYSTEM_MAP_INVENTORY_SUBJECTS, *adoption.TEST_NAME_LAYOUTS_SUBJECTS, *adoption.CHARTS_SUBJECTS,
        *adoption.LEAN_DOSSIER_SUBJECTS, *adoption.TECH_CRITIQUE_SUBJECTS,
        *adoption.COST_LEDGER_SUBJECTS,
        *adoption.ASK_SUBJECTS,
        *adoption.REPORT_SUBJECTS,
        *adoption.NEWCOMER_SUBJECTS,
        *adoption.NDEPTH_SUBJECTS,
        *adoption.PCHROME_SUBJECTS,
        *adoption.FLAMEGRAPH_SUBJECTS,
        *adoption.BASIS_SUBJECTS,
        *adoption.SUBEXP_SUBJECTS,
        *adoption.MODEL_LABEL_SUBJECTS,
        *adoption.HSTY_SUBJECTS,
        *adoption.PROSE_SUBJECTS,
        *adoption.SCORECARD_SUBJECTS,
        *adoption.SHPV_SUBJECTS,
        *adoption.PANEL_CAL_SUBJECTS,
        *adoption.QKCOV_SUBJECTS,
        *adoption.R9_STRIPS_SUBJECTS,
        *adoption.DREC_SUBJECTS,
        *adoption.UNCHANGED_PKT_SUBJECTS,
        *adoption.RRD_SUBJECTS,
        *adoption.INVFAIL_SUBJECTS,
        *adoption.DOCCFG_SUBJECTS,
        *adoption.CBFID_SUBJECTS,
        *adoption.DOCCMD_SUBJECTS,
        *adoption.FASTMODE_SUBJECTS,
        *adoption.SCOUT_SUBJECTS,
        *adoption.LIVENESS_SUBJECTS,
        *(path for path, _digest, _ids in adoption.LEAN_DOSSIER_PREDECESSORS),
    }
    files = discover_composition_files(root)
    files += [root / rel for rel in sorted(paths) if (root / rel).is_file()]
    return list(dict.fromkeys(files))


CHOICE_COUNT = re.compile(r"(\d+) requirements and (\d+) scenarios\.")


def _read_model_label_status(root: Path, *, screening_state: str,
                             source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_subexp_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.MODEL_LABEL_COUNT_SCOPE,))
    if dossier_model_label_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier session-usage model label count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.MODEL_LABEL_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.model_label_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier session-usage model label count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier session-usage model label count differs from its source members")
    return figure


def _read_hsty_status(root: Path, *, screening_state: str,
                      source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_model_label_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.HSTY_COUNT_SCOPE,))
    if dossier_hsty_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier house style count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.HSTY_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.hsty_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier house style count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier house style count differs from its source members")
    return figure


def _read_prose_status(root: Path, *, screening_state: str,
                       source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_hsty_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.PROSE_COUNT_SCOPE,))
    if dossier_prose_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier prose measures count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.PROSE_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.prose_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier prose measures count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier prose measures count differs from its source members")
    return figure


def _read_shpv_status(root: Path, *, screening_state: str,
                      source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_scorecard_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.SHPV_COUNT_SCOPE,))
    if shape_vocabulary_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a shape vocabulary count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.SHPV_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.shpv_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete shape vocabulary count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} shape vocabulary count differs from its source members")
    return figure


def _read_qkcov_status(root: Path, *, screening_state: str,
                       source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_panel_cal_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.QKCOV_COUNT_SCOPE,))
    if dossier_qkcov_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier question-kind coverage count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.QKCOV_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.qkcov_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier question-kind coverage count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier question-kind coverage count differs from its source members")
    return figure


def read_status_assertion(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_scout_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.LIVENESS_COUNT_SCOPE,))
    if dossier_liveness_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier review-session liveness count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.LIVENESS_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.liveness_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier review-session liveness count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier review-session liveness count differs from its source members")
    return figure


def _read_scout_status(root: Path, *, screening_state: str,
                           source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_fastmode_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.SCOUT_COUNT_SCOPE,))
    if dossier_scout_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier rationale scout count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.SCOUT_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.scout_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier rationale scout count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier rationale scout count differs from its source members")
    return figure


def _read_fastmode_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_doccmd_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.FASTMODE_COUNT_SCOPE,))
    if dossier_fastmode_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier fast mode count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.FASTMODE_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.fastmode_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier fast mode count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier fast mode count differs from its source members")
    return figure


def _read_doccmd_status(root: Path, *, screening_state: str,
                        source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_cbfid_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.DOCCMD_COUNT_SCOPE,))
    if dossier_doccmd_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier CLI commands and planted drift count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.DOCCMD_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.doccmd_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier CLI commands and planted drift count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier CLI commands and planted drift count differs from its source members")
    return figure


def _read_cbfid_status(root: Path, *, screening_state: str,
                       source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_doccfg_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.CBFID_COUNT_SCOPE,))
    if dossier_cbfid_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier changed-block fidelity packets count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.CBFID_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.cbfid_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier changed-block fidelity packets count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier changed-block fidelity packets count differs from its source members")
    return figure


def _read_doccfg_status(root: Path, *, screening_state: str,
                        source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_invfail_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.DOCCFG_COUNT_SCOPE,))
    if dossier_doccfg_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier configuration keys and defaults count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.DOCCFG_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.doccfg_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier configuration keys and defaults count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier configuration keys and defaults count differs from its source members")
    return figure


def _read_invfail_status(root: Path, *, screening_state: str,
                         source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_rrd_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.INVFAIL_COUNT_SCOPE,))
    if dossier_invfail_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier invariants and failure strings count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.INVFAIL_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.invfail_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier invariants and failure strings count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier invariants and failure strings count differs from its source members")
    return figure


def _read_rrd_status(root: Path, *, screening_state: str,
                     source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_unchanged_pkt_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.RRD_COUNT_SCOPE,))
    if dossier_rrd_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier raw-read disclosure delivery count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.RRD_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.rrd_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier raw-read disclosure delivery count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier raw-read disclosure delivery count differs from its source members")
    return figure


def _read_unchanged_pkt_status(root: Path, *, screening_state: str,
                      source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_drec_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.UNCHANGED_PKT_COUNT_SCOPE,))
    if dossier_unchanged_pkt_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier unchanged-packet stop count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.UNCHANGED_PKT_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.unchanged_pkt_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier unchanged-packet stop count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier unchanged-packet stop count differs from its source members")
    return figure


def _read_drec_status(root: Path, *, screening_state: str,
                      source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_r9_strips_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.DREC_COUNT_SCOPE,))
    if dossier_drec_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier decision records count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.DREC_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.drec_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier decision records count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier decision records count differs from its source members")
    return figure


def _read_r9_strips_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_qkcov_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.R9_STRIPS_COUNT_SCOPE,))
    if dossier_r9_strips_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier R9 Pole strips and rationale cards count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.R9_STRIPS_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.r9_strips_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier R9 Pole strips and rationale cards count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier R9 Pole strips and rationale cards count differs from its source members")
    return figure


def _read_panel_cal_status(root: Path, *, screening_state: str,
                            source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_shpv_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.PANEL_CAL_COUNT_SCOPE,))
    if dossier_panel_cal_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier panel calibration count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.PANEL_CAL_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.panel_cal_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier panel calibration count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier panel calibration count differs from its source members")
    return figure


def _read_scorecard_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_prose_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.SCORECARD_COUNT_SCOPE,))
    if dossier_scorecard_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier benchmark scorecard count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.SCORECARD_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.scorecard_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier benchmark scorecard count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier benchmark scorecard count differs from its source members")
    return figure


def _read_subexp_status(root: Path, *, screening_state: str,
                        source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_basis_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.SUBEXP_COUNT_SCOPE,))
    if dossier_subexp_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier subsystem exploration count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.SUBEXP_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.subexp_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier subsystem exploration count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier subsystem exploration count differs from its source members")
    return figure


def _read_basis_status(root: Path, *, screening_state: str,
                       source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_flamegraph_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.BASIS_COUNT_SCOPE,))
    if dossier_basis_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier computed-count basis count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.BASIS_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.basis_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier computed-count basis count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier computed-count basis count differs from its source members")
    return figure


def _read_flamegraph_status(root: Path, *, screening_state: str,
                            source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_pchrome_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.FLAMEGRAPH_COUNT_SCOPE,))
    if dossier_flamegraph_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier profile flamegraphs count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.FLAMEGRAPH_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.flamegraph_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier profile flamegraphs count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier profile flamegraphs count differs from its source members")
    return figure


def _read_pchrome_status(root: Path, *, screening_state: str,
                         source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_ndepth_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.PCHROME_COUNT_SCOPE,))
    if dossier_pchrome_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier page chrome count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.PCHROME_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.pchrome_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier page chrome count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier page chrome count differs from its source members")
    return figure


def _read_ndepth_status(root: Path, *, screening_state: str,
                        source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_newcomer_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.NDEPTH_COUNT_SCOPE,))
    if dossier_ndepth_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier newcomer depth count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.NDEPTH_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.ndepth_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier newcomer depth count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier newcomer depth count differs from its source members")
    return figure


def _read_newcomer_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_report_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.NEWCOMER_COUNT_SCOPE,))
    if dossier_newcomer_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier newcomer probe count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.NEWCOMER_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.newcomer_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier newcomer probe count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier newcomer probe count differs from its source members")
    return figure


def _read_report_status(root: Path, *, screening_state: str,
                        source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_ask_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.REPORT_COUNT_SCOPE,))
    if dossier_report_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a dossier review reports count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.REPORT_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.report_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete dossier review reports count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} dossier review reports count differs from its source members")
    return figure


def _read_ask_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_cost_ledger_status(root, screening_state=screening_state,
                                      source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.ASK_COUNT_SCOPE,))
    if ask_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a checked dossier ask count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.ASK_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.ask_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete checked dossier ask count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0] + 1, before[1] + delta):
        raise ScenarioCountError(f"{path} checked dossier ask count differs from its source member")
    return figure


def _read_cost_ledger_status(root: Path, *, screening_state: str,
                              source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_tech_critique_status(root, screening_state=screening_state,
                                       source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.COST_LEDGER_COUNT_SCOPE,))
    if cost_ledger_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares an ordinary-close cost ledger count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.COST_LEDGER_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.cost_ledger_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete ordinary-close cost ledger count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} ordinary-close cost ledger count differs from its source member")
    return figure


def _read_tech_critique_status(root: Path, *, screening_state: str,
                               source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_lean_dossier_status(root, screening_state=screening_state,
                                      source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"),
                                       (adoption.TECH_CRITIQUE_COUNT_SCOPE,))
    text = tech_critique_amendment(root)
    if text is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a Tech Standards Critique count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.TECH_CRITIQUE_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    member = adoption.tech_critique_member(text, findings)
    if match is None or member is None:
        raise ScenarioCountError(f"{path} needs one complete Tech Standards Critique count")
    figure = int(match[1]), int(match[2])
    if figure != (before[0] + 1, before[1] + len(member["scenarios"])):
        raise ScenarioCountError(f"{path} Tech Standards Critique count differs from its source member")
    return figure


def _read_lean_dossier_status(root: Path, *, screening_state: str,
                             source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_charts_status(root, screening_state=screening_state,
                                 source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"),
                                       (adoption.LEAN_DOSSIER_COUNT_SCOPE,))
    if lean_dossier_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a Lean dossier count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.LEAN_DOSSIER_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete Lean dossier count")
    findings = []
    delta = adoption.lean_dossier_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} Lean dossier count differs from its source members")
    return figure


def _read_charts_status(root: Path, *, screening_state: str,
                        source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_test_name_layouts_status(root, screening_state=screening_state,
                                   source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"),
                                       (adoption.CHARTS_COUNT_SCOPE,))
    if charts_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a quantitative figures count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.CHARTS_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete quantitative figures count")
    findings = []
    delta = adoption.charts_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} quantitative figures count differs from its source member")
    return figure


def _read_test_name_layouts_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_system_map_inventory_status(root, screening_state=screening_state,
                                   source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"),
                                       (adoption.TEST_NAME_LAYOUTS_COUNT_SCOPE,))
    if test_name_layouts_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a test-name layouts count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.TEST_NAME_LAYOUTS_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete test-name layouts count")
    findings = []
    delta = adoption.test_name_layouts_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} test-name layouts count differs from its source member")
    return figure


def _read_system_map_inventory_status(root: Path, *, screening_state: str,
                                      source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_architecture_status(root, screening_state=screening_state,
                                   source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"),
                                       (adoption.SYSTEM_MAP_INVENTORY_COUNT_SCOPE,))
    if system_map_inventory_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a system map candidate inventory count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.SYSTEM_MAP_INVENTORY_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete system map candidate inventory count")
    findings = []
    delta = adoption.system_map_inventory_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} system map candidate inventory count differs from its source member")
    return figure


def _read_architecture_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_pillar_accounting_status(root, screening_state=screening_state,
                                   source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"),
                                       (adoption.ARCHITECTURE_MAP_COUNT_SCOPE,))
    if architecture_map_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares an overview architecture count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.ARCHITECTURE_MAP_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete overview architecture count")
    findings = []
    delta = adoption.architecture_map_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} overview architecture count differs from its source member")
    return figure


def _read_pillar_accounting_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_attended_view_status(root, screening_state=screening_state,
                                   source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"),
                                       (adoption.PILLAR_ACCOUNTING_COUNT_SCOPE,))
    if pillar_accounting_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares an pillar accounting count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.PILLAR_ACCOUNTING_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete pillar accounting count")
    findings = []
    delta = adoption.pillar_accounting_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} pillar accounting count differs from its source member")
    return figure


def _read_attended_view_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_figure_a11y_status(root, screening_state=screening_state,
                                   source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"),
                                       (adoption.ATTENDED_VIEW_COUNT_SCOPE,))
    if attended_view_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares an attended operator view count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.ATTENDED_VIEW_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete attended operator view count")
    findings = []
    delta = adoption.attended_view_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} attended operator view count differs from its source member")
    return figure


def _read_figure_a11y_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_urlalign_status(root, screening_state=screening_state,
                                          source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.FIGURE_A11Y_COUNT_SCOPE,))
    if figure_a11y_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a figure accessibility count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.FIGURE_A11Y_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete figure accessibility count")
    findings = []
    delta = adoption.figure_a11y_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} figure accessibility count differs from its source members")
    return figure


def _read_urlalign_status(root: Path, *, screening_state: str,
                                source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_pre_urlalign_status(root, screening_state=screening_state,
                                       source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.URLALIGN_COUNT_SCOPE,))
    if urlalign_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares an attended URL supervisor count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.URLALIGN_COUNT_PREFIX))
             if len(lines) == 1 else None)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete attended URL supervisor count")
    findings = []
    delta = adoption.urlalign_delta(root, findings)
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} attended URL supervisor count differs from its source members")
    return figure


def _read_pre_urlalign_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    path = root / STATUS_PAGE_REL
    if not path.is_file():
        raise ScenarioCountError(f"missing {STATUS_PAGE_REL} at {root}")
    lines = [line.strip() for line in adoption.visible_route_lines(path.read_text(encoding="utf-8"))]
    legacy = STATUS_FIGURE_RE.findall("\n".join(lines))
    phase_lines = [[line for line in lines if line.startswith(prefix)]
                   for prefix in adoption.VBASE_PHASE_PREFIXES]
    if screening_state != "candidate" or (root / adoption.VBASE_SCREENING_SPEC).exists() or any(phase_lines):
        figures = []
        for prefix, values in zip(SCREENING_STATUS_PREFIXES, phase_lines, strict=True):
            match = SCREENING_STATUS_TOTALS.fullmatch(
                values[0].removeprefix(prefix)
            ) if len(values) == 1 else None
            if match is None:
                raise ScenarioCountError(f"{path} needs exactly one complete screening count starting with {prefix!r}")
            figures.append((int(match[1]), int(match[2])))
        if legacy:
            raise ScenarioCountError(f"{path} has an unconditional composition count beside the screening counts")
        screening_figure = figures[screening_state == "effective"]
        if source_example_state not in {"staged", "effective"}:
            return screening_figure
        if screening_state != "effective":
            raise ScenarioCountError("source-example advice requires effective screening")
        candidates = [line for line in lines if line.startswith(adoption.P5_ADVICE_COUNT_SCOPE)]
        advisory = adoption.P5_ADVICE_COUNT.fullmatch(candidates[0]) if len(candidates) == 1 else None
        if advisory is None:
            raise ScenarioCountError(f"{path} needs one complete source-example advice count")
        advisory_figure = int(advisory[1]), int(advisory[2])
        old_count, new_count = source_example_member_counts(root)
        if advisory_figure != (screening_figure[0], screening_figure[1] + new_count - old_count):
            raise ScenarioCountError(f"{path} source-example advice count differs from its two source members")
        if source_example_state != "effective" or choice_amendment(root) is None:
            if any(line.startswith((adoption.CHOICE_COUNT_SCOPE, adoption.MIGPAR_COUNT_SCOPE, adoption.IMPFACTS_COUNT_SCOPE,
                                    adoption.WALK_COUNT_SCOPE, adoption.TNAMES_COUNT_SCOPE, adoption.MIGBOUND_COUNT_SCOPE, adoption.ROUGH_COUNT_SCOPE, adoption.LEANRUN_COUNT_SCOPE, adoption.DOCCODE_COUNT_SCOPE, adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE))
                   for line in lines):
                raise ScenarioCountError(f"{path} declares a choice floor, migration parity, import facts or figure walks count "
                                         "while it is not in force")
            return advisory_figure if source_example_state == "effective" else screening_figure
        choices = [line for line in lines if line.startswith(adoption.CHOICE_COUNT_SCOPE)]
        choice = CHOICE_COUNT.fullmatch(choices[0].removeprefix(adoption.CHOICE_COUNT_PREFIX)) if len(choices) == 1 else None
        if choice is None:
            raise ScenarioCountError(f"{path} needs one complete choice floor count")
        findings: list[str] = []
        added = adoption.choice_delta(root, findings)
        if findings or (int(choice[1]), int(choice[2])) != (advisory_figure[0], advisory_figure[1] + added):
            raise ScenarioCountError(f"{path} choice floor count differs from its two source members")
        choice_figure = int(choice[1]), int(choice[2])
        if migpar_amendment(root) is None:
            if any(line.startswith((adoption.MIGPAR_COUNT_SCOPE, adoption.IMPFACTS_COUNT_SCOPE, adoption.WALK_COUNT_SCOPE, adoption.TNAMES_COUNT_SCOPE, adoption.MIGBOUND_COUNT_SCOPE, adoption.ROUGH_COUNT_SCOPE, adoption.LEANRUN_COUNT_SCOPE, adoption.DOCCODE_COUNT_SCOPE, adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE))
                   for line in lines):
                raise ScenarioCountError(f"{path} declares a migration parity, import facts or figure walks count while it is not in force")
            return choice_figure
        migpar_lines = [line for line in lines if line.startswith(adoption.MIGPAR_COUNT_SCOPE)]
        migpar = CHOICE_COUNT.fullmatch(migpar_lines[0].removeprefix(adoption.MIGPAR_COUNT_PREFIX)) if len(migpar_lines) == 1 else None
        if migpar is None:
            raise ScenarioCountError(f"{path} needs one complete migration parity count")
        added = adoption.migpar_delta(root, findings)
        if findings or (int(migpar[1]), int(migpar[2])) != (choice_figure[0], choice_figure[1] + added):
            raise ScenarioCountError(f"{path} migration parity count differs from its two source members")
        migpar_figure = int(migpar[1]), int(migpar[2])
        if impfacts_amendment(root) is None:
            if any(line.startswith((adoption.IMPFACTS_COUNT_SCOPE, adoption.WALK_COUNT_SCOPE, adoption.TNAMES_COUNT_SCOPE, adoption.MIGBOUND_COUNT_SCOPE, adoption.ROUGH_COUNT_SCOPE, adoption.LEANRUN_COUNT_SCOPE, adoption.DOCCODE_COUNT_SCOPE, adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares an import facts or figure walks count while it is not in force")
            return migpar_figure
        impfacts_lines = [line for line in lines if line.startswith(adoption.IMPFACTS_COUNT_SCOPE)]
        impfacts = CHOICE_COUNT.fullmatch(impfacts_lines[0].removeprefix(adoption.IMPFACTS_COUNT_PREFIX)) if len(impfacts_lines) == 1 else None
        if impfacts is None:
            raise ScenarioCountError(f"{path} needs one complete import facts count")
        added = adoption.impfacts_delta(root, findings)
        if findings or (int(impfacts[1]), int(impfacts[2])) != (migpar_figure[0], migpar_figure[1] + added):
            raise ScenarioCountError(f"{path} import facts count differs from its two source members")
        impfacts_figure = int(impfacts[1]), int(impfacts[2])
        if walk_amendment(root) is None:
            if any(line.startswith((adoption.WALK_COUNT_SCOPE, adoption.TNAMES_COUNT_SCOPE, adoption.MIGBOUND_COUNT_SCOPE, adoption.ROUGH_COUNT_SCOPE, adoption.LEANRUN_COUNT_SCOPE, adoption.DOCCODE_COUNT_SCOPE, adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a figure walks count while it is not in force")
            return impfacts_figure
        walk_lines = [line for line in lines if line.startswith(adoption.WALK_COUNT_SCOPE)]
        walk = CHOICE_COUNT.fullmatch(walk_lines[0].removeprefix(adoption.WALK_COUNT_PREFIX)) if len(walk_lines) == 1 else None
        if walk is None:
            raise ScenarioCountError(f"{path} needs one complete figure walks count")
        added = adoption.walk_delta(root, findings)
        if findings or (int(walk[1]), int(walk[2])) != (impfacts_figure[0], impfacts_figure[1] + added):
            raise ScenarioCountError(f"{path} figure walks count differs from its two source members")
        walk_figure = int(walk[1]), int(walk[2])
        if tnames_amendment(root) is None:
            if any(line.startswith((adoption.TNAMES_COUNT_SCOPE, adoption.MIGBOUND_COUNT_SCOPE, adoption.ROUGH_COUNT_SCOPE, adoption.LEANRUN_COUNT_SCOPE, adoption.DOCCODE_COUNT_SCOPE, adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a test-name recognizers or migration bounds count while it is not in force")
            return walk_figure
        tnames = [line for line in lines if line.startswith(adoption.TNAMES_COUNT_SCOPE)]
        tname = CHOICE_COUNT.fullmatch(tnames[0].removeprefix(adoption.TNAMES_COUNT_PREFIX)) if len(tnames) == 1 else None
        if tname is None:
            raise ScenarioCountError(f"{path} needs one complete test-name recognizers count")
        added = adoption.tnames_delta(root, findings)
        if findings or (int(tname[1]), int(tname[2])) != (walk_figure[0], walk_figure[1] + added):
            raise ScenarioCountError(f"{path} test-name recognizers count differs from its two source members")
        tnames_figure = int(tname[1]), int(tname[2])
        if migbound_amendment(root) is None:
            if any(line.startswith((adoption.MIGBOUND_COUNT_SCOPE, adoption.ROUGH_COUNT_SCOPE, adoption.LEANRUN_COUNT_SCOPE, adoption.DOCCODE_COUNT_SCOPE, adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a migration bounds count while it is not in force")
            return tnames_figure
        migbound_lines = [line for line in lines if line.startswith(adoption.MIGBOUND_COUNT_SCOPE)]
        migbound = (CHOICE_COUNT.fullmatch(migbound_lines[0].removeprefix(adoption.MIGBOUND_COUNT_PREFIX))
                    if len(migbound_lines) == 1 else None)
        if migbound is None:
            raise ScenarioCountError(f"{path} needs one complete migration bounds count")
        added = adoption.migbound_delta(root, findings)
        if findings or (int(migbound[1]), int(migbound[2])) != (tnames_figure[0], tnames_figure[1] + added):
            raise ScenarioCountError(f"{path} migration bounds count differs from its two source members")
        migbound_figure = int(migbound[1]), int(migbound[2])
        if rough_amendment(root) is None:
            if any(line.startswith((adoption.ROUGH_COUNT_SCOPE, adoption.LEANRUN_COUNT_SCOPE, adoption.DOCCODE_COUNT_SCOPE, adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a rough-edge markers or URL lean run count while it is not in force")
            return migbound_figure
        roughs = [line for line in lines if line.startswith(adoption.ROUGH_COUNT_SCOPE)]
        rough = CHOICE_COUNT.fullmatch(roughs[0].removeprefix(adoption.ROUGH_COUNT_PREFIX)) if len(roughs) == 1 else None
        if rough is None:
            raise ScenarioCountError(f"{path} needs one complete rough-edge markers count")
        added = adoption.rough_delta(root, findings)
        if findings or (int(rough[1]), int(rough[2])) != (migbound_figure[0], migbound_figure[1] + added):
            raise ScenarioCountError(f"{path} rough-edge markers count differs from its two source members")
        rough_figure = int(rough[1]), int(rough[2])
        if leanrun_amendment(root) is None:
            if any(line.startswith(adoption.LEANRUN_COUNT_SCOPE) for line in lines):
                raise ScenarioCountError(f"{path} declares a URL lean run count while it is not in force")
            base_figure = rough_figure
        else:
            leanrun_lines = [line for line in lines if line.startswith(adoption.LEANRUN_COUNT_SCOPE)]
            leanrun = (CHOICE_COUNT.fullmatch(leanrun_lines[0].removeprefix(adoption.LEANRUN_COUNT_PREFIX))
                       if len(leanrun_lines) == 1 else None)
            if leanrun is None:
                raise ScenarioCountError(f"{path} needs one complete URL lean run count")
            added = adoption.leanrun_delta(root, findings)
            if findings or (int(leanrun[1]), int(leanrun[2])) != (rough_figure[0], rough_figure[1] + added):
                raise ScenarioCountError(f"{path} URL lean run count differs from its two source members")
            base_figure = int(leanrun[1]), int(leanrun[2])
        if doccode_amendment(root) is None:
            if any(line.startswith((adoption.DOCCODE_COUNT_SCOPE, adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a docs and code count while it is not in force")
            return base_figure
        doccodes = [line for line in lines if line.startswith(adoption.DOCCODE_COUNT_SCOPE)]
        doccode = CHOICE_COUNT.fullmatch(doccodes[0].removeprefix(adoption.DOCCODE_COUNT_PREFIX)) if len(doccodes) == 1 else None
        if doccode is None:
            raise ScenarioCountError(f"{path} needs one complete docs and code count")
        added = adoption.doccode_delta(root, findings)
        if findings or (int(doccode[1]), int(doccode[2])) != (base_figure[0], base_figure[1] + added):
            raise ScenarioCountError(f"{path} docs and code count differs from its two source members")
        impwit_pred_figure = int(doccode[1]), int(doccode[2])
        if impwit_amendment(root) is None:
            if any(line.startswith((adoption.IMPWIT_COUNT_SCOPE, adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a imports corroboration count while it is not in force")
            return impwit_pred_figure
        impwit_lines = [line for line in lines if line.startswith(adoption.IMPWIT_COUNT_SCOPE)]
        impwit = (CHOICE_COUNT.fullmatch(impwit_lines[0].removeprefix(adoption.IMPWIT_COUNT_PREFIX))
               if len(impwit_lines) == 1 else None)
        if impwit is None:
            raise ScenarioCountError(f"{path} needs one complete imports corroboration count")
        added = adoption.impwit_delta(root, findings)
        if findings or (int(impwit[1]), int(impwit[2])) != (impwit_pred_figure[0], impwit_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} imports corroboration count differs from its two source members")
        viewlvl_pred_figure = int(impwit[1]), int(impwit[2])
        if viewlvl_amendment(root) is None:
            if any(line.startswith((adoption.VIEWLVL_COUNT_SCOPE, adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a view levels count while it is not in force")
            return viewlvl_pred_figure
        viewlvl_lines = [line for line in lines if line.startswith(adoption.VIEWLVL_COUNT_SCOPE)]
        viewlvl = (CHOICE_COUNT.fullmatch(viewlvl_lines[0].removeprefix(adoption.VIEWLVL_COUNT_PREFIX))
               if len(viewlvl_lines) == 1 else None)
        if viewlvl is None:
            raise ScenarioCountError(f"{path} needs one complete view levels count")
        added = adoption.viewlvl_delta(root, findings)
        if findings or (int(viewlvl[1]), int(viewlvl[2])) != (viewlvl_pred_figure[0], viewlvl_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} view levels count differs from its two source members")
        walkadv_pred_figure = int(viewlvl[1]), int(viewlvl[2])
        if walkadv_amendment(root) is None:
            if any(line.startswith((adoption.WALKADV_COUNT_SCOPE, adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a walk advice count while it is not in force")
            return walkadv_pred_figure
        walkadv_lines = [line for line in lines if line.startswith(adoption.WALKADV_COUNT_SCOPE)]
        walkadv = (CHOICE_COUNT.fullmatch(walkadv_lines[0].removeprefix(adoption.WALKADV_COUNT_PREFIX))
               if len(walkadv_lines) == 1 else None)
        if walkadv is None:
            raise ScenarioCountError(f"{path} needs one complete walk advice count")
        added = adoption.walkadv_delta(root, findings)
        if findings or (int(walkadv[1]), int(walkadv[2])) != (walkadv_pred_figure[0], walkadv_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} walk advice count differs from its two source members")
        walkerr_pred_figure = int(walkadv[1]), int(walkadv[2])
        if walkerr_amendment(root) is None:
            if any(line.startswith((adoption.WALKERR_COUNT_SCOPE, adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a walk errata count while it is not in force")
            return walkerr_pred_figure
        walkerr_lines = [line for line in lines if line.startswith(adoption.WALKERR_COUNT_SCOPE)]
        walkerr = (CHOICE_COUNT.fullmatch(walkerr_lines[0].removeprefix(adoption.WALKERR_COUNT_PREFIX))
               if len(walkerr_lines) == 1 else None)
        if walkerr is None:
            raise ScenarioCountError(f"{path} needs one complete walk errata count")
        added = adoption.walkerr_delta(root, findings)
        if findings or (int(walkerr[1]), int(walkerr[2])) != (walkerr_pred_figure[0], walkerr_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} walk errata count differs from its two source members")
        codeex_pred_figure = int(walkerr[1]), int(walkerr[2])
        if codeex_amendment(root) is None:
            if any(line.startswith((adoption.CODEEX_COUNT_SCOPE, adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a code excerpts count while it is not in force")
            return codeex_pred_figure
        codeex_lines = [line for line in lines if line.startswith(adoption.CODEEX_COUNT_SCOPE)]
        codeex = (CHOICE_COUNT.fullmatch(codeex_lines[0].removeprefix(adoption.CODEEX_COUNT_PREFIX))
               if len(codeex_lines) == 1 else None)
        if codeex is None:
            raise ScenarioCountError(f"{path} needs one complete code excerpts count")
        added = adoption.codeex_delta(root, findings)
        if findings or (int(codeex[1]), int(codeex[2])) != (codeex_pred_figure[0], codeex_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} code excerpts count differs from its two source members")
        vlerr_pred_figure = int(codeex[1]), int(codeex[2])
        if vlerr_amendment(root) is None:
            if any(line.startswith((adoption.VLERR_COUNT_SCOPE, adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a view levels errata count while it is not in force")
            return vlerr_pred_figure
        vlerr_lines = [line for line in lines if line.startswith(adoption.VLERR_COUNT_SCOPE)]
        vlerr = (CHOICE_COUNT.fullmatch(vlerr_lines[0].removeprefix(adoption.VLERR_COUNT_PREFIX))
               if len(vlerr_lines) == 1 else None)
        if vlerr is None:
            raise ScenarioCountError(f"{path} needs one complete view levels errata count")
        added = adoption.vlerr_delta(root, findings)
        if findings or (int(vlerr[1]), int(vlerr[2])) != (vlerr_pred_figure[0], vlerr_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} view levels errata count differs from its two source members")
        cxerr_pred_figure = int(vlerr[1]), int(vlerr[2])
        if cxerr_amendment(root) is None:
            if any(line.startswith((adoption.CXERR_COUNT_SCOPE, adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a code excerpts errata count while it is not in force")
            return cxerr_pred_figure
        cxerr_lines = [line for line in lines if line.startswith(adoption.CXERR_COUNT_SCOPE)]
        cxerr = (CHOICE_COUNT.fullmatch(cxerr_lines[0].removeprefix(adoption.CXERR_COUNT_PREFIX))
               if len(cxerr_lines) == 1 else None)
        if cxerr is None:
            raise ScenarioCountError(f"{path} needs one complete code excerpts errata count")
        added = adoption.cxerr_delta(root, findings)
        if findings or (int(cxerr[1]), int(cxerr[2])) != (cxerr_pred_figure[0], cxerr_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} code excerpts errata count differs from its two source members")
        idscr_pred_figure = int(cxerr[1]), int(cxerr[2])
        if idscr_amendment(root) is None:
            if any(line.startswith((adoption.IDSCR_COUNT_SCOPE, adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares an identity screening count while it is not in force")
            return idscr_pred_figure
        idscr_lines = [line for line in lines if line.startswith(adoption.IDSCR_COUNT_SCOPE)]
        idscr = (CHOICE_COUNT.fullmatch(idscr_lines[0].removeprefix(adoption.IDSCR_COUNT_PREFIX))
               if len(idscr_lines) == 1 else None)
        if idscr is None:
            raise ScenarioCountError(f"{path} needs one complete identity screening count")
        added = adoption.idscr_delta(root, findings)
        if findings or (int(idscr[1]), int(idscr[2])) != (idscr_pred_figure[0], idscr_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} identity screening count differs from its two source members")
        wcov_pred_figure = int(idscr[1]), int(idscr[2])
        if wcov_amendment(root) is None:
            if any(line.startswith((adoption.WCOV_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a walk coverage count while it is not in force")
            return wcov_pred_figure
        wcov_lines = [line for line in lines if line.startswith(adoption.WCOV_COUNT_SCOPE)]
        wcov = (CHOICE_COUNT.fullmatch(wcov_lines[0].removeprefix(adoption.WCOV_COUNT_PREFIX))
               if len(wcov_lines) == 1 else None)
        if wcov is None:
            raise ScenarioCountError(f"{path} needs one complete walk coverage count")
        added = adoption.wcov_delta(root, findings)
        if findings or (int(wcov[1]), int(wcov[2])) != (wcov_pred_figure[0], wcov_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} walk coverage count differs from its two source members")
        src_figure = int(wcov[1]), int(wcov[2])
        if chlog_amendment(root) is None:
            if any(line.startswith((adoption.CHLOG_COUNT_SCOPE, adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a changelog timeline count while it is not in force")
            return src_figure
        chlogs = [line for line in lines if line.startswith(adoption.CHLOG_COUNT_SCOPE)]
        chlog = CHOICE_COUNT.fullmatch(chlogs[0].removeprefix(adoption.CHLOG_COUNT_PREFIX)) if len(chlogs) == 1 else None
        if chlog is None:
            raise ScenarioCountError(f"{path} needs one complete changelog timeline count")
        added = adoption.chlog_delta(root, findings)
        if findings or (int(chlog[1]), int(chlog[2])) != (src_figure[0], src_figure[1] + added):
            raise ScenarioCountError(f"{path} changelog timeline count differs from its two source members")
        cliffs_pred_figure = int(chlog[1]), int(chlog[2])
        if cliffs_amendment(root) is None:
            if any(line.startswith((adoption.CLIFFS_COUNT_SCOPE, adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a cliffs count while it is not in force")
            return cliffs_pred_figure
        cliffs_lines = [line for line in lines if line.startswith(adoption.CLIFFS_COUNT_SCOPE)]
        cliffs = (CHOICE_COUNT.fullmatch(cliffs_lines[0].removeprefix(adoption.CLIFFS_COUNT_PREFIX))
                  if len(cliffs_lines) == 1 else None)
        if cliffs is None:
            raise ScenarioCountError(f"{path} needs one complete cliffs count")
        added = adoption.cliffs_delta(root, findings)
        if findings or (int(cliffs[1]), int(cliffs[2])) != (cliffs_pred_figure[0], cliffs_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} cliffs count differs from its two source members")
        hpole_pred_figure = int(cliffs[1]), int(cliffs[2])
        if hpole_amendment(root) is None:
            if any(line.startswith((adoption.HPOLE_COUNT_SCOPE, adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a hero Poles count while it is not in force")
            return hpole_pred_figure
        hpole_lines = [line for line in lines if line.startswith(adoption.HPOLE_COUNT_SCOPE)]
        hpole = (CHOICE_COUNT.fullmatch(hpole_lines[0].removeprefix(adoption.HPOLE_COUNT_PREFIX))
               if len(hpole_lines) == 1 else None)
        if hpole is None:
            raise ScenarioCountError(f"{path} needs one complete hero Poles count")
        added = adoption.hpole_delta(root, findings)
        if findings or (int(hpole[1]), int(hpole[2])) != (hpole_pred_figure[0], hpole_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} hero Poles count differs from its two source members")
        hfig_pred_figure = int(hpole[1]), int(hpole[2])
        if hfig_amendment(root) is None:
            if any(line.startswith((adoption.HFIG_COUNT_SCOPE, adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares an HTML figure kinds count while it is not in force")
            return hfig_pred_figure
        hfig_lines = [line for line in lines if line.startswith(adoption.HFIG_COUNT_SCOPE)]
        hfig = (CHOICE_COUNT.fullmatch(hfig_lines[0].removeprefix(adoption.HFIG_COUNT_PREFIX))
               if len(hfig_lines) == 1 else None)
        if hfig is None:
            raise ScenarioCountError(f"{path} needs one complete HTML figure kinds count")
        added = adoption.hfig_delta(root, findings)
        if findings or (int(hfig[1]), int(hfig[2])) != (hfig_pred_figure[0], hfig_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} HTML figure kinds count differs from its two source members")
        rdep_pred_figure = int(hfig[1]), int(hfig[2])
        if rdep_amendment(root) is None:
            if any(line.startswith((adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a reading depth count while it is not in force")
            return rdep_pred_figure
        rdep_lines = [line for line in lines if line.startswith(adoption.RDEP_COUNT_SCOPE)]
        rdep = (CHOICE_COUNT.fullmatch(rdep_lines[0].removeprefix(adoption.RDEP_COUNT_PREFIX))
                if len(rdep_lines) == 1 else None)
        if rdep is None:
            raise ScenarioCountError(f"{path} needs one complete reading depth count")
        added = adoption.rdep_delta(root, findings)
        if findings or (int(rdep[1]), int(rdep[2])) != (rdep_pred_figure[0], rdep_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} reading depth count differs from its two source members")
        sal_pred_figure = int(rdep[1]), int(rdep[2])
        if sal_amendment(root) is None:
            if any(line.startswith((adoption.SAL_COUNT_SCOPE, adoption.VSCREEN_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a salience ranking count while it is not in force")
            return sal_pred_figure
        sal_lines = [line for line in lines if line.startswith(adoption.SAL_COUNT_SCOPE)]
        sal = (CHOICE_COUNT.fullmatch(sal_lines[0].removeprefix(adoption.SAL_COUNT_PREFIX))
               if len(sal_lines) == 1 else None)
        if sal is None:
            raise ScenarioCountError(f"{path} needs one complete salience ranking count")
        added = adoption.sal_delta(root, findings)
        if findings or (int(sal[1]), int(sal[2])) != (sal_pred_figure[0], sal_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} salience ranking count differs from its two source members")
        vscreen_pred_figure = int(sal[1]), int(sal[2])
        if vscreen_amendment(root) is None:
            if any(line.startswith((adoption.VSCREEN_COUNT_SCOPE, adoption.REX_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a verdict screening count while it is not in force")
            return vscreen_pred_figure
        vscreen_lines = [line for line in lines if line.startswith(adoption.VSCREEN_COUNT_SCOPE)]
        vscreen = (CHOICE_COUNT.fullmatch(vscreen_lines[0].removeprefix(adoption.VSCREEN_COUNT_PREFIX))
               if len(vscreen_lines) == 1 else None)
        if vscreen is None:
            raise ScenarioCountError(f"{path} needs one complete verdict screening count")
        added = adoption.vscreen_delta(root, findings)
        if findings or (int(vscreen[1]), int(vscreen[2])) != (vscreen_pred_figure[0], vscreen_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} verdict screening count differs from its two source members")
        rex_pred_figure = int(vscreen[1]), int(vscreen[2])
        if rex_amendment(root) is None:
            if any(line.startswith((adoption.REX_COUNT_SCOPE, adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a running example count while it is not in force")
            return rex_pred_figure
        rex_lines = [line for line in lines if line.startswith(adoption.REX_COUNT_SCOPE)]
        rex = (CHOICE_COUNT.fullmatch(rex_lines[0].removeprefix(adoption.REX_COUNT_PREFIX))
               if len(rex_lines) == 1 else None)
        if rex is None:
            raise ScenarioCountError(f"{path} needs one complete running example count")
        added = adoption.rex_delta(root, findings)
        if findings or (int(rex[1]), int(rex[2])) != (rex_pred_figure[0], rex_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} running example count differs from its two source members")
        stf_pred_figure = int(rex[1]), int(rex[2])
        if stf_amendment(root) is None:
            if any(line.startswith((adoption.STF_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a state figures count while it is not in force")
            return stf_pred_figure
        stf_lines = [line for line in lines if line.startswith(adoption.STF_COUNT_SCOPE)]
        stf = (CHOICE_COUNT.fullmatch(stf_lines[0].removeprefix(adoption.STF_COUNT_PREFIX))
               if len(stf_lines) == 1 else None)
        if stf is None:
            raise ScenarioCountError(f"{path} needs one complete state figures count")
        added = adoption.stf_delta(root, findings)
        if findings or (int(stf[1]), int(stf[2])) != (stf_pred_figure[0], stf_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} state figures count differs from its two source members")
        cleq_pred_figure = int(stf[1]), int(stf[2])
        if cleq_amendment(root) is None:
            if any(line.startswith((adoption.CLEQ_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a claim-ledger equality count while it is not in force")
            return cleq_pred_figure
        cleq_lines = [line for line in lines if line.startswith(adoption.CLEQ_COUNT_SCOPE)]
        cleq = (CHOICE_COUNT.fullmatch(cleq_lines[0].removeprefix(adoption.CLEQ_COUNT_PREFIX))
               if len(cleq_lines) == 1 else None)
        if cleq is None:
            raise ScenarioCountError(f"{path} needs one complete claim-ledger equality count")
        added = adoption.cleq_delta(root, findings)
        if findings or (int(cleq[1]), int(cleq[2])) != (cleq_pred_figure[0], cleq_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} claim-ledger equality count differs from its two source members")
        tuc_pred_figure = int(cleq[1]), int(cleq[2])
        if tuc_amendment(root) is None:
            if any(line.startswith((adoption.TUC_COUNT_SCOPE, adoption.STFERR_COUNT_SCOPE, adoption.CLIP_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a top-unit coverage count while it is not in force")
            return tuc_pred_figure
        tuc_lines = [line for line in lines if line.startswith(adoption.TUC_COUNT_SCOPE)]
        tuc = (CHOICE_COUNT.fullmatch(tuc_lines[0].removeprefix(adoption.TUC_COUNT_PREFIX))
               if len(tuc_lines) == 1 else None)
        if tuc is None:
            raise ScenarioCountError(f"{path} needs one complete top-unit coverage count")
        added = adoption.tuc_delta(root, findings)
        if findings or (int(tuc[1]), int(tuc[2])) != (tuc_pred_figure[0], tuc_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} top-unit coverage count differs from its two source members")
        stferr_pred_figure = int(tuc[1]), int(tuc[2])
        if stferr_amendment(root) is None:
            if any(line.startswith((adoption.STFERR_COUNT_SCOPE, adoption.SIZECOV_COUNT_SCOPE, adoption.EXPREM_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE, adoption.ATLAS_COUNT_SCOPE, adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a state figure errata count while it is not in force")
            return stferr_pred_figure
        stferr_lines = [line for line in lines if line.startswith(adoption.STFERR_COUNT_SCOPE)]
        stferr = (CHOICE_COUNT.fullmatch(stferr_lines[0].removeprefix(adoption.STFERR_COUNT_PREFIX))
               if len(stferr_lines) == 1 else None)
        if stferr is None:
            raise ScenarioCountError(f"{path} needs one complete state figure errata count")
        added = adoption.stferr_delta(root, findings)
        if findings or (int(stferr[1]), int(stferr[2])) != (stferr_pred_figure[0], stferr_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} state figure errata count differs from its two source members")
        clip_pred_figure = int(stferr[1]), int(stferr[2])
        if clip_amendment(root) is None:
            if any(line.startswith(adoption.CLIP_COUNT_SCOPE) for line in lines):
                raise ScenarioCountError(f"{path} declares a CLI and library packs count while it is not in force")
            return clip_pred_figure
        clip_lines = [line for line in lines if line.startswith(adoption.CLIP_COUNT_SCOPE)]
        clip = (CHOICE_COUNT.fullmatch(clip_lines[0].removeprefix(adoption.CLIP_COUNT_PREFIX))
               if len(clip_lines) == 1 else None)
        if clip is None:
            raise ScenarioCountError(f"{path} needs one complete CLI and library packs count")
        added = adoption.clip_delta(root, findings)
        if findings or (int(clip[1]), int(clip[2])) != (clip_pred_figure[0], clip_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} CLI and library packs count differs from its two source members")
        sizecov_pred_figure = int(clip[1]), int(clip[2])
        if sizecov_amendment(root) is None:
            if any(line.startswith(adoption.SIZECOV_COUNT_SCOPE) for line in lines):
                raise ScenarioCountError(f"{path} declares a size and coverage count while it is not in force")
            return sizecov_pred_figure
        sizecov_lines = [line for line in lines if line.startswith(adoption.SIZECOV_COUNT_SCOPE)]
        sizecov = (CHOICE_COUNT.fullmatch(sizecov_lines[0].removeprefix(adoption.SIZECOV_COUNT_PREFIX))
               if len(sizecov_lines) == 1 else None)
        if sizecov is None:
            raise ScenarioCountError(f"{path} needs one complete size and coverage count")
        added = adoption.sizecov_delta(root, findings)
        if findings or (int(sizecov[1]), int(sizecov[2])) != (sizecov_pred_figure[0], sizecov_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} size and coverage count differs from its two source members")
        exprem_pred_figure = int(sizecov[1]), int(sizecov[2])
        if exprem_amendment(root) is None:
            if any(line.startswith(adoption.EXPREM_COUNT_SCOPE) for line in lines):
                raise ScenarioCountError(f"{path} declares an example premise count while it is not in force")
            return exprem_pred_figure
        exprem_lines = [line for line in lines if line.startswith(adoption.EXPREM_COUNT_SCOPE)]
        exprem = (CHOICE_COUNT.fullmatch(exprem_lines[0].removeprefix(adoption.EXPREM_COUNT_PREFIX))
               if len(exprem_lines) == 1 else None)
        if exprem is None:
            raise ScenarioCountError(f"{path} needs one complete example premise count")
        added = adoption.exprem_delta(root, findings)
        if findings or (int(exprem[1]), int(exprem[2])) != (exprem_pred_figure[0], exprem_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} example premise count differs from its two source members")
        drc_pred_figure = int(exprem[1]), int(exprem[2])
        if drc_amendment(root) is None:
            if any(line.startswith(adoption.DRC_COUNT_SCOPE) for line in lines):
                raise ScenarioCountError(f"{path} declares a declarative recognizers count while it is not in force")
            return drc_pred_figure
        drc_lines = [line for line in lines if line.startswith(adoption.DRC_COUNT_SCOPE)]
        drc = (CHOICE_COUNT.fullmatch(drc_lines[0].removeprefix(adoption.DRC_COUNT_PREFIX))
               if len(drc_lines) == 1 else None)
        if drc is None:
            raise ScenarioCountError(f"{path} needs one complete declarative recognizers count")
        added = adoption.drc_delta(root, findings)
        if findings or (int(drc[1]), int(drc[2])) != (drc_pred_figure[0], drc_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} declarative recognizers count differs from its two source members")
        atlas_pred_figure = int(drc[1]), int(drc[2])
        if atlas_amendment(root) is None:
            if any(line.startswith(adoption.ATLAS_COUNT_SCOPE) for line in lines):
                raise ScenarioCountError(f"{path} declares an atlas pages count while it is not in force")
            return atlas_pred_figure
        atlas_lines = [line for line in lines if line.startswith(adoption.ATLAS_COUNT_SCOPE)]
        atlas = (CHOICE_COUNT.fullmatch(atlas_lines[0].removeprefix(adoption.ATLAS_COUNT_PREFIX))
               if len(atlas_lines) == 1 else None)
        if atlas is None:
            raise ScenarioCountError(f"{path} needs one complete atlas pages count")
        added = adoption.atlas_delta(root, findings)
        if findings or (int(atlas[1]), int(atlas[2])) != (atlas_pred_figure[0], atlas_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} atlas pages count differs from its two source members")
        pagev_pred_figure = int(atlas[1]), int(atlas[2])
        if pagev_amendment(root) is None:
            if any(line.startswith((adoption.PAGEV_COUNT_SCOPE, adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a page views count while it is not in force")
            return pagev_pred_figure
        pagev_lines = [line for line in lines if line.startswith(adoption.PAGEV_COUNT_SCOPE)]
        pagev = (CHOICE_COUNT.fullmatch(pagev_lines[0].removeprefix(adoption.PAGEV_COUNT_PREFIX))
               if len(pagev_lines) == 1 else None)
        if pagev is None:
            raise ScenarioCountError(f"{path} needs one complete page views count")
        added = adoption.pagev_delta(root, findings)
        if findings or (int(pagev[1]), int(pagev[2])) != (pagev_pred_figure[0], pagev_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} page views count differs from its two source members")
        dharv_pred_figure = int(pagev[1]), int(pagev[2])
        if dharv_amendment(root) is None:
            if any(line.startswith((adoption.DHARV_COUNT_SCOPE, adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a decision-record harvest count while it is not in force")
            return dharv_pred_figure
        dharv_lines = [line for line in lines if line.startswith(adoption.DHARV_COUNT_SCOPE)]
        dharv = (CHOICE_COUNT.fullmatch(dharv_lines[0].removeprefix(adoption.DHARV_COUNT_PREFIX))
               if len(dharv_lines) == 1 else None)
        if dharv is None:
            raise ScenarioCountError(f"{path} needs one complete decision-record harvest count")
        added = adoption.dharv_delta(root, findings)
        if findings or (int(dharv[1]), int(dharv[2])) != (dharv_pred_figure[0], dharv_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} decision-record harvest count differs from its two source members")
        gterm_pred_figure = int(dharv[1]), int(dharv[2])
        if gterm_amendment(root) is None:
            if any(line.startswith((adoption.GTERM_COUNT_SCOPE, adoption.DEPVIEW_COUNT_SCOPE, adoption.TORD_COUNT_SCOPE)) for line in lines):
                raise ScenarioCountError(f"{path} declares a glossary terms count while it is not in force")
            return gterm_pred_figure
        gterm_lines = [line for line in lines if line.startswith(adoption.GTERM_COUNT_SCOPE)]
        gterm = (CHOICE_COUNT.fullmatch(gterm_lines[0].removeprefix(adoption.GTERM_COUNT_PREFIX))
               if len(gterm_lines) == 1 else None)
        if gterm is None:
            raise ScenarioCountError(f"{path} needs one complete glossary terms count")
        added = adoption.gterm_delta(root, findings)
        if findings or (int(gterm[1]), int(gterm[2])) != (gterm_pred_figure[0], gterm_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} glossary terms count differs from its two source members")
        depview_pred_figure = int(gterm[1]), int(gterm[2])
        if depview_amendment(root) is None:
            if any(line.startswith(adoption.DEPVIEW_COUNT_SCOPE) for line in lines):
                raise ScenarioCountError(f"{path} declares a deployment view count while it is not in force")
            return depview_pred_figure
        depview_lines = [line for line in lines if line.startswith(adoption.DEPVIEW_COUNT_SCOPE)]
        depview = (CHOICE_COUNT.fullmatch(depview_lines[0].removeprefix(adoption.DEPVIEW_COUNT_PREFIX))
               if len(depview_lines) == 1 else None)
        if depview is None:
            raise ScenarioCountError(f"{path} needs one complete deployment view count")
        added = adoption.depview_delta(root, findings)
        if findings or (int(depview[1]), int(depview[2])) != (depview_pred_figure[0], depview_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} deployment view count differs from its two source members")
        tord_pred_figure = int(depview[1]), int(depview[2])
        if tord_amendment(root) is None:
            if any(line.startswith(adoption.TORD_COUNT_SCOPE) for line in lines):
                raise ScenarioCountError(f"{path} declares a term order count while it is not in force")
            return tord_pred_figure
        tord_lines = [line for line in lines if line.startswith(adoption.TORD_COUNT_SCOPE)]
        tord = (CHOICE_COUNT.fullmatch(tord_lines[0].removeprefix(adoption.TORD_COUNT_PREFIX))
               if len(tord_lines) == 1 else None)
        if tord is None:
            raise ScenarioCountError(f"{path} needs one complete term order count")
        added = adoption.tord_delta(root, findings)
        if findings or (int(tord[1]), int(tord[2])) != (tord_pred_figure[0], tord_pred_figure[1] + added):
            raise ScenarioCountError(f"{path} term order count differs from its two source members")
        return int(tord[1]), int(tord[2])

    if len(legacy) != 1:
        raise ScenarioCountError(f"{path} needs exactly one historical effective composition count")
    return int(legacy[0][0]), int(legacy[0][1])


def source_example_member_counts(root: Path) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    counts = []
    for rel in (adoption.VBASE_SCREENING_SPEC, adoption.P5_ADVICE_SPEC):
        text = (root / rel).read_text(encoding="utf-8")
        by_regex = parse_regex(text, rel).modified
        by_lines = parse_manual(text, rel).modified
        if len(by_regex) != 1 or by_regex != by_lines:
            raise ScenarioCountError(f"{rel} source-example advice member counts disagree")
        counts.append(by_regex[0].scenario_count)
    return counts[0], counts[1]


# --------------------------------------------------------------------------
# --with-proposed: apply a candidate package's proposed/*.patch files in a
# scratch copy. The tracked tree is never touched.
# --------------------------------------------------------------------------

def _run_git_apply(cwd: Path, patch_file: Path, check_only: bool) -> None:
    args = ["git", "apply", "--whitespace=nowarn"]
    if check_only:
        args.append("--check")
    args.append(str(patch_file))
    result = subprocess.run(args, cwd=cwd, capture_output=True, text=True)
    if result.returncode != 0:
        raise ScenarioCountError(
            f"git apply {'--check ' if check_only else ''}failed for {patch_file.name}:\n"
            f"{result.stdout}{result.stderr}"
        )


def _patch_target_path(patch_file: Path) -> str:
    for line in patch_file.read_text(errors="replace").splitlines():
        if line.startswith("+++ b/"):
            return line[len("+++ b/"):]
        if line.startswith("+++ "):
            candidate = line[4:]
            return candidate[2:] if candidate.startswith("b/") else candidate
    raise ScenarioCountError(f"could not find a patch target line in {patch_file}")


@contextlib.contextmanager
def with_proposed_scratch(root: Path, package_dir: Path):
    proposed = package_dir / "proposed"
    if not proposed.is_dir():
        raise ScenarioCountError(f"no 'proposed' directory under {package_dir}")
    patch_files = sorted(proposed.glob("*.patch"))
    if not patch_files:
        raise ScenarioCountError(f"no *.patch files found under {proposed}")
    comp_files = composition_inputs(root)
    targets = {_patch_target_path(p) for p in patch_files}
    needed = {f.relative_to(root).as_posix() for f in comp_files} | {STATUS_PAGE_REL} | targets
    with tempfile.TemporaryDirectory(prefix="polaris-scenario-recount-") as tmp:
        scratch = Path(tmp)
        for rel in sorted(needed):
            src = root / rel
            if not src.is_file():
                continue  # a patch creating a brand-new file: nothing to seed
            dest = scratch / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(src.read_bytes())
        for pf in patch_files:
            _run_git_apply(scratch, pf, check_only=True)
        for pf in patch_files:
            _run_git_apply(scratch, pf, check_only=False)
        yield scratch


# --------------------------------------------------------------------------
# Reporting.
# --------------------------------------------------------------------------

def render_report(result: CompositionResult, label: str) -> str:
    lines = [f"Composition ({label}):"]
    for f in result.files:
        lines.append(f"  - {f}")
    lines.append("")
    lines.append("Per-file raw counts (before composition; MODIFIED/ADDED scenario tallies only):")
    for file_label, d1, _d2 in result.per_file:
        added_n = sum(r.scenario_count for r in d1.added)
        modified_n = sum(r.scenario_count for r in d1.modified)
        lines.append(
            f"  {file_label}: ADDED {len(d1.added)} requirements/{added_n} scenarios, "
            f"MODIFIED {len(d1.modified)} requirements/{modified_n} scenarios, "
            f"REMOVED {len(d1.removed)}, RENAMED {len(d1.renamed)}"
        )
    lines.append("")
    lines.append(f"Per-requirement composed scenario counts ({len(result.per_requirement)} requirements):")
    for _key, (name, count) in sorted(result.per_requirement.items()):
        lines.append(f"  {count:3d}  {name}")
    lines.append("")
    lines.append(f"TOTAL: {len(result.per_requirement)} requirements, {result.total} scenarios")
    return "\n".join(lines)


# --------------------------------------------------------------------------
# selftest: rule-6 mutation fixtures, each built in an isolated temp dir.
# --------------------------------------------------------------------------

GOOD_BASE_SPEC = """# Fixture base capability

## ADDED Requirements

### Requirement: Alpha

Alpha body.

#### Scenario: A1

- **WHEN** one
- **THEN** two

#### Scenario: A2

- **WHEN** one
- **THEN** two

### Requirement: Beta

Beta body.

#### Scenario: B1

- **WHEN** one
- **THEN** two

### Requirement: Gamma

Gamma body.

#### Scenario: G1

- **WHEN** one
- **THEN** two
"""

GOOD_OVERLAY_SPEC = """# Fixture overlay

## RENAMED Requirements
- FROM: `### Requirement: Gamma`
- TO: `### Requirement: Gamma Prime`

## REMOVED Requirements

### Requirement: Beta

(no longer needed)

## MODIFIED Requirements

### Requirement: Alpha

Alpha modified body.

#### Scenario: A1

- **WHEN** one
- **THEN** two (modified)

## ADDED Requirements

### Requirement: Delta

Delta body.

#### Scenario: D1

- **WHEN** one
- **THEN** two

#### Scenario: D2

- **WHEN** one
- **THEN** two
"""

GOOD_THIRD_SPEC = """# Third change

## ADDED Requirements

### Requirement: Epsilon

Epsilon body.

#### Scenario: E1

- **WHEN** one
- **THEN** two
"""

# Composed: Alpha(1, replaced) + Gamma Prime(1, renamed) + Delta(2, added) = 4
# scenarios over 3 requirements. Beta(1) is removed.
GOOD_TOTAL_SCENARIOS = 4
GOOD_TOTAL_REQUIREMENTS = 3

GOOD_STATUS_PAGE = (
    "# Fixture project status\n\n"
    f"Read the predecessor together with the overlay: {GOOD_TOTAL_REQUIREMENTS} requirements "
    f"and {GOOD_TOTAL_SCENARIOS} scenarios in the effective composition.\n"
)


def _write_good_fixture(base: Path) -> None:
    base_spec = base / "openspec/changes/fixture-base-change/specs/polaris-generation/spec.md"
    overlay_spec = base / "openspec/changes/fixture-overlay-change/specs/polaris-generation/spec.md"
    base_spec.parent.mkdir(parents=True, exist_ok=True)
    overlay_spec.parent.mkdir(parents=True, exist_ok=True)
    base_spec.write_text(GOOD_BASE_SPEC)
    overlay_spec.write_text(GOOD_OVERLAY_SPEC)
    (base / STATUS_PAGE_REL).write_text(GOOD_STATUS_PAGE)


def _check_totals(result: CompositionResult, status_reqs: int, status_scenarios: int, *, expect: int | None = None) -> None:
    expected = expect if expect is not None else status_scenarios
    if result.total != expected:
        raise ScenarioCountError(
            f"scenario total mismatch: recomputed {result.total}, expected {expected} "
            f"({'--expect override' if expect is not None else 'PROJECT-STATUS.md assertion'})"
        )
    if expect is None and len(result.per_requirement) != status_reqs:
        raise ScenarioCountError(
            f"requirement count mismatch: recomputed {len(result.per_requirement)}, "
            f"PROJECT-STATUS.md asserts {status_reqs}"
        )


def _run_check(root: Path, *, expect: int | None = None) -> tuple[CompositionResult, int, int]:
    result = build_composition(root)
    status_reqs, status_scenarios = read_status_assertion(
        root, screening_state=result.screening_state, source_example_state=result.source_example_state)
    _check_totals(result, status_reqs, status_scenarios, expect=expect)
    return result, status_reqs, status_scenarios


def _expect_fail(label: str, fn) -> None:
    try:
        fn()
    except ScenarioCountError:
        print(f"  [ok] {label}: check failed closed as expected")
        return
    raise ScenarioCountError(f"selftest fixture '{label}' did not fail: the check passed on a mutated input")


def _copy_composition_inputs(root: Path, dest: Path) -> None:
    for source in [*composition_inputs(root), root / STATUS_PAGE_REL]:
        target = dest / source.relative_to(root)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(source.read_bytes())


def _later_row_predicates(adoption, keep: tuple[str, ...]) -> list[tuple[str, Callable[[str], bool], str]]:
    """Every Polaris amendment row predicate the adoption module defines, but those named in `keep`,
    each as `(name, predicate, tag)`.

    A historical control projects the ledger as it stood at its version by removing the rows of every
    later amendment. Read from the module rather than listed here, so an amendment added later is
    removed too: listing only the next row left every later amendment in force, and from raw-read
    disclosure 2.17, which requires URL source v2.1, the projection refused to count at all
    (syzygy-3efd.82). Each predicate `is_<x>_row` is paired with the tag constant `<X>_TAG`, and every
    tag constant but the declared source's own (v2.0, which has no row predicate) must have its
    predicate, so an amendment whose predicate escapes the naming convention names itself here.
    """
    names = sorted(name for name in dir(adoption) if re.fullmatch(r"is_[a-z0-9_]+_row", name))
    tags = sorted(name for name in dir(adoption) if re.fullmatch(r"[A-Z0-9_]+_TAG", name))
    paired = {name: name[3:-4].upper() + "_TAG" for name in names}
    unpaired_tags = sorted(set(tags) - set(paired.values()) - {"DECLARED_SOURCE_TAG"})
    unpaired_names = sorted(name for name, tag in paired.items() if tag not in tags)
    if unpaired_tags or unpaired_names or "DECLARED_SOURCE_TAG" not in tags:
        raise ScenarioCountError("selftest setup error: amendment tags and row predicates do not pair: "
                                 f"tags without a predicate {unpaired_tags}, predicates without a tag {unpaired_names}")
    if "is_url_source_row" not in names or any(name not in names for name in keep):
        raise ScenarioCountError("selftest setup error: the adoption module's row predicates are not as expected")
    return [(name, getattr(adoption, name), getattr(adoption, paired[name])) for name in names if name not in keep]


def _project_ledger(ledger: Path, predicates: list[tuple[str, Callable[[str], bool], str]]) -> None:
    """Remove later adoption claims without treating references in prose as claims."""
    lines = ledger.read_text(encoding="utf-8").splitlines(keepends=True)
    removed = set()
    for name, claims, tag in predicates:
        tag_cells = {tag, f"`{tag}`"}
        for line in lines:
            cells = [cell.strip() for cell in line.split("|")[1:-1]]
            tagged = tag_cells.intersection(cells[6:] if len(cells) == 7 else cells)
            claimed = claims(line.rstrip("\n"))
            if tagged and not claimed:
                raise ScenarioCountError(f"selftest setup error: `{name}` misses a ledger row claiming `{tag}`")
            if claimed:
                removed.add(line)
    if not removed:
        raise ScenarioCountError("selftest setup error: the ledger projection removed no row")
    ledger.write_text("".join(line for line in lines if line not in removed), encoding="utf-8")


def _write_historical_status(root: Path, requirements: int, scenarios: int) -> None:
    import check_spec_reconciliation as adoption

    for path in (adoption.VBASE_SCREENING_SPEC, *adoption.P5_ADVICE_SUBJECTS):
        (root / path).unlink(missing_ok=True)
    (root / STATUS_PAGE_REL).write_text(
        f"{requirements} requirements and {scenarios} scenarios in the effective composition.\n",
        encoding="utf-8",
    )


def _declared_source_selftest(base: Path) -> None:
    """Exercise the reviewed v2.0 predecessor before the v2.1 adoption row."""
    if declared_source_amendment(ROOT) is None:
        return  # Historical tools/trees have no such amendment to project.
    import check_spec_reconciliation as adoption
    fixture = base / "declared-source"
    _copy_composition_inputs(ROOT, fixture)
    _project_ledger(fixture / adoption.AGENT_ADOPTIONS, _later_row_predicates(adoption, keep=()))
    _write_historical_status(fixture, 38, 277)
    result, _reqs, _scenarios = _run_check(fixture)
    expected = {"Operator-agent authoring mode": 5,
                "Agent brief and mechanically checked draft": 28,
                "Fresh-context review in the operator-agent mode": 17,
                "Self-reported discovery and in-session clarification": 6,
                "Declared local-source admission": 3}
    if (len(result.per_requirement), result.total) != (38, 277) or any(
            result.per_requirement.get(normalize_name(name)) != (name, count)
            for name, count in expected.items()):
        raise ScenarioCountError("declared-source control differs from literal five-requirement counts")
    print("  [ok] declared-source: verified five replacements and046 rename total38/277")
    projected = base / "declared-source-projected"
    _copy_composition_inputs(fixture, projected)
    if _run_check(projected)[0].per_requirement != result.per_requirement:
        raise ScenarioCountError("projected declared-source inputs lose the effective composition")
    print("  [ok] declared-source: projected install keeps binding inputs and effective composition")
    for name, target_kind in (("missing-row", "row"), ("changed-spec", "spec")):
        tree = base / ("declared-source-" + name)
        shutil.copytree(fixture, tree)
        target = tree / (adoption.AGENT_ADOPTIONS if target_kind == "row" else adoption.DECLARED_SOURCE_SPEC)
        text = target.read_text()
        if target_kind == "row":
            row = next(line for line in text.splitlines() if line.startswith("| A-4 |"))
            target.write_text(text.replace(row + "\n", "", 1))
        else:
            target.write_text(text + "\nchanged\n")
        _expect_fail("declared-source " + name + " refuses counting", lambda: build_composition(tree))
    (projected / adoption.AGENT_ADOPTIONS).unlink()
    _expect_fail("projected declared-source missing binding refuses instead of recounting329",
                 lambda: build_composition(projected))


def _url_source_selftest(base: Path) -> None:
    if url_source_amendment(ROOT) is None:
        return  # The transaction or an archived tree may precede adoption.
    import check_spec_reconciliation as adoption

    fixture = base / "url-source"
    _copy_composition_inputs(ROOT, fixture)
    _project_ledger(fixture / adoption.AGENT_ADOPTIONS,
                    _later_row_predicates(adoption, keep=("is_url_source_row",)))
    _write_historical_status(fixture, 39, 333)
    result, _reqs, _scenarios = _run_check(fixture)
    expected = {"Provenance-bound source policy": 14,
                "Operator-agent authoring mode": 6,
                "Fresh-context review in the operator-agent mode": 37,
                "Trunk-tip revision pinned at launch": 24,
                "Declared URL dossier supervisor": 27}
    if (len(result.per_requirement), result.total) != (39, 333) or any(
            result.per_requirement.get(normalize_name(name)) != (name, count)
            for name, count in expected.items()):
        raise ScenarioCountError("URL declared-source control differs from literal v2.1 counts")
    print("  [ok] URL declared-source: four replacements and one addition total 39/333")

    projected = base / "url-source-projected"
    _copy_composition_inputs(fixture, projected)
    if _run_check(projected)[0].per_requirement != result.per_requirement:
        raise ScenarioCountError("projected URL declared-source inputs lose the effective composition")
    print("  [ok] URL declared-source: projected install keeps binding inputs and effective composition")

    (projected / adoption.URL_SOURCE_RFC_PATHS[-1]).unlink()
    _expect_fail("projected URL declared-source missing contract binding refuses counting",
                 lambda: build_composition(projected))


def _tech_critique_pin_selftest(base: Path) -> None:
    import check_spec_reconciliation as adoption

    text = tech_critique_amendment(ROOT)
    if text is None:
        return
    fixture = base / "tech-critique-pin"
    subprocess.run(["git", "clone", "--quiet", "--shared", "--no-checkout", str(ROOT), str(fixture)],
                   capture_output=True, check=True)
    protected = subprocess.check_output(
        ["git", "-C", str(ROOT), "rev-parse", "refs/remotes/origin/main"], text=True
    ).strip()
    subprocess.run(["git", "-C", str(fixture), "update-ref", "refs/remotes/origin/main", protected],
                   capture_output=True, check=True)
    subprocess.run(["git", "-C", str(fixture), "checkout", "--quiet", "--detach", "HEAD"],
                   capture_output=True, check=True)
    if tech_critique_amendment(fixture) != text:
        raise ScenarioCountError("projected Tech Standards Critique lost its reviewed pin")

    ledger = fixture / adoption.AGENT_ADOPTIONS
    original = ledger.read_text(encoding="utf-8")
    row = next(line for line in original.splitlines() if adoption.is_tech_critique_row(line))
    oid = adoption.tech_critique_rows(fixture)[0][2].strip("`")
    predecessor = adoption.lean_dossier_rows(fixture)[0][2].strip("`")
    if row.count(oid) != 3 or predecessor == oid:
        raise ScenarioCountError("Tech Standards Critique selftest needs distinct reviewed pins")
    for substitute, reason in ((predecessor, "absent path"), ("0" * 40, "absent commit")):
        ledger.write_text(original.replace(row, row.replace(oid, substitute), 1), encoding="utf-8")
        try:
            tech_critique_amendment(fixture)
        except ScenarioCountError as error:
            if str(error).endswith(f"`{substitute}` ({reason})"):
                print(f"  [ok] Tech Standards Critique pin: check refuses {reason}")
                continue
            raise
        raise ScenarioCountError(f"Tech Standards Critique counted a pin with {reason}")

    ledger.write_text(original, encoding="utf-8")
    tag = adoption.TECH_CRITIQUE_TAG
    command = ["git", "-C", str(fixture), "tag", "--force", tag]
    subprocess.run([*command, oid], capture_output=True, check=True)
    if tech_critique_amendment(fixture) != text:
        raise ScenarioCountError("Tech Standards Critique rejected its exact tag")
    subprocess.run([*command, predecessor], capture_output=True, check=True)
    try:
        tech_critique_amendment(fixture)
    except ScenarioCountError as error:
        if str(error).endswith(f"tag `{tag}` does not resolve to pinned `{oid}`"):
            print("  [ok] Tech Standards Critique pin: check refuses a tag targeting the predecessor")
            return
        raise
    raise ScenarioCountError("Tech Standards Critique counted a tag targeting the predecessor")


def _screening_status_selftest(base: Path) -> None:
    import check_spec_reconciliation as adoption

    fixture = base / "screening-status"
    fixture.mkdir()
    status = fixture / STATUS_PAGE_REL
    holding = "Before the derived-base screening version is effective, Polaris has 39 requirements and 579 scenarios."
    active = "With the derived-base screening version effective, Polaris has 39 requirements and 603 scenarios."
    pair = f"{holding}\n\n{active}\n"
    status.write_text(f"```md\n{active}\n```\n<!-- {holding} -->\n{pair}", encoding="utf-8")
    for state, expected in (("candidate", (39, 579)), ("staged", (39, 579)),
                            ("reverted", (39, 579)), ("effective", (39, 603))):
        if read_status_assertion(fixture, screening_state=state, source_example_state="candidate") != expected:
            raise ScenarioCountError(f"screening status did not select the expected {state} total")
    print("  [ok] screening status: candidate, staged and reverted use 39/579 and effective uses 39/603")
    for label, text in (
        ("missing visible holding count", f"<!-- {holding} -->\n{active}\n"),
        ("missing visible effective count", f"{holding}\n```md\n{active}\n```\n"),
        ("duplicate visible effective count", f"{pair}{active}\n"),
        ("malformed visible effective count", pair.replace("603 scenarios.", "603 or more scenarios.")),
        ("unconditional legacy count beside phase counts", f"{pair}39 requirements and 597 scenarios in the effective composition.\n"),
    ):
        status.write_text(text, encoding="utf-8")
        _expect_fail(label, lambda: read_status_assertion(
            fixture, screening_state="staged", source_example_state="candidate"))

    ledger = fixture / "projected-ledger.md"
    tag = adoption.VBASE_SCREENING_TAG
    neutral = f"| A-1 | date | hash | History | Mentions `{tag}` | revert | — |\n"
    claim = f"| A-2 | date | hash | Version | Why | revert | `{tag}` |\n"
    ledger.write_text(neutral + claim, encoding="utf-8")
    _project_ledger(ledger, [("is_vbase_screening_row", adoption.is_vbase_screening_row, tag)])
    if ledger.read_text(encoding="utf-8") != neutral:
        raise ScenarioCountError("screening projection removed a neutral historical tag mention")
    print("  [ok] screening projection retains a neutral tag mention while removing the tagged claim")

    ledger.write_text(neutral + claim, encoding="utf-8")
    _expect_fail("screening projection with an unrecognized real Tag cell",
                 lambda: _project_ledger(ledger, [("broken_predicate", lambda _line: False, tag)]))


# Each counter amendment reader's refusal names its own change (syzygy-3efd.97): the label is a
# literal here, never read from the module, so a reader copied from its predecessor with the old
# label fails. Two readers carry no label and are listed apart; the denominator is every reader.
AMENDMENT_LABELS = (
    ("declared_source", "declared_source", "declared-source"),
    ("url_source", "url_source", "URL declared-source"),
    ("figure", "figure", "figure homes and fit"),
    ("derived", "derived", "derived observed facts"),
    ("ledger", "ledger", "ledger packs thesis"),
    ("kinds", "kinds", "figure kinds"),
    ("manifests", "manifests", "manifest recognizers"),
    ("repairs", "repairs", "spec repairs"),
    ("maps", "maps", "computed maps"),
    ("bounds", "bounds", "record bounds"),
    ("corr", "corr", "spec corrections"),
    ("coverage", "coverage", "coverage precheck"),
    ("infra", "infra", "infrastructure recognizers"),
    ("findpages", "findpages", "index and task routes"),
    ("subsec", "subsec", "page subsections"),
    ("hero", "hero", "hero figure"),
    ("model", "model", "system model"),
    ("edit_account", "edit_account", "edit and repair accounting"),
    ("cont", "cont", "containment figure"),
    ("worth", "worth", "worth-knowing"),
    ("readers", "readers", "reader's edition"),
    ("reltype", "reltype", "relation types"),
    ("readmit", "readmit", "declared-source re-admission"),
    ("reach", "reach", "declared-source reach"),
    ("verify", "verify", "verify text"),
    ("qfile", "qfile", "question file"),
    ("scripted_grade", "scripted_grade", "scripted benchmark grading"),
    ("step_measures", "step_measures", "dossier close measures"),
    ("session_usage", "session_usage", "session usage"),
    ("qkind", "qkind", "question-kind floor"),
    ("figplan", "figplan", "figure plan"),
    ("screening", "vbase_screening", "derived-base screening"),
    ("source_example", "p5_advice", "source-example advice"),
    ("choice", "choice", "choice floor"),
    ("migpar", "migpar", "migration parity"),
    ("impfacts", "impfacts", "import facts"),
    ("walk", "walk", "figure walks"),
    ("tnames", "tnames", "test-name recognizers"),
    ("migbound", "migbound", "migration bounds"),
    ("rough", "rough", "rough-edge markers"),
    ("doccode", "doccode", "docs and code"),
    ("impwit", "impwit", "imports corroboration"),
    ("viewlvl", "viewlvl", "view levels"),
    ("walkadv", "walkadv", "walk advice"),
    ("walkerr", "walkerr", "walk errata"),
    ("codeex", "codeex", "code excerpts"),
    ("vlerr", "vlerr", "view levels errata"),
    ("cxerr", "cxerr", "code excerpts errata"),
    ("idscr", "idscr", "identity screening"),
    ("wcov", "wcov", "walk coverage"),
    ("chlog", "chlog", "changelog timeline"),
    ("cliffs", "cliffs", "cliffs"),
    ("hpole", "hpole", "hero Poles"),
    ("hfig", "hfig", "HTML figure kinds"),
    ("rdep", "rdep", "reading depth"),
    ("sal", "sal", "salience ranking"),
    ("rex", "rex", "running example"),
    ("stf", "stf", "state figures"),
    ("vscreen", "vscreen", "verdict screening"),
    ("cleq", "cleq", "claim-ledger equality"),
    ("tuc", "tuc", "top-unit coverage"),
    ("stferr", "stferr", "state figure errata"),
    ("clip", "clip", "CLI and library packs"),
    ("sizecov", "sizecov", "size and coverage"),
    ("exprem", "exprem", "example premise"),
    ("drc", "drc", "declarative recognizers"),
    ("atlas", "atlas", "atlas pages"),
    ("pagev", "pagev", "page views"),
    ("dharv", "dharv", "decision-record harvest"),
    ("gterm", "gterm", "glossary terms"),
    ("depview", "depview", "deployment view"),
    ("figure_a11y", "figure_a11y", "figure accessibility"),
    ("tord", "tord", "term order"),
    ("leanrun", "leanrun", "URL lean run"),
    ("urlalign", "urlalign", "attended URL supervisor"),
    ("attended_view", "attended_view", "attended operator view"),
    ("pillar_accounting", "pillar_accounting", "pillar accounting"),
    ("architecture_map", "architecture_map", "overview architecture"),
    ("system_map_inventory", "system_map_inventory", "system map candidate inventory"),
    ("test_name_layouts", "test_name_layouts", "test-name layouts"),
    ("charts", "charts", "quantitative figures"),
    ("lean_dossier", "lean_dossier", "Lean dossier"),
    ("tech_critique", "tech_critique", "Tech Standards Critique"),
    ("cost_ledger", "cost_ledger", "ordinary-close cost ledger"),
    ("ask", "ask", "checked dossier ask"),
    ("dossier_report", "report", "dossier review reports"),
    ("dossier_newcomer", "newcomer", "dossier newcomer probe"),
    ("dossier_ndepth", "ndepth", "dossier newcomer depth"),
    ("dossier_pchrome", "pchrome", "dossier page chrome"),
    ("dossier_flamegraph", "flamegraph", "dossier profile flamegraphs"),
    ("dossier_basis", "basis", "dossier computed-count basis"),
    ("dossier_subexp", "subexp", "dossier subsystem exploration"),
    ("dossier_model_label", "model_label", "dossier session-usage model label"),
    ("dossier_hsty", "hsty", "dossier house style"),
    ("dossier_prose", "prose", "dossier prose measures"),
    ("dossier_scorecard", "scorecard", "dossier benchmark scorecard"),
    ("shape_vocabulary", "shpv", "shape vocabulary"),
    ("dossier_panel_cal", "panel_cal", "dossier panel calibration"),
    ("dossier_qkcov", "qkcov", "dossier question-kind coverage"),
    ("dossier_r9_strips", "r9_strips", "dossier R9 Pole strips and rationale cards"),
    ("dossier_drec", "drec", "dossier decision records"),
    ("dossier_unchanged_pkt", "unchanged_pkt", "dossier unchanged-packet stop"),
    ("dossier_rrd", "rrd", "dossier raw-read disclosure delivery"),
    ("dossier_invfail", "invfail", "dossier invariants and failure strings"),
    ("dossier_doccfg", "doccfg", "dossier configuration keys and defaults"),
    ("dossier_cbfid", "cbfid", "dossier changed-block fidelity packets"),
    ("dossier_doccmd", "doccmd", "dossier CLI commands and planted drift"),
    ("dossier_fastmode", "fastmode", "dossier fast mode"),
    ("dossier_scout", "scout", "dossier rationale scout"),
    ("dossier_liveness", "liveness", "dossier review-session liveness"),
    ("covhold", "covhold", "coverage hold"),
    ("term_brief", "term_brief", "terminology brief"),
)
UNLABELLED_AMENDMENTS = ("raw_read", "treeread")
STATEFUL_BINDINGS = ("vbase_screening", "p5_advice")


def _amendment_label_selftest() -> None:
    import check_spec_reconciliation as adoption

    module = sys.modules[__name__]
    readers = sorted(name.removesuffix("_amendment") for name in dir(module)
                     if name.endswith("_amendment") and callable(getattr(module, name)))
    listed = sorted([reader for reader, _binding, _label in AMENDMENT_LABELS] + list(UNLABELLED_AMENDMENTS))
    if readers != listed:
        raise ScenarioCountError(f"amendment label table does not list every reader: "
                                 f"unlisted {sorted(set(readers) - set(listed))}, stale {sorted(set(listed) - set(readers))}")
    for reader, binding, label in AMENDMENT_LABELS:
        original = getattr(adoption, f"{binding}_binding")
        # Two bindings also return their phase state first; every other returns text, records, subjects.
        stub = (("candidate", None, ["probe finding"], []) if binding in STATEFUL_BINDINGS
                else (None, ["probe finding"], []))
        setattr(adoption, f"{binding}_binding", lambda _root, stub=stub: stub)
        try:
            getattr(module, f"{reader}_amendment")(Path("."))
        except ScenarioCountError as error:
            if str(error) != f"{label} adoption findings:\nprobe finding":
                raise ScenarioCountError(f"{reader}_amendment refuses as {str(error).split(chr(10))[0]!r}, "
                                         f"expected {label!r}") from None
        else:
            raise ScenarioCountError(f"{reader}_amendment did not refuse a binding with findings")
        finally:
            setattr(adoption, f"{binding}_binding", original)
    print(f"  [ok] amendment labels: {len(AMENDMENT_LABELS)} readers refuse under their own change's label, "
          f"{len(UNLABELLED_AMENDMENTS)} carry none; {len(readers)} readers in all")


def selftest() -> None:
    print("Running rule-6 mutation fixtures (each must make the check fail closed)...")

    with tempfile.TemporaryDirectory(prefix="polaris-scenario-count-selftest-") as tmp:
        base = Path(tmp)
        _declared_source_selftest(base)
        _url_source_selftest(base)
        _tech_critique_pin_selftest(base)
        _screening_status_selftest(base)
        _amendment_label_selftest()

        # Sanity: the good fixture itself must pass, with the exact literal
        # totals hard-coded above (never imported from the module).
        good = base / "good"
        _write_good_fixture(good)
        result, status_reqs, status_scenarios = _run_check(good)
        if result.total != GOOD_TOTAL_SCENARIOS or len(result.per_requirement) != GOOD_TOTAL_REQUIREMENTS:
            raise ScenarioCountError(
                f"good fixture did not recompute the expected literal total: "
                f"got {len(result.per_requirement)} requirements / {result.total} scenarios, "
                f"expected {GOOD_TOTAL_REQUIREMENTS} / {GOOD_TOTAL_SCENARIOS}"
            )
        if (status_reqs, status_scenarios) != (GOOD_TOTAL_REQUIREMENTS, GOOD_TOTAL_SCENARIOS):
            raise ScenarioCountError("good fixture's own PROJECT-STATUS.md sentence did not parse as authored")
        print("  [ok] good fixture: recomputed total matches the hard-coded literal and PROJECT-STATUS.md")

        # Fixture 1: dropped scenario. Delete one '#### Scenario:' block from
        # the overlay's ADDED Delta requirement (which the composition keeps
        # verbatim); PROJECT-STATUS.md is left stating the old, now-stale
        # total. --check must catch the drift.
        f1 = base / "f1"
        _write_good_fixture(f1)
        overlay_path = f1 / "openspec/changes/fixture-overlay-change/specs/polaris-generation/spec.md"
        dropped = overlay_path.read_text().replace(
            "#### Scenario: D2\n\n- **WHEN** one\n- **THEN** two\n", ""
        )
        if dropped == overlay_path.read_text():
            raise ScenarioCountError("selftest setup error: dropped-scenario replacement made no change")
        overlay_path.write_text(dropped)
        _expect_fail("dropped scenario not reflected in a stale PROJECT-STATUS.md", lambda: _run_check(f1))

        # Fixture 2: MODIFIED double-count. A requirement is (erroneously)
        # listed under both MODIFIED and ADDED in the same overlay. If
        # compose() ever summed instead of raising, Alpha's scenarios would
        # be double-counted. The collision must be a fatal finding.
        f2 = base / "f2"
        _write_good_fixture(f2)
        overlay_path2 = f2 / "openspec/changes/fixture-overlay-change/specs/polaris-generation/spec.md"
        doubled = overlay_path2.read_text() + (
            "\n### Requirement: Alpha\n\nDuplicated erroneously.\n\n"
            "#### Scenario: A-dup\n\n- **WHEN** one\n- **THEN** two\n"
        )
        overlay_path2.write_text(doubled)
        _expect_fail("requirement double-listed under MODIFIED and ADDED", lambda: _run_check(f2))

        # Fixture 3: digit mismatch. Spec files are untouched; PROJECT-STATUS.md
        # states a scenario total inconsistent with the (correct) recount.
        f3 = base / "f3"
        _write_good_fixture(f3)
        status_path3 = f3 / STATUS_PAGE_REL
        status_path3.write_text(
            status_path3.read_text().replace(f"{GOOD_TOTAL_SCENARIOS} scenarios", "999 scenarios")
        )
        _expect_fail("PROJECT-STATUS.md digit inconsistent with the recount", lambda: _run_check(f3))

        # Fixture 4: disagreement between the two methods. Exercised directly
        # against the comparison primitive (bypassing text parsing, which
        # cannot itself be made to disagree on well-formed input without
        # reintroducing a parser bug) -- the fatal path in build_composition
        # must fire whenever the two independently-derived composed results
        # differ at all, in either direction.
        composed_a = {"alpha": ("Alpha", 2)}
        composed_b = {"alpha": ("Alpha", 3)}

        def _disagree():
            _assert_composed_agree(composed_a, composed_b, "method A", "method B")

        _expect_fail("the two counting methods disagree", _disagree)

        # Fixture 5: RENAMED FROM names a requirement absent from the
        # composition (a dangling reference must not be silently ignored).
        f5 = base / "f5"
        _write_good_fixture(f5)
        overlay_path5 = f5 / "openspec/changes/fixture-overlay-change/specs/polaris-generation/spec.md"
        overlay_path5.write_text(
            overlay_path5.read_text().replace(
                "- FROM: `### Requirement: Gamma`", "- FROM: `### Requirement: Nonexistent`"
            )
        )
        _expect_fail("RENAMED FROM names an absent requirement", lambda: _run_check(f5))

        # Fixture 6: discovery finds two overlays (ambiguous composition
        # order) and must refuse rather than guess.
        f6 = base / "f6"
        _write_good_fixture(f6)
        second_overlay = f6 / "openspec/changes/fixture-second-overlay/specs/polaris-generation/spec.md"
        second_overlay.parent.mkdir(parents=True, exist_ok=True)
        second_overlay.write_text(GOOD_OVERLAY_SPEC)
        _expect_fail("two overlays found (no derivable order)", lambda: build_composition(f6))

        # Fixture 7: a third file that only ADDS requirements is an addition,
        # applied after the overlay; the total moves by exactly its scenarios.
        f7 = base / "f7"
        _write_good_fixture(f7)
        third = f7 / "openspec/changes/fixture-third-change/specs/polaris-generation/spec.md"
        third.parent.mkdir(parents=True, exist_ok=True)
        third.write_text(GOOD_THIRD_SPEC)
        (f7 / STATUS_PAGE_REL).write_text(GOOD_STATUS_PAGE.replace(
            f"{GOOD_TOTAL_REQUIREMENTS} requirements and {GOOD_TOTAL_SCENARIOS} scenarios",
            "4 requirements and 5 scenarios"))
        r7, _, _ = _run_check(f7)
        if (len(r7.per_requirement), r7.total) != (4, 5) or r7.files[-1].split("/")[2] != "fixture-third-change":
            raise ScenarioCountError(f"added-only third file did not compose as an addition: {r7.files}, {r7.total}")
        print("  [ok] third ADDED-only file composes as an addition (4 requirements, 5 scenarios)")

        # Fixture 8: the third file collides with a composed requirement name.
        f8 = base / "f8"
        _write_good_fixture(f8)
        collide = f8 / "openspec/changes/fixture-third-change/specs/polaris-generation/spec.md"
        collide.parent.mkdir(parents=True, exist_ok=True)
        collide.write_text(GOOD_THIRD_SPEC.replace("Epsilon", "Delta"))
        (f8 / STATUS_PAGE_REL).write_text(GOOD_STATUS_PAGE)
        _expect_fail("added-only third file collides with a composed requirement", lambda: _run_check(f8))

        # Fixture 9: with two ADDED-only files and an overlay whose MODIFIED
        # target both carry, the base is ambiguous and the script refuses.
        f9 = base / "f9"
        _write_good_fixture(f9)
        twin = f9 / "openspec/changes/fixture-twin-base/specs/polaris-generation/spec.md"
        twin.parent.mkdir(parents=True, exist_ok=True)
        twin.write_text(GOOD_BASE_SPEC)
        _expect_fail("two ADDED-only files both hold the overlay's predecessor", lambda: build_composition(f9))

        # Fixture 10: two ADDED-only files and an overlay that references
        # nothing in either: no base is derivable.
        f10 = base / "f10"
        _write_good_fixture(f10)
        third10 = f10 / "openspec/changes/fixture-third-change/specs/polaris-generation/spec.md"
        third10.parent.mkdir(parents=True, exist_ok=True)
        third10.write_text(GOOD_THIRD_SPEC)
        ov10 = f10 / "openspec/changes/fixture-overlay-change/specs/polaris-generation/spec.md"
        ov10.write_text(ov10.read_text().replace("### Requirement: Alpha", "### Requirement: Unrelated"))
        _expect_fail("overlay references no ADDED-only file's requirement", lambda: build_composition(f10))

    print("selftest PASS: expected refusals and positive controls held.")


# --------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="compare the recomputed total to PROJECT-STATUS.md's digit (or --expect)")
    parser.add_argument("--expect", type=int, default=None, metavar="N", help="compare against N instead of PROJECT-STATUS.md's stated scenario total")
    parser.add_argument("--with-proposed", metavar="DIR", default=None, help="apply DIR/proposed/*.patch in a scratch copy before counting")
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args()

    try:
        if args.selftest:
            selftest()
            return 0

        if args.with_proposed:
            package_dir = Path(args.with_proposed)
            if not package_dir.is_absolute():
                package_dir = (ROOT / package_dir).resolve()
            with with_proposed_scratch(ROOT, package_dir) as scratch:
                result = build_composition(scratch, screening_authority=ROOT)
                status_reqs, status_scenarios = read_status_assertion(
                    scratch, screening_state=result.screening_state, source_example_state=result.source_example_state)
                label = f"scratch copy with {package_dir.relative_to(ROOT) if package_dir.is_relative_to(ROOT) else package_dir}'s proposed patches applied"
                print(render_report(result, label))
                print()
                print(f"(scratch) PROJECT-STATUS.md asserts: {status_reqs} requirements, {status_scenarios} scenarios")
        else:
            result = build_composition(ROOT)
            status_reqs, status_scenarios = read_status_assertion(
                ROOT, screening_state=result.screening_state, source_example_state=result.source_example_state)
            print(render_report(result, "tracked tree (HEAD)"))
            print()
            print(f"PROJECT-STATUS.md asserts: {status_reqs} requirements, {status_scenarios} scenarios")

        if args.check:
            _check_totals(result, status_reqs, status_scenarios, expect=args.expect)
            expected = args.expect if args.expect is not None else status_scenarios
            print(f"CHECK PASS: recomputed total {result.total} matches expected {expected}.")
    except ScenarioCountError as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
