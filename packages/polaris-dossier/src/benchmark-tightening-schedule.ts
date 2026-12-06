import { deepFreeze, isRecord } from '@syzygy/support';

/** Pure, frozen evaluator for the Polaris benchmark R18 tightening schedule (pursuit 2026-11-21b R18 slice 2,
 * syzygy-5dhm.96, moving syzygy-5dhm.18), as `docs/polaris-generation/BENCHMARK-TIGHTENING-SCHEDULE-v1.md` fixes it
 * before the first full corpus pass. Additive over `BENCHMARK-v4.md` and `benchmark-win-rule-v4.ts`; reads no file,
 * starts no process, and calls no model. Missing or unscored dimensions stay `unknown` (VIS-2), never zero or pass. */

export const TIGHTENING_SCHEDULE_FORMAT = 'polaris-benchmark-tightening-schedule/1';
export const TIGHTENING_SCHEDULE_FREEZE_FORMAT = 'polaris-benchmark-tightening-schedule-freeze/1';

export type TighteningStageId = 'initial-tolerance' | 'not-worse' | 'better-on-at-least-one';
export type TighteningDimension = 'comprehension' | 'depth';
export type TighteningTermOutcome = 'pass' | 'loss' | 'unknown';
export type TighteningVerdictOutcome = 'pass' | 'loss' | 'unresolved';

export const TIGHTENING_DIMENSIONS: readonly TighteningDimension[] = deepFreeze(['comprehension', 'depth']);
export const TIGHTENING_STAGE_IDS: readonly TighteningStageId[] = deepFreeze([
  'initial-tolerance',
  'not-worse',
  'better-on-at-least-one',
]);

export interface TighteningStage {
  readonly id: TighteningStageId;
  readonly label: string;
  /** Inclusive lower bound on completed full corpus passes before the pass being scored. */
  readonly minCompletedPasses: number;
  /** Inclusive upper bound on completed full corpus passes, or null when unbounded. */
  readonly maxCompletedPasses: number | null;
  /** Corresponding 1-indexed corpus pass lower bound (calibration is pass 0 and stays in stage 1). */
  readonly minPassNumber: number;
  /** Corresponding 1-indexed corpus pass upper bound, or null when unbounded. */
  readonly maxPassNumber: number | null;
  /** Multiplicative floor applied to the baseline arm's share (0.9 or 1). */
  readonly toleranceFactor: number;
  /** Exact rational numerator/denominator of toleranceFactor for boundary comparisons. */
  readonly toleranceNumerator: number;
  readonly toleranceDenominator: number;
  /** Maximum allowed relative deficit below baseline (0.1 for 10%, 0 thereafter). */
  readonly maxRelativeDeficit: number;
  /** True from pass 5 (after 4 completed passes): must also be strictly greater on comprehension or depth. */
  readonly requireStrictlyBetterOnAtLeastOne: boolean;
}

export const TIGHTENING_SCHEDULE: readonly TighteningStage[] = deepFreeze([
  {
    id: 'initial-tolerance',
    label: 'initial ten percent tolerance',
    minCompletedPasses: 0,
    maxCompletedPasses: 1,
    minPassNumber: 1,
    maxPassNumber: 2,
    toleranceFactor: 0.9,
    toleranceNumerator: 9,
    toleranceDenominator: 10,
    maxRelativeDeficit: 0.1,
    requireStrictlyBetterOnAtLeastOne: false,
  },
  {
    id: 'not-worse',
    label: 'not worse',
    minCompletedPasses: 2,
    maxCompletedPasses: 3,
    minPassNumber: 3,
    maxPassNumber: 4,
    toleranceFactor: 1,
    toleranceNumerator: 1,
    toleranceDenominator: 1,
    maxRelativeDeficit: 0,
    requireStrictlyBetterOnAtLeastOne: false,
  },
  {
    id: 'better-on-at-least-one',
    label: 'better on at least one of the two',
    minCompletedPasses: 4,
    maxCompletedPasses: null,
    minPassNumber: 5,
    maxPassNumber: null,
    toleranceFactor: 1,
    toleranceNumerator: 1,
    toleranceDenominator: 1,
    maxRelativeDeficit: 0,
    requireStrictlyBetterOnAtLeastOne: true,
  },
]);

export interface TighteningArmScores {
  readonly comprehension: number | null;
  readonly depth: number | null;
}

export interface TighteningEvaluationInput {
  /** Number of completed full corpus passes before the pass being scored (0 for calibration and pass 1). */
  readonly completedPasses: number;
  readonly polaris: TighteningArmScores;
  readonly baseline: TighteningArmScores;
}

export interface TighteningTerm {
  readonly outcome: TighteningTermOutcome;
  readonly why: string;
}

export interface TighteningEvaluation {
  readonly format: typeof TIGHTENING_SCHEDULE_FORMAT;
  readonly completedPasses: number;
  readonly stage: TighteningStage;
  readonly outcome: TighteningVerdictOutcome;
  readonly lost: readonly TighteningDimension[];
  readonly open: readonly TighteningDimension[];
  readonly terms: Readonly<Record<TighteningDimension, TighteningTerm>>;
  readonly strictlyBetterOn: readonly TighteningDimension[];
}

export type TighteningEvaluationResult =
  | { readonly ok: true; readonly evaluation: TighteningEvaluation }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** Non-negative safe integer check for pass counts. */
export const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && Number.isSafeInteger(value) && value >= 0;

/** Finite non-negative score check (null represents an Unknown / unscored dimension). */
const isValidScoreOrNull = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);

/** Converts a finite non-negative JS number's shortest decimal string into an exact BigInt rational so exact decimal
 * boundaries such as 0.72 >= 0.9 * 0.8 do not suffer IEEE-754 multiplication drift. */
function decimalToRational(value: number): { readonly num: bigint; readonly den: bigint } {
  const text = value.toString().toLowerCase();
  const [mantissa = '0', expText] = text.split('e');
  const exp = expText === undefined ? 0 : Number.parseInt(expText, 10);
  const dot = mantissa.indexOf('.');
  const digits = dot === -1 ? mantissa : mantissa.slice(0, dot) + mantissa.slice(dot + 1);
  const fracDigits = dot === -1 ? 0 : mantissa.length - dot - 1;
  const shift = exp - fracDigits;
  const num = BigInt(digits);
  return shift >= 0 ? { num: num * (10n ** BigInt(shift)), den: 1n } : { num, den: 10n ** BigInt(-shift) };
}

/** Exact comparison of `mine >= (tolNum / tolDen) * theirs` for finite non-negative numbers. */
function meetsFloor(mine: number, theirs: number, stage: TighteningStage): boolean {
  if (stage.toleranceNumerator === stage.toleranceDenominator) return mine >= theirs;
  const left = decimalToRational(mine);
  const right = decimalToRational(theirs);
  return left.num * right.den * BigInt(stage.toleranceDenominator) >= BigInt(stage.toleranceNumerator) * right.num * left.den;
}

/** Resolves the frozen tightening stage from the count of completed full corpus passes before the pass being scored. */
export function stageForCompletedPasses(completedPasses: number): TighteningStage {
  if (!isNonNegativeInteger(completedPasses)) {
    throw new RangeError(`completedPasses must be a non-negative safe integer; received ${String(completedPasses)}`);
  }
  if (completedPasses < 2) return TIGHTENING_SCHEDULE[0]!;
  if (completedPasses < 4) return TIGHTENING_SCHEDULE[1]!;
  return TIGHTENING_SCHEDULE[2]!;
}

/** Resolves the frozen tightening stage from a BenchmarkRecord pass number (0 for pre-pass calibration, 1+ for corpus
 * passes). Calibration does not advance completedPasses (pass 0 maps to completedPasses 0; pass k >= 1 maps to k - 1). */
export function stageForPass(pass: number): TighteningStage {
  if (!isNonNegativeInteger(pass)) {
    throw new RangeError(`pass must be a non-negative safe integer; received ${String(pass)}`);
  }
  const completedPasses = pass === 0 ? 0 : pass - 1;
  return stageForCompletedPasses(completedPasses);
}

/** Validates an untrusted input object for the tightening schedule evaluator; empty when valid. */
export function tighteningInputRefusals(value: unknown): string[] {
  if (!isRecord(value)) return ['$: input must be a JSON object'];
  const refusals: string[] = [];
  if (!isNonNegativeInteger(value['completedPasses'])) {
    refusals.push('$.completedPasses: must be a non-negative safe integer');
  }
  for (const arm of ['polaris', 'baseline'] as const) {
    const scores = value[arm];
    if (!isRecord(scores)) {
      refusals.push(`$.${arm}: must be an object with comprehension and depth (number or null)`);
      continue;
    }
    for (const dimension of TIGHTENING_DIMENSIONS) {
      if (!Object.prototype.hasOwnProperty.call(scores, dimension) || !isValidScoreOrNull(scores[dimension])) {
        refusals.push(`$.${arm}.${dimension}: must be a finite non-negative number or null`);
      }
    }
  }
  return refusals;
}

function evaluateDimension(
  dimension: TighteningDimension,
  mine: number | null,
  theirs: number | null,
  stage: TighteningStage,
): TighteningTerm {
  if (mine === null || theirs === null) {
    return {
      outcome: 'unknown',
      why: `${dimension} score is Unknown (polaris ${mine ?? 'Unknown'}, baseline ${theirs ?? 'Unknown'})`,
    };
  }
  const detail = `${dimension} ${mine.toFixed(3)} against ${theirs.toFixed(3)}, stage ${stage.id} (factor ${stage.toleranceFactor})`;
  return meetsFloor(mine, theirs, stage)
    ? { outcome: 'pass', why: detail }
    : { outcome: 'loss', why: detail };
}

/** Applies the frozen R18 tightening schedule to comprehension and depth scores. Fail-closed on malformed inputs;
 * Unknown dimensions stay unknown (yielding unresolved unless another dimension is lost). */
export function evaluateTighteningSchedule(value: unknown): TighteningEvaluationResult {
  const refusals = tighteningInputRefusals(value);
  if (refusals.length > 0) return { ok: false, refusals };
  const input = value as TighteningEvaluationInput;
  const stage = stageForCompletedPasses(input.completedPasses);

  const terms: Record<TighteningDimension, TighteningTerm> = {
    comprehension: evaluateDimension('comprehension', input.polaris.comprehension, input.baseline.comprehension, stage),
    depth: evaluateDimension('depth', input.polaris.depth, input.baseline.depth, stage),
  };

  const strictlyBetterOn = TIGHTENING_DIMENSIONS.filter((dimension) => {
    const mine = input.polaris[dimension];
    const theirs = input.baseline[dimension];
    return mine !== null && theirs !== null && mine > theirs;
  });

  if (stage.requireStrictlyBetterOnAtLeastOne && terms.comprehension.outcome === 'pass' && terms.depth.outcome === 'pass') {
    if (strictlyBetterOn.length === 0) {
      const suffix = '; after four completed passes Polaris must be strictly better on comprehension or depth, and is on neither';
      terms.comprehension = { outcome: 'loss', why: `${terms.comprehension.why}${suffix}` };
      terms.depth = { outcome: 'loss', why: `${terms.depth.why}${suffix}` };
    }
  }

  const lost = TIGHTENING_DIMENSIONS.filter((dimension) => terms[dimension].outcome === 'loss');
  const open = TIGHTENING_DIMENSIONS.filter((dimension) => terms[dimension].outcome === 'unknown');
  const outcome: TighteningVerdictOutcome = lost.length > 0 ? 'loss' : open.length > 0 ? 'unresolved' : 'pass';

  return {
    ok: true,
    evaluation: {
      format: TIGHTENING_SCHEDULE_FORMAT,
      completedPasses: input.completedPasses,
      stage,
      outcome,
      lost,
      open,
      terms,
      strictlyBetterOn,
    },
  };
}
