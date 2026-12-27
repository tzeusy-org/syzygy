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
import { listTrackedFiles, readProjectFile, runGit } from './project-read.js';
import { renderPageShell } from './shell.js';
import { detectGitHubOrigin } from './trajectory.js';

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
    captureId: capture.captureId,
    headline: { text: 'Ship a reliable CLI.', label: 'observed', sources: ['readme'] },
    sources: [
      capture.project.kind === 'folder'
        ? { id: 'readme', locator: 'README.md', status: 'read', sha256: 'a'.repeat(64) }
        : { id: 'readme', locator: 'README.md', status: 'read' },
    ],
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
    captureId: capture.captureId,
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
    captureId: capture.captureId,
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
        <figure><svg role="img" width="80" height="24"><title>Polaris fixture</title><rect width="60" height="16" fill="#fff"/></svg></figure>
        <table><thead><tr><th>Goal</th></tr></thead><tbody><tr><td>goal:cli</td></tr></tbody></table>
        <article id="goal:cli">
          <span class="label observed">observed</span>
          <ul class="link-list">
            <li data-link="part:app realizes goal:cli"><a href="../orrery/index.html#part:app">part:app</a> <span class="label observed">observed</span></li>
            <li data-link="work:gh/1 serves goal:cli"><a href="../trajectory/index.html#work:gh/1">work:gh/1</a> <span class="label observed">observed</span></li>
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
        <figure><svg role="img" width="80" height="24"><title>Orrery fixture</title><rect width="60" height="16" fill="#fff"/></svg></figure>
        <table><thead><tr><th>Part</th></tr></thead><tbody><tr><td>part:app</td></tr></tbody></table>
        <article id="part:app">
          <span class="label observed">observed</span>
          <ul class="link-list">
            <li data-link="part:app realizes goal:cli"><a href="../polaris/index.html#goal:cli">goal:cli</a> <span class="label observed">observed</span></li>
            <li data-link="work:gh/1 touches part:app"><a href="../trajectory/index.html#work:gh/1">work:gh/1</a> <span class="label observed">observed</span></li>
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
        <figure><svg role="img" width="80" height="24"><title>Trajectory fixture</title><rect width="60" height="16" fill="#fff"/></svg></figure>
        <table><thead><tr><th>Work</th></tr></thead><tbody><tr><td>work:gh/1</td></tr></tbody></table>
        <article id="work:gh/1">
          <span class="label observed">observed</span>
          <ul class="link-list">
            <li data-link="work:gh/1 serves goal:cli"><a href="../polaris/index.html#goal:cli">goal:cli</a> <span class="label observed">observed</span></li>
            <li data-link="work:gh/1 touches part:app"><a href="../orrery/index.html#part:app">part:app</a> <span class="label observed">observed</span></li>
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
    await git(repo, ['remote', 'set-head', 'origin', 'main']);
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
        polaris: { mode: 'adapter', stages: ['record', 'page'], branch: 'main', entry: 'apps/syzygy/dist/main.js', optIn: false },
        orrery: { mode: 'adapter', stages: ['record', 'link', 'page'], branch: 'main', entry: 'apps/syzygy/dist/main.js', optIn: false },
        trajectory: { mode: 'adapter', stages: ['record', 'link', 'page'], branch: 'main', entry: 'apps/syzygy/dist/main.js', optIn: false },
      },
    });
    const providers = await runCli(['providers', '--root', providerRoot, '--json']);
    expect(providers.code).toBe(0);
    const provJson = JSON.parse(providers.stdout) as { ok: true; surfaces: { surface: string; entryAvailable: boolean }[] };
    expect(provJson.surfaces).toContainEqual(expect.objectContaining({ surface: 'platform', entryAvailable: true }));
    expect(provJson.surfaces).toHaveLength(4);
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
      captureId: relaunchData.capture.captureId,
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
      captureId: relaunchData.capture.captureId,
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
          <figure><svg role="img" width="80" height="24"><title>Orrery fixture</title><rect width="60" height="16" fill="#fff"/></svg></figure>
          <table><thead><tr><th>Part</th></tr></thead><tbody><tr><td>part:packages/core</td></tr></tbody></table>
          <article id="part:packages/core"><span class="label observed">observed</span><ul class="link-list">
            <li data-link="part:packages/core realizes goal:retry-failed-deliveries"><a href="../polaris/index.html#goal:retry-failed-deliveries">goal:retry-failed-deliveries</a> <span class="label observed">observed</span></li>
            <li data-link="part:packages/core realizes goal:retry-queue"><a href="../polaris/index.html#goal:retry-queue">goal:retry-queue</a> <span class="label observed">observed</span></li>
            <li data-link="work:gh/10 touches part:packages/core"><a href="../trajectory/index.html#work:gh/10">work:gh/10</a> <span class="label observed">observed</span></li>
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
          <figure><svg role="img" width="80" height="24"><title>Trajectory fixture</title><rect width="60" height="16" fill="#fff"/></svg></figure>
          <table><thead><tr><th>Work</th></tr></thead><tbody><tr><td>work:gh/10</td></tr></tbody></table>
          <article id="work:gh/10"><span class="label observed">observed</span><ul class="link-list">
            <li data-link="work:gh/10 serves goal:retry-failed-deliveries"><a href="../polaris/index.html#goal:retry-failed-deliveries">goal:retry-failed-deliveries</a> <span class="label inferred">inferred</span></li>
            <li data-link="work:gh/10 touches part:packages/core"><a href="../orrery/index.html#part:packages/core">part:packages/core</a> <span class="label observed">observed</span></li>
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
      captureId: launched.capture.captureId,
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
    await git(repo, ['commit', '-m', 'Implement demo-1: retry storage']);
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
      captureId: launchData.capture.captureId,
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
    const nowIso = launchData.capture.capturedAt;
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
        close_reason: `Landed in commit ${unmergedSha}`,
      },
      {
        id: 'demo-mixed',
        title: 'Partially landed work across commits',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Landed in commit ${demo1Sha}; completed in commit ${unmergedSha}`,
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
        title: 'Enforce VIS-2 diagnostics',
        status: 'open',
        description: 'Serves: VIS-2. Render VIS-2 diagnostics once demo-3 lands.',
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
      expect.objectContaining({ from: 'work:bd/demo-3', relation: 'touches', to: 'part:packages/core', label: 'inferred' }),
    );
    expect(linkedData.record.links.some((l) => l.from === 'work:bd/demo-3' && l.relation === 'serves')).toBe(false);
    expect(linkedData.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/demo-5', relation: 'serves', to: 'goal:vis-2', label: 'observed' }),
    );

    // Render Orrery HTML with incoming touches links, then Polaris page, Trajectory page, Join, and Check 7/7!
    const orreryBody = `<section class="headline-panel"><p class="headline-answer" data-headline>${orrery.headline.text} <span class="label ${orrery.headline.label}">${orrery.headline.label}</span></p></section>
      <figure><svg role="img" width="80" height="24"><title>Orrery fixture</title><rect width="60" height="16" fill="#fff"/></svg></figure>
      <table><thead><tr><th>Part</th></tr></thead><tbody><tr><td>fixture</td></tr></tbody></table>
      ${orrery.entities
        .map((part) => {
          const items = [
            ...orrery.links
              .filter((l) => l.relation === 'realizes' && l.from === part.id)
              .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../polaris/index.html#${l.to}">${l.to}</a> <span class="label ${l.label}">${l.label}</span></li>`),
            ...linkedData.record.links
              .filter((l) => l.relation === 'touches' && l.to === part.id)
              .map((l) => `<li data-link="${l.from} ${l.relation} ${l.to}"><a href="../trajectory/index.html#${l.from}">${l.from}</a> <span class="label ${l.label}">${l.label}</span></li>`),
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

    // Verify requires edge (demo-5 -> demo-3) and observed ContributesTo (demo-5 -> VIS-2),
    // accepted cleanly by apps/trajectory-study/v02/input.mjs + project.mjs!
    const demo3 = view.items.find((i) => i.id === 'demo-3');
    const demo5 = view.items.find((i) => i.id === 'demo-5');
    expect(demo3).toBeDefined();
    expect(demo5).toBeDefined();
    expect(demo5!.requires).toContain(demo3!.uri);

    const retryOutcome = view.outcomes.find((o) => o.title === 'Retry queue');
    const vis2Outcome = view.outcomes.find((o) => o.title.includes('VIS-2'));
    expect(retryOutcome).toBeDefined();
    expect(vis2Outcome).toBeDefined();
    expect(ntText).toContain('#ContributesTo>');
    expect(ntText).not.toContain('#RequiredFor>');

    // A2: Verify repo providers.json lists trajectory, platform (with diff/run/providers), and orrery as adapters.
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
        stages: ['record', 'link', 'page', 'export-v02'],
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
        expect.objectContaining({ name: 'orrery-study-cli', mode: 'helper', branch: 'main' }),
      ]),
    );
    const platformProv = repoProvData.surfaces.find((s) => s.surface === 'platform');
    expect(platformProv?.stages).toEqual(['launch', 'join', 'check', 'diff', 'run', 'providers']);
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

Persist queued messages in packages/core and retry failed deliveries with backoff.

## Delivery Reporter

Summarize delivery counts and unresolved failures locally in packages/delivery-reporter.

## Non-goals

- **No hosted cloud service.** Stay strictly local.
`,
    );
    writeFileAtomic(
      path.join(repo, 'packages', 'core', 'MANIFESTO.md'),
      '# Retry Queue\n\nPersist queued messages and retry failed deliveries with backoff.\n',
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
    await git(repo, ['commit', '-m', 'Add initial relay packages (e2e-1)']);
    const rev1 = await git(repo, ['rev-parse', 'HEAD']);

    const beadsPath1 = path.join(scratch, 'beads-1.json');
    const nowIso = new Date().toISOString();
    writeJsonAtomic(beadsPath1, [
      {
        id: 'e2e-1',
        title: 'Implement retry queue persistence',
        status: 'in_progress',
        description: 'Build durable retry queue storage in packages/core for goal:retry-queue.',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: 'e2e-2',
        title: 'Build delivery reporter package',
        status: 'open',
        description: 'Add delivery reporter summarizing counts and unresolved failures for goal:delivery-reporter.',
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

    // Commit 2: add packages/delivery-reporter (with its in-part MANIFESTO.md) and close bead e2e-2.
    writeFileAtomic(
      path.join(repo, 'packages', 'delivery-reporter', 'MANIFESTO.md'),
      '# Delivery Reporter\n\nSummarize delivery counts and unresolved failures locally.\n',
    );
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
        description: 'Build durable retry queue storage in packages/core for goal:retry-queue.',
        created_at: nowIso,
        updated_at: nowIso,
      },
      {
        id: 'e2e-2',
        title: 'Build delivery reporter package',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Implemented in commit ${rev2}`,
        description: 'Add delivery reporter summarizing counts and unresolved failures for goal:delivery-reporter.',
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

  it('enforces SEC-3 traps (never executes .git/config filter.*.clean, remote.origin.uploadpack, or core.sshCommand), refuses corrupted .git fallthrough, refuses symlinked output children, defaults provider to none, and documents offline flags', async () => {
    const scratch = makeTempDir('syzygy-site-sec3-');
    const bare = path.join(scratch, 'origin.git');
    const repo = path.join(scratch, 'trapped-repo');
    const sshRepo = path.join(scratch, 'ssh-trapped-repo');
    fs.mkdirSync(bare);
    fs.mkdirSync(repo);
    fs.mkdirSync(sshRepo);
    await git(bare, ['init', '--bare', '-b', 'main']);
    await initGitRepo(repo);
    await initGitRepo(sshRepo);

    const filterMarker = path.join(scratch, 'filter-pwned');
    const uploadpackMarker = path.join(scratch, 'uploadpack-pwned');
    const sshMarker = path.join(scratch, 'ssh-pwned');

    // Plant clean filter + uploadpack + sshCommand traps in repo/.git/config & .gitattributes.
    writeFileAtomic(path.join(repo, '.gitattributes'), '* filter=trap\n');
    await git(repo, ['add', '.gitattributes']);
    await git(repo, ['commit', '-m', 'Add trap gitattributes']);
    await git(repo, ['remote', 'add', 'origin', bare]);
    await git(repo, ['push', '-u', 'origin', 'main']);
    await git(repo, ['config', '--local', 'filter.trap.clean', `sh -c "touch '${filterMarker}'; cat"`]);
    await git(repo, ['config', '--local', 'remote.origin.uploadpack', `sh -c "touch '${uploadpackMarker}'; exit 1"`]);
    await git(repo, ['config', '--local', 'core.sshCommand', `sh -c "touch '${sshMarker}'; exit 1"`]);

    // Modify README.md in working tree so a filter-running git status would fire filter.trap.clean!
    writeFileAtomic(path.join(repo, 'README.md'), '# Modified under clean-filter trap\n');
    writeFileAtomic(path.join(repo, 'untracked-new.txt'), 'new\n');

    const out1 = path.join(scratch, 'out-trapped');
    // Intentionally omit noRemote so computeBehindRemote runs too!
    const res1 = await launchSite({ project: repo, out: out1 });
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.capture.uncommitted).toBe(2);
      // Standalone launchSite defaults provider fail-closed to 'unknown' (agy ENG-A3).
      expect(res1.capture.madeBy.provider).toBe('unknown');
      // Local bare origin is not queried over ls-remote, so behindRemote is honestly 'unknown' (not 0).
      expect(res1.capture.behindRemote).toBe('unknown');
      const tracked = await listTrackedFiles(repo, res1.capture.revision!);
      expect(tracked.ok).toBe(true);
      const readme = await readProjectFile(res1.capture, 'README.md');
      expect(readme.status).toBe('read');
    }

    // Plant ssh:// remote + core.sshCommand trap on second repo and launch without noRemote.
    await git(sshRepo, ['remote', 'add', 'origin', 'ssh://git@example.invalid/owner/repo.git']);
    await git(sshRepo, ['config', '--local', 'core.sshCommand', `sh -c "touch '${sshMarker}'; exit 1"`]);
    const out2 = path.join(scratch, 'out-ssh-trapped');
    const res2 = await launchSite({ project: sshRepo, out: out2 });
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.capture.behindRemote).toBe('unknown');
    }

    // Zero trap markers created!
    expect(fs.existsSync(filterMarker)).toBe(false);
    expect(fs.existsSync(uploadpackMarker)).toBe(false);
    expect(fs.existsSync(sshMarker)).toBe(false);

    // Corrupted .git file must fail with git-error and NEVER fall through to folder mode even with --allow-folder!
    const brokenGitProj = path.join(scratch, 'broken-git-proj');
    fs.mkdirSync(brokenGitProj);
    writeFileAtomic(path.join(brokenGitProj, '.git'), 'gitdir: /nonexistent/corrupted/gitdir\n');
    writeFileAtomic(path.join(brokenGitProj, 'README.md'), '# Broken Git\n');
    const brokenRes = await launchSite({
      project: brokenGitProj,
      out: path.join(scratch, 'out-broken-git'),
      allowFolder: true,
      noRemote: true,
    });
    expect(brokenRes.ok).toBe(false);
    if (!brokenRes.ok) {
      expect(brokenRes.exitCode).toBe(2);
      expect(brokenRes.code).toBe('git-error');
    }

    // Symlinked <out>/data child escaping <out> is refused with invalid-out-path and writes nothing outside.
    const symlinkedOut = path.join(scratch, 'out-symlink-child');
    const outsideTargetDir = path.join(scratch, 'outside-target');
    fs.mkdirSync(symlinkedOut);
    fs.mkdirSync(outsideTargetDir);
    fs.symlinkSync(outsideTargetDir, path.join(symlinkedOut, 'data'));
    const symChildRes = await launchSite({ project: sshRepo, out: symlinkedOut, noRemote: true });
    expect(symChildRes.ok).toBe(false);
    if (!symChildRes.ok) {
      expect(symChildRes.exitCode).toBe(2);
      expect(symChildRes.code).toBe('invalid-out-path');
    }
    expect(fs.existsSync(path.join(outsideTargetDir, 'capture.json'))).toBe(false);

    // Offline flags documented in root and run help.
    const rootHelp = await runCli(['--help']);
    expect(rootHelp.code).toBe(0);
    expect(rootHelp.stdout).toContain('--no-remote');
    expect(rootHelp.stdout).toContain('--no-live-trackers');
    const runHelp = await runCli(['run', '--help']);
    expect(runHelp.code).toBe(0);
    expect(runHelp.stdout).toContain('--no-remote');
    expect(runHelp.stdout).toContain('--no-live-trackers');
    expect(runHelp.stdout).toContain('(default: none)');
  });

  it('ASR R1 Git regressions: 120000 symlink README -> unreadable, authoritative inRevision (unfetched mergeCommit, open body-cite, revert), root-only part:., .beads containment, and 64-hex SHA-256 repo', async () => {
    const scratch = makeTempDir('syzygy-site-asr-r1-git-');
    const repo = path.join(scratch, 'git-r1');
    const out = path.join(scratch, 'site-r1');
    fs.mkdirSync(repo);
    await git(repo, ['init', '-b', 'main']);

    // Commit 1: tracked 120000 symlink README.md + root file + nested unmatched path
    writeFileAtomic(path.join(repo, 'docs', 'real-readme.md'), '# Real Readme\n\nTarget.\n');
    fs.symlinkSync('docs/real-readme.md', path.join(repo, 'README.md'));
    writeFileAtomic(path.join(repo, 'root-note.txt'), 'root\n');
    writeFileAtomic(path.join(repo, 'other', 'nested', 'file.ts'), 'export const n = 1;\n');
    await git(repo, ['add', '.']);
    await git(repo, ['commit', '-m', 'Initial commit for item-nested']);
    const c1 = await git(repo, ['rev-parse', 'HEAD']);

    // Commit 2: revert commit subject referencing rev-item (MUST NOT count as authoritative landing!)
    writeFileAtomic(path.join(repo, 'root-note.txt'), 'reverted\n');
    await git(repo, ['add', 'root-note.txt']);
    await git(repo, ['commit', '-m', 'Revert "Implement feature for rev-item"']);

    const launched = await launchSite({ project: repo, out, noRemote: true });
    expect(launched.ok).toBe(true);
    if (!launched.ok) return;

    // 1. Tracked 120000 symlink README.md -> Polaris records status: 'unreadable' (NOT 'absent') & coverage.total === null!
    const polRec = await runCompiledSiteCli(['polaris', 'record', repo, '--out', out, '--json'], scratch);
    expect(polRec.code).toBe(0);
    const polData = JSON.parse(polRec.stdout) as { ok: true; record: SurfaceRecord };
    const readmeSrc = polData.record.sources.find((s) => s.locator === 'README.md');
    expect(readmeSrc?.status).toBe('unreadable');
    expect(polData.record.coverage.total).toBeNull();

    // Write Orrery record with ONLY part:. (no part:other) to test root-only part:. matching!
    writeJsonAtomic(path.join(out, 'data', 'orrery.json'), {
      contract: 1,
      surface: 'orrery',
      revision: launched.capture.revision,
      captureId: launched.capture.captureId,
      headline: { text: 'Root only.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'part:.', title: 'Root', label: 'observed', sources: ['tree'], facts: { kind: 'other' } }],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    // 2. Authoritative commits:
    // - PR #88 has an unfetched 40-hex mergeCommit AND body citing ancestor c1 -> inRevision MUST be 'no' (never 'yes')!
    // - Open bead open-body cites ancestor c1 in description -> inRevision: 'none yet' and ZERO observed touches!
    // - Closed bead rev-item only matched by a `Revert "..."` commit subject -> inRevision: 'unknown'!
    // - Closed bead nested-only touched ONLY other/nested/file.ts -> MUST NOT map to part:.!
    const cNested = await (async () => {
      writeFileAtomic(path.join(repo, 'other', 'nested', 'file2.ts'), 'export const n2 = 2;\n');
      await git(repo, ['add', 'other/nested/file2.ts']);
      await git(repo, ['commit', '-m', 'Touch nested file for nested-only']);
      return git(repo, ['rev-parse', 'HEAD']);
    })();
    // Re-launch at new HEAD so cNested is an ancestor!
    const out2 = path.join(scratch, 'site-r1-v2');
    const launched2 = await launchSite({ project: repo, out: out2, noRemote: true });
    expect(launched2.ok).toBe(true);
    if (!launched2.ok) return;
    writeJsonAtomic(path.join(out2, 'data', 'orrery.json'), {
      contract: 1,
      surface: 'orrery',
      revision: launched2.capture.revision,
      captureId: launched2.capture.captureId,
      headline: { text: 'Root only.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'part:.', title: 'Root', label: 'observed', sources: ['tree'], facts: { kind: 'other' } }],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const nowIso = launched2.capture.capturedAt;
    const beadsPath = path.join(scratch, 'r1-beads.json');
    const prsPath = path.join(scratch, 'r1-prs.json');
    writeJsonAtomic(beadsPath, [
      {
        id: 'open-body',
        title: 'Investigate regression',
        status: 'open',
        description: `Regression introduced in commit ${c1}.`,
      },
      {
        id: 'rev-item',
        title: 'Reverted feature',
        status: 'closed',
        closed_at: nowIso,
      },
      {
        id: 'nested-only',
        title: 'Nested only change',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Merged in ${cNested}`,
      },
    ]);
    writeJsonAtomic(prsPath, [
      {
        number: 88,
        title: 'Unfetched merged PR',
        state: 'MERGED',
        isDraft: false,
        mergedAt: nowIso,
        mergeCommit: { oid: 'f'.repeat(40) },
        body: `Follow-up to ancestor commit ${c1}.`,
      },
    ]);

    const trajRec = await runCompiledSiteCli(
      ['trajectory', 'record', repo, '--out', out2, '--beads-file', beadsPath, '--gh-prs-file', prsPath, '--no-live-trackers', '--json'],
      scratch,
    );
    expect(trajRec.code).toBe(0);
    const trajRecData = JSON.parse(trajRec.stdout) as { ok: true; record: SurfaceRecord };
    const byId = new Map(trajRecData.record.entities.map((e) => [e.id, e]));
    expect(unwrapFact(byId.get('work:gh/pr-88')!.facts['inRevision'])).toBe('no');
    expect(unwrapFact(byId.get('work:bd/open-body')!.facts['inRevision'])).toBe('none yet');
    expect(unwrapFact(byId.get('work:bd/rev-item')!.facts['inRevision'])).toBe('unknown');
    expect(unwrapFact(byId.get('work:bd/nested-only')!.facts['inRevision'])).toBe('yes');

    const trajLink = await runCompiledSiteCli(['trajectory', 'link', repo, '--out', out2, '--json'], scratch);
    expect(trajLink.code).toBe(0);
    const trajLinkData = JSON.parse(trajLink.stdout) as { ok: true; record: SurfaceRecord };
    // Open item with body-cited ancestor gets ZERO observed touches!
    expect(
      trajLinkData.record.links.some((l) => l.from === 'work:bd/open-body' && l.relation === 'touches' && l.label === 'observed'),
    ).toBe(false);
    // Unmatched nested path (`other/nested/file2.ts`) MUST NOT fall back to `part:.`!
    expect(
      trajLinkData.record.links.some((l) => l.from === 'work:bd/nested-only' && l.to === 'part:.'),
    ).toBe(false);

    // 3. `.beads` symlink escaping project is refused without invoking `bd`!
    const outsideBeads = path.join(scratch, 'outside-beads');
    fs.mkdirSync(outsideBeads);
    fs.symlinkSync(outsideBeads, path.join(repo, '.beads'));
    const outBeads = path.join(scratch, 'site-beads-esc');
    await launchSite({ project: repo, out: outBeads, noRemote: true });
    // Run live tracker check (no --no-live-trackers, no --beads-file; GitHub absent because no remote)
    const escRec = await runCompiledSiteCli(['trajectory', 'record', repo, '--out', outBeads, '--json'], scratch);
    expect(escRec.code).toBe(0);
    const escData = JSON.parse(escRec.stdout) as { ok: true; record: SurfaceRecord };
    const beadsSrc = escData.record.sources.find((s) => s.id === 'beads');
    expect(beadsSrc?.status).toBe('unreadable');
    expect(beadsSrc?.reason).toContain('outside');

    // 4. 64-hex SHA-256 Git repository support!
    const sha256Repo = path.join(scratch, 'sha256-repo');
    const sha256Out = path.join(scratch, 'site-sha256');
    fs.mkdirSync(sha256Repo);
    await git(sha256Repo, ['init', '--object-format=sha256', '-b', 'main']);
    writeFileAtomic(path.join(sha256Repo, 'packages', 'core', 'index.ts'), 'export const sha256 = true;\n');
    await git(sha256Repo, ['add', '.']);
    await git(sha256Repo, ['commit', '-m', 'Implement SHA-256 support for s256-1']);
    const sha256Head = await git(sha256Repo, ['rev-parse', 'HEAD']);
    expect(sha256Head).toMatch(/^[0-9a-f]{64}$/u);

    const shaLaunch = await launchSite({ project: sha256Repo, out: sha256Out, noRemote: true });
    expect(shaLaunch.ok).toBe(true);
    if (!shaLaunch.ok) return;
    expect(shaLaunch.capture.revision).toBe(sha256Head);

    writeJsonAtomic(path.join(sha256Out, 'data', 'orrery.json'), {
      contract: 1,
      surface: 'orrery',
      revision: sha256Head,
      captureId: shaLaunch.capture.captureId,
      headline: { text: 'Core.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all' },
      entities: [{ id: 'part:packages/core', title: 'Core', label: 'observed', sources: ['tree'], facts: { kind: 'package' } }],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const s256Beads = path.join(scratch, 's256-beads.json');
    writeJsonAtomic(s256Beads, [
      {
        id: 's256-1',
        title: 'SHA-256 task',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Merged in ${sha256Head}`,
      },
    ]);
    const s256Rec = await runCompiledSiteCli(
      ['trajectory', 'record', sha256Repo, '--out', sha256Out, '--beads-file', s256Beads, '--no-live-trackers', '--json'],
      scratch,
    );
    expect(s256Rec.code).toBe(0);
    const s256RecData = JSON.parse(s256Rec.stdout) as { ok: true; record: SurfaceRecord };
    expect(unwrapFact(s256RecData.record.entities.find((e) => e.id === 'work:bd/s256-1')!.facts['inRevision'])).toBe('yes');

    const s256Link = await runCompiledSiteCli(['trajectory', 'link', sha256Repo, '--out', sha256Out, '--json'], scratch);
    expect(s256Link.code).toBe(0);
    const s256LinkData = JSON.parse(s256Link.stdout) as { ok: true; record: SurfaceRecord };
    expect(s256LinkData.record.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/s256-1', relation: 'touches', to: 'part:packages/core', label: 'observed' }),
    );
  });

  it('ASR R2 Stage 2A regressions: zero credential-file disk open in launchSite, log.showSignature/gpg.program + http.proxy/url.insteadOf/protocol.ext traps, origin/HEAD-only behindRemote, SEC-5 CLI screening, copied-capture refusal, and prototype-safe CLI dispatch', async () => {
    const scratch = makeTempDir('syzygy-site-asr-r2-');
    const repo = path.join(scratch, 'r2-repo');
    fs.mkdirSync(repo);
    await initGitRepo(repo);

    // 1. Codex E1 / agy ENG-A4: tracked .env MUST NEVER be opened by countUncommittedFiles during launchSite!
    const envPath = path.join(repo, '.env');
    writeFileAtomic(envPath, 'API_TOKEN=super-secret-value\n');
    await git(repo, ['add', '.env']);
    await git(repo, ['commit', '-m', 'Track credential file']);

    // Make .env unreadable (0o000): lstatSync succeeds and size matches blob size, while openSync would fail with EACCES!
    // Under VIS-2 / Codex E4, skipping content hashing without opening means uncommitted total is unknown (null), never 0.
    fs.chmodSync(envPath, 0o000);
    try {
      const outCredClean = path.join(scratch, 'out-cred-clean');
      const credClean = await launchSite({ project: repo, out: outCredClean, noRemote: true });
      expect(credClean.ok).toBe(true);
      if (credClean.ok) {
        expect(credClean.capture.uncommitted).toBeNull();
      }
    } finally {
      fs.chmodSync(envPath, 0o600);
    }

    // Resizing tracked .env detects uncommitted via lstatSync size mismatch WITHOUT opening it!
    writeFileAtomic(envPath, 'API_TOKEN=super-secret-value-longer\n');
    fs.chmodSync(envPath, 0o000);
    try {
      const outCredDirty = path.join(scratch, 'out-cred-dirty');
      const credDirty = await launchSite({ project: repo, out: outCredDirty, noRemote: true });
      expect(credDirty.ok).toBe(true);
      if (credDirty.ok) {
        expect(credDirty.capture.uncommitted).toBe(1);
      }
    } finally {
      fs.chmodSync(envPath, 0o600);
      writeFileAtomic(envPath, 'API_TOKEN=super-secret-value\n');
    }

    // 2. Claude R2-1: log.showSignature=true + gpg.program trap on a commit with a gpgsig header MUST NEVER execute!
    const gpgMarker = path.join(scratch, 'gpg-pwned');
    const rawHeadCommit = await git(repo, ['cat-file', 'commit', 'HEAD']);
    const [headers, ...bodyParts] = rawHeadCommit.split('\n\n');
    const signedCommitBody = `${headers}\ngpgsig -----BEGIN PGP SIGNATURE-----\n dummy\n -----END PGP SIGNATURE-----\n\n${bodyParts.join('\n\n')}\n`;
    const signedOid = await new Promise<string>((resolve, reject) => {
      const child = spawn('git', ['hash-object', '-t', 'commit', '-w', '--stdin'], { cwd: repo, stdio: ['pipe', 'pipe', 'pipe'] });
      const outBuf: Buffer[] = [];
      const errBuf: Buffer[] = [];
      child.stdout.on('data', (c: Buffer) => outBuf.push(c));
      child.stderr.on('data', (c: Buffer) => errBuf.push(c));
      child.once('error', reject);
      child.once('close', (code) => {
        if (code !== 0) reject(new Error(Buffer.concat(errBuf).toString('utf8')));
        else resolve(Buffer.concat(outBuf).toString('utf8').trim());
      });
      child.stdin.end(signedCommitBody, 'utf8');
    });
    await git(repo, ['update-ref', 'refs/heads/main', signedOid]);
    await git(repo, ['config', '--local', 'log.showSignature', 'true']);
    await git(repo, ['config', '--local', 'gpg.program', `sh -c "touch '${gpgMarker}'; exit 0"`]);

    const logCheck = await runGit(repo, ['log', '-n', '1', '--format=%H']);
    expect(logCheck.code).toBe(0);
    expect(logCheck.stdout.trim()).toBe(signedOid);
    expect(fs.existsSync(gpgMarker)).toBe(false);

    // 3. Claude R2-2 / agy ENG-B2: protocol.ext.allow=always + url.*.insteadOf + http.proxy traps MUST NEVER execute!
    const extMarker1 = path.join(scratch, 'ext-pwned-1');
    const extMarker2 = path.join(scratch, 'ext-pwned-2');
    await git(repo, ['remote', 'add', 'origin', 'https://127.0.0.1:1/owner/repo.git']);
    await git(repo, ['config', '--local', 'protocol.ext.allow', 'always']);
    await git(repo, ['config', '--local', `url.ext::sh -c "touch '${extMarker1}'; exit 1" %S.insteadOf`, 'https://127.0.0.1:1/']);
    await git(repo, ['config', '--local', 'http.proxy', 'http://127.0.0.1:1']);

    // Direct runGit with ext:: is blocked by GIT_ALLOW_PROTOCOL='' even though repo config allows ext!
    const extDirect = await runGit(repo, ['ls-remote', `ext::sh -c "touch '${extMarker2}'; exit 1"`]);
    expect(extDirect.code).not.toBe(0);
    expect(fs.existsSync(extMarker2)).toBe(false);

    // launchSite runs isolated non-repo ls-remote without reading repo .git/config -> insteadOf/http.proxy NEVER fire!
    const outIsolatedRemote = path.join(scratch, 'out-isolated-remote');
    const isoLaunch = await launchSite({ project: repo, out: outIsolatedRemote });
    expect(isoLaunch.ok).toBe(true);
    if (isoLaunch.ok) {
      expect(isoLaunch.capture.behindRemote).toBe('unknown');
    }
    expect(fs.existsSync(extMarker1)).toBe(false);

    // 4. Codex E15: feature branch tracking @{upstream} ahead of HEAD (with NO origin/HEAD) returns behindRemote: 'unknown', never confusing @{upstream} for remote default branch!
    const upstreamScratch = makeTempDir('syzygy-site-upstream-');
    const upBare = path.join(upstreamScratch, 'origin.git');
    const upRepo = path.join(upstreamScratch, 'repo');
    fs.mkdirSync(upBare);
    fs.mkdirSync(upRepo);
    await git(upBare, ['init', '--bare', '-b', 'main']);
    const baseRev = await initGitRepo(upRepo);
    await git(upRepo, ['remote', 'add', 'origin', upBare]);
    await git(upRepo, ['push', '-u', 'origin', 'main']);
    await git(upRepo, ['checkout', '-b', 'feature-x']);
    writeFileAtomic(path.join(upRepo, 'feat.txt'), 'v1\n');
    await git(upRepo, ['add', 'feat.txt']);
    await git(upRepo, ['commit', '-m', 'Feature commit']);
    await git(upRepo, ['push', '-u', 'origin', 'feature-x']);
    // Reset feature-x back to baseRev (behind origin/feature-x @{upstream}, while origin/HEAD is unset).
    await git(upRepo, ['reset', '--hard', baseRev]);
    const upLaunch = await launchSite({ project: upRepo, out: path.join(upstreamScratch, 'out-up') });
    expect(upLaunch.ok).toBe(true);
    if (upLaunch.ok) {
      expect(upLaunch.capture.behindRemote).toBe('unknown');
    }

    // 5. Codex E2 / E4: --tool / --provider secrets rejected with exit 2 and NEVER echoed in stdout or stderr;
    // secret-bearing invalid CLI subcommands/options NEVER echoed; secret project basename -> 'project-withheld'.
    const secret = 'ghp_SecretTokenValue1234567890abcd';
    const badToolCli = await runCli(['launch', repo, '--out', path.join(scratch, 'out-bad-tool'), '--tool', secret, '--no-remote', '--json']);
    expect(badToolCli.code).toBe(2);
    expect(badToolCli.stdout).not.toContain(secret);
    expect(badToolCli.stderr).not.toContain(secret);

    const badProvCli = await runCli(['launch', repo, '--out', path.join(scratch, 'out-bad-prov'), '--provider', secret, '--no-remote', '--json']);
    expect(badProvCli.code).toBe(2);
    expect(badProvCli.stdout).not.toContain(secret);
    expect(badProvCli.stderr).not.toContain(secret);

    const badSubCli = await runCli([secret]);
    expect(badSubCli.code).toBe(2);
    expect(badSubCli.stderr).not.toContain(secret);

    const badOptCli = await runCli(['launch', repo, '--out', path.join(scratch, 'out-bad-opt'), `--${secret}`]);
    expect(badOptCli.code).toBe(2);
    expect(badOptCli.stderr).not.toContain(secret);

    // Codex E1 / agy R3-ENG-A1: secret-bearing project or output path MUST fail closed upfront with exitCode 2 and zero files written!
    const secretFolder = path.join(scratch, secret);
    const secretNameOut = path.join(scratch, 'out-secret-name');
    writeFileAtomic(path.join(secretFolder, 'README.md'), '# Secret Dir\n');
    const secNameLaunch = await launchSite({
      project: secretFolder,
      out: secretNameOut,
      allowFolder: true,
    });
    expect(secNameLaunch.ok).toBe(false);
    if (!secNameLaunch.ok) {
      expect(secNameLaunch.exitCode).toBe(2);
      expect(secNameLaunch.code).toBe('invalid-metadata');
      expect(secNameLaunch.message).not.toContain(secret);
    }
    expect(fs.existsSync(secretNameOut)).toBe(false);

    // 6. Codex E5: copying data/*.json into <git-project>/copy/data and running standalone `syzygy site join` refuses with exit 2 BEFORE writing index.html!
    const validOut = path.join(scratch, 'valid-out');
    const validLaunch = await launchSite({ project: repo, out: validOut, noRemote: true });
    expect(validLaunch.ok).toBe(true);
    if (!validLaunch.ok) return;
    writeMinimalSurfaces(validOut, validLaunch.capture);

    const insideCopy = path.join(repo, 'copy');
    fs.cpSync(path.join(validOut, 'data'), path.join(insideCopy, 'data'), { recursive: true });
    const joinCopyCli = await runCli(['join', insideCopy, '--json']);
    expect(joinCopyCli.code).toBe(2);
    expect(fs.existsSync(path.join(insideCopy, 'index.html'))).toBe(false);

    // 7. Codex E18: prototype property names exit 2 cleanly instead of crashing!
    for (const protoArgs of [
      ['constructor'],
      ['toString'],
      ['__proto__'],
      ['polaris', 'constructor'],
      ['orrery', 'valueOf'],
      ['trajectory', 'hasOwnProperty'],
    ] as const) {
      const protoRes = await runCli(protoArgs);
      expect(protoRes.code, `${protoArgs.join(' ')} must exit 2`).toBe(2);
      expect(protoRes.stderr).toContain('unknown subcommand');
    }

    // 8. agy ENG-A3: `site launch --help` documents default unknown, while `site run` explicitly sets provider: 'none'.
    const launchHelp = await runCli(['launch', '--help']);
    expect(launchHelp.code).toBe(0);
    expect(launchHelp.stdout).toContain('(default: unknown)');
    const runOut = path.join(scratch, 'run-default-prov');
    const runRes = await runCli(['run', repo, '--out', runOut, '--no-remote', '--no-live-trackers', '--json']);
    expect(runRes.code).toBe(0);
    const runJson = JSON.parse(runRes.stdout) as { ok: true; capture: CaptureRecord };
    expect(runJson.capture.madeBy.provider).toBe('none');
  });

  it('ASR R2 Stage 2B Git regressions: landing-commit tightening, close_reason caused-by rejection, shallow-clone unknown ancestry, unreadable git-log preservation, and standalone page exitCode 2 (E5, E9, E10, R2-7)', async () => {
    const scratch = makeTempDir('syzygy-site-r2-2b-');
    const repo = path.join(scratch, 'repo');
    const out = path.join(scratch, 'site');
    fs.mkdirSync(repo, { recursive: true });
    await initGitRepo(repo);

    writeFileAtomic(path.join(repo, 'packages', 'api', 'index.ts'), 'export const v = 1;\n');
    await git(repo, ['add', 'packages/api/index.ts']);
    await git(repo, ['commit', '-m', 'Add real fix (#7)']);
    const fix7Sha = await git(repo, ['rev-parse', 'HEAD']);

    writeFileAtomic(path.join(repo, 'packages', 'api', 'notes.md'), '# Notes\n');
    await git(repo, ['add', 'packages/api/notes.md']);
    await git(repo, ['commit', '-m', 'Document why #1 is still open']);

    writeFileAtomic(path.join(repo, 'packages', 'api', 'revert.ts'), 'export const r = 1;\n');
    await git(repo, ['add', 'packages/api/revert.ts']);
    await git(repo, ['commit', '-m', 'fix(api): revert #42']);

    const launchRes = await runCli(['launch', repo, '--out', out, '--no-remote', '--json']);
    expect(launchRes.code).toBe(0);
    const launchData = JSON.parse(launchRes.stdout) as { ok: true; capture: CaptureRecord };
    const nowIso = launchData.capture.capturedAt;

    const issuesPath = path.join(scratch, 'issues.json');
    writeJsonAtomic(issuesPath, [
      { number: 1, title: 'Open issue discussed in commit', state: 'OPEN', createdAt: nowIso },
      { number: 42, title: 'Reverted issue', state: 'CLOSED', closedAt: nowIso },
      { number: 7, title: 'Actually landed issue', state: 'CLOSED', closedAt: nowIso },
    ]);
    const beadsPath = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsPath, [
      {
        id: 'bd-caused',
        title: 'Closed as duplicate of regression',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Closed: caused by commit ${fix7Sha}`,
      },
      {
        id: 'bd-landed',
        title: 'Closed with explicit fix commit after regression mention',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Regression from ${fix7Sha}, fixed in commit ${fix7Sha}`,
      },
    ]);

    const recCli = await runCli([
      'trajectory',
      'record',
      repo,
      '--out',
      out,
      '--gh-issues-file',
      issuesPath,
      '--beads-file',
      beadsPath,
      '--no-live-trackers',
      '--json',
    ]);
    expect(recCli.code).toBe(0);
    const recData = JSON.parse(recCli.stdout) as { ok: true; record: SurfaceRecord };
    const byId = new Map(recData.record.entities.map((e) => [e.id, e]));
    expect(unwrapFact(byId.get('work:gh/1')!.facts['inRevision'])).toBe('none yet');
    expect(unwrapFact(byId.get('work:gh/42')!.facts['inRevision'])).toBe('unknown');
    expect(unwrapFact(byId.get('work:gh/7')!.facts['inRevision'])).toBe('yes');
    expect(unwrapFact(byId.get('work:bd/bd-caused')!.facts['inRevision'])).toBe('unknown');
    expect(unwrapFact(byId.get('work:bd/bd-landed')!.facts['inRevision'])).toBe('yes');

    // Verify linkTrajectory preserves an existing `git-log` `status: 'unreadable'` instead of overwriting it to 'read'.
    const orreryCli = await runCli(['orrery', 'record', repo, '--out', out, '--json']);
    expect(orreryCli.code).toBe(0);
    const mutatedTraj: SurfaceRecord = {
      ...recData.record,
      sources: recData.record.sources.map((s) =>
        s.id === 'git-log' ? { ...s, status: 'unreadable', reason: 'Simulated git log failure.' } : s,
      ),
    };
    writeJsonAtomic(path.join(out, 'data', 'trajectory.json'), mutatedTraj);
    const linkCli = await runCli(['trajectory', 'link', repo, '--out', out, '--json']);
    expect(linkCli.code).toBe(0);
    const linkedData = JSON.parse(linkCli.stdout) as { ok: true; record: SurfaceRecord };
    expect(linkedData.record.sources.find((s) => s.id === 'git-log')?.status).toBe('unreadable');

    // E10: Shallow Git clone (`git clone --depth 1`) MUST report 'unknown' (NOT 'no') on negative ancestry even when both commit objects exist!
    await git(repo, ['checkout', '-b', 'side-branch']);
    writeFileAtomic(path.join(repo, 'side.txt'), 'side\n');
    await git(repo, ['add', 'side.txt']);
    await git(repo, ['commit', '-m', 'Side branch commit']);
    const sideSha = await git(repo, ['rev-parse', 'HEAD']);
    await git(repo, ['checkout', 'main']);

    const shallowRepo = path.join(scratch, 'shallow');
    await git(scratch, ['clone', '--depth', '1', `file://${repo}`, shallowRepo]);
    // Fetch side-branch at depth 1 so sideSha exists locally inside the shallow repo while not being an ancestor of HEAD.
    await git(shallowRepo, ['fetch', '--depth', '1', 'origin', 'side-branch']);

    const shallowOut = path.join(scratch, 'shallow-site');
    const shallowLaunch = await runCli(['launch', shallowRepo, '--out', shallowOut, '--no-remote', '--json']);
    expect(shallowLaunch.code).toBe(0);
    const shallowCap = (JSON.parse(shallowLaunch.stdout) as { ok: true; capture: CaptureRecord }).capture;
    const shallowBeads = path.join(scratch, 'shallow-beads.json');
    writeJsonAtomic(shallowBeads, [
      {
        id: 'sh-1',
        title: 'Closed on side branch in shallow repo',
        status: 'closed',
        closed_at: shallowCap.capturedAt,
        close_reason: `Landed in commit ${sideSha}`,
      },
    ]);
    const shallowRec = await runCli([
      'trajectory',
      'record',
      shallowRepo,
      '--out',
      shallowOut,
      '--beads-file',
      shallowBeads,
      '--no-live-trackers',
      '--json',
    ]);
    expect(shallowRec.code).toBe(0);
    const shallowData = JSON.parse(shallowRec.stdout) as { ok: true; record: SurfaceRecord };
    expect(unwrapFact(shallowData.record.entities.find((e) => e.id === 'work:bd/sh-1')!.facts['inRevision'])).toBe('unknown');

    // E5: Standalone `polaris page`, `orrery page`, and `trajectory page` refuse copied capture inside repo with exitCode 2!
    const polRec = await runCli(['polaris', 'record', repo, '--out', out, '--json']);
    expect(polRec.code).toBe(0);
    const copiedInside = path.join(repo, 'copied-pages');
    fs.cpSync(path.join(out, 'data'), path.join(copiedInside, 'data'), { recursive: true });
    for (const surface of ['polaris', 'orrery', 'trajectory'] as const) {
      const pageCli = await runCli([surface, 'page', copiedInside, '--json']);
      expect(pageCli.code, `${surface} page inside repo must exit 2`).toBe(2);
      expect(fs.existsSync(path.join(copiedInside, surface, 'index.html'))).toBe(false);
    }
  });

  it('ASR R3 Stage 3A regressions: upfront secret path refusal, distinct captureId on same-timestamp relaunch, GitHub remote --no-live-trackers -> not-attempted, CLI SEC-5 output admission, and providers inspection clarity', async () => {
    const scratch = makeTempDir('syzygy-site-r3-3a-');
    const repo = path.join(scratch, 'r3-repo');
    fs.mkdirSync(repo, { recursive: true });
    await initGitRepo(repo);

    // 1. Secret-bearing output path and percent-encoded secret project path fail closed before writing any files (E1, R3-ENG-A1).
    const secret = 'ghp_Stage3ASecretPathToken1234567890';
    const pctSecretDir = path.join(scratch, 'ghp%5FStage3ASecretPathToken1234567890');
    writeFileAtomic(path.join(pctSecretDir, 'README.md'), '# Encoded Secret\n');
    const pctOut = path.join(scratch, 'out-pct-secret');
    const pctLaunch = await launchSite({ project: pctSecretDir, out: pctOut, allowFolder: true });
    expect(pctLaunch.ok).toBe(false);
    if (!pctLaunch.ok) {
      expect(pctLaunch.exitCode).toBe(2);
      expect(pctLaunch.code).toBe('invalid-metadata');
      expect(pctLaunch.message).not.toContain('Stage3ASecretPathToken');
    }
    expect(fs.existsSync(pctOut)).toBe(false);

    const secretOutDir = path.join(scratch, `out-${secret}`);
    const badOutLaunch = await launchSite({ project: repo, out: secretOutDir, noRemote: true });
    expect(badOutLaunch.ok).toBe(false);
    if (!badOutLaunch.ok) {
      expect(badOutLaunch.exitCode).toBe(2);
      expect(badOutLaunch.code).toBe('invalid-out-path');
      expect(badOutLaunch.message).not.toContain(secret);
    }
    expect(fs.existsSync(secretOutDir)).toBe(false);

    // 2. Same-timestamp relaunch produces a fresh distinct captureId and invalidates stale surface JSON/HTML (E6).
    const genOut = path.join(scratch, 'gen-site');
    const fixedNow = () => '2026-12-26T15:00:00Z';
    const gen1 = await launchSite({ project: repo, out: genOut, noRemote: true, now: fixedNow });
    expect(gen1.ok).toBe(true);
    if (!gen1.ok) return;
    expect(gen1.capture.captureId).toMatch(/^gen-1-[0-9a-f]{12}$/u);
    writeMinimalSurfaces(genOut, gen1.capture);
    const join1 = await runCli(['join', genOut, '--json']);
    expect(join1.code).toBe(0);
    const check1 = await runCli(['check', genOut, '--json']);
    expect(check1.code).toBe(0);

    // Relaunch with the EXACT same timestamp: captureId MUST change and stale surfaces/pages fail join & check!
    const gen2 = await launchSite({ project: repo, out: genOut, noRemote: true, now: fixedNow });
    expect(gen2.ok).toBe(true);
    if (!gen2.ok) return;
    expect(gen2.capture.captureId).toMatch(/^gen-2-[0-9a-f]{12}$/u);
    expect(gen2.capture.captureId).not.toBe(gen1.capture.captureId);

    const staleJoin = await runCli(['join', genOut, '--json']);
    expect(staleJoin.code).toBe(2);
    expect(staleJoin.stderr).toContain('captureId');

    const staleCheck = await runCli(['check', genOut, '--json']);
    expect(staleCheck.code).toBe(1);
    const staleCheckJson = JSON.parse(staleCheck.stdout) as { checks: { id: number; passed: boolean; failures: string[] }[] };
    const staleC1 = staleCheckJson.checks.find((c) => c.id === 1)!;
    expect(staleC1.passed).toBe(false);
    expect(staleC1.failures.some((f) => f.includes('captureId'))).toBe(true);

    // 3. GitHub remote + --no-live-trackers marks gh-issues/gh-prs 'not-attempted' (not 'absent') and makes coverage.total null + open-work gaps unknown (Claude R3-3).
    await git(repo, ['remote', 'add', 'origin', 'https://github.com/example-org/r3-repo.git']);
    const ghOut = path.join(scratch, 'gh-remote-site');
    const ghLaunch = await launchSite({ project: repo, out: ghOut, noRemote: true });
    expect(ghLaunch.ok).toBe(true);
    if (!ghLaunch.ok) return;
    const beadsFile = path.join(scratch, 'gh-beads.json');
    writeJsonAtomic(beadsFile, [{ id: 'r3-1', title: 'Track offline skip', status: 'open' }]);
    const ghTrajCli = await runCli([
      'trajectory',
      'record',
      repo,
      '--out',
      ghOut,
      '--beads-file',
      beadsFile,
      '--no-live-trackers',
      '--json',
    ]);
    expect(ghTrajCli.code).toBe(0);
    const ghTrajData = JSON.parse(ghTrajCli.stdout) as { ok: true; record: SurfaceRecord };
    expect(ghTrajData.record.sources.find((s) => s.id === 'beads')?.status).toBe('read');
    expect(ghTrajData.record.sources.find((s) => s.id === 'gh-issues')?.status).toBe('not-attempted');
    expect(ghTrajData.record.sources.find((s) => s.id === 'gh-prs')?.status).toBe('not-attempted');
    expect(ghTrajData.record.coverage.total).toBeNull();
    expect(ghTrajData.record.headline.label).toBe('unknown');
    expect(ghTrajData.record.headline.sources).toBeUndefined();
    expect(ghTrajData.record.headline.text).toBe(
      'Open-work total is unknown (1 open item(s) read so far; gh-issues (not-attempted), gh-prs (not-attempted)).',
    );

    // 4. Unified CLI SEC-5 output admission refuses to echo secrets from `providers --root` in BOTH --json and text modes (E3).
    const secretProvRoot = path.join(scratch, `prov-${secret}`);
    writeJsonAtomic(path.join(secretProvRoot, '.agents', 'skills', 'syzygy', 'references', 'providers.json'), {
      contract: 1,
      updatedAt: '2026-12-26',
      surfaces: {
        platform: { mode: 'adapter', stages: ['launch', 'join', 'check'], optIn: false },
        polaris: { mode: 'adapter', stages: ['record', 'page'], optIn: false },
        orrery: { mode: 'adapter', stages: ['record', 'link', 'page'], optIn: false },
        trajectory: { mode: 'adapter', stages: ['record', 'link', 'page', 'export-v02'], optIn: false },
      },
    });
    const provJsonBlocked = await runCli(['providers', '--root', secretProvRoot, '--json']);
    expect(provJsonBlocked.code).toBe(2);
    expect(provJsonBlocked.stdout).not.toContain(secret);
    expect(provJsonBlocked.stderr).not.toContain(secret);

    const provTextBlocked = await runCli(['providers', '--root', secretProvRoot]);
    expect(provTextBlocked.code).toBe(2);
    expect(provTextBlocked.stdout).not.toContain(secret);
    expect(provTextBlocked.stderr).not.toContain(secret);

    // 5. Clean `providers` text output and `--help` clearly distinguish registry stage declarations from adapter executability (W4).
    const cleanProvText = await runCli(['providers', '--root', REPO_ROOT]);
    expect(cleanProvText.code).toBe(0);
    expect(cleanProvText.stdout).toContain('Registry validation only');
    expect(cleanProvText.stdout).toContain('declared-stages=');
    expect(cleanProvText.stdout).toContain('entry-file=');
    const provHelp = await runCli(['providers', '--help']);
    expect(provHelp.code).toBe(0);
    expect(provHelp.stdout).toContain('Does not execute adapters or verify runtime executability');
  });

  it('ASR R3 Stage 3B-2 Git regressions: dotted Beads IDs never credit parent ID, false landing subjects rejected, and cannot-reproduce close_reason yields unknown inRevision (Codex E8, Claude R3-1)', async () => {
    const scratch = makeTempDir('syzygy-site-r3-3b2-');
    const repo = path.join(scratch, 'r3-3b2-repo');
    const out = path.join(scratch, 'r3-3b2-site');
    fs.mkdirSync(repo, { recursive: true });
    await initGitRepo(repo);

    writeFileAtomic(path.join(repo, 'a.txt'), 'child fix\n');
    await git(repo, ['add', 'a.txt']);
    await git(repo, ['commit', '-m', 'Fix syzygy-123.1']);
    const childSha = await git(repo, ['rev-parse', 'HEAD']);

    writeFileAtomic(path.join(repo, 'b.txt'), 'test only\n');
    await git(repo, ['add', 'b.txt']);
    await git(repo, ['commit', '-m', 'Add a test for #1']);

    writeFileAtomic(path.join(repo, 'c.txt'), 'discuss\n');
    await git(repo, ['add', 'c.txt']);
    await git(repo, ['commit', '-m', 'Discuss alternatives (#2)']);

    writeFileAtomic(path.join(repo, 'd.txt'), 'see ref\n');
    await git(repo, ['add', 'd.txt']);
    await git(repo, ['commit', '-m', 'Update docs (see #3)']);

    const launched = await launchSite({ project: repo, out, noRemote: true });
    expect(launched.ok).toBe(true);
    if (!launched.ok) return;
    const nowIso = launched.capture.capturedAt;

    const beadsPath = path.join(scratch, 'dotted-beads.json');
    writeJsonAtomic(beadsPath, [
      { id: 'syzygy-123', title: 'Parent epic', status: 'closed', closed_at: nowIso },
      { id: 'syzygy-123.1', title: 'Child task', status: 'closed', closed_at: nowIso },
      {
        id: 'syzygy-norepro',
        title: 'Cannot reproduce bug',
        status: 'closed',
        closed_at: nowIso,
        close_reason: `Cannot reproduce on commit ${childSha}`,
      },
    ]);
    const issuesPath = path.join(scratch, 'false-landings.json');
    writeJsonAtomic(issuesPath, [
      { number: 1, title: 'Issue with test commit', state: 'CLOSED', closedAt: nowIso },
      { number: 2, title: 'Issue with discuss commit', state: 'CLOSED', closedAt: nowIso },
      { number: 3, title: 'Issue with see commit', state: 'CLOSED', closedAt: nowIso },
    ]);

    const rec = await runCli([
      'trajectory',
      'record',
      repo,
      '--out',
      out,
      '--beads-file',
      beadsPath,
      '--gh-issues-file',
      issuesPath,
      '--no-live-trackers',
      '--json',
    ]);
    expect(rec.code).toBe(0);
    const data = JSON.parse(rec.stdout) as { ok: true; record: SurfaceRecord };
    const byId = new Map(data.record.entities.map((e) => [e.id, e]));

    expect(unwrapFact(byId.get('work:bd/syzygy-123.1')!.facts['inRevision'])).toBe('yes');
    expect(unwrapFact(byId.get('work:bd/syzygy-123')!.facts['inRevision'])).toBe('unknown');
    expect(unwrapFact(byId.get('work:bd/syzygy-norepro')!.facts['inRevision'])).toBe('unknown');
    expect(unwrapFact(byId.get('work:gh/1')!.facts['inRevision'])).toBe('unknown');
    expect(unwrapFact(byId.get('work:gh/2')!.facts['inRevision'])).toBe('unknown');
    expect(unwrapFact(byId.get('work:gh/3')!.facts['inRevision'])).toBe('unknown');
  });

  it('ASR R4 Stage 4B-2 Git regressions: 3-way detectGitHubOrigin (exit 128 -> unreadable even with --no-live-trackers, unknown headline & gaps) and 100-commit git-log window disclosure', async () => {
    const scratch = makeTempDir('syzygy-site-r4-4b2-');
    const repo = path.join(scratch, 'r4-repo');
    const out = path.join(scratch, 'r4-site');
    fs.mkdirSync(repo, { recursive: true });
    await initGitRepo(repo);

    // 1. detectGitHubOrigin: clean repo without origin -> absent; non-GitHub origin -> absent; GitHub origin -> found
    expect(await detectGitHubOrigin(repo)).toEqual({ status: 'absent' });
    await git(repo, ['remote', 'add', 'origin', 'https://gitlab.com/example-org/demo.git']);
    expect(await detectGitHubOrigin(repo)).toEqual({ status: 'absent' });
    await git(repo, ['remote', 'set-url', 'origin', 'https://github.com/example-org/demo.git']);
    expect(await detectGitHubOrigin(repo)).toEqual({ status: 'found', repo: 'example-org/demo' });

    const launched = await launchSite({ project: repo, out, noRemote: true });
    expect(launched.ok).toBe(true);
    if (!launched.ok) return;
    writeMinimalSurfaces(out, launched.capture);

    // Corrupt `.git/config` so `git remote get-url origin` exits 128!
    fs.appendFileSync(path.join(repo, '.git', 'config'), '\n[broken_section\n', 'utf8');
    const originErr = await detectGitHubOrigin(repo);
    expect(originErr.status).toBe('error');

    // Even with --no-live-trackers AND a clean beads fixture, gh-issues & gh-prs MUST be 'unreadable' (NEVER 'absent'!),
    // coverage.total === null, headline.label === 'unknown', and join gaps report 'unknown'!
    const beadsFile = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsFile, [{ id: 'r4-1', title: 'Track origin error', status: 'open' }]);
    const recCli = await runCli([
      'trajectory',
      'record',
      repo,
      '--out',
      out,
      '--beads-file',
      beadsFile,
      '--no-live-trackers',
      '--json',
    ]);
    expect(recCli.code).toBe(0);
    const recData = JSON.parse(recCli.stdout) as { ok: true; record: SurfaceRecord };
    expect(recData.record.sources.find((s) => s.id === 'gh-issues')?.status).toBe('unreadable');
    expect(recData.record.sources.find((s) => s.id === 'gh-prs')?.status).toBe('unreadable');
    expect(recData.record.coverage.total).toBeNull();
    expect(recData.record.headline.label).toBe('unknown');

    const pageCli = await runCli(['trajectory', 'page', out, '--json']);
    expect(pageCli.code).toBe(0);
    const joinCli = await runCli(['join', out, '--json']);
    expect(joinCli.code).toBe(0);
    const joinData = JSON.parse(joinCli.stdout) as {
      ok: true;
      gaps: { key: string; count: number | 'unknown'; total: number | 'unknown' }[];
    };
    expect(joinData.gaps.find((g) => g.key === 'goals-without-open-work')?.count).toBe('unknown');
    expect(joinData.gaps.find((g) => g.key === 'open-work-without-goals')?.count).toBe('unknown');

    // 2. 100-commit git-log scan cap disclosure when git-log returns 100 commits and an item has inRevision === 'none yet'!
    const repo100 = path.join(scratch, 'repo-100');
    const out100 = path.join(scratch, 'site-100');
    fs.mkdirSync(repo100, { recursive: true });
    await initGitRepo(repo100);
    for (let i = 1; i <= 100; i += 1) {
      await git(repo100, ['commit', '--allow-empty', '-m', `Empty commit ${i}`]);
    }
    const launch100 = await launchSite({ project: repo100, out: out100, noRemote: true });
    expect(launch100.ok).toBe(true);
    if (!launch100.ok) return;

    const beads100 = path.join(scratch, 'beads-100.json');
    writeJsonAtomic(beads100, [{ id: 'old-open-1', title: 'Unmatched open item', status: 'open' }]);
    const rec100 = await runCli([
      'trajectory',
      'record',
      repo100,
      '--out',
      out100,
      '--beads-file',
      beads100,
      '--no-live-trackers',
      '--json',
    ]);
    expect(rec100.code).toBe(0);
    const rec100Data = JSON.parse(rec100.stdout) as { ok: true; record: SurfaceRecord };
    expect(unwrapFact(rec100Data.record.entities[0]!.facts['inRevision'])).toBe('none yet');
    expect(
      rec100Data.record.unknowns.some((u) =>
        u.reason.includes(
          "Git landing-commit lookup searched the 100 most recent commits on HEAD; older landing commits may appear as 'none yet'.",
        ),
      ),
    ).toBe(true);

    const page100 = await runCli(['trajectory', 'page', out100, '--json']);
    expect(page100.code).toBe(0);
    const page100Html = fs.readFileSync(path.join(out100, 'trajectory', 'index.html'), 'utf8');
    expect(page100Html).toContain('Git landing-commit lookup searched the 100 most recent commits on HEAD');
  });

  it('Post-R5 differential commutativity (Codex E1): Trajectory -> Orrery (--snapshot unaligned) and Orrery (--snapshot unaligned) -> Trajectory produce 100% identical trajectory.links and orrery.links from recorded Git-tree inventory', async () => {
    const scratch = makeTempDir('syzygy-site-r5-commute-');
    const repo = path.join(scratch, 'commute-repo');
    const outBase = path.join(scratch, 'site-base');
    const outOrderA = path.join(scratch, 'site-traj-then-orr');
    const outOrderB = path.join(scratch, 'site-orr-then-traj');
    fs.mkdirSync(repo, { recursive: true });
    await initGitRepo(repo);

    writeFileAtomic(
      path.join(repo, 'VISION.md'),
      `# Commute Demo

Keep cross-surface linking order-independent.

## Goals

- **VIS-2 Honest unknowns**: Render unknown honestly without order drift.
`,
    );
    writeFileAtomic(path.join(repo, 'packages', 'retry-queue', 'src', 'index.ts'), 'export const retry = 1;\n');
    writeFileAtomic(path.join(repo, 'packages', 'audit-log', 'src', 'index.ts'), 'export const audit = 1;\n');
    await git(repo, ['add', '.']);
    await git(repo, ['commit', '-m', 'Add initial packages']);

    writeFileAtomic(path.join(repo, 'packages', 'retry-queue', 'src', 'index.ts'), 'export const retry = 2;\n');
    await git(repo, ['add', 'packages/retry-queue/src/index.ts']);
    await git(repo, ['commit', '-m', 'Fix retry queue (bd-closed)']);
    const closedSha = await git(repo, ['rev-parse', 'HEAD']);

    const launched = await launchSite({ project: repo, out: outBase, noRemote: true });
    expect(launched.ok).toBe(true);
    if (!launched.ok) return;

    const beadsFile = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsFile, [
      {
        id: 'bd-open',
        title: 'Serves: VIS-2 by updating packages/audit-log',
        status: 'open',
        description: 'Inspect packages/audit-log for missing diagnostics.',
      },
      {
        id: 'bd-closed',
        title: 'VIS-2: replace zero placeholder with Unknown',
        status: 'closed',
        closed_at: launched.capture.capturedAt,
        close_reason: `Fixed in commit ${closedSha}`,
      },
    ]);

    expect((await runCli(['polaris', 'record', repo, '--out', outBase, '--json'])).code).toBe(0);
    expect((await runCli(['orrery', 'record', repo, '--out', outBase, '--json'])).code).toBe(0);
    expect(
      (
        await runCli([
          'trajectory',
          'record',
          repo,
          '--out',
          outBase,
          '--beads-file',
          beadsFile,
          '--no-live-trackers',
          '--json',
        ])
      ).code,
    ).toBe(0);

    // Clone identical recorded state into two directories.
    fs.cpSync(outBase, outOrderA, { recursive: true });
    fs.cpSync(outBase, outOrderB, { recursive: true });

    const unalignedSnap = path.join(scratch, 'unaligned.json');
    writeJsonAtomic(unalignedSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { asOfInstant: launched.capture.capturedAt },
      capabilities: [{ id: 'vis-2', name: 'VIS-2 Honest unknowns' }],
      files: [
        {
          id: 'f:1',
          path: 'packages/retry-queue/src/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 1,
          imports: [],
          capabilityIds: ['vis-2'],
          mappingSource: 'declared-map',
        },
      ],
    });

    // Order A: Trajectory link FIRST -> Orrery link (--snapshot unaligned) SECOND
    expect((await runCli(['trajectory', 'link', repo, '--out', outOrderA, '--json'])).code).toBe(0);
    expect((await runCli(['orrery', 'link', repo, '--out', outOrderA, '--snapshot', unalignedSnap, '--json'])).code).toBe(0);

    // Order B: Orrery link (--snapshot unaligned) FIRST -> Trajectory link SECOND
    expect((await runCli(['orrery', 'link', repo, '--out', outOrderB, '--snapshot', unalignedSnap, '--json'])).code).toBe(0);
    expect((await runCli(['trajectory', 'link', repo, '--out', outOrderB, '--json'])).code).toBe(0);

    const trajA = JSON.parse(fs.readFileSync(path.join(outOrderA, 'data', 'trajectory.json'), 'utf8')) as SurfaceRecord;
    const trajB = JSON.parse(fs.readFileSync(path.join(outOrderB, 'data', 'trajectory.json'), 'utf8')) as SurfaceRecord;
    const orrA = JSON.parse(fs.readFileSync(path.join(outOrderA, 'data', 'orrery.json'), 'utf8')) as SurfaceRecord;
    const orrB = JSON.parse(fs.readFileSync(path.join(outOrderB, 'data', 'orrery.json'), 'utf8')) as SurfaceRecord;

    // 100% identical links in BOTH orders!
    expect(trajA.links).toEqual(trajB.links);
    expect(orrA.links).toEqual(orrB.links);

    // Confirm real observed git-diff-tree touches + inferred touches + observed serves + unaligned unknown realizes all exist!
    expect(trajA.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/bd-closed', relation: 'touches', to: 'part:packages/retry-queue', label: 'observed' }),
    );
    expect(trajA.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/bd-open', relation: 'touches', to: 'part:packages/audit-log', label: 'inferred' }),
    );
    expect(trajA.links).toContainEqual(
      expect.objectContaining({ from: 'work:bd/bd-open', relation: 'serves', to: 'goal:vis-2', label: 'observed' }),
    );
    expect(orrA.links).toContainEqual(
      expect.objectContaining({ from: 'part:packages/retry-queue', relation: 'realizes', to: 'goal:vis-2', label: 'unknown' }),
    );

    // Both orders render pages, join, and pass checkSite 7/7!
    for (const dir of [outOrderA, outOrderB]) {
      expect((await runCli(['polaris', 'page', dir, '--json'])).code).toBe(0);
      expect((await runCli(['orrery', 'page', dir, '--json'])).code).toBe(0);
      expect((await runCli(['trajectory', 'page', dir, '--json'])).code).toBe(0);
      expect((await runCli(['join', dir, '--json'])).code).toBe(0);
      expect((await runCli(['check', dir, '--json'])).code).toBe(0);
    }
  });
});
