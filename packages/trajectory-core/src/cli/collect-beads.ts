import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  compareText,
  type HistorySkippedReason,
  type SourceStatus,
  type WorkComment,
  type WorkDetail,
  type WorkEvent,
  type WorkItem,
} from '../core/types.js';
import type { Screener } from './screen.js';

const execFileAsync = promisify(execFile);

export interface RawBeadsDependency {
  type?: string;
  dependency_type?: string;
  depends_on_id?: string;
  id?: string;
}

export interface RawBeadsIssue {
  id: string;
  title?: string;
  issue_type?: string;
  status?: string;
  priority?: number;
  created_at?: string;
  updated_at?: string;
  started_at?: string;
  closed_at?: string;
  defer_until?: string;
  due_at?: string;
  description?: string;
  acceptance_criteria?: string;
  design?: string;
  notes?: string;
  close_reason?: string;
  assignee?: string;
  created_by?: string;
  labels?: string[];
  comment_count?: number;
  dependencies?: RawBeadsDependency[];
}

export interface BeadsCollectionOptions {
  withHistory?: boolean;
  maxHistoryItems?: number;
  maxHistoryMs?: number;
  concurrency?: number;
  asOfIso?: string;
  repoUrl?: string;
  /** Optional preloaded issues for hermetic fixture tests (skips invoking `bd`). */
  fixture?: {
    issues: RawBeadsIssue[];
    readyIds?: string[] | null;
    eventsById?: Record<string, Array<Record<string, unknown>>>;
    commentsById?: Record<string, Array<Record<string, unknown>>>;
  };
}

export interface BeadsCollectionResult {
  tracker: 'beads' | 'fixture' | 'git-only';
  trackerStatus: SourceStatus;
  trackerReason?: string;
  populationComplete: boolean;
  idPrefixes: string[];
  items: WorkItem[];
  details: Record<string, WorkDetail>;
  unresolvedRequiresCount: number;
  historyCollected: boolean;
  historySkippedReason?: HistorySkippedReason;
}

const DETAIL_FIELDS = ['description', 'acceptance_criteria', 'design', 'notes', 'close_reason'] as const;
const EVENT_FIELDS = [...DETAIL_FIELDS, 'title', 'assignee', 'status', 'priority', 'issue_type', 'labels', 'defer_until', 'estimated_minutes', 'parent'];

function toIso(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw) return undefined;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}

function safeParseJson(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function detectIdPrefixes(ids: string[]): string[] {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const dash = id.lastIndexOf('-');
    if (dash > 0) {
      const prefix = id.slice(0, dash + 1).toLowerCase();
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || compareText(a[0], b[0])).map(([p]) => p);
}

async function runBd(repoPath: string, args: string[], timeoutMs = 35_000): Promise<unknown> {
  const { stdout } = await execFileAsync('bd', ['--readonly', '--sandbox', ...args, '--json'], {
    cwd: repoPath,
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    timeout: timeoutMs,
  });
  return JSON.parse(stdout);
}

function depType(dep: RawBeadsDependency): string | undefined {
  return dep.type ?? dep.dependency_type;
}

function depTarget(dep: RawBeadsDependency): string | undefined {
  return dep.depends_on_id ?? dep.id;
}

export function normalizeBeadsIssues(
  rawIssues: RawBeadsIssue[],
  readySet: ReadonlySet<string> | null,
  screener: Screener,
  options: {
    tracker: 'beads' | 'fixture';
    repoUrl?: string;
    eventsById?: Record<string, Array<Record<string, unknown>>>;
    commentsById?: Record<string, Array<Record<string, unknown>>>;
    cutoffMs?: number;
    historyCollected?: boolean;
    historySkippedReason?: HistorySkippedReason;
    partialReasons?: string[];
  },
): BeadsCollectionResult {
  // Screen every raw.id fail-closed (SEC-5): reject malformed/active/secret IDs before admitting items.
  const admittedRaw: RawBeadsIssue[] = [];
  let rejectedIdCount = 0;
  const seenIds = new Set<string>();
  for (const raw of rawIssues) {
    if (!raw || typeof raw !== 'object') continue;
    const cleanId = screener.id(raw.id);
    if (!cleanId) {
      rejectedIdCount++;
      continue;
    }
    if (seenIds.has(cleanId)) continue;
    seenIds.add(cleanId);
    admittedRaw.push(raw);
  }

  const knownIds = seenIds;
  const idPrefixes = detectIdPrefixes([...knownIds]);
  const uriBase = options.repoUrl ? `${options.repoUrl}/beads` : 'urn:trajectory:beads';

  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};
  let unresolvedRequiresCount = 0;

  for (const raw of admittedRaw) {
    const t = screener.title(raw.title);
    const screenedKind = screener.short(raw.issue_type);
    const kind = screenedKind === null ? 'unknown' : (screenedKind ?? 'unknown');
    const screenedStatus = screener.short(raw.status);
    const status = screenedStatus === null || screenedStatus === undefined ? 'unknown' : screenedStatus;
    const created = toIso(raw.created_at) ?? null;
    const closed = status === 'closed'
      ? (toIso(raw.closed_at) ?? toIso(raw.updated_at) ?? created ?? new Date(0).toISOString())
      : undefined;
    const priority = typeof raw.priority === 'number' && Number.isInteger(raw.priority) && raw.priority >= 0
      ? raw.priority
      : null;
    const deps = raw.dependencies ?? [];
    const parent = deps
      .filter((d) => depType(d) === 'parent-child')
      .map(depTarget)
      .find((id): id is string => Boolean(id && id !== raw.id && knownIds.has(id)));
    const requiresSet = new Set<string>();
    for (const dep of deps) {
      if (depType(dep) !== 'blocks') continue;
      const target = depTarget(dep);
      if (!target || target === raw.id) continue;
      if (!knownIds.has(target)) {
        unresolvedRequiresCount++;
        continue;
      }
      requiresSet.add(target);
    }
    const requires = [...requiresSet].sort(compareText);

    items.push({
      id: raw.id,
      uri: `${uriBase}/${encodeURIComponent(raw.id)}`,
      name: t.name,
      ...(t.withheld ? { titleWithheld: true } : {}),
      ...(t.missing ? { titleMissing: true } : {}),
      kind,
      nativeKind: kind,
      status,
      trackerState: screenedStatus,
      priority,
      created,
      ...(closed ? { closed } : {}),
      ...(toIso(raw.defer_until) ? { defer: toIso(raw.defer_until) } : {}),
      ...(toIso(raw.due_at) ? { due: toIso(raw.due_at) } : {}),
      ready: readySet === null ? null : readySet.has(raw.id),
      ...(parent ? { parent } : {}),
      requires,
      area: 0,
      refs: [],
      tracker: options.tracker,
    });

    const fallbackEventTime = created ?? closed ?? new Date(0).toISOString();
    const rawComments = options.commentsById?.[raw.id] ?? [];
    const comments: WorkComment[] = rawComments
      .filter((c) => !options.cutoffMs || (Date.parse(String(c['created_at'] ?? '')) <= options.cutoffMs))
      .map((c) => ({
        actor: screener.short(c['author']),
        time: toIso(c['created_at']) ?? fallbackEventTime,
        text: screener.prose(c['text']),
      }));

    const rawEvents = options.eventsById?.[raw.id] ?? [];
    const events: WorkEvent[] = rawEvents
      .filter((e) => !options.cutoffMs || (Date.parse(String(e['created_at'] ?? '')) <= options.cutoffMs))
      .map((e) => {
        const oldVal = safeParseJson(e['old_value']);
        const newVal = safeParseJson(e['new_value']);
        const fields: string[] = [];
        for (const f of EVENT_FIELDS) {
          if (Object.hasOwn(newVal, f) && JSON.stringify(oldVal[f]) !== JSON.stringify(newVal[f])) {
            fields.push(f);
          }
        }
        const screenedEv = screener.short(e['event_type']);
        const evType = screenedEv === null ? 'withheld' : (screenedEv ?? 'updated');
        const event: WorkEvent = {
          type: evType,
          time: toIso(e['created_at']) ?? fallbackEventTime,
          actor: screener.short(e['actor']),
        };
        if (fields.length > 0) event.fields = fields;
        if (fields.includes('status') && typeof newVal['status'] === 'string') {
          event.from = screener.short(oldVal['status']);
          event.to = screener.short(newVal['status']);
        }
        if (evType.startsWith('dependency_')) {
          const relId = [oldVal['depends_on_id'], newVal['depends_on_id']].find((k): k is string => typeof k === 'string' && knownIds.has(k));
          if (relId) event.related = relId;
        }
        return event;
      })
      .sort((a, b) => compareText(a.time, b.time));

    // Filter out undefined (missing/blank) labels so JSON serialization never converts them to null (withheld).
    const labels: Array<string | null> = (raw.labels ?? [])
      .map((l) => screener.short(l))
      .filter((l): l is string | null => l !== undefined);

    details[raw.id] = {
      description: screener.prose(raw.description),
      acceptance_criteria: screener.prose(raw.acceptance_criteria),
      design: screener.prose(raw.design),
      notes: screener.prose(raw.notes),
      close_reason: screener.prose(raw.close_reason),
      assignee: screener.short(raw.assignee),
      created_by: screener.short(raw.created_by),
      started: toIso(raw.started_at),
      labels,
      comments,
      events,
    };
  }

  items.sort((a, b) => compareText(a.id, b.id));
  const reasons = [...(options.partialReasons ?? [])];
  if (rejectedIdCount > 0) {
    reasons.push(`${rejectedIdCount} item(s) excluded fail-closed because their ID failed SEC-5 screening.`);
  }
  const historyCollected = options.historyCollected ?? Boolean(options.eventsById || options.commentsById);
  const trackerStatus: SourceStatus = reasons.length > 0 ? 'partial' : 'read';
  return {
    tracker: options.tracker,
    trackerStatus,
    ...(reasons.length > 0 ? { trackerReason: reasons.join(' ') } : {}),
    populationComplete: rejectedIdCount === 0,
    idPrefixes,
    items,
    details,
    unresolvedRequiresCount,
    historyCollected,
    ...(options.historySkippedReason ? { historySkippedReason: options.historySkippedReason } : {}),
  };
}

export async function collectBeads(
  repoPath: string,
  screener: Screener,
  options?: BeadsCollectionOptions,
): Promise<BeadsCollectionResult> {
  if (options?.fixture) {
    const readySet = options.fixture.readyIds === null
      ? null
      : new Set(options.fixture.readyIds ?? []);
    const hasHist = Boolean(options.fixture.eventsById || options.fixture.commentsById);
    return normalizeBeadsIssues(
      options.fixture.issues,
      readySet,
      screener,
      {
        tracker: 'fixture',
        repoUrl: options.repoUrl,
        eventsById: options.fixture.eventsById,
        commentsById: options.fixture.commentsById,
        cutoffMs: options.asOfIso ? Date.parse(options.asOfIso) : undefined,
        historyCollected: hasHist,
        ...(hasHist ? {} : { historySkippedReason: 'flag' }),
        ...(readySet === null ? { partialReasons: ['Readiness query not supplied in fixture.'] } : {}),
      },
    );
  }

  if (!existsSync(join(repoPath, '.beads'))) {
    return {
      tracker: 'git-only',
      trackerStatus: 'absent',
      trackerReason: 'No .beads directory found in this repository.',
      populationComplete: false,
      idPrefixes: [],
      items: [],
      details: {},
      unresolvedRequiresCount: 0,
      historyCollected: false,
      historySkippedReason: 'tracker-unsupported',
    };
  }

  const rawAll = await runBd(repoPath, ['list', '--all', '--limit', '0']);
  if (!Array.isArray(rawAll)) {
    throw new Error('Unexpected bd list output: expected JSON array');
  }
  const all = rawAll as RawBeadsIssue[];

  const partialReasons: string[] = [];
  let readyIds: Set<string> | null = null;
  try {
    const rawReady = await runBd(repoPath, ['ready', '--limit', '0']);
    if (Array.isArray(rawReady)) {
      readyIds = new Set((rawReady as Array<{ id: string }>).map((r) => r.id));
    } else {
      partialReasons.push('bd ready returned unexpected shape; item readiness left unknown.');
    }
  } catch {
    readyIds = null;
    partialReasons.push('bd ready failed; item readiness left unknown.');
  }

  const eventsById: Record<string, Array<Record<string, unknown>>> = {};
  const commentsById: Record<string, Array<Record<string, unknown>>> = {};
  const withHistory = options?.withHistory !== false;
  const maxHistoryItems = options?.maxHistoryItems ?? 500;
  const maxHistoryMs = options?.maxHistoryMs ?? 25_000;
  const concurrency = Math.max(1, Math.min(8, options?.concurrency ?? 6));

  let historyCollected = false;
  let historySkippedReason: HistorySkippedReason | undefined;

  if (!withHistory) {
    historySkippedReason = 'flag';
  } else if (all.length > maxHistoryItems) {
    historySkippedReason = 'item-limit';
  } else {
    const safeIssues = all.filter((r) => r && typeof r.id === 'string' && !r.id.startsWith('-'));
    const deadline = Date.now() + maxHistoryMs;
    let cursor = 0;
    let historyErrors = 0;
    let budgetExceeded = false;

    const worker = async (): Promise<void> => {
      while (cursor < safeIssues.length) {
        if (Date.now() >= deadline) {
          budgetExceeded = true;
          return;
        }
        const issue = safeIssues[cursor++]!;
        const remaining = Math.max(1000, Math.min(10_000, deadline - Date.now()));
        if (issue.comment_count && issue.comment_count > 0) {
          try {
            const c = await runBd(repoPath, ['comments', issue.id], remaining);
            commentsById[issue.id] = Array.isArray(c) ? (c as Array<Record<string, unknown>>) : [];
          } catch {
            historyErrors++;
          }
        }
        if (Date.now() >= deadline) {
          budgetExceeded = true;
          return;
        }
        try {
          const h = await runBd(repoPath, ['history', issue.id, '--events', '--limit', '0'], remaining);
          eventsById[issue.id] = Array.isArray(h) ? (h as Array<Record<string, unknown>>) : [];
        } catch {
          historyErrors++;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, safeIssues.length) }, () => worker()));

    if (historyErrors > 0 || budgetExceeded) {
      historyCollected = false;
      historySkippedReason = 'partial-error';
      partialReasons.push(
        budgetExceeded
          ? `Per-item history exceeded ${Math.round(maxHistoryMs / 1000)}s budget; history is partial.`
          : `${historyErrors} per-item history/comment read(s) failed; history is partial.`,
      );
    } else {
      historyCollected = true;
    }
  }

  return normalizeBeadsIssues(all, readyIds, screener, {
    tracker: 'beads',
    repoUrl: options?.repoUrl,
    eventsById: withHistory && all.length <= maxHistoryItems ? eventsById : undefined,
    commentsById: withHistory && all.length <= maxHistoryItems ? commentsById : undefined,
    cutoffMs: options?.asOfIso ? Date.parse(options.asOfIso) : undefined,
    historyCollected,
    historySkippedReason,
    partialReasons,
  });
}
