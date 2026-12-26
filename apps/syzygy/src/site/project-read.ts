// Reusable pinned-project read layer for `syzygy site` surface adapters.
// Enforces async child processes, sanitized Git environments, read-only pinned revisions,
// folder symlink containment, and fail-closed credential-path withholding.
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { decodeUtf8, sha256 } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import { isWithinPath, type CaptureRecord } from './contract.js';

interface CommandOutput {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

interface CommandBufferOutput {
  readonly code: number | null;
  readonly stdout: Buffer;
  readonly stderr: string;
  readonly exceededLimit: boolean;
}

type ProjectFileRead =
  | {
      readonly status: 'read';
      readonly content: string;
      readonly sha256?: string;
    }
  | {
      readonly status: 'absent';
      readonly reason: string;
    }
  | {
      readonly status: 'withheld';
      readonly reason: string;
    }
  | {
      readonly status: 'unreadable';
      readonly reason: string;
    };

type ProjectFileListResult =
  | {
      readonly ok: true;
      readonly files: readonly string[];
      readonly symlinks?: readonly string[];
      readonly submodules?: readonly string[];
      readonly blobOids?: ReadonlyMap<string, string>;
      readonly withheldFiles?: readonly string[];
      readonly unreadableDirs?: readonly { readonly path: string; readonly reason: string }[];
      readonly complete: boolean;
    }
  | { readonly ok: false; readonly error: string };

type GitBatchBlobEntry =
  | { readonly oid: string; readonly status: 'blob'; readonly size: number; readonly data: Buffer }
  | { readonly oid: string; readonly status: 'too-large'; readonly size: number }
  | { readonly oid: string; readonly status: 'missing' };

type GitBatchResult =
  | { readonly ok: true; readonly count: number }
  | { readonly ok: false; readonly error: string };

const GIT_BASE_ARGS = [
  '--no-optional-locks',
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.hooksPath=/dev/null',
] as const;

const STRIPPED_GIT_ENV_KEYS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
] as const;

const MAX_TEXT_FILE_BYTES = 4 * 1024 * 1024;
const MAX_LIST_BYTES = 64 * 1024 * 1024;

const CREDENTIAL_EXACT_BASENAMES = new Set([
  '.env',
  '.npmrc',
  '.pypirc',
  '.netrc',
  '.htpasswd',
  '.pgpass',
  'credentials.json',
  'secrets.json',
  'secrets.yaml',
  'secrets.yml',
  'secrets.toml',
]);

const ALLOWED_ENV_EXAMPLES = new Set(['.env.example', '.env.sample', '.env.template']);
const CREDENTIAL_EXT_RE = /\.(?:pem|key|p12|pfx|jks|keystore|kdbx)$/u;
const SSH_KEY_RE = /^id_(?:rsa|ed25519|ecdsa|dsa)/u;
const SERVICE_ACCOUNT_RE = /^service-account.*\.json$/u;
const SECRETS_ENC_RE = /^secrets\.enc\..+$/u;

const FOLDER_SKIP_DIRS = new Set(['.git', 'node_modules', 'dist']);

function cleanChildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of STRIPPED_GIT_ENV_KEYS) {
    delete env[key];
  }
  env['LC_ALL'] = 'C';
  env['GIT_TERMINAL_PROMPT'] = '0';
  env['GIT_OPTIONAL_LOCKS'] = '0';
  env['GIT_NO_LAZY_FETCH'] = '1';
  env['GIT_NO_REPLACE_OBJECTS'] = '1';
  return env;
}

function runAsyncCommandBuffer(
  command: string,
  args: readonly string[],
  cwd: string,
  timeoutMs: number,
  maxStdoutBytes: number,
): Promise<CommandBufferOutput> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: cleanChildEnv(),
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outBytes = 0;
    let settled = false;
    let exceededLimit = false;
    const finish = (result: CommandBufferOutput): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({
        code: null,
        stdout: Buffer.concat(out),
        stderr: 'command timed out',
        exceededLimit,
      });
    }, timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => {
      if (settled) return;
      outBytes += chunk.length;
      if (outBytes > maxStdoutBytes) {
        exceededLimit = true;
        child.kill('SIGKILL');
        finish({
          code: null,
          stdout: Buffer.alloc(0),
          stderr: `output exceeded ${maxStdoutBytes} byte limit`,
          exceededLimit: true,
        });
        return;
      }
      out.push(chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (!settled) err.push(chunk);
    });
    child.once('error', (error) => {
      finish({ code: null, stdout: Buffer.alloc(0), stderr: error.message, exceededLimit: false });
    });
    child.once('close', (code) => {
      finish({
        code,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err).toString('utf8').trim(),
        exceededLimit,
      });
    });
  });
}

/** Run an external command asynchronously with sanitized Git environment and timeout. */
export async function runAsyncCommand(
  command: string,
  args: readonly string[],
  cwd: string,
  timeoutMs = 15_000,
): Promise<CommandOutput> {
  const res = await runAsyncCommandBuffer(command, args, cwd, timeoutMs, MAX_LIST_BYTES);
  return {
    code: res.code,
    stdout: res.stdout.toString('utf8'),
    stderr: res.stderr,
  };
}

/** Run read-only Git with locks, fsmonitor, and repository hooks disabled. */
export function runGit(cwd: string, args: readonly string[], timeoutMs = 15_000): Promise<CommandOutput> {
  return runAsyncCommand('git', [...GIT_BASE_ARGS, ...args], cwd, timeoutMs);
}

function normalizeRelativePath(relPath: string): string | null {
  const unix = relPath.replaceAll('\\', '/').replace(/^\.\//u, '');
  if (unix.length === 0 || unix.startsWith('/')) return null;
  const parts = unix.split('/');
  const clean: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const seg = parts[i]!;
    if (seg === '' || seg === '.') continue;
    if (seg === '..') return null;
    clean.push(seg);
  }
  return clean.length === 0 ? null : clean.join('/');
}

/**
 * Fail-closed check for files that exist to hold credentials.
 * Blocks keystores, private keys, `.env*` (except example/sample/template), credential configs,
 * and structured secret files while allowing prose doctrine/policy Markdown files.
 */
export function isCredentialPath(relPath: string): boolean {
  const unix = relPath.replaceAll('\\', '/').replace(/^\.\//u, '').replace(/^\/+/u, '').toLowerCase();
  if (unix.length === 0) return false;
  const slash = unix.lastIndexOf('/');
  const base = slash >= 0 ? unix.slice(slash + 1) : unix;
  if (base.length === 0) return false;

  if (base.startsWith('.env.')) {
    return !ALLOWED_ENV_EXAMPLES.has(base);
  }
  if (CREDENTIAL_EXACT_BASENAMES.has(base)) return true;
  if (CREDENTIAL_EXT_RE.test(base)) return true;
  if (SSH_KEY_RE.test(base)) return true;
  if (SERVICE_ACCOUNT_RE.test(base)) return true;
  if (SECRETS_ENC_RE.test(base)) return true;
  if (base.includes('kubeconfig')) return true;
  if (unix === '.kube/config' || unix.endsWith('/.kube/config')) return true;
  if (unix === '.aws/credentials' || unix.endsWith('/.aws/credentials')) return true;
  if (unix === '.docker/config.json' || unix.endsWith('/.docker/config.json')) return true;
  return false;
}

/** List all tracked regular blob paths at `revision` using `git ls-tree -r -z --full-tree`. */
export async function listTrackedFiles(projectPath: string, revision: string): Promise<ProjectFileListResult> {
  const res = await runAsyncCommandBuffer(
    'git',
    [...GIT_BASE_ARGS, 'ls-tree', '-r', '-z', '--full-tree', revision],
    projectPath,
    30_000,
    MAX_LIST_BYTES,
  );
  if (res.exceededLimit) {
    return { ok: false, error: `git ls-tree exceeded size limit: ${res.stderr}` };
  }
  if (res.code !== 0) {
    return { ok: false, error: res.stderr || `git ls-tree exited with code ${String(res.code)}` };
  }
  const raw = res.stdout.toString('utf8');
  const entries = raw.split('\0');
  const files: string[] = [];
  const symlinks: string[] = [];
  const submodules: string[] = [];
  const blobOids = new Map<string, string>();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]!;
    if (entry.length === 0) continue;
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const header = entry.slice(0, tab);
    const filePath = entry.slice(tab + 1);
    if (filePath.length === 0) continue;
    const firstSpace = header.indexOf(' ');
    if (firstSpace < 0) continue;
    const mode = header.slice(0, firstSpace);
    const secondSpace = header.indexOf(' ', firstSpace + 1);
    if (secondSpace < 0) continue;
    const objectType = header.slice(firstSpace + 1, secondSpace);
    const oid = header.slice(secondSpace + 1).trim();
    if (mode === '120000') {
      symlinks.push(filePath);
    } else if (objectType === 'commit' || mode === '160000') {
      submodules.push(filePath);
    } else if (objectType === 'blob') {
      // Include regular blobs only; symlinks (120000) and submodules (160000/commit) stay separated.
      files.push(filePath);
      if (oid.length > 0) blobOids.set(filePath, oid);
    }
  }
  files.sort();
  symlinks.sort();
  submodules.sort();
  return { ok: true, files, symlinks, submodules, blobOids, complete: true };
}

/**
 * Stream git blob objects via a single async `git cat-file --batch` subprocess.
 * Never buffers blobs larger than `maxBlobBytes` in memory and never spreads large arrays into call args.
 */
export function readGitBlobsBatch(
  projectPath: string,
  oids: readonly string[],
  maxBlobBytes: number,
  onEntry: (entry: GitBatchBlobEntry) => void,
  timeoutMs = 60_000,
): Promise<GitBatchResult> {
  if (oids.length === 0) {
    return Promise.resolve({ ok: true, count: 0 });
  }
  return new Promise((resolve) => {
    const child = spawn('git', [...GIT_BASE_ARGS, 'cat-file', '--batch'], {
      cwd: projectPath,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: cleanChildEnv(),
    });

    const errChunks: Buffer[] = [];
    let settled = false;
    let processedCount = 0;

    // Incremental parser state for `git cat-file --batch` stdout.
    let mode: 'header' | 'body' | 'skip-body' | 'trailing-nl' = 'header';
    let headerBuf = Buffer.alloc(0);
    let currentOid = '';
    let currentSize = 0;
    let remaining = 0;
    let bodyChunks: Buffer[] = [];

    const finish = (result: GitBatchResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const fail = (message: string): void => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore kill failures on already-exited child.
      }
      finish({ ok: false, error: message });
    };

    const timer = setTimeout(() => {
      fail('git cat-file --batch timed out');
    }, timeoutMs);

    const processChunk = (chunk: Buffer): void => {
      let offset = 0;
      while (offset < chunk.length && !settled) {
        if (mode === 'header') {
          const nlIdx = chunk.indexOf(0x0a, offset);
          if (nlIdx < 0) {
            headerBuf = headerBuf.length === 0 ? Buffer.from(chunk.subarray(offset)) : Buffer.concat([headerBuf, chunk.subarray(offset)]);
            if (headerBuf.length > 4096) {
              fail('git cat-file --batch emitted an unexpectedly long header line');
              return;
            }
            offset = chunk.length;
            continue;
          }
          const linePart = chunk.subarray(offset, nlIdx);
          const lineBuf = headerBuf.length === 0 ? linePart : Buffer.concat([headerBuf, linePart]);
          headerBuf = Buffer.alloc(0);
          offset = nlIdx + 1;

          const line = lineBuf.toString('utf8').trim();
          if (line.length === 0) continue;
          const parts = line.split(' ');
          if (parts.length >= 2 && parts[1] === 'missing') {
            processedCount += 1;
            onEntry({ oid: parts[0]!, status: 'missing' });
            continue;
          }
          if (parts.length !== 3 || parts[1] !== 'blob' || !/^\d+$/u.test(parts[2]!)) {
            fail(`unexpected git cat-file --batch header: ${line}`);
            return;
          }
          const oid = parts[0]!;
          const size = Number.parseInt(parts[2]!, 10);
          if (!Number.isSafeInteger(size) || size < 0) {
            fail(`invalid blob size in git cat-file --batch header: ${line}`);
            return;
          }
          currentOid = oid;
          currentSize = size;
          remaining = size;
          bodyChunks = [];
          if (size === 0) {
            processedCount += 1;
            onEntry({ oid: currentOid, status: 'blob', size: 0, data: Buffer.alloc(0) });
            mode = 'trailing-nl';
          } else if (size > maxBlobBytes) {
            mode = 'skip-body';
          } else {
            mode = 'body';
          }
        } else if (mode === 'body') {
          const take = Math.min(remaining, chunk.length - offset);
          bodyChunks.push(Buffer.from(chunk.subarray(offset, offset + take)));
          offset += take;
          remaining -= take;
          if (remaining === 0) {
            const data = bodyChunks.length === 1 ? bodyChunks[0]! : Buffer.concat(bodyChunks);
            bodyChunks = [];
            processedCount += 1;
            onEntry({ oid: currentOid, status: 'blob', size: currentSize, data });
            mode = 'trailing-nl';
          }
        } else if (mode === 'skip-body') {
          const skip = Math.min(remaining, chunk.length - offset);
          offset += skip;
          remaining -= skip;
          if (remaining === 0) {
            processedCount += 1;
            onEntry({ oid: currentOid, status: 'too-large', size: currentSize });
            mode = 'trailing-nl';
          }
        } else {
          // Consume single trailing '\n' after each object payload.
          if (chunk[offset] === 0x0a) {
            offset += 1;
          }
          mode = 'header';
        }
      }
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      if (settled) return;
      try {
        processChunk(chunk);
      } catch (error) {
        fail(`git cat-file --batch stream error: ${error instanceof Error ? error.message : String(error)}`);
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (!settled) errChunks.push(chunk);
    });
    child.stdin?.on('error', () => {
      // Handled via close/error events.
    });
    child.once('error', (error) => {
      finish({ ok: false, error: `git cat-file --batch error: ${error.message}` });
    });
    child.once('close', (code) => {
      if (settled) return;
      if (code !== 0) {
        const errText = Buffer.concat(errChunks).toString('utf8').trim();
        finish({ ok: false, error: errText || `git cat-file --batch exited with code ${String(code)}` });
        return;
      }
      if (mode === 'body' || mode === 'skip-body') {
        finish({ ok: false, error: 'git cat-file --batch ended mid-object' });
        return;
      }
      if (headerBuf.length > 0) {
        finish({ ok: false, error: 'git cat-file --batch ended with an incomplete header line' });
        return;
      }
      if (processedCount !== oids.length) {
        finish({
          ok: false,
          error: `git cat-file --batch emitted ${processedCount} of ${oids.length} requested object(s)`,
        });
        return;
      }
      finish({ ok: true, count: processedCount });
    });

    // Feed OIDs in bounded batches respecting stream backpressure.
    const BATCH_LINES = 512;
    let idx = 0;
    const writeNext = (): void => {
      if (settled || child.stdin === null) return;
      while (idx < oids.length) {
        const end = Math.min(idx + BATCH_LINES, oids.length);
        let block = '';
        for (let i = idx; i < end; i += 1) {
          block += `${oids[i]!}\n`;
        }
        idx = end;
        const ok = child.stdin.write(block, 'utf8');
        if (!ok) {
          child.stdin.once('drain', writeNext);
          return;
        }
      }
      child.stdin.end();
    };
    writeNext();
  });
}

/** List regular files inside a plain folder while enforcing symlink containment, credential withholding, and unreadability reporting. */
export function listFolderFiles(projectPath: string): ProjectFileListResult {
  const rootIntent = resolvePathIntent(path.resolve(projectPath));
  if (!rootIntent.resolved) {
    return { ok: false, error: `project path cannot be resolved (${rootIntent.reason}): ${rootIntent.detail}` };
  }
  const rootReal = rootIntent.realPath;
  const visitedDirs = new Set<string>();
  const stack: { readonly realDir: string; readonly displayRel: string }[] = [{ realDir: rootReal, displayRel: '.' }];
  const files: string[] = [];
  const withheldFiles: string[] = [];
  const unreadableDirs: { readonly path: string; readonly reason: string }[] = [];

  while (stack.length > 0) {
    const { realDir: current, displayRel } = stack.pop()!;
    if (visitedDirs.has(current)) continue;
    visitedDirs.add(current);

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code ?? 'unreadable';
      if (current === rootReal) {
        return {
          ok: false,
          error: `cannot list folder ${rootReal} (${code})`,
        };
      }
      unreadableDirs.push({
        path: displayRel,
        reason: `Cannot list directory ${displayRel} (${code}).`,
      });
      continue;
    }

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!;
      const childPath = path.join(current, entry.name);
      const rel = path.relative(rootReal, childPath).split(path.sep).join('/');
      const childIntent = resolvePathIntent(childPath);
      if (!childIntent.resolved) {
        if (rel.length > 0 && !rel.startsWith('..')) {
          unreadableDirs.push({
            path: rel,
            reason: `Cannot resolve path (${childIntent.reason}): ${childIntent.detail}`,
          });
        }
        continue;
      }
      if (!isWithinPath(rootReal, childIntent.realPath)) continue;
      let stats: fs.Stats;
      try {
        stats = fs.statSync(childIntent.realPath);
      } catch (cause) {
        const code = (cause as NodeJS.ErrnoException).code ?? 'unreadable';
        if (code !== 'ENOENT' && code !== 'ENOTDIR' && rel.length > 0 && !rel.startsWith('..')) {
          unreadableDirs.push({
            path: rel,
            reason: `Cannot inspect entry ${rel} (${code}).`,
          });
        }
        continue;
      }
      if (stats.isDirectory()) {
        if (!FOLDER_SKIP_DIRS.has(entry.name)) {
          stack.push({ realDir: childIntent.realPath, displayRel: rel || entry.name });
        }
      } else if (stats.isFile()) {
        if (rel.length === 0 || rel.startsWith('..')) continue;
        const resolvedRel = path.relative(rootReal, childIntent.realPath).split(path.sep).join('/');
        if (isCredentialPath(rel) || isCredentialPath(resolvedRel)) {
          withheldFiles.push(rel);
        } else {
          files.push(rel);
        }
      }
    }
  }

  files.sort();
  withheldFiles.sort();
  unreadableDirs.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return {
    ok: true,
    files,
    withheldFiles,
    unreadableDirs,
    complete: unreadableDirs.length === 0,
  };
}

function isGitAbsentError(stderr: string): boolean {
  return (
    /does not exist in\b/iu.test(stderr) ||
    /exists on disk, but not in\b/iu.test(stderr) ||
    /invalid object name\b/iu.test(stderr) ||
    /path ['"].+['"] does not exist/iu.test(stderr)
  );
}

/**
 * Read a single UTF-8 project file according to the pinned capture record.
 * - Refuses credential paths without opening them (`status: 'withheld'`).
 * - In `git` mode reads strictly via `git show <revision>:<relPath>` (never the working tree).
 * - In `folder` mode verifies path containment with `resolvePathIntent` + `isWithinPath` and attaches `sha256`.
 */
export async function readProjectFile(capture: CaptureRecord, relPath: string): Promise<ProjectFileRead> {
  const normalized = normalizeRelativePath(relPath);
  if (normalized === null) {
    return { status: 'unreadable', reason: `Invalid relative path ${JSON.stringify(relPath)}.` };
  }
  if (isCredentialPath(normalized)) {
    return {
      status: 'withheld',
      reason: 'Credential-bearing path is withheld without opening under site-contract secret rules.',
    };
  }

  if (capture.project.kind === 'git') {
    if (capture.revision === null) {
      return { status: 'unreadable', reason: 'Git capture record has null revision.' };
    }
    // Verify the pinned Git tree entry is a regular blob (never a tree directory, submodule, or 120000 symlink).
    const meta = await runAsyncCommandBuffer(
      'git',
      [...GIT_BASE_ARGS, 'ls-tree', '-z', '--full-tree', capture.revision, '--', normalized],
      capture.project.path,
      15_000,
      MAX_TEXT_FILE_BYTES,
    );
    if (meta.code !== 0) {
      if (isGitAbsentError(meta.stderr)) {
        return { status: 'absent', reason: 'No such file at the pinned revision.' };
      }
      return {
        status: 'unreadable',
        reason: meta.stderr ? `git ls-tree failed: ${meta.stderr}` : `git ls-tree exited with code ${String(meta.code)}.`,
      };
    }
    const metaEntries = meta.stdout.toString('utf8').split('\0').filter((e) => e.length > 0);
    let matchedMode: string | null = null;
    let matchedType: string | null = null;
    for (let i = 0; i < metaEntries.length; i += 1) {
      const entry = metaEntries[i]!;
      const tab = entry.indexOf('\t');
      if (tab < 0) continue;
      const entryPath = entry.slice(tab + 1);
      if (entryPath !== normalized) continue;
      const header = entry.slice(0, tab);
      const firstSpace = header.indexOf(' ');
      const secondSpace = firstSpace >= 0 ? header.indexOf(' ', firstSpace + 1) : -1;
      if (firstSpace < 0 || secondSpace < 0) continue;
      matchedMode = header.slice(0, firstSpace);
      matchedType = header.slice(firstSpace + 1, secondSpace);
      break;
    }
    if (matchedType === null || matchedMode === null) {
      return { status: 'absent', reason: 'No such file at the pinned revision.' };
    }
    if (matchedType !== 'blob') {
      return { status: 'unreadable', reason: `Git entry at ${normalized} is a ${matchedType}, not a regular blob.` };
    }
    if (matchedMode === '120000') {
      return { status: 'unreadable', reason: `Git entry at ${normalized} is a symbolic link (mode 120000), not a regular blob.` };
    }

    const res = await runAsyncCommandBuffer(
      'git',
      [...GIT_BASE_ARGS, 'show', `${capture.revision}:${normalized}`],
      capture.project.path,
      15_000,
      MAX_TEXT_FILE_BYTES,
    );
    if (res.exceededLimit) {
      return { status: 'unreadable', reason: `File exceeds the ${MAX_TEXT_FILE_BYTES} byte read limit.` };
    }
    if (res.code !== 0) {
      if (isGitAbsentError(res.stderr)) {
        return { status: 'absent', reason: 'No such file at the pinned revision.' };
      }
      return {
        status: 'unreadable',
        reason: res.stderr ? `git show failed: ${res.stderr}` : `git show exited with code ${String(res.code)}.`,
      };
    }
    if (res.stdout.includes(0)) {
      return { status: 'unreadable', reason: 'File appears to be binary (contains NUL byte).' };
    }
    const decoded = decodeUtf8(res.stdout);
    if (decoded === undefined) {
      return { status: 'unreadable', reason: 'File is not valid UTF-8 text.' };
    }
    return { status: 'read', content: decoded };
  }

  // Plain-folder mode: verify path containment, check resolved target against credential rules, read UTF-8 bytes, and attach SHA-256.
  const rootIntent = resolvePathIntent(path.resolve(capture.project.path));
  if (!rootIntent.resolved) {
    return {
      status: 'unreadable',
      reason: `Pinned project path cannot be resolved (${rootIntent.reason}): ${rootIntent.detail}`,
    };
  }
  const candidate = path.resolve(rootIntent.realPath, normalized);
  const fileIntent = resolvePathIntent(candidate);
  if (!fileIntent.resolved) {
    return {
      status: 'unreadable',
      reason: `File path cannot be resolved (${fileIntent.reason}): ${fileIntent.detail}`,
    };
  }
  if (!isWithinPath(rootIntent.realPath, fileIntent.realPath)) {
    return {
      status: 'unreadable',
      reason: 'File path escapes the pinned project directory.',
    };
  }
  const resolvedRel = path.relative(rootIntent.realPath, fileIntent.realPath).split(path.sep).join('/');
  if (isCredentialPath(resolvedRel)) {
    return {
      status: 'withheld',
      reason: 'Credential-bearing target path is withheld without opening under site-contract secret rules.',
    };
  }
  let stats: fs.Stats;
  try {
    stats = fs.statSync(fileIntent.realPath);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return { status: 'absent', reason: 'No such file in the pinned project folder.' };
    }
    return { status: 'unreadable', reason: `Cannot inspect file (${code}).` };
  }
  if (!stats.isFile()) {
    return { status: 'unreadable', reason: 'Target path is not a regular file.' };
  }
  if (stats.size > MAX_TEXT_FILE_BYTES) {
    return { status: 'unreadable', reason: `File exceeds the ${MAX_TEXT_FILE_BYTES} byte read limit.` };
  }
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(fileIntent.realPath);
  } catch (cause) {
    return {
      status: 'unreadable',
      reason: `Cannot read file (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'}).`,
    };
  }
  if (bytes.includes(0)) {
    return { status: 'unreadable', reason: 'File appears to be binary (contains NUL byte).' };
  }
  const decoded = decodeUtf8(bytes);
  if (decoded === undefined) {
    return { status: 'unreadable', reason: 'File is not valid UTF-8 text.' };
  }
  return { status: 'read', content: decoded, sha256: sha256(bytes) };
}
