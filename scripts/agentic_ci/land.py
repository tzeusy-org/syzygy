"""Land the current branch on main: ``python3 scripts/agentic_ci/land.py`` (CC-LAND-1, CC-LAND-4, CC-LAND-5).

The branch is combined with the latest main and squashed into one commit without touching
the worktree. The gate judges that exact commit, and only that commit is pushed, as a plain
fast-forward. Until the push succeeds, the branch and the worktree are as they were.
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import common  # noqa: E402
from common import EXIT_HOST, EXIT_PASS, HostFailure, Repo, RepositoryFailure, say  # noqa: E402

REMOTE = "origin"
LANDING = "main"
ATTEMPTS = 5
BASE_REF = "refs/agentic-ci/landing"

# A change to any of these decides what later changes must pass, so it is never landed unreviewed.
HIGH_RISK = (
    "scripts/agentic_ci/", "scripts/governance_checks/", "scripts/syzygy_gov/battery.py", "scripts/battery.json",
    "scripts/run_battery.py", "scripts/check_governance.py", "scripts/check_unit_tmpdir", "scripts/check_test_tiers.mjs",
    "scripts/check_node_segment_rules.mjs", "scripts/clean_build.mjs", "vitest.", "package.json", "tsconfig",
    "packages/cap1-system/vitest.config.ts", ".github/workflows/",
)
TEST_FILE = re.compile(r"(?:\.test\.ts|(?:^|/)test_[^/]*\.py)$")
SPEC_FILE = re.compile(r"^openspec/(?:specs|changes/(?!archive/)[^/]+)/.*spec\.md$")
REQUIREMENT = re.compile(r"^#{2,4} Requirement: *([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-REQ-\d+[a-z]?|REQ-[a-z0-9-]+-\d+)\b", re.M)
REVIEW = re.compile(r"none — \S.*|[1-9]\d* rounds? — \S.*|[1-9]\d* round\(s\) — \S.*")


# ------------------------------------------------------------------ trailers


def trailers(repo: Repo, message: str) -> dict[str, list[str]]:
    """The trailers git itself reads from a commit message, keyed in lower case."""
    out = repo.git("interpret-trailers", "--parse", "--unfold", stdin=message.encode()).stdout.decode()
    found: dict[str, list[str]] = {}
    for line in out.splitlines():
        key, separator, value = line.partition(":")
        if separator:
            found.setdefault(key.strip().lower(), []).append(value.strip())
    return found


def requirements(repo: Repo, commit: str) -> set[str]:
    """Every requirement identifier the commit's live specifications define."""
    names = repo.git("ls-tree", "-r", "-z", "--name-only", "--full-tree", commit, "--", "openspec/").stdout
    found: set[str] = set()
    for path in names.decode("utf-8", "replace").split("\0"):
        if SPEC_FILE.match(path):
            found |= set(REQUIREMENT.findall(repo.git("cat-file", "blob", f"{commit}:{path}").stdout.decode("utf-8", "replace")))
    return found


def changes(repo: Repo, base: str, tip: str) -> list[tuple[str, str]]:
    """Each changed path with its status letter. A rename reads as a deletion and an addition."""
    fields = repo.git("diff", "--name-status", "--no-renames", "--no-ext-diff", "-z", base, tip).stdout.decode("utf-8", "replace").split("\0")
    return list(zip(fields[0::2], fields[1::2]))


def check_trailers(repo: Repo, message: str, base: str, tip: str) -> None:
    """Refuse a commit whose message does not record what CC-LAND-5 asks of this change."""
    found = trailers(repo, message)
    problems = []
    reviews = found.get("review", [])
    if len(reviews) != 1 or not REVIEW.fullmatch(reviews[0]):
        problems.append(
            "the tip commit needs exactly one trailer, either `Review: none — <reason>` or `Review: <N> round(s) — <summary>`"
            + (f"; found {reviews}" if reviews else "")
        )
    elif reviews[0].startswith("none"):
        changed = changes(repo, base, tip)
        risky = sorted(path for _, path in changed if path.startswith(HIGH_RISK))
        gone = sorted(path for status, path in changed if status == "D" and TEST_FILE.search(path))
        if risky:
            problems.append(f"`Review: none` is not allowed when the gate, landing, runner or its configuration changes: {', '.join(risky[:5])}")
        if gone:
            problems.append(f"`Review: none` is not allowed when a test file is deleted or moved: {', '.join(gone[:5])}")
    before, after = requirements(repo, base), requirements(repo, tip)
    if after - before and not any(found.get("scope-review", [])):
        problems.append(f"new requirements need a `Scope-Review:` trailer: {', '.join(sorted(after - before))}")
    named = set(re.split(r"[,\s]+", " ".join(found.get("removes-requirements", [])))) - {""}
    if named != before - after:
        unnamed, wrong = sorted((before - after) - named), sorted(named - (before - after))
        if unnamed:
            problems.append(f"removed requirements missing from `Removes-Requirements:` (is the branch built on an old specification?): {', '.join(unnamed)}")
        if wrong:
            problems.append(f"`Removes-Requirements:` names requirements this change does not remove: {', '.join(wrong)}")
    if problems:
        raise RepositoryFailure("\n  ".join(["the tip commit's message is not ready to land:", *problems]))


# ------------------------------------------------------------------ the candidate


def fetch_landing(repo: Repo) -> str:
    """The remote's landing commit, through a private ref that leaves FETCH_HEAD and origin/main alone."""
    done = repo.git(
        "fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--no-auto-maintenance", "--refmap=",
        REMOTE, f"+refs/heads/{LANDING}:{BASE_REF}", check=False,
    )
    if done.returncode != 0:
        raise HostFailure(f"could not fetch {LANDING}: {done.stderr.decode('utf-8', 'replace').strip()}")
    return repo.commit(BASE_REF)


def squashed_message(repo: Repo, base: str, tip: str) -> str:
    """The tip's own message, with the subjects of the earlier commits listed above its trailers."""
    message = repo.git("log", "-1", "--format=%B", tip).stdout.decode("utf-8").rstrip("\n")
    earlier = repo.text("log", "--reverse", "--no-merges", "--format=%s", f"{tip}^@", "--not", base).splitlines()
    if not earlier:
        return message + "\n"
    listing = "Squashed from:\n" + "\n".join(f"- {subject}" for subject in earlier)
    body, separator, last = message.rpartition("\n\n")
    if separator and trailers(repo, message):
        return f"{body}\n\n{listing}\n\n{last}\n"
    return f"{message}\n\n{listing}\n"


def build_candidate(repo: Repo, base: str, tip: str) -> str:
    """One commit on top of ``base`` holding the branch's whole change. Creates objects only."""
    if repo.git("merge-base", "--is-ancestor", tip, base, check=False).returncode == 0:
        raise RepositoryFailure(f"nothing to land: {LANDING} already holds this branch")
    merged = repo.git("merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", base, tip, check=False)
    if merged.returncode == 1:
        paths = [path for path in merged.stdout.decode("utf-8", "replace").split("\0")[1:] if path]
        raise RepositoryFailure(
            f"the branch conflicts with {LANDING} in {', '.join(paths)}. Nothing was changed. "
            f"Rebase or merge {REMOTE}/{LANDING}, resolve the conflict and run land again."
        )
    if merged.returncode != 0:
        raise HostFailure(f"git merge-tree failed: {merged.stderr.decode('utf-8', 'replace').strip()}")
    tree = merged.stdout.split(b"\0")[0].decode().strip()
    if tree == repo.tree(base):
        raise RepositoryFailure(f"nothing to land: {LANDING} already has every change of this branch")
    name, email, date = repo.git("log", "-1", "--format=%an%x00%ae%x00%aI", tip).stdout.decode().rstrip("\n").split("\0")
    env = {**common.caller_git_env(), "GIT_AUTHOR_NAME": name, "GIT_AUTHOR_EMAIL": email, "GIT_AUTHOR_DATE": date}
    message = squashed_message(repo, base, tip)
    return repo.git("commit-tree", tree, "-p", base, "-F", "-", stdin=message.encode(), env=env).stdout.decode().strip()


# ------------------------------------------------------------------ gate and push


def run_gate(repo: Repo, commit: str) -> None:
    """Run the gate the commit itself carries, and require its exit status and its marker."""
    tree = repo.tree(commit)
    with tempfile.TemporaryDirectory(prefix="land-gate-") as directory:
        package = common.extract_package(repo, commit, pathlib.Path(directory))
        command = [sys.executable, "-B", str(package / "gate.py"), commit]
        status = subprocess.run(command, cwd=repo.root, env=common.caller_git_env(), check=False).returncode
    if status == EXIT_HOST:
        raise HostFailure("the gate could not judge this commit on this host; nothing was pushed")
    if status != EXIT_PASS:
        raise RepositoryFailure(f"the gate failed (exit {status}); nothing was pushed")
    if common.read_marker(repo, tree) is None:
        raise RepositoryFailure(f"the gate exited 0 but left no pass marker for tree {tree[:12]}; nothing was pushed")


def push(repo: Repo, commit: str, base: str) -> bool:
    """Push the judged commit as a fast-forward. False when main moved first; an error when it did not."""
    done = repo.git("push", "--quiet", "--no-verify", REMOTE, f"{commit}:refs/heads/{LANDING}", check=False)
    if done.returncode == 0:
        return True
    if fetch_landing(repo) != base:
        return False
    raise RepositoryFailure(f"{REMOTE} refused the push although {LANDING} did not move:\n{done.stderr.decode('utf-8', 'replace').strip()}")


def advance_branch(repo: Repo, branch: str, tip: str, landed: str) -> None:
    """Move the local branch to the landed commit, unless work was added while the gate ran."""
    current = repo.text("symbolic-ref", "--quiet", "HEAD")
    head = repo.commit("HEAD")
    if current == branch and head == tip and not repo.dirt():
        repo.git("reset", "--quiet", "--keep", landed)
        return
    say(f"{branch.removeprefix('refs/heads/')} changed while landing, so it was left alone. To carry the new work onto {LANDING}:")
    say(f"  git rebase --onto {landed} {tip} {branch.removeprefix('refs/heads/')}")


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="land", description=f"Gate the current branch and push it to {LANDING}.")
    parser.add_argument("--dry-run", action="store_true", help="do everything except the push")
    args = parser.parse_args(argv)
    repo = Repo(pathlib.Path.cwd())
    head = repo.git("symbolic-ref", "--quiet", "HEAD", check=False).stdout.decode().strip()
    if not head:
        raise RepositoryFailure("HEAD is detached; land runs from a work branch")
    if head == f"refs/heads/{LANDING}":
        raise RepositoryFailure(f"land runs from a work branch, not from {LANDING}")
    repo.require_clean()
    tip = repo.commit("HEAD")
    message = repo.git("log", "-1", "--format=%B", tip).stdout.decode("utf-8")
    base = fetch_landing(repo)
    fork = repo.text("merge-base", base, tip)
    check_trailers(repo, message, fork, tip)  # before the wait and the gate, so a missing trailer fails at once

    with common.exclusive_lock(repo.store / "land.lock", "another landing from this clone") as waited:
        for attempt in range(1, ATTEMPTS + 1):
            base = fetch_landing(repo)
            candidate = build_candidate(repo, base, tip)
            check_trailers(repo, repo.git("log", "-1", "--format=%B", candidate).stdout.decode("utf-8"), base, candidate)
            say(f"land: attempt {attempt} of {ATTEMPTS}, {candidate[:12]} on {LANDING} {base[:12]}")
            started = time.monotonic()
            run_gate(repo, candidate)
            gated = time.monotonic() - started
            if args.dry_run:
                say(f"DRY RUN: {candidate} passed and was not pushed")
                return EXIT_PASS
            if push(repo, candidate, base):
                advance_branch(repo, head, tip, candidate)
                say(f"LANDED {candidate} on {LANDING} (waited {waited:.0f} s for the lock, gated for {gated:.0f} s)")
                return EXIT_PASS
            say(f"{LANDING} moved during the gate; starting again from its new tip")
    raise RepositoryFailure(f"{LANDING} moved during each of {ATTEMPTS} attempts; nothing was pushed")


if __name__ == "__main__":
    common.exit_with(main)
