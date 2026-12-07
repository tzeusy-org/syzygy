#!/usr/bin/env node
// Rule-6 mutation run for syzygy-5dhm.117 (R23 S2 — assertion and failure-string harvests per unit).
// Usage: node docs/evidence/syzygy-5dhm-117/invariants_and_failures_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the unit test files, records the failed-test count read
// from vitest's output, and restores the file byte for byte. Refuses to start on a dirty source or test file.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const RECOGNIZE = `${SRC}/invariants-and-failures-recognize.ts`;
const MEMBER = `${SRC}/invariants-and-failures.ts`;
const PAGE = 'apps/three-surface-poc/src/polaris-generation/dossier-cliffs.ts';
const SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts';
const TESTS = [
  `${SRC}/invariants-and-failures-recognize.test.ts`,
  `${SRC}/invariants-and-failures.test.ts`,
  'apps/three-surface-poc/src/polaris-generation/dossier-cliffs.test.ts',
];

// [id, layer, file, old, new]
const MUTANTS = [
  // Recognizer: candidates, unsupported languages, lexers, declaration filters, assertions, failure strings and error enums.
  ['candidate-bare-extension', 'recognizer', RECOGNIZE, 'lower.endsWith(ext) && lower.length > ext.length', 'lower.endsWith(ext)'],
  ['candidate-case-sensitive', 'recognizer', RECOGNIZE, 'const lower = base.toLowerCase();', 'const lower = base;'],
  ['unsupported-includes-noncode', 'recognizer', RECOGNIZE, 'if (language === undefined || NOT_CODE_LANGUAGES.has(language)) return undefined;', 'if (language === undefined) return undefined;'],
  ['unsupported-case-sensitive', 'recognizer', RECOGNIZE, 'const ext = base.slice(dot).toLowerCase();', 'const ext = base.slice(dot);'],
  ['rust-lifetime-as-string', 'recognizer', RECOGNIZE, '      if (end > 0) {\n        flush(i);\n        const inner = text.slice(i + 1, end);', '      if (end >= -1) {\n        flush(i);\n        const inner = text.slice(i + 1, Math.max(i + 1, end));'],
  ['rust-nested-comment-broken', 'recognizer', RECOGNIZE, "if (text[i] === '/' && text[i + 1] === '*') { depth++; i++; }", 'if (false) { depth++; i++; }'],
  ['rust-raw-cstring-unscanned', 'recognizer', RECOGNIZE, "if (!prevWord && (c === 'r' || ((c === 'b' || c === 'c') && next === 'r'))) {", "if (!prevWord && (c === 'r' || (c === 'b' && next === 'r'))) {"],
  ['kotlin-interp-taken', 'recognizer', RECOGNIZE, 'if (forbidDollar && /(?<!\\\\)\\$(?:[A-Za-z_\\{])/u.test(inner)) return null;', ''],
  ['kotlin-interp-nested-quote-splits', 'recognizer', RECOGNIZE, "    if (c === '$' && text[i + 1] === '{') {\n      const end = kotlinInterpEnd(text, i + 2);", "    if (false && c === '$' && text[i + 1] === '{') {\n      const end = kotlinInterpEnd(text, i + 2);"],
  ['swift-interp-nested-quote-splits', 'recognizer', RECOGNIZE, "      if (text[i + 1] === '(') {\n        const end = swiftInterpEnd(text, i + 2);", "      if (false && text[i + 1] === '(') {\n        const end = swiftInterpEnd(text, i + 2);"],
  ['csharp-interp-nested-quote-splits', 'recognizer', RECOGNIZE, "    if (c === '{') {\n      if (text[i + 1] === '{') { i++; continue; }\n      const end = csharpInterpEnd(text, i + 1);", "    if (false && c === '{') {\n      if (text[i + 1] === '{') { i++; continue; }\n      const end = csharpInterpEnd(text, i + 1);"],
  ['csharp-verbatim-interp-nested-quote-splits', 'recognizer', RECOGNIZE, "    if (interpolated && text[j] === '{') {\n      if (text[j + 1] === '{') { j++; continue; }\n      const end = csharpInterpEnd(text, j + 1);", "    if (false && interpolated && text[j] === '{') {\n      if (text[j + 1] === '{') { j++; continue; }\n      const end = csharpInterpEnd(text, j + 1);"],
  ['csharp-interp-verbatim-taken', 'recognizer', RECOGNIZE, "const value = verbatim.includes('$') || /[\\r\\n]/u.test(inner) ? null : inner.replaceAll('\"\"', '\"');", "const value = /[\\r\\n]/u.test(inner) ? null : inner.replaceAll('\"\"', '\"');"],
  ['c-define-read', 'recognizer', RECOGNIZE, '    if (ENVELOPE_PATTERNS.cMacroDefine.test(headLine)) return true;\n', ''],
  ['c-multiline-define-read', 'recognizer', RECOGNIZE, '      if (!/\\\\[ \\t]*$/u.test(prevLine)) break;\n      cur--;', '      break;'],
  ['decl-word-read', 'recognizer', RECOGNIZE, '  return DECLARATION_WORDS.has(prevWord);', '  return false;'],
  ['c-custom-type-decl-read', 'recognizer', RECOGNIZE, "  if (language === 'c') return !C_CALL_PRECEDING_WORDS.has(prevWord);", "  if (language === 'c') return DECLARATION_WORDS.has(prevWord);"],
  ['c-ptr-decl-read', 'recognizer', RECOGNIZE, "  if (language === 'c' && (trimmed.endsWith('*') || /(?<!&)&$/u.test(trimmed))) return true;\n", "  if (language === 'c' && /(?<!&)&$/u.test(trimmed)) return true;\n"],
  ['c-ref-decl-read', 'recognizer', RECOGNIZE, "  if (language === 'c' && (trimmed.endsWith('*') || /(?<!&)&$/u.test(trimmed))) return true;\n", "  if (language === 'c' && trimmed.endsWith('*')) return true;\n"],
  ['assert-unterminated-read-past', 'recognizer', RECOGNIZE, 'export function recognizeAssertions(text: string, language: EnvelopeLanguage): RecognizedAssertions {\n  const scanned = scanSource(text, language);\n  if (!scanned.ok) return { ok: false, parseFault: scanned.fault };', 'export function recognizeAssertions(text: string, language: EnvelopeLanguage): RecognizedAssertions {\n  const scanned = scanSource(text, language);\n  if (!scanned.ok) return { ok: true, assertions: [] };'],
  ['assert-comments-read', 'recognizer', RECOGNIZE, '  const spec = ASSERTION_CALL.languages[language];\n  const code = scanned.code;', '  const spec = ASSERTION_CALL.languages[language];\n  const code = text;'],
  ['assert-member-calls-dropped', 'recognizer', RECOGNIZE, '  if (spec.memberCalls.length > 0) {', '  if (false && spec.memberCalls.length > 0) {'],
  ['assert-macros-dropped', 'recognizer', RECOGNIZE, '  if (spec.macros.length > 0) {', '  if (false && spec.macros.length > 0) {'],
  ['assert-bare-calls-dropped', 'recognizer', RECOGNIZE, '  if (spec.calls.length > 0) {', '  if (false && spec.calls.length > 0) {'],
  ['assert-keywords-dropped', 'recognizer', RECOGNIZE, '  if (spec.keywords.length > 0) {', '  if (false && spec.keywords.length > 0) {'],
  ['assert-pattern-dropped', 'recognizer', RECOGNIZE, '  if (spec.allowAssertPattern) {', '  if (false && spec.allowAssertPattern) {'],
  ['assert-pattern-matches-any', 'recognizer', RECOGNIZE, '      if (!ENVELOPE_PATTERNS.assertName.test(call)) continue;\n', ''],
  ['failure-unterminated-read-past', 'recognizer', RECOGNIZE, 'export function recognizeFailureStrings(text: string, language: EnvelopeLanguage): RecognizedFailureStrings {\n  const scanned = scanSource(text, language);\n  if (!scanned.ok) return { ok: false, parseFault: scanned.fault };', 'export function recognizeFailureStrings(text: string, language: EnvelopeLanguage): RecognizedFailureStrings {\n  const scanned = scanSource(text, language);\n  if (!scanned.ok) return { ok: true, failures: [] };'],
  ['failure-nested-string-taken', 'recognizer', RECOGNIZE, '    if (depth !== 0) continue;\n', ''],
  ['failure-python-fstring-taken', 'recognizer', RECOGNIZE, "    if (depth !== 0) continue;\n    if (token.value === null || token.value.length === 0) continue;\n    if (CHAR_LITERAL_LANGUAGES.has(language) && text[token.start] === '\\'') continue;\n    if (language === 'python' && ENVELOPE_PATTERNS.pythonFormatted.test(text.slice(token.start, token.end))) continue;\n    return token;", "    if (depth !== 0) continue;\n    if (token.value === null || token.value.length === 0) continue;\n    if (CHAR_LITERAL_LANGUAGES.has(language) && text[token.start] === '\\'') continue;\n    return token;"],
  ['char-literal-in-call-taken', 'recognizer', RECOGNIZE, "    if (depth !== 0) continue;\n    if (token.value === null || token.value.length === 0) continue;\n    if (CHAR_LITERAL_LANGUAGES.has(language) && text[token.start] === '\\'') continue;", "    if (depth !== 0) continue;\n    if (token.value === null || token.value.length === 0) continue;"],
  ['char-literal-in-enum-taken', 'recognizer', RECOGNIZE, "    if (token.end > to) continue;\n    if (token.value === null || token.value.length === 0) continue;\n    if (CHAR_LITERAL_LANGUAGES.has(language) && text[token.start] === '\\'') continue;", "    if (token.end > to) continue;\n    if (token.value === null || token.value.length === 0) continue;"],
  ['c-enum-function-matched', 'recognizer', RECOGNIZE, "const namedRe = /(?<![A-Za-z0-9_])enum[ \\t]+(?:(?:class|struct)[ \\t]+)?(?<name>[A-Za-z_][A-Za-z0-9_]*)(?:[ \\t]*:[ \\t]*[A-Za-z_][A-Za-z0-9_:\\s]*)?[ \\t\\r\\n]*\\{/gu;", "const namedRe = /(?<![A-Za-z0-9_])enum[ \\t]+(?:(?:class|struct)[ \\t]+)?(?<name>[A-Za-z_][A-Za-z0-9_]*)[^{;]*\\{/gu;"],
  ['c-typedef-enum-newline-dropped', 'recognizer', RECOGNIZE, "const typedefRe = /(?<![A-Za-z0-9_])typedef[ \\t]+enum(?:[ \\t]+(?<tag>[A-Za-z_][A-Za-z0-9_]*))?[ \\t\\r\\n]*\\{/gu;", "const typedefRe = /(?<![A-Za-z0-9_])typedef[ \\t]+enum(?:[ \\t]+(?<tag>[A-Za-z_][A-Za-z0-9_]*))?[ \\t]*\\{/gu;"],
  ['enum-non-error-name-taken', 'recognizer', RECOGNIZE, '    if (!ENVELOPE_PATTERNS.errorEnumName.test(name)) return;\n', ''],
  ['enum-python-non-enum-class', 'recognizer', RECOGNIZE, "if (!ENVELOPE_PATTERNS.errorEnumName.test(enumName) || !ENVELOPE_PATTERNS.pythonEnumBase.test(m.groups!['bases']!)) continue;", "if (!ENVELOPE_PATTERNS.pythonEnumBase.test(m.groups!['bases']!)) continue;"],
  ['enum-java-semicolon-ignored', 'recognizer', RECOGNIZE, "const stopAtSemicolon = language === 'java' || language === 'kotlin';", 'const stopAtSemicolon = false;'],
  ['enum-rust-attr-string-taken', 'recognizer', RECOGNIZE, '      const str = firstPlainStringInSpan(text, strings, ident.offset + ident.name.length, seg.end, language);\n      const message', '      const str = firstPlainStringInSpan(text, strings, seg.start, seg.end, language);\n      const message'],
  ['enum-go-non-error-type', 'recognizer', RECOGNIZE, "if (member === '_' || !ENVELOPE_PATTERNS.errorEnumName.test(activeType)) continue;", "if (member === '_') continue;"],
  ['bom-kept', 'recognizer', RECOGNIZE, "source.slice(index === 0 && lines.text.startsWith('\\uFEFF') ? 1 : lines.starts[index]!", 'source.slice(lines.starts[index]!'],

  // Member: dispositions, SEC-5 screening, unsupported languages, harvest status, limits and counts.
  ['secret-path-read', 'member', MEMBER, "    if (secretOrUnder(path.split('/'), isSecretPath)) { secretPathsLeftOut++; continue; }\n", ''],
  ['vendored-read', 'member', MEMBER, '    if (vendoredOrGeneratedPath(path)) { setApart++; continue; }\n', ''],
  ['unsupported-uncounted', 'member', MEMBER, '      unsupportedCounts.set(unsupported, (unsupportedCounts.get(unsupported) ?? 0) + 1);\n', ''],
  ['symlink-read', 'member', MEMBER, "    if (mode === '120000') { outcomes.push(unknownFile(path, language, 'symbolic-link', false)); continue; }\n", ''],
  ['class-gate-dropped', 'member', MEMBER, "    if (unconsentedClass(screen.contentClass(path), inputs.consented) !== undefined) { outcomes.push(unknownFile(path, language, 'class-not-consented', false)); continue; }\n", ''],
  ['read-limit-off-by-one', 'member', MEMBER, 'if (readable >= INVARIANTS_AND_FAILURES_READ_LIMIT)', 'if (readable > INVARIANTS_AND_FAILURES_READ_LIMIT)'],
  ['batch-whole-refused', 'member', MEMBER, '  } catch (cause) {\n    if (!(cause instanceof GitObjectReadRefusal)) throw cause;\n  }\n  const out', '  } catch (cause) {\n    if (!(cause instanceof GitObjectReadRefusal)) throw cause;\n    return entries.map(() => cause);\n  }\n  const out'],
  ['batch-other-error-swallowed', 'member', MEMBER, '  } catch (cause) {\n    if (!(cause instanceof GitObjectReadRefusal)) throw cause;\n  }\n  const out: (VerifiedBlob', '  } catch (cause) {\n  }\n  const out: (VerifiedBlob'],
  ['too-large-unchecked', 'member', MEMBER, "  if (read.bytes.byteLength > MANIFEST_BLOB_LIMIT) return unknownFile(path, language, 'too-large', true);\n", ''],
  ['secret-body-read', 'member', MEMBER, "  if (screened.kind === 'excluded') {", "  if (screened.kind === 'excluded' && screened.outcome !== 'secret-detector-match') {"],
  ['value-quote-unchecked', 'member', MEMBER, '    if (refusedValue(found.quote) || refusedValue(found.call)) { leftOut++; return; }\n', ''],
  ['value-message-unchecked', 'member', MEMBER, '    if (refusedValue(found.quote) || refusedValue(found.message) || refusedValue(found.call)) { leftOut++; return; }\n', ''],
  ['value-secret-unchecked', 'member', MEMBER, " || screen.screenBody(value) === 'secret-detector-match';", ';'],
  ['value-limit-unchecked', 'member', MEMBER, ' || value.length > MANIFEST_VALUE_LIMIT', ''],
  ['harvest-status-none-with-gaps', 'member', MEMBER, "  return observedFiles > 0 && !hasGaps ? 'none-found' : 'unknown';", "  return observedFiles > 0 ? 'none-found' : 'unknown';"],
  ['harvest-status-none-when-zero-read', 'member', MEMBER, "  return observedFiles > 0 && !hasGaps ? 'none-found' : 'unknown';", "  return !hasGaps ? 'none-found' : 'unknown';"],
  ['assertions-listed-uncapped', 'member', MEMBER, 'pendingAssertions.slice(0, INVARIANTS_AND_FAILURES_LISTED)', 'pendingAssertions'],
  ['failures-listed-uncapped', 'member', MEMBER, 'pendingFailures.slice(0, INVARIANTS_AND_FAILURES_LISTED)', 'pendingFailures'],
  ['unit-without-row-dropped', 'member', MEMBER, "  for (const unit of unitFiles.keys()) {\n    rows.set(unit, { assertions: 0, failureStrings: 0, byFailureKind: { error: 0, panic: 0, log: 0, 'error-enum': 0 } });\n  }\n", "  for (const { row } of [...pendingAssertions, ...pendingFailures]) {\n    rows.set(unitOf(row.path), { assertions: 0, failureStrings: 0, byFailureKind: { error: 0, panic: 0, log: 0, 'error-enum': 0 } });\n  }\n"],

  // Page and site.
  ['page-envelope-dropped', 'page', PAGE, "  const envelopeHtml = envelope === undefined ? '' : invariantsAndFailuresSection(envelope, revision);", "  const envelopeHtml = '';"],
  ['page-unsupported-dropped', 'page', PAGE, "  const unsupportedHtml = r.unsupportedLanguages.length === 0 ? ''", "  const unsupportedHtml = true ? ''"],
  ['page-floor-without-unsupported', 'page', PAGE, '  const unread = r.unknown + r.secretPathsLeftOut + unsupportedFiles;', '  const unread = r.unknown + r.secretPathsLeftOut;'],
  ['page-floor-without-values-left-out', 'page', PAGE, "  const floor = unread === 0 && r.valuesLeftOut === 0 ? ''", "  const floor = unread === 0 ? ''"],
  ['page-failure-kind-unchecked', 'page', PAGE, "  if (!Object.hasOwn(FAILURE_KIND_WORDS, row.kind)) throw new Error('invariants-and-failures: a failure kind this version does not name');\n", ''],
  ['page-match-rule-unchecked', 'page', PAGE, "  if (!Object.hasOwn(MATCH_RULE_WORDS, row.matchRule)) throw new Error('invariants-and-failures: an assertion match rule this version does not name');\n", ''],
  ['page-file-reason-unchecked', 'page', PAGE, "  if (!Object.hasOwn(FILE_REASON, key)) throw new Error('invariants-and-failures: a file reason this version does not name');\n", ''],
  ['page-unknown-empty-claims-none', 'page', PAGE, "    : r.harvestStatus.assertions === 'none-found'\n", "    : true\n"],
  ['site-machine-dropped', 'site', SITE, '      ...(invariantsAndFailures === undefined ? {} : { invariantsAndFailures: invariantsAndFailuresMachine(invariantsAndFailures) }),\n', ''],
  ['site-page-envelope-dropped', 'site', SITE, 'cliffsPage(cliffs.member, cliffs.derived.revision, invariantsAndFailures)', 'cliffsPage(cliffs.member, cliffs.derived.revision)'],
];

const out = process.argv[2];
if (!out) throw new Error('usage: invariants_and_failures_mutation.mjs <out.json>');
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
  subject: 'syzygy-5dhm.117 R23 S2 assertion and failure-string harvests per unit',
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
