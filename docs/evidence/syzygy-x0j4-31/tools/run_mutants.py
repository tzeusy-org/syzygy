#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.31 and syzygy-x0j4.32: the capture hands the browser only files written in the site, read where
they were written and checked against the written digest at hand-over, and refuses whatever else a page asks for (x0j4.31); every
walk holds each directory where it meant it, so a directory swapped for a link is never listed (item 1); an attempt's walks are
anchored where the run made its working directory (item 3); the send's hashing reads the file the walk saw, where it saw it
(item 4). One mutant per way each could be lost, each observed through the test file that pins it.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file, records the
outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated selection
runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made. Adapted
from docs/evidence/syzygy-x0j4-22/tools/run_mutants.py.

Usage, from the repository root of a clean checkout at the commit to record, with a browser for the e2e capture rows:
  SYZYGY_POC_BROWSER=<chrome> TMPDIR=/tmp/m python3 docs/evidence/syzygy-x0j4-31/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits. Each run's TMPDIR is <TMPDIR>/XXXXXXXX/<n>.
The integration tier refuses a long TMPDIR, and the capture rows need the browser's socket path under the test's scratch
directory to stay within 107 bytes, so run it with a TMPDIR of 6 bytes (this record: /tmp/m): with /tmp/m-x31/x31-XXXXXXXX/
tmpXXXXXXXX every capture row is Unknown for its socket path (117 bytes), and with /tmp/m/rXXXXXXXX/XXXXXXXX the existing row
on a host with no sandbox is (111 bytes); either way the unmutated e2e run is not green.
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

CAPTURE = ("e2e", "apps/syzygy/src/explain/capture.test.ts")
RACE = ("integration", "apps/syzygy/src/explain/read-identity.test.ts")
PACKET = ("integration", "apps/syzygy/src/explain/coach-packet.test.ts")
CAPTURE_TS = "apps/syzygy/src/explain/capture.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"
HELD = "apps/syzygy/src/explain/held-read.ts"
EGRESS = "apps/syzygy/src/explain/egress.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"

MUTANTS = [
    # x0j4.31: the capture.
    ("C1-browser-reads-files", "x0j4.31", "the browser's requests are not paused, so it reads every file itself, by path", CAPTURE_TS,
     "    await pipe.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] }, sessionId);\n", "", CAPTURE),
    ("C2-unwritten-served", "x0j4.31", "a file under the site that nobody wrote is handed over as it stands", CAPTURE_TS,
     "  const written = Object.hasOwn(request.files, name) ? request.files[name] : undefined;",
     "  const written = Object.hasOwn(request.files, name) ? request.files[name] : createHash('sha256').update(await (await import('node:fs/promises')).readFile(path.join(request.site, ...name.split('/'))).catch(() => '')).digest('hex');",
     CAPTURE),
    ("C3-digest-unchecked", "x0j4.31", "a written file is handed over whatever its bytes now are", CAPTURE_TS,
     "  if (createHash('sha256').update(bytes).digest('hex') !== written) return { refused: `${name}, whose bytes are not those written` };\n", "", CAPTURE),
    ("C4-read-by-path", "x0j4.31", "a written file is read by its path, following any link on the way", CAPTURE_TS,
     "await readHeld(request.site, real, name, SITE_FILE_LIMIT).catch(",
     "await (await import('node:fs/promises')).readFile(path.join(request.site, ...name.split('/'))).then((read) => new Uint8Array(read)).catch(",
     CAPTURE),
    ("C5-browser-served-accepted", "x0j4.31", "a view whose page loaded what the command did not answer is captured anyway", CAPTURE_TS,
     "    if ([...sent].some((id) => !answered.has(id))) throw new Error('the browser loaded what the command did not hand it');\n", "", CAPTURE),
    ("P1-shell-digests-dropped", "x0j4.31", "the capturer is handed publication's files without the shell pages the command wrote", COMMAND,
     "published: { ...published, site: { ...published.site, ...shell } }, recipe", "published, recipe", PACKET),
    # x0j4.32: the walks.
    ("W1-held-path-unchecked", "x0j4.32 item 1", "a walk holds a directory wherever its open lands, a link followed", HELD,
     "  if ((await openedAt(handle.fd)) === real) return { handle, real };", "  return { handle, real };", RACE),
    ("W2-intake-anchor-as-it-stands", "x0j4.32 item 3", "intake anchors at the real path of the working directory as it stands", EGRESS,
     "entriesUnder(returned, path.join(await realDirectory(state.out), 'work', attempt, 'out'), false, seen)",
     "entriesUnder(returned, path.join(await realDirectory(directory), 'out'), false, seen)", RACE),
    ("W3-measure-anchor-as-it-stands", "x0j4.32 item 3", "the measurement anchors at the real path of the working directory as it stands", RUNNER,
     "path.join(await realDirectory(run.output), 'work', input.attempt, 'out')", "path.join(await realDirectory(directory), 'out')", RACE),
    # The #1228 review's corrections: the site's own anchor (N3, the reviewer's R1), intake's answer for an out/ that is not
    # where the run made it (N2), and readBounded reading on a file that grew past what fstat said (N5).
    ("R1-site-anchor-as-it-stands", "x0j4.31, #1228 N3", "the capture anchors the site at the real path of what stands there", CAPTURE_TS,
     "      real = path.join(await realpath(path.dirname(request.site)), path.basename(request.site));",
     "      real = await realpath(request.site);", CAPTURE),
    ("N2-intake-throws", "x0j4.32 item 3, #1228 N2", "an out/ replaced between the measurement and intake stops the command, as before the correction", EGRESS,
     "          return { unreadable: 'its out/ is not where the run made it' };", "          throw cause;", RACE),
    ("N5-no-read-on", "#1228 N5", "readBounded stops at the size fstat gave, plus one byte, short of its bound", HELD,
     "      if (buffer.length > most) break;", "      break;", RACE),
    ("W4-send-hash-read-whole", "x0j4.32 item 4", "the send's hashing reads with readFile, as before", EGRESS,
     "      const bytes = await readBounded(entry.at, entry.stats.size, entry.seen);",
     "      const bytes = new Uint8Array(await (await import('node:fs/promises')).readFile(entry.at));", RACE),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix=""))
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
        "title": "syzygy-x0j4.31 and syzygy-x0j4.32 rule-6 mutants: the capture hands the browser only files written in the site, as written; walks hold each directory where they meant it, anchored where the run made the working directory; the send hashes the file the walk saw; and the #1228 review's corrections (N2, N3, N5)",
        "earlier": "docs/evidence/syzygy-x0j4-31/mutants-2026-12-09.json ran this tool's first 10 mutants at cc3de62d81cadb0aa1ed85fe9c2efa9c5be7b962; it stays, bound to that commit",
        "bead": ["syzygy-x0j4.31", "syzygy-x0j4.32"],
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-31/tools/run_mutants.py",
        "toolSha256": sha256(Path(__file__).read_bytes()),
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
