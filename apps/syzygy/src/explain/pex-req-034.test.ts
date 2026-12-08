// PEX-REQ-034 — A qualification sits with the statement it qualifies. A checker publishes a fixture candidate with a conditional
// statement, an Unknown, a failed reference and a figure with a gap statement.
//
// Oracle: for each of the four, the qualification's text is inside the same block as its statement or figure in the published
// file, and is visible in a rendering taken with no interaction. The denominator is the fixture's four qualifications plus every
// mark the shell added. The parser (`readHtml`) and the rendering (Chrome, read through the DevTools protocol with no input
// event sent) are the checker's. A second candidate puts a condition outside any block: the capability records it as a failed
// check and marks it where it stands.
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page, readHtml, readText, runWithCandidate, textUnder, walk, type CheckerElement, type PublishedRun } from './publication-fixtures.testkit.js';
import { findBrowserExecutable, inkPixels, launchBrowser, prepareOffline, type Browser, type BrowserPage } from './site-browser.testkit.js';

const SUBJECT = {
  first: { 'src/app.py': 'while True:\n    attempt_once()\n' },
  later: { 'src/app.py': 'pass\n' },
  withhold: [],
};

const QUALIFIED = page('Qualified', [
  '<main>',
  '<h1 data-pex-framing="">Qualified statements</h1>',
  '<p id="conditional" data-pex-kind="implementation" data-pex-ref="src/app.py#L1">It loops <em data-pex-condition="">only while the process runs</em>.</p>',
  '<p id="unknown" data-pex-kind="unknown">Who runs it is Unknown: <span data-pex-reason="">no admitted file names an operator</span>.</p>',
  '<p id="failing" data-pex-kind="implementation" data-pex-ref="src/gone.py#L1">It calls a helper.</p>',
  '<figure id="figure" data-pex-figure="" data-pex-kind="implementation">',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20" data-pex-ref="src/app.py#L1-L2">Loop</text></svg>',
  '<figcaption>The loop</figcaption>',
  '<div data-pex-text-equivalent=""><p>Loop: the process attempts once, again and again.</p></div>',
  '<p data-pex-gap="">The figure leaves out what happens when an attempt fails.</p>',
  '</figure>',
  '</main>',
].join('\n'));

/** Each of the four qualifications: the block's id, and how the checker finds the qualification inside the published page. */
const FOUR: readonly (readonly [string, string])[] = [
  ['conditional', '[data-pex-condition]'],
  ['unknown', '[data-pex-reason]'],
  ['failing', '[data-pex-shell="failed-check"]'],
  ['figure', '[data-pex-gap]'],
];

/** An admitted stylesheet that paints every authored block and inline element dark, its text the same dark, and its inline
 * elements tiny, spaced out and raised out of the line: each rule is on the recipe's list and passes the value rules (#1205
 * review B1). The shell's marks must stay legible inside it. */
const HOSTILE_CSS = [
  'main, p, div, figure, span, em { background-color: #1b1b1b; }',
  'p, div, figure, span, em, a { color: #1b1b1b; border-color: #1b1b1b; letter-spacing: 9px; line-height: 0.01; }',
  'span, em, a { font-size: 0.001px; vertical-align: super; margin-left: 9999px; }',
  // A later flex or grid item, or a later block with a wide border, painted over an earlier one's overflowing text (#1205
  // recheck B1b): the grid, the row and the column of COVERED.
  'div.g { display: grid; grid-template-columns: 1px 1px; }',
  'p.wide { width: 760px; height: 3000px; background-color: #ffffff; }',
  'div.f { display: flex; }',
  'p.narrow { width: 1px; }',
  'div.column { display: flex; flex-direction: column; }',
  'p.low { height: 1em; }',
  'p.cover { border: 900px solid #ffffff; }',
  // Safe alignment of an overflowing item, a hairline italic face, unbroken text and a raised word (#1205 second recheck):
  // ALIGNED, UNBROKEN and OVERFLOWING.
  'div.safe { display: flex; height: 1px; justify-content: safe center; align-items: safe center; }',
  'p.faint { font-family: "Lato Hairline", serif; font-weight: 100; font-style: italic; }',
  'p.nowrap { white-space: nowrap; }',
  'em.up { vertical-align: super; }',
  '',
].join('\n');

/** A failing statement taller than its one-pixel-high row, aligned safely to the row's centre, in a hairline italic face; and a
 * statement with a raised word (#1205 second recheck). */
const ALIGNED = page('Aligned', [
  '<main>',
  '<div class="safe"><p id="safe" class="faint" data-pex-kind="implementation" data-pex-ref="src/gone.py#L1">It calls a helper.</p></div>',
  '<p id="raised" class="faint" data-pex-kind="implementation" data-pex-ref="src/app.py#L1">It <em class="up">loops</em>.</p>',
  '</main>',
].join('\n'));

/** A short failing statement set unbroken: its marks wrap inside the page, not off its right edge (#1205 second recheck). */
const UNBROKEN = page('Unbroken', [
  '<main>',
  '<p id="unbroken" class="nowrap" data-pex-kind="implementation" data-pex-ref="src/gone.py#L1">It calls a helper.</p>',
  '</main>',
].join('\n'));

/** A failing statement set unbroken and wider than the page, in a row aligned safely to its centre: the statement and its marks
 * run past the right edge, where scrolling reaches them, never before the page's start (#1205 second recheck). */
const OVERFLOWING = page('Overflowing', [
  '<main>',
  '<div class="safe"><p id="overflowing" class="nowrap" data-pex-kind="implementation" data-pex-ref="src/gone.py#L1">It calls a helper whose statement is long enough to run past the edge of the page when nothing wraps it, on and on and on and on.</p></div>',
  '</main>',
].join('\n'));

/** Three layouts in which a later box paints over an earlier one's overflowing text: a grid of one-pixel tracks, a row with a
 * one-pixel item and a column with a one-line item followed by a wide border (#1205 recheck B1b). Each earlier block carries a
 * kind mark and an evidence route. */
const COVERED = page('Covered', [
  '<main>',
  '<div class="g"><p id="grid" class="narrow" data-pex-kind="implementation" data-pex-ref="src/app.py#L1">It loops in a grid.</p><p class="wide" data-pex-framing="">.</p></div>',
  '<div class="f"><p id="row" class="narrow" data-pex-kind="implementation" data-pex-ref="src/app.py#L1">It loops in a row.</p><p class="wide" data-pex-framing="">.</p></div>',
  '<div class="column"><p id="column" class="low" data-pex-kind="implementation" data-pex-ref="src/app.py#L1">It loops in a column, a statement long enough to wrap onto several lines of the page.</p><p class="cover" data-pex-framing="">.</p></div>',
  '</main>',
].join('\n'));

/** In the page: each shell mark with words, its kind, whether it is drawn (as VISIBLE), the contrast of its text colour with
 * the first background behind it that is not transparent, and its box. */
const LEGIBLE = `[...document.querySelectorAll('[data-pex-shell]')].filter((element) => element.textContent.trim() !== '').map((element) => {
  const parse = (colour) => (colour.match(/[0-9.]+/g) || []).map(Number);
  const luminance = ([r, g, b]) => [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  let background = [255, 255, 255];
  for (let at = element; at !== null; at = at.parentElement) {
    const value = parse(getComputedStyle(at).backgroundColor);
    if (value.length === 3 || (value.length === 4 && value[3] > 0)) { background = value.slice(0, 3); break; }
  }
  const [light, dark] = [luminance(parse(getComputedStyle(element).color)), luminance(background)].sort((a, b) => b - a);
  const box = element.getBoundingClientRect();
  return { kind: element.getAttribute('data-pex-shell'), contrast: (light + 0.05) / (dark + 0.05), box: { x: box.x, y: box.y, width: box.width, height: box.height }, inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 };
})`;

/** Shell marks that are about the page, not a block: they stand at the page's head or top. */
const PAGE_LEVEL = new Set(['style', 'disclosure', 'navigation', 'authorship']);

const executable = findBrowserExecutable();

/** In the page: whether each element the selector finds is drawn, with no interaction: a box with area, visible, opaque, and
 * no ancestor that hides it or is a closed disclosure. */
const VISIBLE = (selector: string): string => `[...document.querySelectorAll(${JSON.stringify(selector)})].map((element) => {
  const box = element.getBoundingClientRect();
  let shown = box.width > 0 && box.height > 0;
  for (let at = element; at !== null; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) shown = false;
    if (at.tagName === 'DETAILS' && !at.open) shown = false;
  }
  return { text: element.textContent.replace(/\\s+/g, ' ').trim(), shown, block: element.closest('[data-pex-kind], [data-pex-framing], figure')?.id ?? null };
})`;

describe('PEX-REQ-034: a qualification sits with the statement it qualifies (in the published file)', () => {
  let run: PublishedRun;
  let tree: CheckerElement;
  beforeAll(async () => {
    run = await runWithCandidate({ 'qualified.html': QUALIFIED }, { subject: SUBJECT });
    tree = readHtml(readText(join(run.site, 'pages', 'qualified.html')));
  });

  it('holds each of the four qualifications inside the block of its statement or figure', () => {
    const byId = (id: string): CheckerElement => [...walk(tree)].find((element) => element.attributes['id'] === id)!;
    const found = (block: CheckerElement, selector: string): string[] => {
      const [name, value] = selector.slice(1, -1).split('=') as [string, string | undefined];
      return [...walk(block)].filter((element) => element.attributes[name] !== undefined && (value === undefined || element.attributes[name] === JSON.parse(value)))
        .map((element) => textUnder(element));
    };
    expect(FOUR.map(([id, selector]) => found(byId(id), selector))).toEqual([
      ['only while the process runs'],
      ['no admitted file names an operator'],
      ['Check failed: this reference does not resolve at the pinned commit (path-absent): src/gone.py is not a path at the pinned commit.'],
      ['The figure leaves out what happens when an attempt fails.'],
    ]);
  });

  it('records every qualification of the page as inside a block', () => {
    const checks = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'qualification');
    expect(checks.map((check) => [check['subject'], check['result']])).toEqual([['pages/qualified.html', 'passed']]);
  });

  it('records a condition outside any block as a failed check, and marks it where it stands', async () => {
    const outside = await runWithCandidate({
      'outside.html': page('Outside', '<main><p data-pex-kind="unknown">Unknown: <span data-pex-reason="">nothing says</span>.</p><span data-pex-condition="">only on Tuesdays</span><p data-pex-framing="">End.</p></main>'),
    }, { subject: SUBJECT });
    const failed = (outside.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'qualification');
    expect(failed.map((check) => [check['result'], check['detail']])).toEqual([
      ['failed', 'the qualification (data-pex-condition) stands outside the block of any statement or figure'],
    ]);
    const main = [...walk(readHtml(readText(join(outside.site, 'pages', 'outside.html'))))].find((element) => element.tag === 'main')!;
    const children = main.children.filter((child): child is CheckerElement => typeof child !== 'string');
    const at = children.findIndex((child) => child.attributes['data-pex-condition'] !== undefined);
    expect(children[at + 1]?.attributes['data-pex-check']).toBe('qualification');
  });
});

describe.skipIf(executable === undefined)('PEX-REQ-034: a qualification sits with the statement it qualifies (rendered, no interaction)', () => {
  let browser: Browser;
  let run: PublishedRun;
  let hostile: PublishedRun;
  beforeAll(async () => {
    run = await runWithCandidate({ 'qualified.html': QUALIFIED }, { subject: SUBJECT });
    hostile = await runWithCandidate({
      'qualified.html': QUALIFIED.replace('</head>', '<link rel="stylesheet" href="hostile.css">\n</head>'),
      'covered.html': COVERED.replace('</head>', '<link rel="stylesheet" href="hostile.css">\n</head>'),
      'aligned.html': ALIGNED.replace('</head>', '<link rel="stylesheet" href="hostile.css">\n</head>'),
      'unbroken.html': UNBROKEN.replace('</head>', '<link rel="stylesheet" href="hostile.css">\n</head>'),
      'overflowing.html': OVERFLOWING.replace('</head>', '<link rel="stylesheet" href="hostile.css">\n</head>'),
      'hostile.css': HOSTILE_CSS,
    }, { subject: SUBJECT });
    browser = await launchBrowser(executable!);
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
  });

  const rendered = async <T>(expression: string): Promise<T> => {
    const tab: BrowserPage = await browser.newPage();
    try {
      await prepareOffline(tab);
      await tab.navigate(pathToFileURL(join(run.site, 'pages', 'qualified.html')).href);
      return await tab.evaluate<T>(expression);
    } finally {
      await tab.close();
    }
  };

  it('draws each of the four qualifications inside its block, before any interaction', async () => {
    const results: { text: string; shown: boolean; block: string | null }[][] = [];
    for (const [id, selector] of FOUR) results.push(await rendered(VISIBLE(`#${id} ${selector}`)));
    expect(results.map((found) => found.map((entry) => [entry.block, entry.shown]))).toEqual([
      [['conditional', true]], [['unknown', true]], [['failing', true]], [['figure', true]],
    ]);
  });

  it('draws every mark the shell added with words in it, each block mark inside its block', async () => {
    const marks = await rendered<{ text: string; shown: boolean; block: string | null; kind: string }[]>(
      `${VISIBLE('[data-pex-shell]')}.map((entry, index) => ({ ...entry, kind: document.querySelectorAll('[data-pex-shell]')[index].getAttribute('data-pex-shell') }))`,
    );
    const worded = marks.filter((mark) => mark.text !== '' && !PAGE_LEVEL.has(mark.kind));
    expect(worded.map((mark) => [mark.kind, mark.block])).toEqual([
      ['kind', 'conditional'], ['evidence-route', 'conditional'],
      ['kind', 'unknown'],
      ['kind', 'failing'], ['evidence-route', 'failing'], ['failed-check', 'failing'], ['what-a-check-shows', 'failing'],
      ['kind', 'figure'], ['evidence-routes', 'figure'], ['evidence-route', 'figure'],
    ]);
    expect(marks.filter((mark) => mark.text !== '' && !mark.shown)).toEqual([]);
  });

  /** Opens a published page of `site` offline and runs `inspect` on it. */
  const openOn = async <T>(site: string, name: string, inspect: (tab: BrowserPage) => Promise<T>): Promise<T> => {
    const tab: BrowserPage = await browser.newPage();
    try {
      await prepareOffline(tab);
      await tab.navigate(pathToFileURL(join(site, 'pages', name)).href);
      return await inspect(tab);
    } finally {
      await tab.close();
    }
  };
  const withHostile = <T>(name: string, inspect: (tab: BrowserPage) => Promise<T>): Promise<T> => openOn(hostile.site, name, inspect);

  /** Each worded mark of a page of the hostile run: its kind, and whether its contrast is at least 4.5, it lies inside the page
   * and it draws at least 20 dark pixels. */
  const legibleOn = async (name: string): Promise<[string, boolean, boolean, boolean][]> => {
    const tab: BrowserPage = await browser.newPage();
    try {
      await prepareOffline(tab);
      await tab.navigate(pathToFileURL(join(hostile.site, 'pages', name)).href);
      const marks = await tab.evaluate<{ kind: string; contrast: number; inside: boolean; box: { x: number; y: number; width: number; height: number } }[]>(LEGIBLE);
      const seen: [string, boolean, boolean, boolean][] = [];
      for (const mark of marks) {
        const ink = await inkPixels(tab, { x: Math.max(0, Math.floor(mark.box.x)), y: Math.max(0, Math.floor(mark.box.y)), width: Math.max(1, Math.ceil(mark.box.width)), height: Math.max(1, Math.ceil(mark.box.height)) });
        seen.push([mark.kind, mark.contrast >= 4.5, mark.inside, ink >= 20]);
      }
      return seen;
    } finally {
      await tab.close();
    }
  };

  it('draws every worded mark legibly whatever an admitted stylesheet sets: contrast, place and ink (#1205 review B1)', async () => {
    expect(hostile.record['refused'] ?? (hostile.record['candidates'] as Record<string, unknown>[])[0]!['refused'] ?? []).toEqual([]);
    const seen = await legibleOn('qualified.html');
    {
      expect(seen).toEqual([
        ['disclosure', true, true, true], ['navigation', true, true, true], ['authorship', true, true, true],
        ['kind', true, true, true], ['evidence-route', true, true, true],
        ['kind', true, true, true],
        ['kind', true, true, true], ['evidence-route', true, true, true], ['failed-check', true, true, true], ['what-a-check-shows', true, true, true],
        ['kind', true, true, true], ['evidence-routes', true, true, true], ['evidence-route', true, true, true],
      ]);
    }
  });

  it('draws the marks of an earlier flex or grid item, or block, above a later box painted over it (#1205 recheck B1b)', async () => {
    expect(await legibleOn('covered.html')).toEqual([
      ['disclosure', true, true, true], ['navigation', true, true, true], ['authorship', true, true, true],
      ['kind', true, true, true], ['evidence-route', true, true, true],
      ['kind', true, true, true], ['evidence-route', true, true, true],
      ['kind', true, true, true], ['evidence-route', true, true, true],
    ]);
  });

  it('draws the marks of a safely aligned, hairline, unbroken or raised statement legibly, in the shell\'s own face (#1205 second recheck)', async () => {
    const pageLevel: [string, boolean, boolean, boolean][] = [['disclosure', true, true, true], ['navigation', true, true, true], ['authorship', true, true, true]];
    const failing: [string, boolean, boolean, boolean][] = [
      ['kind', true, true, true], ['evidence-route', true, true, true], ['failed-check', true, true, true], ['what-a-check-shows', true, true, true],
    ];
    expect(await legibleOn('aligned.html')).toEqual([...pageLevel, ...failing, ['kind', true, true, true], ['evidence-route', true, true, true]]);
    expect(await legibleOn('unbroken.html')).toEqual([...pageLevel, ...failing]);
    const faces: string[] = [];
    for (const name of ['aligned.html', 'unbroken.html']) {
      faces.push(...await withHostile(name, (tab) => tab.evaluate<string[]>(`[...document.querySelectorAll('[data-pex-shell]')]
        .filter((element) => element.textContent.trim() !== '')
        .map((element) => { const style = getComputedStyle(element); return [style.fontFamily, style.fontWeight, style.fontStyle, style.whiteSpace].join(' | '); })`)));
    }
    expect([...new Set(faces)]).toEqual(['system-ui, sans-serif | 400 | normal | normal']);
  });

  it('places every failure mark of every published page inside the page\'s scrollable area, both runs (#1205 second recheck)', async () => {
    const placed: string[] = [];
    for (const site of [run.site, hostile.site]) {
      for (const name of readdirSync(join(site, 'pages')).filter((file) => file.endsWith('.html')).sort()) {
        const boxes = await openOn(site, name, (tab) => tab.evaluate<{ x: number; y: number }[]>(`[...document.querySelectorAll('[data-pex-shell="failed-check"], [data-pex-shell="check-not-run"]')]
          .map((element) => { const box = element.getBoundingClientRect(); return { x: box.left + scrollX, y: box.top + scrollY }; })`));
        placed.push(...boxes.map((box) => `${site === run.site ? 'plain' : 'hostile'} ${name}: ${box.x >= 0 && box.y >= 0}`));
      }
    }
    expect(placed).toEqual([
      'plain qualified.html: true',
      'hostile aligned.html: true',
      'hostile overflowing.html: true',
      'hostile qualified.html: true',
      'hostile unbroken.html: true',
    ]);
  });
});
