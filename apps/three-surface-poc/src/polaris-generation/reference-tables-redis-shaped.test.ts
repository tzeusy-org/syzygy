import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { openPinnedObjectReader } from '@syzygy/polaris-dossier/git-object-reader';
import { deriveReferenceTables, type DerivedReferenceTables } from '@syzygy/polaris-dossier/reference-tables';
import { buildDossierScreen } from '@syzygy/polaris-dossier/screen';
import { shapePackRefusal, type ShapePack } from '@syzygy/polaris-dossier/shape-packs';
import { rmSync } from 'node:fs';

import { buildRedisShapedFixture } from './redis-shaped-fixture.js';

// syzygy-3efd.45 (REQ-polaris-generation-034 version 2.72), acceptance 1: the synthetic key-value server's command files give the
// expected table through a pack file alone. The pack is `reference-table-pack.fixture.json`, validated as any pack is; the tree is the
// Redis-shaped synthetic fixture with its command files, one real git commit read through the pinned object reader at the manifest
// bound; the screen is the committed declared-source policy 2.0.0. Every expected value below was written by hand from the fixture's
// command list and file layout (four-space JSON, the command's object from line 2 to line 8), never from the interpreter.

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../../..');
const POLICY = new Uint8Array(readFileSync(join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json')));

let scratch = '', tables: DerivedReferenceTables | undefined, pack: ShapePack, without: DerivedReferenceTables | undefined;
beforeAll(async () => {
  scratch = tempDir('syzygy-reference-tables-');
  const run = async (commandFiles: boolean): Promise<DerivedReferenceTables | undefined> => {
    const dir = join(scratch, commandFiles ? 'with' : 'without');
    const fixture = buildRedisShapedFixture(dir, { commandFiles });
    const reader = openPinnedObjectReader({ gitDir: join(dir, '.git'), revision: fixture.commit, maxObjectBytes: 1_048_576 });
    const load = buildDossierScreen(POLICY, true, { repository: 'repository:synthetic-kv', commit: fixture.commit }, 'public');
    if (!load.ok) throw new Error(load.why);
    return deriveReferenceTables([pack], { entries: await reader.listTree(), screen: load.screen, consented: null, read: async (path) => (await reader.readBlobs([path]))[0]! });
  };
  const text = readFileSync(join(HERE, 'reference-table-pack.fixture.json'), 'utf8');
  const parsed: unknown = JSON.parse(text);
  const refusal = shapePackRefusal(parsed);
  if (refusal !== undefined) throw new Error(`the fixture pack is refused: ${refusal}`);
  pack = parsed as ShapePack;
  tables = await run(true);
  without = await run(false);
}, 120_000);
afterAll(() => { if (scratch !== '') rmSync(scratch, { recursive: true, force: true }); });

const row = (key: string, summary: string, group: string, since: string) =>
  ({ key, cells: [summary, group, since], path: `src/commands/${key.toLowerCase()}.json`, lines: [2, 8] });
const file = (name: string) => ({ path: `src/commands/${name}.json`, epistemic: 'inferred', unknownReason: null, parseFault: null, facts: 1, valuesLeftOut: 0 });

describe('declarative recognizers over the synthetic key-value server (syzygy-3efd.45)', () => {
  it('reads the command files into the table the pack declares, every command once, in key order', () => {
    expect(tables?.format).toBe('polaris-dossier-reference-tables/1');
    expect(tables?.tables).toEqual([{
      pack: 'command-files@1', recognizer: 'commands', path: 'src/commands/*.json', format: 'json', label: 'inferred', key: 'command',
      columns: ['summary', 'group', 'since'],
      candidates: 6, secretPathsLeftOut: 0, setApart: 0, inferred: 6, unknown: 0, valuesLeftOut: 0, complete: true,
      files: [file('del'), file('get'), file('lpush'), file('set'), file('xadd'), file('zadd')], filesNotListed: 0,
      rows: [
        row('DEL', 'SYNTHETIC summary of the DEL command.', 'generic', '1.0.0'),
        row('GET', 'SYNTHETIC summary of the GET command.', 'string', '1.0.0'),
        row('LPUSH', 'SYNTHETIC summary of the LPUSH command.', 'list', '1.0.0'),
        row('SET', 'SYNTHETIC summary of the SET command.', 'string', '1.0.0'),
        row('XADD', 'SYNTHETIC summary of the XADD command.', 'stream', '5.0.0'),
        row('ZADD', 'SYNTHETIC summary of the ZADD command.', 'sorted-set', '1.2.0'),
      ],
      rowsNotListed: 0,
    }]);
  });

  it('reads no member the pack does not name: the arity and function of each command appear nowhere', () => {
    const text = JSON.stringify(tables);
    expect(text).not.toContain('Command"');
    expect(text).not.toContain('-2');
  });

  it('gives a complete table with no row where no file matches, never a failed one', () => {
    expect(without?.tables.map((t) => [t.candidates, t.rows.length, t.complete])).toEqual([[0, 0, true]]);
  });

  it('holds no rule naming a repository, a path or a field in the interpreter', () => {
    const source = readFileSync(join(ROOT, 'packages/polaris-dossier/src/reference-tables.ts'), 'utf8').toLowerCase();
    for (const word of ['redis', 'command', 'summary', 'group', 'since', 'src/']) expect(source.includes(word), word).toBe(false);
  });
});
