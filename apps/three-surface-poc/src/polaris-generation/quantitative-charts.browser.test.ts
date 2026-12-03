import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { sha256 } from '@syzygy/support';
import { gitBlobObjectId } from '@syzygy/polaris-generation-core';
import { generationSourcesForBody, type QuantitativeChart, type QuantitativeCharts, type QuantitativeEndpoint, type QuantitativeMark } from '@syzygy/polaris-generation-core/live';
import { findBrowserExecutable, launchBrowser } from '../cdp-browser.js';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';
import { LOCAL_MACHINE_VIEW } from './dossier-render-local.js';

const executable = findBrowserExecutable();
const LONG_PATH = 'config/' + 'settings'.repeat(56) + '.yaml';
const LONG_AMOUNT = '999999999999.000000000000000001';
const BODY = 'request:\n  timeoutMs: ' + LONG_AMOUNT + '\n';
const pin = 'c'.repeat(40);
const home = { kind: 'section', target: 'one' } as const;

function chartSite(matrix = false) {
  const { sources, local } = readingInput();
  const source = generationSourcesForBody({
    path: LONG_PATH, repositoryId: 'synthetic:reading', revision: pin, evaluationId: 'synthetic-evaluation:reading', body: BODY,
    sourceId: 'src-abcdef0123456789abcdef01', objectId: gitBlobObjectId(BODY),
  })[0]!;
  const chartRows: QuantitativeMark[] = [
    {
      id: 'chart-1-sample-1-series-1', sample: 'sample-1', series: 'series-1',
      label: 'observed', tier: null, reason: null, freshness: 'current-pinned-evaluation', sibling: null, challengePending: false,
      state: 'available', amount: LONG_AMOUNT, basis: 'computed',
      anchor: {
        kind: 'yaml', path: source.path, objectId: source.objectId!, line: 2, segments: ['request', 'timeoutMs'], lineSha256: sha256(BODY.split('\n')[1]!),
        evidence: { targetClass: 'evidence-artifact-identifier-with-integrity-digest', identifier: source.objectId!, algorithm: 'sha1',
          fragment: { start: 9, end: Buffer.byteLength(BODY) - 1 }, targetState: pin, pathLabel: source.path },
      },
    },
    {
      id: 'chart-1-sample-2-series-1', sample: 'sample-2', series: 'series-1',
      label: 'inferred', tier: null, reason: null, freshness: 'as-of-evaluation', sibling: null, challengePending: false,
      state: 'available', amount: '0', basis: 'authored', anchor: { kind: 'estimate-claim', claim: 'forms' },
    },
    {
      id: 'chart-1-sample-3-series-1', sample: 'sample-3', series: 'series-1',
      label: 'unknown', tier: 'suspended', reason: 'challenge-suspended', freshness: 'unknown', sibling: 'editorial-draft', challengePending: true, state: 'unavailable',
    },
  ];
  const chart: QuantitativeChart = {
    id: 'chart-1', kind: 'bar', home, selection: { figure: 'chart-1', home }, title: 'Declared timeout', question: 'What timeout is declared?',
    measure: 'declared-timeout', unit: 'ms', axis: { kind: 'categorical' }, population: null,
    samples: chartRows.map(({ sample }, i) => ({ id: sample, label: 'Sample ' + (i + 1), position: { state: 'categorical' } })),
    series: [{ id: 'series-1', label: 'Series 1' }], marks: chartRows, unknownReasons: { 'challenge-suspended': 1 }, segments: [], stacks: [],
  };
  const figures = matrix
    ? (['bar', 'stacked-bar', 'line'] as const).flatMap((kind, i) => [2, 5, 12].map((count, j) => resizedChart(chart, kind, count, i * 3 + j + 1)))
    : [chart];
  const quantitativeCharts: QuantitativeCharts = {
    format: 'polaris-dossier-quantitative-charts/1', evaluation: { run: 'run-test', repositoryId: 'synthetic:reading', pin, draftSha256: 'd'.repeat(64), asOf: '2026-12-03T15:00:00.000Z' },
    provenance: 'chart-curated', role: 'presentation-artifact', citation: 'non-citable', surfaceState: 'editorial-draft', figures,
  };
  const draft = { ...local.draft, diagrams: figures.map((chart) => ({
    id: chart.id, sectionId: 'one', kind: chart.kind, title: chart.title, relationship: chart.question,
    disposition: { kind: 'produced', assetIds: [] }, nodes: [], edges: [],
  })) } as unknown as typeof local.draft;
  const witness = chartRows[0]!;
  if (witness.state !== 'available' || witness.anchor.kind !== 'yaml') throw Error('Missing fixture witness');
  const sourceAnchors = new Map([...local.sourceAnchors, [source.sourceId, witness.anchor.evidence]]);
  return { quantitativeCharts, ...renderLocalDossier({ sources: [...sources, source], local: { ...local, draft, sourceAnchors, quantitativeCharts } }) };
}

function resizedChart(chart: QuantitativeChart, kind: QuantitativeChart['kind'], count: number, ordinal: number): QuantitativeChart {
  const id = 'chart-' + ordinal;
  const series = kind === 'bar' ? chart.series : [...chart.series, { id: 'series-2', label: 'Series 2' }];
  const samples = Array.from({ length: count }, (_, i) => ({
    id: 'sample-' + (i + 1), label: 'Sample ' + (i + 1), position: kind === 'line'
      ? { state: 'inferred' as const, coordinate: String(i * i) } : { state: 'categorical' as const },
  }));
  const scope = { kind: 'directory', path: 'settings'.repeat(56) } as const;
  const anchor = chart.marks[0] as Extract<QuantitativeMark, { state: 'available' }>;
  const marks = samples.flatMap((sample, i) => series.map((series, j): QuantitativeMark => {
    const mark = id + '-' + sample.id + '-' + series.id;
    if (kind === 'stacked-bar' && count === 2 && i === 1 && j === 0) return { ...chart.marks[2]!, id: mark, sample: sample.id, series: series.id };
    if (kind === 'stacked-bar') return { ...anchor, id: mark, sample: sample.id, series: series.id, amount: j === 0 ? '-12' : '15',
      label: 'inferred', freshness: 'as-of-evaluation', basis: 'authored', anchor: { kind: 'estimate-claim', claim: 'forms', partition: {
        kind: 'derived-tree-fact', scope: j === 0 ? { kind: 'root' } : scope, fact: j === 0 ? '_tree-root' : '_tree-unit-1',
        rule: 'top-level-unit', ruleVersion: 1, recordSha256: '9'.repeat(64), targetState: pin, currencyBound: 'pinned-revision',
        policy: { policyId: 'fixture-currency', policyVersion: '1', sha256: '8'.repeat(64) },
      } },
    };
    return { ...anchor, id: mark, sample: sample.id, series: series.id, amount: i === 0 && j === 0 ? LONG_AMOUNT : String(i * 3 + j) };
  }));
  const endpoint = (mark: QuantitativeMark, sign: 'positive' | 'negative', end: string): QuantitativeEndpoint => ({
    id: id + '-' + mark.sample + '-' + sign, amount: end, label: 'inferred', memberCount: 1, members: [{ mark: mark.id, start: '0', end }],
    composition: {
      labels: { observed: 0, inferred: 1, unknown: 0 },
      tiers: { 'gate-backed': 0, 'report-fact': 0, 'reduced-fidelity': 0, 'asserted-by-worker': 0, 'declared-only': 0, suspended: 0, untiered: 1 },
      reasons: {}, freshness: { 'current-pinned-evaluation': 0, 'as-of-evaluation': 1, stale: 0, unknown: 0 },
      siblings: { 'dismissed-by-decision': 0, 'unadopted-draft': 0, 'editorial-draft': 0 }, challengePending: 0,
    },
  });
  return {
    ...chart, id, kind, selection: { figure: id, home }, series, samples, marks,
    unknownReasons: kind === 'stacked-bar' && count === 2 ? { 'challenge-suspended': 1 } : {},
    ...(kind === 'stacked-bar' ? { title: 'Estimated change in eligible Git blob count', question: 'How might eligible Git blob counts change?',
      unit: 'files', measure: 'estimated-file-count-change', population: 'Counts eligible Git blob entries from pinned paths and modes. Body admission is evaluated separately.' } : {}),
    axis: kind === 'line' ? { kind: 'numeric', basis: 'authored-reference', unit: 'ordinal-index' } : { kind: 'categorical' },
    segments: kind === 'line' ? samples.slice(1).flatMap((_, i) => series.map((series, j) => ({
      id: id + '-segment-' + (i + 1) + '-' + (j + 1), series: series.id, from: marks[i * 2 + j]!.id, to: marks[(i + 1) * 2 + j]!.id,
    }))) : [],
    stacks: kind === 'stacked-bar' ? samples.map(({ id: sample }, i) => marks[i * 2]!.state === 'unavailable'
      ? { sample, expectedSlots: 2, state: 'unavailable', cause: { kind: 'member', mark: marks[i * 2]!.id, reason: 'challenge-suspended' } } : ({
      sample, expectedSlots: 2, state: 'available', negative: endpoint(marks[i * 2]!, 'negative', '-12'),
      positive: endpoint(marks[i * 2 + 1]!, 'positive', '15'),
    })) : [],
  };
}

const FOOTPRINT = `(() => {
  const figure = document.querySelector('figure[data-chart]'), svg = figure.querySelector('svg');
  const column = svg.parentElement, path = figure.querySelector('a[data-chart-line-digest]');
  const text = [...figure.querySelectorAll('.chart-values li[data-chart-slot]')];
  const drawings = [...svg.querySelectorAll('[data-chart-slot]')];
  const label = svg.getAttribute('aria-labelledby'), descriptions = svg.getAttribute('aria-describedby').split(' ');
  const metadata = node => Object.entries(node.dataset).filter(([key]) => key !== 'chartTiny');
  return { column: column.clientWidth, selected: getComputedStyle(svg).display !== 'none',
    overflow: column.scrollWidth > column.clientWidth, viewportOverflow: document.documentElement.scrollWidth > innerWidth,
    wrap: path.getClientRects().length, exact: text[0].textContent, zero: text[1].textContent, unknown: text[2].textContent,
    graphicStates: drawings.map(el => el.dataset.epistemic),
    markParity: drawings.every((mark, i) => JSON.stringify(metadata(mark)) === JSON.stringify(metadata(text[i])) &&
      document.getElementById(mark.getAttribute('aria-describedby')) === text[i]),
    font: getComputedStyle(text[0]).fontSize, paths: figure.querySelectorAll('a[href]').length,
    labelCount: document.querySelectorAll('#' + label).length,
    descriptionCounts: descriptions.map(description => document.querySelectorAll('#' + description).length),
    spokenEvidence: descriptions.map(description => document.getElementById(description).textContent).join(' '),
    nonCitable: figure.dataset.citationState, scripts: document.scripts.length };
})()`;

const CONTRAST = `(() => {
  const figure = document.querySelector('figure[data-chart]'), svg = figure.querySelector('svg');
  const luminance = rgb => rgb.match(/\\d+/g).slice(0,3).map(Number).map(channel => {
    const f = channel / 255; return f <= 0.04045 ? f/12.92 : ((f+0.055)/1.055)**2.4;
  }).reduce((sum, channel, i) => sum + [0.2126, 0.7152, 0.0722][i]*channel, 0);
  const ratio = (a,b) => (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
  const plotBackground = luminance(getComputedStyle(svg).backgroundColor);
  const main = document.querySelector('main'), mainStyle = getComputedStyle(main);
  const pageBackground = luminance(mainStyle.getPropertyValue('--bg').trim().startsWith('#')
    ? (() => { const sample = document.createElement('span'); sample.style.color = 'var(--bg)'; main.append(sample);
      const value = getComputedStyle(sample).color; sample.remove(); return value; })()
    : getComputedStyle(document.body).backgroundColor);
  return { label: ratio(luminance(getComputedStyle(svg.querySelector('text')).fill), plotBackground),
    mark: ratio(luminance(getComputedStyle(svg.querySelector('.chart-mark-observed')).stroke), plotBackground),
    text: ratio(luminance(getComputedStyle(figure.querySelector('.chart-values li')).color), pageBackground) };
})()`;

it.skipIf(executable === undefined)('fits exact quantitative marks or wrapping text at the actual column threshold in either theme', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'polaris-quantitative-browser-'));
  try {
    const { files, quantitativeCharts } = chartSite();
    expect(JSON.parse(files.get(LOCAL_MACHINE_VIEW)!).quantitativeCharts).toEqual(quantitativeCharts);
    for (const [file, content] of files) {
      await mkdir(dirname(join(directory, file)), { recursive: true });
      await writeFile(join(directory, file), content);
    }
    const browser = await launchBrowser(executable!);
    try {
      const page = await browser.newPage();
      const url = pathToFileURL(join(directory, 'index.html')).href;
      for (const theme of ['light', 'dark'] as const) {
        for (const [width, column, selected] of [[1440, 966, true], [445, 316, true], [444, 315, false], [390, 261, false]] as const) {
          await page.setViewport(width, 844);
          await page.emulateMedia('', theme);
          await page.navigate(url);
          const footprint = await page.evaluate(FOOTPRINT);
          expect(footprint, theme + ' ' + width).toMatchObject({
            column, selected, overflow: false, viewportOverflow: false, exact: expect.stringContaining(LONG_AMOUNT + ' ms · Observed'),
            zero: expect.stringContaining('0 ms · Inferred'), unknown: expect.stringContaining('Resolve the open challenge'),
            graphicStates: ['observed', 'inferred', 'unknown'], font: '13px', paths: 2, labelCount: 1, descriptionCounts: [1, 1],
            markParity: true, spokenEvidence: expect.stringContaining('Unknown slots by primary reason: challenge-suspended 1.'),
            nonCitable: 'non-citable', scripts: 0,
          });
          const exportProjection = await page.evaluate(`(() => {
            const figure = document.querySelector('figure[data-chart]');
            const carrier = figure.querySelector('[data-chart-export]');
            const links = [...figure.querySelectorAll('.chart-values li[data-chart-slot] a[href]')];
            return { hidden: carrier.hidden, recorded: JSON.parse(carrier.dataset.chartExport),
              links: Object.fromEntries(links.map(link => [link.closest('li').dataset.chartSlot, link.getAttribute('href')])) };
          })()`) as { hidden: boolean; recorded: unknown; links: Record<string, string> };
          expect(Object.keys(exportProjection.links)).toEqual(['chart-1-sample-1-series-1', 'chart-1-sample-2-series-1']);
          expect(exportProjection).toEqual({ hidden: true, recorded: { quantitativeCharts, evidenceRoutes: exportProjection.links }, links: exportProjection.links });
          if (width === 390) expect((footprint as { wrap: number }).wrap).toBeGreaterThan(4);
          if (width === 1440) {
            expect(await page.accessibleNames("document.querySelectorAll('figure[data-chart] svg')")).toEqual(['Declared timeout What timeout is declared?']);
            const marks = await page.evaluate(`[...document.querySelectorAll('svg [data-chart-slot]')].map(mark => ({
              amount: mark.dataset.chartAmount ?? null, anchor: mark.dataset.chartAnchor === undefined ? null : JSON.parse(decodeURIComponent(mark.dataset.chartAnchor)),
              freshness: mark.dataset.chartFreshness, reason: mark.dataset.unknownReason ?? null, basis: mark.dataset.chartBasis ?? null,
              tier: mark.dataset.evidenceTier ?? null, sibling: mark.dataset.evidenceSibling ?? null, pending: mark.dataset.challengePending
            }))`);
            expect(marks).toEqual(quantitativeCharts.figures[0]!.marks.map(mark => ({
              amount: mark.state === 'available' ? mark.amount : null, anchor: mark.state === 'available' ? mark.anchor : null,
              freshness: mark.freshness, reason: mark.reason, basis: mark.state === 'available' ? mark.basis : null,
              tier: mark.tier, sibling: mark.sibling, pending: String(mark.challengePending),
            })));
            const { label, mark, text } = await page.evaluate<{ label: number; mark: number; text: number }>(CONTRAST);
            expect(label).toBeGreaterThanOrEqual(4.5);
            expect(mark).toBeGreaterThanOrEqual(3);
            expect(text).toBeGreaterThanOrEqual(4.5);
          }
          const observed = "document.querySelector('[data-chart-line-digest]')";
          await page.evaluate(observed + '.focus()');
          expect(await page.evaluate('document.activeElement === ' + observed)).toBe(true);
          await page.press('Tab');
          expect(await page.evaluate('document.activeElement.dataset.chartClaim')).toBe('forms');
          await page.press('Tab');
          expect(await page.evaluate("document.activeElement.closest('figure[data-chart]') === null")).toBe(true);
          await page.evaluate(observed + '.focus()');
          const target = await page.evaluate<string>(observed + '.href');
          await page.press('Enter');
          expect(await page.evaluate('location.href')).toBe(target);
          expect(await page.evaluate("document.getElementById(location.hash.slice(1)) !== null")).toBe(true);
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);

it.skipIf(executable === undefined)('directly measures all three chart kinds at the compact, intermediate and oversized extents', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'polaris-quantitative-matrix-'));
  try {
    const { files, quantitativeCharts } = chartSite(true);
    expect(JSON.parse(files.get(LOCAL_MACHINE_VIEW)!).quantitativeCharts).toEqual(quantitativeCharts);
    for (const [file, content] of files) {
      await mkdir(dirname(join(directory, file)), { recursive: true });
      await writeFile(join(directory, file), content);
    }
    const browser = await launchBrowser(executable!);
    try {
      const page = await browser.newPage();
      const url = pathToFileURL(join(directory, 'index.html')).href;
      for (const theme of ['light', 'dark'] as const) {
        for (const [viewport, column] of [[1440, 966], [390, 261]] as const) {
          await page.setViewport(viewport, 844);
          await page.emulateMedia('', theme);
          await page.navigate(url);
          const volumes = await page.evaluate(`[...document.querySelectorAll('figure[data-chart]')].map(figure => {
            const svg = figure.querySelector('svg'), parent = svg.parentElement;
            const selected = getComputedStyle(svg).display !== 'none';
            const ink = [...svg.querySelectorAll('text,path,circle,rect')].map(element => element.getBBox());
            const text = [...figure.querySelectorAll('.chart-values li[data-chart-slot]')];
            return { kind: figure.dataset.chartKind, selected, column: parent.clientWidth, width: svg.width.baseVal.value,
              overflow: parent.scrollWidth > parent.clientWidth, clipped: selected && ink.some(b =>
                b.x < 0 || b.y < 0 || b.x + b.width > svg.width.baseVal.value || b.y + b.height > svg.height.baseVal.value),
              textSize: Number.parseFloat(getComputedStyle(text[0]).fontSize),
              rows: text.length, graphicCount: ink.length, scroll: document.documentElement.scrollWidth > innerWidth };
          })`);
          expect(volumes, theme + ' ' + viewport).toEqual(quantitativeCharts.figures.map(({ kind, marks, samples }) => {
            const width = 76 + 80 * samples.length;
            return { kind, selected: width <= column, column, width, overflow: false, clipped: false,
              textSize: 13, rows: marks.length, graphicCount: expect.any(Number), scroll: false };
          }));
          expect(await page.evaluate(`[...document.querySelectorAll('[data-chart-export]')].map(carrier =>
            JSON.parse(carrier.dataset.chartExport).quantitativeCharts)`)).toEqual(quantitativeCharts.figures.map(figure =>
            ({ ...quantitativeCharts, figures: [figure] })));
          const legend = await page.evaluate("document.querySelector('figure[data-chart-kind=line] .chart-key').textContent");
          expect(legend).toContain('Series 1: circle and solid line · Series 2: square and long dashes');
          const endpoints = "document.querySelector('figure[data-chart-kind=stacked-bar] .chart-values')";
          expect(await page.evaluate(endpoints + ".querySelectorAll('details').length")).toBe(2);
          expect(await page.evaluate(endpoints + ".querySelector('[data-chart-endpoint]').textContent")).toContain('15 files · Inferred · 1 contributor(s)');
          const compactStack = "document.querySelector('figure[data-chart-kind=stacked-bar]')";
          expect(await page.evaluate(compactStack + ".querySelector('[data-chart-aggregate-unavailable]:not(svg *)').textContent")).toContain('Submitted series slots: 2.');
          expect(await page.evaluate(`(() => {
            const figure = ${compactStack}, end = figure.querySelector('svg [data-chart-endpoint]'), gap = figure.querySelector('svg [data-chart-aggregate-unavailable]');
            const text = document.getElementById(end.getAttribute('aria-describedby'));
            return { end: end.dataset.chartAmount, members: end.dataset.chartMemberCount, composition: JSON.parse(decodeURIComponent(end.dataset.chartComposition)),
              linked: text.dataset.chartEndpoint === end.dataset.chartEndpoint, gap: gap.dataset.unknownReason,
              first: gap.dataset.chartFirstUnavailable, slots: gap.dataset.chartExpectedSlots };
          })()`)).toMatchObject({ end: '-12', members: '1', composition: { labels: { inferred: 1 } }, linked: true,
            gap: 'challenge-suspended', first: 'chart-4-sample-2-series-1', slots: '2' });
          expect(await page.evaluate(`(() => {
            const mark = document.querySelector('[data-chart="chart-1"] svg [data-chart-tiny]');
            return { amount: mark.dataset.chartAmount, inkWidth: mark.getBBox().width, stroke: parseFloat(getComputedStyle(mark).strokeWidth) };
          })()`)).toEqual({ amount: '3', inkWidth: 24, stroke: 2 });
          await page.evaluate(endpoints + ".querySelector('summary').focus()");
          await page.press('Enter');
          expect(await page.evaluate(endpoints + ".querySelector('details').open")).toBe(true);
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 120_000);
