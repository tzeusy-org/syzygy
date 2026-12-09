#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.6.1 (M3-A; polaris-explanation PEX-REQ-030, PEX-REQ-031, PEX-REQ-032): one mutant per
falsifier of the three requirements, and per predicate of the checks that discharge them. The opening check fails an opening of
neither form, marked in the opening (or in the contents when there is none), and an inference does not pass it; the journey
check fails no journey and no Unknown in its place, a journey with no branch or limit and no fixed form, a journey of one step
or a framing step, and a journey the opening's page does not link to; every listed relationship has its disposition for every
candidate, a drawn one names a figure the candidate holds, an edge marked with no reference is kept, marked at the figure and
recorded as a trust failure, a reference on a group around an edge counts, and a gap statement about a figure stands inside it.
The recipe's text tells the author and the coach so. Mutants of the conformance tests run them through the command.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file that owns
the predicate, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test (AC-6). Every test run gets its own
TMPDIR under a directory this run made, and after each run any process whose command line names that directory is ended:
nothing outside this run is matched.

Usage, from the repository root of a clean checkout at the commit to record:
  TMPDIR=/tmp/m-x61 python3 docs/evidence/syzygy-x0j4-6-1/tools/run_mutants.py --out <record.json>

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

T030 = ("integration", "apps/syzygy/src/explain/pex-req-030.test.ts")
T031 = ("integration", "apps/syzygy/src/explain/pex-req-031.test.ts")
T032 = ("integration", "apps/syzygy/src/explain/pex-req-032.test.ts")
T040 = ("integration", "apps/syzygy/src/explain/pex-req-040.test.ts")
TREL = ("unit", "packages/polaris-explanation/src/relationships.test.ts")
TRC = ("unit", "packages/polaris-explanation/src/reader-contract.test.ts")
TCOACH = ("unit", "packages/polaris-explanation/src/coach.test.ts")

PUBLICATION = "packages/polaris-explanation/src/publication.ts"
CONTRACT = "packages/polaris-explanation/src/reader-contract.ts"
RELATIONSHIPS = "packages/polaris-explanation/src/relationships.ts"
ASSESSMENT = "packages/polaris-explanation/src/assessment.ts"
STATEMENTS = "packages/polaris-explanation/src/statements.ts"
STOP = "packages/polaris-explanation/src/stop.ts"
CONVENTIONS = "packages/polaris-explanation/recipe/conventions.md"
COACH = "packages/polaris-explanation/recipe/coach.md"
AUTHOR = "packages/polaris-explanation/recipe/author.md"

MUTANTS = [
    # PEX-REQ-030: the opening
    ("O1-opening-failure-unmarked", "PEX-REQ-030", "an opening of neither form published unmarked", PUBLICATION,
     "    contractInsertions.push({ at: inlinePlace(mark.element, parentOf), text: failed.mark });\n", "", T030),
    ("O2-no-opening-unmarked", "PEX-REQ-030", "a site with no opening published with no mark in the contents", PUBLICATION,
     "        routeMarks.push(", "        void (", T030),
    ("O3-inference-passes", "PEX-REQ-030", "an opening of kind inference passing the check", CONTRACT,
     "  if (kind === 'declares') {", "  if (kind === 'declares' || kind === 'inference') {", T030),
    ("O4-uncited-declares-passes", "PEX-REQ-030", "a declares opening with no resolving reference passing", CONTRACT,
     "    if (references.some((inner) => page.resolves(inner))) {", "    if (true) {", T030),
    ("O5-failure-no-trust-failure", "PEX-REQ-030", "a failed opening or journey check recorded as no trust failure", PUBLICATION,
     "    trustFailures.push({ class: 'opening-or-journey', foundBy: `check:${mark.check}`, subject: failed.subject, detail: mark.detail });\n", "", T030),
    ("O6-checks-not-run", "PEX-REQ-030", "the opening and journey checks never run at publication", PUBLICATION,
     "  const results = [checkOpening(read), checkJourney(read)];", "  const results: ContractResult[] = [];", T030),
    # PEX-REQ-031: the journey
    ("J1-no-journey-passes", "PEX-REQ-031", "no journey and no Unknown in its place, unrecorded", CONTRACT,
     "  if (journey === undefined) return { check: 'journey', result: 'failed',", "  if (journey === undefined) return { check: 'journey', result: 'passed',", T031),
    ("J2-no-branch-or-limit-passes", "PEX-REQ-031", "a journey with no branch or limit block and no fixed form passing", CONTRACT,
     "  if (branches.length === 0 && fixed.length === 0) {", "  if (false) {", T031),
    ("J3-unreachable-passes", "PEX-REQ-031", "a journey not reachable from the opening passing", CONTRACT,
     "  else if (opening.page.site !== page.site && !opening.page.linksTo.includes(page.site)) {", "  else if (false) {", T031),
    ("J4-links-unread", "PEX-REQ-031", "the opening's page's links not read, so a linked journey reads as unreachable", PUBLICATION,
     "      if (target !== site) linksTo.add(target);", "      void target;", T031),
    ("J5-one-step-passes", "PEX-REQ-031", "a journey of one step passing", CONTRACT, "  if (steps.length < 2)", "  if (steps.length < 1)", T031),
    ("J6-framing-step-passes", "PEX-REQ-031", "a journey step marked framing passing", CONTRACT,
     "  const kindless = steps.filter((step) => kindOf(step) === undefined).length;", "  const kindless = steps.filter((step) => kindOf(step) === undefined && !isFraming(step)).length;", T031),
    # PEX-REQ-032: the dispositions
    ("R1-unassessed-has-no-disposition", "PEX-REQ-032", "a listed relationship with no disposition for a candidate no valid assessment judged", RELATIONSHIPS,
     "  return listed.map((relationship): CandidateRelationship => {", "  return listed.filter((relationship) => own?.relationships.some((entry) => entry.relationship === relationship) === true).map((relationship): CandidateRelationship => {", T040),
    ("R2-drawn-absent-figure-valid", "PEX-REQ-032", "a relationship marked drawn at a figure the candidate does not hold taken in as valid", ASSESSMENT,
     "      if (!figures.has(figure)) {", "      if (false) {", T032),
    ("R3-unassessed-read-as-drawn", "PEX-REQ-032", "a relationship Unknown for the candidate read as drawn by the stop", STOP,
     "dispositions.filter((entry) => entry.disposition !== 'drawn')", "dispositions.filter((entry) => entry.disposition === 'missing')", TREL),
    # PEX-REQ-032: the edges
    ("E1-edge-unmarked", "PEX-REQ-032", "an unreferenced edge published unmarked", PUBLICATION,
     "      atEnd.push(failed.mark);\n", "", T032),
    ("E2-edge-removed", "PEX-REQ-032", "an unreferenced edge removed from the published figure", PUBLICATION,
     "      atEnd.push(failed.mark);\n", "      atEnd.push(failed.mark);\n      insertions.push({ at: edge.open.start, text: '<!--' }, { at: (edge.close ?? edge.open).end, text: '-->' });\n", T032),
    ("E3-edge-no-trust-failure", "PEX-REQ-032", "an unreferenced edge recorded as no trust failure", PUBLICATION,
     "      trustFailures.push({ class: 'reference', foundBy: 'check:reference', subject: failed.subject, detail });\n", "", T032),
    ("E4-group-reference-ignored", "PEX-REQ-032", "a reference on the group around an edge not counted", PUBLICATION,
     "(at === edge || at.name === 'g')", "at === edge", T032),
    ("E5-edges-unread", "PEX-REQ-032", "no edge read: every unreferenced edge passes", PUBLICATION,
     "    const edges = descendants.filter((inner) => inner.namespace === 'svg' && hasAttribute(inner, 'data-pex-edge'));",
     "    const edges = descendants.filter(() => false);", T032),
    # PEX-REQ-032: the gap statement
    ("G1-gap-outside-passes", "PEX-REQ-032", "a gap statement outside its figure's block passing the check", STATEMENTS,
     "    } else if (![...ancestors(element)].includes(figure)) {", "    } else if (false) {", T032),
    # The recipe's text
    ("T1-edges-not-told", "PEX-REQ-032", "the shipped conventions not saying an edge is marked and referenced", CONVENTIONS,
     "- Every SVG element that draws an edge,", "- An SVG element that draws an edge,", TCOACH),
    ("T2-coach-not-asked-edges", "PEX-REQ-032", "the shipped coach instructions not asking for the unmarked-edge judgment", COACH,
     "The capability reads as edges\n   only the SVG elements marked `data-pex-edge`", "The capability reads edges", TCOACH),
    ("T3-author-not-told-edges", "PEX-REQ-032", "the shipped author instructions not saying to mark every edge", AUTHOR,
     "Mark\n   every edge with `data-pex-edge`", "Draw\n   every edge", TCOACH),
    ("T4-opening-not-told", "PEX-REQ-030", "the shipped conventions not saying what the opening's first block is", CONVENTIONS,
     "The opening is the first element marked `data-pex-opening`, in page\norder.", "The opening is marked.", TCOACH),
    ("T5-steps-not-told", "PEX-REQ-031", "the shipped conventions not saying a step carries a kind", CONVENTIONS,
     "- two or more steps: each a block of a kind (never framing) marked\n  `data-pex-step`;", "- steps marked `data-pex-step`;", TCOACH),
    # The #1230 review (S1, S2, N1 to N3)
    ("S1a-empty-declares-passes", "PEX-REQ-030", "an empty declares block with a resolving reference passing the opening check", CONTRACT,
     "    if (words(textOf(first)) === '') return failed(", "    if (false) return failed(", TRC),
    ("S1b-empty-step-passes", "PEX-REQ-031", "an empty step of a kind passing", CONTRACT,
     "  if (blank > 0) unmet.push(", "  if (false) unmet.push(", TRC),
    ("S1c-framing-limit-passes", "PEX-REQ-031", "a branch or limit marked framing satisfying the journey", CONTRACT,
     " && kindOf(candidate.element) !== undefined && !empty(candidate.element);", " && !empty(candidate.element);", TRC),
    ("S1c2-framing-limit-passes-command", "PEX-REQ-031", "the same, through the command", CONTRACT,
     " && kindOf(candidate.element) !== undefined && !empty(candidate.element);", " && !empty(candidate.element);", T031),
    ("S1d-empty-limit-passes", "PEX-REQ-031", "an empty branch or limit of a kind satisfying the journey", CONTRACT,
     " && kindOf(candidate.element) !== undefined && !empty(candidate.element);", " && kindOf(candidate.element) !== undefined;", TRC),
    ("N2a-framing-input-passes", "PEX-REQ-031", "a framing input passing", CONTRACT,
     "  else if (kindOf(input) === undefined) unmet.push(", "  else if (false) unmet.push(", TRC),
    ("N2b-framing-outcome-passes", "PEX-REQ-031", "a framing outcome passing", CONTRACT,
     "  else if (kindOf(outcome) === undefined) unmet.push(", "  else if (false) unmet.push(", TRC),
    ("X2-step-after-outcome-passes", "PEX-REQ-031", "a step after the journey's outcome passing", CONTRACT,
     "  if (outcome !== undefined && steps.some((step) => !before(step, outcome))) unmet.push(", "  if (false) unmet.push(", TRC),
    ("X3a-empty-input-passes", "PEX-REQ-031", "an empty input of a kind passing", CONTRACT,
     "  if (input === undefined || empty(input)) unmet.push(", "  if (input === undefined) unmet.push(", TRC),
    ("X3b-empty-outcome-passes", "PEX-REQ-031", "an empty outcome of a kind passing", CONTRACT,
     "  if (outcome === undefined || empty(outcome)) unmet.push(", "  if (outcome === undefined) unmet.push(", TRC),
    ("X4-fixed-form-before-passes", "PEX-REQ-031", "the fixed no-branch form before the journey, on its page, passing", CONTRACT,
     "    ? outcome === undefined || candidate.element.open.start > (outcome.close ?? outcome.open).end", "    ? true", TRC),
    ("N1-unreached-page-passes", "PEX-REQ-031", "a limit on a page no link from the opening's page reaches satisfying the journey", CONTRACT,
     "    : reachable.has(candidate.page.site);", "    : true;", TRC),
    ("X1-root-reference-counts", "PEX-REQ-032", "a reference on the drawing's root counted as an edge's", PUBLICATION,
     "(at === edge || at.name === 'g')", "true", T032),
    ("N3-stray-edge-unchecked", "PEX-REQ-032", "an edge marked outside any marked figure left unchecked", PUBLICATION,
     "const strays = [...elementsOf(element.children)].filter((inner) => inner.namespace === 'svg' && hasAttribute(inner, 'data-pex-edge'));",
     "const strays: ElementNode[] = [];", T032),
    ("T6-reach-not-told", "PEX-REQ-031", "the shipped conventions not saying where the branch or limit stands, of a kind and with text", CONVENTIONS,
     "Each of them holds text. After the outcome, on the journey's page or on a\npage a reader reaches by links from the opening's page, at least one\nblock of a kind (never framing), with text, marked",
     "After the outcome, on any page, at least one block marked", TCOACH),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x61-"))


def end_strays(tmp: Path) -> None:
    """Ends any process whose command line names this test run's TMPDIR: anything it started, nothing else."""
    subprocess.run(["pkill", "-KILL", "-u", str(os.getuid()), "-f", str(tmp) + "/"], capture_output=True)


def run_tests(project: str, files: list[str]) -> dict:
    tmp = Path(tempfile.mkdtemp(dir=RUN_ROOT))
    with tempfile.TemporaryDirectory() as scratch:
        report = Path(scratch) / "report.json"
        proc = subprocess.run(
            ["npx", "vitest", "run", "--project", project, *files, "--reporter=json", f"--outputFile={report}"],
            cwd=ROOT, capture_output=True, text=True, timeout=900, env={**os.environ, "TMPDIR": str(tmp)})
        end_strays(tmp)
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
        "title": "syzygy-x0j4.6.1 rule-6 mutants: the opening and journey checks, every listed relationship's disposition, a drawn relationship naming a real figure, unreferenced edges kept and marked, and gap statements inside their figure; with the #1230 review's S1, S2 and N1 to N3",
        "bead": "syzygy-x0j4.6.1",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-6-1/tools/run_mutants.py",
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
