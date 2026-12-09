// The loop controller's budget and usage arithmetic (PEX-REQ-050, PEX-REQ-052; tasks.md 3.3 and 3.5; syzygy-x0j4.6.2). It
// decides, over the run's budget and the attempts recorded so far, whether a step's ceiling fits in what remains, whether the
// run has passed its budget, and what the attempts used in total. It starts nothing and reads no clock: the command asks it
// before each session step and after each attempt is recorded.
//
// The budget is in one usage measure, one of the counts the session tool reports, and every charge and ceiling the arithmetic
// subtracts must be in that measure. A sum across two measures has no meaning, so a budget in a name that is no usage measure,
// or a charge or ceiling in another measure than the budget's, is refused before anything is subtracted (the guard the audit of
// 2026-12-08 asked for). Every attempt is charged (`session.ts`): its reported figure in the budget's measure, or its step's
// ceiling when that figure was not reported, so the sum of charges is complete by construction. Usage totals are another
// matter: a measure an attempt did not report has no figure, and a total says how many attempts it covers out of how many.
import { entry } from './keyed.js';
import { USAGE_MEASURES, type AttemptRecord, type RecipeSettings, type StepRole, type UsageMeasure } from './session.js';
import { isUnknown, unknownBecause, type Unknown } from './vocabulary.js';

/** The run's budget as its record holds it: a limit and the measure it is stated in. */
export interface Budget {
  readonly limit: number;
  readonly measure: string;
}

/** What the arithmetic reads of an attempt: its name, its charge, and what it reported. */
export type ChargedAttempt = Pick<AttemptRecord, 'attempt' | 'charged' | 'usage' | 'costUsd'>;

/** Whether a value names one of the usage measures: a narrowing the checker follows, never a cast. */
const isUsageMeasure = (value: unknown): value is UsageMeasure => (USAGE_MEASURES as readonly unknown[]).includes(value);

/** The charges summed, in the budget's measure: the total and how many attempts were charged at their ceiling. */
interface Charged {
  readonly measure: UsageMeasure;
  readonly charged: number;
  readonly atCeiling: number;
}

/** Sums the attempts' charges, or says why no sum can be made. Nothing is subtracted from a budget that is not a positive figure
 * in a usage measure, and no charge in another measure is added. */
function sumCharges(budget: Budget, attempts: readonly ChargedAttempt[]): Charged | { readonly refused: string } {
  const measure = budget.measure;
  if (!isUsageMeasure(measure)) {
    return { refused: `the run's budget is in ${JSON.stringify(measure)}, which is not one of the usage measures the session tool reports (${USAGE_MEASURES.join(', ')}), so nothing is charged against it` };
  }
  if (typeof budget.limit !== 'number' || !(budget.limit > 0)) {
    return { refused: `the run's budget of ${String(budget.limit)} is not a positive figure, so nothing is charged against it` };
  }
  let charged = 0;
  let atCeiling = 0;
  for (const attempt of attempts) {
    if (attempt.charged.measure !== measure) {
      return { refused: `attempt ${attempt.attempt} was charged in ${attempt.charged.measure}, and the run's budget is in ${measure}, so no sum is made` };
    }
    charged += attempt.charged.amount;
    if (attempt.charged.basis === 'ceiling') atCeiling += 1;
  }
  return { measure, charged, atCeiling };
}

/** Why a step may not start: the budget cannot take it (`exhausted`, the stop reason *budget exhausted*), or no comparison of
 * its ceiling with the budget can be made (`refused`: the measures differ, so the run starts no step). */
export type StepRefusal = { readonly exhausted: string } | { readonly refused: string };

/** Whether a step of `role` may start: its ceiling, from the recipe's settings, is in the budget's measure and no more than the
 * budget less every charge so far. Undefined when it may. A ceiling equal to what remains fits. With `then`, the step is one
 * that is worth starting only when the step after it can start too (the escalation, whose answer only a repair reads), so the
 * two ceilings together must fit. */
export function stepFits(
  budget: Budget,
  attempts: readonly ChargedAttempt[],
  settings: Pick<RecipeSettings, 'ceilings'>,
  role: StepRole,
  then?: StepRole,
): StepRefusal | undefined {
  const sum = sumCharges(budget, attempts);
  if ('refused' in sum) return sum;
  if (settings.ceilings.measure !== sum.measure) {
    return { refused: `the recipe's settings give the step ceilings in ${settings.ceilings.measure}, and the run's budget is in ${sum.measure}, so no step starts` };
  }
  const ceiling = entry(settings.ceilings.steps, role);
  const after = then === undefined ? 0 : entry(settings.ceilings.steps, then);
  const remaining = budget.limit - sum.charged;
  if (ceiling + after > remaining) {
    const charged = `the ${remaining} left of the budget of ${budget.limit} ${sum.measure} (${sum.charged} charged over ${attempts.length} ${attempts.length === 1 ? 'attempt' : 'attempts'})`;
    return {
      exhausted: then === undefined
        ? `the ${role} step was not started: its ceiling of ${ceiling} ${sum.measure} is more than ${charged}`
        : `the ${role} step was not started: its ceiling of ${ceiling} and the ${then} step's after it of ${after}, ${ceiling + after} ${sum.measure} together, are more than ${charged}`,
    };
  }
  return undefined;
}

/** Whether the attempts charged so far take the run past its budget: the overrun, said, or undefined when they do not. A run at
 * exactly its budget has not passed it. The last attempt is the one that passed it, since the run checks after every attempt. */
export function overrun(budget: Budget, attempts: readonly ChargedAttempt[]): StepRefusal | undefined {
  const sum = sumCharges(budget, attempts);
  if ('refused' in sum) return sum;
  if (sum.charged <= budget.limit) return undefined;
  const last = attempts.at(-1);
  return {
    exhausted: `the run passed its budget: ${sum.charged} ${sum.measure} charged against a budget of ${budget.limit} ${sum.measure}, an overrun of ${sum.charged - budget.limit}, after attempt ${last === undefined ? 'none' : last.attempt}`,
  };
}

/** One usage measure over the run's attempts: the sum of the figures reported, how many attempts reported one out of
 * how many there were, and whether that is all of them. With attempts but no figure reported, the total is Unknown, never zero.
 * With no attempt at all, nothing was used, and the total is 0 over 0 of 0, complete: an observed absence. */
export interface MeasureTotal {
  readonly measure: UsageMeasure;
  /** The figures summed. Named `amount`, never `total`: PEX-REQ-040's sweep refuses a key that reads as a cross-dimension figure. */
  readonly amount: number | Unknown;
  readonly covers: number;
  readonly of: number;
  readonly complete: boolean;
}

/** The tool's own figures in US dollars, summed where reported: Inferred, as each is, with how it was worked out. */
export interface CostTotal {
  readonly value: number | Unknown;
  readonly covers: number;
  readonly of: number;
  readonly complete: boolean;
  readonly label: 'Inferred';
  readonly how: string;
}

/** What the run spent against its budget, in the budget's measure: every attempt is charged, so this sum is complete. */
export interface Spend {
  readonly measure: UsageMeasure;
  readonly budget: number;
  readonly charged: number;
  /** How many attempts were charged at their step's ceiling because the figure in the budget's measure was not reported. */
  readonly chargedAtCeiling: number;
  /** The budget less the charges; 0 once they pass it. */
  readonly remaining: number;
  /** By how much the charges passed the budget, or null when they did not. */
  readonly overrun: number | null;
}

/** The run's usage, as the record names it at the stop (PEX-REQ-052): one total per measure, each apart from the others (no
 * figure combines two measures), the tool's dollar figures apart again, and the spend against the budget. */
export interface UsageTotals {
  readonly attempts: number;
  readonly measures: readonly MeasureTotal[];
  readonly costUsd: CostTotal;
  readonly spend: Spend | Unknown;
}

/** How the dollar total is worked out. */
export const COST_HOW = "the sum of the session tool's total_cost_usd over the attempts that reported one; the tool works each out from its token counts";

const attemptsWord = (count: number): string => (count === 1 ? 'attempt' : 'attempts');

/** Why a measure's total is Unknown: there were attempts and none reported it. */
const noneReported = (what: string, of: number): Unknown =>
  unknownBecause(`none of the run's ${of} ${attemptsWord(of)} reported ${what}`);

/** The usage totals of the attempts given, against the budget given. */
export function usageTotals(budget: Budget, attempts: readonly ChargedAttempt[]): UsageTotals {
  const of = attempts.length;
  const measures = USAGE_MEASURES.map((measure): MeasureTotal => {
    let total = 0;
    let covers = 0;
    for (const attempt of attempts) {
      const figure = entry(attempt.usage, measure);
      if (isUnknown(figure)) continue;
      total += figure;
      covers += 1;
    }
    return { measure, amount: covers === 0 && of > 0 ? noneReported(measure, of) : total, covers, of, complete: covers === of };
  });
  let cost = 0;
  let costCovers = 0;
  for (const attempt of attempts) {
    if (isUnknown(attempt.costUsd)) continue;
    cost += attempt.costUsd.value;
    costCovers += 1;
  }
  const sum = sumCharges(budget, attempts);
  return {
    attempts: of,
    measures,
    costUsd: {
      value: costCovers === 0 && of > 0 ? noneReported('a cost in US dollars', of) : cost,
      covers: costCovers,
      of,
      complete: costCovers === of,
      label: 'Inferred',
      how: COST_HOW,
    },
    spend: 'refused' in sum
      ? unknownBecause(sum.refused)
      : {
        measure: sum.measure,
        budget: budget.limit,
        charged: sum.charged,
        chargedAtCeiling: sum.atCeiling,
        remaining: sum.charged > budget.limit ? 0 : budget.limit - sum.charged,
        overrun: sum.charged > budget.limit ? sum.charged - budget.limit : null,
      },
  };
}
