// PEX-REQ-033 — Kinds of statement stay distinguishable, and missing evidence renders Unknown. A checker publishes a fixture
// candidate holding one block of each kind, one framing block, one block with no kind and no framing mark, one inference block
// with no reference, a marked disagreement pair, and a marked disagreement with one side missing.
//
// Oracle: with styles removed (the checker reads the HTML and no stylesheet), the checker's parser recovers the five kinds and
// the framing mark, in the page's structure and in the words the shell writes at each kind block's start; the block with
// neither, the unreferenced inference and the one-sided disagreement are each recorded as a failed check and marked in place;
// both sides of the complete pair show the disagreement; every page holds the authorship statement with the recipe identity
// and, for a stand-in, the provider as Unknown with its reason, never the provider the declaration names (`fixture-provider`)
// (#1205 review N4); no kind label in the site reads *observed*. The denominator is the fixture's blocks and the site's pages.
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { page, readHtml, readText, runWithCandidate, textUnder, walk, withoutShell, type CheckerElement, type PublishedRun } from './publication-fixtures.testkit.js';

const SUBJECT = {
  first: {
    'README.md': 'A server for one thing.\nIt retries on failure.\n',
    'src/app.py': 'while True:\n    attempt_once()\n',
    'CHANGELOG.md': '1.0: first release\n',
  },
  later: { 'README.md': 'Rewritten.\n' },
  withhold: [],
};

const KINDS = page('Kinds', [
  '<main>',
  '<h1 data-pex-framing="">Kinds</h1>',
  '<p data-pex-kind="declares" data-pex-ref="README.md#L1">It declares a purpose.</p>',
  '<p data-pex-kind="implementation" data-pex-ref="src/app.py#L1">It holds a loop.</p>',
  '<p data-pex-kind="work" data-pex-ref="CHANGELOG.md#L1">Its record shows a release.</p>',
  '<p data-pex-kind="inference" data-pex-ref="src/app.py#L1-L2">It is probably a server.</p>',
  '<p data-pex-kind="unknown">Who runs it is Unknown: <span data-pex-reason="">no admitted file names an operator</span>.</p>',
  '<p>A block with neither mark.</p>',
  '<p data-pex-kind="inference">An inference resting on nothing.</p>',
  '<p id="said" data-pex-kind="declares" data-pex-ref="README.md#L2" data-pex-disagrees="done">It promises retries.</p>',
  '<p id="done" data-pex-kind="implementation" data-pex-ref="src/app.py#L2" data-pex-disagrees="said">It makes one attempt.</p>',
  '<p id="lonely" data-pex-kind="declares" data-pex-ref="README.md#L2" data-pex-disagrees="absent">It promises a cache.</p>',
  '</main>',
].join('\n'));

/** The checker's words for each kind label the shell writes; none of them reads "observed". */
const LABELS: Readonly<Record<string, string>> = {
  declares: '[what the subject declares]',
  implementation: '[what the implementation holds]',
  work: '[what the work record shows]',
  inference: '[the author\'s inference]',
  unknown: '[Unknown]',
};

function htmlFiles(site: string): string[] {
  const found: string[] = [];
  const visit = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const full = join(directory, name);
      if (statSync(full).isDirectory()) visit(full);
      else if (name.endsWith('.html')) found.push(relative(site, full).split(sep).join('/'));
    }
  };
  visit(site);
  return found;
}

const shellMarks = (block: CheckerElement, name: string): CheckerElement[] =>
  [...walk(block)].filter((element) => element.attributes['data-pex-shell'] === name);

describe('PEX-REQ-033: kinds of statement stay distinguishable, and missing evidence renders Unknown', () => {
  let run: PublishedRun;
  let blocks: CheckerElement[];
  beforeAll(async () => {
    run = await runWithCandidate({ 'kinds.html': KINDS }, { subject: SUBJECT });
    const main = [...walk(readHtml(readText(join(run.site, 'pages', 'kinds.html'))))].find((element) => element.tag === 'main')!;
    blocks = main.children.filter((child): child is CheckerElement => typeof child !== 'string');
  });

  it('recovers each block\'s kind or framing mark from the page\'s structure, and each kind from the shell\'s words', () => {
    expect(blocks.length).toBe(11);
    const recovered = blocks.map((block) => block.attributes['data-pex-kind'] ?? (block.attributes['data-pex-framing'] !== undefined ? 'framing' : 'none'));
    expect(recovered).toEqual(['framing', 'declares', 'implementation', 'work', 'inference', 'unknown', 'none', 'inference', 'declares', 'implementation', 'declares']);
    for (const block of blocks) {
      const kind = block.attributes['data-pex-kind'];
      const labels = shellMarks(block, 'kind').map((label) => textUnder(label));
      expect(labels).toEqual(kind === undefined ? [] : [LABELS[kind]]);
      // The label is the block's first child, so it is read before the statement.
      if (kind !== undefined) expect(block.children.find((child) => typeof child !== 'string')).toBe(shellMarks(block, 'kind')[0]);
    }
  });

  it('records the block with neither mark, the unreferenced inference and the one-sided disagreement as failed checks, marked in place', () => {
    const failed = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'statement-kind' && check['result'] === 'failed');
    expect(failed.map((check) => [check['subject'], check['detail']])).toEqual([
      ['pages/kinds.html#pex-check-1', 'the inference carries no evidence reference: a statement that rests on no source is Unknown'],
      ['pages/kinds.html#pex-check-2', 'the block is marked as disagreeing with "absent", and no block of the other side of a declares and implementation pair marks it back'],
      ['pages/kinds.html#pex-check-3', 'the block is marked with no kind of statement and not as framing'],
    ]);
    const marked = blocks.map((block) => shellMarks(block, 'failed-check').map((mark) => mark.attributes['id']));
    expect(marked).toEqual([[], [], [], [], [], [], ['pex-check-3'], ['pex-check-1'], [], [], ['pex-check-2']]);
    const failures = ((run.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures'] as Record<string, unknown>[]);
    expect(failures.map((failure) => [failure['class'], failure['subject']])).toEqual([
      ['statement-kind', 'pages/kinds.html#pex-check-1'],
      ['statement-kind', 'pages/kinds.html#pex-check-2'],
      ['statement-kind', 'pages/kinds.html#pex-check-3'],
      // The fixture marks no opening and no journey (x0j4.6.1).
      ['opening-or-journey', 'index.html#pex-check-opening'],
      ['opening-or-journey', 'index.html#pex-check-journey'],
    ]);
    // Each marked block keeps its authored text.
    expect(textUnder(withoutShell(blocks[6]!))).toBe('A block with neither mark.');
    expect(textUnder(withoutShell(blocks[7]!))).toBe('An inference resting on nothing.');
  });

  it('shows the complete disagreement in both of its blocks, each with its own evidence route', () => {
    for (const [index, other] of [[8, 'done'], [9, 'said']] as const) {
      const marks = shellMarks(blocks[index]!, 'disagreement');
      expect(marks.length).toBe(1);
      expect([...walk(marks[0]!)].find((element) => element.tag === 'a')?.attributes['href']).toBe(`#${other}`);
      expect(shellMarks(blocks[index]!, 'evidence-route').length).toBe(1);
    }
    expect(textUnder(shellMarks(blocks[8]!, 'disagreement')[0]!)).toBe('Marked disagreement: this statement of what the subject declares disagrees with the statement of what the implementation holds.');
    expect(shellMarks(blocks[10]!, 'disagreement')).toEqual([]);
  });

  it('states on every page of the site that a model session composed it, with the recipe identity, and a stand-in\'s provider as Unknown with the reason', () => {
    const identity = (run.record['recipe'] as { identity: string }).identity;
    expect(identity).toMatch(/^[0-9a-f]{64}$/u);
    const pages = htmlFiles(run.site);
    expect(pages).toEqual(['disclosure.html', 'evidence.html', 'index.html', 'pages/kinds.html', 'source.html']);
    for (const file of pages) {
      const statements = [...walk(readHtml(readText(join(run.site, file))))].filter((element) => element.attributes['data-pex-shell'] === 'authorship');
      expect(statements.map((statement) => textUnder(statement)), file).toEqual([
        `This account was composed by a model session: recipe ${identity}, provider Unknown: the candidate is a stand-in handed in with --stand-in: no session was sent, so no provider is known to have composed it. Each statement in it is the author's reading of the source, whatever kind it is marked.`,
      ]);
    }
  });

  it('records a stand-in\'s provider as Unknown with the reason, whether the declaration names a provider or none', async () => {
    const none = await runWithCandidate({ 'kinds.html': KINDS }, { subject: SUBJECT, declaration: '{"providers":[]}\n' });
    expect([run, none].map((each) => (each.record['candidates'] as Record<string, unknown>[])[0]!['provider'])).toEqual([
      { unknown: 'the candidate is a stand-in handed in with --stand-in: no session was sent, so no provider is known to have composed it' },
      { unknown: 'the candidate is a stand-in handed in with --stand-in: no session was sent, so no provider is known to have composed it' },
    ]);
  });

  it('labels no kind observed, anywhere in the site', () => {
    for (const file of htmlFiles(run.site)) {
      const labels = [...walk(readHtml(readText(join(run.site, file))))].filter((element) => element.attributes['data-pex-shell'] === 'kind').map((label) => textUnder(label));
      expect(labels.filter((label) => /observed/iu.test(label)), file).toEqual([]);
    }
  });
});
