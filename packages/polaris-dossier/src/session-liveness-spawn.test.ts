import { spawn, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { newWindowArgs } from './polaris.js';
import { paneWord, parsePaneState, ReviewSessionWatch, type PaneObservation, type ReviewProgress } from './session-liveness.js';

// The supervisor's watch over its review sessions, driven by real child processes standing in for the sessions (syzygy-5dhm.149).
// Integration tier: each fake session is a node process spawned asynchronously.

/** A design packet for site 4 delivered and owed; fidelity settled. */
const DESIGN_OWED: ReviewProgress = {
  passedDraft: 3, inventoryRevision: 2, heldPair: false, fidelityState: 'ready', site: 4, designState: 'none',
  sent: ['fidelity:3/2', 'design:4'],
};
/** A fidelity packet for draft 3 and inventory 2 delivered and owed. */
const FIDELITY_OWED: ReviewProgress = {
  passedDraft: 3, inventoryRevision: 2, heldPair: false, fidelityState: 'none', site: null, designState: 'none', sent: ['fidelity:3/2'],
};

/** A fake review session: a real child process, spawned asynchronously, whose window reads running until the process exits. */
function fakeSession(script: string): { readonly pane: () => PaneObservation; readonly ended: Promise<void> } {
  let pane: PaneObservation = { kind: 'running' };
  const child = spawn(process.execPath, ['-e', script], { stdio: 'ignore' });
  const ended = new Promise<void>((resolve) => {
    child.on('exit', (code, signal) => { pane = { kind: 'exited', status: code !== null ? String(code) : String(signal) }; resolve(); });
  });
  return { pane: () => pane, ended };
}

describe('ReviewSessionWatch over fake sessions', () => {
  it('ends the design step once its session exits without a verdict, and not before', async () => {
    const design = fakeSession('setTimeout(() => process.exit(3), 50)');
    const fidelity = fakeSession('setTimeout(() => process.exit(0), 5000)');
    const watch = new ReviewSessionWatch((role) => (role === 'design' ? design.pane() : fidelity.pane()));
    const first = watch.poll(DESIGN_OWED);
    expect(first.stall).toBeNull();
    expect(paneWord(first.panes.get('design')!)).toBe('running');
    await design.ended;
    const seen = watch.poll(DESIGN_OWED);
    expect(seen.stall).toBeNull();
    expect(paneWord(seen.panes.get('design')!)).toBe('exited (3)');
    const ended = watch.poll(DESIGN_OWED);
    expect(ended.stall?.cause).toBe('session-ended-without-verdict');
    expect(ended.stall?.role).toBe('design');
    expect(ended.stall?.phase).toContain('exited (status 3) without a verdict for site 4');
  });

  it('counts a verdict that validated as the session exited', async () => {
    const design = fakeSession('process.exit(0)');
    const watch = new ReviewSessionWatch(() => design.pane());
    await design.ended;
    expect(watch.poll(DESIGN_OWED).stall).toBeNull();
    // The verdict validated before the next poll: nothing is owed, so nothing ends.
    expect(watch.poll({ ...DESIGN_OWED, designState: 'ready' }).stall).toBeNull();
    expect(watch.poll({ ...DESIGN_OWED, designState: 'ready' }).stall).toBeNull();
  });

  it('waits on a live session that owes a verdict', async () => {
    const fidelity = fakeSession('setTimeout(() => {}, 2000)');
    const watch = new ReviewSessionWatch(() => fidelity.pane());
    for (let i = 0; i < 4; i += 1) {
      expect(watch.poll(FIDELITY_OWED).stall).toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  });
});

/** Whether tmux is installed (asked of `which`, a short tool the sync child-process guard allows): the real-tmux test needs it and
 * skips, saying so, where it is not. */
const HAS_TMUX = spawnSync('which', ['tmux'], { encoding: 'utf8' }).status === 0;

/** One tmux command on a private socket, run asynchronously. */
function tmuxAt(socket: string, args: readonly string[]): Promise<{ readonly status: number | null; readonly stdout: string; readonly stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn('tmux', ['-S', socket, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
    child.on('error', () => resolve({ status: null, stdout, stderr }));
    child.on('close', (code) => resolve({ status: code, stdout, stderr }));
  });
}

describe('real tmux on a private socket answers as the supervisor reads it', () => {
  it.skipIf(!HAS_TMUX)('reads a kept review window as exited with its status, an unkept window and a killed one as gone', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmux-'));
    const socket = path.join(dir, 's');
    const tmux = (...args: string[]) => tmuxAt(socket, args);
    const pane = async (window: string): Promise<PaneObservation> => {
      const r = await tmux('list-panes', '-t', window, '-F', '#{pane_dead} #{pane_dead_status}');
      return parsePaneState(r.status, r.stdout, r.stderr);
    };
    const until = async (want: (p: PaneObservation) => boolean, window: string): Promise<PaneObservation> => {
      for (let i = 0; i < 100; i += 1) { const p = await pane(window); if (want(p)) return p; await new Promise((r) => setTimeout(r, 50)); }
      return pane(window);
    };
    try {
      // The session is not named `t`: tmux resolves a short target by prefix, and `t` matches the first window's name `tmux`.
      expect((await tmux('new-session', '-d', '-s', 'polaris-probe', '-x', '80', '-y', '20', '--', process.execPath, '-e', 'setTimeout(() => {}, 30000)')).status).toBe(0);
      const quit = [process.execPath, '-e', 'setTimeout(() => process.exit(3), 300)'];
      expect((await tmux(...newWindowArgs('polaris-probe', 'design', quit))).status).toBe(0);
      expect((await tmux(...newWindowArgs('polaris-probe', 'author', quit))).status).toBe(0);
      expect(await pane('polaris-probe:design')).toEqual({ kind: 'running' });
      expect(await until((p) => p.kind === 'exited', 'polaris-probe:design')).toEqual({ kind: 'exited', status: '3' });
      expect(await until((p) => p.kind === 'gone', 'polaris-probe:author')).toEqual({ kind: 'gone' });
      await tmux('kill-window', '-t', 'polaris-probe:design');
      expect(await pane('polaris-probe:design')).toEqual({ kind: 'gone' });
      await tmux('kill-server');
      expect((await pane('polaris-probe:design')).kind).not.toBe('running');
    } finally {
      await tmux('kill-server');
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
