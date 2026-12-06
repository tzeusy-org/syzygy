import { checkShape } from '@syzygy/polaris-generation-core/live';
import { describe, expect, it } from 'vitest';
import { chartDrafts, chartFigureSchema, chartStructureFindings } from './chart-draft.js';
import { chartCoefficient, chartLiteral, chartQuantity, quantityFromCoefficient } from './chart-quantity.js';
import { collectCitations } from './check-derive.js';
import { draftSchemaDocument } from './draft-schema.js';
import { figurePlanFindings } from './figure-plan.js';
import { pageViewFieldVersionFindings, pageViewFindings, pageViewTableOf } from './page-views.js';

const V29 = 'polaris-dossier-local-draft-v29';
const V30 = 'polaris-dossier-local-draft-v30';
const REV = '498ecd0d6d007db11ddb3aea9428552598a78622';
const slot = (sample: number, series: number) => ({ sample: 'sample-' + sample, series: 'series-' + series, unknown: { reason: 'missing-evidence' } });
const line = () => ({
  kind: 'line', id: 'chart-1', home: { kind: 'section', target: 'performance' },
  title: 'Declared timeout', question: 'What timeout is declared?', relationship: 'What timeout is declared?',
  axis: { kind: 'numeric', unit: 'ms' }, measure: 'declared-timeout',
  samples: [{ id: 'sample-1', coordinate: '1' }, { id: 'sample-2', coordinate: '1.0000000000000001' }],
  series: [{ id: 'series-1' }],
  values: [slot(1, 1), slot(2, 1)],
  disposition: { kind: 'produced', assetIds: ['chart-1'] },
});
const bar = () => ({ ...line(), kind: 'bar', axis: { kind: 'categorical' }, samples: [{ id: 'sample-1' }], values: [slot(1, 1)] });
const stack = () => ({
  ...bar(), id: 'chart-2', kind: 'stacked-bar', measure: 'estimated-file-count-change',
  title: 'Estimated change in eligible Git blob count', question: 'How might eligible Git blob counts change?',
  relationship: 'How might eligible Git blob counts change?', series: [{ id: 'series-1' }, { id: 'series-2' }],
  values: [slot(1, 1), {
    sample: 'sample-1', series: 'series-2', estimate: { quantity: '-7', claim: 'basis-1', scope: { kind: 'directory', path: 'src' } },
  }],
  disposition: { kind: 'produced', assetIds: ['chart-2'] },
});

describe('v30 exact quantitative form', () => {
  it('accepts all three shapes and their figure-local ordinal identities', () => {
    const figures = [bar(), stack(), { ...line(), id: 'chart-3', disposition: { kind: 'produced', assetIds: ['chart-3'] } }];
    expect(chartStructureFindings({ diagrams: figures })).toEqual([]);
    expect(chartDrafts({ diagrams: figures }).map(({ chart }) => [chart.id, chart.kind])).toEqual([
      ['chart-1', 'bar'], ['chart-2', 'stacked-bar'], ['chart-3', 'line'],
    ]);
    const parameters = { pinnedRevision: REV, maxQuestions: 2 };
    const previous = JSON.stringify(draftSchemaDocument(parameters, V29));
    const current = JSON.stringify(draftSchemaDocument(parameters, V30));
    expect(previous).not.toContain('"stacked-bar"');
    expect(current).toContain('"stacked-bar"');
    expect(current).toContain('performance-and-cost');
  });

  it('reports position, literal title and pair mismatches without echoing authored text', () => {
    const changed = { ...line(), id: 'chart-4', title: 'rejected title', samples: [{ id: 'sample-1', coordinate: '1' }, { id: 'sample-1', coordinate: '1' }],
      values: [slot(1, 1), slot(1, 1)] };
    const findings = chartStructureFindings({ diagrams: [changed] });
    expect(findings.map(({ at }) => at)).toEqual([
      '$.diagrams[0].id', '$.diagrams[0].title', '$.diagrams[0].samples[1].id', '$.diagrams[0].samples[1].coordinate', '$.diagrams[0].values[1]',
    ]);
    expect(JSON.stringify(findings)).not.toContain('rejected title');
  });

  it('rejects missing pairs, invalid measure and value domains, and foreign chart identities', () => {
    const malformed = { ...stack(), measure: 'declared-timeout', values: stack().values.slice(1) };
    expect(chartStructureFindings({ diagrams: [{ kind: 'sequence', id: 'chart-2' }, malformed] }).map(({ at }) => at)).toEqual([
      '$.diagrams[0].id', '$.diagrams[1].title', '$.diagrams[1].question', '$.diagrams[1].relationship', '$.diagrams[1].measure',
      '$.diagrams[1].values', '$.diagrams[1].values[0]', '$.diagrams[1].values[0].estimate.scope', '$.diagrams[1].values[0].estimate.quantity',
    ]);
  });

  it('refuses each closed-form mutation at the chart or offending member', () => {
    const fig = line();
    const shape = (figure: unknown) => checkShape({ root: chartFigureSchema('line'), defs: {} }, figure);
    expect(shape(fig)).toEqual([]);
    const tooManySamples = Array.from({ length: 13 }, (_, i) => ({ id: 'sample-' + (i + 1), coordinate: String(i) }));
    const tooManySeries = Array.from({ length: 5 }, (_, i) => ({ id: 'series-' + (i + 1) }));
    expect(shape({ ...fig, samples: tooManySamples })[0]?.path).toBe('$.samples');
    expect(shape({ ...fig, series: tooManySeries })[0]?.path).toBe('$.series');
    expect(shape({ ...fig, caption: 'Free copy' })[0]?.path).toBe('$.caption');
    expect(shape({ ...fig, values: [{ ...slot(1, 1), unknown: { reason: 'excluded-content' } }, slot(2, 1)] })[0]?.path).toBe('$.values[0]');
    expect(shape({ ...fig, values: [{ ...slot(1, 1), estimate: { quantity: '1', claim: 'basis-1' } }, slot(2, 1)] })[0]?.path).toBe('$.values[0]');
    expect(shape({ ...fig, samples: [{ id: 'sample-1', coordinate: '1000000000000' }, fig.samples[1]] })[0]?.path).toBe('$.samples[0].coordinate');
  });

  it('never adds ordinary citations from malformed chart fields or witness locators', () => {
    const ordinary = { id: 'c-1', path: 'docs/readme.md', startLine: 1, endLine: 1 };
    const planted = { id: 'c-2', path: 'other/values.yaml', startLine: 1, endLine: 1 };
    const doc = { diagrams: [{ ...bar(), citations: [planted], values: [{ ...slot(1, 1), witness: { scope: planted, selector: 'c-2' } }] }],
      sections: [{ paragraphs: [{ id: 'basis', citations: [ordinary] }] }] };
    expect(collectCitations(doc).map(({ value }) => value)).toEqual([ordinary]);
  });

  it('preserves page-view separation and the existing plan path', () => {
    const home = { kind: 'section', target: 'performance' };
    const site = { schemaVersion: V30, diagrams: [bar()], sections: [
      { id: 'performance', pageType: 'performance-and-cost', disposition: { kind: 'produced' } },
      { id: 'other', pageType: 'performance-and-cost', disposition: { kind: 'produced' } },
      { id: 'unassigned', pageType: 'performance-and-cost', disposition: { kind: 'produced' } },
    ], poles: [{ sections: ['performance', 'other'] }], deepDives: [], figurePlan: [
      { home: { kind: 'overview' }, omitted: 'Introduction text is sufficient.' },
      { home, question: 'What timeout is declared?', kind: 'bar', figure: 'chart-1' },
      { home: { kind: 'section', target: 'other' }, omitted: 'Source has no limit declaration.' },
      { home: { kind: 'section', target: 'unassigned' }, omitted: 'No reading page is produced.' },
    ] };
    expect(pageViewTableOf(V29)).toBe('polaris-dossier-page-views-v2');
    expect(pageViewTableOf(V30)).toBe('polaris-dossier-page-views-v3');
    expect(pageViewFindings(site, []).map(({ at }) => at)).toEqual(['$.sections[1].pageType']);
    expect(figurePlanFindings(site)).toEqual([]);
    expect(figurePlanFindings({ ...site, schemaVersion: V29 })[0]).toMatchObject({ kind: 'field-version', at: '$.figurePlan[1].kind' });
    expect(pageViewFieldVersionFindings({ ...site, schemaVersion: V29 }).map(({ kind }) => kind)).toEqual(['field-version', 'field-version', 'field-version']);
  });
});

describe('exact chart quantity and source spelling', () => {
  it('keeps the maximum, negative and fractional precision distinct in coefficient arithmetic', () => {
    const whole = chartQuantity('1')!;
    const precise = chartQuantity('1.0000000000000001')!;
    expect(chartCoefficient(precise) - chartCoefficient(whole)).toBe(100n);
    expect(quantityFromCoefficient(chartCoefficient(precise) - chartCoefficient(whole))).toBe('0.0000000000000001');
    expect(quantityFromCoefficient(-15n)).toBe('-0.000000000000000015');
    expect(quantityFromCoefficient(0n)).toBe('0');
    expect(quantityFromCoefficient(chartCoefficient(chartQuantity('999999999999.999999999999999999')!))).toBe('999999999999.999999999999999999');
    expect(quantityFromCoefficient(chartCoefficient(chartQuantity('999999999999.999999999999999999')!) + 1n)).toBeUndefined();
  });

  it.each([1, '-0', '00', '1.0', '1e0', '0x1', '001', '+1', '1 ', '1\n', '1000000000000', '0.0000000000000000001'])(
    'refuses the authored encoding %j', (value) => expect(chartQuantity(value)).toBeUndefined(),
  );

  it('normalizes only fractional tail zeros on the literal source path', () => {
    expect(chartLiteral('1.000000000000000100', true)).toBe('1.0000000000000001');
    expect(chartLiteral('12.000', true)).toBe('12');
    expect(chartLiteral('0.000', true)).toBe('0');
    expect(chartLiteral('12.000', false)).toBeUndefined();
    expect(chartLiteral('12', false)).toBe('12');
    for (const number of ['01', '-1', '+1', '0xC', '1e3', '1_000', '1ms', '3*4', '0.0000000000000000001']) {
      expect(chartLiteral(number, true), number).toBeUndefined();
    }
  });
});
