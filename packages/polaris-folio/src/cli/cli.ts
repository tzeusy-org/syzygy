#!/usr/bin/env node
// One-shot Polaris Folio CLI (`polaris <repo-or-url>` plus serve, build, validate, verify-branches, benchmark, atlas).
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, hostname } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleAtlas, stripEditionGeometry, type FolioBundleFiles } from '../core/bundle.js';
import type { PolarisFolioEditionInput } from '../core/edition.js';
import { validateAtlasInput, validateEdition } from '../core/validate.js';
import { InterruptedError, runAuthorSession, validateModelName } from './author.js';
import { renderBenchmarkMarkdown, runBenchmark, type BenchmarkSubjectSpec } from './benchmark.js';
import { buildSyntheticTwoDecisionFixture, verifyBranches } from './branch-verify.js';
import {
  collectReferencedPaths,
  readPinnedSources,
  redactTargetUrl,
  resolveTargetRepository,
  type ResolvedRepository,
} from './git-pin.js';
import { createEditionTextScreener, loadScreeningPolicy, type LoadedScreeningPolicy } from './screen.js';
import { startFolioServer, validateAllowHost, validateServeHost } from './serve.js';

export const POLARIS_CLI_VERSION = '1.0.0' as const;

export interface CliIo {
  readonly stdout: (msg: string) => void;
  readonly stderr: (msg: string) => void;
}

const DEFAULT_IO: CliIo = {
  stdout: (msg) => process.stdout.write(`${msg}\n`),
  stderr: (msg) => process.stderr.write(`${msg}\n`),
};

function usage(): string {
  return `polaris ${POLARIS_CLI_VERSION} — One-shot Polaris Folio CLI

Usage:
  polaris <repo-or-url> [--commit <rev>] [--journey <topic>] [--out <dir>] [--save-edition <json>]
                        [--edition <json> | --stand-in <dir>] [--collection-href <href>]
                        [--model <id>] [--timeout <sec>] [--quiet]
                        [--serve] [--host <ip>] [--port <n>] [--allow-host <node.ts.net>]
  polaris serve <dir> [--host <ip>] [--port <n>] [--allow-host <node.ts.net>]
  polaris build <edition.json> --repo <path> [--commit <rev>] --out <dir> [--collection-href <href>]
  polaris validate <edition.json> --repo <path> [--commit <rev>]
  polaris verify-branches --synthetic
  polaris verify-branches <edition.json> --repo <path> [--commit <rev>]
  polaris benchmark [--corpus <json>] [--browser] [--json <path>] [--md <path>]
  polaris atlas --entries <json> --out <dir> [--title <text>] [--subtitle <text>]

Defaults & Notes:
  --out             $XDG_CACHE_HOME/polaris-folio/<repo>-<sha8> (or ~/.cache/polaris-folio/...)
  --host / --port   127.0.0.1 / 8765 (loopback only under SEC-1)
  --allow-host      Optional *.ts.net MagicDNS hostname accepted via reverse-proxied \`tailscale serve\`
  --timeout         300 seconds per live author turn (range: 10..1800)
  Live authoring    Requires \`claude\` on PATH; materializes only SEC-5 screened pinned files before egress.
  --stand-in <dir>  Reads attempt-1.json (and optional repair.json or attempt-2.json) without calling a provider.
  Output contract   On success (exit 0), \`validate\`, \`build\`, \`verify-branches\`, and one-shot runs emit one JSON
                    document on stdout (progress and \`--serve\` banners go to stderr). Validation/authoring failures
                    emit structured JSON diagnostics on stderr (exit 1); argument/usage errors emit plain text on
                    stderr (exit 2); \`verify-branches\` returns exit 3 on \`unknown\`; SIGINT/SIGTERM return 130/143.

Examples:
  polaris /path/to/repo --journey "request lifecycle" --out ./folio-out --serve
  polaris build edition.json --repo /path/to/repo --out ./folio-out
  polaris serve ./folio-out --port 8765 --allow-host my-box.tailnet.ts.net
`;
}

const BOOLEAN_FLAGS = new Set(['serve', 'browser', 'synthetic', 'quiet', 'help', 'version']);
const VALUE_FLAGS = new Set([
  'commit',
  'journey',
  'out',
  'save-edition',
  'edition',
  'stand-in',
  'collection-href',
  'model',
  'timeout',
  'host',
  'port',
  'allow-host',
  'repo',
  'corpus',
  'json',
  'md',
  'entries',
  'title',
  'subtitle',
]);

interface ParsedArgs {
  readonly positionals: string[];
  readonly flags: Record<string, string | boolean>;
  readonly error?: string;
}

function parseArgv(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i]!;
    if (tok === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      const key = eq !== -1 ? tok.slice(2, eq) : tok.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        if (eq !== -1) return { positionals, flags, error: `Flag --${key} does not accept a value` };
        flags[key] = true;
      } else if (VALUE_FLAGS.has(key)) {
        if (eq !== -1) {
          const val = tok.slice(eq + 1);
          if (val.length === 0) return { positionals, flags, error: `Flag --${key} requires a non-empty value` };
          flags[key] = val;
        } else {
          const next = argv[i + 1];
          if (next === undefined || next.startsWith('--')) {
            return { positionals, flags, error: `Flag --${key} requires a value` };
          }
          flags[key] = next;
          i += 1;
        }
      } else {
        return { positionals, flags, error: `Unknown flag --${key}` };
      }
    } else if (tok === '-h') {
      flags['help'] = true;
    } else if (tok === '-v') {
      flags['version'] = true;
    } else if (tok === '-q') {
      flags['quiet'] = true;
    } else if (tok.startsWith('-')) {
      return { positionals, flags, error: `Unknown flag ${tok}` };
    } else {
      positionals.push(tok);
    }
  }
  return { positionals, flags };
}

function strFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function parsePort(portStr: string | undefined, defaultPort: number): number {
  if (portStr === undefined) return defaultPort;
  if (!/^\d+$/u.test(portStr)) {
    throw new Error(`Invalid --port ${JSON.stringify(portStr)}: expected an integer in 0..65535`);
  }
  const port = Number(portStr);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid --port ${JSON.stringify(portStr)}: expected an integer in 0..65535`);
  }
  return port;
}

function parseTimeoutMs(timeoutStr: string | undefined): number | undefined {
  if (timeoutStr === undefined) return undefined;
  if (!/^\d+$/u.test(timeoutStr)) {
    throw new Error(`Invalid --timeout ${JSON.stringify(timeoutStr)}: expected integer seconds in 10..1800`);
  }
  const secs = Number(timeoutStr);
  if (!Number.isInteger(secs) || secs < 10 || secs > 1800) {
    throw new Error(`Invalid --timeout ${JSON.stringify(timeoutStr)}: expected integer seconds in 10..1800`);
  }
  return secs * 1000;
}

/**
 * Canonicalizes a path in exact POSIX top-down order (including non-existent tails, dangling symlinks,
 * and relative `../` symlinks reached through symlinked ancestor directories).
 */
function canonicalizePath(targetPath: string): string {
  const abs = resolve(targetPath);
  const parsed = parse(abs);
  let current = parsed.root;
  const queue = abs.slice(parsed.root.length).split(sep).filter((s) => s.length > 0);
  let hops = 0;

  while (queue.length > 0) {
    const seg = queue.shift()!;
    if (seg === '.') continue;
    if (seg === '..') {
      current = dirname(current);
      continue;
    }
    const next = join(current, seg);
    let st;
    try {
      st = lstatSync(next);
    } catch {
      current = next;
      while (queue.length > 0) {
        const rem = queue.shift()!;
        if (rem === '.') continue;
        if (rem === '..') current = dirname(current);
        else current = join(current, rem);
      }
      return current;
    }
    if (st.isSymbolicLink()) {
      hops += 1;
      if (hops > 40) {
        throw new Error(`SEC-4 refusal: symlink depth limit exceeded while resolving ${targetPath}`);
      }
      const linkTarget = readlinkSync(next);
      if (isAbsolute(linkTarget)) {
        const lp = parse(linkTarget);
        current = lp.root;
        const linkSegs = linkTarget.slice(lp.root.length).split(sep).filter((s) => s.length > 0);
        queue.unshift(...linkSegs);
      } else {
        const linkSegs = linkTarget.split(sep).filter((s) => s.length > 0);
        queue.unshift(...linkSegs);
      }
      continue;
    }
    current = next;
  }
  return current;
}

function isSameOrInside(candidatePath: string, containerDir: string): boolean {
  const c = canonicalizePath(candidatePath);
  const root = canonicalizePath(containerDir);
  return c === root || c.startsWith(`${root}${sep}`);
}

function readAndParseJsonFile(filePath: string, label: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      throw new Error(`File not found (${label}): ${filePath}`);
    }
    throw new Error(`Cannot read ${label} ${filePath} (${code ?? 'I/O error'})`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    // Never echo raw JSON snippets in SyntaxError messages (avoids leaking secret-shaped tokens locally).
    throw new Error(`Invalid JSON syntax in ${label}`);
  }
}

function assertNotWritingIntoSubjectRepo(outPath: string, repo: ResolvedRepository, label: string): void {
  const forbiddenDirs: string[] = [];
  if (!repo.isRemoteClone) forbiddenDirs.push(repo.repoDir);
  if (repo.localOriginDir !== undefined) forbiddenDirs.push(repo.localOriginDir);
  for (const dir of forbiddenDirs) {
    if (isSameOrInside(outPath, dir)) {
      throw new Error(
        `SEC-4 refusal: ${label} (${resolve(outPath)}) must not write inside the target repository (${resolve(dir)})`,
      );
    }
  }
}

const BUNDLE_FILE_NAMES: readonly (keyof FolioBundleFiles)[] = [
  'index.html',
  'polaris.css',
  'polaris.js',
  'edition.js',
  'manifest.json',
];

function assertSaveEditionNoCollision(saveEditionPath: string, outDir: string): void {
  const saveCanon = canonicalizePath(saveEditionPath);
  const outCanon = canonicalizePath(outDir);
  for (const name of BUNDLE_FILE_NAMES) {
    if (saveCanon === join(outCanon, name)) {
      throw new Error(`Refusing --save-edition (${resolve(saveEditionPath)}): collides with bundle file ${name} inside --out`);
    }
  }
}

function defaultCacheOutDir(repoName: string, commit: string): string {
  const cacheRoot = process.env['XDG_CACHE_HOME']?.trim() || join(homedir(), '.cache');
  const safeName = repoName.replace(/[^A-Za-z0-9._-]/gu, '_') || 'repo';
  return join(cacheRoot, 'polaris-folio', `${safeName}-${commit.slice(0, 8)}`);
}

/** Writes one file atomically via a random sibling temp file, creating parent directories if needed. */
function writeFileAtomic(destPath: string, content: string): void {
  const resolvedDest = resolve(destPath);
  const parent = dirname(resolvedDest);
  mkdirSync(parent, { recursive: true });
  const nonce = randomBytes(6).toString('hex');
  const tmp = join(parent, `.${basename(resolvedDest)}.polaris-tmp-${process.pid}-${nonce}`);
  try {
    writeFileSync(tmp, content, 'utf8');
    renameSync(tmp, resolvedDest);
  } catch (err) {
    try {
      unlinkSync(tmp);
    } catch {
      // already renamed or never created
    }
    throw err;
  }
}

const LOCK_SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));
const ACTIVE_LOCKS_SYM = Symbol.for('syzygy.polarisFolio.activePublishLocks');
const PROCESS_HOST = hostname();
const PROCESS_BOOT_ID = (() => {
  try {
    return readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
  } catch {
    return null;
  }
})();

function getProcessActiveLocks(): Map<string, Set<string>> {
  const g = globalThis as Record<symbol, unknown>;
  let map = g[ACTIVE_LOCKS_SYM] as Map<string, Set<string>> | undefined;
  if (!(map instanceof Map)) {
    map = new Map<string, Set<string>>();
    g[ACTIVE_LOCKS_SYM] = map;
  }
  return map;
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM means the process exists under another UID; only ESRCH proves it is dead.
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export function acquireDirPublishLock(dir: string, timeoutMs = 3_000): () => void {
  const lockPath = join(dir, '.polaris-publish.lock');
  const token = randomBytes(8).toString('hex');
  const activeLocks = getProcessActiveLocks();
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const fd = openSync(lockPath, 'wx', 0o600);
      try {
        writeFileSync(
          fd,
          JSON.stringify({
            pid: process.pid,
            token,
            host: PROCESS_HOST,
            ...(PROCESS_BOOT_ID !== null ? { bootId: PROCESS_BOOT_ID } : {}),
            startedAt: Date.now(),
          }),
          'utf8',
        );
      } finally {
        closeSync(fd);
      }
      let held = activeLocks.get(lockPath);
      if (!held) {
        held = new Set<string>();
        activeLocks.set(lockPath, held);
      }
      held.add(token);
      return () => {
        const cur = activeLocks.get(lockPath);
        cur?.delete(token);
        if (cur && cur.size === 0) activeLocks.delete(lockPath);
        try {
          unlinkSync(lockPath);
        } catch {
          // already removed
        }
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      let canReclaim = false;
      try {
        const raw = readFileSync(lockPath, 'utf8').trim();
        let ownerPid: number | null = null;
        let ownerToken: string | null = null;
        let ownerHost: string | null = null;
        let ownerBootId: string | null = null;
        try {
          const parsed = JSON.parse(raw) as { pid?: unknown; token?: unknown; host?: unknown; bootId?: unknown };
          if (typeof parsed.pid === 'number') ownerPid = parsed.pid;
          if (typeof parsed.token === 'string') ownerToken = parsed.token;
          if (typeof parsed.host === 'string') ownerHost = parsed.host;
          if (typeof parsed.bootId === 'string') ownerBootId = parsed.bootId;
        } catch {
          if (/^\d+$/u.test(raw)) ownerPid = Number(raw);
        }
        const heldTokens = activeLocks.get(lockPath);
        const sameHostAndBoot =
          (ownerHost === null || ownerHost === PROCESS_HOST)
          && (ownerBootId === null || PROCESS_BOOT_ID === null || ownerBootId === PROCESS_BOOT_ID);
        if (ownerToken !== null && heldTokens?.has(ownerToken)) {
          // Held live by this process (including another loaded module instance sharing globalThis).
          canReclaim = false;
        } else if (ownerPid !== null && sameHostAndBoot) {
          // Same host/boot namespace: dead PID OR recycled own-PID whose token is NOT held in-process.
          canReclaim = ownerPid === process.pid ? !(heldTokens && heldTokens.size > 0) : !isPidAlive(ownerPid);
        } else {
          // Different host/boot namespace or unreadable owner metadata: rely strictly on lock staleness age.
          const st = statSync(lockPath);
          canReclaim = Date.now() - st.mtimeMs > 30_000;
        }
      } catch {
        continue;
      }
      if (canReclaim) {
        try {
          unlinkSync(lockPath);
        } catch {
          // raced with another process
        }
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for bundle publish lock (${lockPath})`);
      }
      Atomics.wait(LOCK_SLEEP_BUF, 0, 0, 20);
    }
  }
}

export interface BundleWriteFsOps {
  readonly existsSync?: typeof existsSync;
  readonly copyFileSync?: typeof copyFileSync;
  readonly readFileSync?: typeof readFileSync;
  readonly writeFileSync?: typeof writeFileSync;
  readonly renameSync?: typeof renameSync;
  readonly unlinkSync?: typeof unlinkSync;
}

interface PublishJournal {
  readonly nonce: string;
  /** Bundle files that existed prior to this publish, mapped to their backup filenames. */
  readonly backups: Readonly<Record<string, string>>;
  /** Bundle files that did NOT exist prior to this publish (unlinked on rollback/crash recovery). */
  readonly newlyCreated: readonly string[];
  readonly temps: readonly string[];
}

/**
 * Single unified, idempotent recovery routine shared by both in-process rollback and post-crash
 * restart reconciliation: restores every backed-up file, removes every previously absent destination
 * file created by the interrupted publish, removes staged temps, and unlinks `.polaris-publish.journal`
 * ONLY when every restoration step succeeds (leaving the journal intact for retry if any step fails).
 */
function reconcilePublishJournal(
  resolvedOut: string,
  fsExists: typeof existsSync,
  fsRead: typeof readFileSync,
  fsRename: typeof renameSync,
  fsUnlink: typeof unlinkSync,
): boolean {
  const journalPath = join(resolvedOut, '.polaris-publish.journal');
  if (!fsExists(journalPath)) return true;

  let rawJournal: string;
  try {
    rawJournal = String(fsRead(journalPath, 'utf8'));
  } catch {
    // Preserve `.polaris-publish.journal` on I/O errors (e.g. EIO) so recovery evidence is never destroyed.
    return false;
  }

  let parsed: Partial<PublishJournal>;
  try {
    parsed = JSON.parse(rawJournal) as Partial<PublishJournal>;
  } catch {
    // Only remove the journal when the file was read cleanly and proved syntactically malformed.
    try {
      fsUnlink(journalPath);
      return true;
    } catch {
      return false;
    }
  }

  let complete = true;
  if (parsed.backups && typeof parsed.backups === 'object') {
    for (const [name, bakName] of Object.entries(parsed.backups)) {
      if (!BUNDLE_FILE_NAMES.includes(name as keyof FolioBundleFiles) || typeof bakName !== 'string') continue;
      const bakPath = join(resolvedOut, basename(bakName));
      const destPath = join(resolvedOut, name);
      if (fsExists(bakPath)) {
        try {
          fsRename(bakPath, destPath);
        } catch {
          complete = false;
        }
      }
    }
  }
  if (Array.isArray(parsed.newlyCreated)) {
    for (const name of parsed.newlyCreated) {
      if (typeof name !== 'string' || !BUNDLE_FILE_NAMES.includes(name as keyof FolioBundleFiles)) continue;
      const destPath = join(resolvedOut, name);
      if (fsExists(destPath)) {
        try {
          fsUnlink(destPath);
        } catch {
          complete = false;
        }
      }
    }
  }
  if (Array.isArray(parsed.temps)) {
    for (const tmpName of parsed.temps) {
      if (typeof tmpName !== 'string') continue;
      const tmpPath = join(resolvedOut, basename(tmpName));
      if (fsExists(tmpPath)) {
        try {
          fsUnlink(tmpPath);
        } catch {
          complete = false;
        }
      }
    }
  }

  if (!complete) return false;
  try {
    fsUnlink(journalPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Publishes strictly the 5 known Folio bundle files with PID-aware locking, unified idempotent
 * journal recovery (`reconcilePublishJournal`), zero visibility gap (`copyFileSync` backup keeps
 * existing files readable until `renameSync` swaps each asset in place, `manifest.json` last), and
 * rollback on write/rename failure while leaving unrelated sibling files untouched.
 */
export function writeBundleDir(outDir: string, files: FolioBundleFiles, ops: BundleWriteFsOps = {}): void {
  const fsExists = ops.existsSync ?? existsSync;
  const fsCopy = ops.copyFileSync ?? copyFileSync;
  const fsRead = ops.readFileSync ?? readFileSync;
  const fsWrite = ops.writeFileSync ?? writeFileSync;
  const fsRename = ops.renameSync ?? renameSync;
  const fsUnlink = ops.unlinkSync ?? unlinkSync;
  const resolvedOut = resolve(outDir);
  mkdirSync(resolvedOut, { recursive: true });
  const releaseLock = acquireDirPublishLock(resolvedOut);
  const nonce = randomBytes(6).toString('hex');
  const journalPath = join(resolvedOut, '.polaris-publish.journal');
  const staged: {
    readonly name: keyof FolioBundleFiles;
    readonly tmp: string;
    readonly dest: string;
    readonly bak: string;
    readonly tmpName: string;
    readonly bakName: string;
  }[] = [];
  const createdBackups: string[] = [];
  let journalWritten = false;

  try {
    if (!reconcilePublishJournal(resolvedOut, fsExists, fsRead, fsRename, fsUnlink)) {
      throw new Error(`Incomplete prior publish recovery in ${resolvedOut}; journal retained for retry`);
    }

    for (const name of BUNDLE_FILE_NAMES) {
      const tmpName = `.${name}.polaris-tmp-${process.pid}-${nonce}`;
      const bakName = `.${name}.polaris-bak-${process.pid}-${nonce}`;
      const tmp = join(resolvedOut, tmpName);
      const dest = join(resolvedOut, name);
      const bak = join(resolvedOut, bakName);
      // Push before writeFileSync so partial temp files are always unlinked on write errors.
      staged.push({ name, tmp, dest, bak, tmpName, bakName });
      fsWrite(tmp, files[name], 'utf8');
    }

    // Copy existing destination files to backups BEFORE swapping so existing files never vanish mid-publish.
    const backupMap: Record<string, string> = {};
    const newlyCreated: string[] = [];
    for (const entry of staged) {
      if (fsExists(entry.dest)) {
        fsCopy(entry.dest, entry.bak);
        createdBackups.push(entry.bak);
        backupMap[entry.name] = entry.bakName;
      } else {
        newlyCreated.push(entry.name);
      }
    }
    const journal: PublishJournal = {
      nonce,
      backups: backupMap,
      newlyCreated,
      temps: staged.map((s) => s.tmpName),
    };
    fsWrite(journalPath, JSON.stringify(journal), 'utf8');
    journalWritten = true;

    // Atomically replace each file in place (manifest.json last).
    for (const entry of staged) {
      fsRename(entry.tmp, entry.dest);
    }

    // Commit point: removing the journal MUST succeed before discarding backups or reporting success,
    // otherwise a stale `newlyCreated` journal would remain on disk and delete the committed bundle on restart.
    fsUnlink(journalPath);
    journalWritten = false;
    for (const bak of createdBackups) {
      try {
        fsUnlink(bak);
      } catch {
        // best-effort backup cleanup after journal commit finalized
      }
    }
  } catch (err) {
    if (journalWritten) {
      // Unified idempotent rollback; preserves `.polaris-publish.journal` if any rollback rename/unlink fails.
      reconcilePublishJournal(resolvedOut, fsExists, fsRead, fsRename, fsUnlink);
    } else {
      for (const { tmp } of staged) {
        try {
          fsUnlink(tmp);
        } catch {
          // already absent
        }
      }
      for (const bak of createdBackups) {
        try {
          fsUnlink(bak);
        } catch {
          // already absent
        }
      }
    }
    throw err;
  } finally {
    releaseLock();
  }
}

async function serveUntilSignal(
  dir: string,
  host: string,
  port: number,
  io: CliIo,
  bannerStream: 'stdout' | 'stderr',
  allowHost?: string,
  signal?: AbortSignal,
): Promise<number> {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new InterruptedError('SIGTERM');
  }
  const srv = await startFolioServer(dir, {
    host,
    port,
    ...(allowHost !== undefined ? { allowHost } : {}),
  });
  const tailnetNote = allowHost !== undefined ? ` (allowing reverse-proxied Host https://${allowHost})` : '';
  const msg = `Serving Polaris Folio (${srv.kind}) at ${srv.url}${tailnetNote} — Ctrl+C to stop`;
  if (bannerStream === 'stderr') io.stderr(msg);
  else io.stdout(msg);
  return await new Promise<number>((res) => {
    let stopping = false;
    const finish = (code: number): void => {
      if (stopping) return;
      stopping = true;
      signal?.removeEventListener('abort', onAbort);
      process.off('SIGINT', onSigInt);
      process.off('SIGTERM', onSigTerm);
      void srv.close().finally(() => res(code));
    };
    const onAbort = (): void => {
      const code = signal?.reason instanceof InterruptedError ? signal.reason.exitCode : 143;
      finish(code);
    };
    const onSigInt = (): void => finish(130);
    const onSigTerm = (): void => finish(143);
    if (signal !== undefined) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    } else {
      process.once('SIGINT', onSigInt);
      process.once('SIGTERM', onSigTerm);
    }
  });
}

async function withValidatedRepoEdition<T>(
  editionPath: string,
  repoTarget: string,
  commitFlag: string | undefined,
  policy: LoadedScreeningPolicy,
  fn: (ctx: {
    readonly repo: ResolvedRepository;
    readonly snap: Awaited<ReturnType<typeof readPinnedSources>>;
    readonly validated: ReturnType<typeof validateEdition>;
  }) => Promise<T> | T,
  signal?: AbortSignal,
): Promise<T> {
  const repo = await resolveTargetRepository(repoTarget, {
    ...(commitFlag !== undefined ? { commit: commitFlag } : {}),
    ...(signal !== undefined ? { signal } : {}),
  });
  try {
    const raw = readAndParseJsonFile(editionPath, editionPath);
    const needed = collectReferencedPaths(raw);
    const snap = await readPinnedSources(repo.repoDir, repo.commit, policy, {
      onlyPaths: needed,
      ...(repo.tag !== undefined ? { tag: repo.tag } : {}),
      ...(signal !== undefined ? { signal } : {}),
    });
    const validated = validateEdition(raw, snap.sources, {
      screenText: createEditionTextScreener(policy),
      expectedCommit: repo.commit,
      expectedTags: repo.tags,
    });
    return await fn({ repo, snap, validated });
  } finally {
    repo.cleanup();
  }
}

export async function runCli(argv: readonly string[], io: CliIo = DEFAULT_IO): Promise<number> {
  const { positionals, flags, error } = parseArgv(argv);

  if (error !== undefined) {
    io.stderr(`${error}\n${usage()}`);
    return 2;
  }
  if (flags['version'] === true) {
    io.stdout(`polaris ${POLARIS_CLI_VERSION}`);
    return 0;
  }
  if (flags['help'] === true || positionals.length === 0) {
    io.stdout(usage());
    return 0;
  }

  const cmd = positionals[0]!;
  // Run-level signal controller covers cloning, snapshot materialization, validation, authoring, benchmarking, and serving.
  const runAbort = new AbortController();
  const onRunSigInt = (): void => {
    if (!runAbort.signal.aborted) runAbort.abort(new InterruptedError('SIGINT'));
  };
  const onRunSigTerm = (): void => {
    if (!runAbort.signal.aborted) runAbort.abort(new InterruptedError('SIGTERM'));
  };
  process.once('SIGINT', onRunSigInt);
  process.once('SIGTERM', onRunSigTerm);

  try {
    if (cmd === 'validate') {
      const editionPath = positionals[1];
      const repoTarget = strFlag(flags, 'repo');
      if (!editionPath || !repoTarget) {
        io.stderr('Usage: polaris validate <edition.json> --repo <path> [--commit <rev>]');
        return 2;
      }
      const policy = loadScreeningPolicy();
      return await withValidatedRepoEdition(editionPath, repoTarget, strFlag(flags, 'commit'), policy, ({ repo, snap, validated }) => {
        if (!validated.ok) {
          io.stderr(JSON.stringify({ ok: false, diagnostics: validated.diagnostics }, null, 2));
          return 1;
        }
        io.stdout(
          JSON.stringify(
            {
              ok: true,
              commit: repo.commit,
              stats: { ...validated.stats, pinnedFiles: Object.keys(snap.sources).length },
              withheldFiles: snap.withheldFiles.length,
              redactedSpanFiles: snap.redactedSpanFiles.length,
            },
            null,
            2,
          ),
        );
        return 0;
      }, runAbort.signal);
    }

    if (cmd === 'build') {
      const editionPath = positionals[1];
      const repoTarget = strFlag(flags, 'repo');
      const outDir = strFlag(flags, 'out');
      if (!editionPath || !repoTarget || !outDir) {
        io.stderr('Usage: polaris build <edition.json> --repo <path> [--commit <rev>] --out <dir>');
        return 2;
      }
      const policy = loadScreeningPolicy();
      const repo = await resolveTargetRepository(repoTarget, {
        ...(strFlag(flags, 'commit') !== undefined ? { commit: strFlag(flags, 'commit') } : {}),
        signal: runAbort.signal,
      });
      try {
        assertNotWritingIntoSubjectRepo(outDir, repo, '--out');
        const session = await runAuthorSession({
          repoDir: repo.repoDir,
          repoName: repo.repoName,
          commit: repo.commit,
          ...(repo.tag !== undefined ? { tag: repo.tag } : {}),
          tags: repo.tags,
          policy,
          editionPath,
          ...(strFlag(flags, 'collection-href') !== undefined ? { collectionHref: strFlag(flags, 'collection-href') } : {}),
          signal: runAbort.signal,
        });
        if (!session.ok) {
          io.stderr(JSON.stringify({ ok: false, diagnostics: session.diagnostics, disclosure: session.disclosure }, null, 2));
          return 1;
        }
        writeBundleDir(outDir, session.bundle.files);
        io.stdout(
          JSON.stringify(
            {
              ok: true,
              outDir: resolve(outDir),
              commit: repo.commit,
              bundleDigest: session.bundle.manifest.bundleDigest,
              stats: session.bundle.manifest.stats,
            },
            null,
            2,
          ),
        );
        return 0;
      } finally {
        repo.cleanup();
      }
    }

    if (cmd === 'verify-branches') {
      if (flags['synthetic'] === true) {
        if (positionals.length > 1 || strFlag(flags, 'repo') !== undefined) {
          io.stderr('Usage: polaris verify-branches --synthetic  (cannot combine with <edition.json> or --repo)');
          return 2;
        }
        const synth = buildSyntheticTwoDecisionFixture();
        const t = verifyBranches(synth.trueEdition, synth.sources);
        const f = verifyBranches(synth.falseCommentTrapEdition, synth.sources);
        const u = verifyBranches(synth.unknownEdition, synth.sources);
        const passed =
          t.status === 'pass'
          && f.status === 'fail'
          && f.defects.some((d) => d.code === 'comment-gate-conflation')
          && u.status === 'unknown';
        io.stdout(JSON.stringify({ ok: passed, true: t, falseCommentTrap: f, unknown: u }, null, 2));
        return passed ? 0 : 1;
      }
      const editionPath = positionals[1];
      const repoTarget = strFlag(flags, 'repo');
      if (!editionPath || !repoTarget) {
        io.stderr('Usage: polaris verify-branches --synthetic | <edition.json> --repo <path> [--commit <rev>]');
        return 2;
      }
      const policy = loadScreeningPolicy();
      return await withValidatedRepoEdition(editionPath, repoTarget, strFlag(flags, 'commit'), policy, ({ snap, validated }) => {
        if (!validated.ok) {
          io.stderr(JSON.stringify({ ok: false, diagnostics: validated.diagnostics }, null, 2));
          return 1;
        }
        const report = verifyBranches(validated.edition as PolarisFolioEditionInput, snap.sources);
        io.stdout(JSON.stringify(report, null, 2));
        return report.status === 'pass' ? 0 : report.status === 'unknown' ? 3 : 1;
      }, runAbort.signal);
    }

    if (cmd === 'benchmark') {
      const jsonOut = strFlag(flags, 'json');
      const mdOut = strFlag(flags, 'md');
      if (jsonOut !== undefined && mdOut !== undefined && canonicalizePath(jsonOut) === canonicalizePath(mdOut)) {
        io.stderr('Refusing benchmark output: --json and --md must not point to the same path');
        return 2;
      }
      const policy = loadScreeningPolicy();
      const corpusPath = strFlag(flags, 'corpus');
      const subjects: BenchmarkSubjectSpec[] = [];
      if (corpusPath !== undefined) {
        const loaded = readAndParseJsonFile(corpusPath, corpusPath);
        if (!Array.isArray(loaded)) {
          throw new Error(`Benchmark corpus ${corpusPath} must be a JSON array of subject specifications`);
        }
        subjects.push(...(loaded as BenchmarkSubjectSpec[]));
      } else {
        const synth = buildSyntheticTwoDecisionFixture();
        subjects.push({
          id: 'synthetic-dispatch-gate',
          label: 'synthetic/dispatch-gate',
          origin: 'built-in-synthetic',
          inline: { edition: synth.trueEdition, sources: synth.sources },
        });
      }
      const report = await runBenchmark(subjects, policy, {
        browser: flags['browser'] === true,
        signal: runAbort.signal,
      });
      const md = renderBenchmarkMarkdown(report);
      if (jsonOut !== undefined) {
        writeFileAtomic(jsonOut, `${JSON.stringify(report, null, 2)}\n`);
      }
      if (mdOut !== undefined) {
        writeFileAtomic(mdOut, md);
      }
      io.stdout(md);
      return report.passed ? 0 : 1;
    }

    if (cmd === 'atlas') {
      const entriesPath = strFlag(flags, 'entries');
      const outDir = strFlag(flags, 'out');
      if (!entriesPath || !outDir) {
        io.stderr('Usage: polaris atlas --entries <json> --out <dir> [--title <text>] [--subtitle <text>]');
        return 2;
      }
      const policy = loadScreeningPolicy();
      const rawEntries = readAndParseJsonFile(entriesPath, entriesPath);
      const title = strFlag(flags, 'title');
      const subtitle = strFlag(flags, 'subtitle');
      const validated = validateAtlasInput(rawEntries, {
        ...(title !== undefined ? { title } : {}),
        ...(subtitle !== undefined ? { subtitle } : {}),
        screenText: createEditionTextScreener(policy),
      });
      if (!validated.ok) {
        io.stderr(JSON.stringify({ ok: false, diagnostics: validated.diagnostics }, null, 2));
        return 1;
      }
      const html = bundleAtlas({
        entries: validated.entries,
        ...(title !== undefined ? { title } : {}),
        ...(subtitle !== undefined ? { subtitle } : {}),
      });
      const outPath = join(resolve(outDir), 'index.html');
      writeFileAtomic(outPath, html);
      io.stdout(`Atlas written to ${outPath} (${validated.entries.length} entries)`);
      return 0;
    }

    if (cmd === 'serve') {
      const dir = positionals[1];
      if (!dir) {
        io.stderr('Usage: polaris serve <dir> [--host <ip>] [--port <n>] [--allow-host <node.ts.net>]');
        return 2;
      }
      const host = strFlag(flags, 'host') ?? '127.0.0.1';
      const check = validateServeHost(host);
      if (!check.ok) {
        io.stderr(check.reason);
        return 1;
      }
      const rawAllowHost = strFlag(flags, 'allow-host');
      let normalizedAllowHost: string | undefined;
      if (rawAllowHost !== undefined) {
        const allowCheck = validateAllowHost(rawAllowHost);
        if (!allowCheck.ok) {
          io.stderr(allowCheck.reason);
          return 1;
        }
        normalizedAllowHost = allowCheck.normalizedHost;
      }
      const port = parsePort(strFlag(flags, 'port'), 8765);
      return await serveUntilSignal(dir, host, port, io, 'stdout', normalizedAllowHost, runAbort.signal);
    }

    // Default one-shot mode: `polaris <repo-or-url> ...`
    let servePort = 8765;
    let serveAllowHost: string | undefined;
    if (flags['serve'] === true) {
      const host = strFlag(flags, 'host') ?? '127.0.0.1';
      const check = validateServeHost(host);
      if (!check.ok) {
        io.stderr(check.reason);
        return 1;
      }
      const rawAllowHost = strFlag(flags, 'allow-host');
      if (rawAllowHost !== undefined) {
        const allowCheck = validateAllowHost(rawAllowHost);
        if (!allowCheck.ok) {
          io.stderr(allowCheck.reason);
          return 1;
        }
        serveAllowHost = allowCheck.normalizedHost;
      }
      servePort = parsePort(strFlag(flags, 'port'), 8765);
    }

    const model = strFlag(flags, 'model');
    if (model !== undefined) {
      validateModelName(model);
    }
    const timeoutMs = parseTimeoutMs(strFlag(flags, 'timeout'));
    const quiet = flags['quiet'] === true;
    const editionPath = strFlag(flags, 'edition');
    const standInDir = strFlag(flags, 'stand-in');
    const isLiveAuthor = editionPath === undefined && standInDir === undefined;
    const logProgress = (msg: string): void => {
      if (isLiveAuthor && !quiet) io.stderr(`[polaris] ${msg}`);
    };

    const target = cmd;
    const policy = loadScreeningPolicy();
    logProgress(`resolving and pinning ${JSON.stringify(redactTargetUrl(target))}...`);
    const repo = await resolveTargetRepository(target, {
      ...(strFlag(flags, 'commit') !== undefined ? { commit: strFlag(flags, 'commit') } : {}),
      signal: runAbort.signal,
    });

    const explicitOut = strFlag(flags, 'out');
    const outDir = explicitOut ?? defaultCacheOutDir(repo.repoName, repo.commit);
    const saveEdition = strFlag(flags, 'save-edition');

    try {
      assertNotWritingIntoSubjectRepo(outDir, repo, '--out');
      if (saveEdition !== undefined) {
        assertNotWritingIntoSubjectRepo(saveEdition, repo, '--save-edition');
        assertSaveEditionNoCollision(saveEdition, outDir);
      }

      const session = await runAuthorSession({
        repoDir: repo.repoDir,
        repoName: repo.repoName,
        commit: repo.commit,
        ...(repo.tag !== undefined ? { tag: repo.tag } : {}),
        tags: repo.tags,
        policy,
        ...(strFlag(flags, 'journey') !== undefined ? { journey: strFlag(flags, 'journey') } : {}),
        ...(editionPath !== undefined ? { editionPath } : {}),
        ...(standInDir !== undefined ? { standInDir } : {}),
        ...(strFlag(flags, 'collection-href') !== undefined ? { collectionHref: strFlag(flags, 'collection-href') } : {}),
        ...(model !== undefined ? { model } : {}),
        ...(timeoutMs !== undefined ? { timeoutMs } : {}),
        onProgress: logProgress,
        signal: runAbort.signal,
      });

      if (!session.ok) {
        io.stderr(
          JSON.stringify(
            { ok: false, attempts: session.attempts, diagnostics: session.diagnostics, disclosure: session.disclosure },
            null,
            2,
          ),
        );
        return 1;
      }

      const strippedEdition =
        saveEdition !== undefined
          ? {
              ...stripEditionGeometry(
                (({ sources: _s, disclosure: _d, ...rest }) => rest)(session.bundle.edition),
              ),
              authorProvenance: {
                provider: session.disclosure.provider,
                authorReadUnscreenedTrackedFiles: session.disclosure.authorReadUnscreenedTrackedFiles,
                sourceMode: session.sourceMode,
                withheldFiles: session.disclosure.withheldFiles,
                redactedSpanFiles: session.disclosure.redactedSpanFiles,
              },
            }
          : null;

      if (explicitOut === undefined) {
        mkdirSync(resolve(outDir), { recursive: true, mode: 0o700 });
      }
      writeBundleDir(outDir, session.bundle.files);
      if (saveEdition !== undefined && strippedEdition !== null) {
        writeFileAtomic(saveEdition, `${JSON.stringify(strippedEdition, null, 2)}\n`);
      }
      logProgress(`ready: file://${join(resolve(outDir), 'index.html')} (or run: polaris serve ${resolve(outDir)})`);
      io.stdout(
        JSON.stringify(
          {
            ok: true,
            outDir: resolve(outDir),
            commit: repo.commit,
            attempts: session.attempts,
            bundleDigest: session.bundle.manifest.bundleDigest,
            stats: session.bundle.manifest.stats,
          },
          null,
          2,
        ),
      );

      if (flags['serve'] === true) {
        const host = strFlag(flags, 'host') ?? '127.0.0.1';
        return await serveUntilSignal(outDir, host, servePort, io, 'stderr', serveAllowHost, runAbort.signal);
      }
      return 0;
    } finally {
      repo.cleanup();
    }
  } catch (err) {
    if (err instanceof InterruptedError) {
      io.stderr(err.message);
      return err.exitCode;
    }
    io.stderr(redactTargetUrl(err instanceof Error ? err.message : String(err)));
    return 1;
  } finally {
    process.off('SIGINT', onRunSigInt);
    process.off('SIGTERM', onRunSigTerm);
  }
}

function safeRealpath(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
}

const isDirectEntry =
  process.argv[1] !== undefined && safeRealpath(fileURLToPath(import.meta.url)) === safeRealpath(process.argv[1]);

if (isDirectEntry) {
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
