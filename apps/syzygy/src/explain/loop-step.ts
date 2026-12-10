// The loop (PEX-REQ-050, PEX-REQ-051; `design.md`, "A run's states"; tasks.md 3.3 and 3.4; syzygy-x0j4.6.2). The command runs it
// once the first candidate is published; the core decides every step (`rounds.ts`), and this module only starts what it decides
// and records what happened.
//
//   coach-1 assesses the first candidate, which is kept. Then, at Decide, the loop ends or a round starts. A round asks the run's
//   one escalation first when the kept candidate's valid assessment names a question and none was asked; hands the repair
//   attempt `repair-<n>` the kept candidate's authored files under `candidate/`, the repairs and the lists beside them in
//   `repairs.json`, the source and the recipe; publishes what it returns (its site staged under candidates/<identity>/site/);
//   has `coach-<n+1>` assess it; and compares it with the kept one, which it replaces only as the ordered comparison decides.
//
// A repair attempt that yields no candidate ends its round with no candidate, and the loop ends there. A repaired result the run
// published already (a repair that changed nothing) is that candidate again: it is not assessed a second time, and the comparison
// uses the assessment it has. A step that is blocked, or that the budget ends, ends the loop and the run. A stand-in that records
// no repair result starts no repair attempt, and the loop ends (`design.md`'s stand-in row).
import {
  ESCALATION_ATTEMPT,
  HANDOVER_FILE,
  MOST_REPAIRS,
  MOST_ROUNDS,
  CANDIDATE_DIRECTORY,
  REPAIRS_FILE,
  ROUND_OPEN,
  SETTINGS_FILE,
  compareCandidates,
  decideLoop,
  readStepSettings,
  repairAttempt,
  repairHandOver,
  repairHandover,
  roundCoachAttempt,
  unknownBecause,
  type AuthoredFile,
  type CandidateOrigin,
  type RecipeFile,
  type RecipeSettings,
  type RoundRecord,
  type RunRecord,
} from '@syzygy/polaris-explanation';
import type { FileToBuild, PreparedRun } from './egress.js';
import { escalationStep } from './coach-step.js';
import { authorView, runAttempt, withinBudget, type SessionLauncher } from './session-runner.js';

/** A candidate the run published: its pages, its figures, where its site is staged, what publication wrote there (by path under
 * the site, with digests, and as text, for the stop to write the kept one to `site/`), and its authored files as kept, which a
 * repair attempt is handed. */
export interface PublishedCandidate {
  readonly candidate: string;
  readonly pages: readonly string[];
  /** Every figure publication holds, by each path a coach may name it by (syzygy-x0j4.6.1). */
  readonly figures: readonly string[];
  readonly directory: string;
  /** Every file publication wrote under the staged site, by its path there, with the digest of the bytes it wrote (x0j4.19). */
  readonly site: Readonly<Record<string, string>>;
  readonly files: Readonly<Record<string, string>>;
  readonly authored: readonly AuthoredFile[];
}

/** What a coach step answers for one candidate. */
export type AssessOutcome =
  | { readonly blocked: string }
  | { readonly exhausted: string }
  | { readonly unassessed: string }
  | { readonly noCoach: string }
  | Record<string, never>;

/** How the loop ended the run, for the stop: blocked, out of budget, a candidate with no coach (and which), or the first
 * candidate's coach step started no attempt; nothing when the loop ended at Decide. */
export interface LoopOutcome {
  readonly blocked?: string;
  readonly exhausted?: string;
  readonly noCoach?: string;
  readonly noCoachFor?: string;
  readonly unassessed?: string;
}

export interface LoopContext {
  /** The prepared run, absent when the command has no session step: then no repair attempt can start. */
  readonly run: PreparedRun | undefined;
  readonly out: string;
  readonly recipe: readonly RecipeFile[] | undefined;
  readonly repairLauncher: SessionLauncher | undefined;
  readonly escalationLauncher: SessionLauncher | undefined;
  /** Whether a live repair attempt is given PEX-REQ-003's author's view, unified with the run's PEX-REQ-004 disclosure. */
  readonly repairGivesView?: boolean;
  /** The coach step for a published candidate, by the coach attempt's name. */
  readonly assess: (candidate: PublishedCandidate, attempt: string) => Promise<AssessOutcome>;
  /** Publishes the result intake kept of an attempt; a result the run published already answers that candidate. */
  readonly publish: (attempt: string, origin: CandidateOrigin) => Promise<PublishedCandidate | { readonly unpublished: string }>;
  readonly staged: ReadonlyMap<string, PublishedCandidate>;
  readonly write: (next: RunRecord) => Promise<void>;
  readonly current: () => RunRecord;
}

/** The bounds the loop reads when the recipe's settings cannot be read: then no repair attempt can start either. */
const UNREAD_BOUNDS: Pick<RecipeSettings, 'bounds'> = { bounds: { repairRounds: MOST_ROUNDS, repairsPerRound: MOST_REPAIRS, escalations: 1 } };

const encoder = new TextEncoder();

/** The loop, from the first candidate's assessment to its end. */
export async function runLoop(context: LoopContext, first: PublishedCandidate): Promise<LoopOutcome> {
  const assessed = await context.assess(first, 'coach-1');
  if ('blocked' in assessed || 'exhausted' in assessed || 'noCoach' in assessed) return assessed;
  const unassessed = 'unassessed' in assessed ? { unassessed: assessed.unassessed } : {};
  const settings = readStepSettings(context.recipe?.find((file) => file.path === SETTINGS_FILE)?.bytes, context.current().configuration.budget.measure);
  for (;;) {
    const next = context.current().rounds.length + 1;
    const launcher = context.repairLauncher;
    const repairStep = context.run !== undefined && launcher !== undefined && !('fault' in settings)
      && (launcher.recorded === undefined || await launcher.recorded('repair', repairAttempt(next)));
    const decision = decideLoop(context.current(), 'fault' in settings ? UNREAD_BOUNDS : settings, repairStep);
    if ('end' in decision) {
      await context.write({ ...context.current(), loop: decision.end });
      return unassessed;
    }
    // A round starts only with a repair step, which needs the run, the launcher and the settings.
    const ended = await round(context, context.run!, launcher!, settings as RecipeSettings, decision);
    if (ended !== undefined) return ended;
  }
}

/** One round: the escalation when one is owed, the repair attempt, its candidate published and assessed, and the comparison.
 * Answers how the run ended when a step ended it; undefined when the loop goes back to Decide. */
async function round(
  context: LoopContext,
  run: PreparedRun,
  launcher: SessionLauncher,
  settings: RecipeSettings,
  decision: { readonly round: number; readonly from: string; readonly repairs: readonly unknown[]; readonly question: string | undefined },
): Promise<LoopOutcome | undefined> {
  const { current, write } = context;
  const kept = context.staged.get(decision.from);
  if (kept === undefined) throw new Error(`the kept candidate ${decision.from} was not staged by this run`);

  // The budget before the round is recorded: a round that cannot start sends nothing and leaves no unstarted round in the record.
  // An escalation's answer is read only by the repair, so it is sent only when the repair's ceiling fits after its own.
  const room = decision.question !== undefined
    ? withinBudget(run, settings, 'escalation', 'repair')
    : withinBudget(run, settings, 'repair');
  if (room !== undefined) return room;

  const attempt = repairAttempt(decision.round);
  const update = (patch: Partial<RoundRecord>, extra: Partial<RunRecord> = {}): Promise<void> => write({
    ...current(),
    ...extra,
    rounds: current().rounds.map((entry) => (entry.round === decision.round ? { ...entry, ...patch } : entry)),
  });
  await write({
    ...current(),
    rounds: [...current().rounds, {
      round: decision.round, from: decision.from, repairs: decision.repairs.length, escalation: null, attempt, candidate: unknownBecause(ROUND_OPEN), comparison: null,
    }],
  });

  // The escalation, on the way to the repair (`design.md`: Decide, Escalate, Repair).
  let answer: string | undefined;
  if (decision.question !== undefined) {
    const asked = await escalationStep({
      run, launcher: context.escalationLauncher ?? launcher, out: context.out, recipe: context.recipe, candidate: decision.from,
      question: decision.question, pages: kept.pages, directory: kept.directory, write, current,
    });
    if ('blocked' in asked || 'exhausted' in asked) return asked;
    answer = asked.answer;
    await update({ escalation: ESCALATION_ATTEMPT });
  }

  // The repair attempt: the source, the recipe, the kept candidate's authored files, the repairs and the hand-over; a live repair
  // attempt is an author attempt and is also given PEX-REQ-003's author's view when configured (`repairGivesView`), checked before
  // and after it. A stand-in repair never receives the view.
  const repairNoun = `the repair attempt of round ${decision.round}`;
  const viewing = launcher.origin !== 'stand-in' && context.repairGivesView === true
    ? await authorView(run, true, repairNoun)
    : {};
  if ('blocked' in viewing) return { blocked: viewing.blocked };
  const handOver = repairHandOver(current(), decision.from, answer);
  if (handOver === undefined) throw new Error(`a round started for ${decision.from}, whose assessment hands over no repair`);
  const files: FileToBuild[] = [
    ...(context.recipe ?? []).map((file) => ({ path: `recipe/${file.path}`, bytes: file.bytes })),
    { path: HANDOVER_FILE, bytes: encoder.encode(repairHandover(attempt, handOver.repairs.length, handOver.escalation !== null, viewing.view !== undefined)) },
    { path: REPAIRS_FILE, bytes: encoder.encode(`${JSON.stringify(handOver, null, 2)}\n`) },
    ...kept.authored.map((file) => ({ path: `${CANDIDATE_DIRECTORY}/${file.path}`, bytes: file.bytes })),
  ];
  const repaired = await runAttempt(run, launcher, {
    attempt, role: 'repair', files, settings, noun: repairNoun, noResult: 'no candidate',
    ...(viewing.view === undefined ? {} : { view: viewing.view }),
  });
  if ('blocked' in repaired || 'exhausted' in repaired) return repaired;
  if ('noResult' in repaired) {
    await update({ candidate: unknownBecause(repaired.noResult) });
    return undefined;
  }
  const published = await context.publish(attempt, launcher.origin);
  if ('unpublished' in published) {
    await update({ candidate: unknownBecause(published.unpublished) });
    return undefined;
  }
  await update({ candidate: published.candidate });

  // Its one assessment, unless the run assessed this candidate already.
  if (!current().assessments.some((entry) => entry.candidate === published.candidate)) {
    const coach = roundCoachAttempt(decision.round);
    const assessed = await context.assess(published, coach);
    if ('blocked' in assessed || 'exhausted' in assessed) return assessed;
    if ('noCoach' in assessed) return { noCoach: assessed.noCoach, noCoachFor: published.candidate };
  }

  // The ordered comparison, the only thing that replaces the kept candidate.
  const comparison = compareCandidates(current(), decision.from, published.candidate);
  await update({ comparison }, comparison.laterKept ? { keptCandidate: published.candidate } : {});
  return undefined;
}
