// SEC-1 fail-closed static file server for Polaris Folio sites.
// Refuses 0.0.0.0, ::, public, and LAN addresses before opening any socket.
// Permits only loopback (127.0.0.1, ::1, localhost) and Tailscale CGNAT IPv4 (100.64.0.0/10).
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';

export type ServeHostCheck =
  | { readonly ok: true; readonly normalizedHost: string; readonly kind: 'loopback' | 'tailnet' }
  | { readonly ok: false; readonly reason: string };

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u;

export function isTailscaleCgnatIpv4(host: string): boolean {
  const match = IPV4_RE.exec(host);
  if (match === null) return false;
  const octets = [match[1]!, match[2]!, match[3]!, match[4]!];
  // Reject leading zeros (e.g. 0100.64.0.1) to avoid ambiguous IPv4 parsing.
  if (octets.some((o) => o.length > 1 && o.startsWith('0'))) return false;
  const nums = octets.map((o) => Number(o));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  // 100.64.0.0/10 => first octet 100, second octet 64..127.
  return nums[0] === 100 && nums[1]! >= 64 && nums[1]! <= 127;
}

/** Validates a bind address fail-closed under SEC-1 before listen(). */
export function validateServeHost(host: string): ServeHostCheck {
  const trimmed = host.trim();
  if (trimmed === '127.0.0.1' || trimmed === '::1' || trimmed === 'localhost') {
    return { ok: true, normalizedHost: trimmed, kind: 'loopback' };
  }
  if (isTailscaleCgnatIpv4(trimmed)) {
    return { ok: true, normalizedHost: trimmed, kind: 'tailnet' };
  }
  return {
    ok: false,
    reason:
      `SEC-1 refusal: bind host ${JSON.stringify(host)} is not permitted. ` +
      'Allowed hosts are loopback (127.0.0.1, ::1, localhost) or an explicit Tailscale CGNAT IPv4 address (100.64.0.0/10). ' +
      'Wildcard (0.0.0.0, ::) and LAN/public binds are refused.',
  };
}

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export interface StartedFolioServer {
  readonly server: Server;
  readonly host: string;
  readonly port: number;
  readonly url: string;
  readonly kind: 'loopback' | 'tailnet';
  readonly close: () => Promise<void>;
}

/** Starts a read-only local HTTP server serving a bundled Folio directory. */
export async function startFolioServer(
  rootDir: string,
  options: { readonly host?: string; readonly port?: number } = {},
): Promise<StartedFolioServer> {
  const requestedHost = options.host ?? '127.0.0.1';
  const check = validateServeHost(requestedHost);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  const port = options.port ?? 0;
  const resolvedInput = resolve(rootDir);
  if (!existsSync(resolvedInput) || !statSync(resolvedInput).isDirectory()) {
    throw new Error(`Folio directory does not exist: ${resolvedInput}`);
  }
  const resolvedRoot = realpathSync(resolvedInput);
  const allowedHosts = new Set<string>(
    check.kind === 'loopback'
      ? ['127.0.0.1', 'localhost', '[::1]', '::1']
      : [check.normalizedHost],
  );

  const server = createServer((req, res) => {
    const hostHeader = req.headers.host;
    if (typeof hostHeader === 'string' && hostHeader.length > 0) {
      const hostOnly = hostHeader.startsWith('[')
        ? hostHeader.slice(0, hostHeader.indexOf(']') + 1)
        : hostHeader.split(':')[0]!;
      if (!allowedHosts.has(hostOnly.toLowerCase())) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
        res.end('Forbidden host');
        return;
      }
    }
    const rawUrl = req.url ?? '/';
    let pathname: string;
    try {
      pathname = decodeURIComponent(rawUrl.split('?')[0] ?? '/');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      res.end('Bad request');
      return;
    }
    if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').includes('..')) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      res.end('Forbidden');
      return;
    }
    const rel = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
    const candidate = resolve(resolvedRoot, `.${rel}`);
    if (candidate !== resolvedRoot && !candidate.startsWith(`${resolvedRoot}${sep}`)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      res.end('Forbidden');
      return;
    }
    if (!existsSync(candidate) || !statSync(candidate).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      res.end('Not found');
      return;
    }
    const realCandidate = realpathSync(candidate);
    if (!realCandidate.startsWith(`${resolvedRoot}${sep}`)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      res.end('Forbidden');
      return;
    }
    const contentType = MIME_BY_EXT[extname(realCandidate).toLowerCase()] ?? 'application/octet-stream';
    const body = readFileSync(realCandidate);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': body.byteLength,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(body);
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, check.normalizedHost, () => {
      server.off('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address() as AddressInfo;
  const hostForUrl = check.normalizedHost.includes(':') ? `[${check.normalizedHost}]` : check.normalizedHost;
  const url = `http://${hostForUrl}:${addr.port}/`;

  return {
    server,
    host: check.normalizedHost,
    port: addr.port,
    url,
    kind: check.kind,
    close: () =>
      new Promise<void>((resolveClose, rejectClose) => {
        server.close((err) => (err ? rejectClose(err) : resolveClose()));
      }),
  };
}
