import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { depthInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
/** The page's state as a reader sees it: each depth wrapper's depth and whether it displays, the text of each displayed state sentence,
 * whether `q1`'s heading and answer display, whether the `30 seconds` link is outlined, the legend's switch order and the element count. */
const STATE = `(() => { const shown = e => getComputedStyle(e).display !== "none" && e.getClientRects().length > 0;
  const legend = document.querySelector(".reading-legend");
  const after = [...legend.children].slice([...legend.children].indexOf(legend.querySelector(".view-switch")) + 1, [...legend.children].indexOf(legend.querySelector(".view-switch")) + 7);
  return { wrappers: [...document.querySelectorAll("[data-depth]")].map(w => w.dataset.depth + (shown(w) ? " shown" : " hidden")),
    states: [...document.querySelectorAll(".depth-state")].filter(shown).map(p => p.textContent),
    subsection: [shown(document.querySelector("#subsection-q1 > h3")), shown(document.querySelector("#subsection-q1 > .subsection-answer"))],
    outlined: getComputedStyle(document.querySelector('.depth-switch a[href="#depth-1"]')).outlineStyle !== "none",
    legend: after.map(e => e.id ? e.tagName + "#" + e.id : e.tagName + "." + e.className + (e.dataset.depthState ? e.dataset.depthState : "")),
    elements: document.getElementsByTagName("*").length, displayed: [...document.querySelectorAll("main *")].flatMap((e, i) => (shown(e) && e.closest(".depth-state") === null ? [i] : [])) }; })()`;
type State = { wrappers: string[]; states: string[]; subsection: boolean[]; outlined: boolean; legend: string[]; elements: number; displayed: number[] };

const ALL = ['2 shown', '1 shown', '2 shown', '3 shown'];
const ONE = 'Showing the 30-second read. Hidden at this depth: 2 blocks, 1 figure. Choose everything to show them.';
const TWO = 'Showing the 5-minute read. Hidden at this depth: 1 block, 0 figures. Choose everything to show them.';
const LEGEND = ['SPAN#evidence-view', 'P.depth-switch', 'SPAN#depth-1', 'SPAN#depth-2', 'P.depth-state1', 'P.depth-state2'];

// syzygy-3efd.51 (REQ-polaris-generation-034 version 2.65, the scenario "The depth switch works with no script", over the first depth
// scenario's page): opened from disk with the pages' own CSP, which admits no script, at 1440 and 390 px. With no fragment everything
// shows; `#depth-1` hides depths 2 and 3, shows its counted state sentence and outlines its link; activating `q1`'s contents item, or
// opening `#block-p3`, shows everything again; `#depth-2` hides depth 3 alone; the evidence view hides nothing; print at `#depth-1` lays out
// every wrapper and no state sentence. Each depth shows a strict superset of the one before, and no state adds or removes an element.
it.skipIf(executable === undefined)('switches depth by :target alone, counts what it hides, and shows everything after any followed link and in print', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-depth-browser-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(depthInput('plain')).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    const index = pathToFileURL(join(directory, 'index.html')).href;
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      for (const width of [1440, 390]) {
        await page.setViewport(width, 900);
        // Each state opens fresh: a navigation to the same document's other fragment fires no load event.
        const at = async (fragment: string): Promise<State> => { await page.navigate('about:blank'); await page.navigate(`${index}${fragment}`); return page.evaluate<State>(STATE); };
        const none = await at('');
        expect(await page.evaluate('document.scripts.length'), `${width}`).toBe(0);
        const csp = await page.evaluate<string>('document.querySelector(\'meta[http-equiv="Content-Security-Policy"]\').content');
        expect(csp, `${width}`).not.toMatch(/script-src[^;]*'(?:self|unsafe-inline)'/u);
        expect(none, `${width}`).toMatchObject({ wrappers: ALL, states: [], subsection: [true, true], outlined: false, legend: LEGEND });

        const one = await at('#depth-1');
        expect(one, `${width}`).toMatchObject({ wrappers: ['2 hidden', '1 shown', '2 hidden', '3 hidden'], states: [ONE], subsection: [true, true], outlined: true, legend: LEGEND });
        // Activating q1's contents item follows a link, so the depth target is no longer the fragment: everything shows.
        await page.evaluate('document.querySelector(\'nav.page-contents a[href="#subsection-q1"]\').focus()');
        await page.press('Enter');
        await page.evaluate('new Promise(resolve => setTimeout(resolve, 300))');
        expect(await page.evaluate('location.hash'), `${width}`).toBe('#subsection-q1');
        expect(await page.evaluate<State>(STATE), `${width}`).toMatchObject({ wrappers: ALL, states: [], subsection: [true, true], outlined: false });

        const block = await at('#block-p3');
        expect(block, `${width}`).toMatchObject({ wrappers: ALL, states: [], subsection: [true, true] });
        const two = await at('#depth-2');
        expect(two, `${width}`).toMatchObject({ wrappers: ['2 shown', '1 shown', '2 shown', '3 hidden'], states: [TWO], subsection: [true, true], outlined: false });
        const evidence = await at('#evidence-view');
        expect(evidence, `${width}`).toMatchObject({ wrappers: ALL, states: [] });

        // No state adds or removes an element, and the set of elements each depth displays includes the set the one before displays and
        // holds at least one more: 30 seconds within 5 minutes within everything, by each `main` element's index. A depth's own state
        // sentence says which depth is chosen and is shown at that depth alone, so it is the one element these sets leave out.
        for (const state of [one, block, two, evidence]) expect(state.elements, `${width}`).toBe(none.elements);
        for (const [smaller, larger] of [[one, two], [two, none]] as const) {
          expect(smaller.displayed.filter(i => !larger.displayed.includes(i)), `${width}`).toEqual([]);
          expect(larger.displayed.length, `${width}`).toBeGreaterThan(smaller.displayed.length);
        }

        await at('#depth-1');
        await page.emulateMedia('print');
        expect(await page.evaluate<State>(STATE), `${width}`).toMatchObject({ wrappers: ALL, states: [] });
        await page.emulateMedia('');
      }
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
