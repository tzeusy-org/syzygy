import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { exampleInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
/** The page as a reader sees it: whether it or its ribbon scrolls sideways, each ribbon link's weight and underline, the target's id, the
 * displayed state of `e3`'s depth wrapper and of the passed-by sentence. */
const STATE = `(() => { const ribbon = document.querySelector(".example-ribbon"); const target = document.querySelector(":target");
  const wrapper = document.querySelector("#block-e3")?.closest("[data-depth]"); const passed = document.querySelector(".example-passes-by");
  return { sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth, ribbonSideways: ribbon.scrollWidth > ribbon.clientWidth,
    links: [...ribbon.querySelectorAll("a")].map(a => (a.closest(".example-here") ? "here " : "other ") + getComputedStyle(a).fontWeight + " " + getComputedStyle(a).textDecorationLine),
    target: target === null ? null : target.id, e3: wrapper ? wrapper.dataset.depth + " " + getComputedStyle(wrapper).display : null,
    passedBy: passed === null ? null : getComputedStyle(passed).display + " " + passed.textContent }; })()`;
type State = { sideways: boolean; ribbonSideways: boolean; links: string[]; target: string | null; e3: string | null; passedBy: string | null };
const PASSED_BY = 'The running example does not pass through this page, by the authoring session\'s report.';
const SAVING = { title: 'Saving one note', steps: [{ block: 'e1', page: 'index.html' }, { block: 'e2', page: 'poles/1.html' }, { block: 'e3', page: 'poles/1.html' }], passedBy: [] };

// syzygy-3efd.54 (REQ-polaris-generation-034 version 2.66, the scenario "The ribbon reflows and its links land with no script", over the
// first running-example scenario's pages, and the passed-by page of the scenario after it): opened from disk with the pages' own CSP,
// which admits no script, at 1440 and 390 px. Neither page nor ribbon scrolls sideways; the items of the steps on the page are set at
// weight 600 or more and underlined, every other ribbon link is not underlined. Activating `Step 3` on the landing page loads the Pole's
// page with `e3` the target; on that page opened at `#depth-1`, which hides depth 3, activating `Step 3` shows `e3`'s depth-3 wrapper.
it.skipIf(executable === undefined)('reflows the ribbon at both widths and lands its links with no script, through reading depth', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-example-browser-'));
  let browser: Browser | undefined;
  try {
    const sites = { saving: renderLocalDossier(exampleInput({ example: SAVING })).files,
      // Twelve steps, the most the schema admits: at 390 px the ribbon's items cannot sit on one line, so it must wrap.
      twelve: renderLocalDossier(exampleInput({ example: { ...SAVING, steps: Array.from({ length: 12 }, (_, k) => SAVING.steps[k % 3]!) } })).files,
      passed: renderLocalDossier(exampleInput({ extra: true, example: { title: 'Saving one note', steps: SAVING.steps.slice(0, 2), passedBy: ['poles/3.html'] } })).files };
    for (const [site, files] of Object.entries(sites)) for (const [path, content] of files) {
      await mkdir(dirname(join(directory, site, path)), { recursive: true });
      await writeFile(join(directory, site, path), content);
    }
    const url = (site: string, path: string): string => pathToFileURL(join(directory, site, path)).href;
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      for (const width of [1440, 390]) {
        await page.setViewport(width, 900);
        const at = async (href: string): Promise<State> => { await page.navigate('about:blank'); await page.navigate(href); return page.evaluate<State>(STATE); };
        const activate = async (label: string): Promise<State> => {
          await page.evaluate(`[...document.querySelectorAll(".example-ribbon a")].find(a => a.textContent.startsWith(${JSON.stringify(label)})).focus()`);
          await page.press('Enter');
          await page.evaluate('new Promise(resolve => setTimeout(resolve, 500))');
          return page.evaluate<State>(STATE);
        };

        const index = await at(url('saving', 'index.html'));
        expect(await page.evaluate('document.scripts.length'), `${width}`).toBe(0);
        expect(index, `${width}`).toMatchObject({ sideways: false, ribbonSideways: false, links: ['here 600 underline', 'other 400 none', 'other 400 none'], passedBy: null });
        const landed = await activate('Step 3');
        expect(await page.evaluate<string>('location.pathname.split("/").slice(-2).join("/") + location.hash'), `${width}`).toBe('poles/1.html#block-e3');
        expect(landed, `${width}`).toMatchObject({ sideways: false, ribbonSideways: false, links: ['other 400 none', 'here 600 underline', 'here 600 underline'], target: 'block-e3', e3: '3 block' });

        expect((await at(`${url('saving', 'poles/1.html')}#depth-1`)).e3, `${width}`).toBe('3 none');
        expect(await activate('Step 3'), `${width}`).toMatchObject({ target: 'block-e3', e3: '3 block' });

        expect(await at(url('twelve', 'poles/1.html')), `${width}`).toMatchObject({ sideways: false, ribbonSideways: false });
        const passed = await at(url('passed', 'poles/3.html'));
        expect(passed, `${width}`).toMatchObject({ sideways: false, ribbonSideways: false, links: ['other 400 none', 'other 400 none'], passedBy: `block ${PASSED_BY}` });
      }
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
