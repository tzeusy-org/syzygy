import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import type { DraftDiagram, LocalRenderInput } from '@syzygy/polaris-generation-core/live';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { computedMapsInput, figureKindsInput, readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
/** Per drawing on the page: whether each id its aria references name resolves in the DOM, and the element it resolves to. */
const RESOLVED = `[...document.querySelectorAll("svg[role=img]")].map(svg => ["aria-labelledby", "aria-describedby"].map(attribute => {
  const target = document.getElementById(svg.getAttribute(attribute));
  return target === null ? "nothing" : target.tagName.toLowerCase() + (target.closest("figure") === svg.closest("figure") ? "" : " elsewhere")
    + (target.querySelector("summary, pre, details") === null ? "" : " with summary or source");
}))`;

// syzygy-3efd.70: in Chrome, opened from disk as a reader opens a dossier, each figure's drawing takes its accessible name from its
// caption, as the browser computes it, and its description reference resolves to the figure's own list (a map figure's is `ol.map-list`).
it.skipIf(executable === undefined)('names each drawing by its caption in the browser\'s accessibility tree, graph, sequence, swimlane and computed map', async () => {
  if (!executable) throw Error('Browser required');
  let browser: Browser | undefined;
  const directories: string[] = [];
  try {
    browser = await launchBrowser(executable);
    const maps = renderLocalDossier(computedMapsInput()).files;
    for (const [name, files, path, names, list] of [
      ['graph', renderLocalDossier(readingInput()).files, 'index.html', ['Flow', 'Loop', 'Pair'], 'div'],
      ['kinds', renderLocalDossier(figureKindsInput()).files, 'index.html', ['Handshake', 'Release'], 'div'],
      ['directory map', maps, 'maps/directories.html', ['Top-level directories 1 to 1 of 1, by path'], 'ol'],
      ['unit map', maps, 'maps/units.html', ['src/: packages and modules 1 to 1 of 1, as their manifests declare, placed by path'], 'ol'],
      ['CI map', maps, 'maps/ci.html', ['.github/workflows/ci.yml: jobs and what each needs, as declared'], 'ol'],
    ] as const) {
      const directory = await mkdtemp(join(tmpdir(), `polaris-figure-aria-${name.replace(/ /gu, '-')}-`));
      directories.push(directory);
      for (const [path, content] of files) {
        await mkdir(dirname(join(directory, path)), { recursive: true });
        await writeFile(join(directory, path), content);
      }
      const page = await browser.newPage();
      try {
        await page.setViewport(1440, 900);
        await page.navigate(pathToFileURL(join(directory, path)).href);
        expect(await page.evaluate(RESOLVED), name).toEqual(names.map(() => ['figcaption', list]));
        expect(await page.accessibleNames('[...document.querySelectorAll("svg[role=img]")]'), name).toEqual(names);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser?.close();
    for (const directory of directories) await rm(directory, { recursive: true, force: true });
  }
}, 60_000);


it.skipIf(executable === undefined)('keeps the architecture text and evidence reachable at 719px and shows the inert drawing at 720px', async () => {
  if (!executable) throw Error('Browser required');
  const input = readingInput();
  const diagramId = 'runtime-map';
  const types = ['service', 'daemon', 'job', 'worker', 'cache', 'database', 'store', 'queue', 'bus', 'external', 'ingress', 'egress'];
  const nodes = types.map((_, i) => ({
    id: `worker-${i}`, label: `Queue worker ${i}`, epistemic: 'inferred' as const,
    sourceIds: [input.sources[0]!.sourceId],
  }));
  const edges = nodes.slice(3).map((node, i) => ({
    id: `route-${i}`, from: nodes[i]!.id, to: node.id, label: `Dispatch ${i}`,
    epistemic: 'inferred' as const, sourceIds: [input.sources[0]!.sourceId],
  }));
  const diagram: DraftDiagram = {
    id: diagramId, title: 'Runtime workers', kind: 'placement', relationship: 'How requests move through workers', sectionId: '',
    home: { kind: 'overview' }, disposition: { kind: 'produced', assetIds: [diagramId] }, nodes, edges,
  };
  const local: LocalRenderInput = {
    ...input.local, draft: { ...input.local.draft, diagrams: [diagram] }, hero: { form: 'figure', diagram: diagramId },
    model: {
      elements: nodes.map((node, i) => ({ id: node.id, type: types[i]!, parent: null, views: [diagramId] })),
      relationships: edges.map(edge => ({
        id: edge.id, from: edge.from, to: edge.to, relation: 'calls', basis: 'cited', views: [diagramId],
      })),
    },
    systemMap: { diagram: diagramId, machine: { state: 'drawn', reason: null,
      elements: nodes.map(node => node.id), relationships: edges.map(edge => edge.id), declarations: [], declarationReason: null } },
  };
  const directory = await mkdtemp(join(tmpdir(), 'polaris-architecture-aria-'));
  let browser: Browser | undefined;
  try {
    const rendered = renderLocalDossier({ ...input, local }).files;
    expect(renderLocalDossier({ ...input, local }).files.get('index.html')).toBe(rendered.get('index.html'));
    for (const [file, content] of rendered) {
      await mkdir(dirname(join(directory, file)), { recursive: true });
      await writeFile(join(directory, file), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    const element = 'document.querySelector(".architecture-map")';
    const visible = (selector: string) => page.evaluate<boolean>(`Boolean(${element}.querySelector(${JSON.stringify(selector)}).getClientRects().length)`);
    const atWidth = (width: number) => page.evaluate(`void Object.assign(${element}.style, { boxSizing: "content-box", width: "${width}px" })`);
    try {
      await page.setViewport(1440, 900);
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
      await atWidth(719);
      expect(await visible('.architecture-drawing')).toBe(false);
      expect(await visible('[data-system-map-element] a')).toBe(true);
      await atWidth(720);
      expect(await visible('.architecture-drawing')).toBe(true);
      expect(await visible('.architecture-scroll-cue')).toBe(true);
      expect(await page.evaluate(`(() => {
        const region = ${element}.querySelector('.architecture-drawing');
        return [region.tabIndex, region.clientWidth, region.scrollWidth > region.clientWidth];
      })()`)).toEqual([0, 720, true]);
      expect(await page.accessibleNames('[...document.querySelectorAll(".architecture-map svg")]')).toEqual(['Runtime workers']);
      expect(await visible('.diagram-legend')).toBe(true);
      expect(await page.evaluate<string[]>(`[...${element}.querySelectorAll('svg .architecture-type')].map(type => type.textContent)`)).toEqual(types);
      expect(await page.evaluate<number>(`new Set([...${element}.querySelectorAll('svg .architecture-glyph')]
        .map(glyph => glyph.getAttribute('d').split(' ').slice(3).join(' '))).size`)).toBe(types.length);
      const backgrounds: string[] = [];
      for (const scheme of ['dark', 'light'] as const) {
        await page.emulateMedia('screen', scheme);
        const contrast = await page.evaluate<{ outline: number; label: number; glyph: number; background: string }>(`(() => {
          const figure = ${element};
          const outline = getComputedStyle(figure.querySelector('svg .sketch-outline'));
          const label = getComputedStyle(figure.querySelector('svg .architecture-type'));
          const glyph = getComputedStyle(figure.querySelector('svg .architecture-glyph'));
          const luminance = (color) => color.match(/\\d+/g).slice(0, 3).map(value => Number(value) / 255)
            .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
            .reduce((total, value, i) => total + value * [0.2126, 0.7152, 0.0722][i], 0);
          const ratio = (a, b) => {
            const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
            return (0.05 + high) / (0.05 + low);
          };
          return { outline: ratio(outline.stroke, getComputedStyle(figure).backgroundColor),
            label: ratio(label.fill, outline.fill), glyph: ratio(glyph.stroke, outline.fill), background: outline.fill };
        })()`);
        expect(contrast.outline, scheme).toBeGreaterThanOrEqual(3);
        expect(contrast.label, scheme).toBeGreaterThanOrEqual(4.5);
        expect(contrast.glyph, scheme).toBeGreaterThanOrEqual(3);
        backgrounds.push(contrast.background);
      }
      expect(backgrounds[0]).not.toBe(backgrounds[1]);
      const description = await page.evaluate<string>(`(() => {
        const svg = ${element}.querySelector('svg');
        const list = document.getElementById(svg.getAttribute('aria-describedby'));
        if (!list?.getClientRects().length || list.closest('figure') !== svg.closest('figure')) return '';
        return list.textContent;
      })()`);
      expect(description).toMatch(/Queue worker 0.*service.*Queue worker 11.*egress.*Dispatch 8/u);
      await page.setViewport(390, 900);
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);
      expect(await visible('.architecture-drawing')).toBe(false);
      expect(await page.evaluate('innerWidth')).toBe(390);
      expect(await page.evaluate('document.documentElement.scrollWidth === document.documentElement.clientWidth')).toBe(true);
      const link = `${element}.querySelector('[data-system-map-element] a')`;
      for (let i = 0; i < 80 && !await page.evaluate(`document.activeElement === ${link}`); i += 1) await page.press('Tab');
      expect(await page.evaluate(`document.activeElement === ${link}`)).toBe(true);
      const target = await page.evaluate<string>(`${link}.href`);
      await page.press('Enter');
      await expect.poll(() => page.evaluate('location.href')).toBe(target);
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 60_000);
