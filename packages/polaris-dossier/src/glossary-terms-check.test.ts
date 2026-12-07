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
import { GIT_ENV, tempDir } from '@syzygy/test-kit';

// The quotation scanner fails on one sentinel text, so a check-level test sees glossaryAdvice's computation fail (R-EA8 code review note 6).
// Only glossary-terms.ts calls `leadInQuotedRanges`; every other reader of quotations is unaffected.
const THROWS = 'SENTINEL-ADVICE-FAILS';
vi.mock('@syzygy/polaris-generation-core/live', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@syzygy/polaris-generation-core/live')>();
  return { ...actual, leadInQuotedRanges: (text: string, leadIn?: string) => {
    if (text.includes(THROWS)) throw new Error('scanner failed');
    return actual.leadInQuotedRanges(text, leadIn);
  } };
});

// Glossary terms (REQ-polaris-generation-034 version 2.76, schema v25, syzygy-ea4w.8) through check and render, each scenario over a pinned
// tree built here with the git CLI. Every expected finding, member and text is a literal written from the requirement's text and the
// fixture, never imported from the modules under test. The harness is state-figures.test.ts's.

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RENDERER_MODULE = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0);
const LATER = NOW + 60_000;
const RUN_ID = `run-${'e'.repeat(32)}`;
const V23 = 'polaris-dossier-local-draft-v23', V25 = 'polaris-dossier-local-draft-v25';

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
  const origin = tempDir('dossier-glossterm-origin-');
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
const draftOf = (diagrams: Doc[], version = V25): Doc => ({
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
  const clone = path.join(tempDir('dossier-glossterm-clone-'), 'kestrel');
  execFileSync('git', ['clone', '-q', '--no-hardlinks', tree.origin, clone], { env: GIT_ENV });
  const run = path.join(tempDir('dossier-glossterm-state-'), RUN_ID);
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
/** The fixture draft of `version` with `terminology` as its glossary and `prose` as its one Inferred paragraph's text (the fixture's
 * introduction is non-normative, which links no term). */
const glossed = (terminology: Doc[], version = V25, prose?: string): Doc => {
  const doc = draftOf([], version);
  // v25 is a v24 draft in every other respect (version 2.74): its one section takes a page type, `narrative`, which owes no view.
  if (version === V25) doc['sections'][0].pageType = 'narrative';
  doc['understanding'] = { ...doc['understanding'], terminology };
  if (prose !== undefined) doc['sections'][0].paragraphs[0].text = prose;
  return doc;
};
const RULE = { id: 'glossary-coverage', version: 1 };
const termLinks = (page: string): string[] => [...page.matchAll(/<a class="term" href="glossary\.html#term-glossary\/([^"]+)" aria-label="([^"]+)">([^<]+)<span/gu)]
  .map((match) => `${match[3]} -> ${match[1]}`);

describe('glossary terms: a v25 entry is shown by its term (version 2.76)', () => {
  it('passes check, titles each entry by its term with its aliases, and links the term and alias, never the id', async () => {
    const doc = glossed([item('u-aof', { term: 'append-only file', aliases: ['AOF'] }), item('u-io', { term: 'I/O' })], V25,
      'The AOF records every write, and I/O is batched; u-aof is a handle.');
    expect(await findingsOf(A, doc)).toEqual(PASSED);
    const { files, machine } = await rendered(A, doc);
    const glossary = files.get('glossary.html')!;
    expect(glossary).toContain('<dt id="term-glossary/u-aof"><dfn>append-only file</dfn> <span class="term-aliases">(also AOF)</span></dt>');
    expect(glossary).toContain('<dt id="term-glossary/u-io"><dfn>I/O</dfn></dt>');
    expect(termLinks(files.get('index.html')!)).toEqual(['AOF -> u-aof', 'I/O -> u-io']);
    const names = (machine['nameIndex'] as { names: { kind: string; name: string }[] }).names;
    expect(names.filter((entry) => entry.kind === 'term').map((entry) => entry.name)).toEqual(['append-only file', 'I/O']);
    expect(files.get('name-index.html')!).toContain('<span class="index-name">append-only file</span>');
    // No page's visible text holds a handle but where the draft's own prose writes it, the overview's paragraph.
    for (const [name, body] of files) {
      if (!name.endsWith('.html')) continue;
      const shown = body.replace(/<(script|style)\b[\s\S]*?<\/\1>/gu, ' ').replace(/<[^>]+>/gu, ' ');
      expect(shown.includes('u-io'), name).toBe(false);
      if (name !== 'index.html') expect(shown.includes('u-aof'), name).toBe(false);
    }
  });

  it('escapes the term and each alias in the dfn, the aliases\' span and a link', async () => {
    const doc = glossed([item('rd', { term: 'R&D', aliases: ['<R&D>'] })], V25, 'Spend on R&D grows.');
    const { files } = await rendered(A, doc);
    expect(files.get('glossary.html')!).toContain('<dt id="term-glossary/rd"><dfn>R&amp;D</dfn> <span class="term-aliases">(also &lt;R&amp;D&gt;)</span></dt>');
    expect(files.get('index.html')!).toContain('<a class="term" href="glossary.html#term-glossary/rd" aria-label="R&amp;D, glossary entry">R&amp;D<span');
    for (const [name, body] of files) expect(body.includes('<R&D>'), name).toBe(false);
  });
});

describe('glossary terms: a secret-shaped term or alias is withheld (version 2.76, SEC-5)', () => {
  const token = 'ghp_SENTINELstateLABEL0123456789abcdefAB';
  for (const [where, over] of [['term', { term: token }], ['alias', { term: 'AOF', aliases: ['append-only file', `x${token}`] }]] as const) {
    it(`withholds the whole entry where a secret detector matches its ${where}: no output holds the value, and check is unchanged`, async () => {
      const doc = glossed([item('aof', over), item('io', { term: 'I/O' })], V25, 'The AOF, the append-only file and I/O.');
      expect(await findingsOf(A, doc)).toEqual(PASSED);
      const { files, machine } = await rendered(A, doc);
      for (const [name, body] of files) expect(body.includes(token), name).toBe(false);
      expect(JSON.stringify(machine).includes(token)).toBe(false);
      const glossary = files.get('glossary.html')!;
      expect([...glossary.matchAll(/<dt id="([^"]+)">/gu)].map((match) => match[1])).toEqual(['term-glossary/io']);
      expect(files.get('how-this-dossier-was-made.html')!).toContain('[withheld: a secret detector matches this text]');
      // The withheld entry gives no link form: neither its term nor its other alias links.
      expect(termLinks(files.get('index.html')!)).toEqual(['I/O -> io']);
      const names = (machine['nameIndex'] as { names: { kind: string; name: string }[] }).names;
      expect(names.filter((entry) => entry.kind === 'term').map((entry) => entry.name)).toEqual(['I/O']);
    });
  }
});

describe('glossary terms: a term screening cannot decide is withheld (version 2.76, fail closed)', () => {
  it('withholds the entry whose term the screen throws on, and keeps the others', async () => {
    const undecided = 'Undecided Term';
    if (!SCREEN.ok) throw new Error('fixture screen refused');
    const base = SCREEN.screen;
    const throwing = { ...SCREEN, screen: { ...base, screenBody: (body: string, repositoryPath?: string) => {
      if (body === undecided) throw new Error('screen failed');
      return base.screenBody(body, repositoryPath);
    } } };
    const doc = glossed([item('u', { term: undecided }), item('io', { term: 'I/O' })], V25, 'I/O waits.');
    const { files } = await rendered(A, doc, { loadScreen: async () => throwing });
    expect([...files.get('glossary.html')!.matchAll(/<dt id="([^"]+)">/gu)].map((match) => match[1])).toEqual(['term-glossary/io']);
    for (const [name, body] of files) expect(body.includes(undecided), name).toBe(false);
  });
});

describe('glossary terms: check\'s findings (version 2.76)', () => {
  it('refuses a statement that declares a second term, naming the first span that is neither the term nor an alias', async () => {
    const doc = glossed([item('aof', { term: 'AOF', aliases: ['append-only file'], statement: 'The **AOF**, or **append-only file**, logs writes; a **fsync policy** decides when.' })]);
    expect(await findingsOf(A, doc)).toEqual({ outcome: 'findings', findings: [{ kind: 'glossary-term', at: '$.understanding.terminology[0].statement',
      detail: 'the term "AOF": its statement declares a second term "fsync policy"; give each term its own entry, or list another spelling of the same term in `aliases`' }] });
    const scoped = glossed([item('aof', { term: 'AOF', aliases: ['append-only file'], statement: 'The **AOF**, or **Append-Only File**, logs writes.', scope: 'Applies to the **WAL**.' })]);
    expect(await findingsOf(A, scoped)).toEqual({ outcome: 'findings', findings: [{ kind: 'glossary-term', at: '$.understanding.terminology[0].scope',
      detail: 'the term "AOF": its scope declares a second term "WAL"; give each term its own entry, or list another spelling of the same term in `aliases`' }] });
  });

  it('refuses a term another entry holds, and an alias that repeats its own item\'s term, naming the entry', async () => {
    const doc = glossed([item('aof', { term: 'AOF' }), item('log', { term: 'Append-only file', aliases: ['aof'] })]);
    expect(await findingsOf(A, doc)).toEqual({ outcome: 'findings', findings: [{ kind: 'glossary-term', at: '$.understanding.terminology[1].aliases[0]',
      detail: 'the term "Append-only file": "aof" is already a term of the entry `aof`' }] });
    const own = glossed([item('aof', { term: 'AOF', aliases: ['aof'] })]);
    expect(await findingsOf(A, own)).toEqual({ outcome: 'findings', findings: [{ kind: 'glossary-term', at: '$.understanding.terminology[0].aliases[0]',
      detail: 'the term "AOF": "aof" is already a term of the entry `aof`' }] });
  });

  it('reports `term` and `aliases` in a v23 draft as field-version findings, in place of schema findings', async () => {
    const doc = glossed([item('aof', { term: 'AOF', aliases: ['append-only file'] })], V23);
    expect(await findingsOf(A, doc)).toEqual({ outcome: 'findings', findings: [
      { kind: 'field-version', at: '$.understanding.terminology[0].term', detail: '`term` needs draft schema polaris-dossier-local-draft-v25' },
      { kind: 'field-version', at: '$.understanding.terminology[0].aliases', detail: '`aliases` needs draft schema polaris-dossier-local-draft-v25' },
    ] });
  });

  it('refuses a v25 item without a term, and a term holding a bidi control, as schema findings at its term', async () => {
    const missing = (await findingsOf(A, glossed([item('aof')]))).findings.filter((finding) => finding.at.startsWith('$.understanding.terminology'));
    expect(missing).toEqual([{ kind: 'schema', at: '$.understanding.terminology[0].term', detail: 'is required' }]);
    const bidi = (await findingsOf(A, glossed([item('aof', { term: 'A\u202eOF' })]))).findings.filter((finding) => finding.at.startsWith('$.understanding.terminology'));
    expect(bidi.map(({ kind, at }) => `${kind} ${at}`)).toEqual(['schema $.understanding.terminology[0].term']);
  });
});

describe('glossary terms: a stored draft and check\'s advice (version 2.76)', () => {
  it('checks and renders a stored v23 draft as before, titled from its ids, and tells the author on the report alone', async () => {
    const doc = glossed([item('append-only_file'), item('AOF')], V23);
    const { run, report } = await reportOf(A, doc);
    expect([report['outcome'], report['findings']]).toEqual(['passed', []]);
    expect(report['glossaryAdvice']).toEqual({ rule: RULE, state: 'termless', entries: 2 });
    // Version 2.78's term-order advice follows it, the report's last member.
    expect(Object.keys(report).slice(-2)).toEqual(['glossaryAdvice', 'termOrderAdvice']);
    expect(fs.readFileSync(path.join(run, 'checks', 'rev-0.json'), 'utf8').includes('glossaryAdvice')).toBe(false);
    const { files } = await rendered(A, doc);
    expect([...files.get('glossary.html')!.matchAll(/<dt id="[^"]+">.*?<\/dt>/gu)].map((match) => match[0])).toEqual([
      '<dt id="term-glossary/append-only_file"><dfn>append-only file</dfn></dt>', '<dt id="term-glossary/AOF"><dfn>AOF</dfn></dt>']);
    expect((await reportOf(A, glossed([], V23))).report['glossaryAdvice']).toEqual({ rule: RULE, state: 'empty' });
  });

  it('reports an Unknown advice where its computation fails, its findings, outcome and record unchanged', async () => {
    const plain = await reportOf(A, glossed([item('aof', { term: 'AOF' })], V25, 'Plain words.'));
    const failing = await reportOf(A, glossed([item('aof', { term: 'AOF' })], V25, `Plain words. ${THROWS}`));
    expect(failing.report['glossaryAdvice']).toEqual({ rule: RULE, state: 'unknown', reason: 'computation-failed' });
    expect([failing.report['outcome'], failing.report['findings']]).toEqual([plain.report['outcome'], plain.report['findings']]);
    expect([failing.report['outcome'], failing.report['findings']]).toEqual(['passed', []]);
    expect(fs.readFileSync(path.join(failing.run, 'checks', 'rev-0.json'), 'utf8').includes('glossaryAdvice')).toBe(false);
  });

  it('advises on a v25 draft\'s frequent undefined names, withholding a secret-shaped one before the list is cut, and changes no finding', async () => {
    const token = 'ghp_SENTINELstateLABEL0123456789abcdefAB';
    const names = Array.from({ length: 21 }, (_, k) => `name_${String(k).padStart(2, '0')}`);
    const uses = [...names, token].map((name) => `\`${name}\``).join(', ');
    const doc = glossed([item('aof', { term: 'AOF' })], V25, `It uses ${uses}. Again ${uses}. Once more ${uses}.`);
    const { report } = await reportOf(A, doc);
    expect([report['outcome'], report['findings']]).toEqual(['passed', []]);
    const advice = report['glossaryAdvice'] as Doc;
    expect({ ...advice, undefinedTerms: undefined }).toEqual({ rule: RULE, state: 'derived', entries: 1, contentPages: 1, floor: 2, belowFloor: true,
      undefinedTerms: undefined, undefinedNotListed: 1, undefinedWithheld: 1 });
    expect(advice['undefinedTerms']).toEqual(names.slice(0, 20).map((name) => ({ name, kind: 'code', uses: 3 })));
    expect(JSON.stringify(report)).not.toContain(token);
  });
});
