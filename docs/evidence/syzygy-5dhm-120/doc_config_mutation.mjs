#!/usr/bin/env node
// Rule-6 mutation harness for syzygy-5dhm.120 (R24 slice 2: configuration keys and defaults in both directions).
// Usage: node docs/evidence/syzygy-5dhm-120/doc_config_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the doc-config test files, records the failed-test
// count read from vitest's output, and restores the file byte for byte. Refuses to start on a dirty source or test file.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const RECOGNIZE = `${SRC}/doc-config-recognize.ts`;
const RECONCILE = `${SRC}/doc-config.ts`;
const DOCREFS = `${SRC}/doc-references.ts`;
const PAGE = 'apps/three-surface-poc/src/polaris-generation/dossier-docs-and-code.ts';
const TESTS = [
  `${SRC}/doc-config-recognize.test.ts`,
  `${SRC}/doc-config.test.ts`,
  'apps/three-surface-poc/src/polaris-generation/dossier-docs-and-code.test.ts',
];

// [id, layer, file, old, new]
const MUTANTS = [
  // Recognizer: tables, inline cues, fences, quotes, and literal comparison.
  ['malformed-markdown-read-past', 'recognizer', RECOGNIZE, 'if (recognition.malformed !== undefined) return { ok: false, parseFault: recognition.malformed.reason };', ''],
  ['bom-kept', 'recognizer', RECOGNIZE, "const lineStartOf = (lineIdx: number): number => (lineIdx === 0 && text.startsWith('\\uFEFF') ? 1 : starts[lineIdx]!);", 'const lineStartOf = (lineIdx: number): number => starts[lineIdx]!;'],
  ['bare-cr-not-a-line', 'recognizer', RECOGNIZE, 'else if (c === 0x0d || c === 0x0a) starts.push(i + 1);', 'else if (c === 0x0a) starts.push(i + 1);'],
  ['excerpt-low-surrogate-split', 'recognizer', RECOGNIZE, 'if (start > 0 && (quote.charCodeAt(start) & 0xfc00) === 0xdc00) start++;', ''],
  ['excerpt-high-surrogate-split', 'recognizer', RECOGNIZE, 'if (end < quote.length && (quote.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;', ''],
  ['table-body-fence-ignored', 'recognizer', RECOGNIZE, 'if (isFencedAt(recognition, rStart)) break;', ''],
  ['table-ambiguous-header-allowed', 'recognizer', RECOGNIZE, 'if (keyCols.length !== 1 || defCols.length !== 1 || keyCols[0] === defCols[0]) continue;', 'if (keyCols.length === 0 || defCols.length === 0) continue;'],
  ['table-empty-dash-kept', 'recognizer', RECOGNIZE, 'if (!CONFIG_KEY_FORM.test(key) || FILE_PATH_LIKE.test(key) || EMPTY_DEFAULT.test(rawValue)) {', 'if (!CONFIG_KEY_FORM.test(key) || FILE_PATH_LIKE.test(key)) {'],
  ['table-file-path-kept', 'recognizer', RECOGNIZE, 'if (!CONFIG_KEY_FORM.test(key) || FILE_PATH_LIKE.test(key) || EMPTY_DEFAULT.test(rawValue)) {', 'if (!CONFIG_KEY_FORM.test(key) || EMPTY_DEFAULT.test(rawValue)) {'],
  ['mentioned-fence-ignored', 'recognizer', RECOGNIZE, '    if (isFencedAt(recognition, from)) continue;\n    const lineStr = text.slice(from, lineEndOf(li));', '    const lineStr = text.slice(from, lineEndOf(li));'],
  ['inline-in-span-read', 'recognizer', RECOGNIZE, 'if (spanRangesWithin(recognition, cueStart, cueEnd).length > 0) continue;', ''],
  ['inline-sentence-break-dropped', 'recognizer', RECOGNIZE, 'if (SENTENCE_BREAK.test(between)) { inlineCuesNotChecked++; continue; }', ''],
  ['inline-file-path-kept', 'recognizer', RECOGNIZE, 'if (s.end <= cueStart && s.start >= lastConsumedCueEnd && CONFIG_KEY_FORM.test(s.content) && !FILE_PATH_LIKE.test(s.content)) {', 'if (s.end <= cueStart && s.start >= lastConsumedCueEnd && CONFIG_KEY_FORM.test(s.content)) {'],
  ['inline-bare-paren-prose-kept', 'recognizer', RECOGNIZE, 'if (inParen && !EXPLICIT_CUE_SEP.test(m[0]) && !extracted.fromCodeSpan && (valueType === null || valueType === \'text\')) {', 'if (false) {'],
  ['doc-non-literal-not-unknown', 'recognizer', RECOGNIZE, "if (doc.valueType === null) return { outcome: 'unknown', reason: 'doc-value-not-literal' };", "if (doc.valueType === null) return { outcome: 'disagrees' };"],
  ['code-non-literal-not-unknown', 'recognizer', RECOGNIZE, "if (code.value === null || code.valueType === null) return { outcome: 'unknown', reason: 'code-value-not-literal' };", "if (code.value === null || code.valueType === null) return { outcome: 'disagrees' };"],
  ['expression-mismatch-disagrees', 'recognizer', RECOGNIZE, "return { outcome: 'unknown', reason: 'expression-not-evaluated' };", "return { outcome: 'disagrees' };"],
  ['null-vs-literal-agrees', 'recognizer', RECOGNIZE, "if (doc.valueType === 'null' || code.valueType === 'null') return { outcome: 'disagrees' };", "if (doc.valueType === 'null' || code.valueType === 'null') return { outcome: 'agrees' };"],
  ['bool-equality-flipped', 'recognizer', RECOGNIZE, "return db === cb ? { outcome: 'agrees' } : { outcome: 'disagrees' };", "return db !== cb ? { outcome: 'agrees' } : { outcome: 'disagrees' };"],
  ['int-equality-flipped', 'recognizer', RECOGNIZE, "return di === ci ? { outcome: 'agrees' } : { outcome: 'disagrees' };", "return di !== ci ? { outcome: 'agrees' } : { outcome: 'disagrees' };"],
  ['int-radix-suffix-corrupted', 'recognizer', RECOGNIZE, "  body = /^0[xXbBoO]/.test(body)\n    ? body.replace(/[uUlLnN]{1,3}$/, '')\n    : body.replace(/[uUlLnNfFdD]{1,3}$/, '');", "  body = body.replace(/[uUlLnNfFdD]{1,3}$/, '');"],
  ['triple-quoted-string-not-refused', 'recognizer', RECOGNIZE, "  if (t.startsWith('\"\"\"') || (t.startsWith(\"'''\") && t.endsWith(\"'''\") && t.length >= 6)) return null;", ''],
  ['string-equality-flipped', 'recognizer', RECOGNIZE, "return ds === cs ? { outcome: 'agrees' } : { outcome: 'disagrees' };", "return ds !== cs ? { outcome: 'agrees' } : { outcome: 'disagrees' };"],
  ['string-vs-scalar-reclassify-dropped', 'recognizer', RECOGNIZE, "    const reclassified = classifyDocValue(unwrapped);\n    if (reclassified === null || reclassified === 'string') {\n      return { outcome: 'unknown', reason: 'incompatible-value-types' };\n    }\n    return strIsDoc\n      ? compareDefaultValues({ value: unwrapped, valueType: reclassified }, code)\n      : compareDefaultValues(doc, { value: unwrapped, valueType: reclassified });", "    const otherRaw = strIsDoc ? code.value : doc.value;\n    return unwrapped === otherRaw.trim() ? { outcome: 'agrees' } : { outcome: 'disagrees' };"],
  ['string-vs-scalar-nested-not-rejected', 'recognizer', RECOGNIZE, "    if (reclassified === null || reclassified === 'string') {\n      return { outcome: 'unknown', reason: 'incompatible-value-types' };\n    }", "    if (reclassified === null) {\n      return { outcome: 'unknown', reason: 'incompatible-value-types' };\n    }"],
  ['inline-nested-paren-depth-dropped', 'recognizer', RECOGNIZE, "      if (ch === '(') { parenDepth++; i++; continue; }\n      if (ch === ')') {\n        if (parenDepth > 0) { parenDepth--; i++; continue; }", "      if (ch === ')') {"],
  ['incompatible-types-disagrees', 'recognizer', RECOGNIZE, "  // Otherwise incompatible types (e.g. integer `30` vs text `30s`, or boolean `true` vs integer `1`): never guess.\n  return { outcome: 'unknown', reason: 'incompatible-value-types' };", "  // Otherwise incompatible types (e.g. integer `30` vs text `30s`, or boolean `true` vs integer `1`): never guess.\n  return { outcome: 'disagrees' };"],

  // Reconciler and doc-references wiring.
  ['limits-unknown-ignored', 'reconciler', RECONCILE, "if (limits.state !== 'derived') return { state: 'unknown', why: limits.why };\n\n  const refusedValue", "if (limits.state !== 'derived') return { state: 'unknown', why: '' };\n\n  const refusedValue"],
  ['refused-code-secret-kept', 'reconciler', RECONCILE, 'if (refusedValue(row.name) || refusedValue(row.quote) || (row.value !== null && refusedValue(row.value))) {', 'if (false) {'],
  ['refused-doc-secret-kept', 'reconciler', RECONCILE, 'if (refusedValue(candidate.key) || refusedValue(candidate.rawValue) || refusedValue(candidate.quote)) {', 'if (false) {'],
  ['code-complete-assumed', 'reconciler', RECONCILE, '      if (codeComplete) {\n        allRows.push({ key: candidate.key, outcome: \'document-only\'', '      if (true) {\n        allRows.push({ key: candidate.key, outcome: \'document-only\''],
  ['docs-complete-assumed', 'reconciler', RECONCILE, '    if (docsComplete) {\n      allRows.push({ key: row.name, outcome: \'code-only\'', '    if (true) {\n      allRows.push({ key: row.name, outcome: \'code-only\''],
  ['ambiguous-code-default-dropped', 'reconciler', RECONCILE, "if (!consistent) {\n        allRows.push({ key: candidate.key, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'ambiguous-code-default', doc, code: codeSideOf(first) });\n        continue;\n      }", ''],
  ['code-only-mentioned-ignored', 'reconciler', RECONCILE, 'if (mentioned.has(row.name)) continue;', ''],
  ['disagrees-priority-swapped', 'reconciler', RECONCILE, '  disagrees: 0,\n  \'code-only\': 1,\n  \'document-only\': 2,\n  unknown: 3,\n  agrees: 4,', '  disagrees: 4,\n  \'code-only\': 1,\n  \'document-only\': 2,\n  unknown: 3,\n  agrees: 0,'],
  ['rows-listed-unbounded', 'reconciler', RECONCILE, 'allRows.slice(0, DOC_CONFIG_ROWS_LISTED)', 'allRows'],
  ['doc-references-config-omitted', 'reconciler', DOCREFS, '...(configurationDefaults === undefined ? {} : { configurationDefaults }),', ''],

  // Page renderer.
  ['page-disagrees-omitted', 'page', PAGE, "${cfgSection('disagrees', 'Disagrees', 'No listed configuration default disagrees.')}", ''],
  ['page-code-only-omitted', 'page', PAGE, "${cfgSection('code-only', 'Code only', 'No listed configuration key is code only.')}", ''],
  ['page-config-doc-quote-unescaped', 'page', PAGE, '<q>${escape(doc.quote)}</q>', '<q>${doc.quote}</q>'],
  ['page-config-code-quote-unescaped', 'page', PAGE, '<q>${escape(code.quote)}</q>', '<q>${code.quote}</q>'],
  ['page-config-unknown-omitted', 'page', PAGE, '${configUnknownBlock}', ''],
  ['page-config-floor-omitted', 'page', PAGE, '${configFloor}', ''],
  ['page-config-reason-unchecked', 'page', PAGE, "const why = lookup(CONFIG_ROW_REASON, row.unknownReason, 'default row reason');", "const why = CONFIG_ROW_REASON[row.unknownReason ?? ''] ?? { reason: 'mapping-coverage-absent', words: 'unknown' };"],
];

const out = process.argv[2];
if (!out) throw new Error('usage: doc_config_mutation.mjs <out.json>');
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
  if (occurrences !== 1) {
    results.push({ id, layer, file, old: oldText, new: newText, outcome: 'not-applied', occurrences });
    console.log(id, 'not-applied', occurrences);
    continue;
  }
  fs.writeFileSync(file, original.replace(oldText, () => newText));
  try {
    const outcome = run();
    results.push({
      id, layer, file, old: oldText, new: newText,
      outcome: outcome.exit !== 0 && (outcome.failed > 0 || outcome.fileFailures > 0) ? 'killed' : 'survived',
      ...outcome,
    });
  } finally {
    fs.writeFileSync(file, original);
  }
  console.log(id, results.at(-1).outcome);
}
const after = run();
const record = {
  subject: 'R24 S2 configuration keys and defaults in both directions (syzygy-5dhm.120)',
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
  byLayer: Object.fromEntries([...new Set(results.map((r) => r.layer))].map((layer) => [
    layer,
    {
      mutants: results.filter((r) => r.layer === layer).length,
      killed: results.filter((r) => r.layer === layer && r.outcome === 'killed').length,
    },
  ])),
  results,
};
fs.writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify({ mutants: record.mutants, killed: record.killed, survived: record.survived, notApplied: record.notApplied }));
