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
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { quotationMatches } from '@syzygy/polaris-explanation';
import { checkerGit } from './fixtures.testkit.js';
import { page, readHtml, readText, runWithCandidate, textUnder, walk, type PublishedRun } from './publication-fixtures.testkit.js';

const SUBJECT = {
  first: {
    'docs/promise.md': '# Promise\nThe tool starts in one command\nand needs no setup.\n\nIt keeps no state between runs.\n',
    'src/run.py': 'import sys\nprint(sys.argv[1])\n',
    'private/notes.txt': 'notes the policy withholds\n',
  },
  later: {
    'docs/promise.md': '# Promise, rewritten\nEverything changed.\n',
    'src/run.py': 'print("later")\n',
  },
  withhold: ['private/notes.txt'],
};

/** Each reference as the page writes it, with the quotation it claims or null. */
const REFERENCES: readonly (readonly [string, string | null])[] = [
  ['src/run.py#L1-L2', null],
  ['src/missing.py#L1', null],
  ['private/notes.txt#L1', null],
  ['src/run.py#L2-L9', null],
  ['docs/promise.md#L5', 'It keeps some state between runs.'],
  ['docs/promise.md#L2-L3', 'The tool starts in\n   one command and needs no setup.'],
];

const REFS = page('References', [
  '<main>',
  '<h1 data-pex-framing="">Six references</h1>',
  ...REFERENCES.map(([reference, quotation], index) => (quotation === null
    ? `<p data-pex-kind="implementation" data-pex-ref="${reference}">Statement ${index + 1}.</p>`
    : `<p data-pex-kind="declares">Statement ${index + 1}: <q data-pex-ref="${reference}" data-pex-quote="">${quotation}</q></p>`)),
  '</main>',
].join('\n'));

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

  it('matches an elided quotation part by part, in order, and nothing that differs by more than whitespace', () => {
    const lines = 'The tool starts in one command\nand needs no setup.';
    expect(quotationMatches('The tool starts [\u2026] no setup.', lines)).toBe(true);
    expect(quotationMatches('[\u2026] one command [\u2026]', lines)).toBe(true);
    expect(quotationMatches('no setup. [\u2026] The tool starts', lines)).toBe(false);
    expect(quotationMatches('tool starts [\u2026] no setup.', lines)).toBe(false);
    expect(quotationMatches('The tool starts [\u2026] no setup', lines)).toBe(false);
    expect(quotationMatches('the tool starts in one command and needs no setup.', lines)).toBe(false);
    expect(quotationMatches('  The tool starts in one\tcommand and needs no setup.  ', lines)).toBe(true);
  });
});
