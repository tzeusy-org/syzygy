import { spawn } from 'node:child_process';
import type { Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { OrrerySnapshot } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STUDY_DIR = resolve(__dirname, '../../../apps/orrery-study');

interface StudyServer extends Server {
  authToken: string;
  browserCsrfToken: string;
}

describe('REQ-orrery-map-surface-010/011/012 live HTTP & MCP server boundary integration', () => {
  let server: StudyServer;
  let baseUrl: string;
  let authToken: string;
  let csrfToken: string;

  const authed = (path: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${authToken}`,
        ...(init.headers as Record<string, string> | undefined),
      },
    });

  beforeAll(async () => {
    const serverMod = (await import(pathToFileURL(resolve(STUDY_DIR, 'server.mjs')).href)) as {
      createOrreryStudyServer: (opts?: Record<string, unknown>) => StudyServer;
    };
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
    server = serverMod.createOrreryStudyServer({
      declaredProviders: [
        { id: 'anthropic-main', label: 'Anthropic', declaredBy: 'decisions/EGRESS.md', allowedOrigin: 'https://api.anthropic.com' },
      ],
      ownedRepositories: ['ontological'],
      historicalSnapshots: [histSnap],
    });
    await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
    authToken = server.authToken;
    csrfToken = server.browserCsrfToken;
  });

  afterAll(async () => {
    await new Promise<void>((res) => server.close(() => res()));
  });

  it('REQ-orrery-map-surface-010: enforces SEC-1/SEC-2 HTTP auth, historical snapshot resolution without HEAD fallback, and MCP auth', async () => {
    // Unauthenticated machine read & missing-Origin mutating POST fail closed (401)
    expect((await fetch(`${baseUrl}/api/resolve?ref=core/engine/src/commit.rs:10`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/stories`, { method: 'POST', body: '{}' })).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/timelapse`)).status).toBe(401);

    // Cross-origin fails closed (403); same-origin browser + CSRF succeeds
    expect((await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://attacker.example' } })).status).toBe(403);
    const browserOk = await fetch(`${baseUrl}/api/stories/shorthand`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        'X-Orrery-Csrf': csrfToken,
        'Content-Type': 'text/plain',
      },
      body: 'core/engine/src/commit.rs:10 # browser step',
    });
    expect(browserOk.status).toBe(201);

    // Historical evaluation resolution refuses line 382 (> 150 lines in hist00012345 even though valid on HEAD!)
    const histRes = (await (await authed('/api/resolve?ref=core/engine/src/commit.rs:382&rev=hist00012345')).json()) as {
      snapshotRevision: string;
      resolution: { status: string; lineCount: number };
    };
    expect(histRes.snapshotRevision).toBe('hist00012345');
    expect(histRes.resolution.status).toBe('unresolved-line-out-of-range');
    expect(histRes.resolution.lineCount).toBe(150);

    // Unknown revision returns 404 (never falls back to HEAD)
    expect((await authed('/api/resolve?ref=core/engine/src/commit.rs:10&rev=deadbeef9999')).status).toBe(404);

    // SEC-2 undeclared provider refused with 403 & unconsented-source-or-provider
    const badProv = await authed('/api/stories/shorthand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'S', text: 'core/engine/src/commit.rs:10', providerId: 'undeclared-llm' }),
    });
    expect(badProv.status).toBe(403);
    const badProvBody = (await badProv.json()) as { unknownReason: string };
    expect(badProvBody.unknownReason).toBe('unconsented-source-or-provider');

    // Unauthenticated MCP child process fails closed (isError: true, 401)
    const callMcpOnce = (token?: string) =>
      new Promise<Record<string, unknown>>((resolvePromise, rejectPromise) => {
        const child = spawn(process.execPath, [resolve(STUDY_DIR, 'mcp-server.mjs')], {
          env: {
            ...process.env,
            ORRERY_SERVER_URL: baseUrl,
            ORRERY_AUTH_TOKEN: token ?? '',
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
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'orrery_resolve_ref', arguments: { ref: 'core/engine/src/commit.rs:10' } } })}\n`,
        );
      });

    const unauthMcp = await callMcpOnce('');
    expect((unauthMcp.result as { isError?: boolean }).isError).toBe(true);
    const authedMcp = await callMcpOnce(authToken);
    expect((authedMcp.result as { isError?: boolean }).isError).toBeUndefined();
  });

  it('REQ-orrery-map-surface-011 & REQ-orrery-map-surface-012: enforces partial-repo observability, VIS-4 bar gate, SEC-4 persistence & proposal exclusivity compose', async () => {
    // ad-hoc-per-commit refused (400)
    const adHocRes = await authed('/api/classifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'adhoc-bad',
        kind: 'ad-hoc-per-commit',
        rules: [{ id: 'r1', pathPrefix: 'core/', capabilityIds: ['graph-commit'] }],
      }),
    });
    expect(adHocRes.status).toBe(400);

    // VIS-4 coverage bar gate: unadopted update refused (403); adopted update succeeds (200)
    const unadoptedBar = await authed('/api/settings/classification-bar', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ minBar: 0.7 }),
    });
    expect(unadoptedBar.status).toBe(403);
    const adoptedBar = await authed('/api/settings/classification-bar', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ minBar: 0.9, adoptionRef: 'A-522' }),
    });
    expect(adoptedBar.status).toBe(200);

    // SEC-4 unowned-repo refusal & atomic conflict refusal on proposal persistence
    const unownedPersist = await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-sec4-1',
        title: 'Plan 1',
        exclusivityGroup: 'grp-x',
        items: [{ kind: 'new-file', path: 'core/engine/src/new_a.rs', statusTag: 'proposed', estimatedLines: 100 }],
        persist: {
          targetRepoId: 'external-unowned',
          storageScope: 'governed-map',
          adoptionRef: 'A-522',
        },
      }),
    });
    expect(unownedPersist.status).toBe(403);

    // Owned repo governed persist succeeds first time, then conflicts (409) without expectedExistingDigest!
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
          adoptionRef: 'A-522',
        },
      }),
    });
    expect(p1.status).toBe(201);

    const overwriteConflict = await authed('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'prop-grp-1',
        title: 'Exclusivity Option 1 Updated',
        exclusivityGroup: 'grp-x',
        items: [{ kind: 'new-file', path: 'core/engine/src/new_a.rs', statusTag: 'proposed', estimatedLines: 140 }],
        persist: {
          targetRepoId: 'ontological',
          targetPath: '.syzygy/map/proposals/prop-grp-1.json',
          storageScope: 'governed-map',
          adoptionRef: 'A-522',
        },
      }),
    });
    expect(overwriteConflict.status).toBe(409);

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

    // Exclusivity group collision returns 409 incompatible-scenario!
    const composeCollision = await authed('/api/proposals/compose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proposalIds: ['prop-grp-1', 'prop-grp-2'] }),
    });
    expect(composeCollision.status).toBe(409);
    const composeBody = (await composeCollision.json()) as { errorCode: string; candidateFutures: unknown[] };
    expect(composeBody.errorCode).toBe('incompatible-scenario');
    expect(composeBody.candidateFutures).toHaveLength(2);
  });
});
