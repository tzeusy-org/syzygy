#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.6.2, part B1 (A-468): the budget checked before every step, an overrun ending the run at
once, the coach's captures made only for a coach that fits (the #1234 review's S1), the single stop decider and the usage totals (PEX-REQ-050, 051, 052). Each mutant is observed through the test file that
states the property: the core's own tests for the arithmetic and the stop table, the conformance files for the command.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made; set
MUTANT_TMP_ROOT to a short directory (about 27 bytes or fewer), since the integration tier refuses a long TMPDIR.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-6-2/tools/run_mutants.py --out <record.json>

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

T050 = ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")
T052 = ("integration", "apps/syzygy/src/explain/pex-req-052.test.ts")
TLOOP = ("unit", "packages/polaris-explanation/src/loop.test.ts")
TSTOP = ("unit", "packages/polaris-explanation/src/stop.test.ts")
LOOP = "packages/polaris-explanation/src/loop.ts"
STOP = "packages/polaris-explanation/src/stop.ts"
RUN_RECORD = "packages/polaris-explanation/src/run-record.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
COACH_STEP = "apps/syzygy/src/explain/coach-step.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"

MUTANTS = [
    # The fit: a step starts only when its ceiling fits in the budget less every charge; one that fits exactly starts.
    ("F1-charges-ignored", "PEX-REQ-050", "a step's ceiling is compared with the whole budget, not with what remains", LOOP,
     "  const remaining = budget.limit - sum.charged;\n  if (ceiling > remaining) {",
     "  const remaining = budget.limit - sum.charged;\n  if (ceiling > budget.limit) {", T050),
    ("F2-exact-fit-refused", "PEX-REQ-050", "a step whose ceiling equals what remains is not started", LOOP,
     "  if (ceiling > remaining) {", "  if (ceiling >= remaining) {", T050),
    ("F3-no-check-before-a-step", "PEX-REQ-050", "the runner starts a step whatever the budget", RUNNER,
     "  const fits = withinBudget(run, input.settings, input.role);\n  if (fits !== undefined) return fits;",
     "  const fits = withinBudget(run, input.settings, input.role);\n  if (false) return fits;", T050),
    # The #1234 review's S1: the coach's captures made and recorded for a coach that will not start.
    ("F7-captures-before-the-budget", "PEX-REQ-050", "a coach that does not fit still has its captures made and recorded", COACH_STEP,
     "  const fits = withinBudget(input.run, settings, 'coach');\n  if (fits !== undefined) return fits;\n",
     "", T050),
    # Since the #1234 review's S1 the coach step asks the budget before its captures, so this is where a coach that does not fit
    # is told. (The first record's F4 mutated `if ('exhausted' in ended) return { exhausted: ended.exhausted };` after the
    # attempt; that line is now reached only by an overrun, where the step returns before intake either way and decideStop's
    # backstop reads the same overrun from the record, so that mutant is equivalent and is not run.)
    ("F4-coach-not-fitting-ignored", "PEX-REQ-050", "a coach step that does not fit reads as no assessment, not budget exhausted", COACH_STEP,
     "  if (fits !== undefined) return fits;", "  if (fits !== undefined) return {};", T050),
    ("F5-escalation-not-fitting-ignored", "PEX-REQ-050", "an escalation that does not fit is passed over and the run stops by the later rows", COACH_STEP,
     "  if ('exhausted' in asked) return { exhausted: asked.exhausted };", "  if ('exhausted' in asked) return {};", T050),
    ("F6-author-not-fitting-falls-through", "PEX-REQ-050", "the command publishes and assesses after the author step did not fit", COMMAND,
     "      if (blocked === undefined && exhausted === undefined) {", "      if (blocked === undefined) {", T050),
    # The overrun: past the budget the run ends at once, nothing taken in; exactly at it is not past it.
    ("O1-at-budget-is-over", "PEX-REQ-050", "a run at exactly its budget reads as past it", LOOP,
     "  if (sum.charged <= budget.limit) return undefined;", "  if (sum.charged < budget.limit) return undefined;", T050),
    ("O2-overrun-result-taken", "PEX-REQ-050", "what an attempt that passed the budget returned is taken in and published", RUNNER,
     "  return passedBudget(run) ?? { kept: intake.kept };", "  return { kept: intake.kept };", T050),
    ("O3-overrun-failure-recorded", "PEX-REQ-050", "a failed attempt that passed the budget still yields an invalid assessment", RUNNER,
     "    return passedBudget(run) ?? { noResult:", "    return { noResult:", T050),
    ("O4-remaining-negative", "PEX-REQ-052", "the spend shows a negative remainder once the budget is passed", LOOP,
     "        remaining: sum.charged > budget.limit ? 0 : budget.limit - sum.charged,",
     "        remaining: budget.limit - sum.charged,", T050),
    # The measure guard: nothing is summed across two measures.
    ("G1-budget-measure-unguarded", "PEX-REQ-050", "a budget in a name that is no usage measure is charged against", LOOP,
     "  if (!isUsageMeasure(measure)) {\n    return { refused:", "  if (false) {\n    return { refused:", TLOOP),
    ("G2-charge-measure-unguarded", "PEX-REQ-050", "a charge in another measure is added to the budget's sum", LOOP,
     "    if (attempt.charged.measure !== measure) {", "    if (false) {", TLOOP),
    # The stop: one decider, the first row that applies.
    ("S1-overrun-backstop-gone", "PEX-REQ-051", "an overrun the record shows is missed when no input names it", STOP,
     "  const exhausted = inputs.exhausted ?? (passed !== undefined && 'exhausted' in passed ? passed.exhausted : undefined);",
     "  const exhausted = inputs.exhausted;", TSTOP),
    ("S2-budget-above-blocked", "PEX-REQ-051", "a blocked run over budget stops budget exhausted", STOP,
     "  if (inputs.blocked !== undefined) return naming(stopWithoutLoop(inputs.blocked));",
     "  if (inputs.blocked !== undefined && overrun(record.configuration.budget, record.attempts) === undefined) return naming(stopWithoutLoop(inputs.blocked));", TSTOP),
    # The #1234 review's R4: a published candidate with no coach ranked below the budget.
    ("S6-no-coach-below-budget", "PEX-REQ-051", "a run with no coach and a step that did not fit stops budget exhausted", STOP,
     "  if (kept !== undefined && inputs.noCoach !== undefined) return",
     "  if (kept !== undefined && inputs.noCoach !== undefined && inputs.exhausted === undefined) return", TSTOP),
    ("S3-defect-above-budget", "PEX-REQ-051", "a run over budget that published nothing stops recipe defect", STOP,
     "  if (exhausted !== undefined) return naming(", "  if (exhausted !== undefined && kept !== undefined) return naming(", TSTOP),
    ("S4-foreign-not-named", "PEX-REQ-051", "a foreign site file beside a blocked or exhausted run goes unnamed", STOP,
     "  const naming = (stop: StopDecision): StopDecision => (foreign.length === 0 ? stop :",
     "  const naming = (stop: StopDecision): StopDecision => (true ? stop :", TSTOP),
    ("S5-foreign-not-a-defect", "PEX-REQ-051", "a foreign site file beside a ready candidate stops ready", STOP,
     "  if (foreign.length > 0) return { reason: 'recipe defect'", "  if (false) return { reason: 'recipe defect'", TSTOP),
    # The totals: per measure, saying what each covers, Unknown never zero, and present in the closed record.
    ("T1-always-complete", "PEX-REQ-052", "a total over two of three attempts reads as complete", LOOP,
     "covers, of, complete: covers === of };", "covers, of, complete: true };", T052),
    ("T2-unknown-as-zero", "PEX-REQ-052", "a measure no attempt reported totals zero", LOOP,
     "amount: covers === 0 && of > 0 ? noneReported(measure, of) : total,", "amount: total,", TLOOP),
    ("T3-cost-unreported-as-zero", "PEX-REQ-052", "a run whose attempts reported no cost totals zero dollars", LOOP,
     "      value: costCovers === 0 && of > 0 ? noneReported('a cost in US dollars', of) : cost,", "      value: cost,", TLOOP),
    ("T4-totals-not-recorded", "PEX-REQ-052", "the closed record carries no usage totals", RUN_RECORD,
     "relationships, usage: usageTotals(record.configuration.budget, record.attempts), stop, files };",
     "relationships, stop, files };", T052),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


# Short: the e2e capture tests start Chrome under the run's TMPDIR, below about 83 bytes of the test runner's and the test's own
# directories, and its socket's path may not pass 107 bytes. So the root is MUTANT_TMP_ROOT when given, else the system's
# temporary directory, and each run's TMPDIR under it is a counter.
RUN_ROOT = Path(tempfile.mkdtemp(prefix="m62-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
        "title": "syzygy-x0j4.6.2 B1 rule-6 mutants: the budget before every step, the overrun, the stop decider and the usage totals",
        "bead": "syzygy-x0j4.6.2",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-6-2/tools/run_mutants.py",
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
