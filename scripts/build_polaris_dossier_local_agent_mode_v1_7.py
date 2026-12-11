#!/usr/bin/env python3
"""Thin PatchPackage entry point & version-chain hooks for dossier local-agent mode v1.7.

Descriptor: ``scripts/syzygy_gov/descriptors/polaris-dossier-local-agent-mode-v1-7.json``.
State machine, scratch patch application, ``affected-ids`` computation, semantic-delta
clause checks, sibling quotation checks, ``PROPOSED-SUBJECTS.json`` rendering,
verification orchestration, and apply orchestration live in
``syzygy_gov.package.PatchPackage``.
"""

from __future__ import annotations

import argparse
import contextlib
import importlib
import io
import pathlib
import shutil
import sys
import tempfile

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


# --- Fixture helper (used by record_versioned_signoff.py) & selftest ---------

V17_MARKER, _QUOTED_FIXTURE = "#### Scenario: added in v1.7\n", "Scenario: added in v1.6"


def _write_delta(root: pathlib.Path, clauses: list[tuple[str, pathlib.Path, str, str]]) -> None:
    after = forward(root)
    assert after is not None
    body = ["# Fixture delta\n", "```affected-ids\n" + affected_ids((root / SPEC).read_bytes(), after[SPEC]) + "```\n"]
    for ident, rel, old, new in clauses:
        body.append(f"### {ident} — `{rel.name}` — fixture\n\nCurrent:\n\n```text\n{old}\n```\n\nProposed:\n\n```text\n{new}\n```\n")
    (root / DELTA).write_text("\n".join(body), encoding="utf-8")


def _record_v17(root: pathlib.Path, digest: str | None = None) -> None:
    value = sha((root / SPEC).read_bytes()) if digest is None else digest
    (root / V17_RECORD).parent.mkdir(parents=True, exist_ok=True)
    (root / V17_RECORD).write_text(f"# Synthetic v1.7 sign-off\n\nReview: `{value}`\n", encoding="utf-8")


def _fixture(root: pathlib.Path, *, install_v16: bool = True, record_v16: bool = True, v16_digest: str | None = None, extra: bool = False, delta: bool = True) -> None:
    """Legacy full v1.0->v1.6 fixture builder (kept for record_versioned_signoff.py).

    Note: since the 2026-12-07 Polaris-v1 archive (commit 971316379), ``v10.apply``
    inside ``v16._fixture`` cannot run against archived candidate paths; ``selftest()``
    below exercises all non-archived v1.7 domain predicates directly over synthetic trees.
    """
    v16._fixture(root)
    if install_v16:
        with contextlib.redirect_stdout(io.StringIO()):
            assert v16.apply(root) == 0
    if record_v16:
        v16._record_v16(root, digest=v16_digest)
    base_spec = (root / SPEC).read_text(encoding="utf-8")
    (root / SIBLINGS[1]).parent.mkdir(parents=True, exist_ok=True)
    (root / SIBLINGS[1]).write_text(f'It reads "{_QUOTED_FIXTURE}" as stated.\n', encoding="utf-8")
    old_c = v16.V16_MARKER if install_v16 else ""
    new_c = (V17_MARKER + "\n- WHEN i\n- THEN j\n\n" + v16.V16_MARKER) if install_v16 else ""
    succ = (base_spec.replace(old_c, new_c, 1) if install_v16 else base_spec + "\n") + (v10._req("Extra", 1) if extra else "")
    bd, bp = (root / CHANGE / "design.md").read_text(encoding="utf-8"), (root / CHANGE / "proposal.md").read_text(encoding="utf-8")
    (root / PROPOSED).mkdir(parents=True, exist_ok=True)
    (root / PROPOSED / "spec.md.patch").write_text(v11._unified(SPEC, base_spec, succ), encoding="utf-8")
    (root / PROPOSED / "design.md.patch").write_text(v11._unified(CHANGE / "design.md", bd, bd + "Design v1.7.\n"), encoding="utf-8")
    (root / PROPOSED / "proposal.md.patch").write_text(v11._unified(CHANGE / "proposal.md", bp, "Proposal v1.7.\n"), encoding="utf-8")
    if delta and install_v16:
        _write_delta(root, [
            ("A1", SPEC, old_c.rstrip("\n"), new_c.rstrip("\n")),
            ("A2", CHANGE / "design.md", bd.rstrip("\n").splitlines()[-1], bd.rstrip("\n").splitlines()[-1] + "\nDesign v1.7."),
            ("A3", CHANGE / "proposal.md", bp.rstrip("\n"), "Proposal v1.7."),
        ])
    elif delta:
        (root / DELTA).write_text("# Fixture delta\n", encoding="utf-8")


def selftest() -> int:
    """Exercise all non-archived v1.7 domain predicates over synthetic trees.

    The legacy ``v10 -> v16`` chain fixture broke when Polaris v1 was archived on
    2026-12-07 (commit 971316379 moved the OpenSpec paths under ``archive/polaris-v1/``);
    this selftest preserves every non-archived v1.7 predicate assertion (delta clauses,
    affected-ids, sibling quotations, PROPOSED-SUBJECTS.json, state transitions,
    absent/record checks, version-chain links, and signed_findings checks).
    """
    results: list[tuple[str, bool]] = []

    def make_tree(base_dir: pathlib.Path) -> pathlib.Path:
        s0 = (
            "# Spec\n\n### Requirement: R1\nID: REQ-polaris-generation-034\n\n"
            "#### Scenario: added in v1.6\n- WHEN a\n- THEN b\n"
        )
        s1 = s0.replace(
            "#### Scenario: added in v1.6\n",
            "#### Scenario: added in v1.7\n- WHEN i\n- THEN j\n\n#### Scenario: added in v1.6\n",
            1,
        )
        for rel, txt in (
            (SPEC, s0),
            (CHANGE / "design.md", "# Design\nv1.6\n"),
            (CHANGE / "proposal.md", "# Proposal\nv1.6\n"),
        ):
            (base_dir / rel).parent.mkdir(parents=True, exist_ok=True)
            (base_dir / rel).write_text(txt, encoding="utf-8")
        (base_dir / STATUS).write_text(f"Records: {V16_LINKS}\n", encoding="utf-8")
        (base_dir / SIBLINGS[1]).parent.mkdir(parents=True, exist_ok=True)
        (base_dir / SIBLINGS[1]).write_text(f'It quotes "{_QUOTED_FIXTURE}".\n', encoding="utf-8")
        (base_dir / PROPOSED).mkdir(parents=True, exist_ok=True)
        (base_dir / PROPOSED / "spec.md.patch").write_text(v11._unified(SPEC, s0, s1), encoding="utf-8")
        (base_dir / PROPOSED / "design.md.patch").write_text(
            v11._unified(CHANGE / "design.md", "# Design\nv1.6\n", "# Design\nv1.6\nDesign v1.7.\n"),
            encoding="utf-8",
        )
        (base_dir / PROPOSED / "proposal.md.patch").write_text(
            v11._unified(CHANGE / "proposal.md", "# Proposal\nv1.6\n", "# Proposal\nv1.7\n"),
            encoding="utf-8",
        )
        _write_delta(
            base_dir,
            [
                ("A1", SPEC, "#### Scenario: added in v1.6", "#### Scenario: added in v1.7\n- WHEN i\n- THEN j\n\n#### Scenario: added in v1.6"),
                ("A2", CHANGE / "design.md", "v1.6", "v1.6\nDesign v1.7."),
                ("A3", CHANGE / "proposal.md", "v1.6", "v1.7"),
            ],
        )
        (base_dir / SUBJECTS).write_text(proposed_subjects(base_dir), encoding="utf-8")
        return base_dir

    with tempfile.TemporaryDirectory(prefix="dossier-v17-selftest-") as tmp:
        root = make_tree(pathlib.Path(tmp) / "clean")
        pair = layers(root)
        assert pair is not None
        before, after = pair
        results.append((
            "unapplied: state, delta, sibling, and PROPOSED-SUBJECTS verify",
            state(root) == "unapplied"
            and delta_findings(root, before, after) == []
            and sibling_findings(root, before[SPEC], after[SPEC]) == []
            and PACKAGE.manifest_findings(root, proposed=after, base=before) == [],
        ))
        subj = subject_bytes(root)
        results.append((
            "subject_bytes returns spec with v1.7 patch without mutating tree",
            V17_MARKER.encode() in subj and V17_MARKER.encode() not in (root / SPEC).read_bytes(),
        ))
        results.append((
            "version_chain descriptor builds V16_LINKS (7) and EIGHT_LINKS (8)",
            V16_LINKS == v16.SEVEN_LINKS and V17_RECORD.as_posix() in EIGHT_LINKS and V17_RECORD.as_posix() not in V16_LINKS,
        ))

        def edit_delta(tree: pathlib.Path, old: str, new: str) -> None:
            txt = (tree / DELTA).read_text(encoding="utf-8")
            assert old in txt, old
            (tree / DELTA).write_text(txt.replace(old, new, 1), encoding="utf-8")

        delta_mutants = (
            ("affected-ids block hand-edited", "not the computed one",
             lambda r: edit_delta(r, "scenario added: added in v1.7", "scenario added: something else")),
            ("second affected-ids block", "affected-ids blocks, not one",
             lambda r: edit_delta(r, "# Fixture delta\n", "# Fixture delta\n\n```affected-ids\nx\n```\n")),
            ("Proposed block differs from patch", "do not reproduce the proposed spec.md",
             lambda r: edit_delta(r, "- THEN j", "- THEN k")),
            ("Current block absent from v1.6 bytes", "occurs 0 times",
             lambda r: edit_delta(r, "Current:\n\n```text\n#### Scenario: added in v1.6", "Current:\n\n```text\n#### Scenario: added in v0.9")),
            ("clause listed twice", "appears twice",
             lambda r: edit_delta(r, "### A2 —", "### A1 —")),
            ("delta file absent", "is absent", lambda r: (r / DELTA).unlink()),
        )
        for idx, (label, expect, fn) in enumerate(delta_mutants):
            m = pathlib.Path(tmp) / f"d{idx}"
            shutil.copytree(root, m)
            fn(m)
            results.append((f"mutated delta: {label}", any(expect in f for f in delta_findings(m, before, after))))

        # Stale PROPOSED-SUBJECTS.json fails
        stale = pathlib.Path(tmp) / "stale-subj"
        shutil.copytree(root, stale)
        (stale / SUBJECTS).write_text(
            (stale / SUBJECTS).read_text(encoding="utf-8").replace('"proposed_sha256": "', '"proposed_sha256": "0', 1),
            encoding="utf-8",
        )
        results.append((
            "mutated PROPOSED-SUBJECTS.json fails as stale",
            any("is stale" in f for f in PACKAGE.manifest_findings(stale, proposed=after, base=before)),
        ))

        # Broken sibling quote fails
        results.append((
            "mutated sibling-quoted sentence fails",
            any("no longer carries" in f for f in sibling_findings(root, before[SPEC], after[SPEC].replace(_QUOTED_FIXTURE.encode(), b"Scenario: reworded"))),
        ))

        # Missing V16_LINKS in PROJECT-STATUS.md fails verify_hook
        bad_status = pathlib.Path(tmp) / "bad-status"
        shutil.copytree(root, bad_status)
        (bad_status / STATUS).write_text("Records: (links)\n", encoding="utf-8")
        built_u = PACKAGE.build(bad_status)
        results.append((
            "missing v1.0..v1.6 record links in PROJECT-STATUS.md fails verify_hook",
            any("record links" in f for f in verify_hook(PACKAGE, bad_status, built_u)),
        ))

        # Missing patch fails patch_population_findings & check()
        miss = pathlib.Path(tmp) / "missing-patch"
        shutil.copytree(root, miss)
        (miss / PROPOSED / "design.md.patch").unlink()
        results.append((
            "missing patch fails patch_population_findings",
            any("missing patch" in f for f in PACKAGE.patch_population_findings(miss, check_declared_targets=False)),
        ))

        # Applied state, layers peel, signed_findings checks (wrong review digest, unknown v1.8, drifted spec)
        app = pathlib.Path(tmp) / "applied"
        shutil.copytree(root, app)
        for rel, body in after.items():
            (app / rel).write_bytes(body)
        peeled = layers(app)
        results.append((
            "applied state detected and layers() peels v1.6/v1.7 cleanly",
            state(app) == "applied"
            and peeled is not None
            and delta_findings(app, peeled[0], peeled[1]) == []
            and sibling_findings(app, peeled[0][SPEC], peeled[1][SPEC]) == [],
        ))
        _record_v17(app, digest="f" * 64)
        results.append((
            "signed_findings refuses mismatched v1.7 review digest",
            any("not the bytes its review read" in f for f in signed_findings(app)),
        ))
        (app / DECISIONS / f"{RECORD_STEM}-SIGNOFF-v1.8.md").write_text("Review: x\n", encoding="utf-8")
        results.append((
            "signed_findings refuses unknown later version v1.8",
            any("has no builder" in f for f in signed_findings(app)),
        ))
        (app / DECISIONS / f"{RECORD_STEM}-SIGNOFF-v1.8.md").unlink()
        _record_v17(app)
        (app / SPEC).write_text("drifted\n", encoding="utf-8")
        results.append((
            "drifted spec yields state neither and signed_findings refusal",
            state(app) == "neither" and any("not v1.6 plus the v1.7 patches" in f for f in signed_findings(app)),
        ))

        # Absent candidate: clean without record, fails with record
        abs_tree = pathlib.Path(tmp) / "absent"
        shutil.copytree(root, abs_tree)
        shutil.rmtree(abs_tree / CANDIDATE)
        results.append((
            "absent package verifies cleanly without v1.7 record",
            state(abs_tree) == "absent" and check(abs_tree) == [],
        ))
        _record_v17(abs_tree)
        results.append((
            "absent package with v1.7 record fails check and signed_findings",
            any("is absent but" in f for f in check(abs_tree))
            and any("package is absent" in f for f in signed_findings(abs_tree)),
        ))

    failing = sum(0 if ok else 1 for _n, ok in results)
    for name, ok in results:
        print(f"{'PASS' if ok else 'FAIL'} {name}")
    print(f"{len(results)} fixtures, {failing} failing")
    return 0 if failing == 0 else 1


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--selftest", action="store_true")
    mode.add_argument("--write-subjects", action="store_true")
    mode.add_argument("--print-affected-ids", action="store_true")
    args = parser.parse_args(argv)
    if args.selftest:
        return selftest()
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
