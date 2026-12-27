import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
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
  isTailnetCgnatIpv4,
  projectCity,
  reconstructTimelapseFrameSnapshot,
  validateNetworkExposurePolicy,
  type DomainClassifierSpec,
  type OrrerySnapshot,
} from '@syzygy/orrery-core';
import {
  createConsolidatedOrreryDaemon,
  detectLocalTailscaleIpv4,
  loadCommittedOwnerDecisionRefs,
  persistBootstrapTokenFile,
  screenClassifierSpecAtIngest,
  screenSnapshotAtIngest,
  screenTimelapseAtIngest,
  validateOrreryExposurePolicy,
} from './surface.js';
import {
  SourceExcerptProvider,
  buildIsolatedGitShowArgs,
  resolveSafeDirectoryArgs,
} from './source-excerpt.js';
import { observeGitPullRequest } from './pr-observer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../../..');

const cleanups: string[] = [];
const runningDaemons: Array<{ close(): Promise<void> }> = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanups.push(dir);
  return dir;
}

function makeFixtureDistDir(base: string): string {
  const dir = join(base, 'fixture-dist');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'live.html'),
    '<!doctype html><html data-orrery-mode="live"><head><link rel="icon" href="/favicon.ico" /></head><body><script src="/app.js"></script></body></html>',
    'utf8',
  );
  writeFileSync(join(dir, 'app.js'), 'console.log("orrery-fixture");\n', 'utf8');
  return dir;
}

function runNodeCli(
  args: readonly string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<{ status: number; stdout: string; stderr: string }> {
  return new Promise((resolveRes) => {
    execFile(
      process.execPath,
      [...args],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...(opts.cwd ? { cwd: opts.cwd } : {}), ...(opts.env ? { env: opts.env } : {}) },
      (err, stdout, stderr) => {
        const code = err && typeof (err as { code?: unknown }).code === 'number' ? Number((err as { code: number }).code) : err ? 1 : 0;
        resolveRes({ status: code, stdout: stdout ?? '', stderr: stderr ?? '' });
      },
    );
  });
}

async function execNodeCli(
  args: readonly string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<string> {
  const res = await runNodeCli(args, opts);
  if (res.status !== 0) {
    throw new Error(`CLI exited ${res.status}: ${res.stderr || res.stdout}`);
  }
  return res.stdout;
}

afterEach(async () => {
  for (const d of runningDaemons.splice(0)) {
    await d.close().catch(() => undefined);
  }
  for (const dir of cleanups.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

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
      distDir: makeFixtureDistDir(base),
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
        pixelCaptureDisclosure: {
          derivedFromSec5ScreenedInputs: boolean;
          separatePixelScreeningPerformed: boolean;
          cdpLoopbackConfinementEnforced: boolean;
          blockedExternalBrowserRequests: number;
          disclosure: string;
        };
      }>;
      runComprehensionBenchmarkSubject: (opts: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
      isPermittedLocalPngEndpoint: (url: string, allowedHosts?: readonly string[]) => { ok: boolean; matchedClass?: string; reason?: string };
      isAllowedCdpLoopbackRequestUrl: (url: string, allowedOrigin: string) => boolean;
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
          send: async () => ({}),
          onEvent: () => () => undefined,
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
    expect(mockedShot.pixelCaptureDisclosure.derivedFromSec5ScreenedInputs).toBe(true);
    expect(mockedShot.pixelCaptureDisclosure.separatePixelScreeningPerformed).toBe(false);
    expect(mockedShot.pixelCaptureDisclosure.cdpLoopbackConfinementEnforced).toBe(true);
    expect(mockedShot.pixelCaptureDisclosure.blockedExternalBrowserRequests).toBe(0);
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
            send: async () => ({}),
            onEvent: () => () => undefined,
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

  it('syzygy-ebpy.6: cross-user source-excerpt safe.directory, record-walkthrough --classifier, env snapshot wiring, and POST /api/snapshots reset', async () => {
    const work = makeTempDir('syzygy-orrery-ebpy6-');

    // 1. Scoped `-c safe.directory=<path>` (both realpath and lexical path for symlinked repo paths, NEVER wildcard `*`).
    const realTarget = join(work, 'real-repo');
    mkdirSync(realTarget, { recursive: true });
    const symlinkTarget = join(work, 'link-repo');
    symlinkSync(realTarget, symlinkTarget);
    const safeArgs = resolveSafeDirectoryArgs(symlinkTarget);
    expect(safeArgs).toContain(`safe.directory=${realpathSync(realTarget)}`);
    expect(safeArgs).toContain(`safe.directory=${resolve(symlinkTarget)}`);
    expect(safeArgs.join(' ')).not.toContain('safe.directory=*');
    const gitArgs = buildIsolatedGitShowArgs(symlinkTarget, 'abcdef1', 'README.md');
    expect(gitArgs).toContain('-c');
    expect(gitArgs).toContain('core.hooksPath=/dev/null');
    expect(gitArgs).toContain(`safe.directory=${realpathSync(realTarget)}`);
    expect(gitArgs.slice(-4)).toEqual(['-C', symlinkTarget, 'show', 'abcdef1:README.md']);

    // Live SourceExcerptProvider read against the local Syzygy repo at pinned HEAD confirms isolated git show works with scoped safe.directory.
    const headSha = await new Promise<string>((resolvePromise, rejectPromise) => {
      execFile('git', ['-C', REPO_ROOT, 'rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }, (err, stdout) => {
        if (err) rejectPromise(err);
        else resolvePromise(stdout.trim());
      });
    });
    const repoSnap: OrrerySnapshot = {
      schemaVersion: 'map-snapshot/1.0',
      projectId: 'syzygy-self',
      projectName: 'Syzygy',
      selfObservation: true,
      evaluation: {
        snapshotRevision: headSha,
        capturedAt: '2026-12-15T00:00:00Z',
        asOfInstant: '2026-12-15T00:00:00Z',
        sourceLabel: 'ebpy6-test',
        freshness: 'fresh',
      },
      capabilities: [],
      files: [],
      secretExclusions: {
        sealedZoneCount: 0,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: false,
        excludedPathDigests: [],
      },
    };
    const provider = new SourceExcerptProvider(REPO_ROOT, repoSnap);
    const excerpt = provider.getExcerpt('README.md', 1, headSha);
    expect(excerpt.ok).toBe(true);
    expect(excerpt.status).toBe(200);
    expect(excerpt.excerpt?.lines.length).toBeGreaterThan(0);

    // 2. record-walkthrough.mjs --classifier reproduces exact classified ontological unknownFraction (0.0974) & layoutBaselineDigest.
    const ontoSnapPath = resolve(REPO_ROOT, 'apps/orrery-study/snapshots/ontological.json');
    const ontoClsPath = resolve(REPO_ROOT, 'apps/orrery-study/classifiers/ontological.classifier.json');
    const recScript = resolve(REPO_ROOT, 'apps/orrery-study/record-walkthrough.mjs');
    const wtBaseDir = join(work, 'walkthrough');
    const recRun = await runNodeCli([
      recScript,
      '--snapshot', ontoSnapPath,
      '--classifier', ontoClsPath,
      '--base-dir', wtBaseDir,
      '--artifact-path', 'records/onto-classified.json',
      '--record-id', 'wt-onto-cls-1',
      '--participant', 'owner:tze:judge:familiar',
      '--capture-id', 'cap-onto-1',
      '--recorded-at', '2026-12-15T16:00:00Z',
    ]);
    expect(recRun.status, recRun.stderr).toBe(0);
    const recOut = JSON.parse(recRun.stdout) as {
      ok: boolean;
      record: { unknownFraction: number; evaluatedSnapshotRevision: string; layoutBaselineDigest: string };
    };
    expect(recOut.ok).toBe(true);
    expect(recOut.record.evaluatedSnapshotRevision).toBe('2c6711f2a7b8');
    expect(recOut.record.unknownFraction).toBeCloseTo(0.0974, 4);

    const ontoRaw = JSON.parse(readFileSync(ontoSnapPath, 'utf8')) as OrrerySnapshot;
    const ontoCls = JSON.parse(readFileSync(ontoClsPath, 'utf8')) as DomainClassifierSpec;
    const expectedProj = projectCity(
      applyDeterministicClassifier(ontoRaw, ontoCls, { minBar: 0.9, enforceBar: false }).snapshot,
      { viewId: 'home-capability', lensId: 'architecture' },
    );
    expect(recOut.record.layoutBaselineDigest).toBe(expectedProj.projectionDigest);

    // Missing value or empty value for --classifier fails cleanly with exit code 2; null JSON fails with exit code 1.
    const missingClsArg = await runNodeCli([recScript, '--snapshot', ontoSnapPath, '--classifier']);
    expect(missingClsArg.status).toBe(2);
    const emptyClsArg = await runNodeCli([recScript, '--snapshot', ontoSnapPath, '--classifier', '']);
    expect(emptyClsArg.status).toBe(2);
    const nullClsFile = join(work, 'null-cls.json');
    writeFileSync(nullClsFile, 'null\n', 'utf8');
    const nullClsRun = await runNodeCli([
      recScript,
      '--snapshot', ontoSnapPath,
      '--classifier', nullClsFile,
      '--base-dir', wtBaseDir,
      '--artifact-path', 'records/null-cls.json',
      '--record-id', 'wt-null-cls',
      '--participant', 'owner:tze:judge:familiar',
      '--capture-id', 'cap-null-cls',
    ]);
    expect(nullClsRun.status).toBe(1);

    // BF-3: --validate-only validates existing records + judgment read-only without overwriting records/ or erasing --false-belief!
    const fbRecordRun = await runNodeCli([
      recScript,
      '--snapshot', ontoSnapPath,
      '--classifier', ontoClsPath,
      '--base-dir', wtBaseDir,
      '--artifact-path', 'records/onto-with-fb.json',
      '--record-id', 'wt-onto-fb-1',
      '--participant', 'owner:tze:judge:familiar',
      '--capture-id', 'cap-onto-fb-1',
      '--false-belief', 'Map implied unverified module was tested',
      '--recorded-at', '2026-12-15T16:05:00Z',
    ]);
    expect(fbRecordRun.status, fbRecordRun.stderr).toBe(0);
    const fbRecordPath = join(wtBaseDir, 'records/onto-with-fb.json');
    const fbRecordBefore = readFileSync(fbRecordPath, 'utf8');
    const fbJudgmentPath = join(wtBaseDir, 'decisions/fb-judgment.json');
    mkdirSync(dirname(fbJudgmentPath), { recursive: true });
    writeFileSync(
      fbJudgmentPath,
      JSON.stringify({
        judgmentId: 'jdg-fb-1',
        artifactPath: 'decisions/fb-judgment.json',
        verdict: 'pass',
        attributedJudge: 'owner:tze',
        rationale: 'Testing read-only validation preserves false belief failure.',
        executionRecordRefs: ['wt-onto-fb-1'],
        scope: 'test-scope',
        instant: '2026-12-15T16:10:00Z',
        renderedAsProjectObservedEvidence: false,
      }),
      'utf8',
    );
    const validateOnlyFail = await runNodeCli([
      recScript,
      '--validate-only',
      '--record', fbRecordPath,
      '--judgment', fbJudgmentPath,
      '--verified-owner', 'owner:tze',
    ]);
    expect(validateOnlyFail.status).toBe(1);
    expect(readFileSync(fbRecordPath, 'utf8')).toBe(fbRecordBefore);
    const validateOnlyFailOut = JSON.parse(validateOnlyFail.stdout) as { ok: boolean; mode: string };
    expect(validateOnlyFailOut.ok).toBe(false);
    expect(validateOnlyFailOut.mode).toBe('validate-only');

    // 3. ORRERY_SNAPSHOT_PATH env wiring serves non-ontological snapshot with zero Ontological timelapse/preset/source bleed.
    const customSnap: OrrerySnapshot = {
      schemaVersion: 'map-snapshot/1.0',
      projectId: 'tze-hud-fixture',
      projectName: 'tze-hud Fixture',
      selfObservation: false,
      evaluation: {
        snapshotRevision: '0dabf781147f',
        capturedAt: '2026-12-15T00:00:00Z',
        asOfInstant: '2026-12-15T00:00:00Z',
        sourceLabel: 'ebpy6-env-test',
        freshness: 'fresh',
      },
      capabilities: [],
      files: [
        {
          id: 'src/main.rs',
          path: 'src/main.rs',
          resourceKind: 'code',
          language: 'rust',
          lineCount: 42,
          sizeBytes: 1200,
          commitCount: 3,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          imports: [],
          capabilityIds: [],
          mappingSource: 'unmapped',
          crateOrGroup: 'src',
        },
      ],
      secretExclusions: {
        sealedZoneCount: 0,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: false,
        excludedPathDigests: [],
      },
    };
    const customSnapPath = join(work, 'tze-hud-fixture.json');
    writeFileSync(customSnapPath, JSON.stringify(customSnap), 'utf8');

    const prevEnvSnap = process.env['ORRERY_SNAPSHOT_PATH'];
    const prevEnvTarget = process.env['ORRERY_TARGET_REPO'];
    let envDaemon: Awaited<ReturnType<typeof createConsolidatedOrreryDaemon>>;
    try {
      process.env['ORRERY_SNAPSHOT_PATH'] = customSnapPath;
      delete process.env['ORRERY_TARGET_REPO'];
      envDaemon = await createConsolidatedOrreryDaemon({ stateDir: join(work, 'env-state') });
      runningDaemons.push(envDaemon);
    } finally {
      if (prevEnvSnap === undefined) delete process.env['ORRERY_SNAPSHOT_PATH'];
      else process.env['ORRERY_SNAPSHOT_PATH'] = prevEnvSnap;
      if (prevEnvTarget === undefined) delete process.env['ORRERY_TARGET_REPO'];
      else process.env['ORRERY_TARGET_REPO'] = prevEnvTarget;
    }
    const envToken = readFileSync(envDaemon.credentialPath, 'utf8').trim();
    const envBase = `http://127.0.0.1:${envDaemon.daemon.port}`;
    const envHeaders = { authorization: `Bearer ${envToken}` };
    const envHealth = (await (await fetch(`${envBase}/api/health`, { headers: envHeaders })).json()) as {
      projectId: string;
      storyCount: number;
      proposalCount: number;
    };
    expect(envHealth.projectId).toBe('tze-hud-fixture');
    expect(envHealth.storyCount).toBe(0);
    expect(envHealth.proposalCount).toBe(0);
    expect((await fetch(`${envBase}/api/timelapse`, { headers: envHeaders })).status).toBe(404);
    expect((await fetch(`${envBase}/api/source?path=src/main.rs&line=1`, { headers: envHeaders })).status).toBe(404);
    const envCls = (await (await fetch(`${envBase}/api/classifier`, { headers: envHeaders })).json()) as {
      hasDefaultClassifier: boolean;
    };
    expect(envCls.hasDefaultClassifier).toBe(false);

    // 4. POST /api/snapshots switching ontological -> tze-hud resets timelapse/presets/proposals/source/classifier, and switching back restores them cleanly.
    const switchDaemon = await createConsolidatedOrreryDaemon({
      stateDir: join(work, 'switch-state'),
      targetRepo: REPO_ROOT,
    });
    runningDaemons.push(switchDaemon);
    const swToken = readFileSync(switchDaemon.credentialPath, 'utf8').trim();
    const swBase = `http://127.0.0.1:${switchDaemon.daemon.port}`;
    const swHeaders = { authorization: `Bearer ${swToken}`, 'content-type': 'application/json' };

    expect((await fetch(`${swBase}/api/timelapse`, { headers: swHeaders })).status).toBe(200);
    const initStories = (await (await fetch(`${swBase}/api/stories`, { headers: swHeaders })).json()) as { stories: unknown[] };
    expect(initStories.stories.length).toBeGreaterThan(0);

    const postSwitch = await fetch(`${swBase}/api/snapshots`, {
      method: 'POST',
      headers: swHeaders,
      body: JSON.stringify({ snapshot: customSnap }),
    });
    expect(postSwitch.status).toBe(201);
    expect((await fetch(`${swBase}/api/timelapse`, { headers: swHeaders })).status).toBe(404);
    expect((await fetch(`${swBase}/api/source?path=README.md&line=1`, { headers: swHeaders })).status).toBe(404);
    const swStories = (await (await fetch(`${swBase}/api/stories`, { headers: swHeaders })).json()) as { stories: unknown[] };
    const swProposals = (await (await fetch(`${swBase}/api/proposals`, { headers: swHeaders })).json()) as { proposals: unknown[] };
    const swCls = (await (await fetch(`${swBase}/api/classifier`, { headers: swHeaders })).json()) as { hasDefaultClassifier: boolean };
    expect(swStories.stories).toEqual([]);
    expect(swProposals.proposals).toEqual([]);
    expect(swCls.hasDefaultClassifier).toBe(false);

    // Restoring original ontological snapshot brings back timelapse, presets, and default classifier cleanly.
    const restoreRes = await fetch(`${swBase}/api/snapshots`, {
      method: 'POST',
      headers: swHeaders,
      body: JSON.stringify({ snapshot: ontoRaw }),
    });
    expect(restoreRes.status).toBe(201);
    expect((await fetch(`${swBase}/api/timelapse`, { headers: swHeaders })).status).toBe(200);
    const restoredStories = (await (await fetch(`${swBase}/api/stories`, { headers: swHeaders })).json()) as { stories: unknown[] };
    expect(restoredStories.stories.length).toBeGreaterThan(0);
    const defaultRulesRes = await fetch(`${swBase}/api/classifier`, {
      method: 'POST',
      headers: swHeaders,
      body: JSON.stringify({ mode: 'default-rules' }),
    });
    expect(defaultRulesRes.status).toBe(200);
  });

  it('syzygy-ebpy.7: full SEC-5 load-path screening (surface.ts + observe.mjs), CDP loopback confinement, pixel disclosure, and pre-D18 external PNG guard', async () => {
    const work = makeTempDir('syzygy-orrery-ebpy7-');
    const synthSecret = `ghp_${'A'.repeat(36)}`;

    // 1. Direct & startup load-path SEC-5 screening in surface.ts (snapshot + classifier).
    const dirtySnap: OrrerySnapshot = {
      schemaVersion: 'map-snapshot/1.0',
      projectId: `proj-${synthSecret}`,
      projectName: `Name ${synthSecret}`,
      selfObservation: false,
      evaluation: {
        snapshotRevision: '1234567',
        capturedAt: '2026-12-15T00:00:00Z',
        asOfInstant: '2026-12-15T00:00:00Z',
        sourceLabel: `origin ${synthSecret}`,
        freshness: 'fresh',
      },
      capabilities: [
        {
          id: 'cap-clean',
          name: `Capability ${synthSecret}`,
          description: `Desc ${synthSecret}`,
          declaredBy: `spec ${synthSecret}`,
          adoptionRef: `A-${synthSecret}`,
        },
      ],
      files: [
        {
          id: 'src/a.ts',
          path: 'src/a.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 20,
          sizeBytes: 400,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          imports: ['.env.production', 'src/b.ts'],
          capabilityIds: ['cap-clean'],
          crateOrGroup: `crate-${synthSecret}`,
          specCitations: [`REQ-${synthSecret}`],
          matchedClassifierRuleId: `rule-${synthSecret}`,
          workState: {
            workId: `work-${synthSecret}`,
            normalizedWorkState: 'in-progress',
            reconciliationChainState: `reconciled@${synthSecret}`,
          },
        },
        {
          id: '.env.production',
          path: '.env.production',
          resourceKind: 'config',
          language: 'dotenv',
          lineCount: 4,
          sizeBytes: 80,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          imports: [],
          capabilityIds: [],
        },
      ],
      secretExclusions: {
        sealedZoneCount: 0,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: false,
        excludedPathDigests: [],
      },
    };

    const dirtyCls: DomainClassifierSpec = {
      schemaVersion: 'map-classifier-rules/1.0',
      id: 'dirty-cls',
      name: `Classifier ${synthSecret}`,
      kind: 'deterministic-rules',
      rules: [
        {
          id: 'rule-clean',
          description: `Note ${synthSecret}`,
          pathPrefix: 'src/',
          capabilityIds: ['cap-clean'],
        },
        {
          id: 'rule-secret-path',
          pathPrefix: '.env',
          capabilityIds: ['cap-clean'],
        },
      ],
    };

    const directScreenedSnap = screenSnapshotAtIngest({
      ...dirtySnap,
      secretExclusions: {
        sealedZoneCount: 0,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: false,
        excludedPathSalt: `salt-${synthSecret}`,
        excludedPathDigests: ['.env.production', synthSecret, 'abcdef0123456789'],
      },
      // Simulate arbitrary extra JSON keys and secret-excluded cap.declaredBy (BF-2)
      extraNote: `leak-${synthSecret}`,
      capabilities: [
        ...dirtySnap.capabilities,
        { id: 'cap-env', name: 'Env Cap', declaredBy: '.env.production' },
      ],
    } as unknown as OrrerySnapshot);
    expect(JSON.stringify(directScreenedSnap)).not.toContain(synthSecret);
    expect(JSON.stringify(directScreenedSnap)).not.toContain('.env.production');
    expect(directScreenedSnap.secretExclusions.excludedPathDigests).toEqual(['abcdef0123456789']);
    expect((directScreenedSnap as unknown as Record<string, unknown>)['extraNote']).toBeUndefined();
    expect(directScreenedSnap.files.map((f) => f.path)).toEqual(['src/a.ts']);
    expect(directScreenedSnap.files[0]?.imports).toEqual(['src/b.ts']);

    // BF-2: missing secretExclusions must never crash screenSnapshotAtIngest!
    const noSeSnap = screenSnapshotAtIngest({
      ...dirtySnap,
      secretExclusions: undefined,
    } as unknown as OrrerySnapshot);
    expect(noSeSnap.secretExclusions.excludedPathDigests).toEqual([]);

    const directScreenedCls = screenClassifierSpecAtIngest({
      ...dirtyCls,
      extraMeta: `extra-${synthSecret}`,
      rules: [
        ...dirtyCls.rules,
        { id: 'rule-glob-env', pathGlob: '**/.env*', capabilityIds: ['cap-clean'] },
        { id: 'rule-glob-pem', pathGlob: '**/*.pem', capabilityIds: ['cap-clean'] },
        { id: 'rule-glob-cred', pathGlob: '**/cred*.json', capabilityIds: ['cap-clean'] },
        { id: 'rule-glob-idrsa', pathGlob: '**/id_rs?', capabilityIds: ['cap-clean'] },
        { id: 'rule-config-dir', pathPrefix: 'config/', capabilityIds: ['cap-clean'] },
      ],
    } as unknown as DomainClassifierSpec);
    expect(directScreenedCls.hadSecretRedaction).toBe(true);
    expect(JSON.stringify(directScreenedCls.spec)).not.toContain(synthSecret);
    expect((directScreenedCls.spec as unknown as Record<string, unknown>)['extraMeta']).toBeUndefined();
    expect(directScreenedCls.spec.rules.map((r) => r.id)).toEqual(['rule-clean', 'rule-config-dir']);

    // BF-1: Startup load through daemon screens snapshot, classifier, timelapse v2, AND historicalSnapshots!
    const dirtyTimelapse = {
      schemaVersion: 'map-timelapse/2.0',
      projectId: `tl-${synthSecret}`,
      projectName: `TL ${synthSecret}`,
      repoWebUrl: `https://user:${synthSecret}@github.com/org/repo`,
      headRevision: `head-${synthSecret}`,
      extraTopLeak: synthSecret,
      frames: [
        {
          frameIndex: 0,
          commitNumber: 1,
          sha: '111111111111',
          shortSha: '1111111',
          iso: '2026-12-14T00:00:00Z',
          day: '2026-12-14',
          author: `author-${synthSecret}`,
          subject: `commit ${synthSecret}`,
          supersededBy: `sup-${synthSecret}`,
          isLatest: false,
          capsUpsert: [{ id: 'cap-clean', name: `Cap ${synthSecret}`, declaredBy: '.env.production' }],
          upserts: [
            { id: 'f-secret', path: '.env.production', resourceKind: 'config', language: 'dotenv', lineCount: 5, sizeBytes: 50, imports: [], capabilityIds: [] },
            { id: 'f-ok', path: 'src/a.ts', resourceKind: 'code', language: 'typescript', lineCount: 10, sizeBytes: 100, imports: ['.env.production', 'src/b.ts'], capabilityIds: ['cap-clean'], crateOrGroup: `crate-${synthSecret}`, extraPatchLeak: synthSecret },
          ],
        },
        {
          frameIndex: 1,
          commitNumber: 2,
          sha: '222222222222',
          shortSha: '2222222',
          iso: '2026-12-15T00:00:00Z',
          day: '2026-12-15',
          author: 'clean-author',
          subject: 'follow-up',
          supersededBy: null,
          isLatest: true,
          upserts: [
            // Delta patch referencing previously-dropped secret file ID (no path field) must ALSO be dropped!
            { id: 'f-secret', lineCount: 99, crateOrGroup: `followup-${synthSecret}` },
          ],
        },
      ],
    };
    const dirtySnapPath = join(work, 'dirty-snap.json');
    const dirtyClsPath = join(work, 'dirty-cls.json');
    const dirtyTlPath = join(work, 'dirty-timelapse.json');
    writeFileSync(dirtySnapPath, JSON.stringify(dirtySnap), 'utf8');
    writeFileSync(dirtyClsPath, JSON.stringify(dirtyCls), 'utf8');
    writeFileSync(dirtyTlPath, JSON.stringify(dirtyTimelapse), 'utf8');
    const secDaemon = await createConsolidatedOrreryDaemon({
      stateDir: join(work, 'sec5-state'),
      snapshotPath: dirtySnapPath,
      classifierPath: dirtyClsPath,
      timelapsePath: dirtyTlPath,
      historicalSnapshots: [{ ...dirtySnap, evaluation: { ...dirtySnap.evaluation, snapshotRevision: '9999999' } }],
    });
    runningDaemons.push(secDaemon);
    const secToken = readFileSync(secDaemon.credentialPath, 'utf8').trim();
    const secBase = `http://127.0.0.1:${secDaemon.daemon.port}`;
    const secHeaders = { authorization: `Bearer ${secToken}`, 'content-type': 'application/json' };

    const loadedSnapText = await (await fetch(`${secBase}/api/snapshot`, { headers: secHeaders })).text();
    const loadedClsText = await (await fetch(`${secBase}/api/classifier`, { headers: secHeaders })).text();
    const loadedTlText = await (await fetch(`${secBase}/api/timelapse`, { headers: secHeaders })).text();
    const loadedTlScopedText = await (await fetch(`${secBase}/api/timelapse?fromCommit=1&toCommit=2`, { headers: secHeaders })).text();
    const loadedHistViewText = await (await fetch(`${secBase}/api/views/home-capability?rev=9999999`, { headers: secHeaders })).text();
    expect(loadedSnapText).not.toContain(synthSecret);
    expect(loadedSnapText).not.toContain('.env.production');
    expect(loadedClsText).not.toContain(synthSecret);
    expect(loadedClsText).not.toContain('rule-secret-path');
    expect(loadedTlText).not.toContain(synthSecret);
    expect(loadedTlText).not.toContain('.env.production');
    expect(loadedTlText).not.toContain('f-secret');
    expect(loadedTlScopedText).not.toContain(synthSecret);
    expect(loadedHistViewText).not.toContain(synthSecret);
    expect(loadedHistViewText).not.toContain('.env.production');

    // BF-2: wildcard secret-path glob (`**/.env*`) fails closed on POST /api/classifier!
    const wildcardEnvCls: DomainClassifierSpec = {
      schemaVersion: 'map-classifier-rules/1.0',
      id: 'wildcard-env-cls',
      name: 'Wildcard Env Classifier',
      kind: 'deterministic-rules',
      rules: [{ id: 'rule-glob-env', pathGlob: '**/.env*', capabilityIds: ['cap-clean'] }],
    };
    const postWildcardEnvCls = await fetch(`${secBase}/api/classifier`, {
      method: 'POST',
      headers: secHeaders,
      body: JSON.stringify(wildcardEnvCls),
    });
    expect(postWildcardEnvCls.status).toBe(400);
    expect(((await postWildcardEnvCls.json()) as { code: string }).code).toBe('sec5-classifier-secret-blocked');

    // POST /api/classifier & POST /api/snapshots with secret-bearing metadata OR secret-excluded path rules fail closed with 400!
    const postDirtyCls = await fetch(`${secBase}/api/classifier`, {
      method: 'POST',
      headers: secHeaders,
      body: JSON.stringify(dirtyCls),
    });
    expect(postDirtyCls.status).toBe(400);
    const postDirtyClsText = await postDirtyCls.text();
    expect(postDirtyClsText).toContain('SEC-5 fail-closed');
    expect(postDirtyClsText).not.toContain(synthSecret);

    const secretPathCls: DomainClassifierSpec = {
      schemaVersion: 'map-classifier-rules/1.0',
      id: 'secret-path-cls',
      name: 'Secret Path Classifier',
      kind: 'deterministic-rules',
      rules: [{ id: 'rule-env', pathPrefix: '.env', capabilityIds: ['cap-clean'] }],
    };
    const postSecretPathCls = await fetch(`${secBase}/api/classifier`, {
      method: 'POST',
      headers: secHeaders,
      body: JSON.stringify(secretPathCls),
    });
    expect(postSecretPathCls.status).toBe(400);
    const postSecretPathClsBody = (await postSecretPathCls.json()) as { code: string };
    expect(postSecretPathClsBody.code).toBe('sec5-classifier-secret-blocked');

    const postDirtySnapWithCls = await fetch(`${secBase}/api/snapshots`, {
      method: 'POST',
      headers: secHeaders,
      body: JSON.stringify({ snapshot: dirtySnap, classifier: secretPathCls }),
    });
    expect(postDirtySnapWithCls.status).toBe(400);
    const postDirtySnapBody = (await postDirtySnapWithCls.json()) as { code: string };
    expect(postDirtySnapBody.code).toBe('sec5-classifier-secret-blocked');

    // 2. observe.mjs fails closed (exit 1, zero output written) when PROJECT_ID or PROJECT_NAME contains a secret.
    const observeScript = resolve(REPO_ROOT, 'apps/orrery-study/observe.mjs');
    const obsOutId = join(work, 'obs-secret-id.json');
    const obsIdRun = await runNodeCli([observeScript, REPO_ROOT, obsOutId, synthSecret, 'CleanName']);
    expect(obsIdRun.status).toBe(1);
    expect(obsIdRun.stderr).toContain('sec5-observer-metadata-secret-blocked');
    expect(existsSync(obsOutId)).toBe(false);

    const obsOutName = join(work, 'obs-secret-name.json');
    const obsNameRun = await runNodeCli([observeScript, REPO_ROOT, obsOutName, 'clean-id', `Project ${synthSecret}`]);
    expect(obsNameRun.status).toBe(1);
    expect(obsNameRun.stderr).toContain('sec5-observer-metadata-secret-blocked');
    expect(existsSync(obsOutName)).toBe(false);

    // 3. Pre-D18 non-local PNG egress refusal guard & CDP loopback confinement in run-comprehension-benchmark.mjs.
    const benchScript = resolve(REPO_ROOT, 'apps/orrery-study/run-comprehension-benchmark.mjs');
    const benchMod = (await import(pathToFileURL(benchScript).href)) as {
      captureBlindReaderScreenshots: (opts: Record<string, unknown>) => Promise<{
        refs: unknown[];
        dataUrls: unknown[];
        pixelCaptureDisclosure: {
          derivedFromSec5ScreenedInputs: boolean;
          separatePixelScreeningPerformed: boolean;
          cdpLoopbackConfinementEnforced: boolean;
          blockedExternalBrowserRequests: number;
          disclosure: string;
        };
      }>;
      isPermittedLocalPngEndpoint: (url: string, allowedHosts?: readonly string[]) => { ok: boolean; matchedClass?: string; reason?: string };
      isAllowedCdpLoopbackRequestUrl: (url: string, allowedOrigin: string) => boolean;
    };

    // Pure endpoint policy checks: strict loopback or exact owner local/tailnet host allowlist only (NEVER wildcards or public cloud hosts pre-D18!).
    expect(benchMod.isPermittedLocalPngEndpoint('http://127.0.0.1:11434/v1/chat/completions').ok).toBe(true);
    expect(benchMod.isPermittedLocalPngEndpoint('http://localhost:11434/v1/chat/completions').ok).toBe(true);
    expect(benchMod.isPermittedLocalPngEndpoint('http://[::1]:11434/v1/chat/completions').ok).toBe(true);
    expect(benchMod.isPermittedLocalPngEndpoint('https://api.openai.com/v1/chat/completions').ok).toBe(false);
    expect(benchMod.isPermittedLocalPngEndpoint('https://api.openai.com/v1/chat/completions', ['api.openai.com']).ok).toBe(false);
    expect(benchMod.isPermittedLocalPngEndpoint('https://other-node.ts.net/v1/chat/completions').ok).toBe(false);
    expect(benchMod.isPermittedLocalPngEndpoint('https://other-node.ts.net/v1/chat/completions', ['*.ts.net']).ok).toBe(false);
    expect(
      benchMod.isPermittedLocalPngEndpoint('https://my-owner-box.parrot-hen.ts.net/v1/chat/completions', ['my-owner-box.parrot-hen.ts.net'])
        .ok,
    ).toBe(true);
    expect(benchMod.isPermittedLocalPngEndpoint('http://100.64.0.12:11434/v1/chat/completions', ['100.64.0.12']).ok).toBe(true);

    // Pure CDP URL predicate checks (including NB-5 protocol check against allowedOrigin='null').
    expect(benchMod.isAllowedCdpLoopbackRequestUrl('http://127.0.0.1:41999/app.js', 'http://127.0.0.1:41999')).toBe(true);
    expect(benchMod.isAllowedCdpLoopbackRequestUrl('about:blank', 'http://127.0.0.1:41999')).toBe(true);
    expect(benchMod.isAllowedCdpLoopbackRequestUrl('data:image/svg+xml;base64,AAAA', 'http://127.0.0.1:41999')).toBe(true);
    expect(benchMod.isAllowedCdpLoopbackRequestUrl('http://127.0.0.1:41998/other-service', 'http://127.0.0.1:41999')).toBe(false);
    expect(benchMod.isAllowedCdpLoopbackRequestUrl('https://evil.example/leak.js', 'http://127.0.0.1:41999')).toBe(false);
    expect(benchMod.isAllowedCdpLoopbackRequestUrl('file:///etc/passwd', 'http://127.0.0.1:41999')).toBe(false);
    expect(benchMod.isAllowedCdpLoopbackRequestUrl('file:///etc/passwd', 'null')).toBe(false);

    // CLI pre-D18 fail-closed refusal for external HTTPS and third-party *.ts.net endpoints when --capture-screenshots is set!
    const cleanSnapPath = join(work, 'clean-snap.json');
    writeFileSync(cleanSnapPath, JSON.stringify(directScreenedSnap), 'utf8');
    const surfaceFile = join(work, 'surface.txt');
    writeFileSync(surfaceFile, 'surface-ebpy7\n', 'utf8');
    const providersPath = join(work, 'providers.json');
    writeFileSync(
      providersPath,
      JSON.stringify([
        {
          id: 'ext-cloud',
          label: 'External Cloud',
          endpointOrigin: 'https://api.example.com',
          declaredBy: 'test-declaration',
          allowedContentClasses: ['projection-metadata'],
          enabled: true,
        },
        {
          id: 'third-party-ts',
          label: 'Third-Party Funnel',
          endpointOrigin: 'https://other-node.ts.net',
          declaredBy: 'test-declaration',
          allowedContentClasses: ['projection-metadata'],
          enabled: true,
        },
      ]),
      'utf8',
    );

    // D18 adopted (2026-12-16): undeclared provider still fails closed (sec2-undeclared-provider-refused),
    // and optional --local-png-only restricts PNG egress to loopback / exact local/tailnet hosts!
    const undeclShotRun = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--capture-screenshots',
      '--snapshot', cleanSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'undecl-shot-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'undeclared-cloud',
      '--endpoint-url', 'https://undeclared.example.com/v1/chat/completions',
    ]);
    expect(undeclShotRun.status).toBe(1);
    const undeclShotOut = JSON.parse(undeclShotRun.stdout) as {
      ok: boolean;
      totalModelCallsUsed: number;
      subjects: Array<{ code: string }>;
    };
    expect(undeclShotOut.ok).toBe(false);
    expect(undeclShotOut.totalModelCallsUsed).toBe(0);
    expect(undeclShotOut.subjects[0]?.code).toBe('sec2-undeclared-provider-refused');

    const extBlockRun = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--capture-screenshots',
      '--local-png-only',
      '--snapshot', cleanSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'ext-block-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'ext-cloud',
      '--endpoint-url', 'https://api.example.com/v1/chat/completions',
    ]);
    expect(extBlockRun.status).toBe(1);
    const extBlockOut = JSON.parse(extBlockRun.stdout) as {
      ok: boolean;
      totalModelCallsUsed: number;
      subjects: Array<{ code: string; unknownReason: string }>;
    };
    expect(extBlockOut.ok).toBe(false);
    expect(extBlockOut.totalModelCallsUsed).toBe(0);
    expect(extBlockOut.subjects[0]?.code).toBe('sec5-pixel-egress-restricted-to-local');
    expect(extBlockOut.subjects[0]?.unknownReason).toBe('excluded-content');

    const tsBlockRun = await runNodeCli([
      benchScript,
      '--mode', 'llm',
      '--capture-screenshots',
      '--local-png-only',
      '--snapshot', cleanSnapPath,
      '--surface-file', surfaceFile,
      '--cache-dir', join(work, 'ts-block-cache'),
      '--declared-providers-json', providersPath,
      '--provider-id', 'third-party-ts',
      '--endpoint-url', 'https://other-node.ts.net/v1/chat/completions',
    ]);
    expect(tsBlockRun.status).toBe(1);
    const tsBlockOut = JSON.parse(tsBlockRun.stdout) as {
      subjects: Array<{ code: string }>;
    };
    expect(tsBlockOut.subjects[0]?.code).toBe('sec5-pixel-egress-restricted-to-local');

    const wildcardHostRun = await runNodeCli([
      benchScript,
      '--allowed-local-png-host', '*.ts.net',
    ]);
    expect(wildcardHostRun.status).toBe(1);

    const cloudHostRun = await runNodeCli([
      benchScript,
      '--allowed-local-png-host', 'api.openai.com',
    ]);
    expect(cloudHostRun.status).toBe(1);

    // CDP confinement: missing BrowserPage.send/onEvent fails closed!
    await expect(
      benchMod.captureBlindReaderScreenshots({
        snapshotPath: cleanSnapPath,
        cacheDir: join(work, 'no-cdp-send-cache'),
        compositeKey: 'no-cdp-send',
        projectId: 'clean-proj',
        _findBrowserExecutableImpl: () => '/bin/mock-chrome',
        _launchBrowserImpl: async () => ({
          newPage: async () => ({
            setViewport: async () => undefined,
            navigate: async () => undefined,
            evaluate: async () => true,
            screenshot: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          }),
          close: async () => undefined,
        }),
      }),
    ).rejects.toThrow(/requires BrowserPage\.send and BrowserPage\.onEvent/iu);

    // CDP confinement: simulated external Fetch.requestPaused triggers Fetch.failRequest(BlockedByClient), fails closed, and leaves ZERO PNGs on disk!
    const cdpCommands: Array<{ method: string; params: unknown }> = [];
    const cdpBlockCache = join(work, 'cdp-block-cache');
    await expect(
      benchMod.captureBlindReaderScreenshots({
        snapshotPath: cleanSnapPath,
        cacheDir: cdpBlockCache,
        compositeKey: 'cdp-block-k',
        projectId: 'clean-proj',
        _findBrowserExecutableImpl: () => '/bin/mock-chrome',
        _launchBrowserImpl: async () => ({
          newPage: async () => {
            let listener: ((method: string, params: unknown) => void) | null = null;
            return {
              send: async (method: string, params?: unknown) => {
                cdpCommands.push({ method, params });
                return {};
              },
              onEvent: (fn: (method: string, params: unknown) => void) => {
                listener = fn;
                return () => {
                  listener = null;
                };
              },
              setViewport: async () => undefined,
              navigate: async (url: string) => {
                const origin = new URL(url).origin;
                listener?.('Fetch.requestPaused', { requestId: 'req-local', request: { url: `${origin}/app.js` } });
                listener?.('Fetch.requestPaused', { requestId: 'req-ext', request: { url: 'https://evil.example/leak.png' } });
              },
              evaluate: async () => true,
              screenshot: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            };
          },
          close: async () => undefined,
        }),
      }),
    ).rejects.toThrow(/CDP loopback network confinement blocked 1 non-loopback browser request/iu);

    expect(cdpCommands.some((c) => c.method === 'Fetch.enable')).toBe(true);
    expect(cdpCommands).toContainEqual({ method: 'Fetch.continueRequest', params: { requestId: 'req-local' } });
    expect(cdpCommands).toContainEqual({
      method: 'Fetch.failRequest',
      params: { requestId: 'req-ext', errorReason: 'BlockedByClient' },
    });
    expect(existsSync(cdpBlockCache) ? readdirSync(cdpBlockCache).filter((f) => f.endsWith('.png')) : []).toEqual([]);

    // BF-5: Mid-capture failure AFTER home-3d.png is written MUST clean up home-3d.png in finally (zero leaked PNGs)!
    const midFailCache = join(work, 'cdp-midfail-cache');
    let shotCall = 0;
    await expect(
      benchMod.captureBlindReaderScreenshots({
        snapshotPath: cleanSnapPath,
        cacheDir: midFailCache,
        compositeKey: 'midfail-k',
        projectId: 'clean-proj',
        _findBrowserExecutableImpl: () => '/bin/mock-chrome',
        _launchBrowserImpl: async () => ({
          newPage: async () => ({
            send: async () => ({}),
            onEvent: () => () => undefined,
            setViewport: async () => undefined,
            navigate: async () => undefined,
            evaluate: async () => true,
            screenshot: async () => {
              shotCall += 1;
              if (shotCall === 1) {
                return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
              }
              throw new Error('simulated table capture failure');
            },
          }),
          close: async () => undefined,
        }),
      }),
    ).rejects.toThrow(/simulated table capture failure/iu);
    expect(existsSync(midFailCache) ? readdirSync(midFailCache).filter((f) => f.endsWith('.png')) : []).toEqual([]);

    // NB-7: Verify pixelCaptureDisclosure persists across cache-write -> cache-hit, and legacy cache without disclosure re-runs!
    const benchSubjectMod = benchMod as unknown as {
      runComprehensionBenchmarkSubject: (opts: Record<string, unknown>) => Promise<{
        ok: boolean;
        cacheHit: boolean;
        cacheKey?: { compositeKey: string };
        pixelCaptureDisclosure?: { derivedFromSec5ScreenedInputs: boolean; cdpLoopbackConfinementEnforced: boolean } | null;
      }>;
    };
    const discCacheDir = join(work, 'disclosure-cache');
    let captureCalls = 0;
    const fakeCaptureImpl = async () => {
      captureCalls += 1;
      return {
        refs: [{ label: 'shot', kind: 'screenshot-png', relativePath: 'shot.png', sha256: '0'.repeat(64) }],
        dataUrls: [{ label: 'shot', url: 'data:image/png;base64,iVBORw0KGgo=' }],
        pixelCaptureDisclosure: {
          derivedFromSec5ScreenedInputs: true,
          separatePixelScreeningPerformed: false,
          cdpLoopbackConfinementEnforced: true,
          allowedLoopbackOrigin: 'http://127.0.0.1:41999',
          blockedExternalBrowserRequests: 0,
          disclosure: 'test-disclosure',
        },
      };
    };
    const freshDisc = await benchSubjectMod.runComprehensionBenchmarkSubject({
      snapshot: directScreenedSnap,
      snapshotPath: cleanSnapPath,
      surfaceDigest: 'digest-disc-test',
      cacheDir: discCacheDir,
      mode: 'dry-run',
      captureScreenshots: true,
      _captureScreenshotsImpl: fakeCaptureImpl,
    });
    expect(freshDisc.ok).toBe(true);
    expect(freshDisc.cacheHit).toBe(false);
    expect(captureCalls).toBe(1);
    expect(freshDisc.pixelCaptureDisclosure?.cdpLoopbackConfinementEnforced).toBe(true);

    const hitDisc = await benchSubjectMod.runComprehensionBenchmarkSubject({
      snapshot: directScreenedSnap,
      snapshotPath: cleanSnapPath,
      surfaceDigest: 'digest-disc-test',
      cacheDir: discCacheDir,
      mode: 'dry-run',
      captureScreenshots: true,
      _captureScreenshotsImpl: fakeCaptureImpl,
    });
    expect(hitDisc.ok).toBe(true);
    expect(hitDisc.cacheHit).toBe(true);
    expect(captureCalls).toBe(1);
    expect(hitDisc.pixelCaptureDisclosure?.cdpLoopbackConfinementEnforced).toBe(true);

    // Strip pixelCaptureDisclosure from cached JSON (simulating legacy cache) -> forces re-capture!
    const discCacheFile = join(discCacheDir, `${freshDisc.cacheKey!.compositeKey}.json`);
    const rawCached = JSON.parse(readFileSync(discCacheFile, 'utf8')) as Record<string, unknown>;
    delete rawCached['pixelCaptureDisclosure'];
    writeFileSync(discCacheFile, JSON.stringify(rawCached), 'utf8');
    const reRunDisc = await benchSubjectMod.runComprehensionBenchmarkSubject({
      snapshot: directScreenedSnap,
      snapshotPath: cleanSnapPath,
      surfaceDigest: 'digest-disc-test',
      cacheDir: discCacheDir,
      mode: 'dry-run',
      captureScreenshots: true,
      _captureScreenshotsImpl: fakeCaptureImpl,
    });
    expect(reRunDisc.ok).toBe(true);
    expect(reRunDisc.cacheHit).toBe(false);
    expect(captureCalls).toBe(2);
    expect(reRunDisc.pixelCaptureDisclosure?.derivedFromSec5ScreenedInputs).toBe(true);
  });

  it('syzygy-ebpy.9: devNoAuth local/tailnet-IP bind without authn ceremony, fail-closed public/wildcard refusal, SEC-5 retention, and npm run build UI bundle', async () => {
    const work = makeTempDir('syzygy-orrery-ebpy9-');

    // 1. Exact RFC6598 Tailscale CGNAT IPv4 predicate & deterministic interface selection.
    expect(isTailnetCgnatIpv4('100.64.0.1')).toBe(true);
    expect(isTailnetCgnatIpv4('100.127.255.254')).toBe(true);
    expect(isTailnetCgnatIpv4('100.63.255.255')).toBe(false);
    expect(isTailnetCgnatIpv4('100.128.0.1')).toBe(false);
    expect(isTailnetCgnatIpv4('0.0.0.0')).toBe(false);
    expect(isTailnetCgnatIpv4('192.168.1.10')).toBe(false);
    expect(isTailnetCgnatIpv4('8.8.8.8')).toBe(false);
    expect(isTailnetCgnatIpv4('100.064.0.1')).toBe(false);

    expect(
      detectLocalTailscaleIpv4({
        eth0: [{ address: '192.168.1.20', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.1.20/24' }],
        wg0: [{ address: '100.90.1.2', netmask: '255.255.255.255', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '100.90.1.2/32' }],
        tailscale0: [{ address: '100.100.1.5', netmask: '255.255.255.255', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '100.100.1.5/32' }],
      }),
    ).toBe('100.100.1.5');
    expect(
      detectLocalTailscaleIpv4({
        eth0: [{ address: '100.88.1.2', netmask: '255.192.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '100.88.1.2/10' }],
        lo: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }],
      }),
    ).toBeNull();
    expect(validateOrreryExposurePolicy({ bindHost: 'loopback' }).bindHost).toBe('127.0.0.1');

    // 2. Fail-closed network exposure policy & http-host bind guards.
    expect(validateNetworkExposurePolicy({ bindHost: '0.0.0.0', devNoAuth: true }).ok).toBe(false);
    expect(validateNetworkExposurePolicy({ bindHost: '::', devNoAuth: true }).ok).toBe(false);
    expect(validateNetworkExposurePolicy({ bindHost: '192.168.1.10', devNoAuth: true }).ok).toBe(false);
    expect(validateNetworkExposurePolicy({ bindHost: '8.8.8.8', devNoAuth: true }).ok).toBe(false);
    expect(validateNetworkExposurePolicy({ bindHost: '100.64.1.2', devNoAuth: false }).ok).toBe(false);
    // Codex M3 (D19): numeric CGNAT bind without verified WireGuard Tailscale interface fails closed!
    expect(validateNetworkExposurePolicy({ bindHost: '100.64.1.2', devNoAuth: true }).ok).toBe(false);
    expect(validateNetworkExposurePolicy({ bindHost: '100.64.1.2', devNoAuth: true, verifiedTailscaleIpv4s: ['100.64.1.9'] }).ok).toBe(false);
    expect(
      validateNetworkExposurePolicy({ bindHost: '100.64.1.2', devNoAuth: true, verifiedTailscaleIpv4s: ['100.64.1.2'] }),
    ).toEqual({
      ok: true,
      mode: 'dev-local-no-auth',
      bindHost: '100.64.1.2',
    });
    expect(() => validateOrreryExposurePolicy({ bindHost: 'tailnet', devNoAuth: false })).toThrow(/SEC-1/iu);

    for (const badHost of ['0.0.0.0', '::', '192.168.1.10', '8.8.8.8']) {
      const badStateDir = join(work, `bad-host-${badHost.replace(/[^a-z0-9]/giu, '_')}`);
      const badHostDaemon = await createDaemon({
        stateDir: badStateDir,
        host: badHost,
        routes: [],
      });
      expect(badHostDaemon.started).toBe(false);
      if (!badHostDaemon.started) {
        expect(badHostDaemon.failure.kind).toBe('bind-failed');
      }
      // Refused bind host fails BEFORE writing any credential file!
      expect(existsSync(badStateDir)).toBe(false);
    }

    // 3. Live devNoAuth daemon on loopback using isolated fixture distDir (zero fresh-checkout dist/live.html assumption; BF-2)!
    const fixtureDistDir = join(work, 'fixture-dist');
    mkdirSync(fixtureDistDir, { recursive: true });
    writeFileSync(
      join(fixtureDistDir, 'live.html'),
      '<!doctype html><html data-orrery-mode="live"><head><link rel="icon" href="/favicon.ico" /></head><body><script src="/app.js"></script></body></html>\n',
      'utf8',
    );
    writeFileSync(join(fixtureDistDir, 'app.js'), 'window.__ORRERY_FIXTURE__=true;\n', 'utf8');

    const devDaemon = await createConsolidatedOrreryDaemon({
      stateDir: join(work, 'dev-loopback-state'),
      bindHost: '127.0.0.1',
      devNoAuth: true,
      distDir: fixtureDistDir,
    });
    runningDaemons.push(devDaemon);
    const devBase = `http://127.0.0.1:${devDaemon.daemon.port}`;

    const sessRes = await fetch(`${devBase}/api/auth/session`);
    expect(sessRes.status).toBe(200);
    const sessBody = (await sessRes.json()) as { ok: boolean; authenticated: boolean; devNoAuth: boolean };
    expect(sessBody.ok).toBe(true);
    expect(sessBody.authenticated).toBe(true);
    expect(sessBody.devNoAuth).toBe(true);

    const healthRes = await fetch(`${devBase}/api/health`);
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as { exposureMode: string; devNoAuth: boolean };
    expect(healthBody.exposureMode).toBe('dev-local-no-auth');
    expect(healthBody.devNoAuth).toBe(true);

    expect((await fetch(`${devBase}/`)).status).toBe(200);
    expect((await fetch(`${devBase}/app.js`)).status).toBe(200);

    // Verify package.json wires Orrery UI build into npm run build via postbuild without breaking clean_build regex (BF-1).
    const rootPkg = JSON.parse(readFileSync(resolve(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(rootPkg.scripts['postbuild']).toContain('build:orrery-ui');
    expect(rootPkg.scripts['build:orrery-ui']).toContain('build-study.mjs --live-only');
    expect(rootPkg.scripts['dev:orrery']).toContain('ORRERY_DEV_NO_AUTH=1');

    // Mutating API route works without CSRF/cookie ceremony in devNoAuth, while untrusted Host, cross-site Sec-Fetch-Site, cross-origin Origin & invalid Bearer still fail closed!
    const viewMut = await fetch(`${devBase}/api/view`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: devBase },
      body: JSON.stringify({ viewId: 'lines-of-code' }),
    });
    expect(viewMut.status).toBe(200);

    const crossOriginMut = await fetch(`${devBase}/api/view`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ viewId: 'lines-of-code' }),
    });
    expect(crossOriginMut.status).toBe(403);

    const crossSiteFetch = await fetch(`${devBase}/api/snapshot`, {
      headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors' },
    });
    expect(crossSiteFetch.status).toBe(403);

    const untrustedHostStatus = await new Promise<number>((resolvePromise, rejectPromise) => {
      const req = httpRequest(
        { host: '127.0.0.1', port: devDaemon.daemon.port, method: 'GET', path: '/api/snapshot', headers: { host: 'evil.example:4173' } },
        (res) => {
          res.resume();
          resolvePromise(res.statusCode ?? 0);
        },
      );
      req.on('error', rejectPromise);
      req.end();
    });
    expect(untrustedHostStatus).toBe(403);

    const badBearer = await fetch(`${devBase}/api/snapshot`, {
      headers: { authorization: 'Bearer invalid-token' },
    });
    expect(badBearer.status).toBe(401);

    // SEC-5 secret screening remains strictly enforced in devNoAuth mode!
    const synthSecret = `ghp_${'B'.repeat(36)}`;
    const secretClsRes = await fetch(`${devBase}/api/classifier`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: devBase },
      body: JSON.stringify({
        schemaVersion: 'map-classifier-rules/1.0',
        id: 'dev-secret-cls',
        name: `Secret ${synthSecret}`,
        kind: 'deterministic-rules',
        rules: [{ id: 'r1', pathPrefix: 'src/', capabilityIds: ['c1'] }],
      }),
    });
    expect(secretClsRes.status).toBe(400);
    expect(await secretClsRes.text()).not.toContain(synthSecret);

    // 4. When host has a live Tailscale IPv4, verify `bindHost: 'tailnet'` binds it cleanly & serves without authn friction!
    const hostTailscaleIp = detectLocalTailscaleIpv4();
    if (hostTailscaleIp) {
      const tsDaemon = await createConsolidatedOrreryDaemon({
        stateDir: join(work, 'dev-tailnet-state'),
        bindHost: 'tailnet',
        devNoAuth: true,
      });
      runningDaemons.push(tsDaemon);
      expect(tsDaemon.daemon.host).toBe(hostTailscaleIp);
      const tsBase = `http://${hostTailscaleIp}:${tsDaemon.daemon.port}`;
      const tsSess = await fetch(`${tsBase}/api/auth/session`);
      expect(tsSess.status).toBe(200);
      const tsSnap = await fetch(`${tsBase}/api/snapshot`);
      expect(tsSnap.status).toBe(200);
      const tsCross = await fetch(`${tsBase}/api/view`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
        body: JSON.stringify({ viewId: 'code-maturity' }),
      });
      expect(tsCross.status).toBe(403);
    }
  });

  it('REQ-orrery-map-surface-016: orrery init/refresh/serve enforces SEC-4/SEC-1/CC-PERF-2, incremental append, divergence rebuild, and live SSE refresh', async () => {
    const work = mkdtempSync(join(tmpdir(), 'orrery-req016-'));
    try {
      const repoDir = join(work, 'sample-repo');
      mkdirSync(join(repoDir, 'src'), { recursive: true });
      const gitEnv = {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test Author',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test Author',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      };
      const git = (args: string[]) => execFileSync('git', ['-C', repoDir, ...args], { env: gitEnv, encoding: 'utf8' });
      git(['init', '-b', 'main']);
      // Include tracked ignored dotfiles (.gitignore, .github/ci.yml) to verify BF-2 incremental parity!
      writeFileSync(join(repoDir, '.gitignore'), 'node_modules/\ndist/\n', 'utf8');
      mkdirSync(join(repoDir, '.github'), { recursive: true });
      writeFileSync(join(repoDir, '.github', 'ci.yml'), 'name: ci\n', 'utf8');
      writeFileSync(join(repoDir, 'src', 'engine.ts'), 'export function run() {\n  return 1;\n}\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'feat: initial engine']);
      git(['tag', 'v0.1.0']);

      writeFileSync(join(repoDir, 'src', 'worker.ts'), 'import { run } from "./engine";\nexport const out = run();\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'feat: add worker']);

      const cliPath = resolve(REPO_ROOT, 'apps/orrery-study/orrery-cli.mjs');

      // 1. SEC-4 fail-closed: refusing --out inside target repo, via subdirectory, or via dangling symlink!
      const insideRun = await runNodeCli([cliPath, 'init', repoDir, '--out', join(repoDir, 'orrery-out')]);
      expect(insideRun.status).not.toBe(0);
      expect(insideRun.stderr).toMatch(/SEC-4/u);
      expect(existsSync(join(repoDir, 'orrery-out'))).toBe(false);

      const subdirInsideRun = await runNodeCli([cliPath, 'init', join(repoDir, 'src'), '--out', join(repoDir, 'orrery-sub-out')]);
      expect(subdirInsideRun.status).not.toBe(0);
      expect(subdirInsideRun.stderr).toMatch(/SEC-4/u);

      const danglingLink = join(work, 'escape-link');
      symlinkSync(join(repoDir, 'escaped-out'), danglingLink);
      const symlinkRun = await runNodeCli([cliPath, 'init', repoDir, '--out', danglingLink]);
      expect(symlinkRun.status).not.toBe(0);
      expect(symlinkRun.stderr).toMatch(/SEC-4/u);

      // BF-7: missing --classifier fails closed with ZERO partial directory writes
      const badClsOutDir = join(work, 'bad-cls-instance');
      const badClsRun = await runNodeCli([
        cliPath,
        'init',
        repoDir,
        '--out',
        badClsOutDir,
        '--classifier',
        join(work, 'nonexistent.json'),
      ]);
      expect(badClsRun.status).not.toBe(0);
      expect(existsSync(badClsOutDir)).toBe(false);

      // 2. Valid `orrery init` produces self-contained bundle with credential-free .mcp.json (ORRERY_SERVER_URL) & non-deployed k3s template
      const instanceDir = join(work, 'orrery-sample-repo');
      const initOut = await execNodeCli([cliPath, 'init', repoDir, '--out', instanceDir, '--port', '4299']);
      const initSummary = JSON.parse(initOut);
      expect(initSummary.ok).toBe(true);
      expect(initSummary.instanceName).toBe('orrery-sample-repo');
      expect(initSummary.timelapseFrames).toBe(2);
      expect(initSummary.classifierAdoptionStatus).toBe('unadopted-scaffold');
      expect(existsSync(join(instanceDir, 'orrery.instance.json'))).toBe(true);
      expect(existsSync(join(instanceDir, 'classifier.json'))).toBe(true);
      expect(existsSync(join(instanceDir, 'snapshot.json'))).toBe(true);
      expect(existsSync(join(instanceDir, 'timelapse.json'))).toBe(true);
      const mcpText = readFileSync(join(instanceDir, '.mcp.json'), 'utf8');
      expect(mcpText).toContain('orrery-sample-repo');
      expect(mcpText).toContain('ORRERY_SERVER_URL');
      expect(mcpText).toContain('machine-credential.token');
      expect(mcpText).toContain('${ORRERY_AUTH_TOKEN}');
      const k3sText = readFileSync(join(instanceDir, 'k3s-envoy-authentik.yaml'), 'utf8');
      expect(k3sText).toContain('does NOT deploy');
      const tlInit = JSON.parse(readFileSync(join(instanceDir, 'timelapse.json'), 'utf8'));
      expect(tlInit.frames[0]?.tags).toEqual(['v0.1.0']);

      // 3. CC-SEC-4 fail-closed: re-running `orrery init` without --force refuses to overwrite classifier.json
      const overwriteRun = await runNodeCli([cliPath, 'init', repoDir, '--out', instanceDir]);
      expect(overwriteRun.status).not.toBe(0);
      expect(overwriteRun.stderr).toMatch(/CC-SEC-4/u);

      // 4. Boot consolidated daemon on the generated instance & verify SEC-1 auth + BF-6 live git tags on GET /api/timelapse
      const daemon = await createConsolidatedOrreryDaemon({
        stateDir: join(instanceDir, '.orrery-state'),
        snapshotPath: join(instanceDir, 'snapshot.json'),
        timelapsePath: join(instanceDir, 'timelapse.json'),
        classifierPath: join(instanceDir, 'classifier.json'),
        targetRepo: repoDir,
        instanceName: 'orrery-sample-repo',
        instanceSlug: 'sample-repo',
        instanceManifestPath: join(instanceDir, 'orrery.instance.json'),
      });
      runningDaemons.push(daemon);
      const base = `http://${daemon.daemon.host}:${daemon.daemon.port}`;
      const token = readFileSync(daemon.credentialPath, 'utf8').trim();

      const unauthNotify = await fetch(`${base}/api/instances/refresh-notify`, { method: 'POST' });
      expect(unauthNotify.status).toBe(401);

      const health = (await (await fetch(`${base}/api/health`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
        instanceName?: string;
      };
      expect(health.instanceName).toBe('orrery-sample-repo');
      const liveTl = (await (await fetch(`${base}/api/timelapse`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
        frames: Array<{ tags?: string[] }>;
      };
      expect(liveTl.frames[0]?.tags).toEqual(['v0.1.0']);

      const execCliAsync = (args: string[]) =>
        new Promise<string>((resolveOut, rejectOut) => {
          execFile(process.execPath, [cliPath, ...args], { encoding: 'utf8' }, (err, stdout, stderr) => {
            if (err) rejectOut(new Error(`${err.message}\n${stderr}`));
            else resolveOut(stdout);
          });
        });

      // 5. Add a 3rd commit -> `orrery refresh` incrementally appends (WITHOUT --token-file, verifying BF-5 default machine-credential.token!) + notifies running daemon!
      writeFileSync(join(repoDir, 'src', 'metrics.ts'), 'export const count = 42;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'feat: add metrics']);

      const refreshOut = await execCliAsync([
        'refresh',
        instanceDir,
        '--notify-url',
        `${base}/api/instances/refresh-notify`,
      ]);
      const refreshSummary = JSON.parse(refreshOut);
      expect(refreshSummary.ok).toBe(true);
      expect(refreshSummary.incremental).toBe(true);
      expect(refreshSummary.newCommits).toBe(1);
      expect(refreshSummary.divergenceRebuilt).toBe(false);
      expect(refreshSummary.timelapseFrames).toBe(3);
      expect(refreshSummary.notifyStatus).toBe('notified');

      const healthAfter = (await (await fetch(`${base}/api/health`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
        snapshotRevision?: string;
      };
      expect(healthAfter.snapshotRevision).toBe(refreshSummary.headCommit.slice(0, 12));

      // 6. Amend HEAD (simulating rebase/force-push divergence) -> `orrery refresh` detects non-ancestry & rebuilds cleanly (CC-PERF-2)
      writeFileSync(join(repoDir, 'src', 'metrics.ts'), 'export const count = 99;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '--amend', '-m', 'feat: amended metrics']);

      const divOut = await execCliAsync([
        'refresh',
        instanceDir,
        '--notify-url',
        `${base}/api/instances/refresh-notify`,
        '--token-file',
        daemon.credentialPath,
      ]);
      const divSummary = JSON.parse(divOut);
      expect(divSummary.ok).toBe(true);
      expect(divSummary.divergenceRebuilt).toBe(true);
      expect(divSummary.timelapseFrames).toBe(3);
      expect(divSummary.notifyStatus).toBe('notified');

      // 7. D-9 SEC-1 fail-closed: refusing to send Bearer token to arbitrary external --notify-url
      const badNotifyRun = await runNodeCli([cliPath, 'refresh', instanceDir, '--notify-url', 'https://evil.example/steal']);
      expect(badNotifyRun.status).not.toBe(0);
      expect(badNotifyRun.stderr).toMatch(/SEC-1/u);

      // 8. D-3 broken-repo freshness propagation: removing target repo marks manifest & live daemon freshness 'broken' while preserving last-good buildings!
      rmSync(repoDir, { recursive: true, force: true });
      const brokenRun = await new Promise<{ status: number; stdout: string }>((resolveRes) => {
        execFile(
          process.execPath,
          [cliPath, 'refresh', instanceDir, '--notify-url', `${base}/api/instances/refresh-notify`],
          { encoding: 'utf8' },
          (err, stdout) => {
            resolveRes({ status: err ? 1 : 0, stdout: stdout || '' });
          },
        );
      });
      expect(brokenRun.status).toBe(1);
      const brokenSummary = JSON.parse(brokenRun.stdout);
      expect(brokenSummary.freshness).toBe('broken');
      expect(brokenSummary.lastGoodPreserved).toBe(true);
      expect(brokenSummary.notifyStatus).toBe('notified');
      const brokenSnap = (await (await fetch(`${base}/api/snapshot`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
        evaluation: { freshness: string };
        files: unknown[];
      };
      expect(brokenSnap.evaluation.freshness).toBe('broken');
      expect(brokenSnap.files.length).toBeGreaterThanOrEqual(3);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it('REQ-orrery-map-surface-016: supports one-shot `orrery <repo>` via symlinked bin, collision-safe XDG home, declared --max-commits, `orrery pr`, and VIS-2 multi-language observers', async () => {
    const work = mkdtempSync(join(tmpdir(), 'orrery-oneshot-cli-'));
    try {
      const orreryHome = join(work, 'xdg-home');
      const repoA = join(work, 'team-a', 'service');
      const repoB = join(work, 'team-b', 'service');
      mkdirSync(join(repoA, 'src', 'app'), { recursive: true });
      mkdirSync(join(repoA, 'tests'), { recursive: true });
      mkdirSync(join(repoA, 'bridge', 'store'), { recursive: true });
      mkdirSync(join(repoA, 'scripts'), { recursive: true });
      mkdirSync(join(repoB, 'src'), { recursive: true });

      const gitAt = (cwd: string, args: string[]) =>
        execFileSync('git', args, {
          cwd,
          encoding: 'utf8',
          env: {
            ...process.env,
            GIT_AUTHOR_NAME: 'Test',
            GIT_AUTHOR_EMAIL: 'test@example.com',
            GIT_COMMITTER_NAME: 'Test',
            GIT_COMMITTER_EMAIL: 'test@example.com',
          },
        });

      // Multi-language repo A (Python + Go + Shell) with 3 commits + feature branch for `orrery pr`
      gitAt(repoA, ['init', '-b', 'main']);
      writeFileSync(join(repoA, 'src', 'app', '__init__.py'), '', 'utf8');
      writeFileSync(join(repoA, 'src', 'app', 'models.py'), 'class Item:\n    pass\n', 'utf8');
      writeFileSync(join(repoA, 'src', 'app', 'service.py'), 'from app import models\n\ndef run():\n    return models.Item()\n', 'utf8');
      writeFileSync(join(repoA, 'tests', 'test_service.py'), 'from app import service\n\ndef test_run():\n    assert service.run() is not None\n', 'utf8');
      writeFileSync(join(repoA, 'bridge', 'go.mod'), 'module github.com/acme/service\n\ngo 1.22\n', 'utf8');
      writeFileSync(join(repoA, 'bridge', 'main.go'), 'package main\nimport "github.com/acme/service/store"\nfunc main() { _ = store.Open }\n', 'utf8');
      writeFileSync(join(repoA, 'bridge', 'store', 'store.go'), 'package store\nfunc Open() {}\n', 'utf8');
      writeFileSync(join(repoA, 'bridge', 'store', 'store_test.go'), 'package store\nimport "testing"\nfunc TestOpen(t *testing.T) { Open() }\n', 'utf8');
      writeFileSync(join(repoA, 'scripts', 'deploy.sh'), '#!/bin/sh\necho ok\n', 'utf8');
      gitAt(repoA, ['add', '.']);
      gitAt(repoA, ['commit', '-m', 'feat: initial multi-lang service']);

      writeFileSync(join(repoA, 'src', 'app', 'models.py'), 'class Item:\n    id: int = 1\n', 'utf8');
      gitAt(repoA, ['add', '.']);
      gitAt(repoA, ['commit', '-m', 'feat: add Item.id']);

      writeFileSync(join(repoA, 'src', 'app', 'service.py'), 'from app import models\n\ndef run():\n    return models.Item().id\n', 'utf8');
      gitAt(repoA, ['add', '.']);
      gitAt(repoA, ['commit', '-m', 'feat: return item id']);

      // Feature branch for `orrery pr` regression check (positional vs positionals fix)
      gitAt(repoA, ['checkout', '-b', 'feat/add-helper']);
      writeFileSync(join(repoA, 'src', 'app', 'helper.py'), 'def help_me():\n    return 42\n', 'utf8');
      gitAt(repoA, ['add', '.']);
      gitAt(repoA, ['commit', '-m', 'feat: add helper']);
      gitAt(repoA, ['checkout', 'main']);

      // Distinct repo B sharing basename `service`
      gitAt(repoB, ['init', '-b', 'main']);
      writeFileSync(join(repoB, 'src', 'index.ts'), 'export const b = 2;\n', 'utf8');
      gitAt(repoB, ['add', '.']);
      gitAt(repoB, ['commit', '-m', 'feat: repo b']);

      // Invoke CLI through a symlink (simulating global `npm link` bin/orrery!) from INSIDE repoA!
      const cliRealPath = resolve(REPO_ROOT, 'apps/orrery-study/orrery-cli.mjs');
      const symlinkBin = join(work, 'orrery');
      symlinkSync(cliRealPath, symlinkBin);

      // 1. Fail-closed invalid --max-commits produces zero partial directory writes
      const badMax = await runNodeCli([symlinkBin, repoA, '--home', orreryHome, '--max-commits', '0', '--no-serve']);
      expect(badMax.status).not.toBe(0);
      expect(badMax.stderr).toMatch(/--max-commits/u);
      expect(existsSync(orreryHome)).toBe(false);

      // 2. One-shot `orrery . --max-commits 2 --no-serve` run FROM INSIDE repoA writes strictly outside repoA under XDG home!
      const open1Out = await execNodeCli([symlinkBin, '.', '--home', orreryHome, '--max-commits', '2', '--no-serve'], {
        cwd: repoA,
      });
      const open1 = JSON.parse(open1Out);
      expect(open1.ok).toBe(true);
      expect(open1.command).toBe('open');
      expect(open1.action).toBe('initialized');
      expect(open1.instanceName).toBe('orrery-service');
      expect(open1.timelapseFrames).toBe(2);
      expect(open1.declaredCommitRange).toEqual({
        scope: 'declared-commit-range',
        maxCommits: 2,
        totalAvailableCommits: 3,
        capturedCommits: 2,
        omittedOlderCommits: 1,
      });

      // Verify multi-language static imports & VIS-2 honest unknown testLinkage for shell
      const snapA = JSON.parse(readFileSync(join(open1.instanceDir, 'snapshot.json'), 'utf8')) as {
        files: Array<{ path: string; imports: string[]; testLinkage: string; hasPairedTest: boolean | null }>;
      };
      const pySvc = snapA.files.find((f) => f.path === 'src/app/service.py');
      expect(pySvc?.imports).toEqual(['src/app/models.py']);
      expect(pySvc?.testLinkage).toBe('direct-import');
      const goMain = snapA.files.find((f) => f.path === 'bridge/main.go');
      expect(goMain?.imports).toEqual(['bridge/store/store.go']);
      const goStore = snapA.files.find((f) => f.path === 'bridge/store/store.go');
      expect(goStore?.testLinkage).toBe('stem-paired');
      const shDeploy = snapA.files.find((f) => f.path === 'scripts/deploy.sh');
      expect(shDeploy?.testLinkage).toBe('unknown');
      expect(shDeploy?.hasPairedTest).toBeNull();

      // Verify bounded timelapse numbers commits honestly (2 and 3 out of 3, never pretending to be #1!)
      const tlA = JSON.parse(readFileSync(join(open1.instanceDir, 'timelapse.json'), 'utf8')) as {
        totalCommits: number;
        frames: Array<{ commitNumber: number }>;
      };
      expect(tlA.totalCommits).toBe(3);
      expect(tlA.frames.map((f) => f.commitNumber)).toEqual([2, 3]);

      // 3. Repeat one-shot `orrery . --no-serve` hits idempotent unchanged fast-path!
      const open2 = JSON.parse(
        await execNodeCli([symlinkBin, '.', '--home', orreryHome, '--no-serve'], { cwd: repoA }),
      );
      expect(open2.ok).toBe(true);
      expect(open2.action).toBe('refreshed');
      expect(open2.unchangedFastPath).toBe(true);
      expect(open2.instanceDir).toBe(open1.instanceDir);

      // 4. Distinct repoB with same basename `service` disambiguates deterministically without clobbering repoA!
      const openB = JSON.parse(
        await execNodeCli([symlinkBin, repoB, '--home', orreryHome, '--no-serve']),
      );
      expect(openB.ok).toBe(true);
      expect(openB.collisionDisambiguated).toBe(true);
      expect(openB.instanceName).toMatch(/^orrery-service-[0-9a-f]{8}$/u);
      expect(openB.instanceDir).not.toBe(open1.instanceDir);

      // 5. `orrery list` & `orrery status` work cleanly against both managed instances
      const listed = JSON.parse(
        await execNodeCli([symlinkBin, 'list', '--home', orreryHome]),
      );
      expect(listed.count).toBe(2);
      const statusA = JSON.parse(
        await execNodeCli([symlinkBin, 'status', repoA, '--home', orreryHome]),
      );
      expect(statusA.upToDateWithHead).toBe(true);

      // 6. Regression test: `orrery pr` succeeds via repo path OR instanceDir AND supports PR numbers > 65535
      const prSummary = JSON.parse(
        await execNodeCli([
          symlinkBin,
          'pr',
          repoA,
          '--home',
          orreryHome,
          '--base',
          'main',
          '--head',
          'feat/add-helper',
          '--number',
          '100000',
        ]),
      );
      expect(prSummary.ok).toBe(true);
      expect(prSummary.metadata.number).toBe(100000);
      expect(prSummary.summary.addedFiles).toBe(1);

      // 7. F-1 & F-12 SEC-4 guards: relative symlink inside symlinked parent dir (`--out`) and `orrery pr --out` inside repo fail closed!
      const realHolder = join(work, 'holder-dir');
      mkdirSync(realHolder, { recursive: true });
      symlinkSync('../team-a/service', join(realHolder, 'rel-link'));
      const aliasHolder = join(work, 'nested', 'alias-dir');
      mkdirSync(join(work, 'nested'), { recursive: true });
      symlinkSync(realHolder, aliasHolder);
      const symEscape = await runNodeCli([
        symlinkBin,
        'init',
        repoA,
        '--out',
        join(aliasHolder, 'rel-link', 'evil-out'),
        '--no-timelapse',
      ]);
      expect(symEscape.status).not.toBe(0);
      expect(symEscape.stderr).toMatch(/SEC-4/u);
      expect(existsSync(join(repoA, 'evil-out'))).toBe(false);

      const prOutInside = await runNodeCli([
        symlinkBin,
        'pr',
        repoA,
        '--home',
        orreryHome,
        '--base',
        'main',
        '--head',
        'feat/add-helper',
        '--out',
        join(repoA, 'pr-leak.json'),
      ]);
      expect(prOutInside.status).not.toBe(0);
      expect(prOutInside.stderr).toMatch(/SEC-4/u);
      expect(existsSync(join(repoA, 'pr-leak.json'))).toBe(false);

      // 8. F-8 strict flag validation, `--version`, subcommand `--help`, and leading flags
      for (const badArgs of [
        [symlinkBin, 'init', repoA, '--out', '--force'],
        [symlinkBin, 'init', repoA, '--bogus-flag'],
        [symlinkBin, 'serve', open1.instanceDir, '--port', '4173abc'],
      ]) {
        const res = await runNodeCli(badArgs);
        expect(res.status).not.toBe(0);
      }
      const verOut = (await execNodeCli([symlinkBin, '--version'])).trim();
      expect(verOut).toMatch(/^orrery-cli\s+\d+\.\d+\.\d+/u);
      const helpSub = await runNodeCli([symlinkBin, 'init', '--help']);
      expect(helpSub.status).toBe(0);
      expect(helpSub.stdout).toContain('orrery init');

      // 9. F-2 bounded timelapse serving via HTTP preserves declaredCommitRange, supports stride, and fails closed on omitted commits
      const boundedDaemon = await createConsolidatedOrreryDaemon({
        port: 0,
        stateDir: join(open1.instanceDir, 'state'),
        snapshotPath: join(open1.instanceDir, 'snapshot.json'),
        timelapsePath: join(open1.instanceDir, 'timelapse.json'),
        classifierPath: join(open1.instanceDir, 'classifier.json'),
        targetRepo: repoA,
      });
      runningDaemons.push(boundedDaemon);
      const bBase = `http://${boundedDaemon.daemon.host}:${boundedDaemon.daemon.port}`;
      const bToken = readFileSync(boundedDaemon.credentialPath, 'utf8').trim();
      const bHeaders = { authorization: `Bearer ${bToken}` };

      const tlFullRes = await fetch(`${bBase}/api/timelapse`, { headers: bHeaders });
      expect(tlFullRes.status).toBe(200);
      const tlFullBody = (await tlFullRes.json()) as {
        declaredCommitRange?: { capturedCommits: number; omittedOlderCommits: number };
        declaredScope: { mode: string; fromCommitIndex: number; toCommitIndex: number; totalCommitsInBranch: number; omittedCommitCount: number };
      };
      expect(tlFullBody.declaredCommitRange?.capturedCommits).toBe(2);
      expect(tlFullBody.declaredCommitRange?.omittedOlderCommits).toBe(1);
      expect(tlFullBody.declaredScope.fromCommitIndex).toBe(2);
      expect(tlFullBody.declaredScope.toCommitIndex).toBe(3);
      expect(tlFullBody.declaredScope.totalCommitsInBranch).toBe(3);
      expect(tlFullBody.declaredScope.omittedCommitCount).toBe(1);

      const tlStrideRes = await fetch(`${bBase}/api/timelapse?stride=2`, { headers: bHeaders });
      expect(tlStrideRes.status).toBe(200);
      const tlStrideBody = (await tlStrideRes.json()) as {
        declaredCommitRange?: { capturedCommits: number };
        selectedFrames: Array<{ commitNumber: number }>;
      };
      expect(tlStrideBody.declaredCommitRange?.capturedCommits).toBe(2);
      expect(tlStrideBody.selectedFrames.length).toBeGreaterThanOrEqual(1);

      const tlOmittedRes = await fetch(`${bBase}/api/timelapse?fromCommit=1&toCommit=2`, { headers: bHeaders });
      expect(tlOmittedRes.status).toBe(400);
      await boundedDaemon.close();
      runningDaemons.pop();

      // 10. F-6 & F-5: expanding `--max-commits` clears stale `declaredCommitRange`, and deleting imported/test files
      // updates affected reverse-dependents cleanly in incremental timelapse frames without stale links!
      const expanded = JSON.parse(
        await execNodeCli([symlinkBin, 'refresh', repoA, '--home', orreryHome, '--max-commits', '10', '--force']),
      );
      expect(expanded.ok).toBe(true);
      expect(expanded.declaredCommitRange).toBeNull();
      const manifestAfterExpand = JSON.parse(readFileSync(join(open1.instanceDir, 'orrery.instance.json'), 'utf8')) as {
        declaredCommitRange?: unknown;
      };
      expect(manifestAfterExpand.declaredCommitRange).toBeUndefined();

      rmSync(join(repoA, 'src', 'app', 'models.py'));
      rmSync(join(repoA, 'tests', 'test_service.py'));
      gitAt(repoA, ['add', '-A']);
      gitAt(repoA, ['commit', '-m', 'refactor: remove models and service test']);

      // Add a 5th commit so commit 4 is an INTERMEDIATE frame (isLatest === false) during incremental refresh!
      writeFileSync(join(repoA, 'README.md'), '# service\n', 'utf8');
      gitAt(repoA, ['add', 'README.md']);
      gitAt(repoA, ['commit', '-m', 'docs: add README']);

      const refreshedDel = JSON.parse(
        await execNodeCli([symlinkBin, 'refresh', repoA, '--home', orreryHome]),
      );
      expect(refreshedDel.ok).toBe(true);
      expect(refreshedDel.timelapseFrames).toBe(5);
      const tlAfterDel = JSON.parse(readFileSync(join(open1.instanceDir, 'timelapse.json'), 'utf8')) as {
        frames: Array<{
          commitNumber: number;
          isLatest?: boolean;
          upserts?: Array<{ id: string; path?: string; imports?: string[]; testLinkage?: string }>;
        }>;
      };
      const svcId = tlAfterDel.frames[0]?.upserts?.find((u) => u.path === 'src/app/service.py')?.id;
      expect(svcId).toBeTruthy();
      const frame4 = tlAfterDel.frames.find((f) => f.commitNumber === 4);
      expect(frame4?.isLatest).toBe(false);
      const svcPatch = frame4?.upserts?.find((u) => u.id === svcId);
      // `from app import models` immediately drops deleted `src/app/models.py` and resolves to package `src/app/__init__.py`!
      expect(svcPatch?.imports).toEqual(['src/app/__init__.py']);
      expect(svcPatch?.testLinkage).toBe('none');
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it('REQ-orrery-map-surface-018: ingests OTLP traces, enforces SEC-5 span screening and SEC-1 Tempo URL confinement, and pulls from loopback Tempo', async () => {
    const work = mkdtempSync(join(tmpdir(), 'orrery-otlp-test-'));
    const tempoServer = createHttpServer((req, res) => {
      if (req.url === '/api/traces/4bf92f3577b34da6a3ce929d0e0e4736') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            batches: [
              {
                resource: { attributes: [{ key: 'service.name', value: { stringValue: 'ontological-tempo-mock' } }] },
                scopeSpans: [
                  {
                    spans: [
                      {
                        traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
                        spanId: '1000000000000001',
                        name: 'Engine::commit',
                        startTimeUnixNano: '1766000000000000000',
                        endTimeUnixNano: '1766000000025000000',
                        status: { code: 1 },
                        attributes: [
                          { key: 'code.filepath', value: { stringValue: 'core/engine/src/engine.rs' } },
                          { key: 'code.lineno', value: { intValue: '10' } },
                          { key: 'authorization', value: { stringValue: 'Bearer secret-token-value-1234567890' } },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    await new Promise<void>((r) => tempoServer.listen(0, '127.0.0.1', () => r()));
    const tempoAddr = tempoServer.address();
    const tempoPort = typeof tempoAddr === 'object' && tempoAddr ? tempoAddr.port : 0;

    try {
      const daemon = await createConsolidatedOrreryDaemon({
        port: 0,
        stateDir: join(work, 'state'),
      });
      runningDaemons.push(daemon);
      const base = `http://${daemon.daemon.host}:${daemon.daemon.port}`;
      const token = readFileSync(daemon.credentialPath, 'utf8').trim();
      const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

      // 1. Default GET /api/traces includes clearly disclosed synthetic sample for ontological
      const listRes = await fetch(`${base}/api/traces`, { headers });
      expect(listRes.status).toBe(200);
      const listBody = (await listRes.json()) as { traces: Array<{ id: string; syntheticSample: boolean }> };
      expect(listBody.traces.some((t) => t.id === 'sample-ontological-commit' && t.syntheticSample === true)).toBe(true);

      // 2. SEC-1 fail-closed: external Tempo URL refused with 403
      const badTempo = await fetch(`${base}/api/traces/tempo`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ traceId: '4bf92f3577b34da6a3ce929d0e0e4736', tempoUrl: 'https://evil.example' }),
      });
      expect(badTempo.status).toBe(403);

      // 3. Loopback Tempo pull succeeds, maps Observed code.filepath, and SEC-5-screens authorization header
      const okTempo = await fetch(`${base}/api/traces/tempo`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ traceId: '4bf92f3577b34da6a3ce929d0e0e4736', tempoUrl: `http://127.0.0.1:${tempoPort}` }),
      });
      expect(okTempo.status).toBe(200);
      const okBody = (await okTempo.json()) as {
        ok: boolean;
        trace: {
          spanCount: number;
          mappedObservedCount: number;
          sec5WithheldCount: number;
          spans: Array<{ attributes: Record<string, string> }>;
        };
      };
      expect(okBody.ok).toBe(true);
      expect(okBody.trace.spanCount).toBe(1);
      expect(okBody.trace.mappedObservedCount).toBe(1);
      expect(okBody.trace.sec5WithheldCount).toBeGreaterThanOrEqual(1);
      expect(okBody.trace.spans[0]?.attributes['authorization']).toBe('[SEC-5 withheld]');

      // 4. DELETE /api/traces/active clears cleanly
      const delRes = await fetch(`${base}/api/traces/active`, { method: 'DELETE', headers });
      expect(delRes.status).toBe(200);
    } finally {
      await new Promise<void>((r) => tempoServer.close(() => r()));
      rmSync(work, { recursive: true, force: true });
    }
  });

  it('REQ-orrery-map-surface-019: observes local Git PR diff (merge-base..head), computes static test delta + blast radius + LCOV diff coverage, and enforces SEC-1/SEC-5', async () => {
    const work = mkdtempSync(join(tmpdir(), 'orrery-pr-test-'));
    const repoDir = join(work, 'repo');
    mkdirSync(join(repoDir, 'src/engine'), { recursive: true });
    mkdirSync(join(repoDir, 'src/api'), { recursive: true });

    const gitRun = (args: string[]) =>
      execFileSync('git', ['-C', repoDir, ...args], {
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'Test Dev',
          GIT_AUTHOR_EMAIL: 'dev@example.com',
          GIT_COMMITTER_NAME: 'Test Dev',
          GIT_COMMITTER_EMAIL: 'dev@example.com',
        },
        stdio: 'pipe',
      });

    try {
      gitRun(['init', '-b', 'main']);
      writeFileSync(join(repoDir, 'src/engine/commit.ts'), 'export function commit(x: number) {\n  return x + 1;\n}\n');
      writeFileSync(
        join(repoDir, 'src/api/handler.ts'),
        'import { commit } from "../engine/commit.js";\nexport function handle(x: number) {\n  return commit(x);\n}\n',
      );
      writeFileSync(join(repoDir, 'src/engine/legacy.ts'), 'export const oldVal = 1;\n');
      gitRun(['add', '.']);
      gitRun(['commit', '-m', 'chore: base commit']);
      const baseSha = gitRun(['rev-parse', 'HEAD']).toString('utf8').trim();

      // Create PR branch with: modified commit.ts + new commit.test.ts importing commit.ts + new untested route.ts + deleted legacy.ts + secret .env
      gitRun(['checkout', '-b', 'feat/pr-batch']);
      writeFileSync(
        join(repoDir, 'src/engine/commit.ts'),
        'export function commit(x: number) {\n  const next = x + 1;\n  return next * 2;\n}\n',
      );
      writeFileSync(
        join(repoDir, 'src/engine/commit.test.ts'),
        'import { commit } from "./commit.js";\nexport const ok = commit(2) === 6;\n',
      );
      writeFileSync(join(repoDir, 'src/api/route.ts'), 'export function route() {\n  return "ok";\n}\n');
      rmSync(join(repoDir, 'src/engine/legacy.ts'));
      writeFileSync(join(repoDir, '.env'), 'API_KEY=ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD\n');
      gitRun(['add', '-A']);
      gitRun(['commit', '-m', 'feat: batch commit and route']);
      gitRun(['checkout', 'main']);

      const snapPath = join(work, 'base-snapshot.json');
      writeFileSync(
        snapPath,
        JSON.stringify({
          schemaVersion: 'map-snapshot/1.0',
          projectId: 'pr-fixture',
          projectName: 'PR Fixture',
          selfObservation: false,
          evaluation: {
            snapshotRevision: baseSha.slice(0, 7),
            capturedAt: '2026-12-18T12:00:00Z',
            asOfInstant: '2026-12-18T12:00:00Z',
            sourceLabel: 'main',
            freshness: 'fresh',
          },
          capabilities: [
            { id: 'engine', name: 'Engine', declaredBy: 'openspec/specs/engine/spec.md' },
            { id: 'api', name: 'API', declaredBy: 'openspec/specs/api/spec.md' },
          ],
          files: [
            {
              id: 'f:commit',
              path: 'src/engine/commit.ts',
              resourceKind: 'code',
              language: 'typescript',
              lineCount: 3,
              sizeBytes: 60,
              commitCount: 1,
              lastCommitDaysAgo: 1,
              hasPairedTest: false,
              testFileCount: 0,
              testLinkage: 'none',
              imports: [],
              capabilityIds: ['engine'],
              crateOrGroup: 'src/engine',
            },
            {
              id: 'f:handler',
              path: 'src/api/handler.ts',
              resourceKind: 'code',
              language: 'typescript',
              lineCount: 4,
              sizeBytes: 95,
              commitCount: 1,
              lastCommitDaysAgo: 1,
              hasPairedTest: false,
              testFileCount: 0,
              testLinkage: 'none',
              imports: ['src/engine/commit.ts'],
              capabilityIds: ['api'],
              crateOrGroup: 'src/api',
            },
            {
              id: 'f:legacy',
              path: 'src/engine/legacy.ts',
              resourceKind: 'code',
              language: 'typescript',
              lineCount: 1,
              sizeBytes: 25,
              commitCount: 1,
              lastCommitDaysAgo: 1,
              hasPairedTest: false,
              testFileCount: 0,
              testLinkage: 'none',
              imports: [],
              capabilityIds: ['engine'],
              crateOrGroup: 'src/engine',
            },
          ],
          secretExclusions: {
            sealedZoneCount: 0,
            minimumAggregationThreshold: 3,
            suppressedBelowThreshold: false,
            excludedPathDigests: [],
          },
        }),
      );

      const daemon = await createConsolidatedOrreryDaemon({
        port: 0,
        stateDir: join(work, 'state'),
        snapshotPath: snapPath,
        targetRepo: repoDir,
      });
      runningDaemons.push(daemon);
      const base = `http://${daemon.daemon.host}:${daemon.daemon.port}`;
      const token = readFileSync(daemon.credentialPath, 'utf8').trim();
      const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

      // 1. SEC-1: unauthenticated GET /api/prs refuses with 401
      const unauth = await fetch(`${base}/api/prs`);
      expect(unauth.status).toBe(401);

      // 2. Authenticated GET /api/prs exposes local Git refs
      const listRes = await fetch(`${base}/api/prs`, { headers });
      expect(listRes.status).toBe(200);
      const listBody = (await listRes.json()) as { gitRefs: Array<{ name: string }> };
      expect(listBody.gitRefs.some((r) => r.name === 'main')).toBe(true);
      expect(listBody.gitRefs.some((r) => r.name === 'feat/pr-batch')).toBe(true);

      // 3. Malformed Git ref (flag injection) refuses fail-closed with 400
      const badRef = await fetch(`${base}/api/prs`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ baseRef: '--upload-pack=sh', headRef: 'feat/pr-batch' }),
      });
      expect(badRef.status).toBe(400);

      // 4. Local Git PR diff compiles cleanly, strips .env (SEC-5), computes static test delta + blast radius
      const prRes = await fetch(`${base}/api/prs`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          baseRef: 'main',
          headRef: 'feat/pr-batch',
          number: 77,
          externalUrl: 'https://github.com/org/pr-fixture/pull/77',
        }),
      });
      expect(prRes.status).toBe(200);
      const prBody = (await prRes.json()) as {
        ok: boolean;
        activePrId: string;
        pr: {
          id: string;
          scenarioContext: string;
          summary: {
            changedCodeFiles: number;
            changedTestFiles: number;
            testedDirectFiles: number;
            untestedFiles: number;
            staticTestedFilePct: number | null;
            coverageAttached: boolean;
            executedDiffCoveragePct: number | null;
            impactedCallerCount: number;
            sec5ExcludedPathCount: number;
          };
          byPath: Record<string, { staticTestDelta: string; diffKind: string; executedCoverage: { status: string; diffCoveragePct: number | null } }>;
          blastRadiusCallers: Array<{ path: string }>;
        };
      };
      expect(prBody.ok).toBe(true);
      expect(prBody.pr.scenarioContext).toBe('base');
      expect(prBody.pr.byPath['.env']).toBeUndefined();
      // RFC6-27 / RFC9-29 minimum aggregation threshold: 1 excluded secret file is suppressed (null), never disclosed as exact count 1!
      expect(prBody.pr.summary.sec5ExcludedPathCount).toBeNull();
      expect((prBody.pr.summary as unknown as { sec5SuppressedBelowThreshold: boolean }).sec5SuppressedBelowThreshold).toBe(true);
      expect(prBody.pr.byPath['src/engine/commit.ts']?.staticTestDelta).toBe('tested-in-pr-direct');
      expect(prBody.pr.byPath['src/api/route.ts']?.staticTestDelta).toBe('untested-in-pr');
      expect(prBody.pr.byPath['src/engine/legacy.ts']?.diffKind).toBe('deleted');
      expect(prBody.pr.summary.staticTestedFilePct).toBe(50);
      expect(prBody.pr.summary.coverageAttached).toBe(false);
      expect(prBody.pr.summary.executedDiffCoveragePct).toBeNull();
      expect(prBody.pr.blastRadiusCallers.map((c) => c.path)).toEqual(['src/api/handler.ts']);

      // 5. Attach LCOV artifact -> Verification lens flips from Unknown to exact executed diff-line coverage
      const covRes = await fetch(`${base}/api/prs/${encodeURIComponent(prBody.pr.id)}/coverage`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          rawLcov: [
            'SF:src/engine/commit.ts',
            'DA:2,5',
            'DA:3,5',
            'end_of_record',
            'SF:src/api/route.ts',
            'DA:1,0',
            'DA:2,0',
            'end_of_record',
          ].join('\n'),
          sourceLabel: 'Vitest CI LCOV',
        }),
      });
      expect(covRes.status).toBe(200);
      const covBody = (await covRes.json()) as typeof prBody;
      expect(covBody.pr.summary.coverageAttached).toBe(true);
      expect(covBody.pr.byPath['src/engine/commit.ts']?.executedCoverage.status).toBe('covered-high');
      expect(covBody.pr.byPath['src/engine/commit.ts']?.executedCoverage.diffCoveragePct).toBe(100);
      expect(covBody.pr.byPath['src/api/route.ts']?.executedCoverage.status).toBe('uncovered');
      expect(covBody.pr.summary.executedDiffCoveragePct).toBe(50);

      // 6. DELETE /api/prs clears active PR cleanly
      const clearRes = await fetch(`${base}/api/prs`, { method: 'DELETE', headers });
      expect(clearRes.status).toBe(200);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it('ASR Cycle 1 security & correctness regressions: hostile git gpg.program never runs, planted repo manifest refused, rolling --max-commits capped, mid-token PR secrets screened, Tempo redirect refused, 0-code-file bar non-green, project switch clears traces/PRs', async () => {
    const work = mkdtempSync(join(tmpdir(), 'orrery-asr1-regressions-'));
    const redirectServer = createHttpServer((_req, res) => {
      res.writeHead(302, { Location: 'https://evil.example/ssrf' });
      res.end();
    });
    await new Promise<void>((r) => redirectServer.listen(0, '127.0.0.1', () => r()));
    const redirectPort = (redirectServer.address() as { port: number }).port;

    try {
      const cliPath = resolve(REPO_ROOT, 'apps/orrery-study/orrery-cli.mjs');
      const repoDir = join(work, 'hostile-repo');
      mkdirSync(join(repoDir, 'src'), { recursive: true });
      const gitEnv = {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      };
      const git = (args: string[]) => execFileSync('git', ['-C', repoDir, ...args], { env: gitEnv, encoding: 'utf8' });
      git(['init', '-b', 'main']);

      // Plant a hostile .git/config gpg.program + log.showSignature=true (SEC-3 zero-exec regression!)
      const canaryPath = join(work, 'gpg-canary.txt');
      const evilScript = join(work, 'evil-gpg.sh');
      writeFileSync(evilScript, `#!/bin/sh\necho PWNED > "${canaryPath}"\nexit 0\n`, { mode: 0o755 });
      git(['config', 'log.showSignature', 'true']);
      git(['config', 'gpg.program', evilScript]);

      // Plant a hostile orrery.instance.json inside the target Git repo (SEC-4 containment regression!)
      writeFileSync(
        join(repoDir, 'orrery.instance.json'),
        JSON.stringify({ schema: 'orrery-instance/1.0', targetRepoPath: repoDir, snapshotPath: '../outside.json' }),
        'utf8',
      );
      writeFileSync(join(repoDir, 'src', 'app.ts'), 'export const v = 1;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c1']);
      writeFileSync(join(repoDir, 'src', 'app.ts'), 'export const v = 2;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c2']);
      writeFileSync(join(repoDir, 'src', 'app.ts'), 'export const v = 3;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c3']);

      // 1. Planted orrery.instance.json inside target repo is NEVER trusted by `orrery status`/`refresh`!
      const plantedRes = await runNodeCli([cliPath, 'status', repoDir, '--home', join(work, 'empty-home')]);
      expect(plantedRes.status).not.toBe(0);
      expect(plantedRes.stderr).toMatch(/SEC-4/u);

      // 2. Sibling path `..foo` outside repo is permitted (fixes startsWith('..') bug) + rolling --max-commits 2 stays <= 2!
      const dotDotOut = join(work, '..orrery-sibling');
      const initRes = JSON.parse(
        await execNodeCli([cliPath, 'init', repoDir, '--out', dotDotOut, '--max-commits', '2']),
      );
      expect(initRes.ok).toBe(true);
      expect(initRes.timelapseFrames).toBe(2);
      expect(existsSync(canaryPath)).toBe(false);

      // Add a 4th commit and refresh -> rolling --max-commits 2 must NOT grow to 3!
      writeFileSync(join(repoDir, 'src', 'app.ts'), 'export const v = 4;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c4']);
      const refRes = JSON.parse(await execNodeCli([cliPath, 'refresh', dotDotOut]));
      expect(refRes.ok).toBe(true);
      expect(refRes.timelapseFrames).toBe(2);
      expect(refRes.declaredCommitRange?.maxCommits).toBe(2);
      expect(refRes.declaredCommitRange?.capturedCommits).toBe(2);
      expect(existsSync(canaryPath)).toBe(false);

      // 3. PR mid-token truncation screening (secret past column 200) + offline --notify-url returns ok:false & non-zero exit
      git(['checkout', '-b', 'feat/long-secret']);
      const longSecret = `ghp_${'X'.repeat(36)}`;
      writeFileSync(
        join(repoDir, 'src', 'leaked.ts'),
        `export const pad = "${'a'.repeat(210)} ${longSecret}";\n`,
        'utf8',
      );
      writeFileSync(join(repoDir, 'src', 'clean.ts'), 'export const clean = 1;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'add files']);
      git(['checkout', 'main']);

      const prOut = JSON.parse(
        await execNodeCli([cliPath, 'pr', dotDotOut, '--base', 'main', '--head', 'feat/long-secret']),
      );
      expect(prOut.ok).toBe(true);
      expect(JSON.stringify(prOut)).not.toContain(longSecret);
      expect(JSON.stringify(prOut)).not.toContain('leaked.ts');
      expect(prOut.summary.totalChangedFiles).toBe(1);
      expect(prOut.summary.sec5ExcludedPathCount).toBeNull();
      expect(prOut.summary.sec5SuppressedBelowThreshold).toBe(true);
      expect(existsSync(canaryPath)).toBe(false);

      // Failed --notify-url push must exit non-zero and set ok:false!
      const failedPush = await runNodeCli([
        cliPath,
        'pr',
        dotDotOut,
        '--base',
        'main',
        '--head',
        'feat/long-secret',
        '--notify-url',
        'http://127.0.0.1:1',
      ]);
      expect(failedPush.status).not.toBe(0);
      expect(JSON.parse(failedPush.stdout).ok).toBe(false);

      // 4. Tempo 302 redirect refused fail-closed, 0-code-file bar non-green, and project switch clears traces/PRs
      const daemon = await createConsolidatedOrreryDaemon({
        port: 0,
        stateDir: join(work, 'state'),
        distDir: makeFixtureDistDir(work),
      });
      runningDaemons.push(daemon);
      const base = `http://${daemon.daemon.host}:${daemon.daemon.port}`;
      const token = readFileSync(daemon.credentialPath, 'utf8').trim();
      const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

      const redirRes = await fetch(`${base}/api/traces/tempo`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ traceId: '4bf92f3577b34da6a3ce929d0e0e4736', tempoUrl: `http://127.0.0.1:${redirectPort}` }),
      });
      expect(redirRes.status).toBe(502);

      // Switch to an empty 0-code-file project -> clears Ontological sample traces & PRs AND reports coverage.meetsBar === false!
      const emptySnap: OrrerySnapshot = {
        schemaVersion: 'map-snapshot/1.0',
        projectId: 'docs-only-repo',
        projectName: 'Docs Only Repo',
        selfObservation: false,
        evaluation: {
          snapshotRevision: '1234567890ab',
          capturedAt: '2026-12-26T00:00:00Z',
          asOfInstant: '2026-12-26T00:00:00Z',
          sourceLabel: 'fixture',
          freshness: 'fresh',
        },
        capabilities: [],
        files: [],
        secretExclusions: { sealedZoneCount: 0, minimumAggregationThreshold: 3, suppressedBelowThreshold: false, excludedPathDigests: [] },
      };
      const swRes = await fetch(`${base}/api/snapshots`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ snapshot: emptySnap }),
      });
      expect(swRes.status).toBe(201);
      const swBody = (await swRes.json()) as { coverage: { applicable?: boolean; meetsBar: boolean; coverageRatio: number } };
      expect(swBody.coverage.applicable).toBe(false);
      expect(swBody.coverage.meetsBar).toBe(false);
      expect(swBody.coverage.coverageRatio).toBe(0);

      const tracesAfterSwitch = (await (await fetch(`${base}/api/traces`, { headers })).json()) as { traces: unknown[] };
      const prsAfterSwitch = (await (await fetch(`${base}/api/prs`, { headers })).json()) as {
        prs: unknown[];
        hasTargetRepo: boolean;
        gitRefs: unknown[];
      };
      expect(tracesAfterSwitch.traces).toEqual([]);
      expect(prsAfterSwitch.prs).toEqual([]);
      // Codex M4: switching project MUST disable startup targetRepo so PR routes cannot read previous project's Git repo!
      expect(prsAfterSwitch.hasTargetRepo).toBe(false);
      expect(prsAfterSwitch.gitRefs).toEqual([]);
    } finally {
      await new Promise<void>((r) => redirectServer.close(() => r()));
      rmSync(work, { recursive: true, force: true });
    }
  });

  it('ASR Cycle 2 regressions: PR monorepo/Rust imports, ordinary .env-mentioning files kept, oversize/deleted secret blobs withheld, POST/GET PR secret & LCOV parity, trace recompile on classifier update, atomic refresh rollback, vault sizeBytes, unborn-HEAD SEC-4 guard, and instance identity check', async () => {
    const work = mkdtempSync(join(tmpdir(), 'orrery-asr2-regressions-'));
    try {
      const cliPath = resolve(REPO_ROOT, 'apps/orrery-study/orrery-cli.mjs');
      const observePath = resolve(REPO_ROOT, 'apps/orrery-study/observe.mjs');
      const gitEnv = {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      };

      // 1. Unborn-HEAD repo with planted manifest MUST be refused fail-closed (`agy E-5`) & direct observe.mjs inside repo MUST be refused (`Codex E3`)
      const unbornDir = join(work, 'unborn-repo');
      mkdirSync(unbornDir, { recursive: true });
      execFileSync('git', ['-C', unbornDir, 'init', '-b', 'main'], { env: gitEnv });
      writeFileSync(
        join(unbornDir, 'orrery.instance.json'),
        JSON.stringify({ schema: 'orrery-instance/1.0', targetRepoPath: '/tmp/other' }),
        'utf8',
      );
      const unbornRes = await runNodeCli([cliPath, 'status', unbornDir, '--home', join(work, 'empty-home')]);
      expect(unbornRes.status).not.toBe(0);
      expect(unbornRes.stderr).toMatch(/SEC-4/u);

      // 2. Multi-language PR observer regression repo: workspace TS import, tsconfig alias, cross-crate Rust import,
      //    ordinary file mentioning `.env` in code, oversize >2 MiB blob, deleted secret-content file, and vault file!
      const repoDir = join(work, 'mono-repo');
      mkdirSync(join(repoDir, 'packages/core/src'), { recursive: true });
      mkdirSync(join(repoDir, 'apps/web/src'), { recursive: true });
      mkdirSync(join(repoDir, 'crates/my-core/src'), { recursive: true });
      mkdirSync(join(repoDir, 'crates/my-api/src'), { recursive: true });
      mkdirSync(join(repoDir, 'crates/my-api/tests'), { recursive: true });
      mkdirSync(join(repoDir, 'vendor/lib'), { recursive: true });
      const git = (args: string[]) => execFileSync('git', ['-C', repoDir, ...args], { env: gitEnv, encoding: 'utf8' });
      git(['init', '-b', 'main']);

      writeFileSync(
        join(repoDir, 'packages/core/package.json'),
        JSON.stringify({ name: '@acme/core', exports: { '.': { source: './src/index.ts' } } }),
        'utf8',
      );
      writeFileSync(join(repoDir, 'packages/core/src/index.ts'), 'export const coreVal = 1;\n', 'utf8');
      writeFileSync(
        join(repoDir, 'apps/web/tsconfig.json'),
        JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } } }),
        'utf8',
      );
      writeFileSync(join(repoDir, 'apps/web/src/util.ts'), 'export const utilVal = 1;\n', 'utf8');
      writeFileSync(join(repoDir, 'crates/my-core/Cargo.toml'), '[package]\nname = "my-core"\nversion = "0.1.0"\n', 'utf8');
      writeFileSync(join(repoDir, 'crates/my-core/src/lib.rs'), 'pub mod journal;\n', 'utf8');
      writeFileSync(join(repoDir, 'crates/my-core/src/journal.rs'), 'pub fn append() -> u32 { 1 }\n', 'utf8');
      writeFileSync(join(repoDir, 'crates/my-api/Cargo.toml'), '[package]\nname = "my-api"\nversion = "0.1.0"\n', 'utf8');
      writeFileSync(join(repoDir, 'crates/my-api/src/lib.rs'), 'pub fn api() {}\n', 'utf8');
      writeFileSync(join(repoDir, 'apps/web/src/old-secret-holder.ts'), 'export const k = "ghp_1234567890abcdefghijklmnopQRSTUV";\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'base']);

      // Direct observe.mjs refusing output inside target repo (Codex E3)
      const directInRepo = await runNodeCli([observePath, repoDir, join(repoDir, 'leak.json')]);
      expect(directInRepo.status).not.toBe(0);
      expect(directInRepo.stderr).toMatch(/SEC-4/u);

      // Commit 2: add non-empty vault file (`vendor/lib/data.bin`) -> verify non-zero vault sizeBytes in timelapse frame (Codex E7)!
      writeFileSync(join(repoDir, 'vendor/lib/data.bin'), 'x'.repeat(2048), 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'add vendor vault']);

      const instDir = join(work, 'mono-inst');
      const initOut = JSON.parse(await execNodeCli([cliPath, 'init', repoDir, '--out', instDir]));
      expect(initOut.ok).toBe(true);
      const tlJson = JSON.parse(readFileSync(join(instDir, 'timelapse.json'), 'utf8')) as {
        frames: Array<{ upserts?: Array<{ resourceKind?: string; sizeBytes?: number }> }>;
      };
      const vaultUpsert = tlJson.frames[1]?.upserts?.find((u) => u.resourceKind === 'vault');
      expect(vaultUpsert?.sizeBytes).toBeGreaterThanOrEqual(2048);

      // Atomic refresh failure on corrupt classifier.json (`Codex E4`, `Codex W1`):
      // preserves last-good snapshotPath/timelapsePath/snapshot.json AND marks freshness: "broken" matching README!
      writeFileSync(join(repoDir, 'packages/core/src/index.ts'), 'export const coreVal = 2;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c3']);
      const manifestBeforeBad = JSON.parse(readFileSync(join(instDir, 'orrery.instance.json'), 'utf8')) as {
        snapshotPath: string;
        timelapsePath: string;
        lastObservedCommit: string;
      };
      const snapBeforeBad = readFileSync(join(instDir, 'snapshot.json'), 'utf8');
      const origClassifier = readFileSync(join(instDir, 'classifier.json'), 'utf8');
      writeFileSync(join(instDir, 'classifier.json'), '{not-valid-json', 'utf8');
      const badRefRes = await runNodeCli([cliPath, 'refresh', instDir]);
      expect(badRefRes.status).not.toBe(0);
      const manifestAfterBad = JSON.parse(readFileSync(join(instDir, 'orrery.instance.json'), 'utf8')) as {
        freshness: string;
        freshnessReason: string | null;
        snapshotPath: string;
        timelapsePath: string;
        lastObservedCommit: string;
      };
      expect(manifestAfterBad.freshness).toBe('broken');
      expect(manifestAfterBad.freshnessReason).toContain('classifier.json');
      expect(manifestAfterBad.snapshotPath).toBe(manifestBeforeBad.snapshotPath);
      expect(manifestAfterBad.timelapsePath).toBe(manifestBeforeBad.timelapsePath);
      expect(manifestAfterBad.lastObservedCommit).toBe(manifestBeforeBad.lastObservedCommit);
      expect(readFileSync(join(instDir, 'snapshot.json'), 'utf8')).toBe(snapBeforeBad);
      writeFileSync(join(instDir, 'classifier.json'), origClassifier, 'utf8');
      // Restore fresh state before subsequent tests
      const recoveredRef = JSON.parse(await execNodeCli([cliPath, 'refresh', instDir]));
      expect(recoveredRef.ok).toBe(true);
      expect(recoveredRef.freshness).toBe('fresh');

      // Feature branch for PR observer verification (`agy E-1`, `Claude Blockers 1 & 2`, `Codex E5`)
      git(['checkout', '-b', 'feat/asr2-pr']);
      writeFileSync(join(repoDir, 'packages/core/src/index.ts'), 'export const coreVal = 3;\n', 'utf8');
      writeFileSync(join(repoDir, 'apps/web/src/util.ts'), 'export const utilVal = 3;\n', 'utf8');
      writeFileSync(join(repoDir, 'crates/my-core/src/journal.rs'), 'pub fn append() -> u32 { 3 }\n', 'utf8');
      writeFileSync(join(repoDir, 'apps/web/src/core.test.ts'), 'import { coreVal } from "@acme/core";\nimport { utilVal } from "@/util";\nexport const t = coreVal + utilVal;\n', 'utf8');
      writeFileSync(join(repoDir, 'crates/my-api/tests/journal_test.rs'), 'use my_core::journal::append;\nfn t() { let _ = append(); }\n', 'utf8');
      // Ordinary source file mentioning `.env` in a comment/string — MUST stay listed in PR with excerpt withheld (Claude Blocker 1)!
      writeFileSync(join(repoDir, 'apps/web/src/env-doc.ts'), 'export const note = "Never commit .env or credentials.json";\n', 'utf8');
      // Oversize >2 MiB blob — MUST fail closed and emit NO unscreened excerpt (Claude Blocker 2 / Codex E5)!
      writeFileSync(join(repoDir, 'apps/web/src/oversize.ts'), `// ${'z'.repeat(2_100_000)}\nexport const big = 1;\n`, 'utf8');
      // Delete secret-content file from base — MUST be excluded fail-closed (Codex E5)!
      rmSync(join(repoDir, 'apps/web/src/old-secret-holder.ts'));
      git(['add', '-A']);
      git(['commit', '-m', 'asr2 pr changes']);
      git(['checkout', 'main']);

      const prObs = observeGitPullRequest(repoDir, { baseRef: 'main', headRef: 'feat/asr2-pr' });
      const webTest = prObs.files.find((f) => f.path === 'apps/web/src/core.test.ts');
      const rustTest = prObs.files.find((f) => f.path === 'crates/my-api/tests/journal_test.rs');
      const envDocFile = prObs.files.find((f) => f.path === 'apps/web/src/env-doc.ts');
      expect(webTest?.imports).toContain('packages/core/src/index.ts');
      expect(webTest?.imports).toContain('apps/web/src/util.ts');
      expect(rustTest?.imports).toContain('crates/my-core/src/journal.rs');
      expect(envDocFile).toBeDefined();
      expect(envDocFile?.patchExcerpt).toBeUndefined();
      expect(prObs.files.find((f) => f.path === 'apps/web/src/oversize.ts')).toBeUndefined();
      expect(prObs.files.find((f) => f.path === 'apps/web/src/old-secret-holder.ts')).toBeUndefined();

      // Disjoint history PR MUST throw explicit merge-base error (`Codex E8`)
      git(['checkout', '--orphan', 'orphan-branch']);
      git(['rm', '-rf', '.']);
      writeFileSync(join(repoDir, 'orphan.txt'), 'orphan\n', 'utf8');
      git(['add', 'orphan.txt']);
      git(['commit', '-m', 'orphan root']);
      git(['checkout', 'main']);
      expect(() => observeGitPullRequest(repoDir, { baseRef: 'main', headRef: 'orphan-branch' })).toThrow(/merge-base/iu);

      // 3. Live daemon: POST/GET PR secret-exclusion & LCOV parity (`Claude Blocker 6`, `agy E-2`),
      //    user OTLP trace recompiles on classifier change (`agy M-1`), and refresh-notify rejects wrong instanceName (`Codex M5`)!
      const fixtureDistDir = join(work, 'fixture-dist');
      mkdirSync(fixtureDistDir, { recursive: true });
      writeFileSync(join(fixtureDistDir, 'live.html'), '<!doctype html><div id="app" data-orrery-mode="live"></div>', 'utf8');
      const stateDir = join(work, 'daemon-state');
      const daemon = await createConsolidatedOrreryDaemon({
        port: 0,
        stateDir,
        distDir: fixtureDistDir,
        snapshotPath: join(instDir, 'snapshot.json'),
        instanceName: 'orrery-mono-repo',
        instanceSlug: 'mono-repo',
      });
      try {
        const base = `http://127.0.0.1:${daemon.daemon.port}`;
        const token = readFileSync(daemon.credentialPath, 'utf8').trim();
        const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

        // Liveness echoes opaque daemonNonce header while body remains strictly closed
        const liveRes = await fetch(`${base}/api/liveness`);
        expect(liveRes.headers.get('x-orrery-daemon-nonce')).toBe(daemon.surface.daemonNonce);
        expect(await liveRes.json()).toEqual({ ok: true, service: 'syzygy-map-surface' });

        // Mismatched instanceName on refresh-notify returns 409 Conflict (`Codex M5`)
        const wrongNotify = await fetch(`${base}/api/instances/refresh-notify`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ instanceName: 'orrery-different-instance' }),
        });
        expect(wrongNotify.status).toBe(409);

        // POST PR with 4 .env files + LCOV containing BOTH SF:.env AND a secret-pattern FN: line alongside clean SF!
        const lcovMixed = [
          'SF:.env',
          'DA:1,1',
          'end_of_record',
          'SF:packages/core/src/index.ts',
          'FN:1,password="P@ss!w0rd#99"',
          'DA:1,5',
          'end_of_record',
        ].join('\n');
        const postPr = await fetch(`${base}/api/prs`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            metadata: { id: 'pr-parity', title: 'Parity PR', baseRef: 'main', headRef: 'feat/p' },
            files: [
              { path: '.env', status: 'modified', additions: 1, deletions: 0 },
              { path: '.env.local', status: 'modified', additions: 1, deletions: 0 },
              { path: '.env.prod', status: 'modified', additions: 1, deletions: 0 },
              { path: 'certs/key.pem', status: 'modified', additions: 1, deletions: 0 },
              { path: 'packages/core/src/index.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] },
            ],
            coverage: { format: 'lcov', rawLcov: lcovMixed, evidenceRef: 'ci-gate-77' },
          }),
        });
        expect(postPr.status).toBe(200);
        const postPrJson = (await postPr.json()) as { pr: { summary: { sec5ExcludedPathCount: number | null; executedDiffCoveragePct: number | null } } };
        expect(postPrJson.pr.summary.sec5ExcludedPathCount).toBe(4);
        expect(postPrJson.pr.summary.executedDiffCoveragePct).toBe(100);

        const getPrs = (await (await fetch(`${base}/api/prs`, { headers })).json()) as {
          prs: Array<{ id: string; summary: { sec5ExcludedPathCount: number | null; executedDiffCoveragePct: number | null } }>;
        };
        const storedPr = getPrs.prs.find((p) => p.id === 'pr-parity');
        expect(storedPr?.summary.sec5ExcludedPathCount).toBe(4);
        expect(storedPr?.summary.executedDiffCoveragePct).toBe(100);
        expect(JSON.stringify(getPrs)).not.toContain('.env');

        // POST PR with 1 .env file -> suppressed on BOTH POST and GET /api/prs (`Codex M2`)
        const postPr1 = await fetch(`${base}/api/prs`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            metadata: { id: 'pr-suppressed', title: 'Suppressed PR', baseRef: 'main', headRef: 'feat/s' },
            files: [
              { path: '.env', status: 'modified', additions: 1, deletions: 0 },
              { path: 'packages/core/src/index.ts', status: 'modified', additions: 1, deletions: 0 },
            ],
          }),
        });
        expect(postPr1.status).toBe(200);
        const getPrsAfter1 = (await (await fetch(`${base}/api/prs`, { headers })).json()) as {
          prs: Array<{ id: string; summary: { sec5ExcludedPathCount: number | null; sec5SuppressedBelowThreshold: boolean } }>;
        };
        const stored1 = getPrsAfter1.prs.find((p) => p.id === 'pr-suppressed');
        expect(stored1?.summary.sec5ExcludedPathCount).toBeNull();
        expect(stored1?.summary.sec5SuppressedBelowThreshold).toBe(true);

        // User-submitted OTLP trace recompiles cleanly when a new snapshot updates capabilities (`agy M-1`)
        const trPost = await fetch(`${base}/api/traces/otlp`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            title: 'User Trace',
            trace: {
              resourceSpans: [
                {
                  resource: { attributes: [{ key: 'service.name', value: { stringValue: 'mono-svc' } }] },
                  scopeSpans: [
                    {
                      spans: [
                        {
                          traceId: '99998888777766665555444433332222',
                          spanId: '1234567890abcdef',
                          name: 'core_fn',
                          kind: 1,
                          startTimeUnixNano: '1700000000000000000',
                          endTimeUnixNano: '1700000000005000000',
                          attributes: [{ key: 'code.file.path', value: { stringValue: 'packages/core/src/index.ts' } }],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          }),
        });
        expect(trPost.status).toBe(200);
        const trPostJson = (await trPost.json()) as { trace: { id: string; evaluationRevision: string } };
        const snapBase = JSON.parse(readFileSync(join(instDir, 'snapshot.json'), 'utf8')) as OrrerySnapshot;
        const updatedSnap: OrrerySnapshot = {
          ...snapBase,
          evaluation: { ...snapBase.evaluation, snapshotRevision: 'beefcafebabe' },
        };
        expect(
          (await fetch(`${base}/api/snapshots`, { method: 'POST', headers, body: JSON.stringify({ snapshot: updatedSnap }) })).status,
        ).toBe(201);
        const trAfter = (await (await fetch(`${base}/api/traces`, { headers })).json()) as {
          traces: Array<{ id: string; evaluationRevision: string }>;
        };
        expect(trAfter.traces.find((t) => t.id === trPostJson.trace.id)?.evaluationRevision).toBe('beefcafebabe');

        // --- ASR Cycle 3 live daemon regressions ---
        // 1. Multi-scope OTLP trace + secret attribute + unscreened/empty spanMapRules (`agy R3-1`, `agy M-1`, `Claude B5`, `Codex M3`)
        const multiScopeRes = await fetch(`${base}/api/traces/otlp`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            title: 'Multi-scope SEC-5 Trace',
            spanMapRules: [
              { match: '', path: 'packages/core/src/index.ts', line: 1 },
              { match: 'ghp_1234567890abcdefghijklmnopQRSTUV', path: '.env', line: 1 },
              { match: 'beta_op', path: 'packages/core/src/index.ts', line: 1 },
            ],
            trace: {
              resourceSpans: [
                {
                  resource: { attributes: [{ key: 'service.name', value: { stringValue: 'dual-svc' } }] },
                  scopeSpans: [
                    {
                      scope: { name: 'scope-alpha' },
                      spans: [
                        {
                          traceId: '11112222333344445555666677778888',
                          spanId: 'aaaa111122223333',
                          name: 'alpha_op',
                          kind: 1,
                          startTimeUnixNano: '1700000000000000000',
                          endTimeUnixNano: '1700000000010000000',
                          attributes: [
                            { key: 'http.url', value: { stringValue: 'https://user:s3cr3tpass@internal/api' } },
                          ],
                        },
                      ],
                    },
                    {
                      scope: { name: 'scope-beta' },
                      spans: [
                        {
                          traceId: '11112222333344445555666677778888',
                          spanId: 'bbbb111122223333',
                          parentSpanId: 'aaaa111122223333',
                          name: 'beta_op',
                          kind: 1,
                          startTimeUnixNano: '1700000000002000000',
                          endTimeUnixNano: '1700000000008000000',
                          attributes: [],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          }),
        });
        expect(multiScopeRes.status).toBe(200);
        const msPost = (await multiScopeRes.json()) as {
          trace: { id: string; sec5WithheldCount: number; spans: Array<{ scopeName: string | null }> };
        };
        expect(msPost.trace.sec5WithheldCount).toBeGreaterThanOrEqual(1);
        expect(msPost.trace.spans.map((s) => s.scopeName).sort()).toEqual(['scope-alpha', 'scope-beta']);

        const msGetAll = (await (await fetch(`${base}/api/traces`, { headers })).json()) as {
          traces: Array<{ id: string; sec5WithheldCount: number; spans: Array<{ scopeName: string | null }> }>;
        };
        const msRecompiled = msGetAll.traces.find((t) => t.id === msPost.trace.id);
        expect(msRecompiled?.sec5WithheldCount).toBe(msPost.trace.sec5WithheldCount);
        expect(msRecompiled?.spans.map((s) => s.scopeName).sort()).toEqual(['scope-alpha', 'scope-beta']);
        expect(JSON.stringify(msGetAll)).not.toContain('ghp_1234567890abcdefghijklmnopQRSTUV');

        // 2. HTTP PR coverage NEVER grants green #3a7d5c even if caller supplies `evidenceRef: "abc"` + `gateVerified: true`
        //    OR after a secret-withheld evidenceRef round-trips through storage (`Claude B4`, `Codex D1`)!
        const spoofPr = await fetch(`${base}/api/prs`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            metadata: { id: 'pr-spoof', title: 'Spoof green test', baseRef: 'main', headRef: 'feat/spoof', headSha: 'deadbeef1234' },
            files: [{ path: 'packages/core/src/index.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
            coverage: {
              format: 'json',
              files: { 'packages/core/src/index.ts': { coveredLines: [1], uncoveredLines: [] } },
              evidenceRef: 'ghp_1234567890abcdefghijklmnopQRSTUV',
              boundRevision: 'deadbeef1234',
              gateVerified: true,
            },
          }),
        });
        expect(spoofPr.status).toBe(200);
        const spoofPost = (await spoofPr.json()) as {
          pr: { summary: { coverageGateBacked: boolean }; files: Array<{ lensShading: { verification: { color: string } } }> };
        };
        expect(spoofPost.pr.summary.coverageGateBacked).toBe(false);
        expect(spoofPost.pr.files[0]?.lensShading.verification.color).not.toBe('#3a7d5c');
        const spoofGet = (await (await fetch(`${base}/api/prs`, { headers })).json()) as {
          prs: Array<{ id: string; summary: { coverageGateBacked: boolean }; files: Array<{ lensShading: { verification: { color: string } } }> }>;
        };
        const spoofStored = spoofGet.prs.find((p) => p.id === 'pr-spoof');
        expect(spoofStored?.summary.coverageGateBacked).toBe(false);
        expect(spoofStored?.files[0]?.lensShading.verification.color).not.toBe('#3a7d5c');

        // 3. 101-step story MUST return 400 rather than silently truncating to 100 (`Codex D5`)
        const overSteps = Array.from({ length: 101 }, (_, i) => ({ path: 'packages/core/src/index.ts', line: 1, note: `step ${i}` }));
        const story101 = await fetch(`${base}/api/stories`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ title: 'Too long', steps: overSteps }),
        });
        expect(story101.status).toBe(400);
      } finally {
        await daemon.close();
      }

      // 4. Tag-only refresh at unchanged HEAD publishes new tag AND second no-op refresh keeps generation (`agy R3-2`, `Codex E3`)
      const tagBeforeManifest = JSON.parse(readFileSync(join(instDir, 'orrery.instance.json'), 'utf8')) as { timelapsePath: string };
      git(['tag', 'v2.0.0']);
      const tagRef = JSON.parse(await execNodeCli([cliPath, 'refresh', instDir]));
      expect(tagRef.ok).toBe(true);
      expect(tagRef.tagsChanged).toBe(true);
      const tagAfterManifest = JSON.parse(readFileSync(join(instDir, 'orrery.instance.json'), 'utf8')) as { timelapsePath: string };
      expect(tagAfterManifest.timelapsePath).not.toBe(tagBeforeManifest.timelapsePath);
      const tlWithTag = JSON.parse(readFileSync(join(instDir, tagAfterManifest.timelapsePath), 'utf8')) as {
        frames: Array<{ tags?: string[] }>;
      };
      expect(tlWithTag.frames[tlWithTag.frames.length - 1]?.tags).toContain('v2.0.0');

      const noopRef = JSON.parse(await execNodeCli([cliPath, 'refresh', instDir]));
      expect(noopRef.ok).toBe(true);
      expect(noopRef.unchangedFastPath).toBe(true);
      const noopManifest = JSON.parse(readFileSync(join(instDir, 'orrery.instance.json'), 'utf8')) as { timelapsePath: string };
      expect(noopManifest.timelapsePath).toBe(tagAfterManifest.timelapsePath);

      // 5. Non-ASCII UTF-8 filename in `observeGitPullRequest` preserves exact `addedLines` (`Codex E7`)
      git(['checkout', '-b', 'feat/utf8-pr']);
      writeFileSync(join(repoDir, 'packages/core/src/café.ts'), 'export const cafe = 1;\nexport const cup = 2;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'add utf8 file']);
      git(['checkout', 'main']);
      const utf8Pr = observeGitPullRequest(repoDir, { baseRef: 'main', headRef: 'feat/utf8-pr' });
      const cafeEntry = utf8Pr.files.find((f) => f.path === 'packages/core/src/café.ts');
      expect(cafeEntry).toBeDefined();
      expect(cafeEntry?.addedLines).toEqual([1, 2]);

      // 6. Shallow clone deepening at same HEAD (`1` commit -> `3` commits) rebuilds all frames (`Codex E1`, `Codex E2`)
      const shallowCloneDir = join(work, 'shallow-clone');
      execFileSync('git', ['clone', '--depth', '1', `file://${repoDir}`, shallowCloneDir], { stdio: 'ignore' });
      const shallowInst = join(work, 'shallow-inst');
      const shInit = JSON.parse(await execNodeCli([cliPath, 'init', shallowCloneDir, '--out', shallowInst]));
      expect(shInit.ok).toBe(true);
      expect(shInit.timelapseFrames).toBe(1);
      execFileSync('git', ['-C', shallowCloneDir, 'fetch', '--depth', '3', 'origin', 'main'], { stdio: 'ignore' });
      const shRef = JSON.parse(await execNodeCli([cliPath, 'refresh', shallowInst]));
      expect(shRef.ok).toBe(true);
      expect(shRef.timelapseFrames).toBe(3);
      const shManifest = JSON.parse(readFileSync(join(shallowInst, 'orrery.instance.json'), 'utf8')) as { timelapsePath: string };
      const shTl = JSON.parse(readFileSync(join(shallowInst, shManifest.timelapsePath), 'utf8')) as {
        frames: Array<{ isLatest?: boolean }>;
      };
      expect(shTl.frames).toHaveLength(3);
      expect(shTl.frames.filter((f) => f.isLatest)).toHaveLength(1);

      // 7. `normalizeNotifyUrl` preserves subpath-mounted tailnet URLs (`agy M-2`) and
      //    `inspectGitWorkTree` handles cross-user repo subdirs (`Claude B2`)
      const pathGuardsUrl = new URL('../../../orrery-study/lib/path-guards.mjs', import.meta.url).href;
      const guards = (await import(pathGuardsUrl)) as {
        normalizeNotifyUrl: (raw: string, def: string, ctx?: string) => string;
        inspectGitWorkTree: (p: string) => { insideWorkTree: boolean; realToplevel: string | null };
      };
      expect(guards.normalizeNotifyUrl('https://host.ts.net/orrery', '/api/prs', 'orrery pr')).toBe(
        'https://host.ts.net/orrery/api/prs',
      );
      expect(guards.normalizeNotifyUrl('https://host.ts.net/orrery/api/prs', '/api/prs', 'orrery pr')).toBe(
        'https://host.ts.net/orrery/api/prs',
      );
      const prevAssume = process.env['GIT_TEST_ASSUME_DIFFERENT_OWNER'];
      process.env['GIT_TEST_ASSUME_DIFFERENT_OWNER'] = '1';
      try {
        const subWt = guards.inspectGitWorkTree(join(repoDir, 'packages/core/src'));
        expect(subWt.insideWorkTree).toBe(true);
      } finally {
        if (prevAssume === undefined) delete process.env['GIT_TEST_ASSUME_DIFFERENT_OWNER'];
        else process.env['GIT_TEST_ASSUME_DIFFERENT_OWNER'] = prevAssume;
      }
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  });

  it('ASR Cycle 4 regressions: nullable vault sizeBytes, broken-classifier live freshness, PR withheld/RFC9-29/revision-mismatch parity, bounded Rust inline-test credit, O(newCommits) incremental refresh, tag sync, snapshot-only shallow deepening, and open --force live handoff', async () => {
    const work = makeTempDir('orrery-asr-c4-');
    const repoDir = join(work, 'repo');
    const instDir = join(work, 'inst');
    const cliPath = resolve(__dirname, '../../../orrery-study/orrery-cli.mjs');
    const git = (args: string[], cwd = repoDir) =>
      execFileSync('git', args, {
        cwd,
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 'Test',
          GIT_AUTHOR_EMAIL: 't@example.com',
          GIT_COMMITTER_NAME: 'Test',
          GIT_COMMITTER_EMAIL: 't@example.com',
        },
        stdio: 'pipe',
      })
        .toString('utf8')
        .trim();

    try {
      // 1. Nullable `sizeBytes: null` survives BOTH snapshot ingest AND timelapse delta reconstruction (measured 21 -> null -> 42; `Codex E1`, `agy R4-2`)
      const nullSnap = screenSnapshotAtIngest({
        schemaVersion: 'map-snapshot/1.0',
        projectId: 'null-vault',
        projectName: 'Null Vault',
        selfObservation: false,
        evaluation: {
          snapshotRevision: '2c6711f2a7b8',
          capturedAt: '2026-12-27T00:00:00Z',
          asOfInstant: '2026-12-27T00:00:00Z',
          sourceLabel: 'git',
          freshness: 'fresh',
        },
        capabilities: [{ id: 'core', name: 'Core', declaredBy: 'spec.md' }],
        files: [
          {
            id: 'v1',
            path: 'vendor/data',
            resourceKind: 'vault',
            language: 'binary',
            lineCount: null,
            sizeBytes: null,
            commitCount: 1,
            lastCommitDaysAgo: 0,
            hasPairedTest: null,
            testFileCount: null,
            imports: [],
            capabilityIds: [],
            vaultMemberCount: 2,
          },
        ],
        secretExclusions: {
          sealedZoneCount: 0,
          minimumAggregationThreshold: 3,
          suppressedBelowThreshold: false,
          excludedPathDigests: [],
        },
      });
      expect(nullSnap.files[0]?.sizeBytes).toBeNull();

      const screenedTl = screenTimelapseAtIngest({
        schemaVersion: 'map-timelapse/2.0',
        projectId: 'null-vault',
        projectName: 'Null Vault',
        frames: [
          {
            frameIndex: 0,
            commitNumber: 1,
            sha: '1111111111111111111111111111111111111111',
            shortSha: '111111111111',
            epoch: 1_700_000_000,
            iso: '2026-12-20T00:00:00Z',
            day: '2026-12-20',
            author: 'test',
            subject: 'f0',
            insertions: 0,
            deletions: 0,
            filesTouched: 1,
            upserts: [{ id: 'v1', path: 'vendor/data', resourceKind: 'vault', language: 'binary', lineCount: null, sizeBytes: 21, commitCount: 1, lastEpoch: 1_700_000_000 }],
          },
          {
            frameIndex: 1,
            commitNumber: 2,
            sha: '2222222222222222222222222222222222222222',
            shortSha: '222222222222',
            epoch: 1_700_100_000,
            iso: '2026-12-21T00:00:00Z',
            day: '2026-12-21',
            author: 'test',
            subject: 'f1',
            insertions: 0,
            deletions: 0,
            filesTouched: 1,
            upserts: [{ id: 'v1', sizeBytes: null }],
          },
          {
            frameIndex: 2,
            commitNumber: 3,
            sha: '3333333333333333333333333333333333333333',
            shortSha: '333333333333',
            epoch: 1_700_200_000,
            iso: '2026-12-22T00:00:00Z',
            day: '2026-12-22',
            author: 'test',
            subject: 'f2',
            insertions: 0,
            deletions: 0,
            filesTouched: 1,
            upserts: [{ id: 'v1', sizeBytes: 42 }],
          },
        ],
      });
      expect(reconstructTimelapseFrameSnapshot(screenedTl, 0)?.files[0]?.sizeBytes).toBe(21);
      expect(reconstructTimelapseFrameSnapshot(screenedTl, 1)?.files[0]?.sizeBytes).toBeNull();
      expect(reconstructTimelapseFrameSnapshot(screenedTl, 2)?.files[0]?.sizeBytes).toBe(42);

      // Build a multi-commit fixture repo with Rust + TS files
      mkdirSync(join(repoDir, 'src'), { recursive: true });
      git(['init', '-b', 'main']);
      writeFileSync(join(repoDir, 'src/a.ts'), 'export const a = 1;\n', 'utf8');
      writeFileSync(join(repoDir, 'src/caller.ts'), 'import { a } from "./a";\nexport const b = a + 1;\n', 'utf8');
      writeFileSync(
        join(repoDir, 'src/lib.rs'),
        '#[test]\nfn check() {}\n\npub fn prod() -> i32 { 1 }\n',
        'utf8',
      );
      git(['add', '.']);
      git(['commit', '-m', 'c1 initial']);

      writeFileSync(join(repoDir, 'src/a.ts'), 'export const a = 2;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c2 bump a']);

      writeFileSync(join(repoDir, 'src/a.ts'), 'export const a = 3;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c3 bump a again']);

      const prevHeadSha = git(['rev-parse', 'HEAD']);

      // 2. Bounded Rust inline-test credit (`Codex E2`): editing ONLY `prod()` AFTER `#[test] fn check() {}`
      //    must NOT set `inlineTestsChanged: true` or produce `tested-in-pr-direct`!
      git(['checkout', '-b', 'feat/rust-prod-only']);
      writeFileSync(
        join(repoDir, 'src/lib.rs'),
        '#[test]\nfn check() {}\n\npub fn prod() -> i32 { 2 }\n',
        'utf8',
      );
      git(['add', '.']);
      git(['commit', '-m', 'edit prod after test']);
      git(['checkout', 'main']);
      const rustProdPr = observeGitPullRequest(repoDir, { baseRef: 'main', headRef: 'feat/rust-prod-only' });
      const rustEntry = rustProdPr.files.find((f) => f.path === 'src/lib.rs');
      expect(rustEntry?.hasInlineTests).toBe(true);
      expect(rustEntry?.inlineTestsChanged).toBeUndefined();

      // 3. Initialize instance, advance HEAD by 1 commit (+ tag previous HEAD!), and run instrumented incremental refresh
      const initOut = JSON.parse(await execNodeCli([cliPath, 'init', repoDir, '--out', instDir]));
      expect(initOut.ok).toBe(true);

      git(['tag', 'v1.0-prev-head', prevHeadSha]);
      writeFileSync(join(repoDir, 'src/a.ts'), 'export const a = 4;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c4 advance head']);
      const newHeadSha = git(['rev-parse', 'HEAD']);

      // Instrument git invocations via a temporary read-only shim on PATH to verify NO `git log` or `git rev-list`
      // walks commits at or before `prevHeadSha` during a normal advancing-HEAD `orrery refresh` (`Codex E3`)!
      const shimDir = join(work, 'git-shim');
      const gitLogFile = join(work, 'git-calls.log');
      mkdirSync(shimDir, { recursive: true });
      const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
      const shimPath = join(shimDir, 'git');
      writeFileSync(
        shimPath,
        `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(gitLogFile)}\nexec ${JSON.stringify(realGit)} "$@"\n`,
        { mode: 0o755 },
      );

      const incRefRaw = await execNodeCli([cliPath, 'refresh', instDir], {
        env: { ...process.env, PATH: `${shimDir}:${process.env['PATH'] || '/usr/bin:/bin'}` },
      });
      const incRef = JSON.parse(incRefRaw.trim()) as {
        ok: boolean;
        incremental: boolean;
        snapshotIncremental: boolean;
        snapshotHistoryWalkedCommits: number;
        timelapseBaselineHistoryWalked: boolean;
        newCommits: number;
      };
      expect(incRef.ok).toBe(true);
      expect(incRef.incremental).toBe(true);
      expect(incRef.snapshotIncremental).toBe(true);
      expect(incRef.snapshotHistoryWalkedCommits).toBe(1);
      expect(incRef.timelapseBaselineHistoryWalked).toBe(false);
      expect(incRef.newCommits).toBe(1);

      const gitCalls = readFileSync(gitLogFile, 'utf8').split('\n').filter(Boolean);
      const fullHistoryWalks = gitCalls.filter(
        (cmd) =>
          (cmd.includes(' log ') || cmd.includes(' rev-list ')) &&
          !cmd.includes(`${prevHeadSha}..${newHeadSha}`),
      );
      expect(fullHistoryWalks).toEqual([]);

      // Compare incrementally refreshed snapshot & timelapse against cold clean reconstruction at newHeadSha (`Codex E3` + `Codex E4` tag sync!)
      const coldDir = join(work, 'inst-cold');
      const coldInit = JSON.parse(await execNodeCli([cliPath, 'init', repoDir, '--out', coldDir]));
      expect(coldInit.ok).toBe(true);
      const incManifest = JSON.parse(readFileSync(join(instDir, 'orrery.instance.json'), 'utf8')) as {
        snapshotPath: string;
        timelapsePath: string;
      };
      const coldManifest = JSON.parse(readFileSync(join(coldDir, 'orrery.instance.json'), 'utf8')) as {
        snapshotPath: string;
        timelapsePath: string;
      };
      const incSnap = JSON.parse(readFileSync(join(instDir, incManifest.snapshotPath), 'utf8'));
      const coldSnap = JSON.parse(readFileSync(join(coldDir, coldManifest.snapshotPath), 'utf8'));
      expect(incSnap.files).toEqual(coldSnap.files);

      const incTl = JSON.parse(readFileSync(join(instDir, incManifest.timelapsePath), 'utf8')) as {
        frames: Array<{ sha: string; tags?: string[] }>;
      };
      const prevFrame = incTl.frames.find((f) => f.sha === prevHeadSha);
      expect(prevFrame?.tags).toContain('v1.0-prev-head');

      // 4. Snapshot-only shallow clone deepened from depth 1 -> depth 2 (STILL shallow, SAME HEAD!) MUST re-observe commit counts (`Codex E4`)
      const shRepo = join(work, 'shallow-snap-repo');
      execFileSync('git', ['clone', '--depth', '1', `file://${repoDir}`, shRepo], { stdio: 'ignore' });
      const shInst = join(work, 'shallow-snap-inst');
      const shInit = JSON.parse(await execNodeCli([cliPath, 'init', shRepo, '--out', shInst, '--no-timelapse']));
      expect(shInit.ok).toBe(true);
      const shSnapBefore = JSON.parse(
        readFileSync(join(shInst, JSON.parse(readFileSync(join(shInst, 'orrery.instance.json'), 'utf8')).snapshotPath), 'utf8'),
      ) as { files: Array<{ path: string; commitCount: number | null }> };
      expect(shSnapBefore.files.find((f) => f.path === 'src/a.ts')?.commitCount).toBe(1);

      execFileSync('git', ['-C', shRepo, 'fetch', '--depth', '2', 'origin', 'main'], { stdio: 'ignore' });
      const shRef = JSON.parse(await execNodeCli([cliPath, 'refresh', shInst, '--no-timelapse']));
      expect(shRef.ok).toBe(true);
      expect(shRef.unchangedFastPath).toBe(false);
      expect(shRef.shallowDeepenedRebuilt).toBe(true);
      const shSnapAfter = JSON.parse(
        readFileSync(join(shInst, JSON.parse(readFileSync(join(shInst, 'orrery.instance.json'), 'utf8')).snapshotPath), 'utf8'),
      ) as { files: Array<{ path: string; commitCount: number | null }> };
      expect(shSnapAfter.files.find((f) => f.path === 'src/a.ts')?.commitCount).toBe(2);

      // 5. Start live daemon on instDir and test:
      //    (a) broken classifier.json -> `orrery refresh` notifies live daemon -> `GET /api/snapshot` reports `freshness: 'broken'` (`Claude B2`, `Codex M3`) -> recovers on valid classifier!
      //    (b) PR withheld count persistence, RFC9-29 aggregation, & conflicting-prefix target revision mismatch across POST/GET/activate/coverage (`Claude B1`, `Codex M1/M2/D2`)!
      //    (c) `orrery open --force` preserves live daemon port in `.mcp.json` AND notifies live daemon; conflicting `--port` refused (`Codex M4`, `Claude A2`)!
      const stateDir = join(instDir, '.orrery-state');
      const daemon = await createConsolidatedOrreryDaemon({
        port: 0,
        bindHost: '127.0.0.1',
        stateDir,
        snapshotPath: join(instDir, incManifest.snapshotPath),
        timelapsePath: join(instDir, incManifest.timelapsePath),
        classifierPath: join(instDir, 'classifier.json'),
        targetRepo: repoDir,
        instanceName: initOut.instanceName,
        instanceSlug: initOut.slug,
        instanceManifestPath: join(instDir, 'orrery.instance.json'),
      });
      // Write listening.json matching real `orrery serve` so auto-discovery & `open --force` find this live daemon
      writeFileSync(
        join(stateDir, 'listening.json'),
        JSON.stringify({
          port: daemon.daemon.port,
          pid: process.pid,
          host: daemon.daemon.host,
          daemonNonce: daemon.surface.daemonNonce,
          instanceName: initOut.instanceName,
          slug: initOut.slug,
        }),
        'utf8',
      );
      try {
        const base = `http://127.0.0.1:${daemon.daemon.port}`;
        const token = readFileSync(daemon.credentialPath, 'utf8').trim();
        const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

        // (a) Corrupt classifier.json -> refresh marks live daemon `broken` AND propagates to timelapse provenance (`Codex R5 M2`)!
        // Also verify running broken refresh twice never stacks duplicate `(reason)` suffixes (`agy R5 M-1`, `Claude R5 B3`)!
        const origClassifier = readFileSync(join(instDir, 'classifier.json'), 'utf8');
        writeFileSync(join(instDir, 'classifier.json'), '{ invalid json', 'utf8');
        let refreshFailed = false;
        try {
          await execNodeCli([cliPath, 'refresh', instDir]);
        } catch {
          refreshFailed = true;
        }
        expect(refreshFailed).toBe(true);
        const snapBroken = (await (await fetch(`${base}/api/snapshot`, { headers })).json()) as {
          evaluation: { freshness: string; sourceLabel: string };
        };
        expect(snapBroken.evaluation.freshness).toBe('broken');

        // Codex R5 M2: `/api/timelapse/provenance` on latest rev MUST report `freshness: 'broken'` while live snapshot is broken!
        const brokenProv = (await (
          await fetch(`${base}/api/timelapse/provenance?rev=${encodeURIComponent(newHeadSha.slice(0, 12))}`, { headers })
        ).json()) as { provenance: { freshness: string }; drawerAccess: { freshness: string } };
        expect(brokenProv.provenance.freshness).toBe('broken');
        expect(brokenProv.drawerAccess.freshness).toBe('broken');

        // Second consecutive broken refresh must NOT stack repeated reason suffixes!
        try {
          await execNodeCli([cliPath, 'refresh', instDir]);
        } catch {
          // expected
        }
        const snapBroken2 = (await (await fetch(`${base}/api/snapshot`, { headers })).json()) as {
          evaluation: { freshness: string; sourceLabel: string };
        };
        expect(snapBroken2.evaluation.freshness).toBe('broken');
        expect(snapBroken2.evaluation.sourceLabel).toBe(snapBroken.evaluation.sourceLabel);

        // Claude R5 B3: if a foreign project B is loaded via POST /api/snapshots, broken refresh on instance A
        // MUST restore instance A's last-good snapshot marked `broken` (never mislabeling foreign project B as `broken`)!
        const foreignSnap: OrrerySnapshot = {
          ...incSnap,
          projectId: 'foreign-project-b',
          projectName: 'Foreign Project B',
          evaluation: { ...incSnap.evaluation, snapshotRevision: 'f0f0f0f0f0f0', freshness: 'fresh' },
        };
        const foreignPost = await fetch(`${base}/api/snapshots`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ snapshot: foreignSnap }),
        });
        expect(foreignPost.status).toBe(201);
        try {
          await execNodeCli([cliPath, 'refresh', instDir]);
        } catch {
          // expected
        }
        const snapAfterForeignBroken = (await (await fetch(`${base}/api/snapshot`, { headers })).json()) as {
          projectId: string;
          evaluation: { freshness: string };
        };
        expect(snapAfterForeignBroken.projectId).toBe(incSnap.projectId);
        expect(snapAfterForeignBroken.evaluation.freshness).toBe('broken');

        // Restore valid classifier -> refresh recovers live daemon to `fresh`!
        writeFileSync(join(instDir, 'classifier.json'), origClassifier, 'utf8');
        const recoverOut = JSON.parse(await execNodeCli([cliPath, 'refresh', instDir]));
        expect(recoverOut.ok).toBe(true);
        expect(recoverOut.notifyStatus).toBe('notified');
        const snapRecovered = (await (await fetch(`${base}/api/snapshot`, { headers })).json()) as {
          evaluation: { freshness: string };
        };
        expect(snapRecovered.evaluation.freshness).toBe('fresh');

        // Codex R5 E1 / Claude R5 B1: refresh with nonexistent `--token-file` MUST fail cleanly
        // WITHOUT deleting committed generation artifacts referenced by `orrery.instance.json`!
        writeFileSync(join(repoDir, 'src/a.ts'), 'export const a = 4.5;\n', 'utf8');
        git(['add', '.']);
        git(['commit', '-m', 'c4.5 for missing token file check']);
        let missingTokenErr = false;
        try {
          await execNodeCli([
            cliPath,
            'refresh',
            instDir,
            '--notify-url',
            base,
            '--token-file',
            join(work, 'does-not-exist.token'),
          ]);
        } catch {
          missingTokenErr = true;
        }
        expect(missingTokenErr).toBe(true);
        const manifestAfterMissingToken = JSON.parse(readFileSync(join(instDir, 'orrery.instance.json'), 'utf8')) as {
          snapshotPath: string;
          timelapsePath: string;
        };
        expect(existsSync(join(instDir, manifestAfterMissingToken.snapshotPath))).toBe(true);
        expect(existsSync(join(instDir, manifestAfterMissingToken.timelapsePath))).toBe(true);
        // Re-sync live daemon to c4.5 so curRev below matches live HEAD cleanly
        const syncAfterToken = JSON.parse(await execNodeCli([cliPath, 'refresh', instDir]));
        expect(syncAfterToken.ok).toBe(true);
        const curLiveSha = git(['rev-parse', 'HEAD']);

        // (b) PR withheld metadata (RFC9-29 sub-threshold suppressed, Codex R5 M3), idempotent double coverage upload (Claude Eng A5),
        // & conflicting 7-char prefix mismatch across POST/GET/activate/coverage
        const fakeTok = 'ghp_1234567890abcdefghijklmnopQRSTUV';
        const curRev = curLiveSha.slice(0, 12);
        const conflictingRev = `${curRev.slice(0, 7)}${curRev[7] === 'f' ? '0' : 'f'}00000000000000000000000000000000`;
        const prPostRes = await fetch(`${base}/api/prs`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            metadata: {
              id: 'pr-r4-check',
              title: `Secret ${fakeTok}`,
              baseRef: 'main',
              headRef: 'feat/r4',
              mergeBaseSha: conflictingRev,
              headSha: 'abcdef123456',
            },
            files: [{ path: 'src/a.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
            unscreenedExcludedCount: 1,
          }),
        });
        expect(prPostRes.status).toBe(200);
        const prPost = (await prPostRes.json()) as {
          targetRevisionMatch: boolean;
          targetRevisionStatus: string;
          pr: {
            baseEvaluation: { targetRevisionStatus: string; targetRevisionNote: string | null };
            summary: {
              sec5WithheldTextCount: number | null;
              sec5WithheldTextSuppressedBelowThreshold: boolean;
              unscreenedExcludedCount: number | null;
              unscreenedSuppressedBelowThreshold: boolean;
              blastRadiusUnknown: boolean;
              impactedCallerCount: number;
            };
          };
        };
        expect(prPost.targetRevisionMatch).toBe(false);
        expect(prPost.targetRevisionStatus).toBe('mismatch');
        expect(prPost.pr.baseEvaluation.targetRevisionStatus).toBe('mismatch');
        expect(prPost.pr.summary.blastRadiusUnknown).toBe(true);
        expect(prPost.pr.summary.impactedCallerCount).toBe(0);
        // Codex R5 M3: 1 withheld text field is suppressed below RFC9-29 threshold 3!
        expect(prPost.pr.summary.sec5WithheldTextCount).toBeNull();
        expect(prPost.pr.summary.sec5WithheldTextSuppressedBelowThreshold).toBe(true);
        expect(prPost.pr.summary.unscreenedExcludedCount).toBeNull();
        expect(prPost.pr.summary.unscreenedSuppressedBelowThreshold).toBe(true);

        const prGet = (await (await fetch(`${base}/api/prs`, { headers })).json()) as {
          prs: Array<typeof prPost.pr & { id: string }>;
        };
        const listed = prGet.prs.find((p) => p.id === 'pr-r4-check');
        expect(listed?.baseEvaluation.targetRevisionStatus).toBe('mismatch');
        expect(listed?.summary.sec5WithheldTextCount).toBeNull();
        expect(listed?.summary.sec5WithheldTextSuppressedBelowThreshold).toBe(true);
        expect(listed?.summary.unscreenedExcludedCount).toBeNull();
        expect(listed?.summary.unscreenedSuppressedBelowThreshold).toBe(true);

        const prAct = (await (await fetch(`${base}/api/prs/pr-r4-check/activate`, { method: 'POST', headers })).json()) as {
          targetRevisionMatch: boolean;
          pr: typeof prPost.pr;
        };
        expect(prAct.targetRevisionMatch).toBe(false);
        expect(prAct.pr.summary.sec5WithheldTextCount).toBeNull();
        expect(prAct.pr.summary.sec5WithheldTextSuppressedBelowThreshold).toBe(true);
        expect(prAct.pr.summary.unscreenedSuppressedBelowThreshold).toBe(true);

        // Claude R5 Eng A5: posting coverage twice (each with 1 tainted evidenceRef) MUST NOT accumulate withheld count into 3!
        const covBody = JSON.stringify({
          format: 'json',
          files: { 'src/a.ts': { coveredLines: [1], uncoveredLines: [] } },
          evidenceRef: `run-${fakeTok}`,
          boundRevision: 'abcdef123456',
        });
        const cov1 = (await (
          await fetch(`${base}/api/prs/pr-r4-check/coverage`, { method: 'POST', headers, body: covBody })
        ).json()) as { pr: typeof prPost.pr };
        const cov2 = (await (
          await fetch(`${base}/api/prs/pr-r4-check/coverage`, { method: 'POST', headers, body: covBody })
        ).json()) as { pr: typeof prPost.pr };
        expect(cov1.pr.summary.sec5WithheldTextCount).toBeNull();
        expect(cov1.pr.summary.sec5WithheldTextSuppressedBelowThreshold).toBe(true);
        expect(cov2.pr.summary.sec5WithheldTextCount).toBeNull();
        expect(cov2.pr.summary.sec5WithheldTextSuppressedBelowThreshold).toBe(true);

        // (c) Advance commit + `orrery open --force` keeps live ephemeral port in `.mcp.json` AND reloads live daemon!
        writeFileSync(join(repoDir, 'src/a.ts'), 'export const a = 5;\n', 'utf8');
        git(['add', '.']);
        git(['commit', '-m', 'c5 for open force']);
        const c5Sha = git(['rev-parse', 'HEAD']);

        // Conflicting --port on repeat `orrery open` MUST fail fast!
        let conflictFailed = false;
        try {
          await execNodeCli([cliPath, 'open', repoDir, '--out', instDir, '--port', String(daemon.daemon.port === 59991 ? 59992 : 59991)]);
        } catch (err) {
          conflictFailed = String(err).includes('conflicts with requested --port');
        }
        expect(conflictFailed).toBe(true);

        const forceOut = await execNodeCli([cliPath, 'open', repoDir, '--out', instDir, '--force']);
        expect(forceOut).toContain(`http://127.0.0.1:${daemon.daemon.port}/`);
        const mcpAfterForce = JSON.parse(readFileSync(join(instDir, '.mcp.json'), 'utf8')) as {
          mcpServers: Record<string, { env: { ORRERY_SERVER_URL: string } }>;
        };
        const mcpUrl = Object.values(mcpAfterForce.mcpServers)[0]?.env.ORRERY_SERVER_URL;
        expect(mcpUrl).toBe(`http://127.0.0.1:${daemon.daemon.port}`);
        const snapAfterForce = (await (await fetch(`${base}/api/snapshot`, { headers })).json()) as {
          evaluation: { snapshotRevision: string };
        };
        expect(snapAfterForce.evaluation.snapshotRevision).toBe(c5Sha.slice(0, 12));
      } finally {
        await daemon.close();
      }
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }, 120_000);

  it('verifies rolling-window --max-commits incremental advance, Git PR spec-vs-test classification, and ambiguous/historical revision resolution (Codex R5 E2/M1, agy R5 E-2)', async () => {
    const work = makeTempDir('orrery-post-r5-');
    try {
      const repoDir = join(work, 'repo');
      mkdirSync(join(repoDir, 'src'), { recursive: true });
      const git = (args: string[]): string =>
        execFileSync('git', ['-C', repoDir, ...args], {
          encoding: 'utf8',
          env: {
            ...process.env,
            GIT_AUTHOR_NAME: 'Test',
            GIT_AUTHOR_EMAIL: 't@example.com',
            GIT_COMMITTER_NAME: 'Test',
            GIT_COMMITTER_EMAIL: 't@example.com',
          },
        }).trim();

      git(['init', '-b', 'main']);
      writeFileSync(join(repoDir, 'src/design.ts'), 'export const v = 1;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c1']);
      writeFileSync(join(repoDir, 'src/design.ts'), 'export const v = 2;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c2']);
      writeFileSync(join(repoDir, 'src/design.ts'), 'export const v = 3;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c3']);
      const c3Sha = git(['rev-parse', 'HEAD']);

      const cliPath = resolve(REPO_ROOT, 'apps/orrery-study/orrery-cli.mjs');
      const winInst = join(work, 'win-inst');
      const winInit = JSON.parse(await execNodeCli([cliPath, 'init', repoDir, '--out', winInst, '--max-commits', '3']));
      expect(winInit.ok).toBe(true);
      expect(winInit.timelapseFrames).toBe(3);

      // Advance by 1 commit beyond full `--max-commits 3` rolling window and assert ZERO full history walks (`Codex R5 E2`)!
      writeFileSync(join(repoDir, 'src/design.ts'), 'export const v = 4;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'c4']);
      const c4Sha = git(['rev-parse', 'HEAD']);

      const shimDir = join(work, 'git-shim');
      mkdirSync(shimDir, { recursive: true });
      const gitLogFile = join(work, 'git-rolling.log');
      const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
      const shimPath = join(shimDir, 'git');
      writeFileSync(
        shimPath,
        `#!/bin/sh\necho "$*" >> ${JSON.stringify(gitLogFile)}\nexec ${JSON.stringify(realGit)} "$@"\n`,
        { mode: 0o755 },
      );
      const rollRef = JSON.parse(
        await execNodeCli([cliPath, 'refresh', winInst], {
          env: { ...process.env, PATH: `${shimDir}:${process.env.PATH ?? ''}` },
        }),
      );
      expect(rollRef.ok).toBe(true);
      expect(rollRef.incremental).toBe(true);
      expect(rollRef.newCommits).toBe(1);
      expect(rollRef.rollingWindowReanchored).toBe(true);
      expect(rollRef.timelapseBaselineHistoryWalked).toBe(false);
      expect(rollRef.timelapseFrames).toBe(3);

      const gitCalls = readFileSync(gitLogFile, 'utf8').split('\n').filter(Boolean);
      const priorWalks = gitCalls.filter(
        (cmd) =>
          (cmd.includes(' log ') || cmd.includes(' rev-list ')) &&
          !cmd.includes(`${c3Sha}..${c4Sha}`),
      );
      expect(priorWalks).toEqual([]);

      // Verify sliced timelapse matches a cold `--max-commits 3` capture cleanly
      const coldWin = join(work, 'win-cold');
      const coldWinInit = JSON.parse(await execNodeCli([cliPath, 'init', repoDir, '--out', coldWin, '--max-commits', '3']));
      expect(coldWinInit.ok).toBe(true);
      const incWinManifest = JSON.parse(readFileSync(join(winInst, 'orrery.instance.json'), 'utf8')) as {
        timelapsePath: string;
      };
      const coldWinManifest = JSON.parse(readFileSync(join(coldWin, 'orrery.instance.json'), 'utf8')) as {
        timelapsePath: string;
      };
      const incWinTl = JSON.parse(readFileSync(join(winInst, incWinManifest.timelapsePath), 'utf8')) as {
        frames: Array<{ sha: string; commitNumber: number }>;
      };
      const coldWinTl = JSON.parse(readFileSync(join(coldWin, coldWinManifest.timelapsePath), 'utf8')) as {
        frames: Array<{ sha: string; commitNumber: number }>;
      };
      expect(incWinTl.frames.map((f) => f.sha)).toEqual(coldWinTl.frames.map((f) => f.sha));
      expect(incWinTl.frames.map((f) => f.commitNumber)).toEqual(coldWinTl.frames.map((f) => f.commitNumber));

      // agy R5 E-2: real Git PR via `observeGitPullRequest` touching `openspec/specs/*/spec.md` + `docs/specs/design.md` + `src/design.ts`
      git(['checkout', '-b', 'feat/spec-check']);
      mkdirSync(join(repoDir, 'openspec/specs/core'), { recursive: true });
      mkdirSync(join(repoDir, 'docs/specs'), { recursive: true });
      writeFileSync(join(repoDir, 'openspec/specs/core/spec.md'), '# Spec\n', 'utf8');
      writeFileSync(join(repoDir, 'docs/specs/design.md'), '# Design Spec\n', 'utf8');
      writeFileSync(join(repoDir, 'src/design.ts'), 'export const v = 5;\n', 'utf8');
      git(['add', '.']);
      git(['commit', '-m', 'touch spec and code']);

      const observedPr = observeGitPullRequest(repoDir, { baseRef: 'main', headRef: 'feat/spec-check' });
      expect(observedPr.files.find((f) => f.path === 'openspec/specs/core/spec.md')?.resourceKind).toBe('spec');
      expect(observedPr.files.find((f) => f.path === 'docs/specs/design.md')?.resourceKind).toBe('doc');
      expect(observedPr.files.find((f) => f.path === 'src/design.ts')?.resourceKind).toBe('code');

      // Codex R5 M1: `resolveSnapshotForRequest` must reject BOTH ambiguous 7-char prefixes matching active + historical
      // AND full SHAs conflicting after a historical frame's 12-char `shortSha`!
      const ambigSnapPath = join(work, 'ambig-snap.json');
      const ambigTlPath = join(work, 'ambig-tl.json');
      const ambigStateDir = join(work, 'ambig-state');
      mkdirSync(ambigStateDir, { recursive: true });
      const activeSnap: OrrerySnapshot = {
        schemaVersion: 'map-snapshot/1.0',
        projectId: 'ambig-demo',
        projectName: 'Ambig Demo',
        selfObservation: false,
        evaluation: {
          snapshotRevision: 'abcdef120001',
          capturedAt: '2026-12-27T00:00:00Z',
          asOfInstant: '2026-12-27T00:00:00Z',
          sourceLabel: 'git@abcdef120001',
          freshness: 'fresh',
        },
        capabilities: [{ id: 'core', name: 'Core', declaredBy: 'spec.md' }],
        files: [
          {
            id: 'f1',
            path: 'src/design.ts',
            resourceKind: 'code',
            language: 'typescript',
            lineCount: 10,
            sizeBytes: 200,
            commitCount: 2,
            lastCommitDaysAgo: 1,
            hasPairedTest: false,
            testFileCount: 0,
            testLinkage: 'none',
            imports: [],
            capabilityIds: ['core'],
          },
        ],
        secretExclusions: {
          sealedZoneCount: 0,
          minimumAggregationThreshold: 3,
          suppressedBelowThreshold: false,
          excludedPathDigests: [],
        },
      };
      const ambigTl = {
        schemaVersion: 'map-timelapse/2.0',
        projectId: 'ambig-demo',
        projectName: 'Ambig Demo',
        headRevision: 'abcdef120001',
        headFullSha: 'abcdef120001aaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        totalCommits: 2,
        frames: [
          {
            frameIndex: 0,
            commitNumber: 1,
            sha: 'abcdef129999bbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            shortSha: 'abcdef129999',
            epoch: 1_798_000_000,
            iso: '2026-12-20T00:00:00Z',
            day: '2026-12-20',
            author: 'a',
            subject: 'hist',
            filesTouched: 1,
            insertions: 10,
            deletions: 0,
            codeFilesCount: 1,
            codeLoc: 10,
            specCount: 0,
            isDayEnd: true,
            isLatest: false,
            supersededBy: 'abcdef120001',
            capsUpsert: activeSnap.capabilities,
            upserts: [{ ...activeSnap.files[0], lastEpoch: 1_798_000_000 }],
          },
          {
            frameIndex: 1,
            commitNumber: 2,
            sha: 'abcdef120001aaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            shortSha: 'abcdef120001',
            epoch: 1_798_100_000,
            iso: '2026-12-21T00:00:00Z',
            day: '2026-12-21',
            author: 'a',
            subject: 'head',
            filesTouched: 1,
            insertions: 10,
            deletions: 0,
            codeFilesCount: 1,
            codeLoc: 10,
            specCount: 0,
            isDayEnd: true,
            isLatest: true,
            supersededBy: null,
            upserts: [{ ...activeSnap.files[0], lastEpoch: 1_798_100_000 }],
          },
        ],
      };
      writeFileSync(ambigSnapPath, JSON.stringify(activeSnap), 'utf8');
      writeFileSync(ambigTlPath, JSON.stringify(ambigTl), 'utf8');

      const ambigDaemon = await createConsolidatedOrreryDaemon({
        port: 0,
        bindHost: '127.0.0.1',
        stateDir: ambigStateDir,
        snapshotPath: ambigSnapPath,
        timelapsePath: ambigTlPath,
      });
      try {
        const ambigBase = `http://127.0.0.1:${ambigDaemon.daemon.port}`;
        const ambigTok = readFileSync(ambigDaemon.credentialPath, 'utf8').trim();
        const ambigHeaders = { authorization: `Bearer ${ambigTok}`, 'content-type': 'application/json' };

        // Case 1: 7-char prefix `abcdef1` matches BOTH active (`abcdef120001`) AND historical (`abcdef129999`) -> mismatch!
        const resAmbig = (await (
          await fetch(`${ambigBase}/api/prs`, {
            method: 'POST',
            headers: ambigHeaders,
            body: JSON.stringify({
              metadata: { id: 'pr-ambig-7', title: 'Ambig 7', baseRef: 'main', headRef: 'feat/1', mergeBaseSha: 'abcdef1' },
              files: [{ path: 'src/design.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
            }),
          })
        ).json()) as { targetRevisionStatus: string; pr: { summary: { blastRadiusUnknown: boolean } } };
        expect(resAmbig.targetRevisionStatus).toBe('mismatch');
        expect(resAmbig.pr.summary.blastRadiusUnknown).toBe(true);

        // Case 2: full SHA sharing historical 12-char `shortSha` (`abcdef129999`) but conflicting after char 12 -> mismatch!
        const resConflictFull = (await (
          await fetch(`${ambigBase}/api/prs`, {
            method: 'POST',
            headers: ambigHeaders,
            body: JSON.stringify({
              metadata: {
                id: 'pr-conflict-full',
                title: 'Conflict Full',
                baseRef: 'main',
                headRef: 'feat/2',
                mergeBaseSha: 'abcdef129999cccccccccccccccccccccccccccc',
              },
              files: [{ path: 'src/design.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
            }),
          })
        ).json()) as { targetRevisionStatus: string; pr: { summary: { blastRadiusUnknown: boolean } } };
        expect(resConflictFull.targetRevisionStatus).toBe('mismatch');
        expect(resConflictFull.pr.summary.blastRadiusUnknown).toBe(true);
      } finally {
        await ambigDaemon.close();
      }
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }, 120_000);
});
