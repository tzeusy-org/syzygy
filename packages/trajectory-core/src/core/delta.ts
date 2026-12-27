import { isClosed } from './graph.js';
import {
  compareStrictIsoTimestamps,
  isStrictIsoTimestamp,
  isUnknownStatus,
  normalizeWorkStatus,
  type PriorUnfinishedBasis,
  type WorkItem,
} from './types.js';

export const DEFAULT_EFFORT_HOURS: Readonly<Record<string, number>> = {
  task: 1,
  feature: 4,
  decision: 0.5,
  bug: 1,
};

/** Return default effort rates for a snapshot (adds `pr: 2` when pull request records exist). */
export function defaultEffortHoursFor(items: readonly WorkItem[]): Record<string, number> {
  const rates: Record<string, number> = { ...DEFAULT_EFFORT_HOURS };
  if (items.some((t) => t.kind === 'pr')) rates['pr'] = 2;
  return rates;
}

export interface WindowSummary {
  /** True when `earlierUnfinishedCount` uses verified confirmed-live semantics (or no prior comparison window applies; Codex R3-03). */
  priorUnfinishedBasisKnown: boolean;
  /** Confirmed non-closed, non-unknown unfinished count in the prior comparison capture (`null` when legacy historical basis is unverified). */
  earlierUnfinishedCount: number | null;
  /** Raw legacy prior count preserved for disclosure when `priorUnfinishedBasisKnown === false`. */
  rawPriorUnfinishedCount?: number;
  created: WorkItem[];
  /** Dated closures strictly within `(previousAt, captureAt]` (or `<= captureAt` when `previousAt` is omitted; disjoint from `closedUndated`, Neon F-8). */
  closed: WorkItem[];
  /** Undated closed items confirmed to have transitioned from a known non-closed prior state (or created in-window; disjoint from `closed`, ASR-03 / Neon F-8). */
  closedUndated: WorkItem[];
  /** Undated closed items whose prior status was `unknown` (indeterminate transition — never counted as an asserted closure, ASR-03). */
  closedUndatedUnknownPrior: WorkItem[];
  createdAndClosed: WorkItem[];
  /** Confirmed non-closed, non-unknown live items at capture (excludes unknown-status records, ASR-03). */
  unfinishedNow: WorkItem[];
  /** Live records with unknown/unrecognized tracker status at capture (kept distinct from confirmed unfinished work, ASR-03). */
  unknownStatusNow: WorkItem[];
  /** Unexplained delta from reopened, removed, unknown-status, or backdated items (`null` when prior baseline basis is unverified). */
  otherDelta: number | null;
  netDelta: number | null;
}

/**
 * Compute bounded change-window summary (`(previousAt, captureAt]` when `previousAt` is supplied).
 * Keeps `closed` (dated) and `closedUndated` strictly disjoint in both modes (Neon F-8), separates confirmed
 * unfinished items from unknown-status items, requires a known non-closed prior status before attributing
 * an undated closure to the comparison window (ASR-03), and leaves earlier confirmed queue totals / net movement
 * `null` when a historical snapshot lacks verified `confirmed-live-v2` baseline semantics (Codex R3-03).
 */
export function computeWindowSummary(
  items: WorkItem[],
  previousAt?: string,
  priorUnfinishedCount?: number,
  captureAt?: string,
  priorUnfinishedBasis?: PriorUnfinishedBasis,
): WindowSummary {
  const unfinishedNow = items.filter((t) => !isClosed(t) && !isUnknownStatus(t));
  const unknownStatusNow = items.filter((t) => !isClosed(t) && isUnknownStatus(t));
  const validCapture = captureAt && isStrictIsoTimestamp(captureAt) ? captureAt : undefined;
  const validPrevious = previousAt && isStrictIsoTimestamp(previousAt) ? previousAt : undefined;

  const upToCapture = (iso: string | null | undefined): boolean => {
    if (!iso || !isStrictIsoTimestamp(iso)) return false;
    return !validCapture || compareStrictIsoTimestamps(iso, validCapture) <= 0;
  };

  if (!previousAt) {
    return {
      priorUnfinishedBasisKnown: true,
      earlierUnfinishedCount: 0,
      created: items.filter((t) => upToCapture(t.created)),
      closed: items.filter((t) => isClosed(t) && Boolean(t.closed) && upToCapture(t.closed)),
      closedUndated: items.filter((t) => isClosed(t) && !t.closed),
      closedUndatedUnknownPrior: [],
      createdAndClosed: [],
      unfinishedNow,
      unknownStatusNow,
      otherDelta: 0,
      netDelta: unfinishedNow.length,
    };
  }
  const inRange = (iso: string | null | undefined): boolean => {
    if (!iso || !isStrictIsoTimestamp(iso) || !validPrevious) return false;
    return (
      compareStrictIsoTimestamps(iso, validPrevious) > 0 &&
      (!validCapture || compareStrictIsoTimestamps(iso, validCapture) <= 0)
    );
  };
  const oldNormOf = (t: WorkItem): string | undefined =>
    typeof t.old === 'string' && t.old.trim().length > 0 ? normalizeWorkStatus(t.old) : undefined;
  const hadKnownNonClosedOld = (t: WorkItem): boolean => {
    const oldNorm = oldNormOf(t);
    return oldNorm !== undefined && oldNorm !== 'closed' && oldNorm !== 'unknown';
  };
  const created = items.filter((t) => inRange(t.created));
  const closed = items.filter((t) => inRange(t.closed));
  const closedUndated = items.filter(
    (t) => isClosed(t) && !t.closed && (hadKnownNonClosedOld(t) || inRange(t.created)),
  );
  const closedUndatedUnknownPrior = items.filter(
    (t) => isClosed(t) && !t.closed && oldNormOf(t) === 'unknown' && !inRange(t.created),
  );
  const createdAndClosed = created.filter((t) => inRange(t.closed) || (isClosed(t) && !t.closed));
  const hasValidPriorCount =
    typeof priorUnfinishedCount === 'number' && Number.isInteger(priorUnfinishedCount) && priorUnfinishedCount >= 0;
  const priorUnfinishedBasisKnown = hasValidPriorCount && priorUnfinishedBasis === 'confirmed-live-v2';
  const earlierUnfinishedCount = priorUnfinishedBasisKnown ? priorUnfinishedCount : null;
  const otherDelta =
    earlierUnfinishedCount !== null
      ? unfinishedNow.length - (earlierUnfinishedCount + created.length - closed.length - closedUndated.length)
      : null;
  const netDelta = earlierUnfinishedCount !== null ? unfinishedNow.length - earlierUnfinishedCount : null;
  return {
    priorUnfinishedBasisKnown,
    earlierUnfinishedCount,
    ...(!priorUnfinishedBasisKnown && hasValidPriorCount ? { rawPriorUnfinishedCount: priorUnfinishedCount } : {}),
    created,
    closed,
    closedUndated,
    closedUndatedUnknownPrior,
    createdAndClosed,
    unfinishedNow,
    unknownStatusNow,
    otherDelta,
    netDelta,
  };
}

/**
 * Derive a compact UTC day-column axis from actual item timestamps bounded at `captureAt`.
 * Never hardcodes calendar dates or host timezones; clamps cleanly to at most `maxDays` trailing days.
 */
export function deriveDayAxis(items: WorkItem[], captureAt: string, maxDays = 16): string[] {
  const toUtcDay = (iso: string | null | undefined): string | undefined => {
    if (!iso) return undefined;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : undefined;
  };
  const endDay = toUtcDay(captureAt) ?? new Date().toISOString().slice(0, 10);
  const endMs = Date.parse(`${endDay}T00:00:00Z`);
  let minMs = endMs;
  for (const item of items) {
    for (const ts of [item.created, item.closed]) {
      const d = toUtcDay(ts);
      if (!d) continue;
      const ms = Date.parse(`${d}T00:00:00Z`);
      if (Number.isFinite(ms) && ms < minMs) minMs = ms;
    }
  }
  const spanDays = Math.floor((endMs - minMs) / 86_400_000) + 1;
  const count = Math.max(1, Math.min(maxDays, spanDays));
  const startMs = endMs - (count - 1) * 86_400_000;
  const days: string[] = [];
  for (let i = 0; i < count; i++) {
    days.push(new Date(startMs + i * 86_400_000).toISOString().slice(0, 10));
  }
  return days;
}
