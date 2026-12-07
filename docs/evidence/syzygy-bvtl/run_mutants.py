#!/usr/bin/env python3
"""Rule-6 mutation run for syzygy-bvtl: mutate each changed predicate of the D11 raw-read disclosure and policy 6.0.0 binding, and confirm
a test fails.

Each mutant replaces one exact fragment (asserted to occur once) in one file, runs its named test files with vitest, and restores the file
byte for byte. A mutant is killed only when vitest reports at least one failed test. A run where a test file fails to collect or load but
no test fails is recorded as errored, never as killed; a run that fails nothing is survived. Writes
docs/evidence/syzygy-bvtl/mutants-<date>.json with each mutant's file, old and new fragment, the commit it ran at, the exact command and
the outcome. Never run it while editing or committing: it rewrites sources in place.
"""
import datetime
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SRC = "packages/polaris-dossier/src"
VIS = "packages/polaris-generation-core/src/source-visibility.ts"
SNAP = f"{SRC}/policy-snapshot.ts"
RECORD = f"{SRC}/run-record.ts"
RRD = f"{SRC}/raw-read-disclosure.ts"
INIT = f"{SRC}/init.ts"
BRIEF = f"{SRC}/brief.ts"
RENDER = f"{SRC}/render.ts"
STATUS = f"{SRC}/status.ts"
STATE = f"{SRC}/state-directory.ts"
FILES = (VIS, SNAP, RECORD, RRD, INIT, BRIEF, RENDER, STATUS, STATE)

FAST = [f"{SRC}/{name}.test.ts" for name in (
    "raw-read-disclosure", "screen-d11-policy-v6", "status", "brief", "start-gates", "screen-decision-records-v5",
    "screen-source-readmission-v3")]
# render.test.ts is slow: its D11 block, the disclosure-list test and the boundary test.
RENDER_TESTS = [f"{SRC}/render.test.ts"]
RENDER_FILTER = "D11 raw-read disclosure|carries the one sentence and the machine disclosure|keeps actual agent transmissions unobserved"
# (id, file, old, new, suite): suite "fast" runs FAST; "render" runs RENDER_TESTS under RENDER_FILTER.
MUTANTS = [
    # source-visibility.ts: the D11 agentSessions text, read beside the two-stage class decision only.
    ("vis-d11-any-stage", VIS, "const d11 = twoStage && key === 'agentSessions' &&", "const d11 = key === 'agentSessions' &&", "fast"),
    ("vis-d11-any-key", VIS, "const d11 = twoStage && key === 'agentSessions' &&", "const d11 = twoStage &&", "fast"),
    ("vis-d11-digest", VIS, "const AGENT_SESSIONS_D11 = '050d78a2", "const AGENT_SESSIONS_D11 = '150d78a2", "fast"),
    ("vis-d11-off", VIS, "if (!d11 && (typeof value", "if ((typeof value", "fast"),
    # policy-snapshot.ts: the binding and the earlier versions.
    ("snap-path-v5", SNAP, "export const DOSSIER_POLICY_PATH = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json';",
     "export const DOSSIER_POLICY_PATH = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json';", "fast"),
    ("snap-version-5", SNAP, "export const DOSSIER_POLICY_VERSION = 'dossier-declared-source/6.0.0';",
     "export const DOSSIER_POLICY_VERSION = 'dossier-declared-source/5.0.0';", "fast"),
    ("snap-drop-v5-earlier", SNAP, "  [DOSSIER_DECISION_RECORDS_POLICY_PATH, DOSSIER_DECISION_RECORDS_POLICY_VERSION],\n", "", "fast"),
    # run-record.ts: a record naming 4.0.0.
    ("record-v4-refusal-off", RECORD,
     "  if (isRecord(screeningPolicy) && screeningPolicy['path'] === DOSSIER_UNBOUND_D11_POLICY_PATH) return UNBOUND_D11_POLICY_EXPLANATION;\n", "", "fast"),
    # raw-read-disclosure.ts: the read.
    ("read-keys-any", RRD, "Object.keys(v).sort().join(',') !== KEYS.join(',') || ", "", "fast"),
    ("read-schema-any", RRD, " || v['schemaVersion'] !== RAW_READ_DISCLOSURE_FORMAT) {", ") {", "fast"),
    ("read-runid-form", RRD, "typeof runId !== 'string' || !RUN_ID.test(runId) ||", "typeof runId !== 'string' ||", "fast"),
    ("read-provider-empty", RRD, "declaredProvider.trim() === ''\n", "false\n", "fast"),
    ("read-provider-max", RRD, "    || declaredProvider.length > PROVIDER_MAX ||", "    ||", "fast"),
    ("read-handoff-any", RRD, " || !AUTHOR_HANDOFFS.includes(authorHandoff as AuthorHandoff)) {", ") {", "fast"),
    ("read-exact-form-off", RRD, "  if (text !== encodeRawReadDisclosure(disclosure)) return { state: 'unreadable', why: 'it is not in the exact form init writes' };\n", "", "fast"),
    ("read-size-off", RRD, "    if (stat.size > LIMITS.maxBytes) return", "    if (false) return", "fast"),
    ("read-isfile-off", RRD, "    if (!stat.isFile()) return", "    if (false) return", "fast"),
    ("read-absent-unreadable", RRD, "    if (code === 'ENOENT') return { state: 'absent' };\n", "", "fast"),
    # raw-read-disclosure.ts: the gate and the transition.
    ("gate-runid-off", RRD, "  if (read.disclosure.runId !== run.runId) return refuse(", "  if (false) return refuse(", "fast"),
    ("gate-provider-off", RRD, "  if (read.disclosure.declaredProvider !== run.declaredProvider) {\n    return refuse(",
     "  if (false) {\n    return refuse(", "fast"),
    ("gate-absent-passes", RRD, "  if (read.state === 'absent') return refuse(`the run directory holds no ${RAW_READ_DISCLOSURE_FILE}`);\n",
     "  if (read.state === 'absent') return { ok: true, disclosure: { schemaVersion: RAW_READ_DISCLOSURE_FORMAT, runId: run.runId, declaredProvider: run.declaredProvider, authorHandoff: 'not-reached' } };\n", "fast"),
    ("status-mismatch-off", RRD, "  if (read.disclosure.runId !== run.runId || read.disclosure.declaredProvider !== run.declaredProvider) {\n    return rawReadDisclosureUnknownItem(",
     "  if (false) {\n    return rawReadDisclosureUnknownItem(", "fast"),
    ("transition-keeps-handoff", RRD, "encodeRawReadDisclosure({ ...d, authorHandoff })", "encodeRawReadDisclosure({ ...d })", "fast"),
    ("transition-drops-provider", RRD, "encodeRawReadDisclosure({ ...d, authorHandoff })", "encodeRawReadDisclosure({ ...d, declaredProvider: 'x', authorHandoff })", "fast"),
    # raw-read-disclosure.ts: the text.
    ("label-unknown-inferred", RRD, "label: d.authorHandoff === 'unknown' ? 'Unknown' : 'Inferred' }", "label: 'Inferred' }", "fast"),
    ("risk-unscreened-dropped", RRD, "reads the raw clone unscreened, through", "reads the raw clone, through", "fast"),
    ("risk-provider-dropped", RRD, "may have reached the run's declared provider, ${declaredProvider}. `", "may have reached the run's declared provider. `", "fast"),
    ("risk-relay-scope-dropped", RRD, "in a URL-supervised run only '\n  + 'the relay requests Syzygy captured are recorded, scoped and attributed separately, and they are no complete account of what the session sent. '",
     "in a URL-supervised run '\n  + 'the relay requests Syzygy captured are recorded. '", "fast"),
    ("sentence-not-reached", RRD, "'not-reached': 'This run has not reached the authoring session:", "'not-reached': 'This run reached the authoring session:", "fast"),
    ("sentence-reached", RRD, "reached: 'This run reached the authoring session: Syzygy issued its brief,", "reached: 'This run may have reached the authoring session: Syzygy issued its brief,", "fast"),
    ("sentence-unknown", RRD, "unknown: 'Whether this run reached the authoring session is Unknown:", "unknown: 'This run reached the authoring session:", "fast"),
    ("unknown-item-policy-dropped", RRD, "text: `${why} As current policy: ${rawReadRisk(declaredProvider)}`", "text: why", "fast"),
    # init.ts and state-directory.ts: the companion at initialization.
    ("init-handoff-reached", INIT, "declaredProvider: config.config.agentProvider, authorHandoff: 'not-reached' })", "declaredProvider: config.config.agentProvider, authorHandoff: 'reached' })", "fast"),
    ("init-companion-off", INIT, "  const created = createRunDirectory(request.stateRoot, clonePath, encodeRunRecord(config.config, subject), ports, {\n    rawReadDisclosure:",
     "  const created = createRunDirectory(request.stateRoot, clonePath, encodeRunRecord(config.config, subject), ports, {\n    unused:", "fast"),
    ("state-write-off", STATE, "  if (files.rawReadDisclosure !== undefined) {\n", "  if (false) {\n", "fast"),
    # brief.ts: the handoff.
    ("brief-gate-off", BRIEF, "  if (!rawRead.ok) return refuse('raw-read-disclosure', rawRead.reason);\n\n  const historical",
     "  if (false) return refuse('raw-read-disclosure', 'x');\n\n  const historical", "fast"),
    ("brief-begun-off", BRIEF, "  const begun = recordAuthorHandoff(run, rawRead.disclosure, 'unknown');", "  const begun = { ok: true } as { ok: true } | { ok: false; reason: string };", "fast"),
    ("brief-reached-off", BRIEF, "  const reached = recordAuthorHandoff(run, rawRead.disclosure, 'reached');", "  const reached = { ok: true } as { ok: true } | { ok: false; reason: string };", "fast"),
    # render.ts: the gate and the pages.
    ("render-gate-off", RENDER, "  if (!rawRead.ok) return refuse('raw-read-disclosure', rawRead.reason);\n  const ablationGuard",
     "  if (false) return refuse('raw-read-disclosure', 'x');\n  const ablationGuard", "render"),
    ("render-item-off", RENDER, "    rawReadItem(opened.run, declared.agentProvider),\n", "", "render"),
    ("render-boundary-pre-d11", RENDER, "export const SOURCE_SCREENING_BOUNDARY = 'Syzygy classifies and screens what it reads, builds, stores, renders and sends, and sends only to the declared provider; the authoring session\\'s own reads of the raw clone are not screened (D11, disclosed below). Actual agent transmissions are not observed.';",
     "export const SOURCE_SCREENING_BOUNDARY = 'SEC-2 and SEC-5 require the agent to send content only to its declared provider and never send secrets. Syzygy screens its own reads and artifacts; actual agent transmissions and compliance are not observed.';", "render"),
    # status.ts: the field read from the run.
    ("status-fixed-item", STATUS, "      rawReadDisclosure: rawReadStatusItem(run, { runId: path.basename(run), declaredProvider: declared.agentProvider }),",
     "      rawReadDisclosure: { id: 'raw-read-disclosure', text: '', label: 'Unknown' },", "fast"),
]

# A survivor that no input can kill is recorded as equivalent, with the reason; it still counts as survived.
EQUIVALENT: dict[str, str] = {}


def command(suite: str) -> list[str]:
    base = ["node", "node_modules/vitest/vitest.mjs", "run", "--project", "unit", "--project", "integration"]
    return base + FAST if suite == "fast" else base + RENDER_TESTS + ["-t", RENDER_FILTER]


def run_tests(suite: str) -> tuple[int, int, int]:
    env = {**os.environ, "TMPDIR": "/home/orca/.tmp/d11disc"}
    out = subprocess.run(command(suite), cwd=ROOT, env=env, capture_output=True, text=True, timeout=1800)
    text = re.sub(r"\x1b\[[0-9;]*m", "", out.stdout + out.stderr)
    failed = re.search(r"Tests\s+(\d+) failed", text)
    passed = re.search(r"Tests\s+(?:\d+ failed \| )?(\d+) passed", text)
    files_failed = re.search(r"Test Files\s+(\d+) failed", text)
    return (int(failed[1]) if failed else 0), (int(passed[1]) if passed else 0), (int(files_failed[1]) if files_failed else 0)


def main() -> int:
    only = set(sys.argv[1:])
    commit = subprocess.run(["git", "-C", str(ROOT), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    if subprocess.run(["git", "-C", str(ROOT), "status", "--porcelain", "--", *FILES], capture_output=True, text=True).stdout:
        sys.exit("a mutated file has uncommitted changes")
    baseline = {}
    for suite in ("fast", "render"):
        failed, passed, files_failed = run_tests(suite)
        if failed or files_failed or not passed:
            sys.exit(f"baseline {suite} is not green: {failed} failed, {passed} passed, {files_failed} files failed")
        baseline[suite] = passed
    results = []
    for ident, rel, old, new, suite in MUTANTS:
        if only and ident not in only:
            continue
        path = ROOT / rel
        original = path.read_bytes()
        text = original.decode("utf-8")
        if text.count(old) != 1:
            sys.exit(f"{ident}: fragment occurs {text.count(old)} times")
        try:
            path.write_bytes(text.replace(old, new).encode("utf-8"))
            failed, passed, files_failed = run_tests(suite)
        finally:
            path.write_bytes(original)
        outcome = "killed" if failed > 0 else "errored" if files_failed > 0 else "survived"
        print(f"{ident}: {outcome} ({failed} failed, {passed} passed, {files_failed} files failed)", flush=True)
        entry = {"id": ident, "file": rel, "old": old, "new": new, "command": " ".join(command(suite)), "outcome": outcome,
                 "failedTests": failed, "passedTests": passed, "failedFiles": files_failed}
        if outcome == "survived" and ident in EQUIVALENT:
            entry["equivalent"] = EQUIVALENT[ident]
        results.append(entry)
    record = {
        "format": "syzygy-mutation-run/1", "bead": "syzygy-bvtl", "commit": commit,
        "commands": {suite: " ".join(command(suite)) for suite in ("fast", "render")},
        "environment": "TMPDIR=/home/orca/.tmp/d11disc",
        "baseline": {"rule": "every test passed before mutation", "passedTests": baseline},
        "killRule": "killed only when vitest reports at least one failed test; a load or collection failure with no failed test is errored",
        "mutants": results,
        "summary": {"total": len(results), "killed": sum(r["outcome"] == "killed" for r in results),
                    "survived": sum(r["outcome"] == "survived" for r in results), "errored": sum(r["outcome"] == "errored" for r in results),
                    "equivalent": sum("equivalent" in r for r in results)},
    }
    date = datetime.date.today().isoformat()
    out = ROOT / f"docs/evidence/syzygy-bvtl/mutants-{date}.json"
    out.write_text(json.dumps(record, indent=2) + "\n")
    print(f"wrote {out.relative_to(ROOT)}: {record['summary']}")
    summary = record["summary"]
    return 0 if summary["killed"] + summary["equivalent"] == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
