"""Shared pieces of the gate and the landing command (CC-LAND-1 to CC-LAND-5).

Python standard library only. Every git call here ignores the caller's
repository-selecting variables and replace refs. ``Repo.git`` keeps the user's
own git configuration, because a push needs their identity and credentials;
``isolated_git_env`` drops that too, for work that must not depend on it.
"""

from __future__ import annotations

import contextlib
import fcntl
import hashlib
import json
import os
import pathlib
import pwd
import subprocess
import sys
import tempfile
import time
import traceback
from collections.abc import Iterator, Mapping

PACKAGE = "scripts/agentic_ci"
GIT = "/usr/bin/git"  # the program host-tools.json pins, never the one on the caller's PATH

EXIT_PASS = 0
EXIT_REPOSITORY = 1  # the commit failed
EXIT_HOST = 2  # this host could not judge the commit


class RepositoryFailure(Exception):
    """The commit, branch or request is at fault (exit 1)."""


class HostFailure(Exception):
    """This host cannot judge the commit (exit 2); says nothing about the commit."""


def say(message: str) -> None:
    print(message, flush=True)


def home_directory() -> pathlib.Path:
    """The user's home from the password database, never from the caller's HOME."""
    return pathlib.Path(pwd.getpwuid(os.getuid()).pw_dir)


def caller_git_env() -> dict[str, str]:
    """The caller's environment without any variable that redirects git."""
    kept = {"GIT_SSH", "GIT_SSH_COMMAND", "GIT_ASKPASS"}
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_") or k in kept}
    env.update(GIT_NO_REPLACE_OBJECTS="1", GIT_TERMINAL_PROMPT="0", LC_ALL="C.UTF-8")
    return env


def isolated_git_env() -> dict[str, str]:
    """A fixed environment for git that reads no system, user or caller configuration."""
    return {
        "PATH": "/usr/bin:/bin",
        "HOME": "/nonexistent",
        "LC_ALL": "C.UTF-8",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": "/dev/null",
        "GIT_NO_REPLACE_OBJECTS": "1",
        "GIT_TERMINAL_PROMPT": "0",
    }


def run_git(
    cwd: pathlib.Path,
    *args: str,
    env: Mapping[str, str] | None = None,
    check: bool = True,
    stdin: bytes | None = None,
) -> subprocess.CompletedProcess[bytes]:
    done = subprocess.run(
        [GIT, "-C", str(cwd), *args],
        env=dict(env if env is not None else caller_git_env()),
        input=stdin,
        stdin=subprocess.DEVNULL if stdin is None else None,
        capture_output=True,
        check=False,
    )
    if check and done.returncode != 0:
        detail = done.stderr.decode("utf-8", "replace").strip()
        raise HostFailure(f"git {' '.join(args[:3])} failed ({done.returncode}): {detail}")
    return done


class Repo:
    """One worktree of the clone, found from a directory inside it."""

    def __init__(self, start: pathlib.Path) -> None:
        self.root = pathlib.Path(self._ask(start, "--show-toplevel"))
        self.common = pathlib.Path(self._ask(start, "--path-format=absolute", "--git-common-dir"))

    @staticmethod
    def _ask(start: pathlib.Path, *args: str) -> str:
        return run_git(start, "rev-parse", *args).stdout.decode().rstrip("\n")

    def git(self, *args: str, **kwargs: object) -> subprocess.CompletedProcess[bytes]:
        return run_git(self.root, *args, **kwargs)  # type: ignore[arg-type]

    def text(self, *args: str) -> str:
        return self.git(*args).stdout.decode("utf-8", "replace").strip()

    def commit(self, name: str) -> str:
        return self.text("rev-parse", "--verify", "--end-of-options", f"{name}^{{commit}}")

    def tree(self, commit: str) -> str:
        return self.text("rev-parse", "--verify", f"{commit}^{{tree}}")

    @property
    def store(self) -> pathlib.Path:
        """Clone-local state shared by every worktree. No variable can move it."""
        path = self.common / "agentic-ci"
        path.mkdir(exist_ok=True)
        return path

    def dirt(self) -> list[str]:
        """Uncommitted and untracked paths, whatever the caller's git config hides."""
        out = self.git(
            "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false",
            "status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none",
        ).stdout
        return [entry.decode("utf-8", "replace") for entry in out.split(b"\0") if entry]

    def require_clean(self) -> None:
        dirt = self.dirt()
        if dirt:
            shown = "\n  ".join(dirt[:10])
            more = f"\n  and {len(dirt) - 10} more" if len(dirt) > 10 else ""
            raise RepositoryFailure(
                f"the worktree has {len(dirt)} uncommitted or untracked path(s); "
                f"commit or remove them first:\n  {shown}{more}"
            )


@contextlib.contextmanager
def exclusive_lock(path: pathlib.Path, waiting_for: str) -> Iterator[float]:
    """Hold an exclusive lock on ``path``, yielding the seconds spent waiting.

    Python opens files non-inheritable, so no child process can hold the lock.
    The file is never deleted: removing a locked file would let two holders in.
    """
    with open(path, "a+", encoding="utf-8") as handle:
        started = time.monotonic()
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            say(f"waiting for {waiting_for}")
            fcntl.flock(handle, fcntl.LOCK_EX)
        yield time.monotonic() - started


def sha256_file(path: pathlib.Path) -> str:
    with open(path, "rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def digest_of(value: object) -> str:
    """One digest for a JSON-shaped value, whatever order its keys were built in."""
    text = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(text.encode()).hexdigest()


def write_atomically(path: pathlib.Path, text: str) -> None:
    """Write ``path`` whole or not at all, even if the process dies midway."""
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, name = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as out:
            out.write(text)
            out.flush()
            os.fsync(out.fileno())
        os.replace(name, path)
    except BaseException:
        pathlib.Path(name).unlink(missing_ok=True)
        raise


def local_tags(repo: Repo) -> dict[str, str]:
    """Every tag of this clone, by name, with the object it names."""
    lines = repo.git("for-each-ref", "--format=%(objectname) %(refname:strip=2)", "refs/tags").stdout.decode().splitlines()
    return {name: oid for oid, name in (line.split(" ", 1) for line in lines)}


def marker_path(repo: Repo, tree: str) -> pathlib.Path:
    return repo.store / "gate-pass" / f"{tree}.json"


def failure_path(repo: Repo, tree: str) -> pathlib.Path:
    return repo.store / "gate-fail" / f"{tree}.json"


def read_marker(repo: Repo, tree: str) -> dict[str, object] | None:
    """The gate-pass marker for ``tree``, or None when absent, unreadable or for another tree."""
    try:
        marker = json.loads(marker_path(repo, tree).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(marker, dict) or marker.get("tree") != tree or marker.get("verdict") != "pass":
        return None
    return marker


def extract_package(repo: Repo, commit: str, destination: pathlib.Path) -> pathlib.Path:
    """Write the commit's own copy of this package from git objects; return its directory.

    Blobs are read one by one rather than through ``git archive``, which would apply
    ``export-ignore`` and ``export-subst`` attributes.
    """
    listing = repo.git("ls-tree", "-r", "-z", "--full-tree", commit, "--", f"{PACKAGE}/").stdout
    entries = [entry for entry in listing.split(b"\0") if entry]
    if not entries:
        raise RepositoryFailure(f"commit {commit[:12]} holds no {PACKAGE}: it has no gate to run")
    for entry in entries:
        meta, _, raw_path = entry.partition(b"\t")
        mode, kind, oid = meta.decode().split(" ")
        if kind != "blob" or mode == "120000":
            raise RepositoryFailure(f"{raw_path.decode()}: the gate package holds only plain files")
        target = destination / raw_path.decode()
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(repo.git("cat-file", "blob", oid).stdout)
        target.chmod(0o755 if mode == "100755" else 0o644)
    return destination / PACKAGE


def exit_with(main: object) -> None:
    """Run a command's ``main`` and turn how it ended into an exit status."""
    try:
        code = main(sys.argv[1:])  # type: ignore[operator]
    except RepositoryFailure as failure:
        print(f"REFUSED: {failure}", file=sys.stderr, flush=True)
        code = EXIT_REPOSITORY
    except HostFailure as failure:
        print(f"HOST: {failure}", file=sys.stderr, flush=True)
        code = EXIT_HOST
    except Exception:  # a defect here or a broken host: either way, no verdict about the commit
        traceback.print_exc()
        code = EXIT_HOST
    except KeyboardInterrupt:
        print("interrupted", file=sys.stderr, flush=True)
        code = 130
    sys.exit(code)
