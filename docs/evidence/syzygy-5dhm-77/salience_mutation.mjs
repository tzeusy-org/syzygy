#!/usr/bin/env node
// Rule-6 mutation run for syzygy-5dhm.77 (REQ-polaris-generation-034 version 2.63, the salience ranking).
// Usage: node docs/evidence/syzygy-5dhm-77/salience_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the salience, corroboration, render and page test files,
// records the failed-test count read from vitest's output, and restores the file byte for byte. Refuses to start on a dirty source or test
// file. Follows syzygy-5dhm.46's rough_edges_mutation.mjs.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const RANK = `${SRC}/salience.ts`;
const RULES = `${SRC}/derive-rules.ts`;
const RENDER = `${SRC}/render.ts`;
const PAGE = 'apps/three-surface-poc/src/polaris-generation/dossier-salience.ts';
const SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts';
const TESTS = [`${SRC}/salience.test.ts`, `${SRC}/imports-corroboration.test.ts`, `${SRC}/render.test.ts`,
  'apps/three-surface-poc/src/polaris-generation/dossier-salience.test.ts'];

// [id, layer, file, old, new]
const MUTANTS = [
  // The rule: weights, bits, formula words.
  ['weight-inbound', 'rule', RULES, 'weights: { inbound: 4, files: 1, tests: 2 },', 'weights: { inbound: 3, files: 1, tests: 2 },'],
  ['weight-tests', 'rule', RULES, 'weights: { inbound: 4, files: 1, tests: 2 },', 'weights: { inbound: 4, files: 1, tests: 1 },'],
  ['bits-off-by-one', 'rule', RANK, 'export const bits = (n: number): number => (n <= 0 ? 0 : n.toString(2).length);', 'export const bits = (n: number): number => (n <= 0 ? 0 : n.toString(2).length - 1);'],
  ['files-linear', 'rule', RANK, 'weights.files * bits(f ?? 0)', 'weights.files * (f ?? 0)'],
  ['tie-break-words', 'rule', RANK, "'ties go to the higher inbound count, then", "'ties go to the higher inbound count, and then"],
  // Inbound: which facts count, and its states.
  ['inbound-any-outcome', 'inbound', RANK, "if (fact.outcome !== 'edge' || fact.from === null", 'if (fact.from === null'],
  ['inbound-same-unit-counted', 'inbound', RANK, 'if (from === null || to === null || from === to) continue;', 'if (from === null || to === null) continue;'],
  ['inbound-root-counted', 'inbound', RANK, 'const topOf = (path: string): string | null => { const slash = path.indexOf(\'/\'); return slash < 0 ? null : path.slice(0, slash); };',
    "const topOf = (path: string): string | null => { const slash = path.indexOf('/'); return slash < 0 ? '' : path.slice(0, slash); };"],
  ['inbound-facts-not-units', 'inbound', RANK, 'inbound = new Map(names.map((unit) => [unit, sources.get(unit)?.size ?? 0]));',
    'inbound = new Map(names.map((unit) => [unit, imports.facts.filter((f) => f.outcome === \'edge\' && f.to !== null && topOf(f.to) === unit && topOf(f.from ?? \'\') !== unit).length]));'],
  ['inbound-unscanned-zero', 'inbound', RANK, 'const importsRead = imports.state === \'derived\' && imports.scanned > 0;', 'const importsRead = imports.state === \'derived\';'],
  ['inbound-complete', 'inbound', RANK, "const inboundState: SalienceTermState = importsRead ? 'partial' : 'unknown';", "const inboundState: SalienceTermState = importsRead ? 'complete' : 'unknown';"],
  ['inbound-sha-kept', 'inbound', RANK, 'importFactsSha256: importsRead && imports.state === \'derived\' ? imports.sha256 : null', 'importFactsSha256: imports.state === \'derived\' ? imports.sha256 : null'],
  ['record-scanned-ignored', 'inbound', RENDER, "const scanned = typeof member['scanned'] === 'number' && Number.isSafeInteger(member['scanned']) && member['scanned'] >= 0 ? member['scanned'] : 0;",
    'const scanned = 1;'],
  ['record-scanned-negative', 'inbound', RENDER, "Number.isSafeInteger(member['scanned']) && member['scanned'] >= 0 ? member['scanned'] : 0;", "Number.isSafeInteger(member['scanned']) ? member['scanned'] : 0;"],
  ['render-imports-unknown', 'inbound', RENDER, 'imports: importFactsOfRecord(run, draftRev.revision), testNames });', "imports: { state: 'unknown' }, testNames });"],
  // Files and tests: values and states.
  ['files-unknown-counted', 'files', RANK, "fact.epistemic === 'observed' && fact.count !== null ? fact.count : null", 'fact.count'],
  ['files-partial-complete', 'files', RANK, "known === unitFacts.length ? 'complete' : 'partial'", "'complete'"],
  ['files-unknown-partial', 'files', RANK, "known === 0 ? 'unknown' : known", 'known'],
  ['tests-root-counted', 'tests', RANK, 'const rows = new Map(testNames.units.filter((row) => row.unit !== null).map((row) => [row.unit!, row.names]));',
    "const rows = new Map(testNames.units.map((row) => [row.unit ?? 'cli', row.names]));"],
  ['tests-unknown-file-complete', 'tests', RANK, 'r.unknown > 0 || r.secretPathsLeftOut > 0 || r.valuesLeftOut > 0', 'r.secretPathsLeftOut > 0 || r.valuesLeftOut > 0'],
  ['tests-secret-complete', 'tests', RANK, 'r.unknown > 0 || r.secretPathsLeftOut > 0 || r.valuesLeftOut > 0', 'r.unknown > 0 || r.valuesLeftOut > 0'],
  ['tests-refused-complete', 'tests', RANK, 'r.unknown > 0 || r.secretPathsLeftOut > 0 || r.valuesLeftOut > 0', 'r.unknown > 0 || r.secretPathsLeftOut > 0'],
  ['tests-unlisted-complete', 'tests', RANK, "testsState = unread || testNames.unitsNotListed > 0 ? 'partial' : 'complete';", "testsState = unread ? 'partial' : 'complete';"],
  ['tests-unknown-zero', 'tests', RANK, "let testsState: SalienceTermState = 'unknown';\n  if (testNames.state === 'derived') {", "let testsState: SalienceTermState = 'unknown';\n  tests = new Map(names.map((unit) => [unit, 0]));\n  if (testNames.state === 'derived') {"],
  // The order.
  ['order-ascending', 'order', RANK, 'scored.sort((a, b) => b.score - a.score ||', 'scored.sort((a, b) => a.score - b.score ||'],
  ['order-no-inbound-key', 'order', RANK, ' || (b.inbound ?? -1) - (a.inbound ?? -1)', ''],
  ['order-no-files-key', 'order', RANK, ' || (b.files ?? -1) - (a.files ?? -1)', ''],
  ['order-name-reversed', 'order', RANK, '|| byCodeUnit(a.unit, b.unit));', '|| byCodeUnit(b.unit, a.unit));'],
  ['order-rank-zero-based', 'order', RANK, 'rank: index + 1,', 'rank: index,'],
  ['member-unknown-structure-derived', 'order', RANK, "if (structure.state !== 'derived') return salienceUnknown(", "if (structure.state !== 'derived' && false) return salienceUnknown("],
  // The page and the site.
  ['page-null-zero', 'page', PAGE, "if (value === null) return `<td data-epistemic=\"unknown\" data-unknown-reason=\"${reasonOf(state)}\">Unknown</td>`;", 'if (value === null) return `<td>0</td>`;'],
  ['page-floor-exact', 'page', PAGE, "return floors && state === 'partial' ?", "return false ?"],
  ['page-cell-reason-fixed', 'page', PAGE, "if (value === null) return `<td data-epistemic=\"unknown\" data-unknown-reason=\"${reasonOf(state)}\">Unknown</td>`;",
    'if (value === null) return `<td data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent">Unknown</td>`;'],
  ['page-term-note-dropped', 'page', PAGE, "if (state === 'complete') return '';", "if (state !== 'unknown') return '';"],
  ['page-formula-dropped', 'page', PAGE, '`<p class="salience-formula">Formula: <code>${escape(member.formula)}</code>; ${escape(member.tieBreak)}.</p>`', "''"],
  ['page-unit-unescaped', 'page', PAGE, '<th scope="row">${escape(`${unit.unit}/`)}', '<th scope="row">${unit.unit}/'],
  ['page-unknown-as-zero-in-sum', 'page', PAGE, 'unit.tests === null ? null : {', 'false ? null : {'],
  ['site-page-without-record', 'page', SITE, 'const salience = local?.derivedStructure !== undefined && local.salience !== undefined ?', 'const salience = local?.salience !== undefined ?'],
  ['site-machine-dropped', 'page', SITE, "      ...(salience === undefined ? {} : { salience: salienceMachine(salience.member) }),\n", ''],
];

const out = process.argv[2];
if (!out) throw new Error('usage: salience_mutation.mjs <out.json>');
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
for (const [id, layer, file, oldText, newText] of MUTANTS) {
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
  subject: 'REQ-polaris-generation-034 version 2.63 salience ranking (syzygy-5dhm.77)',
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
