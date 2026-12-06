#!/usr/bin/env python3
"""Mutation pass for syzygy-fnry.10 with syzygy-3efd.49 (REQ-polaris-generation-034 version 2.99).

Each mutant replaces one fragment (`old`, which must occur exactly once) with `new` in one source file, runs the named vitest files with the
JSON reporter, and restores the file byte for byte. A mutant is killed only when at least one test failed (`numFailedTests` > 0); a suite
that fails to load, or reports no test, counts as survived. Writes `mutation-<date>.json` beside this script with every mutant's file,
old and new fragment, test files, outcome and counts, and the commit it ran at. The tree must be clean before it starts.

Usage: python3 docs/evidence/syzygy-fnry-10/mutate.py --date 2026-12-06
"""
import argparse
import json
import os
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
HERE = pathlib.Path(__file__).resolve().parent
P = 'packages/polaris-dossier/src/'
A = 'apps/three-surface-poc/src/polaris-generation/'
PART_T = [P + 'subsystem-partition.test.ts', P + 'subsystem-coverage.test.ts']
COV_T = [P + 'subsystem-coverage.test.ts']
SCHEMA_T = [P + 'subsystem-schema.test.ts']
PAGE_T = [A + 'dossier-subsystems.test.ts']
RENDER_T = [P + 'render.test.ts']
RECORD_T = [P + 'subsystem-record.test.ts']

MUTANTS = [
    ('M01', P + 'subsystem-partition.ts', "minimum: 2, maximum: 500", "minimum: 1, maximum: 500", PART_T),
    ('M02', P + 'subsystem-partition.ts', "minimum: 2, maximum: 500", "minimum: 2, maximum: 501", PART_T),
    ('M03', P + 'subsystem-partition.ts', "if (blobs.length > SUBSYSTEM_PARTITION.blobs &&", "if (blobs.length >= SUBSYSTEM_PARTITION.blobs &&", PART_T),
    ('M04', P + 'subsystem-partition.ts', "const rooted = basis === 'whole' || blobs.some(", "const rooted = true || blobs.some(", PART_T),
    ('M05', P + 'subsystem-partition.ts', "  const leftOut = leftOutDirs.length;", "  const leftOut = 0;", PART_T),
    ('M06', P + 'subsystem-partition.ts', "    if (unit.leftOut) unitLeftOut.add(dir);\n", "", PART_T),
    ('M07', P + 'subsystem-partition.ts', "const outer = unitDirs.filter((dir) => !unitDirs.some(", "const outer = unitDirs.filter((dir) => true || !unitDirs.some(", PART_T),
    ('M08', P + 'subsystem-partition.ts', "if (imports.state !== 'derived' || imports.scanned === 0) return null;", "if (imports.state !== 'derived') return null;", PART_T),
    ('M09', P + 'subsystem-partition.ts', "if (from === null || to === null || from.id === to.id) continue;", "if (from === null || to === null) continue;", PART_T),
    ('M10', P + 'subsystem-partition.ts', "b.centrality - a.centrality || a.i - b.i", "b.centrality - a.centrality || b.i - a.i", PART_T),
    ('M11', P + 'subsystem-partition.ts', "subsystem.path.length > best.path.length", "subsystem.path.length < best.path.length", PART_T),
    ('M12', P + 'subsystem-partition.ts', "if (entries === null) return subsystemPartitionUnknown(why);", "if (entries === null) entries = [];", PART_T),
    ('M13', P + 'subsystem-coverage.ts', "    if (seen.has(subsystem.id)) {", "    if (false) {", COV_T),
    ('M14', P + 'subsystem-coverage.ts', "if (subsystem.centrality! > least) {", "if (subsystem.centrality! >= least) {", COV_T),
    ('M15', P + 'subsystem-coverage.ts', "subsystemOf(partition, citation.path)?.id !== subsystem.id", "subsystemOf(partition, citation.path) === null", COV_T),
    ('M16', P + 'subsystem-coverage.ts', "uncovered: partition.subsystems.length - seen.size", "uncovered: 0", COV_T),
    ('M17', P + 'subsystem-coverage.ts', "if (partition.ranking === 'derived' && carded.length > 0) {", "if (carded.length > 0) {", COV_T),
    ('M18', P + 'subsystem-coverage.ts', "const last = carded.reduce((a, b) => (b.rank! > a.rank! ? b : a));", "const last = carded[0]!;", COV_T),
    ('M19', P + 'draft-schema.ts', "responsibilities: list(ref('paragraph'), 1, 6)", "responsibilities: list(ref('paragraph'), 1, 7)", SCHEMA_T),
    ('M20', P + 'draft-schema.ts', "reason: one('deferred-by-budget')", "reason: handle", SCHEMA_T),
    ('M21', P + 'draft-schema.ts', "required: [...top.required, 'subsystems']", "required: [...top.required]", SCHEMA_T),
    ('M22', P + 'check-derive.ts', "  if (hasSubsystemForm(doc['schemaVersion']) && isRecord(doc['subsystems'])) {\n    list(doc['subsystems']['cards'])",
     "  if (false && isRecord(doc['subsystems'])) {\n    list(doc['subsystems']['cards'])", SCHEMA_T),
    ('M23', P + 'check-derive.ts', "  if (!hasSubsystemForm(doc['schemaVersion']) && Object.hasOwn(body, 'subsystems')) {", "  if (false) {", SCHEMA_T),
    ('M24', P + 'check-derive.ts', "add({ kind: 'field-version', at: '$.subsystems', detail:", "void ({ kind: 'field-version', at: '$.subsystems', detail:", RENDER_T),
    ('M25', P + 'check.ts', "...(subsystemPartition === undefined ? {} : { subsystemPartition, subsystemCoverage: subsystemReceipt! }),",
     "...(subsystemPartition === undefined ? {} : { subsystemCoverage: subsystemReceipt! }),", RENDER_T),
    ('M26', P + 'check.ts', "    for (const finding of covered.findings) findings.push(finding);\n", "", RENDER_T),
    ('M27', P + 'brief.ts', "    ...(historical ? [] : [SUBSYSTEM_PARAGRAPH, '']),\n", "", [P + 'brief.test.ts']),
    ('M28', P + 'reverify.ts', "  [SUBSYSTEM_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V31],\n", "  [SUBSYSTEM_BRIEF_VERSION, LOCAL_DRAFT_SCHEMA_VERSION_V30],\n", [P + 'brief.test.ts']),
    ('M29', P + 'identity-screen.ts', "'steps', 'subsystem', 'target'", "'steps', 'target'", [P + 'view-level.test.ts']),
    ('M30', P + 'render.ts', "      if (id !== undefined && !cards.has(id)) deferred.add(id);\n", "", RENDER_T),
    ('M31', A + 'dossier-subsystems.ts', "partition.ranking === 'derived' ? [...partition.subsystems].sort((a, b) => a.rank! - b.rank!) : partition.subsystems",
     "partition.subsystems", PAGE_T),
    ('M32', A + 'dossier-subsystems.ts', "Depended on by at least ${s.centrality} other subsystems.", "Depended on by ${s.centrality} other subsystems.", PAGE_T),
    ('M33', A + 'dossier-subsystems.ts', "const ranking = partition.ranking === 'unknown' ? RANKING_UNKNOWN : '';", "const ranking = '';", PAGE_T),
    ('M34', A + 'dossier-subsystems.ts', "  return card === undefined ? DEFERRED", "  return card === undefined ? ''", PAGE_T),
    ('M35', A + 'dossier-site.ts', "...(atlasPages === undefined ? [] : [ATLAS_PAGE]), ...(subsystemPages === undefined ? [] : [SUBSYSTEMS_PAGE])];",
     "...(subsystemPages === undefined ? [] : [SUBSYSTEMS_PAGE]), ...(atlasPages === undefined ? [] : [ATLAS_PAGE])];", PAGE_T),
    ('M36', A + 'dossier-site.ts', "...(subsystemPartition === undefined ? {} : { subsystemPartition: subsystemsMachine(subsystemPartition) }),", "", PAGE_T),
    # Review R-SUBSYS-SPEC-1 repairs: screening of directory names, edges under left-out directories, the record reader, the Unknown page,
    # the bounded report and the scout disclosure.
    ('M37', P + 'subsystem-partition.ts', "    if (!REGULAR_MODES.has(entry.mode) || screen.screenPath(entry.path) !== undefined) continue;\n",
     "    if (!REGULAR_MODES.has(entry.mode)) continue;\n", PART_T),
    ('M38', P + 'subsystem-partition.ts', " && !secretOrUnder(dir.split('/'), screen.isSecretPath) && !deniedOrUnder(", " && !deniedOrUnder(", PART_T),
    ('M39', P + 'subsystem-partition.ts', "    if (secretOrUnder(segments, screen.isSecretPath)) continue;\n    for (let i = 1;", "    for (let i = 1;", PART_T),
    ('M40', P + 'subsystem-partition.ts', "    const tops = candidates.filter((top) => admitted(top));", "    const tops = candidates;", PART_T),
    ('M41', P + 'subsystem-partition.ts', "    if (underLeftOut(edge.from) || underLeftOut(edge.to)) continue;\n", "", PART_T),
    ('M42', P + 'subsystem-partition.ts', "      leftOutDirs = candidates.filter((top) => !admitted(top));", "      leftOutDirs = [];", PART_T),
    ('M43', P + 'subsystem-record.ts', "  if (subsystems.some((s) => s.path !== ROOT_SUBSYSTEM && !admitted(s.path))) return unknown(SUBSYSTEM_RECORD_WHY.withheld);\n", "", RECORD_T),
    ('M44', P + 'subsystem-record.ts', "  if (named.length !== ids.size || named.some((id) => !ids.has(id))) return unknown(SUBSYSTEM_RECORD_WHY.mismatch);\n", "", RECORD_T),
    ('M45', P + 'subsystem-record.ts', "row['id'] !== `subsystem-${k + 1}`", "typeof row['id'] !== 'string'", RECORD_T),
    ('M46', P + 'subsystem-record.ts', "  if (ranked && new Set(subsystems.map((s) => s.rank)).size !== subsystems.length) return unknown(SUBSYSTEM_RECORD_WHY.malformed);\n", "", RECORD_T),
    ('M47', P + 'subsystem-record.ts', "    if (row['path'] === ROOT_SUBSYSTEM && k !== 0) return unknown(SUBSYSTEM_RECORD_WHY.malformed);\n", "", RECORD_T),
    ('M48', P + 'render.ts', "? subsystemPartitionOfRecord(subsystemMemberOfRecord(run, draftRev.revision), sized.entries, sized.screen, doc['subsystems'])",
     "? subsystemPartitionOfRecord(undefined, sized.entries, sized.screen, doc['subsystems'])", RENDER_T),
    ('M49', A + 'dossier-site.ts', "const subsystemPages = subsystemPartition !== undefined ? {", "const subsystemPages = subsystemPartition?.state === 'derived' ? {", PAGE_T),
    ('M50', A + 'dossier-subsystems.ts', "Coverage: Unknown. Cards: ${cards.cards.size}.", "Coverage: complete. Cards: ${cards.cards.size}.", PAGE_T),
    ('M51', P + 'check.ts', "...written, ...boundedSubsystems, ...reportFit,", "...written, ...reportFit,", RENDER_T),
    ('M52', P + 'render.ts', "    ...(scouts ? [{ id: 'scouts', text: SCOUT_DISCLOSURE, label: 'Inferred' as const }] : []),\n", "", RENDER_T),
    # Review R10-CODE repairs: denied directory names, control characters, the Unknown receipt text and the earlier-schema advice.
    ('M53', P + 'subsystem-partition.ts', " && !deniedOrUnder(dir, screen);", ";", PART_T + [P + 'screen.test.ts']),
    ('M54', P + 'subsystem-partition.ts', "  return segments.some((_, i) => screen.screenPath(segments.slice(0, i + 1).join('/')) === 'denied-path');",
     "  return screen.screenPath(dir) === 'denied-path';", PART_T + [P + 'screen.test.ts']),
    ('M55', P + 'subsystem-partition.ts', "holding.has(dir) && !CONTROL.test(dir) &&", "holding.has(dir) &&", PART_T),
    ('M56', P + 'subsystem-partition.ts', "const CONTROL = /[\\u0000-\\u001f\\u007f-\\u009f]/u;", "const CONTROL = /[\\u0000-\\u001f]/u;", PART_T),
    ('M57', P + 'subsystem-coverage.ts', "if (partition.state !== 'derived') return { findings: [], coverage: subsystemCoverageUnknown(partition.why) };",
     "if (partition.state !== 'derived') return { findings: [], coverage: null as unknown as SubsystemCoverageUnknown };", COV_T),
    ('M58', P + 'check.ts', "subsystemCoverage: subsystemCoverageUnknown(BOUNDED_WHY) };", "subsystemCoverage: null as unknown as SubsystemCoverageUnknown };", RENDER_T),
    ('M59', P + 'check.ts', "  const advised = earlierSchema === undefined ? plan.disclosures : [", "  const advised = true ? plan.disclosures : [", RENDER_T),
    ('M60', P + 'check.ts', "    && !hasSubsystemForm(doc['schemaVersion']) ? /-(v\\d+)$/u.exec(", "    ? /-(v\\d+)$/u.exec(", RENDER_T),
]


def git(*args: str) -> str:
    return subprocess.run(['git', '-C', str(ROOT), *args], check=True, capture_output=True, text=True).stdout.strip()


def run_tests(tests: list[str], out: pathlib.Path) -> dict:
    env = {**os.environ, 'TMPDIR': os.environ.get('TMPDIR', '/tmp')}
    if out.exists():
        out.unlink()
    subprocess.run(['npx', 'vitest', 'run', *tests, '--reporter=json', f'--outputFile={out}'], cwd=ROOT, env=env, capture_output=True, text=True, timeout=1800)
    if not out.exists():
        return {'total': 0, 'failed': 0, 'suitesFailed': None}
    report = json.loads(out.read_text())
    return {'total': report['numTotalTests'], 'failed': report['numFailedTests'], 'suitesFailed': report['numFailedTestSuites']}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--date', required=True)
    parser.add_argument('--only', nargs='*')
    args = parser.parse_args()
    if git('status', '--porcelain', '--untracked-files=no'):
        print('the tree has tracked changes; commit first', file=sys.stderr)
        return 2
    commit = git('rev-parse', 'HEAD')
    out = pathlib.Path(os.environ.get('TMPDIR', '/tmp')) / 'fnry10-vitest.json'
    rows = []
    for mid, file, old, new, tests in MUTANTS:
        if args.only and mid not in args.only:
            continue
        path = ROOT / file
        original = path.read_bytes()
        text = original.decode('utf8')
        if text.count(old) != 1:
            print(f'{mid}: the old fragment occurs {text.count(old)} times in {file}', file=sys.stderr)
            return 2
        try:
            path.write_bytes(text.replace(old, new).encode('utf8'))
            counts = run_tests(tests, out)
        finally:
            path.write_bytes(original)
        outcome = 'killed' if counts['failed'] > 0 else 'survived'
        rows.append({'id': mid, 'file': file, 'old': old, 'new': new, 'tests': tests, 'outcome': outcome, **counts})
        print(f"{mid} {outcome} failed={counts['failed']} total={counts['total']}", flush=True)
    if git('status', '--porcelain', '--untracked-files=no'):
        print('a source was not restored', file=sys.stderr)
        return 2
    killed = sum(1 for r in rows if r['outcome'] == 'killed')
    record = {
        'subject': 'REQ-polaris-generation-034 version 2.99 implementation (syzygy-fnry.10 with syzygy-3efd.49)',
        'commit': commit,
        'rule': 'killed only when the named vitest files report at least one failed test; a load failure or zero tests is survived',
        'mutants': len(rows), 'killed': killed, 'survived': len(rows) - killed, 'rows': rows,
    }
    (HERE / f'mutation-{args.date}.json').write_text(json.dumps(record, indent=2) + '\n')
    print(f'{killed} of {len(rows)} killed at {commit}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
