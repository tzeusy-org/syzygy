// PEX-REQ-011 — Publication does not change what a page claims. For every published page, the text of the authored content, its
// order, its figures' elements and labels, and the association of each evidence reference with its block or figure element are
// the same in the published page as in the authored page; whatever the shell adds is identifiable as the shell's.
//
// Observable: authored pages and published pages, as files. The extractor is the checker's (`readHtml` in
// publication-fixtures.testkit.ts) and runs on files; it shares nothing with publication.
//
// Not exercised here, and why: a span redacted under PEX-REQ-002 is screening's (syzygy-x0j4.4.2); the failure mark a failing
// reference gets at its claim is PEX-REQ-022's (task 1.12), tested there; here its block is observed present, with the shell's
// marks (its kind, its evidence route and the failure) inside it. Each block carries a kind or the framing mark (PEX-REQ-033)
// so that no kind check fails here.
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  page, readHtml, readText, runWithCandidate, textUnder, walk, withoutShell, type CheckerElement, type PublishedRun,
} from './publication-fixtures.testkit.js';

const GUIDE = page('A guide to the fixture', [
  '<main>',
  '<section data-pex-opening="">',
  '<h1 data-pex-framing="">What the fixture is for</h1>',
  '<p data-pex-kind="implementation" data-pex-ref="src/main.py#L1">The fixture prints one line, <em>but only when it is run as a script</em> and not imported.</p>',
  '</section>',
  '<section data-pex-journey="">',
  '<h2 data-pex-framing="">One run</h2>',
  '<ol data-pex-kind="implementation">',
  '<li>The interpreter reads <code>src/main.py</code>.</li>',
  '<li data-pex-ref="src/main.py#L1-L1">It calls <code>print</code> once.</li>',
  '<li>The process ends.</li>',
  '</ol>',
  '<p data-pex-kind="implementation" data-pex-ref="missing/nowhere.py#L4">A reference to a path the subject does not have.</p>',
  '</section>',
  '<figure data-pex-figure="" data-pex-kind="implementation">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 40" role="img" aria-label="Read, then print">',
  '<rect x="1" y="1" width="80" height="30" fill="none" stroke="#333"></rect>',
  '<text x="10" y="20" data-pex-ref="src/main.py#L1">Read source</text>',
  '<line x1="81" y1="15" x2="150" y2="15" stroke="#333"></line>',
  '<text x="160" y="20">Print a line</text>',
  '</svg>',
  '<figcaption>The fixture reads its source, then prints a line.</figcaption>',
  '<div data-pex-text-equivalent=""><p>First Read source, then Print a line.</p></div>',
  '</figure>',
  '<table data-pex-kind="implementation"><caption>Files</caption><thead><tr><th scope="col">Path</th><th scope="col">Role</th></tr></thead>',
  '<tbody><tr data-pex-ref="README.md#L1"><td>README.md</td><td>Says what the subject is</td></tr></tbody></table>',
  '<p data-pex-framing="">See <a href="second.html#more">the second page</a> and <a href="https://example.invalid/doc">an outside page</a>.</p>',
  '</main>',
].join('\n'), '<link rel="stylesheet" href="guide.css">\n');

const SECOND = page('Second page', '<main><h1 id="more" data-pex-framing="">More</h1><p data-pex-framing="">Back to <a href="guide.html">the guide</a>.</p></main>');

const FILES = { 'guide.html': GUIDE, 'second.html': SECOND, 'guide.css': 'main { max-width: 40rem; }\n' };

interface Extraction {
  readonly text: string;
  readonly figures: readonly (readonly string[])[];
  readonly references: readonly (readonly [string, string, string])[];
}

/** The checker's three extractions from a page with the shell removed: the text in order, each figure's drawing elements and
 * labels, and each pair of an evidence reference and the element it is attached to (its tag and text). */
function extract(html: string): Extraction {
  const tree = withoutShell(readHtml(html));
  const elements = [...walk(tree)];
  const figures = elements.filter((element) => element.tag === 'svg')
    .map((svg) => [...walk(svg)].map((element) => (element.tag === 'text' ? `text:${textUnder(element)}` : element.tag)));
  const references = elements.filter((element) => element.attributes['data-pex-ref'] !== undefined)
    .map((element) => [element.attributes['data-pex-ref']!, element.tag, textUnder(element)] as const);
  return { text: textUnder(tree), figures, references };
}

describe('PEX-REQ-011: publication does not change what a page claims', () => {
  let run: PublishedRun;
  beforeAll(async () => {
    run = await runWithCandidate(FILES);
  });

  it('publishes both pages', () => {
    expect(run.result.status).toBe(0);
    expect(((run.record['candidates'] as Record<string, unknown>[])[0]!)['refused']).toEqual([]);
  });

  it.each(['guide.html', 'second.html'])('%s: the text, its order, the figures and the reference pairs are the authored page\'s', (name) => {
    const authored = readText(join(run.out, 'candidates', (run.record['candidates'] as { identity: string }[])[0]!.identity, 'authored', name));
    const published = readText(join(run.site, 'pages', name));
    expect(authored).toBe(FILES[name as keyof typeof FILES]);
    expect(extract(published)).toEqual(extract(authored));
    // Everything the shell added is marked as the shell's: removing it leaves the authored page's tree exactly.
    expect(withoutShell(readHtml(published))).toEqual(readHtml(authored));
  });

  it('extracts what the guide claims, as the checker wrote it down', () => {
    const published = extract(readText(join(run.site, 'pages', 'guide.html')));
    expect(published.figures).toEqual([['rect', 'text:Read source', 'line', 'text:Print a line']]);
    expect(published.references).toEqual([
      ['src/main.py#L1', 'p', 'The fixture prints one line, but only when it is run as a script and not imported.'],
      ['src/main.py#L1-L1', 'li', 'It calls print once.'],
      ['missing/nowhere.py#L4', 'p', 'A reference to a path the subject does not have.'],
      ['src/main.py#L1', 'text', 'Read source'],
      ['README.md#L1', 'tr', 'README.mdSays what the subject is'],
    ]);
  });

  it('keeps a qualified sentence intact: the same words, in order, with its reference on the same statement', () => {
    const tree = readHtml(readText(join(run.site, 'pages', 'guide.html')));
    const block = [...walk(tree)].find((element) => element.attributes['data-pex-ref'] === 'src/main.py#L1' && element.tag === 'p')!;
    expect(textUnder(withoutShell(block))).toBe('The fixture prints one line, but only when it is run as a script and not imported.');
  });

  it('keeps the failing reference\'s block, with a shell mark inside it', () => {
    const tree = readHtml(readText(join(run.site, 'pages', 'guide.html')));
    const block = [...walk(tree)].find((element) => element.attributes['data-pex-ref'] === 'missing/nowhere.py#L4')!;
    expect(textUnder(withoutShell(block))).toBe('A reference to a path the subject does not have.');
    const marks = [...walk(block)].filter((element: CheckerElement) => element.attributes['data-pex-shell'] !== undefined);
    expect(marks.map((mark) => [mark.attributes['data-pex-shell'], textUnder(mark)])).toEqual([
      ['kind', '[what the implementation holds]'],
      // Where the statement begins: the way back from its evidence entry (x0j4.24). Empty, so it adds no text.
      ['anchor', ''],
      ['evidence-route', '[evidence: missing/nowhere.py, line 4]'],
      ['failed-check', 'Check failed: this reference does not resolve at the pinned commit (path-absent): missing/nowhere.py is not a path at the pinned commit.'],
      // The sentence on what a check shows stands beside the page's first mark, the failed opening check's since x0j4.6.1.
    ]);
  });

  it('adds nothing a reader could take for an authored statement: each shell element on the page is marked', () => {
    const tree = readHtml(readText(join(run.site, 'pages', 'guide.html')));
    const shell = [...walk(tree)].filter((element) => element.attributes['data-pex-shell'] !== undefined).map((element) => element.attributes['data-pex-shell']);
    expect(shell).toEqual([
      // The opening's first block is of kind implementation and the journey marks no input, step or outcome, so both checks fail
      // (x0j4.6.1): the opening's mark ends its block, with the page's sentence on what a check shows beside it, and the journey's
      // ends the journey's section, after the failing reference's mark.
      'style', 'disclosure', 'navigation', 'authorship', 'anchor', 'kind', 'anchor', 'evidence-route', 'failed-check', 'what-a-check-shows', 'anchor', 'kind',
      'anchor', 'evidence-route', 'kind', 'anchor', 'evidence-route', 'failed-check', 'failed-check', 'kind', 'anchor', 'anchor', 'evidence-routes',
      'evidence-route', 'kind', 'anchor', 'evidence-route', 'external',
    ]);
  });
});
