import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  closeSync,
  existsSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import type { FeedbackNote } from '../core/types.js';
import { createScreener, type Screener } from './screen.js';

const MAX_FEEDBACK_NOTES = 500;
const MAX_STORE_BYTES = 512 * 1024;
const ALLOWED_INTENTS = new Set<FeedbackNote['intent']>(['Question', 'Suggestion', 'Concern', 'Context']);
const LOCK_CONTENT_RE = /^(\d+):([0-9a-f]{16})\n?$/;
const ALLOWED_NOTE_KEYS = ['request', 'id', 'intent', 'text', 'at'] as const;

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

/** Generate a per-session cryptographic token for SEC-1 loopback API authentication. */
export function generateSessionToken(): string {
  return randomBytes(24).toString('hex');
}

function tokensEqual(provided: unknown, expected: string): boolean {
  if (typeof provided !== 'string' || provided.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'));
}

/**
 * Exclusive atomic file replacement: uses a random suffix with O_CREAT|O_EXCL (`wx`)
 * so pre-existing symlinks or files cannot be clobbered, and only cleans up temp files
 * actually created by this invocation.
 */
export function writeFileAtomic(filePath: string, contents: string, mode = 0o600): void {
  const suffix = randomBytes(8).toString('hex');
  const tmp = `${filePath}.tmp.${process.pid}.${suffix}`;
  let created = false;
  try {
    writeFileSync(tmp, contents, { mode, flag: 'wx' });
    created = true;
    renameSync(tmp, filePath);
  } catch (err) {
    if (created) {
      try {
        unlinkSync(tmp);
      } catch {
        // ignore cleanup error
      }
    }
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
 * Acquire a single-writer lockfile atomically via linkSync from a pre-populated claim file:
 * - Zero 0-byte startup race window (lockfile appears atomically with `${pid}:${token}\n`).
 * - Serializes stale-lock recovery through an exclusive `.evict` guard and re-verifies the dead owner before unlinking.
 * - Never treats empty/malformed/unreadable locks as stale (fail-closed).
 * - Verifies exact `${pid}:${token}\n` ownership before unlinking on release.
 */
export function acquireDirLock(lockPath: string): () => void {
  const token = randomBytes(8).toString('hex');
  const expectedContent = `${process.pid}:${token}\n`;
  const claimPath = `${lockPath}.claim.${process.pid}.${token}`;

  let claimCreated = false;
  try {
    writeFileSync(claimPath, expectedContent, { mode: 0o600, flag: 'wx' });
    claimCreated = true;

    let acquired = false;
    try {
      linkSync(claimPath, lockPath);
      acquired = true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }

    if (!acquired) {
      let existingRaw: string;
      try {
        existingRaw = readFileSync(lockPath, 'utf8');
      } catch {
        throw new Error(`Unable to inspect existing preview lock at ${lockPath}; refusing to overwrite.`);
      }
      const m = LOCK_CONTENT_RE.exec(existingRaw);
      if (!m) {
        throw new Error(`Unrecognized preview lock format at ${lockPath}; refusing to overwrite.`);
      }
      const ownerPid = Number(m[1]);
      if (ownerPid === process.pid || isProcessAlive(ownerPid)) {
        throw new Error(`Another Trajectory server (PID ${ownerPid}) already owns ${lockPath}. Stop it or use a separate --out directory.`);
      }

      // Confirmed dead owner: serialize recovery under an exclusive `.evict` guard so two waiters cannot clobber each other.
      const evictPath = `${lockPath}.evict`;
      let evictFd: number | undefined;
      try {
        evictFd = openSync(evictPath, 'wx', 0o600);
        const recheck = readFileSync(lockPath, 'utf8');
        if (recheck !== existingRaw) {
          throw new Error(`Preview lock ${lockPath} changed hands during recovery.`);
        }
        unlinkSync(lockPath);
        linkSync(claimPath, lockPath);
        acquired = true;
      } catch (evictErr) {
        const code = (evictErr as NodeJS.ErrnoException).code;
        if (code === 'EEXIST') {
          throw new Error(`Concurrent lock recovery in progress at ${lockPath}.`);
        }
        throw evictErr;
      } finally {
        if (evictFd !== undefined) {
          try { closeSync(evictFd); } catch { /* ignore */ }
          try { unlinkSync(evictPath); } catch { /* ignore */ }
        }
      }
    }
  } finally {
    if (claimCreated) {
      try { unlinkSync(claimPath); } catch { /* ignore */ }
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      if (readFileSync(lockPath, 'utf8') === expectedContent) {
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
    !Number.isFinite(Date.parse(at))
  ) {
    return null;
  }
  return {
    request,
    id,
    intent: intent as FeedbackNote['intent'],
    text,
    at,
  };
}

function screenNoteForResponse(note: FeedbackNote, screener: Screener): FeedbackNote {
  const screened = screener.prose(note.text);
  return {
    request: note.request,
    id: note.id,
    intent: note.intent,
    text: typeof screened === 'string' && screened.length > 0 ? screened : '[Withheld by SEC-5 screening]',
    at: note.at,
  };
}

export interface ServeOptions {
  html: string;
  outDir: string;
  validIds: ReadonlySet<string>;
  host?: string;
  port?: number;
  /** Optional explicit per-session auth token (generated automatically if omitted). */
  token?: string;
  /** Optional pre-acquired lock release handle (so CLI can acquire lock BEFORE writing output files). */
  releaseLock?: () => void;
}

export async function startLocalServer(
  options: ServeOptions,
): Promise<{ server: Server; url: string; port: number; token: string }> {
  const host = (options.host ?? '127.0.0.1').trim();
  if (!isAllowedBindHost(host)) {
    throw new Error(
      `Refusing unsafe bind address (SEC-1): "${host}". Plain HTTP is restricted strictly to loopback (127.0.0.1, localhost, ::1).`,
    );
  }
  const urlHost = host.includes(':') ? `[${host}]` : host;
  const port = options.port ?? 0;
  const sessionToken = options.token ?? generateSessionToken();
  const notesFile = join(options.outDir, 'feedback-notes.json');
  const lockFile = join(options.outDir, 'feedback-notes.lock');
  const screener = createScreener();
  mkdirSync(options.outDir, { recursive: true, mode: 0o700 });
  const releaseLock = options.releaseLock ?? acquireDirLock(lockFile);

  const loadNotes = (): FeedbackNote[] => {
    if (!existsSync(notesFile)) return [];
    const st = statSync(notesFile);
    if (st.size > MAX_STORE_BYTES) {
      throw new Error('Corrupt feedback-notes.json: exceeds maximum byte bound');
    }
    const parsed: unknown = JSON.parse(readFileSync(notesFile, 'utf8'));
    if (!Array.isArray(parsed) || parsed.length > MAX_FEEDBACK_NOTES) {
      throw new Error('Corrupt feedback-notes.json: invalid array or entry count');
    }
    const out: FeedbackNote[] = [];
    const seenRequests = new Set<string>();
    for (const rawEntry of parsed) {
      const clean = canonicalizeStoredNote(rawEntry, screener);
      if (!clean || seenRequests.has(clean.request)) {
        throw new Error('Corrupt feedback-notes.json: invalid or duplicate note structure');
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

    let pathname = '/';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      sendJson(400, { error: 'Malformed request URL' });
      return;
    }

    if (pathname === '/feedback') {
      if (req.headers['x-trajectory'] !== 'feedback-v1') {
        sendJson(403, { error: 'Missing X-Trajectory header' });
        return;
      }
      // SEC-1 explicit session/machine-client authentication on loopback API.
      const providedToken = req.headers['x-trajectory-token'];
      if (!tokensEqual(providedToken, sessionToken)) {
        sendJson(401, { error: 'Missing or invalid X-Trajectory-Token' });
        return;
      }

      if (req.method === 'GET') {
        try {
          const all = loadNotes();
          // Scope to current project's valid IDs and return fresh canonical screened 5-key objects (SEC-5).
          const safe = all
            .filter((n) => options.validIds.has(n.id))
            .map((n) => screenNoteForResponse(n, screener));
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
              sendJson(200, screenNoteForResponse(dup, screener));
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
          existing.unshift(note);
          try {
            writeFileAtomic(notesFile, JSON.stringify(existing, null, 2), 0o600);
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

    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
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

    sendJson(404, { error: 'Not found' });
  });

  server.requestTimeout = 10_000;
  server.headersTimeout = 5_000;
  server.once('close', releaseLock);

  return new Promise((resolve, reject) => {
    server.once('error', (err) => {
      releaseLock();
      reject(err);
    });
    server.listen(port, host, () => {
      const addr = server.address();
      if (!addr || typeof addr !== 'object' || !isLoopbackAddress(addr.address)) {
        server.close(() => {
          reject(new Error(`SEC-1 fail-closed: bound socket resolved to non-loopback address (${typeof addr === 'object' && addr ? addr.address : 'unknown'}).`));
        });
        return;
      }
      boundPort = addr.port;
      refreshAllowedHosts();
      resolve({ server, port: boundPort, url: `http://${urlHost}:${boundPort}/`, token: sessionToken });
    });
  });
}
