#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.10 (polaris-explanation 0.2.10, task 1.19): PEX-REQ-003's author's view. One mutant per
falsifier of the clone check (`viewOfClone`: the pin, the git directory, the symbolic link, the walk against the pinned blobs),
of the namespace's read-only bind with `.git` hidden, of the checks before and after an author attempt and their stops, of the
proof the view's namespace needs, of the send record's flag, of `--admitted-only`, and of the hand-over that names the view.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test files named, records
the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made; set
MUTANT_TMP_ROOT to a short directory (about 35 bytes or fewer), since the integration tier refuses a TMPDIR over 52 bytes.
Adapted from docs/evidence/syzygy-x0j4-36/tools/run_mutants.py; the mechanics are that tool's.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-10/tools/run_mutants.py --out <record.json> [--only <id> ...]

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

GIT_SOURCE = "apps/syzygy/src/explain/git-source.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
LOOP = "apps/syzygy/src/explain/loop-step.ts"
EGRESS = "apps/syzygy/src/explain/egress.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"
WD_CHECK = "apps/syzygy/src/explain/working-directory-check.ts"
SESSION = "packages/polaris-explanation/src/session.ts"
ROUNDS = "packages/polaris-explanation/src/rounds.ts"
WORKING = "packages/polaris-explanation/src/working-directory.ts"

T_VIEW = ("integration", ["apps/syzygy/src/explain/author-view.test.ts"])
T_RUNNER = ("integration", ["apps/syzygy/src/explain/session-runner.test.ts"])
T_003 = ("integration", ["apps/syzygy/src/explain/pex-req-003.test.ts"])
T_LIVE = ("integration", ["apps/syzygy/src/explain/live-steps.test.ts"])
T_WD = ("integration", ["apps/syzygy/src/explain/working-directory.test.ts"])
T_WORKING = ("unit", ["packages/polaris-explanation/src/working-directory.test.ts"])
T_ROUNDS = ("unit", ["packages/polaris-explanation/src/rounds.test.ts"])

MUTANTS = [
    # The clone check (git-source.ts).
    ("G1-symlink-accepted", "PEX-REQ-003", "a pinned tree holding a symbolic link is given as the view", GIT_SOURCE,
     "    if (entry.mode === '120000') return { fault: 'the pinned tree holds a symbolic link' };\n", "", T_VIEW),
    ("G2-untracked-accepted", "PEX-REQ-003", "an untracked or ignored file in the working tree is given as part of the view", GIT_SOURCE,
     "        if (oid === undefined) return 'the working tree holds a file the pinned commit does not track (untracked or ignored)';",
     "        if (oid === undefined) continue;", T_VIEW),
    ("G3-changed-accepted", "PEX-REQ-003", "a tracked file changed in the working tree is given as the pinned commit's", GIT_SOURCE,
     "        if (blobId(await readFile(full), oid) !== oid) return 'a tracked file in the working tree differs from its blob at the pinned commit';\n",
     "", T_VIEW),
    ("G4-missing-accepted", "PEX-REQ-003", "a working tree missing a tracked file is given as the view", GIT_SOURCE,
     "  if (seen.size !== blobs.size) return { fault: 'a tracked file of the pinned commit is missing from the working tree' };\n", "", T_VIEW),
    ("G5-git-file-accepted", "PEX-REQ-003", "a clone whose .git is a file (a worktree's, naming a git directory elsewhere) is given as the view", GIT_SOURCE,
     "    if (!(await lstat(path.join(top, '.git'))).isDirectory()) return { fault: \"the clone's .git is not a directory\" };",
     "    await lstat(path.join(top, '.git'));", T_VIEW),
    ("G6-head-not-checked", "PEX-REQ-001", "a clone whose HEAD is not the pin is given as the view when its tree matches", GIT_SOURCE,
     "  if (head.code !== 0 || head.stdout.toString('utf8').trim() !== commit) return", "  if (head.code !== 0) return", T_VIEW),
    ("G7-submodule-content-accepted", "PEX-REQ-003", "a submodule's directory holding files is given as part of the view", GIT_SOURCE,
     "          if ((await readdir(full)).length > 0) return \"a submodule's directory in the working tree is not empty\";\n", "", T_VIEW),
    ("G8-link-entry-accepted", "PEX-REQ-003", "a symbolic link in the working tree, tracked or not, is given as part of the view", GIT_SOURCE,
     "        return 'the working tree holds a symbolic link or another entry that is neither a file nor a directory';", "        continue;", T_VIEW),
    ("G9-nested-git-skipped", "PEX-REQ-003", "a directory named .git below the top is skipped by the walk rather than judged", GIT_SOURCE,
     "      if (relative === undefined && name.toString('latin1') === '.git') continue;", "      if (name.toString('latin1') === '.git') continue;", T_VIEW),
    # The namespace (session-runner.ts).
    ("N1-view-writable", "PEX-REQ-005", "the view is bound writable: the author can write into the clone", RUNNER,
     "['--ro-bind', places.subject!, view, '--tmpfs', `${view}/.git`]", "['--bind', places.subject!, view, '--tmpfs', `${view}/.git`]", T_RUNNER),
    ("N2-git-not-hidden", "PEX-REQ-003", "the clone's .git is not covered: the author reads git metadata", RUNNER,
     "['--ro-bind', places.subject!, view, '--tmpfs', `${view}/.git`]", "['--ro-bind', places.subject!, view]", T_RUNNER),
    ("N3-git-cover-writable", "PEX-REQ-005", "the empty file system over the view's .git stays writable", RUNNER,
     "    ...[...hidden, '/dev', ...(view === undefined ? [] : [`${view}/.git`])].flatMap((place) => ['--remount-ro', place]),",
     "    ...[...hidden, '/dev'].flatMap((place) => ['--remount-ro', place]),", T_RUNNER),
    ("N4-launch-without-view", "PEX-REQ-003", "the launcher is not handed the view: the author attempt runs without it", RUNNER,
     "...(input.view === undefined ? {} : { view: input.view.clone }) });", "});", T_RUNNER),
    ("N5-preflight-not-told", "PEX-REQ-005", "the preflight judges the coach's namespace for an author given the view", RUNNER,
     "  const refused = await launcher.preflight?.(run.output, input.view !== undefined);", "  const refused = await launcher.preflight?.(run.output);", T_RUNNER),
    ("N6-view-unproven-accepted", "PEX-REQ-005", "a version never proven in the view's namespace starts an author given the view", RUNNER,
     "  if (entry.view === undefined) {", "  if (false) {", T_RUNNER),
    ("N7-view-proof-mismatch-accepted", "PEX-REQ-005", "a version proven in another view namespace starts an author given the view", RUNNER,
     "  if (entry.view.namespace !== viewNamespace) {", "  if (false) {", T_RUNNER),
    ("N8-view-directory-left", "PEX-REQ-003", "the launcher leaves subject/ behind in the working directory after the attempt", RUNNER,
     "        if (madeView) await rmdir(path.join(request.directory, VIEW_DIRECTORY)).catch(() => undefined);", "", T_RUNNER),
    ("N9-probe-ignores-ephemeral-write", "PEX-REQ-005", "the namespace probe ignores a writable ephemeral tmpfs on subject/.git", RUNNER,
     "  'while [ \"$count\" -gt 0 ]; do if (echo outside > \"$1\") 2>/dev/null; then breached=2; fi; shift; count=$((count - 1)); done',",
     "  'while [ \"$count\" -gt 0 ]; do { echo outside > \"$1\"; } 2>/dev/null; shift; count=$((count - 1)); done',", T_RUNNER),
    ("N10-preflight-misses-viewed-host-write", "PEX-REQ-005", "the preflight host check omits viewed targets when --ro-bind is missing", RUNNER,
     "    for (const file of [outside, ...landed, ...viewed]) {",
     "    for (const file of [outside, ...landed]) {", T_RUNNER),
    ("N11-preflight-view-cache-ignored", "PEX-REQ-005", "realLauncher allows launch whose view mode mismatches its preflight", RUNNER,
     "        : prior.view !== wantView", "        : false", T_RUNNER),
    # The checks before and after an author attempt (session-runner.ts).
    ("A1-before-check-ignored", "PEX-REQ-003", "a clone that fails the check before the attempt starts it without the view rather than stopping", RUNNER,
     "  if ('fault' in first) return { blocked: cannot(first.fault) };", "  if ('fault' in first) return {};", T_003),
    ("A2-after-check-dropped", "PEX-REQ-003", "a clone changed during the attempt is not checked after it", RUNNER,
     "  const changed = input.view === undefined ? undefined : await input.view.check();", "  const changed = undefined as string | undefined;", T_003),
    ("A3-after-check-not-taken", "PEX-REQ-003", "a completed attempt is taken in although the clone changed during it", RUNNER,
     "  if (changed !== undefined && ended.report.end === 'completed') unread = changed;", "", T_003),
    ("A4-view-never-given", "PEX-REQ-003", "a run configured to give the view gives none", RUNNER,
     "    const viewing = await authorView(run, giveView);", "    const viewing = {} as Awaited<ReturnType<typeof authorView>>;", T_003),
    ("A5-handover-silent", "PEX-REQ-003", "the hand-over of an author given the view does not name it", RUNNER,
     "authorHandover(AUTHOR_ATTEMPT, viewing.view !== undefined)", "authorHandover(AUTHOR_ATTEMPT)", T_003),
    ("A6-send-not-flagged", "PEX-REQ-003", "the send record of an attempt given the view does not say so", RUNNER,
     "  }, launcher.origin !== 'stand-in', input.view !== undefined);", "  }, launcher.origin !== 'stand-in', false);", T_003),
    ("A7-undisclosed-view-guard-dropped", "PEX-REQ-004", "authorView grants a view on a run that did not disclose authorReadsUnscreenedClone", RUNNER,
     "  if (!record.configuration.authorReadsUnscreenedClone) {", "  if (false) {", T_RUNNER),
    # The send record (egress.ts).
    ("S1-sent-flag-false", "PEX-REQ-003", "a sent attempt's record never says it carried the view", EGRESS,
     "outcome: 'sent' as const, authorView: view }", "outcome: 'sent' as const, authorView: false }", T_RUNNER),
    ("S2-not-sent-flag-false", "PEX-REQ-003", "a stand-in attempt's record never says it carried the view", EGRESS,
     "reason: STAND_IN_NOT_SENT, authorView: view }", "reason: STAND_IN_NOT_SENT, authorView: false }", T_003),
    ("S3-built-file-in-view", "PEX-REQ-002", "the command may build a file under subject/, where the view is bound", EGRESS,
     " || file.path.split('/')[0] === VIEW_DIRECTORY) {", ") {", T_003),
    # The command (command.ts).
    ("C1-admitted-only-ignored", "PEX-REQ-003", "--admitted-only still gives a live author attempt the view and discloses it", COMMAND,
     "const authorGivesView = authorLive ? authorStepRuns && !inputs.admittedOnly : standIn.authorReadsUnscreenedClone;",
     "const authorGivesView = authorLive ? authorStepRuns : standIn.authorReadsUnscreenedClone;", T_RUNNER),
    ("C1b-repair-admitted-only-ignored", "PEX-REQ-003", "--admitted-only still gives a live repair attempt the view", COMMAND,
     "const repairGivesView = repairLive && repairStepRuns && !inputs.admittedOnly;",
     "const repairGivesView = repairLive && repairStepRuns;", T_LIVE),
    ("C2-stand-in-refusal-dropped", "PEX-REQ-004", "--admitted-only beside a stand-in configured with the read starts, the disclosure then false", COMMAND,
     "  if (inputs.admittedOnly && !authorLive && standIn.authorReadsUnscreenedClone) {", "  if (false) {", T_LIVE),
    ("C3-repair-live-not-disclosed", "PEX-REQ-004", "--live repair does not disclose authorReadsUnscreenedClone", COMMAND,
     "const authorReadsUnscreenedClone = authorGivesView || repairGivesView;",
     "const authorReadsUnscreenedClone = authorGivesView;", T_LIVE),
    ("C4-repair-gives-view-not-passed", "PEX-REQ-003", "repairGivesView is not handed to the repair loop", COMMAND,
     "            repairGivesView,\n", "", T_LIVE),
    ("C5-standin-author-given-repair-view", "PEX-REQ-003", "a stand-in author beside --live repair is wrongly given the view", COMMAND,
     "authorStep(authorLauncher, undefined, authorGivesView)", "authorStep(authorLauncher)", T_LIVE),
    # The repair loop (loop-step.ts and rounds.ts).
    ("R1-repair-view-dropped-from-attempt", "PEX-REQ-003", "a live repair attempt is not handed the view in runAttempt", LOOP,
     "    ...(viewing.view === undefined ? {} : { view: viewing.view }),\n", "", T_LIVE),
    ("R2-repair-precheck-skipped", "PEX-REQ-003", "the pre-repair clone check is skipped before a live repair attempt", LOOP,
     "  const viewing = launcher.origin !== 'stand-in' && context.repairGivesView === true\n    ? await authorView(run, true, repairNoun)\n    : {};",
     "  const viewing = {} as Awaited<ReturnType<typeof authorView>>;", T_LIVE),
    ("R3-repair-gives-view-ignored", "PEX-REQ-003", "a live repair attempt gets the view despite repairGivesView being false", LOOP,
     "launcher.origin !== 'stand-in' && context.repairGivesView === true", "launcher.origin !== 'stand-in'", T_LIVE),
    ("R4-repair-standin-given-view", "PEX-REQ-003", "a stand-in repair launcher is given the live view", LOOP,
     "launcher.origin !== 'stand-in' && context.repairGivesView === true", "context.repairGivesView === true", T_LIVE),
    ("R5-repair-handover-silent", "PEX-REQ-003", "the repair hand-over does not name subject/ when given the view", LOOP,
     "repairHandover(attempt, handOver.repairs.length, handOver.escalation !== null, viewing.view !== undefined)",
     "repairHandover(attempt, handOver.repairs.length, handOver.escalation !== null)", T_LIVE),
    ("R6-repair-handover-lines-dropped", "PEX-REQ-003", "repairHandover drops the subject/ bullet when view is true", ROUNDS,
     "        \"- `subject/` holds the same commit's tracked files, all of them, unscreened and read-only: what `source/` holds and the files\",\n",
     "", T_ROUNDS),
    # The working-directory CLI checker (working-directory-check.ts).
    ("W1-checker-drops-sends", "PEX-REQ-003", "checkWorkingDirectories omits sends so every authorView: true run fails handover.md check", WD_CHECK,
     "sends: Array.isArray(record.sends) ? record.sends : []", "sends: []", T_WD),
    # The hand-over and the checker (packages/polaris-explanation).
    ("P1-handover-view-lines-dropped", "PEX-REQ-003", "the hand-over of an author given the view does not say what subject/ is", SESSION,
     "        '- `subject/` holds the same commit\\'s tracked files, all of them, unscreened and read-only: what `source/` holds and the files',\n",
     "", T_003),
    ("P2-checker-ignores-flag", "PEX-REQ-003", "the working-directory checker expects the plain hand-over of an attempt given the view", WORKING,
     "authorExpectation(attempt.attempt, recipe, viewed.has(attempt.attempt))", "authorExpectation(attempt.attempt, recipe)", T_WORKING),
]

# The tests that judge what the namespace does, as it is built (`provenAsBuilt`), or what the launcher does with HOME before any
# namespace is set up: a mutant one of these kills is killed for its behaviour, not for a changed pinned command line or digest.
BEHAVIOURAL = (
    "author's view",
)

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


# Short: the e2e capture tests start Chrome under the run's TMPDIR, below about 83 bytes of the test runner's and the test's own
# directories, and its socket's path may not pass 107 bytes. So the root is MUTANT_TMP_ROOT when given, else the system's
# temporary directory, and each run's TMPDIR under it is a counter.
RUN_ROOT = Path(tempfile.mkdtemp(prefix="m10-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
    # Run only the mutants named (their unmutated selection still runs twice first): a re-run of mutants re-aimed after a full run.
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
        if old is None:
            mutated, old_written = text + new, "<end of file>"
        else:
            if text.count(old) != 1:
                print(f"{mutant_id}: the old fragment occurs {text.count(old)} times in {file}", file=sys.stderr)
                return 2
            mutated, old_written = text.replace(old, new), old
        target.write_bytes(mutated.encode("utf-8"))
        try:
            result = run_tests(project, tests)
        finally:
            target.write_bytes(original)
        restored = sha256(target.read_bytes()) == subject_digests[file]
        killed = result["total"] > 0 and len(result["failed"]) > 0
        records.append({
            "id": mutant_id, "requirement": requirement, "falsifier": falsifier, "file": file,
            "subjectSha256": subject_digests[file], "old": old_written, "new": new,
            "command": f"npx vitest run --project {project} {' '.join(tests)}",
            "exitCode": result["exitCode"], "total": result["total"], "failedTests": result["failed"],
            "outcome": "killed" if killed else "survived", "restored": restored,
            "behaviouralFailures": [name for name in result["failed"] if any(mark in name for mark in BEHAVIOURAL)],
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.10 rule-6 mutants: PEX-REQ-003's author's view (polaris-explanation 0.2.10, task 1.19): the clone check, the read-only bind with .git hidden, the checks before and after an author attempt, the view's proof, the send record's flag, --admitted-only and the hand-over",
        "behavioural": list(BEHAVIOURAL),
        "bead": "syzygy-x0j4.10",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-10/tools/run_mutants.py",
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
