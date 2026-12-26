import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { WorkDetail, WorkEvent, WorkItem } from '../core/types.js';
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
}

export interface GitHubCollectionResult {
  tracker: 'github' | 'fixture';
  idPrefixes: string[];
  items: WorkItem[];
  details: Record<string, WorkDetail>;
  lost: string[];
  reconstructedItems: number;
  historyCollected: boolean;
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

function inferPriority(labels: string[]): number {
  const lower = labels.map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(p0|p1|priority[:/ -]?high|critical|urgent)\b/.test(l))) return 1;
  if (lower.some((l) => /\b(p3|priority[:/ -]?low)\b/.test(l))) return 3;
  if (lower.some((l) => /\b(p4|backlog)\b/.test(l))) return 4;
  return 2;
}

function inferIssueKind(labels: string[]): string {
  const lower = labels.map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(epic|track|initiative)\b/.test(l))) return 'epic';
  if (lower.some((l) => /\b(decision|rfc|adr|design-decision)\b/.test(l))) return 'decision';
  if (lower.some((l) => /\b(bug|defect|regression)\b/.test(l))) return 'bug';
  if (lower.some((l) => /\b(feature|enhancement)\b/.test(l))) return 'feature';
  return 'task';
}

function inferIssueStatus(state: string | undefined, labels: string[]): string {
  if ((state ?? '').toUpperCase() === 'CLOSED') return 'closed';
  const lower = labels.map((l) => l.toLowerCase());
  if (lower.some((l) => /\b(blocked|on[- ]hold|waiting)\b/.test(l))) return 'blocked';
  if (lower.some((l) => /\b(in[- ]progress|wip)\b/.test(l))) return 'in_progress';
  if (lower.some((l) => /\b(deferred|wontfix|later)\b/.test(l))) return 'deferred';
  return 'open';
}

export function normalizeGitHubItems(
  rawIssues: RawGitHubIssue[],
  rawPrs: RawGitHubPr[],
  screener: Screener,
  options: { tracker: 'github' | 'fixture'; repoUrl?: string },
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
    const labelRaw = rawLabelNames(raw.labels);
    const created = toIso(raw.createdAt) ?? new Date(0).toISOString();
    const stateUp = (raw.state ?? 'OPEN').toUpperCase();
    const status = isPr
      ? stateUp === 'MERGED' || stateUp === 'CLOSED'
        ? 'closed'
        : raw.isDraft
          ? 'proposed'
          : 'review'
      : inferIssueStatus(raw.state, labelRaw);
    const closed = status === 'closed'
      ? (toIso(raw.mergedAt) ?? toIso(raw.closedAt) ?? toIso(raw.updatedAt) ?? created)
      : undefined;
    const kind = isPr ? 'pr' : inferIssueKind(labelRaw);
    const priority = inferPriority(labelRaw);
    const assignee = raw.assignees?.[0] ? screener.short(actorLogin(raw.assignees[0])) : undefined;
    const createdBy = screener.short(actorLogin(raw.author));
    const screenedLabels = labelRaw.map((l) => screener.short(l));

    const events: WorkEvent[] = [{ type: 'created', time: created, actor: createdBy }];
    if (closed) {
      events.push({ type: 'closed', time: closed });
    }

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
      kind,
      status,
      priority,
      created,
      ...(closed ? { closed } : {}),
      ready: status === 'open',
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

  items.sort((a, b) => a.id.localeCompare(b.id));
  const idPrefixes = [
    ...(items.some((i) => i.id.startsWith('gh-')) ? ['gh-'] : []),
    ...(items.some((i) => i.id.startsWith('pr-')) ? ['pr-'] : []),
  ];
  return {
    tracker: options.tracker,
    idPrefixes,
    items,
    details,
    lost: [],
    reconstructedItems: 0,
    historyCollected: false,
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
    });
  }
  const slug = parseGitHubSlug(repoUrl);
  if (!slug) return null;

  const maxIssues = options?.maxIssues ?? 1000;
  const maxPrs = options?.maxPrs ?? 500;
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
  });
}
