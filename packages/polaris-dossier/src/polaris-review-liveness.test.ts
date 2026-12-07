import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { recordReviewDelivery, recordReviewEnded, type SupervisorState } from './polaris.js';

// The supervisor's side of syzygy-5dhm.149: which deliveries make a review role owe a verdict, what it records when it ends a review
// step, and that its loop polls the watch and stops on a stall.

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

describe('the run loop uses the watch (source pin)', () => {
  const source = fs.readFileSync(fileURLToPath(new URL('./polaris.ts', import.meta.url)), 'utf8');
  const loop = source.slice(source.indexOf('async function loop('));
  it('polls the watch with the delivery record each round and ends the loop on a stall', () => {
    expect(loop).toContain('const watched = watch.poll({');
    expect(loop).toContain('sent: state.reviewPacketsSent ?? []');
    expect(loop).toMatch(/if \(watched\.stall !== null\) \{\n\s+phase = recordReviewEnded\(state, watched\.stall, new Date\(\)\);\n\s+saveState\(options\.stateRoot, state\);\n\s+break;/u);
  });
  it('records both review deliveries by their exit', () => {
    expect(loop).toContain('recordReviewDelivery(state, fidelityPacketKey(passedDraft, inventoryRevision), r.exit);');
    expect(loop).toContain('recordReviewDelivery(state, designPacketKey(siteNow), r.exit);');
  });
  it('keeps a dead window, and clears the ended record on resume', () => {
    expect(source).toContain("spawnSync('tmux', ['set-option', '-w', '-t', window, 'remain-on-exit', 'on']");
    expect(source).toContain('delete state.reviewEnded;');
  });
});
