import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  compareText,
  type HistorySkippedReason,
  type SourceStatus,
  type WorkDetail,
  type WorkEvent,
  type WorkItem,
} from '../core/types.js';
import type { Screener } from './screen.js';

const execFileAsync = promisify(execFile);

const GH_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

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
}

export interface GitHubCollectionResult {
  tracker: 'github' | 'fixture';
  trackerStatus: SourceStatus;
  trackerReason?: string;
  populationComplete: boolean;
  idPrefixes: string[];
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

function toIso(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw) return undefined;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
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

/** Derive priority ONLY from admitted (already SEC-5 screened) labels; return null when unspecified (VIS-2). */
function inferPriority(admittedLabels: string[]): number | null {
  const lower = admittedLabels.map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(p0|sev0|priority[:/ -]?critical|critical)\b/.test(l))) return 0;
  if (lower.some((l) => /\b(p1|priority[:/ -]?high|urgent)\b/.test(l))) return 1;
  if (lower.some((l) => /\b(p2|priority[:/ -]?medium)\b/.test(l))) return 2;
  if (lower.some((l) => /\b(p3|priority[:/ -]?low)\b/.test(l))) return 3;
  if (lower.some((l) => /\b(p4|backlog)\b/.test(l))) return 4;
  return null;
}

function inferIssueKind(admittedLabels: string[]): string {
  const lower = admittedLabels.map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(epic|track|initiative)\b/.test(l))) return 'epic';
  if (lower.some((l) => /\b(decision|rfc|adr|design-decision)\b/.test(l))) return 'decision';
  if (lower.some((l) => /\b(bug|defect|regression)\b/.test(l))) return 'bug';
  if (lower.some((l) => /\b(feature|enhancement)\b/.test(l))) return 'feature';
  return 'issue';
}

function inferIssueStatus(state: string | undefined, admittedLabels: string[]): string {
  const up = (state ?? '').toUpperCase();
  if (up === 'CLOSED') return 'closed';
  if (up && up !== 'OPEN') return 'unknown';
  const lower = admittedLabels.map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(blocked|on[- ]hold|waiting)\b/.test(l))) return 'blocked';
  if (lower.some((l) => /\b(in[- ]progress|wip)\b/.test(l))) return 'in_progress';
  if (lower.some((l) => /\b(deferred|wontfix|later)\b/.test(l))) return 'deferred';
  return 'open';
}

export function normalizeGitHubItems(
  rawIssues: RawGitHubIssue[],
  rawPrs: RawGitHubPr[],
  screener: Screener,
  options: { tracker: 'github' | 'fixture'; repoUrl?: string; maxIssues?: number; maxPrs?: number },
): GitHubCollectionResult {
  const items: WorkItem[] = [];
  const details: Record<string, WorkDetail> = {};
  const uriBase = options.repoUrl && /^https?:\/\//i.test(options.repoUrl) ? options.repoUrl : 'urn:trajectory:github';
  const seen = new Set<string>();

  const pushRecord = (raw: RawGitHubPr, isPr: boolean): void => {
    if (!Number.isInteger(raw.number) || raw.number < 1) return;
    const id = `${isPr ? 'pr' : 'gh'}-${raw.number}`;
    if (seen.has(id)) return;
    seen.add(id);

    const t = screener.title(raw.title);
    // Screen labels FIRST (SEC-5): withheld labels must never influence observable classification.
    const screenedLabels: Array<string | null> = rawLabelNames(raw.labels)
      .map((l) => screener.short(l))
      .filter((l): l is string | null => l !== undefined);
    const admittedLabels = screenedLabels.filter((l): l is string => typeof l === 'string' && l.length > 0);

    const created = toIso(raw.createdAt) ?? null;
    const stateRaw = screener.short(raw.state);
    const stateUp = typeof stateRaw === 'string' ? stateRaw.toUpperCase() : '';
    const status = isPr
      ? stateUp === 'MERGED' || stateUp === 'CLOSED'
        ? 'closed'
        : raw.isDraft
          ? 'proposed'
          : stateUp === 'OPEN' || !stateUp
            ? 'review'
            : 'unknown'
      : inferIssueStatus(typeof stateRaw === 'string' ? stateRaw : undefined, admittedLabels);
    const closed = status === 'closed'
      ? (toIso(raw.mergedAt) ?? toIso(raw.closedAt) ?? toIso(raw.updatedAt) ?? created ?? new Date(0).toISOString())
      : undefined;
    const kind = isPr ? 'pr' : inferIssueKind(admittedLabels);
    const priority = inferPriority(admittedLabels);
    const assignee = raw.assignees?.[0] ? screener.short(actorLogin(raw.assignees[0])) : undefined;
    const createdBy = screener.short(actorLogin(raw.author));

    const events: WorkEvent[] = [];
    if (created) events.push({ type: 'created', time: created, actor: createdBy });
    if (closed) events.push({ type: 'closed', time: closed });

    const closeReason = isPr && closed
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
      kind,
      nativeKind: isPr ? 'pr' : 'issue',
      status,
      trackerState: stateRaw,
      priority,
      created,
      ...(closed ? { closed } : {}),
      // GitHub issue lists do not carry structured blocking graphs -> readiness is Unknown (VIS-2).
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
      created_by: createdBy,
      labels: screenedLabels,
      comments: [],
      events,
    };
  };

  for (const issue of rawIssues) pushRecord(issue, false);
  for (const pr of rawPrs) pushRecord(pr, true);

  items.sort((a, b) => compareText(a.id, b.id));
  const idPrefixes = [
    ...(items.some((i) => i.id.startsWith('gh-')) ? ['gh-'] : []),
    ...(items.some((i) => i.id.startsWith('pr-')) ? ['pr-'] : []),
  ];

  const maxIssues = options.maxIssues ?? 5000;
  const maxPrs = options.maxPrs ?? 1000;
  const issuesCapped = rawIssues.length >= maxIssues;
  const prsCapped = rawPrs.length >= maxPrs;
  const truncated = issuesCapped || prsCapped;
  const capParts: string[] = [];
  if (issuesCapped) capParts.push(`issues hit limit (${maxIssues})`);
  if (prsCapped) capParts.push(`pull requests hit limit (${maxPrs})`);

  return {
    tracker: options.tracker,
    trackerStatus: truncated ? 'partial' : 'read',
    ...(truncated ? { trackerReason: `GitHub list may be truncated: ${capParts.join(' and ')}.` } : {}),
    populationComplete: !truncated,
    idPrefixes,
    items,
    details,
    unresolvedRequiresCount: 0,
    historyCollected: false,
    historySkippedReason: 'tracker-unsupported',
  };
}

async function runGhJson(args: string[]): Promise<unknown> {
  const { stdout } = await execFileAsync('gh', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 30_000,
    env: { ...process.env, GH_PROMPT_DISABLED: '1' },
  });
  return JSON.parse(stdout);
}

export async function collectGitHub(
  repoUrl: string | undefined,
  screener: Screener,
  options?: { fixture?: GitHubFixture; maxIssues?: number; maxPrs?: number },
): Promise<GitHubCollectionResult | null> {
  if (options?.fixture) {
    return normalizeGitHubItems(options.fixture.issues, options.fixture.prs ?? [], screener, {
      tracker: 'fixture',
      repoUrl,
      maxIssues: options.fixture.maxIssues ?? options.maxIssues,
      maxPrs: options.fixture.maxPrs ?? options.maxPrs,
    });
  }
  const slug = parseGitHubSlug(repoUrl);
  if (!slug) return null;

  const maxIssues = options?.maxIssues ?? 5000;
  const maxPrs = options?.maxPrs ?? 1000;
  const [rawIssues, rawPrs] = await Promise.all([
    runGhJson([
      'issue', 'list', '--repo', slug, '--state', 'all', '--limit', String(maxIssues),
      '--json', 'number,title,state,labels,assignees,author,body,createdAt,updatedAt,closedAt',
    ]),
    runGhJson([
      'pr', 'list', '--repo', slug, '--state', 'all', '--limit', String(maxPrs),
      '--json', 'number,title,state,isDraft,labels,assignees,author,body,createdAt,updatedAt,closedAt,mergedAt',
    ]),
  ]);

  if (!Array.isArray(rawIssues) || !Array.isArray(rawPrs)) {
    throw new Error('Unexpected gh output: expected JSON arrays for issues and pull requests');
  }
  return normalizeGitHubItems(rawIssues as RawGitHubIssue[], rawPrs as RawGitHubPr[], screener, {
    tracker: 'github',
    repoUrl,
    maxIssues,
    maxPrs,
  });
}
