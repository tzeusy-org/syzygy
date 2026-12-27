// Reusable pinned-project read layer for `syzygy site` surface adapters.
// Enforces async child processes, allowlisted Git environments, read-only pinned revisions,
// bounded stderr, folder symlink containment, and fail-closed credential-path withholding.
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { decodeUtf8, sha256 } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import { isWithinPath, type CaptureRecord } from './contract.js';
import { screenDiagnostic } from './screen.js';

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
  readonly abortedError?: string;
}

interface RunCommandBufferOptions {
  readonly stdinLines?: readonly string[];
  readonly stdinText?: string;
  readonly onStdoutChunk?: (chunk: Buffer, fail: (error: string) => void) => void;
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
      readonly skippedDirs?: readonly string[];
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
  '--no-replace-objects',
  '-c', 'core.fsmonitor=false',
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'core.autocrlf=false',
  '-c', 'log.showSignature=false',
  '-c', 'protocol.allow=never',
  '-c', 'core.sshCommand=false',
  '-c', 'core.askPass=',
  '-c', 'credential.helper=',
  '-c', 'core.pager=cat',
  '-c', 'gc.auto=0',
] as const;

const MAX_TEXT_FILE_BYTES = 4 * 1024 * 1024;
const MAX_LIST_BYTES = 64 * 1024 * 1024;
const MAX_STDERR_BYTES = 64 * 1024;

const CREDENTIAL_EXACT_BASENAMES = new Set([
  '.env',
  '.envrc',
  '.npmrc',
  '.pypirc',
  '.netrc',
  '.htpasswd',
  '.pgpass',
  '.git-credentials',
  '.authinfo',
  '.vault-token',
  'credentials',
  'credentials.json',
  'application_default_credentials.json',
  'secrets.json',
  'secrets.yaml',
  'secrets.yml',
  'secrets.toml',
]);

const ALLOWED_ENV_EXAMPLES = new Set(['.env.example', '.env.sample', '.env.template']);
const CREDENTIAL_EXT_RE = /\.(?:pem|key|p8|ppk|p12|pfx|jks|keystore|kdbx|tfvars|tfstate)$/u;
const TFSTATE_VARIANT_RE = /\.tfstate\.[^/]+$/u;
const SSH_KEY_RE = /^id_(?:rsa|ed25519|ecdsa|dsa)/u;
const CLIENT_OR_SERVICE_ACCOUNT_RE = /^(?:service-account|client_secret_).*\.json$/u;
const SECRETS_ENC_RE = /^secrets\.enc\..+$/u;

const FOLDER_SKIP_DIRS = new Set(['.git', 'node_modules', 'dist']);

/** Strict allowlist environment for every local read-only Git subprocess (SEC-3). */
function cleanGitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_ATTR_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_LAZY_FETCH: '1',
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_ALLOW_PROTOCOL: '',
  };
  if (process.env['PATH'] !== undefined) {
    env['PATH'] = process.env['PATH'];
  }
  return env;
}

/**
 * Isolated environment for HTTPS-only `git ls-remote` executed from a neutral non-repo directory
 * so untrusted `<repoRoot>/.git/config` (`http.proxy`, `url.*.insteadOf`, `http.cookieFile`,
 * `http.extraHeader`, `protocol.ext.allow`) is NEVER read.
 */
function isolatedHttpsGitEnv(neutralDir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    LC_ALL: 'C',
    GIT_CEILING_DIRECTORIES: neutralDir,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_ATTR_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_NO_LAZY_FETCH: '1',
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_ALLOW_PROTOCOL: 'https',
  };
  if (process.env['PATH'] !== undefined) {
    env['PATH'] = process.env['PATH'];
  }
  return env;
}

/** Sanitized environment for signed-in external CLIs (`bd`, `gh`): preserves PATH/HOME/XDG while stripping all `GIT_*` variables. */
function cleanExternalToolEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) delete env[key];
  }
  env['LC_ALL'] = 'C';
  env['GIT_TERMINAL_PROMPT'] = '0';
  env['GIT_OPTIONAL_LOCKS'] = '0';
  env['GIT_NO_LAZY_FETCH'] = '1';
  env['GIT_NO_REPLACE_OBJECTS'] = '1';
  return env;
}

function formatBoundedStderr(chunks: readonly Buffer[], truncated: boolean): string {
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!truncated) return text;
  return text.length > 0
    ? `${text} [stderr truncated at ${MAX_STDERR_BYTES} bytes]`
    : `[stderr truncated at ${MAX_STDERR_BYTES} bytes]`;
}

function runAsyncCommandBuffer(
  command: string,
  args: readonly string[],
  cwd: string,
  timeoutMs: number,
  maxStdoutBytes: number,
  env: NodeJS.ProcessEnv,
  options?: RunCommandBufferOptions,
): Promise<CommandBufferOutput> {
  const hasStdin = options?.stdinLines !== undefined || options?.stdinText !== undefined;
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      stdio: [hasStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      env,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outBytes = 0;
    let errBytes = 0;
    let errTruncated = false;
    let settled = false;
    let exceededLimit = false;
    const finish = (result: CommandBufferOutput): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const abortWithError = (message: string): void => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore kill failures on already-exited child.
      }
      finish({
        code: null,
        stdout: Buffer.alloc(0),
        stderr: message,
        exceededLimit,
        abortedError: message,
      });
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore kill failures on already-exited child.
      }
      finish({
        code: null,
        stdout: Buffer.concat(out),
        stderr: 'command timed out',
        exceededLimit,
        abortedError: 'command timed out',
      });
    }, timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => {
      if (settled) return;
      if (options?.onStdoutChunk !== undefined) {
        try {
          options.onStdoutChunk(chunk, abortWithError);
        } catch (error) {
          abortWithError(error instanceof Error ? error.message : String(error));
        }
        return;
      }
      outBytes += chunk.length;
      if (outBytes > maxStdoutBytes) {
        exceededLimit = true;
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore kill failures on already-exited child.
        }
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
      if (settled) return;
      if (errBytes < MAX_STDERR_BYTES) {
        const remaining = MAX_STDERR_BYTES - errBytes;
        if (chunk.length > remaining) {
          err.push(Buffer.from(chunk.subarray(0, remaining)));
          errBytes = MAX_STDERR_BYTES;
          errTruncated = true;
        } else {
          err.push(chunk);
          errBytes += chunk.length;
        }
      } else {
        errTruncated = true;
      }
    });
    if (hasStdin && child.stdin !== null) {
      child.stdin.on('error', () => {
        // Handled via close/error events.
      });
      if (options?.stdinText !== undefined) {
        child.stdin.end(options.stdinText, 'utf8');
      } else if (options?.stdinLines !== undefined) {
        const lines = options.stdinLines;
        const BATCH_LINES = 512;
        let idx = 0;
        const writeNext = (): void => {
          if (settled || child.stdin === null) return;
          while (idx < lines.length) {
            const end = Math.min(idx + BATCH_LINES, lines.length);
            let block = '';
            for (let i = idx; i < end; i += 1) {
              block += `${lines[i]!}\n`;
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
      }
    }
    child.once('error', (error) => {
      finish({ code: null, stdout: Buffer.alloc(0), stderr: error.message, exceededLimit: false, abortedError: error.message });
    });
    child.once('close', (code) => {
      finish({
        code,
        stdout: options?.onStdoutChunk !== undefined ? Buffer.alloc(0) : Buffer.concat(out, outBytes),
        stderr: formatBoundedStderr(err, errTruncated),
        exceededLimit,
      });
    });
  });
}

/** Run an external command asynchronously with sanitized environment, bounded stderr, and timeout. */
export async function runAsyncCommand(
  command: string,
  args: readonly string[],
  cwd: string,
  timeoutMs = 15_000,
): Promise<CommandOutput> {
  const env = command === 'git' ? cleanGitEnv() : cleanExternalToolEnv();
  const res = await runAsyncCommandBuffer(command, args, cwd, timeoutMs, MAX_LIST_BYTES, env);
  return {
    code: res.code,
    stdout: res.stdout.toString('utf8'),
    stderr: res.stderr,
  };
}

/** Run read-only Git with allowlisted environment, no locks/fsmonitor/hooks/replace-objects/protocols/credentials/ssh. */
export function runGit(cwd: string, args: readonly string[], timeoutMs = 15_000): Promise<CommandOutput> {
  return runAsyncCommandBuffer(
    'git',
    [...GIT_BASE_ARGS, ...args],
    cwd,
    timeoutMs,
    MAX_LIST_BYTES,
    cleanGitEnv(),
  ).then((res) => ({
    code: res.code,
    stdout: res.stdout.toString('utf8'),
    stderr: res.stderr,
  }));
}

/**
 * Run `git ls-remote --symref -- <httpsUrl> HEAD` from a fresh empty temporary directory
 * with `GIT_CEILING_DIRECTORIES` set to its parent, `GIT_ALLOW_PROTOCOL=https`, no system/global/repo config,
 * and `GIT_DIR` unset so neither `<repoRoot>/.git/config` nor any hostile parent-temp-dir `.git` can ever be read.
 */
export async function runIsolatedHttpsLsRemote(
  httpsUrl: string,
  timeoutMs = 15_000,
): Promise<CommandOutput> {
  const trimmed = httpsUrl.trim();
  if (!/^https:\/\/[^\s]+$/iu.test(trimmed) || trimmed.includes('@') || trimmed.includes('\0')) {
    return { code: 2, stdout: '', stderr: 'invalid HTTPS remote URL' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { code: 2, stdout: '', stderr: 'invalid HTTPS remote URL' };
  }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '' || parsed.hostname === '') {
    return { code: 2, stdout: '', stderr: 'invalid HTTPS remote URL' };
  }

  let neutralCwd: string;
  try {
    neutralCwd = fs.mkdtempSync(path.join(os.tmpdir(), 'syzygy-lsremote-'));
  } catch (cause) {
    return {
      code: 2,
      stdout: '',
      stderr: `cannot create isolated ls-remote directory (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`,
    };
  }

  try {
    let neutralReal = neutralCwd;
    try {
      neutralReal = fs.realpathSync(neutralCwd);
    } catch {
      // Keep neutralCwd if realpath fails.
    }
    const ceilingDir = path.dirname(neutralReal);

    const res = await runAsyncCommandBuffer(
      'git',
      [
        '--no-optional-locks',
        '-c', 'protocol.allow=never',
        '-c', 'protocol.https.allow=always',
        '-c', 'credential.helper=',
        '-c', 'core.sshCommand=false',
        '-c', 'core.askPass=',
        'ls-remote',
        '--symref',
        '--',
        trimmed,
        'HEAD',
      ],
      neutralReal,
      timeoutMs,
      MAX_LIST_BYTES,
      isolatedHttpsGitEnv(ceilingDir),
    );
    return {
      code: res.code,
      stdout: res.stdout.toString('utf8'),
      stderr: res.stderr,
    };
  } finally {
    try {
      fs.rmSync(neutralCwd, { recursive: true, force: true });
    } catch {
      // Ignore temporary directory cleanup errors.
    }
  }
}

/**
 * Batch-query exact Git object sizes from the object database via ONE `git cat-file --batch-check=%(objectsize)`.
 * Pure object-database read — opens zero working-tree files.
 */
export async function readGitObjectSizesBatch(
  projectPath: string,
  oids: readonly string[],
  timeoutMs = 30_000,
): Promise<
  | { readonly ok: true; readonly sizes: ReadonlyMap<string, number> }
  | { readonly ok: false; readonly error: string }
> {
  const uniqueOids = [...new Set(oids)];
  if (uniqueOids.length === 0) {
    return { ok: true, sizes: new Map() };
  }

  const res = await runAsyncCommandBuffer(
    'git',
    [...GIT_BASE_ARGS, 'cat-file', '--batch-check=%(objectsize)'],
    projectPath,
    timeoutMs,
    MAX_LIST_BYTES,
    cleanGitEnv(),
    { stdinLines: uniqueOids },
  );
  if (res.exceededLimit) {
    return { ok: false, error: `git cat-file --batch-check exceeded ${MAX_LIST_BYTES} byte limit` };
  }
  if (res.abortedError !== undefined) {
    return { ok: false, error: `git cat-file --batch-check: ${res.abortedError}` };
  }
  if (res.code !== 0) {
    return {
      ok: false,
      error: screenDiagnostic(res.stderr, `git cat-file --batch-check exited with code ${String(res.code)}`),
    };
  }
  const raw = res.stdout.toString('utf8');
  const lines = raw.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length !== uniqueOids.length) {
    return {
      ok: false,
      error: `git cat-file --batch-check emitted ${lines.length} line(s) for ${uniqueOids.length} object(s)`,
    };
  }
  const sizes = new Map<string, number>();
  for (let i = 0; i < uniqueOids.length; i += 1) {
    const line = lines[i]!.trim();
    if (/^\d+$/u.test(line)) {
      const parsed = Number.parseInt(line, 10);
      if (Number.isSafeInteger(parsed) && parsed >= 0) {
        sizes.set(uniqueOids[i]!, parsed);
      }
    }
  }
  return { ok: true, sizes };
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
 * Blocks keystores, private keys, `.env*`/`*.env` (except example/sample/template), Terraform vars/state,
 * SSH/GnuPG trees, credential configs, and structured secret files while allowing prose doctrine/policy Markdown files.
 */
export function isCredentialPath(relPath: string): boolean {
  const unix = relPath.replaceAll('\\', '/').replace(/^\.\//u, '').replace(/^\/+/u, '').toLowerCase();
  if (unix.length === 0) return false;
  if (
    unix === '.ssh' ||
    unix.startsWith('.ssh/') ||
    unix.includes('/.ssh/') ||
    unix === '.gnupg' ||
    unix.startsWith('.gnupg/') ||
    unix.includes('/.gnupg/')
  ) {
    return true;
  }
  const slash = unix.lastIndexOf('/');
  const base = slash >= 0 ? unix.slice(slash + 1) : unix;
  if (base.length === 0) return false;

  if (base.startsWith('.env.')) {
    return !ALLOWED_ENV_EXAMPLES.has(base);
  }
  if (base.endsWith('.env')) {
    return true;
  }
  if (/\.env\.[^/]+$/u.test(base)) {
    return !/\.(?:example|sample|template)$/u.test(base);
  }
  if (CREDENTIAL_EXACT_BASENAMES.has(base)) return true;
  if (CREDENTIAL_EXT_RE.test(base) || base.endsWith('.tfvars.json') || TFSTATE_VARIANT_RE.test(base)) return true;
  if (SSH_KEY_RE.test(base) && !base.endsWith('.pub')) return true;
  if (CLIENT_OR_SERVICE_ACCOUNT_RE.test(base)) return true;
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
    cleanGitEnv(),
  );
  if (res.exceededLimit) {
    return { ok: false, error: `git ls-tree exceeded size limit: ${screenDiagnostic(res.stderr, 'output exceeded size limit')}` };
  }
  if (res.code !== 0) {
    return {
      ok: false,
      error: screenDiagnostic(res.stderr, `git ls-tree exited with code ${String(res.code)}`),
    };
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
 * Never buffers blobs larger than `maxBlobBytes` in memory, bounds stderr, and never spreads large arrays into call args.
 */
export async function readGitBlobsBatch(
  projectPath: string,
  oids: readonly string[],
  maxBlobBytes: number,
  onEntry: (entry: GitBatchBlobEntry) => void,
  timeoutMs = 60_000,
): Promise<GitBatchResult> {
  if (oids.length === 0) {
    return { ok: true, count: 0 };
  }

  // Incremental parser state for `git cat-file --batch` stdout (object container avoids TS closure narrowing).
  const state: {
    processedCount: number;
    mode: 'header' | 'body' | 'skip-body' | 'trailing-nl';
    headerBuf: Buffer;
    currentOid: string;
    currentSize: number;
    remaining: number;
    bodyChunks: Buffer[];
  } = {
    processedCount: 0,
    mode: 'header',
    headerBuf: Buffer.alloc(0),
    currentOid: '',
    currentSize: 0,
    remaining: 0,
    bodyChunks: [],
  };

  const res = await runAsyncCommandBuffer(
    'git',
    [...GIT_BASE_ARGS, 'cat-file', '--batch'],
    projectPath,
    timeoutMs,
    MAX_LIST_BYTES,
    cleanGitEnv(),
    {
      stdinLines: oids,
      onStdoutChunk: (chunk, fail) => {
        let offset = 0;
        while (offset < chunk.length) {
          if (state.mode === 'header') {
            const nlIdx = chunk.indexOf(0x0a, offset);
            if (nlIdx < 0) {
              state.headerBuf =
                state.headerBuf.length === 0
                  ? Buffer.from(chunk.subarray(offset))
                  : Buffer.concat([state.headerBuf, chunk.subarray(offset)]);
              if (state.headerBuf.length > 4096) {
                fail('git cat-file --batch emitted an unexpectedly long header line');
                return;
              }
              offset = chunk.length;
              continue;
            }
            const linePart = chunk.subarray(offset, nlIdx);
            const lineBuf = state.headerBuf.length === 0 ? linePart : Buffer.concat([state.headerBuf, linePart]);
            state.headerBuf = Buffer.alloc(0);
            offset = nlIdx + 1;

            const line = lineBuf.toString('utf8').trim();
            if (line.length === 0) continue;
            const parts = line.split(' ');
            if (parts.length >= 2 && parts[1] === 'missing') {
              state.processedCount += 1;
              onEntry({ oid: parts[0]!, status: 'missing' });
              continue;
            }
            if (parts.length !== 3 || parts[1] !== 'blob' || !/^\d+$/u.test(parts[2]!)) {
              fail(`unexpected git cat-file --batch header: ${screenDiagnostic(line, 'malformed header')}`);
              return;
            }
            const oid = parts[0]!;
            const size = Number.parseInt(parts[2]!, 10);
            if (!Number.isSafeInteger(size) || size < 0) {
              fail('invalid blob size in git cat-file --batch header');
              return;
            }
            state.currentOid = oid;
            state.currentSize = size;
            state.remaining = size;
            state.bodyChunks = [];
            if (size === 0) {
              state.processedCount += 1;
              onEntry({ oid: state.currentOid, status: 'blob', size: 0, data: Buffer.alloc(0) });
              state.mode = 'trailing-nl';
            } else if (size > maxBlobBytes) {
              state.mode = 'skip-body';
            } else {
              state.mode = 'body';
            }
          } else if (state.mode === 'body') {
            const take = Math.min(state.remaining, chunk.length - offset);
            state.bodyChunks.push(Buffer.from(chunk.subarray(offset, offset + take)));
            offset += take;
            state.remaining -= take;
            if (state.remaining === 0) {
              const data = state.bodyChunks.length === 1 ? state.bodyChunks[0]! : Buffer.concat(state.bodyChunks);
              state.bodyChunks = [];
              state.processedCount += 1;
              onEntry({ oid: state.currentOid, status: 'blob', size: state.currentSize, data });
              state.mode = 'trailing-nl';
            }
          } else if (state.mode === 'skip-body') {
            const skip = Math.min(state.remaining, chunk.length - offset);
            offset += skip;
            state.remaining -= skip;
            if (state.remaining === 0) {
              state.processedCount += 1;
              onEntry({ oid: state.currentOid, status: 'too-large', size: state.currentSize });
              state.mode = 'trailing-nl';
            }
          } else {
            // Consume single trailing '\n' after each object payload.
            if (chunk[offset] === 0x0a) {
              offset += 1;
            }
            state.mode = 'header';
          }
        }
      },
    },
  );

  if (res.abortedError !== undefined) {
    return {
      ok: false,
      error: res.abortedError === 'command timed out' ? 'git cat-file --batch timed out' : res.abortedError,
    };
  }
  if (res.code !== 0) {
    return {
      ok: false,
      error: screenDiagnostic(res.stderr, `git cat-file --batch exited with code ${String(res.code)}`),
    };
  }
  if (state.mode === 'body' || state.mode === 'skip-body') {
    return { ok: false, error: 'git cat-file --batch ended mid-object' };
  }
  if (state.headerBuf.length > 0) {
    return { ok: false, error: 'git cat-file --batch ended with an incomplete header line' };
  }
  if (state.processedCount !== oids.length) {
    return {
      ok: false,
      error: `git cat-file --batch emitted ${state.processedCount} of ${oids.length} requested object(s)`,
    };
  }
  return { ok: true, count: state.processedCount };
}

/** List regular files inside a plain folder while enforcing symlink containment, credential withholding, skipped-dir disclosure, and unreadability reporting. */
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
  const skippedDirs: string[] = [];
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
      const withinRel = rel.length > 0 && isWithinPath(rootReal, childPath);
      const childIntent = resolvePathIntent(childPath);
      if (!childIntent.resolved) {
        if (withinRel) {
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
        if (code !== 'ENOENT' && code !== 'ENOTDIR' && withinRel) {
          unreadableDirs.push({
            path: rel,
            reason: `Cannot inspect entry ${rel} (${code}).`,
          });
        }
        continue;
      }
      if (stats.isDirectory()) {
        if (FOLDER_SKIP_DIRS.has(entry.name)) {
          skippedDirs.push(rel || entry.name);
        } else {
          stack.push({ realDir: childIntent.realPath, displayRel: rel || entry.name });
        }
      } else if (stats.isFile()) {
        if (!withinRel) continue;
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
  skippedDirs.sort();
  unreadableDirs.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return {
    ok: true,
    files,
    withheldFiles,
    skippedDirs,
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
      cleanGitEnv(),
    );
    if (meta.code !== 0) {
      if (isGitAbsentError(meta.stderr)) {
        return { status: 'absent', reason: 'No such file at the pinned revision.' };
      }
      return {
        status: 'unreadable',
        reason: screenDiagnostic(
          meta.stderr ? `git ls-tree failed: ${meta.stderr}` : '',
          `git ls-tree exited with code ${String(meta.code)}.`,
        ),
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
      cleanGitEnv(),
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
        reason: screenDiagnostic(
          res.stderr ? `git show failed: ${res.stderr}` : '',
          `git show exited with code ${String(res.code)}.`,
        ),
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
