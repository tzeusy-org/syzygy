#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.13: one mutant per change, the review's S1 and N1 included. A redaction entry names the detectors that matched (D); publication
says a screening-withheld page was withheld, never refused, with its digest and detectors, lists it in the contents, records it
as a trust failure of class redaction, and says so on a link into it (W); the command hands publication the attempt's redaction
entries (C). All are observed through PEX-REQ-002's conformance file, which runs the built command over fixtures.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test (AC-6). Each run gets its own TMPDIR under a directory this run made.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-13/tools/run_mutants.py --out <record.json>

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

T002 = ("integration", "apps/syzygy/src/explain/pex-req-002.test.ts")
SCREEN = "packages/polaris-explanation/src/screening.ts"
PUB = "packages/polaris-explanation/src/publication.ts"
EGRESS = "apps/syzygy/src/explain/egress.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"
STEP = "apps/syzygy/src/explain/publish-step.ts"

MUTANTS = [
    ("D1-screen-names-no-detector", "PEX-REQ-002", "a withheld item recorded with no detector though one matched", SCREEN,
     "sha256: sha256(text), detectors: found };", "sha256: sha256(text), detectors: [] };", T002),
    ("D2-intake-drops-detectors", "PEX-REQ-002", "intake records a withheld body without its detectors", EGRESS,
     "file: entry.path, item: 'body', class: body.class, sha256: body.sha256, detectors: body.detectors });",
     "file: entry.path, item: 'body', class: body.class, sha256: body.sha256, detectors: [] });", T002),
    ("D3-stand-in-screen-drops-detectors", "PEX-REQ-002", "a stand-in's withheld body recorded without its detectors", EGRESS,
     "    if (body.kind === 'withheld') redactions.push({ attempt, file: file.path, item: 'body', class: body.class, sha256: body.sha256, detectors: body.detectors });\n    kept.push",
     "    if (body.kind === 'withheld') redactions.push({ attempt, file: file.path, item: 'body', class: body.class, sha256: body.sha256, detectors: [] });\n    kept.push", T002),
    ("W1-withheld-not-recognised", "PEX-REQ-002", "the marker judged as an authored page and refused unparseable (the M1-F defect)", PUB,
     "    if (screened !== undefined && isMarker(file.bytes)) {", "    if (false) {", T002),
    ("W2-record-not-required", "PEX-REQ-002", "an authored page that reads like the marker taken as withheld", PUB,
     "    if (screened !== undefined && isMarker(file.bytes)) {", "    if (isMarker(file.bytes)) {", T002),
    ("W3-notice-names-no-detector", "PEX-REQ-002", "the withheld notice without the detectors that matched", PUB,
     "    : ` Detector${item.detectors.length === 1 ? '' : 's'} that matched: ${item.detectors.map((id) => `<code>${escapeHtml(id)}</code>`).join(', ')}.`;",
     "    : '';", T002),
    ("W11-lines-not-said-unknown", "PEX-REQ-002", "the notice silent on where the page matched, so a reader cannot tell a line was never recorded", PUB,
     "    ? ' Where in the page it matched is Unknown: for an item withheld whole the declared policy keeps the detector ids and no position, so no line is recorded.'",
     "    ? ''", T002),
    ("W4-unclassifiable-said-matched", "PEX-REQ-002", "an item that could not be screened said to have matched the policy", PUB,
     "  if (item.class === 'unclassifiable-excluded') return 'it could not be screened (it is not UTF-8 text, or the policy could not be applied to it), so it was withheld as unclassifiable';",
     "", T002),
    ("W5-contents-omit-withheld", "PEX-REQ-002", "the contents page without its withheld section", PUB,
     "    '<h2>Withheld by secret screening</h2>',", "    '<h2>Withheld</h2>',", T002),
    ("W6-name-not-a-trust-failure", "PEX-REQ-002", "a withheld file name recorded as no trust failure", PUB,
     "      trustFailures.push({ class: 'redaction', foundBy: 'check:screening', subject: 'a file name',",
     "      void ({ class: 'redaction', foundBy: 'check:screening', subject: 'a file name',", T002),
    ("W7-body-not-a-trust-failure", "PEX-REQ-002", "a withheld page recorded as no trust failure", PUB,
     "      trustFailures.push({ class: 'redaction', foundBy: 'check:screening', subject: notice ?? file.path,",
     "      void ({ class: 'redaction', foundBy: 'check:screening', subject: notice ?? file.path,", T002),
    ("N1-site-path-for-no-notice", "PEX-REQ-002", "a withheld file with no notice named by a site path where nothing is published (#1213 review N1)", PUB,
     "subject: notice ?? file.path,", "subject: notice ?? pagePath(file.path),", T002),
    ("S1-unanswered-body-unreported", "PEX-REQ-002", "a body withholding no published file answers recorded as no trust failure and not listed (#1213 review S1)", PUB,
     "    if (matched.has(path)) continue;", "    continue;", T002),
    ("W8-link-ignores-notices", "PEX-REQ-002", "a link into a notice says only that the id is missing", PUB,
     "      const instead = target === undefined ? undefined : notices.get(target);",
     "      const instead = target === undefined ? undefined : undefined;", T002),
    ("W9-refused-notice-unregistered", "PEX-REQ-002", "a link into a refused page's notice does not say it was refused", PUB,
     "      notices.set(notice, `${notice} stands as a notice in place of the page, which publication refused (${classes.join(', ')})`);",
     "", T002),
    ("W10-withheld-notice-unregistered", "PEX-REQ-002", "a link into a withheld page's notice does not say it was withheld", PUB,
     "        notices.set(notice, `${notice} stands as a notice in place of the page, which secret screening withheld`);",
     "", T002),
    ("C1-command-hands-nothing", "PEX-REQ-002", "publication given none of the attempt's redaction entries", COMMAND,
     "    withheld,\n  });", "    withheld: [],\n  });", T002),
    ("C2-step-drops-withheld", "PEX-REQ-002", "the publish step does not pass the entries on", STEP,
     "...(input.withheld === undefined ? {} : { withheld: input.withheld })", "...{}", T002),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x0j4-13-mutants-"))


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
        "title": "syzygy-x0j4.13 rule-6 mutants: a page withheld by screening is published and recorded as withheld, never refused as malformed",
        "bead": "syzygy-x0j4.13",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-13/tools/run_mutants.py",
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
