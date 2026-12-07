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
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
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
/** Version 2.101 (syzygy-5dhm.146) adds a basis note before each computed table or list and a marker ending each row or item, at every
 * render whatever the draft's schema; R13 S1 (syzygy-5dhm.63) adds `PRINT_CSS` and `#print-citations` on cited pages. Removing exactly
 * those gives back the earlier version's bytes, so nothing else moved. */
/** The run disclosure as it stood before the D11 raw-read disclosure (syzygy-bvtl): the item removed from the human list, the machine
 * narrative and every page's disclosure ids, and the screening-boundary sentence it amended put back, so a page's bytes are compared with
 * a capture taken before that delivery and differ from it in those alone. */
const PRE_D11_BOUNDARY = 'SEC-2 and SEC-5 require the agent to send content only to its declared provider and never send secrets. Syzygy screens its own reads and artifacts; actual agent transmissions and compliance are not observed.';
const withoutD11 = (body: string): string => body
  .replace(/ raw-read-disclosure(?=[ "])/gu, '')
  .replace(/<li data-disclosure-id="raw-read-disclosure"[^>]*>[\s\S]*?<\/li>/gu, '')
  .replace(/(?:\n[ \t]*)?\{\s*"id": ?"raw-read-disclosure",\s*"text": ?"(?:[^"\\]|\\.)*",\s*"label": ?"[A-Za-z]+"\s*\},/gu, '')
  .replace(/Syzygy classifies and screens what it reads, builds, stores, renders and sends, and sends only to the declared provider; the authoring session(?:'|&#39;|&#x27;|&apos;)s own reads of the raw clone are not screened \(D11, disclosed below\)\. Actual agent transmissions are not observed\./gu, PRE_D11_BOUNDARY);
const withoutBasis = (body: string): string => withoutD11(body)
  .replace(/\.print-citations\{display:none\}@media \(prefers-reduced-motion:reduce\)\{[^}]*\}\}@media print\{[\s\S]*?\.print-cite-number\{[^}]*\}\}/u, '')
  .replace(/<section id="print-citations" class="print-citations" aria-label="Citations"><h2>Citations<\/h2><ol>.*?<\/ol><\/section>/su, '')
  .replace(/<p class="basis-note"(?: id="basis-[a-z-]+")? data-basis-population="[a-z-]+">[^<]*<\/p>/gu, '')
  .replace(/<details class="details test-names-appendix" id="basis-[a-z-]+">/gu, '<details class="details test-names-appendix">')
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
  'appendix.html': 'ee15580d8870240a22c704a3d9923599ab0a1a0370aa43fd9285c98703da6b84',
  'clarifications.html': '6b8f06220839cec50a1c81169442954ee8885f8a9666055df47408e19e75efc8',
  'derived-structure.json': '4b6a49a60d018dcdbbb8cfda57ce1c5733636b5cc4f550d5f650cb3ce2f98f12',
  'discovery.html': '4c5bb3a3b8ee0182043bf4e83e857952fefe96aef67fc897b8a8e2a175311848',
  'dossier.json': 'd111fc97d0cd629c8e8abd03f029ba2a0c27f447b1e6b856c04b816eb0cdf790',
  'executions.html': 'a309dc998491899dd65eac0e9440780f51f09b5723bd17dc2458900a0f859014',
  'find-by-task.html': 'c5e2c42895ebaae3d7f0d1be8920bd02b7fff89feb7c5ccb27e2eb18f00a8648',
  'glossary.html': 'f4dd715d380916c7203da2964aa9ca328258474d81d791f0460fd018b88abb80',
  'index.html': '7934c134dd987c9886db62cc829255252af7090ab820a0fbce4a683640a77a90',
  'machine.json': '1ea75eca3a77e2c876a54d0e5539a6d966c3b14c19c1aedfa95e6d1ff950148c',
  'maps/ci.html': '7ce9160f41f272ac359b9f653c49b0f77959fdb2e2533b9c5591cd9da3c4e340',
  'maps/directories.html': 'ac267cedde29db5d7e9273f370ca2b20a1997c4fb87aeb049710a4dcfb8b114e',
  'maps/infrastructure.html': '9025ab71801908703ccafb27fdbe35f4b9722c7b6715c8fc5687f098eabe4179',
  'maps/units.html': 'cfd7d580d27fd9539a3822f850a70f7eea52803c8fb9b4b43ca14dd75f1051f3',
  'name-index.html': 'd96aba2535af4291ac61ff97e95cf139c64db223d5378fb96b3da81ec3a7b311',
  'reference/cliffs.html': '4039b40ba05fecdea33e3fca9b9f8226516b3405680695b843a8b214be14ab25',
  'reference/coverage.html': '5445fdc9376e44843671b0377dbb5e6b7645762fcac63fa897b2190a20594557',
  'reference/docs-and-code.html': '7a0d9afe1904ca665668a1fb700cc5268f21b913f314324eee5f86fe327a6361',
  'reference/rough-edges.html': '62f6e0b85a9fcd15de51de0b07c750d275867601935cbf8968a2b88f1afe28a2',
  'reference/salience.html': '6802770b056d39dfef67c8f72460409a7134835af7f9f14ab920062e0f8a6b66',
  'reference/test-names.html': '9ddc8c4ae572a760a56c3000b49455d743a85a99ae5733f5f6e9e3056e0966ac',
  'reference/timeline.html': 'e5c4bf1a1715d164f8a770755b80d484e17d4929c3691ec7479c91b5724de8b0',
  'review.html': '41ffe1851c62397a9fbf4ffcf90142c26b18a8b7376eab607133153adf498172',
  'size-report.html': 'e2ffc524183cfb2485d06a13bb6d8a9e23595b0499d1fa799315cb631fbb824f',
  'size-report.json': 'c56b46133b96bca9b52bb428121d4409fb2af17af89cd2c1ab77eb6aaef5e148',
  'sources/5fca1f3b8db960c97170434f.html': '41f581f101aadae3740d6b233fb13eb637432e1f0cbcefb75a5cdb46a30cd1bb',
  'sources/index.html': '7a685362666f65e5671791f092ec362085eacac2bc60ddcca8216ef27aa0933e',
  'understanding.html': '0ef43f5bf658670b102a12f76622841bfdd005e881246183407ecd2c6d00ea05',
};
const V266_SEQUENCE: Readonly<Record<string, string>> = {
  'appendix.html': 'ee15580d8870240a22c704a3d9923599ab0a1a0370aa43fd9285c98703da6b84',
  'clarifications.html': '6b8f06220839cec50a1c81169442954ee8885f8a9666055df47408e19e75efc8',
  'derived-structure.json': '4b6a49a60d018dcdbbb8cfda57ce1c5733636b5cc4f550d5f650cb3ce2f98f12',
  'discovery.html': '4c5bb3a3b8ee0182043bf4e83e857952fefe96aef67fc897b8a8e2a175311848',
  'dossier.json': 'd111fc97d0cd629c8e8abd03f029ba2a0c27f447b1e6b856c04b816eb0cdf790',
  'executions.html': 'a309dc998491899dd65eac0e9440780f51f09b5723bd17dc2458900a0f859014',
  'find-by-task.html': 'c5e2c42895ebaae3d7f0d1be8920bd02b7fff89feb7c5ccb27e2eb18f00a8648',
  'glossary.html': 'f4dd715d380916c7203da2964aa9ca328258474d81d791f0460fd018b88abb80',
  'index.html': '5d27dec429e16c0915faae6adeedb42f130b7c494104c66ccfeea68912e5dc52',
  'machine.json': '87755233c1827631e44041d0a5e435478f06fd03ba4f2eef4df6cf8a87ff0070',
  'maps/ci.html': '7ce9160f41f272ac359b9f653c49b0f77959fdb2e2533b9c5591cd9da3c4e340',
  'maps/directories.html': 'ac267cedde29db5d7e9273f370ca2b20a1997c4fb87aeb049710a4dcfb8b114e',
  'maps/infrastructure.html': '9025ab71801908703ccafb27fdbe35f4b9722c7b6715c8fc5687f098eabe4179',
  'maps/units.html': 'cfd7d580d27fd9539a3822f850a70f7eea52803c8fb9b4b43ca14dd75f1051f3',
  'name-index.html': '9152eef3f138919f42968a1177caa7613c01a7628ab012764d1f7a589d56ed1f',
  'reference/cliffs.html': '4039b40ba05fecdea33e3fca9b9f8226516b3405680695b843a8b214be14ab25',
  'reference/coverage.html': '5445fdc9376e44843671b0377dbb5e6b7645762fcac63fa897b2190a20594557',
  'reference/docs-and-code.html': '7a0d9afe1904ca665668a1fb700cc5268f21b913f314324eee5f86fe327a6361',
  'reference/rough-edges.html': '62f6e0b85a9fcd15de51de0b07c750d275867601935cbf8968a2b88f1afe28a2',
  'reference/salience.html': '6802770b056d39dfef67c8f72460409a7134835af7f9f14ab920062e0f8a6b66',
  'reference/test-names.html': '9ddc8c4ae572a760a56c3000b49455d743a85a99ae5733f5f6e9e3056e0966ac',
  'reference/timeline.html': 'e5c4bf1a1715d164f8a770755b80d484e17d4929c3691ec7479c91b5724de8b0',
  'review.html': '41ffe1851c62397a9fbf4ffcf90142c26b18a8b7376eab607133153adf498172',
  'size-report.html': '67ec95e7f48b958fec4558d789438e62a27fd53565b76da865bb3dcc1bfb71c2',
  'size-report.json': 'de7ab8aa9c95c887600ee88bb1c1c61a4de6c474a347dcff681bdaa834c8497b',
  'sources/5fca1f3b8db960c97170434f.html': '41f581f101aadae3740d6b233fb13eb637432e1f0cbcefb75a5cdb46a30cd1bb',
  'sources/index.html': '3790e1f828c37b4c7dfe83f5f0c79d4378a25ac06262acb7db19c49d4e118ef6',
  'understanding.html': '0ef43f5bf658670b102a12f76622841bfdd005e881246183407ecd2c6d00ea05',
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
      'index.html': '3bf2473b7792426e611e150cb16bf144494ba121bd0929be9030da3cb4d975c5',
      'machine.json': '01697220e162390f80c383db5380a5b264eea20cd4374d0b617bd9e0e5de1d6e',
      'reference/docs-and-code.html': '479479e1d14cdd8766fd62fe9fffcc9c7d20fd2269b8c4e1c6966ec0836f302c',
      // The size report measures the pages, which the D11 raw-read disclosure (syzygy-bvtl) and R24 S2/S3 docs-and-code reconciliation (syzygy-5dhm.120, syzygy-5dhm.121) lengthen.
      'review.html': 'fd832409a71ad2b9faa97911a73ab32a8136d2620e1da102e4189e7e75141f63',
      'size-report.html': '39a0cab4a52a2cd1f4feca599d2b324764e64607546b9f6fbd2eb3123c112d6f',
      'size-report.json': 'd58c02ec05a742dec0774e3054949149b97fe2656bb4b5e48e232a82cf4679ab',
    });
  });

  it('keeps the v22 sequence pages without the state width, badge or key rules', async () => {
    const { files } = await rendered(A, draftOf([SEQ()], V22), { priorReportLayout: true });
    const index = files.get('index.html')!;
    expect(index.split(PILLAR_LEGACY_NOTICE)).toHaveLength(2);
    expect(digest(withoutBasis(index).replace(PILLAR_LEGACY_NOTICE, ''))).toBe(V266_SEQUENCE['index.html']);
    expect(digests(files)).toEqual({
      ...V266_SEQUENCE,
      'index.html': '1fc1ad40ec4817f9fc1ae4bb976283660a231070d60b44114e693a44982b0aef',
      'machine.json': '05587103d7fea33efd97a3893fadb4cf8a81b0408fbe5b7519631ebf5716b6b8',
      'reference/docs-and-code.html': '479479e1d14cdd8766fd62fe9fffcc9c7d20fd2269b8c4e1c6966ec0836f302c',
      'review.html': 'a97cf763a629c1ea08a29c355e1b9f05bafb7b5f028e4a62237685303c56d1d0',
      'size-report.html': 'fa7badd7aaeaab801455653becb69c1e38f7dc8b4ab20edc139831451327a0a3',
      'size-report.json': '732d271b864889ed71346bb2b1fc99816457fd9ccfdd5888d31fc6cae5ebbe82',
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
