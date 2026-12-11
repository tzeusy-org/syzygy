"""Unittest suite for ``scripts/check_quotations.py``."""

from __future__ import annotations

import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, git_commit_all, safe_test_id, temp_git_repo, write_text

ensure_scripts_on_path()

import check_quotations as mod  # noqa: E402
from syzygy_gov.gitio import run_git  # noqa: E402

SOURCE = (
    "# Source\n\nline two\n\nThe modules win over this file, always.\n"
    "A *second* sentence that wraps\nacross two lines.\n\n"
    "She said \u201cnothing here is dismissed\u201d.\n"
)
FIXTURE = {
    "a/SOURCE.md": SOURCE,
    "README.md": "Two rules everything else follows from:\n",
    "docs/README.md": "unrelated\n",
}
OLD_SOURCE = "An earlier sentence the amendment replaced.\n"

#: (name, citing text, expected (examined, findings, amended, drift)).
CASES: tuple[tuple[str, str, tuple[int, int, int, int]], ...] = (
    ("loc-paren-quote passes", '`a/SOURCE.md:5` ("The modules win over this file, always.")', (1, 0, 0, 0)),
    (
        "a quotation wrapped across the citing lines is one quotation",
        '`a/SOURCE.md:5` ("The modules win\nover this file, always.")',
        (1, 0, 0, 0),
    ),
    (
        "loc-colon-quote passes across a wrap and emphasis",
        'See `SOURCE.md:6-7`: "a second sentence that wraps across two lines"',
        (1, 0, 0, 0),
    ),
    ("a table-cell separator is a colon form", '| `a/SOURCE.md:5` | "The modules win over this file" |', (1, 0, 0, 0)),
    ("quote-paren-loc passes with an ellipsis gap", '"The modules win … always" (`a/SOURCE.md:5`)', (1, 0, 0, 0)),
    ("a bracketed insertion is a gap", '"The modules [of the package] win over this file" (`a/SOURCE.md:5`)', (1, 0, 0, 0)),
    ("nested quote characters fold", "`a/SOURCE.md:9` reads \"She said 'nothing here is dismissed'.\"", (1, 0, 0, 0)),
    ("a changed word is a finding", '`a/SOURCE.md:5` ("The modules lose to this file, always.")', (1, 1, 0, 0)),
    ("fragments out of order are a finding", '"always … The modules win" (`a/SOURCE.md:5`)', (1, 1, 0, 0)),
    ("the wrong line is drift, not a finding", '`a/SOURCE.md:1` ("The modules win over this file")', (1, 0, 0, 1)),
    (
        "a sentence an earlier revision carried is amended, not a finding",
        '`a/SOURCE.md:3` ("An earlier sentence the amendment replaced")',
        (1, 0, 1, 0),
    ),
    ("an ambiguous basename passes on any candidate", '`README.md:1` says "Two rules everything else follows from:"', (1, 0, 0, 0)),
    ("a fenced example is not a quotation", '```\n`a/SOURCE.md:5` ("not in the source at all")\n```', (0, 0, 0, 0)),
    ("an unresolved locator is skipped, not failed", '`nowhere/MISSING.md:3` ("anything at all here")', (0, 0, 0, 0)),
)


def _fake_revisions(path: str) -> list[tuple[str, str]]:
    return [("c0ffee1", OLD_SOURCE)] if path == "a/SOURCE.md" else []


class CheckQuotationsTest(unittest.TestCase):
    def test_15_verbatim_records_are_counted_never_failed(self) -> None:
        corpus = dict(FIXTURE)
        corpus["docs/reviews/R-X-RAW.md"] = '`a/SOURCE.md:5` ("not there")\n'
        corpus["x/round-2026-08c/NOTE.md"] = '`a/SOURCE.md:5` ("not there")\n'
        res = mod.check(corpus, revisions=_fake_revisions, recorded=())
        self.assertEqual(res.findings, [])
        self.assertEqual(dict(res.excluded_misses), {"raw review": 1, "round directory": 1})

    def test_16_every_md_file_scanned_or_counted_in_one_excluded_class(self) -> None:
        corpus = dict(FIXTURE)
        corpus["docs/reviews/R-X-RAW.md"] = '`a/SOURCE.md:5` ("not there")\n'
        corpus["x/round-2026-08c/NOTE.md"] = '`a/SOURCE.md:5` ("not there")\n'
        res = mod.check(corpus, revisions=_fake_revisions, recorded=())
        self.assertEqual((res.scanned, dict(res.excluded_files)), (3, {"raw review": 1, "round directory": 1}))

    def test_17_raw_md_outside_raw_review_homes_is_not_exempt(self) -> None:
        corpus = dict(FIXTURE)
        corpus["docs/evidence/x/REVIEW-RAW.md"] = '`a/SOURCE.md:5` ("not there")\n'
        res = mod.check(corpus, revisions=_fake_revisions, recorded=())
        self.assertEqual((len(res.findings), dict(res.excluded_files)), (1, {}))

    def test_18_recorded_finding_is_printed_not_failed(self) -> None:
        wrong = '`a/SOURCE.md:5` ("The modules lose to this file")\n'
        entry = ("docs/CITER.md", "The modules lose", "fixture")
        res = mod.check(dict(FIXTURE, **{"docs/CITER.md": wrong}), revisions=_fake_revisions, recorded=(entry,))
        self.assertEqual((len(res.findings), len(res.recorded)), (0, 1))

    def test_19_recorded_entry_with_no_finding_fails(self) -> None:
        entry = ("docs/CITER.md", "The modules lose", "fixture")
        res = mod.check(dict(FIXTURE, **{"docs/CITER.md": "no quotation\n"}), revisions=_fake_revisions, recorded=(entry,))
        self.assertEqual(len(res.findings), 1)

    def test_20_git_history_across_rename_one_amended_one_finding(self) -> None:
        kept = "".join(f"Unchanged line {i} of the source.\n" for i in range(12))
        current = kept + "The sentence that replaced it.\n"
        with temp_git_repo(files={"OLD.md": kept + OLD_SOURCE}, commit_message="one", prefix="quotations-test-") as repo:
            run_git(repo, "mv", "OLD.md", "NEW.md", check=True)
            write_text(repo, "NEW.md", current)
            git_commit_all(repo, "two")
            corpus = {
                "NEW.md": current,
                "CITER.md": (
                    '`NEW.md:13` ("An earlier sentence the amendment replaced")\n'
                    '`NEW.md:13` ("A sentence no revision ever carried")\n'
                ),
            }
            res = mod.check(corpus, revisions=mod.git_history(str(repo)), recorded=())
            self.assertEqual((len(res.findings), len(res.amended)), (1, 1))


def _bind_case(index: int, name: str, text: str, want: tuple[int, int, int, int]) -> None:
    def _test(self: unittest.TestCase) -> None:
        corpus = dict(FIXTURE, **{"docs/CITER.md": text + "\n"})
        res = mod.check(corpus, revisions=_fake_revisions, recorded=())
        got = (sum(res.examined.values()), len(res.findings), len(res.amended), len(res.drift))
        self.assertEqual(got, want)

    method_name = safe_test_id(index, name)
    _test.__name__ = method_name
    _test.__doc__ = name
    setattr(CheckQuotationsTest, method_name, _test)


for _idx, (_name, _text, _want) in enumerate(CASES, 1):
    _bind_case(_idx, _name, _text, _want)


if __name__ == "__main__":
    unittest.main()
