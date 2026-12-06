import * as fs from 'node:fs';
import * as path from 'node:path';
import type { LocalPage, LocalPageGroup, LocalPageItem } from '@syzygy/polaris-generation-core/live';
import { decodeUtf8, isRecord } from '@syzygy/support';
import { DIMENSIONS, type Dimension, type Opponent, type TermOutcome } from './benchmark-win-rule.js';
import type { BenchmarkVerdictV4 } from './benchmark-win-rule-v4.js';
import {
  MODEL_GRADED_MEASURES,
  PANEL_CALIBRATION_AGREEMENT_BOUND,
  PANEL_CALIBRATION_MIN_SAMPLE,
  applyCalibrationToVerdict,
  parsePanelCalibrationSummary,
  type CalibrationStratumSummary,
  type ModelGradedMeasure,
  type PanelCalibrationSummary,
} from './benchmark-panel-calibration.js';
import { readBoundedFile } from './check-record-read.js';
import { readRunRecord } from './run-record.js';
import { RUN_ID, RUN_LAYOUT } from './state-directory.js';
import { RUN_TREE_BOUNDS, isMissingEntry, readBoundedText, readCause } from './run-tree-read.js';

/** Stored benchmark scorecard and run-over-run comparison per mechanism version for `review.html`
 * (REQ-polaris-generation-034 version 2.106, syzygy-5dhm.85, pursuit 2026-11-21b R1 slice 5).
 *
 * Every stored benchmark value is read via atomic no-follow bounded regular-file reads and strict
 * UTF-8 decoding, validated against closed key sets, and labelled Inferred. Free-text fields
 * (`mechanismVersion`, `protocolVersion`) pass secret screening fail-closed before rendering (SEC-5).
 * Absent, unreadable, or malformed records, missing metrics, and absent compatible earlier runs
 * render explicitly as Unknown, never zero (VIS-2). Stored run directories remain strictly read-only,
 * and `run-*.agents/` directories are never opened. */

export const BENCHMARK_SCORECARD_RECORD_FORMAT = 'polaris-benchmark-scorecard-record/1';
export const NO_EARLIER_BENCHMARK_SCORECARD = 'no earlier run of this repository in the state root holds a readable benchmark scorecard record with matching opponent and protocol digest';
export const STATE_ROOT_UNLISTABLE = 'the state root could not be listed';
export const WITHHELD_SCORECARD_TEXT = '[withheld: a secret detector matches this text]';

export type BenchmarkVerdictOutcome = 'win' | 'loss' | 'unresolved';

export interface BenchmarkScorecardMetrics {
  readonly comprehensionShare: number | null;
  readonly depthShare: number | null;
  readonly tasksShare: number | null;
  readonly claimErrorRate: number | null;
  readonly polarisTokens: number | null;
  readonly opponentTokens: number | null;
}

export interface BenchmarkScorecardRecord {
  readonly format: typeof BENCHMARK_SCORECARD_RECORD_FORMAT;
  readonly mechanismVersion: string;
  readonly recordedAt: string;
  readonly protocolVersion: string;
  readonly protocolSha256: string;
  readonly opponent: Opponent;
  readonly verdict: BenchmarkVerdictOutcome;
  readonly dimensions: Readonly<Record<Dimension, TermOutcome>>;
  readonly metrics: BenchmarkScorecardMetrics;
  /** Optional pooled human-panel calibration summary (REQ-polaris-generation-034 version 2.107, R21 S2). */
  readonly panelCalibration?: PanelCalibrationSummary;
}

export type ParseBenchmarkScorecardResult =
  | { readonly ok: true; readonly record: BenchmarkScorecardRecord }
  | { readonly ok: false; readonly why: string };

export interface Transition<T> {
  readonly before: T;
  readonly after: T;
  readonly changed: boolean;
}

export interface BenchmarkScorecardMetricsDelta {
  readonly comprehensionShare: number | null;
  readonly depthShare: number | null;
  readonly tasksShare: number | null;
  readonly claimErrorRate: number | null;
  readonly polarisTokens: number | null;
  readonly opponentTokens: number | null;
}

export interface BenchmarkScorecardDelta {
  /** Whether both records share the same opponent arm and frozen protocol digest.
   * When false, numeric metric deltas are all null (Unknown) rather than cross-arm/cross-protocol subtractions. */
  readonly compatible: boolean;
  readonly mechanismVersion: Transition<string>;
  readonly opponent: Transition<Opponent>;
  readonly protocolSha256: Transition<string>;
  readonly verdict: Transition<BenchmarkVerdictOutcome>;
  readonly dimensions: Readonly<Record<Dimension, Transition<TermOutcome>>>;
  readonly metrics: BenchmarkScorecardMetricsDelta;
}

export type BenchmarkScorecardComparison =
  | {
      readonly state: 'compared';
      readonly against: {
        readonly runId: string;
        readonly mechanismVersion: string;
        readonly recordedAt: string;
      };
      readonly before: BenchmarkScorecardRecord;
      readonly delta: BenchmarkScorecardDelta;
      readonly unreadableRuns: number;
      readonly unreadableBenchmarkRecords: number;
    }
  | {
      readonly state: 'unknown';
      readonly why: string;
      readonly unreadableRuns: number;
      readonly unreadableBenchmarkRecords: number;
    };

export type BenchmarkScorecardReport =
  | { readonly state: 'absent' }
  | { readonly state: 'unreadable'; readonly why: string }
  | {
      readonly state: 'present';
      readonly record: BenchmarkScorecardRecord;
      readonly comparison: BenchmarkScorecardComparison;
    };

const OPPONENTS: readonly Opponent[] = ['equal-reach', 'full-reach', 'budget-matched'];
const VERDICTS: readonly BenchmarkVerdictOutcome[] = ['win', 'loss', 'unresolved'];
const TERM_OUTCOMES: readonly TermOutcome[] = ['pass', 'loss', 'unresolved', 'unknown'];
const RECORDED_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const SHA256_HEX = /^[0-9a-f]{64}$/u;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/u;

const RECORD_KEYS: ReadonlySet<string> = new Set([
  'format',
  'mechanismVersion',
  'recordedAt',
  'protocolVersion',
  'protocolSha256',
  'opponent',
  'verdict',
  'dimensions',
  'metrics',
]);
const OPTIONAL_RECORD_KEYS: ReadonlySet<string> = new Set([
  'panelCalibration',
]);
const DIMENSION_KEYS: ReadonlySet<string> = new Set<string>(DIMENSIONS);
const METRIC_KEYS: ReadonlySet<string> = new Set([
  'comprehensionShare',
  'depthShare',
  'tasksShare',
  'claimErrorRate',
  'polarisTokens',
  'opponentTokens',
]);

const DIMENSION_LABELS: Readonly<Record<Dimension, string>> = {
  truth: 'Truth',
  'answer-economy': 'Answer economy',
  comprehension: 'Comprehension',
  depth: 'Depth',
  cost: 'Cost',
};

const MEASURE_LABELS: Readonly<Record<ModelGradedMeasure, string>> = {
  comprehension: 'Comprehension',
  depth: 'Depth',
  tasks: 'Tasks',
  truth: 'Truth',
};

const isPlainObject = (value: unknown): value is Readonly<Record<string, unknown>> => {
  if (!isRecord(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** Verify that `obj` has every required key in `expected` and no key outside `expected` (and `optional`).
 * Never echoes unexpected key names in error messages so untrusted key text cannot leak. */
function exactKeysError(
  obj: Readonly<Record<string, unknown>>,
  expected: ReadonlySet<string>,
  label: string,
  optional?: ReadonlySet<string>,
): string | null {
  const keys = Object.keys(obj);
  for (const key of keys) {
    if (!expected.has(key) && !(optional?.has(key) ?? false)) return `${label} contains unexpected key(s)`;
  }
  for (const key of expected) {
    if (!Object.hasOwn(obj, key)) return `${label} is missing required key ${key}`;
  }
  return null;
}

const isNonEmptyCleanString = (value: unknown, maxLen: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen && !CONTROL_CHARS.test(value);

const isValidTimestamp = (value: unknown): value is string => {
  if (typeof value !== 'string' || !RECORDED_AT.test(value)) return false;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString() === value;
};

const normalizeZero = (value: number): number => (value === 0 ? 0 : value);
const normalizeZeroOrNull = (value: number | null): number | null => (value === null ? null : normalizeZero(value));

const isUnitShareOrNull = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1);

const isNonNegativeIntOrNull = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Strictly validate one stored benchmark scorecard record against closed key sets.
 * Fails closed on any missing, extra, non-plain, non-finite, out-of-range, or malformed field,
 * and normalizes `-0` metric values to `0`. */
export function parseBenchmarkScorecardRecord(value: unknown): ParseBenchmarkScorecardResult {
  if (!isPlainObject(value)) return { ok: false, why: 'record is not a plain JSON object' };
  const topKeyErr = exactKeysError(value, RECORD_KEYS, 'record', OPTIONAL_RECORD_KEYS);
  if (topKeyErr !== null) return { ok: false, why: topKeyErr };
  if (value['format'] !== BENCHMARK_SCORECARD_RECORD_FORMAT) {
    return { ok: false, why: `format must be ${BENCHMARK_SCORECARD_RECORD_FORMAT}` };
  }
  if (!isNonEmptyCleanString(value['mechanismVersion'], 256)) {
    return { ok: false, why: 'mechanismVersion must be a non-empty string without control characters' };
  }
  if (!isValidTimestamp(value['recordedAt'])) {
    return { ok: false, why: 'recordedAt must be a valid UTC ISO-8601 timestamp (YYYY-MM-DDTHH:MM:SS.sssZ)' };
  }
  if (!isNonEmptyCleanString(value['protocolVersion'], 128)) {
    return { ok: false, why: 'protocolVersion must be a non-empty string without control characters' };
  }
  if (typeof value['protocolSha256'] !== 'string' || !SHA256_HEX.test(value['protocolSha256'])) {
    return { ok: false, why: 'protocolSha256 must be a 64-character lowercase hex digest' };
  }
  if (typeof value['opponent'] !== 'string' || !(OPPONENTS as readonly string[]).includes(value['opponent'])) {
    return { ok: false, why: 'opponent must be equal-reach, full-reach, or budget-matched' };
  }
  if (typeof value['verdict'] !== 'string' || !(VERDICTS as readonly string[]).includes(value['verdict'])) {
    return { ok: false, why: 'verdict must be win, loss, or unresolved' };
  }
  const dimsRaw = value['dimensions'];
  if (!isPlainObject(dimsRaw)) return { ok: false, why: 'dimensions must be a plain object' };
  const dimKeyErr = exactKeysError(dimsRaw, DIMENSION_KEYS, 'dimensions');
  if (dimKeyErr !== null) return { ok: false, why: dimKeyErr };
  const dimensions = {} as Record<Dimension, TermOutcome>;
  for (const dim of DIMENSIONS) {
    const outcome = dimsRaw[dim];
    if (typeof outcome !== 'string' || !(TERM_OUTCOMES as readonly string[]).includes(outcome)) {
      return { ok: false, why: `dimensions.${dim} must be pass, loss, unresolved, or unknown` };
    }
    dimensions[dim] = outcome as TermOutcome;
  }
  const metricsRaw = value['metrics'];
  if (!isPlainObject(metricsRaw)) return { ok: false, why: 'metrics must be a plain object' };
  const metricKeyErr = exactKeysError(metricsRaw, METRIC_KEYS, 'metrics');
  if (metricKeyErr !== null) return { ok: false, why: metricKeyErr };
  for (const key of ['comprehensionShare', 'depthShare', 'tasksShare', 'claimErrorRate'] as const) {
    if (!isUnitShareOrNull(metricsRaw[key])) {
      return { ok: false, why: `metrics.${key} must be a finite number in [0, 1] or null` };
    }
  }
  for (const key of ['polarisTokens', 'opponentTokens'] as const) {
    if (!isNonNegativeIntOrNull(metricsRaw[key])) {
      return { ok: false, why: `metrics.${key} must be a non-negative integer or null` };
    }
  }
  let panelCalibration: PanelCalibrationSummary | undefined;
  if (Object.hasOwn(value, 'panelCalibration')) {
    const parsedCal = parsePanelCalibrationSummary(value['panelCalibration']);
    if (!parsedCal.ok) return { ok: false, why: parsedCal.why };
    panelCalibration = parsedCal.summary;
  }
  return {
    ok: true,
    record: {
      format: BENCHMARK_SCORECARD_RECORD_FORMAT,
      mechanismVersion: value['mechanismVersion'],
      recordedAt: value['recordedAt'],
      protocolVersion: value['protocolVersion'],
      protocolSha256: value['protocolSha256'],
      opponent: value['opponent'] as Opponent,
      verdict: value['verdict'] as BenchmarkVerdictOutcome,
      dimensions,
      metrics: {
        comprehensionShare: normalizeZeroOrNull(metricsRaw['comprehensionShare'] as number | null),
        depthShare: normalizeZeroOrNull(metricsRaw['depthShare'] as number | null),
        tasksShare: normalizeZeroOrNull(metricsRaw['tasksShare'] as number | null),
        claimErrorRate: normalizeZeroOrNull(metricsRaw['claimErrorRate'] as number | null),
        polarisTokens: normalizeZeroOrNull(metricsRaw['polarisTokens'] as number | null),
        opponentTokens: normalizeZeroOrNull(metricsRaw['opponentTokens'] as number | null),
      },
      ...(panelCalibration === undefined ? {} : { panelCalibration }),
    },
  };
}

/** Build a stored scorecard record from a scored version-4 benchmark verdict and run metadata. Pure.
 * Always applies the fail-closed win-rule calibration gate (`applyCalibrationToVerdict`, treating an
 * omitted `panelCalibration` as `null` / calibrating) so an uncalibrated or calibrating measure can
 * never produce a `'win'` verdict. */
export function scorecardRecordFromVerdictV4(
  verdict: BenchmarkVerdictV4,
  meta: {
    readonly mechanismVersion: string;
    readonly recordedAt: string;
    readonly protocolVersion?: string;
    readonly polarisTokens?: number | null;
    readonly opponentTokens?: number | null;
    readonly panelCalibration?: PanelCalibrationSummary;
  },
): BenchmarkScorecardRecord {
  const dimensions = {} as Record<Dimension, TermOutcome>;
  for (const dim of DIMENSIONS) dimensions[dim] = verdict.terms[dim].outcome;
  const effectiveVerdict = applyCalibrationToVerdict(verdict.verdict, meta.panelCalibration ?? null).effectiveVerdict;
  return {
    format: BENCHMARK_SCORECARD_RECORD_FORMAT,
    mechanismVersion: meta.mechanismVersion,
    recordedAt: meta.recordedAt,
    protocolVersion: meta.protocolVersion ?? 'polaris-benchmark-protocol/4',
    protocolSha256: verdict.protocolSha256,
    opponent: verdict.opponent,
    verdict: effectiveVerdict,
    dimensions,
    metrics: {
      comprehensionShare: normalizeZeroOrNull(verdict.reported.artifactAlone.polaris.comprehension),
      depthShare: normalizeZeroOrNull(verdict.reported.artifactAlone.polaris.depth),
      tasksShare: normalizeZeroOrNull(verdict.reported.artifactAlone.polaris.tasks),
      claimErrorRate: normalizeZeroOrNull(verdict.reported.claimErrorRate.polaris),
      polarisTokens: normalizeZeroOrNull(meta.polarisTokens ?? null),
      opponentTokens: normalizeZeroOrNull(meta.opponentTokens ?? null),
    },
    ...(meta.panelCalibration === undefined ? {} : { panelCalibration: meta.panelCalibration }),
  };
}

/** Round a finite rate or delta to 4 decimal places, normalizing `-0` to `0`. */
export function round4(n: number): number {
  const r = Math.round(n * 10_000) / 10_000;
  return r === 0 ? 0 : r;
}

const rateDelta = (before: number | null, after: number | null): number | null =>
  before === null || after === null ? null : round4(after - before);
const intDelta = (before: number | null, after: number | null): number | null => {
  if (before === null || after === null) return null;
  const diff = after - before;
  return diff === 0 ? 0 : diff;
};
const transition = <T>(before: T, after: T): Transition<T> => ({ before, after, changed: before !== after });

/** Pure run-over-run comparison of two validated benchmark scorecard records.
 * Applies the fail-closed win-rule calibration gate to both `before` and `after` verdicts so
 * an uncalibrated or calibrating tentative `'win'` is compared as `'unresolved'`.
 * Guards against incompatible `opponent` arms or `protocolSha256` digests: when either differs,
 * `compatible` is `false` and all numeric metric deltas are `null` (Unknown). */
export function compareBenchmarkScorecards(
  before: BenchmarkScorecardRecord,
  after: BenchmarkScorecardRecord,
): BenchmarkScorecardDelta {
  const compatible = before.opponent === after.opponent && before.protocolSha256 === after.protocolSha256;
  const dimensions = {} as Record<Dimension, Transition<TermOutcome>>;
  for (const dim of DIMENSIONS) {
    dimensions[dim] = transition(before.dimensions[dim], after.dimensions[dim]);
  }
  const beforeVerdict = applyCalibrationToVerdict(before.verdict, before.panelCalibration ?? null).effectiveVerdict;
  const afterVerdict = applyCalibrationToVerdict(after.verdict, after.panelCalibration ?? null).effectiveVerdict;
  return {
    compatible,
    mechanismVersion: transition(before.mechanismVersion, after.mechanismVersion),
    opponent: transition(before.opponent, after.opponent),
    protocolSha256: transition(before.protocolSha256, after.protocolSha256),
    verdict: transition(beforeVerdict, afterVerdict),
    dimensions,
    metrics: compatible
      ? {
          comprehensionShare: rateDelta(before.metrics.comprehensionShare, after.metrics.comprehensionShare),
          depthShare: rateDelta(before.metrics.depthShare, after.metrics.depthShare),
          tasksShare: rateDelta(before.metrics.tasksShare, after.metrics.tasksShare),
          claimErrorRate: rateDelta(before.metrics.claimErrorRate, after.metrics.claimErrorRate),
          polarisTokens: intDelta(before.metrics.polarisTokens, after.metrics.polarisTokens),
          opponentTokens: intDelta(before.metrics.opponentTokens, after.metrics.opponentTokens),
        }
      : {
          comprehensionShare: null,
          depthShare: null,
          tasksShare: null,
          claimErrorRate: null,
          polarisTokens: null,
          opponentTokens: null,
        },
  };
}

type ReadScorecardFileResult =
  | { readonly state: 'absent' }
  | { readonly state: 'unreadable'; readonly why: string }
  | { readonly state: 'valid'; readonly record: BenchmarkScorecardRecord };

function readScorecardFile(file: string): ReadScorecardFileResult {
  let bytes: Buffer;
  try {
    // Single atomic open with O_RDONLY | O_NONBLOCK | O_NOCTTY | O_NOFOLLOW, fstatSync regular-file check,
    // and bounded read (no pre-lstatSync TOCTOU window).
    bytes = readBoundedFile(file, RUN_TREE_BOUNDS.benchmarkScorecard, { followLink: false });
  } catch (cause) {
    if (isMissingEntry(file, cause)) return { state: 'absent' };
    return { state: 'unreadable', why: readCause(cause, RUN_TREE_BOUNDS.benchmarkScorecard) };
  }
  const raw = decodeUtf8(bytes);
  if (raw === undefined) {
    return { state: 'unreadable', why: 'invalid UTF-8' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { state: 'unreadable', why: 'invalid JSON' };
  }
  const validated = parseBenchmarkScorecardRecord(parsed);
  if (!validated.ok) return { state: 'unreadable', why: validated.why };
  return { state: 'valid', record: validated.record };
}

interface PreviousScorecardHit {
  readonly runId: string;
  readonly record: BenchmarkScorecardRecord;
}

/** Read this run's stored benchmark scorecard record and compare it run-over-run against the
 * latest compatible earlier run matching `(repositoryId, opponent, protocolSha256)` in the state
 * root. Never writes to any directory and never opens `run-*.agents/` directories. */
export function readRunBenchmarkScorecard(runDir: string, repositoryId: string): BenchmarkScorecardReport {
  const current = readScorecardFile(path.join(runDir, RUN_LAYOUT.benchmarkScorecard));
  if (current.state === 'absent') return { state: 'absent' };
  if (current.state === 'unreadable') return { state: 'unreadable', why: current.why };

  const root = path.dirname(runDir);
  const self = path.basename(runDir);
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return {
      state: 'present',
      record: current.record,
      comparison: { state: 'unknown', why: STATE_ROOT_UNLISTABLE, unreadableRuns: 0, unreadableBenchmarkRecords: 0 },
    };
  }

  let unreadableRuns = 0;
  let unreadableBenchmarkRecords = 0;
  let best: PreviousScorecardHit | undefined;

  for (const entry of entries) {
    // Only visit sibling run directories matching `run-<32 hex>`; never open `run-*.agents/`.
    if (!entry.isDirectory() || !RUN_ID.test(entry.name) || entry.name === self) continue;
    const siblingDir = path.join(root, entry.name);
    let stored;
    try {
      stored = readRunRecord(readBoundedText(path.join(siblingDir, RUN_LAYOUT.config), RUN_TREE_BOUNDS.runRecord));
    } catch {
      unreadableRuns += 1;
      continue;
    }
    if (!stored.ok) {
      unreadableRuns += 1;
      continue;
    }
    if (stored.record.subject.repository.repositoryId !== repositoryId) continue;

    const candidate = readScorecardFile(path.join(siblingDir, RUN_LAYOUT.benchmarkScorecard));
    if (candidate.state === 'absent') continue;
    if (candidate.state === 'unreadable') {
      unreadableBenchmarkRecords += 1;
      continue;
    }
    if (
      candidate.record.opponent !== current.record.opponent
      || candidate.record.protocolSha256 !== current.record.protocolSha256
    ) {
      continue;
    }
    if (!(candidate.record.recordedAt < current.record.recordedAt)) continue;
    if (
      best === undefined
      || candidate.record.recordedAt > best.record.recordedAt
      || (candidate.record.recordedAt === best.record.recordedAt && byCodeUnit(entry.name, best.runId) > 0)
    ) {
      best = { runId: entry.name, record: candidate.record };
    }
  }

  if (best === undefined) {
    return {
      state: 'present',
      record: current.record,
      comparison: {
        state: 'unknown',
        why: NO_EARLIER_BENCHMARK_SCORECARD,
        unreadableRuns,
        unreadableBenchmarkRecords,
      },
    };
  }

  return {
    state: 'present',
    record: current.record,
    comparison: {
      state: 'compared',
      against: {
        runId: best.runId,
        mechanismVersion: best.record.mechanismVersion,
        recordedAt: best.record.recordedAt,
      },
      before: best.record,
      delta: compareBenchmarkScorecards(best.record, current.record),
      unreadableRuns,
      unreadableBenchmarkRecords,
    },
  };
}

// --- Review page formatting (`review.html`) -------------------------------------------------------

const formatOutcome = (outcome: TermOutcome): string => (outcome === 'unknown' ? 'Unknown' : outcome);
const formatRate = (value: number | null): string => (value === null ? 'Unknown' : normalizeZero(value).toFixed(4));
const formatInt = (value: number | null): string => (value === null ? 'Unknown' : `${normalizeZero(value)}`);
const formatPanelMinutes = (value: number | null): string => (value === null ? 'Unknown' : `${normalizeZero(value)} min`);
const formatCalibrationStratum = (stratum: CalibrationStratumSummary): string =>
  stratum.status === 'calibrating'
    ? `${stratum.total}/${PANEL_CALIBRATION_MIN_SAMPLE} (calibrating; no agreement figure shown)`
    : `${stratum.agreed}/${stratum.total} (${formatRate(stratum.agreementRate)}, ${stratum.status})`;
const formatRateDelta = (value: number | null): string => {
  if (value === null) return 'Unknown';
  const normalized = normalizeZero(value);
  const fixed = normalized.toFixed(4);
  return normalized > 0 ? `+${fixed}` : fixed;
};
const formatIntDelta = (value: number | null): string => {
  if (value === null) return 'Unknown';
  const normalized = normalizeZero(value);
  return normalized > 0 ? `+${normalized}` : `${normalized}`;
};
const formatTransition = <T extends string>(t: Transition<T>, render: (v: T) => string = (v) => v): string =>
  t.changed ? `${render(t.before)} -> ${render(t.after)}` : `unchanged (${render(t.after)})`;

const failClosedSanitize = (sanitize: (value: string) => string): ((value: string) => string) => (value) => {
  try {
    return sanitize(value);
  } catch {
    return WITHHELD_SCORECARD_TEXT;
  }
};

/** Build the `review-benchmark-scorecard` group for `review.html` (REQ-polaris-generation-034 v2.106).
 * Free-text fields (`mechanismVersion`, `protocolVersion`, and the compared run's `mechanismVersion`)
 * pass through `sanitize` fail-closed (SEC-5). Every dynamic string is returned in
 * `LocalPageGroup`/`LocalPageItem` fields which the renderer HTML-escapes; no `<script>` is emitted. */
export function benchmarkScorecardGroup(
  report: BenchmarkScorecardReport,
  sanitize: (value: string) => string,
): LocalPageGroup {
  const clean = failClosedSanitize(sanitize);
  const heading = 'Benchmark scorecard';
  const note = 'Stored benchmark scorecard record for this run, keyed by mechanism version and compared run over run against the previous run of this repository. Every stored value is Inferred; absent or unreadable records and metrics are Unknown, never zero.';

  if (report.state === 'absent') {
    return {
      id: 'review-benchmark-scorecard',
      heading,
      note,
      columns: ['Item', 'Scorecard and run-over-run change'],
      empty: 'None.',
      items: [{
        id: 'review/benchmark-scorecard/status',
        marking: 'unknown',
        unknownReason: 'missing-evidence',
        title: 'Benchmark scorecard',
        text: 'No stored benchmark scorecard record exists for this run; scorecard and run-over-run change are Unknown.',
        details: [],
        sourceIds: [],
      }],
    };
  }

  if (report.state === 'unreadable') {
    return {
      id: 'review-benchmark-scorecard',
      heading,
      note,
      columns: ['Item', 'Scorecard and run-over-run change'],
      empty: 'None.',
      items: [{
        id: 'review/benchmark-scorecard/status',
        marking: 'unknown',
        unknownReason: 'missing-evidence',
        title: 'Benchmark scorecard',
        text: 'The stored benchmark scorecard record could not be read; scorecard and run-over-run change are Unknown.',
        details: [`Reason: ${report.why}`],
        sourceIds: [],
      }],
    };
  }

  const { record, comparison } = report;
  const currentMechanism = clean(record.mechanismVersion);
  const currentProtocol = clean(record.protocolVersion);
  const calibration = record.panelCalibration ?? null;
  const calibrationGate = applyCalibrationToVerdict(record.verdict, calibration);
  const panelMinutes = calibration === null ? null : calibration.totalPanelMinutes;
  const verdictLine = calibrationGate.demotedFromWin
    ? `${calibrationGate.effectiveVerdict} (tentative win blocked by panel calibration: ${calibrationGate.blockedByMeasures.join(', ')})`
    : calibrationGate.effectiveVerdict;
  const items: LocalPageItem[] = [];

  items.push({
    id: 'review/benchmark-scorecard/summary',
    marking: 'inferred',
    unknownReason: null,
    title: `Mechanism version ${currentMechanism}`,
    text: `Verdict: ${verdictLine} against ${record.opponent} (${currentProtocol}, recorded ${record.recordedAt}). `
      + `Comprehension ${formatRate(record.metrics.comprehensionShare)}; depth ${formatRate(record.metrics.depthShare)}; `
      + `tasks ${formatRate(record.metrics.tasksShare)}; claim error rate ${formatRate(record.metrics.claimErrorRate)}; `
      + `tokens polaris ${formatInt(record.metrics.polarisTokens)}, opponent ${formatInt(record.metrics.opponentTokens)}; `
      + `panel minutes ${formatPanelMinutes(panelMinutes)}.`,
    details: [
      `Mechanism version: ${currentMechanism}`,
      `Protocol: ${currentProtocol} (sha256 ${record.protocolSha256})`,
      `Opponent: ${record.opponent}`,
      `Verdict: ${verdictLine}`,
      `Panel calibration gate: ${calibrationGate.why}`,
      `Comprehension share: ${formatRate(record.metrics.comprehensionShare)}`,
      `Depth share: ${formatRate(record.metrics.depthShare)}`,
      `Tasks share: ${formatRate(record.metrics.tasksShare)}`,
      `Claim error rate: ${formatRate(record.metrics.claimErrorRate)}`,
      `Polaris tokens: ${formatInt(record.metrics.polarisTokens)}`,
      `Opponent tokens: ${formatInt(record.metrics.opponentTokens)}`,
      `Panel minutes: ${formatPanelMinutes(panelMinutes)}`,
    ],
    sourceIds: [],
  });

  if (comparison.state === 'compared') {
    const { delta, against, before } = comparison;
    const prevMechanism = clean(against.mechanismVersion);
    const mechTransition: Transition<string> = {
      before: prevMechanism,
      after: currentMechanism,
      changed: delta.mechanismVersion.changed,
    };
    const beforeEffectiveVerdict = applyCalibrationToVerdict(before.verdict, before.panelCalibration ?? null).effectiveVerdict;
    const verdictTransition = transition(beforeEffectiveVerdict, calibrationGate.effectiveVerdict);
    items.push({
      id: 'review/benchmark-scorecard/comparison',
      marking: delta.compatible ? 'inferred' : 'unknown',
      unknownReason: delta.compatible ? null : 'missing-evidence',
      title: 'Run-over-run comparison',
      text: `Compared with previous run ${against.runId} (mechanism version ${prevMechanism}, recorded ${against.recordedAt}). `
        + `Mechanism version: ${formatTransition(mechTransition)}; verdict: ${formatTransition(verdictTransition)}; `
        + `comprehension delta ${formatRateDelta(delta.metrics.comprehensionShare)}; depth delta ${formatRateDelta(delta.metrics.depthShare)}; `
        + `tasks delta ${formatRateDelta(delta.metrics.tasksShare)}; claim error rate delta ${formatRateDelta(delta.metrics.claimErrorRate)}.`,
      details: [
        `Mechanism version: ${formatTransition(mechTransition)}`,
        `Opponent: ${formatTransition(delta.opponent)}`,
        `Protocol digest: ${delta.protocolSha256.changed ? `${delta.protocolSha256.before} -> ${delta.protocolSha256.after}` : `unchanged (${delta.protocolSha256.after})`}`,
        `Verdict: ${formatTransition(verdictTransition)}`,
        `Comprehension share delta: ${formatRateDelta(delta.metrics.comprehensionShare)}`,
        `Depth share delta: ${formatRateDelta(delta.metrics.depthShare)}`,
        `Tasks share delta: ${formatRateDelta(delta.metrics.tasksShare)}`,
        `Claim error rate delta: ${formatRateDelta(delta.metrics.claimErrorRate)}`,
        `Polaris tokens delta: ${formatIntDelta(delta.metrics.polarisTokens)}`,
        `Opponent tokens delta: ${formatIntDelta(delta.metrics.opponentTokens)}`,
        ...(delta.compatible ? [] : ['Incompatible opponent or protocol digest: numeric deltas are Unknown.']),
        ...(comparison.unreadableRuns > 0 ? [`Unreadable runs skipped in state root: ${comparison.unreadableRuns}`] : []),
        ...(comparison.unreadableBenchmarkRecords > 0 ? [`Unreadable benchmark records skipped in state root: ${comparison.unreadableBenchmarkRecords}`] : []),
      ],
      sourceIds: [],
    });
  } else {
    items.push({
      id: 'review/benchmark-scorecard/comparison',
      marking: 'unknown',
      unknownReason: 'missing-evidence',
      title: 'Run-over-run comparison',
      text: `Change from the previous run is Unknown at this render: ${comparison.why}.`,
      details: [
        ...(comparison.unreadableRuns > 0 ? [`Unreadable runs skipped in state root: ${comparison.unreadableRuns}`] : []),
        ...(comparison.unreadableBenchmarkRecords > 0 ? [`Unreadable benchmark records skipped in state root: ${comparison.unreadableBenchmarkRecords}`] : []),
      ],
      sourceIds: [],
    });
  }

  for (const dim of DIMENSIONS) {
    const currentOutcome = record.dimensions[dim];
    const isUnknown = currentOutcome === 'unknown';
    const prevMechanism = comparison.state === 'compared' ? clean(comparison.against.mechanismVersion) : undefined;
    const diffText = comparison.state === 'compared'
      ? `Change from previous run: ${formatTransition(comparison.delta.dimensions[dim], formatOutcome)}.`
      : 'Previous run: unavailable (Unknown).';
    items.push({
      id: `review/benchmark-scorecard/dimension/${dim}`,
      marking: isUnknown ? 'unknown' : 'inferred',
      unknownReason: isUnknown ? 'missing-evidence' : null,
      title: DIMENSION_LABELS[dim],
      text: `Current: ${formatOutcome(currentOutcome)}. ${diffText}`,
      details: comparison.state === 'compared'
        ? [
            `Current (${currentMechanism}): ${formatOutcome(currentOutcome)}`,
            `Previous (${prevMechanism!}, ${comparison.against.runId}): ${formatOutcome(comparison.before.dimensions[dim])}`,
          ]
        : [
            `Current (${currentMechanism}): ${formatOutcome(currentOutcome)}`,
            'Previous run: unavailable (Unknown).',
          ],
      sourceIds: [],
    });
  }

  const boundLabel = `${PANEL_CALIBRATION_AGREEMENT_BOUND.numerator}/${PANEL_CALIBRATION_AGREEMENT_BOUND.denominator} (${formatRate(PANEL_CALIBRATION_AGREEMENT_BOUND.numerator / PANEL_CALIBRATION_AGREEMENT_BOUND.denominator)})`;
  const cleanPasses = calibration === null
    ? 'none'
    : calibration.passIds.length === 0
      ? 'none'
      : calibration.passIds.map((passId) => clean(passId)).join(', ');

  for (const measure of MODEL_GRADED_MEASURES) {
    const label = MEASURE_LABELS[measure];
    if (calibration === null) {
      items.push({
        id: `review/benchmark-scorecard/calibration/${measure}`,
        marking: 'unknown',
        unknownReason: 'missing-evidence',
        title: `${label} panel calibration`,
        text: `Status: calibrating (0/${PANEL_CALIBRATION_MIN_SAMPLE} pooled samples; no agreement figure shown until minimum sample of ${PANEL_CALIBRATION_MIN_SAMPLE} is reached). Cannot carry a win. Human answers: Observed; model answers: Inferred.`,
        details: [
          'Status: calibrating',
          `All samples: 0/${PANEL_CALIBRATION_MIN_SAMPLE} (calibrating; no agreement figure shown)`,
          `Without familiar samples: 0/${PANEL_CALIBRATION_MIN_SAMPLE} (calibrating; no agreement figure shown)`,
          `Fixed pre-sitting agreement bound: ${boundLabel}`,
          'Human answers epistemic label: Observed',
          'Model answers epistemic label: Inferred',
          'Win-rule gate: cannot carry a win while calibrating',
        ],
        sourceIds: [],
      });
      continue;
    }

    const entry = calibration.measures[measure];
    const allText = formatCalibrationStratum(entry.allSamples);
    const unfamiliarText = formatCalibrationStratum(entry.withoutFamiliar);
    const isCalibrating = entry.status === 'calibrating';
    const isUncalibrated = entry.status === 'uncalibrated';
    const text = isCalibrating
      ? `Status: calibrating (all samples ${allText}; without familiar ${unfamiliarText}). Cannot carry a win. Human answers: Observed; model answers: Inferred.`
      : isUncalibrated
        ? `Status: uncalibrated (below fixed bound ${boundLabel}; all samples ${allText}; without familiar ${unfamiliarText}). Cannot carry a win. Human answers: Observed; model answers: Inferred.`
        : `Status: calibrated (meets fixed bound ${boundLabel}; all samples ${allText}; without familiar ${unfamiliarText}). Human answers: Observed; model answers: Inferred.`;
    items.push({
      id: `review/benchmark-scorecard/calibration/${measure}`,
      marking: isCalibrating ? 'unknown' : 'inferred',
      unknownReason: isCalibrating ? 'missing-evidence' : null,
      title: `${label} panel calibration`,
      text,
      details: [
        `Status: ${entry.status}`,
        `All samples: ${allText}`,
        `Without familiar samples: ${unfamiliarText}`,
        `Fixed pre-sitting agreement bound: ${boundLabel}`,
        `Pooled sittings: ${calibration.sittingsCount} (familiar: ${calibration.familiarSittingsCount}, without familiar: ${calibration.withoutFamiliarSittingsCount})`,
        `Pooled passes: ${cleanPasses}`,
        `Human answers epistemic label: ${entry.humanEpistemicLabel}`,
        `Model answers epistemic label: ${entry.modelEpistemicLabel}`,
        entry.status === 'calibrated'
          ? 'Win-rule gate: calibrated (eligible to support a win)'
          : `Win-rule gate: cannot carry a win while ${entry.status}`,
      ],
      sourceIds: [],
    });
  }

  return {
    id: 'review-benchmark-scorecard',
    heading,
    note,
    columns: ['Item', 'Scorecard and run-over-run change'],
    empty: 'None.',
    items,
  };
}

/** Add the benchmark-scorecard group to `review.html`, immediately after `review-prose-measures`
 * and immediately before `review-design` (version 2.106). */
export function withBenchmarkScorecard(
  pages: readonly LocalPage[],
  report: BenchmarkScorecardReport,
  sanitize: (value: string) => string,
): readonly LocalPage[] {
  return pages.map((page) => (page.path !== 'review.html' ? page : {
    ...page,
    groups: page.groups.flatMap((group) => (group.id === 'review-design' ? [benchmarkScorecardGroup(report, sanitize), group] : [group])),
  }));
}
