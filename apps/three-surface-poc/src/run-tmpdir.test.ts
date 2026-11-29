import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

// syzygy-3efd.98: a day of runs filled /tmp's inode table with what tests, killed workers and Vitest itself left in the temp
// directory. Every Vitest run now makes one root there, points TMPDIR into it and removes it at exit; a run that is killed
// outright leaves its root, which the next run removes; a test that leaves an entry fails the run. Only real Vitest runs show
// that, so each case runs one, with its own temp directory, and reads that directory afterwards. The scratch project lives under
// node_modules/.cache so that `vitest` resolves from the repository.
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const CACHE = join(ROOT, 'node_modules/.cache');
mkdirSync(CACHE, { recursive: true });
const scratch = mkdtempSync(join(CACHE, 'run-tmpdir-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

// The same two calls as the repository's configs. Threads die with the main process; the worker case runs in a fork it kills.
writeFileSync(join(scratch, 'vitest.config.ts'), [
  `import { enterRunRoot } from ${JSON.stringify(join(ROOT, 'vitest.run-tmpdir.ts'))};`,
  'enterRunRoot();',
  'export default { test: { include: [process.env.CASE + \'.scratch.test.mjs\'], pool: process.env.CASE === \'worker\' ? \'forks\' : \'threads\',',
  `  globalSetup: [${JSON.stringify(join(ROOT, 'vitest.run-tmpdir.global-setup.ts'))}] } };`,
  '',
].join('\n'));
const HEAD = "import { mkdtempSync, rmSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nimport { it } from 'vitest';\n";
const CASES: Record<string, string> = {
  clean: `${HEAD}it('makes and removes', () => { const d = mkdtempSync(join(tmpdir(), 'dossier-check-clone-')); rmSync(d, { recursive: true }); });\n`,
  leak: `${HEAD}it('leaves one', () => { mkdtempSync(join(tmpdir(), 'dossier-check-clone-')); });\n`,
  throws: `${HEAD}it('leaves one and fails', () => { mkdtempSync(join(tmpdir(), 'dossier-render-state-')); throw new Error('fixture failure'); });\n`,
  worker: `${HEAD}it('kills its own worker', () => { mkdtempSync(join(tmpdir(), 'syzygy-poc-browser-')); process.kill(process.pid, 'SIGKILL'); });\n`,
  killed: `${HEAD}it('is killed with the run', async () => { mkdtempSync(join(tmpdir(), 'dossier-inventory-clone-')); console.log('READY'); await new Promise(() => undefined); }, 600_000);\n`,
};
for (const [name, source] of Object.entries(CASES)) writeFileSync(join(scratch, `${name}.scratch.test.mjs`), source);

/** The environment of a top-level run: no variable of the outer Vitest, the given temp directory. */
function environment(temp: string, name: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('VITEST') && !key.startsWith('SYZYGY_VITEST_')) env[key] = value;
  return { ...env, TMPDIR: temp, TMP: temp, TEMP: temp, CASE: name, NODE_COMPILE_CACHE: '' };
}

/** Runs one scratch case to its end, or until `READY` when it is to be killed outright. */
function run(temp: string, name: string, kill = false): Promise<{ code: number | null; out: string }> {
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', '--root', scratch], {
    cwd: scratch, env: environment(temp, name), stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  const take = (chunk: Buffer): void => {
    out += chunk.toString('utf8');
    if (kill && out.includes('READY')) child.kill('SIGKILL');
  };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, out }));
  });
}

const fresh = (): string => mkdtempSync(join(scratch, 't-'));
const left = (temp: string): string[] => readdirSync(temp).filter((name) => name !== 'node-compile-cache').sort();

describe('one temp root per Vitest run (syzygy-3efd.98)', () => {
  it('passes a run whose tests remove what they make, and leaves its temp directory as it found it', async () => {
    const temp = fresh();
    const { code, out } = await run(temp, 'clean');
    expect(code, out).toBe(0);
    expect(left(temp)).toEqual([]);
  }, 120_000);

  it.each(['leak', 'throws'])('fails a run whose test leaves an entry (%s), names it, and still removes it', async (name) => {
    const temp = fresh();
    const { code, out } = await run(temp, name);
    expect(code, out).toBe(1);
    expect(out).toMatch(/the run left 1 temp entry behind, removed at exit: dossier-(check-clone|render-state)-[A-Za-z0-9]{6}\//);
    expect(left(temp)).toEqual([]);
  }, 120_000);

  it('removes what a worker killed mid-test made, with the run root, and fails the run', async () => {
    const temp = fresh();
    const { code, out } = await run(temp, 'worker');
    expect(code, out).toBe(1);
    expect(left(temp)).toEqual([]);
  }, 120_000);

  it('removes the root of a run killed outright when the next run starts', async () => {
    const temp = fresh();
    const killed = await run(temp, 'killed', true);
    expect(killed.code, killed.out).toBeNull();
    const stranded = left(temp);
    expect(stranded).toHaveLength(1);
    expect(stranded[0]).toMatch(/^sz-p\d+-n\d+-/);
    expect(existsSync(join(temp, stranded[0] as string))).toBe(true);
    const next = await run(temp, 'clean');
    expect(next.code, next.out).toBe(0);
    expect(left(temp)).toEqual([]);
  }, 180_000);
});
