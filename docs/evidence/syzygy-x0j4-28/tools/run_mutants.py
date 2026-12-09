#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.28: the real session runs inside a bubblewrap namespace, and fails closed without one. One
mutant per falsifier of the namespace's flags (what is writable, the process tree, the session, user namespaces, its lifetime),
of the check before each attempt (bwrap missing, refusing, idle or not confining; the check's scratch directory), of the gate's
namespace digest, of the start itself (unwrapped, or without a preflight), each observed through the real launcher's
integration file; and of the plain report of an authentication failure, through that file and the result reader's unit file.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made; set
MUTANT_TMP_ROOT to a short directory (about 35 bytes or fewer), since the integration tier refuses a TMPDIR over 52 bytes.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-28/tools/run_mutants.py --out <record.json>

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
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
SESSION = "packages/polaris-explanation/src/session.ts"
TSESSION = ("unit", "packages/polaris-explanation/src/session.test.ts")

MUTANTS = [
    # The namespace's flags.
    ("N1-root-writable", "PEX-REQ-005", "the session can write anywhere its user can", RUNNER,
     "    '--ro-bind', '/', '/',", "    '--bind', '/', '/',", TRUNNER),
    ("N2-temporary-not-bound", "PEX-REQ-005", "the attempt's TMPDIR is not writable in the namespace", RUNNER,
     "    ...bind(places.temporary),\n", "", TRUNNER),
    ("N3-state-not-bound", "PEX-REQ-005", "a state path the tool names is not writable in the namespace", RUNNER,
     "    ...state.flatMap(bind),\n", "", TRUNNER),
    ("N4-shared-process-tree", "PEX-REQ-005", "the session shares the host's process tree", RUNNER,
     "'--disable-userns', '--unshare-pid', ", "'--disable-userns', ", TRUNNER),
    ("N5-outlives-the-command", "PEX-REQ-005", "the namespace outlives the process the command signals", RUNNER,
     "    '--die-with-parent', '--new-session',", "    '--new-session',", TRUNNER),
    ("N6-shared-session", "PEX-REQ-005", "the session shares the command's session", RUNNER,
     "    '--die-with-parent', '--new-session',", "    '--die-with-parent',", TRUNNER),
    ("N7-user-namespace-allowed", "PEX-REQ-005", "the session can make a user namespace of its own", RUNNER,
     "'--unshare-user', '--disable-userns', ", "'--unshare-user', ", TRUNNER),
    # The start.
    ("N8-start-unwrapped", "PEX-REQ-005", "the tool is started without its namespace", RUNNER,
     "    const child = spawn(tool.namespace.command, args, {",
     "    const child = spawn(args[args.indexOf('--') + 1]!, args.slice(args.indexOf('--') + 2), {", TRUNNER),
    ("N9-start-without-preflight", "PEX-REQ-005", "a start no preflight checked runs on a proven version", RUNNER,
     "      const version = checked ?? unknownBecause('no preflight checked the namespace and the version before this start');",
     "      const version = checked ?? Object.keys(tool.proven)[0]!;", TRUNNER),
    ("N10-namespace-not-recorded", "PEX-REQ-052", "the attempt does not record the namespace it ran in", RUNNER,
     "        namespace: recordedNamespace(tool.namespace),", "        namespace: [],", TRUNNER),
    ("N11-version-asked-outside", "PEX-REQ-005", "the tool's version is asked outside the namespace", RUNNER,
     "    const asked = await runToEnd(namespace.command, [...namespaceArguments(namespace, places), tool.command, ...tool.versionOptions], environment);",
     "    const asked = await runToEnd(tool.command, tool.versionOptions, environment);", TRUNNER),
    # The check before each attempt.
    ("C1-refusal-ignored", "PEX-REQ-051", "a namespace that cannot be set up does not stop the run", RUNNER,
     "      if ('refused' in checking) return checking.refused;", "      if ('refused' in checking) return undefined;", TRUNNER),
    ("C2-exit-not-judged", "PEX-REQ-051", "a bwrap that exits non-zero passes the check", RUNNER,
     "    if (probe.code !== 0) return cannot(", "    if (false) return cannot(", TRUNNER),
    ("C3-inside-not-judged", "PEX-REQ-051", "a bwrap that runs nothing passes the check", RUNNER,
     "      if (!(await present(file))) return cannot(", "      if (false) return cannot(", TRUNNER),
    ("C4-outside-not-judged", "PEX-REQ-051", "a bwrap that does not confine a write passes the check", RUNNER,
     "    if (await present(outside)) {", "    if (false) {", TRUNNER),
    ("C5-start-fault-not-judged", "PEX-REQ-051", "a bwrap that cannot be started passes the check", RUNNER,
     "    if (probe.fault !== undefined) return cannot(`it could not be started (${probe.fault})`);", "", TRUNNER),
    ("C6-check-left-behind", "PEX-REQ-005", "the check's scratch directory is left in the output directory", RUNNER,
     "  } finally {\n    await rm(root, { recursive: true, force: true });\n  }", "  } finally {\n  }", TRUNNER),
    ("C7-planted-check-removed", "PEX-REQ-005", "something standing where the check goes is removed and used", RUNNER,
     "    await mkdir(root);\n  } catch (cause) {", "    await rm(root, { recursive: true, force: true });\n    await mkdir(root);\n  } catch (cause) {", TRUNNER),
    # The gate.
    ("G1-namespace-not-compared", "PEX-REQ-005", "a proven version runs in a namespace other than the one proven", RUNNER,
     "  if (entry.namespace !== namespace) {", "  if (false) {", TRUNNER),
    # An authentication failure is reported plainly (the lead's condition 2 on the read-only HOME).
    ("A1-login-folded-into-tool-error", "PEX-REQ-051", "a stale login stops nothing and reads as a bare tool error", RUNNER,
     "    if (authentication !== undefined) return {", "    if (false) return {", TRUNNER),
    ("A2-login-text-not-read", "PEX-REQ-051", "an errored result naming an expired login is not told apart", SESSION,
     "  if (value['is_error'] === true && typeof text === 'string' && AUTHENTICATION_TEXT.test(text)) {", "  if (false) {", TSESSION),
    ("A3-http-401-not-named", "PEX-REQ-051", "a provider's HTTP 401 is a bare refusal, its login not named", SESSION,
     "  if (value['api_error_status'] === 401) {", "  if (false) {", TSESSION),
    # The #1229 review's corrections: its R2, R3 and R4, and the bwrap version check (N6).
    ("R2-start-does-not-spend-the-check", "PEX-REQ-005", "one passed preflight allows a second start", RUNNER,
     "      checked = undefined;\n      const options = tool.options(", "      const options = tool.options(", TRUNNER),
    ("R3-refused-preflight-keeps-the-last-pass", "PEX-REQ-005", "a start after a refused preflight uses an earlier pass", RUNNER,
     "    async preflight(output) {\n      checked = undefined;\n", "    async preflight(output) {\n", TRUNNER),
    ("R4-credential-term-dropped", "PEX-REQ-051", "a login problem named only as credentials reads as a bare tool error", SESSION,
     "|token (?:has )?expired|credential/iu", "|token (?:has )?expired/iu", TSESSION),
    ("V1-bwrap-version-not-compared", "PEX-REQ-005", "a bubblewrap other than the one the proofs ran sets up the namespace", RUNNER,
     "    if (asked.code !== 0 || line !== namespace.version) {", "    if (false) {", TRUNNER),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


# Short: the e2e capture tests start Chrome under the run's TMPDIR, below about 83 bytes of the test runner's and the test's own
# directories, and its socket's path may not pass 107 bytes. So the root is MUTANT_TMP_ROOT when given, else the system's
# temporary directory, and each run's TMPDIR under it is a counter.
RUN_ROOT = Path(tempfile.mkdtemp(prefix="m28-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
        "title": "syzygy-x0j4.28 rule-6 mutants: the session tool's bubblewrap namespace, the check before each attempt, and the gate's namespace digest",
        "bead": "syzygy-x0j4.28",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-28/tools/run_mutants.py",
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
