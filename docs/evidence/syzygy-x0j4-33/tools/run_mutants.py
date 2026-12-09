#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.33: a visual explanation score above 0 rests on a handed capture that shows a figure (its
view names a figure's fragment, or its layout capture holds an svg element in view). One mutant per predicate of the intake's
rule (`judgeVisualCapture`), of the layout-capture reader (`holdsDrawing`) and of the coach step's wiring, each observed through
the test file that pins it: the PEX-REQ-041 conformance rows, the coach-packet integration rows, the unit rows of holdsDrawing.
Since the #1236 review (N1, N3, N4): a drawing counts only within an element the layout capture marks as a figure
(`markedFigure`, from `data-pex-figure`), so the layout capture's marking has its own mutants (L1, L2, against its unit
rows), and R1 pins that a reason numbers a capture by its place in the scope.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made; set
MUTANT_TMP_ROOT to a short directory (about 27 bytes or fewer).

A copy of docs/evidence/syzygy-x0j4-36/tools/run_mutants.py with this bead's mutants.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-33/tools/run_mutants.py --out <record.json>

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

ASSESSMENT = "packages/polaris-explanation/src/assessment.ts"
COACH = "packages/polaris-explanation/src/coach.ts"
STEP = "apps/syzygy/src/explain/coach-step.ts"
CONFORMANCE = ("integration", "apps/syzygy/src/explain/pex-req-041.test.ts")
PACKET = ("integration", "apps/syzygy/src/explain/coach-packet.test.ts")
UNIT = ("unit", "packages/polaris-explanation/src/coach.test.ts")
LAYOUT_FILE = "apps/syzygy/src/explain/layout-capture.ts"
LAYOUT = ("unit", "apps/syzygy/src/explain/layout-capture.test.ts")
SHOWN = "  if (given.some(({ view }) => figures.has(view) || drawings.has(view))) return;"

MUTANTS = [
    ("V1-fragment-not-a-view", "PEX-REQ-041", "a capture whose view names a figure's fragment does not show it", ASSESSMENT,
     SHOWN, "  if (given.some(({ view }) => drawings.has(view))) return;", CONFORMANCE),
    ("V2-drawing-not-a-view", "PEX-REQ-041", "a capture holding a drawing in view does not show a figure", ASSESSMENT,
     SHOWN, "  if (given.some(({ view }) => figures.has(view))) return;", CONFORMANCE),
    ("V3-any-handed-capture", "PEX-REQ-041", "any handed capture supports the score, the opening's included (the rule before syzygy-x0j4.33)", ASSESSMENT,
     SHOWN, "  return;", CONFORMANCE),
    ("V4-unhanded-counted", "PEX-REQ-041", "a capture the coach was never handed shows a figure when its view holds a drawing", ASSESSMENT,
     ".filter(({ view }) => handed.has(view));", ".filter(() => true);", CONFORMANCE),
    ("V5-zero-refused", "PEX-REQ-041", "a visual score of 0 needs a capture of a figure too", ASSESSMENT,
     "if (visual === undefined || visual.score === null || visual.score === 0) return;", "if (visual === undefined || visual.score === null) return;", CONFORMANCE),
    ("V6-kind-swapped", "PEX-REQ-041", "the reason calls a fragment's capture a whole page's, and the reverse", ASSESSMENT,
     "view.includes('#') ? 'a fragment", "!view.includes('#') ? 'a fragment", CONFORMANCE),
    ("D1-any-element-a-drawing", "PEX-REQ-041", "any element within a marked figure counts as a drawing", COACH,
     "isRecord(entry) && entry['element'] === 'svg'", "isRecord(entry) && entry['element'] !== undefined", UNIT),
    ("D2-format-unchecked", "PEX-REQ-041", "a text of another format is read as a layout capture", COACH,
     "!isRecord(value) || value['format'] !== LAYOUT_CAPTURE_FORMAT || !Array.isArray(value['elements'])", "!isRecord(value) || !Array.isArray(value['elements'])", UNIT),
    ("R1-position-of-handed", "PEX-REQ-041", "the reason numbers a capture by its place among the handed captures, not the scope's (#1236 N3)", ASSESSMENT,
     "given.map(({ view, at }) => `capture ${at + 1}", "given.map(({ view }, at) => `capture ${at + 1}", CONFORMANCE),
    ("D3-unmarked-figure-counts", "PEX-REQ-041", "an svg within any figure element counts, marked or not (#1236 N1)", COACH,
     "figure['markedFigure'] !== true", "figure['element'] !== 'figure'", UNIT),
    ("D4-figure-run-unbounded", "PEX-REQ-041", "an svg anywhere after a marked figure counts, past the figure's end (#1236 N1)", COACH,
     "if (there === undefined || there.depth <= where.depth) break;", "if (there === undefined) break;", UNIT),
    ("D5-box-unchecked", "PEX-REQ-041", "an svg below a marked figure counts whatever its box (#1236 N1)", COACH,
     "entry['element'] === 'svg' && inside(there.box, where.box)", "entry['element'] === 'svg'", UNIT),
    ("D6-rounding-strict", "PEX-REQ-041", "a box past the figure's by the capture's rounding falls outside it (#1236 N1)", COACH,
     "return x >= fx - 1 && y >= fy - 1 && x + w <= fx + fw + 1 && y + h <= fy + fh + 1;", "return x >= fx && y >= fy && x + w <= fx + fw && y + h <= fy + fh;", UNIT),
    ("L1-marked-figure-unrecorded", "PEX-REQ-041", "the layout capture does not record which element carries data-pex-figure (#1236 N1)", LAYOUT_FILE,
     "      if (attribute === 'data-pex-figure') markedFigure = true;\n", "", LAYOUT),
    ("L2-svg-marked", "PEX-REQ-041", "an svg element carrying data-pex-figure is recorded as a marked figure (#1236 N1)", LAYOUT_FILE,
     "markedFigure && !svg ?", "markedFigure ?", LAYOUT),
    ("C1-drawings-not-passed", "PEX-REQ-041", "the coach step hands intake no drawing, so no capture of a text equivalent ever shows its figure", STEP,
     "    drawings,\n", "    drawings: [],\n", PACKET),
    ("C2-every-capture-a-drawing", "PEX-REQ-041", "the coach step counts every capture it made as holding a drawing", STEP,
     "('file' in outcome && holdsDrawing(captureText.get(outcome.file) ?? '') ? [viewName(outcome.target)] : [])", "('file' in outcome ? [viewName(outcome.target)] : [])", PACKET),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


# Short: the e2e capture tests start Chrome under the run's TMPDIR, below about 83 bytes of the test runner's and the test's own
# directories, and its socket's path may not pass 107 bytes. So the root is MUTANT_TMP_ROOT when given, else the system's
# temporary directory, and each run's TMPDIR under it is a counter.
RUN_ROOT = Path(tempfile.mkdtemp(prefix="m33-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
        "title": "syzygy-x0j4.33 rule-6 mutants: a visual explanation score above 0 rests on a handed capture that shows a figure",
        "bead": "syzygy-x0j4.33",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-33/tools/run_mutants.py",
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
