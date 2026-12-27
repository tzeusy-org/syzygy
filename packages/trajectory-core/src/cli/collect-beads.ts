import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  compareStrictIsoTimestamps,
  compareText,
  isStrictIsoTimestamp,
  normalizeWorkStatus,
  parseStrictIsoTimestamp,
  type HistorySkippedReason,
  type SourceStatus,
  type WorkComment,
  type WorkDetail,
  type WorkEvent,
  type WorkItem,
} from '../core/types.js';
import { resolveTrustedExecutable, sanitizedTrustedPath } from './paths.js';
import { selectCanonicalDuplicateWinner, sortLabelsCanonical, type Screener } from './screen.js';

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

function safeParseJson(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const SCRUBBED_BEADS_ENV_VARS = [
  'BEADS_DIR',
  'BEADS_DB',
  'BEADS_DATABASE',
  'BEADS_DOLT_DATA_DIR',
  'BEADS_DOLT_SERVER_DATABASE',
  'BD_DIR',
  'BD_DB',
] as const;

/** Build an isolated env for `bd` that drops inherited repo-redirecting Beads variables so another repo's database cannot leak in (Claude #1). */
export function buildSafeBeadsEnv(
  repoPath: string,
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...baseEnv, PATH: sanitizedTrustedPath(repoPath, baseEnv['PATH']) };
  for (const key of SCRUBBED_BEADS_ENV_VARS) {
    delete env[key];
  }
  return env;
}

async function runBd(
  repoPath: string,
  args: string[],
  timeoutMs = 35_000,
  maxBuffer = 128 * 1024 * 1024,
): Promise<{ parsed: unknown; byteLength: number }> {
  // Resolve bd binary from trusted absolute PATH entries outside target repo and pass scrubbed env + sanitized PATH (SEC-3, R4-02, Claude #1).
  const bdBin = resolveTrustedExecutable('bd', repoPath);
  const { stdout } = await execFileAsync(bdBin, ['--readonly', '--sandbox', '--json', ...args], {
    cwd: repoPath,
    encoding: 'utf8',
    maxBuffer,
    timeout: timeoutMs,
    env: buildSafeBeadsEnv(repoPath),
  });
  return { parsed: JSON.parse(stdout), byteLength: Buffer.byteLength(stdout, 'utf8') };
}

function depType(dep: RawBeadsDependency): string | undefined {
  return dep.type ?? dep.dependency_type;
}

function depTarget(dep: RawBeadsDependency): string | undefined {
  return dep.depends_on_id ?? dep.id;
}

function historyRowTieKey(rec: Record<string, unknown>, kind: 'comment' | 'event'): string {
  return kind === 'comment'
    ? `${String(rec['author'] ?? '')}\0${String(rec['text'] ?? '')}`
    : `${String(rec['event_type'] ?? '')}\0${String(rec['actor'] ?? '')}\0${String(rec['old_value'] ?? '')}\0${String(rec['new_value'] ?? '')}`;
}

/**
 * Filter by capture cutoff, sort chronologically using full sub-millisecond timestamp precision + deterministic tie-breakers,
 * and keep the newest N entries in a single pass (R4-11 / R1-05 / R2-12 / S-04).
 */
function keepNewestRows(
  rows: unknown[],
  cap: number,
  kind: 'comment' | 'event',
  cutoffIso?: string,
): { kept: Array<Record<string, unknown>>; capped: boolean; malformed: number } {
  const valid: Array<{ rec: Record<string, unknown>; rawTime: string }> = [];
  let malformed = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      malformed++;
      continue;
    }
    const rec = r as Record<string, unknown>;
    const rawTime = isStrictIsoTimestamp(rec['created_at']) ? rec['created_at'] : '';
    // Reject structurally empty `{}` records instead of manufacturing undated activity (R4-11).
    if (kind === 'event') {
      const hasType = typeof rec['event_type'] === 'string' && rec['event_type'].trim().length > 0;
      if (!hasType && !rawTime) {
        malformed++;
        continue;
      }
    } else {
      const hasText = typeof rec['text'] === 'string' && rec['text'].trim().length > 0;
      if (!hasText && !rawTime) {
        malformed++;
        continue;
      }
    }
    // Apply capture cutoff BEFORE capping so post-cutoff entries never crowd out eligible history (R2-12).
    if (cutoffIso !== undefined && rawTime && compareStrictIsoTimestamps(rawTime, cutoffIso) > 0) {
      continue;
    }
    valid.push({ rec, rawTime });
  }
  valid.sort((a, b) => {
    const timeCmp =
      a.rawTime && b.rawTime
        ? compareStrictIsoTimestamps(a.rawTime, b.rawTime)
        : compareText(a.rawTime, b.rawTime);
    return timeCmp || compareText(historyRowTieKey(a.rec, kind), historyRowTieKey(b.rec, kind));
  });
  if (valid.length > cap) {
    return { kept: valid.slice(-cap).map((v) => v.rec), capped: true, malformed };
  }
  return { kept: valid.map((v) => v.rec), capped: false, malformed };
}

interface AdmittedBatch {
  /** Guaranteed sorted by canonical `compareText(a.id, b.id)` order (`admitRawBeadsIssues` invariant, S-06). */
  admitted: RawBeadsIssue[];
  knownIds: Set<string>;
  rejectedIdCount: number;
  duplicateIdCount: number;
  conflictingDuplicateCount: number;
  malformedRowCount: number;
}

const BEADS_UNORDERED_ARRAY_KEYS = new Set(['labels', 'dependencies']);

function admitRawBeadsIssues(rawIssues: RawBeadsIssue[], screener: Screener): AdmittedBatch {
  const byId = new Map<string, RawBeadsIssue[]>();
  let rejectedIdCount = 0;
  let duplicateIdCount = 0;
  let conflictingDuplicateCount = 0;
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
    const list = byId.get(cleanId);
    if (!list) {
      byId.set(cleanId, [raw]);
    } else {
      duplicateIdCount++;
      list.push(raw);
    }
  }

  const admitted: RawBeadsIssue[] = [];
  const knownIds = new Set<string>();
  for (const cleanId of [...byId.keys()].sort(compareText)) {
    const rows = byId.get(cleanId)!;
    knownIds.add(cleanId);
    // Shared lazy duplicate-winner selection skips serialization on unique rows (R3-02 / S-02).
    const { winner, conflicting } = selectCanonicalDuplicateWinner(rows, BEADS_UNORDERED_ARRAY_KEYS);
    if (conflicting) conflictingDuplicateCount++;
    admitted.push(winner);
  }
  return { admitted, knownIds, rejectedIdCount, duplicateIdCount, conflictingDuplicateCount, malformedRowCount };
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
    /** Pre-normalized history returned by `collectHistoryOrderedBatches` so production runs normalize history once (S-01). */
    normalizedHistory?: Pick<HistoryBatchFetchResult, 'commentsById' | 'eventsById'>;
    cutoffIso?: string;
    historyCollected?: boolean;
    historySkippedReason?: HistorySkippedReason;
    partialReasons?: string[];
    /** Independent total count from `bd count` (null = query failed; undefined = not supplied by direct caller). */
    reportedCount?: number | null;
    preAdmitted?: AdmittedBatch;
  },
): BeadsCollectionResult {
  const batch = options.preAdmitted ?? admitRawBeadsIssues(rawIssues, screener);
  const { admitted: admittedRaw, knownIds, rejectedIdCount, duplicateIdCount, conflictingDuplicateCount, malformedRowCount } = batch;
  const preNorm = options.normalizedHistory;
  const eventsMap = preNorm ? preNorm.eventsById : toHistoryMap(options.eventsById);
  const commentsMap = preNorm ? preNorm.commentsById : toHistoryMap(options.commentsById);
  const cutoffIso = options.cutoffIso !== undefined && isStrictIsoTimestamp(options.cutoffIso) ? options.cutoffIso : undefined;

  const uriBase = options.repoUrl ? `${options.repoUrl}/beads` : 'urn:trajectory:beads';

  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};
  let unresolvedRequiresCount = 0;
  let malformedDepCount = 0;
  let unsupportedBlockingDepCount = 0;
  let conflictingParentCount = 0;
  let selfParentCount = 0;
  let unresolvedParentCount = 0;
  let malformedNestedHistoryCount = 0;
  let historyCappedCount = 0;

  for (const raw of admittedRaw) {
    const t = screener.title(raw.title);
    const screenedKind = screener.short(raw.issue_type);
    const kind = screenedKind === null ? 'unknown' : (screenedKind ?? 'unknown');
    const screenedStatus = screener.short(raw.status);
    // Normalize recognized statuses explicitly and route unmapped values to 'unknown' while preserving raw screened trackerState (R5-06).
    const status = normalizeWorkStatus(screenedStatus);
    const created = parseStrictIsoTimestamp(raw.created_at) ?? null;
    const updated = parseStrictIsoTimestamp(raw.updated_at);
    // Preserve closure timestamp honestly: never fabricate closed date from updated_at/created_at/epoch (VIS-2).
    const closed = status === 'closed' ? parseStrictIsoTimestamp(raw.closed_at) : undefined;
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
      if (
        (dtype === 'blocks' || dtype === 'parent-child' || dtype === 'conditional-blocks' || dtype === 'waits-for') &&
        (typeof dtarget !== 'string' || !dtarget.trim())
      ) {
        malformedDepCount++;
        continue;
      }
      validDeps.push(d);
    }

    // Track self-parent links, unresolved external parents, and multi-parent ambiguity honestly without dropping hierarchy evidence (R3-03 / ASR-08).
    const rawParentTargets = validDeps
      .filter((d) => depType(d) === 'parent-child')
      .map(depTarget)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    for (const pt of rawParentTargets) {
      if (pt === raw.id) selfParentCount++;
    }
    const allParentTargets = [
      ...new Set(rawParentTargets.filter((id) => id !== raw.id)),
    ].sort(compareText);
    let parent: string | undefined;
    if (allParentTargets.length === 1) {
      const onlyParent = allParentTargets[0]!;
      if (knownIds.has(onlyParent)) {
        parent = onlyParent;
      } else {
        unresolvedParentCount++;
      }
    } else if (allParentTargets.length > 1) {
      conflictingParentCount++;
    }
    const requiresSet = new Set<string>();
    const unresolvedSet = new Set<string>();
    for (const dep of validDeps) {
      const dtype = depType(dep);
      if (dtype === 'conditional-blocks' || dtype === 'waits-for') {
        // Beads conditional/waits-for edges carry blocking semantics not represented as unconditional `requires`:
        // disclose explicitly and qualify dependency coverage as partial instead of dropping silently (Claude #3).
        unsupportedBlockingDepCount++;
        continue;
      }
      if (dtype !== 'blocks') continue;
      const target = depTarget(dep);
      if (!target) continue;
      // Record self-blocking relationships as malformed dependency evidence instead of silently dropping them (R5-05).
      if (target === raw.id) {
        malformedDepCount++;
        continue;
      }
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
      ...(parseStrictIsoTimestamp(raw.defer_until) ? { defer: parseStrictIsoTimestamp(raw.defer_until) } : {}),
      ...(parseStrictIsoTimestamp(raw.due_at) ? { due: parseStrictIsoTimestamp(raw.due_at) } : {}),
      ready: readySet === null ? null : readySet.has(raw.id),
      ...(parent ? { parent } : {}),
      requires,
      ...(itemUnresolved > 0 ? { unresolvedRequires: itemUnresolved } : {}),
      area: 0,
      refs: [],
      tracker: options.tracker,
    });

    const rawComments = commentsMap.get(raw.id) ?? [];
    const normalizedComments = preNorm
      ? rawComments
      : (() => {
          const kept = keepNewestRows(rawComments, MAX_HISTORY_ENTRIES_PER_ITEM, 'comment', cutoffIso);
          malformedNestedHistoryCount += kept.malformed;
          if (kept.capped) historyCappedCount++;
          return kept.kept;
        })();
    const comments: WorkComment[] = [];
    for (const c of normalizedComments) {
      const commentTime = parseStrictIsoTimestamp(c['created_at']) ?? null;
      comments.push({
        actor: screener.short(c['author']),
        time: commentTime,
        text: screener.prose(c['text']),
      });
    }

    const rawEvents = eventsMap.get(raw.id) ?? [];
    const normalizedEvents = preNorm
      ? rawEvents
      : (() => {
          const kept = keepNewestRows(rawEvents, MAX_HISTORY_ENTRIES_PER_ITEM, 'event', cutoffIso);
          malformedNestedHistoryCount += kept.malformed;
          if (kept.capped) historyCappedCount++;
          return kept.kept;
        })();
    const events: WorkEvent[] = [];
    for (const e of normalizedEvents) {
      const eventTime = parseStrictIsoTimestamp(e['created_at']) ?? null;
      const oldVal = safeParseJson(e['old_value']);
      const newVal = safeParseJson(e['new_value']);
      const fields: string[] = [];
      for (const f of EVENT_FIELDS) {
        if (Object.hasOwn(newVal, f) && JSON.stringify(oldVal[f]) !== JSON.stringify(newVal[f])) {
          fields.push(f);
        }
      }
      const screenedEv = screener.short(e['event_type']);
      const evType = screenedEv === null ? 'withheld' : (screenedEv ?? 'unknown');
      const event: WorkEvent = {
        type: evType,
        time: eventTime,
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

    const labels: Array<string | null> = sortLabelsCanonical(
      (Array.isArray(raw.labels) ? raw.labels : [])
        .map((l) => screener.short(l))
        .filter((l): l is string | null => l !== undefined),
    );

    details[raw.id] = {
      description: screener.prose(raw.description),
      acceptance_criteria: screener.prose(raw.acceptance_criteria),
      design: screener.prose(raw.design),
      notes: screener.prose(raw.notes),
      close_reason: screener.prose(raw.close_reason),
      assignee: screener.short(raw.assignee),
      created_by: screener.short(raw.created_by),
      started: parseStrictIsoTimestamp(raw.started_at),
      labels,
      comments,
      events,
    };
  }

  // `items` inherits canonical `compareText(a.id, b.id)` order directly from `admitRawBeadsIssues` (S-06).
  const reasons = [...(options.partialReasons ?? [])];
  if (rejectedIdCount > 0) {
    reasons.push(`${rejectedIdCount} item(s) excluded fail-closed because their ID failed content screening.`);
  }
  if (conflictingDuplicateCount > 0) {
    reasons.push(`${conflictingDuplicateCount} conflicting duplicate item ID(s) detected (deterministic tie-break retained).`);
  } else if (duplicateIdCount > 0) {
    reasons.push(`${duplicateIdCount} duplicate item ID(s) dropped.`);
  }
  if (malformedRowCount > 0) {
    reasons.push(`${malformedRowCount} malformed tracker row(s) skipped.`);
  }
  if (malformedDepCount > 0) {
    reasons.push(`${malformedDepCount} malformed dependency entry/entries skipped.`);
  }
  if (unsupportedBlockingDepCount > 0) {
    reasons.push(`${unsupportedBlockingDepCount} conditional-blocks/waits-for dependency link(s) not modeled in this snapshot; blocking dependency coverage is partial.`);
  }
  if (conflictingParentCount > 0) {
    reasons.push(`${conflictingParentCount} item(s) had conflicting parent-child links (parent omitted).`);
  }
  if (selfParentCount > 0) {
    reasons.push(`${selfParentCount} self-referential parent-child link(s) skipped.`);
  }
  if (unresolvedParentCount > 0) {
    reasons.push(`${unresolvedParentCount} parent-child link(s) referenced parent IDs outside the loaded population.`);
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
  // Separate item-census completeness (`populationComplete`) from dependency completeness (`dependenciesCollected`, R1-07).
  const populationComplete =
    countVerified && rejectedIdCount === 0 && duplicateIdCount === 0 && malformedRowCount === 0;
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
    // Parent-child hierarchy issues are disclosed via trackerStatus/trackerReason; blocking completeness tracks blocking edges (R1-07 / Claude #3 / ASR-08).
    dependenciesCollected: malformedDepCount === 0 && unsupportedBlockingDepCount === 0,
    items,
    details,
    unresolvedRequiresCount,
    historyCollected,
    ...(historySkippedReason ? { historySkippedReason } : {}),
  };
}

export interface HistoryBatchFetchResult {
  commentsById: Map<string, Array<Record<string, unknown>>>;
  eventsById: Map<string, Array<Record<string, unknown>>>;
  historyErrors: number;
  historyCapped: boolean;
  budgetExceeded: boolean;
  bytesBudgetExceeded: boolean;
}

/**
 * Deterministic ordered-batch history fetcher (R5-06):
 * fetches fixed-size batches of issues sorted by `issue.id` concurrently without shared mutable counters,
 * then admits complete per-issue `(comments, events)` units strictly in sorted `issue.id` order against
 * `maxHistoryBytes` and `maxHistoryMs`, halting before scheduling later batches once the ordered frontier stops.
 */
export async function collectHistoryOrderedBatches(
  issues: readonly RawBeadsIssue[],
  options: {
    concurrency: number;
    maxHistoryMs: number;
    maxHistoryBytes: number;
    cutoffIso?: string;
    /** Optional monotonic clock hook for deterministic deadline verification (R3-05). */
    now?: () => number;
    fetchComments: (issueId: string, timeoutMs: number) => Promise<{ parsed: unknown; byteLength: number }>;
    fetchEvents: (issueId: string, timeoutMs: number) => Promise<{ parsed: unknown; byteLength: number }>;
  },
): Promise<HistoryBatchFetchResult> {
  const safeIssues = [...issues].sort((a, b) => compareText(a.id, b.id));
  const batchSize = Math.max(1, Math.min(8, options.concurrency));
  const clock = options.now ?? Date.now;
  const deadline = clock() + options.maxHistoryMs;
  const commentsById = new Map<string, Array<Record<string, unknown>>>();
  const eventsById = new Map<string, Array<Record<string, unknown>>>();
  let admittedBytes = 0;
  let historyErrors = 0;
  let historyCapped = false;
  let budgetExceeded = false;
  let bytesBudgetExceeded = false;

  for (let start = 0; start < safeIssues.length; start += batchSize) {
    if (admittedBytes >= options.maxHistoryBytes) {
      bytesBudgetExceeded = true;
      break;
    }
    if (deadline - clock() <= 0) {
      budgetExceeded = true;
      break;
    }
    const batch = safeIssues.slice(start, start + batchSize);
    const units = await Promise.all(
      batch.map(async (issue) => {
        let comments: Array<Record<string, unknown>> | undefined;
        let events: Array<Record<string, unknown>> | undefined;
        let bytes = 0;
        let errors = 0;
        let capped = false;
        let timedOut = false;

        // Real `bd list --json` always emits integer `comment_count: 0` when empty; only skip fetching when count is explicitly 0 (R3-06).
        const hasValidCommentCount =
          typeof issue.comment_count === 'number' &&
          Number.isInteger(issue.comment_count) &&
          issue.comment_count >= 0;
        if (!hasValidCommentCount && issue.comment_count !== undefined) {
          errors++;
        }
        const shouldFetchComments = !hasValidCommentCount || issue.comment_count! > 0;
        if (shouldFetchComments) {
          const remComment = deadline - clock();
          if (remComment <= 0) {
            return { id: issue.id, comments: undefined, events: undefined, bytes, errors: 0, capped: false, timedOut: true };
          }
          try {
            const { parsed: c, byteLength } = await options.fetchComments(issue.id, Math.min(10_000, remComment));
            bytes += byteLength;
            if (Array.isArray(c)) {
              const kept = keepNewestRows(c, MAX_HISTORY_ENTRIES_PER_ITEM, 'comment', options.cutoffIso);
              if (kept.capped) capped = true;
              if (kept.malformed > 0) errors += kept.malformed;
              // Cross-check reported comment_count when valid and not capped (R1-06 / R3-06).
              if (hasValidCommentCount && !kept.capped && c.length < issue.comment_count!) errors++;
              comments = kept.kept;
            } else {
              errors++;
            }
          } catch (err) {
            const e = err as NodeJS.ErrnoException & { killed?: boolean };
            if (e?.killed || e?.code === 'ETIMEDOUT' || clock() > deadline) {
              return { id: issue.id, comments: undefined, events: undefined, bytes, errors: 0, capped: false, timedOut: true };
            }
            errors++;
          }
          // Enforce budget after response & normalization so late successful responses cannot escape the deadline (R3-05).
          if (clock() > deadline) {
            return { id: issue.id, comments: undefined, events: undefined, bytes, errors: 0, capped: false, timedOut: true };
          }
        }

        const remHistory = deadline - clock();
        if (remHistory <= 0) {
          timedOut = true;
          return { id: issue.id, comments: undefined, events: undefined, bytes, errors: 0, capped: false, timedOut };
        }
        try {
          const { parsed: h, byteLength } = await options.fetchEvents(issue.id, Math.min(10_000, remHistory));
          bytes += byteLength;
          if (Array.isArray(h)) {
            const kept = keepNewestRows(h, MAX_HISTORY_ENTRIES_PER_ITEM, 'event', options.cutoffIso);
            // `bd history --events --limit 501` caps raw rows before cutoffIso runs; raw >500 means older rows may have been truncated (Claude Low #1).
            if (kept.capped || h.length > MAX_HISTORY_ENTRIES_PER_ITEM) capped = true;
            if (kept.malformed > 0) errors += kept.malformed;
            events = kept.kept;
          } else {
            errors++;
          }
        } catch (err) {
          const e = err as NodeJS.ErrnoException & { killed?: boolean };
          if (e?.killed || e?.code === 'ETIMEDOUT' || clock() > deadline) {
            return { id: issue.id, comments: undefined, events: undefined, bytes, errors: 0, capped: false, timedOut: true };
          }
          errors++;
        }
        if (clock() > deadline) {
          return { id: issue.id, comments: undefined, events: undefined, bytes, errors: 0, capped: false, timedOut: true };
        }

        return { id: issue.id, comments, events, bytes, errors, capped, timedOut };
      }),
    );

    let stop = false;
    for (const unit of units) {
      if (unit.timedOut) {
        budgetExceeded = true;
        stop = true;
        break;
      }
      if (unit.bytes > 0 && admittedBytes + unit.bytes > options.maxHistoryBytes) {
        bytesBudgetExceeded = true;
        stop = true;
        break;
      }
      historyErrors += unit.errors;
      if (unit.capped) historyCapped = true;
      admittedBytes += unit.bytes;
      if (unit.comments) commentsById.set(unit.id, unit.comments);
      if (unit.events) eventsById.set(unit.id, unit.events);
    }
    if (stop) break;
  }

  return { commentsById, eventsById, historyErrors, historyCapped, budgetExceeded, bytesBudgetExceeded };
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
        cutoffIso: options.asOfIso && isStrictIsoTimestamp(options.asOfIso) ? options.asOfIso : undefined,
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

  let normalizedHistory: Pick<HistoryBatchFetchResult, 'commentsById' | 'eventsById'> | undefined;
  const withHistory = options?.withHistory !== false;
  const maxHistoryItems = options?.maxHistoryItems ?? 500;
  const maxHistoryMs = options?.maxHistoryMs ?? 25_000;
  const concurrency = Math.max(1, Math.min(8, options?.concurrency ?? 6));

  let historyCollected = false;
  let historySkippedReason: HistorySkippedReason | undefined;

  const cutoffIso = options?.asOfIso && isStrictIsoTimestamp(options.asOfIso) ? options.asOfIso : undefined;

  if (!withHistory) {
    historySkippedReason = 'flag';
  } else if (preAdmitted.admitted.length > maxHistoryItems) {
    historySkippedReason = 'item-limit';
  } else {
    const fetched = await collectHistoryOrderedBatches(preAdmitted.admitted, {
      concurrency,
      maxHistoryMs,
      maxHistoryBytes: MAX_HISTORY_BYTES,
      cutoffIso,
      fetchComments: (issueId, timeoutMs) => runBd(repoPath, ['comments', '--', issueId], timeoutMs, 4 * 1024 * 1024),
      fetchEvents: (issueId, timeoutMs) =>
        runBd(repoPath, ['history', '--events', '--limit', String(MAX_HISTORY_ENTRIES_PER_ITEM + 1), '--', issueId], timeoutMs, 4 * 1024 * 1024),
    });
    normalizedHistory = { commentsById: fetched.commentsById, eventsById: fetched.eventsById };

    if (fetched.historyErrors > 0 || fetched.budgetExceeded || fetched.bytesBudgetExceeded || fetched.historyCapped) {
      historyCollected = false;
      historySkippedReason = 'partial-error';
      if (fetched.budgetExceeded) {
        partialReasons.push(`Per-item history exceeded ${Math.round(maxHistoryMs / 1000)}s budget; history is partial.`);
      }
      if (fetched.bytesBudgetExceeded) {
        partialReasons.push(`Per-item history exceeded ${Math.round(MAX_HISTORY_BYTES / (1024 * 1024))} MiB aggregate byte budget; history is partial.`);
      }
      if (fetched.historyErrors > 0) {
        partialReasons.push(`${fetched.historyErrors} per-item history/comment read(s) failed or returned invalid data; history is partial.`);
      }
      if (fetched.historyCapped) {
        partialReasons.push(`Per-item history/comments capped at newest ${MAX_HISTORY_ENTRIES_PER_ITEM} entries per item.`);
      }
    } else {
      historyCollected = true;
    }
  }

  return normalizeBeadsIssues(all, readyIds, screener, {
    tracker: 'beads',
    repoUrl: options?.repoUrl,
    normalizedHistory,
    cutoffIso,
    historyCollected,
    historySkippedReason,
    partialReasons,
    reportedCount,
    preAdmitted,
  });
}
