import { describe, expect, it } from 'vitest';
import { checkDraftShape, draftSchemaDocument, LOCAL_DRAFT_SCHEMA_VERSION_V29, localDraftSchema, localInventorySchema, termDraftSchema, introductionDraftSchema } from './draft-schema.js';

// syzygy-qkea.6 (S5): the local-agent draft schema (design "The local-agent draft schema"). A hand-built valid draft passes; each
// mutation below breaks one labelling, citation, revision or limit rule and must be refused at the path named. Expected paths and
// messages are literals.

const REV = '498ecd0d6d007db11ddb3aea9428552598a78622';
const SCHEMA = localDraftSchema({ pinnedRevision: REV, maxQuestions: 1 });
const cite = (id: string) => ({ id, path: 'docs/guide.md', startLine: 3, endLine: 9 });
const inferred = (id: string) => ({ id, label: 'inferred', basis: 'source', text: 'The tool renders pages.', citations: [cite(`${id}-c`)], quotations: [] });
const item = (id: string) => ({ id, label: 'inferred', statement: 'A statement.', scope: 'The whole tool.', citations: [cite(`${id}-c`)] });
const UNDERSTANDING = ['purpose', 'beneficiary', 'proposition', 'capabilities', 'components', 'choices', 'tradeOffs', 'limits', 'terminology', 'contradictions', 'openQuestions'];

const valid = (): Record<string, unknown> => ({
  schemaVersion: 'polaris-dossier-local-draft-v2',
  pinnedRevision: REV,
  sessionId: 'authoring-session-1',
  title: 'A tool',
  introduction: inferred('intro'),
  understanding: Object.fromEntries(UNDERSTANDING.map((key) => [key, [item(`u-${key}`)]])),
  sections: [{
    id: 'core-ideas', title: 'Core ideas',
    paragraphs: [{ ...inferred('p1'), quotations: ['p1-c'], text: 'The project states: "renders pages"', children: [
      { id: 'p1a', label: 'unknown', reason: 'missing-evidence', text: 'No source says how.', citations: [] },
      { id: 'p1b', label: 'non-normative', text: 'Read on.' },
      { id: 'p1c', label: 'inferred', basis: 'execution', executionIds: ['e1'], text: 'The build passes.', citations: [cite('p1c-c')], quotations: [] },
    ] }],
    disposition: { kind: 'produced', assetIds: ['core-ideas'] },
  }],
  diagrams: [],
  deepDives: [],
  unresolved: [{ id: 'q1', question: 'Why?', reason: 'Not stated.', citations: [] }],
  discovery: { inspected: ['README.md'], selected: [{ path: 'README.md', reason: 'Overview.' }], excluded: [], unresolved: [], deferred: [], stoppingReason: 'Topics answered.' },
  clarifications: [{ id: 'c1', question: 'Audience?', evidence: [], consequence: 'Tone.', options: ['Operators'], answer: 'Operators', answerKind: 'selected-interpretation', attribution: 'operator' }],
  executions: [{ id: 'e1', command: 'make', workingDirectory: '.', purpose: 'Build.' }],
  // The current schema (v6) requires it; the shape check reads no version (check applies each version's own schema).
  thesisBasis: 'stated',
});

type Draft = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const mutate = (change: (draft: Draft) => void): Draft => { const draft = structuredClone(valid()) as Draft; change(draft); return draft; };

describe('local-agent draft schema', () => {
  it('admits a draft that follows every rule', () => {
    expect(checkDraftShape(SCHEMA, valid())).toEqual([]);
  });

  it('admits a v3 draft carrying every rich element kind (syzygy-mea.10.5)', () => {
    const draft = mutate((d) => {
      d.schemaVersion = 'polaris-dossier-local-draft-v3';
      const z = (id: string) => ({ id, label: 'non-normative', text: 'Words.' });
      d.sections[0].paragraphs.push(
        { kind: 'table', id: 't1', caption: 'C', columns: ['A', 'B'], rowHeaders: true, rows: [{ id: 'r1', cells: [z('t1a'), { kind: 'empty' }] }] },
        { kind: 'callout', id: 'k1', tone: 'tip', title: 'T', children: [{ ...z('k1a'), children: [z('k1b')] }] },
        { kind: 'steps', id: 's1', items: [z('s1a'), z('s1b')] },
        { kind: 'definitions', id: 'd1', entries: [{ term: 'T', definition: z('d1a') }] },
        { kind: 'cards', id: 'g1', items: [{ label: 'L', body: z('g1a') }, { label: 'M', body: z('g1b') }] },
        { kind: 'details', id: 'x1', summary: 'S', elements: [{ kind: 'steps', id: 'x1s', items: [z('x1a'), z('x1b')] }, { kind: 'code', id: 'x1c', citation: cite('x1cc') }] },
        { kind: 'code', id: 'c1', language: 'C', citation: cite('c1c') },
      );
    });
    expect(checkDraftShape(SCHEMA, draft)).toEqual([]);
  });

  it.each<[string, (draft: Draft) => void, { path: string; detail: string }]>([
    ['an agent labels its claim observed', (d) => { d.introduction.label = 'observed'; },
      { path: '$.introduction', detail: 'matches none of the permitted forms (label inferred, basis source; label inferred, basis execution; label unknown; label non-normative)' }],
    ['an unknown block names no reason', (d) => { delete d.sections[0].paragraphs[0].children[0].reason; }, { path: '$.sections[0].paragraphs[0].children[0].reason', detail: 'is required' }],
    ['an unknown reason outside RFC2-24', (d) => { d.sections[0].paragraphs[0].children[0].reason = 'agent-unsure'; },
      { path: '$.sections[0].paragraphs[0].children[0].reason', detail: 'must be one of missing-declaration, missing-evidence, no-currency-bound-declared, stale-beyond-currency-bound, mapping-coverage-absent, unconsented-source-or-provider, excluded-content, contradicted-pending-adjudication, challenge-suspended, source-uncaptured-or-unreachable, reference-unresolvable, execution-blocked' }],
    ['a non-normative block carries a citation', (d) => { d.sections[0].paragraphs[0].children[1].citations = [cite('x')]; }, { path: '$.sections[0].paragraphs[0].children[1].citations', detail: 'is not a field of this form' }],
    ['an execution-based claim names no execution', (d) => { d.sections[0].paragraphs[0].children[2].executionIds = []; }, { path: '$.sections[0].paragraphs[0].children[2].executionIds', detail: 'must hold 1 to 20 items; holds 0' }],
    ['the draft names another revision', (d) => { d.pinnedRevision = 'a'.repeat(40); }, { path: '$.pinnedRevision', detail: `must be one of ${REV}` }],
    ['the draft names another schema version', (d) => { d.schemaVersion = 'polaris-dossier-local-draft-v0'; }, { path: '$.schemaVersion', detail: 'must be one of polaris-dossier-local-draft-v2, polaris-dossier-local-draft-v3, polaris-dossier-local-draft-v4, polaris-dossier-local-draft-v5, polaris-dossier-local-draft-v6, polaris-dossier-local-draft-v7, polaris-dossier-local-draft-v8, polaris-dossier-local-draft-v9, polaris-dossier-local-draft-v10, polaris-dossier-local-draft-v13, polaris-dossier-local-draft-v14, polaris-dossier-local-draft-v15, polaris-dossier-local-draft-v16, polaris-dossier-local-draft-v17, polaris-dossier-local-draft-v18, polaris-dossier-local-draft-v19, polaris-dossier-local-draft-v20, polaris-dossier-local-draft-v21, polaris-dossier-local-draft-v22, polaris-dossier-local-draft-v23, polaris-dossier-local-draft-v24, polaris-dossier-local-draft-v25, polaris-dossier-local-draft-v26, polaris-dossier-local-draft-v27, polaris-dossier-local-draft-v28, polaris-dossier-local-draft-v29' }],
    ['the understanding record omits an item', (d) => { delete d.understanding.tradeOffs; }, { path: '$.understanding.tradeOffs', detail: 'is required' }],
    ['an understanding item is left empty rather than Unknown', (d) => { d.understanding.limits = []; }, { path: '$.understanding.limits', detail: 'must hold 1 to 100 items; holds 0' }],
    ['the draft has no understanding record', (d) => { delete d.understanding; }, { path: '$.understanding', detail: 'is required' }],
    ['more clarifications than the declared limit', (d) => { d.clarifications.push({ ...d.clarifications[0], id: 'c2' }); }, { path: '$.clarifications', detail: 'must hold 0 to 1 items; holds 2' }],
    ['a clarification attributed to the agent', (d) => { d.clarifications[0].attribution = 'agent'; }, { path: '$.clarifications[0].attribution', detail: 'must be one of operator' }],
    ['a line number that is not a positive integer', (d) => { d.introduction.citations[0].startLine = 1.5; }, { path: '$.introduction.citations[0].startLine', detail: 'must be an integer from 1 to 10000000' }],
    ['a citation by source id', (d) => { d.introduction.sourceIds = ['s1']; }, { path: '$.introduction.sourceIds', detail: 'is not a field of this form' }],
    ['an absolute citation path', (d) => { d.introduction.citations[0].path = '/etc/passwd'; }, { path: '$.introduction.citations[0].path', detail: 'must match ^[^/\\u0000][^\\u0000]*$' }],
    ['a diagram node marked observed', (d) => { d.diagrams.push({ id: 'd1', title: 'Flow', sectionId: 'core-ideas', kind: 'flow', relationship: 'Order.', nodes: [{ id: 'n1', label: 'A', epistemic: 'observed', citations: [cite('n1c')] }], edges: [{ id: 'x1', from: 'n1', to: 'n1', label: 'A', epistemic: 'inferred', citations: [cite('x1c')] }], disposition: { kind: 'produced', assetIds: ['d1'] } }); },
      { path: '$.diagrams[0].nodes[0].epistemic', detail: 'must be one of inferred, unknown' }],
    ['a table caption longer than a label', (d) => { d.sections[0].paragraphs.push({ kind: 'table', id: 't1', caption: 'x'.repeat(121), columns: ['A'], rowHeaders: false, rows: [{ id: 'r1', cells: [{ id: 'z1', label: 'non-normative', text: 'Words.' }] }] }); },
      { path: '$.sections[0].paragraphs[1].caption', detail: 'must be 1 to 120 characters; is 121' }],
    ['a callout tone outside the four', (d) => { d.sections[0].paragraphs.push({ kind: 'callout', id: 'k1', tone: 'danger', title: 'T', children: [{ ...{ id: 'z1', label: 'non-normative', text: 'Words.' }, children: [] }] }); },
      { path: '$.sections[0].paragraphs[1].tone', detail: 'must be one of note, tip, caution, important' }],
    ['steps with one item', (d) => { d.sections[0].paragraphs.push({ kind: 'steps', id: 's1', items: [{ id: 'z1', label: 'non-normative', text: 'Words.' }] }); },
      { path: '$.sections[0].paragraphs[1].items', detail: 'must hold 2 to 20 items; holds 1' }],
    ['a details element nested in another', (d) => { d.sections[0].paragraphs.push({ kind: 'details', id: 'x1', summary: 'S', elements: [{ kind: 'details', id: 'x2', summary: 'S', elements: [{ ...{ id: 'z1', label: 'non-normative', text: 'Words.' }, children: [] }] }] }); },
      { path: '$.sections[0].paragraphs[1].elements[0]', detail: 'matches none of the permitted forms (unnamed; kind table; kind callout; kind steps; kind definitions; kind cards; kind code)' }],
    ['a table cell that is a label, not a claim', (d) => { d.sections[0].paragraphs.push({ kind: 'table', id: 't1', caption: 'C', columns: ['A'], rowHeaders: false, rows: [{ id: 'r1', cells: ['bare text'] }] }); },
      { path: '$.sections[0].paragraphs[1].rows[0].cells[0]', detail: 'matches none of the permitted forms (unnamed; kind empty)' }],
    ['a code excerpt with text of its own', (d) => { d.sections[0].paragraphs.push({ kind: 'code', id: 'c1', text: 'int x;', citation: cite('c1c') }); },
      { path: '$.sections[0].paragraphs[1].text', detail: 'is not a field of this form' }],
    ['a code excerpt with no citation', (d) => { d.sections[0].paragraphs.push({ kind: 'code', id: 'c1' }); },
      { path: '$.sections[0].paragraphs[1].citation', detail: 'is required' }],
    ['a label of 121 code points', (d) => { d.sections[0].paragraphs.push({ kind: 'callout', id: 'k1', tone: 'note', title: '\u{1F600}'.repeat(121), children: [{ id: 'z1', label: 'non-normative', text: 'Words.', children: [] }] }); },
      { path: '$.sections[0].paragraphs[1].title', detail: 'must be 1 to 120 characters; is 121' }],
    ['no discovery stopping reason', (d) => { delete d.discovery.stoppingReason; }, { path: '$.discovery.stoppingReason', detail: 'is required' }],
  ])('refuses a draft where %s', (_name, change, error) => {
    expect(checkDraftShape(SCHEMA, mutate(change))).toContainEqual(error);
  });

  // Task routes (the index-and-task-routes change, syzygy-5dhm.71).
  const routeStep = (id: string) => ({ id, label: 'inferred', basis: 'source', text: 'Register the command in the table.', citations: [cite(`${id}-c`)], quotations: [] });
  const routes = (n: number) => Array.from({ length: n }, (_unused, i) => ({ id: `route-${i + 1}`, task: `Add a command ${i + 1}`, steps: [routeStep(`route-${i + 1}-s1`)] }));
  const routedDraft = (change: (draft: Draft) => void = () => {}): Draft => mutate((d) => { d.schemaVersion = 'polaris-dossier-local-draft-v5'; d.taskRoutes = routes(8); change(d); });

  it('admits eight to fifteen task routes, a step naming where the dossier explains it, and a draft with none', () => {
    expect(checkDraftShape(SCHEMA, routedDraft())).toEqual([]);
    expect(checkDraftShape(SCHEMA, routedDraft((d) => { d.taskRoutes = routes(15); d.taskRoutes[0].steps[0].see = { kind: 'section', target: 'core-ideas' }; d.taskRoutes[1].steps[0].see = { kind: 'deep-dive', target: 'dive-1' }; }))).toEqual([]);
    expect(checkDraftShape(SCHEMA, mutate((d) => { d.schemaVersion = 'polaris-dossier-local-draft-v5'; }))).toEqual([]);
    expect(checkDraftShape(SCHEMA, valid())).toEqual([]);
  });

  it.each<[string, (draft: Draft) => void, { path: string; detail: string }]>([
    ['seven routes', (d) => { d.taskRoutes = routes(7); }, { path: '$.taskRoutes', detail: 'must hold 8 to 15 items; holds 7' }],
    ['sixteen routes', (d) => { d.taskRoutes = routes(16); }, { path: '$.taskRoutes', detail: 'must hold 8 to 15 items; holds 16' }],
    ['a route with no step', (d) => { d.taskRoutes[0].steps = []; }, { path: '$.taskRoutes[0].steps', detail: 'must hold 1 to 8 items; holds 0' }],
    ['a route with nine steps', (d) => { d.taskRoutes[0].steps = Array.from({ length: 9 }, (_unused, i) => routeStep(`x${i}`)); }, { path: '$.taskRoutes[0].steps', detail: 'must hold 1 to 8 items; holds 9' }],
    ['a step with no citation', (d) => { d.taskRoutes[2].steps[0].citations = []; }, { path: '$.taskRoutes[2].steps[0].citations', detail: 'must hold 1 to 50 items; holds 0' }],
    ['a step labelled Unknown', (d) => { d.taskRoutes[0].steps[0].label = 'unknown'; }, { path: '$.taskRoutes[0].steps[0].label', detail: 'must be one of inferred' }],
    ['a step labelled non-normative, which would carry no citation', (d) => { d.taskRoutes[0].steps[0] = { id: 'z', label: 'non-normative', text: 'Read on.' }; }, { path: '$.taskRoutes[0].steps[0].citations', detail: 'is required' }],
    ['a step resting on an execution', (d) => { d.taskRoutes[0].steps[0].basis = 'execution'; }, { path: '$.taskRoutes[0].steps[0].basis', detail: 'must be 1 to 6 characters; is 9' }],
    ['a step citing by source id', (d) => { d.taskRoutes[0].steps[0].sourceIds = ['s1']; }, { path: '$.taskRoutes[0].steps[0].sourceIds', detail: 'is not a field of this form' }],
    ['a step with children', (d) => { d.taskRoutes[0].steps[0].children = []; }, { path: '$.taskRoutes[0].steps[0].children', detail: 'is not a field of this form' }],
    ['a route with no task', (d) => { delete d.taskRoutes[0].task; }, { path: '$.taskRoutes[0].task', detail: 'is required' }],
    ['a task longer than a label', (d) => { d.taskRoutes[0].task = 'x'.repeat(121); }, { path: '$.taskRoutes[0].task', detail: 'must be 1 to 120 characters; is 121' }],
    ['a step pointing at the overview', (d) => { d.taskRoutes[0].steps[0].see = { kind: 'overview' }; }, { path: '$.taskRoutes[0].steps[0].see.kind', detail: 'must be one of section, deep-dive' }],
    ['a step pointing at no target', (d) => { d.taskRoutes[0].steps[0].see = { kind: 'section' }; }, { path: '$.taskRoutes[0].steps[0].see.target', detail: 'is required' }],
  ])('refuses task routes with %s', (_name, change, error) => {
    expect(checkDraftShape(SCHEMA, routedDraft(change))).toContainEqual(error);
  });

  it('refuses a proxy and an accessor', () => {
    expect(checkDraftShape(SCHEMA, new Proxy(valid(), {}))).toEqual([{ path: '$', detail: 'must be an object' }]);
    const draft = valid();
    Object.defineProperty(draft, 'title', { get: () => 'A tool', enumerable: true });
    expect(checkDraftShape(SCHEMA, draft)).toEqual([{ path: '$', detail: 'carries a symbol key or an accessor' }]);
  });

  it('allows zero clarifications when the limit is zero', () => {
    const none = localDraftSchema({ pinnedRevision: REV, maxQuestions: 0 });
    expect(checkDraftShape(none, mutate((d) => { d.clarifications = []; }))).toEqual([]);
    expect(checkDraftShape(none, valid())).toEqual([{ path: '$.clarifications', detail: 'must hold 0 to 0 items; holds 1' }]);
  });

  it('refuses a pinned revision that is not a commit identifier and a negative question limit', () => {
    expect(() => localDraftSchema({ pinnedRevision: 'HEAD', maxQuestions: 1 })).toThrow('draft-schema: the pinned revision is not a commit identifier');
    expect(() => localDraftSchema({ pinnedRevision: REV, maxQuestions: -1 })).toThrow('draft-schema: the question limit is not a nonnegative integer');
  });
});

// REQ-polaris-generation-034 version 2.4 (syzygy-3efd.56): schema v6's required `thesisBasis`; v5 and earlier have no such member.
describe('local-agent draft schema: the thesis basis (v6)', () => {
  it('requires thesisBasis, one of stated, code-reading and none', () => {
    for (const basis of ['stated', 'code-reading', 'none']) expect(checkDraftShape(SCHEMA, mutate((d) => { d.thesisBasis = basis; }))).toEqual([]);
    expect(checkDraftShape(SCHEMA, mutate((d) => { delete d.thesisBasis; }))).toEqual([{ path: '$.thesisBasis', detail: 'is required' }]);
    expect(checkDraftShape(SCHEMA, mutate((d) => { d.thesisBasis = 'readme'; }))).toEqual([{ path: '$.thesisBasis', detail: 'must be one of stated, code-reading, none' }]);
  });

  it('has no thesisBasis member in the form check applies to a v5 or earlier draft', () => {
    for (const form of ['home', 'sectionId'] as const) {
      const earlier = localDraftSchema({ pinnedRevision: REV, maxQuestions: 1 }, form, 'absent');
      expect(checkDraftShape(earlier, mutate((d) => { delete d.thesisBasis; }))).toEqual([]);
      expect(checkDraftShape(earlier, valid())).toEqual([{ path: '$.thesisBasis', detail: 'is not a field of this form' }]);
    }
  });
});

describe('draft.schema.json', () => {
  const document = draftSchemaDocument({ pinnedRevision: REV, maxQuestions: 1 }, LOCAL_DRAFT_SCHEMA_VERSION_V29);
  const refs = (value: unknown): string[] => (value !== null && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, child]) => (key === '$ref' ? [child as string] : refs(child))) : []);

  it('is a JSON Schema 2020-12 document carrying the version, the revision and closed objects', () => {
    expect(document['$schema']).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(document['$id']).toBe('urn:syzygy:polaris-dossier:polaris-dossier-local-draft-v29');
    // Version 2.54: the code element admits `highlights` and `notes`, optional, each a list of 1 to 12 closed entries.
    const code = (document as any).$defs.code; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(code.required).toEqual(['kind', 'id', 'citation']);
    expect([code.properties.highlights.minItems, code.properties.highlights.maxItems, code.properties.notes.minItems, code.properties.notes.maxItems]).toEqual([1, 12, 1, 12]);
    expect(code.properties.highlights.items.required).toEqual(['startLine', 'endLine']);
    expect(code.properties.notes.items.required).toEqual(['line', 'block']);
    // Version 2.50: every graph and containment view arm, with or without `base`, admits `level` and `scope`.
    const arms = (document as any).properties.diagrams.items.oneOf.flatMap((arm: any) => arm.properties?.view?.oneOf ?? []); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(arms.length).toBeGreaterThan(0);
    for (const view of arms) {
      expect(view.properties.level.enum).toEqual(['context', 'container', 'component']);
      expect(view.properties.scope.type).toBe('string');
      expect(view.required).not.toContain('level');
      expect(view.required).not.toContain('scope');
    }
    expect(document['additionalProperties']).toBe(false);
    expect((document['properties'] as Record<string, unknown>)['pinnedRevision']).toMatchObject({ enum: [REV] });
    expect(JSON.parse(JSON.stringify(document))).toEqual(document);
  });

  it('admits any value at an optional `figurePlan` and describes the plan to the authoring session (version 2.33)', () => {
    expect((document['properties'] as Record<string, unknown>)['figurePlan']).toEqual({ description: 'Required. Your figure plan, written before the prose: one entry for the overview, each section and each deep dive, its `home` written as a diagram\'s `home` is. An entry is {"home", "question", "kind", "figure"}, the one question a picture there answers better than text, the figure kind it needs and the diagram, homed there and of that kind, that answers it; or {"home", "omitted"}, why the place has no planned figure. The plan is never rendered or published; `syzygy dossier check` reads it.' });
    expect(document['required']).not.toContain('figurePlan');
  });

  it('admits any value at an optional `walk` on a section and a deep dive, and on nothing else (version 2.40)', () => {
    const properties = document['properties'] as Record<string, { items: { properties: Record<string, unknown>; required: string[] } }>;
    for (const place of ['sections', 'deepDives']) {
      expect(properties[place]!.items.properties['walk']).toEqual({ description: 'Optional. One reading path through one graph figure drawn in this place: {"figure": <that diagram\'s id>, "steps": [{"element", "block"}, ...]}, two to twelve steps in reading order, each naming one element the figure draws (a base element as {"map", "path"}) and one of this place\'s paragraphs that cites its sources. Syzygy numbers each step\'s element, lists the steps beside the figure and highlights an element when its step is chosen; the walk states nothing itself.' });
      expect(properties[place]!.items.required).not.toContain('walk');
    }
    expect(Object.keys(document['properties'] as object)).not.toContain('walk');
  });

  it('resolves every $ref to a definition it carries, and uses them all', () => {
    const defs = Object.keys(document['$defs'] as object).sort();
    const used = [...new Set(refs(document).map((ref) => ref.replace('#/$defs/', '')))].sort();
    expect(used).toEqual(defs);
    expect(defs).toEqual(['analogy', 'block', 'callout', 'cards', 'citation', 'code', 'content', 'definitions', 'detailContent', 'details', 'disposition', 'paragraph', 'pathReason', 'routeStep', 'steps', 'subsection', 'table', 'taskRoute', 'terminologyItem', 'understandingItem', 'unit', 'unknownReason']);
  });

  it('requires exactly one of a graph reference and a reason paragraph for the published hero, the reference admitting any value at `regions` (version 2.59)', () => {
    expect(document['required']).toContain('hero');
    expect((document['properties'] as Record<string, unknown>)['hero']).toEqual({ oneOf: [
      { type: 'object', additionalProperties: false, required: ['figure'], properties: { figure: expect.objectContaining({ type: 'string' }),
        regions: { description: 'Optional. 1 to 50 regions `{"element", "pole"}`, one to a node: `element` the id of a node the hero draws, `pole` the label of the Pole whose pages explain that part, written exactly as that Pole\'s label.' } } },
      { type: 'object', additionalProperties: false, required: ['omitted'], properties: { omitted: { $ref: '#/$defs/paragraph' } } },
    ] });
  });

  it('nowhere offers an observed label', () => {
    expect(JSON.stringify(document).includes('"observed"')).toBe(false);
  });
});

// Version 2.26 (syzygy-5dhm.41): schema v13's worth-knowing mark and a Pole's `worthKnowingNone`. Where the mark may stand, and that a marked
// block cites, is check's (`check.test.ts`); the schema holds only the shape.
describe('local-agent draft schema: the worth-knowing mark (v13)', () => {
  const V10_SCHEMA = localDraftSchema({ pinnedRevision: REV, maxQuestions: 1 }, 'home', 'required', 'taken', 'taken', 'taken', 'absent');
  const marked = (): Draft => mutate((d) => {
    d.sections[0].paragraphs[0].worthKnowing = true;
    d.sections[0].paragraphs[0].children[2].worthKnowing = false;
    d.poles = [{ label: 'Ideas', sections: ['core-ideas'], worthKnowingNone: 'No fact here meets the test.' }];
    d.whySection = 'core-ideas';
  });

  it('admits the mark on either Inferred form and the reason on a Pole', () => {
    expect(checkDraftShape(SCHEMA, marked())).toEqual([]);
  });

  it.each<[string, (draft: Draft) => void, { path: string; detail: string }]>([
    ['an unknown block carries the mark', (d) => { d.sections[0].paragraphs[0].children[0].worthKnowing = true; }, { path: '$.sections[0].paragraphs[0].children[0].worthKnowing', detail: 'is not a field of this form' }],
    ['a non-normative block carries the mark', (d) => { d.sections[0].paragraphs[0].children[1].worthKnowing = true; }, { path: '$.sections[0].paragraphs[0].children[1].worthKnowing', detail: 'is not a field of this form' }],
    ['the mark is not a boolean', (d) => { d.sections[0].paragraphs[0].worthKnowing = 'yes'; }, { path: '$.sections[0].paragraphs[0].worthKnowing', detail: 'must be a boolean' }],
    ['a Pole\'s reason is empty', (d) => { d.poles[0].worthKnowingNone = ''; }, { path: '$.poles[0].worthKnowingNone', detail: 'must be 1 to 8000 characters; is 0' }],
  ])('refuses a v13 draft where %s', (_name, change, error) => {
    const draft = marked();
    change(draft);
    expect(checkDraftShape(SCHEMA, draft)).toEqual([error]);
  });

  it('a v10 form has neither member', () => {
    expect(checkDraftShape(V10_SCHEMA, marked())).toEqual([
      { path: '$.sections[0].paragraphs[0].worthKnowing', detail: 'is not a field of this form' },
      { path: '$.sections[0].paragraphs[0].children[2].worthKnowing', detail: 'is not a field of this form' },
      { path: '$.poles[0].worthKnowingNone', detail: 'is not a field of this form' },
    ]);
  });

  it('names neither v11 nor v12, which no brief issues, so neither reads as v13; it names v14, v15, v16, v17, v18, v19, v20 and v21, the issued schema (versions 2.33, 2.35, 2.40, 2.50, 2.54, 2.59, 2.64 and 2.65)', () => {
    for (const version of ['polaris-dossier-local-draft-v11', 'polaris-dossier-local-draft-v12']) {
      const errors = checkDraftShape(SCHEMA, mutate((d) => { d.schemaVersion = version; }));
      expect(errors.map(({ path }) => path), version).toEqual(['$.schemaVersion']);
      expect(errors[0]!.detail).toBe('must be one of polaris-dossier-local-draft-v2, polaris-dossier-local-draft-v3, polaris-dossier-local-draft-v4, polaris-dossier-local-draft-v5, polaris-dossier-local-draft-v6, polaris-dossier-local-draft-v7, polaris-dossier-local-draft-v8, polaris-dossier-local-draft-v9, polaris-dossier-local-draft-v10, polaris-dossier-local-draft-v13, polaris-dossier-local-draft-v14, polaris-dossier-local-draft-v15, polaris-dossier-local-draft-v16, polaris-dossier-local-draft-v17, polaris-dossier-local-draft-v18, polaris-dossier-local-draft-v19, polaris-dossier-local-draft-v20, polaris-dossier-local-draft-v21, polaris-dossier-local-draft-v22, polaris-dossier-local-draft-v23, polaris-dossier-local-draft-v24, polaris-dossier-local-draft-v25, polaris-dossier-local-draft-v26, polaris-dossier-local-draft-v27, polaris-dossier-local-draft-v28, polaris-dossier-local-draft-v29');
    }
  });

  it('describes both members to the authoring session in draft.schema.json', () => {
    const document = draftSchemaDocument({ pinnedRevision: REV, maxQuestions: 1 }) as { $defs: Record<string, { oneOf: Record<string, any>[] }>; properties: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const forms = document.$defs['block']!.oneOf;
    expect(forms.map((form) => Object.hasOwn(form['properties'], 'worthKnowing'))).toEqual([true, true, false, false]);
    expect(forms[0]!['properties']['worthKnowing']).toEqual({ type: 'boolean', description: 'Set true on a cited Inferred block, one of a section\'s own paragraphs, that states a fact about this project an engineer new to it would not guess from the kind of project it is. Such a block cites at least one source and is never a judgement. Syzygy renders the marked blocks of a page in one callout near its top.' });
    expect(document.properties['poles']['items']['properties']['worthKnowingNone']['description']).toBe('Optional. Why no block of this Pole\'s sections carries the worth-knowing mark: no fact you found in them meets the test. Syzygy renders that none was found and never renders this reason; the fidelity reviewer reads it.');
  });
});

describe('local-agent inventory schema: version 2 (version 2.26)', () => {
  const INVENTORY = localInventorySchema({ pinnedRevision: REV });
  const inventoryOf = (schemaVersion: string, kind: string): Record<string, unknown> => ({
    schemaVersion, pinnedRevision: REV, sessionId: 'inventory-1',
    entries: [{ id: 'e1', kind, label: 'inferred', statement: 'The tool renders pages.', citations: [cite('e1-c')], quotations: [] }],
    coverage: { inspected: ['README.md'], excluded: [], deferred: [], stoppingReason: 'Done.' },
  });

  it('admits the worth-knowing kind, and a version 1 inventory still validates', () => {
    expect(checkDraftShape(INVENTORY, inventoryOf('polaris-dossier-local-inventory-v2', 'worth-knowing'))).toEqual([]);
    expect(checkDraftShape(INVENTORY, inventoryOf('polaris-dossier-local-inventory-v1', 'choice'))).toEqual([]);
  });

  it('checks a version 1 inventory against the v1 kinds alone, which lack worth-knowing', () => {
    const V1 = localInventorySchema({ pinnedRevision: REV }, 'v1');
    expect(checkDraftShape(V1, inventoryOf('polaris-dossier-local-inventory-v1', 'choice'))).toEqual([]);
    expect(checkDraftShape(V1, inventoryOf('polaris-dossier-local-inventory-v1', 'worth-knowing'))).toEqual([
      { path: '$.entries[0].kind', detail: 'must be one of purpose, beneficiary, thesis, capability, choice, term, qualification, conflict, other' }]);
  });

  it('refuses another version or kind', () => {
    expect(checkDraftShape(INVENTORY, inventoryOf('polaris-dossier-local-inventory-v3', 'choice'))).toEqual([
      { path: '$.schemaVersion', detail: 'must be one of polaris-dossier-local-inventory-v1, polaris-dossier-local-inventory-v2' }]);
    expect(checkDraftShape(INVENTORY, inventoryOf('polaris-dossier-local-inventory-v2', 'surprise'))).toEqual([
      { path: '$.entries[0].kind', detail: 'must be one of purpose, beneficiary, thesis, capability, choice, term, qualification, conflict, worth-knowing, other' }]);
  });
});

// Version 2.76 (syzygy-ea4w.8): schema v25's terminology item, its `term` and `aliases`. Only the terminology paths are read: the fixture
// is a v2-shaped draft, so the v25 schema reports other members it lacks.
describe('local-agent draft schema: the glossary term (v25)', () => {
  const TERMS = termDraftSchema({ pinnedRevision: REV, maxQuestions: 1 });
  const at = (over: Record<string, unknown>, label: 'inferred' | 'unknown' = 'inferred') => {
    const d = valid() as { understanding: Record<string, unknown[]> };
    const base = label === 'inferred' ? item('t') : { id: 't', label: 'unknown', reason: 'missing-evidence', statement: 'A statement.', scope: 'The whole tool.', citations: [] };
    d.understanding['terminology'] = [{ ...base, ...over }];
    return checkDraftShape(TERMS, d).filter(({ path }) => path.startsWith('$.understanding.terminology')).map(({ path, detail }) => `${path} ${detail}`);
  };

  it('requires `term` on an Inferred and an Unknown item, at its own path', () => {
    expect(at({})).toEqual(['$.understanding.terminology[0].term is required']);
    expect(at({}, 'unknown')).toEqual(['$.understanding.terminology[0].term is required']);
    expect(at({ term: 'append-only file' }, 'unknown')).toEqual([]);
  });

  it('admits a term of 1 to 80 code points with its punctuation, and refuses a backtick, an asterisk, a control or format character, a line or paragraph separator, or white space at either end', () => {
    for (const term of ['I/O', 'R&D', 'snake_case', 'append-only file', 'C++', 'x', '\u{1F600}'.repeat(80), 'a\u00a0b']) expect(at({ term }), term).toEqual([]);
    for (const term of ['', 'a'.repeat(81), '\u{1F600}'.repeat(81), 'a`b', '**a**', 'a\u0007b', 'a\u202eb', 'a\u200bb', 'a\u2028b', 'a\u2029b', ' a', 'a ', '\u00a0a', 'a\n']) {
      expect(at({ term }).map((line) => line.split(' ')[0]), JSON.stringify(term)).toEqual(['$.understanding.terminology[0].term']);
    }
  });

  it('admits 1 to 5 aliases of the same grammar, and no `aliases` at all', () => {
    expect(at({ term: 'AOF', aliases: ['append-only file', 'a', 'b', 'c', 'd'] })).toEqual([]);
    expect(at({ term: 'AOF', aliases: [] }).map((line) => line.split(' ')[0])).toEqual(['$.understanding.terminology[0].aliases']);
    expect(at({ term: 'AOF', aliases: ['a', 'b', 'c', 'd', 'e', 'f'] }).map((line) => line.split(' ')[0])).toEqual(['$.understanding.terminology[0].aliases']);
    expect(at({ term: 'AOF', aliases: ['a`b'] }).map((line) => line.split(' ')[0])).toEqual(['$.understanding.terminology[0].aliases[0]']);
  });

  it('describes both members to the authoring session in draft.schema.json, and only on a terminology item', () => {
    const document = draftSchemaDocument({ pinnedRevision: REV, maxQuestions: 1 }) as { $defs: Record<string, { oneOf: { properties: Record<string, { description?: string }>; required: string[] }[] }> };
    const arms = document.$defs['terminologyItem']!.oneOf;
    expect(arms.map((arm) => [arm.required.includes('term'), arm.required.includes('aliases')])).toEqual([[true, false], [true, false]]);
    expect(arms[0]!.properties['term']!.description).toBe('The term as a reader writes it, with its capitalization, spaces, hyphens and punctuation: Syzygy titles the entry by it and links it where the prose uses it. 1 to 80 characters; no backtick, asterisk or control character. The `id` stays a handle, never shown.');
    expect(arms[0]!.properties['aliases']!.description).toBe('Optional. 1 to 5 other spellings of the same term a reader meets, such as its abbreviation or expansion.');
    expect(JSON.stringify(document.$defs['understandingItem'])).not.toContain('"term"');
  });
});

// Version 2.78 (syzygy-3efd.52): schema v27's terminology item may carry `introducedIn`, any string, on either arm; the v25 schema has
// no such member.
describe('local-agent draft schema: the introduction (v27)', () => {
  const INTRODUCTIONS = introductionDraftSchema({ pinnedRevision: REV, maxQuestions: 1 });
  const TERMS = termDraftSchema({ pinnedRevision: REV, maxQuestions: 1 });
  const at = (schema: typeof TERMS, over: Record<string, unknown>, label: 'inferred' | 'unknown' = 'inferred') => {
    const d = valid() as { understanding: Record<string, unknown[]> };
    const base = label === 'inferred' ? item('t') : { id: 't', label: 'unknown', reason: 'missing-evidence', statement: 'A statement.', scope: 'The whole tool.', citations: [] };
    d.understanding['terminology'] = [{ ...base, term: 'AOF', ...over }];
    return checkDraftShape(schema, d).filter(({ path }) => path.startsWith('$.understanding.terminology')).map(({ path }) => path);
  };

  it('admits any string on an Inferred and an Unknown item, none at all, and refuses another type at its own path', () => {
    for (const introducedIn of ['p-store', '', 'no such block, with spaces', 'x'.repeat(500)]) {
      expect(at(INTRODUCTIONS, { introducedIn }), introducedIn).toEqual([]);
      expect(at(INTRODUCTIONS, { introducedIn }, 'unknown'), introducedIn).toEqual([]);
    }
    expect(at(INTRODUCTIONS, {})).toEqual([]);
    for (const introducedIn of [7, null, ['p'], { id: 'p' }]) expect(at(INTRODUCTIONS, { introducedIn }), JSON.stringify(introducedIn)).toEqual(['$.understanding.terminology[0].introducedIn']);
    // The v25 schema has no such member.
    expect(at(TERMS, { introducedIn: 'p-store' })).toEqual(['$.understanding.terminology[0].introducedIn']);
  });

  it('describes the member to the authoring session in draft.schema.json, optional on both arms', () => {
    const document = draftSchemaDocument({ pinnedRevision: REV, maxQuestions: 1 }, LOCAL_DRAFT_SCHEMA_VERSION_V29) as { $id: string; $defs: Record<string, { oneOf: { properties: Record<string, { type?: string; description?: string }>; required: string[] }[] }> };
    expect(document.$id).toBe('urn:syzygy:polaris-dossier:polaris-dossier-local-draft-v29');
    const arms = document.$defs['terminologyItem']!.oneOf;
    expect(arms.map((arm) => [arm.required.includes('introducedIn'), arm.properties['introducedIn']!.type])).toEqual([[false, 'string'], [false, 'string']]);
    expect(arms[0]!.properties['introducedIn']!.description).toBe('Optional. The `id` of the block whose text first explains the term to a reader: the introduction, a subsection\'s answer, or a block of a section\'s, subsection\'s or deep dive\'s `paragraphs`. Read by check alone, never published.');
  });
});
