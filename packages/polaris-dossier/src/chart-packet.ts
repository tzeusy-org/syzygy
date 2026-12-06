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

/** The alternative is used only to compare a verified historical verdict's packet digest.
 * It cannot restore values or evidence to a packet served to a reviewer. */
export function screenedChartPacket(doc: Readonly<Record<string, unknown>>, charts: readonly ResolvedChart[], historicalCountState = false): Readonly<Record<string, unknown>> {
  const at = new Map(charts.map((resolved) => [resolved.index, resolved]));
  const diagrams = list(doc['diagrams']).flatMap((diagram, index) => {
    if (!isRecord(diagram) || !isChartKind(diagram['kind'])) return [diagram];
    const resolved = at.get(index);
    if (resolved === undefined) return [];
    const { chart, values } = resolved;
    const formerState = new Map<number, { state: 'observed' } | { state: 'inferred'; claim: string }>();
    if (historicalCountState) {
      for (const [i, entry] of chart.values.entries()) {
        const value = values[i]!;
        if (value.label !== 'unknown' || value.lostCountRecord !== true) continue;
        if ('witness' in entry && entry.witness.scope.kind !== 'yaml') formerState.set(i, { state: 'observed' });
        if ('estimate' in entry && entry.estimate.scope !== undefined) formerState.set(i, { state: 'inferred', claim: entry.estimate.claim });
      }
    }
    const withheld = chart.axis.kind === 'numeric' ? unavailableChartPositions(values.filter((_, i) => !formerState.has(i))) : new Map();
    return [{
      id: chart.id, kind: chart.kind, home: chart.home, title: chart.title, question: chart.question,
      axis: chart.axis, measure: chart.measure, series: chart.series.map(({ id }) => ({ id })),
      samples: chart.samples.map(({ id, coordinate }) => {
        const reason = withheld.get(id);
        if (reason !== undefined) return { id, position: { state: 'unknown', reason } };
        return coordinate === undefined ? { id } : { id, position: { state: 'inferred', coordinate } };
      }),
      values: values.map((value, i) => {
        const slot = { sample: value.sample, series: value.series, state: value.label, challengePending: value.challengePending, sibling: value.sibling, tier: value.tier };
        const previous = formerState.get(i);
        if (previous !== undefined) return { ...slot, ...previous };
        if (value.label === 'unknown') return { ...slot, reason: value.reason };
        if (value.label === 'inferred') return { ...slot, claim: value.anchor.claim };
        return slot;
      }),
    }];
  });
  return { ...doc, diagrams };
}
