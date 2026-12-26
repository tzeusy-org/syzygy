"""The gate and the landing command, on small synthetic repositories (CC-LAND-1 to CC-LAND-5).

Each test makes its own remote and clone under a temporary directory. The gate they land
through is a stub committed to the synthetic repository, so these tests check the landing
rules without running Syzygy's own checks. Nothing here asserts how long anything takes.
"""

from __future__ import annotations

import base64
import contextlib
import hashlib
import io
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest import mock

SCRIPTS = pathlib.Path(__file__).resolve().parents[1]
PACKAGE = SCRIPTS / "agentic_ci"
sys.path.insert(0, str(PACKAGE))

import common  # noqa: E402
import gate  # noqa: E402
import land  # noqa: E402
import lint  # noqa: E402
import watch  # noqa: E402

GIT_ENV = {
    **common.isolated_git_env(),
    "GIT_AUTHOR_NAME": "fixture", "GIT_AUTHOR_EMAIL": "f@example.invalid",
    "GIT_COMMITTER_NAME": "fixture", "GIT_COMMITTER_EMAIL": "f@example.invalid",
}

# A stand-in gate. Files in the judged tree choose what it does; every judged commit is recorded beside the marker store.
STUB_GATE = '''
import json, pathlib, subprocess, sys
commit = sys.argv[-1]
def git(*args, check=True):
    return subprocess.run(["git", *args], capture_output=True, text=True, check=check).stdout.strip()
common = pathlib.Path(git("rev-parse", "--path-format=absolute", "--git-common-dir"))
tree = git("rev-parse", commit + "^{tree}")
with open(common / "judged.log", "a") as log:
    log.write(commit + "\\n")
(common / "arguments.json").write_text(json.dumps(sys.argv[1:-1]))
if "--tags" in sys.argv:
    (common / "tags-given.json").write_text(pathlib.Path(sys.argv[sys.argv.index("--tags") + 1]).read_text())
names = git("ls-tree", "--name-only", commit).split()
hook = common / "during-gate"
if hook.exists():
    subprocess.run([sys.executable, str(hook)], check=True)
if "FAIL" in names:
    sys.exit(1)
if "HOST" in names:
    sys.exit(2)
if "NOOP" not in names:
    marker = common / "agentic-ci" / "gate-pass" / (tree + ".json")
    marker.parent.mkdir(parents=True, exist_ok=True)
    marker.write_text(json.dumps({"verdict": "pass", "tree": tree}))
'''

REVIEWED = "Review: 1 round(s) — looked at it"


class Fixture(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory(prefix="agentic-ci-")
        self.addCleanup(directory.cleanup)
        self.base = pathlib.Path(directory.name)
        self.remote = self.base / "remote.git"
        self.clone = self.base / "clone"
        self.git(self.base, "init", "--quiet", "--bare", "--initial-branch=main", str(self.remote))
        self.git(self.base, "init", "--quiet", "--initial-branch=main", str(self.clone))
        self.git(self.clone, "remote", "add", "origin", str(self.remote))
        self.git(self.clone, "config", "user.name", "fixture")
        self.git(self.clone, "config", "user.email", "f@example.invalid")
        self.write({"a.txt": "one\n", "scripts/agentic_ci/gate.py": STUB_GATE})
        self.commit("base")
        self.git(self.clone, "push", "--quiet", "origin", "main")
        self.git(self.clone, "checkout", "--quiet", "-b", "work")
        environment = mock.patch.dict(os.environ, {**GIT_ENV, "PATH": os.environ["PATH"]})
        environment.start()
        self.addCleanup(environment.stop)

    def git(self, cwd: pathlib.Path, *args: str) -> str:
        done = subprocess.run(["git", "-C", str(cwd), *args], env=GIT_ENV, capture_output=True, text=True, check=False)
        self.assertEqual(done.returncode, 0, done.stderr)
        return done.stdout.strip()

    def write(self, files: dict[str, str], root: pathlib.Path | None = None) -> None:
        for name, text in files.items():
            path = (root or self.clone) / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")

    def commit(self, subject: str, *trailers: str, root: pathlib.Path | None = None) -> str:
        self.git(root or self.clone, "add", "-A")
        self.git(root or self.clone, "commit", "--quiet", "-m", subject, *(["-m", "\n".join(trailers)] if trailers else []))
        return self.git(root or self.clone, "rev-parse", "HEAD")

    def change(self, files: dict[str, str], *trailers: str, subject: str = "change") -> str:
        self.write(files)
        return self.commit(subject, *(trailers or (REVIEWED,)))

    def land(self, *args: str, cwd: pathlib.Path | None = None) -> tuple[int, str]:
        done = subprocess.run(
            [sys.executable, "-B", str(PACKAGE / "land.py"), *args], cwd=cwd or self.clone,
            env=dict(os.environ), capture_output=True, text=True, check=False,
        )
        return done.returncode, done.stdout + done.stderr

    def landed(self) -> str:
        return self.git(self.remote, "rev-parse", "main")

    def judged(self) -> list[str]:
        log = self.clone / ".git/judged.log"
        return log.read_text(encoding="utf-8").split() if log.exists() else []

    def move_main(self, files: dict[str, str]) -> str:
        """Another developer's landing, from a second clone."""
        other = self.base / "other"
        shutil.rmtree(other, ignore_errors=True)
        self.git(self.base, "clone", "--quiet", str(self.remote), str(other))
        self.write(files, other)
        commit = self.commit("elsewhere", root=other)
        self.git(other, "push", "--quiet", "origin", "main")
        return commit

    def refused(self, *expected: str, code: int = 1) -> str:
        """Land, expecting a refusal that changes neither main, the branch nor the worktree."""
        before = (self.landed(), self.git(self.clone, "rev-parse", "HEAD"), self.git(self.clone, "status", "--porcelain"))
        status, output = self.land()
        self.assertEqual(status, code, output)
        for text in expected:
            self.assertIn(text, output)
        after = (self.landed(), self.git(self.clone, "rev-parse", "HEAD"), self.git(self.clone, "status", "--porcelain"))
        self.assertEqual(before, after)
        return output


class LandPreflight(Fixture):
    """CC-LAND-4: what land refuses before it does anything."""

    def test_refuses_main_and_a_detached_head(self) -> None:
        self.git(self.clone, "checkout", "--quiet", "main")
        self.refused("not from main")
        self.git(self.clone, "checkout", "--quiet", "--detach")
        self.refused("HEAD is detached")
        self.assertEqual(self.judged(), [])

    def test_refuses_uncommitted_and_untracked_files_even_when_config_hides_them(self) -> None:
        self.change({"b.txt": "b\n"})
        self.write({"a.txt": "edited\n"})
        self.refused("uncommitted or untracked", "a.txt")
        self.git(self.clone, "checkout", "--", "a.txt")
        self.git(self.clone, "config", "status.showUntrackedFiles", "no")
        self.write({"stray.txt": "x\n"})
        status, output = self.land()
        self.assertEqual(status, 1, output)
        self.assertIn("stray.txt", output)
        self.assertEqual(self.judged(), [])

    def test_ignores_variables_that_point_git_elsewhere(self) -> None:
        self.change({"b.txt": "b\n"})
        with mock.patch.dict(os.environ, {"GIT_DIR": "/nonexistent", "GIT_WORK_TREE": "/nonexistent", "GIT_INDEX_FILE": "/nonexistent/index"}):
            status, output = self.land()
        self.assertEqual(status, 0, output)

    def test_refuses_when_there_is_nothing_to_land(self) -> None:
        self.refused("trailer")
        tip = self.change({"b.txt": "b\n"})
        self.git(self.clone, "push", "--quiet", "origin", f"{tip}:main")
        self.refused("nothing to land")


class LandTrailers(Fixture):
    """CC-LAND-5: what the tip commit must record."""

    def test_requires_one_well_formed_review_trailer(self) -> None:
        for trailer in ("Note: x", "Review: none", "Review: yes", "Review: 0 round(s) — x", "Review: 2 rounds"):
            with self.subTest(trailer):
                self.change({"b.txt": trailer}, trailer)
                self.refused("exactly one trailer")
        self.change({"b.txt": "two"}, REVIEWED, "Review: none — also")
        self.refused("exactly one trailer")
        self.assertEqual(self.judged(), [])

    def test_accepts_no_review_for_an_ordinary_change(self) -> None:
        self.change({"b.txt": "b\n"}, "Review: none — wording only")
        status, output = self.land()
        self.assertEqual(status, 0, output)

    def test_refuses_no_review_for_the_tooling_and_for_a_removed_or_moved_test(self) -> None:
        self.change({"vitest.config.ts": "x\n"}, "Review: none — small")
        self.refused("vitest.config.ts")
        self.git(self.clone, "reset", "--quiet", "--hard", "main")
        self.change({"src/a.test.ts": "x\n"}, "Review: none — a new test")
        self.assertEqual(self.land()[0], 0)
        self.git(self.clone, "mv", "src/a.test.ts", "src/b.test.ts")
        self.commit("move it", "Review: none — a move")
        self.refused("src/a.test.ts")

    def test_every_script_the_gate_runs_needs_a_review(self) -> None:
        manifest = json.loads((PACKAGE / "checks.json").read_text(encoding="utf-8"))
        named = {part for phase in manifest["phases"] for check in phase for part in check["run"] if "/" in part}
        self.assertGreater(len(named), 3)
        for path in (
            *named, "ci-selection.ts", "read-census-canaries.ts", "package-lock.json", "package.json", "packages/a/tsconfig.json", "vitest.tiers.ts",
            "packages/cap1-system/vitest.config.ts", "scripts/check_read_census.mjs", ".github/workflows/watch-main.yml",
        ):
            self.assertTrue(land.HIGH_RISK.match(path), path)
        for path in ("docs/scripts/x.md", "apps/a/src/package.json.ts", "README.md"):
            self.assertFalse(land.HIGH_RISK.match(path), path)

    def test_a_requirement_without_an_identifier_counts_by_its_title(self) -> None:
        spec = "openspec/changes/x/specs/y/spec.md"
        self.change({spec: "### Requirement: Later work stays visible\n"})
        self.refused("Scope-Review", "Later work stays visible")
        self.git(self.clone, "commit", "--quiet", "--amend", "-m", "add", "-m", f"{REVIEWED}\nScope-Review: checked")
        self.assertEqual(self.land()[0], 0)
        self.change({spec: "\n"})
        self.refused("Removes-Requirements", "Later work stays visible")
        self.git(self.clone, "commit", "--quiet", "--amend", "-m", "drop", "-m", f"{REVIEWED}\nRemoves-Requirements: Later work stays visible")
        self.assertEqual(self.land()[0], 0)

    def test_trailers_are_checked_again_on_the_integrated_commit(self) -> None:
        # The branch removes what main adds only after the branch was made: visible on the candidate alone.
        with mock.patch.object(land, "run_gate"), mock.patch.object(land, "push", return_value=True), contextlib.chdir(self.clone):
            self.change({"b.txt": "b\n"})
            seen: list[tuple[str, str]] = []
            with mock.patch.object(land, "check_trailers", side_effect=lambda _r, _m, base, tip: seen.append((base, tip))):
                elsewhere = self.move_main({"c.txt": "c\n"})
                with contextlib.redirect_stdout(io.StringIO()):
                    land.main([])
        self.assertEqual(len(seen), 2)
        self.assertEqual(seen[1][0], elsewhere)
        self.assertEqual(self.git(self.clone, "rev-parse", f"{seen[1][1]}^"), elsewhere)

    def test_requirements_added_and_removed_must_be_declared(self) -> None:
        spec = "openspec/specs/x/spec.md"
        self.change({spec: "### Requirement: XX-REQ-001 one\n### Requirement: XX-REQ-002 two\n"})
        self.refused("Scope-Review", "XX-REQ-001, XX-REQ-002")
        self.git(self.clone, "commit", "--quiet", "--amend", "-m", "add", "-m", f"{REVIEWED}\nScope-Review: checked for overlap")
        self.assertEqual(self.land()[0], 0)
        self.change({spec: "### Requirement: XX-REQ-001 one\n"})
        self.refused("Removes-Requirements", "XX-REQ-002")
        self.git(self.clone, "commit", "--quiet", "--amend", "-m", "drop", "-m", f"{REVIEWED}\nRemoves-Requirements: XX-REQ-001")
        self.refused("does not remove: XX-REQ-001")
        self.git(self.clone, "commit", "--quiet", "--amend", "-m", "drop", "-m", f"{REVIEWED}\nRemoves-Requirements: XX-REQ-002")
        self.assertEqual(self.land()[0], 0)


class LandRoute(Fixture):
    """CC-LAND-4: one judged commit, on top of the latest main."""

    def test_squashes_the_branch_and_pushes_exactly_the_judged_commit(self) -> None:
        self.change({"b.txt": "b\n"}, "Note: first", subject="first step")
        self.change({"c.txt": "c\n"}, REVIEWED, "Co-Authored-By: A <a@example.invalid>", subject="the change")
        elsewhere = self.move_main({"d.txt": "d\n"})
        status, output = self.land()
        self.assertEqual(status, 0, output)
        landed = self.landed()
        self.assertEqual(self.judged(), [landed])
        self.assertEqual(self.git(self.remote, "rev-list", "--parents", "-1", "main"), f"{landed} {elsewhere}")
        self.assertEqual(self.git(self.remote, "ls-tree", "--name-only", "main").split(), ["a.txt", "b.txt", "c.txt", "d.txt", "scripts"])
        message = self.git(self.remote, "log", "-1", "--format=%B", "main")
        self.assertTrue(message.startswith("the change\n"))
        self.assertIn("- first step", message)
        repo = common.Repo(self.clone)
        self.assertEqual(land.trailers(repo, message), {"review": ["1 round(s) — looked at it"], "co-authored-by": ["A <a@example.invalid>"]})
        self.assertEqual(self.git(self.clone, "rev-parse", "HEAD"), landed)
        self.assertEqual(self.git(self.clone, "status", "--porcelain"), "")

    def test_a_conflict_names_the_file_and_changes_nothing(self) -> None:
        self.change({"a.txt": "mine\n"})
        self.move_main({"a.txt": "theirs\n"})
        self.refused("conflicts with main in a.txt")
        self.assertEqual(self.judged(), [])

    def test_a_failed_a_host_and_a_no_op_gate_push_nothing(self) -> None:
        for name, code, text in (("FAIL", 1, "the gate failed"), ("HOST", 2, "could not judge"), ("NOOP", 1, "left no pass marker")):
            with self.subTest(name):
                self.git(self.clone, "reset", "--quiet", "--hard", "main")
                self.change({name: name})
                self.refused(text, code=code)

    def test_starts_again_when_main_moves_during_the_gate(self) -> None:
        self.change({"b.txt": "b\n"})
        hook = self.clone / ".git/during-gate"
        hook.write_text(self.pushes_once(hook), encoding="utf-8")
        status, output = self.land()
        self.assertEqual(status, 0, output)
        self.assertIn("starting again", output)
        self.assertEqual(len(self.judged()), 2)
        self.assertEqual(self.judged()[-1], self.landed())
        self.assertIn("moved.txt", self.git(self.remote, "ls-tree", "--name-only", "main"))

    def pushes_once(self, hook: pathlib.Path) -> str:
        """A script that lands a commit from elsewhere, then removes itself."""
        other = self.base / "racer"
        return (
            "import pathlib, subprocess\n"
            f"other = {str(other)!r}\n"
            f"git = lambda *a: subprocess.run(['git', *a], check=True, env={GIT_ENV!r})\n"
            f"git('clone', '--quiet', {str(self.remote)!r}, other)\n"
            "pathlib.Path(other, 'moved.txt').write_text('x')\n"
            "git('-C', other, 'add', '-A')\ngit('-C', other, 'commit', '--quiet', '-m', 'race')\n"
            "git('-C', other, 'push', '--quiet', 'origin', 'main')\n"
            f"pathlib.Path({str(hook)!r}).unlink()\n"
        )

    def test_gives_up_after_the_bound_when_main_keeps_moving(self) -> None:
        self.change({"b.txt": "b\n"})
        with mock.patch.object(land, "run_gate"), mock.patch.object(land, "push", return_value=False) as pushed:
            with contextlib.chdir(self.clone), contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaisesRegex(common.RepositoryFailure, "each of 5 attempts"):
                    land.main([])
        self.assertEqual(pushed.call_count, land.ATTEMPTS)

    def test_a_push_refused_while_main_stood_still_is_an_error(self) -> None:
        self.change({"b.txt": "b\n"})
        hook = self.remote / "hooks/pre-receive"
        hook.parent.mkdir(exist_ok=True)
        hook.write_text("#!/bin/sh\necho no thanks >&2\nexit 1\n", encoding="utf-8")
        hook.chmod(0o755)
        self.refused("refused the push although main did not move", "no thanks")
        self.assertEqual(len(self.judged()), 1)

    def test_a_push_whose_answer_was_lost_still_counts_as_landed(self) -> None:
        self.change({"b.txt": "b\n"})
        real = common.run_git

        def cut_off(cwd, *args, **kwargs):  # type: ignore[no-untyped-def]
            done = real(cwd, *args, **kwargs)
            return subprocess.CompletedProcess(done.args, 128, b"", b"connection reset") if args[0] == "push" else done

        with mock.patch.object(common, "run_git", cut_off), contextlib.chdir(self.clone), contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(land.main([]), 0)
        self.assertIn(f"LANDED {self.landed()}", output.getvalue())
        self.assertEqual(len(self.judged()), 1)

    def test_a_push_that_went_to_another_repository_is_an_error(self) -> None:
        fork = self.base / "fork.git"
        self.git(self.base, "clone", "--quiet", "--bare", str(self.remote), str(fork))
        self.change({"b.txt": "b\n"})
        self.git(self.clone, "config", "remote.origin.pushurl", str(fork))
        self.refused("is not on main of origin")

    def test_only_the_commit_is_pushed_and_only_published_tags_are_judged(self) -> None:
        self.git(self.clone, "tag", "published", "main")
        self.git(self.clone, "push", "--quiet", "origin", "published")
        self.change({"b.txt": "b\n"})
        self.git(self.clone, "tag", "-a", "private", "-m", "x", "main")
        self.git(self.clone, "config", "push.followTags", "true")
        status, output = self.land()
        self.assertEqual(status, 0, output)
        self.assertIn("private", output)
        self.assertEqual(self.git(self.remote, "tag"), "published")
        self.assertEqual(list(json.loads((self.clone / ".git/tags-given.json").read_text(encoding="utf-8"))), ["published"])

    def test_a_branch_that_cannot_move_does_not_hide_the_landing(self) -> None:
        tip = self.change({"b.txt": "b\n"})
        (self.clone / ".git/during-gate").write_text(f"open({str(self.clone / '.git/index.lock')!r}, 'w').close()\n", encoding="utf-8")
        status, output = self.land()
        self.assertEqual(status, 0, output)
        self.assertIn(f"LANDED {self.landed()}", output)
        self.assertEqual(self.git(self.clone, "rev-parse", "HEAD"), tip)

    def test_an_ignored_file_that_main_now_tracks_is_not_overwritten(self) -> None:
        self.write({".git/info/exclude": "local.txt\n", "local.txt": "mine\n"})
        tip = self.change({"b.txt": "b\n"})
        self.move_main({"local.txt": "theirs\n"})
        status, output = self.land()
        self.assertEqual(status, 0, output)
        self.assertIn("local.txt exists here untracked", output)
        self.assertEqual((self.clone / "local.txt").read_text(encoding="utf-8"), "mine\n")
        self.assertEqual(self.git(self.clone, "rev-parse", "HEAD"), tip)

    def test_work_added_during_the_gate_is_kept(self) -> None:
        tip = self.change({"b.txt": "b\n"})
        hook = self.clone / ".git/during-gate"
        hook.write_text(
            "import pathlib, subprocess\n"
            f"pathlib.Path({str(self.clone / 'late.txt')!r}).write_text('late')\n"
            f"for a in (['add', '-A'], ['commit', '--quiet', '-m', 'late']): subprocess.run(['git', '-C', {str(self.clone)!r}, *a], check=True, env={GIT_ENV!r})\n",
            encoding="utf-8",
        )
        status, output = self.land()
        self.assertEqual(status, 0, output)
        self.assertEqual(self.git(self.clone, "log", "-1", "--format=%s"), "late")
        self.assertIn(f"git rebase --onto {self.landed()} {tip} work", output)
        self.assertNotIn("late.txt", self.git(self.remote, "ls-tree", "--name-only", "main"))

    def test_landings_from_two_worktrees_of_one_clone_both_arrive(self) -> None:
        self.change({"b.txt": "b\n"})
        second = self.base / "second"
        self.git(self.clone, "worktree", "add", "--quiet", "-b", "other-work", str(second), "main")
        self.write({"c.txt": "c\n"}, second)
        self.commit("other change", REVIEWED, root=second)
        results: list[tuple[int, str]] = []
        threads = [threading.Thread(target=lambda where=where: results.append(self.land(cwd=where))) for where in (self.clone, second)]
        with common.exclusive_lock(common.Repo(self.clone).store / "land.lock", "nobody"):
            for thread in threads:
                thread.start()
            self.assertEqual(self.judged(), [])  # neither may gate while the lock is held
        for thread in threads:
            thread.join()
        self.assertEqual([code for code, _ in results], [0, 0], results)
        # The lock made them queue, so neither gated a commit that the other then made stale.
        self.assertEqual(len(self.judged()), 2)
        self.assertEqual(self.git(self.remote, "rev-list", "--count", "main"), "3")

    def test_a_dry_run_gates_but_does_not_push(self) -> None:
        self.change({"b.txt": "b\n"})
        before = self.landed()
        status, output = self.land("--dry-run")
        self.assertEqual((status, self.landed()), (0, before), output)
        self.assertEqual(len(self.judged()), 1)


class Watch(Fixture):
    """CC-LAND-7: main is judged again, and only what is wrong with main is reported."""

    def watch(self, *args: str) -> tuple[int, str, str | None]:
        report = self.base / "report.md"
        report.unlink(missing_ok=True)
        done = subprocess.run(
            [sys.executable, "-B", str(PACKAGE / "watch.py"), "--report", str(report), *args], cwd=self.clone,
            env=dict(os.environ), capture_output=True, text=True, check=False,
        )
        return done.returncode, done.stdout + done.stderr, report.read_text(encoding="utf-8") if report.exists() else None

    def test_passes_a_good_head_that_descends_from_the_last_seen(self) -> None:
        base = self.landed()
        head = self.change({"b.txt": "b\n"})
        for last in ([], ["--last-seen", base], ["--last-seen", head], ["--last-seen", ""]):
            self.assertEqual(self.watch(*last)[::2], (0, None), last)
        self.assertEqual(set(self.judged()), {head})

    def test_judges_cold(self) -> None:
        self.change({"b.txt": "b\n"})
        self.assertEqual(self.watch()[0], 0)
        self.assertIn("--no-reuse", json.loads((self.clone / ".git/arguments.json").read_text(encoding="utf-8")))

    def test_a_gate_that_leaves_no_marker_is_reported_even_beside_an_old_pass(self) -> None:
        head = self.change({"NOOP": "x"})
        common.write_atomically(common.marker_path(common.Repo(self.clone), self.git(self.clone, "rev-parse", f"{head}^{{tree}}")), json.dumps(
            {"verdict": "pass", "tree": self.git(self.clone, "rev-parse", f"{head}^{{tree}}")}))
        status, _, report = self.watch()
        self.assertEqual(status, 1)
        self.assertIn("left no pass marker", report or "")

    def test_a_head_without_a_gate_is_reported(self) -> None:
        self.git(self.clone, "rm", "--quiet", "-r", "scripts")
        self.commit("remove it", REVIEWED)
        status, _, report = self.watch()
        self.assertEqual(status, 1)
        self.assertIn("it has no gate to run", report or "")

    def test_reports_commits_that_land_would_not_have_pushed(self) -> None:
        base = self.landed()
        good = self.change({"b.txt": "b\n"})
        self.assertEqual(self.watch("--last-seen", base)[0], 0)
        bare = self.commit("no trailer at all") if self.write({"c.txt": "c\n"}) is None else ""
        self.git(self.clone, "checkout", "--quiet", "-b", "side", good)
        self.change({"d.txt": "d\n"})
        self.git(self.clone, "checkout", "--quiet", "work")
        self.git(self.clone, "merge", "--quiet", "--no-ff", "-m", "merge", "-m", REVIEWED, "side")
        merge = self.git(self.clone, "rev-parse", "HEAD")
        status, _, report = self.watch("--last-seen", good)
        self.assertEqual(status, 1)
        self.assertIn(f"`{bare}` went around `land`", report or "")
        self.assertIn(f"`{merge}` has 2 parents", report or "")

    def test_commits_of_the_earlier_route_are_not_reported(self) -> None:
        old = self.change({watch.EARLIER_ROUTE: "x\n"})
        self.write({"b.txt": "b\n"})
        self.commit("by pull request")
        self.git(self.clone, "rm", "--quiet", watch.EARLIER_ROUTE)
        self.commit("the cutover")
        self.assertEqual(self.watch("--last-seen", old)[::2], (0, None))
        self.write({"c.txt": "c\n"})
        self.commit("around land")
        self.assertEqual(self.watch("--last-seen", old)[0], 1)

    def test_a_long_log_still_fits_an_issue(self) -> None:
        self.change({"scripts/agentic_ci/gate.py": "import sys\nprint('x' * 200000)\nsys.exit(1)\n"})
        self.assertLess(len(self.watch()[2] or ""), 60_000)

    def test_reports_a_failing_gate(self) -> None:
        head = self.change({"FAIL": "x"})
        status, _, report = self.watch()
        self.assertEqual(status, 1)
        self.assertIn(f"The gate fails on `{head}`", report or "")

    def test_a_host_failure_makes_no_report(self) -> None:
        self.change({"HOST": "x"})
        self.assertEqual(self.watch()[::2], (2, None))

    def test_reports_a_rewritten_history_even_when_the_host_cannot_judge(self) -> None:
        first = self.change({"b.txt": "b\n"})
        self.git(self.clone, "reset", "--quiet", "--hard", "main")
        self.change({"HOST": "x"})
        for last in (first, "0" * 39 + "1"):  # present but not an ancestor, and absent
            status, _, report = self.watch("--last-seen", last)
            self.assertEqual(status, 1)
            self.assertIn(f"does not descend from `{last}`", report or "")

    def test_a_shallow_clone_cannot_judge(self) -> None:
        shallow = self.base / "shallow"
        self.git(self.base, "clone", "--quiet", "--depth=1", self.remote.as_uri(), str(shallow))
        with contextlib.chdir(shallow), self.assertRaisesRegex(common.HostFailure, "shallow"):
            watch.main([])

    def test_a_crash_is_no_verdict_about_the_commit(self) -> None:
        def crash(_: list[str]) -> int:
            raise OSError("disk")

        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit) as stopped:
            common.exit_with(crash)
        self.assertEqual(stopped.exception.code, common.EXIT_HOST)


class GateSnapshot(Fixture):
    """CC-LAND-2: the gate sees the commit and nothing of the caller."""

    def test_holds_only_the_commit_its_history_and_tags(self) -> None:
        self.git(self.clone, "tag", "v1")
        commit = self.change({"b.txt": "b\n", ".gitattributes": "*.txt filter=evil export-subst\n"})
        self.git(self.clone, "config", "filter.evil.smudge", "echo changed")
        self.git(self.clone, "config", "core.autocrlf", "true")
        self.git(self.clone, "replace", commit, self.git(self.clone, "rev-parse", "main"))
        self.write({"untracked.txt": "x\n"})
        target = self.base / "snapshot"
        gate.make_snapshot(common.Repo(self.clone), commit, target, {"v1": self.landed()})
        self.assertEqual((target / "b.txt").read_bytes(), b"b\n")
        self.assertFalse((target / "untracked.txt").exists())
        self.assertEqual(self.git(target, "for-each-ref", "--format=%(refname)"), "refs/tags/v1")
        self.assertEqual(self.git(target, "rev-parse", "HEAD"), commit)
        self.assertEqual(self.git(target, "rev-list", "--count", "HEAD"), "2")
        self.assertNotIn("evil", (target / ".git/config").read_text(encoding="utf-8"))
        self.assertEqual(self.git(target, "remote"), "")

    def test_refuses_a_submodule(self) -> None:
        self.git(self.clone, "update-index", "--add", "--cacheinfo", f"160000,{self.landed()},module")
        self.git(self.clone, "commit", "--quiet", "-m", "module")
        with self.assertRaisesRegex(common.RepositoryFailure, "submodules.*module"):
            gate.refuse_submodules(common.Repo(self.clone), "HEAD")

    def test_runs_the_judged_commits_own_gate(self) -> None:
        tip = self.change({"scripts/agentic_ci/gate.py": STUB_GATE + "print('new gate')\n"})
        repo = common.Repo(self.clone)
        for commit, expected in ((tip, True), ("main", False)):
            with tempfile.TemporaryDirectory(dir=self.base) as directory:
                text = (common.extract_package(repo, commit, pathlib.Path(directory)) / "gate.py").read_text(encoding="utf-8")
            self.assertEqual("new gate" in text, expected)

    def test_the_same_tree_with_another_history_or_message_is_judged_again(self) -> None:
        repo = common.Repo(self.clone)
        tip = self.change({"b.txt": "b\n"})
        tree, base = repo.tree(tip), self.landed()
        amended = self.git(self.clone, "commit-tree", tree, "-p", base, "-m", "other words")
        rebased = self.git(self.clone, "commit-tree", tree, "-p", tip, "-m", "change", "-m", REVIEWED)
        same = self.git(self.clone, "commit-tree", tree, "-p", base, "-m", "change", "-m", REVIEWED)
        before = gate.pass_context(repo, tip, {}, {})
        self.assertNotEqual(before, gate.pass_context(repo, amended, {}, {}))
        self.assertNotEqual(before, gate.pass_context(repo, rebased, {}, {}))
        self.assertEqual(before, gate.pass_context(repo, same, {}, {}))
        self.assertNotEqual(before, gate.pass_context(repo, tip, {"node": gate.Tool(self.base, "v")}, {}))
        self.assertNotEqual(before, gate.pass_context(repo, tip, {}, {"v9": tip}))

    def test_a_marker_counts_only_for_its_own_tree(self) -> None:
        repo = common.Repo(self.clone)
        path = common.marker_path(repo, "abc")
        for text, valid in (
            ('{"verdict": "pass", "tree": "abc"}', True), ('{"verdict": "pass", "tree": "other"}', False),
            ('{"verdict": "fail", "tree": "abc"}', False), ("{", False), ("[]", False),
        ):
            common.write_atomically(path, text)
            self.assertEqual(common.read_marker(repo, "abc") is not None, valid, text)


class GateRules(unittest.TestCase):
    """CC-LAND-2 and CC-LAND-3: tools, archives, summaries and the check list."""

    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory(prefix="agentic-ci-")
        self.addCleanup(directory.cleanup)
        self.base = pathlib.Path(directory.name)

    def test_a_missing_or_different_tool_is_the_hosts_fault(self) -> None:
        tool = self.base / "tool"
        tool.write_text("#!/bin/sh\necho tool 1.2\n", encoding="utf-8")
        tool.chmod(0o755)
        wanted = {"find": [str(tool)], "probe": ["--version"], "version": r"tool 1\.2"}
        self.assertEqual(gate.resolve_tools({"tools": {"tool": wanted}})["tool"].version, "tool 1.2")
        with self.assertRaisesRegex(common.HostFailure, "found .*tool 1.2"):
            gate.resolve_tools({"tools": {"tool": {**wanted, "version": r"tool 1\.3"}}})
        with self.assertRaisesRegex(common.HostFailure, "found nothing"):
            gate.resolve_tools({"tools": {"tool": {**wanted, "find": [str(self.base / "absent")]}}})

    def test_archives_are_checked_against_the_lockfile_and_the_users_cache_is_not_written(self) -> None:
        archive, address = b"archive bytes", "https://registry.example.invalid/p/-/p-1.0.0.tgz"
        digest = hashlib.sha512(archive).digest()
        key = hashlib.sha256(f"make-fetch-happen:request-cache:{address}".encode()).hexdigest()
        source, target = self.base / "user", self.base / "private"
        content = source / "content-v2/sha512" / digest.hex()[:2] / digest.hex()[2:4] / digest.hex()[4:]
        index = source / "index-v5" / key[:2] / key[2:4] / key[4:]
        for path, data in ((content, archive), (index, b"entry")):
            path.parent.mkdir(parents=True)
            path.write_bytes(data)
        entry = {"resolved": address, "integrity": "sha512-" + base64.b64encode(digest).decode()}
        lock = {"packages": {"": {}, "packages/own": {}, "node_modules/own": {"link": True}, "node_modules/p": entry}}
        self.assertEqual(gate.stage_npm_cache(lock, source, target), (1, []))
        self.assertEqual((target / content.relative_to(source)).read_bytes(), archive)
        content.write_bytes(b"tampered")
        with self.assertRaisesRegex(common.HostFailure, "node_modules/p.*does not match"):
            gate.stage_npm_cache(lock, source, target)
        content.unlink()
        self.assertEqual(gate.stage_npm_cache(lock, source, target), (0, ["node_modules/p"]))
        for broken in ({**entry, "integrity": ""}, {**entry, "resolved": "git+ssh://x"}):
            with self.assertRaises(common.RepositoryFailure):
                gate.locked_archives({"packages": {"node_modules/p": broken}})

    def test_a_summary_must_appear_once_and_agree(self) -> None:
        check = {"name": "x", "summary": r"x: (?P<files>\d+) files, (?P<failed>\d+) failed"}
        self.assertEqual(gate.read_summary(check, "noise\nx: 2 files, 0 failed\n"), ("x: 2 files, 0 failed", None))
        for text, wrong in (
            ("noise", "0 summary lines"), ("x: 2 files, 0 failed\nx: 2 files, 0 failed", "2 summary lines"),
            ("x: 2 files, 1 failed", "1 failed"), ("x: 0 files, 0 failed", "no file"),
        ):
            self.assertIn(wrong, gate.read_summary(check, text)[1] or "")
        tests = {"name": "t", "tests": True}
        good = {"group": "unit", "files": 2, "passed": 5, "failed": 0, "skipped": 0, "problems": 0}
        self.assertIsNone(gate.read_summary(tests, "gate-tests " + json.dumps(good))[1])
        for change in ({"files": 0}, {"passed": 0}, {"failed": 1}, {"problems": 1}):
            self.assertIsNotNone(gate.read_summary(tests, "gate-tests " + json.dumps({**good, **change}))[1], change)

    def test_every_exception_in_the_check_list_needs_a_reason(self) -> None:
        manifest = json.loads((PACKAGE / "checks.json").read_text(encoding="utf-8"))
        gate.validate_checks(manifest)
        good = {"name": "x", "run": ["true"], "share": 1, "limit_s": 1, "summary": "x"}
        gate.validate_checks({**manifest, "phases": [[good]]})
        for broken in (
            {**manifest, "phases": []}, {**manifest, "allowed_skips": [{"test": "a > b"}]}, {}, {**manifest, "phases": [[good, good]]},
            *({**manifest, "phases": [[{**good, **change}]]} for change in (
                {"sandbox": False}, {"system_path": True}, {"by_workspace": True}, {"summary": None}, {"run": []}, {"run": "x"}, {"share": 0}, {"limit_s": None}, {"name": "../x"},
            )),
        ):
            with self.assertRaises(common.RepositoryFailure):
                gate.validate_checks(broken)

    def test_nothing_of_the_callers_environment_reaches_a_check(self) -> None:
        run = gate.Run(self.base, self.base, self.base / "home", self.base, {"node": gate.Tool(pathlib.Path("/n/bin/node"), "v")}, self.base / "tools", 4)
        with mock.patch.dict(os.environ, {"SECRET": "x", "NODE_OPTIONS": "--bad", "CDPATH": "/", "npm_config_registry": "x"}):
            env = gate.check_env(run, False, self.base, 2, {"EXTRA": "1"})
        self.assertFalse({"SECRET", "NODE_OPTIONS", "CDPATH", "npm_config_registry"} & set(env))
        self.assertEqual((env["PATH"], env["HOME"], env["EXTRA"]), (str(self.base / "tools/host"), str(self.base / "home"), "1"))


class HiddenTests(unittest.TestCase):
    """CC-LAND-3: a test cannot exist where no runner looks, and cannot be muted."""

    def test_names_and_mutes(self) -> None:
        for path, text in (
            ("packages/a/src/two.spec.ts", ""), ("packages/a/src/three.test.tsx", ""), ("packages/a/src/five.test.mts", ""), ("packages/a/six.test.ts", ""),
            ("packages/a/src/four.test.ts.disabled", ""), ("scripts/x_test.py", ""), ("scripts/tests/deep/test_a.py", "class A(unittest.TestCase):\n"),
            ("scripts/tests/other.py", "class A(unittest.TestCase):\n"), ("packages/a/src/a.test.ts", "it('x', { retry: 3 }, f)"),
            ("packages/a/src/a.test.ts", "it.fails('x', f)"), ("packages/a/src/a.test.ts", "test.concurrent.fails('x', f)"), ("vitest.config.ts", "test: { retry: 2 }"),
            ("scripts/tests/test_a.py", "@unittest.skip\ndef x(): pass"), ("scripts/tests/test_a.py", "@unittest.expectedFailure\ndef x(): pass"),
            ("scripts/tests/test_a.py", "self.skip" "Test('x')"),
        ):
            self.assertIsNotNone(lint.hidden_test(path, text), (path, text))
        for path, text in (
            ("packages/a/src/a.test.ts", "it('is idempotent on retry: a second call', f)"), ("scripts/tests/test_a.py", "class A(unittest.TestCase):\n"),
            ("scripts/tests/support.py", "x = 1"), ("scripts/agentic_ci/run_tests.mjs", ""), ("scripts/check_spec.py", ""), ("docs/HOW-TO-SPEC.md", ""),
        ):
            self.assertIsNone(lint.hidden_test(path, text), (path, text))


class TestRunnerVerdict(unittest.TestCase):
    """CC-LAND-3: run_tests.mjs accepts a report only when it proves the whole group ran."""

    def judge(self, expected: list[str], runs: list[object], allowed: list[str] | None = None) -> dict:
        script = (
            f"const {{ judge }} = await import({json.dumps((PACKAGE / 'run_tests.mjs').as_uri())});"
            f"console.log(JSON.stringify(judge({json.dumps(expected)}, {json.dumps(runs)}, {json.dumps(allowed or [])})));"
        )
        done = subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, check=False)
        self.assertEqual(done.returncode, 0, done.stderr)
        return json.loads(done.stdout)

    @staticmethod
    def run_of(files: dict[str, list[str]], status: int = 0, success: bool = True) -> dict:
        results = [
            {"name": name, "status": "failed" if "failed" in states else "passed",
             "assertionResults": [{"fullName": f"t{i}", "status": state} for i, state in enumerate(states)]}
            for name, states in files.items()
        ]
        return {"status": status, "report": {"success": success, "testResults": results}}

    def test_verdicts(self) -> None:
        good = self.judge(["a", "b"], [self.run_of({"a": ["passed"], "b": ["passed", "passed"]})])
        self.assertEqual((good["problems"], good["counts"]), ([], {"files": 2, "passed": 3, "failed": 0, "skipped": 0}))
        allowed = self.judge(["a"], [self.run_of({"a": ["passed", "pending"]})], ["a > t1"])
        self.assertEqual((allowed["problems"], allowed["usedSkips"]), ([], ["a > t1"]))
        for name, expected, runs in (
            ("nothing expected", [], [self.run_of({})]),
            ("a missing file", ["a", "b"], [self.run_of({"a": ["passed"]})]),
            ("an extra file", ["a"], [self.run_of({"a": ["passed"], "b": ["passed"]})]),
            ("a file run twice", ["a"], [self.run_of({"a": ["passed"]}), self.run_of({"a": ["passed"]})]),
            ("a file with no test", ["a"], [self.run_of({"a": []})]),
            ("a file whose tests all skipped", ["a"], [self.run_of({"a": ["skipped"]})]),
            ("an unlisted skip", ["a"], [self.run_of({"a": ["passed", "todo"]})]),
            ("a failure", ["a"], [self.run_of({"a": ["failed"]}, 1, False)]),
            ("a failure with exit 0", ["a"], [self.run_of({"a": ["passed"]}, 0, False)]),
            ("a pass with exit 1", ["a"], [self.run_of({"a": ["passed"]}, 1, True)]),
            ("no report", ["a"], [{"status": 0, "report": None}]),
        ):
            with self.subTest(name):
                self.assertNotEqual(self.judge(expected, runs)["problems"], [])

    def test_vitest_args_forwards_positive_max_workers(self) -> None:
        script = (
            f"const {{ vitestArgs }} = await import({json.dumps((PACKAGE / 'run_tests.mjs').as_uri())});"
            "const envDefault = vitestArgs(['--config', 'packages/cap1-system/vitest.config.ts'], '/tmp/r.json');"
            "delete process.env.VITEST_MAX_WORKERS;"
            "console.log(JSON.stringify({"
            "  envDefault,"
            "  two: vitestArgs(['--project', 'unit'], '/tmp/r.json', '2'),"
            "  unset: vitestArgs(['--project', 'unit'], '/tmp/r.json'),"
            "  empty: vitestArgs(['--project', 'unit'], '/tmp/r.json', ''),"
            "  zero: vitestArgs(['--project', 'unit'], '/tmp/r.json', '0'),"
            "  leadingZero: vitestArgs(['--project', 'unit'], '/tmp/r.json', '02'),"
            "  negative: vitestArgs(['--project', 'unit'], '/tmp/r.json', '-1'),"
            "  bad: vitestArgs(['--project', 'unit'], '/tmp/r.json', '2x'),"
            "}));"
        )
        done = subprocess.run(
            ["node", "--input-type=module", "-e", script],
            env={**os.environ, "VITEST_MAX_WORKERS": "3"},
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(done.returncode, 0, done.stderr)
        got = json.loads(done.stdout)
        self.assertIn("--maxWorkers", got["envDefault"])
        self.assertEqual(got["envDefault"][got["envDefault"].index("--maxWorkers") + 1], "3")
        self.assertIn("--maxWorkers", got["two"])
        self.assertEqual(got["two"][got["two"].index("--maxWorkers") + 1], "2")
        for key in ("unset", "empty", "zero", "leadingZero", "negative", "bad"):
            self.assertNotIn("--maxWorkers", got[key], key)


if __name__ == "__main__":
    unittest.main()
