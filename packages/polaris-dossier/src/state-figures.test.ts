import { declaredSubjectFixture, policyFixture } from './full-run.testkit.js';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { draftSchemaDocument, LOCAL_DRAFT_SCHEMA_VERSION_V29 } from './draft-schema.js';
import { figureFit } from './figure-fit.js';
import { figureAdvice } from './figure-plan.js';
import { fidelityCriteria, fidelityCriteriaOf } from './review-packet.js';
import { issueBrief } from './brief.js';
import { checkDraft, type CheckDeps, type CheckResult } from './check.js';
import { NO_PROVIDER_STATEMENTS, type GateSources, type GateState } from './gate-sources.js';
import { renderRun, type DossierRenderer, type RenderDeps } from './render.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { buildDossierScreen } from './screen.js';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';

// The state figure (REQ-polaris-generation-034 version 2.67, schema v23, syzygy-3efd.63), each scenario over a pinned tree built here
// with the git CLI. Every expected finding, attribute and text is a literal written from the requirement's text and the fixture, never
// imported from the modules under test. The harness is html-figures.test.ts's.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V20 = 'polaris-dossier-local-draft-v20', V22 = 'polaris-dossier-local-draft-v22', V23 = 'polaris-dossier-local-draft-v23';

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
  const origin = tempDir('dossier-statefig-origin-');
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
const draftOf = (diagrams: Doc[], version = V23): Doc => ({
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
  const clone = path.join(tempDir('dossier-statefig-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-statefig-state-'), RUN_ID);
  fs.mkdirSync(run);
  const parsed = parseRunConfig(JSON.stringify({
    operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic', model: 'claude-opus-5-5',
    deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 1, audience: 'an operator', operatorIsOwner: true,
  }));
  if (!parsed.ok) throw new Error('fixture configuration refused');
  fs.writeFileSync(path.join(run, 'run.json'), encodeRunRecord(parsed.config, subject(clone, tree.commit)));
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
async function rendered(tree: Pinned, doc: Doc, options: Partial<RenderDeps> & { priorReportLayout?: boolean } = {}): Promise<{ files: Map<string, string>; machine: Doc }> {
  const { priorReportLayout, ...over } = options;
  const { run, result } = await checked(tree, doc);
  if (priorReportLayout) {
    const file = path.join(run, 'brief.json');
    const record = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    delete record['reviewReportLayout'];
    fs.writeFileSync(file, JSON.stringify(record));
  }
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
/** The first scenario's figure. */
const RUN = (over: { readonly t2?: Doc; readonly done?: Doc } = {}): Doc => ({ ...kinded('run', 'state', {
  states: [part('idle', 'Idle'), part('running', 'Running'), part('done', 'Done', over.done)],
  transitions: [move('t1', 'idle', 'running', 'Start pressed'), move('t2', 'running', 'running', 'Tick', over.t2), move('t3', 'running', 'idle', 'Reset'),
    move('t4', 'running', 'done', 'Finished')],
}), relationship: 'How a job moves between its states.' });
const stepperOf = (fig: string): string => fig.slice(fig.indexOf('<ol class="figure-stepper">'), fig.indexOf('</ol>', fig.indexOf('<ol class="figure-stepper">')) + '</ol>'.length);
/** The figure's declarative source, its five entities read back. */
const sourceOf = (fig: string): string => {
  const at = fig.indexOf('<pre>', fig.indexOf('<details class="diagram-source">')) + '<pre>'.length;
  return fig.slice(at, fig.indexOf('</pre>', at)).replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
};
const THEN_STEPPER = '<ol class="figure-stepper"><li class="inferred"><span class="stepper-head">Idle \u2192 Running</span> Start pressed</li><li class="inferred"><span class="stepper-head">Running \u2192 Running</span> Tick</li><li class="inferred"><span class="stepper-head">Running \u2192 Idle</span> Reset</li><li class="inferred"><span class="stepper-head">Running \u2192 Done</span> Finished</li></ol>';
const WIDTH_RULE = '@container (width < 504px){.figure-forms[data-figure-width="504"]>.figure-drawing{display:none}.figure-forms[data-figure-width="504"]>.figure-stepper{display:block}}';

describe('state figure: lanes, badges and a key (version 2.67)', () => {
  it('passes check, and renders its kind, width, tally, structure and drawing, fitting at 1440 and 390', async () => {
    expect(await findingsOf(A, draftOf([RUN()]))).toEqual(PASSED);
    const { files, machine } = await rendered(A, draftOf([RUN()]));
    const page = files.get('index.html')!;
    const fig = figureOf(page, 'run');
    expect(fig).toMatch(/^<figure[^>]* data-figure-kind="state" id="figure-run">/u);
    expect(fig).toContain('data-figure-width="504"');
    expect(fig).toContain('<p class="diagram-tally">3 states and 4 transitions, as marked: 0 observed, 7 inferred, 0 unknown.</p>');
    expect(fig).toContain('<svg ');
    expect(fig).toMatch(/<svg [^>]*width="504" height="312"/u);
    // The boxes at x = 24 and y = 24, 128 and 232; t1 a step at x = 112 from 80 to 128, its badge at (112, 104); t3 on lane 1.
    for (const y of [24, 128, 232]) expect(fig).toMatch(new RegExp(`<rect [^>]*x="24" y="${y}" width="176" height="56"`, 'u'));
    expect(fig).toContain('d="M 112 80 L 112 128"');
    expect(fig).toContain('<circle class="badge" cx="112" cy="104" r="9"/>');
    expect(fig).toContain('d="M 200 148 L 244 148 L 244 60 L 200 60"');
    expect(fig).toContain('<circle class="badge" cx="244" cy="104" r="9"/>');
    expect(fig).toContain('<circle class="badge" cx="273" cy="154" r="9"/>');
    expect((machine['figureStructures'] as Doc[]).filter((entry) => entry['diagram'] === 'run')).toEqual([{ diagram: 'run', kind: 'state', page: 'index.html', laidOutPx: 504,
      states: ['idle', 'running', 'done'], transitions: [{ id: 't1', from: 'idle', to: 'running' }, { id: 't2', from: 'running', to: 'running' },
        { id: 't3', from: 'running', to: 'idle' }, { id: 't4', from: 'running', to: 'done' }] }]);
    const layoutFigure = ((await import(RENDERER_MODULE)) as { figureLaidOutWidth: Parameters<typeof figureFit>[1] }).figureLaidOutWidth;
    const fit = figureFit(draftOf([RUN()]), layoutFigure);
    expect(fit.examined).toBe(1);
    expect(fit.entries).toEqual([]);
  });

  it('lists its transitions in its phone form and its source, and no page holds a script', async () => {
    const { files } = await rendered(A, draftOf([RUN()]));
    const fig = figureOf(files.get('index.html')!, 'run');
    expect(stepperOf(fig)).toBe(THEN_STEPPER);
    expect(sourceOf(fig).split('\n').filter((line) => line !== '')).toEqual(['stateDiagram-v2', '  state "Idle" as s0', '  state "Running" as s1', '  state "Done" as s2',
      '  s0 --> s1: Start pressed', '  s1 --> s1: Tick', '  s1 --> s0: Reset', '  s1 --> s2: Finished', '  class s0,s1,s2 inferred',
      '  classDef inferred stroke-dasharray:6 4', '  classDef unknown stroke-dasharray:2 4']);
    for (const [name, body] of files) if (name.endsWith('.html')) expect(body, name).not.toMatch(/<script/iu);
  });

  it('carries its width rule once, after the stepper\'s rules, and its badge rules, only on its own page', async () => {
    const { files } = await rendered(A, draftOf([RUN()]));
    const page = files.get('index.html')!;
    expect(page.split(WIDTH_RULE).length).toBe(2);
    expect(page.indexOf(WIDTH_RULE)).toBeGreaterThan(page.lastIndexOf('>.figure-stepper{display:block}}', page.indexOf(WIDTH_RULE) - 1));
    expect(page).toContain('.figure-drawing circle.badge{fill:var(--panel);stroke:var(--muted);stroke-width:1.5}');
    expect(page).toContain('.figure-drawing .inferred>circle.badge{stroke-dasharray:6 4}.figure-drawing .unknown>circle.badge{stroke-dasharray:2 4}');
    for (const [name, other] of files) if (name.endsWith('.html') && name !== 'index.html') expect(other, name).not.toContain('circle.badge');
  });

  it('keeps an Unknown transition\'s mark on its key row, its badges and its phone-form item', async () => {
    const t2 = { label: 'Tick of the clock once', epistemic: 'unknown' };
    expect(await findingsOf(A, draftOf([RUN({ t2 })]))).toEqual(PASSED);
    const { files } = await rendered(A, draftOf([RUN({ t2 })]));
    const fig = figureOf(files.get('index.html')!, 'run');
    // Its key row: one line at x = 290, its badge `2` in the key; and on its lane the same badge, both in the Unknown line style.
    expect(fig).toContain('<g class="key-row unknown"><title>Tick of the clock once (unknown)</title><circle class="badge" cx="273" cy="74" r="9"/><text class="badge-number" x="273" y="78" text-anchor="middle">2</text><text x="290" y="79"><tspan x="290" dy="0">Tick of the clock once ?</tspan></text></g>');
    expect(fig).toContain('<g class="edge unknown"><title>Tick of the clock once (unknown)</title><path d="M 200 148 L 224 148 L 224 164 L 200 164" marker-end="url(#arrow-0)"/><circle class="badge" cx="224" cy="156" r="9"/><text class="badge-number" x="224" y="160" text-anchor="middle">2</text></g>');
    expect(stepperOf(fig)).toContain('<li class="unknown"><span class="stepper-head">Running \u2192 Running</span> Tick of the clock once ?</li>');
    expect(fig).toContain('<p class="diagram-tally">3 states and 4 transitions, as marked: 0 observed, 6 inferred, 1 unknown.</p>');
    // A v23 draft asks for reading depth by its schema (version 2.65): a figure holding an Unknown element reads at 30 seconds.
    expect(files.get('index.html')).toContain('<div class="depth" data-depth="1"><figure data-visual-provenance="curated" data-figure-kind="state" id="figure-run">');
  });

  it('withholds a state citing a withheld file: its box and the head of its transition\'s item show the withheld words', async () => {
    const done = { citations: [{ id: 'c-env', path: '.env', startLine: 1, endLine: 1 }] };
    const { files, machine } = await rendered(B, draftOf([RUN({ done })]));
    const fig = figureOf(files.get('index.html')!, 'run');
    expect(fig).not.toContain('Done');
    expect(JSON.stringify(machine)).not.toContain('"Done"');
    expect(stepperOf(fig)).toContain('<li class="inferred"><span class="stepper-head">Running \u2192 Withheld item ?</span> Finished</li>');
    expect(fig).toContain('<title>Withheld item (unknown)</title><rect x="24" y="232" width="176" height="56" rx="6"/><text x="112" y="265" text-anchor="middle"><tspan x="112" dy="0">Withheld item ?</tspan></text>');
    const { result } = await checked(B, draftOf([RUN({ done })]));
    if (!result.ok) throw new Error('check refused');
    const reach = (result.report as { reviewReach?: { elements: Doc[] } }).reviewReach!;
    expect(reach.elements.map(({ at, kind, id }) => ({ at, kind, id }))).toEqual([{ at: '$.diagrams[0].states[2]', kind: 'diagram-node', id: 'done' }]);
  });

  it('withholds a state\'s and a transition\'s label that a secret detector matches, keeping each one\'s marking (R63 note 4)', async () => {
    const token = 'ghp_SENTINELstateLABEL0123456789abcdefAB';
    const run = RUN({ done: { label: `Done ${token}` } });
    run['transitions'][3] = { ...run['transitions'][3], label: `Finished ${token}` };
    const { files, machine } = await rendered(B, draftOf([run]));
    for (const [name, body] of files) expect(body, name).not.toContain(token);
    expect(JSON.stringify(machine)).not.toContain(token);
    const fig = figureOf(files.get('index.html')!, 'run');
    expect(fig).toContain('<tspan x="112" dy="0">[withheld: a secret</tspan>');
    expect(stepperOf(fig)).toContain('<li class="inferred"><span class="stepper-head">Running \u2192 [withheld: a secret detector matches this text]</span> [withheld: a secret detector matches this text]</li>');
  });

  it('names a withheld transition among the review\'s unreachable elements as an edge, and withholds the title of a figure all of whose parts are withheld', async () => {
    const env = (id: string) => ({ citations: [{ id, path: '.env', startLine: 1, endLine: 1 }] });
    const run = RUN();
    run['transitions'][3] = { ...run['transitions'][3], ...env('c-env-t4') };
    const { result } = await checked(B, draftOf([run]));
    if (!result.ok) throw new Error('check refused');
    const reach = (result.report as { reviewReach?: { elements: Doc[] } }).reviewReach!;
    expect(reach.elements.map(({ at, kind, id }) => ({ at, kind, id }))).toEqual([{ at: '$.diagrams[0].transitions[3]', kind: 'diagram-edge', id: 't4' }]);
    const hidden = kinded('hidden', 'state', { states: [part('h-a', 'secret a', env('c-env-1')), part('h-b', 'secret b', env('c-env-2'))],
      transitions: [move('h-t', 'h-a', 'h-b', 'secret move', env('c-env-3'))] });
    const held = (await rendered(B, draftOf([hidden]))).files.get('index.html')!;
    expect(figureOf(held, 'hidden')).toContain('<figcaption id="diagram-title-0">Withheld item</figcaption>');
    expect(held).not.toContain('Figure hidden');
    // A transition that is not withheld keeps the figure's title, though every state is withheld: a transition is a part too.
    const open = kinded('hidden', 'state', { states: [part('h-a', 'secret a', env('c-env-1')), part('h-b', 'secret b', env('c-env-2'))],
      transitions: [move('h-t', 'h-a', 'h-b', 'Plain move')] });
    const shown = (await rendered(B, draftOf([open]))).files.get('index.html')!;
    expect(figureOf(shown, 'hidden')).toContain('<figcaption id="diagram-title-0">Figure hidden</figcaption>');
  });
});

describe('state figure: check (version 2.67)', () => {
  it('reports figure-kind, then unresolved-reference, then figure-unused', async () => {
    const run = kinded('run', 'state', { states: [part('idle', 'Idle'), part('running', 'Running'), part('lost', 'Lost')],
      transitions: [move('t1', 'idle', 'running', 'Start'), move('t2', 'running', 'gone', 'Away')] });
    const map = { ...kinded('map', 'flow', { view: { elements: ['e-a', 'e-b'], relationships: ['r-ab'] } }), transitions: [move('x1', 'e-a', 'e-b', 'Odd')] };
    const doc = { ...draftOf([run, map]), model: { elements: [{ ...part('e-a', 'Server'), type: 'module' }, { ...part('e-b', 'Store'), type: 'store' }],
      relationships: [{ ...move('r-ab', 'e-a', 'e-b', 'Writes keys'), relation: 'writes' }] } };
    expect((await findingsOf(A, doc)).findings).toEqual([
      { kind: 'figure-kind', at: '$.diagrams[1].transitions', detail: 'the diagram "map": a flow diagram takes `view`, not `transitions`' },
      { kind: 'unresolved-reference', at: '$.diagrams[0].transitions[1].to', detail: 'the diagram "run": no state of this diagram has the identity "gone"' },
      { kind: 'figure-unused', at: '$.diagrams[0].states[2]', detail: 'the diagram "run": no transition leaves or enters the state "lost"; every state is left or entered by a transition' },
    ]);
  });

  it('refuses one state with a schema finding at `states`', async () => {
    const one = kinded('run', 'state', { states: [part('idle', 'Idle')], transitions: [move('t1', 'idle', 'idle', 'Wait')] });
    const { outcome, findings } = await findingsOf(A, draftOf([one]));
    expect(outcome).not.toBe('passed');
    expect(findings.filter((f) => f.at === '$.diagrams[0].states')).toEqual([{ kind: 'schema', at: '$.diagrams[0].states', detail: 'must hold 2 to 12 items; holds 1' }]);
  });

  it('in a v22 draft, reports field-version at its kind and both members, and no schema finding there', async () => {
    const { outcome, findings } = await findingsOf(A, draftOf([RUN()], V22));
    expect(outcome).not.toBe('passed');
    expect(findings.filter((f) => f.kind === 'schema' && ['$.diagrams[0].kind', '$.diagrams[0].states', '$.diagrams[0].transitions'].includes(f.at))).toEqual([]);
    expect(findings.filter((f) => f.kind === 'field-version')).toEqual([
      { kind: 'field-version', at: '$.diagrams[0].kind', detail: 'the diagram "run": the kind `state` needs draft schema polaris-dossier-local-draft-v23' },
      { kind: 'field-version', at: '$.diagrams[0].states', detail: 'the diagram "run": `states` needs draft schema polaris-dossier-local-draft-v23' },
      { kind: 'field-version', at: '$.diagrams[0].transitions', detail: 'the diagram "run": `transitions` needs draft schema polaris-dossier-local-draft-v23' },
    ]);
  });

  it('in a v22 draft, reports field-version at a graph diagram\'s `transitions` too, whatever its kind (R63 note 2)', async () => {
    const map = { ...kinded('map', 'flow', { view: { elements: ['e-a', 'e-b'], relationships: ['r-ab'] } }), transitions: [move('x1', 'e-a', 'e-b', 'Odd')] };
    const doc = { ...draftOf([map], V22), model: { elements: [{ ...part('e-a', 'Server'), type: 'module' }, { ...part('e-b', 'Store'), type: 'store' }],
      relationships: [{ ...move('r-ab', 'e-a', 'e-b', 'Writes keys'), relation: 'writes' }] } };
    const { findings } = await findingsOf(A, doc);
    expect(findings.filter((f) => f.at.startsWith('$.diagrams[0].transitions'))).toEqual([
      { kind: 'field-version', at: '$.diagrams[0].transitions', detail: 'the diagram "map": `transitions` needs draft schema polaris-dossier-local-draft-v23' }]);
  });

  it('refuses a `view` on a state figure', async () => {
    const { findings } = await findingsOf(A, draftOf([{ ...RUN(), view: { elements: [], relationships: [] } }]));
    expect(findings.filter((f) => f.kind === 'figure-kind')).toEqual([
      { kind: 'figure-kind', at: '$.diagrams[0].view', detail: 'the diagram "run": a state takes `states` and `transitions`, not `view`' }]);
  });

  it('gives a state hero and a walk through it the findings a sequence takes', async () => {
    const asHero = (kind: string, members: Doc): Doc => {
      const fig = { ...kinded('run', kind, members, { kind: 'overview' }) };
      const doc = draftOf([fig]);
      doc['hero'] = { figure: 'run' };
      doc['figurePlan'] = [{ home: { kind: 'overview' }, omitted: 'No picture answers better here.' }, { home: { kind: 'section', target: 's1' }, omitted: 'No picture.' }];
      return doc;
    };
    const STATE = { states: RUN()['states'], transitions: RUN()['transitions'] };
    const SEQUENCE = { participants: [part('idle', 'Idle'), part('running', 'Running')], messages: [move('t1', 'idle', 'running', 'Start pressed')] };
    const heroOf = async (doc: Doc) => (await findingsOf(A, doc)).findings.filter((f) => f.kind === 'hero');
    const state = await heroOf(asHero('state', STATE));
    expect(state.length).toBeGreaterThan(0);
    expect(state).toEqual(await heroOf(asHero('sequence', SEQUENCE)));
  });
});

describe('state figure: no walk\'s figure (version 2.67)', () => {
  it('gives a walk through a state figure the findings a walk through a sequence takes', async () => {
    const walked = (fig: Doc): Doc => {
      const doc = draftOf([fig]);
      const s1 = doc['sections'][0];
      s1['paragraphs'] = [...s1['paragraphs'], { id: 'p2', label: 'inferred', basis: 'source', text: 'A running job finishes.', citations: [cite('c-p2', 2, 2)], quotations: [], children: [] }];
      s1['walk'] = { figure: 'run', steps: [{ element: 'idle', block: 'p1' }, { element: 'running', block: 'p2' }] };
      return doc;
    };
    const SEQUENCE = kinded('run', 'sequence', { participants: [part('idle', 'Idle'), part('running', 'Running')], messages: [move('t1', 'idle', 'running', 'Start pressed')] });
    const walkOf = async (doc: Doc) => (await findingsOf(A, doc)).findings.filter((f) => f.kind === 'walk');
    const state = await walkOf(walked(RUN()));
    expect(state.length).toBeGreaterThan(0);
    expect(state).toEqual(await walkOf(walked(SEQUENCE)));
  });
});

describe('state figure: plan, fit and advice (version 2.67)', () => {
  it('lets a v23 plan entry name `state`', async () => {
    const planned: Doc = { ...draftOf([RUN()]), figurePlan: [{ home: { kind: 'overview' }, omitted: 'No picture answers better here.' },
      { home: { kind: 'section', target: 's1' }, question: 'How does a job move between its states?', kind: 'state', figure: 'run' }] };
    expect(await findingsOf(A, planned)).toEqual(PASSED);
  });

  it('reads none of them for figure advice', () => {
    expect(figureAdvice(draftOf([RUN()]))?.examined).toBe(0);
  });

  it('is Unknown in fit where its layout cannot be computed', () => {
    const layout = (): number => 504;
    expect(figureFit(draftOf([{ ...RUN(), states: [] }]), layout).entries).toEqual([{ diagram: 'run', unknown: 'the figure could not be laid out' }]);
  });
});

describe('state figure: the schema document (version 2.67)', () => {
  it('offers the state kind with its two members', () => {
    const document = draftSchemaDocument({ pinnedRevision: 'a'.repeat(40), maxQuestions: 1 }, LOCAL_DRAFT_SCHEMA_VERSION_V29) as Doc;
    expect(document['$id']).toBe('urn:syzygy:polaris-dossier:polaris-dossier-local-draft-v29');
    const arms = document['properties']['diagrams']['items']['oneOf'] as Doc[];
    const state = arms.filter((arm) => JSON.stringify(arm['properties']['kind']['enum']) === '["state"]');
    expect(state.length).toBe(1);
    // The v24 document (version 2.74) adds `question` to every diagram form.
    expect(Object.keys(state[0]!['properties'])).toEqual(['id', 'title', 'home', 'relationship', 'kind', 'states', 'transitions', 'disposition', 'question']);
    expect(state[0]!['properties']['states']).toMatchObject({ type: 'array', minItems: 2, maxItems: 12 });
    expect(state[0]!['properties']['transitions']).toMatchObject({ type: 'array', minItems: 1, maxItems: 30 });
    expect(Object.keys(state[0]!['properties']['transitions']['items']['properties'])).toEqual(['id', 'from', 'to', 'label', 'epistemic', 'citations']);
  });
});

/** The old-names scenario's draft: a `lifecycle` hero `cycle` on the overview and a `state-machine` `machine` on `s1` with a walk, each a
 * view of the one model. */
const oldNames = (version: string): Doc => {
  const element = (id: string, label: string): Doc => ({ ...part(id, label), type: 'module' });
  const doc = draftOf([
    kinded('cycle', 'lifecycle', { view: { elements: ['m-idle', 'm-run'], relationships: ['r-start'] } }, { kind: 'overview' }),
    kinded('machine', 'state-machine', { view: { elements: ['m-idle', 'm-run', 'm-done'], relationships: ['r-start', 'r-finish'] } }),
  ], version);
  doc['model'] = { elements: [element('m-idle', 'Idle'), element('m-run', 'Running'), element('m-done', 'Done')],
    relationships: [{ ...move('r-start', 'm-idle', 'm-run', 'Start pressed'), relation: 'calls' }, { ...move('r-finish', 'm-run', 'm-done', 'Finished'), relation: 'calls' }] };
  doc['hero'] = { figure: 'cycle' };
  const s1 = doc['sections'][0];
  s1['paragraphs'] = [...s1['paragraphs'], { id: 'p2', label: 'inferred', basis: 'source', text: 'A running job finishes.', citations: [cite('c-p2', 2, 2)], quotations: [], children: [] }];
  s1['disposition'] = { kind: 'produced', assetIds: ['s1', 'p1', 'p2'] };
  s1['walk'] = { figure: 'machine', steps: [{ element: 'm-idle', block: 'p1' }, { element: 'm-run', block: 'p2' }] };
  return doc;
};
const digest = (body: string): string => createHash('sha256').update(body, 'utf8').digest('hex');
/** Version 3.00 (syzygy-5dhm.146) adds a basis note before each computed table or list and a marker ending each row or item, at every
 * render whatever the draft's schema; removing exactly those gives back the earlier version's bytes, so nothing else moved. */
const withoutBasis = (body: string): string => body
  .replace(/<p class="basis-note" id="basis-[a-z-]+" data-basis-population="[a-z-]+">[^<]*<\/p>/gu, '')
  .replaceAll('<th scope="col">Basis</th>', '')
  .replace(/<td class="row-basis"><a href="#basis-[a-z-]+">[^<]*<\/a><\/td>/gu, '')
  .replace(/ <a class="row-basis" href="#basis-[a-z-]+">[^<]*<\/a>/gu, '');
const digests = (files: ReadonlyMap<string, string>): Record<string, string> =>
  Object.fromEntries([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, body]) => [name, digest(withoutBasis(body))]));

describe('state figure: the old names stay graph kinds (version 2.67)', () => {
  it('passes check in v20 and v23 with no finding, and names no state structure', async () => {
    for (const version of [V20, V23]) {
      expect(await findingsOf(A, oldNames(version)), version).toEqual(PASSED);
      const { files, machine } = await rendered(A, oldNames(version));
      expect(((machine['figureStructures'] ?? []) as Doc[]).filter((entry) => entry['kind'] === 'state'), version).toEqual([]);
      const page = [...files].filter(([name]) => name.endsWith('.html')).map(([, body]) => body).join('');
      expect(page, version).toContain('<span class="eyebrow">lifecycle</span>');
      expect(page, version).toContain('<span class="eyebrow">state-machine</span>');
      expect(page, version).not.toContain('circle.badge');
    }
  });

  it('gives a state-machine carrying `states` the figure-kind finding a graph kind takes', async () => {
    const doc = oldNames(V23);
    doc['diagrams'][1]['states'] = [part('x-a', 'A'), part('x-b', 'B')];
    expect((await findingsOf(A, doc)).findings.filter((f) => f.kind === 'figure-kind')).toEqual([
      { kind: 'figure-kind', at: '$.diagrams[1].states', detail: 'the diagram "machine": a state-machine diagram takes `view`, not `states`' }]);
  });
});

// The pages version 2.66 renders for the old-names draft in schema v20 and for a v22 draft whose one figure is a produced sequence:
// sha256 of each file, captured with this file's harness on the 2.66 code as it composes with main: agent/syzygy-3efd.54 at adc29d3a6
// merged with main at d5386d622 (so top-unit coverage 2.84's pages), twice, the same bytes both times. Nothing rewrites them; a
// merge of main that moves a page of the 2.66 code moves these and is recaptured the same way (first captured at 0b42150e9).
// Recaptured 2026-11-30 for size and coverage 2.70 (syzygy-3efd.47): each map grew from 28 files to 29 by reference/coverage.html,
// the page 2.70 adds, and every other file but derived-structure.json moved by what 2.70 names as the bytes that change (a
// navigation item, the contents item, machine.json's and dossier.json's page entries, the size report's totals); the moves are
// listed in docs/evidence/syzygy-3efd-47/size-coverage-pin-moves-2026-11-30.json. Main now holds this code (#1090), so the 2.66
// code is the 2.70 head at ed126129b with that landing merge, 53914010a, reverted (`git revert -m 1`; this file, its sibling tests
// and the tier list kept), captured twice (01:34:50Z and 01:34:54Z), the same bytes both times.
// Recaptured 2026-11-30 for atlas pages 2.73 (syzygy-3efd.48): neither fixture triggers the atlas, so each map keeps its 29 files and
// moves only machine.json (the `atlas` member), reference/coverage.html (its note and atlas line) and the size report's measures of
// them, all in what 2.73 names as the bytes that change; the moves are listed in
// docs/evidence/syzygy-3efd-48/atlas-pages-pin-moves-2026-11-30.json. The 2.66 code is the 2.73 head at 8619bba54 with the 2.66
// landing merge, 53914010a, reverted (`git revert --no-commit -m 1`; this file, its sibling tests and the tier list kept), captured
// twice (05:07:47Z and 05:07:50Z), the same bytes both times.
// Recaptured for syzygy-jcgd.2 with current test-name presentation and rule version, twice with matching bytes. Each map
// retains 29 paths. The only changes are the machine rule version, test-name page and size report. See the compared commits
// and file digests in docs/evidence/syzygy-jcgd-2/test-names-composed-pin-moves.json. Moved again for syzygy-fnry.7 (REQ-035
// version 2.82) by the newcomer probe's region items alone: docs/evidence/syzygy-fnry-7/newcomer-region-pin-moves.json.
const V266_OLD_NAMES: Readonly<Record<string, string>> = {
  'appendix.html': 'a2ed0f82239d78a0883be602bfa5810ec135b65e5abde3efe1257199db4a4440',
  'clarifications.html': 'eab20da3404144eb312a5fef77484e673ce275459a885e94137ca844358ed275',
  'contents.html': '2f15eba69236e714ff31cfacb3d43e265ed838f5a5cc8e9c60c19bd42d1db82d',
  'derived-structure.json': '4b6a49a60d018dcdbbb8cfda57ce1c5733636b5cc4f550d5f650cb3ce2f98f12',
  'discovery.html': 'd96115939d666393b14bb42f3894f897a9c99879d44adec21f9c9fa92b05ea42',
  'dossier.json': 'a53e330f9944068844157f0974e72b02a3ffbd7c04493a127c8a6cca9f7a0a10',
  'executions.html': '633b224034bed96b4daed761d934132176cb32ff182a9fc75bf9f7a30fd43477',
  'find-by-task.html': 'ab4f6bcdf1b333b63a6626c3fc60409b61b604d56ab400c48ac7b8db6cc4f104',
  'glossary.html': 'fe8b5b89e0e9fe419c241306ef9f4945a5e324c05d8ceeeea355badb4154981c',
  'index.html': '6e582f9e3efb69ac8b3aa81b20f311675859467fbd8dee7a2e62a1b9337887fb',
  'machine.json': '8b096e0752d4ead760f06cfd742db0b6b91a631e25dc023bc19e1de7a77b8ef7',
  'maps/ci.html': 'eac5c26729a3ec84ef4b64d30825e68d0faf11a0e80b06fc7b1efe04d20ca110',
  'maps/directories.html': '3d3241f8c058e9cab537e389dfeeeac12fde0af101b825a1dc5f968c484d8a72',
  'maps/infrastructure.html': '4bef91e4f01ad8e231c8bee27fed39404e9401304dd6503d21a6337836c217f9',
  'maps/units.html': '4509ba54465a124f9dcff4ecc00ff266e6e655ed365d8db1eff90551e18c4fd8',
  'name-index.html': 'fae4a3faf0ca0504d717fcc8f98093d2e26aff37768b797bdd9f0bdd8cfd2047',
  'reference/cliffs.html': 'adb8ed0708feccd61eb67f4df07ca50b73dc3d1988a114be706e1f4ebb112beb',
  'reference/coverage.html': '8c3b6bf4f01cfcae6de6c91134979dfec600f17d42c8c3a19182d53f2f0ae73c',
  'reference/docs-and-code.html': 'd18e8e14f667667a0f8f8e92c422a3dc8b368448828eeffef92bae374e5ddc85',
  'reference/rough-edges.html': '4e5fcca35a72e4a48327eded7e7302d15f147deed49a947a19595a4570e24395',
  'reference/salience.html': 'd95dc4f758fb79f4da18942a4ee854cce447d4763658002ef450b1440391fe13',
  'reference/test-names.html': 'a3b40800ab8cdc0c769071609dd556da3b19ac0e64efc30b94c5712c89a5a53a',
  'reference/timeline.html': '586840cd796b7f1af1b830e167c6dabe8a9c7086f7441ef5d12e57198cc81878',
  'review.html': '54b3d8b43128e36b9ffc797e13692c135192271ec61ffb6ab80cddc70a94af21',
  'size-report.html': 'bb4402f6bcd6a5ee39b6b4c0a8ddd9976fd7dd348f771c7437e639847cac39bc',
  'size-report.json': '5a4b6b714128714c0a705b6a239f60c16ee112b34a7534dd6aa68dfa82774fb6',
  'sources/5fca1f3b8db960c97170434f.html': '291255ac00de235a58ce2e6b92b1f90acd84c924d4a7f8788b81584389279b9b',
  'sources/index.html': 'facaca3776a1eb5058aeb41b6447ada0167c2037706cbb5e14efe2282b6c521d',
  'understanding.html': 'a7035c342510051aba458346f30550ba24781c19dcc02b0f03e538a2abc7605a',
};
const V266_SEQUENCE: Readonly<Record<string, string>> = {
  'appendix.html': 'a2ed0f82239d78a0883be602bfa5810ec135b65e5abde3efe1257199db4a4440',
  'clarifications.html': 'eab20da3404144eb312a5fef77484e673ce275459a885e94137ca844358ed275',
  'contents.html': '2f15eba69236e714ff31cfacb3d43e265ed838f5a5cc8e9c60c19bd42d1db82d',
  'derived-structure.json': '4b6a49a60d018dcdbbb8cfda57ce1c5733636b5cc4f550d5f650cb3ce2f98f12',
  'discovery.html': 'd96115939d666393b14bb42f3894f897a9c99879d44adec21f9c9fa92b05ea42',
  'dossier.json': 'a53e330f9944068844157f0974e72b02a3ffbd7c04493a127c8a6cca9f7a0a10',
  'executions.html': '633b224034bed96b4daed761d934132176cb32ff182a9fc75bf9f7a30fd43477',
  'find-by-task.html': 'ab4f6bcdf1b333b63a6626c3fc60409b61b604d56ab400c48ac7b8db6cc4f104',
  'glossary.html': 'fe8b5b89e0e9fe419c241306ef9f4945a5e324c05d8ceeeea355badb4154981c',
  'index.html': 'dd9599328b4617202922dfa04b4afe6c2faa20d3799fd0b58280c78a8a9954f6',
  'machine.json': '20ac5bb98aa28a6bca9541cbe1e6e7590c3efef71e709502a8d6327f86a05dac',
  'maps/ci.html': 'eac5c26729a3ec84ef4b64d30825e68d0faf11a0e80b06fc7b1efe04d20ca110',
  'maps/directories.html': '3d3241f8c058e9cab537e389dfeeeac12fde0af101b825a1dc5f968c484d8a72',
  'maps/infrastructure.html': '4bef91e4f01ad8e231c8bee27fed39404e9401304dd6503d21a6337836c217f9',
  'maps/units.html': '4509ba54465a124f9dcff4ecc00ff266e6e655ed365d8db1eff90551e18c4fd8',
  'name-index.html': '44999cb2e4f3c83da938bffb547349fb89970da5db2e248b95fc632226133d5c',
  'reference/cliffs.html': 'adb8ed0708feccd61eb67f4df07ca50b73dc3d1988a114be706e1f4ebb112beb',
  'reference/coverage.html': '8c3b6bf4f01cfcae6de6c91134979dfec600f17d42c8c3a19182d53f2f0ae73c',
  'reference/docs-and-code.html': 'd18e8e14f667667a0f8f8e92c422a3dc8b368448828eeffef92bae374e5ddc85',
  'reference/rough-edges.html': '4e5fcca35a72e4a48327eded7e7302d15f147deed49a947a19595a4570e24395',
  'reference/salience.html': 'd95dc4f758fb79f4da18942a4ee854cce447d4763658002ef450b1440391fe13',
  'reference/test-names.html': 'a3b40800ab8cdc0c769071609dd556da3b19ac0e64efc30b94c5712c89a5a53a',
  'reference/timeline.html': '586840cd796b7f1af1b830e167c6dabe8a9c7086f7441ef5d12e57198cc81878',
  'review.html': '54b3d8b43128e36b9ffc797e13692c135192271ec61ffb6ab80cddc70a94af21',
  'size-report.html': 'ac41f6a8c878d03c58f3d03e72752d424fa879ee9d02e1f97ad2b4f1259ee022',
  'size-report.json': '64e128c9c57bf09cb513e27558e7bbd7258f07fc8753a89c70932d3dd9df08b1',
  'sources/5fca1f3b8db960c97170434f.html': '291255ac00de235a58ce2e6b92b1f90acd84c924d4a7f8788b81584389279b9b',
  'sources/index.html': '66e57427ce5d364ae3536d9203de12dcdd693b802e5bc77f653c9f45f1f755a1',
  'understanding.html': 'a7035c342510051aba458346f30550ba24781c19dcc02b0f03e538a2abc7605a',
};
/** The v22 sequence draft of the width-rules scenario. */
const SEQ = (): Doc => kinded('talk', 'sequence', { participants: [part('client', 'Client'), part('server', 'Server')], messages: [move('m1', 'client', 'server', 'Get a key')] });

const PILLAR_LEGACY_NOTICE = '<p>Pillars not accounted</p>';

describe('state figure: byte identity with version 2.66 after the v2.88 legacy notice', () => {
  it('keeps the v20 old-names pages and measures the legacy notice', async () => {
    const { files } = await rendered(A, oldNames(V20), { priorReportLayout: true });
    const index = files.get('index.html')!;
    expect(index.split(PILLAR_LEGACY_NOTICE)).toHaveLength(2);
    expect(digest(withoutBasis(index).replace(PILLAR_LEGACY_NOTICE, ''))).toBe(V266_OLD_NAMES['index.html']);
    expect(digests(files)).toEqual({
      ...V266_OLD_NAMES,
      'index.html': '2db7e97a3ea72bf057f2dbc2d103f2b9aec1ea038fcce83fc723f8ecc5883328',
      'size-report.html': '2b4b90557ad4b264c59f3d4d62f9ef270bdf3ed021e6b0158d67559b4728b7ca',
      'size-report.json': 'ec967d4856b5674d489422ecbee3ef6ef2883774418929a484f34b248c1f645f',
    });
  });

  it('keeps the v22 sequence pages without the state width, badge or key rules', async () => {
    const { files } = await rendered(A, draftOf([SEQ()], V22), { priorReportLayout: true });
    const index = files.get('index.html')!;
    expect(index.split(PILLAR_LEGACY_NOTICE)).toHaveLength(2);
    expect(digest(withoutBasis(index).replace(PILLAR_LEGACY_NOTICE, ''))).toBe(V266_SEQUENCE['index.html']);
    expect(digests(files)).toEqual({
      ...V266_SEQUENCE,
      'index.html': '3116d389927e1648cdeab80b8dec16dd80565fce2518d819eec0952edaf2ffa6',
      'size-report.html': '7c8b356bd269d809e0bfeaa4f4b277ecaf31a63ecd707e5eccf231e0bbb1e231',
      'size-report.json': '17d11c9d7f13a8d37658eaa431b1567dc36fb02ee81a3a58ad8a8009aefdbb6b',
    });
    for (const [name, body] of files) {
      expect(body, name).not.toContain('data-figure-width="504"');
      expect(body, name).not.toContain('circle.badge');
    }
  });

  it('renders the v23 old-names draft as the v20 one but index.html, size-report.html and size-report.json, which reading depth changes', async () => {
    const v20 = (await rendered(A, oldNames(V20))).files, v23 = (await rendered(A, oldNames(V23))).files;
    expect([...v23.keys()].sort()).toEqual([...v20.keys()].sort());
    // Errata 2.68: the overview, which reads at depth (a v21 and later draft asks for reading depth by its schema, version 2.65), and the
    // size report measuring it; no file names the schema. Each figure itself is the same bytes, both drawn by the graph layout.
    expect([...v23.keys()].filter((name) => v23.get(name) !== v20.get(name)).sort()).toEqual(['index.html', 'size-report.html', 'size-report.json']);
    for (const id of ['cycle', 'machine']) expect(figureOf(v23.get('index.html')!, id), id).toBe(figureOf(v20.get('index.html')!, id));
    expect(v23.get('index.html')).toContain('<div class="depth" data-depth="2"><figure data-visual-provenance="curated" id="figure-machine">');
    expect(v20.get('index.html')).not.toContain('<div class="depth"');
  });

  it('checks and renders a v23 draft with no state figure as the same draft in schema v22, every file (R63 note 3)', async () => {
    expect((await findingsOf(A, draftOf([SEQ()], V23))).findings).toEqual((await findingsOf(A, draftOf([SEQ()], V22))).findings);
    const v22 = (await rendered(A, draftOf([SEQ()], V22))).files, v23 = (await rendered(A, draftOf([SEQ()], V23))).files;
    expect([...v23.keys()].sort()).toEqual([...v22.keys()].sort());
    expect([...v23.keys()].filter((name) => v23.get(name) !== v22.get(name))).toEqual([]);
  });
});

describe('state figure: the fidelity packet (version 2.67)', () => {
  const TRANSITION = 'Judge a state figure\'s transition as it reads with the state it leaves and the state it enters: a transition that is true alone but false between those two states is not supported.';
  const support = (criteria: readonly string[]): string => criteria.find((line) => line.startsWith('Support:'))!;
  it('judges a transition with the states it leaves and enters, only for a draft holding a state figure', () => {
    const state = support(fidelityCriteriaOf('/r', draftOf([RUN()])));
    expect(state).toContain(`${TRANSITION} A code excerpt`);
    expect(state.split(TRANSITION).length).toBe(2);
    expect(state.replace(` ${TRANSITION}`, '')).toBe(support(fidelityCriteria('/r', true, { passesBy: false })));
    expect(support(fidelityCriteriaOf('/r', draftOf([SEQ()])))).not.toContain(TRANSITION);
    // A v22 draft naming the state kind holds no state figure: its packet is the v22 packet.
    expect(support(fidelityCriteriaOf('/r', draftOf([RUN()], V22)))).not.toContain(TRANSITION);
  });
});
