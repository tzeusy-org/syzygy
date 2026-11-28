import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import type { LocalChangelogTimeline, LocalDerivedStructure } from '@syzygy/polaris-generation-core/live';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
const REV = 'c'.repeat(40);
const LONG_PATH = `packages/${'nestedPackageSegment'.repeat(4)}/CHANGELOG.md`;
const LONG_HEADING = `## [1.0.0](https://github.com/o/r/compare/${'v0.9.0...v1.0.0'.repeat(6)}) (2017-06-20)`;

/** One timeline whose path and heading are single unbroken tokens far wider than a 390-pixel screen, and one Unknown file as wide. */
function input() {
  const derived: LocalDerivedStructure = { state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-22T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64),
    currencyPolicy: null, unitsNotListed: 0, countsMatch: true, tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 },
    facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }] };
  const changelogTimeline: LocalChangelogTimeline = {
    format: 'polaris-dossier-changelog-timeline/1', state: 'derived', screeningPolicy: { policyId: 'P', policyVersion: '2.0.0', sha256: 'a'.repeat(64) },
    recognizer: { rule: 'changelog-heading', ruleVersion: 1, label: 'observed', candidates: 2, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 1, valuesLeftOut: 0, entries: 1,
      files: [{ path: LONG_PATH, form: 'markdown', epistemic: 'observed', unknownReason: null, entries: 1, valuesLeftOut: 0 },
        { path: `${LONG_PATH}x`, form: 'markdown', epistemic: 'unknown', unknownReason: 'no-version-heading', entries: null, valuesLeftOut: null }],
      filesNotListed: 0 },
    timelines: [{ path: LONG_PATH, form: 'markdown', blob: 'b'.repeat(40), entries: 1, dated: 1, earliest: '2017-06-20', latest: '2017-06-20', entriesNotListed: 0, valuesLeftOut: 0,
      listed: [{ id: '_release-1', version: '1.0.0', writtenDate: '2017-06-20', date: '2017-06-20', line: 3, quote: LONG_HEADING, epistemic: 'observed' }] }],
  };
  const reading = readingInput();
  return { ...reading, local: { ...reading.local, derivedStructure: derived, changelogTimeline } };
}

// syzygy-5dhm.47 (REQ-polaris-generation-034 version 2.61): the release timeline page opened from disk with the pages' own CSP, at 390 by
// 844, wraps its long path, heading and Unknown file inside the screen, with no script and no sideways scroll.
it.skipIf(executable === undefined)('fits the release timeline page at 390 by 844, wrapping long paths and headings', async () => {
  if (!executable) throw Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-timeline-browser-'));
  let browser: Browser | undefined;
  try {
    for (const [path, content] of renderLocalDossier(input()).files) {
      await mkdir(dirname(join(directory, path)), { recursive: true });
      await writeFile(join(directory, path), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      await page.setViewport(390, 844);
      await page.navigate(pathToFileURL(join(directory, 'reference/timeline.html')).href);
      const layout = await page.evaluate<{ scripts: number; fits: boolean; width: number; inside: boolean[] }>(`({
        scripts: document.scripts.length,
        fits: document.documentElement.scrollWidth <= innerWidth,
        width: innerWidth,
        inside: ['h2[data-release-file]', 'li[data-release-id] q', 'li[data-release-path]'].map(selector => {
          const range = document.createRange();
          range.selectNodeContents(document.querySelector(selector));
          const rects = [...range.getClientRects()];
          return rects.length > 1 && rects.every(rect => rect.left >= 0 && rect.right <= innerWidth);
        }),
      })`);
      expect(layout).toEqual({ scripts: 0, fits: true, width: 390, inside: [true, true, true] });
    } finally { await page.close(); }
  } finally {
    try { await browser?.close(); } finally { await rm(directory, { recursive: true, force: true }); }
  }
}, 30_000);
