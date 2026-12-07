import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { newWindowArgs, pollReviewLiveness, recordReviewDelivery, recordReviewEnded, type SupervisorState } from './polaris.js';
import { ReviewSessionWatch, type PaneObservation, type ReviewRole } from './session-liveness.js';

// The supervisor's side of syzygy-5dhm.149: which deliveries make a review role owe a verdict, the per-poll decision the loop runs, what
// it records when it ends a review step, and the tmux command that keeps a review window after its process exits.

describe('recordReviewDelivery', () => {
  it('records a delivery that succeeded, once', () => {
    const state: Pick<SupervisorState, 'reviewPacketsSent'> = {};
    recordReviewDelivery(state, 'design:4', 0);
    recordReviewDelivery(state, 'design:4', 0);
    expect(state.reviewPacketsSent).toEqual(['design:4']);
  });
  it('records nothing for a refused delivery', () => {
    const state: Pick<SupervisorState, 'reviewPacketsSent'> = {};
    recordReviewDelivery(state, 'fidelity:3/2', 1);
    expect(state.reviewPacketsSent).toBeUndefined();
  });
});

describe('recordReviewEnded', () => {
  it('keeps the role, packet, cause and phase, and returns the phase', () => {
    const state: Pick<SupervisorState, 'reviewEnded'> = {};
    const phase = recordReviewEnded(state, {
      role: 'design', owedFor: 'site 4', cause: 'session-ended-without-verdict',
      phase: 'ended: the rendered-design review session exited (status 1) without a verdict for site 4 (session-ended-without-verdict)',
    }, new Date(Date.UTC(2026, 11, 6, 9, 10)));
    expect(phase).toBe('ended: the rendered-design review session exited (status 1) without a verdict for site 4 (session-ended-without-verdict)');
    expect(state.reviewEnded).toEqual({
      role: 'design', owedFor: 'site 4', cause: 'session-ended-without-verdict', at: '2026-12-06T09:10:00.000Z',
      phase: 'ended: the rendered-design review session exited (status 1) without a verdict for site 4 (session-ended-without-verdict)',
    });
  });
});

describe('pollReviewLiveness, the per-poll decision the loop runs', () => {
  const AT = new Date(Date.UTC(2026, 11, 6, 9, 10));
  const DESIGN = { passedDraft: 3, inventoryRevision: 2, heldPair: false, fidelityState: 'ready', siteNow: 4, designState: 'none' } as const;
  const panes = (design: PaneObservation): ((role: ReviewRole) => PaneObservation) => (role) => (role === 'design' ? design : { kind: 'running' });

  it('ends the design step on the second poll that sees its delivered packet owed and its process exited, and records why', () => {
    const state: Pick<SupervisorState, 'reviewPacketsSent' | 'reviewEnded'> = { reviewPacketsSent: ['fidelity:3/2', 'design:4'] };
    const watch = new ReviewSessionWatch(panes({ kind: 'exited', status: '2' }));
    expect(pollReviewLiveness(watch, DESIGN, state, AT).ended).toBeNull();
    expect(state.reviewEnded).toBeUndefined();
    const second = pollReviewLiveness(watch, DESIGN, state, AT);
    expect(second.ended).toBe('ended: the rendered-design review session exited (status 2) without a verdict for site 4 (session-ended-without-verdict)');
    expect(state.reviewEnded).toEqual({ role: 'design', owedFor: 'site 4', cause: 'session-ended-without-verdict', at: '2026-12-06T09:10:00.000Z', phase: second.ended });
  });
  it('reads the delivery record from the state: an undelivered design packet owes nothing', () => {
    const state: Pick<SupervisorState, 'reviewPacketsSent' | 'reviewEnded'> = { reviewPacketsSent: ['fidelity:3/2'] };
    const watch = new ReviewSessionWatch(panes({ kind: 'exited', status: '2' }));
    for (let i = 0; i < 3; i += 1) expect(pollReviewLiveness(watch, DESIGN, state, AT).ended).toBeNull();
    expect(state.reviewEnded).toBeUndefined();
  });
  it('takes the rendered site, not a site the loop has not rendered', () => {
    const state: Pick<SupervisorState, 'reviewPacketsSent' | 'reviewEnded'> = { reviewPacketsSent: ['design:4'] };
    const watch = new ReviewSessionWatch(panes({ kind: 'gone' }));
    for (let i = 0; i < 3; i += 1) expect(pollReviewLiveness(watch, { ...DESIGN, siteNow: undefined }, state, AT).ended).toBeNull();
    expect(pollReviewLiveness(watch, DESIGN, state, AT).ended).toBeNull();
    expect(pollReviewLiveness(watch, DESIGN, state, AT).ended).toContain('its window is gone');
  });
  it('gives the screen each review window as observed and what each owes', () => {
    const state: Pick<SupervisorState, 'reviewPacketsSent' | 'reviewEnded'> = { reviewPacketsSent: ['design:4'] };
    const polled = pollReviewLiveness(new ReviewSessionWatch(panes({ kind: 'unknown' })), DESIGN, state, AT);
    expect(polled.panes.get('design')).toEqual({ kind: 'unknown' });
    expect(polled.owed).toEqual({ fidelity: null, design: 'site 4' });
  });
});

describe('newWindowArgs', () => {
  it('keeps a review window after its process exits, in the same tmux command', () => {
    expect(newWindowArgs('polaris-x', 'design', ['bwrap', 'claude'])).toEqual(
      ['new-window', '-d', '-t', 'polaris-x', '-n', 'design', '--', 'bwrap', 'claude', ';', 'set-option', '-w', '-t', 'polaris-x:design', 'remain-on-exit', 'on']);
    expect(newWindowArgs('polaris-x', 'fidelity', ['c']).slice(-6)).toEqual(['set-option', '-w', '-t', 'polaris-x:fidelity', 'remain-on-exit', 'on']);
  });
  it('does not keep the author\'s or the inventory\'s window', () => {
    expect(newWindowArgs('polaris-x', 'author', ['c'])).toEqual(['new-window', '-d', '-t', 'polaris-x', '-n', 'author', '--', 'c']);
    expect(newWindowArgs('polaris-x', 'inventory', ['c'])).toEqual(['new-window', '-d', '-t', 'polaris-x', '-n', 'inventory', '--', 'c']);
  });
});

describe('the run loop uses these (source pin)', () => {
  const source = fs.readFileSync(fileURLToPath(new URL('./polaris.ts', import.meta.url)), 'utf8');
  const loop = source.slice(source.indexOf('async function loop('));
  it('polls liveness each round and ends the loop on a stall', () => {
    expect(loop).toMatch(/const watched = pollReviewLiveness\(watch, \{ passedDraft, inventoryRevision, heldPair, fidelityState, siteNow, designState \}, state, new Date\(\)\);\n\s+if \(watched\.ended !== null\) \{\n\s+phase = watched\.ended;\n\s+saveState\(options\.stateRoot, state\);\n\s+break;/u);
  });
  it('records both review deliveries by their exit, opens windows by newWindowArgs and clears the ended record on resume', () => {
    expect(loop).toContain('recordReviewDelivery(state, fidelityPacketKey(passedDraft, inventoryRevision), r.exit);');
    expect(loop).toContain('recordReviewDelivery(state, designPacketKey(siteNow), r.exit);');
    expect(source).toContain("spawnSync('tmux', newWindowArgs(state.tmuxSession, plan.role, argv), { encoding: 'utf8' });");
    expect(source).toContain('delete state.reviewEnded;');
  });
});
