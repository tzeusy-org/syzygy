import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// syzygy-3efd.65: the render script refuses every input but a committed figure fixture, before it reads the input or loads its dist, and
// writes nothing. It runs git and node, so it is integration tier.
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const SCRIPT = join(ROOT, 'scripts/render_figure_pngs.mjs');
const FIXTURE = 'scripts/fixtures/figure-readability/rust-cli-render-input.json';
type Facts = { root: string; realPath: string | null; lexical: string; tracked: string[]; modified: boolean };
let fixtureFacts: (root: string, requested: string, cwd?: string) => Facts;
let scratch: string;

beforeAll(async () => {
  ({ fixtureFacts } = (await import(new URL('../../../../scripts/figure_fixture_guard.mjs', import.meta.url).href)) as { fixtureFacts: typeof fixtureFacts });
  scratch = mkdtempSync(join(tmpdir(), 'figure-fixture-guard-'));
  mkdirSync(join(scratch, 'run-1.agents'));
  writeFileSync(join(scratch, 'run-1.agents', 'render-input.json'), '{"format":"polaris-figure-render-input/1","input":{}}\n');
  symlinkSync(join(ROOT, FIXTURE), join(scratch, 'link.json'));
});
afterAll(() => { rmSync(scratch, { recursive: true, force: true }); });

const run = (input: string) => {
  const out = join(scratch, `out-${Math.random().toString(16).slice(2)}`);
  const result = spawnSync(process.execPath, [SCRIPT, '--render', input, '--out', out], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, SYZYGY_POC_BROWSER: '/nonexistent' } });
  return { status: result.status, stderr: result.stderr, stdout: result.stdout, wrote: existsSync(out) };
};

describe('the render script input guard', () => {
  it('reads the committed fixture as tracked and unmodified', () => {
    const facts = fixtureFacts(ROOT, FIXTURE, ROOT);
    expect(facts.lexical).toBe(FIXTURE);
    expect(facts.tracked).toContain(FIXTURE);
    expect(facts.modified).toBe(false);
    expect(execFileSync('git', ['-C', ROOT, 'ls-files', '--', FIXTURE], { encoding: 'utf8' })).toBe(`${FIXTURE}\n`);
  });

  it('reads an edited fixture as modified, in a scratch repository', () => {
    const repo = join(scratch, 'repo'), dir = join(repo, 'scripts/fixtures/figure-readability');
    mkdirSync(dir, { recursive: true });
    const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
    git('init', '-q');
    writeFileSync(join(dir, 'a.json'), '{}\n');
    git('add', '.');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'fixture');
    expect(fixtureFacts(repo, 'scripts/fixtures/figure-readability/a.json', repo)).toMatchObject({ tracked: ['scripts/fixtures/figure-readability/a.json'], modified: false });
    writeFileSync(join(dir, 'a.json'), '{"edited":true}\n');
    expect(fixtureFacts(repo, 'scripts/fixtures/figure-readability/a.json', repo).modified).toBe(true);
  });

  it('refuses a run directory, outside the checkout, with exit 2 and no output', () => {
    const input = join(scratch, 'run-1.agents', 'render-input.json');
    expect(run(input)).toMatchObject({ status: 2, stdout: '', wrote: false });
    expect(run(input).stderr).toMatch(/^render_figure_pngs: refused: .*run-1\.agents\/render-input\.json: not directly under scripts\/fixtures\/figure-readability\/, so it is not a committed figure fixture\n$/u);
  });

  it('refuses a symbolic link to the fixture itself', () => {
    const result = run(join(scratch, 'link.json'));
    expect(result).toMatchObject({ status: 2, stdout: '', wrote: false });
    expect(result.stderr).toContain(`link.json: resolves through a symbolic link to ${FIXTURE}`);
  });

  it('refuses a missing file and an untracked file in the checkout', () => {
    expect(run('scripts/fixtures/figure-readability/absent.json')).toMatchObject({ status: 2, stderr: 'render_figure_pngs: refused: scripts/fixtures/figure-readability/absent.json: no such file\n', wrote: false });
    expect(run('package.json')).toMatchObject({ status: 2, stderr: 'render_figure_pngs: refused: package.json: not directly under scripts/fixtures/figure-readability/, so it is not a committed figure fixture\n', wrote: false });
  });
});
