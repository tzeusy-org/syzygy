#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.29: a visual explanation score above 0 needs a capture handed to the coach (PEX-REQ-041,
VIS-2). One mutant per way the intake rule could be lost or weakened, each observed through the conformance file or the
coach-packet file that pins it.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test (AC-6). Each run gets its own TMPDIR under a directory this run made.
Adapted from docs/evidence/syzygy-x0j4-5-1/tools/run_mutants.py.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-29/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits. The integration tier refuses a TMPDIR longer
than 52 bytes, and each run's TMPDIR is <TMPDIR>/x29-XXXXXXXX/tmpXXXXXXXX, so run it with a TMPDIR of about 27 bytes or fewer
(this record: TMPDIR=/tmp/claude-999/m); a longer one makes every run report zero tests, which reads as survived.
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

T041 = ("integration", "apps/syzygy/src/explain/pex-req-041.test.ts")
TPACKET = ("integration", "apps/syzygy/src/explain/coach-packet.test.ts")
CORE = "packages/polaris-explanation/src/assessment.ts"

MUTANTS = [
    ("V1-rule-never-called", "PEX-REQ-041", "a visual score above 0 with no capture accepted: the rule is not applied", CORE,
     "  judgeVisualCapture(judged);\n", "", T041),
    ("V2-rule-off-by-threshold", "PEX-REQ-041", "a visual score above 0 with no capture accepted: only a score above 4 is refused", CORE,
     "visual.score !== null && visual.score > 0) {", "visual.score !== null && visual.score > 4) {", T041),
    ("V3-zero-refused", "PEX-REQ-041", "a lawful visual 0 with no capture refused: the markup-only 0 of design profile version 2", CORE,
     "visual.score !== null && visual.score > 0) {", "visual.score !== null && visual.score >= 0) {", T041),
    ("V4-named-not-handed", "PEX-REQ-041", "a capture named but never handed counts as one under the score", CORE,
     "  judged.handedCaptures = (shots as string[]).filter((shot) => handed.has(shot)).length;\n",
     "  judged.handedCaptures = shots.length;\n", TPACKET),
    ("V5-reason-quotes-score", "PEX-REQ-041", "the reason carries the coach's own figure", CORE,
     "is scored above 0, but its scope", "is scored ${visual.score}, above 0, but its scope", T041),
    ("V6-other-dimension", "PEX-REQ-041", "the rule reads another dimension than visual explanation", CORE,
     "  const visual = judged.dimensions.find((value) => value.dimension === VISUAL_DIMENSION);",
     "  const visual = judged.dimensions.find((value) => value.dimension === 'accessible use');", T041),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x29-"))


def run_tests(project: str, files: list[str]) -> dict:
    tmp = Path(tempfile.mkdtemp(dir=RUN_ROOT))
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
        "title": "syzygy-x0j4.29 rule-6 mutants: a visual explanation score above 0 needs a capture handed to the coach (PEX-REQ-041, VIS-2)",
        "bead": "syzygy-x0j4.29",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-29/tools/run_mutants.py",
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
