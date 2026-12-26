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

const GH_NUM_MENTION_RE = /(?<![a-zA-Z0-9_])#([1-9][0-9]*)(?![0-9])/g;
const TOKEN_SPLIT_RE = /[\s()[\]{},;:"'<>`]+/;

export interface GitHeadInfo {
  sha: string;
  repoUrl?: string;
  isGitRepo: boolean;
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
 * Reads sanitized origin remote even on unborn HEAD (0 commits).
 */
export async function inspectGitHead(repoPath: string, screener?: Screener): Promise<GitHeadInfo> {
  const real = resolveRealPath(repoPath);
  let isGitRepo = false;
  try {
    const top = (await runGit(repoPath, ['rev-parse', '--show-toplevel'])).trim();
    if (top && resolveRealPath(top) === real) {
      isGitRepo = true;
    }
  } catch {
    try {
      const gitDir = (await runGit(repoPath, ['rev-parse', '--absolute-git-dir'])).trim();
      if (gitDir && resolveRealPath(gitDir) === real) isGitRepo = true;
    } catch {
      isGitRepo = false;
    }
  }
  if (!isGitRepo) {
    return { sha: '', isGitRepo: false, headReason: 'Target path is not a Git repository root.' };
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
  let headReason: string | undefined;
  try {
    const rev = (await runGit(repoPath, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'])).trim();
    if (/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(rev)) {
      sha = rev;
    } else {
      headReason = 'Git HEAD does not resolve to a commit (repository may have no commits yet).';
    }
  } catch {
    headReason = 'Git HEAD does not resolve to a commit (repository may have no commits yet).';
  }
  return { sha, repoUrl, isGitRepo: true, headReason };
}

/**
 * Match exact work item IDs in a commit subject via token lookup against the known ID set
 * (handles multi-hyphen, dotted, and mixed-case IDs cleanly without brittle regex prefixes).
 */
export function matchSubjectItemIds(
  subject: string,
  itemIds: ReadonlySet<string>,
  lowerToId: ReadonlyMap<string, string | null>,
  matchHashNumbers: boolean,
): Set<string> {
  const matched = new Set<string>();
  if (itemIds.size === 0) return matched;

  for (const rawTok of subject.split(TOKEN_SPLIT_RE)) {
    if (!rawTok) continue;
    const tok = rawTok.replace(/^[#]+/, '').replace(/[.!?]+$/, '');
    if (!tok) continue;
    if (itemIds.has(tok)) {
      matched.add(tok);
      continue;
    }
    const ci = lowerToId.get(tok.toLowerCase());
    if (ci) matched.add(ci);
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

  if (!head.isGitRepo) {
    return {
      sha: '',
      gitStatus: 'absent',
      gitReason: head.headReason ?? 'Target path is not a Git repository root.',
      totalCommitsScanned: 0,
      refsByItemId: new Map(),
      gitrefs: {},
      recentCommits: [],
    };
  }
  if (!head.sha) {
    return {
      sha: '',
      repoUrl: head.repoUrl,
      gitStatus: 'absent',
      gitReason: head.headReason ?? 'Git HEAD has no commits.',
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
    return {
      sha: head.sha,
      repoUrl: head.repoUrl,
      gitStatus: 'unreadable',
      gitReason: `git log failed (${err instanceof Error ? err.message.split('\n')[0] : 'error'}).`,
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

    if (recentCommits.length < captureRecentCount) {
      recentCommits.push({ sha: hash, time: isoTime, subject: screener.short(subjectRaw) });
    }

    if (itemIds.size === 0) continue;
    const matchedIds = matchSubjectItemIds(subjectRaw, itemIds, lowerToId, matchHashNumbers);
    if (matchedIds.size === 0) continue;

    for (const id of matchedIds) {
      const arr = refsByItemId.get(id) ?? [];
      arr.push(hash);
      refsByItemId.set(id, arr);
    }
    if (!gitrefs[hash]) {
      gitrefs[hash] = {
        time: isoTime,
        subject: screener.short(subjectRaw),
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
