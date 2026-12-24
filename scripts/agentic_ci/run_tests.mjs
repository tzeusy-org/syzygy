// Runs one group of tests for the gate and proves the whole group ran (CC-LAND-3). Usage, from the repository root:
//   node scripts/agentic_ci/run_tests.mjs <unit|integration|integration-nested|browser|system> [whole|<workspace>]
//   node scripts/agentic_ci/run_tests.mjs plan
//
// A scope runs one part of a group: the tests of one workspace, in a copy that holds only what the workspace may see (reuse.py), or
// the tests that need the whole tree. `plan` counts the files of every part.
//
// The files a group must run come from vitest.tiers.ts and the tree, never from what Vitest chose to report. The run fails when a
// file is missing, extra, empty or failed, when a test is skipped that checks.json does not name, or when Vitest's exit status and
// its report disagree. It prints exactly one line starting `gate-tests `, which the gate reads.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ROOTED, WALKS } from '../../ci-selection.ts';
import { CANARY_TEST } from '../../read-census-canaries.ts';
import { SYSTEM_TEST_SUFFIX, filesOfTier, testFiles } from '../../vitest.tiers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const VITEST = join(ROOT, 'node_modules/vitest/vitest.mjs');
const BROWSER_LIFETIME = 'apps/three-surface-poc/src/cdp-browser.browser.test.ts';
const SYSTEM_CONFIG = 'packages/cap1-system/vitest.config.ts';

/** Every reason the reports do not prove that exactly `expected` ran and passed; `skipped` are the tests that did not run. */
export function judge(expected, reports, allowedSkips) {
  const problems = [];
  const counts = { files: 0, passed: 0, failed: 0, skipped: 0 };
  const seen = [];
  const allowed = new Set(allowedSkips);
  const usedSkips = new Set();
  if (expected.length === 0) problems.push('no test file is expected, so nothing would be proven');
  for (const { status, report } of reports) {
    if (report === null || !Array.isArray(report.testResults)) {
      problems.push(`a test run left no readable report (exit ${status})`);
      continue;
    }
    if ((status === 0) !== (report.success === true)) problems.push(`the exit status (${status}) and the report (success ${report.success}) disagree`);
    else if (status !== 0) problems.push(`a test run failed (exit ${status})`);
    for (const file of report.testResults) {
      seen.push(file.name);
      counts.files += 1;
      const tests = file.assertionResults ?? [];
      let ran = 0;
      for (const test of tests) {
        if (test.status === 'passed') { counts.passed += 1; ran += 1; } else if (test.status === 'failed') { counts.failed += 1; ran += 1; } else {
          counts.skipped += 1;
          const id = `${file.name} > ${test.fullName}`;
          if (allowed.has(id)) usedSkips.add(id); else problems.push(`did not run (${test.status}): ${id}`);
        }
      }
      if (ran === 0) problems.push(`${file.name}: ran no test`);
      if (file.status !== 'passed') problems.push(`${file.name}: ${file.status}`);
    }
  }
  const want = new Set(expected);
  const got = new Set(seen);
  if (got.size !== seen.length) problems.push('a test file ran twice');
  for (const path of want) if (!got.has(path)) problems.push(`${path}: expected, but did not run`);
  for (const path of got) if (!want.has(path)) problems.push(`${path}: ran, but does not belong to this group`);
  return { counts, problems, usedSkips: [...usedSkips] };
}

/** Vitest CLI arguments for one run, forwarding `VITEST_MAX_WORKERS` when set to a positive integer. */
export function vitestArgs(args, output, maxWorkers = process.env['VITEST_MAX_WORKERS']) {
  const workerFlag = typeof maxWorkers === 'string' && /^[1-9]\d*$/u.test(maxWorkers) ? ['--maxWorkers', maxWorkers] : [];
  return [VITEST, 'run', ...args, ...workerFlag, '--allowOnly=false', '--passWithNoTests=false', '--retry=0',
    '--reporter=default', '--reporter=json', `--outputFile.json=${output}`];
}

/** Runs Vitest. With `ownTemp`, the tests get a temporary directory of their own and must leave it empty. */
function vitest(args, ownTemp = false) {
  const directory = mkdtempSync(join(tmpdir(), 'gate-tests-'));
  const temp = mkdtempSync(join(tmpdir(), 'gt-'));
  const output = join(directory, 'report.json');
  try {
    const done = spawnSync(process.execPath, vitestArgs(args, output), { cwd: ROOT, stdio: 'inherit', ...(ownTemp ? { env: { ...process.env, TMPDIR: temp } } : {}) });
    let report = null;
    try { report = JSON.parse(readFileSync(output, 'utf8')); } catch { /* judged as a run without a report */ }
    for (const file of report?.testResults ?? []) file.name = relative(ROOT, file.name);
    return { status: done.status ?? `signal ${done.signal}`, report, left: readdirSync(temp).filter((name) => name !== 'node-compile-cache') };
  } finally {
    rmSync(directory, { recursive: true, force: true });
    rmSync(temp, { recursive: true, force: true });
  }
}

/**
 * Runs `tests` while recording what each test file reads, then proves `test:affected` would pick that file for a change to
 * anything it read. Returns what is wrong with the selection rules.
 */
function withReadCensus(tests, flags) {
  const directory = mkdtempSync(join(tmpdir(), 'gate-census-'));
  process.env['SYZYGY_READ_CENSUS'] = directory;
  try {
    const reports = tests.map((run) => run());
    const done = spawnSync(process.execPath, [join(ROOT, 'scripts/check_read_census.mjs'), directory, ...flags], { cwd: ROOT, stdio: 'inherit' });
    return { reports, problems: done.status === 0 ? [] : [`the read census failed (exit ${done.status}): affected-test selection would miss a test`] };
  } finally {
    delete process.env['SYZYGY_READ_CENSUS'];
    rmSync(directory, { recursive: true, force: true });
  }
}

/**
 * Whether a test must see the whole tree. It must when it, or a test helper it imports, finds the real repository (`ROOTED`), or lists
 * a directory and names a parent one. A listing of a partial copy would silently hold fewer files; a read of a missing file fails.
 */
export function needsWholeTree(test, read) {
  const seen = new Set();
  const waiting = [test];
  while (waiting.length > 0) {
    const path = waiting.pop();
    const text = seen.has(path) ? undefined : read(path);
    seen.add(path);
    if (text === undefined) continue;
    if (ROOTED.test(text) || (WALKS.test(text) && /['"`]\.\.(?:\/[^'"`]*)?['"`]/u.test(text))) return true;
    for (const [, target] of text.matchAll(/\bfrom\s+['"](\.[^'"]+)['"]/gu)) {
      const imported = posix.join(posix.dirname(path), target).replace(/\.js$/u, '.ts');
      if (/test-?kit|test-support|test-fixtures|fixtures?\b|harness/u.test(imported)) waiting.push(imported);
    }
  }
  return false;
}

/** Each group's test files, by the scope that may run them: a workspace directory or `whole`. */
function planned() {
  const { nested_sandbox_tests: nested } = JSON.parse(readFileSync(join(HERE, 'checks.json'), 'utf8'));
  const files = testFiles(ROOT);
  const tier = (name) => filesOfTier(files, name).filter((path) => !path.endsWith(SYSTEM_TEST_SUFFIX));
  const present = nested.filter((path) => files.includes(path));
  const strays = present.filter((path) => !tier('integration').includes(path));
  if (strays.length > 0) throw new Error(`checks.json names nested-sandbox tests outside the integration tier: ${strays.join(', ')}`);
  const read = (path) => { try { return readFileSync(join(ROOT, path), 'utf8'); } catch { return undefined; } };
  const byScope = (paths) => {
    const scopes = {};
    for (const path of paths) (scopes[needsWholeTree(path, read) ? 'whole' : path.split('/').slice(0, 2).join('/')] ??= []).push(path);
    return scopes;
  };
  return {
    unit: byScope(tier('unit')),
    integration: byScope(tier('integration').filter((path) => !nested.includes(path))),
    'integration-nested': { whole: present },
    browser: byScope(tier('e2e')),
    system: { whole: files.filter((path) => path.endsWith(SYSTEM_TEST_SUFFIX)) },
  };
}

const PROJECT = { unit: 'unit', integration: 'integration', 'integration-nested': 'integration', browser: 'e2e' };

function main(group, scope = 'whole') {
  const groups = planned();
  if (group === 'plan') {
    const counts = Object.entries(groups).map(([name, scopes]) => [name, Object.fromEntries(Object.entries(scopes).map(([key, paths]) => [key, paths.length]))]);
    console.log(`test-plan ${JSON.stringify(Object.fromEntries(counts))}`);
    return 0;
  }
  if (!Object.hasOwn(groups, group ?? '')) {
    console.error(`usage: node scripts/agentic_ci/run_tests.mjs <plan|${Object.keys(groups).join('|')}> [whole|<workspace>]`);
    return 2;
  }
  const { allowed_skips: allowedSkips } = JSON.parse(readFileSync(join(HERE, 'checks.json'), 'utf8'));
  const expected = groups[group][scope] ?? [];
  // The browser lifetime file first and alone, so a browser that cannot start fails once and by name.
  const rest = expected.filter((path) => path !== BROWSER_LIFETIME);
  const parts = [expected.filter((path) => path === BROWSER_LIFETIME), rest].filter((part) => part.length > 0);
  const { reports, problems: missed } = group === 'system'
    // The system tests run the compiled daemon in other processes, whose reads the census cannot see.
    ? { reports: [vitest(['--config', SYSTEM_CONFIG])], problems: [] }
    : withReadCensus(parts.map((part) => () => vitest(['--project', PROJECT[group], ...part], group === 'unit')), [...(expected.includes(CANARY_TEST) ? ['--require-canaries'] : []), ...(scope === 'whole' ? [] : ['--allow-no-reads'])]);
  const { counts, problems, usedSkips } = judge(expected, reports, allowedSkips.map((entry) => entry.test));
  problems.push(...missed);
  for (const name of reports.flatMap(({ left }) => left ?? [])) problems.push(`the tests left ${name} in their temporary directory`);
  for (const problem of problems) console.log(`FAIL ${problem}`);
  for (const id of usedSkips) console.log(`allowed skip: ${id}`);
  console.log(`gate-tests ${JSON.stringify({ group, scope, ...counts, problems: problems.length })}`);
  if (reports.some(({ status }) => status === 'signal SIGKILL')) return 137; // the host ended Vitest, which says nothing about the commit
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv[2], process.argv[3]);
