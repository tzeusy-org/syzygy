import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser, type BrowserPage } from '../cdp-browser.js';
import { htmlFiguresInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
/** Per HTML figure: its kind, its box's width and whether the box scrolls sideways. */
const BOXES = `[...document.querySelectorAll("figure[data-figure-kind]")].map(f => { const box = f.querySelector(".figure-html");
  return { kind: f.dataset.figureKind, box: box.clientWidth, overflow: box.scrollWidth > box.clientWidth }; })`;
/** The matrix as a sighted reader sees it: whether its head row and its matrix-column texts show, and each row's block text. */
const MATRIX = `(() => { const t = document.querySelector(".figure-matrix"), head = t.querySelector("thead").getBoundingClientRect();
  return { headShown: head.width > 1 && head.height > 1, columnShown: [...t.querySelectorAll(".matrix-column")].map(s => getComputedStyle(s).display !== "none"),
    cells: [...t.querySelectorAll("tbody td")].map(td => td.innerText.replace(/\\s+/g, " ").trim()),
    stacked: (() => { const [a, b] = t.querySelectorAll("tbody td"); return b.getBoundingClientRect().top >= a.getBoundingClientRect().bottom; })() }; })()`;

/** The accessibility tree's matrix: each row's children as role and name, in order, read from the browser's own computation. */
async function matrixTree(page: BrowserPage): Promise<string[][]> {
  const nodes = await page.axTree();
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const table = nodes.find((node) => node.role === 'table' && !node.ignored);
  if (table === undefined) throw new Error('no table in the accessibility tree');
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

// syzygy-3efd.62 (REQ-polaris-generation-034 version 2.62): opened from disk with the pages' own CSP, which admits no script. At 1440 px and at
// 390 px no HTML figure's box and no page scrolls sideways; the matrix shows its table at 1440 and one block per row at 390, and at both widths
// the accessibility tree keeps its table, each cell in the row its row header heads and at its column header's place.
it.skipIf(executable === undefined)('reflows the four HTML figures at 1440 and 390 px with no sideways scroll, the matrix keeping its table semantics', async () => {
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
      await page.setViewport(1440, 900);
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
      expect(await page.evaluate('document.scripts.length')).toBe(0);
      expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);
      expect(await page.evaluate(BOXES)).toEqual([
        { kind: 'record', box: 966, overflow: false }, { kind: 'stack', box: 966, overflow: false },
        { kind: 'timeline', box: 966, overflow: false }, { kind: 'matrix', box: 966, overflow: false }]);
      expect(await page.evaluate(MATRIX)).toEqual({ headShown: true, columnShown: [false, false], cells: ['One', 'Many'], stacked: false });
      // The form's text is 13 px page text a reader can select; a field's border is dashed for Inferred and dotted for Unknown.
      expect(await page.evaluate(`(() => { const [a, , c] = document.querySelectorAll(".figure-record>li"); return [getComputedStyle(a).fontSize, getComputedStyle(a).userSelect,
        getComputedStyle(a).borderTopStyle, getComputedStyle(c).borderTopStyle]; })()`)).toEqual(['13px', 'auto', 'dashed', 'dotted']);
      expect(await matrixTree(page)).toEqual(tree);

      await page.setViewport(390, 900);
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
      expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);
      expect(await page.evaluate(BOXES)).toEqual([
        { kind: 'record', box: 261, overflow: false }, { kind: 'stack', box: 261, overflow: false },
        { kind: 'timeline', box: 261, overflow: false }, { kind: 'matrix', box: 261, overflow: false }]);
      expect(await page.evaluate(MATRIX)).toEqual({ headShown: false, columnShown: [true, true], cells: ['SQLite One', 'Postgres Many'], stacked: true });
      expect(await page.evaluate('document.querySelector(".figure-matrix tbody th").innerText.trim()')).toBe('Concurrent writers');
      expect(await matrixTree(page)).toEqual(tree);
      // The long field label wraps within its box rather than widening it.
      expect(await page.evaluate('(() => { const li = [...document.querySelectorAll(".figure-record>li")].at(-1), box = li.closest(".figure-html"); return li.getBoundingClientRect().right <= box.getBoundingClientRect().right + 0.5; })()')).toBe(true);
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
