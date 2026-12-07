import { describe, expect, it } from 'vitest';
import {
  owedVerdicts, parsePaneState, paneWord, reviewStall, reviewWindowWord,
  type PaneObservation, type ReviewProgress, type ReviewRole,
} from './session-liveness.js';

const RUNNING: PaneObservation = { kind: 'running' };
const EXITED_1: PaneObservation = { kind: 'exited', status: '1' };
const GONE: PaneObservation = { kind: 'gone' };
const UNKNOWN: PaneObservation = { kind: 'unknown' };

/** A design packet for site 4 delivered and owed; fidelity settled. */
const DESIGN_OWED: ReviewProgress = {
  passedDraft: 3, inventoryRevision: 2, heldPair: false, fidelityState: 'ready', site: 4, designState: 'none',
  sent: ['fidelity:3/2', 'design:4'],
};
/** A fidelity packet for draft 3 and inventory 2 delivered and owed. */
const FIDELITY_OWED: ReviewProgress = {
  passedDraft: 3, inventoryRevision: 2, heldPair: false, fidelityState: 'none', site: null, designState: 'none', sent: ['fidelity:3/2'],
};

describe('parsePaneState reads tmux list-panes', () => {
  it('reads a live pane as running', () => {
    expect(parsePaneState(0, '0 \n', '')).toEqual({ kind: 'running' });
  });
  it('reads a dead pane with its exit status', () => {
    expect(parsePaneState(0, '1 137\n', '')).toEqual({ kind: 'exited', status: '137' });
  });
  it('reads a dead pane with no status as ?', () => {
    expect(parsePaneState(0, '1 \n', '')).toEqual({ kind: 'exited', status: '?' });
  });
  it('reads a window, pane or session tmux cannot find as gone', () => {
    expect(parsePaneState(1, '', "can't find window: design\n")).toEqual({ kind: 'gone' });
    expect(parsePaneState(1, '', "can't find pane: %3\n")).toEqual({ kind: 'gone' });
    expect(parsePaneState(1, '', "can't find session: polaris-x\n")).toEqual({ kind: 'gone' });
  });
  it('reads any other failure as unknown, never running', () => {
    expect(parsePaneState(1, '', 'no server running on /tmp/tmux-1/default\n')).toEqual({ kind: 'unknown' });
    expect(parsePaneState(null, '', '')).toEqual({ kind: 'unknown' });
  });
  it('reads an answer in no known form as unknown', () => {
    expect(parsePaneState(0, '', '')).toEqual({ kind: 'unknown' });
    expect(parsePaneState(0, 'yes\n', '')).toEqual({ kind: 'unknown' });
  });
});

describe('the window word never says running for a process that is gone (VIS-2)', () => {
  it('words each observation', () => {
    expect(paneWord(RUNNING)).toBe('running');
    expect(paneWord(EXITED_1)).toBe('exited (1)');
    expect(paneWord(GONE)).toBe('gone');
    expect(paneWord(UNKNOWN)).toBe('Unknown');
  });
  it('adds the broker silence only to a live session that owes a verdict', () => {
    const now = 10 * 60_000;
    expect(reviewWindowWord(RUNNING, true, now - 7 * 60_000 - 5, now)).toBe('running, owes a verdict, last broker call 7m ago');
    expect(reviewWindowWord(RUNNING, true, undefined, now)).toBe('running, owes a verdict, no broker call seen');
    expect(reviewWindowWord(RUNNING, false, 0, now)).toBe('running');
    expect(reviewWindowWord(EXITED_1, true, 0, now)).toBe('exited (1)');
  });
});

describe('owedVerdicts', () => {
  it('owes a design verdict for a delivered site with none validated', () => {
    expect(owedVerdicts(DESIGN_OWED)).toEqual({ fidelity: null, design: 'site 4' });
  });
  it('owes a fidelity verdict for a delivered pair with none validated', () => {
    expect(owedVerdicts(FIDELITY_OWED)).toEqual({ fidelity: 'draft revision 3 and inventory revision 2', design: null });
  });
  it('owes nothing for a packet whose delivery did not succeed', () => {
    expect(owedVerdicts({ ...DESIGN_OWED, sent: ['fidelity:3/2'] }).design).toBeNull();
    expect(owedVerdicts({ ...FIDELITY_OWED, sent: ['fidelity:3/1'] }).fidelity).toBeNull();
  });
  it('owes nothing once a verdict validated, blocking or ready', () => {
    expect(owedVerdicts({ ...DESIGN_OWED, designState: 'blocking' }).design).toBeNull();
    expect(owedVerdicts({ ...FIDELITY_OWED, fidelityState: 'ready' }).fidelity).toBeNull();
  });
  it('owes no fidelity verdict while the pair waits on coverage, or before both revisions settle', () => {
    expect(owedVerdicts({ ...FIDELITY_OWED, heldPair: true }).fidelity).toBeNull();
    expect(owedVerdicts({ ...FIDELITY_OWED, inventoryRevision: null }).fidelity).toBeNull();
    expect(owedVerdicts({ ...FIDELITY_OWED, passedDraft: null }).fidelity).toBeNull();
  });
  it('owes no design verdict for a render that gave no site', () => {
    expect(owedVerdicts({ ...DESIGN_OWED, site: -1, sent: ['fidelity:3/2', 'design:-1'] }).design).toBeNull();
  });
});

describe('reviewStall ends a step only on two matching polls', () => {
  const design = (pane: PaneObservation, owedFor: string | null = 'site 4') => [{ role: 'design' as const, owedFor, pane }];
  it('names session-ended-without-verdict for an exited process', () => {
    const previous = new Map<ReviewRole, string>();
    expect(reviewStall(design(EXITED_1), previous)).toBeNull();
    const stall = reviewStall(design(EXITED_1), previous);
    expect(stall).toEqual({
      role: 'design', owedFor: 'site 4', cause: 'session-ended-without-verdict',
      phase: 'ended: the rendered-design review session exited (status 1) without a verdict for site 4 (session-ended-without-verdict)',
    });
  });
  it('names the cause Unknown for a window that is gone', () => {
    const previous = new Map<ReviewRole, string>();
    expect(reviewStall(design(GONE), previous)).toBeNull();
    expect(reviewStall(design(GONE), previous)).toEqual({
      role: 'design', owedFor: 'site 4', cause: 'unknown',
      phase: 'ended: no verdict for site 4 can come from the rendered-design review session: its window is gone, so whether the session ended on its own is Unknown',
    });
  });
  it('never ends a step on an answer tmux gave that says neither alive nor ended: the process may be alive', () => {
    const previous = new Map<ReviewRole, string>();
    for (let i = 0; i < 5; i += 1) expect(reviewStall(design(UNKNOWN), previous)).toBeNull();
  });
  it('never ends a step for a live session, however long', () => {
    const previous = new Map<ReviewRole, string>();
    for (let i = 0; i < 5; i += 1) expect(reviewStall(design(RUNNING), previous)).toBeNull();
  });
  it('never ends a step that owes no verdict', () => {
    const previous = new Map<ReviewRole, string>();
    for (let i = 0; i < 3; i += 1) expect(reviewStall(design(EXITED_1, null), previous)).toBeNull();
  });
  it('lets a verdict read on the poll between count: the second sighting must match the first', () => {
    const previous = new Map<ReviewRole, string>();
    expect(reviewStall(design(EXITED_1), previous)).toBeNull();
    expect(reviewStall(design(EXITED_1, null), previous)).toBeNull();
    expect(reviewStall(design(EXITED_1), previous)).toBeNull();
  });
  it('starts again when the packet owed changes', () => {
    const previous = new Map<ReviewRole, string>();
    expect(reviewStall(design(EXITED_1, 'site 4'), previous)).toBeNull();
    expect(reviewStall(design(EXITED_1, 'site 5'), previous)).toBeNull();
    expect(reviewStall(design(EXITED_1, 'site 5'), previous)?.owedFor).toBe('site 5');
  });
  it('names the fidelity review for a fidelity stall', () => {
    const previous = new Map<ReviewRole, string>();
    const watches = [{ role: 'fidelity' as const, owedFor: 'draft revision 3 and inventory revision 2', pane: EXITED_1 }];
    reviewStall(watches, previous);
    expect(reviewStall(watches, previous)?.phase).toContain('the fidelity review session exited (status 1)');
  });
});
