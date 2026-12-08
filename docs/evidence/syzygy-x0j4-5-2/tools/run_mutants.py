#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.5.2 (PEX M2-B part 1): one mutant per falsifier of the escalation (PEX-REQ-050) and of the
coach's packet and captures (tasks 2.6 and 2.7, `design.md`, "The sessions"). Each is observed through the test file that states
the property: the PEX-REQ-050 conformance file, the packet's integration file, the core unit file or the capture e2e file.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test (AC-6). Each run gets its own TMPDIR under a directory this run made.
The e2e mutants need a Chrome: set SYZYGY_POC_BROWSER (and XDG_RUNTIME_DIR where the host needs it) before running.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-5-2/tools/run_mutants.py --out <record.json>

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

T050 = ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")
TPACKET = ("integration", "apps/syzygy/src/explain/coach-packet.test.ts")
TCORE = ("unit", "packages/polaris-explanation/src/coach.test.ts")
TCAPTURE = ("e2e", "apps/syzygy/src/explain/capture.test.ts")
COACH = "packages/polaris-explanation/src/coach.ts"
ASSESSMENT = "packages/polaris-explanation/src/assessment.ts"
STOP = "packages/polaris-explanation/src/stop.ts"
STEP = "apps/syzygy/src/explain/coach-step.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"
EGRESS = "apps/syzygy/src/explain/egress.ts"
CAPTURE = "apps/syzygy/src/explain/capture.ts"

MUTANTS = [
    # PEX-REQ-050, the escalation: more than one; one the settings do not allow; its question not recorded; an answer the screen
    # withheld read as an answer; the attempt not recorded as the escalation; the question not sent; the answer not handed over.
    ("E1-second-escalation-owed", "PEX-REQ-050", "a second escalation: one is owed after the run has escalated", COACH,
     "  if (record.escalations.length >= allowed || record.escalations.length > 0) return undefined;",
     "  if (record.escalations.length >= allowed) return undefined;", TCORE),
    ("E2-second-escalation-recorded", "PEX-REQ-050", "a second escalation: recorded beside the first", COACH,
     "  if (record.escalations.length > 0) return { fault: 'the run has escalated once already, and escalates at most once' };",
     "  if (false) return { fault: 'the run has escalated once already, and escalates at most once' };", TCORE),
    ("E3-settings-bound-ignored", "PEX-REQ-050", "an escalation the settings do not allow", STEP,
     "  const question = escalationOwed(input.current(), candidate, settings.bounds.escalations);",
     "  const question = escalationOwed(input.current(), candidate, 1);", T050),
    ("E4-invalid-assessment-escalates", "PEX-REQ-050", "an escalation for a question of an invalid assessment", COACH,
     "  return assessment !== undefined && assessment.valid && assessment.question !== null ? assessment.question : undefined;",
     "  return assessment !== undefined && assessment.question !== null ? (assessment.valid ? assessment.question : 'Q?') : undefined;", T050),
    ("E5-question-not-recorded", "PEX-REQ-050", "an escalation with its question not recorded", STEP,
     "  const recorded = recordEscalation(input.current(), { candidate, attempt: ESCALATION_ATTEMPT, question, answer });",
     "  const recorded = recordEscalation(input.current(), { candidate, attempt: ESCALATION_ATTEMPT, question: '', answer });", T050),
    ("E6-withheld-answer-read", "PEX-REQ-050", "an answer the screen withheld read and recorded as the answer (PEX-REQ-002)", STEP,
     "  if (redaction !== undefined) {", "  if (redaction !== undefined && false) {", T050),
    ("E7-escalation-recorded-as-coach", "PEX-REQ-050", "the escalation attempt not recorded as its own step", STEP,
     "    role: 'escalation',", "    role: 'coach',", T050),
    ("E8-question-not-sent", "PEX-REQ-050", "the escalation sent without its one named question", COACH,
     "    ...question.split('\\n').map((line) => `> ${line}`),", "    '> (the question)',", T050),
    ("E9-answer-not-handed", "PEX-REQ-050", "the answer not handed to the author beside the repairs", ASSESSMENT,
     "    escalation: escalationFor(record, candidate, answer),", "    escalation: null,", TCORE),
    # Tasks 2.6 and 2.7, the packet: a file handed unscreened; more captures than the recipe allows; the first figure or the
    # narrow view not asked for; a profile handed that the recipe does not name; the relationship lists reported empty before
    # one exists, or not handed; another candidate's checks; a reader-task file not handed; a stand-in with no coach coached;
    # a capture failure hidden; the reason a candidate was not coached dropped.
    ("P1-packet-not-screened", "task 2.7", "a packet file handed to the coach unscreened (PEX-REQ-002)", EGRESS,
     "        const body = screenBytes(file.bytes);",
     "        const body = { kind: 'clean' as const, text: new TextDecoder().decode(file.bytes) };", TPACKET),
    ("P2-too-many-captures", "task 2.7", "more captures than the recipe allows", COACH,
     "    if (seen.has(key) || targets.length >= count) continue;", "    if (seen.has(key) || targets.length >= count + 1) continue;", TPACKET),
    ("P3-first-figure-not-captured", "task 2.7", "no capture of a figure, though the route has one", COACH,
     "  if (figures[0] !== undefined) order.push(targetOf(figures[0], 'desktop'));", "", TCORE),
    ("P4-narrow-view-not-captured", "task 2.7", "the opening not captured at the narrow viewport", COACH,
     "  if (opening !== undefined) order.push(targetOf(opening, 'desktop'), targetOf(opening, 'narrow'));",
     "  if (opening !== undefined) order.push(targetOf(opening, 'desktop'), targetOf(opening, 'desktop'));", TPACKET),
    ("P5-profile-digest-ignored", "task 2.6", "a profile handed whose digest is not the one the recipe names", STEP,
     "  if (digest(bytes) !== reference.sha256) {", "  if (false) {", TPACKET),
    ("P6-relationships-empty-not-unknown", "task 2.7", "no relationship list reported as an empty list rather than Unknown", COACH,
     "  if (valid.length === 0) return json(unknownBecause(", "  if (valid.length === -1) return json(unknownBecause(", TPACKET),
    ("P7-relationships-not-handed", "task 2.7", "the earlier relationship lists not handed to the coach", STEP,
     "    { path: RELATIONSHIPS_FILE, bytes: text(earlierRelationships(record)) },\n", "", TPACKET),
    ("P8-other-candidates-checks", "task 2.7", "check results that are not the candidate's handed as its own", COACH,
     "    results: record.checks.filter((check) => check.candidate === candidate)", "    results: record.checks.filter(() => false)", TPACKET),
    ("P9-reader-tasks-not-handed", "task 2.6", "the five reader tasks not handed to the coach", COACH,
     "export const COACH_RECIPE_FILES = [COACH_INSTRUCTIONS, READER_TASKS, CONVENTIONS] as const;",
     "export const COACH_RECIPE_FILES = [COACH_INSTRUCTIONS, CONVENTIONS] as const;", TPACKET),
    ("P10-stand-in-without-coach-coached", "task 2.7", "a coach attempt started for a stand-in that records none", COMMAND,
     "    if (launcher.recorded !== undefined && !(await launcher.recorded('coach'))) {", "    if (false) {", TPACKET),
    ("P11-capture-failure-hidden", "task 2.7", "captures that could not be made reported as none asked for", STEP,
     "  if ('unknown' in captured) return { outcomes: captured, files: [] };", "  if ('unknown' in captured) return { outcomes: [], files: [] };", TPACKET),
    ("P12-unassessed-reason-dropped", "task 2.7", "the stop names no reason why no coach assessed the candidate", STOP,
     "${published.unassessed ?? 'no coach attempt was started'}", "no coach attempt was started", TPACKET),
    # The capture mechanism: the sandbox off by default; script left enabled; a network reachable; a page outside the site
    # opened; the scratch directory left; the socket bound not checked; the viewport not applied.
    ("K1-sandbox-off-by-default", "task 2.7", "the browser started without its sandbox when no checker asked", CAPTURE,
     "  return [...BROWSER_OPTIONS, ...(sandbox ? [] : ['--no-sandbox']), `--user-data-dir=${profile}`, 'about:blank'];",
     "  return [...BROWSER_OPTIONS, '--no-sandbox', `--user-data-dir=${profile}`, 'about:blank'];", TCAPTURE),
    ("K2-script-enabled", "task 2.7", "the page's script run while it is captured", CAPTURE,
     "    await pipe.send('Emulation.setScriptExecutionDisabled', { value: true }, sessionId);\n", "", TCAPTURE),
    ("K3-network-reachable", "task 2.7", "a host resolvable while a page is captured", CAPTURE,
     "  '--host-resolver-rules=MAP * ~NOTFOUND',\n", "", TCAPTURE),
    ("K4-outside-site-opened", "task 2.7", "a page outside the site opened for a capture", CAPTURE,
     " || segment === '.' || segment === '..')) return undefined;", " || segment === '.')) return undefined;", TCAPTURE),
    ("K5-scratch-left", "task 2.7", "the capture's scratch directory left in the output directory", CAPTURE,
     "      await rm(request.scratch, { recursive: true, force: true });\n", "", TCAPTURE),
    ("K6-socket-bound-unchecked", "task 2.7", "a scratch too deep for the browser's socket not said", CAPTURE,
     "    if (socket > SOCKET_PATH_LIMIT) {", "    if (false) {", TCAPTURE),
    ("K7-viewport-ignored", "task 2.7", "a view captured at another viewport than it names", CAPTURE,
     "{ width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false }",
     "{ width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }", TCAPTURE),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x0j4-5-2-mutants-"))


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
        "title": "syzygy-x0j4.5.2 rule-6 mutants: the escalation (PEX-REQ-050) and the coach's packet and captures (tasks 2.6 and 2.7)",
        "bead": "syzygy-x0j4.5.2",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-5-2/tools/run_mutants.py",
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
