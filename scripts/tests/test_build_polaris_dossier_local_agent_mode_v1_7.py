"""Unittest suite for ``scripts/build_polaris_dossier_local_agent_mode_v1_7.py``."""

from __future__ import annotations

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

import build_polaris_dossier_local_agent_mode_v1_1 as v11  # noqa: E402
import build_polaris_dossier_local_agent_mode_v1_7 as v17  # noqa: E402

V17_MARKER = "#### Scenario: added in v1.7\n"
_QUOTED_FIXTURE = "Scenario: added in v1.6"


def _write_delta(root: Path, clauses: list[tuple[str, Path, str, str]]) -> None:
    after = v17.forward(root)
    assert after is not None
    body = [
        "# Fixture delta\n",
        "```affected-ids\n"
        + v17.affected_ids((root / v17.SPEC).read_bytes(), after[v17.SPEC])
        + "```\n",
    ]
    for ident, rel, old, new in clauses:
        body.append(
            f"### {ident} \u2014 `{rel.name}` \u2014 fixture\n\n"
            f"Current:\n\n```text\n{old}\n```\n\n"
            f"Proposed:\n\n```text\n{new}\n```\n"
        )
    (root / v17.DELTA).write_text("\n".join(body), encoding="utf-8")


def _record_v17(root: Path, digest: str | None = None) -> None:
    value = v17.sha((root / v17.SPEC).read_bytes()) if digest is None else digest
    (root / v17.V17_RECORD).parent.mkdir(parents=True, exist_ok=True)
    (root / v17.V17_RECORD).write_text(
        f"# Synthetic v1.7 sign-off\n\nReview: `{value}`\n", encoding="utf-8"
    )


def _make_tree(base_dir: Path) -> Path:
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
        (v17.SPEC, s0),
        (v17.CHANGE / "design.md", "# Design\nv1.6\n"),
        (v17.CHANGE / "proposal.md", "# Proposal\nv1.6\n"),
    ):
        (base_dir / rel).parent.mkdir(parents=True, exist_ok=True)
        (base_dir / rel).write_text(txt, encoding="utf-8")
    (base_dir / v17.STATUS).write_text(f"Records: {v17.V16_LINKS}\n", encoding="utf-8")
    (base_dir / v17.SIBLINGS[1]).parent.mkdir(parents=True, exist_ok=True)
    (base_dir / v17.SIBLINGS[1]).write_text(
        f'It quotes "{_QUOTED_FIXTURE}".\n', encoding="utf-8"
    )
    (base_dir / v17.PROPOSED).mkdir(parents=True, exist_ok=True)
    (base_dir / v17.PROPOSED / "spec.md.patch").write_text(
        v11._unified(v17.SPEC, s0, s1), encoding="utf-8"
    )
    (base_dir / v17.PROPOSED / "design.md.patch").write_text(
        v11._unified(
            v17.CHANGE / "design.md",
            "# Design\nv1.6\n",
            "# Design\nv1.6\nDesign v1.7.\n",
        ),
        encoding="utf-8",
    )
    (base_dir / v17.PROPOSED / "proposal.md.patch").write_text(
        v11._unified(
            v17.CHANGE / "proposal.md",
            "# Proposal\nv1.6\n",
            "# Proposal\nv1.7\n",
        ),
        encoding="utf-8",
    )
    _write_delta(
        base_dir,
        [
            (
                "A1",
                v17.SPEC,
                "#### Scenario: added in v1.6",
                "#### Scenario: added in v1.7\n- WHEN i\n- THEN j\n\n#### Scenario: added in v1.6",
            ),
            ("A2", v17.CHANGE / "design.md", "v1.6", "v1.6\nDesign v1.7."),
            ("A3", v17.CHANGE / "proposal.md", "v1.6", "v1.7"),
        ],
    )
    (base_dir / v17.SUBJECTS).write_text(v17.proposed_subjects(base_dir), encoding="utf-8")
    return base_dir


def _collect_fixtures() -> list[tuple[str, bool]]:
    """Exercise all 19 non-archived v1.7 domain predicates over synthetic trees."""
    results: list[tuple[str, bool]] = []
    with tempfile.TemporaryDirectory(prefix="dossier-v17-test-") as tmp:
        root = _make_tree(Path(tmp) / "clean")
        pair = v17.layers(root)
        assert pair is not None
        before, after = pair
        results.append((
            "unapplied: state, delta, sibling, and PROPOSED-SUBJECTS verify",
            v17.state(root) == "unapplied"
            and v17.delta_findings(root, before, after) == []
            and v17.sibling_findings(root, before[v17.SPEC], after[v17.SPEC]) == []
            and v17.PACKAGE.manifest_findings(root, proposed=after, base=before) == [],
        ))
        subj = v17.subject_bytes(root)
        results.append((
            "subject_bytes returns spec with v1.7 patch without mutating tree",
            V17_MARKER.encode() in subj and V17_MARKER.encode() not in (root / v17.SPEC).read_bytes(),
        ))
        results.append((
            "version_chain descriptor builds V16_LINKS (7) and EIGHT_LINKS (8)",
            v17.V16_LINKS == v17.v16.SEVEN_LINKS
            and v17.V17_RECORD.as_posix() in v17.EIGHT_LINKS
            and v17.V17_RECORD.as_posix() not in v17.V16_LINKS,
        ))

        def edit_delta(tree: Path, old: str, new: str) -> None:
            txt = (tree / v17.DELTA).read_text(encoding="utf-8")
            assert old in txt, old
            (tree / v17.DELTA).write_text(txt.replace(old, new, 1), encoding="utf-8")

        delta_mutants = (
            (
                "affected-ids block hand-edited",
                "not the computed one",
                lambda r: edit_delta(r, "scenario added: added in v1.7", "scenario added: something else"),
            ),
            (
                "second affected-ids block",
                "affected-ids blocks, not one",
                lambda r: edit_delta(r, "# Fixture delta\n", "# Fixture delta\n\n```affected-ids\nx\n```\n"),
            ),
            (
                "Proposed block differs from patch",
                "do not reproduce the proposed spec.md",
                lambda r: edit_delta(r, "- THEN j", "- THEN k"),
            ),
            (
                "Current block absent from v1.6 bytes",
                "occurs 0 times",
                lambda r: edit_delta(
                    r,
                    "Current:\n\n```text\n#### Scenario: added in v1.6",
                    "Current:\n\n```text\n#### Scenario: added in v0.9",
                ),
            ),
            (
                "clause listed twice",
                "appears twice",
                lambda r: edit_delta(r, "### A2 \u2014", "### A1 \u2014"),
            ),
            ("delta file absent", "is absent", lambda r: (r / v17.DELTA).unlink()),
        )
        for idx, (label, expect, fn) in enumerate(delta_mutants):
            m = Path(tmp) / f"d{idx}"
            shutil.copytree(root, m)
            fn(m)
            results.append((
                f"mutated delta: {label}",
                any(expect in f for f in v17.delta_findings(m, before, after)),
            ))

        stale = Path(tmp) / "stale-subj"
        shutil.copytree(root, stale)
        (stale / v17.SUBJECTS).write_text(
            (stale / v17.SUBJECTS).read_text(encoding="utf-8").replace('"proposed_sha256": "', '"proposed_sha256": "0', 1),
            encoding="utf-8",
        )
        results.append((
            "mutated PROPOSED-SUBJECTS.json fails as stale",
            any("is stale" in f for f in v17.PACKAGE.manifest_findings(stale, proposed=after, base=before)),
        ))

        results.append((
            "mutated sibling-quoted sentence fails",
            any(
                "no longer carries" in f
                for f in v17.sibling_findings(
                    root,
                    before[v17.SPEC],
                    after[v17.SPEC].replace(_QUOTED_FIXTURE.encode(), b"Scenario: reworded"),
                )
            ),
        ))

        bad_status = Path(tmp) / "bad-status"
        shutil.copytree(root, bad_status)
        (bad_status / v17.STATUS).write_text("Records: (links)\n", encoding="utf-8")
        built_u = v17.PACKAGE.build(bad_status)
        results.append((
            "missing v1.0..v1.6 record links in PROJECT-STATUS.md fails verify_hook",
            any("record links" in f for f in v17.verify_hook(v17.PACKAGE, bad_status, built_u)),
        ))

        miss = Path(tmp) / "missing-patch"
        shutil.copytree(root, miss)
        (miss / v17.PROPOSED / "design.md.patch").unlink()
        results.append((
            "missing patch fails patch_population_findings",
            any(
                "missing patch" in f
                for f in v17.PACKAGE.patch_population_findings(miss, check_declared_targets=False)
            ),
        ))

        app = Path(tmp) / "applied"
        shutil.copytree(root, app)
        for rel, body in after.items():
            (app / rel).write_bytes(body)
        peeled = v17.layers(app)
        results.append((
            "applied state detected and layers() peels v1.6/v1.7 cleanly",
            v17.state(app) == "applied"
            and peeled is not None
            and v17.delta_findings(app, peeled[0], peeled[1]) == []
            and v17.sibling_findings(app, peeled[0][v17.SPEC], peeled[1][v17.SPEC]) == [],
        ))
        _record_v17(app, digest="f" * 64)
        results.append((
            "signed_findings refuses mismatched v1.7 review digest",
            any("not the bytes its review read" in f for f in v17.signed_findings(app)),
        ))
        (app / v17.DECISIONS / f"{v17.RECORD_STEM}-SIGNOFF-v1.8.md").write_text("Review: x\n", encoding="utf-8")
        results.append((
            "signed_findings refuses unknown later version v1.8",
            any("has no builder" in f for f in v17.signed_findings(app)),
        ))
        (app / v17.DECISIONS / f"{v17.RECORD_STEM}-SIGNOFF-v1.8.md").unlink()
        _record_v17(app)
        (app / v17.SPEC).write_text("drifted\n", encoding="utf-8")
        results.append((
            "drifted spec yields state neither and signed_findings refusal",
            v17.state(app) == "neither"
            and any("not v1.6 plus the v1.7 patches" in f for f in v17.signed_findings(app)),
        ))

        abs_tree = Path(tmp) / "absent"
        shutil.copytree(root, abs_tree)
        shutil.rmtree(abs_tree / v17.CANDIDATE)
        results.append((
            "absent package verifies cleanly without v1.7 record",
            v17.state(abs_tree) == "absent" and v17.check(abs_tree) == [],
        ))
        _record_v17(abs_tree)
        results.append((
            "absent package with v1.7 record fails check and signed_findings",
            any("is absent but" in f for f in v17.check(abs_tree))
            and any("package is absent" in f for f in v17.signed_findings(abs_tree)),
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
            "BuildPolarisDossierLocalAgentModeV17Test",
            _collect_fixtures(),
            label="build_polaris_dossier_local_agent_mode_v1_7",
            expected_count=19,
            width=2,
            module=__name__,
        )
    )
    return suite


if __name__ == "__main__":
    unittest.main()
