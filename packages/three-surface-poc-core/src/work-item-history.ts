import { isRecord } from '@syzygy/support';

import { isDoltRevision } from './work-item-dependencies.js';
import { WORK_ITEM_STATUSES, type WorkItemsResult, type WorkItemStatus } from './work-items.js';

/**
 * syzygy-t3jk.21 (POC-REQ-044, "What changed?"): what the tracker's history
 * says changed between two named Dolt revisions, per window.
 *
 * Two read-only statements through the same `bd sql` runner as the work-item
 * read. The first finds each window's start: the newest commit in the history
 * of the observed revision at or before the window bound, read from
 * `dolt_log('<revision>')` by `commit_hash` and `date` only (never message,
 * committer or email). The second diffs each start against the observed
 * revision with `dolt_diff(<start>, <revision>, 'issues')`, naming only the
 * id, status and diff-type columns (never a title or other free text, SEC-5).
 * The window end is always the observed revision, never a fresh HEAD.
 */

/** The windows, in their fixed order. The first is the page's default. */
export const CHANGE_WINDOWS = ['day', 'week', 'since-last'] as const;
export type ChangeWindow = (typeof CHANGE_WINDOWS)[number];

/** How far each timed window reaches back from the observation instant. */
const WINDOW_MILLISECONDS: Readonly<Record<Exclude<ChangeWindow, 'since-last'>, number>> = {
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
};

/** The kinds of change a listed fact can be, in their fixed order. */
export const CHANGE_KINDS = ['added', 'closed', 'reopened', 're-stated', 'removed'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export type ChangeWindowReason =
  | 'work-item-revision-unavailable'
  | 'observation-instant-unavailable'
  | 'history-read-failed'
  | 'history-result-malformed'
  | 'history-revision-unverified'
  | 'history-shorter-than-window'
  | 'history-non-linear'
  | 'history-not-read'
  | 'no-previous-evaluation-recorded';

export interface ChangeFact {
  readonly id: string;
  readonly kind: ChangeKind;
  /** The status at the window start; null for an added item. */
  readonly from: WorkItemStatus | null;
  /** The status at the observed revision; null for a removed item. */
  readonly to: WorkItemStatus | null;
}

export interface CommitPoint {
  readonly revision: string;
  /** The commit's recorded instant, as Dolt reports it. */
  readonly at: string;
}

export type ChangeWindowObservation =
  | { readonly window: ChangeWindow; readonly kind: 'unknown'; readonly reason: ChangeWindowReason }
  | {
      readonly window: ChangeWindow;
      readonly kind: 'observed';
      readonly from: CommitPoint;
      readonly to: CommitPoint;
      /** Facts per kind; sums to `facts.length`. */
      readonly counts: Readonly<Record<ChangeKind, number>>;
      /** Every changed in-prefix item, ascending id. */
      readonly facts: readonly ChangeFact[];
      /** Rows that changed an item without changing its status: counted, never listed. */
      readonly updatedWithoutStatusChange: number;
      /** Rows outside the observed prefix: counted, never named. */
      readonly outsidePrefix: number;
    };

const unknownAll = (reason: ChangeWindowReason): readonly ChangeWindowObservation[] =>
  CHANGE_WINDOWS.map((window) => window === 'since-last'
    ? { window, kind: 'unknown', reason: 'no-previous-evaluation-recorded' }
    : { window, kind: 'unknown', reason });

/** SQL instant literal in UTC to the millisecond, as Dolt compares `dolt_log.date`. */
function sqlInstant(ms: number): string {
  return new Date(ms).toISOString().replace('T', ' ').replace('Z', '');
}

function commitInstant(value: unknown): { readonly text: string; readonly micros: bigint } | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/.exec(value);
  if (match === null) return undefined;
  const wholeSecond = `${match[1]}.000Z`;
  const ms = Date.parse(wholeSecond);
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== wholeSecond) return undefined;
  const fraction = (match[2] ?? '').padEnd(6, '0');
  return { text: value, micros: BigInt(ms) * 1000n + BigInt(fraction) };
}

function isStatus(value: unknown): value is WorkItemStatus {
  return typeof value === 'string' && (WORK_ITEM_STATUSES as readonly string[]).includes(value);
}

function parseRows(stdout: string): readonly Record<string, unknown>[] | null {
  let rows: unknown;
  try {
    rows = JSON.parse(stdout);
  } catch {
    return null;
  }
  if (!Array.isArray(rows) || !rows.every(isRecord)) return null;
  return rows as Record<string, unknown>[];
}

function classify(from: WorkItemStatus | null, to: WorkItemStatus | null): ChangeKind | 'unchanged' {
  if (from === null) return 'added';
  if (to === null) return 'removed';
  if (from === to) return 'unchanged';
  if (to === 'closed') return 'closed';
  if (from === 'closed') return 'reopened';
  return 're-stated';
}

const TIMED: readonly Exclude<ChangeWindow, 'since-last'>[] = ['day', 'week'];
const BOUND_FIELDS = ['revision', 'revision_at', 'day_from', 'day_at', 'week_from', 'week_at'] as const;
const DIFF_FIELDS = ['w', 'diff_type', 'from_id', 'to_id', 'from_status', 'to_status', 'n'] as const;

export function observeWorkItemChanges(
  workItems: WorkItemsResult,
  runQuery: (sql: string) => string,
): readonly ChangeWindowObservation[] {
  if (workItems.kind === 'unknown' || !isDoltRevision(workItems.provenance.revision)) {
    return unknownAll('work-item-revision-unavailable');
  }
  const capturedMs = Date.parse(workItems.capturedAt);
  if (!Number.isFinite(capturedMs)) return unknownAll('observation-instant-unavailable');
  const revision = workItems.provenance.revision;
  const prefix = `${workItems.beadPrefix}-`;

  // (a) Each window's start: the newest commit in the revision's own history
  // at or before its bound (ties by ascending hash), and the revision's instant.
  // Each dolt_log scan reads the whole history, and the tracker client gives
  // a statement ten seconds (syzygy-oj20.11: 391,128 commits, about 1.9 s a
  // scan). So one ordered scan per window, joined to a one-row anchor that
  // keeps the row when a window has no start; the revision's own instant is
  // its log's first row.
  const start = (window: string): string => {
    const bound = sqlInstant(capturedMs - WINDOW_MILLISECONDS[window as 'day']);
    return `LEFT JOIN (SELECT commit_hash, date FROM dolt_log('${revision}') WHERE date <= '${bound}' ORDER BY date DESC, commit_hash ASC LIMIT 1) AS ${window}_start ON TRUE`;
  };
  const boundsSql =
    `SELECT dolt_hashof('${revision}') AS revision, ` +
    `(SELECT date FROM dolt_log('${revision}') WHERE commit_hash = '${revision}' LIMIT 1) AS revision_at, ` +
    TIMED.map((window) => `${window}_start.commit_hash AS ${window}_from, ${window}_start.date AS ${window}_at`).join(', ') +
    ` FROM (SELECT 1 AS one) AS anchor ` +
    TIMED.map(start).join(' ');
  let stdout: string;
  try {
    stdout = runQuery(boundsSql);
  } catch {
    return unknownAll('history-read-failed');
  }
  const boundRows = parseRows(stdout);
  if (boundRows === null || boundRows.length !== 1) return unknownAll('history-result-malformed');
  const bounds = boundRows[0]!;
  if (Object.keys(bounds).length !== BOUND_FIELDS.length || BOUND_FIELDS.some((key) => !Object.hasOwn(bounds, key))) {
    return unknownAll('history-result-malformed');
  }
  const observedInstant = commitInstant(bounds.revision_at);
  if (bounds.revision !== revision || observedInstant === undefined || observedInstant.micros > BigInt(capturedMs) * 1000n) {
    return unknownAll('history-revision-unverified');
  }
  const to: CommitPoint = { revision, at: observedInstant.text };

  const starts = new Map<Exclude<ChangeWindow, 'since-last'>, CommitPoint>();
  for (const window of TIMED) {
    const from = bounds[`${window}_from`];
    const at = bounds[`${window}_at`];
    if (from === null && at === null) continue; // no commit that old: the history is shorter than the window
    const startInstant = commitInstant(at);
    const bound = BigInt(capturedMs - WINDOW_MILLISECONDS[window]) * 1000n;
    if (!isDoltRevision(from) || startInstant === undefined || startInstant.micros > bound) {
      return unknownAll('history-result-malformed');
    }
    starts.set(window, { revision: from, at: startInstant.text });
  }

  // (b) The diff of each start against the revision, in-prefix rows listed,
  // the rest counted by one aggregate row per window.
  // COALESCE keeps a one-sided row (added, removed) out of SQL's NULL logic.
  const inPrefix = `(COALESCE(from_id, '') LIKE '${prefix}%' OR COALESCE(to_id, '') LIKE '${prefix}%')`;
  const parts = [...starts].flatMap(([window, from]) => {
    const diff = `dolt_diff('${from.revision}', '${revision}', 'issues')`;
    // R-T6S1-CHANGES-1 F1: the date cut must agree with ancestry in both
    // directions. Also count merges between the start and observed revision.
    const bound = sqlInstant(capturedMs - WINDOW_MILLISECONDS[window]);
    // The start is in the revision's history, so "in the revision's log and
    // not in the start's" is the range start..revision: a short read, where
    // the IN and NOT IN forms each walked the whole history.
    const startCommits = `dolt_log('${from.revision}')`;
    const since = `dolt_log('${from.revision}..${revision}')`;
    return [
      `SELECT '${window}' AS w, diff_type, from_id, to_id, from_status, to_status, NULL AS n FROM ${diff} WHERE ${inPrefix}`,
      `SELECT '${window}', 'outside-prefix', NULL, NULL, NULL, NULL, COUNT(*) FROM ${diff} WHERE NOT ${inPrefix}`,
      `SELECT '${window}', 'merges', NULL, NULL, NULL, NULL, COUNT(*) FROM dolt_commit_ancestors WHERE parent_index > 0 AND commit_hash IN (SELECT commit_hash FROM ${since})`,
      `SELECT '${window}', 'inverted', NULL, NULL, NULL, NULL, (SELECT COUNT(*) FROM ${startCommits} WHERE date > '${bound}') + (SELECT COUNT(*) FROM ${since} WHERE date <= '${bound}')`,
    ];
  });
  const rowsByWindow = new Map<string, Record<string, unknown>[]>();
  if (parts.length > 0) {
    try {
      stdout = runQuery(parts.join(' UNION ALL '));
    } catch {
      return unknownAll('history-read-failed');
    }
    const rows = parseRows(stdout);
    if (rows === null) return unknownAll('history-result-malformed');
    for (const row of rows) {
      if (Object.keys(row).length !== DIFF_FIELDS.length || DIFF_FIELDS.some((key) => !Object.hasOwn(row, key)) || typeof row.w !== 'string' || !starts.has(row.w as 'day')) {
        return unknownAll('history-result-malformed');
      }
      let list = rowsByWindow.get(row.w);
      if (list === undefined) rowsByWindow.set(row.w, (list = []));
      list.push(row);
    }
  }

  const observed = new Map<ChangeWindow, ChangeWindowObservation>();
  for (const [window, from] of starts) {
    const counts = Object.fromEntries(CHANGE_KINDS.map((kind) => [kind, 0])) as Record<ChangeKind, number>;
    const facts: ChangeFact[] = [];
    let updatedWithoutStatusChange = 0;
    const tallies = new Map<string, number>();
    const seen = new Set<string>();
    for (const row of rowsByWindow.get(window) ?? []) {
      if (row.diff_type === 'outside-prefix' || row.diff_type === 'merges' || row.diff_type === 'inverted') {
        if (tallies.has(row.diff_type) || typeof row.n !== 'number' || !Number.isInteger(row.n) || row.n < 0 ||
            [row.from_id, row.to_id, row.from_status, row.to_status].some((value) => value !== null)) return unknownAll('history-result-malformed');
        tallies.set(row.diff_type, row.n);
        continue;
      }
      const fromStatus = row.from_status === null ? null : isStatus(row.from_status) ? row.from_status : undefined;
      const toStatus = row.to_status === null ? null : isStatus(row.to_status) ? row.to_status : undefined;
      const shapeOk =
        row.n === null && fromStatus !== undefined && toStatus !== undefined &&
        (row.diff_type === 'added' ? row.from_id === null && typeof row.to_id === 'string' && fromStatus === null && toStatus !== null
          : row.diff_type === 'removed' ? row.to_id === null && typeof row.from_id === 'string' && toStatus === null && fromStatus !== null
            : row.diff_type === 'modified' && typeof row.from_id === 'string' && row.from_id === row.to_id && fromStatus !== null && toStatus !== null);
      const id = (row.to_id ?? row.from_id) as string;
      if (!shapeOk || !id.startsWith(prefix) || seen.has(id)) return unknownAll('history-result-malformed');
      seen.add(id);
      const kind = classify(fromStatus as WorkItemStatus | null, toStatus as WorkItemStatus | null);
      if (kind === 'unchanged') {
        updatedWithoutStatusChange++;
        continue;
      }
      counts[kind]++;
      facts.push({ id, kind, from: fromStatus as WorkItemStatus | null, to: toStatus as WorkItemStatus | null });
    }
    const outsidePrefix = tallies.get('outside-prefix');
    if (outsidePrefix === undefined || !tallies.has('merges') || !tallies.has('inverted')) return unknownAll('history-result-malformed');
    if (tallies.get('merges') !== 0 || tallies.get('inverted') !== 0) {
      observed.set(window, { window, kind: 'unknown', reason: 'history-non-linear' });
      continue;
    }
    facts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    observed.set(window, { window, kind: 'observed', from, to, counts, facts, updatedWithoutStatusChange, outsidePrefix });
  }

  return CHANGE_WINDOWS.map((window): ChangeWindowObservation => {
    if (window === 'since-last') return { window, kind: 'unknown', reason: 'no-previous-evaluation-recorded' };
    return observed.get(window) ?? { window, kind: 'unknown', reason: 'history-shorter-than-window' };
  });
}
