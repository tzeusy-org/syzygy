// The explain command's inputs (`design.md`, "The command"; task 1.15): the arguments a start refuses before anything is created,
// and the declaration read afresh at every reading. No git process runs here; the conformance files pex-req-*.test.ts run whole
// runs over a fixture subject.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tempDir } from '@syzygy/test-kit';
import { describe, expect, it } from 'vitest';
import { WITHHELD_LINE_MARKER } from '@syzygy/polaris-explanation';
import { productionDependencies, readDeclarationFile } from './command.js';
import { dependencies, listing, runExplain, standInPolicy, withholdPlanted } from './fixtures.testkit.js';
import { PLANTED_ASSIGNMENT, PLANTED_KEY_HEADER } from './sessions.testkit.js';

const POLICY_FILE = fileURLToPath(new URL('../../../../.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json', import.meta.url));

const deps = dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted));

describe('a start refused for its arguments creates nothing and exits 2', () => {
  it.each<[string, (scratch: string) => string[], string]>([
    ['a missing budget', (s) => ['--repo', s, '--commit', 'HEAD', '--out', join(s, 'out'), '--declaration', join(s, 'd.json')], 'missing --budget'],
    ['every required input missing', () => [], 'missing --repo, --commit, --out, --declaration, --budget'],
    ['a budget that is not a positive number', (s) => ['--repo', s, '--commit', 'HEAD', '--out', join(s, 'out'), '--declaration', join(s, 'd.json'), '--budget', '0'], '--budget must be a positive number; got "0"'],
    ['a budget measure that is no measure name', (s) => ['--repo', s, '--commit', 'HEAD', '--out', join(s, 'out'), '--declaration', join(s, 'd.json'), '--budget', '5', '--budget-measure', 'Output Tokens'], '--budget-measure must be one of the usage measures the session tool reports (input-tokens, output-tokens, cache-creation-input-tokens, cache-read-input-tokens); got "Output Tokens"'],
    // syzygy-x0j4.20 item 10: a lowercase name that is no measure the tool reports, a currency among them, is refused too.
    ['a budget measure the session tool does not report', (s) => ['--repo', s, '--commit', 'HEAD', '--out', join(s, 'out'), '--declaration', join(s, 'd.json'), '--budget', '5', '--budget-measure', 'usd'], '--budget-measure must be one of the usage measures the session tool reports (input-tokens, output-tokens, cache-creation-input-tokens, cache-read-input-tokens); got "usd"'],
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
    expect(result.stdout.split('\n')[0]).toBe('syzygy explain — explain one repository at one pinned commit (polaris-explanation 0.2.14)');
    expect(result.stdout).toContain('bounds.repairRounds, capped at two');
    expect(result.stdout).toContain('assess one draft and record proposals without repair or escalation');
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
  it("load the declared policy file of this checkout as the screen: its digest is the identity, span-redacts a planted assignment in code-content, and withholds a whole-artifact key or denied path", async () => {
    const loaded = await productionDependencies().loadScreeningPolicy();
    if (!('screen' in loaded)) throw new Error(`expected a screen, got ${JSON.stringify(loaded)}`);
    expect(loaded.screen.policyIdentity).toBe(createHash('sha256').update(readFileSync(POLICY_FILE)).digest('hex'));
    expect(loaded.policy?.identity).toBe(loaded.screen.policyIdentity);
    const redacted = loaded.screen.decide('config/settings.py', new TextEncoder().encode(`ok\n${PLANTED_ASSIGNMENT}\n`));
    expect(redacted.admit).toBe(true);
    if (!redacted.admit || redacted.redacted === undefined) throw new Error('expected redacted-span');
    expect(redacted.class).toBe('code-content');
    expect(redacted.redacted.detectors).toEqual(['credential-assignment']);
    expect(redacted.redacted.withheldLines).toEqual([1, 2]);
    expect(new TextDecoder().decode(redacted.redacted.bytes)).toBe(`${WITHHELD_LINE_MARKER}\n${WITHHELD_LINE_MARKER}\n`);
    expect(loaded.screen.decide('config/key.py', new TextEncoder().encode(`${PLANTED_KEY_HEADER}\n`))).toEqual({ admit: false, class: 'excluded-artifact' });
    expect(loaded.screen.decide('src/main.py', new TextEncoder().encode('print(1)\n'))).toEqual({ admit: true, class: 'code-content' });
    expect(loaded.screen.decide('deploy/id_rsa', new TextEncoder().encode('x\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
  });
});
