// Test support: only the dossier reading tests import this.
import { generationAnchorId, gitBlobObjectId, type EvidenceAnchor, type GenerationSource, type LocalRenderInput } from '@syzygy/polaris-generation-core';
import { generationSourcesForBody, type LocalDerivedStructure, type LocalManifestFact, type LocalManifestRecognizerEntry } from '@syzygy/polaris-generation-core/live';

const REVISION = 'c'.repeat(40);
const anchor = (source: GenerationSource): EvidenceAnchor => ({ targetClass: 'evidence-artifact-identifier-with-integrity-digest',
  identifier: source.objectId!, algorithm: 'sha1', fragment: null, targetState: REVISION, pathLabel: source.path });
const claim = (text: string) => ({ marking: 'inferred' as const, unknownReason: null, basis: 'fixture', executions: [], segments: [{ kind: 'prose' as const, text }] });
const term = (name: string, text: string) => ({ id: `glossary/${name}`, marking: 'inferred' as const, unknownReason: null, title: name, text, details: [], sourceIds: [] });

const BODY = 'The event loop reads each replica.\n';
const BASE = { repositoryId: 'synthetic:reading', revision: REVISION, path: 'docs/reading.md', objectId: gitBlobObjectId(BODY) };
export const READING_SOURCE: GenerationSource = { ...BASE, sourceId: 'src-0123456789abcdef01234567', evaluationId: 'synthetic-evaluation:reading',
  classificationBasis: 'body', exclusion: { excluded: false }, body: BODY,
  spans: [{ anchorId: generationAnchorId(BASE, 0, Buffer.byteLength(BODY)), start: 0, end: Buffer.byteLength(BODY), text: BODY }] };
export const READING_QUOTE = 'The event loop reads each replica.';

const section = (id: string, title: string, paragraphs: readonly unknown[]) => ({ id, title, disposition: { kind: 'produced', assetIds: [] }, paragraphs });

/** An operator-agent dossier: one section per glossary behaviour, a long-chain diagram with long edge labels, an open question and a run
 * page. Each section's expected links are literal in the tests, so no section may share a term's first use with another's purpose. */
export function readingInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const source = READING_SOURCE;
  const paragraph = (id: string) => ({ id, text: 'x', sourceIds: [source.sourceId], children: [] });
  const chain = ['a', 'b', 'c', 'd', 'e'];
  const proseBlocks: Record<string, string> = {
    introduction: 'intro',
    // First uses in a hyphen-free form and a repeat of an earlier term; a second use links nothing.
    forms: 'Each replica copies the event loop, and each replica reads it.',
    // A new section links again: plural, capitalised and upper-case forms.
    plural: 'Replicas read the AOF. Several event-loops run.',
    // Regex characters and an entity in a term, which match as written.
    literal: 'Written in C++ at R&D.',
    // Only near-matches: inline code, longer words and a file name.
    near: 'Only `replica` as code, then subreplica, replicated and replica.conf.',
    // A term marked Unknown never links, and a non-normative block carries no entry.
    unknown: 'The mystery stays plain.',
    aside: 'A replica in an aside.',
    // A collapsed first use does not use up the visible one that follows it.
    hidden: 'Hidden replica.',
    shown: 'Visible replica.',
    // A term late in a long line, whose entry must still stay on the page.
    late: 'A long sentence of plain words runs along so that the replica.',
    // A table links no term.
    cell: 'A replica in a cell.',
  };
  const paragraphs = (...ids: string[]) => ids.map(paragraph);
  const blocks = new Map<string, unknown>(Object.entries(proseBlocks).map(([id, text]) => [id, claim(text)]));
  blocks.set('aside', { ...claim(proseBlocks['aside']!), marking: 'non-normative' });
  // The quotation is the section's only use of two terms.
  blocks.set('quoted', { marking: 'inferred', unknownReason: null, basis: 'fixture', executions: [], segments: [
    { kind: 'quotation', sourceId: source.sourceId, start: 0, end: Buffer.byteLength(READING_QUOTE), text: READING_QUOTE, anchor: anchor(source) },
  ] });
  return {
    sources: [source],
    local: {
      // The lines the introduction cites, as the render adapter records them: its citation mark shows them on focus and hover.
      citationLines: new Map([['introduction', new Map([[source.sourceId, [{ start: 1, end: 3 }]]])]]),
      draft: {
        title: 'Reading dossier', introduction: { id: 'introduction', text: 'intro', sourceIds: [source.sourceId] },
        sections: [
          section('one', 'One', paragraphs('forms')), section('two', 'Two', paragraphs('plural')), section('three', 'Three', paragraphs('literal')),
          section('four', 'Four', paragraphs('near')), section('five', 'Five', paragraphs('quoted')), section('six', 'Six', paragraphs('unknown', 'aside')),
          section('seven', 'Seven', [{ ...paragraph('collapse'), element: { kind: 'details', summary: 'More', elements: [paragraph('hidden')] } }, paragraph('shown')]),
          section('nine', 'Nine', paragraphs('late')),
          section('eight', 'Eight', [{ ...paragraph('grid'), element: { kind: 'table', caption: 'Grid', columns: ['Only'], rowHeaders: false, rows: [{ id: 'r', cells: [paragraph('cell')] }] } }]),
        ],
        diagrams: [{
          id: 'flow', sectionId: 'one', kind: 'flow', title: 'Flow', relationship: 'how it runs', disposition: { kind: 'produced', assetIds: [] },
          nodes: chain.map(id => ({ id, label: `Node ${id}`, epistemic: 'inferred', sourceIds: [source.sourceId] })),
          edges: chain.slice(1).map((id, i) => ({ id: `edge-${id}`, from: chain[i]!, to: id, label: 'hands the parsed command onward to the next stage for processing', epistemic: 'inferred', sourceIds: [source.sourceId] })),
        }, {
          // A loop wider than three columns is stacked top to bottom, one node to a row, so it fits a column at every width (syzygy-3efd.19).
          id: 'loop', sectionId: 'two', kind: 'flow', title: 'Loop', relationship: 'how it repeats', disposition: { kind: 'produced', assetIds: [] },
          nodes: chain.map(id => ({ id: `loop-${id}`, label: `Step ${id}`, epistemic: 'inferred', sourceIds: [source.sourceId] })),
          edges: [...chain.slice(1).map((id, i) => ({ id: `loop-edge-${id}`, from: `loop-${chain[i]!}`, to: `loop-${id}`, label: 'next step', epistemic: 'inferred', sourceIds: [source.sourceId] })),
            { id: 'loop-edge-parallel', from: `loop-${chain[0]!}`, to: `loop-${chain[1]!}`, label: 'also next', epistemic: 'inferred', sourceIds: [source.sourceId] },
            { id: 'loop-back', from: 'loop-e', to: 'loop-a', label: 'starts again', epistemic: 'inferred', sourceIds: [source.sourceId] }],
        }, {
          // Two layers, left to right: the parallel edge's label cannot stay where its edge puts it, so it keeps a leader.
          id: 'pair', sectionId: 'two', kind: 'flow', title: 'Pair', relationship: 'how it hands over', disposition: { kind: 'produced', assetIds: [] },
          nodes: ['x', 'y'].map(id => ({ id: `pair-${id}`, label: `Stage ${id}`, epistemic: 'inferred', sourceIds: [source.sourceId] })),
          edges: [{ id: 'pair-edge', from: 'pair-x', to: 'pair-y', label: 'hands over', epistemic: 'inferred', sourceIds: [source.sourceId] },
            { id: 'pair-edge-parallel', from: 'pair-x', to: 'pair-y', label: 'also hands over', epistemic: 'inferred', sourceIds: [source.sourceId] }],
        }],
        deepDives: [],
        unresolved: [{ question: 'What is unanswered?', reason: 'Nothing says.', references: [source.sourceId] }],
      } as unknown as LocalRenderInput['draft'],
      withheldTitle: 'Reading dossier, withheld',
      draftLayer: { state: 'editorial-draft', ruling: 'fixture-ruling', inferenceProvenance: { modelIdentity: 'fixture-model', modelVersion: null, declaredBy: 'operator', label: 'Inferred' } },
      blocks: blocks as LocalRenderInput['blocks'],
      glossary: [term('replica', 'A server that copies another.'), term('event-loop', 'The loop that serves `clients`.'), term('aof', 'The append-only file.'), term('C++', 'A language.'), term('R&D', 'Research.'),
        { ...term('mystery', 'Unsettled.'), marking: 'unknown', unknownReason: 'missing-evidence' }],
      disclosure: [{ id: 'disclosure/fixture', text: 'How it was made.', label: null }],
      sourceAnchors: new Map([[source.sourceId, anchor(source)]]),
      pages: [{ path: 'understanding.html', title: 'Understanding', intro: 'What the agent understood.', groups: [{ id: 'purpose', heading: 'Purpose', note: 'Inferred.', empty: 'None.', items: [{ id: 'understanding/purpose', marking: 'inferred', unknownReason: null, title: 'Purpose', text: 'A purpose.', details: [], sourceIds: [source.sourceId] }] }] }],
      reviewStatus: [{ id: 'review-status/fixture', text: 'Unreviewed.', label: 'Unknown' }],
    },
  };
}

/** Figure kinds (REQ-polaris-generation-034 version 2.5, syzygy-3efd.30): the reading dossier with its graph figures replaced by a
 * sequence of three participants and four messages on section one (592 x 392) and a swimlane of three lanes and five steps on section
 * two (592 x 536). One message is to its own sender, one message and one step are Unknown, and one label is long enough to wrap. */
export function figureKindsInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  const sourceIds = [READING_SOURCE.sourceId];
  const el = (id: string, label: string, epistemic = 'inferred') => ({ id, label, sourceIds, epistemic });
  const produced = { kind: 'produced', assetIds: [] };
  const draft = local.draft as unknown as Record<string, unknown>;
  return { sources, local: { ...local, draft: { ...draft, diagrams: [{
    id: 'handshake', sectionId: 'one', kind: 'sequence', title: 'Handshake', relationship: 'who asks whom', disposition: produced, nodes: [], edges: [],
    figure: { kind: 'sequence', participants: [el('client', 'Client'), el('server', 'Server'), el('store', 'Store <disk>')],
      messages: [{ ...el('m1', 'opens a connection'), from: 'client', to: 'server' }, { ...el('m2', 'reads the stored record for the key it was asked about'), from: 'server', to: 'store' },
        { ...el('m3', 'checks its cache', 'unknown'), from: 'server', to: 'server' }, { ...el('m4', 'replies'), from: 'server', to: 'client' }] },
  }, {
    id: 'release', sectionId: 'two', kind: 'swimlane', title: 'Release', relationship: 'who does each step', disposition: produced, nodes: [], edges: [],
    figure: { kind: 'swimlane', lanes: [el('dev', 'Developer'), el('ci', 'CI'), el('ops', 'Operator')],
      steps: [{ ...el('s1', 'writes the change'), lane: 'dev' }, { ...el('s2', 'opens a pull request'), lane: 'dev' }, { ...el('s3', 'runs the tests'), lane: 'ci' },
        { ...el('s4', 'tags a release', 'unknown'), lane: 'ops' }, { ...el('s5', 'watches the rollout'), lane: 'ops' }] },
  }] } as unknown as LocalRenderInput['draft'] } };
}

/** The state figure of REQ-polaris-generation-034 version 2.67's first state-figure scenario (syzygy-3efd.63) on the reading dossier's first
 * section: the states `idle`, `running` and `done`, a step, a self-loop, a back edge and a second step, every element Inferred. */
export function stateFigureInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  const sourceIds = [READING_SOURCE.sourceId];
  const el = (id: string, label: string) => ({ id, label, sourceIds, epistemic: 'inferred' });
  const move = (id: string, from: string, to: string, label: string) => ({ ...el(id, label), from, to });
  const draft = local.draft as unknown as Record<string, unknown>;
  return { sources, local: { ...local, draft: { ...draft, diagrams: [{
    id: 'run', sectionId: 'one', kind: 'state', title: 'Figure run', relationship: 'How a job moves between its states.', disposition: { kind: 'produced', assetIds: [] }, nodes: [], edges: [],
    figure: { kind: 'state', states: [el('idle', 'Idle'), el('running', 'Running'), el('done', 'Done')],
      transitions: [move('t1', 'idle', 'running', 'Start pressed'), move('t2', 'running', 'running', 'Tick'), move('t3', 'running', 'idle', 'Reset'), move('t4', 'running', 'done', 'Finished')] },
  }] } as unknown as LocalRenderInput['draft'] } };
}

/** The four HTML figure kinds (REQ-polaris-generation-034 version 2.64, syzygy-3efd.62) on the reading dossier's first section: the fixture
 * of the requirement's reflow scenario. The record `header`, stack `layers`, timeline `history` and matrix `stores` of its first two
 * scenarios, then its hard cases: a record `wide` of 32 fields whose first label is 120 unbroken letters, a timeline `eras` whose first
 * `when` is 120 unbroken letters, and a matrix `grid` of five columns and 20 rows of five cells. */
export function htmlFiguresInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  const sourceIds = [READING_SOURCE.sourceId];
  const el = (id: string, label: string, epistemic = 'inferred') => ({ id, label, sourceIds, epistemic });
  const kinded = (id: string, kind: string, title: string, figure: Record<string, unknown>) => ({ id, sectionId: 'one', kind, title, relationship: `how ${id} reads`,
    disposition: { kind: 'produced', assetIds: [] }, nodes: [], edges: [], figure: { kind, ...figure } });
  const draft = local.draft as unknown as Record<string, unknown>;
  return { sources, local: { ...local, draft: { ...draft, diagrams: [
    kinded('header', 'record', 'Header', { fields: [el('f-magic', 'magic (4 bytes)'), el('f-length', 'length (2 bytes)'), el('f-flags', 'flags', 'unknown')] }),
    kinded('layers', 'stack', 'Layers', { layers: [el('l-cli', 'CLI'), el('l-core', 'Core')] }),
    kinded('history', 'timeline', 'History', { events: [{ ...el('e-1', 'First release'), when: 'v1.0' }, { ...el('e-2', 'Plugins'), when: 'v2.0' }] }),
    kinded('stores', 'matrix', 'Stores', { columns: [el('k-sqlite', 'SQLite'), el('k-pg', 'Postgres')],
      rows: [{ ...el('r-writers', 'Concurrent writers'), cells: [el('x-one', 'One'), el('x-many', 'Many')] }] }),
    kinded('wide', 'record', 'Wide', { fields: Array.from({ length: 32 }, (_, k) => el(`w-${k}`, k === 0 ? 'a'.repeat(120) : `field ${k}`)) }),
    kinded('eras', 'timeline', 'Eras', { events: [{ ...el('t-1', 'Founding'), when: 'b'.repeat(120) }, { ...el('t-2', 'Growth'), when: '2024-03' }] }),
    kinded('grid', 'matrix', 'Grid', { columns: Array.from({ length: 5 }, (_, c) => el(`g-c${c}`, `Option ${c + 1}`)),
      rows: Array.from({ length: 20 }, (_, r) => ({ ...el(`g-r${r}`, `Criterion ${r + 1}`), cells: Array.from({ length: 5 }, (_, c) => el(`g-${r}-${c}`, `Answer ${r + 1}.${c + 1}`)) })) }),
  ] } as unknown as LocalRenderInput['draft'] } };
}

/** A figure walk (REQ-polaris-generation-034 version 2.40, syzygy-3efd.88) over the reading dossier's flow on section one: the five-node chain
 * `a` to `e`, its node `b` citing lines 1 to 1 of the reading source and `d` withheld, walked in three steps, `b`, `e` and `d`, each with the
 * section's one paragraph `forms`. */
export function walkInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  return { sources, local: { ...local,
    citationLines: new Map([...(local.citationLines ?? new Map()), ['b', new Map([[READING_SOURCE.sourceId, [{ start: 1, end: 1 }]]])]]),
    withheldElements: new Map([['d', { sources: 1, named: [] }]]),
    walks: new Map([['flow', [{ node: 'b', block: 'forms' }, { node: 'e', block: 'forms' }, { node: 'd', block: 'forms' }]]]),
  } };
}

/** A containment (REQ-polaris-generation-034 version 2.23, syzygy-3efd.31) on the reading dossier's first section: two top-level groups, the
 * first holding two (one of them holding one more, Unknown), so its drawing is 408 px wide and three levels deep. */
export function containmentInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  const sourceIds = [READING_SOURCE.sourceId];
  const g = (id: string, label: string, children: unknown[] = [], epistemic = 'inferred') => ({ id, label, sourceIds, epistemic, children });
  const draft = local.draft as unknown as Record<string, unknown>;
  return { sources, local: { ...local, draft: { ...draft, diagrams: [{
    id: 'workspace', sectionId: 'one', kind: 'containment', title: 'Workspace', relationship: 'what sits inside what', disposition: { kind: 'produced', assetIds: [] }, nodes: [], edges: [],
    figure: { kind: 'containment', groups: [g('apps', 'Applications', [g('web', 'Web front end', [g('router', 'Router', [], 'unknown')]), g('cli', 'Command line')]), g('packages', 'Packages')] },
  }] } as unknown as LocalRenderInput['draft'] } };
}

/** The computed map pages (REQ-polaris-generation-034 version 2.9, syzygy-3efd.70): the reading dossier with a derived structure of one
 * top-level directory and manifest facts of one package and one workflow, so `maps/directories.html`, `maps/units.html` and `maps/ci.html`
 * each draw one figure (the CI map: `test` needs `build`). */
export function computedMapsInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  const revision = 'e'.repeat(40);
  const base = { rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null } as const;
  const derivedStructure: LocalDerivedStructure = {
    state: 'derived', revision, recordRevision: revision, capturedAt: '2026-11-22T08:00:00.000Z', recordText: '{}\n', sha256: 'f'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
    facts: [
      { id: '_tree-root', fact: 'tree-root', ...base, path: '.', count: 2, to: null },
      { id: '_tree-unit-1', fact: 'top-level-unit', ...base, path: 'src', count: 9, to: null },
      { id: '_tree-contains-1', fact: 'contains', ...base, path: 'src', count: null, to: '_tree-unit-1' },
    ],
    tree: { files: 11, rootFiles: 2, unitsListed: 1, unitFiles: 9, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
  };
  const WF = 'github-actions-workflow', NPM = 'npm-package-manifest';
  const recognizer = (rule: string, counts: Partial<LocalManifestRecognizerEntry> = {}): LocalManifestRecognizerEntry => ({
    rule, ruleVersion: 1, label: 'inferred', candidates: 0, secretPathsLeftOut: 0, setApart: 0, inferred: 0, unknown: 0, valuesLeftOut: 0, facts: 0, files: [], filesNotListed: 0, ...counts,
  });
  const fact = (k: number, kind: string, rule: string, path: string, members: Record<string, string | null>): LocalManifestFact => ({
    id: `_manifest-${k}`, fact: kind, rule, ruleVersion: 1, path, lines: [k, k], ...members, epistemic: 'inferred',
  });
  const file = (path: string, facts: number) => ({ path, epistemic: 'inferred' as const, unknownReason: null, parseFault: null, facts, valuesLeftOut: 0 });
  const ci = '.github/workflows/ci.yml';
  const manifestFacts: LocalRenderInput['manifestFacts'] = {
    format: 'polaris-dossier-manifest-facts/2', state: 'derived', screeningPolicy: { policyId: 'POLARIS-DOSSIER-SCREENING-POLICY', policyVersion: '2.0.0', sha256: 'a'.repeat(64) }, factsNotListed: 0,
    facts: [
      fact(1, 'workflow', WF, ci, { name: 'CI' }), fact(2, 'job', WF, ci, { job: 'build' }), fact(3, 'job', WF, ci, { job: 'test' }),
      fact(4, 'job-needs', WF, ci, { from: 'test', to: 'build' }), fact(5, 'package', NPM, 'src/package.json', { name: 'app' }),
    ],
    recognizers: [
      recognizer(NPM, { candidates: 1, inferred: 1, facts: 1, files: [file('src/package.json', 1)] }),
      recognizer('cargo-manifest'), recognizer('python-project-manifest'), recognizer('go-module-manifest'),
      recognizer(WF, { candidates: 1, inferred: 1, facts: 4, files: [file(ci, 4)] }),
      recognizer('compose-file'), recognizer('kubernetes-manifest'), recognizer('terraform-configuration'), recognizer('makefile'), recognizer('cmake-lists'),
    ],
    remainder: {
      files: 11, secretPathsLeftOut: 0, candidates: 2, notCandidates: 9,
      places: [{ place: null, files: 2, notCandidates: 2 }, { place: 'src', files: 9, notCandidates: 7 }],
      placesNotListed: 0, filesInPlacesNotListed: 0, notCandidatesInPlacesNotListed: 0,
    },
  };
  return { sources, local: { ...local, derivedStructure, manifestFacts } };
}

/** One deep dive for a why-only Pole, another for a Pole with its own page, and the computed map routes. */
export function navigationInput(): ReturnType<typeof readingInput> {
  const { local, sources } = computedMapsInput();
  const draft = local.draft as unknown as Record<string, unknown>;
  const blocks = new Map(local.blocks);
  const deepDives = [
    { id: 'why-detail', sectionId: 'one', title: 'Purpose detail' },
    { id: 'words-detail', sectionId: 'two', title: 'Words detail' },
  ].map(dive => {
    const paragraph = `${dive.id}-paragraph`;
    blocks.set(paragraph, claim(dive.title));
    return { ...dive, paragraphs: [{ id: paragraph, text: dive.title, sourceIds: [READING_SOURCE.sourceId], children: [] }], disposition: { kind: 'produced', assetIds: [] } };
  });
  return { sources, local: {
    ...local, blocks, draft: { ...draft, deepDives } as unknown as LocalRenderInput['draft'],
    poles: { whySection: 'one', poles: [
      { label: 'Why it exists', sections: ['one'] },
      { label: 'Words', sections: ['two', 'three', 'four'] },
      { label: 'The rest', sections: ['five', 'six', 'seven', 'nine', 'eight'] },
    ] },
  } };
}

/** Pole hue as identity (syzygy-5dhm.56): the navigation dossier with a set of three cards in the why section (Pole 1, drawn on the
 * landing page), in section two (Pole 2's page) and in the deep dive on section two, a figure homed on that deep dive, and a figure
 * homed on the overview, which belongs to no Pole. */
export function poleHueInput(): ReturnType<typeof readingInput> {
  const { local, sources } = navigationInput();
  const draft = local.draft as unknown as { sections: { id: string; paragraphs: unknown[] }[]; deepDives: { id: string; paragraphs: unknown[] }[]; diagrams: unknown[] };
  const blocks = new Map(local.blocks);
  const cards = (at: string) => {
    const items = ['first', 'second', 'third'].map(n => {
      blocks.set(`${at}-card-${n}`, claim(`Card ${n} of ${at}.`));
      return { label: `${at} ${n}`, body: { id: `${at}-card-${n}`, text: 'x', sourceIds: [READING_SOURCE.sourceId], children: [] } };
    });
    blocks.set(`${at}-cards`, claim(`The cards of ${at}.`));
    return { id: `${at}-cards`, text: 'x', sourceIds: [READING_SOURCE.sourceId], children: [], element: { kind: 'cards', items } };
  };
  const figure = (id: string, sectionId: string, home: unknown) => ({
    id, sectionId, home, kind: 'flow', title: `Figure ${id}`, relationship: 'how it goes', disposition: { kind: 'produced', assetIds: [] },
    nodes: ['p', 'q'].map(n => ({ id: `${id}-${n}`, label: `Node ${n}`, epistemic: 'inferred', sourceIds: [READING_SOURCE.sourceId] })),
    edges: [{ id: `${id}-edge`, from: `${id}-p`, to: `${id}-q`, label: 'then', epistemic: 'inferred', sourceIds: [READING_SOURCE.sourceId] }],
  });
  return { sources, local: { ...local, blocks, draft: {
    ...draft,
    sections: draft.sections.map(s => s.id === 'one' || s.id === 'two' ? { ...s, paragraphs: [...s.paragraphs, cards(s.id)] } : s),
    deepDives: draft.deepDives.map(d => d.id === 'words-detail' ? { ...d, paragraphs: [...d.paragraphs, cards(d.id)] } : d),
    diagrams: [...draft.diagrams, figure('dive-figure', 'two', { kind: 'deep-dive', id: 'words-detail' }), figure('overview-figure', '', { kind: 'overview' })],
  } as unknown as LocalRenderInput['draft'] } };
}

/** The hero's regions (version 2.59, syzygy-3efd.61): `poleHueInput`'s overview figure as the hero, its node p a region of the Pole `Words`
 * (index 1, its own page `poles/2.html`) and its node q a region of `Why it exists` (index 0, the why section's Pole, with no page). */
export function heroPolesInput(): ReturnType<typeof readingInput> {
  const { local, sources } = poleHueInput();
  return { sources, local: { ...local, hero: { form: 'figure', diagram: 'overview-figure' },
    heroRegions: new Map([['overview-figure-p', 1], ['overview-figure-q', 0]]) } };
}

/** A hero box with both a Pole link and a zoom link (version 2.59, review R-HEROPOLES-SPEC-1 finding 4): `heroPolesInput` with the deep
 * dive's figure a container view of node p, so p's box also holds a zoom link, and Pole 2 renamed to a label far wider than p's box. */
export function heroPolesZoomInput(): ReturnType<typeof readingInput> {
  const { local, sources } = heroPolesInput();
  const poles = local.poles!;
  return { sources, local: { ...local,
    poles: { ...poles, poles: poles.poles.map((pole, i) => (i === 1 ? { ...pole, label: 'Words, names and the long vocabulary of every layer' } : pole)) },
    viewLevels: new Map([['dive-figure', { level: 'container', scope: 'overview-figure-p' }]]) } };
}

function lineCitationFixture(body: string, introduction: readonly { start: number; end: number }[], forms: readonly { start: number; end: number }[]) {
  const input = readingInput();
  const { repositoryId, revision, evaluationId } = READING_SOURCE;
  const pieces = generationSourcesForBody({ repositoryId, revision, evaluationId, sourceId: 'src-9876543210fedcba98765432',
    objectId: gitBlobObjectId(body), path: 'docs/settings.conf', body });
  const first = pieces[0]!;
  const sourceAnchors = new Map(input.local.sourceAnchors);
  for (const piece of pieces) sourceAnchors.set(piece.sourceId, anchor(piece));
  const citationLines = new Map(input.local.citationLines);
  citationLines.set('introduction', new Map([[first.sourceId, introduction]]));
  citationLines.set('forms', new Map([[first.sourceId, forms]]));
  const draft = { ...input.local.draft,
    introduction: { ...input.local.draft.introduction, sourceIds: [first.sourceId] },
    sections: input.local.draft.sections.map(entry => ({ ...entry, paragraphs: entry.paragraphs.map(p => p.id === 'forms' ? { ...p, sourceIds: [first.sourceId] } : p) })),
  };
  return { local: { ...input.local, draft, sourceAnchors, citationLines }, sources: [...input.sources, ...pieces] };
}

/** Long plain text with distinguishable LF, CRLF, and bare CR line ends. Every line is synthetic. */
export function lineCitationInput() {
  const body = Array.from({ length: 2100 }, (_, index) => {
    const ending = index % 3 === 0 ? '\r\n' : index % 3 === 1 ? '\r' : '\n';
    return `# synthetic option ${index + 1}: local documentation${ending}`;
  }).join('');
  return lineCitationFixture(body, [{ start: 1200, end: 1202 }, { start: 1207, end: 1208 }], [{ start: 1204, end: 1205 }]);
}

/** 100 UTF-8 bytes per line, so the production source-piece boundary lies exactly after line 1000. */
export function splitLineCitationInput() {
  const body = Array.from({ length: 1200 }, (_, index) => `# synthetic setting ${index + 1}`.padEnd(99, ' ') + '\n').join('');
  return lineCitationFixture(body, [{ start: 999, end: 1002 }], [{ start: 998, end: 1004 }]);
}

/** View levels and zoom links (REQ-polaris-generation-034 version 2.50, syzygy-3efd.39) over the reading dossier: its flow on section one
 * becomes a context view about node `b`, and a deep dive `runtime` of section one draws `parts`, a container view about `b`, so `b`'s zoom
 * target is `parts` on `deep-dives/runtime.html`. With `walked`, the flow also carries the walk of `walkInput`. */
export function zoomInput(walked = false): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = walked ? walkInput() : readingInput();
  const sourceIds = [READING_SOURCE.sourceId];
  const draft = local.draft as unknown as Record<string, unknown>;
  const parts = { id: 'parts', sectionId: 'one', home: { kind: 'deep-dive', id: 'runtime' }, kind: 'boundary', title: 'Parts of <b>', relationship: 'what b is built of',
    disposition: { kind: 'produced', assetIds: [] },
    nodes: [{ id: 'p1', label: 'Part one', epistemic: 'inferred', sourceIds }, { id: 'p2', label: 'Part two', epistemic: 'inferred', sourceIds }],
    edges: [{ id: 'p-edge', from: 'p1', to: 'p2', label: 'feeds', epistemic: 'inferred', sourceIds }] };
  const dive = { id: 'runtime', title: 'Runtime', sectionId: 'one', disposition: { kind: 'produced', assetIds: [] }, paragraphs: [{ id: 'dive-p', text: 'x', sourceIds, children: [] }] };
  const blocks = new Map(local.blocks as ReadonlyMap<string, unknown>);
  blocks.set('dive-p', { marking: 'inferred', unknownReason: null, basis: 'fixture', executions: [], segments: [{ kind: 'prose', text: 'The runtime holds two parts.' }] });
  return { sources, local: { ...local, blocks: blocks as LocalRenderInput['blocks'],
    draft: { ...draft, diagrams: [...(draft['diagrams'] as unknown[]), parts], deepDives: [dive] } as unknown as LocalRenderInput['draft'],
    viewLevels: new Map([['flow', { level: 'context', scope: 'b' }], ['parts', { level: 'container', scope: 'b' }]]) } };
}

/** A walked figure and a zoom-only figure on one page (version 2.50, review R39 finding 6): `zoomInput(true)`, whose `flow` carries the walk
 * on section one, with a second figure `more` on the same section, unwalked, which draws `b` and so carries a zoom-only layer. */
export function zoomMixedInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = zoomInput(true);
  const sourceIds = [READING_SOURCE.sourceId];
  const draft = local.draft as unknown as Record<string, unknown>;
  const more = { id: 'more', sectionId: 'one', kind: 'boundary', title: 'More of b', relationship: 'what b talks to', disposition: { kind: 'produced', assetIds: [] },
    nodes: [{ id: 'b', label: 'Node b', epistemic: 'inferred', sourceIds }, { id: 'm-peer', label: 'Peer', epistemic: 'inferred', sourceIds }],
    edges: [{ id: 'm-peer-edge', from: 'b', to: 'm-peer', label: 'talks to', epistemic: 'inferred', sourceIds }] };
  // `b` is one element both views select (version 2.24): its claim renders once, in `flow`, and `more` lists it as shown there.
  const element = (id: string, views: string[]) => ({ id, type: 'service', parent: null, views });
  const model = { elements: [...['a', 'c', 'd', 'e'].map(id => element(id, ['flow'])), element('b', ['flow', 'more']), element('m-peer', ['more']),
    element('p1', ['parts']), element('p2', ['parts'])], relationships: [] };
  return { sources, local: { ...local, model, draft: { ...draft, diagrams: [...(draft['diagrams'] as unknown[]), more] } as unknown as LocalRenderInput['draft'] } };
}

/** A containment's layer (version 2.50): `containmentInput`'s workspace with `web` the scope of a component view `inside-web` on section
 * two, so the containment's box for `web` links to `#figure-inside-web` on that section's page. */
export function zoomContainmentInput(): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = containmentInput();
  const sourceIds = [READING_SOURCE.sourceId];
  const draft = local.draft as unknown as Record<string, unknown>;
  const inside = { id: 'inside-web', sectionId: 'two', kind: 'boundary', title: 'Inside the web front end', relationship: 'what web holds', disposition: { kind: 'produced', assetIds: [] },
    nodes: [{ id: 'm1', label: 'Module one', epistemic: 'inferred', sourceIds }, { id: 'm2', label: 'Module two', epistemic: 'inferred', sourceIds }],
    edges: [{ id: 'm-edge', from: 'm1', to: 'm2', label: 'imports', epistemic: 'inferred', sourceIds }] };
  return { sources, local: { ...local, draft: { ...draft, diagrams: [...(draft['diagrams'] as unknown[]), inside] } as unknown as LocalRenderInput['draft'],
    viewLevels: new Map([['inside-web', { level: 'component', scope: 'web' }]]) } };
}

/** A numbered code excerpt (REQ-polaris-generation-034 version 2.54, syzygy-3efd.33) on section one of the reading dossier: `src/pool.ts`
 * lines 10 to 20, whose line 15 is wider than a phone, highlighted on lines 12 to 13 and 18 and noted on 12 and 18, the notes naming the
 * section's paragraphs `p-pool` and `p-free`. With `split`, the excerpt's bytes are two quotation parts, the first ending inside line 15,
 * as the render adapter gives them where a source piece ends there. */
export const POOL_LINES: readonly string[] = Array.from({ length: 25 }, (_, k) => (k + 1 === 15
  ? 'export const slot15 = \'a slot of the pool whose name runs long enough to scroll the frame at a phone width, and then some more\';'
  : `export const slot${k + 1} = ${k + 1};`));
/** How the excerpt's lines are written (review R33-code finding 7): with line feeds; with CRLF; each between tabs; with its first or its
 * last line empty; with no line feed after line 20, the blob's last; with line 11 600 characters long; or `sixty`, an excerpt of lines 1 to
 * 60 of a 65-line blob, highlighted also on 59 to 60, so a pitch that drifted per line would show at its foot. */
export type ExcerptVariant = 'lf' | 'crlf' | 'tabs' | 'empty-first' | 'empty-last' | 'no-final-newline' | 'long-line' | 'sixty';
/** The excerpt's first and last lines and its highlights, for a variant. */
export const excerptShape = (variant: ExcerptVariant): { readonly startLine: number; readonly endLine: number; readonly highlights: readonly { readonly startLine: number; readonly endLine: number }[] } =>
  (variant === 'sixty'
    ? { startLine: 1, endLine: 60, highlights: [{ startLine: 12, endLine: 13 }, { startLine: 18, endLine: 18 }, { startLine: 59, endLine: 60 }] }
    : { startLine: 10, endLine: 20, highlights: [{ startLine: 12, endLine: 13 }, { startLine: 18, endLine: 18 }] });
/** The blob's lines for a variant, before any line ending. */
export function poolLines(variant: ExcerptVariant): string[] {
  const count = variant === 'sixty' ? 65 : variant === 'no-final-newline' ? 20 : POOL_LINES.length;
  return Array.from({ length: count }, (_, k) => {
    const text = POOL_LINES[k] ?? `export const slot${k + 1} = ${k + 1};`;
    if (variant === 'tabs') return `\t${text}\t`;
    if ((variant === 'empty-first' && k + 1 === 10) || (variant === 'empty-last' && k + 1 === 20)) return '';
    if (variant === 'long-line' && k + 1 === 11) return `export const slot11 = '${'w'.repeat(574)}';`;
    return text;
  });
}
export function codeExcerptInput(split = false, variant: ExcerptVariant = 'lf'): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  const ending = variant === 'crlf' ? '\r\n' : '\n';
  const lines = poolLines(variant);
  const shape = excerptShape(variant);
  const body = variant === 'no-final-newline' ? lines.join(ending) : lines.map((text) => `${text}${ending}`).join('');
  const base = { repositoryId: 'synthetic:reading', revision: REVISION, path: 'src/pool.ts', objectId: gitBlobObjectId(body) };
  const size = Buffer.byteLength(body);
  const pool: GenerationSource = { ...base, sourceId: 'src-00000000000000000000pool', evaluationId: 'synthetic-evaluation:pool', classificationBasis: 'body',
    exclusion: { excluded: false }, body, spans: [{ anchorId: generationAnchorId(base, 0, size), start: 0, end: size, text: body }] };
  const offset = (line: number): number => Math.min(size, Buffer.byteLength(lines.slice(0, line - 1).map((text) => `${text}${ending}`).join('')));
  const start = offset(shape.startLine), end = offset(shape.endLine + 1), cut = offset(15) + 30;
  const part = (from: number, to: number) => ({ kind: 'quotation' as const, sourceId: pool.sourceId, start: from, end: to,
    text: Buffer.from(body).subarray(from, to).toString('utf8'), anchor: { ...anchor(pool), fragment: `${from}-${to}` } });
  const parts = split ? [part(start, cut), part(cut, end)] : [part(start, end)];
  const sourceIds = [READING_SOURCE.sourceId];
  const draft = local.draft as unknown as Record<string, unknown>;
  const sections = draft['sections'] as Record<string, unknown>[];
  const excerpt = { id: 'x', text: '', sourceIds: [], children: [], element: { kind: 'code', language: 'TypeScript', path: 'src/pool.ts', startLine: shape.startLine, endLine: shape.endLine, parts } };
  const one = { ...sections[0]!, paragraphs: [{ id: 'p-pool', text: 'x', sourceIds, children: [] }, { id: 'p-free', text: 'x', sourceIds, children: [] }, excerpt] };
  const blocks = new Map(local.blocks as ReadonlyMap<string, unknown>);
  blocks.set('p-pool', claim('The pool hands out slots.'));
  blocks.set('p-free', claim('A freed slot goes back to the pool.'));
  return { sources: [...sources, pool], local: { ...local, blocks: blocks as LocalRenderInput['blocks'],
    sourceAnchors: new Map([...local.sourceAnchors, [pool.sourceId, anchor(pool)]]),
    draft: { ...draft, sections: [one, ...sections.slice(1)] } as unknown as LocalRenderInput['draft'],
    codeMarks: new Map([['x', { highlights: [...shape.highlights], notes: [{ line: 12, block: 'p-pool' }, { line: 18, block: 'p-free' }] }]]) } };
}

/** Reading depth (REQ-polaris-generation-034 version 2.65, syzygy-3efd.51) over the reading dossier, its sections replaced by one, `s1`, with
 * a deep dive `dd`. `plain` is the first depth scenario: own paragraphs `p1` and `p2`, a produced flow `f1`, and a subsection `q1` whose
 * answer `a1` and one paragraph `p3` are Inferred. `promoted` is the second, its markings those the render gives once a counted review has
 * judged `p1`, `p3`, `p4` and `p6` supported and not `p5`: own paragraphs `p1`, `p2` (Unknown) and `p5` (Unknown, not supported), an
 * omitted `f2`, a produced `f3` with one Unknown node, and `q1`'s paragraphs `p3` (one Unknown child), `p4`, a table `t1` with one Unknown
 * cell and `p6`; `withheld` is `promoted` with `p4` a withheld item. The review repairs of #1083 add five variants of `plain`: `callout`
 * marks `p1` worth knowing; `notices` adds an unresolved `fu` and a produced `fd` homed on the deep dive `gone`, which has no page; `shared`
 * makes `f1`'s first node `m` an Unknown element of the model that a second flow `f4` also draws; `term` writes the Unknown glossary term
 * `mystery` into `p2` and adds `p7`, which uses the Inferred term `replica`; and `framing` makes `p2` a non-normative block a secret detector matched and adds `p8`, a
 * non-normative block it did not. `depth` false renders the same draft as
 * schema v20 does. */
export type DepthVariant = 'plain' | 'promoted' | 'withheld' | 'callout' | 'notices' | 'shared' | 'term' | 'framing';
export function depthInput(variant: DepthVariant = 'plain', depth = true): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  const sourceIds = [READING_SOURCE.sourceId];
  const paragraph = (id: string, children: readonly unknown[] = []) => ({ id, text: 'x', sourceIds, children });
  const unknown = (text: string) => ({ ...claim(text), marking: 'unknown' as const, unknownReason: 'missing-evidence' });
  const blocks = new Map<string, unknown>([
    ['introduction', claim('intro')], ['a1', claim('The answer stands alone.')], ['p1', claim('The point of the section.')], ['p2', claim('A second paragraph.')],
    ['p3', claim('A subsection paragraph.')], ['d1', claim('Deeper words.')],
  ]);
  const node = (id: string, epistemic = 'inferred') => ({ id, label: `Node ${id}`, epistemic, sourceIds });
  const flow = (id: string, nodes: readonly ReturnType<typeof node>[]) => ({ id, sectionId: 's1', kind: 'flow', title: `Flow ${id}`, relationship: `how ${id} runs`,
    disposition: { kind: 'produced', assetIds: [] }, nodes, edges: [{ id: `${id}-edge`, from: nodes[0]!.id, to: nodes[1]!.id, label: 'next', epistemic: 'inferred', sourceIds }] });
  let own: unknown[] = [paragraph('p1'), paragraph('p2')];
  let subsection: unknown[] = [paragraph('p3')];
  let diagrams: unknown[] = [flow('f1', [node('f1-a'), node('f1-b')])];
  if (variant === 'promoted' || variant === 'withheld') {
    blocks.set('p2', unknown('Nothing says.'));
    blocks.set('p5', unknown('Not supported.'));
    blocks.set('p3c', unknown('No source says how.'));
    blocks.set('p4', variant === 'withheld'
      ? { ...unknown('Withheld item'), unknownReason: 'excluded-content', withheld: { sources: 1, named: [] } } : claim('A fourth paragraph.'));
    blocks.set('t1', claim('A table.'));
    blocks.set('t1-a', claim('Known.'));
    blocks.set('t1-b', unknown('Not known.'));
    blocks.set('p6', claim('A sixth paragraph.'));
    own = [paragraph('p1'), paragraph('p2'), paragraph('p5')];
    subsection = [paragraph('p3', [paragraph('p3c')]), paragraph('p4'),
      { ...paragraph('t1'), element: { kind: 'table', caption: 'Table', columns: ['Kind'], rowHeaders: false, rows: [{ id: 'r1', cells: [paragraph('t1-a')] }, { id: 'r2', cells: [paragraph('t1-b')] }] } },
      paragraph('p6')];
    diagrams = [{ id: 'f2', sectionId: 's1', kind: 'flow', title: 'Flow f2', relationship: 'how f2 runs', nodes: [], edges: [],
      disposition: { kind: 'omitted', reason: 'No source shows it.', references: [] } }, flow('f3', [node('f3-a'), node('f3-b', 'unknown')])];
  }
  const dives: unknown[] = [{ id: 'dd', title: 'Inside section one', sectionId: 's1', paragraphs: [paragraph('d1')], disposition: { kind: 'produced', assetIds: [] } }];
  let extra: Partial<LocalRenderInput> = {};
  if (variant === 'callout') extra = { worthKnowing: { blockIds: ['p1'], nonePoles: [] } };
  if (variant === 'notices') {
    diagrams = [...diagrams, { id: 'fu', sectionId: 's1', kind: 'flow', title: 'Flow fu', relationship: 'how fu runs', nodes: [], edges: [],
      disposition: { kind: 'unresolved', reason: 'No renderer for it.', references: [] } },
    { ...flow('fd', [node('fd-a'), node('fd-b')]), home: { kind: 'deep-dive', id: 'gone' } }];
    dives.push({ id: 'gone', title: 'A dive not written', sectionId: 's1', paragraphs: [], disposition: { kind: 'omitted', reason: 'No source shows it.', references: [] } });
  }
  if (variant === 'shared') {
    diagrams = [flow('f1', [node('m', 'unknown'), node('f1-b')]), flow('f4', [node('m', 'unknown'), node('f4-b')])];
    extra = { model: { elements: [{ id: 'm', type: 'module', parent: null, views: ['f1', 'f4'] }], relationships: [] } };
  }
  if (variant === 'term') {
    blocks.set('p2', claim('The mystery remains.'));
    blocks.set('p7', claim('A replica follows.'));
    own = [...own, paragraph('p7')];
  }
  if (variant === 'framing') {
    blocks.set('p2', { ...claim('[withheld: a secret detector matches this text]'), marking: 'non-normative', secretMatched: true });
    blocks.set('p8', { ...claim('A comparison, framed.'), marking: 'non-normative' });
    own = [...own, paragraph('p8')];
  }
  const draft = local.draft as unknown as Record<string, unknown>;
  return { sources, local: { ...local, ...extra, blocks: blocks as LocalRenderInput['blocks'], citationLines: new Map(), ...(depth ? { readingDepth: true as const } : {}),
    draft: { ...draft, unresolved: [], diagrams,
      sections: [{ ...section('s1', 'Section one', own), subsections: [{ id: 'q1', title: 'What is the question?', answer: { id: 'a1', text: 'x', sourceIds }, paragraphs: subsection }] }],
      deepDives: dives,
    } as unknown as LocalRenderInput['draft'] } };
}

/** The running example (REQ-polaris-generation-034 version 2.66, syzygy-3efd.54) over the reading dossier, its sections replaced by the
 * first running-example scenario's, as render.ts hands them to the site once a counted review has judged every block supported: Poles
 * `Storage` (`store`) and `Why` (the why section `why` alone); `why` holds `e1`, `store` holds `e2` and the subsections `q1` (holding `e3`)
 * and `q2` (none), each answered. `example` is the render input's `runningExample`, absent where undefined. `analogy` adds to `store`, after
 * `e2`, the analogy `a1` of the non-normative likeness `l1` and the Inferred limit `m1`; `extra` adds the section `find` as a third Pole,
 * `Search`. `withheld` renders `e2` as a withheld item; `depth` renders under reading depth. */
export function exampleInput(options: {
  readonly example?: NonNullable<LocalRenderInput['runningExample']>; readonly analogy?: boolean; readonly extra?: boolean; readonly withheld?: boolean;
  readonly depth?: boolean; readonly unknownLimit?: boolean;
} = {}): { readonly local: LocalRenderInput; readonly sources: readonly GenerationSource[] } {
  const { local, sources } = readingInput();
  const sourceIds = [READING_SOURCE.sourceId];
  const paragraph = (id: string) => ({ id, text: 'x', sourceIds, children: [] });
  const blocks = new Map<string, unknown>([
    ['introduction', claim('intro')], ['e1', claim('A note is written once.')], ['e2', claim('The store appends the note.')], ['e3', claim('The note lands in the log.')],
    ['qa1', claim('In the log.')], ['qa2', claim('On save.')], ['f1', claim('Search reads the index.')],
  ]);
  if (options.withheld === true) blocks.set('e2', { ...claim('Withheld item'), marking: 'unknown', unknownReason: 'excluded-content', withheld: { sources: 1, named: [] } });
  const store: unknown[] = [paragraph('e2')];
  if (options.analogy === true) {
    blocks.set('l1', { ...claim('Like a ledger kept in ink.'), marking: 'non-normative' });
    blocks.set('m1', options.unknownLimit === true ? { ...claim('Nothing says where.'), marking: 'unknown', unknownReason: 'missing-evidence' } : claim('Unlike ink, the log is compacted.'));
    store.push({ id: 'a1', text: '', sourceIds: [], children: [], element: { kind: 'analogy', likeness: { id: 'l1', text: 'x', sourceIds: [] }, limit: { id: 'm1', text: 'x', sourceIds } } });
  }
  const answer = (id: string) => ({ id, text: 'x', sourceIds });
  const sections = [
    section('why', 'Why it exists', [paragraph('e1')]),
    { ...section('store', 'Storage', store), subsections: [
      { id: 'q1', title: 'Where is a note kept?', answer: answer('qa1'), paragraphs: [paragraph('e3')] },
      { id: 'q2', title: 'When is a note written?', answer: answer('qa2'), paragraphs: [] },
    ] },
    ...(options.extra === true ? [section('find', 'Search', [paragraph('f1')])] : []),
  ];
  const draft = local.draft as unknown as Record<string, unknown>;
  return { sources, local: {
    ...local, blocks: blocks as LocalRenderInput['blocks'], citationLines: new Map(),
    ...(options.depth === false ? {} : { readingDepth: true as const }),
    ...(options.example === undefined ? {} : { runningExample: options.example }),
    poles: { whySection: 'why', poles: [{ label: 'Storage', sections: ['store'] }, { label: 'Why', sections: ['why'] }, ...(options.extra === true ? [{ label: 'Search', sections: ['find'] }] : [])] },
    draft: { ...draft, unresolved: [], diagrams: [], sections, deepDives: [] } as unknown as LocalRenderInput['draft'],
  } };
}
