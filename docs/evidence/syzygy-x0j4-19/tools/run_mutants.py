#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.19: a session's confinement rests on more than the tool's flags. One mutant per falsifier of
the version gate (a session starts only on a tool version whose confinement was proven), the attempt's own TMPDIR under the
output directory, and the stop's audit of the site (a file nobody published stops the run recipe defect), each observed
through the test file that states the property: the real launcher's integration file or the audit's unit file.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test (AC-6). Each run gets its own TMPDIR under a directory this run made;
set MUTANT_TMP_ROOT to a short directory (about 35 bytes or fewer), since the integration tier refuses a TMPDIR over 52 bytes.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-19/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits.
"""

from __future__ import annotations

import argparse
import hashlib
import shutil
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]

TRUNNER = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
TAUDIT = ("unit", "apps/syzygy/src/explain/site-audit.test.ts")
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
AUDIT = "apps/syzygy/src/explain/site-audit.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"
PUBLISH = "apps/syzygy/src/explain/publish-step.ts"

MUTANTS = [
    # The version gate: any version accepted; an Unknown one accepted; the preflight not asked; the start's own check gone;
    # the remedy left out of the stop.
    ("V1-any-version-proven", "PEX-REQ-005", "a session starts on a tool version not proven", RUNNER,
     "const entry = number !== undefined && Object.hasOwn(tool.proven, number) ? tool.proven[number] : undefined;",
     "const entry = number !== undefined ? (tool.proven[number] ?? Object.values(tool.proven)[0]) : undefined;", TRUNNER),
    ("V2-unknown-version-proven", "PEX-REQ-005", "a session starts on a tool whose version is not known", RUNNER,
     "  if (isUnknown(version)) return `the session tool", "  if (isUnknown(version)) return undefined;\n  if (isUnknown(version)) return `the session tool", TRUNNER),
    ("V3-no-preflight", "PEX-REQ-051", "an unproven version does not stop the run evidence or access blocked before anything is built or sent", RUNNER,
     "  const refused = await launcher.preflight?.();", "  const refused = undefined as string | undefined;", TRUNNER),
    ("V4-start-unguarded", "PEX-REQ-005", "a start asked for without the preflight runs on an unproven version", RUNNER,
     "      if (unproven !== undefined) {", "      if (false) {", TRUNNER),
    ("V5-no-remedy", "PEX-REQ-051", "the stop does not say how a version is re-proven", RUNNER,
     " re-proven (${REPROVE}) and added", " re-proven and added", TRUNNER),
    # The attempt's own temporary directory: TMPDIR not given; the directory not removed.
    ("V6-no-tmpdir", "PEX-REQ-005", "the tool's temporary files go to the system's temporary directory", RUNNER,
     "ran = await runProcess(tool, options, request, { ...environment, TMPDIR: temporary });", "ran = await runProcess(tool, options, request, environment);", TRUNNER),
    ("V7-tmpdir-kept", "PEX-REQ-005", "the attempt's temporary directory is left behind", RUNNER,
     "      } finally {\n        await rm(temporary, { recursive: true, force: true });\n      }", "      } finally {\n      }", TRUNNER),
    # The audit: an extra entry, a changed file, a missing file, an empty directory, a directory at a shell page not found;
    # the precedence of the stops above recipe defect lost.
    ("S1-extra-not-foreign", "PEX-REQ-051", "a file nobody wrote is published", AUDIT,
     "        foreign.add(name);\n      }\n    };\n    await walk('');", "      }\n    };\n    await walk('');", TAUDIT),
    ("S2-digest-not-compared", "PEX-REQ-051", "a written file whose bytes changed is published", AUDIT,
     "          if (found !== undefined && found === written[name]) {", "          if (true) {", TAUDIT),
    ("S3-missing-not-foreign", "PEX-REQ-051", "a written file that is gone is not named", AUDIT,
     "  for (const name of Object.keys(written)) if (!Object.hasOwn(pages, name)) foreign.add(name);\n", "", TAUDIT),
    ("S4-any-directory-allowed", "PEX-REQ-051", "a directory nobody made is not named", AUDIT,
     "          if (!directories.has(name)) foreign.add(name);\n", "", TAUDIT),
    ("S5-shell-path-unjudged", "PEX-REQ-051", "a directory standing at a shell page is not named", AUDIT,
     "        if (stats.isDirectory()) {\n          if (!directories.has(name))",
     "        if (rewritten.includes(name)) continue;\n        if (stats.isDirectory()) {\n          if (!directories.has(name))", TAUDIT),
    ("S6-precedence-lost", "PEX-REQ-051", "a blocked or exhausted run is recorded recipe defect", AUDIT,
     "  if (stop.reason === 'evidence or access blocked' || stop.reason === 'budget exhausted') return",
     "  if (false) return", TAUDIT),
    # The wiring: the audit's stop not used; foreign files kept in the manifest and record; publication failing on a planted file.
    ("S7-stop-not-audited", "PEX-REQ-051", "a run whose site holds a planted file stops as if it did not", COMMAND,
     "  const final = auditedStop(stop, audited.foreign);", "  const final = stop;", TRUNNER),
    ("S8-foreign-kept", "PEX-REQ-051", "a planted file is listed in the manifest and the record", COMMAND,
     "  const pages: Record<string, string> = { ...audited.pages, ...shell };",
     "  const pages: Record<string, string> = { ...audited.pages, ...shell, ...Object.fromEntries(audited.foreign.map((name) => [name, 'x'])) };", TRUNNER),
    ("S9-planted-file-throws", "PEX-REQ-052", "a file planted where publication writes ends the run with no stop recorded", PUBLISH,
     "      if (!isPathConflict(cause)) throw cause;", "      throw cause;", TRUNNER),
    # Review of #1223. N1: the version matched as a prefix. N2: a planted TMPDIR throws. N3 (the review's X1): the TMPDIR
    # removed only when the start returns.
    ("V8-version-prefix", "PEX-REQ-005", "a pre-release or build of a proven version is taken as proven", RUNNER,
     "/^(\\d+\\.\\d+\\.\\d+)(?: |$)/u", "/^(\\d+\\.\\d+\\.\\d+)/u", TRUNNER),
    ("V11-options-not-compared", "PEX-REQ-005", "a proven version starts with options other than the ones proven", RUNNER,
     "  if (entry.options !== options) {", "  if (false) {", TRUNNER),
    ("V12-proof-not-at-the-options", "PEX-REQ-005", "a version is listed with a proof run at other options", RUNNER,
     "proof: 'docs/evidence/syzygy-x0j4-19/confinement-2026-12-09-r2/2.1.340/CONFINEMENT-RECORD.json'",
     "proof: 'docs/evidence/syzygy-x0j4-19/confinement-2026-12-09/CONFINEMENT-RECORD.json'", TRUNNER),
    ("V9-planted-tmpdir-throws", "PEX-REQ-052", "something standing where the TMPDIR goes throws out of the attempt", RUNNER,
     "      try {\n        await mkdir(temporary);\n      } catch (cause) {",
     "      await mkdir(temporary);\n      try {\n      } catch (cause) {", TRUNNER),
    ("V10-tmpdir-removed-only-on-return", "PEX-REQ-005", "a start that throws leaves the attempt's temporary directory", RUNNER,
     "      } finally {\n        await rm(temporary, { recursive: true, force: true });\n      }",
     "      } finally {\n      }\n      await rm(temporary, { recursive: true, force: true });", TRUNNER),
    # Review S1: the audit's walk follows links; a read error not foreign; the real-directory check follows links; publication,
    # the shell pages or the coach's packet written or read through a link.
    ("L1-audit-follows-links", "PEX-REQ-051", "the audit walks through a link as if it were the directory it points to", AUDIT,
     "        try {\n          stats = await lstat(file);", "        try {\n          stats = await (await import('node:fs/promises')).stat(file);", TAUDIT),
    ("L2-unreadable-not-foreign", "PEX-REQ-051", "a directory the audit cannot read is passed over", AUDIT,
     "        foreign.add(relative === '' ? '.' : relative);\n        return;", "        return;", TAUDIT),
    ("L3-real-directory-follows-links", "PEX-REQ-051", "a link to a directory passes as a real directory", AUDIT,
     "      stats = await lstat(at);\n    } catch", "      stats = await (await import('node:fs/promises')).stat(at);\n    } catch", TAUDIT),
    ("L4-publication-through-links", "PEX-REQ-051", "publication writes through a link below the output directory", PUBLISH,
     "    if (!(await realDirectoryUnder(input.out, path.dirname(target), true))) continue;",
     "    await (await import('node:fs/promises')).mkdir(path.dirname(target), { recursive: true });", TRUNNER),
    ("L5-shell-pages-through-links", "PEX-REQ-051", "the shell pages are written through a link in place of the site", COMMAND,
     "  if (!(await realDirectoryUnder(path.dirname(site), site, true))) return {};\n", "", TRUNNER),
    ("L6-coach-reads-through-links", "PEX-REQ-051", "the coach's packet reads through a link in the site", AUDIT,
     "      if (entry.isDirectory()) {\n        await walk(name);", "      if (entry.isDirectory() || entry.isSymbolicLink()) {\n        await walk(name);", TAUDIT),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


# Short: the e2e capture tests start Chrome under the run's TMPDIR, below about 83 bytes of the test runner's and the test's own
# directories, and its socket's path may not pass 107 bytes. So the root is MUTANT_TMP_ROOT when given, else the system's
# temporary directory, and each run's TMPDIR under it is a counter.
RUN_ROOT = Path(tempfile.mkdtemp(prefix="m19-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
        "title": "syzygy-x0j4.19 rule-6 mutants: the session tool's version gate, the attempt's own TMPDIR, and the stop's audit of the site",
        "bead": "syzygy-x0j4.19",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-19/tools/run_mutants.py",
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
    try:
        status = main()
    finally:
        shutil.rmtree(RUN_ROOT, ignore_errors=True)
    sys.exit(status)
