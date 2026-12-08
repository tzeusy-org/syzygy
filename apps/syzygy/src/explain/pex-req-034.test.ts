// PEX-REQ-034 — A qualification sits with the statement it qualifies. A checker publishes a fixture candidate with a conditional
// statement, an Unknown, a failed reference and a figure with a gap statement.
//
// Oracle: for each of the four, the qualification's text is inside the same block as its statement or figure in the published
// file, and is visible in a rendering taken with no interaction. The denominator is the fixture's four qualifications plus every
// mark the shell added. The parser (`readHtml`) and the rendering (Chrome, read through the DevTools protocol with no input
// event sent) are the checker's. A second candidate puts a condition outside any block: the capability records it as a failed
// check and marks it where it stands.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page, readHtml, readText, runWithCandidate, textUnder, walk, type CheckerElement, type PublishedRun } from './publication-fixtures.testkit.js';
import { findBrowserExecutable, launchBrowser, prepareOffline, type Browser, type BrowserPage } from './site-browser.testkit.js';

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

/** Shell marks that are about the page, not a block: they stand at the page's head or top. */
const PAGE_LEVEL = new Set(['style', 'navigation', 'authorship']);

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
  beforeAll(async () => {
    run = await runWithCandidate({ 'qualified.html': QUALIFIED }, { subject: SUBJECT });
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
});
