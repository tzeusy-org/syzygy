import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import {
  PROFILE_FLAMEGRAPH_FORMAT, PROFILE_FLAMEGRAPH_RULE, PROFILE_SVG_WIDTH, QUANTITATIVE_PRESENTATION, profileCaption,
  type LocalProfileFlamegraphs, type ProfileFlamegraph, type ProfileFlamegraphHome, type ProfileOmissionReason,
} from '@syzygy/polaris-generation-core/live';
import { findBrowserExecutable, launchBrowser } from '../cdp-browser.js';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';
import { LOCAL_MACHINE_VIEW } from './dossier-render-local.js';

const executable = findBrowserExecutable();
const pin = 'c'.repeat(40);
const PROFILE_PATH = 'docs/profiles/cpu-service-latency-profile.folded.txt';
const LONG_FRAME = 'net/http.(*Server).ServeWithVeryLongFrameNameThatWrapsCleanlyAtMobileColumnWidth_' + 'segment'.repeat(12);

function flamegraphSite(options: {
  readonly state?: 'drawn' | 'omitted';
  readonly home?: ProfileFlamegraphHome;
  readonly omissionReason?: ProfileOmissionReason;
} = {}) {
  const state = options.state ?? 'drawn';
  const home = options.home ?? { kind: 'section', target: 'one' };
  const omissionReason: ProfileOmissionReason | null = state === 'drawn' ? null : (options.omissionReason ?? 'no-profile-data');
  const { sources, local } = readingInput();
  const figure: ProfileFlamegraph = {
    id: 'flamegraph-1',
    path: PROFILE_PATH,
    objectId: 'a'.repeat(40),
    format: 'collapsed-stacks',
    unit: 'samples',
    layout: 'icicle',
    label: 'inferred',
    caption: profileCaption(PROFILE_PATH),
    question: 'Which frames account for time or samples in this committed profile?',
    totalWeight: 100,
    maxDepth: 3,
    frameCount: 8,
    modules: [
      { slot: 1, module: 'net/http', selfWeight: 25, sharePercent: '25.0' },
      { slot: 2, module: 'encoding/json', selfWeight: 20, sharePercent: '20.0' },
      { slot: 3, module: 'db', selfWeight: 18, sharePercent: '18.0' },
      { slot: 4, module: 'runtime', selfWeight: 15, sharePercent: '15.0' },
      { slot: 5, module: 'cache', selfWeight: 12, sharePercent: '12.0' },
      { slot: 6, module: 'Other modules', selfWeight: 10, sharePercent: '10.0', otherModules: 2 },
    ],
    frames: [
      { id: 'flamegraph-1-frame-1', name: 'main', module: 'main', slot: 6, depth: 1, startFraction: 0, widthFraction: 1, totalWeight: 100, selfWeight: 0, sharePercent: '100.0' },
      { id: 'flamegraph-1-frame-2', name: LONG_FRAME, module: 'net/http', slot: 1, depth: 2, startFraction: 0, widthFraction: 0.45, totalWeight: 45, selfWeight: 25, sharePercent: '45.0' },
      { id: 'flamegraph-1-frame-3', name: 'encoding/json.Marshal', module: 'encoding/json', slot: 2, depth: 3, startFraction: 0, widthFraction: 0.2, totalWeight: 20, selfWeight: 20, sharePercent: '20.0' },
      { id: 'flamegraph-1-frame-4', name: 'db.Query', module: 'db', slot: 3, depth: 2, startFraction: 0.45, widthFraction: 0.18, totalWeight: 18, selfWeight: 18, sharePercent: '18.0' },
      { id: 'flamegraph-1-frame-5', name: 'runtime.mallocgc', module: 'runtime', slot: 4, depth: 2, startFraction: 0.63, widthFraction: 0.15, totalWeight: 15, selfWeight: 15, sharePercent: '15.0' },
      { id: 'flamegraph-1-frame-6', name: 'cache.Lookup', module: 'cache', slot: 5, depth: 2, startFraction: 0.78, widthFraction: 0.12, totalWeight: 12, selfWeight: 12, sharePercent: '12.0' },
      { id: 'flamegraph-1-frame-7', name: 'metrics.Record', module: 'metrics', slot: 6, depth: 2, startFraction: 0.9, widthFraction: 0.08, totalWeight: 8, selfWeight: 8, sharePercent: '8.0' },
      { id: 'flamegraph-1-frame-8', name: 'tiny.Sliver', module: 'tiny', slot: 6, depth: 2, startFraction: 0.98, widthFraction: 0.02, totalWeight: 2, selfWeight: 2, sharePercent: '2.0' },
    ],
  };
  const profileFlamegraphs: LocalProfileFlamegraphs = {
    format: PROFILE_FLAMEGRAPH_FORMAT,
    rule: PROFILE_FLAMEGRAPH_RULE,
    ...QUANTITATIVE_PRESENTATION,
    evaluation: { run: 'run-test', repositoryId: 'synthetic:reading', pin, draftSha256: 'd'.repeat(64), asOf: '2026-12-06T12:00:00.000Z' },
    home,
    state,
    omissionReason,
    omissionDetail: state === 'drawn' ? '' : omissionReason === 'withheld-by-screening'
      ? 'Profile flamegraph omitted: committed profile data at the pinned revision was withheld by screening (excluded-content).'
      : 'Profile flamegraph omitted: no committed profile data (collapsed stacks, pprof text, or speedscope JSON) was found at the pinned revision.',
    candidates: state === 'drawn' || omissionReason === 'withheld-by-screening' ? 1 : 0,
    secretPathsLeftOut: 0,
    setApart: 0,
    figures: state === 'drawn' ? [figure] : [],
    files: state === 'drawn'
      ? [{ path: PROFILE_PATH, format: 'collapsed-stacks', outcome: 'drawn', reason: null, detail: null }]
      : omissionReason === 'withheld-by-screening'
        ? [{ path: PROFILE_PATH, format: 'collapsed-stacks', outcome: 'withheld', reason: 'secret-detector-match', detail: 'profile blob withheld by screening' }]
        : [],
    filesNotListed: 0,
  };
  const pillars = home.kind === 'pillar'
    ? { kind: 'accounted' as const, rows: [{ id: 'performance-and-cost' as const, title: 'Performance and cost', disposition: 'unknown' as const, reason: 'Unresolved in fixture.' }] }
    : undefined;
  return { profileFlamegraphs, ...renderLocalDossier({ sources, local: { ...local, ...(pillars === undefined ? {} : { pillars }), profileFlamegraphs } }) };
}

const FOOTPRINT = `(() => {
  const figure = document.querySelector('figure[data-flamegraph]'), svg = figure.querySelector('svg');
  const column = svg.parentElement;
  const selected = getComputedStyle(svg).display !== 'none';
  const caption = figure.querySelector('figcaption');
  const rows = [...figure.querySelectorAll('.flamegraph-frames li[data-flamegraph-frame]')];
  const legendItems = [...figure.querySelectorAll('.flamegraph-legend li')];
  const label = svg.getAttribute('aria-labelledby'), descriptions = svg.getAttribute('aria-describedby').split(' ');
  const nodes = [...svg.querySelectorAll('g.flamegraph-node')];
  const svgW = svg.width.baseVal.value, svgH = svg.height.baseVal.value;
  let clipped = false, labelOverflow = false;
  if (selected) {
    for (const node of nodes) {
      const rect = node.querySelector('rect'), text = node.querySelector('text');
      const rb = rect.getBBox();
      if (rb.x < 0 || rb.y < 0 || rb.x + rb.width > svgW + 0.5 || rb.y + rb.height > svgH + 0.5) clipped = true;
      if (text !== null) {
        const tb = text.getBBox();
        if (tb.x < rb.x || tb.y < rb.y || tb.x + tb.width > rb.x + rb.width + 0.5 || tb.y + tb.height > rb.y + rb.height + 0.5) labelOverflow = true;
        if (tb.x < 0 || tb.y < 0 || tb.x + tb.width > svgW + 0.5 || tb.y + tb.height > svgH + 0.5) clipped = true;
      }
    }
  }
  const longCode = figure.querySelector('.flamegraph-frames li[data-flamegraph-frame="flamegraph-1-frame-2"] code');
  return {
    column: column.clientWidth,
    selected,
    svgWidth: svgW,
    overflow: column.scrollWidth > column.clientWidth,
    viewportOverflow: document.documentElement.scrollWidth > innerWidth,
    clipped,
    labelOverflow,
    caption: caption.textContent,
    epistemic: figure.dataset.epistemic,
    rows: rows.length,
    legendCount: legendItems.length,
    font: getComputedStyle(rows[0]).fontSize,
    wrapRects: longCode.getClientRects().length,
    labelCount: document.querySelectorAll('#' + label).length,
    descriptionCounts: descriptions.map(id => document.querySelectorAll('#' + id).length),
    scripts: document.scripts.length,
  };
})()`;

const CONTRAST = `(() => {
  const figure = document.querySelector('figure[data-flamegraph]'), svg = figure.querySelector('svg');
  const luminance = rgb => rgb.match(/\\d+/g).slice(0,3).map(Number).map(channel => {
    const f = channel / 255; return f <= 0.04045 ? f/12.92 : ((f+0.055)/1.055)**2.4;
  }).reduce((sum, channel, i) => sum + [0.2126, 0.7152, 0.0722][i]*channel, 0);
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const svgBg = luminance(getComputedStyle(svg).backgroundColor);
  const figureBg = luminance(getComputedStyle(figure).backgroundColor);
  const barRatios = [...svg.querySelectorAll('g.flamegraph-node')].map(node => {
    const rect = node.querySelector('rect'), text = node.querySelector('text');
    const fillLum = luminance(getComputedStyle(rect).fill);
    const strokeLum = luminance(getComputedStyle(rect).stroke);
    return {
      slot: node.dataset.flamegraphModuleSlot,
      textOnFill: text === null ? null : ratio(luminance(getComputedStyle(text).fill), fillLum),
      strokeOnBg: ratio(strokeLum, svgBg),
    };
  });
  const listText = ratio(luminance(getComputedStyle(figure.querySelector('.flamegraph-frames li')).color), figureBg);
  const legendText = ratio(luminance(getComputedStyle(figure.querySelector('.flamegraph-legend li')).color), figureBg);
  const captionText = ratio(luminance(getComputedStyle(figure.querySelector('figcaption')).color), figureBg);
  const svgTextEl = svg.querySelector('g.flamegraph-node text');
  const svgFont = svgTextEl === null ? null : getComputedStyle(svgTextEl).fontSize;
  return { barRatios, listText, legendText, captionText, svgFont };
})()`;

it.skipIf(executable === undefined)('fits static SVG icicle at 1440 px and wrapping text at 390 px with AA contrast in both themes (section and pillar homes)', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'polaris-flamegraph-browser-'));
  try {
    const browser = await launchBrowser(executable!);
    try {
      const page = await browser.newPage();
      for (const home of [
        { kind: 'section', target: 'one' } as const,
        { kind: 'pillar', target: 'performance-and-cost' } as const,
      ]) {
        const sub = join(directory, home.kind);
        const { files, profileFlamegraphs } = flamegraphSite({ state: 'drawn', home });
        expect(JSON.parse(files.get(LOCAL_MACHINE_VIEW)!).profileFlamegraphs).toEqual(profileFlamegraphs);
        for (const [file, content] of files) {
          await mkdir(dirname(join(sub, file)), { recursive: true });
          await writeFile(join(sub, file), content);
        }
        const url = pathToFileURL(join(sub, 'index.html')).href;
        for (const theme of ['light', 'dark'] as const) {
          for (const [viewport, expectedSelected] of [[1440, true], [390, false]] as const) {
            await page.setViewport(viewport, 844);
            await page.emulateMedia('', theme);
            await page.navigate(url);
            const footprint = await page.evaluate(FOOTPRINT) as {
              column: number; selected: boolean; svgWidth: number; overflow: boolean; viewportOverflow: boolean;
              clipped: boolean; labelOverflow: boolean; caption: string; epistemic: string; rows: number;
              legendCount: number; font: string; wrapRects: number; labelCount: number; descriptionCounts: number[]; scripts: number;
            };
            expect(footprint, `${home.kind} ${theme} ${viewport}`).toMatchObject({
              selected: expectedSelected,
              svgWidth: PROFILE_SVG_WIDTH,
              overflow: false,
              viewportOverflow: false,
              clipped: false,
              labelOverflow: false,
              caption: expect.stringContaining(`profile as committed in ${PROFILE_PATH}`),
              epistemic: 'inferred',
              rows: 8,
              legendCount: 6,
              font: '13px',
              labelCount: 1,
              descriptionCounts: [1, 1],
              scripts: 0,
            });
            if (viewport === 390) expect(footprint.wrapRects).toBeGreaterThan(2);
            const contrast = await page.evaluate<{
              barRatios: { slot: string; textOnFill: number | null; strokeOnBg: number }[];
              listText: number; legendText: number; captionText: number; svgFont: string | null;
            }>(CONTRAST);
            expect(contrast.listText, `${home.kind} ${theme} ${viewport} listText`).toBeGreaterThanOrEqual(4.5);
            expect(contrast.legendText, `${home.kind} ${theme} ${viewport} legendText`).toBeGreaterThanOrEqual(4.5);
            expect(contrast.captionText, `${home.kind} ${theme} ${viewport} captionText`).toBeGreaterThanOrEqual(4.5);
            if (viewport === 1440) {
              expect(contrast.svgFont, `${home.kind} ${theme} svgFont`).toBe('13px');
              for (const bar of contrast.barRatios) {
                if (bar.textOnFill !== null) expect(bar.textOnFill, `${home.kind} ${theme} slot ${bar.slot} textOnFill`).toBeGreaterThanOrEqual(4.5);
                expect(bar.strokeOnBg, `${home.kind} ${theme} slot ${bar.slot} strokeOnBg`).toBeGreaterThanOrEqual(3);
              }
            }
          }
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);

it.skipIf(executable === undefined)('renders no-profile-data and [Unknown] omission notices cleanly without overflow and with AA contrast in both themes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'polaris-flamegraph-omitted-browser-'));
  try {
    const browser = await launchBrowser(executable!);
    try {
      const page = await browser.newPage();
      for (const omissionReason of ['no-profile-data', 'withheld-by-screening'] as const) {
        const sub = join(directory, omissionReason);
        const { files, profileFlamegraphs } = flamegraphSite({ state: 'omitted', omissionReason });
        expect(JSON.parse(files.get(LOCAL_MACHINE_VIEW)!).profileFlamegraphs).toEqual(profileFlamegraphs);
        for (const [file, content] of files) {
          await mkdir(dirname(join(sub, file)), { recursive: true });
          await writeFile(join(sub, file), content);
        }
        const url = pathToFileURL(join(sub, 'index.html')).href;
        for (const theme of ['light', 'dark'] as const) {
          for (const viewport of [1440, 390] as const) {
            await page.setViewport(viewport, 844);
            await page.emulateMedia('', theme);
            await page.navigate(url);
            const measured = await page.evaluate(`(() => {
              const notice = document.querySelector('aside[data-profile-flamegraph-state="omitted"]');
              const luminance = rgb => rgb.match(/\\d+/g).slice(0,3).map(Number).map(c => {
                const f = c / 255; return f <= 0.04045 ? f/12.92 : ((f+0.055)/1.055)**2.4;
              }).reduce((s, c, i) => s + [0.2126, 0.7152, 0.0722][i]*c, 0);
              const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
              const bg = luminance(getComputedStyle(notice).backgroundColor);
              const candidateLi = notice.querySelector('.flamegraph-candidates li');
              return {
                hasFigure: document.querySelector('figure[data-flamegraph]') !== null,
                reason: notice.dataset.profileOmissionReason,
                epistemic: notice.dataset.epistemic ?? null,
                text: notice.textContent,
                overflow: document.documentElement.scrollWidth > innerWidth,
                contrast: ratio(luminance(getComputedStyle(notice.querySelector('p')).color), bg),
                candidateContrast: candidateLi === null ? null : ratio(luminance(getComputedStyle(candidateLi).color), bg),
                scripts: document.scripts.length,
              };
            })()`) as { hasFigure: boolean; reason: string; epistemic: string | null; text: string; overflow: boolean; contrast: number; candidateContrast: number | null; scripts: number };
            expect(measured, `${omissionReason} ${theme} ${viewport}`).toMatchObject({
              hasFigure: false,
              reason: omissionReason,
              epistemic: omissionReason === 'no-profile-data' ? null : 'unknown',
              overflow: false,
              scripts: 0,
            });
            expect(measured.contrast, `${omissionReason} ${theme} ${viewport}`).toBeGreaterThanOrEqual(4.5);
            if (omissionReason === 'withheld-by-screening') {
              expect(measured.text).toContain('[Unknown]');
              expect(measured.candidateContrast).toBeGreaterThanOrEqual(4.5);
            } else {
              expect(measured.text).toContain('no committed profile data');
            }
          }
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
