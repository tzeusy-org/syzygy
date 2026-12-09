#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.36: the session namespace closes the unix-socket routes to processes outside it. One mutant
per falsifier of what it hides (/tmp, HOME), of the read-only state of what it hides and binds back, of the abstract socket
scope, of the environment the scope hands on, and of the HOME a namespace is set up at, each observed through the real
launcher's integration file (its stand-in child tries the sockets and the writes; the checker's own listeners count what
they accept).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made; set
MUTANT_TMP_ROOT to a short directory (about 35 bytes or fewer), since the integration tier refuses a TMPDIR over 52 bytes.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-36/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]

TRUNNER = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
RUNNER = "apps/syzygy/src/explain/session-runner.ts"

MUTANTS = [
    ("H1-tmp-not-hidden", "PEX-REQ-005", "/tmp is not hidden: a session reaches the unix sockets under it", RUNNER,
     "export const HIDDEN = ['/tmp', '/run/user'] as const;", "export const HIDDEN = ['/run/user'] as const;", TRUNNER),
    ("H2-home-not-hidden", "PEX-REQ-005", "HOME is not hidden: a session reaches the unix sockets and files under it", RUNNER,
     "  const hidden = [...HIDDEN, places.home];", "  const hidden = [...HIDDEN];", TRUNNER),
    ("H3-hidden-writable", "PEX-REQ-005", "the empty file systems stay writable, so a write under /tmp or HOME succeeds inside", RUNNER,
     "    ...hidden.flatMap((place) => ['--remount-ro', place]),\n", "", TRUNNER),
    ("H4-bound-back-writable", "PEX-REQ-005", "a path bound back into HOME is writable", RUNNER,
     "['--ro-bind-try', place, place]", "['--bind-try', place, place]", TRUNNER),
    ("S1-abstract-not-scoped", "PEX-REQ-005", "the scope is never applied: a session reaches abstract sockets", RUNNER,
     "  'if fd < 0 or libc.prctl(38, L(1), L(0), L(0), L(0)) != 0 or libc.syscall(L(446), L(fd), L(0)) != 0:',",
     "  'if fd < 0:',", TRUNNER),
    ("S2-scope-left-out", "PEX-REQ-005", "the program runs without the scope's Python", RUNNER,
     "    '--', namespace.python, '-I', '-S', '-c', ABSTRACT_SOCKET_SCOPE,", "    '--',", TRUNNER),
    ("S3-python-environment-handed-on", "PEX-REQ-005", "the program gets Python's environment, not the namespace's", RUNNER,
     "  \"os.execvpe(sys.argv[1], sys.argv[1:], dict(os.fsdecode(entry).split('=', 1) for entry in environ if b'=' in entry))\",",
     "  'os.execvp(sys.argv[1], sys.argv[1:])',", TRUNNER),
    ("E1-root-home-accepted", "PEX-REQ-005", "a HOME of / sets up a namespace", RUNNER,
     "path.isAbsolute(home) && path.resolve(home) !== '/' ?", "path.isAbsolute(home) ?", TRUNNER),
    ("E2-relative-home-accepted", "PEX-REQ-005", "a relative HOME sets up a namespace", RUNNER,
     "path.isAbsolute(home) && path.resolve(home) !== '/' ?", "path.resolve(home) !== '/' ?", TRUNNER),
    ("E3-launch-home-not-judged", "PEX-REQ-005", "a start whose HOME changed to / after the preflight starts the tool", RUNNER,
     "        if (home === undefined) {\n          const why", "        if (false) {\n          const why", TRUNNER),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


# Short: the e2e capture tests start Chrome under the run's TMPDIR, below about 83 bytes of the test runner's and the test's own
# directories, and its socket's path may not pass 107 bytes. So the root is MUTANT_TMP_ROOT when given, else the system's
# temporary directory, and each run's TMPDIR under it is a counter.
RUN_ROOT = Path(tempfile.mkdtemp(prefix="m36-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
RUNS = [0]


def run_tests(project: str, files: list[str]) -> dict:
    RUNS[0] += 1
    tmp = RUN_ROOT / str(RUNS[0])
    tmp.mkdir()
    with tempfile.TemporaryDirectory() as scratch:
        report = Path(scratch) / "report.json"
        proc = subprocess.run(
            ["npx", "vitest", "run", "--project", project, *files, "--reporter=json", f"--outputFile={report}"],
            cwd=ROOT, capture_output=True, text=True, timeout=900, env={**os.environ, "TMPDIR": str(tmp)})
        tests: list[tuple[str, str]] = []
        if report.exists():
            data = json.loads(report.read_text())
            for result in data.get("testResults", []):
                for case in result.get("assertionResults", []):
                    tests.append((case["fullName"], case["status"]))
        return {
            "exitCode": proc.returncode,
            "total": len(tests),
            "failed": sorted(name for name, status in tests if status == "failed"),
            "states": sorted(tests),
        }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    if git("status", "--porcelain", "--untracked-files=no") != "":
        print("the tracked tree is not clean; commit first", file=sys.stderr)
        return 2
    commit = git("rev-parse", "HEAD")
    subjects = sorted({mutant[3] for mutant in MUTANTS})
    subject_digests = {path: sha256((ROOT / path).read_bytes()) for path in subjects}

    selections: dict[str, list[str]] = {}
    for _id, _req, _fal, _file, _old, _new, (project, test) in MUTANTS:
        selections.setdefault(project, [])
        if test not in selections[project]:
            selections[project].append(test)
    unmutated = []
    for attempt in (1, 2):
        for project, files in sorted(selections.items()):
            result = run_tests(project, files)
            unmutated.append({"attempt": attempt, "project": project, "files": files, "exitCode": result["exitCode"],
                              "total": result["total"], "failed": result["failed"], "states": result["states"]})
    by_project = {}
    for entry in unmutated:
        by_project.setdefault(entry["project"], []).append(entry["states"])
    identical = all(runs[0] == runs[1] for runs in by_project.values())
    green = all(entry["exitCode"] == 0 and entry["failed"] == [] and entry["total"] > 0 for entry in unmutated)

    records = []
    for mutant_id, requirement, falsifier, file, old, new, (project, test) in MUTANTS:
        target = ROOT / file
        original = target.read_bytes()
        text = original.decode("utf-8")
        if old is None:
            mutated, old_written = text + new, "<end of file>"
        else:
            if text.count(old) != 1:
                print(f"{mutant_id}: the old fragment occurs {text.count(old)} times in {file}", file=sys.stderr)
                return 2
            mutated, old_written = text.replace(old, new), old
        target.write_bytes(mutated.encode("utf-8"))
        try:
            result = run_tests(project, [test])
        finally:
            target.write_bytes(original)
        restored = sha256(target.read_bytes()) == subject_digests[file]
        killed = result["total"] > 0 and len(result["failed"]) > 0
        records.append({
            "id": mutant_id, "requirement": requirement, "falsifier": falsifier, "file": file,
            "subjectSha256": subject_digests[file], "old": old_written, "new": new,
            "command": f"npx vitest run --project {project} {test}",
            "exitCode": result["exitCode"], "total": result["total"], "failedTests": result["failed"],
            "outcome": "killed" if killed else "survived", "restored": restored,
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.36 rule-6 mutants: the session namespace hides HOME, /tmp and /run/user and scopes abstract unix sockets",
        "bead": "syzygy-x0j4.36",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-36/tools/run_mutants.py",
        "unmutatedRunsGreen": green,
        "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "of": len(records),
    }
    Path(args.out).write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    try:
        status = main()
    finally:
        shutil.rmtree(RUN_ROOT, ignore_errors=True)
    sys.exit(status)
