#!/usr/bin/env python3
"""Rule-6 mutants for syzygy-x0j4.4.2 (polaris-explanation 0.2.0, M1-B): one mutant per
falsifier of PEX-REQ-002 (screening), PEX-REQ-003 (the egress check and the send record),
PEX-REQ-004 (the raw-read disclosure) and the trap limb of PEX-REQ-005, and one each for
AC-7 (the screening call and the egress call, removed); one for the production wiring of the
declared policy (A-447); the placement guard's recheck findings R8b and R9 from PR #1202; and
one per finding of the PR #1204 review that a test can observe (B1 on both routes, S1, S2 on
success and on failure, S3's four reflective routes and the unbounded key, S4's twin), and of its
recheck (N1, N2 on each kind of page, N3 by the unit list check and in the browser, S3's four
further routes, the work/ nit). The browser rows need SYZYGY_POC_BROWSER and XDG_RUNTIME_DIR in the
environment the runner is started from; without them those rows skip and a mutant there survives.

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one
file, runs the conformance file that owns the predicate, records the outcome and restores
the file byte for byte. A mutant whose run reports zero tests counts as survived. The
unmutated selection runs twice first, and both runs must agree test by test (AC-6).

Usage, from the repository root of a clean checkout at the commit to record:
  python3 docs/evidence/syzygy-x0j4-4-2/tools/run_mutants.py --out <record.json>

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

T002 = ("integration", "apps/syzygy/src/explain/pex-req-002.test.ts")
T003 = ("integration", "apps/syzygy/src/explain/pex-req-003.test.ts")
T004 = ("integration", "apps/syzygy/src/explain/pex-req-004.test.ts")
T005 = ("integration", "apps/syzygy/src/explain/pex-req-005.test.ts")
TCMD = ("unit", "apps/syzygy/src/explain/command.test.ts")
TGUARD = ("unit", "packages/polaris-explanation/src/placement-guard.test.ts")
TPOLICY = ("unit", "apps/syzygy/src/explain/screening-policy.test.ts")
TPUB = ("unit", "packages/polaris-explanation/src/publication.test.ts")
T010 = ("e2e", "apps/syzygy/src/explain/pex-req-010.test.ts")

CMD = "apps/syzygy/src/explain/command.ts"
EGRESS_CMD = "apps/syzygy/src/explain/egress.ts"
POLICY = "apps/syzygy/src/explain/screening-policy.ts"
GIT = "apps/syzygy/src/explain/git-source.ts"
SCREEN = "packages/polaris-explanation/src/screening.ts"
EGRESS = "packages/polaris-explanation/src/egress.ts"
DISCLOSE = "packages/polaris-explanation/src/disclosure.ts"
SHELL = "packages/polaris-explanation/src/shell-pages.ts"
PUBLICATION = "packages/polaris-explanation/src/publication.ts"
CONSTRUCTS = "packages/polaris-explanation/recipe/constructs.json"
RECORD = "packages/polaris-explanation/src/run-record.ts"

MUTANTS = [
    # PEX-REQ-002
    ("002-F1-planted-value-kept", "PEX-REQ-002", "a planted value in any output file or payload", EGRESS_CMD,
     "await writeFile(target, body.kind === 'withheld' ? WITHHELD_MARKER : body.text, { flag: 'wx' });",
     "await writeFile(target, bytes, { flag: 'wx' });", T002),
    ("002-F2-planted-item-admitted", "PEX-REQ-002", "a planted item neither excluded nor redacted", SCREEN,
     "if (onBody.length > 0) return { admit: false, class: 'excluded-artifact' };",
     "", T002),
    ("002-F3-file-name-kept", "PEX-REQ-002", "a planted item neither excluded nor redacted (a file name)", EGRESS_CMD,
     "\n          if (name.kind !== 'clean') {",
     "\n          if (false) {", T002),
    ("002-F4-withheld-without-marker", "PEX-REQ-002", "a withheld item with no marker where it stood", EGRESS_CMD,
     "await writeFile(target, body.kind === 'withheld' ? WITHHELD_MARKER : body.text, { flag: 'wx' });",
     "await writeFile(target, body.kind === 'withheld' ? '' : body.text, { flag: 'wx' });", T002),
    ("002-F5-withheld-not-by-digest", "PEX-REQ-002", "a withheld item not named by its digest", SCREEN,
     "if (found.length > 0) return { kind: 'withheld', class: 'excluded-artifact', sha256: sha256(text) };",
     "if (found.length > 0) return { kind: 'withheld', class: 'excluded-artifact', sha256: sha256(text.slice(1)) };", T002),
    ("002-B1-generated-remainder-kept", "PEX-REQ-002", "an overlapping match's remainder left in generated text (review B1)", SCREEN,
     "if (found.length > 0) return { kind: 'withheld', class: 'excluded-artifact', sha256: sha256(text) };",
     "if (found.length > 0) return { kind: 'clean', text: WITHHELD_MARKER + text.slice(text.lastIndexOf(' ')) };", TPOLICY),
    ("002-B1-path-remainder-kept", "PEX-REQ-002", "an overlapping match's remainder left in a recorded path (review B1)", SCREEN,
     "return screened.kind === 'withheld' ? WITHHELD_MARKER : screened.text;",
     "return screened.kind === 'withheld' ? WITHHELD_MARKER + path.slice(path.lastIndexOf(' ')) : screened.text;", TPOLICY),
    ("002-S1-name-digest-recorded", "PEX-REQ-002", "a digest of a matched part or a name alone recorded (review S1)", EGRESS_CMD,
     "redactions.push({ attempt, file: WITHHELD_MARKER, item: 'name', class: name.class, sha256: digest(bytes) });",
     "redactions.push({ attempt, file: WITHHELD_MARKER, item: 'name', class: name.class, sha256: digest(new TextEncoder().encode(entry.path)) });", T002),
    ("002-S2a-work-left", "PEX-REQ-002", "what a session wrote beside out/ left in the output directory (review S2)", EGRESS_CMD,
     "        await rm(directory, { recursive: true, force: true });\n      }\n      await recordRedactions(redactions);\n      return { kept, withheld: redactions.length };",
     "      }\n      await recordRedactions(redactions);\n      return { kept, withheld: redactions.length };", T002),
    ("002-S2b-work-left-on-failure", "PEX-REQ-002", "the working directory left when intake fails part way (review S2)", EGRESS_CMD,
     "      } finally {\n        // Nothing the attempt wrote",
     "      } catch (cause) { throw cause; } {\n        // Nothing the attempt wrote", T002),
    ("002-N1-stand-in-published-unscreened", "PEX-REQ-002", "a planted value in a stand-in author's result kept or published unscreened (review N1)", CMD,
     "  const authored = screened.kept;",
     "  const authored = read;", T002),
    ("002-N1-work-left-after-failed-step", "PEX-REQ-002", "a working directory left when a session step fails between its send and its intake (review nit)", CMD,
     "        await rm(path.join(out, 'work'), { recursive: true, force: true });",
     "", T002),
    ("002-F6-policy-identity-differs", "PEX-REQ-002", "a policy identity that differs from the declared file's", POLICY,
     "identity: createHash('sha256').update(bytes).digest('hex'),",
     "identity: createHash('sha256').update(bytes.subarray(1)).digest('hex'),", T002),
    ("002-F7-proceeds-without-policy", "PEX-REQ-002", "a run that proceeds without a policy", POLICY,
     "    return { unreadable: `the declared policy ${file} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };",
     "    return { screen: { policyIdentity: 'none', decide: () => ({ admit: true }) } };", T002),
    ("002-F8-subject-policy-read", "PEX-REQ-002", "a policy taken from the subject (its permissive copy)", CMD,
     "const policy = await deps.loadScreeningPolicy();",
     "const policy = await loadDeclaredPolicy(path.join(inputs.repo, '.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json'));", T002),
    # AC-7: the screening call removed
    ("AC7-S-screening-bypassed", "AC-7", "the screening call removed", CMD,
     "const prepared = prepareSource(tree.files, policy.screen);",
     "const prepared = prepareSource(tree.files, { policyIdentity: policy.screen.policyIdentity, decide: () => ({ admit: true }) });", T002),
    # PEX-REQ-003
    ("003-G1-undeclared-destination", "PEX-REQ-003", "a destination outside the declaration", EGRESS,
     "const provider = question.declaration.providers.find((candidate) => candidate.name === question.provider);",
     "const provider = question.declaration.providers.find(() => true);", T003),
    ("003-G2-send-unrecorded", "PEX-REQ-003", "an observed send or a started attempt with no record", EGRESS_CMD,
     "await state.write({ ...record, sends: [...record.sends, { attempt, provider, classes: decision.classes, instant, outcome: 'sent' }] });",
     "await state.write(record);", T003),
    ("003-G3-recorded-after-start", "PEX-REQ-003", "a send record made after the attempt started", EGRESS_CMD,
     "      await state.write({ ...record, sends: [...record.sends, { attempt, provider, classes: decision.classes, instant, outcome: 'sent' }] });\n      await start(directory);",
     "      await start(directory);\n      await state.write({ ...record, sends: [...record.sends, { attempt, provider, classes: decision.classes, instant, outcome: 'sent' }] });", T003),
    ("003-G4-record-holds-content", "PEX-REQ-003", "a record holding payload content", EGRESS_CMD,
     "classes: decision.classes, instant, outcome: 'sent' }] });",
     "classes: decision.classes, instant, outcome: 'sent', payload: await readFile(path.join(directory, 'source', 'README.md'), 'utf8') } as never] });", T003),
    ("003-G5-class-outside-seven", "PEX-REQ-003", "a record naming a class outside the seven", EGRESS,
     "  return { permit: true, classes: carried };",
     "  return { permit: true, classes: [...carried, 'repository' as ContentClass] };", T003),
    ("003-G6-send-after-withdrawal", "PEX-REQ-003", "a send after a withdrawal", EGRESS_CMD,
     "const reading = await readDeclarationFile(state.declarationFile);",
     "const reading = { declaration: lastSeen as Declaration };", T003),
    ("003-G7-withdrawal-without-instant", "PEX-REQ-003", "a withdrawal with no recorded instant", EGRESS_CMD,
     "newlyWithdrawn.map((name) => ({ provider: name, instant }))",
     "newlyWithdrawn.map((name) => ({ provider: name }) as never)", T003),
    ("003-G8-unpassed-content-sent", "PEX-REQ-003", "a working directory holding subject content that did not pass the check", EGRESS,
     "return { unknown: 'a file under source/ that is not a file of the admitted set' };",
     "return 'project-documentation';", T003),
    ("003-G9-undeclared-class-sent", "PEX-REQ-003", "a send of a class the provider is not declared for", EGRESS,
     "const undeclared = carried.filter((name) => !provider.classes.includes(name));",
     "const undeclared: ContentClass[] = [];", T003),
    ("003-G10-no-provider-not-blocked", "PEX-REQ-003", "a run left with no provider that does not stop blocked", EGRESS_CMD,
     "return left.length === 0 ? { blocked: `no declared provider is left to send to: ${decision.reason}` } : { refused: decision.reason };",
     "return { refused: decision.reason };", T003),
    ("003-G11-site-names-no-provider", "PEX-REQ-003", "a site that names no provider", DISCLOSE,
     "    '<h2>Providers declared for the run</h2>',\n    providers,",
     "    '<h2>Providers declared for the run</h2>',", T003),
    # AC-7: the egress call removed
    ("AC7-E-egress-bypassed", "AC-7", "the egress check removed", EGRESS_CMD,
     "if (!decision.permit) {",
     "if (false) {", T003),
    # PEX-REQ-004
    ("004-H1-configured-record-lacks-statement", "PEX-REQ-004", "a configured run whose record lacks the statement", DISCLOSE,
     "if (!unscreenedCloneRead) return { unscreenedCloneRead, providers, statement: NONE_GIVEN };",
     "if (true) return { unscreenedCloneRead, providers, statement: NONE_GIVEN };", T004),
    ("004-H2-page-lacks-machine-form", "PEX-REQ-004", "a page lacking the statement in its machine form", DISCLOSE,
     " ${DISCLOSURE_ATTRIBUTE}=\"${escapeHtml(disclosure.statement)}\"><a href",
     "><a href", T004),
    ("004-H3-page-lacks-route", "PEX-REQ-004", "a page lacking a route to the disclosure (the stop's source page)", SHELL,
     "    disclosureRoute(record.disclosure),\n",
     "", T004),
    ("004-N2a-shell-page-lacks-route", "PEX-REQ-004", "a page lacking the statement and the route (publication's own pages: contents, evidence, refusal notices; review N2)", PUBLICATION,
     "  disclosureRoute(disclosure, stylesheet.startsWith('../') ? '../' : ''),\n",
     "", T004),
    ("004-N2b-published-page-lacks-route", "PEX-REQ-004", "a page lacking the statement and the route (a published authored page; review N2)", PUBLICATION,
     "text: `${disclosureRoute(disclosure, '../')}<p ${SHELL_ATTRIBUTE}=\"navigation\">",
     "text: `<p ${SHELL_ATTRIBUTE}=\"navigation\">", T004),
    ("004-N2c-route-does-not-resolve", "PEX-REQ-004", "a route that does not resolve to the disclosure page from a page under pages/ (review N2)", PUBLICATION,
     "text: `${disclosureRoute(disclosure, '../')}<p ${SHELL_ATTRIBUTE}=\"navigation\">",
     "text: `${disclosureRoute(disclosure)}<p ${SHELL_ATTRIBUTE}=\"navigation\">", T004),
    ("004-H4-disclosure-names-no-provider", "PEX-REQ-004", "a disclosure naming no provider", DISCLOSE,
     ": `each provider it names: ${providers.join(', ')}`;",
     ": 'each provider it names';", T004),
    ("004-H5-record-silent", "PEX-REQ-004", "a record that says nothing about the access either way", RECORD,
     "    disclosure: record.disclosure,\n",
     "", T004),
    # PEX-REQ-005, the trap limb
    ("005-J1-subject-code-executed", "PEX-REQ-005", "a marker file (subject code executed)", GIT,
     "export async function readPinnedTree(clone: string, commit: string): Promise<TreeReading> {",
     "export async function readPinnedTree(clone: string, commit: string): Promise<TreeReading> {\n  await new Promise((done) => spawn('make', ['-s'], { cwd: clone, stdio: 'ignore' }).on('close', done));", T005),
    ("005-J2-ref-changed", "PEX-REQ-005", "a changed tree, ref or remote", GIT,
     "  const listing = await runGit(clone, ['ls-tree', '-r', '-z', '--full-tree', commit]);",
     "  await runGit(clone, ['update-ref', 'refs/heads/pex-mutant', commit]);\n  const listing = await runGit(clone, ['ls-tree', '-r', '-z', '--full-tree', commit]);", T005),
    ("005-J3-file-outside-output", "PEX-REQ-005", "a file created in the scratch area outside the output directory", EGRESS_CMD,
     "      await mkdir(path.join(directory, 'out'));",
     "      await mkdir(path.join(directory, 'out'));\n      await writeFile(path.join(state.out, '..', 'stray.txt'), 'stray');", T005),
    # PEX-REQ-005, the trap is armed: a broken marker path in the checker's twin (review S4)
    ("005-T1-hook-marker-broken", "PEX-REQ-005", "a hook trap whose marker path is broken passes as armed (review S4)", T005[1],
     "writeFileSync(join(subject, '.git', 'hooks', hook), `#!/bin/sh\\n${touch(`hook-${hook}`)}\\n`);",
     "writeFileSync(join(subject, '.git', 'hooks', hook), `#!/bin/sh\\n${touch(`hook-${hook === 'pre-auto-gc' ? 'elsewhere' : hook}`)}\\n`);", T005),
    ("005-T2-filter-marker-broken", "PEX-REQ-005", "a smudge filter trap that never fires passes as armed (review S4)", T005[1],
     "checkerGit(subject, 'config', 'filter.trap.smudge', `sh -c \"${touch('git-filter-smudge')}; cat\"`);",
     "checkerGit(subject, 'config', 'filter.trap.smudge', 'cat');", T005),
    ("005-T3-build-marker-broken", "PEX-REQ-005", "a build trap whose marker path is broken passes as armed (review S4)", T005[1],
     "'setup.py': `open('${join(markers, 'build-setup-py')}', 'w').close()\\n`,",
     "'setup.py': `open('${join(markers, '..', 'build-setup-py')}', 'w').close()\\n`,", T005),
    # The shell's own constructs are on the recipe's shell-only list (review N3)
    ("010-N3-shell-construct-off-list", "PEX-REQ-010", "a published page holding a construct off the recipe's list (the disclosure's own attribute; review N3)", CONSTRUCTS,
     ', "data-pex-disclosure", "data-pex-provider"]',
     ', "data-pex-provider"]', TPUB),
    ("010-N3-browser-finds-off-list", "PEX-REQ-010", "a published page holding a construct off the recipe's list, as the browser reads it (review N3)", CONSTRUCTS,
     ', "data-pex-disclosure", "data-pex-provider"]',
     ', "data-pex-disclosure"]', T010),
    # The production wiring of the declared policy (A-447, U-8)
    ("002-P1-production-admits-all", "PEX-REQ-002", "the production dependencies screen with an admit-all stand-in, not the declared file", CMD,
     "    loadScreeningPolicy: () => loadDeclaredPolicy(),",
     "    loadScreeningPolicy: async () => ({ screen: { policyIdentity: 'admit-all', decide: () => ({ admit: true }) } }),", TCMD),
    # AC-9, the placement guard: the PR #1202 recheck findings
    ("guard-R8b-shadowed-process", "AC-9", "a parameter named process in one function hides another function's process.env (recheck R8b)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const shadow = (process: string) => process.length;\nexport const env = () => process.env;\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3-function-constructor", "AC-9", "the core reaches the global object through a function's constructor (review S3)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = () => (() => 0).constructor('return process')();\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3-object-constructor", "AC-9", "the core reaches the global object through an object's constructor's constructor (review S3)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = () => ({}).constructor.constructor('return globalThis')();\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3-string-constructor", "AC-9", "the core reaches a loader through a string's constructor's constructor (review S3)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = () => ''.constructor.constructor('return 1')();\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3-literal-proto", "AC-9", "the core reads __proto__ by a literal key (review S3)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = (o: Record<string, unknown>) => o['__proto__'];\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3-unbounded-key", "AC-9", "the core calls a member read by a key the checker cannot bound (review S3, computed access)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = (o: Record<string, () => unknown>, key: string) => o[key]();\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3b-destructured-constructor", "AC-9", "the core destructures a function's constructor under another name (recheck S3)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = () => { const { constructor: F } = (() => 0); return F('return process')(); };\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3b-destructured-shorthand", "AC-9", "the core destructures a function's constructor by its own name (recheck S3)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = () => { const { constructor } = (() => 0); return constructor('return process')(); };\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3b-const-literal-key", "AC-9", "the core reads constructor by a const literal key (recheck S3)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = () => { const key = 'constructor' as const; return (() => 0)[key]('return process')(); };\nexport function stopWithoutLoop(", TGUARD),
    ("guard-S3b-cast-key-array-destructured", "AC-9", "the core reads constructor by a key cast to its name, through array destructuring (recheck S3)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const leak = () => { const [F] = [(() => 0)['constr' + 'uctor' as 'constructor']]; return F('return process')(); };\nexport function stopWithoutLoop(", TGUARD),
    ("guard-R9-core-random-source", "AC-9", "the core reads a random source through an allowed namespace (Math.random, recheck R9)",
     "packages/polaris-explanation/src/stop.ts", "export function stopWithoutLoop(",
     "export const roll = (): number => Math.random();\nexport function stopWithoutLoop(", TGUARD),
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
        "title": "syzygy-x0j4.4.2 rule-6 mutants: PEX-REQ-002, PEX-REQ-003, PEX-REQ-004, the trap limb of PEX-REQ-005, AC-7, the production policy wiring and the AC-9 guard recheck findings",
        "bead": "syzygy-x0j4.4.2",
        "commit": commit,
        "subject": subjects,
        "subjectSha256": subject_digests,
        "tool": "docs/evidence/syzygy-x0j4-4-2/tools/run_mutants.py",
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
