import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { stateFigureInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
/** The page as a reader sees it: whether it scrolls sideways, and the displayed state of the state figure's drawing and phone form. */
const STATE = `(() => { const forms = document.querySelector('figure[data-figure-kind="state"] .figure-forms');
  return { sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth, width: forms.dataset.figureWidth,
    drawing: getComputedStyle(forms.querySelector(".figure-drawing")).display, stepper: getComputedStyle(forms.querySelector(".figure-stepper")).display,
    scripts: document.scripts.length }; })()`;
type State = { sideways: boolean; width: string; drawing: string; stepper: string; scripts: number };

// syzygy-3efd.63 (REQ-polaris-generation-034 version 2.67, the scenario "A state figure shows its drawing wide and its list narrow, with no
// script", over the first state-figure scenario's figure): opened from disk with the pages' own CSP, which admits no script. At 1440 the
// drawing is displayed and the phone form is not; at 390 the phone form is displayed and the drawing is not; in print exactly one of the
// two is; and at no width does the page scroll sideways.
it.skipIf(executable === undefined)('shows the drawing wide and the transition list narrow, by its own width rule, with no script', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-state-browser-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(stateFigureInput()).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      const at = async (): Promise<State> => { await page.navigate('about:blank'); await page.navigate(pathToFileURL(join(directory, 'index.html')).href); return page.evaluate<State>(STATE); };
      await page.setViewport(1440, 900);
      expect(await at()).toEqual({ sideways: false, width: '504', drawing: 'block', stepper: 'none', scripts: 0 });
      await page.setViewport(390, 900);
      expect(await at()).toEqual({ sideways: false, width: '504', drawing: 'none', stepper: 'block', scripts: 0 });
      await page.setViewport(1440, 900);
      await page.emulateMedia('print');
      const printed = await at();
      expect(printed.sideways).toBe(false);
      expect([printed.drawing, printed.stepper].filter((display) => display !== 'none')).toHaveLength(1);
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
