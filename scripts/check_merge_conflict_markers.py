#!/usr/bin/env python3
"""Reject unresolved Git conflict delimiters in the checked-out commit."""

from __future__ import annotations

import argparse
from pathlib import Path
import re
import subprocess
import sys

_SCRIPTS_DIR = str(Path(__file__).resolve().parent)
if _SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, _SCRIPTS_DIR)
from syzygy_gov.gitio import run_git
from syzygy_gov.report import is_raw_review as _is_raw_review

START = b"<<<<<<< "
DIVIDER = b"======="
END = b">>>>>>> "
FENCE = re.compile(rb"^ {0,3}(`{3,}|~{3,})")


def marker_lines(body: bytes) -> list[int]:
    """Find delimiters at physical line starts outside fenced examples."""
    findings: list[int] = []
    pending_dividers: list[int] | None = None
    fence = b""
    for number, line in enumerate(body.splitlines(), 1):
        match = FENCE.match(line)
        if match:
            delimiter, info = match[1], line[match.end():]
            if fence:
                if delimiter.startswith(fence) and not info.strip(b" \t"):
                    fence = b""
                continue
            if delimiter.startswith(b"~") or b"`" not in info:
                fence = delimiter
                continue
        if fence:
            continue
        if line.startswith(START):
            findings.append(number)
            if pending_dividers is None:
                pending_dividers = []
        elif line.startswith(END):
            if pending_dividers is not None:
                findings.extend(pending_dividers)
            findings.append(number)
            pending_dividers = None
        elif line == DIVIDER and pending_dividers is not None:
            pending_dividers.append(number)
    return sorted(findings)


def git(repo: Path, *args: str, no_match_is_ok: bool = False) -> bytes:
    result = run_git(repo, "--no-replace-objects", *args)
    if no_match_is_ok and result.returncode == 1:
        return b""
    result.check_returncode()
    return result.stdout


def scan(repo: Path, commit: str) -> tuple[int, list[tuple[str, int]]]:
    """Select candidate Git blobs, then classify exact bytes and report lines."""
    tree = git(repo, "ls-tree", "-r", "-z", commit)
    regular_blobs = {}
    for row in tree.split(b"\0")[:-1]:
        entry, path = row.split(b"\t", 1)
        mode, _, oid = entry.split(b" ")
        if mode in (b"100644", b"100755"):
            regular_blobs[path] = oid.decode("ascii")

    # A substring search also selects CR-only line endings. Force byte
    # searches independent of attributes, then exclude NUL-bearing blobs.
    candidates = git(
        repo, "grep", "-a", "-l", "-z", "-F", "--full-name", "--no-textconv",
        "--no-recurse-submodules", "-e", START.decode(), "-e", END.decode(),
        commit, "--", no_match_is_ok=True,
    )
    findings = []
    for candidate in candidates.split(b"\0")[:-1]:
        path = candidate.split(b":", 1)[1]
        if path not in regular_blobs:
            continue
        name = path.decode("utf-8", errors="surrogateescape")
        if name.endswith("-RAW.md") and _is_raw_review(name):
            continue
        body = git(repo, "cat-file", "blob", regular_blobs[path])
        if b"\0" not in body:
            findings.extend((name, line) for line in marker_lines(body))
    return len(regular_blobs), findings


def check(repo: Path) -> int:
    try:
        commit = git(repo, "rev-parse", "--verify", "HEAD^{commit}").strip().decode("ascii")
        population, findings = scan(repo, commit)
    except (OSError, subprocess.CalledProcessError):
        print("FAIL: unable to inspect the checked-out Git commit", file=sys.stderr)
        return 1

    for name, line in findings:
        print(f"{name!r}:{line}: unresolved merge conflict delimiter", file=sys.stderr)
    verdict = "FAIL" if findings else "PASS"
    print(f"{verdict}: {len(findings)} merge conflict delimiters in "
          f"{population} tracked regular blobs at {commit}")
    return int(bool(findings))


def main() -> int:
    argparse.ArgumentParser(description=__doc__).parse_args()
    return check(Path.cwd())


if __name__ == "__main__":
    raise SystemExit(main())
