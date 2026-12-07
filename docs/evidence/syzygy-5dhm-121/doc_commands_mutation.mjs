#!/usr/bin/env node
// Rule-6 mutation harness for syzygy-5dhm.121 (R24 slice 3: CLI commands and flags, Pole disagreement callouts, and R1 planted-drift scoring).
// Usage: node docs/evidence/syzygy-5dhm-121/doc_commands_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the R24 S3 unit test files, records the failed-test
// count read from vitest's output, and restores the file byte for byte. Refuses to start on a dirty source or test file.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const RECOGNIZE = `${SRC}/doc-commands-recognize.ts`;
const RECONCILE = `${SRC}/doc-commands.ts`;
const DOCREFS = `${SRC}/doc-references.ts`;
const SCORER = `${SRC}/benchmark-planted-drift.ts`;
const PAGE = 'apps/three-surface-poc/src/polaris-generation/dossier-docs-and-code.ts';
const POLE = 'apps/three-surface-poc/src/polaris-generation/dossier-pole-disagreements.ts';

const TESTS = [
  `${SRC}/doc-commands-recognize.test.ts`,
  `${SRC}/doc-commands.test.ts`,
  `${SRC}/benchmark-planted-drift.test.ts`,
  'apps/three-surface-poc/src/polaris-generation/dossier-docs-and-code.test.ts',
  'apps/three-surface-poc/src/polaris-generation/dossier-pole-disagreements.test.ts',
];

// [id, layer, file, old, new]
const MUTANTS = [
  // Recognizer: Markdown tables, inline cues, fences, BOM, CR, surrogates, and code-side language harvesters.
  ['malformed-markdown-read-past', 'recognizer', RECOGNIZE, 'if (recognition.malformed !== undefined) return { ok: false, parseFault: recognition.malformed.reason };', ''],
  ['bom-kept', 'recognizer', RECOGNIZE, "const lineStartOf = (lineIdx: number): number => (lineIdx === 0 && text.startsWith('\\uFEFF') ? 1 : starts[lineIdx]!);", 'const lineStartOf = (lineIdx: number): number => starts[lineIdx]!;'],
  ['bare-cr-not-a-line', 'recognizer', RECOGNIZE, 'else if (c === 0x0d || c === 0x0a) starts.push(i + 1);', 'else if (c === 0x0a) starts.push(i + 1);'],
  ['excerpt-low-surrogate-split', 'recognizer', RECOGNIZE, 'if (start > 0 && (quote.charCodeAt(start) & 0xfc00) === 0xdc00) start++;', ''],
  ['excerpt-high-surrogate-split', 'recognizer', RECOGNIZE, 'if (end < quote.length && (quote.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;', ''],
  ['table-body-fence-ignored', 'recognizer', RECOGNIZE, 'if (isFencedAt(recognition, rStart)) break;', ''],
  ['mentioned-fence-ignored', 'recognizer', RECOGNIZE, '    if (isFencedAt(recognition, from)) continue;\n    const lineStr = text.slice(from, lineEndOf(li));\n    for (const m of lineStr.matchAll(LONG_FLAG_TOKEN))', '    const lineStr = text.slice(from, lineEndOf(li));\n    for (const m of lineStr.matchAll(LONG_FLAG_TOKEN))'],
  ['inline-cue-in-span-read', 'recognizer', RECOGNIZE, 'if (spanRangesWithin(recognition, cueStart, cueEnd).length > 0) continue;', ''],
  ['inline-sentence-break-dropped', 'recognizer', RECOGNIZE, 'if (ownerHasSentenceBreak) { inlineCuesNotChecked++; continue; }', ''],
  ['inline-value-scan-uncapped', 'recognizer', RECOGNIZE, 'const scanLimit = Math.min(lineEnd, pos + QUOTE_LIMIT + 64);', 'const scanLimit = lineEnd;'],
  ['line-cache-disabled', 'recognizer', RECOGNIZE, '    let cached = lineCache.get(lo);', '    let cached: { readonly from: number; readonly lead: number; readonly quote: string } | undefined = undefined;'],
  ['flag-spec-multispan-dropped', 'recognizer', RECOGNIZE, "  const cleaned = unwrapCodeSpans(raw);\n  if (cleaned === '') return [];", "  const cleaned = raw.trim();\n  if (cleaned === '') return [];"],
  ['command-cell-multispan-dropped', 'recognizer', RECOGNIZE, "  const cleaned = unwrapCodeSpans(raw);\n  if (cleaned === '') return null;", "  const cleaned = unwrapCodeSpan(raw).trim();\n  if (cleaned === '') return null;"],
  ['object-prop-quoted-key-dropped', 'recognizer', RECOGNIZE, '    const tok = stringAt.get(trimmed.start);\n    if (tok !== undefined && tok.value === propName && tok.end <= trimmed.end) {', '    const tok = stringAt.get(trimmed.start);\n    if (false && tok !== undefined && tok.value === propName && tok.end <= trimmed.end) {'],
  ['parseargs-quoted-key-dropped', 'recognizer', RECOGNIZE, '          const tok = stringAt.get(trimmed.start);\n          if (tok !== undefined && tok.value !== null && /^[A-Za-z][A-Za-z0-9_-]*$/.test(tok.value) && tok.end <= trimmed.end) {', '          const tok = stringAt.get(trimmed.start);\n          if (false && tok !== undefined && tok.value !== null && /^[A-Za-z][A-Za-z0-9_-]*$/.test(tok.value) && tok.end <= trimmed.end) {'],
  ['parseargs-untrimmed-line-offset', 'recognizer', RECOGNIZE, "        emit('flag', flagName, trimmed.start, val);", "        emit('flag', flagName, entry.start, val);"],
  ['python-defmatch-unanchored', 'recognizer', RECOGNIZE, '        const defMatch = /^[ \\t]*(?:\\r?\\n[ \\t]*(?:@[^\\r\\n]*)?)*\\r?\\n[ \\t]*def[ \\t]+(?<fn>[a-z][a-z0-9_-]*)[ \\t]*\\(/.exec(tail);', '        const defMatch = /(?:\\r?\\n[ \\t]*@[^\\r\\n]*)*\\r?\\n[ \\t]*def[ \\t]+(?<fn>[a-z][a-z0-9_-]*)[ \\t]*\\(/.exec(tail);'],
  ['rust-fieldmatch-unanchored', 'recognizer', RECOGNIZE, '          const fieldMatch = /^(?:[ \\t\\r\\n]*#\\[[^\\]]*\\])*[ \\t\\r\\n]*(?:pub(?:\\([^)]*\\))?[ \\t]+)?(?<field>[a-z_][a-z0-9_]*)[ \\t]*:/.exec(tail);', '          const fieldMatch = /(?:[ \\t\\r\\n]*#\\[[^\\]]*\\])*[ \\t\\r\\n]*(?:pub(?:\\([^)]*\\))?[ \\t]+)?(?<field>[a-z_][a-z0-9_]*)[ \\t]*:/.exec(tail);'],
  ['rust-arg-nested-depth-ignored', 'recognizer', RECOGNIZE, "        else if (ch === '.' && depthP === 0 && depthB === 0 && depthC === 0) {", "        else if (ch === '.') {"],
  ['code-quote-not-excerpted', 'recognizer', RECOGNIZE, '    items.push({ kind, name, language, value: val.value, valueType: val.valueType, hasNonLiteralDefault: val.hasNonLiteralDefault, line: at.line, quote: at.quote });', "    items.push({ kind, name, language, value: val.value, valueType: val.valueType, hasNonLiteralDefault: val.hasNonLiteralDefault, line: at.line, quote: text.split('\\n')[at.line - 1]!.trim() });"],
  ['inline-bare-paren-prose-kept', 'recognizer', RECOGNIZE, "if (inParen && !EXPLICIT_CUE_SEP.test(m[0]) && !extracted.fromCodeSpan && (valueType === null || valueType === 'text')) {", 'if (false) {'],
  ['python-fstring-accepted', 'recognizer', RECOGNIZE, 'if (isPython && PYTHON_FORMATTED.test(raw)) return null;', ''],
  ['rust-nested-comment-unclosed', 'recognizer', RECOGNIZE, "if (text[i] === '/' && text[i + 1] === '*') { depth++; i++; }", ''],
  ['unsupported-lang-counts-data', 'recognizer', RECOGNIZE, 'if (language === undefined || NOT_CODE_LANGUAGES.has(language)) return undefined;', 'if (language === undefined) return undefined;'],
  ['js-switch-non-flag-kept', 'recognizer', RECOGNIZE, "if (LONG_FLAG_FORM.test(tok.value) && tok.value.length >= 4) emit('flag', tok.value, m.index);", "emit('flag', tok.value, m.index);"],

  // Reconciler and doc-references wiring.
  ['refused-code-secret-kept', 'reconciler', RECONCILE, 'if (refusedValue(item.name) || refusedValue(item.quote) || (item.value !== null && refusedValue(item.value))) {', 'if (false) {'],
  ['refused-doc-secret-kept', 'reconciler', RECONCILE, 'if (refusedValue(candidate.name) || refusedValue(candidate.quote) || (candidate.rawValue !== null && refusedValue(candidate.rawValue))) {', 'if (false) {'],
  ['code-filtered-not-failing-complete', 'reconciler', RECONCILE, '  const codeComplete = !codeFiltered\n    && inputs.codeSecretPathsLeftOut === 0\n    && inputs.codeFilesUnknown === 0\n    && inputs.unsupportedCodeFiles === 0;', '  const codeComplete = inputs.codeSecretPathsLeftOut === 0\n    && inputs.codeFilesUnknown === 0\n    && inputs.unsupportedCodeFiles === 0;'],
  ['unsupported-code-ignored-in-complete', 'reconciler', RECONCILE, '    && inputs.unsupportedCodeFiles === 0;', '    && true;'],
  ['code-complete-assumed', 'reconciler', RECONCILE, "      if (codeComplete) {\n        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'document-only'", "      if (true) {\n        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'document-only'"],
  ['docs-complete-assumed', 'reconciler', RECONCILE, "    if (docsComplete) {\n      allRows.push({ kind: item.kind, name: item.name, outcome: 'code-only'", "    if (true) {\n      allRows.push({ kind: item.kind, name: item.name, outcome: 'code-only'"],
  ['existence-reported-as-agrees', 'reconciler', RECONCILE, "    if (candidate.rawValue === null) {\n      allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'resolves',", "    if (candidate.rawValue === null) {\n      allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'agrees',"],
  ['code-default-not-stated-dropped', 'reconciler', RECONCILE, "    if (first.value === null && !first.hasNonLiteralDefault) {\n      allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'code-default-not-stated', doc, code: codeSideOf(first) });\n      continue;\n    }", ''],
  ['ambiguous-code-default-dropped', 'reconciler', RECONCILE, "      if (!consistent) {\n        allRows.push({ kind: candidate.kind, name: candidate.name, outcome: 'unknown', epistemic: 'unknown', unknownReason: 'ambiguous-code-default', doc, code: codeSideOf(primary) });\n        continue;\n      }", ''],
  ['code-only-mentioned-ignored', 'reconciler', RECONCILE, 'if (mentioned.has(item.name)) continue;', ''],
  ['disagrees-priority-swapped', 'reconciler', RECONCILE, "  disagrees: 0,\n  'code-only': 1,\n  'document-only': 2,\n  unknown: 3,\n  agrees: 4,\n  resolves: 5,", "  disagrees: 5,\n  'code-only': 1,\n  'document-only': 2,\n  unknown: 3,\n  agrees: 4,\n  resolves: 0,"],
  ['rows-listed-unbounded', 'reconciler', RECONCILE, 'allRows.slice(0, DOC_COMMANDS_ROWS_LISTED)', 'allRows'],
  ['doc-references-commands-omitted', 'reconciler', DOCREFS, '...(commandsAndFlags === undefined ? {} : { commandsAndFlags }),', ''],

  // Page renderer (`reference/docs-and-code.html`).
  ['page-cmd-class-rows-omitted', 'page', PAGE, '      + cmdClassRows', ''],
  ['page-cmd-doc-quote-unescaped', 'page', PAGE, '${escape(`Document (${written}) ${doc.document} at line ${doc.line} ${valuePart}:`)} <q>${escape(doc.quote)}</q>', '${escape(`Document (${written}) ${doc.document} at line ${doc.line} ${valuePart}:`)} <q>${doc.quote}</q>'],
  ['page-cmd-code-quote-unescaped', 'page', PAGE, '${escape(`Code (${code.language}) ${code.path} at line ${code.line} ${valuePart}:`)} <q>${escape(code.quote)}</q>', '${escape(`Code (${code.language}) ${code.path} at line ${code.line} ${valuePart}:`)} <q>${code.quote}</q>'],
  ['page-cmd-unknown-omitted', 'page', PAGE, '${cmdUnknownBlock}', ''],
  ['page-cmd-floor-omitted', 'page', PAGE, '${cmdFloor}', ''],
  ['page-cmd-reason-unchecked', 'page', PAGE, "const why = lookup(COMMAND_ROW_REASON, row.unknownReason, 'command row reason');", "const why = COMMAND_ROW_REASON[row.unknownReason ?? ''] ?? { reason: 'mapping-coverage-absent', words: 'unknown' };"],

  // Pole disagreement callout (`dossier-pole-disagreements.ts`).
  ['pole-non-disagree-included', 'pole-callout', POLE, "if (row.outcome !== 'disagrees' || row.doc === null || row.code === null) continue;\n      const m = matchFor(row.key,", "if (row.doc === null || row.code === null) continue;\n      const m = matchFor(row.key,"],
  ['pole-exact-tier-demoted', 'pole-callout', POLE, "if (citedPaths.has(codePath) || citedPaths.has(docPath)) return { matchedBy: 'exact-path', matchTier: 3 };", "if (citedPaths.has(codePath) || citedPaths.has(docPath)) return { matchedBy: 'exact-path', matchTier: 1 };"],
  ['pole-empty-renders-aside', 'pole-callout', POLE, "  if (selection.items.length === 0) return '';", ''],
  ['pole-doc-quote-unescaped', 'pole-callout', POLE, '(<q>${escape(item.docQuote)}</q>)', '(<q>${item.docQuote}</q>)'],
  ['pole-code-quote-unescaped', 'pole-callout', POLE, '(<q>${escape(item.codeQuote)}</q>)', '(<q>${item.codeQuote}</q>)'],
  ['pole-cap-unbounded', 'pole-callout', POLE, '  const capped = matched.slice(0, limit);', '  const capped = matched;'],
  ['pole-source-tiebreak-reversed', 'pole-callout', POLE, "    || (a.source === b.source ? 0 : a.source === 'config-default' ? -1 : 1)", '    || byCodeUnit(a.source, b.source)'],

  // R1 planted-drift benchmark scorer (`benchmark-planted-drift.ts`).
  ['scorer-invalid-bound-allowed', 'benchmark-scorer', SCORER, 'if (!Number.isFinite(precisionBound) || precisionBound <= 0 || precisionBound > 1) {', 'if (false) {'],
  ['scorer-unknown-not-fail-closed', 'benchmark-scorer', SCORER, "  if (docsAndCode === undefined || docsAndCode.state !== 'derived') {\n    return {\n      format: PLANTED_DRIFT_SCORE_FORMAT,\n      state: 'unknown',", "  if (docsAndCode === undefined || docsAndCode.state !== 'derived') {\n    return {\n      format: PLANTED_DRIFT_SCORE_FORMAT,\n      state: 'scored' as unknown as 'unknown',"],
  ['scorer-outcome-check-dropped', 'benchmark-scorer', SCORER, '  if (planted.outcome !== reported.outcome) return false;', ''],
  ['scorer-doc-value-check-dropped', 'benchmark-scorer', SCORER, '  if (planted.docValue !== undefined && planted.docValue !== reported.docValue) return false;', ''],
  ['scorer-precision-downgrade-disabled', 'benchmark-scorer', SCORER, ": classPrecision >= precisionBound ? 'observed' : 'inferred';", ": 'observed';"],
  ['scorer-cfg-submember-unknown-ignored', 'benchmark-scorer', SCORER, "  if (requiredSurfaces.has('configuration-default') && docsAndCode.configurationDefaults?.state === 'unknown') {", '  if (false) {'],
  ['scorer-cmd-submember-unknown-ignored', 'benchmark-scorer', SCORER, "  if (requiredSurfaces.has('command-flag') && docsAndCode.commandsAndFlags?.state === 'unknown') {", '  if (false) {'],
];

const out = process.argv[2];
if (!out) throw new Error('usage: doc_commands_mutation.mjs <out.json>');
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
  subject: 'R24 S3 CLI commands and flags, Pole disagreement callouts, and R1 planted-drift scoring (syzygy-5dhm.121)',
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
