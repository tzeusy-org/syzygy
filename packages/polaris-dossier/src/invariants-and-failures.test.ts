import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { GitObjectReadRefusal, type VerifiedBlob } from './git-object-reader.js';
import {
  deriveInvariantsAndFailures, invariantsAndFailuresUnknown, type InvariantsAndFailures,
} from './invariants-and-failures.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

// syzygy-5dhm.117 (R23 S2): the invariantsAndFailures member from a tree listing, the bound policy's screen and a reader double that fails
// the test on any path the stated dispositions do not read. Expected counts and rows are literals written from the fixture before running.
// Planted secret values are fake and assembled from pieces.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const POLICY_V2 = new Uint8Array(readFileSync(path.join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json')));
const SUBJECT = { repository: 'repository:o-r', commit: 'a'.repeat(40) };
const SECRET_NAME = ['gh', 'p_', 'k'.repeat(36)].join('');

let V2: DossierScreen;
beforeAll(() => {
  const load = buildDossierScreen(POLICY_V2, true, SUBJECT, 'public');
  if (!load.ok) throw new Error(load.why);
  V2 = load.screen;
});

const idOf = (p: string): string => createHash('sha1').update(p).digest('hex');
type Tree = Record<string, string | { readonly mode: string }>;
function fixture(tree: Tree, mayRead: readonly string[], refuse: readonly string[] = []) {
  const asked: string[] = [];
  const calls: (readonly string[])[] = [];
  const blobs = new Map<string, Uint8Array>();
  const entries = Object.entries(tree).map(([p, v]) => ({ path: p, mode: typeof v === 'object' ? v.mode : '100644', id: idOf(p) }));
  const readMany = async (paths: readonly string[]): Promise<readonly VerifiedBlob[]> => {
    calls.push(paths);
    return paths.map((p) => {
      asked.push(p);
      if (!mayRead.includes(p)) throw new Error(`the reader double was asked for ${JSON.stringify(p)}, which the dispositions do not read`);
      if (refuse.includes(p)) throw new GitObjectReadRefusal('corrupt-object', 'refused by the double');
      return { path: p, mode: '100644', id: idOf(p), bytes: blobs.get(p) ?? new TextEncoder().encode(tree[p] as string) };
    });
  };
  return { entries, readMany, asked, calls, blobs };
}
const derive = (f: ReturnType<typeof fixture>, consented: readonly string[] | null = null): Promise<InvariantsAndFailures> =>
  deriveInvariantsAndFailures({ entries: f.entries, screen: V2, consented, readMany: f.readMany });
const derived = (m: InvariantsAndFailures) => { if (m.state !== 'derived') throw new Error('expected a derived member'); return m; };

const TREE: Tree = {
  'main.py': 'assert ready\nraise ValueError("bad root arg")\n',
  'src/server.c': 'serverAssert(len > 0);\nserverPanic("corrupt state");\nvalidateOnly(len);\n',
  'web/app.ts': 'invariant(ok);\nconsole.error("render failed");\nconsole.log("ignored");\n',
  'lib/worker.rb': 'raise "ruby not supported"\n',
  'README.md': 'assert false\n',
};
const READ = ['main.py', 'src/server.c', 'web/app.ts'];

describe('invariantsAndFailures: assertion-call v1 & failure-string v1 under declared-source policy 2.0.0', () => {
  it('lists assertions and failure strings per unit with verified quotes, and reports unsupported languages explicitly as Unknown', async () => {
    const f = fixture(TREE, READ);
    const m = derived(await derive(f));
    expect([...f.asked].sort()).toEqual(READ);
    expect(f.calls.length).toBe(1);
    expect(m.format).toBe('polaris-dossier-invariants-and-failures/1');
    expect(m.unitRule).toEqual({ rule: 'top-level-unit', ruleVersion: 1 });
    const r = m.recognizer;
    expect([r.candidates, r.secretPathsLeftOut, r.setApart, r.observed, r.unknown, r.valuesLeftOut, r.assertions, r.failureStrings])
      .toEqual([4, 0, 0, 3, 0, 0, 3, 3]);
    expect(r.assertionRule).toEqual({ rule: 'assertion-call', ruleVersion: 1 });
    expect(r.failureRule).toEqual({ rule: 'failure-string', ruleVersion: 1 });
    expect(r.harvestStatus).toEqual({ assertions: 'observed', failureStrings: 'observed' });
    expect(r.unsupportedLanguages).toEqual([
      { language: 'Ruby', files: 1, epistemic: 'unknown', unknownReason: 'no-language-call-list' },
    ]);
    expect(m.assertions.map((a) => [a.id, a.language, a.call, a.matchRule, a.path, a.line, a.unit, a.quote, a.epistemic])).toEqual([
      ['_assertion-1', 'python', 'assert', 'closed-list', 'main.py', 1, null, 'assert ready', 'observed'],
      ['_assertion-2', 'c', 'serverAssert', 'assert-name-pattern', 'src/server.c', 1, 'src', 'serverAssert(len > 0);', 'observed'],
      ['_assertion-3', 'javascript', 'invariant', 'closed-list', 'web/app.ts', 1, 'web', 'invariant(ok);', 'observed'],
    ]);
    expect(m.failureStrings.map((x) => [x.id, x.language, x.kind, x.call, x.message, x.path, x.line, x.unit, x.quote, x.epistemic])).toEqual([
      ['_failure-1', 'python', 'error', 'ValueError', 'bad root arg', 'main.py', 2, null, 'raise ValueError("bad root arg")', 'observed'],
      ['_failure-2', 'c', 'panic', 'serverPanic', 'corrupt state', 'src/server.c', 2, 'src', 'serverPanic("corrupt state");', 'observed'],
      ['_failure-3', 'javascript', 'log', 'console.error', 'render failed', 'web/app.ts', 2, 'web', 'console.error("render failed");', 'observed'],
    ]);
    expect(m.assertions[0]!.blob).toBe(idOf('main.py'));
    expect(m.units).toEqual([
      { unit: null, files: 1, assertions: 1, failureStrings: 1, byFailureKind: { error: 1, panic: 0, log: 0, 'error-enum': 0 } },
      { unit: 'src', files: 1, assertions: 1, failureStrings: 1, byFailureKind: { error: 0, panic: 1, log: 0, 'error-enum': 0 } },
      { unit: 'web', files: 1, assertions: 1, failureStrings: 1, byFailureKind: { error: 0, panic: 0, log: 1, 'error-enum': 0 } },
    ]);
    const text = JSON.stringify(m);
    for (const word of ['validateOnly', 'ignored', 'ruby not supported', 'README']) expect(text).not.toContain(word);
  });

  it('leaves secret paths unnamed (including unsupported languages), sets apart vendored/generated, and reports Unknown file dispositions', async () => {
    const secretPy = `keys/${SECRET_NAME}/k.py`;
    const secretRb = `keys/${SECRET_NAME}/k.rb`;
    const tree: Tree = {
      [secretPy]: 'assert x\n',
      [secretRb]: 'raise "secret"\n',
      'vendor/x/v.py': 'assert x\n',
      'vendor/x/v.rb': 'raise "vendored"\n',
      'dist/a.js': 'assert(x);\n',
      'src/link.py': { mode: '120000' },
      'src/open.py': 'x = """\n',
      'src/refused.py': 'assert x\n',
      'src/bytes.py': '',
      'src/secret.py': `assert ok\nraise ValueError("${SECRET_NAME}")\n`,
    };
    const readable = ['src/bytes.py', 'src/open.py', 'src/refused.py', 'src/secret.py'];
    const f = fixture(tree, readable, ['src/refused.py']);
    f.blobs.set('src/bytes.py', new Uint8Array([0xff]));
    const m = derived(await derive(f));
    const r = m.recognizer;
    expect([r.candidates, r.secretPathsLeftOut, r.setApart, r.observed, r.unknown, r.assertions, r.failureStrings])
      .toEqual([10, 2, 3, 0, 5, 0, 0]);
    expect(r.unsupportedLanguages).toEqual([]);
    expect(r.harvestStatus).toEqual({ assertions: 'unknown', failureStrings: 'unknown' });
    expect(r.files.map((file) => [file.path, file.unknownReason, file.parseFault])).toEqual([
      ['src/bytes.py', 'not-utf8-text', null],
      ['src/open.py', 'unparsed', 'unterminated'],
      ['src/refused.py', 'object-read-refused', null],
      ['src/secret.py', 'secret-detector-match', null],
      ['src/link.py', 'symbolic-link', null],
    ]);
    expect(f.calls.map((c) => c.length)).toEqual([4, 1, 1, 1, 1]);
    const text = JSON.stringify(m);
    for (const word of [SECRET_NAME, 'keys', 'vendor', 'dist/']) expect(text).not.toContain(word);
  });

  it('distinguishes clean none-found from Unknown when a harvest finds zero rows', async () => {
    const clean = derived(await derive(fixture({ 'src/pure.py': 'x = 1\n' }, ['src/pure.py'])));
    expect(clean.recognizer.harvestStatus).toEqual({ assertions: 'none-found', failureStrings: 'none-found' });
    expect(clean.units).toEqual([
      { unit: 'src', files: 1, assertions: 0, failureStrings: 0, byFailureKind: { error: 0, panic: 0, log: 0, 'error-enum': 0 } },
    ]);

    const withUnsupported = derived(await derive(fixture({ 'src/pure.py': 'x = 1\n', 'lib/app.rb': 'puts 1\n' }, ['src/pure.py'])));
    expect(withUnsupported.recognizer.harvestStatus).toEqual({ assertions: 'unknown', failureStrings: 'unknown' });

    const empty = derived(await derive(fixture({ 'README.md': '# hi\n' }, [])));
    expect(empty.recognizer.harvestStatus).toEqual({ assertions: 'unknown', failureStrings: 'unknown' });
  });

  it('enforces SEC-5 value screening on quotes and extracted failure messages even if the whole body passed', async () => {
    const f = fixture({
      'a.py': `assert ok\nassert ${'x'.repeat(260)}\nraise ValueError("good msg")\nraise ValueError("secret-trigger")\n`,
    }, ['a.py']);
    const screen: DossierScreen = {
      ...V2,
      screenBody: (text: string) => (text.includes('secret-trigger') ? 'secret-detector-match' : V2.screenBody(text)),
    };
    const m = derived(await deriveInvariantsAndFailures({ entries: f.entries, screen, consented: null, readMany: f.readMany }));
    expect(m.assertions.map((a) => a.quote)).toEqual(['assert ok']);
    expect(m.failureStrings.map((x) => x.message)).toEqual(['good msg']);
    expect([m.recognizer.valuesLeftOut, m.recognizer.files[0]!.valuesLeftOut]).toEqual([2, 2]);
  });

  it('withholds unconsented classes, non-citable paths, over-large bodies, and enforces read and listing limits', async () => {
    const unconsented = derived(await derive(fixture({ 'src/a.py': 'assert ok\n' }, []), ['project-documentation']));
    expect(unconsented.recognizer.files[0]!.unknownReason).toBe('class-not-consented');

    const longPath = `src/${'p'.repeat(520)}.py`;
    const big = fixture({ [longPath]: 'assert ok\n', 'src/big.py': 'assert ok\n' }, ['src/big.py']);
    big.blobs.set('src/big.py', new Uint8Array(1_048_577));
    const mBig = derived(await derive(big));
    expect(mBig.recognizer.files.map((file) => file.unknownReason)).toEqual(['too-large', 'path-not-citable']);

    const manyFiles: Tree = {};
    for (let k = 0; k < 1001; k++) manyFiles[`f${String(k).padStart(4, '0')}.py`] = 'assert ok\n';
    const allowed = Object.keys(manyFiles).sort().slice(0, 1000);
    const fMany = fixture(manyFiles, allowed);
    const mMany = derived(await derive(fMany));
    expect([mMany.recognizer.candidates, mMany.recognizer.observed, mMany.recognizer.unknown, mMany.recognizer.files.length, mMany.recognizer.filesNotListed])
      .toEqual([1001, 1000, 1, 1000, 1]);
    expect(fMany.calls.map((c) => c.length)).toEqual([...Array<number>(15).fill(64), 40]);

    const manyRows = derived(await derive(fixture({ 'a.py': 'assert ok\nraise ValueError("e")\n'.repeat(2001) }, ['a.py'])));
    expect([manyRows.assertions.length, manyRows.assertionsNotListed, manyRows.failureStrings.length, manyRows.failureStringsNotListed])
      .toEqual([2000, 1, 2000, 1]);
  });

  it('re-throws non-refusal reader errors and reports Unknown when tree listing fails', async () => {
    const f = fixture({ 'a.py': 'assert x\n', 'b.py': 'assert y\n' }, ['a.py', 'b.py']);
    const readMany = (paths: readonly string[]) => (paths.length > 1 ? Promise.reject(new Error('store closed')) : f.readMany(paths));
    await expect(deriveInvariantsAndFailures({ entries: f.entries, screen: V2, consented: null, readMany })).rejects.toThrow('store closed');
    expect(invariantsAndFailuresUnknown('tree-refused')).toEqual({
      format: 'polaris-dossier-invariants-and-failures/1', state: 'unknown', why: 'the pinned tree could not be listed (tree-refused)',
    });
  });
});
