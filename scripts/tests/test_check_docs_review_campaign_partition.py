"""Unittest suite for ``scripts/check_docs_review_campaign_partition.py``."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
import subprocess
import unittest
from unittest import mock

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id, temp_git_repo, write_text

ensure_scripts_on_path()

import check_docs_review_campaign_partition as mod  # noqa: E402

GOOD_FRAGMENT = (
    "# Example campaign\n\n## Patterns\n\n- `R-EXAMPLE-RAW\\.md`\n\n"
    "## What was under review\n\nsubject\n\n"
    "## Last verdict of record, and where the findings landed\n\n"
    "`CONFIRM` (`R-EXAMPLE-RAW.md:1`)\n"
)

FRAGMENT_MUTANTS: tuple[tuple[str, str, str], ...] = (
    ("Example_Key", GOOD_FRAGMENT, "kebab-case"),
    ("no-title", GOOD_FRAGMENT.replace("# Example campaign\n", ""), "first line"),
    ("no-pattern", GOOD_FRAGMENT.replace("- `R-EXAMPLE-RAW\\.md`\n", ""), "no pattern"),
    ("bad-pattern", GOOD_FRAGMENT.replace("R-EXAMPLE-RAW", "R-(EXAMPLE"), "compile"),
    ("bare-pattern", GOOD_FRAGMENT.replace("- `R-EXAMPLE-RAW\\.md`", "- R-EXAMPLE"), "pattern line"),
    ("stored-count", GOOD_FRAGMENT + "\n## Files\n\n3\n", "unexpected"),
    ("empty-verdict", GOOD_FRAGMENT.replace("`CONFIRM` (`R-EXAMPLE-RAW.md:1`)", ""), "empty section"),
)

VALID_EXCEPTIONS_VERDICTS: tuple[str, ...] = ("EXCEPTIONS", "**EXCEPTIONS**", "`EXCEPTIONS`")

NON_VERDICT_LINES: tuple[str, ...] = (
    "Discussion of EXCEPTIONS only",
    "> **EXCEPTIONS**",
    "Unclassified\n**EXCEPTIONS**",
    "Failure analysis mentions EXCEPTIONS and PASS",
    "> **EXCEPTIONS** CONFIRMED",
    "**REVISE**",
)

INVALID_EXCEPTIONS_DECLARATIONS: tuple[str, ...] = (
    "`EXCEPTIONS` (`R-EXAMPLE-RAW.md:1`); earlier `REVISE` (`R-EXAMPLE-RAW.md:2`)",
    "`EXCEPTIONS`; earlier `REVISE` (`R-EXAMPLE-RAW.md:2`)",
)


def _fixture_repo_files() -> dict[str, str]:
    return {
        mod.README.as_posix(): "see review-campaigns/\n",
        "docs/reviews/R-EXAMPLE-RAW.md": "CONFIRM\n",
        mod.HELPER.as_posix(): "# helper\n",
        (mod.CAMPAIGN_DIR / "example.md").as_posix(): GOOD_FRAGMENT,
    }


def _check_clean_fixture_repo(repo: Path) -> tuple[Path, Path, Path, list[mod.Campaign]]:
    fixture_readme = repo / mod.README
    fixture_review = repo / "docs/reviews/R-EXAMPLE-RAW.md"
    fixture_fragment = repo / mod.CAMPAIGN_DIR / "example.md"
    mod.assert_head_bound_inputs(fixture_readme, repo)
    fixture_campaigns = mod.load_campaigns(repo / mod.CAMPAIGN_DIR)
    mod.check_campaigns(fixture_readme, fixture_campaigns, repo)
    return fixture_readme, fixture_review, fixture_fragment, fixture_campaigns


class CheckDocsReviewCampaignPartitionTest(unittest.TestCase):
    live_campaigns: list[mod.Campaign]

    @classmethod
    def setUpClass(cls) -> None:
        cls.live_campaigns = mod.load_campaigns(mod.repository_root() / mod.CAMPAIGN_DIR)

    def test_01_logical_markdown_lines_and_wrapped_citation(self) -> None:
        self.assertEqual(
            mod.logical_markdown_lines("See `R-EXAMPLE-\nRAW.md:3` now"),
            ["See `R-EXAMPLE-RAW.md:3` now"],
        )
        self.assertEqual(
            mod.path_line_citations("See `R-EXAMPLE-\nRAW.md:3` now"),
            [("R-EXAMPLE-RAW.md", 3)],
        )

    def test_02_expand_continuation_ids_comma_and_list(self) -> None:
        ids, unresolved = mod.expand_continuation_ids("Repair PWB-LIVE-02, 03, 05 and 15.")
        self.assertTrue({"PWB-LIVE-02", "PWB-LIVE-03", "PWB-LIVE-05", "PWB-LIVE-15"} <= ids)
        self.assertFalse(unresolved)

    def test_03_expand_continuation_ids_range_and_slashes(self) -> None:
        ids, unresolved = mod.expand_continuation_ids("P-68…P-83")
        self.assertTrue({"P-68", "P-83"} <= ids)
        self.assertEqual(len(ids), 16)
        self.assertFalse(unresolved)
        ids, unresolved = mod.expand_continuation_ids("PWB-LIVE-02/03/05/15")
        self.assertTrue({"PWB-LIVE-02", "PWB-LIVE-03", "PWB-LIVE-05", "PWB-LIVE-15"} <= ids)
        self.assertFalse(unresolved)

    def test_04_expand_continuation_ids_reversed_range_unresolved(self) -> None:
        _ids, unresolved = mod.expand_continuation_ids("P-83..P-68")
        self.assertTrue(unresolved)

    def test_05_partition_rejects_unmatched_path(self) -> None:
        with self.assertRaises(mod.PartitionError) as ctx:
            mod.partition(["docs/reviews/R-OTHER-RAW.md"], (mod.campaign("known", "known", r"R-KNOWN-RAW\.md"),))
        self.assertIn("unmatched", str(ctx.exception))

    def test_06_partition_rejects_overlapping_campaigns(self) -> None:
        with self.assertRaises(mod.PartitionError) as ctx:
            mod.partition(
                ["docs/reviews/R-DUP-RAW.md"],
                (mod.campaign("a", "a", r"R-.*"), mod.campaign("b", "b", r"R-DUP-.*")),
            )
        self.assertIn("overlap", str(ctx.exception))

    def test_07_live_polaris_svg_graph_candidate_patterns(self) -> None:
        svg_paths = [
            "docs/reviews/R-POLARIS-SVG-GRAPH-DIAGRAMS-FEATURE-CANDIDATE-RAW.md",
            "docs/reviews/R-POLARIS-SVG-GRAPH-DIAGRAMS-FEATURE-CANDIDATE-REVIEW-1-RAW.md",
            "docs/reviews/R-POLARIS-SVG-GRAPH-DIAGRAMS-FEATURE-CANDIDATE-REVIEW-2-RAW.md",
            "docs/reviews/R-POLARIS-SVG-GRAPH-DIAGRAMS-FEATURE-CANDIDATE-REVIEW-3-RAW.md",
        ]
        for path in svg_paths:
            self.assertEqual(mod.matches(path, self.live_campaigns), ["polaris-svg-graph-candidate"])
        self.assertEqual(
            mod.matches("docs/reviews/R-POLARIS-SVG-GRAPH-DIAGRAMS-FEATURE-CANDIDATE-REVIEW-4-RAW.md", self.live_campaigns),
            [],
        )

    def test_08_live_missing_currency_patterns(self) -> None:
        missing_currency_paths = [
            "docs/reviews/R-PWB-MISSING-CURRENCY-DISCLOSURE-SCENARIO-DELTA-RAW.md",
            "docs/reviews/R-PWB-MISSING-CURRENCY-DISCLOSURE-SCENARIO-DELTA-CONFIRMATION-RAW.md",
            "docs/reviews/R-PWB-MISSING-CURRENCY-DISCLOSURE-SCENARIO-DELTA-CONFIRMATION-2-RAW.md",
        ]
        for path in missing_currency_paths:
            self.assertEqual(mod.matches(path, self.live_campaigns), ["missing-currency"])
        self.assertEqual(
            mod.matches("docs/reviews/R-PWB-MISSING-CURRENCY-DISCLOSURE-SCENARIO-DELTA-REVIEW-RAW.md", self.live_campaigns),
            [],
        )

    def test_09_parse_valid_campaign_fragment(self) -> None:
        parsed = mod.parse_campaign_fragment("example", GOOD_FRAGMENT)
        self.assertEqual(parsed.display, "Example campaign")
        self.assertEqual(parsed.patterns, (r"R-EXAMPLE-RAW\.md",))

    def test_17_render_table_includes_display_count_date_subject(self) -> None:
        parsed = mod.parse_campaign_fragment("example", GOOD_FRAGMENT)
        rendered = mod.render_table(
            mod.report(
                ["docs/reviews/R-EXAMPLE-RAW.md"],
                "2026-09-23",
                campaigns=(parsed,),
                add_date_for_path=lambda _path: "2026-09-20",
            )
        )
        self.assertIn("| Example campaign | 1 | 2026-09-20 | subject |", rendered)
        self.assertIn("1 files, 1 assigned", rendered)
        self.assertNotIn(mod.CHECK_ONLY_DATE, rendered)

    def test_18_date_lookup_skips_git_dates_in_check_mode(self) -> None:
        parsed = mod.parse_campaign_fragment("example", GOOD_FRAGMENT)
        self.assertIsNot(mod.date_lookup(True), mod.add_date)
        self.assertEqual(mod.date_lookup(True)("docs/reviews/R-EXAMPLE-RAW.md"), mod.CHECK_ONLY_DATE)
        self.assertIs(mod.date_lookup(False), mod.add_date)
        for check, expect_date in ((True, mod.CHECK_ONLY_DATE), (False, "2026-09-20")):
            data = mod.report(
                ["docs/reviews/R-EXAMPLE-RAW.md"],
                "2026-09-23",
                campaigns=(parsed,),
                add_date_for_path=(mod.date_lookup(True) if check else (lambda _path: "2026-09-20")),
            )
            self.assertEqual(data["campaigns"][0]["recorded"], expect_date)  # type: ignore[index]
            self.assertIn(expect_date, mod.render_table(data))

    def test_19_validate_denominator_sets_rejects_mismatch(self) -> None:
        with self.assertRaises(mod.PartitionError) as ctx:
            mod.validate_denominator_sets(["docs/reviews/A.md"], ["docs/reviews/B.md"])
        self.assertIn("denominator", str(ctx.exception))

    def test_20_report_independent_of_ambient_date(self) -> None:
        fake_campaigns = (mod.campaign("example", "example", r"R-EXAMPLE-RAW\.md"),)
        fake_paths = ["docs/reviews/R-EXAMPLE-RAW.md"]

        class EarlierAmbientDate(dt.date):
            @classmethod
            def today(cls) -> dt.date:
                return cls(2026, 9, 22)

        class LaterAmbientDate(dt.date):
            @classmethod
            def today(cls) -> dt.date:
                return cls(2026, 9, 24)

        with mock.patch.object(dt, "date", EarlierAmbientDate):
            earlier = mod.report(
                fake_paths,
                "2026-09-23",
                campaigns=fake_campaigns,
                add_date_for_path=lambda _path: "2026-09-20",
            )
        with mock.patch.object(dt, "date", LaterAmbientDate):
            later = mod.report(
                fake_paths,
                "2026-09-23",
                campaigns=fake_campaigns,
                add_date_for_path=lambda _path: "2026-09-20",
            )
        self.assertEqual(earlier, later)
        self.assertEqual(earlier["observed_date"], "2026-09-23")

    def test_32_readme_missing_route_fails(self) -> None:
        with temp_git_repo(files=_fixture_repo_files(), commit_message="fixture", prefix="review-partition-test-") as repo:
            fixture_readme, _review, _frag, fixture_campaigns = _check_clean_fixture_repo(repo)
            fixture_readme.write_text("no route\n", encoding="utf-8")
            with self.assertRaises(mod.PartitionError) as ctx:
                mod.check_campaigns(fixture_readme, fixture_campaigns, repo)
            self.assertIn("does not route", str(ctx.exception))

    def test_33_dirty_fragment_fails_head_bound_inputs(self) -> None:
        with temp_git_repo(files=_fixture_repo_files(), commit_message="fixture", prefix="review-partition-test-") as repo:
            fixture_readme, _review, fixture_fragment, _campaigns = _check_clean_fixture_repo(repo)
            fixture_fragment.write_text(GOOD_FRAGMENT + "\nedited\n", encoding="utf-8")
            with self.assertRaises(mod.PartitionError) as ctx:
                mod.assert_head_bound_inputs(fixture_readme, repo)
            self.assertIn("HEAD input drift: docs/review-campaigns/example.md", str(ctx.exception))

    def test_34_dirty_readme_fails_head_bound_inputs(self) -> None:
        with temp_git_repo(files=_fixture_repo_files(), commit_message="fixture", prefix="review-partition-test-") as repo:
            fixture_readme, _review, _frag, _campaigns = _check_clean_fixture_repo(repo)
            fixture_readme.write_text("dirty README\n", encoding="utf-8")
            with self.assertRaises(mod.PartitionError) as ctx:
                mod.assert_head_bound_inputs(fixture_readme, repo)
            self.assertIn("HEAD input drift: docs/README.md", str(ctx.exception))

    def test_35_dirty_review_citation_fails_head_bound_inputs(self) -> None:
        with temp_git_repo(files=_fixture_repo_files(), commit_message="fixture", prefix="review-partition-test-") as repo:
            fixture_readme, fixture_review, _frag, _campaigns = _check_clean_fixture_repo(repo)
            fixture_review.write_text("REVISE\n", encoding="utf-8")
            with self.assertRaises(mod.PartitionError) as ctx:
                mod.assert_head_bound_inputs(fixture_readme, repo)
            self.assertIn("HEAD input drift: docs/reviews/R-EXAMPLE-RAW.md", str(ctx.exception))

    def test_36_staged_review_fails_head_bound_inputs(self) -> None:
        with temp_git_repo(files=_fixture_repo_files(), commit_message="fixture", prefix="review-partition-test-") as repo:
            fixture_readme, _review, _frag, _campaigns = _check_clean_fixture_repo(repo)
            staged = write_text(repo, "docs/reviews/R-STAGED-RAW.md", "CONFIRM\n")
            subprocess.run(
                ("git", "add", staged.relative_to(repo).as_posix()),
                cwd=repo,
                check=True,
                capture_output=True,
            )
            with self.assertRaises(mod.PartitionError) as ctx:
                mod.assert_head_bound_inputs(fixture_readme, repo)
            self.assertIn("HEAD input drift: docs/reviews/R-STAGED-RAW.md", str(ctx.exception))


def _bind_fragment_mutant(index: int, key: str, text: str, needle: str) -> None:
    def _test(self: unittest.TestCase) -> None:
        with self.assertRaises(mod.PartitionError) as ctx:
            mod.parse_campaign_fragment(key, text)
        self.assertIn(needle, str(ctx.exception))

    method_name = safe_test_id(index, f"fragment mutant {key}")
    _test.__name__ = method_name
    _test.__doc__ = f"fragment mutant {key}"
    setattr(CheckDocsReviewCampaignPartitionTest, method_name, _test)


for _idx, (_key, _text, _needle) in enumerate(FRAGMENT_MUTANTS, 10):
    _bind_fragment_mutant(_idx, _key, _text, _needle)


def _bind_valid_verdict(index: int, verdict: str) -> None:
    def _test(self: unittest.TestCase) -> None:
        exceptions_campaign = mod.parse_campaign_fragment("example", GOOD_FRAGMENT.replace("`CONFIRM`", "`EXCEPTIONS`"))
        with temp_git_repo(files=_fixture_repo_files(), commit_message="fixture", prefix="review-partition-test-") as repo:
            fixture_readme, fixture_review, _frag, _campaigns = _check_clean_fixture_repo(repo)
            fixture_review.write_text(verdict + "\n", encoding="utf-8")
            mod.check_campaigns(fixture_readme, [exceptions_campaign], repo)

    method_name = safe_test_id(index, f"valid exceptions verdict {index - 20}")
    _test.__name__ = method_name
    _test.__doc__ = f"valid EXCEPTIONS verdict: {verdict}"
    setattr(CheckDocsReviewCampaignPartitionTest, method_name, _test)


for _idx, _verdict in enumerate(VALID_EXCEPTIONS_VERDICTS, 21):
    _bind_valid_verdict(_idx, _verdict)


def _bind_non_verdict(index: int, non_verdict: str) -> None:
    def _test(self: unittest.TestCase) -> None:
        exceptions_campaign = mod.parse_campaign_fragment("example", GOOD_FRAGMENT.replace("`CONFIRM`", "`EXCEPTIONS`"))
        with temp_git_repo(files=_fixture_repo_files(), commit_message="fixture", prefix="review-partition-test-") as repo:
            fixture_readme, fixture_review, _frag, _campaigns = _check_clean_fixture_repo(repo)
            fixture_review.write_text(non_verdict + "\n", encoding="utf-8")
            with self.assertRaises(mod.PartitionError) as ctx:
                mod.check_campaigns(fixture_readme, [exceptions_campaign], repo)
            self.assertIn("does not resolve to a verdict line", str(ctx.exception))

    method_name = safe_test_id(index, f"non verdict rejected {index - 23}")
    _test.__name__ = method_name
    _test.__doc__ = f"non-verdict rejected: {non_verdict!r}"
    setattr(CheckDocsReviewCampaignPartitionTest, method_name, _test)


for _idx, _non_verdict in enumerate(NON_VERDICT_LINES, 24):
    _bind_non_verdict(_idx, _non_verdict)


def _bind_invalid_declaration(index: int, declaration: str) -> None:
    def _test(self: unittest.TestCase) -> None:
        with temp_git_repo(files=_fixture_repo_files(), commit_message="fixture", prefix="review-partition-test-") as repo:
            _readme, fixture_review, _frag, _campaigns = _check_clean_fixture_repo(repo)
            fixture_review.write_text("Failure analysis\n**REVISE**\n", encoding="utf-8")
            with self.assertRaises(mod.PartitionError) as ctx:
                mod.validate_verdict_citation(declaration, "Example campaign", repo)
            msg = str(ctx.exception)
            self.assertTrue("verdict line" in msg or "verdict citation" in msg, msg)

    method_name = safe_test_id(index, f"invalid exceptions declaration {index - 29}")
    _test.__name__ = method_name
    _test.__doc__ = f"invalid EXCEPTIONS declaration: {declaration}"
    setattr(CheckDocsReviewCampaignPartitionTest, method_name, _test)


for _idx, _decl in enumerate(INVALID_EXCEPTIONS_DECLARATIONS, 30):
    _bind_invalid_declaration(_idx, _decl)


if __name__ == "__main__":
    unittest.main()
