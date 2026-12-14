import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STUDY_DIR = resolve(__dirname, '../../../apps/orrery-study');

interface StudyServer extends Server {
  authToken: string;
  bootstrapToken: string;
}

describe('REQ-orrery-map-surface-013 & REQ-orrery-map-surface-014 live HTTP & MCP history, A -> B diff, and declared narrowing integration', () => {
  let server: StudyServer;
  let baseUrl: string;
  let authToken: string;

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
    server = serverMod.createOrreryStudyServer({
      ownedRepositories: ['ontological'],
    });
    await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
    authToken = server.authToken;
  });

  afterAll(async () => {
    await new Promise<void>((res) => server.close(() => res()));
  });

  it('REQ-orrery-map-surface-013: enforces SEC-1 on history/diff endpoints, zero per-commit secret presence oracle, strict int validation, changedOnly filtering, historical context & external forge provenance over HTTP & MCP', async () => {
    // SEC-5 / RFC9-29: generated timelapse JSON has ZERO per-commit sub-threshold secret presence oracle!
    const tlRawText = readFileSync(resolve(STUDY_DIR, 'snapshots/ontological-timelapse.json'), 'utf8');
    expect(tlRawText).not.toContain('"sealedSecretPresent"');

    // Unauthenticated & cross-origin history/diff requests fail closed (SEC-1)
    expect((await fetch(`${baseUrl}/api/timelapse`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/timelapse/diff?a=1&b=10`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/timelapse/provenance?rev=10`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/timelapse`, { headers: { Origin: 'https://evil.example' } })).status).toBe(403);

    // Authenticated full range returns 692 commits with zero silent downsampling
    const fullRes = (await (await authed('/api/timelapse')).json()) as {
      schemaVersion: string;
      totalCommits: number;
      declaredScope: { mode: string; stride: number; omittedCommitCount: number; silentDownsampling: boolean };
    };
    expect(fullRes.schemaVersion).toBe('map-timelapse/2.0');
    expect(fullRes.totalCommits).toBe(692);
    expect(fullRes.declaredScope).toMatchObject({
      mode: 'full-range',
      stride: 1,
      omittedCommitCount: 0,
      silentDownsampling: false,
    });

    // Declared stride & changedOnly narrowing return explicit RFC6-16 envelopes; malformed integers & invalid bounds fail closed (400)
    const strideRes = (await (await authed('/api/timelapse?fromCommit=100&toCommit=200&stride=5')).json()) as {
      declaredScope: { mode: string; stride: number; selectedCommitIndices: number[]; silentDownsampling: boolean };
      selectedFrames: Array<{ commitNumber: number; provenance: { epistemicLabel: string; scenarioContext: string } }>;
    };
    expect(strideRes.declaredScope.mode).toBe('declared-commit-stride');
    expect(strideRes.declaredScope.stride).toBe(5);
    expect(strideRes.declaredScope.silentDownsampling).toBe(false);
    expect(strideRes.selectedFrames.length).toBe(strideRes.declaredScope.selectedCommitIndices.length);
    expect(strideRes.selectedFrames[0]!.provenance.epistemicLabel).toBe('observed');
    expect(strideRes.selectedFrames[0]!.provenance.scenarioContext).toBe('historical');

    const changedOnlyRes = (await (await authed('/api/timelapse?changedOnly=true')).json()) as {
      declaredScope: { mode: string; omittedCommitCount: number; selectedCommitIndices: number[] };
      selectedFrames: unknown[];
    };
    expect(changedOnlyRes.declaredScope.mode).toBe('diff-changed-only-focus');
    expect(changedOnlyRes.declaredScope.omittedCommitCount).toBeGreaterThan(0);
    expect(changedOnlyRes.selectedFrames.length).toBe(changedOnlyRes.declaredScope.selectedCommitIndices.length);

    expect((await authed('/api/timelapse?fromCommit=500&toCommit=100')).status).toBe(400);
    expect((await authed('/api/timelapse?stride=5abc')).status).toBe(400);

    // Retention window 0d expires old commit cleanly (VIS-6(b) drawer access still permitted, Unknown missing-evidence); negative returns 400
    const expiredProv = (await (await authed('/api/timelapse/provenance?rev=10&retentionDays=0')).json()) as {
      drawerAccess: { drawerAccessPermitted: boolean; scenarioContext: string; retentionStatus: string; unknownReason: string };
    };
    expect(expiredProv.drawerAccess).toMatchObject({
      drawerAccessPermitted: true,
      scenarioContext: 'historical',
      retentionStatus: 'expired-retained-metadata-only',
      unknownReason: 'missing-evidence',
    });
    expect((await authed('/api/timelapse/provenance?rev=10&retentionDays=-1')).status).toBe(400);

    // Live A -> B diff endpoint uses closed RFC6-24 context 'historical', range-scoped baseline guarantees, tabularRows & external forge links
    const diffRes = (await (await authed('/api/timelapse/diff?a=190&b=328&view=home-capability')).json()) as {
      ok: boolean;
      historicalBaseline: { altersGovernedHomeBaseline: boolean; altersSingleSnapshotRecord: boolean; altersHomeLayoutVersion: boolean };
      diff: {
        scenarioContext: string;
        freshness: string;
        stats: { added: number; grew: number; shrunk: number; deleted: number };
        tabularRows: unknown[];
        visualAntiConflation: { distinctFromSpeculativeWireframe: boolean; distinctFromExecutionScaffolding: boolean };
      };
      provenanceB: { commitLink: { kind: string } | null; compareLink: { kind: string; unreachabilityNeverFalsifiesGraph: boolean } | null };
      drawerAccessA: { drawerAccessPermitted: boolean; authorityBasis: string; scenarioContext: string };
    };
    expect(diffRes.ok).toBe(true);
    expect(diffRes.historicalBaseline).toMatchObject({
      altersGovernedHomeBaseline: false,
      altersSingleSnapshotRecord: false,
      altersHomeLayoutVersion: false,
    });
    expect(diffRes.diff.scenarioContext).toBe('historical');
    expect(diffRes.diff.freshness).toBe('superseded');
    expect(diffRes.diff.tabularRows.length).toBeGreaterThan(0);
    expect(diffRes.diff.visualAntiConflation).toMatchObject({
      distinctFromSpeculativeWireframe: true,
      distinctFromExecutionScaffolding: true,
    });
    expect(diffRes.provenanceB.compareLink).toMatchObject({
      kind: 'external-forge-url',
      unreachabilityNeverFalsifiesGraph: true,
    });
    expect(diffRes.drawerAccessA).toMatchObject({
      drawerAccessPermitted: true,
      authorityBasis: 'VIS-6(b)',
      scenarioContext: 'historical',
    });

    // MCP tool orrery_get_timelapse_diff mirrors HTTP diff identically
    const mcpDiff = await new Promise<Record<string, unknown>>((resolvePromise, rejectPromise) => {
      const child = spawn(process.execPath, [resolve(STUDY_DIR, 'mcp-server.mjs')], {
        env: { ...process.env, ORRERY_SERVER_URL: baseUrl, ORRERY_AUTH_TOKEN: authToken },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let buf = '';
      const timer = setTimeout(() => {
        child.kill();
        rejectPromise(new Error('MCP diff timeout'));
      }, 6000);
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
        `${JSON.stringify({ jsonrpc: '2.0', id: 42, method: 'tools/call', params: { name: 'orrery_get_timelapse_diff', arguments: { a: '190', b: '328', view: 'home-capability' } } })}\n`,
      );
    });
    expect((mcpDiff.result as { isError?: boolean }).isError).toBeUndefined();
    const mcpDiffPayload = JSON.parse(
      ((mcpDiff.result as { content: Array<{ text: string }> }).content[0]!).text,
    ) as { diff: { stats: unknown; scenarioContext: string } };
    expect(mcpDiffPayload.diff.stats).toEqual(diffRes.diff.stats);
    expect(mcpDiffPayload.diff.scenarioContext).toBe('historical');
  });

  it('REQ-orrery-map-surface-014: enforces closed RFC9-49 narrowing catalog, recomputed aggregates, strict int params & carrier-strip refusal on /api/views/:viewId', async () => {
    const okNarrow = await authed('/api/views/lines-of-code?narrowingKind=top-k-ranked-parcels-with-remainder-aggregate&topK=10');
    expect(okNarrow.status).toBe(200);
    const okNarrowJson = (await okNarrow.json()) as {
      buildings: unknown[];
      aggregates: { totalBuildings: number };
      declaredNarrowing: { narrowingKind: string; deviceImprovised: boolean; preservesEpistemicCarriers: boolean };
      remainderAggregate: { count: number; byFreshness: Record<string, number> } | null;
    };
    expect(okNarrowJson.buildings).toHaveLength(10);
    expect(okNarrowJson.aggregates.totalBuildings).toBe(10);
    expect(okNarrowJson.declaredNarrowing).toMatchObject({
      narrowingKind: 'top-k-ranked-parcels-with-remainder-aggregate',
      deviceImprovised: false,
      preservesEpistemicCarriers: true,
    });
    expect(okNarrowJson.remainderAggregate?.count).toBeGreaterThan(0);

    // Undeclared narrowing kind, device-improvised, carrier-strip, silent downsampling, malformed topK all fail closed (400)!
    expect((await authed('/api/views/home-capability?narrowingKind=device-auto-lod')).status).toBe(400);
    expect((await authed('/api/views/lines-of-code?narrowingKind=top-k-ranked-parcels-with-remainder-aggregate&topK=10&deviceImprovised=true')).status).toBe(400);
    expect((await authed('/api/views/lines-of-code?narrowingKind=top-k-ranked-parcels-with-remainder-aggregate&topK=10&stripEpistemicCarriers=true')).status).toBe(400);
    expect((await authed('/api/views/lines-of-code?narrowingKind=top-k-ranked-parcels-with-remainder-aggregate&topK=10&silentCommitDownsampling=true')).status).toBe(400);
    expect((await authed('/api/views/lines-of-code?narrowingKind=top-k-ranked-parcels-with-remainder-aggregate&topK=10.9')).status).toBe(400);
  });
});
