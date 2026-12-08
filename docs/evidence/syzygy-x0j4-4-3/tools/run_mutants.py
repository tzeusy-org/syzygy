#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.4.3 (polaris-explanation 0.2.0, M1-C): one mutant per
falsifier of PEX-REQ-010, 011, 012 and 013, one per Unknown or absence path the package
adds (AC-5), and one for the placement guard over the new core modules (AC-9).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one
file, runs the conformance file that owns the predicate, records the outcome and restores
the file byte for byte. A mutant whose run reports zero tests, or whose owning rows skip,
counts as survived. The unmutated selection runs twice first, and both runs must agree test
by test (AC-6).

PEX-REQ-010 and 013 run in the e2e tier and drive a headless Chrome: the tool refuses to
start unless SYZYGY_POC_BROWSER names one, and records its build.

Usage, from the repository root of a clean checkout at the commit to record:
  SYZYGY_POC_BROWSER=<chrome> python3 docs/evidence/syzygy-x0j4-4-3/tools/run_mutants.py --out <record.json>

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

T010 = ("e2e", "apps/syzygy/src/explain/pex-req-010.test.ts")
T011 = ("integration", "apps/syzygy/src/explain/pex-req-011.test.ts")
T012 = ("integration", "apps/syzygy/src/explain/pex-req-012.test.ts")
T013 = ("e2e", "apps/syzygy/src/explain/pex-req-013.test.ts")
TUNIT = ("unit", "packages/polaris-explanation/src/publication.test.ts")
TGUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")

PUB = "packages/polaris-explanation/src/publication.ts"
ADM = "packages/polaris-explanation/src/admission.ts"
STOP = "packages/polaris-explanation/src/stop.ts"
CSS = "packages/polaris-explanation/src/css.ts"
MARKUP = "packages/polaris-explanation/src/markup.ts"

PAGE_RETURN = "  return { text: applyInsertions(text, insertions), route, checks, references };"


def page_return(transform: str) -> str:
    return f"  return {{ text: applyInsertions(text, insertions){transform}, route, checks, references }};"


MUTANTS = [
    # PEX-REQ-010
    ("010-F1-script-runs", "PEX-REQ-010", "a script run: a page with an event handler published", PUB,
     "    if (findings.length > 0 || judgment.document === undefined) {",
     "    if (findings.some((finding) => finding.class !== 'event-handler') || judgment.document === undefined) {", T010),
    ("010-F2-outside-request", "PEX-REQ-010", "an outside request: a stylesheet that loads from elsewhere admitted", ADM,
     "    findings.push({ class: cls, detail: `the stylesheet loads ${JSON.stringify(address)}` });",
     "    void cls;", T010),
    ("010-F2b-load-hidden-by-a-string-comment", "PEX-REQ-010", "an outside request: a load hidden behind a comment opened inside a string", CSS,
     "    } else if (c === '\"' || c === \"'\") {",
     "    } else if (c === '\\u0000') {", T010),
    ("010-F2c-svg-presentation-value-unread", "PEX-REQ-010", "an outside request: an SVG paint or marker address spelled with references or a CSS escape", ADM,
     "    if (element.namespace === 'svg' && !SVG_TEXT_ATTRIBUTES.has(name)) {",
     "    if (element.namespace === 'svg' && SVG_TEXT_ATTRIBUTES.has('never')) {", T010),
    ("010-F3b-published-css-off-list", "PEX-REQ-010", "a published construct that is not on the list: a property the shell's stylesheet writes, seen by the browser's parse", PUB,
     "  'a { color: #0b4f9c; }',",
     "  'a { color: #0b4f9c; position: relative; }',", T010),
    ("010-F3-published-construct-off-list", "PEX-REQ-010", "a published construct that is not on the list (written by the shell)", PUB,
     "    '<h1>Contents of this explanation</h1>',",
     "    '<h1><u>Contents</u> of this explanation</h1>',", T010),
    ("010-F4-harmless-unlisted-published", "PEX-REQ-010", "the harmless unlisted element published", ADM,
     "  else if (listed === undefined) findings.push(",
     "  else if (listed === undefined && element.name !== 'u') findings.push(", T010),
    ("010-F5-stripped-without-notice", "PEX-REQ-010", "a refused page published with the construct stripped and no notice", PUB,
     "      files[notice] = refusalNotice(path, classes);",
     "      files[notice] = '<!DOCTYPE html>\\n<html lang=\"en\">\\n<head>\\n<meta charset=\"utf-8\">\\n<title>Stripped</title>\\n</head>\\n<body>\\n<p>Stripped.</p>\\n</body>\\n</html>\\n';", T010),
    ("010-AC5-unpublished-reason-dropped", "PEX-REQ-010", "AC-5: a stand-in with no author result stops without saying why nothing was published", STOP,
     "  if (published?.unpublished !== undefined) return { reason: 'recipe defect', detail: `no candidate was published: ${published.unpublished}` };\n",
     "", T010),
    # PEX-REQ-011
    ("011-F1-text-changed", "PEX-REQ-011", "a change to authored text", PUB,
     PAGE_RETURN, page_return(".toUpperCase()"), T011),
    ("011-F2-order-changed", "PEX-REQ-011", "a change to order: two blocks swapped", PUB,
     PAGE_RETURN, page_return(".replace(/(<li>(?:(?!<\\/li>).)*<\\/li>)(\\n?)(<li[^>]*>(?:(?!<\\/li>).)*<\\/li>)/su, '$3$2$1')"), T011),
    ("011-F3-pairing-changed", "PEX-REQ-011", "a change to pairing: a reference detached from its block", PUB,
     PAGE_RETURN, page_return(".replace(/ data-pex-ref=\"[^\"]*\"/u, '')"), T011),
    ("011-F4-block-missing", "PEX-REQ-011", "an authored block missing", PUB,
     PAGE_RETURN, page_return(".replace(/<li>(?:(?!<\\/li>).)*<\\/li>/su, '')"), T011),
    ("011-F5-figure-element-missing", "PEX-REQ-011", "a figure element missing", PUB,
     PAGE_RETURN, page_return(".replace(/<line [^>]*><\\/line>/u, '')"), T011),
    ("011-F6-shell-not-identifiable", "PEX-REQ-011", "shell content that is not identifiable as the shell's", PUB,
     "text: `<p ${SHELL_ATTRIBUTE}=\"navigation\"><a href=",
     "text: `<p><a href=", T011),
    # PEX-REQ-012
    ("012-F1-label-absent-unchecked", "PEX-REQ-012", "a figure label absent from the equivalent, and no failed check", PUB,
     "        const missing = labels.filter((label) => !namesLabel(said, label));",
     "        const missing = labels.filter(() => false);", T012),
    ("012-F1b-short-label-inside-a-word", "PEX-REQ-012", "a figure label absent from the equivalent: a short label found only inside a longer word", PUB,
     "        const missing = labels.filter((label) => !namesLabel(said, label));",
     "        const missing = labels.filter((label) => !said.includes(label));", T012),
    ("012-F2-steps-out-of-order", "PEX-REQ-012", "steps out of order", PUB,
     PAGE_RETURN, page_return(".replace(/(<li>(?:(?!<\\/li>).)*<\\/li>)(\\n?)(<li[^>]*>(?:(?!<\\/li>).)*<\\/li>)/su, '$3$2$1')"), T012),
    ("012-F3-condition-or-outcome-missing", "PEX-REQ-012", "a missing condition or outcome", PUB,
     PAGE_RETURN, page_return(".replace(/(<\\/ol>\\n?)<p>(?:(?!<\\/p>).)*<\\/p>/su, '$1')"), T012),
    ("012-F4-no-mark-at-figure", "PEX-REQ-012", "a figure without an equivalent and without a failed-check mark", PUB,
     "      atEnd.push(`<p ${SHELL_ATTRIBUTE}=\"failed-check\" data-pex-check=\"text-equivalent\">Check failed: this figure has no text equivalent.</p>`);",
     "      void atEnd;", T012),
    ("012-F5-no-record-entry", "PEX-REQ-012", "a figure without an equivalent and no run-record entry", PUB,
     "      checks.push({ check: 'text-equivalent', subject, result: 'failed', detail: 'the figure has no text equivalent' });",
     "      void checks;", T012),
    ("012-AC5-not-run-as-passed", "PEX-REQ-012", "AC-5: an unlabelled drawing's check recorded as passed, not as not run", PUB,
     "        checks.push({ check: 'text-equivalent', subject, result: 'not-run', detail: `label check not run: ${why}` });",
     "        checks.push({ check: 'text-equivalent', subject, result: 'passed', detail: `label check not run: ${why}` });", T012),
    # PEX-REQ-013
    ("013-F1-failed-load-offline", "PEX-REQ-013", "a failed load offline", PUB,
     "text: `<link rel=\"stylesheet\" href=\"../${SHELL_STYLESHEET}\" ${SHELL_ATTRIBUTE}=\"style\">` },",
     "text: `<link rel=\"stylesheet\" href=\"../gone-${SHELL_STYLESHEET}\" ${SHELL_ATTRIBUTE}=\"style\">` },", T013),
    ("013-F2-stop-unreachable", "PEX-REQ-013", "a stop that cannot be reached: the text equivalent's target gone", PUB,
     "      insertions.push({ at: equivalent.open.end, text: anchor(textId) });",
     "      void textId;", T013),
    ("013-F3-stop-not-listed", "PEX-REQ-013", "a stop that cannot be reached by keyboard: missing from the navigation", PUB,
     "${route.map((stop) =>", "${route.slice(1).map((stop) =>", T013),
    ("013-F4-focus-invisible", "PEX-REQ-013", "a focused element whose computed style equals its unfocused style", PUB,
     "  'a:focus-visible { outline: 3px solid #b3261e; outline-offset: 2px; }',",
     "  'a:focus-visible { outline: none; }',", T013),
    ("013-F5-offline-failure-unrecorded", "PEX-REQ-013", "a failed load on a published candidate with no trust failure recorded", PUB,
     "    if (result.result === 'failed') trustFailures.push({ class: 'offline-or-keyboard', foundBy: 'check:offline', subject: path, detail: result.detail });",
     "    void result;", T013),
    ("013-F6-keyboard-failure-unrecorded", "PEX-REQ-013", "a failed stop with no trust failure recorded (reachable only by a shell defect: the core unit test owns it)", PUB,
     "    if (!found) trustFailures.push({ class: 'offline-or-keyboard', foundBy: 'check:keyboard', subject: stop.href, detail: result.detail });",
     "    void found;", TUNIT),
    # The admission rules the static offline and keyboard checks stand on (PEX-REQ-013), and the reader's agreement with a
    # browser's tree that the shell's placement stands on (PEX-REQ-011): owned by the core's unit test.
    ("013-V1-transparent-colour", "PEX-REQ-013", "admission: a transparent colour admitted", ADM,
     "  if (declaration.identifiers.includes('transparent')) refused.push('a transparent colour');\n", "", TUNIT),
    ("013-V2-translucent-colour", "PEX-REQ-013", "admission: a colour function that is not opaque admitted", ADM,
     "      if (components.length > 3 && !OPAQUE.test(components[3]!))", "      if (components.length > 99)", TUNIT),
    ("013-V3-alpha-hex", "PEX-REQ-013", "admission: a hex colour with an alpha channel admitted", ADM,
     "hex.length === 5 || hex.length === 9", "hex.length === 99", TUNIT),
    ("013-V4-zero-size", "PEX-REQ-013", "admission: a zero font size, width or height admitted", ADM,
     "  if (SIZES.has(declaration.property) && declaration.numbers.some((number) => Number.parseFloat(number) === 0)) refused.push('a zero size');\n", "", TUNIT),
    ("013-V5-negative-value", "PEX-REQ-013", "admission: a negative value admitted", ADM,
     "  if (declaration.numbers.some((number) => number.startsWith('-'))) refused.push('a negative value');\n", "", TUNIT),
    ("013-V6-reversed-direction", "PEX-REQ-013", "admission: a reversed direction admitted", ADM,
     "  if (declaration.identifiers.some((identifier) => identifier.endsWith('-reverse'))) refused.push('a reversed direction');\n", "", TUNIT),
    ("013-V7-calc-anywhere", "PEX-REQ-013", "admission: calc() admitted outside a width or height", ADM,
     "    if (call.name === 'calc' && !CALC_ALLOWED.has(declaration.property))", "    if (call.name === 'calc' && CALC_ALLOWED.has('never'))", TUNIT),
    ("011-R1-implied-end-tags", "PEX-REQ-011", "reader: a nesting a browser ends early (a block inside a paragraph) admitted, so a shell mark lands in another block", ADM,
     "  judgeImpliedEnds(parts[1]!, [], fault);\n", "", TUNIT),
    ("011-R2-tag-name-runs-on", "PEX-REQ-011", "reader: a tag name that runs on past the name read (<em_x=\"1\">) admitted", MARKUP,
     "  if (after !== undefined && !WHITESPACE.test(after) && after !== '/' && after !== '>') {",
     "  if (after === '\\u0000') {", TUNIT),
    # AC-9
    ("guard-K1-new-core-module-imports-fs", "AC-9", "a new core module imports a file-system module", ADM,
     "import { decodeUtf8 } from '@syzygy/support';",
     "import { decodeUtf8 } from '@syzygy/support';\nimport 'node:fs';", TGUARD),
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
            "skipped": sorted(name for name, status in tests if status in ("skipped", "pending", "todo")),
            "states": sorted(tests),
        }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    browser = os.environ.get("SYZYGY_POC_BROWSER", "")
    if browser == "":
        print("SYZYGY_POC_BROWSER must name a Chrome: PEX-REQ-010 and 013 drive one", file=sys.stderr)
        return 2
    browser_build = subprocess.run([browser, "--version"], capture_output=True, text=True).stdout.strip()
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
                              "total": result["total"], "failed": result["failed"], "skipped": result["skipped"], "states": result["states"]})
    by_project = {}
    for entry in unmutated:
        by_project.setdefault(entry["project"], []).append(entry["states"])
    identical = all(runs[0] == runs[1] for runs in by_project.values())
    green = all(entry["exitCode"] == 0 and entry["failed"] == [] and entry["total"] > 0 and entry["skipped"] == [] for entry in unmutated)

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
        killed = result["total"] > 0 and len(result["failed"]) > 0 and not result["skipped"]
        records.append({
            "id": mutant_id, "requirement": requirement, "falsifier": falsifier, "file": file,
            "subjectSha256": subject_digests[file], "old": old_written, "new": new,
            "command": f"npx vitest run --project {project} {test}",
            "exitCode": result["exitCode"], "total": result["total"], "failedTests": result["failed"], "skippedTests": result["skipped"],
            "outcome": "killed" if killed else "survived", "restored": restored,
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.4.3 rule-6 mutants: PEX-REQ-010, 011, 012 and 013, their AC-5 paths and the AC-9 placement guard",
        "bead": "syzygy-x0j4.4.3",
        "browser": {"executable": browser, "build": browser_build},
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-4-3/tools/run_mutants.py",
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
