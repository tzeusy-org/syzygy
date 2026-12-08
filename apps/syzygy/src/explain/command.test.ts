// The explain command's inputs (`design.md`, "The command"; task 1.15): the arguments a start refuses before anything is created,
// and the declaration read afresh at every reading. No git process runs here; the conformance files pex-req-*.test.ts run whole
// runs over a fixture subject.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@syzygy/test-kit';
import { describe, expect, it } from 'vitest';
import { productionDependencies, readDeclarationFile } from './command.js';
import { dependencies, listing, runExplain, standInPolicy, withholdPlanted } from './fixtures.testkit.js';

const deps = dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted));

describe('a start refused for its arguments creates nothing and exits 2', () => {
  it.each<[string, (scratch: string) => string[], string]>([
    ['a missing budget', (s) => ['--repo', s, '--commit', 'HEAD', '--out', join(s, 'out'), '--declaration', join(s, 'd.json')], 'missing --budget'],
    ['every required input missing', () => [], 'missing --repo, --commit, --out, --declaration, --budget'],
    ['a budget that is not a positive number', (s) => ['--repo', s, '--commit', 'HEAD', '--out', join(s, 'out'), '--declaration', join(s, 'd.json'), '--budget', '0'], '--budget must be a positive number; got "0"'],
    ['a budget measure that is no measure name', (s) => ['--repo', s, '--commit', 'HEAD', '--out', join(s, 'out'), '--declaration', join(s, 'd.json'), '--budget', '5', '--budget-measure', 'Output Tokens'], '--budget-measure must be a lowercase measure name; got "Output Tokens"'],
    ['a repeated input', (s) => ['--out', join(s, 'a'), '--out', join(s, 'b')], '--out is given twice'],
    ['a positional argument', (s) => [s], 'is not an argument of explain'],
    ['a declaration inside the output directory', (s) => ['--repo', s, '--commit', 'HEAD', '--out', join(s, 'out'), '--declaration', join(s, 'out', 'd.json'), '--budget', '5'], 'must lie outside the output directory'],
  ])('%s', async (_case, args, message) => {
    const scratch = tempDir('pex-args-');
    const before = listing(scratch);
    const result = await runExplain(args(scratch), deps);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('syzygy explain: refused to start: ');
    expect(result.stderr).toContain(message);
    expect(listing(scratch)).toEqual(before);
  });

  it('prints its usage for --help and exits 0, creating nothing', async () => {
    const result = await runExplain(['--help'], deps);
    expect(result.status).toBe(0);
    expect(result.stdout.split('\n')[0]).toBe('syzygy explain — explain one repository at one pinned commit (polaris-explanation 0.2.0)');
  });
});

describe('the declaration is read afresh at every reading', () => {
  it('sees a provider the operator withdrew by editing the file, and names a file it cannot read', async () => {
    const scratch = tempDir('pex-declaration-');
    const file = join(scratch, 'declaration.json');
    writeFileSync(file, '{"providers":[{"name":"one","classes":["code-content"]},{"name":"two","classes":["code-structure"]}]}');
    expect(await readDeclarationFile(file)).toEqual({ declaration: { providers: [{ name: 'one', classes: ['code-content'] }, { name: 'two', classes: ['code-structure'] }] } });
    writeFileSync(file, '{"providers":[{"name":"two","classes":["code-structure"]}]}');
    expect(await readDeclarationFile(file)).toEqual({ declaration: { providers: [{ name: 'two', classes: ['code-structure'] }] } });
    writeFileSync(file, '{"providers":[{"name":"two","classes":["secrets"]}]}');
    expect(await readDeclarationFile(file)).toEqual({ fault: `the declaration ${file} cannot be used: provider two names a content class outside the seven of RFC5-14` });
    mkdirSync(join(scratch, 'a-directory'));
    expect(await readDeclarationFile(join(scratch, 'a-directory'))).toEqual({ fault: `the declaration ${join(scratch, 'a-directory')} cannot be read (EISDIR)` });
  });
});

describe('the production dependencies', () => {
  it('answer that no screening policy can be read yet, so a production run admits nothing', async () => {
    expect(await productionDependencies().loadScreeningPolicy()).toEqual({
      unreadable: 'no screening policy is wired into the explain command yet; it arrives with task 1.2 (syzygy-x0j4.4.2, PEX-REQ-002)',
    });
  });
});
