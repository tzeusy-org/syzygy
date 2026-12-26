import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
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
const FEEDBACK_SCHEMA = 'trajectory-feedback/v1' as const;
const ALLOWED_INTENTS = new Set<FeedbackNote['intent']>(['Question', 'Suggestion', 'Concern', 'Context']);
const LOCK_CONTENT_RE = /^(\d+):([0-9a-f]{16})\n?$/;
const TOKEN_HEX_RE = /^[0-9a-f]{48}$/;
const CANONICAL_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const ALLOWED_NOTE_KEYS = ['request', 'id', 'intent', 'text', 'at'] as const;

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

function parseCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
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
 * Exclusive atomic file replacement: opens temp file exclusively (`wx`), records ownership immediately
 * on `openSync` (so even mid-write errors clean up the partial file), closes FD in `finally`, then renames (R3-16).
 */
export function writeFileAtomic(filePath: string, contents: string, mode = 0o600): void {
  const suffix = randomBytes(8).toString('hex');
  const tmp = `${filePath}.tmp.${process.pid}.${suffix}`;
  let fd: number | undefined;
  let created = false;
  try {
    fd = openSync(tmp, 'wx', mode);
    created = true;
    writeFileSync(fd, contents, 'utf8');
    closeSync(fd);
    fd = undefined;
    renameSync(tmp, filePath);
  } catch (err) {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
    if (created) {
      try { unlinkSync(tmp); } catch { /* ignore */ }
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

function writeClaimFile(claimPath: string, content: string): void {
  let fd: number | undefined;
  let created = false;
  try {
    fd = openSync(claimPath, 'wx', 0o600);
    created = true;
    writeFileSync(fd, content, 'utf8');
  } catch (err) {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
      fd = undefined;
    }
    if (created) {
      try { unlinkSync(claimPath); } catch { /* ignore */ }
    }
    throw err;
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
  }
}

/**
 * Acquire a single-writer lockfile atomically via linkSync from a pre-populated claim file:
 * - Zero 0-byte startup race window (lockfile appears atomically with `${pid}:${token}\n`).
 * - Serializes confirmed-dead-PID recovery under a PID-tagged `.evict` guard (recovering dead `.evict` owners too, R3-16 / Neon #4).
 * - Never treats empty/malformed/unreadable locks as stale (fail-closed).
 * - Verifies exact `${pid}:${token}\n` ownership before unlinking on release.
 */
export function acquireDirLock(lockPath: string): () => void {
  const token = randomBytes(8).toString('hex');
  const expectedContent = `${process.pid}:${token}\n`;
  const claimPath = `${lockPath}.claim.${process.pid}.${token}`;

  writeClaimFile(claimPath, expectedContent);
  try {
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

      // Confirmed dead owner: acquire PID-tagged `.evict` guard via linkSync (recoverable if prior evictor crashed!).
      const evictPath = `${lockPath}.evict`;
      let ownsEvict = false;
      const tryClaimEvict = (): boolean => {
        try {
          linkSync(claimPath, evictPath);
          ownsEvict = true;
          return true;
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
          return false;
        }
      };

      try {
        if (!tryClaimEvict()) {
          let evictRaw: string;
          try {
            evictRaw = readFileSync(evictPath, 'utf8');
          } catch {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath}.`);
          }
          const em = LOCK_CONTENT_RE.exec(evictRaw);
          if (!em) {
            throw new Error(`Unrecognized lock recovery guard at ${evictPath}; refusing to overwrite.`);
          }
          const evictPid = Number(em[1]);
          if (evictPid === process.pid || isProcessAlive(evictPid)) {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath} (PID ${evictPid}).`);
          }
          // Prior recovery process died mid-eviction: remove its dead `.evict` guard and retry once.
          if (readFileSync(evictPath, 'utf8') === evictRaw) {
            unlinkSync(evictPath);
          }
          if (!tryClaimEvict()) {
            throw new Error(`Concurrent lock recovery in progress at ${lockPath}.`);
          }
        }

        const recheck = readFileSync(lockPath, 'utf8');
        if (recheck !== existingRaw) {
          throw new Error(`Preview lock ${lockPath} changed hands during recovery.`);
        }
        unlinkSync(lockPath);
        linkSync(claimPath, lockPath);
        acquired = true;
      } finally {
        if (ownsEvict) {
          try {
            if (readFileSync(evictPath, 'utf8') === expectedContent) {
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
    !CANONICAL_ISO_RE.test(at) ||
    !Number.isFinite(Date.parse(at))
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
  /** Optional explicit per-session auth token (48 lowercase hex chars; generated if omitted). */
  token?: string;
  /** Optional pre-acquired lock release handle (so CLI can acquire lock BEFORE writing output files). */
  releaseLock?: () => void;
}

export async function startLocalServer(
  options: ServeOptions,
): Promise<{ server: Server; url: string; authUrl: string; port: number; token: string }> {
  const host = (options.host ?? '127.0.0.1').trim();
  let releaseLock: (() => void) | undefined = options.releaseLock;

  try {
    if (!isAllowedBindHost(host)) {
      throw new Error(
        `Refusing unsafe bind address (SEC-1): "${host}". Plain HTTP is restricted strictly to loopback (127.0.0.1, localhost, ::1).`,
      );
    }
    const sessionToken = options.token ?? generateSessionToken();
    if (!TOKEN_HEX_RE.test(sessionToken)) {
      throw new Error('Invalid session token format (expected 48 lowercase hex characters).');
    }
    if (!options.projectId || typeof options.projectId !== 'string') {
      throw new Error('ServeOptions.projectId is required.');
    }

    const urlHost = host.includes(':') ? `[${host}]` : host;
    const port = options.port ?? 0;
    mkdirSync(options.outDir, { recursive: true, mode: 0o700 });
    const dirIdentity = captureDirIdentity(options.outDir);
    const lockFile = join(options.outDir, 'feedback-notes.lock');
    if (!releaseLock) {
      releaseLock = acquireDirLock(lockFile);
    }
    const notesFile = join(options.outDir, projectFeedbackFilename(options.projectId));
    const screener = createScreener();

    const loadNotes = (): FeedbackNote[] => {
      assertDirIdentity(options.outDir, dirIdentity);
      if (!existsSync(notesFile)) return [];
      const st = statSync(notesFile);
      if (st.size > MAX_STORE_BYTES) {
        throw new Error('Corrupt feedback store: exceeds maximum byte bound');
      }
      const parsed: unknown = JSON.parse(readFileSync(notesFile, 'utf8'));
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

        if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
          // SEC-1 authenticated loopback page bootstrap: never serve project data or session token to unauthenticated callers (R3-02).
          const queryTok = parsedUrl.searchParams.get('token');
          const cookieTok = parseCookie(req.headers.cookie, 'trajectory_session');
          const headerTok = req.headers['x-trajectory-token'];
          const authedByQuery = tokensEqual(queryTok, sessionToken);
          const authed = authedByQuery || tokensEqual(cookieTok, sessionToken) || tokensEqual(headerTok, sessionToken);
          if (!authed) {
            const denied = Buffer.from(
              '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Authentication required</title></head><body><h1>401 Authentication required</h1><p>Open the tokenized loopback URL printed in your terminal to view this Trajectory preview.</p></body></html>',
              'utf8',
            );
            res.writeHead(401, {
              'Content-Type': 'text/html; charset=utf-8',
              'Content-Length': denied.length,
              'Cache-Control': 'no-store',
              'X-Frame-Options': 'DENY',
              'X-Content-Type-Options': 'nosniff',
              'Referrer-Policy': 'no-referrer',
              'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
            });
            res.end(denied);
            return;
          }

          const bytes = Buffer.from(options.html, 'utf8');
          const headers: Record<string, string | number> = {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': bytes.length,
            'Cache-Control': 'private, no-store',
            'X-Frame-Options': 'DENY',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            'Content-Security-Policy':
              "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
          };
          if (authedByQuery) {
            headers['Set-Cookie'] = `trajectory_session=${sessionToken}; HttpOnly; SameSite=Strict; Path=/`;
          }
          res.writeHead(200, headers);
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
      server.once('error', (err) => {
        finalRelease();
        reject(err);
      });
      server.listen(port, host, () => {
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
          authUrl: `${baseUrl}?token=${sessionToken}`,
          token: sessionToken,
        });
      });
    });
  } catch (err) {
    releaseLock?.();
    throw err;
  }
}
