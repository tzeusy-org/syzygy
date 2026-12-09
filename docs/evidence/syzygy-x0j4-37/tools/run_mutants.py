#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.37: admission refuses an aria-label, aria-labelledby or aria-describedby on or inside a claim,
and admits a marked figure's drawing's name. One mutant per way the rule could be lost, each observed through the test file that
pins it.

Each mutant replaces one or more fragments (`old`, each of which must occur exactly once) with `new` in one file, runs the test
file, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The
unmutated selection runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this
run made. Adapted from docs/evidence/syzygy-x0j4-21/tools/run_mutants.py.

The e2e rows need a browser for their browser rows: set SYZYGY_POC_BROWSER (and XDG_RUNTIME_DIR) as the e2e tier needs.

Usage, from the repository root of a clean checkout at the commit to record:
  TMPDIR=/tmp/m python3 docs/evidence/syzygy-x0j4-37/tools/run_mutants.py --out <record.json>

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

T010 = ("e2e", "apps/syzygy/src/explain/pex-req-010.test.ts")
CORE = ("unit", "packages/polaris-explanation/src/publication.test.ts")
ADMISSION = "packages/polaris-explanation/src/admission.ts"

GUARD = "  if (carriesClaim || context.markedBy !== undefined) {\n"
DRAWING = "    const drawing = !carriesClaim && context.markedBy === 'figure' && element.namespace === 'svg' && element.name === 'svg';\n"
INNER = "    ...(carriesClaim ? { markedBy: isMarkedFigure(element) ? 'figure' : 'block' } : context.markedBy === undefined ? {} : { markedBy: context.markedBy }),\n"
NAMES = "const ANNOUNCED_NAMES: readonly string[] = ['aria-label', 'aria-labelledby', 'aria-describedby'];"
DRAWING_NAMES = "const DRAWING_NAMES: ReadonlySet<string> = new Set(['aria-label', 'aria-labelledby']);"

# (id, requirement, falsifier, file, [(old, new), ...], test)
MUTANTS = [
    ("A1-no-rule-e2e", "PEX-REQ-010, PEX-REQ-020", "no announced name is judged: every one on or inside a claim is admitted", ADMISSION,
     [(GUARD, "  if (false) {\n")], T010),
    ("A1-no-rule-core", "PEX-REQ-010, PEX-REQ-020", "no announced name is judged: every one on or inside a claim is admitted", ADMISSION,
     [(GUARD, "  if (false) {\n")], CORE),
    ("A2-on-claim-admitted", "PEX-REQ-010", "an announced name on the element carrying the claim's mark is admitted; only one inside it is judged", ADMISSION,
     [(GUARD, "  if (context.markedBy !== undefined) {\n")], T010),
    ("A3-inside-claim-admitted", "PEX-REQ-010", "an announced name inside a claim is admitted; only one on the claim's own element is judged", ADMISSION,
     [(GUARD, "  if (carriesClaim) {\n")], T010),
    ("A4-labelledby-admitted", "PEX-REQ-010", "aria-labelledby is not judged", ADMISSION,
     [(NAMES, "const ANNOUNCED_NAMES: readonly string[] = ['aria-label', 'aria-describedby'];")], T010),
    ("A5-describedby-admitted", "PEX-REQ-010", "aria-describedby is not judged", ADMISSION,
     [(NAMES, "const ANNOUNCED_NAMES: readonly string[] = ['aria-label', 'aria-labelledby'];")], T010),
    ("A6-any-svg-named", "PEX-REQ-010", "any SVG drawing inside a claim keeps its name, not only a marked figure's", ADMISSION,
     [(DRAWING, "    const drawing = element.namespace === 'svg' && element.name === 'svg';\n")], T010),
    ("A7-cited-drawing-named", "PEX-REQ-010", "a drawing that itself carries a claim's mark keeps its name inside a figure", ADMISSION,
     [(DRAWING, "    const drawing = context.markedBy === 'figure' && element.namespace === 'svg' && element.name === 'svg';\n")], CORE),
    ("A8-figure-drawing-refused-e2e", "PEX-REQ-010", "a marked figure's drawing loses its name: its aria-label is refused", ADMISSION,
     [(DRAWING, "    const drawing = false;\n")], T010),
    ("A8-figure-drawing-refused-core", "PEX-REQ-010", "a marked figure's drawing loses its name: its aria-label is refused", ADMISSION,
     [(DRAWING, "    const drawing = false;\n")], CORE),
    ("A9-outer-figure-wins", "PEX-REQ-010", "a figure around a cited paragraph decides, so a drawing named inside that paragraph is admitted", ADMISSION,
     [(INNER, "    ...(carriesClaim && context.markedBy === undefined ? { markedBy: isMarkedFigure(element) ? 'figure' : 'block' } : context.markedBy === undefined ? {} : { markedBy: context.markedBy }),\n")], CORE),
    ("A10-every-claim-a-figure", "PEX-REQ-010", "every claim-bearing block counts as a figure, so a drawing named in a cited paragraph is admitted", ADMISSION,
     [(INNER, "    ...(carriesClaim ? { markedBy: 'figure' } : context.markedBy === undefined ? {} : { markedBy: context.markedBy }),\n")], T010),
    ("A11-figure-labelledby-refused", "PEX-REQ-010", "a marked figure's drawing named by aria-labelledby (its own title) is refused", ADMISSION,
     [(DRAWING_NAMES, "const DRAWING_NAMES: ReadonlySet<string> = new Set(['aria-label']);")], CORE),
    ("A12-statement-marks-only", "PEX-REQ-010", "only a kind or a reference opens a claim's block, so an announced name in an unkinded figure's text equivalent is admitted", ADMISSION,
     [(INNER, "    ...(has('data-pex-kind') || has('data-pex-ref') ? { markedBy: isMarkedFigure(element) ? 'figure' : 'block' } : context.markedBy === undefined ? {} : { markedBy: context.markedBy }),\n")], CORE),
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
    parser.add_argument("--only", help="comma-separated mutant ids: run only these (for a subject that moved)")
    args = parser.parse_args()
    chosen = MUTANTS if args.only is None else [mutant for mutant in MUTANTS if mutant[0] in args.only.split(",")]
    if args.only is not None and len(chosen) != len(args.only.split(",")):
        print("--only names a mutant this runner does not have", file=sys.stderr)
        return 2
    if git("status", "--porcelain", "--untracked-files=no") != "":
        print("the tracked tree is not clean; commit first", file=sys.stderr)
        return 2
    commit = git("rev-parse", "HEAD")
    subjects = sorted({mutant[3] for mutant in chosen})
    subject_digests = {path: sha256((ROOT / path).read_bytes()) for path in subjects}

    selections: dict[str, list[str]] = {}
    for _id, _req, _fal, _file, _fragments, (project, test) in chosen:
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
    for mutant_id, requirement, falsifier, file, fragments, (project, test) in chosen:
        target = ROOT / file
        original = target.read_bytes()
        mutated = original.decode("utf-8")
        for old, new in fragments:
            if old is None:
                mutated += new
                continue
            if mutated.count(old) != 1:
                print(f"{mutant_id}: the old fragment occurs {mutated.count(old)} times in {file}", file=sys.stderr)
                return 2
            mutated = mutated.replace(old, new)
        target.write_bytes(mutated.encode("utf-8"))
        try:
            result = run_tests(project, [test])
        finally:
            target.write_bytes(original)
        restored = sha256(target.read_bytes()) == subject_digests[file]
        killed = result["total"] > 0 and len(result["failed"]) > 0
        records.append({
            "id": mutant_id, "requirement": requirement, "falsifier": falsifier, "file": file,
            "subjectSha256": subject_digests[file], "fragments": [{"old": "<end of file>" if old is None else old, "new": new} for old, new in fragments],
            "command": f"npx vitest run --project {project} {test}",
            "exitCode": result["exitCode"], "total": result["total"], "failedTests": result["failed"],
            "outcome": "killed" if killed else "survived", "restored": restored,
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.37 rule-6 mutants: an announced name on or inside a claim is refused, and a marked figure's drawing keeps its name",
        "bead": ["syzygy-x0j4.37"],
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-37/tools/run_mutants.py",
        "toolSha256": sha256(Path(__file__).read_bytes()),
        "unmutatedRunsGreen": green,
        "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "of": len(records),
        "only": None if args.only is None else args.only.split(","),
    }
    Path(args.out).write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    sys.exit(main())
