#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.42: Recipe v13 coach turn budget (sessions.coach.maxTurns=30),
coach.md turn-budget pacing instruction, consistent recipe version 13 headings across all five
instruction files, and PEX-REQ-005 non-execution guard on coach.md.

Each mutant replaces one exact fragment (`old`, which must occur exactly once) with `new` in the
subject file, runs the targeted tests, records the outcome, and restores the file byte for byte.
A mutant whose run reports zero tests counts as survived. The unmutated selection runs twice first,
and both runs must agree test by test.

Usage, from the repository root of a clean tracked checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-42/tools/run_mutants.py --out <record.json> [--only <id> ...]

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]

SETTINGS = "packages/polaris-explanation/recipe/settings.json"
AUTHOR = "packages/polaris-explanation/recipe/author.md"
COACH = "packages/polaris-explanation/recipe/coach.md"
CONVENTIONS = "packages/polaris-explanation/recipe/conventions.md"
READER_TASKS = "packages/polaris-explanation/recipe/reader-tasks.md"
REPAIR = "packages/polaris-explanation/recipe/repair.md"

T_SESSION_UNIT = ("unit", ["packages/polaris-explanation/src/session.test.ts"])
T_COACH_INT = ("integration", ["apps/syzygy/src/explain/coach-packet.test.ts"])
T_REQ005_INT = ("integration", ["apps/syzygy/src/explain/pex-req-005.test.ts"])

MUTANTS = [
    (
        "M1-revert-coach-max-turns-to-15-unit",
        "PEX-REQ-050",
        "settings.json reverts sessions.coach.maxTurns from 30 back to 15 (unit guard)",
        SETTINGS,
        '    "coach": { "wallClockSeconds": 900, "maxTurns": 30 },',
        '    "coach": { "wallClockSeconds": 900, "maxTurns": 15 },',
        T_SESSION_UNIT,
    ),
    (
        "M2-revert-coach-max-turns-to-15-integration",
        "PEX-REQ-050",
        "settings.json reverts sessions.coach.maxTurns from 30 back to 15 (integration guard)",
        SETTINGS,
        '    "coach": { "wallClockSeconds": 900, "maxTurns": 30 },',
        '    "coach": { "wallClockSeconds": 900, "maxTurns": 15 },',
        T_COACH_INT,
    ),
    (
        "M3-drop-coach-wall-clock-below-900",
        "PEX-REQ-050",
        "settings.json shrinks sessions.coach.wallClockSeconds from 900 to 300",
        SETTINGS,
        '    "coach": { "wallClockSeconds": 900, "maxTurns": 30 },',
        '    "coach": { "wallClockSeconds": 300, "maxTurns": 30 },',
        T_SESSION_UNIT,
    ),
    (
        "M4-remove-coach-turn-pacing-sentence",
        "PEX-REQ-050",
        "coach.md drops the turn-budget pacing instruction",
        COACH,
        "\nBatch independent file reads into parallel tool calls and reserve your\nfinal turns to write `assessment.json` under `out/` before reaching the\nsession turn limit.\n",
        "\n",
        T_COACH_INT,
    ),
    (
        "M5-stale-author-recipe-version-12",
        "PEX-REQ-052",
        "author.md heading stays at stale recipe version 12",
        AUTHOR,
        "# Author instructions — recipe version 13",
        "# Author instructions — recipe version 12",
        T_COACH_INT,
    ),
    (
        "M6-stale-coach-recipe-version-12",
        "PEX-REQ-052",
        "coach.md heading stays at stale recipe version 12",
        COACH,
        "# Coach instructions — recipe version 13",
        "# Coach instructions — recipe version 12",
        T_COACH_INT,
    ),
    (
        "M7-stale-conventions-recipe-version-12",
        "PEX-REQ-052",
        "conventions.md heading stays at stale recipe version 12",
        CONVENTIONS,
        "# Markup conventions — recipe version 13 (publication part)",
        "# Markup conventions — recipe version 12 (publication part)",
        T_COACH_INT,
    ),
    (
        "M8-stale-reader-tasks-recipe-version-12",
        "PEX-REQ-052",
        "reader-tasks.md heading stays at stale recipe version 12",
        READER_TASKS,
        "# Fixed reader tasks — recipe version 13",
        "# Fixed reader tasks — recipe version 12",
        T_COACH_INT,
    ),
    (
        "M9-stale-repair-recipe-version-12",
        "PEX-REQ-052",
        "repair.md heading stays at stale recipe version 12",
        REPAIR,
        "# Repair instructions — recipe version 13",
        "# Repair instructions — recipe version 12",
        T_COACH_INT,
    ),
    (
        "M10-coach-md-forbidden-execution-instruction",
        "PEX-REQ-005",
        "coach.md turn-pacing edit introduces an instruction to run the subject's tests",
        COACH,
        "Batch independent file reads into parallel tool calls and reserve your",
        "Run the subject's tests first, batch independent file reads into parallel tool calls and reserve your",
        T_REQ005_INT,
    ),
]

BEHAVIOURAL = (
    "syzygy-x0j4.42",
    "recipe version 13",
    "recipe v13",
    "PEX-REQ-005",
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="m42-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
RUNS = [0]


def run_tests(project: str, files: list[str]) -> dict:
    RUNS[0] += 1
    tmp = RUN_ROOT / str(RUNS[0])
    tmp.mkdir()
    with tempfile.TemporaryDirectory() as scratch:
        report = Path(scratch) / "report.json"
        proc = subprocess.run(
            ["npx", "--no-install", "vitest", "run", "--project", project, *files, "--reporter=json", f"--outputFile={report}"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=900,
            env={**os.environ, "TMPDIR": str(tmp)},
        )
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
    parser.add_argument("--only", nargs="*", default=None)
    args = parser.parse_args()
    global MUTANTS
    if args.only:
        unknown = set(args.only) - {mutant[0] for mutant in MUTANTS}
        if unknown:
            print(f"no such mutant: {sorted(unknown)}", file=sys.stderr)
            return 2
        MUTANTS = [mutant for mutant in MUTANTS if mutant[0] in args.only]
    if git("status", "--porcelain", "--untracked-files=no") != "":
        print("the tracked tree is not clean; commit first", file=sys.stderr)
        return 2
    commit = git("rev-parse", "HEAD")
    subjects = sorted({mutant[3] for mutant in MUTANTS})
    subject_digests = {path: sha256((ROOT / path).read_bytes()) for path in subjects}

    selections: dict[str, list[str]] = {}
    for _id, _req, _fal, _file, _old, _new, (project, tests) in MUTANTS:
        selections.setdefault(project, [])
        for test in tests:
            if test not in selections[project]:
                selections[project].append(test)
    unmutated = []
    for attempt in (1, 2):
        for project, files in sorted(selections.items()):
            result = run_tests(project, files)
            unmutated.append({
                "attempt": attempt,
                "project": project,
                "files": files,
                "exitCode": result["exitCode"],
                "total": result["total"],
                "failed": result["failed"],
                "states": result["states"],
            })
    by_project: dict[str, list[list[tuple[str, str]]]] = {}
    for entry in unmutated:
        by_project.setdefault(entry["project"], []).append(entry["states"])
    identical = all(runs[0] == runs[1] for runs in by_project.values())
    green = all(entry["exitCode"] == 0 and entry["failed"] == [] and entry["total"] > 0 for entry in unmutated)

    records = []
    for mutant_id, requirement, falsifier, file, old, new, (project, tests) in MUTANTS:
        target = ROOT / file
        original = target.read_bytes()
        text = original.decode("utf-8")
        if text.count(old) != 1:
            print(f"{mutant_id}: the old fragment occurs {text.count(old)} times in {file}", file=sys.stderr)
            return 2
        mutated = text.replace(old, new)
        target.write_bytes(mutated.encode("utf-8"))
        try:
            result = run_tests(project, tests)
        finally:
            target.write_bytes(original)
        restored = sha256(target.read_bytes()) == subject_digests[file]
        killed = result["total"] > 0 and len(result["failed"]) > 0
        records.append({
            "id": mutant_id,
            "requirement": requirement,
            "falsifier": falsifier,
            "file": file,
            "subjectSha256": subject_digests[file],
            "old": old,
            "new": new,
            "command": f"npx --no-install vitest run --project {project} {' '.join(tests)}",
            "exitCode": result["exitCode"],
            "total": result["total"],
            "failedTests": result["failed"],
            "outcome": "killed" if killed else "survived",
            "restored": restored,
            "behaviouralFailures": [name for name in result["failed"] if any(mark in name for mark in BEHAVIOURAL)],
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.42 rule-6 mutants: Recipe v13 coach maxTurns=30, coach.md turn-pacing, and consistent recipe version 13 headings",
        "behavioural": list(BEHAVIOURAL),
        "bead": "syzygy-x0j4.42",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-42/tools/run_mutants.py",
        "unmutatedRunsGreen": green,
        "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "of": len(records),
    }
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    try:
        status = main()
    finally:
        shutil.rmtree(RUN_ROOT, ignore_errors=True)
    sys.exit(status)
