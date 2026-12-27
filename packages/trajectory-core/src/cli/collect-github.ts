import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  compareText,
  parseStrictIsoTimestamp,
  type HistorySkippedReason,
  type SourceStatus,
  type WorkDetail,
  type WorkEvent,
  type WorkItem,
} from '../core/types.js';
import { resolveTrustedExecutable, sanitizedTrustedPath } from './paths.js';
import { deepCanonicalKey, MAX_SHORT_TEXT_LEN, sortLabelsCanonical, type Screener } from './screen.js';

const execFileAsync = promisify(execFile);

const GH_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;
const NEGATED_LABEL_RE =
  /\b(?:not|non|no)\s*[-:/]?\s*(?:blocked|on[- ]hold|waiting|critical|high|medium|low|urgent|p[0-4]|sev0|in[- ]progress|wip|deferred|wontfix|later|backlog|bug|feature|epic|decision)\b|\bunblocked\b/i;

export interface RawGitHubActor {
  login?: string;
}

export interface RawGitHubLabel {
  name?: string;
}

export interface RawGitHubIssue {
  number: number;
  title?: string;
  state?: string;
  labels?: Array<RawGitHubLabel | string>;
  assignees?: Array<RawGitHubActor | string>;
  author?: RawGitHubActor | string | null;
  body?: string;
  createdAt?: string;
  updatedAt?: string;
  closedAt?: string | null;
}

export interface RawGitHubPr extends RawGitHubIssue {
  isDraft?: boolean;
  mergedAt?: string | null;
}

export interface GitHubFixture {
  issues: RawGitHubIssue[];
  prs?: RawGitHubPr[];
  maxIssues?: number;
  maxPrs?: number;
  reportedIssueCount?: number | null;
  reportedPrCount?: number | null;
}

export interface GitHubCollectionResult {
  tracker: 'github' | 'fixture';
  trackerStatus: SourceStatus;
  trackerReason?: string;
  populationComplete: boolean;
  dependenciesCollected: boolean;
  items: WorkItem[];
  details: Record<string, WorkDetail>;
  unresolvedRequiresCount: number;
  historyCollected: boolean;
  historySkippedReason: HistorySkippedReason;
}

export function parseGitHubSlug(repoUrl?: string): string | undefined {
  if (!repoUrl) return undefined;
  try {
    const parsed = new URL(repoUrl);
    if (parsed.hostname.toLowerCase() !== 'github.com') return undefined;
    const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '').split('/');
    if (parts.length !== 2) return undefined;
    const slug = `${parts[0]}/${parts[1]}`;
    return GH_SLUG_RE.test(slug) ? slug : undefined;
  } catch {
    return undefined;
  }
}

function actorLogin(raw: RawGitHubActor | string | null | undefined): string | undefined {
  if (typeof raw === 'string') return raw;
  if (raw && typeof raw === 'object' && typeof raw.login === 'string') return raw.login;
  return undefined;
}

function rawLabelNames(labels: Array<RawGitHubLabel | string> | undefined): string[] {
  if (!Array.isArray(labels)) return [];
  const out: string[] = [];
  for (const entry of labels) {
    const name = typeof entry === 'string' ? entry : entry?.name;
    if (typeof name === 'string' && name.trim()) out.push(name.trim());
  }
  return out;
}

/** Derive priority ONLY from non-negated admitted labels; return null when unspecified (VIS-2). */
function inferPriority(admittedLabels: string[]): number | null {
  const lower = admittedLabels.filter((l) => !NEGATED_LABEL_RE.test(l)).map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(p0|sev0|priority[:/ -]?critical|critical)\b/.test(l))) return 0;
  if (lower.some((l) => /\b(p1|priority[:/ -]?high|urgent)\b/.test(l))) return 1;
  if (lower.some((l) => /\b(p2|priority[:/ -]?medium)\b/.test(l))) return 2;
  if (lower.some((l) => /\b(p3|priority[:/ -]?low)\b/.test(l))) return 3;
  if (lower.some((l) => /\b(p4|backlog)\b/.test(l))) return 4;
  return null;
}

function inferIssueKind(admittedLabels: string[]): { kind: string; inferred: boolean } {
  const lower = admittedLabels.filter((l) => !NEGATED_LABEL_RE.test(l)).map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(epic|track|initiative)\b/.test(l))) return { kind: 'epic', inferred: true };
  if (lower.some((l) => /\b(decision|rfc|adr|design-decision)\b/.test(l))) return { kind: 'decision', inferred: true };
  if (lower.some((l) => /\b(bug|defect|regression)\b/.test(l))) return { kind: 'bug', inferred: true };
  if (lower.some((l) => /\b(feature|enhancement)\b/.test(l))) return { kind: 'feature', inferred: true };
  return { kind: 'issue', inferred: false };
}

function inferIssueStatus(stateRaw: string | null | undefined, admittedLabels: string[]): { status: string; inferred: boolean } {
  if (typeof stateRaw !== 'string' || !stateRaw.trim()) return { status: 'unknown', inferred: false };
  const up = stateRaw.toUpperCase();
  if (up === 'CLOSED') return { status: 'closed', inferred: false };
  if (up !== 'OPEN') return { status: 'unknown', inferred: false };
  const lower = admittedLabels.filter((l) => !NEGATED_LABEL_RE.test(l)).map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(blocked|on[- ]hold|waiting)\b/.test(l))) return { status: 'blocked', inferred: true };
  if (lower.some((l) => /\b(in[- ]progress|wip)\b/.test(l))) return { status: 'in_progress', inferred: true };
  if (lower.some((l) => /\b(deferred|wontfix|later)\b/.test(l))) return { status: 'deferred', inferred: true };
  return { status: 'open', inferred: false };
}

const GITHUB_UNORDERED_ARRAY_KEYS = new Set(['labels', 'assignees']);

export function normalizeGitHubItems(
  rawIssues: RawGitHubIssue[],
  rawPrs: RawGitHubPr[],
  screener: Screener,
  options: {
    tracker: 'github' | 'fixture';
    repoUrl?: string;
    maxIssues?: number;
    maxPrs?: number;
    reportedIssueCount?: number | null;
    reportedPrCount?: number | null;
  },
): GitHubCollectionResult {
  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};
  const uriBase = options.repoUrl && /^https?:\/\//i.test(options.repoUrl) ? options.repoUrl : 'urn:trajectory:github';
  let malformedCount = 0;
  let duplicateCount = 0;
  let conflictingDuplicateCount = 0;

  // Store first row directly; compute deep canonical tie-break keys lazily ONLY when duplicate numbers collide (R3-02 / S-02).
  const dedupeRows = (rows: readonly RawGitHubPr[], isPr: boolean): RawGitHubPr[] => {
    const byNum = new Map<number, RawGitHubPr[]>();
    for (const raw of rows) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Number.isInteger(raw.number) || raw.number < 1) {
        malformedCount++;
        continue;
      }
      const list = byNum.get(raw.number);
      if (!list) {
        byNum.set(raw.number, [raw]);
      } else {
        duplicateCount++;
        list.push(raw);
      }
    }
    const winners: RawGitHubPr[] = [];
    for (const num of [...byNum.keys()].sort((a, b) => a - b)) {
      const list = byNum.get(num)!;
      if (list.length === 1) {
        winners.push(list[0]!);
        continue;
      }
      const keyed = list.map((raw) => ({ raw, key: deepCanonicalKey(raw, GITHUB_UNORDERED_ARRAY_KEYS) }));
      const uniqueKeys = new Set(keyed.map((k) => k.key));
      if (uniqueKeys.size > 1) conflictingDuplicateCount++;
      keyed.sort((a, b) => compareText(a.key, b.key));
      winners.push(keyed[0]!.raw);
    }
    void isPr;
    return winners;
  };

  const pushRecord = (raw: RawGitHubPr, isPr: boolean): void => {
    const id = `${isPr ? 'pr' : 'gh'}-${raw.number}`;

    const t = screener.title(raw.title);
    const screenedLabels: Array<string | null> = sortLabelsCanonical(
      rawLabelNames(raw.labels)
        .map((l) => screener.short(l))
        .filter((l): l is string | null => l !== undefined),
    );
    const admittedLabels = screenedLabels.filter((l): l is string => typeof l === 'string' && l.length > 0);

    const created = parseStrictIsoTimestamp(raw.createdAt) ?? null;
    const updated = parseStrictIsoTimestamp(raw.updatedAt);
    const stateRaw = screener.short(raw.state);
    const stateUp = typeof stateRaw === 'string' ? stateRaw.toUpperCase() : '';

    let status: string;
    let statusInferred = false;
    if (isPr) {
      if (stateRaw === null || stateRaw === undefined || !stateUp) {
        status = 'unknown';
      } else if (stateUp === 'MERGED' || stateUp === 'CLOSED') {
        status = 'closed';
      } else if (stateUp === 'OPEN') {
        if (raw.isDraft) {
          status = 'proposed';
          // Draft PR alone does not prove nobody accepted the work -> mark state as inferred (R3-12).
          statusInferred = true;
        } else {
          status = 'review';
        }
      } else {
        status = 'unknown';
      }
    } else {
      const derived = inferIssueStatus(stateRaw, admittedLabels);
      status = derived.status;
      statusInferred = derived.inferred;
    }

    const closed = status === 'closed'
      ? (parseStrictIsoTimestamp(raw.mergedAt) ?? parseStrictIsoTimestamp(raw.closedAt))
      : undefined;
    const kindRes = isPr ? { kind: 'pr', inferred: false } : inferIssueKind(admittedLabels);
    const priority = inferPriority(admittedLabels);
    // Screen all assignees canonically into a structured array for filtering (R2-14) AND a <=500-char display string (R2-F5).
    let assignee: string | null | undefined;
    let assignees: Array<string | null> | undefined;
    if (Array.isArray(raw.assignees) && raw.assignees.length > 0) {
      const admittedAssignees = new Set<string>();
      let withheldAssignees = 0;
      for (const a of raw.assignees) {
        const screenedA = screener.short(actorLogin(a));
        if (screenedA === null) withheldAssignees++;
        else if (typeof screenedA === 'string' && screenedA.length > 0) admittedAssignees.add(screenedA);
      }
      const sorted = [...admittedAssignees].sort(compareText);
      if (sorted.length > 0 || withheldAssignees > 0) {
        assignees = sortLabelsCanonical([...sorted, ...Array<null>(withheldAssignees).fill(null)]);
      }
      if (sorted.length > 0) {
        const formatSummary = (shown: string[], omitted: number): string => {
          const suffixParts: string[] = [];
          if (omitted > 0) suffixParts.push(`+${omitted} more`);
          if (withheldAssignees > 0) suffixParts.push(`+${withheldAssignees} withheld`);
          const suffix = suffixParts.length > 0 ? ` (${suffixParts.join(', ')})` : '';
          return `${shown.join(', ')}${suffix}`;
        };
        const shown: string[] = [];
        for (let idx = 0; idx < sorted.length; idx++) {
          const candidate = [...shown, sorted[idx]!];
          const remaining = sorted.length - candidate.length;
          if (formatSummary(candidate, remaining).length <= MAX_SHORT_TEXT_LEN) {
            shown.push(sorted[idx]!);
          } else {
            break;
          }
        }
        assignee =
          shown.length > 0
            ? formatSummary(shown, sorted.length - shown.length)
            : formatSummary([], sorted.length).trim();
      } else if (withheldAssignees > 0) {
        assignee = null;
      }
    }
    const createdBy = screener.short(actorLogin(raw.author));

    const events: WorkEvent[] = [];
    if (created) events.push({ type: 'created', time: created, actor: createdBy });
    if (closed) events.push({ type: 'closed', time: closed });

    const closeReason = isPr && status === 'closed'
      ? raw.mergedAt || stateUp === 'MERGED'
        ? 'Merged on GitHub (merge records tracker state, not independent verification).'
        : 'Closed on GitHub without merge.'
      : undefined;

    items.push({
      id,
      uri: uriBase.startsWith('http')
        ? `${uriBase}/${isPr ? 'pull' : 'issues'}/${raw.number}`
        : `${uriBase}/${id}`,
      name: t.name,
      ...(t.withheld ? { titleWithheld: true } : {}),
      ...(t.missing ? { titleMissing: true } : {}),
      kind: kindRes.kind,
      ...(kindRes.inferred ? { kindInferred: true } : {}),
      nativeKind: isPr ? 'pr' : 'issue',
      status,
      ...(statusInferred ? { statusInferred: true } : {}),
      trackerState: stateRaw,
      priority,
      ...(priority !== null ? { priorityInferred: true } : {}),
      created,
      ...(updated ? { updated } : {}),
      ...(closed ? { closed } : {}),
      ready: null,
      requires: [],
      area: 0,
      refs: [],
      tracker: options.tracker,
    });

    details[id] = {
      description: screener.prose(raw.body),
      close_reason: closeReason,
      assignee,
      ...(assignees ? { assignees } : {}),
      created_by: createdBy,
      labels: screenedLabels,
      comments: [],
      events,
    };
  };

  for (const issue of dedupeRows(rawIssues, false)) pushRecord(issue, false);
  for (const pr of dedupeRows(rawPrs, true)) pushRecord(pr, true);

  items.sort((a, b) => compareText(a.id, b.id));

  const maxIssues = options.maxIssues ?? 5000;
  const maxPrs = options.maxPrs ?? 1000;
  // Distinguish verified complete-at-limit from truncated when independent totals match returned count (R2-16).
  const issuesCapped =
    rawIssues.length >= maxIssues &&
    (typeof options.reportedIssueCount !== 'number' || options.reportedIssueCount > rawIssues.length);
  const prsCapped =
    rawPrs.length >= maxPrs &&
    (typeof options.reportedPrCount !== 'number' || options.reportedPrCount > rawPrs.length);
  const truncated = issuesCapped || prsCapped;
  const reasons: string[] = [];
  if (issuesCapped) reasons.push(`issues hit limit (${maxIssues})`);
  if (prsCapped) reasons.push(`pull requests hit limit (${maxPrs})`);
  if (malformedCount > 0) reasons.push(`${malformedCount} malformed row(s) skipped`);
  if (conflictingDuplicateCount > 0) {
    reasons.push(`${conflictingDuplicateCount} conflicting duplicate record(s) detected (deterministic tie-break retained)`);
  } else if (duplicateCount > 0) {
    reasons.push(`${duplicateCount} duplicate record(s) dropped`);
  }
  let countVerified = true;
  if (options.reportedIssueCount === null || options.reportedPrCount === null) {
    countVerified = false;
    reasons.push('independent GitHub totalCount query failed');
  } else {
    if (typeof options.reportedIssueCount === 'number' && options.reportedIssueCount !== rawIssues.length) {
      countVerified = false;
      reasons.push(`GitHub reported ${options.reportedIssueCount} issues vs ${rawIssues.length} returned`);
    }
    if (typeof options.reportedPrCount === 'number' && options.reportedPrCount !== rawPrs.length) {
      countVerified = false;
      reasons.push(`GitHub reported ${options.reportedPrCount} PRs vs ${rawPrs.length} returned`);
    }
  }
  const complete = !truncated && countVerified && malformedCount === 0 && duplicateCount === 0;

  return {
    tracker: options.tracker,
    trackerStatus: complete ? 'read' : 'partial',
    ...(reasons.length > 0 ? { trackerReason: `GitHub collection incomplete: ${reasons.join('; ')}.` } : {}),
    populationComplete: complete,
    dependenciesCollected: false,
    items,
    details,
    unresolvedRequiresCount: 0,
    historyCollected: false,
    historySkippedReason: 'tracker-unsupported',
  };
}

async function runGhJson(args: string[], repoPath: string): Promise<unknown> {
  // SEC-3: resolve `gh` from trusted absolute PATH outside target repo, supply sanitized PATH, and pin GH_HOST to github.com (R4-02 / Claude).
  const ghBin = resolveTrustedExecutable('gh', repoPath);
  const { stdout } = await execFileAsync(ghBin, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 60_000,
    env: { ...process.env, PATH: sanitizedTrustedPath(repoPath), GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1' },
  });
  return JSON.parse(stdout);
}

export async function collectGitHub(
  repoUrl: string | undefined,
  screener: Screener,
  options: { repoPath: string; fixture?: GitHubFixture; maxIssues?: number; maxPrs?: number },
): Promise<GitHubCollectionResult | null> {
  if (options.fixture) {
    return normalizeGitHubItems(options.fixture.issues, options.fixture.prs ?? [], screener, {
      tracker: 'fixture',
      repoUrl,
      maxIssues: options.fixture.maxIssues ?? options.maxIssues,
      maxPrs: options.fixture.maxPrs ?? options.maxPrs,
      reportedIssueCount: options.fixture.reportedIssueCount,
      reportedPrCount: options.fixture.reportedPrCount,
    });
  }
  const slug = parseGitHubSlug(repoUrl);
  if (!slug) return null;

  const [owner, name] = slug.split('/') as [string, string];
  const maxIssues = options.maxIssues ?? 5000;
  const maxPrs = options.maxPrs ?? 1000;
  const [rawIssues, rawPrs, countResult] = await Promise.all([
    runGhJson(
      [
        'issue', 'list', '--repo', slug, '--state', 'all', '--limit', String(maxIssues),
        '--json', 'number,title,state,labels,assignees,author,body,createdAt,updatedAt,closedAt',
      ],
      options.repoPath,
    ),
    runGhJson(
      [
        'pr', 'list', '--repo', slug, '--state', 'all', '--limit', String(maxPrs),
        '--json', 'number,title,state,isDraft,labels,assignees,author,body,createdAt,updatedAt,closedAt,mergedAt',
      ],
      options.repoPath,
    ),
    (async (): Promise<{ issues: number | null; prs: number | null }> => {
      try {
        const res = await runGhJson(
          [
            'api', 'graphql', '--hostname', 'github.com',
            '-f', 'query=query($o:String!,$n:String!){repository(owner:$o,name:$n){issues{totalCount} pullRequests{totalCount}}}',
            '-f', `o=${owner}`,
            '-f', `n=${name}`,
          ],
          options.repoPath,
        );
        const repoObj = (res as { data?: { repository?: { issues?: { totalCount?: unknown }; pullRequests?: { totalCount?: unknown } } } })?.data?.repository;
        const ic = repoObj?.issues?.totalCount;
        const pc = repoObj?.pullRequests?.totalCount;
        return {
          issues: typeof ic === 'number' && Number.isInteger(ic) && ic >= 0 ? ic : null,
          prs: typeof pc === 'number' && Number.isInteger(pc) && pc >= 0 ? pc : null,
        };
      } catch {
        return { issues: null, prs: null };
      }
    })(),
  ]);

  if (!Array.isArray(rawIssues) || !Array.isArray(rawPrs)) {
    throw new Error('Unexpected gh output: expected JSON arrays for issues and pull requests');
  }
  return normalizeGitHubItems(rawIssues as RawGitHubIssue[], rawPrs as RawGitHubPr[], screener, {
    tracker: 'github',
    repoUrl,
    maxIssues,
    maxPrs,
    reportedIssueCount: countResult.issues,
    reportedPrCount: countResult.prs,
  });
}
