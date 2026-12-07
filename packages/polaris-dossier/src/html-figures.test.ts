import { declaredSubjectFixture, policyFixture } from './full-run.testkit.js';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { draftSchemaDocument } from './draft-schema.js';
import { figureFit } from './figure-fit.js';
import { figureAdvice } from './figure-plan.js';
import { issueBrief } from './brief.js';
import { checkDraft, type CheckDeps, type CheckResult } from './check.js';
import { NO_PROVIDER_STATEMENTS, type GateSources, type GateState } from './gate-sources.js';
import { renderRun, type DossierRenderer, type RenderDeps } from './render.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
import { buildDossierScreen } from './screen.js';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';

// The HTML figure kinds (REQ-polaris-generation-034 version 2.64, schema v20, syzygy-3efd.62): a record, a stack, a timeline and a matrix,
// each scenario over a pinned tree built here with the git CLI. Every expected finding, attribute and text is a literal written from the
// requirement's text and the fixture before the checker or renderer ran, never imported from the modules under test. The harness is
// containment-figure.test.ts's.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V19 = 'polaris-dossier-local-draft-v19', V20 = 'polaris-dossier-local-draft-v20';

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
  const origin = tempDir('dossier-htmlfig-origin-');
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
const draftOf = (diagrams: Doc[], version = V20): Doc => ({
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
  const clone = path.join(tempDir('dossier-htmlfig-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-htmlfig-state-'), RUN_ID);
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
const event = (id: string, when: string, label: string, over: Doc = {}): Doc => ({ id, when, label, epistemic: 'inferred', citations: [cite(`c-${id}`)], ...over });
const row = (id: string, label: string, cells: Doc[], over: Doc = {}): Doc => ({ ...part(id, label, over), cells });
const kinded = (id: string, kind: string, members: Doc): Doc => ({ id, title: `Figure ${id}`, home: { kind: 'section', target: 's1' }, kind,
  relationship: `How ${id} reads.`, disposition: { kind: 'produced', assetIds: [id] }, ...members });
/** The first scenario's three figures. */
const HEADER = (): Doc => kinded('header', 'record', { fields: [part('f-magic', 'magic (4 bytes)'), part('f-length', 'length (2 bytes)'), part('f-flags', 'flags', { epistemic: 'unknown' })] });
const LAYERS = (): Doc => kinded('layers', 'stack', { layers: [part('l-cli', 'CLI'), part('l-core', 'Core')] });
const HISTORY = (): Doc => kinded('history', 'timeline', { events: [event('e-1', 'v1.0', 'First release'), event('e-2', 'v2.0', 'Plugins')] });
/** The second scenario's matrix. */
const STORES = (): Doc => kinded('stores', 'matrix', { columns: [part('k-sqlite', 'SQLite'), part('k-pg', 'Postgres')],
  rows: [row('r-writers', 'Concurrent writers', [part('x-one', 'One'), part('x-many', 'Many')])] });
const formOf = (fig: string): string => fig.slice(fig.indexOf('<div class="figure-html">'), fig.indexOf('</div>', fig.indexOf('<div class="figure-html">')) + '</div>'.length);
const itemTexts = (fig: string): string[] => [...fig.matchAll(/<li data-claim-id="[^"]+" data-epistemic="[a-z]+"[^>]*>([^<]*)/gu)].map((m) => m[1]!.trim());

describe('HTML figure kinds: a record, a stack and a timeline (version 2.64)', () => {
  it('passes check with no finding', async () => {
    expect(await findingsOf(A, draftOf([HEADER(), LAYERS(), HISTORY()]))).toEqual(PASSED);
  });

  it('renders each as page text in its own list, with its tally, its list of every component and no drawing, source or script', async () => {
    const { files, machine } = await rendered(A, draftOf([HEADER(), LAYERS(), HISTORY()]));
    const page = files.get('index.html')!;
    const header = figureOf(page, 'header'), layers = figureOf(page, 'layers'), history = figureOf(page, 'history');
    expect(header).toMatch(/^<figure[^>]* data-visual-provenance="curated"[^>]* data-figure-kind="record" id="figure-header">/u);
    expect(layers).toMatch(/^<figure[^>]* data-figure-kind="stack" id="figure-layers">/u);
    expect(history).toMatch(/^<figure[^>]* data-figure-kind="timeline" id="figure-history">/u);
    expect(header).toContain('<p class="diagram-relationship"><span class="eyebrow">record</span> How header reads.</p>');
    expect(formOf(header)).toBe('<div class="figure-html"><ol class="figure-record" role="list"><li class="inferred">magic (4 bytes)</li><li class="inferred">length (2 bytes)</li><li class="unknown">flags ?</li></ol></div>');
    expect(formOf(layers)).toBe('<div class="figure-html"><ol class="figure-stack" role="list"><li class="inferred">CLI</li><li class="inferred">Core</li></ol></div>');
    expect(formOf(history)).toBe('<div class="figure-html"><ol class="figure-timeline" role="list"><li class="inferred"><span class="timeline-when">v1.0</span> First release</li><li class="inferred"><span class="timeline-when">v2.0</span> Plugins</li></ol></div>');
    expect(header).toContain('<p class="diagram-tally">3 fields, as marked: 0 observed, 2 inferred, 1 unknown.</p>');
    expect(layers).toContain('<p class="diagram-tally">2 layers, as marked: 0 observed, 2 inferred, 0 unknown.</p>');
    expect(history).toContain('<p class="diagram-tally">2 events, as marked: 0 observed, 2 inferred, 0 unknown.</p>');
    for (const fig of [header, layers, history]) {
      for (const absent of ['<svg', 'figure-forms', 'Declarative source', 'figure-stepper', 'figure-outline']) expect(fig).not.toContain(absent);
      expect(fig).toContain('<details><summary>Read every component and relationship</summary>');
    }
    expect(itemTexts(header)).toEqual(['magic (4 bytes)', 'length (2 bytes)', 'flags']);
    expect(itemTexts(layers)).toEqual(['CLI', 'Core']);
    expect(itemTexts(history)).toEqual(['v1.0: First release', 'v2.0: Plugins']);
    expect(machine['figureStructures']).toEqual([
      { diagram: 'header', kind: 'record', page: 'index.html', fields: ['f-magic', 'f-length', 'f-flags'] },
      { diagram: 'layers', kind: 'stack', page: 'index.html', layers: ['l-cli', 'l-core'] },
      { diagram: 'history', kind: 'timeline', page: 'index.html', events: ['e-1', 'e-2'] }]);
    // Each element is one claim, listed once.
    expect((machine['claims'] as Doc[]).filter((claim) => /^[fle]-/u.test(claim['id'])).map((claim) => claim['id'])).toEqual(['f-magic', 'f-length', 'f-flags', 'l-cli', 'l-core', 'e-1', 'e-2']);
    expect(page).not.toContain('<script');
  });

  it('carries the shared rules and each rendered kind\'s, and no other kind\'s, on that page alone', async () => {
    const { files } = await rendered(A, draftOf([HEADER(), LAYERS(), HISTORY()]));
    const page = files.get('index.html')!;
    expect(page).toContain('.figure-html{container-type:inline-size;font:13px/1.5 var(--font-mono);overflow-wrap:anywhere;');
    expect(page).toContain('.figure-html .inferred{border-style:dashed}.figure-html .unknown{border-style:dotted}');
    expect(page).toContain('.figure-record{display:flex;flex-wrap:wrap;');
    expect(page).toContain('.figure-stack>li{display:block;');
    expect(page).toContain('.figure-html .figure-timeline{border-left:3px solid var(--line);');
    expect(page).not.toContain('.figure-matrix');
    expect(page).not.toContain('.figure-forms{');
    for (const [name, other] of files) if (name.endsWith('.html') && name !== 'index.html') expect(other, name).not.toContain('.figure-html');
  });

  it('withholds a field citing a withheld file, and an event\'s `when` with its label', async () => {
    const env = (id: string) => ({ id, path: '.env', startLine: 1, endLine: 1 });
    const header = kinded('header', 'record', { fields: [part('f-magic', 'magic (4 bytes)'), part('f-key', 'secret field', { citations: [env('c-env-1')] })] });
    const history = kinded('history', 'timeline', { events: [event('e-1', 'v1.0', 'First release'), event('e-2', 'v2.0', 'Plugins', { citations: [env('c-env-2')] })] });
    const { files, machine: withheld } = await rendered(B, draftOf([header, history]));
    const page = files.get('index.html')!;
    expect(formOf(figureOf(page, 'header'))).toBe('<div class="figure-html"><ol class="figure-record" role="list"><li class="inferred">magic (4 bytes)</li><li class="unknown">Withheld item ?</li></ol></div>');
    expect(formOf(figureOf(page, 'history'))).toBe('<div class="figure-html"><ol class="figure-timeline" role="list"><li class="inferred"><span class="timeline-when">v1.0</span> First release</li><li class="unknown">Withheld item ?</li></ol></div>');
    for (const gone of ['secret field', 'v2.0', 'Plugins']) { expect(page).not.toContain(gone); expect(JSON.stringify(withheld)).not.toContain(gone); }
    expect(figureOf(page, 'history')).toContain('<p class="diagram-tally">2 events, as marked: 0 observed, 1 inferred, 1 unknown.</p>');
    // Check names each withheld element among the review's unreachable elements, at its own path, as it names a node.
    const { result } = await checked(B, draftOf([header, history]));
    if (!result.ok) throw new Error('check refused');
    const reach = (result.report as { reviewReach?: { elements: Doc[] } }).reviewReach!;
    expect(reach.elements.map(({ at, kind, id }) => ({ at, kind, id }))).toEqual([
      { at: '$.diagrams[0].fields[1]', kind: 'diagram-node', id: 'f-key' }, { at: '$.diagrams[1].events[1]', kind: 'diagram-node', id: 'e-2' }]);
    // A figure all of whose elements are withheld has its title withheld too, as a graph figure's is.
    const hidden = kinded('hidden', 'stack', { layers: [part('l-a', 'secret top', { citations: [env('c-env-3')] }), part('l-b', 'secret bottom', { citations: [env('c-env-4')] })] });
    const held = (await rendered(B, draftOf([hidden]))).files.get('index.html')!;
    expect(figureOf(held, 'hidden')).toContain('<figcaption id="diagram-title-0">Withheld item</figcaption>');
    expect(held).not.toContain('Figure hidden');
    expect(figureOf(page, 'history')).toContain('<li data-unknown-reason="excluded-content" data-withheld-sources="1" data-claim-id="e-2" data-epistemic="unknown">Withheld item <span class="withheld-note">');
  });
});

describe('HTML figure kinds: a comparison matrix (version 2.64)', () => {
  it('passes check and renders a table whose header cells carry their scope and role', async () => {
    expect(await findingsOf(A, draftOf([STORES()]))).toEqual(PASSED);
    const { files, machine } = await rendered(A, draftOf([STORES()]));
    const page = files.get('index.html')!;
    const fig = figureOf(page, 'stores');
    expect(fig).toMatch(/^<figure[^>]* data-figure-kind="matrix" id="figure-stores">/u);
    expect(formOf(fig)).toBe('<div class="figure-html"><table class="figure-matrix" role="table" aria-labelledby="diagram-title-0"><thead role="rowgroup"><tr role="row"><td role="cell"></td><th scope="col" role="columnheader" class="inferred">SQLite</th><th scope="col" role="columnheader" class="inferred">Postgres</th></tr></thead><tbody role="rowgroup"><tr role="row"><th scope="row" role="rowheader" class="inferred">Concurrent writers</th><td role="cell" class="inferred"><span class="matrix-column" aria-hidden="true">SQLite</span> One</td><td role="cell" class="inferred"><span class="matrix-column" aria-hidden="true">Postgres</span> Many</td></tr></tbody></table></div>');
    expect(fig).toContain('<p class="diagram-tally">2 columns, 1 row and 2 cells, as marked: 0 observed, 5 inferred, 0 unknown.</p>');
    expect(itemTexts(fig)).toEqual(['SQLite', 'Postgres', 'Concurrent writers', 'Concurrent writers, SQLite: One', 'Concurrent writers, Postgres: Many']);
    expect(fig).toMatch(/<ul><li data-claim-id="k-sqlite"/u);
    expect(fig).toMatch(/<\/ul><ol><li data-claim-id="x-one"/u);
    expect(machine['figureStructures']).toEqual([{ diagram: 'stores', kind: 'matrix', page: 'index.html', columns: ['k-sqlite', 'k-pg'], rows: [{ id: 'r-writers', cells: ['x-one', 'x-many'] }] }]);
    expect(page).toContain('.figure-matrix{table-layout:fixed;width:100%;border-collapse:collapse}');
    expect(page).toContain('.matrix-column{display:none}@container (width < 480px){');
    expect(page).not.toContain('.figure-record{');
    expect(page).not.toContain('<script');
  });
});

describe('HTML figure kinds: check (version 2.64)', () => {
  const three = (): Doc => kinded('stores', 'matrix', { columns: [part('k-a', 'A'), part('k-b', 'B'), part('k-c', 'C')],
    rows: [row('r-1', 'First', [part('x-1a', 'one'), part('x-1b', 'two'), part('x-1c', 'three')]), row('r-2', 'Second', [part('x-2a', 'one'), part('x-2b', 'two')])] });

  it('reports figure-matrix at a row holding fewer cells than the matrix has columns, after every other finding', async () => {
    expect(await findingsOf(A, draftOf([HEADER(), LAYERS(), three()]))).toEqual({ outcome: 'findings', findings: [
      { kind: 'figure-matrix', at: '$.diagrams[2].rows[1].cells', detail: 'stores: a row holds one cell for each column; this row holds 2 cells and the matrix 3 columns' }] });
    // Without a well-formed identity the diagram is named by its path.
    const unnamed = { ...three(), id: 'Not An Id' };
    const findings = (await findingsOf(A, draftOf([unnamed]))).findings;
    expect(findings.at(-1)).toEqual({ kind: 'figure-matrix', at: '$.diagrams[0].rows[1].cells', detail: '$.diagrams[0]: a row holds one cell for each column; this row holds 2 cells and the matrix 3 columns' });
    // A row holding more cells than there are columns is reported too.
    const more = kinded('stores', 'matrix', { columns: [part('k-a', 'A'), part('k-b', 'B')], rows: [row('r-1', 'First', [part('x-1a', 'one'), part('x-1b', 'two'), part('x-1c', 'three')])] });
    expect((await findingsOf(A, draftOf([more]))).findings).toEqual([
      { kind: 'figure-matrix', at: '$.diagrams[0].rows[0].cells', detail: 'stores: a row holds one cell for each column; this row holds 3 cells and the matrix 2 columns' }]);
  });

  // Version 2.64: figure-matrix follows every finding 2.59 reports but 2.57's identity screening, which stays last.
  it('reports figure-matrix before the identity screening\'s findings, which stay last', async () => {
    const TOKEN = `${['gh', 'p_'].join('')}${'k'.repeat(36)}`;
    const matrix = three();
    (matrix['columns'] as Doc[])[0]!['id'] = TOKEN;
    const findings = (await findingsOf(A, draftOf([matrix]))).findings;
    expect(findings.map(({ kind, at }) => `${kind} ${at}`).slice(-2)).toEqual(['figure-matrix $.diagrams[0].rows[1].cells', 'schema $.diagrams[0].columns[0].id']);
    expect(JSON.stringify(findings)).not.toContain(TOKEN);
  });

  it('draws a schema finding and no figure-matrix for a list out of its bounds', async () => {
    const one = kinded('stores', 'matrix', { columns: [part('k-a', 'A')], rows: [row('r-1', 'First', [part('x-1a', 'one'), part('x-1b', 'two')])] });
    expect((await findingsOf(A, draftOf([one]))).findings).toEqual([{ kind: 'schema', at: '$.diagrams[0].columns', detail: 'must hold 2 to 5 items; holds 1' }]);
    const six = kinded('stores', 'matrix', { columns: [part('k-a', 'A'), part('k-b', 'B')],
      rows: [row('r-1', 'First', ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => part(`x-${k}`, k)))] });
    expect((await findingsOf(A, draftOf([six]))).findings).toEqual([{ kind: 'schema', at: '$.diagrams[0].rows[0].cells', detail: 'must hold 2 to 5 items; holds 6' }]);
    const bounds: [string, Doc, string][] = [
      ['fields', kinded('r', 'record', { fields: [] }), 'must hold 1 to 32 items; holds 0'],
      ['layers', kinded('s', 'stack', { layers: [part('l1', 'Only')] }), 'must hold 2 to 12 items; holds 1'],
      ['events', kinded('t', 'timeline', { events: [event('e1', 'v1', 'Only')] }), 'must hold 2 to 30 items; holds 1'],
      ['rows', kinded('m', 'matrix', { columns: [part('k-a', 'A'), part('k-b', 'B')], rows: [] }), 'must hold 1 to 20 items; holds 0'],
    ];
    for (const [member, diagram, detail] of bounds) {
      expect((await findingsOf(A, draftOf([diagram]))).findings, member).toEqual([{ kind: 'schema', at: `$.diagrams[0].${member}`, detail }]);
    }
  }, 120_000);

  it('reports figure-kind for a member the kind does not take and one it lacks', async () => {
    const extra = { ...HEADER(), layers: [part('l1', 'One'), part('l2', 'Two')] };
    expect((await findingsOf(A, draftOf([extra]))).findings).toEqual([{ kind: 'figure-kind', at: '$.diagrams[0].layers', detail: 'the diagram "header": a record takes `fields`, not `layers`' }]);
    const { rows: _rows, ...rowless } = STORES();
    expect((await findingsOf(A, draftOf([rowless]))).findings).toEqual([{ kind: 'figure-kind', at: '$.diagrams[0]', detail: 'the diagram "stores": a matrix takes `columns` and `rows`; it lacks `rows`' }]);
  });

  // Version 2.64 (review finding 2): `when` is claim text held to its event's label's rules, never a short label's, so a 120-letter
  // unbroken value, or one with an angle bracket, draws no short-label finding, as the label draws none; an empty one is a schema finding.
  // The scenario "An HTML figure kind with another kind's members is refused" (version 2.64), its details as literals.
  it('refuses a record carrying a graph\'s members and a flow carrying events, and keeps the four from the hero and a walk', async () => {
    const { fields: _fields, ...bare } = HEADER();
    const graphy = { ...bare, nodes: [part('n1', 'One')], edges: [] };
    const flow = { ...kinded('deps', 'flow', {}), events: [event('e-9', 'v1', 'Once'), event('e-10', 'v2', 'Twice')] };
    const kinds = (await findingsOf(A, draftOf([graphy, flow]))).findings;
    expect(kinds.filter((f) => f.kind === 'figure-kind' && f.at.startsWith('$.diagrams[0]'))).toEqual([
      { kind: 'figure-kind', at: '$.diagrams[0].nodes', detail: 'the diagram "header": a record takes `fields`, not `nodes`' },
      { kind: 'figure-kind', at: '$.diagrams[0].edges', detail: 'the diagram "header": a record takes `fields`, not `edges`' },
      { kind: 'figure-kind', at: '$.diagrams[0]', detail: 'the diagram "header": a record takes `fields`; it lacks `fields`' }]);
    expect(kinds.filter((f) => f.at === '$.diagrams[1].events').map((f) => f.kind)).toEqual(['figure-kind']);
    expect(kinds.filter((f) => f.kind === 'schema' && /^\$\.diagrams\[[01]\]\.(?:nodes|edges|events)$/u.test(f.at) || f.at === '$.diagrams[0]' && f.kind === 'schema')).toEqual([]);
    const overview = { ...HISTORY(), home: { kind: 'overview' } };
    const hero = (await findingsOf(A, { ...draftOf([overview]), hero: { figure: 'history' } })).findings;
    expect(hero.filter((f) => f.kind === 'hero')).toEqual([{ kind: 'hero', at: '$.hero.figure', detail: 'history: the hero is a figure of a graph kind' }]);
    const doc = draftOf([LAYERS()]);
    const sections = (doc['sections'] as Doc[]).map((section) => ({ ...section, walk: { figure: 'layers', steps: [{ element: 'l-cli', block: 'p1' }, { element: 'l-core', block: 'p1' }] } }));
    const walked = (await findingsOf(A, { ...doc, sections })).findings;
    expect(walked.filter((f) => f.kind === 'walk')).toEqual([{ kind: 'walk', at: '$.sections[0].walk.figure', detail: 'layers: a walk\'s figure is of a graph kind' }]);
  });

  // The scenario "HTML figure kinds in an earlier schema" (version 2.64): these field-version findings come immediately after 2.24's, so
  // before a v15 draft's walk's, which version 2.40 reports.
  it('orders an earlier draft\'s field-version findings immediately before a walk\'s', async () => {
    const doc = draftOf([HISTORY()], 'polaris-dossier-local-draft-v15');
    const sections = (doc['sections'] as Doc[]).map((section) => ({ ...section, walk: { figure: 'history', steps: [] } }));
    const versions = (await findingsOf(A, { ...doc, sections })).findings.filter((f) => f.kind === 'field-version').map((f) => f.at);
    expect(versions.slice(versions.indexOf('$.diagrams[0].kind'), versions.indexOf('$.diagrams[0].kind') + 3)).toEqual(['$.diagrams[0].kind', '$.diagrams[0].events', '$.sections[0].walk']);
  });

  it('reads an event\'s `when` as claim text, under its label\'s rules and no short label\'s', async () => {
    const at = (when: string) => kinded('history', 'timeline', { events: [event('e-1', when, 'First release'), event('e-2', 'v2', 'Plugins')] });
    expect((await findingsOf(A, draftOf([at('b'.repeat(120))]))).findings).toEqual([]);
    expect((await findingsOf(A, draftOf([at('b'.repeat(200))]))).findings).toEqual([]);
    expect((await findingsOf(A, draftOf([at('<b>v1</b>')]))).findings).toEqual([]);
    expect((await findingsOf(A, draftOf([at('')]))).findings).toEqual([{ kind: 'schema', at: '$.diagrams[0].events[0].when', detail: 'must be 1 to 8000 characters; is 0' }]);
  });

  it('reports field-version in a v19 draft at the kind and each member, in place of the schema finding there', async () => {
    const findings = (await findingsOf(A, draftOf([HISTORY()], V19))).findings;
    expect(findings.filter((f) => f.kind === 'field-version')).toEqual([
      { kind: 'field-version', at: '$.diagrams[0].kind', detail: 'history: the kind `timeline` needs draft schema polaris-dossier-local-draft-v20' },
      { kind: 'field-version', at: '$.diagrams[0].events', detail: 'history: `events` needs draft schema polaris-dossier-local-draft-v20' }]);
    expect(findings.filter((f) => f.kind === 'schema' && (f.at === '$.diagrams[0].kind' || f.at === '$.diagrams[0].events'))).toEqual([]);
    // A draft of an unknown version takes no field-version finding at the kind or its member: its schema finding names the version.
    expect((await findingsOf(A, draftOf([HISTORY()], 'polaris-dossier-local-draft-v23'))).findings.filter((f) => f.kind === 'field-version' && /^\$\.diagrams\[0\]\.(?:kind|events)$/u.test(f.at))).toEqual([]);
    // A v19 matrix whose row misses the column count takes field-version, never figure-matrix: that finding is v20's alone.
    const short = kinded('stores', 'matrix', { columns: [part('k-a', 'A'), part('k-b', 'B'), part('k-c', 'C')], rows: [row('r-1', 'First', [part('x-1a', 'one'), part('x-1b', 'two')])] });
    expect((await findingsOf(A, draftOf([short], V19))).findings.filter((f) => f.kind === 'figure-matrix')).toEqual([]);
    const both = kinded('stores', 'matrix', { columns: [], rows: [] });
    expect((await findingsOf(A, draftOf([both], V19))).findings.filter((f) => f.kind === 'field-version').map((f) => f.at)).toEqual(['$.diagrams[0].kind', '$.diagrams[0].columns', '$.diagrams[0].rows']);
  });

  it('renders a v20 draft with none of the four kinds as the same draft in v19 renders it', async () => {
    const plain = (version: string): Doc => draftOf([], version);
    const v19 = await rendered(A, plain(V19)), v20 = await rendered(A, plain(V20));
    expect([...v20.files.keys()].sort()).toEqual([...v19.files.keys()].sort());
    for (const [name, bytes] of v19.files) {
      if (name === 'machine.json' || name === 'dossier.json' || name === 'size-report.json' || name === 'size-report.html') continue;
      expect(v20.files.get(name), name).toBe(bytes);
    }
  }, 120_000);
});

describe('HTML figure kinds: the published schema (version 2.64)', () => {
  it('admits each of the four kinds with its own members, and none carries nodes, edges or view', () => {
    const document = draftSchemaDocument({ pinnedRevision: 'a'.repeat(40), maxQuestions: 1 }) as Doc;
    // Every v24 form also carries `question` (version 2.74), which this test leaves to the page-view tests.
    const arms = (document['properties']['diagrams']['items']['oneOf'] as Doc[]).filter((arm) => ['record', 'stack', 'timeline', 'matrix'].includes(arm['properties']?.['kind']?.['enum']?.[0]));
    expect(arms.map((arm) => [arm['properties']['kind']['enum'][0], Object.keys(arm['properties']).filter((key) => !['id', 'title', 'home', 'kind', 'relationship', 'disposition', 'question'].includes(key))]))
      .toEqual([['record', ['fields']], ['stack', ['layers']], ['timeline', ['events']], ['matrix', ['columns', 'rows']]]);
    expect(Object.keys(arms[2]!['properties']['events']['items']['properties'])).toEqual(['id', 'when', 'label', 'epistemic', 'citations']);
    expect(arms[3]!['properties']['rows']['items']['properties']['cells']).toMatchObject({ type: 'array', minItems: 2, maxItems: 5 });
  });
});

describe('HTML figure kinds: figure fit and advice (version 2.64)', () => {
  const layout = (): number => { throw new Error('an HTML figure is never laid out'); };
  it('examines each and lists none that fits by construction, and Unknown for one whose form cannot be computed', () => {
    const doc = draftOf([HEADER(), LAYERS(), HISTORY(), STORES()]);
    const fit = figureFit(doc, layout);
    expect(fit.examined).toBe(4);
    expect(fit.entries).toEqual([]);
    const short = { ...STORES(), rows: [row('r-1', 'First', [part('x-1', 'one'), part('x-2', 'two'), part('x-3', 'three')])] };
    expect(figureFit(draftOf([short]), layout).entries).toEqual([{ diagram: 'stores', unknown: 'the figure could not be laid out' }]);
    const extra = { ...HEADER(), events: [] };
    expect(figureFit(draftOf([extra]), layout).entries).toEqual([{ diagram: 'header', unknown: 'the figure could not be laid out' }]);
  });

  it('lets a v20 plan entry name one of the four kinds, which a v19 plan entry may not', async () => {
    const planned = (version: string): Doc => ({ ...draftOf([STORES()], version),
      figurePlan: [{ home: { kind: 'overview' }, omitted: 'No picture answers better here.' }, { home: { kind: 'section', target: 's1' }, question: 'Which store takes many writers?', kind: 'matrix', figure: 'stores' }] });
    expect(await findingsOf(A, planned(V20))).toEqual(PASSED);
    expect((await findingsOf(A, planned(V19))).findings.filter((f) => f.kind === 'figure-plan')).toEqual([
      { kind: 'figure-plan', at: '$.figurePlan[1]', detail: 'a plan entry is {"home", "question", "kind", "figure"} or {"home", "omitted"}' }, { kind: 'figure-plan', at: '$.figurePlan', detail: 'section s1: no plan entry for this place' }]);
  });

  it('reads none of them for figure advice', () => {
    expect(figureAdvice(draftOf([HEADER(), LAYERS(), HISTORY(), STORES()]))?.examined).toBe(0);
  });
});
