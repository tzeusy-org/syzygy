// PEX-REQ-005 — its output-directory limb only (task 1.15; the trap fixture of build, test and hook markers is task 1.5,
// syzygy-x0j4.4.2): every file the capability's processes create is under the output directory the operator names, and the
// command refuses to start, creating nothing, when that directory exists and is not empty or lies inside the working tree or
// the git directory of any repository.
//
// Observable: the exit of a refused start and what it names; the file listing of the checker's scratch area outside the output
// directory before and after; the fixture repositories' refs before and after. The listing holds every entry of the scratch area,
// both repositories' `.git` directories included, by type, path and content digest.
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  checkerGit, dependencies, listing, makeRepository, runExplain, scratchWithSubject, standInPolicy, withholdPlanted, writeDeclaration,
  writeRecipe,
} from './fixtures.testkit.js';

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
  ])('%s: a non-zero exit names the directory, and the scratch area is unchanged', async (_case, relative) => {
    const out = join(scratch, relative);
    const before = listing(scratch);
    const result = await runExplain(args(out), dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted)));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(out);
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
