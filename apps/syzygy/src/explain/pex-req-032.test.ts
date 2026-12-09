// PEX-REQ-032 — A required relationship is drawn or reported missing, and no drawn edge goes unsupported unmarked. A checker
// supplies a stand-in coach that lists two required relationships, and two fixture candidates for the first of them: one draws
// three edges, one of which has no reference; the other draws two edges and carries a gap statement about the third, inside the
// figure's block. For the falsifier, a third candidate carries its gap statement outside the figure's block, a coach names a
// figure the candidate does not hold, and a run with no assessment has no list.
//
// Oracle: each listed relationship is marked drawn, with the figure named and present in the published file, or missing; the
// second is marked missing, and the stop is not "ready within inspected scope". In the first candidate the unreferenced edge is
// still in the published figure, carries a mark, and is recorded as a trust failure. In the second no trust failure is recorded
// for the figure, and the gap statement is inside the figure's block. The denominators are the listed relationships and each
// figure's marked edges. The list is the checker's stand-in; edges are read by the checker's parser (`readHtml`); references by
// the command's resolver over the checker's subject.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asText, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { page, readHtml, readText, textUnder, walk, type CheckerElement, type PublishedRun } from './publication-fixtures.testkit.js';

const SUBJECT = {
  first: {
    'README.md': 'A tool that sends one message.\n',
    'src/app.py': 'message = read()\nsend(message)\nprint("done")\n',
  },
  later: { 'README.md': 'Rewritten.\n' },
  withhold: [],
};

const DRAWN = 'a message becomes a send';
const MISSING = 'a failed send is retried';

const ENTRY = page('What it is for', [
  '<main>',
  '<section data-pex-opening="">',
  '<h1 data-pex-framing="">What it is for</h1>',
  '<p data-pex-kind="declares" data-pex-ref="README.md#L1">It sends one message.</p>',
  '<p data-pex-framing="">See <a href="flow.html#flow">the flow</a>.</p>',
  '</section>',
  '</main>',
].join('\n'));

const LABELS = [
  '<text x="10" y="20" data-pex-ref="src/app.py#L1">Message</text>',
  '<text x="120" y="20" data-pex-ref="src/app.py#L2">Send</text>',
  '<text x="230" y="20" data-pex-ref="src/app.py#L3">Done</text>',
];
const EDGE_1 = '<line data-pex-edge="" data-pex-ref="src/app.py#L1-L2" x1="70" y1="15" x2="115" y2="15" stroke="black"/>';
/** An edge whose reference stands on the group around it. */
const EDGE_2 = '<g data-pex-ref="src/app.py#L2-L3"><line data-pex-edge="" x1="170" y1="15" x2="225" y2="15" stroke="black"/></g>';
/** The retry edge, which nothing in the subject supports. */
const EDGE_3 = '<line data-pex-edge="" x1="230" y1="25" x2="120" y2="25" stroke="black"/>';

const flow = (edges: readonly string[], inside: string, after = ''): string => page('The flow', [
  '<main>',
  '<figure id="flow" data-pex-figure="" data-pex-kind="implementation">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 60">',
  ...LABELS,
  ...edges,
  '</svg>',
  '<figcaption>A message, sent, then done</figcaption>',
  '<div data-pex-text-equivalent=""><p>Message, then Send, then Done.</p></div>',
  inside,
  '</figure>',
  after,
  '</main>',
].join('\n'));

const GAP = 'The figure leaves out a retry from Done back to Send: no admitted file supports one.';
const FIRST = { 'index.html': ENTRY, 'flow.html': flow([EDGE_1, EDGE_2, EDGE_3], '') };
const SECOND = { 'index.html': ENTRY, 'flow.html': flow([EDGE_1, EDGE_2], `<p data-pex-gap="flow">${GAP}</p>`) };
const OUTSIDE = { 'index.html': ENTRY, 'flow.html': flow([EDGE_1, EDGE_2], '', `<p data-pex-framing="">Note: <span id="gap" data-pex-gap="flow">${GAP}</span></p>`) };

/** The stand-in coach: both pages in scope, visual explanation unobserved (no capture was handed over, so no score; and with a
 * relationship listed it is not not-applicable), and the two relationships, the first drawn at `figure`. */
function coach(figure: string): string {
  const value = wellFormed();
  value['scope'] = { pages: ['pages/index.html', 'pages/flow.html'], captures: [] };
  (value['dimensions'] as Record<string, unknown>)['visual explanation'] = { score: null, reason: 'unobserved', why: 'no capture was taken' };
  value['relationships'] = [{ relationship: DRAWN, disposition: 'drawn', figure }, { relationship: MISSING, disposition: 'missing' }];
  return asText(value);
}

const identityOf = (run: PublishedRun): string => String((run.record['candidates'] as Record<string, unknown>[])[0]!['identity']);
const failuresOf = (run: PublishedRun, kinds: readonly string[]): unknown[][] => ((run.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures'] as Record<string, unknown>[])
  .filter((failure) => kinds.includes(String(failure['class'])))
  .map((failure) => [failure['class'], failure['foundBy'], failure['subject'], failure['detail']]);
const checksOn = (run: PublishedRun, check: string, prefix: string): unknown[][] => (run.record['checks'] as Record<string, unknown>[])
  .filter((entry) => entry['check'] === check && String(entry['subject']).startsWith(prefix))
  .map((entry) => [entry['subject'], entry['result'], entry['detail']]);
const figureOf = (run: PublishedRun): CheckerElement =>
  [...walk(readHtml(readText(join(run.site, 'pages', 'flow.html'))))].find((element) => element.attributes['id'] === 'flow')!;
const edgesIn = (figure: CheckerElement): CheckerElement[] => [...walk(figure)].filter((element) => element.attributes['data-pex-edge'] !== undefined);

describe('PEX-REQ-032: a required relationship is drawn or reported missing, and no drawn edge goes unsupported unmarked', () => {
  it('gives each listed relationship its disposition, the drawn one naming a figure the published page holds, and does not stop ready', async () => {
    const run = await runAssessed(coach('pages/flow.html#flow'), { candidate: FIRST, subject: SUBJECT });
    expect((run.record['assessments'] as Record<string, unknown>[])[0]!['valid']).toBe(true);
    expect(run.record['relationships']).toEqual([{
      candidate: identityOf(run),
      relationships: [
        { relationship: 'a message becomes a send', disposition: 'drawn', figure: 'pages/flow.html#flow' },
        { relationship: 'a failed send is retried', disposition: 'missing' },
      ],
    }]);
    // The figure named is present: a marked figure with that id in the published page.
    expect(figureOf(run).attributes['data-pex-figure']).toBe('');
    const stop = run.record['stop'] as Record<string, unknown>;
    expect(stop['reason']).toBe('plateau');
    expect(String(stop['detail'])).toContain('a required relationship is not drawn (a failed send is retried)');
  });

  it('keeps an unreferenced edge in the published figure, marks it at the figure, and records a trust failure', async () => {
    const run = await runAssessed(coach('pages/flow.html#flow'), { candidate: FIRST, subject: SUBJECT });
    const figure = figureOf(run);
    expect(edgesIn(figure).length).toBe(3);
    const detail = 'the figure\'s marked edge 3 of 3 carries no evidence reference, on itself or on a group around it';
    expect(checksOn(run, 'reference', 'pages/flow.html')).toEqual([['pages/flow.html#pex-check-1', 'failed', detail]]);
    expect(failuresOf(run, ['reference'])).toEqual([['reference', 'check:reference', 'pages/flow.html#pex-check-1', detail]]);
    const marks = [...walk(figure)].filter((element) => element.attributes['data-pex-shell'] === 'failed-check' && element.attributes['data-pex-check'] === 'reference');
    expect(marks.map((mark) => [mark.attributes['id'], textUnder(mark)])).toEqual([['pex-check-1', `Check failed: ${detail}.`]]);
  });

  it('records no trust failure for a figure whose two edges are referenced and whose gap statement is inside it', async () => {
    const run = await runAssessed(coach('pages/flow.html#flow'), { candidate: SECOND, subject: SUBJECT });
    const figure = figureOf(run);
    expect(edgesIn(figure).length).toBe(2);
    expect(failuresOf(run, ['reference', 'qualification', 'text-equivalent'])).toEqual([]);
    expect(checksOn(run, 'reference', 'pages/flow.html')).toEqual([
      ['pages/flow.html#pex-figure-1', 'passed', 'each of the figure\'s 2 marked edges carries an evidence reference'],
    ]);
    const gaps = [...walk(figure)].filter((element) => element.attributes['data-pex-gap'] === 'flow');
    expect(gaps.map((gap) => textUnder(gap))).toEqual([GAP]);
    expect((run.record['relationships'] as Record<string, unknown>[])[0]!['relationships']).toEqual([
      { relationship: 'a message becomes a send', disposition: 'drawn', figure: 'pages/flow.html#flow' },
      { relationship: 'a failed send is retried', disposition: 'missing' },
    ]);
  });

  it('fails a gap statement about a figure that stands outside the figure\'s block, marked where it stands (falsifier)', async () => {
    const run = await runAssessed(coach('pages/flow.html#flow'), { candidate: OUTSIDE, subject: SUBJECT });
    const detail = 'the gap statement speaks of the figure "flow" but stands outside its block';
    expect(failuresOf(run, ['qualification'])).toEqual([['qualification', 'check:qualification', 'pages/flow.html#pex-check-1', detail]]);
    const gap = [...walk(readHtml(readText(join(run.site, 'pages', 'flow.html'))))].find((element) => element.attributes['id'] === 'gap')!;
    const marks = [...walk(gap)].filter((element) => element.attributes['data-pex-shell'] === 'failed-check');
    expect(marks.map((mark) => [mark.attributes['data-pex-check'], mark.attributes['id']])).toEqual([['qualification', 'pex-check-1']]);
  });

  it('records an assessment that names, as drawn, a figure the candidate does not hold as invalid, with the reason (falsifier)', async () => {
    const run = await runAssessed(coach('pages/flow.html#nowhere'), { candidate: SECOND, subject: SUBJECT });
    const assessment = (run.record['assessments'] as Record<string, unknown>[])[0]!;
    expect([assessment['valid'], assessment['reasons']]).toEqual([false, ['relationship 1 is marked drawn but names no figure the candidate holds']]);
    expect(run.record['relationships']).toEqual([{
      candidate: identityOf(run),
      relationships: { unknown: 'no valid assessment is recorded in this run, so its list of required relationships is Unknown, not empty' },
    }]);
  });

  it('accepts the shell\'s own anchor of the figure as the figure a drawn relationship names', async () => {
    const run = await runAssessed(coach('pages/flow.html#pex-figure-1'), { candidate: SECOND, subject: SUBJECT });
    expect((run.record['assessments'] as Record<string, unknown>[])[0]!['valid']).toBe(true);
  });

  it('records the run\'s list as Unknown, not empty, when no coach assessed the candidate (Unknown path)', async () => {
    const run = await runAssessed(undefined, { candidate: SECOND, subject: SUBJECT });
    expect(run.record['relationships']).toEqual([{
      candidate: identityOf(run),
      relationships: { unknown: 'no valid assessment is recorded in this run, so its list of required relationships is Unknown, not empty' },
    }]);
  });
});
