// Integration tests for `syzygy site` CLI and `launchSite` against real temporary Git repositories.
// Uses async child processes only; cleans up all temporary directories in afterEach.
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { runSiteCli } from './command.js';
import { unwrapFact, writeFileAtomic, writeJsonAtomic, type CaptureRecord, type SurfaceRecord } from './contract.js';
import { launchSite } from './launch.js';
import { listTrackedFiles, readProjectFile } from './project-read.js';
import { renderPageShell } from './shell.js';

const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const COMPILED_CLI = fileURLToPath(new URL('../../dist/main.js', import.meta.url));
const V02_STUDY_PATHS = [
  'apps/trajectory-study/graph.mjs',
  'apps/trajectory-study/v02/input.mjs',
  'apps/trajectory-study/v02/project.mjs',
  'apps/trajectory-study/v02/activity.mjs',
  'apps/trajectory-study/v02-proposal/rules.json',
] as const;

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function git(cwd: string, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        LC_ALL: 'C',
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.invalid',
      },
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => out.push(c));
    child.stderr.on('data', (c: Buffer) => err.push(c));
    child.once('error', reject);
    child.once('close', (code) => {
      const stdout = Buffer.concat(out).toString('utf8');
      const stderr = Buffer.concat(err).toString('utf8');
      if (code !== 0) reject(new Error(`git ${args.join(' ')} failed (${code}): ${stderr}`));
      else resolve(stdout.trim());
    });
  });
}

async function initGitRepo(dir: string): Promise<string> {
  await git(dir, ['init', '-b', 'main']);
  writeFileAtomic(path.join(dir, 'README.md'), '# Demo\n');
  writeFileAtomic(path.join(dir, '.gitignore'), 'ignored.log\n');
  await git(dir, ['add', 'README.md', '.gitignore']);
  await git(dir, ['commit', '-m', 'Initial commit']);
  return git(dir, ['rev-parse', 'HEAD']);
}

async function runCli(args: readonly string[]): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  let stdout = '';
  let stderr = '';
  const code = await runSiteCli(args, {
    stdout: (text) => { stdout += text; },
    stderr: (text) => { stderr += text; },
  });
  return { code, stdout, stderr };
}

function runCompiledSiteCli(args: readonly string[], cwd: string): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  if (!fs.existsSync(COMPILED_CLI)) {
    return runCli(args);
  }
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [COMPILED_CLI, 'site', ...args], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, LC_ALL: 'C' },
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => out.push(c));
    child.stderr.on('data', (c: Buffer) => err.push(c));
    child.once('error', reject);
    child.once('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      });
    });
  });
}

function writeMinimalSurfaces(outDir: string, capture: CaptureRecord): void {
  const rev = capture.revision;
  const polaris: SurfaceRecord = {
    contract: 1,
    surface: 'polaris',
    revision: rev,
    headline: { text: 'Ship a reliable CLI.', label: 'observed', sources: ['readme'] },
    sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
    coverage: { shown: 1, total: 1, rule: 'all declared goals' },
    entities: [{ id: 'goal:cli', title: 'Reliable CLI', label: 'observed', sources: ['readme'], facts: { kind: 'outcome', standing: 'adopted' } }],
    links: [],
    disagreements: [],
    unknowns: [],
  };
  const orrery: SurfaceRecord = {
    contract: 1,
    surface: 'orrery',
    revision: rev,
    headline: { text: 'One app directory.', label: 'observed', sources: ['tree'] },
    sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
    coverage: { shown: 1, total: 1, rule: 'all parts' },
    entities: [{ id: 'part:app', title: 'App', label: 'observed', sources: ['tree'], facts: { kind: 'app' } }],
    links: [{ from: 'part:app', relation: 'realizes', to: 'goal:cli', label: 'observed', sources: ['tree'] }],
    disagreements: [],
    unknowns: [],
  };
  const trajectory: SurfaceRecord = {
    contract: 1,
    surface: 'trajectory',
    revision: rev,
    headline: { text: 'One active issue.', label: 'observed', sources: ['issues'] },
    sources: [{ id: 'issues', locator: 'issues', status: 'read', readAt: '2026-12-26T10:05:00Z' }],
    coverage: { shown: 1, total: 1, rule: 'all open issues' },
    entities: [{ id: 'work:gh/1', title: 'Build CLI', label: 'observed', sources: ['issues#1'], facts: { state: 'active' } }],
    links: [
      { from: 'work:gh/1', relation: 'serves', to: 'goal:cli', label: 'observed', sources: ['issues#1'] },
      { from: 'work:gh/1', relation: 'touches', to: 'part:app', label: 'observed', sources: ['issues#1'] },
    ],
    disagreements: [],
    unknowns: [],
  };

  writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
  writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), orrery);
  writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);

  writeFileAtomic(
    path.join(outDir, 'polaris', 'index.html'),
    renderPageShell({
      capture,
      page: 'polaris',
      title: 'Polaris',
      assetPrefix: '..',
      bodyHtml: `<p data-headline>Ship a reliable CLI. <span class="label observed">observed</span></p>
        <article id="goal:cli">
          <ul class="link-list">
            <li data-link="part:app realizes goal:cli"><a href="../orrery/index.html#part:app">part:app</a></li>
            <li data-link="work:gh/1 serves goal:cli"><a href="../trajectory/index.html#work:gh/1">work:gh/1</a></li>
          </ul>
        </article>`,
    }),
  );
  writeFileAtomic(
    path.join(outDir, 'orrery', 'index.html'),
    renderPageShell({
      capture,
      page: 'orrery',
      title: 'Orrery',
      assetPrefix: '..',
      bodyHtml: `<p data-headline>One app directory. <span class="label observed">observed</span></p>
        <article id="part:app">
          <ul class="link-list">
            <li data-link="part:app realizes goal:cli"><a href="../polaris/index.html#goal:cli">goal:cli</a></li>
            <li data-link="work:gh/1 touches part:app"><a href="../trajectory/index.html#work:gh/1">work:gh/1</a></li>
          </ul>
        </article>`,
    }),
  );
  writeFileAtomic(
    path.join(outDir, 'trajectory', 'index.html'),
    renderPageShell({
      capture,
      page: 'trajectory',
      title: 'Trajectory',
      assetPrefix: '..',
      bodyHtml: `<p data-headline>One active issue. <span class="label observed">observed</span></p>
        <article id="work:gh/1">
          <ul class="link-list">
            <li data-link="work:gh/1 serves goal:cli"><a href="../polaris/index.html#goal:cli">goal:cli</a></li>
            <li data-link="work:gh/1 touches part:app"><a href="../orrery/index.html#part:app">part:app</a></li>
          </ul>
        </article>`,
    }),
  );
}

describe('launchSite against real Git repositories and plain folders', () => {
  it('pins HEAD, counts uncommitted files excluding ignored ones, and allows compatible re-launch', async () => {
    const scratch = makeTempDir('syzygy-site-int-');
    const repo = path.join(scratch, 'project');
    const out = path.join(scratch, 'site-out');
    fs.mkdirSync(repo);
    const head = await initGitRepo(repo);

    // 1 modified tracked file + 1 untracked file + 1 gitignored file => uncommitted === 2
    writeFileAtomic(path.join(repo, 'README.md'), '# Demo modified\n');
    writeFileAtomic(path.join(repo, 'untracked.txt'), 'draft\n');
    writeFileAtomic(path.join(repo, 'ignored.log'), 'noise\n');

    const res = await launchSite({ project: repo, out, tool: 'syzygy-test', provider: 'none', noRemote: true });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.capture.revision).toBe(head);
    expect(res.capture.uncommitted).toBe(2);
    expect(res.capture.behindRemote).toBe('unknown');
    expect(fs.existsSync(path.join(out, 'data', 'capture.json'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'assets', 'style.css'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'assets', 'shell.html'))).toBe(true);

    // Re-launching into the same non-empty out directory succeeds because capture.json matches the project.
    const rerun = await launchSite({ project: repo, out, noRemote: true });
    expect(rerun.ok).toBe(true);
  });

  it('refuses symlink --out inside project, --out inside enclosing Git repo, and incompatible non-empty --out', async () => {
    const scratch = makeTempDir('syzygy-site-guards-');
    const repo = path.join(scratch, 'repo');
    const otherRepo = path.join(scratch, 'other-repo');
    fs.mkdirSync(repo);
    fs.mkdirSync(otherRepo);
    await initGitRepo(repo);
    await initGitRepo(otherRepo);

    // Symlink outside repo that resolves inside repo
    const insideTarget = path.join(repo, 'nested');
    fs.mkdirSync(insideTarget);
    const symlinkOut = path.join(scratch, 'out-symlink');
    fs.symlinkSync(insideTarget, symlinkOut);
    const symRes = await launchSite({ project: repo, out: symlinkOut, noRemote: true });
    expect(symRes.ok).toBe(false);
    if (!symRes.ok) {
      expect(symRes.exitCode).toBe(2);
      expect(symRes.code).toBe('out-inside-project');
    }

    // --out inside a different Git repo
    const insideOther = path.join(otherRepo, 'site-out');
    const otherRes = await launchSite({ project: repo, out: insideOther, noRemote: true });
    expect(otherRes.ok).toBe(false);
    if (!otherRes.ok) {
      expect(otherRes.exitCode).toBe(2);
      expect(otherRes.code).toBe('out-inside-git-repo');
    }

    // Non-empty directory without matching capture.json
    const foreignOut = path.join(scratch, 'foreign-out');
    writeFileAtomic(path.join(foreignOut, 'notes.txt'), 'not a site\n');
    const foreignRes = await launchSite({ project: repo, out: foreignOut, noRemote: true });
    expect(foreignRes.ok).toBe(false);
    if (!foreignRes.ok) {
      expect(foreignRes.exitCode).toBe(2);
      expect(foreignRes.code).toBe('out-not-compatible');
    }

    // Non-empty directory holding capture.json for a DIFFERENT project
    const otherSiteOut = path.join(scratch, 'other-site-out');
    const otherLaunch = await launchSite({ project: otherRepo, out: otherSiteOut, noRemote: true });
    expect(otherLaunch.ok).toBe(true);
    const mismatchRes = await launchSite({ project: repo, out: otherSiteOut, noRemote: true });
    expect(mismatchRes.ok).toBe(false);
    if (!mismatchRes.ok) {
      expect(mismatchRes.exitCode).toBe(2);
      expect(mismatchRes.code).toBe('out-not-compatible');
    }

    // --out inside a linked Git worktree (where .git is a regular file, not a directory)
    const linkedWt = path.join(scratch, 'linked-wt');
    await git(otherRepo, ['worktree', 'add', '-b', 'wt-branch', linkedWt]);
    expect(fs.lstatSync(path.join(linkedWt, '.git')).isFile()).toBe(true);
    const wtOut = path.join(linkedWt, 'site-out');
    const wtRes = await launchSite({ project: repo, out: wtOut, noRemote: true });
    expect(wtRes.ok).toBe(false);
    if (!wtRes.ok) {
      expect(wtRes.exitCode).toBe(2);
      expect(wtRes.code).toBe('out-inside-git-repo');
    }

    // --out as an ancestor containing <project>
    const ancestorRes = await launchSite({ project: repo, out: scratch, noRemote: true });
    expect(ancestorRes.ok).toBe(false);
    if (!ancestorRes.ok) {
      expect(ancestorRes.exitCode).toBe(2);
      expect(ancestorRes.code).toBe('out-contains-project');
    }

    // Bare Git repo refused as git-error (never treated as plain folder even with --allow-folder)
    const bareRepo = path.join(scratch, 'bare.git');
    fs.mkdirSync(bareRepo);
    await git(bareRepo, ['init', '--bare', '-b', 'main']);
    const bareRes = await launchSite({ project: bareRepo, out: path.join(scratch, 'bare-out'), allowFolder: true });
    expect(bareRes.ok).toBe(false);
    if (!bareRes.ok) {
      expect(bareRes.exitCode).toBe(2);
      expect(bareRes.code).toBe('git-error');
    }

    // Inherited GIT_DIR / GIT_WORK_TREE env vars do not hijack launchSite
    const prevGitDir = process.env['GIT_DIR'];
    const prevWorkTree = process.env['GIT_WORK_TREE'];
    try {
      process.env['GIT_DIR'] = path.join(otherRepo, '.git');
      process.env['GIT_WORK_TREE'] = otherRepo;
      const isolatedOut = path.join(scratch, 'env-isolated-out');
      const isolated = await launchSite({ project: repo, out: isolatedOut, noRemote: true });
      expect(isolated.ok).toBe(true);
      if (isolated.ok) {
        expect(isolated.capture.project.path).toBe(fs.realpathSync(repo));
      }
    } finally {
      if (prevGitDir === undefined) delete process.env['GIT_DIR'];
      else process.env['GIT_DIR'] = prevGitDir;
      if (prevWorkTree === undefined) delete process.env['GIT_WORK_TREE'];
      else process.env['GIT_WORK_TREE'] = prevWorkTree;
    }
  });

  it('refuses plain folder without --allow-folder and succeeds with --allow-folder', async () => {
    const scratch = makeTempDir('syzygy-site-folder-');
    const folder = path.join(scratch, 'plain-folder');
    const out = path.join(scratch, 'folder-site');
    writeFileAtomic(path.join(folder, 'notes.md'), '# Plain\n');

    const refused = await launchSite({ project: folder, out });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.exitCode).toBe(2);
      expect(refused.code).toBe('folder-requires-consent');
    }
    expect(fs.existsSync(out)).toBe(false);

    const allowed = await launchSite({ project: folder, out, allowFolder: true });
    expect(allowed.ok).toBe(true);
    if (!allowed.ok) return;
    expect(allowed.capture.project.kind).toBe('folder');
    expect(allowed.capture.revision).toBeNull();
    expect(allowed.capture.uncommitted).toBeNull();
    expect(allowed.capture.behindRemote).toBeNull();
  });

  it('refuses when behind remote default branch without --allow-behind and allows with --allow-behind', async () => {
    const scratch = makeTempDir('syzygy-site-behind-');
    const bare = path.join(scratch, 'origin.git');
    const repo = path.join(scratch, 'repo');
    const out = path.join(scratch, 'site-out');
    fs.mkdirSync(bare);
    fs.mkdirSync(repo);
    await git(bare, ['init', '--bare', '-b', 'main']);
    const firstCommit = await initGitRepo(repo);
    await git(repo, ['remote', 'add', 'origin', bare]);
    await git(repo, ['push', '-u', 'origin', 'main']);
    writeFileAtomic(path.join(repo, 'second.txt'), 'newer\n');
    await git(repo, ['add', 'second.txt']);
    await git(repo, ['commit', '-m', 'Second commit']);
    await git(repo, ['push', 'origin', 'main']);
    // Move local HEAD back one commit while keeping the remote commit in the local object store.
    await git(repo, ['reset', '--hard', firstCommit]);

    const refused = await launchSite({ project: repo, out });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.exitCode).toBe(2);
      expect(refused.code).toBe('behind-remote');
      expect(refused.behindRemote).toBe(1);
      expect(refused.message).toContain('1 commit');
    }
    expect(fs.existsSync(out)).toBe(false);

    const allowed = await launchSite({ project: repo, out, allowBehind: true });
    expect(allowed.ok).toBe(true);
    if (!allowed.ok) return;
    expect(allowed.capture.behindRemote).toBe(1);
  });
});

describe('syzygy site CLI round-trip (launch -> join -> check -> providers)', () => {
  it('exits 0 on a valid launch/join/check flow, exits 1 after site mutation, and inspects providers', async () => {
    const scratch = makeTempDir('syzygy-site-cli-');
    const repo = path.join(scratch, 'demo');
    const out = path.join(scratch, 'out');
    fs.mkdirSync(repo);
    await initGitRepo(repo);

    const launched = await runCli(['launch', repo, '--out', out, '--tool', 'syzygy', '--provider', 'local', '--no-remote', '--json']);
    expect(launched.code).toBe(0);
    const launchJson = JSON.parse(launched.stdout) as { ok: true; capture: CaptureRecord };
    expect(launchJson.ok).toBe(true);

    writeMinimalSurfaces(out, launchJson.capture);

    const joined = await runCli(['join', out, '--json']);
    expect(joined.code).toBe(0);
    const joinJson = JSON.parse(joined.stdout) as { ok: true; gaps: { count: number }[] };
    expect(joinJson.gaps.every((g) => g.count === 0)).toBe(true);

    const checked = await runCli(['check', out, '--json']);
    expect(checked.code).toBe(0);
    const checkJson = JSON.parse(checked.stdout) as { passed: boolean; checks: { id: number; passed: boolean; checked: number }[] };
    expect(checkJson.passed).toBe(true);
    expect(checkJson.checks).toHaveLength(7);

    // Mutate front-page gap count and verify CLI exits 1.
    const indexPath = path.join(out, 'index.html');
    writeFileAtomic(
      indexPath,
      fs.readFileSync(indexPath, 'utf8').replace('data-gap="goals-without-parts" data-count="0"', 'data-gap="goals-without-parts" data-count="9"'),
    );
    const failedCheck = await runCli(['check', out]);
    expect(failedCheck.code).toBe(1);
    expect(failedCheck.stdout).toContain('[FAIL] 6. front-page-gaps');

    // Inspect providers against a temp root.
    const providerRoot = path.join(scratch, 'providers-root');
    writeFileAtomic(path.join(providerRoot, 'apps', 'syzygy', 'dist', 'main.js'), '// entry\n');
    writeJsonAtomic(path.join(providerRoot, '.agents', 'skills', 'syzygy', 'references', 'providers.json'), {
      contract: 1,
      updatedAt: '2026-12-26',
      surfaces: {
        platform: { mode: 'adapter', stages: ['launch', 'join', 'check'], branch: 'main', entry: 'apps/syzygy/dist/main.js', optIn: false },
      },
    });
    const providers = await runCli(['providers', '--root', providerRoot, '--json']);
    expect(providers.code).toBe(0);
    const provJson = JSON.parse(providers.stdout) as { ok: true; surfaces: { surface: string; entryAvailable: boolean }[] };
    expect(provJson.surfaces).toEqual([expect.objectContaining({ surface: 'platform', entryAvailable: true })]);
  });

  it('runs polaris record + page + join + check against a real Git repo (reading pinned revision, preserving IDs across heading rewords) and plain folder mode with sha256', async () => {
    const scratch = makeTempDir('syzygy-site-polaris-cli-');
    const repo = path.join(scratch, 'relay');
    const out = path.join(scratch, 'site-out');
    fs.mkdirSync(repo);
    await git(repo, ['init', '-b', 'main']);

    writeFileAtomic(
      path.join(repo, 'VISION.md'),
      `# Relay

Deliver operational messages reliably across local restarts.

## Problem

Processes drop queued messages when restarted unexpectedly.

## Retry failed deliveries

Failed deliveries retry with exponential backoff until acknowledged.

## Non-goals

- **No cloud relay.** Stay strictly local.
`,
    );
    writeFileAtomic(
      path.join(repo, 'openspec', 'specs', 'retry-queue', 'spec.md'),
      `# Retry Queue

## Purpose

Persist retry schedules on disk across process restarts.
`,
    );
    writeFileAtomic(
      path.join(repo, 'README.md'),
      `# Relay

Local operational message relay.
`,
    );
    await git(repo, ['add', 'VISION.md', 'openspec/specs/retry-queue/spec.md', 'README.md']);
    await git(repo, ['commit', '-m', 'Add doctrine and openspec']);

    // Make a dirty UNCOMMITTED working-tree edit to VISION.md — polaris record MUST ignore it and read git show <rev>!
    writeFileAtomic(
      path.join(repo, 'VISION.md'),
      `# Relay DIRTY WORKING TREE

UNCOMMITTED_DIRTY_SENTINEL must never appear in polaris.json.

## Uncommitted phantom goal

This heading exists only in the dirty working tree.
`,
    );

    const helpRes = await runCompiledSiteCli(['polaris', '--help'], scratch);
    expect(helpRes.code).toBe(0);
    expect(helpRes.stdout).toContain('record <project>');
    expect(helpRes.stdout).toContain('page <out>');

    const launched = await runCompiledSiteCli(['launch', repo, '--out', out, '--no-remote', '--json'], scratch);
    expect(launched.code).toBe(0);
    const launchData = JSON.parse(launched.stdout) as { ok: true; capture: CaptureRecord };
    expect(launchData.capture.uncommitted).toBe(1);

    const rec1 = await runCompiledSiteCli(['polaris', 'record', repo, '--out', out, '--json'], scratch);
    expect(rec1.code).toBe(0);
    const polaris1 = JSON.parse(rec1.stdout) as { ok: true; record: SurfaceRecord; preservedIds: number };
    expect(polaris1.record.revision).toBe(launchData.capture.revision);
    expect(JSON.stringify(polaris1.record)).not.toContain('UNCOMMITTED_DIRTY_SENTINEL');
    expect(polaris1.record.entities.some((e) => e.id === 'goal:uncommitted-phantom-goal')).toBe(false);
    expect(polaris1.record.entities.some((e) => e.id === 'goal:retry-failed-deliveries')).toBe(true);
    expect(polaris1.record.entities.some((e) => e.id === 'goal:retry-queue')).toBe(true);
    expect(polaris1.record.entities.some((e) => e.id === 'goal:no-cloud-relay')).toBe(true);

    // Commit a heading reword in VISION.md, re-launch at the new commit, and re-run polaris record:
    // proves goal:retry-failed-deliveries is preserved across heading reword commits!
    writeFileAtomic(
      path.join(repo, 'VISION.md'),
      `# Relay

Deliver operational messages reliably across local restarts.

## Problem

Processes drop queued messages when restarted unexpectedly.

## Guarantee reliable message delivery

Failed deliveries retry with exponential backoff until acknowledged.

## Non-goals

- **No cloud relay.** Stay strictly local.
`,
    );
    await git(repo, ['add', 'VISION.md']);
    await git(repo, ['commit', '-m', 'Reword retry heading']);

    const relaunched = await runCompiledSiteCli(['launch', repo, '--out', out, '--no-remote', '--json'], scratch);
    expect(relaunched.code).toBe(0);
    const relaunchData = JSON.parse(relaunched.stdout) as { ok: true; capture: CaptureRecord };

    const rec2 = await runCompiledSiteCli(['polaris', 'record', repo, '--out', out, '--json'], scratch);
    expect(rec2.code).toBe(0);
    const polaris2 = JSON.parse(rec2.stdout) as { ok: true; record: SurfaceRecord; preservedIds: number };
    const reworded = polaris2.record.entities.find((e) => e.title === 'Guarantee reliable message delivery');
    expect(reworded).toBeDefined();
    expect(reworded!.id).toBe('goal:retry-failed-deliveries');
    expect(polaris2.preservedIds).toBeGreaterThanOrEqual(4);

    // Populate sibling Orrery & Trajectory records linking to the preserved goal:<id>, then run polaris page + join + check 7/7!
    const rev = relaunchData.capture.revision;
    const orrery: SurfaceRecord = {
      contract: 1,
      surface: 'orrery',
      revision: rev,
      headline: { text: 'One core package.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all parts' },
      entities: [{ id: 'part:packages/core', title: 'Core', label: 'observed', sources: ['tree'], facts: { kind: 'package' } }],
      links: [
        { from: 'part:packages/core', relation: 'realizes', to: 'goal:retry-failed-deliveries', label: 'observed', sources: ['tree'] },
        { from: 'part:packages/core', relation: 'realizes', to: 'goal:retry-queue', label: 'observed', sources: ['tree'] },
      ],
      disagreements: [],
      unknowns: [],
    };
    const trajectory: SurfaceRecord = {
      contract: 1,
      surface: 'trajectory',
      revision: rev,
      headline: { text: 'One active issue.', label: 'observed', sources: ['issues'] },
      sources: [{ id: 'issues', locator: 'issues', status: 'read', readAt: '2026-12-26T12:10:00Z' }],
      coverage: { shown: 1, total: 1, rule: 'all open issues' },
      entities: [{ id: 'work:gh/10', title: 'Add jitter to backoff', label: 'observed', sources: ['issues#10'], facts: { state: 'active' } }],
      links: [
        { from: 'work:gh/10', relation: 'serves', to: 'goal:retry-failed-deliveries', label: 'inferred', sources: ['issues#10'], why: 'Backoff jitter reduces retry storms.' },
        { from: 'work:gh/10', relation: 'touches', to: 'part:packages/core', label: 'observed', sources: ['issues#10'] },
      ],
      disagreements: [],
      unknowns: [],
    };
    writeJsonAtomic(path.join(out, 'data', 'orrery.json'), orrery);
    writeJsonAtomic(path.join(out, 'data', 'trajectory.json'), trajectory);
    writeFileAtomic(
      path.join(out, 'orrery', 'index.html'),
      renderPageShell({
        capture: relaunchData.capture,
        page: 'orrery',
        title: 'Orrery',
        assetPrefix: '..',
        bodyHtml: `<p data-headline>One core package. <span class="label observed">observed</span></p>
          <article id="part:packages/core"><ul class="link-list">
            <li data-link="part:packages/core realizes goal:retry-failed-deliveries"><a href="../polaris/index.html#goal:retry-failed-deliveries">goal:retry-failed-deliveries</a></li>
            <li data-link="part:packages/core realizes goal:retry-queue"><a href="../polaris/index.html#goal:retry-queue">goal:retry-queue</a></li>
            <li data-link="work:gh/10 touches part:packages/core"><a href="../trajectory/index.html#work:gh/10">work:gh/10</a></li>
          </ul></article>`,
      }),
    );
    writeFileAtomic(
      path.join(out, 'trajectory', 'index.html'),
      renderPageShell({
        capture: relaunchData.capture,
        page: 'trajectory',
        title: 'Trajectory',
        assetPrefix: '..',
        bodyHtml: `<p data-headline>One active issue. <span class="label observed">observed</span></p>
          <article id="work:gh/10"><ul class="link-list">
            <li data-link="work:gh/10 serves goal:retry-failed-deliveries"><a href="../polaris/index.html#goal:retry-failed-deliveries">goal:retry-failed-deliveries</a></li>
            <li data-link="work:gh/10 touches part:packages/core"><a href="../orrery/index.html#part:packages/core">part:packages/core</a></li>
          </ul></article>`,
      }),
    );

    const pageRes = await runCompiledSiteCli(['polaris', 'page', out, '--json'], scratch);
    expect(pageRes.code).toBe(0);
    const pageData = JSON.parse(pageRes.stdout) as { ok: true; readerQuestions: { passed: boolean }; incomingRealizes: number; incomingServes: number };
    expect(pageData.readerQuestions.passed).toBe(true);
    expect(pageData.incomingRealizes).toBe(2);
    expect(pageData.incomingServes).toBe(1);

    const joinRes = await runCompiledSiteCli(['join', out, '--json'], scratch);
    expect(joinRes.code).toBe(0);

    const checkRes = await runCompiledSiteCli(['check', out, '--json'], scratch);
    expect(checkRes.code).toBe(0);
    const checkData = JSON.parse(checkRes.stdout) as { passed: boolean; checks: { id: number; passed: boolean; checked: number }[] };
    expect(checkData.passed).toBe(true);
    expect(checkData.checks).toHaveLength(7);
    expect(checkData.checks.every((c) => c.passed && c.checked > 0)).toBe(true);

    // Plain-folder mode: every read source has a 64-hex sha256 digest!
    const folderProj = path.join(scratch, 'plain-proj');
    const folderOut = path.join(scratch, 'plain-site');
    writeFileAtomic(path.join(folderProj, 'README.md'), '# Folder App\n\nServe local archives safely.\n');
    const folderLaunch = await runCompiledSiteCli(['launch', folderProj, '--out', folderOut, '--allow-folder', '--json'], scratch);
    expect(folderLaunch.code).toBe(0);
    const folderRec = await runCompiledSiteCli(['polaris', 'record', folderProj, '--out', folderOut, '--json'], scratch);
    expect(folderRec.code).toBe(0);
    const folderData = JSON.parse(folderRec.stdout) as { ok: true; record: SurfaceRecord };
    const readSources = folderData.record.sources.filter((s) => s.status === 'read');
    expect(readSources.length).toBeGreaterThan(0);
    for (const src of readSources) {
      expect(src.sha256).toMatch(/^[0-9a-f]{64}$/u);
    }
  });

  it('exits 1 and prints failure details from polaris page when reader questions fail (B2), and refuses git tree/symlink entries in readProjectFile (A1)', async () => {
    const scratch = makeTempDir('syzygy-site-polaris-guards-');
    const repo = path.join(scratch, 'repo');
    const out = path.join(scratch, 'site-out');
    fs.mkdirSync(repo);
    await git(repo, ['init', '-b', 'main']);

    writeFileAtomic(path.join(repo, 'README.md'), '# Guard Repo\n\nSimple local project.\n');
    writeFileAtomic(path.join(repo, 'docs', 'guide.md'), '# Guide\n');
    fs.symlinkSync('README.md', path.join(repo, 'CHARTER.md'));
    await git(repo, ['add', 'README.md', 'docs/guide.md', 'CHARTER.md']);
    await git(repo, ['commit', '-m', 'Add regular files, subdir, and symlink']);

    const launched = await launchSite({ project: repo, out, noRemote: true });
    expect(launched.ok).toBe(true);
    if (!launched.ok) return;

    // A1: listTrackedFiles uses --full-tree (works even when invoked from a subdir) and skips 120000 symlinks.
    const listedFromSubdir = await listTrackedFiles(path.join(repo, 'docs'), launched.capture.revision!);
    expect(listedFromSubdir.ok).toBe(true);
    if (listedFromSubdir.ok) {
      expect(listedFromSubdir.files).toEqual(['README.md', 'docs/guide.md']);
      expect(listedFromSubdir.files).not.toContain('CHARTER.md');
    }

    // A1: readProjectFile refuses a Git tree directory and a 120000 symlink as unreadable (never reads symlink target text).
    const treeRead = await readProjectFile(launched.capture, 'docs');
    expect(treeRead.status).toBe('unreadable');
    const symlinkRead = await readProjectFile(launched.capture, 'CHARTER.md');
    expect(symlinkRead.status).toBe('unreadable');
    if (symlinkRead.status === 'unreadable') {
      expect(symlinkRead.reason).toContain('120000');
    }

    // B2: write a polaris.json whose unknowns array is empty (violating Q5) and verify `polaris page` exits 1 with indented failure lines.
    const failingPolaris: SurfaceRecord = {
      contract: 1,
      surface: 'polaris',
      revision: launched.capture.revision,
      headline: { text: 'Simple local project.', label: 'observed', sources: ['readme#L3'] },
      sources: [{ id: 'readme', locator: 'README.md', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'test' },
      entities: [
        {
          id: 'goal:purpose',
          title: 'Guard Repo',
          label: 'observed',
          sources: ['readme#L1'],
          facts: { kind: 'purpose', standing: 'adopted', statement: 'Simple local project.', problem: 'Unchecked links.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    writeJsonAtomic(path.join(out, 'data', 'polaris.json'), failingPolaris);

    const pageFail = await runCompiledSiteCli(['polaris', 'page', out], scratch);
    expect(pageFail.code).toBe(1);
    expect(pageFail.stdout).toContain('[FAIL] Q5:');
    expect(pageFail.stdout).toContain('record.unknowns is empty');
  });

  it('runs trajectory record (inRevision yes/no/none yet/unknown + git fallback), link (observed diff-tree touches), page, join, check 7/7, and validates v02 export directly against apps/trajectory-study/v02', async () => {
    const scratch = makeTempDir('syzygy-site-traj-cli-');
    const repo = path.join(scratch, 'relay');
    const out = path.join(scratch, 'site-out');
    const fallbackOut = path.join(scratch, 'fallback-out');
    const v02Dir = path.join(scratch, 'v02-export');
    fs.mkdirSync(repo);
    await git(repo, ['init', '-b', 'main']);

    writeFileAtomic(
      path.join(repo, 'VISION.md'),
      `# Relay

Deliver operational messages reliably across restarts.

## Retry queue

Persist failed deliveries in a durable local retry queue.

## VIS-2 Honest unknowns

Render missing evidence as unknown rather than zero.
`,
    );
    writeFileAtomic(path.join(repo, 'packages', 'core', 'src', 'retry.ts'), 'export const retry = 1;\n');
    await git(repo, ['add', 'VISION.md', 'packages/core/src/retry.ts']);
    await git(repo, ['commit', '-m', 'Implement retry storage for demo-1']);
    const demo1Sha = await git(repo, ['rev-parse', 'HEAD']);

    // Create a true merge commit (--no-ff) touching a percent-encoded space dir to prove B4 (merge commit touches) + A4 (percent-decoded part paths)!
    await git(repo, ['checkout', '-b', 'feature-merged']);
    writeFileAtomic(path.join(repo, 'packages', 'space dir', 'merged.ts'), 'export const mergedFeature = true;\n');
    await git(repo, ['add', 'packages/space dir/merged.ts']);
    await git(repo, ['commit', '-m', 'Add merged space-dir feature']);
    await git(repo, ['checkout', 'main']);
    await git(repo, ['merge', '--no-ff', 'feature-merged', '-m', 'Merge PR #77 space-dir feature']);
    const mergeSha = await git(repo, ['rev-parse', 'HEAD']);

    // Create a commit on a separate branch NOT merged into main -> proves inRevision: 'no' (and B3 mixed ancestor + non-ancestor -> 'no')!
    await git(repo, ['checkout', '-b', 'feature-unmerged']);
    writeFileAtomic(path.join(repo, 'packages', 'core', 'src', 'branch-only.ts'), 'export const branchOnly = true;\n');
    await git(repo, ['add', 'packages/core/src/branch-only.ts']);
    await git(repo, ['commit', '-m', 'Branch-only work for demo-2']);
    const unmergedSha = await git(repo, ['rev-parse', 'HEAD']);
    await git(repo, ['checkout', 'main']);

    const helpRes = await runCompiledSiteCli(['trajectory', '--help'], scratch);
    expect(helpRes.code).toBe(0);
    expect(helpRes.stdout).toContain('record <project>');
    expect(helpRes.stdout).toContain('link <project>');
    expect(helpRes.stdout).toContain('page <out>');
    expect(helpRes.stdout).toContain('export-v02 <out>');

    const launched = await runCompiledSiteCli(['launch', repo, '--out', out, '--no-remote', '--json'], scratch);
    expect(launched.code).toBe(0);
    const launchData = JSON.parse(launched.stdout) as { ok: true; capture: CaptureRecord };

    // Record Polaris goals first.
    const polRec = await runCompiledSiteCli(['polaris', 'record', repo, '--out', out, '--json'], scratch);
    expect(polRec.code).toBe(0);

    // Write Orrery record matching the pinned revision (including percent-encoded part path for A4).
    const orrery: SurfaceRecord = {
      contract: 1,
      surface: 'orrery',
      revision: launchData.capture.revision,
      headline: { text: 'Two packages.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 3, total: 3, rule: 'all parts' },
      entities: [
        { id: 'part:.', title: 'Repository root', label: 'observed', sources: ['tree'], facts: { kind: 'other' } },
        { id: 'part:packages/core', title: 'Core package', label: 'observed', sources: ['tree'], facts: { kind: 'package' } },
        { id: 'part:packages/space%20dir', title: 'Space dir package', label: 'observed', sources: ['tree'], facts: { kind: 'package' } },
      ],
      links: [{ from: 'part:packages/core', relation: 'realizes', to: 'goal:retry-queue', label: 'observed', sources: ['tree'] }],
      disagreements: [],
      unknowns: [],
    };
    writeJsonAtomic(path.join(out, 'data', 'orrery.json'), orrery);

    // Beads + PR fixtures exercising all 4 inRevision outcomes, B3 mixed-ancestry ('no'), B4 merge commit touches, A4 percent-encoded part path.
    const beadsPath = path.join(scratch, 'beads.json');
    const prsPath = path.join(scratch, 'prs.json');
    const nowIso = new Date().toISOString();
    writeJsonAtomic(beadsPath, [
      {
        id: 'demo-1',
        title: 'Durable retry storage (VIS-2)',
        status: 'closed',
        closed_at: nowIso,
        description: 'Implemented retry storage and VIS-2 reporting.',
      },
      {
        id: 'demo-2',
        title: 'Branch-only retry change',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Landed on branch commit ${unmergedSha}`,
      },
      {
        id: 'demo-mixed',
        title: 'Partially landed work across commits',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Landed commit ${demo1Sha} and follow-up commit ${unmergedSha}`,
      },
      {
        id: 'demo-3',
        title: 'Extend retry queue backoff',
        status: 'in_progress',
        description: 'Add jitter to durable retry queue in packages/core.',
      },
      {
        id: 'demo-4',
        title: 'Closed without commit reference',
        status: 'closed',
        closed_at: nowIso,
      },
      {
        id: 'demo-5',
        title: 'Expose VIS-2 diagnostics',
        status: 'open',
        description: 'Render VIS-2 diagnostics once demo-3 lands.',
        dependencies: [{ issue_id: 'demo-5', depends_on_id: 'demo-3', type: 'blocks' }],
      },
    ]);
    writeJsonAtomic(prsPath, [
      {
        number: 77,
        title: 'Merge PR #77 space-dir feature',
        state: 'MERGED',
        isDraft: false,
        mergedAt: nowIso,
        mergeCommit: { oid: mergeSha },
      },
    ]);

    const trajRec = await runCompiledSiteCli(
      ['trajectory', 'record', repo, '--out', out, '--beads-file', beadsPath, '--gh-prs-file', prsPath, '--no-live-trackers', '--json'],
      scratch,
    );
    expect(trajRec.code).toBe(0);
    const trajRecData = JSON.parse(trajRec.stdout) as { ok: true; record: SurfaceRecord };
    const byId = new Map(trajRecData.record.entities.map((e) => [e.id, e]));
    expect(unwrapFact(byId.get('work:bd/demo-1')!.facts['inRevision'])).toBe('yes');
    expect(unwrapFact(byId.get('work:bd/demo-2')!.facts['inRevision'])).toBe('no');
    // B3: referencing BOTH an ancestor commit and a non-ancestor commit must report inRevision: 'no'!
    expect(unwrapFact(byId.get('work:bd/demo-mixed')!.facts['inRevision'])).toBe('no');
    expect(unwrapFact(byId.get('work:bd/demo-3')!.facts['inRevision'])).toBe('none yet');
    expect(unwrapFact(byId.get('work:bd/demo-4')!.facts['inRevision'])).toBe('unknown');
    expect(unwrapFact(byId.get('work:bd/demo-5')!.facts['state'])).toBe('blocked');
    expect(unwrapFact(byId.get('work:gh/pr-77')!.facts['inRevision'])).toBe('yes');

    // Run trajectory link: verifies observed git diff-tree touches on normal commits AND B4 merge commit + A4 percent-decoded part path!
    const trajLink = await runCompiledSiteCli(['trajectory', 'link', repo, '--out', out, '--json'], scratch);
    expect(trajLink.code).toBe(0);
    const linkedData = JSON.parse(trajLink.stdout) as {
      ok: true;
      record: SurfaceRecord;
      linkedServes: number;
      linkedTouches: number;
      preservedRequires: number;
    };
    expect(linkedData.preservedRequires).toBe(1);
    expect(linkedData.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/demo-1', relation: 'touches', to: 'part:packages/core', label: 'observed', sources: ['git-log'] }),
    );
    expect(linkedData.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/demo-1', relation: 'touches', to: 'part:.', label: 'observed', sources: ['git-log'] }),
    );
    expect(linkedData.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/demo-2', relation: 'touches', to: 'part:packages/core', label: 'observed', sources: ['git-log'] }),
    );
    // B4 + A4: merge commit PR #77 observed-touches percent-encoded part:packages/space%20dir via --first-parent -m!
    expect(linkedData.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:gh/pr-77', relation: 'touches', to: 'part:packages/space%20dir', label: 'observed', sources: ['git-log'] }),
    );
    expect(linkedData.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/demo-3', relation: 'serves', to: 'goal:retry-queue', label: 'inferred' }),
    );
    expect(linkedData.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/demo-5', relation: 'serves', to: 'goal:vis-2', label: 'observed' }),
    );

    // Render Orrery HTML with incoming touches links, then Polaris page, Trajectory page, Join, and Check 7/7!
    const orreryBody = `<section class="headline-panel"><p class="headline-answer" data-headline>One core package. <span class="label observed">observed</span></p></section>
      ${orrery.entities
        .map((part) => {
          const items = [
            ...orrery.links
              .filter((l) => l.relation === 'realizes' && l.from === part.id)
              .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../polaris/index.html#${l.to}">${l.to}</a></li>`),
            ...linkedData.record.links
              .filter((l) => l.relation === 'touches' && l.to === part.id)
              .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../trajectory/index.html#${l.from}">${l.from}</a></li>`),
          ];
          return `<article class="entity" id="${part.id}"><h2>${part.title}</h2><span class="label observed">observed</span><ul class="link-list">${items.join('')}</ul></article>`;
        })
        .join('\n')}`;
    writeFileAtomic(
      path.join(out, 'orrery', 'index.html'),
      renderPageShell({ capture: launchData.capture, page: 'orrery', title: 'Orrery', assetPrefix: '..', bodyHtml: orreryBody }),
    );

    const polPage = await runCompiledSiteCli(['polaris', 'page', out, '--json'], scratch);
    expect(polPage.code).toBe(0);
    const trajPage = await runCompiledSiteCli(['trajectory', 'page', out, '--json'], scratch);
    expect(trajPage.code).toBe(0);
    const joinRes = await runCompiledSiteCli(['join', out, '--json'], scratch);
    expect(joinRes.code).toBe(0);
    const checkRes = await runCompiledSiteCli(['check', out, '--json'], scratch);
    expect(checkRes.code).toBe(0);
    const checkData = JSON.parse(checkRes.stdout) as { passed: boolean; checks: { id: number; passed: boolean; checked: number }[] };
    expect(checkData.passed).toBe(true);
    expect(checkData.checks).toHaveLength(7);
    expect(checkData.checks.every((c) => c.passed && c.checked > 0)).toBe(true);

    // Git commit fallback when no tracker was read (--no-live-trackers and no fixture files).
    const fbLaunch = await runCompiledSiteCli(['launch', repo, '--out', fallbackOut, '--no-remote', '--json'], scratch);
    expect(fbLaunch.code).toBe(0);
    const fbRec = await runCompiledSiteCli(['trajectory', 'record', repo, '--out', fallbackOut, '--no-live-trackers', '--json'], scratch);
    expect(fbRec.code).toBe(0);
    const fbData = JSON.parse(fbRec.stdout) as { ok: true; record: SurfaceRecord };
    expect(fbData.record.entities.length).toBeGreaterThanOrEqual(1);
    expect(fbData.record.entities[0]!.id.startsWith('work:git/')).toBe(true);
    expect(fbData.record.coverage.total).toBeNull();
    expect(fbData.record.headline.label).toBe('unknown');

    // B1: export-v02 refuses writing inside project AND inside a separate enclosing Git repo!
    const insideRepoV02 = await runCompiledSiteCli(['trajectory', 'export-v02', out, '--to', path.join(repo, 'v02-bad')], scratch);
    expect(insideRepoV02.code).toBe(2);
    const otherGitRepo = path.join(scratch, 'other-repo');
    fs.mkdirSync(otherGitRepo);
    await initGitRepo(otherGitRepo);
    const insideOtherRepoV02 = await runCompiledSiteCli(['trajectory', 'export-v02', out, '--to', path.join(otherGitRepo, 'v02-bad')], scratch);
    expect(insideOtherRepoV02.code).toBe(2);

    // Direct v02 validation: export via CLI, then feed directly into apps/trajectory-study/v02/input.mjs + project.mjs!
    for (const rel of V02_STUDY_PATHS) {
      expect(fs.existsSync(path.join(REPO_ROOT, rel))).toBe(true);
    }
    const expRes = await runCompiledSiteCli(['trajectory', 'export-v02', out, '--to', v02Dir, '--json'], scratch);
    expect(expRes.code).toBe(0);
    const expData = JSON.parse(expRes.stdout) as {
      ok: true;
      ntPath: string;
      catalogPath: string;
      workItems: number;
      outcomes: number;
      relations: number;
      catalogEntry: { file: string; identity: string; capture: string; issuers: string[]; digest: string };
    };

    const ntText = fs.readFileSync(expData.ntPath, 'utf8');
    const entry = JSON.parse(fs.readFileSync(expData.catalogPath, 'utf8')) as {
      file: string;
      identity: string;
      capture: string;
      issuers: string[];
      digest: string;
    };

    const inputMod = (await import(pathToFileURL(path.join(REPO_ROOT, 'apps/trajectory-study/v02/input.mjs')).href)) as {
      native: (text: string) => unknown[];
      resolve: (rows: unknown[], authority: unknown) => { rows: unknown[] };
    };
    const projectMod = (await import(pathToFileURL(path.join(REPO_ROOT, 'apps/trajectory-study/v02/project.mjs')).href)) as {
      project02: (rows: unknown[]) => {
        profile: string;
        digest: string;
        items: { id: string; uri: string; requires: string[] }[];
        outcomes: { goal: string; title: string; targets: string[]; required: string[] }[];
      };
    };

    const resolved = inputMod.resolve(inputMod.native(ntText), entry);
    const view = projectMod.project02(resolved.rows);

    expect(view.digest).toBe(entry.digest);
    expect(view.profile).toBe('0.2');
    expect(view.items).toHaveLength(expData.workItems);
    expect(view.outcomes).toHaveLength(expData.outcomes);

    // Verify requires edge (demo-5 -> demo-3), observed RequiredFor (demo-5 -> VIS-2), and inferred Candidate (demo-3 -> Retry queue).
    const demo3 = view.items.find((i) => i.id === 'demo-3');
    const demo5 = view.items.find((i) => i.id === 'demo-5');
    expect(demo3).toBeDefined();
    expect(demo5).toBeDefined();
    expect(demo5!.requires).toContain(demo3!.uri);

    const retryOutcome = view.outcomes.find((o) => o.title === 'Retry queue');
    const vis2Outcome = view.outcomes.find((o) => o.title.includes('VIS-2'));
    expect(retryOutcome).toBeDefined();
    expect(vis2Outcome).toBeDefined();
    expect(retryOutcome!.targets).toContain(demo3!.uri);
    expect(vis2Outcome!.required).toContain(demo5!.uri);

    // A2: Verify repo providers.json lists trajectory, platform (with diff/run), and orrery as adapters.
    const repoProviders = await runCompiledSiteCli(['providers', '--root', REPO_ROOT, '--json'], scratch);
    expect(repoProviders.code).toBe(0);
    const repoProvData = JSON.parse(repoProviders.stdout) as {
      ok: true;
      surfaces: {
        surface: string;
        mode: string;
        stages: string[];
        entryAvailable: boolean;
        sourceAvailable: boolean;
        supplements?: { name: string; mode: string; branch: string | null }[];
      }[];
    };
    const trajProv = repoProvData.surfaces.find((s) => s.surface === 'trajectory');
    expect(trajProv).toEqual(
      expect.objectContaining({
        surface: 'trajectory',
        mode: 'adapter',
        stages: ['record', 'link', 'page'],
        entryAvailable: fs.existsSync(COMPILED_CLI),
        sourceAvailable: true,
      }),
    );
    const orreryProv = repoProvData.surfaces.find((s) => s.surface === 'orrery');
    expect(orreryProv).toEqual(
      expect.objectContaining({
        surface: 'orrery',
        mode: 'adapter',
        stages: ['record', 'link', 'page'],
        entryAvailable: fs.existsSync(COMPILED_CLI),
        sourceAvailable: true,
      }),
    );
    expect(orreryProv?.supplements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'orrery-study-cli', mode: 'helper', branch: 'Tzeusy/orrery' }),
      ]),
    );
    const platformProv = repoProvData.surfaces.find((s) => s.surface === 'platform');
    expect(platformProv?.stages).toEqual(['launch', 'join', 'check', 'diff', 'run']);
  });

  it('runs syzygy site run end-to-end on a real Git repo (proving exact tracked file partition, git cat-file --batch binary/symlink/credential skipping, cross-surface links, 7/7 check) and diffs two revisions via syzygy site diff', async () => {
    const scratch = makeTempDir('syzygy-site-run-diff-');
    const repo = path.join(scratch, 'relay-e2e');
    const outA = path.join(scratch, 'site-a');
    const outB = path.join(scratch, 'site-b');
    fs.mkdirSync(repo);
    await git(repo, ['init', '-b', 'main']);

    // Commit 1: doctrine, openspec, two product parts (packages/core + apps/cli), docs, binary asset,
    // tracked 120000 symlink, and tracked credential .env file.
    writeFileAtomic(
      path.join(repo, 'VISION.md'),
      `# Relay E2E

Deliver local operational messages reliably with full traceability.

## Problem

Restarts drop pending messages when storage is only kept in memory.

## Retry Queue

Persist queued messages and retry failed deliveries with backoff.

## Delivery Reporter

Summarize delivery counts and unresolved failures locally.

## Non-goals

- **No hosted cloud service.** Stay strictly local.
`,
    );
    writeJsonAtomic(path.join(repo, 'packages', 'core', 'package.json'), {
      name: '@e2e/core',
      description: 'Core retry queue persistence and delivery scheduler.',
    });
    writeFileAtomic(
      path.join(repo, 'packages', 'core', 'src', 'queue.ts'),
      'export function scheduleRetry(id: string): string {\n  return id;\n}\n',
    );
    writeFileAtomic(
      path.join(repo, 'packages', 'core', 'src', 'queue.test.ts'),
      'import { scheduleRetry } from "./queue.js";\nvoid scheduleRetry("a");\n',
    );
    writeJsonAtomic(path.join(repo, 'apps', 'cli', 'package.json'), {
      name: '@e2e/cli',
      description: 'CLI entrypoint for local retry queue execution.',
      dependencies: { '@e2e/core': '0.0.0' },
    });
    writeFileAtomic(
      path.join(repo, 'apps', 'cli', 'src', 'main.ts'),
      'import { scheduleRetry } from "../../../packages/core/src/queue.js";\nconsole.log(scheduleRetry("cli"));\n',
    );
    writeFileAtomic(path.join(repo, 'docs', 'guide.md'), '# Usage Guide\n\nLocal CLI usage.\n');
    // Binary blob (contains NUL bytes) in assets/
    fs.mkdirSync(path.join(repo, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'assets', 'icon.bin'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]));
    // Tracked credential file (.env) -> counted in root part files, NEVER opened, makes root lines 'unknown'!
    writeFileAtomic(path.join(repo, '.env'), 'SECRET_KEY=must-never-be-opened\n');
    // Tracked 120000 symlink -> excluded from regular blobs and disclosed in leftOut/unknowns.
    fs.symlinkSync('docs/guide.md', path.join(repo, 'GUIDE-LINK.md'));

    await git(repo, ['add', '.']);
    await git(repo, ['commit', '-m', 'Initial relay packages for e2e-1']);
    const rev1 = await git(repo, ['rev-parse', 'HEAD']);

    const beadsPath1 = path.join(scratch, 'beads-1.json');
    const nowIso = new Date().toISOString();
    writeJsonAtomic(beadsPath1, [
      {
        id: 'e2e-1',
        title: 'Implement retry queue persistence',
        status: 'in_progress',
        description: 'Build durable retry queue storage in packages/core.',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: 'e2e-2',
        title: 'Build delivery reporter package',
        status: 'open',
        description: 'Add delivery reporter summarizing counts and unresolved failures.',
        created_at: nowIso,
        updated_at: nowIso,
      },
    ]);

    // Verify help outputs for new CLI commands.
    for (const helpArgs of [
      ['orrery', '--help'],
      ['diff', '--help'],
      ['run', '--help'],
    ] as const) {
      const help = await runCompiledSiteCli(helpArgs, scratch);
      expect(help.code).toBe(0);
      expect(help.stdout.length).toBeGreaterThan(40);
    }

    // Run 1: end-to-end deterministic `syzygy site run`
    const run1 = await runCompiledSiteCli(
      ['run', repo, '--out', outA, '--no-remote', '--beads-file', beadsPath1, '--no-live-trackers', '--json'],
      scratch,
    );
    expect(run1.code).toBe(0);
    const run1Data = JSON.parse(run1.stdout) as {
      ok: true;
      orreryMode: string;
      capture: CaptureRecord;
      check: { passed: boolean; checks: { id: number; passed: boolean; checked: number }[] };
    };
    expect(run1Data.orreryMode).toBe('git');
    expect(run1Data.capture.revision).toBe(rev1);
    expect(run1Data.check.passed).toBe(true);
    expect(run1Data.check.checks).toHaveLength(7);
    expect(run1Data.check.checks.every((c) => c.passed && c.checked > 0)).toBe(true);

    // Assert exact tracked regular blob partition: sum(part.facts.files) === trackedTotal!
    const tracked1 = await listTrackedFiles(repo, rev1);
    expect(tracked1.ok).toBe(true);
    if (!tracked1.ok) return;
    const orrery1 = JSON.parse(fs.readFileSync(path.join(outA, 'data', 'orrery.json'), 'utf8')) as SurfaceRecord;
    const sumFiles1 = orrery1.entities.reduce((sum, e) => sum + Number(unwrapFact(e.facts['files'])), 0);
    expect(sumFiles1).toBe(tracked1.files.length);

    const parts1 = new Map(orrery1.entities.map((e) => [e.id, e]));
    // Binary-only assets/ reports lines: 'unknown'; root with .env reports lines: 'unknown' and never leaks secret!
    expect(unwrapFact(parts1.get('part:assets')!.facts['lines'])).toBe('unknown');
    expect(unwrapFact(parts1.get('part:.')!.facts['lines'])).toBe('unknown');
    expect(JSON.stringify(orrery1)).not.toContain('must-never-be-opened');
    expect(orrery1.sources).toContainEqual(expect.objectContaining({ id: 'credential-paths', status: 'withheld' }));
    expect(orrery1.unknowns.some((u) => u.reason.includes('symlink'))).toBe(true);

    // packages/core has exact line count (package.json + queue.ts + queue.test.ts), tests: true, ISO lastChanged!
    const core1 = parts1.get('part:packages/core')!;
    expect(typeof unwrapFact(core1.facts['lines'])).toBe('number');
    expect(Number(unwrapFact(core1.facts['lines']))).toBeGreaterThan(5);
    expect(unwrapFact(core1.facts['tests'])).toBe(true);
    expect(String(unwrapFact(core1.facts['lastChanged']))).toMatch(/^\d{4}-\d{2}-\d{2}$/u);

    // Cross-surface links across all 3 surfaces!
    expect(orrery1.links).toContainEqual(
      expect.objectContaining({ from: 'part:apps/cli', relation: 'depends-on', to: 'part:packages/core', label: 'observed' }),
    );
    expect(orrery1.links).toContainEqual(
      expect.objectContaining({ from: 'part:packages/core', relation: 'realizes', to: 'goal:retry-queue' }),
    );
    const traj1 = JSON.parse(fs.readFileSync(path.join(outA, 'data', 'trajectory.json'), 'utf8')) as SurfaceRecord;
    expect(traj1.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/e2e-1', relation: 'touches', to: 'part:packages/core', label: 'observed' }),
    );
    expect(traj1.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/e2e-1', relation: 'serves', to: 'goal:retry-queue' }),
    );

    // Commit 2: add packages/delivery-reporter and close bead e2e-2.
    writeJsonAtomic(path.join(repo, 'packages', 'delivery-reporter', 'package.json'), {
      name: '@e2e/delivery-reporter',
      description: 'Summarizes delivery counts and unresolved failures locally.',
      dependencies: { '@e2e/core': '0.0.0' },
    });
    writeFileAtomic(
      path.join(repo, 'packages', 'delivery-reporter', 'src', 'report.ts'),
      'export const formatReport = (n: number): string => `deliveries:${n}`;\n',
    );
    await git(repo, ['add', 'packages/delivery-reporter']);
    await git(repo, ['commit', '-m', 'Add delivery reporter package for e2e-2']);
    const rev2 = await git(repo, ['rev-parse', 'HEAD']);

    const beadsPath2 = path.join(scratch, 'beads-2.json');
    writeJsonAtomic(beadsPath2, [
      {
        id: 'e2e-1',
        title: 'Implement retry queue persistence',
        status: 'in_progress',
        description: 'Build durable retry queue storage in packages/core.',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: 'e2e-2',
        title: 'Build delivery reporter package',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Implemented in commit ${rev2}`,
        description: 'Add delivery reporter summarizing counts and unresolved failures.',
        created_at: nowIso,
        updated_at: nowIso,
      },
    ]);

    // Run 2 on Commit 2
    const run2 = await runCompiledSiteCli(
      ['run', repo, '--out', outB, '--no-remote', '--beads-file', beadsPath2, '--no-live-trackers', '--json'],
      scratch,
    );
    expect(run2.code).toBe(0);
    const run2Data = JSON.parse(run2.stdout) as { ok: true; check: { passed: boolean } };
    expect(run2Data.check.passed).toBe(true);

    // Diff outA -> outB via compiled CLI
    const diffRes = await runCompiledSiteCli(['diff', outA, outB, '--json'], scratch);
    expect(diffRes.code).toBe(0);
    const diffData = JSON.parse(diffRes.stdout) as {
      ok: true;
      sameProject: boolean;
      revisionA: string;
      revisionB: string;
      surfaces: {
        orrery: {
          added: { id: string; title: string }[];
          addedLinks: { from: string; relation: string; to: string }[];
        };
        trajectory: {
          changed: { id: string; changes: string[] }[];
        };
      };
      gaps: { key: string; beforeCount: number | 'unknown'; afterCount: number | 'unknown'; countDelta: number | 'unknown' }[];
    };
    expect(diffData.ok).toBe(true);
    expect(diffData.sameProject).toBe(true);
    expect(diffData.revisionA).toBe(rev1);
    expect(diffData.revisionB).toBe(rev2);
    expect(diffData.surfaces.orrery.added).toContainEqual({
      id: 'part:packages/delivery-reporter',
      title: 'packages/delivery-reporter',
    });
    expect(diffData.surfaces.orrery.addedLinks).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/delivery-reporter',
        relation: 'realizes',
        to: 'goal:delivery-reporter',
      }),
    );
    const changedE2e2 = diffData.surfaces.trajectory.changed.find((c) => c.id === 'work:bd/e2e-2');
    expect(changedE2e2).toBeDefined();
    expect(changedE2e2!.changes.some((c) => c.includes('fact.state:') && c.includes('"closed"'))).toBe(true);

    // Gap goals-without-parts dropped by 1 (delivery-reporter is now realized)!
    const gwpGap = diffData.gaps.find((g) => g.key === 'goals-without-parts')!;
    expect(gwpGap.countDelta).toBe(-1);
    // Gap goals-without-open-work increased by 1 (e2e-2 closed, so delivery-reporter has no open work serving it)!
    const gwowGap = diffData.gaps.find((g) => g.key === 'goals-without-open-work')!;
    expect(gwowGap.countDelta).toBe(1);

    // B2 regression: invoking `syzygy site run` with a Git repository SUBDIRECTORY resolves the repo root cleanly and passes 7/7!
    const outSub = path.join(scratch, 'site-subdir');
    const subdirRun = await runCompiledSiteCli(
      ['run', path.join(repo, 'packages', 'core'), '--out', outSub, '--no-remote', '--beads-file', beadsPath2, '--no-live-trackers', '--json'],
      scratch,
    );
    expect(subdirRun.code).toBe(0);
    const subdirData = JSON.parse(subdirRun.stdout) as {
      ok: true;
      capture: CaptureRecord;
      check: { passed: boolean; checks: { id: number; passed: boolean; checked: number }[] };
    };
    expect(subdirData.capture.project.path).toBe(fs.realpathSync(repo));
    expect(subdirData.check.passed).toBe(true);
    expect(subdirData.check.checks).toHaveLength(7);
  });
});
