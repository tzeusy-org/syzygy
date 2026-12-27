import { sha256Hex } from './hash.js';
import { normalizeRepoPath } from './resolver.js';
import { SEC5_WITHHELD_PLACEHOLDER, screenTextFailClosed } from './sec5-screen.js';
import type { UnknownReason } from './types.js';

/**
 * Browser-pure SEC-1, SEC-2, SEC-4, SEC-5, VIS-4, and VIS-6 boundary evaluators
 * (REQ-orrery-map-surface-010, 011, 012; RFC5-3..5, RFC5-8..17, RFC5-25).
 *
 * Shared verbatim between `@syzygy/orrery-core` tests and `apps/orrery-study/`
 * HTTP/MCP endpoints so there is one fail-closed single source of truth.
 */

export function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function safeBoundaryEcho(value: string): string {
  const s = screenTextFailClosed(value);
  return s.ok ? s.text : SEC5_WITHHELD_PLACEHOLDER;
}

export interface SecAuditRecord {
  readonly eventClass:
    | 'auth-admission'
    | 'auth-denial'
    | 'session-mint'
    | 'session-revoke'
    | 'egress-allow'
    | 'egress-denial'
    | 'write-allow'
    | 'write-denial';
  readonly outcome: 'allowed' | 'denied';
  readonly code: string;
  readonly actor: string;
  readonly projectId?: string | null;
  readonly providerId?: string | null;
  readonly contentClass?: string | null;
  readonly targetPathDigest?: string | null;
  readonly payloadDigest?: string | null;
  readonly recordedAt: string;
}

export function buildSecAuditRecord(input: Omit<SecAuditRecord, 'recordedAt'> & { readonly recordedAt?: string }): SecAuditRecord {
  return {
    ...input,
    actor: safeBoundaryEcho(input.actor),
    recordedAt: input.recordedAt ?? new Date().toISOString(),
  };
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

function canonicalHostWithImplicitPort(host: string, protocol: 'http:' | 'https:'): string {
  const norm = normalizeHostValue(host);
  if (protocol === 'https:' && norm.endsWith(':443')) return norm.slice(0, -4);
  if (protocol === 'http:' && norm.endsWith(':80')) return norm.slice(0, -3);
  return norm;
}

function isLoopbackBareHost(bareHost: string): boolean {
  return bareHost === '127.0.0.1' || bareHost === 'localhost' || bareHost === '[::1]';
}

export function isTailnetHostname(hostname: string): boolean {
  const clean = normalizeHostValue(hostname);
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:ts\.net|tailscale\.net)$/u.test(clean);
}

/**
 * Exact RFC6598 Tailscale CGNAT IPv4 predicate (`100.64.0.0/10`, i.e. `100.64.0.0`..`100.127.255.255`).
 * Rejects wildcard (`0.0.0.0`), leading zeros, LAN RFC1918, and public internet IPs.
 */
export function isTailnetCgnatIpv4(hostname: string): boolean {
  const clean = normalizeHostValue(hostname);
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u.exec(clean);
  if (!m) return false;
  const parts = m.slice(1);
  if (parts.some((p) => p.length > 1 && p.startsWith('0'))) return false;
  const octets = parts.map(Number);
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return octets[0] === 100 && octets[1]! >= 64 && octets[1]! <= 127;
}

function isAllowedHostHeader(
  hostHeader: string | undefined,
  tailnetHost?: string,
  devTailnetBindIp?: string,
): { readonly ok: boolean; readonly isLoopback: boolean; readonly isDevTailnetIp: boolean; readonly normalized: string } {
  if (!hostHeader || !hostHeader.trim()) {
    return { ok: false, isLoopback: false, isDevTailnetIp: false, normalized: '' };
  }
  const norm = normalizeHostValue(hostHeader);
  if (/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/u.test(norm)) {
    return { ok: true, isLoopback: true, isDevTailnetIp: false, normalized: norm };
  }
  const cleanDevIp = devTailnetBindIp ? normalizeHostValue(devTailnetBindIp) : '';
  if (cleanDevIp && isTailnetCgnatIpv4(cleanDevIp)) {
    const bare = stripPort(norm);
    if (bare === cleanDevIp && /^\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?$/u.test(norm)) {
      return { ok: true, isLoopback: false, isDevTailnetIp: true, normalized: norm };
    }
  }
  const cleanTailnet = tailnetHost ? normalizeHostValue(tailnetHost) : '';
  if (cleanTailnet && isTailnetHostname(cleanTailnet)) {
    const bare = stripPort(norm);
    if (bare === cleanTailnet && /^[a-z0-9.-]+(?::\d{1,5})?$/u.test(norm)) {
      return { ok: true, isLoopback: false, isDevTailnetIp: false, normalized: norm };
    }
  }
  return { ok: false, isLoopback: false, isDevTailnetIp: false, normalized: norm };
}

function parseOriginMatchesHost(
  originHeader: string,
  expectedHostNormalized: string,
  isLoopbackHost: boolean,
  tailnetHost?: string,
  devTailnetBindIp?: string,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(originHeader.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const originHost = canonicalHostWithImplicitPort(parsed.host, parsed.protocol);
  const expectedCanonical = canonicalHostWithImplicitPort(expectedHostNormalized, parsed.protocol);
  const originBare = stripPort(originHost);
  if (isLoopbackHost) {
    if (!isLoopbackBareHost(originBare)) return false;
    return originHost === expectedCanonical;
  }
  const cleanDevIp = devTailnetBindIp ? normalizeHostValue(devTailnetBindIp) : '';
  if (cleanDevIp && isTailnetCgnatIpv4(cleanDevIp) && originBare === cleanDevIp) {
    return originHost === expectedCanonical;
  }
  const cleanTailnet = tailnetHost ? normalizeHostValue(tailnetHost) : '';
  // RFC5-8..10: Tailnet access MUST use HTTPS TLS and exact configured tailnet host+port!
  if (parsed.protocol !== 'https:') return false;
  if (!cleanTailnet || !isTailnetHostname(cleanTailnet) || originBare !== cleanTailnet) return false;
  return originHost === expectedCanonical;
}

export interface BrowserSessionRecord {
  readonly sessionId: string;
  readonly csrfToken: string;
  readonly issuedAtMs: number;
  readonly expiresAtMs: number;
  readonly revoked: boolean;
  readonly ownerAttendedRef: string;
}

export function extractSessionIdFromCookie(cookieHeader: string | undefined, cookieName = 'orrery_session'): string | null {
  if (!cookieHeader || !cookieHeader.trim()) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === cookieName) {
      const val = part.slice(idx + 1).trim();
      return val.length > 0 ? val : null;
    }
  }
  return null;
}

export function validateBrowserSession(
  cookieHeader: string | undefined,
  sessions: ReadonlyMap<string, BrowserSessionRecord>,
  nowMs = Date.now(),
): BrowserSessionRecord | null {
  const sid = extractSessionIdFromCookie(cookieHeader);
  if (!sid) return null;
  // Constant-time scan over active session IDs avoids timing oracle.
  let matched: BrowserSessionRecord | null = null;
  for (const [key, rec] of sessions.entries()) {
    if (constantTimeEquals(key, sid)) {
      matched = rec;
    }
  }
  if (!matched) return null;
  if (matched.revoked || nowMs >= matched.expiresAtMs || nowMs < matched.issuedAtMs) {
    return null;
  }
  return matched;
}

export interface Sec1RequestBoundaryInput {
  readonly method: string;
  readonly pathname: string;
  readonly hostHeader?: string;
  readonly originHeader?: string;
  readonly secFetchSiteHeader?: string;
  readonly secFetchModeHeader?: string;
  readonly authorizationHeader?: string;
  readonly csrfTokenHeader?: string;
  readonly configuredMachineToken?: string;
  /** Validated non-expired, non-revoked browser session from HttpOnly SameSite=Strict cookie (RFC5-4). */
  readonly authenticatedSession?: BrowserSessionRecord | null;
  readonly tailnetHost?: string;
  /** MUST be explicitly true on non-loopback tailnet requests (fail-closed on undefined/false). */
  readonly isTlsTerminated?: boolean;
  /** Explicit local development mode (syzygy-ebpy.9): skips app-level authn ceremony on loopback or 100.64.0.0/10 Tailscale IP while retaining Host/Origin checks. Defaults strictly false. */
  readonly devNoAuth?: boolean;
  /** Bound local/Tailscale IP (`100.64.0.0/10`) permitted as Host/Origin strictly when `devNoAuth === true`. */
  readonly devBindHost?: string | null;
}

export type Sec1RequestBoundaryDecision =
  | {
      readonly ok: true;
      readonly callerClass: 'unauthenticated-closed-surface' | 'browser-session' | 'machine-authenticated';
    }
  | {
      readonly ok: false;
      readonly status: 401 | 403;
      readonly code:
        | 'sec1-forbidden-host'
        | 'sec1-tailnet-tls-required'
        | 'sec1-cross-origin-refused'
        | 'sec1-invalid-machine-credential'
        | 'sec1-auth-or-session-required';
      readonly reason: string;
    };

/** RFC5-5 closed unauthenticated surface: static bootstrap shell (zero tokens/data), liveness, and auth bootstrap only. */
const UNAUTH_SHELL_GET_PATHS = new Set(['/', '/index.html', '/app.js', '/favicon.ico', '/api/liveness']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);

/**
 * SEC-1 single request admission gate (`RFC5-3`, `RFC5-4`, `RFC5-5`, `RFC5-8..10`):
 * - Classifies every caller strictly by presented credential, NEVER by network location or spoofable headers (`RFC5-3`)
 * - Rejects DNS-rebinding / disallowed `Host` headers
 * - Fails closed when non-loopback tailnet request does not prove `isTlsTerminated === true`
 * - Rejects cross-origin `Origin` and cross-site API requests (while allowing top-level navigate to `/`)
 * - NEVER treats missing `Origin` or spoofed `Sec-Fetch-Site`/`Referer` as browser consent (`RFC5-4`)
 * - Requires valid machine Bearer credential (`RFC5-5`) OR established non-expired/non-revoked browser session cookie (`RFC5-4`, + matching Origin + per-session CSRF token on every mutation).
 */
export function evaluateSec1RequestBoundary(input: Sec1RequestBoundaryInput): Sec1RequestBoundaryDecision {
  const method = input.method.trim().toUpperCase();
  const isDevNoAuth = input.devNoAuth === true;
  const devTailnetIp =
    isDevNoAuth && input.devBindHost && isTailnetCgnatIpv4(input.devBindHost) ? input.devBindHost : undefined;
  const hostCheck = isAllowedHostHeader(input.hostHeader, input.tailnetHost, devTailnetIp);
  if (!hostCheck.ok) {
    return {
      ok: false,
      status: 403,
      code: 'sec1-forbidden-host',
      reason: 'SEC-1 / RFC5-4 fail-closed: forbidden Host header (loopback or configured .ts.net tailnet host only).',
    };
  }

  // RFC5-8..10: Fail closed when tailnet request lacks explicit verified TLS (`!== true`!), except explicit dev-mode WireGuard Tailscale IP bind.
  if (!hostCheck.isLoopback && !hostCheck.isDevTailnetIp && input.isTlsTerminated !== true) {
    return {
      ok: false,
      status: 403,
      code: 'sec1-tailnet-tls-required',
      reason: 'SEC-1 / RFC5-8..10 fail-closed: tailnet exposure requires verified TLS termination.',
    };
  }

  const secFetchSite = input.secFetchSiteHeader?.trim().toLowerCase() ?? '';
  const secFetchMode = input.secFetchModeHeader?.trim().toLowerCase() ?? '';
  const isClosedShellGet = method === 'GET' && UNAUTH_SHELL_GET_PATHS.has(input.pathname);
  const isAuthBootstrapPost = method === 'POST' && input.pathname === '/api/auth/session';

  // Reject cross-site fetches everywhere except top-level browser document navigation to the unauthenticated shell.
  if (secFetchSite === 'cross-site' && !(isClosedShellGet && secFetchMode === 'navigate')) {
    return {
      ok: false,
      status: 403,
      code: 'sec1-cross-origin-refused',
      reason: 'SEC-1 / RFC5-4 fail-closed: cross-site browser request refused.',
    };
  }
  if (secFetchSite === 'same-site' && !isClosedShellGet) {
    return {
      ok: false,
      status: 403,
      code: 'sec1-cross-origin-refused',
      reason: 'SEC-1 / RFC5-4 fail-closed: sibling-host/cross-port same-site API request refused.',
    };
  }

  // Whenever Origin is present, it MUST strictly match Host (and HTTPS on non-dev tailnet).
  const hasOrigin = input.originHeader !== undefined && input.originHeader.trim() !== '';
  if (hasOrigin) {
    const originOk = parseOriginMatchesHost(
      input.originHeader!,
      hostCheck.normalized,
      hostCheck.isLoopback,
      input.tailnetHost,
      hostCheck.isDevTailnetIp ? devTailnetIp : undefined,
    );
    if (!originOk) {
      return {
        ok: false,
        status: 403,
        code: 'sec1-cross-origin-refused',
        reason: 'SEC-1 / RFC5-4 fail-closed: cross-origin or cross-port Origin refused.',
      };
    }
  }

  // RFC5-5 closed unauthenticated endpoints (zero portfolio data, zero embedded CSRF tokens).
  if (isClosedShellGet || isAuthBootstrapPost) {
    return { ok: true, callerClass: 'unauthenticated-closed-surface' };
  }

  // Client class 1: Machine / MCP Bearer token authentication (RFC5-3, RFC5-5).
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

  // Explicit local dev mode (syzygy-ebpy.9): Host and Origin/Sec-Fetch-Site checks above STILL ran;
  // bypass app-level browser-session cookie / CSRF ceremony on loopback or 100.64.0.0/10 Tailscale IP.
  if (isDevNoAuth) {
    return { ok: true, callerClass: 'browser-session' };
  }

  // Client class 2: Established authenticated browser session (RFC5-3, RFC5-4).
  // Spoofable headers (`Sec-Fetch-Site`, `Origin`, `Referer`) NEVER admit without a valid session!
  const session = input.authenticatedSession ?? null;
  if (!session || session.revoked) {
    return {
      ok: false,
      status: 401,
      code: 'sec1-auth-or-session-required',
      reason:
        'SEC-1 / RFC5-3..5 fail-closed: authenticated browser session or machine Bearer credential required (header heuristics never admit).',
    };
  }

  if (MUTATING_METHODS.has(method)) {
    // RFC5-4 Violation case 1 & SEC-1 (security.md:28-29):
    // - Present mismatched Origin was already refused fail-closed above (lines 272-287).
    // - Absent Origin is NEITHER trusted automatically NOR treated as a cross-origin violation:
    //   a mutating authenticated browser-session request MUST present the session's bound
    //   per-session anti-forgery CSRF proof (fails closed 403 if missing or wrong).
    const csrfHeader = input.csrfTokenHeader?.trim() ?? '';
    if (!session.csrfToken || !csrfHeader || !constantTimeEquals(csrfHeader, session.csrfToken)) {
      return {
        ok: false,
        status: 403,
        code: 'sec1-cross-origin-refused',
        reason: 'SEC-1 / RFC5-4 fail-closed: missing or invalid per-session anti-forgery CSRF proof.',
      };
    }
  }

  return { ok: true, callerClass: 'browser-session' };
}

export interface NetworkExposureConfig {
  readonly bindHost: string;
  readonly tailnetHost?: string | null;
  readonly tailnetTlsVerified?: boolean;
  readonly authenticatedTailnet?: boolean;
  readonly tailnetOwnerActRef?: string | null;
  /** Server-verified list of committed owner decision refs from `.syzygy/governance/decisions/`. */
  readonly verifiedTailnetOwnerActRefs?: readonly string[];
  readonly machineAuthToken?: string | null;
  /** Explicit local development mode (syzygy-ebpy.9): permits binding loopback or verified WireGuard Tailscale IP (`100.64.0.0/10`) without app-level authn ceremony; still refuses `0.0.0.0`, unverified CGNAT IPs, and public IPs. */
  readonly devNoAuth?: boolean;
  /** Host-enumerated WireGuard Tailscale IPv4 addresses (`tailscale*`/`utun*` in `100.64.0.0/10`) verified by the caller (D19). */
  readonly verifiedTailscaleIpv4s?: readonly string[];
}

export type NetworkExposureDecision =
  | {
      readonly ok: true;
      readonly mode: 'loopback-only' | 'authenticated-tailnet-tls' | 'dev-local-no-auth';
      readonly bindHost: string;
    }
  | { readonly ok: false; readonly code: 'sec1-exposure-refused' | 'sec1-tailnet-auth-tls-required'; readonly reason: string };

/**
 * SEC-1 / RFC5-8..10 network exposure policy check:
 * - Defaults strictly to loopback-only (`127.0.0.1` / `localhost` / `::1`)
 * - Refuses wildcard (`0.0.0.0`, `::`) or non-tailnet hosts fail-closed
 * - Permits tailnet exposure ONLY with verified TLS, authenticated tailnet posture,
 *   a recorded RFC5-8 owner act ref verified against committed decision records,
 *   and a configured machine auth token.
 * - When `devNoAuth === true` (explicit local dev mode, syzygy-ebpy.9), permits loopback or
 *   exact RFC6598 Tailscale CGNAT IPv4 (`100.64.0.0/10`) binding only — still refusing
 *   `0.0.0.0`, `::`, LAN IPs, and public internet exposure fail-closed.
 */
export function validateNetworkExposurePolicy(config: NetworkExposureConfig): NetworkExposureDecision {
  const bind = config.bindHost.trim().toLowerCase();
  const isLoopbackBind = bind === '127.0.0.1' || bind === 'localhost' || bind === '::1' || bind === '[::1]';
  if (config.devNoAuth === true) {
    if (!isLoopbackBind && !isTailnetCgnatIpv4(bind)) {
      return {
        ok: false,
        code: 'sec1-exposure-refused',
        reason: `SEC-1 fail-closed: devNoAuth bindHost "${safeBoundaryEcho(config.bindHost)}" is neither loopback nor a Tailscale CGNAT IP (100.64.0.0/10); refusing wildcard/public bind.`,
      };
    }
    if (!isLoopbackBind && isTailnetCgnatIpv4(bind)) {
      const verifiedSet = Array.isArray(config.verifiedTailscaleIpv4s)
        ? config.verifiedTailscaleIpv4s.map((ip) => ip.trim().toLowerCase())
        : [];
      if (!verifiedSet.includes(bind)) {
        return {
          ok: false,
          code: 'sec1-exposure-refused',
          reason: `SEC-1 / D19 fail-closed: numeric CGNAT bindHost "${safeBoundaryEcho(config.bindHost)}" is not assigned to a verified local WireGuard Tailscale interface (tailscale*/utun*); refusing unverified CGNAT bind.`,
        };
      }
    }
    const tailnet = config.tailnetHost?.trim().toLowerCase() ?? '';
    if (tailnet && !isTailnetHostname(tailnet)) {
      return {
        ok: false,
        code: 'sec1-exposure-refused',
        reason: `SEC-1 / RFC5-9 fail-closed: host "${safeBoundaryEcho(tailnet)}" is outside the tailnet (.ts.net) and cannot be exposed without VIS-4 Owner-Class 4 authorization.`,
      };
    }
    return { ok: true, mode: 'dev-local-no-auth', bindHost: bind };
  }
  if (!isLoopbackBind) {
    const tailnetHint =
      bind === 'tailnet' ? ' Pass --dev-no-auth --bind tailnet for explicit local development on a verified Tailscale interface.' : '';
    return {
      ok: false,
      code: 'sec1-exposure-refused',
      reason: `SEC-1 / RFC5-8 fail-closed: bindHost "${safeBoundaryEcho(config.bindHost)}" is not loopback; daemon must bind loopback (127.0.0.1) only.${tailnetHint}`,
    };
  }
  const tailnet = config.tailnetHost?.trim().toLowerCase() ?? '';
  if (!tailnet) {
    return { ok: true, mode: 'loopback-only', bindHost: bind };
  }
  if (!isTailnetHostname(tailnet)) {
    return {
      ok: false,
      code: 'sec1-exposure-refused',
      reason: `SEC-1 / RFC5-9 fail-closed: host "${safeBoundaryEcho(tailnet)}" is outside the tailnet (.ts.net) and cannot be exposed without VIS-4 Owner-Class 4 authorization.`,
    };
  }
  const actRef = config.tailnetOwnerActRef?.trim() ?? '';
  const actRefVerified =
    actRef.length > 0 &&
    Array.isArray(config.verifiedTailnetOwnerActRefs) &&
    config.verifiedTailnetOwnerActRefs.includes(actRef);
  if (
    config.tailnetTlsVerified !== true ||
    config.authenticatedTailnet !== true ||
    !actRefVerified ||
    !config.machineAuthToken?.trim()
  ) {
    return {
      ok: false,
      code: 'sec1-tailnet-auth-tls-required',
      reason:
        'SEC-1 / RFC5-8..10 fail-closed: tailnet exposure requires verified TLS, authenticated tailnet posture, a recorded RFC5-8 owner act reference verified against committed decision records, and a configured machine auth token.',
    };
  }
  return { ok: true, mode: 'authenticated-tailnet-tls', bindHost: bind };
}

const NON_DECISION_FILENAMES = new Set([
  'README.md',
  'AGENT-ADOPTIONS.md',
  'OWNED-REPOSITORIES.md',
  'PENDING-OWNER-DECISIONS.md',
  'PROCESS-LESSONS.md',
  'DECISION-HISTORY.md',
  'DOCTRINE-AMENDMENT-LOG.md',
]);

/**
 * Pure check for committed owner decision / act / direction / signoff / ruling
 * records under `.syzygy/governance/decisions/`. Excludes index, ledger, queue,
 * and unratified packet files so arbitrary governance docs never satisfy RFC5-8
 * or RFC9-45 owner-act verification.
 */
export function isCommittedOwnerDecisionFilename(filename: string): boolean {
  const name = filename.trim();
  if (!name.endsWith('.md') || NON_DECISION_FILENAMES.has(name)) return false;
  if (/(?:^|-)PACKET(?:-|\.md$)/iu.test(name)) return false;
  return /^(?:OWNER-[0-9A-Za-z.-]+|.*-(?:ACT|DECISION|DIRECTION|RECORD|RULING|CONSENT)(?:-[0-9A-Za-z.-]+)?|.*-SIGNOFF-v[0-9.]+)\.md$/u.test(
    name,
  );
}

/**
 * Pure fail-closed parser for `.syzygy/governance/decisions/OWNED-REPOSITORIES.md`.
 * Extracts exact repo URLs, `owner/repo` pairs, and repo slugs from the owner's
 * Markdown table only. Returns `[]` on empty or malformed input (never defaults
 * to an observed snapshot's projectId).
 */
export function parseOwnedRepositoriesMarkdown(markdown: string): readonly string[] {
  if (!markdown || !markdown.trim()) return [];
  const owned = new Set<string>();
  let inRepoTable = false;
  for (const rawLine of markdown.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line.startsWith('|')) {
      inRepoTable = false;
      continue;
    }
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length === 0) continue;
    const first = cells[0]!;
    if (/^repository$/iu.test(first)) {
      inRepoTable = true;
      continue;
    }
    if (/^:?-+:?$/u.test(first)) {
      continue;
    }
    if (!inRepoTable) continue;
    const clean = first.replace(/^`+|`+$/gu, '').trim().replace(/\/+$/u, '');
    if (!clean) continue;
    owned.add(clean);
    const noGit = clean.replace(/\.git$/iu, '');
    owned.add(noGit);
    const urlMatch = /^https?:\/\/[^/?#\s]+\/([^/?#\s]+)\/([^/?#\s]+)$/iu.exec(noGit);
    const sshMatch = !urlMatch ? /^git@[^:/?#\s]+:([^/?#\s]+)\/([^/?#\s]+)$/iu.exec(noGit) : null;
    const remoteMatch = urlMatch ?? sshMatch;
    if (remoteMatch) {
      const owner = remoteMatch[1]!.toLowerCase();
      const repo = remoteMatch[2]!.toLowerCase();
      owned.add(`${owner}/${repo}`);
      owned.add(repo);
    } else {
      const slugMatch = /^([a-z0-9_.-]+)\/([a-z0-9_.-]+)$/iu.exec(noGit);
      if (slugMatch) {
        owned.add(`${slugMatch[1]!.toLowerCase()}/${slugMatch[2]!.toLowerCase()}`);
        owned.add(slugMatch[2]!.toLowerCase());
      }
    }
  }
  return [...owned];
}

export const CLOSED_EGRESS_CONTENT_CLASSES = [
  'source-excerpt',
  'projection-metadata',
  'story-prompt',
  'estimate-prompt',
  'classifier-rules',
] as const;

export type EgressContentClass = (typeof CLOSED_EGRESS_CONTENT_CLASSES)[number];

export interface DeclaredEgressProvider {
  readonly id: string;
  readonly label: string;
  readonly declaredBy: string;
  readonly allowedOrigin?: string;
  readonly allowedContentClasses?: readonly EgressContentClass[];
}

export type Sec2EgressDecision =
  | {
      readonly ok: true;
      readonly provider: DeclaredEgressProvider;
      readonly contentClass: EgressContentClass;
      readonly onSurfaceDisclosure: string;
      readonly auditRecord: SecAuditRecord;
    }
  | {
      readonly ok: false;
      readonly status: 403;
      readonly code:
        | 'sec2-undeclared-provider-refused'
        | 'unconsented-source-or-provider'
        | 'sec2-undeterminable-content-class'
        | 'sec5-egress-secret-blocked';
      readonly epistemicLabel: 'unknown';
      readonly unknownReason: UnknownReason;
      readonly reason: string;
      readonly auditRecord: SecAuditRecord;
    };

/**
 * SEC-2 single egress choke point (`RFC5-14`, `RFC5-15`, `RFC5-25`):
 * - Refuses any egress targeting an undeclared provider or mismatched/undeclared origin
 * - Enforces closed RFC5-14 content classes (fails closed on undeterminable/disallowed classes)
 * - Screens outbound payload text via SEC-5 before any transmission
 * - Degrades cleanly to Unknown (`unconsented-source-or-provider`) when no provider is declared
 * - Emits a digest-only RFC5-25 audit record on every allow or deny.
 */
export function evaluateSec2EgressBoundary(
  request: {
    readonly providerId?: string | null;
    readonly endpointUrl?: string | null;
    readonly purpose: string;
    readonly contentClass?: string | null;
    readonly payloadText?: string | null;
    readonly projectId?: string | null;
    readonly actor?: string;
  },
  declaredProviders: readonly DeclaredEgressProvider[],
): Sec2EgressDecision {
  const actor = safeBoundaryEcho(request.actor || 'egress-caller');
  const safePurpose = safeBoundaryEcho(request.purpose);
  const payloadDigest = request.payloadText ? sha256Hex(request.payloadText) : null;
  const providerId = request.providerId?.trim() ?? '';
  const safeProviderId = providerId ? safeBoundaryEcho(providerId) : null;

  const deny = (
    code:
      | 'sec2-undeclared-provider-refused'
      | 'unconsented-source-or-provider'
      | 'sec2-undeterminable-content-class'
      | 'sec5-egress-secret-blocked',
    unknownReason: UnknownReason,
    reason: string,
  ): Sec2EgressDecision => ({
    ok: false,
    status: 403,
    code,
    epistemicLabel: 'unknown',
    unknownReason,
    reason,
    auditRecord: buildSecAuditRecord({
      eventClass: 'egress-denial',
      outcome: 'denied',
      code,
      actor,
      projectId: request.projectId ?? null,
      providerId: safeProviderId,
      contentClass: request.contentClass ? safeBoundaryEcho(request.contentClass) : null,
      payloadDigest,
    }),
  });

  if (declaredProviders.length === 0) {
    return deny(
      'unconsented-source-or-provider',
      'unconsented-source-or-provider',
      `SEC-2 / RFC5-14 fail-closed: no declared provider authorized for "${safePurpose}"; degrading to Unknown (unconsented-source-or-provider).`,
    );
  }
  if (!providerId) {
    return deny(
      'unconsented-source-or-provider',
      'unconsented-source-or-provider',
      `SEC-2 / RFC5-14 fail-closed: missing declared providerId for "${safePurpose}"; degrading to Unknown (unconsented-source-or-provider).`,
    );
  }
  const match = declaredProviders.find((p) => p.id === providerId);
  if (!match) {
    return deny(
      'sec2-undeclared-provider-refused',
      'unconsented-source-or-provider',
      `SEC-2 / RFC5-14/15 fail-closed: provider "${safeProviderId}" is not in declared egress providers; egress refused at single choke point.`,
    );
  }

  // RFC5-15 content-class check: fail closed on undeterminable or disallowed content class.
  const rawClass = request.contentClass?.trim() ?? '';
  if (!CLOSED_EGRESS_CONTENT_CLASSES.includes(rawClass as EgressContentClass)) {
    return deny(
      'sec2-undeterminable-content-class',
      'unconsented-source-or-provider',
      `SEC-2 / RFC5-15 fail-closed: undeterminable or invalid egress contentClass for provider "${match.id}".`,
    );
  }
  const contentClass = rawClass as EgressContentClass;
  if (match.allowedContentClasses && !match.allowedContentClasses.includes(contentClass)) {
    return deny(
      'sec2-undeclared-provider-refused',
      'unconsented-source-or-provider',
      `SEC-2 / RFC5-15 fail-closed: provider "${match.id}" is not authorized for content class "${contentClass}".`,
    );
  }

  // RFC5-15 mandatory SEC-5 screen before egress.
  if (request.payloadText !== undefined && request.payloadText !== null && !screenTextFailClosed(request.payloadText).ok) {
    return deny(
      'sec5-egress-secret-blocked',
      'excluded-content',
      `SEC-5 / RFC5-15 fail-closed: outbound payload failed secret/unclassifiable screening; transmission refused (digest-only audit recorded).`,
    );
  }

  // Verify endpointUrl origin against declared allowedOrigin (fail closed if endpointUrl supplied without allowedOrigin).
  if (request.endpointUrl) {
    if (!match.allowedOrigin) {
      return deny(
        'sec2-undeclared-provider-refused',
        'unconsented-source-or-provider',
        `SEC-2 / RFC5-15 fail-closed: provider "${match.id}" declares no allowedOrigin for network URL egress.`,
      );
    }
    try {
      const reqOrigin = new URL(request.endpointUrl).origin.toLowerCase();
      const allowed = new URL(match.allowedOrigin).origin.toLowerCase();
      if (reqOrigin !== allowed) {
        return deny(
          'sec2-undeclared-provider-refused',
          'unconsented-source-or-provider',
          `SEC-2 / RFC5-15 fail-closed: egress URL origin for provider "${match.id}" does not match declared allowedOrigin.`,
        );
      }
    } catch {
      return deny(
        'sec2-undeclared-provider-refused',
        'unconsented-source-or-provider',
        `SEC-2 / RFC5-15 fail-closed: malformed egress URL for provider "${match.id}".`,
      );
    }
  }

  return {
    ok: true,
    provider: match,
    contentClass,
    onSurfaceDisclosure: `Declared egress provider: ${match.label} (${match.declaredBy})`,
    auditRecord: buildSecAuditRecord({
      eventClass: 'egress-allow',
      outcome: 'allowed',
      code: 'sec2-egress-authorized',
      actor,
      projectId: request.projectId ?? null,
      providerId: match.id,
      contentClass,
      payloadDigest,
    }),
  };
}

export interface OwnerWriteConsentRecord {
  readonly consentId: string;
  readonly targetRepoId: string;
  readonly scope: 'governed-map-write' | 'session-local-write' | 'any-syzygy-write';
  readonly grantedBy: 'owner';
  readonly grantedAt: string;
  readonly revoked: boolean;
}

export interface Sec4WriteBoundaryInput {
  readonly targetRepoId: string;
  readonly targetPath: string;
  readonly ownedRepositories: readonly string[];
  readonly storageScope: 'session-local' | 'governed-map';
  readonly actor: string;
  readonly ownerConsentRef?: string | null;
  /** Server-held registry of recorded RFC5-12 owner write consent records (never self-asserted!). */
  readonly recordedOwnerConsents?: readonly OwnerWriteConsentRecord[];
  readonly adoptionRef?: string | null;
  /** Optional server-held registry of recorded VIS-4 adoption refs. */
  readonly recordedAdoptionRefs?: readonly string[];
  /** Expected digest of existing target file (null if expecting a brand-new file). */
  readonly expectedExistingDigest: string | null;
  /** Actual digest currently on disk (REQUIRED — null if file does not yet exist). */
  readonly actualExistingDigest: string | null;
}

export type Sec4WriteBoundaryDecision =
  | {
      readonly ok: true;
      readonly status: 200;
      readonly normalizedPath: string;
      readonly storageNamespace: '.syzygy/local/' | '.syzygy/map/';
      readonly attribution: string;
      readonly auditRecord: SecAuditRecord;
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
      readonly auditRecord: SecAuditRecord;
    };

const VALID_ADOPTION_REF_RE = /^(?:A-\d+|OWNER-[A-Z0-9-]+)$/u;

/**
 * SEC-4 / VIS-5 / VIS-6 write & persistence boundary evaluator (`RFC5-12`, `RFC5-25`):
 * - Enforces `.syzygy/local/` (`VIS-6(a)`) vs `.syzygy/map/**` (`VIS-5`, requiring verified `VIS-4` adoptionRef)
 * - Refuses writes outside Syzygy namespaces (never mutates observed source trees)
 * - Verifies unowned-repo write consent against server-held non-revoked `recordedOwnerConsents` (`RFC5-12`)
 * - Refuses silent overwrites unconditionally whenever `actualExistingDigest !== null` and digests disagree (`RFC5-25`)
 * - Emits structured RFC5-25 audit record on every allow/deny.
 */
export function evaluateSec4WriteBoundary(input: Sec4WriteBoundaryInput): Sec4WriteBoundaryDecision {
  const actor = safeBoundaryEcho(input.actor.trim() || 'unknown-actor');
  const safeRepo = safeBoundaryEcho(input.targetRepoId);
  const rawPath = input.targetPath.trim();
  const pathDigest = sha256Hex(rawPath);

  const deny = (
    status: 400 | 403 | 409,
    code:
      | 'sec4-invalid-path'
      | 'vis6-storage-boundary-violation'
      | 'vis4-adoption-required'
      | 'sec4-unowned-repo-refused'
      | 'sec4-conflict-no-silent-overwrite',
    reason: string,
  ): Sec4WriteBoundaryDecision => ({
    ok: false,
    status,
    code,
    targetUnchanged: true,
    attribution: actor,
    reason,
    auditRecord: buildSecAuditRecord({
      eventClass: 'write-denial',
      outcome: 'denied',
      code,
      actor,
      projectId: safeRepo,
      targetPathDigest: pathDigest,
    }),
  });

  if (!rawPath || rawPath.includes('\\') || rawPath.includes('..') || rawPath.startsWith('/')) {
    return deny(400, 'sec4-invalid-path', 'SEC-4 fail-closed: invalid or traversing target path.');
  }
  const normalizedPath = normalizeRepoPath(rawPath);
  if (!normalizedPath || !screenTextFailClosed(normalizedPath).ok) {
    return deny(400, 'sec4-invalid-path', 'SEC-4/SEC-5 fail-closed: target path could not be normalized or failed secret screening.');
  }

  const requiredPrefix: '.syzygy/local/' | '.syzygy/map/' =
    input.storageScope === 'session-local' ? '.syzygy/local/' : '.syzygy/map/';
  if (!normalizedPath.startsWith(requiredPrefix) || normalizedPath.length <= requiredPrefix.length) {
    return deny(
      403,
      'vis6-storage-boundary-violation',
      `VIS-5/VIS-6 fail-closed: ${input.storageScope} writes must reside strictly under ${requiredPrefix} (never mutating observed source trees).`,
    );
  }

  const isOwned = input.ownedRepositories.includes(input.targetRepoId);
  if (!isOwned) {
    const consentRef = input.ownerConsentRef?.trim() ?? '';
    const consents = input.recordedOwnerConsents ?? [];
    const matchingConsent = consents.find(
      (c) =>
        c.consentId === consentRef &&
        c.targetRepoId === input.targetRepoId &&
        c.grantedBy === 'owner' &&
        !c.revoked &&
        (c.scope === 'any-syzygy-write' ||
          (input.storageScope === 'governed-map' && c.scope === 'governed-map-write') ||
          (input.storageScope === 'session-local' && c.scope === 'session-local-write')),
    );
    if (!consentRef || !matchingConsent) {
      return deny(
        403,
        'sec4-unowned-repo-refused',
        `SEC-4 / RFC5-12 fail-closed: repository "${safeRepo}" is unowned; write refused absent a verified, non-revoked owner consent record.`,
      );
    }
  }

  if (input.storageScope === 'governed-map') {
    const adoption = input.adoptionRef?.trim() ?? '';
    const validFormat = VALID_ADOPTION_REF_RE.test(adoption);
    const inRegistry =
      input.recordedAdoptionRefs === undefined || input.recordedAdoptionRefs.includes(adoption);
    if (!adoption || !validFormat || !inRegistry) {
      return deny(
        403,
        'vis4-adoption-required',
        'VIS-4 / VIS-5 fail-closed: governed .syzygy/map/** persistence requires a verified recorded adoptionRef.',
      );
    }
  }

  // Atomic conflict / no-silent-overwrite check (RFC5-25):
  if (input.actualExistingDigest !== null && input.expectedExistingDigest !== input.actualExistingDigest) {
    return deny(
      409,
      'sec4-conflict-no-silent-overwrite',
      `SEC-4 / RFC5-25 fail-closed: conflicting target file "${normalizedPath}" already exists; refusing silent overwrite.`,
    );
  }

  return {
    ok: true,
    status: 200,
    normalizedPath,
    storageNamespace: requiredPrefix,
    attribution: actor,
    auditRecord: buildSecAuditRecord({
      eventClass: 'write-allow',
      outcome: 'allowed',
      code: 'sec4-write-authorized',
      actor,
      projectId: safeRepo,
      targetPathDigest: sha256Hex(normalizedPath),
    }),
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
 * requires a verified recorded VIS-4 adoption (matching A-\d+ / OWNER-* and server
 * recordedAdoptionRefs when supplied); unadopted changes fail closed retaining the last adopted bar.
 */
export function evaluateVis4CoverageBarUpdate(input: {
  readonly currentMinBar: number;
  readonly requestedMinBar: unknown;
  readonly adoptionRef?: string | null;
  readonly recordedAdoptionRefs?: readonly string[];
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
  const validFormat = VALID_ADOPTION_REF_RE.test(adoptionRef);
  const inRegistry =
    input.recordedAdoptionRefs === undefined || input.recordedAdoptionRefs.includes(adoptionRef);
  if (!adoptionRef || !validFormat || !inRegistry) {
    return {
      ok: false,
      status: 403,
      code: 'vis4-adoption-required',
      retainedMinBar: input.currentMinBar,
      reason: `VIS-4 fail-closed: updating the classifier coverage bar requires a verified recorded adoptionRef; retaining adopted bar ${Math.round(input.currentMinBar * 100)}%.`,
    };
  }
  const ratio =
    input.requestedMinBar > 1 && input.requestedMinBar <= 100
      ? input.requestedMinBar / 100
      : input.requestedMinBar;
  const nextMinBar = Math.max(0, Math.min(1, Math.round(ratio * 10000) / 10000));
  return { ok: true, status: 200, nextMinBar, adoptionRef };
}

/**
 * Shared hardened read-only Git config arguments (`SEC-3` / `SEC-4`):
 * disables hooks, fsmonitor, lazy fetches, GPG signature verification programs,
 * external diff/textconv helpers, SSH commands, and protocol transports.
 */
export const ISOLATED_GIT_CONFIG_ARGS: readonly string[] = [
  '-c', 'core.fsmonitor=false',
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'protocol.allow=never',
  '-c', 'protocol.file.allow=never',
  '-c', 'log.showSignature=false',
  '-c', 'gpg.program=/bin/false',
  '-c', 'diff.external=',
  '-c', 'diff.textconv=',
  '-c', 'color.ui=never',
  '-c', 'color.diff=never',
  '-c', 'diff.noprefix=false',
  '-c', 'diff.mnemonicPrefix=false',
  '-c', 'core.pager=cat',
  '-c', 'core.sshCommand=/bin/false',
  '--no-optional-locks',
  '--no-replace-objects',
];

/**
 * Shared sanitized environment overrides for isolated read-only Git subprocesses (`SEC-3` / `SEC-4`).
 * Caller merges `{ PATH: process.env.PATH || '/usr/bin:/bin', ...ISOLATED_GIT_ENV_OVERRIDES }`.
 */
export const ISOLATED_GIT_ENV_OVERRIDES: Readonly<Record<string, string>> = {
  HOME: '/nonexistent',
  LANG: 'C.UTF-8',
  LC_ALL: 'C.UTF-8',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  GIT_NO_LAZY_FETCH: '1',
  GIT_ALLOW_PROTOCOL: '',
};

export interface LoopbackOrTailnetUrlOptions {
  readonly label?: string;
  readonly allowTailnetCgnatHttp?: boolean;
  readonly forbidQueryAndHash?: boolean;
}

/**
 * Unified strict loopback / tailnet outbound URL validator (`SEC-1` / `SEC-2` / D19).
 * Refuses credentials (`user:pass@`), non-http(s) schemes, plaintext `http://*.ts.net`,
 * optional query/hash injection, and any host outside loopback / `*.ts.net` / `100.64.0.0/10`.
 */
export function validateLoopbackOrTailnetUrl(
  rawUrl: string,
  options: LoopbackOrTailnetUrlOptions = {},
): { readonly ok: true; readonly url: string } | { readonly ok: false; readonly reason: string } {
  const label = options.label ?? 'URL';
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    return { ok: false, reason: `${label} is required.` };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: `Invalid ${label}.` };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: `Unsupported ${label} scheme "${parsed.protocol}".` };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: `SEC-5 refusal: ${label} must not contain embedded credentials.` };
  }
  if (options.forbidQueryAndHash !== false && (parsed.search || parsed.hash)) {
    return { ok: false, reason: `SEC-1 refusal: ${label} must not include query string or fragment.` };
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  const isTsNet = isTailnetHostname(host);
  const isTailnetIp = isTailnetCgnatIpv4(host);
  if (isTsNet && parsed.protocol !== 'https:') {
    return {
      ok: false,
      reason: `SEC-1 refusal: ${label} tailnet hostname "${safeBoundaryEcho(host)}" requires https://.`,
    };
  }
  if (isTailnetIp && options.allowTailnetCgnatHttp === false && parsed.protocol !== 'https:') {
    return {
      ok: false,
      reason: `SEC-1 refusal: ${label} tailnet IP "${safeBoundaryEcho(host)}" requires https://.`,
    };
  }
  if (!isLoopback && !isTsNet && !isTailnetIp) {
    return {
      ok: false,
      reason: `SEC-1 refusal: ${label} host "${safeBoundaryEcho(host)}" is outside loopback and tailnet (*.ts.net / 100.64.0.0/10).`,
    };
  }
  return { ok: true, url: parsed.toString().replace(/\/+$/u, '') };
}

/**
 * Shared streaming byte-capped Web Fetch Response text reader (zero Node built-ins;
 * prevents memory exhaustion on chunked / missing Content-Length upstream responses).
 */
export async function readBoundedResponseText(
  resp: Response,
  maxBytes: number,
  label = 'Upstream response',
): Promise<string> {
  const declaredLen = Number(resp.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    throw new Error(`${label} exceeded ${maxBytes} byte cap.`);
  }
  if (!resp.body) {
    const text = await resp.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      throw new Error(`${label} exceeded ${maxBytes} byte cap.`);
    }
    return text;
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error(`${label} exceeded ${maxBytes} byte cap.`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(merged);
}
