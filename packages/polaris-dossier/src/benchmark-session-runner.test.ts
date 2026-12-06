import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';

// syzygy-7enq: scripts/benchmark_session.mjs (benchmark protocol version 3, syzygy-5dhm.143) gives each session a private home holding
// a copy of the agent-tool credential. This drives the real script, unchanged, with a fixture HOME holding a synthetic credential and a
// stand-in `bwrap` on PATH that records what the session's view would hold and answers as `claude -p --output-format json` does. It
// pins three things: where the home lies and its modes, the purge of any session output that holds a credential string, and the
// home's removal on every way the session ends. No real credential, agent tool or bubblewrap is used.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SCRIPT = path.join(ROOT, 'scripts/benchmark_session.mjs');
const SECRET = 'synthetic-credential-value-0123456789abcdef';

/** The stand-in `bwrap`: reads its view arguments, writes a probe, and acts out the turn the FAKE_MODE variable names. */
const FAKE_BWRAP = `#!/usr/bin/env node
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const argv = process.argv.slice(2);
const binds = []; for (let i = 0; i < argv.length; i += 1) if (argv[i] === '--bind') binds.push(argv[i + 1]);
const ro = []; for (let i = 0; i < argv.length; i += 1) if (argv[i] === '--ro-bind') ro.push(argv[i + 1]);
const env = {}; for (let i = 0; i < argv.length; i += 1) if (argv[i] === '--setenv') env[argv[i + 1]] = argv[i + 2];
const [work, home] = binds;
const credential = path.join(home, '.claude', '.credentials.json');
const mode = (p) => fs.statSync(p).mode & 0o777;
const probe = { work, home, env, ro, homeMode: mode(home), configMode: mode(path.join(home, '.claude')), credentialMode: mode(credential),
  credentialSha256: crypto.createHash('sha256').update(fs.readFileSync(credential)).digest('hex'), denied: argv.filter((a) => a.includes(home + '/**')) };
fs.appendFileSync(process.env.FAKE_PROBE, JSON.stringify(probe) + '\\n');
const value = JSON.parse(fs.readFileSync(credential, 'utf8')).token;
if (process.env.FAKE_MODE === 'leak') { fs.mkdirSync(path.join(work, 'nested'), { recursive: true }); fs.writeFileSync(path.join(work, 'nested', 'copy.txt'), 'x ' + value + ' y'); }
fs.writeFileSync(path.join(work, 'answer.txt'), 'kept');
if (process.env.FAKE_MODE === 'fail') { process.stderr.write('fake failure'); process.exit(1); }
process.stdout.write(JSON.stringify({ is_error: false, session_id: 'fake-session', subtype: 'success', num_turns: 1, duration_ms: 5,
  modelUsage: { 'claude-opus-5-5': { inputTokens: 1, outputTokens: 2, cacheCreationInputTokens: 3, cacheReadInputTokens: 4 } } }));
`;

let base: string;
let fakeHome: string;
let bin: string;
let credentialSha256: string;

beforeEach(() => {
  base = tempDir('benchmark-session-');
  fakeHome = path.join(base, 'operator');
  fs.mkdirSync(path.join(fakeHome, '.claude'), { recursive: true });
  const credential = JSON.stringify({ token: SECRET, refresh: `${SECRET}-refresh` });
  fs.writeFileSync(path.join(fakeHome, '.claude', '.credentials.json'), credential, { mode: 0o600 });
  credentialSha256 = createHash('sha256').update(credential).digest('hex');
  bin = path.join(base, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'bwrap'), FAKE_BWRAP, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nexit 99\n', { mode: 0o755 });
});

interface Outcome { readonly status: number | null; readonly stdout: string; readonly probes: Record<string, any>[]; readonly log: Record<string, any>[]; readonly work: string } // eslint-disable-line @typescript-eslint/no-explicit-any

// The runner is started asynchronously: the suite's guard (sync-child-process-guard.test.ts) lets only short local tools run synchronously.
async function session(mode: 'ok' | 'leak' | 'fail', turns = 1): Promise<Outcome> {
  const work = path.join(base, 'sessions', `s-${mode}`);
  fs.mkdirSync(path.dirname(work), { recursive: true });
  const read = path.join(base, 'tree');
  fs.mkdirSync(read, { recursive: true });
  const probe = path.join(base, `probe-${mode}.jsonl`);
  const log = path.join(base, `usage-${mode}.jsonl`);
  const turnArgs = Array.from({ length: turns }, () => ['--turn', 'reader-alone.txt=1']).flat();
  const run = await new Promise<{ status: number | null; stdout: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, '--name', `s-${mode}`, '--work', work, '--read', read, ...turnArgs,
      '--set', `TEXT=${read}`, '--set', 'QUESTIONS=/q.json', '--set', `OUT=${work}/answers.json`, '--log', log], {
      env: { ...process.env, HOME: fakeHome, PATH: `${bin}:${process.env['PATH'] ?? ''}`, FAKE_PROBE: probe, FAKE_MODE: mode },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.resume();
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout }));
  });
  const lines = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l)) : []);
  return { status: run.status, stdout: run.stdout, probes: lines(probe), log: lines(log), work };
}

describe('benchmark_session.mjs credential handling', () => {
  it('gives the session a 0600 copy in a 0700 home beside --work, outside it and every --read, denied to every tool', async () => {
    const out = await session('ok', 2);
    expect(out.status).toBe(0);
    expect(out.probes).toHaveLength(2);
    for (const probe of out.probes) {
      expect(probe.work).toBe(out.work);
      expect(probe.home).toBe(`${out.work}.home`);
      expect(probe.home.startsWith(`${out.work}/`)).toBe(false);
      expect(probe.ro.some((dir: string) => probe.home.startsWith(dir))).toBe(false);
      expect(probe.homeMode).toBe(0o700);
      expect(probe.configMode).toBe(0o700);
      expect(probe.credentialMode).toBe(0o600);
      expect(probe.credentialSha256).toBe(credentialSha256);
      expect(probe.env).toMatchObject({ HOME: probe.home, CLAUDE_CONFIG_DIR: `${probe.home}/.claude` });
      expect(probe.denied).toEqual(['Read', 'Glob', 'Grep', 'Write', 'Edit'].map((tool) => `${tool}(/${probe.home}/**)`));
    }
    expect(out.log.map((line) => [line.ok, line.credentialCopiesDeleted])).toEqual([[true, 0], [true, 0]]);
  });

  it('deletes a session output holding a credential string, fails the session and prints nothing of it', async () => {
    const out = await session('leak');
    expect(out.status).toBe(1);
    expect(fs.existsSync(path.join(out.work, 'nested', 'copy.txt'))).toBe(false);
    expect(fs.readFileSync(path.join(out.work, 'answer.txt'), 'utf8')).toBe('kept');
    expect(out.log).toHaveLength(1);
    expect(out.log[0]).toMatchObject({ ok: false, credentialCopiesDeleted: 1 });
    expect(out.stdout).toContain('1 credential cop(ies) deleted');
    expect(JSON.stringify(out.log) + out.stdout).not.toContain(SECRET);
  });

  it('removes the home when the session ends, whether every turn passed, a copy was purged or the tool failed', async () => {
    for (const mode of ['ok', 'leak', 'fail'] as const) {
      const out = await session(mode);
      expect(out.probes).toHaveLength(1);
      expect(fs.existsSync(`${out.work}.home`)).toBe(false);
      expect(out.status).toBe(mode === 'ok' ? 0 : 1);
    }
    // The operator's own file is untouched.
    expect(createHash('sha256').update(fs.readFileSync(path.join(fakeHome, '.claude', '.credentials.json'))).digest('hex')).toBe(credentialSha256);
  });
});
