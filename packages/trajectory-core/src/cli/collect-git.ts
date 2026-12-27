import { execFile } from 'node:child_process';
import { existsSync, lstatSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { parseStrictIsoTimestamp, sortCommitRefsCanonical, type GitRef, type RecentCommit } from '../core/types.js';
import { resolvePathFailClosed, resolveTrustedExecutable, sanitizedTrustedPath, sanitizeRepoUrl } from './paths.js';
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
  /** Whether `origin` remote lookup succeeded, confirmed absent, or failed because Git was unreadable (VIS-2 / Claude #2). */
  remoteStatus: 'read' | 'absent' | 'unreadable';
  remoteReason?: string;
}

export interface GitCollectionResult {
  sha: string;
  repoUrl?: string;
  gitStatus: 'read' | 'partial' | 'absent' | 'unreadable';
  gitReason?: string;
  totalCommitsScanned: number;
  withheldCommitSubjects: number;
  refsByItemId: Map<string, string[]>;
  gitrefs: Record<string, GitRef>;
  recentCommits: RecentCommit[];
}

function safeGitEnv(repoPath: string): NodeJS.ProcessEnv {
  const real = resolvePathFailClosed(repoPath);
  const trustedPath = sanitizedTrustedPath(repoPath);
  return {
    ...(trustedPath ? { PATH: trustedPath } : {}),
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

function classifyGitError(err: unknown): { status: 'absent' | 'unreadable' | 'bare-retry'; reason: string } {
  const e = err as NodeJS.ErrnoException & { stderr?: string; killed?: boolean };
  if (e?.code === 'ENOENT') {
    return { status: 'unreadable', reason: 'Git executable was not found on trusted PATH.' };
  }
  if (e?.killed || e?.code === 'ETIMEDOUT') {
    return { status: 'unreadable', reason: 'Git command timed out.' };
  }
  if (e?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
    return { status: 'unreadable', reason: 'Git log output exceeded 24 MiB buffer; reduce --max-commits.' };
  }
  const stderr = typeof e?.stderr === 'string' ? e.stderr : '';
  if (/must be run in a work tree/i.test(stderr)) {
    return { status: 'bare-retry', reason: 'Bare repository requires git-dir inspection.' };
  }
  if (/dubious ownership/i.test(stderr)) {
    return { status: 'unreadable', reason: 'Git refused repository access due to dubious ownership.' };
  }
  if (/not a git repository:\s+\S/i.test(stderr)) {
    return { status: 'unreadable', reason: 'Git metadata at target path is unreadable or broken.' };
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
  // Resolve git binary from trusted absolute PATH entries outside target repo (SEC-3, R3-07).
  const realRepo = resolvePathFailClosed(repoPath);
  const gitBin = resolveTrustedExecutable('git', realRepo);
  const { stdout } = await execFileAsync(gitBin, [...SAFE_GIT_ARGS, ...args], {
    cwd: realRepo,
    encoding: 'utf8',
    maxBuffer,
    timeout: 30_000,
    env: safeGitEnv(realRepo),
  });
  return stdout;
}

/**
 * Inspect Git repository identity and HEAD strictly at the named path (never climbing above it).
 * Handles normal checkouts, linked worktrees, bare repositories, unborn HEADs, and unreadable failures honestly (R3-15).
 */
export async function inspectGitHead(repoPath: string, screener?: Screener): Promise<GitHeadInfo> {
  const real = resolvePathFailClosed(repoPath);
  let isGitRepo = false;
  let failure: { status: 'absent' | 'unreadable'; reason: string } | undefined;

  try {
    const top = (await runGit(repoPath, ['rev-parse', '--show-toplevel'])).trim();
    if (top && resolvePathFailClosed(top) === real) {
      isGitRepo = true;
    } else {
      failure = { status: 'absent', reason: 'Target path is not a Git repository root.' };
    }
  } catch (err) {
    const first = classifyGitError(err);
    if (first.status === 'unreadable') {
      return {
        sha: '',
        isGitRepo: false,
        headStatus: 'unreadable',
        headReason: first.reason,
        remoteStatus: 'unreadable',
        remoteReason: first.reason,
      };
    }
    // Check bare repository (`--show-toplevel` fails with "must be run in a work tree" -> `bare-retry`).
    try {
      const gitDir = (await runGit(repoPath, ['rev-parse', '--absolute-git-dir'])).trim();
      if (gitDir && resolvePathFailClosed(gitDir) === real) {
        isGitRepo = true;
      } else {
        failure = { status: 'absent', reason: 'Target path is not a Git repository root.' };
      }
    } catch (err2) {
      const c2 = classifyGitError(err2);
      failure = { status: c2.status === 'absent' ? 'absent' : 'unreadable', reason: c2.reason };
    }
  }

  if (!isGitRepo) {
    let status = failure?.status ?? 'absent';
    let reason = failure?.reason ?? 'Target path is not a Git repository root.';
    if (status === 'absent') {
      try {
        lstatSync(join(real, '.git'));
        status = 'unreadable';
        reason = 'Git metadata (.git) at target path is unreadable or corrupt.';
      } catch {
        // truly absent
      }
    }
    return {
      sha: '',
      isGitRepo: false,
      headStatus: status,
      headReason: reason,
      remoteStatus: status === 'unreadable' ? 'unreadable' : 'absent',
      ...(status === 'unreadable' ? { remoteReason: reason } : {}),
    };
  }

  let repoUrl: string | undefined;
  let remoteStatus: 'read' | 'absent' | 'unreadable' = 'absent';
  let remoteReason: string | undefined;
  try {
    const rawOrigin = (await runGit(repoPath, ['remote', 'get-url', 'origin'])).trim();
    if (rawOrigin) {
      remoteStatus = 'read';
      const cleaned = sanitizeRepoUrl(rawOrigin);
      if (cleaned) {
        const screened = screener ? screener.short(cleaned) : cleaned;
        repoUrl = typeof screened === 'string' ? screened : undefined;
      }
    }
  } catch (remoteErr) {
    const re = remoteErr as NodeJS.ErrnoException & { stderr?: string };
    const rStderr = typeof re?.stderr === 'string' ? re.stderr : '';
    if (/no such remote/i.test(rStderr)) {
      remoteStatus = 'absent';
    } else {
      remoteStatus = 'unreadable';
      remoteReason = classifyGitError(remoteErr).reason;
    }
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
      headStatus = 'unreadable';
      headReason = 'Git HEAD returned an unexpected revision format.';
    }
  } catch (err) {
    // Distinguish a verified unborn HEAD (symbolic-ref succeeds AND branch ref itself does NOT exist)
    // from a corrupt branch ref whose target commit object is missing/damaged (R4-14 / Claude #3).
    const classified = classifyGitError(err);
    const e = err as NodeJS.ErrnoException & { killed?: boolean };
    if (e?.code === 'ENOENT' || e?.killed || e?.code === 'ETIMEDOUT') {
      headStatus = 'unreadable';
      headReason = classified.reason;
    } else {
      try {
        const sym = (await runGit(repoPath, ['symbolic-ref', '--quiet', 'HEAD'])).trim();
        if (sym.startsWith('refs/')) {
          // 1) If `rev-parse --verify <sym>` succeeds while `HEAD^{commit}` failed, the ref exists but points to a missing/corrupt commit.
          let refResolves = false;
          try {
            const rawOid = (await runGit(repoPath, ['rev-parse', '--verify', '--quiet', sym])).trim();
            if (rawOid) refResolves = true;
          } catch {
            refResolves = false;
          }
          if (refResolves) {
            headStatus = 'unreadable';
            headReason = 'Git HEAD references a branch whose target commit is missing or corrupt.';
          } else {
            // 2) Verify the loose ref file does not exist on disk with corrupt bytes, AND confirm `show-ref --verify` reports missing ref (not bad ref).
            let looseRefExists = false;
            try {
              const relGitPath = (await runGit(repoPath, ['rev-parse', '--git-path', sym])).trim();
              if (relGitPath) {
                const absRefPath = isAbsolute(relGitPath) ? relGitPath : join(real, relGitPath);
                looseRefExists = existsSync(absRefPath);
              }
            } catch {
              looseRefExists = false;
            }
            if (looseRefExists) {
              headStatus = 'unreadable';
              headReason = 'Git HEAD references a branch whose ref file is corrupt or unreadable.';
            } else {
              try {
                await runGit(repoPath, ['show-ref', '--verify', sym]);
                headStatus = 'unreadable';
                headReason = 'Git HEAD references a branch whose target commit is missing or corrupt.';
              } catch (refErr) {
                const re = refErr as NodeJS.ErrnoException & { stderr?: string; killed?: boolean };
                const rStderr = typeof re?.stderr === 'string' ? re.stderr : '';
                if (/not a valid ref/i.test(rStderr) && !/bad ref/i.test(rStderr)) {
                  headStatus = 'absent';
                  headReason = 'Git HEAD is on an unborn branch with no commits yet.';
                } else {
                  headStatus = 'unreadable';
                  headReason = classifyGitError(refErr).reason;
                }
              }
            }
          }
        } else {
          headStatus = 'unreadable';
          headReason = classified.reason;
        }
      } catch {
        headStatus = 'unreadable';
        headReason = classified.reason;
      }
    }
  }
  return {
    sha,
    repoUrl,
    isGitRepo: true,
    headStatus,
    headReason,
    remoteStatus,
    ...(remoteReason ? { remoteReason } : {}),
  };
}

/** Build unambiguous lowercase-to-canonical ID map (colliding case variants map to null). */
export function buildLowerIdMap(itemIds: ReadonlySet<string>): Map<string, string | null> {
  const lowerToId = new Map<string, string | null>();
  for (const id of itemIds) {
    const low = id.toLowerCase();
    lowerToId.set(low, lowerToId.has(low) ? null : id);
  }
  return lowerToId;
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
  options?: {
    maxCommits?: number;
    matchHashNumbers?: boolean;
    captureRecentCount?: number;
    head?: GitHeadInfo;
    /** Optional test hook overriding the shallow-repository probe. */
    shallowProbe?: () => Promise<string>;
  },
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
      withheldCommitSubjects: 0,
      refsByItemId: new Map(),
      gitrefs: {},
      recentCommits: [],
    };
  }

  const lowerToId = buildLowerIdMap(itemIds);

  const refsByItemId = new Map<string, string[]>();
  const gitrefs: Record<string, GitRef> = {};
  const recentCommits: RecentCommit[] = [];
  const matchHashNumbers = options?.matchHashNumbers === true;
  let withheldCommitSubjects = 0;

  let shallowState: 'yes' | 'no' | 'unknown' = 'no';
  try {
    const out = (options?.shallowProbe
      ? await options.shallowProbe()
      : await runGit(repoPath, ['rev-parse', '--is-shallow-repository'])
    ).trim();
    if (out === 'true') shallowState = 'yes';
    else if (out === 'false') shallowState = 'no';
    else shallowState = 'unknown';
  } catch {
    shallowState = 'unknown';
  }

  let rawLog = '';
  try {
    rawLog = await runGit(repoPath, ['log', '-n', String(maxCommits + 1), '--format=%H%x09%cI%x09%s', head.sha]);
  } catch (err) {
    const classified = classifyGitError(err);
    return {
      sha: head.sha,
      repoUrl: head.repoUrl,
      gitStatus: 'unreadable',
      gitReason: classified.reason,
      totalCommitsScanned: 0,
      withheldCommitSubjects: 0,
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
    const isoTime = parseStrictIsoTimestamp(timeRaw);
    if (!isoTime) continue;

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
    if (typeof admittedSubject !== 'string') {
      // Disclose withheld matching commits instead of silently pretending zero commits matched (VIS-2, Claude #5).
      withheldCommitSubjects++;
      continue;
    }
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

  // Canonicalize each item's commit references newest-first (tie-broken by SHA) to match admission, digesting, and rendering (R3-01 / Claude Med #1).
  for (const [id, arr] of refsByItemId) {
    refsByItemId.set(id, sortCommitRefsCanonical(arr, gitrefs));
  }

  const reasons: string[] = [];
  if (shallowState === 'yes') reasons.push('Git repository is a shallow clone; older commit history is unavailable.');
  else if (shallowState === 'unknown') reasons.push('Unable to determine whether Git repository is a shallow clone; older commit history completeness is unknown.');
  if (truncated) reasons.push(`Commit scan capped at ${maxCommits} commits (--max-commits).`);
  if (withheldCommitSubjects > 0) {
    reasons.push(`${withheldCommitSubjects} matching commit subject(s) withheld by content screening.`);
  }

  return {
    sha: head.sha,
    repoUrl: head.repoUrl,
    gitStatus: shallowState !== 'no' || truncated || withheldCommitSubjects > 0 ? 'partial' : 'read',
    ...(reasons.length > 0 ? { gitReason: reasons.join(' ') } : {}),
    totalCommitsScanned: lines.length,
    withheldCommitSubjects,
    refsByItemId,
    gitrefs,
    recentCommits,
  };
}
