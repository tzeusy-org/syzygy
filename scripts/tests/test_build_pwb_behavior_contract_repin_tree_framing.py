"""Unittest suite for ``scripts/build_pwb_behavior_contract_repin_tree_framing.py``."""

from __future__ import annotations

import contextlib
import difflib
import io
import json
from pathlib import Path
import re
import shutil
import sys
import tempfile
import unittest

_TESTS_DIR = str(Path(__file__).resolve().parent)
if _TESTS_DIR not in sys.path:
    sys.path.insert(0, _TESTS_DIR)

from support import (  # noqa: E402
    ensure_scripts_on_path,
    make_fixture_suite,
    repin_tree_framing_chain_inputs,
    repin_tree_framing_inputs,
    repin_tree_framing_scratch,
)

ensure_scripts_on_path()

import build_pwb_behavior_contract_repin as first_repin  # noqa: E402
import build_pwb_behavior_contract_repin_tree_framing as tf  # noqa: E402


def _edit(rel: Path, old: str, new: str):
    def mutate(root: Path) -> None:
        text = (root / rel).read_text(encoding="utf-8")
        if old not in text:
            raise AssertionError(f"mutation target absent in {rel.as_posix()}: {old[:60]!r}")
        (root / rel).write_text(text.replace(old, new, 1), encoding="utf-8")

    return mutate


def _collect_fixtures() -> list[tuple[str, bool]]:
    """Run all 56 domain-predicate and replay-chain fixtures for tree-framing re-pin."""
    registry, policy = tf.SUBJECTS
    results: list[tuple[str, bool]] = []
    with tempfile.TemporaryDirectory(prefix="repin-tree-framing-test-") as tmp:
        clean = Path(tmp) / "clean"
        repin_tree_framing_scratch(clean)
        baseline = tf.check(clean)
        results.append(("the unmutated scratch copy verifies", baseline == []))
        spec_digest = tf.signed_spec_digest(clean)
        _h, old_contract = tf._contract(json.loads((clean / policy.path).read_bytes()), policy)
        old_pin = old_contract["version"]
        reg_patch, pol_patch = tf.patch_path(registry), tf.patch_path(policy)
        reg_hunk = next(
            line for line in (clean / reg_patch).read_text(encoding="utf-8").splitlines()
            if line.startswith("@@ ")
        )

        def manifest_flip(root: Path) -> None:
            text = (root / tf.OUT).read_text(encoding="utf-8")
            sha = tf.ROW.findall(text)[0][0]
            (root / tf.OUT).write_text(
                text.replace(sha, ("0" if sha[0] != "0" else "1") + sha[1:], 1),
                encoding="utf-8",
            )

        def add_record(subject: tf.Subject):
            def mutate(root: Path) -> None:
                assert subject.record is not None
                (root / subject.record).write_text("# synthetic superseding record\n", encoding="utf-8")

            return mutate

        def extra_key(root: Path) -> None:
            _edit(
                reg_patch,
                f'+        "signedBy": "{tf.SIGNED_BY}"',
                f'+        "signedBy": "{tf.SIGNED_BY}",\n+        "note": "x"',
            )(root)
            m = re.match(r"@@ -(\d+),(\d+) \+\d+,(\d+) @@", reg_hunk)
            assert m is not None
            start, length = m.group(1, 2)
            _edit(reg_patch, reg_hunk, f"@@ -{start},{length} +{start},{int(length) + 1} @@")(root)

        def version_only(root: Path) -> None:
            path = root / reg_patch
            lines = path.read_text(encoding="utf-8").split("\n")
            minus_s = next(i for i, l in enumerate(lines) if l.startswith('-        "signedBy"'))
            plus_v = next(i for i, l in enumerate(lines) if l.startswith('+        "version"'))
            plus_s = next(i for i, l in enumerate(lines) if l.startswith('+        "signedBy"'))
            assert (plus_v, plus_s) == (minus_s + 1, minus_s + 2)
            lines[minus_s : plus_s + 1] = [lines[plus_v], " " + lines[minus_s][1:]]
            path.write_text("\n".join(lines), encoding="utf-8")

        assert policy.predecessor_record is not None
        mutants = (
            ("registry subject drift", _edit(registry.path, '"schemaVersion": 1', '"schemaVersion": 2'), "not the argument"),
            ("policy subject drift", _edit(policy.path, '"policyVersion"', '"policyVersion" '), "not the argument"),
            (
                "predecessor record names another digest",
                lambda root: _edit(
                    policy.predecessor_record,
                    f"`{tf.predecessor_digest(root, policy)}`",
                    "`" + "0" * 64 + "`",
                )(root),
                "not the argument",
            ),
            (
                "corrupted patch context",
                _edit(reg_patch, ' "id": "polaris-project-wide-butlers-model"', ' "id": "polaris-project-wide-butlers-modelx"'),
                "does not apply",
            ),
            (
                "patch pins the superseded digest",
                _edit(pol_patch, f'+    "version": "sha256:{spec_digest}"', f'+    "version": "{old_pin}"'),
                "not the signed spec.md row",
            ),
            (
                "patch pins an unsigned digest",
                _edit(reg_patch, f'+        "version": "sha256:{spec_digest}"', '+        "version": "sha256:' + "ab" * 32 + '"'),
                "not the signed spec.md row",
            ),
            (
                "signedBy names another tag",
                _edit(
                    pol_patch,
                    f'+    "signedBy": "version-tagged sign-off {tf.SIGNING_TAG}',
                    '+    "signedBy": "version-tagged sign-off pwb-tree-framing-amendment-v0.9',
                ),
                "signedBy does not name",
            ),
            (
                "contract id changed",
                _edit(
                    reg_patch,
                    '\n         "id": "polaris-project-wide-butlers-model",',
                    '\n-        "id": "polaris-project-wide-butlers-model",\n+        "id": "polaris-project-wide-butlers-other",',
                ),
                "governingBehaviorContract.id is",
            ),
            ("an extra contract key", extra_key, "keys are"),
            (
                "a second field changed outside the contract",
                _edit(pol_patch, '\n   "accessBoundary": {\n', '\n-  "accessBoundary": {\n+  "accessBoundaries": {\n'),
                "more than governingBehaviorContract",
            ),
            (
                "a whitespace-only line change",
                _edit(
                    pol_patch,
                    '\n     "id": "polaris-project-wide-butlers-model",',
                    '\n-    "id": "polaris-project-wide-butlers-model",\n+    "id":  "polaris-project-wide-butlers-model",',
                ),
                "exactly the two",
            ),
            ("a patch that moves only the version line", version_only, "exactly the two"),
            ("signing record missing", lambda root: (root / tf.SIGNING_RECORD).unlink(), "is missing or does not name"),
            (
                "signing record names another tag",
                _edit(tf.SIGNING_RECORD, f"Tag: {tf.SIGNING_TAG}", "Tag: pwb-tree-framing-amendment-v0.9"),
                "is missing or does not name",
            ),
            (
                "signing manifest drops the spec row",
                _edit(tf.SIGNING_MANIFEST, tf.PWB_SPEC.as_posix(), tf.PWB_SPEC.as_posix() + ".x"),
                "exactly one row",
            ),
            (
                "current spec.md moved past the pin (stale package)",
                _edit(tf.PWB_SPEC, "### Requirement: PWB-REQ-001", "### Requirement:  PWB-REQ-001"),
                "is not the current",
            ),
            ("registry act recorded but subject unapplied", add_record(registry), "reverse-apply"),
            ("policy act recorded but subject unapplied", add_record(policy), "reverse-apply"),
        )
        for name, mutate, expect in mutants:
            tree = Path(tmp) / re.sub(r"\W+", "-", name)
            shutil.copytree(clean, tree)
            mutate(tree)
            got = tf.check(tree)
            results.append((f"fails: {name}", any(expect in f for f in got)))

        base = (clean / registry.path).read_bytes()
        results.append((
            "fails: a patch that changes nothing",
            any("changes nothing" in f for f in tf.structure_findings(clean, registry, base, base)),
        ))
        results.append((
            "fails: proposed bytes that are not JSON",
            any("not valid JSON" in f for f in tf.structure_findings(clean, policy, (clean / policy.path).read_bytes(), b"{")),
        ))
        doubled = json.loads((clean / policy.path).read_bytes())
        doubled["accessBoundary"]["governingBehaviorContract"] = {}
        results.append((
            "fails: a second governingBehaviorContract object",
            any(
                "objects, not one" in f
                for f in tf.structure_findings(clean, policy, (clean / policy.path).read_bytes(), json.dumps(doubled).encode())
            ),
        ))

        tree = Path(tmp) / "apply-refuses"
        shutil.copytree(clean, tree)
        manifest_flip(tree)
        before_pol = (tree / policy.path).read_bytes()
        with contextlib.redirect_stdout(io.StringIO()):
            code = tf.apply(True, ("policy",), tree)
        results.append((
            "--apply refuses a package that does not verify",
            code == 1 and (tree / policy.path).read_bytes() == before_pol,
        ))

        tree = Path(tmp) / "performed"
        shutil.copytree(clean, tree)
        with contextlib.redirect_stdout(io.StringIO()):
            code = tf.apply(True, ("registry", "policy"), tree)
        for subject in tf.SUBJECTS:
            add_record(subject)(tree)
        results.append((
            "post-act: applied subjects with both records verify",
            code == 0 and tf.check(tree) == [],
        ))
        _edit(tf.PWB_SPEC, "### Requirement: PWB-REQ-001", "### Requirement:  PWB-REQ-001")(tree)
        results.append((
            "post-act: a later spec.md change leaves the performed package verifying (R6 reports the new pin gap)",
            tf.check(tree) == [],
        ))
        _edit(registry.path, '"schemaVersion": 1', '"schemaVersion": 2')(tree)
        results.append((
            "post-act: drift in an applied subject fails",
            any("registry: the tree with the patch reversed" in f for f in tf.check(tree)),
        ))
        with contextlib.redirect_stdout(io.StringIO()):
            refused = tf.apply(False, ("registry",), clean)
        results.append(("--apply without --at-adoption refuses", refused == 2))

        later = Path(tmp) / "later"
        shutil.copytree(clean, later)
        later_record = tf.DECISIONS / "SYNTHETIC-LATER-SIGNOFF.md"
        later_patch = tf.CANDIDATE / "synthetic-later" / "spec.md.patch"
        lines = (later / tf.PWB_SPEC).read_text(encoding="utf-8").splitlines(keepends=True)
        at = next(i for i, l in enumerate(lines) if l.startswith("### Requirement: PWB-REQ-001 "))
        old_line, new_line = lines[at], lines[at].rstrip("\n") + " (moved)\n"
        lines[at] = new_line
        (later / tf.PWB_SPEC).write_text("".join(lines), encoding="utf-8")
        (later / later_record).write_text("# synthetic later sign-off\n", encoding="utf-8")
        (later / later_patch).parent.mkdir(parents=True)
        (later / later_patch).write_text(
            f"--- a/{tf.PWB_SPEC.as_posix()}\n+++ b/{tf.PWB_SPEC.as_posix()}\n"
            f"@@ -{at},3 +{at},3 @@\n {lines[at - 1]}-{old_line}+{new_line} {lines[at + 1]}",
            encoding="utf-8",
        )
        synthetic = ((later_record, later_patch),)

        def replay_refused(mutate) -> bool:
            t = Path(tmp) / f"later-{len(results)}"
            shutil.copytree(later, t)
            mutate(t)
            try:
                tf.spec_at_pin(t, synthetic)
            except ValueError:
                return True
            return False

        results.append((
            "replay: with no later sign-off the pinned spec.md is the tree",
            tf.spec_at_pin(clean) == tf.read(clean, tf.PWB_SPEC),
        ))
        results.append((
            "replay: a later signed patch reverses spec.md to the pinned row",
            tf.sha256(tf.spec_at_pin(later, synthetic)) == spec_digest,
        ))
        results.append((
            "replay fails: spec.md moved by no later sign-off",
            replay_refused(_edit(tf.PWB_SPEC, "### Requirement: PWB-REQ-002", "### Requirement:  PWB-REQ-002")),
        ))
        results.append((
            "replay fails: a later sign-off record missing",
            replay_refused(lambda root: (root / later_record).unlink()),
        ))
        results.append((
            "replay fails: a later patch's added line corrupted",
            replay_refused(_edit(later_patch, "(moved)\n", "(moved) x\n")),
        ))

        expected_digest = {
            "registry": "ad9cd6769bffbb1a3ef94625c73226dec133fb7c9f1e0bc40186b09b15e165fa",
            "policy": "66cd41ee626efb11d666d19c0cd42c6d001ec4482837b71475c42f661f1d936c",
        }
        expected_spec_row = "d0ac6ba20501798e715aae42e16fbc7555fc8d4d60f9f16e01f376fb75349c4a"
        expected_chain = {
            "registry": ("PWB-OBSERVER-REGISTRY-MACHINE-CEILING-ACT.md",),
            "policy": tuple(
                f"PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE{v}-ACT.md"
                for v in ("", "-V2", "-V3", "-V4", "-V5", "-V6", "-V7", "-V8")
            ),
        }
        expected_spec_chain = (
            "PWB-ANCHOR-RESOLUTION-AMENDMENT-SIGNOFF-v1.0.md",
            "PWB-CLASS-GRANULAR-EXTRACTION-AMENDMENT-SIGNOFF-v1.0.md",
            "PWB-ACCESSIBLE-NAME-AMENDMENT-SIGNOFF-v1.0.md",
            "PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md",
        )
        table_before = first_repin.LATER_SUBJECT_ACTS
        results.append((
            "chain: the predecessor records carry the literal digests",
            {s.key: tf.predecessor_digest(tf.ROOT, s) for s in tf.SUBJECTS} == expected_digest,
        ))
        results.append((
            "chain: the signing manifest's spec.md row is the literal digest",
            tf.signed_spec_digest(tf.ROOT) == expected_spec_row,
        ))

        def replays_to_predecessor(subject: tf.Subject, chain=None) -> bool:
            kept = first_repin.LATER_SUBJECT_ACTS
            if chain is not None:
                first_repin.LATER_SUBJECT_ACTS = {**kept, subject.key: chain}
            try:
                return tf.sha256(tf.subject_at_predecessor(tf.ROOT, subject)) == expected_digest[subject.key]
            except ValueError:
                return False
            finally:
                first_repin.LATER_SUBJECT_ACTS = kept

        for subject in tf.SUBJECTS:
            chain = first_repin.LATER_SUBJECT_ACTS.get(subject.key, ())
            want = expected_chain[subject.key]
            results.append((
                f"chain: {subject.key} is the {len(want)} later act(s) in act order",
                tuple(record.name for record, _p in chain) == want,
            ))
            results.append((
                f"chain: {subject.key} replays through its later act(s) to its predecessor's argument",
                replays_to_predecessor(subject),
            ))
            for idx, (record, _patch) in enumerate(chain):
                results.append((
                    f"chain fails: {subject.key} without {record.name}",
                    not replays_to_predecessor(subject, chain[:idx] + chain[idx + 1 :]),
                ))
        results.append((
            "chain: every dropped-link replay restores the act table",
            first_repin.LATER_SUBJECT_ACTS is table_before
            and {k: tuple(r.name for r, _p in v) for k, v in first_repin.LATER_SUBJECT_ACTS.items()} == expected_chain,
        ))

        def spec_replays(chain) -> bool:
            try:
                return tf.sha256(tf.spec_at_pin(tf.ROOT, chain)) == expected_spec_row
            except ValueError:
                return False

        results.append((
            f"chain: spec.md is the {len(expected_spec_chain)} later sign-offs in act order",
            tuple(record.name for record, _p in tf.LATER_SPEC_SIGNOFFS) == expected_spec_chain,
        ))
        results.append((
            "chain: spec.md replays through its later sign-offs to the pinned row",
            spec_replays(tf.LATER_SPEC_SIGNOFFS),
        ))
        for idx, (record, _patch) in enumerate(tf.LATER_SPEC_SIGNOFFS):
            results.append((
                f"chain fails: spec.md without {record.name}",
                not spec_replays(tf.LATER_SPEC_SIGNOFFS[:idx] + tf.LATER_SPEC_SIGNOFFS[idx + 1 :]),
            ))

        source = Path(tmp) / "performed-source"
        for rel in {*repin_tree_framing_inputs(), *repin_tree_framing_chain_inputs(tf.ROOT)}:
            (source / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(tf.ROOT / rel, source / rel)
        stand_in = {
            "registry": ('"schemaVersion": 1', '"schemaVersion": 2'),
            "policy": ('"policyVersion"', '"policyVersion" '),
        }
        for subject in tf.SUBJECTS:
            live = tf.read(tf.ROOT, subject.path).decode("utf-8")
            old, new = stand_in[subject.key]
            assert old in live
            moved = live.replace(old, new, 1)
            name = subject.path.as_posix()
            (source / tf.patch_path(subject)).write_text(
                "".join(
                    difflib.unified_diff(
                        live.splitlines(keepends=True),
                        moved.splitlines(keepends=True),
                        f"a/{name}",
                        f"b/{name}",
                    )
                ),
                encoding="utf-8",
            )
            (source / subject.path).write_text(moved, encoding="utf-8")
            add_record(subject)(source)
        try:
            performed_scratch = Path(tmp) / "performed-scratch"
            repin_tree_framing_scratch(performed_scratch, source)
            got_post = {s.key: tf.sha256(tf.read(performed_scratch, s.path)) for s in tf.SUBJECTS}
        except ValueError as error:
            got_post = {"error": str(error)}
        results.append((
            "post-act scratch: own patch reversed before the later acts lands on each predecessor's argument",
            got_post == expected_digest,
        ))
        _edit(tf.patch_path(registry), '"schemaVersion": 2', '"schemaVersion": 3')(source)
        try:
            repin_tree_framing_scratch(Path(tmp) / "performed-scratch-corrupt", source)
            refused_post = False
        except ValueError:
            refused_post = True
        results.append((
            "post-act scratch fails: this package's patch does not reverse over the performed subject",
            refused_post,
        ))

    return results


def load_tests(
    loader: unittest.TestLoader,
    standard_tests: unittest.TestSuite,
    pattern: str | None,
) -> unittest.TestSuite:
    del loader, pattern
    suite = unittest.TestSuite()
    suite.addTests(standard_tests)
    suite.addTests(
        make_fixture_suite(
            "BuildPwbBehaviorContractRepinTreeFramingTest",
            _collect_fixtures(),
            label="build_pwb_behavior_contract_repin_tree_framing",
            expected_count=56,
            width=2,
            module=__name__,
        )
    )
    return suite


if __name__ == "__main__":
    unittest.main()
