#!/usr/bin/env python3
"""Thin PatchPackage entry point & version-chain hooks for dossier local-agent mode v1.7.

Descriptor: ``scripts/syzygy_gov/descriptors/polaris-dossier-local-agent-mode-v1-7.json``.
State machine, scratch patch application, ``affected-ids`` computation, semantic-delta
clause checks, sibling quotation checks, ``PROPOSED-SUBJECTS.json`` rendering,
verification orchestration, and apply orchestration live in
``syzygy_gov.package.PatchPackage``.

Fixtures live in ``scripts/tests/test_build_polaris_dossier_local_agent_mode_v1_7.py``.
"""

from __future__ import annotations

import argparse
import importlib
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
_SCRIPTS = str(ROOT / "scripts")
if _SCRIPTS not in sys.path:
    sys.path.insert(0, _SCRIPTS)

import build_polaris_dossier_local_agent_mode as v10  # noqa: E402
import build_polaris_dossier_local_agent_mode_v1_1 as v11  # noqa: E402
from syzygy_gov.digest import sha256_hex as sha  # noqa: E402
from syzygy_gov.package import (  # noqa: E402
    PackageBuildResult,
    PatchPackage,
    compute_affected_ids as affected_ids,
    delta_clause_findings,
    sibling_quotation_findings,
)

DESCRIPTOR_ID = "polaris-dossier-local-agent-mode-v1-7"
PACKAGE = PatchPackage.from_descriptor(DESCRIPTOR_ID, root=ROOT)
DESCRIPTOR = PACKAGE.descriptor
_VC = DESCRIPTOR.version_chain
assert (
    _VC is not None
    and _VC.base_version is not None
    and _VC.predecessor_module is not None
    and _VC.record_path is not None
    and _VC.status_path is not None
    and _VC.versions
)
v16 = importlib.import_module(_VC.predecessor_module)

KEY, VERSION, BASE_VERSION, CHANGE = v10.KEY, DESCRIPTOR.version, _VC.base_version, v10.CHANGE
CANDIDATE, PROPOSED, SPEC = DESCRIPTOR.candidate_dir, DESCRIPTOR.proposed_dir, v10.INSTALLED_SPEC
MAIN_PATCHES = tuple((s.patch, s.path) for s in DESCRIPTOR.patched_subjects if s.patch is not None)
TARGETS, DECISIONS, RECORD_STEM, STATUS = DESCRIPTOR.subject_paths, v10.DECISIONS, v11.RECORD_STEM, _VC.status_path
_VERSION_RECORDS = {entry["version"]: pathlib.Path(entry["record"]) for entry in _VC.versions}
V10_RECORD, V11_RECORD, V12_RECORD = _VERSION_RECORDS["1.0"], _VERSION_RECORDS["1.1"], _VERSION_RECORDS["1.2"]
V13_RECORD, V14_RECORD, V15_RECORD = _VERSION_RECORDS["1.3"], _VERSION_RECORDS["1.4"], _VERSION_RECORDS["1.5"]
V16_RECORD, V17_RECORD = _VERSION_RECORDS[BASE_VERSION], _VC.record_path
V16_LINKS = "(" + ";\n    ".join(
    f"[v{e['version']} sign-off]({e['record']})" for e in _VC.versions if e["version"] != VERSION
) + ")"
EIGHT_LINKS = "(" + ";\n    ".join(
    f"[v{e['version']} sign-off]({e['record']})" for e in _VC.versions
) + ")"
assert DESCRIPTOR.delta is not None and DESCRIPTOR.manifest.path is not None
DELTA, SIBLINGS, SUBJECTS = DESCRIPTOR.delta.path, DESCRIPTOR.delta.siblings, DESCRIPTOR.manifest.path


def forward(root: pathlib.Path) -> dict[pathlib.Path, bytes] | None:
    return PACKAGE.forward(root)


def backward(root: pathlib.Path) -> dict[pathlib.Path, bytes] | None:
    return PACKAGE.backward(root)


def state(root: pathlib.Path) -> str:
    return PACKAGE.state(root)


def layers(root: pathlib.Path) -> tuple[dict[pathlib.Path, bytes], dict[pathlib.Path, bytes]] | None:
    return PACKAGE.layers(root)


def subject_bytes(root: pathlib.Path = ROOT) -> bytes:
    after = forward(root)
    if after is None:
        raise ValueError(f"the v{VERSION} patches do not apply to the tree")
    return after[SPEC]


def delta_findings(root: pathlib.Path, before: dict[pathlib.Path, bytes], after: dict[pathlib.Path, bytes]) -> list[str]:
    return delta_clause_findings(root, DELTA, SPEC, TARGETS, before, after)


def sibling_findings(root: pathlib.Path, before: bytes, after: bytes) -> list[str]:
    return sibling_quotation_findings(root, SIBLINGS, before, after, VERSION)


def proposed_subjects(root: pathlib.Path = ROOT) -> str:
    after = forward(root)
    if after is None:
        raise ValueError(f"the v{VERSION} patches do not apply to the tree")
    rendered = PACKAGE.render_manifest(after, root=root)
    assert rendered is not None
    return rendered


def pre_verify_hook(pkg: PatchPackage, root: pathlib.Path) -> list[str]:
    """Check the v1.6 predecessor chain before PatchPackage attempts v1.7 build."""
    findings = [f"v{BASE_VERSION} builder: {f}" for f in v16.check(root)]
    base = v16.state(root)
    if base != "applied":
        findings.append(f"v{BASE_VERSION} is {base}, not installed; v{VERSION} patches the installed v{BASE_VERSION}")
    if any(not p.is_file() for _s, p in pkg.declared_patches(root)):
        return findings
    if not (root / V16_RECORD).is_file():
        findings.append(f"{V16_RECORD.as_posix()} is absent; the v{BASE_VERSION} signed bytes are unknown")
    elif base == "applied":
        findings += [f"v{BASE_VERSION} signed bytes: {f}" for f in v16.signed_v16_findings(root)]
    return findings


def verify_hook(_pkg: PatchPackage, root: pathlib.Path, built: PackageBuildResult) -> list[str]:
    """Check PROJECT-STATUS links and spec shape once PatchPackage builds v1.7."""
    findings: list[str] = []
    if built.state == "unapplied":
        if (root / STATUS).is_file() and (root / STATUS).read_text(encoding="utf-8").count(V16_LINKS) != 1:
            findings.append(
                f"{STATUS}: does not carry the v1.0 through v{BASE_VERSION} record links exactly once; "
                f"the install would name no v{VERSION} record"
            )
        findings += v11._shape(built.proposed[SPEC], f"{SPEC.as_posix()} with the v{VERSION} patches")
    else:
        findings += v11._shape((root / SPEC).read_bytes(), SPEC.as_posix())
    return findings


def post_apply_hook(_pkg: PatchPackage, root: pathlib.Path, _built: PackageBuildResult) -> int:
    """Update PROJECT-STATUS.md links and figure after PatchPackage writes subjects."""
    status = root / STATUS
    status.write_text(
        v10.refigure(root, status.read_text(encoding="utf-8").replace(V16_LINKS, EIGHT_LINKS)),
        encoding="utf-8",
    )
    remaining = check(root)
    if state(root) != "applied" or remaining:
        print("FAILED after apply: " + " | ".join(remaining or [state(root)]))
        return 1
    reqs, scenarios = v10.status_figure(root)
    print(
        f"applied v{VERSION}; {STATUS} now reads {reqs} requirements and {scenarios} scenarios; "
        "next: check_spec_reconciliation.py --regenerate"
    )
    return 0


def check(root: pathlib.Path = ROOT) -> list[str]:
    return PACKAGE.verify(root)[0]


def applied(root: pathlib.Path = ROOT) -> bool:
    return state(root) == "applied" and not check(root)


def signed_findings(root: pathlib.Path) -> list[str]:
    versions = v11.recorded_versions(root)
    if not versions or versions[-1] < (1, 7):
        return v16.signed_findings(root)
    if versions[-1] != (1, 7):
        return [f"recorded version {versions[-1][0]}.{versions[-1][1]} has no builder; its bytes cannot be told from unsigned ones"]
    if not (root / CANDIDATE).is_dir():
        return [f"{V17_RECORD.as_posix()} exists but the v{VERSION} package is absent"]
    findings = [f"v{BASE_VERSION} signed bytes: {f}" for f in v16.signed_v16_findings(root)]
    current = state(root)
    if current != "applied":
        return findings + [f"the tree is not v{BASE_VERSION} plus the v{VERSION} patches as recorded (found {current})"]
    reviewed = v11.review_digest(root, V17_RECORD)
    if reviewed is None or sha((root / SPEC).read_bytes()) != reviewed:
        findings.append(f"the v{VERSION} spec is not the bytes its review read")
    return findings


def apply(root: pathlib.Path = ROOT) -> int:
    return PACKAGE.apply(root)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write-subjects", action="store_true")
    mode.add_argument("--print-affected-ids", action="store_true")
    args = parser.parse_args(argv)
    if args.print_affected_ids:
        pair = layers(ROOT)
        if pair is None:
            print(f"REFUSED: the package is {state(ROOT)}; no v{BASE_VERSION}/v{VERSION} pair to compare")
            return 2
        sys.stdout.write(affected_ids(pair[0][SPEC], pair[1][SPEC]))
        return 0
    if args.write_subjects:
        return PACKAGE.write(ROOT)
    findings = check(ROOT) + signed_findings(ROOT)
    if findings:
        print("FAILED")
        for f in findings:
            print(f"  - {f}")
        return 1
    current = state(ROOT)
    print(
        f"OK: the v{VERSION} package is not present; nothing to verify"
        if current == "absent"
        else f"OK: the v{VERSION} package verifies ({current})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
