"""Git subprocess, blob reading, history, and archive extraction helpers."""

from __future__ import annotations

from collections.abc import Callable, Mapping
import os
import pathlib
import subprocess
import tarfile


def run_git(
    root: os.PathLike[str] | str | None,
    *args: str,
    text: bool = False,
    check: bool = False,
    timeout: float | None = None,
    env: Mapping[str, str] | None = None,
    stderr: int | None = subprocess.PIPE,
) -> subprocess.CompletedProcess:
    """Run ``git`` against ``root`` (using ``-C`` when ``root`` is provided)."""
    cmd = ["git"]
    if root is not None:
        cmd.extend(["-C", str(root)])
    cmd.extend(args)
    return subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=stderr,
        text=text,
        check=check,
        timeout=timeout,
        env=env,
    )


def git_stdout_lines(
    root: os.PathLike[str] | str,
    *args: str,
    timeout: float | None = 60,
) -> list[str] | None:
    """Return stdout lines on exit 0, or ``None`` on error or timeout."""
    try:
        out = run_git(root, *args, text=True, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None
    if out.returncode != 0:
        return None
    return out.stdout.splitlines()


def git_bytes(root: os.PathLike[str] | str, *args: str) -> bytes | None:
    """Return raw stdout bytes on exit 0, or ``None`` on nonzero exit."""
    done = run_git(root, *args)
    return done.stdout if done.returncode == 0 else None


def git_checked_bytes(
    *args: str,
    cwd: os.PathLike[str] | str | None = None,
) -> bytes:
    """Run ``git`` and return stdout bytes, raising CalledProcessError on failure."""
    return subprocess.check_output(("git", *args), cwd=cwd, stderr=subprocess.STDOUT)


def git_show_blob(
    root: os.PathLike[str] | str,
    rev: str,
    path: str,
) -> bytes | None:
    """Return the exact bytes of ``rev:path``, or ``None`` if absent."""
    done = subprocess.run(
        ["git", "show", f"{rev}:{path}"],
        cwd=root,
        capture_output=True,
        check=False,
    )
    return done.stdout if done.returncode == 0 else None


def make_git_reader(
    rev: str,
    repo_root: os.PathLike[str] | str,
) -> tuple[Callable[[str], bytes | None], dict[str, bytes | None]]:
    """Return a cached ``(read_bytes, cache)`` pair reading blobs at ``rev``."""
    cache: dict[str, bytes | None] = {}

    def read_bytes(path: str) -> bytes | None:
        if path in cache:
            return cache[path]
        value = git_show_blob(repo_root, rev, path)
        cache[path] = value
        return value

    return read_bytes, cache


def resolve_rev(rev: str, repo_root: os.PathLike[str] | str) -> str:
    """Resolve ``rev`` via ``git rev-parse``, raising ``ValueError`` on failure."""
    result = subprocess.run(
        ["git", "rev-parse", rev],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise ValueError(f"cannot resolve rev {rev!r}: {result.stderr.strip()}")
    return result.stdout.strip()


def git_history(root: os.PathLike[str] | str) -> Callable[[str], list[tuple[str, str]]]:
    """Return ``revisions(path)`` yielding ``(short_sha, text)`` per commit."""
    cache: dict[str, list[tuple[str, str]]] = {}

    def revisions(path: str) -> list[tuple[str, str]]:
        if path in cache:
            return cache[path]
        log = subprocess.run(
            ["git", "-C", str(root), "log", "--follow", "--format=%h",
             "--name-only", "--", path],
            capture_output=True,
            text=True,
        ).stdout.split("\n")
        out: list[tuple[str, str]] = []
        sha: str | None = None
        for line in log:
            if not line.strip():
                continue
            if sha is None:
                sha = line.strip()
                continue
            blob = subprocess.run(
                ["git", "-C", str(root), "show", f"{sha}:{line.strip()}"],
                capture_output=True,
                text=True,
            )
            if blob.returncode == 0:
                out.append((sha, blob.stdout))
            sha = None
        cache[path] = out
        return out

    return revisions


def extract_git_archive(
    root: os.PathLike[str] | str,
    commit: str,
    dest: pathlib.Path,
) -> tuple[int, str]:
    """Extract ``git archive <commit>`` into ``dest``; return ``(rc, stderr)``."""
    with subprocess.Popen(
        ["git", "-C", str(root), "archive", commit],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    ) as proc:
        assert proc.stdout is not None
        try:
            with tarfile.open(fileobj=proc.stdout, mode="r|") as archive:
                if hasattr(tarfile, "data_filter"):
                    archive.extractall(dest, filter="data")
                else:
                    archive.extractall(dest)
        except tarfile.TarError:
            proc.stdout.read()
        error = proc.stderr.read().decode() if proc.stderr else ""
        return proc.wait(), error
