// PEX-REQ-020 — Every evidence reference resolves at the pinned commit, and every quotation matches. A checker publishes a
// fixture candidate with six references: one good, one to a path absent at the pinned commit, one to an excluded file, one past
// the end of a file, one whose quotation differs by a word, and one whose quotation differs only in line wrapping.
//
// Oracle: for each reference the checker computes resolution and quotation equality, by the specification's rule, from
// `git show` at the pinned commit and the run's exclusion list; the recorded results equal the checker's, six of six, and the
// excluded one carries `excluded-content`. The good reference's route shows the lines git returns for that range. The expected
// results are also written here as literals (AC-2), and neither comes from the capability's resolver.
//
// The subject's later commit rewrites every cited file, and the clone's working tree is at that later commit, so a resolver that
// read the working tree or HEAD instead of the pinned commit would see other lines.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { WITHHELD_LINE_MARKER } from '@syzygy/polaris-explanation';
import { checkerGit, filesUnder, makeRepository, readJson, runExplain, writeDeclaration } from './fixtures.testkit.js';
import { REFERENCES, REFS, SUBJECT } from './evidence-fixtures.testkit.js';
import { page, readHtml, readText, runWithCandidate, textUnder, walk, writePublishingRecipe, writeStandIn, type PublishedRun } from './publication-fixtures.testkit.js';
import { PLANTED_ASSIGNMENT, SYNTHETIC_STEM, declaredDependencies } from './sessions.testkit.js';

const squeeze = (text: string): string => text.replace(/\s+/gu, ' ').trim();

/** The checker's resolution of one reference, from git at `commit` and the run's exclusion list. */
function checkerResolution(subject: string, commit: string, excluded: ReadonlySet<string>, reference: string, quotation: string | null): string {
  const [path, range] = reference.split('#') as [string, string];
  const [start, end] = range.replace(/L/gu, '').split('-').map(Number) as [number, number | undefined];
  if (excluded.has(path)) return 'fails excluded-content';
  const listed = checkerGit(subject, 'ls-tree', '-r', '--name-only', commit, '--', path);
  if (listed !== path) return 'fails path-absent';
  const lines = checkerGit(subject, 'show', `${commit}:${path}`).split('\n');
  const last = end ?? start;
  if (last > lines.length) return 'fails range-absent';
  if (quotation !== null && squeeze(quotation) !== squeeze(lines.slice(start - 1, last).join('\n'))) return 'fails quotation-mismatch';
  return 'resolves';
}

describe('PEX-REQ-020: every evidence reference resolves at the pinned commit, and every quotation matches', () => {
  let run: PublishedRun;
  let commit: string;
  let references: Record<string, unknown>[];
  beforeAll(async () => {
    run = await runWithCandidate({ 'refs.html': REFS }, { subject: SUBJECT });
    commit = (run.record['subject'] as { commit: string }).commit;
    references = ((run.record['candidates'] as Record<string, unknown>[])[0]!['evidenceReferences']) as Record<string, unknown>[];
  });

  it('excludes a whole NUL file even when the stand-in admits it and the cited line has no NUL (x0j4.47)', async () => {
    const subject = { first: { 'a.txt': 'PEX_NUL_MARKER\nline two\u0000' }, later: { 'a.txt': 'later' }, withhold: [] };
    const checked = await runWithCandidate({
      'claim.html': page('Claim', '<p data-pex-kind="declares" data-pex-ref="a.txt#L1">Claim.</p>'),
    }, { subject });
    expect(checked.record['admitted']).toEqual([]);
    expect(checked.record['excluded']).toMatchObject([{ path: 'a.txt', class: 'unclassifiable-excluded' }]);
    expect(checked.record['candidates']).toMatchObject([{ evidenceReferences: [{ result: 'fails', reason: 'excluded-content' }] }]);
    expect(readText(join(checked.site, 'evidence.html'))).not.toContain('PEX_NUL_MARKER');
  });

  it('folds NBSP, BOM and line separator and re-screens even a range the source stand-in admitted', async () => {
    const subject = { first: { 'doc.txt': `First second third fourth\n${PLANTED_ASSIGNMENT}\n` }, later: { 'doc.txt': 'later' }, withhold: [] };
    const checked = await runWithCandidate({
      'claim.html': page('Claim', [
        '<p data-pex-kind="declares"><q data-pex-ref="doc.txt#L1" data-pex-quote="">First\u00a0second\ufeffthird\u2028fourth</q></p>',
        '<p data-pex-kind="declares" data-pex-ref="doc.txt#L2">Second line.</p>',
      ].join('\n')),
    }, { subject });
    expect(checked.record['admitted']).toMatchObject([{ path: 'doc.txt' }]);
    expect(checked.record['excluded']).toEqual([]);
    expect(checked.record['candidates']).toMatchObject([{ evidenceReferences: [
      { reference: 'doc.txt#L1', result: 'resolves' },
      { reference: 'doc.txt#L2', result: 'fails', reason: 'excluded-content' },
    ] }]);
    const evidence = readText(join(checked.site, 'evidence.html'));
    expect(evidence).toContain('First second third fourth');
    expect(evidence).not.toContain(SYNTHETIC_STEM);
  });

  it('pins the first commit, not the one the clone has checked out', () => {
    expect(run.result.status).toBe(0);
    expect(commit).toBe(checkerGit(run.subject, 'rev-parse', 'HEAD~1'));
    expect(commit).not.toBe(checkerGit(run.subject, 'rev-parse', 'HEAD'));
  });

  it('records each of the six references as the checker resolves it from git at the pinned commit, six of six', () => {
    const excluded = new Set((run.record['excluded'] as { path: string }[]).map((file) => file.path));
    expect([...excluded]).toEqual(['private/notes.txt']);
    const recorded = references.map((ref) => (ref['result'] === 'resolves' ? 'resolves' : `fails ${String(ref['reason'])}`));
    const checker = REFERENCES.map(([reference, quotation]) => checkerResolution(run.subject, commit, excluded, reference, quotation));
    expect(recorded).toEqual(checker);
    expect(recorded).toEqual([
      'resolves',
      'fails path-absent',
      'fails excluded-content',
      'fails range-absent',
      'fails quotation-mismatch',
      'resolves',
    ]);
    expect(references.map((ref) => ref['reference'])).toEqual(REFERENCES.map(([reference]) => reference));
  });

  it('records a reason with every failing reference, and a failed check naming it', () => {
    for (const ref of references.filter((entry) => entry['result'] === 'fails')) expect(typeof ref['reason']).toBe('string');
    const failed = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'reference' && check['result'] === 'failed');
    expect(failed.map((check) => [check['subject'], check['detail']])).toEqual([
      ['evidence.html#pex-ref-2', 'path-absent: src/missing.py is not a path at the pinned commit'],
      ['evidence.html#pex-ref-3', 'excluded-content: private/notes.txt was excluded from the admitted source'],
      ['evidence.html#pex-ref-4', 'range-absent: src/run.py has 2 lines, and the reference names line 9'],
      ['evidence.html#pex-ref-5', 'quotation-mismatch: the quotation differs from the cited lines by more than whitespace'],
    ]);
  });

  it('shows at each resolving reference\'s route the path, the pinned commit, the lines and the text git returns for them', () => {
    const evidence = readHtml(readText(join(run.site, 'evidence.html')));
    const entry = (id: string) => [...walk(evidence)].find((element) => element.attributes['id'] === id)!;
    // The preformatted text as the file holds it, line breaks kept (`textUnder` folds whitespace).
    const cited = (id: string): string => [...walk(entry(id))].find((element) => element.tag === 'pre')!.children.filter((child) => typeof child === 'string').join('');
    expect(textUnder(entry('pex-ref-1'))).toContain(`src/run.py, lines 1 to 2 at the pinned commit ${commit}`);
    expect(cited('pex-ref-1')).toBe(checkerGit(run.subject, 'show', `${commit}:src/run.py`).split('\n').slice(0, 2).join('\n'));
    expect(cited('pex-ref-1')).toBe('import sys\nprint(sys.argv[1])');
    expect(textUnder(entry('pex-ref-6'))).toContain(`docs/promise.md, lines 2 to 3 at the pinned commit ${commit}`);
    expect(cited('pex-ref-6')).toBe('The tool starts in one command\nand needs no setup.');
    // A failing reference's route shows no cited text, and says why it fails.
    expect([...walk(entry('pex-ref-3'))].some((element) => element.tag === 'pre')).toBe(false);
    expect(textUnder(entry('pex-ref-3'))).toContain('excluded-content');
  });
});

describe('PEX-REQ-020: citations into a redacted-span source file (0.2.13)', () => {
  it('resolves non-withheld lines with withheld-line count disclosed, and fails any citation overlapping a withheld or guard line with excluded-content', async () => {
    const scratch = tempDir('pex-020-redacted-');
    const subject = join(scratch, 'subject');
    const guardBefore = 'PEX_GUARD_BEFORE_020_a1c3';
    const guardAfter = 'PEX_GUARD_AFTER_020_b2d4';
    const rawPy = [
      'def safe_start():',
      `# ${guardBefore}`,
      PLANTED_ASSIGNMENT,
      `# ${guardAfter}`,
      'def safe_end():',
      '    return 42',
    ].join('\n') + '\n';
    makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/auth.py': rawPy });

    const authoredPage = page('Auth overview', [
      '<main>',
      '<h1 data-pex-framing="">Auth overview</h1>',
      '<p data-pex-kind="implementation">Starts cleanly: <q data-pex-ref="src/auth.py#L1" data-pex-quote="">def safe_start():</q></p>',
      '<p data-pex-kind="implementation">Ends cleanly: <q data-pex-ref="src/auth.py#L5-L6" data-pex-quote="">def safe_end(): return 42</q></p>',
      `<p data-pex-kind="implementation">Guard before: <q data-pex-ref="src/auth.py#L2" data-pex-quote="">${WITHHELD_LINE_MARKER}</q></p>`,
      '<p data-pex-kind="implementation" data-pex-ref="src/auth.py#L3">Matched line.</p>',
      '<p data-pex-kind="implementation" data-pex-ref="src/auth.py#L4">Guard after.</p>',
      '<p data-pex-kind="implementation" data-pex-ref="src/auth.py#L1-L5">Range crossing withheld lines.</p>',
      '</main>',
    ].join('\n'));
    const out = join(scratch, 'out');
    const recipe = writePublishingRecipe(scratch, true);
    const standIn = writeStandIn(scratch, { 'index.html': authoredPage });
    const args = [
      '--repo', subject, '--commit', 'HEAD', '--out', out,
      '--declaration', writeDeclaration(scratch), '--budget', '1000',
      '--recipe', recipe, '--stand-in', standIn,
    ];
    const result = await runExplain(args, declaredDependencies());
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    const candidate = (record['candidates'] as Record<string, unknown>[])[0]!;
    const refs = candidate['evidenceReferences'] as { reference: string; result: string; reason?: string }[];
    expect(refs.map((ref) => [ref.reference, ref.result, ref.reason ?? null])).toEqual([
      ['src/auth.py#L1', 'resolves', null],
      ['src/auth.py#L5-L6', 'resolves', null],
      ['src/auth.py#L2', 'fails', 'excluded-content'],
      ['src/auth.py#L3', 'fails', 'excluded-content'],
      ['src/auth.py#L4', 'fails', 'excluded-content'],
      ['src/auth.py#L1-L5', 'fails', 'excluded-content'],
    ]);
    const checks = record['checks'] as { check: string; result: string }[];
    expect(checks.filter((check) => check.check === 'shell-constructs' && check.result !== 'passed')).toEqual([]);

    const evidenceText = readText(join(out, 'site', 'evidence.html'));
    const evidence = readHtml(evidenceText);
    const entry = (id: string) => [...walk(evidence)].find((element) => element.attributes['id'] === id)!;
    const cited = (id: string): string => [...walk(entry(id))].find((element) => element.tag === 'pre')!.children.filter((child) => typeof child === 'string').join('');
    expect(cited('pex-ref-1')).toBe('def safe_start():');
    expect(textUnder(entry('pex-ref-1'))).toContain('Note: this file has 3 lines withheld by secret screening (outside this cited range).');
    expect(cited('pex-ref-2')).toBe('def safe_end():\n    return 42');
    expect(textUnder(entry('pex-ref-2'))).toContain('Note: this file has 3 lines withheld by secret screening (outside this cited range).');
    for (const id of ['pex-ref-3', 'pex-ref-4', 'pex-ref-5', 'pex-ref-6']) {
      expect([...walk(entry(id))].some((element) => element.tag === 'pre'), id).toBe(false);
      expect(textUnder(entry(id)), id).toContain('excluded-content');
    }
    expect(evidenceText).not.toContain(WITHHELD_LINE_MARKER);
    for (const needle of [SYNTHETIC_STEM, guardBefore, guardAfter]) {
      expect(filesUnder(out).filter((file) => readFileSync(join(out, file), 'utf8').includes(needle)), needle).toEqual([]);
    }
  });
});
