import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// syzygy-3efd.65: the render script refuses every input but a committed figure fixture, before it reads the input or loads its dist, and
// writes nothing; an admitted fixture is read from HEAD's blob, never the working tree. `--grade` never quotes a file it cannot parse. It
// runs git and node, so it is integration tier.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const SCRIPT = join(ROOT, 'scripts/render_figure_pngs.mjs');
const FIXTURE = 'scripts/fixtures/figure-readability/rust-cli-render-input.json';
const DIR = 'scripts/fixtures/figure-readability';
type Facts = { root: string; realPath: string | null; lexical: string; tracked: string[]; modified: boolean };
interface Guard {
  fixtureFacts: (root: string, requested: string, cwd?: string) => Facts;
  fixtureRefusal: (requested: string, facts: Facts) => string | null;
  readCommittedFixture: (root: string, lexical: string, maxBytes: number) => string;
}
let guard: Guard;
let scratch: string, repo: string;
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });

beforeAll(async () => {
  guard = (await import(new URL('../../../../scripts/figure_fixture_guard.mjs', import.meta.url).href)) as Guard;
  scratch = mkdtempSync(join(tmpdir(), 'figure-fixture-guard-'));
  mkdirSync(join(scratch, 'run-1.agents'));
  writeFileSync(join(scratch, 'run-1.agents', 'render-input.json'), '{"format":"polaris-figure-render-input/1","input":{}}\n');
  writeFileSync(join(scratch, 'canary.env'), 'TOKEN=not-a-secret-canary-7f3a\n');
  symlinkSync(join(ROOT, FIXTURE), join(scratch, 'link.json'));
  // A scratch repository with one committed fixture, for the cases that edit, stage, swap or flag a fixture.
  repo = join(scratch, 'repo');
  mkdirSync(join(repo, DIR), { recursive: true });
  git(repo, 'init', '-q');
  writeFileSync(join(repo, DIR, 'a.json'), '{"committed":true}\n');
  git(repo, 'add', '.');
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'fixture');
});
afterAll(() => { rmSync(scratch, { recursive: true, force: true }); });

const node = (args: string[]) => new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
  execFile(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, SYZYGY_POC_BROWSER: '/nonexistent' } },
    (error, stdout, stderr) => resolve({ status: error === null ? 0 : typeof error.code === 'number' ? error.code : null, stdout, stderr }));
});
const render = async (input: string) => {
  const out = join(scratch, `out-${Math.random().toString(16).slice(2)}`);
  return { ...(await node(['--render', input, '--out', out])), wrote: existsSync(out) };
};
const A = `${DIR}/a.json`;
const verdict = (requested: string) => guard.fixtureRefusal(requested, guard.fixtureFacts(repo, requested, repo));

describe('the render script input guard', () => {
  it('reads the committed fixture as tracked and unmodified', () => {
    const facts = guard.fixtureFacts(ROOT, FIXTURE, ROOT);
    expect(facts.lexical).toBe(FIXTURE);
    expect(facts.tracked).toContain(FIXTURE);
    expect(facts.modified).toBe(false);
    expect(git(ROOT, 'ls-files', '--', FIXTURE)).toBe(`${FIXTURE}\n`);
  });

  it('refuses an unstaged edit and a staged-only edit', () => {
    expect(verdict(A)).toBeNull();
    writeFileSync(join(repo, A), '{"edited":true}\n');
    expect(verdict(A)).toBe(`${A}: differs from its committed bytes`);
    git(repo, 'add', A);
    expect(verdict(A)).toBe(`${A}: differs from its committed bytes`);
    git(repo, 'reset', '-q', '--hard');
    expect(verdict(A)).toBeNull();
  });

  it('refuses a symbolic link in a directory component', () => {
    symlinkSync(join(repo, DIR), join(repo, 'scripts/fixtures/fr-link'));
    expect(verdict('scripts/fixtures/fr-link/a.json')).toBe(`scripts/fixtures/fr-link/a.json: resolves through a symbolic link to ${A}`);
    unlinkSync(join(repo, 'scripts/fixtures/fr-link'));
  });

  it('reads HEAD\'s blob, not a working-tree file swapped after the check', () => {
    expect(verdict(A)).toBeNull();
    unlinkSync(join(repo, A));
    symlinkSync(join(scratch, 'canary.env'), join(repo, A));
    expect(guard.readCommittedFixture(repo, A, 1024)).toBe('{"committed":true}\n');
    unlinkSync(join(repo, A));
    git(repo, 'checkout', '-q', '--', A);
  });

  it('reads HEAD\'s blob for a skip-worktree or assume-unchanged fixture with other bytes', () => {
    for (const flag of ['--skip-worktree', '--assume-unchanged']) {
      git(repo, 'update-index', flag, A);
      writeFileSync(join(repo, A), 'TOKEN=not-a-secret-canary-7f3a\n');
      expect(guard.readCommittedFixture(repo, A, 1024), flag).toBe('{"committed":true}\n');
      git(repo, 'update-index', flag.replace('--', '--no-'), A);
      git(repo, 'checkout', '-q', '--', A);
    }
  });

  it('reads only a blob', () => {
    expect(() => guard.readCommittedFixture(repo, 'scripts', 1024)).toThrow('scripts: not a blob at HEAD');
  });

  it('refuses a committed blob over the byte bound before reading it', () => {
    expect(() => guard.readCommittedFixture(repo, A, 5)).toThrow(`${A}: 19 bytes at HEAD, over 5`);
  });

  it('refuses a run directory, outside the checkout, with exit 2 and no output', async () => {
    const result = await render(join(scratch, 'run-1.agents', 'render-input.json'));
    expect(result).toMatchObject({ status: 2, stdout: '', wrote: false });
    expect(result.stderr).toMatch(/^render_figure_pngs: refused: .*run-1\.agents\/render-input\.json: not directly under scripts\/fixtures\/figure-readability\/, so it is not a committed figure fixture\n$/u);
  });

  it('refuses a symbolic link to the fixture itself', async () => {
    const result = await render(join(scratch, 'link.json'));
    expect(result).toMatchObject({ status: 2, stdout: '', wrote: false });
    expect(result.stderr).toContain(`link.json: resolves through a symbolic link to ${FIXTURE}`);
  });

  it('refuses a missing file and an untracked file in the checkout', async () => {
    expect(await render(`${DIR}/absent.json`)).toMatchObject({ status: 2, stderr: `render_figure_pngs: refused: ${DIR}/absent.json: no such file\n`, wrote: false });
    expect(await render('package.json')).toMatchObject({ status: 2, stderr: 'render_figure_pngs: refused: package.json: not directly under scripts/fixtures/figure-readability/, so it is not a committed figure fixture\n', wrote: false });
  });

  it('--grade names a file that is not JSON by its path alone, never quoting it', async () => {
    const canary = join(scratch, 'canary.env');
    const result = await node(['--grade', canary, canary]);
    expect(result).toEqual({ status: 2, stdout: '', stderr: `render_figure_pngs: ${canary}: not JSON\n` });
    expect(result.stderr).not.toContain('not-a-secret-canary');
    expect(await node(['--grade', join(scratch, 'absent.json'), canary])).toEqual({ status: 2, stdout: '',
      stderr: `render_figure_pngs: ${join(scratch, 'absent.json')}: unreadable, or over 16777216 bytes\n` });
  });
});
