#!/usr/bin/env python3
"""Thin PatchPackage entry point & domain predicate hook for PWB behaviour-contract re-pin (tree framing).

Descriptor: ``scripts/syzygy_gov/descriptors/pwb-behavior-contract-repin-tree-framing.json``.
Generic patch, manifest, apply, and CLI machinery lives in ``syzygy_gov.package.PatchPackage``.
"""

from __future__ import annotations

import argparse
import contextlib
import difflib
import io
import json
import pathlib
import re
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


def _inputs() -> list[pathlib.Path]:
    paths = {OUT, PWB_SPEC, SIGNING_MANIFEST, SIGNING_RECORD}
    for s in SUBJECTS:
        assert s.predecessor_record is not None
        paths |= {s.path, s.predecessor_record, patch_path(s)}
    return sorted(paths, key=lambda p: p.as_posix())


def _chain_inputs(root: pathlib.Path) -> list[pathlib.Path]:
    paths = {first_repin.MACHINE_CEILING_MANIFEST}
    for chain in first_repin.LATER_SUBJECT_ACTS.values():
        for record, patch in chain:
            if (root / record).is_file():
                paths |= {record, first_repin._later_patch(root, record, patch)}
    for record, patch in LATER_SPEC_SIGNOFFS:
        if (root / record).is_file():
            paths |= {record, patch}
    return sorted(paths, key=lambda p: p.as_posix())


def _scratch(dest: pathlib.Path, source: pathlib.Path = ROOT) -> None:
    for rel in _inputs():
        (dest / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / rel, dest / rel)
    (dest / PWB_SPEC).write_bytes(spec_at_pin(source))
    for s in SUBJECTS:
        (dest / s.path).write_bytes(subject_at_predecessor(source, s))


def _edit(rel: pathlib.Path, old: str, new: str):
    def mutate(root: pathlib.Path) -> None:
        text = (root / rel).read_text(encoding="utf-8")
        if old not in text:
            raise AssertionError(f"mutation target absent in {rel.as_posix()}: {old[:60]!r}")
        (root / rel).write_text(text.replace(old, new, 1), encoding="utf-8")
    return mutate


def selftest() -> int:
    """Domain-predicate and replay-chain selftest (generic patch/manifest predicates live in PatchPackage.engine_selftest)."""
    registry, policy = SUBJECTS
    results: list[tuple[str, bool]] = []
    with tempfile.TemporaryDirectory() as tmp:
        clean = pathlib.Path(tmp) / "clean"
        _scratch(clean)
        baseline = check(clean)
        results.append(("the unmutated scratch copy verifies", baseline == []))
        spec_digest = signed_spec_digest(clean)
        _h, old_contract = _contract(json.loads((clean / policy.path).read_bytes()), policy)
        old_pin = old_contract["version"]
        reg_patch, pol_patch = patch_path(registry), patch_path(policy)
        reg_hunk = next(line for line in (clean / reg_patch).read_text(encoding="utf-8").splitlines() if line.startswith("@@ "))

        def manifest_flip(root: pathlib.Path) -> None:
            text = (root / OUT).read_text(encoding="utf-8")
            sha = ROW.findall(text)[0][0]
            (root / OUT).write_text(text.replace(sha, ("0" if sha[0] != "0" else "1") + sha[1:], 1), encoding="utf-8")

        def add_record(subject: Subject):
            def mutate(root: pathlib.Path) -> None:
                assert subject.record is not None
                (root / subject.record).write_text("# synthetic superseding record\n", encoding="utf-8")
            return mutate

        def extra_key(root: pathlib.Path) -> None:
            _edit(reg_patch, f'+        "signedBy": "{SIGNED_BY}"', f'+        "signedBy": "{SIGNED_BY}",\n+        "note": "x"')(root)
            m = re.match(r"@@ -(\d+),(\d+) \+\d+,(\d+) @@", reg_hunk)
            assert m is not None
            start, length = m.group(1, 2)
            _edit(reg_patch, reg_hunk, f"@@ -{start},{length} +{start},{int(length) + 1} @@")(root)

        def version_only(root: pathlib.Path) -> None:
            path = root / reg_patch
            lines = path.read_text(encoding="utf-8").split("\n")
            minus_s = next(i for i, l in enumerate(lines) if l.startswith('-        "signedBy"'))
            plus_v = next(i for i, l in enumerate(lines) if l.startswith('+        "version"'))
            plus_s = next(i for i, l in enumerate(lines) if l.startswith('+        "signedBy"'))
            assert (plus_v, plus_s) == (minus_s + 1, minus_s + 2)
            lines[minus_s:plus_s + 1] = [lines[plus_v], " " + lines[minus_s][1:]]
            path.write_text("\n".join(lines), encoding="utf-8")

        assert policy.predecessor_record is not None
        mutants = (
            ("registry subject drift", _edit(registry.path, '"schemaVersion": 1', '"schemaVersion": 2'), "not the argument"),
            ("policy subject drift", _edit(policy.path, '"policyVersion"', '"policyVersion" '), "not the argument"),
            ("predecessor record names another digest",
             lambda root: _edit(policy.predecessor_record, f"`{predecessor_digest(root, policy)}`", "`" + "0" * 64 + "`")(root),
             "not the argument"),
            ("corrupted patch context", _edit(reg_patch, ' "id": "polaris-project-wide-butlers-model"', ' "id": "polaris-project-wide-butlers-modelx"'), "does not apply"),
            ("patch pins the superseded digest", _edit(pol_patch, f'+    "version": "sha256:{spec_digest}"', f'+    "version": "{old_pin}"'), "not the signed spec.md row"),
            ("patch pins an unsigned digest", _edit(reg_patch, f'+        "version": "sha256:{spec_digest}"', '+        "version": "sha256:' + "ab" * 32 + '"'), "not the signed spec.md row"),
            ("signedBy names another tag", _edit(pol_patch, f'+    "signedBy": "version-tagged sign-off {SIGNING_TAG}', '+    "signedBy": "version-tagged sign-off pwb-tree-framing-amendment-v0.9'), "signedBy does not name"),
            ("contract id changed", _edit(reg_patch, '\n         "id": "polaris-project-wide-butlers-model",', '\n-        "id": "polaris-project-wide-butlers-model",\n+        "id": "polaris-project-wide-butlers-other",'), "governingBehaviorContract.id is"),
            ("an extra contract key", extra_key, "keys are"),
            ("a second field changed outside the contract", _edit(pol_patch, '\n   "accessBoundary": {\n', '\n-  "accessBoundary": {\n+  "accessBoundaries": {\n'), "more than governingBehaviorContract"),
            ("a whitespace-only line change", _edit(pol_patch, '\n     "id": "polaris-project-wide-butlers-model",', '\n-    "id": "polaris-project-wide-butlers-model",\n+    "id":  "polaris-project-wide-butlers-model",'), "exactly the two"),
            ("a patch that moves only the version line", version_only, "exactly the two"),
            ("signing record missing", lambda root: (root / SIGNING_RECORD).unlink(), "is missing or does not name"),
            ("signing record names another tag", _edit(SIGNING_RECORD, f"Tag: {SIGNING_TAG}", "Tag: pwb-tree-framing-amendment-v0.9"), "is missing or does not name"),
            ("signing manifest drops the spec row", _edit(SIGNING_MANIFEST, PWB_SPEC.as_posix(), PWB_SPEC.as_posix() + ".x"), "exactly one row"),
            ("current spec.md moved past the pin (stale package)", _edit(PWB_SPEC, "### Requirement: PWB-REQ-001", "### Requirement:  PWB-REQ-001"), "is not the current"),
            ("registry act recorded but subject unapplied", add_record(registry), "reverse-apply"),
            ("policy act recorded but subject unapplied", add_record(policy), "reverse-apply"),
        )
        for name, mutate, expect in mutants:
            tree = pathlib.Path(tmp) / re.sub(r"\W+", "-", name)
            shutil.copytree(clean, tree)
            mutate(tree)
            got = check(tree)
            results.append((f"fails: {name}", any(expect in f for f in got)))

        base = (clean / registry.path).read_bytes()
        results.append(("fails: a patch that changes nothing", any("changes nothing" in f for f in structure_findings(clean, registry, base, base))))
        results.append(("fails: proposed bytes that are not JSON", any("not valid JSON" in f for f in structure_findings(clean, policy, (clean / policy.path).read_bytes(), b"{"))))
        doubled = json.loads((clean / policy.path).read_bytes())
        doubled["accessBoundary"]["governingBehaviorContract"] = {}
        results.append(("fails: a second governingBehaviorContract object", any("objects, not one" in f for f in structure_findings(clean, policy, (clean / policy.path).read_bytes(), json.dumps(doubled).encode()))))

        tree = pathlib.Path(tmp) / "apply-refuses"
        shutil.copytree(clean, tree)
        manifest_flip(tree)
        before_pol = (tree / policy.path).read_bytes()
        with contextlib.redirect_stdout(io.StringIO()):
            code = apply(True, ("policy",), tree)
        results.append(("--apply refuses a package that does not verify", code == 1 and (tree / policy.path).read_bytes() == before_pol))

        tree = pathlib.Path(tmp) / "performed"
        shutil.copytree(clean, tree)
        with contextlib.redirect_stdout(io.StringIO()):
            code = apply(True, ("registry", "policy"), tree)
        for subject in SUBJECTS:
            add_record(subject)(tree)
        results.append(("post-act: applied subjects with both records verify", code == 0 and check(tree) == []))
        _edit(PWB_SPEC, "### Requirement: PWB-REQ-001", "### Requirement:  PWB-REQ-001")(tree)
        results.append(("post-act: a later spec.md change leaves the performed package verifying (R6 reports the new pin gap)", check(tree) == []))
        _edit(registry.path, '"schemaVersion": 1', '"schemaVersion": 2')(tree)
        results.append(("post-act: drift in an applied subject fails", any("registry: the tree with the patch reversed" in f for f in check(tree))))
        with contextlib.redirect_stdout(io.StringIO()):
            refused = apply(False, ("registry",), clean)
        results.append(("--apply without --at-adoption refuses", refused == 2))

        # Synthetic spec_at_pin replay
        later = pathlib.Path(tmp) / "later"
        shutil.copytree(clean, later)
        later_record = DECISIONS / "SYNTHETIC-LATER-SIGNOFF.md"
        later_patch = CANDIDATE / "synthetic-later" / "spec.md.patch"
        lines = (later / PWB_SPEC).read_text(encoding="utf-8").splitlines(keepends=True)
        at = next(i for i, l in enumerate(lines) if l.startswith("### Requirement: PWB-REQ-001 "))
        old_line, new_line = lines[at], lines[at].rstrip("\n") + " (moved)\n"
        lines[at] = new_line
        (later / PWB_SPEC).write_text("".join(lines), encoding="utf-8")
        (later / later_record).write_text("# synthetic later sign-off\n", encoding="utf-8")
        (later / later_patch).parent.mkdir(parents=True)
        (later / later_patch).write_text(
            f"--- a/{PWB_SPEC.as_posix()}\n+++ b/{PWB_SPEC.as_posix()}\n"
            f"@@ -{at},3 +{at},3 @@\n {lines[at - 1]}-{old_line}+{new_line} {lines[at + 1]}",
            encoding="utf-8",
        )
        synthetic = ((later_record, later_patch),)

        def replay_refused(mutate) -> bool:
            t = pathlib.Path(tmp) / f"later-{len(results)}"
            shutil.copytree(later, t)
            mutate(t)
            try:
                spec_at_pin(t, synthetic)
            except ValueError:
                return True
            return False

        results.append(("replay: with no later sign-off the pinned spec.md is the tree", spec_at_pin(clean) == read(clean, PWB_SPEC)))
        results.append(("replay: a later signed patch reverses spec.md to the pinned row", sha256(spec_at_pin(later, synthetic)) == spec_digest))
        results.append(("replay fails: spec.md moved by no later sign-off", replay_refused(_edit(PWB_SPEC, "### Requirement: PWB-REQ-002", "### Requirement:  PWB-REQ-002"))))
        results.append(("replay fails: a later sign-off record missing", replay_refused(lambda root: (root / later_record).unlink())))
        results.append(("replay fails: a later patch's added line corrupted", replay_refused(_edit(later_patch, "(moved)\n", "(moved) x\n"))))

        # Real-tree later-act and later-sign-off chains (read-only)
        expected_digest = {
            "registry": "ad9cd6769bffbb1a3ef94625c73226dec133fb7c9f1e0bc40186b09b15e165fa",
            "policy": "66cd41ee626efb11d666d19c0cd42c6d001ec4482837b71475c42f661f1d936c",
        }
        expected_spec_row = "d0ac6ba20501798e715aae42e16fbc7555fc8d4d60f9f16e01f376fb75349c4a"
        # Policy later-act chain includes performed screening-scope acts V1 through V8.
        expected_chain = {
            "registry": ("PWB-OBSERVER-REGISTRY-MACHINE-CEILING-ACT.md",),
            "policy": tuple(f"PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE{v}-ACT.md" for v in ("", "-V2", "-V3", "-V4", "-V5", "-V6", "-V7", "-V8")),
        }
        expected_spec_chain = (
            "PWB-ANCHOR-RESOLUTION-AMENDMENT-SIGNOFF-v1.0.md",
            "PWB-CLASS-GRANULAR-EXTRACTION-AMENDMENT-SIGNOFF-v1.0.md",
            "PWB-ACCESSIBLE-NAME-AMENDMENT-SIGNOFF-v1.0.md",
            "PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md",
        )
        table_before = first_repin.LATER_SUBJECT_ACTS
        results.append(("chain: the predecessor records carry the literal digests", {s.key: predecessor_digest(ROOT, s) for s in SUBJECTS} == expected_digest))
        results.append(("chain: the signing manifest's spec.md row is the literal digest", signed_spec_digest(ROOT) == expected_spec_row))

        def replays_to_predecessor(subject: Subject, chain=None) -> bool:
            kept = first_repin.LATER_SUBJECT_ACTS
            if chain is not None:
                first_repin.LATER_SUBJECT_ACTS = {**kept, subject.key: chain}
            try:
                return sha256(subject_at_predecessor(ROOT, subject)) == expected_digest[subject.key]
            except ValueError:
                return False
            finally:
                first_repin.LATER_SUBJECT_ACTS = kept

        for subject in SUBJECTS:
            chain = first_repin.LATER_SUBJECT_ACTS.get(subject.key, ())
            want = expected_chain[subject.key]
            results.append((f"chain: {subject.key} is the {len(want)} later act(s) in act order", tuple(record.name for record, _p in chain) == want))
            results.append((f"chain: {subject.key} replays through its later act(s) to its predecessor's argument", replays_to_predecessor(subject)))
            for idx, (record, _patch) in enumerate(chain):
                results.append((f"chain fails: {subject.key} without {record.name}", not replays_to_predecessor(subject, chain[:idx] + chain[idx + 1:])))
        results.append((
            "chain: every dropped-link replay restores the act table",
            first_repin.LATER_SUBJECT_ACTS is table_before
            and {k: tuple(r.name for r, _p in v) for k, v in first_repin.LATER_SUBJECT_ACTS.items()} == expected_chain,
        ))

        def spec_replays(chain) -> bool:
            try:
                return sha256(spec_at_pin(ROOT, chain)) == expected_spec_row
            except ValueError:
                return False

        results.append((f"chain: spec.md is the {len(expected_spec_chain)} later sign-offs in act order", tuple(record.name for record, _p in LATER_SPEC_SIGNOFFS) == expected_spec_chain))
        results.append(("chain: spec.md replays through its later sign-offs to the pinned row", spec_replays(LATER_SPEC_SIGNOFFS)))
        for idx, (record, _patch) in enumerate(LATER_SPEC_SIGNOFFS):
            results.append((f"chain fails: spec.md without {record.name}", not spec_replays(LATER_SPEC_SIGNOFFS[:idx] + LATER_SPEC_SIGNOFFS[idx + 1:])))

        # Post-act scratch replay
        source = pathlib.Path(tmp) / "performed-source"
        for rel in {*_inputs(), *_chain_inputs(ROOT)}:
            (source / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / rel, source / rel)
        stand_in = {"registry": ('"schemaVersion": 1', '"schemaVersion": 2'), "policy": ('"policyVersion"', '"policyVersion" ')}
        for subject in SUBJECTS:
            live = read(ROOT, subject.path).decode("utf-8")
            old, new = stand_in[subject.key]
            assert old in live
            moved = live.replace(old, new, 1)
            name = subject.path.as_posix()
            (source / patch_path(subject)).write_text("".join(difflib.unified_diff(live.splitlines(keepends=True), moved.splitlines(keepends=True), f"a/{name}", f"b/{name}")), encoding="utf-8")
            (source / subject.path).write_text(moved, encoding="utf-8")
            add_record(subject)(source)
        try:
            performed_scratch = pathlib.Path(tmp) / "performed-scratch"
            _scratch(performed_scratch, source)
            got_post = {s.key: sha256(read(performed_scratch, s.path)) for s in SUBJECTS}
        except ValueError as error:
            got_post = {"error": str(error)}
        results.append(("post-act scratch: own patch reversed before the later acts lands on each predecessor's argument", got_post == expected_digest))
        _edit(patch_path(registry), '"schemaVersion": 2', '"schemaVersion": 3')(source)
        try:
            _scratch(pathlib.Path(tmp) / "performed-scratch-corrupt", source)
            refused_post = False
        except ValueError:
            refused_post = True
        results.append(("post-act scratch fails: this package's patch does not reverse over the performed subject", refused_post))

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
