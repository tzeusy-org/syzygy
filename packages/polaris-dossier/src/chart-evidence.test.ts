import type { LocalDerivedStructure } from '@syzygy/polaris-generation-core/live';
import { sha256 } from '@syzygy/support';
import { describe, expect, it } from 'vitest';
import { chartProofFindings, evaluateChartEvidence, type ChartEvidenceInputs, type ChartEvaluationState } from './chart-evidence.js';
import { declaredChartLimits } from './chart-literal.js';
import { screenedChartPacket } from './chart-packet.js';
import { projectQuantitativeCharts } from './chart-projection.js';
import { deriveTreeFacts } from './derive.js';
import type { DossierScreen } from './screen.js';

const PATH = 'alpha/values.yaml', OTHER = 'beta/values.yaml';
const OID = '1'.repeat(40), OID2 = '2'.repeat(40);
const RAW = '# fixture\r\nrequest:\r  timeoutMs: 1.000000000000000100\n  maxRetries: 2\r\nstorage:\n  maxBytes: 30\r\n';
const LINE = '  timeoutMs: 1.000000000000000100';
const PIN = '3'.repeat(40);
const binding = { run: 'run-fixture', repositoryId: 'example-project', pin: PIN, draftSha256: '4'.repeat(64), asOf: '2026-12-03T11:00:00.000Z' };
const policy = { policyId: 'currency', policyVersion: '1', sha256: '5'.repeat(64), bounds: new Map([['top-level-unit@1', 'pinned-revision']]) };
const screen: DossierScreen = {
  policyId: 'synthetic-screen', policyVersion: '1', policySha256: '6'.repeat(64), projectDocumentation: true,
  screenPath: (file) => file.startsWith('blocked/') ? 'denied-path' : undefined,
  deniesBelow: () => false, contentClass: () => 'code-content', codeContentExemption: false, governanceText: false,
  stageOf: () => 1, twoStage: false, configurationDetectors: 0, documentationExemption: false, scopeDetectors: 0,
  screenBody: (text) => text.includes('MARKER-WITHHELD') ? 'secret-detector-match' : undefined, secretRedaction: true,
  screenTargetBody: () => ({ kind: 'admitted' }), activeContentAsBefore: () => false, scannedAsBefore: () => false, visibility: 'public',
};
const listing = [
  { path: PATH, mode: '100644' }, { path: OTHER, mode: '100644' }, { path: 'alpha/extra.ts', mode: '100755' },
  { path: 'submodule', mode: '160000' }, { path: 'MARKER-WITHHELD/private.ts', mode: '100644' },
];
const fresh = deriveTreeFacts(listing, (file) => file.startsWith('MARKER-WITHHELD'));
const normalInputs = (): ChartEvidenceInputs => ({
  binding, screen, classes: ['code-content'], algorithm: 'sha1',
  admitted: new Map([
    [PATH, { raw: RAW, mode: '100644', objectId: OID }],
    [OTHER, { raw: RAW, mode: '100644', objectId: OID2 }],
  ]),
  excluded: new Set(),
  counts: { stage: 'check', fresh, digest: '7'.repeat(64), policy },
});
const literal = (quantity = '1.0000000000000001', selector = 'c-alpha', path = PATH, objectId = OID) => ({
  quantity, selector, scope: { kind: 'yaml', path, line: 3, segments: ['request', 'timeoutMs'], objectId, lineSha256: sha256(LINE) },
});
const unknown = (sample = 1, series = 1) => ({
  sample: 'sample-' + sample, series: 'series-' + series, unknown: { reason: 'missing-evidence' },
});
const home = { kind: 'section', target: 'performance' };
const figure = (values: readonly unknown[], kind = 'bar') => ({
  kind, id: 'chart-1', title: 'Declared timeout', question: 'What timeout is declared?', relationship: 'What timeout is declared?',
  home, measure: 'declared-timeout', axis: { kind: 'categorical' },
  samples: [{ id: 'sample-1' }], series: [{ id: 'series-1' }], values, disposition: { kind: 'produced', assetIds: ['chart-1'] },
});
const claim = { id: 'claim', label: 'inferred', judgement: true, text: 'Estimate: 12 ms. From the intended request budget.', citations: [], quotations: [] };
const paragraph = { ...claim, id: 'citing-claim', judgement: false, citations: [{ id: 'c-alpha', path: PATH, startLine: 3, endLine: 3 },
  { id: 'c-beta', path: OTHER, startLine: 3, endLine: 3 }] };
const doc = (diagram: Readonly<Record<string, unknown>>) => ({
  schemaVersion: 'polaris-dossier-local-draft-v30', diagrams: [diagram], sections: [{ id: 'performance', paragraphs: [claim, paragraph] }],
});
const valueAt = (source: ReturnType<typeof doc>, inputs = normalInputs()) => evaluateChartEvidence(source, inputs)[0]!.values[0]!;
const witness = (w = literal(), sample = 1) => ({ sample: 'sample-' + sample, series: 'series-1', witness: w });

describe('chart amounts read only from verified ordinary evidence', () => {
  it('maps a whole guarded declaration to its independently derived setting, bytes, amount and source range', () => {
    const source = doc(figure([witness()]));
    const result = valueAt(source);
    expect(result).toMatchObject({ label: 'observed', amount: '1.0000000000000001', anchor: {
      kind: 'yaml', path: PATH, line: 3, segments: ['request', 'timeoutMs'], objectId: OID, lineSha256: sha256(LINE),
      evidence: { identifier: OID, targetState: PIN, fragment: { start: 20, end: 20 + Buffer.byteLength(LINE, 'utf8') } },
    } });
    expect(valueAt(doc(figure([witness(literal('1.0000000000000001', 'c-beta', OTHER, OID2))])))).toMatchObject({ label: 'observed', anchor: { path: OTHER, objectId: OID2 } });
    for (const proposed of [literal('1'), literal('1.0000000000000001', 'c-beta'), { ...literal(), scope: { ...literal().scope, lineSha256: '0'.repeat(64) } }]) {
      expect(valueAt(doc(figure([witness(proposed)])))).toEqual({
        label: 'unknown', reason: 'missing-evidence', refused: true, sample: 'sample-1', series: 'series-1', tier: null, challengePending: false, sibling: null,
      });
    }
  });

  it.each([
    'request.timeoutMs: 12', 'request:\n  timeoutMs: 01', 'request:\n  timeoutMs: 1e1', 'request:\n  timeoutMs: 0xC',
    'request:\n  timeoutMs: 4\n  timeoutMs: 6', 'request:\n  timeoutMs: 4\nrequest:\n  maxRetries: 2',
    'request:\n  invalidKey: 12', 'request: &name\n  timeoutMs: 12', 'request:\n  timeoutMs:', 'request:\n  timeoutMs: 12 # inline',
    'request:\n  timeoutMs: 12\nstorage:', 'request:\n  timeoutMs: 12\n  maxRetries: 1.0',
    '# ' + 'z'.repeat(16_383) + '\nrequest:\n  timeoutMs: 12', '# fixture\n'.repeat(127) + 'request:\n  timeoutMs: 12',
  ])('refuses the entire noncovered candidate %s', (raw) => expect(declaredChartLimits(PATH, raw)).toBeUndefined());

  it('excludes current screening refusals before a missing selector and never promotes a redacted body to proof', () => {
    const source = doc(figure([witness(literal('1.0000000000000001', 'c-absent', 'blocked/values.yaml'))]));
    expect(valueAt(source)).toMatchObject({ label: 'unknown', reason: 'excluded-content' });
    const valid = doc(figure([witness()]));
    const inputs = normalInputs();
    const redacted = new Map(inputs.admitted);
    redacted.set(PATH, { ...redacted.get(PATH)!, withheld: [1] });
    expect(valueAt(valid, { ...inputs, admitted: redacted })).toMatchObject({ label: 'unknown', reason: 'excluded-content' });
    expect(valueAt(valid, { ...inputs, classes: [] })).toMatchObject({ label: 'unknown', reason: 'excluded-content' });
    const detail = chartProofFindings(evaluateChartEvidence(source, inputs));
    expect(detail).toEqual([{ kind: 'chart-value-witness', at: '$.diagrams[0].values[0]', detail: 'chart-1 / sample-1 / series-1 is unavailable (excluded-content)' }]);
  });

  it('admits the one ordinary same-home estimate and respects its current counted support', () => {
    const estimate = { sample: 'sample-1', series: 'series-1', estimate: { quantity: '12', claim: 'claim' } };
    const source = doc(figure([estimate]));
    expect(valueAt(source)).toMatchObject({ label: 'inferred', amount: '12', anchor: { kind: 'estimate-claim', claim: 'claim' } });
    expect(valueAt(source, { ...normalInputs(), estimateStanding: () => 'excluded-content' })).toMatchObject({ label: 'unknown', reason: 'excluded-content' });
    expect(valueAt(doc(figure([{ ...estimate, estimate: { ...estimate.estimate, quantity: '1' } }])))).toMatchObject({ label: 'unknown', reason: 'missing-evidence' });
    expect(valueAt(doc({ ...figure([estimate]), home: { kind: 'overview' } }))).toMatchObject({ label: 'unknown', reason: 'reference-unresolvable' });
  });

  it('retires raw numeric packet inputs on proof loss and compares actual admitted challenge identity', () => {
    const source = doc({ ...figure([witness(), unknown(2)], 'line'), axis: { kind: 'numeric', unit: 'ms' },
      samples: [{ id: 'sample-1', coordinate: '77' }, { id: 'sample-2', coordinate: '78' }] });
    const initial = evaluateChartEvidence(source, normalInputs());
    const { asOf: _, ...identity } = binding;
    const admitted: ChartEvaluationState = { ...identity, chart: 'chart-1', sample: 'sample-1', series: 'series-1',
      state: 'admitted-suspension', pending: true, sibling: 'editorial-draft' };
    const changed = evaluateChartEvidence(source, { ...normalInputs(), evaluations: [admitted] });
    const safe = JSON.stringify(screenedChartPacket(source, changed).diagrams);
    expect(safe).toContain('challenge-suspended');
    expect(safe).toContain('"coordinate":"78"');
    for (const unavailable of ['"77"', PATH, OID, 'c-alpha', '1.0000000000000001']) expect(safe).not.toContain(unavailable);
    expect(sha256(JSON.stringify(screenedChartPacket(source, initial)))).not.toBe(sha256(JSON.stringify(screenedChartPacket(source, changed))));
    const unrelated = evaluateChartEvidence(source, { ...normalInputs(), evaluations: [{ ...admitted, draftSha256: '9'.repeat(64) }] });
    expect(unrelated[0]!.values[0]!.label).toBe('observed');
    const pending = evaluateChartEvidence(source, { ...normalInputs(), evaluations: [{ ...admitted, state: 'pending' }] });
    expect(pending[0]!.values[0]).toMatchObject({ label: 'observed', challengePending: true, sibling: 'editorial-draft' });
  });
});

const count = (quantity: string, selector: string, scope: object, series = 1) => ({ sample: 'sample-1', series: 'series-' + series, witness: { quantity, scope, selector } });
const populationFigure = (values: readonly unknown[], stacked = false) => doc({
  ...figure(values, stacked ? 'stacked-bar' : 'bar'), title: 'Eligible Git blob count', question: 'How many eligible Git blob entries are in each scope?',
  relationship: 'How many eligible Git blob entries are in each scope?', measure: 'eligible-tree-blob-count',
  series: stacked ? [{ id: 'series-1' }, { id: 'series-2' }] : [{ id: 'series-1' }],
});

describe('count evidence and quantitative projection', () => {
  it('witnesses real zero at the established root and refuses an absent directory or same-valued foreign scope', () => {
    const root = populationFigure([count('0', '_tree-root', { kind: 'root' })]);
    expect(valueAt(root)).toMatchObject({ label: 'observed', amount: '0', anchor: { fact: '_tree-root', currencyBound: 'pinned-revision' } });
    expect(valueAt(populationFigure([count('0', '_tree-root', { kind: 'directory', path: 'absent' })]))).toMatchObject({ reason: 'mapping-coverage-absent' });
    expect(valueAt(populationFigure([count('1', '_tree-unit-2', { kind: 'directory', path: 'alpha' })]))).toMatchObject({ reason: 'missing-evidence' });
    const data = normalInputs().counts;
    if (data.stage !== 'check') throw new Error('fixture: wrong stage');
    expect(valueAt(root, { ...normalInputs(), counts: { ...data, policy: null } })).toMatchObject({ reason: 'no-currency-bound-declared' });
  });

  it('uses exact ordered side intervals, witnessed component claims, and explicit empty sides', () => {
    const source = populationFigure([count('0', '_tree-root', { kind: 'root' }), count('2', '_tree-unit-1', { kind: 'directory', path: 'alpha' }, 2)], true);
    const rendered = projectQuantitativeCharts(binding, evaluateChartEvidence(source, normalInputs()));
    expect(rendered.figures[0]!.stacks[0]).toMatchObject({ state: 'available', negative: null, positive: {
      label: 'observed', amount: '2', memberCount: 1, members: [{ mark: 'chart-1-sample-1-series-2', start: '0', end: '2' }],
      composition: { labels: { observed: 1, inferred: 0, unknown: 0 },
        tiers: { 'gate-backed': 0, 'report-fact': 0, 'reduced-fidelity': 0, 'asserted-by-worker': 0, 'declared-only': 0, suspended: 0, untiered: 1 } },
    } });
    const overlap = populationFigure([count('0', '_tree-root', { kind: 'root' }), count('0', '_tree-root', { kind: 'root' }, 2)], true);
    const repeated = projectQuantitativeCharts(binding, evaluateChartEvidence(overlap, normalInputs())).figures[0]!;
    expect(repeated.marks.every((mark) => mark.state === 'available')).toBe(true);
    expect(repeated.stacks[0]).toEqual({ sample: 'sample-1', expectedSlots: 2, state: 'unavailable', cause: { kind: 'overlap', reason: 'mapping-coverage-absent' } });
  });

  it('keeps signed disjoint estimate sides exact and withholds both endpoints on either overflow', () => {
    const project = (amounts: readonly string[]) => {
      const scopes = [{ kind: 'root' }, { kind: 'directory', path: 'alpha' }, { kind: 'directory', path: 'beta' }];
      const diagram = {
        ...figure([], 'stacked-bar'), measure: 'estimated-file-count-change', title: 'Estimated change in eligible Git blob count',
        question: 'How might eligible Git blob counts change?', relationship: 'How might eligible Git blob counts change?',
        series: amounts.map((_, i) => ({ id: 'series-' + (i + 1) })),
        values: amounts.map((quantity, i) => ({
          sample: 'sample-1', series: 'series-' + (i + 1), estimate: { quantity, scope: scopes[i], claim: 'claim-' + (i + 1) },
        })),
      };
      const source = { ...doc(diagram), sections: [{ id: 'performance', paragraphs: amounts.map((amount, i) => ({
        ...claim, id: 'claim-' + (i + 1), text: 'Estimate: ' + amount + ' files. Based on the declared migration.',
      })) }] };
      return projectQuantitativeCharts(binding, evaluateChartEvidence(source, normalInputs())).figures[0]!;
    };
    const complete = project(['3', '-2', '0']);
    expect(complete.stacks[0]).toMatchObject({
      state: 'available', positive: { amount: '3', label: 'inferred', memberCount: 1, members: [{ mark: 'chart-1-sample-1-series-1', start: '0', end: '3' }] },
      negative: { amount: '-2', label: 'inferred', memberCount: 1, members: [{ mark: 'chart-1-sample-1-series-2', start: '0', end: '-2' }] },
    });
    expect(complete.marks[2]).toMatchObject({ amount: '0', state: 'available' });
    for (const amounts of [['700000000000', '600000000000', '-1'], ['-700000000000', '-600000000000', '1']]) {
      const overflowed = project(amounts);
      expect(overflowed.stacks[0]).toEqual({ sample: 'sample-1', expectedSlots: 3, state: 'unavailable', cause: { kind: 'bounds' } });
      expect(overflowed.marks.map((mark) => mark.state === 'available' ? mark.amount : mark.reason)).toEqual(amounts);
    }
  });

  it('gives one failing component precedence and retires only the count-proved slots with missing or stale records', () => {
    const missing: LocalDerivedStructure = { state: 'missing', revision: PIN, unknownReason: 'missing-evidence' };
    const source = populationFigure([count('0', '_tree-root', { kind: 'root' }), count('2', '_tree-unit-1', { kind: 'directory', path: 'alpha' }, 2)], true);
    const { asOf: _, ...identity } = binding;
    const inputs = { ...normalInputs(), counts: { stage: 'rebuild' as const, fresh, kept: missing },
      evaluations: [{ ...identity, chart: 'chart-1', sample: 'sample-1', series: 'series-1', state: 'admitted-suspension' as const, pending: true }] };
    const changed = projectQuantitativeCharts(binding, evaluateChartEvidence(source, inputs)).figures[0]!;
    expect(changed.marks.map((mark) => [mark.state, mark.reason])).toEqual([['unavailable', 'challenge-suspended'], ['unavailable', 'missing-evidence']]);
    expect(changed.stacks[0]).toMatchObject({ state: 'unavailable', cause: { kind: 'member', mark: 'chart-1-sample-1-series-1', reason: 'challenge-suspended' } });
    expect(valueAt(doc(figure([witness()])), inputs)).toMatchObject({ label: 'unknown', reason: 'challenge-suspended' });
    expect(valueAt(doc(figure([witness()])), { ...inputs, evaluations: [] })).toMatchObject({ label: 'observed' });
  });
});
