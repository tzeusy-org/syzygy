#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.46: Claude Code 2.1.345 confinement entry in CLAUDE_CODE.proven.

Verifies that every field of the new `'2.1.345'` entry in `apps/syzygy/src/explain/session-runner.ts`
(presence, options digest, base namespace digest, base proof path, view presence, view namespace digest,
view proof path) is pinned and killed by `apps/syzygy/src/explain/session-runner.test.ts`.

Each mutant replaces one exact unique fragment (`old` -> `new`), runs the integration test file,
records the outcome, and restores the file byte for byte. Any mutant reporting zero tests counts as
survived. The unmutated test selection runs twice first and both runs must be green and test-for-test
identical.

Usage, from the repository root of a clean checkout at the code commit to record:
  MUTANT_TMP_ROOT=/tmp python3 docs/evidence/syzygy-x0j4-46/tools/run_mutants.py --out docs/evidence/syzygy-x0j4-46/mutants-2026-12-11.json

Rewrites sources in place while running; do not edit the checkout until it exits.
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

RUNNER = "apps/syzygy/src/explain/session-runner.ts"
T_RUNNER = ("integration", ["apps/syzygy/src/explain/session-runner.test.ts"])

ENTRY_345 = (
    "    '2.1.345': {\n"
    "      options: 'a7e51d714b23331dea4c6b6c53ccf5bbf7bbb02580ec4b6fe2799751354d1de8', namespace: 'e62c748d0e7131f806345fad31821d035f06c1c7767d804dac92ef07c337bed0', proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/base/2.1.345/CONFINEMENT-RECORD.json',\n"
    "      view: { namespace: '7c5e4a0c3fcf6a87dcddc40a30ef6da69e4c3915cd133115b2b5778f00e7c31e', proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/view/2.1.345/CONFINEMENT-RECORD.json' },\n"
    "    },\n"
)

MUTANTS = [
    (
        "M1-remove-2-1-345",
        "PEX-REQ-005",
        "Claude Code 2.1.345 is omitted from CLAUDE_CODE.proven so unprovenVersion refuses it",
        RUNNER,
        ENTRY_345,
        "",
        T_RUNNER,
    ),
    (
        "M2-corrupt-2-1-345-options",
        "PEX-REQ-005",
        "Claude Code 2.1.345 is bound to an options digest other than the launcher's",
        RUNNER,
        "    '2.1.345': {\n      options: 'a7e51d714b23331dea4c6b6c53ccf5bbf7bbb02580ec4b6fe2799751354d1de8',",
        "    '2.1.345': {\n      options: '0000000000000000000000000000000000000000000000000000000000000000',",
        T_RUNNER,
    ),
    (
        "M3-corrupt-2-1-345-base-namespace",
        "PEX-REQ-005",
        "Claude Code 2.1.345 is bound to a base namespace digest other than the launcher's",
        RUNNER,
        "namespace: 'e62c748d0e7131f806345fad31821d035f06c1c7767d804dac92ef07c337bed0', proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/base/2.1.345/CONFINEMENT-RECORD.json',",
        "namespace: '0000000000000000000000000000000000000000000000000000000000000000', proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/base/2.1.345/CONFINEMENT-RECORD.json',",
        T_RUNNER,
    ),
    (
        "M4-drop-2-1-345-view",
        "PEX-REQ-005",
        "Claude Code 2.1.345 drops its author's-view proof entry",
        RUNNER,
        "      view: { namespace: '7c5e4a0c3fcf6a87dcddc40a30ef6da69e4c3915cd133115b2b5778f00e7c31e', proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/view/2.1.345/CONFINEMENT-RECORD.json' },\n",
        "",
        T_RUNNER,
    ),
    (
        "M5-corrupt-2-1-345-view-namespace",
        "PEX-REQ-005",
        "Claude Code 2.1.345 is bound to an author's-view namespace digest other than the launcher's",
        RUNNER,
        "view: { namespace: '7c5e4a0c3fcf6a87dcddc40a30ef6da69e4c3915cd133115b2b5778f00e7c31e', proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/view/2.1.345/CONFINEMENT-RECORD.json' }",
        "view: { namespace: '0000000000000000000000000000000000000000000000000000000000000000', proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/view/2.1.345/CONFINEMENT-RECORD.json' }",
        T_RUNNER,
    ),
    (
        "M6-wrong-2-1-345-base-proof",
        "PEX-REQ-005",
        "Claude Code 2.1.345 base entry points to another version's confinement record",
        RUNNER,
        "proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/base/2.1.345/CONFINEMENT-RECORD.json'",
        "proof: 'docs/evidence/syzygy-x0j4-40/confinement-2026-12-10/base/2.1.341/CONFINEMENT-RECORD.json'",
        T_RUNNER,
    ),
    (
        "M7-wrong-2-1-345-view-proof",
        "PEX-REQ-005",
        "Claude Code 2.1.345 author's-view entry points to the base 21-predicate record instead of the 25-predicate view record",
        RUNNER,
        "proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/view/2.1.345/CONFINEMENT-RECORD.json'",
        "proof: 'docs/evidence/syzygy-x0j4-46/confinement-2026-12-11/base/2.1.345/CONFINEMENT-RECORD.json'",
        T_RUNNER,
    ),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="m46-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
    args = parser.parse_args()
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
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.46 rule-6 mutants: Claude Code 2.1.345 entry in CLAUDE_CODE.proven",
        "bead": "syzygy-x0j4.46",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-46/tools/run_mutants.py",
        "unmutatedRunsGreen": green,
        "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "zeroTestMutants": sum(1 for entry in records if entry["total"] == 0),
        "of": len(records),
    }
    Path(args.out).write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, {record['zeroTestMutants']} zero-test, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and record["zeroTestMutants"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    try:
        status = main()
    finally:
        shutil.rmtree(RUN_ROOT, ignore_errors=True)
    sys.exit(status)
