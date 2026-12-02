import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { deriveAtlas, type Atlas, type AtlasImports, type AtlasInputs } from './atlas.js';
import type { ManifestFacts } from './manifest-facts.js';
import { importEdgesOfRecord } from './render.js';
import type { SalienceStructure } from './salience.js';
import type { SizeEntry, SizeMap } from './size-coverage.js';

// syzygy-3efd.48 (REQ-polaris-generation-034 version 2.73): rules atlas-trigger and atlas-cards version 1. Inputs are built here; every
// expected count, condition, page and card is a literal taken from the specification's scenarios or computed by hand before the code ran.

const WORDS = 'atlas: the size tier is atlas or at least atlas; or more than 300 top-level units; or more than 300 manifest units';
const blob = (path: string, mode = '100644'): SizeEntry => ({ path, mode, id: '0'.repeat(40) });
const sizeMapOf = (tier: 'whole' | 'partitioned' | 'ranked' | 'atlas' | null, units: number, floor = false): SizeMap => ({
  format: 'polaris-dossier-size-map/1', state: 'derived', rules: [], label: 'inferred', visibility: tier === null ? 'private' : 'public', tierBounds: '',
  files: 0, setApart: { vendored: 0, generated: 0, links: 0, submodules: 0 }, total: { bytes: null, state: 'unknown' },
  bands: { 'deep-read': { files: 0, bytes: 0, state: 'complete' }, 'derived-only': { files: 0, bytes: 0, state: 'complete' }, withheld: { files: 0, bytes: 0, state: 'complete' } },
  tier: { tier, floor, units }, partBound: 1000000, parts: [], partsNotListed: 0,
});
const structureOf = (dirs: readonly string[], unitsNotListed = 0): SalienceStructure => ({
  state: 'derived', facts: dirs.map((path) => ({ fact: 'top-level-unit' as const, path, count: 1, epistemic: 'observed' as const })), unitsNotListed,
});
/** A manifest member listing one `package` fact per given path, named as given, in path order. */
const manifestOf = (named: readonly (readonly [string, string])[], rule = 'npm-package-manifest'): ManifestFacts => ({
  state: 'derived',
  facts: named.map(([path, name], i) => ({ id: `_manifest-${i + 1}`, fact: 'package', rule, ruleVersion: 1, path, lines: [1, 1], name, epistemic: 'inferred' })),
} as unknown as ManifestFacts);
const NO_IMPORTS: AtlasImports = { state: 'unknown' };
const pad = (n: number): string => String(n).padStart(3, '0');

/** The three-hundred-and-twenty-package scenario: `libs/p001` to `libs/p320`, each a `package.json` and `src/index.ts`; the npm recognizer
 * reads the first 250 in path order, so the member lists those 250 names alone. */
const LIBS = Array.from({ length: 320 }, (_, i) => `libs/p${pad(i + 1)}`);
const LIBS_TREE = LIBS.flatMap((dir) => [blob(`${dir}/package.json`), blob(`${dir}/src/index.ts`)]);
const LIBS_NAMES = manifestOf(LIBS.slice(0, 250).map((dir) => [`${dir}/package.json`, dir.slice(5)] as const));
const inputs = (over: Partial<AtlasInputs> = {}): AtlasInputs => ({
  sizeMap: sizeMapOf('partitioned', 1), structure: structureOf(['libs']), entries: LIBS_TREE,
  screen: { screenPath: () => undefined, isSecretPath: () => false },
  inspected: ['libs/p001/src/index.ts'], manifest: LIBS_NAMES, imports: NO_IMPORTS, ...over,
});
const derived = (atlas: Atlas) => {
  if (atlas.state !== 'derived') throw new Error(`expected a derived atlas, got ${atlas.state}`);
  return atlas;
};

describe('Scenario: Three hundred and twenty packages take atlas pages, each on exactly one page', () => {
  const atlas = derived(deriveAtlas(inputs()));

  it('holds by the manifest condition alone and counts every unit', () => {
    expect(atlas.trigger).toEqual({ words: WORDS, conditions: { tier: 'false', units: 'false', manifest: 'holds' } });
    expect(atlas.counts).toEqual({ units: 320, leftOut: 0, readInDepth: 1, cards: 319, namesUnknown: 70, namesWithheld: 0 });
    expect(atlas.split).toBe('derived');
  });

  it('shows the names a listed fact declares and Unknown past the 250 files read', () => {
    expect(atlas.cards[0]).toEqual({ id: '_atlas-1', domain: 'libs/', page: 'atlas/1-1.html', path: 'libs/p002/package.json', rule: 'npm-package-manifest', name: 'p002', nameState: 'declared', dependents: null });
    expect(atlas.cards[248]).toMatchObject({ path: 'libs/p250/package.json', name: 'p250', nameState: 'declared' });
    expect(atlas.cards[249]).toMatchObject({ path: 'libs/p251/package.json', name: null, nameState: 'unknown' });
  });

  it('pages one domain 50 to a page, every card on exactly one page', () => {
    const pages = ['atlas/1-1.html', 'atlas/1-2.html', 'atlas/1-3.html', 'atlas/1-4.html', 'atlas/1-5.html', 'atlas/1-6.html', 'atlas/1-7.html'];
    expect(atlas.domains).toEqual([{ domain: 'libs/', cards: 319, cardsNotListed: 0, pages }]);
    expect(atlas.pages).toEqual(['atlas/index.html', ...pages]);
    expect(pages.map((page) => atlas.cards.filter((c) => c.page === page).length)).toEqual([50, 50, 50, 50, 50, 50, 19]);
    expect(new Set(atlas.cards.map((c) => c.path)).size).toBe(319);
    expect(atlas.cards.some((c) => c.path === 'libs/p001/package.json')).toBe(false);
    expect(atlas.readInDepth).toEqual([{ path: 'libs/p001/package.json', rule: 'npm-package-manifest', name: 'p001', nameState: 'declared' }]);
    expect(atlas.cardsNotListed).toBe(0);
    expect(atlas.readInDepthNotListed).toBe(0);
  });

  it('holds no size in any field: no member named for one, and no figure but counts', () => {
    expect(JSON.stringify(atlas)).not.toMatch(/"(?:bytes|size|sizes|files)":/u);
  });
});

describe('rule atlas-trigger version 1', () => {
  const small = [blob('package.json'), blob('a/package.json'), blob('b/Cargo.toml')];

  it('holds by the tier alone (Scenario: The atlas tier alone triggers atlas pages)', () => {
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 10), entries: [...small, blob('c/go.mod')], structure: structureOf(['a', 'b', 'c']), inspected: [], manifest: manifestOf([]) })));
    expect(atlas.trigger.conditions).toEqual({ tier: 'holds', units: 'false', manifest: 'false' });
    expect(atlas.counts.cards).toBe(4);
  });

  it('holds by an at-least-atlas floor', () => {
    expect(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 10, true), entries: small })).state).toBe('derived');
  });

  it('is not triggered where every condition is false (Scenario: A small tree takes no atlas)', () => {
    expect(deriveAtlas(inputs({ sizeMap: sizeMapOf('whole', 5), entries: small }))).toEqual({
      format: 'polaris-dossier-atlas/1', state: 'not-triggered',
      rules: [{ rule: 'atlas-trigger', ruleVersion: 1 }, { rule: 'atlas-cards', ruleVersion: 1 }],
      trigger: { words: WORDS, conditions: { tier: 'false', units: 'false', manifest: 'false' } },
    });
  });

  it('holds at 301 manifest units and is false at 300', () => {
    const tree = (n: number) => Array.from({ length: n }, (_, i) => blob(`d${i}/package.json`));
    expect(deriveAtlas(inputs({ sizeMap: sizeMapOf('whole', 5), entries: tree(301) })).state).toBe('derived');
    expect(deriveAtlas(inputs({ sizeMap: sizeMapOf('whole', 5), entries: tree(300) })).state).toBe('not-triggered');
  });

  it('holds at 301 top-level units and is false at 300', () => {
    expect(derived(deriveAtlas(inputs({ sizeMap: sizeMapOf(null, 301), entries: small }))).trigger.conditions).toEqual({ tier: 'undecided', units: 'holds', manifest: 'false' });
    expect(deriveAtlas(inputs({ sizeMap: sizeMapOf('ranked', 300), entries: small })).state).toBe('not-triggered');
  });

  it('is Unknown, never false, in a private repository below both counts (Scenario: A private repository\'s atlas rests on its counts)', () => {
    const atlas = deriveAtlas(inputs({ sizeMap: sizeMapOf(null, 20), entries: small }));
    expect(atlas).toMatchObject({ state: 'unknown', why: 'the tier condition is undecided (the size tier is Unknown)' });
    expect(atlas.state === 'unknown' && atlas.trigger?.conditions).toEqual({ tier: 'undecided', units: 'false', manifest: 'false' });
  });

  it('carries a private repository past 300 manifest units on its count alone', () => {
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf(null, 1) })));
    expect(atlas.trigger.conditions).toEqual({ tier: 'undecided', units: 'false', manifest: 'holds' });
    expect(atlas.counts.cards).toBe(319);
  });

  it('is Unknown where a tier below atlas is a floor', () => {
    expect(deriveAtlas(inputs({ sizeMap: sizeMapOf('whole', 5, true), entries: small }))).toMatchObject({ state: 'unknown', why: 'the tier condition is undecided (the size tier is a floor, at least whole)' });
  });

  it('is Unknown where the size map is Unknown and the tree cannot be listed', () => {
    const atlas = deriveAtlas(inputs({ sizeMap: { format: 'polaris-dossier-size-map/1', state: 'unknown', why: 'w' }, entries: null }));
    expect(atlas).toMatchObject({
      state: 'unknown',
      why: 'the tier condition is undecided (the size map is Unknown: w); the unit condition is undecided (the size map is Unknown); the manifest condition is undecided (the pinned tree could not be listed)',
      trigger: { words: WORDS, conditions: { tier: 'undecided', units: 'undecided', manifest: 'undecided' } },
    });
  });

  it('is Unknown, never derived, where the tier holds and the tree cannot be listed (mutation round 1)', () => {
    expect(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 1), entries: null }))).toMatchObject({
      state: 'unknown', why: 'the pinned tree could not be listed, so no manifest unit can be found',
      trigger: { words: WORDS, conditions: { tier: 'holds', units: 'false', manifest: 'undecided' } },
    });
  });

  it('counts a unit a secret detector hides (Scenario: Units a secret detector hides still count toward the trigger)', () => {
    const entries = [...Array.from({ length: 295 }, (_, i) => blob(`d${i}/package.json`)), ...Array.from({ length: 10 }, (_, i) => blob(`s${i}/package.json`))];
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('whole', 5), entries, structure: structureOf([]), inspected: [], screen: { screenPath: () => undefined, isSecretPath: (p) => /^s\d/u.test(p) } })));
    expect(atlas.counts).toMatchObject({ units: 305, leftOut: 10, cards: 295 });
  });

  it('counts no candidate that its rule sets apart, nor a non-candidate', () => {
    const entries = [blob('package.json'), blob('vendor/x/package.json'), blob('dist/package.json'), blob('README.md'), blob('a/package.json', '160000')];
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 1), entries, inspected: [] })));
    expect(atlas.counts.units).toBe(1);
  });
});

describe('rule atlas-cards version 1', () => {
  it('withholds a name a detector matches as a path (Scenario: A name a secret detector matches as a path is withheld)', () => {
    const atlas = derived(deriveAtlas(inputs({ screen: { screenPath: () => undefined, isSecretPath: (p) => p === 'p002' } })));
    expect(atlas.cards[0]).toMatchObject({ path: 'libs/p002/package.json', name: null, nameState: 'withheld' });
    expect(atlas.counts.namesWithheld).toBe(1);
    expect(JSON.stringify(atlas)).not.toContain('"p002"');
  });

  it('never makes a secret-matching top-level directory a domain (Scenario: A secret-matching top-level directory is never a domain)', () => {
    const entries = [...LIBS_TREE, blob('hush/a/package.json'), blob('hush/b/package.json'), blob('hush/c/package.json')];
    const atlas = derived(deriveAtlas(inputs({ entries, screen: { screenPath: () => undefined, isSecretPath: (p) => p === 'hush' } })));
    expect(atlas.counts).toMatchObject({ units: 323, leftOut: 3, cards: 319 });
    expect(JSON.stringify(atlas)).not.toContain('hush');
  });

  it('counts dependents as a floor from the listed edges, Unknown for a non-npm unit (Scenario: Dependents are a floor, or Unknown, never zero)', () => {
    const imports: AtlasImports = { state: 'derived', scanned: 640, edges: [
      { from: 'libs/p002/package.json', to: 'libs/p004/package.json' },
      { from: 'libs/p003/package.json', to: 'libs/p004/package.json' },
      { from: 'libs/p004/package.json', to: 'libs/p004/package.json' },
    ] };
    const atlas = derived(deriveAtlas(inputs({ imports, entries: [...LIBS_TREE, blob('tools/cli/Cargo.toml')], structure: structureOf(['libs', 'tools']) })));
    const card = (path: string) => atlas.cards.find((c) => c.path === path)!;
    expect(card('libs/p004/package.json').dependents).toBe(2);
    expect(card('libs/p005/package.json').dependents).toBe(0);
    expect(card('tools/cli/Cargo.toml')).toMatchObject({ domain: 'tools/', dependents: null });
  });

  it('gives every dependents count as Unknown where no import was read', () => {
    for (const imports of [NO_IMPORTS, { state: 'derived', scanned: 0, edges: [] } as AtlasImports]) {
      expect(derived(deriveAtlas(inputs({ imports }))).cards.every((c) => c.dependents === null)).toBe(true);
    }
  });

  it('cards every unit with the split Unknown and readInDepth null (Scenario: With no discovery account every unit is carded)', () => {
    const atlas = derived(deriveAtlas(inputs({ inspected: null })));
    expect(atlas.split).toBe('unknown');
    expect(atlas.counts).toMatchObject({ units: 320, readInDepth: null, cards: 320 });
    expect(atlas.cards[0]!.path).toBe('libs/p001/package.json');
    expect(atlas.readInDepth).toEqual([]);
  });

  it('gives a deep-read file to the nearest unit only, and to each unit sharing its directory', () => {
    const entries = [blob('package.json'), blob('a/package.json'), blob('a/pyproject.toml'), blob('a/x.ts'), blob('b/y.ts')];
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 2), entries, structure: structureOf(['a', 'b']), inspected: ['a/x.ts'], manifest: manifestOf([]) })));
    expect(atlas.readInDepth.map((u) => u.path)).toEqual(['a/package.json', 'a/pyproject.toml']);
    expect(atlas.cards.map((c) => c.path)).toEqual(['package.json']);
  });

  it('reads no withheld or vendored path as deep-read', () => {
    const entries = [blob('a/package.json'), blob('a/x.ts'), blob('b/package.json'), blob('b/vendor/y.ts')];
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 2), entries, structure: structureOf(['a', 'b']), inspected: ['a/x.ts', 'b/vendor/y.ts'],
      screen: { screenPath: (p) => (p === 'a/x.ts' ? 'denied-path' : undefined), isSecretPath: () => false }, manifest: manifestOf([]) })));
    expect(atlas.counts.readInDepth).toBe(0);
  });

  it('orders domains root, listed directories, then those not listed (Scenario: Domains follow the derived structure\'s listing)', () => {
    const entries = [blob('package.json'), blob('apps/web/package.json'), blob('zz/package.json')];
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 3), entries, structure: structureOf(['apps'], 1), inspected: [], manifest: manifestOf([]) })));
    expect(atlas.domains.map((d) => d.domain)).toEqual(['Repository root', 'apps/', 'Top-level directories not listed']);
    expect(atlas.cards.map((c) => [c.id, c.domain, c.page])).toEqual([['_atlas-1', 'Repository root', 'atlas/1-1.html'], ['_atlas-2', 'apps/', 'atlas/2-1.html'], ['_atlas-3', 'Top-level directories not listed', 'atlas/3-1.html']]);
  });

  it('lists 2000 cards and keeps a domain the bound empties (Scenario: Past two thousand cards the rest are counted)', () => {
    const entries = [...Array.from({ length: 2100 }, (_, i) => blob(`libs/q${String(i).padStart(4, '0')}/package.json`)), ...Array.from({ length: 5 }, (_, i) => blob(`tools/t${i}/package.json`))];
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 2), entries, structure: structureOf(['libs', 'tools']), inspected: [], manifest: manifestOf([]) })));
    expect(atlas.cards).toHaveLength(2000);
    expect(atlas.cardsNotListed).toBe(105);
    expect(atlas.counts.cards).toBe(2105);
    expect(atlas.domains.map((d) => [d.domain, d.cards, d.cardsNotListed, d.pages.length])).toEqual([['libs/', 2100, 100, 40], ['tools/', 5, 5, 0]]);
    expect(atlas.pages).toHaveLength(41);
  });

  it('lists at most 2000 units read in depth and counts the rest', () => {
    const entries = Array.from({ length: 2003 }, (_, i) => [blob(`d${i}/package.json`), blob(`d${i}/x.ts`)]).flat();
    const atlas = derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 1), entries, structure: structureOf([]), inspected: entries.filter((e) => e.path.endsWith('x.ts')).map((e) => e.path), manifest: manifestOf([]) })));
    expect(atlas.readInDepth).toHaveLength(2000);
    expect(atlas.readInDepthNotListed).toBe(3);
    expect(atlas.counts.readInDepth).toBe(2003);
  });

  it('returns the Unknown form, never throws, where the computation fails', () => {
    const atlas = deriveAtlas(inputs({ screen: { screenPath: () => undefined, isSecretPath: () => { throw new RangeError('x'); } } }));
    expect(atlas).toEqual({ format: 'polaris-dossier-atlas/1', state: 'unknown', rules: [{ rule: 'atlas-trigger', ruleVersion: 1 }, { rule: 'atlas-cards', ruleVersion: 1 }], trigger: null, why: 'the atlas could not be computed (RangeError)' });
  });
});

describe('the stored import edges an atlas card counts its dependents from', () => {
  const TREE = new Set(['a/package.json', 'b/package.json', 'c/package.json']);
  const EDGE = { from: 'a/package.json', to: 'b/package.json', statements: 2 };
  const member = { format: 'polaris-dossier-import-facts/1', state: 'derived', scanned: 3, edges: [EDGE] };
  const setup = () => {
    const run = tempDir('dossier-atlas-edges-');
    const write = (record: unknown): void => { fs.mkdirSync(path.join(run, 'checks'), { recursive: true }); fs.writeFileSync(path.join(run, 'checks', 'rev-0.json'), JSON.stringify(record)); };
    return { run, write };
  };

  it('reads the listed edges and scanned of the revision\'s record, and Unknown from anything else', () => {
    const { run, write } = setup();
    expect(importEdgesOfRecord(run, 0, TREE)).toEqual({ state: 'unknown' });
    write({ format: 'polaris-dossier-check/1', revision: 1, importFacts: member });
    expect(importEdgesOfRecord(run, 0, TREE)).toEqual({ state: 'unknown' });
    write({ format: 'polaris-dossier-check/1', revision: 0, importFacts: member });
    expect(importEdgesOfRecord(run, 0, TREE)).toEqual({ state: 'derived', scanned: 3, edges: [{ from: 'a/package.json', to: 'b/package.json' }] });
    expect(importEdgesOfRecord(run, 0, null)).toEqual({ state: 'derived', scanned: 3, edges: [{ from: 'a/package.json', to: 'b/package.json' }] });
    write({ format: 'polaris-dossier-check/1', revision: 0, importFacts: { ...member, edges: [{ from: 'package.json', to: 'c/package.json', statements: 1 }] } });
    expect(importEdgesOfRecord(run, 0, new Set(['package.json', 'c/package.json']))).toMatchObject({ state: 'derived' });
    for (const edit of [{ state: 'unknown' }, { scanned: -1 }, { scanned: 1.5 }, { scanned: '3' }, { edges: 'x' }, { edges: [null] }]) {
      write({ format: 'polaris-dossier-check/1', revision: 0, importFacts: { ...member, ...edit } });
      expect(importEdgesOfRecord(run, 0, TREE), JSON.stringify(edit)).toEqual({ state: 'unknown' });
    }
  });

  it('refuses the whole member for any edge out of its closed form (R48 code review, note 3)', () => {
    const { run, write } = setup();
    const refused: Record<string, unknown>[] = [
      { ...EDGE, to: 4 }, { ...EDGE, from: null },
      { from: EDGE.from, to: EDGE.to }, { ...EDGE, extra: 1 },
      { ...EDGE, statements: 0 }, { ...EDGE, statements: 1.5 }, { ...EDGE, statements: '2' },
      { ...EDGE, to: 'b/src/index.ts' }, { ...EDGE, from: 'a/package.jsonx' }, { ...EDGE, to: 'b/notpackage.json' },
      { ...EDGE, to: 'd/package.json' }, { ...EDGE, to: 'a/package.json' },
    ];
    for (const edge of refused) {
      write({ format: 'polaris-dossier-check/1', revision: 0, importFacts: { ...member, edges: [{ from: 'c/package.json', to: 'b/package.json', statements: 1 }, edge] } });
      expect(importEdgesOfRecord(run, 0, TREE), JSON.stringify(edge)).toEqual({ state: 'unknown' });
    }
    write({ format: 'polaris-dossier-check/1', revision: 0, importFacts: { ...member, edges: [EDGE, { ...EDGE, statements: 5 }] } });
    expect(importEdgesOfRecord(run, 0, TREE)).toEqual({ state: 'unknown' });
  });
});

describe('rules atlas-trigger and atlas-cards version 1, mutation round 1', () => {
  const atlasOf = (entries: readonly SizeEntry[], over: Partial<AtlasInputs> = {}) =>
    derived(deriveAtlas(inputs({ sizeMap: sizeMapOf('atlas', 1), entries, structure: structureOf([]), inspected: [], manifest: manifestOf([]), ...over })));

  it('counts the four package recognizers alone, never a workflow', () => {
    expect(atlasOf([blob('package.json'), blob('Cargo.toml'), blob('pyproject.toml'), blob('go.mod'), blob('.github/workflows/ci.yml')]).counts.units).toBe(4);
  });

  it('leaves out a secret-matching candidate under a set-apart directory, and counts it, before setting it apart', () => {
    const atlas = atlasOf([blob('package.json'), blob('vendor/hush/package.json')], { screen: { screenPath: () => undefined, isSecretPath: (p) => p === 'vendor/hush' } });
    expect(atlas.counts).toMatchObject({ units: 2, leftOut: 1, cards: 1 });
  });

  it('orders units by path whatever the listing order', () => {
    expect(atlasOf([blob('c/package.json'), blob('a/package.json'), blob('b/package.json')]).cards.map((c) => c.path)).toEqual(['a/package.json', 'b/package.json', 'c/package.json']);
  });

  it('gives a deep-read file at the root to the root unit', () => {
    const atlas = atlasOf([blob('package.json'), blob('x.ts'), blob('a/package.json')], { inspected: ['x.ts'] });
    expect(atlas.readInDepth.map((u) => u.path)).toEqual(['package.json']);
    expect(atlas.cards.map((c) => c.path)).toEqual(['a/package.json']);
  });

  it('names a unit by its first package or module fact of the same rule and path, never another fact or rule', () => {
    const fact = (id: number, fact: string, rule: string, path: string, name: string) => ({ id: `_manifest-${id}`, fact, rule, ruleVersion: 1, path, lines: [1, 1], name, epistemic: 'inferred' });
    const manifest = { state: 'derived', facts: [
      fact(1, 'dependency', 'npm-package-manifest', 'a/package.json', 'left-pad'),
      fact(2, 'package', 'npm-package-manifest', 'a/package.json', 'first'),
      fact(3, 'package', 'npm-package-manifest', 'a/package.json', 'second'),
      fact(4, 'package', 'npm-package-manifest', 'b/Cargo.toml', 'wrong-rule'),
      fact(5, 'package', 'cargo-manifest', 'b/Cargo.toml', 'crate'),
      fact(6, 'module', 'go-module-manifest', 'c/go.mod', 'example.com/c'),
    ] } as unknown as ManifestFacts;
    const atlas = atlasOf([blob('a/package.json'), blob('b/Cargo.toml'), blob('c/go.mod'), blob('d/package.json')], { manifest });
    expect(atlas.cards.map((c) => [c.path, c.name, c.nameState])).toEqual([
      ['a/package.json', 'first', 'declared'], ['b/Cargo.toml', 'crate', 'declared'], ['c/go.mod', 'example.com/c', 'declared'], ['d/package.json', null, 'unknown']]);
  });
});
