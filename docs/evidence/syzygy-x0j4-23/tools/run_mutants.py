#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.23 and syzygy-x0j4.24 (polaris-explanation 0.2.0: the coach's packet, tasks 2.6 and 2.7;
PEX-REQ-013's keyboard route; PEX-REQ-021's links): one mutant per predicate of the fixes. The coach's packet holds the shell
pages every page links. Each evidence entry's "cited by" link targets where its citing statement begins: the figure's anchor,
or a shell anchor at the statement's start. The contents' route lists openings, journeys, figures, then evidence routes, and the
evidence page links back to the contents. The disclosure route marks the disclosure page as current. The recipe admits and
asks for an authored aria-current. The cited-by fragment is also run against the browser row, which needs SYZYGY_POC_BROWSER;
with no browser that row reports no test and counts as survived.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file that owns
the predicate, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test (AC-6). Every test run gets its own
TMPDIR under a directory this run made, and after each run any process whose command line names that directory is ended:
nothing outside this run is matched.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-23/tools/run_mutants.py --out <record.json>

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

TPACKET = ("integration", "apps/syzygy/src/explain/coach-packet.test.ts")
TPUB = ("unit", "packages/polaris-explanation/src/publication.test.ts")
TBROWSER = ("e2e", "apps/syzygy/src/explain/pex-req-013.test.ts")

COMMAND = "apps/syzygy/src/explain/command.ts"
PUBLICATION = "packages/polaris-explanation/src/publication.ts"
DISCLOSURE = "packages/polaris-explanation/src/disclosure.ts"
CONSTRUCTS = "packages/polaris-explanation/recipe/constructs.json"
AUTHOR = "packages/polaris-explanation/recipe/author.md"

MUTANTS = [
    # x0j4.23: the packet is built from the finished site
    ("P1-shell-pages-after-packet", "task 2.6", "a coach packet built before the shell pages are written (links to them dangle in it)", COMMAND,
     "    await writeShellPages(path.join(out, 'site'), current());\n", "", TPACKET),
    # x0j4.24: the way back from an evidence entry
    ("E1-cited-by-no-fragment", "PEX-REQ-021", "a 'cited by' link to the top of the citing page", PUBLICATION,
     'cited by <a href="${escapeHtml(ref.page)}#${citedAt}">', 'cited by <a href="${escapeHtml(ref.page)}">', TPUB),
    ("E1b-cited-by-no-fragment-browser", "PEX-REQ-013", "the same, seen by keyboard in a browser", PUBLICATION,
     'cited by <a href="${escapeHtml(ref.page)}#${citedAt}">', 'cited by <a href="${escapeHtml(ref.page)}">', TBROWSER),
    ("E2-figure-cited-at-wrong-anchor", "PEX-REQ-021", "a figure's reference linked back to its text equivalent, not the figure", PUBLICATION,
     "evidenceMark(inner, element, figureId)", "evidenceMark(inner, element, `pex-text-${n}`)", TPUB),
    ("E3-anchor-at-statement-end", "PEX-REQ-021", "the statement's anchor placed at its end, not where it begins", PUBLICATION,
     "place.open.start : phrasingStart(element).open.end, text: anchor(citedAt) });", "place.open.start : inlinePlace(place, parentOf), text: anchor(citedAt) });", TPUB),
    ("E4-anchor-not-inserted", "PEX-REQ-021", "a 'cited by' fragment that names no element of the page", PUBLICATION,
     "    insertions.push({ at: place.namespace === 'svg' ? place.open.start : phrasingStart(element).open.end, text: anchor(citedAt) });\n", "", TPUB),
    ("R1-route-in-page-order", "PEX-REQ-013", "evidence routes listed between the opening and the journey on the contents' route", PUBLICATION,
     "  route.sort((left, right) => routePart(left) - routePart(right));\n", "", TPUB),
    ("R2-evidence-before-figures", "PEX-REQ-013", "the evidence routes ranked before the figures", PUBLICATION,
     "  if (stop.kind === 'evidence') return 3;\n", "  if (stop.kind === 'evidence') return 1.5;\n", TPUB),
    ("B1-no-way-back-to-contents", "PEX-REQ-021", "an evidence page with no link back to the contents", PUBLICATION,
     "    `<p><a href=\"${ENTRY_PAGE}\">Contents of this explanation</a></p>`,\n    '</main>',\n  ].join('\\n'), disclosure, authorship);\n}\n\n/** Every local stylesheet",
     "    '</main>',\n  ].join('\\n'), disclosure, authorship);\n}\n\n/** Every local stylesheet", TPUB),
    # x0j4.24: the current page is marked
    ("N1-disclosure-not-current", "PEX-REQ-013", "the disclosure page's own route link not marked as the current page", DISCLOSURE,
     "disclosureRoute(disclosure, '', true)", "disclosureRoute(disclosure, '', false)", TPUB),
    ("N2-aria-current-not-admitted", "PEX-REQ-010", "an authored navigation marking its page refused as unlisted", CONSTRUCTS,
     '"a": ["href", "aria-current"],', '"a": ["href"],', TPUB),
    ("N3-author-not-asked", "task 1.16", "the shipped author instructions not asking for the current page's mark", AUTHOR,
     'mark the entry for that page itself with `aria-current="page"`', 'mark nothing', TPUB),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x0j4-23-mutants-"))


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
        "title": "syzygy-x0j4.23 and syzygy-x0j4.24 rule-6 mutants: the coach's packet holds the shell pages, evidence entries link back to the citing statement, and the current page is marked",
        "bead": "syzygy-x0j4.23, syzygy-x0j4.24",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-23/tools/run_mutants.py",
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
