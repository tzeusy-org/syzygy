"""Check that every script and source file the type checker does not cover at least parses.

TypeScript sources are covered by ``npm run typecheck`` under strict options. This covers
the rest: Python (syntax, and any warning the compiler gives), JavaScript modules, JSON and
shell. It also refuses the ways a test can exist and never count: a file named like a test
where no runner looks, and a test that retries, is expected to fail or is skipped in Python.
It prints one summary line, ``lint: N files, M failed``.
"""

from __future__ import annotations

import concurrent.futures
import json
import pathlib
import re
import subprocess
import sys
import warnings

SKIPPED = (".claude/", ".codex/")  # vendored byte-for-byte; never edited here


RUN_BY_VITEST = re.compile(r"(?:apps|packages)/[^/]+/src/.+\.test\.ts")
RUN_BY_UNITTEST = re.compile(r"scripts/tests/test_\w+\.py")
LOOKS_LIKE_A_TEST = re.compile(r"\.(?:test|spec)\.[\w.]+$|(?:^|/)test_[^/]*\.py[^/]*$|_test\.py[^/]*$|(?:^|/)__tests__/", re.I)
MUTED_TS = re.compile(r"[{,]\s*retry\s*:|\b(?:it|test|describe)(?:\.\w+)*\.fails\b")
MUTED_PY = re.compile(r"\b(?:unittest\.)?(?:skip|skipIf|skipUnless|expectedFailure)\b\s*[(\n]|\.skipTest\(|\bSkipTest\b")


def hidden_test(path: str, text: str) -> str | None:
    """Why ``path`` holds a test that never counts, or None."""
    if RUN_BY_VITEST.fullmatch(path) or re.fullmatch(r"(?:.*/)?vitest[^/]*\.ts", path):
        found = MUTED_TS.search(text)
        return f"a test must not retry or be expected to fail: {found.group(0)!r}" if found else None
    if path.startswith("scripts/tests/") and path.endswith(".py"):
        found = MUTED_PY.search(text)
        if found:
            return f"a test must not be skipped or expected to fail: {found.group(0)!r}"
        if not RUN_BY_UNITTEST.fullmatch(path) and re.search(r"^class \w+\(.*TestCase\)", text, re.M):
            return "holds tests, but unittest discovers only scripts/tests/test_*.py"
        return None
    if LOOKS_LIKE_A_TEST.search(path) and not RUN_BY_UNITTEST.fullmatch(path):
        return "is named like a test, but no runner looks here"
    return None


def problem_in(path: str) -> str | None:
    if path.endswith(".py"):
        source = pathlib.Path(path).read_bytes()
        with warnings.catch_warnings():
            warnings.simplefilter("error")
            try:
                compile(source, path, "exec", dont_inherit=True)
            except (SyntaxError, ValueError, Warning) as error:
                return str(error)
        return None
    if path.endswith(".json"):
        try:
            json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
        except ValueError as error:
            return str(error)
        return None
    command = ["bash", "-n", path] if path.endswith(".sh") else ["node", "--check", path]
    done = subprocess.run(command, capture_output=True, text=True, check=False)
    return None if done.returncode == 0 else (done.stderr.strip() or f"exit {done.returncode}")


def main() -> int:
    listed = subprocess.run(["git", "ls-files", "-z"], capture_output=True, check=True).stdout
    tracked = [path for path in listed.decode("utf-8").split("\0") if path and not path.startswith(SKIPPED)]
    paths = [
        path
        for path in tracked
        if path.endswith((".py", ".mjs", ".cjs", ".js", ".json", ".sh"))
    ]
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        found = [(path, problem) for path, problem in zip(paths, pool.map(problem_in, paths)) if problem]
    for path in tracked:
        reads = path.endswith((".ts", ".py"))
        problem = hidden_test(path, pathlib.Path(path).read_text(encoding="utf-8", errors="replace") if reads else "")
        if problem:
            found.append((path, problem))
    for path, problem in found:
        print(f"{path}: {problem}")
    print(f"lint: {len(paths)} files, {len(found)} failed")
    return 1 if found or not paths else 0


if __name__ == "__main__":
    sys.exit(main())
