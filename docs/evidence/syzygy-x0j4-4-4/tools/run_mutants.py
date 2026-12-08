#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.4.4 (polaris-explanation 0.2.0, M1-D): one mutant per
falsifier of PEX-REQ-020, 021, 022, 033 and 034, one per Unknown path the package adds
(AC-5), and two for the placement guard over the new core modules (AC-9).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one
file, runs the conformance file that owns the predicate, records the outcome and restores
the file byte for byte. A mutant whose run reports zero tests, or whose owning rows skip,
counts as survived. The unmutated selection runs twice first, and both runs must agree test
by test (AC-6). Adapted from docs/evidence/syzygy-x0j4-4-3/tools/run_mutants.py; only the
mutants and the record's title differ.

PEX-REQ-034 runs in the e2e tier and drives a headless Chrome: the tool refuses to start
unless SYZYGY_POC_BROWSER names one, and records its build.

Usage, from the repository root of a clean checkout at the commit to record:
  SYZYGY_POC_BROWSER=<chrome> python3 docs/evidence/syzygy-x0j4-4-4/tools/run_mutants.py --out <record.json>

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

T020 = ("integration", "apps/syzygy/src/explain/pex-req-020.test.ts")
T021 = ("integration", "apps/syzygy/src/explain/pex-req-021.test.ts")
T022 = ("integration", "apps/syzygy/src/explain/pex-req-022.test.ts")
T033 = ("integration", "apps/syzygy/src/explain/pex-req-033.test.ts")
T034 = ("e2e", "apps/syzygy/src/explain/pex-req-034.test.ts")
TSTMT = ("unit", "packages/polaris-explanation/src/statements.test.ts")
TEVI = ("unit", "packages/polaris-explanation/src/evidence.test.ts")
TGUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")

PUB = "packages/polaris-explanation/src/publication.ts"
EVI = "packages/polaris-explanation/src/evidence.ts"
LNK = "packages/polaris-explanation/src/links.ts"
STM = "packages/polaris-explanation/src/statements.ts"
SHP = "packages/polaris-explanation/src/shell-pages.ts"
CMD = "apps/syzygy/src/explain/command.ts"
STEP = "apps/syzygy/src/explain/publish-step.ts"

MUTANTS = [
    # PEX-REQ-020
    ("020-F1a-excluded-read-as-absent", "PEX-REQ-020", "a recorded result that differs from the checker's: an excluded path's reason", EVI,
     "    return source.excluded.has(parsed.path)",
     "    return source.excluded.has('')", T020),
    ("020-F1b-range-unchecked", "PEX-REQ-020", "a recorded result that differs from the checker's: lines past the end resolve", EVI,
     "  if (parsed.end > lines.length) {",
     "  if (parsed.end > lines.length + 100) {", T020),
    ("020-F1c-whitespace-not-folded", "PEX-REQ-020", "a recorded result that differs from the checker's: a quotation differing only in wrapping fails", EVI,
     "  if (parts.length === 1) return parts[0] === source;",
     "  if (parts.length === 1) return quotation === cited;", T020),
    ("020-F1d-quotation-unchecked", "PEX-REQ-020", "a recorded result that differs from the checker's: a quotation differing by a word resolves", EVI,
     "  if (quotation !== null && !quotationMatches(quotation, cited)) {",
     "  if (quotation === '\\u0000' && !quotationMatches(quotation, cited)) {", T020),
    ("020-F1e-elision-tail-anywhere", "PEX-REQ-020", "a recorded result that differs from the checker's: an elided quotation's last part need not end the lines", EVI,
     "  return source.endsWith(last) && source.length - last.length >= at;",
     "  return source.includes(last);", TEVI),
    ("020-F1f-unadmitted-bytes-read", "PEX-REQ-020", "a reference to an unadmitted path resolves: the composition root hands the core every file at the pin", CMD,
     "  for (const file of tree.files) if (admittedPaths.has(file.path)) admitted.set(file.path, file.bytes);",
     "  for (const file of tree.files) admitted.set(file.path, file.bytes);", T020),
    ("020-F2-failure-without-reason", "PEX-REQ-020", "a failing reference with no reason", PUB,
     "      : { id, page: site, reference, result: 'fails', reason: outcome.reason };",
     "      : { id, page: site, reference, result: 'fails' } as EvidenceReference;", T020),
    ("020-F3a-route-other-lines", "PEX-REQ-020", "a route showing text other than the source's at that range: the lines after", EVI,
     "  const cited = lines.slice(parsed.start - 1, parsed.end)",
     "  const cited = lines.slice(parsed.start, parsed.end + 1)", T020),
    ("020-F3b-route-text-rewritten", "PEX-REQ-020", "a route showing text other than the source's at that range: rewritten", PUB,
     "<pre data-pex=\"cited-text\">${escapeHtml(outcome.cited)}</pre>",
     "<pre data-pex=\"cited-text\">${escapeHtml(outcome.cited.toUpperCase())}</pre>", T020),
    # PEX-REQ-021
    ("021-F1a-missing-fragment-resolves", "PEX-REQ-021", "an unresolved internal link not recorded: a missing fragment", LNK,
     "      } else if (fragment !== '' && !(ids.get(target)?.has(fragment) ?? false)) {",
     "      } else if (fragment === '\\u0000' && !(ids.get(target)?.has(fragment) ?? false)) {", T021),
    ("021-F1b-missing-page-resolves", "PEX-REQ-021", "an unresolved internal link not recorded: a missing page", LNK,
     "      } else if (files[target] === undefined && !others.includes(target)) {",
     "      } else if (files[target] === undefined && others.includes(target)) {", T021),
    ("021-F2-unresolved-link-unmarked", "PEX-REQ-021", "a link removed with no mark: the failure recorded but nothing marked where the link stands", PUB,
     "    list.push({ at: link.at, text });",
     "    if (link.result === 'external') list.push({ at: link.at, text });", T021),
    ("021-F3-external-unmarked", "PEX-REQ-021", "an unmarked external link", PUB,
     "      text = `<span ${SHELL_ATTRIBUTE}=\"external\"> (an external link, outside this explanation: not fetched)</span>`;",
     "      text = '';", T021),
    ("021-F4-external-fetched", "PEX-REQ-021", "a request to the external address at the network boundary", STEP,
     "  const kept = path.join(input.out, 'candidates', publication.candidate, 'authored');",
     "  for (const check of publication.checks) if (check.check === 'link' && check.result === 'not-run') await fetch(check.subject.split(': ')[1]!).catch(() => undefined);\n  const kept = path.join(input.out, 'candidates', publication.candidate, 'authored');", T021),
    # PEX-REQ-022
    ("022-F1-failed-reference-unmarked", "PEX-REQ-022", "a failed reference with no mark", PUB,
     "      mark += failed.mark;",
     "      void failed;", T022),
    ("022-F2-failing-block-dropped", "PEX-REQ-022", "a block removed after failing", PUB,
     "    files[pagePath(file.path)] = outcome.text;",
     "    files[pagePath(file.path)] = outcome.text.replace(/<p data-pex-kind=\"implementation\" data-pex-ref=\"src\\/missing[^]*?<\\/p>/u, '');", T022),
    ("022-F3a-check-called-verification", "PEX-REQ-022", "a wording that asserts truth: a resolving reference's check result", PUB,
     "detail: quotation === null ? 'the cited lines exist in the admitted source at the pinned commit' :",
     "detail: quotation === null ? 'the statement is verified at the pinned commit' :", T022),
    ("022-F3b-kind-called-observed", "PEX-REQ-022", "a wording that asserts observation of an authored statement: a kind label", STM,
     "  implementation: 'what the implementation holds',",
     "  implementation: 'what the implementation holds, observed',", T022),
    ("022-F4-no-sentence-beside-first-mark", "PEX-REQ-022", "a marked page without the sentence on what a mark shows", PUB,
     "    if (path.endsWith('.html')) files[path] = besideFirstMark(files[path]!);",
     "    if (path.endsWith('.none')) files[path] = besideFirstMark(files[path]!);", T022),
    # PEX-REQ-033
    ("033-F1-kind-not-in-words", "PEX-REQ-033", "a kind recoverable only by colour or position: no label in words", PUB,
     "text: `<span ${SHELL_ATTRIBUTE}=\"kind\">[${escapeHtml(KIND_WORDS[kind])}] </span>` });",
     "text: '' });", T033),
    ("033-F2-unmarked-block-passes", "PEX-REQ-033", "an unmarked block published with no failed check", STM,
     "      if (node.kind === 'text' && /[^\\t\\n\\f\\r ]/u.test(node.text)) unmarked.add(owner(parent));",
     "      if (node.kind === 'text' && /\\u0000/u.test(node.text)) unmarked.add(owner(parent));", T033),
    ("033-F3-unreferenced-kind-passes", "PEX-REQ-033", "an unreferenced kind published with no failed check", STM,
     "    if (REFERENCED_KINDS.includes(kind) && !own.some((element) => has(element, 'data-pex-ref'))) {",
     "    if (REFERENCED_KINDS.includes('none' as StatementKind) && !own.some((element) => has(element, 'data-pex-ref'))) {", T033),
    ("033-F4-one-sided-disagreement-passes", "PEX-REQ-033", "a one-sided disagreement passing", STM,
     "    const other = byId.get(otherId);",
     "    const other = byId.get(otherId);\n    if (other === undefined) continue;", T033),
    ("033-F5a-authored-page-without-authorship", "PEX-REQ-033", "a page without the authorship statement: an authored page", PUB,
     "Contents of this explanation</a></p>${context.authorship}` },",
     "Contents of this explanation</a></p>` },", T033),
    ("033-F5b-source-page-without-authorship", "PEX-REQ-033", "a page without the authorship statement: the source page", SHP,
     "    ...(candidate === undefined ? [] : [authorshipStatement(record.recipe.identity, candidate.provider)]),",
     "    ...([] as string[]),", T033),
    ("033-F6-kind-labelled-observed", "PEX-REQ-033", "a kind labelled Observed", STM,
     "  work: 'what the work record shows',",
     "  work: 'what the work record shows, observed',", T033),
    ("033-U1-unknown-without-reason-passes", "PEX-REQ-033", "Unknown carries its reason: an Unknown with none passes", STM,
     "    if (kind === 'unknown' && !own.some(",
     "    if (kind === 'none' as StatementKind && !own.some(", TSTMT),
    # AC-5: the Unknown paths the package adds
    ("ac5-U2-provider-unknown-named", "AC-5", "a declaration that names no provider shows a provider anyway", CMD,
     "    : declaration.providers[0]?.name ?? unknownBecause('the declaration names no provider');",
     "    : declaration.providers[0]?.name ?? 'fixture-provider';", T033),
    ("ac5-U3-recipe-unknown-hidden", "AC-5", "an Unknown recipe identity rendered as if known", PUB,
     "  const recipe = named(recipeIdentity ?? { unknown: 'the run could not establish the recipe\\'s identity' });",
     "  const recipe = named(isUnknown(recipeIdentity) || recipeIdentity === undefined ? 'unknown' : recipeIdentity);", TSTMT),
    # PEX-REQ-034
    ("034-F1-mark-after-its-block", "PEX-REQ-034", "a qualification outside its statement's block: the shell's marks after the block", PUB,
     "  return holder.close === null ? holder.open.end : holder.close.start;",
     "  return holder.close === null ? holder.open.end : holder.close.end;", T034),
    ("034-F2-mark-hidden", "PEX-REQ-034", "a qualification hidden until interaction: a failure mark not drawn", PUB,
     "  `[${SHELL_ATTRIBUTE}=\"failed-check\"] { border-left: 4px solid #b3261e; padding-left: 0.5rem; }`,",
     "  `[${SHELL_ATTRIBUTE}=\"failed-check\"] { border-left: 4px solid #b3261e; padding-left: 0.5rem; display: none; }`,", T034),
    ("034-F3-outside-qualification-passes", "PEX-REQ-034", "a qualification outside its statement's block, published with no failed check", STM,
     "    if (!inBlock) {",
     "    if (!inBlock && mark === 'never') {", T034),
    # AC-9
    ("guard-K1-new-core-module-imports-fs", "AC-9", "a new core module imports a file-system module", EVI,
     "import { decodeUtf8 } from '@syzygy/support';",
     "import { decodeUtf8 } from '@syzygy/support';\nimport 'node:fs';", TGUARD),
    ("guard-K2-new-core-module-reads-process", "AC-9", "a new core module reads a global outside the allow-list", LNK,
     "const EXTERNAL = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\\/\\/)/u;",
     "const EXTERNAL = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\\/\\/)/u;\nexport const CWD = process.cwd();", TGUARD),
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
            "skipped": sorted(name for name, status in tests if status in ("skipped", "pending", "todo")),
            "states": sorted(tests),
        }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    browser = os.environ.get("SYZYGY_POC_BROWSER", "")
    if browser == "":
        print("SYZYGY_POC_BROWSER must name a Chrome: PEX-REQ-034 drives one", file=sys.stderr)
        return 2
    browser_build = subprocess.run([browser, "--version"], capture_output=True, text=True).stdout.strip()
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
                              "total": result["total"], "failed": result["failed"], "skipped": result["skipped"], "states": result["states"]})
    by_project = {}
    for entry in unmutated:
        by_project.setdefault(entry["project"], []).append(entry["states"])
    identical = all(runs[0] == runs[1] for runs in by_project.values())
    green = all(entry["exitCode"] == 0 and entry["failed"] == [] and entry["total"] > 0 and entry["skipped"] == [] for entry in unmutated)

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
        killed = result["total"] > 0 and len(result["failed"]) > 0 and not result["skipped"]
        records.append({
            "id": mutant_id, "requirement": requirement, "falsifier": falsifier, "file": file,
            "subjectSha256": subject_digests[file], "old": old_written, "new": new,
            "command": f"npx vitest run --project {project} {test}",
            "exitCode": result["exitCode"], "total": result["total"], "failedTests": result["failed"], "skippedTests": result["skipped"],
            "outcome": "killed" if killed else "survived", "restored": restored,
        })
        print(f"{mutant_id}: {records[-1]['outcome']} ({len(result['failed'])} of {result['total']} failed)")

    record = {
        "title": "syzygy-x0j4.4.4 rule-6 mutants: PEX-REQ-020, 021, 022, 033 and 034, their AC-5 paths and the AC-9 placement guard",
        "bead": "syzygy-x0j4.4.4",
        "browser": {"executable": browser, "build": browser_build},
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-4-4/tools/run_mutants.py",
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
