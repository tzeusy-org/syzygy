"""Descriptor-driven governance act recorder (GT-6 / syzygy-bpyt.3.2).

Supports both historical governance record families through one stdlib-only,
Python 3.10+ engine driven by JSON descriptors under
``scripts/syzygy_gov/act_descriptors/``:

1. **Version-tagged sign-offs** (``versioned-signoffs.json``) — Scope A sign-offs
   rendering ``decisions/<STEM>-SIGNOFF-v<M.m>.md``, one marked block in
   ``ACCEPTANCE-ACT-RECORD.md``, and a derived act-ledger row.
2. **Phrase/digest-bound owner acts** (``phrase-acts.json``) — rendering
   ``decisions/<STEM>-ACT.md``, one marker- or heading-delimited block in
   ``ACCEPTANCE-ACT-RECORD.md``, and a derived act-ledger row.

On ``--check``, every variable slot (date, UTC instant, owner selection quote or
phrase digest, review metadata, options, applied rows) is read from the committed
record itself — no owner-question literal is ever passed on a CLI or battery line.

Review head-binding rule: a recorder binds a review raw by the digest carried in
the raw's first four non-blank lines (six non-blank lines for a two-package head),
never by ``Reviewed commit`` (which is provenance only).
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping, Sequence
import contextlib
import dataclasses
from dataclasses import dataclass
import datetime
import importlib
import importlib.util
import io
import json
import pathlib
import re
import subprocess
import sys
import tempfile
from typing import Any, Callable

from syzygy_gov.digest import sha256_file, sha256_hex, sha256_text
from syzygy_gov.gitio import run_git
from syzygy_gov.manifest import (
    D10_MANIFEST,
    DISPOSITION_FINDING_FORMS,
    FINDING_BOLD_RE,
    RAW_FINDING_FORMS,
    ROW_RE,
    VERSIONED_LATER,
    classify_ledger_subject,
    expand_manifest_subject_rows,
    finding_number_set,
    parse_d10_manifest,
    parse_manifest_rows,
    raw_findings_section,
    rows_hash_tree,
    strip_fenced_code,
)
from syzygy_gov.patch import (
    patch_files as _patch_files,
    patch_package_apply,
    patch_package_findings,
)

ROOT = pathlib.Path(__file__).resolve().parents[2]
DESCRIPTORS_DIR = pathlib.Path(__file__).resolve().parent / "act_descriptors"
VERSIONED_CATALOG_PATH = DESCRIPTORS_DIR / "versioned-signoffs.json"
PHRASE_CATALOG_PATH = DESCRIPTORS_DIR / "phrase-acts.json"
ACT_LEDGER_REL = pathlib.Path("scripts/syzygy_gov/act_ledger.json")
CATALOG_SCHEMA = "syzygy-act-descriptor-catalog/1"

DECISIONS = pathlib.Path(".syzygy/governance/decisions")
AGGREGATE_REL = DECISIONS / "ACCEPTANCE-ACT-RECORD.md"
DIRECTION_REL = DECISIONS / "OWNER-DIRECTION-VERSIONED-SIGNOFF-SCOPE-A-2026-10-02.md"
POC_EXTENSION_REL = DECISIONS / "OWNER-DIRECTION-SCOPE-A-POC-AMENDMENTS-2026-10-14.md"
CAP1_CONSENT_EXTENSION_REL = (
    DECISIONS / "OWNER-DIRECTION-SCOPE-A-CAP1-TRUSTED-BOOTSTRAP-CONSENT-2026-10-15.md"
)
CANDIDATES = pathlib.Path(".syzygy/governance/contracts/candidates")

VERSION_RE = re.compile(r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
INSTANT_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
HEX64_RE = re.compile(r"[0-9a-f]{64}")
HEX64_EXACT_RE = re.compile(r"^[0-9a-f]{64}$")
COMMIT_LINE_RE = re.compile(r"^Reviewed commit: ([0-9a-f]{40})$")
MANIFEST_LINE_RE = re.compile(r"^Manifest SHA-256: [0-9a-f]{64}$")
MANIFEST_DIGEST_RE = re.compile(r"^Manifest SHA-256: ([0-9a-f]{64})$")
PACKAGE_DIGEST_RE = re.compile(r"^Package digest: ([0-9a-f]{64})$")
VERDICT_LINE_RE = re.compile(r"^Verdict:\s*(.*?)\s*$")
VERDICTS = ("CONFIRM", "CONFIRM WITH EXCEPTIONS")
SEVERITY_RE = re.compile(
    r"^\*\*Finding (\d+) [—–-] [^\n]*?\*\*\s*\((blocking|revise|note)(?![A-Za-z])([^)\n]*)\)",
    re.MULTILINE,
)
FINDING_OPENER_RE = re.compile(
    r"^[ \t]{0,3}(?:(?:#{1,6}|[-*+]|\d+[.)])[ \t]+|>[ \t]*)*[*_`\[]*[ \t]*"
    r"(?:Finding[ \t]+#?\d+|F\d+)[*_`\]]*[ \t]*(?:[—–\-:.(\[]|$)",
    re.IGNORECASE,
)
SEVERITY_TAG_RE = re.compile(
    r"(?:[(\[][ \t]*|severity[ \t]*[:=][ \t]*)[*_`]*[ \t]*(?:blocking|revise)(?![A-Za-z])",
    re.IGNORECASE,
)
QUALIFIER_CLAUSES = (
    "for the owner",
    "for the owner's view",
    "reported for the owner",
    "not resolved",
    "editorial",
)
LABELLED_MANIFEST_RE = re.compile(r"^([A-Z][A-Z0-9]*) manifest SHA-256: ([0-9a-f]{64})$")
LABELLED_VERDICT_RE = re.compile(r"^([A-Z][A-Z0-9]*) verdict:\s*(.*?)\s*$")
HEAD_KEYWORD_RE = re.compile(r"verdict|sha-?256|digest", re.IGNORECASE)
TWO_PACKAGE_HEAD_LINES = 6
SIBLING_RECORD_RE = re.compile(r"(^|/)ROUND-\d+-DISPOSITIONS\.md$")
FINDINGS_HEADING = "## Findings"
SCOPE_A_EXTENSION = "Extend Scope A"

DIRECTION_NOTE = (
    "Signed under `" + DIRECTION_REL.as_posix() + "`: the owner's selection of "
    "an option naming this package and version is the sign-off; no phrase or "
    "digest argument exists."
)
RECORDED_RE = re.compile(r"^Recorded at \(UTC\): (\S+)$", re.MULTILINE)
INSTALLED_SHA_LINE_RE = re.compile(r"^Installed entry SHA-256: ([0-9a-f]{64})$", re.MULTILINE)
SCOPE_FIXED = "the entry's own subject and read authority, nothing wider"
SUPERSESSION_FIXED = "supersedes nothing; revoked only by a later\nexact owner act naming it"

FENCED_PHRASE_RE = re.compile(r"```text\n([^:\n]+): ([0-9a-f]{64})\n```")
EXACT_DIGEST_HEADER_RE = re.compile(r"^Exact digest \(SHA-256\): `([0-9a-f]{64})`$", re.MULTILINE)
VARIANT_ANNOTATION_RE = re.compile(r"^(.+?)\s+\[variant:\s*([^\]]+)\]$")

POC_CHANGE = pathlib.Path("openspec/changes/three-surface-poc-experience")
POC_SPEC = POC_CHANGE / "specs/three-surface-poc-experience/spec.md"
POC_GOVERNING = POC_CHANGE / "GOVERNING-DEPENDENCIES.md"
POC_SUBJECTS = tuple(sorted((
    POC_CHANGE / ".openspec.yaml",
    POC_CHANGE / "CONTRACT-COVERAGE.md",
    POC_GOVERNING,
    POC_CHANGE / "design.md",
    POC_CHANGE / "proposal.md",
    POC_SPEC,
), key=lambda path: path.as_posix()))

_VERSIONED_ENTRY_KEYS = frozenset({
    "entry_key", "key", "title", "kind", "candidate", "record_stem", "builder",
    "also", "subject", "installed", "options", "head_label", "extension",
    "review_alias", "record_note", "package_digest", "applied_subjects",
    "findings_end", "record_scope", "record_supersession", "record_does_not",
    "record_aggregate_scope",
})
_BUILDER_ADAPTER_KEYS: dict[str, frozenset[str]] = {
    "legacy_manifest": frozenset({"adapter", "module"}),
    "tuple_manifest": frozenset({"adapter", "module", "manifest_attr"}),
    "package_obj": frozenset({"adapter", "module", "engine_attr"}),
    "amendment_obj": frozenset({"adapter", "module"}),
    "root_builder": frozenset({
        "adapter", "module", "has_subject_bytes", "has_options_apply",
        "replaced_base_module",
    }),
    "bare_patch_package": frozenset({
        "adapter", "dep_module", "proposed_dir", "record_path",
        "spec_path", "governing_path",
    }),
    "p115_reference": frozenset({"adapter", "module"}),
}

_PHRASE_ENTRY_KEYS = frozenset({
    "key", "title", "record_path", "layout", "phrase_prefix", "digest_source",
    "manifest_path", "ledger_manifest", "digest_target", "digest_variant",
    "has_date", "has_instant", "instant_label", "has_exact_digest_header",
    "headers", "phrase_intro", "body_paragraphs", "sections", "aggregate",
    "review", "tag",
})
_PHRASE_AGGREGATE_KEYS = frozenset({"kind", "marker", "heading", "body"})
_PHRASE_REVIEW_KEYS = frozenset({
    "path", "disposition", "disposition_mode", "require_commit",
    "validate_findings", "bind_target",
})
_PHRASE_SECTION_KEYS = frozenset({"heading", "kind", "body", "intro", "outro"})


# ---------------------------------------------------------------------------
# Shared module & git helpers
# ---------------------------------------------------------------------------

def _module(name: str):
    scripts_dir = str(pathlib.Path(__file__).resolve().parents[1])
    if scripts_dir not in sys.path:
        sys.path.insert(0, scripts_dir)
    return importlib.import_module(name)


def _git(root: pathlib.Path, *args: str) -> subprocess.CompletedProcess:
    return run_git(root, *args, text=True)


def _later_package_guard(root: pathlib.Path, package: str) -> bool:
    if package == "three-surface-poc-governedby-reference-amendment":
        return bool(_module("prepare_three_surface_poc_governedby_reference_recording").is_signed(root))
    return True


def _rows_hash_tree(root: pathlib.Path, manifest: pathlib.Path) -> bool:
    return rows_hash_tree(root, manifest, package_guard=_later_package_guard)


def patch_package_applied(root: pathlib.Path, proposed: pathlib.Path,
                          record: pathlib.Path) -> bool:
    """Before its record exists, every patch reverses over the tree; after,
    every row the record carries hashes the tree (or a later sign-off's row
    re-patched it, as for a manifest)."""
    if (root / record).is_file():
        return _rows_hash_tree(root, record)
    patches = _patch_files(root / proposed)
    return bool(patches) and all(
        subprocess.run(
            ["git", "apply", "-R", "--check", "--whitespace=nowarn", str(patch)],
            cwd=root, capture_output=True,
        ).returncode == 0
        for patch in patches
    )


def _d10_applied_superseded(root: pathlib.Path, pkg: "Package") -> bool:
    """True when D10 is recorded in ``root`` so prior applied-tree locks yield."""
    helper = pathlib.Path(__file__).resolve().parents[1] / "d10_supersession.py"
    if not helper.is_file():
        return False
    spec = importlib.util.spec_from_file_location("d10_supersession", helper)
    if spec is None or spec.loader is None:
        return False
    d10 = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(d10)
    return bool(d10.superseded(
        f"record_versioned_signoff.py --check {pkg.key}: applied-tree comparison", root
    ))


# ---------------------------------------------------------------------------
# Shared review head-binding & findings validation
# ---------------------------------------------------------------------------

def _verdict_allowed(verdict: str) -> str:
    if verdict not in VERDICTS:
        raise ValueError(
            f"review verdict {verdict!r} is not CONFIRM or CONFIRM WITH EXCEPTIONS"
        )
    return verdict


def parse_two_package_head(head: list[str], label: str | None) -> tuple[str, str, str]:
    """(commit, verdict, manifest digest) for ``label`` from a two-package head."""
    commits = [m.group(1) for line in head if (m := COMMIT_LINE_RE.fullmatch(line))]
    if len(commits) != 1:
        raise ValueError("review head does not carry exactly one `Reviewed commit:` line")
    if any(MANIFEST_LINE_RE.fullmatch(line) or VERDICT_LINE_RE.fullmatch(line) for line in head):
        raise ValueError(
            "two-package review head also carries an unlabelled "
            "`Manifest SHA-256:` or `Verdict:` line; ambiguous"
        )
    manifests: dict[str, list[str]] = {}
    verdicts: dict[str, list[str]] = {}
    for line in head:
        if (m := LABELLED_MANIFEST_RE.fullmatch(line)):
            manifests.setdefault(m.group(1), []).append(m.group(2))
        elif (m := LABELLED_VERDICT_RE.fullmatch(line)):
            verdicts.setdefault(m.group(1), []).append(m.group(2))
        elif not line.startswith("#") and HEAD_KEYWORD_RE.search(line):
            raise ValueError(
                f"two-package review head line {line!r} names a verdict or "
                "a digest in no labelled form; ambiguous"
            )
    if set(manifests) != set(verdicts):
        raise ValueError(
            f"two-package review head labels its manifests {sorted(manifests)} "
            f"and its verdicts {sorted(verdicts)}; each label needs both"
        )
    if len(manifests) != 2:
        raise ValueError(f"two-package review head carries {len(manifests)} labels, not 2")
    repeated = sorted(k for k in manifests if len(manifests[k]) != 1 or len(verdicts[k]) != 1)
    if repeated:
        raise ValueError(f"two-package review head repeats the lines of label(s) {repeated}")
    if label is None:
        raise ValueError(
            "a two-package review head binds a package only by its declared "
            "head label, and this package declares none"
        )
    if label not in manifests:
        raise ValueError(
            f"two-package review head carries no `{label}` lines (labels: {sorted(manifests)})"
        )
    return commits[0], _verdict_allowed(verdicts[label][0]), manifests[label][0]


def parse_head_form(review: str, label: str | None = None) -> tuple[str, str, str, str]:
    """(reviewed commit, verdict, head digest, form) from the raw's head lines."""
    lines = [line for line in review.splitlines() if line.strip()]
    if any(LABELLED_MANIFEST_RE.fullmatch(line) for line in lines[:TWO_PACKAGE_HEAD_LINES]):
        return (*parse_two_package_head(lines[:TWO_PACKAGE_HEAD_LINES], label), "two-package")
    head = lines[:4]
    commits = [m.group(1) for line in head if (m := COMMIT_LINE_RE.fullmatch(line))]
    manifests = [m.group(1) for line in head if (m := MANIFEST_DIGEST_RE.fullmatch(line))]
    packages = [m.group(1) for line in head if (m := PACKAGE_DIGEST_RE.fullmatch(line))]
    verdicts = [m.group(1) for line in head if (m := VERDICT_LINE_RE.fullmatch(line))]
    if len(commits) != 1:
        raise ValueError("review head does not carry exactly one `Reviewed commit:` line")
    if manifests and packages:
        raise ValueError(
            "review head carries both a `Manifest SHA-256:` and a `Package digest:` line; ambiguous"
        )
    if len(packages) > 1:
        raise ValueError("review head does not carry exactly one `Package digest:` line")
    if not packages and len(manifests) != 1:
        raise ValueError("review head does not carry exactly one `Manifest SHA-256:` line")
    if len(verdicts) != 1:
        raise ValueError("review head does not carry exactly one `Verdict:` line")
    if packages:
        return commits[0], _verdict_allowed(verdicts[0]), packages[0], "package"
    return commits[0], _verdict_allowed(verdicts[0]), manifests[0], "manifest"


def parse_head(review: str, label: str | None = None) -> tuple[str, str, str]:
    """(reviewed commit, verdict, head digest); see ``parse_head_form``."""
    return parse_head_form(review, label)[:3]


def parse_phrase_review_head(
    review: str, *, require_commit: bool = True
) -> tuple[str | None, str, str]:
    """Parse the first four non-blank lines of a phrase-act review raw.

    Always binds ``Manifest SHA-256: <64 hex>`` and ``Verdict:`` in the first
    four non-blank lines; requires ``Reviewed commit: <40 hex>`` when
    ``require_commit`` is true.
    """
    if require_commit:
        commit, verdict, digest, form = parse_head_form(review)
        if form != "manifest":
            raise ValueError("phrase-act review head must carry `Manifest SHA-256:`")
        return commit, verdict, digest
    head = [line for line in review.splitlines() if line.strip()][:4]
    manifests = [m.group(1) for line in head if (m := MANIFEST_DIGEST_RE.fullmatch(line))]
    verdicts = [m.group(1) for line in head if (m := VERDICT_LINE_RE.fullmatch(line))]
    if len(manifests) != 1:
        raise ValueError("review head does not carry exactly one `Manifest SHA-256:` line")
    if len(verdicts) != 1:
        raise ValueError("review head does not carry exactly one `Verdict:` line")
    return None, _verdict_allowed(verdicts[0]), manifests[0]


def qualifier_allowed(qualifier: str) -> bool:
    """True for no qualifier, or one whose every clause is in ``QUALIFIER_CLAUSES``."""
    if not qualifier.strip():
        return True
    if qualifier[0] not in ",:":
        return False
    clauses = [c.strip().replace("\u2019", "'") for c in qualifier[1:].split(",")]
    return all(c in QUALIFIER_CLAUSES for c in clauses)


def unconsumed_finding_marks(section: str) -> list[str]:
    """Lines of a fence-stripped findings section not consumed by ``SEVERITY_RE``."""
    left = SEVERITY_RE.sub(lambda m: " " * len(m.group(0)), section)
    return [
        line.strip()
        for line in left.splitlines()
        if FINDING_OPENER_RE.match(line) or SEVERITY_TAG_RE.search(line)
    ]


def split_recap(section: str, findings_end: str | None) -> str:
    """The findings section before a declared prior-round recap opener."""
    if findings_end is None:
        return section
    lines = section.splitlines(keepends=True)
    starts = [i for i, line in enumerate(lines) if line.startswith(findings_end)]
    if len(starts) != 1:
        raise ValueError(
            f"declared recap opener {findings_end!r} opens {len(starts)} lines "
            "of the findings section, not exactly one"
        )
    head, recap = "".join(lines[:starts[0]]), "".join(lines[starts[0]:])
    marks = [
        line.strip()
        for line in recap.splitlines()
        if SEVERITY_RE.match(line)
        or FINDING_BOLD_RE.match(line)
        or FINDING_OPENER_RE.match(line)
        or SEVERITY_TAG_RE.search(line)
    ]
    if marks:
        raise ValueError(
            f"the declared recap carries a finding or a blocking/revise severity: {marks[:3]}"
        )
    return head


def review_findings(review: str, findings_end: str | None = None) -> dict[int, str]:
    section = split_recap(raw_findings_section(review, FINDINGS_HEADING), findings_end)
    numbers = finding_number_set(
        section, label="review findings", forms=RAW_FINDING_FORMS
    )
    severities: dict[int, str] = {}
    for n, sev, qualifier in SEVERITY_RE.findall(section):
        if sev == "note" and not qualifier_allowed(qualifier):
            raise ValueError(
                f"review finding {n} is tagged ({sev}{qualifier}); a note "
                f"qualifier other than {list(QUALIFIER_CLAUSES)} is ambiguous"
            )
        severities[int(n)] = sev
    unclassified = sorted(numbers - set(severities))
    if unclassified:
        raise ValueError(
            f"review findings {unclassified} carry no (blocking|revise|note) severity"
        )
    unread = unconsumed_finding_marks(section)
    if unread:
        raise ValueError(
            f"review findings section carries a finding or a blocking/revise "
            f"severity in a form the classifier does not read: {unread[:3]}; "
            "only `**Finding N — title** (severity)` at a line start counts"
        )
    return {n: severities[n] for n in numbers}


def validate_disposition(
    root: pathlib.Path,
    review_rel: str,
    disposition_rel: str | None,
    findings: dict[int, str],
) -> None:
    if not disposition_rel:
        raise ValueError(
            "CONFIRM WITH EXCEPTIONS needs --disposition: a record "
            "beside the package that dispositions every note"
        )
    path = root / disposition_rel
    if not path.is_file():
        raise ValueError(f"missing disposition record: {disposition_rel}")
    text = path.read_text(encoding="utf-8")
    if f"Reviewed record: {review_rel}" not in text.splitlines():
        raise ValueError(
            "disposition record does not name the reviewed raw on a `Reviewed record:` line"
        )
    actual = finding_number_set(
        text, label="disposition record", forms=DISPOSITION_FINDING_FORMS
    )
    if actual != set(findings):
        raise ValueError(
            f"disposition record findings {sorted(actual)} do not match "
            f"the review's {sorted(findings)}"
        )


def validate_review(
    root: pathlib.Path,
    review_rel: str,
    disposition_rel: str | None,
    label: str | None = None,
    findings_end: str | None = None,
) -> tuple[str, str]:
    path = root / review_rel
    if not path.is_file():
        raise ValueError(f"missing review raw: {review_rel}")
    review = path.read_text(encoding="utf-8")
    commit, verdict, _digest = parse_head(review, label)
    if verdict == "CONFIRM WITH EXCEPTIONS":
        findings = review_findings(review, findings_end)
        if not findings:
            raise ValueError(
                "CONFIRM WITH EXCEPTIONS carries no countable finding; "
                "a notes-only verdict with no note is a parse failure"
            )
        bad = {n: s for n, s in findings.items() if s != "note"}
        if bad:
            raise ValueError(
                f"review carries non-note findings {bad}; "
                "only a notes-only round clears the bytes"
            )
        validate_disposition(root, review_rel, disposition_rel, findings)
    else:
        bad = {n: s for n, s in review_findings(review, findings_end).items() if s != "note"}
        if bad:
            raise ValueError(
                f"CONFIRM review carries non-note findings {bad}; "
                "the verdict contradicts its own findings"
            )
    return commit, verdict


def names_token(review: str, name: str) -> bool:
    """True when ``name`` stands as a whole token outside any fenced code block."""
    token = re.compile(r"(?<![\w.-])" + re.escape(name) + r"(?![\w-]|\.\w)")
    return bool(token.search(strip_fenced_code(review)))


# ---------------------------------------------------------------------------
# Family A: Version-tagged sign-offs (descriptor-driven)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Package:
    """One version-tagged sign-off descriptor loaded from JSON or built in tests."""

    key: str
    title: str
    kind: str
    candidate: pathlib.Path
    record_stem: str
    check: Callable[[pathlib.Path], list[str]]
    apply: Callable[[pathlib.Path], int]
    applied: Callable[[pathlib.Path], bool]
    also: tuple[pathlib.Path, ...] = ()
    subject: pathlib.Path | None = None
    installed: pathlib.Path | None = None
    subject_bytes: Callable[[pathlib.Path], bytes] | None = None
    options: tuple[str, ...] = ()
    apply_with: Callable[[pathlib.Path, frozenset[str]], int] | None = None
    applied_options: Callable[[pathlib.Path], frozenset[str]] | None = None
    head_label: str | None = None
    extension: pathlib.Path | None = None
    review_alias: str | None = None
    record_note: str = ""
    package_digest: bool = False
    applied_subjects: tuple[pathlib.Path, ...] = ()
    findings_end: str | None = None
    record_scope: str | None = None
    record_supersession: str | None = None
    record_does_not: str | None = None
    record_aggregate_scope: str | None = None
    replaced_bytes: Callable[[pathlib.Path], bytes] | None = None


def _require_nonempty_str(obj: dict[str, Any], key: str, ctx: str) -> str:
    if key not in obj or not isinstance(obj[key], str) or not obj[key]:
        raise ValueError(f"{ctx}: missing or invalid non-empty string key {key!r}")
    return obj[key]


def _ledger_slug(value: str) -> str:
    """Slug rule matching scripts/build_act_ledger.py for act_ledger.json IDs."""
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def _build_hooks(
    entry_key: str,
    spec: dict[str, Any],
    applied_subjects: tuple[pathlib.Path, ...],
    p115_apply_fn: Callable[[pathlib.Path], int] | None = None,
) -> dict[str, Any]:
    if not isinstance(spec, dict) or "adapter" not in spec:
        raise ValueError(f"{entry_key}: builder must be an object with 'adapter'")
    adapter = spec["adapter"]
    if not isinstance(adapter, str) or adapter not in _BUILDER_ADAPTER_KEYS:
        raise ValueError(f"{entry_key}: unknown builder adapter {adapter!r}")
    extra = set(spec) - _BUILDER_ADAPTER_KEYS[adapter]
    if extra:
        raise ValueError(f"{entry_key}: unknown builder keys {sorted(extra)} for {adapter!r}")

    if adapter == "legacy_manifest":
        mod_name = _require_nonempty_str(spec, "module", f"{entry_key}.builder")
        return {
            "check": lambda root, m=mod_name: _module(m).check(),
            "apply": lambda root, m=mod_name: _module(m).apply(True),
            "applied": lambda root, m=mod_name: _rows_hash_tree(root, _module(m).MANIFEST_OUT),
        }

    if adapter == "tuple_manifest":
        mod_name = _require_nonempty_str(spec, "module", f"{entry_key}.builder")
        manifest_attr = _require_nonempty_str(spec, "manifest_attr", f"{entry_key}.builder")
        return {
            "check": lambda root, m=mod_name: _module(m).check()[0],
            "apply": lambda root, m=mod_name: _module(m).apply(True),
            "applied": lambda root, m=mod_name, a=manifest_attr: _rows_hash_tree(
                root, getattr(_module(m), a)
            ),
        }

    if adapter == "package_obj":
        mod_name = _require_nonempty_str(spec, "module", f"{entry_key}.builder")
        engine_attr = spec.get("engine_attr")
        if engine_attr is not None and (not isinstance(engine_attr, str) or not engine_attr):
            raise ValueError(f"{entry_key}.builder: engine_attr must be a non-empty string")

        def _eng(m=mod_name, e=engine_attr):
            mod = _module(m)
            return getattr(mod, e) if e else mod

        return {
            "check": lambda root, m=mod_name, e=engine_attr: _eng(m, e).check(_module(m).PACKAGE)[0],
            "apply": lambda root, m=mod_name, e=engine_attr: _eng(m, e).apply(_module(m).PACKAGE, True),
            "applied": lambda root, m=mod_name: _rows_hash_tree(root, _module(m).PACKAGE.manifest),
        }

    if adapter == "amendment_obj":
        mod_name = _require_nonempty_str(spec, "module", f"{entry_key}.builder")
        return {
            "check": lambda root, m=mod_name: _module(m).engine.check(_module(m).AMENDMENT)[0],
            "apply": lambda root, m=mod_name: _module(m).engine.apply(_module(m).AMENDMENT, True),
            "applied": lambda root, m=mod_name: _rows_hash_tree(
                root, _module(m).AMENDMENT.manifest_path
            ),
        }

    if adapter == "root_builder":
        mod_name = _require_nonempty_str(spec, "module", f"{entry_key}.builder")
        hooks: dict[str, Any] = {
            "check": lambda root, m=mod_name: _module(m).check(root),
            "apply": lambda root, m=mod_name: _module(m).apply(root),
            "applied": lambda root, m=mod_name: _module(m).applied(root),
        }
        for flag in ("has_subject_bytes", "has_options_apply"):
            if flag in spec and not isinstance(spec[flag], bool):
                raise ValueError(f"{entry_key}.builder: {flag} must be a boolean")
        if spec.get("has_subject_bytes"):
            hooks["subject_bytes"] = lambda root, m=mod_name: _module(m).subject_bytes(root)
        if spec.get("has_options_apply"):
            hooks["apply_with"] = lambda root, opts, m=mod_name: _module(m).apply(root, opts)
            hooks["applied_options"] = lambda root, m=mod_name: _module(m).state(root)[1]
        if "replaced_base_module" in spec and spec["replaced_base_module"] is not None:
            repl_mod = _require_nonempty_str(spec, "replaced_base_module", f"{entry_key}.builder")
            hooks["replaced_bytes"] = (
                lambda root, m=repl_mod: (root / _module(m).BASE).read_bytes()
            )
        return hooks

    if adapter == "bare_patch_package":
        dep_mod = _require_nonempty_str(spec, "dep_module", f"{entry_key}.builder")
        proposed = pathlib.Path(_require_nonempty_str(spec, "proposed_dir", f"{entry_key}.builder"))
        rec_path = pathlib.Path(_require_nonempty_str(spec, "record_path", f"{entry_key}.builder"))
        spec_path = pathlib.Path(_require_nonempty_str(spec, "spec_path", f"{entry_key}.builder"))
        gov_path = pathlib.Path(_require_nonempty_str(spec, "governing_path", f"{entry_key}.builder"))
        subjects = applied_subjects or POC_SUBJECTS

        def _findings(root, p=proposed, s=subjects, sp=spec_path, gp=gov_path, dm=dep_mod):
            return patch_package_findings(root, p, s, sp, gp, _module(dm).generate)

        return {
            "check": _findings,
            "apply": lambda root, p=proposed, fn=_findings: patch_package_apply(root, p, fn),
            "applied": lambda root, p=proposed, r=rec_path: patch_package_applied(root, p, r),
        }

    # p115_reference
    mod_name = _require_nonempty_str(spec, "module", f"{entry_key}.builder")

    def _default_p115_apply(root: pathlib.Path) -> int:
        return _module("record_versioned_signoff").p115_package_apply(root)

    return {
        "check": lambda root, m=mod_name: _module(m).recording_findings(root),
        "apply": p115_apply_fn or _default_p115_apply,
        "applied": lambda root, m=mod_name: _module(m).applied_rows_match(root),
    }


def load_versioned_signoffs(
    catalog_path: pathlib.Path = VERSIONED_CATALOG_PATH,
    *,
    p115_apply_fn: Callable[[pathlib.Path], int] | None = None,
) -> dict[str, Package]:
    """Load and validate all version-tagged sign-off descriptors from JSON."""
    raw = json.loads(catalog_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or raw.get("schema") != CATALOG_SCHEMA:
        raise ValueError(f"invalid catalog schema in {catalog_path}")
    if raw.get("kind") != "versioned_signoff":
        raise ValueError(f"expected kind 'versioned_signoff' in {catalog_path}")
    entries = raw.get("entries")
    if not isinstance(entries, list) or not entries:
        raise ValueError(f"catalog {catalog_path} has no entries")

    packages: dict[str, Package] = {}
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("versioned sign-off entry must be a JSON object")
        unknown = set(entry) - _VERSIONED_ENTRY_KEYS
        if unknown:
            raise ValueError(f"unknown keys in versioned sign-off descriptor: {sorted(unknown)}")
        for req in ("entry_key", "key", "title", "kind", "candidate", "record_stem", "builder"):
            if req not in entry:
                raise ValueError(f"versioned sign-off descriptor missing required key {req!r}")
        entry_key = str(entry["entry_key"])
        if entry_key in packages:
            raise ValueError(f"duplicate versioned sign-off entry_key {entry_key!r}")
        applied_subjects = tuple(pathlib.Path(p) for p in entry.get("applied_subjects", ()))
        hooks = _build_hooks(entry_key, entry["builder"], applied_subjects, p115_apply_fn)
        packages[entry_key] = Package(
            key=str(entry["key"]),
            title=str(entry["title"]),
            kind=str(entry["kind"]),
            candidate=pathlib.Path(entry["candidate"]),
            record_stem=str(entry["record_stem"]),
            check=hooks["check"],
            apply=hooks["apply"],
            applied=hooks["applied"],
            also=tuple(pathlib.Path(p) for p in entry.get("also", ())),
            subject=pathlib.Path(entry["subject"]) if entry.get("subject") else None,
            installed=pathlib.Path(entry["installed"]) if entry.get("installed") else None,
            subject_bytes=hooks.get("subject_bytes"),
            options=tuple(str(o) for o in entry.get("options", ())),
            apply_with=hooks.get("apply_with"),
            applied_options=hooks.get("applied_options"),
            head_label=entry.get("head_label"),
            extension=pathlib.Path(entry["extension"]) if entry.get("extension") else None,
            review_alias=entry.get("review_alias"),
            record_note=str(entry.get("record_note", "")),
            package_digest=bool(entry.get("package_digest", False)),
            applied_subjects=applied_subjects,
            findings_end=entry.get("findings_end"),
            record_scope=entry.get("record_scope"),
            record_supersession=entry.get("record_supersession"),
            record_does_not=entry.get("record_does_not"),
            record_aggregate_scope=entry.get("record_aggregate_scope"),
            replaced_bytes=hooks.get("replaced_bytes"),
        )
    return packages


def package_for(packages: dict[str, Package], key: str, version: str) -> Package | None:
    """The entry for ``key`` at ``version``: ``key@version`` else ``key``."""
    return packages.get(f"{key}@{version}") or packages.get(key)


def tag_for(pkg: Package, version: str) -> str:
    return f"{pkg.key}-v{version}"


def record_rel(pkg: Package, version: str) -> pathlib.Path:
    return DECISIONS / f"{pkg.record_stem}-SIGNOFF-v{version}.md"


def block_markers(pkg: Package, version: str) -> tuple[str, str]:
    return (
        f"<!-- versioned-signoff:{pkg.key}:v{version} -->",
        f"<!-- /versioned-signoff:{pkg.key}:v{version} -->",
    )


def recorded_versions(root: pathlib.Path, pkg: Package) -> list[tuple[int, int]]:
    found = []
    for path in (root / DECISIONS).glob(f"{pkg.record_stem}-SIGNOFF-v*.md"):
        m = re.fullmatch(
            rf"{re.escape(pkg.record_stem)}-SIGNOFF-v(\d+)\.(\d+)\.md", path.name
        )
        if m:
            found.append((int(m.group(1)), int(m.group(2))))
    return sorted(found)


def validate_inputs(
    version: str, date: str, quote: str, pkg: Package | None = None
) -> None:
    if not VERSION_RE.fullmatch(version):
        raise ValueError(f"version {version!r} is not major.minor without leading zeros")
    if not DATE_RE.fullmatch(date):
        raise ValueError("--date must be YYYY-MM-DD")
    if not quote.strip() or "\n" in quote or "\r" in quote:
        raise ValueError("owner selection quote must be one non-empty line")
    if HEX64_RE.search(quote):
        raise ValueError(
            "owner selection quote must not carry a digest; "
            "a version-tagged sign-off names the version, not bytes"
        )
    if pkg is not None and pkg.installed is not None and SCOPE_A_EXTENSION not in quote:
        raise ValueError(
            f"owner selection quote must name the Scope A extension "
            f"({SCOPE_A_EXTENSION!r}): this package installs a registry entry "
            "Scope A does not name"
        )


def reviewed_package_digest(root: pathlib.Path, pkg: Package, commit: str) -> str:
    """Directory digest over exactly the files ``commit`` tracked under ``pkg.candidate``."""
    listed = _git(
        root, "ls-tree", "-r", "-z", "--name-only", commit, "--",
        pkg.candidate.as_posix() + "/",
    )
    if listed.returncode != 0:
        raise ValueError(
            f"cannot list the package at the reviewed commit: {listed.stderr.strip()}"
        )
    paths = sorted(
        (p for p in listed.stdout.split("\0") if p),
        key=lambda p: p.encode("utf-8"),
    )
    if not paths:
        raise ValueError(
            f"the reviewed commit tracks no file under {pkg.candidate.as_posix()}"
        )
    lines = []
    for rel in paths:
        if "\\" in rel or "\n" in rel or "\r" in rel:
            raise ValueError(
                f"reviewed path {rel!r} would be escaped by sha256sum; ambiguous"
            )
        file = root / rel
        if file.is_symlink() or not file.is_file():
            raise ValueError(
                f"reviewed package file {rel} is missing or not a regular file"
            )
        lines.append(f"{sha256_hex(file.read_bytes())}  {rel}\n")
    return sha256_hex("".join(lines).encode("utf-8"))


def review_binds(root: pathlib.Path, pkg: Package, review_rel: str) -> None:
    """The raw names this package and, when declared, matches its subject digest."""
    review = (root / review_rel).read_text(encoding="utf-8")
    if not names_token(review, pkg.key) and not (
        pkg.review_alias and names_token(review, pkg.review_alias)
    ):
        raise ValueError(
            f"review raw does not name the package `{pkg.key}`"
            + (f" or `{pkg.review_alias}`" if pkg.review_alias else "")
        )
    commit, _verdict, head_digest, form = parse_head_form(review, pkg.head_label)
    if pkg.package_digest:
        if form != "package":
            raise ValueError(
                "this package has no manifest and binds only by a "
                "`Package digest:` head line"
            )
        if head_digest != reviewed_package_digest(root, pkg, commit):
            raise ValueError(
                "review head package digest is not the directory digest over "
                "the files the reviewed commit tracked under "
                f"{pkg.candidate.as_posix()}"
            )
        return
    if form == "package":
        raise ValueError(
            "a `Package digest:` head binds only a package that declares it has no manifest"
        )
    if pkg.subject is None:
        return
    subject = root / pkg.subject
    if not subject.is_file():
        raise ValueError(f"reviewed subject {pkg.subject.as_posix()} is missing")
    actual = sha256_hex(pkg.subject_bytes(root) if pkg.subject_bytes else subject.read_bytes())
    if head_digest != actual:
        raise ValueError(
            f"review head digest is not the sha256 of the reviewed subject "
            f"{pkg.subject.as_posix()}"
        )


def extension_present(root: pathlib.Path, pkg: Package) -> None:
    if pkg.extension is not None and not (root / pkg.extension).is_file():
        raise ValueError(
            f"missing Scope A extension direction: {pkg.extension.as_posix()}"
        )


def package_unchanged(
    root: pathlib.Path, pkg: Package, commit: str, disposition_rel: str | None
) -> None:
    if _git(root, "cat-file", "-e", f"{commit}^{{commit}}").returncode != 0:
        raise ValueError(
            f"reviewed commit {commit[:12]} is not in this repository; fetch "
            "it (a rebase-merged review commit stays on its pull request's ref)"
        )
    directories = [d.as_posix() for d in (pkg.candidate, *pkg.also)]
    changed = _git(root, "diff", "--name-only", commit, "--", *directories).stdout.split()
    changed += _git(
        root, "ls-files", "--others", "--exclude-standard", "--", *directories
    ).stdout.split()
    candidate = pkg.candidate.as_posix() + "/"
    subject = [
        c for c in changed
        if not (c.startswith(candidate) and SIBLING_RECORD_RE.search(c))
        and c != disposition_rel
    ]
    if subject:
        raise ValueError(
            f"package bytes changed since the commit the review read: {sorted(set(subject))}"
        )


def verify_reviewed(
    root: pathlib.Path, pkg: Package, review_rel: str, disposition_rel: str | None
) -> tuple[str, str]:
    commit, verdict = validate_review(
        root, review_rel, disposition_rel, pkg.head_label, pkg.findings_end
    )
    extension_present(root, pkg)
    review_binds(root, pkg, review_rel)
    package_unchanged(root, pkg, commit, disposition_rel)
    return commit, verdict


def installed_lines(
    pkg: Package,
    root: pathlib.Path | None,
    instant: str | None,
    installed_sha: str | None = None,
) -> str:
    if pkg.installed is None:
        return ""
    path = (root or ROOT) / pkg.installed
    sha = installed_sha or (sha256_hex(path.read_bytes()) if path.is_file() else "absent")
    return (
        f"Recorded at (UTC): {instant}\n\n"
        "Act type: `adopt-registry-entry`\n\n"
        "Project identity: `project:syzygy`\n\n"
        f"Installed entry: {pkg.installed.as_posix()}\n\n"
        f"Installed entry SHA-256: {sha}\n\n"
        f"Scope: {pkg.record_scope or SCOPE_FIXED}\n\n"
        f"Scope A extension: the owner's selection quoted above names it "
        f"(\"{SCOPE_A_EXTENSION}\"); the extension is a plain owner direction "
        "and this record is its only record\n\n"
        f"Supersession / revocation: {pkg.record_supersession or SUPERSESSION_FIXED}\n\n"
        "Provenance state: `owner-adopted (bootstrap, uncorrelated)` — state (1),\n"
        "the owner's option selection quoted above\n\n"
        "A1 audit-record identity (RFC3-16(b) item 9): **explicitly absent**\n\n"
    )


def does_not(pkg: Package) -> str:
    if pkg.installed is None:
        return (
            "It authorizes no implementation of the signed semantics, widens no consent,\n"
            "read, write or egress, and approves no registry or policy byte. Every\n"
            "exclusion of the acts in force stands.\n"
        )
    if pkg.record_does_not is not None:
        return pkg.record_does_not
    return (
        "It approves the registry entry named above at exactly the SHA-256 above and\n"
        "no other byte: a later edit at that path is unsigned. It is one of the\n"
        "separate acts a read needs; it gives no observation consent, adopts no\n"
        "classification or screening policy, widens no egress, write or execution,\n"
        "and authorizes no implementation. Every exclusion of the acts in force\n"
        "stands.\n"
    )


def options_line(pkg: Package, options: frozenset[str]) -> str:
    if not pkg.options:
        return ""
    return f"Options: {', '.join(sorted(options)) or 'none'}\n\n"


def extension_line(pkg: Package) -> str:
    if pkg.extension is None:
        return ""
    return (
        f"Scope A extension: `{pkg.extension.as_posix()}` extends the direction "
        "below to this package's kind\n\n"
    )


def note_section(pkg: Package) -> str:
    if not pkg.record_note:
        return ""
    return f"\n## Consequences recorded with the sign-off\n\n{pkg.record_note.strip()}\n"


def checked_phrase(pkg: Package) -> str:
    if pkg.key == "three-surface-poc-governedby-reference-amendment":
        return (
            "that the frozen P115 builder check passed before the exact five patches were applied\n"
            "as one preflighted Git batch through the P115 recording adapter."
        )
    if pkg.applied_subjects:
        return (
            "that the package's checks passed (every patch applies to the signed\n"
            "bytes, and the dependency generator over the patched specification\n"
            "reproduces the patched declaration) before its patches were applied."
        )
    return (
        "that the package's own builder check passed before its patches were applied\n"
        "through the builder."
    )


def applied_rows(root: pathlib.Path, pkg: Package) -> tuple[tuple[str, str], ...]:
    return tuple(
        (sha256_hex((root / rel).read_bytes()), rel.as_posix())
        for rel in pkg.applied_subjects
    )


def recorded_rows(pkg: Package, text: str) -> tuple[tuple[str, str], ...]:
    if not pkg.applied_subjects:
        return ()
    rows = tuple(ROW_RE.findall(text))
    if [path for _sha, path in rows] != [rel.as_posix() for rel in pkg.applied_subjects]:
        raise ValueError("record's applied rows do not name exactly the package's subjects")
    return rows


def rows_section(pkg: Package, rows: tuple[tuple[str, str], ...]) -> str:
    if not pkg.applied_subjects:
        return ""
    body = "".join(f"{sha}  {path}\n" for sha, path in rows)
    return (
        "\n## Applied subjects\n\n"
        "This package carries no manifest. Each row below is the SHA-256 of one\n"
        "subject as this sign-off applied it, in manifest row form; the\n"
        "reconciliation and later-row readers take this record as the package's\n"
        "manifest.\n\n"
        f"```text\n{body}```\n"
    )


def render_record(
    pkg: Package,
    version: str,
    date: str,
    quote: str,
    review: str,
    commit: str,
    verdict: str,
    disposition: str | None,
    options: frozenset[str] = frozenset(),
    *,
    root: pathlib.Path | None = None,
    instant: str | None = None,
    rows: tuple[tuple[str, str], ...] = (),
    installed_sha: str | None = None,
) -> str:
    return (
        f"# {pkg.title} — version-tagged sign-off v{version}\n\n"
        f"Date: {date}\n\n"
        "Owner: Tzeusy\n\n"
        f"Package: {pkg.key}\n\n"
        f"Version: {version}\n\n"
        f"Tag: {tag_for(pkg, version)}\n\n"
        f"Kind: {pkg.kind}\n\n"
        f"Owner selection: {quote}\n\n"
        f"Review: {review}\n\n"
        f"Reviewed commit: {commit}\n\n"
        f"Review verdict: {verdict}\n\n"
        f"Disposition: {disposition or 'none'}\n\n"
        f"{installed_lines(pkg, root, instant, installed_sha)}"
        f"{options_line(pkg, options)}"
        f"{extension_line(pkg)}"
        f"{DIRECTION_NOTE}\n\n"
        "## What this records\n\n"
        f"The owner signed off version {version} of `{pkg.candidate.as_posix()}` by the\n"
        "selection quoted above. The review named above read the package bytes this\n"
        "sign-off applies; the recorder confirmed that the package directory still\n"
        "equals the package at the reviewed commit (disposition records excepted) and\n"
        f"{checked_phrase(pkg)}\n\n"
        f"The binding is the annotated tag `{tag_for(pkg, version)}` on the commit that\n"
        "carries this record and the applied result. A later edit to the package is a\n"
        "new version signed separately; it does not retire this one.\n"
        f"{note_section(pkg)}{rows_section(pkg, rows)}\n"
        "## What this does not do\n\n"
        f"{does_not(pkg)}"
    )


def aggregate_scope(pkg: Package) -> str:
    if pkg.installed is None:
        return (
            "This sign-off authorizes no implementation, widens no consent, read, write or\n"
            "egress, and a later version of the package is signed separately."
        )
    if pkg.record_aggregate_scope is not None:
        return pkg.record_aggregate_scope
    return (
        "This sign-off approves the registry entry its dedicated record names, at the\n"
        "SHA-256 recorded there, under the Scope A extension the owner's selection\n"
        "names. That is one of the separate acts a read needs. It gives no observation\n"
        "consent, widens no write, egress or execution, authorizes no implementation,\n"
        "and a later version of the package is signed separately."
    )


def render_aggregate(
    pkg: Package,
    version: str,
    date: str,
    review: str,
    verdict: str,
    disposition: str | None,
) -> str:
    start, end = block_markers(pkg, version)
    direction = f"`{DIRECTION_REL.as_posix()}`"
    if pkg.extension is not None:
        direction += f", extended by `{pkg.extension.as_posix()}`"
    review_row = f"`{review}`: `{verdict}`"
    if disposition:
        review_row += f"; disposition: `{disposition}`"
    selection = (
        f"The owner signed off version {version} by selecting an option in the\n"
        "Claude Code CLI (quoted in the dedicated record)."
    )
    if pkg.key == "three-surface-poc-governedby-reference-amendment":
        selection = (
            f"The owner signed off version {version} by selecting an option in a structured\n"
            "question naming this package and version (quoted in the dedicated record)."
        )
    return (
        f"{start}\n"
        f"## Versioned sign-off — {pkg.key} — v{version} — recorded {date}\n\n"
        f"{selection}\n\n"
        "| | |\n"
        "|---|---|\n"
        "| Project / owner | `project:syzygy` / Tzeusy |\n"
        f"| Kind | {pkg.kind} |\n"
        f"| Review outcome | {review_row} |\n"
        f"| Recording | `{record_rel(pkg, version).as_posix()}`; annotated tag "
        f"`{tag_for(pkg, version)}` on the commit carrying these records and the applied result |\n"
        f"| Direction | {direction} |\n\n"
        f"{aggregate_scope(pkg)}\n"
        f"{end}\n"
    )


def _load_ledger_entries(root: pathlib.Path) -> list[dict[str, Any]]:
    path = root / ACT_LEDGER_REL
    if not path.is_file():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    entries = data.get("entries") if isinstance(data, dict) else None
    return entries if isinstance(entries, list) else []


def _resolve_ledger_subjects(
    root: pathlib.Path,
    entry_id: str,
    raw_subjects: Mapping[str, str],
    *,
    order: int = 0,
    ledger_entries: Sequence[Mapping[str, Any]] | None = None,
) -> tuple[list[dict[str, str]], list[str], int]:
    """Classify each ``(path, sha256)`` subject with valid disposition and supersession."""
    entries = _load_ledger_entries(root) if ledger_entries is None else list(ledger_entries)
    resolved_order = order
    if resolved_order == 0:
        for e in entries:
            if e.get("id") == entry_id and isinstance(e.get("order"), int):
                resolved_order = e["order"]
                break

    later_by_path: dict[str, list[tuple[int, str]]] = {}
    if resolved_order > 0:
        for other in entries:
            other_id = other.get("id")
            other_order = other.get("order")
            if (
                not isinstance(other_id, str)
                or other_id == entry_id
                or not isinstance(other_order, int)
                or other_order <= resolved_order
            ):
                continue
            for s in other.get("subjects") or ():
                if isinstance(s, Mapping) and isinstance(s.get("path"), str):
                    later_by_path.setdefault(s["path"], []).append((other_order, other_id))

    subjects: list[dict[str, str]] = []
    sup_ids: set[str] = set()
    for p, sha in sorted(raw_subjects.items()):
        later = sorted(later_by_path.get(p, ()))
        subj, next_id = classify_ledger_subject(
            root, entry_id, p, sha, later_owners=later
        )
        subjects.append(subj)
        if next_id is not None:
            sup_ids.add(next_id)
    return subjects, sorted(sup_ids), resolved_order


def render_versioned_ledger_row(
    root: pathlib.Path,
    pkg: Package,
    version: str,
    record_text: str,
    aggregate_block: str,
    review_rel: str,
    *,
    order: int = 0,
    ledger_entries: Sequence[Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Render a derived act-ledger entry matching ``act_ledger.json``'s schema."""
    start, end = block_markers(pkg, version)
    rec = record_rel(pkg, version)
    rec_path = rec.as_posix()
    entry_id = _ledger_slug(rec.stem)
    raw_file = root / review_rel
    review_raws = (
        [{"path": review_rel, "sha256": sha256_file(raw_file)}]
        if raw_file.is_file()
        else []
    )
    manifest_path: pathlib.Path | None = None
    if pkg.key in VERSIONED_LATER:
        cand_man = VERSIONED_LATER[pkg.key][1]
        if cand_man.as_posix() != rec_path and (root / cand_man).is_file():
            manifest_path = cand_man
    if manifest_path is None and pkg.subject is not None:
        sname = pkg.subject.name
        if ("MANIFEST" in sname or sname.endswith("-subject.json")) and (
            "SITTING-MANIFEST" not in sname
        ) and (root / pkg.subject).is_file():
            manifest_path = pkg.subject
    manifest_info = (
        {"path": manifest_path.as_posix(), "sha256": sha256_file(root / manifest_path)}
        if manifest_path is not None
        else None
    )
    raw_subjects: dict[str, str] = {}
    if manifest_path is not None and manifest_path.name.endswith("-subject.json"):
        cand_dir = root / pkg.candidate
        if cand_dir.is_dir():
            for p in sorted(cand_dir.rglob("*")):
                if p.is_file():
                    raw_subjects[p.relative_to(root).as_posix()] = sha256_file(p)
    elif pkg.installed is not None:
        shas = INSTALLED_SHA_LINE_RE.findall(record_text)
        if shas:
            raw_subjects[pkg.installed.as_posix()] = shas[0]
    elif manifest_path is not None and manifest_path.suffix == ".txt":
        raw_subjects.update(
            expand_manifest_subject_rows((root / manifest_path).read_text(encoding="utf-8"))
        )
    elif pkg.applied_subjects:
        raw_subjects.update(expand_manifest_subject_rows(record_text))
    subjects, superseded_by, resolved_order = _resolve_ledger_subjects(
        root, entry_id, raw_subjects, order=order, ledger_entries=ledger_entries
    )
    return {
        "id": entry_id,
        "order": resolved_order,
        "record": {"path": rec_path, "sha256": sha256_text(record_text)},
        "aggregate_block": {
            "kind": "marker",
            "start_marker": start,
            "end_marker": end,
            "sha256": sha256_text(aggregate_block),
        },
        "manifest": manifest_info,
        "review_raws": review_raws,
        "subjects": subjects,
        "superseded_by": superseded_by,
    }


def aggregate_text(root: pathlib.Path) -> str:
    return (root / AGGREGATE_REL).read_text(encoding="utf-8")


def aggregate_copies(root: pathlib.Path, pkg: Package, version: str) -> int:
    start, _end = block_markers(pkg, version)
    return aggregate_text(root).count(start)


def parse_record(text: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    for key in (
        "Date", "Owner selection", "Review", "Reviewed commit",
        "Review verdict", "Disposition",
    ):
        m = re.search(rf"^{re.escape(key)}: (.+)$", text, re.MULTILINE)
        if not m:
            raise ValueError(f"record carries no `{key}:` line")
        fields[key] = m.group(1)
    return fields


def parse_options(pkg: Package, text: str) -> frozenset[str]:
    if not pkg.options:
        return frozenset()
    m = re.search(r"^Options: (.+)$", text, re.MULTILINE)
    if not m:
        raise ValueError("record carries no `Options:` line")
    return frozenset() if m.group(1) == "none" else frozenset(m.group(1).split(", "))


def record_versioned_signoff(
    root: pathlib.Path,
    pkg: Package,
    version: str,
    date: str,
    quote: str,
    review_rel: str,
    disposition_rel: str | None,
    options: frozenset[str] = frozenset(),
    *,
    instant: str | None = None,
    p115_record_fn: Callable[..., int] | None = None,
) -> int:
    if pkg.key == "three-surface-poc-governedby-reference-amendment":
        if p115_record_fn is None:
            p115_record_fn = _module("record_versioned_signoff").p115_record
        return p115_record_fn(
            root, pkg, version, date, quote, review_rel, disposition_rel, options
        )
    if instant is None:
        instant = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        validate_inputs(version, date, quote, pkg)
        if pkg.installed is not None and not (
            INSTANT_RE.fullmatch(instant) and instant.startswith(date + "T")
        ):
            raise ValueError(
                "instant must be YYYY-MM-DDTHH:MM:SSZ (UTC) on the sign-off's date"
            )
        unknown = sorted(set(options) - set(pkg.options))
        if unknown:
            raise ValueError(
                f"options {unknown} are not this package's; "
                f"it offers {list(pkg.options) or 'none'}"
            )
        if (root / record_rel(pkg, version)).exists():
            raise ValueError(f"sign-off already recorded: {record_rel(pkg, version).as_posix()}")
        if aggregate_copies(root, pkg, version):
            raise ValueError("the aggregate record already carries this version's block")
        commit, verdict = verify_reviewed(root, pkg, review_rel, disposition_rel)
        findings = pkg.check(root)
        if findings:
            raise ValueError("package does not verify: " + " | ".join(findings))
    except (ValueError, OSError) as exc:
        print(f"FAILED (before applying anything): {exc}")
        return 1
    code = pkg.apply_with(root, options) if pkg.apply_with else pkg.apply(root)
    if code != 0:
        print(f"FAILED: the builder's apply returned {code}; nothing recorded")
        return 1
    if not pkg.applied(root):
        print(
            "FAILED after apply: the tree does not carry the applied package; "
            "restore it with git checkout before retrying"
        )
        return 1
    disposition = disposition_rel if verdict == "CONFIRM WITH EXCEPTIONS" else None
    (root / record_rel(pkg, version)).write_text(
        render_record(
            pkg, version, date, quote, review_rel, commit, verdict, disposition,
            options, root=root,
            instant=instant if pkg.installed is not None else None,
            rows=applied_rows(root, pkg),
        ),
        encoding="utf-8",
    )
    block = render_aggregate(pkg, version, date, review_rel, verdict, disposition)
    aggregate = root / AGGREGATE_REL
    body = aggregate.read_text(encoding="utf-8")
    aggregate.write_text(body.rstrip("\n") + "\n\n" + block, encoding="utf-8")
    print(f"wrote {record_rel(pkg, version).as_posix()}")
    print(f"appended the {pkg.key} v{version} block to {AGGREGATE_REL.as_posix()}")
    print(
        "next: git add the applied subjects and both records, commit, then "
        f"`git tag -a {tag_for(pkg, version)}` on that commit and push the tag"
    )
    return 0


def check_versioned_signoff(root: pathlib.Path, pkg: Package, version: str) -> int:
    if not VERSION_RE.fullmatch(version):
        print(f"FAILED: version {version!r} is not major.minor")
        return 1
    if pkg.key == "three-surface-poc-governedby-reference-amendment":
        reference = _module("prepare_three_surface_poc_governedby_reference_recording")
        state, findings = reference.family_state(root)
        if version != reference.VERSION:
            findings.append("P115 checker supports only exact canonical v1.0")
        if not findings and state != "ABSENT":
            try:
                findings = reference.binding_findings(root)
            except (
                OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError
            ) as exc:
                findings = [str(exc)]
        if findings:
            print("FAILED: " + " | ".join(findings))
            return 1
    rec = root / record_rel(pkg, version)
    copies = aggregate_copies(root, pkg, version)
    if not rec.exists() and not copies:
        print(f"{pkg.key} v{version}: not performed")
        return 0
    try:
        if not rec.exists() or copies != 1:
            raise ValueError(
                f"partial record: record exists={rec.exists()}, aggregate copies={copies}"
            )
        text = rec.read_text(encoding="utf-8")
        f = parse_record(text)
        disposition = None if f["Disposition"] == "none" else f["Disposition"]
        validate_inputs(version, f["Date"], f["Owner selection"], pkg)
        commit, verdict = validate_review(
            root, f["Review"], disposition, pkg.head_label, pkg.findings_end
        )
        extension_present(root, pkg)
        if (commit, verdict) != (f["Reviewed commit"], f["Review verdict"]):
            raise ValueError("record's reviewed commit or verdict differs from the review")
        instant = None
        if pkg.installed is not None:
            found = RECORDED_RE.findall(text)
            if len(found) != 1:
                raise ValueError(
                    f"record carries {len(found)} 'Recorded at (UTC)' lines, not 1"
                )
            instant = found[0]
        versions = recorded_versions(root, pkg)
        latest = versions[-1] == tuple(int(x) for x in version.split("."))
        replaced_sha = None
        if pkg.installed is not None and not latest:
            shas = INSTALLED_SHA_LINE_RE.findall(text)
            if len(shas) != 1:
                raise ValueError(
                    f"record carries {len(shas)} 'Installed entry SHA-256' lines, not 1"
                )
            replaced_sha = shas[0]
            if pkg.replaced_bytes is None:
                raise ValueError(
                    "a later version replaced this entry, and this package names no "
                    "bytes to hold the record's SHA-256 to"
                )
            if sha256_hex(pkg.replaced_bytes(root)) != replaced_sha:
                raise ValueError(
                    "the record's installed SHA-256 is not the SHA-256 of the bytes the "
                    "later version takes as its base"
                )
        if text != render_record(
            pkg, version, f["Date"], f["Owner selection"], f["Review"],
            commit, verdict, disposition, parse_options(pkg, text),
            root=root, instant=instant,
            rows=recorded_rows(pkg, text), installed_sha=replaced_sha,
        ):
            raise ValueError("dedicated record differs from its regeneration")
        block = render_aggregate(pkg, version, f["Date"], f["Review"], verdict, disposition)
        if aggregate_text(root).count(block) != 1:
            raise ValueError("aggregate block differs from its regeneration")
        if latest and not pkg.applied(root) and not _d10_applied_superseded(root, pkg):
            raise ValueError("the latest signed version is not applied to the tree")
        if latest and pkg.applied_options and (
            pkg.applied_options(root) != parse_options(pkg, text)
        ):
            raise ValueError(
                f"the tree carries options {sorted(pkg.applied_options(root))}, "
                f"the record names {sorted(parse_options(pkg, text))}"
            )
    except (ValueError, OSError) as exc:
        print(f"FAILED: {exc}")
        return 1
    print(
        f"recorded {pkg.key} v{version} sign-off regenerates exactly"
        + ("; applied tree verified" if latest else "; superseded by a later version")
    )
    return 0


# ---------------------------------------------------------------------------
# Family B: Phrase / digest-bound owner acts (descriptor-driven)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class PhraseSectionSpec:
    heading: str
    kind: str  # "template" | "manifest_rows_table"
    body: str = ""
    intro: str = ""
    outro: str = ""


@dataclass(frozen=True)
class PhraseAggregateSpec:
    kind: str  # "marker_mirror" | "marker_template" | "heading_template"
    marker: str | None = None
    heading: str | None = None
    body: str = ""


@dataclass(frozen=True)
class PhraseReviewSpec:
    path: str
    require_commit: bool
    validate_findings: bool
    bind_target: str  # "manifest_file"
    disposition: str | None = None
    disposition_mode: str = "standard"  # "standard" | "prose_numbered"


@dataclass(frozen=True)
class PhraseActDescriptor:
    """One descriptor for a phrase/digest-bound owner act."""

    key: str
    title: str
    record_path: pathlib.Path
    layout: str  # "flat_mirror" | "sectioned_ceremony"
    phrase_prefix: str
    digest_source: str  # "manifest_file" | "manifest_row"
    manifest_path: pathlib.Path
    has_date: bool
    has_instant: bool
    has_exact_digest_header: bool
    headers: tuple[tuple[str, str], ...]
    aggregate: PhraseAggregateSpec
    instant_label: str = "Recorded at (UTC)"
    digest_target: str | None = None
    digest_variant: str | None = None
    phrase_intro: str = ""
    body_paragraphs: tuple[str, ...] = ()
    sections: tuple[PhraseSectionSpec, ...] = ()
    review: PhraseReviewSpec | None = None
    tag: str | None = None
    ledger_manifest: bool = True


@dataclass(frozen=True)
class PhraseSlots:
    """Variable slots extracted from a committed phrase-act record (or CLI)."""

    phrase_prefix: str
    digest: str
    date: str | None = None
    instant: str | None = None


def load_phrase_acts(
    catalog_path: pathlib.Path = PHRASE_CATALOG_PATH,
) -> dict[str, PhraseActDescriptor]:
    """Load and strictly validate all phrase/digest-act descriptors from JSON."""
    raw = json.loads(catalog_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or raw.get("schema") != CATALOG_SCHEMA:
        raise ValueError(f"invalid catalog schema in {catalog_path}")
    if raw.get("kind") != "phrase_act":
        raise ValueError(f"expected kind 'phrase_act' in {catalog_path}")
    entries = raw.get("entries")
    if not isinstance(entries, list) or not entries:
        raise ValueError(f"catalog {catalog_path} has no entries")

    acts: dict[str, PhraseActDescriptor] = {}
    for entry in entries:
        if not isinstance(entry, dict):
            raise ValueError("phrase-act descriptor entry must be a JSON object")
        unknown = set(entry) - _PHRASE_ENTRY_KEYS
        if unknown:
            raise ValueError(f"unknown keys in phrase-act descriptor: {sorted(unknown)}")
        for req in (
            "key", "title", "record_path", "layout", "phrase_prefix",
            "digest_source", "manifest_path", "has_date", "has_instant",
            "has_exact_digest_header", "headers", "aggregate",
        ):
            if req not in entry:
                raise ValueError(f"phrase-act descriptor missing required key {req!r}")
        key = str(entry["key"])
        if key in acts:
            raise ValueError(f"duplicate phrase-act descriptor key {key!r}")
        layout = str(entry["layout"])
        if layout not in ("flat_mirror", "sectioned_ceremony"):
            raise ValueError(f"{key}: invalid layout {layout!r}")
        digest_source = str(entry["digest_source"])
        if digest_source not in ("manifest_file", "manifest_row"):
            raise ValueError(f"{key}: invalid digest_source {digest_source!r}")
        if digest_source == "manifest_row" and not entry.get("digest_target"):
            raise ValueError(f"{key}: manifest_row requires digest_target")

        raw_headers = entry["headers"]
        if not isinstance(raw_headers, list) or not all(
            isinstance(pair, list) and len(pair) == 2 for pair in raw_headers
        ):
            raise ValueError(f"{key}: headers must be a list of [label, template] pairs")
        headers = tuple((str(pair[0]), str(pair[1])) for pair in raw_headers)

        agg_raw = entry["aggregate"]
        if not isinstance(agg_raw, dict):
            raise ValueError(f"{key}: aggregate must be a JSON object")
        agg_unknown = set(agg_raw) - _PHRASE_AGGREGATE_KEYS
        if agg_unknown:
            raise ValueError(f"{key}: unknown aggregate keys {sorted(agg_unknown)}")
        agg_kind = str(agg_raw.get("kind", ""))
        if agg_kind not in ("marker_mirror", "marker_template", "heading_template"):
            raise ValueError(f"{key}: invalid aggregate kind {agg_kind!r}")
        if agg_kind in ("marker_mirror", "marker_template") and not agg_raw.get("marker"):
            raise ValueError(f"{key}: {agg_kind} requires marker")
        if agg_kind == "heading_template" and not agg_raw.get("heading"):
            raise ValueError(f"{key}: heading_template requires heading")
        agg = PhraseAggregateSpec(
            kind=agg_kind,
            marker=str(agg_raw["marker"]) if agg_raw.get("marker") else None,
            heading=str(agg_raw["heading"]) if agg_raw.get("heading") else None,
            body=str(agg_raw.get("body", "")),
        )

        review_spec: PhraseReviewSpec | None = None
        if entry.get("review") is not None:
            rev_raw = entry["review"]
            if not isinstance(rev_raw, dict):
                raise ValueError(f"{key}: review must be a JSON object")
            rev_unknown = set(rev_raw) - _PHRASE_REVIEW_KEYS
            if rev_unknown:
                raise ValueError(f"{key}: unknown review keys {sorted(rev_unknown)}")
            rev_path_s = _require_nonempty_str(rev_raw, "path", f"{key}.review")
            for bkey in ("require_commit", "validate_findings"):
                if bkey not in rev_raw or not isinstance(rev_raw[bkey], bool):
                    raise ValueError(f"{key}.review: missing or non-boolean key {bkey!r}")
            bind_target = str(rev_raw.get("bind_target", ""))
            if bind_target != "manifest_file":
                raise ValueError(f"{key}: invalid review bind_target {bind_target!r}")
            disp_mode = str(rev_raw.get("disposition_mode", "standard"))
            if disp_mode not in ("standard", "prose_numbered"):
                raise ValueError(f"{key}: invalid disposition_mode {disp_mode!r}")
            disp_val = rev_raw.get("disposition")
            if disp_val is not None and (not isinstance(disp_val, str) or not disp_val):
                raise ValueError(f"{key}.review: disposition must be a non-empty string")
            review_spec = PhraseReviewSpec(
                path=rev_path_s,
                require_commit=rev_raw["require_commit"],
                validate_findings=rev_raw["validate_findings"],
                bind_target=bind_target,
                disposition=disp_val,
                disposition_mode=disp_mode,
            )

        sections: list[PhraseSectionSpec] = []
        if layout == "sectioned_ceremony":
            raw_secs = entry.get("sections")
            if not isinstance(raw_secs, list) or not raw_secs:
                raise ValueError(f"{key}: sectioned_ceremony requires non-empty sections")
            for sec in raw_secs:
                if not isinstance(sec, dict):
                    raise ValueError(f"{key}: each section must be a JSON object")
                sec_unknown = set(sec) - _PHRASE_SECTION_KEYS
                if sec_unknown:
                    raise ValueError(f"{key}: unknown section keys {sorted(sec_unknown)}")
                sec_heading = _require_nonempty_str(sec, "heading", f"{key}.sections")
                sec_kind = str(sec.get("kind", ""))
                if sec_kind not in ("template", "manifest_rows_table"):
                    raise ValueError(f"{key}: invalid section kind {sec_kind!r}")
                sections.append(PhraseSectionSpec(
                    heading=sec_heading,
                    kind=sec_kind,
                    body=str(sec.get("body", "")),
                    intro=str(sec.get("intro", "")),
                    outro=str(sec.get("outro", "")),
                ))
        else:
            if not isinstance(entry.get("phrase_intro"), str) or not entry.get("phrase_intro"):
                raise ValueError(f"{key}: flat_mirror requires non-empty string phrase_intro")
            bp = entry.get("body_paragraphs")
            if not isinstance(bp, list) or not bp or not all(isinstance(p, str) for p in bp):
                raise ValueError(f"{key}: flat_mirror requires non-empty list body_paragraphs")

        ledger_manifest = entry.get("ledger_manifest", True)
        if not isinstance(ledger_manifest, bool):
            raise ValueError(f"{key}: ledger_manifest must be a boolean")

        acts[key] = PhraseActDescriptor(
            key=key,
            title=str(entry["title"]),
            record_path=pathlib.Path(entry["record_path"]),
            layout=layout,
            phrase_prefix=str(entry["phrase_prefix"]),
            digest_source=digest_source,
            manifest_path=pathlib.Path(entry["manifest_path"]),
            has_date=bool(entry["has_date"]),
            has_instant=bool(entry["has_instant"]),
            instant_label=str(entry.get("instant_label", "Recorded at (UTC)")),
            has_exact_digest_header=bool(entry["has_exact_digest_header"]),
            headers=headers,
            aggregate=agg,
            digest_target=str(entry["digest_target"]) if entry.get("digest_target") else None,
            digest_variant=str(entry["digest_variant"]) if entry.get("digest_variant") else None,
            phrase_intro=str(entry.get("phrase_intro", "")),
            body_paragraphs=tuple(str(p) for p in entry.get("body_paragraphs", ())),
            sections=tuple(sections),
            review=review_spec,
            tag=str(entry["tag"]) if entry.get("tag") else None,
            ledger_manifest=ledger_manifest,
        )
    return acts


def resolve_phrase_expected_digest(
    root: pathlib.Path, desc: PhraseActDescriptor
) -> tuple[str, str]:
    """Return ``(expected_act_digest, manifest_file_sha256)`` computed live from disk."""
    manifest_file = root / desc.manifest_path
    if not manifest_file.is_file():
        raise ValueError(f"missing manifest: {desc.manifest_path.as_posix()}")
    manifest_sha = sha256_file(manifest_file)
    if desc.digest_source == "manifest_file":
        return manifest_sha, manifest_sha
    # manifest_row
    text = manifest_file.read_text(encoding="utf-8")
    matches: list[str] = []
    for sha, raw_target in parse_manifest_rows(text):
        m = VARIANT_ANNOTATION_RE.match(raw_target)
        if m:
            target, variant = m.group(1), m.group(2)
        else:
            target, variant = raw_target, None
        if target == desc.digest_target and variant == desc.digest_variant:
            matches.append(sha)
    if len(matches) != 1:
        raise ValueError(
            f"manifest {desc.manifest_path.as_posix()} holds {len(matches)} rows "
            f"for target {desc.digest_target!r} (variant={desc.digest_variant!r}), expected 1"
        )
    return matches[0], manifest_sha


def parse_phrase_string(phrase: str, expected_prefix: str) -> tuple[str, str]:
    """Validate ``<PREFIX>: <64-hex>`` and return ``(prefix, digest)``."""
    stripped = phrase.strip()
    if "\n" in stripped or "\r" in stripped or ": " not in stripped:
        raise ValueError("phrase must be a single line `<PREFIX>: <64-hex-digest>`")
    prefix, digest = stripped.split(": ", 1)
    if prefix != expected_prefix:
        raise ValueError(
            f"wrong phrase prefix: expected {expected_prefix!r}, got {prefix!r}"
        )
    if not HEX64_EXACT_RE.fullmatch(digest):
        raise ValueError(f"phrase digest {digest!r} is not a 64-hex SHA-256")
    return prefix, digest


def parse_phrase_act_record(desc: PhraseActDescriptor, text: str) -> PhraseSlots:
    """Read every variable slot from a committed phrase-act record (no CLI literals)."""
    fenced = FENCED_PHRASE_RE.findall(text)
    if not fenced:
        raise ValueError("record carries no fenced `<PHRASE>: <64-hex>` block")
    prefix, digest = fenced[0]
    if prefix != desc.phrase_prefix:
        raise ValueError(
            f"record phrase prefix {prefix!r} does not match expected {desc.phrase_prefix!r}"
        )
    if desc.has_exact_digest_header:
        exact_matches = EXACT_DIGEST_HEADER_RE.findall(text)
        if len(exact_matches) != 1:
            raise ValueError(
                f"record carries {len(exact_matches)} `Exact digest (SHA-256):` lines, not 1"
            )
        if exact_matches[0] != digest:
            raise ValueError(
                f"record `Exact digest (SHA-256):` {exact_matches[0][:12]} disagrees "
                f"with phrase digest {digest[:12]}"
            )
    date_val: str | None = None
    if desc.has_date:
        m = re.search(r"^Date: (\S+)$", text, re.MULTILINE)
        if not m or not DATE_RE.fullmatch(m.group(1)):
            raise ValueError("record carries no valid `Date: YYYY-MM-DD` line")
        date_val = m.group(1)
    instant_val: str | None = None
    if desc.has_instant:
        m = re.search(rf"^{re.escape(desc.instant_label)}: (\S+)$", text, re.MULTILINE)
        if not m or not INSTANT_RE.fullmatch(m.group(1)):
            raise ValueError(
                f"record carries no valid `{desc.instant_label}: YYYY-MM-DDTHH:MM:SSZ` line"
            )
        instant_val = m.group(1)
        if date_val is not None and not instant_val.startswith(date_val + "T"):
            raise ValueError(
                f"record `{desc.instant_label}` {instant_val} does not match `Date` {date_val}"
            )
    return PhraseSlots(
        phrase_prefix=prefix,
        digest=digest,
        date=date_val,
        instant=instant_val,
    )


def validate_phrase_review(
    root: pathlib.Path, desc: PhraseActDescriptor, manifest_sha: str
) -> str | None:
    """Validate the descriptor's bound review raw (head digest + optional findings)."""
    if desc.review is None:
        return None
    rev_path = root / desc.review.path
    if not rev_path.is_file():
        raise ValueError(f"missing review raw: {desc.review.path}")
    raw_text = rev_path.read_text(encoding="utf-8")
    _commit, verdict, head_digest = parse_phrase_review_head(
        raw_text, require_commit=desc.review.require_commit
    )
    if head_digest != manifest_sha:
        raise ValueError(
            f"review head digest {head_digest[:12]} does not equal manifest SHA-256 "
            f"{manifest_sha[:12]}"
        )
    if desc.review.validate_findings:
        findings = review_findings(raw_text)
        if verdict == "CONFIRM WITH EXCEPTIONS":
            if not findings:
                raise ValueError(
                    "CONFIRM WITH EXCEPTIONS carries no countable finding; "
                    "a notes-only verdict with no note is a parse failure"
                )
            bad = {n: s for n, s in findings.items() if s != "note"}
            if bad:
                raise ValueError(
                    f"review carries non-note findings {bad}; "
                    "only a notes-only round clears the bytes"
                )
            if desc.review.disposition_mode == "prose_numbered":
                if not desc.review.disposition:
                    raise ValueError(
                        "prose_numbered disposition requires a disposition path"
                    )
                disp_file = root / desc.review.disposition
                if not disp_file.is_file():
                    raise ValueError(
                        f"missing disposition record: {desc.review.disposition}"
                    )
                disp_text = disp_file.read_text(encoding="utf-8")
                if disp_text.count(f"`{desc.review.path}`") != 1:
                    raise ValueError(
                        "disposition record does not cite the reviewed raw once"
                    )
                numbered = {
                    int(n) for n in re.findall(r"^(\d+)\. \*\*", disp_text, re.MULTILINE)
                }
                if numbered != set(findings):
                    raise ValueError(
                        f"disposition note numbers {sorted(numbered)} do not match "
                        f"review findings {sorted(findings)}"
                    )
            else:
                validate_disposition(
                    root, desc.review.path, desc.review.disposition, findings
                )
        else:
            bad = {n: s for n, s in findings.items() if s != "note"}
            if bad:
                raise ValueError(
                    f"CONFIRM review carries non-note findings {bad}; "
                    "the verdict contradicts its own findings"
                )
    return sha256_file(rev_path)


def _phrase_slot_dict(
    slots: PhraseSlots, manifest_sha: str, review_sha: str | None
) -> dict[str, str]:
    return {
        "date": slots.date or "",
        "instant": slots.instant or "",
        "digest": slots.digest,
        "phrase": f"{slots.phrase_prefix}: {slots.digest}",
        "manifest_sha256": manifest_sha,
        "review_sha256": review_sha or "",
    }


def render_phrase_record(
    root: pathlib.Path,
    desc: PhraseActDescriptor,
    slots: PhraseSlots,
    *,
    manifest_sha: str,
    review_sha: str | None = None,
) -> str:
    """Render the dedicated ``decisions/<STEM>-ACT.md`` record from descriptor + slots."""
    vals = _phrase_slot_dict(slots, manifest_sha, review_sha)
    parts: list[str] = [f"# {desc.title}"]
    for label, tmpl in desc.headers:
        parts.append(f"{label}: {tmpl.format(**vals)}")

    if desc.layout == "flat_mirror":
        parts.append(desc.phrase_intro.format(**vals))
        parts.append(f"```text\n{desc.phrase_prefix}: {slots.digest}\n```")
        for para in desc.body_paragraphs:
            parts.append(para.format(**vals))
        return "\n\n".join(parts) + "\n"

    # sectioned_ceremony
    for sec in desc.sections:
        if sec.kind == "manifest_rows_table":
            rows = parse_manifest_rows(
                (root / desc.manifest_path).read_text(encoding="utf-8")
            )
            tbl_lines = ["| Repository-relative artifact | sha256 |", "|---|---|"]
            for sha, path_str in rows:
                tbl_lines.append(f"| `{path_str}` | `{sha}` |")
            sec_blocks: list[str] = []
            if sec.intro:
                sec_blocks.append(sec.intro.format(**vals))
            sec_blocks.append("\n".join(tbl_lines))
            if sec.outro:
                sec_blocks.append(sec.outro.format(**vals))
            sec_body = "\n\n".join(sec_blocks)
        else:
            sec_body = sec.body.format(**vals)
        parts.append(f"## {sec.heading}\n\n{sec_body}")
    return "\n\n".join(parts) + "\n"


def render_phrase_aggregate(
    desc: PhraseActDescriptor,
    slots: PhraseSlots,
    *,
    record_text: str,
    manifest_sha: str,
    review_sha: str | None = None,
) -> str:
    """Render the ``ACCEPTANCE-ACT-RECORD.md`` aggregate block for a phrase act."""
    agg = desc.aggregate
    vals = _phrase_slot_dict(slots, manifest_sha, review_sha)
    if agg.kind == "marker_mirror":
        assert agg.marker is not None
        return (
            f"<!-- {agg.marker}:BEGIN -->\n"
            f"{record_text}"
            f"<!-- {agg.marker}:END -->\n"
        )
    if agg.kind == "marker_template":
        assert agg.marker is not None
        return (
            f"<!-- {agg.marker}:BEGIN -->\n"
            f"{agg.body.format(**vals)}\n"
            f"<!-- {agg.marker}:END -->\n"
        )
    # heading_template
    assert agg.heading is not None
    return (
        f"## {agg.heading.format(**vals)}\n\n"
        f"{agg.body.format(**vals)}\n"
    )


def render_phrase_ledger_row(
    root: pathlib.Path,
    desc: PhraseActDescriptor,
    slots: PhraseSlots,
    record_text: str,
    aggregate_block: str,
    manifest_sha: str,
    *,
    order: int = 0,
    ledger_entries: Sequence[Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Render a derived act-ledger entry matching ``act_ledger.json``'s schema."""
    agg = desc.aggregate
    vals = _phrase_slot_dict(slots, manifest_sha, None)
    entry_id = _ledger_slug(desc.record_path.stem)
    if agg.kind in ("marker_mirror", "marker_template"):
        agg_obj: dict[str, Any] = {
            "kind": "marker",
            "start_marker": f"<!-- {agg.marker}:BEGIN -->",
            "end_marker": f"<!-- {agg.marker}:END -->",
            "sha256": sha256_text(aggregate_block),
        }
    else:
        assert agg.heading is not None
        agg_obj = {
            "kind": "heading",
            "heading": f"## {agg.heading.format(**vals)}",
            "sha256": sha256_text(aggregate_block),
        }
    review_raws = []
    if desc.review is not None and (root / desc.review.path).is_file():
        review_raws.append({
            "path": desc.review.path,
            "sha256": sha256_file(root / desc.review.path),
        })
    manifest_info = (
        {
            "path": desc.manifest_path.as_posix(),
            "sha256": manifest_sha,
        }
        if desc.ledger_manifest
        else None
    )
    raw_subjects: dict[str, str] = {}
    if desc.digest_source == "manifest_row" and desc.digest_target:
        raw_subjects[desc.digest_target] = slots.digest
    elif (root / desc.manifest_path).is_file():
        man_text = (root / desc.manifest_path).read_text(encoding="utf-8")
        if (
            desc.manifest_path.as_posix() == D10_MANIFEST
            or {"[package]", "[base]"} <= set(man_text.splitlines())
        ):
            pkg_rows, _base = parse_d10_manifest(man_text)
            raw_subjects.update(pkg_rows)
        else:
            raw_subjects.update(expand_manifest_subject_rows(man_text))
    subjects, superseded_by, resolved_order = _resolve_ledger_subjects(
        root, entry_id, raw_subjects, order=order, ledger_entries=ledger_entries
    )
    return {
        "id": entry_id,
        "order": resolved_order,
        "record": {
            "path": desc.record_path.as_posix(),
            "sha256": sha256_text(record_text),
        },
        "aggregate_block": agg_obj,
        "manifest": manifest_info,
        "review_raws": review_raws,
        "subjects": subjects,
        "superseded_by": superseded_by,
    }


def _phrase_aggregate_marker_key(
    desc: PhraseActDescriptor, slots: PhraseSlots | None = None
) -> str:
    agg = desc.aggregate
    if agg.kind in ("marker_mirror", "marker_template"):
        return f"<!-- {agg.marker}:BEGIN -->"
    assert agg.heading is not None
    if slots is not None:
        heading = agg.heading.format(
            date=slots.date or "",
            instant=slots.instant or "",
            digest=slots.digest,
            phrase=f"{slots.phrase_prefix}: {slots.digest}",
            manifest_sha256="",
            review_sha256="",
        )
        return f"## {heading}"
    # Prefix before dynamic placeholder for presence probe when record is absent.
    return "## " + agg.heading.split("{", 1)[0]


def phrase_aggregate_copies(
    root: pathlib.Path, desc: PhraseActDescriptor, slots: PhraseSlots | None = None
) -> int:
    key_line = _phrase_aggregate_marker_key(desc, slots)
    agg = aggregate_text(root)
    if slots is None and desc.aggregate.kind == "heading_template":
        return sum(1 for line in agg.splitlines() if line.startswith(key_line))
    return sum(1 for line in agg.splitlines() if line == key_line)


def check_phrase_act(root: pathlib.Path, desc: PhraseActDescriptor) -> int:
    """Verify a phrase-act record and its aggregate block by reading slots from the record."""
    rec = root / desc.record_path
    if not rec.exists():
        copies = phrase_aggregate_copies(root, desc, None)
        if copies:
            print(
                f"FAILED: partial record: {desc.record_path.as_posix()} absent, "
                f"aggregate copies={copies}"
            )
            return 1
        print(f"{desc.key}: not performed")
        return 0
    try:
        text = rec.read_text(encoding="utf-8")
        slots = parse_phrase_act_record(desc, text)
        copies = phrase_aggregate_copies(root, desc, slots)
        if copies != 1:
            raise ValueError(
                f"aggregate block for {desc.key!r} appears {copies} time(s) in "
                f"{AGGREGATE_REL.as_posix()}, expected 1"
            )
        expected_digest, manifest_sha = resolve_phrase_expected_digest(root, desc)
        if slots.digest != expected_digest:
            raise ValueError(
                f"record digest {slots.digest[:12]} does not equal expected manifest "
                f"digest {expected_digest[:12]}"
            )
        review_sha = validate_phrase_review(root, desc, manifest_sha)
        rendered = render_phrase_record(
            root, desc, slots, manifest_sha=manifest_sha, review_sha=review_sha
        )
        if text != rendered:
            raise ValueError("dedicated phrase-act record differs from its regeneration")
        block = render_phrase_aggregate(
            desc, slots, record_text=rendered, manifest_sha=manifest_sha,
            review_sha=review_sha,
        )
        agg = aggregate_text(root)
        if agg.count(block) != 1:
            raise ValueError(
                f"aggregate block for {desc.key!r} differs from its regeneration "
                f"(exact matches={agg.count(block)})"
            )
    except (ValueError, OSError) as exc:
        print(f"FAILED: {exc}")
        return 1
    print(f"recorded {desc.key} phrase act regenerates exactly")
    return 0


def record_phrase_act(
    root: pathlib.Path,
    desc: PhraseActDescriptor,
    phrase: str,
    *,
    date: str | None = None,
    instant: str | None = None,
) -> int:
    """Validate phrase, digest, and review; write dedicated record + aggregate block."""
    try:
        prefix, digest = parse_phrase_string(phrase, desc.phrase_prefix)
        if desc.has_date:
            if not date or not DATE_RE.fullmatch(date):
                raise ValueError("--date must be YYYY-MM-DD")
        if desc.has_instant:
            if instant is None:
                instant = datetime.datetime.now(datetime.timezone.utc).strftime(
                    "%Y-%m-%dT%H:%M:%SZ"
                )
            if not INSTANT_RE.fullmatch(instant):
                raise ValueError("--instant must be YYYY-MM-DDTHH:MM:SSZ")
            if date and not instant.startswith(date + "T"):
                raise ValueError("--instant must fall on --date")
        slots = PhraseSlots(
            phrase_prefix=prefix, digest=digest, date=date, instant=instant
        )
        rec = root / desc.record_path
        if rec.exists():
            raise ValueError(f"act already recorded: {desc.record_path.as_posix()}")
        if phrase_aggregate_copies(root, desc, slots):
            raise ValueError("the aggregate record already carries this act's block")
        expected_digest, manifest_sha = resolve_phrase_expected_digest(root, desc)
        if digest != expected_digest:
            raise ValueError(
                f"phrase digest {digest[:12]} does not match expected manifest "
                f"digest {expected_digest[:12]}"
            )
        review_sha = validate_phrase_review(root, desc, manifest_sha)
        rendered = render_phrase_record(
            root, desc, slots, manifest_sha=manifest_sha, review_sha=review_sha
        )
        block = render_phrase_aggregate(
            desc, slots, record_text=rendered, manifest_sha=manifest_sha,
            review_sha=review_sha,
        )
    except (ValueError, OSError) as exc:
        print(f"FAILED (before writing anything): {exc}")
        return 1

    rec.parent.mkdir(parents=True, exist_ok=True)
    rec.write_text(rendered, encoding="utf-8")
    aggregate = root / AGGREGATE_REL
    body = aggregate.read_text(encoding="utf-8")
    aggregate.write_text(body.rstrip("\n") + "\n\n" + block, encoding="utf-8")
    print(f"wrote {desc.record_path.as_posix()}")
    print(f"appended the {desc.key} block to {AGGREGATE_REL.as_posix()}")
    return 0


def audit_all_phrase_act_records(root: pathlib.Path = ROOT) -> tuple[dict[str, Any], list[str]]:
    """Structurally audit every ``decisions/*-ACT.md`` record against ``ACCEPTANCE-ACT-RECORD.md``.

    Returns ``(summary, findings)`` with exact denominators for phrase-bound vs
    non-phrase (early/plain) records.
    """
    dec = root / DECISIONS
    agg = aggregate_text(root)
    acts = sorted(dec.glob("*-ACT.md"))
    phrase_files: list[str] = []
    non_phrase_files: list[str] = []
    findings: list[str] = []

    for path in acts:
        rel = path.relative_to(root).as_posix()
        text = path.read_text(encoding="utf-8")
        fenced = FENCED_PHRASE_RE.findall(text)
        if not fenced:
            non_phrase_files.append(rel)
            continue
        phrase_files.append(rel)
        prefix, digest = fenced[0]
        phrase_line = f"{prefix}: {digest}"
        exact_hdrs = EXACT_DIGEST_HEADER_RE.findall(text)
        if exact_hdrs and exact_hdrs[0] != digest:
            findings.append(
                f"{rel}: Exact digest header {exact_hdrs[0][:12]} != phrase digest {digest[:12]}"
            )
        if phrase_line not in agg:
            findings.append(
                f"{rel}: phrase line {phrase_line!r} absent from {AGGREGATE_REL.as_posix()}"
            )

    summary = {
        "total_act_files": len(acts),
        "phrase_act_files": len(phrase_files),
        "non_phrase_act_files": len(non_phrase_files),
        "phrase_files": phrase_files,
        "non_phrase_files": non_phrase_files,
    }
    return summary, findings


# ---------------------------------------------------------------------------
# Engine selftest (Rule-6 fixtures across both versioned_signoff & phrase_act)
# ---------------------------------------------------------------------------

def _init_temp_git(tmp: pathlib.Path) -> None:
    run_git(tmp, "init", "-q", check=True)
    run_git(tmp, "config", "user.email", "selftest@invalid", check=True)
    run_git(tmp, "config", "user.name", "Selftest", check=True)
    run_git(tmp, "config", "core.hooksPath", "/dev/null", check=True)


def _commit_all(tmp: pathlib.Path, msg: str) -> str:
    run_git(tmp, "add", "-A", check=True)
    run_git(tmp, "commit", "-q", "-m", msg, check=True)
    return run_git(tmp, "rev-parse", "HEAD", text=True, check=True).stdout.strip()


def engine_selftest() -> list[tuple[str, bool]]:
    """Run mutation fixtures covering every versioned-signoff and phrase-act predicate."""
    results: list[tuple[str, bool]] = []

    def expect(name: str, ok: bool) -> None:
        results.append((name, bool(ok)))

    # --- 1. Phrase-act engine fixtures (flat_mirror + sectioned_ceremony + Rule 6) ---
    with tempfile.TemporaryDirectory(prefix="syzygy-recorder-phrase-") as tdir:
        tmp = pathlib.Path(tdir)
        (tmp / DECISIONS).mkdir(parents=True, exist_ok=True)
        (tmp / AGGREGATE_REL).write_text("# Acceptance act record\n", encoding="utf-8")

        # 1a. manifest_file + flat_mirror + review
        manifest_rel = pathlib.Path("pkg/test-flat/MANIFEST.txt")
        (tmp / manifest_rel).parent.mkdir(parents=True, exist_ok=True)
        hello_sha = sha256_text("hello\n")
        (tmp / manifest_rel).write_text(
            f"# TEST MANIFEST\n{hello_sha}  docs/a.md\n", encoding="utf-8"
        )
        man_sha = sha256_file(tmp / manifest_rel)
        rev_rel = "docs/reviews/R-TEST-FLAT-RAW.md"
        (tmp / rev_rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp / rev_rel).write_text(
            "# Review — test flat\n"
            f"Reviewed commit: {'a' * 40}\n"
            f"Manifest SHA-256: {man_sha}\n"
            "Verdict: CONFIRM\n\n"
            "## Findings\n\nNo findings.\n",
            encoding="utf-8",
        )
        flat_desc = PhraseActDescriptor(
            key="test-flat-act",
            title="Test flat adoption",
            record_path=DECISIONS / "TEST-FLAT-ACT.md",
            layout="flat_mirror",
            phrase_prefix="ADOPT TEST FLAT",
            digest_source="manifest_file",
            manifest_path=manifest_rel,
            has_date=False,
            has_instant=True,
            instant_label="Act instant",
            has_exact_digest_header=False,
            headers=(
                ("Owner", "Tzeusy"),
                ("Act instant", "{instant}"),
                ("Project identity", "project:syzygy"),
            ),
            phrase_intro="The owner performed the act by writing exactly:",
            body_paragraphs=(
                "The argument is the sha256 of pkg/test-flat/MANIFEST.txt.",
                "Confirming review: docs/reviews/R-TEST-FLAT-RAW.md (sha256 {review_sha256})",
            ),
            aggregate=PhraseAggregateSpec(kind="marker_mirror", marker="TEST-FLAT-ACT"),
            review=PhraseReviewSpec(
                path=rev_rel,
                require_commit=True,
                validate_findings=True,
                bind_target="manifest_file",
            ),
            tag="test-flat-2026-10-01",
        )

        # Not performed returns 0
        with contextlib.redirect_stdout(io.StringIO()) as buf:
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act not-performed check exits 0", rc == 0 and "not performed" in buf.getvalue())

        # Wrong phrase prefix refused without writing
        with contextlib.redirect_stdout(io.StringIO()) as buf:
            rc = record_phrase_act(tmp, flat_desc, f"WRONG PREFIX: {man_sha}", instant="2026-10-01T10:00:00Z")
        expect(
            "phrase_act refuses wrong phrase prefix",
            rc == 1 and "wrong phrase prefix" in buf.getvalue()
            and not (tmp / flat_desc.record_path).exists(),
        )

        # Wrong digest refused without writing
        with contextlib.redirect_stdout(io.StringIO()) as buf:
            rc = record_phrase_act(tmp, flat_desc, f"ADOPT TEST FLAT: {'0' * 64}", instant="2026-10-01T10:00:00Z")
        expect(
            "phrase_act refuses wrong digest",
            rc == 1 and "does not match expected manifest" in buf.getvalue()
            and not (tmp / flat_desc.record_path).exists(),
        )

        # Happy record + check
        with contextlib.redirect_stdout(io.StringIO()):
            rc = record_phrase_act(tmp, flat_desc, f"ADOPT TEST FLAT: {man_sha}", instant="2026-10-01T10:00:00Z")
        expect("phrase_act records flat_mirror cleanly", rc == 0 and (tmp / flat_desc.record_path).is_file())
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check passes on fresh flat_mirror record", rc == 0)

        # Duplicate record refused
        with contextlib.redirect_stdout(io.StringIO()) as buf:
            rc = record_phrase_act(tmp, flat_desc, f"ADOPT TEST FLAT: {man_sha}", instant="2026-10-01T10:00:00Z")
        expect("phrase_act refuses already-recorded act", rc == 1 and "already recorded" in buf.getvalue())

        # Mutate dedicated record: wrong phrase prefix fails --check
        orig_rec = (tmp / flat_desc.record_path).read_text(encoding="utf-8")
        (tmp / flat_desc.record_path).write_text(
            orig_rec.replace("ADOPT TEST FLAT:", "SIGN TEST FLAT:"), encoding="utf-8"
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on wrong phrase in record", rc == 1)

        # Mutate dedicated record: wrong digest fails --check
        (tmp / flat_desc.record_path).write_text(
            orig_rec.replace(man_sha, "f" * 64), encoding="utf-8"
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on wrong digest in record", rc == 1)

        # Mutate dedicated record: altered prose fails --check
        (tmp / flat_desc.record_path).write_text(
            orig_rec.replace("The argument is the sha256", "Altered prose sentence"), encoding="utf-8"
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on altered prose in record", rc == 1)
        (tmp / flat_desc.record_path).write_text(orig_rec, encoding="utf-8")

        # Mutate aggregate block: tampered block fails --check
        orig_agg = (tmp / AGGREGATE_REL).read_text(encoding="utf-8")
        (tmp / AGGREGATE_REL).write_text(
            orig_agg.replace("The argument is the sha256", "Tampered aggregate prose"), encoding="utf-8"
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on tampered aggregate block", rc == 1)

        # Duplicated aggregate block fails --check
        (tmp / AGGREGATE_REL).write_text(orig_agg + "\n" + orig_agg, encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on duplicated aggregate block", rc == 1)
        (tmp / AGGREGATE_REL).write_text(orig_agg, encoding="utf-8")

        # Mutate review head digest -> fails --check
        orig_rev = (tmp / rev_rel).read_text(encoding="utf-8")
        (tmp / rev_rel).write_text(orig_rev.replace(man_sha, "1" * 64), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails when review head digest disagrees with manifest", rc == 1)
        (tmp / rev_rel).write_text(orig_rev, encoding="utf-8")

        # Partial record (aggregate exists, dedicated missing) fails --check
        (tmp / flat_desc.record_path).unlink()
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on partial record (aggregate without dedicated)", rc == 1)
        (tmp / flat_desc.record_path).write_text(orig_rec, encoding="utf-8")

        # 1b. sectioned_ceremony + manifest_row + Exact digest header + heading_template
        (tmp / "policy.json").write_text("policy body\n", encoding="utf-8")
        row_sha = sha256_text("policy body\n")
        row_man_rel = pathlib.Path("pkg/test-row/MANIFEST.txt")
        (tmp / row_man_rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp / row_man_rel).write_text(
            f"# ROW MANIFEST\n{row_sha}  policy.json  [variant: span]\n", encoding="utf-8"
        )
        sec_desc = PhraseActDescriptor(
            key="test-row-act",
            title="Owner act — test row",
            record_path=DECISIONS / "TEST-ROW-ACT.md",
            layout="sectioned_ceremony",
            phrase_prefix="APPROVE TEST ROW",
            digest_source="manifest_row",
            manifest_path=row_man_rel,
            digest_target="policy.json",
            digest_variant="span",
            has_date=True,
            has_instant=True,
            instant_label="Recorded at (UTC)",
            has_exact_digest_header=True,
            headers=(
                ("Date", "{date}"),
                ("Recorded at (UTC)", "{instant}"),
                ("Exact digest (SHA-256)", "`{digest}`"),
            ),
            sections=(
                PhraseSectionSpec(
                    heading="Ceremony",
                    kind="template",
                    body="```text\n{phrase}\n```\n\nManifest SHA-256: `{manifest_sha256}`.",
                ),
                PhraseSectionSpec(
                    heading="Signed artifacts",
                    kind="manifest_rows_table",
                    outro="All rows take effect together.",
                ),
            ),
            aggregate=PhraseAggregateSpec(
                kind="heading_template",
                heading="Test row act — performed {date}",
                body="```text\n{phrase}\n```\n\nRecorded at `{instant}`.",
            ),
            tag="test-row-2026-10-02",
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = record_phrase_act(
                tmp, sec_desc, f"APPROVE TEST ROW: {row_sha}",
                date="2026-10-02", instant="2026-10-02T12:00:00Z",
            )
        expect("phrase_act records sectioned_ceremony + manifest_row cleanly", rc == 0)
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, sec_desc)
        expect("phrase_act --check passes on sectioned_ceremony + manifest_rows_table", rc == 0)

        # Mutate Exact digest header so it disagrees with phrase digest
        orig_sec = (tmp / sec_desc.record_path).read_text(encoding="utf-8")
        (tmp / sec_desc.record_path).write_text(
            orig_sec.replace(f"Exact digest (SHA-256): `{row_sha}`", f"Exact digest (SHA-256): `{'e' * 64}`"),
            encoding="utf-8",
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, sec_desc)
        expect("phrase_act --check fails when Exact digest header disagrees with phrase", rc == 1)

        # Mutate Recorded at (UTC) date mismatch
        (tmp / sec_desc.record_path).write_text(
            orig_sec.replace("2026-10-02T12:00:00Z", "2026-10-03T12:00:00Z"),
            encoding="utf-8",
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_phrase_act(tmp, sec_desc)
        expect("phrase_act --check fails when UTC instant date disagrees with Date", rc == 1)
        (tmp / sec_desc.record_path).write_text(orig_sec, encoding="utf-8")

        # Ledger row rendering produces exact record & aggregate hashes
        row_man_sha = sha256_file(tmp / row_man_rel)
        agg_rendered = render_phrase_aggregate(
            sec_desc,
            PhraseSlots("APPROVE TEST ROW", row_sha, "2026-10-02", "2026-10-02T12:00:00Z"),
            record_text=orig_sec,
            manifest_sha=row_man_sha,
        )
        ledger_row = render_phrase_ledger_row(
            tmp, sec_desc,
            PhraseSlots("APPROVE TEST ROW", row_sha, "2026-10-02", "2026-10-02T12:00:00Z"),
            orig_sec, agg_rendered, row_man_sha,
        )
        expect(
            "phrase_act ledger row carries exact record, aggregate, manifest, and subject disposition",
            ledger_row["record"]["sha256"] == sha256_text(orig_sec)
            and ledger_row["aggregate_block"]["sha256"] == sha256_text(agg_rendered)
            and ledger_row["manifest"]["sha256"] == row_man_sha
            and ledger_row["subjects"] == [
                {"path": "policy.json", "sha256": row_sha, "disposition": "current"}
            ],
        )

        # Unclassified subject drift on disk fails closed in render_phrase_ledger_row
        (tmp / "policy.json").write_text("drifted policy body\n", encoding="utf-8")
        drift_failed = False
        try:
            render_phrase_ledger_row(
                tmp, sec_desc,
                PhraseSlots("APPROVE TEST ROW", row_sha, "2026-10-02", "2026-10-02T12:00:00Z"),
                orig_sec, agg_rendered, row_man_sha,
            )
        except ValueError as exc:
            drift_failed = "unclassified subject drift" in str(exc)
        expect("phrase_act ledger row fails closed on unclassified subject drift", drift_failed)
        (tmp / "policy.json").write_text("policy body\n", encoding="utf-8")

    # --- 2. Versioned sign-off fixtures (fresh git repo, every check predicate) ---
    with tempfile.TemporaryDirectory(prefix="syzygy-recorder-vs-") as tdir:
        tmp = pathlib.Path(tdir)
        _init_temp_git(tmp)
        (tmp / DECISIONS).mkdir(parents=True, exist_ok=True)
        (tmp / AGGREGATE_REL).write_text("# Acceptance act record\n", encoding="utf-8")
        (tmp / "pkg/stub").mkdir(parents=True, exist_ok=True)
        (tmp / "pkg/stub/STUB-MANIFEST.txt").write_text("reviewed bytes\n", encoding="utf-8")
        subj_sha = sha256_file(tmp / "pkg/stub/STUB-MANIFEST.txt")
        commit = _commit_all(tmp, "initial stub package")

        rev_rel = "docs/reviews/R-STUB-RAW.md"
        (tmp / rev_rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp / rev_rel).write_text(
            "# Review — stub-pkg\n"
            f"Reviewed commit: {commit}\n"
            f"Manifest SHA-256: {subj_sha}\n"
            "Verdict: CONFIRM\n\n"
            "## Findings\n\nNo findings.\n",
            encoding="utf-8",
        )
        vs_pkg = Package(
            key="stub-pkg",
            title="Stub package",
            kind="behavior amendment",
            candidate=pathlib.Path("pkg/stub"),
            record_stem="STUB-PKG",
            check=lambda root: [],
            apply=lambda root: ((root / "applied.txt").write_text("ok\n", encoding="utf-8"), 0)[1],
            applied=lambda root: (root / "applied.txt").is_file(),
            subject=pathlib.Path("pkg/stub/STUB-MANIFEST.txt"),
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = record_versioned_signoff(
                tmp, vs_pkg, "1.0", "2026-10-02", 'Selected "Sign off v1.0"', rev_rel, None
            )
        expect("versioned_signoff records & applies cleanly", rc == 0)
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_versioned_signoff(tmp, vs_pkg, "1.0")
        expect("versioned_signoff --check passes on fresh record", rc == 0)

        rec_path = tmp / record_rel(vs_pkg, "1.0")
        orig_vs = rec_path.read_text(encoding="utf-8")
        rec_path.write_text(orig_vs.replace("Every\nexclusion", "Altered\nexclusion"), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_versioned_signoff(tmp, vs_pkg, "1.0")
        expect("versioned_signoff --check fails on altered prose", rc == 1)
        rec_path.write_text(orig_vs, encoding="utf-8")

        orig_agg = (tmp / AGGREGATE_REL).read_text(encoding="utf-8")
        (tmp / AGGREGATE_REL).write_text(orig_agg.replace("recorded 2026-10-02", "recorded 2026-10-09"), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_versioned_signoff(tmp, vs_pkg, "1.0")
        expect("versioned_signoff --check fails on tampered aggregate block", rc == 1)
        (tmp / AGGREGATE_REL).write_text(orig_agg, encoding="utf-8")

        (tmp / "applied.txt").unlink()
        with contextlib.redirect_stdout(io.StringIO()):
            rc = check_versioned_signoff(tmp, vs_pkg, "1.0")
        expect("versioned_signoff --check fails when latest version is not applied", rc == 1)
        (tmp / "applied.txt").write_text("ok\n", encoding="utf-8")

        vs_ledger = render_versioned_ledger_row(
            tmp, vs_pkg, "1.0", orig_vs,
            render_aggregate(vs_pkg, "1.0", "2026-10-02", rev_rel, "CONFIRM", None),
            rev_rel,
        )
        expect(
            "versioned_signoff ledger row carries exact record & manifest digests",
            vs_ledger["record"]["sha256"] == sha256_text(orig_vs)
            and vs_ledger["manifest"]["sha256"] == subj_sha,
        )

    return results


# ---------------------------------------------------------------------------
# Unified CLI
# ---------------------------------------------------------------------------

def main(
    argv: list[str],
    *,
    root: pathlib.Path = ROOT,
    p115_apply_fn: Callable[[pathlib.Path], int] | None = None,
    p115_record_fn: Callable[..., int] | None = None,
) -> int:
    parser = argparse.ArgumentParser(
        description="Descriptor-driven governance act recorder (versioned sign-offs and phrase acts)."
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--list", action="store_true", help="List all registered act descriptors")
    mode.add_argument("--check", metavar="KEY", help="Verify a recorded act (reads slots from record)")
    mode.add_argument("--check-all", action="store_true", help="Verify all committed versioned sign-offs and phrase-act shapes")
    mode.add_argument("--record", metavar="KEY", help="Record a versioned sign-off or phrase act")
    mode.add_argument("--render", metavar="KEY", help="Render record + aggregate + ledger row from committed slots")
    mode.add_argument("--selftest", action="store_true", help="Run engine Rule-6 mutation fixtures")
    parser.add_argument("--version", help="Version M.m (versioned sign-offs)")
    parser.add_argument("--date", help="Act date YYYY-MM-DD")
    parser.add_argument("--instant", help="UTC instant YYYY-MM-DDTHH:MM:SSZ")
    parser.add_argument("--review", help="Repo-relative raw review path (versioned sign-offs)")
    parser.add_argument("--disposition", help="Repo-relative disposition path (notes-only)")
    parser.add_argument("--owner-selection-quote", dest="quote", help="Owner option selection quote")
    parser.add_argument("--option", action="append", default=[], help="Repeatable owner option")
    parser.add_argument("--phrase", help="Exact owner phrase `<PREFIX>: <64-hex>` (phrase acts)")
    args = parser.parse_args(argv)

    if args.selftest:
        res = engine_selftest()
        failing = sum(0 if ok else 1 for _name, ok in res)
        for name, ok in res:
            print(f"{'PASS' if ok else 'FAIL'} {name}")
        print(f"{len(res)} fixtures, {failing} failing")
        return 0 if failing == 0 else 1

    vs_pkgs = load_versioned_signoffs(p115_apply_fn=p115_apply_fn)
    phrase_acts = load_phrase_acts()

    if args.list:
        print(f"versioned_signoff ({len(vs_pkgs)} descriptors):")
        for k in sorted(vs_pkgs):
            print(f"  {k}")
        print(f"phrase_act ({len(phrase_acts)} descriptors):")
        for k in sorted(phrase_acts):
            print(f"  {k}")
        return 0

    if args.check_all:
        dec = root / DECISIONS
        failures = 0
        signoff_files = sorted(dec.glob("*-SIGNOFF-v*.md"))
        for f in signoff_files:
            txt = f.read_text(encoding="utf-8")
            m_pkg = re.search(r"^Package: (\S+)$", txt, re.MULTILINE)
            m_ver = re.search(r"^Version: (\S+)$", txt, re.MULTILINE)
            if not m_pkg or not m_ver:
                print(f"FAILED: {f.name} missing Package or Version line")
                failures += 1
                continue
            pkg = package_for(vs_pkgs, m_pkg.group(1), m_ver.group(1))
            if pkg is None:
                print(f"FAILED: unknown package {m_pkg.group(1)}@{m_ver.group(1)}")
                failures += 1
                continue
            if check_versioned_signoff(root, pkg, m_ver.group(1)) != 0:
                failures += 1
        for k in sorted(phrase_acts):
            if check_phrase_act(root, phrase_acts[k]) != 0:
                failures += 1
        summary, audit_findings = audit_all_phrase_act_records(root)
        for af in audit_findings:
            print(f"FAILED: {af}")
            failures += 1
        print(
            f"checked {len(signoff_files)} versioned sign-offs, "
            f"{len(phrase_acts)} phrase-act templates, and audited "
            f"{summary['phrase_act_files']}/{summary['total_act_files']} phrase-act files "
            f"({summary['non_phrase_act_files']} non-phrase): {failures} failure(s)"
        )
        return 0 if failures == 0 else 1

    key = args.check or args.record or args.render
    if key in phrase_acts:
        desc = phrase_acts[key]
        if args.check:
            return check_phrase_act(root, desc)
        if args.record:
            if not args.phrase:
                parser.error("--phrase is required with --record for a phrase act")
            return record_phrase_act(root, desc, args.phrase, date=args.date, instant=args.instant)
        # --render
        rec = root / desc.record_path
        if not rec.is_file():
            print(f"FAILED: {desc.record_path.as_posix()} does not exist")
            return 1
        slots = parse_phrase_act_record(desc, rec.read_text(encoding="utf-8"))
        _exp, man_sha = resolve_phrase_expected_digest(root, desc)
        rev_sha = validate_phrase_review(root, desc, man_sha)
        rec_out = render_phrase_record(root, desc, slots, manifest_sha=man_sha, review_sha=rev_sha)
        agg_out = render_phrase_aggregate(desc, slots, record_text=rec_out, manifest_sha=man_sha, review_sha=rev_sha)
        ledger = render_phrase_ledger_row(root, desc, slots, rec_out, agg_out, man_sha)
        print(json.dumps({
            "key": desc.key,
            "record_sha256": sha256_text(rec_out),
            "aggregate_sha256": sha256_text(agg_out),
            "ledger_row": ledger,
        }, indent=2))
        return 0

    if key in vs_pkgs:
        if not args.version:
            parser.error("--version is required for a versioned sign-off")
        pkg = package_for(vs_pkgs, key, args.version)
        assert pkg is not None
        if args.check:
            return check_versioned_signoff(root, pkg, args.version)
        if args.record:
            for needed in ("date", "review", "quote"):
                if not getattr(args, needed):
                    flag = "--owner-selection-quote" if needed == "quote" else f"--{needed}"
                    parser.error(f"{flag} is required with --record")
            return record_versioned_signoff(
                root, pkg, args.version, args.date, args.quote,
                args.review, args.disposition, frozenset(args.option),
                instant=args.instant, p115_record_fn=p115_record_fn,
            )
        # --render
        rec = root / record_rel(pkg, args.version)
        if not rec.is_file():
            print(f"FAILED: {record_rel(pkg, args.version).as_posix()} does not exist")
            return 1
        txt = rec.read_text(encoding="utf-8")
        f = parse_record(txt)
        disp = None if f["Disposition"] == "none" else f["Disposition"]
        instant_vals = RECORDED_RE.findall(txt)
        inst = instant_vals[0] if (pkg.installed is not None and len(instant_vals) == 1) else None
        versions = recorded_versions(root, pkg)
        latest = bool(versions) and versions[-1] == tuple(int(x) for x in args.version.split("."))
        repl_sha = None
        if pkg.installed is not None and not latest:
            shas = INSTALLED_SHA_LINE_RE.findall(txt)
            repl_sha = shas[0] if len(shas) == 1 else None
        rec_out = render_record(
            pkg, args.version, f["Date"], f["Owner selection"], f["Review"],
            f["Reviewed commit"], f["Review verdict"], disp, parse_options(pkg, txt),
            root=root, instant=inst, rows=recorded_rows(pkg, txt), installed_sha=repl_sha,
        )
        agg_out = render_aggregate(pkg, args.version, f["Date"], f["Review"], f["Review verdict"], disp)
        ledger = render_versioned_ledger_row(root, pkg, args.version, rec_out, agg_out, f["Review"])
        print(json.dumps({
            "key": pkg.key,
            "version": args.version,
            "record_sha256": sha256_text(rec_out),
            "aggregate_sha256": sha256_text(agg_out),
            "ledger_row": ledger,
        }, indent=2))
        return 0

    covered = sorted(k for k in vs_pkgs if "@" not in k) + sorted(phrase_acts)
    print(f"unknown act key {key!r}; covered: {covered}")
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
