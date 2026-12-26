import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { WorkComment, WorkDetail, WorkEvent, WorkItem } from '../core/types.js';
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
  concurrency?: number;
  asOfIso?: string;
  repoUrl?: string;
  /** Optional preloaded issues for hermetic fixture tests (skips invoking `bd`). */
  fixture?: {
    issues: RawBeadsIssue[];
    readyIds?: string[];
    eventsById?: Record<string, Array<Record<string, unknown>>>;
    commentsById?: Record<string, Array<Record<string, unknown>>>;
  };
}

export interface BeadsCollectionResult {
  tracker: 'beads' | 'fixture' | 'git-only';
  idPrefixes: string[];
  items: WorkItem[];
  details: Record<string, WorkDetail>;
  lost: string[];
  reconstructedItems: number;
  historyCollected: boolean;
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
    const dash = id.indexOf('-');
    if (dash > 0) {
      const prefix = id.slice(0, dash + 1).toLowerCase();
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p]) => p);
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
  readySet: ReadonlySet<string>,
  screener: Screener,
  options: {
    tracker: 'beads' | 'fixture';
    repoUrl?: string;
    eventsById?: Record<string, Array<Record<string, unknown>>>;
    commentsById?: Record<string, Array<Record<string, unknown>>>;
    cutoffMs?: number;
  },
): BeadsCollectionResult {
  const knownIds = new Set(rawIssues.map((r) => r.id));
  const idPrefixes = detectIdPrefixes([...knownIds]);
  const uriBase = options.repoUrl ? `${options.repoUrl}/beads` : `urn:trajectory:beads`;

  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};

  for (const raw of rawIssues) {
    const t = screener.title(raw.title);
    const screenedKind = screener.short(raw.issue_type);
    const kind = screenedKind === null ? 'unknown' : (screenedKind ?? 'task');
    const screenedStatus = screener.short(raw.status);
    const status = screenedStatus === null ? 'unknown' : (screenedStatus ?? 'open');
    const created = toIso(raw.created_at) ?? new Date(0).toISOString();
    const closed = status === 'closed' ? (toIso(raw.closed_at) ?? toIso(raw.updated_at) ?? created) : undefined;
    const deps = raw.dependencies ?? [];
    const parent = deps.filter((d) => depType(d) === 'parent-child').map(depTarget).find((id): id is string => Boolean(id && knownIds.has(id)));
    const requires = [...new Set(
      deps
        .filter((d) => depType(d) === 'blocks')
        .map(depTarget)
        .filter((id): id is string => Boolean(id && id !== raw.id && knownIds.has(id))),
    )].sort();

    items.push({
      id: raw.id,
      uri: `${uriBase}/${encodeURIComponent(raw.id)}`,
      name: t.name,
      ...(t.withheld ? { titleWithheld: true } : {}),
      kind,
      status,
      priority: typeof raw.priority === 'number' && Number.isFinite(raw.priority) ? raw.priority : 2,
      created,
      ...(closed ? { closed } : {}),
      ...(toIso(raw.defer_until) ? { defer: toIso(raw.defer_until) } : {}),
      ...(toIso(raw.due_at) ? { due: toIso(raw.due_at) } : {}),
      ready: readySet.has(raw.id),
      ...(parent ? { parent } : {}),
      requires,
      area: 0,
      refs: [],
      tracker: options.tracker,
    });

    const rawComments = options.commentsById?.[raw.id] ?? [];
    const comments: WorkComment[] = rawComments
      .filter((c) => !options.cutoffMs || (Date.parse(String(c['created_at'] ?? '')) <= options.cutoffMs))
      .map((c) => ({
        actor: screener.short(c['author']),
        time: toIso(c['created_at']) ?? created,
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
          time: toIso(e['created_at']) ?? created,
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
      .sort((a, b) => a.time.localeCompare(b.time));

    details[raw.id] = {
      description: screener.prose(raw.description),
      acceptance_criteria: screener.prose(raw.acceptance_criteria),
      design: screener.prose(raw.design),
      notes: screener.prose(raw.notes),
      close_reason: screener.prose(raw.close_reason),
      assignee: screener.short(raw.assignee),
      created_by: screener.short(raw.created_by),
      started: toIso(raw.started_at),
      labels: (raw.labels ?? []).map((l) => screener.short(l)),
      comments,
      events,
    };
  }

  items.sort((a, b) => a.id.localeCompare(b.id));
  return { tracker: options.tracker, idPrefixes, items, details, lost: [], reconstructedItems: 0, historyCollected: Boolean(options.eventsById || options.commentsById) };
}

export async function collectBeads(
  repoPath: string,
  screener: Screener,
  options?: BeadsCollectionOptions,
): Promise<BeadsCollectionResult> {
  if (options?.fixture) {
    return normalizeBeadsIssues(
      options.fixture.issues,
      new Set(options.fixture.readyIds ?? []),
      screener,
      {
        tracker: 'fixture',
        repoUrl: options.repoUrl,
        eventsById: options.fixture.eventsById,
        commentsById: options.fixture.commentsById,
        cutoffMs: options.asOfIso ? Date.parse(options.asOfIso) : undefined,
      },
    );
  }

  if (!existsSync(join(repoPath, '.beads'))) {
    return { tracker: 'git-only', idPrefixes: [], items: [], details: {}, lost: [], reconstructedItems: 0, historyCollected: false };
  }

  const rawAll = await runBd(repoPath, ['list', '--all', '--limit', '0']);
  if (!Array.isArray(rawAll)) {
    throw new Error('Unexpected bd list output: expected JSON array');
  }
  const all = (rawAll as RawBeadsIssue[]).filter((r) => r && typeof r.id === 'string' && !r.id.startsWith('-'));
  let readyIds = new Set<string>();
  try {
    const rawReady = await runBd(repoPath, ['ready', '--limit', '0']);
    if (Array.isArray(rawReady)) {
      readyIds = new Set((rawReady as Array<{ id: string }>).map((r) => r.id));
    }
  } catch {
    readyIds = new Set();
  }

  const eventsById: Record<string, Array<Record<string, unknown>>> = {};
  const commentsById: Record<string, Array<Record<string, unknown>>> = {};
  const withHistory = options?.withHistory !== false;
  const maxHistoryItems = options?.maxHistoryItems ?? 500;
  const concurrency = Math.max(1, Math.min(8, options?.concurrency ?? 6));
  const historyCollected = withHistory && all.length <= maxHistoryItems;

  if (historyCollected) {
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < all.length) {
        const issue = all[cursor++]!;
        try {
          if (issue.comment_count && issue.comment_count > 0) {
            const c = await runBd(repoPath, ['comments', issue.id], 15_000);
            commentsById[issue.id] = Array.isArray(c) ? (c as Array<Record<string, unknown>>) : [];
          }
        } catch {
          commentsById[issue.id] = [];
        }
        try {
          const h = await runBd(repoPath, ['history', issue.id, '--events', '--limit', '0'], 15_000);
          eventsById[issue.id] = Array.isArray(h) ? (h as Array<Record<string, unknown>>) : [];
        } catch {
          eventsById[issue.id] = [];
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, all.length) }, () => worker()));
  }

  const result = normalizeBeadsIssues(all, readyIds, screener, {
    tracker: 'beads',
    repoUrl: options?.repoUrl,
    eventsById: historyCollected ? eventsById : undefined,
    commentsById: historyCollected ? commentsById : undefined,
    cutoffMs: options?.asOfIso ? Date.parse(options.asOfIso) : undefined,
  });
  return { ...result, historyCollected };
}
