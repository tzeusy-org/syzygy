"""Descriptor-driven PatchPackage engine for governed candidate packages.

Extends ``pwb_requirement_amendment`` into one stdlib-only (Python 3.10+) engine
driven by JSON descriptors under ``scripts/syzygy_gov/descriptors/*.json``.

States: ``absent``, ``unapplied``, ``applied``, ``neither``.
Operations: ``build``, ``verify``, ``apply``, ``regenerate_governing_patch``.
CLI: ``python3 -m syzygy_gov.package <descriptor_or_id> --check|--write|--diff|--apply|--manifest-digest|--state|--selftest``
"""

from __future__ import annotations

import argparse
import collections
from collections.abc import Callable, Mapping, Sequence
import contextlib
import dataclasses
import importlib
import io
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any

from syzygy_gov.digest import sha256_hex as sha256
from syzygy_gov.manifest import ROW_RE, format_manifest_rows, parse_manifest_rows
from syzygy_gov.patch import (
    DIFF_TARGET_RE,
    apply_patches as _apply_patches,
    patch_files as _patch_files,
    patch_target,
    patch_targets,
    unified_patch,
)

ROOT = pathlib.Path(__file__).resolve().parents[2]
DESCRIPTORS_DIR = pathlib.Path(__file__).resolve().parent / "descriptors"
DESCRIPTOR_SCHEMA = "syzygy-patch-package/1"

STATE_ABSENT, STATE_UNAPPLIED, STATE_APPLIED, STATE_NEITHER = (
    "absent", "unapplied", "applied", "neither",
)
VALID_MANIFEST_FORMATS = frozenset({"sha256_manifest", "proposed_subjects_json", "none"})
VALID_BASE_MODES = frozenset({"direct", "reverse_if_applied", "prior_chain", "predecessor_records"})

# --- PWB requirement-amendment constants (kept for performed builders) -------

CHANGE = pathlib.Path("openspec/changes/polaris-project-wide-butlers-model")
CANDIDATES = pathlib.Path(".syzygy/governance/contracts/candidates")
SPEC = CHANGE / "specs/polaris-project-wide-butlers-model/spec.md"
GOVERNING = CHANGE / "GOVERNING-DEPENDENCIES.md"
CONTRACT_COVERAGE = CHANGE / "CONTRACT-COVERAGE.md"
COVERAGE_SCRIPT = pathlib.Path("scripts/build_polaris_project_wide_contract_coverage.py")
CONTRACT_INDEX = CANDIDATES / "05-CONTRACT-INDEX.yaml"
DECISIONS = pathlib.Path(".syzygy/governance/decisions")

BEHAVIOR_SUBJECTS = tuple(sorted((
    CHANGE / ".openspec.yaml",
    CHANGE / "CAPABILITY-COVERAGE.md",
    CHANGE / "CONTRACT-COVERAGE-REPAIR-DELTA.md",
    CONTRACT_COVERAGE,
    GOVERNING,
    CHANGE / "contract-coverage-matrix/RFC-0001-0003.md",
    CHANGE / "contract-coverage-matrix/RFC-0004-0006.md",
    CHANGE / "contract-coverage-matrix/RFC-0007-0009.md",
    CHANGE / "design.md",
    CHANGE / "proposal.md",
    SPEC,
), key=lambda p: p.as_posix()))
PATCHED = frozenset({GOVERNING, SPEC})
DERIVED = frozenset({GOVERNING})

PERFORMED_SIBLINGS = {
    "pwb-container-shape-profile-amendment": "PWB-CONTAINER-SHAPE-PROFILE-AMENDMENT-SIGNOFF-v1.0.md",
    "pwb-dismissal-expiry-amendment": "PWB-DISMISSAL-EXPIRY-AMENDMENT-SIGNOFF-v1.0.md",
    "pwb-exact-source-render-mode-scenario": "PWB-EXACT-SOURCE-RENDER-MODE-AMENDMENT-ACT.md",
    "pwb-item-depth-amendment": "PWB-ITEM-DEPTH-AMENDMENT-SIGNOFF-v1.0.md",
    "pwb-machine-view-amendment": "PWB-MACHINE-VIEW-AMENDMENT-ACT.md",
    "pwb-missing-currency-disclosure-scenario": "PWB-MISSING-CURRENCY-DISCLOSURE-SCENARIO-SIGNOFF-v1.0.md",
    "pwb-opening-band-scenario": "PWB-OPENING-BAND-SCENARIO-ACT.md",
    "pwb-readability-successor": "PWB-READABILITY-SUCCESSOR-SIGNOFF-v1.0.md",
    "pwb-tree-framing-amendment": "PWB-TREE-FRAMING-AMENDMENT-SIGNOFF-v1.0.md",
    "pwb-anchor-resolution-amendment": "PWB-ANCHOR-RESOLUTION-AMENDMENT-SIGNOFF-v1.0.md",
    "pwb-class-granular-extraction-amendment": "PWB-CLASS-GRANULAR-EXTRACTION-AMENDMENT-SIGNOFF-v1.0.md",
    "pwb-accessible-name-amendment": "PWB-ACCESSIBLE-NAME-AMENDMENT-SIGNOFF-v1.0.md",
    "pwb-opening-index-amendment": "PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md",
}
DECLINED_SIBLINGS = frozenset({"pwb-scoped-attributes-amendment"})
PENDING_SIBLINGS = frozenset({"pwb-release-label-amendment"})

SOURCE_RE = re.compile(r"^> Source: `spec\.md` sha256 `([0-9a-f]{64})` — ", re.MULTILINE)
WARRANTS_RE = re.compile(r"^```yaml\nwarrants:\n.*?^```$", re.MULTILINE | re.DOTALL)
EXACT_DIGEST_RE = re.compile(r"^Exact digest \(SHA-256\): `([0-9a-f]{64})`\s*$", re.MULTILINE)

PRIOR_STATE_ADOPTED = "this package adopted: current bytes with this patch reversed"
PRIOR_STATE_PRIOR_ADOPTED = ".18 adopted: current bytes"
PRIOR_STATE_SUPERSEDED = ".18 adopted, then superseded by a performed act: current bytes"
PRIOR_STATE_PENDING = ".18 pending: current bytes + .18 patch"
PRIOR_APPLICABLE_STATES = frozenset({PRIOR_STATE_PRIOR_ADOPTED, PRIOR_STATE_SUPERSEDED})

_REQ_RE = re.compile(r"^### Requirement: (.+)$", re.M)
_SCENARIO_RE = re.compile(r"^#### Scenario: (.+)$", re.M)
_ID_RE = re.compile(r"^ID: (REQ-[a-z0-9-]+)$", re.M)
_AFFECTED_FENCE_RE = re.compile(r"^```affected-ids\n(.*?)^```$", re.M | re.S)
_CLAUSE_RE = re.compile(
    r"^### (\S+) — `([^`]+)` — .*?\nCurrent:\n\n```text\n(.*?)\n```\n\nProposed:\n\n```text\n(.*?)\n```$",
    re.M | re.S,
)
_QUOTED_RE = re.compile(r'"([^"\n]{12,})"')


# --- Path, dynamic import, and git-apply helpers -----------------------------


def _safe_rel(value: Any, *, field: str = "path") -> pathlib.Path:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"descriptor {field} must be a non-empty relative path")
    rel = pathlib.Path(value)
    if rel.is_absolute() or ".." in rel.parts:
        raise ValueError(f"descriptor {field} escapes repository root: {value!r}")
    return rel


def _opt_rel(value: Any, *, field: str) -> pathlib.Path | None:
    return None if value is None else _safe_rel(value, field=field)


def _load_script_module(module_name: str, root: pathlib.Path = ROOT) -> Any:
    scripts_dir = str((root / "scripts").resolve())
    if scripts_dir not in sys.path:
        sys.path.insert(0, scripts_dir)
    return importlib.import_module(module_name)


def _load_hook(spec: str, root: pathlib.Path = ROOT) -> Callable[..., Any]:
    if ":" not in spec:
        raise ValueError(f"hook must be 'module:function', got {spec!r}")
    mod_name, attr_name = spec.split(":", 1)
    fn = getattr(_load_script_module(mod_name, root), attr_name, None)
    if not callable(fn):
        raise ValueError(f"hook {spec!r} is not callable")
    return fn


def _git_apply_isolated(
    scratch: pathlib.Path, patch: pathlib.Path, *, reverse: bool = False, include: str | None = None
) -> subprocess.CompletedProcess:
    env = {**os.environ, "GIT_CEILING_DIRECTORIES": str(scratch.parent)}
    cmd = ["git", "apply", "--whitespace=nowarn"]
    if reverse:
        cmd.append("-R")
    if include is not None:
        cmd.extend(["--include", include])
    cmd.append(str(patch.resolve()))
    return subprocess.run(cmd, cwd=scratch, env=env, capture_output=True, text=True)


def git_apply_single(
    patch: pathlib.Path,
    target_rel: pathlib.Path,
    body: bytes,
    *,
    reverse: bool = False,
    label: str | None = None,
) -> bytes:
    """Apply or reverse-apply ``patch`` over ``body`` at ``target_rel`` in scratch."""
    if not patch.is_file():
        raise ValueError(f"missing patch: {patch.name}")
    with tempfile.TemporaryDirectory() as tmp:
        scratch = pathlib.Path(tmp) / "tree"
        dest = scratch / target_rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(body)
        done = _git_apply_isolated(scratch, patch, reverse=reverse)
        if done.returncode != 0:
            if label is not None:
                raise ValueError(f"{patch.name} ({label}) does not apply to {target_rel.as_posix()}: {done.stderr.strip()}")
            direction = "reverse-apply" if reverse else "apply"
            raise ValueError(f"{patch.name} does not {direction} over {target_rel.as_posix()}: {done.stderr.strip()}")
        return dest.read_bytes()


# --- Spec sections, affected-ids, semantic delta & sibling quotation checks --


def spec_sections(text: str) -> dict[str, tuple[str, dict[str, str], str]]:
    out: dict[str, tuple[str, dict[str, str], str]] = {}
    starts = [m.start() for m in _REQ_RE.finditer(text)]
    out["opening"] = (text[:starts[0]] if starts else text, {}, "")
    for i, start in enumerate(starts):
        chunk = text[start:starts[i + 1] if i + 1 < len(starts) else len(text)]
        ident = _ID_RE.search(chunk)
        req_m = _REQ_RE.match(chunk)
        assert req_m is not None
        key = ident.group(1) if ident else req_m.group(1)
        scen = list(_SCENARIO_RE.finditer(chunk))
        body = chunk[:scen[0].start()] if scen else chunk
        scenarios, form = {}, ""
        for j, m in enumerate(scen):
            piece = chunk[m.start():scen[j + 1].start() if j + 1 < len(scen) else len(chunk)]
            cut = piece.find("\nForm: ")
            if cut != -1:
                form, piece = piece[cut:], piece[:cut + 1]
            scenarios[m.group(1)] = piece
        out[key] = (body, scenarios, form)
    return out


def compute_affected_ids(before: bytes, after: bytes) -> str:
    """Compute the deterministic ``affected-ids`` block between two spec texts."""
    old, new = spec_sections(before.decode("utf-8")), spec_sections(after.decode("utf-8"))
    lines: list[str] = []
    for key in list(dict.fromkeys([*old, *new])):
        if key not in old or key not in new:
            lines.append(f"{key}: {'added' if key not in old else 'removed'}")
            continue
        (ob, os_, of), (nb, ns, nf) = old[key], new[key]
        parts = (["requirement text changed"] if ob != nb else []) + (["test form changed"] if of != nf else [])
        changed = [t for t in os_ if t in ns and os_[t] != ns[t]]
        added = [t for t in ns if t not in os_]
        removed = [t for t in os_ if t not in ns]
        if parts or changed or added or removed:
            lines.append(f"{key}: {'; '.join(parts) or 'requirement text unchanged'}")
            lines += [f"  scenario changed: {t}" for t in changed]
            lines += [f"  scenario added: {t}" for t in added]
            lines += [f"  scenario removed: {t}" for t in removed]
        else:
            lines.append(f"{key}: unchanged")
    return "\n".join(lines) + "\n"


def delta_clause_findings(
    root: pathlib.Path,
    delta_rel: pathlib.Path,
    spec_rel: pathlib.Path,
    targets: Sequence[pathlib.Path],
    before: Mapping[pathlib.Path, bytes],
    after: Mapping[pathlib.Path, bytes],
) -> list[str]:
    delta_path = root / delta_rel
    if not delta_path.is_file():
        return [f"{delta_rel.as_posix()} is absent"]
    text = delta_path.read_text(encoding="utf-8")
    findings: list[str] = []
    fences = _AFFECTED_FENCE_RE.findall(text)
    if len(fences) != 1:
        findings.append(f"{delta_rel.as_posix()}: carries {len(fences)} affected-ids blocks, not one")
    elif fences[0] != compute_affected_ids(before[spec_rel], after[spec_rel]):
        findings.append(f"{delta_rel.as_posix()}: the affected-ids block is not the computed one; regenerate it with --print-affected-ids")
    by_name = {rel.name: rel for rel in targets}
    clauses = _CLAUSE_RE.findall(text)
    if not clauses:
        findings.append(f"{delta_rel.as_posix()}: no clause blocks found")
    work = {rel: data.decode("utf-8") for rel, data in before.items()}
    seen: set[str] = set()
    for ident, name, old, new in clauses:
        if ident in seen:
            findings.append(f"{delta_rel.as_posix()}: clause {ident} appears twice")
        seen.add(ident)
        rel = by_name.get(name)
        if rel is None:
            findings.append(f"{delta_rel.as_posix()}: clause {ident} names no target ({name})")
            continue
        count = work[rel].count(old)
        if count != 1:
            findings.append(f"{delta_rel.as_posix()}: clause {ident}'s Current block occurs {count} times in {name}, not once")
            continue
        work[rel] = work[rel].replace(old, new)
    for rel in targets:
        if work[rel].encode("utf-8") != after[rel]:
            findings.append(f"{delta_rel.as_posix()}: the clause blocks do not reproduce the proposed {rel.name}")
    return findings


def sibling_quotation_findings(
    root: pathlib.Path, siblings: Sequence[pathlib.Path], before_spec: bytes, after_spec: bytes, version: str
) -> list[str]:
    old, new = before_spec.decode("utf-8"), after_spec.decode("utf-8")
    findings: list[str] = []
    for rel in siblings:
        if (root / rel).is_file():
            for quoted in sorted(set(_QUOTED_RE.findall((root / rel).read_text(encoding="utf-8")))):
                if quoted in old and quoted not in new:
                    findings.append(f'{rel.as_posix()} quotes "{quoted[:60]}...", which the v{version} spec no longer carries')
    return findings


# --- Descriptor schema -------------------------------------------------------


@dataclasses.dataclass(frozen=True)
class PackageSubject:
    key: str
    path: pathlib.Path
    patch: str | None = None
    derived: bool = False
    act_type: str | None = None
    predecessor_record: pathlib.Path | None = None
    record: pathlib.Path | None = None
    locate: str | None = None

    @property
    def predecessor(self) -> pathlib.Path | None:
        return self.predecessor_record

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> PackageSubject:
        path = _safe_rel(data["path"], field="subjects[].path")
        patch = data.get("patch")
        if patch is not None and (not isinstance(patch, str) or "/" in patch or "\\" in patch or not patch.endswith(".patch")):
            raise ValueError(f"invalid subject patch filename: {patch!r}")
        return cls(
            key=str(data.get("key") or path.name),
            path=path,
            patch=patch,
            derived=bool(data.get("derived", False)),
            act_type=data.get("act_type"),
            predecessor_record=_opt_rel(data.get("predecessor_record"), field="subjects[].predecessor_record"),
            record=_opt_rel(data.get("record"), field="subjects[].record"),
            locate=data.get("locate"),
        )


@dataclasses.dataclass(frozen=True)
class ManifestSpec:
    path: pathlib.Path | None = None
    format: str = "sha256_manifest"
    header_lines: tuple[str, ...] = ()
    base_note: str | None = None
    sort_by_path: bool = True
    require_present: bool = True

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> ManifestSpec:
        if not data:
            return cls(path=None, format="none")
        fmt = str(data.get("format", "sha256_manifest"))
        if fmt not in VALID_MANIFEST_FORMATS:
            raise ValueError(f"unsupported manifest format: {fmt!r}")
        path = _opt_rel(data.get("path"), field="manifest.path")
        if fmt != "none" and path is None:
            raise ValueError(f"manifest.path is required when manifest.format is {fmt!r}")
        return cls(
            path=path,
            format=fmt,
            header_lines=tuple(str(x) for x in data.get("header_lines", ())),
            base_note=data.get("base_note"),
            sort_by_path=bool(data.get("sort_by_path", True)),
            require_present=bool(data.get("require_present", True)),
        )


@dataclasses.dataclass(frozen=True)
class GoverningPatchSpec:
    spec_path: pathlib.Path
    governing_path: pathlib.Path
    patch_name: str = "GOVERNING-DEPENDENCIES.md.patch"
    generator_module: str = "build_polaris_project_wide_spec_dependencies"
    coverage_script: pathlib.Path | None = None
    contract_coverage_path: pathlib.Path | None = None
    contract_index_path: pathlib.Path | None = None
    extra_copy_scripts: tuple[pathlib.Path, ...] = ()
    extra_copy_dirs: tuple[pathlib.Path, ...] = ()

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> GoverningPatchSpec | None:
        if not data:
            return None
        return cls(
            spec_path=_safe_rel(data["spec_path"], field="derived_governing.spec_path"),
            governing_path=_safe_rel(data["governing_path"], field="derived_governing.governing_path"),
            patch_name=str(data.get("patch_name", "GOVERNING-DEPENDENCIES.md.patch")),
            generator_module=str(data.get("generator_module", "build_polaris_project_wide_spec_dependencies")),
            coverage_script=_opt_rel(data.get("coverage_script"), field="derived_governing.coverage_script"),
            contract_coverage_path=_opt_rel(data.get("contract_coverage_path"), field="derived_governing.contract_coverage_path"),
            contract_index_path=_opt_rel(data.get("contract_index_path"), field="derived_governing.contract_index_path"),
            extra_copy_scripts=tuple(_safe_rel(p, field="derived_governing.extra_copy_scripts[]") for p in data.get("extra_copy_scripts", ())),
            extra_copy_dirs=tuple(_safe_rel(p, field="derived_governing.extra_copy_dirs[]") for p in data.get("extra_copy_dirs", ())),
        )


@dataclasses.dataclass(frozen=True)
class DeltaSpec:
    path: pathlib.Path
    spec_path: pathlib.Path
    siblings: tuple[pathlib.Path, ...] = ()

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> DeltaSpec | None:
        if not data:
            return None
        return cls(
            path=_safe_rel(data["path"], field="delta.path"),
            spec_path=_safe_rel(data["spec_path"], field="delta.spec_path"),
            siblings=tuple(_safe_rel(p, field="delta.siblings[]") for p in data.get("siblings", ())),
        )


@dataclasses.dataclass(frozen=True)
class BaseResolutionSpec:
    mode: str = "reverse_if_applied"
    prior_dir: pathlib.Path | None = None
    prior_manifest: pathlib.Path | None = None
    prior_patch: pathlib.Path | None = None
    prior_label: str = ".18"
    performed_successors: tuple[pathlib.Path, ...] = ()
    act_record: pathlib.Path | None = None
    declared_siblings: tuple[pathlib.Path, ...] = ()
    candidates_dir: pathlib.Path = CANDIDATES
    allow_noop: bool = False
    exact_patch_population: bool = True

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> BaseResolutionSpec:
        if not data:
            return cls()
        mode = str(data.get("mode", "reverse_if_applied"))
        if mode not in VALID_BASE_MODES:
            raise ValueError(f"unsupported base_resolution mode: {mode!r}")
        return cls(
            mode=mode,
            prior_dir=_opt_rel(data.get("prior_dir"), field="base_resolution.prior_dir"),
            prior_manifest=_opt_rel(data.get("prior_manifest"), field="base_resolution.prior_manifest"),
            prior_patch=_opt_rel(data.get("prior_patch"), field="base_resolution.prior_patch"),
            prior_label=str(data.get("prior_label", ".18")),
            performed_successors=tuple(_safe_rel(p, field="base_resolution.performed_successors[]") for p in data.get("performed_successors", ())),
            act_record=_opt_rel(data.get("act_record"), field="base_resolution.act_record"),
            declared_siblings=tuple(_safe_rel(p, field="base_resolution.declared_siblings[]") for p in data.get("declared_siblings", ())),
            candidates_dir=_safe_rel(data.get("candidates_dir", CANDIDATES.as_posix()), field="base_resolution.candidates_dir"),
            allow_noop=bool(data.get("allow_noop", False)),
            exact_patch_population=bool(data.get("exact_patch_population", True)),
        )


@dataclasses.dataclass(frozen=True)
class VersionChainSpec:
    base_version: str | None = None
    predecessor_module: str | None = None
    record_path: pathlib.Path | None = None
    status_path: pathlib.Path | None = None
    versions: tuple[dict[str, str], ...] = ()

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> VersionChainSpec | None:
        if not data:
            return None
        parsed_versions: list[dict[str, str]] = []
        for entry in data.get("versions", ()):
            if not isinstance(entry, Mapping):
                raise ValueError("version_chain.versions entries must be objects")
            ver = str(entry.get("version", "")).strip()
            st = str(entry.get("status", "")).strip()
            rec = _safe_rel(entry.get("record"), field="version_chain.versions[].record")
            if not ver or not st:
                raise ValueError("version_chain.versions entries require non-empty version and status")
            parsed_versions.append({"version": ver, "status": st, "record": rec.as_posix()})
        return cls(
            base_version=data.get("base_version"),
            predecessor_module=data.get("predecessor_module"),
            record_path=_opt_rel(data.get("record_path"), field="version_chain.record_path"),
            status_path=_opt_rel(data.get("status_path"), field="version_chain.status_path"),
            versions=tuple(parsed_versions),
        )


@dataclasses.dataclass(frozen=True)
class ApplyPolicy:
    require_at_adoption: bool = True
    refusal_message: str | None = None
    allow_subject_subset: bool = False

    @classmethod
    def from_dict(cls, data: Mapping[str, Any] | None) -> ApplyPolicy:
        if not data:
            return cls()
        return cls(
            require_at_adoption=bool(data.get("require_at_adoption", True)),
            refusal_message=data.get("refusal_message"),
            allow_subject_subset=bool(data.get("allow_subject_subset", False)),
        )


@dataclasses.dataclass(frozen=True)
class PackageDescriptor:
    id: str
    version: str
    title: str
    label: str
    candidate_dir: pathlib.Path
    proposed_dir: pathlib.Path
    subjects: tuple[PackageSubject, ...]
    manifest: ManifestSpec
    affected_identifiers: tuple[str, ...] = ()
    phrase: str | None = None
    base_resolution: BaseResolutionSpec = dataclasses.field(default_factory=BaseResolutionSpec)
    derived_governing: GoverningPatchSpec | None = None
    delta: DeltaSpec | None = None
    version_chain: VersionChainSpec | None = None
    apply_policy: ApplyPolicy = dataclasses.field(default_factory=ApplyPolicy)
    hooks: Mapping[str, str] = dataclasses.field(default_factory=dict)
    extra: Mapping[str, Any] = dataclasses.field(default_factory=dict)

    @property
    def patched_subjects(self) -> tuple[PackageSubject, ...]:
        return tuple(s for s in self.subjects if s.patch is not None)

    @property
    def subject_paths(self) -> tuple[pathlib.Path, ...]:
        return tuple(s.path for s in self.subjects)

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> PackageDescriptor:
        if not isinstance(data, Mapping) or data.get("schema") != DESCRIPTOR_SCHEMA:
            raise ValueError(f"unsupported descriptor schema {data.get('schema') if isinstance(data, Mapping) else None!r}")
        pkg_id = str(data.get("id", "")).strip()
        if not pkg_id:
            raise ValueError("descriptor missing non-empty 'id'")
        candidate_dir = _safe_rel(data["candidate_dir"], field="candidate_dir")
        proposed_dir = _safe_rel(data["proposed_dir"], field="proposed_dir") if data.get("proposed_dir") is not None else candidate_dir / "proposed"
        raw_subjects = data.get("subjects")
        if not isinstance(raw_subjects, list) or not raw_subjects:
            raise ValueError("descriptor 'subjects' must be a non-empty list")
        subjects = tuple(PackageSubject.from_dict(x if isinstance(x, Mapping) else {"path": x}) for x in raw_subjects)
        if len({s.key for s in subjects}) != len(subjects):
            raise ValueError(f"duplicate subject key in descriptor {pkg_id!r}")
        hooks = data.get("hooks") or {}
        extra = data.get("extra") or {}
        if not isinstance(hooks, Mapping) or not isinstance(extra, Mapping):
            raise ValueError("descriptor 'hooks' and 'extra' must be objects")
        return cls(
            id=pkg_id,
            version=str(data.get("version", "1.0")),
            title=str(data.get("title") or pkg_id),
            label=str(data.get("label") or pkg_id),
            candidate_dir=candidate_dir,
            proposed_dir=proposed_dir,
            subjects=subjects,
            manifest=ManifestSpec.from_dict(data.get("manifest")),
            affected_identifiers=tuple(str(x) for x in data.get("affected_identifiers", ())),
            phrase=data.get("phrase"),
            base_resolution=BaseResolutionSpec.from_dict(data.get("base_resolution")),
            derived_governing=GoverningPatchSpec.from_dict(data.get("derived_governing")),
            delta=DeltaSpec.from_dict(data.get("delta")),
            version_chain=VersionChainSpec.from_dict(data.get("version_chain")),
            apply_policy=ApplyPolicy.from_dict(data.get("apply_policy")),
            hooks={str(k): str(v) for k, v in hooks.items()},
            extra=dict(extra),
        )

    @classmethod
    def from_json(cls, path: pathlib.Path) -> PackageDescriptor:
        return cls.from_dict(json.loads(path.read_text(encoding="utf-8")))


@dataclasses.dataclass(frozen=True)
class PackageBuildResult:
    state: str
    state_detail: str
    base: dict[pathlib.Path, bytes]
    proposed: dict[pathlib.Path, bytes]
    manifest_text: str | None
    manifest_sha256: str | None


def resolve_descriptor_path(spec: str | pathlib.Path) -> pathlib.Path:
    candidate = pathlib.Path(spec)
    if candidate.is_file():
        return candidate.resolve()
    name = str(spec) if str(spec).endswith(".json") else f"{spec}.json"
    by_id = DESCRIPTORS_DIR / name
    if by_id.is_file():
        return by_id.resolve()
    raise FileNotFoundError(f"package descriptor not found: {spec}")


def list_descriptors(directory: pathlib.Path = DESCRIPTORS_DIR) -> list[pathlib.Path]:
    return sorted(directory.glob("*.json"), key=lambda p: p.name) if directory.is_dir() else []


# --- PatchPackage engine -----------------------------------------------------


def prior_chain_apply_refusal(state_detail: str, prior_label: str = ".18") -> str | None:
    """Exact prior-chain --apply gate (only PRIOR_APPLICABLE_STATES may write)."""
    if state_detail == PRIOR_STATE_ADOPTED:
        return "refusing to apply: the subject already carries this package's bytes"
    if state_detail not in PRIOR_APPLICABLE_STATES:
        return (
            f"refusing to apply: the {prior_label} act has not been applied; this diff is "
            f"drafted on {prior_label}'s bytes or a performed successor's"
        )
    return None


class PatchPackage:
    """Descriptor-driven engine for governed candidate patch packages."""

    def __init__(
        self,
        descriptor: PackageDescriptor,
        root: pathlib.Path = ROOT,
        *,
        verify_fn: Callable[[PatchPackage, pathlib.Path, PackageBuildResult], list[str]] | None = None,
    ) -> None:
        self.descriptor = descriptor
        self.root = pathlib.Path(root)
        self._verify_fn = verify_fn

    @classmethod
    def from_descriptor(cls, spec: str | pathlib.Path, root: pathlib.Path = ROOT) -> PatchPackage:
        return cls(PackageDescriptor.from_json(resolve_descriptor_path(spec)), root=root)

    @classmethod
    def from_amendment(cls, amendment: Amendment, root: pathlib.Path = ROOT) -> PatchPackage:
        return amendment.to_package(root=root)

    def _root(self, root: pathlib.Path | None) -> pathlib.Path:
        return self.root if root is None else pathlib.Path(root)

    def _patch_list(self, r: pathlib.Path, patches: Sequence[pathlib.Path] | None) -> list[pathlib.Path]:
        return [p for _s, p in self.declared_patches(r)] if patches is None else list(patches)

    def subject_patch_path(self, subject: PackageSubject, root: pathlib.Path | None = None) -> pathlib.Path:
        if subject.patch is None:
            raise ValueError(f"subject {subject.key!r} has no patch declared")
        return self._root(root) / self.descriptor.proposed_dir / subject.patch

    def declared_patches(self, root: pathlib.Path | None = None) -> list[tuple[PackageSubject, pathlib.Path]]:
        r = self._root(root)
        return [(s, r / self.descriptor.proposed_dir / s.patch) for s in self.descriptor.patched_subjects if s.patch is not None]

    def actual_patch_files(self, root: pathlib.Path | None = None) -> list[pathlib.Path]:
        pdir = self._root(root) / self.descriptor.proposed_dir
        return _patch_files(pdir) if pdir.is_dir() else []

    def read_subjects(self, root: pathlib.Path | None = None) -> dict[pathlib.Path, bytes]:
        r = self._root(root)
        out: dict[pathlib.Path, bytes] = {}
        for s in self.descriptor.subjects:
            if not (r / s.path).is_file():
                raise ValueError(f"missing subject: {s.path.as_posix()}")
            out[s.path] = (r / s.path).read_bytes()
        return out

    def _apply_ordered(
        self,
        root: pathlib.Path,
        patches: Sequence[pathlib.Path],
        *,
        reverse: bool = False,
        base_map: Mapping[pathlib.Path, bytes] | None = None,
    ) -> dict[pathlib.Path, bytes] | None:
        if any(not p.is_file() for p in patches):
            return None
        targets = self.descriptor.subject_paths
        with tempfile.TemporaryDirectory(prefix="patchpkg-") as tmp:
            scratch = pathlib.Path(tmp) / "tree"
            scratch.mkdir()
            for rel in targets:
                dest = scratch / rel
                if base_map is not None and rel in base_map:
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(base_map[rel])
                elif (root / rel).is_file():
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(root / rel, dest)
            for patch in (reversed(patches) if reverse else patches):
                if _git_apply_isolated(scratch, patch, reverse=reverse).returncode != 0:
                    return None
            if any(not (scratch / rel).is_file() for rel in targets):
                return None
            return {rel: (scratch / rel).read_bytes() for rel in targets}

    def forward(
        self, root: pathlib.Path | None = None, *, patches: Sequence[pathlib.Path] | None = None,
        base_map: Mapping[pathlib.Path, bytes] | None = None,
    ) -> dict[pathlib.Path, bytes] | None:
        r = self._root(root)
        plist = [p for _s, p in self.declared_patches(r)] if patches is None else list(patches)
        return self._apply_ordered(r, plist, reverse=False, base_map=base_map)

    def backward(
        self, root: pathlib.Path | None = None, *, patches: Sequence[pathlib.Path] | None = None,
        base_map: Mapping[pathlib.Path, bytes] | None = None,
    ) -> dict[pathlib.Path, bytes] | None:
        r = self._root(root)
        plist = [p for _s, p in self.declared_patches(r)] if patches is None else list(patches)
        return self._apply_ordered(r, plist, reverse=True, base_map=base_map)

    # --- Base-resolution helpers (prior_chain & predecessor_records) ---------

    def _one_row(self, text: str, where: pathlib.Path, subject_path: pathlib.Path) -> str:
        rows = parse_manifest_rows(text)
        if len(rows) != 1 or rows[0][1] != subject_path.as_posix():
            raise ValueError(f"{where.as_posix()} does not carry one subject row")
        return rows[0][0]

    def prior_row(self, root: pathlib.Path | None = None, *, text: str | None = None) -> str | None:
        br = self.descriptor.base_resolution
        if br.prior_manifest is None:
            return None
        r = self._root(root)
        if text is None:
            if not (r / br.prior_manifest).is_file():
                return None
            text = (r / br.prior_manifest).read_text(encoding="utf-8")
        return self._one_row(text, br.prior_manifest, self.descriptor.subjects[0].path)

    def performed_successor_rows(
        self, root: pathlib.Path | None = None, *, manifests: Mapping[str, str] | None = None, record: str | None = None
    ) -> list[str]:
        br, r = self.descriptor.base_resolution, self._root(root)
        subj_posix = self.descriptor.subjects[0].path.as_posix()
        if manifests is None:
            manifests = {m.as_posix(): (r / m).read_text(encoding="utf-8") for m in br.performed_successors if (r / m).is_file()}
        if record is None:
            record = (r / br.act_record).read_text(encoding="utf-8") if (br.act_record and (r / br.act_record).is_file()) else ""
        return [d for text in manifests.values() for d, path in parse_manifest_rows(text) if path == subj_posix and d in record]

    def own_manifest_row(self, root: pathlib.Path | None = None) -> str | None:
        mp = self.descriptor.manifest.path
        r = self._root(root)
        if mp is None or not (r / mp).is_file():
            return None
        return self._one_row((r / mp).read_text(encoding="utf-8"), mp, self.descriptor.subjects[0].path)

    def resolve_prior_chain_base(
        self, root: pathlib.Path | None = None, *, override: bytes | None = None,
        prior_digest: str | None | bool = False, prior_patch: pathlib.Path | None = None,
        own_digest: str | None | bool = False, patches: Sequence[pathlib.Path] | None = None,
        performed: Sequence[str] | None = None,
    ) -> tuple[bytes, str]:
        r, br, subj = self._root(root), self.descriptor.base_resolution, self.descriptor.subjects[0]
        if override is not None:
            body = override
        else:
            if not (r / subj.path).is_file():
                raise ValueError(f"missing amendment subject: {subj.path.as_posix()}")
            body = (r / subj.path).read_bytes()
        mine = self.own_manifest_row(r) if own_digest is False else own_digest
        plist = self._patch_list(r, patches)
        if mine is not None and sha256(body) == mine:
            cur = body
            for p in reversed(plist):
                cur = git_apply_single(p, subj.path, cur, reverse=True, label="this package, reversed")
            return cur, PRIOR_STATE_ADOPTED
        digest = self.prior_row(r) if prior_digest is False else prior_digest
        if digest is not None and sha256(body) == digest:
            return body, PRIOR_STATE_PRIOR_ADOPTED
        successors = self.performed_successor_rows(r) if performed is None else list(performed)
        if sha256(body) in successors:
            return body, PRIOR_STATE_SUPERSEDED
        pp = (r / br.prior_patch) if (prior_patch is None and br.prior_patch is not None) else prior_patch
        if pp is None or not pp.is_file():
            raise ValueError(f"the {br.prior_label} package is neither adopted nor present; this package is drafted on top of it and must be rebased")
        try:
            return git_apply_single(pp, subj.path, body, reverse=False, label=br.prior_label), PRIOR_STATE_PENDING
        except ValueError as error:
            raise ValueError(
                f"the subject hashes to neither {br.prior_label}'s row, a performed successor's "
                f"recorded row nor this package's row, and treating {br.prior_label} as pending fails: {error}"
            ) from error

    @staticmethod
    def subject_performed(root: pathlib.Path, subject: PackageSubject) -> bool:
        return subject.record is not None and (root / subject.record).is_file()

    @staticmethod
    def predecessor_digest(root: pathlib.Path, subject: PackageSubject) -> str:
        if subject.predecessor_record is None or not (root / subject.predecessor_record).is_file():
            name = subject.predecessor_record.as_posix() if subject.predecessor_record else f"{subject.key} predecessor"
            raise ValueError(f"missing input: {name}")
        found = EXACT_DIGEST_RE.findall((root / subject.predecessor_record).read_text(encoding="utf-8"))
        if len(found) != 1:
            raise ValueError(f"{subject.predecessor_record.as_posix()} does not carry exactly one exact digest line")
        return found[0]

    def predecessor_base_bytes(self, root: pathlib.Path, subject: PackageSubject) -> bytes:
        if not (root / subject.path).is_file():
            raise ValueError(f"missing input: {subject.path.as_posix()}")
        live = (root / subject.path).read_bytes()
        is_perf = self.subject_performed(root, subject)
        body = git_apply_single(self.subject_patch_path(subject, root), subject.path, live, reverse=True) if is_perf else live
        want = self.predecessor_digest(root, subject)
        if sha256(body) != want:
            where = "the tree with the patch reversed" if is_perf else "the subject"
            assert subject.predecessor_record is not None
            raise ValueError(f"{subject.key}: {where} hashes to {sha256(body)}, not the argument {want} of {subject.predecessor_record.as_posix()}")
        return body

    # --- Lifecycle state & build ---------------------------------------------

    def state(self, root: pathlib.Path | None = None) -> str:
        r = self._root(root)
        if not (r / self.descriptor.candidate_dir).is_dir():
            return STATE_ABSENT
        mode = self.descriptor.base_resolution.mode
        if mode in ("prior_chain", "predecessor_records"):
            try:
                _b, _p, st, _d = self.resolve_base_and_proposed(r)
                return st
            except ValueError:
                return STATE_NEITHER
        if self.forward(r) is not None:
            return STATE_UNAPPLIED
        if mode == "reverse_if_applied" and self.backward(r) is not None:
            return STATE_APPLIED
        return STATE_NEITHER

    def layers(self, root: pathlib.Path | None = None) -> tuple[dict[pathlib.Path, bytes], dict[pathlib.Path, bytes]] | None:
        try:
            base, proposed, st, _d = self.resolve_base_and_proposed(self._root(root))
            return (base, proposed) if st in (STATE_UNAPPLIED, STATE_APPLIED) else None
        except ValueError:
            return None

    def resolve_base_and_proposed(
        self, root: pathlib.Path | None = None, *, patches: Sequence[pathlib.Path] | None = None,
        base_overrides: Mapping[pathlib.Path, bytes] | None = None,
    ) -> tuple[dict[pathlib.Path, bytes], dict[pathlib.Path, bytes], str, str]:
        r, mode = self._root(root), self.descriptor.base_resolution.mode
        if mode == "prior_chain":
            subj = self.descriptor.subjects[0]
            base_body, detail = self.resolve_prior_chain_base(
                r, override=None if base_overrides is None else base_overrides.get(subj.path), patches=patches
            )
            plist = self._patch_list(r, patches)
            if not plist or any(not p.is_file() for p in plist):
                raise ValueError(f"no proposed patch under {self.descriptor.proposed_dir.as_posix()}")
            prop_body = base_body
            for p in plist:
                prop_body = git_apply_single(p, subj.path, prop_body, reverse=False, label="this package")
            return {subj.path: base_body}, {subj.path: prop_body}, (STATE_APPLIED if detail == PRIOR_STATE_ADOPTED else STATE_UNAPPLIED), detail

        if mode == "predecessor_records":
            base_map, prop_map, errors, all_perf = {}, {}, [], True
            for subj in self.descriptor.subjects:
                try:
                    b = base_overrides[subj.path] if (base_overrides and subj.path in base_overrides) else self.predecessor_base_bytes(r, subj)
                    p = git_apply_single(self.subject_patch_path(subj, r), subj.path, b, reverse=False)
                except ValueError as err:
                    errors.append(str(err))
                    continue
                base_map[subj.path], prop_map[subj.path] = b, p
                all_perf = all_perf and self.subject_performed(r, subj)
            if errors:
                raise ValueError("\n".join(errors))
            st = STATE_APPLIED if all_perf else STATE_UNAPPLIED
            return base_map, prop_map, st, st

        current = dict(base_overrides) if base_overrides is not None else self.read_subjects(r)
        plist = self._patch_list(r, patches)
        if mode == "direct":
            proposed = _apply_patches(current, plist, subjects=self.descriptor.subject_paths)
            return current, proposed, STATE_UNAPPLIED, STATE_UNAPPLIED
        after = self.forward(r, patches=plist, base_map=current)
        if after is not None:
            return current, after, STATE_UNAPPLIED, STATE_UNAPPLIED
        before = self.backward(r, patches=plist, base_map=current)
        if before is not None:
            return before, current, STATE_APPLIED, STATE_APPLIED
        vc = self.descriptor.version_chain
        if vc is not None and vc.base_version:
            raise ValueError(
                f"the tree is neither v{vc.base_version} nor v{vc.base_version} with the v{self.descriptor.version} patches"
            )
        raise ValueError(f"package {self.descriptor.id!r} patches apply neither forward nor in reverse")

    def render_manifest(
        self, proposed: Mapping[pathlib.Path, bytes], *, root: pathlib.Path | None = None,
        base: Mapping[pathlib.Path, bytes] | None = None,
    ) -> str | None:
        spec = self.descriptor.manifest
        if spec.format == "none":
            return None
        r = self._root(root)
        if spec.format == "sha256_manifest":
            paths = sorted(self.descriptor.subject_paths, key=lambda p: p.as_posix()) if spec.sort_by_path else list(self.descriptor.subject_paths)
            header = "\n".join(spec.header_lines) + ("\n" if spec.header_lines else "")
            return header + format_manifest_rows(paths, proposed)
        rows = []
        for s in self.descriptor.patched_subjects:
            assert s.patch is not None
            cur = base[s.path] if (base is not None and s.path in base) else (r / s.path).read_bytes()
            rows.append({
                "path": s.path.as_posix(),
                "current_sha256": sha256(cur),
                "proposed_sha256": sha256(proposed[s.path]),
                "patch_sha256": sha256((r / self.descriptor.proposed_dir / s.patch).read_bytes()),
            })
        return json.dumps({"base": spec.base_note or "installed base bytes; proposed bytes are the patches applied", "subjects": rows}, indent=2) + "\n"

    def build(
        self, root: pathlib.Path | None = None, *, patches: Sequence[pathlib.Path] | None = None,
        base_overrides: Mapping[pathlib.Path, bytes] | None = None,
    ) -> PackageBuildResult:
        r = self._root(root)
        base, proposed, st, detail = self.resolve_base_and_proposed(r, patches=patches, base_overrides=base_overrides)
        man_text = self.render_manifest(proposed, root=r, base=base)
        return PackageBuildResult(st, detail, base, proposed, man_text, sha256(man_text.encode("utf-8")) if man_text is not None else None)

    # --- Verification, governing patch regeneration, write, apply ------------

    def patch_population_findings(
        self,
        root: pathlib.Path | None = None,
        *,
        patches: Sequence[pathlib.Path] | None = None,
        check_declared_targets: bool = True,
    ) -> list[str]:
        r = self._root(root)
        pdir = r / self.descriptor.proposed_dir
        actual = self.actual_patch_files(r) if patches is None else list(patches)
        expected = sorted(s.patch for s in self.descriptor.patched_subjects if s.patch is not None)
        findings: list[str] = []
        if self.descriptor.base_resolution.exact_patch_population:
            names = sorted(p.name for p in pdir.iterdir() if p.is_file()) if (patches is None and pdir.is_dir()) else sorted(p.name for p in actual)
            if names != expected:
                findings.append(f"proposed/*.patch population is {names}, expected {expected}")
        else:
            findings.extend(f"missing patch {(self.descriptor.proposed_dir / n).as_posix()}" for n in expected if not (pdir / n).is_file())
        declared = {s.path for s in self.descriptor.patched_subjects}
        for patch in actual:
            if patch.is_file():
                targets = patch_targets(patch)
                if len(targets) != 1:
                    findings.append(f"{patch.name} targets {targets}, expected exactly one declared patched subject")
                elif check_declared_targets and pathlib.Path(targets[0]) not in declared:
                    findings.append(f"{patch.name} targets {targets[0]}, not a declared patched subject")
        return findings

    def sibling_undeclared_findings(self, root: pathlib.Path | None = None) -> list[str]:
        br = self.descriptor.base_resolution
        if not br.declared_siblings and br.prior_dir is None:
            return []
        r = self._root(root)
        allowed = {self.descriptor.candidate_dir.as_posix(), *(p.as_posix() for p in br.declared_siblings)}
        if br.prior_dir is not None:
            allowed.add(br.prior_dir.as_posix())
        findings: list[str] = []
        for s in self.descriptor.patched_subjects:
            if s.patch is not None:
                for p in sorted((r / br.candidates_dir).glob(f"*/proposed/{s.patch}")):
                    rel = p.parent.parent.relative_to(r).as_posix()
                    if rel not in allowed:
                        findings.append(f"undeclared sibling patches the same subject: {rel}; ask which act goes first (an owner question) and rebase before either act")
        return findings

    def manifest_findings(
        self, root: pathlib.Path | None = None, *, proposed: Mapping[pathlib.Path, bytes],
        base: Mapping[pathlib.Path, bytes] | None = None, manifest_text: str | None = None,
    ) -> list[str]:
        spec = self.descriptor.manifest
        if spec.format == "none" or spec.path is None:
            return []
        r = self._root(root)
        expected = self.render_manifest(proposed, root=r, base=base)
        assert expected is not None
        if manifest_text is None:
            if not (r / spec.path).is_file():
                return [] if not spec.require_present else [f"manifest missing: {spec.path.as_posix()}"]
            manifest_text = (r / spec.path).read_text(encoding="utf-8")
        findings: list[str] = []
        if spec.format == "sha256_manifest":
            exp_paths = sorted(p.as_posix() for p in self.descriptor.subject_paths) if spec.sort_by_path else [p.as_posix() for p in self.descriptor.subject_paths]
            if [path for _sha, path in parse_manifest_rows(manifest_text)] != exp_paths:
                findings.append("manifest row population or path differs")
        if manifest_text != expected:
            findings.append(
                f"{spec.path.as_posix()} is stale; regenerate it with --write-subjects"
                if spec.format == "proposed_subjects_json"
                else "manifest differs from exact regeneration over the proposed bytes"
            )
        return findings

    def _run_governing_generator(self, spec_bytes: bytes, root: pathlib.Path) -> tuple[str | None, list[str]]:
        assert self.descriptor.derived_governing is not None
        return _load_script_module(self.descriptor.derived_governing.generator_module, root).generate(spec_bytes.decode("utf-8"))

    def _run_coverage_mirror(self, proposed: Mapping[pathlib.Path, bytes], root: pathlib.Path, *args: str) -> tuple[subprocess.CompletedProcess, bytes]:
        dg = self.descriptor.derived_governing
        assert dg is not None and dg.coverage_script is not None and dg.contract_coverage_path is not None
        with tempfile.TemporaryDirectory() as temp:
            mirror = pathlib.Path(temp)
            files = [dg.coverage_script, *dg.extra_copy_scripts, *([dg.contract_index_path] if dg.contract_index_path else [])]
            for rel in files:
                (mirror / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(root / rel, mirror / rel)
            if (root / "scripts/syzygy_gov").is_dir():
                shutil.copytree(root / "scripts/syzygy_gov", mirror / "scripts/syzygy_gov", ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
            for rel, body in proposed.items():
                (mirror / rel).parent.mkdir(parents=True, exist_ok=True)
                (mirror / rel).write_bytes(body)
            for rel_dir in dg.extra_copy_dirs:
                shutil.copytree(root / rel_dir, mirror / rel_dir)
            res = subprocess.run([sys.executable, str(mirror / dg.coverage_script), *args], cwd=mirror, capture_output=True, text=True)
            return res, (mirror / dg.contract_coverage_path).read_bytes()

    def coverage_findings(self, proposed: Mapping[pathlib.Path, bytes], *, root: pathlib.Path | None = None) -> list[str]:
        dg = self.descriptor.derived_governing
        if dg is None or dg.coverage_script is None or dg.contract_coverage_path is None:
            return []
        r = self._root(root)
        res, _ = self._run_coverage_mirror(proposed, r, "--check")
        if res.returncode != 0:
            out = (res.stdout + res.stderr).strip().splitlines() or ["no output"]
            return ["contract-coverage --check fails over the proposed bytes: " + out[-1]]
        res2, cov = self._run_coverage_mirror(proposed, r)
        if res2.returncode != 0:
            return ["contract-coverage generator fails over the proposed bytes"]
        if cov != proposed[dg.contract_coverage_path]:
            return ["CONTRACT-COVERAGE.md would change over the proposed bytes"]
        return []

    def governing_findings(
        self,
        proposed: Mapping[pathlib.Path, bytes],
        *,
        root: pathlib.Path | None = None,
        check_coverage: bool = True,
    ) -> list[str]:
        dg = self.descriptor.derived_governing
        if dg is None:
            return []
        r = self._root(root)
        text = proposed[dg.governing_path].decode("utf-8")
        m = SOURCE_RE.search(text)
        if m is None:
            return ["proposed GOVERNING-DEPENDENCIES has no source digest"]
        if m.group(1) != sha256(proposed[dg.spec_path]):
            return ["proposed GOVERNING-DEPENDENCIES does not name the proposed spec digest"]
        generated, errors = self._run_governing_generator(proposed[dg.spec_path], r)
        if errors or generated is None:
            return ["proposed specification warrants do not validate: " + " | ".join(errors)]
        if text != generated:
            return ["proposed GOVERNING-DEPENDENCIES differs from regeneration"]
        if check_coverage:
            return self.coverage_findings(proposed, root=r)
        return []

    def regenerate_governing_patch(self, root: pathlib.Path | None = None, *, write_files: bool = True) -> tuple[str, dict[pathlib.Path, bytes]]:
        dg = self.descriptor.derived_governing
        if dg is None:
            raise ValueError(f"package {self.descriptor.id!r} declares no derived_governing patch")
        r = self._root(root)
        current = self.read_subjects(r)
        derived = {s.path for s in self.descriptor.subjects if s.derived}
        semantic = [p for s, p in self.declared_patches(r) if s.path not in derived]
        prop_sem = _apply_patches(current, semantic, subjects=self.descriptor.subject_paths)
        generated, errors = self._run_governing_generator(prop_sem[dg.spec_path], r)
        if errors or generated is None:
            raise ValueError("proposed spec warrants do not validate: " + " | ".join(errors))
        proposed = {**prop_sem, dg.governing_path: generated.encode("utf-8")}
        if dg.coverage_script is not None and dg.contract_coverage_path is not None:
            res, cov = self._run_coverage_mirror(proposed, r)
            if res.returncode != 0 or cov != proposed[dg.contract_coverage_path]:
                raise ValueError("CONTRACT-COVERAGE.md would change; refusing to regenerate governing patch")
        patch_text = unified_patch(dg.governing_path, current[dg.governing_path], proposed[dg.governing_path])
        if write_files:
            gp = r / self.descriptor.proposed_dir / dg.patch_name
            gp.parent.mkdir(parents=True, exist_ok=True)
            gp.write_text(patch_text, encoding="utf-8")
            if self.descriptor.manifest.path is not None and self.descriptor.manifest.format != "none":
                built = self.build(r)
                assert built.manifest_text is not None
                (r / self.descriptor.manifest.path).write_text(built.manifest_text, encoding="utf-8")
        return patch_text, proposed

    def verify(
        self, root: pathlib.Path | None = None, *, patches: Sequence[pathlib.Path] | None = None, run_hook: bool = True
    ) -> tuple[list[str], PackageBuildResult | None]:
        r = self._root(root)
        vc = self.descriptor.version_chain
        if not (r / self.descriptor.candidate_dir).is_dir():
            if vc is not None and vc.record_path is not None and (r / vc.record_path).exists():
                return [f"the v{self.descriptor.version} package is absent but {vc.record_path.as_posix()} exists"], None
            return [], None
        findings: list[str] = []
        if run_hook and "pre_verify" in self.descriptor.hooks:
            findings.extend(_load_hook(self.descriptor.hooks["pre_verify"], r)(self, r))
        exact_pop = self.descriptor.base_resolution.exact_patch_population
        pop_findings = self.patch_population_findings(r, patches=patches, check_declared_targets=exact_pop)
        findings.extend(pop_findings)
        if not exact_pop and any(f.startswith("missing patch ") for f in pop_findings):
            return findings, None
        findings.extend(self.sibling_undeclared_findings(r))
        try:
            built = self.build(r, patches=patches)
        except ValueError as error:
            extra = str(error).splitlines() if self.descriptor.base_resolution.mode == "predecessor_records" else [str(error)]
            return findings + extra, None
        if not exact_pop:
            findings.extend(
                f for f in self.patch_population_findings(r, patches=patches, check_declared_targets=True)
                if f not in pop_findings
            )
        patched = {s.path for s in self.descriptor.patched_subjects}
        if not self.descriptor.base_resolution.allow_noop:
            for s in self.descriptor.subjects:
                moved = built.proposed[s.path] != built.base[s.path]
                if s.path in patched and not moved:
                    findings.append(f"the proposed patch changes nothing: {s.path.as_posix()}")
                elif s.path not in patched and moved:
                    findings.append(f"subject change does not match its declaration: {s.path.as_posix()}")
        findings.extend(self.governing_findings(built.proposed, root=r))
        if self.descriptor.delta is not None:
            d = self.descriptor.delta
            findings.extend(delta_clause_findings(r, d.path, d.spec_path, tuple(s.path for s in self.descriptor.patched_subjects), built.base, built.proposed))
            if d.siblings:
                findings.extend(sibling_quotation_findings(r, d.siblings, built.base[d.spec_path], built.proposed[d.spec_path], self.descriptor.version))
        if run_hook and "verify" in self.descriptor.hooks:
            findings.extend(_load_hook(self.descriptor.hooks["verify"], r)(self, r, built))
        if self._verify_fn is not None:
            findings.extend(self._verify_fn(self, r, built))
        if self.descriptor.manifest.format != "proposed_subjects_json" or built.state == STATE_UNAPPLIED:
            findings.extend(self.manifest_findings(r, proposed=built.proposed, base=built.base))
        return findings, built

    def write(self, root: pathlib.Path | None = None) -> int:
        r = self._root(root)
        if self.descriptor.derived_governing is not None:
            try:
                self.regenerate_governing_patch(r, write_files=True)
            except ValueError as err:
                print(f"refusing: {err}")
                return 1
            assert self.descriptor.manifest.path is not None
            print(f"wrote the derived {self.descriptor.derived_governing.patch_name} and {self.descriptor.manifest.path.as_posix()}")
            return 0
        if self.descriptor.manifest.path is None or self.descriptor.manifest.format == "none":
            print("refusing: package declares no manifest to write")
            return 2
        if self.descriptor.manifest.format == "proposed_subjects_json" and self.state(r) != STATE_UNAPPLIED:
            print(f"REFUSED: the package is {self.state(r)}, not unapplied; nothing written")
            return 2
        try:
            built = self.build(r)
        except ValueError as err:
            print(f"refusing: {err}")
            return 1
        assert built.manifest_text is not None
        target = r / self.descriptor.manifest.path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(built.manifest_text, encoding="utf-8")
        print(f"wrote {self.descriptor.manifest.path.as_posix()}")
        return 0

    def apply(self, root: pathlib.Path | None = None, *, at_adoption: bool = False, keys: Sequence[str] | None = None) -> int:
        r, policy = self._root(root), self.descriptor.apply_policy
        if policy.require_at_adoption and not at_adoption:
            print(policy.refusal_message or "refusing: --apply is an adoption-time operation; pass --at-adoption")
            return 2
        declared_keys = {s.key for s in self.descriptor.patched_subjects}
        if keys is not None:
            unknown = sorted(set(keys) - declared_keys)
            if unknown:
                print(f"refusing to apply: unknown subject key(s): {', '.join(unknown)}")
                return 2
            selected = set(keys)
            if not policy.allow_subject_subset and selected != declared_keys:
                print(
                    "refusing to apply: package does not allow partial subject subset "
                    f"(got {sorted(selected)}, expected {sorted(declared_keys)})"
                )
                return 2
        else:
            selected = declared_keys
        mode = self.descriptor.base_resolution.mode
        if mode == "prior_chain":
            findings, built = self.verify(r)
            if findings or built is None:
                print("refusing to apply: the package does not verify")
                for f in findings:
                    print(f"  {f}")
                return 1
            refusal = prior_chain_apply_refusal(built.state_detail, self.descriptor.base_resolution.prior_label)
            if refusal is not None:
                print(refusal)
                return 1
        else:
            st = self.state(r)
            if st != STATE_UNAPPLIED:
                if not policy.require_at_adoption:
                    print(f"REFUSED: the package is {st}, not unapplied; nothing written")
                    return 2
                print(f"refusing to apply: the package is {st}, not unapplied; nothing written")
                return 1
            findings, built = self.verify(r)
            if findings or built is None:
                if not policy.require_at_adoption:
                    print("REFUSED: the package does not verify; nothing written")
                    for f in findings:
                        print(f"  - {f}")
                    return 2
                print("refusing to apply: the package does not verify")
                for f in findings:
                    print(f"  {f}")
                return 1
        has_post = "post_apply" in self.descriptor.hooks
        for s in self.descriptor.patched_subjects:
            if s.key in selected and not (mode == "predecessor_records" and self.subject_performed(r, s)):
                (r / s.path).write_bytes(built.proposed[s.path])
                if not has_post:
                    print(f"applied {s.path.as_posix()}")
        if has_post:
            return int(_load_hook(self.descriptor.hooks["post_apply"], r)(self, r, built))
        return 0

    def diff(self, root: pathlib.Path | None = None) -> str:
        return "".join(p.read_text(encoding="utf-8") for _s, p in self.declared_patches(self._root(root)))

    def manifest_digest(self, root: pathlib.Path | None = None) -> str:
        mp = self.descriptor.manifest.path
        r = self._root(root)
        if mp is None or not (r / mp).is_file():
            raise ValueError(f"missing input: {mp.as_posix() if mp else self.descriptor.id}")
        return sha256((r / mp).read_bytes())


# --- PWB requirement-amendment extension (backed by PatchPackage) ------------


@dataclasses.dataclass(frozen=True)
class Amendment:
    candidate: str
    manifest: str
    title: str
    label: str
    requirement: str
    required_once: tuple[str, ...]
    replaced: tuple[str, ...]
    kept_scenarios: tuple[str, ...]
    new_scenarios: tuple[str, ...]
    mutants: tuple[tuple[str, str, str, str], ...]
    patch_drift: tuple[str, str]
    extra_findings: Callable[[str, str], list[str]] = lambda spec, block: []

    @property
    def directory(self) -> pathlib.Path:
        return CANDIDATES / self.candidate

    @property
    def proposed_dir(self) -> pathlib.Path:
        return self.directory / "proposed"

    @property
    def manifest_path(self) -> pathlib.Path:
        return self.directory / self.manifest

    def to_descriptor(self) -> PackageDescriptor:
        patch_map = {SPEC: "spec.md.patch", GOVERNING: "GOVERNING-DEPENDENCIES.md.patch"}
        return PackageDescriptor(
            id=self.candidate, version="1.0", title=self.title, label=self.label,
            candidate_dir=self.directory, proposed_dir=self.proposed_dir,
            subjects=tuple(PackageSubject(p.as_posix(), p, patch_map.get(p), p in DERIVED) for p in BEHAVIOR_SUBJECTS),
            manifest=ManifestSpec(
                path=self.manifest_path, format="sha256_manifest",
                header_lines=(
                    f"# {self.title}",
                    "# Candidate: binds nothing until the owner signs off a version of this",
                    "# package (OWNER-DIRECTION-VERSIONED-SIGNOFF-SCOPE-A-2026-10-02.md).",
                    f"# {len(BEHAVIOR_SUBJECTS)} artifacts; rows sorted by codepoint path.",
                    "# All rows take effect together or none do.",
                    "# Rows hash PROPOSED bytes; signed openspec bytes remain unchanged.",
                ),
            ),
            affected_identifiers=(self.requirement,),
            base_resolution=BaseResolutionSpec(mode="direct"),
            derived_governing=GoverningPatchSpec(
                spec_path=SPEC, governing_path=GOVERNING, coverage_script=COVERAGE_SCRIPT,
                contract_coverage_path=CONTRACT_COVERAGE, contract_index_path=CONTRACT_INDEX,
                extra_copy_scripts=(pathlib.Path("scripts/build_polaris_project_wide_spec_dependencies.py"), pathlib.Path("scripts/build_capability_1_spec_dependencies.py")),
                extra_copy_dirs=(pathlib.Path("openspec/changes/three-surface-poc-experience"),),
            ),
            apply_policy=ApplyPolicy(True, "refusing: --apply is an adoption-time operation; pass --at-adoption only through the version-tagged sign-off recorder"),
        )

    def to_package(self, root: pathlib.Path = ROOT) -> PatchPackage:
        def _amendment_verify(_pkg: PatchPackage, _r: pathlib.Path, built: PackageBuildResult) -> list[str]:
            return (
                spec_findings(self, built.proposed[SPEC], built.base[SPEC])
                + sibling_findings(self)
                + composition_findings(self)
                + pending_order_findings(self)
            )
        return PatchPackage(self.to_descriptor(), root=root, verify_fn=_amendment_verify)


_PWB_GOV_PKG = PatchPackage(PackageDescriptor(
    id="_pwb-gov", version="1.0", title="_pwb-gov", label="_pwb-gov",
    candidate_dir=CANDIDATES, proposed_dir=CANDIDATES,
    subjects=tuple(PackageSubject(p.as_posix(), p) for p in BEHAVIOR_SUBJECTS),
    manifest=ManifestSpec(format="none"),
    derived_governing=GoverningPatchSpec(
        spec_path=SPEC, governing_path=GOVERNING, coverage_script=COVERAGE_SCRIPT,
        contract_coverage_path=CONTRACT_COVERAGE, contract_index_path=CONTRACT_INDEX,
        extra_copy_scripts=(pathlib.Path("scripts/build_polaris_project_wide_spec_dependencies.py"), pathlib.Path("scripts/build_capability_1_spec_dependencies.py")),
        extra_copy_dirs=(pathlib.Path("openspec/changes/three-surface-poc-experience"),),
    ),
), root=ROOT)


def flat(text: str) -> str:
    return " ".join(text.split())


def read_subjects(root: pathlib.Path = ROOT) -> dict[pathlib.Path, bytes]:
    return _PWB_GOV_PKG.read_subjects(root)


def patch_files(amendment: Amendment) -> list[pathlib.Path]:
    return amendment.to_package(ROOT).actual_patch_files()


def apply_patches(current: dict[pathlib.Path, bytes], patches: list[pathlib.Path]) -> dict[pathlib.Path, bytes]:
    return _apply_patches(current, patches, subjects=BEHAVIOR_SUBJECTS)


def proposed_bytes(amendment: Amendment, patches: list[pathlib.Path] | None = None) -> dict[pathlib.Path, bytes]:
    return apply_patches(read_subjects(), patch_files(amendment) if patches is None else patches)


def semantic_proposed(amendment: Amendment) -> dict[pathlib.Path, bytes]:
    semantic = [p for p in patch_files(amendment) if patch_target(p) not in DERIVED]
    proposed = proposed_bytes(amendment, patches=semantic)
    generated, errors = _PWB_GOV_PKG._run_governing_generator(proposed[SPEC], ROOT)
    if errors or generated is None:
        raise ValueError("proposed spec warrants do not validate: " + " | ".join(errors))
    return {**proposed, GOVERNING: generated.encode("utf-8")}


def requirement_blocks(spec: str) -> tuple[str, list[tuple[str, str]]]:
    head, marker, body = spec.partition("\n## ADDED Requirements\n")
    if not marker:
        raise ValueError("spec has no ADDED Requirements section")
    parts = re.split(r"(?m)^(?=### Requirement: )", body)
    blocks = []
    for part in parts[1:]:
        m = re.match(r"### Requirement: (PWB-REQ-\d{3})", part)
        if m is None:
            raise ValueError("unparseable requirement heading")
        blocks.append((m.group(1), part))
    return head + marker + parts[0], blocks


def lost_lines(old: str, new: str) -> list[str]:
    remaining = collections.Counter(new.split("\n"))
    lost = []
    for line in old.split("\n"):
        if remaining[line]:
            remaining[line] -= 1
        else:
            lost.append(line)
    return lost


def once_findings(where: str, text: str, phrases: tuple[str, ...]) -> list[str]:
    flattened = flat(text)
    return [f"{where} carries {flattened.count(flat(p))} copies of required phrase: {p[:60]!r}" for p in phrases if flattened.count(flat(p)) != 1]


def spec_findings(amendment: Amendment, proposed: bytes, current: bytes) -> list[str]:
    rid = amendment.requirement
    try:
        new_head, new_blocks = requirement_blocks(proposed.decode("utf-8"))
        old_head, old_blocks = requirement_blocks(current.decode("utf-8"))
    except ValueError as err:
        return [str(err)]
    findings = ["the specification text before the requirements changed"] if new_head != old_head else []
    if [r for r, _ in new_blocks] != [r for r, _ in old_blocks]:
        return findings + ["requirement population or order differs"]
    old = dict(old_blocks)
    findings.extend(f"{other} changed; the amendment touches only {rid}" for other, blk in new_blocks if other != rid and blk != old[other])
    block = dict(new_blocks)[rid]
    lost = [line for line in lost_lines(old[rid], block) if line not in amendment.replaced]
    if lost:
        findings.append(f"signed {rid} line edited or removed: {lost[0]!r}")
    for line in amendment.replaced:
        if not any(new.startswith(line.rstrip(".")) for new in block.split("\n")):
            findings.append(f"signed {rid} replaced line lost its signed text: {line!r}")
    findings.extend(once_findings(rid, block, amendment.required_once))
    findings.extend(f"{rid} lacks exactly one: {p[:60]!r}" for p in amendment.kept_scenarios + amendment.new_scenarios if block.count(p + "\n") != 1)
    if WARRANTS_RE.findall(block) != WARRANTS_RE.findall(old[rid]):
        findings.append(f"{rid} warrants changed")
    findings.extend(amendment.extra_findings(proposed.decode("utf-8"), block))
    return findings


def generated_findings(proposed: dict[pathlib.Path, bytes]) -> list[str]:
    return _PWB_GOV_PKG.governing_findings(proposed, root=ROOT, check_coverage=False)


def structure_findings(amendment: Amendment, proposed: dict[pathlib.Path, bytes], current: dict[pathlib.Path, bytes]) -> list[str]:
    return spec_findings(amendment, proposed[SPEC], current[SPEC]) + generated_findings(proposed)


def run_coverage(proposed: dict[pathlib.Path, bytes], *args: str) -> tuple[subprocess.CompletedProcess, bytes]:
    return _PWB_GOV_PKG._run_coverage_mirror(proposed, ROOT, *args)


def coverage_findings(proposed: dict[pathlib.Path, bytes]) -> list[str]:
    return _PWB_GOV_PKG.coverage_findings(proposed, root=ROOT)


def sibling_findings(amendment: Amendment, candidates: pathlib.Path | None = None) -> list[str]:
    findings = []
    for patch in sorted((candidates or ROOT / CANDIDATES).glob("*/proposed/spec.md.patch")):
        name = patch.parent.parent.name
        if name == amendment.candidate or name in DECLINED_SIBLINGS or name in PENDING_SIBLINGS:
            continue
        try:
            if patch_target(patch) != SPEC:
                continue
        except ValueError:
            continue
        rec = PERFORMED_SIBLINGS.get(name)
        if rec is None:
            findings.append(f"unclassified sibling package patches the PWB spec: {name}")
        elif not (ROOT / DECISIONS / rec).is_file():
            findings.append(f"sibling {name} is listed performed but its record is missing: {rec}")
    return findings


def composition_findings(amendment: Amendment, mine: pathlib.Path | None = None) -> list[str]:
    mine = mine or ROOT / amendment.proposed_dir / "spec.md.patch"
    findings = []
    for name in sorted(PENDING_SIBLINGS - {amendment.candidate}):
        theirs = ROOT / CANDIDATES / name / "proposed/spec.md.patch"
        if not theirs.is_file():
            findings.append(f"pending sibling has no spec patch: {name}")
            continue
        for order in ((mine, theirs), (theirs, mine)):
            with tempfile.TemporaryDirectory() as temp:
                base = pathlib.Path(temp)
                (base / SPEC).parent.mkdir(parents=True, exist_ok=True)
                (base / SPEC).write_bytes((ROOT / SPEC).read_bytes())
                for patch in order:
                    if _git_apply_isolated(base, patch, include=SPEC.as_posix()).returncode != 0:
                        findings.append(f"spec patch does not compose with {name} ({'after' if patch is mine else 'before'} it)")
                        break
    return findings


ORDER_STATE_CAP = 4096


def all_orders_findings(base: bytes, patches: list[tuple[str, pathlib.Path]], rel: pathlib.Path = SPEC, cap: int = ORDER_STATE_CAP) -> list[str]:
    """Verify every application order of ``patches`` over ``base`` yields one result."""
    memo: dict[tuple[bytes, frozenset[str]], frozenset[bytes]] = {}
    paths, failures, visited = dict(patches), set(), [0]

    def apply_one(body: bytes, name: str) -> bytes | None:
        with tempfile.TemporaryDirectory() as temp:
            s = pathlib.Path(temp)
            (s / rel).parent.mkdir(parents=True, exist_ok=True)
            (s / rel).write_bytes(body)
            return (s / rel).read_bytes() if _git_apply_isolated(s, paths[name], include=rel.as_posix()).returncode == 0 else None

    def outcomes(body: bytes, left: frozenset[str], applied: tuple[str, ...]) -> frozenset[bytes]:
        key = (body, left)
        if key in memo:
            return memo[key]
        visited[0] += 1
        if visited[0] > cap:
            raise OverflowError
        if not left:
            memo[key] = frozenset({body})
            return memo[key]
        res: set[bytes] = set()
        for name in sorted(left):
            after = apply_one(body, name)
            if after is None:
                failures.add(f"{name} after [{', '.join(applied) or 'nothing'}]")
            else:
                res |= outcomes(after, left - {name}, applied + (name,))
        memo[key] = frozenset(res)
        return memo[key]

    try:
        results = outcomes(base, frozenset(paths), ())
    except OverflowError:
        return [f"composition search exceeded {cap} states over {len(paths)} pending patches; order-independence is unverified"]
    findings = [f"pending spec patches do not apply in every order: {f}" for f in sorted(failures)]
    if not results:
        findings.append("pending spec patches have no application order that applies")
    if len(results) > 1:
        findings.append(f"pending spec patches give {len(results)} different results across the {len(paths)}! application orders")
    return findings


def pending_order_findings(amendment: Amendment, mine: pathlib.Path | None = None) -> list[str]:
    patches = [(amendment.candidate, mine or ROOT / amendment.proposed_dir / "spec.md.patch")]
    for name in sorted(PENDING_SIBLINGS - {amendment.candidate}):
        theirs = ROOT / CANDIDATES / name / "proposed/spec.md.patch"
        if theirs.is_file():
            patches.append((name, theirs))
    return all_orders_findings((ROOT / SPEC).read_bytes(), patches)


def render_manifest(amendment: Amendment, proposed: dict[pathlib.Path, bytes]) -> str:
    rendered = amendment.to_package(ROOT).render_manifest(proposed)
    assert rendered is not None
    return rendered


def check_amendment(amendment: Amendment, patches: list[pathlib.Path] | None = None) -> tuple[list[str], dict[pathlib.Path, bytes] | None]:
    findings, built = amendment.to_package(ROOT).verify(ROOT, patches=patches)
    return findings, (None if built is None else built.proposed)


# --- Order selftest fixtures & Amendment selftest/CLI ------------------------

ORDER_FIXTURE_BASE = b"h\nk\nm\nw\nk\nm\nw\nt\n"
ORDER_FIXTURE_PATCHES = (("fixture-edit", "@@ -2,3 +2,3 @@\n k\n-m\n+n\n w\n"), ("fixture-insert", "@@ -2,3 +2,4 @@\n k\n m\n+Z\n w\n"))
ORDER_FIXTURE_TRIPLE_BASE = b"h\nx1\nx2\ny\nz1\nz2\ns\nx1\nx2\ny\nz1\nz2\nt\n"
ORDER_FIXTURE_TRIPLE = (
    ("triple-first-copy", "@@ -1,3 +1,3 @@\n h\n-x1\n+X1\n x2\n"),
    ("triple-second-copy", "@@ -7,3 +7,3 @@\n s\n-x1\n+X1\n x2\n"),
    ("triple-relocating", "@@ -2,5 +2,5 @@\n x1\n x2\n-y\n+Y\n z1\n z2\n"),
)
ORDER_FIXTURE_TRIPLE_FINDINGS = [
    "pending spec patches do not apply in every order: triple-relocating after [triple-first-copy, triple-second-copy]",
    "pending spec patches give 2 different results across the 3! application orders",
]
ORDER_FIXTURE_SHIFT_BASE = b"h\na1\nb1\nf\nk\nm\nw\ng0\nk\nm\nw\nt\n"
ORDER_FIXTURE_SHIFT = (
    ("shift-a", "@@ -2,2 +2,3 @@\n a1\n+A\n b1\n"),
    ("shift-b", "@@ -3,2 +3,3 @@\n b1\n+B\n f\n"),
    ("shift-relocating", "@@ -8,3 +8,3 @@\n k\n-m\n+M\n w\n"),
    ("shift-first-copy", "@@ -4,4 +4,4 @@\n f\n k\n-m\n+D\n w\n"),
)
ORDER_FIXTURE_SHIFT_FINDINGS = {
    3: ["pending spec patches give 2 different results across the 3! application orders"],
    4: ["pending spec patches do not apply in every order: shift-first-copy after [shift-a, shift-b, shift-relocating]"],
}


def _replace(data: bytes, old: str, new: str) -> bytes:
    if old.encode("utf-8") not in data:
        raise AssertionError(f"selftest fixture matched nothing: {old[:60]!r}")
    return data.replace(old.encode("utf-8"), new.encode("utf-8"), 1)


def _fixture_patches(temp: pathlib.Path, rel: pathlib.Path, hunks: Sequence[tuple[str, str]]) -> list[tuple[str, pathlib.Path]]:
    out = []
    for name, hunk in hunks:
        p = temp / f"{name}.patch"
        p.write_text(f"--- a/{rel}\n+++ b/{rel}\n{hunk}", encoding="utf-8")
        out.append((name, p))
    return out


def order_selftest(temp: pathlib.Path) -> int:
    rel = pathlib.Path("fixture.txt")
    patches, triple, shift = _fixture_patches(temp, rel, ORDER_FIXTURE_PATCHES), _fixture_patches(temp, rel, ORDER_FIXTURE_TRIPLE), _fixture_patches(temp, rel, ORDER_FIXTURE_SHIFT)
    failed = 0
    for base, grp in ((ORDER_FIXTURE_BASE, patches), (ORDER_FIXTURE_TRIPLE_BASE, triple)):
        for i, a in enumerate(grp):
            for b in grp[i + 1:]:
                if any("do not apply" in f or "no application order" in f for f in all_orders_findings(base, [a, b], rel)):
                    failed += 1
    for i, a in enumerate(shift):
        for b in shift[i + 1:]:
            if all_orders_findings(ORDER_FIXTURE_SHIFT_BASE, [a, b], rel):
                failed += 1
    for sz, exp in ORDER_FIXTURE_SHIFT_FINDINGS.items():
        if all_orders_findings(ORDER_FIXTURE_SHIFT_BASE, shift[:sz], rel) != exp:
            failed += 1
    if all_orders_findings(ORDER_FIXTURE_TRIPLE_BASE, triple, rel) != ORDER_FIXTURE_TRIPLE_FINDINGS:
        failed += 1
    if "pending spec patches have no application order that applies" not in all_orders_findings(b"unrelated\n", patches[:1], rel):
        failed += 1
    if all_orders_findings(ORDER_FIXTURE_BASE, patches[:1], rel):
        failed += 1
    if all_orders_findings(ORDER_FIXTURE_BASE, patches, rel) != ["pending spec patches give 2 different results across the 2! application orders"]:
        failed += 1
    capped = all_orders_findings(ORDER_FIXTURE_BASE, patches, rel, cap=2)
    if not (len(capped) == 1 and capped[0].startswith("composition search exceeded 2 states")):
        failed += 1
    return failed


def selftest_amendment(amendment: Amendment) -> int:
    rid = amendment.requirement
    proposed, current = proposed_bytes(amendment), read_subjects()
    if structure_findings(amendment, proposed, current):
        print(f"SELFTEST FAILED: the package does not verify before mutation: {structure_findings(amendment, proposed, current)}")
        return 1
    spec = proposed[SPEC]
    other = "PWB-REQ-003" if rid != "PWB-REQ-003" else "PWB-REQ-004"
    common = (
        ("other requirement drift", f"### Requirement: {other} — ", f"### Requirement: {other} —  ", f"{other} changed"),
        ("preamble drift", "## Purpose\n", "## Purpose (amended)\n", "the specification text before the requirements changed"),
        ("signed line edited", f"### Requirement: {rid} — ", f"### Requirement: {rid} – ", f"signed {rid} line edited or removed"),
        ("warrant dropped", "\nwarrants:\n  primary: ", "\nwarrants:\n  primary: X", f"{rid} warrants changed"),
        ("replaced line truncated", amendment.replaced[0].rstrip("."), amendment.replaced[0].rstrip(".")[:-6] + "zzzzzz", f"signed {rid} replaced line lost its signed text"),
    )
    failed = 0
    for name, old, new, expected in common + amendment.mutants:
        if name == "warrant dropped":
            blk = dict(requirement_blocks(spec.decode("utf-8"))[1])[rid]
            mutated = spec.replace(blk.encode("utf-8"), _replace(blk.encode("utf-8"), old, new), 1)
        else:
            mutated = _replace(spec, old, new)
        if mutated == spec or not any(f.startswith(expected) for f in spec_findings(amendment, mutated, current[SPEC])) or not generated_findings({**proposed, SPEC: mutated}):
            print(f"SELFTEST FAILED: mutant {name!r}")
            failed += 1
    if not generated_findings({**proposed, GOVERNING: _replace(proposed[GOVERNING], rid, "PWB-REQ-000")}):
        failed += 1
    with tempfile.TemporaryDirectory() as temp:
        drifted = pathlib.Path(temp) / "spec.md.patch"
        old_d, new_d = amendment.patch_drift
        text = (ROOT / amendment.proposed_dir / "spec.md.patch").read_text(encoding="utf-8")
        drifted.write_text(text.replace(old_d, new_d, 1), encoding="utf-8")
        others = [p for p in patch_files(amendment) if p.name != "spec.md.patch"]
        if not any("does not apply" in f for f in check_amendment(amendment, others + [drifted])[0]):
            failed += 1
        sentinel = "order sentinel: --check consulted the all-orders predicate"
        global pending_order_findings
        real = pending_order_findings
        pending_order_findings = lambda *a, **kw: [sentinel]  # noqa: E731
        try:
            if check_amendment(amendment)[0] != [sentinel]:
                failed += 1
        finally:
            pending_order_findings = real
        if not composition_findings(amendment, mine=drifted):
            failed += 1
        failed += order_selftest(pathlib.Path(temp))
        fake = pathlib.Path(temp) / "candidates"
        (fake / "pwb-unlisted-sibling/proposed").mkdir(parents=True)
        (fake / "pwb-unlisted-sibling/proposed/spec.md.patch").write_text(f"--- a/{SPEC.as_posix()}\n+++ b/{SPEC.as_posix()}\n", encoding="utf-8")
        if sibling_findings(amendment, fake) != ["unclassified sibling package patches the PWB spec: pwb-unlisted-sibling"]:
            failed += 1
    if failed:
        return 1
    print(
        f"selftest: {len(common) + len(amendment.mutants)} structure mutants, declaration tampering, patch drift, "
        "drifted composition, divergent and failing application orders, a patch that applies nowhere, the order-search cap, "
        "--check's use of the all-orders predicate and an unclassified sibling all fail closed on their own predicates"
    )
    return 0


def write_amendment(amendment: Amendment) -> int:
    try:
        amendment.to_package(ROOT).regenerate_governing_patch(ROOT, write_files=True)
    except ValueError as err:
        print("refusing: CONTRACT-COVERAGE.md would change; this engine patches only the spec" if "CONTRACT-COVERAGE.md would change" in str(err) else f"refusing: {err}")
        return 1
    print(f"wrote the derived GOVERNING-DEPENDENCIES patch and {amendment.manifest_path}")
    return 0


def apply_amendment(amendment: Amendment, at_adoption: bool) -> int:
    return amendment.to_package(ROOT).apply(ROOT, at_adoption=at_adoption)


def main_amendment(amendment: Amendment, argv: list[str]) -> int:
    parser = argparse.ArgumentParser()
    for flag in ("--check", "--selftest", "--diff", "--write", "--apply", "--at-adoption"):
        parser.add_argument(flag, action="store_true")
    args = parser.parse_args(argv)
    if args.selftest:
        return selftest_amendment(amendment)
    if args.apply:
        return apply_amendment(amendment, args.at_adoption)
    if args.write:
        return write_amendment(amendment)
    if args.diff:
        for p in patch_files(amendment):
            print(p.read_text(encoding="utf-8"), end="")
        return 0
    if not args.check:
        print("refusing: choose --check, --selftest, --diff or --write")
        return 2
    findings, proposed = check_amendment(amendment)
    if findings:
        print(f"{amendment.label.upper()} CANDIDATE FINDINGS:")
        for f in findings:
            print(f"  {f}")
        return 1
    assert proposed is not None
    _, blocks = requirement_blocks(proposed[SPEC].decode("utf-8"))
    scenarios = proposed[SPEC].decode("utf-8").count("\n#### Scenario: ")
    print(
        f"{amendment.label} candidate matches {len(BEHAVIOR_SUBJECTS)} proposed subjects "
        f"({len(PATCHED)} patched); {len(blocks)} requirements, {scenarios} scenarios; "
        "structure, regeneration, contract coverage, sibling classification and "
        "pending-sibling composition (pairwise, and one result in every order) verify"
    )
    return 0


# --- Engine Rule-6 selftest & CLI --------------------------------------------


def engine_selftest() -> int:
    """Rule-6 selftest over PatchPackage states, operations, and failure predicates."""
    cases: list[tuple[str, bool]] = []
    with tempfile.TemporaryDirectory(prefix="patchpkg-selftest-") as tmp:
        tree = pathlib.Path(tmp) / "repo"
        (tree / "scripts").mkdir(parents=True)
        (tree / "scripts/synth_deps.py").write_text(
            "import hashlib\ndef generate(t):\n"
            "    return (f'# Deps\\n> Source: `spec.md` sha256 `{hashlib.sha256(t.encode()).hexdigest()}` — ok\\n', [])\n",
            encoding="utf-8",
        )
        spec_rel, gov_rel = pathlib.Path("subjects/spec.md"), pathlib.Path("subjects/GOVERNING-DEPENDENCIES.md")
        cand_rel, prop_rel, man_rel = pathlib.Path("candidates/demo"), pathlib.Path("candidates/demo/proposed"), pathlib.Path("candidates/demo/DEMO-MANIFEST.txt")
        spec_v1, spec_v2 = b"# Spec\n\nline one\nline two\n", b"# Spec\n\nline one\nline two amended\n"
        gov_v1 = f"# Deps\n> Source: `spec.md` sha256 `{sha256(spec_v1)}` — ok\n".encode("utf-8")
        gov_v2 = f"# Deps\n> Source: `spec.md` sha256 `{sha256(spec_v2)}` — ok\n".encode("utf-8")
        (tree / spec_rel).parent.mkdir(parents=True)
        (tree / spec_rel).write_bytes(spec_v1)
        (tree / gov_rel).write_bytes(gov_v1)
        pkg = PatchPackage(PackageDescriptor.from_dict({
            "schema": DESCRIPTOR_SCHEMA, "id": "demo", "version": "1.0", "title": "DEMO MANIFEST", "label": "demo",
            "candidate_dir": cand_rel.as_posix(), "proposed_dir": prop_rel.as_posix(),
            "subjects": [
                {"key": "spec", "path": spec_rel.as_posix(), "patch": "spec.md.patch"},
                {"key": "governing", "path": gov_rel.as_posix(), "patch": "GOVERNING-DEPENDENCIES.md.patch", "derived": True},
            ],
            "manifest": {"path": man_rel.as_posix(), "format": "sha256_manifest", "header_lines": ["# DEMO MANIFEST"]},
            "affected_identifiers": ["DEMO-REQ-001"], "phrase": "ADOPT DEMO: <sha256>",
            "base_resolution": {"mode": "reverse_if_applied"},
            "derived_governing": {"spec_path": spec_rel.as_posix(), "governing_path": gov_rel.as_posix(), "generator_module": "synth_deps"},
            "apply_policy": {"require_at_adoption": True},
        }), root=tree)

        cases.append(("state absent before candidate dir exists", pkg.state() == STATE_ABSENT))
        (tree / prop_rel).mkdir(parents=True)
        (tree / prop_rel / "spec.md.patch").write_text(unified_patch(spec_rel, spec_v1, spec_v2), encoding="utf-8")
        patch_text, regen = pkg.regenerate_governing_patch(write_files=True)
        cases.append((
            "regenerate_governing_patch writes exact governing bytes and manifest",
            regen[gov_rel] == gov_v2
            and (tree / prop_rel / "GOVERNING-DEPENDENCIES.md.patch").read_text(encoding="utf-8") == patch_text
            and (tree / man_rel).is_file(),
        ))
        cases.append(("state unapplied after build", pkg.state() == STATE_UNAPPLIED))
        cases.append(("clean package verifies", pkg.verify()[0] == []))

        def mutant(label: str, path: pathlib.Path, fn: Callable[[], None], expect: str = "") -> None:
            saved = path.read_bytes() if path.is_file() else None
            try:
                fn()
                found, _ = pkg.verify()
                ok = bool(found) and (not expect or any(expect in f for f in found))
                cases.append((label, ok))
            finally:
                if saved is not None:
                    path.write_bytes(saved)
                elif path.is_file():
                    path.unlink()

        orig_patch = (tree / prop_rel / "spec.md.patch").read_text(encoding="utf-8")
        orig_man = (tree / man_rel).read_text(encoding="utf-8")
        bad_h = ("0" if orig_man.splitlines()[-1][0] != "0" else "1") + orig_man.splitlines()[-1][1:64]
        gov_patch_file = tree / prop_rel / "GOVERNING-DEPENDENCIES.md.patch"
        bad_gov = unified_patch(
            gov_rel, gov_v1, gov_v2.replace("\u2014 ok".encode(), "\u2014 bad".encode())
        )
        bad_gov_src = unified_patch(
            gov_rel, gov_v1, gov_v2.replace(sha256(spec_v2).encode(), b"0" * 64)
        )
        mutant(
            "rule-6 corrupt patch fails verify",
            tree / prop_rel / "spec.md.patch",
            lambda: (tree / prop_rel / "spec.md.patch").write_text(
                orig_patch.replace(" line one", " line ONE"), encoding="utf-8"
            ),
        )
        mutant(
            "rule-6 corrupt manifest digest fails verify",
            tree / man_rel,
            lambda: (tree / man_rel).write_text(
                orig_man.replace(orig_man.splitlines()[-1][:64], bad_h, 1), encoding="utf-8"
            ),
            "manifest differs",
        )
        mutant(
            "rule-6 corrupt manifest path fails verify",
            tree / man_rel,
            lambda: (tree / man_rel).write_text(
                orig_man.replace(spec_rel.as_posix(), "subjects/other.md", 1), encoding="utf-8"
            ),
            "manifest row population or path differs",
        )
        mutant("rule-6 missing manifest fails verify", tree / man_rel, lambda: (tree / man_rel).unlink(), "manifest missing")
        mutant(
            "rule-6 governing patch wrong source digest fails verify",
            gov_patch_file,
            lambda: gov_patch_file.write_text(bad_gov_src, encoding="utf-8"),
            "does not name the proposed spec digest",
        )
        mutant(
            "rule-6 tampered derived governing patch fails verify",
            gov_patch_file,
            lambda: gov_patch_file.write_text(bad_gov, encoding="utf-8"),
            "differs from regeneration",
        )
        mutant(
            "rule-6 corrupt subject fails verify",
            tree / spec_rel,
            lambda: (tree / spec_rel).write_bytes(spec_v1.replace(b"line one", b"line drifted")),
        )
        mutant(
            "rule-6 extra patch fails verify",
            tree / prop_rel / "extra.patch",
            lambda: (tree / prop_rel / "extra.patch").write_text("", encoding="utf-8"),
            "population",
        )
        # Stray patch leaves state() and build() aligned (both use declared_patches) while verify() fails
        stray_p = tree / prop_rel / "stray.patch"
        stray_p.write_text("--- a/subjects/spec.md\n+++ b/subjects/spec.md\n", encoding="utf-8")
        try:
            st_stray = pkg.state()
            b_stray = pkg.build()
            v_stray, _ = pkg.verify()
            cases.append((
                "stray patch keeps state/build aligned while verify flags population",
                st_stray == STATE_UNAPPLIED and b_stray.state == STATE_UNAPPLIED and any("population" in f for f in v_stray),
            ))
        finally:
            stray_p.unlink()
        mutant(
            "rule-6 multi-target patch fails verify",
            tree / prop_rel / "spec.md.patch",
            lambda: (tree / prop_rel / "spec.md.patch").write_text(
                orig_patch + "\n--- a/subjects/extra.md\n+++ b/subjects/extra.md\n@@ -1 +1 @@\n-a\n+b\n",
                encoding="utf-8",
            ),
            "expected exactly one declared patched subject",
        )
        mutant(
            "rule-6 undeclared patch target fails verify",
            tree / prop_rel / "spec.md.patch",
            lambda: (tree / prop_rel / "spec.md.patch").write_text(
                orig_patch.replace("subjects/spec.md", "subjects/undeclared.md"),
                encoding="utf-8",
            ),
            "not a declared patched subject",
        )

        # allow_subject_subset=False refuses partial keys without writing any subject
        with contextlib.redirect_stdout(io.StringIO()):
            rc_no_flag = pkg.apply(at_adoption=False)
            rc_bad_key = pkg.apply(at_adoption=True, keys=["bad"])
            rc_subset_refused = pkg.apply(at_adoption=True, keys=["spec"])
        cases.append(("apply without --at-adoption refuses", rc_no_flag == 2))
        cases.append(("apply with unknown subject key refuses", rc_bad_key == 2))
        cases.append((
            "apply partial subject subset refuses when allow_subject_subset=False",
            rc_subset_refused == 2 and (tree / spec_rel).read_bytes() == spec_v1 and (tree / gov_rel).read_bytes() == gov_v1,
        ))

        # allow_subject_subset=True permits partial apply of one subject in a fresh copy
        sub_tree = pathlib.Path(tmp) / "subset"
        shutil.copytree(tree, sub_tree)
        sub_desc = dataclasses.replace(pkg.descriptor, apply_policy=ApplyPolicy(True, None, allow_subject_subset=True))
        sub_pkg = PatchPackage(sub_desc, root=sub_tree)
        with contextlib.redirect_stdout(io.StringIO()):
            rc_subset_ok = sub_pkg.apply(at_adoption=True, keys=["spec"])
        cases.append((
            "apply partial subject subset writes only selected subject when allow_subject_subset=True",
            rc_subset_ok == 0 and (sub_tree / spec_rel).read_bytes() == spec_v2 and (sub_tree / gov_rel).read_bytes() == gov_v1,
        ))

        with contextlib.redirect_stdout(io.StringIO()):
            rc_ok = pkg.apply(at_adoption=True)
            rc_second = pkg.apply(at_adoption=True)
        cases.append((
            "apply transitions unapplied -> applied and verifies",
            rc_ok == 0
            and pkg.state() == STATE_APPLIED
            and (tree / spec_rel).read_bytes() == spec_v2
            and pkg.verify()[0] == [],
        ))
        cases.append(("second apply refuses in applied state", rc_second != 0))

        # Undeclared sibling detection
        sib_tree = pathlib.Path(tmp) / "sib"
        (sib_tree / "candidates/demo/proposed").mkdir(parents=True)
        (sib_tree / "candidates/declared/proposed").mkdir(parents=True)
        (sib_tree / "candidates/undeclared/proposed").mkdir(parents=True)
        for d in ("demo", "declared", "undeclared"):
            (sib_tree / f"candidates/{d}/proposed/spec.md.patch").write_text("", encoding="utf-8")
        sib_pkg = PatchPackage(PackageDescriptor.from_dict({
            "schema": DESCRIPTOR_SCHEMA, "id": "sib", "candidate_dir": "candidates/demo",
            "subjects": [{"key": "spec", "path": "subjects/spec.md", "patch": "spec.md.patch"}],
            "manifest": {"format": "none"},
            "base_resolution": {"mode": "direct", "candidates_dir": "candidates", "declared_siblings": ["candidates/declared"]},
        }), root=sib_tree)
        sib_f = sib_pkg.sibling_undeclared_findings()
        (sib_tree / "candidates/undeclared/proposed/spec.md.patch").unlink()
        cases.append((
            "rule-6 undeclared sibling patch fails while declared sibling passes",
            any("undeclared sibling" in f for f in sib_f) and sib_pkg.sibling_undeclared_findings() == [],
        ))

        # predecessor_records digest mismatch check
        pred_tree = pathlib.Path(tmp) / "pred"
        (pred_tree / "subjects").mkdir(parents=True)
        (pred_tree / "decisions").mkdir(parents=True)
        (pred_tree / "candidates/p/proposed").mkdir(parents=True)
        pred_v1, pred_v2 = b'{"v": 1}\n', b'{"v": 2}\n'
        (pred_tree / "subjects/doc.json").write_bytes(pred_v1)
        (pred_tree / "decisions/PRED.md").write_text(f"Exact digest (SHA-256): `{sha256(pred_v1)}`\n", encoding="utf-8")
        (pred_tree / "candidates/p/proposed/doc.json.patch").write_text(
            unified_patch(pathlib.Path("subjects/doc.json"), pred_v1, pred_v2), encoding="utf-8"
        )
        pred_pkg = PatchPackage(PackageDescriptor.from_dict({
            "schema": DESCRIPTOR_SCHEMA, "id": "pred", "candidate_dir": "candidates/p",
            "subjects": [{
                "key": "doc", "path": "subjects/doc.json", "patch": "doc.json.patch",
                "predecessor_record": "decisions/PRED.md", "record": "decisions/NEW.md",
            }],
            "manifest": {"format": "none"},
            "base_resolution": {"mode": "predecessor_records"},
        }), root=pred_tree)
        pred_ok = pred_pkg.verify()[0] == []
        (pred_tree / "subjects/doc.json").write_bytes(b'{"v": 9}\n')
        pred_bad = pred_pkg.verify()[0]
        cases.append((
            "rule-6 predecessor_records detects subject digest mismatch",
            pred_ok and any("not the argument" in f for f in pred_bad),
        ))

        # Unpatched subject unexpectedly moved by a patch fails verify()
        unp_tree = pathlib.Path(tmp) / "unpatched"
        (unp_tree / "subjects").mkdir(parents=True)
        (unp_tree / "candidates/u/proposed").mkdir(parents=True)
        (unp_tree / "subjects/a.md").write_bytes(b"a1\n")
        (unp_tree / "subjects/b.md").write_bytes(b"b1\n")
        p_a = unp_tree / "candidates/u/proposed/a.md.patch"
        p_b = unp_tree / "candidates/u/proposed/b.md.patch"
        p_a.write_text(unified_patch(pathlib.Path("subjects/a.md"), b"a1\n", b"a2\n"), encoding="utf-8")
        p_b.write_text(unified_patch(pathlib.Path("subjects/b.md"), b"b1\n", b"b2\n"), encoding="utf-8")
        unp_pkg = PatchPackage(PackageDescriptor.from_dict({
            "schema": DESCRIPTOR_SCHEMA, "id": "unp", "candidate_dir": "candidates/u",
            "subjects": [
                {"key": "a", "path": "subjects/a.md", "patch": "a.md.patch"},
                {"key": "b", "path": "subjects/b.md"},
            ],
            "manifest": {"format": "none"},
            "base_resolution": {"mode": "direct", "allow_noop": False, "exact_patch_population": False},
        }), root=unp_tree)
        unp_f, _ = unp_pkg.verify(patches=[p_a, p_b])
        cases.append((
            "rule-6 unpatched subject moved by patch fails verify",
            any("subject change does not match its declaration" in f for f in unp_f),
        ))

        # Semantic-delta clause that fails to reproduce proposed bytes fails delta_clause_findings
        del_tree = pathlib.Path(tmp) / "delta"
        (del_tree / "d").mkdir(parents=True)
        d_rel = pathlib.Path("d/SEMANTIC-DELTA.md")
        s_rel = pathlib.Path("s/spec.md")
        s_before = b"### Requirement: R1\nID: REQ-demo-001\n\n#### Scenario: S1\n- THEN old\n"
        s_after = b"### Requirement: R1\nID: REQ-demo-001\n\n#### Scenario: S1\n- THEN new\n"
        aff = compute_affected_ids(s_before, s_after)
        (del_tree / d_rel).write_text(
            f"# Delta\n\n```affected-ids\n{aff}```\n\n"
            "### C1 \u2014 `spec.md` \u2014 edit\n\nCurrent:\n\n```text\n- THEN old\n```\n\nProposed:\n\n```text\n- THEN wrong\n```\n",
            encoding="utf-8",
        )
        del_f = delta_clause_findings(del_tree, d_rel, s_rel, (s_rel,), {s_rel: s_before}, {s_rel: s_after})
        cases.append((
            "rule-6 non-reproducing delta clause fails delta_clause_findings",
            any("do not reproduce the proposed" in f for f in del_f),
        ))
        sys.modules.pop("synth_deps", None)

    failing = sum(0 if ok else 1 for _n, ok in cases)
    for name, ok in cases:
        print(f"{'PASS' if ok else 'FAIL'} {name}")
    print(f"{len(cases)} fixtures, {failing} failing")
    return 0 if failing == 0 else 1


def cli_main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m syzygy_gov.package", description="Run PatchPackage operations driven by a JSON descriptor.")
    parser.add_argument("descriptor", nargs="?", help="descriptor ID or path to descriptor JSON")
    parser.add_argument("--list", action="store_true", help="list registered descriptors")
    parser.add_argument("--root", default=None, help="override repository root")
    mode = parser.add_mutually_exclusive_group()
    for flag in ("--check", "--write", "--diff", "--manifest-digest", "--state", "--regenerate-governing-patch", "--apply", "--selftest"):
        mode.add_argument(flag, action="store_true")
    parser.add_argument("--at-adoption", action="store_true")
    parser.add_argument("--subjects", nargs="*", default=None)
    args = parser.parse_args(list(argv) if argv is not None else None)
    if args.list:
        for path in list_descriptors():
            desc = PackageDescriptor.from_json(path)
            print(f"{desc.id}  v{desc.version}  {path.relative_to(ROOT).as_posix()}")
        return 0
    if args.selftest and args.descriptor is None:
        return engine_selftest()
    if not args.descriptor:
        parser.error("provide a descriptor ID/path, --list, or --selftest")
    root = pathlib.Path(args.root).resolve() if args.root else ROOT
    pkg = PatchPackage.from_descriptor(args.descriptor, root=root)
    if args.selftest:
        return int(_load_hook(pkg.descriptor.hooks["selftest"], root)()) if "selftest" in pkg.descriptor.hooks else engine_selftest()
    if args.state:
        print(pkg.state(root))
        return 0
    if args.diff:
        sys.stdout.write(pkg.diff(root))
        return 0
    if args.manifest_digest:
        print(pkg.manifest_digest(root))
        return 0
    if args.regenerate_governing_patch:
        try:
            pkg.regenerate_governing_patch(root, write_files=True)
        except ValueError as err:
            print(f"refusing: {err}")
            return 1
        print(f"regenerated governing patch for {pkg.descriptor.id}")
        return 0
    if args.write:
        return pkg.write(root)
    if args.apply:
        return pkg.apply(root, at_adoption=args.at_adoption, keys=args.subjects)
    if not args.check:
        print("refusing: choose --check, --write, --diff, --apply, --manifest-digest, --state or --selftest")
        return 2
    findings, built = pkg.verify(root)
    if findings:
        print(f"{pkg.descriptor.label} package does not verify:")
        for f in findings:
            print(f"  {f}")
        return 1
    if "summary" in pkg.descriptor.hooks and built is not None:
        print(_load_hook(pkg.descriptor.hooks["summary"], root)(pkg, root, built))
    else:
        print(f"OK: {pkg.descriptor.id} ({pkg.state(root) if built is None else built.state})")
    return 0


if __name__ == "__main__":
    raise SystemExit(cli_main(sys.argv[1:]))
