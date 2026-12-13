// The stop of a run (PEX-REQ-051's table; `design.md`, "A run's states"). `decideStop` is the one place a stop reason is decided:
// it reads the five rows in the table's order and records the first that applies, so a run stops with exactly one reason.
//
//   1. *evidence or access blocked*: the run could not go on for want of an input. A run blocked at preparation (a declaration,
//      policy, subject or commit it could not read) or at a send, and a run that published a candidate and had no coach to
//      assess it (no session launcher, or a stand-in with no coach result): that is not a defect of its recipe
//      (syzygy-x0j4.11).
//   2. *budget exhausted*: a step did not start because its ceiling did not fit in what remained, or the attempts charged so far
//      passed the budget (PEX-REQ-050; `loop.ts`). The second is read from the record itself, so an overrun the caller did not
//      report still stops the run here.
//   3. *recipe defect*: the site holds a file neither publication nor the command wrote there, or not as written; no candidate
//      was published; the kept candidate has no valid assessment (its coach step started no attempt because the recipe or its
//      settings could not be read, or its assessment is invalid); a check on it is recorded as not run; or the shell's own
//      check failed.
//   4. and 5. *ready within inspected scope* or *plateau*, by the conditions `stopAfterAssessment` names.
//
// A site file nobody wrote never hides a reason that ranks above *recipe defect*: rows 1 and 2 keep their reason, and their
// detail names the paths too.
import type { RunRecord } from './run-record.js';
import { RELATIONSHIP_NOT_ASSESSED, candidateRelationships } from './relationships.js';
import { overrun } from './loop.js';
import { isUnknown, type StopReason } from './vocabulary.js';

export interface StopDecision {
  readonly reason: StopReason;
  readonly detail: string;
}

/** `published` names the candidate an author's result published (syzygy-x0j4.4.3), when one did; `noCoach` why the run had no
 * coach to assess it, which stops it *evidence or access blocked*; `unassessed` why the coach step started no attempt, which
 * leaves the candidate with no assessment, so the run stops *recipe defect*, and says why. `unpublished` says why none was
 * published. */
export function stopWithoutLoop(
  blocked: string | undefined,
  published?: { readonly candidate?: string; readonly unassessed?: string; readonly noCoach?: string; readonly unpublished?: string },
): StopDecision {
  if (blocked !== undefined) return { reason: 'evidence or access blocked', detail: blocked };
  if (published?.candidate !== undefined && published.noCoach !== undefined) {
    return {
      reason: 'evidence or access blocked',
      detail: `candidate ${published.candidate} was published, and the run had no coach to assess it: ${published.noCoach}; an assessment needs a coach, so the run could not go on`,
    };
  }
  if (published?.candidate !== undefined) {
    return {
      reason: 'recipe defect',
      detail: `candidate ${published.candidate} was published, but no coach assessed it: ${published.unassessed ?? 'no coach attempt was started'}, so no candidate has a valid assessment`,
    };
  }
  if (published?.unpublished !== undefined) return { reason: 'recipe defect', detail: `no candidate was published: ${published.unpublished}` };
  return {
    reason: 'recipe defect',
    detail: 'no candidate was published: this version of the explain command prepares the source and has no author step yet',
  };
}

/** A required shell that failed admission is a defect of the recipe, including on a repair the run did not keep. */
function shellDefect(record: RunRecord): StopDecision | undefined {
  const failed = record.checks.filter((check) => check.result === 'failed' && check.check === 'shell-constructs');
  if (failed.length === 0) return undefined;
  const paths = failed.map((check) => `${check.subject} on candidate ${check.candidate}`);
  return { reason: 'recipe defect', detail: `shell-constructs failed, so publication withheld ${paths.join(', ')}` };
}

/** The stop of a run whose loop ended with a kept candidate that has its assessment (rows 3 to 5), its detail opening with why
 * the loop ended (`record.loop`, `rounds.ts`). In order: *recipe defect* when the assessment is invalid, a check on the candidate is recorded
 * as not run, or the shell's own check (shell-constructs) failed; *ready within inspected scope* when no check on the candidate
 * failed, the scope holds every stop of the primary reading route, every required relationship the run lists is drawn, and no
 * trust failure is known, found by a check or reported by the coach; else
 * *plateau*, naming each condition not met (`design.md`, "A run's states"; PEX-REQ-051). No score enters the decision. */
export function stopAfterAssessment(record: RunRecord, candidate: string): StopDecision {
  const assessments = record.assessments;
  const assessment = assessments.find((entry) => entry.candidate === candidate);
  const published = record.candidates.find((entry) => entry.identity === candidate);
  if (assessment === undefined || published === undefined) return stopWithoutLoop(undefined, { candidate });
  if (!assessment.valid) {
    return { reason: 'recipe defect', detail: `candidate ${candidate} has no valid assessment: its assessment is invalid (${assessment.reasons.join('; ')})` };
  }
  const checks = record.checks.filter((check) => check.candidate === candidate);
  const notRun = checks.filter((check) => check.result === 'not-run');
  if (notRun.length > 0) {
    return { reason: 'recipe defect', detail: `a check on candidate ${candidate} is recorded as not run: ${notRun.map((check) => `${check.check} on ${check.subject}`).join(', ')}` };
  }
  const defect = shellDefect(record);
  if (defect !== undefined) return defect;
  const unmet: string[] = [];
  const failed = checks.filter((check) => check.result === 'failed');
  if (failed.length > 0) unmet.push(`${failed.length === 1 ? 'a check on the candidate failed' : `${failed.length} checks on the candidate failed`} (${failed.map((check) => `${check.check} on ${check.subject}`).join(', ')})`);
  const outside = [...new Set(published.route.map((stop) => stop.href.split('#')[0] ?? ''))].filter((page) => !assessment.scope.pages.includes(page));
  if (outside.length > 0) unmet.push(`the inspected scope leaves out ${outside.length === 1 ? 'a page' : 'pages'} of the primary reading route (${outside.join(', ')})`);
  // A relationship that is missing, or Unknown for this candidate, is not drawn (PEX-REQ-032, `relationships.ts`).
  const dispositions = candidateRelationships(assessments, candidate);
  const missing = isUnknown(dispositions) ? [] : dispositions.filter((entry) => entry.disposition !== 'drawn').map((entry) => (entry.disposition === 'missing' ? entry.relationship : `${entry.relationship}, Unknown: ${RELATIONSHIP_NOT_ASSESSED}`));
  if (missing.length > 0) unmet.push(`${missing.length === 1 ? 'a required relationship is' : `${missing.length} required relationships are`} not drawn (${missing.join('; ')})`);
  const found = published.trustFailures.length;
  const reported = assessment.trustFailures.length;
  if (found + reported > 0) unmet.push(`trust failures are known: ${found} found by the capability's checks and ${reported} reported by the coach`);
  const ended = record.loop === null ? "the loop's end is not recorded" : `the loop ended: ${record.loop.detail}`;
  if (unmet.length === 0) {
    return { reason: 'ready within inspected scope', detail: `${ended}; candidate ${candidate} meets each condition within the inspected scope (${assessment.scope.pages.join(', ')}), which is not a statement that the explanation is complete, correct or verified` };
  }
  return { reason: 'plateau', detail: `${ended}; candidate ${candidate} is not ready: ${unmet.join('; ')}` };
}

/** What the command knows of a run at its stop that the record does not say: why it was blocked; why a step did not start for
 * want of budget; why the published candidate had no coach, or no coach attempt; why nothing was published; and what the site
 * audit found that neither publication nor the command wrote there. */
export interface StopInputs {
  readonly blocked?: string;
  readonly exhausted?: string;
  readonly noCoach?: string;
  /** The candidate that had no coach, when it is not the kept one (a round's candidate); the kept one otherwise. */
  readonly noCoachFor?: string;
  readonly unassessed?: string;
  readonly unpublished?: string;
  readonly foreign?: readonly string[];
}

/** The detail that names what the site audit found. */
const foreignFound = (foreign: readonly string[]): string =>
  `the site holds what neither publication nor the command wrote there, or not as written, left out of the manifest and the record: ${foreign.join(', ')}`;

/** The one stop reason of a run: the first row of PEX-REQ-051's table that applies, over the record as it stands at the stop
 * and what the command knows beside it. The kept candidate is the record's (`keptCandidate`). */
export function decideStop(record: RunRecord, inputs: StopInputs): StopDecision {
  const foreign = inputs.foreign ?? [];
  const naming = (stop: StopDecision): StopDecision => (foreign.length === 0 ? stop : { reason: stop.reason, detail: `${stop.detail}; ${foreignFound(foreign)}` });
  const kept = record.keptCandidate ?? undefined;
  // Row 1.
  if (inputs.blocked !== undefined) return naming(stopWithoutLoop(inputs.blocked));
  const coachless = inputs.noCoachFor ?? kept;
  if (coachless !== undefined && inputs.noCoach !== undefined) return naming(stopWithoutLoop(undefined, { candidate: coachless, noCoach: inputs.noCoach }));
  // Row 2.
  const passed = overrun(record.configuration.budget, record.attempts);
  const exhausted = inputs.exhausted ?? (passed !== undefined && 'exhausted' in passed ? passed.exhausted : undefined);
  if (exhausted !== undefined) return naming({ reason: 'budget exhausted', detail: exhausted });
  // Row 3, and then rows 4 and 5.
  if (foreign.length > 0) return { reason: 'recipe defect', detail: foreignFound(foreign) };
  const defect = shellDefect(record);
  if (defect !== undefined) return defect;
  if (kept === undefined) return stopWithoutLoop(undefined, inputs.unpublished === undefined ? undefined : { unpublished: inputs.unpublished });
  if (!record.assessments.some((entry) => entry.candidate === kept)) {
    return stopWithoutLoop(undefined, { candidate: kept, ...(inputs.unassessed === undefined ? {} : { unassessed: inputs.unassessed }) });
  }
  return stopAfterAssessment(record, kept);
}
