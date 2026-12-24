"""Run the real gate on tiny synthetic repositories: ``python3 -B scripts/agentic_ci/selftest.py`` (CC-LAND-2, CC-LAND-3).

These tests start the gate's own sandbox, which a host refuses inside another one, so the gate
runs them outside its sandbox and apart from ``scripts/tests``. Each has its own clone, home and
npm cache, and one locked package that this file packs itself. Nothing is downloaded, and
nothing asserts how long anything takes. The last line is ``gate selftest: N tests, M failed``.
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
import tarfile
import tempfile
import unittest
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import common  # noqa: E402
import gate  # noqa: E402

ADDRESS = "https://registry.example.invalid/tiny/-/tiny-1.0.0.tgz"
GIT_ENV = {
    **common.isolated_git_env(),
    "GIT_AUTHOR_NAME": "fixture", "GIT_AUTHOR_EMAIL": "f@example.invalid",
    "GIT_COMMITTER_NAME": "fixture", "GIT_COMMITTER_EMAIL": "f@example.invalid",
}
DONE = r"done: (?P<files>\d+) files, (?P<failed>\d+) failed"


def packed() -> bytes:
    """The archive of a one-file npm package, the same bytes every time."""
    text = json.dumps({"name": "tiny", "version": "1.0.0", "main": "index.js"}).encode()
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz") as archive:
        for name, data in (("package/package.json", text), ("package/index.js", b"module.exports = 'tiny';\n")):
            entry = tarfile.TarInfo(name)
            entry.size, entry.mode = len(data), 0o644
            archive.addfile(entry, io.BytesIO(data))
    return out.getvalue()


def python(code: str, **fields: object) -> dict:
    """A check that runs ``code`` and then prints a good summary line."""
    return {"name": "probe", "run": ["python3", "-c", code + "\nprint('done: 1 files, 0 failed')"], "share": 0.5, "limit_s": 60, "summary": DONE, **fields}


class RealGate(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory(prefix="gst")
        self.addCleanup(directory.cleanup)
        self.base = pathlib.Path(directory.name)
        self.home, self.clone, self.package = self.base / "home", self.base / "clone", self.base / "package"
        self.archive = packed()
        self.integrity = "sha512-" + base64.b64encode(hashlib.sha512(self.archive).digest()).decode()
        self.fill_cache()
        self.git(self.base, "init", "--quiet", "--initial-branch=main", str(self.clone))
        scripts = self.clone / "scripts/agentic_ci"
        scripts.mkdir(parents=True)
        shutil.copy(HERE / "verify_install.mjs", scripts)
        self.write({
            ".gitignore": "node_modules/\nignored/\n",
            "package.json": json.dumps({"name": "root", "version": "1.0.0", "dependencies": {"tiny": "1.0.0"}}),
            "package-lock.json": json.dumps(self.lockfile()),
            "tracked.txt": "BAD\n",
        })
        self.package.mkdir()
        tools = json.loads((HERE / "host-tools.json").read_text(encoding="utf-8"))["tools"]
        real_home = str(common.home_directory())
        tools["node"]["find"] = [path.replace("~", real_home, 1) for path in tools["node"]["find"]]
        kept = {name: tools[name] for name in ("node", "python3", "git", "bash", "bwrap")}
        (self.package / "host-tools.json").write_text(json.dumps({"tools": kept}), encoding="utf-8")
        for patched in (mock.patch.object(common, "home_directory", lambda: self.home), mock.patch.object(gate, "HERE", self.package)):
            patched.start()
            self.addCleanup(patched.stop)

    def lockfile(self) -> dict:
        return {"name": "root", "version": "1.0.0", "lockfileVersion": 3, "requires": True, "packages": {
            "": {"name": "root", "version": "1.0.0", "dependencies": {"tiny": "1.0.0"}},
            "node_modules/tiny": {"version": "1.0.0", "resolved": ADDRESS, "integrity": self.integrity},
        }}

    def fill_cache(self) -> None:
        cache = self.home / ".npm/_cacache"
        digest = hashlib.sha512(self.archive).hexdigest()
        key = f"make-fetch-happen:request-cache:{ADDRESS}"
        hashed = hashlib.sha256(key.encode()).hexdigest()
        entry = json.dumps({
            "key": key, "integrity": self.integrity, "time": 1, "size": len(self.archive),
            "metadata": {"time": 1, "url": ADDRESS, "reqHeaders": {}, "resHeaders": {
                "cache-control": "public, immutable, max-age=31557600", "content-type": "application/octet-stream",
                "date": "Thu, 24 Dec 2026 18:04:59 GMT",
            }, "options": {"compress": True}},
        })
        content = cache / "content-v2/sha512" / digest[:2] / digest[2:4] / digest[4:]
        index = cache / "index-v5" / hashed[:2] / hashed[2:4] / hashed[4:]
        for path, data in ((content, self.archive), (index, f"\n{hashlib.sha1(entry.encode()).hexdigest()}\t{entry}".encode())):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)

    def git(self, cwd: pathlib.Path, *args: str) -> str:
        done = subprocess.run([common.GIT, "-C", str(cwd), *args], env=GIT_ENV, capture_output=True, text=True, check=False)
        self.assertEqual(done.returncode, 0, done.stderr)
        return done.stdout.strip()

    def write(self, files: dict[str, str]) -> None:
        for name, text in files.items():
            path = self.clone / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")

    def commit(self) -> str:
        self.git(self.clone, "add", "-A")
        self.git(self.clone, "commit", "--quiet", "--allow-empty", "-m", "change")
        return self.git(self.clone, "rev-parse", "HEAD")

    def judge(self, *phases: list[dict], reuse: bool = True, tags: dict[str, str] | None = None) -> tuple[int, str]:
        """The verdict of the real gate on a commit of the clone's current files."""
        (self.package / "checks.json").write_text(json.dumps({"phases": phases, "allowed_skips": []}), encoding="utf-8")
        commit = self.commit()
        output = io.StringIO()
        status = 2
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            try:
                common.exit_with(lambda _: gate.judge(common.Repo(self.clone), commit, reuse, tags or {}))
            except SystemExit as stopped:
                status = int(stopped.code or 0)
        return status, output.getvalue()

    def marker(self) -> object:
        repo = common.Repo(self.clone)
        return common.read_marker(repo, repo.tree("HEAD"))

    def assert_verdict(self, wanted: int, *phases: list[dict], says: str = "", **options: object) -> str:
        status, output = self.judge(*phases, **options)  # type: ignore[arg-type]
        self.assertEqual(status, wanted, output)
        self.assertIn(says, output)
        self.assertEqual(self.marker() is not None, wanted == 0, output)
        return output

    # What a pass proves

    def test_passes_with_the_locked_package_installed_and_leaves_nothing_behind(self) -> None:
        self.assert_verdict(0, [python("import json; assert json.load(open('node_modules/tiny/package.json'))['version'] == '1.0.0'")])
        self.assertEqual(list((self.home / ".cache/syzygy-gate").iterdir()), [])

    def test_every_way_a_check_can_fail_fails_the_commit(self) -> None:
        silent = {"name": "probe", "run": ["true"], "share": 0.5, "limit_s": 60, "summary": DONE}
        for name, check, says in (
            ("a bad exit status after a good summary", python("import atexit, os; atexit.register(lambda: os._exit(3))"), "exit 3"),
            ("no summary", silent, "0 summary lines"),
            ("a hang", {**python("import time; print('done: 1 files, 0 failed', flush=True); time.sleep(3600)"), "limit_s": 2}, "stopped as hung"),
            ("an unsandboxed failure", python("raise SystemExit(4)", sandbox=False, reason="fixture"), "exit 4"),
        ):
            with self.subTest(name):
                self.write({"tracked.txt": name})
                self.assert_verdict(1, [check], [python("open('/tmp/later', 'w')", name="later")], says=says)

    def test_a_check_killed_by_the_host_is_no_verdict(self) -> None:
        self.assert_verdict(2, [python("import os, signal; os.kill(os.getpid(), signal.SIGKILL)")], says="killed by this host")

    def test_a_later_phase_never_starts_after_a_failure(self) -> None:
        output = self.assert_verdict(1, [python("raise SystemExit(1)")], [python("", name="later")])
        self.assertNotIn("later", output)

    def test_a_check_may_not_repair_the_files_it_judges(self) -> None:
        for name, code in (
            ("tracked", "open('tracked.txt', 'w').write('GOOD\\n')"),
            ("new", "open('new.txt', 'w').write('x')"),
            ("hidden from its own git", "import subprocess; open('tracked.txt', 'w').write('x'); subprocess.run(['git', 'update-index', '--assume-unchanged', 'tracked.txt'], check=True)"),
        ):
            with self.subTest(name):
                self.write({"case.txt": name})
                self.assert_verdict(1, [python(code)], says="changed the files they judge")
        self.write({"case.txt": "ignored"})
        self.assert_verdict(0, [python("import os; os.makedirs('ignored'); open('ignored/x', 'w').write('x')")])

    # Reuse

    def test_a_pass_is_reused_only_when_asked_and_only_for_the_same_context(self) -> None:
        check = [python("")]
        self.assert_verdict(0, check)
        # An empty commit has the same tree and another parent.
        self.assertNotIn("already passed", self.judge(check)[1])
        repo = common.Repo(self.clone)
        with contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(gate.judge(repo, repo.commit("HEAD"), True, {}), 0)
            self.assertEqual(gate.judge(repo, repo.commit("HEAD"), True, {}), 0)
        self.assertIn("already passed", output.getvalue())
        with contextlib.redirect_stdout(io.StringIO()) as output:
            self.assertEqual(gate.judge(repo, repo.commit("HEAD"), False, {}), 0)
        self.assertNotIn("already passed", output.getvalue())

    def test_a_tree_that_failed_and_then_passes_is_flaky(self) -> None:
        self.assert_verdict(1, [python("raise SystemExit(1)")])
        self.assert_verdict(1, [python("")], says="FLAKY")
        self.assert_verdict(1, [python("")], says="failed before (probe)")
        self.write({"tracked.txt": "repaired\n"})
        self.assert_verdict(0, [python("")])

    # What a check can reach

    def test_the_sandbox_has_no_network_and_nothing_of_the_caller(self) -> None:
        (self.home / "secret.txt").write_text("x", encoding="utf-8")
        code = (
            "import os, pathlib, socket\n"
            f"assert not os.path.exists({str(self.home / 'secret.txt')!r}), 'home is visible'\n"
            f"assert not os.path.exists({str(self.clone)!r}), 'the clone is visible'\n"
            "assert 'SECRET' not in os.environ, 'the environment leaked'\n"
            "assert [name for _, name in socket.if_nameindex()] == ['lo'], socket.if_nameindex()\n"
            "s = socket.create_server(('127.0.0.1', 0)); socket.create_connection(s.getsockname()).close()\n"
        )
        with mock.patch.dict(os.environ, {"SECRET": "x"}):
            self.assert_verdict(0, [python(code)])

    def test_an_unsandboxed_check_gets_a_clean_environment(self) -> None:
        code = f"import os; assert 'SECRET' not in os.environ; assert os.environ['HOME'] != {str(self.home)!r}; assert os.listdir(os.environ['HOME']) == []"
        with mock.patch.dict(os.environ, {"SECRET": "x", "PYTHONPATH": str(self.base)}):
            self.assert_verdict(0, [python(code, sandbox=False, reason="fixture")])

    def test_only_the_given_tags_are_visible(self) -> None:
        commit = self.commit()
        self.git(self.clone, "tag", "published")
        self.git(self.clone, "tag", "private")
        code = "import subprocess; assert subprocess.run(['git', 'tag'], capture_output=True, text=True).stdout.split() == ['published']"
        self.assert_verdict(0, [python(code)], tags={"published": commit})

    # Dependencies

    def test_an_archive_that_is_missing_or_corrupt_is_the_hosts_fault(self) -> None:
        [content] = [path for path in (self.home / ".npm/_cacache/content-v2").rglob("*") if path.is_file()]
        content.write_bytes(b"tampered")
        self.assert_verdict(2, [python("")], says="does not match the lockfile")
        content.unlink()
        self.assert_verdict(2, [python("")], says="run `npm ci` once online")

    def test_an_optional_package_left_out_is_noticed(self) -> None:
        lock = self.lockfile()
        lock["packages"][""] = {"name": "root", "version": "1.0.0", "optionalDependencies": {"tiny": "1.0.0"}}
        lock["packages"]["node_modules/tiny"]["optional"] = True
        self.write({
            "package.json": json.dumps({"name": "root", "version": "1.0.0", "optionalDependencies": {"tiny": "1.0.0"}}),
            "package-lock.json": json.dumps(lock),
        })
        shutil.rmtree(self.home / ".npm/_cacache/content-v2")
        self.assert_verdict(2, [python("")], says="offline install is incomplete")

    def test_a_package_nested_under_a_workspace_is_installed(self) -> None:
        lock = self.lockfile()
        root = {"name": "root", "version": "1.0.0", "workspaces": ["packages/*"]}
        inner = {"name": "inner", "version": "1.0.0", "dependencies": {"tiny": "1.0.0"}}
        entry = lock["packages"]["node_modules/tiny"]
        lock["packages"] = {
            "": root, "packages/a": inner, "node_modules/inner": {"resolved": "packages/a", "link": True},
            "packages/a/node_modules/tiny": entry,
        }
        self.write({"package.json": json.dumps(root), "packages/a/package.json": json.dumps(inner), "package-lock.json": json.dumps(lock)})
        self.assert_verdict(0, [python("import os; assert os.path.exists('packages/a/node_modules/tiny/index.js')")])

    def test_a_drifted_lockfile_is_the_commits_fault(self) -> None:
        self.write({"package.json": json.dumps({"name": "root", "version": "1.0.0", "dependencies": {"tiny": "2.0.0"}})})
        self.assert_verdict(1, [python("")], says="the root: dependencies differs")
        self.write({"package-lock.json": "{"})
        self.assert_verdict(1, [python("")], says="package-lock.json cannot be read")

    # The whole command

    def test_the_command_refuses_a_dirty_worktree_a_submodule_and_a_malformed_check_list(self) -> None:
        self.commit()
        command = [sys.executable, "-I", "-B", str(HERE / "gate.py")]
        self.write({"stray.txt": "x"})
        done = subprocess.run(command, cwd=self.clone, env=GIT_ENV, capture_output=True, text=True, check=False)
        self.assertEqual((done.returncode, "stray.txt" in done.stderr), (1, True), done.stderr)
        self.git(self.clone, "update-index", "--add", "--cacheinfo", f"160000,{self.git(self.clone, 'rev-parse', 'HEAD')},module")
        self.git(self.clone, "commit", "--quiet", "-m", "module")
        with self.assertRaisesRegex(common.RepositoryFailure, "submodules"):
            gate.judge(common.Repo(self.clone), self.git(self.clone, "rev-parse", "HEAD"), True, {})
        self.git(self.clone, "rm", "--quiet", "--cached", "module")
        self.assert_verdict(1, [{"name": "probe"}], says="checks.json: probe has no command")


def main() -> int:
    result = unittest.TextTestRunner(stream=sys.stdout, verbosity=1).run(unittest.defaultTestLoader.loadTestsFromTestCase(RealGate))
    failed = len(result.failures) + len(result.errors) + len(result.skipped) + len(result.unexpectedSuccesses) + len(result.expectedFailures)
    print(f"gate selftest: {result.testsRun} tests, {failed} failed")
    return 0 if failed == 0 and result.testsRun > 0 else 1


if __name__ == "__main__":
    sys.exit(main())
