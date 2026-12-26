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

/** Deterministic, locale-independent UTF-16 code-unit comparator (VIS-7). */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Sort key for nullable priorities (smaller number = higher priority; null sorts last). */
export function prioritySortKey(priority: number | null): number {
  return typeof priority === 'number' && Number.isFinite(priority) ? priority : 999;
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
  time: string;
  actor?: ScreenedText;
  fields?: string[];
  from?: ScreenedText;
  to?: ScreenedText;
  related?: string;
}

export interface WorkComment {
  actor?: ScreenedText;
  time: string;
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
  /** Display issue kind (e.g., task, feature, bug, decision, epic, pr, unknown). */
  kind: string;
  /** Durable tracker kind for stable identity across relabeling (e.g., 'issue' or 'pr' on GitHub). */
  nativeKind?: string;
  /** Normalized status (open, in_progress, blocked, review, proposed, deferred, closed, unknown). */
  status: string;
  /** Tracker's own screened status string, when present. */
  trackerState?: ScreenedText;
  /** Numeric priority (0/1 = highest), or null when the tracker supplies no priority. */
  priority: number | null;
  /** ISO-8601 UTC creation timestamp, or null when missing at source. */
  created: string | null;
  closed?: string;
  defer?: string;
  due?: string;
  /** Whether the tracker marks the item ready to start, or null when readiness is unknown. */
  ready: boolean | null;
  /** Optional parent epic/item ID (hierarchy, distinct from blocking dependency). */
  parent?: string;
  /** Direct blocking prerequisite IDs (this item waits on each ID in requires). */
  requires: string[];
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
  name: string;
  /** Public or local repository locator (credentials stripped and SEC-5 screened). */
  repoUrl?: string;
  /** Detected issue ID prefix(es), e.g., ["ont-"] or ["syzygy-"]. */
  idPrefixes: string[];
  /** Tracker source name (beads, github, git-only, fixture). */
  tracker: string;
}

export interface CoverageSummary {
  trackerStatus: SourceStatus;
  trackerReason?: string;
  /** True only when the tracker was read completely without truncation or failure. */
  populationComplete: boolean;
  gitStatus: 'read' | 'partial' | 'absent' | 'unreadable';
  gitReason?: string;
  totalCommitsScanned: number;
  /** Number of distinct Git commits whose subject matched at least one work item ID. */
  commitsMatchingItems: number;
  /** Number of work items referenced by at least one scanned Git commit. */
  itemsWithCommits: number;
  totalItems: number;
  withheldFields: number;
  withheldTitles: number;
  /** Recorded blocking links whose target ID was outside the loaded item set. */
  unresolvedRequiresCount: number;
  /** True only when per-item history/comments were collected cleanly without skip or error. */
  historyCollected: boolean;
  historySkippedReason?: HistorySkippedReason;
}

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
  /** Closed item IDs supporting this proposal. */
  was: string[];
  /** Open/active item IDs to pursue. */
  next: string[];
  /** Related decisions/blockers to watch. */
  risk: string[];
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
  tool?: string;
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

export interface SiteContractEntity {
  id: string;
  title: string;
  label: EpistemicLabel;
  reason?: string;
  sources: string[];
  facts: {
    state: 'proposed' | 'planned' | 'ready' | 'active' | 'blocked' | 'review' | 'deferred' | 'closed' | 'unknown';
    trackerState: string;
    kind: string;
    priority: number | 'unknown';
    opened: string;
    closed: string;
    inRevision: 'yes' | 'no' | 'none yet' | 'unknown';
    commitMentions: number;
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
