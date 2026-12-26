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
import { inspectGitHead, matchSubjectItemIds } from './collect-git.js';
import { normalizeGitHubItems, parseGitHubSlug } from './collect-github.js';
import { exportProfile02 } from './export-v02.js';
import { buildSnapshot, runCli } from './main.js';
import { assertOutsideAnyGitRepo, assertOutsideRepo, defaultOutputDir, sanitizeRepoUrl } from './paths.js';
import { createScreener, screenImportedSnapshot, screenOverlay } from './screen.js';
import { acquireDirLock, isAllowedBindHost, startLocalServer, writeFileAtomic } from './serve.js';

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
  git('commit', '-m', 'feat: wire proj-1 and Merge feat/my-project-ab1 + PROJ-7 groundwork');
  return repo;
}

describe('@syzygy/trajectory-core CLI & security boundaries', () => {
  it('enforces SEC-1 loopback bind, SEC-4 chained-symlink/bare-repo containment, atomic writes, and URL sanitization', () => {
    // SEC-1: plain HTTP is restricted strictly to loopback.
    expect(isAllowedBindHost('127.0.0.1')).toBe(true);
    expect(isAllowedBindHost('localhost')).toBe(true);
    expect(isAllowedBindHost('::1')).toBe(true);
    expect(isAllowedBindHost('100.70.169.117')).toBe(false);
    expect(isAllowedBindHost('0.0.0.0')).toBe(false);
    expect(isAllowedBindHost('::')).toBe(false);
    expect(isAllowedBindHost('8.8.8.8')).toBe(false);

    // URL credential/query/SCP/SSH/trailing-slash sanitization.
    expect(sanitizeRepoUrl('https://tok:sec@github.com/org/repo.git?x=1')).toBe('https://github.com/org/repo');
    expect(sanitizeRepoUrl('https://github.com/org/repo/')).toBe('https://github.com/org/repo');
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
      const nestedInside = join(repo, 'a', 'b');
      mkdirSync(nestedInside, { recursive: true });
      const outside = join(root, 'outside');
      mkdirSync(join(outside, 'dir1'), { recursive: true });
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

      // Chained relative symlink with `..` after symlink segment (R2-01 / R2-E1):
      // outside/dir1/link2 -> repo/a/b, outside/link1 -> dir1/link2/.. (kernel resolves to repo/a!).
      symlinkSync(nestedInside, join(outside, 'dir1', 'link2'));
      const chainedLink = join(outside, 'link1');
      symlinkSync('dir1/link2/..', chainedLink);
      expect(() => assertOutsideRepo(chainedLink, repo)).toThrow(/SEC-4/);
      expect(() => assertOutsideRepo(join(chainedLink, 'out'), repo)).toThrow(/SEC-4/);

      // Bare Git repository containment (R2-02).
      const bareRepo = join(root, 'bare.git');
      execFileSync('git', ['init', '--bare', bareRepo], { encoding: 'utf8' });
      expect(() => assertOutsideAnyGitRepo(join(bareRepo, 'exported.json'))).toThrow(/SEC-4/);

      // Legitimate outside path allowed.
      expect(() => assertOutsideRepo(join(outside, 'clean-out'), repo)).not.toThrow();

      // Default output dir screens secret-like repository directory names (R2-34).
      const secretDir = join(outside, 'api_key=sk-secret999999');
      mkdirSync(secretDir);
      expect(defaultOutputDir(secretDir)).not.toContain('sk-secret999999');

      // Atomic write cleans up tmpfile on rename error.
      const blockerDir = join(outside, 'target-is-dir');
      mkdirSync(blockerDir);
      expect(() => writeFileAtomic(blockerDir, 'hello')).toThrow();
      expect(readdirSync(outside).filter((n) => n.includes('.tmp.'))).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('withholds secrets across overlays, imported snapshots, IDs, blank labels, and undated Beads records (SEC-5 / VIS-2)', () => {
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

    // Overlay screening withholds secrets across every text field and normalizes partial capability (R2-03 / Claude #9).
    const screenedOv = screenOverlay({
      projectName: 'api_key=sk-overlaysecret12345',
      bets: [{ title: 't', why: 'password=secret12345', goal: 'Bearer secretgoal9999', was: [], next: [], risk: [], focus: 'ok-1', test: 'ok', cost: 'ok' }],
      guidance: { 'ok-1': { title: 'ok', ask: 'secret=secretask9999', after: 'ok' } },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      capability: { pattern: 'C[0-9]+' } as any,
    });
    expect(screenedOv.projectName).toBe('Project (name withheld)');
    expect(screenedOv.bets?.[0]?.why).toBe('Withheld by screening');
    expect(screenedOv.bets?.[0]?.goal).toBe('Goal withheld by screening');
    expect(screenedOv.guidance?.['ok-1']?.ask).toBe('Withheld by screening');
    expect(screenedOv.capability?.names).toEqual({});

    // Beads normalization: undated closed item stays undated (no epoch/updated_at fallback), unresolvedRequires tracked per item,
    // `constructor` ID is prototype-safe, and duplicate/malformed rows mark populationComplete=false (R2-08, R2-11, R2-16, R2-17).
    const sc2 = createScreener();
    const norm = normalizeBeadsIssues(
      [
        { id: '<img src=x onerror=alert(1)>', title: 'Evil ID', status: 'open' },
        { id: 'ok-1', title: 'Valid item', status: 'open', labels: ['', '   ', 'api_key=sk-1234567890', 'core'], dependencies: [{ type: 'blocks', depends_on_id: 'missing-ext' }] },
        { id: 'ok-1', title: 'Duplicate row', status: 'open' },
        { id: 'closed-nodate', title: 'Closed without date', status: 'closed', updated_at: '2026-12-09T00:00:00Z' },
        { id: 'constructor', title: 'Prototype key ID', status: 'open' },
      ],
      new Set(['ok-1']),
      sc2,
      { tracker: 'fixture' },
    );
    expect(norm.items.map((i) => i.id)).toEqual(['closed-nodate', 'constructor', 'ok-1']);
    expect(norm.populationComplete).toBe(false);
    expect(norm.trackerStatus).toBe('partial');
    expect(norm.items.find((i) => i.id === 'closed-nodate')?.closed).toBeUndefined();
    expect(norm.items.find((i) => i.id === 'closed-nodate')?.updated).toBe('2026-12-09T00:00:00.000Z');
    expect(norm.items.find((i) => i.id === 'ok-1')?.nativeKind).toBe('beads-item');
    expect(norm.items.find((i) => i.id === 'ok-1')?.unresolvedRequires).toBe(1);
    const roundtrip = JSON.parse(JSON.stringify(norm.details['ok-1']!.labels)) as Array<string | null>;
    expect(roundtrip).toEqual([null, 'core']);

    // Imported snapshot re-screening withholds newly injected unscreened secrets (R2-07).
    const syn = buildSyntheticSnapshot(5);
    syn.project.name = 'Bearer leaked_import_token_999';
    syn.details[syn.items[0]!.id]!.description = 'password=leaked_import_pw';
    const reScreened = screenImportedSnapshot(syn);
    expect(reScreened.project.name).toBe('Project (name withheld)');
    expect(reScreened.details[syn.items[0]!.id]!.description).toBeNull();
  });

  it('builds deterministic snapshots, matches slash/colon/withheld commits, enforces comparable --since, and guards exports after HEAD moves', async () => {
    // Commit token matching: slashes, colons, non-numeric suffixes (Claude #7, R2-18).
    const known = new Set(['syz-12', 'a-1', 'a-2', 'ns:123', 'gh-42']);
    const lowMap = new Map<string, string | null>([...known].map((id) => [id.toLowerCase(), id]));
    expect([...matchSubjectItemIds('Merge feat/syz-12 into main', known, lowMap, false)]).toEqual(['syz-12']);
    expect([...matchSubjectItemIds('Combine a-1/a-2 and ns:123', known, lowMap, false)].sort()).toEqual(['a-1', 'a-2', 'ns:123']);
    expect([...matchSubjectItemIds('Reference #42abc should not match #42', known, lowMap, true)]).toEqual(['gh-42']);
    expect([...matchSubjectItemIds('Only #42abc here', known, lowMap, true)]).toEqual([]);

    const root = mkdtempSync(join(tmpdir(), 'traj-cli-'));
    try {
      const nonRepo = join(root, 'not-a-repo');
      mkdirSync(nonRepo);
      const nonRepoHead = await inspectGitHead(nonRepo);
      expect(nonRepoHead.isGitRepo).toBe(false);
      expect(nonRepoHead.headStatus).toBe('absent');

      const repo = createTempGitRepo(root);
      const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' });
      // Add a commit whose subject contains BOTH an ID and a secret -> must NOT link to the item (R2-18).
      writeFileSync(join(repo, 'secret-note.txt'), 'x\n');
      git('add', 'secret-note.txt');
      git('commit', '-m', 'proj-e1 api_key=sk-supersecretvalue999');

      const fixture = {
        issues: [
          { id: 'proj-e1', title: 'Core epic', issue_type: 'epic', status: 'open', priority: 1, created_at: '2026-12-01T00:00:00Z', labels: ['core'] },
          { id: 'proj-1', title: 'Implement core reader', issue_type: 'feature', status: 'open', priority: 2, created_at: '2026-12-02T00:00:00Z', description: 'password=supersecretvalue99', dependencies: [{ type: 'parent-child', depends_on_id: 'proj-e1' }] },
          { id: 'my-project-ab1', title: 'Multi-hyphen ID item', issue_type: 'task', status: 'open', created_at: '2026-12-03T00:00:00Z' },
          { id: 'PROJ-7', title: 'Uppercase ID item', issue_type: 'task', status: 'open', created_at: '2026-12-03T00:00:00Z' },
        ],
        readyIds: ['proj-1'],
      };
      const snapA = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000Z', fixture });
      const snapA2 = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000Z', fixture: { ...fixture, issues: [...fixture.issues].reverse() } });
      const snapB = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-11T00:00:00.000Z', fixture, sinceSnapshot: snapA });
      // Explicit --since B on unchanged C must keep B.at (NOT silently fall back to A.at; R2-13).
      const snapCExplicit = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-12T00:00:00.000Z', fixture, sinceSnapshot: snapB, autoSince: false });
      const snapCAuto = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-12T00:00:00.000Z', fixture, sinceSnapshot: snapB, autoSince: true });
      expect(snapA.digest).toBe(snapA2.digest);
      expect(snapB.digest).toBe(snapA.digest);
      expect(snapCExplicit.previous).toBe(snapB.at);
      expect(snapCAuto.previous).toBe(snapA.at);
      // Secret-bearing commit mentioning proj-e1 was withheld BEFORE association!
      expect(snapA.items.find((i) => i.id === 'proj-e1')?.refs).toEqual([]);
      expect(snapA.coverage.commitsMatchingItems).toBe(1);
      expect(snapA.coverage.itemsWithCommits).toBe(3);
      expect(snapA.items.find((i) => i.id === 'my-project-ab1')?.refs).toHaveLength(1);
      expect(snapA.items.find((i) => i.id === 'PROJ-7')?.refs).toHaveLength(1);

      // Incomparable git-only prior -> fixture tracker must NOT fabricate "0 -> 4" growth (R2-13 / Claude #3).
      const gitOnlyPrior = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-09T00:00:00.000Z', tracker: 'git-only' });
      const afterRecovery = await buildSnapshot({ repoPath: repo, asOfIso: '2026-12-10T00:00:00.000Z', fixture, sinceSnapshot: gitOnlyPrior });
      expect(afterRecovery.previous).toBeUndefined();
      expect(afterRecovery.priorUnfinishedCount).toBeUndefined();

      const outDir = join(root, 'out');
      const code = await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--no-history', '--site-json', join(outDir, 'trajectory.json')]);
      expect(code).toBe(0);
      expect(existsSync(join(outDir, 'index.html'))).toBe(true);
      expect(existsSync(join(outDir, 'snapshot.json'))).toBe(true);
      expect(existsSync(join(outDir, 'trajectory.json'))).toBe(true);
      expect(execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' }).trim()).toBe('');

      // Advance HEAD in target repo AFTER capture -> export-site & export-v02 into repo MUST STILL BE REFUSED (R2-02 / Claude #2).
      writeFileSync(join(repo, 'later.txt'), 'moved head\n');
      git('add', 'later.txt');
      git('commit', '-m', 'chore: advance HEAD');
      expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(repo, 'leaked.json')])).toBe(1);
      expect(existsSync(join(repo, 'leaked.json'))).toBe(false);
      expect(await runCli(['export-v02', join(outDir, 'snapshot.json'), '--out', join(repo, 'v02-leak')])).toBe(1);
      expect(existsSync(join(repo, 'v02-leak'))).toBe(false);
      // Refuses overwriting its own input snapshot.json (R2-21).
      expect(await runCli(['export-site', join(outDir, 'snapshot.json'), '--out', join(outDir, 'snapshot.json')])).toBe(1);

      // Fail-fast checks: invalid --host, colliding --site-json, missing benchmark repo.
      const badHostDir = join(root, 'never-created');
      expect(await runCli([repo, '--tracker', 'git-only', '--out', badHostDir, '--serve', '--host', '100.70.169.117'])).toBe(1);
      expect(existsSync(badHostDir)).toBe(false);
      expect(await runCli([repo, '--tracker', 'git-only', '--out', outDir, '--site-json', join(outDir, 'snapshot.json')])).toBe(1);
      expect(await runCli(['status', repo, '--out', outDir])).toBe(0);
      expect(await runCli(['list'])).toBe(0);
      expect(await runCli(['benchmark', '--repos', join(root, 'does-not-exist')])).toBe(1);
      expect(await runCli([repo, '--tracker', 'bogus'])).toBe(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('collects GitHub issues/PRs honestly (withheld state, negated labels, undated closure, missing deps) and preserves Profile 0.2 identity', async () => {
    expect(parseGitHubSlug('https://github.com/acme/widget')).toBe('acme/widget');
    expect(parseGitHubSlug('https://gitlab.com/acme/widget')).toBeUndefined();
    expect(parseGitHubSlug('https://github.com/--bad/repo')).toBeUndefined();

    // Direct GitHub normalization checks for withheld/missing state and negated labels (R2-09 / R2-E4).
    const ghSc = createScreener();
    const ghEdge = normalizeGitHubItems(
      [
        { number: 1, title: 'Withheld state issue', state: 'api_key=sk-secret99999', labels: [{ name: 'not blocked' }, { name: 'non-critical' }] },
        { number: 2, title: 'Missing state issue', labels: [{ name: 'unblocked' }] },
        { number: 3, title: 'Closed without date', state: 'CLOSED', updatedAt: '2026-12-09T00:00:00Z' },
      ],
      [
        { number: 4, title: 'Withheld state PR', state: 'Bearer secretpr99999' },
      ],
      ghSc,
      { tracker: 'fixture' },
    );
    expect(ghEdge.items.find((i) => i.id === 'gh-1')?.status).toBe('unknown');
    expect(ghEdge.items.find((i) => i.id === 'gh-1')?.priority).toBeNull();
    expect(ghEdge.items.find((i) => i.id === 'gh-2')?.status).toBe('unknown');
    expect(ghEdge.items.find((i) => i.id === 'gh-3')?.closed).toBeUndefined();
    expect(ghEdge.items.find((i) => i.id === 'pr-4')?.status).toBe('unknown');
    expect(ghEdge.dependenciesCollected).toBe(false);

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
              updatedAt: '2026-12-04T00:00:00Z',
            },
            {
              number: 43,
              title: 'Untriaged unlabeled issue',
              state: 'OPEN',
              labels: [{ name: 'secret=P1_leakedvalue' }, { name: 'not blocked' }],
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
      expect(snap.items.find((i) => i.id === 'gh-42')?.priorityInferred).toBe(true);
      expect(snap.items.find((i) => i.id === 'gh-42')?.status).toBe('blocked');
      expect(snap.items.find((i) => i.id === 'gh-43')?.priority).toBeNull();
      expect(snap.items.find((i) => i.id === 'gh-43')?.status).toBe('open');
      expect(snap.items.find((i) => i.id === 'pr-7')?.titleWithheld).toBe(true);

      // Site contract discloses missing GitHub dependencies, inferred priority/state/kind, and untriaged open -> state 'unknown'.
      const site = toSiteContract(snap);
      expect(site.entities.some((e) => e.id === 'work:gh/42')).toBe(true);
      expect(site.entities.some((e) => e.id === 'work:gh-pr/7')).toBe(true);
      expect(site.entities.find((e) => e.id === 'work:gh/42')?.facts.priority).toEqual({ value: 0, label: 'inferred', sources: ['tracker#gh-42'] });
      expect(site.entities.find((e) => e.id === 'work:gh/43')?.facts.state).toBe('unknown');
      expect(site.unknowns.some((u) => /blocking dependencies/i.test(u.question))).toBe(true);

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

      // Display-name rename with same repoUrl preserves exact issuer & canonical entity IDs (R2-14).
      const renamedExport = exportProfile02({ ...snap, project: { ...snap.project, name: 'Totally Renamed Project' } });
      expect(renamedExport.authority.issuers).toEqual(exported.authority.issuers);
      const renamedProj = v02Project.project02(v02Input.resolve(v02Input.native(renamedExport.ntriples), renamedExport.authority).rows);
      expect(renamedProj.items.map((i) => i.id).sort()).toEqual(projected.items.map((i) => i.id).sort());

      // Exporting the same snapshot with different --max-items slices yields distinct capture IRIs and revisions (R2-14).
      const slice2 = exportProfile02(snap, { maxItems: 2 });
      expect(slice2.coverage).toBe('Partial');
      expect(slice2.authority.capture).not.toBe(exported.authority.capture);

      // Unresolved requires prevents claiming Complete in Profile 0.2 (R2-15).
      const unresExport = exportProfile02({ ...snap, coverage: { ...snap.coverage, unresolvedRequiresCount: 1 } });
      expect(unresExport.coverage).toBe('Partial');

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

  it('hardens preview server (SEC-1 token auth, Origin, exact Content-Type, canonical 5-key store, linkSync lock) and benchmarks chains', async () => {
    const root = mkdtempSync(join(tmpdir(), 'traj-srv-'));
    try {
      // Lockfile safety (R2-04 / R2-M1): empty/corrupt lock is NOT evicted as dead PID 0; dead-PID lock IS recovered.
      const testLock = join(root, 'test.lock');
      writeFileSync(testLock, '');
      expect(() => acquireDirLock(testLock)).toThrow(/Unrecognized preview lock/i);
      writeFileSync(testLock, '99999999:0123456789abcdef\n');
      const releaseRecovered = acquireDirLock(testLock);
      expect(readFileSync(testLock, 'utf8')).toMatch(new RegExp(`^${process.pid}:[0-9a-f]{16}\n$`));
      releaseRecovered();
      expect(existsSync(testLock)).toBe(false);

      const started = await startLocalServer({
        html: '<!doctype html><title>ok</title>',
        outDir: root,
        validIds: new Set(['proj-1']),
        host: '127.0.0.1',
        port: 0,
      });
      const authHeaders = { 'X-Trajectory': 'feedback-v1', 'X-Trajectory-Token': started.token };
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
          headers: { ...authHeaders, Origin: 'https://evil.example' },
        });
        expect(badOrigin.status).toBe(403);

        // Missing custom header -> 403; missing/wrong session token -> 401 (SEC-1 machine-client auth).
        expect((await fetch(`${started.url}feedback`)).status).toBe(403);
        expect((await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1' } })).status).toBe(401);
        expect((await fetch(`${started.url}feedback`, { headers: { 'X-Trajectory': 'feedback-v1', 'X-Trajectory-Token': 'wrong' } })).status).toBe(401);

        // Exact Content-Type check: lookalike `application/jsonx` rejected with 415; `application/json; charset=utf-8` admitted.
        const lookalikeCt = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/jsonx' },
          body: '{}',
        });
        expect(lookalikeCt.status).toBe(415);

        const oversize = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: 'x'.repeat(5000) }),
        });
        expect(oversize.status).toBe(413);

        const withheld = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Concern', request: 'a'.repeat(32), text: 'api_key=sk-1234567890' }),
        });
        expect(withheld.status).toBe(422);

        const ok = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Check retry bound.' }),
        });
        expect(ok.status).toBe(200);

        // Identical retry -> 200 idempotent; conflicting payload on same request key -> 409 Conflict!
        const dup = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Check retry bound.' }),
        });
        expect(dup.status).toBe(200);
        const conflict = await fetch(`${started.url}feedback`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 'proj-1', intent: 'Question', request: 'b'.repeat(32), text: 'Different text!' }),
        });
        expect(conflict.status).toBe(409);

        const list = (await (await fetch(`${started.url}feedback`, { headers: authHeaders })).json()) as unknown[];
        expect(list).toHaveLength(1);

        // Write failure (read-only outDir) returns 500 without crashing the server.
        chmodSync(root, 0o500);
        try {
          const ioErr = await fetch(`${started.url}feedback`, {
            method: 'POST',
            headers: { ...authHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: 'proj-1', intent: 'Context', request: 'c'.repeat(32), text: 'Should return 500 cleanly.' }),
          });
          expect(ioErr.status).toBe(500);
          expect((await fetch(started.url)).status).toBe(200);
        } finally {
          chmodSync(root, 0o700);
        }

        // Foreign valid ID is scoped out of GET /feedback (R2-05).
        writeFileSync(
          join(root, 'feedback-notes.json'),
          JSON.stringify([
            { request: 'd'.repeat(32), id: 'other-proj-9', intent: 'Context', text: 'Foreign project note', at: '2026-12-10T00:00:00.000Z' },
          ]),
        );
        const scoped = (await (await fetch(`${started.url}feedback`, { headers: authHeaders })).json()) as unknown[];
        expect(scoped).toEqual([]);

        // Extra field, secret in id, and corrupt `[null]` all fail visibly (500) without overwriting (R2-05 / R2-M1).
        for (const badStore of [
          JSON.stringify([{ request: 'e'.repeat(32), id: 'proj-1', intent: 'Question', text: 'hi', at: '2026-12-10T00:00:00.000Z', extra: 'api_key=sk-leak999' }]),
          JSON.stringify([{ request: 'f'.repeat(32), id: 'api_key=sk-1234567890', intent: 'Question', text: 'hi', at: '2026-12-10T00:00:00.000Z' }]),
          '[null]',
        ]) {
          writeFileSync(join(root, 'feedback-notes.json'), badStore);
          expect((await fetch(`${started.url}feedback`, { headers: authHeaders })).status).toBe(500);
          expect(readFileSync(join(root, 'feedback-notes.json'), 'utf8')).toBe(badStore);
        }
      } finally {
        await new Promise<void>((res) => started.server.close(() => res()));
      }
      expect(existsSync(join(root, 'feedback-notes.lock'))).toBe(false);

      // Invalid CLI flags are rejected loudly without crashing.
      expect(await runCli(['benchmark', '--max-commits', 'abc'])).toBe(1);

      const rows = await benchmarkSynthetic([100, 1000, 5000]);
      expect(rows.some((r) => r.label === 'live-chain-4000' && r.reachCheckOk)).toBe(true);
      expect(rows.every((r) => r.validationIssues === 0 && r.reachCheckOk && r.offlineAssetClean && r.noScriptBreakout)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
