import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser, type BrowserPage } from '../cdp-browser.js';
import { htmlFiguresInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
/** Per HTML figure: its identity, its kind, its box's width and whether the box scrolls sideways. */
const BOXES = `[...document.querySelectorAll("figure[data-figure-kind]")].map(f => { const box = f.querySelector(".figure-html");
  return { id: f.id, kind: f.dataset.figureKind, box: box.clientWidth, overflow: box.scrollWidth > box.clientWidth }; })`;
/** A matrix as a sighted reader sees it: whether its head row and its matrix-column texts show, its first row's cell texts, and whether
 * its first two cells stand one under the other. */
const MATRIX = (id: string): string => `(() => { const t = document.querySelector("#figure-${id} .figure-matrix"), head = t.querySelector("thead").getBoundingClientRect();
  return { headShown: head.width > 1 && head.height > 1, columnShown: [...new Set([...t.querySelectorAll(".matrix-column")].map(s => getComputedStyle(s).display !== "none"))],
    cells: [...t.querySelector("tbody tr").querySelectorAll("td")].map(td => td.innerText.replace(/\\s+/g, " ").trim()),
    stacked: (() => { const [a, b] = t.querySelectorAll("tbody td"); return b.getBoundingClientRect().top >= a.getBoundingClientRect().bottom; })() }; })()`;
/** Whether an element's right edge stays within its figure's box, and whether its text can be selected. */
const WITHIN = (selector: string): string => `(() => { const e = document.querySelector(${JSON.stringify(selector)}), box = e.closest(".figure-html");
  return { within: e.getBoundingClientRect().right <= box.getBoundingClientRect().right + 0.5, select: getComputedStyle(e).userSelect }; })()`;

/** The accessibility tree's table named `name`: each row's children as role and name, in order, read from the browser's own computation. */
async function matrixTree(page: BrowserPage, name: string): Promise<string[][]> {
  const nodes = await page.axTree();
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const table = nodes.find((node) => node.role === 'table' && !node.ignored && node.name.trim() === name);
  if (table === undefined) throw new Error(`no table named ${name} in the accessibility tree`);
  const rows: string[][] = [];
  const visit = (id: string): void => {
    const node = byId.get(id);
    if (node === undefined) return;
    if (node.role === 'row') { rows.push(node.childIds.map((child) => byId.get(child)).filter((c) => c !== undefined && !c.ignored).map((c) => `${c!.role}:${c!.name.trim()}`)); return; }
    node.childIds.forEach(visit);
  };
  table.childIds.forEach(visit);
  return rows;
}

const IDS = ['figure-header', 'figure-layers', 'figure-history', 'figure-stores', 'figure-wide', 'figure-eras', 'figure-grid'];
const KINDS = ['record', 'stack', 'timeline', 'matrix', 'record', 'timeline', 'matrix'];
/** The widths the reflow scenario opens the dossier at, with the width of the column (each figure's box) there: 1440 and 390 px, and the
 * two viewports at which the box is 480 px, the narrowest that shows a matrix's table, and 479, the widest that shows its blocks. */
const WIDTHS = [{ viewport: 1440, box: 966, table: true }, { viewport: 609, box: 480, table: true }, { viewport: 608, box: 479, table: false }, { viewport: 390, box: 261, table: false }];

// syzygy-3efd.62 (REQ-polaris-generation-034 version 2.62, the scenario "HTML figures reflow with no sideways scroll", over its fixture):
// opened from disk with the pages' own CSP, which admits no script. At each width no HTML figure's box and no page scrolls sideways, even for
// a 120-letter unbroken label and `when`, a 32-field record and a five-column, 20-row matrix; a matrix shows its table with its box at 480 px
// or wider and one block per row below, and at 1440 and 390 px the accessibility tree keeps the table, named by its caption, each cell in the
// row its row header heads and at its column header's place.
it.skipIf(executable === undefined)('reflows the HTML figures with no sideways scroll at 1440, 480, 479 and 390 px of box, the matrix keeping its table semantics', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-html-figures-browser-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(htmlFiguresInput()).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    const tree = [['cell:', 'columnheader:SQLite', 'columnheader:Postgres'], ['rowheader:Concurrent writers', 'cell:One', 'cell:Many']];
    try {
      for (const { viewport, box, table } of WIDTHS) {
        await page.setViewport(viewport, 900);
        await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
        expect(await page.evaluate('document.scripts.length'), `${viewport}`).toBe(0);
        expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), `${viewport}`).toBe(true);
        expect(await page.evaluate(BOXES), `${viewport}`).toEqual(IDS.map((id, k) => ({ id, kind: KINDS[k], box, overflow: false })));
        const stores = await page.evaluate(MATRIX('stores')) as { cells: string[] };
        expect(stores, `${viewport}`).toEqual(table
          ? { headShown: true, columnShown: [false], cells: ['One', 'Many'], stacked: false }
          : { headShown: false, columnShown: [true], cells: ['SQLite One', 'Postgres Many'], stacked: true });
        expect(await page.evaluate(MATRIX('grid')), `${viewport}`).toEqual(table
          ? { headShown: true, columnShown: [false], cells: ['Answer 1.1', 'Answer 1.2', 'Answer 1.3', 'Answer 1.4', 'Answer 1.5'], stacked: false }
          : { headShown: false, columnShown: [true], cells: ['Option 1 Answer 1.1', 'Option 2 Answer 1.2', 'Option 3 Answer 1.3', 'Option 4 Answer 1.4', 'Option 5 Answer 1.5'], stacked: true });
        // The long unbroken label and `when` wrap within their box rather than widening it, and stay text a reader can select.
        expect(await page.evaluate(WITHIN('#figure-wide .figure-record>li')), `${viewport}`).toEqual({ within: true, select: 'auto' });
        expect(await page.evaluate(WITHIN('#figure-eras .timeline-when')), `${viewport}`).toEqual({ within: true, select: 'auto' });
        if (viewport === 1440 || viewport === 390) expect(await matrixTree(page, 'Stores'), `${viewport}`).toEqual(tree);
        if (viewport === 390) expect(await page.evaluate('document.querySelector("#figure-stores .figure-matrix tbody th").innerText.trim()')).toBe('Concurrent writers');
        if (viewport === 1440) {
          // The form's text is 13 px page text a reader can select; a field's border is dashed for Inferred and dotted for Unknown.
          expect(await page.evaluate(`(() => { const [a, , c] = document.querySelectorAll("#figure-header .figure-record>li"); return [getComputedStyle(a).fontSize, getComputedStyle(a).userSelect,
            getComputedStyle(a).borderTopStyle, getComputedStyle(c).borderTopStyle]; })()`)).toEqual(['13px', 'auto', 'dashed', 'dotted']);
        }
      }
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
