#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.38's code and recipe changes:

- the route stop of a drawing outside a marked figure is an anchor before the drawing (`#pex-drawing-<n>`), not the failed
  check's mark after it (`#pex-check-<k>`), so a view of the stop has the drawing in it;
- coach.md's account of a layout capture names every member a capture or its entries carry (`markedFigure`, `leftOut`);
- the recipe pins design profile version 5 by version and digest.

Each mutant replaces fragments (each `old` must occur exactly once in its file) and runs the test file that pins the
predicate, records the outcome and restores every file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR
under a directory this run made; set MUTANT_TMP_ROOT to a short directory (about 27 bytes or fewer).

Adapted from docs/evidence/syzygy-x0j4-34/tools/run_capture_target_mutants.py; a mutant here holds a list of edits, and
an edit's `new` may name `{sha256-of-mutated:<file>}`, the digest of another file as this mutant leaves it, so a pin's
digest can follow a mutated file and only the predicate under test can catch it.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-38/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]

PUBLICATION = "packages/polaris-explanation/src/publication.ts"
COACH_MD = "packages/polaris-explanation/recipe/coach.md"
PROFILE = "docs/polaris-explanation/DESIGN-PROFILE.md"
PIN = "packages/polaris-explanation/recipe/profile.json"
PUB_TEST = ("unit", "packages/polaris-explanation/src/publication.test.ts")
CAPTURE_TEST = ("unit", "apps/syzygy/src/explain/layout-capture.test.ts")
PACKET_TEST = ("integration", "apps/syzygy/src/explain/coach-packet.test.ts")
PROFILE_HEAD = "# Polaris explanation — design profile, version 5"

MUTANTS = [
    ("D1-stop-at-mark", "a stray drawing's route stop is its failed check's mark after the drawing (the target before this change)",
     [(PUBLICATION, "href: `${site}#${drawingId}`, label: `Drawing", "href: failed.subject, label: `Drawing")], PUB_TEST),
    ("D2-anchor-after", "the stop's anchor is placed after the drawing, where the marks are",
     [(PUBLICATION, "insertions.push({ at: element.open.start, text: anchor(drawingId) });",
       "insertions.push({ at: element.close!.end, text: anchor(drawingId) });")], PUB_TEST),
    ("D3-anchor-missing", "the route names the anchor and no anchor is placed",
     [(PUBLICATION, "insertions.push({ at: element.open.start, text: anchor(drawingId) });", "void anchor;")], PUB_TEST),
    ("D4-one-number", "every stray drawing's stop is the first one's anchor",
     [(PUBLICATION, "const drawingId = `pex-drawing-${counters.drawing}`;", "const drawingId = 'pex-drawing-1';")], PUB_TEST),
    ("C1-markedFigure-unnamed", "coach.md's capture account does not name markedFigure",
     [(COACH_MD, "- `markedFigure`, `true`, on an HTML element", "- a figure flag, `true`, on an HTML element")], CAPTURE_TEST),
    ("C2-leftOut-unnamed", "coach.md's capture account does not name leftOut",
     [(COACH_MD, "a capture keeps, `leftOut`, which says", "a capture keeps, a count, which says")], CAPTURE_TEST),
    ("P1-profile-version-4", "the profile file says version 4 and the pin carries its digest: only the version check catches it",
     [(PROFILE, PROFILE_HEAD, "# Polaris explanation — design profile, version 4"),
      (PIN, None, "{sha256-of-mutated:" + PROFILE + "}")], PACKET_TEST),
    ("P2-pin-version-4", "the pin names version 4 of the version 5 file",
     [(PIN, '"version": 5,', '"version": 4,')], PACKET_TEST),
    ("P3-pin-digest-stale", "the pin carries a digest the profile does not have",
     [(PROFILE, "## What changed from version 4\n", "## What changed from version four\n")], PACKET_TEST),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="m38-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
        return {"exitCode": proc.returncode, "total": len(tests),
                "failed": sorted(name for name, status in tests if status == "failed"), "states": sorted(tests)}


def apply(edits: list[tuple[str, str | None, str]]) -> list[dict]:
    """Writes every edit; a `None` old replaces a pin's sha256 value. Returns the edits as recorded."""
    written = []
    for file, old, new in edits:
        target = ROOT / file
        text = target.read_text(encoding="utf-8")
        if new.startswith("{sha256-of-mutated:"):
            other = new[len("{sha256-of-mutated:"):-1]
            pin = json.loads(text)
            old, new = f'"sha256": "{pin["sha256"]}"', f'"sha256": "{sha256((ROOT / other).read_bytes())}"'
        if text.count(old) != 1:
            raise SystemExit(f"the old fragment occurs {text.count(old)} times in {file}: {old[:80]!r}")
        target.write_text(text.replace(old, new), encoding="utf-8")
        written.append({"file": file, "old": old, "new": new})
    return written


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    if git("status", "--porcelain", "--untracked-files=no") != "":
        print("the tracked tree is not clean; commit first", file=sys.stderr)
        return 2
    commit = git("rev-parse", "HEAD")
    subjects = sorted({file for mutant in MUTANTS for file, _old, _new in mutant[2]})
    digests = {path: sha256((ROOT / path).read_bytes()) for path in subjects}

    selections: dict[str, list[str]] = {}
    for *_rest, (project, test) in MUTANTS:
        selections.setdefault(project, [])
        if test not in selections[project]:
            selections[project].append(test)
    unmutated = []
    for attempt in (1, 2):
        for project, files in sorted(selections.items()):
            result = run_tests(project, files)
            unmutated.append({"attempt": attempt, "project": project, "files": files, **result})
    by_project: dict[str, list] = {}
    for entry in unmutated:
        by_project.setdefault(entry["project"], []).append(entry["states"])
    identical = all(runs[0] == runs[1] for runs in by_project.values())
    green = all(entry["exitCode"] == 0 and entry["failed"] == [] and entry["total"] > 0 for entry in unmutated)

    records = []
    for mutant_id, falsifier, edits, (project, test) in MUTANTS:
        originals = {file: (ROOT / file).read_bytes() for file, _old, _new in edits}
        try:
            written = apply(edits)
            result = run_tests(project, [test])
        finally:
            for file, data in originals.items():
                (ROOT / file).write_bytes(data)
        restored = all(sha256((ROOT / file).read_bytes()) == digests[file] for file in originals)
        killed = result["total"] > 0 and len(result["failed"]) > 0
        records.append({"id": mutant_id, "requirement": "syzygy-x0j4.38", "falsifier": falsifier,
                        "edits": [{**edit, "subjectSha256": digests[edit["file"]]} for edit in written],
                        "command": f"npx vitest run --project {project} {test}", "exitCode": result["exitCode"],
                        "total": result["total"], "failedTests": result["failed"],
                        "outcome": "killed" if killed else "survived", "restored": restored})
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "format": "syzygy-x0j4.38/mutants/1",
        "title": "syzygy-x0j4.38 rule-6 mutants: the stray drawing's route stop, the coach's capture account, the profile version 5 pin",
        "bead": "syzygy-x0j4.38", "commit": commit, "subject": subjects, "subjectSha256": digests,
        "tool": "docs/evidence/syzygy-x0j4-38/tools/run_mutants.py",
        "unmutatedRunsGreen": green, "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "of": len(records),
    }
    Path(args.out).write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    try:
        status = main()
    finally:
        shutil.rmtree(RUN_ROOT, ignore_errors=True)
    sys.exit(status)
