import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
});
