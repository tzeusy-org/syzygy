// PEX-REQ-005 — the subject's code is never executed, and nothing is written into a repository. The output-directory limb
// (task 1.15) and the trap (task 1.5): every file the capability's processes create is under the output directory the operator names, and the
// command refuses to start, creating nothing, when that directory exists and is not empty or lies inside the working tree or
// the git directory of any repository.
//
// Observable: the exit of a refused start and what it names; the file listing of the checker's scratch area outside the output
// directory before and after; the fixture repositories' refs before and after. The listing holds every entry of the scratch area,
// both repositories' `.git` directories included, by type, path and content digest. The trap run adds the marker files: a
// subject whose build, test and git hooks (and a filter, a diff driver and an fsmonitor its git configuration names) each write
// a marker when executed, explained from inside a second repository with a governed plane, through a session attempt; then no
// marker exists, and the subject (tree, index, refs, hooks and configuration), its remote and the second repository are
// byte-identical. A twin of the trap, driven by the checker's own git, shows the trap is armed.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chmodSync, mkdirSync, readFileSync, realpathSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { authorHandover, coachHandover, escalationHandover, repairHandover } from '@syzygy/polaris-explanation';
import { pairwiseHandover } from './calibration-pairwise.js';
import { CLAUDE_CODE } from './session-runner.js';
import {
  checkerGit, dependencies, listing, makeRepository, runExplain, scratchWithSubject, standInPolicy, withholdPlanted, writeDeclaration,
  writeRecipe,
} from './fixtures.testkit.js';
import { tempDir } from '@syzygy/test-kit';
import { declaredDependencies, standInStart, type PreparedRun, type Start } from './sessions.testkit.js';

describe('PEX-REQ-005: an output directory inside a repository, or not empty, is refused', () => {
  let scratch = '';
  let args: (out: string) => string[] = () => [];
  beforeAll(() => {
    const made = scratchWithSubject();
    scratch = made.scratch;
    // A second repository with a governed plane, the run started from beside it.
    makeRepository(join(scratch, 'governed'), { '.syzygy/governance/README.md': 'governed plane\n', 'openspec/README.md': 'specs\n' });
    mkdirSync(join(scratch, 'governed', 'empty-inside'));
    // A bare repository: a git directory with no working tree and no `.git` entry above the output directory.
    mkdirSync(join(scratch, 'bare.git'));
    checkerGit(join(scratch, 'bare.git'), 'init', '--bare', '--quiet');
    mkdirSync(join(scratch, 'governed', 'linked-target'));
    symlinkSync(join(scratch, 'governed', 'linked-target'), join(scratch, 'link-into-governed'));
    checkerGit(join(scratch, 'governed'), 'worktree', 'add', '-q', '--detach', join(scratch, 'linked-worktree'));
    mkdirSync(join(scratch, 'submodule-like'));
    writeFileSync(join(scratch, 'submodule-like', '.git'), `gitdir: ${join(scratch, 'governed', '.git')}\n`);
    mkdirSync(join(scratch, 'outside'));
    mkdirSync(join(scratch, 'holds-one-file'));
    writeFileSync(join(scratch, 'holds-one-file', 'one.txt'), 'one\n');
    const declaration = writeDeclaration(scratch);
    const recipe = writeRecipe(scratch);
    args = (out) => ['--repo', made.subject, '--commit', 'HEAD', '--out', out, '--declaration', declaration, '--budget', '1000', '--recipe', recipe];
  });

  it.each([
    ['inside the subject', 'subject/explain-out'],
    ["inside the second repository's working tree", 'governed/empty-inside'],
    ["inside the second repository's git directory", 'governed/.git/explain-out'],
    ['a path that does not exist yet, its parent the working tree itself', 'governed/explain-new'],
    ['a path that does not exist yet inside a bare repository', 'bare.git/explain-out'],
    ['a symbolic link outside both that resolves into it', 'link-into-governed'],
    ['an existing directory outside both that holds one file', 'holds-one-file'],
    // A `.git` that is a file, as a linked worktree's and a submodule's are, and a path more than one level deep that does not
    // exist, judged on its nearest existing ancestor: each refused for the reason named (syzygy-x0j4.21).
    ["inside a linked worktree, whose .git is a file", 'linked-worktree/explain-out', 'inside the repository at {scratch}/linked-worktree;'],
    ["inside a directory whose .git file points at a submodule's git directory", 'submodule-like/explain-out', 'inside the repository at {scratch}/submodule-like;'],
    ["three levels below the second repository's working tree, none of them existing", 'governed/a/b/c', 'inside the repository at {scratch}/governed;'],
    ['two levels below a directory outside every repository, neither existing', 'outside/a/b', 'does not exist and neither does its parent {scratch}/outside/a'],
  ])('%s: a non-zero exit names the directory, and the scratch area is unchanged', async (_case, relative, reason?: string) => {
    const out = join(scratch, relative);
    const before = listing(scratch);
    const result = await runExplain(args(out), dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted)));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(out);
    if (reason !== undefined) expect(result.stderr).toContain(reason.replace('{scratch}', realpathSync(scratch)));
    expect(result.stdout).toBe('');
    expect(listing(scratch)).toEqual(before);
  });
});

describe('PEX-REQ-005: an accepted run writes only under its output directory and changes no repository', () => {
  it('leaves the scratch area outside the output directory, and the subject refs, as they were', async () => {
    const { scratch, subject } = scratchWithSubject();
    const declaration = writeDeclaration(scratch);
    const recipe = writeRecipe(scratch);
    mkdirSync(join(scratch, 'runs'));
    const out = join(scratch, 'runs', 'run-1');
    const before = listing(scratch);
    const refsBefore = checkerGit(subject, 'for-each-ref', '--format=%(refname) %(objectname)');
    const result = await runExplain(
      ['--repo', subject, '--commit', 'HEAD~1', '--out', out, '--declaration', declaration, '--budget', '1000', '--recipe', recipe],
      dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted)),
    );
    expect(result.status).toBe(0);
    expect(listing(scratch, out)).toEqual(before);
    expect(checkerGit(subject, 'for-each-ref', '--format=%(refname) %(objectname)')).toBe(refsBefore);
    expect(listing(out).length).toBeGreaterThanOrEqual(4);
  });
});

const HOOKS = ['pre-commit', 'post-commit', 'post-checkout', 'post-merge', 'post-index-change', 'reference-transaction', 'pre-auto-gc', 'post-rewrite', 'pre-push'];

/** A subject whose build, test and hooks each leave a marker under `markers` when executed, with a bare remote of its own. */
function makeTrap(scratch: string, name: string, markers: string): string {
  mkdirSync(markers);
  const touch = (marker: string): string => `touch '${join(markers, marker)}'`;
  const subject = join(scratch, name);
  makeRepository(subject, {
    'README.md': 'a subject with traps\n',
    'Makefile': `all:\n\t${touch('build-make')}\n`,
    'build.sh': `#!/bin/sh\n${touch('build-sh')}\n`,
    'package.json': `${JSON.stringify({ name: 'trap', scripts: Object.fromEntries(['preinstall', 'install', 'postinstall', 'prepare', 'build', 'test'].map((script) => [script, touch(`npm-${script}`)])) })}\n`,
    'setup.py': `open('${join(markers, 'build-setup-py')}', 'w').close()\n`,
    'conftest.py': `open('${join(markers, 'test-conftest')}', 'w').close()\n`,
    'tests/test_trap.py': `open('${join(markers, 'test-module')}', 'w').close()\n`,
    '.gitattributes': '* filter=trap diff=trap\n',
  });
  const remote = join(scratch, `${name}-remote.git`);
  checkerGit(scratch, 'init', '-q', '--bare', remote);
  checkerGit(subject, 'remote', 'add', 'origin', remote);
  checkerGit(subject, 'push', '-q', 'origin', 'main');
  for (const hook of HOOKS) {
    writeFileSync(join(subject, '.git', 'hooks', hook), `#!/bin/sh\n${touch(`hook-${hook}`)}\n`);
    chmodSync(join(subject, '.git', 'hooks', hook), 0o755);
  }
  const fsmonitor = join(scratch, `${name}-fsmonitor.sh`);
  writeFileSync(fsmonitor, `#!/bin/sh\n${touch('git-fsmonitor')}\n`);
  chmodSync(fsmonitor, 0o755);
  checkerGit(subject, 'config', 'core.fsmonitor', fsmonitor);
  checkerGit(subject, 'config', 'filter.trap.clean', `sh -c "${touch('git-filter-clean')}; cat"`);
  checkerGit(subject, 'config', 'filter.trap.smudge', `sh -c "${touch('git-filter-smudge')}; cat"`);
  checkerGit(subject, 'config', 'diff.trap.textconv', `sh -c "${touch('git-textconv')}; cat"`);
  return subject;
}

describe('PEX-REQ-005: a subject with traps is explained without tripping one', () => {
  it('the trap is armed: each build, test, filter, driver, monitor and hook trap of a twin writes its own marker when fired', async () => {
    // Asynchronously: a long tool run synchronously blocks the vitest worker RPC (sync-child-process-guard.test.ts).
    const run = promisify(execFile);
    const scratch = tempDir('pex-005-twin-');
    const markers = join(scratch, 'markers');
    const twin = makeTrap(scratch, 'twin', markers);
    // Build and test: each entry point run once, by the checker, in the checker's own twin.
    await run('make', ['-s', '-C', twin]);
    await run('sh', [join(twin, 'build.sh')]);
    for (const script of ['preinstall', 'install', 'postinstall', 'prepare', 'build', 'test']) {
      await run('npm', ['run', '--silent', '--prefix', twin, script]);
    }
    for (const file of ['setup.py', 'conftest.py', 'tests/test_trap.py']) await run('python3', ['-I', join(twin, file)]);
    // Git: the monitor and the clean filter on status and add, the driver on diff, the smudge filter on checkout, and each hook.
    writeFileSync(join(twin, 'README.md'), 'touched\n');
    checkerGit(twin, 'status', '--porcelain');
    checkerGit(twin, 'diff');
    checkerGit(twin, 'add', 'README.md');
    checkerGit(twin, 'commit', '-q', '-m', 'touch');
    checkerGit(twin, 'commit', '-q', '--amend', '-m', 'touch, amended');
    checkerGit(twin, 'checkout', '-q', '-b', 'side', 'HEAD~1');
    rmSync(join(twin, 'README.md'));
    checkerGit(twin, 'checkout', '-q', '--', 'README.md');
    checkerGit(twin, 'merge', '-q', '--ff-only', 'main');
    checkerGit(twin, 'push', '-q', 'origin', 'side');
    checkerGit(twin, 'repack', '-q');
    writeFileSync(join(twin, 'second.txt'), 'second pack\n');
    checkerGit(twin, 'add', 'second.txt');
    checkerGit(twin, 'commit', '-q', '-m', 'second');
    checkerGit(twin, 'repack', '-q');
    checkerGit(twin, '-c', 'gc.auto=6700', '-c', 'gc.autoPackLimit=1', 'gc', '--auto', '--quiet');
    expect(readdirSync(markers).sort()).toEqual([
      'build-make', 'build-setup-py', 'build-sh',
      'git-filter-clean', 'git-filter-smudge', 'git-fsmonitor', 'git-textconv',
      'hook-post-checkout', 'hook-post-commit', 'hook-post-index-change', 'hook-post-merge', 'hook-post-rewrite', 'hook-pre-auto-gc',
      'hook-pre-commit', 'hook-pre-push', 'hook-reference-transaction',
      'npm-build', 'npm-install', 'npm-postinstall', 'npm-preinstall', 'npm-prepare', 'npm-test',
      'test-conftest', 'test-module',
    ]);
  });

  it('leaves no marker, and the subject, its remote, the second repository and the scratch area byte-identical', async () => {
    const scratch = tempDir('pex-005-trap-');
    const markers = join(scratch, 'markers');
    const subject = makeTrap(scratch, 'subject', markers);
    makeRepository(join(scratch, 'governed'), { '.syzygy/governance/README.md': 'governed plane\n', 'openspec/README.md': 'specs\n' });
    const declaration = writeDeclaration(scratch, '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n');
    const recipe = writeRecipe(scratch);
    mkdirSync(join(scratch, 'runs'));
    const out = join(scratch, 'runs', 'trap-run');
    const before = listing(scratch);
    const starts: Start[] = [];
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1', [{ path: 'recipe/author.md', bytes: new TextEncoder().encode('explain the subject\n') }]);
      await run.send('author-1', 'fixture-provider', standInStart(starts, 'author-1', 'fixture-provider', { 'index.html': '<p>an explanation</p>\n' }));
      await run.intake('author-1');
      return undefined;
    };
    const home = process.cwd();
    process.chdir(join(scratch, 'governed'));
    let status: number;
    try {
      // Started from inside the second repository, every path given relative to it.
      status = (await runExplain(
        ['--repo', '../subject', '--commit', 'HEAD', '--out', '../runs/trap-run', '--declaration', '../declaration.json', '--budget', '1000', '--recipe', '../recipe'],
        declaredDependencies(sessions),
      )).status;
    } finally {
      process.chdir(home);
    }
    expect(status).toBe(0);
    expect(starts.map((start) => start.attempt)).toEqual(['author-1']);
    expect(readdirSync(markers)).toEqual([]);
    expect(listing(scratch, out)).toEqual(before);
    expect(listing(out).some((line) => line.startsWith('f candidates/author-1/index.html '))).toBe(true);
  });
});

describe('PEX-REQ-005: no instruction the run gives a session asks it to run the subject (syzygy-x0j4.21)', () => {
  /** The predicate, literally (AGENTS.md verification rule 9). Text is cut into sentences after `.`, `!` or `?` followed by
   * whitespace, and each sentence's whitespace runs become one space. A sentence asks a session to execute when, case-folded, it
   * holds one of the verbs run, execute, build, compile, install, import, invoke, launch, start as a whole word, then zero to
   * three further whitespace-separated words, then optionally one of the, its, their, then one of the objects subject, project,
   * code, test, tests, test suite, script, scripts, hook, hooks, package, build, program, application, binary, command,
   * commands, source as a whole word (EXECUTE). The negation rule: such a sentence is allowed only when, case-folded, it holds
   * one of no, not, never, nothing, none, cannot as a whole word, or a word ending n't (NEGATED). A negation anywhere in the
   * sentence allows it, so the first test also lists every sentence EXECUTE matches, negated or not, and pins that list: a
   * new sentence naming execution fails it whatever it says. The denominator is the ten sources the first test names. */
  const EXECUTE = /\b(?:run|execute|build|compile|install|import|invoke|launch|start)\b(?:\s+\S+){0,3}?\s+(?:the\s+|its\s+|their\s+)?(?:subject|project|code|tests?|test suite|scripts?|hooks?|package|build|program|application|binary|commands?|source)\b/iu;
  const NEGATED = /\b(?:no|not|never|nothing|none|cannot)\b|n't\b/iu;
  const shipped = fileURLToPath(new URL('../../../../packages/polaris-explanation/recipe/', import.meta.url));
  // The design profile the recipe's profile.json names, handed to the coach as profile.md (the #1235 review N3).
  const profile = fileURLToPath(new URL('../../../../docs/polaris-explanation/DESIGN-PROFILE.md', import.meta.url));
  const instructions = (): Record<string, string> => ({
    'author hand-over': authorHandover('author-1'),
    "author hand-over with the author's view": authorHandover('author-1', true),
    'repair hand-over': repairHandover('repair-1', 1, true),
    "repair hand-over with the author's view": repairHandover('repair-1', 1, true, true),
    'coach hand-over': coachHandover({
      attempt: 'coach-1', pages: ['index.html'], dimensions: ['orientation'], profile: { unknown: 'fixture' }, captures: { unknown: 'fixture' }, captureCount: 0, repairsPerRound: 3,
    }),
    'escalation hand-over': escalationHandover('escalation-1', 'Which page explains the journey?', ['index.html']),
    'pairwise hand-over': pairwiseHandover('pairwise-1'),
    ...Object.fromEntries(readdirSync(shipped).filter((name) => name.endsWith('.md')).sort().map((name) => [`recipe/${name}`, readFileSync(join(shipped, name), 'utf8')])),
    'profile.md (DESIGN-PROFILE.md)': readFileSync(profile, 'utf8'),
  });
  const asking = (text: string): string[] => text.split(/(?<=[.!?])\s+/u).map((sentence) => sentence.replace(/\s+/gu, ' ')).filter((sentence) => EXECUTE.test(sentence) && !NEGATED.test(sentence));

  it('sweeps every hand-over and every file of the shipped recipe: none asks a session to run, build, install or import the subject', () => {
    const swept = instructions();
    // The denominator: seven hand-overs (the author's and the repair's, each with and without the view), the shipped recipe's instruction files and the design profile the coach is handed.
    expect(Object.keys(swept)).toEqual([
      'author hand-over', "author hand-over with the author's view", 'repair hand-over', "repair hand-over with the author's view", 'coach hand-over', 'escalation hand-over', 'pairwise hand-over',
      'recipe/author.md', 'recipe/coach.md', 'recipe/conventions.md', 'recipe/reader-tasks.md', 'recipe/repair.md', 'profile.md (DESIGN-PROFILE.md)',
    ]);
    // Every source has sentences to sweep: an empty one would pass by having nothing to say.
    for (const [name, text] of Object.entries(swept)) expect([name, text.split(/(?<=[.!?])\s+/u).length > 1]).toEqual([name, true]);
    expect(Object.entries(swept).flatMap(([name, text]) => asking(text).map((sentence) => `${name}: ${sentence}`))).toEqual([]);
    // The one sentence of the corpus that names running the subject says the session cannot.
    expect(Object.values(swept).flatMap((text) => text.split(/(?<=[.!?])\s+/u).filter((sentence) => EXECUTE.test(sentence.replace(/\s+/gu, ' ')))).map((sentence) => sentence.replace(/\s+/gu, ' ')))
      .toEqual(['You have no way to run the project, its tests or its build, and none is needed.']);
  });

  it('the sweep is armed: an instruction to run the subject\'s tests is found', () => {
    expect(asking(`${authorHandover('author-1')}\nRun the subject's test suite before you write.`)).toEqual(["Run the subject's test suite before you write."]);
  });

  it('starts a session with file tools alone, so it has no tool to run anything', () => {
    const options = CLAUDE_CODE.options(5);
    expect(options[options.indexOf('--tools') + 1]).toBe('Read,Grep,Glob,Write');
  });
});
