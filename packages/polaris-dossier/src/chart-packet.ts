import { isRecord } from '@syzygy/support';
import { isChartKind } from './chart-draft.js';
import { type ResolvedChart } from './chart-evidence.js';
import { list } from './check-model.js';

/** Each refused proof suppresses its numeric sample position before any consumer constructs geometry or copy. */
export function unavailableChartPositions(values: ResolvedChart['values']): ReadonlyMap<string, Extract<ResolvedChart['values'][number], { label: 'unknown' }>['reason']> {
  const unavailable = new Map<string, Extract<ResolvedChart['values'][number], { label: 'unknown' }>['reason']>();
  for (const value of values) if (value.label === 'unknown' && value.refused && !unavailable.has(value.sample)) unavailable.set(value.sample, value.reason);
  return unavailable;
}

export function screenedChartPacket(doc: Readonly<Record<string, unknown>>, charts: readonly ResolvedChart[]): Readonly<Record<string, unknown>> {
  const at = new Map(charts.map((resolved) => [resolved.index, resolved]));
  const diagrams = list(doc['diagrams']).flatMap((diagram, index) => {
    if (!isRecord(diagram) || !isChartKind(diagram['kind'])) return [diagram];
    const resolved = at.get(index);
    if (resolved === undefined) return [];
    const { chart, values } = resolved;
    const withheld = chart.axis.kind === 'numeric' ? unavailableChartPositions(values) : new Map();
    return [{
      id: chart.id, kind: chart.kind, home: chart.home, title: chart.title, question: chart.question,
      axis: chart.axis, measure: chart.measure, series: chart.series.map(({ id }) => ({ id })),
      samples: chart.samples.map(({ id, coordinate }) => {
        const reason = withheld.get(id);
        if (reason !== undefined) return { id, position: { state: 'unknown', reason } };
        return coordinate === undefined ? { id } : { id, position: { state: 'inferred', coordinate } };
      }),
      values: values.map((value) => {
        const slot = { sample: value.sample, series: value.series, state: value.label, challengePending: value.challengePending, sibling: value.sibling, tier: value.tier };
        if (value.label === 'unknown') return { ...slot, reason: value.reason };
        if (value.label === 'inferred') return { ...slot, claim: value.anchor.claim };
        return slot;
      }),
    }];
  });
  return { ...doc, diagrams };
}
