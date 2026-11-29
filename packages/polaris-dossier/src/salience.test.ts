import { describe, expect, it } from 'vitest';
import type { LocalDerivedFact, LocalDerivedStructure } from '@syzygy/polaris-generation-core/live';
import { bits, deriveSalience, type SalienceImports } from './salience.js';
import type { TestNames } from './test-names.js';
import { checkSalience } from './check.js';

// syzygy-5dhm.77 (REQ-polaris-generation-034 version 2.80): the salience ranking. Inputs are built here; every expected rank, score and
// count is a literal computed by hand from the formula's words, score = 4 × inbound + 1 × bits(files) + 2 × bits(tests), before the code ran.

const REV = 'c'.repeat(40);
const unitFact = (path: string, count: number, epistemic: 'observed' | 'unknown' = 'observed'): LocalDerivedFact => ({
  id: `_tree-unit-${path}`, fact: 'top-level-unit', rule: 'top-level-unit', ruleVersion: 1, path, count, to: null, epistemic,
  unknownReason: epistemic === 'observed' ? null : 'stale-beyond-currency-bound',
});
const structureOf = (facts: readonly LocalDerivedFact[], unitsNotListed = 0): LocalDerivedStructure => ({
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-29T00:00:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, path: '.', count: 3, to: null, epistemic: 'observed', unknownReason: null }, ...facts],
  unitsNotListed, tree: { files: 0, rootFiles: 3, unitsListed: facts.length, unitFiles: 0, unitsNotListed, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
});
const edge = (from: string, to: string, outcome = 'edge') => ({ outcome, from, to });
const importsOf = (facts: ReturnType<typeof edge>[], scanned = 5): SalienceImports => ({ state: 'derived', facts, scanned, sha256: 'e'.repeat(64) });
const recognizer = (unknown = 0, secretPathsLeftOut = 0, valuesLeftOut = 0) => ({
  rule: 'pytest-test-name', ruleVersion: 1, label: 'inferred' as const, candidates: 0, secretPathsLeftOut, setApart: 0, inferred: 0, unknown, valuesLeftOut, names: 0, files: [], filesNotListed: 0,
});
const testNamesOf = (units: { unit: string | null; names: number }[], unknown = 0, unitsNotListed = 0): TestNames => ({
  format: 'polaris-dossier-test-names/1', state: 'derived', screeningPolicy: { policyId: 'P', policyVersion: '2.0.0', sha256: 'a'.repeat(64) },
  unitRule: { rule: 'top-level-unit', ruleVersion: 1 }, recognizers: [recognizer(unknown)],
  units: units.map(({ unit, names }) => ({ unit, files: 1, names, byRule: {} })), unitsNotListed, names: [], namesNotListed: 0,
} as unknown as TestNames);

// A workspace: `core` is imported by `web` and `cli` (from two files of `web`, counted once), `web` by `cli`; `docs` imports nothing.
const STRUCTURE = structureOf([unitFact('cli', 3), unitFact('core', 40), unitFact('docs', 9), unitFact('web', 20)]);
const FACTS = [
  edge('web/package.json', 'core/package.json'), edge('web/sub/package.json', 'core/package.json'), edge('cli/package.json', 'core/package.json'),
  edge('cli/package.json', 'web/package.json'), edge('core/a/package.json', 'core/package.json'),
  edge('package.json', 'docs/package.json'), edge('docs/package.json', 'cli/package.json', 'same-unit'),
];
const IMPORTS = importsOf(FACTS);
const TESTS = testNamesOf([{ unit: null, names: 4 }, { unit: 'core', names: 12 }, { unit: 'web', names: 1 }]);

const ranked = (salience: ReturnType<typeof deriveSalience>) => (salience.state === 'derived' ? salience.units.map((u) => [u.rank, u.unit, u.score, u.inbound, u.files, u.tests]) : salience.why);

describe('salience-rank v1 (version 2.80)', () => {
  it('counts binary digits, 0 for 0', () => {
    expect([0, 1, 2, 3, 4, 7, 8, 1023, 1024].map(bits)).toEqual([0, 1, 2, 2, 3, 3, 4, 10, 11]);
  });

  it('ranks a workspace by the formula, with literal scores', () => {
    const salience = deriveSalience({ structure: STRUCTURE, imports: IMPORTS, testNames: TESTS });
    // core: 4×2 + bits(40)=6 + 2×bits(12)=8 → 22; web: 4×1 + bits(20)=5 + 2×bits(1)=2 → 11; docs: 0 + bits(9)=4 + 0 → 4; cli: 0 + bits(3)=2 + 0 → 2.
    expect(ranked(salience)).toEqual([[1, 'core', 22, 2, 40, 12], [2, 'web', 11, 1, 20, 1], [3, 'docs', 4, 0, 9, 0], [4, 'cli', 2, 0, 3, 0]]);
    expect(salience).toMatchObject({
      format: 'polaris-dossier-salience/1', state: 'derived', rule: { rule: 'salience-rank', ruleVersion: 1 }, unitRule: { rule: 'top-level-unit', ruleVersion: 1 },
      label: 'inferred', weights: { inbound: 4, files: 1, tests: 2 },
      formula: 'score = 4 × inbound + 1 × bits(files) + 2 × bits(tests), where bits(n) is the number of binary digits of n and bits(0) is 0; a term that is Unknown adds nothing',
      tieBreak: 'ties go to the higher inbound count, then the larger file count, then the unit name in code-unit order',
      // The import rules read TypeScript alone, so the inbound term is a floor wherever they scanned a file.
      terms: { inbound: { state: 'partial', importFactsSha256: 'e'.repeat(64) }, files: { state: 'complete' }, tests: { state: 'complete' } },
      unitsNotListed: 0,
    });
  });

  it('changes the order when one edge changes', () => {
    // The one fact from cli to web now runs to docs: docs 4×1 + 4 → 8 passes web 0 + 5 + 2 → 7.
    const moved = importsOf(FACTS.map((fact) => (fact.from === 'cli/package.json' && fact.to === 'web/package.json' ? edge('cli/package.json', 'docs/package.json') : fact)));
    expect(FACTS.filter((fact) => fact.to === 'web/package.json')).toHaveLength(1);
    expect(ranked(deriveSalience({ structure: STRUCTURE, imports: moved, testNames: TESTS }))).toEqual([[1, 'core', 22, 2, 40, 12], [2, 'docs', 8, 1, 9, 0], [3, 'web', 7, 0, 20, 1], [4, 'cli', 2, 0, 3, 0]]);
  });

  it('breaks ties by inbound, then files, then name', () => {
    // a and b: 4×1 + bits(1)=1 → 5 and 0 + bits(16)=5 → 5; c and d: bits(2)=2 each; e and f: bits(3)=2, bits(2)=2 with inbound 0.
    const structure = structureOf([unitFact('a', 1), unitFact('b', 16), unitFact('d', 2), unitFact('c', 2), unitFact('e', 3)]);
    const imports = importsOf([edge('d/package.json', 'a/package.json')]);
    expect(ranked(deriveSalience({ structure, imports, testNames: testNamesOf([]) }))).toEqual([
      [1, 'a', 5, 1, 1, 0], [2, 'b', 5, 0, 16, 0], [3, 'e', 2, 0, 3, 0], [4, 'c', 2, 0, 2, 0], [5, 'd', 2, 0, 2, 0],
    ]);
  });

  it('gives the same bytes for shuffled inputs', () => {
    const a = deriveSalience({ structure: STRUCTURE, imports: IMPORTS, testNames: TESTS });
    const shuffled = structureOf([unitFact('web', 20), unitFact('docs', 9), unitFact('cli', 3), unitFact('core', 40)]);
    const b = deriveSalience({ structure: shuffled, imports: importsOf([...FACTS].reverse()), testNames: TESTS });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('leaves an Unknown term out of every score and says so, never counting it as zero', () => {
    const salience = deriveSalience({ structure: STRUCTURE, imports: { state: 'unknown' }, testNames: { format: 'polaris-dossier-test-names/1', state: 'unknown', why: 'w' } as unknown as TestNames });
    // Files alone: core bits(40)=6, web 5, docs 4, cli 2.
    expect(ranked(salience)).toEqual([[1, 'core', 6, null, 40, null], [2, 'web', 5, null, 20, null], [3, 'docs', 4, null, 9, null], [4, 'cli', 2, null, 3, null]]);
    expect(salience).toMatchObject({ terms: { inbound: { state: 'unknown', importFactsSha256: null }, files: { state: 'complete' }, tests: { state: 'unknown' } } });
  });

  it('marks a term partial where its input is a floor', () => {
    const structure = structureOf([unitFact('core', 40), unitFact('web', 20, 'unknown')], 2);
    const salience = deriveSalience({ structure, imports: importsOf([edge('web/package.json', 'core/package.json')]), testNames: testNamesOf([{ unit: 'core', names: 3 }], 1) });
    // core: 4×1 + 6 + 2×2 → 14; web: 0 + (Unknown) + 0 → 0.
    expect(ranked(salience)).toEqual([[1, 'core', 14, 1, 40, 3], [2, 'web', 0, 0, null, 0]]);
    expect(salience).toMatchObject({ terms: { inbound: { state: 'partial' }, files: { state: 'partial' }, tests: { state: 'partial' } }, unitsNotListed: 2 });
    expect(deriveSalience({ structure: STRUCTURE, imports: IMPORTS, testNames: testNamesOf([], 0, 1) })).toMatchObject({ terms: { tests: { state: 'partial' } } });
    const secret = { ...testNamesOf([]), recognizers: [recognizer(0, 1)] } as unknown as TestNames;
    expect(deriveSalience({ structure: STRUCTURE, imports: IMPORTS, testNames: secret })).toMatchObject({ terms: { tests: { state: 'partial' } } });
    // A name the value checks refused is counted in no unit row (R-SALIENCE-1 F5).
    const refused = { ...testNamesOf([]), recognizers: [recognizer(0, 0, 1)] } as unknown as TestNames;
    expect(deriveSalience({ structure: STRUCTURE, imports: IMPORTS, testNames: refused })).toMatchObject({ terms: { tests: { state: 'partial' } } });
    expect(deriveSalience({ structure: STRUCTURE, imports: IMPORTS, testNames: TESTS })).toMatchObject({ terms: { tests: { state: 'complete' } } });
  });

  it('marks the inbound term Unknown, never 0, where the import rules scanned no file (R-SALIENCE-1 F3)', () => {
    const salience = deriveSalience({ structure: STRUCTURE, imports: importsOf([], 0), testNames: TESTS });
    // core: bits(40)=6 + 2×bits(12)=8 → 14; web: 5 + 2 → 7; docs 4; cli 2.
    expect(ranked(salience)).toEqual([[1, 'core', 14, null, 40, 12], [2, 'web', 7, null, 20, 1], [3, 'docs', 4, null, 9, 0], [4, 'cli', 2, null, 3, 0]]);
    expect(salience).toMatchObject({ terms: { inbound: { state: 'unknown', importFactsSha256: null } } });
  });

  it('marks the files term Unknown where no unit count is established', () => {
    const structure = structureOf([unitFact('core', 40, 'unknown')]);
    expect(deriveSalience({ structure, imports: IMPORTS, testNames: TESTS })).toMatchObject({ terms: { files: { state: 'unknown' } } });
  });

  it('is Unknown when the derived structure is not established, and ranks nothing for a tree with no unit', () => {
    expect(deriveSalience({ structure: { state: 'missing', revision: REV, unknownReason: 'missing-evidence' }, imports: IMPORTS, testNames: TESTS }))
      .toEqual({ format: 'polaris-dossier-salience/1', state: 'unknown', why: 'the derived structure is missing at this render' });
    expect(ranked(deriveSalience({ structure: structureOf([]), imports: IMPORTS, testNames: TESTS }))).toEqual([]);
  });
});

// syzygy-5dhm.78 (version 2.84, R-TOPUNIT-1 F1): check ranks over the facts it derived itself, every unit count Observed at that check,
// with the same rule. The expected values are the literals of the workspace above.
describe('salience-rank v1 over what check derived (version 2.84)', () => {
  const treeFacts = { unitsNotListed: 0, facts: [
    { id: '_tree-root' as const, fact: 'tree-root' as const, rule: 'top-level-unit', ruleVersion: 1, path: '.' as const, rootFiles: 3 },
    ...([['cli', 3], ['core', 40], ['docs', 9], ['web', 20]] as const).map(([path, files]) => ({ id: `_tree-unit-${path}`, fact: 'top-level-unit' as const, rule: 'top-level-unit', ruleVersion: 1, path, files })),
  ] };

  it('reads its import facts and test names, so each changes the order', () => {
    const imports = { state: 'derived' as const, facts: FACTS, scanned: 5 };
    expect(ranked(checkSalience(treeFacts, imports, TESTS))).toEqual([[1, 'core', 22, 2, 40, 12], [2, 'web', 11, 1, 20, 1], [3, 'docs', 4, 0, 9, 0], [4, 'cli', 2, 0, 3, 0]]);
    // Without the import facts inbound is Unknown and adds nothing: core 6 + 8 = 14, web 5 + 2 = 7.
    expect(ranked(checkSalience(treeFacts, { state: 'unknown' }, TESTS))).toEqual([[1, 'core', 14, null, 40, 12], [2, 'web', 7, null, 20, 1], [3, 'docs', 4, null, 9, 0], [4, 'cli', 2, null, 3, 0]]);
    // Without the test names: core 8 + 6 = 14, web 4 + 5 = 9.
    expect(ranked(checkSalience(treeFacts, imports, { format: 'polaris-dossier-test-names/1', state: 'unknown', why: 'w' })))
      .toEqual([[1, 'core', 14, 2, 40, null], [2, 'web', 9, 1, 20, null], [3, 'docs', 4, 0, 9, null], [4, 'cli', 2, 0, 3, null]]);
  });

  it('is Unknown where check could not list the tree', () => {
    expect(checkSalience(undefined, undefined, undefined)).toEqual({ format: 'polaris-dossier-salience/1', state: 'unknown', why: 'the pinned tree could not be listed at this check' });
  });
});
