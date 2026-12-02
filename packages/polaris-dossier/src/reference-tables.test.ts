import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { VerifiedBlob } from './git-object-reader.js';
import { deriveReferenceTables, matchesPathPattern, recognizeRows, referenceTablesUnknown, type DerivedReferenceTables } from './reference-tables.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';
import { DEFAULT_PACK, SHIPPED_PACKS, composePagePlan, encodeShapePack, injectedPackSet, injectedPacksRefusal, selectShapePacks, shapePackRefusal, type ShapePack, type ShapePackRecognizer } from './shape-packs.js';

// syzygy-3efd.45 (REQ-polaris-generation-034 version 2.72): the declarative recognizers' interpreter, from a tree listing, the committed
// declared-source policy 2.0.0's screen (or a double of it, where a case needs one) and a reader double that fails the test on any path
// the stated dispositions do not read. Every expected count, row, line and reason is a literal written by hand from the fixture texts by
// the version's rules, never from the interpreter. Planted values are fake and assembled from pieces.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const POLICY = new Uint8Array(readFileSync(path.join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json')));
const TOKEN = ['gh', 'p_', '0123456789abcdefghijklmnopqrstuvwxyzAB'].join('');
const SECRET_DIR = ['gh', 'p_', 'k'.repeat(24)].join('');

let V2: DossierScreen;
beforeAll(() => {
  const load = buildDossierScreen(POLICY, true, { repository: 'repository:o-r', commit: 'a'.repeat(40) }, 'public');
  if (!load.ok) throw new Error(load.why);
  V2 = load.screen;
});

type Tree = Record<string, string | { readonly mode: string }>;
function fixture(tree: Tree, mayRead: readonly string[]) {
  const asked: string[] = [];
  const entries = Object.entries(tree).map(([p, v]) => ({ path: p, mode: typeof v === 'object' ? v.mode : '100644', id: createHash('sha1').update(p).digest('hex') }));
  const read = async (p: string): Promise<VerifiedBlob> => {
    asked.push(p);
    if (!mayRead.includes(p)) throw new Error(`the reader double was asked for ${JSON.stringify(p)}, which the dispositions do not read`);
    return { path: p, mode: '100644', id: '0'.repeat(40), bytes: new TextEncoder().encode(tree[p] as string) };
  };
  return { entries, read, asked };
}
const packOf = (id: string, recognizers: readonly ShapePackRecognizer[]): ShapePack => ({
  format: 'polaris-dossier-shape-pack/3', id, version: 1, selectedBy: { trait: 'server-entry' },
  dimensions: [{ id: 'reference', order: 63, lines: ['  - Reference: what the files declare.'] }],
  pagePlan: [{ id: 'reference-page', order: 40, lines: ['  - A reference page.'] }],
  recognizers,
});
const recognizer = (over: Partial<ShapePackRecognizer>): ShapePackRecognizer => ({ id: 'table', path: 'src/x/*.json', format: 'json', rows: [], key: 'name', columns: ['summary', 'group', 'since'], ...over });
const derive = async (packs: readonly ShapePack[], f: ReturnType<typeof fixture>, screen: DossierScreen = V2): Promise<DerivedReferenceTables> => {
  const tables = await deriveReferenceTables(packs, { entries: f.entries, screen, consented: null, read: f.read });
  if (tables === undefined) throw new Error('expected reference tables');
  return tables;
};
const inferred = (p: string, facts: number, valuesLeftOut = 0) => ({ path: p, epistemic: 'inferred', unknownReason: null, parseFault: null, facts, valuesLeftOut });
const unknown = (p: string, unknownReason: string, parseFault: string | null = null) => ({ path: p, epistemic: 'unknown', unknownReason, parseFault, facts: null, valuesLeftOut: null });

const GET = '{\n  "GET": {\n    "summary": "Returns the value.",\n    "group": "string",\n    "since": "1.0.0",\n    "arity": 2\n  }\n}\n';
const SET = '{\n  "SET": {\n    "summary": "Sets the value.",\n    "group": "string"\n  }\n}\n';

describe('path patterns', () => {
  it('match segment by segment, a star standing for at least one character and never a slash', () => {
    const cases: [string, string, boolean][] = [
      ['src/x/*.json', 'src/x/get.json', true], ['src/x/*.json', 'src/x/.json', false], ['src/x/*.json', 'src/x/a/get.json', false],
      ['src/x/*.json', 'src/get.json', false], ['src/x/*.json', 'src/x/get.jsonl', false], ['*/x.yaml', 'svc/x.yaml', true], ['*/x.yaml', 'x.yaml', false],
      ['a*b', 'ab', false], ['a*b', 'axb', true], ['a*b', 'axbc', false], ['pre*', 'pre', false], ['pre*', 'prefix', true],
      ['*', 'a', true], ['*', 'a/b', false], ['lit', 'lit', true], ['lit', 'Lit', false],
    ];
    expect(cases.map(([pattern, p]) => matchesPathPattern(pattern, p))).toEqual(cases.map(([, , want]) => want));
  });
});

describe('reference tables (version 2.72)', () => {
  it('yields one row per entry of the rows mapping, cells in column order, a missing column null, an unnamed member never read', async () => {
    const f = fixture({ 'src/x/get.json': GET, 'src/x/set.json': SET, 'src/x/README.md': '# x\n', 'src/server.c': 'int main;\n' }, ['src/x/get.json', 'src/x/set.json']);
    const tables = await derive([packOf('kv', [recognizer({})])], f);
    expect(tables).toEqual({
      format: 'polaris-dossier-reference-tables/1', state: 'derived',
      screeningPolicy: { policyId: V2.policyId, policyVersion: V2.policyVersion, sha256: V2.policySha256 },
      tables: [{
        pack: 'kv@1', recognizer: 'table', path: 'src/x/*.json', format: 'json', label: 'inferred', key: 'name', columns: ['summary', 'group', 'since'],
        candidates: 2, secretPathsLeftOut: 0, setApart: 0, inferred: 2, unknown: 0, valuesLeftOut: 0, complete: true,
        files: [inferred('src/x/get.json', 1), inferred('src/x/set.json', 1)], filesNotListed: 0,
        rows: [
          { key: 'GET', cells: ['Returns the value.', 'string', '1.0.0'], path: 'src/x/get.json', lines: [2, 7] },
          { key: 'SET', cells: ['Sets the value.', 'string', null], path: 'src/x/set.json', lines: [2, 5] },
        ],
        rowsNotListed: 0,
      }],
      tablesNotListed: 0,
    });
    expect(f.asked).toEqual(['src/x/get.json', 'src/x/set.json']);
  });

  it('names every file that fails to parse Unknown with its fault, so the table is incomplete and never empty for a failure', async () => {
    const deep = `{"E": ${'['.repeat(300)}${']'.repeat(300)}}\n`;
    const tree: Tree = {
      'src/x/beyond.json': deep,
      'src/x/deep.json': '{"C": {"summary": "c", "extra": {"z": 1, "z": 2}}}\n',
      'src/x/del.json': '{\n  "DEL": {\n',
      'src/x/dup.json': '{"A": {"summary": "x"}, "A": {"summary": "y"}}\n',
      'src/x/get.json': GET,
      'src/x/list.json': '[1]\n',
      'src/x/notmap.json': '{"D": "x"}\n',
      'src/x/num.json': '{"B": {"summary": 3}}\n',
      'src/x/rowdup.json': '{"F": {"summary": "f", "summary": "g"}}\n',
    };
    const t = (await derive([packOf('kv', [recognizer({})])], fixture(tree, Object.keys(tree)))).tables[0]!;
    expect(t.files).toEqual([
      unknown('src/x/beyond.json', 'unparsed', 'beyond-reader'),
      inferred('src/x/deep.json', 1),
      unknown('src/x/del.json', 'unparsed', 'syntax'),
      unknown('src/x/dup.json', 'unparsed', 'duplicate-key'),
      inferred('src/x/get.json', 1),
      unknown('src/x/list.json', 'unparsed', 'field-type'),
      unknown('src/x/notmap.json', 'unparsed', 'field-type'),
      unknown('src/x/num.json', 'unparsed', 'field-type'),
      unknown('src/x/rowdup.json', 'unparsed', 'duplicate-key'),
    ]);
    expect([t.candidates, t.inferred, t.unknown, t.complete]).toEqual([9, 2, 7, false]);
    expect(t.rows.map((r) => [r.key, r.path, r.lines])).toEqual([['C', 'src/x/deep.json', [1, 1]], ['GET', 'src/x/get.json', [2, 7]]]);
    const all = (await derive([packOf('kv', [recognizer({})])], fixture({ 'src/x/list.json': '[1]\n' }, ['src/x/list.json']))).tables[0]!;
    expect([all.rows.length, all.complete]).toEqual([0, false]);
    const none = (await derive([packOf('kv', [recognizer({})])], fixture({ 'src/y/list.json': '[1]\n' }, []))).tables[0]!;
    expect([none.candidates, none.rows.length, none.complete]).toEqual([0, 0, true]);
  });

  it('reads TOML and YAML down the named members, with their own fault rules', async () => {
    const tree: Tree = {
      'conf/dup.toml': '[other]\na = 1\na = 2\n[settings]\nx = { summary = "s" }\n',
      'conf/rootdup.toml': 'a = 1\na = 2\n[settings]\nx = { summary = "s" }\n',
      'conf/settings.toml': 'title = "t"\n[settings]\nport = { summary = "The port.", default = "8080" }\nhost = { summary = "The host." }\n',
      'api/dupe.yaml': 'info:\n  a: 1\n  a: 2\npaths:\n  /a:\n    summary: a\n',
      'api/mixed.yaml': 'openapi: 3.0.0\n---\nx: 1\n',
      'api/none.yaml': 'openapi: 3.0.0\n',
      'api/openapi.yaml': 'openapi: 3.0.0\npaths:\n  /users:\n    summary: List users\n  /items:\n    summary: List items\n',
      'api/two.yaml': 'paths:\n  /a:\n    summary: a\n---\npaths: {}\n',
    };
    const tables = await derive([packOf('cfg', [
      recognizer({ id: 'settings', path: 'conf/*.toml', format: 'toml', rows: ['settings'], key: 'setting', columns: ['summary', 'default'] }),
      recognizer({ id: 'routes', path: 'api/*.yaml', format: 'yaml', rows: ['paths'], key: 'route', columns: ['summary'] }),
    ])], fixture(tree, Object.keys(tree)));
    const [settings, routes] = tables.tables;
    expect(settings!.files).toEqual([unknown('conf/dup.toml', 'unparsed', 'syntax'), unknown('conf/rootdup.toml', 'unparsed', 'duplicate-key'), inferred('conf/settings.toml', 2)]);
    expect(settings!.rows).toEqual([
      { key: 'host', cells: ['The host.', null], path: 'conf/settings.toml', lines: [4, 4] },
      { key: 'port', cells: ['The port.', '8080'], path: 'conf/settings.toml', lines: [3, 3] },
    ]);
    expect(routes!.files).toEqual([unknown('api/dupe.yaml', 'unparsed', 'syntax'), unknown('api/mixed.yaml', 'unparsed', 'field-type'), unknown('api/none.yaml', 'unparsed', 'field-type'), inferred('api/openapi.yaml', 2), unknown('api/two.yaml', 'unparsed', 'beyond-reader')]);
    expect(routes!.rows).toEqual([
      { key: '/items', cells: ['List items'], path: 'api/openapi.yaml', lines: [5, 6] },
      { key: '/users', cells: ['List users'], path: 'api/openapi.yaml', lines: [3, 4] },
    ]);
  });

  it('never reads or parses a secret-matching, set-apart or withheld candidate, and leaves out a refused row', async () => {
    const tree: Tree = {
      [`${SECRET_DIR}/commands/a.json`]: '{"S": {}}\n',
      '.docker/commands/a.json': '{"D": {}}\n',
      'governance/commands/a.json': '{"G": {}}\n',
      'ok/commands/good.json': '{"K": {"note": "fine"}, "L": {"note": "bad\\u0001"}, "N\\u0002": {"note": "keyed"}}\n',
      'ok/commands/link.json': { mode: '120000' },
      'ok/commands/long.json': `{"M": {"note": "${'x'.repeat(257)}"}}\n`,
      'ok/commands/secret.json': `{"T": {"note": "${TOKEN}"}}\n`,
      'tests/commands/a.json': '{"U": {}}\n',
      [`vendor/commands/${SECRET_DIR}.json`]: '{"W": {}}\n',
      'vendor/commands/a.json': '{"V": {}}\n',
    };
    expect(V2.screenPath(`vendor/commands/${SECRET_DIR}.json`)).toBe('secret-detector-match');
    expect([V2.screenPath('.docker/commands/a.json'), V2.screenPath('governance/commands/a.json'), V2.screenPath('ok/commands/good.json')])
      .toEqual(['denied-path', 'unknown-extraction-class', undefined]);
    const f = fixture(tree, ['ok/commands/good.json', 'ok/commands/long.json', 'ok/commands/secret.json']);
    const t = (await derive([packOf('kv', [recognizer({ path: '*/commands/*.json', columns: ['note'] })])], f)).tables[0]!;
    expect(t.files).toEqual([
      inferred('ok/commands/good.json', 1, 2), inferred('ok/commands/long.json', 0, 1), unknown('ok/commands/secret.json', 'secret-detector-match'),
      unknown('.docker/commands/a.json', 'denied-path'), unknown('governance/commands/a.json', 'unknown-extraction-class'), unknown('ok/commands/link.json', 'symbolic-link'),
    ]);
    expect([t.candidates, t.secretPathsLeftOut, t.setApart, t.inferred, t.unknown, t.valuesLeftOut, t.complete]).toEqual([10, 2, 2, 2, 4, 3, false]);
    expect(t.rows).toEqual([{ key: 'K', cells: ['fine'], path: 'ok/commands/good.json', lines: [1, 1] }]);
    expect(f.asked).toEqual(['ok/commands/good.json', 'ok/commands/long.json', 'ok/commands/secret.json']);
    const text = JSON.stringify(t);
    for (const absent of [TOKEN, SECRET_DIR, 'vendor/', 'tests/', 'bad', 'keyed']) expect(text.includes(absent), absent).toBe(false);
  });

  it('counts a table with a secret-matching candidate incomplete even when every file it read parsed', async () => {
    const t = (await derive([packOf('kv', [recognizer({ path: '*/x/*.json' })])], fixture({ [`${SECRET_DIR}/x/a.json`]: '{"S": {}}\n', 'src/x/get.json': GET }, ['src/x/get.json']))).tables[0]!;
    expect([t.secretPathsLeftOut, t.unknown, t.valuesLeftOut, t.rows.length, t.complete]).toEqual([1, 0, 0, 1, false]);
  });

  it('lists the first 1,000 rows of a table in key order and counts the rest', async () => {
    const members = Array.from({ length: 1_001 }, (_, i) => `"k${String(i).padStart(4, '0')}": {}`).join(', ');
    const t = (await derive([packOf('kv', [recognizer({ columns: [] })])], fixture({ 'src/x/many.json': `{${members}}\n` }, ['src/x/many.json']))).tables[0]!;
    expect([t.rows.length, t.rowsNotListed, t.rows[0]!.key, t.rows[999]!.key, t.files]).toEqual([1_000, 1, 'k0000', 'k0999', [inferred('src/x/many.json', 1_001)]]);
  });

  it('leaves out a row whose cell a detector matches as text, the value named nowhere', async () => {
    const flagged = ['planted', '-value'].join('');
    const screen: DossierScreen = { ...V2, screenBody: (body, p) => (body === flagged ? 'secret-detector-match' : V2.screenBody(body, p)) };
    const t = (await derive([packOf('kv', [recognizer({ columns: ['note'] })])], fixture({ 'src/x/a.json': `{"A": {"note": "${flagged}"}, "B": {"note": "b"}}\n` }, ['src/x/a.json']), screen)).tables[0]!;
    expect([t.valuesLeftOut, t.complete, t.rows.map((r) => r.key)]).toEqual([1, false, ['B']]);
    expect(JSON.stringify(t)).not.toContain(flagged);
  });

  it('reads at most 100 files and lists the 101st Unknown, over the read limit', async () => {
    const tree: Tree = {};
    for (let i = 0; i <= 100; i++) tree[`src/x/f${String(i).padStart(3, '0')}.json`] = `{"K${i}": {}}\n`;
    const t = (await derive([packOf('kv', [recognizer({ columns: [] })])], fixture(tree, Object.keys(tree).slice(0, 100)))).tables[0]!;
    expect([t.candidates, t.inferred, t.unknown, t.files.length, t.filesNotListed, t.rows.length, t.complete]).toEqual([101, 100, 1, 100, 1, 100, false]);
    expect(t.files.some((file) => file.path === 'src/x/f100.json')).toBe(false);
  });

  it('gives no member where no selected pack declares a recognizer, and one table per recognizer in selection order where packs do', async () => {
    const f = fixture({ 'src/x/get.json': GET }, ['src/x/get.json']);
    await expect(deriveReferenceTables([...SHIPPED_PACKS.values()], { entries: f.entries, screen: V2, consented: null, read: f.read })).resolves.toBeUndefined();
    await expect(deriveReferenceTables([DEFAULT_PACK], { entries: f.entries, screen: V2, consented: null, read: f.read })).resolves.toBeUndefined();
    const tables = await derive([DEFAULT_PACK, packOf('b', [recognizer({ id: 'two' }), recognizer({ id: 'one' })]), packOf('a', [recognizer({ id: 'three' })])], fixture({ 'src/x/get.json': GET }, ['src/x/get.json']));
    expect(tables.tables.map((t) => `${t.pack}/${t.recognizer}`)).toEqual(['b@1/two', 'b@1/one', 'a@1/three']);
  });

  it('never matches a star to no character or a path one segment deeper (scenario 1)', async () => {
    const f = fixture({ 'src/x/get.json': GET, 'src/x/.json': '{"Z": {}}\n', 'src/x/y/get.json': '{"Y": {}}\n' }, ['src/x/get.json']);
    const t = (await derive([packOf('kv', [recognizer({})])], f)).tables[0]!;
    expect([t.candidates, t.rows.map((r) => r.key)]).toEqual([1, ['GET']]);
    expect(f.asked).toEqual(['src/x/get.json']);
  });

  it('makes an explicit null column a field-type fault, never a cell (scenario 2)', async () => {
    const tree: Tree = { 'src/x/a.json': '{"A": {"since": null}}\n', 'src/x/b.json': '{"B": {"group": "g"}}\n' };
    const t = (await derive([packOf('kv', [recognizer({})])], fixture(tree, Object.keys(tree)))).tables[0]!;
    expect(t.files).toEqual([unknown('src/x/a.json', 'unparsed', 'field-type'), inferred('src/x/b.json', 1)]);
    expect([t.rows, t.complete]).toEqual([[{ key: 'B', cells: [null, 'g', null], path: 'src/x/b.json', lines: [1, 1] }], false]);
    const y = { format: 'yaml' as const, rows: [], columns: ['since'] };
    expect([recognizeRows('A:\n  since: ~\n', y), recognizeRows('A:\n  since: null\n', y), recognizeRows('A:\n  other: 1\n', y)])
      .toEqual([{ ok: false, parseFault: 'field-type' }, { ok: false, parseFault: 'field-type' }, { ok: true, rows: [{ key: 'A', cells: [null], lines: { first: 1, last: 2 } }] }]);
  });

  it('gives a complete table with no row where every candidate declares no row, its candidates counted (empty means no row read)', async () => {
    const t = (await derive([packOf('kv', [recognizer({})])], fixture({ 'src/x/a.json': '{}\n' }, ['src/x/a.json']))).tables[0]!;
    expect([t.candidates, t.inferred, t.rows.length, t.complete]).toEqual([1, 1, 0, true]);
    const none = (await derive([packOf('kv', [recognizer({})])], fixture({ 'src/y/a.json': '{}\n' }, []))).tables[0]!;
    expect([none.candidates, none.rows.length, none.complete]).toEqual([0, 0, true]);
  });

  it('spans a TOML entry from its header to the last line of a key under it, contiguous or not (scenario 5)', async () => {
    const app = '[settings.port]\nsummary = "the port"\n\n[other]\nx = 1\n\n[settings.port.limits]\nmax = 9\n';
    const dates = '[settings.since]\nsummary = "s"\nadded = 1979-05-27\n';
    const f = fixture({ 'config/app.toml': app, 'config/dates.toml': dates }, ['config/app.toml', 'config/dates.toml']);
    const t = (await derive([packOf('cfg', [recognizer({ id: 'settings', path: 'config/*.toml', format: 'toml', rows: ['settings'], key: 'setting', columns: ['summary'] })])], f)).tables[0]!;
    expect(t.rows).toEqual([{ key: 'port', cells: ['the port'], path: 'config/app.toml', lines: [1, 8] }]);
    expect(t.files).toEqual([inferred('config/app.toml', 1), unknown('config/dates.toml', 'unparsed', 'beyond-reader')]);
    expect(t.complete).toBe(false);
    const dotted = recognizeRows('[settings]\nport.summary = "p"\nhost = { summary = "h" }\nport.x = 2\n', { format: 'toml', rows: ['settings'], columns: ['summary'] });
    expect(dotted).toEqual({ ok: true, rows: [{ key: 'port', cells: ['p'], lines: { first: 2, last: 4 } }, { key: 'host', cells: ['h'], lines: { first: 3, last: 3 } }] });
  });

  it('refuses a YAML alias, anchor, tag or merge key as beyond-reader, read member or not, and builds no typed object (scenario 6)', async () => {
    const tree: Tree = {
      'api/plain.yaml': 'paths:\n  /a:\n    summary: a\n',
      'api/alias.yaml': 'paths:\n  /b: &b\n    summary: b\n  /c: *b\n',
      'api/tagged.yaml': 'paths:\n  /d:\n    summary: d\n    run: !!python/object:os.system\n      cmd: x\n',
      'api/core.yaml': 'paths:\n  /f:\n    summary: !!str f\n',
      'api/merge.yaml': 'paths:\n  /e:\n    <<: {summary: e}\n',
      'api/custom.yaml': 'paths:\n  /g:\n    summary: g\nother: !thing x\n',
      'api/directive.yaml': '%YAML 1.2\n---\npaths:\n  /h:\n    summary: h\n',
    };
    const f = fixture(tree, Object.keys(tree));
    const t = (await derive([packOf('api', [recognizer({ id: 'routes', path: 'api/*.yaml', format: 'yaml', rows: ['paths'], key: 'route', columns: ['summary'] })])], f)).tables[0]!;
    expect(t.files).toEqual([
      unknown('api/alias.yaml', 'unparsed', 'beyond-reader'), unknown('api/core.yaml', 'unparsed', 'beyond-reader'),
      unknown('api/custom.yaml', 'unparsed', 'beyond-reader'), unknown('api/directive.yaml', 'unparsed', 'beyond-reader'),
      unknown('api/merge.yaml', 'unparsed', 'beyond-reader'), inferred('api/plain.yaml', 1), unknown('api/tagged.yaml', 'unparsed', 'beyond-reader'),
    ]);
    expect([t.rows, t.complete]).toEqual([[{ key: '/a', cells: ['a'], path: 'api/plain.yaml', lines: [2, 3] }], false]);
  });

  it('reads a value 64 levels below the root and refuses one 65 levels below as beyond-reader, in JSON and YAML', () => {
    const json = (levels: number) => '{"R": ' + '{"a": '.repeat(levels - 1) + '1' + '}'.repeat(levels - 1) + '}';
    const yaml = (levels: number) => Array.from({ length: levels }, (_, i) => ' '.repeat(i) + (i === 0 ? 'R:' : 'a:')).join('\n') + ' 1\n';
    const j = { format: 'json' as const, rows: [], columns: [] }, y = { format: 'yaml' as const, rows: [], columns: [] };
    expect([recognizeRows(json(64), j).ok, recognizeRows(json(65), j), recognizeRows(yaml(64), y).ok, recognizeRows(yaml(65), y)])
      .toEqual([true, { ok: false, parseFault: 'beyond-reader' }, true, { ok: false, parseFault: 'beyond-reader' }]);
    // R and its member a are levels 1 and 2; a holds levels - 2 nested arrays, so the innermost item lies `levels` below the root.
    const arrays = (levels: number) => '{"R": {"a": ' + '['.repeat(levels - 2) + '1' + ']'.repeat(levels - 2) + '}}';
    expect([recognizeRows(arrays(64), j).ok, recognizeRows(arrays(65), j)]).toEqual([true, { ok: false, parseFault: 'beyond-reader' }]);
    // TOML (code review 6): R and a are levels 1 and 2 under a header; a holds levels - 2 nested arrays, and a dotted key reaches as deep.
    const t = { format: 'toml' as const, rows: [], columns: [] };
    const toml = (levels: number) => '[R]\na = ' + '['.repeat(levels - 2) + '1' + ']'.repeat(levels - 2) + '\n';
    const dotted = (levels: number) => '[R]\n' + Array.from({ length: levels - 1 }, (_, i) => `k${i}`).join('.') + ' = 1\n';
    expect([recognizeRows(toml(64), t).ok, recognizeRows(toml(65), t), recognizeRows(dotted(64), t).ok, recognizeRows(dotted(65), t)])
      .toEqual([true, { ok: false, parseFault: 'beyond-reader' }, true, { ok: false, parseFault: 'beyond-reader' }]);
  });

  it('lets two recognizers read one path, each on its own', async () => {
    const f = fixture({ 'src/x/get.json': GET }, ['src/x/get.json']);
    const tables = await derive([packOf('kv', [recognizer({ id: 'one' }), recognizer({ id: 'two', path: 'src/*/get.json', columns: [] })])], f);
    expect(tables.tables.map((t) => [t.recognizer, t.rows.map((r) => [r.key, r.cells])])).toEqual([['one', [['GET', ['Returns the value.', 'string', '1.0.0']]]], ['two', [['GET', []]]]]);
    expect(f.asked).toEqual(['src/x/get.json', 'src/x/get.json']);
  });

  it('reads at most 400 files across the recognizers, a candidate past it Unknown over the read limit and never read', async () => {
    const tree: Tree = {};
    for (let d = 0; d < 5; d++) for (let i = 0; i < 100; i++) tree[`d${d}/f${String(i).padStart(3, '0')}.json`] = `{"K": {}}\n`;
    const read = Object.keys(tree).filter((p) => !p.startsWith('d4/'));
    const f = fixture(tree, read);
    const tables = await derive([packOf('kv', Array.from({ length: 5 }, (_, d) => recognizer({ id: `t${d}`, path: `d${d}/*.json`, columns: [] })))], f);
    expect(tables.tables.map((t) => [t.inferred, t.unknown, t.complete])).toEqual([[100, 0, true], [100, 0, true], [100, 0, true], [100, 0, true], [0, 100, false]]);
    expect(tables.tables[4]!.files[0]).toEqual(unknown('d4/f000.json', 'over-read-limit'));
    expect(f.asked.length).toBe(400);
  });

  it('lists 1,000 rows across the member, tables in order, each table counting the rest of its rows', async () => {
    const members = (n: number, p: string) => `{${Array.from({ length: n }, (_, i) => `"${p}${String(i).padStart(4, '0')}": {}`).join(', ')}}\n`;
    const f = fixture({ 'a/x.json': members(600, 'a'), 'b/x.json': members(600, 'b'), 'c/x.json': members(1, 'c') }, ['a/x.json', 'b/x.json', 'c/x.json']);
    const tables = await derive([packOf('kv', ['a', 'b', 'c'].map((d) => recognizer({ id: d, path: `${d}/x.json`, columns: [] })))], f);
    expect(tables.tables.map((t) => [t.rows.length, t.rowsNotListed, t.complete])).toEqual([[600, 0, true], [400, 200, true], [0, 1, true]]);
  });

  it('derives at most 16 tables, counting the further recognizers in tablesNotListed and never reading for them', async () => {
    const f = fixture({ 'src/x/get.json': GET }, ['src/x/get.json']);
    const ids = Array.from({ length: 17 }, (_, i) => `t${String(i).padStart(2, '0')}`);
    const packs = [packOf('a', ids.slice(0, 8).map((id) => recognizer({ id }))), packOf('b', ids.slice(8, 16).map((id) => recognizer({ id }))), packOf('c', [recognizer({ id: ids[16]! })])];
    const tables = await derive(packs, f);
    expect([tables.tables.length, tables.tablesNotListed, tables.tables.at(-1)!.recognizer, f.asked.length]).toEqual([16, 1, 't15', 16]);
  });

  it('selects from an injected pack set by its trait, the default pack first, and refuses an injected pack out of its grammar', () => {
    const traits = { serverEntry: true, cliEntry: false, libraryEntry: false };
    const kv = packOf('kv', [recognizer({})]);
    expect(selectShapePacks(traits, injectedPackSet([kv])).map((pack) => pack.id)).toEqual(['default', 'kv']);
    expect(selectShapePacks(traits).map((pack) => pack.id)).toEqual(['default', 'server']);
    expect(selectShapePacks({ ...traits, serverEntry: false }, injectedPackSet([kv])).map((pack) => pack.id)).toEqual(['default']);
    expect(() => injectedPackSet([{ ...kv, recognizers: [] }])).toThrow('injected shape pack 0: a shape pack of format polaris-dossier-shape-pack/3 declares one to 8 recognizers');
    expect([injectedPacksRefusal([kv]), injectedPacksRefusal({}), injectedPacksRefusal([null]), injectedPacksRefusal([kv, { ...kv, recognizers: undefined }])]).toEqual([
      undefined, 'an injected pack set is a list of shape packs', 'injected shape pack 0 is not a shape pack',
      'injected shape pack 1: a shape pack of format polaris-dossier-shape-pack/3 declares one to 8 recognizers']);
  });

  it('gives no member for a pack of format 3 that carries no recognizers, as a caller may hand one to the interpreter', async () => {
    const f = fixture({ 'src/x/get.json': GET }, []);
    const bare: ShapePack = { ...packOf('kv', []), recognizers: undefined };
    await expect(deriveReferenceTables([bare], { entries: f.entries, screen: V2, consented: null, read: f.read })).resolves.toBeUndefined();
  });

  it('leaves out a row whose key or cell holds a lone surrogate, which is not Unicode text, and keeps a paired one (code review 1)', async () => {
    const lone = '\ud800', pair = '\ud83d\ude00';
    const body = `{"A\\ud800": {"summary": "a"}, "B": {"summary": "b\\udfff"}, "C": {"summary": "c${pair}"}, "D": {"summary": "\\udc00\\ud800"}}\n`;
    const t = (await derive([packOf('kv', [recognizer({ columns: ['summary'] })])], fixture({ 'src/x/a.json': body }, ['src/x/a.json']))).tables[0]!;
    expect([t.valuesLeftOut, t.complete, t.rows.map((r) => [r.key, r.cells])]).toEqual([3, false, [['C', [`c${pair}`]]]]);
    expect(JSON.stringify(t)).not.toContain(lone);
  });

  // The review measured 15,360,460 bytes over a tree of this kind. This one, with the lone-surrogate test removed, listed 1,000 rows whose
  // rows and files took 15,289,600 bytes (measured 2026-11-30 at the repair's parent), past the 15,000,000-byte bound.
  it('keeps a tree of the review\'s kind, over the bound before the repair, far under it: every lone-surrogate row is left out (code review 1)', async () => {
    const CJK = '\u4e2d';
    const tree: Tree = {};
    for (let f = 0; f < 20; f++) {
      const rows = Array.from({ length: 60 }, (_, r) => {
        const v = (n: number) => '\\ud800'.repeat(n);
        const cells = Array.from({ length: 8 }, (_, c) => `"c${c}": "${v(254)}"`).join(', ');
        return `"${v(253)}${String.fromCharCode(0x41 + (r % 26))}${String(r).padStart(2, '0')}": {${cells}}`;
      });
      tree[`w/${CJK.repeat(489)}${String(f).padStart(2, '0')}.json`] = `{${rows.join(', ')}}\n`;
    }
    const columns = Array.from({ length: 8 }, (_, c) => `c${c}`);
    const tables = await derive([packOf('kv', [recognizer({ path: 'w/*.json', columns })])], fixture(tree, Object.keys(tree)));
    const t = tables.tables[0]!;
    expect([t.inferred, t.valuesLeftOut, t.rows.length]).toEqual([20, 1_200, 0]);
    expect(Buffer.byteLength(JSON.stringify({ rows: t.rows, files: t.files }))).toBeLessThan(100_000);
  });

  it('measures, by script, a worst-case member under the 15,000,000-byte bound of its rows and files (code review 1)', async () => {
    const CJK = (i: number) => String.fromCharCode(0x4e00 + i);
    const tree: Tree = {}, mayRead: string[] = [];
    // Table w: 1,000 rows of a 256-unit key and eight 256-unit cells, each unit three bytes, from eight files whose paths are 512 units.
    for (let f = 0; f < 8; f++) {
      const rows = Array.from({ length: 125 }, (_, r) => {
        const key = CJK(f).repeat(253) + String(r).padStart(3, '0');
        return `"${key}": {${Array.from({ length: 8 }, (_, c) => `"c${c}": "${CJK(100 + c).repeat(256)}"`).join(', ')}}`;
      });
      const p = `w/${CJK(200).repeat(504)}${f}.json`;
      expect(p.length).toBe(512);
      tree[p] = `{${rows.join(', ')}}\n`; mayRead.push(p);
    }
    // Every table's other files: paths too long to cite and made of control characters, so each is shown at its longest escaped form.
    const shown = (t: number, i: number) => `n${t}/${'\u0001'.repeat(600)}${i}.json`;
    for (let i = 0; i < 92; i++) tree[shown(0, i)] = '{}\n';
    for (let t = 1; t < 16; t++) for (let i = 0; i < 100; i++) tree[shown(t, i)] = '{}\n';
    const columns = Array.from({ length: 8 }, (_, c) => `c${c}`);
    const recognizers = [recognizer({ id: 'w', path: '*/*.json', columns })];
    for (let t = 1; t < 16; t++) recognizers.push(recognizer({ id: `n${t}`, path: `n${t}/*.json`, columns }));
    const tables = await derive([packOf('a', recognizers.slice(0, 8)), packOf('b', recognizers.slice(8))], fixture(tree, mayRead));
    expect(tables.tables.map((t) => t.files.length)).toEqual(Array.from({ length: 16 }, () => 100));
    expect([tables.tables[0]!.rows.length, tables.tables[0]!.valuesLeftOut]).toEqual([1_000, 0]);
    const bytes = Buffer.byteLength(JSON.stringify(tables.tables.map((t) => ({ rows: t.rows, files: t.files }))));
    expect(bytes).toBeGreaterThan(13_000_000);
    expect(bytes).toBeLessThan(15_000_000);
  });

  it('refuses an alias with no anchor anywhere, read member or not, in a block value, a flow item and a key (code review 3)', () => {
    const y = { format: 'yaml' as const, rows: ['R'], columns: [] };
    expect(['R:\n  k: {}\nz: *q\n', 'R:\n  k: {}\nz: [1, *q]\n', 'R:\n  k: {}\nz:\n  *q : 1\n', 'R:\n  k: {}\n'].map((text) => recognizeRows(text, y)))
      .toEqual([...Array.from({ length: 3 }, () => ({ ok: false, parseFault: 'beyond-reader' })), { ok: true, rows: [{ key: 'k', cells: [], lines: { first: 2, last: 2 } }] }]);
  });

  it('reads a list element\'s step as # for the duplicate test, as the text states (code review 4)', () => {
    const body = '[{"a": {}, "a": {}}]';
    expect([recognizeRows(body, { format: 'json', rows: ['#'], columns: [] }), recognizeRows(body, { format: 'json', rows: ['x'], columns: [] })])
      .toEqual([{ ok: false, parseFault: 'duplicate-key' }, { ok: false, parseFault: 'field-type' }]);
  });

  it('gives syntax for an empty or white-space YAML body and field-type for one of comments alone; an empty TOML body is a table (code review 5)', () => {
    const y = { format: 'yaml' as const, rows: [], columns: [] };
    expect(['', '\n', ' \t\n', '# c\n'].map((text) => recognizeRows(text, y)))
      .toEqual([{ ok: false, parseFault: 'syntax' }, { ok: false, parseFault: 'syntax' }, { ok: false, parseFault: 'syntax' }, { ok: false, parseFault: 'field-type' }]);
    expect(recognizeRows('', { format: 'toml', rows: [], columns: [] })).toEqual({ ok: true, rows: [] });
    expect(recognizeRows('', { format: 'json', rows: [], columns: [] })).toEqual({ ok: false, parseFault: 'syntax' });
  });

  it('gives the Unknown form where the pinned tree could not be listed', () => {
    expect(referenceTablesUnknown('tree-list-refused')).toEqual({ format: 'polaris-dossier-reference-tables/1', state: 'unknown', why: 'the pinned tree could not be listed (tree-list-refused)' });
  });
});

describe('shape pack format 3', () => {
  const good = (): Record<string, unknown> => JSON.parse(JSON.stringify(packOf('kv', [recognizer({})])));
  const mutate = (edit: (doc: Record<string, unknown>) => void): string | undefined => { const doc = good(); edit(doc); return shapePackRefusal(doc); };
  const rec = (edit: (r: Record<string, unknown>) => void) => mutate((doc) => edit((doc['recognizers'] as Record<string, unknown>[])[0]!));
  it('encodes a pack of format 3 with its recognizers last, and composes its page plan as format 2 does', () => {
    const pack = packOf('kv', [recognizer({})]);
    const encoded = JSON.parse(encodeShapePack(pack)) as Record<string, unknown>;
    expect(Object.keys(encoded)).toEqual(['format', 'id', 'version', 'selectedBy', 'dimensions', 'pagePlan', 'recognizers']);
    expect(encoded['recognizers']).toEqual([{ id: 'table', path: 'src/x/*.json', format: 'json', rows: [], key: 'name', columns: ['summary', 'group', 'since'] }]);
    expect(shapePackRefusal(encoded)).toBeUndefined();
    expect(composePagePlan([DEFAULT_PACK, pack]).map((entry) => entry.id)).toEqual(['reference-page']);
  });

  it('accepts a pack of format 3 and refuses one out of its grammar', () => {
    expect(shapePackRefusal(good())).toBeUndefined();
    expect(mutate((doc) => { delete doc['recognizers']; })).toBe('a shape pack of format polaris-dossier-shape-pack/3 has exactly the members format, id, version, selectedBy, dimensions, pagePlan, recognizers, in that order');
    expect(mutate((doc) => { doc['recognizers'] = []; })).toBe('a shape pack of format polaris-dossier-shape-pack/3 declares one to 8 recognizers');
    expect(mutate((doc) => { doc['recognizers'] = Array.from({ length: 9 }, (_, i) => recognizer({ id: `t${i}` })); })).toBe('a shape pack of format polaris-dossier-shape-pack/3 declares one to 8 recognizers');
    expect(rec((r) => { const { path: p, ...rest } = r; for (const k of Object.keys(r)) delete r[k]; Object.assign(r, rest, { path: p }); })).toBe('recognizer 0 has exactly the members id, path, format, rows, key, columns, in that order');
    expect(rec((r) => { r['format'] = 'xml'; })).toBe('recognizer 0\'s format is one of json, toml, yaml');
    for (const p of ['src/../x.json', 'src/**.json', 'src/*x*.json', '', 'src//x.json', './x.json', 'src/\u0001.json']) {
      expect(rec((r) => { r['path'] = p; }), p).toBe('recognizer 0\'s path is a path pattern: segments joined by "/", none empty, "." or "..", each holding at most one "*"');
    }
    expect(rec((r) => { r['columns'] = ['a', 'a']; })).toBe('recognizer 0\'s columns is a list of at most 8 distinct member names');
    expect(rec((r) => { r['columns'] = ['']; })).toBe('recognizer 0\'s columns is a list of at most 8 distinct member names');
    expect(rec((r) => { r['rows'] = ['x'.repeat(257)]; })).toBe('recognizer 0\'s rows is a list of at most 8 member names');
    expect(rec((r) => { r['key'] = 'Name'; })).toBe('recognizer 0\'s key is 1 to 64 lower-case letters, digits and hyphens, starting with a letter');
    expect(rec((r) => { r['key'] = 'k'.repeat(65); })).toBe('recognizer 0\'s key is 1 to 64 lower-case letters, digits and hyphens, starting with a letter');
    expect(rec((r) => { r['id'] = 'i'.repeat(65); })).toBe('recognizer 0\'s id is a unique identity of 1 to 64 lower-case letters, digits and hyphens');
    expect([rec((r) => { r['id'] = 'i'.repeat(64); r['key'] = 'k'.repeat(64); }), rec((r) => { r['columns'] = []; })]).toEqual([undefined, undefined]);
    expect(mutate((doc) => { doc['recognizers'] = [recognizer({}), recognizer({})]; })).toBe('recognizer 1\'s id is a unique identity of 1 to 64 lower-case letters, digits and hyphens');
  });
});
