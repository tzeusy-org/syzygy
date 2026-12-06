import type { LocalDerivedFact, LocalDerivedStructure, LocalEdgeRelation } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { overflowSelection } from './architecture-map.js';
import { relationDecisions } from './check-derive.js';
import { list, text } from './check-model.js';
import { secretOrUnder } from './derive.js';
import { admitOf, BASE_BASIS, renderBaseMaps, renderBases, type Admission, type ResolvedBase } from './derived-base.js';
import { hasArchitectureMapForm, hasBaseForm, hasModelForm, type BaseMapName } from './draft-schema.js';
import { BLOB_MODES, GitObjectReadRefusal, type TreeEntry } from './git-object-reader.js';
import type { ManifestFacts } from './manifest-facts.js';
import { witnessAtRender, witnessWords, type ImportFactsInput, type RelationType } from './relation-witness.js';
import { secretPathOf, type DossierScreen } from './screen.js';
import { expandModel, modelFindings, modelIndex, viewLists } from './system-model.js';

export type RecordImportFacts = (ImportFactsInput & { readonly state: 'derived'; readonly sha256: string; readonly scanned: number }) | { readonly state: 'unknown' };

/** A v9 draft's graph edges at a render (REQ-polaris-generation-034 version 2.19), by edge id: rule `relation-witness` version 2 (version 1
 * plus the `imports` row, version 2.49) decided again from the derived structure the region states at this render (its facts, and the counts
 * this render re-derives from the tree), the render's own manifest member, and the `importFacts` member of the rendered revision's check
 * record, a unit tested for a blob against the current pinned tree. An edge is witnessed only where its joining fact renders Observed
 * here; otherwise `fact-not-current`. An edge the draft labels Unknown or that renders as a withheld item is never asserted. */
export async function edgeRelationsAt(inputs: {
  readonly doc: Readonly<Record<string, unknown>>;
  readonly derivedStructure: LocalDerivedStructure;
  readonly manifestFacts?: ManifestFacts;
  /** The `importFacts` member of the rendered draft revision's check record (version 2.49), with its digest, or Unknown. */
  readonly imports?: RecordImportFacts;
  /** The pinned revision the evidence text names. */
  readonly revision?: string;
  readonly screen: Pick<DossierScreen, 'screenPath' | 'screenBody'>;
  readonly withheld: Pick<ReadonlySet<string>, 'has'>;
  readonly listTree: () => Promise<readonly Pick<TreeEntry, 'path' | 'mode'>[]>;
}): Promise<ReadonlyMap<string, LocalEdgeRelation>> {
  const { doc, derivedStructure: derived, manifestFacts, screen, withheld } = inputs;
  const isSecretPath = secretPathOf(screen);
  const hidden = (repositoryPath: string): boolean => secretOrUnder(repositoryPath.split('/'), isSecretPath) || screen.screenPath(repositoryPath) === 'denied-path';
  let blobs: ReadonlySet<string> | undefined;
  try {
    blobs = new Set((await inputs.listTree()).filter((entry) => BLOB_MODES.has(entry.mode)).map((entry) => entry.path));
  } catch (cause) {
    if (!(cause instanceof GitObjectReadRefusal)) throw cause;
  }
  // The check, render and review use the same withheld-item rule. The render and review pass
  // the withheld elements and edges from this revision by their model identities.
  // A v12 view's relationship either of whose elements renders as a withheld item is unasserted too (version 2.24), as check reads it.
  const endHeld = (id: unknown): boolean => hasModelForm(doc['schemaVersion']) && withheld.has(text(id) ?? '');
  // A base element and a base `contains` arrow (version 2.35) are Syzygy's: only a base element's nesting inside an element is asserted.
  const decisions = relationDecisions(doc, (edge) => (edge['basis'] === BASE_BASIS ? edge['grouped'] === true
    : edge['epistemic'] === 'inferred' && !withheld.has(text(edge['id']) ?? '') && !endHeld(edge['from']) && !endHeld(edge['to'])),
    blobs === undefined ? undefined : { hidden, isBlob: (repositoryPath) => blobs.has(repositoryPath) }, {
      structure: derived.state !== 'derived' ? { state: 'unknown' }
        : { state: 'derived', facts: derived.facts, secretPathsLeftOut: derived.tree.secretPathsLeftOut, submodules: derived.tree.submodules, unitsNotListed: derived.tree.unitsNotListed },
      manifest: manifestFacts?.state === 'derived' ? manifestFacts : { state: 'unknown' },
      imports: inputs.imports?.state === 'derived' ? inputs.imports : { state: 'unknown' },
      hidden,
    }, (element) => withheld.has(text(element['id']) ?? ''), undefined, hasArchitectureMapForm(doc['schemaVersion']));
  const facts = derived.state === 'derived' ? new Map(derived.facts.map((fact) => [fact.id, fact])) : new Map<string, LocalDerivedFact>();
  // A v11 containment's nestings (version 2.23) are keyed by the child group's id, read as `contains` edges; a render follows a passing
  // check, so no containment here has a finding that leaves its nestings undecided.
  // A base `contains` arrow and the root's nesting of a directory are the record's facts, which the site states in Syzygy's words (version
  // 2.35); a base element grouped inside a draft element is the draft's nesting, read by rule `relation-witness` as an element's parent is,
  // so its decision is kept (R38 finding 2). Every identity Syzygy gives starts with `_`, which no draft identity may.
  const grouped = groupedBaseIds(doc);
  const decided = [...decisions.edges.filter(({ id }) => !id.startsWith('_')),
    ...decisions.nestings.filter(({ id }) => !id.startsWith('_') || grouped.has(id)).map(({ id, decision }) => ({ id, relation: 'contains' as RelationType, decision }))];
  return new Map(decided.map(({ id, relation, decision: checked }): [string, LocalEdgeRelation] => {
  // Every eligible witness is a structure fact. Use the current fact's marking and name its record in the evidence.
    const decision = witnessAtRender(checked, (factId) => facts.get(factId)?.epistemic === 'observed');
    if (decision.state === 'witnessed' && derived.state === 'derived') {
      return [id, { relation, witness: { state: 'witnessed', reason: null, fact: decision.fact, rule: decision.rule, ruleVersion: decision.ruleVersion },
        evidence: { words: witnessWords(relation as RelationType)!, factKind: decision.factKind, revision: derived.recordRevision, recordSha256: derived.sha256 } }];
    }
    if (decision.state === 'corroborated') {
      // A corroboration is decided only from a derived member, which `imports` then holds with its digest.
      const imports = inputs.imports as Extract<RecordImportFacts, { state: 'derived' }>;
      return [id, { relation, witness: { state: 'corroborated', reason: null, fact: decision.fact, rule: decision.rule, ruleVersion: decision.ruleVersion },
        corroboration: { form: decision.form, revision: inputs.revision ?? '', importFactsSha256: imports.sha256 } }];
    }
    const reason = decision.state === 'witnessed' ? 'fact-not-current' : decision.reason;
    return [id, { relation, witness: { state: decision.state === 'witnessed' ? 'unknown' : decision.state, reason, fact: null, rule: null, ruleVersion: null } }];
  }));
}

/** The base elements a v15 containment groups inside a draft element (version 2.35), by fact identity. */
function groupedBaseIds(doc: Readonly<Record<string, unknown>>): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (group: unknown): void => {
    if (!isRecord(group)) return;
    if (group['grouped'] === true && typeof group['id'] === 'string') out.add(group['id']);
    list(group['children']).forEach(visit);
  };
  for (const diagram of list(doc['diagrams'])) if (isRecord(diagram)) list(diagram['groups']).forEach(visit);
  return out;
}

/** A v15 draft's bases at a render (REQ-polaris-generation-034 version 2.35): the maps as this render derives them, the views any finding of
 * version 2.35 would name at this render (each such view's notice says its base does not resolve), and the reasons screened. Empty for any
 * other draft. */
export function baseViewsAt(doc: Readonly<Record<string, unknown>>, derivedStructure: LocalDerivedStructure, manifestFacts: ManifestFacts | undefined, screen: DossierScreen,
  established: Readonly<Record<BaseMapName, boolean>>): ReturnType<typeof renderBases> & { readonly disagreed: readonly number[] } {
  if (!hasBaseForm(doc['schemaVersion'])) return { resolved: new Map(), pending: new Map(), refused: new Map(), disagreed: [] };
  const maps = renderBaseMaps(derivedStructure, manifestFacts);
  const isSecretPath = secretPathOf(screen);
  const hidden = (repositoryPath: string): boolean => secretOrUnder(repositoryPath.split('/'), isSecretPath) || screen.screenPath(repositoryPath) === 'denied-path';
  // The draft passed check and its re-derivation without the maps, so every finding here is one version 2.35 computes against them.
  const found = modelFindings(doc, new Set(), undefined, { maps, admit: admitOf(screen), hidden }, overflowSelection(doc));
  const relationships = modelIndex(doc).relationships;
  const late = new Set<number>();
  for (const { at } of found) {
    const view = /^\$\.diagrams\[(\d+)\]/u.exec(at)?.[1];
    if (view !== undefined) { late.add(Number(view)); continue; }
    const k = /^\$\.model\.relationships\[(\d+)\]/u.exec(at)?.[1];
    const id = k === undefined ? undefined : text(relationships.find((entry) => entry.j === Number(k))?.relationship['id']);
    if (id === undefined) continue;
    list(doc['diagrams']).forEach((diagram, i) => { if (isRecord(diagram) && viewLists(diagram).relationships.includes(id)) late.add(i); });
  }
  const screenReason = (reason: string): Admission => {
    try { return screen.screenBody(reason) === 'secret-detector-match' ? 'withheld' : 'admitted'; } catch { return 'unavailable'; }
  };
  // A finding at this render for a view whose map check established is a disagreement between check and render, never the late notice,
  // whose words say check could not read the map (R38 finding 8).
  const mapOf = (i: number): BaseMapName | undefined => { const diagram = list(doc['diagrams'])[i]; const view = isRecord(diagram) ? diagram['view'] : undefined;
    const base = isRecord(view) ? view['base'] : undefined; return isRecord(base) && (base['map'] === 'units' || base['map'] === 'directories') ? base['map'] : undefined; };
  const disagreed = [...late].filter((i) => { const map = mapOf(i); return map !== undefined && established[map]; }).sort((a, b) => a - b);
  return { ...renderBases(doc, maps, late, screenReason), disagreed };
}

/** Expand model views while retaining the draft schema's relationship and screening rules. */
export function expandFigureModel(doc: Readonly<Record<string, unknown>>, bases: {
  readonly resolved: ReadonlyMap<number, ResolvedBase>;
  readonly refused: ReadonlyMap<number, string>;
}): Record<string, unknown> {
  const expanded: Record<string, unknown> = { ...expandModel(doc, bases.resolved).doc, schemaVersion: doc['schemaVersion'] };
  if (bases.refused.size === 0) return expanded;
  return { ...expanded, diagrams: list(expanded['diagrams']).map((diagram, i) => {
    const reason = bases.refused.get(i);
    return reason === undefined || !isRecord(diagram) ? diagram : { ...diagram, disposition: { kind: 'unresolved', reason, references: [] } };
  }) };
}
