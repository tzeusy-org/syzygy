import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GitRef } from '../core/types.js';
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

export interface GitCollectionResult {
  sha: string;
  repoUrl?: string;
  totalCommitsScanned: number;
  refsByItemId: Map<string, string[]>;
  gitrefs: Record<string, GitRef>;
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
  options?: { maxCommits?: number },
): Promise<GitCollectionResult> {
  const maxCommits = options?.maxCommits ?? 10_000;
  let sha = '';
  try {
    sha = (await runGit(repoPath, ['rev-parse', 'HEAD'])).trim();
  } catch {
    return { sha: '', totalCommitsScanned: 0, refsByItemId: new Map(), gitrefs: {} };
  }

  let repoUrl: string | undefined;
  try {
    const rawOrigin = (await runGit(repoPath, ['remote', 'get-url', 'origin'])).trim();
    repoUrl = sanitizeRepoUrl(rawOrigin);
  } catch {
    repoUrl = undefined;
  }

  const refsByItemId = new Map<string, string[]>();
  const gitrefs: Record<string, GitRef> = {};
  const idRegex = buildIdMentionRegex(idPrefixes);

  let rawLog = '';
  try {
    rawLog = await runGit(repoPath, ['log', `-n`, String(maxCommits), '--format=%H%x09%cI%x09%s', sha]);
  } catch {
    return { sha, repoUrl, totalCommitsScanned: 0, refsByItemId, gitrefs };
  }

  const lines = rawLog.split('\n').filter(Boolean);
  for (const line of lines) {
    const firstTab = line.indexOf('\t');
    const secondTab = firstTab >= 0 ? line.indexOf('\t', firstTab + 1) : -1;
    if (firstTab < 0 || secondTab < 0) continue;
    const hash = line.slice(0, firstTab);
    const timeRaw = line.slice(firstTab + 1, secondTab);
    const subjectRaw = line.slice(secondTab + 1);
    if (!idRegex || itemIds.size === 0) continue;
    idRegex.lastIndex = 0;
    const matches = subjectRaw.match(idRegex);
    if (!matches) continue;
    let matchedAny = false;
    for (const id of new Set(matches)) {
      if (!itemIds.has(id)) continue;
      matchedAny = true;
      const arr = refsByItemId.get(id) ?? [];
      arr.push(hash);
      refsByItemId.set(id, arr);
    }
    if (matchedAny && !gitrefs[hash]) {
      const parsedTime = Date.parse(timeRaw);
      gitrefs[hash] = {
        time: Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : timeRaw,
        subject: screener.short(subjectRaw),
        inRevision: true,
      };
    }
  }

  return { sha, repoUrl, totalCommitsScanned: lines.length, refsByItemId, gitrefs };
}
