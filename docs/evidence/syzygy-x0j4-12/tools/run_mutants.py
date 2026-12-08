#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.12 (polaris-explanation 0.2.0, the placement guard, tasks.md AC-9, and the result reader):
one mutant per rule of the guard after it stopped trusting the checker's narrowing (a key not written as a literal is refused
on any receiver, outside the reviewed keyed sites), one per safety property of the keyed helpers that hold those sites, and
one per check of the bounded reader's open (review N3 of #1208).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file that owns
the predicate, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test (AC-6). Every test run gets its own
TMPDIR under a directory this run made, and after each run any process whose command line names that directory is ended:
nothing outside this run is matched.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-12/tools/run_mutants.py --out <record.json>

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

TGUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")
TKEYED = ("unit", "packages/polaris-explanation/src/keyed.test.ts")
T003 = ("integration", "apps/syzygy/src/explain/pex-req-003.test.ts")

GUARD = "packages/polaris-explanation/src/placement-guard.test.ts"
KEYED = "packages/polaris-explanation/src/keyed.ts"
PUBLISH = "apps/syzygy/src/explain/publish-step.ts"

MUTANTS = [
    # The guard's rules (PEX-REQ-004's placement, AC-9)
    ("G1-dot-reflective-off", "AC-9", "a reflective member read by dot ((() => 0).constructor)", GUARD,
     "if (ts.isPropertyAccessExpression(node) && REFLECTIVE_MEMBERS.has(node.name.text)) reflective.push",
     "if (ts.isPropertyAccessExpression(node) && false) reflective.push", TGUARD),
    ("G2-member-names-off", "AC-9", "a reflective member named in an object literal or a binding pattern", GUARD,
     "      if (name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) && REFLECTIVE_MEMBERS.has(name.text)) {",
     "      if (false && name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) && REFLECTIVE_MEMBERS.has(name.text)) {", TGUARD),
    ("G3-binding-names-unread", "AC-9", "a reflective member destructured by a binding pattern (const { constructor: F } = f)", GUARD,
     "        : ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) ? node.propertyName",
     "        : false ? node.propertyName", TGUARD),
    ("G4-string-names-unread", "AC-9", "a reflective member named by a string literal ({ 'constructor': F } = f)", GUARD,
     "(ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) && REFLECTIVE_MEMBERS.has(name.text)",
     "(ts.isIdentifier(name) || ts.isNumericLiteral(name)) && REFLECTIVE_MEMBERS.has(name.text)", TGUARD),
    ("G5-computed-name-trusted", "AC-9", "a computed name not written as a literal ({ [k]: F } = f, const { [k]: F } = f)", GUARD,
     "if (!literalKey(key)) refuse(node, `{ [${key.getText(file)}] }`);",
     "if (false) refuse(node, `{ [${key.getText(file)}] }`);", TGUARD),
    ("G6-computed-reflective-literal", "AC-9", "a computed name written as a reflective literal ({ ['constructor']: F } = f)", GUARD,
     "else if (REFLECTIVE_MEMBERS.has(key.text)) reflective.push(`${module}: { [${JSON.stringify(key.text)}] }`);",
     "else if (false) reflective.push(`${module}: { [${JSON.stringify(key.text)}] }`);", TGUARD),
    ("G7-element-key-trusted", "AC-9", "an element read by a key not written as a literal (o[k], whatever k is typed)", GUARD,
     "if (!literalKey(key)) refuse(node, `[${key.getText(file)}]`);",
     "if (false) refuse(node, `[${key.getText(file)}]`);", TGUARD),
    ("G8-element-reflective-literal", "AC-9", "an element read by a reflective literal (o['__proto__'])", GUARD,
     "else if (REFLECTIVE_MEMBERS.has(key.text)) reflective.push(`${module}: [${JSON.stringify(key.text)}]`);",
     "else if (false) reflective.push(`${module}: [${JSON.stringify(key.text)}]`);", TGUARD),
    ("G9-number-key-trusted", "AC-9", "a number-typed key that holds a string at run time ((fn as unknown as Function[])[k])", GUARD,
     "=> ts.isStringLiteralLike(key) || ts.isNumericLiteral(key);",
     "=> ts.isStringLiteralLike(key) || ts.isNumericLiteral(key) || (checker.getTypeAtLocation(key).flags & ts.TypeFlags.NumberLike) !== 0;", TGUARD),
    ("G10-allowlist-by-module", "AC-9", "a keyed site allowed by its module alone, not its exact text", GUARD,
     "      if (KEYED_SITES.has(site)) allowed.set(site",
     "      if ([...KEYED_SITES.keys()].some((known) => known.startsWith(`${module}: `))) allowed.set(site", TGUARD),
    ("G11-cast-callable-off", "AC-9", "a cast to a callable type", GUARD,
     "&& callable(checker.getTypeFromTypeNode(node.type))) {",
     "&& false) {", TGUARD),
    ("G12-cast-literal-off", "AC-9", "a cast to a string-literal type its operand does not hold", GUARD,
     "        if (literals.size > 0) {",
     "        if (false) {", TGUARD),
    # The keyed helpers that hold the two reviewed sites
    ("K1-own-reads-inherited", "AC-9", "own() reading an inherited member", KEYED,
     "  return Object.hasOwn(record, key) ? record[key] : undefined;",
     "  return record[key];", TKEYED),
    ("K2-entry-unchecked", "AC-9", "entry() reading a key the table does not own", KEYED,
     "  if (!Object.hasOwn(table, key)) throw",
     "  if (false) throw", TKEYED),
    ("K3-put-assigns", "AC-9", "put() by assignment, which runs __proto__'s setter", KEYED,
     "  Object.defineProperty(record, key, { value, writable: true, enumerable: true, configurable: true });",
     "  record[key] = value;", TKEYED),
    ("K4-at-any-number", "AC-9", "at() taking an index that is not a whole number", KEYED,
     "  return Number.isInteger(index) && index >= 0 ? list.at(index) : undefined;",
     "  return index >= 0 ? list.at(index) : undefined;", TKEYED),
    ("K5-at-negative", "AC-9", "at() taking a negative index from the end", KEYED,
     "  return Number.isInteger(index) && index >= 0 ? list.at(index) : undefined;",
     "  return Number.isInteger(index) ? list.at(index) : undefined;", TKEYED),
    # The bounded reader's open (review N3)
    ("N3-1-follows-links", "PEX-REQ-003", "a result file read through a link to content outside out/", PUBLISH,
     "constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK",
     "constants.O_RDONLY | constants.O_NONBLOCK", T003),
    ("N3-2-no-fstat", "PEX-REQ-003", "something that is not a regular file read once opened", PUBLISH,
     "    if (!(await handle.stat()).isFile()) return 'not-a-file';",
     "    void handle.stat;", T003),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x0j4-12-mutants-"))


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
        "title": "syzygy-x0j4.12 rule-6 mutants: the placement guard refusing every key not written as a literal, the keyed helpers, and the bounded reader's open (N3)",
        "bead": "syzygy-x0j4.12",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-12/tools/run_mutants.py",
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
