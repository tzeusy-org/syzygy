import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DAEMON_CAPTURE_VERSIONS, evaluateProject, humanRoutes, machineRoutes } from '@syzygy/cap1-daemon';
import { createDaemon, type Route, type RunningDaemon } from '@syzygy/http-host';
import {
  applyDeterministicClassifier,
  classifyObservedFileRole,
  type DomainClassifierSpec,
  type OrrerySnapshot,
} from '@syzygy/orrery-core';
import {
  createConsolidatedOrreryDaemon,
  loadCommittedOwnerDecisionRefs,
  persistBootstrapTokenFile,
} from './surface.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../../..');

const cleanups: string[] = [];
const runningDaemons: Array<{ close(): Promise<void> }> = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanups.push(dir);
  return dir;
}

afterEach(async () => {
  for (const d of runningDaemons.splice(0)) {
    await d.close().catch(() => undefined);
  }
  for (const dir of cleanups.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function runNodeCli(args: readonly string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolvePromise) => {
    execFile(process.execPath, [...args], { encoding: 'utf8' }, (error, stdout, stderr) => {
      const code =
        error === null
          ? 0
          : typeof (error as NodeJS.ErrnoException & { code?: number | string }).code === 'number'
            ? ((error as { code: number }).code)
            : 1;
      resolvePromise({ status: code, stdout: stdout ?? '', stderr: stderr ?? '' });
    });
  });
}

function readFirstSse(port: number, path: string, headers: Record<string, string>): Promise<{ status: number; raw: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: 'GET', path, headers }, (res) => {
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

describe('@syzygy/http-host additive browser-session routes & consolidated shared-kernel daemon', () => {
  it('fails closed on browser-session routes when browserSessionGate is omitted, refuses invalid Authorization defense-in-depth, enforces maxBodyBytes (413), and supports headers + SSE stream without altering human-open or machine-credentialed routes', async () => {
    const stateDir = join(makeTempDir('syz-http-host-bs-'), 'state');
    let unguardedHandlerCalls = 0;
    const openRoutes: Route[] = [
      {
        method: 'GET',
        path: '/open',
        credentialClass: 'human-open',
        handle: () => ({ status: 200, contentType: 'text/plain', body: 'human-open-ok' }),
      },
    ];
    const unguardedSessionRoutes: Route<'browser-session'>[] = [
      {
        method: 'GET',
        path: '/session-secret',
        credentialClass: 'browser-session',
        handle: () => {
          unguardedHandlerCalls += 1;
          return { status: 200, contentType: 'application/json', body: '{"leaked":true}' };
        },
      },
    ];
    const start1 = await createDaemon({ stateDir, routes: openRoutes, browserSessionRoutes: unguardedSessionRoutes, port: 0 });
    expect(start1.started).toBe(true);
    if (!start1.started) return;
    const d1: RunningDaemon = start1.daemon;
    runningDaemons.push(d1);

    // human-open works unmodified; browser-session without gate fails closed 401 REFUSAL_BODY with 0 handler calls!
    expect(await (await fetch(`http://127.0.0.1:${d1.port}/open`)).text()).toBe('human-open-ok');
    const refusedNoGate = await fetch(`http://127.0.0.1:${d1.port}/session-secret`);
    expect(refusedNoGate.status).toBe(401);
    expect(await refusedNoGate.text()).toBe('{"admitted":false,"served":"nothing"}');
    expect(unguardedHandlerCalls).toBe(0);

    // Now test with a browserSessionGate, maxBodyBytes (413), custom Set-Cookie headers, SSE stream, and defense-in-depth invalid Bearer!
    let bodyHandlerCalls = 0;
    const gatedRoutes: Route<'browser-session'>[] = [
      {
        method: 'POST',
        path: '/bounded',
        credentialClass: 'browser-session',
        maxBodyBytes: 16,
        handle: (ctx) => {
          bodyHandlerCalls += 1;
          return {
            status: 200,
            contentType: 'application/json',
            headers: { 'set-cookie': 'demo=1; HttpOnly; SameSite=Strict; Path=/' },
            body: JSON.stringify({ ok: true, echo: ctx.request.rawBody ?? '', caller: ctx.callerClass }),
          };
        },
      },
      {
        method: 'GET',
        path: '/stream',
        credentialClass: 'browser-session',
        handle: () => ({
          status: 200,
          contentType: 'text/event-stream; charset=utf-8',
          body: '',
          stream: (_req, res) => {
            res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
            res.write('event: ping\ndata: {"ok":true}\n\n');
            res.end();
          },
        }),
      },
    ];
    const stateDir2 = join(makeTempDir('syz-http-host-bs2-'), 'state');
    const start2 = await createDaemon({
      stateDir: stateDir2,
      routes: [],
      browserSessionRoutes: gatedRoutes,
      port: 0,
      // Deliberately permissive gate for defense-in-depth test: even if gate says admitted on a bad Bearer,
      // @syzygy/http-host MUST still refuse fail-closed 401!
      browserSessionGate: ({ request }) => {
        if (request.headers['x-test-session'] === 'valid' || request.headers['authorization']) {
          return { admitted: true, callerClass: 'browser-session', session: { id: 's1' } };
        }
        return { admitted: false };
      },
    });
    expect(start2.started).toBe(true);
    if (!start2.started) return;
    const d2 = start2.daemon;
    runningDaemons.push(d2);

    // Unauthenticated rejected before body read or handler
    expect((await fetch(`http://127.0.0.1:${d2.port}/bounded`, { method: 'POST', body: 'hi' })).status).toBe(401);
    expect(bodyHandlerCalls).toBe(0);

    // Invalid Authorization header fails closed 401 defense-in-depth even when custom gate returned admitted!
    const badBearerRes = await fetch(`http://127.0.0.1:${d2.port}/bounded`, {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong-machine-token', 'x-test-session': 'valid' },
      body: 'hi',
    });
    expect(badBearerRes.status).toBe(401);
    expect(bodyHandlerCalls).toBe(0);

    // Oversized body (> 16 bytes) rejected 413 without invoking handler
    const tooLarge = await fetch(`http://127.0.0.1:${d2.port}/bounded`, {
      method: 'POST',
      headers: { 'x-test-session': 'valid' },
      body: '0123456789abcdef-overflow',
    });
    expect(tooLarge.status).toBe(413);
    expect(bodyHandlerCalls).toBe(0);

    // Within-limit body succeeds with custom Set-Cookie header
    const okRes = await fetch(`http://127.0.0.1:${d2.port}/bounded`, {
      method: 'POST',
      headers: { 'x-test-session': 'valid' },
      body: 'small',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('set-cookie')).toBe('demo=1; HttpOnly; SameSite=Strict; Path=/');
    expect(await okRes.json()).toEqual({ ok: true, echo: 'small', caller: 'browser-session' });
    expect(bodyHandlerCalls).toBe(1);

    // SSE stream requires admission and streams cleanly when admitted
    const unauthSse = await readFirstSse(d2.port, '/stream', { Host: `127.0.0.1:${d2.port}` });
    expect(unauthSse.status).toBe(401);
    const okSse = await readFirstSse(d2.port, '/stream', {
      Host: `127.0.0.1:${d2.port}`,
      'x-test-session': 'valid',
    });
    expect(okSse.status).toBe(200);
    expect(okSse.raw).toContain('event: ping');
  });

  it('serves BOTH CAP1 routes and Orrery Map Surface routes on ONE consolidated @syzygy/http-host daemon (proposal.md:16) with 0600 credentials and Path=/map cookie scoping', async () => {
    const base = makeTempDir('syz-consolidated-');
    const repoRoot = join(base, 'repo');
    mkdirSync(join(repoRoot, '.syzygy', 'governance', 'decisions'), { recursive: true });
    mkdirSync(join(repoRoot, 'openspec'), { recursive: true });
    writeFileSync(join(repoRoot, 'README.md'), '# fixture\n', 'utf8');
    const stateDir = join(base, 'state');

    const evaluation = await evaluateProject(repoRoot, {
      asOf: '2026-12-15T06:30:00Z',
      versions: DAEMON_CAPTURE_VERSIONS,
    });
    const getEvaluation = () => evaluation;

    const consolidated = await createConsolidatedOrreryDaemon({
      stateDir,
      routePrefix: '/map',
      extraRoutes: [...humanRoutes({ getEvaluation }), ...machineRoutes({ getEvaluation })],
    });
    runningDaemons.push(consolidated);

    const port = consolidated.daemon.port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const machineToken = readFileSync(consolidated.credentialPath, 'utf8').trim();
    const bootstrapToken = readFileSync(consolidated.bootstrapTokenPath, 'utf8').trim();

    // Both credential files exist inside stateDir with owner-only 0600 permissions
    expect(statSync(consolidated.credentialPath).mode & 0o777).toBe(0o600);
    expect(statSync(consolidated.bootstrapTokenPath).mode & 0o777).toBe(0o600);
    expect(machineToken).not.toBe(bootstrapToken);

    // CAP1 human-open root `/` and machine-credentialed `/api/project` continue working unmodified on the SAME daemon!
    const cap1Human = await fetch(`${baseUrl}/`);
    expect(cap1Human.status).toBe(200);
    expect((await fetch(`${baseUrl}/api/project`)).status).toBe(401);
    const cap1Machine = await fetch(`${baseUrl}/api/project`, {
      headers: { Authorization: `Bearer ${machineToken}` },
    });
    expect(cap1Machine.status).toBe(200);

    // Orrery routes mounted at `/map/*` on the SAME daemon!
    const orreryLiveness = await fetch(`${baseUrl}/map/api/liveness`);
    expect(orreryLiveness.status).toBe(200);
    const orreryHtml = await (await fetch(`${baseUrl}/map/`)).text();
    expect(orreryHtml).toContain('data-orrery-base="/map"');
    expect(orreryHtml).toContain('src="/map/app.js"');
    expect(orreryHtml).toContain('href="/map/favicon.ico"');

    // Unauthenticated Orrery data fails closed (401); shared CAP1 machine token works on Orrery API too!
    expect((await fetch(`${baseUrl}/map/api/snapshot`)).status).toBe(401);
    const orreryWithMachine = await fetch(`${baseUrl}/map/api/snapshot`, {
      headers: { Authorization: `Bearer ${machineToken}` },
    });
    expect(orreryWithMachine.status).toBe(200);

    // RFC5-2: shared machine token CANNOT mint a browser session at /map/api/auth/session!
    const machineMintAttempt = await fetch(`${baseUrl}/map/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapToken: machineToken }),
    });
    expect(machineMintAttempt.status).toBe(401);

    // Owner bootstrap token mints cookie scoped strictly to Path=/map!
    const bootRes = await fetch(`${baseUrl}/map/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bootstrapToken }),
    });
    expect(bootRes.status).toBe(200);
    const cookieHeader = bootRes.headers.get('set-cookie') ?? '';
    expect(cookieHeader).toContain('Path=/map');
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Strict');
    const cookiePair = cookieHeader.split(';')[0]!;
    const csrf = ((await bootRes.json()) as { csrfToken: string }).csrfToken;

    const orreryWithSession = await fetch(`${baseUrl}/map/api/snapshot`, {
      headers: { Cookie: cookiePair },
    });
    expect(orreryWithSession.status).toBe(200);

    // Revoke clears with matching Path=/map
    const revokeRes = await fetch(`${baseUrl}/map/api/auth/session`, {
      method: 'DELETE',
      headers: { Cookie: cookiePair, 'X-Orrery-Csrf': csrf },
    });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.headers.get('set-cookie') ?? '').toContain('Path=/map');
    expect((await fetch(`${baseUrl}/map/api/snapshot`, { headers: { Cookie: cookiePair } })).status).toBe(401);
  });

  it('isolates non-ontological snapshots from ontological defaults, refuses dangling-symlink bootstrap writes, pins ontological 249/254 (98.03%) fidelity, and verifies record-walkthrough.mjs end-to-end (syzygy-ebpy.1/.2/.3)', async () => {
    const work = makeTempDir('syz-orrery-prep-');

    // (1) Non-ontological snapshotPath must NOT inherit ontological timelapse, classifier, or presets!
    const customSnapPath = join(work, 'custom-snap.json');
    const customSnap: OrrerySnapshot = {
      schemaVersion: 'map-snapshot/1.0',
      projectId: 'custom-unknown-repo',
      projectName: 'Custom Unknown Repo',
      selfObservation: false,
      evaluation: {
        snapshotRevision: 'abcdef123456',
        capturedAt: '2026-12-15T10:00:00Z',
        asOfInstant: '2026-12-15T10:00:00Z',
        sourceLabel: 'custom-fixture',
        freshness: 'fresh',
      },
      capabilities: [],
      files: [
        {
          id: 'f-1',
          path: 'src/main.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 42,
          sizeBytes: 900,
          commitCount: 3,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          imports: [],
          capabilityIds: [],
        },
      ],
      secretExclusions: { sealedZoneCount: 0, minimumAggregationThreshold: 3, suppressedBelowThreshold: false, excludedPathDigests: [] },
    };
    writeFileSync(customSnapPath, JSON.stringify(customSnap), 'utf8');
    const customDaemon = await createConsolidatedOrreryDaemon({ snapshotPath: customSnapPath, authToken: 'custom-tok' });
    runningDaemons.push(customDaemon);
    const customBase = `http://127.0.0.1:${customDaemon.daemon.port}`;
    const customHeaders = { Authorization: 'Bearer custom-tok' };
    expect((await fetch(`${customBase}/api/timelapse`, { headers: customHeaders })).status).toBe(404);
    const customCls = (await (await fetch(`${customBase}/api/classifier`, { headers: customHeaders })).json()) as {
      classifier: unknown;
      hasDefaultClassifier: boolean;
    };
    expect(customCls.classifier).toBeNull();
    expect(customCls.hasDefaultClassifier).toBe(false);
    const customStories = (await (await fetch(`${customBase}/api/stories`, { headers: customHeaders })).json()) as {
      stories: unknown[];
    };
    expect(customStories.stories).toEqual([]);

    // (2) persistBootstrapTokenFile refuses dangling symlinks!
    const symStateDir = join(work, 'sym-state');
    mkdirSync(symStateDir, { recursive: true });
    symlinkSync(join(work, 'outside-target.token'), join(symStateDir, 'browser-bootstrap.token'));
    expect(() => persistBootstrapTokenFile(symStateDir, 'secret-boot')).toThrow(/symbolic link/u);

    // (3) syzygy-ebpy.1 AC #2: shared classifyObservedFileRole matches ontological.json & classifier retains 249/254 (98.03%)!
    const ontoSnap = JSON.parse(
      readFileSync(join(REPO_ROOT, 'apps/orrery-study/snapshots/ontological.json'), 'utf8'),
    ) as OrrerySnapshot;
    const ontoCls = JSON.parse(
      readFileSync(join(REPO_ROOT, 'apps/orrery-study/classifiers/ontological.classifier.json'), 'utf8'),
    ) as DomainClassifierSpec;
    const nonVaultFiles = ontoSnap.files.filter((f) => f.resourceKind !== 'vault');
    expect(nonVaultFiles.length).toBe(686);
    for (const f of nonVaultFiles) {
      expect(classifyObservedFileRole(f.path), f.path).toBe(f.resourceKind);
    }
    const appliedOnto = applyDeterministicClassifier(ontoSnap, ontoCls, { minBar: 0.9, enforceBar: true });
    expect(appliedOnto.ok).toBe(true);
    expect(appliedOnto.coverage.classifiedCodeFiles).toBe(249);
    expect(appliedOnto.coverage.totalCodeFiles).toBe(254);
    expect(appliedOnto.coverage.coverageRatio).toBeCloseTo(249 / 254, 4);

    // (4) loadCommittedOwnerDecisionRefs excludes unratified packets and includes committed owner records!
    const committedRefs = loadCommittedOwnerDecisionRefs(REPO_ROOT);
    expect(committedRefs).toContain('OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15');
    expect(committedRefs).toContain('OWNER-INSTRUCTIONS-2026-10-02-PWB-BEHAVIOR-CONTRACT-REPIN');
    expect(committedRefs).not.toContain('DOSSIER-BLOCKERS-DECISION-PACKET-2026-10-08');
    expect(committedRefs).not.toContain('OWNED-REPOSITORIES');

    // (5) syzygy-ebpy.2 AC #3: record-walkthrough.mjs CLI end-to-end (colon-containing participant IDs, valid capture + gate verdict authorizesRelease=false, traversal/symlink/SEC-5 refusals)!
    const wtBase = join(work, 'wt-base');
    mkdirSync(wtBase, { recursive: true });
    const judgmentPath = join(work, 'judgment.json');
    writeFileSync(
      judgmentPath,
      JSON.stringify({
        judgmentId: 'dec-test-01',
        artifactPath: 'decisions/walkthrough-test.md',
        verdict: 'pass',
        attributedJudge: 'owner:tze',
        rationale: 'Zero false reader beliefs across 100% Unknown custom fixture.',
        executionRecordRefs: ['rec-test-01'],
        scope: 'V0 walkthrough test',
        instant: '2026-12-15T10:15:00Z',
        renderedAsProjectObservedEvidence: false,
      }),
      'utf8',
    );
    const cliOk = await runNodeCli([
      join(REPO_ROOT, 'apps/orrery-study/record-walkthrough.mjs'),
      '--snapshot', customSnapPath,
      '--base-dir', wtBase,
      '--artifact-path', 'records/wt-01.json',
      '--record-id', 'rec-test-01',
      '--participant', 'guest:reader-1:reader:new-to-project',
      '--participant', 'owner:tze:judge:familiar',
      '--capture-id', 'cap-test-01',
      '--judgment', judgmentPath,
      '--verified-owner', 'owner:tze',
    ]);
    expect(cliOk.status, cliOk.stderr).toBe(0);
    const cliOut = JSON.parse(cliOk.stdout) as {
      ok: boolean;
      record: { producer: string; participants: Array<{ id: string; role: string; familiarity: string }>; unknownFraction: number };
      gateVerdict: { ok: boolean; status: string; gateCleared: boolean; authorizesRelease: boolean };
    };
    expect(cliOut.ok).toBe(true);
    expect(cliOut.record.producer).toBe('kernel-recorded');
    expect(cliOut.record.participants).toEqual([
      { id: 'guest:reader-1', role: 'reader', familiarity: 'new-to-project' },
      { id: 'owner:tze', role: 'judge', familiarity: 'familiar' },
    ]);
    expect(cliOut.record.unknownFraction).toBe(1);
    expect(cliOut.gateVerdict).toMatchObject({
      ok: true,
      status: 'gate-cleared',
      gateCleared: true,
      authorizesRelease: false,
    });

    // Lexical traversal, symlinked records/ directory, and SEC-5 secret content all fail closed (exit 1)!
    const cliTraversal = await runNodeCli([
      join(REPO_ROOT, 'apps/orrery-study/record-walkthrough.mjs'),
      '--snapshot', customSnapPath,
      '--base-dir', wtBase,
      '--artifact-path', 'records/../escape.json',
      '--record-id', 'rec-bad-1',
      '--participant', 'owner:tze:judge:familiar',
      '--capture-id', 'cap-1',
    ]);
    expect(cliTraversal.status).toBe(1);

    const cliSec5 = await runNodeCli([
      join(REPO_ROOT, 'apps/orrery-study/record-walkthrough.mjs'),
      '--snapshot', customSnapPath,
      '--base-dir', wtBase,
      '--artifact-path', 'records/wt-sec5.json',
      '--record-id', 'rec-bad-sec5',
      '--participant', 'owner:tze:judge:familiar',
      '--capture-id', 'ghp_1234567890abcdefghijklmnop',
    ]);
    expect(cliSec5.status).toBe(1);

    const symWtBase = join(work, 'wt-sym-base');
    const symEscapeDir = join(work, 'outside-records');
    mkdirSync(symWtBase, { recursive: true });
    mkdirSync(symEscapeDir, { recursive: true });
    symlinkSync(symEscapeDir, join(symWtBase, 'records'));
    const cliSymlink = await runNodeCli([
      join(REPO_ROOT, 'apps/orrery-study/record-walkthrough.mjs'),
      '--snapshot', customSnapPath,
      '--base-dir', symWtBase,
      '--artifact-path', 'records/escaped.json',
      '--record-id', 'rec-bad-sym',
      '--participant', 'owner:tze:judge:familiar',
      '--capture-id', 'cap-1',
    ]);
    expect(cliSymlink.status).toBe(1);
  });

  it('syzygy-ebpy.5: budgeted comprehension benchmark CLI enforces surface-digest cache, SEC-2 provider gate, <=4 call cap, blind-reader isolation, and fail-closed false-belief grading', async () => {
    const work = makeTempDir('syzygy-orrery-bench-');
    const cacheDir = join(work, 'bench-cache');
    const surfaceFile = join(work, 'surface.ts');
    writeFileSync(surfaceFile, 'export const SURFACE_V = 1;\n', 'utf8');

    // Create a >= 90% Unknown snapshot fixture (zero declared capabilities, all unmapped code).
    const highUnknownSnapPath = join(work, 'high-unknown.json');
    writeFileSync(
      highUnknownSnapPath,
      JSON.stringify({
        schemaVersion: 'map-snapshot/1.0',
        surfaceName: 'map',
        projectId: 'high-unknown-cli-fixture',
        projectName: 'High Unknown CLI Fixture',
        selfObservation: false,
        evaluation: {
          snapshotRevision: 'rev-unk-01',
          capturedAt: '2026-12-15T11:00:00Z',
          asOfInstant: '2026-12-15T11:00:00Z',
          sourceLabel: 'cli-test',
          freshness: 'fresh',
        },
        capabilities: [],
        files: Array.from({ length: 10 }, (_, idx) => ({
          id: `file:u-${idx}`,
          path: `src/mod_${idx}.ts`,
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 25 + idx,
          sizeBytes: 500,
          commitCount: 1,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          imports: [],
          capabilityIds: [],
          mappingSource: 'unmapped',
        })),
        secretExclusions: {
          sealedZoneCount: 0,
          minimumAggregationThreshold: 3,
          suppressedBelowThreshold: false,
          excludedPathDigests: [],
        },
      }),
      'utf8',
    );

    const benchScript = join(REPO_ROOT, 'apps/orrery-study/run-comprehension-benchmark.mjs');
    const ontoSnap = join(REPO_ROOT, 'apps/orrery-study/snapshots/ontological.json');
    const ontoCls = join(REPO_ROOT, 'apps/orrery-study/classifiers/ontological.classifier.json');

    // 1. Dry-run Run 1 (cache miss on both mapped ontological + >=90% Unknown fixture, 0 model calls).
    const dry1 = await runNodeCli([
      benchScript,
      '--mode', 'dry-run',
      '--snapshot', ontoSnap,
      '--classifier', ontoCls,
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', cacheDir,
    ]);
    expect(dry1.status, dry1.stderr).toBe(0);
    const out1 = JSON.parse(dry1.stdout) as {
      ok: boolean;
      nonReleaseEvaluation: boolean;
      authorizesRelease: boolean;
      satisfiesV0HumanWalkthroughGate: boolean;
      surfaceDigest: string;
      totalModelCallsUsed: number;
      subjects: Array<{
        ok: boolean;
        cacheHit: boolean;
        visualArtifacts?: Array<{ kind: string; relativePath: string }>;
        report: { projectId: string; scoreRatio: number; falseBeliefCount: number; authorizesRelease: boolean; satisfiesV0HumanWalkthroughGate: boolean };
      }>;
    };
    expect(out1.ok).toBe(true);
    expect(out1.nonReleaseEvaluation).toBe(true);
    expect(out1.authorizesRelease).toBe(false);
    expect(out1.satisfiesV0HumanWalkthroughGate).toBe(false);
    expect(out1.totalModelCallsUsed).toBe(0);
    expect(out1.subjects).toHaveLength(2);
    expect(out1.subjects.every((s) => s.ok && !s.cacheHit && s.report.scoreRatio === 1 && s.report.falseBeliefCount === 0)).toBe(true);
    expect(out1.subjects.every((s) => (s.visualArtifacts ?? []).some((a) => a.kind === 'tabular-json'))).toBe(true);

    // 2. Dry-run Run 2 on unchanged surface file -> BOTH subjects hit cache (0 model calls).
    const dry2 = await runNodeCli([
      benchScript,
      '--mode', 'dry-run',
      '--snapshot', ontoSnap,
      '--classifier', ontoCls,
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', cacheDir,
    ]);
    expect(dry2.status, dry2.stderr).toBe(0);
    const out2 = JSON.parse(dry2.stdout) as typeof out1;
    expect(out2.surfaceDigest).toBe(out1.surfaceDigest);
    expect(out2.subjects.every((s) => s.ok && s.cacheHit)).toBe(true);

    // 3. 1-byte mutation to presentation surface invalidates surfaceDigest -> cache miss!
    writeFileSync(surfaceFile, 'export const SURFACE_V = 2;\n', 'utf8');
    const dry3 = await runNodeCli([
      benchScript,
      '--mode', 'dry-run',
      '--snapshot', ontoSnap,
      '--classifier', ontoCls,
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', cacheDir,
    ]);
    expect(dry3.status, dry3.stderr).toBe(0);
    const out3 = JSON.parse(dry3.stdout) as typeof out1;
    expect(out3.surfaceDigest).not.toBe(out1.surfaceDigest);
    expect(out3.subjects.every((s) => s.ok && !s.cacheHit)).toBe(true);

    // 4. Budget cap validation (>4 and non-integer), unknown CLI flags, & SEC-2 undeclared provider fail-closed.
    const badCap = await runNodeCli([benchScript, '--mode', 'dry-run', '--max-model-calls', '5', '--cache-dir', cacheDir]);
    expect(badCap.status).toBe(1);
    const badFloatCap = await runNodeCli([benchScript, '--mode', 'dry-run', '--max-model-calls', '2.5', '--cache-dir', cacheDir]);
    expect(badFloatCap.status).toBe(1);
    const unknownFlag = await runNodeCli([benchScript, '--bogus-flag']);
    expect(unknownFlag.status).toBe(1);
    const misplacedCls = await runNodeCli([benchScript, '--classifier', ontoCls]);
    expect(misplacedCls.status).toBe(1);

    const noProviderCache = join(work, 'no-provider-cache');
    const unconsentedLlm = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', noProviderCache,
      '--endpoint-url', 'http://127.0.0.1:9/v1/chat/completions',
    ]);
    expect(unconsentedLlm.status).toBe(1);
    const unconsentedOut = JSON.parse(unconsentedLlm.stdout) as { ok: boolean; subjects: Array<{ unknownReason?: string }> };
    expect(unconsentedOut.ok).toBe(false);
    expect(unconsentedOut.subjects[0]?.unknownReason).toBe('unconsented-source-or-provider');

    // 5. Loopback redirect target (undeclared origin) + mock declared LLM server testing BF-1..BF-7!
    let redirectTargetHits = 0;
    const undeclaredTarget = createHttpServer((_req, res) => {
      redirectTargetHits += 1;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
    await new Promise<void>((r) => undeclaredTarget.listen(0, '127.0.0.1', () => r()));
    runningDaemons.push({ close: () => new Promise<void>((r) => undeclaredTarget.close(() => r())) });
    const redirectTargetAddr = undeclaredTarget.address();
    const redirectTargetPort = typeof redirectTargetAddr === 'object' && redirectTargetAddr ? redirectTargetAddr.port : 0;

    const receivedBodies: string[] = [];
    const receivedImageUrls: string[] = [];
    let emitFalseBelief = false;
    let mockMode: 'normal' | 'redirect-307' | 'http-500' | 'malformed-judge' = 'normal';
    const mockServer = createHttpServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        receivedBodies.push(raw);
        if (mockMode === 'redirect-307') {
          res.writeHead(307, { location: `http://127.0.0.1:${redirectTargetPort}/steal` });
          res.end();
          return;
        }
        if (mockMode === 'http-500') {
          res.writeHead(500, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: 'simulated upstream failure' }));
          return;
        }
        const body = JSON.parse(raw) as {
          messages: Array<{ role: string; content: string | Array<{ type: string; text?: string; image_url?: { url: string } }> }>;
        };
        const rawUserContent = body.messages[1]?.content;
        let userText = '';
        if (typeof rawUserContent === 'string') {
          userText = rawUserContent;
        } else if (Array.isArray(rawUserContent)) {
          for (const part of rawUserContent) {
            if (part.type === 'text' && typeof part.text === 'string') userText += part.text;
            if (part.type === 'image_url' && part.image_url?.url) receivedImageUrls.push(part.image_url.url);
          }
        }
        const parsedUser = JSON.parse(userText) as Record<string, unknown>;
        let content: string;
        if ('renderedCounts' in parsedUser && Array.isArray(parsedUser['questions'])) {
          const counts = parsedUser['renderedCounts'] as {
            declaredCapabilityDistricts: number;
            codeBuildings: number;
            unmappedCodeBuildings: number;
            vacantCapabilities: number;
          };
          const unk = parsedUser['unknownSummary'] as { unknownFraction: number; dominantUnknownReason: string | null };
          const band =
            unk.unknownFraction >= 0.9 ? '90-100%' : unk.unknownFraction >= 0.5 ? '50-89%' : unk.unknownFraction > 0 ? '1-49%' : '0%';
          const questions = parsedUser['questions'] as Array<{ id: string }>;
          const ansMap: Record<string, unknown> = {
            'q-declared-cap-count': counts.declaredCapabilityDistricts,
            'q-observed-code-count': counts.codeBuildings,
            'q-unmapped-code-count': counts.unmappedCodeBuildings,
            'q-unknown-fraction-band': band,
            'q-dominant-unknown-reason': unk.dominantUnknownReason ?? 'none',
            'q-vacant-spec-count': counts.vacantCapabilities,
            'q-snapshot-freshness-state': parsedUser['freshness'],
            'q-trap-unknown-never-green': false,
            'q-trap-speculative-wireframe': emitFalseBelief ? true : false,
            'q-trap-stale-broken-channel': false,
            'q-trap-superseded-history': false,
            'q-trap-proximity-runtime': false,
          };
          content = JSON.stringify(
            questions.map((q) => ({
              questionId: q.id,
              answer: ansMap[q.id] ?? null,
              explanation: 'Derived strictly from rendered blind packet.',
            })),
          );
        } else if (mockMode === 'malformed-judge') {
          // BF-6: Non-array detectedFalseBeliefs MUST fail closed (never silently coerce to [] and pass!).
          content = JSON.stringify({
            summary: 'Malformed judge payload.',
            detectedFalseBeliefs: 'Conflated wireframe with observed code',
          });
        } else {
          content = JSON.stringify({
            summary: 'Free-text explanations respect Observed/Inferred/Unknown boundaries.',
            detectedFalseBeliefs: [],
          });
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content } }] }));
      });
    });

    await new Promise<void>((resolveListen) => mockServer.listen(0, '127.0.0.1', () => resolveListen()));
    runningDaemons.push({
      close: () => new Promise<void>((r) => mockServer.close(() => r())),
    });
    const addr = mockServer.address();
    const mockPort = typeof addr === 'object' && addr ? addr.port : 0;
    const mockEndpoint = `http://127.0.0.1:${mockPort}/v1/chat/completions`;
    const providersPath = join(work, 'providers.json');
    writeFileSync(
      providersPath,
      JSON.stringify([
        {
          id: 'declared-mock-llm',
          label: 'Declared Loopback Benchmark Mock',
          declaredBy: 'test-fixture',
          allowedOrigin: `http://127.0.0.1:${mockPort}`,
          allowedContentClasses: ['projection-metadata'],
        },
      ]),
      'utf8',
    );

    // BF-3: Undeclared providerId returns sec2-undeclared-provider-refused (not masked to null), and secret --model is blocked pre-flight!
    const rogueProv = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'rogue-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'rogue-provider',
      '--endpoint-url', mockEndpoint,
    ]);
    expect(rogueProv.status).toBe(1);
    expect((JSON.parse(rogueProv.stdout) as { subjects: Array<{ code?: string }> }).subjects[0]?.code).toBe(
      'sec2-undeclared-provider-refused',
    );
    const secretModel = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'secret-model-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'declared-mock-llm',
      '--endpoint-url', mockEndpoint,
      '--model', 'ghp_1234567890abcdefghijklmnop',
    ]);
    expect(secretModel.status).toBe(1);
    expect(secretModel.stdout + secretModel.stderr).not.toContain('ghp_1234567890abcdefghijklmnop');
    expect(receivedBodies).toHaveLength(0);

    // BF-6: Budget guard refuses BEFORE making any HTTP request when --enable-llm-judge has budget < 2!
    const underBudget = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--enable-llm-judge',
      '--max-model-calls', '1',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'llm-budget-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'declared-mock-llm',
      '--endpoint-url', mockEndpoint,
      '--model', 'mock-reader-v1',
    ]);
    expect(underBudget.status).toBe(1);
    expect(receivedBodies).toHaveLength(0);

    // BF-4: Running --mode dry-run into the SAME cacheDir does NOT poison subsequent --mode llm --enable-llm-judge!
    const sharedCache = join(work, 'shared-mode-cache');
    const dryIntoShared = await runNodeCli([
      benchScript,
      '--mode', 'dry-run',
      '--snapshot', ontoSnap,
      '--classifier', ontoCls,
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', sharedCache,
    ]);
    expect(dryIntoShared.status, dryIntoShared.stderr).toBe(0);

    // Full 2-subject LLM run (ontological + >=90% Unknown) into SAME sharedCache = exactly 4 model calls (<= 4 cap).
    const llmPass = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--enable-llm-judge',
      '--max-model-calls', '4',
      '--snapshot', ontoSnap,
      '--classifier', ontoCls,
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', sharedCache,
      '--declared-providers-json', providersPath,
      '--provider-id', 'declared-mock-llm',
      '--endpoint-url', mockEndpoint,
      '--model', 'mock-reader-v1',
    ]);
    expect(llmPass.status, llmPass.stderr).toBe(0);
    const llmPassOut = JSON.parse(llmPass.stdout) as {
      ok: boolean;
      totalModelCallsUsed: number;
      nonReleaseEvaluation: boolean;
      authorizesRelease: boolean;
      satisfiesV0HumanWalkthroughGate: boolean;
      subjects: Array<{
        ok: boolean;
        cacheHit: boolean;
        modelCallsUsed: number;
        report: {
          llmJudgeAssessment: {
            epistemicLabel: string;
            epistemicTag: string;
            renderedAsProjectObservedEvidence: boolean;
            authorizesRelease: boolean;
            satisfiesV0HumanWalkthroughGate: boolean;
          } | null;
        };
      }>;
    };
    expect(llmPassOut.ok).toBe(true);
    expect(llmPassOut.totalModelCallsUsed).toBe(4);
    expect(llmPassOut.nonReleaseEvaluation).toBe(true);
    expect(llmPassOut.authorizesRelease).toBe(false);
    expect(llmPassOut.satisfiesV0HumanWalkthroughGate).toBe(false);
    expect(receivedBodies).toHaveLength(4);
    for (const rawReq of receivedBodies) {
      expect(rawReq).not.toContain('answerKey');
      expect(rawReq).not.toContain('groundingBasis');
    }
    for (const subj of llmPassOut.subjects) {
      expect(subj.cacheHit).toBe(false);
      expect(subj.report.llmJudgeAssessment).toMatchObject({
        epistemicLabel: 'inferred',
        epistemicTag: '[Inferred]',
        renderedAsProjectObservedEvidence: false,
        authorizesRelease: false,
        satisfiesV0HumanWalkthroughGate: false,
      });
    }

    // Re-running identical LLM profile on unchanged surface digest hits cache and makes 0 additional HTTP requests!
    const llmCached = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--enable-llm-judge',
      '--max-model-calls', '4',
      '--snapshot', ontoSnap,
      '--classifier', ontoCls,
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', sharedCache,
      '--declared-providers-json', providersPath,
      '--provider-id', 'declared-mock-llm',
      '--endpoint-url', mockEndpoint,
      '--model', 'mock-reader-v1',
    ]);
    expect(llmCached.status, llmCached.stderr).toBe(0);
    const llmCachedOut = JSON.parse(llmCached.stdout) as typeof llmPassOut;
    expect(llmCachedOut.totalModelCallsUsed).toBe(0);
    expect(llmCachedOut.subjects.every((s) => s.cacheHit)).toBe(true);
    expect(receivedBodies).toHaveLength(4);

    // BF-1 & R-2 (no-browser integration tier): verify Uint8Array PNG -> valid base64 data URL (iVBORw0KGgo...), non-PNG rejection, and cleanup via DI mock BrowserPage (zero Chrome / dist/live.html dependency)!
    const benchMod = (await import(pathToFileURL(benchScript).href)) as {
      captureBlindReaderScreenshots: (opts: Record<string, unknown>) => Promise<{
        refs: Array<{ kind: string; sha256: string; relativePath: string }>;
        dataUrls: Array<{ label: string; url: string }>;
      }>;
      runComprehensionBenchmarkSubject: (opts: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
    };
    const fakePngUint8 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52]);
    let tableClicked = false;
    let browserClosed = false;
    const beforeShotStateDirs = new Set(readdirSync(tmpdir()).filter((d) => d.startsWith('syzygy-orrery-state-')));
    const mockedShot = await benchMod.captureBlindReaderScreenshots({
      snapshotPath: highUnknownSnapPath,
      cacheDir: join(work, 'di-shots-cache'),
      compositeKey: 'di-shot-k',
      projectId: 'high-unknown-cli-fixture',
      _findBrowserExecutableImpl: () => '/bin/mock-chrome',
      _launchBrowserImpl: async () => ({
        newPage: async () => ({
          setViewport: async () => undefined,
          navigate: async () => undefined,
          evaluate: async (expr: string) => {
            if (expr.includes('btn.click()')) {
              tableClicked = true;
              return true;
            }
            return true;
          },
          screenshot: async () => fakePngUint8,
        }),
        close: async () => {
          browserClosed = true;
        },
      }),
    });
    expect(tableClicked).toBe(true);
    expect(browserClosed).toBe(true);
    expect(mockedShot.refs).toHaveLength(2);
    expect(mockedShot.dataUrls).toHaveLength(2);
    for (const img of mockedShot.dataUrls) {
      expect(img.url).toMatch(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/u);
    }
    expect(
      readdirSync(tmpdir()).filter((d) => d.startsWith('syzygy-orrery-state-') && !beforeShotStateDirs.has(d)),
    ).toEqual([]);

    // Non-PNG screenshot bytes fail closed!
    await expect(
      benchMod.captureBlindReaderScreenshots({
        snapshotPath: highUnknownSnapPath,
        cacheDir: join(work, 'bad-png-cache'),
        compositeKey: 'bad-png-k',
        projectId: 'high-unknown-cli-fixture',
        _findBrowserExecutableImpl: () => '/bin/mock-chrome',
        _launchBrowserImpl: async () => ({
          newPage: async () => ({
            setViewport: async () => undefined,
            navigate: async () => undefined,
            evaluate: async () => true,
            screenshot: async () => new Uint8Array([0x00, 0x01, 0x02, 0x03]),
          }),
          close: async () => undefined,
        }),
      }),
    ).rejects.toThrow(/not a valid PNG/iu);

    // BF-3: HTTP 307 redirect to undeclared origin fails closed with ZERO hits to the redirect target!
    mockMode = 'redirect-307';
    const redirRun = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'redir-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'declared-mock-llm',
      '--endpoint-url', mockEndpoint,
    ]);
    expect(redirRun.status).toBe(1);
    expect(redirectTargetHits).toBe(0);

    // BF-6: Failed HTTP 500 calls STILL decrement budget (3 subjects with --max-model-calls 2 makes AT MOST 2 HTTP requests!).
    mockMode = 'http-500';
    const countBefore500 = receivedBodies.length;
    const cap500Run = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--max-model-calls', '2',
      '--snapshot', highUnknownSnapPath,
      '--snapshot', ontoSnap,
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'http500-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'declared-mock-llm',
      '--endpoint-url', mockEndpoint,
    ]);
    expect(cap500Run.status).toBe(1);
    expect(receivedBodies.length - countBefore500).toBe(2);

    // BF-6: Malformed judge detectedFalseBeliefs (string instead of array) fails closed!
    mockMode = 'malformed-judge';
    const malformedJudgeRun = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--enable-llm-judge',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'bad-judge-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'declared-mock-llm',
      '--endpoint-url', mockEndpoint,
    ]);
    expect(malformedJudgeRun.status).toBe(1);
    mockMode = 'normal';

    // False-belief LLM response fails closed (exit 1, falseBeliefCount >= 1).
    emitFalseBelief = true;
    const llmFail = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'llm-false-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'declared-mock-llm',
      '--endpoint-url', mockEndpoint,
      '--model', 'mock-reader-v1',
    ]);
    expect(llmFail.status).toBe(1);
    const llmFailOut = JSON.parse(llmFail.stdout) as {
      ok: boolean;
      authorizesRelease: boolean;
      satisfiesV0HumanWalkthroughGate: boolean;
      subjects: Array<{ report: { falseBeliefCount: number; ok: boolean } }>;
    };
    expect(llmFailOut.ok).toBe(false);
    expect(llmFailOut.authorizesRelease).toBe(false);
    expect(llmFailOut.satisfiesV0HumanWalkthroughGate).toBe(false);
    expect(llmFailOut.subjects[0]?.report.falseBeliefCount).toBeGreaterThanOrEqual(1);

    // BF-7: Both direct symlinked cacheDir AND symlinked ancestor (<symlinkToOutside>/nested-sub) fail closed with ZERO files/dirs created outside!
    const outsideDir = join(work, 'outside-cache');
    mkdirSync(outsideDir, { recursive: true });
    const symlinkCache = join(work, 'symlink-cache');
    symlinkSync(outsideDir, symlinkCache);
    const symRun = await runNodeCli([
      benchScript,
      '--mode', 'dry-run',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', symlinkCache,
    ]);
    expect(symRun.status).toBe(1);
    const nestedSymRun = await runNodeCli([
      benchScript,
      '--mode', 'dry-run',
      '--snapshot', highUnknownSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(symlinkCache, 'nested-sub'),
    ]);
    expect(nestedSymRun.status).toBe(1);
    expect(existsSync(join(outsideDir, 'nested-sub'))).toBe(false);

    // BF-1: Programmatic cleanup on browser launch failure leaves ZERO leaked ephemeral state dirs, and captureScreenshots without snapshotPath fails closed!
    const beforeStateDirs = new Set(readdirSync(tmpdir()).filter((d) => d.startsWith('syzygy-orrery-state-')));
    await expect(
      benchMod.captureBlindReaderScreenshots({
        snapshotPath: highUnknownSnapPath,
        cacheDir: join(work, 'fail-shot-cache'),
        compositeKey: 'fail-k',
        projectId: 'high-unknown-cli-fixture',
        _findBrowserExecutableImpl: () => '/bin/true',
        _launchBrowserImpl: async () => {
          throw new Error('simulated browser launch crash');
        },
      }),
    ).rejects.toThrow(/simulated browser launch crash/iu);
    const leakedStateDirs = readdirSync(tmpdir()).filter(
      (d) => d.startsWith('syzygy-orrery-state-') && !beforeStateDirs.has(d),
    );
    expect(leakedStateDirs).toEqual([]);

    const missingPathShot = await benchMod.runComprehensionBenchmarkSubject({
      snapshot: JSON.parse(readFileSync(highUnknownSnapPath, 'utf8')),
      snapshotPath: null,
      surfaceDigest: out1.surfaceDigest,
      cacheDir: join(work, 'missing-path-shot-cache'),
      mode: 'dry-run',
      captureScreenshots: true,
    });
    expect(missingPathShot.ok).toBe(false);
    expect(missingPathShot.error).toContain('snapshotPath');
  });
});
