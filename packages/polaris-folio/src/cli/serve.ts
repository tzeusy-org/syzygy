// SEC-1 fail-closed loopback-only static file server for Polaris Folio sites.
// Permits loopback binds (127.0.0.1, ::1, localhost) only; beyond localhost requires authenticated TLS
// via `tailscale serve` paired with explicit `--allow-host <node>.ts.net` so the forwarded tailnet Host
// header is verified while the socket stays strictly loopback-only. Blocks cross-site/XSSI subresource
// reads (`Cross-Origin-Resource-Policy: same-origin`, `Sec-Fetch-Site`, `Origin`), strict `Host`+port
// checks, hidden dotfiles, traversal, and oversized files.
import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, resolve, sep } from 'node:path';

export type ServeHostCheck =
  | { readonly ok: true; readonly normalizedHost: string; readonly kind: 'loopback' }
  | { readonly ok: false; readonly reason: string };

export type AllowHostCheck =
  | { readonly ok: true; readonly normalizedHost: string }
  | { readonly ok: false; readonly reason: string };

const MAX_SERVED_FILE_BYTES = 32 * 1024 * 1024;
const LOOPBACK_IPV4_OR_NAME_HOST_RE = /^(127\.0\.0\.1|localhost)(?::(\d{1,5}))?$/iu;
const LOOPBACK_IPV6_HOST_RE = /^(\[::1\])(?::(\d{1,5}))?$/iu;
const ALLOWED_ORIGIN_RE = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(\d{1,5})$/iu;
const TAILNET_FQDN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.ts\.net$/iu;

/** Validates a bind address fail-closed under SEC-1 before listen(). */
export function validateServeHost(host: string): ServeHostCheck {
  const trimmed = host.trim();
  if (trimmed === '127.0.0.1' || trimmed === '::1' || trimmed === 'localhost') {
    return { ok: true, normalizedHost: trimmed, kind: 'loopback' };
  }
  return {
    ok: false,
    reason:
      `SEC-1 refusal: bind host ${JSON.stringify(host)} is not permitted. ` +
      'Polaris static preview binds to loopback only (127.0.0.1, ::1, localhost). ' +
      'For tailnet access with authenticated TLS, bind loopback with `--allow-host <node>.ts.net` and proxy via `tailscale serve`.',
  };
}

/** Validates an explicit Tailscale MagicDNS hostname allowed as a reverse-proxied Host/Origin header. */
export function validateAllowHost(host: string): AllowHostCheck {
  const trimmed = host.trim().toLowerCase();
  if (TAILNET_FQDN_RE.test(trimmed)) {
    return { ok: true, normalizedHost: trimmed };
  }
  return {
    ok: false,
    reason:
      `SEC-1 refusal: --allow-host ${JSON.stringify(host)} must be a Tailscale *.ts.net hostname (e.g. my-box.tailnet.ts.net).`,
  };
}

function isAllowedHostHeader(hostHeader: string, boundPort: number, allowTailnetHost?: string): boolean {
  const lower = hostHeader.trim().toLowerCase();
  if (allowTailnetHost !== undefined && (lower === allowTailnetHost || lower === `${allowTailnetHost}:443`)) {
    return true;
  }
  const m = hostHeader.startsWith('[')
    ? LOOPBACK_IPV6_HOST_RE.exec(hostHeader)
    : LOOPBACK_IPV4_OR_NAME_HOST_RE.exec(hostHeader);
  if (m === null) return false;
  const portPart = m[2];
  if (portPart !== undefined && portPart !== String(boundPort)) {
    return false;
  }
  return true;
}

function isAllowedOriginHeader(originHeader: string, boundPort: number, allowTailnetHost?: string): boolean {
  const trimmed = originHeader.trim().toLowerCase();
  if (allowTailnetHost !== undefined && trimmed === `https://${allowTailnetHost}`) {
    return true;
  }
  const m = ALLOWED_ORIGIN_RE.exec(trimmed);
  return m !== null && m[1] === String(boundPort);
}

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
} as const;

export interface StartedFolioServer {
  readonly server: Server;
  readonly host: string;
  readonly port: number;
  readonly url: string;
  readonly kind: 'loopback';
  readonly allowHost?: string;
  readonly close: () => Promise<void>;
}

/** Starts a read-only loopback HTTP server serving a bundled Folio directory. */
export async function startFolioServer(
  rootDir: string,
  options: { readonly host?: string; readonly port?: number; readonly allowHost?: string } = {},
): Promise<StartedFolioServer> {
  const requestedHost = options.host ?? '127.0.0.1';
  const check = validateServeHost(requestedHost);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  let normalizedAllowHost: string | undefined;
  if (options.allowHost !== undefined) {
    const ah = validateAllowHost(options.allowHost);
    if (!ah.ok) throw new Error(ah.reason);
    normalizedAllowHost = ah.normalizedHost;
  }
  const port = options.port ?? 0;
  const resolvedInput = resolve(rootDir);
  if (!existsSync(resolvedInput) || !statSync(resolvedInput).isDirectory()) {
    throw new Error(`Folio directory does not exist: ${resolvedInput}`);
  }
  const resolvedRoot = realpathSync(resolvedInput);
  let boundPort = port;

  const sendText = (
    res: ServerResponse,
    status: number,
    message: string,
    extra: Record<string, string> = {},
  ): void => {
    res.writeHead(status, {
      'Content-Type': 'text/plain; charset=utf-8',
      ...SECURITY_HEADERS,
      ...extra,
    });
    res.end(message);
  };

  const server = createServer((req, res) => {
    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
      return;
    }

    const hostHeader = req.headers.host;
    if (typeof hostHeader !== 'string' || hostHeader.length === 0) {
      sendText(res, 400, 'Missing Host header');
      return;
    }
    if (!isAllowedHostHeader(hostHeader, boundPort, normalizedAllowHost)) {
      sendText(res, 403, 'Forbidden host');
      return;
    }

    const rawUrl = req.url ?? '/';
    let pathname: string;
    try {
      pathname = decodeURIComponent(rawUrl.split('?')[0] ?? '/');
    } catch {
      sendText(res, 400, 'Bad request');
      return;
    }
    const pathSegments = pathname.split('/');
    if (
      pathname.includes('\\')
      || pathname.includes('\0')
      || pathSegments.includes('..')
      || pathSegments.some((s) => s.startsWith('.'))
    ) {
      sendText(res, 403, 'Forbidden');
      return;
    }
    const rel = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
    const isHtmlDocTarget = rel.toLowerCase().endsWith('.html');

    // SEC-1 XSSI / CSRF browser origin guards: refuse cross-site subresource/script reads (e.g. edition.js),
    // while allowing top-level HTML document navigation links (`Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`).
    const fetchSite = req.headers['sec-fetch-site'];
    if (typeof fetchSite === 'string' && fetchSite.length > 0) {
      const normalizedSite = fetchSite.trim().toLowerCase();
      const fetchMode = typeof req.headers['sec-fetch-mode'] === 'string' ? req.headers['sec-fetch-mode'].trim().toLowerCase() : '';
      const fetchDest = typeof req.headers['sec-fetch-dest'] === 'string' ? req.headers['sec-fetch-dest'].trim().toLowerCase() : '';
      const isTopLevelHtmlNav = isHtmlDocTarget && fetchMode === 'navigate' && fetchDest === 'document';
      if (normalizedSite !== 'same-origin' && normalizedSite !== 'none' && !isTopLevelHtmlNav) {
        sendText(res, 403, 'Forbidden cross-site request');
        return;
      }
    }
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader.length > 0) {
      if (!isAllowedOriginHeader(originHeader, boundPort, normalizedAllowHost)) {
        sendText(res, 403, 'Forbidden cross-origin request');
        return;
      }
    }

    const candidate = resolve(resolvedRoot, `.${rel}`);
    if (candidate !== resolvedRoot && !candidate.startsWith(`${resolvedRoot}${sep}`)) {
      sendText(res, 403, 'Forbidden');
      return;
    }

    let realCandidate: string;
    let fileSize: number;
    try {
      if (!existsSync(candidate)) {
        sendText(res, 404, 'Not found');
        return;
      }
      realCandidate = realpathSync(candidate);
      if (!realCandidate.startsWith(`${resolvedRoot}${sep}`)) {
        sendText(res, 403, 'Forbidden');
        return;
      }
      const st = statSync(realCandidate);
      if (!st.isFile()) {
        sendText(res, 404, 'Not found');
        return;
      }
      fileSize = st.size;
    } catch {
      sendText(res, 404, 'Not found');
      return;
    }

    if (fileSize > MAX_SERVED_FILE_BYTES) {
      sendText(res, 413, 'Payload too large');
      return;
    }

    const contentType = MIME_BY_EXT[extname(realCandidate).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': fileSize,
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(realCandidate);
    stream.on('error', () => {
      if (!res.writableEnded) res.destroy();
    });
    res.on('close', () => {
      stream.destroy();
    });
    stream.pipe(res);
  });

  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.maxConnections = 64;

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(port, check.normalizedHost, () => {
      server.off('error', rejectListen);
      resolveListen();
    });
  });

  const addr = server.address() as AddressInfo;
  boundPort = addr.port;
  const hostForUrl = check.normalizedHost.includes(':') ? `[${check.normalizedHost}]` : check.normalizedHost;
  const url = `http://${hostForUrl}:${addr.port}/`;

  return {
    server,
    host: check.normalizedHost,
    port: addr.port,
    url,
    kind: check.kind,
    ...(normalizedAllowHost !== undefined ? { allowHost: normalizedAllowHost } : {}),
    close: () =>
      new Promise<void>((resolveClose, rejectClose) => {
        server.close((err) => (err ? rejectClose(err) : resolveClose()));
        server.closeIdleConnections();
        server.closeAllConnections();
      }),
  };
}
