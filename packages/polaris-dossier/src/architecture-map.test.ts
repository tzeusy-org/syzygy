import { describe, expect, it } from 'vitest';
import {
  architectureDeclarations, architectureDeclarationFindings, architectureHeroFindings, architecturePopulation,
} from './architecture-map.js';
import { DEPLOYMENT_VIEW_RULES } from './deployment-view.js';
import { LOCAL_DRAFT_SCHEMA_VERSION_V29 } from './draft-schema.js';
import type { ManifestFact, ManifestFacts } from './manifest-facts.js';
import { modelIndex } from './system-model.js';

const pinned = 'a'.repeat(40);
const source = { id: 'service-span', path: 'compose.yaml', startLine: 2, endLine: 5 };
const elements = [
  { id: 'api', type: 'service', citations: [source] },
  { id: 'jobs', type: 'worker', citations: [] },
  { id: 'directory', type: 'directory', citations: [] },
];
const relationships = [
  { id: 'dispatch', from: 'api', to: 'jobs' },
  { id: 'source-layout', from: 'api', to: 'directory' },
];
const diagram = {
  id: 'architecture', kind: 'placement', home: { kind: 'overview' },
  disposition: { kind: 'produced' }, view: { elements: ['api', 'jobs'], relationships: ['dispatch'] },
};
const declarations = [
  { fact: '_manifest-12', element: 'api' },
  { fact: '_manifest-14', reason: 'missing-evidence' },
];
const doc = {
  schemaVersion: LOCAL_DRAFT_SCHEMA_VERSION_V29,
  model: { elements, relationships }, diagrams: [diagram], hero: { figure: 'architecture' },
  systemMapDeclarations: declarations,
};
const api: ManifestFact = {
  id: '_manifest-12', fact: 'service', rule: 'compose-file', ruleVersion: 1, path: 'compose.yaml',
  lines: [3, 4], epistemic: 'inferred',
};
const moduleDeclaration: ManifestFact = {
  id: '_manifest-14', fact: 'terraform-module', rule: 'terraform-configuration', ruleVersion: 1, path: 'infra/main.tf',
  lines: [1, 3], epistemic: 'inferred',
};
const image: ManifestFact = { ...api, id: '_manifest-13', fact: 'service-image' };
function derivation(facts: readonly ManifestFact[] = [api, image, moduleDeclaration], withheld = false): ManifestFacts {
  return {
    format: 'polaris-dossier-manifest-facts/2', state: 'derived',
    screeningPolicy: { policyId: 'test', policyVersion: '2', sha256: 'b'.repeat(64) },
    recognizers: DEPLOYMENT_VIEW_RULES.map((rule) => ({
      rule, ruleVersion: 1, label: 'inferred', candidates: 0, secretPathsLeftOut: withheld ? 1 : 0,
      setApart: 0, inferred: 0, unknown: 0, valuesLeftOut: 0, facts: 0, files: [], filesNotListed: 0,
    })),
    facts, factsNotListed: 0,
    remainder: { files: 0, secretPathsLeftOut: 0, candidates: 0, notCandidates: 0, places: [], placesNotListed: 0, filesInPlacesNotListed: 0, notCandidatesInPlacesNotListed: 0 },
  };
}
const successful = (manifestFacts: unknown): unknown => ({ outcome: 'passed', pinnedRevision: pinned, manifestFacts });
const noFaults = new Set<string>();
const admits = () => 'admitted' as const;

describe('operator architecture map', () => {
  it('checks the required parts and all eligible joins even where another view already shows them', () => {
    expect(architectureHeroFindings(doc, noFaults)).toEqual([]);
    const first = { ...diagram, view: { elements: ['api'], relationships: [] } };
    const omittedPart = { ...doc, diagrams: [first, { ...diagram, id: 'section' }] };
    expect(architectureHeroFindings(omittedPart, noFaults).map(({ kind, at }) => [kind, at]))
      .toEqual([['system-map-element', '$.model.elements[1]']]);
    const omittedEdge = { ...doc, diagrams: [{ ...diagram, view: { elements: ['api', 'jobs', 'directory'], relationships: ['dispatch'] } }] };
    expect(architectureHeroFindings(omittedEdge, noFaults).map(({ kind, at }) => [kind, at]))
      .toEqual([['system-map-relationship', '$.model.relationships[1]']]);
    expect(architectureHeroFindings({ ...doc, hero: undefined }, noFaults).map(({ kind }) => kind)).toEqual(['system-map-hero']);
  });

  it('orders the operating parts and tests the element and relationship drawing bounds independently', () => {
    const many = Array.from({ length: 41 }, (_, i) => ({ id: `daemon-${i}`, type: 'daemon' }));
    const edges = Array.from({ length: 81 }, (_, i) => ({ id: `link-${i}`, from: 'daemon-0', to: 'daemon-1' }));
    const atCounts = (nodes: number, links: number) => architecturePopulation(modelIndex({
      model: { elements: [...many.slice(0, nodes), elements[2]], relationships: edges.slice(0, links) },
    }));
    expect(atCounts(40, 80).bound).toBeNull();
    expect(atCounts(41, 80).bound).toBe('elements');
    expect(atCounts(40, 81).bound).toBe('relationships');
    expect(atCounts(41, 81).bound).toBe('both');
    expect(architecturePopulation(modelIndex(doc)).elements.map(({ element }) => element['id'])).toEqual(['api', 'jobs']);
  });

  it('refuses a missing, duplicated, foreign, withheld or undercited declaration association', () => {
    const findings = (draft: typeof doc, admitsSource = true) => architectureDeclarationFindings(
      draft, derivation(), noFaults, () => admitsSource ? 'admitted' : 'withheld',
    ).map(({ at, detail }) => [at, detail]);
    expect(findings(doc)).toEqual([]);
    expect(findings({ ...doc, systemMapDeclarations: [] }).map(([, detail]) => detail?.split(':')[0]))
      .toEqual(['_manifest-12', '_manifest-14']);
    expect(findings({ ...doc, systemMapDeclarations: [...declarations, declarations[0]!] })[0]?.[1]).toMatch(/once/);
    expect(findings({ ...doc, systemMapDeclarations: [...declarations, { fact: '_manifest-99', reason: 'missing-evidence' }] })[0]?.[1])
      .toMatch(/no declaration/);
    expect(findings(doc, false)[0]?.[1]).toMatch(/admitted citation/);
    const partial = [{ ...elements[0]!, citations: [{ ...source, endLine: 3 }] }, ...elements.slice(1)];
    expect(findings({ ...doc, model: { ...doc.model, elements: partial } })[0]?.[1]).toMatch(/covering this declaration/);
  });

  it('matches retained and active tuples and gives screening the first applicable reason', () => {
    const active = derivation();
    const projection = (successfulCheck: unknown, held = false, manifest = active) => architectureDeclarations({
      doc, pinned, manifest, successfulCheck, held: () => held, standingOf: admits,
    });
    expect(projection(successful(active))).toEqual({
      declarations: [{ fact: '_manifest-12', element: 'api', citation: 'service-span' }, { fact: '_manifest-14', reason: 'missing-evidence' }],
      scope: null,
    });
    const changedRange = successful(derivation([{ ...api, lines: [2, 4] }, image, moduleDeclaration]));
    expect(projection(changedRange).declarations[0]).toEqual({ fact: '_manifest-12', reason: 'reference-unresolvable' });
    expect(projection(successful(undefined)).declarations[0]).toEqual({ fact: '_manifest-12', reason: 'source-uncaptured-or-unreachable' });
    expect(projection(successful(undefined), true).declarations[0]).toEqual({ fact: '_manifest-12', reason: 'excluded-content' });
    expect(projection(successful(active), false, derivation([moduleDeclaration], true))).toEqual({
      declarations: [{ fact: '_manifest-14', reason: 'missing-evidence' }], scope: 'excluded-content',
    });
  });
});
