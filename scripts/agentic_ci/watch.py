"""Judge main again after it landed: ``python3 scripts/agentic_ci/watch.py [--last-seen COMMIT] [--report FILE]`` (CC-LAND-7).

Runs in its own full clone, checked out at the head to judge. The head must descend from the
last one the watcher saw, and the head's own gate must pass with nothing reused.

Every commit that arrived since then must also look like one ``land`` pushed: one parent, and
the trailers CC-LAND-5 asks for. That is how a push that went around ``land`` is noticed.

Exit 0: main is good. Exit 1: main is broken, was rewritten or took a commit around ``land``;
the report says which. Exit 2: this host could not judge, so there is no report and the head is still unjudged.
"""

from __future__ import annotations

import argparse
import pathlib
import subprocess
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import common  # noqa: E402
import land  # noqa: E402
from common import EXIT_PASS, EXIT_REPOSITORY, HostFailure, Repo, RepositoryFailure, say  # noqa: E402

REPORT_LINES = 80
REPORT_CHARACTERS = 50_000  # GitHub refuses an issue of 65,536
EARLIER_ROUTE = ".github/workflows/node-ci.yml"  # while this file stood, changes arrived by pull request


def rewritten(repo: Repo, last_seen: str, head: str) -> bool:
    """Whether ``head`` no longer descends from ``last_seen``. In a full clone, an absent commit is not an ancestor."""
    if repo.git("cat-file", "-e", f"{last_seen}^{{commit}}", check=False).returncode != 0:
        return True
    return repo.git("merge-base", "--is-ancestor", last_seen, head, check=False).returncode != 0


def around_land(repo: Repo, last_seen: str, head: str) -> list[str]:
    """What shows that a commit after ``last_seen`` was not pushed by ``land``."""
    found = []
    for line in repo.text("rev-list", "--reverse", "--first-parent", "--parents", f"{last_seen}..{head}").splitlines():
        commit, *parents = line.split()
        if parents and repo.git("cat-file", "-e", f"{parents[0]}:{EARLIER_ROUTE}", check=False).returncode == 0:
            continue
        if len(parents) != 1:
            found.append(f"`{commit}` has {len(parents)} parents. `land` pushes single commits, so this one went around it.")
            continue
        try:
            land.check_trailers(repo, repo.git("log", "-1", "--format=%B", commit).stdout.decode("utf-8", "replace"), parents[0], commit)
        except RepositoryFailure as problem:
            found.append(f"`{commit}` went around `land`, which would have refused it: {problem}")
    return found


def judge(repo: Repo, head: str) -> tuple[int, str]:
    """The exit status and output of the head's own gate, run cold. A pass counts only with its marker."""
    tree = repo.tree(head)
    common.marker_path(repo, tree).unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(prefix="watch-gate-") as directory:
        package = common.extract_package(repo, head, pathlib.Path(directory))
        command = [sys.executable, "-I", "-B", str(package / "gate.py"), "--no-reuse", head]
        gate = subprocess.Popen(
            command, cwd=repo.root, env=common.caller_git_env(), stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace",
        )
        assert gate.stdout is not None
        lines = []
        for line in gate.stdout:
            print(line, end="", flush=True)
            lines.append(line)
        status = gate.wait()
    if status == EXIT_PASS and common.read_marker(repo, tree) is None:
        return EXIT_REPOSITORY, "".join(lines) + "The gate exited 0 but left no pass marker.\n"
    return status, "".join(lines)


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
    elif args.last_seen:
        problems += around_land(repo, args.last_seen, head)
    try:
        status, output = judge(repo, head)
    except RepositoryFailure as problem:
        status, output = EXIT_REPOSITORY, f"{problem}\n"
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
    if len(report) > REPORT_CHARACTERS:
        report = report[:REPORT_CHARACTERS] + "\n```\n\nThe rest is in the run's logs."
    say(f"WATCH FAIL {head}\n{report}")
    if args.report:
        common.write_atomically(args.report, report + "\n")
    return EXIT_REPOSITORY


if __name__ == "__main__":
    common.exit_with(main)
