// Runs the tests a change can reach, for the edit loop only: npm run test:affected [-- <base>]. The base defaults to where this
// branch left origin/main. Uncommitted and untracked files count as changed. It writes no pass marker, so it never stands in for
// the gate, which runs every test. How a test is chosen is in ci-selection.ts; the gate's read census keeps that choice honest.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const git = (...args) => {
  const done = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (done.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${done.stderr.trim()}`);
  return done.stdout.trim();
};
const node = (script, ...args) => spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(ROOT, 'scripts', script), ...args], { cwd: ROOT, stdio: 'inherit' }).status === 0;

const [base = git('merge-base', 'HEAD', 'origin/main')] = process.argv.slice(2);
const directory = mkdtempSync(join(tmpdir(), 'affected-'));
const selection = join(directory, 'selection.json');
let failed = 1;
try {
  if (node('select_ci_tests.mjs', '--base', base, '--out', selection, '--worktree')) {
    const runs = [['check_unit_tmpdir.mjs', '--selection', selection], ['run_ci_tier.mjs', 'integration', selection], ['run_ci_tier.mjs', 'e2e', selection]];
    failed = runs.filter((run) => !node(...run)).length;
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
console.log(`affected tests: ${failed === 0 ? 'passed' : 'FAILED'} (feedback only; \`npm run gate\` decides)`);
process.exitCode = failed === 0 ? 0 : 1;
