#!/usr/bin/env python3
"""Generate the frozen performed-act ledger at scripts/syzygy_gov/act_ledger.json.

The ledger is a derived record, never authority. All digests are computed
directly from the committed records, manifests, bound review raws, and
ACCEPTANCE-ACT-RECORD.md blocks (AGENTS.md verification rule 3). Re-running
this script on the same repository tree produces byte-identical JSON.

Usage:
    python3 scripts/build_act_ledger.py            # write scripts/syzygy_gov/act_ledger.json
    python3 scripts/build_act_ledger.py --check    # fail on drift, write nothing
"""

from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPTS_DIR = str(pathlib.Path(__file__).resolve().parent)
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from syzygy_gov.digest import sha256_file, sha256_text  # noqa: E402
from syzygy_gov.manifest import (  # noqa: E402
    D10_ACT,
    D10_MANIFEST,
    D10_PROPOSED,
    VERSIONED_LATER,
    d10_targets,
    parse_d10_manifest,
    parse_manifest_rows,
)

DECISIONS_REL = ".syzygy/governance/decisions"
CANDIDATES_REL = ".syzygy/governance/contracts/candidates"
AGGREGATE_REL = f"{DECISIONS_REL}/ACCEPTANCE-ACT-RECORD.md"
LEDGER_REL = "scripts/syzygy_gov/act_ledger.json"

#: Explicit mapping for aggregate blocks whose body does not literally name their
#: dedicated decision record filename, or early acts whose records live outside
#: decisions/*-ACT.md.
AGGREGATE_RECORD_MAP: dict[str, str | None] = {
    "Act A — Wave A accepted, 2026-08-17": (
        f"{CANDIDATES_REL}/FINAL-FOUNDATIONAL-CONTRACT-ACCEPTANCE-RECORD.md"
    ),
    "Act B — Wave B accepted, 2026-08-17": (
        f"{CANDIDATES_REL}/FINAL-FOUNDATIONAL-CONTRACT-ACCEPTANCE-RECORD.md"
    ),
    "Acts 6 and 7 — the CC-SPEC and CC-IMPACT craft amendments confirmed, 2026-08-17": (
        ".syzygy/governance/policies/craft-and-care/INSTALL-RECORD.md"
    ),
    "PWB effect-act amendment — approve-policy — performed 2026-09-05": (
        f"{DECISIONS_REL}/PWB-SECRET-CLASSIFICATION-POLICY-AMENDMENT-ACT.md"
    ),
    "PWB effect-act amendment — adopt-registry-entry — performed 2026-09-05": (
        f"{DECISIONS_REL}/PWB-OBSERVER-REGISTRY-ENTRY-AMENDMENT-ACT.md"
    ),
    "PWB effect-act amendment — adopt-registry-entry — currency and briefing — performed 2026-09-30": (
        f"{DECISIONS_REL}/PWB-OBSERVER-REGISTRY-CURRENCY-BRIEFING-AMENDMENT-ACT.md"
    ),
    "PWB effect-act amendment — approve-policy — behaviour-contract re-pin — performed 2026-10-02": (
        f"{DECISIONS_REL}/PWB-SECRET-CLASSIFICATION-POLICY-BEHAVIOR-CONTRACT-REPIN-ACT.md"
    ),
    "PWB effect-act amendment — adopt-registry-entry — behaviour-contract re-pin — performed 2026-10-02": (
        f"{DECISIONS_REL}/PWB-OBSERVER-REGISTRY-BEHAVIOR-CONTRACT-REPIN-ACT.md"
    ),
    "PWB registry machine-ceiling amendment — performed 2026-10-20": (
        f"{DECISIONS_REL}/PWB-OBSERVER-REGISTRY-MACHINE-CEILING-ACT.md"
    ),
    "POLARIS-GENERATOR-SPECIFICATION-ADOPTION": (
        f"{DECISIONS_REL}/POLARIS-GENERATOR-SPECIFICATION-ADOPTION-ACT.md"
    ),
    "POLARIS-GENERATOR-APPLICABILITY": (
        f"{DECISIONS_REL}/POLARIS-GENERATOR-APPLICABILITY-ACT.md"
    ),
    "POLARIS-GENERATOR-IMPLEMENTATION-AUTHORIZATION": (
        f"{DECISIONS_REL}/POLARIS-GENERATOR-IMPLEMENTATION-AUTHORIZATION-ACT.md"
    ),
    "POLARIS-UNDERSTANDING-SPECIFICATION-ADOPTION": (
        f"{DECISIONS_REL}/POLARIS-UNDERSTANDING-SPECIFICATION-ADOPTION-ACT.md"
    ),
    "CONTRACT-READABILITY-RESTYLE-ADOPTION": (
        f"{DECISIONS_REL}/CONTRACT-READABILITY-RESTYLE-ADOPTION-ACT.md"
    ),
    "SPEC-POLICY-READABILITY-RESTYLE-ADOPTION": (
        f"{DECISIONS_REL}/SPEC-POLICY-READABILITY-RESTYLE-ADOPTION-ACT.md"
    ),
    "THREE-SURFACE-POC-READABILITY-SUCCESSOR": (
        f"{DECISIONS_REL}/THREE-SURFACE-POC-READABILITY-SUCCESSOR-ACT.md"
    ),
    "CAPABILITY-1-READABILITY-SUCCESSOR": (
        f"{DECISIONS_REL}/CAPABILITY-1-READABILITY-SUCCESSOR-ACT.md"
    ),
    "POLARIS-GENERATOR-BASE-READABILITY-SUCCESSOR": (
        f"{DECISIONS_REL}/POLARIS-GENERATOR-BASE-READABILITY-SUCCESSOR-ACT.md"
    ),
    "POLARIS-UNDERSTANDING-READABILITY-SUCCESSOR": (
        f"{DECISIONS_REL}/POLARIS-UNDERSTANDING-READABILITY-SUCCESSOR-ACT.md"
    ),
    "POLARIS-UNDERSTANDING-DEPENDENCY-UNION-SUCCESSOR": (
        f"{DECISIONS_REL}/POLARIS-UNDERSTANDING-DEPENDENCY-UNION-SUCCESSOR-ACT.md"
    ),
    "GOVERNANCE-SIMPLIFICATION-D10-ACT": D10_ACT,
}

#: Dedicated decision records included alongside the pattern-matched act/signoff
#: files (authority decisions carrying performed act provenance).
EXTRA_DEDICATED_RECORDS: tuple[str, ...] = (
    f"{DECISIONS_REL}/LAUNCH-GATE-V2.5-AUTHORITY-DECISION.md",
)

#: Historical launch-gate administration record previously guarded only by
#: scripts/launch_gate_results.py --selftest.
HISTORICAL_LAUNCH_GATE_SUBJECTS: tuple[str, ...] = (
    f"{DECISIONS_REL}/launch-gate/ADMINISTRATION-2026-08-18-CAPABILITY-1.md",
    f"{DECISIONS_REL}/launch-gate/ADMINISTRATION-2026-08-18-CAPABILITY-1.json",
    f"{DECISIONS_REL}/launch-gate/TREND-LOG.md",
)

#: Known package -> installed subject path for version-signed registry entries
#: whose signoff record records ``Installed entry SHA-256: <sha>``.
INSTALLED_ENTRY_PATHS: dict[str, str] = {
    "public-git-source-acquisition-local-agent": (
        ".syzygy/governance/declarations/adapter-registry/"
        "POLARIS-PUBLIC-GIT-SOURCE-ACQUISITION-LOCAL-AGENT-CANDIDATE.json"
    ),
}

#: Known package -> manifest path for version-signed packages not in VERSIONED_LATER.
EXTRA_PACKAGE_MANIFESTS: dict[str, str] = {
    "three-surface-poc-block-provenance-amendment:v1.0": (
        f"{CANDIDATES_REL}/three-surface-poc-block-provenance-amendment/"
        "THREE-SURFACE-POC-BLOCK-PROVENANCE-AMENDMENT-MANIFEST.txt"
    ),
    "cap1-trusted-bootstrap-consent:v1.0": (
        "docs/evidence/cap1-trusted-bootstrap-consent-2026-10-15/review-4-subject.json"
    ),
}

#: Aggregate block key -> manifest path for early aggregate-only acts whose
#: manifest path is named inside the aggregate block or shared acceptance record.
AGGREGATE_MANIFEST_MAP: dict[str, str] = {
    "Act A — Wave A accepted, 2026-08-17": (
        f"{CANDIDATES_REL}/wave-manifests/WAVE-A-MANIFEST.txt"
    ),
    "Act B — Wave B accepted, 2026-08-17": (
        f"{CANDIDATES_REL}/wave-manifests/WAVE-B-MANIFEST.txt"
    ),
}

#: Dedicated record -> manifest path where the manifest filename is not written
#: verbatim in the record body.
EXTRA_RECORD_MANIFESTS: dict[str, str] = {
    f"{DECISIONS_REL}/PWB-OBSERVER-REGISTRY-MACHINE-CEILING-ACT.md": (
        f"{CANDIDATES_REL}/pwb-registry-machine-ceiling-amendment/"
        "PWB-REGISTRY-MACHINE-CEILING-MANIFEST.txt"
    ),
    f"{DECISIONS_REL}/LAUNCH-GATE-V2.5-AUTHORITY-DECISION.md": (
        "docs/evidence/launch-gate-v2.5/APPROVAL-MANIFEST.json"
    ),
    f"{DECISIONS_REL}/POLARIS-UNDERSTANDING-SPECIFICATION-ADOPTION-ACT.md": (
        "docs/evidence/polaris-understanding-adoption-manifest-2026-09-13.json"
    ),
}

#: Implementation/continuation authorization acts that cite an earlier
#: performed manifest only in prose rather than binding new subject rows.
PROSE_ONLY_ACTS: frozenset[str] = frozenset({
    f"{DECISIONS_REL}/PWB-IMPLEMENTATION-AUTHORIZATION-CONTINUATION-ACT.md",
})

#: Early specification sign-off records whose inline subject rows are written
#: relative to their OpenSpec change directory.
INLINE_SUBJECT_PREFIX: dict[str, str] = {
    f"{DECISIONS_REL}/CAPABILITY-1-SPECIFICATION-ADOPTION-ACT.md": (
        "openspec/changes/project-registration-and-honest-shape-visibility/"
    ),
    f"{DECISIONS_REL}/THREE-SURFACE-POC-SPEC-SIGNOFF-ACT.md": (
        "openspec/changes/three-surface-poc-experience/"
    ),
    f"{DECISIONS_REL}/POLARIS-PROJECT-WIDE-SPEC-SIGNOFF-ACT.md": (
        "openspec/changes/polaris-project-wide-butlers-model/"
    ),
}

BEGIN_MARKER_RE = re.compile(r"^<!-- ([A-Z0-9_-]+):BEGIN -->$")
VS_MARKER_RE = re.compile(r"^<!-- (versioned-signoff:[^ ]+) -->$")
ACT_FILE_RE = re.compile(
    r"(?:-ACT\.md|-SIGNOFF-v[0-9]+\.[0-9]+\.md|-ADOPTION\.md|^OWNER-ADOPTION-.*\.md)$"
)
RECORD_REF_RE = re.compile(
    r"\b([A-Z0-9-]+(?:-ACT|-SIGNOFF-v[0-9]+\.[0-9]+|-ADOPTION)\.md)\b"
)
MANIFEST_REF_RE = re.compile(
    r"(?:\.syzygy/governance/)?(contracts/candidates/[^\s`\"')]+MANIFEST[^\s`\"')]*)"
)
RAW_REF_RE = re.compile(
    r"((?:docs/reviews/|\.syzygy/governance/contracts/candidates/[^\s`\"')]+/reviews/|"
    r"docs/evidence/[^\s`\"')]+/)[^\s`\"')]+-RAW\.md)"
)
ARTIFACT_ID_RE = re.compile(r"^Artifact identity:\s*`?(\.syzygy/[^\s`]+|openspec/[^\s`]+)`?", re.M)
EXACT_DIGEST_RE = re.compile(r"^Exact digest \(SHA-256\):\s*`?([0-9a-f]{64})`?", re.M)
INSTALLED_SHA_RE = re.compile(r"^Installed entry SHA-256:\s*`?([0-9a-f]{64})`?", re.M)
SUBJECT_SHA_RE = re.compile(r"^Subject SHA-256:\s*`?([0-9a-f]{64})`?", re.M)
PACKAGE_LINE_RE = re.compile(r"^Package:\s*(\S+)\s*$", re.M)
VERSION_LINE_RE = re.compile(r"^Version:\s*(\S+)\s*$", re.M)
DATE_LINE_RE = re.compile(r"^(?:Date|Act instant):\s*(\d{4}-\d{2}-\d{2})", re.M)
TABLE_2COL_RE = re.compile(
    r"^\|\s*`([^`\s]+)`\s*\|\s*`([0-9a-f]{64})`\s*\|$", re.M
)
TABLE_3COL_RE = re.compile(
    r"^\|\s*`([^`\s]+)`\s*\|\s*`([0-9a-f]{64})`\s*\|\s*`([0-9a-f]{64})`\s*\|", re.M
)
VARIANT_RE = re.compile(r"^(.+?)\s+\[variant:\s*([^\]]+)\]$")
ANNOTATION_RE = re.compile(r"\s+#\s+\S+")


def discover_dedicated_records(root: pathlib.Path) -> list[str]:
    """Return every dedicated performed-act/signoff/adoption record path."""
    dec = root / DECISIONS_REL
    found = [
        p.relative_to(root).as_posix()
        for p in sorted(dec.glob("*.md"))
        if ACT_FILE_RE.search(p.name)
    ]
    for extra in EXTRA_DEDICATED_RECORDS:
        if (root / extra).is_file() and extra not in found:
            found.append(extra)
    return sorted(found)


def parse_aggregate_blocks(agg_text: str) -> list[dict[str, object]]:
    """Parse every marker-delimited or heading-delimited block in ACCEPTANCE-ACT-RECORD.md."""
    lines = agg_text.splitlines()
    blocks: list[dict[str, object]] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        m_begin = BEGIN_MARKER_RE.match(line)
        m_vs = VS_MARKER_RE.match(line)
        if m_begin:
            tag = m_begin.group(1)
            end_marker = f"<!-- {tag}:END -->"
            j = i + 1
            while j < len(lines) and lines[j] != end_marker:
                j += 1
            if j >= len(lines):
                raise ValueError(f"unclosed marker {line!r} in {AGGREGATE_REL}")
            body = "\n".join(lines[i : j + 1]) + "\n"
            blocks.append({
                "kind": "marker",
                "key": tag,
                "start_marker": line,
                "end_marker": end_marker,
                "sha256": sha256_text(body),
                "body": body,
            })
            i = j + 1
        elif m_vs:
            tag = m_vs.group(1)
            end_marker = f"<!-- /{tag} -->"
            j = i + 1
            while j < len(lines) and lines[j] != end_marker:
                j += 1
            if j >= len(lines):
                raise ValueError(f"unclosed marker {line!r} in {AGGREGATE_REL}")
            body = "\n".join(lines[i : j + 1]) + "\n"
            blocks.append({
                "kind": "marker",
                "key": tag,
                "start_marker": line,
                "end_marker": end_marker,
                "sha256": sha256_text(body),
                "body": body,
            })
            i = j + 1
        elif line.startswith("## "):
            heading = line[3:].strip()
            j = i + 1
            while (
                j < len(lines)
                and not lines[j].startswith("## ")
                and not BEGIN_MARKER_RE.match(lines[j])
                and not VS_MARKER_RE.match(lines[j])
            ):
                j += 1
            k = j
            while k > i and not lines[k - 1].strip():
                k -= 1
            body = "\n".join(lines[i:k]) + "\n"
            blocks.append({
                "kind": "heading",
                "key": heading,
                "heading": line,
                "sha256": sha256_text(body),
                "body": body,
            })
            i = j
        else:
            i += 1
    return blocks


def _slug(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug


def _resolve_block_record(
    block: dict[str, object],
    dedicated_set: set[str],
) -> str | None:
    key = str(block["key"])
    if key in AGGREGATE_RECORD_MAP:
        return AGGREGATE_RECORD_MAP[key]
    body = str(block["body"])
    # Check explicit dedicated-record references in the aggregate block.
    # Prefer the record named on a "Dedicated record:" / "Record:" line first.
    for pat in (
        r"(?:Dedicated record|Record|Sign-off record):\s*`?([^\s`]+?\.md)`?",
        r"\.syzygy/governance/decisions/([A-Z0-9-]+(?:-ACT|-SIGNOFF-v[0-9]+\.[0-9]+|-ADOPTION)\.md)",
    ):
        for m in re.finditer(pat, body):
            cand = m.group(1)
            if not cand.startswith(".syzygy/"):
                cand = f"{DECISIONS_REL}/{pathlib.Path(cand).name}"
            if cand in dedicated_set:
                return cand
    for name in RECORD_REF_RE.findall(body):
        cand = f"{DECISIONS_REL}/{name}"
        if cand in dedicated_set:
            return cand
    return None


def _extract_manifest(
    root: pathlib.Path,
    record_rel: str | None,
    record_text: str,
    agg_body: str,
) -> str | None:
    if record_rel in PROSE_ONLY_ACTS:
        return None
    if record_rel and record_rel in EXTRA_RECORD_MANIFESTS:
        m = EXTRA_RECORD_MANIFESTS[record_rel]
        if (root / m).is_file():
            return m
    pkg_m = PACKAGE_LINE_RE.search(record_text)
    ver_m = VERSION_LINE_RE.search(record_text)
    if pkg_m and ver_m:
        pkg, ver = pkg_m.group(1), ver_m.group(1)
        pv = f"{pkg}:v{ver}"
        if pv in EXTRA_PACKAGE_MANIFESTS and (root / EXTRA_PACKAGE_MANIFESTS[pv]).is_file():
            return EXTRA_PACKAGE_MANIFESTS[pv]
        if pkg in VERSIONED_LATER:
            man = VERSIONED_LATER[pkg][1].as_posix()
            if man != record_rel and (root / man).is_file():
                return man
    for text in (record_text, agg_body):
        for rel in MANIFEST_REF_RE.findall(text):
            clean = rel.rstrip(".,;:)")
            full = f".syzygy/governance/{clean}"
            if (root / full).is_file():
                return full
    return None


def _extract_review_raws(
    root: pathlib.Path,
    record_text: str,
    agg_body: str,
) -> list[dict[str, str]]:
    seen: dict[str, str] = {}
    for text in (record_text, agg_body):
        for rel in RAW_REF_RE.findall(text):
            clean = rel.rstrip(".,;:)")
            if clean not in seen and (root / clean).is_file():
                seen[clean] = sha256_file(root / clean)
    return [{"path": p, "sha256": seen[p]} for p in sorted(seen)]


def _extract_subjects(
    root: pathlib.Path,
    record_rel: str | None,
    record_text: str,
    manifest_rel: str | None,
) -> list[dict[str, str]]:
    """Extract ordered, deduplicated ``(path, sha256)`` subjects bound by one act."""
    subjects: dict[str, str] = {}

    # 1. Special case: D10 two-section manifest binds its immutable [package]
    #    rows (including all proposed/ bytes); live post-D10 target coverage is
    #    checked by record_d10_act.py / d10_supersession.py.
    if manifest_rel == D10_MANIFEST:
        pkg_rows, _base = parse_d10_manifest((root / manifest_rel).read_text(encoding="utf-8"))
        for rel, sha in sorted(pkg_rows.items()):
            subjects[rel] = sha
        return [{"path": p, "sha256": subjects[p]} for p in sorted(subjects)]

    # 2. Special case: JSON manifests (launch-gate v2.5, polaris understanding,
    #    cap1-trusted-bootstrap-consent review-4-subject.json).
    if manifest_rel and manifest_rel.endswith(".json"):
        data = json.loads((root / manifest_rel).read_text(encoding="utf-8"))
        if "install_subjects" in data:
            for item in data.get("install_subjects", ()):
                if item.get("kind") != "normative successor":
                    continue
                p = item.get("source")
                sha = item.get("sha256")
                if isinstance(p, str) and isinstance(sha, str):
                    subjects[p] = sha
        elif "artifacts" in data:
            for item in data.get("artifacts", ()):
                p = item.get("path")
                sha = item.get("sha256")
                if isinstance(p, str) and isinstance(sha, str):
                    subjects[p] = sha
        elif manifest_rel.endswith("review-4-subject.json"):
            # Pre-apply review subject JSON; the applied adopted directory lives at
            # openspec/changes/cap1-trusted-bootstrap-consent/ (bound by tag
            # cap1-trusted-bootstrap-consent-v1.0, including generated ADOPTION.md).
            change_dir = root / "openspec/changes/cap1-trusted-bootstrap-consent"
            for p in sorted(change_dir.rglob("*")):
                if p.is_file():
                    rel_p = p.relative_to(root).as_posix()
                    subjects[rel_p] = sha256_file(p)
        return [{"path": p, "sha256": subjects[p]} for p in sorted(subjects)]

    # 3. Single-subject effect acts declaring Artifact identity + Exact digest (SHA-256).
    art_m = ARTIFACT_ID_RE.search(record_text)
    dig_m = EXACT_DIGEST_RE.search(record_text)
    if art_m and dig_m:
        subjects[art_m.group(1)] = dig_m.group(1)
        return [{"path": p, "sha256": subjects[p]} for p in sorted(subjects)]

    # 4. Versioned registry-entry sign-offs declaring Installed entry SHA-256.
    pkg_m = PACKAGE_LINE_RE.search(record_text)
    inst_m = INSTALLED_SHA_RE.search(record_text)
    if pkg_m and inst_m and pkg_m.group(1) in INSTALLED_ENTRY_PATHS:
        subjects[INSTALLED_ENTRY_PATHS[pkg_m.group(1)]] = inst_m.group(1)
        return [{"path": p, "sha256": subjects[p]} for p in sorted(subjects)]

    # 5. Plain manifest text file (sha256  path rows).
    if manifest_rel is not None:
        man_text = (root / manifest_rel).read_text(encoding="utf-8")
        for sha, raw_path in parse_manifest_rows(man_text):
            if ANNOTATION_RE.search(raw_path):
                continue
            if VARIANT_RE.match(raw_path):
                continue
            if raw_path.startswith("rfcs/"):
                subjects[f".syzygy/governance/contracts/{raw_path}"] = sha
                subjects[f"{CANDIDATES_REL}/{raw_path}"] = sha
            else:
                subjects[raw_path] = sha
        if subjects:
            return [{"path": p, "sha256": subjects[p]} for p in sorted(subjects)]

    # 6. Inline sha256  path rows (e.g. CAP1 adoption, POC governing-intent).
    prefix = INLINE_SUBJECT_PREFIX.get(record_rel or "", "")
    for sha, raw_path in parse_manifest_rows(record_text):
        if not ANNOTATION_RE.search(raw_path) and not VARIANT_RE.match(raw_path):
            full = raw_path if raw_path.startswith((".syzygy/", "openspec/", "docs/", "scripts/")) else prefix + raw_path
            subjects[full] = sha
    if subjects:
        return [{"path": p, "sha256": subjects[p]} for p in sorted(subjects)]

    # 7. Inline Markdown subject tables (| `path` | `sha` | or | `path` | `pred` | `succ` |).
    for path_s, _pred, succ in TABLE_3COL_RE.findall(record_text):
        full = path_s if path_s.startswith((".syzygy/", "openspec/", "docs/", "scripts/")) else prefix + path_s
        subjects[full] = succ
    if not subjects:
        for path_s, sha in TABLE_2COL_RE.findall(record_text):
            full = path_s if path_s.startswith((".syzygy/", "openspec/", "docs/", "scripts/")) else prefix + path_s
            subjects[full] = sha
    if subjects:
        return [{"path": p, "sha256": subjects[p]} for p in sorted(subjects)]

    # 8. Dedicated adoption record naming Subject SHA-256 (narrative profile).
    subj_m = SUBJECT_SHA_RE.search(record_text)
    if subj_m and record_rel and "NARRATIVE-PROFILE" in record_rel:
        subjects[
            "openspec/changes/polaris-non-governed-narrative-profile/"
            "specs/polaris-generation/spec.md"
        ] = subj_m.group(1)
    return [{"path": p, "sha256": subjects[p]} for p in sorted(subjects)]


def _is_polaris_v1_archived(root: pathlib.Path, path: str) -> str | None:
    """Return the archive path under openspec/changes/archive/polaris-v1/ if present."""
    if not path.startswith("openspec/changes/"):
        return None
    rest = path[len("openspec/changes/"):]
    cand = f"openspec/changes/archive/polaris-v1/{rest}"
    if (root / cand).is_file():
        return cand
    return None


def _is_d10_amended_subject(path: str) -> bool:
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


def build_ledger(root: pathlib.Path = ROOT) -> dict[str, object]:
    """Derive the complete performed-act ledger from repository files."""
    agg_text = (root / AGGREGATE_REL).read_text(encoding="utf-8")
    blocks = parse_aggregate_blocks(agg_text)
    dedicated = discover_dedicated_records(root)
    dedicated_set = set(dedicated)

    entries: list[dict[str, object]] = []
    seen_records: set[str] = set()
    used_ids: set[str] = set()

    def unique_id(base: str) -> str:
        ident = _slug(base)
        if ident not in used_ids:
            used_ids.add(ident)
            return ident
        n = 2
        while f"{ident}-{n}" in used_ids:
            n += 1
        used_ids.add(f"{ident}-{n}")
        return f"{ident}-{n}"

    # 1. All 72 blocks from ACCEPTANCE-ACT-RECORD.md in exact append-only order.
    for order_idx, block in enumerate(blocks, 1):
        rec_rel = _resolve_block_record(block, dedicated_set)
        if rec_rel and rec_rel in dedicated_set:
            seen_records.add(rec_rel)
        rec_text = (root / rec_rel).read_text(encoding="utf-8") if rec_rel and (root / rec_rel).is_file() else ""
        agg_body = str(block["body"])
        entry_id = unique_id(
            pathlib.Path(rec_rel).stem
            if rec_rel and rec_rel in dedicated_set
            else str(block["key"])
        )
        manifest_rel = AGGREGATE_MANIFEST_MAP.get(str(block["key"])) or _extract_manifest(
            root, rec_rel, rec_text, agg_body
        )
        review_raws = _extract_review_raws(root, rec_text, agg_body)
        subjects = _extract_subjects(root, rec_rel, rec_text, manifest_rel)

        agg_obj: dict[str, object]
        if block["kind"] == "marker":
            agg_obj = {
                "kind": "marker",
                "start_marker": block["start_marker"],
                "end_marker": block["end_marker"],
                "sha256": block["sha256"],
            }
        else:
            agg_obj = {
                "kind": "heading",
                "heading": block["heading"],
                "sha256": block["sha256"],
            }

        entry: dict[str, object] = {
            "id": entry_id,
            "order": order_idx,
            "record": (
                {"path": rec_rel, "sha256": sha256_file(root / rec_rel)}
                if rec_rel and (root / rec_rel).is_file()
                else None
            ),
            "aggregate_block": agg_obj,
            "manifest": (
                {"path": manifest_rel, "sha256": sha256_file(root / manifest_rel)}
                if manifest_rel
                else None
            ),
            "review_raws": review_raws,
            "subjects": subjects,
            "superseded_by": [],
        }
        entries.append(entry)

    # 2. Dedicated records that have no block in ACCEPTANCE-ACT-RECORD.md.
    remaining = sorted(dedicated_set - seen_records)
    for rec_rel in remaining:
        rec_text = (root / rec_rel).read_text(encoding="utf-8")
        entry_id = unique_id(pathlib.Path(rec_rel).stem)
        manifest_rel = _extract_manifest(root, rec_rel, rec_text, "")
        review_raws = _extract_review_raws(root, rec_text, "")
        subjects = _extract_subjects(root, rec_rel, rec_text, manifest_rel)
        # Estimate chronological order from Date line so early dedicated-only acts
        # (like CAP1/POC/PWB initial signoffs) sort before later successors.
        date_m = DATE_LINE_RE.search(rec_text)
        entries.append({
            "id": entry_id,
            "order": 0 if (date_m and date_m.group(1) < "2026-09-02") else len(entries) + 1,
            "record": {"path": rec_rel, "sha256": sha256_file(root / rec_rel)},
            "aggregate_block": None,
            "manifest": (
                {"path": manifest_rel, "sha256": sha256_file(root / manifest_rel)}
                if manifest_rel
                else None
            ),
            "review_raws": review_raws,
            "subjects": subjects,
            "superseded_by": [],
        })

    # 3. Historical Capability 1 launch-gate administration record (subsumes
    #    launch_gate_results.py --selftest).
    lg_subjects = [
        {"path": p, "sha256": sha256_file(root / p)}
        for p in HISTORICAL_LAUNCH_GATE_SUBJECTS
        if (root / p).is_file()
    ]
    entries.append({
        "id": unique_id("launch-gate-administration-2026-08-18-capability-1"),
        "order": 0,
        "record": {
            "path": HISTORICAL_LAUNCH_GATE_SUBJECTS[0],
            "sha256": sha256_file(root / HISTORICAL_LAUNCH_GATE_SUBJECTS[0]),
        },
        "aggregate_block": None,
        "manifest": None,
        "review_raws": [],
        "subjects": lg_subjects,
        "superseded_by": [],
    })

    # 4. Resolve subject dispositions and exact superseded_by chains.
    # Build ordered index of every entry that declares each subject path.
    # Use a deterministic chronological order: order field, then id.
    entries.sort(key=lambda e: (int(e["order"]), str(e["id"])))
    for idx, e in enumerate(entries, 1):
        e["order"] = idx

    path_owners: dict[str, list[tuple[int, str, str]]] = {}
    for idx, e in enumerate(entries):
        for s in e["subjects"]:  # type: ignore[union-attr]
            path_owners.setdefault(s["path"], []).append((idx, str(e["id"]), s["sha256"]))

    for idx, e in enumerate(entries):
        sup_ids: set[str] = set()
        new_subjects: list[dict[str, str]] = []
        for s in e["subjects"]:  # type: ignore[union-attr]
            p = s["path"]
            sha = s["sha256"]
            disk = root / p
            if disk.is_file() and sha256_file(disk) == sha:
                new_subjects.append({"path": p, "sha256": sha, "disposition": "current"})
                continue

            # Find later entries declaring the same subject path.
            later = [
                (l_idx, l_id, l_sha)
                for l_idx, l_id, l_sha in path_owners.get(p, ())
                if l_idx > idx
            ]
            if later:
                # Link to the immediate next entry (or the matching current entry if earlier).
                next_id = later[0][1]
                sup_ids.add(next_id)
                new_subjects.append({"path": p, "sha256": sha, "disposition": "superseded"})
                continue

            # Latest performed act for this path; check post-D10 adoption or Polaris v1 archive.
            if disk.is_file() and _is_d10_amended_subject(p):
                new_subjects.append({"path": p, "sha256": sha, "disposition": "d10-adopted"})
                continue
            archived = _is_polaris_v1_archived(root, p)
            if archived is not None:
                new_subjects.append({
                    "path": p,
                    "sha256": sha,
                    "disposition": "archived-polaris-v1",
                    "archive_path": archived,
                })
                continue
            if p == "docs/design/POLARIS-GENERATOR-DELIVERY.md" or (
                not disk.is_file()
                and (
                    p.startswith("openspec/changes/polaris-")
                    or p.startswith(".syzygy/governance/declarations/adapter-registry/PUBLIC-GIT-SOURCE-ACQUISITION-")
                    or p.startswith(".syzygy/governance/contracts/candidates/public-repo-admission/instances/redis/EGRESS-")
                    or p.startswith("docs/polaris-generation/")
                )
            ):
                new_subjects.append({
                    "path": p,
                    "sha256": sha,
                    "disposition": "archived-polaris-v1",
                })
                continue
            raise ValueError(
                f"unclassified subject drift for entry {e['id']!r}: {p} "
                f"(expected {sha[:12]}, disk={'present' if disk.is_file() else 'absent'})"
            )

        e["subjects"] = new_subjects
        e["superseded_by"] = sorted(sup_ids)

    return {
        "schema": "syzygy-frozen-act-ledger/1",
        "note": "Derived record generated by scripts/build_act_ledger.py; never authority.",
        "aggregate_record": AGGREGATE_REL,
        "entry_count": len(entries),
        "aggregate_block_count": sum(1 for e in entries if e["aggregate_block"] is not None),
        "dedicated_record_count": sum(
            1 for e in entries if e["record"] is not None and str(e["record"]["path"]).startswith(DECISIONS_REL + "/")
        ),
        "entries": entries,
    }


def render_ledger(root: pathlib.Path = ROOT) -> str:
    return json.dumps(build_ledger(root), indent=2, sort_keys=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="Fail if act_ledger.json drifts from regeneration.")
    args = parser.parse_args(argv)

    rendered = render_ledger(ROOT)
    out = ROOT / LEDGER_REL
    if args.check:
        if not out.is_file():
            print(f"FAIL  {LEDGER_REL} is absent")
            return 1
        if out.read_text(encoding="utf-8") != rendered:
            print(f"FAIL  {LEDGER_REL} differs from regeneration (run python3 scripts/build_act_ledger.py)")
            return 1
        data = json.loads(rendered)
        print(
            f"OK    {LEDGER_REL} matches regeneration "
            f"({data['entry_count']} entries, {data['aggregate_block_count']} aggregate blocks)"
        )
        return 0
    out.write_text(rendered, encoding="utf-8")
    data = json.loads(rendered)
    print(
        f"wrote {LEDGER_REL}: {data['entry_count']} entries, "
        f"{data['aggregate_block_count']} aggregate blocks"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
