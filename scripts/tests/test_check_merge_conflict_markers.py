"""Unittest suite for ``scripts/check_merge_conflict_markers.py``."""

from __future__ import annotations

import subprocess
import sys
import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import SCRIPTS_DIR, ensure_scripts_on_path, safe_test_id, temp_git_repo

ensure_scripts_on_path()

import check_merge_conflict_markers as mod  # noqa: E402

SCRIPT_PATH = str(SCRIPTS_DIR / "check_merge_conflict_markers.py")
TRIPLET = b"<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> main\n"

LINE_CASES: tuple[tuple[str, bytes, list[int]], ...] = (
    ("lf triplet", TRIPLET, [1, 3, 5]),
    ("crlf triplet", TRIPLET.replace(b"\n", b"\r\n"), [1, 3, 5]),
    ("cr triplet", TRIPLET.replace(b"\n", b"\r"), [1, 3, 5]),
    ("unclosed start with divider", b"<<<<<<< HEAD\n=======\n", [1]),
    ("orphan divider before end", b"=======\n>>>>>>> main\n", [2]),
    ("indented or inline delimiters ignored", b"example <<<<<<< HEAD\n=======\n >>>>>>> main\n", []),
    ("four-backtick fence hides nested backtick fence", b"````text\n```\n" + TRIPLET + b"````\n" + TRIPLET, [9, 11, 13]),
    ("three-tilde fence closed by four tildes", b"   ~~~text\n" + TRIPLET + b"   ~~~~\t\n" + TRIPLET, [8, 10, 12]),
    ("backtick in backtick info string does not open fence", b"```bad`info\n" + TRIPLET, [2, 4, 6]),
    ("tab-indented tildes do not open fence", b"\t~~~text\n" + TRIPLET, [2, 4, 6]),
    ("closing fence with trailing text stays fenced", b"~~~~\n" + TRIPLET + b"~~~~ not a close\n" + TRIPLET, []),
)


class MergeConflictMarkersTest(unittest.TestCase):
    def test_12_committed_git_fixture(self) -> None:
        paths = {
            "changed\tline\nname.md": TRIPLET.replace(b"\n", b"\r"),
            "dossier-RAW.md": TRIPLET,
            "docs/reviews/REVIEW-RAW.md": TRIPLET,
            "docs/reviews/REVIEW.md": TRIPLET,
            ".syzygy/governance/contracts/candidates/topic/reviews/REVIEW-RAW.md": TRIPLET,
            ".syzygy/governance/contracts/candidates/topic/reviews/REVIEW.md": TRIPLET,
            "binary": b"\0" + TRIPLET,
            "fenced": b"```diff\n" + TRIPLET + b"```\n",
            ".gitattributes": b"*.md -diff\n",
        }
        with temp_git_repo(
            files=paths,
            links={"symlink": "<<<<<<< HEAD"},
            commit_message="fixture with committed delimiters",
            name="Fixture",
            email="fixture@example.invalid",
            prefix="merge-conflict-fixture-",
        ) as repo:
            commit = mod.git(repo, "rev-parse", "HEAD").strip().decode("ascii")

            # Neither changed tracked files nor new working-tree files can
            # change the population or verdict for the pinned commit.
            (repo / "dossier-RAW.md").write_text("uncorrupted worktree copy\n", encoding="utf-8")
            (repo / "untracked").write_bytes(TRIPLET)
            population, findings = mod.scan(repo, commit)
            conflict_paths = (
                ".syzygy/governance/contracts/candidates/topic/reviews/REVIEW.md",
                "changed\tline\nname.md",
                "docs/reviews/REVIEW.md",
                "dossier-RAW.md",
            )
            expected = [(name, line) for name in conflict_paths for line in (1, 3, 5)]
            self.assertEqual(population, len(paths))
            self.assertEqual(sorted(findings), sorted(expected))

            result = subprocess.run((sys.executable, SCRIPT_PATH), cwd=repo, capture_output=True)
            self.assertEqual(result.returncode, 1)
            self.assertNotIn(TRIPLET.splitlines()[0], result.stderr)
            self.assertIn(b"12 merge conflict delimiters", result.stdout)

            for name in conflict_paths:
                (repo / name).write_text("clean committed text\n", encoding="utf-8")
                mod.git(repo, "add", "--", name)
            mod.git(
                repo,
                "-c",
                "user.name=Fixture",
                "-c",
                "user.email=fixture@example.invalid",
                "-c",
                f"core.hooksPath={repo / 'no-hooks'}",
                "commit",
                "--quiet",
                "--no-gpg-sign",
                "-m",
                "remove the unresolved delimiters",
            )
            result = subprocess.run((sys.executable, SCRIPT_PATH), cwd=repo, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stderr, b"")
            self.assertIn(b"0 merge conflict delimiters", result.stdout)

            clean = mod.git(repo, "rev-parse", "HEAD").strip().decode("ascii")
            mod.git(repo, "checkout", "--detach", "--quiet", commit)
            mod.git(repo, "replace", commit, clean)
            self.assertEqual(
                mod.git(repo, "rev-parse", f"refs/replace/{commit}").strip().decode("ascii"),
                clean,
            )
            result = subprocess.run((sys.executable, SCRIPT_PATH), cwd=repo, capture_output=True)
            self.assertEqual(result.returncode, 1, result.stdout)
            self.assertIn(b"12 merge conflict delimiters", result.stdout)
            self.assertIn(f"at {commit}".encode(), result.stdout)


def _bind_line_case(index: int, label: str, body: bytes, expected: list[int]) -> None:
    def _test(self: unittest.TestCase) -> None:
        self.assertEqual(mod.marker_lines(body), expected)

    method_name = safe_test_id(index, label)
    _test.__name__ = method_name
    _test.__doc__ = label
    setattr(MergeConflictMarkersTest, method_name, _test)


for _idx, (_label, _body, _expected) in enumerate(LINE_CASES, 1):
    _bind_line_case(_idx, _label, _body, _expected)


if __name__ == "__main__":
    unittest.main()
