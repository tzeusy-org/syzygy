import {
  type QuantitativeChart, type QuantitativeCharts, type QuantitativeComposition,
  type QuantitativeEndpoint, type QuantitativeEvaluation, type QuantitativeMark, type QuantitativeStack,
} from '@syzygy/polaris-generation-core/live';
import { CHART_MEASURES } from './chart-draft.js';
import { type ResolvedChart, type ResolvedChartValue } from './chart-evidence.js';
import { unavailableChartPositions } from './chart-packet.js';
import { chartCoefficient, chartQuantity, quantityFromCoefficient } from './chart-quantity.js';

const FILE_COUNT_POPULATION = 'Counts eligible Git blob entries from pinned paths and modes. Body admission is evaluated separately.';
type Plottable = Extract<QuantitativeMark, { state: 'available' }>;

function projectMark(chart: string, value: ResolvedChartValue): QuantitativeMark {
  const identity = { id: chart + '-' + value.sample + '-' + value.series, sample: value.sample, series: value.series };
  const context = { ...identity, label: value.label, tier: value.tier, sibling: value.sibling, challengePending: value.challengePending };
  if (value.label === 'unknown') {
    return { ...context, state: 'unavailable', reason: value.reason, freshness: value.reason === 'stale-beyond-currency-bound' ? 'stale' : 'unknown' };
  }
  return { ...context, state: 'available', reason: null, freshness: value.label === 'observed' ? 'current-pinned-evaluation' : 'as-of-evaluation',
    amount: value.amount, anchor: value.anchor, basis: value.label === 'observed' ? 'computed' : 'authored' };
}

function compositionOf(members: readonly QuantitativeMark[]): QuantitativeComposition {
  const labels = { observed: 0, inferred: 0, unknown: 0 };
  const tiers = { 'gate-backed': 0, 'report-fact': 0, 'reduced-fidelity': 0, 'asserted-by-worker': 0, 'declared-only': 0, suspended: 0, untiered: 0 };
  const reasons: Partial<Record<NonNullable<QuantitativeMark['reason']>, number>> = {};
  const freshness = { 'current-pinned-evaluation': 0, 'as-of-evaluation': 0, stale: 0, unknown: 0 };
  const siblings = { 'dismissed-by-decision': 0, 'unadopted-draft': 0, 'editorial-draft': 0 };
  let challengePending = 0;
  for (const member of members) {
    labels[member.label]++;
    tiers[member.tier ?? 'untiered']++;
    freshness[member.freshness]++;
    if (member.reason !== null) reasons[member.reason] = (reasons[member.reason] ?? 0) + 1;
    if (member.sibling !== null) siblings[member.sibling]++;
    if (member.challengePending) challengePending++;
  }
  return { labels, tiers, reasons, freshness, siblings, challengePending };
}

function partitionOf(mark: Plottable): string | undefined {
  const scoped = mark.anchor.kind === 'derived-tree-fact' ? mark.anchor : mark.anchor.kind === 'estimate-claim' ? mark.anchor.partition : undefined;
  if (scoped === undefined) return undefined;
  return scoped.scope.kind === 'root' ? '.' : scoped.scope.path;
}

function sideOf(id: string, members: readonly Plottable[], sign: 'positive' | 'negative'): QuantitativeEndpoint | null | undefined {
  const included = members.flatMap((member) => {
    const amount = chartCoefficient(chartQuantity(member.amount)!);
    return (sign === 'positive' ? amount > 0n : amount < 0n) ? [{ member, amount }] : [];
  });
  if (included.length === 0) return null;
  const total = included.reduce((sum, entry) => sum + entry.amount, 0n);
  const amount = quantityFromCoefficient(total);
  if (amount === undefined) return undefined;
  let cursor = 0n;
  const intervals = included.map(({ member, amount: step }) => {
    const start = quantityFromCoefficient(cursor)!;
    cursor += step;
    return { mark: member.id, start, end: quantityFromCoefficient(cursor)! };
  });
  return { id: id + '-' + sign, amount, label: included.every(({ member }) => member.label === 'observed') ? 'observed' : 'inferred',
    members: intervals, memberCount: intervals.length, composition: compositionOf(included.map(({ member }) => member)) };
}

function stackOf(chart: string, sample: string, marks: readonly QuantitativeMark[]): QuantitativeStack {
  const base = { sample, expectedSlots: marks.length };
  const first = marks.find((mark) => mark.state === 'unavailable');
  if (first !== undefined) return { ...base, state: 'unavailable', cause: { kind: 'member', mark: first.id, reason: first.reason! } };
  const members = marks.filter((mark): mark is Plottable => mark.state === 'available');
  const partitions = members.map(partitionOf);
  if (partitions.includes(undefined) || new Set(partitions).size !== partitions.length) {
    return { ...base, state: 'unavailable', cause: { kind: 'overlap', reason: 'mapping-coverage-absent' } };
  }
  const baseId = chart + '-' + sample;
  const positive = sideOf(baseId, members, 'positive');
  const negative = sideOf(baseId, members, 'negative');
  return positive === undefined || negative === undefined ? { ...base, state: 'unavailable', cause: { kind: 'bounds' } }
    : { ...base, state: 'available', positive, negative };
}

function projectChart({ chart, values }: ResolvedChart): QuantitativeChart {
  const measure = CHART_MEASURES[chart.measure];
  const numeric = chart.axis.kind === 'numeric';
  const suppressed = numeric ? unavailableChartPositions(values) : new Map();
  const marks = values.map((value) => projectMark(chart.id, value));
  const unknownReasons: Partial<Record<NonNullable<QuantitativeMark['reason']>, number>> = {};
  for (const mark of marks) if (mark.reason !== null) unknownReasons[mark.reason] = (unknownReasons[mark.reason] ?? 0) + 1;
  const samples = chart.samples.map(({ id, coordinate }, i): QuantitativeChart['samples'][number] => {
    const reason = suppressed.get(id);
    const position = reason !== undefined ? { state: 'unavailable' as const, reason }
      : coordinate === undefined ? { state: 'categorical' as const } : { state: 'inferred' as const, coordinate };
    return { id, label: 'Sample ' + (i + 1), position };
  });
  const series = chart.series.map(({ id }, i) => ({ id, label: 'Series ' + (i + 1) }));
  const segments: QuantitativeChart['segments'][number][] = [];
  if (chart.kind === 'line') {
    for (let i = 1; i < samples.length; i++) {
      if (suppressed.has(samples[i - 1]!.id) || suppressed.has(samples[i]!.id)) continue;
      for (let j = 0; j < series.length; j++) {
        const from = marks[(i - 1) * series.length + j]!, to = marks[i * series.length + j]!;
        if (from.state === 'available' && to.state === 'available') segments.push({
          id: chart.id + '-segment-' + (i + 1) + '-' + (j + 1), series: series[j]!.id, from: from.id, to: to.id,
        });
      }
    }
  }
  const stacks = chart.kind === 'stacked-bar' ? samples.map(({ id }, i) => stackOf(chart.id, id, marks.slice(i * series.length, (i + 1) * series.length))) : [];
  return {
    id: chart.id, kind: chart.kind, home: chart.home, selection: { figure: chart.id, home: chart.home }, title: measure.title, question: measure.question,
    measure: chart.measure, unit: measure.unit, population: measure.unit === 'files' ? FILE_COUNT_POPULATION : null,
    axis: chart.axis.kind === 'numeric' ? { ...chart.axis, basis: 'authored-reference' } : chart.axis,
    samples, series, marks, unknownReasons, segments, stacks,
  };
}

export function projectQuantitativeCharts(evaluation: QuantitativeEvaluation, charts: readonly ResolvedChart[]): QuantitativeCharts {
  return { format: 'polaris-dossier-quantitative-charts/1', evaluation, provenance: 'chart-curated',
    role: 'presentation-artifact', citation: 'non-citable', surfaceState: 'editorial-draft', figures: charts.map(projectChart) };
}
