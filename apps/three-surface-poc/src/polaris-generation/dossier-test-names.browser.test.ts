import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import type { LocalDerivedStructure, LocalTestNames } from '@syzygy/polaris-generation-core/live';
import { findBrowserExecutable, launchBrowser, type Browser } from '../cdp-browser.js';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const executable = findBrowserExecutable();
const REV = 'c'.repeat(40);
const PAGE = 'reference/test-names.html';

function input(withNames: boolean) {
  const derivedStructure: LocalDerivedStructure = {
    state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-22T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64),
    currencyPolicy: null, unitsNotListed: 0, countsMatch: true,
    tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 },
    facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  };
  const testNames: LocalTestNames = {
    format: 'polaris-dossier-test-names/1', state: 'derived', screeningPolicy: { policyId: 'P', policyVersion: '2.0.0', sha256: 'a'.repeat(64) },
    unitRule: { rule: 'top-level-unit', ruleVersion: 1 },
    recognizers: ['pytest-test-name', 'js-test-call', 'go-test-function', 'junit-test-method'].map(rule => {
      const count = withNames && rule === 'js-test-call' ? 1 : 0;
      return {
        rule, ruleVersion: rule === 'js-test-call' ? 2 : 1, label: 'inferred', candidates: count,
        inferred: count, names: count, unknown: 0, secretPathsLeftOut: 0, setApart: 0, valuesLeftOut: 0, filesNotListed: 0,
        files: count === 0 ? [] : [{ path: 'test.js', epistemic: 'inferred', unknownReason: null, parseFault: null, names: 1, valuesLeftOut: 0 }],
      };
    }),
    units: withNames ? [{ unit: null, files: 1, names: 1, byRule: { 'pytest-test-name': 0, 'js-test-call': 1, 'go-test-function': 0, 'junit-test-method': 0 } }] : [],
    names: withNames ? [{ id: '_test-name-1', name: 'Plain object handling', kind: 'test', path: 'test.js', line: 3, unit: null, rule: 'js-test-call', ruleVersion: 2, epistemic: 'inferred' }] : [],
    unitsNotListed: 0,
    namesNotListed: 0,
  };
  const reading = readingInput();
  return { ...reading, local: { ...reading.local, derivedStructure, testNames } };
}

function inputWithCappedUnknownFiles() {
  const setup = input(false);
  if (setup.local.testNames.state !== 'derived') throw new Error('Expected derived test names');
  const files = Array.from({ length: 250 }, (_, i) => ({
    path: `tests/link-${String(i).padStart(3, '0')}.ts`, epistemic: 'unknown' as const,
    unknownReason: 'symbolic-link', parseFault: null, names: null, valuesLeftOut: null,
  }));
  const recognizers: typeof setup.local.testNames.recognizers = setup.local.testNames.recognizers.map(rule =>
    rule.rule !== 'js-test-call' ? rule : {
      ...rule, files, candidates: 251, unknown: 251, filesNotListed: 1,
      unknownByReason: [
        { reason: 'excluded-content', files: 1, filesNotListed: 1 },
        { reason: 'mapping-coverage-absent', files: 250, filesNotListed: 0 },
      ],
    });
  return { ...setup, local: { ...setup.local, testNames: { ...setup.local.testNames, recognizers } } };
}

it.skipIf(executable === undefined)('puts test names or the empty sentence on the first 390-pixel screen and keeps search details behind the keyboard disclosure', async () => {
  if (executable === undefined) throw new Error('Browser required');
  const directory = await mkdtemp(join(tmpdir(), 'polaris-test-names-'));
  let browser: Browser | undefined;
  try {
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    try {
      await page.setViewport(390, 844);
      for (const scenario of ['names', 'empty', 'capped'] as const) {
        const withNames = scenario === 'names';
        const site = join(directory, scenario);
        const setup = scenario === 'capped' ? inputWithCappedUnknownFiles() : input(withNames);
        const generated = renderLocalDossier(setup).files;
        for (const [path, content] of generated) {
          await mkdir(dirname(join(site, path)), { recursive: true });
          await writeFile(join(site, path), content);
        }
        await page.navigate(pathToFileURL(join(site, PAGE)).href);
        const firstScreen = await page.evaluate<{ width: number; fits: boolean; lead: string; bottom: number; onScreen: boolean; readingText: string; open: boolean; evidenceClipped: boolean }>(`(() => {
          const section = document.querySelector('#test-names');
          const lead = section.querySelector('.test-names li, .test-names-empty');
          const rect = lead.getBoundingClientRect();
          const reader = section.cloneNode(true);
          reader.querySelectorAll('.visually-hidden, details > :not(summary)').forEach(node => node.remove());
          const evidence = section.querySelector('.ev');
          return { width: innerWidth, fits: document.documentElement.scrollWidth <= innerWidth, lead: lead.childNodes[0].textContent.trim(),
            bottom: Math.round(rect.bottom), onScreen: rect.top >= 0 && rect.bottom <= innerHeight, readingText: reader.textContent,
            open: section.querySelector('details').open, evidenceClipped: evidence === null || getComputedStyle(evidence).clip !== 'auto' };
        })()`);
        expect(firstScreen, `lead ends at ${firstScreen.bottom}px`).toMatchObject({ width: 390, fits: true, onScreen: true, open: false, evidenceClipped: true, lead: withNames
          ? 'Test Plain object handling, in test.js at line 3.'
          : scenario === 'capped'
            ? 'No test names were found in readable Python, JavaScript, TypeScript, Go or Java test files and some matching files could not be checked.'
            : 'No test names were found in readable Python, JavaScript, TypeScript, Go or Java test files.' });
        expect(firstScreen.readingText).not.toMatch(/js-test-call|version 2|candidate files?|Files read|mapping-coverage-absent|excluded-content/);
        await page.evaluate(`document.querySelector('.test-names-appendix summary').focus()`);
        await page.press('Enter');
        expect(await page.evaluate<string>(`document.querySelector('.test-names-appendix[open] .map-note').innerText`)).toContain('js-test-call version 2');
        if (scenario === 'capped') {
          const detail = await page.evaluate<{ listed: number; details: string[] }>(`({
            listed: document.querySelectorAll('.test-names-appendix[open] .test-names-unknown li').length,
            details: Array.from(document.querySelectorAll('.test-names-appendix[open] .test-names-unknown-counts li'), item => item.innerText),
          })`);
          expect(detail).toEqual({ listed: 250, details: [
            'mapping-coverage-absent — 250 files. Resolve the file or coverage limit before checking test names again.',
            'excluded-content — 1 file, 1 not listed. Accept the exclusion or use other admitted, screened evidence.',
          ] });
          const machine = JSON.parse(generated.get('machine.json')!);
          expect(machine.testNames.recognizers.find((r: { rule: string }) => r.rule === 'js-test-call').unknownByReason).toEqual([
            { reason: 'excluded-content', files: 1, filesNotListed: 1 },
            { reason: 'mapping-coverage-absent', files: 250, filesNotListed: 0 },
          ]);
        }
        if (withNames) {
          await page.evaluate(`document.querySelector('a[href="#evidence-view"]').focus()`);
          await page.press('Enter');
          expect(await page.evaluate(`({ hash: location.hash, clip: getComputedStyle(document.querySelector('#test-names .ev')).clip })`))
            .toEqual({ hash: '#evidence-view', clip: 'auto' });
          await page.evaluate(`document.querySelector('.view-switch a[href="#content"]').focus()`);
          await page.press('Enter');
          expect(await page.evaluate(`location.hash === '#content' && getComputedStyle(document.querySelector('#test-names .ev')).clip !== 'auto'`)).toBe(true);
        }
      }
    } finally { await page.close(); }
  } finally {
    try { await browser?.close(); } finally { await rm(directory, { recursive: true, force: true }); }
  }
}, 30_000);
