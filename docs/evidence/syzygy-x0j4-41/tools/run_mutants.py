#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.41 (polaris-explanation 0.2.11, task 1.20): safe in-tree tracked symbolic links in
PEX-REQ-003's author's view (`viewOfClone` in `apps/syzygy/src/explain/git-source.ts`).

One mutant per refusal guard and admission path of the symlink validator and working-tree walk: empty target, NUL byte,
invalid UTF-8, absolute target, `..` leaving the pinned tree (including intermediate-escape-then-return), `.git` segment,
symlink cycle, hop cap, dangling or non-directory intermediate segment, repository-root target, trailing slash targeting
a regular file, dangling final target, ancestor directory target, multi-hop directory cycle, untracked symlink, on-disk
`readlink` drift, missing tracked symlink, skipped symlink validation, ignored mode `120000`, unfollowed symlink chains,
and submodule directory admitted as a tracked directory target.

Supersedes the single unconditional `G1-symlink-accepted` mutant of `docs/evidence/syzygy-x0j4-10/tools/run_mutants.py`
(polaris-explanation 0.2.10).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in `apps/syzygy/src/explain/git-source.ts`,
runs the test files named, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests
counts as survived. The unmutated selection runs twice first, and both runs must agree test by test.

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-41/tools/run_mutants.py --out <record.json> [--only <id> ...]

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

GIT_SOURCE = "apps/syzygy/src/explain/git-source.ts"

T_VIEW = ("integration", ["apps/syzygy/src/explain/author-view.test.ts"])
T_BOTH = ("integration", ["apps/syzygy/src/explain/author-view.test.ts", "apps/syzygy/src/explain/pex-req-003.test.ts"])

MUTANTS = [
    ("S1-empty-target-accepted", "PEX-REQ-003", "a tracked symbolic link with an empty target blob is not refused as empty", GIT_SOURCE,
     "  if (bytes.length === 0) return { fault: 'a tracked symbolic link has an empty target' };\n", "", T_VIEW),
    ("S2-nul-byte-accepted", "PEX-REQ-003", "a tracked symbolic link target containing a NUL byte is not refused for NUL", GIT_SOURCE,
     "  if (bytes.includes(0)) return { fault: 'a tracked symbolic link target contains a NUL byte' };\n", "", T_VIEW),
    ("S3-invalid-utf8-accepted", "PEX-REQ-003", "a tracked symbolic link target with invalid UTF-8 bytes is not refused as invalid UTF-8", GIT_SOURCE,
     "  if (decodeUtf8(bytes) === undefined) return { fault: 'a tracked symbolic link target is not valid UTF-8' };\n", "", T_VIEW),
    ("S4-absolute-target-accepted", "PEX-REQ-003", "an absolute tracked symbolic link target is not refused as absolute", GIT_SOURCE,
     "  if (raw.startsWith('/') || path.posix.isAbsolute(raw)) return { fault: 'a tracked symbolic link has an absolute target' };\n", "", T_VIEW),
    ("S5-parent-escape-accepted", "PEX-REQ-003", "a relative symlink stepping above the pinned tree root is not refused as leaving the tree", GIT_SOURCE,
     "        if (stack.length === 0) return { fault: 'a tracked symbolic link leaves the pinned tree' };\n", "", T_BOTH),
    ("S6-git-segment-accepted", "PEX-REQ-003", "a symlink traversing a .git segment is not refused as entering .git", GIT_SOURCE,
     "      if (seg === '.git') return { fault: 'a tracked symbolic link enters .git' };\n", "", T_VIEW),
    ("S7-symlink-cycle-accepted", "PEX-REQ-003", "a cyclic symlink chain is not caught by cycle detection", GIT_SOURCE,
     "        if (visited.has(current)) return { fault: 'a tracked symbolic link forms a cycle' };\n", "", T_VIEW),
    ("S8-hop-cap-removed", "PEX-REQ-003", "a symlink chain exceeding 16 hops is admitted", GIT_SOURCE,
     "        if (hops > MAX_SYMLINK_HOPS) return { fault: 'a tracked symbolic link exceeds the maximum link depth' };\n", "", T_VIEW),
    ("S9-intermediate-nondir-accepted", "PEX-REQ-003", "a symlink traversing an untracked or non-directory intermediate path back into the tree is admitted", GIT_SOURCE,
     "      if (pending.length > 0 && !trackedDirs.has(current)) {\n        return { fault: 'a tracked symbolic link has a dangling target' };\n      }\n", "", T_VIEW),
    ("S10-repo-root-target-accepted", "PEX-REQ-003", "a symlink resolving to the repository root is not refused as targeting root", GIT_SOURCE,
     "    if (stack.length === 0) return { fault: 'a tracked symbolic link resolves to the repository root' };\n", "", T_VIEW),
    ("S11-trailing-slash-file-accepted", "PEX-REQ-003", "a trailing-slash symlink pointing to a regular file is not refused for trailing slash", GIT_SOURCE,
     "      if (mustBeDir) return { fault: 'a tracked symbolic link with a trailing slash does not resolve to a directory' };\n", "", T_VIEW),
    ("S12-dangling-final-target-accepted", "PEX-REQ-003", "a symlink targeting an untracked empty directory is admitted", GIT_SOURCE,
     "    } else {\n      return { fault: 'a tracked symbolic link has a dangling target' };\n    }",
     "    } else {\n      resolved.set(linkKey, { target, kind: 'dir', mustBeDir });\n    }", T_VIEW),
    ("S13-ancestor-dir-accepted", "PEX-REQ-003", "a symlink pointing directly to an ancestor directory is not refused as an ancestor link", GIT_SOURCE,
     "    if (linkKey.startsWith(`${info.target}/`)) return { fault: 'a tracked symbolic link points to an ancestor directory' };\n", "", T_VIEW),
    ("S14-dir-cycle-dfs-removed", "PEX-REQ-003", "mutual directory symbolic links forming a traversal cycle are admitted", GIT_SOURCE,
     "  for (const dir of targetDirs) {\n    if (state.get(dir) === undefined && hasCycle(dir)) {\n      return { fault: 'a tracked symbolic link forms a directory cycle' };\n    }\n  }\n", "", T_VIEW),
    ("S15-untracked-symlink-accepted", "PEX-REQ-003", "an untracked symbolic link in the working tree is admitted", GIT_SOURCE,
     "        if (expected === undefined) return 'the working tree holds a symbolic link or another entry that is neither a file nor a directory';",
     "        if (expected === undefined) continue;", T_VIEW),
    ("S16-disk-readlink-mismatch-accepted", "PEX-REQ-003", "a tracked symbolic link modified on disk (even to an equivalent spelling) is admitted", GIT_SOURCE,
     "        if (!actual.equals(expected)) return 'a tracked symbolic link in the working tree differs from its blob at the pinned commit';\n", "", T_BOTH),
    ("S17-missing-tracked-symlink-accepted", "PEX-REQ-003", "a tracked symbolic link missing from the working tree is not refused as missing", GIT_SOURCE,
     "  if (seenSymlinks.size !== symlinks.size) return { fault: 'a tracked symbolic link of the pinned commit is missing from the working tree' };\n", "", T_VIEW),
    ("S18-validate-symlinks-skipped", "PEX-REQ-003", "tracked symbolic link safety validation is skipped, admitting escaping, .git, and cyclic links", GIT_SOURCE,
     "    const validated = validateTrackedSymlinks(blobs, symlinks, symlinkTargets, trackedDirs);\n    if ('fault' in validated) return validated;\n    resolvedSymlinks = validated.resolved;",
     "    void validateTrackedSymlinks;", T_BOTH),
    ("S19-tracked-symlink-mode-ignored", "PEX-REQ-003", "safe tracked mode 120000 symlinks are not recognized and are refused", GIT_SOURCE,
     "    else if (entry.type === 'blob' && entry.mode === '120000') symlinks.set(key, entry.oid);\n", "", T_BOTH),
    ("S20-chained-symlink-not-followed", "PEX-REQ-003", "safe chained relative symlinks are not resolved across hops", GIT_SOURCE,
     "      if (symlinks.has(current)) {", "      if (false) {", T_VIEW),
    ("S21-submodule-dir-admitted-as-target", "PEX-REQ-003", "a tracked symbolic link pointing to an empty submodule directory is admitted", GIT_SOURCE,
     "    for (const key of symlinks.keys()) addParents(key);",
     "    for (const key of symlinks.keys()) addParents(key);\n    for (const key of submodules) trackedDirs.add(key);", T_VIEW),
]

BEHAVIOURAL = (
    "author's view",
    "PEX-REQ-003",
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


RUN_ROOT = Path(tempfile.mkdtemp(prefix="m41-", dir=os.environ.get("MUTANT_TMP_ROOT") or None))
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
        "title": "syzygy-x0j4.41 rule-6 mutants: safe in-tree tracked symbolic links in PEX-REQ-003's author's view (polaris-explanation 0.2.11, task 1.20)",
        "behavioural": list(BEHAVIOURAL),
        "bead": "syzygy-x0j4.41",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-41/tools/run_mutants.py",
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
