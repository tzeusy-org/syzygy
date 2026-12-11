#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.44 (polaris-explanation 0.2.13, task 1.21): span-level redaction
(`redacted-span`) for source files under OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11 (syzygy-08i9 option (c)).

Covers every new predicate across:
  - packages/polaris-explanation/src/screening.ts (guard lines before/after, wholeArtifactDetectors,
    wholeArtifactFragments, wholeArtifactLinePattern, empty/marked re-screen fail-closed, redactedClasses gate,
    generated-content whole withholding, unplaceable-span rejection);
  - packages/polaris-explanation/src/source-preparation.ts (redacted bytes in admittedBytes, malformed redacted
    fail-closed validation, BYTES_PER_ELEMENT/byteOffset/length checks, post-copy NUL guard, throwing-getter catch,
    withholding redacted-span refusal);
  - packages/polaris-explanation/src/evidence.ts (withheld-line overlap rejection, bare-CR to LF withheld-line
    alignment, cited-text re-screen fail-closed);
  - packages/polaris-explanation/src/publication.ts (evidence.html withheld-line count disclosure);
  - packages/polaris-explanation/src/shell-pages.ts (source.html redacted-span-files section);
  - apps/syzygy/src/explain/screening-policy.ts (overlapping regex scan, undeclared wholeArtifactDetectors id,
    negative guardLines, sticky flag 'y' refusal);
  - apps/syzygy/src/explain/command.ts (withheldLines plumbing into AdmittedSource).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new`, runs the targeted tests,
records the outcome, and restores the file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-44/tools/run_mutants.py --out <record.json> [--only <id> ...]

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

SCREENING = "packages/polaris-explanation/src/screening.ts"
SOURCE_PREP = "packages/polaris-explanation/src/source-preparation.ts"
EVIDENCE = "packages/polaris-explanation/src/evidence.ts"
PUBLICATION = "packages/polaris-explanation/src/publication.ts"
SHELL_PAGES = "packages/polaris-explanation/src/shell-pages.ts"
POLICY = "apps/syzygy/src/explain/screening-policy.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"

U_SCREENING = ("unit", ["packages/polaris-explanation/src/screening.test.ts"])
U_CORE = ("unit", ["packages/polaris-explanation/src/core.test.ts"])
U_EVIDENCE = ("unit", ["packages/polaris-explanation/src/evidence.test.ts"])
U_PUBLICATION = ("unit", ["packages/polaris-explanation/src/publication.test.ts"])
U_POLICY = ("unit", ["apps/syzygy/src/explain/screening-policy.test.ts"])
I_REQ001 = ("integration", ["apps/syzygy/src/explain/pex-req-001.test.ts"])
I_REQ002 = ("integration", ["apps/syzygy/src/explain/pex-req-002.test.ts"])
I_REQ020 = ("integration", ["apps/syzygy/src/explain/pex-req-020.test.ts"])

MUTANTS = [
    ("R1-guard-before-dropped", "PEX-REQ-002", "preceding guard lines before a matched line are not withheld", SCREENING,
     "const from = lineNo - redaction.guardLines > 1 ? lineNo - redaction.guardLines : 1;",
     "const from = lineNo;", U_SCREENING),
    ("R2-guard-after-dropped", "PEX-REQ-002", "following guard lines after a matched line are not withheld", SCREENING,
     "const to = lineNo + redaction.guardLines < lines.length ? lineNo + redaction.guardLines : lines.length;",
     "const to = lineNo;", U_SCREENING),
    ("R3-whole-artifact-detectors-bypassed", "PEX-REQ-002", "a match from wholeArtifactDetectors is span-redacted instead of withheld whole", SCREENING,
     "  for (const id of matchedDetectors) {\n    if (redaction.wholeArtifactDetectors.includes(id)) return undefined;\n  }\n",
     "", U_SCREENING),
    ("R4-whole-artifact-fragments-bypassed", "PEX-REQ-002", "a body holding a wholeArtifactFragments substring is span-redacted instead of withheld whole", SCREENING,
     "  for (const fragment of redaction.wholeArtifactFragments) {\n    if (fragment.length > 0 && text.includes(fragment)) return undefined;\n  }\n",
     "", U_SCREENING),
    ("R5-whole-artifact-line-pattern-bypassed", "PEX-REQ-002", "a body with a line matching wholeArtifactLinePattern is span-redacted instead of withheld whole", SCREENING,
     "      if (redaction.wholeArtifactLineMatches(line.content)) return undefined;\n",
     "", U_SCREENING),
    ("R6-empty-rescreen-skipped", "PEX-REQ-002", "a detector match on the empty-line retained text is not caught fail-closed", SCREENING,
     "  const rescreenEmpty = matching(policy, emptyRetained);\n  if (rescreenEmpty === 'fault' || rescreenEmpty.length > 0) return undefined;\n",
     "", U_SCREENING),
    ("R7-marked-rescreen-skipped", "PEX-REQ-002", "a detector match on the marked retained text is not caught fail-closed", SCREENING,
     "  const rescreenMarked = matching(policy, markedRetained);\n  if (rescreenMarked === 'fault' || rescreenMarked.length > 0) return undefined;\n",
     "", U_SCREENING),
    ("R8-redacted-classes-gate-removed", "PEX-REQ-002", "a source file outside secretRedaction.redactedClasses (e.g. governance-text) is span-redacted", SCREENING,
     "if (redaction === undefined || !redaction.redactedClasses.includes(contentClass)) {",
     "if (redaction === undefined) {", U_SCREENING),
    ("R9-generated-content-not-withheld", "PEX-REQ-002", "generated content matching a detector passes instead of being withheld whole", SCREENING,
     "if (found.length > 0) return { kind: 'withheld', class: 'excluded-artifact', sha256: sha256(text), detectors: found };",
     "if (found.length > 0) return { kind: 'clean', text };", U_SCREENING),
    ("R10-unplaceable-span-ignored", "PEX-REQ-002", "a matching detector returning empty spans does not fail closed to whole-artifact withholding", SCREENING,
     "    if (didMatch && spans.length === 0) return undefined;\n",
     "", U_SCREENING),
    ("R11-raw-bytes-kept-in-admitted-bytes", "PEX-REQ-001", "prepareSource stores unredacted raw file bytes in admittedBytes for a redacted-span file", SOURCE_PREP,
     "        admittedBytes.set(file.path, decision.redacted.bytes);",
     "        admittedBytes.set(file.path, file.bytes);", U_CORE),
    ("R12-malformed-redacted-accepted", "PEX-REQ-001", "prepareSource accepts a malformed redacted payload instead of failing closed to unclassifiable-excluded", SOURCE_PREP,
     "      const checked = validRedacted(redacted);\n      if (checked === undefined) return { admit: false, class: 'unclassifiable-excluded' };",
     "      const checked = redacted as RedactedSource;", U_CORE),
    ("R13-withholding-redacted-span-accepted", "PEX-REQ-001", "a withholding decision naming redacted-span is not forced to unclassifiable-excluded", SOURCE_PREP,
     "  if (admit === false && oneOf(WITHHOLDING, withheldAs)) return { admit: false, class: withheldAs };",
     "  if (admit === false && oneOf(['excluded-artifact', 'unclassifiable-excluded', 'redacted-span'] as const, withheldAs)) return { admit: false, class: withheldAs as WithholdingClass };", U_CORE),
    ("R14-withheld-line-overlap-allowed", "PEX-REQ-020", "a citation overlapping a withheld line resolves instead of failing excluded-content", EVIDENCE,
     "      if (withheldLf.has(line)) {\n        return { result: 'fails', reason: 'excluded-content', detail: `${parsed.path} lines ${parsed.start}-${parsed.end} include a line withheld by secret screening` };\n      }\n",
     "", U_EVIDENCE),
    ("R15-bare-cr-lf-mapping-skipped", "PEX-REQ-020", "bare-CR policy withheld lines are not mapped onto LF line numbers, breaking mixed-CR and all-CR alignment", EVIDENCE,
     "    const withheldLf = withheldLfLines(text, withheld);",
     "    const withheldLf = withheld;", U_EVIDENCE),
    ("R16-cited-text-rescreen-removed", "PEX-REQ-020", "cited text matching screenText is not rejected as excluded-content", EVIDENCE,
     "  if (source.screenText !== undefined) {",
     "  if (false && source.screenText !== undefined) {", U_EVIDENCE),
    ("R17-evidence-redacted-lines-disclosure-removed", "PEX-REQ-020", "evidence.html omits the file's withheld line count disclosure beside a cited span", PUBLICATION,
     "      const disclosureNote = outcome.redactedLines === undefined\n        ? ''\n        : `\\n<p data-pex=\"redacted-lines\">Note: this file has ${outcome.redactedLines} ${outcome.redactedLines === 1 ? 'line' : 'lines'} withheld by secret screening (outside this cited range).</p>`;",
     "      const disclosureNote = '';", U_PUBLICATION),
    ("R18-source-page-redacted-section-removed", "PEX-REQ-001", "source.html omits the redacted-span-files section listing withheld line counts", SHELL_PAGES,
     "  const redacted = isUnknown(record.excluded) ? [] : record.excluded.filter((item) => item.class === 'redacted-span');",
     "  const redacted: readonly { readonly path: string; readonly withheldLines?: readonly number[]; readonly detectors?: readonly string[] }[] = [];", I_REQ001),
    ("R19-non-overlapping-regex-scan", "PEX-REQ-002", "regex span scan advances to match end instead of start + 1, missing overlapping matches", POLICY,
     "      const next = start + step;",
     "      const next = end > start ? end : start + step;", U_POLICY),
    ("R20-undeclared-whole-detector-accepted", "PEX-REQ-002", "a policy naming an undeclared detector in wholeArtifactDetectors is accepted", POLICY,
     "  for (const id of wholeArtifactDetectors) {\n    if (!detectorIds.has(id)) throw new PolicyFault(`${where}.wholeArtifactDetectors names undeclared detector ${JSON.stringify(id)}`);\n  }\n",
     "", U_POLICY),
    ("R21-negative-guard-lines-accepted", "PEX-REQ-002", "a policy with negative guardLines is accepted instead of refused", POLICY,
     "  if (typeof guardLines !== 'number' || !Number.isInteger(guardLines) || guardLines < 0) {",
     "  if (typeof guardLines !== 'number' || !Number.isInteger(guardLines)) {", U_POLICY),
    ("R22-sticky-flag-accepted", "PEX-REQ-002", "a detector using sticky flag y is accepted instead of refused", POLICY,
     "  if (detector.flags.includes('y')) {\n    throw new PolicyFault(`detector ${detector.id} uses sticky flag 'y', which cannot scan all offsets`);\n  }\n",
     "", U_POLICY),
    ("R23-command-drops-withheld-lines", "PEX-REQ-020", "command.ts omits withheldLines when constructing AdmittedSource, letting withheld-line citations pass", COMMAND,
     "    ...(withheldLines.size === 0 ? {} : { withheldLines }),\n",
     "", I_REQ020),
    ("R24-command-uses-raw-bytes-fallback", "PEX-REQ-002", "end-to-end PEX-REQ-002 fails when redacted-span is disabled in declared policy screen", SCREENING,
     "      const redacted = redactSourceBody(policy, redaction, text, onBody);",
     "      const redacted = undefined;", I_REQ002),
    ("R25-valid-redacted-bytes-per-element-removed", "PEX-REQ-001", "validRedacted accepts non-byte views such as ArrayBuffer or Uint16Array", SOURCE_PREP,
     "    view.BYTES_PER_ELEMENT !== 1\n    || typeof view.byteLength !== 'number'\n    || typeof view.byteOffset !== 'number'\n    || typeof view.length !== 'number'\n    || view.byteLength !== view.length",
     "    typeof view.byteLength !== 'number'", U_CORE),
    ("R26-valid-redacted-copy-nul-check-removed", "PEX-REQ-001", "validRedacted does not reject NUL bytes produced by copying a byte-like view (mod-256 NUL smuggling)", SOURCE_PREP,
     "  if (copy.byteLength !== view.byteLength || copy.includes(0) || decodeUtf8(copy) === undefined) return undefined;",
     "  if (copy.byteLength !== view.byteLength || decodeUtf8(copy) === undefined) return undefined;", U_CORE),
    ("R27-decision-of-getter-catch-removed", "PEX-REQ-001", "a throwing getter on a screen decision or redacted payload escapes instead of failing closed to unclassifiable-excluded", SOURCE_PREP,
     "    if (admit === false && oneOf(WITHHOLDING, withheldAs)) return { admit: false, class: withheldAs };\n    return { admit: false, class: 'unclassifiable-excluded' };\n  } catch {\n    return { admit: false, class: 'unclassifiable-excluded' };\n  }",
     "    if (admit === false && oneOf(WITHHOLDING, withheldAs)) return { admit: false, class: withheldAs };\n    return { admit: false, class: 'unclassifiable-excluded' };\n  } catch (err) {\n    throw err;\n  }", U_CORE),
]

BEHAVIOURAL = (
    "PEX-REQ-001",
    "PEX-REQ-002",
    "PEX-REQ-020",
    "redacted-span",
    "readDeclaredPolicy",
    "prepareSource",
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="m44-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
            unmutated.append({"attempt": attempt, "project": project, "files": files, "exitCode": result["exitCode"],
                              "total": result["total"], "failed": result["failed"], "states": result["states"]})
    by_project = {}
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
            "id": mutant_id, "requirement": requirement, "falsifier": falsifier, "file": file,
            "subjectSha256": subject_digests[file], "old": old, "new": new,
            "command": f"npx vitest run --project {project} {' '.join(tests)}",
            "exitCode": result["exitCode"], "total": result["total"], "failedTests": result["failed"],
            "outcome": "killed" if killed else "survived", "restored": restored,
            "behaviouralFailures": [name for name in result["failed"] if any(mark in name for mark in BEHAVIOURAL)],
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.44 rule-6 mutants: polaris-explanation 0.2.13 span-level redaction (redacted-span) for source files",
        "behavioural": list(BEHAVIOURAL),
        "bead": "syzygy-x0j4.44",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-44/tools/run_mutants.py",
        "unmutatedRunsGreen": green,
        "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "zeroTestMutants": sum(1 for entry in records if entry["total"] == 0),
        "of": len(records),
    }
    Path(args.out).write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, {record['zeroTestMutants']} zero-test, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and record["zeroTestMutants"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    try:
        status = main()
    finally:
        shutil.rmtree(RUN_ROOT, ignore_errors=True)
    sys.exit(status)
