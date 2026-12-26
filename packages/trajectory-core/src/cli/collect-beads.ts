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
import { resolveTrustedExecutable, sanitizedTrustedPath } from './paths.js';
import type { Screener } from './screen.js';

const execFileAsync = promisify(execFile);
const MAX_HISTORY_ENTRIES_PER_ITEM = 500;
const MAX_HISTORY_BYTES = 16 * 1024 * 1024;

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
    reportedCount?: number | null;
    eventsById?: Record<string, Array<Record<string, unknown>>>;
    commentsById?: Record<string, Array<Record<string, unknown>>>;
  };
}

export interface BeadsCollectionResult {
  tracker: 'beads' | 'fixture' | 'git-only';
  trackerStatus: SourceStatus;
  trackerReason?: string;
  populationComplete: boolean;
  dependenciesCollected: boolean;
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

async function runBd(
  repoPath: string,
  args: string[],
  timeoutMs = 35_000,
  maxBuffer = 128 * 1024 * 1024,
): Promise<{ parsed: unknown; byteLength: number }> {
  // Resolve bd binary from trusted absolute PATH entries outside target repo and pass sanitized PATH (SEC-3, R4-02).
  const bdBin = resolveTrustedExecutable('bd', repoPath);
  const { stdout } = await execFileAsync(bdBin, ['--readonly', '--sandbox', '--json', ...args], {
    cwd: repoPath,
    encoding: 'utf8',
    maxBuffer,
    timeout: timeoutMs,
    env: { ...process.env, PATH: sanitizedTrustedPath(repoPath) },
  });
  return { parsed: JSON.parse(stdout), byteLength: Buffer.byteLength(stdout, 'utf8') };
}

function depType(dep: RawBeadsDependency): string | undefined {
  return dep.type ?? dep.dependency_type;
}

function depTarget(dep: RawBeadsDependency): string | undefined {
  return dep.depends_on_id ?? dep.id;
}

/** Sort raw Beads history/comment rows chronologically before keeping the newest N entries (R4-11). */
function keepNewestRows(
  rows: unknown[],
  cap: number,
  kind: 'comment' | 'event',
): { kept: Array<Record<string, unknown>>; capped: boolean; malformed: number } {
  const valid: Array<Record<string, unknown>> = [];
  let malformed = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      malformed++;
      continue;
    }
    const rec = r as Record<string, unknown>;
    const hasTime = Boolean(toIso(rec['created_at']));
    // Reject structurally empty `{}` records instead of manufacturing undated activity (R4-11).
    if (kind === 'event') {
      const hasType = typeof rec['event_type'] === 'string' && rec['event_type'].trim().length > 0;
      if (!hasType && !hasTime) {
        malformed++;
        continue;
      }
    } else {
      const hasText = typeof rec['text'] === 'string' && rec['text'].trim().length > 0;
      if (!hasText && !hasTime) {
        malformed++;
        continue;
      }
    }
    valid.push(rec);
  }
  valid.sort((a, b) => {
    const ta = toIso(a['created_at']) ?? '';
    const tb = toIso(b['created_at']) ?? '';
    return compareText(ta, tb);
  });
  if (valid.length > cap) {
    return { kept: valid.slice(-cap), capped: true, malformed };
  }
  return { kept: valid, capped: false, malformed };
}

interface AdmittedBatch {
  admitted: RawBeadsIssue[];
  knownIds: Set<string>;
  rejectedIdCount: number;
  duplicateIdCount: number;
  malformedRowCount: number;
}

function admitRawBeadsIssues(rawIssues: RawBeadsIssue[], screener: Screener): AdmittedBatch {
  const admitted: RawBeadsIssue[] = [];
  const knownIds = new Set<string>();
  let rejectedIdCount = 0;
  let duplicateIdCount = 0;
  let malformedRowCount = 0;

  for (const raw of rawIssues) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      malformedRowCount++;
      continue;
    }
    const cleanId = screener.id(raw.id);
    if (!cleanId) {
      rejectedIdCount++;
      continue;
    }
    if (knownIds.has(cleanId)) {
      duplicateIdCount++;
      continue;
    }
    knownIds.add(cleanId);
    admitted.push(raw);
  }
  return { admitted, knownIds, rejectedIdCount, duplicateIdCount, malformedRowCount };
}

function toHistoryMap(
  input?: Map<string, Array<Record<string, unknown>>> | Record<string, Array<Record<string, unknown>>>,
): Map<string, Array<Record<string, unknown>>> {
  if (!input) return new Map();
  if (input instanceof Map) return input;
  const out = new Map<string, Array<Record<string, unknown>>>();
  for (const [k, v] of Object.entries(input)) {
    if (Array.isArray(v)) out.set(k, v);
  }
  return out;
}

export function normalizeBeadsIssues(
  rawIssues: RawBeadsIssue[],
  readySet: ReadonlySet<string> | null,
  screener: Screener,
  options: {
    tracker: 'beads' | 'fixture';
    repoUrl?: string;
    eventsById?: Map<string, Array<Record<string, unknown>>> | Record<string, Array<Record<string, unknown>>>;
    commentsById?: Map<string, Array<Record<string, unknown>>> | Record<string, Array<Record<string, unknown>>>;
    cutoffMs?: number;
    historyCollected?: boolean;
    historySkippedReason?: HistorySkippedReason;
    partialReasons?: string[];
    /** Independent total count from `bd count` (null = query failed; undefined = not supplied by direct caller). */
    reportedCount?: number | null;
    preAdmitted?: AdmittedBatch;
  },
): BeadsCollectionResult {
  const batch = options.preAdmitted ?? admitRawBeadsIssues(rawIssues, screener);
  const { admitted: admittedRaw, knownIds, rejectedIdCount, duplicateIdCount, malformedRowCount } = batch;
  const eventsMap = toHistoryMap(options.eventsById);
  const commentsMap = toHistoryMap(options.commentsById);

  const uriBase = options.repoUrl ? `${options.repoUrl}/beads` : 'urn:trajectory:beads';

  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};
  let unresolvedRequiresCount = 0;
  let malformedDepCount = 0;
  let malformedNestedHistoryCount = 0;
  let historyCappedCount = 0;

  for (const raw of admittedRaw) {
    const t = screener.title(raw.title);
    const screenedKind = screener.short(raw.issue_type);
    const kind = screenedKind === null ? 'unknown' : (screenedKind ?? 'unknown');
    const screenedStatus = screener.short(raw.status);
    const status = screenedStatus === null || screenedStatus === undefined ? 'unknown' : screenedStatus;
    const created = toIso(raw.created_at) ?? null;
    const updated = toIso(raw.updated_at);
    // Preserve closure timestamp honestly: never fabricate closed date from updated_at/created_at/epoch (VIS-2).
    const closed = status === 'closed' ? toIso(raw.closed_at) : undefined;
    const priority = typeof raw.priority === 'number' && Number.isInteger(raw.priority) && raw.priority >= 0 && raw.priority <= 9999
      ? raw.priority
      : null;

    if (raw.dependencies !== undefined && !Array.isArray(raw.dependencies)) {
      malformedDepCount++;
    }
    const deps = Array.isArray(raw.dependencies) ? raw.dependencies : [];
    const validDeps: RawBeadsDependency[] = [];
    for (const d of deps) {
      if (!d || typeof d !== 'object' || Array.isArray(d)) {
        malformedDepCount++;
        continue;
      }
      const dtype = depType(d);
      const dtarget = depTarget(d);
      // Every dependency entry must carry a non-empty relationship type; blocking/parent entries must carry a target (R5-05).
      if (typeof dtype !== 'string' || !dtype.trim()) {
        malformedDepCount++;
        continue;
      }
      if ((dtype === 'blocks' || dtype === 'parent-child') && (typeof dtarget !== 'string' || !dtarget.trim())) {
        malformedDepCount++;
        continue;
      }
      validDeps.push(d);
    }

    const parent = validDeps
      .filter((d) => depType(d) === 'parent-child')
      .map(depTarget)
      .find((id): id is string => Boolean(id && id !== raw.id && knownIds.has(id)));
    const requiresSet = new Set<string>();
    const unresolvedSet = new Set<string>();
    for (const dep of validDeps) {
      if (depType(dep) !== 'blocks') continue;
      const target = depTarget(dep);
      if (!target || target === raw.id) continue;
      if (!knownIds.has(target)) {
        if (!unresolvedSet.has(target)) {
          unresolvedSet.add(target);
          unresolvedRequiresCount++;
        }
        continue;
      }
      requiresSet.add(target);
    }
    const requires = [...requiresSet].sort(compareText);
    const itemUnresolved = unresolvedSet.size;

    items.push({
      id: raw.id,
      uri: `${uriBase}/${encodeURIComponent(raw.id)}`,
      name: t.name,
      ...(t.withheld ? { titleWithheld: true } : {}),
      ...(t.missing ? { titleMissing: true } : {}),
      kind,
      nativeKind: 'beads-item',
      status,
      trackerState: screenedStatus,
      priority,
      created,
      ...(updated ? { updated } : {}),
      ...(closed ? { closed } : {}),
      ...(toIso(raw.defer_until) ? { defer: toIso(raw.defer_until) } : {}),
      ...(toIso(raw.due_at) ? { due: toIso(raw.due_at) } : {}),
      ready: readySet === null ? null : readySet.has(raw.id),
      ...(parent ? { parent } : {}),
      requires,
      ...(itemUnresolved > 0 ? { unresolvedRequires: itemUnresolved } : {}),
      area: 0,
      refs: [],
      tracker: options.tracker,
    });

    const rawComments = commentsMap.get(raw.id) ?? [];
    const keptComments = keepNewestRows(rawComments, MAX_HISTORY_ENTRIES_PER_ITEM, 'comment');
    malformedNestedHistoryCount += keptComments.malformed;
    if (keptComments.capped) historyCappedCount++;
    const comments: WorkComment[] = [];
    for (const c of keptComments.kept) {
      if (options.cutoffMs) {
        const ms = Date.parse(String(c['created_at'] ?? ''));
        if (Number.isFinite(ms) && ms > options.cutoffMs) continue;
      }
      comments.push({
        actor: screener.short(c['author']),
        time: toIso(c['created_at']) ?? null,
        text: screener.prose(c['text']),
      });
    }

    const rawEvents = eventsMap.get(raw.id) ?? [];
    const keptEvents = keepNewestRows(rawEvents, MAX_HISTORY_ENTRIES_PER_ITEM, 'event');
    malformedNestedHistoryCount += keptEvents.malformed;
    if (keptEvents.capped) historyCappedCount++;
    const events: WorkEvent[] = [];
    for (const e of keptEvents.kept) {
      if (options.cutoffMs) {
        const ms = Date.parse(String(e['created_at'] ?? ''));
        if (Number.isFinite(ms) && ms > options.cutoffMs) continue;
      }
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
        time: toIso(e['created_at']) ?? null,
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
      events.push(event);
    }
    events.sort((a, b) => compareText(a.time ?? '', b.time ?? ''));

    const labels: Array<string | null> = (Array.isArray(raw.labels) ? raw.labels : [])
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
  if (duplicateIdCount > 0) {
    reasons.push(`${duplicateIdCount} duplicate item ID(s) dropped.`);
  }
  if (malformedRowCount > 0) {
    reasons.push(`${malformedRowCount} malformed tracker row(s) skipped.`);
  }
  if (malformedDepCount > 0) {
    reasons.push(`${malformedDepCount} malformed dependency entry/entries skipped.`);
  }
  if (malformedNestedHistoryCount > 0) {
    reasons.push(`${malformedNestedHistoryCount} malformed history/comment entry/entries skipped.`);
  }
  if (historyCappedCount > 0) {
    reasons.push(`Per-item history/comments capped at newest ${MAX_HISTORY_ENTRIES_PER_ITEM} entries per item.`);
  }
  let countVerified = true;
  if (options.reportedCount === null) {
    countVerified = false;
    reasons.push('Independent tracker count (bd count) could not be read; population completeness is unverified.');
  } else if (typeof options.reportedCount === 'number' && options.reportedCount !== rawIssues.length) {
    countVerified = false;
    reasons.push(`Tracker count (${options.reportedCount}) disagrees with rows returned (${rawIssues.length}); population is partial.`);
  }
  const populationComplete =
    countVerified && rejectedIdCount === 0 && duplicateIdCount === 0 && malformedRowCount === 0 && malformedDepCount === 0;
  const baseHistCollected = options.historyCollected ?? Boolean(options.eventsById || options.commentsById);
  const historyIncomplete = malformedNestedHistoryCount > 0 || historyCappedCount > 0;
  const historyCollected = baseHistCollected && !historyIncomplete;
  const historySkippedReason: HistorySkippedReason | undefined =
    historyIncomplete ? 'partial-error' : options.historySkippedReason;
  const trackerStatus: SourceStatus = reasons.length > 0 ? 'partial' : 'read';
  return {
    tracker: options.tracker,
    trackerStatus,
    ...(reasons.length > 0 ? { trackerReason: reasons.join(' ') } : {}),
    populationComplete,
    dependenciesCollected: malformedDepCount === 0,
    items,
    details,
    unresolvedRequiresCount,
    historyCollected,
    ...(historySkippedReason ? { historySkippedReason } : {}),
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
        reportedCount: options.fixture.reportedCount,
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
      dependenciesCollected: false,
      items: [],
      details: {},
      unresolvedRequiresCount: 0,
      historyCollected: false,
      historySkippedReason: 'tracker-unsupported',
    };
  }

  const { parsed: rawAll } = await runBd(repoPath, ['list', '--all', '--limit', '0']);
  if (!Array.isArray(rawAll)) {
    throw new Error('Unexpected bd list output: expected JSON array');
  }
  const all = rawAll as RawBeadsIssue[];
  const preAdmitted = admitRawBeadsIssues(all, screener);

  const partialReasons: string[] = [];
  let readyIds: Set<string> | null = null;
  let reportedCount: number | null = null;
  await Promise.all([
    (async () => {
      try {
        const { parsed: rawReady } = await runBd(repoPath, ['ready', '--limit', '0']);
        if (Array.isArray(rawReady)) {
          let badReady = 0;
          const nextReady = new Set<string>();
          for (const r of rawReady) {
            if (
              !r ||
              typeof r !== 'object' ||
              Array.isArray(r) ||
              typeof (r as { id?: unknown }).id !== 'string' ||
              !(r as { id: string }).id.trim()
            ) {
              badReady++;
              continue;
            }
            const rid = (r as { id: string }).id;
            if (preAdmitted.knownIds.has(rid)) nextReady.add(rid);
          }
          if (badReady > 0) {
            readyIds = null;
            partialReasons.push(`bd ready returned ${badReady} malformed row(s); item readiness left unknown.`);
          } else {
            readyIds = nextReady;
          }
        } else {
          partialReasons.push('bd ready returned unexpected shape; item readiness left unknown.');
        }
      } catch {
        readyIds = null;
        partialReasons.push('bd ready failed; item readiness left unknown.');
      }
    })(),
    (async () => {
      try {
        const { parsed: rawCount } = await runBd(repoPath, ['count'], 15_000, 1024 * 1024);
        const cnt = rawCount && typeof rawCount === 'object' && !Array.isArray(rawCount)
          ? (rawCount as { count?: unknown }).count
          : undefined;
        if (typeof cnt === 'number' && Number.isInteger(cnt) && cnt >= 0) {
          reportedCount = cnt;
        } else {
          reportedCount = null;
        }
      } catch {
        reportedCount = null;
      }
    })(),
  ]);

  const eventsById = new Map<string, Array<Record<string, unknown>>>();
  const commentsById = new Map<string, Array<Record<string, unknown>>>();
  const withHistory = options?.withHistory !== false;
  const maxHistoryItems = options?.maxHistoryItems ?? 500;
  const maxHistoryMs = options?.maxHistoryMs ?? 25_000;
  const concurrency = Math.max(1, Math.min(8, options?.concurrency ?? 6));

  let historyCollected = false;
  let historySkippedReason: HistorySkippedReason | undefined;

  if (!withHistory) {
    historySkippedReason = 'flag';
  } else if (preAdmitted.admitted.length > maxHistoryItems) {
    historySkippedReason = 'item-limit';
  } else {
    const safeIssues = [...preAdmitted.admitted].sort((a, b) => compareText(a.id, b.id));
    const deadline = Date.now() + maxHistoryMs;
    let cursor = 0;
    let historyErrors = 0;
    let historyCapped = false;
    let budgetExceeded = false;
    let bytesBudgetExceeded = false;
    let rawBytesSoFar = 0;
    const stagedComments = new Map<string, { rows: Array<Record<string, unknown>>; bytes: number }>();
    const stagedEvents = new Map<string, { rows: Array<Record<string, unknown>>; bytes: number }>();

    const worker = async (): Promise<void> => {
      while (cursor < safeIssues.length) {
        if (rawBytesSoFar >= MAX_HISTORY_BYTES) {
          bytesBudgetExceeded = true;
          return;
        }
        const issue = safeIssues[cursor++]!;
        if (issue.comment_count && issue.comment_count > 0) {
          const remComment = deadline - Date.now();
          if (remComment <= 0) {
            budgetExceeded = true;
            return;
          }
          try {
            const { parsed: c, byteLength } = await runBd(
              repoPath,
              ['comments', '--', issue.id],
              Math.min(10_000, remComment),
              4 * 1024 * 1024,
            );
            rawBytesSoFar += byteLength;
            if (Array.isArray(c)) {
              const { kept, capped, malformed } = keepNewestRows(c, MAX_HISTORY_ENTRIES_PER_ITEM, 'comment');
              if (capped) historyCapped = true;
              if (malformed > 0) historyErrors += malformed;
              stagedComments.set(issue.id, { rows: kept, bytes: byteLength });
            } else {
              historyErrors++;
            }
          } catch {
            historyErrors++;
          }
        }
        if (rawBytesSoFar >= MAX_HISTORY_BYTES) {
          bytesBudgetExceeded = true;
          return;
        }
        const remHistory = deadline - Date.now();
        if (remHistory <= 0) {
          budgetExceeded = true;
          return;
        }
        try {
          const { parsed: h, byteLength } = await runBd(
            repoPath,
            ['history', '--events', '--limit', String(MAX_HISTORY_ENTRIES_PER_ITEM + 1), '--', issue.id],
            Math.min(10_000, remHistory),
            4 * 1024 * 1024,
          );
          rawBytesSoFar += byteLength;
          if (Array.isArray(h)) {
            const { kept, capped, malformed } = keepNewestRows(h, MAX_HISTORY_ENTRIES_PER_ITEM, 'event');
            if (capped) historyCapped = true;
            if (malformed > 0) historyErrors += malformed;
            stagedEvents.set(issue.id, { rows: kept, bytes: byteLength });
          } else {
            historyErrors++;
          }
        } catch {
          historyErrors++;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, safeIssues.length) }, () => worker()));

    // Deterministic hard byte-budget admission in sorted issue-ID order (never exceeds MAX_HISTORY_BYTES, even on last item, R4-10).
    let admittedBytes = 0;
    for (const issue of safeIssues) {
      const cEntry = stagedComments.get(issue.id);
      const eEntry = stagedEvents.get(issue.id);
      const itemBytes = (cEntry?.bytes ?? 0) + (eEntry?.bytes ?? 0);
      if (itemBytes === 0) continue;
      if (admittedBytes + itemBytes > MAX_HISTORY_BYTES) {
        bytesBudgetExceeded = true;
        break;
      }
      admittedBytes += itemBytes;
      if (cEntry) commentsById.set(issue.id, cEntry.rows);
      if (eEntry) eventsById.set(issue.id, eEntry.rows);
    }

    if (historyErrors > 0 || budgetExceeded || bytesBudgetExceeded || historyCapped) {
      historyCollected = false;
      historySkippedReason = 'partial-error';
      if (budgetExceeded) {
        partialReasons.push(`Per-item history exceeded ${Math.round(maxHistoryMs / 1000)}s budget; history is partial.`);
      }
      if (bytesBudgetExceeded) {
        partialReasons.push(`Per-item history exceeded ${Math.round(MAX_HISTORY_BYTES / (1024 * 1024))} MiB aggregate byte budget; history is partial.`);
      }
      if (historyErrors > 0) {
        partialReasons.push(`${historyErrors} per-item history/comment read(s) failed or returned invalid data; history is partial.`);
      }
      if (historyCapped) {
        partialReasons.push(`Per-item history/comments capped at newest ${MAX_HISTORY_ENTRIES_PER_ITEM} entries per item.`);
      }
    } else {
      historyCollected = true;
    }
  }

  return normalizeBeadsIssues(all, readyIds, screener, {
    tracker: 'beads',
    repoUrl: options?.repoUrl,
    eventsById: withHistory && preAdmitted.admitted.length <= maxHistoryItems ? eventsById : undefined,
    commentsById: withHistory && preAdmitted.admitted.length <= maxHistoryItems ? commentsById : undefined,
    cutoffMs: options?.asOfIso ? Date.parse(options.asOfIso) : undefined,
    historyCollected,
    historySkippedReason,
    partialReasons,
    reportedCount,
    preAdmitted,
  });
}
