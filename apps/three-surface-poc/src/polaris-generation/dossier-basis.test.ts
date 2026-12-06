import { describe, expect, it } from 'vitest';
import type { LocalDerivedStructure, LocalDocsAndCode, LocalLimitsAndDefaults, LocalManifestFacts, LocalRoughEdges, LocalSalience, LocalSizeMap, LocalTestNames } from '@syzygy/polaris-generation-core/live';
import { BASIS_HEAD, basisAnchor, basisCell, basisLabel, basisMark, basisNote, type Basis, type BasisPopulation } from './dossier-basis.js';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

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

  it('escapes every word and identifier it renders, and refuses an empty rules list', () => {
    const odd = basis('tree', { id: 'x<y&"z\'w', revision: '1<2&"3\'4567890', name: 'n<a&"m\'e', rules: [{ rule: 'a<b&"c\'d', ruleVersion: 2 }] });
    expect(basisAnchor(odd)).toBe('basis-x&lt;y&amp;&quot;z&#39;w');
    expect(basisNote(odd)).toContain('id="basis-x&lt;y&amp;&quot;z&#39;w"');
    expect(basisNote(odd)).toContain('rule a&lt;b&amp;&quot;c&#39;d version 2, at revision 1&lt;2&amp;&quot;3&#39;4567890');
    expect(basisCell(odd)).toContain('href="#basis-x&lt;y&amp;&quot;z&#39;w">n&lt;a&amp;&quot;m&#39;e · 1&lt;2&amp;&quot;3&#39; · ');
    expect(basisMark(odd)).toContain('href="#basis-x&lt;y&amp;&quot;z&#39;w">(basis: n&lt;a&amp;&quot;m&#39;e · 1&lt;2&amp;&quot;3&#39; · ');
    expect(basisNote(odd, false)).not.toContain(' id="');
    expect(basisNote(odd)).not.toContain('<script');
    const empty = basis('tree', { rules: [] });
    expect(() => basisNote(empty)).toThrow('basis requires at least one rule');
    expect(() => basisLabel(empty)).toThrow('basis requires at least one rule');
    expect(() => basisCell(empty)).toThrow('basis requires at least one rule');
    expect(() => basisMark(empty)).toThrow('basis requires at least one rule');
  });

  it('places every basis fragment target outside any collapsible details element across all computed pages', () => {
    const policy = { policyId: 'POLARIS-DOSSIER-SCREENING-POLICY', policyVersion: '2.0.0', sha256: 'a'.repeat(64) };
    const unitRule = { rule: 'top-level-unit', ruleVersion: 1 };
    const derivedStructure: LocalDerivedStructure = {
      state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-12-06T09:00:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64),
      currencyPolicy: null, unitsNotListed: 0, countsMatch: true,
      tree: { files: 3, rootFiles: 1, unitsListed: 1, unitFiles: 2, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 },
      facts: [
        { id: '_tree-root', fact: 'tree-root', ...unitRule, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null },
        { id: '_tree-unit-1', fact: 'top-level-unit', ...unitRule, epistemic: 'observed', unknownReason: null, path: 'src', count: 2, to: null },
        { id: '_tree-contains-1', fact: 'contains', ...unitRule, epistemic: 'observed', unknownReason: null, path: 'src', count: null, to: '_tree-unit-1' },
      ],
    };
    const manifestFacts: LocalManifestFacts = {
      format: 'polaris-dossier-manifest-facts/1', state: 'derived', screeningPolicy: policy, factsNotListed: 0, facts: [],
      recognizers: [{ rule: 'npm-package-manifest', ruleVersion: 1, label: 'inferred', candidates: 0, secretPathsLeftOut: 0, setApart: 0, inferred: 0, unknown: 0, valuesLeftOut: 0, facts: 0, files: [], filesNotListed: 0 }],
      remainder: { files: 3, candidates: 0, secretPathsLeftOut: 0, notCandidates: 3, places: [{ place: null, files: 1, notCandidates: 1 }, { place: 'src', files: 2, notCandidates: 2 }], placesNotListed: 0, filesInPlacesNotListed: 0, notCandidatesInPlacesNotListed: 0 },
    };
    const testNames: LocalTestNames = {
      format: 'polaris-dossier-test-names/1', state: 'derived', screeningPolicy: policy, unitRule, unitsNotListed: 0, namesNotListed: 0,
      recognizers: ['pytest-test-name', 'js-test-call', 'go-test-function', 'junit-test-method'].map((rule) => ({
        rule, ruleVersion: 1, label: 'inferred' as const, candidates: rule === 'js-test-call' ? 1 : 0, secretPathsLeftOut: 0, setApart: 0,
        inferred: rule === 'js-test-call' ? 1 : 0, unknown: 0, valuesLeftOut: 0, names: rule === 'js-test-call' ? 1 : 0,
        files: rule === 'js-test-call' ? [{ path: 'src/a.test.ts', epistemic: 'inferred' as const, unknownReason: null, parseFault: null, names: 1, valuesLeftOut: 0 }] : [],
        filesNotListed: 0,
      })),
      units: [{ unit: 'src', files: 1, names: 1, byRule: { 'pytest-test-name': 0, 'js-test-call': 1, 'go-test-function': 0, 'junit-test-method': 0 } }],
      names: [{ id: '_t1', name: 'works', kind: 'test', rule: 'js-test-call', ruleVersion: 1, path: 'src/a.test.ts', line: 1, unit: 'src', epistemic: 'inferred' }],
    };
    const roughEdges: LocalRoughEdges = {
      format: 'polaris-dossier-rough-edges/1', state: 'derived', screeningPolicy: policy, unitRule, unitsNotListed: 0, markersNotListed: 0,
      recognizer: { rule: 'rough-edge-marker', ruleVersion: 1, label: 'observed', candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 0, valuesLeftOut: 0, markers: 1, files: [{ path: 'src/a.ts', epistemic: 'observed', unknownReason: null, parseFault: null, markers: 1, valuesLeftOut: 0 }], filesNotListed: 0 },
      units: [{ unit: 'src', files: 1, markers: 1, byKind: { todo: 1, fixme: 0, hack: 0, deprecation: 0, 'issue-reference': 0 } }],
      markers: [{ id: '_m1', kind: 'todo', marker: 'TODO', path: 'src/a.ts', line: 1, unit: 'src', blob: 'b'.repeat(40), quote: '// TODO: x', epistemic: 'observed', referenceContent: null }],
    };
    const docsAndCode: LocalDocsAndCode = {
      format: 'polaris-dossier-docs-and-code/1', state: 'derived', screeningPolicy: policy, rule: { rule: 'doc-reference', ruleVersion: 1 },
      documents: { candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 0, spansNotChecked: 0, linksNotChecked: 0, valuesLeftOut: 0, files: [{ path: 'README.md', epistemic: 'observed', unknownReason: null, parseFault: null, resolves: 1, documentOnly: 0, unknown: 0, valuesLeftOut: 0 }], filesNotListed: 0 },
      code: { read: false, candidates: 0, secretPathsLeftOut: 0, setApart: 0, observed: 0, unknown: 0, files: [], filesNotListed: 0 },
      counts: { resolves: 1, documentOnly: 0, unknown: 0 },
      rows: [{ id: '_d1', document: 'README.md', line: 1, quote: 'Use `src/a.ts`', quoteExcerpt: false, written: 'code-span', value: 'src/a.ts', form: 'path', outcome: 'resolves', epistemic: 'observed', unknownReason: null, resolution: { entry: 'file', path: 'src/a.ts' } }],
      rowsNotListed: 0,
    };
    const limitsAndDefaults: LocalLimitsAndDefaults = {
      format: 'polaris-dossier-limits-and-defaults/1', state: 'derived', screeningPolicy: policy, unitRule, unitsNotListed: 0, rowsNotListed: 0,
      recognizer: { rule: 'limit-default', ruleVersion: 1, candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 0, valuesLeftOut: 0, sequenceItemsNotRead: 0, rows: 1, files: [{ path: 'src/a.ts', source: 'code', epistemic: 'observed', unknownReason: null, parseFault: null, rows: 1, valuesLeftOut: 0 }], filesNotListed: 0 },
      units: [{ unit: 'src', files: 1, constants: 1, entries: 0, valuesUnknown: 0 }],
      rows: [{ id: '_l1', source: 'code', kind: 'max', name: 'MAX_X', value: '10', valueType: 'integer', path: 'src/a.ts', line: 1, unit: 'src', blob: 'b'.repeat(40), quote: 'MAX_X = 10', epistemic: 'observed', unknownReason: null }],
    };
    const salience: LocalSalience = {
      format: 'polaris-dossier-salience/1', state: 'derived', rule: { rule: 'salience-rank', ruleVersion: 1 }, unitRule,
      label: 'inferred', formula: 'score = 4 × inbound + 1 × bits(files) + 2 × bits(tests)', tieBreak: 'ties by name',
      weights: { inbound: 4, files: 1, tests: 2 }, terms: { inbound: { state: 'complete', importFactsSha256: 'e'.repeat(64) }, files: { state: 'complete' }, tests: { state: 'complete' } },
      units: [{ rank: 1, unit: 'src', score: 4, inbound: 0, files: 2, tests: 1 }], unitsNotListed: 0,
    };
    const sizeMap: LocalSizeMap = {
      format: 'polaris-dossier-size-map/1', state: 'derived',
      rules: [{ rule: 'first-party-bytes', ruleVersion: 1 }, { rule: 'size-tier', ruleVersion: 1 }, { rule: 'size-partition', ruleVersion: 1 }],
      label: 'inferred', visibility: 'public', tierBounds: 'whole', files: 3, setApart: { vendored: 0, generated: 0, links: 0, submodules: 0 },
      total: { bytes: 300, state: 'complete' },
      bands: { 'deep-read': { files: 3, bytes: 300, state: 'complete' }, 'derived-only': { files: 0, bytes: 0, state: 'complete' }, withheld: { files: 0, bytes: 0, state: 'complete' } },
      tier: { tier: 'whole', floor: false, units: 1 }, partBound: 1000, parts: [{ part: 'src/', files: 2, bytes: 200, state: 'complete', over: false }], partsNotListed: 0,
    };
    const input = readingInput();
    const files = renderLocalDossier({
      ...input,
      local: { ...input.local, derivedStructure, manifestFacts, testNames, roughEdges, docsAndCode, limitsAndDefaults, salience, sizeMap },
    }).files;
    const detailsDepth = (html: string, at: number): number => {
      let depth = 0;
      for (const m of html.slice(0, at).matchAll(/<(\/?)details\b/gu)) depth += m[1] === '/' ? -1 : 1;
      return depth;
    };
    let basisLinksChecked = 0;
    for (const [pagePath, html] of files) {
      if (!pagePath.endsWith('.html')) continue;
      const ids = [...html.matchAll(/ id="([^"]*)"/gu)].map((m) => m[1]!);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i), `${pagePath} duplicate ids`).toEqual([]);
      for (const m of html.matchAll(/href="#([^"]+)"/gu)) {
        const frag = m[1]!;
        if (frag.startsWith('basis-')) basisLinksChecked += 1;
        const at = html.indexOf(` id="${frag}"`);
        expect(at, `${pagePath}#${frag} missing target`).toBeGreaterThan(-1);
        expect(detailsDepth(html, html.lastIndexOf('<', at)), `${pagePath}#${frag} target sits inside <details>`).toBe(0);
      }
    }
    expect(basisLinksChecked).toBeGreaterThanOrEqual(16);
  });
});
