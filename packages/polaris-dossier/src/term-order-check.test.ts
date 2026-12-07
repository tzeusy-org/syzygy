import { declaredSubjectFixture, policyFixture } from './full-run.testkit.js';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { issueBrief } from './brief.js';
import { checkDraft, type CheckDeps, type CheckResult } from './check.js';
import { NO_PROVIDER_STATEMENTS, type GateSources, type GateState } from './gate-sources.js';
import { renderRun, type DossierRenderer, type RenderDeps } from './render.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, type RunSubject } from './run-record.js';
import { encodeRawReadDisclosure } from './raw-read-disclosure.js';
import { buildDossierScreen } from './screen.js';
import { termForms, usesIn } from './term-order.js';
import { GIT_ENV, tempDir } from '@syzygy/test-kit';

// The quotation scanner fails on one sentinel text while `failing` is set, so a check-level test sees the advice's computation fail, and
// the same draft bytes checked with it unset see it succeed.
const THROWS = 'SENTINEL-ADVICE-FAILS';
const failing = { on: false };
vi.mock('@syzygy/polaris-generation-core/live', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@syzygy/polaris-generation-core/live')>();
  return { ...actual, leadInQuotedRanges: (text: string, leadIn?: string) => {
    if (failing.on && text.includes(THROWS)) throw new Error('scanner failed');
    return actual.leadInQuotedRanges(text, leadIn);
  } };
});

// Term order (REQ-polaris-generation-034 version 2.78, schema v27, syzygy-3efd.52) through check and render, each scenario over a pinned
// tree built here with the git CLI. Every expected finding, member and text is a literal written from the requirement's text and the
// fixture, never imported from the modules under test, but for the differential against the render's linking, which compares the two
// readings of the same prose. The harness is glossary-terms-check.test.ts's.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V24 = 'polaris-dossier-local-draft-v24', V26 = 'polaris-dossier-local-draft-v26', V27 = 'polaris-dossier-local-draft-v27';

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
  const origin = tempDir('dossier-termorder-origin-');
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
const draftOf = (diagrams: Doc[], version = V27): Doc => ({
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
  const clone = path.join(tempDir('dossier-termorder-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-termorder-state-'), RUN_ID);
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
/** The whole report of a draft checked once. */
const reportOf = async (tree: Pinned, doc: Doc): Promise<{ run: string; report: Doc }> => {
  const { run, result } = await checked(tree, doc);
  if (!result.ok) throw new Error(`refused at ${result.refusal.stage}: ${result.refusal.reason}`);
  return { run, report: result.report as unknown as Doc };
};
/** A terminology item: Inferred, citing the readme, with `over`'s members. */
const item = (id: string, over: Doc = {}): Doc => ({ id, label: 'inferred', statement: 'A term the server uses.', scope: 'The server.', citations: [cite(`${id}-c`)], ...over });
const RULE = { id: 'term-order', version: 1 };
const para = (id: string, text: string, over: Doc = {}): Doc => ({ id, label: 'inferred', basis: 'source', text, citations: [cite(`c-${id}`, 2, 2)], quotations: [], children: [], ...over });
const produced = (id: string, paragraphs: Doc[]): Doc => ({ id, title: `Part ${id}`, paragraphs, disposition: { kind: 'produced', assetIds: [id] }, pageType: 'narrative' });
const AOF = (over: Doc = {}): Doc => item('aof', { term: 'append-only file', aliases: ['AOF'], introducedIn: 'p-store', ...over });
/** The scenario's draft of `version`: section `s1` with `p-start`, then section `s2` with `p-store`, no Poles, and `terminology`. */
const ordered = (start: string, terminology: Doc[] = [AOF()], version = V27): Doc => {
  const doc = draftOf([], version);
  doc['sections'] = [produced('s1', [para('p-start', start)]), produced('s2', [para('p-store', 'The append-only file logs each write.')])];
  doc['figurePlan'] = [...doc['figurePlan'], { home: { kind: 'section', target: 's2' }, omitted: 'The figures here are page text.' }];
  doc['understanding'] = { ...doc['understanding'], terminology };
  return doc;
};
const withoutIntroductions = (doc: Doc): Doc => ({ ...doc, understanding: { ...doc['understanding'],
  terminology: doc['understanding'].terminology.map(({ introducedIn: _gone, ...rest }: Doc) => rest) } });
const EARLY = { rule: RULE, state: 'derived', entries: 1, declared: 1, withheld: 0, notLinked: 0, unresolved: [], unresolvedNotListed: 0, unused: [], unusedNotListed: 0,
  early: [{ entry: 'aof', introducedIn: 'p-store', block: 'p-start', page: 'index.html', depth: 1, reason: 'before' }], earlyNotListed: 0 };

describe('term order: advice on check\'s report (version 2.78)', () => {
  it('advises a term used before the block that introduces it, on the report alone, and check is unchanged', async () => {
    const doc = ordered('Writes go to the AOF.');
    const { run, report } = await reportOf(A, doc);
    expect([report['outcome'], report['findings']]).toEqual(['passed', []]);
    expect(report['termOrderAdvice']).toEqual(EARLY);
    expect(Object.keys(report).at(-1)).toBe('termOrderAdvice');
    expect(fs.readFileSync(path.join(run, 'checks', 'rev-0.json'), 'utf8').includes('termOrderAdvice')).toBe(false);
    // The same draft without `introducedIn`: the same findings, outcome and exit code; the advice declares nothing.
    const without = await reportOf(A, withoutIntroductions(doc));
    expect([without.report['outcome'], without.report['findings']]).toEqual(['passed', []]);
    expect(without.report['termOrderAdvice']).toEqual({ ...EARLY, declared: 0, early: [] });
  });

  it('withholds an entry whose term a secret detector matches: the advice holds no part of it, and check is unchanged', async () => {
    const token = 'ghp_SENTINELstateLABEL0123456789abcdefAB';
    const doc = ordered(`Writes go to the ${token}.`, [AOF({ term: token, aliases: undefined })]);
    delete doc['understanding'].terminology[0].aliases;
    const { report } = await reportOf(A, doc);
    expect(report['outcome']).toBe('passed');
    expect(report['termOrderAdvice']).toEqual({ ...EARLY, withheld: 1, early: [] });
    expect(JSON.stringify(report['termOrderAdvice']).includes('SENTINEL')).toBe(false);
  });

  it('says an earlier draft cannot declare introductions; one carrying the member takes field-version, after term and aliases, in item order', async () => {
    const earlier = withoutIntroductions(ordered('Writes go to the AOF.', [AOF()], V26));
    const { report } = await reportOf(A, earlier);
    expect([report['outcome'], report['findings'], report['termOrderAdvice']]).toEqual(['passed', [], { rule: RULE, state: 'undeclared' }]);
    const declared = ordered('Writes go to the AOF.', [AOF(), item('io', { term: 'I/O', introducedIn: 'p-start' })], V26);
    expect(await findingsOf(A, declared)).toEqual({ outcome: 'findings', findings: [
      { kind: 'field-version', at: '$.understanding.terminology[0].introducedIn', detail: '`introducedIn` needs draft schema polaris-dossier-local-draft-v27' },
      { kind: 'field-version', at: '$.understanding.terminology[1].introducedIn', detail: '`introducedIn` needs draft schema polaris-dossier-local-draft-v27' },
    ] });
    // In a v24 draft the term's own field-version findings come first.
    const v24 = ordered('Writes go to the AOF.', [item('aof', { term: 'AOF', introducedIn: 'p-store' })], V24);
    expect(await findingsOf(A, v24)).toEqual({ outcome: 'findings', findings: [
      { kind: 'field-version', at: '$.understanding.terminology[0].term', detail: '`term` needs draft schema polaris-dossier-local-draft-v25' },
      { kind: 'field-version', at: '$.understanding.terminology[0].introducedIn', detail: '`introducedIn` needs draft schema polaris-dossier-local-draft-v27' },
    ] });
  });

  it('reports a member that is not a string as a schema finding at its path, and admits any string', async () => {
    const bad = ordered('Writes go to the AOF.', [AOF({ introducedIn: 7 })]);
    const result = await findingsOf(A, bad);
    expect(result.outcome).toBe('findings');
    expect(result.findings).toEqual([{ kind: 'schema', at: '$.understanding.terminology[0].introducedIn', detail: 'must be a string' }]);
    expect(await findingsOf(A, ordered('Writes go to the AOF.', [AOF({ introducedIn: 'no such block, with spaces' })]))).toEqual(PASSED);
  });

  it('is unknown where computing it fails, and the record, findings and outcome are those of the same draft bytes whose computation succeeds', async () => {
    const doc = ordered(`Writes go to the AOF. ${THROWS}`);
    failing.on = true;
    let failed: { run: string; report: Doc };
    try { failed = await reportOf(A, doc); } finally { failing.on = false; }
    const succeeded = await reportOf(A, doc);
    expect(failed.report['termOrderAdvice']).toEqual({ rule: RULE, state: 'unknown', reason: 'computation-failed' });
    expect(succeeded.report['termOrderAdvice']).toEqual(EARLY);
    expect([failed.report['outcome'], failed.report['findings']]).toEqual([succeeded.report['outcome'], succeeded.report['findings']]);
    const record = (run: string): string => fs.readFileSync(path.join(run, 'checks', 'rev-0.json'), 'utf8');
    expect(record(failed.run)).toBe(record(succeeded.run));
  });
});

describe('term order: no published byte carries the member (version 2.78)', () => {
  it('renders a v27 draft exactly as the same draft in schema v26 without the member, apart from bytes naming the schema or digest', async () => {
    const doc = ordered('Writes go to the AOF.');
    const earlier = { ...withoutIntroductions(doc), schemaVersion: V26 };
    const a = await rendered(A, doc), b = await rendered(A, earlier);
    expect([...a.files.keys()].sort()).toEqual([...b.files.keys()].sort());
    for (const [name, body] of a.files) expect(body.includes('introducedIn'), name).toBe(false);
    // No file of this site names the draft's schema or digest, so every byte is the same.
    const differ = [...a.files.keys()].filter((name) => a.files.get(name) !== b.files.get(name));
    expect(differ).toEqual([]);
  });
});

describe('term order: a use is a match the render makes (version 2.78, the 2.76 linking clauses)', () => {
  const links = (page: string): string[] => [...page.matchAll(/<a class="term" href="glossary\.html#term-glossary\/([^"]+)"/gu)].map((match) => match[1]!);
  it.each([
    ['escaped quotes, a code span, a longer form and punctuation',
      [item('aof', { term: 'append-only file', aliases: ['AOF'] }), item('file', { term: 'file' }), item('io', { term: 'I/O' }), item('cpp', { term: 'C++' })],
      'Before \'AOF and "AOF" comes the append-only file, then a file, the `I/O` field, then I/O and C++ and AOFs.', ['aof', 'file', 'io', 'cpp']],
    ['a generated form the first entry gives', [item('x', { term: 'AOF' }), item('y', { term: 'AOFs' })], 'The AOFs are kept.', ['x']],
    ['a capitalised and an upper-cased form', [item('rw', { term: 'rewrite' }), item('fs', { term: 'fsync' })], 'Rewrite first; FSYNC later.', ['rw', 'fs']],
    ['boundaries the render keeps', [item('io', { term: 'I/O' }), item('aof', { term: 'AOF' })], 'Paths like a/AOF, AOF.txt, AOF-x and x.AOF are none; AOF. is one.', ['aof']],
  ] as const)('links in the render exactly the entries the rule matches: %s', async (_name, terminology, prose, expected) => {
    const doc = ordered(prose, terminology as unknown as Doc[]);
    doc['sections'][1].paragraphs[0].text = 'Plain words close the tour.';
    const { files } = await rendered(A, doc);
    const rendered_ = links(files.get('index.html')!);
    expect(rendered_).toEqual(expected);
    const forms = termForms((terminology as unknown as Doc[]).map((entry, index) => ({ index, names: [entry['term'], ...(entry['aliases'] ?? [])] })));
    const ids = [...new Set(usesIn(prose, forms))].map((index) => (terminology as unknown as Doc[])[index]!['id']);
    expect(ids).toEqual(rendered_);
  });
});

describe('term order: the rule\'s entries are the render\'s links, through entry selection (version 2.78, R52-CODE note 5)', () => {
  const links = (page: string): string[] => [...page.matchAll(/<a class="term" href="glossary\.html#term-glossary\/([^"]+)"/gu)].map((match) => match[1]!);
  const token = 'ghp_SENTINELstateLABEL0123456789abcdefAB';
  let B: Pinned;
  beforeAll(() => { B = pinnedTree({ ...TREE_A, 'conf/token.txt': `${token}\n` }); });

  it('counts a use exactly where the render links one: a longer form, a held alias, an Unknown or withheld entry, a quotation, a table, a non-normative block', async () => {
    const unknown = { id: 'unk', label: 'unknown', reason: 'missing-evidence', term: 'snapshot', statement: 'A term.', scope: 'The server.', citations: [], introducedIn: 'p-end' };
    const terminology = [
      AOF({ introducedIn: 'p-end' }), item('file', { term: 'file', introducedIn: 'p-end' }),
      item('held', { term: 'Kestrel', aliases: [token], introducedIn: 'p-end' }), unknown,
      item('leak', { term: 'keystore', citations: [{ id: 'leak-c', path: 'conf/token.txt', startLine: 1, endLine: 1 }], introducedIn: 'p-end' }),
      item('srv', { term: 'small server', introducedIn: 'p-end' }), item('tablet', { term: 'tablet', introducedIn: 'p-end' }),
      item('aside', { term: 'aside', introducedIn: 'p-end' }), item('rdb', { term: 'RDB', introducedIn: 'p-end' }),
    ];
    // A paragraph form, which carries no children.
    const leaf = (id: string, text: string): Doc => { const { children: _none, ...rest } = para(id, text); return rest; };
    const doc = ordered('Writes go to the append-only file of Kestrel, the keystore and the snapshot.', terminology);
    const s1 = doc['sections'][0];
    s1.paragraphs.push(
      { ...para('p-quote', 'The project states: "Kestrel is a small server."'), citations: [cite('c-q', 1, 1)], quotations: ['c-q'] },
      { kind: 'table', id: 't1', caption: 'Parts', columns: ['Part'], rowHeaders: false, rows: [{ id: 'r1', cells: [leaf('p-cell', 'The tablet.')] }] },
      { id: 'p-nn', label: 'non-normative', text: 'An aside.', children: [leaf('k-rdb', 'The RDB snapshot.')] },
    );
    doc['sections'][1].paragraphs = [para('p-store', 'Plain words close the tour.'), para('p-end', 'Plain words end it.')];
    const { report } = await reportOf(B, doc);
    expect([report['outcome'], report['findings']]).toEqual(['passed', []]);
    const advice = report['termOrderAdvice'] as Doc;
    const { files } = await rendered(B, doc);
    const linked = links(files.get('index.html')!);
    expect(linked).toEqual(['aof', 'rdb']);
    expect([...new Set((advice['early'] as Doc[]).map((use) => use['entry']))].sort()).toEqual([...linked].sort());
    expect([advice['withheld'], advice['notLinked']]).toEqual([1, 2]);
    expect(advice['unused']).toEqual(['aof', 'file', 'srv', 'tablet', 'aside', 'rdb']);
  });
});
