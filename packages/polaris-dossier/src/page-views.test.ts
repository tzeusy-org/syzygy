import { declaredSubjectFixture, policyFixture } from './full-run.testkit.js';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { draftSchemaDocument, LOCAL_DRAFT_SCHEMA_VERSION_V29 } from './draft-schema.js';
import { packetDraftView } from './review-packet.js';
import { issueBrief } from './brief.js';
import { checkDraft, type CheckDeps, type CheckResult } from './check.js';
import { NO_PROVIDER_STATEMENTS, type GateSources, type GateState } from './gate-sources.js';
import { renderRun, type DossierRenderer, type RenderDeps } from './render.js';
import { measureDraft } from './rerender-measure.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
import { buildDossierScreen } from './screen.js';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';

// A figure's question and a page's view (REQ-polaris-generation-034 version 2.74, schema v24, syzygy-3efd.41), each scenario over a
// pinned tree built here with the git CLI. Every expected finding, attribute and text is a literal written from the requirement's text and
// the fixture, never imported from the modules under test. The harness is state-figures.test.ts's.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V23 = 'polaris-dossier-local-draft-v23', V24 = 'polaris-dossier-local-draft-v24';

const LIVE_POLICY = JSON.parse(fs.readFileSync(path.join(REAL_ROOT, '.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json'), 'utf8'));
const POLICY = new TextEncoder().encode(JSON.stringify({
  policyId: 'fixture-public-source', policyVersion: '1', detectors: LIVE_POLICY.detectors, sourceAdmission: LIVE_POLICY.sourceAdmission,
  publicSourceScope: { contentClassification: { rules: [{ class: 'code-content', sourceExtensions: ['.ts', '.md', '.json', '.txt'] }] } },
}));
const SCREEN = buildDossierScreen(POLICY, true, null, 'public');

/** The scenario's tree: three files, whose paths no secret detector matches. */
const TREE_A: Record<string, string> = { 'README.md': 'Kestrel is a small server.\nIt keeps keys in memory.\n', 'src/a.ts': 'export const a = 1;\n', 'web/package.json': '{\n  "name": "web",\n  "dependencies": { "left-pad": "1.3.0" }\n}\n' };

interface Pinned { readonly origin: string; readonly commit: string }
function pinnedTree(files: Record<string, string>, gitlinks: readonly string[] = []): Pinned {
  const origin = tempDir('dossier-pageview-origin-');
  const git = (...args: string[]): string => execFileSync('git', ['-C', origin, ...args], { encoding: 'utf8', env: GIT_ENV }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'gc.auto', '0');
  git('config', 'maintenance.auto', 'false');
  for (const [file, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(origin, file)), { recursive: true });
    fs.writeFileSync(path.join(origin, file), body);
  }
  git('add', '-A');
  // A submodule is a tree entry of mode 160000 (a gitlink); no `.gitmodules` is needed for the tree to hold one.
  for (const link of gitlinks) git('update-index', '--add', '--cacheinfo', `160000,${'a'.repeat(40)},${link}`);
  git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'fixture');
  return { origin, commit: git('rev-parse', 'HEAD') };
}

let A: Pinned, B: Pinned;
let renderLocalDossier: DossierRenderer;
beforeAll(async () => {
  renderLocalDossier = ((await import(RENDERER_MODULE)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
  A = pinnedTree(TREE_A);
  // TREE_A and a `.env`, a denied basename: a group citing only it renders as a withheld item.
  B = pinnedTree({ ...TREE_A, '.env': 'X=1\n' });
});

const OK: GateState = { state: 'ok', record: 'FIXTURE-ACT' };
const subject = (clone: string, commit: string): RunSubject => ({
  repository: { url: 'github.com/example/kestrel', repositoryId: 'example-kestrel', role: 'observed-source' },
  clone: { path: clone, declaredBy: 'operator', label: 'Inferred', use: 'read' },
  pinnedRevision: { commit, label: 'fixture', pinnedAt: '2026-11-23T11:00:00.000Z' },
  ...declaredSubjectFixture(POLICY),
  governed: { kind: 'non-governed', because: ['the project input fixture states that no kernel evidence drawer exists'] },
  workItem: { identity: null, reason: NO_WORK_ITEM_REASON },
});
const sources = (commit: string): GateSources => ({
  recordsRoot: REAL_ROOT,
  declaredPolicy: async () => policyFixture(POLICY),
  repositoryIdsFor: async () => ['example-kestrel'],
  consentedRevisionsFor: async () => [{ label: 'fixture', commitId: commit }],
  observationConsentFor: async (_id, revision) => (revision === commit ? { satisfied: true, record: 'PUBLIC-OBS-FIXTURE@1' } : { satisfied: false, why: 'the consent does not name it' }),
  observationConsentNaming: async (revision) => (revision === commit ? { satisfied: true, record: 'PUBLIC-OBS-FIXTURE@1' } : { satisfied: false, why: 'the consent does not name it' }),
  observationRecords: async () => ({ ok: true, records: [] }),
  registryEntry: async () => OK,
  screeningPolicy: async () => OK,
  d9: async () => OK,
  rfc720Ruling: async () => OK,
  projectInput: { drawerFor: async () => ({ stated: true, drawer: 'absent', record: 'PROJECT-INPUT-FIXTURE@1' }) },
  providerStatements: NO_PROVIDER_STATEMENTS,
});
const neverProbe = { probe: async () => { throw new Error('the credential probe must not run after a brief that permits no execution'); } };
const checkDeps = (commit: string): CheckDeps => ({ sources: sources(commit), now: () => LATER, probe: neverProbe, loadScreen: async () => SCREEN });

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const cite = (id: string, startLine = 1, endLine = 1) => ({ id, path: 'README.md', startLine, endLine });
const UNDERSTANDING = ['purpose', 'beneficiary', 'proposition', 'capabilities', 'components', 'choices', 'tradeOffs', 'limits', 'terminology', 'contradictions', 'openQuestions'];
const draftOf = (diagrams: Doc[], version = V24): Doc => ({
  schemaVersion: version,
  pinnedRevision: '',
  sessionId: 'authoring-session-1',
  title: 'Kestrel',
  introduction: { id: 'intro', label: 'non-normative', text: 'A tour of the tree.' },
  understanding: Object.fromEntries(UNDERSTANDING.map((key) => [key, [{ id: `u-${key}`, label: 'inferred', statement: 'A statement.', scope: 'The server.', citations: [cite(`u-${key}-c`)] }]])),
  sections: [{ id: 's1', title: 'Layout', paragraphs: [{ id: 'p1', label: 'inferred', basis: 'source', text: 'The server keeps keys in memory.', citations: [cite('c-p1', 2, 2)], quotations: [], children: [] }], disposition: { kind: 'produced', assetIds: ['s1'] } }],
  diagrams,
  deepDives: [],
  unresolved: [],
  discovery: { inspected: ['README.md'], selected: [], excluded: [], unresolved: [], deferred: [], stoppingReason: 'Read the readme.' },
  clarifications: [],
  executions: [],
  thesisBasis: 'none',
  model: { elements: [], relationships: [] },
  figurePlan: [{ home: { kind: 'overview' }, omitted: 'No picture answers better here.' }, { home: { kind: 'section', target: 's1' }, omitted: 'The figures here are page text.' }],
  hero: { omitted: { id: 'hero-why', label: 'inferred', basis: 'source', text: 'No one figure leads this tour.', citations: [cite('c-hero')], quotations: [] } },
});

/** A briefed run over `tree` with `doc` as its draft, checked once. */
async function checked(tree: Pinned, doc: Doc): Promise<{ run: string; result: CheckResult }> {
  const clone = path.join(tempDir('dossier-pageview-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-pageview-state-'), RUN_ID);
  fs.mkdirSync(run);
  const parsed = parseRunConfig(JSON.stringify({
    operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic', model: 'claude-opus-5-5',
    deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 1, audience: 'an operator', operatorIsOwner: true,
  }));
  if (!parsed.ok) throw new Error('fixture configuration refused');
  fs.writeFileSync(path.join(run, 'run.json'), encodeRunRecord(parsed.config, subject(clone, tree.commit)));
  fs.writeFileSync(path.join(run, 'raw-read-disclosure.json'), encodeRawReadDisclosure({ runId: path.basename(run), declaredProvider: parsed.config.agentProvider, authorHandoff: 'not-reached' }));
  const brief = await issueBrief(run, { sources: sources(tree.commit), now: () => NOW, loadScreen: async () => SCREEN });
  if (!brief.ok) throw new Error(`fixture brief refused: ${brief.refusal.reason}`);
  fs.mkdirSync(path.join(run, 'drafts'), { recursive: true });
  fs.writeFileSync(path.join(run, 'drafts', 'next.json'), JSON.stringify({ ...doc, pinnedRevision: tree.commit }, null, 2));
  return { run, result: await checkDraft(run, {}, checkDeps(tree.commit)) };
}
const findingsOf = async (tree: Pinned, doc: Doc) => {
  const { result } = await checked(tree, doc);
  if (!result.ok) throw new Error(`refused at ${result.refusal.stage}: ${result.refusal.reason}`);
  if (!('quotations' in result.report)) throw new Error('the bounded form was written');
  return { outcome: result.report.outcome, findings: result.report.findings.map(({ kind, at, detail }) => ({ kind, at, detail })) };
};
const PASSED = { outcome: 'passed', findings: [] };

/** The site of a run whose draft passed check, rendered without a review. */
async function rendered(tree: Pinned, doc: Doc, over: Partial<RenderDeps> = {}): Promise<{ files: Map<string, string>; machine: Doc }> {
  const { run, result } = await checked(tree, doc);
  if (!result.ok || result.report.outcome !== 'passed') throw new Error(`fixture draft: ${JSON.stringify(result.ok ? result.report.findings : result.refusal)}`);
  const out = await renderRun(run, { sources: sources(tree.commit), now: () => LATER, probe: neverProbe, loadScreen: async () => SCREEN, renderer: renderLocalDossier, ...over });
  if (!out.ok) throw new Error(`render refused at ${out.refusal.stage}: ${out.refusal.reason}`);
  const files = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full); else files.set(path.relative(out.report.site, full), fs.readFileSync(full, 'utf8'));
    }
  };
  walk(out.report.site);
  return { files, machine: JSON.parse(files.get('machine.json')!) };
}
/** One draft figure as the page draws it: never the derived region's figure, whose arrows are Syzygy's own. */
const figureOf = (page: string, id: string): string => {
  const at = page.search(new RegExp(`<figure[^>]* id="figure-${id}">`, 'u'));
  if (at < 0) throw new Error(`no figure ${id}`);
  return page.slice(at, page.indexOf('</figure>', at) + '</figure>'.length);
};


/** A claim as a node is: Inferred unless `over` says otherwise, citing the readme. */
const part = (id: string, label: string, over: Doc = {}): Doc => ({ id, label, epistemic: 'inferred', citations: [cite(`c-${id}`)], ...over });
const move = (id: string, from: string, to: string, label: string, over: Doc = {}): Doc => ({ ...part(id, label, over), from, to });
const kinded = (id: string, kind: string, members: Doc, home: Doc = { kind: 'section', target: 's1' }): Doc => ({ id, title: `Figure ${id}`, home, kind,
  relationship: `How ${id} reads.`, disposition: { kind: 'produced', assetIds: [id] }, ...members });
// The model the graph figures are views of: a flow over e-a and e-b, a containment of e-d inside e-c, a placement of e-a on e-host.
const MODEL = (): Doc => ({
  elements: [{ ...part('e-a', 'Server'), type: 'module' }, { ...part('e-b', 'Store'), type: 'store' }, { ...part('e-c', 'Repository'), type: 'module' },
    { ...part('e-d', 'Package'), type: 'module', parent: 'e-c' }, { ...part('e-host', 'Host'), type: 'service' }],
  relationships: [{ ...move('r-ab', 'e-a', 'e-b', 'Writes keys'), relation: 'writes' }, { ...move('r-ah', 'e-a', 'e-host', 'Runs on'), relation: 'depends-on-service' }],
});
const on = (target: string, kind: 'section' | 'deep-dive' | 'overview' = 'section'): Doc => (kind === 'overview' ? { kind } : { kind, target });
/** Each figure kind the scenarios draw, with a question of its own unless `question` says otherwise; `ABSENT` leaves it out. */
const FLOW = (id: string, home: Doc, question: unknown = `What calls what in ${id}?`): Doc => withQuestion(kinded(id, 'flow', { view: { elements: ['e-a', 'e-b'], relationships: ['r-ab'] } }, home), question);
const PLACEMENT = (id: string, home: Doc, question: unknown = `Where does ${id} run?`): Doc => withQuestion(kinded(id, 'placement', { view: { elements: ['e-a', 'e-host'], relationships: ['r-ah'] } }, home), question);
const BOXES = (id: string, home: Doc, question: unknown = `What holds what in ${id}?`): Doc => withQuestion(kinded(id, 'containment', { view: { elements: ['e-c', 'e-d'] } }, home), question);
const SEQ = (id: string, home: Doc, question: unknown = `Who speaks first in ${id}?`): Doc => withQuestion(kinded(id, 'sequence', {
  participants: [part(`${id}-client`, 'Client'), part(`${id}-server`, 'Server')], messages: [move(`${id}-m1`, `${id}-client`, `${id}-server`, 'Get a key')] }, home), question);
const STATE = (id: string, home: Doc, question: unknown = `Which states does ${id} pass?`): Doc => withQuestion(kinded(id, 'state', {
  states: [part(`${id}-idle`, 'Idle'), part(`${id}-busy`, 'Busy')], transitions: [move(`${id}-t1`, `${id}-idle`, `${id}-busy`, 'Start'), move(`${id}-t2`, `${id}-busy`, `${id}-idle`, 'Stop')] }, home), question);
const MATRIX = (id: string, home: Doc, question: unknown = `Which store fits ${id}?`): Doc => withQuestion(kinded(id, 'matrix', {
  columns: [part(`${id}-k1`, 'SQLite'), part(`${id}-k2`, 'Postgres')],
  rows: [{ ...part(`${id}-r1`, 'Concurrent writers'), cells: [part(`${id}-x1`, 'One'), part(`${id}-x2`, 'Many')] }] }, home), question);
const SWIM = (id: string, home: Doc, question: unknown = `Who does what in ${id}?`): Doc => withQuestion(kinded(id, 'swimlane', {
  lanes: [part(`${id}-l1`, 'Developer'), part(`${id}-l2`, 'CI')], steps: [{ ...part(`${id}-s1`, 'Push'), lane: `${id}-l1` }, { ...part(`${id}-s2`, 'Test'), lane: `${id}-l2` }] }, home), question);
const DEP = (id: string, home: Doc, question: unknown = `What does ${id} need?`): Doc => withQuestion(kinded(id, 'dependency', { view: { elements: ['e-a', 'e-host'], relationships: ['r-ah'] } }, home), question);
const RECORD = (id: string, home: Doc, question: unknown = `What does ${id} hold?`): Doc => withQuestion(kinded(id, 'record', { fields: [part(`${id}-f1`, 'magic (4 bytes)'), part(`${id}-f2`, 'length (2 bytes)')] }, home), question);
/** Leaves a diagram's `question` out: a default parameter takes `undefined` as its default. */
const ABSENT = Symbol('absent');
function withQuestion(diagram: Doc, question: unknown): Doc {
  return question === ABSENT ? diagram : { ...diagram, question };
}
const NOT_PRODUCED = { kind: 'omitted', reason: 'Not drawn in this tour.', citations: [] };

const paragraph = (id: string): Doc => ({ id, label: 'inferred', basis: 'source', text: `The server keeps keys in memory (${id}).`, citations: [cite(`c-${id}`, 2, 2)], quotations: [], children: [] });
/** A section, or a deep dive under `s1`, produced unless `over` says otherwise; `pageType` absent where it is `undefined`. */
const section = (id: string, pageType: unknown, over: Doc = {}): Doc => ({ id, title: `Page ${id}`, paragraphs: [paragraph(`p-${id}`)],
  disposition: { kind: 'produced', assetIds: [id] }, ...(pageType === undefined ? {} : { pageType }), ...over });
const dive = (id: string, pageType: unknown, over: Doc = {}): Doc => ({ id, title: `Deeper ${id}`, sectionId: 's1', paragraphs: [paragraph(`p-${id}`)],
  disposition: { kind: 'produced', assetIds: [id] }, ...(pageType === undefined ? {} : { pageType }), ...over });
/** A draft of `version` over these pages and diagrams, its figure plan naming every page. `s1` is always the first section. */
function viewDraft(sections: Doc[], diagrams: Doc[], deepDives: Doc[] = [], version = V24): Doc {
  const doc = draftOf(diagrams, version);
  doc['sections'] = sections;
  doc['deepDives'] = deepDives;
  // The model holds what the draft's views show, and nothing else: an element or relationship no view shows is a finding.
  const shown = new Set(diagrams.flatMap((d) => [...(d['view']?.['elements'] ?? []), ...(d['view']?.['relationships'] ?? [])]));
  const model = MODEL();
  doc['model'] = { elements: model['elements'].filter((e: Doc) => shown.has(e['id'])), relationships: model['relationships'].filter((r: Doc) => shown.has(r['id'])) };
  doc['figurePlan'] = [{ home: { kind: 'overview' }, omitted: 'No picture answers better here.' },
    ...sections.map((s) => ({ home: { kind: 'section', target: s['id'] }, omitted: 'The page explains it in words.' })),
    ...deepDives.map((d) => ({ home: { kind: 'deep-dive', target: d['id'] }, omitted: 'The page explains it in words.' }))];
  return doc;
}
const kindsOf = <F extends { readonly kind: string }>(findings: readonly F[], ...kinds: string[]): F[] => findings.filter((f) => kinds.includes(f.kind));
const OWES = (place: string, type: string, kinds: string): string => `${place}: page type ${type} owes a figure of kind ${kinds}, produced and homed on it; draw one, or say why it has none in \`viewOmitted\``;
const QUESTION_DETAIL = (diagram: string): string => `${diagram}: \`question\` is the one question the figure answers, 1 to 300 code points and not white space alone`;
const TYPE_DETAIL = (place: string): string => `${place}: \`pageType\` is one of building-blocks, runtime, deployment, workflow, alternatives and narrative`;
const OMIT_DETAIL = (place: string): string => `${place}: \`viewOmitted\` says, in 1 to 300 code points and not white space alone, why the page has no figure of its view`;

describe('page views: a schema-v24 draft that passes (version 2.74)', () => {
  it('passes check where every page draws the view its type owes, or owes none', async () => {
    const doc = viewDraft([section('s1', 'runtime'), section('bb', 'building-blocks'), section('dp', 'deployment'), section('wf', 'workflow'), section('al', 'alternatives'), section('nr', 'narrative')],
      [FLOW('f', on('s1')), BOXES('c', on('bb')), PLACEMENT('pl', on('dp')), SEQ('q', on('wf')), MATRIX('m', on('al'))]);
    expect(await findingsOf(A, doc)).toEqual(PASSED);
  });

  it('takes each runtime kind the table lists as the view, and a workflow page a swimlane-free sequence or a state not at all', async () => {
    for (const fig of [STATE('st', on('s1')), SEQ('q', on('s1'))]) {
      expect(kindsOf((await findingsOf(A, viewDraft([section('s1', 'runtime')], [fig]))).findings, 'page-view'), fig['kind']).toEqual([]);
    }
    expect(kindsOf((await findingsOf(A, viewDraft([section('s1', 'workflow')], [STATE('st', on('s1'))]))).findings, 'page-view')).toEqual([
      { kind: 'page-view', at: '$.sections[0].pageType', detail: OWES('section s1', 'workflow', 'sequence or swimlane') }]);
  });
});

describe('page views: a missing view (version 2.74)', () => {
  it('names the kinds each type owes, in the table\'s order, at the page type, and nothing for a narrative page', async () => {
    const doc = viewDraft([section('s1', 'runtime'), section('bb', 'building-blocks'), section('dp', 'deployment'), section('wf', 'workflow'), section('al', 'alternatives'), section('nr', 'narrative')],
      [SEQ('q', on('nr'))]);
    const { outcome, findings } = await findingsOf(A, doc);
    expect(outcome).toBe('findings');
    expect(kindsOf(findings, 'page-view', 'figure-question')).toEqual([
      { kind: 'page-view', at: '$.sections[0].pageType', detail: 'section s1: page type runtime owes a figure of kind flow, sequence, swimlane, state, lifecycle or state-machine, produced and homed on it; draw one, or say why it has none in `viewOmitted`' },
      { kind: 'page-view', at: '$.sections[1].pageType', detail: 'section bb: page type building-blocks owes a figure of kind containment, boundary or dependency, produced and homed on it; draw one, or say why it has none in `viewOmitted`' },
      { kind: 'page-view', at: '$.sections[2].pageType', detail: 'section dp: page type deployment owes a figure of kind placement, produced and homed on it; draw one, or say why it has none in `viewOmitted`' },
      { kind: 'page-view', at: '$.sections[3].pageType', detail: 'section wf: page type workflow owes a figure of kind sequence or swimlane, produced and homed on it; draw one, or say why it has none in `viewOmitted`' },
      { kind: 'page-view', at: '$.sections[4].pageType', detail: 'section al: page type alternatives owes a figure of kind matrix, produced and homed on it; draw one, or say why it has none in `viewOmitted`' },
    ]);
  });

  it('runs the scenario "Each page type owes its view" with its own fixture, both arms (R41-CODE note 3)', async () => {
    const pages = [section('s1', 'building-blocks'), section('s2', 'runtime'), section('s3', 'deployment'), section('s4', 'workflow'), section('s5', 'alternatives'), section('s6', 'narrative')];
    const owed = [BOXES('d1', on('s1')), SEQ('d2', on('s2')), PLACEMENT('d3', on('s3')), SWIM('d4', on('s4')), MATRIX('d5', on('s5'))];
    expect(await findingsOf(A, viewDraft(pages, owed))).toEqual(PASSED);
    const wrong = [FLOW('d1', on('s1')), SEQ('d2', on('s2')), DEP('d3', on('s3')), SWIM('d4', on('s4')), RECORD('d5', on('s5'))];
    expect(kindsOf((await findingsOf(A, viewDraft(pages, wrong))).findings, 'page-view')).toEqual([
      { kind: 'page-view', at: '$.sections[0].pageType', detail: 'section s1: page type building-blocks owes a figure of kind containment, boundary or dependency, produced and homed on it; draw one, or say why it has none in `viewOmitted`' },
      { kind: 'page-view', at: '$.sections[2].pageType', detail: 'section s3: page type deployment owes a figure of kind placement, produced and homed on it; draw one, or say why it has none in `viewOmitted`' },
      { kind: 'page-view', at: '$.sections[4].pageType', detail: 'section s5: page type alternatives owes a figure of kind matrix, produced and homed on it; draw one, or say why it has none in `viewOmitted`' },
    ]);
  });

  it('counts no figure that is not produced, homed on another page or on the overview, or of a kind the type does not list', async () => {
    const cases: [string, Doc[]][] = [
      ['not produced', [{ ...FLOW('f', on('s1')), disposition: NOT_PRODUCED }]],
      ['homed on another section', [FLOW('f', on('s2'))]],
      ['homed on a deep dive of the same identity form', [FLOW('f', on('s1', 'deep-dive'))]],
      ['of a kind runtime does not list', [MATRIX('m', on('s1'))]],
    ];
    for (const [name, diagrams] of cases) {
      const deepDives = name.includes('deep dive') ? [dive('s1x', 'narrative')] : [];
      const sections = [section('s1', 'runtime'), section('s2', 'narrative')];
      const doc = viewDraft(sections, diagrams.map((d) => (name.includes('deep dive') ? { ...d, home: on('s1x', 'deep-dive') } : d)), deepDives);
      expect(kindsOf((await findingsOf(A, doc)).findings, 'page-view'), name).toEqual([
        { kind: 'page-view', at: '$.sections[0].pageType', detail: OWES('section s1', 'runtime', 'flow, sequence, swimlane, state, lifecycle or state-machine') }]);
    }
  });

  it('reads a figure homed on a deep dive as that deep dive\'s, never a section\'s of the same identity', async () => {
    const doc = viewDraft([section('s1', 'runtime')], [FLOW('f', on('s1', 'deep-dive'))], [dive('s1', 'narrative')]);
    expect(kindsOf((await findingsOf(A, doc)).findings, 'page-view')).toEqual([
      { kind: 'page-view', at: '$.sections[0].pageType', detail: OWES('section s1', 'runtime', 'flow, sequence, swimlane, state, lifecycle or state-machine') }]);
  });

  it('reads a page that is not produced as owing no view', async () => {
    const omitted = section('s2', 'runtime', { paragraphs: [], disposition: { kind: 'omitted', reason: 'Not needed here.', citations: [] } });
    expect(kindsOf((await findingsOf(A, viewDraft([section('s1', 'narrative'), omitted], []))).findings, 'page-view')).toEqual([]);
  });

  it('counts a figure for its own section alone, and asks no view of a section no Pole lists (R-VIEWS-SPEC-1 note 2)', async () => {
    const doc = viewDraft([section('a', 'runtime'), section('b', 'narrative'), section('c', 'deployment')], [FLOW('f', on('b'))], [dive('dd', 'deployment', { sectionId: 'a' })]);
    doc['poles'] = [{ label: 'How it runs', sections: ['a', 'b'] }];
    // A deep dive has a page of its own, listed by no Pole, and owes its view.
    expect(kindsOf((await findingsOf(A, doc)).findings, 'page-view')).toEqual([
      { kind: 'page-view', at: '$.sections[0].pageType', detail: OWES('section a', 'runtime', 'flow, sequence, swimlane, state, lifecycle or state-machine') },
      { kind: 'page-view', at: '$.deepDives[0].pageType', detail: OWES('deep dive dd', 'deployment', 'placement') }]);
    doc['deepDives'] = [];
    doc['figurePlan'] = doc['figurePlan'].filter((entry: Doc) => entry['home']['kind'] !== 'deep-dive');
    // Listed, the same section owes its view; and an omission on an unlisted section is refused as on a page that owes none.
    doc['poles'] = [{ label: 'How it runs', sections: ['a', 'b', 'c'] }];
    expect(kindsOf((await findingsOf(A, doc)).findings, 'page-view').map((f) => f.at)).toEqual(['$.sections[0].pageType', '$.sections[2].pageType']);
    doc['poles'] = [{ label: 'How it runs', sections: ['a', 'b'] }];
    doc['sections'][2]['viewOmitted'] = 'Nothing is deployed.';
    expect(kindsOf((await findingsOf(A, doc)).findings, 'page-view').slice(1)).toEqual([
      { kind: 'page-view', at: '$.sections[2].viewOmitted', detail: 'section c: the page owes no view; remove `viewOmitted`' }]);
  });

  it('never tells a page to draw a figure where a diagram that may be meant for it is malformed (R-VIEWS-SPEC-1 note 7)', async () => {
    const unknownKind = viewDraft([section('run', 'runtime')], [{ ...SEQ('q', on('run')), kind: 'flowchart' }]);
    const one = (await findingsOf(A, unknownKind)).findings;
    expect(one.some((f) => f.kind === 'schema' && f.at.startsWith('$.diagrams[0]'))).toBe(true);
    expect(kindsOf(one, 'page-view')).toEqual([]);
    // A flow on a workflow page, lacking its `view`: a figure-kind finding alone, and no guess that the page lacks its sequence.
    const { view: _view, ...viewless } = FLOW('f', on('run'));
    const wrongMembers = viewDraft([section('run', 'workflow')], [viewless]);
    wrongMembers['model'] = { elements: [], relationships: [] };
    const two = (await findingsOf(A, wrongMembers)).findings;
    expect(two.filter((f) => f.kind === 'schema' || f.kind === 'figure-kind').map((f) => [f.kind, f.at])).toEqual([['figure-kind', '$.diagrams[0]']]);
    expect(kindsOf(two, 'page-view')).toEqual([]);
    const unresolved = viewDraft([section('run', 'runtime'), section('dp', 'deployment')], [SEQ('q', on('rnu'))]);
    const three = (await findingsOf(A, unresolved)).findings;
    expect(three.filter((f) => f.at.startsWith('$.diagrams[0].home')).map((f) => [f.kind, f.at])).toEqual([['unresolved-reference', '$.diagrams[0].home.target']]);
    expect(kindsOf(three, 'page-view')).toEqual([]);
    // A diagram with no `home` at all: its finding is at `.home`, so no page is told to draw one (R41-CODE, the reviewer's unverified case).
    const { home: _home, ...unhomed } = SEQ('q', on('run'));
    const four = (await findingsOf(A, viewDraft([section('run', 'runtime')], [unhomed]))).findings;
    expect(four.filter((f) => f.at.startsWith('$.diagrams[0]') && f.kind !== 'figure-question').map((f) => [f.kind, f.at])).toEqual([['schema', '$.diagrams[0].home'], ['diagram-home', '$.diagrams[0]']]);
    expect(kindsOf(four, 'page-view')).toEqual([]);
    const five = (await findingsOf(A, viewDraft([section('run', 'runtime')], [{ ...unhomed, kind: 'flowchart' }]))).findings;
    expect(five.some((f) => f.kind === 'schema' && f.at === '$.diagrams[0].home')).toBe(true);
    expect(kindsOf(five, 'page-view')).toEqual([]);
    // A malformed diagram on another page does not excuse this one.
    const elsewhere = viewDraft([section('run', 'runtime'), section('nr', 'narrative')], [{ ...SEQ('q', on('nr')), kind: 'flowchart' }]);
    expect(kindsOf((await findingsOf(A, elsewhere)).findings, 'page-view')).toEqual([
      { kind: 'page-view', at: '$.sections[0].pageType', detail: OWES('section run', 'runtime', 'flow, sequence, swimlane, state, lifecycle or state-machine') }]);
  });

  it('names a deep dive as a deep dive, after every section, and takes a figure homed on it as its view', async () => {
    const doc = viewDraft([section('s1', 'runtime')], [STATE('st', on('d2', 'deep-dive'))], [dive('d1', 'deployment'), dive('d2', 'runtime')]);
    expect(kindsOf((await findingsOf(A, doc)).findings, 'page-view')).toEqual([
      { kind: 'page-view', at: '$.sections[0].pageType', detail: OWES('section s1', 'runtime', 'flow, sequence, swimlane, state, lifecycle or state-machine') },
      { kind: 'page-view', at: '$.deepDives[0].pageType', detail: OWES('deep dive d1', 'deployment', 'placement') },
    ]);
  });
});

describe('page views: a reasoned omission (version 2.74)', () => {
  it('takes a reason on a page that owes a view and has none, and refuses one on a page that draws it or owes none', async () => {
    const doc = viewDraft([section('s1', 'narrative'), section('a', 'runtime', { viewOmitted: 'The run is one call.' }), section('b', 'narrative', { viewOmitted: 'Nothing to draw.' }),
      section('c', 'workflow', { paragraphs: [], disposition: { kind: 'omitted', reason: 'Not needed here.', citations: [] } }), section('d', 'deployment', { viewOmitted: 'It runs wherever node runs.' }),
      section('e', 'workflow', { paragraphs: [], disposition: { kind: 'omitted', reason: 'Not needed here.', citations: [] }, viewOmitted: 'Not drawn.' })],
    [FLOW('f', on('a'))]);
    expect(kindsOf((await findingsOf(A, doc)).findings, 'page-view')).toEqual([
      { kind: 'page-view', at: '$.sections[1].viewOmitted', detail: 'section a: the page draws the view its type owes; remove `viewOmitted`' },
      { kind: 'page-view', at: '$.sections[2].viewOmitted', detail: 'section b: the page owes no view; remove `viewOmitted`' },
      { kind: 'page-view', at: '$.sections[5].viewOmitted', detail: 'section e: the page owes no view; remove `viewOmitted`' },
    ]);
  });
});

describe('page views: a page type, an omission or a question out of bounds (version 2.74)', () => {
  it('reports each in the requirement\'s order, last but the identity screening, and leaves a member that is not a string to the schema check', async () => {
    const doc = viewDraft([section('s1', 'narrative'), section('p1', undefined), section('p2', 'hero'), section('p3', 'runtime', { viewOmitted: 'x'.repeat(301) }),
      section('p4', 'narrative', { viewOmitted: '   ' })],
    [SEQ('d1', on('s1'), ABSENT), SEQ('d2', on('s1'), ''), SEQ('d3', on('s1'), 7)]);
    const { findings } = await findingsOf(A, doc);
    const mine = kindsOf(findings, 'figure-question', 'page-view');
    expect(mine).toEqual([
      { kind: 'figure-question', at: '$.diagrams[0].question', detail: 'the diagram "d1": `question` is the one question the figure answers, 1 to 300 code points and not white space alone' },
      { kind: 'figure-question', at: '$.diagrams[1].question', detail: QUESTION_DETAIL('the diagram "d2"') },
      { kind: 'page-view', at: '$.sections[1].pageType', detail: 'section p1: `pageType` is one of building-blocks, runtime, deployment, workflow, alternatives and narrative' },
      { kind: 'page-view', at: '$.sections[2].pageType', detail: TYPE_DETAIL('section p2') },
      { kind: 'page-view', at: '$.sections[3].viewOmitted', detail: 'section p3: `viewOmitted` says, in 1 to 300 code points and not white space alone, why the page has no figure of its view' },
      { kind: 'page-view', at: '$.sections[4].viewOmitted', detail: OMIT_DETAIL('section p4') },
    ]);
    expect(findings.slice(-mine.length)).toEqual(mine);
    // A string out of its bound, or naming no type, is this version's finding alone, never also the schema check's.
    expect(findings.filter((f) => f.kind === 'schema' && /\.(?:question|pageType|viewOmitted)$/u.test(f.at)).map((f) => f.at)).toEqual(['$.diagrams[2].question']);
    expect(findings.filter((f) => f.at === '$.diagrams[2].question')).toEqual([{ kind: 'schema', at: '$.diagrams[2].question', detail: 'must be a string' }]);
  });

  it('refuses a page type and an omission that are not strings by the schema check alone', async () => {
    const doc = viewDraft([section('s1', 3), section('s2', 'runtime', { viewOmitted: false }), section('s3', 'narrative', { viewOmitted: 7 })], [SEQ('d1', on('s1'))]);
    const { findings } = await findingsOf(A, doc);
    expect(kindsOf(findings, 'page-view')).toEqual([]);
    expect(findings.filter((f) => /^\$\.sections\[\d\]\.(?:pageType|viewOmitted)$/u.test(f.at))).toEqual([
      { kind: 'schema', at: '$.sections[0].pageType', detail: 'must be a string' }, { kind: 'schema', at: '$.sections[1].viewOmitted', detail: 'must be a string' },
      { kind: 'schema', at: '$.sections[2].viewOmitted', detail: 'must be a string' }]);
  });

  it('counts code points, and white space as U+0009 to U+000D and U+0020 alone', async () => {
    const within = `${' '.repeat(299)}x`, astral = '\u{1F600}'.repeat(300), nbsp = '\u00a0', tabbed = '\t\n\u000b\f\r x';
    const doc = viewDraft([section('s1', 'narrative'), section('r1', 'runtime', { viewOmitted: within }), section('r2', 'runtime', { viewOmitted: astral }),
      section('r3', 'runtime', { viewOmitted: nbsp }), section('r4', 'runtime', { viewOmitted: '\t\n\u000b\f\r ' })],
    [SEQ('d1', on('s1'), within), SEQ('d2', on('s1'), astral), SEQ('d3', on('s1'), nbsp), SEQ('d4', on('s1'), tabbed), SEQ('d5', on('s1'), `${astral}x`), SEQ('d6', on('s1'), 'x'.repeat(301))]);
    expect(kindsOf((await findingsOf(A, doc)).findings, 'figure-question', 'page-view')).toEqual([
      { kind: 'figure-question', at: '$.diagrams[4].question', detail: QUESTION_DETAIL('the diagram "d5"') },
      { kind: 'figure-question', at: '$.diagrams[5].question', detail: QUESTION_DETAIL('the diagram "d6"') },
      { kind: 'page-view', at: '$.sections[4].viewOmitted', detail: OMIT_DETAIL('section r4') },
    ]);
  });

  it('names a page or a diagram with no well-formed identity by its path', async () => {
    const doc = viewDraft([section('s1', 'narrative'), section('Bad Id', 'nope')], [{ ...SEQ('d1', on('s1'), ABSENT), id: 'Not An Id' }]);
    const mine = kindsOf((await findingsOf(A, doc)).findings, 'figure-question', 'page-view');
    expect(mine).toEqual([
      { kind: 'figure-question', at: '$.diagrams[0].question', detail: QUESTION_DETAIL('the diagram $.diagrams[0]') },
      { kind: 'page-view', at: '$.sections[1].pageType', detail: TYPE_DETAIL('section $.sections[1]') },
    ]);
  });
});

describe('page views: a member on an object that does not take it (version 2.74, R41-CODE note 2)', () => {
  it('reports a page type or omission on the root, a subsection or a Pole, and a question off a diagram, as a member no schema names', async () => {
    const base = (): Doc => viewDraft([section('run', 'runtime')], [SEQ('q', on('run'))]);
    const sub = { id: 'ss', title: 'Sub', answer: 'An answer.', paragraphs: [paragraph('p-ss')] };
    const cases: [string, (doc: Doc) => void, string][] = [
      ['pageType on the root', (doc) => { doc['pageType'] = 'runtime'; }, '$.pageType'],
      ['viewOmitted on the root', (doc) => { doc['viewOmitted'] = 'Nothing runs.'; }, '$.viewOmitted'],
      ['pageType on a subsection', (doc) => { doc['sections'][0]['subsections'] = [{ ...sub, pageType: 'runtime' }, { ...sub, id: 'st', paragraphs: [paragraph('p-st')] }]; }, '$.sections[0].subsections[0].pageType'],
      ['viewOmitted on a Pole', (doc) => { doc['poles'] = [{ label: 'How it runs', sections: ['run'], viewOmitted: 'Nothing runs.' }]; }, '$.poles[0].viewOmitted'],
      ['question on a section', (doc) => { doc['sections'][0]['question'] = 'What runs?'; }, '$.sections[0].question'],
      ['question on the root', (doc) => { doc['question'] = 'What runs?'; }, '$.question'],
    ];
    for (const [name, put, at] of cases) {
      const doc = base();
      put(doc);
      const { findings } = await findingsOf(A, doc);
      expect(findings.filter((f) => f.at === at), name).toEqual([{ kind: 'schema', at, detail: 'is not a field of this form' }]);
      expect(kindsOf(findings, 'page-view', 'figure-question'), name).toEqual([]);
    }
  });

  it('reports a page type on the hero as any member the hero does not name: the hero finding, as before version 2.74', async () => {
    const HERO = { kind: 'hero', at: '$.hero', detail: '`hero` is exactly one of {"figure": <diagram id>} and {"omitted": <claim block>}' };
    for (const member of ['pageType', 'viewOmitted', 'foo']) {
      const doc = viewDraft([section('run', 'runtime')], [SEQ('q', on('run'))]);
      doc['hero'] = { ...doc['hero'], [member]: 'runtime' };
      const { findings } = await findingsOf(A, doc);
      expect(findings.filter((f) => f.at === '$.hero' || f.at.startsWith('$.hero.')), member).toEqual([HERO]);
      expect(kindsOf(findings, 'page-view'), member).toEqual([]);
    }
  });
});

describe('page views: the overview owes its hero alone (version 2.74)', () => {
  it('takes no page type for the overview, and a placement homed there is not a deployment page\'s view', async () => {
    const narrative = viewDraft([section('s1', 'narrative')], [SEQ('q', on('s1'))]);
    expect(kindsOf((await findingsOf(A, narrative)).findings, 'page-view', 'hero')).toEqual([]);
    const doc = viewDraft([section('s1', 'deployment')], [PLACEMENT('pl', on('', 'overview'))]);
    doc['hero'] = { figure: 'pl' };
    const { findings } = await findingsOf(A, doc);
    expect(kindsOf(findings, 'hero')).toEqual([]);
    expect(kindsOf(findings, 'page-view')).toEqual([{ kind: 'page-view', at: '$.sections[0].pageType', detail: OWES('section s1', 'deployment', 'placement') }]);
  });
});

describe('page views: an earlier schema keeps its findings (version 2.74)', () => {
  it('reports each new member of a v23 draft as field-version, immediately after the state kind\'s, in place of its schema finding', async () => {
    const stored = draftOf([kinded('f', 'sequence', { participants: [part('f-a', 'A'), part('f-b', 'B')], messages: [move('f-m', 'f-a', 'f-b', 'Asks')] })], V23);
    expect(await findingsOf(A, stored)).toEqual(PASSED);
    const added = structuredClone(stored);
    added['diagrams'][0]['question'] = 'What is asked?';
    added['sections'][0]['pageType'] = 'runtime';
    added['sections'][0]['viewOmitted'] = 'No figure.';
    added['diagrams'].push(kinded('g', 'state', { states: [part('g-a', 'A'), part('g-b', 'B')], transitions: [move('g-t', 'g-a', 'g-b', 'Go')] }));
    added['diagrams'][1]['kind'] = 'state';
    const asV22 = { ...added, schemaVersion: 'polaris-dossier-local-draft-v22' };
    expect((await findingsOf(A, added)).findings).toEqual([
      { kind: 'field-version', at: '$.diagrams[0].question', detail: 'the diagram "f": `question` needs draft schema polaris-dossier-local-draft-v24' },
      { kind: 'field-version', at: '$.sections[0].pageType', detail: 'section s1: `pageType` needs draft schema polaris-dossier-local-draft-v24' },
      { kind: 'field-version', at: '$.sections[0].viewOmitted', detail: 'section s1: `viewOmitted` needs draft schema polaris-dossier-local-draft-v24' },
    ]);
    const older = (await findingsOf(A, asV22)).findings.filter((f) => f.kind === 'field-version');
    expect(older.map((f) => f.at)).toEqual(['$.diagrams[1].kind', '$.diagrams[1].states', '$.diagrams[1].transitions', '$.diagrams[0].question', '$.sections[0].pageType', '$.sections[0].viewOmitted']);
  });

  it('renders a v23 draft with no question span or rule', async () => {
    const { files } = await rendered(A, draftOf([STATE('st', on('s1'), ABSENT)], V23));
    for (const [name, body] of files) expect(body, name).not.toContain('figure-question');
  });
});

describe('page views: every figure shows its question in its caption (version 2.74)', () => {
  const FIVE = (): Doc[] => [FLOW('f', on('s1'), 'Which part calls <store> first?'), BOXES('c', on('s1'), 'What does the repository hold?'), SEQ('q', on('s1'), 'Who asks the server for a key?'),
    STATE('st', on('s1'), 'When is the job busy?'), MATRIX('m', on('s1'), 'Which store takes many writers?')];
  const QUESTIONS = ['Which part calls &lt;store&gt; first?', 'What does the repository hold?', 'Who asks the server for a key?', 'When is the job busy?', 'Which store takes many writers?'];
  const RULE = '.figure-question{display:block;font-weight:normal;color:var(--muted)}';
  const pageHolding = (files: Map<string, string>, id: string): [string, string] => [...files].find(([, body]) => body.includes(` id="figure-${id}">`))!;

  it('holds the question after the title in each kind\'s caption, once, with the rule once on that page alone', async () => {
    const { files, machine } = await rendered(A, viewDraft([section('s1', 'runtime'), section('s2', 'narrative')], FIVE()));
    const [name, page] = pageHolding(files, 'f');
    ['f', 'c', 'q', 'st', 'm'].forEach((id, k) => {
      const fig = figureOf(page, id);
      const caption = fig.slice(fig.indexOf('<figcaption'), fig.indexOf('</figcaption>') + '</figcaption>'.length);
      expect(caption, id).toMatch(new RegExp(`^<figcaption[^>]*>Figure ${id}<span class="figure-question">${QUESTIONS[k]!.replace('?', '\\?')}</span></figcaption>$`, 'u'));
    });
    expect(figureOf(page, 'f')).toContain('<span class="figure-question">Which part calls &lt;store&gt; first?</span></figcaption>');
    expect(page.split(RULE).length - 1).toBe(1);
    expect(page.indexOf(RULE)).toBeGreaterThan(page.indexOf('.figure-html'));
    // A page with no figure carries neither a question nor the rule; every other page's own figures are Syzygy's (see the next test).
    for (const [other, body] of files) if (other !== name && !body.includes('<figcaption')) expect(body, other).not.toContain('figure-question');
    // The question is in its caption alone: nowhere else on any page, nor in machine.json.
    for (const question of QUESTIONS) expect([...files.values()].join('').split(question).length - 1, question).toBe(1);
    for (const question of ['Which part calls', 'What does the repository hold?', 'Who asks the server for a key?', 'When is the job busy?', 'Which store takes many writers?']) {
      expect(JSON.stringify(machine), question).not.toContain(question);
    }
    expect(page).not.toMatch(/<script/iu);
  });

  it('gives each figure Syzygy draws itself its fixed question, and none in a v23 draft (R-VIEWS-SPEC-1 B1)', async () => {
    const excerpt = { kind: 'code', id: 'x', citation: { id: 'c-x', path: 'README.md', startLine: 1, endLine: 2 } };
    const doc = viewDraft([section('s1', 'narrative', { paragraphs: [paragraph('p-s1'), excerpt] })], []);
    const { files } = await rendered(A, doc);
    const all = [...files.values()].join('');
    expect(all).toContain('<span class="figure-question">What do these lines of the file say?</span></figcaption>');
    expect(all).toContain('Derived by Syzygy from the pinned tree<span class="figure-question">What does the repository hold at its top level?</span></figcaption>');
    for (const [name, body] of files) {
      if (!body.includes('<figcaption')) continue;
      const captions = [...body.matchAll(/<figcaption[^>]*>(.*?)<\/figcaption>/gu)].map((m) => m[1]!);
      for (const caption of captions) expect(caption, name).toMatch(/<span class="figure-question">[^<]+<\/span>$/u);
      expect(body.split('.figure-question{').length - 1, name).toBe(1);
    }
    // An excerpt whose file screening withholds is rendered unverified, and holds the same question.
    const withheld = { kind: 'code', id: 'y', citation: { id: 'c-y', path: '.env', startLine: 1, endLine: 1 } };
    const unverified = await rendered(B, viewDraft([section('s1', 'narrative', { paragraphs: [paragraph('p-s1'), withheld] })], []));
    expect([...unverified.files.values()].join('')).toContain('as the agent gave them, unverified</span><span class="figure-question">What do these lines of the file say?</span></figcaption>');
    const older = await rendered(A, { ...viewDraft([section('s1', undefined, { paragraphs: [paragraph('p-s1'), excerpt] })], [], [], V23) });
    for (const [name, body] of older.files) expect(body, name).not.toContain('figure-question');
  });

  it('holds the question in a hero figure\'s caption too', async () => {
    const doc = viewDraft([section('s1', 'narrative')], [FLOW('f', on('', 'overview'), 'What does the server write?')]);
    doc['hero'] = { figure: 'f' };
    const { files } = await rendered(A, doc);
    const page = files.get('index.html')!;
    expect(page).toContain('<span class="figure-question">What does the server write?</span></figcaption>');
    expect(page.split('.figure-question{').length - 1).toBe(1);
  });
});

describe('page views: a withheld question and unpublished scaffolding (version 2.74)', () => {
  it('withholds a question a detector matches, and gives a figure of withheld elements the question `Withheld item`', async () => {
    const token = 'ghp_SENTINELquestion0123456789abcdefABCD';
    const held = { ...SEQ('h', on('s1'), 'What is hidden?'), participants: [{ ...part('h-client', 'Client'), citations: [{ id: 'c-h1', path: '.env', startLine: 1, endLine: 1 }] },
      { ...part('h-server', 'Server'), citations: [{ id: 'c-h2', path: '.env', startLine: 1, endLine: 1 }] }],
    messages: [{ ...move('h-m1', 'h-client', 'h-server', 'Get a key'), citations: [{ id: 'c-h3', path: '.env', startLine: 1, endLine: 1 }] }] };
    const { files, machine } = await rendered(B, viewDraft([section('s1', 'runtime')], [STATE('st', on('s1'), `Which token is ${token}?`), held]));
    for (const [name, body] of files) expect(body, name).not.toContain(token);
    expect(JSON.stringify(machine)).not.toContain(token);
    const page = [...files.values()].find((body) => body.includes(' id="figure-st">'))!;
    expect(figureOf(page, 'st')).toContain('<span class="figure-question">[withheld: a secret detector matches this text]</span></figcaption>');
    expect(figureOf(page, 'h')).toContain('>Withheld item<span class="figure-question">Withheld item</span></figcaption>');
    expect(page).not.toContain('What is hidden?');
  });

  it('measures a draft with its pages\' types and omissions as the same draft without them (R41-CODE note 4)', () => {
    const encode = (doc: Doc): Uint8Array => new TextEncoder().encode(JSON.stringify({ ...doc, pinnedRevision: A.commit }));
    const typed = viewDraft([section('s1', 'runtime')], [FLOW('f', on('s1'))], [dive('d1', 'deployment', { viewOmitted: 'Nothing is deployed.' })]);
    const bare = structuredClone(typed);
    for (const page of [...bare['sections'], ...bare['deepDives']]) { delete page['pageType']; delete page['viewOmitted']; }
    const measured = measureDraft(encode(typed), () => 2000);
    expect(measured.outcome).toBe('measured');
    expect(measured).toEqual(measureDraft(encode(bare), () => 2000));
  });

  it('publishes the same bytes whatever a page\'s type and omission say', async () => {
    const reason = 'SENTINEL-OMISSION the run is one call';
    const one = await rendered(A, viewDraft([section('s1', 'runtime')], [FLOW('f', on('s1'))], [dive('d1', 'runtime', { viewOmitted: reason })]));
    const two = await rendered(A, viewDraft([section('s1', 'narrative')], [FLOW('f', on('s1'))], [dive('d1', 'runtime', { viewOmitted: 'SENTINEL-OMISSION reworded' })]));
    expect([...two.files.keys()].sort()).toEqual([...one.files.keys()].sort());
    for (const [name, body] of one.files) expect(two.files.get(name), name).toBe(body);
    for (const [name, body] of one.files) {
      expect(body, name).not.toContain('SENTINEL-OMISSION');
      expect(body, name).not.toContain('pageType');
      expect(body, name).not.toContain('viewOmitted');
    }
  });
});

describe('page views: the review packet (version 2.74)', () => {
  it('hands the reviewer the draft without any page\'s type or omission, keeping each figure\'s question', () => {
    const doc = viewDraft([section('s1', 'runtime', { viewOmitted: 'SENTINEL-OMISSION' })], [FLOW('f', on('s1'), 'What calls the store?')], [dive('d1', 'narrative', { viewOmitted: 'SENTINEL-DIVE' })]);
    const view = packetDraftView(doc) as Doc;
    for (const page of [...view['sections'], ...view['deepDives']]) {
      expect(page).not.toHaveProperty('pageType');
      expect(page).not.toHaveProperty('viewOmitted');
    }
    expect(view['diagrams'][0]['question']).toBe('What calls the store?');
    expect(JSON.stringify(view)).not.toContain('SENTINEL');
  });
});

describe('page views: the published schema (version 2.74)', () => {
  it('types the three members as strings, describes each, and requires none', () => {
    const document = draftSchemaDocument({ pinnedRevision: 'a'.repeat(40), maxQuestions: 1 }, LOCAL_DRAFT_SCHEMA_VERSION_V29) as Doc;
    expect(document['$id']).toBe('urn:syzygy:polaris-dossier:polaris-dossier-local-draft-v29');
    const arms = document['properties']['diagrams']['items']['oneOf'] as Doc[];
    expect(arms.length).toBeGreaterThan(0);
    for (const arm of arms) {
      expect(arm['properties']['question']).toEqual({ type: 'string', description: 'Required. The one question the figure answers, as a reader would ask it: 1 to 300 code points, not white space alone. Syzygy prints it in the figure\'s caption, under its title.' });
      expect(arm['required']).not.toContain('question');
    }
    for (const member of ['sections', 'deepDives']) {
      const item = document['properties'][member]['items'];
      expect(Object.keys(item['properties']).filter((key) => key === 'pageType' || key === 'viewOmitted'), member).toEqual(['pageType', 'viewOmitted']);
      expect(item['properties']['pageType']['type']).toBe('string');
      expect(item['properties']['pageType']).not.toHaveProperty('enum');
      expect(item['properties']['viewOmitted']['type']).toBe('string');
      expect(item['required']).not.toContain('pageType');
      expect(item['required']).not.toContain('viewOmitted');
    }
  });
});
