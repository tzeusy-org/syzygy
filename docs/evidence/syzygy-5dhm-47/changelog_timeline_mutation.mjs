#!/usr/bin/env node
// Rule-6 mutation run for syzygy-5dhm.47 (REQ-polaris-generation-034 version 2.61 changelog timeline).
// Usage: node docs/evidence/syzygy-5dhm-47/changelog_timeline_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the changelog test files (or, for a mutant naming the
// browser tier, the 390-pixel browser test alone), records the failed-test count read from vitest's output, and restores the file byte for
// byte. Refuses to start on a dirty source or test file.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const RECOGNIZE = `${SRC}/changelog-recognize.ts`;
const MEMBER = `${SRC}/changelog-timeline.ts`;
const RULES = `${SRC}/derive-rules.ts`;
const PAGE = 'apps/three-surface-poc/src/polaris-generation/dossier-changelog-timeline.ts';
const SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts';
const UNIT = [`${SRC}/changelog-recognize.test.ts`, `${SRC}/changelog-timeline.test.ts`, 'apps/three-surface-poc/src/polaris-generation/dossier-changelog-timeline.test.ts'];
const BROWSER = ['--project', 'e2e', 'apps/three-surface-poc/src/polaris-generation/dossier-changelog-timeline.browser.test.ts'];
const R = String.raw;

// [id, layer, file, old, new, tier?]
const MUTANTS = [
  // Candidates and forms.
  ['name-news-dropped', 'recognizer', RULES, "'HISTORY', 'NEWS', 'RELEASES'", "'HISTORY', 'RELEASES'"],
  ['form-rst-read-as-text', 'recognizer', RULES, "    rst: ['.rst'],\n", "    rst: [],\n"],
  // The heading grammar and its dates.
  ['grammar-word-dropped', 'recognizer', RECOGNIZE, R`'^\\[?(?:[A-Za-z][A-Za-z0-9_.-]* +)?v?(`, R`'^\\[?v?(`],
  ['grammar-prerelease-dropped', 'recognizer', RECOGNIZE, R`(?:(?:a|b|rc|\\.dev|\\.post)[0-9]+)?`, ''],
  ['grammar-link-target-dropped', 'recognizer', RECOGNIZE, R`\\]?(?:\\([^()\\s]*\\))?'`, R`\\]?'`],
  ['grammar-tag-suffix-dropped', 'recognizer', RECOGNIZE, R`(?:[ \\t]+\\[[A-Za-z -]+\\])?$`, '$'],
  ['grammar-not-anchored-at-end', 'recognizer', RECOGNIZE, R`[A-Za-z -]+\\])?$`, R`[A-Za-z -]+\\])?`],
  ['date-dmy-dropped', 'recognizer', RECOGNIZE, '|[0-9]{1,2} (?:${MONTH}) [0-9]{4}`;', '`;'],
  ['date-month-range-unchecked', 'recognizer', RECOGNIZE, 'if (m < 1 || m > 12 || d < 1) return null;', 'if (d < 1) return null;'],
  ['date-leap-every-fourth', 'recognizer', RECOGNIZE, 'const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;', 'const leap = y % 4 === 0;'],
  ['date-written-as-calendar', 'recognizer', RECOGNIZE, 'date: writtenDate === null ? null : calendarDate(writtenDate)', 'date: writtenDate'],
  // Lines and quotes.
  ['line-bare-cr-ignored', 'recognizer', RECOGNIZE, R`.split(/\r\n|\r|\n/u)`, R`.split(/\r?\n/u)`],
  ['line-bom-kept', 'recognizer', RECOGNIZE, '? text.slice(1) : text)', '? text : text)'],
  ['line-number-zero-based', 'recognizer', RECOGNIZE, 'line: index + 1,', 'line: index,'],
  ['quote-untrimmed', 'recognizer', RECOGNIZE, R`quote: lines[index]!.replace(/^[ \t]+|[ \t]+$/gu, '')`, 'quote: lines[index]!'],
  // The headings each form names.
  ['md-fence-ignored', 'recognizer', RECOGNIZE, 'if (open !== null && !(', 'if (false && !('],
  ['md-fence-backtick-info-rule-dropped', 'recognizer', RECOGNIZE, " && !(open[1]![0] === '`' && open[2]!.includes('`'))", ''],
  ['md-fence-close-char-ignored', 'recognizer', RECOGNIZE, 'close[1]![0] === fence.char && ', ''],
  ['md-atx-closing-kept', 'recognizer', RECOGNIZE, R`(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/u;`, R`(?:[ \t]+(.*?))?[ \t]*$/u;`],
  ['md-setext-dropped', 'recognizer', RECOGNIZE, 'if (next !== undefined && SETEXT_UNDERLINE.test(next)', 'if (false && SETEXT_UNDERLINE.test(next)'],
  ['md-setext-indent-unbounded', 'recognizer', RECOGNIZE, R`&& /^ {0,3}[^ \t]/u.test(line)) {`, ') {'],
  ['rst-short-underline-taken', 'recognizer', RECOGNIZE, 'if (next.trimEnd().length >= line.trim().length)', 'if (true)'],
  ['rst-indented-title-taken', 'recognizer', RECOGNIZE, R`|| /^[ \t]/u.test(line) || RST_UNDERLINE.test(line)`, '|| RST_UNDERLINE.test(line)'],
  ['text-indented-line-taken', 'recognizer', RECOGNIZE, R`if (!blank(line) && !/^[ \t]/u.test(line))`, 'if (!blank(line))'],
  ['text-hash-run-kept', 'recognizer', RECOGNIZE, R`line.replace(/^#{1,6}[ \t]+/u, '')`, 'line'],
  // The member's dispositions, value checks, limits and labels.
  ['member-secret-path-read', 'member', MEMBER, "if (secretOrUnder(path.split('/'), isSecretPath)) { secretPathsLeftOut++; continue; }", ''],
  ['member-vendored-read', 'member', MEMBER, 'if (vendoredOrGeneratedPath(path)) { setApart++; continue; }', ''],
  ['member-symlink-read', 'member', MEMBER, "if (mode === '120000') { outcomes.push(unknownFile(path, form, 'symbolic-link', false)); continue; }", ''],
  ['member-class-gate-off', 'member', MEMBER, "if (unconsentedClass(screen.contentClass(path), inputs.consented) !== undefined) { outcomes.push(unknownFile(path, form, 'class-not-consented', false)); continue; }", ''],
  ['member-body-screen-off', 'member', MEMBER, "if (screened.kind === 'excluded') {", 'if (false) {'],
  ['member-redacted-read', 'member', MEMBER, "if (screened.kind === 'redacted') return unknownFile(path, form, 'redacted-body', true);", ''],
  ['member-utf8-lenient', 'member', MEMBER, "try { text = STRICT_UTF8.decode(blob.bytes); } catch { return unknownFile(path, form, 'not-utf8-text', true); }", 'text = new TextDecoder().decode(blob.bytes);'],
  ['member-no-heading-empty', 'member', MEMBER, "if (found.length === 0) return unknownFile(path, form, 'no-version-heading', true);", ''],
  ['member-length-check-off', 'member', MEMBER, 'value.length === 0 || value.length > MANIFEST_VALUE_LIMIT || ', ''],
  ['member-control-check-off', 'member', MEMBER, 'CONTROL.test(value) || ', ''],
  ['member-quote-secret-check-off', 'member', MEMBER, " || screen.screenBody(value) === 'secret-detector-match'", ''],
  ['member-read-limit', 'member', MEMBER, 'export const CHANGELOG_READ_LIMIT = 200;', 'export const CHANGELOG_READ_LIMIT = 199;'],
  ['member-listed-limit', 'member', MEMBER, 'export const CHANGELOG_LISTED = 2_000;', 'export const CHANGELOG_LISTED = 1_999;'],
  ['member-dates-unsorted', 'member', MEMBER, '(k.date === null ? [] : [k.date])).sort(byCodeUnit);', '(k.date === null ? [] : [k.date]));'],
  ['member-timeline-left-out-zero', 'member', MEMBER, 'valuesLeftOut: o.entry.valuesLeftOut ?? 0,', 'valuesLeftOut: 0,'],
  // The reference page and the site.
  ['page-label-inferred', 'page', PAGE, '`Evidence: label Observed; line ${entry.line}', '`Evidence: label Inferred; line ${entry.line}'],
  ['page-quote-unescaped', 'page', PAGE, '<q>${escape(entry.quote)}</q>', '<q>${entry.quote}</q>'],
  ['page-written-date-as-time', 'page', PAGE, 'if (entry.date !== null) return', 'if (entry.writtenDate !== null) return'],
  ['page-unknown-member-drawn', 'page', PAGE, "if (member.state !== 'derived') {", 'if (false) {'],
  ['page-floor-secret-ignored', 'page', PAGE, 'const unread = r.unknown + r.secretPathsLeftOut;', 'const unread = r.unknown;'],
  ['page-floor-refused-dropped', 'page', PAGE, '...(r.valuesLeftOut === 0 ? [] :', '...(true ? [] :'],
  ['page-file-refused-dropped', 'page', PAGE, "const refused = file.valuesLeftOut === 0 ? ''", "const refused = true ? ''"],
  ['page-none-sentence-refused-ignored', 'page', PAGE, 'const none = r.valuesLeftOut === 0 ?', 'const none = true ?'],
  ['page-no-heading-reason-moved', 'page', PAGE, "'no-version-heading': 'mapping-coverage-absent',", "'no-version-heading': 'excluded-content',"],
  ['site-page-without-record', 'page', SITE, 'const releaseTimeline = local?.derivedStructure !== undefined && local.changelogTimeline !== undefined ?', 'const releaseTimeline = local?.changelogTimeline !== undefined ?'],
  ['site-order-swapped', 'page', SITE, '...(docsAndCode === undefined ? [] : [DOCS_AND_CODE_PAGE]), ...(releaseTimeline === undefined ? [] : [CHANGELOG_TIMELINE_PAGE])',
    '...(releaseTimeline === undefined ? [] : [CHANGELOG_TIMELINE_PAGE]), ...(docsAndCode === undefined ? [] : [DOCS_AND_CODE_PAGE])'],
  ['site-machine-member-dropped', 'page', SITE, '      ...(releaseTimeline === undefined ? {} : { changelogTimeline: changelogTimelineMachine(releaseTimeline.member) }),\n', ''],
  // The 390-pixel fit, run against the browser test alone so the unit tests' literal markup does not kill it first.
  ['page-wrap-dropped-browser', 'browser', PAGE, `const WRAP = ' style="overflow-wrap:anywhere"';`, "const WRAP = '';", 'browser'],
];

const out = process.argv[2];
if (!out) throw new Error('usage: changelog_timeline_mutation.mjs <out.json>');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const files = [...new Set(MUTANTS.map((m) => m[2]))];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...files, ...UNIT, BROWSER[2]], { encoding: 'utf8' });
if (dirty !== '') throw new Error(`refusing: source or test files differ from HEAD:\n${dirty}`);

const run = (args) => {
  const result = spawnSync('npx', ['vitest', 'run', ...args], { encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 });
  const text = `${result.stdout}\n${result.stderr}`.replace(/\u001b\[[0-9;]*m/gu, '');
  const failed = Number(/Tests\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  const passed = Number(/(\d+) passed/u.exec(/Tests\s+[^\n]*/u.exec(text)?.[0] ?? '')?.[1] ?? 0);
  const fileFailures = Number(/Test Files\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  return { exit: result.status, failed, passed, fileFailures };
};
const argsOf = (tier) => (tier === 'browser' ? BROWSER : UNIT);

const baseline = { unit: run(UNIT), browser: run(BROWSER) };
for (const b of Object.values(baseline)) if (b.exit !== 0 || b.failed !== 0 || b.passed === 0) throw new Error(`baseline not green: ${JSON.stringify(baseline)}`);
const results = [];
for (const [id, layer, file, oldText, newText, tier] of MUTANTS) {
  const original = fs.readFileSync(file, 'utf8');
  const occurrences = original.split(oldText).length - 1;
  if (occurrences !== 1) { results.push({ id, layer, file, old: oldText, new: newText, outcome: 'not-applied', occurrences }); console.log(id, 'not-applied', occurrences); continue; }
  fs.writeFileSync(file, original.replace(oldText, () => newText));
  try {
    const outcome = run(argsOf(tier));
    results.push({ id, layer, file, old: oldText, new: newText, tests: tier ?? 'unit', outcome: outcome.exit !== 0 && (outcome.failed > 0 || outcome.fileFailures > 0) ? 'killed' : 'survived', ...outcome });
  } finally {
    fs.writeFileSync(file, original);
  }
  console.log(id, results.at(-1).outcome);
}
const after = { unit: run(UNIT), browser: run(BROWSER) };
const record = {
  subject: 'REQ-polaris-generation-034 version 2.61 changelog timeline (syzygy-5dhm.47)',
  rule: 'AGENTS.md verification rule 6',
  commit,
  files,
  tests: { unit: UNIT, browser: BROWSER },
  command: { unit: `npx vitest run ${UNIT.join(' ')}`, browser: `npx vitest run ${BROWSER.join(' ')}` },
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
