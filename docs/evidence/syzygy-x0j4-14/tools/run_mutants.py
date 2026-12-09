#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.14 and syzygy-x0j4.35: the run record lists each attempt's working directory at the hand-over and
at the step's end (paths, kinds, sizes, digests; every name screened, a withheld one the marker, flagged; the end listing bounded and
read only where its walk saw each file), the checker of those listings names every way a directory can differ from the admitted set,
the recipe, the hand-over and out/, and the record keeps each coach attempt's capture outcomes, screened. One mutant per way each
could be lost, each observed through the test file that pins it. Since the #1231 review: the record keeps what the run built for every
attempt and the checker holds every role's hand-over to it (S1, mutants B1, K16-K23, M3), the end listing's byte bound (S4, R1) and
the hand-over listing's screen (N1, R3).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made. Adapted
from docs/evidence/syzygy-x0j4-31/tools/run_mutants.py.

Usage, from the repository root of a clean checkout at the commit to record:
  TMPDIR=/tmp/m python3 docs/evidence/syzygy-x0j4-14/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits. Run it with a short TMPDIR (6 bytes, /tmp/m):
the integration tier refuses a long one.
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

CORE = ("unit", "packages/polaris-explanation/src/working-directory.test.ts")
LISTED = ("integration", "apps/syzygy/src/explain/working-directory.test.ts")
RACE = ("integration", "apps/syzygy/src/explain/read-identity.test.ts")
PACKET = ("integration", "apps/syzygy/src/explain/coach-packet.test.ts")
CHECKER = "packages/polaris-explanation/src/working-directory.ts"
EGRESS = "apps/syzygy/src/explain/egress.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
COACH = "apps/syzygy/src/explain/coach-step.ts"
CHECK = "apps/syzygy/src/explain/working-directory-check.ts"

MUTANTS = [
    # x0j4.14: the listings the command takes and records.
    ("L1-end-is-hand-over", "x0j4.14", "the step's end is recorded as the hand-over, so nothing the session did shows", EGRESS,
     "atEnd: recordedListing(after, \"at the step's end\")", "atEnd: recordedListing(before, \"at the step's end\")", LISTED),
    ("L2-hand-over-is-end", "x0j4.14", "the hand-over is recorded as the directory stood at the end, so out/ reads as handed over full", EGRESS,
     "handedOver: recordedListing(before, 'at the hand-over')", "handedOver: recordedListing(after, 'at the hand-over')", LISTED),
    ("L3-names-unscreened", "x0j4.14, PEX-REQ-002", "a listed name is kept as the session wrote it, unscreened", EGRESS,
     "      if (screenText(entry.path).kind === 'clean') return entry;\n", "      return entry;\n", LISTED),
    ("L4-withheld-loses-out", "x0j4.14", "a withheld name under out/ is recorded as the marker alone, so the checker cannot place it", EGRESS,
     "path: entry.path.startsWith('out/') ? `out/${WITHHELD_MARKER}` : WITHHELD_MARKER", "path: WITHHELD_MARKER", LISTED),
    ("L5-unflagged", "x0j4.14", "a withheld name is not flagged as withheld", EGRESS,
     ", nameWithheld: true as const };", " };", LISTED),
    ("L6-end-unbounded", "x0j4.14", "the end listing hashes whatever the session left, with no bound", EGRESS,
     "path.join(await realDirectory(state.out), 'work', attempt), bound);", "path.join(await realDirectory(state.out), 'work', attempt));", LISTED),
    ("L7-listing-reads-through", "x0j4.14, x0j4.22", "the listing hashes a file without what its walk saw, following a directory swapped for a link", EGRESS,
     "        const read = await readBounded(entry.at, entry.stats.size, entry.seen);", "        const read = await readBounded(entry.at, entry.stats.size);", RACE),
    ("L8-no-end-listing", "x0j4.14", "the runner records the hand-over listing only, the end Unknown", RUNNER,
     "  const workingDirectory = await run.listing(input.attempt);",
     "  const workingDirectory = { ...(await run.listing(input.attempt)), atEnd: { unknown: 'not listed' } };", LISTED),
    ("R1-end-bytes-unbounded", "x0j4.14, #1231 S4", "the end listing's byte bound is gone, so a directory of more bytes is listed whole", EGRESS,
     "        if (bound !== undefined && bytes > bound.bytes) return true;\n", "", LISTED),
    ("R3-hand-over-unscreened", "x0j4.14, PEX-REQ-002, #1231 N1", "the hand-over listing keeps names unscreened while the end listing stays screened", EGRESS,
     "handedOver: recordedListing(before, 'at the hand-over')", "handedOver: 'entries' in before ? before.entries : recordedListing(before, 'at the hand-over')", LISTED),
    ("B1-built-unrecorded", "x0j4.14, #1231 S1", "the record keeps nothing of what the run built, so no hand-over is held to it", EGRESS,
     "made.map((file) => ({ path: file.path, sha256: file.sha256 }))", "[]", PACKET),
    # x0j4.14: the checker.
    ("K1-extra-source-accepted", "x0j4.14", "a file under source/ the run did not admit passes", CHECKER,
     "      for (const [relative, entry] of listed) if (!admittedPaths.has(relative)) say(", "      for (const [relative, entry] of listed) if (false) say(", CORE),
    ("K2-source-digest-unchecked", "x0j4.14", "an admitted path with other bytes passes", CHECKER,
     "        else if (entry.sha256 !== file.sha256) say(", "        else if (false) say(", CORE),
    ("K3-missing-admitted-accepted", "x0j4.14", "an admitted file missing from source/ passes", CHECKER,
     "        if (entry === undefined) say(`the hand-over's source/ lacks", "        if (false) say(`the hand-over's source/ lacks", CORE),
    ("K4-added-beside-out-accepted", "x0j4.14", "a file the session wrote outside out/ passes", CHECKER,
     "      if (!before.some((candidate) => candidate.path === entry.path)) say(", "      if (false) say(", CORE),
    ("K5-changed-accepted", "x0j4.14", "a handed-over file changed by the session passes", CHECKER,
     "      else if (!same(entry, now)) say(", "      else if (false) say(", CORE),
    ("K6-gone-accepted", "x0j4.14", "a handed-over file the session removed passes", CHECKER,
     "      if (now === undefined) say(`at the step's end ${entry.path} was gone`);", "      if (now === undefined) { /* gone */ }", CORE),
    ("K7-unknown-end-clean", "x0j4.14, VIS-2", "an end listing that is Unknown reads as clean", CHECKER,
     "    say(atEnd.unknown);", "    void atEnd;", CORE),
    ("K8-unknown-hand-over-clean", "x0j4.14, VIS-2", "a hand-over listing that is Unknown reads as clean", CHECKER,
     "    say(handedOver.unknown);", "    void handedOver;", CORE),
    ("K9-full-out-accepted", "x0j4.14", "an out/ that already held a file at the hand-over passes", CHECKER,
     "    for (const entry of out) if (entry.path !== OUT_DIRECTORY) say(", "    for (const entry of out) if (false) say(", CORE),
    ("K10-other-accepted", "x0j4.14", "an entry neither a file nor a directory passes", CHECKER,
     "      else if (entry.kind === 'other') say(", "      else if (false) say(", CORE),
    ("K11-withheld-name-accepted", "x0j4.14", "a hand-over entry whose name was withheld passes", CHECKER,
     "      if (entry.nameWithheld === true) say(", "      if (false) say(", CORE),
    ("K12-unbuilt-file-accepted", "x0j4.14", "a file beside the recipe and hand-over that the run does not build passes", CHECKER,
     "        if (digest === undefined) say(", "        if (false) say(", CORE),
    ("K13-built-digest-unchecked", "x0j4.14", "a built file with other bytes passes", CHECKER,
     "        else if (digest !== entry.sha256) say(", "        else if (false) say(", CORE),
    ("K14-author-unheld", "x0j4.14, task 1.18", "an author attempt is held only to the rules for all, not to the recipe and hand-over", CHECKER,
     "attempt.role === 'author' ? authorExpectation(attempt.attempt, recipe) : undefined", "undefined", CORE),
    ("K15-out-dir-unchecked-at-end", "x0j4.14", "an out/ that is no longer a directory at the end passes", CHECKER,
     "    if (!atEnd.some((entry) => entry.path === OUT_DIRECTORY && entry.kind === 'directory')) say(", "    if (false) say(", CORE),
    ("K16-built-unknown-clean", "x0j4.14, VIS-2, #1231 S1", "an account of what the run built that is Unknown reads as clean", CHECKER,
     "    say(`what the run built for the ${attempt.role} is Unknown", "    void (`what the run built for the ${attempt.role} is Unknown", CORE),
    ("K17-author-hand-over-unheld", "x0j4.14, #1231 S1", "an author's hand-over is not held to what the run recorded it built", CHECKER,
     "    if (!isUnknown(built)) {", "    if (!isUnknown(built) && attempt.role !== 'author') {", CORE),
    ("K18-repair-hand-over-unheld", "x0j4.14, #1231 S1", "a repair attempt's hand-over is not held to what the run recorded it built", CHECKER,
     "    if (!isUnknown(built)) {", "    if (!isUnknown(built) && attempt.role !== 'repair') {", CORE),
    ("K19-coach-hand-over-unheld", "x0j4.14, #1231 S1", "the coach's hand-over is not held to what the run recorded it built (the review's planted pair passes)", CHECKER,
     "    if (!isUnknown(built)) {", "    if (!isUnknown(built) && attempt.role !== 'coach') {", PACKET),
    ("K20-escalation-hand-over-unheld", "x0j4.14, #1231 S1", "the escalation's hand-over is not held to what the run recorded it built", CHECKER,
     "    if (!isUnknown(built)) {", "    if (!isUnknown(built) && attempt.role !== 'escalation') {", PACKET),
    ("K21-author-record-digest-unchecked", "x0j4.14, task 1.18, #1231 S1", "an author's record of what the run built may hold a recipe file or hand-over by other bytes", CHECKER,
     "      else if (listed !== digest) say(", "      else if (false) say(", LISTED),
    ("K22-author-record-lack-accepted", "x0j4.14, task 1.18, #1231 S1", "an author's record of what the run built may lack a recipe file or the hand-over", CHECKER,
     "      if (listed === undefined) say(`the run's record of what it built lacks", "      if (false) say(`the run's record of what it built lacks", CORE),
    ("K23-author-record-extra-accepted", "x0j4.14, task 1.18, #1231 S1", "an author's record of what the run built may hold a file the recipe and hand-over do not give", CHECKER,
     "    for (const file of recorded.keys()) if (!expected.has(file)) say(", "    for (const file of recorded.keys()) if (false) say(", LISTED),
    ("M1-recipe-unconfirmed", "x0j4.14", "the checker over a run's files does not confirm the recipe it read is the run's", CHECK,
     "  else if (identity !== recorded) findings.push(", "  else if (false) findings.push(", LISTED),
    ("M2-older-record-clean", "x0j4.14", "an attempt whose record holds no listing (a record written before them) reads as clean", CHECK,
     "    if (attempt.workingDirectory === undefined) findings.push(", "    if (false) findings.push(", LISTED),
    ("M3-unaccounted-record-unheld", "x0j4.14, VIS-2, #1231 S1", "a listing whose record holds no account of what the run built is read as given, never named Unknown", CHECK,
     "workingDirectory.built !== undefined ? attempt : {", "true ? attempt : {", PACKET),
    # x0j4.35: the capture outcomes.
    ("C1-captures-unrecorded", "x0j4.35", "the capture outcomes are not kept in the record", COACH,
     "  await input.run.recordCaptures({ attempt: COACH_ATTEMPT, candidate, outcomes: captures.outcomes });\n", "", PACKET),
    ("C2-reason-unscreened", "x0j4.35, PEX-REQ-002", "a view's reason is kept unscreened", EGRESS,
     "{ target, unknown: recordedName(outcome.unknown) }", "{ target, unknown: outcome.unknown }", PACKET),
    ("C3-list-reason-unscreened", "x0j4.35, PEX-REQ-002", "the reason no capture was made is kept unscreened", EGRESS,
     "{ unknown: recordedName(entry.outcomes.unknown) }", "entry.outcomes", PACKET),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix=""))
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
        "title": "syzygy-x0j4.14 and syzygy-x0j4.35 rule-6 mutants: each attempt's working directory listed at the hand-over and the step's end, screened and bounded; the checker of those listings; the coach's capture outcomes kept in the record, screened",
        "bead": ["syzygy-x0j4.14", "syzygy-x0j4.35"],
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-14/tools/run_mutants.py",
        "toolSha256": sha256(Path(__file__).read_bytes()),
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
