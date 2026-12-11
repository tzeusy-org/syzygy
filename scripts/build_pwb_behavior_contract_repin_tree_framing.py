#!/usr/bin/env python3
"""Thin PatchPackage entry point & domain predicate hook for PWB behaviour-contract re-pin (tree framing).

Descriptor: ``scripts/syzygy_gov/descriptors/pwb-behavior-contract-repin-tree-framing.json``.
Generic patch, manifest, apply, and CLI machinery lives in ``syzygy_gov.package.PatchPackage``.
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import pathlib
import shutil
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
_SCRIPTS = str(ROOT / "scripts")
if _SCRIPTS not in sys.path:
    sys.path.insert(0, _SCRIPTS)

import build_pwb_behavior_contract_repin as first_repin  # noqa: E402
from build_pwb_behavior_contract_repin import (  # noqa: E402
    CONTRACT_ID, CONTRACT_KEYS, DECISIONS, PWB_SPEC, ROW, _contract, _count_contracts,
)
from syzygy_gov.digest import sha256_hex as sha256  # noqa: E402
from syzygy_gov.package import (  # noqa: E402
    PackageBuildResult, PackageSubject as Subject, PatchPackage, git_apply_single,
)

DESCRIPTOR_ID = "pwb-behavior-contract-repin-tree-framing"
PACKAGE = PatchPackage.from_descriptor(DESCRIPTOR_ID, root=ROOT)
DESCRIPTOR = PACKAGE.descriptor
CANDIDATE, PROPOSED, TITLE, SUBJECTS = DESCRIPTOR.candidate_dir, DESCRIPTOR.proposed_dir, DESCRIPTOR.title, DESCRIPTOR.subjects
OUT = DESCRIPTOR.manifest.path
assert OUT is not None
SIGNING_MANIFEST = pathlib.Path(str(DESCRIPTOR.extra["signing_manifest"]))
SIGNING_RECORD = pathlib.Path(str(DESCRIPTOR.extra["signing_record"]))
SIGNING_TAG = str(DESCRIPTOR.extra["signing_tag"])
SIGNED_BY = str(DESCRIPTOR.extra["signed_by"])
_SIGNING_AT = [rec for rec, _p in first_repin.LATER_SPEC_SIGNOFFS].index(SIGNING_RECORD)
LATER_SPEC_SIGNOFFS = first_repin.LATER_SPEC_SIGNOFFS[_SIGNING_AT + 1:]


def patch_path(subject: Subject) -> pathlib.Path:
    assert subject.patch is not None
    return PROPOSED / subject.patch


def performed(root: pathlib.Path, subject: Subject) -> bool:
    return PatchPackage.subject_performed(root, subject)


def read(root: pathlib.Path, rel: pathlib.Path) -> bytes:
    if not (root / rel).is_file():
        raise ValueError(f"missing input: {rel.as_posix()}")
    return (root / rel).read_bytes()


def predecessor_digest(root: pathlib.Path, subject: Subject) -> str:
    return PatchPackage.predecessor_digest(root, subject)


def signed_spec_digest(root: pathlib.Path) -> str:
    rows = [sha for sha, p in ROW.findall(read(root, SIGNING_MANIFEST).decode("utf-8")) if p == PWB_SPEC.as_posix()]
    if len(rows) != 1:
        raise ValueError(f"{SIGNING_MANIFEST.as_posix()} does not carry exactly one row for {PWB_SPEC.as_posix()}")
    return rows[0]


def spec_at_pin(root: pathlib.Path, later=None) -> bytes:
    """Replay ``spec.md`` back to the pinned signing-manifest row."""
    body = read(root, PWB_SPEC)
    for record, patch in reversed(LATER_SPEC_SIGNOFFS if later is None else later):
        if (root / record).is_file():
            body = git_apply_single(root / patch, PWB_SPEC, body, reverse=True)
    want = signed_spec_digest(root)
    if sha256(body) != want:
        raise ValueError(f"{PWB_SPEC.as_posix()} with the later signed patches reversed hashes to {sha256(body)}, not the pinned row {want}")
    return body


def subject_at_predecessor(root: pathlib.Path, subject: Subject) -> bytes:
    """Replay ``subject`` back to its predecessor act's exact digest."""
    if not performed(root, subject):
        return first_repin.subject_at_act(root, subject)
    body = git_apply_single(root / patch_path(subject), subject.path, read(root, subject.path), reverse=True)
    chain_files = {first_repin.MACHINE_CEILING_MANIFEST}
    for chain in first_repin.LATER_SUBJECT_ACTS.values():
        for rec, p in chain:
            if (root / rec).is_file():
                chain_files |= {rec, first_repin._later_patch(root, rec, p)}
    with tempfile.TemporaryDirectory() as tmp:
        view = pathlib.Path(tmp)
        for rel in sorted(chain_files, key=lambda p: p.as_posix()):
            if (root / rel).is_file():
                (view / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(root / rel, view / rel)
        (view / subject.path).parent.mkdir(parents=True, exist_ok=True)
        (view / subject.path).write_bytes(body)
        return first_repin.subject_at_act(view, subject)


def base_bytes(root: pathlib.Path, subject: Subject) -> bytes:
    return PACKAGE.predecessor_base_bytes(root, subject)


def proposed_bytes(root: pathlib.Path, subject: Subject) -> bytes:
    return git_apply_single(root / patch_path(subject), subject.path, base_bytes(root, subject), reverse=False)


def structure_findings(root: pathlib.Path, subject: Subject, base: bytes, proposed: bytes) -> list[str]:
    """Domain predicate: only governingBehaviorContract.version & signedBy move to the tree-framing pin."""
    label = subject.key
    try:
        new, old = json.loads(proposed), json.loads(base)
    except ValueError as err:
        return [f"{label}: proposed or base bytes are not valid JSON: {err}"]
    findings: list[str] = []
    if _count_contracts(new) != 1:
        findings.append(f"{label}: proposed bytes carry {_count_contracts(new)} governingBehaviorContract objects, not one")
    try:
        _, contract = _contract(new, subject)
        _, old_contract = _contract(old, subject)
    except ValueError as err:
        return findings + [f"{label}: {err}"]
    if tuple(contract) != CONTRACT_KEYS:
        findings.append(f"{label}: governingBehaviorContract keys are {list(contract)}, not {list(CONTRACT_KEYS)}")
    if contract.get("id") != CONTRACT_ID:
        findings.append(f"{label}: governingBehaviorContract.id is {contract.get('id')!r}, not {CONTRACT_ID!r}")
    try:
        signed = "sha256:" + signed_spec_digest(root)
    except ValueError as err:
        findings.append(f"{label}: {err}")
    else:
        if contract.get("version") != signed:
            findings.append(f"{label}: governingBehaviorContract.version is {contract.get('version')!r}, not the signed spec.md row {signed}")
    if contract.get("signedBy") != SIGNED_BY:
        findings.append(f"{label}: signedBy does not name {SIGNING_TAG} and its record")
    record = root / SIGNING_RECORD
    if not record.is_file() or f"Tag: {SIGNING_TAG}" not in record.read_text(encoding="utf-8").splitlines():
        findings.append(f"{label}: {SIGNING_RECORD.as_posix()} is missing or does not name the tag {SIGNING_TAG}")
    if contract == old_contract:
        findings.append(f"{label}: the proposed patch changes nothing in governingBehaviorContract")
    restored = json.loads(proposed)
    _, rc = _contract(restored, subject)
    rc.clear()
    rc.update(old_contract)
    if restored != old:
        findings.append(f"{label}: the patch changes more than governingBehaviorContract")
    changed = [line for line in proposed.decode("utf-8").splitlines() if line not in base.decode("utf-8").splitlines()]
    if len(changed) != 2 or not all(line.strip().startswith(('"version": "sha256:', '"signedBy": ')) for line in changed):
        findings.append(f"{label}: the patch does not change exactly the two version and signedBy lines")
    return findings


def verify_hook(pkg: PatchPackage, root: pathlib.Path, built: PackageBuildResult) -> list[str]:
    findings: list[str] = []
    for subj in pkg.descriptor.subjects:
        base, body = built.base[subj.path], built.proposed[subj.path]
        findings.extend(structure_findings(root, subj, base, body))
        if performed(root, subj):
            if read(root, subj.path) != body:
                findings.append(f"{subj.key}: the act is performed but the subject is not the proposed bytes")
        else:
            current = "sha256:" + sha256(read(root, PWB_SPEC))
            _, contract = _contract(json.loads(body), subj)
            if contract.get("version") != current:
                findings.append(f"{subj.key}: the proposed pin {contract.get('version')} is not the current {PWB_SPEC.as_posix()} ({current}); the package is stale and must be redrafted before its act")
    return findings


def summary_hook(pkg: PatchPackage, root: pathlib.Path, _built: PackageBuildResult) -> str:
    states = ", ".join(
        f"{s.key}: {'performed, subject = proposed bytes' if performed(root, s) else 'patch applies to the act-in-force bytes'}"
        for s in pkg.descriptor.subjects
    )
    return f"PWB behaviour-contract re-pin (tree framing) manifest matches its {len(SUBJECTS)} proposed subjects (pin = the {SIGNING_TAG} spec.md row); {states}"


def render(proposed: dict[str, bytes]) -> str:
    out = PACKAGE.render_manifest({s.path: proposed[s.key] for s in SUBJECTS})
    assert out is not None
    return out


def check(root: pathlib.Path = ROOT) -> list[str]:
    return PACKAGE.verify(root)[0]


def apply(at_adoption: bool, keys: tuple[str, ...], root: pathlib.Path = ROOT) -> int:
    return PACKAGE.apply(root, at_adoption=at_adoption, keys=keys)


def _scratch(dest: pathlib.Path, source: pathlib.Path = ROOT) -> None:
    paths = {OUT, PWB_SPEC, SIGNING_MANIFEST, SIGNING_RECORD}
    for s in SUBJECTS:
        assert s.predecessor_record is not None
        paths |= {s.path, s.predecessor_record, patch_path(s)}
    for rel in sorted(paths, key=lambda p: p.as_posix()):
        (dest / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / rel, dest / rel)
    (dest / PWB_SPEC).write_bytes(spec_at_pin(source))
    for s in SUBJECTS:
        (dest / s.path).write_bytes(subject_at_predecessor(source, s))


def selftest() -> int:
    registry, policy = SUBJECTS
    results: list[tuple[str, bool]] = []
    with tempfile.TemporaryDirectory() as tmp:
        clean = pathlib.Path(tmp) / "clean"
        _scratch(clean)
        results.append(("unmutated scratch verifies", check(clean) == []))
        spec_d = signed_spec_digest(clean)
        reg_p, pol_p = patch_path(registry), patch_path(policy)
        mutants = (
            ("corrupt patch context", reg_p, ' "id": "polaris-project-wide-butlers-model"', ' "id": "polaris-project-wide-butlers-modelx"', "does not apply"),
            ("unsigned spec pin", reg_p, f'+        "version": "sha256:{spec_d}"', '+        "version": "sha256:' + "ab" * 32 + '"', "not the signed spec.md row"),
            ("wrong signedBy tag", pol_p, f'+    "signedBy": "version-tagged sign-off {SIGNING_TAG}', '+    "signedBy": "version-tagged sign-off pwb-tree-framing-amendment-v0.9', "signedBy does not name"),
            ("stale current spec", PWB_SPEC, "### Requirement: PWB-REQ-001", "### Requirement:  PWB-REQ-001", "is not the current"),
            ("corrupt manifest digest", OUT, "f944", "0000", "exact regeneration"),
            ("subject drift", registry.path, '"schemaVersion": 1', '"schemaVersion": 2', "not the argument"),
        )
        for idx, (name, rel, old, new, expect) in enumerate(mutants):
            tree = pathlib.Path(tmp) / f"m{idx}"
            shutil.copytree(clean, tree)
            text = (tree / rel).read_text(encoding="utf-8")
            assert old in text
            (tree / rel).write_text(text.replace(old, new, 1), encoding="utf-8")
            results.append((f"fails: {name}", any(expect in f for f in check(tree))))
        tree = pathlib.Path(tmp) / "performed"
        shutil.copytree(clean, tree)
        with contextlib.redirect_stdout(io.StringIO()):
            rc_ref, rc_ok = apply(False, ("registry",), clean), apply(True, ("registry", "policy"), tree)
        for s in SUBJECTS:
            assert s.record is not None
            (tree / s.record).write_text("# synthetic\n", encoding="utf-8")
        results.append(("--apply without --at-adoption refuses", rc_ref == 2))
        results.append(("post-act applied subjects verify", rc_ok == 0 and check(tree) == []))
    failing = sum(0 if ok else 1 for _n, ok in results)
    for name, ok in results:
        print(f"{'PASS' if ok else 'FAIL'} {name}")
    print(f"{len(results)} fixtures, {failing} failing")
    return 0 if failing == 0 else 1


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--selftest", action="store_true")
    mode.add_argument("--apply", choices=("registry", "policy", "both"))
    mode.add_argument("--diff", action="store_true")
    mode.add_argument("--manifest-digest", action="store_true")
    mode.add_argument("--write", action="store_true")
    parser.add_argument("--at-adoption", action="store_true")
    args = parser.parse_args(argv)
    if args.selftest:
        return selftest()
    if args.diff:
        sys.stdout.write(PACKAGE.diff(ROOT))
        return 0
    if args.manifest_digest:
        print(PACKAGE.manifest_digest(ROOT))
        return 0
    if args.apply:
        return apply(args.at_adoption, ("registry", "policy") if args.apply == "both" else (args.apply,))
    if args.check:
        findings, built = PACKAGE.verify(ROOT)
        if findings:
            print("PWB behaviour-contract re-pin (tree framing) package does not verify:")
            for f in findings:
                print(f"  {f}")
            return 1
        assert built is not None
        print(summary_hook(PACKAGE, ROOT, built))
        return 0
    if not args.write:
        print("refusing: regenerating the manifest changes both act arguments; pass --write")
        return 2
    return PACKAGE.write(ROOT)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
