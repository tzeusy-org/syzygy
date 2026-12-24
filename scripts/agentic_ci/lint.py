"""Check that every script and source file the type checker does not cover at least parses.

TypeScript sources are covered by ``npm run typecheck`` under strict options. This covers
the rest: Python (syntax, and any warning the compiler gives), JavaScript modules, JSON and
shell. It prints one summary line, ``lint: N files, M failed``.
"""

from __future__ import annotations

import concurrent.futures
import json
import pathlib
import subprocess
import sys
import warnings

SKIPPED = (".claude/", ".codex/")  # vendored byte-for-byte; never edited here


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
    paths = [
        path
        for path in listed.decode("utf-8").split("\0")
        if path.endswith((".py", ".mjs", ".cjs", ".js", ".json", ".sh")) and not path.startswith(SKIPPED)
    ]
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        found = [(path, problem) for path, problem in zip(paths, pool.map(problem_in, paths)) if problem]
    for path, problem in found:
        print(f"{path}: {problem}")
    print(f"lint: {len(paths)} files, {len(found)} failed")
    return 1 if found or not paths else 0


if __name__ == "__main__":
    sys.exit(main())
