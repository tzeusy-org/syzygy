import { describe, expect, it } from 'vitest';
import { deriveSizeMap, sizedPaths, type SizeEntry, type SizeMapInputs, type SizeScreen } from './size-coverage.js';
import type { SalienceStructure } from './salience.js';

// syzygy-3efd.47 (REQ-polaris-generation-034 version 2.70): size and coverage. Inputs are built here; every expected tier, band, part and
// figure is a literal taken from the specification's scenarios or computed by hand before the code ran.

const structureOf = (units: number, unitsNotListed = 0): SalienceStructure => ({
  state: 'derived',
  facts: Array.from({ length: units }, (_, i) => ({ fact: 'top-level-unit' as const, path: `u${i}`, count: 1, epistemic: 'observed' as const })),
  unitsNotListed,
});
const blob = (path: string, mode = '100644'): SizeEntry => ({ path, mode, id: `${path.length.toString(16).padStart(2, '0')}${'0'.repeat(38)}` });
const screenOf = (excluded: readonly string[], visibility: 'public' | 'private' = 'public', secret: readonly string[] = []): SizeScreen => ({
  screenPath: (path) => (excluded.includes(path) ? 'denied-path' : undefined),
  isSecretPath: (path) => secret.includes(path),
  visibility,
});
const inputs = (over: Partial<SizeMapInputs> & Pick<SizeMapInputs, 'entries' | 'sizes'>): SizeMapInputs => ({
  structure: structureOf(1), screen: screenOf([]), inspected: [], ...over,
});
const derived = (map: ReturnType<typeof deriveSizeMap>) => {
  if (map.state !== 'derived') throw new Error(`expected a derived map, got ${map.why}`);
  return map;
};

// The vendored-code scenario's tree.
const VENDORED_TREE = [blob('src/a.ts'), blob('src/b.ts'), blob('vendor/lib.js'), blob('.env')];
const VENDORED_SIZES = new Map<string, number | null>([['src/a.ts', 4000], ['src/b.ts', 6000], ['vendor/lib.js', 90000], ['.env', 50]]);

describe('rule size-tier version 1 (Scenario: Four trees land in four tiers)', () => {
  const tierOf = (bytes: number, units: number) => {
    const map = derived(deriveSizeMap(inputs({ structure: structureOf(units), entries: [blob('u0/x.ts')], sizes: new Map([['u0/x.ts', bytes]]) })));
    return map.tier;
  };
  it('picks whole, partitioned, ranked and atlas, the third by its unit count alone', () => {
    expect(tierOf(600000, 5)).toEqual({ tier: 'whole', floor: false, units: 5 });
    expect(tierOf(3000000, 20)).toEqual({ tier: 'partitioned', floor: false, units: 20 });
    expect(tierOf(900000, 61)).toEqual({ tier: 'ranked', floor: false, units: 61 });
    expect(tierOf(45000000, 10)).toEqual({ tier: 'atlas', floor: false, units: 10 });
  });
  it('holds each bound inclusively: 1000000 bytes and 12 units are whole, one more of either is not', () => {
    expect(tierOf(1000000, 12).tier).toBe('whole');
    expect(tierOf(1000001, 12).tier).toBe('partitioned');
    expect(tierOf(1000000, 13).tier).toBe('partitioned');
    expect(tierOf(40000000, 300).tier).toBe('ranked');
    expect(tierOf(40000001, 300).tier).toBe('atlas');
  });
  it('counts the units the structure does not list', () => {
    const map = derived(deriveSizeMap(inputs({ structure: structureOf(10, 3), entries: [blob('u0/x.ts')], sizes: new Map([['u0/x.ts', 10]]) })));
    expect(map.tier).toEqual({ tier: 'partitioned', floor: false, units: 13 });
  });
  it('publishes the bounds in the words of the rule', () => {
    const map = derived(deriveSizeMap(inputs({ entries: [], sizes: new Map() })));
    expect(map.tierBounds).toBe('whole: B <= 1000000 bytes and U <= 12; partitioned: B <= 8000000 bytes and U <= 60; ranked: B <= 40000000 bytes and U <= 300; atlas: otherwise');
  });
});

describe('rule size-partition version 1', () => {
  it('keeps a unit at the bound whole and splits one byte more (Scenario: A unit at the part bound stays whole)', () => {
    const entries = [blob('src/a/x.ts'), blob('src/b/y.ts')];
    const at = derived(deriveSizeMap(inputs({ entries, sizes: new Map([['src/a/x.ts', 600000], ['src/b/y.ts', 400000]]) })));
    expect(at.parts).toEqual([{ part: 'src/', files: 2, bytes: 1000000, state: 'complete', over: false }]);
    const past = derived(deriveSizeMap(inputs({ entries, sizes: new Map([['src/a/x.ts', 600000], ['src/b/y.ts', 400001]]) })));
    expect(past.parts).toEqual([
      { part: 'src/a/', files: 1, bytes: 600000, state: 'complete', over: false },
      { part: 'src/b/', files: 1, bytes: 400001, state: 'complete', over: false },
    ]);
  });
  it('splits recursively into subdirectories and own files, and marks a part that cannot split as over', () => {
    const entries = [blob('README.md'), blob('src/main.ts'), blob('src/a/x.ts'), blob('src/a/y.ts'), blob('src/b/big.bin'), blob('lib/z.ts')];
    const sizes = new Map([['README.md', 10], ['src/main.ts', 5], ['src/a/x.ts', 700000], ['src/a/y.ts', 400000], ['src/b/big.bin', 2000000], ['lib/z.ts', 1]]);
    expect(derived(deriveSizeMap(inputs({ entries, sizes }))).parts).toEqual([
      { part: '(root files)', files: 1, bytes: 10, state: 'complete', over: false },
      { part: 'lib/', files: 1, bytes: 1, state: 'complete', over: false },
      { part: 'src/ (own files)', files: 1, bytes: 5, state: 'complete', over: false },
      { part: 'src/a/', files: 2, bytes: 1100000, state: 'complete', over: true },
      { part: 'src/b/', files: 1, bytes: 2000000, state: 'complete', over: true },
    ]);
  });
  it('never names a directory a secret detector matches (Scenario: A part never names a directory a secret detector matches)', () => {
    const map = derived(deriveSizeMap(inputs({
      entries: [blob('src/a.ts'), blob('src/keys/b.ts')], sizes: new Map([['src/a.ts', 1100000], ['src/keys/b.ts', 400]]), screen: screenOf(['src/keys/b.ts'], 'public', ['src/keys']),
    })));
    expect(map.parts).toEqual([{ part: 'src/', files: 2, bytes: 1100000, state: 'partial', over: true }]);
    expect(JSON.stringify(map)).not.toContain('src/keys');
  });
  it('never names a directory whose only files a secret detector matches (the conf/ case)', () => {
    const map = derived(deriveSizeMap(inputs({
      entries: [blob('conf/token=abcdefghijk.txt'), blob('a.ts'), blob('src/x.ts')],
      sizes: new Map([['conf/token=abcdefghijk.txt', 3], ['a.ts', 4], ['src/x.ts', 5]]),
      screen: screenOf(['conf/token=abcdefghijk.txt'], 'public', ['conf/token=abcdefghijk.txt']),
    })));
    expect(map.parts).toEqual([{ part: '(root files)', files: 2, bytes: 4, state: 'partial', over: false }, { part: 'src/', files: 1, bytes: 5, state: 'complete', over: false }]);
    expect(JSON.stringify(map)).not.toContain('conf/');
  });
  it('folds a subdirectory whose only files a secret detector matches into its parent\'s own files', () => {
    const map = derived(deriveSizeMap(inputs({
      entries: [blob('src/a/x.ts'), blob('src/k/token=1.txt')],
      sizes: new Map([['src/a/x.ts', 1000000], ['src/k/token=1.txt', 1]]),
      screen: screenOf([], 'public', ['src/k/token=1.txt']),
    })));
    expect(map.parts).toEqual([{ part: 'src/ (own files)', files: 1, bytes: 1, state: 'complete', over: false }, { part: 'src/a/', files: 1, bytes: 1000000, state: 'complete', over: false }]);
    expect(JSON.stringify(map)).not.toContain('src/k');
  });
  it('makes a (root files) part where a file folds into it and none sits at the root', () => {
    const map = derived(deriveSizeMap(inputs({
      entries: [blob('conf/token=abcdefghijk.txt'), blob('src/x.ts')], sizes: new Map([['conf/token=abcdefghijk.txt', 3], ['src/x.ts', 5]]),
      screen: screenOf(['conf/token=abcdefghijk.txt'], 'public', ['conf/token=abcdefghijk.txt']),
    })));
    expect(map.parts).toEqual([{ part: '(root files)', files: 1, bytes: null, state: 'unknown', over: false }, { part: 'src/', files: 1, bytes: 5, state: 'complete', over: false }]);
  });
  it('orders parts by full name before shortening, so names that collide once shortened keep that order', () => {
    const long = 'd'.repeat(600);
    const map = derived(deriveSizeMap(inputs({ entries: [blob(`${long}b/f.ts`), blob(`${long}a/f.ts`)], sizes: new Map([[`${long}a/f.ts`, 1], [`${long}b/f.ts`, 2]]) })));
    expect(map.parts.map((part) => [part.part, part.bytes])).toEqual([[`${'d'.repeat(512)} (90 more code units)`, 1], [`${'d'.repeat(512)} (90 more code units)`, 2]]);
  });
  it('puts a top-level directory a secret detector matches under the root files', () => {
    const map = derived(deriveSizeMap(inputs({ entries: [blob('secrets/k.ts'), blob('a.ts')], sizes: new Map([['secrets/k.ts', 3], ['a.ts', 4]]), screen: screenOf([], 'public', ['secrets']) })));
    expect(map.parts).toEqual([{ part: '(root files)', files: 2, bytes: 7, state: 'complete', over: false }]);
    expect(JSON.stringify(map)).not.toContain('secrets');
  });
  it('lists at most 500 parts and counts the rest', () => {
    const entries = Array.from({ length: 503 }, (_, i) => blob(`d${String(i).padStart(3, '0')}/f.ts`));
    const map = derived(deriveSizeMap(inputs({ entries, sizes: new Map(entries.map((e) => [e.path, 1])) })));
    expect(map.parts.length).toBe(500);
    expect(map.partsNotListed).toBe(3);
    expect(map.parts[0]!.part).toBe('d000/');
    expect(map.parts[499]!.part).toBe('d499/');
  });
});

describe('rule first-party-bytes version 1', () => {
  it('keeps vendored code out of every band (Scenario: Vendored code does not flatter the coverage)', () => {
    const map = derived(deriveSizeMap(inputs({ entries: VENDORED_TREE, sizes: VENDORED_SIZES, screen: screenOf(['.env']), inspected: ['src/a.ts', 'vendor/lib.js'] })));
    expect(map.bands).toEqual({
      'deep-read': { files: 1, bytes: 4000, state: 'complete' },
      'derived-only': { files: 1, bytes: 6000, state: 'complete' },
      withheld: { files: 1, bytes: 50, state: 'complete' },
    });
    expect(map.files).toBe(3);
    expect(map.total).toEqual({ bytes: 10050, state: 'complete' });
    expect(map.setApart).toEqual({ vendored: 1, generated: 0, links: 0, submodules: 0 });
    expect(map.tier).toEqual({ tier: 'whole', floor: false, units: 1 });
    expect(map.parts).toEqual([
      { part: '(root files)', files: 1, bytes: null, state: 'unknown', over: false },
      { part: 'src/', files: 2, bytes: 10000, state: 'complete', over: false },
    ]);
    expect(map.visibility).toBe('public');
    expect(map.label).toBe('inferred');
    expect(map.rules).toEqual([{ rule: 'first-party-bytes', ruleVersion: 1 }, { rule: 'size-tier', ruleVersion: 1 }, { rule: 'size-partition', ruleVersion: 1 }]);
  });
  it('reads no size in a private repository (Scenario: A private repository reads no size)', () => {
    const screen = screenOf(['.env'], 'private');
    expect(sizedPaths(VENDORED_TREE, screen)).toEqual([]);
    expect(sizedPaths(VENDORED_TREE, screenOf(['.env'])).map((e) => e.path)).toEqual(['src/a.ts', 'src/b.ts', '.env']);
    // Mutation round 1: a symbolic link, a submodule, a vendored and a generated file are never sized, in a public repository either.
    expect(sizedPaths([blob('link', '120000'), blob('mod', '160000'), blob('vendor/x.js'), blob('package-lock.json'), blob('run.sh', '100755')], screenOf([])).map((e) => e.path)).toEqual(['run.sh']);
    // Every size is in the map, as a defective caller might pass it: none is used.
    const map = derived(deriveSizeMap(inputs({ entries: VENDORED_TREE, sizes: VENDORED_SIZES, screen, inspected: ['src/a.ts'] })));
    expect(map.bands).toEqual({
      'deep-read': { files: 1, bytes: null, state: 'unknown' },
      'derived-only': { files: 1, bytes: null, state: 'unknown' },
      withheld: { files: 1, bytes: null, state: 'unknown' },
    });
    expect(map.total).toEqual({ bytes: null, state: 'unknown' });
    expect(map.tier).toEqual({ tier: null, floor: false, units: 1 });
    expect(map.parts).toEqual([
      { part: '(root files)', files: 1, bytes: null, state: 'unknown', over: false },
      { part: 'src/', files: 2, bytes: null, state: 'unknown', over: false },
    ]);
    const text = JSON.stringify(map);
    for (const figure of [/\b4000\b/u, /\b6000\b/u, /\b50\b/u, /\b10000\b/u, /\b10050\b/u, /\b4050\b/u]) expect(text).not.toMatch(figure);
  });
  it('shows no size of a private inspected file (Scenario: A private inspected file whose body would be withheld shows no size)', () => {
    const map = derived(deriveSizeMap(inputs({ entries: [blob('src/a.ts')], sizes: new Map([['src/a.ts', 777]]), screen: screenOf([], 'private'), inspected: ['src/a.ts'] })));
    expect(map.bands['deep-read']).toEqual({ files: 1, bytes: null, state: 'unknown' });
    expect(JSON.stringify(map)).not.toContain('777');
  });
  it('keeps an empty private band at 0 files and 0 bytes, which is evidence of none', () => {
    const map = derived(deriveSizeMap(inputs({ entries: [blob('src/a.ts')], sizes: new Map(), screen: screenOf([], 'private'), inspected: [] })));
    expect(map.bands['deep-read']).toEqual({ files: 0, bytes: 0, state: 'complete' });
    expect(map.bands.withheld).toEqual({ files: 0, bytes: 0, state: 'complete' });
    expect(map.total).toEqual({ bytes: null, state: 'unknown' });
  });
  it('gives a private tree with no first-party file an Unknown total and tier, never 0 or whole (R47 code review, note 5)', () => {
    const map = derived(deriveSizeMap(inputs({ entries: [blob('vendor/lib.js'), blob('link', '120000')], sizes: new Map(), screen: screenOf([], 'private') })));
    expect(map.files).toBe(0);
    expect(map.bands).toEqual({
      'deep-read': { files: 0, bytes: 0, state: 'complete' },
      'derived-only': { files: 0, bytes: 0, state: 'complete' },
      withheld: { files: 0, bytes: 0, state: 'complete' },
    });
    expect(map.total).toEqual({ bytes: null, state: 'unknown' });
    expect(map.tier).toEqual({ tier: null, floor: false, units: 1 });
    expect(map.parts).toEqual([]);
  });
  it('gives a public total Unknown, never 0, where every band holding a file has no known size and an empty band holds 0 (mutation round 2)', () => {
    const map = derived(deriveSizeMap(inputs({ entries: [blob('src/a.ts'), blob('src/b.ts')], sizes: new Map([['src/a.ts', null], ['src/b.ts', null]]), inspected: [] })));
    expect(map.bands).toEqual({
      'deep-read': { files: 0, bytes: 0, state: 'complete' },
      'derived-only': { files: 2, bytes: null, state: 'unknown' },
      withheld: { files: 0, bytes: 0, state: 'complete' },
    });
    expect(map.total).toEqual({ bytes: null, state: 'unknown' });
    expect(map.tier).toEqual({ tier: null, floor: false, units: 1 });
  });
  it('keeps a public tree with no first-party file complete at 0', () => {
    expect(derived(deriveSizeMap(inputs({ entries: [], sizes: new Map() }))).total).toEqual({ bytes: 0, state: 'complete' });
  });
  it('gives a size the store cannot give as Unknown, never 0 (Scenario: A size the store cannot give is a floor)', () => {
    const sizes = new Map(VENDORED_SIZES).set('src/b.ts', null);
    const map = derived(deriveSizeMap(inputs({ entries: VENDORED_TREE, sizes, screen: screenOf(['.env']), inspected: ['src/a.ts'] })));
    expect(map.bands['derived-only']).toEqual({ files: 1, bytes: null, state: 'unknown' });
    expect(map.total).toEqual({ bytes: 4050, state: 'partial' });
    expect(map.tier).toEqual({ tier: 'whole', floor: true, units: 1 });
  });
  it('gives a band with some sizes known and one not its known sum as a floor, partial (mutation round 1)', () => {
    const sizes = new Map(VENDORED_SIZES).set('src/b.ts', null);
    const map = derived(deriveSizeMap(inputs({ entries: VENDORED_TREE, sizes, screen: screenOf(['.env']), inspected: [] })));
    expect(map.bands['derived-only']).toEqual({ files: 2, bytes: 4000, state: 'partial' });
    expect(map.parts).toEqual([
      { part: '(root files)', files: 1, bytes: null, state: 'unknown', over: false },
      { part: 'src/', files: 2, bytes: 4000, state: 'partial', over: false },
    ]);
  });
  it('counts links, submodules and generated files apart, and never in a band', () => {
    const entries = [blob('a.ts'), blob('link', '120000'), blob('mod', '160000'), blob('dist/x.js'), blob('package-lock.json')];
    const map = derived(deriveSizeMap(inputs({ entries, sizes: new Map([['a.ts', 7], ['link', 99], ['dist/x.js', 99], ['package-lock.json', 99]]) })));
    expect(map.setApart).toEqual({ vendored: 0, generated: 2, links: 1, submodules: 1 });
    expect(map.total).toEqual({ bytes: 7, state: 'complete' });
    expect(map.files).toBe(1);
  });
  it('gives the reading bands as Unknown where no discovery account can be read', () => {
    const map = derived(deriveSizeMap(inputs({ entries: VENDORED_TREE, sizes: VENDORED_SIZES, screen: screenOf(['.env']), inspected: null })));
    expect(map.bands['deep-read']).toEqual({ files: null, bytes: null, state: 'unknown' });
    expect(map.bands['derived-only']).toEqual({ files: null, bytes: null, state: 'unknown' });
    expect(map.total).toEqual({ bytes: 50, state: 'partial' });
  });
  it('places a withheld path in the withheld band even where discovery lists it', () => {
    const map = derived(deriveSizeMap(inputs({ entries: VENDORED_TREE, sizes: VENDORED_SIZES, screen: screenOf(['.env']), inspected: ['.env'] })));
    expect(map.bands['deep-read']).toEqual({ files: 0, bytes: 0, state: 'complete' });
    expect(map.bands.withheld).toEqual({ files: 1, bytes: 50, state: 'complete' });
  });
});

describe('Scenario: Size and coverage Unknown', () => {
  it('is unknown where the structure is not derived or the tree cannot be listed', () => {
    expect(deriveSizeMap(inputs({ structure: { state: 'unknown', revision: 'r', unknownReason: 'source-uncaptured-or-unreachable' }, entries: [], sizes: new Map() })))
      .toEqual({ format: 'polaris-dossier-size-map/1', state: 'unknown', why: 'the derived structure is unknown at this render' });
    expect(deriveSizeMap(inputs({ entries: null, sizes: new Map() })))
      .toEqual({ format: 'polaris-dossier-size-map/1', state: 'unknown', why: 'the pinned tree\'s entries could not be listed at this render' });
  });
});
