#!/usr/bin/env python3
"""Thin PatchPackage entry point & version-chain hook for dossier local-agent mode v1.7.

Descriptor: ``scripts/syzygy_gov/descriptors/polaris-dossier-local-agent-mode-v1-7.json``.
State machine, scratch patch application, ``affected-ids`` computation, semantic-delta
clause checks, sibling quotation checks, and ``PROPOSED-SUBJECTS.json`` rendering live
in ``syzygy_gov.package.PatchPackage``.
"""

from __future__ import annotations

import argparse
import contextlib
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
import build_polaris_dossier_local_agent_mode_v1_3 as v13  # noqa: E402
import build_polaris_dossier_local_agent_mode_v1_4 as v14  # noqa: E402
import build_polaris_dossier_local_agent_mode_v1_5 as v15  # noqa: E402
import build_polaris_dossier_local_agent_mode_v1_6 as v16  # noqa: E402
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

KEY, VERSION, CHANGE = v10.KEY, DESCRIPTOR.version, v10.CHANGE
CANDIDATE, PROPOSED, SPEC = DESCRIPTOR.candidate_dir, DESCRIPTOR.proposed_dir, v10.INSTALLED_SPEC
MAIN_PATCHES = tuple((s.patch, s.path) for s in DESCRIPTOR.patched_subjects if s.patch is not None)
TARGETS, DECISIONS, RECORD_STEM, STATUS = DESCRIPTOR.subject_paths, v10.DECISIONS, v11.RECORD_STEM, v10.STATUS
V10_RECORD, V11_RECORD, V12_RECORD = v11.V10_RECORD, v11.V11_RECORD, v13.V12_RECORD
V13_RECORD, V14_RECORD, V15_RECORD, V16_RECORD = v13.V13_RECORD, v14.V14_RECORD, v15.V15_RECORD, v16.V16_RECORD
assert DESCRIPTOR.version_chain is not None and DESCRIPTOR.version_chain.record_path is not None
V17_RECORD = DESCRIPTOR.version_chain.record_path
V16_LINKS = v16.SEVEN_LINKS
EIGHT_LINKS = (
    f"([v1.0 sign-off]({V10_RECORD.as_posix()});\n    [v1.1 sign-off]({V11_RECORD.as_posix()});\n"
    f"    [v1.2 sign-off]({V12_RECORD.as_posix()});\n    [v1.3 sign-off]({V13_RECORD.as_posix()});\n"
    f"    [v1.4 sign-off]({V14_RECORD.as_posix()});\n    [v1.5 sign-off]({V15_RECORD.as_posix()});\n"
    f"    [v1.6 sign-off]({V16_RECORD.as_posix()});\n    [v1.7 sign-off]({V17_RECORD.as_posix()}))"
)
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


def _predecessor_findings(root: pathlib.Path) -> list[str]:
    findings = [f"v1.6 builder: {f}" for f in v16.check(root)]
    base = v16.state(root)
    if base != "applied":
        findings.append(f"v1.6 is {base}, not installed; v{VERSION} patches the installed v1.6")
    missing = [p.relative_to(root).as_posix() for _s, p in PACKAGE.declared_patches(root) if not p.is_file()]
    if missing:
        return findings + [f"missing patch {m}" for m in missing]
    if not (root / V16_RECORD).is_file():
        findings.append(f"{V16_RECORD.as_posix()} is absent; the v1.6 signed bytes are unknown")
    elif base == "applied":
        findings += [f"v1.6 signed bytes: {f}" for f in v16.signed_v16_findings(root)]
    return findings


def verify_hook(_pkg: PatchPackage, root: pathlib.Path, built: PackageBuildResult) -> list[str]:
    findings = _predecessor_findings(root)
    if built.state == "unapplied":
        if (root / STATUS).is_file() and (root / STATUS).read_text(encoding="utf-8").count(V16_LINKS) != 1:
            findings.append(f"{STATUS}: does not carry the v1.0 through v1.6 record links exactly once; the install would name no v{VERSION} record")
        findings += v11._shape(built.proposed[SPEC], f"{SPEC.as_posix()} with the v{VERSION} patches")
    else:
        findings += v11._shape((root / SPEC).read_bytes(), SPEC.as_posix())
    return findings


def check(root: pathlib.Path = ROOT) -> list[str]:
    current = state(root)
    if current == "absent":
        return [f"the v{VERSION} package is absent but {V17_RECORD.as_posix()} exists"] if (root / V17_RECORD).exists() else []
    findings = _predecessor_findings(root)
    if any(f.startswith("missing patch ") for f in findings):
        return findings
    if current == "neither":
        return findings + [f"the tree is neither v1.6 nor v1.6 with the v{VERSION} patches"]
    pair = layers(root)
    assert pair is not None
    before, after = pair
    findings += delta_findings(root, before, after) + sibling_findings(root, before[SPEC], after[SPEC])
    if current == "unapplied":
        if (root / STATUS).is_file() and (root / STATUS).read_text(encoding="utf-8").count(V16_LINKS) != 1:
            findings.append(f"{STATUS}: does not carry the v1.0 through v1.6 record links exactly once; the install would name no v{VERSION} record")
        findings += v11._shape(after[SPEC], f"{SPEC.as_posix()} with the v{VERSION} patches")
        findings += PACKAGE.manifest_findings(root, proposed=after, base=before)
    else:
        findings += v11._shape((root / SPEC).read_bytes(), SPEC.as_posix())
    return findings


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
    findings = [f"v1.6 signed bytes: {f}" for f in v16.signed_v16_findings(root)]
    current = state(root)
    if current != "applied":
        return findings + [f"the tree is not v1.6 plus the v{VERSION} patches as recorded (found {current})"]
    reviewed = v11.review_digest(root, V17_RECORD)
    if reviewed is None or sha((root / SPEC).read_bytes()) != reviewed:
        findings.append(f"the v{VERSION} spec is not the bytes its review read")
    return findings


def apply(root: pathlib.Path = ROOT) -> int:
    current = state(root)
    if current != "unapplied":
        print(f"REFUSED: the package is {current}, not unapplied; nothing written")
        return 2
    findings = check(root)
    if findings:
        print("REFUSED: the package does not verify; nothing written")
        for f in findings:
            print(f"  - {f}")
        return 2
    after = forward(root)
    assert after is not None
    for rel, data in after.items():
        (root / rel).write_bytes(data)
    status = root / STATUS
    status.write_text(v10.refigure(root, status.read_text(encoding="utf-8").replace(V16_LINKS, EIGHT_LINKS)), encoding="utf-8")
    remaining = check(root)
    if state(root) != "applied" or remaining:
        print("FAILED after apply: " + " | ".join(remaining or [state(root)]))
        return 1
    reqs, scenarios = v10.status_figure(root)
    print(f"applied v{VERSION}; {STATUS} now reads {reqs} requirements and {scenarios} scenarios; next: check_spec_reconciliation.py --regenerate")
    return 0


# --- Fixture helper (used by record_versioned_signoff.py) & selftest ---------

V17_MARKER, _QUOTED_FIXTURE = "#### Scenario: added in v1.7\n", "Scenario: added in v1.6"


def _write_delta(root: pathlib.Path, clauses: list[tuple[str, pathlib.Path, str, str]]) -> None:
    after = forward(root)
    assert after is not None
    body = ["# Fixture delta\n", "```affected-ids\n" + affected_ids((root / SPEC).read_bytes(), after[SPEC]) + "```\n"]
    for ident, rel, old, new in clauses:
        body.append(f"### {ident} — `{rel.name}` — fixture\n\nCurrent:\n\n```text\n{old}\n```\n\nProposed:\n\n```text\n{new}\n```\n")
    (root / DELTA).write_text("\n".join(body), encoding="utf-8")


def _fixture(root: pathlib.Path, *, install_v16: bool = True, record_v16: bool = True, v16_digest: str | None = None, extra: bool = False, delta: bool = True) -> None:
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
    results: list[tuple[str, bool]] = []
    with tempfile.TemporaryDirectory(prefix="dossier-v17-selftest-") as tmp:
        t = pathlib.Path(tmp)
        s0 = "# Spec\n\n### Requirement: R1\nID: REQ-polaris-generation-034\n\n#### Scenario: added in v1.6\n- WHEN a\n- THEN b\n"
        s1 = s0.replace("#### Scenario: added in v1.6\n", "#### Scenario: added in v1.7\n- WHEN i\n- THEN j\n\n#### Scenario: added in v1.6\n", 1)
        for rel, txt in ((SPEC, s0), (CHANGE / "design.md", "# Design\nv1.6\n"), (CHANGE / "proposal.md", "# Proposal\nv1.6\n")):
            (t / rel).parent.mkdir(parents=True, exist_ok=True)
            (t / rel).write_text(txt, encoding="utf-8")
        (t / SIBLINGS[1]).parent.mkdir(parents=True, exist_ok=True)
        (t / SIBLINGS[1]).write_text(f'It quotes "{_QUOTED_FIXTURE}".\n', encoding="utf-8")
        (t / PROPOSED).mkdir(parents=True, exist_ok=True)
        (t / PROPOSED / "spec.md.patch").write_text(v11._unified(SPEC, s0, s1), encoding="utf-8")
        (t / PROPOSED / "design.md.patch").write_text(v11._unified(CHANGE / "design.md", "# Design\nv1.6\n", "# Design\nv1.6\nDesign v1.7.\n"), encoding="utf-8")
        (t / PROPOSED / "proposal.md.patch").write_text(v11._unified(CHANGE / "proposal.md", "# Proposal\nv1.6\n", "# Proposal\nv1.7\n"), encoding="utf-8")
        _write_delta(
            t,
            [
                ("A1", SPEC, "#### Scenario: added in v1.6", "#### Scenario: added in v1.7\n- WHEN i\n- THEN j\n\n#### Scenario: added in v1.6"),
                ("A2", CHANGE / "design.md", "v1.6", "v1.6\nDesign v1.7."),
                ("A3", CHANGE / "proposal.md", "v1.6", "v1.7"),
            ],
        )
        (t / SUBJECTS).write_text(proposed_subjects(t), encoding="utf-8")
        pair = layers(t)
        assert pair is not None
        before, after = pair
        results.append((
            "unapplied state & checks pass",
            state(t) == "unapplied"
            and delta_findings(t, before, after) == []
            and sibling_findings(t, before[SPEC], after[SPEC]) == []
            and PACKAGE.manifest_findings(t, proposed=after, base=before) == [],
        ))
        (t / DELTA).write_text((t / DELTA).read_text().replace("added in v1.7", "tampered", 1), encoding="utf-8")
        results.append(("rule-6 tampered affected-ids fails", bool(delta_findings(t, before, after))))
        (t / SUBJECTS).write_text((t / SUBJECTS).read_text().replace('"proposed_sha256": "', '"proposed_sha256": "0', 1), encoding="utf-8")
        results.append(("rule-6 tampered PROPOSED-SUBJECTS.json fails", bool(PACKAGE.manifest_findings(t, proposed=after, base=before))))
        results.append(("rule-6 broken sibling quote fails", bool(sibling_findings(t, before[SPEC], after[SPEC].replace(_QUOTED_FIXTURE.encode(), b"Scenario: renamed")))))
        for rel, body in after.items():
            (t / rel).write_bytes(body)
        results.append(("applied state detected", state(t) == "applied"))
        (t / SPEC).write_text("drifted\n", encoding="utf-8")
        results.append(("drifted subject yields neither", state(t) == "neither"))
        shutil.rmtree(t / CANDIDATE)
        results.append(("absent candidate yields absent", state(t) == "absent"))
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
            print(f"REFUSED: the package is {state(ROOT)}; no v1.6/v1.7 pair to compare")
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
    print("OK: the v1.7 package is not present; nothing to verify" if current == "absent" else f"OK: the v1.7 package verifies ({current})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
