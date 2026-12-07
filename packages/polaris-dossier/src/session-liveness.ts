/**
 * Whether a launched run's review session can still return the verdict the run waits for (syzygy-5dhm.149).
 *
 * The supervisor knows two things about each review session without opening anything the session writes: what tmux says of the
 * session's window (its pane alive, its process exited with a status, the window gone, or an answer that says none of these), and which
 * review packets it delivered. A review role owes a verdict from the moment its packet is delivered until a verdict for that packet
 * validates. A session that owes a verdict and whose process has exited can never return it, so the run ends that step with the named
 * cause `session-ended-without-verdict` instead of waiting out its deadline. Where its window is gone (the supervisor keeps a review
 * window after its process exits, so a gone window means something closed it), no verdict can come from it either, but nothing observed
 * says the session ended on its own: the cause is Unknown (VIS-2). Where tmux gives no answer the supervisor can read, the process may be
 * alive, so nothing ends; the window reads Unknown, never running.
 *
 * A sighting ends the step only when the previous poll saw the same thing for the same packet, so a verdict written just before its
 * session exits is read on the poll between and still counts. Everything here is pure; the supervisor supplies tmux's answers.
 */

/** What tmux says of one role session's window. */
export type PaneObservation =
  | { readonly kind: 'running' }
  | { readonly kind: 'exited'; readonly status: string }
  | { readonly kind: 'gone' }
  | { readonly kind: 'unknown' };

/** The review roles that owe a verdict once their packet is delivered. */
export type ReviewRole = 'fidelity' | 'design';

/** The named causes a stalled review step ends with. */
export const SESSION_ENDED_WITHOUT_VERDICT = 'session-ended-without-verdict';
export type StallCause = typeof SESSION_ENDED_WITHOUT_VERDICT | 'unknown';

/** Reads tmux `list-panes -F '#{pane_dead} #{pane_dead_status}'`: a pane whose process is alive, one whose process exited (with its
 * status, or `?` where tmux gave none), a window tmux cannot find, or an answer that says none of these. */
export function parsePaneState(status: number | null, stdout: string, stderr: string): PaneObservation {
  // tmux 3.x words a missing target `can't find window: <name>` (or pane, or session: a gone session holds no window).
  if (status !== 0) return /can't find (window|pane|session)/u.test(stderr) ? { kind: 'gone' } : { kind: 'unknown' };
  const first = stdout.split('\n')[0]?.trim() ?? '';
  const m = /^([01])(?: (\S*))?$/u.exec(first);
  if (m === null) return { kind: 'unknown' };
  return m[1] === '1' ? { kind: 'exited', status: m[2] === undefined || m[2] === '' ? '?' : m[2] } : { kind: 'running' };
}

/** The window's word on the run's screen. Only a live pane reads `running`; a window tmux cannot answer for reads Unknown, never running. */
export function paneWord(pane: PaneObservation): string {
  switch (pane.kind) {
    case 'running': return 'running';
    case 'exited': return `exited (${pane.status})`;
    case 'gone': return 'gone';
    case 'unknown': return 'Unknown';
  }
}

/** A live review session that owes a verdict also shows how long since its last broker call (or that it has made none since launch). */
export function reviewWindowWord(pane: PaneObservation, owed: boolean, lastCallAt: number | undefined, now: number): string {
  const word = paneWord(pane);
  if (pane.kind !== 'running' || !owed) return word;
  if (lastCallAt === undefined) return `${word}, owes a verdict, no broker call seen`;
  const minutes = Math.max(0, Math.floor((now - lastCallAt) / 60_000));
  return `${word}, owes a verdict, last broker call ${minutes}m ago`;
}

/** One poll's view of a review role: the packet it owes a verdict for (null when it owes none) and its window. */
export interface ReviewWatch {
  readonly role: ReviewRole;
  /** The delivered packet still without a validated verdict, e.g. `draft 3, inventory 2` or `site 4`; null when no verdict is owed. */
  readonly owedFor: string | null;
  readonly pane: PaneObservation;
}

export interface ReviewStall {
  readonly role: ReviewRole;
  readonly owedFor: string;
  readonly cause: StallCause;
  /** The phase line the run ends with. */
  readonly phase: string;
}

/** The sighting key a poll leaves for the next: null when this poll saw nothing that would end the step. Only an exited process and a
 * gone window are sightings; a live pane and an answer tmux gave that says neither are not. */
export function stallSighting(watch: ReviewWatch): string | null {
  if (watch.owedFor === null || (watch.pane.kind !== 'exited' && watch.pane.kind !== 'gone')) return null;
  return `${watch.owedFor}|${paneWord(watch.pane)}`;
}

/**
 * The stall that ends a review step, or null. `previous` holds each role's sighting from the poll before and is updated in place, so the
 * caller keeps one map for the run's loop. A role ends its step only when this poll and the one before saw the same packet owed and the
 * same ended window.
 */
export function reviewStall(watches: readonly ReviewWatch[], previous: Map<ReviewRole, string>): ReviewStall | null {
  let found: ReviewStall | null = null;
  for (const watch of watches) {
    const sighting = stallSighting(watch);
    const before = previous.get(watch.role);
    if (sighting === null) { previous.delete(watch.role); continue; }
    previous.set(watch.role, sighting);
    if (found !== null || before !== sighting) continue;
    found = stallOf(watch);
  }
  return found;
}

function stallOf(watch: ReviewWatch): ReviewStall {
  const owedFor = watch.owedFor!;
  const name = watch.role === 'fidelity' ? 'fidelity review' : 'rendered-design review';
  if (watch.pane.kind === 'exited') {
    return {
      role: watch.role, owedFor, cause: SESSION_ENDED_WITHOUT_VERDICT,
      phase: `ended: the ${name} session exited (status ${watch.pane.status}) without a verdict for ${owedFor} (${SESSION_ENDED_WITHOUT_VERDICT})`,
    };
  }
  return {
    role: watch.role, owedFor, cause: 'unknown',
    phase: `ended: no verdict for ${owedFor} can come from the ${name} session: its window is gone, so whether the session ended on its own is Unknown`,
  };
}

/** What one poll of the run's loop knows about the review steps, read from the run directory and the supervisor's own state. */
export interface ReviewProgress {
  /** The draft and inventory revisions a fidelity packet would be built from now, or null where either is not settled. */
  readonly passedDraft: number | null;
  readonly inventoryRevision: number | null;
  /** Whether the current pair waits on inventory coverage, so no fidelity packet goes out. */
  readonly heldPair: boolean;
  readonly fidelityState: 'none' | 'blocking' | 'ready';
  /** The rendered site of the passed draft (a number at or above 0), or null where none was rendered. */
  readonly site: number | null;
  readonly designState: 'none' | 'blocking' | 'ready';
  /** The packets whose delivery succeeded: `fidelity:<draft>/<inventory>` and `design:<site>`. A delivery Syzygy gave up on is not one. */
  readonly sent: readonly string[];
}

/** The packet each review role owes a verdict for now: delivered, and with no validated verdict for it yet. */
export function owedVerdicts(progress: ReviewProgress): { readonly fidelity: string | null; readonly design: string | null } {
  const { passedDraft, inventoryRevision, site } = progress;
  const fidelity = passedDraft !== null && inventoryRevision !== null && !progress.heldPair && progress.fidelityState === 'none'
    && progress.sent.includes(fidelityPacketKey(passedDraft, inventoryRevision)) ? `draft revision ${passedDraft} and inventory revision ${inventoryRevision}` : null;
  const design = site !== null && site >= 0 && progress.designState === 'none' && progress.sent.includes(designPacketKey(site)) ? `site ${site}` : null;
  return { fidelity, design };
}
export const fidelityPacketKey = (draft: number, inventory: number): string => `fidelity:${draft}/${inventory}`;
export const designPacketKey = (site: number): string => `design:${site}`;

/** The supervisor's watch over its review sessions across polls: which packet each owes, what tmux says of its window, and the sightings
 * carried from one poll to the next. `observe` asks tmux (or a test's fake) about one role's window. */
export class ReviewSessionWatch {
  private readonly previous = new Map<ReviewRole, string>();
  constructor(private readonly observe: (role: ReviewRole) => PaneObservation) {}
  /** One poll: the stall that ends a review step, or null; and every role's window as observed, for the screen. */
  poll(progress: ReviewProgress): { readonly stall: ReviewStall | null; readonly panes: ReadonlyMap<ReviewRole, PaneObservation>; readonly owed: ReturnType<typeof owedVerdicts> } {
    const owed = owedVerdicts(progress);
    const panes = new Map<ReviewRole, PaneObservation>((['fidelity', 'design'] as const).map((role) => [role, this.observe(role)]));
    const stall = reviewStall([
      { role: 'fidelity', owedFor: owed.fidelity, pane: panes.get('fidelity')! },
      { role: 'design', owedFor: owed.design, pane: panes.get('design')! },
    ], this.previous);
    return { stall, panes, owed };
  }
}
