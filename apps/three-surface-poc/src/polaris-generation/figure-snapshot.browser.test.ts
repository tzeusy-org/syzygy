import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { renderLocalDossier } from './dossier-site.js';
import { captureFigure, decodeRenderInput, figureShapes, snapshotFigures } from './figure-snapshot.js';

const executable = findBrowserExecutable();
const FIXTURE = new URL('../../../../scripts/fixtures/figure-readability/rust-cli-render-input.json', import.meta.url);
const GRADER = new URL('../../../../packages/polaris-dossier/src/figure-readability.ts', import.meta.url);

/** A PNG's width and height, from its IHDR chunk. */
const pngSize = (png: Uint8Array): [number, number] => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return [view.getUint32(16), view.getUint32(20)];
};

// syzygy-3efd.65: the one stored figure, the rust-cli synthetic shape's diagram, rendered by the dossier renderer, opened from disk at
// 1440 px with the page's own CSP and captured to a PNG whose model is the figure's own boxes and arrows; an exact transcription of it
// grades 1 for both sets.
it.skipIf(executable === undefined)('renders the stored figure to a PNG named by its model', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-figure-snapshot-browser-'));
  let browser: Browser | undefined;
  try {
    const input = decodeRenderInput(await readFile(FIXTURE, 'utf8')) as Parameters<typeof renderLocalDossier>[0];
    const { files } = renderLocalDossier(input);
    for (const [path, content] of files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    const site = `${pathToFileURL(directory).href}/`;
    const [first, ...rest] = await snapshotFigures(page, site, files, figureShapes(input.local.draft));
    expect(rest).toEqual([]);
    if (first === undefined || !('png' in first)) throw new Error(`no snapshot: ${JSON.stringify(first)}`);
    expect(first.page).toBe('index.html');
    expect([...first.png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // The drawing is 248 by 526 px (a stacked four-box chain), and the clip adds 16 px a side.
    expect(pngSize(first.png)).toEqual([280, 558]);
    expect(await page.evaluate('document.scripts.length')).toBe(0);
    expect(await page.evaluate('innerWidth')).toBe(1440);
    const { image, ...model } = first.model;
    expect(image).toMatch(/^[0-9a-f]{64}$/u);
    expect(model).toEqual({
      format: 'polaris-figure-model/1', figure: 'main',
      boxes: [{ id: 'node-0', label: 'Arguments' }, { id: 'node-1', label: 'Directory walk' }, { id: 'node-2', label: 'Matcher' }, { id: 'node-3', label: 'Printer' }],
      arrows: [
        { id: 'edge-0', from: 'node-0', to: 'node-1', label: 'hands the pattern to' },
        { id: 'edge-1', from: 'node-1', to: 'node-2', label: 'feeds each file to' },
        { id: 'edge-2', from: 'node-2', to: 'node-3', label: 'sends matches to' },
        { id: 'edge-skip', from: 'node-0', to: 'node-2', label: 'skips ignored paths for' },
      ],
    });
    // The same render captured again gives the same bytes on this machine.
    const [again] = await snapshotFigures(page, site, files, figureShapes(input.local.draft));
    expect(again !== undefined && 'model' in again && again.model.image).toBe(image);
    const { gradeTranscription } = (await import(GRADER.href)) as typeof import('../../../../packages/polaris-dossier/src/figure-readability.js');
    const score = gradeTranscription(first.model, {
      format: 'polaris-figure-transcription/1', image, session: { id: 'test-key', reader: 'human', model: null },
      boxes: ['Arguments', 'Directory walk', 'Matcher', 'Printer'],
      arrows: [{ from: 'Arguments', to: 'Directory walk' }, { from: 'Directory walk', to: 'Matcher' }, { from: 'Matcher', to: 'Printer' }, { from: 'Arguments', to: 'Matcher' }],
    });
    expect(score.outcome === 'scored' && [score.boxes.recall.value, score.boxes.precision.value, score.arrows.recall.value, score.arrows.precision.value]).toEqual([1, 1, 1, 1]);
    // A drawing the page does not show (its text form at a narrow width) is not captured; nor is an empty clip.
    await page.evaluate(`document.querySelector('#figure-main .diagram-scroll svg').style.display = 'none'`);
    expect(await captureFigure(page, 'main', 0)).toBeUndefined();
    await page.evaluate(`document.querySelector('#figure-main .diagram-scroll').style.display = 'none'`);
    expect(await captureFigure(page, 'main')).toBeUndefined();
    // A figure no page draws has no snapshot, with its reason.
    expect(await snapshotFigures(page, site, files, [{ figure: 'absent', boxes: [], arrows: [] }])).toEqual([{ figure: 'absent', page: null, missing: 'no-page' }]);
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
