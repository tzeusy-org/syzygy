// Recorded mutation run over the identity screen (syzygy-3efd.95): every string at an identity member of a submitted draft screened at
// check, a match a schema finding with fixed words, the outputs a failed draft still writes scrubbed of it, and each finding's location
// and block and citation identities screened.
// Usage: node identity_screen_mutation.mjs <worktree> <out.json> <scratch-dir> [--dry] [--only <id>,<id>]
// Each mutant replaces one fragment that occurs exactly once in its file, runs the test files of its group, and restores the source in
// `finally`. `--dry` only asserts that every fragment occurs exactly once. Never edit or commit while it runs. Adapted from
// docs/evidence/syzygy-3efd-93/finding_names_mutation.mjs.
// Run 1 (identity-screen-mutation-run1-2026-11-29.json) killed 16 of 17: no draft drew a member the report alone carries, so the report's own
// scrub survived (report-not-scrubbed). Repair: a draft with a section no figure draws, whose reader advice names the section. Run 2
// (identity-screen-mutation-run2-2026-11-29.json) killed 17 of 17. Run 3, after review R95: the screen reads every string at an identity
// member whatever its form, sessionId among them, and scrubs in one pass; the mutants cover every line R95 note 8 lists. Run 3
// (identity-screen-mutation-run3-2026-11-29.json) killed 35 of 35, one equivalent recorded.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const onlyAt = args.indexOf('--only');
const only = onlyAt === -1 ? null : new Set(args[onlyAt + 1].split(','));
const [root, out, scratch] = args.filter((arg, i) => !arg.startsWith('--') && (onlyAt === -1 || i !== onlyAt + 1));
if (!root || !out || !scratch) throw new Error('usage: node finding_names_mutation.mjs <worktree> <out.json> <scratch-dir> [--dry] [--only ids]');
fs.mkdirSync(scratch, { recursive: true });

const PKG = 'packages/polaris-dossier/src';
const SCREEN = `${PKG}/identity-screen.ts`;
const NAMES = `${PKG}/finding-names.ts`;
const CHECK = `${PKG}/check.ts`;
const UNITS = `${PKG}/finding-names.test.ts`;
const SITES = `${PKG}/view-level.test.ts`;
const TESTS = { [SCREEN]: [UNITS, SITES], [NAMES]: [UNITS, SITES], [CHECK]: [UNITS, SITES] };
const TIMEOUT_MS = 600_000;

const ALL = [
  ['sweep-off', SCREEN, 'const reason = member ? reasonOf(value) : null;', 'const reason = null as WithheldReason | null;'],
  // R95 finding 1 and note 8: the handle gate restored, so a non-handle string at an identity member goes unscreened.
  ['handle-gate', SCREEN, 'const reason = member ? reasonOf(value) : null;', 'const reason = member && /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u.test(value) && value.length <= 100 ? reasonOf(value) : null;'],
  ['throw-admitted', SCREEN, "} catch { reason = 'undecided'; }", '} catch { reason = null; }'],
  ['undecided-admitted', SCREEN, "reason = answer === 'admitted' ? null", "reason = answer !== 'withheld' ? null"],
  ['undecided-as-matched', SCREEN, "'matched' : 'undecided';", "'matched' : 'matched';"],
  ['cache-off', SCREEN, '      seen.set(value, reason);\n', '\n'],
  ['parts-not-withheld', SCREEN, "reasonOf(part) === 'matched') withhold(part, 'matched');", "reasonOf(part) === 'matched') {}"],
  ['list-items-not-members', SCREEN, 'at: `${at}[${i}]`, member });', 'at: `${at}[${i}]`, member: false });'],
  ['members-not-read', SCREEN, 'member: IDENTITY_MEMBERS.has(keys[k]!) });', 'member: false });'],
  ['member-id-dropped', SCREEN, "'from', 'id', 'lane',", "'from', 'lane',"],
  ['member-session-dropped', SCREEN, "'sections', 'sessionId', 'target',", "'sections', 'target',"],
  ['value-not-kept', SCREEN, '        withhold(value, reason);\n', '\n'],
  ['shortcut-off', SCREEN, '  if (withheld.size === 0) return value;\n', '\n'],
  ['undecided-within', SCREEN, "    if (reason !== 'matched') continue;\n", '\n'],
  ['within-off', SCREEN, '    if (byRun.size === 0) return text;\n', '    return text;\n'],
  ['longest-last', SCREEN, 'list.sort((x, y) => y.value.length - x.value.length);', 'list.sort((x, y) => x.value.length - y.value.length);'],
  ['start-boundary-off', SCREEN, '(start > 0 && isWordChar(text.charCodeAt(start)) && isWordChar(text.charCodeAt(start - 1)))', '(false)'],
  ['end-boundary-off', SCREEN, '(end < text.length && isWordChar(text.charCodeAt(end - 1)) && isWordChar(text.charCodeAt(end)))) continue;', '(false)) continue;'],
  ['array-branch-kept', SCREEN, 'if (Array.isArray(item)) { const out: unknown[] = []; for (const entry of item) out.push(copy(entry)); return out; }', 'if (Array.isArray(item)) return item;'],
  ['scrub-keys-kept', SCREEN, 'out[words(key)] = copy(entry);', 'out[key] = copy(entry);'],
  ['scrub-strings-kept', SCREEN, "if (typeof item === 'string') return words(item);", "if (typeof item === 'string') return item;"],
  ['check-findings-dropped', CHECK, '  for (const finding of identities.findings) findings.push(finding);\n', '\n'],
  ['check-reads-stripped', CHECK, 'withheldIdentityFindings(submitted, admitOf(screen))', 'withheldIdentityFindings(doc, admitOf(screen))'],
  ['record-not-scrubbed', CHECK, '  }, identities.values);\n', '  }, new Map<string, WithheldReason>());\n'],
  ['report-not-scrubbed', CHECK, '  }, identities.values) };\n', '  }, new Map<string, WithheldReason>()) };\n'],
  ['at-member-kept', NAMES, '(/^[0-9]+$/u.test(word) || clear(word, true) ? word : AT_MEMBER_WITHHELD)', '(word)'],
  ['at-index-screened', NAMES, '(/^[0-9]+$/u.test(word) || clear(word, true) ? word : AT_MEMBER_WITHHELD)', '(clear(word, true) ? word : AT_MEMBER_WITHHELD)'],
  ['at-shape-kept', NAMES, "clear(named.replace(/\\[[0-9]+\\]/gu, '[]'), false)", 'clear(named, false)'],
  ['at-whole-kept', NAMES, "? named : '$';", '? named : named;'],
  ['fast-path-off', NAMES, '    if (at === finding.at && detail === finding.detail && keepBlock && keepCitation) { out.push(finding); continue; }\n', '\n'],
  ['block-id-kept', NAMES, 'const keepBlock = finding.blockId === undefined || clear(finding.blockId, false);', 'const keepBlock = true;'],
  ['block-id-denied-words', NAMES, 'const keepBlock = finding.blockId === undefined || clear(finding.blockId, false);', 'const keepBlock = finding.blockId === undefined || clear(finding.blockId, true);'],
  ['citation-id-kept', NAMES, 'const keepCitation = finding.citationId === undefined || clear(finding.citationId, false);', 'const keepCitation = true;'],
  ['citation-id-denied-words', NAMES, 'const keepCitation = finding.citationId === undefined || clear(finding.citationId, false);', 'const keepCitation = finding.citationId === undefined || clear(finding.citationId, true);'],
  ['member-order-moved', NAMES, 'for (const [key, value] of Object.entries(finding)) {', 'for (const [key, value] of Object.entries(finding).reverse()) {'],
];
// A document that does not parse is undefined, and the screen reads no member of it: the guard moves no finding.
const EQUIVALENT = [
  { id: 'parse-guard-off', file: CHECK, old: 'const identities = parseFault === null ? withheldIdentityFindings(', new: 'const identities = true ? withheldIdentityFindings(', why: 'Where parseFault is set, doc and so submitted are undefined, and withheldIdentityFindings(undefined) returns no finding and no value; the guard only spares the call.' },
];
const MUTANTS = only === null ? ALL : ALL.filter(([id]) => only.has(id));
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const files = [...new Set(MUTANTS.map(([, file]) => file))].sort();
// The equivalent mutants' files too, so `--only` can still check their fragments.
const originals = new Map([...new Set([...files, ...EQUIVALENT.map((m) => m.file)])].map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')]));
const wrong = [];
for (const [id, file, old] of [...MUTANTS, ...EQUIVALENT.map((m) => [m.id, m.file, m.old])]) {
  const count = originals.get(file).split(old).length - 1;
  if (count !== 1) wrong.push(`${id}: the fragment occurs ${count} times in ${file}`);
}
if (wrong.length > 0) throw new Error(wrong.join('\n'));
if (new Set(MUTANTS.map(([id]) => id)).size !== MUTANTS.length) throw new Error('a mutant id repeats');
if (dry) { process.stdout.write(`${MUTANTS.length} mutants, each fragment once\n`); process.exit(0); }
const restoreAll = () => { for (const [file, text] of originals) fs.writeFileSync(path.join(root, file), text); };
process.on('SIGINT', () => { restoreAll(); process.exit(130); });
process.on('SIGTERM', () => { restoreAll(); process.exit(143); });

async function runTests(tag, tests) {
  const report = path.join(scratch, `mutation-${tag}.json`);
  fs.rmSync(report, { force: true });
  const child = spawn('npx', ['vitest', 'run', ...tests, '--reporter=json', `--outputFile=${report}`], { cwd: root, detached: true, stdio: 'ignore' });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ } }, TIMEOUT_MS);
  const code = await new Promise((resolve) => child.on('exit', (c) => resolve(c)));
  clearTimeout(timer);
  try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ }
  const failedTests = [];
  const perFile = {};
  let total = null;
  if (fs.existsSync(report)) {
    const json = JSON.parse(fs.readFileSync(report, 'utf8'));
    total = json.numTotalTests;
    for (const result of json.testResults) {
      const failed = result.assertionResults.filter((a) => a.status === 'failed').map((a) => `${path.relative(root, result.name)} > ${a.fullName}`);
      perFile[path.relative(root, result.name)] = { passed: result.assertionResults.filter((a) => a.status === 'passed').length, skipped: result.assertionResults.filter((a) => a.status === 'skipped' || a.status === 'pending').length };
      for (const name of failed) failedTests.push(name);
      if (failed.length === 0 && result.status === 'failed') failedTests.push(`${path.relative(root, result.name)} (file failed: ${String(result.message).slice(0, 200)})`);
    }
  }
  return { code, timedOut, failedTests, total, perFile };
}

const head = await new Promise((resolve) => { const c = spawn('git', ['-C', root, 'rev-parse', 'HEAD']); let s = ''; c.stdout.on('data', (d) => { s += d; }); c.on('exit', () => resolve(s.trim())); });
const record = {
  format: 'mutation-run/1',
  ranAt: new Date().toISOString(),
  commit: head,
  subject: Object.fromEntries(files.map((file) => [file, sha(originals.get(file))])),
  command: 'npx vitest run <the test files of the mutant\'s source file> --reporter=json --outputFile=<scratch>/mutation-<id>.json',
  method: `Each mutant replaces one fragment (asserted to occur exactly once) in its file, runs the test files listed for that file under vitest with the JSON reporter, and restores every source in finally. A mutant is killed when the run exits non-zero and at least one test fails (failedTests lists each) or is stopped after ${TIMEOUT_MS / 1000} s; a run that exits non-zero with no failed test and no timeout is recorded as not run, never as killed. The unmutated baseline of each group runs first and must pass.`,
  testFiles: TESTS,
  baselines: [],
  mutants: [],
  equivalent: EQUIVALENT,
  summary: null,
};
try {
  for (const file of files) {
    const baseline = await runTests(`baseline-${path.basename(file)}`, TESTS[file]);
    record.baselines.push({ file, exitCode: baseline.code, tests: baseline.total, perFile: baseline.perFile, failedTests: baseline.failedTests });
    if (baseline.code !== 0) throw new Error(`the baseline for ${file} fails: ${baseline.failedTests.join('; ')}`);
  }
  for (const [id, file, old, replacement] of MUTANTS) {
    const started = Date.now();
    try {
      fs.writeFileSync(path.join(root, file), originals.get(file).replace(old, () => replacement));
      const result = await runTests(id, TESTS[file]);
      const killed = result.timedOut || (result.code !== 0 && result.failedTests.length > 0);
      const notRun = !result.timedOut && result.code !== 0 && result.failedTests.length === 0;
      record.mutants.push({ id, file, old, new: replacement, killed, killedBy: result.timedOut ? 'timeout' : killed ? 'tests' : null, ...(notRun ? { notRun: true } : {}), tests: result.total, failedTests: result.failedTests, seconds: Math.round((Date.now() - started) / 1000) });
      process.stdout.write(`${id}: ${killed ? 'killed' : notRun ? 'NOT RUN' : 'SURVIVED'} (${result.failedTests.length} failed${result.timedOut ? ', timeout' : ''})\n`);
    } finally {
      restoreAll();
    }
  }
} finally {
  restoreAll();
  for (const file of files) if (sha(fs.readFileSync(path.join(root, file))) !== record.subject[file]) throw new Error(`${file} was not restored`);
  const killed = record.mutants.filter((m) => m.killed).length;
  record.summary = { mutants: record.mutants.length, killed, survived: record.mutants.length - killed, byTimeout: record.mutants.filter((m) => m.killedBy === 'timeout').length, equivalentNotRun: EQUIVALENT.length };
  fs.writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`);
}
