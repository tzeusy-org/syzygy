// The pieces that local staging (`run.mjs`) and the compatibility check (`compatibility.mjs`) share: a synthetic project on
// disk, the compiled `syzygy` command as a child process, and the comparison of an answer with its literal expectation.
//
// Nothing here imports product code. The daemon is started through the system tests' harness, which waits for the line the
// daemon prints once it listens, so nothing sleeps or polls.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { daemonEntry, readCredential, startDaemon } from '../../packages/cap1-system/src/harness.ts';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

// The product reads SYZYGY_* as configuration, so a caller's setting must not reach the instance.
for (const name of Object.keys(process.env)) if (name.startsWith('SYZYGY_')) delete process.env[name];

/** Every product process that is still running, so an interrupted run can end them. */
export const running = new Set();
const track = (child) => {
  running.add(child);
  child.once('exit', () => running.delete(child));
};

export function writeFiles(directory, files) {
  for (const [name, text] of Object.entries(files)) {
    const path = join(directory, name);
    if (!path.startsWith(`${directory}/`)) throw new Error(`${name}: leaves ${directory}`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
}

/** Commits everything in `directory` to a new repository and returns the commit. Fixed names and dates and no configuration of
 * the caller's, so the same files give the same commit on every host. */
export function commitAll(directory) {
  const env = {
    PATH: process.env['PATH'], HOME: '/nonexistent', LC_ALL: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_NAME: 'synthetic', GIT_AUTHOR_EMAIL: 'synthetic@example.invalid', GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
    GIT_COMMITTER_NAME: 'synthetic', GIT_COMMITTER_EMAIL: 'synthetic@example.invalid', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
  };
  const git = (...args) => execFileSync('git', ['-C', directory, ...args], { env, encoding: 'utf8' }).trim();
  git('init', '--quiet', '--template=', '--initial-branch=main');
  git('add', '--all');
  git('commit', '--quiet', '--message', 'synthetic project');
  return git('rev-parse', 'HEAD');
}

/** Runs a compiled entry to its end. `entry` defaults to the `syzygy` command itself. */
export function runProduct(product, args, entry = daemonEntry(product)) {
  return new Promise((done, failed) => {
    const child = spawn(process.execPath, [entry, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    track(child);
    const output = { stdout: '', stderr: '' };
    for (const name of ['stdout', 'stderr']) child[name].setEncoding('utf8').on('data', (text) => { output[name] += text; });
    child.once('error', failed);
    child.once('close', (exit, signal) => done({ exit: exit ?? signal, ...output }));
  });
}

/** Starts the daemon on an ephemeral port and resolves once it says it listens. */
export async function start(product, project, stateDir) {
  const daemon = await startDaemon({ repoRoot: product, fixtureRoot: project, stateDir });
  track(daemon.child);
  const credential = /machine credential \((\w+)\) at/u.exec(daemon.stdout())?.[1];
  return { daemon, credential, token: readCredential(daemon.credentialPath) };
}

export async function request(daemon, path, token) {
  const response = await fetch(`${daemon.baseUrl}${path}`, token === undefined ? {} : { headers: { authorization: `Bearer ${token}` } });
  return { status: response.status, contentType: response.headers.get('content-type'), body: await response.text() };
}

/** Stops the daemon and says how it exited and whether its port then refuses connections. */
export async function stop(daemon) {
  const exit = await daemon.stop();
  const refused = await fetch(daemon.baseUrl).then(() => false, () => true);
  return { exit, refused };
}

/** The value at a JSON pointer, or undefined when there is none. */
export function at(value, pointer) {
  return pointer.split('/').slice(1).map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce((inner, key) => (inner !== null && typeof inner === 'object' && Object.hasOwn(inner, key) ? inner[key] : undefined), value);
}

/**
 * What differs between an answer and its expectation. `<name>Contains` lists texts that `answer.<name>` must hold, `json` maps
 * pointers into the JSON of `answer.body` to exact values, and any other field must equal the answer's. A field the answer lacks
 * differs, so a misspelled expectation fails instead of passing unread.
 */
export function differences(answer, expected) {
  const found = [];
  const differs = (what, wanted, got) => found.push(`${what}: expected ${JSON.stringify(wanted)}, got ${JSON.stringify(got)?.slice(0, 600)}`);
  for (const [name, wanted] of Object.entries(expected)) {
    if (name === 'json') {
      let body;
      try { body = JSON.parse(answer.body); } catch { found.push('the answer is not JSON'); continue; }
      for (const [pointer, value] of Object.entries(wanted)) if (!isDeepStrictEqual(at(body, pointer), value)) differs(pointer, value, at(body, pointer));
    } else if (name.endsWith('Contains')) {
      const text = answer[name.slice(0, -'Contains'.length)];
      for (const part of wanted) if (typeof text !== 'string' || !text.includes(part)) differs(name, part, text);
    } else if (!isDeepStrictEqual(answer[name], wanted)) differs(name, wanted, answer[name]);
  }
  return found;
}
