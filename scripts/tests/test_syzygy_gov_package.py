"""Unittest suite for ``scripts/syzygy_gov/package.py`` engine & order fixtures."""

from __future__ import annotations

import contextlib
import dataclasses
import io
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

_TESTS_DIR = str(Path(__file__).resolve().parent)
if _TESTS_DIR not in sys.path:
    sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, make_fixture_suite  # noqa: E402

ensure_scripts_on_path()

from syzygy_gov import package  # noqa: E402
from syzygy_gov.digest import sha256_hex as sha256  # noqa: E402
from syzygy_gov.patch import unified_patch  # noqa: E402


def _collect_engine_fixtures() -> list[tuple[str, bool]]:
    """Run all 25 Rule-6 fixtures over PatchPackage states, operations, and failure predicates."""
    cases: list[tuple[str, bool]] = []
    with tempfile.TemporaryDirectory(prefix="patchpkg-test-") as tmp:
        tree = Path(tmp) / "repo"
        (tree / "scripts").mkdir(parents=True)
        (tree / "scripts/synth_deps.py").write_text(
            "import hashlib\ndef generate(t):\n"
            "    return (f'# Deps\\n> Source: `spec.md` sha256 `{hashlib.sha256(t.encode()).hexdigest()}` \u2014 ok\\n', [])\n",
            encoding="utf-8",
        )
        spec_rel = Path("subjects/spec.md")
        gov_rel = Path("subjects/GOVERNING-DEPENDENCIES.md")
        cand_rel = Path("candidates/demo")
        prop_rel = Path("candidates/demo/proposed")
        man_rel = Path("candidates/demo/DEMO-MANIFEST.txt")
        spec_v1 = b"# Spec\n\nline one\nline two\n"
        spec_v2 = b"# Spec\n\nline one\nline two amended\n"
        gov_v1 = f"# Deps\n> Source: `spec.md` sha256 `{sha256(spec_v1)}` \u2014 ok\n".encode("utf-8")
        gov_v2 = f"# Deps\n> Source: `spec.md` sha256 `{sha256(spec_v2)}` \u2014 ok\n".encode("utf-8")
        (tree / spec_rel).parent.mkdir(parents=True)
        (tree / spec_rel).write_bytes(spec_v1)
        (tree / gov_rel).write_bytes(gov_v1)
        pkg = package.PatchPackage(
            package.PackageDescriptor.from_dict({
                "schema": package.DESCRIPTOR_SCHEMA,
                "id": "demo",
                "version": "1.0",
                "title": "DEMO MANIFEST",
                "label": "demo",
                "candidate_dir": cand_rel.as_posix(),
                "proposed_dir": prop_rel.as_posix(),
                "subjects": [
                    {"key": "spec", "path": spec_rel.as_posix(), "patch": "spec.md.patch"},
                    {"key": "governing", "path": gov_rel.as_posix(), "patch": "GOVERNING-DEPENDENCIES.md.patch", "derived": True},
                ],
                "manifest": {"path": man_rel.as_posix(), "format": "sha256_manifest", "header_lines": ["# DEMO MANIFEST"]},
                "affected_identifiers": ["DEMO-REQ-001"],
                "phrase": "ADOPT DEMO: <sha256>",
                "base_resolution": {"mode": "reverse_if_applied"},
                "derived_governing": {
                    "spec_path": spec_rel.as_posix(),
                    "governing_path": gov_rel.as_posix(),
                    "generator_module": "synth_deps",
                },
                "apply_policy": {"require_at_adoption": True},
            }),
            root=tree,
        )

        cases.append(("state absent before candidate dir exists", pkg.state() == package.STATE_ABSENT))
        (tree / prop_rel).mkdir(parents=True)
        (tree / prop_rel / "spec.md.patch").write_text(unified_patch(spec_rel, spec_v1, spec_v2), encoding="utf-8")
        patch_text, regen = pkg.regenerate_governing_patch(write_files=True)
        cases.append((
            "regenerate_governing_patch writes exact governing bytes and manifest",
            regen[gov_rel] == gov_v2
            and (tree / prop_rel / "GOVERNING-DEPENDENCIES.md.patch").read_text(encoding="utf-8") == patch_text
            and (tree / man_rel).is_file(),
        ))
        cases.append(("state unapplied after build", pkg.state() == package.STATE_UNAPPLIED))
        cases.append(("clean package verifies", pkg.verify()[0] == []))

        def mutant(label: str, path: Path, fn, expect: str = "") -> None:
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
        bad_gov = unified_patch(gov_rel, gov_v1, gov_v2.replace("\u2014 ok".encode(), "\u2014 bad".encode()))
        bad_gov_src = unified_patch(gov_rel, gov_v1, gov_v2.replace(sha256(spec_v2).encode(), b"0" * 64))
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

        stray_p = tree / prop_rel / "stray.patch"
        stray_p.write_text("--- a/subjects/spec.md\n+++ b/subjects/spec.md\n", encoding="utf-8")
        try:
            st_stray = pkg.state()
            b_stray = pkg.build()
            v_stray, _ = pkg.verify()
            cases.append((
                "stray patch keeps state/build aligned while verify flags population",
                st_stray == package.STATE_UNAPPLIED
                and b_stray.state == package.STATE_UNAPPLIED
                and any("population" in f for f in v_stray),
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

        with contextlib.redirect_stdout(io.StringIO()):
            rc_no_flag = pkg.apply(at_adoption=False)
            rc_bad_key = pkg.apply(at_adoption=True, keys=["bad"])
            rc_subset_refused = pkg.apply(at_adoption=True, keys=["spec"])
        cases.append(("apply without --at-adoption refuses", rc_no_flag == 2))
        cases.append(("apply with unknown subject key refuses", rc_bad_key == 2))
        cases.append((
            "apply partial subject subset refuses when allow_subject_subset=False",
            rc_subset_refused == 2
            and (tree / spec_rel).read_bytes() == spec_v1
            and (tree / gov_rel).read_bytes() == gov_v1,
        ))

        sub_tree = Path(tmp) / "subset"
        shutil.copytree(tree, sub_tree)
        sub_desc = dataclasses.replace(
            pkg.descriptor,
            apply_policy=package.ApplyPolicy(True, None, allow_subject_subset=True),
        )
        sub_pkg = package.PatchPackage(sub_desc, root=sub_tree)
        with contextlib.redirect_stdout(io.StringIO()):
            rc_subset_ok = sub_pkg.apply(at_adoption=True, keys=["spec"])
        cases.append((
            "apply partial subject subset writes only selected subject when allow_subject_subset=True",
            rc_subset_ok == 0
            and (sub_tree / spec_rel).read_bytes() == spec_v2
            and (sub_tree / gov_rel).read_bytes() == gov_v1,
        ))

        with contextlib.redirect_stdout(io.StringIO()):
            rc_ok = pkg.apply(at_adoption=True)
            rc_second = pkg.apply(at_adoption=True)
        cases.append((
            "apply transitions unapplied -> applied and verifies",
            rc_ok == 0
            and pkg.state() == package.STATE_APPLIED
            and (tree / spec_rel).read_bytes() == spec_v2
            and pkg.verify()[0] == [],
        ))
        cases.append(("second apply refuses in applied state", rc_second != 0))

        sib_tree = Path(tmp) / "sib"
        (sib_tree / "candidates/demo/proposed").mkdir(parents=True)
        (sib_tree / "candidates/declared/proposed").mkdir(parents=True)
        (sib_tree / "candidates/undeclared/proposed").mkdir(parents=True)
        for d in ("demo", "declared", "undeclared"):
            (sib_tree / f"candidates/{d}/proposed/spec.md.patch").write_text("", encoding="utf-8")
        sib_pkg = package.PatchPackage(
            package.PackageDescriptor.from_dict({
                "schema": package.DESCRIPTOR_SCHEMA,
                "id": "sib",
                "candidate_dir": "candidates/demo",
                "subjects": [{"key": "spec", "path": "subjects/spec.md", "patch": "spec.md.patch"}],
                "manifest": {"format": "none"},
                "base_resolution": {
                    "mode": "direct",
                    "candidates_dir": "candidates",
                    "declared_siblings": ["candidates/declared"],
                },
            }),
            root=sib_tree,
        )
        sib_f = sib_pkg.sibling_undeclared_findings()
        (sib_tree / "candidates/undeclared/proposed/spec.md.patch").unlink()
        cases.append((
            "rule-6 undeclared sibling patch fails while declared sibling passes",
            any("undeclared sibling" in f for f in sib_f) and sib_pkg.sibling_undeclared_findings() == [],
        ))

        pred_tree = Path(tmp) / "pred"
        (pred_tree / "subjects").mkdir(parents=True)
        (pred_tree / "decisions").mkdir(parents=True)
        (pred_tree / "candidates/p/proposed").mkdir(parents=True)
        pred_v1, pred_v2 = b'{"v": 1}\n', b'{"v": 2}\n'
        (pred_tree / "subjects/doc.json").write_bytes(pred_v1)
        (pred_tree / "decisions/PRED.md").write_text(f"Exact digest (SHA-256): `{sha256(pred_v1)}`\n", encoding="utf-8")
        (pred_tree / "candidates/p/proposed/doc.json.patch").write_text(
            unified_patch(Path("subjects/doc.json"), pred_v1, pred_v2), encoding="utf-8"
        )
        pred_pkg = package.PatchPackage(
            package.PackageDescriptor.from_dict({
                "schema": package.DESCRIPTOR_SCHEMA,
                "id": "pred",
                "candidate_dir": "candidates/p",
                "subjects": [{
                    "key": "doc",
                    "path": "subjects/doc.json",
                    "patch": "doc.json.patch",
                    "predecessor_record": "decisions/PRED.md",
                    "record": "decisions/NEW.md",
                }],
                "manifest": {"format": "none"},
                "base_resolution": {"mode": "predecessor_records"},
            }),
            root=pred_tree,
        )
        pred_ok = pred_pkg.verify()[0] == []
        (pred_tree / "subjects/doc.json").write_bytes(b'{"v": 9}\n')
        pred_bad = pred_pkg.verify()[0]
        cases.append((
            "rule-6 predecessor_records detects subject digest mismatch",
            pred_ok and any("not the argument" in f for f in pred_bad),
        ))

        unp_tree = Path(tmp) / "unpatched"
        (unp_tree / "subjects").mkdir(parents=True)
        (unp_tree / "candidates/u/proposed").mkdir(parents=True)
        (unp_tree / "subjects/a.md").write_bytes(b"a1\n")
        (unp_tree / "subjects/b.md").write_bytes(b"b1\n")
        p_a = unp_tree / "candidates/u/proposed/a.md.patch"
        p_b = unp_tree / "candidates/u/proposed/b.md.patch"
        p_a.write_text(unified_patch(Path("subjects/a.md"), b"a1\n", b"a2\n"), encoding="utf-8")
        p_b.write_text(unified_patch(Path("subjects/b.md"), b"b1\n", b"b2\n"), encoding="utf-8")
        unp_pkg = package.PatchPackage(
            package.PackageDescriptor.from_dict({
                "schema": package.DESCRIPTOR_SCHEMA,
                "id": "unp",
                "candidate_dir": "candidates/u",
                "subjects": [
                    {"key": "a", "path": "subjects/a.md", "patch": "a.md.patch"},
                    {"key": "b", "path": "subjects/b.md"},
                ],
                "manifest": {"format": "none"},
                "base_resolution": {"mode": "direct", "allow_noop": False, "exact_patch_population": False},
            }),
            root=unp_tree,
        )
        unp_f, _ = unp_pkg.verify(patches=[p_a, p_b])
        cases.append((
            "rule-6 unpatched subject moved by patch fails verify",
            any("subject change does not match its declaration" in f for f in unp_f),
        ))

        del_tree = Path(tmp) / "delta"
        (del_tree / "d").mkdir(parents=True)
        d_rel = Path("d/SEMANTIC-DELTA.md")
        s_rel = Path("s/spec.md")
        s_before = b"### Requirement: R1\nID: REQ-demo-001\n\n#### Scenario: S1\n- THEN old\n"
        s_after = b"### Requirement: R1\nID: REQ-demo-001\n\n#### Scenario: S1\n- THEN new\n"
        aff = package.compute_affected_ids(s_before, s_after)
        (del_tree / d_rel).write_text(
            f"# Delta\n\n```affected-ids\n{aff}```\n\n"
            "### C1 \u2014 `spec.md` \u2014 edit\n\nCurrent:\n\n```text\n- THEN old\n```\n\n"
            "Proposed:\n\n```text\n- THEN wrong\n```\n",
            encoding="utf-8",
        )
        del_f = package.delta_clause_findings(del_tree, d_rel, s_rel, (s_rel,), {s_rel: s_before}, {s_rel: s_after})
        cases.append((
            "rule-6 non-reproducing delta clause fails delta_clause_findings",
            any("do not reproduce the proposed" in f for f in del_f),
        ))
        sys.modules.pop("synth_deps", None)

    return cases


def _collect_order_fixtures() -> list[tuple[str, bool]]:
    """Run all 9 all_orders_findings fixtures extracted from order_selftest()."""
    cases: list[tuple[str, bool]] = []
    rel = Path("fixture.txt")
    with tempfile.TemporaryDirectory(prefix="patchpkg-order-") as tmp:
        temp = Path(tmp)
        patches = package._fixture_patches(temp, rel, package.ORDER_FIXTURE_PATCHES)
        triple = package._fixture_patches(temp, rel, package.ORDER_FIXTURE_TRIPLE)
        shift = package._fixture_patches(temp, rel, package.ORDER_FIXTURE_SHIFT)

        pair_apply_ok = True
        for base, grp in ((package.ORDER_FIXTURE_BASE, patches), (package.ORDER_FIXTURE_TRIPLE_BASE, triple)):
            for i, a in enumerate(grp):
                for b in grp[i + 1 :]:
                    if any(
                        "do not apply" in f or "no application order" in f
                        for f in package.all_orders_findings(base, [a, b], rel)
                    ):
                        pair_apply_ok = False
        cases.append(("order: pairwise patches and triples apply in both orders", pair_apply_ok))

        shift_pairs_ok = True
        for i, a in enumerate(shift):
            for b in shift[i + 1 :]:
                if package.all_orders_findings(package.ORDER_FIXTURE_SHIFT_BASE, [a, b], rel):
                    shift_pairs_ok = False
        cases.append(("order: shift pairs commute cleanly", shift_pairs_ok))

        for sz, exp in package.ORDER_FIXTURE_SHIFT_FINDINGS.items():
            cases.append((
                f"order: shift size {sz} reports exact findings",
                package.all_orders_findings(package.ORDER_FIXTURE_SHIFT_BASE, shift[:sz], rel) == exp,
            ))

        cases.append((
            "order: triple relocating reports exact divergence and failure",
            package.all_orders_findings(package.ORDER_FIXTURE_TRIPLE_BASE, triple, rel)
            == package.ORDER_FIXTURE_TRIPLE_FINDINGS,
        ))
        cases.append((
            "order: patch applying nowhere fails closed",
            "pending spec patches have no application order that applies"
            in package.all_orders_findings(b"unrelated\n", patches[:1], rel),
        ))
        cases.append((
            "order: single patch produces zero findings",
            package.all_orders_findings(package.ORDER_FIXTURE_BASE, patches[:1], rel) == [],
        ))
        cases.append((
            "order: two divergent patches report exact count",
            package.all_orders_findings(package.ORDER_FIXTURE_BASE, patches, rel)
            == ["pending spec patches give 2 different results across the 2! application orders"],
        ))
        capped = package.all_orders_findings(package.ORDER_FIXTURE_BASE, patches, rel, cap=2)
        cases.append((
            "order: state search cap refuses cleanly",
            len(capped) == 1 and capped[0].startswith("composition search exceeded 2 states"),
        ))
    return cases


def load_tests(
    loader: unittest.TestLoader,
    standard_tests: unittest.TestSuite,
    pattern: str | None,
) -> unittest.TestSuite:
    del loader, pattern
    suite = unittest.TestSuite()
    suite.addTests(standard_tests)
    cases = _collect_engine_fixtures() + _collect_order_fixtures()
    suite.addTests(
        make_fixture_suite(
            "SyzygyGovPackageEngineTest",
            cases,
            label="syzygy_gov.package",
            expected_count=34,
            width=2,
            module=__name__,
        )
    )
    return suite


if __name__ == "__main__":
    unittest.main()
