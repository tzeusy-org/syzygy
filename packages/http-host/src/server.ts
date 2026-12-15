import * as http from 'node:http';

import type { AdmissionResult } from '@syzygy/cap1-core';

import {
  credentialFromAuthorizationHeader,
  ensureCredential,
  verifyCredential,
} from './credentials.js';

// The generic HTTP host both apps serve through (syzygy-bpyt.7.3): the
// Capability 1 daemon and the Three-Surface POC. Admission happens at
// the transport, under RFC5-3: by the credential presented, never by
// network location. The server binds 127.0.0.1 only, and the gate
// consults nothing but the Authorization header (CAP1-REQ-012).
//
// The server is a ROUTE REGISTRY that owns no route: each app passes
// its `Route` values to `createDaemon` (the Capability 1 root route
// lives in @syzygy/cap1-daemon). The load-bearing mount property:
// credential admission runs BEFORE any machine-credentialed handler. A
// missing or invalid credential gets core's named refusal and the
// handler is NEVER invoked — no partial answer can exist, because the
// handler that would compute one never ran. Refusal bodies are core's
// named vocabulary (`{ admitted: false, served: 'nothing' }`), never a
// bare 401 string.
//
// Startup writes: exactly the credential/state files inside the
// explicit state directory (via `ensureCredential`, whose writes are
// routed through the state-write boundary). Nothing else is written.

// Local-only binding, fixed. Not configurable: the daemon is a LOCAL
// daemon; exposure beyond loopback is out of Capability 1's scope.
export const DAEMON_HOST = '127.0.0.1' as const;

export type CredentialClass = 'human-open' | 'machine-credentialed' | 'browser-session';

export interface RouteRequest {
  readonly method: string;
  /** URL pathname only (no query string). */
  readonly path: string;
  readonly query: URLSearchParams;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  /** Bounded UTF-8 request body when the matched route sets `maxBodyBytes`. */
  readonly rawBody?: string | undefined;
  /** Peer IP address from the underlying socket (for trusted loopback proxy checks). */
  readonly remoteAddress?: string | undefined;
  /** Whether the underlying Node socket itself is TLS-encrypted. */
  readonly socketEncrypted?: boolean | undefined;
}

/** A complete response. Handlers return the WHOLE body — the mount
 * writes it in one step, so a throwing handler can never have sent a
 * partial answer. SSE routes may instead supply `stream` after transport
 * admission has already succeeded. */
export interface RouteResponse {
  readonly status: number;
  readonly contentType: string;
  readonly body: string;
  /** Optional custom transport headers (e.g. Set-Cookie, CSP, Cache-Control, Location). */
  readonly headers?: Readonly<Record<string, string | readonly string[]>> | undefined;
  /** Optional streaming handoff (e.g. Server-Sent Events) invoked only after admission passes. */
  readonly stream?: ((req: http.IncomingMessage, res: http.ServerResponse) => void) | undefined;
  /** Only the POC machine validator may populate these transport headers. */
  readonly revalidation?: { readonly etag: string; readonly cacheControl: 'private, no-cache' };
  /** Trusted transport metadata for a bounded final response. Never sourced
   * from request text or parsed out of a response body. */
  readonly diagnostic?: {
    readonly kind: 'response-limit-breached';
    readonly evaluation: { readonly inputsDigest: string; readonly asOf: string };
    readonly limit: 'maxHumanResponseBytes' | 'maxMachineResponseBytes' | 'maxBriefingResponseBytes';
    readonly declared: number;
    readonly observed: number;
    readonly population:
      | { readonly kind: 'counted'; readonly sources: number; readonly items: number; readonly facts: number; readonly exclusions: number }
      | { readonly kind: 'unknown'; readonly reason: string };
    readonly sequence: number;
  };
}

export interface RouteContext {
  readonly request: RouteRequest;
  /** Present when machine Bearer admission succeeded — a refused admission never reaches a handler. */
  readonly admission?: Extract<AdmissionResult, { admitted: true }> | undefined;
  /** Present for admitted `browser-session` routes when authenticated by browser session. */
  readonly browserSession?: unknown;
  /** Resolved caller class assigned by transport admission. */
  readonly callerClass?: 'human-open' | 'browser-session' | 'machine-authenticated' | undefined;
}

// The route-registry contract every app builds on: one value per
// (method, path), classed by credential requirement. Registration is
// data — pass the Route in `DaemonOptions.routes`; the mount applies
// admission for 'machine-credentialed' and 'browser-session' routes
// before reading any body or running `handle`. The default type parameter
// preserves `'human-open' | 'machine-credentialed'` for CAP1 and the
// untouched Three-Surface POC while `Route<CredentialClass>` opts into
// `'browser-session'`.
export interface Route<C extends CredentialClass = 'human-open' | 'machine-credentialed'> {
  readonly method: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE';
  readonly path: string;
  readonly credentialClass: C;
  /** Optional matcher for parameterized paths (registered under `path` template key). */
  readonly matchPath?: ((pathname: string) => boolean) | undefined;
  /** Optional bounded body limit in bytes; when set, the host reads the body before `handle`
   * (after admission succeeds) and rejects oversized payloads with HTTP 413. */
  readonly maxBodyBytes?: number | undefined;
  handle(ctx: RouteContext): RouteResponse | Promise<RouteResponse>;
}

// Named bodies — every non-handler response is a named value, never a
// bare status string.
//
// The refusal body is core's admission vocabulary VERBATIM: refused
// admission serves 'nothing' (CAP1-REQ-015 oracle limb (c)).
export const REFUSAL_BODY = { admitted: false, served: 'nothing' } as const;
export const REFUSAL_STATUS = 401;

// Unknown route: an explicit named 404 body, never silence.
export const UNKNOWN_ROUTE_REASON = 'unknown-route' as const;
export const UNKNOWN_ROUTE_STATUS = 404;

// A handler that threw: the named failure, never a partial answer (the
// handler's body never started writing — see RouteResponse).
export const HANDLER_FAILURE_REASON = 'handler-failure' as const;
export const HANDLER_FAILURE_STATUS = 500;

export interface DaemonOptions {
  /** The daemon state directory — the ONLY location startup may write. */
  readonly stateDir: string;
  readonly routes: readonly Route[];
  /** Additive `'browser-session'` routes admitted by `browserSessionGate` before body read or `handle`. */
  readonly browserSessionRoutes?: readonly Route<'browser-session'>[] | undefined;
  /** Optional bind host; defaults strictly to loopback (`127.0.0.1`). Only loopback (`127.0.0.1`) or an exact RFC6598 Tailscale CGNAT IPv4 (`100.64.0.0/10`) is accepted; all other hosts fail closed. */
  readonly host?: string | undefined;
  /** TCP port; 0 (the default) binds an ephemeral port for tests. */
  readonly port?: number | undefined;
  /** Optional Host-aware path normalizer applied before route lookup. */
  readonly normalizePath?:
    | ((pathname: string, headers: Readonly<Record<string, string | string[] | undefined>>) => string)
    | undefined;
  /** Optional transport pre-route gate (e.g. Host / tailnet TLS / cross-origin enforcement
   * before any route handler or unknown-route response runs). */
  readonly preRouteGate?:
    | ((input: { readonly request: RouteRequest }) => RouteResponse | undefined | Promise<RouteResponse | undefined>)
    | undefined;
  /** Required admission gate for `browser-session` routes. If omitted, `browser-session`
   * routes fail closed with 401 REFUSAL_BODY without reading any body or invoking `handle`. */
  readonly browserSessionGate?:
    | ((input: {
        readonly request: RouteRequest;
        readonly route: Route<CredentialClass>;
        readonly machineAdmission?: AdmissionResult | undefined;
      }) =>
        | { readonly admitted: true; readonly callerClass: 'browser-session' | 'machine-authenticated'; readonly session?: unknown }
        | { readonly admitted: false; readonly response?: RouteResponse | undefined }
        | Promise<
            | { readonly admitted: true; readonly callerClass: 'browser-session' | 'machine-authenticated'; readonly session?: unknown }
            | { readonly admitted: false; readonly response?: RouteResponse | undefined }
          >)
    | undefined;
  /** Optional teardown hook invoked when `daemon.close()` runs (e.g. closing SSE streams). */
  readonly onClose?: (() => void) | undefined;
}

export interface RunningDaemon {
  readonly host: string;
  readonly port: number;
  /** Where the machine credential lives — the PATH, never the value. */
  readonly credentialPath: string;
  readonly credentialProvision: 'minted' | 'reused';
  close(): Promise<void>;
}

export type DaemonStart =
  | { readonly started: true; readonly daemon: RunningDaemon }
  | {
      readonly started: false;
      readonly failure:
        | { readonly kind: 'credential-unprovisionable'; readonly detail: string }
        | { readonly kind: 'duplicate-route'; readonly detail: string }
        | { readonly kind: 'bind-failed'; readonly detail: string };
    };

function routeKey(method: string, path: string): string {
  return `${method} ${path}`;
}

function respond(res: http.ServerResponse, response: RouteResponse): void {
  if (response.headers === undefined) {
    res.writeHead(response.status, {
      'content-type': response.contentType,
      ...(response.revalidation === undefined ? {} : {
        etag: response.revalidation.etag,
        'cache-control': response.revalidation.cacheControl,
      }),
    });
    res.end(response.body);
    return;
  }
  const headers: http.OutgoingHttpHeaders = {};
  for (const [key, value] of Object.entries(response.headers)) {
    headers[key.toLowerCase()] = typeof value === 'string' ? value : [...value];
  }
  headers['content-type'] = response.contentType;
  if (response.revalidation !== undefined) {
    headers['etag'] = response.revalidation.etag;
    headers['cache-control'] = response.revalidation.cacheControl;
  }
  res.writeHead(response.status, headers);
  res.end(response.body);
}

async function readRequestBodyBounded(
  req: http.IncomingMessage,
  maxBytes: number,
): Promise<{ readonly ok: true; readonly body: string } | { readonly ok: false }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      total += buf.length;
      if (total > maxBytes) {
        settled = true;
        req.pause();
        resolvePromise({ ok: false });
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (!settled) {
        settled = true;
        resolvePromise({ ok: true, body: Buffer.concat(chunks).toString('utf8') });
      }
    });
    req.on('error', (cause) => {
      if (!settled) {
        settled = true;
        rejectPromise(cause);
      }
    });
    req.on('close', () => {
      if (!settled && !req.complete) {
        settled = true;
        rejectPromise(new Error('request aborted before body completed'));
      }
    });
  });
}

function safeResponseDiagnostic(response: RouteResponse): Record<string, unknown> | undefined {
  const diagnostic = response.diagnostic;
  if (diagnostic?.kind !== 'response-limit-breached'
    || !/^[0-9a-f]{64}$/.test(diagnostic.evaluation.inputsDigest)
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(diagnostic.evaluation.asOf)
    || !['maxHumanResponseBytes', 'maxMachineResponseBytes', 'maxBriefingResponseBytes'].includes(diagnostic.limit)
    || ![diagnostic.declared, diagnostic.observed, diagnostic.sequence].every(value => Number.isSafeInteger(value) && value >= 0)) return undefined;
  const population = diagnostic.population;
  const safePopulation = population.kind === 'counted'
    && [population.sources, population.items, population.facts, population.exclusions].every(value => Number.isSafeInteger(value) && value >= 0)
    ? { kind: 'counted', sources: population.sources, items: population.items, facts: population.facts, exclusions: population.exclusions }
    : population.kind === 'unknown' && ['project shape not-evaluated', 'project shape not-admitted', 'project shape observation-failed'].includes(population.reason)
      ? { kind: 'unknown', reason: population.reason }
      : undefined;
  if (safePopulation === undefined) return undefined;
  return {
    evaluation: { inputsDigest: diagnostic.evaluation.inputsDigest, asOf: diagnostic.evaluation.asOf },
    limit: diagnostic.limit,
    declared: diagnostic.declared,
    observed: diagnostic.observed,
    population: safePopulation,
    sequence: diagnostic.sequence,
  };
}

function emitNonSuccess(input: {
  readonly method: Route['method'] | 'UNKNOWN';
  readonly route: string | null;
  readonly pathLength?: number;
  readonly response: RouteResponse;
  readonly reason: 'unknown-route' | 'credential-refused' | 'handler-failure' | 'route-non-success' | 'response-limit-breached';
}): void {
  if (input.response.status < 300 || input.response.status === 304 || input.response.status > 599) return;
  const diagnostic = safeResponseDiagnostic(input.response);
  process.stderr.write(`${JSON.stringify({
    kind: 'daemon-http-outcome',
    at: new Date().toISOString(),
    method: input.method,
    ...(input.route === null ? { pathLength: input.pathLength } : { route: input.route }),
    status: input.response.status,
    reason: diagnostic === undefined ? input.reason : 'response-limit-breached',
    contentType: input.response.contentType === 'application/json' ? 'application/json' : 'other',
    ...(diagnostic === undefined ? {} : diagnostic),
  })}\n`);
}

function isAllowedDaemonBindHost(host: string): boolean {
  if (host === DAEMON_HOST || host === '::1') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u.exec(host);
  if (!m) return false;
  const parts = m.slice(1);
  if (parts.some((p) => p.length > 1 && p.startsWith('0'))) return false;
  const octets = parts.map(Number);
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  // Exact RFC6598 Tailscale CGNAT range 100.64.0.0/10 only — never 0.0.0.0 or public internet IPs.
  return octets[0] === 100 && octets[1]! >= 64 && octets[1]! <= 127;
}

/**
 * Create and start the daemon: validate bind host, provision the credential (the one
 * startup write, inside `stateDir`), mount the routes, bind loopback (or explicit
 * Tailscale CGNAT IPv4). Every failure is a named arm; a started daemon is closed via
 * `close()`.
 */
export async function createDaemon(options: DaemonOptions): Promise<DaemonStart> {
  const requestedHost = (options.host ?? DAEMON_HOST).trim().toLowerCase();
  const bindHost =
    requestedHost === 'localhost'
      ? DAEMON_HOST
      : requestedHost === '[::1]'
        ? '::1'
        : requestedHost;
  if (!isAllowedDaemonBindHost(bindHost)) {
    return {
      started: false,
      failure: {
        kind: 'bind-failed',
        detail: `refused non-loopback/non-tailnet bind host "${bindHost}" (only 127.0.0.1, ::1, or 100.64.0.0/10 permitted)`,
      },
    };
  }

  const provision = ensureCredential(options.stateDir);
  if (provision.kind === 'unprovisionable') {
    return {
      started: false,
      failure: { kind: 'credential-unprovisionable', detail: provision.detail },
    };
  }
  const expectedToken = provision.token;

  const registry = new Map<string, Route<CredentialClass>>();
  const patternRoutes: Route<CredentialClass>[] = [];
  const allRoutes: readonly Route<CredentialClass>[] = [
    ...options.routes,
    ...(options.browserSessionRoutes ?? []),
  ];
  for (const route of allRoutes) {
    const key = routeKey(route.method, route.path);
    if (registry.has(key)) {
      return {
        started: false,
        failure: {
          kind: 'duplicate-route',
          detail: `two routes registered for \`${key}\``,
        },
      };
    }
    registry.set(key, route);
    if (route.matchPath !== undefined) {
      patternRoutes.push(route);
    }
  }

  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  async function handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    let url: URL;
    let method: string;
    let pathname: string;
    try {
      url = new URL(req.url ?? '/', `http://${DAEMON_HOST}`);
      method = (req.method ?? 'GET').toUpperCase();
      pathname = options.normalizePath ? options.normalizePath(url.pathname, req.headers) : url.pathname;
    } catch (cause) {
      const response: RouteResponse = {
        status: HANDLER_FAILURE_STATUS,
        contentType: 'application/json',
        body: JSON.stringify({
          served: 'nothing',
          reason: HANDLER_FAILURE_REASON,
          detail: cause instanceof Error ? cause.message : String(cause),
        }),
      };
      emitNonSuccess({ method: 'UNKNOWN', route: null, pathLength: (req.url ?? '').length, response, reason: 'handler-failure' });
      if (!res.headersSent) respond(res, response);
      else res.end();
      return;
    }
    const baseRequest: RouteRequest = {
      method,
      path: pathname,
      query: url.searchParams,
      headers: req.headers,
      remoteAddress: req.socket?.remoteAddress,
      socketEncrypted: Boolean(
        req.socket && 'encrypted' in req.socket && (req.socket as { encrypted?: unknown }).encrypted === true,
      ),
    };

    if (options.preRouteGate !== undefined) {
      try {
        const blocked = await options.preRouteGate({ request: baseRequest });
        if (blocked !== undefined) {
          emitNonSuccess({
            method: 'UNKNOWN',
            route: null,
            pathLength: pathname.length,
            response: blocked,
            reason: 'credential-refused',
          });
          respond(res, blocked);
          return;
        }
      } catch (cause) {
        const response: RouteResponse = {
          status: HANDLER_FAILURE_STATUS,
          contentType: 'application/json',
          body: JSON.stringify({
            served: 'nothing',
            reason: HANDLER_FAILURE_REASON,
            detail: cause instanceof Error ? cause.message : String(cause),
          }),
        };
        emitNonSuccess({ method: 'UNKNOWN', route: null, pathLength: pathname.length, response, reason: 'handler-failure' });
        respond(res, response);
        return;
      }
    }

    const route =
      registry.get(routeKey(method, pathname)) ??
      patternRoutes.find((candidate) => candidate.method === method && candidate.matchPath!(pathname));

    if (route === undefined) {
      const response: RouteResponse = { status: UNKNOWN_ROUTE_STATUS, contentType: 'application/json', body: JSON.stringify({
        served: 'nothing',
        reason: UNKNOWN_ROUTE_REASON,
        method,
        path: pathname,
      }) };
      emitNonSuccess({ method: 'UNKNOWN', route: null, pathLength: pathname.length, response, reason: 'unknown-route' });
      respond(res, response);
      return;
    }

    let admission: Extract<AdmissionResult, { admitted: true }> | undefined;
    let browserSession: unknown;
    let callerClass: 'human-open' | 'browser-session' | 'machine-authenticated' = 'human-open';
    if (route.credentialClass === 'machine-credentialed') {
      // Admission BEFORE the handler: a refused credential means the
      // handler is never invoked and nothing but the named refusal is
      // served. The decision consults the presented credential alone —
      // no address, no route detail (RFC5-3).
      const credential = credentialFromAuthorizationHeader(req.headers.authorization);
      const result = verifyCredential(expectedToken, credential);
      if (!result.admitted) {
        const response: RouteResponse = { status: REFUSAL_STATUS, contentType: 'application/json', body: JSON.stringify(REFUSAL_BODY) };
        emitNonSuccess({ method: route.method, route: route.path, response, reason: 'credential-refused' });
        respond(res, response);
        return;
      }
      admission = result;
      callerClass = 'machine-authenticated';
    } else if (route.credentialClass === 'browser-session') {
      // Admission BEFORE any body read or handler invocation: missing gate fails closed
      // with core's named refusal; presented invalid Authorization never bypasses via cookies.
      if (options.browserSessionGate === undefined) {
        const response: RouteResponse = { status: REFUSAL_STATUS, contentType: 'application/json', body: JSON.stringify(REFUSAL_BODY) };
        emitNonSuccess({ method: route.method, route: route.path, response, reason: 'credential-refused' });
        respond(res, response);
        return;
      }
      const rawAuth = req.headers.authorization;
      const hasAuthHeader = typeof rawAuth === 'string' && rawAuth.trim().length > 0;
      const machineResult = hasAuthHeader
        ? verifyCredential(expectedToken, credentialFromAuthorizationHeader(rawAuth))
        : undefined;
      try {
        const gate = await options.browserSessionGate({
          request: baseRequest,
          route,
          machineAdmission: machineResult,
        });
        if (!gate.admitted || (machineResult !== undefined && !machineResult.admitted)) {
          const response: RouteResponse = gate.admitted
            ? { status: REFUSAL_STATUS, contentType: 'application/json', body: JSON.stringify(REFUSAL_BODY) }
            : (gate.response ?? { status: REFUSAL_STATUS, contentType: 'application/json', body: JSON.stringify(REFUSAL_BODY) });
          emitNonSuccess({ method: route.method, route: route.path, response, reason: 'credential-refused' });
          respond(res, response);
          return;
        }
        browserSession = gate.session;
        callerClass = gate.callerClass;
        if (machineResult !== undefined && machineResult.admitted) {
          admission = machineResult;
        }
      } catch (cause) {
        const response: RouteResponse = {
          status: HANDLER_FAILURE_STATUS,
          contentType: 'application/json',
          body: JSON.stringify({
            served: 'nothing',
            reason: HANDLER_FAILURE_REASON,
            detail: cause instanceof Error ? cause.message : String(cause),
          }),
        };
        emitNonSuccess({ method: route.method, route: route.path, response, reason: 'handler-failure' });
        respond(res, response);
        return;
      }
    }

    let rawBody: string | undefined;
    if (route.maxBodyBytes !== undefined) {
      try {
        const read = await readRequestBodyBounded(req, route.maxBodyBytes);
        if (!read.ok) {
          const response: RouteResponse = {
            status: 413,
            contentType: 'application/json',
            headers: { connection: 'close' },
            body: JSON.stringify({
              ok: false,
              served: 'nothing',
              reason: 'request-body-too-large',
              error: `Request body exceeds ${route.maxBodyBytes} bytes`,
            }),
          };
          emitNonSuccess({ method: route.method, route: route.path, response, reason: 'route-non-success' });
          res.once('finish', () => req.destroy());
          respond(res, response);
          return;
        }
        rawBody = read.body;
      } catch (cause) {
        const response: RouteResponse = {
          status: HANDLER_FAILURE_STATUS,
          contentType: 'application/json',
          body: JSON.stringify({
            served: 'nothing',
            reason: HANDLER_FAILURE_REASON,
            detail: cause instanceof Error ? cause.message : String(cause),
          }),
        };
        emitNonSuccess({ method: route.method, route: route.path, response, reason: 'handler-failure' });
        respond(res, response);
        return;
      }
    }

    const context: RouteContext = {
      request: {
        ...baseRequest,
        ...(rawBody === undefined ? {} : { rawBody }),
      },
      admission,
      ...(browserSession === undefined ? {} : { browserSession }),
      callerClass,
    };

    try {
      const response = await route.handle(context);
      if (response.stream !== undefined) {
        response.stream(req, res);
        return;
      }
      emitNonSuccess({ method: route.method, route: route.path, response, reason: 'route-non-success' });
      respond(res, response);
    } catch (cause) {
      if (res.headersSent) {
        res.end();
        return;
      }
      // The handler returns a complete body or nothing (RouteResponse),
      // so no partial answer preceded this named failure.
      const response: RouteResponse = { status: HANDLER_FAILURE_STATUS, contentType: 'application/json', body: JSON.stringify({
        served: 'nothing',
        reason: HANDLER_FAILURE_REASON,
        detail: cause instanceof Error ? cause.message : String(cause),
      }) };
      emitNonSuccess({ method: route.method, route: route.path, response, reason: 'handler-failure' });
      respond(res, response);
    }
  }

  const port = options.port ?? 0;
  const bound = await new Promise<
    { readonly ok: true; readonly port: number } | { readonly ok: false; readonly detail: string }
  >((resolve) => {
    server.once('error', (cause) => {
      resolve({ ok: false, detail: cause.message });
    });
    server.listen(port, bindHost, () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close();
        resolve({ ok: false, detail: 'server bound without a TCP address' });
        return;
      }
      resolve({ ok: true, port: address.port });
    });
  });

  if (!bound.ok) {
    return { started: false, failure: { kind: 'bind-failed', detail: bound.detail } };
  }

  return {
    started: true,
    daemon: {
      host: bindHost,
      port: bound.port,
      credentialPath: provision.path,
      credentialProvision: provision.kind,
      close: () =>
        new Promise<void>((resolve, reject) => {
          try {
            options.onClose?.();
          } catch {
            // Best-effort cleanup hook; still close the TCP listener.
          }
          server.close((cause) => (cause ? reject(cause) : resolve()));
          server.closeIdleConnections?.();
        }),
    },
  };
}
