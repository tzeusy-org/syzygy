import { normalizeRepoPath } from './resolver.js';
import { screenTextFailClosed } from './sec5-screen.js';
import type { UnknownReason } from './types.js';

/**
 * Browser-pure SEC-1, SEC-2, SEC-4, VIS-4, and VIS-6 boundary evaluators
 * (REQ-orrery-map-surface-010, 011, 012; RFC5-4..15, RFC5-25).
 *
 * Shared verbatim between `@syzygy/orrery-core` tests and `apps/orrery-study/`
 * HTTP/MCP endpoints so there is one fail-closed single source of truth.
 */

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function normalizeHostValue(raw: string): string {
  return raw.trim().toLowerCase();
}

function stripPort(host: string): string {
  const lower = normalizeHostValue(host);
  if (lower.startsWith('[')) {
    const close = lower.indexOf(']');
    return close > 0 ? lower.slice(0, close + 1) : lower;
  }
  return lower.replace(/:\d+$/u, '');
}

function isLoopbackBareHost(bareHost: string): boolean {
  return bareHost === '127.0.0.1' || bareHost === 'localhost' || bareHost === '[::1]';
}

function isAllowedHostHeader(
  hostHeader: string | undefined,
  tailnetHost?: string,
): { readonly ok: boolean; readonly isLoopback: boolean; readonly normalized: string } {
  if (!hostHeader || !hostHeader.trim()) {
    return { ok: false, isLoopback: false, normalized: '' };
  }
  const norm = normalizeHostValue(hostHeader);
  if (/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/u.test(norm)) {
    return { ok: true, isLoopback: true, normalized: norm };
  }
  const cleanTailnet = tailnetHost ? normalizeHostValue(tailnetHost) : '';
  if (cleanTailnet && /^[a-z0-9.-]+$/u.test(cleanTailnet)) {
    const bare = stripPort(norm);
    if (bare === cleanTailnet && /^[a-z0-9.-]+(?::\d{1,5})?$/u.test(norm)) {
      return { ok: true, isLoopback: false, normalized: norm };
    }
  }
  return { ok: false, isLoopback: false, normalized: norm };
}

function parseOriginMatchesHost(
  originHeader: string,
  expectedHostNormalized: string,
  isLoopbackHost: boolean,
  tailnetHost?: string,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(originHeader.trim());
  } catch {
    return false;
  }
  const originHost = normalizeHostValue(parsed.host);
  const originBare = stripPort(originHost);
  if (isLoopbackHost) {
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (!isLoopbackBareHost(originBare)) return false;
    // Require exact host:port match so another local port cannot CSRF this server.
    return originHost === expectedHostNormalized;
  }
  const cleanTailnet = tailnetHost ? normalizeHostValue(tailnetHost) : '';
  // RFC5-8..10: Tailnet access MUST use HTTPS TLS and exact configured tailnet host!
  if (parsed.protocol !== 'https:') return false;
  if (!cleanTailnet || originBare !== cleanTailnet) return false;
  return originHost === expectedHostNormalized || originBare === stripPort(expectedHostNormalized);
}

function parseRefererMatchesHost(
  refererHeader: string | undefined,
  expectedHostNormalized: string,
  isLoopbackHost: boolean,
  tailnetHost?: string,
): boolean {
  if (!refererHeader || !refererHeader.trim()) return false;
  let parsed: URL;
  try {
    parsed = new URL(refererHeader.trim());
  } catch {
    return false;
  }
  return parseOriginMatchesHost(parsed.origin, expectedHostNormalized, isLoopbackHost, tailnetHost);
}

export interface Sec1RequestBoundaryInput {
  readonly method: string;
  readonly pathname: string;
  readonly hostHeader?: string;
  readonly originHeader?: string;
  readonly refererHeader?: string;
  readonly secFetchSiteHeader?: string;
  readonly authorizationHeader?: string;
  readonly csrfTokenHeader?: string;
  readonly configuredMachineToken?: string;
  readonly configuredBrowserCsrfToken?: string;
  readonly tailnetHost?: string;
  /** True when arriving via verified TLS proxy or loopback. */
  readonly isTlsTerminated?: boolean;
}

export type Sec1RequestBoundaryDecision =
  | {
      readonly ok: true;
      readonly callerClass: 'public-shell' | 'browser-same-origin' | 'machine-authenticated';
    }
  | {
      readonly ok: false;
      readonly status: 401 | 403;
      readonly code:
        | 'sec1-forbidden-host'
        | 'sec1-tailnet-tls-required'
        | 'sec1-cross-origin-refused'
        | 'sec1-invalid-machine-credential'
        | 'sec1-auth-or-origin-required';
      readonly reason: string;
    };

const PUBLIC_SHELL_PATHS = new Set(['/', '/index.html', '/app.js', '/favicon.ico']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);

/**
 * SEC-1 single request admission gate (`RFC5-4`, `RFC5-5`, `RFC5-8..10`):
 * - Rejects DNS-rebinding / disallowed `Host` headers
 * - Requires TLS for any non-loopback tailnet host
 * - Rejects cross-origin `Origin` and `Sec-Fetch-Site: cross-site` requests
 * - NEVER treats a missing `Origin` header as trusted browser consent (`RFC5-4`)
 * - Authenticates machine/MCP callers via constant-time `Authorization: Bearer <token>` (`RFC5-5`)
 * - Authenticates browser `/api/*` requests via strict same-origin proof (`Origin` matching `Host` + session `X-Orrery-Csrf` or `Sec-Fetch-Site: same-origin`)
 */
export function evaluateSec1RequestBoundary(input: Sec1RequestBoundaryInput): Sec1RequestBoundaryDecision {
  const method = input.method.trim().toUpperCase();
  const hostCheck = isAllowedHostHeader(input.hostHeader, input.tailnetHost);
  if (!hostCheck.ok) {
    return {
      ok: false,
      status: 403,
      code: 'sec1-forbidden-host',
      reason: 'SEC-1 / RFC5-4 fail-closed: forbidden Host header (loopback or configured tailnet host only).',
    };
  }

  if (!hostCheck.isLoopback && input.isTlsTerminated === false) {
    return {
      ok: false,
      status: 403,
      code: 'sec1-tailnet-tls-required',
      reason: 'SEC-1 / RFC5-8..10 fail-closed: tailnet exposure requires authenticated TLS.',
    };
  }

  const secFetchSite = input.secFetchSiteHeader?.trim().toLowerCase() ?? '';
  if (secFetchSite === 'cross-site') {
    return {
      ok: false,
      status: 403,
      code: 'sec1-cross-origin-refused',
      reason: 'SEC-1 / RFC5-4 fail-closed: cross-site browser request refused.',
    };
  }

  if (input.originHeader !== undefined && input.originHeader.trim() !== '') {
    const originOk = parseOriginMatchesHost(
      input.originHeader,
      hostCheck.normalized,
      hostCheck.isLoopback,
      input.tailnetHost,
    );
    if (!originOk) {
      return {
        ok: false,
        status: 403,
        code: 'sec1-cross-origin-refused',
        reason: 'SEC-1 / RFC5-4 fail-closed: cross-origin or mismatched-port Origin refused.',
      };
    }
  }

  // Browser shell bootstrap GET routes (HTML/JS/favicon) on allowed Host.
  if (method === 'GET' && PUBLIC_SHELL_PATHS.has(input.pathname)) {
    return { ok: true, callerClass: 'public-shell' };
  }

  // Machine / MCP Bearer token authentication (RFC5-5).
  const authHeader = input.authorizationHeader?.trim() ?? '';
  if (authHeader.length > 0) {
    const bearerMatch = /^Bearer\s+(\S+)$/iu.exec(authHeader);
    const configured = input.configuredMachineToken?.trim() ?? '';
    if (!bearerMatch || configured.length === 0 || !constantTimeEquals(bearerMatch[1]!, configured)) {
      return {
        ok: false,
        status: 401,
        code: 'sec1-invalid-machine-credential',
        reason: 'SEC-1 / RFC5-5 fail-closed: invalid or unrecognized machine Bearer credential.',
      };
    }
    return { ok: true, callerClass: 'machine-authenticated' };
  }

  // Browser same-origin session admission (RFC5-4):
  // NEVER treat missing Origin as trusted browser consent!
  const csrfHeader = input.csrfTokenHeader?.trim() ?? '';
  const configuredCsrf = input.configuredBrowserCsrfToken?.trim() ?? '';
  const hasValidCsrf = configuredCsrf.length > 0 && csrfHeader.length > 0 && constantTimeEquals(csrfHeader, configuredCsrf);
  const hasValidOrigin =
    input.originHeader !== undefined &&
    input.originHeader.trim() !== '' &&
    parseOriginMatchesHost(input.originHeader, hostCheck.normalized, hostCheck.isLoopback, input.tailnetHost);
  const hasSameOriginReferer = parseRefererMatchesHost(
    input.refererHeader,
    hostCheck.normalized,
    hostCheck.isLoopback,
    input.tailnetHost,
  );
  const isSameOriginFetch = secFetchSite === 'same-origin';

  if (MUTATING_METHODS.has(method)) {
    // Mutating browser call MUST present a valid matching Origin (missing Origin is REFUSED per RFC5-4!)
    // AND either valid session CSRF token (when configured) or explicit same-origin fetch proof.
    if (!hasValidOrigin) {
      return {
        ok: false,
        status: 401,
        code: 'sec1-auth-or-origin-required',
        reason:
          'SEC-1 / RFC5-4/5 fail-closed: mutating endpoint refuses missing Origin as browser consent; supply same-origin Origin+CSRF or machine Bearer credential.',
      };
    }
    if (configuredCsrf.length > 0 && !hasValidCsrf) {
      return {
        ok: false,
        status: 403,
        code: 'sec1-cross-origin-refused',
        reason: 'SEC-1 / RFC5-4 fail-closed: missing or invalid browser CSRF token on mutating request.',
      };
    }
    return { ok: true, callerClass: 'browser-same-origin' };
  }

  // Read API / SSE call without machine Bearer credential: requires explicit same-origin browser proof.
  if (hasValidCsrf || hasValidOrigin || isSameOriginFetch || hasSameOriginReferer) {
    return { ok: true, callerClass: 'browser-same-origin' };
  }

  return {
    ok: false,
    status: 401,
    code: 'sec1-auth-or-origin-required',
    reason:
      'SEC-1 / RFC5-4/5 fail-closed: unauthenticated machine/MCP request refused; provide Authorization: Bearer token or same-origin browser session.',
  };
}

export interface NetworkExposureConfig {
  readonly bindHost: string;
  readonly tailnetHost?: string | null;
  readonly tailnetTlsVerified?: boolean;
  readonly authenticatedTailnet?: boolean;
  readonly machineAuthToken?: string | null;
}

export type NetworkExposureDecision =
  | { readonly ok: true; readonly mode: 'loopback-only' | 'authenticated-tailnet-tls'; readonly bindHost: string }
  | { readonly ok: false; readonly code: 'sec1-exposure-refused' | 'sec1-tailnet-auth-tls-required'; readonly reason: string };

/**
 * SEC-1 / RFC5-8..10 network exposure policy check:
 * - Defaults strictly to loopback-only (`127.0.0.1` / `localhost` / `::1`)
 * - Refuses wildcard (`0.0.0.0`, `::`) or unauthenticated LAN/public bindings
 * - Permits tailnet exposure ONLY over verified authenticated tailnet TLS with machine auth configured.
 */
export function validateNetworkExposurePolicy(config: NetworkExposureConfig): NetworkExposureDecision {
  const bind = config.bindHost.trim().toLowerCase();
  const isLoopbackBind = bind === '127.0.0.1' || bind === 'localhost' || bind === '::1' || bind === '[::1]';
  if (!isLoopbackBind) {
    return {
      ok: false,
      code: 'sec1-exposure-refused',
      reason: `SEC-1 / RFC5-8 fail-closed: bindHost "${config.bindHost}" is not loopback; daemon must bind loopback (127.0.0.1) only.`,
    };
  }
  const tailnet = config.tailnetHost?.trim().toLowerCase() ?? '';
  if (!tailnet) {
    return { ok: true, mode: 'loopback-only', bindHost: bind };
  }
  if (!tailnet.endsWith('.ts.net') && !tailnet.endsWith('.tailscale.net')) {
    return {
      ok: false,
      code: 'sec1-exposure-refused',
      reason: `SEC-1 / RFC5-9 fail-closed: host "${tailnet}" is outside the tailnet (.ts.net) and cannot be exposed without VIS-4 Owner-Class 4 authorization.`,
    };
  }
  if (
    config.tailnetTlsVerified !== true ||
    config.authenticatedTailnet !== true ||
    !config.machineAuthToken?.trim()
  ) {
    return {
      ok: false,
      code: 'sec1-tailnet-auth-tls-required',
      reason: 'SEC-1 / RFC5-8..10 fail-closed: tailnet exposure requires verified TLS, authenticated tailnet posture, and a configured machine auth token.',
    };
  }
  return { ok: true, mode: 'authenticated-tailnet-tls', bindHost: bind };
}

export interface DeclaredEgressProvider {
  readonly id: string;
  readonly label: string;
  readonly declaredBy: string;
  readonly allowedOrigin?: string;
}

export type Sec2EgressDecision =
  | {
      readonly ok: true;
      readonly provider: DeclaredEgressProvider;
      readonly onSurfaceDisclosure: string;
    }
  | {
      readonly ok: false;
      readonly status: 403;
      readonly code: 'sec2-undeclared-provider-refused' | 'unconsented-source-or-provider';
      readonly epistemicLabel: 'unknown';
      readonly unknownReason: UnknownReason;
      readonly reason: string;
    };

/**
 * SEC-2 single egress choke point (`RFC5-14`, `RFC5-15`):
 * - Refuses any egress targeting an undeclared provider or mismatched origin
 * - Degrades cleanly to Unknown (`unconsented-source-or-provider`) when no provider is declared.
 */
export function evaluateSec2EgressBoundary(
  request: {
    readonly providerId?: string | null;
    readonly endpointUrl?: string | null;
    readonly purpose: string;
  },
  declaredProviders: readonly DeclaredEgressProvider[],
): Sec2EgressDecision {
  const providerId = request.providerId?.trim() ?? '';
  if (declaredProviders.length === 0 || !providerId) {
    return {
      ok: false,
      status: 403,
      code: 'unconsented-source-or-provider',
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
      reason: `SEC-2 / RFC5-14 fail-closed: no declared provider authorized for "${request.purpose}"; degrading to Unknown (unconsented-source-or-provider).`,
    };
  }
  const match = declaredProviders.find((p) => p.id === providerId);
  if (!match) {
    const safeId = screenTextFailClosed(providerId).ok ? providerId : '[SEC-5 withheld]';
    return {
      ok: false,
      status: 403,
      code: 'sec2-undeclared-provider-refused',
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
      reason: `SEC-2 / RFC5-14/15 fail-closed: provider "${safeId}" is not in declared egress providers; egress refused at single choke point.`,
    };
  }
  if (request.endpointUrl && match.allowedOrigin) {
    try {
      const reqOrigin = new URL(request.endpointUrl).origin.toLowerCase();
      const allowed = new URL(match.allowedOrigin).origin.toLowerCase();
      if (reqOrigin !== allowed) {
        return {
          ok: false,
          status: 403,
          code: 'sec2-undeclared-provider-refused',
          epistemicLabel: 'unknown',
          unknownReason: 'unconsented-source-or-provider',
          reason: `SEC-2 / RFC5-15 fail-closed: egress URL origin for provider "${match.id}" does not match declared allowedOrigin.`,
        };
      }
    } catch {
      return {
        ok: false,
        status: 403,
        code: 'sec2-undeclared-provider-refused',
        epistemicLabel: 'unknown',
        unknownReason: 'unconsented-source-or-provider',
        reason: `SEC-2 / RFC5-15 fail-closed: malformed egress URL for provider "${match.id}".`,
      };
    }
  }
  return {
    ok: true,
    provider: match,
    onSurfaceDisclosure: `Declared egress provider: ${match.label} (${match.declaredBy})`,
  };
}

export interface Sec4WriteBoundaryInput {
  readonly targetRepoId: string;
  readonly targetPath: string;
  readonly ownedRepositories: readonly string[];
  readonly storageScope: 'session-local' | 'governed-map';
  readonly actor: string;
  readonly ownerConsentRef?: string | null;
  readonly adoptionRef?: string | null;
  /** Expected digest of existing target file (null if expecting a brand-new file). */
  readonly expectedExistingDigest?: string | null;
  /** Actual digest currently on disk (null if file does not yet exist). */
  readonly actualExistingDigest?: string | null;
}

export type Sec4WriteBoundaryDecision =
  | {
      readonly ok: true;
      readonly status: 200;
      readonly normalizedPath: string;
      readonly storageNamespace: '.syzygy/local/' | '.syzygy/map/';
      readonly attribution: string;
    }
  | {
      readonly ok: false;
      readonly status: 400 | 403 | 409;
      readonly code:
        | 'sec4-invalid-path'
        | 'vis6-storage-boundary-violation'
        | 'vis4-adoption-required'
        | 'sec4-unowned-repo-refused'
        | 'sec4-conflict-no-silent-overwrite';
      readonly targetUnchanged: true;
      readonly attribution: string;
      readonly reason: string;
    };

/**
 * SEC-4 / VIS-5 / VIS-6 write & persistence boundary evaluator (`RFC5-12`, `RFC5-25`):
 * - Enforces `.syzygy/local/` (`VIS-6(a)`) vs `.syzygy/map/**` (`VIS-5`, requiring `VIS-4` adoptionRef)
 * - Refuses writes outside Syzygy namespaces (never mutates observed source trees)
 * - Refuses writes to unowned repositories absent explicit recorded owner consent (`SEC-4`)
 * - Refuses silent overwrites when target digest disagrees with expected digest (`RFC5-25`).
 */
export function evaluateSec4WriteBoundary(input: Sec4WriteBoundaryInput): Sec4WriteBoundaryDecision {
  const actor = input.actor.trim() || 'unknown-actor';
  const rawPath = input.targetPath.trim();
  if (!rawPath || rawPath.includes('\\') || rawPath.includes('..') || rawPath.startsWith('/')) {
    return {
      ok: false,
      status: 400,
      code: 'sec4-invalid-path',
      targetUnchanged: true,
      attribution: actor,
      reason: 'SEC-4 fail-closed: invalid or traversing target path.',
    };
  }
  const normalizedPath = normalizeRepoPath(rawPath);
  if (!normalizedPath) {
    return {
      ok: false,
      status: 400,
      code: 'sec4-invalid-path',
      targetUnchanged: true,
      attribution: actor,
      reason: 'SEC-4 fail-closed: target path could not be normalized.',
    };
  }

  const requiredPrefix: '.syzygy/local/' | '.syzygy/map/' =
    input.storageScope === 'session-local' ? '.syzygy/local/' : '.syzygy/map/';
  if (!normalizedPath.startsWith(requiredPrefix) || normalizedPath.length <= requiredPrefix.length) {
    return {
      ok: false,
      status: 403,
      code: 'vis6-storage-boundary-violation',
      targetUnchanged: true,
      attribution: actor,
      reason: `VIS-5/VIS-6 fail-closed: ${input.storageScope} writes must reside strictly under ${requiredPrefix} (never mutating observed source trees).`,
    };
  }

  const isOwned = input.ownedRepositories.includes(input.targetRepoId);
  if (!isOwned && (!input.ownerConsentRef || !input.ownerConsentRef.trim())) {
    return {
      ok: false,
      status: 403,
      code: 'sec4-unowned-repo-refused',
      targetUnchanged: true,
      attribution: actor,
      reason: `SEC-4 / RFC5-12 fail-closed: repository "${input.targetRepoId}" is unowned; write refused without recorded owner consent.`,
    };
  }

  if (input.storageScope === 'governed-map' && (!input.adoptionRef || !input.adoptionRef.trim())) {
    return {
      ok: false,
      status: 403,
      code: 'vis4-adoption-required',
      targetUnchanged: true,
      attribution: actor,
      reason: 'VIS-4 / VIS-5 fail-closed: governed .syzygy/map/** persistence requires a recorded adoptionRef.',
    };
  }

  // Atomic conflict / no-silent-overwrite check (RFC5-25):
  // If file already exists on disk and caller did not supply matching expectedExistingDigest -> REFUSE!
  if (
    input.actualExistingDigest !== undefined &&
    input.actualExistingDigest !== null &&
    input.expectedExistingDigest !== input.actualExistingDigest
  ) {
    return {
      ok: false,
      status: 409,
      code: 'sec4-conflict-no-silent-overwrite',
      targetUnchanged: true,
      attribution: actor,
      reason: `SEC-4 / RFC5-25 fail-closed: conflicting target file "${normalizedPath}" already exists (expected digest ${input.expectedExistingDigest ?? 'none'}, actual ${input.actualExistingDigest}); refusing silent overwrite.`,
    };
  }

  return {
    ok: true,
    status: 200,
    normalizedPath,
    storageNamespace: requiredPrefix,
    attribution: actor,
  };
}

export type Vis4CoverageBarUpdateDecision =
  | { readonly ok: true; readonly status: 200; readonly nextMinBar: number; readonly adoptionRef: string }
  | {
      readonly ok: false;
      readonly status: 400 | 403;
      readonly code: 'invalid-bar' | 'vis4-adoption-required';
      readonly retainedMinBar: number;
      readonly reason: string;
    };

/**
 * REQ-orrery-map-surface-011 S3: Changing the configured classifier coverage bar
 * requires a recorded VIS-4 adoption; unadopted changes fail closed retaining the last adopted bar.
 */
export function evaluateVis4CoverageBarUpdate(input: {
  readonly currentMinBar: number;
  readonly requestedMinBar: unknown;
  readonly adoptionRef?: string | null;
}): Vis4CoverageBarUpdateDecision {
  if (
    typeof input.requestedMinBar !== 'number' ||
    !Number.isFinite(input.requestedMinBar) ||
    input.requestedMinBar < 0 ||
    input.requestedMinBar > 100
  ) {
    return {
      ok: false,
      status: 400,
      code: 'invalid-bar',
      retainedMinBar: input.currentMinBar,
      reason: 'minBar must be a finite number in [0, 1] (ratio) or [0, 100] (percentage).',
    };
  }
  const adoptionRef = input.adoptionRef?.trim() ?? '';
  if (!adoptionRef) {
    return {
      ok: false,
      status: 403,
      code: 'vis4-adoption-required',
      retainedMinBar: input.currentMinBar,
      reason: `VIS-4 fail-closed: updating the classifier coverage bar requires a recorded adoptionRef; retaining adopted bar ${Math.round(input.currentMinBar * 100)}%.`,
    };
  }
  const ratio = input.requestedMinBar > 1 && input.requestedMinBar <= 100
    ? input.requestedMinBar / 100
    : input.requestedMinBar;
  const nextMinBar = Math.max(0, Math.min(1, Math.round(ratio * 10000) / 10000));
  return { ok: true, status: 200, nextMinBar, adoptionRef };
}
