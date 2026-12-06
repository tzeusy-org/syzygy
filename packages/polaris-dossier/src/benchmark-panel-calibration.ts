import { deepFreeze, isRecord } from '@syzygy/support';
import {
  PANEL_FAMILIARITY_LEVELS,
  PANEL_MAX_MINUTES,
  type PanelFamiliarity,
} from './benchmark-human-panel.js';

/** R21 S2 — Human-panel calibration agreement figures per model-graded measure,
 * familiarity stratification, fail-closed win-rule gate, and panel minutes cost accounting
 * (`syzygy-5dhm.102`, moving R21 `syzygy-5dhm.98`).
 *
 * Frozen by `docs/evidence/syzygy-5dhm-102/panel-calibration-freeze-v1.json` alongside
 * `docs/polaris-generation/BENCHMARK-PANEL-CALIBRATION-v1.md` before the first sitting.
 *
 * Pure module: performs no filesystem, network, or subprocess I/O. Every returned summary
 * and gate result is `deepFreeze`d. */

export const PANEL_CALIBRATION_FORMAT = 'polaris-benchmark-panel-calibration/1' as const;
export const PANEL_CALIBRATION_FREEZE_FORMAT = 'polaris-benchmark-panel-calibration-freeze/1' as const;

export const MODEL_GRADED_MEASURES = Object.freeze([
  'comprehension',
  'depth',
  'tasks',
  'truth',
] as const);
export type ModelGradedMeasure = (typeof MODEL_GRADED_MEASURES)[number];

export const CALIBRATION_STATUSES = Object.freeze([
  'calibrating',
  'uncalibrated',
  'calibrated',
] as const);
export type CalibrationStatus = (typeof CALIBRATION_STATUSES)[number];

/** Minimum pooled paired items per measure per stratum before any agreement figure is shown. */
export const PANEL_CALIBRATION_MIN_SAMPLE = 20 as const;

/** Fixed pre-sitting minimum agreement bound (exact rational 4/5 = 0.8000). */
export const PANEL_CALIBRATION_AGREEMENT_BOUND = Object.freeze({
  numerator: 4 as const,
  denominator: 5 as const,
});

export type BenchmarkVerdictChoice = 'win' | 'loss' | 'unresolved';

export interface MeasureAgreementTally {
  readonly agreed: number;
  readonly total: number;
}

export interface PanelSittingCalibrationInput {
  readonly sittingId: string;
  readonly passId: string;
  readonly repository: string;
  readonly familiarity: PanelFamiliarity;
  readonly panelMinutes: number;
  readonly humanEpistemicLabel: 'Observed';
  readonly modelEpistemicLabel: 'Inferred';
  readonly measures: Readonly<Record<ModelGradedMeasure, MeasureAgreementTally>>;
}

export interface CalibrationStratumSummary {
  readonly agreed: number;
  readonly total: number;
  readonly status: CalibrationStatus;
  /** Null while `status === 'calibrating'` (below minimum sample); rounded to 4 decimals otherwise. */
  readonly agreementRate: number | null;
}

export interface MeasureCalibrationSummary {
  readonly measure: ModelGradedMeasure;
  readonly status: CalibrationStatus;
  readonly allSamples: CalibrationStratumSummary;
  readonly withoutFamiliar: CalibrationStratumSummary;
  readonly humanEpistemicLabel: 'Observed';
  readonly modelEpistemicLabel: 'Inferred';
}

export interface PanelCalibrationSummary {
  readonly format: typeof PANEL_CALIBRATION_FORMAT;
  readonly minSample: typeof PANEL_CALIBRATION_MIN_SAMPLE;
  readonly agreementBound: {
    readonly numerator: typeof PANEL_CALIBRATION_AGREEMENT_BOUND.numerator;
    readonly denominator: typeof PANEL_CALIBRATION_AGREEMENT_BOUND.denominator;
  };
  readonly humanEpistemicLabel: 'Observed';
  readonly modelEpistemicLabel: 'Inferred';
  readonly sittingsCount: number;
  readonly familiarSittingsCount: number;
  readonly withoutFamiliarSittingsCount: number;
  readonly passIds: readonly string[];
  /** Sum of `panelMinutes` across all pooled sittings, or `null` when zero sittings are pooled (Unknown, never zero). */
  readonly totalPanelMinutes: number | null;
  readonly measures: Readonly<Record<ModelGradedMeasure, MeasureCalibrationSummary>>;
}

export interface CalibrationVerdictGateResult {
  readonly tentativeVerdict: BenchmarkVerdictChoice;
  readonly effectiveVerdict: BenchmarkVerdictChoice;
  readonly demotedFromWin: boolean;
  readonly calibrationGatePassed: boolean;
  readonly blockedByMeasures: readonly ModelGradedMeasure[];
  readonly why: string;
}

export type CalibrationEvaluationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly refusals: readonly string[] };

const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/u;

const SITTING_INPUT_KEYS: ReadonlySet<string> = new Set([
  'sittingId',
  'passId',
  'repository',
  'familiarity',
  'panelMinutes',
  'humanEpistemicLabel',
  'modelEpistemicLabel',
  'measures',
]);
const MEASURE_KEYS: ReadonlySet<string> = new Set<string>(MODEL_GRADED_MEASURES);
const TALLY_KEYS: ReadonlySet<string> = new Set(['agreed', 'total']);
const SUMMARY_KEYS: ReadonlySet<string> = new Set([
  'format',
  'minSample',
  'agreementBound',
  'humanEpistemicLabel',
  'modelEpistemicLabel',
  'sittingsCount',
  'familiarSittingsCount',
  'withoutFamiliarSittingsCount',
  'passIds',
  'totalPanelMinutes',
  'measures',
]);
const BOUND_KEYS: ReadonlySet<string> = new Set(['numerator', 'denominator']);
const MEASURE_SUMMARY_KEYS: ReadonlySet<string> = new Set([
  'measure',
  'status',
  'allSamples',
  'withoutFamiliar',
  'humanEpistemicLabel',
  'modelEpistemicLabel',
]);
const STRATUM_KEYS: ReadonlySet<string> = new Set([
  'agreed',
  'total',
  'status',
  'agreementRate',
]);

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const isPlainObject = (value: unknown): value is Readonly<Record<string, unknown>> => {
  if (!isRecord(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** Closed key-set check without echoing untrusted key names in error messages. */
function exactKeysError(
  obj: Readonly<Record<string, unknown>>,
  expected: ReadonlySet<string>,
  label: string,
): string | null {
  for (const key of Object.keys(obj)) {
    if (!expected.has(key)) return `${label} contains unexpected key(s)`;
  }
  for (const key of expected) {
    if (!Object.hasOwn(obj, key)) return `${label} is missing required key ${key}`;
  }
  return null;
}

const normalizeZero = (value: number): number => (value === 0 ? 0 : value);

const round4 = (value: number): number => {
  const rounded = Math.round(value * 10_000) / 10_000;
  return rounded === 0 ? 0 : rounded;
};

const round2 = (value: number): number => {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
};

const isNonNegativeSafeInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isFamiliarity = (value: unknown): value is PanelFamiliarity =>
  typeof value === 'string' && (PANEL_FAMILIARITY_LEVELS as readonly string[]).includes(value);

const isValidPanelMinutes = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= PANEL_MAX_MINUTES;

const isNonEmptyCleanString = (value: unknown, maxLen: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen && !CONTROL_CHARS.test(value);

/** Exact rational threshold test via BigInt cross-multiplication (zero IEEE-754 float drift):
 * returns true iff `total > 0`, `0 <= agreed <= total`, and `agreed * denominator >= numerator * total`. */
export function meetsAgreementBound(
  agreed: number,
  total: number,
  bound: { readonly numerator: number; readonly denominator: number } = PANEL_CALIBRATION_AGREEMENT_BOUND,
): boolean {
  if (
    !isNonNegativeSafeInt(agreed)
    || !isNonNegativeSafeInt(total)
    || !isNonNegativeSafeInt(bound.numerator)
    || !isNonNegativeSafeInt(bound.denominator)
    || total === 0
    || bound.denominator === 0
    || agreed > total
    || bound.numerator > bound.denominator
  ) {
    return false;
  }
  return BigInt(agreed) * BigInt(bound.denominator) >= BigInt(bound.numerator) * BigInt(total);
}

function evaluateStratum(agreed: number, total: number): CalibrationStratumSummary {
  const cleanAgreed = normalizeZero(agreed);
  const cleanTotal = normalizeZero(total);
  if (cleanTotal < PANEL_CALIBRATION_MIN_SAMPLE) {
    return {
      agreed: cleanAgreed,
      total: cleanTotal,
      status: 'calibrating',
      agreementRate: null,
    };
  }
  const calibrated = meetsAgreementBound(cleanAgreed, cleanTotal, PANEL_CALIBRATION_AGREEMENT_BOUND);
  return {
    agreed: cleanAgreed,
    total: cleanTotal,
    status: calibrated ? 'calibrated' : 'uncalibrated',
    agreementRate: round4(cleanAgreed / cleanTotal),
  };
}

function combineStrataStatus(
  allSamples: CalibrationStatus,
  withoutFamiliar: CalibrationStatus,
): CalibrationStatus {
  if (allSamples === 'uncalibrated' || withoutFamiliar === 'uncalibrated') return 'uncalibrated';
  if (allSamples === 'calibrating' || withoutFamiliar === 'calibrating') return 'calibrating';
  return 'calibrated';
}

/** Validate and pool human-panel calibration sittings across passes.
 * Computes exact all-samples and without-familiar agreement per model-graded measure,
 * enforces the fixed minimum sample and pre-sitting agreement bound via BigInt arithmetic,
 * and sums panel minutes for the scorecard cost line. */
export function evaluatePanelCalibration(
  sittings: unknown,
): CalibrationEvaluationResult<PanelCalibrationSummary> {
  if (!Array.isArray(sittings)) {
    return { ok: false, refusals: ['$: sittings must be an array'] };
  }

  const refusals: string[] = [];
  const seenSittingIds = new Set<string>();
  const passIdSet = new Set<string>();

  const allAgreed: Record<ModelGradedMeasure, number> = {
    comprehension: 0,
    depth: 0,
    tasks: 0,
    truth: 0,
  };
  const allTotal: Record<ModelGradedMeasure, number> = {
    comprehension: 0,
    depth: 0,
    tasks: 0,
    truth: 0,
  };
  const unfamiliarAgreed: Record<ModelGradedMeasure, number> = {
    comprehension: 0,
    depth: 0,
    tasks: 0,
    truth: 0,
  };
  const unfamiliarTotal: Record<ModelGradedMeasure, number> = {
    comprehension: 0,
    depth: 0,
    tasks: 0,
    truth: 0,
  };

  let familiarSittingsCount = 0;
  let withoutFamiliarSittingsCount = 0;
  let totalPanelMinutesRaw = 0;

  for (let idx = 0; idx < sittings.length; idx += 1) {
    const entry = sittings[idx];
    const at = `$[${idx}]`;
    if (!isPlainObject(entry)) {
      refusals.push(`${at}: sitting must be a plain JSON object`);
      continue;
    }
    const keyErr = exactKeysError(entry, SITTING_INPUT_KEYS, at);
    if (keyErr !== null) {
      refusals.push(keyErr);
      continue;
    }

    const sittingId = entry['sittingId'];
    if (typeof sittingId !== 'string' || !SAFE_SEGMENT.test(sittingId)) {
      refusals.push(`${at}.sittingId: must be a safe non-empty identifier`);
    } else if (seenSittingIds.has(sittingId)) {
      refusals.push(`${at}.sittingId: duplicate sittingId "${sittingId}"`);
    } else {
      seenSittingIds.add(sittingId);
    }

    const passId = entry['passId'];
    if (typeof passId !== 'string' || !SAFE_SEGMENT.test(passId)) {
      refusals.push(`${at}.passId: must be a safe non-empty identifier`);
    } else {
      passIdSet.add(passId);
    }

    if (!isNonEmptyCleanString(entry['repository'], 256)) {
      refusals.push(`${at}.repository: must be a non-empty clean string`);
    }

    const familiarity = entry['familiarity'];
    if (!isFamiliarity(familiarity)) {
      refusals.push(`${at}.familiarity: must be one of ${PANEL_FAMILIARITY_LEVELS.join(', ')}`);
    }

    const panelMinutes = entry['panelMinutes'];
    if (!isValidPanelMinutes(panelMinutes)) {
      refusals.push(`${at}.panelMinutes: must be a finite non-negative number <= ${PANEL_MAX_MINUTES}`);
    }

    if (entry['humanEpistemicLabel'] !== 'Observed') {
      refusals.push(`${at}.humanEpistemicLabel: human answers must be labelled Observed`);
    }
    if (entry['modelEpistemicLabel'] !== 'Inferred') {
      refusals.push(`${at}.modelEpistemicLabel: model answers must be labelled Inferred`);
    }

    const measuresRaw = entry['measures'];
    if (!isPlainObject(measuresRaw)) {
      refusals.push(`${at}.measures: must be a plain object keyed by ${MODEL_GRADED_MEASURES.join(', ')}`);
      continue;
    }
    const measureKeyErr = exactKeysError(measuresRaw, MEASURE_KEYS, `${at}.measures`);
    if (measureKeyErr !== null) {
      refusals.push(measureKeyErr);
      continue;
    }

    let entryMeasuresValid = true;
    const parsedTallies = {} as Record<ModelGradedMeasure, MeasureAgreementTally>;
    for (const measure of MODEL_GRADED_MEASURES) {
      const tally = measuresRaw[measure];
      const tallyAt = `${at}.measures.${measure}`;
      if (!isPlainObject(tally)) {
        refusals.push(`${tallyAt}: must be a plain object with agreed and total`);
        entryMeasuresValid = false;
        continue;
      }
      const tallyKeyErr = exactKeysError(tally, TALLY_KEYS, tallyAt);
      if (tallyKeyErr !== null) {
        refusals.push(tallyKeyErr);
        entryMeasuresValid = false;
        continue;
      }
      const agreed = tally['agreed'];
      const total = tally['total'];
      if (!isNonNegativeSafeInt(agreed) || !isNonNegativeSafeInt(total) || agreed > total) {
        refusals.push(`${tallyAt}: agreed and total must be non-negative safe integers with agreed <= total`);
        entryMeasuresValid = false;
        continue;
      }
      parsedTallies[measure] = { agreed: normalizeZero(agreed), total: normalizeZero(total) };
    }

    if (!entryMeasuresValid || !isFamiliarity(familiarity) || !isValidPanelMinutes(panelMinutes)) {
      continue;
    }

    totalPanelMinutesRaw += normalizeZero(panelMinutes);
    if (!Number.isFinite(totalPanelMinutesRaw)) {
      refusals.push(`${at}.panelMinutes: pooled panelMinutes overflowed finite bounds`);
      continue;
    }

    const isFamiliar = familiarity === 'familiar';
    if (isFamiliar) {
      familiarSittingsCount += 1;
    } else {
      withoutFamiliarSittingsCount += 1;
    }

    for (const measure of MODEL_GRADED_MEASURES) {
      const { agreed, total } = parsedTallies[measure];
      const nextAllAgreed = allAgreed[measure] + agreed;
      const nextAllTotal = allTotal[measure] + total;
      if (!Number.isSafeInteger(nextAllAgreed) || !Number.isSafeInteger(nextAllTotal)) {
        refusals.push(`${at}.measures.${measure}: pooled counts exceed MAX_SAFE_INTEGER`);
        continue;
      }
      allAgreed[measure] = nextAllAgreed;
      allTotal[measure] = nextAllTotal;
      if (!isFamiliar) {
        unfamiliarAgreed[measure] += agreed;
        unfamiliarTotal[measure] += total;
      }
    }
  }

  if (refusals.length > 0) {
    return { ok: false, refusals: deepFreeze(refusals) };
  }

  const measures = {} as Record<ModelGradedMeasure, MeasureCalibrationSummary>;
  for (const measure of MODEL_GRADED_MEASURES) {
    const allSamples = evaluateStratum(allAgreed[measure], allTotal[measure]);
    const withoutFamiliar = evaluateStratum(unfamiliarAgreed[measure], unfamiliarTotal[measure]);
    measures[measure] = {
      measure,
      status: combineStrataStatus(allSamples.status, withoutFamiliar.status),
      allSamples,
      withoutFamiliar,
      humanEpistemicLabel: 'Observed',
      modelEpistemicLabel: 'Inferred',
    };
  }

  return {
    ok: true,
    value: deepFreeze({
      format: PANEL_CALIBRATION_FORMAT,
      minSample: PANEL_CALIBRATION_MIN_SAMPLE,
      agreementBound: {
        numerator: PANEL_CALIBRATION_AGREEMENT_BOUND.numerator,
        denominator: PANEL_CALIBRATION_AGREEMENT_BOUND.denominator,
      },
      humanEpistemicLabel: 'Observed',
      modelEpistemicLabel: 'Inferred',
      sittingsCount: sittings.length,
      familiarSittingsCount,
      withoutFamiliarSittingsCount,
      passIds: [...passIdSet].sort(byCodeUnit),
      totalPanelMinutes: sittings.length === 0 ? null : round2(totalPanelMinutesRaw),
      measures,
    }),
  };
}

/** Strictly validate a stored `PanelCalibrationSummary` against closed key sets and recompute
 * every stratum status, overall measure status, and agreement rate from its exact integer counts
 * so a forged or inconsistent stored calibration record fails closed. */
export function parsePanelCalibrationSummary(
  value: unknown,
): { readonly ok: true; readonly summary: PanelCalibrationSummary } | { readonly ok: false; readonly why: string } {
  if (!isPlainObject(value)) return { ok: false, why: 'panelCalibration must be a plain JSON object' };
  const topErr = exactKeysError(value, SUMMARY_KEYS, 'panelCalibration');
  if (topErr !== null) return { ok: false, why: topErr };

  if (value['format'] !== PANEL_CALIBRATION_FORMAT) {
    return { ok: false, why: `panelCalibration.format must be ${PANEL_CALIBRATION_FORMAT}` };
  }
  if (value['minSample'] !== PANEL_CALIBRATION_MIN_SAMPLE) {
    return { ok: false, why: `panelCalibration.minSample must be ${PANEL_CALIBRATION_MIN_SAMPLE}` };
  }
  const boundRaw = value['agreementBound'];
  if (!isPlainObject(boundRaw)) return { ok: false, why: 'panelCalibration.agreementBound must be a plain object' };
  const boundErr = exactKeysError(boundRaw, BOUND_KEYS, 'panelCalibration.agreementBound');
  if (boundErr !== null) return { ok: false, why: boundErr };
  if (
    boundRaw['numerator'] !== PANEL_CALIBRATION_AGREEMENT_BOUND.numerator
    || boundRaw['denominator'] !== PANEL_CALIBRATION_AGREEMENT_BOUND.denominator
  ) {
    return { ok: false, why: 'panelCalibration.agreementBound must match the fixed protocol bound 4/5' };
  }
  if (value['humanEpistemicLabel'] !== 'Observed') {
    return { ok: false, why: 'panelCalibration.humanEpistemicLabel must be Observed' };
  }
  if (value['modelEpistemicLabel'] !== 'Inferred') {
    return { ok: false, why: 'panelCalibration.modelEpistemicLabel must be Inferred' };
  }

  const sittingsCount = value['sittingsCount'];
  const familiarSittingsCount = value['familiarSittingsCount'];
  const withoutFamiliarSittingsCount = value['withoutFamiliarSittingsCount'];
  if (
    !isNonNegativeSafeInt(sittingsCount)
    || !isNonNegativeSafeInt(familiarSittingsCount)
    || !isNonNegativeSafeInt(withoutFamiliarSittingsCount)
    || familiarSittingsCount + withoutFamiliarSittingsCount !== sittingsCount
  ) {
    return { ok: false, why: 'panelCalibration sitting counts must be non-negative integers summing to sittingsCount' };
  }

  const passIdsRaw = value['passIds'];
  if (!Array.isArray(passIdsRaw)) return { ok: false, why: 'panelCalibration.passIds must be an array' };
  const seenPasses = new Set<string>();
  const passIds: string[] = [];
  for (const item of passIdsRaw) {
    if (typeof item !== 'string' || !SAFE_SEGMENT.test(item) || seenPasses.has(item)) {
      return { ok: false, why: 'panelCalibration.passIds must contain unique safe identifiers' };
    }
    seenPasses.add(item);
    passIds.push(item);
  }
  if (sittingsCount === 0 && passIds.length > 0) {
    return { ok: false, why: 'panelCalibration.passIds must be empty when sittingsCount is 0' };
  }
  if (sittingsCount > 0 && passIds.length === 0) {
    return { ok: false, why: 'panelCalibration.passIds must be non-empty when sittingsCount > 0' };
  }
  if (passIds.length > sittingsCount) {
    return { ok: false, why: 'panelCalibration.passIds cannot contain more passes than sittingsCount' };
  }

  const totalPanelMinutesRaw = value['totalPanelMinutes'];
  let totalPanelMinutes: number | null;
  if (sittingsCount === 0) {
    if (totalPanelMinutesRaw !== null) {
      return { ok: false, why: 'panelCalibration.totalPanelMinutes must be null when sittingsCount is 0' };
    }
    totalPanelMinutes = null;
  } else {
    const maxMinutes = sittingsCount * PANEL_MAX_MINUTES;
    if (
      typeof totalPanelMinutesRaw !== 'number'
      || !Number.isFinite(totalPanelMinutesRaw)
      || totalPanelMinutesRaw < 0
      || !Number.isFinite(maxMinutes)
      || totalPanelMinutesRaw > maxMinutes
    ) {
      return { ok: false, why: `panelCalibration.totalPanelMinutes must be a finite non-negative number <= ${PANEL_MAX_MINUTES} per sitting` };
    }
    const roundedMinutes = round2(normalizeZero(totalPanelMinutesRaw));
    if (!Number.isFinite(roundedMinutes) || roundedMinutes > maxMinutes) {
      return { ok: false, why: 'panelCalibration.totalPanelMinutes overflows finite bounds after rounding' };
    }
    totalPanelMinutes = roundedMinutes;
  }

  const measuresRaw = value['measures'];
  if (!isPlainObject(measuresRaw)) return { ok: false, why: 'panelCalibration.measures must be a plain object' };
  const mKeysErr = exactKeysError(measuresRaw, MEASURE_KEYS, 'panelCalibration.measures');
  if (mKeysErr !== null) return { ok: false, why: mKeysErr };

  const measures = {} as Record<ModelGradedMeasure, MeasureCalibrationSummary>;
  for (const measure of MODEL_GRADED_MEASURES) {
    const entry = measuresRaw[measure];
    const at = `panelCalibration.measures.${measure}`;
    if (!isPlainObject(entry)) return { ok: false, why: `${at} must be a plain object` };
    const entryErr = exactKeysError(entry, MEASURE_SUMMARY_KEYS, at);
    if (entryErr !== null) return { ok: false, why: entryErr };
    if (entry['measure'] !== measure) return { ok: false, why: `${at}.measure must equal ${measure}` };
    if (entry['humanEpistemicLabel'] !== 'Observed') return { ok: false, why: `${at}.humanEpistemicLabel must be Observed` };
    if (entry['modelEpistemicLabel'] !== 'Inferred') return { ok: false, why: `${at}.modelEpistemicLabel must be Inferred` };

    const parsedStrata: Partial<Record<'allSamples' | 'withoutFamiliar', CalibrationStratumSummary>> = {};
    for (const stratumKey of ['allSamples', 'withoutFamiliar'] as const) {
      const rawStratum = entry[stratumKey];
      const sAt = `${at}.${stratumKey}`;
      if (!isPlainObject(rawStratum)) return { ok: false, why: `${sAt} must be a plain object` };
      const sErr = exactKeysError(rawStratum, STRATUM_KEYS, sAt);
      if (sErr !== null) return { ok: false, why: sErr };
      const agreed = rawStratum['agreed'];
      const total = rawStratum['total'];
      if (!isNonNegativeSafeInt(agreed) || !isNonNegativeSafeInt(total) || agreed > total) {
        return { ok: false, why: `${sAt} counts must be non-negative safe integers with agreed <= total` };
      }
      const recomputed = evaluateStratum(agreed, total);
      if (rawStratum['status'] !== recomputed.status) {
        return { ok: false, why: `${sAt}.status does not match recomputed status ${recomputed.status}` };
      }
      const rawRate = rawStratum['agreementRate'];
      if (recomputed.agreementRate === null) {
        if (rawRate !== null) {
          return { ok: false, why: `${sAt}.agreementRate must be null while calibrating` };
        }
      } else if (typeof rawRate !== 'number' || !Number.isFinite(rawRate) || round4(normalizeZero(rawRate)) !== recomputed.agreementRate) {
        return { ok: false, why: `${sAt}.agreementRate does not match recomputed agreement rate` };
      }
      parsedStrata[stratumKey] = recomputed;
    }

    const allSamples = parsedStrata.allSamples!;
    const withoutFamiliar = parsedStrata.withoutFamiliar!;
    if (
      withoutFamiliar.total > allSamples.total
      || withoutFamiliar.agreed > allSamples.agreed
      || (allSamples.total - withoutFamiliar.total) < (allSamples.agreed - withoutFamiliar.agreed)
    ) {
      return { ok: false, why: `${at}: withoutFamiliar counts cannot exceed allSamples counts` };
    }
    if (sittingsCount === 0 && (allSamples.total !== 0 || withoutFamiliar.total !== 0)) {
      return { ok: false, why: `${at}: stratum counts must be 0 when sittingsCount is 0` };
    }
    if (withoutFamiliarSittingsCount === 0 && withoutFamiliar.total !== 0) {
      return { ok: false, why: `${at}: withoutFamiliar counts must be 0 when withoutFamiliarSittingsCount is 0` };
    }
    if (
      familiarSittingsCount === 0
      && (allSamples.total !== withoutFamiliar.total || allSamples.agreed !== withoutFamiliar.agreed)
    ) {
      return { ok: false, why: `${at}: allSamples must equal withoutFamiliar when familiarSittingsCount is 0` };
    }
    const recomputedStatus = combineStrataStatus(allSamples.status, withoutFamiliar.status);
    if (entry['status'] !== recomputedStatus) {
      return { ok: false, why: `${at}.status does not match recomputed status ${recomputedStatus}` };
    }

    measures[measure] = {
      measure,
      status: recomputedStatus,
      allSamples,
      withoutFamiliar,
      humanEpistemicLabel: 'Observed',
      modelEpistemicLabel: 'Inferred',
    };
  }

  return {
    ok: true,
    summary: deepFreeze({
      format: PANEL_CALIBRATION_FORMAT,
      minSample: PANEL_CALIBRATION_MIN_SAMPLE,
      agreementBound: {
        numerator: PANEL_CALIBRATION_AGREEMENT_BOUND.numerator,
        denominator: PANEL_CALIBRATION_AGREEMENT_BOUND.denominator,
      },
      humanEpistemicLabel: 'Observed',
      modelEpistemicLabel: 'Inferred',
      sittingsCount: normalizeZero(sittingsCount),
      familiarSittingsCount: normalizeZero(familiarSittingsCount),
      withoutFamiliarSittingsCount: normalizeZero(withoutFamiliarSittingsCount),
      passIds: [...passIds].sort(byCodeUnit),
      totalPanelMinutes,
      measures,
    }),
  };
}

/** Fail-closed win-rule calibration gate:
 * - A tentative `'loss'` stays `'loss'` (calibration never hides a loss).
 * - A tentative `'unresolved'` stays `'unresolved'`.
 * - A tentative `'win'` is admitted ONLY when a calibration summary is present and EVERY
 *   model-graded measure has overall status `'calibrated'`. Any `'calibrating'` or
 *   `'uncalibrated'` measure (or absent calibration) demotes a tentative `'win'` to `'unresolved'`. */
export function applyCalibrationToVerdict(
  tentativeVerdict: BenchmarkVerdictChoice,
  calibration: PanelCalibrationSummary | null,
): CalibrationVerdictGateResult {
  const blockedByMeasures: ModelGradedMeasure[] = calibration === null
    ? [...MODEL_GRADED_MEASURES]
    : MODEL_GRADED_MEASURES.filter((measure) => calibration.measures[measure].status !== 'calibrated');
  const calibrationGatePassed = calibration !== null && blockedByMeasures.length === 0;

  if (tentativeVerdict === 'loss') {
    return deepFreeze({
      tentativeVerdict,
      effectiveVerdict: 'loss',
      demotedFromWin: false,
      calibrationGatePassed,
      blockedByMeasures,
      why: 'benchmark loss stands regardless of panel calibration status',
    });
  }

  if (tentativeVerdict === 'unresolved') {
    return deepFreeze({
      tentativeVerdict,
      effectiveVerdict: 'unresolved',
      demotedFromWin: false,
      calibrationGatePassed,
      blockedByMeasures,
      why: calibrationGatePassed
        ? 'verdict remains unresolved; all model-graded measures are calibrated'
        : `verdict remains unresolved; panel calibration blocks a win (${blockedByMeasures.join(', ')})`,
    });
  }

  if (!calibrationGatePassed) {
    const detail = calibration === null
      ? 'no pooled human-panel calibration record is present; all model-graded measures are calibrating'
      : blockedByMeasures
          .map((m) => `${m} (${calibration.measures[m].status})`)
          .join(', ');
    return deepFreeze({
      tentativeVerdict,
      effectiveVerdict: 'unresolved',
      demotedFromWin: true,
      calibrationGatePassed: false,
      blockedByMeasures,
      why: `tentative win demoted to unresolved because model-graded measure(s) are not calibrated: ${detail}`,
    });
  }

  return deepFreeze({
    tentativeVerdict,
    effectiveVerdict: 'win',
    demotedFromWin: false,
    calibrationGatePassed: true,
    blockedByMeasures: [],
    why: 'all model-graded measures meet the fixed pre-sitting agreement bound with and without familiar samples',
  });
}
