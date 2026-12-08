#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.15 and syzygy-x0j4.16 (polaris-explanation 0.2.0, PEX-REQ-002 and PEX-REQ-003): one mutant
per predicate of the three fixes. A stand-in attempt's send is recorded not-sent and a real one's sent. An out/ item intake does
not read stays unclassifiable-excluded, RFC5-17's fail-closed class, and records why it was not read, with its digest Unknown.
A page that loads a stylesheet screening withheld is told so by the offline check.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one file, runs the test file that owns
the predicate, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as
survived. The unmutated selection runs twice first, and both runs must agree test by test (AC-6). Every test run gets its own
TMPDIR under a directory this run made, and after each run any process whose command line names that directory is ended:
nothing outside this run is matched.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-15/tools/run_mutants.py --out <record.json>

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

T002 = ("integration", "apps/syzygy/src/explain/pex-req-002.test.ts")
T003 = ("integration", "apps/syzygy/src/explain/pex-req-003.test.ts")
TRUNNER = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
TPUB = ("unit", "packages/polaris-explanation/src/publication.test.ts")

EGRESS = "apps/syzygy/src/explain/egress.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
PUBLICATION = "packages/polaris-explanation/src/publication.ts"

MUTANTS = [
    # x0j4.15: the send record says whether anything was transmitted (PEX-REQ-003)
    ("S1-stand-in-flag-dropped", "PEX-REQ-003", "a stand-in attempt whose send is recorded 'sent' (the step passes no flag)", RUNNER,
     "    }, launcher.origin !== 'stand-in');\n", "    });\n", T003),
    ("S2-not-sent-branch-off", "PEX-REQ-003", "a send recorded 'sent' although its start transmits nothing", EGRESS,
     "      const sent = transmits\n", "      const sent = true\n", T003),
    ("S3-real-recorded-not-sent", "PEX-REQ-003", "a real launch whose send is recorded not-sent", RUNNER,
     "    }, launcher.origin !== 'stand-in');\n", "    }, false);\n", TRUNNER),
    # x0j4.16 (1): an item intake does not read is withheld unread, and says why (PEX-REQ-002)
    ("U1-link-reason-wrong", "PEX-REQ-002", "a link under out/ recorded with a reason other than not-a-regular-file", EGRESS,
     "            ? 'not-a-regular-file'\n", "            ? 'past-the-file-limit'\n", T003),
    ("U2-count-limit-off-by-one", "PEX-REQ-002", "the 1,001st file of a result read and kept", EGRESS,
     "kept.length >= OUT_LIMITS.files ? 'past-the-file-limit'", "kept.length > OUT_LIMITS.files ? 'past-the-file-limit'", T002),
    ("U3-byte-reason-wrong", "PEX-REQ-002", "a file past the byte limit recorded with the count reason", EGRESS,
     "unread: unread ?? 'past-the-byte-limit',", "unread: unread ?? 'past-the-file-limit',", T002),
    ("U4-unread-worded-as-unscreenable", "PEX-REQ-002", "an unread item said to be not UTF-8 or not screenable, not why it was unread", PUBLICATION,
     "  if (item.unread !== undefined) return `${unreadBecause(item.unread)}", "  if (false) return `${unreadBecause(item.unread)}", T002),
    ("U5-empty-digest-printed", "PEX-REQ-002", "an unread item's digest printed as an empty string rather than Unknown", PUBLICATION,
     "(item.unread === undefined ? `its digest ${item.sha256}`", "(true ? `its digest ${item.sha256}`", T002),
    # x0j4.16 (2): the offline check names a withheld stylesheet (PEX-REQ-002, the site checks)
    ("W1-check-ignores-withheld", "PEX-REQ-002", "a failed offline check silent that the stylesheet it lacks was withheld", PUBLICATION,
     "(withheld.has(sheet) ? `${sheet} (withheld by secret screening before publication)`", "(false ? `${sheet} (withheld by secret screening before publication)`", TPUB),
    ("W2-withheld-sheets-not-passed", "PEX-REQ-002", "publication passing no withheld stylesheet to the site check", PUBLICATION,
     "new Set(withheld.filter((file) => file.path.endsWith('.css'))", "new Set(withheld.filter((file) => file.path.endsWith('.html'))", T002),
]

def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="x0j4-15-mutants-"))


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
        "title": "syzygy-x0j4.15 and syzygy-x0j4.16 rule-6 mutants: a stand-in send recorded not-sent, an unread result item recorded with why, and a withheld stylesheet named by the offline check",
        "bead": "syzygy-x0j4.15, syzygy-x0j4.16",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-15/tools/run_mutants.py",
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
