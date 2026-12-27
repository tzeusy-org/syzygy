"""Build a local package of the ``syzygy`` command: ``python3 scripts/agentic_ci/package.py [--out DIRECTORY]``.

This makes a file on this host and nothing else. It publishes, uploads and tags nothing: a release is the
owner's decision (VIS-4).

The package is built from the committed ``HEAD`` alone, with the gate's own steps: a fresh snapshot, the locked
dependencies from verified archives, and a build with no network at fixed paths inside the sandbox, home
included, so the output does not depend on where this host keeps its files. It lands in ``DIRECTORY/<SHA-256 of release.json>/``:

- ``syzygy.tar``: the compiled command, the packages it loads and the files it reads beside them. It is not
  compressed, because compressed bytes depend on the host's zlib.
- ``release.json``: the source commit and tree, the tool versions, and the SHA-256 of every input lockfile, of
  the archive and of every file in it. It is written last, so a directory without it is not a package.

``verify_package.py`` checks a package without running it.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import pathlib
import shutil
import sys
import tarfile
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import common  # noqa: E402
import gate  # noqa: E402
from common import EXIT_PASS, HostFailure, Repo, RepositoryFailure, say  # noqa: E402

FORMAT = "syzygy-package/1"
APP = "apps/syzygy"
TOOLS = ("node", "python3", "git", "bwrap")
# What the command reads at run time besides its own modules, found from their place in the tree.
READ_AT_RUN_TIME = (
    "LICENSE",
    "apps/orrery-study/dist",
    "packages/polaris-explanation/recipe",
    "docs/polaris-explanation/DESIGN-PROFILE.md",
    ".syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json",
)


def loaded_packages(lock: dict) -> tuple[list[str], list[str]]:
    """The workspaces the command loads and the external packages, by lockfile path, following dependencies."""
    packages = lock["packages"]
    workspaces, external, waiting = set(), set(), [APP]
    while waiting:
        path = waiting.pop()
        if path in workspaces | external:
            continue
        (external if "node_modules/" in path else workspaces).add(path)
        for name in packages[path].get("dependencies", {}):
            # Node looks beside the package first and then in each directory above it.
            homes = [path, *(str(parent) for parent in pathlib.PurePosixPath(path).parents)]
            found = next(place for home in homes if (place := (f"{home}/" if home != "." else "") + f"node_modules/{name}") in packages)
            waiting.append(packages[found]["resolved"] if packages[found].get("link") else found)
    return sorted(workspaces), sorted(external)


def collect(root: pathlib.Path) -> tuple[dict[str, bytes], dict[str, str]]:
    """The package's files and links, by path, from a built tree."""
    workspaces, external = loaded_packages(gate.read_lockfile(root))
    files: dict[str, bytes] = {}
    links: dict[str, str] = {}

    def take(path: pathlib.Path) -> None:
        if path.is_symlink() or not path.is_file():
            raise RepositoryFailure(f"{path.relative_to(root)}: only plain files can be packaged")
        files[path.relative_to(root).as_posix()] = path.read_bytes()

    for workspace in workspaces:
        take(root / workspace / "package.json")
        compiled = sorted((root / workspace / "dist").rglob("*.js"))
        if not compiled:
            raise RepositoryFailure(f"{workspace} has no compiled output")
        for path in compiled:  # declarations and source maps serve a compiler and a debugger, not the command
            take(path)
        name = json.loads(files[f"{workspace}/package.json"])["name"]
        if workspace != APP:
            links[f"node_modules/{name}"] = os.path.relpath(workspace, pathlib.PurePosixPath("node_modules", name).parent)
    for place in (*external, *READ_AT_RUN_TIME):
        path = root / place
        for each in sorted(path.rglob("*")) if path.is_dir() else [path]:
            if not each.is_dir():
                take(each)
    return files, links


def archive(files: dict[str, bytes], links: dict[str, str]) -> bytes:
    """One uncompressed archive that depends on nothing but the names and bytes in it."""
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        for name in sorted([*files, *links]):
            entry = tarfile.TarInfo(f"syzygy/{name}")  # owner 0, no names, time 0
            entry.mode = 0o644
            if name in links:
                entry.type, entry.linkname = tarfile.SYMTYPE, links[name]
                tar.addfile(entry)
            else:
                entry.size = len(files[name])
                tar.addfile(entry, io.BytesIO(files[name]))
    return out.getvalue()


def receipt(root: pathlib.Path, files: dict[str, bytes], links: dict[str, str], packed: bytes, source: dict, toolchain: dict) -> str:
    """The text of release.json. It holds no time and no path, so the same commit and tools give the same text."""
    sha256 = lambda data: hashlib.sha256(data).hexdigest()  # noqa: E731
    app = json.loads(files[f"{APP}/package.json"])
    return json.dumps({
        "format": FORMAT,
        "name": "syzygy",
        "version": app["version"],
        "status": "local build, not a release",
        "run": f"node syzygy/{app['main'].replace('./', f'{APP}/', 1)}",
        "source": source,
        "toolchain": toolchain,
        "inputs": {name: common.sha256_file(root / name) for name in ("package-lock.json", f"{common.PACKAGE}/host-tools.json")},
        "outputs": {"syzygy.tar": sha256(packed)},
        "contents": {f"syzygy/{name}": sha256(data) for name, data in sorted(files.items())},
        "links": {f"syzygy/{name}": target for name, target in sorted(links.items())},
    }, indent=1) + "\n"


def build(repo: Repo, commit: str, work: pathlib.Path) -> tuple[bytes, str]:
    """The archive and the receipt of one commit, built in the new directory ``work``."""
    manifest = gate.read_json(gate.HERE / "host-tools.json")
    found = gate.resolve_tools({"tools": {name: manifest["tools"][name] for name in TOOLS}, "utilities": manifest["utilities"]})
    tools = {name: found[name] for name in TOOLS}
    run = gate.Run(work / "snapshot", work / "npm-cache", work / "home", work / "logs", found, work / "tools", gate.processor_budget())
    for directory in (run.npm_cache, run.home, run.logs):
        directory.mkdir()
    gate.make_tool_path(found, run.tool_path)
    gate.refuse_submodules(repo, commit)
    gate.make_snapshot(repo, commit, run.snapshot, {})
    gate.install_dependencies(run, common.home_directory() / ".npm/_cacache")
    built = gate.run_check(run, {
        "name": "build", "run": ["npm", "run", "--silent", "build"], "share": 0.5, "limit_s": 900, "env": {"HOME": "/mnt/home"},
        "summary": r"clean build: (?P<files>\d+) projects, (?P<failed>\d+) failed",
    })
    if built.problem is not None:
        raise RepositoryFailure(f"the build failed ({built.problem}).\n{gate.tail(built.log)}")
    ui_built = gate.run_check(run, {
        "name": "orrery-ui", "run": ["npm", "run", "--silent", "build:orrery-ui"], "share": 0.2, "limit_s": 300, "env": {"HOME": "/mnt/home"},
        "summary": r"orrery-ui: (?P<files>\d+) outputs, (?P<failed>\d+) failed",
    })
    if ui_built.problem is not None:
        raise RepositoryFailure(f"the Orrery UI build failed ({ui_built.problem}).\n{gate.tail(ui_built.log)}")
    files, links = collect(run.snapshot)
    packed = archive(files, links)
    npm = gate.read_json(run.npm_directory / "package.json")["version"]
    typescript = gate.read_json(run.snapshot / "node_modules/typescript/package.json")["version"]
    toolchain = {**{name: tool.version for name, tool in sorted(tools.items())}, "npm": npm, "typescript": typescript}
    source = {"commit": commit, "tree": repo.tree(commit)}
    return packed, receipt(run.snapshot, files, links, packed, source, toolchain)


def store(out: pathlib.Path, packed: bytes, release: str) -> pathlib.Path:
    """Put a finished package at its content address. An unfinished one never gets there."""
    out.mkdir(parents=True, exist_ok=True)
    final = out / hashlib.sha256(release.encode()).hexdigest()
    if final.exists():
        if (final / "syzygy.tar").read_bytes() == packed and (final / "release.json").read_bytes() == release.encode():
            return final
        raise HostFailure(f"{final} exists and does not hold what its name says; remove it")
    partial = pathlib.Path(tempfile.mkdtemp(prefix=".partial-", dir=out))
    try:
        (partial / "syzygy.tar").write_bytes(packed)
        common.write_atomically(partial / "release.json", release)
        for path in partial.iterdir():
            path.chmod(0o644)
        partial.chmod(0o755)
        partial.rename(final)
    finally:
        shutil.rmtree(partial, ignore_errors=True)
    return final


def choose_output(repo: Repo, wanted: pathlib.Path | None) -> pathlib.Path:
    """The output directory: outside the repository, or one that git ignores, as ``dist/`` is."""
    out = (wanted or repo.root / "dist").resolve()
    if out.is_relative_to(repo.root) and repo.git("check-ignore", "--quiet", f"{out}/x", check=False).returncode != 0:
        raise RepositoryFailure(f"{out} is inside the repository and not ignored; choose another --out")
    return out


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="package", description="Build a local package of the syzygy command from HEAD.")
    parser.add_argument("--out", type=pathlib.Path, help="where the package's own directory goes (default: dist/, which git ignores)")
    args = parser.parse_args(argv)
    repo = Repo(pathlib.Path.cwd())
    repo.require_clean()  # so the code running here is HEAD's too
    out = choose_output(repo, args.out)
    with gate.work_directory("package-") as work:
        final = store(out, *build(repo, repo.commit("HEAD"), work))
    say(f"PACKAGE {final}")
    return EXIT_PASS


if __name__ == "__main__":
    common.exit_with(main)
