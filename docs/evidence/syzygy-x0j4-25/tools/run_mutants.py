#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.25: the session's turn limit (PEX-REQ-050's stalled or expired session, `design.md`, "The
sessions": "Past either, the command ends the process"). One mutant per falsifier of the turn count and the command's stop,
each observed through the test file that states the property: the core unit file or the real launcher's integration file.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test (AC-6). Each run gets its own TMPDIR under a directory this run made;
set MUTANT_TMP_ROOT to a short directory (about 35 bytes or fewer), since the integration tier refuses a TMPDIR over 52 bytes.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-25/tools/run_mutants.py --out <record.json>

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

TCORE = ("unit", "packages/polaris-explanation/src/session.test.ts")
TRUNNER = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
SESSION = "packages/polaris-explanation/src/session.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"

STOP_CHECK = "stream.line(line) > request.limits.maxTurns) stop('turn-limit');"

MUTANTS = [
    # The command's stop: none past the limit; one at the limit; recorded as the wall clock; the result read over it.
    ("T1-no-command-stop", "PEX-REQ-050", "a session past its turn limit is not ended by the command", RUNNER,
     STOP_CHECK, STOP_CHECK.replace("> request.limits.maxTurns", "> Number.MAX_SAFE_INTEGER"), TRUNNER),
    ("T2-stop-at-the-limit", "PEX-REQ-050", "a session is ended when it reaches its limit, not when it passes it", RUNNER,
     STOP_CHECK, STOP_CHECK.replace("> request.limits.maxTurns", ">= request.limits.maxTurns"), TRUNNER),
    ("T3-stop-recorded-as-wall-clock", "PEX-REQ-052", "the command's stop at the turn limit is recorded as a wall-clock end", RUNNER,
     STOP_CHECK, STOP_CHECK.replace("stop('turn-limit')", "stop('wall-clock-limit')"), TRUNNER),
    ("T4-result-read-over-the-stop", "PEX-REQ-050", "a result is read from a session the command ended at its turn limit", SESSION,
     "    : stopped === 'turn-limit'\n", "    : stopped === ('no-stop' as CommandStop)\n", TCORE),
    # The count: events for turns; a message with no id uncounted; the tool's num_turns read again; the count dropped.
    ("T5-events-counted-as-turns", "PEX-REQ-052", "every event of a message counted as a turn", SESSION,
     "            if (typeof id === 'string') messages.add(id);\n            else unnamed += 1;\n",
     "            unnamed += 1;\n", TCORE),
    ("T6-unnamed-message-uncounted", "PEX-REQ-052", "a message that names no id is not counted", SESSION,
     "            else unnamed += 1;\n", "            else unnamed += 0;\n", TCORE),
    ("T7-num-turns-read", "PEX-REQ-052", "the tool's num_turns read as the turns", SESSION,
     "    turns: unknownBecause(RESULT_TURNS_UNKNOWN),",
     "    turns: typeof value['num_turns'] === 'number' ? value['num_turns'] : unknownBecause(RESULT_TURNS_UNKNOWN),", TCORE),
    ("T8-count-not-recorded", "PEX-REQ-052", "the turns the command counted are not recorded", SESSION,
     "  return stream.events > 0 ? { ...report, turns: stream.turns } : report;", "  return report;", TCORE),
    # The stream itself: the tool not asked for it; its last line, with no line feed after it, not read.
    ("T9-no-stream-asked", "PEX-REQ-052", "the tool is run with one JSON result, so no turn can be counted", RUNNER,
     "    '--output-format', 'stream-json',\n    '--verbose',\n", "    '--output-format', 'json',\n", TRUNNER),
    ("T10-last-line-dropped", "PEX-REQ-052", "a last line with no line feed after it is not read", RUNNER,
     "      // A last line with no line feed after it is still a line.\n      endLine();\n",
     "      // A last line with no line feed after it is still a line.\n", TRUNNER),
    # The two bounds on the stream (review S1): the stream's bound gone, or not ending the process; the line bound made cumulative
    # (the review's X3), the stream's bound set at the line's, and the line bound unchecked held or at a line feed.
    ("T11-no-stream-cap", "PEX-REQ-050", "output past the stream's bound is read on", RUNNER,
     "      if (size > STREAM_LIMIT) {", "      if (false) {", TRUNNER),
    ("T12-cap-without-stop", "PEX-REQ-050", "output past a bound leaves the process running to the wall clock", RUNNER,
     "      held = 0;\n      endGroup();\n", "      held = 0;\n", TRUNNER),
    ("T13-line-bound-cumulative", "PEX-REQ-050", "the line bound counts every line read so far, so a large run is thrown away", RUNNER,
     "      pending = [];\n      held = 0;\n      if (overflow", "      pending = [];\n      if (overflow", TRUNNER),
    ("T14-stream-bound-at-line-size", "PEX-REQ-050", "the stream's bound is the line's, so a large run is thrown away", RUNNER,
     "export const STREAM_LIMIT = 128 * 1024 * 1024;", "export const STREAM_LIMIT = 8 * 1024 * 1024;", TRUNNER),
    ("T15-held-line-unbounded", "PEX-REQ-050", "a line with no line feed yet is held past the line bound", RUNNER,
     "        if (held > LINE_LIMIT) {", "        if (false) {", TRUNNER),
    ("T16-ended-line-unbounded", "PEX-REQ-050", "a line ended by a line feed is read past the line bound", RUNNER,
     "        if (held + (at - start) > LINE_LIMIT) {", "        if (false) {", TRUNNER),
    # Reading after a stop (the review's X1), standard error not drained (X2), and what an overflow records (S2, S1).
    ("T17-reads-after-stop", "PEX-REQ-050", "output is read on after the command stopped the process", RUNNER,
     "      if (overflow !== undefined || stopped !== undefined) return;", "      if (false) return;", TRUNNER),
    ("T18-stderr-not-drained", "PEX-REQ-050", "standard error is not drained, so a tool that prints there is held", RUNNER,
     "    child.stderr.resume();\n", "", TRUNNER),
    ("T19-overflow-drops-turns", "PEX-REQ-052", "an attempt past a bound records its counted turns as Unknown", SESSION,
     "  return stream.events > 0 ? { ...report, turns: stream.turns } : report;",
     "  return stream.events > 0 && overflow === undefined ? { ...report, turns: stream.turns } : report;", TCORE),
    ("T20-overflow-not-reported", "PEX-REQ-052", "an attempt past a bound is read as if its output were whole", RUNNER,
     ", ...(ran.overflow === undefined ? {} : { overflow: ran.overflow }) })", " })", TRUNNER),
    ("T21-size-not-recorded", "PEX-REQ-052", "the stream's byte count is not recorded", RUNNER,
     "        outputBytes: size,\n", "        outputBytes: 0,\n", TRUNNER),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


# Short: the e2e capture tests start Chrome under the run's TMPDIR, below about 83 bytes of the test runner's and the test's own
# directories, and its socket's path may not pass 107 bytes. So the root is MUTANT_TMP_ROOT when given, else the system's
# temporary directory, and each run's TMPDIR under it is a counter.
RUN_ROOT = Path(tempfile.mkdtemp(prefix="m25-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
        "title": "syzygy-x0j4.25 rule-6 mutants: the session's turn limit, counted from the tool's stream and enforced by the command, and the stream's two bounds",
        "bead": "syzygy-x0j4.25",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-25/tools/run_mutants.py",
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
