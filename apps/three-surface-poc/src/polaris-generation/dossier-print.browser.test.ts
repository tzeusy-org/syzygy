import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generationAnchorId, gitBlobObjectId, type EvidenceAnchor, type GenerationSource } from '@syzygy/polaris-generation-core';
import { expect, it } from 'vitest';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { READING_SOURCE, readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
const REVISION = 'c'.repeat(40);

function printFixture() {
  const base = readingInput();
  const body = 'alpha\nbeta\ngamma\ndelta\n';
  const sourceBase = { repositoryId: 'synthetic:reading', revision: REVISION, path: 'src/worker.ts', objectId: gitBlobObjectId(body) };
  const second: GenerationSource = {
    ...sourceBase,
    sourceId: 'src-fedcba9876543210fedcba98',
    evaluationId: 'synthetic-evaluation:reading',
    classificationBasis: 'body',
    exclusion: { excluded: false },
    body,
    spans: [{ anchorId: generationAnchorId(sourceBase, 0, Buffer.byteLength(body)), start: 0, end: Buffer.byteLength(body), text: body }],
  };
  const secondAnchor: EvidenceAnchor = {
    targetClass: 'evidence-artifact-identifier-with-integrity-digest',
    identifier: second.objectId!,
    algorithm: 'sha1',
    fragment: null,
    targetState: REVISION,
    pathLabel: second.path,
  };
  const blocks = new Map(base.local.blocks);
  blocks.set('dive-p1', {
    marking: 'inferred',
    unknownReason: null,
    basis: 'fixture',
    executions: [],
    segments: [{ kind: 'prose', text: 'Deep dive explanation.' }],
  });
  return {
    sources: [...base.sources, second],
    local: {
      ...base.local,
      blocks,
      draft: {
        ...base.local.draft,
        introduction: { ...base.local.draft.introduction, sourceIds: [READING_SOURCE.sourceId, second.sourceId] },
        deepDives: [{
          id: 'words-detail',
          sectionId: 'two',
          title: 'Words detail',
          disposition: { kind: 'produced' as const, assetIds: [] },
          paragraphs: [{ id: 'dive-p1', text: 'Deep dive explanation.', sourceIds: [READING_SOURCE.sourceId], children: [] }],
        }],
      },
      citationLines: new Map([
        ['introduction', new Map([
          [READING_SOURCE.sourceId, [{ start: 1, end: 3 }]],
          [second.sourceId, [{ start: 2, end: 4 }]],
        ])],
      ]),
      sourceAnchors: new Map([...base.local.sourceAnchors, [second.sourceId, secondAnchor]]),
      poles: {
        whySection: 'one',
        poles: [
          { label: 'Why it exists', sections: ['one'] },
          { label: 'Words', sections: ['two', 'three', 'four'] },
          { label: 'The rest', sections: ['five', 'six', 'seven', 'nine', 'eight'] },
        ],
      },
    },
  };
}

function poleSevenDepthFixture() {
  const base = readingInput();
  const labels = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
  const sections = [['one'], ['two'], ['three'], ['four'], ['five'], ['six'], ['seven', 'nine', 'eight']];
  return {
    sources: base.sources,
    local: {
      ...base.local,
      readingDepth: true as const,
      poles: {
        whySection: 'seven',
        poles: labels.map((label, i) => ({ label, sections: sections[i]! })),
      },
    },
  };
}

it.skipIf(executable === undefined)('hides nav and switches, forces light palette, scopes Pole breaks, flattens details/panels, keeps figures whole, shows literal citation notes in print media, and disables motion under reduced motion', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-print-browser-'));
  const poleSevenDir = await mkdtemp(join(tmpdir(), 'polaris-print-pole7-browser-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(printFixture()).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    for (const [path, content] of renderLocalDossier(poleSevenDepthFixture()).files) {
      await mkdir(dirname(join(poleSevenDir, path)), { recursive: true });
      await writeFile(join(poleSevenDir, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      await page.setViewport(1280, 900);
      await page.emulateMedia('screen', 'dark');
      await page.navigate(pathToFileURL(join(directory, 'index.html')).href);

      // Screen mode (dark): nav visible, print notes hidden, dark palette active, zero scripts.
      expect(await page.evaluate('document.querySelectorAll("script").length')).toBe(0);
      expect(await page.evaluate('getComputedStyle(document.querySelector(".nav-panel")).display')).not.toBe('none');
      expect(await page.evaluate('getComputedStyle(document.querySelector(".print-citations")).display')).toBe('none');
      expect(await page.evaluate('getComputedStyle(document.body).backgroundColor')).toBe('rgb(38, 38, 36)');
      expect(await page.evaluate('getComputedStyle(document.body).color')).toBe('rgb(240, 238, 230)');

      // Reduced motion disables CSS transitions (including term-pop's exit delay).
      await page.emulateMedia('screen', 'dark', 'reduce');
      const reduced = await page.evaluate<{ duration: string; delay: string }>(
        '(() => { const s = getComputedStyle(document.querySelector(".term-pop")); return { duration: s.transitionDuration, delay: s.transitionDelay }; })()',
      );
      expect(reduced).toEqual({ duration: '0s', delay: '0s' });

      // Print mode with dark screen preference still active: light palette forced, nav hidden, notes visible with literal text.
      await page.emulateMedia('print', 'dark');
      expect(await page.evaluate('getComputedStyle(document.body).backgroundColor')).toBe('rgb(250, 249, 245)');
      expect(await page.evaluate('getComputedStyle(document.body).color')).toBe('rgb(31, 30, 29)');
      expect(await page.evaluate('getComputedStyle(document.documentElement).colorScheme')).toBe('light');

      for (const selector of ['.skip', '.nav-panel', '.desktop-contents', '.mobile-contents', '.reading-order', '.view-switch']) {
        expect(await page.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).display`), selector).toBe('none');
      }
      expect(await page.evaluate('getComputedStyle(document.querySelector(".cite-pop")).display')).toBe('none');
      expect(await page.evaluate('getComputedStyle(document.querySelector(".term-pop")).display')).toBe('none');
      expect(await page.evaluate('getComputedStyle(document.querySelector(".pipeline-notice")).borderRadius')).toBe('0px');
      expect(await page.evaluate('getComputedStyle(document.querySelector("section[id^=\\"section-\\"]")).breakBefore')).toBe('page');
      expect(await page.evaluate('getComputedStyle(document.querySelector("figure")).breakInside')).toBe('avoid');
      expect(await page.evaluate('getComputedStyle(document.querySelector(".print-citations")).display')).toBe('block');

      // Collapsed <details> on index.html (inside figure): flattened print styles, standard ::details-content rule present,
      // and open-content visibility asserted whenever Chromium 131+ ::details-content selector is supported.
      const indexDetails = await page.evaluate<{
        open: boolean;
        borderRadius: string;
        overflow: string;
        hasRule: boolean;
        supportsDetailsContent: boolean;
        childVisible: boolean;
        childText: string;
      }>(`(() => {
        const d = document.querySelector("figure details");
        const s = getComputedStyle(d);
        const inner = d.querySelector("div");
        const supports = CSS.supports("selector(details::details-content)");
        return {
          open: d.open,
          borderRadius: s.borderRadius,
          overflow: s.overflow,
          hasRule: document.querySelector("style").textContent.includes("details::details-content{display:block;content-visibility:visible}"),
          supportsDetailsContent: supports,
          childVisible: supports ? inner.checkVisibility() : true,
          childText: inner.textContent.trim(),
        };
      })()`);
      expect(indexDetails.open).toBe(false);
      expect(indexDetails.borderRadius).toBe('0px');
      expect(indexDetails.overflow).toBe('visible');
      expect(indexDetails.hasRule).toBe(true);
      expect(indexDetails.childVisible).toBe(true);
      expect(indexDetails.childText.length).toBeGreaterThan(0);

      const notes = await page.evaluate<string[]>(
        '[...document.querySelectorAll(".print-citations ol > li")].map(li => li.textContent.trim())',
      );
      expect(notes).toEqual([
        `[1] docs/reading.md, lines 1–3, commit ${REVISION}`,
        `[2] src/worker.ts, lines 2–4, commit ${REVISION}`,
      ]);

      // Standalone Pole page (poles/2.html): must NOT force an orphan chrome-only leading page.
      await page.navigate(pathToFileURL(join(directory, 'poles/2.html')).href);
      expect(await page.evaluate('getComputedStyle(document.querySelector("section[data-pole]")).breakBefore')).not.toBe('page');
      expect(await page.evaluate('getComputedStyle(document.querySelector(".print-citations")).display')).toBe('block');
      const poleNotes = await page.evaluate<string[]>(
        '[...document.querySelectorAll(".print-citations ol > li")].map(li => li.textContent.trim())',
      );
      expect(poleNotes).toEqual([`[1] docs/reading.md, whole file, commit ${REVISION}`]);

      // Standalone Pole page with collapsed details.details (poles/3.html): no orphan break; details flattened and printed open where supported.
      await page.navigate(pathToFileURL(join(directory, 'poles/3.html')).href);
      expect(await page.evaluate('getComputedStyle(document.querySelector("section[data-pole]")).breakBefore')).not.toBe('page');
      const pole3Details = await page.evaluate<{
        open: boolean;
        borderRadius: string;
        overflow: string;
        hasRule: boolean;
        supportsDetailsContent: boolean;
        childVisible: boolean;
        childText: string;
      }>(`(() => {
        const d = document.querySelector("details.details");
        const s = getComputedStyle(d);
        const inner = d.querySelector("p");
        const supports = CSS.supports("selector(details::details-content)");
        return {
          open: d.open,
          borderRadius: s.borderRadius,
          overflow: s.overflow,
          hasRule: document.querySelector("style").textContent.includes("details::details-content{display:block;content-visibility:visible}"),
          supportsDetailsContent: supports,
          childVisible: supports ? inner.checkVisibility() : true,
          childText: supports ? inner.innerText : inner.textContent,
        };
      })()`);
      expect(pole3Details.open).toBe(false);
      expect(pole3Details.borderRadius).toBe('0px');
      expect(pole3Details.overflow).toBe('visible');
      expect(pole3Details.hasRule).toBe(true);
      expect(pole3Details.childVisible).toBe(true);
      expect(pole3Details.childText).toContain('Hidden replica');

      // Standalone deep-dive page (deep-dives/words-detail.html): must NOT force an orphan leading page.
      await page.navigate(pathToFileURL(join(directory, 'deep-dives/words-detail.html')).href);
      expect(await page.evaluate('getComputedStyle(document.querySelector("section[id^=\\"deep-dive-\\"]")).breakBefore')).not.toBe('page');

      // Pole 7+ (hue: null) on index.html with readingDepth: Pole still starts on a new page and .depth-switch is hidden in print.
      await page.navigate(pathToFileURL(join(poleSevenDir, 'index.html')).href);
      expect(await page.evaluate('document.querySelector("#section-seven").getAttribute("data-hue")')).toBeNull();
      expect(await page.evaluate('getComputedStyle(document.querySelector("#section-seven")).breakBefore')).toBe('page');
      expect(await page.evaluate('getComputedStyle(document.querySelector(".depth-switch")).display')).toBe('none');
    } finally {
      await page.close();
    }
  } finally {
    await browser?.close();
    await rm(directory, { recursive: true, force: true });
    await rm(poleSevenDir, { recursive: true, force: true });
  }
}, 30_000);
