import { describe, expect, it } from 'vitest';
import { BASIS_HEAD, basisCell, basisLabel, basisMark, basisNote, type Basis, type BasisPopulation } from './dossier-basis.js';

// REQ-polaris-generation-034 version 2.101 (syzygy-5dhm.146): each computed table or list carries one basis note, and each row or item a
// marker linking to it. Expected values are literals written from the requirement's words.
const REV = '498ecd0aa1b2c3d4e5f60718293a4b5c6d7e8f90';
const basis = (population: BasisPopulation, extra: Partial<Basis> = {}): Basis =>
  ({ id: 'example', rules: [{ rule: 'top-level-unit', ruleVersion: 1 }], revision: REV, population, ...extra });

describe('the basis of a computed count (version 2.101)', () => {
  it('gives the note an identifier and states the rules, the full revision and the population', () => {
    expect(basisNote(basis('tree'))).toBe('<p class="basis-note" id="basis-example" data-basis-population="tree">Basis of each count below: computed by Syzygy by rule top-level-unit version 1, '
      + `at revision ${REV}, over every file the pinned tree lists, read from its paths and modes alone; files the run&#39;s screen withholds are counted, so a copy of the tree without them holds fewer, `
      + 'and a path a secret detector matches is counted apart and named nowhere.</p>');
    expect(basisNote(basis('read', { rules: [{ rule: 'rough-edge-marker', ruleVersion: 1 }, { rule: 'top-level-unit', ruleVersion: 1 }] })))
      .toContain('computed by Syzygy by rules rough-edge-marker version 1, top-level-unit version 1, at revision');
  });

  it('says plainly, for every population, whether files the screen withholds are counted', () => {
    const withheldCounted: readonly BasisPopulation[] = ['tree', 'first-party', 'first-party-parts', 'docs', 'salience'];
    for (const population of withheldCounted) expect(basisNote(basis(population)), population).toContain('files the run&#39;s screen withholds');
    expect(basisNote(basis('read'))).toContain('only the files the run&#39;s screen admits and the rule read whole, within its read limit; a withheld, secret, vendored or generated file, or one past the limit, is not read and adds nothing');
    expect(basisNote(basis('first-party-parts'))).toContain('a withheld file&#39;s size left out');
    expect(basisNote(basis('first-party'))).toContain('no body is read');
  });

  it('ends a row with a compact marker linking to the note: rules, short revision, population', () => {
    expect(BASIS_HEAD).toBe('<th scope="col">Basis</th>');
    expect(basisCell(basis('tree'))).toBe('<td class="row-basis"><a href="#basis-example">top-level-unit 1 · 498ecd0 · every file listed</a></td>');
    expect(basisMark(basis('read'))).toBe(' <a class="row-basis" href="#basis-example">(basis: top-level-unit 1 · 498ecd0 · admitted files read)</a>');
    expect(basisLabel(basis('salience', { name: 'many rules' }))).toBe('many rules · 498ecd0 · files listed; tests and imports read');
  });

  it('escapes every word it renders', () => {
    const odd = basis('tree', { id: 'x', rules: [{ rule: 'a<b&"c', ruleVersion: 2 }] });
    expect(basisNote(odd)).toContain('rule a&lt;b&amp;&quot;c version 2');
    expect(basisCell(odd)).toContain('>a&lt;b&amp;&quot;c 2 · ');
    expect(basisNote(odd)).not.toContain('<script');
  });
});
