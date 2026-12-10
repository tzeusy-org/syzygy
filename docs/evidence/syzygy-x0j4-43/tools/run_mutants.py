#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.43: surfacing safe refusal diagnostics in refusal notices,
refused-page trust failures, checks.json, and repairHandOver, and ensuring Finding.detail
producers never echo refused raw content bytes.

Each mutant replaces one exact fragment (`old`, which must occur exactly once) with `new`
in the subject file, runs the targeted tests, records the outcome, and restores the file
byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated
selection runs twice first, and both runs must agree test by test.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-43/tools/run_mutants.py --out <record.json> [--only <id> ...]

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

PUB = "packages/polaris-explanation/src/publication.ts"
COACH = "packages/polaris-explanation/src/coach.ts"
ASSESS = "packages/polaris-explanation/src/assessment.ts"
ADMISSION = "packages/polaris-explanation/src/admission.ts"
CSS = "packages/polaris-explanation/src/css.ts"
MARKUP = "packages/polaris-explanation/src/markup.ts"

T_PUB_UNIT = ("unit", ["packages/polaris-explanation/src/publication.test.ts"])
T_COACH_UNIT = ("unit", ["packages/polaris-explanation/src/coach.test.ts", "packages/polaris-explanation/src/rounds.test.ts"])
T_COACH_INT = ("integration", ["apps/syzygy/src/explain/coach-packet.test.ts"])
T_REQ010_E2E = ("e2e", ["apps/syzygy/src/explain/pex-req-010.test.ts"])

MUTANTS = [
    (
        "M1-omit-found-from-refusal-notice",
        "PEX-REQ-010",
        "refusalNotice omits safe found diagnostics from rendered refusal HTML",
        PUB,
        "    ...details,\n",
        "",
        T_REQ010_E2E,
    ),
    (
        "M2-unescaped-found-in-refusal-notice",
        "PEX-REQ-010",
        "refusalNotice inserts found lines without HTML escaping",
        PUB,
        "      ...found.map((line) => `<li>${escapeHtml(line)}</li>`),\n",
        "      ...found.map((line) => `<li>${line}</li>`),\n",
        T_PUB_UNIT,
    ),
    (
        "M3-omit-found-from-refused-page-trust-failure",
        "PEX-REQ-010",
        "refused-page trust failure omits safe found diagnostics",
        PUB,
        "      const detail = found.length === 0\n        ? `the page was refused: ${classes.join(', ')}`\n        : `the page was refused (${classes.join(', ')}): ${found.join('; ')}`;",
        "      const detail = `the page was refused: ${classes.join(', ')}`;",
        T_REQ010_E2E,
    ),
    (
        "M4-omit-refused-from-coach-checks",
        "PEX-REQ-042",
        "coachChecks omits refused from checks.json",
        COACH,
        "    refused: published?.refused ?? [],\n",
        "",
        T_COACH_INT,
    ),
    (
        "M5-empty-refused-in-coach-checks",
        "PEX-REQ-042",
        "coachChecks always emits an empty refused list instead of the candidate's refusals",
        COACH,
        "    refused: published?.refused ?? [],\n",
        "    refused: [],\n",
        T_COACH_INT,
    ),
    (
        "M6-omit-refused-from-repair-handover",
        "PEX-REQ-042",
        "repairHandOver omits checks.refused from repairs.json",
        ASSESS,
        "      refused: published.refused,\n",
        "",
        T_COACH_INT,
    ),
    (
        "M7-empty-refused-in-repair-handover",
        "PEX-REQ-042",
        "repairHandOver drops candidate refusals and emits an empty checks.refused list",
        ASSESS,
        "      refused: published.refused,\n",
        "      refused: [],\n",
        T_COACH_UNIT,
    ),
    (
        "M8-leak-css-load-address",
        "PEX-REQ-010",
        "stylesheet resource load finding echoes the raw refused URL into found and refusal notices",
        ADMISSION,
        "    findings.push({ class: cls, detail: 'a resource load (url() or @import)' });",
        "    findings.push({ class: cls, detail: `the stylesheet loads ${JSON.stringify(address)}` });",
        T_REQ010_E2E,
    ),
    (
        "M9-leak-html-address",
        "PEX-REQ-010",
        "HTML address-attribute finding echoes the raw refused URL or javascript payload",
        ADMISSION,
        "      findings.push({ class: classOfAddress(loaded.trim()), detail: `the address in ${said}` });",
        "      findings.push({ class: classOfAddress(loaded.trim()), detail: `the address ${JSON.stringify(address)} in ${said}` });",
        T_PUB_UNIT,
    ),
    (
        "M10-leak-html-link-rel",
        "PEX-REQ-010",
        "HTML link rel finding echoes the raw refused attribute value",
        ADMISSION,
        "      findings.push({ class: 'unlisted-construct', detail: `a link relation other than stylesheet on ${where}` });",
        "      findings.push({ class: 'unlisted-construct', detail: `a link relation other than stylesheet: ${JSON.stringify(attribute.value)}` });",
        T_PUB_UNIT,
    ),
    (
        "M11-leak-shell-id-value",
        "PEX-REQ-010",
        "HTML reserved pex- id finding echoes the raw attribute value",
        ADMISSION,
        "      findings.push({ class: 'reserved-for-shell', detail: `an id on ${where} whose prefix pex- is the shell's` });",
        "      findings.push({ class: 'reserved-for-shell', detail: `the id ${attribute.value}, whose prefix pex- is the shell's` });",
        T_PUB_UNIT,
    ),
    (
        "M12-leak-duplicate-id-value",
        "PEX-REQ-010",
        "duplicate id finding echoes the raw id attribute value",
        ADMISSION,
        "    if (seen.has(id)) fault(`a duplicate id attribute on ${safeElement(element, list)}`);",
        "    if (seen.has(id)) fault(`the id ${JSON.stringify(id)} on more than one element`);",
        T_PUB_UNIT,
    ),
    (
        "M13-leak-rgba-arguments",
        "PEX-REQ-010",
        "non-opaque colour function finding echoes raw function argument bytes",
        ADMISSION,
        "      if (components.length > 3 && !OPAQUE.test(components[3]!)) refused.push(`a colour that is not opaque (${call.name}())`);",
        "      if (components.length > 3 && !OPAQUE.test(components[3]!)) refused.push(`a colour that is not opaque (${call.name}(${call.arguments}))`);",
        T_PUB_UNIT,
    ),
    (
        "M14-leak-css-selector-id",
        "PEX-REQ-010",
        "CSS shell-prefix id selector finding echoes the raw id selector text",
        ADMISSION,
        "      if (id.toLowerCase().startsWith('pex-')) findings.push({ class: 'reserved-for-shell', detail: \"a selector naming an id with the shell's prefix pex-\" });",
        "      if (id.toLowerCase().startsWith('pex-')) findings.push({ class: 'reserved-for-shell', detail: `a selector naming the shell's id #${id}` });",
        T_PUB_UNIT,
    ),
    (
        "M15-leak-css-string-bytes",
        "PEX-REQ-010",
        "CSS disallowed string fault echoes raw string bytes",
        CSS,
        "      else if (!STRING_TEXT.test(inner)) return { fault: 'a string holding a character other than letters, digits, spaces and \",._-\"' };",
        "      else if (!STRING_TEXT.test(inner)) return { fault: `a string holding a character other than letters, digits, spaces and \",._-\": ${JSON.stringify(inner.slice(0, 24))}` };",
        T_PUB_UNIT,
    ),
    (
        "M16-leak-css-unreadable-value-token",
        "PEX-REQ-010",
        "CSS unreadable value fault echoes raw value token bytes",
        CSS,
        "      return 'a token this reader does not read';",
        "      return `\"${rest.slice(0, 16)}\" is not read`;",
        T_PUB_UNIT,
    ),
    (
        "M17-leak-css-attribute-selector",
        "PEX-REQ-010",
        "CSS unreadable attribute selector fault echoes raw selector text",
        CSS,
        "      if (attribute === null) return 'an attribute selector this reader does not read';",
        "      if (attribute === null) return `an attribute selector this reader does not read: ${selector}`;",
        T_PUB_UNIT,
    ),
    (
        "M18-leak-css-unlisted-value",
        "PEX-REQ-010",
        "CSS unlisted property value finding echoes arbitrary authored value identifier",
        ADMISSION,
        "        if (!allowed.has(identifier)) findings.push({ class: 'unlisted-construct', detail: `an unlisted value of ${property.property}` });",
        "        if (!allowed.has(identifier)) findings.push({ class: 'unlisted-construct', detail: `the value ${identifier} of ${property.property}` });",
        T_REQ010_E2E,
    ),
    (
        "M19-leak-unlisted-element-name",
        "PEX-REQ-010",
        "safeElement echoes arbitrary unlisted HTML or SVG tag names",
        ADMISSION,
        "  if (isKnownElement(element, list)) return `<${element.name}>`;\n  return element.namespace === 'svg' ? 'an unlisted SVG element' : 'an unlisted HTML element';",
        "  return `<${element.name}>`;",
        T_PUB_UNIT,
    ),
    (
        "M20-leak-unlisted-attribute-name",
        "PEX-REQ-010",
        "safeAttribute echoes arbitrary unlisted attribute names",
        ADMISSION,
        "  if (isKnownAttribute(name, element, list)) return name;\n  if (name.startsWith('on')) return 'an event-handler attribute';\n  if (name.startsWith('data-pex-')) return 'an unlisted data-pex-* attribute';\n  return 'an unlisted attribute';",
        "  return name;",
        T_PUB_UNIT,
    ),
    (
        "M21-leak-event-handler-name",
        "PEX-REQ-010",
        "event-handler finding echoes arbitrary on* attribute name",
        ADMISSION,
        "      findings.push({ class: 'event-handler', detail: `an event-handler attribute on ${where}` });",
        "      findings.push({ class: 'event-handler', detail: `the event-handler attribute ${name} on ${where}` });",
        T_PUB_UNIT,
    ),
    (
        "M22-leak-css-unlisted-property",
        "PEX-REQ-010",
        "CSS unlisted property finding echoes arbitrary property or custom property name",
        ADMISSION,
        "        : { class: 'unlisted-construct', detail: property.property.startsWith('--') ? 'a CSS custom property (--*)' : 'an unlisted CSS property' });",
        "        : { class: 'unlisted-construct', detail: `the property ${property.property}` });",
        T_PUB_UNIT,
    ),
    (
        "M23-leak-css-important-unlisted-property",
        "PEX-REQ-010",
        "!important finding echoes arbitrary unlisted CSS property name",
        ADMISSION,
        "      findings.push({ class: 'unlisted-construct', detail: `!important on ${allowed !== undefined ? property.property : 'an unlisted property'}` });",
        "      findings.push({ class: 'unlisted-construct', detail: `!important on ${property.property}` });",
        T_PUB_UNIT,
    ),
    (
        "M24-leak-css-unlisted-pseudoclass",
        "PEX-REQ-010",
        "CSS unlisted pseudo-class finding echoes arbitrary pseudo-class name",
        ADMISSION,
        "      : { class: 'unlisted-construct', detail: 'an unlisted pseudo-class' });",
        "      : { class: 'unlisted-construct', detail: `the pseudo-class :${name}` });",
        T_PUB_UNIT,
    ),
    (
        "M25-leak-css-unlisted-pseudoelement",
        "PEX-REQ-010",
        "CSS unlisted pseudo-element finding echoes arbitrary pseudo-element name",
        ADMISSION,
        "  for (const _name of use.pseudoElements) findings.push({ class: 'unlisted-construct', detail: 'an unlisted pseudo-element' });",
        "  for (const _name of use.pseudoElements) findings.push({ class: 'unlisted-construct', detail: `the pseudo-element ::${_name}` });",
        T_PUB_UNIT,
    ),
    (
        "M26-leak-css-unlisted-function",
        "PEX-REQ-010",
        "CSS unlisted function finding echoes arbitrary function name",
        ADMISSION,
        "    else if (!list.functions.has(name)) findings.push({ class: 'unlisted-construct', detail: 'an unlisted CSS function' });",
        "    else if (!list.functions.has(name)) findings.push({ class: 'unlisted-construct', detail: `the function ${name}()` });",
        T_PUB_UNIT,
    ),
    (
        "M27-leak-css-unlisted-atrule",
        "PEX-REQ-010",
        "CSS unlisted at-rule finding echoes arbitrary at-rule name",
        ADMISSION,
        "    if (name !== 'import' || use.addresses.length === 0) findings.push({ class: 'unlisted-construct', detail: 'an unlisted at-rule' });",
        "    if (name !== 'import' || use.addresses.length === 0) findings.push({ class: 'unlisted-construct', detail: `the at-rule @${name}` });",
        T_PUB_UNIT,
    ),
    (
        "M28-leak-css-declaration-property-in-fault",
        "PEX-REQ-010",
        "CSS declaration value fault echoes arbitrary unlisted property name",
        CSS,
        "      if (valueFault !== undefined) return { fault: `a declaration value: ${valueFault}` };",
        "      if (valueFault !== undefined) return { fault: `the value of ${property}: ${valueFault}` };",
        T_PUB_UNIT,
    ),
    (
        "M29-leak-css-selector-class-id-fault",
        "PEX-REQ-010",
        "CSS unreadable class/id selector fault echoes raw selector text",
        CSS,
        "      if (name === undefined) return 'a selector this reader does not read';\n      if (c === '#') ids.push(name);",
        "      if (name === undefined) return `a selector this reader does not read: ${selector}`;\n      if (c === '#') ids.push(name);",
        T_PUB_UNIT,
    ),
    (
        "M30-leak-css-selector-char-fault",
        "PEX-REQ-010",
        "CSS unreadable selector token fault echoes raw selector text",
        CSS,
        "    } else if (ident() === undefined) {\n      return 'a selector this reader does not read';",
        "    } else if (ident() === undefined) {\n      return `a selector this reader does not read: ${selector}`;",
        T_PUB_UNIT,
    ),
    (
        "M31-leak-markup-unquoted-attr-name",
        "PEX-REQ-010",
        "markup unquoted attribute fault echoes raw attribute and tag names",
        MARKUP,
        "    if (quote !== '\"' && quote !== \"'\") return { fault: 'an unquoted attribute value in a start tag', at: j };",
        "    if (quote !== '\"' && quote !== \"'\") return { fault: `the value of ${attributeName} in <${name}> is not quoted`, at: j };",
        T_PUB_UNIT,
    ),
    (
        "M32-leak-markup-bad-end-tag",
        "PEX-REQ-010",
        "markup unmatched end tag fault echoes raw tag name",
        MARKUP,
        "      if (frame.element === null || frame.element.name !== name) return { fault: 'an end tag that does not close the open element', at: i };",
        "      if (frame.element === null || frame.element.name !== name) return { fault: `an end tag </${name}> that does not close the open element`, at: i };",
        T_PUB_UNIT,
    ),
    (
        "M33-leak-markup-unclosed-element",
        "PEX-REQ-010",
        "markup unclosed element fault echoes raw tag name",
        MARKUP,
        "  if (stack.length > 1) return { fault: 'an unclosed element', at: top().element!.open.start };",
        "  if (stack.length > 1) return { fault: `<${top().element!.name}> is not closed`, at: top().element!.open.start };",
        T_PUB_UNIT,
    ),
    (
        "M34-leak-markup-repeated-attr",
        "PEX-REQ-010",
        "markup repeated attribute fault echoes raw attribute and tag names",
        MARKUP,
        "    if (seen.has(attributeName)) return { fault: 'a repeated attribute in a start tag', at };",
        "    if (seen.has(attributeName)) return { fault: `the attribute ${attributeName} is given twice in <${name}>`, at };",
        T_PUB_UNIT,
    ),
    (
        "M35-omit-refusals-from-coach-handover",
        "PEX-REQ-042",
        "coachHandover bullet omits refusals from checks.json description",
        COACH,
        "    `- \\`${CHECKS_FILE}\\` holds the capability's own check results, trust failures and refusals for this candidate.`,",
        "    `- \\`${CHECKS_FILE}\\` holds the capability's own check results and trust failures for this candidate.`,",
        T_COACH_INT,
    ),
]

BEHAVIOURAL = (
    "syzygy-x0j4.43",
    "PEX-REQ-010",
    "refusal",
    "checks.json",
    "repair",
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="m43-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
RUNS = [0]


def run_tests(project: str, files: list[str]) -> dict:
    RUNS[0] += 1
    tmp = RUN_ROOT / str(RUNS[0])
    tmp.mkdir()
    with tempfile.TemporaryDirectory() as scratch:
        report = Path(scratch) / "report.json"
        proc = subprocess.run(
            ["npx", "vitest", "run", "--project", project, *files, "--reporter=json", f"--outputFile={report}"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            timeout=900,
            env={**os.environ, "TMPDIR": str(tmp)},
        )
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
    parser.add_argument("--only", nargs="*", default=None)
    args = parser.parse_args()
    global MUTANTS
    if args.only:
        unknown = set(args.only) - {mutant[0] for mutant in MUTANTS}
        if unknown:
            print(f"no such mutant: {sorted(unknown)}", file=sys.stderr)
            return 2
        MUTANTS = [mutant for mutant in MUTANTS if mutant[0] in args.only]
    if git("status", "--porcelain", "--untracked-files=no") != "":
        print("the tracked tree is not clean; commit first", file=sys.stderr)
        return 2
    commit = git("rev-parse", "HEAD")
    subjects = sorted({mutant[3] for mutant in MUTANTS})
    subject_digests = {path: sha256((ROOT / path).read_bytes()) for path in subjects}

    selections: dict[str, list[str]] = {}
    for _id, _req, _fal, _file, _old, _new, (project, tests) in MUTANTS:
        selections.setdefault(project, [])
        for test in tests:
            if test not in selections[project]:
                selections[project].append(test)
    unmutated = []
    for attempt in (1, 2):
        for project, files in sorted(selections.items()):
            result = run_tests(project, files)
            unmutated.append({
                "attempt": attempt,
                "project": project,
                "files": files,
                "exitCode": result["exitCode"],
                "total": result["total"],
                "failed": result["failed"],
                "states": result["states"],
            })
    by_project: dict[str, list[list[tuple[str, str]]]] = {}
    for entry in unmutated:
        by_project.setdefault(entry["project"], []).append(entry["states"])
    identical = all(runs[0] == runs[1] for runs in by_project.values())
    green = all(entry["exitCode"] == 0 and entry["failed"] == [] and entry["total"] > 0 for entry in unmutated)

    records = []
    for mutant_id, requirement, falsifier, file, old, new, (project, tests) in MUTANTS:
        target = ROOT / file
        original = target.read_bytes()
        text = original.decode("utf-8")
        if text.count(old) != 1:
            print(f"{mutant_id}: the old fragment occurs {text.count(old)} times in {file}", file=sys.stderr)
            return 2
        mutated = text.replace(old, new)
        target.write_bytes(mutated.encode("utf-8"))
        try:
            result = run_tests(project, tests)
        finally:
            target.write_bytes(original)
        restored = sha256(target.read_bytes()) == subject_digests[file]
        killed = result["total"] > 0 and len(result["failed"]) > 0
        records.append({
            "id": mutant_id,
            "requirement": requirement,
            "falsifier": falsifier,
            "file": file,
            "subjectSha256": subject_digests[file],
            "old": old,
            "new": new,
            "command": f"npx vitest run --project {project} {' '.join(tests)}",
            "exitCode": result["exitCode"],
            "total": result["total"],
            "failedTests": result["failed"],
            "outcome": "killed" if killed else "survived",
            "restored": restored,
            "behaviouralFailures": [name for name in result["failed"] if any(mark in name for mark in BEHAVIOURAL)],
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.43 rule-6 mutants: safe refusal diagnostics in refusal notices, checks.json, and repairHandOver",
        "behavioural": list(BEHAVIOURAL),
        "bead": "syzygy-x0j4.43",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-43/tools/run_mutants.py",
        "unmutatedRunsGreen": green,
        "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "of": len(records),
    }
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    try:
        status = main()
    finally:
        shutil.rmtree(RUN_ROOT, ignore_errors=True)
    sys.exit(status)
