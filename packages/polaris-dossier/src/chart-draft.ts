import { QUANTITATIVE_MAX_SAMPLES } from '@syzygy/polaris-generation-core/live';
import { checkShape, choice, handle, list, object, one, refs, text, type Schema } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { CHART_QUANTITY_MAX_LENGTH, CHART_QUANTITY_PATTERN, chartCoefficient, type ChartQuantity } from './chart-quantity.js';
import type { CheckFinding } from './check-model.js';

export const CHART_KINDS = ['bar', 'stacked-bar', 'line'] as const;
export const CHART_MEMBERS = ['axis', 'measure', 'samples', 'series', 'values'] as const;
export const CHART_AXIS_UNITS = ['ordinal-index', 'ms', 'bytes', 'files'] as const;

export const CHART_MEASURES = {
  'declared-timeout': { title: 'Declared timeout', question: 'What timeout is declared?', unit: 'ms', keys: ['request', 'timeoutMs'] },
  'declared-retry-limit': { title: 'Declared retry limit', question: 'What retry limit is declared?', unit: 'retries', keys: ['request', 'maxRetries'] },
  'declared-byte-limit': { title: 'Declared byte limit', question: 'What byte limit is declared?', unit: 'bytes', keys: ['storage', 'maxBytes'] },
  'eligible-tree-blob-count': { title: 'Eligible Git blob count', question: 'How many eligible Git blob entries are in each scope?', unit: 'files' },
  'estimated-file-count-change': { title: 'Estimated change in eligible Git blob count', question: 'How might eligible Git blob counts change?', unit: 'files' },
} as const;

export type ChartKind = typeof CHART_KINDS[number];
export type ChartMeasure = keyof typeof CHART_MEASURES;
export type ChartAxis = { readonly kind: 'categorical' } | { readonly kind: 'numeric'; readonly unit: typeof CHART_AXIS_UNITS[number] };
export type ChartHome = { readonly kind: 'overview' } | { readonly kind: 'section' | 'deep-dive'; readonly target: string };

export type ChartCountScope = { readonly kind: 'root' } | { readonly kind: 'directory'; readonly path: string };
export interface ChartLiteralScope {
  readonly kind: 'yaml';
  readonly path: string;
  readonly line: number;
  readonly segments: readonly [string, string];
  readonly objectId: string;
  readonly lineSha256: string;
}
interface WitnessRequest {
  readonly quantity: ChartQuantity;
  readonly scope: ChartLiteralScope | ChartCountScope;
  readonly selector: string;
}
interface EstimateRequest {
  readonly quantity: ChartQuantity;
  readonly claim: string;
  readonly scope?: ChartCountScope;
}
type ChartSlot = { readonly sample: string; readonly series: string };
export type ChartValue = ChartSlot & (
  | { readonly witness: WitnessRequest }
  | { readonly estimate: EstimateRequest }
  | { readonly unknown: { readonly reason: 'missing-evidence' } }
);
export interface ChartDraft {
  readonly id: string;
  readonly kind: ChartKind;
  readonly home: ChartHome;
  readonly title: string;
  readonly question: string;
  readonly axis: ChartAxis;
  readonly measure: ChartMeasure;
  readonly samples: readonly { readonly id: string; readonly coordinate?: ChartQuantity }[];
  readonly series: readonly { readonly id: string }[];
  readonly values: readonly ChartValue[];
}

export const isChartKind = (kind: unknown): kind is ChartKind => CHART_KINDS.some((known) => known === kind);
export const isFileCountMeasure = (measure: ChartMeasure): boolean => CHART_MEASURES[measure].unit === 'files';

const maxSamples = QUANTITATIVE_MAX_SAMPLES, maxSeries = 4;
const quantity: Schema = { type: 'string', minLength: 1, maxLength: CHART_QUANTITY_MAX_LENGTH, pattern: CHART_QUANTITY_PATTERN };
const localOrdinal = (prefix: string): Schema => ({ type: 'string', minLength: prefix.length + 2, maxLength: prefix.length + 4,
  pattern: '^' + prefix + '-[1-9][0-9]{0,2}(?![\\s\\S])' });
const sampleId = localOrdinal('sample'), seriesId = localOrdinal('series');
const sourcePath: Schema = { type: 'string', minLength: 1, maxLength: 1024, pattern: '^[^/\\u0000][^\\u0000]*$' };
const pathSegment: Schema = { type: 'string', minLength: 1, maxLength: 1024, pattern: '^[^/\\u0000]+(?![\\s\\S])' };
const fullObjectId: Schema = { type: 'string', minLength: 40, maxLength: 64, pattern: '^(?:[0-9a-f]{40}|[0-9a-f]{64})(?![\\s\\S])' };
const lineSha256: Schema = { type: 'string', minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}(?![\\s\\S])' };
const segments: Schema = list(choice(['request', 'storage', 'timeoutMs', 'maxRetries', 'maxBytes']), 2, 2);
const yamlScope = object({
  kind: one('yaml'), path: sourcePath, line: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
  segments, objectId: fullObjectId, lineSha256,
});
const countScope: Schema = { oneOf: [object({ kind: one('root') }), object({ kind: one('directory'), path: pathSegment })] };
const countFactId: Schema = { type: 'string', minLength: 10, maxLength: 32, pattern: '^_tree-(?:root|unit-[1-9][0-9]*)(?![\\s\\S])' };
const slot = { sample: sampleId, series: seriesId };
const value: Schema = { oneOf: [
  object({ ...slot, witness: object({ quantity, scope: yamlScope, selector: handle }) }),
  object({ ...slot, witness: object({ quantity, scope: countScope, selector: countFactId }) }),
  object({ ...slot, estimate: object({ quantity, claim: handle, scope: countScope }, ['scope']) }),
  object({ ...slot, unknown: object({ reason: one('missing-evidence') }) }),
] };
const categorical = object({ kind: one('categorical') });
const numeric = object({ kind: one('numeric'), unit: choice(CHART_AXIS_UNITS) });

export function chartFigureSchema(kind: ChartKind): Schema {
  // The inherited relationship slot is present but closed to the same generated question in chartStructure.
  const home: Schema = { oneOf: [object({ kind: one('overview') }), object({ kind: choice(['section', 'deep-dive']), target: handle })] };
  const axis = kind === 'line' ? { oneOf: [categorical, numeric] } : categorical;
  return object({
    id: localOrdinal('chart'), title: text, home, kind: one(kind), relationship: text, question: text,
    axis, measure: choice(Object.keys(CHART_MEASURES)),
    samples: list(object({ id: sampleId, coordinate: quantity }, ['coordinate']), kind === 'line' ? 2 : 1, maxSamples),
    series: list(object({ id: seriesId }), kind === 'stacked-bar' ? 2 : 1, kind === 'bar' ? 1 : maxSeries),
    values: list(value, 1, maxSamples * maxSeries),
    disposition: object({ kind: one('produced'), assetIds: refs(1, 50) }),
  });
}

const localIdentity = (prefix: string, index: number): string => prefix + '-' + (index + 1);
const documents = (value: unknown): readonly unknown[] => Array.isArray(value) ? value : [];

/** Cross-field validation after ordinary structure. The closed schema handles the individual field shapes. */
function chartStructure(chart: ChartDraft & { readonly relationship: string }, index: number): readonly CheckFinding[] {
  const findings: CheckFinding[] = [];
  const at = '$.diagrams[' + index + ']';
  const fail = (member: string, detail: string): void => { findings.push({ kind: 'chart-structure', at: at + '.' + member, detail }); };
  const measure = CHART_MEASURES[chart.measure];
  const files = isFileCountMeasure(chart.measure);
  if (chart.id !== localIdentity('chart', index)) fail('id', 'the chart identity is chart- followed by its one-based diagram position');
  if (chart.title !== measure.title) fail('title', 'use the fixed title of the chart measure');
  if (chart.question !== measure.question) fail('question', 'use the fixed visual question of the chart measure');
  if (chart.relationship !== measure.question) fail('relationship', 'repeat the fixed visual question in the figure envelope');
  if (chart.kind === 'stacked-bar' && !files) fail('measure', 'a stacked bar uses either file-count measure');
  const ordered = chart.axis.kind === 'numeric';
  let prior: bigint | undefined;
  chart.samples.forEach((sample, i) => {
    if (sample.id !== localIdentity('sample', i)) fail('samples[' + i + '].id', 'use the one-based sample identity in order');
    const atCoordinate = 'samples[' + i + '].coordinate';
    if (ordered !== (sample.coordinate !== undefined)) fail(atCoordinate, 'give exact sample coordinates only for a numeric axis');
    if (sample.coordinate === undefined) return;
    const current = chartCoefficient(sample.coordinate);
    if (prior !== undefined && prior >= current) fail(atCoordinate, 'numeric sample coordinates increase strictly');
    prior = current;
  });
  chart.series.forEach((series, i) => {
    if (series.id !== localIdentity('series', i)) fail('series[' + i + '].id', 'use the one-based series identity in order');
  });
  if (chart.values.length !== chart.samples.length * chart.series.length) fail('values', 'give exactly one value for each sample and series pair');
  chart.values.forEach((entry, i) => {
    const atValue = 'values[' + i + ']';
    const sample = localIdentity('sample', Math.floor(i / chart.series.length));
    const series = localIdentity('series', i % chart.series.length);
    if (entry.sample !== sample || entry.series !== series) fail(atValue, 'list values in sample order, then series order');
    if ('unknown' in entry) return;
    const request = 'witness' in entry ? entry.witness : entry.estimate;
    const arm = 'witness' in entry ? '.witness' : '.estimate';
    if ('witness' in entry && chart.measure === 'estimated-file-count-change') fail(atValue + arm, 'file-count change accepts estimates or explicit Unknown');
    if ('witness' in entry && (entry.witness.scope.kind === 'yaml') === files) fail(atValue + arm + '.scope', 'the witness scope must match its measure');
    if ('estimate' in entry && (entry.estimate.scope !== undefined) !== files) fail(atValue + arm + '.scope', 'only file-count estimates carry a partition scope');
    if ((chart.measure !== 'declared-timeout' && request.quantity.includes('.'))
      || (chart.measure !== 'estimated-file-count-change' && request.quantity.startsWith('-'))) {
      fail(atValue + arm + '.quantity', 'use the exact numeric domain of the measure');
    }
  });
  return findings;
}

const producedCharts = (doc: Readonly<Record<string, unknown>>): Set<string> => {
  const ids = documents(doc['diagrams']).flatMap((diagram, i) => isRecord(diagram) && isChartKind(diagram['kind']) ? [localIdentity('chart', i)] : []);
  return new Set(ids);
};

export function chartStructureFindings(doc: Readonly<Record<string, unknown>>): readonly CheckFinding[] {
  const reserved = producedCharts(doc);
  return documents(doc['diagrams']).flatMap((diagram, i): readonly CheckFinding[] => {
    if (!isRecord(diagram)) return [];
    if (isChartKind(diagram['kind'])) {
      const schema = chartFigureSchema(diagram['kind']);
      if (checkShape({ root: schema, defs: {} }, diagram).length !== 0) return [];
      return chartStructure(diagram as unknown as ChartDraft & { readonly relationship: string }, i);
    }
    return typeof diagram['id'] === 'string' && reserved.has(diagram['id'])
      ? [{ kind: 'chart-structure', at: '$.diagrams[' + i + '].id', detail: 'the identity is reserved for its quantitative chart' }] : [];
  });
}

/** The same physical slots are interpreted at check and when rebuilding a previously frozen draft. */
export function chartDrafts(doc: Readonly<Record<string, unknown>>): readonly { readonly chart: ChartDraft; readonly index: number }[] {
  return documents(doc['diagrams']).flatMap((diagram, index) => {
    if (!isRecord(diagram) || !isChartKind(diagram['kind'])) return [];
    const root = chartFigureSchema(diagram['kind']);
    if (checkShape({ root, defs: {} }, diagram).length !== 0) return [];
    const chart = diagram as unknown as ChartDraft & { readonly relationship: string };
    return chartStructure(chart, index).length === 0 ? [{ chart, index }] : [];
  });
}
