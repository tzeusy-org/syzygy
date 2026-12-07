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
import { compareLedgers, storedLedger } from './reading-ledger.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
import { buildDossierScreen } from './screen.js';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';

// Reading depth (REQ-polaris-generation-034 version 2.65, schema v21, syzygy-3efd.51) through check and render: the reading ledger's
// `depths` and the render's depth switch, over a pinned tree built here with the git CLI. Every expected number, finding and string is a
// literal written from the requirement's text and the fixture before the checker or renderer ran, never imported from the modules under
// test. The harness is html-figures.test.ts's. The render-side depths and promotion are pinned over the renderer's own input in
// apps/three-surface-poc/src/polaris-generation/dossier-depth.test.ts.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V20 = 'polaris-dossier-local-draft-v20', V21 = 'polaris-dossier-local-draft-v21';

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
  const origin = tempDir('dossier-depth-origin-');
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
const draftOf = (diagrams: Doc[], version = V21): Doc => ({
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
  const clone = path.join(tempDir('dossier-depth-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-depth-state-'), RUN_ID);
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

/** `n` words of prose, one sentence. */
const words = (n: number): string => `${Array.from({ length: n }, () => 'kept').join(' ')}.`;
const inferred = (id: string, n: number, over: Doc = {}): Doc => ({ id, label: 'inferred', basis: 'source', text: words(n), citations: [cite(`c-${id}`, 2, 2)], quotations: [], children: [], ...over });
/** The ledger scenario's draft, through check: an introduction of 10 words and a hero omission of 8; one section of own paragraphs of 30,
 * 40 (Unknown), 50 (worth knowing) and 20 words and the scenario's subsection, a 12-word answer and a 300-word paragraph; and one deep dive
 * of 100 words. The schema asks a section for two subsections or none, so a second, a 6-word answer and a 10-word paragraph, joins the
 * first: 6 more words at depth 1 and 10 at depth 3. The scenario's own numbers are reading-ledger.test.ts's. */
const ledgerDraft = (version = V21): Doc => ({
  ...draftOf([], version),
  thesisBasis: 'stated',
  introduction: { id: 'intro', label: 'inferred', basis: 'source', text: words(10), citations: [cite('c-intro')], quotations: [] },
  hero: { omitted: { id: 'hero-why', label: 'inferred', basis: 'source', text: words(8), citations: [cite('c-hero')], quotations: [] } },
  sections: [{ id: 's1', title: 'Layout', disposition: { kind: 'produced', assetIds: ['s1'] },
    paragraphs: [inferred('p1', 30), { id: 'p2', label: 'unknown', reason: 'missing-evidence', text: words(40), citations: [], children: [] }, inferred('p3', 50, { worthKnowing: true }), inferred('p4', 20)],
    subsections: [{ id: 'q1', title: 'Where are keys kept?', answer: { id: 'a1', label: 'inferred', basis: 'source', text: words(12), citations: [cite('c-a1', 2, 2)], quotations: [] }, paragraphs: [inferred('p5', 300)] },
      { id: 'q2', title: 'When are keys written?', answer: { id: 'a2', label: 'inferred', basis: 'source', text: words(6), citations: [cite('c-a2', 2, 2)], quotations: [] }, paragraphs: [inferred('p6', 10)] }] }],
  deepDives: [{ id: 'dd', title: 'Inside the layout', sectionId: 's1', paragraphs: [inferred('d1', 100)], disposition: { kind: 'produced', assetIds: ['dd'] } }],
  figurePlan: [{ home: { kind: 'overview' }, omitted: 'No picture answers better here.' }, { home: { kind: 'section', target: 's1' }, omitted: 'Prose answers it.' },
    { home: { kind: 'deep-dive', target: 'dd' }, omitted: 'Prose answers it.' }],
});
const ledgerOf = async (doc: Doc): Promise<Doc> => {
  const { result } = await checked(A, doc);
  if (!result.ok || !('readingLedger' in result.report)) throw new Error(`no ledger: ${JSON.stringify(result.ok ? result.report.findings : result.refusal)}`);
  return result.report.readingLedger as Doc;
};
const depths = (one: number, m1: number, two: number, m2: number, three: number, m3: number) => [
  { depth: 1, proseWords: one, readingMinutes: m1 }, { depth: 2, proseWords: two, readingMinutes: m2 }, { depth: 3, proseWords: three, readingMinutes: m3 }];
const ADVICE = { 'RS-13': 0, 'RS-14': 0, 'RS-16': 0, 'RS-17': 0, 'RS-19': 0 };

describe('reading depth: the reading ledger counts each depth (version 2.65)', () => {
  it('passes check, and the v20 draft reports the same findings', async () => {
    expect(await findingsOf(A, ledgerDraft())).toEqual(PASSED);
    expect(await findingsOf(A, ledgerDraft(V20))).toEqual(PASSED);
  });

  it('writes depths immediately after readingMinutes on each page and the draft, cumulative, in the unchanged format', async () => {
    const ledger = await ledgerOf(ledgerDraft());
    expect(ledger['format']).toBe('polaris-dossier-reading-ledger/1');
    const [index, dive] = ledger['pages'] as Doc[];
    expect(index!['page']).toBe('index.html');
    expect(index!['proseWords']).toBe(486);
    expect(index!['depths']).toEqual(depths(156, 1, 176, 1, 486, 3));
    expect(Object.keys(index!)).toEqual(['page', 'units', 'proseWords', 'readingMinutes', 'depths', 'figures', 'advisories', 'figureFit']);
    expect(dive!['page']).toBe('deep-dives/dd.html');
    expect(dive!['proseWords']).toBe(100);
    expect(dive!['depths']).toEqual(depths(100, 1, 100, 1, 100, 1));
    expect(ledger['draft']).toMatchObject({ proseWords: 586, readingMinutes: 3, depths: depths(256, 2, 276, 2, 586, 3) });
    expect(Object.keys(ledger['draft'] as Doc)).toEqual(['proseWords', 'readingMinutes', 'depths', 'figures', 'advisories', 'figureFit', 'unplacedUnits']);
  });

  it('writes no depths for the same draft in schema v20 and is otherwise byte-identical, and the difference reads every number unchanged', async () => {
    const later = await ledgerOf(ledgerDraft());
    const earlier = await ledgerOf(ledgerDraft(V20));
    expect(JSON.stringify(earlier)).not.toContain('depths');
    const strip = ({ depths: _depths, ...rest }: Doc): Doc => rest;
    expect(JSON.stringify({ ...later, pages: (later['pages'] as Doc[]).map(strip), draft: strip(later['draft'] as Doc) })).toBe(JSON.stringify(earlier));
    const compared = compareLedgers(storedLedger(earlier)!, later as never);
    expect(compared.pages.map((page) => page.change)).toEqual(['unchanged', 'unchanged']);
    expect(compared.draft.delta).toEqual({ proseWords: 0, readingMinutes: 0, figures: 0, advisories: ADVICE, figureFit: { notFittingAt1440: 0, notFittingAt390: 0, unknown: 0 }, unplacedUnits: 0 });
    expect(JSON.stringify(compared)).not.toContain('depths');
  });
});

describe('reading depth through render (version 2.65)', () => {
  it('renders a v21 draft with the depth switch on its section page alone, and the v20 draft with none', async () => {
    const later = (await rendered(A, ledgerDraft())).files;
    const earlier = (await rendered(A, ledgerDraft(V20))).files;
    const index = later.get('index.html')!;
    expect(index).toContain('<p class="depth-switch">Read for: <a href="#depth-1">30 seconds</a>');
    expect(index).toContain('main:has(#depth-1:target) [data-depth="2"]');
    // With no counted review every block renders Unknown, so each wrapper is promoted to 30 seconds and nothing is hidden at any depth;
    // and no block is lifted into the worth-knowing callout, so `p3` stays in its section (version 2.26).
    expect([...index.matchAll(/<div class="depth" data-depth="(\d)"><[a-z]+[^>]*? id="([^"]+)"/gu)].map((m) => `${m[1]} ${m[2]}`))
      .toEqual(['1 block-p1', '1 block-p2', '1 block-p3', '1 block-p4', '1 block-p5', '1 block-p6']);
    expect(index).toContain('Hidden at this depth: 0 blocks, 0 figures.');
    expect(later.get('deep-dives/dd.html')).not.toContain('data-depth');
    for (const [file, bytes] of earlier) {
      expect(bytes, file).not.toContain('data-depth');
      expect(bytes, file).not.toContain('depth-switch');
    }
  });
});
