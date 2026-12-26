/**
 * Canonical data model for @syzygy/trajectory-core (schema trajectory-snapshot/v1).
 *
 * Pure types: zero runtime dependencies, zero host/repo assumptions.
 * Preserves the epistemic distinction between observed, missing, and withheld values (VIS-2, SEC-5).
 */

export const TRAJECTORY_SCHEMA = 'trajectory-snapshot/v1' as const;
export const SITE_CONTRACT_VERSION = 1 as const;

export type EpistemicLabel = 'observed' | 'inferred' | 'unknown';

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
  /** Screened display title. If source title was withheld, titleWithheld=true and name='Title withheld'. */
  name: string;
  titleWithheld?: boolean;
  /** Tracker issue kind (e.g., task, feature, bug, decision, epic). */
  kind: string;
  /** Raw tracker status (e.g., open, in_progress, blocked, deferred, closed). */
  status: string;
  /** Numeric priority (1 = highest). */
  priority: number;
  created: string;
  closed?: string;
  defer?: string;
  due?: string;
  /** Whether the tracker marks the item ready to start. */
  ready: boolean;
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
  /** Optional source tracker identifier (default: 'beads'). */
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
  labels: Array<ScreenedText>;
  comments: WorkComment[];
  events: WorkEvent[];
}

export interface GitRef {
  time: string;
  subject?: ScreenedText;
  /** True when the commit is an ancestor of (or equal to) snapshot.sha. */
  inRevision?: boolean;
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
  /** Public or local repository locator (credentials stripped). */
  repoUrl?: string;
  /** Detected issue ID prefix(es), e.g., ["ont-"] or ["syzygy-"]. */
  idPrefixes: string[];
  /** Tracker source name (e.g., "beads", "git-only", "fixture"). */
  tracker: string;
}

export interface CoverageSummary {
  totalCommitsScanned: number;
  commitsMatchingItems: number;
  totalItems: number;
  withheldFields: number;
  withheldTitles: number;
  reconstructedItems: number;
  missingHistoryItems: number;
  /** False when per-item history/comments were skipped (e.g., --no-history or >maxHistoryItems). */
  historyCollected?: boolean;
  /** Whether actual effort or linked AI usage evidence exists in this capture. */
  effortReported: boolean;
  usageReported: boolean;
}

export interface RecentCommit {
  sha: string;
  time: string;
  subject?: ScreenedText;
}

export interface TrajectorySnapshot {
  schema: typeof TRAJECTORY_SCHEMA;
  project: TrajectoryProject;
  /** Pinned Git HEAD SHA (40 hex chars when Git is present, empty string otherwise). */
  sha: string;
  /** ISO-8601 UTC capture timestamp. */
  at: string;
  /** Optional prior capture timestamp for Change review window math. */
  previous?: string;
  /** Optional prior capture Git SHA. */
  priorHead?: string;
  /** Deterministic content digest (SHA-256 hex) over canonical snapshot data. */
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
  /** Optional bounded recent screened commits (populated for git-only context without inventing work items). */
  recentCommits?: RecentCommit[];
  /** IDs whose state could not be reconstructed as of `at`. */
  lost: string[];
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
  /** Primary gate/constraint ID to jump to in Dependency lab. */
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
  status: 'read' | 'absent' | 'withheld';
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
    state: 'proposed' | 'planned' | 'ready' | 'active' | 'blocked' | 'review' | 'deferred' | 'closed';
    trackerState: string;
    kind: string;
    priority: number;
    createdAt: string;
    closedAt: string | 'unknown';
    inRevision: boolean | 'unknown';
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
  disagreements: Array<{ topic: string; details: string; sources: string[] }>;
  unknowns: Array<{ topic: string; reason: string }>;
}
