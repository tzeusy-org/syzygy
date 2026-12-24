"""Judge main again after it landed: ``python3 scripts/agentic_ci/watch.py [--last-seen COMMIT] [--report FILE]`` (CC-LAND-7).

Runs in its own full clone, checked out at the head to judge. The head must descend from the
last one the watcher saw, and the head's own gate must pass with nothing reused.

Exit 0: main is good. Exit 1: main is broken or its history was rewritten; the report says
which. Exit 2: this host could not judge, so there is no report and the head is still unjudged.
"""

from __future__ import annotations

import argparse
import pathlib
import subprocess
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import common  # noqa: E402
from common import EXIT_PASS, EXIT_REPOSITORY, HostFailure, Repo, say  # noqa: E402

REPORT_LINES = 80


def rewritten(repo: Repo, last_seen: str, head: str) -> bool:
    """Whether ``head`` no longer descends from ``last_seen``. In a full clone, an absent commit is not an ancestor."""
    if repo.git("cat-file", "-e", f"{last_seen}^{{commit}}", check=False).returncode != 0:
        return True
    return repo.git("merge-base", "--is-ancestor", last_seen, head, check=False).returncode != 0


def judge(repo: Repo, head: str) -> tuple[int, str]:
    """The exit status and output of the head's own gate, run cold."""
    with tempfile.TemporaryDirectory(prefix="watch-gate-") as directory:
        package = common.extract_package(repo, head, pathlib.Path(directory))
        command = [sys.executable, "-B", str(package / "gate.py"), "--no-reuse", head]
        gate = subprocess.Popen(
            command, cwd=repo.root, env=common.caller_git_env(), stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace",
        )
        assert gate.stdout is not None
        lines = []
        for line in gate.stdout:
            print(line, end="", flush=True)
            lines.append(line)
        return gate.wait(), "".join(lines)


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="watch", description="Judge the head of main independently.")
    parser.add_argument("--last-seen", default="", help="the head the previous watch judged")
    parser.add_argument("--report", type=pathlib.Path, help="where to write what is wrong with main")
    args = parser.parse_args(argv)
    repo = Repo(pathlib.Path.cwd())
    if repo.text("rev-parse", "--is-shallow-repository") != "false":
        raise HostFailure("a shallow clone cannot show whether main was rewritten")
    head = repo.commit("HEAD")
    problems = []
    if args.last_seen and rewritten(repo, args.last_seen, head):
        problems.append(f"`main` was rewritten: `{head}` does not descend from `{args.last_seen}`, which an earlier watch saw.")
    status, output = judge(repo, head)
    if status not in (EXIT_PASS, EXIT_REPOSITORY):
        # A rewrite is known whatever the gate could do; only an unjudged head stays unreported.
        if not problems:
            raise HostFailure(f"the gate could not judge {head[:12]} here (exit {status})")
        problems.append(f"The gate could not judge this head on the watcher's host (exit {status}).")
    elif status == EXIT_REPOSITORY:
        tail = "".join(output.splitlines(keepends=True)[-REPORT_LINES:]).replace("```", "'''")
        problems.append(f"The gate fails on `{head}`.\n\n```\n{tail}```")
    if not problems:
        say(f"WATCH PASS {head}")
        return EXIT_PASS
    report = "\n\n".join([*problems, "What to do: CC-LAND-6. Look for an existing fix, then revert the landing or fix it forward."])
    say(f"WATCH FAIL {head}\n{report}")
    if args.report:
        common.write_atomically(args.report, report + "\n")
    return EXIT_REPOSITORY


if __name__ == "__main__":
    common.exit_with(main)
