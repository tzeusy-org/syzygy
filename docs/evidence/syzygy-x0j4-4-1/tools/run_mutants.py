#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.4.1 (polaris-explanation 0.2.0, M1-A): one mutant per
falsifier of PEX-REQ-001, PEX-REQ-005's output-directory limb and PEX-REQ-052's minimal
record, one for the Unknown rendering of AC-5, one per rule of the placement guard (AC-9), and
one per finding of the PR #1202 review at 7fa95734a that a test now pins (R1, R2, R6, R7 and items
4, 5 and 6).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one
file, runs the conformance file that owns the predicate, records the outcome and restores
the file byte for byte. A mutant whose run reports zero tests counts as survived. The
unmutated selection runs twice first, and both runs must agree test by test (AC-6).

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-4-1/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]

T001 = ("integration", "apps/syzygy/src/explain/pex-req-001.test.ts")
T005 = ("integration", "apps/syzygy/src/explain/pex-req-005.test.ts")
T052 = ("integration", "apps/syzygy/src/explain/pex-req-052.test.ts")
TGUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")
TCMD = ("unit", "apps/syzygy/src/explain/command.test.ts")
TRUN = ("integration", "apps/syzygy/src/explain/command-run.test.ts")

CMD = "apps/syzygy/src/explain/command.ts"
GIT = "apps/syzygy/src/explain/git-source.ts"
OUTDIR = "apps/syzygy/src/explain/output-directory.ts"
PREP = "packages/polaris-explanation/src/source-preparation.ts"
SHELL = "packages/polaris-explanation/src/shell-pages.ts"
RECORD = "packages/polaris-explanation/src/run-record.ts"

MUTANTS = [
    # PEX-REQ-001
    ("001-F1-other-commit", "PEX-REQ-001", "a recorded commit other than the requested one", CMD,
     "const pin = await resolvePin(inputs.repo, inputs.revision);",
     "const pin = await resolvePin(inputs.repo, 'HEAD');", T001),
    ("001-F2-later-commit-content", "PEX-REQ-001", "content from the later commit in an admitted digest", GIT,
     "['ls-tree', '-r', '-z', '--full-tree', commit]",
     "['ls-tree', '-r', '-z', '--full-tree', 'HEAD']", T001),
    ("001-F3-admitted-digest-differs", "PEX-REQ-001", "an admitted digest that differs", PREP,
     "if (decision.admit) admitted.push({ path: file.path, sha256: digest });",
     "if (decision.admit) admitted.push({ path: file.path, sha256: sha256(file.bytes.subarray(1)) });", T001),
    ("001-F4-excluded-missing", "PEX-REQ-001", "an excluded item missing from the record", CMD,
     "excluded: prepared.excluded });",
     "excluded: prepared.excluded.slice(1) });", T001),
    ("001-F5-excluded-by-content", "PEX-REQ-001", "an excluded item present by content", PREP,
     "else excluded.push({ path: file.path, sha256: digest, policy: screen.policyIdentity, class: decision.class });",
     "else excluded.push({ path: file.path, sha256: digest, policy: screen.policyIdentity, class: decision.class, content: new TextDecoder().decode(file.bytes) } as ExcludedFile);",
     T001),
    ("001-F6-class-outside-three", "PEX-REQ-001", "an excluded item classed outside the three", PREP,
     "return { admit: false, class: withheldAs as WithholdingClass };",
     "return { admit: false, class: 'withheld' as WithholdingClass };", T001),
    ("001-F7-absent-from-site-counts", "PEX-REQ-001", "an excluded item absent from the site's counts", SHELL,
     "const counts = isUnknown(record.excluded) ? undefined : exclusionCounts(record.excluded);",
     "const counts = isUnknown(record.excluded) ? undefined : exclusionCounts([]);", T001),
    ("001-AC5-unread-counts-zero", "PEX-REQ-001", "AC-5: counts the run never established rendered as zero, not Unknown", SHELL,
     "const cell = counts === undefined ? unknownText(record.excluded as Unknown) : String(counts[name]);",
     "const cell = counts === undefined ? '0' : String(counts[name]);", T001),
    # PEX-REQ-005, the output-directory limb
    ("005-G1-inside-repository-starts", "PEX-REQ-005", "a run that starts with its output directory inside a repository", OUTDIR,
     "if (dotGit !== 'absent') return current;",
     "if (false) return current;", T005),
    ("005-G2-not-empty-starts", "PEX-REQ-005", "a run that starts with its output directory not empty", OUTDIR,
     "if (entries.length > 0) return",
     "if (entries.length > 1) return", T005),
    ("005-G3-refused-start-leaves-a-file", "PEX-REQ-005", "a refused start that leaves a file or a run record", CMD,
     "  const verdict = judgeOutputDirectory(inputs.out);\n",
     "  await mkdir(inputs.out).catch(() => undefined);\n  const verdict = judgeOutputDirectory(inputs.out);\n", T005),
    ("005-G4-file-outside-output", "PEX-REQ-005", "a file created in the scratch area outside the output directory", CMD,
     "  const recordDigest = digest(await readFile(recordFile));\n",
     "  const recordDigest = digest(await readFile(recordFile));\n  await writeFile(`${out}.digest`, recordDigest);\n", T005),
    ("005-R1-bare-repository-starts", "PEX-REQ-005", "a run that starts with its output directory inside a bare repository (review R1)", OUTDIR,
     "  return (objects === 'directory' && refs === 'directory') || commondir === 'file';",
     "  return false;", T005),
    ("005-G5-uncreatable-output-throws", "PEX-REQ-005", "an output directory that cannot be created escapes the refusal as an uncaught failure (review item 5)", CMD,
     "      await mkdir(out);\n    } catch (cause) {\n",
     "      await mkdir(out);\n    } catch (cause) {\n      throw cause;\n", TRUN),
    # The production composition root and the git boundary of the command
    ("cmd-R2-production-admits-all", "PEX-REQ-001", "the production dependencies admit every file with no screening policy (review R2)", CMD,
     "    loadScreeningPolicy: async () => ({\n      unreadable:",
     "    loadScreeningPolicy: async () => ({ screen: { policyIdentity: 'admit-all', decide: () => ({ admit: true }) } }),\n    unused: async () => ({\n      unreadable:",
     TCMD),
    ("cmd-P1-clone-path-published", "PEX-REQ-001", "the recorded and published reason of an unresolvable pin names the clone's path (review item 6)", GIT,
     "does not resolve to exactly one commit in the clone`;",
     "does not resolve to exactly one commit in ${clone}`;", TRUN),
    ("cmd-E1-operator-git-config-read", "PEX-REQ-001", "the command's git reads the operator's global configuration and HOME, as at 7fa95734a (review item 4)", GIT,
     "    ...(inherited === undefined ? {} : { PATH: inherited }),\n    LC_ALL: 'C',\n    GIT_CONFIG_NOSYSTEM: '1',\n    GIT_CONFIG_GLOBAL: '/dev/null',\n",
     "    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),\n    LC_ALL: 'C',\n",
     TRUN),
    # PEX-REQ-052, the minimal record
    ("052-H1-missing-item", "PEX-REQ-052", "a missing item", RECORD,
     "    assessments: record.assessments,\n",
     "", T052),
    ("052-H2-recorded-digest-differs", "PEX-REQ-052", "a recorded digest that differs from the file's", CMD,
     "pages[name] = digest(await readFile(path.join(site, name)));",
     "pages[name] = digest(Buffer.from(name));", T052),
    ("052-H3-printed-digest-differs", "PEX-REQ-052", "a printed digest that differs from the file's", CMD,
     "  const recordDigest = digest(await readFile(recordFile));\n",
     "  const recordDigest = digest(Buffer.from(serializeRunRecord(closed)));\n", T052),
    ("052-H4-interrupted-shows-stop", "PEX-REQ-052", "an interrupted run whose record shows a stop reason", RECORD,
     "    keptCandidate: null,\n  };\n}",
     "    keptCandidate: null,\n    stop: { reason: 'recipe defect', detail: 'stopped early', instant: input.started },\n  };\n}", T052),
    ("052-H5-interrupted-not-incomplete", "PEX-REQ-052", "an interrupted run whose record does not read as incomplete", RECORD,
     "    state: 'incomplete',\n",
     "    state: 'stopped',\n", T052),
    # AC-9, the placement guard
    ("guard-K1-core-imports-a-module", "AC-9", "the core imports a module other than @syzygy/support", "packages/polaris-explanation/src/vocabulary.ts",
     "// The closed vocabularies a run records,",
     "import 'node:fs';\n// The closed vocabularies a run records,", TGUARD),
    ("guard-K2-core-reads-the-clock", "AC-9", "the core reads the clock", "packages/polaris-explanation/src/stop.ts",
     "export function stopWithoutLoop(",
     "export const stamp = (): number => Date.now();\nexport function stopWithoutLoop(", TGUARD),
    ("guard-K3-another-module-imports-the-core", "AC-9", "a module other than the command imports the core", "packages/cap1-daemon/src/index.ts",
     None, "\nexport { STOP_REASONS as PEX_STOP_REASONS } from '@syzygy/polaris-explanation';\n", TGUARD),
    ("guard-K4-dispatcher-imports-statically", "AC-9", "the dispatcher imports an entry statically", "apps/syzygy/src/main.ts",
     "const [first] = process.argv.slice(2);",
     "import './daemon.js';\nconst [first] = process.argv.slice(2);", TGUARD),
    ("guard-K5-command-reaches-daemon", "AC-9", "the command reaches the daemon entry", CMD,
     "import { isArgvFault, readArgv } from '../argv.js';",
     "import { isArgvFault, readArgv } from '../argv.js';\nimport '../daemon.js';", TGUARD),
    ("guard-K6-daemon-reaches-command", "AC-9", "the daemon entry reaches the command", "apps/syzygy/src/daemon.ts",
     "import { resolvePathIntent } from './path-intent.js';",
     "import { resolvePathIntent } from './path-intent.js';\nimport './explain/output-directory.js';", TGUARD),
    ("guard-R6-core-reaches-global", "AC-9", "the core reaches the process through `global` (review R6)", "packages/polaris-explanation/src/stop.ts",
     "export function stopWithoutLoop(",
     "export const leak = () => (global as unknown as Record<string, unknown>)['pro' + 'cess'];\nexport function stopWithoutLoop(", TGUARD),
    ("guard-R7-core-reads-import-meta", "AC-9", "the core reads `import.meta` (review R7)", "packages/polaris-explanation/src/stop.ts",
     "export function stopWithoutLoop(",
     "export const where = (): string => import.meta.url;\nexport function stopWithoutLoop(", TGUARD),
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
        "title": "syzygy-x0j4.4.1 rule-6 mutants: PEX-REQ-001, PEX-REQ-005 (output-directory limb), PEX-REQ-052 (minimal record), AC-5, the AC-9 placement guard and the PR #1202 review findings",
        "bead": "syzygy-x0j4.4.1",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-4-1/tools/run_mutants.py",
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
