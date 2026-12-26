import { execFile } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { GitRef, RecentCommit } from '../core/types.js';
import { resolveRealPath, sanitizeRepoUrl } from './paths.js';
import type { Screener } from './screen.js';

const execFileAsync = promisify(execFile);

/**
 * Isolated read-only Git flags matching apps/syzygy/src/explain/git-source.ts (SEC-3, SEC-4):
 * never run repo hooks, fsmonitor, signature verifiers, lazy fetches, replace refs, or transports.
 */
const SAFE_GIT_ARGS = [
  '--no-optional-locks',
  '--no-replace-objects',
  '-c', 'core.fsmonitor=false',
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'log.showSignature=false',
  '-c', 'protocol.allow=never',
  '-c', 'core.pager=cat',
] as const;

const GH_NUM_MENTION_RE = /(?<![A-Za-z0-9_])#([1-9][0-9]*)(?![A-Za-z0-9_])/g;
const TOKEN_SPLIT_RE = /[\s()[\]{},;"'<>`]+/;

export interface GitHeadInfo {
  sha: string;
  repoUrl?: string;
  isGitRepo: boolean;
  headStatus: 'read' | 'absent' | 'unreadable';
  headReason?: string;
}

export interface GitCollectionResult {
  sha: string;
  repoUrl?: string;
  gitStatus: 'read' | 'partial' | 'absent' | 'unreadable';
  gitReason?: string;
  totalCommitsScanned: number;
  refsByItemId: Map<string, string[]>;
  gitrefs: Record<string, GitRef>;
  recentCommits: RecentCommit[];
}

function safeGitEnv(repoPath: string): NodeJS.ProcessEnv {
  const real = resolveRealPath(repoPath);
  const inheritedPath = process.env['PATH'];
  return {
    ...(inheritedPath !== undefined ? { PATH: inheritedPath } : {}),
    LC_ALL: 'C',
    GIT_CEILING_DIRECTORIES: dirname(real),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_NO_LAZY_FETCH: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_REPLACE_OBJECTS: '1',
  };
}

function classifyGitError(err: unknown): { status: 'absent' | 'unreadable'; reason: string } {
  const e = err as NodeJS.ErrnoException & { stderr?: string; killed?: boolean };
  if (e?.code === 'ENOENT') {
    return { status: 'unreadable', reason: 'Git executable was not found on PATH.' };
  }
  if (e?.killed || e?.code === 'ETIMEDOUT') {
    return { status: 'unreadable', reason: 'Git command timed out.' };
  }
  const stderr = typeof e?.stderr === 'string' ? e.stderr : '';
  if (/dubious ownership/i.test(stderr)) {
    return { status: 'unreadable', reason: 'Git refused repository access due to dubious ownership.' };
  }
  if (/not a git repository/i.test(stderr)) {
    return { status: 'absent', reason: 'Target path is not a Git repository root.' };
  }
  if (/permission denied|cannot open|unable to read/i.test(stderr)) {
    return { status: 'unreadable', reason: 'Git repository could not be read due to filesystem permissions.' };
  }
  return { status: 'unreadable', reason: `Git inspection failed (${e?.code ?? 'error'}).` };
}

async function runGit(repoPath: string, args: string[], maxBuffer = 24 * 1024 * 1024): Promise<string> {
  const { stdout } = await execFileAsync('git', [...SAFE_GIT_ARGS, ...args], {
    cwd: resolve(repoPath),
    encoding: 'utf8',
    maxBuffer,
    timeout: 30_000,
    env: safeGitEnv(repoPath),
  });
  return stdout;
}

/**
 * Inspect Git repository identity and HEAD strictly at the named path (never climbing above it).
 * Distinguishes absent non-repos / unborn HEAD from unreadable Git failures (missing git, dubious ownership, EACCES).
 */
export async function inspectGitHead(repoPath: string, screener?: Screener): Promise<GitHeadInfo> {
  const real = resolveRealPath(repoPath);
  let isGitRepo = false;
  let failure: { status: 'absent' | 'unreadable'; reason: string } | undefined;

  try {
    const top = (await runGit(repoPath, ['rev-parse', '--show-toplevel'])).trim();
    if (top && resolveRealPath(top) === real) {
      isGitRepo = true;
    } else {
      failure = { status: 'absent', reason: 'Target path is not a Git repository root.' };
    }
  } catch (err) {
    const first = classifyGitError(err);
    if (first.status === 'unreadable') {
      return { sha: '', isGitRepo: false, headStatus: 'unreadable', headReason: first.reason };
    }
    try {
      const gitDir = (await runGit(repoPath, ['rev-parse', '--absolute-git-dir'])).trim();
      if (gitDir && resolveRealPath(gitDir) === real) {
        isGitRepo = true;
      } else {
        failure = { status: 'absent', reason: 'Target path is not a Git repository root.' };
      }
    } catch (err2) {
      failure = classifyGitError(err2);
    }
  }

  if (!isGitRepo) {
    return {
      sha: '',
      isGitRepo: false,
      headStatus: failure?.status ?? 'absent',
      headReason: failure?.reason ?? 'Target path is not a Git repository root.',
    };
  }

  let repoUrl: string | undefined;
  try {
    const rawOrigin = (await runGit(repoPath, ['remote', 'get-url', 'origin'])).trim();
    const cleaned = sanitizeRepoUrl(rawOrigin);
    if (cleaned) {
      const screened = screener ? screener.short(cleaned) : cleaned;
      repoUrl = typeof screened === 'string' ? screened : undefined;
    }
  } catch {
    repoUrl = undefined;
  }

  let sha = '';
  let headStatus: 'read' | 'absent' | 'unreadable' = 'read';
  let headReason: string | undefined;
  try {
    const rev = (await runGit(repoPath, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'])).trim();
    if (/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(rev)) {
      sha = rev;
    } else {
      headStatus = 'absent';
      headReason = 'Git HEAD does not resolve to a commit (repository may have no commits yet).';
    }
  } catch (err) {
    const e = err as NodeJS.ErrnoException & { stderr?: string };
    const stderr = typeof e?.stderr === 'string' ? e.stderr : '';
    if (e?.code === 'ENOENT' || /dubious ownership|permission denied|fatal: bad object/i.test(stderr)) {
      headStatus = 'unreadable';
      headReason = classifyGitError(err).reason;
    } else {
      headStatus = 'absent';
      headReason = 'Git HEAD does not resolve to a commit (repository may have no commits yet).';
    }
  }
  return { sha, repoUrl, isGitRepo: true, headStatus, headReason };
}

/**
 * Match work item IDs in a commit subject via token lookup against the known ID set.
 * Checks whole tokens first (preserving colon/slash-bearing IDs like `ns:123`), then checks
 * segments split around `/` and `:` (matching branch merges like `Merge feat/syz-12` and `a-1/a-2`).
 */
export function matchSubjectItemIds(
  subject: string,
  itemIds: ReadonlySet<string>,
  lowerToId: ReadonlyMap<string, string | null>,
  matchHashNumbers: boolean,
): Set<string> {
  const matched = new Set<string>();
  if (itemIds.size === 0) return matched;

  const tryCandidate = (raw: string): boolean => {
    const tok = raw.replace(/^[#]+/, '').replace(/[.:!?]+$/, '');
    if (!tok) return false;
    if (itemIds.has(tok)) {
      matched.add(tok);
      return true;
    }
    const ci = lowerToId.get(tok.toLowerCase());
    if (ci) {
      matched.add(ci);
      return true;
    }
    return false;
  };

  for (const rawTok of subject.split(TOKEN_SPLIT_RE)) {
    if (!rawTok) continue;
    if (tryCandidate(rawTok)) continue;
    if (rawTok.includes('/') || rawTok.includes(':')) {
      for (const part of rawTok.split(/[/:]+/)) {
        if (part) tryCandidate(part);
      }
    }
  }

  if (matchHashNumbers) {
    GH_NUM_MENTION_RE.lastIndex = 0;
    for (const m of subject.matchAll(GH_NUM_MENTION_RE)) {
      const num = m[1];
      if (!num) continue;
      if (itemIds.has(`pr-${num}`)) matched.add(`pr-${num}`);
      if (itemIds.has(`gh-${num}`)) matched.add(`gh-${num}`);
    }
  }
  return matched;
}

export async function collectGit(
  repoPath: string,
  itemIds: ReadonlySet<string>,
  screener: Screener,
  options?: { maxCommits?: number; matchHashNumbers?: boolean; captureRecentCount?: number; head?: GitHeadInfo },
): Promise<GitCollectionResult> {
  const maxCommits = options?.maxCommits ?? 10_000;
  const captureRecentCount = options?.captureRecentCount ?? 0;
  const head = options?.head ?? (await inspectGitHead(repoPath, screener));

  if (!head.isGitRepo || !head.sha) {
    return {
      sha: '',
      ...(head.repoUrl ? { repoUrl: head.repoUrl } : {}),
      gitStatus: head.headStatus === 'unreadable' ? 'unreadable' : 'absent',
      gitReason: head.headReason ?? 'Git history is unavailable.',
      totalCommitsScanned: 0,
      refsByItemId: new Map(),
      gitrefs: {},
      recentCommits: [],
    };
  }

  // Case-insensitive lookup map for unambiguous IDs (null marks collision -> exact match only).
  const lowerToId = new Map<string, string | null>();
  for (const id of itemIds) {
    const low = id.toLowerCase();
    lowerToId.set(low, lowerToId.has(low) ? null : id);
  }

  const refsByItemId = new Map<string, string[]>();
  const gitrefs: Record<string, GitRef> = {};
  const recentCommits: RecentCommit[] = [];
  const matchHashNumbers = options?.matchHashNumbers === true;

  let rawLog = '';
  try {
    // Request maxCommits + 1 so we detect whether history exceeded the scan cap honestly.
    rawLog = await runGit(repoPath, ['log', '-n', String(maxCommits + 1), '--format=%H%x09%cI%x09%s', head.sha]);
  } catch (err) {
    const classified = classifyGitError(err);
    return {
      sha: head.sha,
      repoUrl: head.repoUrl,
      gitStatus: 'unreadable',
      gitReason: classified.reason,
      totalCommitsScanned: 0,
      refsByItemId,
      gitrefs,
      recentCommits,
    };
  }

  const allLines = rawLog.split('\n').filter(Boolean);
  const truncated = allLines.length > maxCommits;
  const lines = truncated ? allLines.slice(0, maxCommits) : allLines;

  for (const line of lines) {
    const firstTab = line.indexOf('\t');
    const secondTab = firstTab >= 0 ? line.indexOf('\t', firstTab + 1) : -1;
    if (firstTab < 0 || secondTab < 0) continue;
    const hash = line.slice(0, firstTab);
    const timeRaw = line.slice(firstTab + 1, secondTab);
    const subjectRaw = line.slice(secondTab + 1);
    const parsedTime = Date.parse(timeRaw);
    const isoTime = Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : timeRaw;

    let screenedSubject: string | null | undefined;
    let subjectScreened = false;
    const getScreenedSubject = (): string | null | undefined => {
      if (!subjectScreened) {
        screenedSubject = screener.short(subjectRaw);
        subjectScreened = true;
      }
      return screenedSubject;
    };

    if (recentCommits.length < captureRecentCount) {
      recentCommits.push({ sha: hash, time: isoTime, subject: getScreenedSubject() });
    }

    if (itemIds.size === 0) continue;
    // Pre-check candidate tokens cheaply, then screen BEFORE admitting any item association (SEC-5).
    const candidateIds = matchSubjectItemIds(subjectRaw, itemIds, lowerToId, matchHashNumbers);
    if (candidateIds.size === 0) continue;

    const admittedSubject = getScreenedSubject();
    if (typeof admittedSubject !== 'string') continue;
    const matchedIds = matchSubjectItemIds(admittedSubject, itemIds, lowerToId, matchHashNumbers);
    if (matchedIds.size === 0) continue;

    for (const id of matchedIds) {
      const arr = refsByItemId.get(id) ?? [];
      arr.push(hash);
      refsByItemId.set(id, arr);
    }
    if (!gitrefs[hash]) {
      gitrefs[hash] = {
        time: isoTime,
        subject: admittedSubject,
        inRevision: true,
      };
    }
  }

  return {
    sha: head.sha,
    repoUrl: head.repoUrl,
    gitStatus: truncated ? 'partial' : 'read',
    ...(truncated ? { gitReason: `Commit scan capped at ${maxCommits} commits (--max-commits).` } : {}),
    totalCommitsScanned: lines.length,
    refsByItemId,
    gitrefs,
    recentCommits,
  };
}
