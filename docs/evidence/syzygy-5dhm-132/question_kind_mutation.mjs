#!/usr/bin/env node
// Rule-6 mutation run for syzygy-5dhm.132 part 2 (rule `question-kind-coverage` version 1, REQ-polaris-generation-034 version 2.104).
// Usage: node docs/evidence/syzygy-5dhm-132/question_kind_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the test files below, records the failed-test count
// read from vitest's output, and restores the file byte for byte. Refuses to start on a dirty source or test file.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const RULE = `${SRC}/question-kind-coverage.ts`;
const CHECK = `${SRC}/check.ts`;
const RENDER = `${SRC}/render.ts`;
const TESTS = [`${SRC}/question-kind-coverage.test.ts`, `${SRC}/check.test.ts`, `${SRC}/render.test.ts`];
const FILTER = ['-t', 'question-kind|2.104|carries the legend and the evidence-view target once per narrative page|page types, as check does'];

// [id, layer, file, old, new]
const MUTANTS = [
  // The kinds table.
  ['K1-workflow-not-change', 'table', RULE, "workflow: ['change'], alternatives", "workflow: [], alternatives"],
  ['K2-building-blocks-not-structure', 'table', RULE, "'building-blocks': ['structure'], runtime", "'building-blocks': [], runtime"],
  ['K3-how-to-change-pillar-dropped', 'table', RULE, "'how-to-change-it': ['change'],", "'how-to-change-it': [],"],
  ['K4-security-pillar-not-limits', 'table', RULE, "'security-and-trust': ['limits']", "'security-and-trust': []"],
  ['K5-task-route-answers-nothing', 'table', RULE, "taskRoute: Object.freeze(['change'] as const)", "taskRoute: Object.freeze([] as const)"],
  ['K6-caution-callout-dropped', 'table', RULE, "'callout:caution': ['limits']", "'callout:note': ['limits']"],
  ['K7-matrix-not-rationale', 'table', RULE, "matrix: ['rationale'],", "matrix: [],"],
  ['K8-operations-not-mechanism', 'table', RULE, "'runtime-and-operations': ['mechanism', 'limits']", "'runtime-and-operations': ['limits']"],
  ['K9-timeline-answers-nothing', 'table', RULE, "timeline: ['rationale'],", ""],
  ['K10-inherited-members-read', 'table', RULE, "typeof key === 'string' && Object.hasOwn(table, key) ? table[key]! : []", "typeof key === 'string' ? table[key] ?? [] : []"],
  // The decision.
  ['D1-pre-v24-not-unknown', 'rule', RULE, "if (!hasPageViewForm(doc['schemaVersion'])) {", "if (false) {"],
  ['D2-unlisted-tree-not-unknown', 'rule', RULE, "if (facts === undefined) return { state: 'unknown'", "if (facts === null) return { state: 'unknown'"],
  ['D3-why-section-ignored', 'rule', RULE, "if (id === why) for", "if (id === '') for"],
  ['D4-diagram-home-ignored', 'rule', RULE, "if (target !== undefined) for", "if (target === '\\u0000') for"],
  ['D5-place-path-unbounded', 'rule', RULE, "add(`$.${field}[${i}]`, kinds);", "add(`$.${field}[${i}`, kinds);"],
  ['D6-reach-any-citation', 'rule', RULE, "directories.has(citation.unit) && inside(place.at, citation.at)", "directories.has(citation.unit)"],
  ['D7-declarations-read', 'rule', RULE, "  if (reading['introduction'] !== undefined) add('$.introduction', PLACE_KINDS.introduction);\n",
    "  if (reading['introduction'] !== undefined) add('$.introduction', PLACE_KINDS.introduction);\n  for (const row of list(doc['questionKinds'])) if (isRecord(row)) add('$', list(row['kinds']) as QuestionKind[]);\n"],
  ['D8-page-types-from-reading-form', 'rule', RULE, "const pages = (field: 'sections' | 'deepDives'): void => list(doc[field])", "const pages = (field: 'sections' | 'deepDives'): void => list(reading[field])"],
  ['D9-throw-escapes', 'rule', RULE, "  try { return decide(doc, reading, facts); } catch (cause) {", "  { return decide(doc, reading, facts); } try {} catch (cause) {"],
  ['D10-gap-is-any-place', 'rule', RULE, "gaps: QUESTION_KINDS.filter((kind) => placesOf[kind] === 0)", "gaps: QUESTION_KINDS.filter((kind) => placesOf[kind] < 0)"],
  // The page group.
  ['G1-group-before-top-units', 'page', RULE, "group.id === 'review-top-units' ? [group, questionKindCoverageGroup(coverage)] : [group]", "group.id === 'review-top-units' ? [questionKindCoverageGroup(coverage), group] : [group]"],
  ['G2-unknown-as-inferred', 'page', RULE, "items: [{ id: 'review/question-kinds/unknown', marking: 'unknown'", "items: [{ id: 'review/question-kinds/unknown', marking: 'inferred'"],
  ['G3-count-off', 'page', RULE, "${pairs - gaps} of ${pairs} pairs", "${pairs} of ${pairs} pairs"],
  // The wiring.
  ['W1-check-reads-stripped-doc', 'wiring', CHECK, 'questionKindCoverageReport(questionKindCoverage(paged, figureDoc, treeFacts))', 'questionKindCoverageReport(questionKindCoverage(doc, figureDoc, treeFacts))'],
  ['W5-render-reads-stripped-doc', 'wiring', RENDER, '? questionKindCoverage(paged, figureDoc,', '? questionKindCoverage(doc, figureDoc,'],
  ['W2-check-member-dropped', 'wiring', CHECK, "...(kindCoverage === undefined ? {} : { questionKindCoverageAdvice: kindCoverage }),\n", ''],
  ['W3-render-group-dropped', 'wiring', RENDER, "kindCoverage === undefined ? pages : withQuestionKindCoverage(pages, kindCoverage)", "pages"],
  ['W4-render-group-for-every-schema', 'wiring', RENDER, "const kindCoverage = hasPageViewForm(doc['schemaVersion']) ? questionKindCoverage(", "const kindCoverage = true ? questionKindCoverage("],
];

const out = process.argv[2];
if (!out) throw new Error('usage: question_kind_mutation.mjs <out.json>');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const files = [...new Set(MUTANTS.map((m) => m[2]))];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...files, ...TESTS], { encoding: 'utf8' });
if (dirty !== '') throw new Error(`refusing: source or test files differ from HEAD:\n${dirty}`);

const run = () => {
  const result = spawnSync('npx', ['vitest', 'run', '--project', 'integration', '--project', 'unit', ...TESTS, ...FILTER], { encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 });
  const text = `${result.stdout}\n${result.stderr}`.replace(/\u001b\[[0-9;]*m/gu, '');
  const failed = Number(/Tests\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  const passed = Number(/(\d+) passed/u.exec(/Tests\s+[^\n]*/u.exec(text)?.[0] ?? '')?.[1] ?? 0);
  return { exit: result.status, failed, passed };
};

const baseline = run();
if (baseline.exit !== 0 || baseline.failed !== 0 || baseline.passed === 0) throw new Error(`baseline is not green: ${JSON.stringify(baseline)}`);
const results = [];
for (const [id, layer, file, from, to] of MUTANTS) {
  const original = fs.readFileSync(file, 'utf8');
  const count = original.split(from).length - 1;
  if (count !== 1) throw new Error(`${id}: the old fragment occurs ${count} times in ${file}`);
  fs.writeFileSync(file, original.replace(from, () => to));
  let outcome;
  try { outcome = run(); } finally { fs.writeFileSync(file, original); }
  results.push({ id, layer, file, old: from, new: to, failed: outcome.failed, outcome: outcome.exit !== 0 && outcome.failed > 0 ? 'killed' : 'survived' });
  process.stderr.write(`${id}: ${results.at(-1).outcome} (${outcome.failed} failed)\n`);
}
fs.writeFileSync(out, `${JSON.stringify({
  format: 'rule-6-mutants/1', commit, check: `npx vitest run --project integration --project unit ${TESTS.join(' ')} ${FILTER.join(' ')}`,
  baseline, mutants: results,
}, null, 2)}\n`);
