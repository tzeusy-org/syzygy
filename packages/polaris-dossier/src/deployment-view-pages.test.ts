import { declaredSubjectFixture, policyFixture } from './full-run.testkit.js';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { issueBrief } from './brief.js';
import { draftSchemaDocument, LOCAL_DRAFT_SCHEMA_VERSION_V29 } from './draft-schema.js';
import { checkDraft, type CheckDeps, type CheckResult } from './check.js';
import { NO_PROVIDER_STATEMENTS, type GateSources, type GateState } from './gate-sources.js';
import { renderRun, type DossierRenderer, type RenderDeps } from './render.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
import { buildDossierScreen } from './screen.js';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';

// The deployment view (REQ-polaris-generation-034 version 2.77, schema v26, page-view table v2, syzygy-3efd.42), each scenario over a
// pinned tree built here with the git CLI: one tree per format (Compose, Kubernetes, Terraform) and one that declares none. Every expected
// finding, sentence, label and count is a literal written from the requirement's text and the fixture, never imported from the modules
// under test. The harness is page-views.test.ts's, its policy admitting `.yaml` and `.tf` files too.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V24 = 'polaris-dossier-local-draft-v24', V25 = 'polaris-dossier-local-draft-v25', V26 = 'polaris-dossier-local-draft-v26';

const LIVE_POLICY = JSON.parse(fs.readFileSync(path.join(REAL_ROOT, '.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json'), 'utf8'));
const POLICY = new TextEncoder().encode(JSON.stringify({
  policyId: 'fixture-public-source', policyVersion: '1', detectors: LIVE_POLICY.detectors, sourceAdmission: LIVE_POLICY.sourceAdmission,
  publicSourceScope: { contentClassification: { rules: [{ class: 'code-content', sourceExtensions: ['.ts', '.md', '.json', '.txt', '.yaml', '.tf'] }] } },
}));
const SCREEN = buildDossierScreen(POLICY, true, null, 'public');

/** The scenario's tree: three files, whose paths no secret detector matches. */
const TREE_A: Record<string, string> = { 'README.md': 'Kestrel is a small server.\nIt keeps keys in memory.\n', 'src/a.ts': 'export const a = 1;\n', 'web/package.json': '{\n  "name": "web",\n  "dependencies": { "left-pad": "1.3.0" }\n}\n' };

const COMPOSE = 'services:\n  web:\n    image: nginx:1.27\n    ports:\n      - "8080:80"\n    depends_on: [api]\n  api:\n    image: app/api:2\n'
  + '    depends_on:\n      - db\n      - cache\n  db:\n    image: postgres:16\n';
const KUBERNETES = 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\n---\napiVersion: v1\nkind: Service\n';
const TERRAFORM = 'resource "aws_instance" "web" {\n  ami = "x"\n}\n\nmodule "vpc" {\n  source = "./modules/vpc"\n}\n';
/** The spec's combined scenario: a Deployment and a Service, both named `api`, and the Terraform file. */
const KUBERNETES_NAMED = 'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\n---\napiVersion: v1\nkind: Service\nmetadata:\n  name: api\n';
/** 26 Compose services, s01 to s26, each with no image and no dependency: one box past the bound. */
const COMPOSE_26 = `services:\n${Array.from({ length: 26 }, (_, i) => `  s${String(i + 1).padStart(2, '0')}: {}\n`).join('')}`;
/** A fake token assembled from pieces, as a directory name: a secret detector matches the path, so the file under it is never read. */
const SECRET_DIR = ['gh', 'p_', 'k'.repeat(36)].join('');

interface Pinned { readonly origin: string; readonly commit: string }
function pinnedTree(files: Record<string, string>, gitlinks: readonly string[] = []): Pinned {
  const origin = tempDir('dossier-depview-origin-');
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

let A: Pinned, C: Pinned, K: Pinned, T: Pinned, U: Pinned, S: Pinned, P: Pinned, KT: Pinned, M: Pinned, W: Pinned, V: Pinned;
let renderLocalDossier: DossierRenderer;
beforeAll(async () => {
  renderLocalDossier = ((await import(RENDERER_MODULE)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
  A = pinnedTree(TREE_A);
  C = pinnedTree({ ...TREE_A, 'compose.yaml': COMPOSE });
  K = pinnedTree({ ...TREE_A, 'deploy/app.yaml': KUBERNETES });
  T = pinnedTree({ ...TREE_A, 'infra/main.tf': TERRAFORM });
  // A Compose file that does not parse: its facts are Unknown, so the view is too.
  U = pinnedTree({ ...TREE_A, 'compose.yaml': 'services:\n  - web\n' });
  // A Compose file under `tests/`, which version 2.7 sets apart and never reads.
  S = pinnedTree({ ...TREE_A, 'tests/docker-compose.yml': COMPOSE });
  // The Compose tree with a second Compose file that does not parse: the view is drawn and partial.
  P = pinnedTree({ ...TREE_A, 'compose.yaml': COMPOSE, 'b/compose.yaml': 'services:\n  - web\n' });
  // R42-CODE N5: the spec's combined tree, the too-many tree, and the withheld and values-left-out reasons end to end.
  KT = pinnedTree({ ...TREE_A, 'deploy/app.yaml': KUBERNETES_NAMED, 'infra/main.tf': TERRAFORM });
  M = pinnedTree({ ...TREE_A, 'compose.yaml': COMPOSE_26 });
  W = pinnedTree({ ...TREE_A, [`${SECRET_DIR}/compose.yaml`]: COMPOSE });
  V = pinnedTree({ ...TREE_A, 'compose.yaml': `services:\n  ${'s'.repeat(300)}:\n    image: a\n` });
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
const draftOf = (diagrams: Doc[], version = V26): Doc => ({
  schemaVersion: version,
  pinnedRevision: '',
  sessionId: 'authoring-session-1',
  title: 'Kestrel',
  introduction: { id: 'intro', label: 'non-normative', text: 'A tour of the tree.' },
  understanding: Object.fromEntries(UNDERSTANDING.map((key) => [key, [{ id: `u-${key}`, label: 'inferred', ...(key === 'terminology' && version !== V24 ? { term: 'Key store' } : {}), statement: 'A statement.', scope: 'The server.', citations: [cite(`u-${key}-c`)] }]])),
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
  const clone = path.join(tempDir('dossier-depview-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-depview-state-'), RUN_ID);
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
const PLACEMENT = (id: string, home: Doc, question: unknown = `Where does ${id} run?`): Doc => withQuestion(kinded(id, 'placement', { view: { elements: ['e-a', 'e-host'], relationships: ['r-ah'] } }, home), question);
/** Leaves a diagram's `question` out: a default parameter takes `undefined` as its default. */
const ABSENT = Symbol('absent');
function withQuestion(diagram: Doc, question: unknown): Doc {
  return question === ABSENT ? diagram : { ...diagram, question };
}

const paragraph = (id: string): Doc => ({ id, label: 'inferred', basis: 'source', text: `The server keeps keys in memory (${id}).`, citations: [cite(`c-${id}`, 2, 2)], quotations: [], children: [] });
/** A section, or a deep dive under `s1`, produced unless `over` says otherwise; `pageType` absent where it is `undefined`. */
const section = (id: string, pageType: unknown, over: Doc = {}): Doc => ({ id, title: `Page ${id}`, paragraphs: [paragraph(`p-${id}`)],
  disposition: { kind: 'produced', assetIds: [id] }, ...(pageType === undefined ? {} : { pageType }), ...over });
const dive = (id: string, pageType: unknown, over: Doc = {}): Doc => ({ id, title: `Deeper ${id}`, sectionId: 's1', paragraphs: [paragraph(`p-${id}`)],
  disposition: { kind: 'produced', assetIds: [id] }, ...(pageType === undefined ? {} : { pageType }), ...over });
/** A draft of `version` over these pages and diagrams, its figure plan naming every page. `s1` is always the first section. */
function viewDraft(sections: Doc[], diagrams: Doc[], deepDives: Doc[] = [], version = V26): Doc {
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
const OWES = (place: string, type: string, kinds: string): string => `${place}: page type ${type} owes a figure of kind ${kinds}, produced and homed on it; draw one, or say why it has none in \`viewOmitted\``;

const DERIVED = (place: string): string => `${place}: Syzygy draws the deployment view the repository declares on this page; remove \`viewOmitted\``;
const OMITTED = { viewOmitted: 'The repository states no deployment.' };
/** `s1` a narrative page, and `s2` a deployment page with `over`. */
const deploymentDraft = (over: Doc = {}, diagrams: Doc[] = [], version = V26): Doc => viewDraft([section('s1', 'narrative'), section('s2', 'deployment', over)], diagrams, [], version);

const MAP = 'maps/infrastructure.html';
const CAPTION = 'Deployment view: what the Compose, Kubernetes and Terraform files declare';
const QUESTION = 'What does the repository declare it deploys, and what depends on what?';
const ENDING_V26 = 'The deployment view below is drawn by rule deployment-view version 1 from the facts of compose-file, kubernetes-manifest and terraform-configuration.';
const ENDING_EARLIER = 'No figure is drawn: no rule of this version draws one from these facts.';
/** The one computed figure of index `index` on `page`, or undefined. */
const computedFigure = (page: string, index: string): string | undefined => {
  const at = page.indexOf(`<figcaption id="diagram-title-${index}">`);
  if (at < 0) return undefined;
  const open = page.lastIndexOf('<figure', at);
  return page.slice(open, page.indexOf('</figure>', at) + '</figure>'.length);
};
/** A figure's text form: each list item's text, tags removed. */
const listOf = (figure: string): string[] => [...figure.matchAll(/<li class="inferred">(.*?)<\/li>/gu)].map((m) => m[1]!.replace(/<[^>]+>/gu, ''));
/** The map forms' style rule, which only a map page carries (version 2.9). */
const MAP_STYLE = '.map-forms{container-type:inline-size}';
const manifestIds = (figure: string): string[] => [...new Set([...figure.matchAll(/data-manifest-id="([^"]+)"/gu)].map((m) => m[1]!))];

describe('deployment view: check (version 2.77, table v2)', () => {
  it('takes the drawn deployment view as a deployment page\'s view where the page draws no placement', async () => {
    expect(await findingsOf(C, deploymentDraft())).toEqual(PASSED);
  });

  it('refuses a reason on that page: Syzygy draws its view', async () => {
    expect(await findingsOf(C, deploymentDraft(OMITTED))).toEqual({ outcome: 'findings', findings: [{ kind: 'page-view', at: '$.sections[1].viewOmitted', detail: DERIVED('section s2') }] });
  });

  it('asks a deployment page for a placement where the tree declares none, or what it declares is Unknown, as table v1 does', async () => {
    const owes = { outcome: 'findings', findings: [{ kind: 'page-view', at: '$.sections[1].pageType', detail: OWES('section s2', 'deployment', 'placement') }] };
    expect(await findingsOf(A, deploymentDraft())).toEqual(owes);
    expect(await findingsOf(U, deploymentDraft())).toEqual(owes);
    expect(await findingsOf(A, deploymentDraft(OMITTED))).toEqual(PASSED);
  });

  it('serves the deployment row alone: a runtime page with no figure still owes its view where the deployment view is drawn', async () => {
    expect(await findingsOf(C, viewDraft([section('s1', 'narrative'), section('s2', 'runtime')], []))).toEqual({ outcome: 'findings',
      findings: [{ kind: 'page-view', at: '$.sections[1].pageType', detail: OWES('section s2', 'runtime', 'flow, sequence, swimlane, state, lifecycle or state-machine') }] });
  });

  it('names page-view table v2 in the published schema\'s pageType description', () => {
    const document = draftSchemaDocument({ pinnedRevision: 'a'.repeat(40), maxQuestions: 1 }, LOCAL_DRAFT_SCHEMA_VERSION_V29) as Doc;
    for (const member of ['sections', 'deepDives']) {
      const description: string = document['properties'][member]['items']['properties']['pageType']['description'];
      expect(description).toContain('from page-view table polaris-dossier-page-views-v2:');
      expect(description).not.toContain('page-views-v1');
    }
  });

  it('keeps a v24 draft\'s findings: table v1 names no derived view', async () => {
    expect(await findingsOf(C, deploymentDraft({}, [], V24))).toEqual({ outcome: 'findings', findings: [{ kind: 'page-view', at: '$.sections[1].pageType', detail: OWES('section s2', 'deployment', 'placement') }] });
  });

  it('takes a placement drawn on the page as its view', async () => {
    expect(await findingsOf(C, deploymentDraft({}, [PLACEMENT('f-place', on('s2'))]))).toEqual(PASSED);
  });
});

describe('deployment view: render (version 2.77)', () => {
  it('Compose: draws the view on the infrastructure map and on the deployment page, and publishes its state and counts', async () => {
    const { files, machine } = await rendered(C, deploymentDraft());
    const map = files.get(MAP)!;
    expect(map).toContain(ENDING_V26);
    expect(map).not.toContain(ENDING_EARLIER);
    const figure = computedFigure(map, 'map-infrastructure-1')!;
    expect(figure.startsWith('<figure class="computed-map" data-visual-provenance="computed" data-map="infrastructure">')).toBe(true);
    expect(figure).toContain(`<figcaption id="diagram-title-map-infrastructure-1">${CAPTION}<span class="figure-question">${QUESTION}</span></figcaption>`);
    expect(listOf(figure)).toEqual(['service web: nginx:1.27 depends on service api: app/api:2', 'service api: app/api:2 depends on service db: postgres:16']);
    // The facts are numbered in path order, so the Compose file's come first: the arrows' identities, then the boxes', as the drawing holds them.
    expect(manifestIds(figure)).toEqual(['_manifest-4', '_manifest-7', '_manifest-1', '_manifest-5', '_manifest-9']);
    expect(map.indexOf('</figure>')).toBeLessThan(map.indexOf('<h2>Every declared fact</h2>'));
    // The same figure on the deployment page, after its own figures, indexed by the page; none on the narrative page's section.
    const page = files.get('index.html')!;
    const onPage = computedFigure(page, '_deployment-section-s2')!;
    // On the page, with no style rule to mark them, each item ends with words that say it is Inferred (R42-CODE N1); the map's do not.
    expect(listOf(onPage)).toEqual(['service web: nginx:1.27 depends on service api: app/api:2 (inferred)', 'service api: app/api:2 depends on service db: postgres:16 (inferred)']);
    expect(listOf(figure).some((item) => item.endsWith('(inferred)'))).toBe(false);
    // One form on the page: the drawing, then its text form, with no form switch and no map style rule on the page.
    expect(onPage).toContain('<div class="diagram-scroll"><svg');
    expect(onPage).toContain('</svg></div><ol class="deployment-list" id="diagram-text-_deployment-section-s2">');
    expect(onPage).toContain('aria-labelledby="diagram-title-_deployment-section-s2" aria-describedby="diagram-text-_deployment-section-s2"');
    expect(onPage).not.toContain('map-forms');
    expect(page).not.toContain(MAP_STYLE);
    expect(map).toContain(MAP_STYLE);
    expect(onPage).toContain('<p class="diagram-tally">3 boxes and 2 arrows, derived by Syzygy: 0 observed, 5 inferred, 0 unknown.</p>');
    expect(page.indexOf('id="section-s2"')).toBeLessThan(page.indexOf('diagram-title-_deployment-section-s2'));
    expect(page).not.toContain('diagram-title-_deployment-section-s1');
    expect(page).not.toContain('deployment-partial');
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'drawn', reason: null, boxes: 3, arrows: 2 });
    expect(machine['computedMaps']['infrastructure']['figures']).toBe(1);
    expect(JSON.stringify(machine)).not.toContain('_deployment-');
  });

  it('Kubernetes and Terraform: one box per object, resource and module, and no arrow', async () => {
    const k = await rendered(K, deploymentDraft());
    expect(listOf(computedFigure(k.files.get(MAP)!, 'map-infrastructure-1')!)).toEqual(['Deployment api', 'Service with no name']);
    expect(k.machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'drawn', reason: null, boxes: 2, arrows: 0 });
    const t = await rendered(T, deploymentDraft());
    expect(listOf(computedFigure(t.files.get(MAP)!, 'map-infrastructure-1')!)).toEqual(['aws_instance web', 'module vpc']);
    expect(t.machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'drawn', reason: null, boxes: 2, arrows: 0 });
  });

  it('none declared: says so on the map, draws no figure anywhere, and publishes the state', async () => {
    const { files, machine } = await rendered(A, deploymentDraft(OMITTED));
    const map = files.get(MAP)!;
    expect(map).toContain('<p class="deployment-omitted" data-deployment-view="none-declared">No deployment view is drawn: no Compose file, Kubernetes manifest or Terraform configuration of the tree declares a service, an object, a resource or a module.</p><h2>Every declared fact</h2>');
    expect(computedFigure(map, 'map-infrastructure-1')).toBeUndefined();
    expect(files.get('index.html')).not.toContain('diagram-title-_deployment-');
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'none-declared', reason: null, boxes: 0, arrows: 0 });
    expect(machine['computedMaps']['infrastructure']['figures']).toBe(0);
  });

  it('Unknown: names the reason, never that nothing is declared', async () => {
    const { files, machine } = await rendered(U, deploymentDraft(OMITTED));
    expect(files.get(MAP)).toContain('<p class="deployment-omitted" data-deployment-view="unknown" data-epistemic="unknown">The deployment view is Unknown: a candidate file of these rules is Unknown, or is read and counted and not listed, and no fact recorded declares a service, an object, a resource or a module.</p>');
    expect(files.get(MAP)).not.toContain('data-deployment-view="none-declared"');
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'unknown', reason: 'unread', boxes: 0, arrows: 0 });
  });

  it('a set-apart candidate and nothing else: Unknown with its reason, and the deployment page owes its view', async () => {
    const { files, machine } = await rendered(S, deploymentDraft(OMITTED));
    expect(files.get(MAP)).toContain('<p class="deployment-omitted" data-deployment-view="unknown" data-epistemic="unknown">The deployment view is Unknown: a candidate file of these rules is set apart as vendored, generated or test content, and no fact recorded declares a service, an object, a resource or a module.</p>');
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'unknown', reason: 'set-apart', boxes: 0, arrows: 0 });
    expect(await findingsOf(S, deploymentDraft())).toEqual({ outcome: 'findings', findings: [{ kind: 'page-view', at: '$.sections[1].pageType', detail: OWES('section s2', 'deployment', 'placement') }] });
  });

  it('a partial view says it may be incomplete on the map and on the page, and still serves as the page\'s view', async () => {
    expect(await findingsOf(P, deploymentDraft())).toEqual(PASSED);
    const { files, machine } = await rendered(P, deploymentDraft());
    const partial = '<p class="deployment-partial" data-epistemic="unknown">This view may be incomplete: a candidate file of these rules is Unknown, or is read and counted and not listed.</p>';
    const map = files.get(MAP)!;
    expect(map).toContain(`</figure>${partial}<h2>Every declared fact</h2>`);
    expect(files.get('index.html')).toContain(`</figure>${partial}`);
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'drawn', reason: 'unread', boxes: 3, arrows: 2 });
  });

  it('a page drawing its own placement shows it and not the derived figure', async () => {
    const { files } = await rendered(C, deploymentDraft({}, [PLACEMENT('f-place', on('s2'))]));
    expect(files.get('index.html')).not.toContain('diagram-title-_deployment-section-s2');
    expect(computedFigure(files.get(MAP)!, 'map-infrastructure-1')).toBeDefined();
  });

  it('a deep dive of type deployment shows it, indexed by the dive', async () => {
    const doc = viewDraft([section('s1', 'narrative')], [], [dive('d1', 'deployment')]);
    const { files } = await rendered(C, doc);
    const page = [...files.entries()].find(([, body]) => body.includes('id="deep-dive-d1"'))![1];
    expect(listOf(computedFigure(page, '_deployment-deep-dive-d1')!)).toEqual(['service web: nginx:1.27 depends on service api: app/api:2 (inferred)', 'service api: app/api:2 depends on service db: postgres:16 (inferred)']);
  });

  it('keeps a v24 draft\'s bytes: no figure on the map, its old ending, and no deploymentView member', async () => {
    const { files, machine } = await rendered(C, deploymentDraft(OMITTED, [], V24));
    expect(files.get(MAP)).toContain(ENDING_EARLIER);
    expect(computedFigure(files.get(MAP)!, 'map-infrastructure-1')).toBeUndefined();
    expect(files.get(MAP)).not.toContain('deployment-omitted');
    expect('deploymentView' in machine['computedMaps']).toBe(false);
    expect(machine['computedMaps']['infrastructure']['figures']).toBe(0);
  });

  it('keeps a v25 draft\'s findings and bytes: table v1, no figure on the map and no deploymentView member', async () => {
    expect(await findingsOf(C, deploymentDraft({}, [], V25))).toEqual({ outcome: 'findings', findings: [{ kind: 'page-view', at: '$.sections[1].pageType', detail: OWES('section s2', 'deployment', 'placement') }] });
    const { files, machine } = await rendered(C, deploymentDraft(OMITTED, [], V25));
    expect(files.get(MAP)).toContain(ENDING_EARLIER);
    expect(files.get(MAP)).not.toContain('deployment-omitted');
    expect([...files.values()].some((body) => body.includes('diagram-title-_deployment-') || body.includes('map-infrastructure-1'))).toBe(false);
    expect('deploymentView' in machine['computedMaps']).toBe(false);
  });

  it('Kubernetes and Terraform in one tree: four boxes in path order, no arrow (R42-CODE N5)', async () => {
    expect(await findingsOf(KT, deploymentDraft())).toEqual(PASSED);
    const { files, machine } = await rendered(KT, deploymentDraft());
    expect(listOf(computedFigure(files.get(MAP)!, 'map-infrastructure-1')!)).toEqual(['Deployment api', 'Service api', 'aws_instance web', 'module vpc']);
    expect(listOf(computedFigure(files.get('index.html')!, '_deployment-section-s2')!)).toEqual(['Deployment api (inferred)', 'Service api (inferred)', 'aws_instance web (inferred)', 'module vpc (inferred)']);
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'drawn', reason: null, boxes: 4, arrows: 0 });
  });

  it('26 services: too many to draw, listed on the map, owed on the page, and published with 26 boxes and no arrow (R42-CODE N5)', async () => {
    expect(await findingsOf(M, deploymentDraft())).toEqual({ outcome: 'findings', findings: [{ kind: 'page-view', at: '$.sections[1].pageType', detail: OWES('section s2', 'deployment', 'placement') }] });
    const { files, machine } = await rendered(M, deploymentDraft(OMITTED));
    const map = files.get(MAP)!;
    expect(map).toContain('<p class="map-note">26 deployment boxes are declared: too many to draw in one figure, so they are listed below.</p>');
    expect(computedFigure(map, 'map-infrastructure-1')).toBeUndefined();
    for (let i = 1; i <= 26; i += 1) expect(map, `s${i}`).toContain(`s${String(i).padStart(2, '0')}`);
    expect(files.get('index.html')).not.toContain('_deployment-');
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'too-many', reason: null, boxes: 26, arrows: 0 });
    expect(machine['computedMaps']['infrastructure']['figures']).toBe(0);
  });

  it('a Compose file left out for its path: Unknown, withheld, the path named nowhere (R42-CODE N5)', async () => {
    const { files, machine } = await rendered(W, deploymentDraft(OMITTED));
    expect(files.get(MAP)).toContain('<p class="deployment-omitted" data-deployment-view="unknown" data-epistemic="unknown">The deployment view is Unknown: a candidate file of these rules is left out because its path matches a secret detector, and no fact recorded declares a service, an object, a resource or a module.</p>');
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'unknown', reason: 'withheld', boxes: 0, arrows: 0 });
    expect([...files.values()].some((body) => body.includes(SECRET_DIR))).toBe(false);
  });

  it('a value left out: Unknown with its reason, and the deployment page owes its view (R42-CODE N5, N6)', async () => {
    const { files, machine } = await rendered(V, deploymentDraft(OMITTED));
    expect(files.get(MAP)).toContain('<p class="deployment-omitted" data-deployment-view="unknown" data-epistemic="unknown">The deployment view is Unknown: a value in a file of these rules was left out by the value check, so its fact is not recorded, and no fact recorded declares a service, an object, a resource or a module.</p>');
    expect(files.get(MAP)).not.toContain('data-deployment-view="none-declared"');
    expect(machine['computedMaps']['deploymentView']).toEqual({ rule: 'deployment-view', ruleVersion: 1, state: 'unknown', reason: 'values-left-out', boxes: 0, arrows: 0 });
    expect(await findingsOf(V, deploymentDraft())).toEqual({ outcome: 'findings', findings: [{ kind: 'page-view', at: '$.sections[1].pageType', detail: OWES('section s2', 'deployment', 'placement') }] });
  });

  it('a page check passed as served by the view says so where this render reads a member check did not (R42-CODE N7)', async () => {
    // The render derives its own member, which no fixture can make differ from check's over one pinned tree and one bound policy (a
    // different screen is refused at stage `screen`); so the renderer is handed the view a render that could not establish the member
    // derives, with the pages render.ts listed from the draft, as if this render's read had failed.
    const notDerived = '<p class="deployment-omitted" data-deployment-view="unknown" data-epistemic="unknown">The deployment view is Unknown at this render: check drew it from the tree, and this render did not derive it.</p>';
    const failing = ((input: Parameters<DossierRenderer>[0]) => renderLocalDossier({ ...input, local: { ...input.local!,
      deploymentView: { state: 'unknown', reason: 'manifests', boxes: [], arrows: [] } } })) as DossierRenderer;
    const swapped = await rendered(C, deploymentDraft(), { renderer: failing });
    expect(swapped.files.get('index.html')).toContain(notDerived);
    expect(swapped.files.get('index.html')).not.toContain('diagram-title-_deployment-');
    // A page that carries `viewOmitted` keeps its notice alone: check passed it only where the view was not drawn.
    const omitting = await rendered(A, deploymentDraft(OMITTED));
    expect(omitting.files.get('index.html')).not.toContain('at this render: check drew it');
  });
});

