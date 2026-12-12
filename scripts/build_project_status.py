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
    python3 scripts/build_project_status.py --dump-in-force-json  # print derived set as JSON

Fixtures live in ``scripts/tests/test_build_project_status.py``.
"""

from __future__ import annotations

import argparse
import collections
from dataclasses import asdict, dataclass
import json
import os
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPTS_DIR = str(pathlib.Path(__file__).resolve().parent)
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from syzygy_gov.digest import git_blob_oid, sha256_file, sha256_text  # noqa: E402
from syzygy_gov.manifest import adoption_table_rows  # noqa: E402

STATUS_REL = "PROJECT-STATUS.md"
MAX_LINES = 149  # Strictly under 150 lines (syzygy-bpyt.9.3 AC #2).
TITLE_MAX = 112  # Guard against body prose leaking into extracted titles.

STAMP_BEGIN = "<!-- GENERATED:STATUS-STAMP:BEGIN -->"
STAMP_END = "<!-- GENERATED:STATUS-STAMP:END -->"
TABLE_BEGIN = "<!-- GENERATED:ACTS-IN-FORCE:BEGIN -->"
TABLE_END = "<!-- GENERATED:ACTS-IN-FORCE:END -->"

DECISIONS_REL = ".syzygy/governance/decisions"
DOCTRINE_LOG_REL = f"{DECISIONS_REL}/DOCTRINE-AMENDMENT-LOG.md"
INSTALL_RECORD_REL = ".syzygy/governance/policies/craft-and-care/INSTALL-RECORD.md"
SDR_REL = f"{DECISIONS_REL}/SURFACE-DECISION-RECORD.md"
LICENSE_REL = f"{DECISIONS_REL}/LICENSE-CHOICE-DECISION.md"
DECISION_HISTORY_REL = f"{DECISIONS_REL}/DECISION-HISTORY.md"
ADOPTIONS_REL = f"{DECISIONS_REL}/AGENT-ADOPTIONS.md"
ACCEPTANCE_RECORD_REL = f"{DECISIONS_REL}/ACCEPTANCE-ACT-RECORD.md"

#: In-force performed pre-D10 owner acts (each entry: id, kind, title_override,
#: scope, owning_record_path under decisions/; date and title are read live from
#: the owning record on disk; retired act_ledger.json removed under COMPACT-02).
IN_FORCE_PERFORMED_ACT_SPECS: tuple[tuple[str, str, str | None, str, str], ...] = (
    (
        "act-b-wave-b-accepted-2026-08-17",
        "performed act",
        "Wave B accepted (Waves A+B founding act)",
        f"Waves A+B founding acceptance (later post-D10 adoptions in [`AGENT-ADOPTIONS.md`]({ADOPTIONS_REL}))",
        f"{DECISIONS_REL}/FINAL-FOUNDATIONAL-CONTRACT-ACCEPTANCE-RECORD.md",
    ),
    (
        "capability-1-implementation-authorization",
        "performed act",
        None,
        "prose authorization",
        f"{DECISIONS_REL}/CAPABILITY-1-IMPLEMENTATION-AUTHORIZATION-ACT.md",
    ),
    (
        "general-trusted-bootstrap-authorization",
        "performed act",
        None,
        "trusted-bootstrap provenance package",
        f"{DECISIONS_REL}/GENERAL-TRUSTED-BOOTSTRAP-AUTHORIZATION-ACT.md",
    ),
    (
        "pwb-butlers-observation-consent",
        "performed act",
        None,
        "Butlers project-shape observation consent",
        f"{DECISIONS_REL}/PWB-BUTLERS-OBSERVATION-CONSENT-ACT.md",
    ),
    (
        "pwb-implementation-authorization",
        "performed act",
        None,
        "prose authorization",
        f"{DECISIONS_REL}/PWB-IMPLEMENTATION-AUTHORIZATION-ACT.md",
    ),
    (
        "pwb-implementation-authorization-continuation",
        "performed act",
        None,
        "prose authorization",
        f"{DECISIONS_REL}/PWB-IMPLEMENTATION-AUTHORIZATION-CONTINUATION-ACT.md",
    ),
    (
        "launch-gate-v2-5-authority-decision",
        "owner approval",
        None,
        "Capability 1 launch-gate v2.5 / schema 2.1",
        f"{DECISIONS_REL}/LAUNCH-GATE-V2.5-AUTHORITY-DECISION.md",
    ),
    (
        "contract-readability-restyle-adoption",
        "performed act",
        None,
        f"Waves A+B (RFC-0001–RFC-0009); supersedes 2 prior acts (later post-D10 adoptions in [`AGENT-ADOPTIONS.md`]({ADOPTIONS_REL}))",
        f"{DECISIONS_REL}/CONTRACT-READABILITY-RESTYLE-ADOPTION-ACT.md",
    ),
    (
        "capability-1-readability-successor",
        "performed act",
        None,
        "Capability 1 spec; supersedes 2 prior acts",
        f"{DECISIONS_REL}/CAPABILITY-1-READABILITY-SUCCESSOR-ACT.md",
    ),
    (
        "cap1-trusted-bootstrap-consent-signoff-v1-0",
        "versioned sign-off",
        None,
        "CAP1 P-109 consent overlay",
        f"{DECISIONS_REL}/CAP1-TRUSTED-BOOTSTRAP-CONSENT-SIGNOFF-v1.0.md",
    ),
    (
        "pwb-opening-index-amendment-signoff-v1-0",
        "versioned sign-off",
        None,
        "PWB spec (chain head); supersedes 15 prior acts",
        f"{DECISIONS_REL}/PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md",
    ),
    (
        "pwb-observer-registry-machine-ceiling",
        "performed act",
        None,
        "PWB observer registry entry; supersedes 4 prior acts",
        f"{DECISIONS_REL}/PWB-OBSERVER-REGISTRY-MACHINE-CEILING-ACT.md",
    ),
    (
        "three-surface-poc-governedby-reference-amendment-signoff-v1-0",
        "versioned sign-off",
        None,
        f"Three-Surface POC spec (chain head); supersedes 6 prior acts (later post-D10 adoptions in [`AGENT-ADOPTIONS.md`]({ADOPTIONS_REL}))",
        f"{DECISIONS_REL}/THREE-SURFACE-POC-GOVERNEDBY-REFERENCE-AMENDMENT-SIGNOFF-v1.0.md",
    ),
    (
        "pwb-secret-classification-policy-public-source-scope-v8",
        "performed act",
        None,
        "PWB secret-classification policy (scope v8); supersedes 10 prior acts",
        f"{DECISIONS_REL}/PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE-V8-ACT.md",
    ),
    (
        "governance-simplification-d10-act",
        "performed act",
        None,
        f"D10 + RFC-0003/0005 + CC-SPEC/CC-IMPACT (later post-D10 adoptions/amendments in [`AGENT-ADOPTIONS.md`]({ADOPTIONS_REL}) and [`DOCTRINE-AMENDMENT-LOG.md`]({DOCTRINE_LOG_REL}))",
        f"{DECISIONS_REL}/GOVERNANCE-SIMPLIFICATION-D10-ACT.md",
    ),
)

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


def derive_ledger_acts(root: pathlib.Path) -> tuple[list[StatusRow], set[str]]:
    """Derive in-force performed owner acts directly from their owning records."""
    source_paths: set[str] = set()
    rows: list[StatusRow] = []

    for eid, kind, title_override, scope, rec_rel in IN_FORCE_PERFORMED_ACT_SPECS:
        rec_file = root / rec_rel
        if not rec_file.is_file():
            raise ValueError(f"owning record absent for {eid!r}: {rec_rel}")
        source_paths.add(rec_rel)
        rec_text = rec_file.read_text(encoding="utf-8")
        date = _extract_date(rec_text, fallback_text=eid, context=eid)
        title = title_override if title_override is not None else _extract_heading(rec_text, context=eid)
        rows.append(
            StatusRow(
                id=eid,
                section="performed-act",
                title=title,
                date=date,
                kind=kind,
                scope=scope,
                records=(rec_rel,),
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
        inputs_sha256=inputs_sha,
        git_blobs_sha256=blobs_sha,
        total_rows=len(rows),
        performed_act_rows=performed_count,
        standing_rows=standing_count,
    )


def render_stamp_block(stamp: StatusStamp) -> str:
    body = (
        f"> **Owner acts as-of: `{stamp.owner_acts_as_of}` · "
        f"inputs `sha256:{stamp.inputs_sha256}` · "
        f"git-blobs `sha256:{stamp.git_blobs_sha256}` · "
        f"{stamp.total_rows} in-force entries** "
        f"({stamp.performed_act_rows} performed owner acts + "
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="Fail on drift or ceiling breach; write nothing.")
    parser.add_argument(
        "--dump-in-force-json",
        action="store_true",
        help="Print the derived in-force set and stamp as JSON.",
    )
    args = parser.parse_args(argv)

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
        f"inputs sha256:{stamp.inputs_sha256}, "
        f"git-blobs sha256:{stamp.git_blobs_sha256}, {line_count} lines"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
