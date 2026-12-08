#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.4.5 (polaris-explanation 0.2.0, M1-E: the session runner, tasks 1.16 to 1.18): one mutant
per falsifier the runner owns of PEX-REQ-003 (the working directory, the send before the start, the result read from out/
only, symlinks), PEX-REQ-050 (no attempt tried again, a failed attempt's result never taken, the charge at the ceiling, the
wall-clock limit and the process group) and PEX-REQ-052 (the attempt's entry, Unknown where unreported, the cost's label,
the environment's values never recorded), and one per confirmed real-mode option the tests pin.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file that owns
the predicate, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test (AC-6). After each mutant any stub
tool process a mutant left running is ended (`pkill -f stub-tool.mjs`).

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-4-5/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]

T003 = ("integration", "apps/syzygy/src/explain/pex-req-003.test.ts")
T050 = ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")
T052 = ("integration", "apps/syzygy/src/explain/pex-req-052.test.ts")
TRUN = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
TSESSION = ("unit", "packages/polaris-explanation/src/session.test.ts")
TGUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")

RUNNER = "apps/syzygy/src/explain/session-runner.ts"
EGRESS_CMD = "apps/syzygy/src/explain/egress.ts"
CMD = "apps/syzygy/src/explain/command.ts"
SESSION = "packages/polaris-explanation/src/session.ts"
GUARD = "packages/polaris-explanation/src/placement-guard.test.ts"

MUTANTS = [
    # The kept result is what the run publishes (the join with syzygy-x0j4.4.3's publish step)
    ("pub-K1-session-published-as-stand-in", "PEX-REQ-010", "a session's candidate recorded as a stand-in's", RUNNER,
     "    origin: 'author-session',",
     "    origin: 'stand-in',", TRUN),
    ("pub-K2-published-from-elsewhere", "PEX-REQ-002", "a session's candidate published from anything but intake's screened copy", CMD,
     "published = await publishAuthored(out, path.join(out, 'candidates', attempt), origin, attempt,",
     "published = await publishAuthored(out, path.join(out, 'work', attempt, 'out'), origin, attempt,", TRUN),
    ("050-D1-unused-attempt-left", "PEX-REQ-050", "what an attempt with no usable result wrote left in the output directory", EGRESS_CMD,
     "    async discard(attempt) {\n      await rm(directoryOf(attempt), { recursive: true, force: true });",
     "    async discard(attempt) {\n      void attempt;", T050),
    # PEX-REQ-003: what the attempt is given, and when
    ("003-S1-started-before-send", "PEX-REQ-003", "an attempt started before its send record is written", RUNNER,
     "    const sent = await run.send(AUTHOR_ATTEMPT, provider, async (directory) => {",
     "    launched = await launcher.launch({ attempt: AUTHOR_ATTEMPT, role: 'author', directory: path.join(run.output, 'work', AUTHOR_ATTEMPT), limits, now: run.now });\n    const sent = await run.send(AUTHOR_ATTEMPT, provider, async (directory) => {", T003),
    ("003-S2-handover-missing", "PEX-REQ-003", "a working directory that does not hold what the session is handed", RUNNER,
     "      { path: HANDOVER_FILE, bytes: encoder.encode(authorHandover(AUTHOR_ATTEMPT)) },\n",
     "", T003),
    ("003-S3-result-read-beyond-out", "PEX-REQ-003", "a result read from outside out/", EGRESS_CMD,
     "      const returned = path.join(directory, 'out');\n      const keptRoot",
     "      const returned = directory;\n      const keptRoot", T003),
    ("003-S4-symlink-under-out-followed", "PEX-REQ-003", "a symlink under out/ followed out of the working directory", EGRESS_CMD,
     "      const stats = await lstat(full);",
     "      const stats = await (await import('node:fs/promises')).stat(full);", T003),
    ("003-S5-planted-symlink-sent", "PEX-REQ-003", "a working directory holding a symlink sent", EGRESS_CMD,
     "      else found.push({ path: relative, kind: 'other', sha256: '' });",
     "", T003),
    # PEX-REQ-050: no attempt tried again; a failed attempt ends its step, charged
    ("050-R1-attempt-tried-again", "PEX-REQ-050", "an attempt tried again after it ended with no usable result", RUNNER,
     "    if (!entry.resultTaken) {\n      await run.discard(AUTHOR_ATTEMPT);",
     "    if (!entry.resultTaken) {\n      await run.send(AUTHOR_ATTEMPT, provider, async () => undefined);\n      await run.discard(AUTHOR_ATTEMPT);", T050),
    ("050-R2-failed-result-taken", "PEX-REQ-050", "the result of an attempt with no usable result taken as a candidate", SESSION,
     "    resultTaken: report.end === 'completed',",
     "    resultTaken: true,", T050),
    ("050-R3-unreported-charged-zero", "PEX-REQ-050", "an attempt whose usage was not reported charged below its ceiling", SESSION,
     "isUnknown(figure) ? { measure, amount: ceiling, basis: 'ceiling' }",
     "isUnknown(figure) ? { measure, amount: 0, basis: 'ceiling' }", T050),
    ("050-R4-wall-clock-not-recorded", "PEX-REQ-050", "a stalled attempt not ended as wall-clock-limit", RUNNER,
     "      stoppedByWallClock = true;\n", "", TRUN),
    ("050-R5-only-the-child-ended", "PEX-REQ-050", "a stalled attempt's process group left running", RUNNER,
     "        if (child.pid !== undefined) process.kill(-child.pid, signal);",
     "        if (child.pid !== undefined) process.kill(child.pid, signal);", TRUN),
    ("050-R6-no-kill-after-grace", "PEX-REQ-050", "an attempt that ignores the request to stop never ended", RUNNER,
     "      kill = setTimeout(() => signalGroup('SIGKILL'), tool.graceMilliseconds);\n", "", TRUN),
    ("050-R7-turn-limit-not-passed", "PEX-REQ-050", "the step's turn limit not given to the tool", RUNNER,
     "      const options = tool.options(request.limits.maxTurns);",
     "      const options = tool.options(80);", TRUN),
    # PEX-REQ-052: the attempt's entry
    ("052-U1-attempt-not-recorded", "PEX-REQ-052", "an attempt missing from the run record", RUNNER,
     "    await run.recordAttempt(entry);\n", "", T052),
    ("052-U2-unreported-as-zero", "PEX-REQ-052", "a figure the tool did not report recorded as zero", SESSION,
     "    usage[measure] = isCount(figure, 0) ? figure : unreported(`usage.${USAGE_FIELDS[measure]}`);",
     "    usage[measure] = isCount(figure, 0) ? figure : 0;", TSESSION),
    ("052-U3-stand-in-unreported-as-zero", "PEX-REQ-052", "a stand-in attempt's unreported figures recorded as zero", SESSION,
     "  const missing = unknownBecause(why);",
     "  const missing = 0 as never;", T052),
    ("052-U4-stand-in-result-ignored", "PEX-REQ-052", "usage the stand-in reported not recorded as reported", RUNNER,
     "report = result === undefined ? unreportedAttempt('completed', 'the stand-in recorded no result for this attempt') : readToolResult(result);",
     "report = unreportedAttempt('completed', 'the stand-in recorded no result for this attempt');", T052),
    ("052-U5-model-dropped", "PEX-REQ-052", "the model the tool reported not recorded", SESSION,
     "    models: report.models,", "    models: [],", T052),
    ("052-U6-cost-not-labelled-inferred", "PEX-REQ-052", "the tool's worked-out cost recorded as a reported count", SESSION,
     "{ value: cost, label: 'Inferred',", "{ value: cost, label: 'Observed',", TSESSION),
    ("052-U7-environment-values-recorded", "PEX-REQ-052", "the values of the operator's environment written into the record", RUNNER,
     "          ...SESSION_ENVIRONMENT.filter((name) => process.env[name] !== undefined),",
     "          ...SESSION_ENVIRONMENT.map((name) => `${name}=${process.env[name]}`),", TRUN),
    # Task 1.18: the confirmed options and the environment
    ("118-O1-restricted-dropped", "task 1.18", "the option that confines the tool's files and removes its execution tools dropped", RUNNER,
     "    '--restricted',\n", "", TRUN),
    ("118-O2-whole-environment-passed", "task 1.18", "the command's whole environment given to the session", RUNNER,
     "  return { ...environment, ...tool.switches };",
     "  return { ...process.env as Record<string, string>, ...tool.switches };", TRUN),
    ("118-O3-traffic-switch-dropped", "task 1.18", "the switch that keeps the tool's traffic to the provider dropped", RUNNER,
     "  switches: { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },", "  switches: {},", TRUN),
    ("118-O4-started-elsewhere", "task 1.18", "the process started outside its working directory", RUNNER,
     "{ cwd: request.directory, env: environment,", "{ cwd: path.dirname(request.directory), env: environment,", TRUN),
    # The placement guard (recheck of #1204 at bb4fd313c): an assignment pattern's key, and a cast to a literal key type
    ("guard-G1-literal-assignment-key", "PEX-REQ-004", "assignment destructuring by a string-literal key ({ 'constructor': F } = f)", GUARD,
     "if ((ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) && REFLECTIVE_MEMBERS.has(name.text)) {",
     "if (ts.isIdentifier(name) && REFLECTIVE_MEMBERS.has(name.text)) {", TGUARD),
    ("guard-G2-computed-assignment-key", "PEX-REQ-004", "assignment destructuring by a computed key ({ ['constructor']: F } = f, { [key]: F } = f)", GUARD,
     "        } else if (ts.isComputedPropertyName(name)\n",
     "        } else if (false && ts.isComputedPropertyName(name)\n", TGUARD),
    ("guard-G3-cast-to-literal-key", "PEX-REQ-004", "a cast to a string-literal type that bounds a key the checker does not hold", GUARD,
     "        if (literals.size > 0) {",
     "        if (false) {", TGUARD),
    ("guard-G4-cast-of-same-literal-refused", "PEX-REQ-004", "a cast whose operand is already one of the literals refused with the rest", GUARD,
     "if (!parts.every((part) => part.isStringLiteral() && literals.has(part.value))) reflective.push",
     "if (!parts.every((part) => part.isStringLiteral() && false)) reflective.push", TGUARD),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


def run_tests(project: str, files: list[str]) -> dict:
    with tempfile.TemporaryDirectory() as scratch:
        report = Path(scratch) / "report.json"
        proc = subprocess.run(
            ["npx", "vitest", "run", "--project", project, *files, "--reporter=json", f"--outputFile={report}"],
            cwd=ROOT, capture_output=True, text=True, timeout=600)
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
            subprocess.run(["pkill", "-f", "stub-tool.mjs"], capture_output=True)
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
        "title": "syzygy-x0j4.4.5 rule-6 mutants: the session runner's falsifiers of PEX-REQ-003, PEX-REQ-050 and PEX-REQ-052, and the real-mode options of task 1.18",
        "bead": "syzygy-x0j4.4.5",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-4-5/tools/run_mutants.py",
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
