#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.22, the #1215 review's S1 to S3 and the #1226 review's corrections: the keyed helpers refuse
reflective names, keys that are not strings, and foreign targets (namespaces and the global object among them), and the placement
guard holds them (S1, #1226 S1 and N1); the result readers read only the file their walk saw, by device and inode and by the
kernel's path for the open file (S2, #1226 S2 and N4); the link check and admission handle names every object inherits (S3, the
pre-#1215 lookups restored). One mutant per way each could be lost, each observed through the test file that pins it. The first
record (mutants-2026-12-09.json) ran this tool as of 50f3be1c2; the second (mutants-r2-2026-12-09.json) runs it as amended for
the #1226 review.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test (AC-6). Each run gets its own TMPDIR under a directory this run made.
Adapted from docs/evidence/syzygy-x0j4-5-1/tools/run_mutants.py.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-22/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits. The integration tier refuses a TMPDIR longer
than 52 bytes, and each run's TMPDIR is <TMPDIR>/x22-XXXXXXXX/tmpXXXXXXXX, so run it with a TMPDIR of about 27 bytes or fewer
(this record: TMPDIR=/tmp/claude-999/m); a longer one makes every run report zero tests, which reads as survived.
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

KEYED_TEST = ("unit", "packages/polaris-explanation/src/keyed.test.ts")
GUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")
RACE = ("integration", "apps/syzygy/src/explain/read-identity.test.ts")
T021 = ("integration", "apps/syzygy/src/explain/pex-req-021.test.ts")
KEYED = "packages/polaris-explanation/src/keyed.ts"
LINKS = "packages/polaris-explanation/src/links.ts"
ADMISSION = "packages/polaris-explanation/src/admission.ts"
PUBLISH = "apps/syzygy/src/explain/publish-step.ts"
EGRESS = "apps/syzygy/src/explain/egress.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"

MUTANTS = [
    # The #1215 review's S1, as the #1226 corrections left keyed.ts (K1 to K6 and G1 to G3 re-run on the new bytes).
    ("K1-own-reads-reflective", "S1", "own() returns what a record holds under a reflective name (String's prototype)", KEYED,
     "  return usable(key) && Object.hasOwn(record, key) ? record[key] : undefined;",
     "  return Object.hasOwn(record, key) ? record[key] : undefined;", KEYED_TEST),
    ("K2-entry-reads-reflective", "S1", "entry() returns a table's member under a reflective name", KEYED,
     "  if (!usable(key) || !Object.hasOwn(table, key)) throw", "  if (!Object.hasOwn(table, key)) throw", KEYED_TEST),
    ("K3-put-writes-reflective", "S1", "put() writes under a reflective name", KEYED,
     "  if (!usable(key)) throw new Error(`no member may be written", "  if (false) throw new Error(`no member may be written", KEYED_TEST),
    ("K4-put-any-prototype", "S1", "put() writes on an instance of a class (a Map, a list)", KEYED,
     "  if ((prototype !== PLAIN && prototype !== null) || Object.hasOwn(record, 'constructor') || Object.getOwnPropertySymbols(record).length > 0) {",
     "  if (Object.hasOwn(record, 'constructor') || Object.getOwnPropertySymbols(record).length > 0) {", KEYED_TEST),
    ("K5-put-builtin-prototype", "S1", "put() writes on a record that owns a constructor (Object.prototype, a parsed record)", KEYED,
     "  if ((prototype !== PLAIN && prototype !== null) || Object.hasOwn(record, 'constructor') || Object.getOwnPropertySymbols(record).length > 0) {",
     "  if ((prototype !== PLAIN && prototype !== null) || Object.getOwnPropertySymbols(record).length > 0) {", KEYED_TEST),
    ("K6-list-drops-prototype", "S1", "the reflective list no longer names prototype", KEYED,
     "  'constructor', 'prototype', '__proto__',", "  'constructor', '__proto__',", KEYED_TEST),
    ("G1-literal-reflective-call", "S1", "a core module calls own() with the literal key constructor", LINKS,
     "import { own } from './keyed.js';\n",
     "import { own } from './keyed.js';\nexport const leak = (record: Record<string, unknown>): unknown => own(record, 'constructor');\n", GUARD),
    ("G2-prototype-read-elsewhere", "S1", "a core module other than keyed.ts reads a prototype", LINKS,
     "import { own } from './keyed.js';\n", "import { own } from './keyed.js';\nexport const leak = (value: object): unknown => Object.getPrototypeOf(value);\n", GUARD),
    ("G3-keyed-edited", "S1", "keyed.ts changes without the guard's digest changing", KEYED,
     "/** The prototype of a plain object, read from a new one rather than named. */",
     "/** The prototype of a plain object. */", GUARD),
    # The #1226 review's S1: a key that is not a string, converted more than once; and N1: a namespace or the global object.
    ("K7-key-converted", "S1-1226", "the helpers take a key that is not a string and convert it, as before the #1226 corrections", KEYED,
     "const usable = (key: unknown): key is string => typeof key === 'string' && !REFLECTIVE.has(key);",
     "const usable = (key: unknown): key is string => !REFLECTIVE.has(String(key));", KEYED_TEST),
    ("K8-entry-takes-non-string", "S1-1226", "entry() lets a key that is not a string reach its table check", KEYED,
     "  if (typeof key !== 'string') throw new Error('a key must be a string');\n  if (!usable(key) || !Object.hasOwn(table, key))",
     "  if (!usable(key) || !Object.hasOwn(table, key))", KEYED_TEST),
    ("K9-put-takes-non-string", "S1-1226", "put() lets a key that is not a string reach its name check", KEYED,
     "  if (typeof key !== 'string') throw new Error('a key must be a string');\n  if (!usable(key)) throw",
     "  if (!usable(key)) throw", KEYED_TEST),
    ("K10-put-namespace", "N1-1226", "put() writes on a namespace or the global object (JSON, Math, Reflect, Atomics, Intl, globalThis)", KEYED,
     " || Object.getOwnPropertySymbols(record).length > 0) {", ") {", KEYED_TEST),
    ("G4-symbols-read-elsewhere", "N1-1226", "a core module other than keyed.ts reads an object's symbols", LINKS,
     "import { own } from './keyed.js';\n", "import { own } from './keyed.js';\nexport const leak = (value: object): unknown => Object.getOwnPropertySymbols(value);\n", GUARD),
    # The #1215 review's S2 (R1 to R4, re-run on the new bytes), and the #1226 review's S2 and N4 (R5 to R7).
    ("R1-identity-unchecked", "S2", "readBounded reads a file other than the one the walk saw, by device or inode", PUBLISH,
     "    if (seen !== undefined && (opened.dev !== seen.dev || opened.ino !== seen.ino)) return 'not-a-file';\n", "", RACE),
    ("R2-author-passes-nothing", "S2", "the stand-in author's result reader passes nothing to compare", PUBLISH,
     "await readBounded(path.join(directory, entry), left, { dev: stats.dev, ino: stats.ino, real: path.join(anchor, ...entry.split('/')) });",
     "await readBounded(path.join(directory, entry), left);", RACE),
    ("R3-intake-passes-nothing", "S2", "the intake of an attempt's out/ passes nothing to compare", EGRESS,
     "left, seen.files.get(entry.path)) : undefined;", "left) : undefined;", RACE),
    ("R4-coach-passes-nothing", "S2", "the stand-in coach's assessment reader passes nothing to compare", COMMAND,
     "readBounded(file, ASSESSMENT_LIMIT, { dev: stats.dev, ino: stats.ino, real: path.join(anchor, 'out', ASSESSMENT_FILE) });",
     "readBounded(file, ASSESSMENT_LIMIT);", RACE),
    ("R5-path-unchecked", "S2-1226", "readBounded reads an open file the kernel names by another path than the walk meant", PUBLISH,
     "    if (seen !== undefined && (await openedAt(handle.fd)) !== seen.real) return 'not-a-file';\n", "", RACE),
    ("R6-dev-unchecked", "N4-1226", "readBounded compares the inode alone (the #1226 review's X2)", PUBLISH,
     "(opened.dev !== seen.dev || opened.ino !== seen.ino)", "(opened.ino !== seen.ino)", RACE),
    ("R7-ino-unchecked", "N4-1226", "readBounded compares the device alone", PUBLISH,
     "(opened.dev !== seen.dev || opened.ino !== seen.ino)", "(opened.dev !== seen.dev)", RACE),
    # The #1215 review's S3: the pre-#1215 lookups restored.
    ("S1-link-plain-index", "S3", "the link check looks a target up by plain index, as before #1215", LINKS,
     "own(files, target) === undefined", "files[target] === undefined", T021),
    ("S2-parent-plain-index", "S3", "admission looks an element's required parent up by plain index, as before #1215", ADMISSION,
     "own(REQUIRED_PARENT, child.name)", "(REQUIRED_PARENT as Record<string, ReadonlySet<string>>)[child.name]", T021),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x22-"))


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
        "title": "syzygy-x0j4.22 rule-6 mutants: reflective names, keys that are not strings and foreign targets in the keyed helpers, the result readers' file identity and path, and inherited names in the link check and admission (the #1215 review S1 to S3; the #1226 review S1, S2, N1 and N4)",
        "bead": "syzygy-x0j4.22",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-22/tools/run_mutants.py",
        "toolSha256": sha256(Path(__file__).read_bytes()),
        "earlier": "docs/evidence/syzygy-x0j4-22/mutants-2026-12-09.json ran this tool as of 50f3be1c28928abc7ca6fa301e6251e968638eb1 (15 mutants, before the #1226 review); it stays, bound to that commit",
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
