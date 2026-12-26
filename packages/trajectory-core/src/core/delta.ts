import { isClosed } from './graph.js';
import type { WorkItem } from './types.js';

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
  createdAndClosed: WorkItem[];
  unfinishedNow: WorkItem[];
  /** Unexplained delta from reopened, removed, or backdated items so earlier + created - closed + otherDelta === unfinishedNow. */
  otherDelta: number;
  netDelta: number;
}

export function computeWindowSummary(
  items: WorkItem[],
  previousAt?: string,
  priorUnfinishedCount?: number,
): WindowSummary {
  const unfinishedNow = items.filter((t) => !isClosed(t));
  if (!previousAt) {
    return {
      earlierUnfinishedCount: 0,
      created: items.filter((t) => t.created !== null),
      closed: items.filter((t) => isClosed(t)),
      createdAndClosed: [],
      unfinishedNow,
      otherDelta: 0,
      netDelta: unfinishedNow.length,
    };
  }
  const cutoff = Date.parse(previousAt);
  const created = items.filter((t) => t.created !== null && Date.parse(t.created) > cutoff);
  const closed = items.filter((t) => Boolean(t.closed) && Date.parse(t.closed!) > cutoff);
  const createdAndClosed = created.filter((t) => Boolean(t.closed) && Date.parse(t.closed!) > cutoff);
  const earlierUnfinishedCount =
    typeof priorUnfinishedCount === 'number' && Number.isInteger(priorUnfinishedCount) && priorUnfinishedCount >= 0
      ? priorUnfinishedCount
      : items.filter((t) => t.old && t.old !== 'closed').length;
  const otherDelta = unfinishedNow.length - (earlierUnfinishedCount + created.length - closed.length);
  return {
    earlierUnfinishedCount,
    created,
    closed,
    createdAndClosed,
    unfinishedNow,
    otherDelta,
    netDelta: unfinishedNow.length - earlierUnfinishedCount,
  };
}

export function computeModeledEffort(items: WorkItem[], hoursByKind?: Record<string, number>): {
  hours: number;
  excludedEpics: number;
  unmodeledCount: number;
  formula: string;
} {
  const rates = hoursByKind ?? defaultEffortHoursFor(items);
  const counts = new Map<string, number>();
  let hours = 0;
  let excludedEpics = 0;
  let unmodeledCount = 0;
  for (const item of items) {
    if (item.kind === 'epic') {
      excludedEpics++;
      continue;
    }
    if (!Object.hasOwn(rates, item.kind)) {
      unmodeledCount++;
      continue;
    }
    const rate = rates[item.kind]!;
    hours += rate;
    counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
  }
  const parts: string[] = [];
  for (const [kind, rate] of Object.entries(rates)) {
    const n = counts.get(kind) ?? 0;
    if (n > 0) parts.push(`${n} ${kind}${n === 1 ? '' : 's'} × ${rate} h`);
  }
  const rounded = Math.round(hours * 100) / 100;
  const formula =
    (parts.length > 0 ? `${parts.join(' + ')} = ${rounded} h` : '0 h') +
    (excludedEpics > 0 ? ` · ${excludedEpics} epic${excludedEpics === 1 ? '' : 's'} excluded` : '') +
    (unmodeledCount > 0 ? ` · ${unmodeledCount} unmodeled` : '');
  return { hours: rounded, excludedEpics, unmodeledCount, formula };
}

/**
 * Derive a compact UTC day-column axis from actual item timestamps.
 * Never hardcodes calendar dates or host timezones; clamps cleanly to at most `maxDays` trailing days.
 */
export function deriveDayAxis(items: WorkItem[], captureAt: string, maxDays = 16): string[] {
  const toUtcDay = (iso: string | null | undefined): string | undefined => {
    if (!iso) return undefined;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : undefined;
  };
  const endDay = toUtcDay(captureAt) ?? new Date().toISOString().slice(0, 10);
  let minMs = Date.parse(`${endDay}T00:00:00Z`);
  for (const item of items) {
    for (const ts of [item.created, item.closed]) {
      const d = toUtcDay(ts);
      if (!d) continue;
      const ms = Date.parse(`${d}T00:00:00Z`);
      if (Number.isFinite(ms) && ms < minMs) minMs = ms;
    }
  }
  const endMs = Date.parse(`${endDay}T00:00:00Z`);
  const spanDays = Math.floor((endMs - minMs) / 86_400_000) + 1;
  const count = Math.max(1, Math.min(maxDays, spanDays));
  const startMs = endMs - (count - 1) * 86_400_000;
  const days: string[] = [];
  for (let i = 0; i < count; i++) {
    days.push(new Date(startMs + i * 86_400_000).toISOString().slice(0, 10));
  }
  return days;
}
