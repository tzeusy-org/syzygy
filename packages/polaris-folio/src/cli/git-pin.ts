// Safe pinned-commit Git reader (SEC-3: never executes subject code/hooks; SEC-4: never writes to subject repo).
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import type { PinnedSourceFile } from '../core/edition.js';
import { parseSourceRef } from '../core/validate.js';
import { screenPinnedFile, type LoadedScreeningPolicy } from './screen.js';

const execFileAsync = promisify(execFile);

export interface TrackedBlobEntry {
  readonly mode: string;
  readonly oid: string;
  readonly path: string;
}

export interface ResolvedRepository {
  readonly repoDir: string;
  readonly repoName: string;
  readonly commit: string;
  readonly tag?: string;
  readonly isRemoteClone: boolean;
  readonly cleanup: () => void;
}

export interface PinnedSourceSnapshot {
  readonly commit: string;
  readonly tag?: string;
  readonly trackedBlobCount: number;
  readonly sources: Readonly<Record<string, PinnedSourceFile>>;
  readonly withheldFiles: readonly { readonly path: string; readonly reason: string }[];
  readonly redactedSpanFiles: readonly string[];
}

const REMOTE_URL_RE = /^(?:https?:\/\/|ssh:\/\/|git@|file:\/\/)/u;
const SAFE_GIT_REV_RE = /^[A-Za-z0-9._/^~@{}-]+$/u;

export function isRemoteTarget(target: string): boolean {
  return REMOTE_URL_RE.test(target);
}

/** Rejects git option injection (leading `-`), whitespace, and control characters in revision strings. */
export function validateGitRev(rev: string): string {
  const trimmed = rev.trim();
  if (trimmed.length === 0 || trimmed !== rev || trimmed.startsWith('-') || !SAFE_GIT_REV_RE.test(trimmed)) {
    throw new Error(`Invalid or unsafe git revision ${JSON.stringify(rev)}`);
  }
  return trimmed;
}

/** Derives a human-readable repository name even when a remote URL was cloned into a temp directory. */
export function deriveRepoName(target: string, resolvedRepoDir: string): string {
  if (isRemoteTarget(target)) {
    const cleaned = target.replace(/\/+$/u, '').replace(/\.git$/u, '');
    const seg = cleaned.split(/[/:]/u).filter((s) => s.length > 0).pop();
    if (seg && /^[A-Za-z0-9._-]+$/u.test(seg) && seg !== '.' && seg !== '..') {
      return seg;
    }
  }
  return basename(resolvedRepoDir);
}

const HARDENED_GIT_CONFIG = [
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'core.fsmonitor=false',
  '-c',
  'protocol.ext.allow=never',
] as const;

async function runGit(args: readonly string[], cwd?: string): Promise<Buffer> {
  const { stdout } = await execFileAsync('git', [...HARDENED_GIT_CONFIG, ...args], {
    cwd,
    encoding: 'buffer',
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
    },
  });
  return stdout;
}

/** Resolves a local path or remote URL to a read-only Git repo dir and exact 40-char commit SHA. */
export async function resolveTargetRepository(
  target: string,
  options: { readonly commit?: string; readonly scratchRoot?: string } = {},
): Promise<ResolvedRepository> {
  const rev = validateGitRev(options.commit ?? 'HEAD');

  if (isRemoteTarget(target)) {
    if (target.startsWith('-')) {
      throw new Error(`Invalid repository target ${JSON.stringify(target)}`);
    }
    const base = options.scratchRoot ?? tmpdir();
    const cloneDir = mkdtempSync(join(base, 'polaris-clone-'));
    const cleanup = (): void => {
      rmSync(cloneDir, { recursive: true, force: true });
    };
    try {
      const cloneArgs = [
        'clone',
        '--no-checkout',
        '--filter=blob:none',
        ...(options.commit === undefined ? ['--depth', '1'] : []),
        '--',
        target,
        cloneDir,
      ];
      await runGit(cloneArgs);
      if (options.commit !== undefined) {
        try {
          await runGit(['rev-parse', '--verify', `${rev}^{commit}`], cloneDir);
        } catch {
          await runGit(['fetch', '--depth', '1', 'origin', '--', rev], cloneDir);
        }
      }
      const commit = (await runGit(['rev-parse', '--verify', `${rev}^{commit}`], cloneDir)).toString('utf8').trim();
      let tag: string | undefined;
      try {
        const described = (await runGit(['describe', '--tags', '--exact-match', commit], cloneDir)).toString('utf8').trim();
        if (described.length > 0) tag = described;
      } catch {
        // Commit has no exact tag.
      }
      return {
        repoDir: cloneDir,
        repoName: deriveRepoName(target, cloneDir),
        commit,
        ...(tag !== undefined ? { tag } : {}),
        isRemoteClone: true,
        cleanup,
      };
    } catch (err) {
      cleanup();
      throw err;
    }
  }

  const inputDir = resolve(target);
  if (!existsSync(inputDir)) {
    throw new Error(`Target repository path does not exist: ${inputDir}`);
  }
  // Canonicalize to the Git working-tree top-level (or realpath for bare repos) so SEC-4 guards cover subdirs & symlinks.
  let repoDir = realpathSync(inputDir);
  try {
    const topLevel = (await runGit(['rev-parse', '--show-toplevel'], repoDir)).toString('utf8').trim();
    if (topLevel.length > 0 && existsSync(topLevel)) {
      repoDir = realpathSync(topLevel);
    }
  } catch {
    // Bare repositories have no working tree; keep realpathSync(inputDir).
  }
  const commit = (await runGit(['rev-parse', '--verify', `${rev}^{commit}`], repoDir)).toString('utf8').trim();
  let tag: string | undefined;
  try {
    const described = (await runGit(['describe', '--tags', '--exact-match', commit], repoDir)).toString('utf8').trim();
    if (described.length > 0) tag = described;
  } catch {
    // Commit has no exact tag.
  }
  return {
    repoDir,
    repoName: deriveRepoName(target, repoDir),
    commit,
    ...(tag !== undefined ? { tag } : {}),
    isRemoteClone: false,
    cleanup: () => undefined,
  };
}

/** Enumerates regular tracked blobs (100644/100755) at a pinned commit using git ls-tree -z. */
export async function listTrackedBlobs(repoDir: string, commit: string): Promise<readonly TrackedBlobEntry[]> {
  const safeCommit = validateGitRev(commit);
  const raw = await runGit(['ls-tree', '-r', '-z', safeCommit], repoDir);
  const entries: TrackedBlobEntry[] = [];
  const text = raw.toString('utf8');
  for (const record of text.split('\0')) {
    if (record.length === 0) continue;
    const tabIdx = record.indexOf('\t');
    if (tabIdx === -1) continue;
    const header = record.slice(0, tabIdx);
    const path = record.slice(tabIdx + 1);
    const [mode, type, oid] = header.split(' ');
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755') || !oid) continue;
    entries.push({ mode, oid, path });
  }
  return entries;
}

/** Collects every file path referenced by anchors or refs inside a candidate edition JSON. */
export function collectReferencedPaths(rawEdition: unknown): readonly string[] {
  const paths = new Set<string>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (typeof value === 'object' && value !== null) {
      const rec = value as Record<string, unknown>;
      if (typeof rec['file'] === 'string' && rec['file'].trim().length > 0 && Array.isArray(rec['lines'])) {
        paths.add(rec['file']);
      }
      if (typeof rec['ref'] === 'string') {
        const parsed = parseSourceRef(rec['ref']);
        if (parsed !== null) paths.add(parsed.file);
      }
      for (const v of Object.values(rec)) walk(v);
    }
  };
  walk(rawEdition);
  return [...paths].sort();
}

/** Reads exact pinned Git blobs and screens each file fail-closed under SEC-5. */
export async function readPinnedSources(
  repoDir: string,
  commit: string,
  policy: LoadedScreeningPolicy,
  options: { readonly onlyPaths?: readonly string[]; readonly tag?: string; readonly maxBytesPerFile?: number } = {},
): Promise<PinnedSourceSnapshot> {
  const blobs = await listTrackedBlobs(repoDir, commit);
  const byPath = new Map(blobs.map((b) => [b.path, b]));
  const targetPaths = options.onlyPaths !== undefined
    ? [...new Set(options.onlyPaths)].sort()
    : blobs.map((b) => b.path).sort();

  const maxBytes = options.maxBytesPerFile ?? 2 * 1024 * 1024;
  const sources: Record<string, PinnedSourceFile> = Object.create(null);
  const withheldFiles: { readonly path: string; readonly reason: string }[] = [];
  const redactedSpanFiles: string[] = [];

  for (const relPath of targetPaths) {
    const entry = byPath.get(relPath);
    if (entry === undefined) continue;
    const rawBytes = await runGit(['cat-file', 'blob', entry.oid], repoDir);
    if (rawBytes.byteLength > maxBytes) {
      withheldFiles.push({ path: relPath, reason: 'over-size-limit' });
      continue;
    }
    const screened = screenPinnedFile(relPath, rawBytes, policy);
    if (screened.outcome === 'withheld') {
      withheldFiles.push({ path: relPath, reason: screened.reason });
    } else if (screened.outcome === 'redacted-span') {
      sources[relPath] = screened.file;
      redactedSpanFiles.push(relPath);
    } else {
      sources[relPath] = screened.file;
    }
  }

  return {
    commit,
    ...(options.tag !== undefined ? { tag: options.tag } : {}),
    trackedBlobCount: blobs.length,
    sources,
    withheldFiles,
    redactedSpanFiles,
  };
}

function isAgentHarnessConfigPath(relPath: string): boolean {
  const segs = relPath.split('/').map((s) => s.toLowerCase());
  return segs.includes('.git') || segs.includes('.claude') || segs[segs.length - 1] === '.mcp.json';
}

/** Materializes pinned regular tracked files into an isolated temp directory for read-only authoring (skips .claude/.mcp.json/.git). */
export async function materializeReadOnlySnapshot(
  repoDir: string,
  commit: string,
  destDir: string,
  maxBytesPerFile = 1024 * 1024,
): Promise<{ readonly filesWritten: number; readonly skipped: number; readonly paths: readonly string[] }> {
  const blobs = await listTrackedBlobs(repoDir, commit);
  const resolvedDest = resolve(destDir);
  let filesWritten = 0;
  let skipped = 0;
  const paths: string[] = [];

  for (const entry of blobs) {
    const segs = entry.path.split('/');
    if (
      entry.path.startsWith('/')
      || entry.path.includes('\\')
      || segs.some((s) => s.length === 0 || s === '.' || s === '..')
      || isAgentHarnessConfigPath(entry.path)
    ) {
      skipped += 1;
      continue;
    }
    const outPath = resolve(resolvedDest, entry.path);
    if (!outPath.startsWith(`${resolvedDest}${sep}`)) {
      skipped += 1;
      continue;
    }
    const rawBytes = await runGit(['cat-file', 'blob', entry.oid], repoDir);
    if (rawBytes.byteLength > maxBytesPerFile || rawBytes.includes(0)) {
      skipped += 1;
      continue;
    }
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, rawBytes);
    filesWritten += 1;
    paths.push(entry.path);
  }
  return { filesWritten, skipped, paths };
}
