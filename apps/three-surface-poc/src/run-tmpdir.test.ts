import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import { SOCKET_PATH_LIMIT, SOCKET_SUFFIXES, socketBudgetRefusal } from '../../../vitest.run-tmpdir.js';
import { runRootName, runRootOwner } from './fixture-directories.js';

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
// PROJECT names the project, so the socket budget of a tier applies.
writeFileSync(join(scratch, 'vitest.config.ts'), [
  `import { enterRunRoot } from ${JSON.stringify(join(ROOT, 'vitest.run-tmpdir.ts'))};`,
  'enterRunRoot();',
  'export default { test: { name: process.env.PROJECT || undefined, include: [process.env.CASE + \'.scratch.test.mjs\'],',
  '  pool: process.env.CASE === \'worker\' ? \'forks\' : \'threads\',',
  `  globalSetup: [${JSON.stringify(join(ROOT, 'vitest.run-tmpdir.global-setup.ts'))}] } };`,
  '',
].join('\n'));
const HEAD = "import { mkdtempSync, rmSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nimport { it } from 'vitest';\n";
const CASES: Record<string, string> = {
  clean: `${HEAD}it('makes and removes', () => { const d = mkdtempSync(join(tmpdir(), 'dossier-check-clone-')); rmSync(d, { recursive: true }); });\n`,
  leak: `${HEAD}it('leaves one', () => { mkdtempSync(join(tmpdir(), 'dossier-check-clone-')); });\n`,
  // A 15-byte prefix: mkdtemp's name is 21 characters, the length of Vitest's own project directory names (R98 finding 1).
  leak15: `${HEAD}it('leaves one of 21 characters', () => { mkdtempSync(join(tmpdir(), 'dossier-choice-')); });\n`,
  throws: `${HEAD}it('leaves one and fails', () => { mkdtempSync(join(tmpdir(), 'dossier-render-state-')); throw new Error('fixture failure'); });\n`,
  worker: `${HEAD}it('kills its own worker', () => { mkdtempSync(join(tmpdir(), 'syzygy-poc-browser-')); process.kill(process.pid, 'SIGKILL'); });\n`,
  killed: `${HEAD}it('waits to be stopped', async () => { mkdtempSync(join(tmpdir(), 'dossier-inventory-clone-')); console.log('READY'); await new Promise(() => undefined); }, 600_000);\n`,
};
for (const [name, source] of Object.entries(CASES)) writeFileSync(join(scratch, `${name}.scratch.test.mjs`), source);

/** The environment of a top-level run: no variable of the outer Vitest, the given temp directory. */
function environment(temp: string, name: string, project: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('VITEST') && !key.startsWith('SYZYGY_VITEST_')) env[key] = value;
  return { ...env, TMPDIR: temp, TMP: temp, TEMP: temp, CASE: name, PROJECT: project, NODE_COMPILE_CACHE: '' };
}

interface Started {
  readonly child: ChildProcess;
  /** Resolves when the case prints READY. */
  readonly ready: Promise<void>;
  readonly done: Promise<{ code: number | null; signal: NodeJS.Signals | null; out: string }>;
}

/** Starts one scratch case. */
function start(temp: string, name: string, project = ''): Started {
  const child = spawn(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', '--root', scratch], {
    cwd: scratch, env: environment(temp, name, project), stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  let onReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => { onReady = resolve; });
  const take = (chunk: Buffer): void => {
    out += chunk.toString('utf8');
    if (out.includes('READY')) onReady();
  };
  child.stdout?.on('data', take);
  child.stderr?.on('data', take);
  const done = new Promise<{ code: number | null; signal: NodeJS.Signals | null; out: string }>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolve({ code, signal, out }));
  });
  return { child, ready, done };
}

const run = (temp: string, name: string, project = '') => start(temp, name, project).done;
const fresh = (): string => mkdtempSync(join(scratch, 't-'));
const left = (temp: string): string[] => readdirSync(temp).filter((name) => name !== 'node-compile-cache').sort();

describe('the run root name and the socket budget (syzygy-3efd.98)', () => {
  it('names a root by its pid and PID namespace in base 36, and reads both back', () => {
    expect(runRootName(2100686, '4026531836')).toBe('sz-190we-1ulajuk');
    expect(runRootOwner('sz-190we-1ulajuk')).toEqual({ pid: 2100686, namespace: '4026531836' });
    expect(runRootName(1, '0')).toBe('sz-1-0');
    for (const other of ['sz-p2100686-n4026531836-AbCdEf', 'sz-1950e', 'sz-190we-1ulajuk-x', 'sz-1950E-1ujc0zw', 'syzygy-poc-surface-fixture-p1-n1-x']) {
      expect(runRootOwner(other), other).toBeUndefined();
    }
  });

  it('refuses a tier whose longest known socket would pass 107 bytes, naming the length, and passes one that fits', () => {
    expect(SOCKET_PATH_LIMIT).toBe(107);
    expect(SOCKET_SUFFIXES['integration']).toBe('/dossier-hold-broker-XXXXXX/broker.sock');
    expect(SOCKET_SUFFIXES['e2e']).toBe('/org.chromium.Chromium.XXXXXX/SingletonSocket');
    const fits = `/${'a'.repeat(107 - 39 - 1)}`; // 68 bytes: with the broker's 39, exactly 107
    expect(socketBudgetRefusal(fits, 'integration')).toBeUndefined();
    expect(socketBudgetRefusal(`${fits}b`, 'integration')).toMatch(/^the integration tier makes Unix sockets as long as .* \(108 bytes\), past the 107-byte limit of a socket path; set TMPDIR to a directory of at most \d+ bytes$/);
    expect(socketBudgetRefusal(fits, 'e2e')).toMatch(/\(113 bytes\)/);
    expect(socketBudgetRefusal(`${fits}b`, 'unit')).toBeUndefined();
    // The reviewer's 43-byte TMPDIR: the root adds the slash and at most 16 bytes of name (pid_max 4194304 is 5 base-36 digits, a
    // 32-bit namespace inode 7), and the broker's socket still fits, at 100 bytes.
    expect(runRootName(4194304, String(2 ** 32 - 1))).toHaveLength(16);
    expect(socketBudgetRefusal(`/${'t'.repeat(42)}/${runRootName(4194304, String(2 ** 32 - 1))}`, 'integration')).toBeUndefined();
  });
});

describe('one temp root per Vitest run (syzygy-3efd.98)', () => {
  it('passes a run whose tests remove what they make, and leaves its temp directory as it found it', async () => {
    const temp = fresh();
    const { code, out } = await run(temp, 'clean');
    expect(code, out).toBe(0);
    expect(left(temp)).toEqual([]);
  }, 120_000);

  it.each([
    ['leak', /dossier-check-clone-[A-Za-z0-9]{6}\//],
    ['leak15', /dossier-choice-[A-Za-z0-9]{6}\//],
    ['throws', /dossier-render-state-[A-Za-z0-9]{6}\//],
  ])('fails a run whose test leaves an entry (%s), names it, and still removes it', async (name, entry) => {
    const temp = fresh();
    const { code, out } = await run(temp, name);
    expect(code, out).toBe(1);
    expect(out).toMatch(new RegExp(`the run left 1 temp entry behind, removed at exit: ${entry.source}`));
    expect(left(temp)).toEqual([]);
  }, 120_000);

  it('removes what a worker killed mid-test made, with the run root, and fails the run', async () => {
    const temp = fresh();
    const { code, out } = await run(temp, 'worker');
    expect(code, out).toBe(1);
    expect(left(temp)).toEqual([]);
  }, 120_000);

  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)('removes the root of a run stopped by %s', async (signal) => {
    const temp = fresh();
    const started = start(temp, 'killed');
    await started.ready;
    expect(left(temp)).toHaveLength(1);
    started.child.kill(signal);
    const { out } = await started.done;
    expect(left(temp), out).toEqual([]);
  }, 120_000);

  it('keeps a live run\'s root while another run sweeps, and removes it once that run is killed outright', async () => {
    const temp = fresh();
    const live = start(temp, 'killed');
    await live.ready;
    const [root] = left(temp);
    expect(root).toMatch(/^sz-[0-9a-z]+-[0-9a-z]+$/);
    const beside = await run(temp, 'clean');
    expect(beside.code, beside.out).toBe(0);
    expect(left(temp)).toEqual([root]);
    live.child.kill('SIGKILL');
    const killed = await live.done;
    expect(killed.signal).toBe('SIGKILL');
    expect(existsSync(join(temp, root as string))).toBe(true);
    const next = await run(temp, 'clean');
    expect(next.code, next.out).toBe(0);
    expect(left(temp)).toEqual([]);
  }, 180_000);

  it('refuses to start a tier whose sockets would not fit under the run root, naming TMPDIR\'s budget', async () => {
    // The scratch temp directory sits deep under node_modules/.cache, far past the integration tier's budget.
    const temp = fresh();
    const { code, out } = await run(temp, 'clean', 'integration');
    expect(code, out).toBe(1);
    expect(out).toMatch(/the integration tier makes Unix sockets as long as .*broker\.sock \(\d+ bytes\), past the 107-byte limit/);
    expect(left(temp)).toEqual([]);
  }, 120_000);
});
