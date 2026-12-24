"""Build and check a real package: ``python3 -B scripts/agentic_ci/package_selftest.py``, after ``npm run build``.

The builder starts the gate's own sandbox, which a host refuses inside another one, so the gate runs this outside
its sandbox. It judges the committed ``HEAD`` of this checkout. The compiled output already here is the second,
separate build that the package is compared with. The last line is ``package selftest: N tests, M failed``.
"""

from __future__ import annotations

import hashlib
import io
import json
import pathlib
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

import common  # noqa: E402
import gate  # noqa: E402
import package  # noqa: E402


def verify(directory: pathlib.Path) -> tuple[int, str]:
    done = subprocess.run([sys.executable, "-I", "-B", str(HERE / "verify_package.py"), str(directory)], capture_output=True, text=True, check=False)
    return done.returncode, done.stdout + done.stderr


class Scratch(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory(prefix="pkg")
        self.addCleanup(directory.cleanup)
        self.base = pathlib.Path(directory.name)


class RealPackage(Scratch):
    def test_two_builds_from_different_directories_are_identical_verified_and_usable(self) -> None:
        repo = common.Repo(ROOT)
        commit = repo.commit("HEAD")
        # Not where the gate built this checkout, so a path that leaked into the output would differ.
        elsewhere = mock.patch.object(gate, "SANDBOX_WORK", pathlib.PurePosixPath("/mnt/another/place"))
        with elsewhere, gate.work_directory("package-") as work:
            packed, release = package.build(repo, commit, work)
        said = json.loads(release)

        files, links = package.collect(ROOT)
        here = package.archive(files, links)
        differing = [name for name, digest in said["contents"].items() if hashlib.sha256(files.get(name.removeprefix("syzygy/"), b"")).hexdigest() != digest]
        self.assertEqual(differing, [], "the compiled output here is another build of HEAD; run `npm run build` if it is stale")
        self.assertTrue(here == packed, "the two archives differ")
        self.assertEqual(package.receipt(ROOT, files, links, here, said["source"], said["toolchain"]), release)
        self.assertEqual(said["source"], {"commit": commit, "tree": repo.tree(commit)})

        final = package.store(self.base / "out", packed, release)
        self.assertEqual(package.store(self.base / "out", packed, release), final)
        self.assertEqual([path.name for path in (self.base / "out").iterdir()], [final.name])
        status, output = verify(final)
        self.assertEqual(status, 0, output)

        # Nothing is missing from it: the unpacked package passes local staging away from this checkout's own build.
        with tarfile.open(final / "syzygy.tar") as tar:
            tar.extractall(self.base / "unpacked", filter="data")
        staged = subprocess.run(
            ["node", str(ROOT / "scripts/staging/run.mjs"), str(ROOT / "scripts/staging/complete-project.json"), "--product", str(self.base / "unpacked/syzygy")],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(staged.returncode, 0, staged.stdout + staged.stderr)


class Refusals(Scratch):
    def make(self, files: dict[str, bytes] | None = None, packed: bytes | None = None, change: dict | None = None) -> pathlib.Path:
        """A small package made with the builder's own functions, then spoiled as the case asks."""
        app = {"apps/syzygy/package.json": b'{"version": "0.0.0", "main": "./dist/main.js"}', "packages/a/index.js": b"1\n"}
        files, links = {**app, **(files or {})}, {"node_modules/a": "../packages/a"}
        source, tools = {"commit": "1" * 40, "tree": "2" * 40}, {"node": "x", "npm": "x", "typescript": "x"}
        good = package.archive(files, links)
        release = json.loads(package.receipt(ROOT, files, links, packed or good, source, tools))
        for field, value in (change or {}).items():
            release[field] = {**release[field], **value}
        return package.store(pathlib.Path(tempfile.mkdtemp(dir=self.base)), packed or good, json.dumps(release))

    def assert_refused(self, directory: pathlib.Path, says: str) -> None:
        status, output = verify(directory)
        self.assertEqual(status, 1, output)
        self.assertIn(says, output)

    def test_the_verifier_accepts_a_good_package_and_refuses_every_spoiled_one(self) -> None:
        self.assertEqual(verify(self.make()), (0, "package: 3 files, 0 failed\n"))

        self.assert_refused(self.make(files={"packages/a/x.js": b"// /home/someone/checkout/x.ts\n"}), "holds a host path: /home/someone/checkout/x.ts")
        self.assert_refused(self.make(files={"packages/a/x.js": b"// /mnt/work/x.ts\n"}), "holds a host path")
        self.assert_refused(self.make(change={"toolchain": {"node": "/home/someone/node"}}), "release.json: holds a host path")
        self.assert_refused(self.make(change={"contents": {"syzygy/packages/a/index.js": "0" * 64}}), "its digest is not the receipt's")
        self.assert_refused(self.make(change={"contents": {"syzygy/gone.js": "0" * 64}}), "listed, but not in the archive")
        self.assert_refused(self.make(change={"links": {"syzygy/node_modules/a": "../../../etc"}}), "a link the receipt does not list")
        self.assert_refused(self.make(change={"source": {"commit": "main"}}), "names no source commit")

        good = self.make()
        packed = (good / "syzygy.tar").read_bytes()
        extra = io.BytesIO(packed)
        with tarfile.open(fileobj=extra, mode="a", format=tarfile.USTAR_FORMAT) as tar:
            tar.addfile(tarfile.TarInfo("syzygy/extra.js"))
            named = tarfile.TarInfo("syzygy/../outside")
            named.uname = "someone"
            tar.addfile(named)
        for says in ("extra.js: a file the receipt does not list", "outside: lies outside the package", "its header says something of the host"):
            self.assert_refused(self.make(packed=extra.getvalue()), says)
        with tarfile.open(fileobj=io.BytesIO(packed)) as tar:
            entry = next(each for each in tar if each.isreg())
        for at, says in ((entry.offset_data + entry.size, "hides bytes in its padding"), (entry.offset + 505, "holds more than its fields say")):
            hidden = bytearray(packed)
            hidden[at : at + 4] = b"/srv"
            header = hidden[entry.offset : entry.offset + 512]
            header[148:156] = b" " * 8
            hidden[entry.offset + 148 : entry.offset + 156] = b"%06o\0 " % sum(header)
            self.assert_refused(self.make(packed=bytes(hidden)), says)
        self.assert_refused(self.make(packed=packed + b"more"), "holds bytes after its last entry")

        for spoil, says in (
            (lambda path: (path / "syzygy.tar").write_bytes(packed.replace(b"1\n", b"2\n", 1)), "syzygy.tar: its digest is not the receipt's"),
            (lambda path: (path / "notes.txt").write_text("x"), "a package is exactly the files"),
            (lambda path: (path / "release.json").unlink(), "a package is exactly the files"),
            (lambda path: path.rename(path.with_name("0" * 64)), "not named by the SHA-256"),
        ):
            package_directory = self.make()
            home = package_directory.parent
            spoil(package_directory)
            self.assert_refused(next(home.iterdir()), says)

    def test_the_builder_refuses_uncommitted_files_and_an_output_that_git_would_see(self) -> None:
        repository = self.base / "repository"
        common.run_git(self.base, "init", "--quiet", str(repository), env=common.isolated_git_env())
        (repository / "stray.txt").write_text("x", encoding="utf-8")
        command = [sys.executable, "-I", "-B", str(HERE / "package.py"), "--out", str(self.base / "out")]
        done = subprocess.run(command, cwd=repository, capture_output=True, text=True, check=False)
        self.assertEqual((done.returncode, "stray.txt" in done.stderr, (self.base / "out").exists()), (1, True, False), done.stderr)

        repo = common.Repo(ROOT)
        self.assertEqual(package.choose_output(repo, None), ROOT / "dist")
        for inside in (ROOT, ROOT / "docs", ROOT / "packages"):
            with self.assertRaises(common.RepositoryFailure):
                package.choose_output(repo, inside)


def main() -> int:
    result = unittest.TextTestRunner(stream=sys.stdout, verbosity=1).run(unittest.defaultTestLoader.loadTestsFromModule(sys.modules[__name__]))
    failed = len(result.failures) + len(result.errors) + len(result.skipped) + len(result.unexpectedSuccesses) + len(result.expectedFailures)
    print(f"package selftest: {result.testsRun} tests, {failed} failed")
    return 0 if failed == 0 and result.testsRun > 0 else 1


if __name__ == "__main__":
    sys.exit(main())
