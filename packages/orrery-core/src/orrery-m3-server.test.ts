import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createConsolidatedOrreryDaemon,
  createOrrerySurface,
  type ConsolidatedOrreryDaemon,
} from '../../../apps/syzygy/src/orrery/surface.js';
import { SourceExcerptProvider } from '../../../apps/syzygy/src/orrery/source-excerpt.js';
import type { OrrerySnapshot } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STUDY_DIR = resolve(__dirname, '../../..', 'apps/orrery-study');

function rawHttpRequest(
  port: number,
  options: { method?: string; path: string; headers?: Record<string, string>; body?: string },
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port,
        method: options.method ?? 'GET',
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => {
          resolvePromise({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', rejectPromise);
    if (options.body) req.write(options.body);
    req.end();
  });
}

function readFirstSseEvent(
  port: number,
  headers: Record<string, string>,
): Promise<{ status: number; raw: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: 'GET', path: '/api/events', headers }, (res) => {
      const status = res.statusCode ?? 0;
      let buf = '';
      const finish = () => {
        req.destroy();
        resolvePromise({ status, raw: buf });
      };
      const timer = setTimeout(finish, 3000);
      res.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        if (status !== 200 || buf.includes('\n\n')) {
          clearTimeout(timer);
          finish();
        }
      });
      res.on('end', () => {
        clearTimeout(timer);
        resolvePromise({ status, raw: buf });
      });
    });
    req.on('error', (err) => {
      if ((err as NodeJS.ErrnoException).code === 'ECONNRESET') return;
      rejectPromise(err);
    });
    req.end();
  });
}

describe('REQ-orrery-map-surface-010/011/012 live HTTP, SSE & MCP server boundary integration', () => {
  let server: ConsolidatedOrreryDaemon;
  let port: number;
  let baseUrl: string;
  let authToken: string;
  let bootstrapToken: string;

  const authed = (path: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${authToken}`,
        ...(init.headers as Record<string, string> | undefined),
      },
    });

  const histSnap: OrrerySnapshot = {
    schemaVersion: 'map-snapshot/1.0',
    projectId: 'ontological',
    projectName: 'Ontological',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'hist00012345',
      capturedAt: '2026-11-01T00:00:00Z',
      asOfInstant: '2026-11-01T00:00:00Z',
      sourceLabel: 'hist-fixture',
      freshness: 'superseded',
    },
    capabilities: [{ id: 'graph-commit', name: 'Graph commit', declaredBy: 'openspec/specs/graph-commit/spec.md' }],
    files: [
      {
        id: 'f-commit-hist',
        path: 'core/engine/src/commit.rs',
        resourceKind: 'code',
        language: 'rust',
        lineCount: 150,
        sizeBytes: 4000,
        commitCount: 2,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['graph-commit'],
      },
    ],
    secretExclusions: {
      sealedZoneCount: 0,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: false,
      excludedPathDigests: [],
    },
  };

  beforeAll(async () => {
    server = await createConsolidatedOrreryDaemon({
      declaredProviders: [
        { id: 'anthropic-main', label: 'Anthropic', declaredBy: 'decisions/EGRESS.md', allowedOrigin: 'https://api.anthropic.com' },
      ],
      ownedRepositories: ['ontological'],
      recordedOwnerConsents: [
        {
          consentId: 'CONSENT-UNOWNED-1',
          targetRepoId: 'consented-external',
          scope: 'governed-map-write',
          grantedBy: 'owner',
          grantedAt: '2026-12-15T00:00:00Z',
          revoked: false,
        },
      ],
      historicalSnapshots: [histSnap],
    });
    port = server.daemon.port;
    baseUrl = `http://127.0.0.1:${port}`;
    authToken = readFileSync(server.credentialPath, 'utf8').trim();
    bootstrapToken = server.surface.bootstrapToken;
  });

  afterAll(async () => {
    await server.close();
  });

  it('REQ-orrery-map-surface-010: enforces RFC5-3..5 session/Bearer auth, closed liveness, no-CSRF HTML shell, DNS-rebinding/tailnet-TLS/CSRF refusal, SEC-2 choke point, historical binding, and MCP auth', async () => {
    // (a) Closed unauthenticated liveness has zero portfolio data; GET / embeds zero CSRF token
    const liveRes = await fetch(`${baseUrl}/api/liveness`);
    expect(liveRes.status).toBe(200);
    const liveJson = (await liveRes.json()) as Record<string, unknown>;
    expect(liveJson).toEqual({ ok: true, service: 'syzygy-map-surface' });
    expect(liveJson.projectId).toBeUndefined();
    expect(liveJson.snapshotRevision).toBeUndefined();

    const shellHtml = await (await fetch(`${baseUrl}/`)).text();
    expect(shellHtml).not.toContain('data-orrery-csrf');
    expect(shellHtml).not.toContain(bootstrapToken);
    expect(shellHtml).not.toContain(authToken);

    // (a) Spoofed Sec-Fetch-Site / Origin / Referer WITHOUT session or Bearer MUST fail closed (401)!
    const spoofedRead = await fetch(`${baseUrl}/api/snapshot`, {
      headers: { Origin: baseUrl, Referer: `${baseUrl}/`, 'Sec-Fetch-Site': 'same-origin' },
    });
    expect(spoofedRead.status).toBe(401);
    expect((await fetch(`${baseUrl}/api/resolve?ref=core/engine/src/commit.rs:10`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/timelapse`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/stories`, { method: 'POST', body: '{}' })).status).toBe(401);

    // Spoofed Sec-Fetch-Site on SSE /api/events fails closed (401)
    const spoofedSse = await readFirstSseEvent(port, {
      Host: `127.0.0.1:${port}`,
      'Sec-Fetch-Site': 'same-origin',
      Origin: baseUrl,
    });
    expect(spoofedSse.status).toBe(401);

    // (a) Defect (e) closed: GET /?bootstrap=... is strictly refused (400) and mints ZERO cookie!
    const queryBootstrapRes = await fetch(`${baseUrl}/?bootstrap=${encodeURIComponent(bootstrapToken)}`, { redirect: 'manual' });
    expect(queryBootstrapRes.status).toBe(400);
    expect(queryBootstrapRes.headers.get('set-cookie')).toBeNull();
    expect(((await queryBootstrapRes.json()) as { code: string }).code).toBe('sec1-bootstrap-query-forbidden');

    // (a) Defect (d) closed (RFC5-2): machineAuthToken NEVER mints a browser session via JSON body OR Authorization header!
    const machineBodyBootstrap = await fetch(`${baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapToken: authToken }),
    });
    expect(machineBodyBootstrap.status).toBe(401);
    expect(machineBodyBootstrap.headers.get('set-cookie')).toBeNull();

    const machineHeaderBootstrap = await fetch(`${baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapToken }),
    });
    expect(machineHeaderBootstrap.status).toBe(401);
    expect(machineHeaderBootstrap.headers.get('set-cookie')).toBeNull();

    // Cross-origin POST /api/auth/session fails closed (403) before minting any cookie
    const crossOriginBootstrap = await fetch(`${baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapToken }),
    });
    expect(crossOriginBootstrap.status).toBe(403);
    expect(crossOriginBootstrap.headers.get('set-cookie')).toBeNull();

    // (a) Owner-attended POST /api/auth/session mints HttpOnly; SameSite=Strict; Path=/ cookie + per-session CSRF token!
    const bootRes = await fetch(`${baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapToken }),
    });
    expect(bootRes.status).toBe(200);
    const setCookie = bootRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).not.toContain('Secure');
    const cookiePair = setCookie.split(';')[0]!;

    const sessionInspect = await fetch(`${baseUrl}/api/auth/session`, { headers: { Cookie: cookiePair } });
    expect(sessionInspect.status).toBe(200);
    const sessionData = (await sessionInspect.json()) as { authenticated: boolean; csrfToken: string };
    expect(sessionData.authenticated).toBe(true);
    expect(sessionData.csrfToken.length).toBeGreaterThan(16);

    // RFC5-2 / RFC5-3 client-class separation: sending BOTH valid Bearer + browser Cookie classifies as machine-authenticated and NEVER leaks csrfToken!
    const dualInspect = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Authorization: `Bearer ${authToken}`, Cookie: cookiePair },
    });
    expect(dualInspect.status).toBe(200);
    const dualData = (await dualInspect.json()) as { callerClass: string; csrfToken?: string };
    expect(dualData.callerClass).toBe('machine-authenticated');
    expect(dualData.csrfToken).toBeUndefined();

    // Browser session mutation with missing CSRF fails closed (403) with OR without Origin
    expect(
      (
        await fetch(`${baseUrl}/api/stories/shorthand`, {
          method: 'POST',
          headers: { Cookie: cookiePair, Origin: baseUrl, 'Content-Type': 'text/plain' },
          body: 'core/engine/src/commit.rs:10 # missing csrf',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await fetch(`${baseUrl}/api/stories/shorthand`, {
          method: 'POST',
          headers: { Cookie: cookiePair, 'Content-Type': 'text/plain' },
          body: 'core/engine/src/commit.rs:10 # missing origin and missing csrf',
        })
      ).status,
    ).toBe(403);

    // Mismatched Origin STILL fails closed (403) even with valid CSRF
    expect(
      (
        await fetch(`${baseUrl}/api/stories/shorthand`, {
          method: 'POST',
          headers: { Cookie: cookiePair, Origin: 'http://127.0.0.1:9999', 'X-Orrery-Csrf': sessionData.csrfToken, 'Content-Type': 'text/plain' },
          body: 'core/engine/src/commit.rs:10 # cross-port origin',
        })
      ).status,
    ).toBe(403);

    // RFC5-4 Violation case 1 fix (boundaries.ts:326-333): absent Origin + valid per-session CSRF succeeds (201)!
    const absentOriginOk = await fetch(`${baseUrl}/api/stories/shorthand`, {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        'X-Orrery-Csrf': sessionData.csrfToken,
        'Content-Type': 'text/plain',
      },
      body: 'core/engine/src/commit.rs:10 # absent origin with valid csrf',
    });
    expect(absentOriginOk.status).toBe(201);

    // Valid browser session + matching Origin + per-session CSRF succeeds (201)
    const browserOk = await fetch(`${baseUrl}/api/stories/shorthand`, {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        Origin: baseUrl,
        'X-Orrery-Csrf': sessionData.csrfToken,
        'Content-Type': 'text/plain',
      },
      body: 'core/engine/src/commit.rs:10 # browser step',
    });
    expect(browserOk.status).toBe(201);

    // Immediate revocation via DELETE /api/auth/session
    const revokeRes = await fetch(`${baseUrl}/api/auth/session`, {
      method: 'DELETE',
      headers: { Cookie: cookiePair, Origin: baseUrl, 'X-Orrery-Csrf': sessionData.csrfToken },
    });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.headers.get('set-cookie') ?? '').toContain('Path=/');
    expect((await fetch(`${baseUrl}/api/health`, { headers: { Cookie: cookiePair } })).status).toBe(401);

    // (b) Live HTTP DNS-rebinding Host (403), invalid Bearer (401), cross-origin (403), and RFC5-8 server startup enforcement!
    const dnsRebind = await rawHttpRequest(port, {
      path: '/api/liveness',
      headers: { Host: 'evil.example:4173' },
    });
    expect(dnsRebind.status).toBe(403);

    const badBearer = await fetch(`${baseUrl}/api/health`, { headers: { Authorization: 'Bearer wrong-token' } });
    expect(badBearer.status).toBe(401);

    expect((await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://attacker.example' } })).status).toBe(403);

    // RFC5-8: invalid public tailnetHost AND unverified arbitrary tailnetOwnerActRef BOTH refuse construction!
    expect(() =>
      createOrrerySurface({
        tailnetHost: 'public.evil.com',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        tailnetOwnerActRef: 'OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15',
      }),
    ).toThrow(/SEC-1/u);
    expect(() =>
      createOrrerySurface({
        tailnetHost: 'tzeusy.parrot-hen.ts.net',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        tailnetOwnerActRef: 'OWNER-ARBITRARY-FAKE-REF',
      }),
    ).toThrow(/SEC-1/u);
    expect(() =>
      createOrrerySurface({
        tailnetHost: 'tzeusy.parrot-hen.ts.net',
        tailnetTlsVerified: true,
        authenticatedTailnet: false,
        tailnetOwnerActRef: 'OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15',
      }),
    ).toThrow(/SEC-1/u);

    // RFC5-8..10: tailnet daemon rejects spoofed X-Forwarded-Proto when trustedTlsProxy is false (isTlsTerminated !== true -> 403)!
    const tailnetSrv = await createConsolidatedOrreryDaemon({
      tailnetHost: 'box.tail.ts.net',
      tailnetTlsVerified: true,
      authenticatedTailnet: true,
      tailnetOwnerActRef: 'OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15',
      trustedTlsProxy: false,
      authToken: 'tailnet-token-1234',
    });
    try {
      const spoofedTls = await rawHttpRequest(tailnetSrv.daemon.port, {
        path: '/api/health',
        headers: {
          Host: 'box.tail.ts.net',
          'X-Forwarded-Proto': 'https',
          Authorization: 'Bearer tailnet-token-1234',
        },
      });
      expect(spoofedTls.status).toBe(403);
    } finally {
      await tailnetSrv.close();
    }

    // Defects (a) & (f) closed: Host-aware mount-scoped cookie Path (+ Secure over HTTPS) & Host-aware HTML asset rewriting!
    const fixtureDistDir = mkdtempSync(join(tmpdir(), 'orrery-m3-dist-'));
    mkdirSync(fixtureDistDir, { recursive: true });
    writeFileSync(
      join(fixtureDistDir, 'live.html'),
      '<!doctype html><html data-orrery-mode="live"><head><link rel="icon" href="/favicon.ico" /></head><body><script src="/app.js"></script></body></html>',
      'utf8',
    );
    writeFileSync(join(fixtureDistDir, 'app.js'), 'console.log("m3-fixture");\n', 'utf8');
    const tailnetMounted = await createConsolidatedOrreryDaemon({
      tailnetHost: 'tzeusy.parrot-hen.ts.net',
      basePath: '/orrery',
      trustedTlsProxy: true,
      authenticatedTailnet: true,
      tailnetOwnerActRef: 'OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15',
      distDir: fixtureDistDir,
    });
    try {
      const tmPort = tailnetMounted.daemon.port;
      const tmBoot = tailnetMounted.surface.bootstrapToken;
      // Tailnet without X-Forwarded-Proto: https still fails closed (403)
      const noTls = await rawHttpRequest(tmPort, {
        path: '/',
        headers: { Host: 'tzeusy.parrot-hen.ts.net' },
      });
      expect(noTls.status).toBe(403);

      // Tailnet WITH X-Forwarded-Proto: https gets /orrery asset prefix & Path=/orrery; Secure on mint AND revoke!
      const tailnetHtml = await rawHttpRequest(tmPort, {
        path: '/',
        headers: { Host: 'tzeusy.parrot-hen.ts.net', 'X-Forwarded-Proto': 'https' },
      });
      expect(tailnetHtml.status).toBe(200);
      expect(tailnetHtml.body).toContain('data-orrery-base="/orrery"');
      expect(tailnetHtml.body).toContain('src="/orrery/app.js"');
      expect(tailnetHtml.body).toContain('href="/orrery/favicon.ico"');

      const tmMint = await rawHttpRequest(tmPort, {
        method: 'POST',
        path: '/api/auth/session',
        headers: {
          Host: 'tzeusy.parrot-hen.ts.net',
          'X-Forwarded-Proto': 'https',
          Origin: 'https://tzeusy.parrot-hen.ts.net',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bootstrapToken: tmBoot }),
      });
      expect(tmMint.status).toBe(200);
      const tmSetCookie = String(tmMint.headers['set-cookie'] ?? '');
      expect(tmSetCookie).toContain('Path=/orrery');
      expect(tmSetCookie).toContain('Secure');
      expect(tmSetCookie).toContain('HttpOnly');
      expect(tmSetCookie).toContain('SameSite=Strict');
      const tmCookiePair = tmSetCookie.split(';')[0]!;
      const tmCsrf = (JSON.parse(tmMint.body) as { csrfToken: string }).csrfToken;

      const tmRevoke = await rawHttpRequest(tmPort, {
        method: 'DELETE',
        path: '/api/auth/session',
        headers: {
          Host: 'tzeusy.parrot-hen.ts.net',
          'X-Forwarded-Proto': 'https',
          Origin: 'https://tzeusy.parrot-hen.ts.net',
          Cookie: tmCookiePair,
          'X-Orrery-Csrf': tmCsrf,
        },
      });
      expect(tmRevoke.status).toBe(200);
      const tmClearCookie = String(tmRevoke.headers['set-cookie'] ?? '');
      expect(tmClearCookie).toContain('Path=/orrery');
      expect(tmClearCookie).toContain('Secure');
      expect(tmClearCookie).toContain('Max-Age=0');

      // Direct loopback request to the SAME daemon gets root-relative assets & Path=/ (no Secure)!
      const loopHtml = await rawHttpRequest(tmPort, {
        path: '/',
        headers: { Host: `127.0.0.1:${tmPort}` },
      });
      expect(loopHtml.status).toBe(200);
      expect(loopHtml.body).not.toContain('data-orrery-base="/orrery"');
      expect(loopHtml.body).toContain('src="/app.js"');
      expect(loopHtml.body).toContain('href="/favicon.ico"');

      const loopMint = await rawHttpRequest(tmPort, {
        method: 'POST',
        path: '/api/auth/session',
        headers: { Host: `127.0.0.1:${tmPort}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ bootstrapToken: tmBoot }),
      });
      expect(loopMint.status).toBe(200);
      const loopSetCookie = String(loopMint.headers['set-cookie'] ?? '');
      expect(loopSetCookie).toContain('Path=/;');
      expect(loopSetCookie).not.toContain('Path=/orrery');
      expect(loopSetCookie).not.toContain('Secure');
    } finally {
      await tailnetMounted.close();
      rmSync(fixtureDistDir, { recursive: true, force: true });
    }

    // (g) Historical evaluation resolution & story/proposal binding (never falls back to HEAD; checks @asOfInstant!)
    const histRes = (await (await authed('/api/resolve?ref=core/engine/src/commit.rs:382&rev=hist00012345')).json()) as {
      snapshotRevision: string;
      resolution: { status: string; lineCount: number };
    };
    expect(histRes.snapshotRevision).toBe('hist00012345');
    expect(histRes.resolution.status).toBe('unresolved-line-out-of-range');
    expect(histRes.resolution.lineCount).toBe(150);

    // Mismatched @asOfInstant fails closed (404), unknown revision fails closed (404)
    expect((await authed('/api/resolve?ref=core/engine/src/commit.rs:10&rev=hist00012345@2099-01-01T00:00:00Z')).status).toBe(404);
    expect((await authed('/api/resolve?ref=core/engine/src/commit.rs:10&rev=deadbeef9999')).status).toBe(404);

    // Historical story stays bound to hist00012345 across POST, GET /api/stories, POST /activate, and SSE /api/events!
    const histStoryPost = await authed('/api/stories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'story-hist-bound',
        title: 'Historical Story',
        rev: 'hist00012345',
        steps: [{ ref: 'core/engine/src/commit.rs:382', note: 'Exceeds hist 150 lines' }],
      }),
    });
    expect(histStoryPost.status).toBe(201);
    const histStoryGet = (await (await authed('/api/stories')).json()) as {
      stories: Array<{ input: { id: string }; rendered: { baseEvaluationId: string; steps: Array<{ resolution: { status: string } }> } }>;
    };
    const foundHistStory = histStoryGet.stories.find((s) => s.input.id === 'story-hist-bound')!;
    expect(foundHistStory.rendered.baseEvaluationId).toBe('hist00012345@2026-11-01T00:00:00Z');
    expect(foundHistStory.rendered.steps[0]!.resolution.status).toBe('unresolved-line-out-of-range');

    const histActivate = (await (
      await authed('/api/stories/story-hist-bound/activate', { method: 'POST' })
    ).json()) as { rendered: { baseEvaluationId: string; steps: Array<{ resolution: { status: string } }> } };
    expect(histActivate.rendered.baseEvaluationId).toBe('hist00012345@2026-11-01T00:00:00Z');
    expect(histActivate.rendered.steps[0]!.resolution.status).toBe('unresolved-line-out-of-range');

    const sseCheck = await readFirstSseEvent(port, {
      Host: `127.0.0.1:${port}`,
      Authorization: `Bearer ${authToken}`,
    });
    expect(sseCheck.status).toBe(200);
    expect(sseCheck.raw).toContain('hist00012345@2026-11-01T00:00:00Z');

    // (c) SEC-2 undeclared provider refused with 403 & unconsented-source-or-provider on BOTH stories AND proposals, AND omitted providerId + model when declaredProviders: []!
    const badProv = await authed('/api/stories/shorthand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'S', text: 'core/engine/src/commit.rs:10', providerId: 'undeclared-llm' }),
    });
    expect(badProv.status).toBe(403);
    expect(((await badProv.json()) as { unknownReason: string }).unknownReason).toBe('unconsented-source-or-provider');

    const badPropProv = await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-bad-egress',
        title: 'Undeclared Provider Proposal',
        providerId: 'undeclared-llm',
        items: [{ kind: 'new-file', path: 'core/engine/src/x.rs', estimatedLines: 50 }],
      }),
    });
    expect(badPropProv.status).toBe(403);

    // Server with zero declaredProviders refuses story carrying `model` (omitted providerId -> 403 unconsented-source-or-provider)!
    const noProvSrv = await createConsolidatedOrreryDaemon({ declaredProviders: [], authToken: 'noprov-tok' });
    try {
      const npPort = noProvSrv.daemon.port;
      const npRes = await fetch(`http://127.0.0.1:${npPort}/api/stories`, {
        method: 'POST',
        headers: { Authorization: 'Bearer noprov-tok', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Model without provider',
          model: 'claude-3-7',
          steps: [{ ref: 'core/engine/src/commit.rs:10' }],
        }),
      });
      expect(npRes.status).toBe(403);
      expect(((await npRes.json()) as { unknownReason: string }).unknownReason).toBe('unconsented-source-or-provider');
    } finally {
      await noProvSrv.close();
    }

    // Unauthenticated MCP child process fails closed (isError: true, 401); authenticated succeeds
    const callMcpOnce = (token: string, requestObj: Record<string, unknown>) =>
      new Promise<Record<string, unknown>>((resolvePromise, rejectPromise) => {
        const child = spawn(process.execPath, [resolve(STUDY_DIR, 'mcp-server.mjs')], {
          env: {
            ...process.env,
            ORRERY_SERVER_URL: baseUrl,
            ORRERY_AUTH_TOKEN: token,
          },
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        let buf = '';
        const timer = setTimeout(() => {
          child.kill();
          rejectPromise(new Error('MCP timeout'));
        }, 5000);
        child.stdout.on('data', (chunk) => {
          buf += chunk.toString('utf8');
          const nl = buf.indexOf('\n');
          if (nl >= 0) {
            clearTimeout(timer);
            const parsed = JSON.parse(buf.slice(0, nl)) as Record<string, unknown>;
            child.kill();
            resolvePromise(parsed);
          }
        });
        child.stdin.write(`${JSON.stringify(requestObj)}\n`);
      });

    const unauthMcp = await callMcpOnce('', {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'orrery_resolve_ref', arguments: { ref: 'core/engine/src/commit.rs:10' } },
    });
    expect((unauthMcp.result as { isError?: boolean }).isError).toBe(true);
    const authedMcp = await callMcpOnce(authToken, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'orrery_resolve_ref', arguments: { ref: 'core/engine/src/commit.rs:10' } },
    });
    expect((authedMcp.result as { isError?: boolean }).isError).toBeUndefined();
  });

  it('REQ-orrery-map-surface-011 & REQ-orrery-map-surface-012: enforces VIS-4 bar immutability, SEC-4 canonical overwrite & consent checks, SEC-5 raw leak closure, partial-repo observability, historical proposals, and RFC5-25 audit log', async () => {
    // (h) ad-hoc-per-commit AND unknown classifier kind refused (400)
    expect(
      (
        await authed('/api/classifier', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'adhoc-bad',
            kind: 'ad-hoc-per-commit',
            rules: [{ id: 'r1', pathPrefix: 'core/', capabilityIds: ['graph-commit'] }],
          }),
        })
      ).status,
    ).toBe(400);

    // (d) VIS-4 coverage bar gate: unadopted or fabricated adoptionRef refused (403); real A-545 succeeds (200)
    expect(
      (
        await authed('/api/settings/classification-bar', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ minBar: 0.7 }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await authed('/api/settings/classification-bar', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ minBar: 0.5, adoptionRef: 'VIS-4-UI-SESSION' }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await authed('/api/settings/classification-bar', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ minBar: 0.9, adoptionRef: 'A-545' }),
        })
      ).status,
    ).toBe(200);

    // (d) & (h) POST /api/classifier attempting `{ minClassificationBar: 0 }` STILL fails closed (422) with tabularRows and does NOT alter minClassificationBar!
    const barBypassAttempt = await authed('/api/classifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'cls-bypass-bar',
        minClassificationBar: 0,
        rules: [{ id: 'r-tiny', pathPrefix: 'does-not-exist/', capabilityIds: ['graph-commit'] }],
      }),
    });
    expect(barBypassAttempt.status).toBe(422);
    const barBypassJson = (await barBypassAttempt.json()) as { tabularRows: unknown[] };
    expect(Array.isArray(barBypassJson.tabularRows)).toBe(true);
    const clsAfterBypass = (await (await authed('/api/classifier')).json()) as { minClassificationBar: number };
    expect(clsAfterBypass.minClassificationBar).toBe(0.9);

    // (e) POST /api/classifier with persist.storageScope='session-local' refuses (403)!
    const curCls = (await (await authed('/api/classifier')).json()) as { classifier: Record<string, unknown> | null };
    if (curCls.classifier) {
      const badScopeCls = await authed('/api/classifier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...curCls.classifier,
          persist: {
            targetRepoId: 'ontological',
            storageScope: 'session-local',
            targetPath: '.syzygy/local/classifiers/bad.json',
            adoptionRef: 'A-545',
          },
        }),
      });
      expect(badScopeCls.status).toBe(403);
    }

    // (e) SEC-4 unowned-repo refusal (even with self-signed consent), vs verified server consent succeeds!
    const selfSignedUnowned = await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-sec4-1',
        title: 'Plan 1',
        exclusivityGroup: 'grp-x',
        items: [{ kind: 'new-file', path: 'core/engine/src/new_a.rs', statusTag: 'proposed', estimatedLines: 100 }],
        persist: {
          targetRepoId: 'external-unowned',
          ownerConsentRef: 'self-signed',
          storageScope: 'governed-map',
          adoptionRef: 'A-545',
        },
      }),
    });
    expect(selfSignedUnowned.status).toBe(403);

    const consentedUnowned = await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-sec4-consented',
        title: 'Consented External Plan',
        items: [{ kind: 'new-file', path: 'core/engine/src/new_ext.rs', statusTag: 'proposed', estimatedLines: 90 }],
        persist: {
          targetRepoId: 'consented-external',
          ownerConsentRef: 'CONSENT-UNOWNED-1',
          targetPath: '.syzygy/map/proposals/ext-1.json',
          storageScope: 'governed-map',
          adoptionRef: 'A-545',
        },
      }),
    });
    expect(consentedUnowned.status).toBe(201);

    // (e) Owned repo governed persist succeeds first time, then BOTH canonical AND non-canonical overwrite paths conflict (409)!
    const p1 = await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-grp-1',
        title: 'Exclusivity Option 1',
        exclusivityGroup: 'grp-x',
        items: [{ kind: 'new-file', path: 'core/engine/src/new_a.rs', statusTag: 'proposed', estimatedLines: 100 }],
        persist: {
          targetRepoId: 'ontological',
          targetPath: '.syzygy/map/proposals/prop-grp-1.json',
          storageScope: 'governed-map',
          adoptionRef: 'A-545',
        },
      }),
    });
    expect(p1.status).toBe(201);

    for (const nonCanonicalPath of [
      '.syzygy/map/proposals/prop-grp-1.json',
      '.syzygy/map//proposals/prop-grp-1.json',
      '.syzygy/map/./proposals/prop-grp-1.json',
      './.syzygy/map/proposals/prop-grp-1.json',
      '  .syzygy/map/proposals/prop-grp-1.json  ',
    ]) {
      const conflictRes = await authed('/api/proposals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prop-grp-1',
          title: 'Overwrite Attempt',
          exclusivityGroup: 'grp-x',
          items: [{ kind: 'new-file', path: 'core/engine/src/new_a.rs', statusTag: 'proposed', estimatedLines: 140 }],
          persist: {
            targetRepoId: 'ontological',
            targetPath: nonCanonicalPath,
            storageScope: 'governed-map',
            adoptionRef: 'A-545',
          },
        }),
      });
      expect(conflictRes.status).toBe(409);
    }

    // Exclusivity collision returns 409 incompatible-scenario
    const p2 = await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-grp-2',
        title: 'Exclusivity Option 2',
        exclusivityGroup: 'grp-x',
        items: [{ kind: 'new-file', path: 'core/engine/src/new_b.rs', statusTag: 'in-progress', estimatedLines: 120 }],
      }),
    });
    expect(p2.status).toBe(201);

    const composeCollision = await authed('/api/proposals/compose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposalIds: ['prop-grp-1', 'prop-grp-2'] }),
    });
    expect(composeCollision.status).toBe(409);
    const composeBody = (await composeCollision.json()) as { errorCode: string; candidateFutures: unknown[] };
    expect(composeBody.errorCode).toBe('incompatible-scenario');
    expect(composeBody.candidateFutures).toHaveLength(2);

    // (g) Historical proposal stays bound to hist00012345 on GET /api/proposals and POST /activate!
    const histProp = await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-hist-bound',
        title: 'Historical Estimate',
        rev: 'hist00012345',
        items: [{ kind: 'modify-file', path: 'core/engine/src/commit.rs', estimatedDeltaLines: 50 }],
      }),
    });
    expect(histProp.status).toBe(201);
    const propsList = (await (await authed('/api/proposals')).json()) as {
      proposals: Array<{ input: { id: string }; rendered: { baseEvaluationId: string } }>;
    };
    expect(propsList.proposals.find((p) => p.input.id === 'prop-hist-bound')!.rendered.baseEvaluationId).toBe(
      'hist00012345@2026-11-01T00:00:00Z',
    );

    // (f) SEC-5 raw input sanitization: secrets in story/proposal/annotation/error echoes NEVER appear in HTTP GET, SSE, MCP, or audit log!
    const secretToken = 'ghp_99887766554433221100aabbccddeeff123456';
    await authed('/api/stories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'story-sec5-sanitize',
        title: `Audit ${secretToken}`,
        steps: [{ ref: 'core/engine/src/commit.rs:10', note: `leak ${secretToken}` }],
      }),
    });
    await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-sec5-sanitize',
        title: `Plan ${secretToken}`,
        items: [
          { kind: 'new-file', path: '.env.production', estimatedLines: 20 },
          { kind: 'new-file', path: 'core/engine/src/safe_item.rs', rationale: `secret ${secretToken}`, estimatedLines: 60 },
        ],
      }),
    });
    const storiesPayload = await (await authed('/api/stories')).text();
    const proposalsPayload = await (await authed('/api/proposals')).text();
    const ssePayload = await readFirstSseEvent(port, { Host: `127.0.0.1:${port}`, Authorization: `Bearer ${authToken}` });
    const errEcho = await (await authed(`/api/stories/${encodeURIComponent(secretToken)}/activate`, { method: 'POST' })).text();
    const auditText = JSON.stringify(server.getAuditLog());
    for (const haystack of [storiesPayload, proposalsPayload, ssePayload.raw, errEcho, auditText]) {
      expect(haystack).not.toContain(secretToken);
      expect(haystack).not.toContain('.env.production');
    }
    expect(server.getAuditLog().length).toBeGreaterThan(0);

    // (f) MCP resource orrery://proposals/active never leaks raw input secrets or secret paths
    const mcpPropResource = await new Promise<Record<string, unknown>>((resolvePromise, rejectPromise) => {
      const child = spawn(process.execPath, [resolve(STUDY_DIR, 'mcp-server.mjs')], {
        env: { ...process.env, ORRERY_SERVER_URL: baseUrl, ORRERY_AUTH_TOKEN: authToken },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let buf = '';
      const timer = setTimeout(() => {
        child.kill();
        rejectPromise(new Error('MCP resource timeout'));
      }, 5000);
      child.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        const nl = buf.indexOf('\n');
        if (nl >= 0) {
          clearTimeout(timer);
          child.kill();
          resolvePromise(JSON.parse(buf.slice(0, nl)) as Record<string, unknown>);
        }
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'resources/read', params: { uri: 'orrery://proposals/active' } })}\n`,
      );
    });
    const mcpResourceText = JSON.stringify(mcpPropResource);
    expect(mcpResourceText).not.toContain(secretToken);
    expect(mcpResourceText).not.toContain('.env.production');

    // (f) SourceExcerptProvider out-of-range returns lines: [] & enclosingSymbol: null (never snaps to totalLines!)
    const fakeRev = 'abcdef123456';
    const provider = new SourceExcerptProvider('/nonexistent', histSnap);
    provider.fileCache.set(`${fakeRev}:core/engine/src/commit.rs`, ['fn one() {', '  1', '}']);
    const oor = provider.getExcerpt('core/engine/src/commit.rs', 999, fakeRev, undefined, histSnap);
    expect(oor.ok).toBe(true);
    expect(oor.excerpt?.outOfRange).toBe(true);
    expect(oor.excerpt?.lines).toEqual([]);
    expect(oor.excerpt?.enclosingSymbol).toBeNull();

    // Defect (b) closed: default server loads OWNED-REPOSITORIES.md fail-closed (ontological refused 403 absent consent!)
    const defaultOwnedSrv = await createConsolidatedOrreryDaemon({ authToken: 'owned-check-tok' });
    try {
      const dPort = defaultOwnedSrv.daemon.port;
      const authInfo = (await (
        await fetch(`http://127.0.0.1:${dPort}/api/authority`, {
          headers: { Authorization: 'Bearer owned-check-tok' },
        })
      ).json()) as { ownedRepositories: string[] };
      expect(authInfo.ownedRepositories).toContain('butlers');
      expect(authInfo.ownedRepositories).toContain('syzygy');
      expect(authInfo.ownedRepositories).not.toContain('ontological');

      const unownedOntological = await fetch(`http://127.0.0.1:${dPort}/api/proposals`, {
        method: 'POST',
        headers: { Authorization: 'Bearer owned-check-tok', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'prop-ontological-unowned',
          title: 'Ontological Unowned Write Attempt',
          items: [{ kind: 'new-file', path: 'core/engine/src/blocked.rs', statusTag: 'proposed', estimatedLines: 40 }],
          persist: {
            targetRepoId: 'ontological',
            storageScope: 'governed-map',
            adoptionRef: 'A-545',
          },
        }),
      });
      expect(unownedOntological.status).toBe(403);
      expect(((await unownedOntological.json()) as { code: string }).code).toBe('sec4-unowned-repo-refused');
    } finally {
      await defaultOwnedSrv.close();
    }

    // (h) Live server partial-repo observability: POST /api/snapshots with 40% mapped repo succeeds (201, NEVER 422)!
    const partialSrv = await createConsolidatedOrreryDaemon({ authToken: 'partial-tok' });
    try {
      const pPort = partialSrv.daemon.port;
      const partialRes = await fetch(`http://127.0.0.1:${pPort}/api/snapshots`, {
        method: 'POST',
        headers: { Authorization: 'Bearer partial-tok', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshot: {
            schemaVersion: 'map-snapshot/1.0',
            projectId: 'partial-repo',
            projectName: 'Partial Repo',
            selfObservation: false,
            evaluation: {
              snapshotRevision: 'partial001',
              capturedAt: '2026-12-15T00:00:00Z',
              asOfInstant: '2026-12-15T00:00:00Z',
              sourceLabel: 'partial-test',
              freshness: 'fresh',
            },
            capabilities: [{ id: 'cap-a', name: 'Cap A' }],
            files: [
              { id: 'f1', path: 'src/a.ts', resourceKind: 'code', language: 'ts', lineCount: 10, sizeBytes: 100, commitCount: 1, lastCommitDaysAgo: 1, hasPairedTest: false, testFileCount: 0, imports: [], capabilityIds: ['cap-a'] },
              { id: 'f2', path: 'src/b.ts', resourceKind: 'code', language: 'ts', lineCount: 10, sizeBytes: 100, commitCount: 1, lastCommitDaysAgo: 1, hasPairedTest: false, testFileCount: 0, imports: [], capabilityIds: [] },
              { id: 'f3', path: 'src/c.ts', resourceKind: 'code', language: 'ts', lineCount: 10, sizeBytes: 100, commitCount: 1, lastCommitDaysAgo: 1, hasPairedTest: false, testFileCount: 0, imports: [], capabilityIds: [] },
            ],
            secretExclusions: { sealedZoneCount: 0, minimumAggregationThreshold: 3, suppressedBelowThreshold: false, excludedPathDigests: [] },
          },
        }),
      });
      expect(partialRes.status).toBe(201);
      const partialJson = (await partialRes.json()) as { coverage: { coverageRatio: number }; tabularRows: unknown[] };
      expect(partialJson.coverage.coverageRatio).toBeCloseTo(1 / 3, 2);
      expect(Array.isArray(partialJson.tabularRows)).toBe(true);
    } finally {
      await partialSrv.close();
    }
  });
});
