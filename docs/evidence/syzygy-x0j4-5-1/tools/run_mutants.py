#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.5.1 (PEX M2-A): one mutant per falsifier of PEX-REQ-040, 041 and 042, and one per change of the
command (the coach result taken in, and screened before it is read). Each is observed through its requirement's conformance file.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test (AC-6). Each run gets its own TMPDIR under a directory this run made.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-5-1/tools/run_mutants.py --out <record.json>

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

T040 = ("integration", "apps/syzygy/src/explain/pex-req-040.test.ts")
T041 = ("integration", "apps/syzygy/src/explain/pex-req-041.test.ts")
T042 = ("integration", "apps/syzygy/src/explain/pex-req-042.test.ts")
CORE = "packages/polaris-explanation/src/assessment.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"
STOP = "packages/polaris-explanation/src/stop.ts"

MUTANTS = [
    # PEX-REQ-040: a malformed assessment accepted; a corrected or completed one; a total anywhere; not-applicable accepted
    # after required content was removed.
    ("A1-seventh-dimension-accepted", "PEX-REQ-040", "a malformed assessment accepted: a seventh dimension", CORE,
     "  if (unnamed > 0) judged.reasons.push(", "  if (false) judged.reasons.push(", T040),
    ("A2-score-five-accepted", "PEX-REQ-040", "a malformed assessment accepted: a score of 5", CORE,
     "score < 0 || score > 4) {", "score < 0 || score > 5) {", T040),
    ("A3-reasonless-null-accepted", "PEX-REQ-040", "a malformed assessment accepted: a null with no reason, completed as unobserved", CORE,
     "      if (reason === undefined) judged.reasons.push(",
     "      if (reason === undefined) dimensions.push({ dimension, score: null, reason: 'unobserved' }); else if (false) judged.reasons.push(", T040),
    ("A4-total-accepted", "PEX-REQ-040", "a total anywhere: an assessment holding a total accepted", CORE,
     "  const foreign = Object.keys(value).filter((key) => !(FIELDS as readonly string[]).includes(key)).length;",
     "  const foreign = Object.keys(value).filter((key) => !(FIELDS as readonly string[]).includes(key) && key !== 'total').length;", T040),
    ("A5-score-corrected", "PEX-REQ-040", "a corrected assessment: a score of 5 clamped to 4 and accepted", CORE,
     "      judged.reasons.push(`${quoted(dimension)} is scored with a value that is not a whole number from 0 to 4`);",
     "      dimensions.push({ dimension, score: 4 });", T040),
    ("A6-invalid-completed", "PEX-REQ-040", "a completed assessment: an invalid one keeps the scores it gave", CORE,
     "        dimensions: unobservedDimensions(intake.settings.dimensions, INVALID),",
     "        dimensions: judged.dimensions ?? unobservedDimensions(intake.settings.dimensions, INVALID),", T040),
    ("A7-na-after-score-accepted", "PEX-REQ-040", "not-applicable accepted for a dimension an earlier valid assessment scored", CORE,
     "    if (scored !== undefined) {", "    if (scored !== undefined && false) {", T040),
    ("A8-na-with-relationships-accepted", "PEX-REQ-040", "not-applicable accepted for visual explanation while the run lists a required relationship", CORE,
     "    if (value.dimension === VISUAL_DIMENSION && listed.length > 0) {",
     "    if (value.dimension === VISUAL_DIMENSION && listed.length > 99) {", T040),
    # PEX-REQ-041: an assessment with no candidate identity or no scope; scores carried to a changed candidate; a score reported
    # for pages outside the scope.
    ("B1-no-candidate-identity", "PEX-REQ-041", "an assessment with no candidate identity", CORE,
     "    candidate: intake.candidate,\n    attempt: intake.attempt,", "    candidate: '',\n    attempt: intake.attempt,", T041),
    ("B2-no-scope-accepted", "PEX-REQ-041", "an assessment with no scope accepted", CORE,
     "    judged.reasons.push('it names no inspected scope');", "    judged.scope = { pages: [], captures: [] };", T041),
    ("B3-scores-carried", "PEX-REQ-041", "scores carried to a changed candidate", CORE,
     "(candidate.identity === intake.candidate ? { ...candidate, dimensions: assessment.dimensions } : candidate)",
     "({ ...candidate, dimensions: assessment.dimensions })", T041),
    ("B4-page-outside-candidate", "PEX-REQ-041", "a score reported for a page the candidate does not have", CORE,
     "    if (!pages.has(page)) judged.reasons.push(", "    if (false) judged.reasons.push(", T041),
    ("B5-capture-outside-scope", "PEX-REQ-041", "a score resting on a capture outside the scope", CORE,
     "    if (!scopePages.includes(pageOf(shot))) judged.reasons.push(", "    if (false) judged.reasons.push(", T041),
    ("B6-figure-outside-scope", "PEX-REQ-041", "a relationship drawn by a figure outside the scope", CORE,
     "      if (scope !== undefined && !scope.pages.includes(pageOf(figure))) {", "      if (false) {", T041),
    ("B7-repair-outside-scope", "PEX-REQ-041", "a repair for a part outside the scope", CORE,
     "    if (scope !== undefined && !scope.pages.includes(pageOf(repair.where))) {", "    if (false) {", T041),
    # PEX-REQ-042: more than three repairs handed over; a repair accepted with a part missing; a relationship or trust failure
    # dropped from the record because only three repairs are allowed.
    ("C1-four-repairs-accepted", "PEX-REQ-042", "more than three repairs handed over", CORE,
     "  if (value.length > most) judged.reasons.push(", "  if (value.length > most + 1) judged.reasons.push(", T042),
    ("C2-part-missing-accepted", "PEX-REQ-042", "a repair accepted with a part missing (its check)", CORE,
     "    const missing = REPAIR_PARTS.filter((part) => !isText(parts.get(part)));",
     "    const missing = REPAIR_PARTS.filter((part) => part !== 'check' && !isText(parts.get(part)));", T042),
    ("C3-relationships-dropped", "PEX-REQ-042", "a relationship dropped from the record to three", CORE,
     "  if (judged.reasons.length === before) judged.relationships = listed;",
     "  if (judged.reasons.length === before) judged.relationships = listed.slice(0, 3);", T042),
    ("C4-trust-failures-dropped", "PEX-REQ-042", "a trust failure dropped from the record to three", CORE,
     "  if (judged.reasons.length === before) judged.trustFailures = listed;",
     "  if (judged.reasons.length === before) judged.trustFailures = listed.slice(0, 3);", T042),
    ("C5-invalid-handed-over", "PEX-REQ-042", "repairs handed over from an invalid assessment", CORE,
     "  if (assessment === undefined || !assessment.valid || assessment.repairs.length === 0",
     "  if (assessment === undefined || (assessment.valid && assessment.repairs.length === 0)", T042),
    ("C6-capability-adds-to-coach", "PEX-REQ-042", "the capability adds its own trust failures to the coach's list", CORE,
     "    coach: { relationships: assessment.relationships, trustFailures: assessment.trustFailures },",
     "    coach: { relationships: assessment.relationships, trustFailures: [...assessment.trustFailures, ...published.trustFailures] },", T042),
    # The command: the stand-in coach's result is taken in, and screened as generated text before it is read (AC-7).
    ("D1-coach-not-taken-in", "PEX-REQ-040", "the stand-in coach's result never taken in", COMMAND,
     "    if (!(await lstat(directory)).isDirectory()) return;", "    if ((await lstat(directory)).isDirectory()) return;", T040),
    ("D2-assessment-not-screened", "PEX-REQ-040", "the assessment read without screening (PEX-REQ-002, AC-7)", COMMAND,
     "      const screened = screenGeneratedFiles(policy, STAND_IN_COACH, [{ path: ASSESSMENT_FILE, bytes }]);",
     "      const screened = { kept: [{ path: ASSESSMENT_FILE, bytes }], redactions: [] as ReturnType<typeof screenGeneratedFiles>['redactions'] };", T040),
    ("D3-scope-not-held-to-route", "PEX-REQ-041", "a stop of ready claimed beyond the inspected scope: the reading route's pages not required in it", "packages/polaris-explanation/src/stop.ts",
     "  if (outside.length > 0) unmet.push(", "  if (false) unmet.push(", T041),
    # The #1214 review corrections, one mutant each: the coach's own text quoted into a reason (B1); a duplicate member kept as
    # JSON.parse keeps it (S1); ready despite a failed check, and the shell's own failed check not a recipe defect (S2);
    # visual explanation found by its place in the settings' list (S3).
    ("E1-coach-text-quoted", "PEX-REQ-040", "the coach's own text quoted into a reason: a score's value (#1214 B1)", CORE,
     "      judged.reasons.push(`${quoted(dimension)} is scored with a value that is not a whole number from 0 to 4`);",
     "      judged.reasons.push(`${quoted(dimension)} is scored ${JSON.stringify(score)}, which is not a whole number from 0 to 4`);", T040),
    ("E2-duplicate-member-kept", "PEX-REQ-040", "a member named twice kept as JSON.parse keeps it, the last (#1214 S1)", CORE,
     "  if (namesAMemberTwice(text)) judged.reasons.push(", "  if (false) judged.reasons.push(", T040),
    ("E3-ready-despite-failed-check", "PEX-REQ-041", "ready within inspected scope although a check on the candidate failed (#1214 S2)", STOP,
     "  if (failed.length > 0) unmet.push(", "  if (false) unmet.push(", T041),
    ("E4-shell-check-not-a-defect", "PEX-REQ-041", "the shell's own failed check stops plateau, not recipe defect (#1214 S2)", STOP,
     "  if (offList.length > 0) {", "  if (false) {", T041),
    ("E5-visual-by-position", "PEX-REQ-040", "visual explanation found by its place in the settings' list, not its name (#1214 S3)", CORE,
     "    if (value.dimension === VISUAL_DIMENSION && listed.length > 0) {",
     "    if (value.dimension === ([...judged.dimensions.map((entry) => entry.dimension)][4] ?? '') && listed.length > 0) {", T040),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x0j4-5-1-mutants-"))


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
        "title": "syzygy-x0j4.5.1 rule-6 mutants: assessment intake, scorecard validity and the repair hand-over (PEX-REQ-040, 041, 042)",
        "bead": "syzygy-x0j4.5.1",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-5-1/tools/run_mutants.py",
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
