import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { benchmarkSynthetic, buildSyntheticSnapshot } from './benchmark.js';
import { parseGitHubSlug } from './collect-github.js';
import { exportProfile02 } from './export-v02.js';
import { buildSnapshot, runCli } from './main.js';
import { assertOutsideRepo, sanitizeRepoUrl } from './paths.js';
import { createScreener } from './screen.js';
import { isAllowedBindHost, startLocalServer } from './serve.js';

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
  git('commit', '-m', 'feat: wire proj-1 streaming groundwork');
  return repo;
}

describe('@syzygy/trajectory-core CLI & security boundaries', () => {
  it('enforces SEC-1 bind restrictions, SEC-4 outside-repo output, and URL credential stripping', () => {
    expect(isAllowedBindHost('127.0.0.1')).toBe(true);
    expect(isAllowedBindHost('localhost')).toBe(true);
    expect(isAllowedBindHost('::1')).toBe(true);
    expect(isAllowedBindHost('100.70.169.117')).toBe(true);
    expect(isAllowedBindHost('0.0.0.0')).toBe(false);
    expect(isAllowedBindHost('::')).toBe(false);
    expect(isAllowedBindHost('8.8.8.8')).toBe(false);

    expect(sanitizeRepoUrl('https://tok:sec@github.com/org/repo.git?x=1')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('git@github.com:org/repo.git')).toBe('https://github.com/org/repo');

    const root = mkdtempSync(join(tmpdir(), 'traj-sec4-'));
    try {
      const repo = createTempGitRepo(root);
      expect(() => assertOutsideRepo(join(repo, 'out'), repo)).toThrow(/SEC-4/);
      expect(() => assertOutsideRepo(join(root, 'outside'), repo)).not.toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('withholds secrets and active content fail-closed without double-counting titles (SEC-5)', () => {
    const screener = createScreener();
    expect(screener.prose('Normal engineering note.')).toBe('Normal engineering note.');
    expect(screener.prose(undefined)).toBeUndefined();
    expect(screener.prose('api_key=sk-live-secretvalue123456')).toBeNull();
    expect(screener.prose('line1\npassword = \n supersecret99')).toBeNull();
    expect(screener.prose('<script>alert(1)</script>')).toBeNull();
    expect(screener.short('bad\uD800surrogate')).toBeNull();
    expect(screener.title('Bearer abcdefghijklmnopqrstuvwxyz').withheld).toBe(true);
    expect(screener.counts.withheldFields).toBe(4);
    expect(screener.counts.withheldTitles).toBe(1);
  });

  it('builds a deterministic snapshot from a real temp Git repo + fixture Beads and exports site JSON', async () => {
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
        ],
        readyIds: ['proj-1'],
      };
      const snap1 = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000Z', fixture });
      const snap2 = await buildSnapshot({
        repoPath: repo,
        asOfIso: '2026-12-10T00:00:00.000Z',
        fixture: { ...fixture, issues: [...fixture.issues].reverse() },
      });
      expect(snap1.digest).toBe(snap2.digest);
      expect(snap1.project.repoUrl).toBe('https://github.com/example/target-repo');
      expect(snap1.items.find((i) => i.id === 'proj-1')?.refs).toHaveLength(1);
      expect(snap1.details['proj-1']?.description).toBeNull();
      expect(snap1.coverage.withheldFields).toBe(1);

      const outDir = join(root, 'out');
      const code = await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history', '--site-json', join(outDir, 'trajectory.json')]);
      expect(code).toBe(0);
      expect(existsSync(join(outDir, 'index.html'))).toBe(true);
      expect(existsSync(join(outDir, 'snapshot.json'))).toBe(true);
      expect(existsSync(join(outDir, 'trajectory.json'))).toBe(true);
      // Verify target repo stayed clean (SEC-4).
      const status = execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' });
      expect(status.trim()).toBe('');

      const firstSnap = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as { previous?: string; recentCommits?: unknown[] };
      expect(firstSnap.previous).toBeUndefined();
      expect(firstSnap.recentCommits?.length).toBeGreaterThanOrEqual(1);

      // Re-running into the same output dir auto-loads prior snapshot.json as --since.
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history'])).toBe(0);
      const secondSnap = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as { previous?: string };
      expect(secondSnap.previous).toBeTruthy();

      // --no-since disables automatic prior delta loading.
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history', '--no-since'])).toBe(0);
      const thirdSnap = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8')) as { previous?: string };
      expect(thirdSnap.previous).toBeUndefined();

      // status & list subcommands work against generated outputs.
      expect(await runCli(['status', repo, '--out', outDir])).toBe(0);
      expect(await runCli(['list'])).toBe(0);
      expect(await runCli([repo, '--tracker', 'bogus'])).toBe(1);

      const site = JSON.parse(readFileSync(join(outDir, 'trajectory.json'), 'utf8')) as { contract: number; surface: string; coverage: { total: number | null } };
      expect(site.contract).toBe(1);
      expect(site.surface).toBe('trajectory');
      expect(site.coverage.total).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('collects GitHub issues/PRs with #num commit matching and exports valid Profile 0.2 RDF', async () => {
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
              labels: [{ name: 'bug' }, { name: 'P1' }, { name: 'blocked' }],
              author: { login: 'alice' },
              assignees: [{ login: 'bob' }],
              body: 'Needs owner confirmation.',
              createdAt: '2026-12-01T00:00:00Z',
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
      expect(snap.items.map((i) => i.id)).toEqual(['gh-42', 'pr-7', 'pr-8']);
      expect(snap.items.find((i) => i.id === 'gh-42')?.status).toBe('blocked');
      expect(snap.items.find((i) => i.id === 'gh-42')?.refs).toHaveLength(1);
      expect(snap.items.find((i) => i.id === 'pr-7')?.titleWithheld).toBe(true);
      expect(snap.items.find((i) => i.id === 'pr-7')?.refs).toHaveLength(1);
      expect(snap.details['pr-7']?.close_reason).toMatch(/not independent verification/i);
      expect(snap.items.find((i) => i.id === 'pr-8')?.status).toBe('proposed');

      // Validate Profile 0.2 export against the real apps/trajectory-study/v02 verifier!
      const v02InputUrl = new URL('../../../../apps/trajectory-study/v02/input.mjs', import.meta.url).href;
      const v02ProjectUrl = new URL('../../../../apps/trajectory-study/v02/project.mjs', import.meta.url).href;
      const v02Input = (await import(v02InputUrl)) as {
        native(text: string): unknown[];
        resolve(rows: unknown[], authority: { capture: string; identity: string; issuers: string[] }): { rows: unknown[] };
      };
      const v02Project = (await import(v02ProjectUrl)) as {
        project02(rows: unknown[]): { profile: string; coverage: string; items: Array<{ id: string }> };
      };

      const exported = exportProfile02(snap);
      expect(exported.coverage).toBe('Complete');
      expect(exported.tripleCount).toBeLessThanOrEqual(900);
      const resolved = v02Input.resolve(v02Input.native(exported.ntriples), exported.authority);
      const projected = v02Project.project02(resolved.rows);
      expect(projected.profile).toBe('0.2');
      expect(projected.coverage).toBe('Complete');
      expect(projected.items).toHaveLength(3);

      // Large snapshot (120 items) cleanly slices within 900-triple wire bound and marks coverage Partial.
      const bigSnap = buildSyntheticSnapshot(120);
      const bigExport = exportProfile02(bigSnap);
      expect(bigExport.coverage).toBe('Partial');
      expect(bigExport.tripleCount).toBeLessThanOrEqual(900);
      const bigResolved = v02Input.resolve(v02Input.native(bigExport.ntriples), bigExport.authority);
      const bigProjected = v02Project.project02(bigResolved.rows);
      expect(bigProjected.coverage).toBe('Partial');
      expect(bigProjected.items.length).toBe(bigExport.includedItems);

      // CLI export-v02 writes snapshot.nt + authority.json cleanly.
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

  it('serves locally with header check + SEC-5 feedback screening and runs synthetic scaling benchmark', async () => {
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
        const pageRes = await fetch(started.url);
        expect(pageRes.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
        const forbidden = await fetch(`${started.url}feedback`);
        expect(forbidden.status).toBe(403);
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
        const dup = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { 'X-Trajectory': 'feedback-v1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Check retry bound.' }),
        });
        expect(dup.status).toBe(200);
        const list = (await (await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1' } })).json()) as unknown[];
        expect(list).toHaveLength(1);
        // Corrupt feedback store must fail visibly (500) rather than silently resetting to [].
        writeFileSync(join(root, 'feedback-notes.json'), '{not-json');
        const corruptGet = await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1' } });
        expect(corruptGet.status).toBe(500);
        expect(readFileSync(join(root, 'feedback-notes.json'), 'utf8')).toBe('{not-json');
      } finally {
        await new Promise<void>((res) => started.server.close(() => res()));
      }

      // Invalid CLI flags are rejected loudly.
      expect(await runCli(['benchmark', '--max-commits', 'abc'])).toBe(1);

      const rows = await benchmarkSynthetic([100, 1000]);
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.validationIssues === 0 && r.offlineClean && r.noScriptBreakout && r.cycles >= 1)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
