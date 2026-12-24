// Runs one group of tests for the gate and proves the whole group ran (CC-LAND-3). Usage, from the repository root:
//   node scripts/agentic_ci/run_tests.mjs <unit|integration|integration-nested|browser|system>
//
// The files a group must run come from vitest.tiers.ts and the tree, never from what Vitest chose to report. The run fails when a
// file is missing, extra, empty or failed, when a test is skipped that checks.json does not name, or when Vitest's exit status and
// its report disagree. It prints exactly one line starting `gate-tests `, which the gate reads.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

function vitest(args) {
  const directory = mkdtempSync(join(tmpdir(), 'gate-tests-'));
  const output = join(directory, 'report.json');
  try {
    const done = spawnSync(process.execPath, [VITEST, 'run', ...args, '--allowOnly=false', '--passWithNoTests=false', '--retry=0',
      '--reporter=default', '--reporter=json', `--outputFile.json=${output}`], { cwd: ROOT, stdio: 'inherit' });
    let report = null;
    try { report = JSON.parse(readFileSync(output, 'utf8')); } catch { /* judged as a run without a report */ }
    for (const file of report?.testResults ?? []) file.name = relative(ROOT, file.name);
    return { status: done.status ?? `signal ${done.signal}`, report };
  } finally {
    rmSync(directory, { recursive: true, force: true });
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

/** The unit tier keeps its own runner, which also proves it leaves no process or temp file behind; this reads its result line. */
function unit() {
  const done = spawnSync(process.execPath, [join(ROOT, 'scripts/check_unit_tmpdir.mjs')], { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  process.stdout.write(done.stdout.split('\n').filter((line) => !/^(?:syzygy-tmpdir-report:|tmpdir-|unit-)/u.test(line)).join('\n'));
  process.stderr.write(done.stderr);
  const results = done.stdout.split('\n').filter((line) => line.startsWith('tmpdir-result ')).map((line) => JSON.parse(line.slice('tmpdir-result '.length)));
  const full = results.filter((result) => result.mode === 'full-current-unit');
  if (full.length !== 1) return { status: done.status ?? `signal ${done.signal}`, report: null };
  if (!full[0].ok) console.log(`unit runner: ${JSON.stringify({ errors: full[0].errors, problems: full[0].denominator?.problems, leftovers: full[0].census?.leftovers })}`);
  const status = { pass: 'passed', fail: 'failed' };
  return {
    status: done.status ?? `signal ${done.signal}`,
    report: {
      success: full[0].ok,
      testResults: (full[0].denominator?.collected ?? []).map((file) => ({
        name: file.path,
        status: status[file.state] ?? String(file.state),
        assertionResults: file.tests.map((test) => ({ fullName: test.name, status: status[test.state] ?? test.state })),
      })),
    },
  };
}

async function main(group) {
  const { filesOfTier, testFiles, SYSTEM_TEST_SUFFIX } = await import(join(ROOT, 'vitest.tiers.ts'));
  const { allowed_skips: allowedSkips, nested_sandbox_tests: nested } = JSON.parse(readFileSync(join(HERE, 'checks.json'), 'utf8'));
  const files = testFiles(ROOT);
  const tier = (name) => filesOfTier(files, name).filter((path) => !path.endsWith(SYSTEM_TEST_SUFFIX));
  const strays = nested.filter((path) => !tier('integration').includes(path));
  if (strays.length > 0) throw new Error(`checks.json names nested-sandbox tests outside the integration tier: ${strays.join(', ')}`);
  const groups = {
    unit: () => [tier('unit'), [unit]],
    integration: () => {
      const own = tier('integration').filter((path) => !nested.includes(path));
      return [own, [() => vitest(['--project', 'integration', ...own])]];
    },
    'integration-nested': () => [nested, [() => vitest(['--project', 'integration', ...nested])]],
    // The lifetime file first and alone, so a browser that cannot start fails once and by name.
    browser: () => {
      const rest = tier('e2e').filter((path) => path !== BROWSER_LIFETIME);
      return [tier('e2e'), [() => vitest(['--project', 'e2e', BROWSER_LIFETIME]), () => vitest(['--project', 'e2e', ...rest])]];
    },
    system: () => [files.filter((path) => path.endsWith(SYSTEM_TEST_SUFFIX)), [() => vitest(['--config', SYSTEM_CONFIG])]],
  };
  if (!Object.hasOwn(groups, group ?? '')) {
    console.error(`usage: node scripts/agentic_ci/run_tests.mjs <${Object.keys(groups).join('|')}>`);
    return 2;
  }
  const [expected, runs] = groups[group]();
  // The system tests run the compiled daemon in other processes, whose reads the census cannot see.
  const { reports, problems: missed } = group === 'system'
    ? { reports: runs.map((run) => run()), problems: [] }
    : withReadCensus(runs, group === 'unit' ? ['--require-canaries'] : []);
  const { counts, problems, usedSkips } = judge(expected, reports, allowedSkips.map((entry) => entry.test));
  problems.push(...missed);
  for (const problem of problems) console.log(`FAIL ${problem}`);
  for (const id of usedSkips) console.log(`allowed skip: ${id}`);
  console.log(`gate-tests ${JSON.stringify({ group, ...counts, problems: problems.length })}`);
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv[2]);
