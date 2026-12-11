"""Unittest suite for ``scripts/syzygy_gov/recorder.py`` engine fixtures."""

from __future__ import annotations

import contextlib
import io
from pathlib import Path
import sys
import tempfile
import unittest

_TESTS_DIR = str(Path(__file__).resolve().parent)
if _TESTS_DIR not in sys.path:
    sys.path.insert(0, _TESTS_DIR)

from support import (  # noqa: E402
    ensure_scripts_on_path,
    git_commit_all,
    init_temp_git_repo,
    make_fixture_suite,
)

ensure_scripts_on_path()

from syzygy_gov import recorder  # noqa: E402
from syzygy_gov.digest import sha256_file, sha256_text  # noqa: E402


def _collect_fixtures() -> list[tuple[str, bool]]:
    """Run all 25 mutation fixtures covering versioned-signoff and phrase-act predicates."""
    results: list[tuple[str, bool]] = []

    def expect(name: str, ok: bool) -> None:
        results.append((name, bool(ok)))

    # --- 1. Phrase-act engine fixtures (flat_mirror + sectioned_ceremony + Rule 6) ---
    with tempfile.TemporaryDirectory(prefix="syzygy-recorder-phrase-") as tdir:
        tmp = Path(tdir)
        (tmp / recorder.DECISIONS).mkdir(parents=True, exist_ok=True)
        (tmp / recorder.AGGREGATE_REL).write_text("# Acceptance act record\n", encoding="utf-8")

        manifest_rel = Path("pkg/test-flat/MANIFEST.txt")
        (tmp / manifest_rel).parent.mkdir(parents=True, exist_ok=True)
        hello_sha = sha256_text("hello\n")
        (tmp / manifest_rel).write_text(f"# TEST MANIFEST\n{hello_sha}  docs/a.md\n", encoding="utf-8")
        man_sha = sha256_file(tmp / manifest_rel)
        rev_rel = "docs/reviews/R-TEST-FLAT-RAW.md"
        (tmp / rev_rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp / rev_rel).write_text(
            "# Review \u2014 test flat\n"
            f"Reviewed commit: {'a' * 40}\n"
            f"Manifest SHA-256: {man_sha}\n"
            "Verdict: CONFIRM\n\n"
            "## Findings\n\nNo findings.\n",
            encoding="utf-8",
        )
        flat_desc = recorder.PhraseActDescriptor(
            key="test-flat-act",
            title="Test flat adoption",
            record_path=recorder.DECISIONS / "TEST-FLAT-ACT.md",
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
            aggregate=recorder.PhraseAggregateSpec(kind="marker_mirror", marker="TEST-FLAT-ACT"),
            review=recorder.PhraseReviewSpec(
                path=rev_rel,
                require_commit=True,
                validate_findings=True,
                bind_target="manifest_file",
            ),
            tag="test-flat-2026-10-01",
        )

        with contextlib.redirect_stdout(io.StringIO()) as buf:
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act not-performed check exits 0", rc == 0 and "not performed" in buf.getvalue())

        with contextlib.redirect_stdout(io.StringIO()) as buf:
            rc = recorder.record_phrase_act(tmp, flat_desc, f"WRONG PREFIX: {man_sha}", instant="2026-10-01T10:00:00Z")
        expect(
            "phrase_act refuses wrong phrase prefix",
            rc == 1 and "wrong phrase prefix" in buf.getvalue()
            and not (tmp / flat_desc.record_path).exists(),
        )

        with contextlib.redirect_stdout(io.StringIO()) as buf:
            rc = recorder.record_phrase_act(tmp, flat_desc, f"ADOPT TEST FLAT: {'0' * 64}", instant="2026-10-01T10:00:00Z")
        expect(
            "phrase_act refuses wrong digest",
            rc == 1 and "does not match expected manifest" in buf.getvalue()
            and not (tmp / flat_desc.record_path).exists(),
        )

        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.record_phrase_act(tmp, flat_desc, f"ADOPT TEST FLAT: {man_sha}", instant="2026-10-01T10:00:00Z")
        expect("phrase_act records flat_mirror cleanly", rc == 0 and (tmp / flat_desc.record_path).is_file())
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check passes on fresh flat_mirror record", rc == 0)

        with contextlib.redirect_stdout(io.StringIO()) as buf:
            rc = recorder.record_phrase_act(tmp, flat_desc, f"ADOPT TEST FLAT: {man_sha}", instant="2026-10-01T10:00:00Z")
        expect("phrase_act refuses already-recorded act", rc == 1 and "already recorded" in buf.getvalue())

        orig_rec = (tmp / flat_desc.record_path).read_text(encoding="utf-8")
        (tmp / flat_desc.record_path).write_text(
            orig_rec.replace("ADOPT TEST FLAT:", "SIGN TEST FLAT:"), encoding="utf-8"
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on wrong phrase in record", rc == 1)

        (tmp / flat_desc.record_path).write_text(orig_rec.replace(man_sha, "f" * 64), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on wrong digest in record", rc == 1)

        (tmp / flat_desc.record_path).write_text(
            orig_rec.replace("The argument is the sha256", "Altered prose sentence"), encoding="utf-8"
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on altered prose in record", rc == 1)
        (tmp / flat_desc.record_path).write_text(orig_rec, encoding="utf-8")

        orig_agg = (tmp / recorder.AGGREGATE_REL).read_text(encoding="utf-8")
        (tmp / recorder.AGGREGATE_REL).write_text(
            orig_agg.replace("The argument is the sha256", "Tampered aggregate prose"), encoding="utf-8"
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on tampered aggregate block", rc == 1)

        (tmp / recorder.AGGREGATE_REL).write_text(orig_agg + "\n" + orig_agg, encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on duplicated aggregate block", rc == 1)
        (tmp / recorder.AGGREGATE_REL).write_text(orig_agg, encoding="utf-8")

        orig_rev = (tmp / rev_rel).read_text(encoding="utf-8")
        (tmp / rev_rel).write_text(orig_rev.replace(man_sha, "1" * 64), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails when review head digest disagrees with manifest", rc == 1)
        (tmp / rev_rel).write_text(orig_rev, encoding="utf-8")

        (tmp / flat_desc.record_path).unlink()
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, flat_desc)
        expect("phrase_act --check fails on partial record (aggregate without dedicated)", rc == 1)
        (tmp / flat_desc.record_path).write_text(orig_rec, encoding="utf-8")

        # 1b. sectioned_ceremony + manifest_row + Exact digest header + heading_template
        (tmp / "policy.json").write_text("policy body\n", encoding="utf-8")
        row_sha = sha256_text("policy body\n")
        row_man_rel = Path("pkg/test-row/MANIFEST.txt")
        (tmp / row_man_rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp / row_man_rel).write_text(
            f"# ROW MANIFEST\n{row_sha}  policy.json  [variant: span]\n", encoding="utf-8"
        )
        sec_desc = recorder.PhraseActDescriptor(
            key="test-row-act",
            title="Owner act \u2014 test row",
            record_path=recorder.DECISIONS / "TEST-ROW-ACT.md",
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
                recorder.PhraseSectionSpec(
                    heading="Ceremony",
                    kind="template",
                    body="```text\n{phrase}\n```\n\nManifest SHA-256: `{manifest_sha256}`.",
                ),
                recorder.PhraseSectionSpec(
                    heading="Signed artifacts",
                    kind="manifest_rows_table",
                    outro="All rows take effect together.",
                ),
            ),
            aggregate=recorder.PhraseAggregateSpec(
                kind="heading_template",
                heading="Test row act \u2014 performed {date}",
                body="```text\n{phrase}\n```\n\nRecorded at `{instant}`.",
            ),
            tag="test-row-2026-10-02",
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.record_phrase_act(
                tmp, sec_desc, f"APPROVE TEST ROW: {row_sha}",
                date="2026-10-02", instant="2026-10-02T12:00:00Z",
            )
        expect("phrase_act records sectioned_ceremony + manifest_row cleanly", rc == 0)
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, sec_desc)
        expect("phrase_act --check passes on sectioned_ceremony + manifest_rows_table", rc == 0)

        orig_sec = (tmp / sec_desc.record_path).read_text(encoding="utf-8")
        (tmp / sec_desc.record_path).write_text(
            orig_sec.replace(f"Exact digest (SHA-256): `{row_sha}`", f"Exact digest (SHA-256): `{'e' * 64}`"),
            encoding="utf-8",
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, sec_desc)
        expect("phrase_act --check fails when Exact digest header disagrees with phrase", rc == 1)

        (tmp / sec_desc.record_path).write_text(
            orig_sec.replace("2026-10-02T12:00:00Z", "2026-10-03T12:00:00Z"),
            encoding="utf-8",
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_phrase_act(tmp, sec_desc)
        expect("phrase_act --check fails when UTC instant date disagrees with Date", rc == 1)
        (tmp / sec_desc.record_path).write_text(orig_sec, encoding="utf-8")

        row_man_sha = sha256_file(tmp / row_man_rel)
        agg_rendered = recorder.render_phrase_aggregate(
            sec_desc,
            recorder.PhraseSlots("APPROVE TEST ROW", row_sha, "2026-10-02", "2026-10-02T12:00:00Z"),
            record_text=orig_sec,
            manifest_sha=row_man_sha,
        )
        ledger_row = recorder.render_phrase_ledger_row(
            tmp, sec_desc,
            recorder.PhraseSlots("APPROVE TEST ROW", row_sha, "2026-10-02", "2026-10-02T12:00:00Z"),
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

        (tmp / "policy.json").write_text("drifted policy body\n", encoding="utf-8")
        drift_failed = False
        try:
            recorder.render_phrase_ledger_row(
                tmp, sec_desc,
                recorder.PhraseSlots("APPROVE TEST ROW", row_sha, "2026-10-02", "2026-10-02T12:00:00Z"),
                orig_sec, agg_rendered, row_man_sha,
            )
        except ValueError as exc:
            drift_failed = "unclassified subject drift" in str(exc)
        expect("phrase_act ledger row fails closed on unclassified subject drift", drift_failed)
        (tmp / "policy.json").write_text("policy body\n", encoding="utf-8")

    # --- 2. Versioned sign-off fixtures (fresh git repo, every check predicate) ---
    with tempfile.TemporaryDirectory(prefix="syzygy-recorder-vs-") as tdir:
        tmp = Path(tdir)
        init_temp_git_repo(tmp)
        (tmp / recorder.DECISIONS).mkdir(parents=True, exist_ok=True)
        (tmp / recorder.AGGREGATE_REL).write_text("# Acceptance act record\n", encoding="utf-8")
        (tmp / "pkg/stub").mkdir(parents=True, exist_ok=True)
        (tmp / "pkg/stub/STUB-MANIFEST.txt").write_text("reviewed bytes\n", encoding="utf-8")
        subj_sha = sha256_file(tmp / "pkg/stub/STUB-MANIFEST.txt")
        commit = git_commit_all(tmp, "initial stub package")

        rev_rel = "docs/reviews/R-STUB-RAW.md"
        (tmp / rev_rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp / rev_rel).write_text(
            "# Review \u2014 stub-pkg\n"
            f"Reviewed commit: {commit}\n"
            f"Manifest SHA-256: {subj_sha}\n"
            "Verdict: CONFIRM\n\n"
            "## Findings\n\nNo findings.\n",
            encoding="utf-8",
        )
        vs_pkg = recorder.Package(
            key="stub-pkg",
            title="Stub package",
            kind="behavior amendment",
            candidate=Path("pkg/stub"),
            record_stem="STUB-PKG",
            check=lambda root: [],
            apply=lambda root: ((root / "applied.txt").write_text("ok\n", encoding="utf-8"), 0)[1],
            applied=lambda root: (root / "applied.txt").is_file(),
            subject=Path("pkg/stub/STUB-MANIFEST.txt"),
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.record_versioned_signoff(
                tmp, vs_pkg, "1.0", "2026-10-02", 'Selected "Sign off v1.0"', rev_rel, None
            )
        expect("versioned_signoff records & applies cleanly", rc == 0)
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_versioned_signoff(tmp, vs_pkg, "1.0")
        expect("versioned_signoff --check passes on fresh record", rc == 0)

        rec_path = tmp / recorder.record_rel(vs_pkg, "1.0")
        orig_vs = rec_path.read_text(encoding="utf-8")
        rec_path.write_text(orig_vs.replace("Every\nexclusion", "Altered\nexclusion"), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_versioned_signoff(tmp, vs_pkg, "1.0")
        expect("versioned_signoff --check fails on altered prose", rc == 1)
        rec_path.write_text(orig_vs, encoding="utf-8")

        orig_agg = (tmp / recorder.AGGREGATE_REL).read_text(encoding="utf-8")
        (tmp / recorder.AGGREGATE_REL).write_text(
            orig_agg.replace("recorded 2026-10-02", "recorded 2026-10-09"), encoding="utf-8"
        )
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_versioned_signoff(tmp, vs_pkg, "1.0")
        expect("versioned_signoff --check fails on tampered aggregate block", rc == 1)
        (tmp / recorder.AGGREGATE_REL).write_text(orig_agg, encoding="utf-8")

        (tmp / "applied.txt").unlink()
        with contextlib.redirect_stdout(io.StringIO()):
            rc = recorder.check_versioned_signoff(tmp, vs_pkg, "1.0")
        expect("versioned_signoff --check fails when latest version is not applied", rc == 1)
        (tmp / "applied.txt").write_text("ok\n", encoding="utf-8")

        vs_ledger = recorder.render_versioned_ledger_row(
            tmp, vs_pkg, "1.0", orig_vs,
            recorder.render_aggregate(vs_pkg, "1.0", "2026-10-02", rev_rel, "CONFIRM", None),
            rev_rel,
        )
        expect(
            "versioned_signoff ledger row carries exact record & manifest digests",
            vs_ledger["record"]["sha256"] == sha256_text(orig_vs)
            and vs_ledger["manifest"]["sha256"] == subj_sha,
        )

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
            "SyzygyGovRecorderEngineTest",
            _collect_fixtures(),
            label="syzygy_gov.recorder",
            expected_count=25,
            width=2,
            module=__name__,
        )
    )
    return suite


if __name__ == "__main__":
    unittest.main()
