// syzygy-za9v: Chrome teardown in a real browser. Under load the leader
// misses its close grace and is killed alone; a helper that then outlives
// the profile drain failed suites with "private browser profile still held
// by 3 process(es)" (the helper plus the two `cat` pipes the google-chrome
// wrapper forks). Freezing the network-service helper makes that helper
// deterministic: it cannot exit on its own, so close() succeeds only if
// teardown stops the whole private group. Without a browser the suite is
// skipped, never passed.
//
// syzygy-bpyt.4.11: the same kill leaves Chrome's singleton directory behind. Chrome makes
// `.com.google.Chrome.<random>` in its temp directory (Chrome 120; the builds from 145 to
// 155 name it `com.google.Chrome.<random>` or `org.chromium.Chromium.<random>`, with no
// leading dot) and removes it only on a clean exit, so a killed leader left one in TMPDIR
// on every such run. The helper reads that directory from the profile's link while Chrome
// runs and removes it with the profile.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

import { describe, expect, it } from 'vitest';

import { findBrowserExecutable, launchBrowser } from './cdp-browser.js';

const executable = findBrowserExecutable();

/** Every wait in this file ends on its own event (a milestone, an exit, an acknowledgement); this only bounds a hang. It
 * replaces waits of 5 s and 30 s that a slow host outran: a cold Chrome start on a hosted runner was still loading from disk
 * at 30 s (syzygy-f9ww). A case gets a minute more, so that a hang is reported and recovered before Vitest ends the case. */
const HANG_LIMIT_MS = 180_000;
const CASE_TIMEOUT_MS = HANG_LIMIT_MS + 60_000;

function stat(pid: number): readonly string[] {
  const text = readFileSync(`/proc/${pid}/stat`, 'utf8');
  return text.slice(text.lastIndexOf(')') + 2).trim().split(/\s+/);
}

/** This launch's network-service helper only: its session is led by the
 * Chrome this process spawned (other suites may run their own Chrome). */
function ownNetworkHelpers(): number[] {
  const pids = readdirSync('/proc').filter((name) => /^\d+$/.test(name)).map(Number);
  const leaders = new Set(pids.filter((pid) => { try { return Number(stat(pid)[1]) === process.pid; } catch { return false; } }));
  return pids.filter((pid) => {
    try {
      return leaders.has(Number(stat(pid)[3])) && readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('--utility-sub-type=network.mojom.NetworkService');
    } catch { return false; }
  });
}

/** Chrome starts the helper beside the page, so on a slow host it can follow the page's load. */
async function startedNetworkHelpers(): Promise<number[]> {
  const deadline = Date.now() + HANG_LIMIT_MS;
  let helpers = ownNetworkHelpers();
  while (helpers.length === 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    helpers = ownNetworkHelpers();
  }
  return helpers;
}

/** The profile of the Chrome this process launched, read from its leader's command line:
 * the one child of this process that carries `--user-data-dir`. */
function ownProfile(): string {
  const profiles = readdirSync('/proc').filter((name) => /^\d+$/.test(name)).map(Number).flatMap((pid) => {
    try {
      if (Number(stat(pid)[1]) !== process.pid) return [];
      // Chrome rewrites its argv into one field, so the argument is matched in the whole line.
      const argument = /--user-data-dir=(.*?)(?= --|\0|$)/.exec(readFileSync(`/proc/${pid}/cmdline`, 'utf8'));
      return argument === null ? [] : [argument[1] as string];
    } catch { return []; }
  });
  expect(profiles).toHaveLength(1);
  return profiles[0] as string;
}

function alive(pid: number): boolean {
  try { return !/\) [ZX] /.test(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; }
}

/** The browser profile and Chrome singleton directories in the temp directory (syzygy-3efd.98). A scenario that kills the
 * worker owning a browser kills the code that removes them, so the scenario removes the ones it made: this file runs alone in its
 * Vitest run (`test:e2e`), so a name that appears during a scenario is that scenario's. */
const BROWSER_TEMP = /^(?:syzygy-poc-browser-|\.?com\.google\.Chrome\.|org\.chromium\.Chromium\.)/;
const browserTemp = (): string[] => readdirSync(tmpdir()).filter((name) => BROWSER_TEMP.test(name));

async function runLifetimeScenario(mode: 'SIGTERM' | 'SIGKILL' | 'startup'): Promise<void> {
    const before = new Set(browserTemp());
    const directory = mkdtempSync(join(tmpdir(), 'syzygy-poc-parent-death-'));
    // A privately launched sibling, outside both scanner families, reproduces
    // shared hosts where same-UID namespace links may still deny access.
    const deniedSibling = spawn('python3', ['-c',
      "import ctypes,sys; assert ctypes.CDLL(None).prctl(4,0,0,0,0)==0; print('ready',flush=True); sys.stdin.read()"],
      { stdio: ['pipe', 'pipe', 'pipe'] });
    const siblingExit = new Promise<number | null>((resolve, reject) => {
      deniedSibling.once('error', reject);
      deniedSibling.once('exit', resolve);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        deniedSibling.stdout.once('data', (chunk: Buffer) => chunk.toString('utf8') === 'ready\n' ? resolve() : reject(new Error('denied sibling failed its milestone')));
        deniedSibling.once('error', reject);
        deniedSibling.once('exit', () => reject(new Error('denied sibling exited before its milestone')));
      });
      const module = join(directory, 'browser.mjs');
      const source = new URL('./cdp-browser.ts', import.meta.url);
      await build({ entryPoints: [fileURLToPath(source)], outfile: module, bundle: true, platform: 'node', format: 'esm',
        define: { 'import.meta.url': JSON.stringify(source.href) } });
      const worker = join(directory, 'worker.mjs');
      const endpointFailure = join(directory, 'endpoint-failure.py');
      const versionFailure = join(directory, 'version-failure.py');
      writeFileSync(endpointFailure, "#!/usr/bin/python3\nimport subprocess,sys\nsubprocess.Popen(['sleep','3600'])\nsys.exit(13)\n", { mode: 0o750 });
      writeFileSync(versionFailure, "#!/usr/bin/python3\nimport time,sys\nprint('DevTools listening on ws://fixture.invalid:1',file=sys.stderr,flush=True)\ntime.sleep(3600)\n", { mode: 0o750 });
      const silent = join(directory, 'silent.py');
      writeFileSync(silent, "#!/usr/bin/python3\nimport time\ntime.sleep(3600)\n", { mode: 0o750 });
      const patient = `{ commandTimeoutMs: ${HANG_LIMIT_MS} }`;
      const body = mode === 'startup'
        ? `import { strict as assert } from 'node:assert';\n` +
          `await assert.rejects(launchBrowser(${JSON.stringify(endpointFailure)}, ${patient}), /before announcing a DevTools endpoint/);\n` +
          // The expiry itself, at a limit this case sets: a browser that never announces itself is refused and reaped.
          `await assert.rejects(launchBrowser(${JSON.stringify(silent)}, { commandTimeoutMs: 1 }), /did not announce a DevTools endpoint within 1ms/);\n` +
          `const original = globalThis.WebSocket;\n` +
          `globalThis.WebSocket = class extends EventTarget {\n` +
          `constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('open'))); }\n` +
          `send(raw) { const {id,method} = JSON.parse(raw); queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({id, ...(method === 'Browser.getVersion' ? {error:{message:'fixture-version-failure'}} : {result:{}})}) }))); }\n` +
          `close() {} };\n` +
          `try { await assert.rejects(launchBrowser(${JSON.stringify(versionFailure)}, ${patient}), /fixture-version-failure/); } finally { globalThis.WebSocket = original; }\n` +
          `process.stdout.write('ready\\n');\n`
        :
        `const browser = await launchBrowser(${JSON.stringify(executable)}, ${patient});\n` +
        // The lifetime oracle needs a live page and helper, without waiting for a document load.
        `await browser.newPage();\n` +
        `process.stdout.write('ready\\n'); setInterval(() => {}, 1000);\n`;
      writeFileSync(worker, `import { launchBrowser } from ${JSON.stringify(module)};\n` + body);
      const child = spawn('python3', [fileURLToPath(new URL('./test-fixtures/browser-parent-death.py', import.meta.url)), mode, worker, process.execPath,
        fileURLToPath(new URL('../../../scripts/poc_browser_lifetime.py', import.meta.url)), String(deniedSibling.pid), String(HANG_LIMIT_MS / 1000)],
        { stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      let errors = '';
      child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString('utf8'); });
      child.stderr.on('data', (chunk: Buffer) => { errors += chunk.toString('utf8'); });
      const code = await new Promise<number | null>((resolve, reject) => {
        child.once('error', reject);
        // 'close', not 'exit': the report may still be in the pipe when the process exits.
        child.once('close', resolve);
      });
      expect(code, [errors, output].filter(Boolean).join('\n')).toBe(0);
      const report = JSON.parse(output) as {
        milestone: { helpers: unknown[] }; decoySurvived: boolean;
        after: { procFamilyDenominator: number; proc: unknown[]; psFamily: unknown[] };
        afterRecovery: { proc: unknown[] };
        unexpectedReaps: unknown[]; refusals: string[];
        guardians: { pid: number }[]; guardianExits: { pid: number; exited: boolean; code: number }[];
        deniedSibling: { uid: number; namespaceDenied: boolean }; ownedUnreadableRefusals: string[]; scanRefusals: string[];
      };
      expect(report.deniedSibling.uid).toBe(process.getuid?.());
      expect(report.deniedSibling.namespaceDenied).toBe(true);
      expect(report.scanRefusals).toEqual(['guardian-scan-reused', 'observer-scan-reused']);
      expect(report.ownedUnreadableRefusals).toEqual(['guardian-scan', 'observer-scan', 'guardian-signal']);
      expect(report.milestone.helpers).toHaveLength(mode === 'startup' ? 0 : 1);
      if (mode !== 'startup') {
        expect(report.guardians).toHaveLength(1);
        expect(report.guardianExits).toHaveLength(1);
        expect(report.guardianExits[0]?.pid).toBe(report.guardians[0]?.pid);
        expect(report.guardianExits[0]?.exited).toBe(true);
        // This controlled Chrome either exits normally or is terminated by
        // the guardian. Unexpected statuses (including Python flush failure
        // 120 and cleanup refusal 70) cannot establish successful cleanup.
        expect([0, 137, 143]).toContain(report.guardianExits[0]?.code);
      }
      expect(report.decoySurvived).toBe(true);
      expect(report.refusals).toEqual(['start-reused', 'other-uid', 'other-namespace', 'outside-family',
        'owned-sibling-unreadable', 'owned-sibling-reused']);
      expect(report.unexpectedReaps).toEqual([]);
      expect(report.after.procFamilyDenominator).toBe(0);
      expect(report.after.proc).toEqual([]);
      expect(report.after.psFamily).toEqual([]);
      expect(report.afterRecovery.proc).toEqual([]);
    } finally {
      deniedSibling.stdin.end();
      rmSync(directory, { recursive: true, force: true });
      for (const name of browserTemp().filter((entry) => !before.has(entry))) rmSync(join(tmpdir(), name), { recursive: true, force: true });
      expect(await siblingExit).toBe(0);
    }
}

describe.skipIf(executable === undefined || process.platform !== 'linux')('disposable Chrome teardown in a real browser', () => {
  it.each(['SIGTERM', 'SIGKILL'] as const)('reaps the browser family after its worker dies by %s', runLifetimeScenario, CASE_TIMEOUT_MS);

  it('reaps children after failed endpoint and version initialization', () => runLifetimeScenario('startup'), CASE_TIMEOUT_MS);

  it('closes and drains even when a helper cannot exit on its own', async () => {
    const browser = await launchBrowser(executable as string, { commandTimeoutMs: HANG_LIMIT_MS });
    let frozen: number[] = [];
    let closeAttempted = false;
    let replacementProfile: string | undefined;
    try {
      const page = await browser.newPage();
      await page.navigate('data:text/html,<p>teardown</p>');
      frozen = await startedNetworkHelpers();
      // One helper of this launch, so the case is not vacuous.
      expect(frozen).toHaveLength(1);
      const profile = ownProfile();
      for (const pid of frozen) process.kill(pid, 'SIGSTOP');
      closeAttempted = true;
      await expect(browser.close()).resolves.toBeUndefined();
      expect(frozen.filter(alive)).toEqual([]);
      expect(existsSync(profile)).toBe(false);
      mkdirSync(profile);
      replacementProfile = profile;
      const replacement = join(profile, 'replacement-owner');
      writeFileSync(replacement, 'a later owner at the relinquished path');
      // The guardian has exited and the profile is already gone. A second
      // cleanup must retain that completed result rather than signal a new
      // process or wait for an acknowledgement from a dead parent.
      await expect(browser.close()).resolves.toBeUndefined();
      expect(existsSync(replacement)).toBe(true);
    } finally {
      for (const pid of frozen.filter(alive)) process.kill(pid, 'SIGKILL');
      // A failure before close() would otherwise leak this browser.
      if (!closeAttempted) await browser.close().catch(() => undefined);
      if (replacementProfile !== undefined) rmSync(replacementProfile, { recursive: true, force: true });
    }
  }, CASE_TIMEOUT_MS); // a real Chrome launch and forced teardown: worst 15.8 s over 5 alone runs at load1 91-138, the worst run failing not by timeout (docs/evidence/syzygy-bpyt-4-31/durations/cdp-browser.browser.test.tests.json)

  it('leaves no Chrome singleton directory behind when the leader is killed', async () => {
    const browser = await launchBrowser(executable as string, { commandTimeoutMs: HANG_LIMIT_MS });
    let frozen: number[] = [];
    let closeAttempted = false;
    try {
      const page = await browser.newPage();
      await page.navigate('data:text/html,<p>singleton</p>');
      const profile = ownProfile();
      // Chrome links the profile to the directory of its singleton socket; that directory exists
      // now, beside the profile in the temp directory, and is this launch's alone.
      const singleton = dirname(readlinkSync(join(profile, 'SingletonSocket')));
      expect(existsSync(singleton)).toBe(true);
      expect(dirname(singleton)).toBe(tmpdir());
      // The name is Chrome's: a leading dot in Chrome 120, none in the builds from 145 to 155.
      expect(basename(singleton)).toMatch(/^\.?(com\.google\.Chrome|org\.chromium\.Chromium)\.[A-Za-z0-9]+$/);
      // As in the case above, a helper that cannot exit makes the leader miss its close grace
      // and be killed, which is the exit that skips Chrome's own cleanup.
      frozen = await startedNetworkHelpers();
      expect(frozen).toHaveLength(1);
      for (const pid of frozen) process.kill(pid, 'SIGSTOP');
      closeAttempted = true;
      await expect(browser.close()).resolves.toBeUndefined();
      expect(existsSync(singleton)).toBe(false);
      expect(existsSync(profile)).toBe(false);
    } finally {
      for (const pid of frozen.filter(alive)) process.kill(pid, 'SIGKILL');
      if (!closeAttempted) await browser.close().catch(() => undefined);
    }
  }, CASE_TIMEOUT_MS); // a real Chrome launch and forced teardown: worst 12.6 s over 5 alone runs at load1 91-138 (docs/evidence/syzygy-bpyt-4-31/durations/cdp-browser.browser.test.tests.json)
});
