import { isClosed } from './graph.js';
import { compareStrictIsoTimestamps, isStrictIsoTimestamp, type WorkItem } from './types.js';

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
  earlierUnfinishedCount: number;
  created: WorkItem[];
  closed: WorkItem[];
  /** Items closed between prior and capture without a recorded closure timestamp. */
  closedUndated: WorkItem[];
  createdAndClosed: WorkItem[];
  unfinishedNow: WorkItem[];
  /** Unexplained delta from reopened, removed, or backdated items so earlier + created - closed - closedUndated + otherDelta === unfinishedNow. */
  otherDelta: number;
  netDelta: number;
}

/**
 * Compute bounded change-window summary (`(previousAt, captureAt]` when `previousAt` is supplied).
 * Never admits future-dated items past `captureAt` into the bounded recent window (R3-13).
 */
export function computeWindowSummary(
  items: WorkItem[],
  previousAt?: string,
  priorUnfinishedCount?: number,
  captureAt?: string,
): WindowSummary {
  const unfinishedNow = items.filter((t) => !isClosed(t));
  const validCapture = captureAt && isStrictIsoTimestamp(captureAt) ? captureAt : undefined;
  const validPrevious = previousAt && isStrictIsoTimestamp(previousAt) ? previousAt : undefined;

  const upToCapture = (iso: string | null | undefined): boolean => {
    if (!iso || !isStrictIsoTimestamp(iso)) return false;
    return !validCapture || compareStrictIsoTimestamps(iso, validCapture) <= 0;
  };

  if (!previousAt) {
    return {
      earlierUnfinishedCount: 0,
      created: items.filter((t) => upToCapture(t.created)),
      closed: items.filter((t) => isClosed(t) && (!t.closed || upToCapture(t.closed))),
      closedUndated: items.filter((t) => isClosed(t) && !t.closed),
      createdAndClosed: [],
      unfinishedNow,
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
  const created = items.filter((t) => inRange(t.created));
  const closed = items.filter((t) => inRange(t.closed));
  const closedUndated = items.filter(
    (t) => isClosed(t) && !t.closed && ((t.old && t.old !== 'closed') || inRange(t.created)),
  );
  const createdAndClosed = created.filter((t) => inRange(t.closed) || (isClosed(t) && !t.closed));
  const earlierUnfinishedCount =
    typeof priorUnfinishedCount === 'number' && Number.isInteger(priorUnfinishedCount) && priorUnfinishedCount >= 0
      ? priorUnfinishedCount
      : items.filter((t) => t.old && t.old !== 'closed').length;
  const otherDelta = unfinishedNow.length - (earlierUnfinishedCount + created.length - closed.length - closedUndated.length);
  return {
    earlierUnfinishedCount,
    created,
    closed,
    closedUndated,
    createdAndClosed,
    unfinishedNow,
    otherDelta,
    netDelta: unfinishedNow.length - earlierUnfinishedCount,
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
