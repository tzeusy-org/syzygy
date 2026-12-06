import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { agentCredentialPath, credentialRemovalLine, removeAgentCredential } from './agent-credential.js';
import { writeLaunchedMarker } from './launched.js';
import { endRoleSessions } from './polaris.js';
import { sessionUsage } from './session-usage.js';

// syzygy-7enq: a launched run's role homes keep no copy of the agent credential once the role's session has ended. Fixture state
// directories only; no real run's agents root is opened. The credential bytes are synthetic.

const SECRET = 'synthetic-credential-value-0123456789abcdef';
const ROLES = ['author', 'inventory', 'fidelity', 'design'];

let root: string;
let run: string;
const home = (role: string): string => path.join(`${run}.agents`, role);

/** One role home as `prepareAgentHome` leaves it, plus one transcript the session-usage reader counts (10 tokens). */
function launchedHome(role: string): void {
  const config = path.join(home(role), '.claude');
  fs.mkdirSync(path.join(config, 'projects', '-work'), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(config, '.credentials.json'), JSON.stringify({ token: SECRET }), { mode: 0o600 });
  fs.writeFileSync(path.join(config, '.claude.json'), '{"hasCompletedOnboarding":true}', { mode: 0o600 });
  fs.writeFileSync(path.join(config, 'projects', '-work', 't.jsonl'), `${JSON.stringify({
    type: 'assistant', timestamp: '2026-12-06T10:00:00.000Z',
    message: { id: `msg_${role}`, model: 'claude-opus-5-5', role: 'assistant', usage: { input_tokens: 1, output_tokens: 2, cache_creation_input_tokens: 3, cache_read_input_tokens: 4 } },
  })}\n`);
}

beforeEach(() => {
  root = tempDir('agent-credential-');
  run = path.join(root, `run-${'a'.repeat(32)}`);
  fs.mkdirSync(run);
});

describe('removeAgentCredential', () => {
  it('removes the copy and keeps the transcripts and seed, so session usage reads the same figures afterwards', () => {
    writeLaunchedMarker(run, path.basename(run), Date.parse('2026-12-06T09:00:00.000Z'));
    for (const role of ROLES) launchedHome(role);
    const before = JSON.stringify(sessionUsage(run));
    expect(before).toContain('"total":{"state":"counted","value":40}');
    for (const role of ROLES) expect(removeAgentCredential(run, role)).toEqual({ role, outcome: 'removed' });
    for (const role of ROLES) {
      expect(fs.existsSync(agentCredentialPath(run, role))).toBe(false);
      expect(fs.existsSync(path.join(home(role), '.claude', '.claude.json'))).toBe(true);
      expect(fs.existsSync(path.join(home(role), '.claude', 'projects', '-work', 't.jsonl'))).toBe(true);
    }
    expect(JSON.stringify(sessionUsage(run))).toBe(before);
  });

  it('reports absent for a role never launched, and for a copy already removed', () => {
    expect(removeAgentCredential(run, 'design')).toEqual({ role: 'design', outcome: 'absent' });
    launchedHome('author');
    expect(removeAgentCredential(run, 'author').outcome).toBe('removed');
    expect(removeAgentCredential(run, 'author')).toEqual({ role: 'author', outcome: 'absent' });
  });

  it('follows no link at the home or its .claude directory, and removes nothing outside the agents root', () => {
    const outside = path.join(root, 'outside');
    fs.mkdirSync(path.join(outside, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(outside, '.claude', '.credentials.json'), SECRET);
    fs.mkdirSync(`${run}.agents`);
    fs.symlinkSync(outside, home('author'));
    const viaHome = removeAgentCredential(run, 'author');
    expect(viaHome.outcome).toBe('failed');
    expect(viaHome.outcome === 'failed' && viaHome.why).toContain('is not a directory');
    fs.mkdirSync(home('inventory'));
    fs.symlinkSync(path.join(outside, '.claude'), path.join(home('inventory'), '.claude'));
    expect(removeAgentCredential(run, 'inventory').outcome).toBe('failed');
    expect(fs.readFileSync(path.join(outside, '.claude', '.credentials.json'), 'utf8')).toBe(SECRET);
  });

  it('unlinks a link standing at the credential path without touching its target, and refuses a directory there', () => {
    const target = path.join(root, 'target.json');
    fs.writeFileSync(target, SECRET);
    fs.mkdirSync(path.join(home('fidelity'), '.claude'), { recursive: true });
    fs.symlinkSync(target, agentCredentialPath(run, 'fidelity'));
    expect(removeAgentCredential(run, 'fidelity').outcome).toBe('removed');
    expect(fs.existsSync(agentCredentialPath(run, 'fidelity'))).toBe(false);
    expect(fs.readFileSync(target, 'utf8')).toBe(SECRET);
    fs.mkdirSync(agentCredentialPath(run, 'design'), { recursive: true });
    const directory = removeAgentCredential(run, 'design');
    expect(directory.outcome).toBe('failed');
    expect(directory.outcome === 'failed' && directory.why).toContain('is a directory');
  });
});

describe('removeAgentCredential around a racing caller', () => {
  it('reports absent, not a failure, when the copy is gone between the check and the unlink', () => {
    launchedHome('author');
    const raced = (file: string): void => {
      fs.unlinkSync(file);
      throw Object.assign(new Error('gone'), { code: 'ENOENT' });
    };
    expect(removeAgentCredential(run, 'author', raced)).toEqual({ role: 'author', outcome: 'absent' });
  });

  it('reports failed, never removed, when a copy stands at the path again after the unlink', () => {
    launchedHome('author');
    const rewritten = (file: string): void => {
      fs.unlinkSync(file);
      fs.writeFileSync(file, SECRET);
    };
    const result = removeAgentCredential(run, 'author', rewritten);
    expect(result.outcome).toBe('failed');
    expect(result.outcome === 'failed' && result.why).toContain('stands again after removal');
  });

  it('reports any other unlink error as failed, with its code', () => {
    launchedHome('author');
    const denied = (): void => { throw Object.assign(new Error('denied'), { code: 'EACCES' }); };
    const result = removeAgentCredential(run, 'author', denied);
    expect(result.outcome === 'failed' && result.why).toContain('cannot be removed (EACCES)');
    expect(fs.existsSync(agentCredentialPath(run, 'author'))).toBe(true);
  });
});

describe('credentialRemovalLine', () => {
  it('names the roles removed and every failure, and never reads as removal when nothing was', () => {
    expect(credentialRemovalLine([{ role: 'author', outcome: 'removed' }, { role: 'inventory', outcome: 'absent' }]))
      .toBe('removed the agent credential copy from author');
    expect(credentialRemovalLine([{ role: 'author', outcome: 'absent' }])).toBe('no agent credential copy was left to remove');
    expect(credentialRemovalLine([{ role: 'author', outcome: 'removed' }, { role: 'design', outcome: 'failed', why: 'x is a directory' }]))
      .toBe('removed the agent credential copy from author; NOT removed: design (x is a directory)');
  });
});

describe('endRoleSessions', () => {
  it('kills every role window first, while every copy still stands, then removes every copy', () => {
    for (const role of ROLES) launchedHome(role);
    const killed: string[] = [];
    const removals = endRoleSessions(run, 'polaris-fixture', (target) => {
      expect(ROLES.every((role) => fs.existsSync(agentCredentialPath(run, role)))).toBe(true);
      killed.push(target);
    });
    expect(killed).toEqual(['polaris-fixture:author', 'polaris-fixture:inventory', 'polaris-fixture:fidelity', 'polaris-fixture:design']);
    expect(removals.map((r) => r.outcome)).toEqual(['removed', 'removed', 'removed', 'removed']);
    expect(ROLES.some((role) => fs.existsSync(agentCredentialPath(run, role)))).toBe(false);
  });
});

describe('every way a supervised run ends removes the copies', () => {
  const source = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'polaris.ts'), 'utf8');
  /** The text of one top-level function, from its declaration to the next top-level declaration. */
  const body = (name: string): string => {
    const start = source.search(new RegExp(`^(?:export )?(?:async )?function ${name}\\(`, 'm'));
    expect(start).toBeGreaterThan(-1);
    const rest = source.slice(start + 1);
    const end = rest.search(/^(?:export |async |function |class |const |interface |type )/m);
    return source.slice(start, end === -1 ? undefined : start + 1 + end);
  };
  const calls = (text: string): number => text.split('endRoleSessions(').length - 1;

  it('--stop, the loop end, a refused or throwing launch, an error in the loop, and a signal each call endRoleSessions', () => {
    expect(calls(body('stop'))).toBe(1);
    expect(calls(body('loop'))).toBe(1);
    const supervise = body('supervise');
    expect(calls(supervise)).toBe(3);
    // A signal and an error in the launches or the loop remove the copies and put any failure on stderr.
    expect(supervise).toMatch(/const onExit = \(\): void => \{\n(?:\s*\/\/[^\n]*\n)*\s+const removals = endRoleSessions\([^)]*\);\n\s+if \(removals\.some\(\(removal\) => removal\.outcome === 'failed'\)\) process\.stderr\.write\(/);
    expect(supervise).toMatch(/\} catch \(cause\) \{\n\s+const removals = endRoleSessions\([^)]*\);\n\s+if \(removals\.some\(\(removal\) => removal\.outcome === 'failed'\)\) process\.stderr\.write\([^\n]*\n\s+throw cause;/);
    // The handlers are registered before any launch, and every launch and the loop lie inside the try.
    const at = (needle: string): number => supervise.indexOf(needle);
    expect(at("process.on('SIGHUP'")).toBeGreaterThan(-1);
    expect(at("process.on('SIGHUP'")).toBeLessThan(at('  try {'));
    expect(at('  try {')).toBeLessThan(at('for (const plan of state.sessions)'));
    expect(at('return await loop(')).toBeLessThan(at('} catch (cause)'));
    // The loop removes the copies only after it has left its polling loop (after close has read the usage it records).
    const loop = body('loop');
    expect(loop.indexOf('endRoleSessions(')).toBeGreaterThan(loop.lastIndexOf('break;'));
    expect(loop.indexOf('endRoleSessions(')).toBeLessThan(loop.indexOf('run ended'));
    expect(supervise).toMatch(/endRoleSessions\(state\.run, state\.tmuxSession\)\)\);\n\s+return fail\(launchRefusal\);/);
    // The loop's old window-killing line, which left the copies in place, is gone.
    expect(source).not.toContain("spawnSync('tmux', ['kill-window', '-t', `${state.tmuxSession}:${role}`]");
  });
});
