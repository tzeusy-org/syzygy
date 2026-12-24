"""Reuse of earlier passes, one unit of work at a time (CC-LAND-8).

A unit is one check, or one check's tests of one workspace. Its key names everything that can
change its verdict: its command, the gate's own code, every host program it can run, and the
committed files it can see. A unit of one workspace sees only that workspace, the workspaces it
depends on and the shared files, because it runs in a copy that holds nothing else. Every other
unit is keyed by the whole tree and its history.

A pass is stored only after the files were found unchanged. A failure is stored at once, and no
pass clears it: a key that failed and now passes is flaky. A record nobody used for 30 days goes.
"""

from __future__ import annotations

import contextlib
import dataclasses
import fcntl
import json
import pathlib
import posixpath
import re
import time
from collections.abc import Iterator

import common
from common import RepositoryFailure

KEPT_SECONDS = 30 * 24 * 3600
WORKSPACE_FIELDS = ("dependencies", "devDependencies", "optionalDependencies", "peerDependencies")
SHARED_AT_ROOT = re.compile(r"\.[^/]+|[^/]+\.(?:ts|mts|js|mjs|cjs|json)")
WHOLE = "whole"


@dataclasses.dataclass(frozen=True, order=True)
class Entry:
    """One committed file."""

    path: str
    mode: str
    oid: str


@dataclasses.dataclass(frozen=True)
class Unit:
    name: str
    check: dict
    scope: str | None = None  # the workspace whose files it may see, or None for the whole tree
    files: int | None = None  # how many test files it must run, when that is known


def entries_of(listing: bytes) -> list[Entry]:
    """The files of ``git ls-tree -r -z``."""
    found = []
    for line in listing.split(b"\0"):
        if line:
            meta, path = line.split(b"\t", 1)
            mode, _, oid = meta.decode().split()
            found.append(Entry(path.decode("utf-8", "surrogateescape"), mode, oid))
    return sorted(found)


def workspace_closures(manifests: dict[str, dict], also: dict[str, list[str]]) -> dict[str, set[str]]:
    """Each workspace directory with every workspace it depends on, itself included.

    ``also`` names uses that no package.json states, such as a test importing another app's helper.
    """
    unknown = sorted({home for home, uses in also.items() for home in (home, *uses)} - set(manifests))
    if unknown:
        raise RepositoryFailure(f"checks.json: undeclared_workspace_uses names no workspace: {', '.join(unknown)}")
    home_of = {manifest.get("name"): home for home, manifest in manifests.items()}
    direct = {
        home: {home_of[name] for field in WORKSPACE_FIELDS for name in (manifest.get(field) or {}) if name in home_of} | set(also.get(home, []))
        for home, manifest in manifests.items()
    }
    closures = {}
    for home in manifests:
        reached, waiting = set(), [home]
        while waiting:
            current = waiting.pop()
            if current not in reached:
                reached.add(current)
                waiting += direct[current]
        closures[home] = reached
    return closures


def visible(entries: list[Entry], closure: set[str], shared: list[str]) -> list[Entry]:
    """The files a unit of one workspace may see."""
    def shown(path: str) -> bool:
        home = "/".join(path.split("/")[:2])
        return home in closure or path in shared or path.startswith("scripts/") or bool(SHARED_AT_ROOT.fullmatch(path))

    missing = [path for path in shared if path not in {entry.path for entry in entries}]
    if missing:
        raise RepositoryFailure(f"checks.json: shared_inputs names files that do not exist: {', '.join(missing)}")
    return [entry for entry in entries if shown(entry.path)]


def split(check: dict, plan: dict[str, dict[str, int]]) -> list[Unit]:
    """The units of one check: itself, or its tests by workspace as ``run_tests.mjs plan`` counted them."""
    if not check.get("by_workspace"):
        return [Unit(check["name"], check)]
    scopes = plan.get(check["name"])
    if not scopes:
        raise RepositoryFailure(f"the test plan has no test for {check['name']}")
    return [
        Unit(
            f"{check['name']}@{posixpath.basename(scope)}", {**check, "run": [*check["run"], scope]},
            None if scope == WHOLE else scope, count,
        )
        for scope, count in sorted(scopes.items(), key=lambda item: (-item[1], item[0]))
    ]


def key_of(unit: Unit, files: object, tools: object) -> str:
    return common.digest_of({"format": 1, "check": unit.check, "scope": unit.scope, "files": files, "tools": tools})


class Store:
    """Passes and failures by key, under the git common directory, so every worktree shares them."""

    def __init__(self, directory: pathlib.Path, reuse: bool) -> None:
        self.directory, self.reuse = directory, reuse
        directory.mkdir(parents=True, exist_ok=True)

    @contextlib.contextmanager
    def _locked(self) -> Iterator[None]:
        with open(self.directory / "lock", "a", encoding="utf-8") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)  # held for a few file operations only
            yield

    def _path(self, key: str, verdict: str) -> pathlib.Path:
        return self.directory / f"{key}.{verdict}"

    def evidence(self, key: str) -> dict | None:
        """What an earlier pass of this key proved, or None when it must run."""
        if not self.reuse:
            return None
        with self._locked():
            path = self._path(key, "pass")
            try:
                found = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                return None
            if self._path(key, "fail").exists() or not isinstance(found, dict) or found.get("key") != key:
                return None
            path.touch()
            return found

    def none_failed(self, keys: object) -> bool:
        """Whether a tree's pass still holds: no unit it rests on has failed since, in any tree."""
        return isinstance(keys, list) and bool(keys) and not any(self._path(str(key), "fail").exists() for key in keys)

    def failed(self, key: str, name: str, problem: str) -> None:
        with self._locked():
            self._path(key, "pass").unlink(missing_ok=True)
            if self._path(key, "fail").exists():
                self._path(key, "fail").touch()
            else:
                self._write(key, "fail", {"name": name, "problem": problem})

    def passed(self, key: str, name: str, evidence: dict) -> str | None:
        """Store a pass, or say what failed before under this very key."""
        with self._locked():
            before = self._path(key, "fail")
            if before.exists():
                before.touch()
                self._path(key, "pass").unlink(missing_ok=True)
                try:
                    return str(json.loads(before.read_text(encoding="utf-8"))["problem"])
                except (OSError, ValueError, KeyError, TypeError):
                    return "an unreadable record"
            self._write(key, "pass", {"name": name, **evidence})
            return None

    def _write(self, key: str, verdict: str, record: dict) -> None:
        stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        common.write_atomically(self._path(key, verdict), json.dumps({"key": key, **record, "finished": stamp}) + "\n")

    def prune(self) -> None:
        """Drop records nobody used for a month."""
        with self._locked():
            for path in self.directory.glob("*.*"):
                if path.suffix in (".pass", ".fail") and time.time() - path.stat().st_mtime > KEPT_SECONDS:
                    path.unlink(missing_ok=True)
