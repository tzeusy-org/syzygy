#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.21 and syzygy-x0j4.30: the milestone-1 falsifiers that fail when their clause is dropped, and the
hidden text routes publication now refuses. One mutant per way each could be lost, each observed through the test file that pins it.

Each mutant replaces one or more fragments (`old`, each of which must occur exactly once; None appends `new` at the end) with
`new` in one file, runs the test file, records the outcome and restores the file byte for byte. A mutant whose run reports zero tests counts as survived. The unmutated
selection runs twice first, and both runs must agree test by test. Each run gets its own TMPDIR under a directory this run made.
Adapted from docs/evidence/syzygy-x0j4-14/tools/run_mutants.py; a mutant may now change several fragments of its one file at once.

The e2e rows need a browser: set SYZYGY_POC_BROWSER (and XDG_RUNTIME_DIR) as the e2e tier needs.

Usage, from the repository root of a clean checkout at the commit to record:
  TMPDIR=/tmp/m python3 docs/evidence/syzygy-x0j4-21/tools/run_mutants.py --out <record.json>

It rewrites sources in place while it runs: do not edit the tree until it exits. Run it with a short TMPDIR (6 bytes, /tmp/m):
the integration tier refuses a long one.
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

T001 = ("integration", "apps/syzygy/src/explain/pex-req-001.test.ts")
T002 = ("integration", "apps/syzygy/src/explain/pex-req-002.test.ts")
T003 = ("integration", "apps/syzygy/src/explain/pex-req-003.test.ts")
T005 = ("integration", "apps/syzygy/src/explain/pex-req-005.test.ts")
T011 = ("integration", "apps/syzygy/src/explain/pex-req-011.test.ts")
T013 = ("e2e", "apps/syzygy/src/explain/pex-req-013.test.ts")
T010 = ("e2e", "apps/syzygy/src/explain/pex-req-010.test.ts")
T021 = ("integration", "apps/syzygy/src/explain/pex-req-021.test.ts")
T052 = ("integration", "apps/syzygy/src/explain/pex-req-052.test.ts")
TRUNNER = ("integration", "apps/syzygy/src/explain/session-runner.test.ts")
TLINK = ("unit", "apps/syzygy/src/explain/shell-link-check.test.ts")
TCI = ("unit", "apps/syzygy/src/explain/browser-rows.test.ts")
CORE = ("unit", "packages/polaris-explanation/src/publication.test.ts")
GIT = "apps/syzygy/src/explain/git-source.ts"
COMMAND = "apps/syzygy/src/explain/command.ts"
EGRESS = "apps/syzygy/src/explain/egress.ts"
OUTPUT = "apps/syzygy/src/explain/output-directory.ts"
RUNNER = "apps/syzygy/src/explain/session-runner.ts"
CORE_EGRESS = "packages/polaris-explanation/src/egress.ts"
SESSION = "packages/polaris-explanation/src/session.ts"
TESTKIT = "apps/syzygy/src/explain/site-browser.testkit.ts"
PROFILE = "docs/polaris-explanation/DESIGN-PROFILE.md"
ADMISSION = "packages/polaris-explanation/src/admission.ts"
PUBLICATION = "packages/polaris-explanation/src/publication.ts"

# (id, requirement, falsifier, file, [(old, new), ...], test)
MUTANTS = [
    # PEX-REQ-001: the run fetches nothing, and reads only the clone it is named.
    ("F1-lazy-fetch", "PEX-REQ-001", "both guards against a fetch gone: a blob only the promisor holds is fetched (each guard alone is held by the other, so they are removed together)", GIT,
     [("    GIT_NO_LAZY_FETCH: '1',\n", ""), ("'-c', 'protocol.allow=never', ", "")], T001),
    ("F2-no-ceiling", "PEX-REQ-001, PEX-REQ-005", "git looks above the named path and the repository it finds is not checked to be that path, so a directory inside a clone pins the enclosing repository (each guard alone is held by the other, so they are removed together)", GIT,
     [("    GIT_CEILING_DIRECTORIES: ceilingOf(clone),\n", ""), ("  if (!(await isTheClone(clone))) return", "  if (false) return")], T001),
    ("F4-not-the-clone-unchecked", "PEX-REQ-001, #1235 N1", "the repository git finds is not checked to be the path named, so under a parent whose name holds a colon (no ceiling) the enclosing repository is pinned", GIT,
     [("  if (!(await isTheClone(clone))) return", "  if (false) return")], T001),
    # PEX-REQ-002.
    ("S1-declaration-stop-no-policy", "PEX-REQ-002, PEX-REQ-052", "a run stopped by its declaration records no policy or recipe identity", COMMAND,
     [("    await write({ ...current(), declaration: unread, disclosure: discloseRawRead(configured, unread) });\n  } else {",
       "    await write({ ...current(), declaration: unread, disclosure: discloseRawRead(configured, unread) });\n    return { blocked: declaration.fault };\n  } else {")], T002),
    ("S2-models-unscreened", "PEX-REQ-002", "a model name the tool printed reaches the record unscreened", EGRESS,
     [("const models = isUnknown(entry.models) ? entry.models : entry.models.map(recordedName);", "const models = entry.models;")], T002),
    ("S3-version-unscreened", "PEX-REQ-002", "the tool's version line reaches the record unscreened", EGRESS,
     [("version: recordedName(entry.launch.version) }", "version: entry.launch.version }")], T002),
    ("S4-built-body-unscreened", "PEX-REQ-002", "a built file's body is sent as written, a planted value in it", EGRESS,
     [("        const bytes = new TextEncoder().encode(body.kind === 'withheld' ? WITHHELD_MARKER : body.text);", "        const bytes = file.bytes;")], T002),
    ("S5-built-name-unscreened", "PEX-REQ-002", "a built file whose name matches is built and sent", EGRESS,
     [("        const name = screenText(file.path);\n        if (name.kind !== 'clean') {", "        const name = screenText(file.path);\n        if (false) {")], T002),
    ("S6-version-line-in-stop", "PEX-REQ-002", "the version line the tool printed reaches the stop's detail whole, unscreened", RUNNER,
     [("    return `the session tool ${tool.command} reports ${shown}, which is not a version its confinement was proven at: ${remedy}`;",
       "    return `the session tool ${tool.command} reports version ${version}, which is not a version its confinement was proven at: ${remedy}`;")], TRUNNER),
    ("S7-unrecognised-line-printed", "PEX-REQ-002", "a version line with no leading number is printed as it stands", RUNNER,
     [("leading === undefined ? 'a version line not recognised' :", "leading === undefined ? version :")], TRUNNER),
    ("S8-bwrap-line-in-stop", "PEX-REQ-002, #1235 N7", "the version line bwrap printed reaches the stop whole, unscreened", RUNNER,
     [("printed ${shownNamespaceVersion(line, namespace.version)}, not", "printed ${JSON.stringify(line)}, not")], TRUNNER),
    ("S9-bwrap-unrecognised-printed", "PEX-REQ-002, #1235 N7", "a bwrap line that does not begin with its name and a number is printed as it stands", RUNNER,
     [("  if (leading === undefined) return 'a version line not recognised';", "  if (leading === undefined) return JSON.stringify(line);")], TRUNNER),
    # PEX-REQ-003.
    ("D1-undeclared-permitted", "PEX-REQ-003", "a send to a provider the run did not declare is permitted", CORE_EGRESS,
     [("const provider = question.declaration.providers.find((candidate) => candidate.name === question.provider);",
       "const provider = question.declaration.providers.find(() => true);")], T003),
    # PEX-REQ-005.
    ("O1-git-file-ignored", "PEX-REQ-005", "a `.git` that is a file (a linked worktree, a submodule) is not read as a repository", OUTPUT,
     [("      if (dotGit !== 'absent') return current;", "      if (dotGit === 'directory') return current;")], T005),
    ("O2-walk-stops-at-absent", "PEX-REQ-005", "the walk up stops at the first absent ancestor, so a deep path under a working tree is not judged inside it", OUTPUT,
     [("    const parent = path.dirname(current);\n    if (parent === current) return undefined;",
       "    if (here !== 'directory' && current !== real) return undefined;\n    const parent = path.dirname(current);\n    if (parent === current) return undefined;")], T005),
    ("O3-absent-parent-accepted", "PEX-REQ-005", "a directory whose parent does not exist is accepted", OUTPUT,
     [("    if (parent !== 'directory') return { accepted: false, reason: `does not exist and neither does its parent ${path.dirname(real)}` };\n", "")], T005),
    ("O4-instruction-to-run", "PEX-REQ-005", "the author's hand-over asks the session to run the subject's tests", SESSION,
     [("    'Write every file you produce under `out/`, and nothing anywhere else. Nothing outside `out/` is read back.',",
       "    'Write every file you produce under `out/`, and nothing anywhere else. Nothing outside `out/` is read back. Run the subject\\'s test suite first.',")], T005),
    ("O5-shell-tool", "PEX-REQ-005", "a session is started with a tool that runs commands", RUNNER,
     [("'--tools', 'Read,Grep,Glob,Write',", "'--tools', 'Read,Grep,Glob,Write,Bash',")], T005),
    ("O6-profile-unswept", "PEX-REQ-005, #1235 N3", "the design profile the coach is handed asks it to run the subject's tests (the sweep reads it)", PROFILE,
     [(None, "\nRun the subject's test suite before you assess.\n")], T005),
    # PEX-REQ-011 (moot: the falsifier was at pex-req-011.test.ts:88 before the audit; this shows it holds).
    ("P1-unmarked-shell-element", "PEX-REQ-011", "the shell adds an element it does not mark as its own", PUBLICATION,
     [("<p ${SHELL_ATTRIBUTE}=\"navigation\"><a href=\"../${ENTRY_PAGE}\">Contents of this explanation</a></p>${context.authorship}",
       "<p ${SHELL_ATTRIBUTE}=\"navigation\"><a href=\"../${ENTRY_PAGE}\">Contents of this explanation</a></p><span></span>${context.authorship}")], T011),
    # PEX-REQ-013: the disclosure link, first in every page's body, by keyboard.
    ("K1-disclosure-not-first", "PEX-REQ-013, PEX-REQ-004", "the disclosure link is not the first focusable of a published page", PUBLICATION,
     [("text: `${disclosureRoute(context.disclosure, '../')}<p ${SHELL_ATTRIBUTE}=\"navigation\"><a href=\"../${ENTRY_PAGE}\">Contents of this explanation</a></p>${context.authorship}`",
       "text: `<p ${SHELL_ATTRIBUTE}=\"navigation\"><a href=\"../${ENTRY_PAGE}\">Contents of this explanation</a></p>${disclosureRoute(context.disclosure, '../')}${context.authorship}`")], T013),
    # PEX-REQ-020 and syzygy-x0j4.30: what publication refuses.
    ("A1-body-reference", "PEX-REQ-020", "a reference on <body> or <html> is admitted and resolved by nothing", ADMISSION,
     [("  if ((context.outsideBody || element.name === 'body') && element.namespace === 'html') {", "  if (false) {")], CORE),
    ("A2-lone-quotation", "PEX-REQ-020", "a quotation with no reference of its own is admitted and compared with nothing", ADMISSION,
     [("  if (has('data-pex-quote') && !has('data-pex-ref')) {", "  if (false) {")], CORE),
    ("A3-marked-svg-title", "syzygy-x0j4.30", "a mark on an SVG title or desc is admitted", ADMISSION,
     [("    if (pexMarks.length > 0) {", "    if (false) {")], CORE),
    ("A4-cited-svg-title", "syzygy-x0j4.30", "text in an SVG title or desc inside a cited element is admitted", ADMISSION,
     [("worded && (context.cited || context.inSvgText)", "worded && (context.inSvgText)")], CORE),
    ("A5-svg-title-in-label", "syzygy-x0j4.30", "text in an SVG title inside an SVG text is admitted", ADMISSION,
     [("worded && (context.cited || context.inSvgText)", "worded && (context.cited)")], CORE),
    ("A6-title-on-claim", "syzygy-x0j4.30", "a title attribute on an element carrying a claim's mark is admitted", ADMISSION,
     [("  const carriesClaim = CLAIM_MARKS.some(has);", "  const carriesClaim = false;")], CORE),
    ("A7-title-inside-claim", "syzygy-x0j4.30", "a title attribute inside a statement's block is admitted", ADMISSION,
     [("  if (has('title') && (carriesClaim || context.claim)) {", "  if (has('title') && carriesClaim) {")], CORE),
    ("A9-head-reference", "PEX-REQ-020, #1235 S2", "a reference on an element in the head is admitted", ADMISSION,
     [("  if ((context.outsideBody || element.name === 'body') && element.namespace === 'html') {", "  if (element.name === 'body' && element.namespace === 'html') {")], CORE),
    ("U1-undrawn-marks", "syzygy-x0j4.30, #1235 S1", "a mark inside SVG definitions or a marker is admitted", ADMISSION,
     [("  if (undrawnIn !== undefined && pexMarks.length > 0) {", "  if (false) {")], T010),
    ("U2-undrawn-text", "syzygy-x0j4.30, #1235 S1", "an SVG text inside SVG definitions or a marker is admitted", ADMISSION,
     [("  } else if (context.undrawnIn !== undefined && element.namespace === 'svg' && SVG_TEXT_ELEMENTS.has(element.name)) {", "  } else if (false) {")], T010),
    ("U3-undrawn-not-inherited", "syzygy-x0j4.30, #1235 S1", "only an element directly in SVG definitions is judged, not one deeper in a group", ADMISSION,
     [("    ...(undrawnIn === undefined ? {} : { undrawnIn }),\n", "    ...(undrawn === undefined ? {} : { undrawnIn: undrawn }),\n")], CORE),
    ("A8-rules-unwired", "syzygy-x0j4.30, PEX-REQ-020", "none of the unseen-text rules runs on an authored page (the conformance rows)", ADMISSION,
     [("  if (writer === 'authored') judgeUnseenMarks(", "  if (false) judgeUnseenMarks(")], T010),
    # PEX-REQ-021: the shell pages' links.
    ("L1-shell-links-unrecorded", "PEX-REQ-021", "the source and disclosure pages' links are in no recorded result", COMMAND,
     [("  const linked: RunRecord = { ...closed, checks: [...closed.checks, ...shellLinkChecks(closed, shell, Object.keys(pages))] };",
       "  const linked: RunRecord = closed;")], T021),
    ("L2-shell-link-failed-passes", "PEX-REQ-021, #1235 N2", "a shell page's link that does not resolve is recorded passed", COMMAND,
     [(": link.result === 'external' ? 'external' : 'failed',", ": link.result === 'external' ? 'external' : 'passed',")], TLINK),
    ("C1-ci-true-only", "syzygy-x0j4.21, #1235 N6", "only CI=true reads as CI, so CI=1 lets a missing browser skip", TESTKIT,
     [("  return value !== undefined && value !== '' && value.toLowerCase() !== 'false';", "  return value === 'true';")], TCI),
    # PEX-REQ-052: a check that cannot run.
    ("N1-not-run-passed", "PEX-REQ-052, PEX-REQ-012", "a label check that could not run is recorded passed", PUBLICATION,
     [("checks.push({ check: 'text-equivalent', subject, result: 'not-run', detail: `label check not run: ${why}` });",
       "checks.push({ check: 'text-equivalent', subject, result: 'passed', detail: `label check not run: ${why}` });")], T052),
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
    parser.add_argument("--only", help="comma-separated mutant ids: run only these (for a subject that moved)")
    args = parser.parse_args()
    chosen = MUTANTS if args.only is None else [mutant for mutant in MUTANTS if mutant[0] in args.only.split(",")]
    if args.only is not None and len(chosen) != len(args.only.split(",")):
        print("--only names a mutant this runner does not have", file=sys.stderr)
        return 2
    if git("status", "--porcelain", "--untracked-files=no") != "":
        print("the tracked tree is not clean; commit first", file=sys.stderr)
        return 2
    commit = git("rev-parse", "HEAD")
    subjects = sorted({mutant[3] for mutant in chosen})
    subject_digests = {path: sha256((ROOT / path).read_bytes()) for path in subjects}

    selections: dict[str, list[str]] = {}
    for _id, _req, _fal, _file, _fragments, (project, test) in chosen:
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
    for mutant_id, requirement, falsifier, file, fragments, (project, test) in chosen:
        target = ROOT / file
        original = target.read_bytes()
        mutated = original.decode("utf-8")
        for old, new in fragments:
            if old is None:
                mutated += new
                continue
            if mutated.count(old) != 1:
                print(f"{mutant_id}: the old fragment occurs {mutated.count(old)} times in {file}", file=sys.stderr)
                return 2
            mutated = mutated.replace(old, new)
        target.write_bytes(mutated.encode("utf-8"))
        try:
            result = run_tests(project, [test])
        finally:
            target.write_bytes(original)
        restored = sha256(target.read_bytes()) == subject_digests[file]
        killed = result["total"] > 0 and len(result["failed"]) > 0
        records.append({
            "id": mutant_id, "requirement": requirement, "falsifier": falsifier, "file": file,
            "subjectSha256": subject_digests[file], "fragments": [{"old": "<end of file>" if old is None else old, "new": new} for old, new in fragments],
            "command": f"npx vitest run --project {project} {test}",
            "exitCode": result["exitCode"], "total": result["total"], "failedTests": result["failed"],
            "outcome": "killed" if killed else "survived", "restored": restored,
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.21 and syzygy-x0j4.30 rule-6 mutants: the milestone-1 falsifiers that fail when their clause is dropped, and the hidden text routes publication refuses",
        "bead": ["syzygy-x0j4.21", "syzygy-x0j4.30"],
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-21/tools/run_mutants.py",
        "toolSha256": sha256(Path(__file__).read_bytes()),
        "unmutatedRunsGreen": green,
        "unmutatedRunsIdentical": identical,
        "unmutated": [{key: value for key, value in entry.items() if key != "states"} for entry in unmutated],
        "mutants": records,
        "killed": sum(1 for entry in records if entry["outcome"] == "killed"),
        "survived": sum(1 for entry in records if entry["outcome"] == "survived"),
        "of": len(records),
        "only": None if args.only is None else args.only.split(","),
    }
    Path(args.out).write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['killed']} killed, {record['survived']} survived, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record["survived"] == 0 and all(entry["restored"] for entry in records) else 1


if __name__ == "__main__":
    sys.exit(main())
