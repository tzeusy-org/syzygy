import { isRecord } from '@syzygy/support';
import { type CheckFinding, list } from './check-model.js';
import { deploymentDeclarations, deploymentViewReason, isDeploymentDeclaration } from './deployment-view.js';
import { ARCHITECTURE_ELEMENT_TYPES, BASE_FIELD, MODEL_BOUNDS, SYSTEM_MAP_DECLARATIONS, VIEW_FIELD, hasArchitectureMapForm, heroOf } from './draft-schema.js';
import { handleOr } from './finding-names.js';
import { MANIFEST_FACTS_FORMAT, type ManifestFact, type ManifestFacts } from './manifest-facts.js';
import { modelIndex, touchesSchema, viewLists, type ModelIndex } from './system-model.js';

type Doc = Readonly<Record<string, unknown>>;
type Element = ModelIndex['elements'][number];
type Relationship = ModelIndex['relationships'][number];

const architectureTypes: ReadonlySet<unknown> = new Set([
  'service', 'job', 'store', 'external', ...ARCHITECTURE_ELEMENT_TYPES,
]);

export interface ArchitecturePopulation {
  readonly elements: readonly Element[];
  readonly relationships: readonly Relationship[];
  readonly bound: 'elements' | 'relationships' | 'both' | null;
}

export const ARCHITECTURE_OVERFLOW_ID = '_system-map';

export function overflowSelection(doc: Doc): { readonly elements: readonly string[]; readonly relationships: readonly string[] } | undefined {
  if (!hasArchitectureMapForm(doc['schemaVersion'])) return undefined;
  const population = architecturePopulation(modelIndex(doc));
  if (population.bound === null) return undefined;
  return {
    elements: population.elements.map(({ element }) => String(element['id'])),
    relationships: population.relationships.map(({ relationship }) => String(relationship['id'])),
  };
}

/** The text-only view is appended in memory so actual figures keep first claim and witness priority. */
export function withArchitectureOverflow(doc: Doc): Doc {
  const view = overflowSelection(doc);
  if (view === undefined) return doc;
  return {
    ...doc,
    diagrams: [...list(doc['diagrams']), {
      id: ARCHITECTURE_OVERFLOW_ID, title: 'System map', relationship: 'Operating parts and their connections',
      kind: 'placement', home: { kind: 'overview' }, view,
      disposition: { kind: 'produced', assetIds: [ARCHITECTURE_OVERFLOW_ID] },
    }],
  };
}

function relationshipsAmong(index: ModelIndex, selected: ReadonlySet<unknown>): Relationship[] {
  return index.relationships.filter(({ relationship }) => selected.has(relationship['from']) && selected.has(relationship['to']));
}

export function architecturePopulation(index: ModelIndex): ArchitecturePopulation {
  const elements = index.elements.filter(({ element }) => architectureTypes.has(element['type']) && typeof element['id'] === 'string');
  const relationships = relationshipsAmong(index, new Set(elements.map(({ element }) => element['id'])));
  const elementsOverflow = elements.length > MODEL_BOUNDS.graphElements[1];
  const relationshipsOverflow = relationships.length > MODEL_BOUNDS.graphRelationships[1];
  const bound = elementsOverflow ? (relationshipsOverflow ? 'both' : 'elements') : (relationshipsOverflow ? 'relationships' : null);
  return { elements, relationships, bound };
}

export function architectureHero(doc: Doc): { readonly diagram: Doc; readonly at: string } | undefined {
  const hero = heroOf(doc);
  if (hero?.form !== 'figure') return undefined;
  const diagrams = list(doc['diagrams']);
  const index = diagrams.findIndex((diagram) => isRecord(diagram) && diagram['id'] === hero.value);
  const diagram = diagrams[index];
  return isRecord(diagram) ? { diagram, at: `$.diagrams[${index}]` } : undefined;
}

function isPlacementView(diagram: Doc): boolean {
  const home = diagram['home'];
  const disposition = diagram['disposition'];
  const view = diagram[VIEW_FIELD];
  return diagram['kind'] === 'placement' && isRecord(home) && home['kind'] === 'overview'
    && isRecord(disposition) && disposition['kind'] === 'produced'
    && isRecord(view) && !Object.hasOwn(view, BASE_FIELD);
}

export function architectureHeroFindings(doc: Doc, schemaPaths: ReadonlySet<string>, manifest?: ManifestFacts): CheckFinding[] {
  if (touchesSchema('$.hero', schemaPaths)) return [];
  const index = modelIndex(doc);
  const population = architecturePopulation(index);
  const hero = heroOf(doc);
  if (population.elements.length === 0) {
    const completeEmpty = deploymentViewReason(manifest) === null && deploymentDeclarations(manifest).length === 0;
    return completeEmpty && hero?.form !== 'omitted' && !touchesSchema('$.model', schemaPaths) ? [{
      kind: 'system-map-hero', at: '$.hero',
      detail: 'the empty architecture population needs a reasoned omission',
    }] : [];
  }
  if (population.bound !== null) {
    return hero?.form === 'omitted' || touchesSchema('$.model', schemaPaths) ? [] : [{
      kind: 'system-map-hero', at: '$.hero',
      detail: 'the architecture hero requires a reasoned omission where its drawing bounds are exceeded',
    }];
  }
  const placement = architectureHero(doc);
  if (placement !== undefined && [`${placement.at}.kind`, `${placement.at}.home`, `${placement.at}.disposition`, `${placement.at}.${VIEW_FIELD}`]
    .some((at) => touchesSchema(at, schemaPaths))) return [];
  if (placement === undefined || !isPlacementView(placement.diagram)) {
    return [{
      kind: 'system-map-hero', at: '$.hero',
      detail: 'the architecture hero names a produced overview placement view without a derived base',
    }];
  }
  const lists = viewLists(placement.diagram);
  const elements = new Set<unknown>(lists.elements);
  const relationships = new Set<unknown>(lists.relationships);
  const findings: CheckFinding[] = [];
  for (const { element, at } of population.elements) {
    if (!elements.has(element['id']) && !touchesSchema(at, schemaPaths)) findings.push({
      kind: 'system-map-element', at, detail: `${handleOr(element['id'], at)}: the architecture hero selects each operating part`,
    });
  }
  for (const { relationship, at } of relationshipsAmong(index, elements)) {
    if (!relationships.has(relationship['id']) && !touchesSchema(at, schemaPaths)) findings.push({
      kind: 'system-map-relationship', at, detail: `${handleOr(relationship['id'], at)}: the architecture hero selects each relationship between its parts`,
    });
  }
  return findings;
}

/** One fidelity subject per model claim with a produced destination. A product-witnessed edge has no authored claim. */
export function architectureFidelityClaims(doc: Doc, check: Doc): readonly Doc[] {
  if (!hasArchitectureMapForm(doc['schemaVersion'])) return [];
  const selectedElements = new Set<string>();
  const selectedRelationships = new Set<string>();
  for (const diagram of list(withArchitectureOverflow(doc)['diagrams'])) {
    if (!isRecord(diagram) || !isRecord(diagram['view'])
      || !isRecord(diagram['disposition']) || diagram['disposition']['kind'] !== 'produced') continue;
    const { elements, relationships } = viewLists(diagram);
    for (const id of elements) selectedElements.add(id);
    for (const id of relationships) selectedRelationships.add(id);
  }
  const witnessed = new Set(list(check['modelWitnessed']));
  const model = modelIndex(doc);
  return [
    ...model.elements.flatMap(({ element }) =>
      typeof element['id'] === 'string' && selectedElements.has(element['id']) ? [element] : []),
    ...model.relationships.flatMap(({ relationship, derived }) => !derived && typeof relationship['id'] === 'string'
      && selectedRelationships.has(relationship['id']) && !witnessed.has(relationship['id']) ? [relationship] : []),
  ];
}

type CitationStanding = 'admitted' | 'withheld' | 'unavailable';
type CitationStandingOf = (citation: Doc, element: Doc) => CitationStanding;
type Binding = { readonly element: string; readonly citation: string };
type Association =
  | { readonly fact: string; readonly element: string; readonly citation: string }
  | { readonly fact: string; readonly reason: DeclarationReason };
type DeclarationReason = 'excluded-content' | 'source-uncaptured-or-unreachable' | 'reference-unresolvable' | 'missing-evidence';
type DeclarationScope = Exclude<DeclarationReason, 'missing-evidence'> | 'mapping-coverage-absent';

function inputsOf(doc: Doc): readonly { readonly entry: Doc; readonly at: string }[] {
  return list(doc[SYSTEM_MAP_DECLARATIONS]).flatMap((entry, i) => (
    isRecord(entry) ? [{ entry, at: `$.${SYSTEM_MAP_DECLARATIONS}[${i}]` }] : []
  ));
}

function coveringCitations(element: Doc, fact: ManifestFact): Doc[] {
  return list(element['citations']).filter(isRecord).filter((citation) => (
    typeof citation['id'] === 'string' && citation['path'] === fact.path
    && typeof citation['startLine'] === 'number' && citation['startLine'] <= fact.lines[0]
    && typeof citation['endLine'] === 'number' && citation['endLine'] >= fact.lines[1]
  ));
}

export function architectureDeclarationFindings(
  doc: Doc,
  manifest: ManifestFacts | undefined,
  schemaPaths: ReadonlySet<string>,
  standingOf: CitationStandingOf,
): CheckFinding[] {
  const field = `$.${SYSTEM_MAP_DECLARATIONS}`;
  if (!Array.isArray(doc[SYSTEM_MAP_DECLARATIONS]) || schemaPaths.has(field)) return [];
  const facts = new Map(deploymentDeclarations(manifest).map((fact) => [fact.id, fact]));
  const elements = modelIndex(doc).elementById;
  const seen = new Set<string>();
  const findings: CheckFinding[] = [];
  const add = (at: string, detail: string): void => { findings.push({ kind: 'system-map-declaration', at, detail }); };
  for (const { entry, at } of inputsOf(doc)) {
    const id = entry['fact'];
    if (typeof id !== 'string') continue;
    const fact = facts.get(id);
    if (touchesSchema(at, schemaPaths)) {
      if (fact !== undefined) seen.add(id);
      continue;
    }
    if (fact === undefined) {
      add(at, 'this entry names no declaration in the current admitted deployment facts');
      continue;
    }
    if (seen.has(id)) {
      add(at, `${id}: account for this declaration once`);
      continue;
    }
    seen.add(id);
    if (entry['reason'] === 'missing-evidence') continue;
    const named = entry['element'];
    const found = typeof named === 'string' ? elements.get(named) : undefined;
    if (found !== undefined && touchesSchema(found.at, schemaPaths)) continue;
    if (found === undefined || !architectureTypes.has(found.element['type'])
      || !coveringCitations(found.element, fact).some((citation) => standingOf(citation, found.element) === 'admitted')) {
      add(at, `${id}: the association needs an operating part with an admitted citation covering this declaration`);
    }
  }
  for (const id of facts.keys()) if (!seen.has(id)) add(field, `${id}: supply an association or the missing-evidence reason`);
  return findings;
}

interface FactTuple {
  readonly id: string;
  readonly fact: string;
  readonly rule: string;
  readonly ruleVersion: number;
  readonly path: string;
  readonly lines: readonly [number, number];
}

function retainedFacts(record: unknown, pinned: string): readonly FactTuple[] | null {
  if (!isRecord(record) || record['pinnedRevision'] !== pinned || record['outcome'] !== 'passed') return null;
  const member = record['manifestFacts'];
  if (!isRecord(member) || member['format'] !== MANIFEST_FACTS_FORMAT || member['state'] !== 'derived' || !Array.isArray(member['facts'])) return null;
  const facts: FactTuple[] = [];
  const seen = new Set<string>();
  for (const fact of member['facts']) {
    if (!isRecord(fact)) return null;
    const { id, fact: kind, rule, ruleVersion, path, lines } = fact;
    if (typeof id !== 'string' || typeof kind !== 'string' || typeof rule !== 'string' || typeof ruleVersion !== 'number'
      || !Number.isSafeInteger(ruleVersion) || typeof path !== 'string' || !Array.isArray(lines) || lines.length !== 2
      || !Number.isSafeInteger(lines[0]) || !Number.isSafeInteger(lines[1]) || lines[0] < 1 || lines[1] < lines[0] || seen.has(id)) return null;
    seen.add(id);
    facts.push({ id, fact: kind, rule, ruleVersion, path, lines: [lines[0], lines[1]] });
  }
  return facts;
}

function sameFact(active: FactTuple, retained: FactTuple | undefined): boolean {
  return retained !== undefined && active.id === retained.id && active.fact === retained.fact && active.rule === retained.rule
    && active.ruleVersion === retained.ruleVersion && active.path === retained.path
    && active.lines[0] === retained.lines[0] && active.lines[1] === retained.lines[1];
}

function bindingOf(
  elementId: string | undefined,
  element: Doc | undefined,
  fact: ManifestFact,
  held: (value: Doc) => boolean,
  standingOf: CitationStandingOf,
): Binding | 'withheld' | null {
  if (elementId === undefined || element === undefined || !architectureTypes.has(element['type'])) return null;
  if (held(element)) return 'withheld';
  const nominations = coveringCitations(element, fact);
  const citation = nominations.find((value) => standingOf(value, element) === 'admitted');
  if (citation !== undefined && typeof citation['id'] === 'string') return { element: elementId, citation: citation['id'] };
  return nominations.some((value) => standingOf(value, element) === 'withheld') ? 'withheld' : null;
}

const scopeReasons = {
  manifests: 'source-uncaptured-or-unreachable',
  withheld: 'excluded-content',
  'set-apart': 'mapping-coverage-absent',
  unread: 'mapping-coverage-absent',
  'values-left-out': 'mapping-coverage-absent',
  'not-listed': 'mapping-coverage-absent',
} as const;

export function architectureDeclarations(input: {
  readonly doc: Doc;
  readonly pinned: string;
  readonly manifest: ManifestFacts | undefined;
  readonly successfulCheck: unknown;
  readonly held: (value: Doc) => boolean;
  readonly standingOf: CitationStandingOf;
}): { readonly declarations: readonly Association[]; readonly scope: DeclarationScope | null } {
  const { doc, pinned, manifest, successfulCheck, held, standingOf } = input;
  const active = deploymentDeclarations(manifest);
  const kept = retainedFacts(successfulCheck, pinned);
  const retained = new Map(kept?.map((fact) => [fact.id, fact]));
  const authored = new Map(inputsOf(doc).map(({ entry }) => [entry['fact'], entry]));
  const elements = modelIndex(doc).elementById;
  const declarations = active.map((fact): Association => {
    const entry = authored.get(fact.id);
    const named = entry?.['element'];
    const elementId = typeof named === 'string' ? named : undefined;
    const element = elementId === undefined ? undefined : elements.get(elementId)?.element;
    const binding = bindingOf(elementId, element, fact, held, standingOf);
    if (binding === 'withheld') return { fact: fact.id, reason: 'excluded-content' };
    if (kept === null) return { fact: fact.id, reason: 'source-uncaptured-or-unreachable' };
    if (!sameFact(fact, retained.get(fact.id))) return { fact: fact.id, reason: 'reference-unresolvable' };
    if (entry?.['reason'] === 'missing-evidence') return { fact: fact.id, reason: 'missing-evidence' };
    return binding === null ? { fact: fact.id, reason: 'reference-unresolvable' } : { fact: fact.id, ...binding };
  });
  const reason = deploymentViewReason(manifest);
  if (reason !== null) return { declarations, scope: scopeReasons[reason] };
  if (kept === null) return { declarations, scope: 'source-uncaptured-or-unreachable' };
  const retainedDeclarations = kept.filter(isDeploymentDeclaration);
  const populationsAgree = active.length === retainedDeclarations.length
    && active.every((fact, i) => sameFact(fact, retainedDeclarations[i]));
  return { declarations, scope: populationsAgree ? null : 'reference-unresolvable' };
}

type ArchitectureMapInput = Parameters<typeof architectureDeclarations>[0] & {
  readonly withheldDraft: 'missing-declaration' | 'unconsented-source-or-provider' | null;
};

export function architectureMapAt(input: ArchitectureMapInput): import('@syzygy/polaris-generation-core/live').LocalArchitectureMap {
  const { doc, held, withheldDraft } = input;
  if (withheldDraft !== null) return {
    machine: { state: 'unknown', reason: withheldDraft, elements: [], relationships: [], declarations: [] },
  };
  const index = modelIndex(doc);
  const population = architecturePopulation(index);
  const hero = population.elements.length === 0 ? undefined : architectureHero(doc);
  const overflow = population.bound !== null;
  const lists = hero === undefined ? undefined : viewLists(hero.diagram);
  const selectedIds: ReadonlySet<unknown> = new Set(lists?.elements ?? population.elements.map(({ element }) => element['id']));
  const selected = index.elements.filter(({ element }) => selectedIds.has(element['id']));
  const permitted = selected.filter(({ element }) => !held(element));
  const elementIds = permitted.map(({ element }) => String(element['id']));
  const permittedIds: ReadonlySet<unknown> = new Set(elementIds);
  const inScope = relationshipsAmong(index, selectedIds);
  const admissible = inScope.filter(({ relationship }) => !held(relationship)
    && permittedIds.has(relationship['from']) && permittedIds.has(relationship['to']));
  const withheld = permitted.length !== selected.length || admissible.length !== inScope.length;
  const hasArchitecture = permitted.some(({ element }) => architectureTypes.has(element['type']));
  const { declarations, scope } = architectureDeclarations(input);
  const omission = heroOf(doc)?.form === 'omitted';
  const reason = withheld ? 'excluded-content' : hasArchitecture ? null
    : scope ?? (declarations.length > 0 || !omission ? 'missing-evidence' : null);
  const state = hasArchitecture ? (overflow ? 'text-only' : 'drawn') : reason === null ? 'omitted' : 'unknown';
  const diagram = overflow ? ARCHITECTURE_OVERFLOW_ID : hero?.diagram['id'];
  return {
    machine: {
      state, reason, ...(state === 'text-only' && population.bound !== null ? { bound: population.bound } : {}),
      elements: hasArchitecture ? elementIds : [],
      relationships: hasArchitecture ? admissible.map(({ relationship }) => String(relationship['id'])) : [],
      declarations, declarationReason: scope,
    },
    ...(typeof diagram === 'string' ? { diagram } : {}),
  };
}
