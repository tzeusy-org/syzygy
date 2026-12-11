#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# ///
"""Generate and verify the current-state act table and stamp in PROJECT-STATUS.md.

PROJECT-STATUS.md is a current-state pointer page, never sole authority: every
in-force row is derived from ``scripts/syzygy_gov/act_ledger.json`` and the
owning governance records under ``.syzygy/governance/``, and where this page
and an owning record disagree, the owning record wins.

Two bounded blocks in PROJECT-STATUS.md are generated and verified byte-for-byte:
  1. ``<!-- GENERATED:STATUS-STAMP:BEGIN -->`` .. ``<!-- GENERATED:STATUS-STAMP:END -->``
     Cycle-free content-addressed stamp: owner-acts as-of date (max ISO date
     across in-force owner entries), SHA-256 prefix of ``act_ledger.json``,
     SHA-256 prefix over all governed source input bytes, deterministic Git
     blob-OID manifest digest over those inputs, and derived entry counts.
     Because it embeds no Git commit SHA, editing a governed input and
     regenerating PROJECT-STATUS.md works in a single atomic commit and
     survives rebases, squashes, and shallow clones.
  2. ``<!-- GENERATED:ACTS-IN-FORCE:BEGIN -->`` .. ``<!-- GENERATED:ACTS-IN-FORCE:END -->``
     The current in-force set only:
       - standing foundational governance records (doctrine + amendments,
         craft-and-care, surface decisions, license, pre-launch sittings);
       - in-force performed owner acts reduced mechanically from
         ``scripts/syzygy_gov/act_ledger.json`` + D10 installed targets
         (superseded chain predecessors and archived Polaris v1 acts are
         omitted and remain reachable in ``ACCEPTANCE-ACT-RECORD.md`` and
         ``act_ledger.json``);
       - standing non-ledger owner directions and rulings still in force.

In addition, ``--check`` enforces the <150-line current-state page ceiling
(``MAX_LINES = 149``), verifies every linked owning record exists on disk, and
rejects unqualified backticked ``status`` tokens inside generated output.

Usage:
    python3 scripts/build_project_status.py                       # update PROJECT-STATUS.md
    python3 scripts/build_project_status.py --check               # fail on drift, write nothing
    python3 scripts/build_project_status.py --selftest            # run Rule-6 mutation fixtures
    python3 scripts/build_project_status.py --dump-in-force-json  # print derived set as JSON
"""

from __future__ import annotations

import argparse
import collections
from dataclasses import asdict, dataclass
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPTS_DIR = str(pathlib.Path(__file__).resolve().parent)
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from syzygy_gov.digest import git_blob_oid, sha256_file, sha256_text  # noqa: E402
from syzygy_gov.manifest import (  # noqa: E402
    ADOPTION_LEDGER_TITLE,
    ADOPTION_TABLE_DIVIDER,
    ADOPTION_TABLE_HEADER,
    D10_MANIFEST,
    D10_PROPOSED,
    adoption_table_rows,
    d10_targets,
    parse_d10_manifest,
)
from syzygy_gov.selftest import ExpectRunner, init_temp_git_repo  # noqa: E402

STATUS_REL = "PROJECT-STATUS.md"
MAX_LINES = 149  # Strictly under 150 lines (syzygy-bpyt.9.3 AC #2).
TITLE_MAX = 112  # Guard against body prose leaking into extracted titles.

STAMP_BEGIN = "<!-- GENERATED:STATUS-STAMP:BEGIN -->"
STAMP_END = "<!-- GENERATED:STATUS-STAMP:END -->"
TABLE_BEGIN = "<!-- GENERATED:ACTS-IN-FORCE:BEGIN -->"
TABLE_END = "<!-- GENERATED:ACTS-IN-FORCE:END -->"

ACT_LEDGER_REL = "scripts/syzygy_gov/act_ledger.json"
LEDGER_SCHEMA = "syzygy-frozen-act-ledger/1"

DECISIONS_REL = ".syzygy/governance/decisions"
DOCTRINE_LOG_REL = f"{DECISIONS_REL}/DOCTRINE-AMENDMENT-LOG.md"
INSTALL_RECORD_REL = ".syzygy/governance/policies/craft-and-care/INSTALL-RECORD.md"
SDR_REL = f"{DECISIONS_REL}/SURFACE-DECISION-RECORD.md"
LICENSE_REL = f"{DECISIONS_REL}/LICENSE-CHOICE-DECISION.md"
DECISION_HISTORY_REL = f"{DECISIONS_REL}/DECISION-HISTORY.md"
ADOPTIONS_REL = f"{DECISIONS_REL}/AGENT-ADOPTIONS.md"
ACCEPTANCE_RECORD_REL = f"{DECISIONS_REL}/ACCEPTANCE-ACT-RECORD.md"

#: Archived Polaris v1 & D10 Category-I retired ledger ID prefixes
#: (archived 2026-12-07 under AGENT-ADOPTIONS.md row A-442; retired in
#: governance-simplification-d10/RETIREMENTS.md section C).
POLARIS_V1_ARCHIVED_PREFIXES: tuple[str, ...] = (
    "polaris-generator-",
    "polaris-understanding-",
    "polaris-dossier-",
    "polaris-non-governed-narrative-",
    "polaris-tree-form-",
    "dossier-",
    "public-repo-admission-redis-",
    "public-git-source-acquisition-",
    "launch-consent-write-consent-",
)

#: Ledger entries that are historical diagnostic records, deferred-wave
#: interpretations, or sitting summaries whose sole accepted act has its own
#: dedicated ledger entry.
NON_IN_FORCE_LEDGER_IDS: frozenset[str] = frozenset({
    "launch-gate-administration-2026-08-18-capability-1",
    "bounded-mission-doctrine-interpretation-act",
    "owner-adoption-2026-09-28-tree-style-restyles",
})

#: Standing non-ledger owner directions and rulings that stay in force as
#: decided (each entry is a tuple of (id, kind, record_paths); date and title
#: are parsed directly from the primary owning record on disk).
STANDING_DIRECTION_SPECS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    (
        "capability-1-specification-authoring-decision",
        "owner decision",
        (f"{DECISIONS_REL}/CAPABILITY-1-SPECIFICATION-AUTHORING-DECISION.md",),
    ),
    (
        "three-surface-poc-mode-and-improvement-cycles",
        "owner direction",
        (
            f"{DECISIONS_REL}/THREE-SURFACE-POC-MODE-DIRECTION.md",
            f"{DECISIONS_REL}/THREE-SURFACE-POC-IMPROVEMENT-CYCLES-DIRECTION.md",
        ),
    ),
    (
        "polaris-response-ceiling-reading-direction",
        "owner direction",
        (f"{DECISIONS_REL}/POLARIS-RESPONSE-CEILING-READING-DIRECTION.md",),
    ),
    (
        "cap1-consent-implementation-direction",
        "owner direction",
        (f"{DECISIONS_REL}/OWNER-DIRECTION-CAP1-CONSENT-IMPLEMENTATION-2026-10-15.md",),
    ),
    (
        "signed-amendments-implementation-batch-1",
        "owner direction",
        (f"{DECISIONS_REL}/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md",),
    ),
    (
        "signed-amendments-implementation-batch-2",
        "owner direction",
        (f"{DECISIONS_REL}/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md",),
    ),
    (
        "pwb-m2-slice-5-implementation-continuation",
        "owner direction",
        (f"{DECISIONS_REL}/PWB-M2-SLICE-5-IMPLEMENTATION-CONTINUATION-DIRECTION.md",),
    ),
    (
        "poc-p108-implementation-direction",
        "owner direction",
        (f"{DECISIONS_REL}/OWNER-DIRECTION-P108-IMPLEMENTATION-2026-10-21.md",),
    ),
    (
        "retained-evaluation-claim-states-ruling",
        "owner ruling",
        (f"{DECISIONS_REL}/POLARIS-RETAINED-EVALUATIONS-CLAIM-STATES-RULING-2026-10-21.md",),
    ),
    (
        "pwb-dismissal-records-retention-ruling",
        "owner ruling",
        (f"{DECISIONS_REL}/PWB-DISMISSAL-RECORDS-AND-RETENTION-RULING-2026-10-21.md",),
    ),
    (
        "p115-implementation-consumer-migration-direction",
        "owner direction",
        (f"{DECISIONS_REL}/OWNER-DIRECTION-P115-IMPLEMENTATION-AND-CONSUMER-MIGRATION-2026-10-28.md",),
    ),
    (
        "shared-mutation-runner-direction",
        "owner direction",
        (f"{DECISIONS_REL}/OWNER-DIRECTION-SHARED-MUTATION-RUNNER-2026-10-29.md",),
    ),
    (
        "polaris-rewrite-direction",
        "owner direction",
        (f"{DECISIONS_REL}/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md",),
    ),
)

#: Pre-launch resolved sitting headings verified inside DECISION-HISTORY.md.
PRE_LAUNCH_SITTING_MARKERS: tuple[tuple[str, str], ...] = (
    ("2026-08-16", "## Resolved on 2026-08-16"),
    ("2026-08-18", "## Resolved on 2026-08-19 (the 2026-08-18 questionnaire rulings"),
    ("2026-08-19", "## Resolved on 2026-08-19, second sitting"),
)

A442_ID_RE = re.compile(r"^\|\s*A-442\s*\|")
DOCTRINE_ROW_RE = re.compile(r"^\|\s*(D\d+)\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|", re.M)
SDR_DEF_RE = re.compile(r"^- \*\*SDR-(\d+)\*\*", re.M)
DATE_FIELD_RE = re.compile(
    r"^(?:\*\*)?(?:Date|Act instant|Performed|Recorded|Ruled|Issued)(?:\*\*)?[^:\n]*:\s*\*?\*?(\d{4}-\d{2}-\d{2})",
    re.M,
)
ISO_DATE_RE = re.compile(r"\b(20\d\d-\d\d-\d\d)\b")
CRAFT_AMEND_RE = re.compile(r"^\*\*Amendment\s*[—–-]\s*(\d{4}-\d{2}-\d{2}):\s*([^*.\n]+)", re.M)
MD_LINK_RE = re.compile(r"\[[^\]]+\]\(([^)#]+)(?:#[^)]*)?\)")
BARE_STATUS_RE = re.compile(r"`status(?:\s*:)?`")
POLICY_VER_RE = re.compile(r"-scope-v(\d+)-")

TITLE_PREFIX_RE = re.compile(
    r"^(?:Owner\s+(?:act|decision|direction|launch\s+decision|ruling)\s*[—–:-]\s*"
    r"|OWNER\s+(?:ACT|AUTHORIZATION|DIRECTION)\s*[—–:-]\s*)",
    re.I,
)

_ALLCAPS_TOKENS: tuple[tuple[str, str], ...] = (
    ("pwb", "PWB"),
    ("poc", "POC"),
    ("cap1", "CAP1"),
    ("m2", "M2"),
    ("butlers", "Butlers"),
    ("polaris", "Polaris"),
)


@dataclass(frozen=True)
class StatusRow:
    id: str
    section: str  # "foundational" | "performed-act" | "standing-direction"
    title: str
    date: str
    kind: str
    scope: str
    records: tuple[str, ...]
    owned_paths: int = 0
    supersedes_count: int = 0


@dataclass(frozen=True)
class StatusStamp:
    owner_acts_as_of: str
    ledger_sha256: str
    inputs_sha256: str
    git_blobs_sha256: str
    total_rows: int
    performed_act_rows: int
    standing_rows: int


def _clean_title(raw: str, *, context: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw).strip()
    cleaned = TITLE_PREFIX_RE.sub("", cleaned).strip()
    if cleaned.isupper():
        cleaned = cleaned.capitalize()
        for low, proper in _ALLCAPS_TOKENS:
            cleaned = re.sub(rf"\b{re.escape(low)}\b", proper, cleaned)
    elif cleaned and cleaned[0].islower():
        cleaned = cleaned[0].upper() + cleaned[1:]
    if not cleaned:
        raise ValueError(f"empty extracted title for {context}")
    if len(cleaned) > TITLE_MAX:
        raise ValueError(
            f"extracted title exceeds TITLE_MAX ({len(cleaned)} > {TITLE_MAX}) for {context}: {cleaned!r}"
        )
    return cleaned


def _extract_heading(text: str, *, context: str) -> str:
    in_comment = False
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if in_comment:
            if "-->" in s:
                in_comment = False
            continue
        if s.startswith("<!--"):
            if "-->" not in s:
                in_comment = True
            continue
        if s.startswith("# "):
            return _clean_title(s[2:], context=context)
        return _clean_title(s, context=context)
    raise ValueError(f"cannot extract heading from {context}")


def _extract_date(text: str, *, fallback_text: str = "", context: str) -> str:
    m = DATE_FIELD_RE.search(text)
    if m:
        return m.group(1)
    m2 = ISO_DATE_RE.search(text[:800])
    if m2:
        return m2.group(1)
    if fallback_text:
        m3 = ISO_DATE_RE.search(fallback_text)
        if m3:
            return m3.group(1)
    raise ValueError(f"cannot extract ISO date for {context}")


def _summarize_owned_surface(
    eid: str,
    paths: list[str],
    dispositions: set[str],
    preds: int,
    *,
    d10_counts: tuple[int, int] | None = None,
    d10_has_post_amendments: bool = False,
) -> str:
    if not paths:
        return "prose authorization"

    if eid == "governance-simplification-d10-act":
        parts = ["D10"]
        if any("/RFC-0003/" in p for p in paths) and any("/RFC-0005/" in p for p in paths):
            parts.append("RFC-0003/0005")
        if any("SPECIFICATION-ACCEPTANCE-POLICY" in p for p in paths):
            parts.append("CC-SPEC/CC-IMPACT")
        label = " + ".join(parts)
        if d10_counts is not None:
            pkg_docs, inst_targets = d10_counts
            detail = f"{label}; {len(paths)} distinct paths ({pkg_docs} package docs + {inst_targets} installed targets)"
        else:
            detail = f"{label}; {len(paths)} distinct paths"
        if preds:
            detail += f", supersedes {preds} prior act{'s' if preds != 1 else ''}"
        if d10_has_post_amendments:
            detail += (
                f" (later post-D10 adoptions/amendments in "
                f"[`AGENT-ADOPTIONS.md`]({ADOPTIONS_REL}) and "
                f"[`DOCTRINE-AMENDMENT-LOG.md`]({DOCTRINE_LOG_REL}))"
            )
        return detail

    if any("/RFC-0007/rendering-and-surface.md" in p for p in paths) and len(paths) == 2:
        surface = "Wave B (RFC-0007/rendering-and-surface.md)"
    elif any("/contracts/rfcs/RFC-" in p for p in paths):
        rfcs = sorted({m.group(1) for p in paths if (m := re.search(r"/(RFC-\d{4})\b", p))})
        span = f"{rfcs[0]}–{rfcs[-1]}" if len(rfcs) > 1 else (rfcs[0] if rfcs else "RFCs")
        surface = f"Waves A+B ({span})"
    elif any("general-trusted-bootstrap-authorization/" in p for p in paths):
        surface = "trusted-bootstrap provenance package"
    elif any("openspec/changes/project-registration-and-honest-shape-visibility/" in p for p in paths):
        surface = "Capability 1 spec"
    elif any("openspec/changes/cap1-trusted-bootstrap-consent/" in p for p in paths):
        surface = "CAP1 P-109 consent overlay"
    elif any("openspec/changes/polaris-project-wide-butlers-model/" in p for p in paths):
        surface = "PWB spec (chain head)"
    elif any("openspec/changes/three-surface-poc-experience/" in p for p in paths):
        surface = "Three-Surface POC spec (chain head)"
    elif any("BUTLERS-PROJECT-SHAPE-OBSERVATION-CONSENT" in p for p in paths):
        surface = "Butlers project-shape observation consent"
    elif any("POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY" in p for p in paths):
        vm = POLICY_VER_RE.search(eid)
        surface = f"PWB secret-classification policy (scope v{vm.group(1)})" if vm else "PWB secret-classification policy"
    elif any("POLARIS-BUTLERS-PROJECT-SHAPE-OBSERVER" in p for p in paths):
        surface = "PWB observer registry entry"
    elif any("launch-gate-v2.5" in p for p in paths):
        surface = "Capability 1 launch-gate v2.5 / schema 2.1"
    else:
        surface = eid

    detail = f"{surface}; {len(paths)} path{'s' if len(paths) != 1 else ''}"
    if preds:
        detail += f", supersedes {preds} prior act{'s' if preds != 1 else ''}"
    if "d10-adopted" in dispositions:
        detail += f" (later post-D10 adoptions in [`AGENT-ADOPTIONS.md`]({ADOPTIONS_REL}))"
    return detail


def _has_a442(root: pathlib.Path) -> bool:
    adoptions = root / ADOPTIONS_REL
    if not adoptions.is_file():
        return False
    return any(A442_ID_RE.match(row) for row in adoption_table_rows(root))


def _load_d10_installed_targets(root: pathlib.Path) -> dict[str, str]:
    """Return ``target_path -> proposed_sha256`` for every D10 installed target."""
    manifest_path = root / D10_MANIFEST
    if not manifest_path.is_file():
        raise ValueError(f"D10 manifest absent: {D10_MANIFEST}")
    pkg, _base = parse_d10_manifest(manifest_path.read_text(encoding="utf-8"))
    targets: dict[str, str] = {}
    for rel, sha in pkg.items():
        if rel.startswith(D10_PROPOSED):
            for target in d10_targets(rel):
                targets[target] = sha
    return targets


def derive_ledger_acts(root: pathlib.Path) -> tuple[list[StatusRow], set[str]]:
    """Derive in-force performed owner acts by graph reduction over act_ledger.json."""
    ledger_path = root / ACT_LEDGER_REL
    if not ledger_path.is_file():
        raise ValueError(f"act ledger absent: {ACT_LEDGER_REL}")
    data = json.loads(ledger_path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or data.get("schema") != LEDGER_SCHEMA:
        raise ValueError(f"act ledger schema mismatch in {ACT_LEDGER_REL}")
    entries = data.get("entries")
    if not isinstance(entries, list) or not entries:
        raise ValueError(f"act ledger has no entries: {ACT_LEDGER_REL}")

    d10_installed = _load_d10_installed_targets(root)
    a442_present = _has_a442(root)

    ordered = sorted(entries, key=lambda e: int(e["order"]))
    latest_owner: dict[str, str] = {}
    path_all_owners: dict[str, list[str]] = collections.defaultdict(list)
    d10_pkg_doc_count = 0
    for entry in ordered:
        eid = str(entry["id"])
        for subj in entry.get("subjects") or ():
            spath = str(subj["path"])
            # For D10, register non-proposed package docs plus distinct installed
            # targets rather than double-counting staging `.proposed` copies.
            if eid == "governance-simplification-d10-act" and spath.startswith(D10_PROPOSED):
                continue
            path_all_owners[spath].append(eid)
            if subj.get("disposition") in ("current", "d10-adopted"):
                latest_owner[spath] = eid
                if eid == "governance-simplification-d10-act":
                    d10_pkg_doc_count += 1
        if eid == "governance-simplification-d10-act":
            for target in sorted(d10_installed):
                path_all_owners[target].append(eid)
                latest_owner[target] = eid

    owned_by_entry: dict[str, list[str]] = collections.defaultdict(list)
    for spath, eid in sorted(latest_owner.items()):
        owned_by_entry[eid].append(spath)

    d10_post_amended = any(
        (root / t).is_file() and sha256_file(root / t) != exp_sha
        for t, exp_sha in d10_installed.items()
    )

    source_paths: set[str] = {ACT_LEDGER_REL, D10_MANIFEST}
    rows: list[StatusRow] = []

    for entry in ordered:
        eid = str(entry["id"])
        subjects = entry.get("subjects") or ()
        is_polaris_v1 = (
            any(s.get("disposition") == "archived-polaris-v1" for s in subjects)
            or eid.startswith(POLARIS_V1_ARCHIVED_PREFIXES)
        )
        if is_polaris_v1:
            if not a442_present:
                raise ValueError(
                    f"archived Polaris v1 ledger entry {eid!r} encountered but A-442 is absent from {ADOPTIONS_REL}"
                )
            continue
        if eid in NON_IN_FORCE_LEDGER_IDS:
            continue

        owned = owned_by_entry.get(eid, [])
        if subjects and not owned:
            # All subjects superseded by later acts in the ledger.
            continue

        rec = entry.get("record")
        if not isinstance(rec, dict) or not rec.get("path"):
            raise ValueError(f"in-force ledger entry {eid!r} lacks an owning record path")
        rec_rel = str(rec["path"])
        rec_file = root / rec_rel
        if not rec_file.is_file():
            raise ValueError(f"owning record absent for {eid!r}: {rec_rel}")
        source_paths.add(rec_rel)
        rec_text = rec_file.read_text(encoding="utf-8")

        agg = entry.get("aggregate_block")
        agg_heading = str(agg.get("heading", "")) if isinstance(agg, dict) else ""
        date = _extract_date(rec_text, fallback_text=agg_heading, context=eid)

        if eid == "act-b-wave-b-accepted-2026-08-17":
            title = "Wave B accepted (Waves A+B founding act)"
        else:
            title = _extract_heading(rec_text, context=eid)

        preds = {o for p in owned for o in path_all_owners[p] if o != eid}
        owned_set = set(owned)
        disps = {str(s["disposition"]) for s in subjects if str(s["path"]) in owned_set}
        scope = _summarize_owned_surface(
            eid,
            owned,
            disps,
            len(preds),
            d10_counts=(d10_pkg_doc_count, len(d10_installed))
            if eid == "governance-simplification-d10-act"
            else None,
            d10_has_post_amendments=d10_post_amended
            if eid == "governance-simplification-d10-act"
            else False,
        )

        kind = "performed act"
        if eid.endswith("-signoff-v1-0"):
            kind = "versioned sign-off"
        elif eid == "launch-gate-v2-5-authority-decision":
            kind = "owner approval"

        rows.append(
            StatusRow(
                id=eid,
                section="performed-act",
                title=title,
                date=date,
                kind=kind,
                scope=scope,
                records=(rec_rel,),
                owned_paths=len(owned),
                supersedes_count=len(preds),
            )
        )

    rows.sort(key=lambda r: (r.date, r.id))
    return rows, source_paths


def derive_standing_records(root: pathlib.Path) -> tuple[list[StatusRow], set[str]]:
    """Derive foundational governance records and standing non-ledger directions/rulings."""
    source_paths: set[str] = set()
    foundational: list[StatusRow] = []

    # 1. Doctrine + amendments from DOCTRINE-AMENDMENT-LOG.md.
    doc_log = root / DOCTRINE_LOG_REL
    if not doc_log.is_file():
        raise ValueError(f"doctrine amendment log absent: {DOCTRINE_LOG_REL}")
    source_paths.add(DOCTRINE_LOG_REL)
    doc_matches = DOCTRINE_ROW_RE.findall(doc_log.read_text(encoding="utf-8"))
    if not doc_matches:
        raise ValueError(f"zero doctrine amendment rows parsed from {DOCTRINE_LOG_REL}")
    doc_ids = sorted({d for d, _dt in doc_matches}, key=lambda x: int(x[1:]))
    doc_latest = max(dt for _d, dt in doc_matches)
    foundational.append(
        StatusRow(
            id="doctrine-adoption-and-amendments",
            section="foundational",
            title="Doctrine adoption and amendments",
            date=doc_latest,
            kind="doctrine",
            scope=f"Adopted 2026-07-30 (`doctrine-adopted-2026-07-30`); {len(doc_ids)} amendments ({', '.join(doc_ids)})",
            records=(DOCTRINE_LOG_REL,),
        )
    )

    # 2. Craft-and-care approval from INSTALL-RECORD.md.
    install = root / INSTALL_RECORD_REL
    if not install.is_file():
        raise ValueError(f"craft install record absent: {INSTALL_RECORD_REL}")
    source_paths.add(INSTALL_RECORD_REL)
    install_text = install.read_text(encoding="utf-8")
    if "**D2**" not in install_text:
        raise ValueError(f"owner approval D2 marker absent from {INSTALL_RECORD_REL}")
    amends = CRAFT_AMEND_RE.findall(install_text)
    craft_date = max((dt for dt, _desc in amends), default=_extract_date(install_text, context=INSTALL_RECORD_REL))
    craft_note = f"Owner-approved (D2); {len(amends)} amendment(s), latest {craft_date}" if amends else "Owner-approved (D2)"
    foundational.append(
        StatusRow(
            id="craft-and-care-approval",
            section="foundational",
            title="Craft-and-care policies",
            date=craft_date,
            kind="owner approval",
            scope=craft_note,
            records=(INSTALL_RECORD_REL,),
        )
    )

    # 3. Surface decisions from SURFACE-DECISION-RECORD.md.
    sdr_path = root / SDR_REL
    if not sdr_path.is_file():
        raise ValueError(f"surface decision record absent: {SDR_REL}")
    source_paths.add(SDR_REL)
    sdr_text = sdr_path.read_text(encoding="utf-8")
    sdr_nums = sorted({int(n) for n in SDR_DEF_RE.findall(sdr_text)})
    if not sdr_nums:
        raise ValueError(f"zero SDR definitions parsed from {SDR_REL}")
    sdr_date = _extract_date(sdr_text, context=SDR_REL)
    foundational.append(
        StatusRow(
            id="surface-decision-record",
            section="foundational",
            title="Surface decisions",
            date=sdr_date,
            kind="owner ruling",
            scope=f"{len(sdr_nums)} recorded decisions (SDR-{sdr_nums[0]}…SDR-{sdr_nums[-1]})",
            records=(SDR_REL,),
        )
    )

    # 4. License choice from LICENSE-CHOICE-DECISION.md.
    lic_path = root / LICENSE_REL
    if not lic_path.is_file():
        raise ValueError(f"license decision absent: {LICENSE_REL}")
    source_paths.add(LICENSE_REL)
    lic_text = lic_path.read_text(encoding="utf-8")
    if "MIT" not in lic_text:
        raise ValueError(f"MIT license choice absent from {LICENSE_REL}")
    lic_date = _extract_date(lic_text, context=LICENSE_REL)
    foundational.append(
        StatusRow(
            id="license-choice-mit",
            section="foundational",
            title="License choice (MIT)",
            date=lic_date,
            kind="owner ruling",
            scope="MIT license (P-14); contributor posture unrecorded",
            records=(LICENSE_REL,),
        )
    )

    # 5. Pre-launch sitting rulings verified inside DECISION-HISTORY.md.
    hist_path = root / DECISION_HISTORY_REL
    if not hist_path.is_file():
        raise ValueError(f"decision history absent: {DECISION_HISTORY_REL}")
    source_paths.add(DECISION_HISTORY_REL)
    hist_text = hist_path.read_text(encoding="utf-8")
    missing_sittings = [label for label, marker in PRE_LAUNCH_SITTING_MARKERS if marker not in hist_text]
    if missing_sittings:
        raise ValueError(
            f"pre-launch sitting heading(s) missing from {DECISION_HISTORY_REL}: {', '.join(missing_sittings)}"
        )
    sitting_dates = [label for label, _marker in PRE_LAUNCH_SITTING_MARKERS]
    foundational.append(
        StatusRow(
            id="pre-launch-owner-rulings-2026-08",
            section="foundational",
            title="Pre-launch owner rulings (Aug 2026)",
            date=max(sitting_dates),
            kind="owner ruling",
            scope=f"{len(sitting_dates)} resolved sittings ({', '.join(sitting_dates)}; P-14/16/24/31/33/35–40/44–48)",
            records=(DECISION_HISTORY_REL,),
        )
    )

    # 6. Standing non-ledger owner directions and rulings.
    directions: list[StatusRow] = []
    for spec_id, kind, rec_paths in STANDING_DIRECTION_SPECS:
        dates: list[str] = []
        primary_title = ""
        for idx, rel in enumerate(rec_paths):
            fpath = root / rel
            if not fpath.is_file():
                raise ValueError(f"standing record absent for {spec_id!r}: {rel}")
            source_paths.add(rel)
            txt = fpath.read_text(encoding="utf-8")
            dates.append(_extract_date(txt, context=rel))
            if idx == 0:
                primary_title = _extract_heading(txt, context=rel)
        if spec_id == "three-surface-poc-mode-and-improvement-cycles":
            title = "Three-Surface POC mode and improvement cycles"
            scope = f"Bounded non-release POC experiment; improvement cycles ({', '.join(dates)})"
        else:
            title = primary_title
            scope = f"In force as decided ({len(rec_paths)} owning record)"
        directions.append(
            StatusRow(
                id=spec_id,
                section="standing-direction",
                title=title,
                date=max(dates),
                kind=kind,
                scope=scope,
                records=rec_paths,
            )
        )

    directions.sort(key=lambda r: (r.date, r.id))
    return foundational + directions, source_paths


def derive_in_force_set(root: pathlib.Path = ROOT) -> tuple[list[StatusRow], set[str]]:
    """Derive the complete ordered in-force set and its source file paths."""
    standing, standing_sources = derive_standing_records(root)
    acts, act_sources = derive_ledger_acts(root)
    foundational = [r for r in standing if r.section == "foundational"]
    directions = [r for r in standing if r.section == "standing-direction"]
    return foundational + acts + directions, standing_sources | act_sources


def compute_stamp(
    root: pathlib.Path,
    rows: list[StatusRow],
    source_paths: set[str],
) -> StatusStamp:
    """Compute a cycle-free content-addressed stamp over the governed inputs."""
    if not rows:
        raise ValueError("cannot compute stamp for empty in-force set")
    if not source_paths:
        raise ValueError("cannot compute stamp with zero source paths")

    ledger_path = root / ACT_LEDGER_REL
    if not ledger_path.is_file():
        raise ValueError(f"act ledger absent: {ACT_LEDGER_REL}")
    ledger_sha = sha256_file(ledger_path)[:12]

    sorted_sources = sorted(source_paths)
    sha_lines: list[str] = []
    blob_lines: list[str] = []
    for rel in sorted_sources:
        fpath = root / rel
        if not fpath.is_file():
            raise ValueError(f"stamp source absent: {rel}")
        raw = fpath.read_bytes()
        sha_lines.append(f"{sha256_file(fpath)}  {rel}")
        blob_lines.append(f"{git_blob_oid(raw).decode('ascii')}  {rel}")
    inputs_sha = sha256_text("\n".join(sha_lines) + "\n")[:12]
    blobs_sha = sha256_text("\n".join(blob_lines) + "\n")[:12]

    performed_count = sum(1 for r in rows if r.section == "performed-act")
    standing_count = len(rows) - performed_count
    return StatusStamp(
        owner_acts_as_of=max(r.date for r in rows),
        ledger_sha256=ledger_sha,
        inputs_sha256=inputs_sha,
        git_blobs_sha256=blobs_sha,
        total_rows=len(rows),
        performed_act_rows=performed_count,
        standing_rows=standing_count,
    )


def render_stamp_block(stamp: StatusStamp) -> str:
    body = (
        f"> **Owner acts as-of: `{stamp.owner_acts_as_of}` · "
        f"ledger `sha256:{stamp.ledger_sha256}` · "
        f"inputs `sha256:{stamp.inputs_sha256}` · "
        f"git-blobs `sha256:{stamp.git_blobs_sha256}` · "
        f"{stamp.total_rows} in-force entries** "
        f"({stamp.performed_act_rows} performed owner acts from `{ACT_LEDGER_REL}` + "
        f"{stamp.standing_rows} foundational/standing owner records; generated by "
        f"`scripts/build_project_status.py`, verified by `--check`). "
        f"Current state only: each row cites its owning record, and where they disagree "
        f"the owning record wins. Post-D10 agent adoptions live in "
        f"[`AGENT-ADOPTIONS.md`]({ADOPTIONS_REL}); superseded acts and full history remain in "
        f"[`ACCEPTANCE-ACT-RECORD.md`]({ACCEPTANCE_RECORD_REL}) and "
        f"[`DECISION-HISTORY.md`]({DECISION_HISTORY_REL})."
    )
    return f"{STAMP_BEGIN}\n{body}\n{STAMP_END}"


def _format_record_links(records: tuple[str, ...]) -> str:
    return " · ".join(f"[`{pathlib.Path(rel).name}`]({rel})" for rel in records)


def _escape_cell(value: str) -> str:
    return value.replace("|", "\\|").replace("\n", " ")


def render_acts_table(rows: list[StatusRow]) -> str:
    lines = [
        TABLE_BEGIN,
        "| Act / ruling | Date | Kind | Current binding | Owning record |",
        "|---|---|---|---|---|",
    ]
    for row in rows:
        lines.append(
            f"| {_escape_cell(row.title)} | `{row.date}` | {_escape_cell(row.kind)} | "
            f"{_escape_cell(row.scope)} | {_format_record_links(row.records)} |"
        )
    lines.append(TABLE_END)
    return "\n".join(lines)


def _locate_block(text: str, begin: str, end: str) -> tuple[int, int]:
    b_count = text.count(begin)
    e_count = text.count(end)
    if b_count != 1 or e_count != 1:
        raise ValueError(
            f"expected exactly 1 pair of {begin!r} / {end!r}, found ({b_count}, {e_count})"
        )
    start = text.index(begin)
    stop = text.index(end)
    if stop < start:
        raise ValueError(f"inverted markers: {end!r} appears before {begin!r}")
    return start, stop + len(end)


def replace_marked_block(text: str, begin: str, end: str, replacement: str) -> str:
    start, finish = _locate_block(text, begin, end)
    return text[:start] + replacement + text[finish:]


def render_updated_status(root: pathlib.Path = ROOT) -> tuple[str, StatusStamp, list[StatusRow]]:
    status_path = root / STATUS_REL
    if not status_path.is_file():
        raise ValueError(f"{STATUS_REL} is absent")
    existing = status_path.read_text(encoding="utf-8")
    rows, sources = derive_in_force_set(root)
    stamp = compute_stamp(root, rows, sources)
    updated = replace_marked_block(existing, STAMP_BEGIN, STAMP_END, render_stamp_block(stamp))
    updated = replace_marked_block(updated, TABLE_BEGIN, TABLE_END, render_acts_table(rows))
    return updated, stamp, rows


def verify_project_status(
    root: pathlib.Path = ROOT,
    *,
    max_lines: int = MAX_LINES,
) -> list[str]:
    """Verify PROJECT-STATUS.md against fresh generation and structural invariants."""
    findings: list[str] = []
    status_path = root / STATUS_REL
    if not status_path.is_file():
        return [f"{STATUS_REL} is absent"]
    current = status_path.read_text(encoding="utf-8")

    # Predicate 2: page strictly under 150 lines.
    line_count = len(current.splitlines())
    if line_count > max_lines:
        findings.append(
            f"{STATUS_REL} has {line_count} lines, exceeding the <{max_lines + 1}-line ceiling (max {max_lines})"
        )

    # Predicates 1, 3, 4, 5, 6: markers, derivation, stamp, and table exact equality.
    try:
        rows, sources = derive_in_force_set(root)
        stamp = compute_stamp(root, rows, sources)
    except ValueError as exc:
        return findings + [f"derivation error: {exc}"]

    expected_stamp = render_stamp_block(stamp)
    expected_table = render_acts_table(rows)

    for label, begin, end, expected in (
        ("status stamp", STAMP_BEGIN, STAMP_END, expected_stamp),
        ("acts-in-force table", TABLE_BEGIN, TABLE_END, expected_table),
    ):
        try:
            start, finish = _locate_block(current, begin, end)
        except ValueError as exc:
            findings.append(f"{STATUS_REL} {label} markers invalid: {exc}")
            continue
        actual_block = current[start:finish]
        if actual_block != expected:
            findings.append(
                f"{STATUS_REL} {label} differs from regeneration "
                f"(run `python3 scripts/build_project_status.py`)"
            )
        # Predicate 7: no unqualified bare `status` tokens in generated output.
        if BARE_STATUS_RE.search(actual_block):
            findings.append(
                f"{STATUS_REL} generated {label} contains unqualified backticked `status` (CG-22)"
            )
        # Predicate 6b: every markdown link inside generated blocks resolves on disk.
        for target in MD_LINK_RE.findall(actual_block):
            if target.startswith(("http://", "https://")):
                continue
            if not (root / target).exists():
                findings.append(f"{STATUS_REL} generated {label} links absent path: {target}")

    return findings


def _write(root: pathlib.Path, rel: str, text: str) -> pathlib.Path:
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")
    return p


def _make_synthetic_repo(tmp: pathlib.Path) -> pathlib.Path:
    """Build a minimal hermetic Git repository exercising every generator predicate."""
    init_temp_git_repo(tmp, branch="main")

    # Minimal governed records.
    _write(
        tmp,
        DOCTRINE_LOG_REL,
        "# Doctrine amendment log\n\n| Id | Date | What changed | Authority |\n"
        "|---|---|---|---|\n"
        "| D1 | 2026-08-01 | Map scope | Owner |\n"
        "| D10 | 2026-11-18 | VIS-4 rewrite | Owner |\n",
    )
    _write(
        tmp,
        INSTALL_RECORD_REL,
        "# Craft-and-care installation record\n\nApproved as **D2** (2026-08-01).\n"
        "**Amendment — 2026-09-27: CC-REV-8 added.**\n",
    )
    _write(
        tmp,
        SDR_REL,
        "# Surface Decision Record\n\nDate: 2026-07-30\n\n"
        "- **SDR-1**: First decision.\n- **SDR-2**: Second decision.\n",
    )
    _write(tmp, LICENSE_REL, "# P-14 ruled — license choice: MIT\n\nDate: 2026-08-18\nMIT.\n")
    _write(
        tmp,
        DECISION_HISTORY_REL,
        "# Decision history\n\n"
        "## Resolved on 2026-08-16 (owner ruling)\n\n"
        "## Resolved on 2026-08-19 (the 2026-08-18 questionnaire rulings)\n\n"
        "## Resolved on 2026-08-19, second sitting (P-45…P-48)\n",
    )
    _write(
        tmp,
        ADOPTIONS_REL,
        f"{ADOPTION_LEDGER_TITLE}\n\n{ADOPTION_TABLE_HEADER}\n{ADOPTION_TABLE_DIVIDER}\n"
        "| A-442 | 2026-12-07 | `deadbeef` | Archive polaris-v1 | Retired | git revert | — |\n",
    )
    _write(tmp, ACCEPTANCE_RECORD_REL, "# Acceptance Act Record\n")

    for _sid, _kind, recs in STANDING_DIRECTION_SPECS:
        for rel in recs:
            m = ISO_DATE_RE.search(rel)
            dt = m.group(1) if m else "2026-08-30"
            stem = pathlib.Path(rel).stem.replace("-", " ").title()
            _write(tmp, rel, f"# Owner direction — {stem}\n\nDate: {dt}\nBody.\n")

    # Minimal D10 manifest (1 package doc + 1 proposed file installing to 2 mirrors).
    d10_doc = ".syzygy/governance/contracts/candidates/governance-simplification-d10/PROPOSAL.md"
    d10_prop = f"{D10_PROPOSED}.syzygy/governance/contracts/rfcs/RFC-0005/consent-egress-secrets.md.proposed"
    _write(tmp, d10_doc, "# D10 Proposal\n")
    _write(tmp, d10_prop, "d10 rfc5 body\n")
    d10_doc_sha = sha256_file(tmp / d10_doc)
    d10_prop_sha = sha256_file(tmp / d10_prop)
    _write(
        tmp,
        D10_MANIFEST,
        f"# D10 manifest\n[package]\n{d10_doc_sha}  {d10_doc}\n{d10_prop_sha}  {d10_prop}\n[base]\n",
    )
    # Install the 2 D10 targets (matching proposed bytes).
    for target in d10_targets(d10_prop):
        _write(tmp, target, "d10 rfc5 body\n")

    # Five ledger acts: superseded predecessor, archived Polaris v1 entry,
    # non-in-force diagnostic admin entry, current chain head, and D10 entry.
    rec_old = f"{DECISIONS_REL}/PWB-SPEC-V1-ACT.md"
    rec_new = f"{DECISIONS_REL}/PWB-SPEC-V2-SIGNOFF-v1.0.md"
    rec_arch = f"{DECISIONS_REL}/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.0.md"
    rec_admin = f"{DECISIONS_REL}/launch-gate/ADMINISTRATION-2026-08-18-CAPABILITY-1.md"
    rec_d10 = f"{DECISIONS_REL}/GOVERNANCE-SIMPLIFICATION-D10-ACT.md"
    _write(tmp, rec_old, "# Owner act — PWB spec v1\n\nDate: 2026-09-01\n")
    _write(tmp, rec_new, "# PWB spec v2 — version-tagged sign-off v1.0\n\nDate: 2026-10-15\n")
    _write(tmp, rec_arch, "# Polaris dossier v1.0\n\nDate: 2026-10-06\n")
    _write(tmp, rec_admin, "# Launch-gate administration 1\n\nDate: 2026-08-18\n")
    _write(tmp, rec_d10, "# Governance simplification D10 — owner act\n\nDate: 2026-11-18\n")

    pwb_subj = "openspec/changes/polaris-project-wide-butlers-model/spec.md"
    _write(tmp, pwb_subj, "pwb v2 spec\n")
    pwb_sha = sha256_file(tmp / pwb_subj)

    ledger = {
        "schema": LEDGER_SCHEMA,
        "note": "Synthetic ledger",
        "aggregate_record": ACCEPTANCE_RECORD_REL,
        "entry_count": 5,
        "aggregate_block_count": 0,
        "dedicated_record_count": 5,
        "entries": [
            {
                "id": "launch-gate-administration-2026-08-18-capability-1",
                "order": 1,
                "record": {"path": rec_admin, "sha256": sha256_file(tmp / rec_admin)},
                "aggregate_block": None,
                "manifest": None,
                "review_raws": [],
                "subjects": [{"path": rec_admin, "sha256": sha256_file(tmp / rec_admin), "disposition": "current"}],
                "superseded_by": [],
            },
            {
                "id": "pwb-spec-v1-act",
                "order": 2,
                "record": {"path": rec_old, "sha256": sha256_file(tmp / rec_old)},
                "aggregate_block": None,
                "manifest": None,
                "review_raws": [],
                "subjects": [{"path": pwb_subj, "sha256": "0" * 64, "disposition": "superseded"}],
                "superseded_by": ["pwb-spec-v2-signoff-v1-0"],
            },
            {
                "id": "polaris-dossier-local-agent-mode-signoff-v1-0",
                "order": 3,
                "record": {"path": rec_arch, "sha256": sha256_file(tmp / rec_arch)},
                "aggregate_block": None,
                "manifest": None,
                "review_raws": [],
                "subjects": [],
                "superseded_by": [],
            },
            {
                "id": "pwb-spec-v2-signoff-v1-0",
                "order": 4,
                "record": {"path": rec_new, "sha256": sha256_file(tmp / rec_new)},
                "aggregate_block": None,
                "manifest": None,
                "review_raws": [],
                "subjects": [{"path": pwb_subj, "sha256": pwb_sha, "disposition": "current"}],
                "superseded_by": [],
            },
            {
                "id": "governance-simplification-d10-act",
                "order": 5,
                "record": {"path": rec_d10, "sha256": sha256_file(tmp / rec_d10)},
                "aggregate_block": None,
                "manifest": {"path": D10_MANIFEST, "sha256": sha256_file(tmp / D10_MANIFEST)},
                "review_raws": [],
                "subjects": [
                    {"path": d10_doc, "sha256": d10_doc_sha, "disposition": "current"},
                    {"path": d10_prop, "sha256": d10_prop_sha, "disposition": "current"},
                ],
                "superseded_by": [],
            },
        ],
    }
    _write(tmp, ACT_LEDGER_REL, json.dumps(ledger, indent=2) + "\n")

    skeleton = (
        "# Project status\n\n"
        f"{STAMP_BEGIN}\nplaceholder\n{STAMP_END}\n\n"
        "## Acts in force\n\n"
        f"{TABLE_BEGIN}\nplaceholder\n{TABLE_END}\n"
    )
    _write(tmp, STATUS_REL, skeleton)
    rendered, _stamp, _rows = render_updated_status(tmp)
    _write(tmp, STATUS_REL, rendered)

    env = dict(os.environ)
    env["GIT_AUTHOR_DATE"] = "2026-12-10T12:00:00Z"
    env["GIT_COMMITTER_DATE"] = "2026-12-10T12:00:00Z"
    subprocess.run(["git", "-C", str(tmp), "add", "."], check=True, capture_output=True, env=env)
    subprocess.run(
        ["git", "-C", str(tmp), "commit", "-q", "-m", "synthetic seed"],
        check=True,
        capture_output=True,
        env=env,
    )
    return tmp


def selftest() -> int:
    """Exercise every generator/checker predicate with Rule-6 mutate-and-fail fixtures."""
    runner = ExpectRunner()

    def run_case(mutate, expect_substr: str | None) -> tuple[bool, object]:
        with tempfile.TemporaryDirectory(prefix="project-status-selftest-") as td:
            repo = _make_synthetic_repo(pathlib.Path(td))
            if mutate is not None:
                mutate(repo)
            try:
                findings = verify_project_status(repo)
            except Exception as exc:  # noqa: BLE001
                return (False, f"unexpected {type(exc).__name__}: {exc}")
            if expect_substr is None:
                return (not findings, "0 findings" if not findings else findings)
            matched = [f for f in findings if expect_substr in f]
            return (bool(matched), matched[0] if matched else f"expected {expect_substr!r}, got {findings}")

    # 1. Clean synthetic repo passes, reduces superseded/archived/non-in-force acts,
    #    does not double-count D10 proposed files, and independently verifies stamp digests.
    with tempfile.TemporaryDirectory(prefix="project-status-selftest-") as td:
        repo = _make_synthetic_repo(pathlib.Path(td))
        findings = verify_project_status(repo)
        body = (repo / STATUS_REL).read_text(encoding="utf-8")
        rows, srcs = derive_in_force_set(repo)
        row_ids = {r.id for r in rows}

        # Independent non-tautological recomputation of every digest in the stamp.
        indep_ledger_sha = hashlib.sha256((repo / ACT_LEDGER_REL).read_bytes()).hexdigest()[:12]
        indep_sha_lines = [
            f"{hashlib.sha256((repo / p).read_bytes()).hexdigest()}  {p}"
            for p in sorted(srcs)
        ]
        indep_inputs_sha = hashlib.sha256(("\n".join(indep_sha_lines) + "\n").encode("utf-8")).hexdigest()[:12]
        indep_blob_lines = []
        for p in sorted(srcs):
            raw = (repo / p).read_bytes()
            oid = hashlib.sha1(b"blob " + str(len(raw)).encode("ascii") + b"\0" + raw).hexdigest()
            indep_blob_lines.append(f"{oid}  {p}")
        indep_blobs_sha = hashlib.sha256(("\n".join(indep_blob_lines) + "\n").encode("utf-8")).hexdigest()[:12]

        d10_row = next((r for r in rows if r.id == "governance-simplification-d10-act"), None)
        runner.expect(
            "clean synthetic status passes, reduces superseded/archived/non-in-force acts, and matches independent stamp hashes",
            not findings
            and "pwb-spec-v2-signoff-v1-0" in row_ids
            and "governance-simplification-d10-act" in row_ids
            and "pwb-spec-v1-act" not in row_ids
            and "polaris-dossier-local-agent-mode-signoff-v1-0" not in row_ids
            and "launch-gate-administration-2026-08-18-capability-1" not in row_ids
            and d10_row is not None
            and d10_row.owned_paths == 3  # 1 package doc + 2 installed mirrors (not 4 with .proposed!)
            and "3 distinct paths (1 package docs + 2 installed targets)" in body
            and f"ledger `sha256:{indep_ledger_sha}`" in body
            and f"inputs `sha256:{indep_inputs_sha}`" in body
            and f"git-blobs `sha256:{indep_blobs_sha}`" in body
            and "supersedes 1 prior act" in body,
            f"findings={len(findings)}, rows={len(rows)}, d10_paths={d10_row.owned_paths if d10_row else None}",
        )

    # 2. Single-commit atomic edit: edit a governed source + regenerate + commit together -> passes!
    with tempfile.TemporaryDirectory(prefix="project-status-selftest-") as td:
        repo = _make_synthetic_repo(pathlib.Path(td))
        doc_log = repo / DOCTRINE_LOG_REL
        doc_log.write_text(
            doc_log.read_text(encoding="utf-8") + "| D14 | 2026-12-11 | Atomic test | Owner |\n",
            encoding="utf-8",
        )
        dirty_findings = verify_project_status(repo)
        updated, _s, _r = render_updated_status(repo)
        (repo / STATUS_REL).write_text(updated, encoding="utf-8")
        subprocess.run(["git", "-C", str(repo), "add", DOCTRINE_LOG_REL, STATUS_REL], check=True, capture_output=True)
        subprocess.run(
            ["git", "-C", str(repo), "commit", "-q", "-m", "atomic doctrine + status update"],
            check=True,
            capture_output=True,
        )
        post_commit_findings = verify_project_status(repo)
        runner.expect(
            "single-commit atomic governed edit + regenerated status passes --check cleanly",
            bool(dirty_findings) and not post_commit_findings and "D14" in updated,
            f"dirty_findings={len(dirty_findings)}, post_commit_findings={len(post_commit_findings)}",
        )

    # 3. Exact 149-line boundary passes (MAX_LINES = 149); exact 150-line boundary fails.
    def pad_to_exact_lines(repo: pathlib.Path, target_lines: int) -> None:
        p = repo / STATUS_REL
        lines = p.read_text(encoding="utf-8").splitlines()
        assert len(lines) < target_lines
        lines.extend("<!-- pad -->" for _ in range(target_lines - len(lines)))
        p.write_text("\n".join(lines) + "\n", encoding="utf-8")

    ok_149, got_149 = run_case(lambda r: pad_to_exact_lines(r, 149), None)
    runner.expect("P2 exact 149-line page passes (<150 ceiling)", ok_149, got_149)

    def mut_stamp_date(repo: pathlib.Path) -> None:
        p = repo / STATUS_REL
        p.write_text(
            p.read_text(encoding="utf-8").replace("Owner acts as-of: `2026-12-07`", "Owner acts as-of: `2026-09-15`"),
            encoding="utf-8",
        )

    def mut_table_row(repo: pathlib.Path) -> None:
        p = repo / STATUS_REL
        p.write_text(p.read_text(encoding="utf-8").replace("2 amendments (D1, D10)", "1 amendments (D1)"), encoding="utf-8")

    def mut_exact_150_lines(repo: pathlib.Path) -> None:
        pad_to_exact_lines(repo, 150)

    def mut_missing_marker(repo: pathlib.Path) -> None:
        p = repo / STATUS_REL
        p.write_text(p.read_text(encoding="utf-8").replace(TABLE_END, ""), encoding="utf-8")

    def mut_duplicate_marker(repo: pathlib.Path) -> None:
        p = repo / STATUS_REL
        p.write_text(p.read_text(encoding="utf-8") + f"\n{STAMP_BEGIN}\n{STAMP_END}\n", encoding="utf-8")

    def mut_inverted_markers(repo: pathlib.Path) -> None:
        p = repo / STATUS_REL
        txt = p.read_text(encoding="utf-8")
        txt = txt.replace(TABLE_BEGIN, "__TMP_SWAP__").replace(TABLE_END, TABLE_BEGIN).replace("__TMP_SWAP__", TABLE_END)
        p.write_text(txt, encoding="utf-8")

    def mut_new_doctrine_amendment(repo: pathlib.Path) -> None:
        p = repo / DOCTRINE_LOG_REL
        p.write_text(p.read_text(encoding="utf-8") + "| D14 | 2026-12-11 | New rule | Owner |\n", encoding="utf-8")

    def mut_uncommitted_source_edit(repo: pathlib.Path) -> None:
        p = repo / LICENSE_REL
        p.write_text(p.read_text(encoding="utf-8") + "extra note\n", encoding="utf-8")

    def mut_missing_a442(repo: pathlib.Path) -> None:
        _write(repo, ADOPTIONS_REL, f"{ADOPTION_LEDGER_TITLE}\n")

    def mut_missing_owning_record(repo: pathlib.Path) -> None:
        (repo / f"{DECISIONS_REL}/PWB-SPEC-V2-SIGNOFF-v1.0.md").unlink()

    def mut_zero_sdr(repo: pathlib.Path) -> None:
        _write(repo, SDR_REL, "# Surface Decision Record\n\nDate: 2026-07-30\nNo items.\n")

    def mut_missing_sitting(repo: pathlib.Path) -> None:
        p = repo / DECISION_HISTORY_REL
        p.write_text(p.read_text(encoding="utf-8").replace("2026-08-16", "2026-01-01"), encoding="utf-8")

    def mut_bad_ledger_schema(repo: pathlib.Path) -> None:
        p = repo / ACT_LEDGER_REL
        data = json.loads(p.read_text(encoding="utf-8"))
        data["schema"] = "wrong/0"
        p.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")

    def mut_empty_doctrine_log(repo: pathlib.Path) -> None:
        _write(repo, DOCTRINE_LOG_REL, "# Doctrine amendment log\n\nNo rows.\n")

    def mut_missing_d10_manifest(repo: pathlib.Path) -> None:
        (repo / D10_MANIFEST).unlink()

    def mut_missing_craft_d2(repo: pathlib.Path) -> None:
        p = repo / INSTALL_RECORD_REL
        p.write_text(p.read_text(encoding="utf-8").replace("**D2**", "unapproved"), encoding="utf-8")

    def mut_missing_license_mit(repo: pathlib.Path) -> None:
        p = repo / LICENSE_REL
        p.write_text(p.read_text(encoding="utf-8").replace("MIT", "Apache"), encoding="utf-8")

    def mut_title_exceeds_max(repo: pathlib.Path) -> None:
        p = repo / f"{DECISIONS_REL}/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md"
        long_title = "A" * (TITLE_MAX + 15)
        p.write_text(f"# {long_title}\n\nDate: 2026-12-07\n", encoding="utf-8")

    def mut_broken_link_in_generated_block(repo: pathlib.Path) -> None:
        p = repo / STATUS_REL
        txt = p.read_text(encoding="utf-8")
        p.write_text(
            txt.replace(TABLE_END, "| Ghost | `2026-12-01` | x | y | [`missing.md`](nonexistent/missing.md) |\n" + TABLE_END),
            encoding="utf-8",
        )

    def mut_bare_status_in_title(repo: pathlib.Path) -> None:
        p = repo / f"{DECISIONS_REL}/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md"
        p.write_text("# Owner direction — bare `status` token\n\nDate: 2026-12-07\n", encoding="utf-8")
        updated, _s, _r = render_updated_status(repo)
        (repo / STATUS_REL).write_text(updated, encoding="utf-8")

    cases = [
        ("P5 stale Owner-acts As-of stamp fails", mut_stamp_date, "status stamp differs from regeneration"),
        ("P6 altered generated table row fails", mut_table_row, "acts-in-force table differs from regeneration"),
        ("P2 exact 150-line page fails (<150 ceiling)", mut_exact_150_lines, "exceeding the <150-line ceiling"),
        ("P1 missing end marker fails", mut_missing_marker, "markers invalid"),
        ("P1 duplicate marker pair fails", mut_duplicate_marker, "markers invalid"),
        ("P1 inverted BEGIN/END markers fail", mut_inverted_markers, "inverted markers"),
        ("P4 added doctrine amendment trips drift check", mut_new_doctrine_amendment, "differs from regeneration"),
        ("P4 empty doctrine amendment log fails closed", mut_empty_doctrine_log, "zero doctrine amendment rows"),
        ("P4 missing craft D2 approval marker fails closed", mut_missing_craft_d2, "owner approval D2 marker absent"),
        ("P4 missing MIT license marker fails closed", mut_missing_license_mit, "MIT license choice absent"),
        ("P4 title exceeding TITLE_MAX fails closed", mut_title_exceeds_max, "exceeds TITLE_MAX"),
        ("P5 uncommitted source byte edit trips content digests", mut_uncommitted_source_edit, "status stamp differs from regeneration"),
        ("P3 missing D10 manifest fails closed", mut_missing_d10_manifest, "D10 manifest absent"),
        ("P3 missing A-442 fails closed on archived Polaris v1 act", mut_missing_a442, "A-442 is absent"),
        ("P3 deleted owning record fails closed", mut_missing_owning_record, "owning record absent"),
        ("P4 unparseable SDR definitions fail closed", mut_zero_sdr, "zero SDR definitions"),
        ("P4 missing pre-launch sitting heading fails closed", mut_missing_sitting, "sitting heading(s) missing"),
        ("P3 bad act ledger schema fails closed", mut_bad_ledger_schema, "act ledger schema mismatch"),
        ("P6b broken link in generated block detected", mut_broken_link_in_generated_block, "links absent path: nonexistent/missing.md"),
        ("P7 unqualified backticked status in generated table fails", mut_bare_status_in_title, "unqualified backticked `status`"),
    ]
    for name, fn, expect in cases:
        ok, got = run_case(fn, expect)
        runner.expect(name, ok, got)

    print(f"selftest: {runner.total - runner.failed}/{runner.total} passed")
    return 0 if runner.failed == 0 else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="Fail on drift or ceiling breach; write nothing.")
    parser.add_argument("--selftest", action="store_true", help="Run Rule-6 mutation fixtures.")
    parser.add_argument(
        "--dump-in-force-json",
        action="store_true",
        help="Print the derived in-force set and stamp as JSON.",
    )
    args = parser.parse_args(argv)

    if args.selftest:
        return selftest()

    if args.dump_in_force_json:
        rows, sources = derive_in_force_set(ROOT)
        stamp = compute_stamp(ROOT, rows, sources)
        payload = {
            "stamp": asdict(stamp),
            "source_count": len(sources),
            "rows": [asdict(r) for r in rows],
        }
        print(json.dumps(payload, indent=2))
        return 0

    if args.check:
        findings = verify_project_status(ROOT)
        if findings:
            for item in findings:
                print(f"FAIL  {item}")
            print(f"project status check FAILED ({len(findings)} findings)")
            return 1
        rows, sources = derive_in_force_set(ROOT)
        stamp = compute_stamp(ROOT, rows, sources)
        line_count = len((ROOT / STATUS_REL).read_text(encoding="utf-8").splitlines())
        print(
            f"OK    {STATUS_REL} matches regeneration "
            f"({stamp.total_rows} in-force entries, owner acts as-of {stamp.owner_acts_as_of}, "
            f"inputs sha256:{stamp.inputs_sha256}, {line_count}/{MAX_LINES + 1} lines)"
        )
        return 0

    updated, stamp, _rows = render_updated_status(ROOT)
    (ROOT / STATUS_REL).write_text(updated, encoding="utf-8")
    line_count = len(updated.splitlines())
    print(
        f"wrote {STATUS_REL}: {stamp.total_rows} in-force entries, "
        f"owner acts as-of {stamp.owner_acts_as_of}, "
        f"ledger sha256:{stamp.ledger_sha256}, "
        f"inputs sha256:{stamp.inputs_sha256}, "
        f"git-blobs sha256:{stamp.git_blobs_sha256}, {line_count} lines"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
