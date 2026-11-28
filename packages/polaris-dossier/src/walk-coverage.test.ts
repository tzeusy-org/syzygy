import { describe, expect, it } from 'vitest';
import type { BaseMap } from './derived-base.js';
import { walkCoverage } from './walk-coverage.js';

// Walk coverage (REQ-polaris-generation-034 version 2.58, syzygy-3efd.34). Every expected member is a literal written from the requirement's
// text before the function ran; the drafts are built here, with nothing imported from the module under test but the function itself.

type Doc = Record<string, unknown>;
const V16 = 'polaris-dossier-local-draft-v16';
const node = (id: string): Doc => ({ id, label: `Node ${id}`, epistemic: 'inferred', citations: [] });
const graph = (id: string, nodes: string[], home: Doc, kind = 'flow'): Doc => ({ id, title: `Figure ${id}`, kind, home, nodes: nodes.map(node), edges: [] });
const steps = (elements: unknown[]): Doc[] => elements.map((element, k) => ({ element, block: `p${k}` }));
const draft = (over: Doc): Doc => ({ schemaVersion: V16, sections: [], deepDives: [], diagrams: [], ...over });
/** The section's and the deep dive's walks of the scenario: three steps over five nodes, and two over two. */
const scenario = (): Doc => draft({
  sections: [{ id: 's1', walk: { figure: 'flow', steps: steps(['a', 'b', 'c']) } }],
  deepDives: [{ id: 'd1', walk: { figure: 'pair', steps: steps(['x', 'y']) } }],
  diagrams: [graph('flow', ['a', 'b', 'c', 'd', 'e'], { kind: 'section', target: 's1' }), graph('pair', ['x', 'y'], { kind: 'deep-dive', target: 'd1' })],
});
/** A base map of `n` directories, as check derives one: only its elements' count is read here. */
const mapOf = (n: number): BaseMap => ({ map: 'directories', elements: Array.from({ length: n }, (_, k) => ({ factId: `dir-${k}` })), contains: [],
  notListed: { directories: 0, secretPathsLeftOut: 0, submodules: 0 } }) as unknown as BaseMap;

describe('walk coverage at check (version 2.58)', () => {
  it('Check reports the share of each figure its walk reaches, the sections\' walk first', () => {
    expect(walkCoverage(scenario(), [], {})).toEqual({ figures: [
      { at: '$.sections[0].walk', figure: 'flow', steps: 3, elements: 5 },
      { at: '$.deepDives[0].walk', figure: 'pair', steps: 2, elements: 2 }] });
  });

  it('counts a view\'s elements of the model it selects, and adds the base elements it shows where its map is established', () => {
    const model = { elements: ['m1', 'm2', 'm3'].map((id) => ({ id, label: id, type: 'service' })), relationships: [] };
    const view = (id: string, home: string, extra: Doc = {}): Doc => ({ id, title: id, kind: 'flow', home: { kind: 'section', target: home }, view: { elements: ['m1', 'm2', 'm3', 'gone'], relationships: [], ...extra } });
    const doc = draft({
      model,
      sections: [{ id: 's1', walk: { figure: 'v', steps: steps(['m1', 'm2']) } }, { id: 's2', walk: { figure: 'b', steps: steps(['m1', { map: 'directories', path: 'src' }]) } }],
      diagrams: [view('v', 's1'), view('b', 's2', { base: { map: 'directories' } })],
    });
    // Three of the view's four names are model elements; the based view shows all four directories of an established map.
    expect(walkCoverage(doc, [], { directories: mapOf(4) })).toEqual({ figures: [
      { at: '$.sections[0].walk', figure: 'v', steps: 2, elements: 3 },
      { at: '$.sections[1].walk', figure: 'b', steps: 2, elements: 7 }] });
    // Where the map is not established, the based view's count is Unknown, never zero; the plain view keeps its count.
    expect(walkCoverage(doc, [], {})).toEqual({ figures: [
      { at: '$.sections[0].walk', figure: 'v', steps: 2, elements: 3 },
      { at: '$.sections[1].walk', figure: 'b', steps: 2, elements: null }] });
    // A `select` narrows what the view shows: one of the four directories.
    const selected = draft({ ...doc, diagrams: [view('v', 's1'), view('b', 's2', { base: { map: 'directories', select: ['dir-2'] } })] });
    const named: BaseMap = { ...mapOf(4), elements: mapOf(4).elements.map((element, k) => ({ ...element, path: `dir-${k}` })) } as unknown as BaseMap;
    expect(walkCoverage(selected, [], { directories: named })?.figures[1]).toEqual({ at: '$.sections[1].walk', figure: 'b', steps: 2, elements: 4 });
  });

  it('reads no walk with a finding at or below its path, and a walk whose figure is missing or of no graph kind', () => {
    const doc = scenario();
    expect(walkCoverage(doc, [{ kind: 'walk', at: '$.sections[0].walk.steps[1].block', detail: 'd' }], {})).toEqual({ figures: [
      { at: '$.deepDives[0].walk', figure: 'pair', steps: 2, elements: 2 }] });
    expect(walkCoverage(doc, [{ kind: 'walk', at: '$.deepDives[0].walk', detail: 'd' }], {})?.figures.map((entry) => entry.at)).toEqual(['$.sections[0].walk']);
    // A finding at a path that only begins with the walk's path text (`walkers`) is not under it.
    expect(walkCoverage(doc, [{ kind: 'walk', at: '$.sections[0].walkers', detail: 'd' }], {})?.figures).toHaveLength(2);
    const odd = draft({ ...doc, diagrams: [graph('flow', ['a', 'b'], { kind: 'section', target: 's1' }, 'sequence')] });
    expect(walkCoverage(odd, [], {})).toEqual({ figures: [] });
  });

  it('carries no member for a draft with a schema finding or of a schema before v16, and an empty one for a draft with no walk', () => {
    expect(walkCoverage(scenario(), [{ kind: 'schema', at: '$.title', detail: 'd' }], {})).toBeUndefined();
    expect(walkCoverage({ ...scenario(), schemaVersion: 'polaris-dossier-local-draft-v15' }, [], {})).toBeUndefined();
    expect(walkCoverage(draft({}), [], {})).toEqual({ figures: [] });
    for (const version of ['polaris-dossier-local-draft-v17', 'polaris-dossier-local-draft-v18']) expect(walkCoverage({ ...scenario(), schemaVersion: version }, [], {})?.figures).toHaveLength(2);
  });
});
