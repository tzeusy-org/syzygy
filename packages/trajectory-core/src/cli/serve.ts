import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { isStrictIsoTimestamp, type FeedbackNote } from '../core/types.js';
import { assertOutsideAnyGitRepo } from './paths.js';
import { createScreener, type Screener } from './screen.js';

const MAX_FEEDBACK_NOTES = 500;
const MAX_STORE_BYTES = 512 * 1024;
const MAX_LOCK_BYTES = 128;
const FEEDBACK_SCHEMA = 'trajectory-feedback/v1' as const;
const ALLOWED_INTENTS = new Set<FeedbackNote['intent']>(['Question', 'Suggestion', 'Concern', 'Context']);
const LOCK_CONTENT_RE = /^(\d+):([0-9a-f]{16})\n?$/;
const TOKEN_HEX_RE = /^[0-9a-f]{48}$/;
const CANONICAL_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const ALLOWED_NOTE_KEYS = ['request', 'id', 'intent', 'text', 'at'] as const;

export const TRAJECTORY_LOCK_FILENAME = 'feedback-notes.lock' as const;

/** Reject collisions with reserved Trajectory state/publication filenames in any target directory (R5-03). */
export function isReservedTrajectoryFilename(name: string): boolean {
  return (
    name === 'index.html' ||
    name === 'snapshot.json' ||
    name === 'baseline-snapshot.json' ||
    name === TRAJECTORY_LOCK_FILENAME ||
    name === `${TRAJECTORY_LOCK_FILENAME}.evict` ||
    name === 'feedback-notes.json' ||
    /^feedback-notes-[0-9a-f]+\.json$/.test(name) ||
    /\.tmp\.\d+\.[0-9a-f]+$/.test(name) ||
    /\.bak\.\d+\.[0-9a-f]+$/.test(name) ||
    /^feedback-notes\.lock\.claim\.\d+\.[0-9a-f]+$/.test(name)
  );
}

/**
 * Single-descriptor fail-closed bounded file read (R5-14):
 * opens with `O_RDONLY | O_NONBLOCK | O_NOFOLLOW` so symlinks fail immediately (`ELOOP`) and FIFOs never hang,
 * verifies `fstatSync(fd).isFile()` and `st.size <= maxBytes`, and reads at most `maxBytes + 1` bytes from the SAME `fd`.
 * Returns `null` ONLY on `ENOENT`; all other errors (non-regular file, symlink, oversize, IO) throw.
 */
export function readRegularFileBounded(filePath: string, maxBytes: number): string | null {
  let fd: number | undefined;
  try {
    const flags =
      constants.O_RDONLY |
      (constants.O_NONBLOCK ?? 0) |
      (constants.O_NOFOLLOW ?? 0);
    try {
      fd = openSync(filePath, flags);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
    const st = fstatSync(fd);
    if (!st.isFile()) {
      throw new Error(`Refusing to read non-regular file at ${filePath}`);
    }
    if (st.size > maxBytes) {
      throw new Error(`File exceeds maximum byte bound (${maxBytes} bytes): ${filePath}`);
    }
    const buf = Buffer.allocUnsafe(maxBytes + 1);
    let total = 0;
    while (total < buf.length) {
      const n = readSync(fd, buf, total, buf.length - total, null);
      if (n === 0) break;
      total += n;
    }
    if (total > maxBytes) {
      throw new Error(`File exceeds maximum byte bound (${maxBytes} bytes): ${filePath}`);
    }
    return buf.subarray(0, total).toString('utf8');
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
  }
}

export interface DirIdentity {
  dev: number;
  ino: number;
}

interface FeedbackStoreEnvelope {
  schema: typeof FEEDBACK_SCHEMA;
  projectId: string;
  notes: FeedbackNote[];
}

/**
 * SEC-1 fail-closed bind guard (security.md §Non-negotiable rules):
 * Plain HTTP is restricted strictly to loopback (127.0.0.1, localhost, ::1).
 */
export function isAllowedBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === '127.0.0.1' || normalized === 'localhost' || normalized === '::1';
}

function isLoopbackAddress(address: string): boolean {
  const norm = address.trim().toLowerCase();
  return norm === '127.0.0.1' || norm === '::1' || norm === '::ffff:127.0.0.1';
}

/** Generate a 48-hex-char per-session cryptographic token for SEC-1 loopback authentication. */
export function generateSessionToken(): string {
  return randomBytes(24).toString('hex');
}

/** Constant-time token comparison guarded by strict ASCII hex grammar (never throws on multi-byte UTF-8, R3-03). */
function tokensEqual(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string' || !TOKEN_HEX_RE.test(provided) || !TOKEN_HEX_RE.test(expected)) {
    return false;
  }
  return timingSafeEqual(Buffer.from(provided, 'ascii'), Buffer.from(expected, 'ascii'));
}

/** Capture directory inode identity so long-lived writers fail closed if an alias changes beneath them (R3-06). */
export function captureDirIdentity(dirPath: string): DirIdentity {
  const st = statSync(dirPath);
  if (!st.isDirectory()) throw new Error(`Expected directory at ${dirPath}`);
  return { dev: st.dev, ino: st.ino };
}

export function assertDirIdentity(dirPath: string, expected: DirIdentity): void {
  const st = statSync(dirPath);
  if (!st.isDirectory() || st.dev !== expected.dev || st.ino !== expected.ino) {
    throw new Error(`SEC-4 fail-closed: output directory identity changed beneath ${dirPath}`);
  }
}

/**
 * Create a new file exclusively (`wx`), write UTF-8 contents, and close the FD cleanly;
 * removes the partial file if writing fails (shared across writeFileAtomic, acquireDirLock, and publishFilesAtomically).
 */
function writeExclusiveFile(filePath: string, contents: string, mode = 0o600): void {
  let fd: number | undefined;
  let created = false;
  try {
    fd = openSync(filePath, 'wx', mode);
    created = true;
    writeFileSync(fd, contents, 'utf8');
  } catch (err) {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
      fd = undefined;
    }
    if (created) {
      try { unlinkSync(filePath); } catch { /* ignore */ }
    }
    throw err;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
  }
}

/**
 * Exclusive atomic file replacement: stages exclusively via `writeExclusiveFile`, then renames atomically (R3-16).
 */
export function writeFileAtomic(filePath: string, contents: string, mode = 0o600): void {
  const suffix = randomBytes(8).toString('hex');
  const tmp = `${filePath}.tmp.${process.pid}.${suffix}`;
  writeExclusiveFile(tmp, contents, mode);
  try {
    renameSync(tmp, filePath);
  } catch (err) {
    try { unlinkSync(tmp); } catch { /* ignore */ }
    throw err;
  }
}

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Stage multiple files to exclusive temporary siblings inside `dirPath`, preflight every destination
 * (refusing non-regular files such as directories, symlinks, or FIFOs), snapshot existing targets via
 * same-directory hardlinks, verify `dirPath` inode identity and SEC-4 containment immediately before
 * publication, rename each staged file atomically, and roll back already-replaced targets if any
 * rename fails — preserving any backup whose rollback fails and surfacing recovery paths explicitly (R4-05 / R5-02 / R1-02).
 */
export function publishFilesAtomically(
  dirPath: string,
  expectedIdentity: DirIdentity,
  files: ReadonlyArray<{ name: string; content: string; mode?: number }>,
  options?: { onBeforeRename?: (name: string) => void; onBeforeRollback?: (name: string) => void },
): void {
  const seenNames = new Set<string>();
  for (const f of files) {
    if (!f.name || f.name.includes('/') || f.name.includes('\\') || f.name === '.' || f.name === '..') {
      throw new Error(`Refusing unsafe publication filename: ${String(f.name)}`);
    }
    if (seenNames.has(f.name)) {
      throw new Error(`Duplicate publication filename in batch: ${f.name}`);
    }
    seenNames.add(f.name);
  }

  assertDirIdentity(dirPath, expectedIdentity);
  assertOutsideAnyGitRepo(dirPath);

  // Preflight every destination before staging or mutating anything.
  for (const f of files) {
    const dest = join(dirPath, f.name);
    try {
      const st = lstatSync(dest);
      if (!st.isFile()) {
        throw new Error(`Refusing to overwrite non-regular file at ${dest}`);
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  const staged: Array<{
    name: string;
    tmp: string;
    dest: string;
    bak: string;
    existed: boolean;
    committed: boolean;
    preserveBak: boolean;
  }> = [];
  try {
    for (const f of files) {
      const dest = join(dirPath, f.name);
      const tmp = `${dest}.tmp.${process.pid}.${randomBytes(8).toString('hex')}`;
      writeExclusiveFile(tmp, f.content, f.mode ?? 0o600);
      staged.push({ name: f.name, tmp, dest, bak: '', existed: false, committed: false, preserveBak: false });
    }

    // Snapshot existing regular destination targets before any rename begins.
    for (const entry of staged) {
      try {
        const st = lstatSync(entry.dest);
        if (!st.isFile()) {
          throw new Error(`Refusing to overwrite non-regular file at ${entry.dest}`);
        }
        const bak = `${entry.dest}.bak.${process.pid}.${randomBytes(8).toString('hex')}`;
        linkSync(entry.dest, bak);
        entry.bak = bak;
        entry.existed = true;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          entry.existed = false;
        } else {
          throw err;
        }
      }
    }

    assertDirIdentity(dirPath, expectedIdentity);
    assertOutsideAnyGitRepo(dirPath);

    for (const entry of staged) {
      options?.onBeforeRename?.(entry.name);
      renameSync(entry.tmp, entry.dest);
      entry.tmp = '';
      entry.committed = true;
    }
  } catch (err) {
    // Roll back any destinations already replaced in this batch; preserve backups if restoration itself fails (R1-02).
    const failedBackups: string[] = [];
    for (let i = staged.length - 1; i >= 0; i--) {
      const entry = staged[i]!;
      if (!entry.committed) continue;
      try {
        options?.onBeforeRollback?.(entry.name);
        if (entry.bak) {
          renameSync(entry.bak, entry.dest);
          entry.bak = '';
        } else if (!entry.existed) {
          unlinkSync(entry.dest);
        }
      } catch {
        if (entry.bak) {
          entry.preserveBak = true;
          failedBackups.push(entry.bak);
        }
      }
    }
    if (failedBackups.length > 0) {
      const baseMsg = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Publication failed (${baseMsg}) and rollback failed; preserved recovery backup(s): ${failedBackups.join(', ')}`,
      );
    }
    throw err;
  } finally {
    for (const entry of staged) {
      if (entry.tmp) {
        try { unlinkSync(entry.tmp); } catch { /* ignore */ }
      }
      if (entry.bak && !entry.preserveBak) {
        try { unlinkSync(entry.bak); } catch { /* ignore */ }
      }
    }
  }
}

/** Acquire the shared per-directory Trajectory publication lock for the duration of `fn` (R5-03). */
export function withDirLock<T>(dirPath: string, fn: (dirIdentity: DirIdentity) => T): T {
  mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  const dirIdentity = captureDirIdentity(dirPath);
  const release = acquireDirLock(join(dirPath, TRAJECTORY_LOCK_FILENAME));
  try {
    assertDirIdentity(dirPath, dirIdentity);
    return fn(dirIdentity);
  } finally {
    release();
  }
}

/**
 * Acquire a single-writer lockfile atomically via linkSync from a pre-populated claim file:
 * - Zero 0-byte startup race window (lockfile appears atomically with `${pid}:${token}\n`).
 * - Serializes confirmed-dead-PID recovery under a single-owner `.evict` guard (never unlinked by third parties,
 *   eliminating concurrent stale-recovery TOCTOU races; fails closed with explicit operator recovery instructions
 *   if a prior recovery process died mid-eviction, R4-04).
 * - Never treats empty/malformed/unreadable locks as stale (fail-closed).
 * - Verifies exact `${pid}:${token}\n` ownership before unlinking on release.
 */
export function acquireDirLock(lockPath: string): () => void {
  const token = randomBytes(8).toString('hex');
  const expectedContent = `${process.pid}:${token}\n`;
  const claimPath = `${lockPath}.claim.${process.pid}.${token}`;

  writeExclusiveFile(claimPath, expectedContent, 0o600);
  try {
    let acquired = false;
    try {
      linkSync(claimPath, lockPath);
      acquired = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }

    if (!acquired) {
      let existingRaw: string | null;
      try {
        existingRaw = readRegularFileBounded(lockPath, MAX_LOCK_BYTES);
      } catch {
        throw new Error(`Unable to inspect existing output lock at ${lockPath}; refusing to overwrite.`);
      }
      if (existingRaw === null) {
        throw new Error(`Unable to inspect existing output lock at ${lockPath}; refusing to overwrite.`);
      }
      const m = LOCK_CONTENT_RE.exec(existingRaw);
      if (!m) {
        throw new Error(`Unrecognized output lock format at ${lockPath}; refusing to overwrite.`);
      }
      const ownerPid = Number(m[1]);
      if (ownerPid === process.pid || isProcessAlive(ownerPid)) {
        throw new Error(
          `Another Trajectory process (PID ${ownerPid}) holds ${lockPath}. Stop it, use another output path, or remove ${lockPath} if that PID is unrelated.`,
        );
      }

      // Confirmed dead owner: serialize recovery exclusively via linkSync onto `.evict` (never unlinked by another recoverer).
      const evictPath = `${lockPath}.evict`;
      let ownsEvict = false;
      try {
        try {
          linkSync(claimPath, evictPath);
          ownsEvict = true;
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
          let evictRaw: string | null;
          try {
            evictRaw = readRegularFileBounded(evictPath, MAX_LOCK_BYTES);
          } catch {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath}.`);
          }
          if (evictRaw === null) {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath}.`);
          }
          const em = LOCK_CONTENT_RE.exec(evictRaw);
          if (!em) {
            throw new Error(
              `Unrecognized lock recovery guard: remove ${evictPath} after confirming no trajectory process is active.`,
            );
          }
          const evictPid = Number(em[1]);
          if (evictPid === process.pid || isProcessAlive(evictPid)) {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath} (PID ${evictPid}).`);
          }
          throw new Error(
            `Stale lock recovery guard (dead PID ${evictPid}): remove ${evictPath} after confirming no trajectory process is active.`,
          );
        }

        const recheck = readRegularFileBounded(lockPath, MAX_LOCK_BYTES);
        if (recheck !== existingRaw) {
          throw new Error(`Output lock ${lockPath} changed hands during recovery.`);
        }
        unlinkSync(lockPath);
        linkSync(claimPath, lockPath);
        acquired = true;
      } finally {
        if (ownsEvict) {
          try {
            if (readRegularFileBounded(evictPath, MAX_LOCK_BYTES) === expectedContent) {
              unlinkSync(evictPath);
            }
          } catch { /* ignore */ }
        }
      }
    }
  } finally {
    try { unlinkSync(claimPath); } catch { /* ignore */ }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      if (readRegularFileBounded(lockPath, MAX_LOCK_BYTES) === expectedContent) {
        unlinkSync(lockPath);
      }
    } catch {
      // ignore if already removed
    }
  };
}

function canonicalizeStoredNote(entry: unknown, screener: Screener): FeedbackNote | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const e = entry as Record<string, unknown>;
  const keys = Object.keys(e);
  if (keys.length !== ALLOWED_NOTE_KEYS.length || !ALLOWED_NOTE_KEYS.every((k) => Object.hasOwn(e, k))) {
    return null;
  }
  const request = e['request'];
  const id = e['id'];
  const intent = e['intent'];
  const text = e['text'];
  const at = e['at'];
  if (
    typeof request !== 'string' ||
    !/^[a-f0-9]{32}$/.test(request) ||
    typeof id !== 'string' ||
    screener.id(id) !== id ||
    typeof intent !== 'string' ||
    !ALLOWED_INTENTS.has(intent as FeedbackNote['intent']) ||
    typeof text !== 'string' ||
    text.length < 1 ||
    text.length > 450 ||
    typeof at !== 'string' ||
    !CANONICAL_ISO_RE.test(at) ||
    !isStrictIsoTimestamp(at)
  ) {
    return null;
  }
  // Fail closed on stored secrets or un-normalized text so tampered secrets are never rewritten back to disk (R3-17).
  const screened = screener.prose(text);
  if (typeof screened !== 'string' || screened.length < 1 || screened.length > 450) {
    return null;
  }
  return {
    request,
    id,
    intent: intent as FeedbackNote['intent'],
    text: screened,
    at,
  };
}

function projectFeedbackFilename(projectId: string): string {
  const hash = /^[0-9a-f]{12,}$/.test(projectId)
    ? projectId.slice(0, 12)
    : createHash('sha256').update(projectId).digest('hex').slice(0, 12);
  return `feedback-notes-${hash}.json`;
}

export interface ServeOptions {
  html: string;
  outDir: string;
  validIds: ReadonlySet<string>;
  /** Stable project identity isolating feedback across projects sharing an output directory (R3-05). */
  projectId: string;
  host?: string;
  port?: number;
  /** Optional explicit per-session feedback API token (48 lowercase hex chars; generated if omitted). */
  token?: string;
  /** Optional explicit per-session origin-scoped page bootstrap token (48 lowercase hex chars; independent from API token). */
  pageToken?: string;
  /** Optional pre-acquired lock release handle (so CLI can acquire lock BEFORE writing output files). */
  releaseLock?: () => void;
  /** Optional pre-verified directory identity carried from CLI publication into the server (R4-05). */
  dirIdentity?: DirIdentity;
}

/**
 * Static zero-data, zero-cookie origin-scoped bootstrap shell (SEC-1, R4-01, S-1):
 * - Contains ZERO project names, items, tokens, or snapshot data.
 * - Stores the terminal-printed page token ONLY in origin-scoped `sessionStorage` (isolated strictly by scheme+host+port;
 *   never uses host-wide cookies so multiple loopback previews and unrelated localhost services never share credentials).
 * - Immediately strips `#auth=` from the address bar via `history.replaceState` before fetching `/app`.
 */
const BOOTSTRAP_SHELL_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Trajectory · Local Preview</title>
<style>body{font:15px/1.5 system-ui,-apple-system,sans-serif;max-width:600px;margin:48px auto;padding:0 20px;color:#182c30;background:#f6f7f4}h1{font-size:20px;margin:0 0 10px}p{color:#495d62;margin:0}@media(prefers-color-scheme:dark){body{background:#10181c;color:#e5eeec}p{color:#adbfbe}}</style>
</head>
<body>
<main id="boot"><h1>Loading Trajectory preview…</h1><p>Authenticating origin-scoped local session.</p></main>
<script>(function(){
var KEY='trajectory_page_token';
var HEX=/^[0-9a-f]{48}$/;
var rawHash=location.hash||'';
var tok=null;
var cleanHash=rawHash;
var hm=/^#auth=([0-9a-f]{48})(?:[&#](.*))?$/i.exec(rawHash);
if(hm){
  tok=hm[1].toLowerCase();
  cleanHash=hm[2]?(hm[2].startsWith('#')?hm[2]:'#'+hm[2]):'';
  try{history.replaceState(null,'',location.pathname+(location.search||'')+cleanHash);}catch(e){}
}
window.addEventListener('hashchange',function(){
  if(/^#auth=[0-9a-f]{48}/i.test(location.hash||''))location.reload();
});
if(tok&&HEX.test(tok)){try{sessionStorage.setItem(KEY,tok);}catch(e){}}
else{try{tok=sessionStorage.getItem(KEY);}catch(e){tok=null;}}
function deny(msg){
  var m=document.getElementById('boot');
  if(!m)return;
  m.innerHTML='<h1>401 Authentication required</h1><p></p>';
  m.querySelector('p').textContent=msg;
}
if(!tok||!HEX.test(tok)){
  deny('Open the tokenized loopback URL printed in your terminal to view this Trajectory preview.');
  return;
}
fetch('/app',{method:'GET',cache:'no-store',credentials:'omit',headers:{'X-Trajectory':'page-v1','X-Trajectory-Token':tok}})
  .then(function(r){
    if(r.status===401||r.status===403){
      try{sessionStorage.removeItem(KEY);}catch(e){}
      deny('Session token invalid or expired. Open the latest tokenized loopback URL printed in your terminal.');
      return null;
    }
    if(!r.ok){deny('Preview server returned status '+r.status+'.');return null;}
    return r.text();
  })
  .then(function(html){
    if(typeof html!=='string'||!html)return;
    document.open();
    document.write(html);
    document.close();
  })
  .catch(function(){deny('Could not reach the local Trajectory preview server.');});
})();</script>
</body>
</html>`;

export async function startLocalServer(
  options: ServeOptions,
): Promise<{ server: Server; url: string; authUrl: string; port: number; token: string; pageToken: string }> {
  const host = (options.host ?? '127.0.0.1').trim();
  let releaseLock: (() => void) | undefined = options.releaseLock;

  try {
    if (!isAllowedBindHost(host)) {
      throw new Error(
        `Refusing unsafe bind address (SEC-1): "${host}". Plain HTTP is restricted strictly to loopback (127.0.0.1, localhost, ::1).`,
      );
    }
    const sessionToken = options.token ?? generateSessionToken();
    const pageToken = options.pageToken ?? generateSessionToken();
    if (!TOKEN_HEX_RE.test(sessionToken) || !TOKEN_HEX_RE.test(pageToken)) {
      throw new Error('Invalid session token format (expected 48 lowercase hex characters).');
    }
    if (sessionToken === pageToken) {
      throw new Error('SEC-1 fail-closed: page bootstrap token and feedback API token must be distinct.');
    }
    if (!options.projectId || typeof options.projectId !== 'string') {
      throw new Error('ServeOptions.projectId is required.');
    }

    const urlHost = host.includes(':') ? `[${host}]` : host;
    const port = options.port ?? 0;
    mkdirSync(options.outDir, { recursive: true, mode: 0o700 });
    const dirIdentity = options.dirIdentity ?? captureDirIdentity(options.outDir);
    assertDirIdentity(options.outDir, dirIdentity);
    const lockFile = join(options.outDir, 'feedback-notes.lock');
    if (!releaseLock) {
      releaseLock = acquireDirLock(lockFile);
    }
    const notesFile = join(options.outDir, projectFeedbackFilename(options.projectId));
    const screener = createScreener();

    const loadNotes = (): FeedbackNote[] => {
      assertDirIdentity(options.outDir, dirIdentity);
      const raw = readRegularFileBounded(notesFile, MAX_STORE_BYTES);
      if (raw === null) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Corrupt feedback store: expected versioned envelope object');
      }
      const env = parsed as Record<string, unknown>;
      if (env['schema'] !== FEEDBACK_SCHEMA || env['projectId'] !== options.projectId || !Array.isArray(env['notes'])) {
        throw new Error('Corrupt or mismatched project feedback store envelope');
      }
      if (env['notes'].length > MAX_FEEDBACK_NOTES) {
        throw new Error('Corrupt feedback store: exceeds maximum entry count');
      }
      const out: FeedbackNote[] = [];
      const seenRequests = new Set<string>();
      for (const rawEntry of env['notes']) {
        const clean = canonicalizeStoredNote(rawEntry, screener);
        if (!clean || seenRequests.has(clean.request)) {
          throw new Error('Corrupt feedback store: invalid, unscreened, or duplicate note entry');
        }
        seenRequests.add(clean.request);
        out.push(clean);
      }
      return out;
    };

    let boundPort = port;
    const allowedHosts = new Set<string>();
    const refreshAllowedHosts = (): void => {
      allowedHosts.clear();
      allowedHosts.add(`${urlHost}:${boundPort}`.toLowerCase());
      if (host === '127.0.0.1' || host === '::1' || host.toLowerCase() === 'localhost') {
        allowedHosts.add(`localhost:${boundPort}`);
        allowedHosts.add(`127.0.0.1:${boundPort}`);
        allowedHosts.add(`[::1]:${boundPort}`);
        if (boundPort === 80) {
          allowedHosts.add('localhost');
          allowedHosts.add('127.0.0.1');
          allowedHosts.add('[::1]');
        }
      }
    };

    const server = createServer((req, res) => {
      req.on('error', () => {
        if (!res.writableEnded) res.destroy();
      });

      const sendJson = (status: number, body: unknown, extraHeaders?: Record<string, string>): void => {
        if (res.writableEnded) return;
        const bytes = Buffer.from(JSON.stringify(body));
        res.writeHead(status, {
          'Content-Type': 'application/json',
          'Content-Length': bytes.length,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
          ...extraHeaders,
        });
        res.end(bytes);
      };

      try {
        const reqHost = (req.headers.host ?? '').toLowerCase();
        if (!allowedHosts.has(reqHost)) {
          sendJson(403, { error: 'Host header refused' });
          return;
        }

        // SEC-1 browser Origin check: reject any present Origin that does not match this loopback host.
        const originHeader = req.headers.origin;
        if (typeof originHeader === 'string' && originHeader.length > 0) {
          if (originHeader.toLowerCase() !== `http://${reqHost}`) {
            sendJson(403, { error: 'Origin header refused' });
            return;
          }
        }

        let parsedUrl: URL;
        try {
          parsedUrl = new URL(req.url ?? '/', 'http://localhost');
        } catch {
          sendJson(400, { error: 'Malformed request URL' });
          return;
        }
        const pathname = parsedUrl.pathname;

        if (pathname === '/feedback') {
          if (req.headers['x-trajectory'] !== 'feedback-v1') {
            sendJson(403, { error: 'Missing X-Trajectory header' });
            return;
          }
          // SEC-1 explicit session/machine-client authentication on loopback API.
          if (!tokensEqual(req.headers['x-trajectory-token'], sessionToken)) {
            sendJson(401, { error: 'Missing or invalid X-Trajectory-Token' });
            return;
          }

          if (req.method === 'GET') {
            try {
              const all = loadNotes();
              const safe = all.filter((n) => options.validIds.has(n.id));
              sendJson(200, safe);
            } catch {
              sendJson(500, { error: 'Feedback store unreadable; refusing to reset' });
            }
            return;
          }
          if (req.method === 'POST') {
            const mediaType = String(req.headers['content-type'] ?? '').split(';', 1)[0]!.trim().toLowerCase();
            if (mediaType !== 'application/json') {
              sendJson(415, { error: 'Expected Content-Type: application/json' });
              return;
            }
            const chunks: Buffer[] = [];
            let size = 0;
            let oversize = false;
            req.on('data', (chunk: Buffer) => {
              if (oversize) return;
              size += chunk.length;
              if (size > 4096) {
                oversize = true;
                sendJson(413, { error: 'Payload too large' }, { Connection: 'close' });
                req.destroy();
                return;
              }
              chunks.push(chunk);
            });
            req.on('end', () => {
              if (oversize || res.writableEnded) return;
              let payload: Record<string, unknown>;
              try {
                const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                  sendJson(400, { error: 'Expected JSON object' });
                  return;
                }
                payload = parsed as Record<string, unknown>;
              } catch {
                sendJson(400, { error: 'Malformed JSON' });
                return;
              }
              const id = payload['id'];
              const intent = payload['intent'];
              const request = payload['request'];
              const rawText = payload['text'];
              if (
                typeof id !== 'string' ||
                typeof intent !== 'string' ||
                typeof request !== 'string' ||
                typeof rawText !== 'string'
              ) {
                sendJson(400, { error: 'Invalid feedback payload types' });
                return;
              }
              const trimmed = rawText.trim();
              if (
                !options.validIds.has(id) ||
                screener.id(id) !== id ||
                !ALLOWED_INTENTS.has(intent as FeedbackNote['intent']) ||
                !/^[a-f0-9]{32}$/.test(request) ||
                trimmed.length < 1 ||
                trimmed.length > 450
              ) {
                sendJson(400, { error: 'Invalid feedback payload' });
                return;
              }
              const screened = screener.prose(trimmed);
              if (screened === null || !screened) {
                sendJson(422, { error: 'Note withheld by SEC-5 screening' });
                return;
              }
              // Check length AFTER normalization (e.g., tab -> 2 spaces expansion) so writes never violate reader bounds (R3-01).
              if (screened.length > 450) {
                sendJson(400, { error: 'Feedback text exceeds 450 characters after normalization' });
                return;
              }
              let existing: FeedbackNote[];
              try {
                existing = loadNotes();
              } catch {
                sendJson(500, { error: 'Feedback store unreadable; refusing to overwrite' });
                return;
              }
              const dup = existing.find((n) => n.request === request);
              if (dup) {
                if (dup.id === id && dup.intent === intent && dup.text === screened) {
                  sendJson(200, dup);
                } else {
                  sendJson(409, { error: 'Idempotency key reused with different feedback payload' });
                }
                return;
              }
              if (existing.length >= MAX_FEEDBACK_NOTES) {
                sendJson(507, { error: `Feedback store limit (${MAX_FEEDBACK_NOTES} notes) reached` });
                return;
              }
              const note: FeedbackNote = {
                request,
                id,
                intent: intent as FeedbackNote['intent'],
                text: screened,
                at: new Date().toISOString(),
              };
              const nextEnvelope: FeedbackStoreEnvelope = {
                schema: FEEDBACK_SCHEMA,
                projectId: options.projectId,
                notes: [note, ...existing],
              };
              const nextJson = JSON.stringify(nextEnvelope, null, 2);
              // Enforce serialized byte bound BEFORE writing so multi-byte UTF-8 notes can never brick loadNotes() (R3-01).
              if (Buffer.byteLength(nextJson, 'utf8') > MAX_STORE_BYTES) {
                sendJson(507, { error: `Feedback store byte limit (${MAX_STORE_BYTES} bytes) reached` });
                return;
              }
              try {
                assertDirIdentity(options.outDir, dirIdentity);
                assertOutsideAnyGitRepo(options.outDir);
                writeFileAtomic(notesFile, nextJson, 0o600);
              } catch {
                sendJson(500, { error: 'Failed to persist feedback note; existing notes preserved' });
                return;
              }
              sendJson(200, note);
            });
            return;
          }
          sendJson(405, { error: 'Method not allowed' });
          return;
        }

        if (req.method === 'GET' && pathname === '/app') {
          // SEC-1 origin-isolated authenticated document endpoint: Host + Origin already checked above; requires custom header + pageToken (R4-01).
          if (req.headers['x-trajectory'] !== 'page-v1') {
            sendJson(403, { error: 'Missing required X-Trajectory header' });
            return;
          }
          if (!tokensEqual(req.headers['x-trajectory-token'], pageToken)) {
            sendJson(401, { error: 'Missing or invalid page session token' });
            return;
          }
          const bytes = Buffer.from(options.html, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': bytes.length,
            'Cache-Control': 'private, no-store',
            'X-Frame-Options': 'DENY',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
          });
          res.end(bytes);
          return;
        }

        if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
          // Static zero-data, zero-cookie origin-scoped bootstrap shell (contains ZERO project data or tokens, R4-01).
          const bytes = Buffer.from(BOOTSTRAP_SHELL_HTML, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': bytes.length,
            'Cache-Control': 'no-store',
            'X-Frame-Options': 'DENY',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
          });
          res.end(bytes);
          return;
        }

        sendJson(404, { error: 'Not found' });
      } catch {
        sendJson(500, { error: 'Internal server error' });
      }
    });

    server.requestTimeout = 10_000;
    server.headersTimeout = 5_000;
    const finalRelease = releaseLock;
    server.once('close', finalRelease);

    return await new Promise((resolve, reject) => {
      const onListenError = (err: Error) => {
        finalRelease();
        reject(err);
      };
      server.once('error', onListenError);
      server.listen(port, host, () => {
        // Detach startup lock-releasing error listener once listening so transient post-listen errors keep lock until close (Neon F-07).
        server.off('error', onListenError);
        server.on('error', () => { /* keep directory lock held until server closes */ });
        const addr = server.address();
        if (!addr || typeof addr !== 'object' || !isLoopbackAddress(addr.address)) {
          server.close(() => {
            reject(
              new Error(
                `SEC-1 fail-closed: bound socket resolved to non-loopback address (${typeof addr === 'object' && addr ? addr.address : 'unknown'}).`,
              ),
            );
          });
          return;
        }
        boundPort = addr.port;
        refreshAllowedHosts();
        const baseUrl = `http://${urlHost}:${boundPort}/`;
        resolve({
          server,
          port: boundPort,
          url: baseUrl,
          authUrl: `${baseUrl}#auth=${pageToken}`,
          token: sessionToken,
          pageToken,
        });
      });
    });
  } catch (err) {
    releaseLock?.();
    throw err;
  }
}
