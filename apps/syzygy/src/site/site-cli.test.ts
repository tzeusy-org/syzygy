// Integration tests for `syzygy site` CLI and `launchSite` against real temporary Git repositories.
// Uses async child processes only; cleans up all temporary directories in afterEach.
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runSiteCli } from './command.js';
import { writeFileAtomic, writeJsonAtomic, type CaptureRecord, type SurfaceRecord } from './contract.js';
import { launchSite } from './launch.js';
import { renderPageShell } from './shell.js';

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
});
