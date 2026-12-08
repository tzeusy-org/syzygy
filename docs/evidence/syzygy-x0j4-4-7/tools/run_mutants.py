#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.4.7 (polaris-explanation 0.2.0, the residuals of the review of M1-E, #1206): one mutant per
falsifier the package adds. S1: the session step ends within its bound when a process that left the group holds standard
output (PEX-REQ-050). S2: the placement guard refuses a literal-typed key on a receiver with a callable member, the key a type
predicate, an assertion function or a cast to never can type (PEX-REQ-004). N1: an author's out/ past its limits is not read,
and the attempt ends unreadable-result (PEX-REQ-050).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file that owns
the predicate, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test (AC-6). Every test run gets its own
TMPDIR under a directory this run made, and after each run any process whose command line names that directory (a stub tool,
or the holder it started) is ended: nothing outside this run is matched.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-4-7/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]

TRUN = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
T050 = ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")
TGUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")

RUNNER = "apps/syzygy/src/explain/session-runner.ts"
PUBLISH = "apps/syzygy/src/explain/publish-step.ts"
GUARD = "packages/polaris-explanation/src/placement-guard.test.ts"

MUTANTS = [
    # S1: the step's wait is bounded past a process that left the group and holds standard output
    ("S1-1-no-drain-bound", "PEX-REQ-050", "the step waits for the pipes to close, however long a process outside the group holds them", RUNNER,
     "      timers.push(setTimeout(settle, PIPE_DRAIN_MILLISECONDS));",
     "      void settle;", TRUN),
    ("S1-2-exit-not-taken", "PEX-REQ-050", "the step ends on the pipes' close only, not on the process's exit", RUNNER,
     "      signalGroup('SIGKILL');\n      drain();\n    });",
     "      signalGroup('SIGKILL');\n    });", TRUN),
    # S2: a literal-typed key on a receiver with a callable member
    ("S2-1-callable-member-rule-off", "PEX-REQ-004", "a key typed 'x' by a predicate, an assertion or never reads a callable member", GUARD,
     "} else if (!numberKey(key) && callableMember(node.expression)) {",
     "} else if (!numberKey(key) && false) {", TGUARD),
    ("S2-2-properties-not-read", "PEX-REQ-004", "a receiver whose callable member is a property is not seen", GUARD,
     "|| part.getProperties().some((member) => {",
     "|| false && part.getProperties().some((member) => {", TGUARD),
    ("S2-3-number-key-refused", "PEX-REQ-004", "a number key on such a receiver refused with the rest (list[i])", GUARD,
     "} else if (!numberKey(key) && callableMember(node.expression)) {",
     "} else if (callableMember(node.expression)) {", TGUARD),
    # N1: an author's out/ past its limits is not read
    ("N1-1-step-measures-nothing", "PEX-REQ-050", "an oversized out/ taken as a completed attempt's result", RUNNER,
     "          if ((await measureOut(path.join(directory, 'out'))).over) unread = OUT_LIMIT_REASON;",
     "          void measureOut;", T050),
    ("N1-2-entry-limit-raised", "PEX-REQ-050", "an out/ with more entries than the limit taken", PUBLISH,
     "export const OUT_LIMITS = { files: 1_000, bytes: 32 * 1024 * 1024 } as const;",
     "export const OUT_LIMITS = { files: 1_000_000, bytes: 32 * 1024 * 1024 } as const;", T050),
    ("N1-3-byte-limit-raised", "PEX-REQ-050", "an out/ with more bytes than the limit taken", PUBLISH,
     "export const OUT_LIMITS = { files: 1_000, bytes: 32 * 1024 * 1024 } as const;",
     "export const OUT_LIMITS = { files: 1_000, bytes: 64 * 1024 * 1024 } as const;", T050),
    ("N1-4-stand-in-read-whole", "PEX-REQ-050", "a stand-in's recorded result past the limits read and published", PUBLISH,
     "    if ((await measureOut(directory)).over) return { fault: `the author result ${directory} is not read: ${OUT_LIMIT_REASON}` };",
     "    void measureOut;", T050),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x0j4-4-7-mutants-"))


def end_strays(tmp: Path) -> None:
    """Ends any process whose command line names this test run's TMPDIR: the stub tools and holders it started, nothing else."""
    subprocess.run(["pkill", "-KILL", "-u", str(os.getuid()), "-f", str(tmp) + "/"], capture_output=True)


def run_tests(project: str, files: list[str]) -> dict:
    tmp = Path(tempfile.mkdtemp(dir=RUN_ROOT))
    with tempfile.TemporaryDirectory() as scratch:
        report = Path(scratch) / "report.json"
        proc = subprocess.run(
            ["npx", "vitest", "run", "--project", project, *files, "--reporter=json", f"--outputFile={report}"],
            cwd=ROOT, capture_output=True, text=True, timeout=900, env={**os.environ, "TMPDIR": str(tmp)})
        end_strays(tmp)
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
        "title": "syzygy-x0j4.4.7 rule-6 mutants: the residuals of the M1-E review (S1 the step's bound past a detached holder, S2 the guard's predicate, assertion and never routes, N1 the out/ limits)",
        "bead": "syzygy-x0j4.4.7",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-4-7/tools/run_mutants.py",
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
    sys.exit(main())
