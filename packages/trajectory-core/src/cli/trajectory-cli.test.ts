import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TRAJECTORY_CLIENT_JS } from '../core/client-source.js';
import { toSiteContract } from '../core/site-contract.js';
import { benchmarkSynthetic, buildSyntheticSnapshot } from './benchmark.js';
import { normalizeBeadsIssues } from './collect-beads.js';
import { parseGitHubSlug } from './collect-github.js';
import { exportProfile02 } from './export-v02.js';
import { buildSnapshot, runCli } from './main.js';
import { assertOutsideRepo, sanitizeRepoUrl } from './paths.js';
import { createScreener } from './screen.js';
import { isAllowedBindHost, startLocalServer, writeFileAtomic } from './serve.js';

function createTempGitRepo(root: string): string {
  const repo = join(root, 'target-repo');
  mkdirSync(repo, { recursive: true });
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
  git('init', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test User');
  git('remote', 'add', 'origin', 'https://user:token@github.com/example/target-repo.git');
  writeFileSync(join(repo, 'README.md'), '# Target Repo\n');
  git('add', 'README.md');
  git('commit', '-m', 'feat: wire proj-1 and my-project-ab1 + PROJ-7 groundwork');
  return repo;
}

describe('@syzygy/trajectory-core CLI & security boundaries', () => {
  it('enforces SEC-1 loopback bind, SEC-4 symlink/subfolder containment, atomic writes, and URL sanitization', () => {
    // SEC-1: plain unauthenticated HTTP is restricted strictly to loopback.
    expect(isAllowedBindHost('127.0.0.1')).toBe(true);
    expect(isAllowedBindHost('localhost')).toBe(true);
    expect(isAllowedBindHost('::1')).toBe(true);
    expect(isAllowedBindHost('100.70.169.117')).toBe(false);
    expect(isAllowedBindHost('0.0.0.0')).toBe(false);
    expect(isAllowedBindHost('::')).toBe(false);
    expect(isAllowedBindHost('8.8.8.8')).toBe(false);

    // URL credential/query/SCP/SSH sanitization.
    expect(sanitizeRepoUrl('https://tok:sec@github.com/org/repo.git?x=1')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('git@github.com:org/repo.git')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('ssh://git@github.com/org/repo.git')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('git@tok:secret@github.com:org/repo.git')).toBeUndefined();
    expect(sanitizeRepoUrl('git@github.com:org/repo?token=ghp_12345678901234567890123456')).toBeUndefined();

    // Verify client/trajectory-client.js stays byte-exact with embedded client-source.ts.
    const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const diskClient = readFileSync(join(pkgRoot, 'client', 'trajectory-client.js'), 'utf8');
    expect(TRAJECTORY_CLIENT_JS).toBe(diskClient);

    const root = mkdtempSync(join(tmpdir(), 'traj-sec4-'));
    try {
      const repo = createTempGitRepo(root);
      const subDir = join(repo, 'docs');
      mkdirSync(subDir, { recursive: true });
      const outside = join(root, 'outside');
      mkdirSync(outside, { recursive: true });
      const outsideFile = join(outside, 'existing.json');
      writeFileSync(outsideFile, '{}');

      // Direct inside repo refused.
      expect(() => assertOutsideRepo(join(repo, 'out'), repo)).toThrow(/SEC-4/);
      // Subfolder target -> sibling inside enclosing Git repo refused.
      expect(() => assertOutsideRepo(join(repo, 'site'), subDir)).toThrow(/SEC-4/);
      // Symlink inside repo pointing outside refused (parent dir is inside repo -> atomic temp file hazard).
      const inRepoLink = join(repo, 'site.json');
      symlinkSync(outsideFile, inRepoLink);
      expect(() => assertOutsideRepo(inRepoLink, repo)).toThrow(/SEC-4/);
      // Dangling symlink outside repo pointing into repo refused.
      const danglingToRepo = join(outside, 'to-repo');
      symlinkSync(join(repo, 'nonexistent-dir'), danglingToRepo);
      expect(() => assertOutsideRepo(danglingToRepo, repo)).toThrow(/SEC-4/);
      expect(() => assertOutsideRepo(join(danglingToRepo, 'sub'), repo)).toThrow(/SEC-4/);
      // Legitimate outside path allowed.
      expect(() => assertOutsideRepo(join(outside, 'clean-out'), repo)).not.toThrow();

      // Atomic write cleans up tmpfile on rename error.
      const blockerDir = join(outside, 'target-is-dir');
      mkdirSync(blockerDir);
      expect(() => writeFileAtomic(blockerDir, 'hello')).toThrow();
      expect(readdirSync(outside).filter((n) => n.includes('.tmp.'))).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('withholds secrets, quoted/JSON creds, malformed IDs, and blank labels cleanly (SEC-5)', () => {
    const screener = createScreener();
    expect(screener.prose('Normal engineering note.')).toBe('Normal engineering note.');
    expect(screener.prose(undefined)).toBeUndefined();
    expect(screener.prose('api_key=sk-live-secretvalue123456')).toBeNull();
    expect(screener.prose('line1\npassword = \n supersecret99')).toBeNull();
    expect(screener.prose('Authorization: "Bearer supersecret123"')).toBeNull();
    expect(screener.prose('{"password":"supersecret99"}')).toBeNull();
    expect(screener.prose('<script>alert(1)</script>')).toBeNull();
    expect(screener.short('bad\uD800surrogate')).toBeNull();
    expect(screener.id('<img src=x onerror=alert(1)>')).toBeNull();
    expect(screener.id('proj-1.2')).toBe('proj-1.2');
    expect(screener.title('Bearer abcdefghijklmnopqrstuvwxyz').withheld).toBe(true);
    expect(screener.title('').missing).toBe(true);

    // Blank labels in Beads must be omitted (never serialized to JSON null = withheld), and unsafe IDs rejected fail-closed.
    const sc2 = createScreener();
    const norm = normalizeBeadsIssues(
      [
        { id: '<img src=x onerror=alert(1)>', title: 'Evil ID', status: 'open' },
        { id: 'ok-1', title: 'Valid item', status: 'open', labels: ['', '   ', 'api_key=sk-1234567890', 'core'] },
      ],
      new Set(['ok-1']),
      sc2,
      { tracker: 'fixture' },
    );
    expect(norm.items.map((i) => i.id)).toEqual(['ok-1']);
    expect(norm.populationComplete).toBe(false);
    expect(norm.trackerStatus).toBe('partial');
    const roundtrip = JSON.parse(JSON.stringify(norm.details['ok-1']!.labels)) as Array<string | null>;
    expect(roundtrip).toEqual([null, 'core']);
  });

  it('builds deterministic snapshots with token commit matching, stable digest across --since, and SEC-4 CLI guards', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-cli-'));
    try {
      const repo = createTempGitRepo(root);
      const fixture = {
        issues: [
          {
            id: 'proj-e1',
            title: 'Core epic',
            issue_type: 'epic',
            status: 'open',
            priority: 1,
            created_at: '2026-12-01T00:00:00Z',
            labels: ['core'],
          },
          {
            id: 'proj-1',
            title: 'Implement core reader',
            issue_type: 'feature',
            status: 'open',
            priority: 2,
            created_at: '2026-12-02T00:00:00Z',
            description: 'password=supersecretvalue99',
            dependencies: [{ type: 'parent-child', depends_on_id: 'proj-e1' }],
          },
          {
            id: 'my-project-ab1',
            title: 'Multi-hyphen ID item',
            issue_type: 'task',
            status: 'open',
            created_at: '2026-12-03T00:00:00Z',
          },
          {
            id: 'PROJ-7',
            title: 'Uppercase ID item',
            issue_type: 'task',
            status: 'open',
            created_at: '2026-12-03T00:00:00Z',
          },
        ],
        readyIds: ['proj-1'],
      };
      const snap1 = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000Z', fixture });
      const snap2 = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        fixture: { ...fixture, issues: [...fixture.issues].reverse() },
      });
      // Re-running with --since must produce the EXACT SAME content digest (VIS-7).
      const snapWithSince = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-11T00:00:00.000Z',
        fixture,
        sinceSnapshot: snap1,
      });
      expect(snap1.digest).toBe(snap2.digest);
      expect(snapWithSince.digest).toBe(snap1.digest);
      expect(snap1.project.repoUrl).toBe('https://github.com/example/target-repo');
      // 1 commit mentions 3 distinct IDs -> commitsMatchingItems === 1, itemsWithCommits === 3.
      expect(snap1.coverage.commitsMatchingItems).toBe(1);
      expect(snap1.coverage.itemsWithCommits).toBe(3);
      expect(snap1.items.find((i) => i.id === 'my-project-ab1')?.refs).toHaveLength(1);
      expect(snap1.items.find((i) => i.id === 'PROJ-7')?.refs).toHaveLength(1);
      expect(snap1.items.find((i) => i.id === 'PROJ-7')?.priority).toBeNull();
      expect(snap1.details['proj-1']?.description).toBeNull();

      const outDir = join(root, 'out');
      const code = await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history', '--site-json', join(outDir, 'trajectory.json')]);
      expect(code).toBe(0);
      expect(existsSync(join(outDir, 'index.html'))).toBe(true);
      expect(existsSync(join(outDir, 'snapshot.json'))).toBe(true);
      expect(existsSync(join(outDir, 'trajectory.json'))).toBe(true);
      const status = execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' });
      expect(status.trim()).toBe('');

      const firstSnap = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as { previous?: string; recentCommits?: unknown[]; coverage: { trackerStatus: string } };
      expect(firstSnap.previous).toBeUndefined();
      expect(firstSnap.recentCommits?.length).toBeGreaterThanOrEqual(1);
      expect(firstSnap.coverage.trackerStatus).toBe('not-attempted');

      // Re-running into the same output dir auto-loads prior snapshot.json as --since.
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history'])).toBe(0);
      const secondSnap = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as { previous?: string };
      expect(secondSnap.previous).toBeTruthy();

      // Re-running a third time on an unchanged repo preserves the prior window rather than collapsing it.
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history'])).toBe(0);
      const thirdPreserved = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as { previous?: string };
      expect(thirdPreserved.previous).toBe(secondSnap.previous);

      // --no-since disables automatic prior delta loading.
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history', '--no-since'])).toBe(0);
      const fourthSnap = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as { previous?: string };
      expect(fourthSnap.previous).toBeUndefined();

      // Export-site into the observed checkout (matching HEAD) is refused by SEC-4.
      expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(repo, 'leaked.json')])).toBe(1);
      expect(existsSync(join(repo, 'leaked.json'))).toBe(false);

      // Fail-fast checks: invalid --host, colliding --site-json, flag-swallowing --out --serve.
      const badHostDir = join(root, 'never-created');
      expect(await runCli([repo, '--tracker', 'git-only', '--out', badHostDir, '--serve', '--host', '100.70.169.117'])).toBe(1);
      expect(existsSync(badHostDir)).toBe(false);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--site-json', join(outDir, 'snapshot.json')])).toBe(1);
      expect(await runCli(['status', repo, '--out', outDir])).toBe(0);
      expect(await runCli(['list'])).toBe(0);
      expect(await runCli([repo, '--tracker', 'bogus'])).toBe(1);

      const site = JSON.parse(readFileSync(join(outDir, 'trajectory.json'), 'utf8')) as { contract: number; surface: string; coverage: { total: number | null }; sources: Array<{ id: string; status: string }> };
      expect(site.contract).toBe(1);
      expect(site.surface).toBe('trajectory');
      expect(site.coverage.total).toBeNull();
      expect(site.sources.find((s) => s.id === 'tracker')?.status).toBe('not-attempted');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('collects GitHub issues/PRs honestly (with truncation & screening before classification) and passes Profile 0.2 boundary stress', async () => {
    expect(parseGitHubSlug('https://github.com/acme/widget')).toBe('acme/widget');
    expect(parseGitHubSlug('https://gitlab.com/acme/widget')).toBeUndefined();
    expect(parseGitHubSlug('https://github.com/--bad/repo')).toBeUndefined();

    const root = mkdtempSync(join(tmpdir(), 'traj-gh-v02-'));
    try {
      const repo = createTempGitRepo(root);
      const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
      writeFileSync(join(repo, 'feature.txt'), 'ok\n');
      git('add', 'feature.txt');
      git('commit', '-m', 'fix: close #42 and land PR #7');

      const snap = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        githubFixture: {
          issues: [
            {
              number: 42,
              title: 'Resolve tailnet bind check',
              state: 'OPEN',
              labels: [{ name: 'bug' }, { name: 'P0' }, { name: 'blocked' }, { name: 'api_key=p3_secret12345' }],
              author: { login: 'alice' },
              assignees: [{ login: 'bob' }],
              body: 'Needs owner confirmation.',
              createdAt: '2026-12-01T00:00:00Z',
            },
            {
              number: 43,
              title: 'Untriaged unlabeled issue',
              state: 'OPEN',
              // Withheld label carrying P1 must NOT affect derived priority (stays null!).
              labels: [{ name: 'secret=P1_leakedvalue' }],
              author: { login: 'alice' },
              createdAt: '2026-12-02T00:00:00Z',
            },
          ],
          prs: [
            {
              number: 7,
              title: 'Bearer supersecrettoken12345',
              state: 'MERGED',
              isDraft: false,
              labels: [{ name: 'enhancement' }],
              author: { login: 'carol' },
              body: 'Implements fix.',
              createdAt: '2026-12-02T00:00:00Z',
              mergedAt: '2026-12-05T00:00:00Z',
            },
            {
              number: 8,
              title: 'Draft streaming support',
              state: 'OPEN',
              isDraft: true,
              labels: [],
              author: { login: 'dave' },
              createdAt: '2026-12-06T00:00:00Z',
            },
          ],
        },
      });
      expect(snap.items.map((i) => i.id)).toEqual(['gh-42', 'gh-43', 'pr-7', 'pr-8']);
      expect(snap.items.find((i) => i.id === 'gh-42')?.priority).toBe(0);
      expect(snap.items.find((i) => i.id === 'gh-42')?.status).toBe('blocked');
      expect(snap.items.find((i) => i.id === 'gh-42')?.nativeKind).toBe('issue');
      // Unlabeled/withheld-label issue must NOT get invented priority or ready=true.
      expect(snap.items.find((i) => i.id === 'gh-43')?.priority).toBeNull();
      expect(snap.items.find((i) => i.id === 'gh-43')?.ready).toBeNull();
      expect(snap.items.find((i) => i.id === 'pr-7')?.titleWithheld).toBe(true);
      expect(snap.items.find((i) => i.id === 'pr-7')?.nativeKind).toBe('pr');
      expect(snap.details['pr-7']?.close_reason).toMatch(/not independent verification/i);
      expect(snap.items.find((i) => i.id === 'pr-8')?.status).toBe('proposed');

      // Site contract uses work:gh/42 and work:gh-pr/7 (no work:gh/gh-42 stutter).
      const site = toSiteContract(snap);
      expect(site.entities.some((e) => e.id === 'work:gh/42')).toBe(true);
      expect(site.entities.some((e) => e.id === 'work:gh-pr/7')).toBe(true);

      // Truncated GitHub list reports populationComplete: false, coverage.total: null, and Partial in Profile 0.2.
      const capped = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        githubFixture: {
          maxIssues: 1,
          issues: [{ number: 1, title: 'Only fetched one', state: 'OPEN', createdAt: '2026-12-01T00:00:00Z' }],
          prs: [],
        },
      });
      expect(capped.coverage.populationComplete).toBe(false);
      expect(capped.coverage.trackerStatus).toBe('partial');
      expect(toSiteContract(capped).coverage.total).toBeNull();
      expect(exportProfile02(capped).coverage).toBe('Partial');

      // Validate Profile 0.2 export against the real apps/trajectory-study/v02 verifier!
      const v02InputUrl = new URL('../../../../apps/trajectory-study/v02/input.mjs', import.meta.url).href;
      const v02ProjectUrl = new URL('../../../../apps/trajectory-study/v02/project.mjs', import.meta.url).href;
      const v02Input = (await import(v02InputUrl)) as {
        native(text: string): unknown[];
        resolve(rows: unknown[], authority: { capture: string; identity: string; issuers: string[] }): { rows: unknown[] };
      };
      const v02Project = (await import(v02ProjectUrl)) as {
        project02(rows: unknown[]): { profile: string; coverage: string; items: Array<{ id: string }>; revision: string };
      };

      const exported = exportProfile02(snap);
      expect(exported.coverage).toBe('Complete');
      expect(exported.tripleCount).toBeLessThanOrEqual(900);
      const projected = v02Project.project02(v02Input.resolve(v02Input.native(exported.ntriples), exported.authority).rows);
      expect(projected.profile).toBe('0.2');
      expect(projected.coverage).toBe('Complete');
      expect(projected.items).toHaveLength(4);

      // Repeated capture at a later timestamp produces a distinct capture IRI & revision.
      const laterExport = exportProfile02({ ...snap, at: '2026-12-11T00:00:00.000Z' });
      expect(laterExport.authority.capture).not.toBe(exported.authority.capture);

      // Boundary stress: >500 char project name + secret in name/status + 120 items must still pass real verifier!
      const stressSnap = buildSyntheticSnapshot(120);
      stressSnap.project.name = `proj-api_key=sk-secret999999-${'x'.repeat(550)}`;
      stressSnap.items[0]!.status = 'Bearer secretstatus9999';
      const stressExport = exportProfile02(stressSnap);
      expect(stressExport.coverage).toBe('Partial');
      expect(stressExport.tripleCount).toBeLessThanOrEqual(900);
      expect(stressExport.ntriples).not.toContain('sk-secret999999');
      expect(stressExport.ntriples).not.toContain('secretstatus9999');
      const stressProj = v02Project.project02(v02Input.resolve(v02Input.native(stressExport.ntriples), stressExport.authority).rows);
      expect(stressProj.coverage).toBe('Partial');
      expect(stressProj.items.length).toBe(stressExport.includedItems);

      const snapFile = join(root, 'snap.json');
      const v02Dir = join(root, 'v02-out');
      writeFileSync(snapFile, JSON.stringify(snap));
      expect(await runCli(['export-v02', snapFile, '--out', v02Dir])).toBe(0);
      expect(existsSync(join(v02Dir, 'snapshot.nt'))).toBe(true);
      expect(existsSync(join(v02Dir, 'authority.json'))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('hardens preview server (Origin, Content-Type, 409 conflict, write failure survival, single-writer lock) and benchmarks chains', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-srv-'));
    try {
      const started = await startLocalServer({
        html: '<!doctype html><title>ok</title>',
        outDir: root,
        validIds: new Set(['proj-1']),
        host: '127.0.0.1',
        port: 0,
      });
      try {
        // Second server on same outDir is rejected by single-writer lockfile.
        await expect(
          startLocalServer({ html: '<!doctype html>', outDir: root, validIds: new Set(['proj-1']), host: '127.0.0.1', port: 0 }),
        ).rejects.toThrow(/already owns|lock/i);

        // Query string on / works and carries CSP.
        const pageRes = await fetch(`${started.url}?tab=mix`);
        expect(pageRes.status).toBe(200);
        expect(pageRes.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");

        // Cross-origin request is rejected with 403 (SEC-1).
        const badOrigin = await fetch(`${started.url}feedback`, {
          headers: { 'X-Trajectory': 'feedback-v1', Origin: 'https://evil.example' },
        });
        expect(badOrigin.status).toBe(403);

        // Missing custom header -> 403; wrong Content-Type -> 415.
        expect((await fetch(`${started.url}feedback`)).status).toBe(403);
        const wrongCt = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { 'X-Trajectory': 'feedback-v1', 'Content-Type': 'text/plain' },
          body: '{}',
        });
        expect(wrongCt.status).toBe(415);

        const oversize = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { 'X-Trajectory': 'feedback-v1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'x'.repeat(5000) }),
        });
        expect(oversize.status).toBe(413);

        const withheld = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { 'X-Trajectory': 'feedback-v1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Concern', request: 'a'.repeat(32), text: 'api_key=sk-1234567890' }),
        });
        expect(withheld.status).toBe(422);

        const ok = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { 'X-Trajectory': 'feedback-v1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Check retry bound.' }),
        });
        expect(ok.status).toBe(200);

        // Identical retry -> 200 idempotent; conflicting payload on same request key -> 409 Conflict!
        const dup = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { 'X-Trajectory': 'feedback-v1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Check retry bound.' }),
        });
        expect(dup.status).toBe(200);
        const conflict = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { 'X-Trajectory': 'feedback-v1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Different text!' }),
        });
        expect(conflict.status).toBe(409);

        const list = (await (await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1' } })).json()) as unknown[];
        expect(list).toHaveLength(1);

        // Write failure (read-only outDir) returns 500 without crashing the server and leaves zero .tmp files.
        chmodSync(root, 0o500);
        try {
          const ioErr = await fetch(`${started.url}feedback`, {
            method: 'POST',
            headers: { 'X-Trajectory': 'feedback-v1', 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: 'proj-1', intent: 'Context', request: 'c'.repeat(32), text: 'Should return 500 cleanly.' }),
          });
          expect(ioErr.status).toBe(500);
          // Server still healthy after failed write!
          expect((await fetch(started.url)).status).toBe(200);
        } finally {
          chmodSync(root, 0o700);
        }

        // Corrupt entry `[null]` in feedback-notes.json fails visibly (500) without crashing or overwriting.
        writeFileSync(join(root, 'feedback-notes.json'), '[null]');
        expect((await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1' } })).status).toBe(500);
        expect(readFileSync(join(root, 'feedback-notes.json'), 'utf8')).toBe('[null]');
      } finally {
        await new Promise<void>((res) => started.server.close(() => res()));
      }
      expect(existsSync(join(root, 'feedback-notes.lock'))).toBe(false);

      // Invalid CLI flags are rejected loudly without crashing.
      expect(await runCli(['benchmark', '--max-commits', 'abc'])).toBe(1);

      const rows = await benchmarkSynthetic([100, 1000, 5000]);
      expect(rows.some((r) => r.label === 'live-chain-4000')).toBe(true);
      expect(rows.every((r) => r.validationIssues === 0 && r.offlineAssetClean && r.noScriptBreakout)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
