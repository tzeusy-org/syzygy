/**
 * Canonical data model for @syzygy/trajectory-core (schema trajectory-snapshot/v1).
 *
 * Pure types: zero runtime dependencies, zero host/repo assumptions.
 * Preserves the epistemic distinction between observed, missing, and withheld values (VIS-2, SEC-5).
 */

export const TRAJECTORY_SCHEMA = 'trajectory-snapshot/v1' as const;
export const SITE_CONTRACT_VERSION = 1 as const;

export type EpistemicLabel = 'observed' | 'inferred' | 'unknown';
export type SourceStatus = 'read' | 'partial' | 'absent' | 'unreadable' | 'withheld' | 'not-attempted';
export type HistorySkippedReason = 'flag' | 'item-limit' | 'tracker-unsupported' | 'partial-error';

export const HISTORY_SKIPPED_REASONS: ReadonlySet<HistorySkippedReason> = new Set<HistorySkippedReason>([
  'flag',
  'item-limit',
  'tracker-unsupported',
  'partial-error',
]);

/** Deterministic, locale-independent UTF-16 code-unit comparator (VIS-7). */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Sort key for nullable priorities (smaller number = higher priority; null sorts strictly last after 0..9999). */
export function prioritySortKey(priority: number | null): number {
  return typeof priority === 'number' && Number.isFinite(priority) ? priority : Number.POSITIVE_INFINITY;
}

/** Single authoritative predicate for unavailable tracker coverage across CLI, exporters, and browser UI. */
export function isTrackerUnavailable(status: SourceStatus): boolean {
  return status === 'absent' || status === 'unreadable' || status === 'not-attempted' || status === 'withheld';
}

/** Single authoritative predicate for unavailable/unreadable Git history across CLI and benchmarks (R3-18). */
export function isGitUnavailable(status: CoverageSummary['gitStatus']): boolean {
  return status === 'absent' || status === 'unreadable';
}

export type DependencyCoverageState = 'complete' | 'partial' | 'unsupported' | 'unavailable';

/** Explicit presentation state for blocking dependency coverage across core, exporters, and browser UI. */
export function dependencyCoverageState(
  tracker: string,
  coverage: Pick<CoverageSummary, 'trackerStatus' | 'populationComplete' | 'dependenciesCollected'>,
): DependencyCoverageState {
  if (isTrackerUnavailable(coverage.trackerStatus)) return 'unavailable';
  if (coverage.dependenciesCollected) {
    return coverage.populationComplete ? 'complete' : 'partial';
  }
  return tracker === 'beads' ? 'partial' : 'unsupported';
}

/** Recognized normalized WorkItem status values; unrecognized tracker states normalize to `'unknown'` while retaining raw `trackerState` (R5-06). */
export const NORMALIZED_WORK_STATUSES: ReadonlySet<string> = new Set([
  'open',
  'in_progress',
  'blocked',
  'review',
  'proposed',
  'deferred',
  'closed',
  'unknown',
]);

export function normalizeWorkStatus(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return 'unknown';
  const lower = raw.trim().toLowerCase();
  return NORMALIZED_WORK_STATUSES.has(lower) ? lower : 'unknown';
}

/** True when a work item's status is unknown or outside the recognized normalized status vocabulary (ASR-05). */
export function isUnknownStatus(item: Pick<WorkItem, 'status'>): boolean {
  return normalizeWorkStatus(item.status) === 'unknown';
}

/**
 * Operational confirmed-open predicate: excludes closed, deferred, and unknown/unrecognized-status items.
 * Note: site-contract.md §Gaps defines Open work as "Any state but closed and deferred";
 * callers exporting or summarizing open counts disclose unknown-status items explicitly alongside confirmed open counts (VIS-2 / R5-15 / ASR-05).
 */
export function isOpenWork(item: Pick<WorkItem, 'closed' | 'status'>): boolean {
  if (item.closed) return false;
  const s = normalizeWorkStatus(item.status);
  return s !== 'closed' && s !== 'deferred' && s !== 'unknown';
}

/**
 * Deterministic canonicalization of unordered dictionary entries whose keys normalize/fold (VIS-7 / ASR-04 / Neon F-4 / S-3):
 * groups by `normKey`, orders keys canonically, resolves colliding entries independently of JS property insertion order,
 * and reports the count of normalized keys whose colliding values differed.
 */
export function canonicalizeKeyedEntries<V>(
  entries: ReadonlyArray<{ rawKey: string; normKey: string; value: V }>,
  serializeValue: (v: V) => string = (v) => JSON.stringify(v),
): { map: Record<string, V>; collisionCount: number } {
  const buckets = new Map<string, Array<{ rawKey: string; value: V; serialized: string }>>();
  for (const e of entries) {
    const arr = buckets.get(e.normKey) ?? [];
    arr.push({ rawKey: e.rawKey, value: e.value, serialized: serializeValue(e.value) });
    buckets.set(e.normKey, arr);
  }
  const map: Record<string, V> = {};
  let collisionCount = 0;
  for (const normKey of [...buckets.keys()].sort(compareText)) {
    const bucket = buckets.get(normKey)!.sort(
      (a, b) => compareText(a.rawKey, b.rawKey) || compareText(a.serialized, b.serialized),
    );
    const distinctVals = new Set(bucket.map((b) => b.serialized));
    if (distinctVals.size > 1) collisionCount++;
    map[normKey] = bucket[0]!.value;
  }
  return { map, collisionCount };
}

/** Truncate to at most `maxUnits` UTF-16 code units without splitting a trailing high surrogate (Neon F-08 / R5-16). */
export function sliceCodeUnitsSafe(text: string, maxUnits: number): string {
  if (text.length <= maxUnits) return text;
  if (maxUnits <= 0) return '';
  const code = text.charCodeAt(maxUnits - 1);
  return code >= 0xd800 && code <= 0xdbff ? text.slice(0, maxUnits - 1) : text.slice(0, maxUnits);
}

/** Translate legacy internal screening terminology at presentation boundaries without mutating stored snapshot data (Claude R3-5 / R4 / Codex R3-07 / R4-06). */
export function formatScreeningReason(reason: string | undefined): string | undefined {
  return reason ? reason.replace(/\bSEC-5 screening\b/g, 'content screening') : reason;
}

const STRICT_ISO_TS_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/;

interface ParsedStrictIso {
  iso: string;
  utcMs: number;
  subMsNanos: number;
}

/** Shared canonical UTC ISO-8601 formatter preserving non-zero sub-millisecond digits (R3-04 / S-05). */
function formatCanonicalUtcIso(utcMs: number, subMsNanos: number): string | undefined {
  const utc = new Date(utcMs);
  if (!Number.isFinite(utc.getTime())) return undefined;
  const baseIso = utc.toISOString();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(baseIso)) return undefined;
  const subMsSuffix = subMsNanos > 0 ? String(subMsNanos).padStart(6, '0').replace(/0+$/, '') : '';
  return subMsSuffix ? `${baseIso.slice(0, -1)}${subMsSuffix}Z` : baseIso;
}

function parseStrictIsoInternal(raw: unknown): ParsedStrictIso | undefined {
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 40) return undefined;
  const m = STRICT_ISO_TS_RE.exec(raw);
  if (!m) return undefined;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const fracRaw = m[7] ?? '';
  const fracMs = fracRaw ? Number(fracRaw.slice(0, 3).padEnd(3, '0')) : 0;
  const subMsNanos = fracRaw.length > 3 ? Number(fracRaw.slice(3, 9).padEnd(6, '0')) : 0;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return undefined;
  }
  const wall = new Date(0);
  wall.setUTCFullYear(year, month - 1, day);
  wall.setUTCHours(hour, minute, second, fracMs);
  if (
    !Number.isFinite(wall.getTime()) ||
    wall.getUTCFullYear() !== year ||
    wall.getUTCMonth() !== month - 1 ||
    wall.getUTCDate() !== day ||
    wall.getUTCHours() !== hour ||
    wall.getUTCMinutes() !== minute ||
    wall.getUTCSeconds() !== second ||
    wall.getUTCMilliseconds() !== fracMs
  ) {
    return undefined;
  }
  let offsetMs = 0;
  if (m[8] !== 'Z') {
    const tzH = Number(m[10]);
    const tzM = Number(m[11]);
    if (tzH > 23 || tzM > 59) return undefined;
    const sign = m[9] === '+' ? 1 : -1;
    offsetMs = sign * (tzH * 60 + tzM) * 60_000;
  }
  const utcMs = wall.getTime() - offsetMs;
  const iso = formatCanonicalUtcIso(utcMs, subMsNanos);
  if (!iso) return undefined;
  return { iso, utcMs, subMsNanos };
}

/**
 * Parse an explicit ISO-8601 timestamp with required timezone (`Z` or `±HH:MM`),
 * reject calendar rollovers (e.g. `2026-02-30T00:00:00Z`), and normalize to
 * canonical UTC (`YYYY-MM-DDTHH:MM:SS.sssZ`, preserving non-zero sub-millisecond digits up to nanoseconds; R3-04).
 */
export function parseStrictIsoTimestamp(raw: unknown): string | undefined {
  return parseStrictIsoInternal(raw)?.iso;
}

export function isStrictIsoTimestamp(raw: unknown): raw is string {
  return parseStrictIsoInternal(raw) !== undefined;
}

/** Compare two strict ISO-8601 timestamps preserving full nanosecond precision (R1-12 / R3-04). */
export function compareStrictIsoTimestamps(a: string, b: string): number {
  const pa = parseStrictIsoInternal(a);
  const pb = parseStrictIsoInternal(b);
  if (!pa || !pb) return compareText(a, b);
  if (pa.utcMs !== pb.utcMs) return pa.utcMs < pb.utcMs ? -1 : 1;
  if (pa.subMsNanos !== pb.subMsNanos) return pa.subMsNanos < pb.subMsNanos ? -1 : 1;
  return 0;
}

/** Deterministic recursive object-key canonicalizer (drops undefined keys, preserves array order; VIS-7 / R4-13). */
export function sortObjectKeysDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((v) => sortObjectKeysDeep(v)) as unknown as T;
  }
  const rec = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(rec).sort(compareText)) {
    const v = rec[k];
    if (v !== undefined) {
      out[k] = sortObjectKeysDeep(v);
    }
  }
  return out as T;
}

/**
 * Subtract `days` UTC days from a strict ISO-8601 timestamp while preserving exact sub-millisecond fractional digits (R4-10 / S-05).
 */
export function subtractDaysStrictIso(raw: string, days: number): string | undefined {
  const parsed = parseStrictIsoInternal(raw);
  if (!parsed || !Number.isFinite(days)) return undefined;
  return formatCanonicalUtcIso(parsed.utcMs - days * 86_400_000, parsed.subMsNanos);
}

/**
 * Canonical commit-reference ordering shared across collection, admission, digesting, and rendering (R3-01 / Claude Med #1):
 * deduplicates SHAs and sorts newest-first by commit timestamp, tie-broken lexically by SHA ascending.
 */
export function sortCommitRefsCanonical(
  refs: readonly string[],
  gitrefs: Readonly<Record<string, Pick<GitRef, 'time'>>>,
): string[] {
  return [...new Set(refs)].sort((a, b) => {
    const ta = Object.hasOwn(gitrefs, a) ? gitrefs[a]?.time : undefined;
    const tb = Object.hasOwn(gitrefs, b) ? gitrefs[b]?.time : undefined;
    if (ta && tb) {
      const cmp = compareStrictIsoTimestamps(tb, ta);
      if (cmp !== 0) return cmp;
    } else if (ta || tb) {
      return ta ? -1 : 1;
    }
    return compareText(a, b);
  });
}

/**
 * Tri-state screened string:
 * - string (non-empty): observed and admitted by SEC-5 screening
 * - undefined / '': not recorded at the source (missing)
 * - null: present at the source but withheld by SEC-5 screening
 */
export type ScreenedText = string | null | undefined;

export interface WorkEvent {
  type: string;
  time: string | null;
  actor?: ScreenedText;
  fields?: string[];
  from?: ScreenedText;
  to?: ScreenedText;
  related?: string;
}

export interface WorkComment {
  actor?: ScreenedText;
  time: string | null;
  text?: ScreenedText;
}

export interface WorkItem {
  id: string;
  /** Stable entity IRI or URI identifier (unique within snapshot). */
  uri: string;
  /** Screened display title. If withheld: titleWithheld=true; if missing: titleMissing=true. */
  name: string;
  titleWithheld?: boolean;
  titleMissing?: boolean;
  /** Display issue kind (e.g., task, feature, bug, decision, epic, pr, issue, unknown). */
  kind: string;
  /** True when kind was inferred from labels rather than a structured issue type field. */
  kindInferred?: boolean;
  /** Durable tracker kind for stable Profile 0.2 identity across relabeling (e.g., 'beads-item', 'issue', 'pr'). */
  nativeKind?: string;
  /** Normalized status (open, in_progress, blocked, review, proposed, deferred, closed, unknown). */
  status: string;
  /** True when status was inferred from labels or draft state rather than a structured tracker state. */
  statusInferred?: boolean;
  /** Tracker's own screened status string, when present. */
  trackerState?: ScreenedText;
  /** Numeric priority (0/1 = highest, <= 9999), or null when the tracker supplies no priority. */
  priority: number | null;
  /** True when priority was inferred from labels rather than a structured priority field. */
  priorityInferred?: boolean;
  /** ISO-8601 UTC creation timestamp, or null when missing at source. */
  created: string | null;
  /** ISO-8601 UTC last-updated timestamp, when supplied by the tracker. */
  updated?: string;
  /** ISO-8601 UTC closure timestamp, when supplied by the tracker (undefined when closed date is unknown). */
  closed?: string;
  defer?: string;
  due?: string;
  /** Whether the tracker marks the item ready to start, or null when readiness is unknown. */
  ready: boolean | null;
  /** Optional parent epic/item ID (hierarchy, distinct from blocking dependency). */
  parent?: string;
  /** Direct blocking prerequisite IDs (this item waits on each ID in requires). */
  requires: string[];
  /** Count of recorded blocking links on this item whose target was outside the loaded population. */
  unresolvedRequires?: number;
  /** Index into snapshot.areas[]. */
  area: number;
  /** Git commit SHAs whose subject mentions this item ID. */
  refs: string[];
  /** Status in the optional previous comparison snapshot, if present. */
  old?: string;
  /** Source tracker identifier (beads, github, git-only, fixture). */
  tracker?: string;
}

export interface WorkDetail {
  description?: ScreenedText;
  acceptance_criteria?: ScreenedText;
  design?: ScreenedText;
  notes?: ScreenedText;
  close_reason?: ScreenedText;
  assignee?: ScreenedText;
  /** Structured canonical assignees when a tracker supports multiple assignees (admitted strings sorted, withheld nulls last). */
  assignees?: Array<string | null>;
  created_by?: ScreenedText;
  started?: string;
  /** Admitted label strings or null for SEC-5 withheld labels (never undefined). */
  labels: Array<string | null>;
  comments: WorkComment[];
  events: WorkEvent[];
}

export interface GitRef {
  time: string;
  subject?: ScreenedText;
  /** True when the commit is an ancestor of (or equal to) snapshot.sha. */
  inRevision?: boolean;
}

export interface RecentCommit {
  sha: string;
  time: string;
  subject?: ScreenedText;
}

export interface AreaRule {
  /** Display name for the workstream area. */
  name: string;
  /** Optional exact epic ID prefixes (without child suffix, e.g., "ont-vuk7"). */
  epics?: string[];
  /** Optional label matches (exact, case-insensitive). */
  labels?: string[];
  /** Optional title regex pattern (case-insensitive). */
  pattern?: string;
}

export interface TrajectoryProject {
  /** Stable SHA-256 hex project identity (derived from repoUrl or canonical repo root + tracker). */
  id?: string;
  name: string;
  /** Public or local repository locator (credentials stripped and SEC-5 screened). */
  repoUrl?: string;
  /** Tracker source name (beads, github, git-only, fixture). */
  tracker: string;
}

export interface CoverageSummary {
  trackerStatus: SourceStatus;
  trackerReason?: string;
  /** True only when the tracker was read completely without truncation, drops, or failure. */
  populationComplete: boolean;
  /** True when the tracker adapter collects structured blocking dependency edges (e.g. Beads). */
  dependenciesCollected: boolean;
  gitStatus: 'read' | 'partial' | 'absent' | 'unreadable';
  gitReason?: string;
  totalCommitsScanned: number;
  /** Number of distinct Git commits whose admitted subject matched at least one work item ID. */
  commitsMatchingItems: number;
  /** Number of work items referenced by at least one scanned admitted Git commit. */
  itemsWithCommits: number;
  /** Number of scanned commits matching an item ID whose subject was withheld by SEC-5 screening. */
  withheldCommitSubjects?: number;
  totalItems: number;
  withheldFields: number;
  withheldTitles: number;
  /** Recorded blocking links whose target ID was outside the loaded item set. */
  unresolvedRequiresCount: number;
  /** True only when per-item history/comments were collected cleanly without skip or error. */
  historyCollected: boolean;
  historySkippedReason?: HistorySkippedReason;
}

export type PriorUnfinishedBasis = 'confirmed-live-v2';

export interface TrajectorySnapshot {
  schema: typeof TRAJECTORY_SCHEMA;
  project: TrajectoryProject;
  /** Pinned Git HEAD SHA (40/64 hex chars when Git is present, empty string otherwise). */
  sha: string;
  /** ISO-8601 UTC capture timestamp. */
  at: string;
  /** Optional prior capture timestamp for Change review window math. */
  previous?: string;
  /** Optional prior capture Git SHA. */
  priorHead?: string;
  /** Total unfinished items recorded in the prior comparison snapshot, for honest queue flow math. */
  priorUnfinishedCount?: number;
  /** Semantics version for `priorUnfinishedCount` (`'confirmed-live-v2'` excludes unknown-status records, Codex R2-03). */
  priorUnfinishedBasis?: PriorUnfinishedBasis;
  /** Deterministic content digest (SHA-256 hex) over current repo + tracker content (independent of --since). */
  digest?: string;
  /** Ordered list of workstream area names referenced by item.area. */
  areas: string[];
  /** Label explaining how areas were assigned. */
  areaSource: 'overlay' | 'auto-derived';
  /** Work items ordered deterministically by ID. */
  items: WorkItem[];
  /** Screened detail records keyed by WorkItem.id. */
  details: Record<string, WorkDetail>;
  /** Screened commit subject info keyed by commit SHA. */
  gitrefs: Record<string, GitRef>;
  /** Bounded recent screened commits (populated when tracker is absent/unreadable). */
  recentCommits?: RecentCommit[];
  coverage: CoverageSummary;
}

export interface BetProposal {
  title: string;
  why: string;
  goal: string;
  epic?: string;
  area?: number;
  /** Closed item IDs supporting this proposal (sample up to 3 for auto bets). */
  was: string[];
  /** Open/active item IDs to pursue (sample up to 3 for auto bets). */
  next: string[];
  /** Related decisions/blockers to watch (sample up to 3 for auto bets). */
  risk: string[];
  /** Core-computed candidate counts (and optional truncation totals for auto-derived sample columns). */
  counts?: {
    closed: number;
    open: number;
    active: number;
    blocked: number;
    deferred?: number;
    unknown?: number;
    nonClosedWas?: number;
    colTotals?: { was?: number; next?: number; risk?: number };
  };
  /** Primary gate/constraint ID to jump to in Dependency lab (or inspect in modal). */
  focus: string;
  test: string;
  cost: string;
  /** 'editorial' = hand/agent authored; 'auto' = deterministically derived from active epics/blockers. */
  origin: 'editorial' | 'auto';
}

export interface GuidanceEntry {
  title: string;
  ask: string;
  after: string;
}

export interface CapabilityRule {
  /** Regex matching a capability token in item titles (e.g., "\\bC[0-9]{2}\\b"). */
  pattern: string;
  /** Optional map of matched token -> human label (e.g., { "C09": "Public API" }). */
  names: Record<string, string>;
}

export interface SyntheticUsageCall {
  kind: 'model' | 'tool';
  model?: string;
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  tool?: string | null;
  outcome?: string;
}

export interface SyntheticUsageReport {
  label: string;
  note: string;
  rates: Record<string, [number, number, number, number]>;
  events: SyntheticUsageCall[];
}

export interface EditorialOverlay {
  /** Optional project display name override. */
  projectName?: string;
  /** Optional custom workstream area rules (first match wins). */
  areas?: AreaRule[];
  /** Optional hand-authored Next bets proposals. */
  bets?: Omit<BetProposal, 'origin'>[];
  /** Optional per-item guidance keyed by exact item ID or unprefixed suffix. */
  guidance?: Record<string, GuidanceEntry>;
  /** Optional capability grouping rule for Change review. */
  capability?: CapabilityRule;
  /** Optional explicit synthetic usage report for demonstration. */
  syntheticUsage?: SyntheticUsageReport;
}

export interface FeedbackNote {
  request: string;
  id: string;
  intent: 'Question' | 'Suggestion' | 'Concern' | 'Context';
  text: string;
  at: string;
}

export interface SiteContractSource {
  id: string;
  locator: string;
  status: SourceStatus;
  readAt?: string;
  reason?: string;
}

export type InferredFact<T> = { value: T; label: 'inferred'; sources: string[] };
export type SiteContractState = 'proposed' | 'planned' | 'ready' | 'active' | 'blocked' | 'review' | 'deferred' | 'closed' | 'unknown';

export interface SiteContractEntity {
  id: string;
  title: string;
  label: EpistemicLabel;
  reason?: string;
  sources: string[];
  facts: {
    state: SiteContractState | InferredFact<SiteContractState>;
    trackerState: string;
    reason: string;
    waitsOn: string;
    kind: string | InferredFact<string>;
    priority: number | 'unknown' | InferredFact<number>;
    opened: string;
    changed: string;
    closed: string;
    inRevision: 'yes' | 'no' | 'none yet' | 'unknown';
    commitMentions: number | 'unknown';
    cost: 'unknown';
    verified: 'unknown';
    titleWithheld?: boolean;
  };
}

export interface SiteContractLink {
  from: string;
  relation: 'requires' | 'serves' | 'touches';
  to: string;
  label: EpistemicLabel;
  sources: string[];
  why?: string;
}

export interface SiteContractRecord {
  contract: typeof SITE_CONTRACT_VERSION;
  surface: 'trajectory';
  revision: string | null;
  headline: {
    text: string;
    label: EpistemicLabel;
    sources: string[];
    reason?: string;
  };
  sources: SiteContractSource[];
  coverage: {
    shown: number;
    total: number | null;
    rule: string;
    leftOut: Array<{ what: string; why: string }>;
  };
  entities: SiteContractEntity[];
  links: SiteContractLink[];
  disagreements: Array<{ text: string; sources: string[] }>;
  unknowns: Array<{ question: string; reason: string }>;
}
