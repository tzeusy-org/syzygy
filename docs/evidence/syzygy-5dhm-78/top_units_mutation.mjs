#!/usr/bin/env node
// Rule-6 mutation run for syzygy-5dhm.78 (REQ-polaris-generation-034 version 2.84, top-unit coverage).
// Usage: node docs/evidence/syzygy-5dhm-78/top_units_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the coverage, salience, check and render test files,
// records the failed-test count read from vitest's output, and restores the file byte for byte. Refuses to start on a dirty source or test
// file. Follows syzygy-5dhm.77's salience_mutation.mjs.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const COV = `${SRC}/top-unit-coverage.ts`;
const CHECK = `${SRC}/check.ts`;
const RENDER = `${SRC}/render.ts`;
const TESTS = [`${SRC}/top-unit-coverage.test.ts`, `${SRC}/salience.test.ts`, `${SRC}/check.test.ts`, `${SRC}/render.test.ts`];

// [id, layer, file, old, new]
const MUTANTS = [
  // Which units are the top units.
  ['limit-eleven', 'top', COV, 'export const TOP_UNIT_LIMIT = 10;', 'export const TOP_UNIT_LIMIT = 11;'],
  ['limit-ignored', 'top', COV, 'salience.units.slice(0, TOP_UNIT_LIMIT)', 'salience.units'],
  // What covers a unit.
  ['parts-ledger-covers', 'cover', COV, "if (!COVERING_PARTS.test(citation.at)) continue;", ''],
  ['parts-no-deep-dives', 'cover', COV, 'introduction|sections|diagrams|deepDives|taskRoutes', 'introduction|sections|diagrams|taskRoutes'],
  ['parts-unresolved-covers', 'cover', COV, 'introduction|sections|diagrams|deepDives|taskRoutes', 'introduction|sections|diagrams|deepDives|taskRoutes|unresolved'],
  ['root-path-names-unit', 'cover', COV, "return slash <= 0 ? null : path.slice(0, slash); };", "return slash <= 0 ? path : path.slice(0, slash); };"],
  // Declines.
  ['decline-blank-reason', 'decline', COV, " || reason.trim() === ''", ''],
  ['decline-no-deferred', 'decline', COV, "const DECLINING_LISTS = ['excluded', 'deferred'] as const;", "const DECLINING_LISTS = ['excluded'] as const;"],
  ['decline-slash-kept', 'decline', COV, "const unit = path.endsWith('/') ? path.slice(0, -1) : path;", 'const unit = path;'],
  ['decline-last-list-wins', 'decline', COV, 'if (!declined.has(unit)) declined.set(unit, name);', 'declined.set(unit, name);'],
  // The decision order and Unknown.
  ['unmeasured-covered', 'state', COV, "const state: TopUnitState = !measured ? 'unknown' : cited.has(row.unit)", "const state: TopUnitState = cited.has(row.unit) ? 'covered' : !measured ? 'unknown' : cited.has(row.unit)"],
  ['measured-any-null', 'state', COV, 'const measured = row.inbound !== null || row.files !== null || row.tests !== null;', 'const measured = row.inbound !== null && row.files !== null && row.tests !== null;'],
  ['declined-beats-covered', 'state', COV, "cited.has(row.unit) ? 'covered' : declined.has(row.unit) ? 'declined' : 'uncovered'", "declined.has(row.unit) ? 'declined' : cited.has(row.unit) ? 'covered' : 'uncovered'"],
  ['unknown-ranking-zero', 'state', COV, "if (salience.state !== 'derived') return { state: 'unknown', why: `the salience ranking is Unknown (${salience.why})` };",
    "if (salience.state !== 'derived') return { state: 'derived', rule: TOP_UNIT_COVERAGE, ranking: { rule: SALIENCE_RANK.id, ruleVersion: SALIENCE_RANK.version }, limit: TOP_UNIT_LIMIT, units: [], counts: { top: 0, covered: 0, declined: 0, uncovered: 0, unknown: 0 }, unitsNotListed: 0, terms: { inbound: 'unknown', files: 'unknown', tests: 'unknown' }, termsIncomplete: true };"],
  ['throw-escapes', 'state', COV, '  try { return decide(draft, salience); } catch (cause) {', '  try { return decide(draft, salience); } finally { /* mutant */ } {\n    const cause: unknown = undefined;'],
  ['terms-incomplete-false', 'state', COV, ".some((state) => state !== 'complete')", ".some((state) => state === 'unknown')"],
  // Check's advice.
  ['advice-declined-advised', 'advice', COV, "advisories: coverage.units.filter((unit) => unit.state === 'uncovered')", "advisories: coverage.units.filter((unit) => unit.state === 'uncovered' || unit.state === 'declined')"],
  ['advice-unknown-advised', 'advice', COV, "advisories: coverage.units.filter((unit) => unit.state === 'uncovered')", "advisories: coverage.units.filter((unit) => unit.state !== 'covered' && unit.state !== 'declined')"],
  ['advice-detail-words', 'advice', COV, 'is cited nowhere in the dossier\'s reading content: where', 'is cited nowhere in the dossier: where'],
  ['advice-terms-dropped', 'advice', COV, '    terms: coverage.terms,\n', ''],
  ['check-advice-dropped', 'check', CHECK, "    ...(topUnits === undefined ? {} : { topUnitAdvice: topUnits }),\n", ''],
  ['check-imports-cut', 'check', CHECK, "      : { state: 'derived', facts: importFacts.facts, scanned: importFacts.scanned, sha256: importFactsDigest(importFacts) },", "      : { state: 'unknown' },"],
  ['check-tests-cut', 'check', CHECK, '    testNames,\n  });\n}', "    testNames: { format: 'polaris-dossier-test-names/1', state: 'unknown', why: 'mutant' },\n  });\n}"],
  ['check-reader-skipped', 'check', CHECK, "      testNames = await deriveTestNames({ entries, screen, consented: checked.contentClasses, read: async (testPath) => (await testReader.readBlobs([testPath]))[0]! });",
    "      testNames = testNamesUnknown('mutant');"],
  ['check-files-unknown', 'check', CHECK, "count: fact.files, epistemic: 'observed' as const", "count: fact.files, epistemic: 'unknown' as const"],
  // The review page.
  ['page-count-dropped', 'page', RENDER, 'pages: withTopUnitCoverage(input.local.pages, topUnits), ', ''],
  ['page-group-first', 'page', COV, "(group.id === 'review-fidelity' ? [group, topUnitCoverageGroup(coverage)] : [group])", "(group.id === 'review-fidelity' ? [topUnitCoverageGroup(coverage), group] : [group])"],
  ['page-is-are', 'page', COV, "${counts.covered === 1 ? 'is' : 'are'}", "are"],
  ['page-fewer-comma', 'page', COV, 'fewer than ${coverage.limit},`', 'fewer than ${coverage.limit}`'],
  ['page-unknown-marked-inferred', 'page', COV, "items: [{ id: 'review/top-units/unknown', marking: 'unknown',", "items: [{ id: 'review/top-units/unknown', marking: 'inferred',"],
  ['page-unlisted-dropped', 'page', COV, '...(coverage.unitsNotListed > 0 ?', '...(false ?'],
  ['page-caution-dropped', 'page', COV, '...(coverage.termsIncomplete ?', '...(false ?'],
  ['page-declined-list-dropped', 'page', COV, "${unit.declinedIn === null ? '' : `, among discovery's ${unit.declinedIn} paths`}", ''],
];

const out = process.argv[2];
if (!out) throw new Error('usage: top_units_mutation.mjs <out.json>');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const files = [...new Set(MUTANTS.map((m) => m[2]))];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...files, ...TESTS], { encoding: 'utf8' });
if (dirty !== '') throw new Error(`refusing: source or test files differ from HEAD:\n${dirty}`);

const run = () => {
  const result = spawnSync('npx', ['vitest', 'run', ...TESTS], { encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 });
  const text = `${result.stdout}\n${result.stderr}`.replace(/\u001b\[[0-9;]*m/gu, '');
  const failed = Number(/Tests\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  const passed = Number(/(\d+) passed/u.exec(/Tests\s+[^\n]*/u.exec(text)?.[0] ?? '')?.[1] ?? 0);
  const fileFailures = Number(/Test Files\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  return { exit: result.status, failed, passed, fileFailures };
};

const baseline = run();
if (baseline.exit !== 0 || baseline.failed !== 0 || baseline.passed === 0) throw new Error(`baseline not green: ${JSON.stringify(baseline)}`);
const results = [];
// An optional third argument, a comma-separated list of mutant ids, runs only those (a re-run of named mutants).
const only = process.argv[3] ? new Set(process.argv[3].split(',')) : null;
for (const [id, layer, file, oldText, newText] of MUTANTS.filter((m) => only === null || only.has(m[0]))) {
  const original = fs.readFileSync(file, 'utf8');
  const occurrences = original.split(oldText).length - 1;
  if (occurrences !== 1) { results.push({ id, layer, file, old: oldText, new: newText, outcome: 'not-applied', occurrences }); console.log(id, 'not-applied', occurrences); continue; }
  fs.writeFileSync(file, original.replace(oldText, () => newText));
  try {
    const outcome = run();
    results.push({ id, layer, file, old: oldText, new: newText, outcome: outcome.exit !== 0 && (outcome.failed > 0 || outcome.fileFailures > 0) ? 'killed' : 'survived', ...outcome });
  } finally {
    fs.writeFileSync(file, original);
  }
  console.log(id, results.at(-1).outcome);
}
const after = run();
const record = {
  subject: 'REQ-polaris-generation-034 version 2.84 top-unit coverage (syzygy-5dhm.78)',
  rule: 'AGENTS.md verification rule 6',
  commit,
  files,
  tests: TESTS,
  command: `npx vitest run ${TESTS.join(' ')}`,
  baseline,
  restored: after,
  mutants: results.length,
  killed: results.filter((r) => r.outcome === 'killed').length,
  survived: results.filter((r) => r.outcome === 'survived').map((r) => r.id),
  notApplied: results.filter((r) => r.outcome === 'not-applied').map((r) => r.id),
  byLayer: Object.fromEntries([...new Set(results.map((r) => r.layer))].map((layer) => [layer, { mutants: results.filter((r) => r.layer === layer).length, killed: results.filter((r) => r.layer === layer && r.outcome === 'killed').length }])),
  results,
};
fs.writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify({ mutants: record.mutants, killed: record.killed, survived: record.survived, notApplied: record.notApplied }));
