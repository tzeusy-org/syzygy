// PEX-REQ-012 — Every figure has a text equivalent that keeps its content. The equivalent is in the figure's block, names every
// entity the figure shows and states its order, conditions and outcomes. A figure without one, or one whose equivalent lacks a
// label the figure shows, is a failed check shown at the figure and in the run record; a drawing with no label a parser reads as
// text has its label check recorded as not run.
//
// Observable: the published figure, its text equivalent, the check result at the figure and in the run record. The expected
// content is the checker's written key below and its own parse of the figure (`readHtml`, publication-fixtures.testkit.ts).
// That the equivalent is reachable without a pointing device is driven by keyboard in PEX-REQ-013's test.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { CANDIDATE, asText, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { page, readHtml, readText, runWithCandidate, textUnder, walk, type CheckerElement, type PublishedRun } from './publication-fixtures.testkit.js';

/** The checker's key for the sequence figure, written before the run. */
const KEY = {
  steps: ['Receive request', 'Check cache', 'Send response'],
  condition: 'the cache holds the page',
  outcomes: ['Cached page sent', 'Fresh page built'],
};

const SEQUENCE = [
  '<figure data-pex-figure="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 160" role="img" aria-label="A request through the cache">',
  '<text x="10" y="20">Receive request</text>',
  '<text x="200" y="20">Check cache</text>',
  '<text x="200" y="50">if the cache holds the page</text>',
  '<text x="400" y="20">Send response</text>',
  '<text x="400" y="80">Cached page sent</text>',
  '<text x="400" y="110">Fresh page built</text>',
  '<line x1="120" y1="15" x2="190" y2="15" stroke="#333"></line>',
  '</svg>',
  '<figcaption>A request through the cache</figcaption>',
  '<div data-pex-text-equivalent="">',
  '<ol><li>Receive request: the server takes the request.</li><li>Check cache: it looks the page up.</li><li>Send response: it answers.</li></ol>',
  '<p>At Check cache, if the cache holds the page, the outcome is Cached page sent; otherwise it is Fresh page built.</p>',
  '</div>',
  '</figure>',
].join('\n');

const NO_EQUIVALENT = [
  '<figure data-pex-figure="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20">Unexplained box</text></svg>',
  '<figcaption>A figure with no equivalent</figcaption>',
  '</figure>',
].join('\n');

const MISSING_LABEL = [
  '<figure data-pex-figure="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20">Parser</text><text x="100" y="20">Renderer</text></svg>',
  '<figcaption>Two stages</figcaption>',
  '<div data-pex-text-equivalent=""><p>The Parser reads the text.</p></div>',
  '</figure>',
].join('\n');

const UNLABELLED = [
  '<figure data-pex-figure="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="10" fill="#333"></circle></svg>',
  '<figcaption>A dot</figcaption>',
  '<div data-pex-text-equivalent=""><p>A dark dot.</p></div>',
  '</figure>',
].join('\n');

// A short label that the equivalent holds only inside a longer word: "Go" in "Going" does not name it.
const SHORT_LABEL = [
  '<figure data-pex-figure="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20">Go</text><text x="100" y="20">Stop</text></svg>',
  '<figcaption>Two signals</figcaption>',
  '<div data-pex-text-equivalent=""><p>Going on until Stop.</p></div>',
  '</figure>',
].join('\n');

// A label whose words the equivalent holds, but not together and in order: "Check cache" is not named by "the cache, then
// Check" (#1203 review N1, X10).
const SCATTERED_LABEL = [
  '<figure data-pex-figure="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20">Check cache</text></svg>',
  '<figcaption>One step</figcaption>',
  '<div data-pex-text-equivalent=""><p>First the cache, then Check.</p></div>',
  '</figure>',
].join('\n');

const FILES = {
  'cache.html': page('The cache', `<main>\n${SEQUENCE}\n${NO_EQUIVALENT}\n</main>`),
  'signals.html': page('Signals', `<main>\n${SHORT_LABEL}\n${SCATTERED_LABEL}\n</main>`),
  'stages.html': page('Stages', `<main>\n${MISSING_LABEL}\n${UNLABELLED}\n</main>`),
};

/** The checker's own reading of "names": the label's words occur as whole words, consecutive and in order. */
const names = (said: string, label: string): boolean => ` ${said.split(/[^\p{L}\p{N}]+/u).join(' ')} `.includes(` ${label.split(/[^\p{L}\p{N}]+/u).join(' ')} `);

const figuresOf = (html: string): CheckerElement[] => [...walk(readHtml(html))].filter((element) => element.tag === 'figure' && element.attributes['data-pex-figure'] !== undefined);
const equivalentOf = (figure: CheckerElement): CheckerElement | undefined => [...walk(figure)].find((element) => element.attributes['data-pex-text-equivalent'] !== undefined);
const labelsOf = (figure: CheckerElement): string[] => [...walk(figure)].filter((element) => element.tag === 'text').map((element) => textUnder(element));
const marksOf = (figure: CheckerElement): string[][] => [...walk(figure)]
  .filter((element) => element.attributes['data-pex-check'] === 'text-equivalent')
  .map((element) => [element.attributes['data-pex-shell']!, textUnder(element)]);

describe('PEX-REQ-012: every figure has a text equivalent that keeps its content', () => {
  let run: PublishedRun;
  let cache: CheckerElement[];
  let stages: CheckerElement[];
  let signals: CheckerElement[];
  beforeAll(async () => {
    run = await runWithCandidate(FILES);
    cache = figuresOf(readText(join(run.site, 'pages', 'cache.html')));
    signals = figuresOf(readText(join(run.site, 'pages', 'signals.html')));
    stages = figuresOf(readText(join(run.site, 'pages', 'stages.html')));
  });

  it('the sequence figure\'s equivalent names every label the checker reads from the drawing', () => {
    const figure = cache[0]!;
    const said = textUnder(equivalentOf(figure)!);
    expect(labelsOf(figure)).toEqual(['Receive request', 'Check cache', 'if the cache holds the page', 'Send response', 'Cached page sent', 'Fresh page built']);
    expect(labelsOf(figure).filter((label) => !names(said, label))).toEqual([]);
  });

  it('does not take a short label inside a longer word for the label', () => {
    const figure = signals[0]!;
    expect(labelsOf(figure).filter((label) => !names(textUnder(equivalentOf(figure)!), label))).toEqual(['Go']);
    expect(marksOf(figure)).toEqual([['failed-check', 'Check failed: the text equivalent does not name "Go", which the figure shows.']]);
  });

  it('does not take a label\'s words, scattered or out of order, for the label', () => {
    const figure = signals[1]!;
    expect(labelsOf(figure).filter((label) => !names(textUnder(equivalentOf(figure)!), label))).toEqual(['Check cache']);
    expect(marksOf(figure)).toEqual([['failed-check', 'Check failed: the text equivalent does not name "Check cache", which the figure shows.']]);
  });

  it('the sequence figure\'s equivalent states the three steps in the written order, the condition and both outcomes', () => {
    const said = textUnder(equivalentOf(cache[0]!)!);
    const positions = KEY.steps.map((step) => said.indexOf(step));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((left, right) => left - right)).toEqual(positions);
    expect(said.includes(KEY.condition)).toBe(true);
    expect(KEY.outcomes.filter((outcome) => !said.includes(outcome))).toEqual([]);
  });

  it('retains the coach’s semantic failure even when the equivalent passes the label check', async () => {
    // The labels survive, but the steps are reversed and the outcomes are attached to the opposite conditions.
    const reversed = SEQUENCE.replace(/<ol>.*<\/ol>/u, '<p>Send response, Check cache, Receive request.</p>')
      .replace('is Cached page sent; otherwise it is Fresh page built', 'is Fresh page built; otherwise it is Cached page sent');
    const figure = reversed.replace('<figure ', '<figure data-pex-kind="implementation" data-pex-ref="src/main.py#L1" ');
    const candidate = { ...CANDIDATE, 'notes.html': page('Notes', `<main>${figure}</main>`) };
    const scope = { pages: ['evidence.html', 'pages/index.html', 'pages/journey.html', 'pages/notes.html'], captures: [] };
    const subject = 'pages/notes.html#pex-figure-1';
    const failure = { class: 'text-equivalent', subject, detail: 'Send response precedes Receive request and a cache hit gives Fresh page built.' };
    const unreported = await runAssessed(asText({ ...wellFormed(), scope }), { candidate });
    expect(unreported.record['stop']).toMatchObject({ reason: 'ready within inspected scope' });
    const assessed = await runAssessed(asText({ ...wellFormed(), scope, trustFailures: [failure] }), { candidate });
    const published = figuresOf(readText(join(assessed.site, 'pages/notes.html')))[0]!;
    const equivalent = textUnder(equivalentOf(published)!);
    expect(equivalent).toContain('Send response, Check cache, Receive request');
    expect(equivalent).toContain('if the cache holds the page, the outcome is Fresh page built');
    expect(assessed.record['checks']).toContainEqual(expect.objectContaining({ check: 'text-equivalent', subject, result: 'passed' }));
    expect(assessed.record['assessments']).toMatchObject([{ valid: true, trustFailures: [failure] }]);
    expect(assessed.record['stop']).toMatchObject({ reason: 'plateau', detail: expect.stringContaining('1 reported by the coach') });
  });

  it('marks each figure at the figure: a passed one carries no mark, a failed one a failed-check mark, an unlabelled one "not run"', () => {
    expect([...cache, ...stages].map(marksOf)).toEqual([
      [],
      [['failed-check', 'Check failed: this figure has no text equivalent.']],
      [['failed-check', 'Check failed: the text equivalent does not name "Renderer", which the figure shows.']],
      [['check-not-run', 'Label check not run: the drawing has no label a parser reads as text.']],
    ]);
  });

  it('records one text-equivalent result per figure of the site, and each failure as a trust failure', () => {
    const checks = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'text-equivalent')
      .map((check) => [check['subject'], check['result'], check['detail']]);
    expect(checks).toEqual([
      ['pages/cache.html#pex-figure-1', 'passed', 'the text equivalent names all 6 labels of the drawing'],
      ['pages/cache.html#pex-figure-2', 'failed', 'the figure has no text equivalent'],
      ['pages/signals.html#pex-figure-1', 'failed', 'the text equivalent does not name "Go"'],
      ['pages/signals.html#pex-figure-2', 'failed', 'the text equivalent does not name "Check cache"'],
      ['pages/stages.html#pex-figure-1', 'failed', 'the text equivalent does not name "Renderer"'],
      ['pages/stages.html#pex-figure-2', 'not-run', 'label check not run: the drawing has no label a parser reads as text'],
    ]);
    // The denominator is every figure of the site, by the checker's own count.
    expect(checks.length).toBe(cache.length + signals.length + stages.length);
    const failures = ((run.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures'] as Record<string, unknown>[])
      .filter((failure) => failure['class'] === 'text-equivalent').map((failure) => [failure['subject'], failure['foundBy']]);
    expect(failures).toEqual([
      ['pages/cache.html#pex-figure-2', 'check:text-equivalent'],
      ['pages/signals.html#pex-figure-1', 'check:text-equivalent'],
      ['pages/signals.html#pex-figure-2', 'check:text-equivalent'],
      ['pages/stages.html#pex-figure-1', 'check:text-equivalent'],
    ]);
  });

  it('keeps each equivalent inside its figure\'s block', () => {
    expect([...cache, ...stages].map((figure) => equivalentOf(figure) !== undefined)).toEqual([true, false, true, true]);
  });
});

// The 2026-12-08 audit (syzygy-x0j4.17): a drawing outside a figure marked data-pex-figure was published with no check, and a
// figure's second drawing went unread. Every drawing of the site is a figure for this requirement, by the checker's own count.
const UNMARKED_IN_TEXT = '<p data-pex-framing="">The handshake: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20">Hello</text></svg> in short.</p>';
const UNMARKED_FIGURE = [
  '<figure data-pex-framing="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20">Unmarked box</text></svg>',
  '<figcaption>A figure without the marker</figcaption>',
  '</figure>',
].join('\n');
const TWO_DRAWINGS = [
  '<figure data-pex-figure="" data-pex-framing="">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20">Alpha</text></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20">Beta</text></svg>',
  '<figcaption>Two drawings</figcaption>',
  '<div data-pex-text-equivalent=""><p>Alpha only.</p></div>',
  '</figure>',
].join('\n');

describe('PEX-REQ-012: every drawing is checked, inside a marked figure or not (syzygy-x0j4.17)', () => {
  let run: PublishedRun;
  let tree: CheckerElement;
  beforeAll(async () => {
    run = await runWithCandidate({ 'drawings.html': page('Drawings', `<main>\n${UNMARKED_IN_TEXT}\n${UNMARKED_FIGURE}\n${TWO_DRAWINGS}\n</main>`) });
    tree = readHtml(readText(join(run.site, 'pages', 'drawings.html')));
  });

  /** The checker's own count: each outermost drawing, and whether a marked figure holds it. */
  const drawings = (root: CheckerElement): { readonly marked: boolean; readonly labels: string[] }[] => {
    const found: { marked: boolean; labels: string[] }[] = [];
    const visit = (node: CheckerElement, marked: boolean): void => {
      for (const child of node.children) {
        if (typeof child === 'string') continue;
        if (child.tag === 'svg') found.push({ marked, labels: [...walk(child)].filter((inner) => inner.tag === 'text').map(textUnder) });
        else visit(child, marked || (child.tag === 'figure' && child.attributes['data-pex-figure'] !== undefined));
      }
    };
    visit(root, false);
    return found;
  };

  it('fails the check of each drawing outside a marked figure, with a mark beside the drawing and a trust failure', () => {
    expect(drawings(tree)).toEqual([
      { marked: false, labels: ['Hello'] },
      { marked: false, labels: ['Unmarked box'] },
      { marked: true, labels: ['Alpha'] },
      { marked: true, labels: ['Beta'] },
    ]);
    const marks = [...walk(tree)].filter((element) => element.attributes['data-pex-check'] === 'text-equivalent').map((element) => [element.attributes['id'] ?? '', textUnder(element)]);
    expect(marks).toEqual([
      ['pex-check-1', 'Check failed: the drawing stands outside a figure marked data-pex-figure, so it has no text equivalent.'],
      ['pex-check-2', 'Check failed: the drawing stands outside a figure marked data-pex-figure, so it has no text equivalent.'],
      ['', 'Check failed: the text equivalent does not name "Beta", which the figure shows.'],
    ]);
  });

  it('records one result per figure or unmarked drawing, each failure a trust failure and a stop of the route', () => {
    const checks = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'text-equivalent')
      .map((check) => [check['subject'], check['result'], check['detail']]);
    expect(checks).toEqual([
      ['pages/drawings.html#pex-check-1', 'failed', 'the drawing stands outside a figure marked data-pex-figure, so it has no text equivalent'],
      ['pages/drawings.html#pex-check-2', 'failed', 'the drawing stands outside a figure marked data-pex-figure, so it has no text equivalent'],
      ['pages/drawings.html#pex-figure-1', 'failed', 'the text equivalent does not name "Beta"'],
    ]);
    // The denominator: every unmarked drawing, and every marked figure, by the checker's own count.
    const unmarked = drawings(tree).filter((drawing) => !drawing.marked).length;
    const figures = [...walk(tree)].filter((element) => element.tag === 'figure' && element.attributes['data-pex-figure'] !== undefined).length;
    expect(checks.length).toBe(unmarked + figures);
    const candidate = (run.record['candidates'] as Record<string, unknown>[])[0]!;
    expect((candidate['trustFailures'] as Record<string, unknown>[]).filter((failure) => failure['class'] === 'text-equivalent').map((failure) => failure['subject']))
      .toEqual(['pages/drawings.html#pex-check-1', 'pages/drawings.html#pex-check-2', 'pages/drawings.html#pex-figure-1']);
    // An unmarked drawing's route stop is the anchor before the drawing, not its failed mark after it (syzygy-x0j4.38).
    expect((candidate['route'] as Record<string, unknown>[]).filter((stop) => stop['kind'] === 'figure' || stop['kind'] === 'text-equivalent').map((stop) => stop['href'])).toEqual([
      'pages/drawings.html#pex-drawing-1', 'pages/drawings.html#pex-drawing-2', 'pages/drawings.html#pex-text-1',
    ]);
  });
});

// The v13 trial lost four pages to text-anchor on a group. Exercise the actual example that authors copy.
it('PEX-REQ-012: publishes the recipe branch with equivalent outcomes and evidence routes, refusing group alignment', async () => {
  const recipe = readFileSync(new URL('../../../../packages/polaris-explanation/recipe/conventions.md', import.meta.url), 'utf8');
  const example = /<figure id="lookup"[^>]*>[\s\S]*?<\/figure>/u.exec(recipe)?.[0];
  if (!example) throw new Error('Missing lookup figure in the shipped conventions');
  const run = await runWithCandidate({
    'lookup.html': page('Lookup', example),
    'broken.html': page('Group alignment', example.replace('<g ', '<g text-anchor="middle" ')),
  }, { subject: {
    first: { 'cache.py': 'def lookup(key, cache, compute):\n    if key in cache:\n        return cache[key]\n    return compute(key)\n' },
    later: { 'cache.py': 'def lookup(key): pass\n' }, withhold: [],
  } });
  expect(run.record['candidates']).toMatchObject([{ refused: [{
    path: 'broken.html', found: ['unlisted-construct: an unlisted attribute on <g>'],
  }] }]);
  const figure = figuresOf(readText(join(run.site, 'pages/lookup.html')))[0]!;
  expect(labelsOf(figure)).toEqual(['Look up key', 'Hit', 'Return cached value', 'Miss', 'Compute value']);
  expect(textUnder(equivalentOf(figure)!).replace(/\s+/gu, ' ').trim()).toBe(
    'Look up key. Hit means the key is present. Return cached value on a Hit. Compute value on a Miss.');
  expect(marksOf(figure)).toEqual([]);
  expect(run.record['checks']).toContainEqual(expect.objectContaining({
    check: 'reference', subject: 'pages/lookup.html#pex-figure-1', result: 'passed',
    detail: 'each of the figure\'s 2 marked edges carries an evidence reference',
  }));
  const routes = [...walk(figure)].filter((node) => node.tag === 'a').map((node) => node.attributes['href']);
  expect(routes).toEqual(['../evidence.html#pex-ref-1', '../evidence.html#pex-ref-2', '../evidence.html#pex-ref-3']);
  const evidence = readText(join(run.site, 'evidence.html'));
  expect(evidence).toContain('if key in cache:\n        return cache[key]\n    return compute(key)');
  expect(evidence.match(/href="pages\/lookup\.html#pex-figure-1"/gu)).toHaveLength(3);
});
