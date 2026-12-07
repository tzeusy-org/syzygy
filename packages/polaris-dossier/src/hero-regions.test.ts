import { declaredSubjectFixture, policyFixture } from './full-run.testkit.js';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { issueBrief } from './brief.js';
import { checkDraft, type CheckDeps, type CheckResult } from './check.js';
import { NO_PROVIDER_STATEMENTS, type GateSources, type GateState } from './gate-sources.js';
import { renderRun, type DossierRenderer, type RenderDeps } from './render.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
import { buildDossierScreen } from './screen.js';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';
import { heroRegionFieldVersion, heroRegionFindings, heroRegionsAt, withoutHeroRegions } from './hero-regions.js';

// The hero's regions (REQ-polaris-generation-034 version 2.59, schema v19, syzygy-3efd.61): each scenario over a pinned tree built here
// with the git CLI, checked and rendered through the real pipeline. Every expected finding, detail and markup is a literal written from the
// requirement's text and the fixture, never imported from the modules under test. The harness is code-marks.test.ts's.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V11 = 'polaris-dossier-local-draft-v11', V10 = 'polaris-dossier-local-draft-v10', V18 = 'polaris-dossier-local-draft-v18', V19 = 'polaris-dossier-local-draft-v19', V20 = 'polaris-dossier-local-draft-v20';

const LIVE_POLICY = JSON.parse(fs.readFileSync(path.join(REAL_ROOT, '.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json'), 'utf8'));
const POLICY = new TextEncoder().encode(JSON.stringify({
  policyId: 'fixture-public-source', policyVersion: '1', detectors: LIVE_POLICY.detectors, sourceAdmission: LIVE_POLICY.sourceAdmission,
  publicSourceScope: { contentClassification: { rules: [{ class: 'code-content', sourceExtensions: ['.ts', '.md', '.json', '.txt', '.mod'] }] } },
}));
const SCREEN = buildDossierScreen(POLICY, true, null, 'public');

/** The scenario's tree: a readme, a module of ten lines, one of 61 lines, one holding a carriage return no line feed follows, and a `.env`,
 * a denied basename, whose excerpt renders as a withheld item. */
const TEN = Array.from({ length: 10 }, (_, k) => `export const v${k + 1} = ${k + 1};`).join('\n') + '\n';
const TREE_A: Record<string, string> = { 'README.md': 'Kestrel is a small server.\nIt keeps keys in memory.\n', 'src/k.ts': TEN,
  'src/long.ts': Array.from({ length: 61 }, (_, k) => `export const w${k} = ${k};`).join('\n') + '\n',
  'src/cr.ts': 'export const a = 1;\rexport const b = 2;\nexport const c = 3;\n', '.env': 'X=1\n' };

interface Pinned { readonly origin: string; readonly commit: string }
function pinnedTree(files: Record<string, string>, gitlinks: readonly string[] = []): Pinned {
  const origin = tempDir('dossier-hero-origin-');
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

let A: Pinned;
let renderLocalDossier: DossierRenderer;
beforeAll(async () => {
  renderLocalDossier = ((await import(RENDERER_MODULE)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
  A = pinnedTree(TREE_A);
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
const node = (id: string, label: string, unit?: Record<string, unknown>, over: Doc = {}): Doc => ({ id, label, epistemic: 'inferred', citations: [cite(`c-${id}`)], ...(unit === undefined ? {} : { unit }), ...over });
const edge = (id: string, from: string, to: string, relation: string | undefined, label: string, over: Doc = {}): Doc =>
  ({ id, from, to, ...(relation === undefined ? {} : { relation }), label, epistemic: 'inferred', citations: [cite(`c-${id}`)], ...over });
const ROOT = { kind: 'repository-root' };
const tld = (p: string) => ({ kind: 'top-level-directory', path: p });
const figure = (id: string, nodes: Doc[], edges: Doc[]): Doc => ({ id, title: `Figure ${id}`, home: { kind: 'section', target: 's1' }, kind: 'boundary', relationship: 'What holds what.',
  disposition: { kind: 'produced', assetIds: [id] }, nodes, edges });
const draftOf = (diagrams: Doc[], version = V11): Doc => ({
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
  hero: { omitted: { id: 'hero-why', label: 'inferred', basis: 'source', text: 'No one figure leads this tour.', citations: [cite('c-hero')], quotations: [] } },
});

/** A briefed run over `tree` with `doc` as its draft, checked once. */
async function checked(tree: Pinned, doc: Doc, over: Partial<CheckDeps> = {}, config: Doc = {}): Promise<{ run: string; result: CheckResult }> {
  const clone = path.join(tempDir('dossier-hero-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-hero-state-'), RUN_ID);
  fs.mkdirSync(run);
  const parsed = parseRunConfig(JSON.stringify({
    operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic', model: 'claude-opus-5-5',
    deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 1, audience: 'an operator', operatorIsOwner: true, ...config,
  }));
  if (!parsed.ok) throw new Error('fixture configuration refused');
  fs.writeFileSync(path.join(run, 'run.json'), encodeRunRecord(parsed.config, subject(clone, tree.commit)));
  fs.writeFileSync(path.join(run, 'raw-read-disclosure.json'), encodeRawReadDisclosure({ runId: path.basename(run), declaredProvider: parsed.config.agentProvider, authorHandoff: 'not-reached' }));
  const brief = await issueBrief(run, { sources: sources(tree.commit), now: () => NOW, loadScreen: async () => SCREEN });
  if (!brief.ok) throw new Error(`fixture brief refused: ${brief.refusal.reason}`);
  fs.mkdirSync(path.join(run, 'drafts'), { recursive: true });
  fs.writeFileSync(path.join(run, 'drafts', 'next.json'), JSON.stringify({ ...doc, pinnedRevision: tree.commit }, null, 2));
  return { run, result: await checkDraft(run, {}, { ...checkDeps(tree.commit), ...over }) };
}
const findingsOf = async (tree: Pinned, doc: Doc, over: Partial<CheckDeps> = {}) => {
  const { result } = await checked(tree, doc, over);
  if (!result.ok) throw new Error(`refused at ${result.refusal.stage}: ${result.refusal.reason}`);
  if (!('quotations' in result.report)) throw new Error('the bounded form was written');
  return { outcome: result.report.outcome, findings: result.report.findings.map(({ kind, at, detail }) => ({ kind, at, detail })) };
};
const PASSED = { outcome: 'passed', findings: [] };

/** The site of a run whose draft passed check, rendered without a review. */
async function rendered(tree: Pinned, doc: Doc, over: Partial<RenderDeps> = {}, checkOver: Partial<CheckDeps> = {}, config: Doc = {}): Promise<{ files: Map<string, string>; machine: Doc }> {
  const { run, result } = await checked(tree, doc, checkOver, config);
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

/** A section holding one cited paragraph. */
const sec = (id: string): Doc => ({ id, title: `Section ${id}`, paragraphs: [{ id: `p-${id}`, label: 'inferred', basis: 'source', text: `The server keeps keys (${id}).`,
  citations: [cite(`c-p-${id}`, 2, 2)], quotations: [], children: [] }], disposition: { kind: 'produced', assetIds: [id] } });
/** The hero: a produced boundary figure on the overview drawing `log`, `replica` and `client`, in that order. */
const HERO = (): Doc => ({ id: 'system', title: 'Figure system', home: { kind: 'overview' }, kind: 'boundary', relationship: 'What holds what.',
  disposition: { kind: 'produced', assetIds: ['system'] }, view: { elements: ['log', 'replica', 'client'], relationships: ['r1', 'r2'] } });
const el = (id: string): Doc => ({ id, label: id, type: 'service', epistemic: 'inferred', citations: [cite(`c-${id}`)] });
const rel = (id: string, from: string, to: string, label: string): Doc => ({ id, from, to, relation: 'calls', label, epistemic: 'inferred', citations: [cite(`c-${id}`)] });
const MODEL = (): Doc => ({ elements: [el('log'), el('replica'), el('client')], relationships: [rel('r1', 'client', 'log', 'writes'), rel('r2', 'log', 'replica', 'ships')] });
const OVERVIEW_PLAN = { home: { kind: 'overview' }, question: 'What are the parts?', kind: 'boundary', figure: 'system' };
const SECTION_PLAN = (id: string) => ({ home: { kind: 'section', target: id }, omitted: 'No picture answers better here.' });
/** Poles `Storage` (the why section `s1` and `s2`) and `Network` (`s3`), each with a page of its own. */
const POLES = [{ label: 'Storage', sections: ['s1', 's2'] }, { label: 'Network', sections: ['s3'] }];
const REGIONS = [{ element: 'log', pole: 'Storage' }, { element: 'replica', pole: 'Network' }];
/** A draft of `version` whose hero is `system`, carrying `regions` where given. */
const heroDraft = (regions?: unknown, version = V19, over: Doc = {}): Doc => {
  const doc = draftOf([HERO()], version);
  return { ...doc, sections: [sec('s1'), sec('s2'), sec('s3')], poles: POLES, whySection: 's1', model: MODEL(),
    figurePlan: [OVERVIEW_PLAN, SECTION_PLAN('s1'), SECTION_PLAN('s2'), SECTION_PLAN('s3')],
    hero: regions === undefined ? { figure: 'system' } : { figure: 'system', regions }, ...over };
};
const ours = (findings: readonly Doc[]): Doc[] => findings.filter((f) => /^\$\.hero/u.test(f.at));
const heroOf = (page: string): string => {
  const at = page.indexOf('<figure data-hero="figure"');
  if (at < 0) throw new Error('no hero');
  return page.slice(at, page.indexOf('</figure>', at) + '</figure>'.length);
};

describe('hero regions: check (version 2.59)', () => {
  it('passes a v19 draft whose regions name drawn nodes and Poles of the draft, and one whose hero carries none', async () => {
    expect(await findingsOf(A, heroDraft(REGIONS))).toEqual(PASSED);
    expect(await findingsOf(A, heroDraft())).toEqual(PASSED);
    // A v20 draft carries regions as a v19 draft does (version 2.64).
    expect(await findingsOf(A, heroDraft(REGIONS, V20))).toEqual(PASSED);
    // A v18 hero that is a graph view passes too: before this change the kind test read the members, and a view's are not `nodes`.
    expect(await findingsOf(A, heroDraft(undefined, V18))).toEqual(PASSED);
  });

  // 2.59's graph-kind paragraph (row A-356): the finding reads the diagram's `kind` alone, so a v18 hero of a graph kind carrying `view`
  // passes, and a v18 hero of the kind `sequence` still draws it.
  it('A hero of a graph kind in a later schema passes', async () => {
    const view = heroDraft(undefined, V18);
    expect(view.diagrams[0].view).toBeDefined();
    expect(view.diagrams[0].nodes).toBeUndefined();
    expect(ours((await findingsOf(A, view)).findings)).toEqual([]);
    const sequence = heroDraft(undefined, V18, { diagrams: [{ ...HERO(), kind: 'sequence' }] });
    expect(ours((await findingsOf(A, sequence)).findings)).toContainEqual(
      { kind: 'hero', at: '$.hero.figure', detail: 'system: the hero is a figure of a graph kind' });
  });

  it('A region naming a missing Pole is refused', async () => {
    const missing = await findingsOf(A, heroDraft([{ element: 'log', pole: 'Compute' }]));
    expect(missing).toEqual({ outcome: 'findings', findings: [
      { kind: 'unresolved-reference', at: '$.hero.regions[0].pole', detail: '`hero.regions[0].pole` names no Pole of this draft' }] });
    // A draft with no Poles: every region's Pole is missing.
    const { poles: _poles, whySection: _why, ...poleless } = heroDraft([{ element: 'log', pole: 'Storage' }]);
    expect(ours((await findingsOf(A, poleless)).findings)).toEqual([
      { kind: 'unresolved-reference', at: '$.hero.regions[0].pole', detail: '`hero.regions[0].pole` names no Pole of this draft' }]);
    // Two Poles labelled `Storage`: the label names more than one.
    const twice = heroDraft([{ element: 'replica', pole: 'Network' }, { element: 'log', pole: 'Storage' }],
      V19, { poles: [{ label: 'Storage', sections: ['s1', 's2'] }, { label: 'Storage', sections: ['s3'] }] });
    expect(ours((await findingsOf(A, twice)).findings)).toEqual([
      { kind: 'unresolved-reference', at: '$.hero.regions[0].pole', detail: '`hero.regions[0].pole` names no Pole of this draft' },
      { kind: 'hero', at: '$.hero.regions[1].pole', detail: '`hero.regions[1].pole` names more than one Pole' }]);
  });

  it('A region names an element the hero draws, once', async () => {
    // The scenario's literal (review R-HEROPOLES-SPEC-1 finding 2): per region its element finding, then its Pole finding, region by region.
    const ordered = await findingsOf(A, heroDraft([{ element: 'ghost', pole: 'Compute' }, { element: 'log', pole: 'Storage' }, { element: 'log', pole: 'Storage' }]));
    expect(ordered).toEqual({ outcome: 'findings', findings: [
      { kind: 'unresolved-reference', at: '$.hero.regions[0].element', detail: '`hero.regions[0].element` names no element drawn in system' },
      { kind: 'unresolved-reference', at: '$.hero.regions[0].pole', detail: '`hero.regions[0].pole` names no Pole of this draft' },
      { kind: 'hero', at: '$.hero.regions[2].element', detail: 'log: a second region for this element' }] });
    const out = await findingsOf(A, heroDraft([{ element: 'ghost', pole: 'Storage' }, { element: 'log', pole: 'Storage' }, { element: 'log', pole: 'Network' }]));
    expect(out).toEqual({ outcome: 'findings', findings: [
      { kind: 'unresolved-reference', at: '$.hero.regions[0].element', detail: '`hero.regions[0].element` names no element drawn in system' },
      { kind: 'hero', at: '$.hero.regions[2].element', detail: 'log: a second region for this element' }] });
    // Each malformed list: one `hero` finding at `$.hero.regions` and no `schema` finding at or below it.
    const fifty = Array.from({ length: 51 }, () => ({ element: 'log', pole: 'Storage' }));
    for (const regions of [[], fifty, [{ element: 'log', pole: 'Storage', note: 'x' }], [{ element: 'log' }], [{ element: 1, pole: 'Storage' }], 'log', {}]) {
      expect((await findingsOf(A, heroDraft(regions))).findings, JSON.stringify(regions).slice(0, 40)).toEqual([
        { kind: 'hero', at: '$.hero.regions', detail: '`hero.regions` is a list of 1 to 50 {"element", "pole"}' }]);
    }
    // The element checks read only a hero of a graph kind the draft holds; the Pole checks read every hero.
    const unresolved = (await findingsOf(A, heroDraft([{ element: 'ghost', pole: 'Compute' }], V19, { hero: { figure: 'nowhere', regions: [{ element: 'ghost', pole: 'Compute' }] } }))).findings;
    expect(ours(unresolved)).toEqual([
      { kind: 'unresolved-reference', at: '$.hero.figure', detail: 'no diagram has the identity named by `hero.figure`' },
      { kind: 'unresolved-reference', at: '$.hero.regions[0].pole', detail: '`hero.regions[0].pole` names no Pole of this draft' }]);
    // An omitted hero carrying `regions` still draws the hero finding of version 2.20.
    const omitted = (await findingsOf(A, heroDraft(undefined, V19, { hero: { omitted: draftOf([]).hero.omitted, regions: REGIONS } }))).findings;
    expect(ours(omitted)).toEqual([{ kind: 'hero', at: '$.hero', detail: '`hero` is exactly one of {"figure": <diagram id>} and {"omitted": <claim block>}' }]);
    // So does a hero carrying both forms and `regions`: it is of neither form, and its regions are read by no finding of this version.
    const both = (await findingsOf(A, heroDraft(undefined, V19, { hero: { figure: 'system', omitted: draftOf([]).hero.omitted, regions: [] } }))).findings;
    expect(ours(both)).toEqual([{ kind: 'hero', at: '$.hero', detail: '`hero` is exactly one of {"figure": <diagram id>} and {"omitted": <claim block>}' }]);
  });

  // The order against 2.57 (review R-HEROPOLES-SPEC-1 finding 3): the region findings come before the identity screening's, which stay
  // last, and the screening reads a region's `element` as an identity member. The token is built from parts here, never written whole.
  it('reports the region findings before the identity screening findings', async () => {
    const token = `${['gh', 'p_'].join('')}0001${'k'.repeat(32)}`;
    const out = await findingsOf(A, heroDraft([{ element: token, pole: 'Compute' }]));
    expect(ours(out.findings)).toEqual([
      { kind: 'unresolved-reference', at: '$.hero.regions[0].element', detail: '`hero.regions[0].element` names no element drawn in system' },
      { kind: 'unresolved-reference', at: '$.hero.regions[0].pole', detail: '`hero.regions[0].pole` names no Pole of this draft' },
      { kind: 'schema', at: '$.hero.regions[0].element', detail: 'is withheld under source screening: a secret detector matches it, so it cannot be an identity; choose another' }]);
    expect(out.findings.at(-1)).toEqual(ours(out.findings).at(-1));
    expect(JSON.stringify(out)).not.toContain(token.slice(0, 12));
  });

  it('Hero regions in an earlier schema', async () => {
    for (const version of [V18, V10]) {
      const out = await findingsOf(A, heroDraft(REGIONS, version));
      expect(ours(out.findings), version).toEqual([
        { kind: 'field-version', at: '$.hero.regions', detail: '`hero.regions` needs draft schema polaris-dossier-local-draft-v19' }]);
    }
    // A hero of any other shape keeps the hero finding of version 2.20 and draws no field-version finding (review note 11): `regions`
    // beside a further member, or beside `omitted`.
    for (const hero of [{ figure: 'system', regions: REGIONS, note: 'x' }, { omitted: draftOf([]).hero.omitted, regions: REGIONS }]) {
      const out = await findingsOf(A, heroDraft(undefined, V18, { hero }));
      expect(ours(out.findings), Object.keys(hero).join()).toEqual([
        { kind: 'hero', at: '$.hero', detail: '`hero` is exactly one of {"figure": <diagram id>} and {"omitted": <claim block>}' }]);
    }
  });
});

describe('hero regions: render (version 2.59)', () => {
  let site: Map<string, string>, machine: Doc, bare: { files: Map<string, string>; machine: Doc };
  beforeAll(async () => {
    ({ files: site, machine } = await rendered(A, heroDraft(REGIONS)));
    bare = await rendered(A, heroDraft());
  });

  it('The hero\'s regions link to the Poles that explain them', () => {
    const hero = heroOf(site.get('index.html')!);
    expect(hero).toContain('<div class="walk-figure zoom-only"><svg');
    const layer = hero.slice(hero.indexOf('<div class="walk-layer">'), hero.indexOf('</div></div>', hero.indexOf('<div class="walk-layer">')) + '</div>'.length);
    const boxes = [...layer.matchAll(/<span class="walk-node"( data-hue="\d")? style="[^"]*">(.*?)<\/span>(?=<span class="walk-node"|<\/div>)/gu)].map((m) => [m[1] ?? '', m[2]]);
    expect(boxes).toEqual([
      [' data-hue="1"', '<a class="hero-pole" href="poles/1.html"><span class="visually-hidden">log, explained in </span><span class="hero-pole-name">Storage</span></a>'],
      [' data-hue="2"', '<a class="hero-pole" href="poles/2.html"><span class="visually-hidden">replica, explained in </span><span class="hero-pole-name">Network</span></a>'],
      ['', ''],
    ]);
    // The drawing is the one the same draft renders with no regions, byte for byte.
    const svg = (page: string): string => { const h = heroOf(page); return h.slice(h.indexOf('<svg'), h.indexOf('</svg>') + '</svg>'.length); };
    expect(svg(site.get('index.html')!)).toBe(svg(bare.files.get('index.html')!));
    expect(heroOf(bare.files.get('index.html')!)).not.toContain('walk-figure');
  });

  it('The hero\'s list items link to the Poles, and nothing else moves', () => {
    const hero = heroOf(site.get('index.html')!);
    expect(hero).toMatch(/ <a class="pole-text" href="poles\/1\.html">Explained in Storage<\/a><\/li>/u);
    expect(hero).toMatch(/ <a class="pole-text" href="poles\/2\.html">Explained in Network<\/a><\/li>/u);
    expect(hero.match(/class="pole-text"/gu)?.length).toBe(2);
    expect(machine).toEqual(bare.machine);
    // The landing page's measures move with it, in the size report; every other file keeps its bytes.
    for (const [file, body] of site) if (file !== 'index.html' && !file.startsWith('size-report.')) expect(body, file).toBe(bare.files.get(file));
    expect([...site.keys()].sort()).toEqual([...bare.files.keys()].sort());
    for (const body of site.values()) expect(body).not.toMatch(/<script/iu);
  });

  it('carries the region rules on the page holding a hero Pole link alone', () => {
    const index = site.get('index.html')!;
    expect(index).toContain('.hero-pole{position:absolute;left:0;top:0;width:100%;height:100%;box-sizing:border-box;border:2px solid var(--line)');
    expect(index).toContain('[data-hue]>.hero-pole{border-color:var(--accent)}.zoom-only .hero-pole{pointer-events:auto}');
    expect(index).toContain('.hero-pole:hover,.hero-pole:focus-visible{outline:3px dashed var(--ink);outline-offset:2px}');
    expect(index).toContain('.hero-pole-name{position:absolute;left:0;top:0;max-width:100%;box-sizing:border-box;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;');
    expect(index).not.toContain('.zoom-link{top:auto');
    expect(index).toContain('.zoom-only .walk-layer,.zoom-only .walk-node{pointer-events:none}');
    for (const [file, body] of site) if (file.endsWith('.html') && file !== 'index.html') expect(body, file).not.toContain('hero-pole');
    expect(bare.files.get('index.html')).not.toContain('hero-pole');
  });

  it('links a region whose Pole holds only the why section to that section on the landing page, as the Pole map does', async () => {
    const poles = [{ label: 'Why', sections: ['s1'] }, { label: 'Network', sections: ['s2', 's3'] }];
    const { files } = await rendered(A, heroDraft([{ element: 'log', pole: 'Why' }, { element: 'client', pole: 'Network' }], V19, { poles }));
    const index = files.get('index.html')!;
    const hero = heroOf(index);
    expect(hero).toContain('<span class="walk-node" data-hue="1" style=');
    expect(hero).toContain('<a class="hero-pole" href="index.html#section-s1"><span class="visually-hidden">log, explained in </span><span class="hero-pole-name">Why</span></a>');
    expect(hero).toContain('<a class="hero-pole" href="poles/2.html"><span class="visually-hidden">client, explained in </span><span class="hero-pole-name">Network</span></a>');
    expect(hero).toContain(' <a class="pole-text" href="index.html#section-s1">Explained in Why</a></li>');
    expect(index).toContain('<a href="index.html#section-s1">Why</a>');
  });

  it('A Pole of the why section alone, and a Pole after the sixth', async () => {
    const labels = ['Purpose', 'Keys', 'Disk', 'Logs', 'Ops', 'Tests', 'Edges'];
    const poles = labels.map((label, i) => ({ label, sections: [`s${i + 1}`] }));
    const doc = heroDraft([{ element: 'log', pole: 'Purpose' }, { element: 'client', pole: 'Edges' }], V19, { poles,
      sections: labels.map((_, i) => sec(`s${i + 1}`)), figurePlan: [OVERVIEW_PLAN, ...labels.map((_, i) => SECTION_PLAN(`s${i + 1}`))] });
    const { files } = await rendered(A, doc, {}, {}, { poleLimit: 7 });
    const hero = heroOf(files.get('index.html')!);
    expect(hero).toContain('<span class="walk-node" data-hue="1" style=');
    expect(hero).toContain('<a class="hero-pole" href="index.html#section-s1"><span class="visually-hidden">log, explained in </span><span class="hero-pole-name">Purpose</span></a>');
    expect(hero).toContain(' <a class="pole-text" href="index.html#section-s1">Explained in Purpose</a></li>');
    const boxes = [...hero.matchAll(/<span class="walk-node"( data-hue="\d")? style="[^"]*">(.*?)<\/span>(?=<span class="walk-node"|<\/div>)/gu)].map((m) => [m[1] ?? '', m[2]]);
    expect(boxes[2]).toEqual(['', '<a class="hero-pole" href="poles/7.html"><span class="visually-hidden">client, explained in </span><span class="hero-pole-name">Edges</span></a>']);
    expect(files.has('poles/7.html')).toBe(true);
    // The neutral line colour: a box with no hue keeps the `.hero-pole` border of `var(--line)`, the hue rule matching only `[data-hue]`.
    expect(files.get('index.html')).toContain('border:2px solid var(--line)');
  });

  // The scenario's first branch, a hero whose diagram is not produced: no box, no layer and no region rules. Such a hero renders no list
  // either, so its AND holds with no `pole-text` link. The second branch, a drawing 1048 px wide, is reached by no graph hero: the
  // readable layout stacks any diagram wider than its column (`stackWiderThan`), and `walkableWidth` alone is tested at that width.
  it('A hero shown only as its list keeps the Pole links: a hero not produced draws no Pole box', async () => {
    const { files } = await rendered(A, heroDraft(REGIONS, V19, { diagrams: [{ ...HERO(), disposition: { kind: 'omitted', reason: 'No useful drawing this run.', citations: [] } }] }));
    const index = files.get('index.html')!;
    expect(index).not.toContain('hero-pole');
    expect(index).not.toContain('walk-layer');
    expect(index).not.toContain('pole-text');
  });
});

describe('hero regions: the module (version 2.59)', () => {
  const doc = (): Doc => ({ ...heroDraft(REGIONS), pinnedRevision: 'x' });
  it('strips a v19 hero\'s regions for every other reader, and leaves any other draft as it is', () => {
    expect(withoutHeroRegions(doc()).hero).toEqual({ figure: 'system' });
    const v18 = heroDraft(REGIONS, V18);
    expect(withoutHeroRegions(v18)).toBe(v18);
    const omitted = heroDraft(undefined, V19, { hero: { omitted: 'x', regions: REGIONS } });
    expect(withoutHeroRegions(omitted)).toBe(omitted);
  });
  it('reads each region\'s Pole by its place in the Pole list', () => {
    expect([...heroRegionsAt(doc())]).toEqual([['log', 0], ['replica', 1]]);
    expect([...heroRegionsAt(heroDraft(REGIONS, V18))]).toEqual([]);
    expect([...heroRegionsAt(heroDraft([{ element: 'log', pole: 'Compute' }]))]).toEqual([]);
    // A label two Poles carry names neither, so the region renders nowhere.
    expect([...heroRegionsAt(heroDraft(REGIONS, V19, { poles: [{ label: 'Storage', sections: ['s1'] }, { label: 'Storage', sections: ['s2'] }, { label: 'Network', sections: ['s3'] }] }))])
      .toEqual([['replica', 2]]);
  });
  it('reports field-version for a v10 to v18 hero only', () => {
    expect(heroRegionFieldVersion(heroDraft(REGIONS, V18)).findings).toEqual([
      { kind: 'field-version', at: '$.hero.regions', detail: '`hero.regions` needs draft schema polaris-dossier-local-draft-v19' }]);
    expect(heroRegionFieldVersion(heroDraft(REGIONS, V18)).doc.hero).toEqual({ figure: 'system' });
    expect(heroRegionFieldVersion(doc()).findings).toEqual([]);
    expect(heroRegionFieldVersion(heroDraft(REGIONS, 'polaris-dossier-local-draft-v9')).findings).toEqual([]);
    expect(heroRegionFindings(heroDraft(REGIONS, V18))).toEqual([]);
    expect(heroRegionFieldVersion(heroDraft(undefined, V18, { hero: { figure: 'system', regions: REGIONS, note: 'x' } })).findings).toEqual([]);
  });
  it('reads no element of a hero whose diagram is not of a graph kind, and still reads its Poles', () => {
    const d = heroDraft([{ element: 'ghost', pole: 'Compute' }]);
    d.diagrams[0].kind = 'sequence';
    expect(heroRegionFindings(d)).toEqual([{ kind: 'unresolved-reference', at: '$.hero.regions[0].pole', detail: '`hero.regions[0].pole` names no Pole of this draft' }]);
  });
  it('names a duplicate element by its path where it is not a handle', () => {
    const odd = 'a b';
    const d = heroDraft([{ element: odd, pole: 'Storage' }, { element: odd, pole: 'Storage' }]);
    d.model.elements.push(el(odd));
    d.diagrams[0].view.elements.push(odd);
    expect(heroRegionFindings(d)).toEqual([{ kind: 'hero', at: '$.hero.regions[1].element', detail: '`hero.regions[1].element`: a second region for this element' }]);
  });
});
