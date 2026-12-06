import { externalSourceRel } from './dossier-source-host.js';
import {
  QUANTITATIVE_PRESENTATION, quantitativeFigureWidth, type QuantitativeAnchor, type QuantitativeChart, type QuantitativeCharts,
  type QuantitativeEndpoint, type QuantitativeMark, type QuantitativeReason, type QuantitativeStack,
} from '@syzygy/polaris-generation-core/live';
import { anchorAttributes } from './dossier-render-local.js';
import { escapeHtml as escape } from './draft-preview.js';
import { assertInertSvg } from './svg-inert.js';
import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';

type AvailableMark = Extract<QuantitativeMark, { state: 'available' }>;
type EvidenceRoute = (anchor: QuantitativeAnchor) => string | undefined;

const PLOT_HEIGHT = 164;
const LEFT = 38;
const TOP = 18;
const BOTTOM = 137;
const TINY_CAP_OFFSET = 4;
const SERIES_ENCODING = ['circle and solid line', 'square and long dashes', 'diamond and short dashes', 'triangle and alternating dashes'] as const;
const REASON_ACTIONS = {
  'missing-evidence': 'Capture evidence for this scope.',
  'excluded-content': 'Accept the exclusion or use other admitted, screened evidence.',
  'challenge-suspended': 'Resolve the open challenge.',
  'contradicted-pending-adjudication': 'Record the applicable adjudication.',
  'source-uncaptured-or-unreachable': 'Restore access to the source and take a new snapshot.',
  'mapping-coverage-absent': 'Establish the scoped mapping and its coverage.',
  'reference-unresolvable': 'Repair the evidence reference.',
  'no-currency-bound-declared': 'Declare the currency bound in the quality policy.',
  'stale-beyond-currency-bound': 'Capture current evidence in a new snapshot.',
} satisfies Readonly<Record<QuantitativeReason, string>>;
const samplesOf = (chart: QuantitativeChart) => new Map(chart.samples.map((sample) => [sample.id, sample]));
const seriesOf = (chart: QuantitativeChart) => new Map(chart.series.map((series) => [series.id, series]));
const number = (value: number): string => value.toFixed(2);
// Encode the same typed payload on both native forms without introducing a URL or SVG punctuation.
const evidenceData = (value: QuantitativeAnchor | QuantitativeEndpoint['composition']): string =>
  encodeURIComponent(JSON.stringify(value)).replace(/[!'()*~]/gu, (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase());
const detailId = (id: string): string => 'chart-disclosure-' + id;
const descriptionOf = (id: string): string => ' aria-describedby="' + escape(detailId(id)) + '"';
const { provenance, role, citation, surfaceState } = QUANTITATIVE_PRESENTATION;
const PRESENTATION = ' data-chart-provenance="' + provenance + '" data-document-role="' + role
  + '" data-citation-state="' + citation + '" data-surface-state="' + surfaceState + '"';

function markAttributes(mark: QuantitativeMark): string {
  return PRESENTATION + ' data-chart-slot="' + escape(mark.id) + '" data-epistemic="' + mark.label + '" data-chart-freshness="' + mark.freshness
    + '" data-challenge-pending="' + mark.challengePending + '"'
    + (mark.tier === null ? '' : ' data-evidence-tier="' + mark.tier + '"')
    + (mark.sibling === null ? '' : ' data-evidence-sibling="' + mark.sibling + '"')
    + (mark.state === 'unavailable' ? ' data-unknown-reason="' + mark.reason + '"'
      : ' data-chart-basis="' + mark.basis + '" data-chart-amount="' + mark.amount + '" data-chart-anchor="' + evidenceData(mark.anchor) + '"');
}

function endpointAttributes(end: QuantitativeEndpoint): string {
  return PRESENTATION + ' data-chart-endpoint="' + escape(end.id) + '" data-epistemic="' + end.label + '" data-chart-amount="' + end.amount
    + '" data-chart-members="' + end.members.map(({ mark }) => escape(mark)).join(' ') + '" data-chart-member-count="' + end.memberCount
    + '" data-chart-composition="' + evidenceData(end.composition) + '"';
}

function stackAttributes(chart: QuantitativeChart, stack: QuantitativeStack): string {
  const attr = PRESENTATION + ' data-chart-stack="' + escape(chart.id + '-' + stack.sample) + '" data-chart-expected-slots="' + stack.expectedSlots + '"';
  if (stack.state === 'available') return attr;
  const { cause } = stack;
  const why = cause.kind === 'bounds' ? '' : ' data-epistemic="unknown" data-unknown-reason="' + cause.reason + '"';
  const first = cause.kind === 'member' ? ' data-chart-first-unavailable="' + escape(cause.mark) + '"' : '';
  return attr + ' data-chart-aggregate-unavailable="' + cause.kind + '"' + why + first;
}

function segmentAttributes(segment: QuantitativeChart['segments'][number]): string {
  return PRESENTATION + ' data-chart-segment="' + escape(segment.id) + '" data-chart-from="' + escape(segment.from) + '" data-chart-to="'
    + escape(segment.to) + '"';
}

/** Geometry starts with the exact canonical strings of the safe projection. Subtract while exact before mapping to pixels. */
function scaleCoefficient(value: string): bigint {
  const negative = value.startsWith('-');
  const [integer, fractional = ''] = (negative ? value.slice(1) : value).split('.');
  const coefficient = BigInt(integer! + fractional.padEnd(18, '0'));
  return negative ? -coefficient : coefficient;
}

function linear(values: readonly bigint[], first: number, last: number): (value: bigint) => number {
  const min = values.reduce((a, b) => a < b ? a : b, values[0] ?? 0n);
  const max = values.reduce((a, b) => a > b ? a : b, values[0] ?? 0n);
  if (min === max) return () => (first + last) / 2;
  return (value) => first + (last - first) * Number(value - min) / Number(max - min);
}

/** A small signed cap starts at the scaled value and remains legible when it would coincide with the baseline. */
function tinyCap(fromX: number, width: number, y: number, amount: string): string {
  const offset = amount.startsWith('-') ? TINY_CAP_OFFSET : -TINY_CAP_OFFSET;
  return ' data-chart-tiny="true" d="M ' + number(fromX + width / 2) + ' ' + number(y) + ' v ' + offset
    + ' M ' + number(fromX) + ' ' + number(y + offset) + ' h ' + width + '"';
}

function markPath(mark: AvailableMark, x: number, y: number, zero: number, bar: boolean, series = 0, zeroOffset = 0): string {
  const attributes = markAttributes(mark) + descriptionOf(mark.id);
  const className = 'chart-mark chart-mark-' + mark.label;
  if (!bar && series === 0) return '<circle class="' + className + '"' + attributes + ' cx="' + number(x) + '" cy="' + number(y) + '" r="5"></circle>';
  if (!bar) {
    const start = (dx: number, dy: number): string => number(x + dx) + ' ' + number(y + dy);
    const shapes = [
      'M ' + start(-4, -4) + ' h 8 v 8 h -8 Z',
      'M ' + start(0, -6) + ' L ' + start(6, 0) + ' L ' + start(0, 6) + ' L ' + start(-6, 0) + ' Z',
      'M ' + start(0, -6) + ' L ' + start(6, 5) + ' L ' + start(-6, 5) + ' Z',
    ];
    return '<path class="' + className + '"' + attributes + ' d="' + shapes[series - 1] + '"></path>';
  }
  if (mark.amount === '0') return '<g' + attributes + '><path class="' + className + '" d="M ' + number(x + zeroOffset - 12) + ' ' + number(zero)
    + ' h 24"></path><text class="chart-label" text-anchor="middle" x="' + number(x + zeroOffset) + '" y="' + number(zero - 5) + '">0</text></g>';
  if (Math.abs(y - zero) < 1) return '<path class="' + className + '"' + attributes + tinyCap(x - 12, 24, y, mark.amount) + '></path>';
  return '<rect class="' + className + '"' + attributes + ' x="' + number(x - 12) + '" y="' + number(Math.min(y, zero))
    + '" width="24" height="' + number(Math.abs(y - zero)) + '"></rect>';
}

function plot(chart: QuantitativeChart, width: number, title: string, description: string, details: string): string {
  const samples = samplesOf(chart);
  const sampleIndices = new Map(chart.samples.map((sample, i) => [sample.id, i]));
  const seriesIndices = new Map(chart.series.map((series, i) => [series.id, i]));
  const coordinates = chart.samples.flatMap(({ position }) => position.state === 'inferred' ? [scaleCoefficient(position.coordinate)] : []);
  const scaleX = linear(coordinates, LEFT + 32, width - LEFT - 32);
  const x = (sample: string): number | undefined => {
    const position = samples.get(sample)?.position;
    if (position?.state === 'inferred') return scaleX(scaleCoefficient(position.coordinate));
    return position?.state === 'categorical' ? LEFT + (sampleIndices.get(sample)! + 0.5) * 80 : undefined;
  };
  const markMap = new Map(chart.marks.map((mark) => [mark.id, mark]));
  const quantities = chart.marks.flatMap((mark) => mark.state === 'available' && x(mark.sample) !== undefined ? [scaleCoefficient(mark.amount)] : []);
  for (const stack of chart.stacks) if (stack.state === 'available') {
    if (stack.negative !== null) quantities.push(scaleCoefficient(stack.negative.amount));
    if (stack.positive !== null) quantities.push(scaleCoefficient(stack.positive.amount));
  }
  const scaleY = linear([0n, ...quantities], BOTTOM, TOP);
  const y = (amount: string): number => scaleY(scaleCoefficient(amount));
  const zero = y('0');
  const svg: string[] = [
    '<svg class="chart-drawing" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="' + escape(title)
      + '" aria-describedby="' + escape(description + ' ' + details) + '" viewBox="0 0 ' + width + ' ' + PLOT_HEIGHT + '" width="' + width + '" height="' + PLOT_HEIGHT + '">',
    '<path class="chart-axis" d="M ' + LEFT + ' ' + number(zero) + ' H ' + (width - LEFT) + '"></path>',
    '<text class="chart-label" x="4" y="' + number(Math.max(14, zero + 4)) + '">0</text>',
  ];
  if (chart.axis.kind === 'numeric') {
    svg.push('<text class="chart-label" x="' + LEFT + '" y="157">Reference positions</text>');
  } else {
    for (const [i, sample] of chart.samples.entries()) {
      svg.push('<text class="chart-label" text-anchor="middle" x="' + number(x(sample.id)!) + '" y="157">S' + (i + 1) + '</text>');
    }
  }
  for (const segment of chart.segments) {
    const from = markMap.get(segment.from), to = markMap.get(segment.to);
    if (from?.state !== 'available' || to?.state !== 'available') continue;
    svg.push('<path class="chart-segment chart-series-' + (seriesIndices.get(segment.series)! + 1)
      + '"' + segmentAttributes(segment) + descriptionOf(segment.id) + ' d="M ' + number(x(from.sample)!) + ' ' + number(y(from.amount))
      + ' L ' + number(x(to.sample)!) + ' ' + number(y(to.amount)) + '"></path>');
  }
  if (chart.kind !== 'stacked-bar') {
    for (const mark of chart.marks) {
      const at = x(mark.sample);
      if (mark.state === 'available' && at !== undefined) svg.push(markPath(mark, at, y(mark.amount), zero, chart.kind === 'bar', seriesIndices.get(mark.series)!));
      if (mark.state === 'unavailable' && at !== undefined) svg.push('<text class="chart-label chart-gap"' + markAttributes(mark) + descriptionOf(mark.id)
        + ' text-anchor="middle" x="' + number(at + seriesIndices.get(mark.series)! * 10)
        + '" y="' + number(Math.min(PLOT_HEIGHT - 20, zero + 13)) + '">?</text>');
    }
  } else {
    for (const stack of chart.stacks) {
      const at = x(stack.sample)!;
      const stackId = chart.id + '-' + stack.sample;
      if (stack.state === 'unavailable') {
        svg.push('<text class="chart-label"' + stackAttributes(chart, stack) + descriptionOf(stackId)
          + ' text-anchor="middle" x="' + number(at) + '" y="' + number(Math.max(TOP, zero - 5)) + '">?</text>');
        continue;
      }
      svg.push('<g' + stackAttributes(chart, stack) + descriptionOf(stackId) + '>');
      for (const side of [stack.negative, stack.positive]) if (side !== null) {
        for (const interval of side.members) {
          const mark = markMap.get(interval.mark);
          if (mark?.state !== 'available') continue;
          svg.push(markPath(mark, at, y(interval.end), y(interval.start), true));
        }
        const finalY = y(side.amount);
        const ink = Math.abs(finalY - zero) < 1 ? tinyCap(at + 13, 9, finalY, side.amount)
          : ' d="M ' + number(at + 13) + ' ' + number(finalY) + ' h 9"';
        svg.push('<path class="chart-mark chart-mark-' + side.label + '"' + endpointAttributes(side) + descriptionOf(side.id) + ink + '></path>');
      }
      const zeroMarks = chart.marks.filter((mark): mark is AvailableMark => mark.sample === stack.sample && mark.state === 'available' && mark.amount === '0');
      for (const [i, mark] of zeroMarks.entries()) svg.push(markPath(mark, at, zero, zero, true, 0, (i - (zeroMarks.length - 1) / 2) * 18));
      svg.push('</g>');
    }
  }
  const drawing = svg.join('') + '</svg>';
  assertInertSvg(drawing);
  return drawing;
}

function anchorWords(anchor: QuantitativeAnchor): string {
  if (anchor.kind === 'yaml') return anchor.path + ', line ' + anchor.line + ' (' + anchor.segments.join('.') + ')';
  const partition = anchor.kind === 'derived-tree-fact' ? anchor : anchor.partition;
  const scope = partition === undefined ? '' : partition.scope.kind === 'root' ? 'Root-level Git blobs' : partition.scope.path + ' Git blobs';
  if (anchor.kind === 'derived-tree-fact') return scope;
  return scope === '' ? 'Read the estimate basis' : scope + ' — read the estimate basis';
}

const label = (name: string): string => name[0]!.toUpperCase() + name.slice(1);

function markText(chart: QuantitativeChart, mark: QuantitativeMark, evidenceRoutes: ReadonlyMap<string, string>): string {
  const series = escape(seriesOf(chart).get(mark.series)!.label);
  const context = (mark.sibling === null ? '' : ' · ' + mark.sibling) + (mark.challengePending ? ' · challenge pending' : '')
    + (mark.tier === null ? '' : ' · ' + mark.tier);
  const prefix = '<li id="' + detailId(mark.id) + '"' + markAttributes(mark) + '>';
  if (mark.state === 'unavailable') return prefix + '<b>' + series + '</b> · Unknown — ' + mark.reason + escape(context) + ' · ' + REASON_ACTIONS[mark.reason!] + '</li>';
  const target = evidenceRoutes.get(mark.id);
  const where = escape(anchorWords(mark.anchor));
  const anchor = mark.anchor.kind === 'yaml'
    ? anchorAttributes(mark.anchor.evidence, escape) + ' data-chart-line-digest="' + escape(mark.anchor.lineSha256) + '"'
    : mark.anchor.kind === 'derived-tree-fact'
      ? ' data-chart-fact="' + escape(mark.anchor.fact) + '" data-chart-record-digest="' + escape(mark.anchor.recordSha256) + '"'
        + ' data-chart-target-state="' + escape(mark.anchor.targetState) + '"'
      : ' data-chart-claim="' + escape(mark.anchor.claim) + '"';
  const proof = target === undefined ? where : '<a href="' + escape(target) + '"' + externalSourceRel(target) + anchor + '>' + where + '</a>';
  return prefix + '<b>' + series + '</b> · ' + escape(mark.amount) + ' ' + chart.unit
    + ' · ' + label(mark.label) + escape(context) + ' · ' + proof + '</li>';
}

function endpoint(chart: QuantitativeChart, end: QuantitativeEndpoint | null, name: 'positive' | 'negative'): string {
  if (end === null) return '<p>No ' + name + ' contributors.</p>';
  const value = '<p id="' + detailId(end.id) + '"' + endpointAttributes(end) + '><b>' + label(name) + ' total</b> · '
    + escape(end.amount) + ' ' + chart.unit + ' · ' + label(end.label) + ' · ' + end.memberCount + ' contributor(s)</p>';
  const rows = end.members.map((member) => {
    const series = chart.marks.find((mark) => mark.id === member.mark)?.series;
    return '<li' + PRESENTATION + ' data-chart-member="' + escape(member.mark) + '">' + escape(seriesOf(chart).get(series!)!.label + ' · ' + member.start + ' to ' + member.end + ' ' + chart.unit) + '</li>';
  });
  const attributes = '<dl class="chart-composition">' + [...Object.entries(end.composition)].map(([name, counts]) =>
    '<dt>' + escape(label(name)) + '</dt><dd>' + escape(typeof counts === 'number' ? String(counts)
      : Object.entries(counts).map(([key, count]) => key + ' ' + count).join(', ') || 'None') + '</dd>').join('') + '</dl>';
  return value + '<details><summary>Contributors and evidence states</summary><ol>' + rows.join('') + '</ol>' + attributes + '</details>';
}

function stackText(chart: QuantitativeChart, stack: QuantitativeStack): string {
  const prefix = '<div id="' + detailId(chart.id + '-' + stack.sample) + '"' + stackAttributes(chart, stack)
    + '><p>Submitted series slots: ' + stack.expectedSlots + '.</p>';
  if (stack.state === 'available') return prefix + endpoint(chart, stack.positive, 'positive') + endpoint(chart, stack.negative, 'negative') + '</div>';
  const { cause } = stack;
  let explanation: string;
  if (cause.kind === 'bounds') explanation = 'Sum exceeds the chart&#39;s quantity bound.';
  else if (cause.kind === 'overlap') explanation = 'Totals unavailable (mapping-coverage-absent). Each component needs a distinct eligible root or directory scope.';
  else {
    const series = chart.marks.find((mark) => mark.id === cause.mark)!.series;
    explanation = 'Totals unavailable (' + cause.reason + '). First unavailable component: ' + escape(seriesOf(chart).get(series)!.label) + '.';
  }
  return prefix + '<p>' + explanation + '</p></div>';
}

function chartText(chart: QuantitativeChart, evidenceRoutes: ReadonlyMap<string, string>): string {
  const rows = chart.samples.map((sample) => {
    const position = sample.position.state === 'inferred' && chart.axis.kind === 'numeric'
      ? ' · authored ' + escape(sample.position.coordinate + ' ' + chart.axis.unit) + ' · Inferred'
      : sample.position.state === 'unavailable' ? ' · position Unknown — ' + sample.position.reason : '';
    const values = chart.marks.filter((mark) => mark.sample === sample.id).map((mark) => markText(chart, mark, evidenceRoutes));
    const stack = chart.stacks.find((stack) => stack.sample === sample.id);
    return '<li><b>' + escape(sample.label) + '</b>' + position + '<ul>' + values.join('') + '</ul>'
      + (stack === undefined ? '' : stackText(chart, stack)) + '</li>';
  });
  const marks = new Map(chart.marks.map((mark) => [mark.id, mark]));
  const samples = samplesOf(chart), series = seriesOf(chart);
  const segments = chart.segments.map((segment) => '<li id="' + detailId(segment.id) + '"' + segmentAttributes(segment) + '>'
    + escape(series.get(segment.series)!.label + ' · ' + samples.get(marks.get(segment.from)!.sample)!.label
      + ' to ' + samples.get(marks.get(segment.to)!.sample)!.label) + '</li>');
  return '<ol class="chart-values">' + rows.join('') + '</ol>'
    + (segments.length === 0 ? '' : '<p>Connected marks</p><ul class="chart-values">' + segments.join('') + '</ul>');
}

export function quantitativeChartMarkup(chart: QuantitativeChart, view: QuantitativeCharts, route: EvidenceRoute): string {
  const caption = 'chart-caption-' + chart.id, description = 'chart-description-' + chart.id, details = 'chart-details-' + chart.id;
  const width = quantitativeFigureWidth(chart.samples.length), { evaluation } = view;
  const evidenceRoutes = new Map<string, string>();
  for (const mark of chart.marks) {
    if (mark.state !== 'available') continue;
    const target = route(mark.anchor);
    if (target !== undefined) evidenceRoutes.set(mark.id, target);
  }
  const textExport = { quantitativeCharts: { ...view, figures: [chart] }, evidenceRoutes: Object.fromEntries(evidenceRoutes) };
  const basis = chart.axis.kind === 'numeric' ? 'The horizontal axis uses authored Inferred reference positions in ' + chart.axis.unit + '.'
    : 'Samples follow their declared order.';
  const legend = 'Drawing key. Filled marks are Observed. Open dashed marks are Inferred. A question mark indicates Unknown. '
    + (chart.axis.kind === 'categorical' ? 'S1, S2 and following labels identify samples in order. ' : '') + basis
    + (chart.kind === 'line' ? '' : ' Short caps show nonzero values below drawing resolution. Positive caps extend upwards and negative caps downwards.')
    + (chart.kind === 'line' ? ' A line links consecutive available marks for one series. A gap has no estimate or measurement. '
      + chart.series.map((series, index) => series.label + ': ' + SERIES_ENCODING[index]).join(' · ') + '.' : '');
  return '<figure id="figure-' + chart.id + '" class="quantitative-chart" data-chart="' + chart.id + '" data-chart-kind="' + chart.kind
    + '" data-chart-width="' + width + '"' + PRESENTATION + ' data-chart-run="' + escape(evaluation.run) + '" data-chart-repository="' + escape(evaluation.repositoryId) + '" data-chart-pin="' + escape(evaluation.pin)
    + '" data-chart-draft="' + escape(evaluation.draftSha256) + '" data-chart-as-of="' + escape(evaluation.asOf)
    + '" data-chart-selection="' + escape(chart.selection.figure) + '" data-chart-home="' + chart.home.kind
    + (chart.home.kind === 'overview' ? '' : '" data-chart-home-target="' + escape(chart.home.target))
    + '" data-chart-measure="' + escape(chart.measure) + '" data-chart-axis="' + chart.axis.kind + '" data-chart-unit="' + chart.unit + '">'
    + '<figcaption id="' + caption + '">' + escape(chart.title) + '<span class="figure-question">' + escape(chart.question) + '</span></figcaption>'
    + '<div class="chart-forms">' + plot(chart, width, caption, description, details) + '<p id="' + description + '" class="chart-key">' + escape(legend) + '</p>'
    + '<div id="' + details + '">'
    + (chart.population === null ? '' : '<p class="chart-population">' + escape(chart.population) + '</p>')
    + (Object.keys(chart.unknownReasons).length === 0 ? '' : '<p class="chart-population">Unknown slots by primary reason: '
      + Object.entries(chart.unknownReasons).map(([reason, count]) => reason + ' ' + count).join(' · ') + '.</p>')
    + chartText(chart, evidenceRoutes) + '</div></div><div hidden data-chart-export="' + escape(JSON.stringify(textExport)) + '"></div></figure>';
}

export const QUANTITATIVE_CHART_CSS = `.quantitative-chart,.chart-forms{min-inline-size:${tokens.length.none};overflow-wrap:anywhere}.chart-forms{container-type:inline-size}`
  + `.quantitative-chart svg.chart-drawing{display:none;max-width:none;min-width:${tokens.length.none};background:var(--d-surface-2);border-radius:${tokens.radius.chartPanel}}`
  + `.chart-drawing .chart-axis,.chart-drawing .chart-segment,.chart-drawing .chart-mark{stroke:var(--ink);stroke-width:${tokens.line.chartStroke}}`
  + '.chart-drawing .chart-axis,.chart-drawing .chart-segment{fill:none}'
  + `.chart-drawing .chart-mark-observed{fill:var(--ink)}.chart-drawing .chart-mark-inferred{fill:var(--d-surface-2);stroke-dasharray:${tokens.dash.chartInferred}}`
  + `.chart-drawing .chart-series-2{stroke-dasharray:${tokens.dash.chartSeriesTwo}}.chart-drawing .chart-series-3{stroke-dasharray:${tokens.dash.chartSeriesThree}}.chart-drawing .chart-series-4{stroke-dasharray:${tokens.dash.chartSeriesFour}}`
  + `.chart-drawing .chart-label{font-size:${tokens.type.chartLabel};fill:var(--ink);stroke:none}.chart-values,.chart-values ul,.chart-values ol{padding-inline-start:${tokens.spacing.chartListIndent}}`
  + `.chart-values,.chart-key,.chart-population{font-size:${tokens.type.chartLabel}}.chart-values li[data-chart-slot]{display:list-item;padding:${tokens.spacing.chartRowPad} ${tokens.spacing.none} ${tokens.spacing.chartRowPad} ${tokens.spacing.markInset};margin:${tokens.spacing.tight} ${tokens.spacing.none}}`
  + `.chart-values a,.chart-values summary{overflow-wrap:anywhere}.chart-values summary:focus-visible{outline:${tokens.line.focus} solid var(--focus);outline-offset:${tokens.line.focus}}`
  + tokens.quantitativeFormWidths.map(width => `@container (width >= ${width}px){.quantitative-chart[data-chart-width="${width}"] svg.chart-drawing{display:block}}`).join('');
