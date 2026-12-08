// The stop of a run with no loop. Of the five stop reasons (`vocabulary.ts`), the first that applies is recorded: a run blocked
// at preparation (a declaration, policy, subject or commit it could not read) stops *evidence or access blocked*; any other run
// of this version stops *recipe defect*, because it published no candidate (`design.md`, "A run's states", row 3). The author
// step that can publish one arrives with tasks 1.16 to 1.18; until then this is honest about why nothing was published.
import type { StopReason } from './vocabulary.js';

export interface StopDecision {
  readonly reason: StopReason;
  readonly detail: string;
}

/** `published` names the candidate a stand-in author's result published (syzygy-x0j4.4.3), when one did: it has no coach's
 * assessment, so the run still stops *recipe defect*, and says why. `unpublished` says why a stand-in published none. */
export function stopWithoutLoop(blocked: string | undefined, published?: { readonly candidate?: string; readonly unpublished?: string }): StopDecision {
  if (blocked !== undefined) return { reason: 'evidence or access blocked', detail: blocked };
  if (published?.candidate !== undefined) {
    return {
      reason: 'recipe defect',
      detail: `candidate ${published.candidate} was published, but no coach assessed it: this version of the explain command has no assessment step yet, so no candidate has a valid assessment`,
    };
  }
  if (published?.unpublished !== undefined) return { reason: 'recipe defect', detail: `no candidate was published: ${published.unpublished}` };
  return {
    reason: 'recipe defect',
    detail: 'no candidate was published: this version of the explain command prepares the source and has no author step yet',
  };
}
