import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { heroPolesInput, heroPolesZoomInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();

// syzygy-3efd.61 (REQ-polaris-generation-034 version 2.59): the hero's regions, opened from disk with the pages' own CSP, which admits no
// script. Moving the keyboard focus forward from just before the hero reaches node p's Pole link and then node q's, both before any link of
// the hero's list; each shows a dashed outline; each box draws its Pole's 2 px border and shows the Pole's name at its top left in 13 px
// text; following p's link loads the Pole's page, and q's lands on the why section of the landing page.
it.skipIf(executable === undefined)('reaches the hero\'s Pole links first by keyboard, in node order, and each lands on its Pole', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-hero-poles-browser-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(heroPolesInput()).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      await page.setViewport(1440, 900);
      const index = pathToFileURL(join(directory, 'index.html')).href;
      await page.navigate(index);
      expect(await page.evaluate('document.scripts.length')).toBe(0);
      await page.evaluate(`(() => { const start = document.createElement("a"); start.href = "#start"; start.id = "start"; start.textContent = "start";
        const figure = document.querySelector("#figure-overview-figure"); figure.parentNode.insertBefore(start, figure); start.focus(); })()`);
      const active = 'document.activeElement.closest(".walk-layer") === null ? ["list", document.activeElement.className] : [document.activeElement.className, document.activeElement.getAttribute("href"), document.activeElement.textContent]';
      await page.press('Tab');
      expect(await page.evaluate(active)).toEqual(['hero-pole', 'poles/2.html', 'Node p, explained in Words']);
      expect(await page.evaluate('document.activeElement.matches(":focus-visible")')).toBe(true);
      expect(await page.evaluate('(() => { const s = getComputedStyle(document.activeElement); return [s.outlineStyle, s.outlineWidth, s.cursor, s.borderTopWidth, s.borderTopStyle]; })()'))
        .toEqual(['dashed', '3px', 'pointer', '2px', 'solid']);
      // The link fills its box; the Pole's name sits at the box's top left, inside its 2 px border, in 13 px text.
      expect(await page.evaluate(`(() => { const link = document.activeElement, box = link.parentElement.getBoundingClientRect(), r = link.getBoundingClientRect();
        const name = link.querySelector(".hero-pole-name"), n = name.getBoundingClientRect();
        return [r.left === box.left, r.top === box.top, r.width === box.width, r.height === box.height, n.left === box.left + 2, n.top === box.top + 2, getComputedStyle(name).fontSize, name.textContent]; })()`))
        .toEqual([true, true, true, true, true, true, '13px', 'Words']);
      // The box carries Pole 2's hue, so its border is that hue's line colour; the why Pole's box carries hue 1.
      expect(await page.evaluate('[...document.querySelectorAll("#figure-overview-figure .walk-node")].map(n => n.getAttribute("data-hue"))')).toEqual(['2', '1']);
      expect(await page.evaluate('(() => { const [a, b] = document.querySelectorAll("#figure-overview-figure .hero-pole"); return getComputedStyle(a).borderTopColor !== getComputedStyle(b).borderTopColor; })()')).toBe(true);
      // Over the centre of a region's box the pointer reaches its Pole link, not the drawing, and the pointer cursor shows.
      const centre = await page.evaluate<number[]>('(() => { const node = document.querySelector("#figure-overview-figure .walk-node"); node.scrollIntoView({ block: "center", behavior: "instant" }); const r = node.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()');
      expect(await page.evaluate(`(() => { const e = document.elementFromPoint(${centre[0]}, ${centre[1]}); return [e.closest(".hero-pole") !== null, e.closest("svg") === null]; })()`)).toEqual([true, true]);
      await page.press('Tab');
      expect(await page.evaluate(active)).toEqual(['hero-pole', 'index.html#section-one', 'Node q, explained in Why it exists']);
      await page.press('Tab');
      expect((await page.evaluate<string[]>(active))[0]).toBe('list');
      // Following p's link loads the Pole's own page.
      await page.evaluate('document.querySelector("#figure-overview-figure .hero-pole").focus()');
      await page.press('Enter');
      await page.evaluate('new Promise(resolve => setTimeout(resolve, 300))');
      expect(await page.evaluate('location.pathname.endsWith("/poles/2.html")')).toBe(true);
      expect(await page.evaluate('document.querySelector("h1").textContent')).toContain('Words');
      expect(await page.evaluate('document.scripts.length')).toBe(0);
      // Following q's link lands on the why section of the landing page.
      await page.navigate(index);
      await page.evaluate('document.querySelectorAll("#figure-overview-figure .hero-pole")[1].focus()');
      await page.press('Enter');
      await page.evaluate('new Promise(resolve => setTimeout(resolve, 300))');
      expect(await page.evaluate('[location.pathname.endsWith("/index.html"), location.hash]')).toEqual([true, '#section-one']);
      expect(await page.evaluate('[...document.querySelectorAll(":target")].map(e => e.id)')).toEqual(['section-one']);
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);

// Review R-HEROPOLES-SPEC-1 finding 4 and note 12 (version 2.59): a hero box holding both a Pole link and a zoom link, at 1280 px. The
// Pole's name sits at the box's top left and the zoom link at its top right, neither covering the other; a name wider than the box shows
// on one line cut with an ellipsis, while the link's text, and so its accessible name, keeps the whole name.
it.skipIf(executable === undefined)('shows a hero box\'s Pole name and zoom link in opposite corners, a long name cut on one line', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-hero-poles-zoom-browser-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(heroPolesZoomInput()).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      await page.setViewport(1280, 900);
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
      expect(await page.evaluate('document.scripts.length')).toBe(0);
      expect(await page.evaluate('[document.querySelectorAll("#figure-overview-figure").length, document.querySelectorAll(".zoom-only").length, document.querySelectorAll(".walk-layer").length]'))
        .toEqual([1, 1, 1]);
      expect(await page.evaluate('[...document.querySelector("#figure-overview-figure .walk-node").children].map(e => e.className)')).toEqual(['hero-pole', 'zoom-link']);
      expect(await page.evaluate(`(() => { const node = document.querySelector("#figure-overview-figure .walk-node"), box = node.getBoundingClientRect();
        const name = node.querySelector(".hero-pole-name"), n = name.getBoundingClientRect(), z = node.querySelector(".zoom-link").getBoundingClientRect();
        const s = getComputedStyle(name);
        return [n.left === box.left + 2, n.top === box.top + 2, z.right === box.right, z.top === box.top, n.right <= z.left, n.right <= box.right,
          name.scrollWidth > name.clientWidth, s.whiteSpace, s.textOverflow, n.height < 2 * parseFloat(s.lineHeight)]; })()`))
        .toEqual([true, true, true, true, true, true, true, 'nowrap', 'ellipsis', true]);
      expect(await page.evaluate('document.querySelector("#figure-overview-figure .hero-pole").textContent'))
        .toBe('Node p, explained in Words, names and the long vocabulary of every layer');
      expect(await page.accessibleNames('document.querySelectorAll("#figure-overview-figure .hero-pole")'))
        .toEqual(['Node p, explained in Words, names and the long vocabulary of every layer', 'Node q, explained in Why it exists']);
      // Under the pointer, inside the zoom-only wrapper, the Pole link takes the pointer and shows its dashed outline (note 5): the 2.50
      // pass-through rules are overridden for it.
      const centre = await page.evaluate<number[]>('(() => { const link = document.querySelector("#figure-overview-figure .hero-pole"); link.scrollIntoView({ block: "center", behavior: "instant" }); const r = link.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height - 4]; })()');
      await page.mouseMove(centre[0]!, centre[1]!);
      expect(await page.evaluate(`(() => { const e = document.elementFromPoint(${centre[0]}, ${centre[1]}), link = document.querySelector("#figure-overview-figure .hero-pole");
        const s = getComputedStyle(link); return [e.closest(".hero-pole") === link, link.matches(":hover"), s.outlineStyle, s.cursor]; })()`))
        .toEqual([true, true, 'dashed', 'pointer']);
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
