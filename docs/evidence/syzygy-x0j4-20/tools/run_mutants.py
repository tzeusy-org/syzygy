#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.20 and syzygy-x0j4.11 (polaris-explanation 0.2.7): the five code changes the clause
settlement makes. An outside link's check result is `external`, not a check not run (item 12); a run with no coach stops
*evidence or access blocked*, not *recipe defect* (x0j4.11); the record names the kept candidate (item 11); a qualification
with no text a reader sees fails its check (item 9); the budget's measure is one the session tool reports and the recipe's
ceilings share (item 10); and the contents list a file whose name screening withheld (item 1). Three more pin item 12's readers: the coach's
checks.json, the author's repair hand-over and the coach's instructions carry `external` as recorded. The #1233 review added five: the blank fillers and combining-only
text (S2), the coach told of styled-hidden text, and the coach's and the pairwise step's own measure checks (N1, S1). Each mutant is observed through
the test file that states the property.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made; set
MUTANT_TMP_ROOT to a short directory (about 27 bytes or fewer), since the integration tier refuses a long TMPDIR.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-20/tools/run_mutants.py --out <record.json>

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

T021 = ("integration", "apps/syzygy/src/explain/pex-req-021.test.ts")
T041 = ("integration", "apps/syzygy/src/explain/pex-req-041.test.ts")
T050 = ("integration", "apps/syzygy/src/explain/pex-req-050.test.ts")
T052 = ("integration", "apps/syzygy/src/explain/pex-req-052.test.ts")
T002 = ("integration", "apps/syzygy/src/explain/pex-req-002.test.ts")
TRUNNER = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
TCORE = ("unit", "packages/polaris-explanation/src/core.test.ts")
TSTATEMENTS = ("unit", "packages/polaris-explanation/src/statements.test.ts")
TSESSION = ("unit", "packages/polaris-explanation/src/session.test.ts")
TCOMMAND = ("unit", "apps/syzygy/src/explain/command.test.ts")
TCOACH = ("unit", "packages/polaris-explanation/src/coach.test.ts")
TPACKET = ("integration", "apps/syzygy/src/explain/coach-packet.test.ts")
TPAIRWISE = ("integration", "apps/syzygy/src/explain/calibration-pairwise.test.ts")
COACH_STEP = "apps/syzygy/src/explain/coach-step.ts"
PAIRWISE = "apps/syzygy/src/explain/calibration-pairwise.ts"
COACH = "packages/polaris-explanation/src/coach.ts"
ASSESSMENT = "packages/polaris-explanation/src/assessment.ts"
COACH_MD = "packages/polaris-explanation/recipe/coach.md"
PUBLICATION = "packages/polaris-explanation/src/publication.ts"
STOP = "packages/polaris-explanation/src/stop.ts"
STATEMENTS = "packages/polaris-explanation/src/statements.ts"
SESSION = "packages/polaris-explanation/src/session.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"

MUTANTS = [
    # Item 12: the outside link recorded as a check not run again; the stop reading `external` as not run.
    ("E1-external-recorded-not-run", "PEX-REQ-021", "an outside link's check is recorded as not run", PUBLICATION,
     "      checks.push({ check: 'link', subject, result: 'external', detail: link.detail });",
     "      checks.push({ check: 'link', subject, result: 'not-run', detail: link.detail });", T021),
    ("E2-stop-reads-external-as-not-run", "PEX-REQ-051", "a candidate whose one outside link is marked stops recipe defect", STOP,
     "  const notRun = checks.filter((check) => check.result === 'not-run');",
     "  const notRun = checks.filter((check) => check.result === 'not-run' || check.result === 'external');", T041),
    # syzygy-x0j4.11: the coachless branch of the stop gone; the command answering unassessed where there is no coach.
    ("C1-coachless-branch-gone", "PEX-REQ-051", "a run with no coach stops recipe defect", STOP,
     "  if (published?.candidate !== undefined && published.noCoach !== undefined) {",
     "  if (false) {", TCORE),
    ("C2-no-launcher-unassessed", "PEX-REQ-051", "a run given no session launcher stops recipe defect", COMMAND,
     "  return { noCoach: standIn === null ? 'the command was given no session launcher' : 'no coach result was handed in with --stand-in' };",
     "  return { unassessed: standIn === null ? 'the command was given no session launcher' : 'no coach result was handed in with --stand-in' };", TRUNNER),
    ("C3-stand-in-without-coach-unassessed", "PEX-REQ-051", "a stand-in run with no coach result stops recipe defect", COMMAND,
     "      return { noCoach: 'the stand-in records no coach result (no coach/ directory) and no coach attempt was started' };",
     "      return { unassessed: 'the stand-in records no coach result (no coach/ directory) and no coach attempt was started' };", T052),
    # Item 11: the kept candidate not recorded.
    ("K1-kept-not-recorded", "PEX-REQ-052", "the record names no kept candidate though one was published", COMMAND,
     "    keptCandidate: current().keptCandidate ?? publication.candidate,",
     "    keptCandidate: current().keptCandidate,", T052),
    # Item 9: the qualification text check gone; a zero-width character read as text.
    ("Q1-empty-qualification-passes", "PEX-REQ-034", "a qualification with no text a reader sees passes the check", STATEMENTS,
     "    if (!SEEN_TEXT.test(textOf(element))) {",
     "    if (false) {", TSTATEMENTS),
    ("Q2-format-character-seen", "PEX-REQ-034", "a qualification holding only a zero-width character passes the check", STATEMENTS,
     "const SEEN_TEXT = /[^\\s\\p{Cf}\\p{M}\\u115F\\u1160\\u3164\\uFFA0\\u2800]/u;",
     "const SEEN_TEXT = /[^\\s\\p{M}\\u115F\\u1160\\u3164\\uFFA0\\u2800]/u;", TSTATEMENTS),
    # #1233 S2: the blank fillers and combining-only text read as text again.
    ("Q3-blank-fillers-seen", "PEX-REQ-034", "a qualification holding only a Hangul filler or the blank braille pattern passes", STATEMENTS,
     "const SEEN_TEXT = /[^\\s\\p{Cf}\\p{M}\\u115F\\u1160\\u3164\\uFFA0\\u2800]/u;",
     "const SEEN_TEXT = /[^\\s\\p{Cf}\\p{M}]/u;", TSTATEMENTS),
    ("Q4-combining-only-seen", "PEX-REQ-034", "a qualification holding only combining marks passes", STATEMENTS,
     "const SEEN_TEXT = /[^\\s\\p{Cf}\\p{M}\\u115F\\u1160\\u3164\\uFFA0\\u2800]/u;",
     "const SEEN_TEXT = /[^\\s\\p{Cf}\\u115F\\u1160\\u3164\\uFFA0\\u2800]/u;", TSTATEMENTS),
    ("Q5-coach-not-told-styles", "PEX-REQ-034", "the coach is not told a qualification hidden by style is its to report", COACH_MD,
     "   A qualification whose text a style hides (no display, no\n   visibility, a colour or size that cannot be read): report class\n   `qualification`, its block as `subject`. The check reads characters,\n   not styles.\n",
     "", TCOACH),
    # Item 10: any lowercase measure name taken; the step's measure not compared; the author step not given the budget's measure.
    ("B1-any-measure-name", "PEX-REQ-050", "a budget in a measure the session tool does not report is taken", COMMAND,
     "  if (!(USAGE_MEASURES as readonly string[]).includes(measure)) {",
     "  if (!/^[a-z][a-z0-9-]{0,63}$/u.test(measure)) {", TCOMMAND),
    ("B2-measures-not-compared", "PEX-REQ-050", "a step starts with ceilings in another measure than the budget's", SESSION,
     "  if (settings.ceilings.measure !== budgetMeasure) {",
     "  if (false) {", TSESSION),
    # #1233 N1 and S1: the coach step's and the pairwise step's own checks, each reached with no author step before it.
    ("B4-coach-step-unchecked", "PEX-REQ-050", "a coach attempt starts with ceilings in another measure than the budget's", COACH_STEP,
     "  const settings = readStepSettings(input.recipe.find((file) => file.path === SETTINGS_FILE)?.bytes, input.run.record().configuration.budget.measure);",
     "  const settings = readStepSettings(input.recipe.find((file) => file.path === SETTINGS_FILE)?.bytes, 'output-tokens');", TPACKET),
    ("B5-pairwise-step-unchecked", "PEX-REQ-050", "a pairwise attempt starts with ceilings in another measure than the budget's", PAIRWISE,
     "    const settings = readStepSettings(run.recipe.find((file) => file.path === SETTINGS_FILE)?.bytes, run.record().configuration.budget.measure);",
     "    const settings = readStepSettings(run.recipe.find((file) => file.path === SETTINGS_FILE)?.bytes, 'output-tokens');", TPAIRWISE),
    ("B3-author-step-not-given-the-budget", "PEX-REQ-050", "the author step starts under a budget in another measure than its ceiling", RUNNER,
     "run.recipe.find((file) => file.path === SETTINGS_FILE)?.bytes, run.record().configuration.budget.measure);",
     "run.recipe.find((file) => file.path === SETTINGS_FILE)?.bytes, 'output-tokens');", T050),
    # Item 1: the withheld name not listed in the contents.
    ("W1-withheld-name-not-listed", "PEX-REQ-002", "a file whose name screening withheld is shown nowhere in the site", PUBLICATION,
     "      withheld.push({ path: item.file, notice: null });\n",
     "", T002),
    # The lead's pin of item 12: every reader of a recorded result carries `external` as recorded, and the coach is told what it
    # means. (The result set itself is pinned by the typecheck, which a vitest run does not perform.)
    ("P1-coach-sees-not-run", "PEX-REQ-021", "the coach's checks.json shows an outside link as a check not run", COACH,
     "    results: record.checks.filter((check) => check.candidate === candidate).map(({ candidate: _candidate, ...check }) => check),\n    trustFailures: published?.trustFailures ?? [],",
     "    results: record.checks.filter((check) => check.candidate === candidate).map(({ candidate: _candidate, ...check }) => ({ ...check, result: check.result === 'external' ? 'not-run' : check.result })),\n    trustFailures: published?.trustFailures ?? [],", TCOACH),
    ("P2-handover-sees-not-run", "PEX-REQ-021", "the author's repair hand-over shows an outside link as a check not run", ASSESSMENT,
     "      results: record.checks.filter((check) => check.candidate === candidate).map(({ candidate: _candidate, ...check }) => check),",
     "      results: record.checks.filter((check) => check.candidate === candidate).map(({ candidate: _candidate, ...check }) => ({ ...check, result: check.result === 'external' ? 'not-run' : check.result })),", TCOACH),
    ("P3-coach-not-told", "PEX-REQ-021", "the coach is not told what an external result means", COACH_MD,
     "   Each result is `passed`, `failed`, `not-run` (the check could not\n   run) or `external` (a link outside the site, marked as external and\n   neither fetched nor resolved; not a check not run).\n",
     "", TCOACH),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


# Short: the e2e capture tests start Chrome under the run's TMPDIR, below about 83 bytes of the test runner's and the test's own
# directories, and its socket's path may not pass 107 bytes. So the root is MUTANT_TMP_ROOT when given, else the system's
# temporary directory, and each run's TMPDIR under it is a counter.
RUN_ROOT = Path(tempfile.mkdtemp(prefix="m20-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
        "title": "syzygy-x0j4.20 and syzygy-x0j4.11 rule-6 mutants: the code changes of polaris-explanation 0.2.7",
        "bead": "syzygy-x0j4.20, syzygy-x0j4.11",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-20/tools/run_mutants.py",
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
