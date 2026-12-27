// Safe pinned-commit Git reader (SEC-3: never executes subject code/hooks/promisor fetches; SEC-4: never writes to subject repo).
// Local reads strip inherited GIT_* config and disable lazy fetches, protocols, fsmonitor, hooks, and replace refs.
// Blobs are sized upfront via `git ls-tree -r -l -z` and streamed in bounded batches via `git cat-file --batch`.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deniedPathReason } from '@syzygy/three-surface-poc-core/screening';
import type { PinnedSourceFile } from '../core/edition.js';
import { parseSourceRef } from '../core/validate.js';
import { classifyPathForRedaction, screenPinnedFile, type LoadedScreeningPolicy } from './screen.js';

export interface TrackedBlobEntry {
  readonly mode: string;
  readonly oid: string;
  readonly size: number;
  readonly path: string;
}

export interface ResolvedRepository {
  readonly repoDir: string;
  readonly repoName: string;
  readonly commit: string;
  readonly tag?: string;
  readonly tags: readonly string[];
  readonly isRemoteClone: boolean;
  /** When target was a local `file://` URL, stores its canonical local repo path so SEC-4 still forbids writing into it. */
  readonly localOriginDir?: string;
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

export interface MaterializedSnapshotResult {
  readonly filesWritten: number;
  readonly skipped: number;
  readonly trackedBlobCount: number;
  readonly paths: readonly string[];
  readonly withheldFiles: readonly { readonly path: string; readonly reason: string }[];
  readonly redactedSpanFiles: readonly string[];
}

const REMOTE_URL_RE = /^(?:https?:\/\/|ssh:\/\/|git@|file:\/\/)/u;
const SAFE_GIT_REV_RE = /^[A-Za-z0-9._/^~@{}-]+$/u;
const CREDENTIAL_URL_RE = /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^/@\s]+@)/gu;
const DEFAULT_GIT_TIMEOUT_MS = 120_000;
const BATCH_CHUNK_MAX_BYTES = 16 * 1024 * 1024;
const BATCH_CHUNK_MAX_ENTRIES = 250;

export function isRemoteTarget(target: string): boolean {
  return REMOTE_URL_RE.test(target);
}

/** Redacts embedded credentials (`user:pass@`) from URLs before logging or surfacing errors. */
export function redactTargetUrl(text: string): string {
  return text.replace(CREDENTIAL_URL_RE, '$1***@');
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
    const cleaned = redactTargetUrl(target).replace(/\/+$/u, '').replace(/\.git$/u, '');
    const seg = cleaned.split(/[/:]/u).filter((s) => s.length > 0).pop();
    if (seg && /^[A-Za-z0-9._-]+$/u.test(seg) && seg !== '.' && seg !== '..') {
      return seg;
    }
  }
  return basename(resolvedRepoDir);
}

const LOCAL_GIT_FLAGS = [
  '--no-replace-objects',
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'core.fsmonitor=false',
  '-c',
  'protocol.allow=never',
] as const;

const REMOTE_GIT_FLAGS = [
  '--no-replace-objects',
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'core.fsmonitor=false',
  '-c',
  'protocol.ext.allow=never',
] as const;

function buildLocalGitEnv(): NodeJS.ProcessEnv {
  const pathVal = process.env['PATH'];
  return {
    ...(pathVal !== undefined ? { PATH: pathVal } : {}),
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_NO_LAZY_FETCH: '1',
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
  };
}

function buildRemoteGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_SSH_COMMAND: process.env['GIT_SSH_COMMAND'] ?? 'ssh -o BatchMode=yes -o ConnectTimeout=15',
  };
  for (const key of [
    'PATH',
    'HOME',
    'SSH_AUTH_SOCK',
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'NO_PROXY',
    'http_proxy',
    'https_proxy',
    'no_proxy',
    'SSL_CERT_FILE',
    'SSL_CERT_DIR',
  ] as const) {
    const val = process.env[key];
    if (val !== undefined) env[key] = val;
  }
  return env;
}

function abortReasonError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('Interrupted');
}

function spawnGit(
  mode: 'local' | 'remote',
  args: readonly string[],
  options: {
    readonly cwd?: string;
    readonly input?: string;
    readonly timeoutMs?: number;
    readonly maxStdoutBytes?: number;
    readonly signal?: AbortSignal;
  } = {},
): Promise<Buffer> {
  if (options.signal?.aborted) {
    return Promise.reject(abortReasonError(options.signal));
  }
  const prefix = mode === 'local' ? LOCAL_GIT_FLAGS : REMOTE_GIT_FLAGS;
  const env = mode === 'local' ? buildLocalGitEnv() : buildRemoteGitEnv();
  const timeoutMs = options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS;
  const maxStdoutBytes = options.maxStdoutBytes ?? 64 * 1024 * 1024;

  return new Promise<Buffer>((resolveOut, rejectOut) => {
    const child = spawn('git', [...prefix, ...args], {
      cwd: options.cwd,
      env,
      detached: true,
      stdio: [options.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let outBytes = 0;
    let errBytes = 0;
    let settled = false;

    const killChild = (): void => {
      if (child.pid !== undefined) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // already exited
        }
      }
      try {
        child.kill('SIGKILL');
      } catch {
        // already exited
      }
    };

    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      killChild();
      rejectOut(abortReasonError(options.signal!));
    };
    const cleanupListeners = (): void => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      killChild();
      rejectOut(new Error(`git ${args[0] ?? ''} timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      outBytes += chunk.byteLength;
      if (outBytes > maxStdoutBytes) {
        if (!settled) {
          settled = true;
          cleanupListeners();
          killChild();
          rejectOut(new Error(`git ${args[0] ?? ''} stdout exceeded ${Math.round(maxStdoutBytes / (1024 * 1024))} MiB limit`));
        }
        return;
      }
      outChunks.push(chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (errBytes < 65_536) {
        errChunks.push(chunk);
        errBytes += chunk.byteLength;
      }
    });
    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      rejectOut(new Error(redactTargetUrl(err.message)));
    });
    child.once('close', (code, signal) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      if (code === 0) {
        resolveOut(Buffer.concat(outChunks));
      } else {
        const stderrText = redactTargetUrl(Buffer.concat(errChunks).toString('utf8').trim()).slice(-400);
        rejectOut(
          new Error(
            `git ${args[0] ?? ''} failed with ${signal ? `signal ${signal}` : `code ${code}`}${stderrText ? `: ${stderrText}` : ''}`,
          ),
        );
      }
    });
    if (child.stdin !== null && options.input !== undefined) {
      child.stdin.on('error', () => {
        // Close handler reports actual exit status.
      });
      child.stdin.end(options.input, 'utf8');
    }
  });
}

async function listExactTags(repoDir: string, commit: string, timeoutMs?: number, signal?: AbortSignal): Promise<readonly string[]> {
  if (signal?.aborted) throw abortReasonError(signal);
  try {
    const raw = await spawnGit('local', ['tag', '--points-at', commit], { cwd: repoDir, timeoutMs, signal });
    return raw
      .toString('utf8')
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .sort();
  } catch (err) {
    if (signal?.aborted) throw err;
    return [];
  }
}

async function canonicalizeLocalRepoDir(inputPath: string, timeoutMs?: number, signal?: AbortSignal): Promise<string> {
  let repoDir = realpathSync(inputPath);
  try {
    const topLevel = (await spawnGit('local', ['rev-parse', '--show-toplevel'], { cwd: repoDir, timeoutMs, signal }))
      .toString('utf8')
      .trim();
    if (topLevel.length > 0 && existsSync(topLevel)) {
      repoDir = realpathSync(topLevel);
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    // Bare repositories have no working tree; keep realpathSync(inputPath).
  }
  return repoDir;
}

/** Resolves a local path or remote URL to a read-only Git repo dir and exact 40-char commit SHA. */
export async function resolveTargetRepository(
  target: string,
  options: { readonly commit?: string; readonly scratchRoot?: string; readonly timeoutMs?: number; readonly signal?: AbortSignal } = {},
): Promise<ResolvedRepository> {
  const signal = options.signal;
  if (signal?.aborted) throw abortReasonError(signal);
  const rev = validateGitRev(options.commit ?? 'HEAD');
  const timeoutMs = options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS;

  if (isRemoteTarget(target)) {
    if (target.startsWith('-')) {
      throw new Error(`Invalid repository target ${JSON.stringify(redactTargetUrl(target))}`);
    }
    let localOriginDir: string | undefined;
    if (target.startsWith('file://')) {
      try {
        const localPath = fileURLToPath(target);
        if (existsSync(localPath)) {
          localOriginDir = await canonicalizeLocalRepoDir(localPath, timeoutMs, signal);
        }
      } catch (err) {
        if (signal?.aborted) throw err;
        // Invalid file URL will fail during git clone below.
      }
    }

    const base = options.scratchRoot ?? tmpdir();
    const cloneDir = mkdtempSync(join(base, 'polaris-clone-'));
    const cleanup = (): void => {
      rmSync(cloneDir, { recursive: true, force: true });
    };
    try {
      // Omit --filter=blob:none so blobs are present locally (no N+1 promisor fetches during snapshot reads).
      const cloneArgs = ['clone', '--no-checkout', '--depth', '1', '--', target, cloneDir];
      await spawnGit('remote', cloneArgs, { timeoutMs, signal });

      let commit: string;
      if (options.commit === undefined) {
        commit = (await spawnGit('local', ['rev-parse', '--verify', 'HEAD^{commit}'], { cwd: cloneDir, timeoutMs, signal }))
          .toString('utf8')
          .trim();
      } else {
        try {
          commit = (await spawnGit('local', ['rev-parse', '--verify', `${rev}^{commit}`], { cwd: cloneDir, timeoutMs, signal }))
            .toString('utf8')
            .trim();
        } catch (err1) {
          if (signal?.aborted) throw err1;
          try {
            await spawnGit('remote', ['fetch', '--depth', '1', 'origin', '--', rev], { cwd: cloneDir, timeoutMs, signal });
            commit = (await spawnGit('local', ['rev-parse', '--verify', 'FETCH_HEAD^{commit}'], { cwd: cloneDir, timeoutMs, signal }))
              .toString('utf8')
              .trim();
          } catch (err2) {
            if (signal?.aborted) throw err2;
            // Some servers disallow fetching an arbitrary SHA at --depth 1; unshallow once within deadline.
            await spawnGit('remote', ['fetch', '--unshallow', 'origin'], { cwd: cloneDir, timeoutMs, signal });
            commit = (await spawnGit('local', ['rev-parse', '--verify', `${rev}^{commit}`], { cwd: cloneDir, timeoutMs, signal }))
              .toString('utf8')
              .trim();
          }
        }
      }

      const tags = await listExactTags(cloneDir, commit, timeoutMs, signal);
      const tag = tags[0];
      return {
        repoDir: cloneDir,
        repoName: deriveRepoName(target, cloneDir),
        commit,
        ...(tag !== undefined ? { tag } : {}),
        tags,
        isRemoteClone: true,
        ...(localOriginDir !== undefined ? { localOriginDir } : {}),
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
  const repoDir = await canonicalizeLocalRepoDir(inputDir, timeoutMs, signal);
  const commit = (await spawnGit('local', ['rev-parse', '--verify', `${rev}^{commit}`], { cwd: repoDir, timeoutMs, signal }))
    .toString('utf8')
    .trim();
  const tags = await listExactTags(repoDir, commit, timeoutMs, signal);
  const tag = tags[0];
  return {
    repoDir,
    repoName: deriveRepoName(target, repoDir),
    commit,
    ...(tag !== undefined ? { tag } : {}),
    tags,
    isRemoteClone: false,
    cleanup: () => undefined,
  };
}

/** Enumerates regular tracked blobs (100644/100755) with byte sizes upfront via `git ls-tree -r -l -z`. */
export async function listTrackedBlobs(
  repoDir: string,
  commit: string,
  timeoutMs = DEFAULT_GIT_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<readonly TrackedBlobEntry[]> {
  const safeCommit = validateGitRev(commit);
  const raw = await spawnGit('local', ['ls-tree', '-r', '-l', '-z', safeCommit], { cwd: repoDir, timeoutMs, signal });
  const entries: TrackedBlobEntry[] = [];
  const text = raw.toString('utf8');
  for (const record of text.split('\0')) {
    if (record.length === 0) continue;
    const tabIdx = record.indexOf('\t');
    if (tabIdx === -1) continue;
    const header = record.slice(0, tabIdx);
    const path = record.slice(tabIdx + 1);
    const parts = header.trim().split(/\s+/u);
    if (parts.length < 4) continue;
    const [mode, type, oid, sizeStr] = parts;
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755') || !oid) continue;
    if (sizeStr === '-' || sizeStr === 'BAD') {
      throw new Error(
        `Git blob ${oid} (${path}) is missing from local object database (partial clone promisor fetch refused under SEC-3)`,
      );
    }
    const size = Number(sizeStr);
    if (!Number.isInteger(size) || size < 0) {
      throw new Error(`Invalid Git blob size ${JSON.stringify(sizeStr)} for ${oid} (${path})`);
    }
    entries.push({ mode, oid, size, path });
  }
  return entries;
}

/**
 * Streams multiple Git blobs in bounded `git cat-file --batch` chunks under one shared overall deadline,
 * processing and releasing each chunk immediately so peak memory stays bounded to one chunk at a time.
 */
async function forEachBlobBatch(
  repoDir: string,
  entries: readonly TrackedBlobEntry[],
  deadlineMs: number,
  onEntry: (entry: TrackedBlobEntry, rawBytes: Buffer) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (entries.length === 0) return;

  // Group duplicate OIDs while preserving deterministic entry order.
  const entriesByOid = new Map<string, TrackedBlobEntry[]>();
  const uniqueEntries: TrackedBlobEntry[] = [];
  for (const entry of entries) {
    const list = entriesByOid.get(entry.oid);
    if (list !== undefined) {
      list.push(entry);
    } else {
      entriesByOid.set(entry.oid, [entry]);
      uniqueEntries.push(entry);
    }
  }

  const chunks: TrackedBlobEntry[][] = [];
  let cur: TrackedBlobEntry[] = [];
  let curBytes = 0;
  for (const entry of uniqueEntries) {
    if (cur.length > 0 && (cur.length >= BATCH_CHUNK_MAX_ENTRIES || curBytes + entry.size > BATCH_CHUNK_MAX_BYTES)) {
      chunks.push(cur);
      cur = [];
      curBytes = 0;
    }
    cur.push(entry);
    curBytes += entry.size + 64;
  }
  if (cur.length > 0) chunks.push(cur);

  for (const chunk of chunks) {
    if (signal?.aborted) throw abortReasonError(signal);
    const remaining = deadlineMs - Date.now();
    if (remaining <= 0) {
      throw new Error('git cat-file --batch exceeded overall read deadline');
    }
    const stdinPayload = `${chunk.map((e) => e.oid).join('\n')}\n`;
    const raw = await spawnGit('local', ['cat-file', '--batch'], {
      cwd: repoDir,
      input: stdinPayload,
      timeoutMs: remaining,
      maxStdoutBytes: BATCH_CHUNK_MAX_BYTES * 2,
      signal,
    });
    let offset = 0;
    for (const expected of chunk) {
      if (signal?.aborted) throw abortReasonError(signal);
      const nl = raw.indexOf(0x0a, offset);
      if (nl === -1) {
        throw new Error(`Truncated git cat-file --batch header for blob ${expected.oid}`);
      }
      const header = raw.subarray(offset, nl).toString('utf8');
      offset = nl + 1;
      const parts = header.split(' ');
      if (parts.length === 2 && parts[1] === 'missing') {
        throw new Error(`Git object ${expected.oid} is missing from local object database (partial clone or corrupt repo)`);
      }
      if (parts.length !== 3 || parts[1] !== 'blob') {
        throw new Error(`Unexpected git cat-file --batch response for ${expected.oid}: ${header}`);
      }
      const byteSize = Number(parts[2]);
      if (!Number.isInteger(byteSize) || byteSize < 0 || offset + byteSize > raw.byteLength) {
        throw new Error(`Invalid git cat-file --batch size for ${expected.oid}`);
      }
      // Copy slice out of chunk buffer if callers retain nothing; raw chunk buffer is GC'd right after this chunk loop.
      const blobSlice = raw.subarray(offset, offset + byteSize);
      for (const targetEntry of entriesByOid.get(parts[0]!) ?? [expected]) {
        onEntry(targetEntry, blobSlice);
      }
      offset += byteSize;
      if (offset < raw.byteLength && raw[offset] === 0x0a) {
        offset += 1;
      }
    }
  }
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

/** Reads exact pinned Git blobs in batch and screens each file fail-closed under SEC-5. */
export async function readPinnedSources(
  repoDir: string,
  commit: string,
  policy: LoadedScreeningPolicy,
  options: {
    readonly onlyPaths?: readonly string[];
    readonly tag?: string;
    readonly maxBytesPerFile?: number;
    readonly timeoutMs?: number;
    readonly signal?: AbortSignal;
  } = {},
): Promise<PinnedSourceSnapshot> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_GIT_TIMEOUT_MS;
  const deadlineMs = Date.now() + timeoutMs;
  const blobs = await listTrackedBlobs(repoDir, commit, Math.max(1000, deadlineMs - Date.now()), options.signal);
  const byPath = new Map(blobs.map((b) => [b.path, b]));
  const targetPaths = options.onlyPaths !== undefined
    ? [...new Set(options.onlyPaths)].sort()
    : blobs.map((b) => b.path).sort();

  const maxBytes = options.maxBytesPerFile ?? 2 * 1024 * 1024;
  const sources: Record<string, PinnedSourceFile> = Object.create(null);
  const withheldFiles: { readonly path: string; readonly reason: string }[] = [];
  const redactedSpanFiles: string[] = [];

  const toRead: TrackedBlobEntry[] = [];
  for (const relPath of targetPaths) {
    const entry = byPath.get(relPath);
    if (entry === undefined) continue;
    const denied = deniedPathReason(relPath, policy.deniedPathRules);
    if (denied !== undefined) {
      withheldFiles.push({ path: relPath, reason: 'denied-path' });
      continue;
    }
    if (classifyPathForRedaction(relPath, policy) === 'indeterminate') {
      withheldFiles.push({ path: relPath, reason: 'unclassifiable-excluded' });
      continue;
    }
    if (entry.size > maxBytes) {
      withheldFiles.push({ path: relPath, reason: 'over-size-limit' });
      continue;
    }
    toRead.push(entry);
  }

  await forEachBlobBatch(repoDir, toRead, deadlineMs, (entry, rawBytes) => {
    const screened = screenPinnedFile(entry.path, rawBytes, policy);
    if (screened.outcome === 'withheld') {
      withheldFiles.push({ path: entry.path, reason: screened.reason });
    } else if (screened.outcome === 'redacted-span') {
      sources[entry.path] = screened.file;
      redactedSpanFiles.push(entry.path);
    } else {
      sources[entry.path] = screened.file;
    }
  }, options.signal);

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
  const last = segs[segs.length - 1] ?? '';
  return (
    segs.includes('.git')
    || segs.includes('.claude')
    || last === '.mcp.json'
    || last === 'claude.md'
    || last === 'agents.md'
  );
}

/**
 * Materializes ONLY SEC-5 screened pinned tracked files into an isolated temp directory for read-only authoring.
 * Excludes harness/instruction configs (.git, .claude, .mcp.json, CLAUDE.md, AGENTS.md), oversized files,
 * denied paths, indeterminate files, binaries, and whole-artifact secret matches BEFORE writing any file;
 * span-redacted files are written with `[REDACTED:SEC-5]` markers only (zero unscreened bytes reach the provider).
 */
export async function materializeReadOnlySnapshot(
  repoDir: string,
  commit: string,
  destDir: string,
  policy: LoadedScreeningPolicy,
  maxBytesPerFile = 1024 * 1024,
  timeoutMs = DEFAULT_GIT_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<MaterializedSnapshotResult> {
  const deadlineMs = Date.now() + timeoutMs;
  const blobs = await listTrackedBlobs(repoDir, commit, Math.max(1000, deadlineMs - Date.now()), signal);
  const resolvedDest = resolve(destDir);
  let filesWritten = 0;
  let skipped = 0;
  const paths: string[] = [];
  const withheldFiles: { readonly path: string; readonly reason: string }[] = [];
  const redactedSpanFiles: string[] = [];

  const outPathByRel = new Map<string, string>();
  const candidates: TrackedBlobEntry[] = [];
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
    const denied = deniedPathReason(entry.path, policy.deniedPathRules);
    if (denied !== undefined) {
      withheldFiles.push({ path: entry.path, reason: 'denied-path' });
      skipped += 1;
      continue;
    }
    if (classifyPathForRedaction(entry.path, policy) === 'indeterminate') {
      withheldFiles.push({ path: entry.path, reason: 'unclassifiable-excluded' });
      skipped += 1;
      continue;
    }
    if (entry.size > maxBytesPerFile) {
      withheldFiles.push({ path: entry.path, reason: 'over-size-limit' });
      skipped += 1;
      continue;
    }
    outPathByRel.set(entry.path, outPath);
    candidates.push(entry);
  }

  await forEachBlobBatch(repoDir, candidates, deadlineMs, (entry, rawBytes) => {
    const outPath = outPathByRel.get(entry.path)!;
    const screened = screenPinnedFile(entry.path, rawBytes, policy);
    if (screened.outcome === 'withheld') {
      withheldFiles.push({ path: entry.path, reason: screened.reason });
      skipped += 1;
      return;
    }
    if (screened.outcome === 'redacted-span') {
      redactedSpanFiles.push(entry.path);
    }
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, screened.file.lines.join('\n'), 'utf8');
    filesWritten += 1;
    paths.push(entry.path);
  }, signal);

  return {
    filesWritten,
    skipped,
    trackedBlobCount: blobs.length,
    paths,
    withheldFiles,
    redactedSpanFiles,
  };
}
