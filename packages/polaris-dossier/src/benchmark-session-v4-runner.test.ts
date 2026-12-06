import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';

// syzygy-5dhm.147: scripts/benchmark_session_v4.mjs records a failed turn as failed, with its exit code, the agent tool's error flag,
// a cause (a usage limit when the output names one, else Unknown), screened result and stderr tails, and usage Unknown rather than
// absent. `claude -p --output-format json` reports a refused turn with exit 1, `is_error: true`, the subtype `success`, and its reason
// in the reply's `result` on stdout; the version 4 calibration's four failed sessions logged that subtype and an empty stderr tail.
// A stand-in `bwrap` on PATH acts out each case; the fixture HOME holds a synthetic credential. No real credential, agent tool or
// bubblewrap is used, and the runner is started asynchronously (the suite's sync child-process guard).

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SCRIPT = path.join(ROOT, 'scripts/benchmark_session_v4.mjs');
const SECRET = 'synthetic-credential-value-0123456789abcdef';
const REFRESH = 'refresh/value+with/escapes=0123456789';

const FAKE_BWRAP = `#!/usr/bin/env node
const fs = require('node:fs'); const path = require('node:path');
const argv = process.argv.slice(2);
const binds = []; for (let i = 0; i < argv.length; i += 1) if (argv[i] === '--bind') binds.push(argv[i + 1]);
const [, home] = binds;
const stored = JSON.parse(fs.readFileSync(path.join(home, '.claude', '.credentials.json'), 'utf8')); const value = stored.token;
const usage = { 'claude-opus-5-5': { inputTokens: 1, outputTokens: 2, cacheCreationInputTokens: 3, cacheReadInputTokens: 4 } };
const reply = (fields) => process.stdout.write(JSON.stringify({ type: 'result', session_id: 'fake-session', num_turns: 1, duration_ms: 5, ...fields }));
switch (process.env.FAKE_MODE) {
  case 'ok': reply({ is_error: false, subtype: 'success', result: 'done', modelUsage: usage }); break;
  case 'limit': reply({ is_error: true, subtype: 'success', result: "You've hit your usage limit \\u00b7 resets 6pm", modelUsage: {} }); process.exit(1); break;
  case 'other': process.stderr.write('[claude-code:unrecognized_model] {}'); reply({ is_error: true, subtype: 'success', result: 'There is an issue with the selected model.', modelUsage: {} }); process.exit(1); break;
  case 'exit-only': reply({ is_error: false, subtype: 'success', result: 'done', modelUsage: usage }); process.exit(1); break;
  case 'leaky': process.stderr.write('stderr says ' + value + ' and ' + 'Q'.repeat(40)); reply({ is_error: true, subtype: 'success', result: 'result says ' + value, modelUsage: {} }); process.exit(1); break;
  case 'silent': process.exit(1); break;
  case 'limit-stderr': process.stderr.write('API Error: rate limit reached'); reply({ is_error: true, subtype: 'success', result: 'Execution error', modelUsage: {} }); process.exit(1); break;
  case 'escaped': reply({ is_error: true, subtype: 'success', result: 'escaped ' + value.replace(/-/g, '\\u002d') + ' and partial Bearer ' + value.slice(0, 20) + '...', modelUsage: {} }); process.exit(1); break;
  case 'boundary': reply({ is_error: true, subtype: 'success', result: 'pad ' + value + ' ' + 'y '.repeat(195), modelUsage: {} }); process.exit(1); break;
  case 'sleep': setTimeout(() => {}, 20000); break;
  case 'copy': fs.writeFileSync(path.join(binds[0], 'copy.txt'), value); reply({ is_error: false, subtype: 'success', result: 'done', modelUsage: usage }); break;
  case 'context': reply({ is_error: true, subtype: 'success', result: 'Context limit reached; output token limit exceeded; see the session limit of 30 minutes', modelUsage: {} }); process.exit(1); break;
  case 'answer-mentions-limits': reply({ is_error: false, subtype: 'success', result: 'requests retries on a usage limit or rate limit exceeded response', modelUsage: usage }); process.exit(1); break;
  case 'plain-text': process.stdout.write('Error: plain text failure'); process.exit(1); break;
  case 'encoded': reply({ is_error: true, subtype: 'success', result: 'url ' + encodeURIComponent(stored.refresh), modelUsage: {} }); process.exit(1); break;
  case 'sigterm': process.kill(process.pid, 'SIGTERM'); setTimeout(() => {}, 5000); break;
  case 'long': reply({ is_error: true, subtype: 'success', result: 'head ' + 'ab '.repeat(300) + 'END', modelUsage: {} }); process.exit(1); break;
}
`;

let base: string;
let fakeHome: string;
let bin: string;

beforeEach(() => {
  base = tempDir('benchmark-session-v4-');
  fakeHome = path.join(base, 'operator');
  fs.mkdirSync(path.join(fakeHome, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(fakeHome, '.claude', '.credentials.json'), JSON.stringify({ token: SECRET, refresh: REFRESH }), { mode: 0o600 });
  bin = path.join(base, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'bwrap'), FAKE_BWRAP, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nexit 99\n', { mode: 0o755 });
});

interface Outcome { readonly status: number | null; readonly stdout: string; readonly line: Record<string, unknown>; readonly logText: string }

async function session(mode: string, minutes = '1'): Promise<Outcome> {
  const work = path.join(base, 'sessions', `s-${mode}`);
  fs.mkdirSync(path.dirname(work), { recursive: true });
  const read = path.join(base, 'tree');
  fs.mkdirSync(read, { recursive: true });
  const log = path.join(base, `usage-${mode}.jsonl`);
  const run = await new Promise<{ status: number | null; stdout: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, '--name', `s-${mode}`, '--work', work, '--read', read, '--turn', `reader-alone.txt=${minutes}`,
      '--set', `TEXT=${read}`, '--set', 'QUESTIONS=/q.json', '--set', `OUT=${work}/answers.json`, '--log', log], {
      env: { ...process.env, HOME: fakeHome, PATH: `${bin}:${process.env['PATH'] ?? ''}`, FAKE_MODE: mode },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.resume();
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout }));
  });
  const logText = fs.readFileSync(log, 'utf8');
  return { ...run, line: JSON.parse(logText.trim().split('\n')[0]!) as Record<string, unknown>, logText };
}

describe('benchmark_session_v4.mjs failed turns', () => {
  it('records an ok turn as ok, with counted usage and no cause or tails', async () => {
    const out = await session('ok');
    expect(out.status).toBe(0);
    expect(out.line).toMatchObject({ ok: true, cause: null, exit: 0, isError: false, usage: 'counted', totalTokens: 10, resultTail: '', stderrTail: '' });
    expect(out.line).not.toHaveProperty('usageUnknownReason');
  });

  it('fails a usage-limit refusal that the tool labels success, names the cause and keeps usage Unknown', async () => {
    const out = await session('limit');
    expect(out.status).toBe(1);
    expect(out.line).toMatchObject({ ok: false, cause: 'usage-limit', exit: 1, isError: true, subtype: 'success', usage: 'Unknown', totalTokens: null });
    expect(out.line['usageUnknownReason']).toBe('the agent tool reported no per-model usage');
    expect(out.line['resultTail']).toContain('hit your usage limit');
    expect(out.stdout).toContain('FAILED (exit 1, cause usage-limit)');
  });

  it('names a usage limit that only stderr reports', async () => {
    const out = await session('limit-stderr');
    expect(out.line).toMatchObject({ ok: false, cause: 'usage-limit', exit: 1, resultTail: 'Execution error', stderrTail: 'API Error: rate limit reached' });
  });

  it('leaves the cause Unknown when the output names no limit, and keeps both tails', async () => {
    const out = await session('other');
    expect(out.line).toMatchObject({ ok: false, cause: 'Unknown', exit: 1, isError: true });
    expect(out.line['resultTail']).toBe('There is an issue with the selected model.');
    expect(out.line['stderrTail']).toBe('[claude-code:unrecognized_model] {}');
  });

  it('fails a non-zero exit even when the reply says no error and reports usage', async () => {
    const out = await session('exit-only');
    expect(out.status).toBe(1);
    expect(out.line).toMatchObject({ ok: false, cause: 'Unknown', exit: 1, isError: false, usage: 'counted', totalTokens: 10 });
  });

  it('screens both tails: no credential string and no long token run reaches the log', async () => {
    const out = await session('leaky');
    expect(out.logText).not.toContain(SECRET);
    expect(out.logText).not.toContain('Q'.repeat(32));
    expect(out.line['resultTail']).toBe('result says [withheld: credential string]');
    expect(out.line['stderrTail']).toBe('stderr says [withheld: credential string] and [withheld: long token]');
  });

  it('keeps only the last 400 characters of a long result', async () => {
    const out = await session('long');
    const tail = out.line['resultTail'] as string;
    expect(tail).toHaveLength(400);
    expect(tail.endsWith('ab END')).toBe(true);
  });

  it('screens a credential across the tail boundary, a \\u-escaped copy and a 20-character prefix', async () => {
    const escaped = await session('escaped');
    for (let i = 0; i + 12 <= SECRET.length; i += 1) expect(escaped.logText).not.toContain(SECRET.slice(i, i + 12));
    expect(escaped.logText).not.toContain(SECRET.slice(0, 20));
    const boundary = await session('boundary');
    expect(boundary.logText).not.toContain(SECRET.slice(-9));
    expect((boundary.line['resultTail'] as string).length).toBeLessThanOrEqual(400);
  });

  it('screens a percent-encoded credential string', async () => {
    const out = await session('encoded');
    const encoded = encodeURIComponent(REFRESH);
    for (let i = 0; i + 12 <= encoded.length; i += 1) expect(out.logText).not.toContain(encoded.slice(i, i + 12));
  });

  it('does not call a SIGTERM that is not the turn limit a timeout, and keeps its signal', async () => {
    const out = await session('sigterm');
    expect(out.line).toMatchObject({ ok: false, cause: 'no-reply', timedOut: false, signal: 'SIGTERM', spawnError: null });
  });

  it('names a turn that passed its limit as timed out, and no other kill', async () => {
    const out = await session('sleep', '0.01');
    expect(out.line).toMatchObject({ ok: false, cause: 'timed-out', timedOut: true, spawnError: 'ETIMEDOUT', usage: 'Unknown' });
  });

  it('names a turn whose output held a credential string', async () => {
    const out = await session('copy');
    expect(out.line).toMatchObject({ ok: false, cause: 'credential-copy-deleted', credentialCopiesDeleted: 1 });
  });

  it('does not call a context or output limit, or an answer that mentions limits, a usage limit', async () => {
    expect((await session('context')).line).toMatchObject({ ok: false, cause: 'Unknown' });
    expect((await session('answer-mentions-limits')).line).toMatchObject({ ok: false, cause: 'Unknown', isError: false });
  });

  it('keeps a screened stdout tail when stdout held no reply', async () => {
    const out = await session('plain-text');
    expect(out.line).toMatchObject({ ok: false, cause: 'no-reply', stdoutTail: 'Error: plain text failure' });
  });

  it('names a turn with no reply at all, and its usage Unknown', async () => {
    const out = await session('silent');
    expect(out.line).toMatchObject({ ok: false, cause: 'no-reply', exit: 1, isError: null, usage: 'Unknown', totalTokens: null, resultTail: '', stderrTail: '', stdoutTail: '', spawnError: null });
  });
});
