import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { paneWord, ReviewSessionWatch, type PaneObservation, type ReviewProgress } from './session-liveness.js';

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
