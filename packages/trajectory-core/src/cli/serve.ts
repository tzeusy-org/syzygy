import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import type { FeedbackNote } from '../core/types.js';
import { createScreener } from './screen.js';

const MAX_FEEDBACK_NOTES = 500;
const ALLOWED_INTENTS = new Set(['Question', 'Suggestion', 'Concern', 'Context']);

/**
 * SEC-1 fail-closed bind guard (security.md §Non-negotiable rules):
 * Plain unauthenticated HTTP is restricted strictly to loopback (127.0.0.1, localhost, ::1).
 * For tailnet access, front the loopback listener with an authenticated TLS proxy (e.g. `tailscale serve`).
 */
export function isAllowedBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === '127.0.0.1' || normalized === 'localhost' || normalized === '::1';
}

/**
 * Exclusive atomic file replacement: uses a random suffix with O_CREAT|O_EXCL (`wx`)
 * so pre-existing symlinks or files cannot be clobbered, and cleans up on error.
 */
export function writeFileAtomic(filePath: string, contents: string, mode = 0o600): void {
  const suffix = randomBytes(8).toString('hex');
  const tmp = `${filePath}.tmp.${process.pid}.${suffix}`;
  try {
    writeFileSync(tmp, contents, { mode, flag: 'wx' });
    renameSync(tmp, filePath);
  } catch (err) {
    try {
      unlinkSync(tmp);
    } catch {
      // ignore cleanup error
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

/** Acquire a single-writer lockfile in `outDir` so two preview servers cannot silently clobber feedback notes. */
function acquireDirLock(lockPath: string): () => void {
  const tryCreate = (): boolean => {
    try {
      const fd = openSync(lockPath, 'wx', 0o600);
      writeFileSync(fd, `${process.pid}\n`);
      closeSync(fd);
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      return false;
    }
  };

  if (!tryCreate()) {
    let ownerPid = NaN;
    try {
      ownerPid = Number(readFileSync(lockPath, 'utf8').trim());
    } catch {
      ownerPid = NaN;
    }
    if (Number.isInteger(ownerPid) && isProcessAlive(ownerPid)) {
      throw new Error(`Another Trajectory server (PID ${ownerPid}) already owns ${lockPath}. Stop it or use a separate --out directory.`);
    }
    try {
      unlinkSync(lockPath);
    } catch {
      // ignore
    }
    if (!tryCreate()) {
      throw new Error(`Unable to acquire preview server lock at ${lockPath}.`);
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      unlinkSync(lockPath);
    } catch {
      // ignore
    }
  };
}

function isValidStoredNote(entry: unknown): entry is FeedbackNote {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const e = entry as Record<string, unknown>;
  return (
    typeof e['request'] === 'string' &&
    /^[a-f0-9]{32}$/.test(e['request']) &&
    typeof e['id'] === 'string' &&
    e['id'].length > 0 &&
    typeof e['intent'] === 'string' &&
    ALLOWED_INTENTS.has(e['intent']) &&
    typeof e['text'] === 'string' &&
    typeof e['at'] === 'string'
  );
}

export interface ServeOptions {
  html: string;
  outDir: string;
  validIds: ReadonlySet<string>;
  host?: string;
  port?: number;
}

export async function startLocalServer(options: ServeOptions): Promise<{ server: Server; url: string; port: number }> {
  const host = (options.host ?? '127.0.0.1').trim();
  if (!isAllowedBindHost(host)) {
    throw new Error(
      `Refusing unsafe bind address (SEC-1): "${host}". Plain HTTP is restricted to loopback (127.0.0.1, localhost, ::1); use an authenticated TLS proxy (e.g. tailscale serve) for tailnet access.`,
    );
  }
  const urlHost = host.includes(':') ? `[${host}]` : host;
  const port = options.port ?? 0;
  const notesFile = join(options.outDir, 'feedback-notes.json');
  const lockFile = join(options.outDir, 'feedback-notes.lock');
  const screener = createScreener();
  mkdirSync(options.outDir, { recursive: true, mode: 0o700 });
  const releaseLock = acquireDirLock(lockFile);

  const loadNotes = (): FeedbackNote[] => {
    if (!existsSync(notesFile)) return [];
    const parsed: unknown = JSON.parse(readFileSync(notesFile, 'utf8'));
    if (!Array.isArray(parsed) || !parsed.every(isValidStoredNote)) {
      throw new Error('Corrupt feedback-notes.json: invalid note structure');
    }
    return parsed;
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
      if (req.method === 'GET') {
        try {
          const all = loadNotes();
          // Re-screen stored text fail-closed on read (SEC-5).
          const safe = all.map((n) => {
            const screened = screener.prose(n.text);
            return screened === null ? { ...n, text: '[Withheld by SEC-5 screening]' } : n;
          });
          sendJson(200, safe);
        } catch {
          sendJson(500, { error: 'Feedback store unreadable; refusing to reset' });
        }
        return;
      }
      if (req.method === 'POST') {
        const ct = String(req.headers['content-type'] ?? '').toLowerCase();
        if (!ct.startsWith('application/json')) {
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
            !ALLOWED_INTENTS.has(intent) ||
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
      boundPort = typeof addr === 'object' && addr ? addr.port : port;
      refreshAllowedHosts();
      resolve({ server, port: boundPort, url: `http://${urlHost}:${boundPort}/` });
    });
  });
}
