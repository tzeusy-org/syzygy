import { declaredSubjectFixture, policyFixture } from './full-run.testkit.js';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { issueBrief } from './brief.js';
import { checkDraft, type CheckDeps, type CheckResult } from './check.js';
import { NO_PROVIDER_STATEMENTS, type GateSources, type GateState } from './gate-sources.js';
import { renderRun, type DossierRenderer, type RenderDeps } from './render.js';
import { fidelityCriteria } from './review-packet.js';
import { premiseFindings } from './running-example.js';
import { paragraphsOf } from './walk.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
import { buildDossierScreen } from './screen.js';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';

// The running example and the analogy (REQ-polaris-generation-034 version 2.66, schema v22, syzygy-3efd.54) through check and render, over
// a pinned tree built here with the git CLI. Every expected finding, path and string is a literal written from the requirement's scenarios
// and the fixture before the checker or renderer ran, never imported from the modules under test. The harness is reading-depth.test.ts's.
// The ribbon over a reviewed render's markings, the withheld step, the Unknown draft layer and the analogy's markup are pinned over the
// renderer's own input in apps/three-surface-poc/src/polaris-generation/dossier-example.test.ts, and in a browser in example.browser.test.ts.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V7 = 'polaris-dossier-local-draft-v7', V8 = 'polaris-dossier-local-draft-v8', V21 = 'polaris-dossier-local-draft-v21', V22 = 'polaris-dossier-local-draft-v22';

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
  const origin = tempDir('dossier-example-origin-');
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
let B: Pinned;
let renderLocalDossier: DossierRenderer;
beforeAll(async () => {
  renderLocalDossier = ((await import(RENDERER_MODULE)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
  A = pinnedTree(TREE_A);
  // TREE_A and a `.env`, a denied basename: a block citing only it renders as a withheld item.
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
const draftOf = (diagrams: Doc[], version = V22): Doc => ({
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
  const clone = path.join(tempDir('dossier-example-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-example-state-'), RUN_ID);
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

const inferred = (id: string, over: Doc = {}): Doc => ({ id, label: 'inferred', basis: 'source', text: `The server keeps keys (${id}).`, citations: [cite(`c-${id}`, 2, 2)], quotations: [], children: [], ...over });
const answer = (id: string): Doc => ({ id: `answer-${id}`, label: 'inferred', basis: 'source', text: `Keys are kept (${id}).`, citations: [cite(`c-${id}`, 2, 2)], quotations: [] });
const produced = (id: string, title: string, paragraphs: Doc[], over: Doc = {}): Doc => ({ id, title, paragraphs, disposition: { kind: 'produced', assetIds: [id] }, ...over });
/** The first running-example scenario: Poles `Storage` (`store`) and then `Why` (only the why section `why`); `why` holds `e1`, `store`
 * holds `e2` and two subsections, the first holding `e3` alone and the second none. Each of `e1`, `e2` and `e3` is Inferred, resting on
 * sources and citing one file. `example` is given by the caller; `extra` adds sections after `store`, and `poles` replaces the two. */
const exampleDraft = (example: Doc | undefined, over: { version?: string; extra?: Doc[]; poles?: Doc[]; store?: Doc[]; why?: Doc[] } = {}): Doc => {
  const sections = [
    produced('why', 'Why it exists', over.why ?? [inferred('e1')]),
    produced('store', 'Storage', over.store ?? [inferred('e2')], { subsections: [
      { id: 'q1', title: 'Where is a note kept?', answer: answer('a1'), paragraphs: [inferred('e3')] },
      { id: 'q2', title: 'When is a note written?', answer: answer('a2'), paragraphs: [] },
    ] }),
    ...(over.extra ?? []),
  ];
  return {
    ...draftOf([], over.version ?? V22),
    sections,
    poles: over.poles ?? [{ label: 'Storage', sections: ['store'] }, { label: 'Why', sections: ['why'] }],
    whySection: 'why',
    figurePlan: [{ home: { kind: 'overview' }, omitted: 'No picture answers better here.' },
      ...sections.filter((s) => s['disposition'].kind === 'produced').map((s) => ({ home: { kind: 'section', target: s['id'] }, omitted: 'Prose answers it.' }))],
    ...(example === undefined ? {} : { example }),
  };
};
const SAVING = { title: 'Saving one note', steps: ['e1', 'e2', 'e3'] };
const FIND = produced('find', 'Search', [inferred('f1')]);
const THREE_POLES = [{ label: 'Storage', sections: ['store'] }, { label: 'Why', sections: ['why'] }, { label: 'Search', sections: ['find'] }];
/** The findings of this version: those of kind `example` and `analogy`, and every one at or under `$.example`. */
const ofThisVersion = (findings: readonly Doc[]): Doc[] => findings.filter((f) => f['kind'] === 'example' || f['kind'] === 'analogy' || String(f['at']).startsWith('$.example'));

const RIBBON_INDEX = '<nav class="example-ribbon" aria-label="Running example"><p><span class="example-ribbon-label">Running example:</span> Saving one note</p><ol>'
  + '<li class="example-here"><a href="#block-e1">Step 1<span class="visually-hidden"> (on this page)</span></a></li><li><a href="poles/1.html#block-e2">Step 2</a></li>'
  + '<li><a href="poles/1.html#block-e3">Step 3</a></li></ol></nav>';
const RIBBON_POLE = '<nav class="example-ribbon" aria-label="Running example"><p><span class="example-ribbon-label">Running example:</span> Saving one note</p><ol>'
  + '<li><a href="../index.html#block-e1">Step 1</a></li><li class="example-here"><a href="#block-e2">Step 2<span class="visually-hidden"> (on this page)</span></a></li>'
  + '<li class="example-here"><a href="#block-e3">Step 3<span class="visually-hidden"> (on this page)</span></a></li></ol></nav>';
const PASSES_BY = '<p class="example-passes-by">The running example does not pass through this page, by the authoring session\'s report.</p>';
/** The `length` bytes that follow a narrative page's reading legend. */
const afterLegend = (page: string, length: number): string => {
  const end = page.indexOf('</ul></aside>', page.indexOf('<aside class="reading-legend"')) + '</ul></aside>'.length;
  return page.slice(end, end + length);
};
/** A page with its ribbon and the ribbon's rules taken out. */
const withoutRibbon = (page: string): string => page.replace(/<nav class="example-ribbon"[^]*?<\/nav>/u, '').replace(/\.example-ribbon\{[^]*?\.example-passes-by\{[^}]*\}/u, '');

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

describe('the running example: check (version 2.66)', () => {
  it('passes the first scenario\'s draft, and it and the same draft without `example` report the same findings', async () => {
    expect(await findingsOf(A, exampleDraft(SAVING))).toEqual(PASSED);
    expect(await findingsOf(A, exampleDraft(undefined))).toEqual(PASSED);
    expect(await findingsOf(A, exampleDraft(undefined, { version: V21 }))).toEqual(PASSED);
  });

  it('refuses a step that is not a cited paragraph of a drawn section, each at its own step and in step order', async () => {
    const callout = { kind: 'callout', id: 'k1', tone: 'note', title: 'A note', children: [inferred('c1')] };
    const gone = { id: 'gone', title: 'Gone', paragraphs: [inferred('o1')], disposition: { kind: 'omitted', reason: 'The tree holds nothing of it.', citations: [] } };
    const draft = exampleDraft({ title: 'Saving one note', steps: ['c1', 'e1', 'e1', 'j1', 'o1', 'x9'] },
      { why: [inferred('e1'), callout], store: [inferred('e2'), inferred('j1', { citations: [], judgement: true })], extra: [gone] });
    const { outcome, findings } = await findingsOf(A, draft);
    expect(outcome).toBe('findings');
    expect(ofThisVersion(findings)).toEqual([
      { kind: 'unresolved-reference', at: '$.example.steps[0]', detail: '`example.steps[0]` names no paragraph of a section' },
      { kind: 'example', at: '$.example.steps[2]', detail: 'e1: a second step for this paragraph' },
      { kind: 'example', at: '$.example.steps[3]', detail: 'j1: a step of the running example is an Inferred claim that cites its sources' },
      { kind: 'example', at: '$.example.steps[4]', detail: 'o1: a step\'s paragraph is drawn on a page' },
      { kind: 'unresolved-reference', at: '$.example.steps[5]', detail: '`example.steps[5]` names no paragraph of a section' },
    ]);
    // After every finding of the versions before it.
    expect(findings.slice(-5)).toEqual(ofThisVersion(findings));
    expect(findings.filter((f) => f.at === '$.example.steps')).toEqual([]);
  });

  it('refuses steps out of the pages\' order, and a page that holds a section with no step', async () => {
    expect(ofThisVersion((await findingsOf(A, exampleDraft({ title: 'Saving one note', steps: ['e2', 'e1'] }, { extra: [FIND], poles: THREE_POLES }))).findings)).toEqual([
      { kind: 'example', at: '$.example.steps[1]', detail: '`example.steps[1]`: the steps follow the pages\' reading order' },
    ]);
    const { outcome, findings } = await findingsOf(A, exampleDraft({ title: 'Saving one note', steps: ['e1', 'e2'] }, { extra: [FIND], poles: THREE_POLES }));
    expect(outcome).toBe('findings');
    expect(findings).toEqual([
      { kind: 'example', at: '$.example.steps', detail: 'poles/3.html: every page that holds a section carries a step of the running example or is declared passed by' },
    ]);
  });

  it('passes a page declared passed by, and refuses an entry on a stepped page, a second for one page and one naming no section', async () => {
    const reason = 'Search builds its index offline and never sees a saved note';
    expect(await findingsOf(A, exampleDraft({ title: 'Saving one note', steps: ['e1', 'e2'], passesBy: [{ sectionId: 'find', reason }] }, { extra: [FIND], poles: THREE_POLES }))).toEqual(PASSED);
    const passesBy = [{ sectionId: 'store', reason: 'r' }, { sectionId: 'find', reason: 'r' }, { sectionId: 'find', reason: 'r' }, { sectionId: 'x9', reason: 'r' }];
    expect(ofThisVersion((await findingsOf(A, exampleDraft({ title: 'Saving one note', steps: ['e1', 'e2'], passesBy }, { extra: [FIND], poles: THREE_POLES }))).findings)).toEqual([
      { kind: 'example', at: '$.example.passesBy[0].sectionId', detail: 'store: a page the example passes by holds none of its steps' },
      { kind: 'example', at: '$.example.passesBy[2].sectionId', detail: 'find: one entry for each page passed by' },
      { kind: 'unresolved-reference', at: '$.example.passesBy[3].sectionId', detail: '`example.passesBy[3].sectionId` names no section' },
    ]);
  });

  it('names no element as a step, and refuses a step resting on executions rather than sources', async () => {
    const table = { kind: 'table', id: 't1', caption: 'Kinds', columns: ['Kind'], rowHeaders: false, rows: [{ id: 'r1', cells: [inferred('t1-a', { children: undefined })] }] };
    delete table.rows[0]!.cells[0]!.children;
    const run = inferred('x1', { basis: 'execution', executionIds: ['run-1'] });
    const { findings } = await findingsOf(A, exampleDraft({ title: 'Saving one note', steps: ['t1', 'e1', 'x1'] }, { why: [inferred('e1'), table, run] }));
    expect(ofThisVersion(findings)).toEqual([
      { kind: 'unresolved-reference', at: '$.example.steps[0]', detail: '`example.steps[0]` names no paragraph of a section' },
      { kind: 'example', at: '$.example.steps[2]', detail: 'x1: a step of the running example is an Inferred claim that cites its sources' },
    ]);
  });

  it('reads the title as a short label: markup in it is refused at its path', async () => {
    const { findings } = await findingsOf(A, exampleDraft({ ...SAVING, title: 'Saving <b>one</b> note' }));
    expect(findings.map((f) => `${f.kind} ${f.at}`)).toEqual(['label-markup $.example.title']);
  });

  it('withholds a step a secret detector matches, at its own path, and no finding or record carries it (version 2.57)', async () => {
    const token = `${['gh', 'p_'].join('')}0001${'k'.repeat(32)}`;
    const { run, result } = await checked(A, exampleDraft({ title: 'Saving one note', steps: ['e1', 'e2', token] }));
    if (!result.ok || !('quotations' in result.report)) throw new Error('the check must report in full');
    expect(result.report.outcome).toBe('findings');
    expect(result.report.findings.filter((f) => f.at === '$.example.steps[2]').map((f) => f.kind)).toEqual(['unresolved-reference', 'schema']);
    expect(JSON.stringify(result.report)).not.toContain(token);
    for (const name of fs.readdirSync(run)) if (fs.statSync(path.join(run, name)).isFile()) expect(fs.readFileSync(path.join(run, name), 'utf8'), name).not.toContain(token);
  });

  it('reads a malformed example as schema findings alone, and an example in schema v21 as a schema finding', async () => {
    const { findings } = await findingsOf(A, exampleDraft({ title: 'Saving one note', steps: ['e1'], passesBy: [{ sectionId: 'find', reason: ' ' }] }));
    expect(findings.filter((f) => f.kind !== 'schema')).toEqual([]);
    expect(findings.map((f) => f.at)).toEqual(['$.example.steps', '$.example.passesBy[0].reason']);
    const earlier = (await findingsOf(A, exampleDraft(SAVING, { version: V21 }))).findings;
    expect(earlier.filter((f) => f.kind !== 'schema')).toEqual([]);
    expect(earlier.map((f) => f.at)).toEqual(['$.example']);
  });
});

describe('the analogy: check (version 2.66)', () => {
  const unknownLimit = { id: 'm1', label: 'unknown', reason: 'missing-evidence', text: 'Nothing says where.', citations: [] };
  const framing = (id: string): Doc => ({ id, label: 'non-normative', text: `Like a filing cabinet (${id}).` });
  // A limit is a paragraph, whose form has no `children`.
  const analogy = (id: string, likeness: Doc, limit?: Doc): Doc => {
    const { children: _children, ...paragraph } = limit ?? {};
    return { kind: 'analogy', id, likeness, ...(limit === undefined ? {} : { limit: paragraph }) };
  };
  const analogies = [
    analogy('a1', framing('l1'), unknownLimit),
    analogy('a2', framing('l2'), inferred('m2', { citations: [], judgement: true })),
    analogy('a3', (({ children: _c, ...l3 }) => l3)(inferred('l3')), inferred('m3')),
    analogy('a4', framing('l4')),
  ];

  it('refuses a likeness that is not framing and a limit that does not cite, after every other finding, and skips the malformed one', async () => {
    const { outcome, findings } = await findingsOf(A, exampleDraft(undefined, { store: [inferred('e2'), ...analogies] }));
    expect(outcome).toBe('findings');
    expect(findings.filter((f) => f.at.startsWith('$.sections[1].paragraphs[4]'))).toEqual([{ kind: 'schema', at: '$.sections[1].paragraphs[4].limit', detail: 'is required' }]);
    expect(findings.slice(-3)).toEqual([
      { kind: 'analogy', at: '$.sections[1].paragraphs[1].limit', detail: 'a1: an analogy\'s limit is an Inferred claim that cites where the comparison stops holding' },
      { kind: 'analogy', at: '$.sections[1].paragraphs[2].limit', detail: 'a2: an analogy\'s limit is an Inferred claim that cites where the comparison stops holding' },
      { kind: 'analogy', at: '$.sections[1].paragraphs[3].likeness', detail: 'a3: an analogy\'s likeness is non-normative framing' },
    ]);
    expect(findings.filter((f) => f.kind === 'analogy')).toHaveLength(3);
  });

  it('passes a framed analogy with a cited limit in a section, a subsection and a collapsible section, and refuses one in schema v21', async () => {
    const good = (id: string): Doc => analogy(id, framing(`l-${id}`), inferred(`m-${id}`));
    const details = { kind: 'details', id: 'd1', summary: 'More', elements: [good('a3')] };
    expect(await findingsOf(A, exampleDraft(undefined, { store: [inferred('e2'), good('a1'), details], why: [inferred('e1'), good('a2')] }))).toEqual(PASSED);
    const earlier = (await findingsOf(A, exampleDraft(undefined, { version: V21, store: [inferred('e2'), analogies[0]!] }))).findings;
    expect(earlier.map((f) => f.kind)).toEqual(['schema']);
    expect(earlier[0]!.at.startsWith('$.sections[1].paragraphs[1]')).toBe(true);
  });

  it('reports a subsection\'s and a collapsible section\'s analogies in draft order, the likeness before the limit', async () => {
    const both = analogy('a5', inferred('l5', { children: undefined }), unknownLimit);
    delete both['likeness'].children;
    const details = { kind: 'details', id: 'd1', summary: 'More', elements: [analogy('a6', framing('l6'), unknownLimit)] };
    const draft = exampleDraft(undefined, { store: [inferred('e2'), details] });
    draft['sections'][1].subsections[0].paragraphs.push(both);
    expect(ofThisVersion((await findingsOf(A, draft)).findings)).toEqual([
      { kind: 'analogy', at: '$.sections[1].paragraphs[1].elements[0].limit', detail: 'a6: an analogy\'s limit is an Inferred claim that cites where the comparison stops holding' },
      { kind: 'analogy', at: '$.sections[1].subsections[0].paragraphs[1].likeness', detail: 'a5: an analogy\'s likeness is non-normative framing' },
      { kind: 'analogy', at: '$.sections[1].subsections[0].paragraphs[1].limit', detail: 'a5: an analogy\'s limit is an Inferred claim that cites where the comparison stops holding' },
    ]);
  });

  it('checks an analogy\'s limit as a claim block: a path absent at the pinned revision is refused there', async () => {
    const limit = inferred('m1', { citations: [{ id: 'c-m1', path: 'docs/absent.md', startLine: 1, endLine: 1 }] });
    const { findings } = await findingsOf(A, exampleDraft(undefined, { store: [inferred('e2'), analogy('a1', framing('l1'), limit)] }));
    expect(findings.filter((f) => f.at.startsWith('$.sections[1].paragraphs[1]')).map((f) => `${f.kind} ${f.at}`)).toEqual(['path-absent $.sections[1].paragraphs[1].limit.citations[0].path']);
  });

  it('reads an analogy in a v8 or v21 draft as a schema finding alone, its halves no claim block (version 2.80\'s findings)', async () => {
    const { children: _c, ...uncited } = inferred('l1', { citations: [] });
    for (const version of [V8, V21]) {
      const { findings } = await findingsOf(A, exampleDraft(undefined, { version, store: [inferred('e2'), analogy('a1', uncited, inferred('m1'))] }));
      expect(findings.filter((f) => f.at.startsWith('$.sections[1].paragraphs[1]')).map((f) => f.kind), version).toEqual(['schema']);
      expect(findings.filter((f) => f.kind === 'analogy'), version).toEqual([]);
    }
  });

  it('reports no analogy finding for a v7 draft, whose subsections are a field-version finding read no further', async () => {
    const draft = exampleDraft(undefined, { version: V7 });
    draft['sections'][1].subsections[0].paragraphs.push(analogy('a1', inferred('l1', { children: undefined }), { id: 'm1', label: 'unknown', reason: 'missing-evidence', text: 'x', citations: [] }));
    const { findings } = await findingsOf(A, draft);
    expect(findings.filter((f) => f.at.startsWith('$.sections[1].subsections'))).toEqual([{ kind: 'field-version', at: '$.sections[1].subsections', detail: expect.any(String) }]);
    expect(findings.filter((f) => f.kind === 'analogy')).toEqual([]);
  });

  it('never lets a walk step name an analogy: a place\'s walkable paragraphs leave it out', () => {
    const place = { paragraphs: [inferred('p1'), analogy('a1', framing('l1'), inferred('m1')), inferred('p2')] };
    expect([...paragraphsOf(place, 'sections').keys()]).toEqual(['p1', 'p2']);
  });

  it('refuses an analogy inside a callout as a schema finding', async () => {
    const callout = { kind: 'callout', id: 'k1', tone: 'note', title: 'A note', children: [analogy('a1', framing('l1'), inferred('m1'))] };
    const { findings } = await findingsOf(A, exampleDraft(undefined, { store: [inferred('e2'), callout] }));
    expect(findings.map((f) => f.kind)).toEqual(['schema']);
  });
});

describe('the running example and the analogy: the fidelity packet (version 2.66)', () => {
  const TABLE_CELLS = 'Judge a table cell as it reads with its row\'s and its column\'s labels: a cell that is true alone but false under its headings is not supported.';
  const ANALOGY = 'Judge an analogy\'s limit as it reads with its likeness: it is supported only where its spans show where that comparison stops holding for this project, and a limit that is true of the code but says nothing of where the comparison fails is anchor-does-not-support; judge the likeness as any non-normative block, so a likeness that states a fact about the code is anchor-does-not-support.';
  const PASSED_BY = 'The draft\'s `example.passesBy` is the authoring session\'s record of the pages its running example does not pass through: each `reason` is the author\'s unverified statement; where the packet shows the example does pass through such a page, give an advisory finding whose subject is argument and whose target is that entry\'s section.';
  const support = (criteria: readonly string[]): string => criteria.find((line) => line.startsWith('Support:'))!;

  it('carries the analogy sentence immediately after the table cells for a v22 draft, then the passed-by sentence where it names one', () => {
    expect(support(fidelityCriteria('/r', true, { passesBy: false }))).toContain(`${TABLE_CELLS} ${ANALOGY} A code excerpt`);
    expect(support(fidelityCriteria('/r', true, { passesBy: true }))).toContain(`${TABLE_CELLS} ${ANALOGY} ${PASSED_BY} A code excerpt`);
    expect(support(fidelityCriteria('/r', true, { passesBy: false }))).toContain('a block in a callout or a collapsible section, a step, a definition, a card\'s body, or an analogy\'s likeness and limit)');
  });

  it('leaves an earlier draft\'s criteria unchanged', () => {
    const earlier = support(fidelityCriteria('/r', true));
    expect(earlier).toContain(`${TABLE_CELLS} A code excerpt`);
    expect(earlier).toContain('a block in a callout or a collapsible section, a step, a definition or a card\'s body)');
    expect(earlier).not.toContain('analogy');
  });
});

describe('the running example and the analogy through render (version 2.66)', () => {
  it('draws the ribbon on the two pages that hold steps, after the reading legend, and nowhere else', async () => {
    const { files, machine } = await rendered(A, exampleDraft(SAVING));
    const index = files.get('index.html')!, pole = files.get('poles/1.html')!;
    expect(afterLegend(index, RIBBON_INDEX.length)).toBe(RIBBON_INDEX);
    expect(afterLegend(pole, RIBBON_POLE.length)).toBe(RIBBON_POLE);
    for (const [file, bytes] of files) {
      if (file !== 'index.html' && file !== 'poles/1.html') expect(bytes, file).not.toContain('example-ribbon');
      expect(bytes, file).not.toContain('<script');
    }
    // No collapsible section holds the ribbon or a block it links.
    for (const page of [index, pole]) for (const d of page.match(/<details[^]*?<\/details>/gu) ?? []) {
      expect(d).not.toContain('example-ribbon');
      for (const id of ['e1', 'e2', 'e3']) expect(d).not.toContain(`id="block-${id}"`);
    }
    for (const page of [index, pole]) expect(page).toContain('.example-ribbon a{text-decoration:none}.example-ribbon .example-here a{font-weight:600;text-decoration:underline}');
    // Every page and the machine view are the same draft's without `example`, the ribbon and its rules apart.
    const { files: plain, machine: plainMachine } = await rendered(A, exampleDraft(undefined));
    expect(JSON.stringify(machine)).toBe(JSON.stringify(plainMachine));
    expect([...files.keys()].sort()).toEqual([...plain.keys()].sort());
    // The size report measures the pages, so it moves with the ribbon's bytes.
    for (const [file, bytes] of files) if (file.endsWith('.html') && file !== 'size-report.html') expect(withoutRibbon(bytes), file).toBe(plain.get(file));
  });

  it('draws the passed-by sentence on the page passed by, and no page or machine view carries the reason', async () => {
    const reason = 'Search builds its index offline and never sees a saved note';
    const { files, machine } = await rendered(A, exampleDraft({ title: 'Saving one note', steps: ['e1', 'e2'], passesBy: [{ sectionId: 'find', reason }] }, { extra: [FIND], poles: THREE_POLES }));
    const search = files.get('poles/3.html')!;
    const ribbon = '<nav class="example-ribbon" aria-label="Running example"><p><span class="example-ribbon-label">Running example:</span> Saving one note</p><ol>'
      + `<li><a href="../index.html#block-e1">Step 1</a></li><li><a href="1.html#block-e2">Step 2</a></li></ol>${PASSES_BY}</nav>`;
    expect(afterLegend(search, ribbon.length)).toBe(ribbon);
    expect(search).not.toContain('class="example-here"');
    for (const [file, bytes] of files) expect(bytes, file).not.toContain('builds its index offline');
    expect(JSON.stringify(machine)).not.toContain('builds its index offline');
  });

  it('renders an analogy\'s likeness and limit, each its own block', async () => {
    const framing = { id: 'l1', label: 'non-normative', text: 'Like a ledger kept in ink.' };
    const { children: _c, ...limit } = inferred('m1');
    const { files } = await rendered(A, exampleDraft(undefined, { store: [inferred('e2'), { kind: 'analogy', id: 'a1', likeness: framing, limit }] }));
    const aside = /<aside class="analogy"[^]*?<\/aside>/u.exec(files.get('poles/1.html')!)![0];
    expect(aside).toContain('<p class="non-normative" data-non-normative="l1" data-claim-kind="non-normative" id="block-l1">Like a ledger kept in ink. <span class="framing-mark">framing</span>');
    expect(aside).toMatch(/<p class="analogy-limit-head">Where the comparison stops holding<\/p><p [^>]*data-claim-id="m1"[^>]* id="block-m1">[^]*?The server keeps keys \(m1\)\./u);
  });

  it('keeps a withheld step\'s item and its target', async () => {
    const draft = exampleDraft(SAVING, { store: [inferred('e2', { citations: [{ id: 'c-e2', path: '.env', startLine: 1, endLine: 1 }] })] });
    const { files } = await rendered(B, draft);
    const pole = files.get('poles/1.html')!;
    expect(pole).toMatch(/<p data-unknown-reason="excluded-content"[^>]* data-withheld-sources="1"[^>]* id="block-e2"><span class="not-established">Not established.<\/span> Withheld from this dossier/u);
    expect(afterLegend(files.get('index.html')!, RIBBON_INDEX.length)).toBe(RIBBON_INDEX);
    expect(afterLegend(pole, RIBBON_POLE.length)).toBe(RIBBON_POLE);
  });

  it('shows `Withheld item` for a title a secret detector matches, as a short label is withheld, and no page carries it', async () => {
    const token = `${['gh', 'p_'].join('')}0001${'k'.repeat(32)}`;
    const { files, machine } = await rendered(A, exampleDraft({ ...SAVING, title: `Saving ${token}` }));
    const withheld = RIBBON_INDEX.replace('Saving one note', 'Withheld item');
    expect(afterLegend(files.get('index.html')!, withheld.length)).toBe(withheld);
    for (const [file, bytes] of files) expect(bytes, file).not.toContain(token);
    expect(JSON.stringify(machine)).not.toContain(token);
  });

  it('renders a v21 draft without `example` as the v22 one, apart from the bytes naming the schema or the digest, with no ribbon or analogy', async () => {
    const later = await rendered(A, exampleDraft(undefined));
    const earlier = await rendered(A, exampleDraft(undefined, { version: V21 }));
    expect([...later.files.keys()].sort()).toEqual([...earlier.files.keys()].sort());
    const digests = (bytes: string): string => bytes.replace(/polaris-dossier-local-draft-v2[12]/gu, 'SCHEMA').replace(/[0-9a-f]{64}/gu, 'DIGEST').replace(/[0-9a-f]{40}/gu, 'REVISION');
    for (const [file, bytes] of later.files) {
      expect(digests(bytes), file).toBe(digests(earlier.files.get(file)!));
      expect(bytes, file).not.toContain('example-ribbon');
      expect(bytes, file).not.toContain('class="analogy"');
    }
  });
});

// The premise (REQ-polaris-generation-034 version 2.71, syzygy-3efd.55): check reports one `example` finding at `$.example.steps[0]` where the
// first step's paragraph cites no test, example or documentation file, by the cited path alone; the render's re-check never reports it. Every
// path's class below is written by hand from the requirement's words, never computed by the module under test.
const TWO_LINES = 'first line\nsecond line\n';
/** TREE_A and one file of each premise class, each set-apart ground and an ordinary source file, two lines each. */
const PREMISE_FILES = ['src/note.ts', 'tests/save.ts', 'src/note.test.ts', 'examples/save/main.ts', 'doc/saving.txt', 'notes/guide.md',
  'vendor/lib/tests/save.ts', 'build/examples/save.ts', 'tests/.env'] as const;
/** A test path whose body a secret detector matches, so screening excludes it. */
const SECRET_TEST = 'tests/secret.ts';
const SECRET_BODY = `first line\nconst token = '${['gh', 'p_'].join('')}0001${'k'.repeat(32)}';\n`;
const PREMISE_DETAIL = 'e1: the premise, the running example\'s first step, cites a test, an example or a documentation file of the project';
const PREMISE_FINDING = { kind: 'example', at: '$.example.steps[0]', detail: PREMISE_DETAIL };
let P: Pinned;
beforeAll(() => { P = pinnedTree({ ...TREE_A, ...Object.fromEntries(PREMISE_FILES.map((file) => [file, TWO_LINES])), [SECRET_TEST]: SECRET_BODY }); });
/** The first scenario's draft with `e1` citing line 2 of each of `paths`. */
const premiseDraft = (paths: readonly string[], example: Doc = SAVING): Doc =>
  exampleDraft(example, { why: [inferred('e1', { citations: paths.map((p, i) => ({ id: `c-e1-${i}`, path: p, startLine: 2, endLine: 2 })) })] });
const premiseOf = (findings: readonly Doc[]): Doc[] => findings.filter((f) => f['detail'] === PREMISE_DETAIL);

describe('the running example\'s premise: check (version 2.71)', () => {
  it('refuses a premise citing only ordinary source, with exactly one finding after every finding of version 2.66', async () => {
    expect(await findingsOf(P, premiseDraft(['src/note.ts']))).toEqual({ outcome: 'findings', findings: [PREMISE_FINDING] });
    // After 2.66's coverage finding, which this draft also draws.
    const three = { ...premiseDraft(['src/note.ts'], { title: 'Saving one note', steps: ['e1', 'e2'] }) };
    const withFind = exampleDraft({ title: 'Saving one note', steps: ['e1', 'e2'] }, { extra: [FIND], poles: THREE_POLES, why: three['sections'][0]['paragraphs'] });
    expect((await findingsOf(P, withFind)).findings).toEqual([
      { kind: 'example', at: '$.example.steps', detail: 'poles/3.html: every page that holds a section carries a step of the running example or is declared passed by' },
      PREMISE_FINDING,
    ]);
  });

  it('passes a premise citing a test path, a test basename, an example segment, a docs-tree path or a documentation language', async () => {
    for (const cited of [['tests/save.ts'], ['src/note.test.ts'], ['examples/save/main.ts'], ['doc/saving.txt'], ['notes/guide.md'], ['README.md'],
      ['src/note.ts', 'tests/save.ts']]) {
      expect(await findingsOf(P, premiseDraft(cited)), cited.join(', ')).toEqual(PASSED);
    }
  });

  it('refuses a premise whose only test or example path is vendored or generated', async () => {
    for (const cited of ['vendor/lib/tests/save.ts', 'build/examples/save.ts']) {
      expect(premiseOf((await findingsOf(P, premiseDraft([cited]))).findings), cited).toEqual([PREMISE_FINDING]);
    }
  });

  it('refuses a premise whose test path the structure record leaves out: excluded by screening or matched by a secret detector', async () => {
    // The lead's agent ruling (review finding 2): fail closed. A denied basename and a body a secret detector matches are never classed.
    for (const cited of ['tests/.env', SECRET_TEST]) {
      expect(await findingsOf(P, premiseDraft([cited])), cited).toEqual({ outcome: 'findings', findings: [PREMISE_FINDING] });
    }
    // Beside a held premise file, an excluded one changes nothing.
    expect(await findingsOf(P, premiseDraft(['tests/.env', 'tests/save.ts']))).toEqual(PASSED);
  });

  it('refuses a premise whose only citation names no file, beside the citation finding, or carries no path, beside the schema finding', async () => {
    const absent = await findingsOf(P, premiseDraft(['tests/gone.ts']));
    expect(absent.findings).toEqual([
      { kind: 'path-absent', at: '$.sections[0].paragraphs[0].citations[0].path', detail: `"tests/gone.ts" names no file at the pinned revision ${P.commit}` },
      PREMISE_FINDING,
    ]);
    const pathless = exampleDraft(SAVING, { why: [inferred('e1', { citations: [{ id: 'c-e1-0', startLine: 2, endLine: 2 }] })] });
    const { findings } = await findingsOf(P, pathless);
    expect(findings.some((f) => f.kind === 'schema' && !f.at.startsWith('$.example'))).toBe(true);
    expect(premiseOf(findings)).toEqual([PREMISE_FINDING]);
  });

  it('reports nothing for a first step that already draws a finding of version 2.66, or a later step citing ordinary source', async () => {
    const unresolved = await findingsOf(P, premiseDraft(['src/note.ts'], { title: 'Saving one note', steps: ['x9', 'e1', 'e2', 'e3'] }));
    expect(premiseOf(unresolved.findings)).toEqual([]);
    expect(unresolved.findings).toContainEqual({ kind: 'unresolved-reference', at: '$.example.steps[0]', detail: '`example.steps[0]` names no paragraph of a section' });
    const judged = exampleDraft(SAVING, { why: [inferred('e1', { citations: [], judgement: true })] });
    const uncited = await findingsOf(P, judged);
    expect(premiseOf(uncited.findings)).toEqual([]);
    expect(uncited.findings).toContainEqual({ kind: 'example', at: '$.example.steps[0]', detail: 'e1: a step of the running example is an Inferred claim that cites its sources' });
    // `e2`, a later step, cites `README.md` in the fixture; citing ordinary source there is never a premise finding.
    const later = exampleDraft(SAVING, { store: [inferred('e2', { citations: [{ id: 'c-e2', path: 'src/note.ts', startLine: 2, endLine: 2 }] })] });
    expect(await findingsOf(P, later)).toEqual(PASSED);
  });

  it('reports nothing for a first step whose section is on no page', async () => {
    const gone = { id: 'gone', title: 'Gone', paragraphs: [inferred('e1', { citations: [{ id: 'c-e1-0', path: 'src/note.ts', startLine: 2, endLine: 2 }] })],
      disposition: { kind: 'omitted', reason: 'The tree holds nothing of it.', citations: [] } };
    const { findings } = await findingsOf(P, exampleDraft({ title: 'Saving one note', steps: ['e1', 'e2', 'e3'] }, { why: [inferred('w1')], extra: [gone] }));
    expect(premiseOf(findings)).toEqual([]);
    expect(findings).toContainEqual({ kind: 'example', at: '$.example.steps[0]', detail: 'e1: a step\'s paragraph is drawn on a page' });
  });

  it('reads no draft before schema v22, even where no schema finding is passed in', () => {
    const v21 = { ...premiseDraft(['src/note.ts']), schemaVersion: V21 };
    const held = new Set(['src/note.ts']);
    expect(premiseFindings(v21, new Set(), held)).toEqual([]);
    expect(premiseFindings({ ...v21, schemaVersion: V22 }, new Set(), held)).toEqual([PREMISE_FINDING]);
    // A premise file's class is read only where the record holds its path.
    expect(premiseFindings({ ...premiseDraft(['tests/save.ts']) }, new Set(), new Set(['tests/save.ts']))).toEqual([]);
    expect(premiseFindings({ ...premiseDraft(['tests/save.ts']) }, new Set(), new Set())).toEqual([PREMISE_FINDING]);
  });

  it('reports nothing for a v21 draft, whose example is a schema finding alone', async () => {
    const v21 = exampleDraft(SAVING, { version: V21, why: [inferred('e1', { citations: [{ id: 'c-e1-0', path: 'src/note.ts', startLine: 2, endLine: 2 }] })] });
    const { findings } = await findingsOf(P, v21);
    expect(premiseOf(findings)).toEqual([]);
    expect(findings.some((f) => f.kind === 'schema' && f.at.startsWith('$.example'))).toBe(true);
  });
});

/** The render of the stored draft below by the code of atlas pages 2.73 (syzygy-3efd.48) at 3b0b64cc9, over declarative recognizers 2.72,
 * with example premise 2.71's landing merge 92d17e615 reverted (this file restored and stopped after the digests): each file's SHA-256,
 * captured in a scratch worktree, run twice, identical (2026-11-30). Before that captured at main 753943173 (2.70) with this file's
 * premiseFindings import stubbed, and first at merge base 2f469ec2f (2.69). The four files that moved over 2.70 lie in 2.73's stated
 * changed-bytes population (docs/evidence/syzygy-3efd-48/atlas-pages-premise-pin-moves-2026-11-30.json), as 2.70's did in its own
 * (docs/evidence/syzygy-3efd-55/example-premise-pin-moves-2026-11-30.json).
 * Recaptured for syzygy-jcgd.2 as the historical draft renders with the current test-name rule, twice with matching bytes.
 * The added candidates affect only the test-name and salience data and pages and their size report.
 * See docs/evidence/syzygy-jcgd-2/test-names-composed-pin-moves.json for the compared commits and file digests.
 * Moved again for syzygy-fnry.7 (REQ-035 version 2.82) by the newcomer probe's region items alone:
 * docs/evidence/syzygy-fnry-7/newcomer-region-pin-moves.json. */
const STORED_RENDER_DIGESTS: Record<string, string> = {
  'appendix.html': 'b3edd66466813ec05788dd2fcc0029ea5264d8c65c0a38016332d480ef6f7eea',
  'clarifications.html': 'd6995db8187a9e89581e0490c957eb93e4db8af43a6d7e484972171764084492',
  'derived-structure.json': '575df5cd27800f0c7913fc171284e15481c96a22ff64aa3e7f60229a7e7234a7',
  'discovery.html': '25a6884ddea125caa18e056ab677dab9d198906cf9d7c3c2f6e5f1728b439e66',
  'dossier.json': 'b75b27b36b85c91443da3e0c43977ebae876b9d984f4062bbf84a4c6339e8fb8',
  'executions.html': '0f2db591e82e2dd6371804ce1f923100e83895372432fd64cfef87d3055c5923',
  'find-by-task.html': '27c13c5e70d3e4059f7436480bf13edd612a3a768bee8783d26d91201005e95e',
  'glossary.html': '6b8aeb6e1290dff581b738c0cfbe382f0f4a450af347b8b2e5c1a1e6000753c9',
  'index.html': '8ef7a917449f0340bc53eee16f53a1f27db728de731e3a4f7a05b0bf920ddb6c',
  'machine.json': '3f5e0d8c6e9da61360fa25c89c9ac129ca5b1d0fd742a4a4bb71e69e4719a391',
  'maps/ci.html': 'b68fb31597d16638ab9ea3f83219a1cd44dbe5068aa7409a0793e22230d4722d',
  'maps/directories.html': 'a81ce12d7c9ac55eec8d690093fa4546df2176b93f9995f0bb9529f29b0c8e91',
  'maps/infrastructure.html': '71c73c634abef5467e9ac86d4ce58ab19b7309da3b1958f7f824315c5717254b',
  'maps/units.html': '713c2bed7eb0143f9dc8f83a5736d0bc9c636fadb258797dee00517c318eac52',
  'name-index.html': 'b417ecfc5a9bfc8a6de11c9bcc8a38cb63d519fd8d21a08db4a3659cb5cbcb58',
  'poles/1.html': 'a35dac5b10aa4c2c7e8f353c65f4eeedd38c401b72a55e30ae69378c7cd3eae9',
  'reference/cliffs.html': 'f5c9e3e4e5a2347f54a5b3d577a5572c622e76899b949c574ce9aec4017375db',
  'reference/coverage.html': '55dd21a10b87e68de45ea84e46cc3b81319d443e409bbab4469a1482bef4e537',
  'reference/docs-and-code.html': '5647a5eb87024eb8a2e5a2ae79fd6377c7ce8edaf78a8d0ff69ea56e2fc197f7',
  'reference/rough-edges.html': 'a0a1faba74bef608422826b3776bfac42eba29ca2baf7112475fe90f6adc2522',
  'reference/salience.html': '87bc54843f7bec689505a10ceb5d973e9fe4d6e9b1b78920d5e58ca1466acc83',
  'reference/test-names.html': 'e001dce01877dc875fc40f32b3b04d4981f0d686336fe35cd919dcf81fec569a',
  'reference/timeline.html': 'c10dfce77be8eea88da456aef1073ab8a0ebb3d51c812c77c824fafc96969576',
  'review.html': '7e76c413332e90e37a83ca33506ac87495edd1482238010c95a9ddc87434cd4e',
  'size-report.html': '758fa656cd774cd96151f78c8bda3b39fd1554da5cc13453f027afdfe41d21e1',
  'size-report.json': 'f0dd012ac254d0b6d4e452d806a2d6899e53f5ae33a40d46459e41185d647900',
  'sources/47ccc4f358cf6c8cd3456048.html': 'f2ddca50a1f65e0c5ef5bbcdd4cee253d25ea03e704e502846c35bfa85b73cb1',
  'sources/ede433473f8a3ff95b5ab686.html': 'e88f6d514a9f895ff3ff5d226c883d53e9c999ea1b32dfcd8bff526a175850e4',
  'sources/index.html': '200b095546be68c675efc9731c90dea0033a69d8fcdf1b38a87e36f5efe601b2',
  'understanding.html': 'dffd86e510992231f160dbebc6fcbbe91acad75230cb5a6ab94747fbbdc5e318',
};

describe('the running example\'s premise: the render (version 2.71)', () => {
  it('renders a stored draft that passed check before this version, its premise citing ordinary source, where a new check refuses it', async () => {
    // A run whose draft passed check with `e1` citing README.md; its frozen draft and check record are then made what an earlier version
    // stored for the same draft with `e1` citing src/note.ts, which no finding before version 2.71 refused.
    const { run, result } = await checked(P, premiseDraft(['README.md']));
    if (!result.ok || result.report.outcome !== 'passed') throw new Error('fixture draft did not pass');
    const retainedBrief = path.join(run, 'brief.json');
    const briefRecord = JSON.parse(fs.readFileSync(retainedBrief, 'utf8')) as Record<string, unknown>;
    delete briefRecord['reviewReportLayout'];
    fs.writeFileSync(retainedBrief, JSON.stringify(briefRecord));
    const frozen = path.join(run, 'drafts', 'rev-0.json'), record = path.join(run, 'checks', 'rev-0.json');
    const before = fs.readFileSync(frozen, 'utf8');
    expect(before.split('"path": "README.md"').length - 1).toBeGreaterThan(0);
    const stored = JSON.parse(before) as Doc;
    stored['sections'][0]['paragraphs'][0]['citations'] = [{ id: 'c-e1-0', path: 'src/note.ts', startLine: 2, endLine: 2 }];
    const bytes = JSON.stringify(stored, null, 2);
    fs.writeFileSync(frozen, bytes);
    const check = JSON.parse(fs.readFileSync(record, 'utf8')) as Doc;
    check['draft']['sha256'] = createHash('sha256').update(bytes).digest('hex');
    fs.writeFileSync(record, JSON.stringify(check, null, 2));
    const out = await renderRun(run, { sources: sources(P.commit), now: () => LATER, probe: neverProbe, loadScreen: async () => SCREEN, renderer: renderLocalDossier });
    expect(out.ok ? 'rendered' : `${out.refusal.stage}: ${out.refusal.reason}`).toBe('rendered');
    if (!out.ok) return;
    // Compare the new render of this same stored draft with the independently captured full site above.
    const digests: Record<string, string> = {};
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full); else digests[path.relative(out.report.site, full)] = createHash('sha256').update(entry.name.endsWith('.html') ? withoutBasis(fs.readFileSync(full, 'utf8')) : entry.name === 'machine.json' ? withoutD11(fs.readFileSync(full, 'utf8')) : fs.readFileSync(full)).digest('hex');
      }
    };
    walk(out.report.site);
    const index = withoutBasis(fs.readFileSync(path.join(out.report.site, 'index.html'), 'utf8'));
    const legacyNotice = '<p>Pillars not accounted</p>';
    expect(index.split(legacyNotice)).toHaveLength(2);
    expect(createHash('sha256').update(index.replace(legacyNotice, '')).digest('hex')).toBe(STORED_RENDER_DIGESTS['index.html']);
    expect(digests).toEqual({
      ...STORED_RENDER_DIGESTS,
      'index.html': '3c36e104719f77b49863f55a5f863b4149ca5159bebd975ca98e3a3f780af122',
      'machine.json': 'f099b74ea54c92ee0a8421d74b049ccf66fd852d0f00ad4860698a70b2db9c29',
      'reference/docs-and-code.html': '23e95a0b40ea45100b764b73b8213eec09b674a4ba53ef1f86178b7b78b91ad3',
      'review.html': '816c67de090db83256587cac6943232243375612d0916751b9790ce1087775b7',
      // The size report measures the pages, which the D11 raw-read disclosure (syzygy-bvtl) and R24 S2/S3 docs-and-code reconciliation (syzygy-5dhm.120, syzygy-5dhm.121) lengthen.
      'size-report.html': '4f6aa7033d7eec86fa8e5d3157ad9ca183fec3b47a37893051895ff7fd9d9ea8',
      'size-report.json': '04c12c371411dc9ac0e411f6664656f4551b58a08fa49c370274f7e8e56b13c7',
    });
    // A new check of the same draft reports the premise.
    expect(await findingsOf(P, { ...stored, pinnedRevision: '' })).toEqual({ outcome: 'findings', findings: [PREMISE_FINDING] });
  });
});
