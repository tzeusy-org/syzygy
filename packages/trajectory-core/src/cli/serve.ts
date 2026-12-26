import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { isIPv4 } from 'node:net';
import { join } from 'node:path';
import type { FeedbackNote } from '../core/types.js';
import { createScreener } from './screen.js';

/**
 * SEC-1 fail-closed bind guard: allows loopback (127.0.0.1, ::1) or Tailscale CGNAT (100.64.0.0/10) only.
 * Refuses 0.0.0.0, ::, and public/LAN addresses.
 */
export function isAllowedBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (normalized === '127.0.0.1' || normalized === 'localhost' || normalized === '::1') return true;
  if (isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    const a = parts[0]!;
    const b = parts[1]!;
    // Tailscale CGNAT 100.64.0.0/10
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function writeFileAtomic(filePath: string, contents: string, mode = 0o600): void {
  const tmp = `${filePath}.tmp.${process.pid}`;
  writeFileSync(tmp, contents, { mode });
  renameSync(tmp, filePath);
}

export interface ServeOptions {
  html: string;
  outDir: string;
  validIds: ReadonlySet<string>;
  host?: string;
  port?: number;
}

export function startLocalServer(options: ServeOptions): Promise<{ server: Server; url: string; port: number }> {
  const host = (options.host ?? '127.0.0.1').trim();
  if (!isAllowedBindHost(host)) {
    throw new Error(`Refusing unsafe bind address (SEC-1): "${host}". Only loopback or tailnet (100.64.0.0/10) is allowed.`);
  }
  const urlHost = host.includes(':') ? `[${host}]` : host;
  const port = options.port ?? 0;
  const notesFile = join(options.outDir, 'feedback-notes.json');
  const screener = createScreener();
  mkdirSync(options.outDir, { recursive: true, mode: 0o700 });

  const loadNotes = (): FeedbackNote[] => {
    if (!existsSync(notesFile)) return [];
    const parsed: unknown = JSON.parse(readFileSync(notesFile, 'utf8'));
    if (!Array.isArray(parsed)) throw new Error('Corrupt feedback-notes.json: expected JSON array');
    return parsed as FeedbackNote[];
  };

  let boundPort = port;
  const allowedHosts = new Set<string>();
  const refreshAllowedHosts = (): void => {
    allowedHosts.clear();
    allowedHosts.add(`${urlHost}:${boundPort}`.toLowerCase());
    if (host === '127.0.0.1' || host === '::1') {
      allowedHosts.add(`localhost:${boundPort}`);
    }
  };

  const server = createServer((req, res) => {
    const reqHost = (req.headers.host ?? '').toLowerCase();
    if (!allowedHosts.has(reqHost)) {
      res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'Host header refused' }));
      return;
    }

    const sendJson = (status: number, body: unknown): void => {
      const bytes = Buffer.from(JSON.stringify(body));
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Content-Length': bytes.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      });
      res.end(bytes);
    };

    if (req.url === '/feedback') {
      if (req.headers['x-trajectory'] !== 'feedback-v1') {
        sendJson(403, { error: 'Missing X-Trajectory header' });
        return;
      }
      if (req.method === 'GET') {
        try {
          sendJson(200, loadNotes());
        } catch {
          sendJson(500, { error: 'Feedback store unreadable; refusing to reset' });
        }
        return;
      }
      if (req.method === 'POST') {
        const chunks: Buffer[] = [];
        let size = 0;
        let oversize = false;
        req.on('data', (chunk: Buffer) => {
          if (oversize) return;
          size += chunk.length;
          if (size > 4096) {
            oversize = true;
            sendJson(413, { error: 'Payload too large' });
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => {
          if (oversize) return;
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
            !['Question', 'Suggestion', 'Concern', 'Context'].includes(intent) ||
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
            sendJson(200, dup);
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
          writeFileAtomic(notesFile, JSON.stringify(existing, null, 2), 0o600);
          sendJson(200, note);
        });
        return;
      }
      sendJson(405, { error: 'Method not allowed' });
      return;
    }

    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
      const bytes = Buffer.from(options.html, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': bytes.length,
        'Cache-Control': 'private, no-store',
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(bytes);
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      boundPort = typeof addr === 'object' && addr ? addr.port : port;
      refreshAllowedHosts();
      resolve({ server, port: boundPort, url: `http://${urlHost}:${boundPort}/` });
    });
  });
}
