import * as fs from 'node:fs';
import * as path from 'node:path';
import type { LocalPage, LocalPageGroup, LocalPageItem } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { DIMENSIONS, type Dimension, type Opponent, type TermOutcome } from './benchmark-win-rule.js';
import type { BenchmarkVerdictV4 } from './benchmark-win-rule-v4.js';
import { readRunRecord } from './run-record.js';
import { RUN_ID, RUN_LAYOUT } from './state-directory.js';
import { RUN_TREE_BOUNDS, isMissingEntry, readBoundedText, readCause } from './run-tree-read.js';

/** Stored benchmark scorecard and run-over-run comparison per mechanism version for `review.html`
 * (REQ-polaris-generation-034 version 2.106, syzygy-5dhm.85, pursuit 2026-11-21b R1 slice 5).
 *
 * Every stored benchmark value is read via bounded regular-file reads and labelled Inferred.
 * Absent, unreadable, or malformed records, missing metrics, and absent earlier runs render
 * explicitly as Unknown, never zero (VIS-2). Stored run directories remain strictly read-only,
 * and `run-*.agents/` directories are never opened. */

export const BENCHMARK_SCORECARD_RECORD_FORMAT = 'polaris-benchmark-scorecard-record/1';
export const NO_EARLIER_BENCHMARK_SCORECARD = 'no earlier run of this repository in the state root holds a readable benchmark scorecard record';
export const STATE_ROOT_UNLISTABLE = 'the state root could not be listed';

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
  readonly mechanismVersion: Transition<string>;
  readonly opponent: Transition<Opponent>;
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

const DIMENSION_LABELS: Readonly<Record<Dimension, string>> = {
  truth: 'Truth',
  'answer-economy': 'Answer economy',
  comprehension: 'Comprehension',
  depth: 'Depth',
  cost: 'Cost',
};

const isPlainObject = (value: unknown): value is Readonly<Record<string, unknown>> => {
  if (!isRecord(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const isNonEmptyCleanString = (value: unknown, maxLen: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen && !CONTROL_CHARS.test(value);

const isValidTimestamp = (value: unknown): value is string => {
  if (typeof value !== 'string' || !RECORDED_AT.test(value)) return false;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString() === value;
};

const isUnitShareOrNull = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1);

const isNonNegativeIntOrNull = (value: unknown): value is number | null =>
  value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Strictly validate one stored benchmark scorecard record. Fails closed on any missing,
 * non-plain, non-finite, out-of-range, or malformed field. */
export function parseBenchmarkScorecardRecord(value: unknown): ParseBenchmarkScorecardResult {
  if (!isPlainObject(value)) return { ok: false, why: 'record is not a plain JSON object' };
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
  for (const key of ['comprehensionShare', 'depthShare', 'tasksShare', 'claimErrorRate'] as const) {
    if (!Object.hasOwn(metricsRaw, key) || !isUnitShareOrNull(metricsRaw[key])) {
      return { ok: false, why: `metrics.${key} must be a finite number in [0, 1] or null` };
    }
  }
  for (const key of ['polarisTokens', 'opponentTokens'] as const) {
    if (!Object.hasOwn(metricsRaw, key) || !isNonNegativeIntOrNull(metricsRaw[key])) {
      return { ok: false, why: `metrics.${key} must be a non-negative integer or null` };
    }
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
        comprehensionShare: metricsRaw['comprehensionShare'] as number | null,
        depthShare: metricsRaw['depthShare'] as number | null,
        tasksShare: metricsRaw['tasksShare'] as number | null,
        claimErrorRate: metricsRaw['claimErrorRate'] as number | null,
        polarisTokens: metricsRaw['polarisTokens'] as number | null,
        opponentTokens: metricsRaw['opponentTokens'] as number | null,
      },
    },
  };
}

/** Build a stored scorecard record from a scored version-4 benchmark verdict and run metadata. Pure. */
export function scorecardRecordFromVerdictV4(
  verdict: BenchmarkVerdictV4,
  meta: {
    readonly mechanismVersion: string;
    readonly recordedAt: string;
    readonly protocolVersion?: string;
    readonly polarisTokens?: number | null;
    readonly opponentTokens?: number | null;
  },
): BenchmarkScorecardRecord {
  const dimensions = {} as Record<Dimension, TermOutcome>;
  for (const dim of DIMENSIONS) dimensions[dim] = verdict.terms[dim].outcome;
  return {
    format: BENCHMARK_SCORECARD_RECORD_FORMAT,
    mechanismVersion: meta.mechanismVersion,
    recordedAt: meta.recordedAt,
    protocolVersion: meta.protocolVersion ?? 'polaris-benchmark-protocol/4',
    protocolSha256: verdict.protocolSha256,
    opponent: verdict.opponent,
    verdict: verdict.verdict,
    dimensions,
    metrics: {
      comprehensionShare: verdict.reported.artifactAlone.polaris.comprehension,
      depthShare: verdict.reported.artifactAlone.polaris.depth,
      tasksShare: verdict.reported.artifactAlone.polaris.tasks,
      claimErrorRate: verdict.reported.claimErrorRate.polaris,
      polarisTokens: meta.polarisTokens ?? null,
      opponentTokens: meta.opponentTokens ?? null,
    },
  };
}

const round4 = (n: number): number => Math.round(n * 10_000) / 10_000;
const rateDelta = (before: number | null, after: number | null): number | null =>
  before === null || after === null ? null : round4(after - before);
const intDelta = (before: number | null, after: number | null): number | null =>
  before === null || after === null ? null : after - before;
const transition = <T>(before: T, after: T): Transition<T> => ({ before, after, changed: before !== after });

/** Pure run-over-run comparison of two validated benchmark scorecard records. */
export function compareBenchmarkScorecards(
  before: BenchmarkScorecardRecord,
  after: BenchmarkScorecardRecord,
): BenchmarkScorecardDelta {
  const dimensions = {} as Record<Dimension, Transition<TermOutcome>>;
  for (const dim of DIMENSIONS) {
    dimensions[dim] = transition(before.dimensions[dim], after.dimensions[dim]);
  }
  return {
    mechanismVersion: transition(before.mechanismVersion, after.mechanismVersion),
    opponent: transition(before.opponent, after.opponent),
    verdict: transition(before.verdict, after.verdict),
    dimensions,
    metrics: {
      comprehensionShare: rateDelta(before.metrics.comprehensionShare, after.metrics.comprehensionShare),
      depthShare: rateDelta(before.metrics.depthShare, after.metrics.depthShare),
      tasksShare: rateDelta(before.metrics.tasksShare, after.metrics.tasksShare),
      claimErrorRate: rateDelta(before.metrics.claimErrorRate, after.metrics.claimErrorRate),
      polarisTokens: intDelta(before.metrics.polarisTokens, after.metrics.polarisTokens),
      opponentTokens: intDelta(before.metrics.opponentTokens, after.metrics.opponentTokens),
    },
  };
}

type ReadScorecardFileResult =
  | { readonly state: 'absent' }
  | { readonly state: 'unreadable'; readonly why: string }
  | { readonly state: 'valid'; readonly record: BenchmarkScorecardRecord };

function readScorecardFile(file: string): ReadScorecardFileResult {
  let stats: fs.Stats;
  try {
    stats = fs.lstatSync(file);
  } catch (cause) {
    if (isMissingEntry(file, cause)) return { state: 'absent' };
    return { state: 'unreadable', why: readCause(cause, RUN_TREE_BOUNDS.benchmarkScorecard) };
  }
  if (stats.isSymbolicLink() || !stats.isFile()) {
    return { state: 'unreadable', why: 'not a regular file' };
  }
  let raw: string;
  try {
    raw = readBoundedText(file, RUN_TREE_BOUNDS.benchmarkScorecard);
  } catch (cause) {
    if (isMissingEntry(file, cause)) return { state: 'absent' };
    return { state: 'unreadable', why: readCause(cause, RUN_TREE_BOUNDS.benchmarkScorecard) };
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
 * latest earlier run of the same repository in the state root. Never writes to any directory
 * and never opens `run-*.agents/` directories. */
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
const formatRate = (value: number | null): string => (value === null ? 'Unknown' : value.toFixed(4));
const formatInt = (value: number | null): string => (value === null ? 'Unknown' : `${value}`);
const formatRateDelta = (value: number | null): string => {
  if (value === null) return 'Unknown';
  const fixed = value.toFixed(4);
  return value > 0 ? `+${fixed}` : fixed;
};
const formatIntDelta = (value: number | null): string => {
  if (value === null) return 'Unknown';
  return value > 0 ? `+${value}` : `${value}`;
};
const formatTransition = <T extends string>(t: Transition<T>, render: (v: T) => string = (v) => v): string =>
  t.changed ? `${render(t.before)} -> ${render(t.after)}` : `unchanged (${render(t.after)})`;

/** Build the `review-benchmark-scorecard` group for `review.html` (REQ-polaris-generation-034 v2.106).
 * Every dynamic string is returned in `LocalPageGroup`/`LocalPageItem` fields which the renderer
 * HTML-escapes; no `<script>` is emitted. */
export function benchmarkScorecardGroup(report: BenchmarkScorecardReport): LocalPageGroup {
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
  const items: LocalPageItem[] = [];

  items.push({
    id: 'review/benchmark-scorecard/summary',
    marking: 'inferred',
    unknownReason: null,
    title: `Mechanism version ${record.mechanismVersion}`,
    text: `Verdict: ${record.verdict} against ${record.opponent} (${record.protocolVersion}, recorded ${record.recordedAt}). `
      + `Comprehension ${formatRate(record.metrics.comprehensionShare)}; depth ${formatRate(record.metrics.depthShare)}; `
      + `tasks ${formatRate(record.metrics.tasksShare)}; claim error rate ${formatRate(record.metrics.claimErrorRate)}; `
      + `tokens polaris ${formatInt(record.metrics.polarisTokens)}, opponent ${formatInt(record.metrics.opponentTokens)}.`,
    details: [
      `Mechanism version: ${record.mechanismVersion}`,
      `Protocol: ${record.protocolVersion} (sha256 ${record.protocolSha256})`,
      `Opponent: ${record.opponent}`,
      `Verdict: ${record.verdict}`,
      `Comprehension share: ${formatRate(record.metrics.comprehensionShare)}`,
      `Depth share: ${formatRate(record.metrics.depthShare)}`,
      `Tasks share: ${formatRate(record.metrics.tasksShare)}`,
      `Claim error rate: ${formatRate(record.metrics.claimErrorRate)}`,
      `Polaris tokens: ${formatInt(record.metrics.polarisTokens)}`,
      `Opponent tokens: ${formatInt(record.metrics.opponentTokens)}`,
    ],
    sourceIds: [],
  });

  if (comparison.state === 'compared') {
    const { delta, against } = comparison;
    items.push({
      id: 'review/benchmark-scorecard/comparison',
      marking: 'inferred',
      unknownReason: null,
      title: 'Run-over-run comparison',
      text: `Compared with previous run ${against.runId} (mechanism version ${against.mechanismVersion}, recorded ${against.recordedAt}). `
        + `Mechanism version: ${formatTransition(delta.mechanismVersion)}; verdict: ${formatTransition(delta.verdict)}; `
        + `comprehension delta ${formatRateDelta(delta.metrics.comprehensionShare)}; depth delta ${formatRateDelta(delta.metrics.depthShare)}; `
        + `tasks delta ${formatRateDelta(delta.metrics.tasksShare)}; claim error rate delta ${formatRateDelta(delta.metrics.claimErrorRate)}.`,
      details: [
        `Mechanism version: ${formatTransition(delta.mechanismVersion)}`,
        `Opponent: ${formatTransition(delta.opponent)}`,
        `Verdict: ${formatTransition(delta.verdict)}`,
        `Comprehension share delta: ${formatRateDelta(delta.metrics.comprehensionShare)}`,
        `Depth share delta: ${formatRateDelta(delta.metrics.depthShare)}`,
        `Tasks share delta: ${formatRateDelta(delta.metrics.tasksShare)}`,
        `Claim error rate delta: ${formatRateDelta(delta.metrics.claimErrorRate)}`,
        `Polaris tokens delta: ${formatIntDelta(delta.metrics.polarisTokens)}`,
        `Opponent tokens delta: ${formatIntDelta(delta.metrics.opponentTokens)}`,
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
            `Current (${record.mechanismVersion}): ${formatOutcome(currentOutcome)}`,
            `Previous (${comparison.against.mechanismVersion}, ${comparison.against.runId}): ${formatOutcome(comparison.before.dimensions[dim])}`,
          ]
        : [
            `Current (${record.mechanismVersion}): ${formatOutcome(currentOutcome)}`,
            'Previous run: unavailable (Unknown).',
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

/** Add the benchmark-scorecard group to `review.html`, immediately before `review-design` (version 2.106). */
export function withBenchmarkScorecard(pages: readonly LocalPage[], report: BenchmarkScorecardReport): readonly LocalPage[] {
  return pages.map((page) => (page.path !== 'review.html' ? page : {
    ...page,
    groups: page.groups.flatMap((group) => (group.id === 'review-design' ? [benchmarkScorecardGroup(report), group] : [group])),
  }));
}
