import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { walkInput, zoomInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();

type Page = Awaited<ReturnType<Browser['newPage']>>;

/**
 * Puts the pointer over an element and returns where (syzygy-3efd.101). Scrolling the element into view moves it at once for the page's
 * script, but a pointer event is hit-tested against the frame the compositor last presented: under load, a move sent before a frame with
 * the new scroll was presented landed on the next item and hovered it instead (1 of 54 runs, the second item's move hovering the third).
 * So this waits on state, never on time: two animation frames after scrolling, a rect that no longer moves, and then, after the move, the
 * element itself matching `:hover`. Each attempt that finds the element still moving, or not hovered, starts again; twenty fail the test,
 * naming the element under the point.
 */
async function hover(page: Page, selector: string, left?: number): Promise<number[]> {
  const point = `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return [r.left + ${left === undefined ? 'r.width / 2' : left}, r.top + r.height / 2]; })()`;
  let under = '';
  for (let attempt = 0; attempt < 20; attempt++) {
    await page.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: "center", behavior: "instant" })`);
    await page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const at = await page.evaluate<number[]>(point);
    await page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const still = await page.evaluate<number[]>(point);
    if (at[0] !== still[0] || at[1] !== still[1]) continue;
    await page.mouseMove(at[0]!, at[1]!);
    if (await page.evaluate<boolean>(`document.querySelector(${JSON.stringify(selector)}).matches(":hover")`)) return at;
    under = await page.evaluate<string>(`(() => { const e = document.elementFromPoint(${at[0]}, ${at[1]}); return e ? e.outerHTML.slice(0, 120) : "nothing"; })()`);
  }
  throw new Error(`the pointer never hovered ${selector}; under its centre: ${under}`);
}

// syzygy-3efd.88 (REQ-polaris-generation-034 version 2.40): the walked reading flow opened from disk with the pages' own CSP, which admits
// no script, as a reader opens a dossier. Following a step's link makes that step's box, and no other, the page's target, outlined by the
// stylesheet's `:target` rule in a dashed line (a shape, not a colour alone); the next Tab reaches that box's own source link.
it.skipIf(executable === undefined)('highlights a step\'s box by :target with no script, and the next Tab reaches its source link', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-walk-browser-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(walkInput()).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      await page.setViewport(1440, 900);
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
      expect(await page.evaluate('document.scripts.length')).toBe(0);
      // Tab order: the boxes' source links in the drawing's node order, then (version 2.58) the four edge boxes' links in edge order, then the
      // walk's list in step order.
      expect(await page.evaluate(`[...document.querySelectorAll("#figure-flow a")].filter(a => !a.closest("details")).map(a => a.getAttribute("href"))`)).toEqual([
        'sources/6e042a3d943e7663eb4d591e.html#exact-text', 'sources/6e042a3d943e7663eb4d591e.html#L1', 'sources/6e042a3d943e7663eb4d591e.html#exact-text',
        'sources/6e042a3d943e7663eb4d591e.html#exact-text', ...Array(4).fill('sources/6e042a3d943e7663eb4d591e.html#exact-text'), '#walk-flow-1', '#block-forms', '#walk-flow-2', '#block-forms', '#walk-flow-3', '#block-forms']);
      // From the first item's paragraph link, one Tab reaches the second item's first link; Enter follows it.
      await page.evaluate('document.querySelector(".figure-walk li:nth-child(1) .walk-text").focus()');
      await page.press('Tab');
      expect(await page.evaluate('document.activeElement.getAttribute("href")')).toBe('#walk-flow-2');
      await page.press('Enter');
      await page.evaluate('new Promise(resolve => setTimeout(resolve, 100))');
      expect(await page.evaluate('location.hash')).toBe('#walk-flow-2');
      expect(await page.evaluate('[...document.querySelectorAll(":target")].map(e => e.id)')).toEqual(['walk-flow-2']);
      expect(await page.evaluate(`(() => { const box = getComputedStyle(document.querySelector("#walk-flow-2")), other = getComputedStyle(document.querySelector("#walk-flow-1"));
        return [box.outlineStyle, box.outlineWidth, other.outlineStyle]; })()`)).toEqual(['dashed', '3px', 'none']);
      // The box lies over its node's rect, and the drawing shows through it.
      expect(await page.evaluate(`(() => { const box = document.querySelector("#walk-flow-2").getBoundingClientRect(), rect = [...document.querySelectorAll("#figure-flow svg g.node rect")][4].getBoundingClientRect();
        return [box.left === rect.left, box.top === rect.top, box.width, box.height, getComputedStyle(document.querySelector("#walk-flow-2")).backgroundColor]; })()`)).toEqual([true, true, 200, 56, 'rgba(0, 0, 0, 0)']);
      await page.press('Tab');
      expect(await page.evaluate('[document.activeElement.className, document.activeElement.parentElement.id]')).toEqual(['walk-source', 'walk-flow-2']);
      // No fragment target the walk adds or links lies in a collapsible section.
      expect(await page.evaluate('[...document.querySelectorAll("[id^=walk-], #block-forms")].filter(e => e.closest("details")).length')).toBe(0);
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);

// syzygy-3efd.34 (REQ-polaris-generation-034 version 2.58): a walk's steps and its figure's elements mark each other with no script, by
// `:has()`. The walked reading flow opened from disk: focus on a step's list item outlines that step's box and no other, focus on a box's
// source link outlines its item, and the pointer does the same in each direction; an edge box over a cited edge label takes the pointer and
// links the cited lines. A keyboard sweep of every link in the figure, well inside Chrome's navigation budget (no navigation at all, and
// fewer than 200 key presses), finds the pairing at each stop.
it.skipIf(executable === undefined)('ties each step and its box both ways under focus and pointer, and links edge labels, with no script', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-walk-pairing-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(walkInput()).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      await page.setViewport(1440, 900);
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
      expect(await page.evaluate('document.scripts.length')).toBe(0);
      const outlines = `[1, 2, 3].map(n => [getComputedStyle(document.querySelector("#walk-flow-" + n)).outlineStyle,
        getComputedStyle(document.querySelector("#figure-flow .figure-walk>li:nth-child(" + n + ")")).outlineStyle])`;
      // At rest nothing is outlined.
      expect(await page.evaluate(outlines)).toEqual([['none', 'none'], ['none', 'none'], ['none', 'none']]);
      // Focus on the first item's step link outlines the first box alone, in a dashed line.
      await page.evaluate('document.querySelector("#figure-flow .figure-walk>li:nth-child(1) a").focus()');
      expect(await page.evaluate(outlines)).toEqual([['dashed', 'none'], ['none', 'none'], ['none', 'none']]);
      // Focus on the first box's source link outlines the first item alone.
      await page.evaluate('document.querySelector("#walk-flow-1 .walk-source").focus()');
      expect(await page.evaluate(outlines)).toEqual([['none', 'dashed'], ['none', 'none'], ['none', 'none']]);
      await page.evaluate('document.activeElement.blur()');
      // The pointer over the second item outlines the second box; over the second box it outlines the second item.
      await hover(page, '#figure-flow .figure-walk>li:nth-child(2)');
      expect(await page.evaluate(outlines)).toEqual([['none', 'none'], ['dashed', 'none'], ['none', 'none']]);
      await hover(page, '#walk-flow-2');
      expect((await page.evaluate<string[][]>(outlines)).map((pair) => pair[1])).toEqual(['none', 'dashed', 'none']);
      // The first edge box lies over the first edge label the drawing draws, takes the pointer, is outlined, and links the cited lines.
      expect(await page.evaluate(`(() => { const box = document.querySelector("#figure-flow .walk-edge").getBoundingClientRect(), rect = document.querySelector("#figure-flow svg rect.edge-label").getBoundingClientRect();
        return [Math.abs(box.left - rect.left) < 0.5, Math.abs(box.top - rect.top) < 0.5, Math.abs(box.width - rect.width) < 0.5, Math.abs(box.height - rect.height) < 0.5]; })()`)).toEqual([true, true, true, true]);
      const at = await hover(page, '#figure-flow .walk-edge');
      expect(await page.evaluate(`(() => { const e = document.querySelector("#figure-flow .walk-edge"), s = getComputedStyle(e);
        return [document.elementFromPoint(${at[0]}, ${at[1]}).closest(".walk-edge") === e, s.outlineStyle, s.backgroundColor, e.querySelector("a").getAttribute("href")]; })()`))
        .toEqual([true, 'solid', 'rgba(0, 0, 0, 0)', 'sources/6e042a3d943e7663eb4d591e.html#exact-text']);
      await page.mouseMove(1, 1);
      // The keyboard sweep: from a tabbable placed before the figure, Tab through every link of the figure, reading the pairing at each stop.
      await page.evaluate(`(() => { const start = document.createElement("a"); start.href = "#start"; start.id = "start"; start.textContent = "start";
        const figure = document.querySelector("#figure-flow"); figure.parentNode.insertBefore(start, figure); start.focus(); })()`);
      const links = await page.evaluate<number>('[...document.querySelectorAll("#figure-flow a")].filter(a => !a.closest("details")).length');
      const stops: string[] = [];
      let presses = 0;
      for (; presses < links; presses++) {
        await page.press('Tab');
        stops.push(await page.evaluate<string>(`(() => { const a = document.activeElement, box = a.closest(".walk-node"), edge = a.closest(".walk-edge"), item = a.closest(".figure-walk>li");
          const o = ${outlines}; const marked = o.flatMap((pair, k) => pair.map((style, side) => style === "dashed" ? (side ? "item" : "box") + (k + 1) : "")).filter(Boolean).join("+");
          return (box ? box.id || "node" : edge ? "edge" : item ? "item" : "other") + ":" + marked; })()`));
      }
      expect(presses).toBeLessThan(200);
      expect(await page.evaluate('location.hash')).toBe('');
      expect(stops).toEqual(['node:', 'walk-flow-1:item1', 'node:', 'walk-flow-2:item2', 'edge:', 'edge:', 'edge:', 'edge:',
        'item:box1', 'item:box1', 'item:box2', 'item:box2', 'item:box3', 'item:box3']);
      expect(await page.evaluate('document.scripts.length')).toBe(0);
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);

// R-WALKCOV-SPEC-1 finding 1 (version 2.58): a step box that also holds a zoom link of version 2.50 outlines its item while its `walk-source`
// link holds the focus, and not while the zoom link does; the item still outlines the box, and the pointer over the box outlines the item.
it.skipIf(executable === undefined)('outlines a step\'s item from its box\'s source link, never from the zoom link the box also holds', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-walk-zoom-pairing-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(zoomInput(true)).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      await page.setViewport(1440, 900);
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
      expect(await page.evaluate('document.scripts.length')).toBe(0);
      const item = 'getComputedStyle(document.querySelector("#figure-flow .figure-walk>li:nth-child(1)")).outlineStyle';
      // Step 1's box holds both links.
      expect(await page.evaluate('[...document.querySelectorAll("#walk-flow-1 a")].map(a => a.className)')).toEqual(['walk-source', 'zoom-link']);
      await page.evaluate('document.querySelector("#walk-flow-1 .zoom-link").focus()');
      expect(await page.evaluate('document.activeElement.className')).toBe('zoom-link');
      expect(await page.evaluate(item)).toBe('none');
      await page.evaluate('document.querySelector("#walk-flow-1 .walk-source").focus()');
      expect(await page.evaluate(item)).toBe('dashed');
      await page.evaluate('document.activeElement.blur()');
      expect(await page.evaluate(item)).toBe('none');
      await hover(page, '#walk-flow-1', 8);
      expect(await page.evaluate(item)).toBe('dashed');
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
