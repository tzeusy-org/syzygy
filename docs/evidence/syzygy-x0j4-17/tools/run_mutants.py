#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.17 and syzygy-x0j4.18 (polaris-explanation 0.2.0: PEX-REQ-010, PEX-REQ-012; the 2026-12-08
audit's publication findings): one mutant per predicate of the fixes. A drawing outside a figure marked data-pex-figure fails
its text-equivalent check at the drawing and is a stop of the route; every drawing of a figure is read for its labels. Admission
refuses an HTML title in the body and a page that does not declare its encoding within its first 1024 bytes, counted in bytes.
The shell places an opening, journey or equivalent anchor at the first phrasing of a table, row group or list; a page whose
published form fails the list is refused in place and the site assembled without it. A file whose name reads as a page is a
refused page when it is refused for its name. From syzygy-x0j4.27 (#1220's review residuals): a row group's or a grouped
description list's anchor lands inside it in a browser; an aria-current other than "page" is refused; the route stays in
reading order once the site is assembled in rounds. From x0j4.17 item 3: the shipped coach instructions ask for the order
judgment and the conventions put every drawing in a marked figure. Mutants marked with the conformance tests run them through
the command; the browser mutants need SYZYGY_POC_BROWSER, and with no browser their row reports no test and counts as
survived. From #1224's review: a marked figure inside another is refused (S1), and an SVG nested in a figure's drawing is part of
that drawing (N5).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file that owns
the predicate, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test (AC-6). Every test run gets its own
TMPDIR under a directory this run made, and after each run any process whose command line names that directory is ended:
nothing outside this run is matched.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-17/tools/run_mutants.py --out <record.json>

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

TPUB = ("unit", "packages/polaris-explanation/src/publication.test.ts")
T012 = ("integration", "apps/syzygy/src/explain/pex-req-012.test.ts")
T010 = ("e2e", "apps/syzygy/src/explain/pex-req-010.test.ts")
TBROWSER = ("e2e", "apps/syzygy/src/explain/pex-req-013.test.ts")
TCOACH = ("unit", "packages/polaris-explanation/src/coach.test.ts")

PUBLICATION = "packages/polaris-explanation/src/publication.ts"
ADMISSION = "packages/polaris-explanation/src/admission.ts"
COACH = "packages/polaris-explanation/recipe/coach.md"
CONVENTIONS = "packages/polaris-explanation/recipe/conventions.md"

UNMARKED = "if (element.namespace === 'svg' && element.name === 'svg' && parentOf.get(element)?.namespace !== 'svg' && !inFigure.has(element)) {"
BODY_TITLE = "    if (element.namespace === 'html' && element.name === 'title') findings.push({ class: 'unlisted-construct', detail: 'a <title> in <body>, which a browser never shows' });\n"
LATE = "    if (marked.length === 0) {"
ROW_GROUP = "  if (['thead', 'tbody', 'tfoot'].includes(element.name)) {\n    const row = first(['tr']);\n    return row === undefined ? element : phrasingStart(row);\n  }\n"
DL_GROUPS = ".flatMap((child) => (isHtml(child, 'div') ? childElements(child) : [child]))"

MUTANTS = [
    # x0j4.17 item 1: a drawing outside a marked figure
    ("F1-unmarked-drawing-unchecked", "PEX-REQ-012", "a drawing outside a marked figure published with no check", PUBLICATION, UNMARKED, "if (false) {", TPUB),
    ("F1b-unmarked-drawing-unchecked-command", "PEX-REQ-012", "the same, through the command", PUBLICATION, UNMARKED, "if (false) {", T012),
    ("F2-marked-drawings-flagged", "PEX-REQ-012", "a marked figure's drawing also failed as unmarked", PUBLICATION,
     "parentOf.get(element)?.namespace !== 'svg' && !inFigure.has(element)) {", "parentOf.get(element)?.namespace !== 'svg') {", TPUB),
    ("F3-unmarked-evidence-off-route", "PEX-REQ-013", "an unmarked drawing's evidence route left off the route", PUBLICATION,
     "let onRoute = inFigure.has(element) || element.namespace === 'svg';", "let onRoute = inFigure.has(element);", TPUB),
    # x0j4.17 item 2: every drawing of a figure
    ("D1-first-drawing-only", "PEX-REQ-012", "the labels of a figure's first drawing alone", PUBLICATION,
     "const labels = descendants.filter((inner) => inner.namespace === 'svg' && inner.name === 'text')",
     "const labels = drawings.slice(0, 1).flatMap((drawing) => [...elementsOf(drawing.children)]).filter((inner) => inner.name === 'text')", TPUB),
    ("D1b-first-drawing-only-command", "PEX-REQ-012", "the same, through the command", PUBLICATION,
     "const labels = descendants.filter((inner) => inner.namespace === 'svg' && inner.name === 'text')",
     "const labels = drawings.slice(0, 1).flatMap((drawing) => [...elementsOf(drawing.children)]).filter((inner) => inner.name === 'text')", T012),
    # x0j4.18 item 1: a title in the body
    ("H1-body-title-admitted", "PEX-REQ-010", "a title in the body admitted", ADMISSION, BODY_TITLE, "", TPUB),
    ("H1b-body-title-admitted-command", "PEX-REQ-010", "the same, through the command", ADMISSION, BODY_TITLE, "", T010),
    # x0j4.18: the declared encoding
    ("C1-no-charset-admitted", "PEX-REQ-010", "a page with no declared encoding admitted", ADMISSION, "  if (meta === undefined) {", "  if (false) {", TPUB),
    ("C2-limit-off-by-one", "PEX-REQ-010", "a declaration ending at byte 1024 refused", ADMISSION,
     ") > ENCODING_PRESCAN_BYTES) {", ") >= ENCODING_PRESCAN_BYTES) {", TPUB),
    ("C3-counted-in-characters", "PEX-REQ-010", "the 1024 counted in characters, not bytes", ADMISSION,
     "utf8Length(text.slice(0, meta.open.end))", "text.slice(0, meta.open.end).length", TPUB),
    # x0j4.18 item 2: where the anchors go, and the late gate
    ("A1-opening-anchor-in-table", "PEX-REQ-010", "an opening or journey anchor placed as the element's first child", PUBLICATION,
     "insertions.push({ at: phrasingStart(element).open.end, text: anchor(id) });", "insertions.push({ at: element.open.end, text: anchor(id) });", TPUB),
    ("A2-equivalent-anchor-in-list", "PEX-REQ-010", "a text-equivalent anchor placed as a list's child", PUBLICATION,
     "insertions.push({ at: phrasingStart(equivalent).open.end, text: anchor(textId) });", "insertions.push({ at: equivalent.open.end, text: anchor(textId) });", TPUB),
    ("A3-row-group-anchor", "PEX-REQ-010", "an anchor placed as a row group's child", PUBLICATION, ROW_GROUP, "", TPUB),
    ("A3b-row-group-anchor-browser", "PEX-REQ-013", "the same, seen landing outside the table in a browser", PUBLICATION, ROW_GROUP, "", TBROWSER),
    ("A4-dl-groups-unread", "PEX-REQ-013", "a description list's grouped terms not read, so its marks stand before the group", PUBLICATION, DL_GROUPS, ".flatMap((child) => [child])", TPUB),
    ("A4b-dl-groups-unread-browser", "PEX-REQ-013", "the same, seen in a browser", PUBLICATION, DL_GROUPS, ".flatMap((child) => [child])", TBROWSER),
    ("A5-route-unsorted-after-merge", "PEX-REQ-013", "the route left in page order once publication assembles in rounds", PUBLICATION,
     "    route.sort((left, right) => routePart(left) - routePart(right));\n", "", TPUB),
    ("L1-late-gate-off", "PEX-REQ-010", "a page the shell's marks break published and only logged", PUBLICATION, LATE, "    if (true) {", TPUB),
    ("L1b-late-gate-off-command", "PEX-REQ-010", "the same, through the command", PUBLICATION, LATE, "    if (true) {", T010),
    ("L2-late-notice-unmarked", "PEX-REQ-010", "a page refused for its marked form, whose notice says it held what is not admitted", PUBLICATION,
     "refuseIn(site, file.path, refusedLate, true, true);", "refuseIn(site, file.path, refusedLate, true, false);", TPUB),
    # x0j4.18: a page refused for its name
    ("N1-name-refusal-no-failure", "PEX-REQ-010", "a page refused for its name with no trust failure", PUBLICATION,
     "    } else if (READS_AS_PAGE.test(path)) {", "    } else if (false) {", TPUB),
    ("N2-name-case-sensitive", "PEX-REQ-010", "a page named in capitals not read as a page", PUBLICATION, "const READS_AS_PAGE = /\\.html?$/iu;", "const READS_AS_PAGE = /\\.html?$/u;", TPUB),
    # #1220 review N2: aria-current
    ("V1-aria-current-any-value", "PEX-REQ-010", "an aria-current of any value admitted", ADMISSION,
     "    } else if (name === 'aria-current' && attribute.value !== 'page') {", "    } else if (false) {", TPUB),
    # x0j4.17 item 3: the coach judges order, conditions and outcomes
    ("Q1-coach-not-asked", "PEX-REQ-012", "the shipped coach instructions not asking for the order judgment", COACH,
     "   The text-equivalent check reads labels only.", "   The check reads labels.", TCOACH),
    ("Q2-authors-not-told", "PEX-REQ-012", "the shipped conventions not saying a drawing goes in a marked figure", CONVENTIONS,
     "- Every drawing stands in a figure marked `data-pex-figure`.", "- A drawing may stand anywhere.", TCOACH),
    # #1224 review S1 and N5: a marked figure inside another is refused; an SVG nested in a drawing is part of that drawing
    ("X3-nested-svg-a-second-drawing", "PEX-REQ-012", "an SVG nested in a figure's drawing counted as a drawing of its own", PUBLICATION,
     "inner.namespace === 'svg' && inner.name === 'svg' && parentOf.get(inner)?.namespace !== 'svg');",
     "inner.namespace === 'svg' && inner.name === 'svg');", TPUB),
    ("X4-nested-figure-admitted", "PEX-REQ-010", "a marked figure inside another admitted, so the outer borrows the inner's equivalent and labels", ADMISSION,
     "    if (isMarkedFigure(element) && [...elementsOf(element.children)].some(isMarkedFigure)) {", "    if (false) {", TPUB),
    ("X4b-nested-figure-admitted-command", "PEX-REQ-010", "the same, through the command", ADMISSION,
     "    if (isMarkedFigure(element) && [...elementsOf(element.children)].some(isMarkedFigure)) {", "    if (false) {", T010),
    ("X5-unmarked-outer-figure-refused", "PEX-REQ-010", "a marked figure inside an unmarked figure refused too", ADMISSION,
     "const isMarkedFigure = (element: ElementNode): boolean => element.namespace === 'html' && element.name === 'figure' && attributeOf(element, 'data-pex-figure') !== undefined;",
     "const isMarkedFigure = (element: ElementNode): boolean => element.namespace === 'html' && element.name === 'figure';", TPUB),
    ("Q3-authors-not-told-nesting", "PEX-REQ-010", "the shipped conventions not saying a figure holds no marked figure", CONVENTIONS,
     "- A figure holds no other figure marked `data-pex-figure`.", "- A figure may hold anything.", TCOACH),
    ("N3-htm-not-a-page", "PEX-REQ-010", "a page named .htm not read as a page", PUBLICATION, "const READS_AS_PAGE = /\\.html?$/iu;", "const READS_AS_PAGE = /\\.html$/iu;", TPUB),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x0j4-17-mutants-"))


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
        "title": "syzygy-x0j4.17 and syzygy-x0j4.18 rule-6 mutants: every drawing has its text-equivalent check, a title in the body and an undeclared encoding are refused, the shell's marks never make a page admission refuses, and a page refused for its name is a refused page",
        "bead": "syzygy-x0j4.17, syzygy-x0j4.18",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-17/tools/run_mutants.py",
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
