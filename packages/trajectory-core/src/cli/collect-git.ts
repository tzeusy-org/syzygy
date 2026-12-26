import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GitRef, RecentCommit } from '../core/types.js';
import { sanitizeRepoUrl } from './paths.js';
import type { Screener } from './screen.js';

const execFileAsync = promisify(execFile);

/** Read-only Git flags: never run repo hooks, fsmonitor, signature verifiers, or pagers (SEC-3, SEC-4). */
const SAFE_GIT_ARGS = [
  '--no-optional-locks',
  '-c', 'core.fsmonitor=false',
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'log.showSignature=false',
  '-c', 'core.pager=cat',
] as const;

const GH_NUM_MENTION_RE = /(?<![a-zA-Z0-9_])#([1-9][0-9]*)(?![0-9])/g;

export interface GitHeadInfo {
  sha: string;
  repoUrl?: string;
}

export interface GitCollectionResult {
  sha: string;
  repoUrl?: string;
  totalCommitsScanned: number;
  refsByItemId: Map<string, string[]>;
  gitrefs: Record<string, GitRef>;
  recentCommits: RecentCommit[];
}

async function runGit(repoPath: string, args: string[], maxBuffer = 24 * 1024 * 1024): Promise<string> {
  const { stdout } = await execFileAsync('git', [...SAFE_GIT_ARGS, ...args], {
    cwd: repoPath,
    encoding: 'utf8',
    maxBuffer,
    timeout: 30_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout;
}

/** Read Git HEAD SHA and sanitized origin remote URL without scanning full history. */
export async function inspectGitHead(repoPath: string): Promise<GitHeadInfo> {
  let sha = '';
  try {
    sha = (await runGit(repoPath, ['rev-parse', 'HEAD'])).trim();
  } catch {
    return { sha: '' };
  }
  let repoUrl: string | undefined;
  try {
    const rawOrigin = (await runGit(repoPath, ['remote', 'get-url', 'origin'])).trim();
    repoUrl = sanitizeRepoUrl(rawOrigin);
  } catch {
    repoUrl = undefined;
  }
  return { sha, repoUrl };
}

export function buildIdMentionRegex(prefixes: string[]): RegExp | null {
  const clean = [...new Set(prefixes.filter((p) => /^[a-z0-9_-]+-$/i.test(p)))];
  if (clean.length === 0) return null;
  const escaped = clean.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return new RegExp(`(?<![a-zA-Z0-9-])(?:${escaped})[a-z0-9]+(?:\\.[0-9]+)*(?![a-zA-Z0-9-]|\\.[0-9])`, 'g');
}

export async function collectGit(
  repoPath: string,
  itemIds: ReadonlySet<string>,
  idPrefixes: string[],
  screener: Screener,
  options?: { maxCommits?: number; matchHashNumbers?: boolean; captureRecentCount?: number; head?: GitHeadInfo },
): Promise<GitCollectionResult> {
  const maxCommits = options?.maxCommits ?? 10_000;
  const captureRecentCount = options?.captureRecentCount ?? 0;
  const head = options?.head ?? (await inspectGitHead(repoPath));
  if (!head.sha) {
    return { sha: '', totalCommitsScanned: 0, refsByItemId: new Map(), gitrefs: {}, recentCommits: [] };
  }

  const refsByItemId = new Map<string, string[]>();
  const gitrefs: Record<string, GitRef> = {};
  const recentCommits: RecentCommit[] = [];
  const idRegex = buildIdMentionRegex(idPrefixes);
  const matchHashNumbers = options?.matchHashNumbers === true;

  let rawLog = '';
  try {
    rawLog = await runGit(repoPath, ['log', '-n', String(maxCommits), '--format=%H%x09%cI%x09%s', head.sha]);
  } catch {
    return { sha: head.sha, repoUrl: head.repoUrl, totalCommitsScanned: 0, refsByItemId, gitrefs, recentCommits };
  }

  const lines = rawLog.split('\n').filter(Boolean);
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

    if (itemIds.size === 0 || (!idRegex && !matchHashNumbers)) continue;

    const matchedIds = new Set<string>();
    if (idRegex) {
      idRegex.lastIndex = 0;
      const matches = subjectRaw.match(idRegex);
      if (matches) {
        for (const id of matches) {
          if (itemIds.has(id)) matchedIds.add(id);
        }
      }
    }
    if (matchHashNumbers) {
      GH_NUM_MENTION_RE.lastIndex = 0;
      for (const m of subjectRaw.matchAll(GH_NUM_MENTION_RE)) {
        const num = m[1];
        if (!num) continue;
        if (itemIds.has(`pr-${num}`)) matchedIds.add(`pr-${num}`);
        if (itemIds.has(`gh-${num}`)) matchedIds.add(`gh-${num}`);
      }
    }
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
    totalCommitsScanned: lines.length,
    refsByItemId,
    gitrefs,
    recentCommits,
  };
}
