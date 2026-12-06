import { digestCanonicalJson } from '@syzygy/polaris-generation-core/live';
import { sha256 } from '@syzygy/support';
import { describe, expect, it } from 'vitest';
import { fileRepairIssues, repairIssues, type RepairIssue, type RepairTracker } from './benchmark-loss-filing.js';
import { LOSS_JSON_LIMITS, reportBenchmarkLosses } from './benchmark-loss-report.js';
import { scoreBenchmark, type BenchmarkRecord } from './benchmark-win-rule.js';
import { RUNS_PER_SUBJECT, scoreBenchmarkV3, subjectVerdict, type BenchmarkRecordV3 } from './benchmark-win-rule-v3.js';

// A synthetic frozen protocol. The real protocol/1 supplies no maintainer margin.
const syntheticProtocol = '{"maintainerDepthMargin":0.2}';
const digest = sha256(syntheticProtocol);
const margin = JSON.parse(syntheticProtocol).maintainerDepthMargin as number;
const protocol = { version: 1, sha256: digest, score: scoreBenchmark } as const;
const withCeiling = { ...protocol, maintainerDepthMargin: margin };
const commit = 'a'.repeat(40);
const share = (awarded: number) => ({ awarded, possible: 10 });
const claims = (contradicted: number) => ({ sampled: 40, supported: 40 - contradicted, partly: 0, contradicted, notFound: 0 });
const reading = (comprehension: number, depth: number, tokens: number) => ({
  comprehension: share(comprehension), depth: share(depth), correct: 5, tokens, seconds: 10,
});
const record = (name: string): BenchmarkRecord => ({
  format: 'polaris-benchmark-record/1', protocolSha256: digest, pass: 1, opponent: 'full-reach',
  subject: { commit, repository: `github.com/example/${name}` },
  artifactAlone: {
    polaris: { comprehension: share(2), depth: share(6), tasks: null, notStated: null, words: null },
    opponent: { comprehension: share(5), depth: share(9), tasks: null, notStated: null, words: null },
  },
  claims: { polaris: claims(0), opponent: claims(0) },
  cost: { polarisTokens: 500, opponentTokens: 100 },
  withAsking: { polaris: reading(8, 9, 10), sourceReader: reading(8, 9, 10) },
});
const losing = (name: string): BenchmarkRecord => ({
  ...record(name),
  claims: { polaris: claims(10), opponent: claims(0) },
  cost: { polarisTokens: 1100, opponentTokens: 100 },
  withAsking: { polaris: reading(2, 2, 20), sourceReader: reading(8, 9, 10) },
});
const bind = (one: BenchmarkRecord | BenchmarkRecordV3) => digestCanonicalJson(one, LOSS_JSON_LIMITS).digest;
const attribute = (
  one: BenchmarkRecord | BenchmarkRecordV3, dimension: string, cause: string, points: number, comparison = 'benchmark',
) => ({
  comparison, dimension, cause, recordSha256: bind(one),
  items: [{ id: `item-${dimension}`, polaris: 0, comparator: points, possible: points, basis: ['site/system.html'] }],
});
const pass = (...records: unknown[]) => ({ format: 'polaris-benchmark-loss-input/1', protocolSha256: digest, pass: 1, records });
const maintainer = (one: BenchmarkRecord, depth: number) => ({ recordSha256: bind(one), protocolSha256: digest, depth: share(depth) });

function witness(one: BenchmarkRecord | BenchmarkRecordV3, attributions: readonly ReturnType<typeof attribute>[], maintainerAward?: number) {
  const perPageWords: Record<string, number> = {};
  const comparisons = attributions.map(({ dimension, comparison, cause, items }) => {
    if (dimension !== 'depth' && dimension !== 'comprehension') throw new Error('test witness needs a graded comparison');
    const grades = items.map(({ basis, ...grade }) => {
      for (const page of basis) perPageWords[page] = 20;
      return grade;
    });
    const incumbent = comparison === 'maintainer-docs' ? one.artifactAlone.polaris.depth! : one.withAsking!.polaris[dimension]!;
    const comparator = comparison === 'maintainer-docs' ? maintainerAward! : one.withAsking!.sourceReader[dimension]!.awarded;
    const possible = incumbent.possible - grades.reduce((total, item) => total + item.possible, 0);
    const polarisOther = incumbent.awarded - grades.reduce((total, item) => total + item.polaris, 0);
    const comparatorOther = comparator - grades.reduce((total, item) => total + item.comparator, 0);
    if ('run' in one) {
      const point = (total: number, index: number) => Number(Math.max(0, Math.min(1, total - index)).toFixed(6));
      for (let index = 0; index < possible; index++) {
        grades.push({ id: `other-${index}`, possible: 1, polaris: point(polarisOther, index), comparator: point(comparatorOther, index) });
      }
    } else if (possible > 0) {
      grades.push({ id: 'other-items', possible, polaris: polarisOther, comparator: comparatorOther });
    }
    return { dimension, comparison, grades, assessor: { cause, links: items.map(({ id, basis }) => ({ id, basis })) } };
  });
  return {
    protocolSha256: one.protocolSha256, recordSha256: bind(one), pass: one.pass, subject: one.subject, opponent: one.opponent,
    run: 'run' in one ? one.run : null, pageInventory: { pages: Object.keys(perPageWords).length, perPageWords }, comparisons,
  };
}
const witnesses = (...runs: unknown[]) => ({ format: 'polaris-benchmark-loss-witnesses/1', runs });

function syntheticPass() {
  const first = losing('kestrel');
  const comparisons = [attribute(first, 'comprehension', 'prose', 5), attribute(first, 'depth', 'depth', 6),
    attribute(first, 'depth', 'depth', 1, 'maintainer-docs')];
  const others = ([['tern', 'coverage', 8], ['crane', 'coverage', 4], ['petrel', 'navigation', 3], ['heron', 'figure', 2]] as const)
    .map(([name, cause, points]) => {
      const one = losing(name);
      return { record: one, attributions: [attribute(one, 'comprehension', cause, points)] };
    });
  return { input: pass({ record: first, maintainerDepth: maintainer(first, 9), attributions: comparisons }, ...others),
    evidence: witnesses(witness(first, comparisons, 9), ...others.map(({ record: one, attributions }) => witness(one, attributions))) };
}

function syntheticReport() {
  const { input, evidence } = syntheticPass();
  return reportBenchmarkLosses(input, withCeiling, evidence);
}

describe('R18 loss report', () => {
  it('leads with losses, merges causes across repositories and ranks the five selected packets ahead of retained overflow', () => {
    const { input, evidence } = syntheticPass();
    const report = reportBenchmarkLosses(input, withCeiling, evidence);
    expect(Object.keys(report)[0]).toBe('losses');
    expect(report.losses.filter(({ subject }) => subject.repository.endsWith('/kestrel')).map(({ dimension, against }) => [dimension, against])).toEqual([
      ['truth', 'full-reach'], ['answer-economy', 'source-reader'], ['comprehension', 'source-reader'],
      ['depth', 'source-reader'], ['cost', 'full-reach'], ['depth', 'maintainer-docs'],
    ]);
    expect(report.selected.map(({ cause, largestLoss }) => [cause, largestLoss])).toEqual([
      ['coverage', 8], ['depth', 6], ['prose', 5], ['navigation', 3], ['figure', 2],
    ]);
    expect(report.selected[0]?.candidates.map(({ subject, attribution }) => [subject.repository, attribution.items[0]])).toEqual([
      ['github.com/example/tern', { id: 'item-comprehension', polaris: 0, comparator: 8, possible: 8, basis: ['site/system.html'] }],
      ['github.com/example/crane', { id: 'item-comprehension', polaris: 0, comparator: 4, possible: 4, basis: ['site/system.html'] }],
    ]);
    expect(report.overflow.map(({ cause, comparison, largestLoss }) => [cause, comparison, largestLoss])).toEqual([
      ['depth', 'maintainer-docs', 1],
    ]);
    const reversed = reportBenchmarkLosses({ ...input, records: [...input.records].reverse() }, withCeiling, evidence);
    expect(JSON.stringify(reversed)).toBe(JSON.stringify(report));
  });

  it('keeps both recorded opposite-arm losses, with only the strongest attributed repository/dimension candidate', () => {
    const full = losing('kestrel');
    const equal = { ...full, opponent: 'equal-reach' as const };
    const first = [attribute(full, 'comprehension', 'coverage', 1)];
    const second = [attribute(equal, 'comprehension', 'prose', 2)];
    const report = reportBenchmarkLosses(pass(
      { record: full, attributions: first },
      { record: equal, attributions: second },
    ), protocol, witnesses(witness(full, first), witness(equal, second)));
    expect(report.losses.filter(({ dimension }) => dimension === 'comprehension').map(({ opponent }) => opponent)).toEqual(['equal-reach', 'full-reach']);
    expect(report.selected.map(({ cause, candidates }) => [cause, candidates.map(({ opponent }) => opponent)])).toEqual([['prose', ['equal-reach']]]);
  });

  it('files nothing for a passing or unresolved pass, even with unjudged artifact deficits and attribution claims', () => {
    const winning = record('kestrel');
    const unresolved = { ...record('tern'), withAsking: null };
    const report = reportBenchmarkLosses(pass(
      { record: winning, attributions: [attribute(winning, 'depth', 'depth', 2)] },
      { record: unresolved, attributions: [attribute(unresolved, 'depth', 'depth', 2)] },
    ), protocol);
    expect(report.assessments.map(({ verdict }) => verdict)).toEqual(['win', 'unresolved']);
    expect(report.assessments[1]?.open.map(({ dimension }) => dimension)).toEqual(['answer-economy', 'comprehension', 'depth']);
    expect(report.losses).toEqual([]);
    expect(report.selected).toEqual([]);
    expect(report.overflow).toEqual([]);
  });

  it('retains scorer losses when item attribution is missing, malformed, cross-record or inconsistent with measured totals', () => {
    const one = losing('kestrel');
    const foreign = losing('tern');
    const badPage = { ...attribute(one, 'truth', 'coverage', 4), items: [
      { id: 'item-truth', polaris: 0, comparator: 1, possible: 1, basis: ['../system.html'] },
    ] };
    const report = reportBenchmarkLosses(pass({ record: one, attributions: [
      badPage, attribute(foreign, 'answer-economy', 'prose', 1), attribute(one, 'cost', 'other', 2),
      attribute(one, 'comprehension', 'depth', 9),
    ] }), protocol);
    expect(report.losses.map(({ dimension, attribution }) => [dimension, attribution])).toEqual([
      ['truth', { state: 'Unknown', why: 'there is no independently supported item-grade comparison for this loss' }],
      ['answer-economy', { state: 'Unknown', why: 'the attribution lacks a record binding, fixed cause or missed items' }],
      ['comprehension', { state: 'Unknown', why: 'no independently retained witness binds this exact benchmark record and run' }],
      ['depth', { state: 'Unknown', why: 'no item attribution was recorded for this comparison and dimension' }],
      ['cost', { state: 'Unknown', why: 'the attribution lacks a record binding, fixed cause or missed items' }],
    ]);
    expect(report.selected).toEqual([]);
  });

  it('requires the frozen margin and depth scores for the exact record, and treats the exact margin as within it', () => {
    const one = record('kestrel');
    const input = (measurement: unknown) => ({
      ...pass({ record: one, maintainerDepth: measurement, attributions: [attribute(one, 'depth', 'depth', 1, 'maintainer-docs')] }),
      maintainerDepthMargin: 0,
    });
    expect(reportBenchmarkLosses(input(maintainer(one, 9)), protocol).assessments[0]?.maintainerDepth).toEqual({
      state: 'Unknown', why: 'the frozen protocol does not define a maintainer-depth margin',
    });
    expect(reportBenchmarkLosses(input({ ...maintainer(one, 9), recordSha256: bind(record('tern')) }), withCeiling).assessments[0]?.maintainerDepth).toEqual({
      state: 'Unknown', why: 'the maintainer measurement does not bind the same protocol and benchmark record',
    });
    const atMargin = reportBenchmarkLosses(input(maintainer(one, 8)), withCeiling);
    expect(atMargin.assessments[0]?.maintainerDepth).toMatchObject({ state: 'within-margin', gap: 0.2, margin: 0.2 });
    expect(atMargin.selected).toEqual([]);
    const overMargin = reportBenchmarkLosses(input(maintainer(one, 9)), withCeiling, witnesses(
      witness(one, [attribute(one, 'depth', 'depth', 1, 'maintainer-docs')], 9),
    ));
    expect(overMargin.assessments[0]?.verdict).toBe('win');
    expect(overMargin.selected.map(({ cause, comparison }) => [cause, comparison])).toEqual([['depth', 'maintainer-docs']]);
  });

  it('refuses a mixed pass, frozen digest or repeated selected record before producing a plan', () => {
    const one = record('kestrel');
    expect(() => reportBenchmarkLosses(pass({ record: { ...one, pass: 2 } }), protocol)).toThrow('expected this corpus pass');
    expect(() => reportBenchmarkLosses(pass({ record: { ...one, protocolSha256: 'f'.repeat(64) } }), protocol)).toThrow('frozen digest');
    expect(() => reportBenchmarkLosses(pass({ record: one }, { record: one }), protocol)).toThrow('one selected benchmark record');
  });
});

function memoryTracker(overrides?: (issue: RepairIssue, save: () => void) => void) {
  const records = new Map<string, RepairIssue>();
  const creates: string[] = [];
  const reads: string[][] = [];
  const tracker: RepairTracker = {
    read: (ids) => {
      reads.push([...ids]);
      return ids.flatMap((id) => records.get(id) ?? []);
    },
    create: (issue) => {
      creates.push(issue.id);
      if (records.has(issue.id)) throw new Error('duplicate primary key');
      const save = () => { records.set(issue.id, issue); };
      if (overrides === undefined) save();
      else overrides(issue, save);
    },
  };
  return { tracker, creates, reads, records };
}

describe('R18 filing', () => {
  it('only writes the five fixed slots and never touches the tracker for an empty plan', () => {
    const { tracker, creates, reads } = memoryTracker();
    expect(fileRepairIssues(1, [], tracker)).toEqual({ state: 'complete', confirmed: [] });
    expect(reads).toEqual([]);
    expect(creates).toEqual([]);
    const issues = repairIssues(syntheticReport());
    expect(fileRepairIssues(1, issues, tracker)).toEqual({
      state: 'complete', confirmed: ['syzygy-r18p1s1', 'syzygy-r18p1s2', 'syzygy-r18p1s3', 'syzygy-r18p1s4', 'syzygy-r18p1s5'],
    });
    expect(creates).toEqual(['syzygy-r18p1s1', 'syzygy-r18p1s2', 'syzygy-r18p1s3', 'syzygy-r18p1s4', 'syzygy-r18p1s5']);
  });

  it('confirms a lost response after creation and retries only unconfirmed slots after a partial failure', () => {
    let failOnce = true;
    const { tracker, creates } = memoryTracker((issue, save) => {
      if (issue.id === 'syzygy-r18p1s3' && failOnce) { failOnce = false; throw new Error('write failed'); }
      save();
      if (issue.id === 'syzygy-r18p1s1') throw new Error('response lost');
    });
    const issues = repairIssues(syntheticReport());
    expect(fileRepairIssues(1, issues, tracker)).toMatchObject({
      state: 'incomplete', confirmed: ['syzygy-r18p1s1', 'syzygy-r18p1s2'],
    });
    expect(fileRepairIssues(1, issues, tracker).state).toBe('complete');
    expect(fileRepairIssues(1, issues, tracker).state).toBe('complete');
    expect(creates).toEqual([
      'syzygy-r18p1s1', 'syzygy-r18p1s2', 'syzygy-r18p1s3', 'syzygy-r18p1s3', 'syzygy-r18p1s4', 'syzygy-r18p1s5',
    ]);
  });

  it('refuses a changed pass plan without writing any more packets', () => {
    const { tracker, creates, records } = memoryTracker();
    const report = syntheticReport();
    const first = repairIssues(report)[0]!;
    records.set(first.id, first);
    const changed = repairIssues({ ...report, selected: [...report.selected].reverse() });
    expect(fileRepairIssues(1, changed, tracker)).toMatchObject({ state: 'incomplete', confirmed: [] });
    expect(creates).toEqual([]);
  });
});

const v3Digest = sha256('synthetic frozen benchmark protocol/3');
const v3 = { version: 3, sha256: v3Digest, score: scoreBenchmarkV3, subject: subjectVerdict, runsPerSubject: RUNS_PER_SUBJECT } as const;
const v3Pass = (...records: unknown[]) => ({ format: 'polaris-benchmark-loss-input/1', protocolSha256: v3Digest, pass: 1, records });

function v3Record(run: string, aloneComprehension: number): BenchmarkRecordV3 {
  const one = losing('synthetic-v3');
  const model = ['claude-opus-5-5'];
  const polaris = reading(2, 2, 20);
  const sourceReader = reading(8, 8, 10);
  return {
    ...one, format: 'polaris-benchmark-record/3', protocolSha256: v3Digest, run,
    models: { polaris: model, opponent: model, mayAsk: model, sourceReader: model, others: model },
    artifactAlone: { ...one.artifactAlone, polaris: { ...one.artifactAlone.polaris, comprehension: share(aloneComprehension) } },
    claims: { polaris: claims(0), opponent: claims(0) },
    withAsking: { polaris: { ...polaris, comprehension: share(2.333333) }, sourceReader },
    reportedCost: { polarisSeconds: 30, opponentSeconds: 14, polarisOperatorMinutes: 5, opponentOperatorMinutes: 6 },
  };
}

describe('R18 report under protocol/3', () => {
  it('preserves each run’s measured losses and files only from the native weaker selection, ranked at v3 precision', () => {
    const weaker = v3Record('run-z', 2);
    const other = v3Record('run-a', 3);
    const projection = {
      ...attribute(weaker, 'comprehension', 'coverage', 1),
      items: [{ id: 'question-1', polaris: 0.333333, comparator: 1, possible: 1, basis: ['site/paths.html'] }],
    };
    const report = reportBenchmarkLosses(v3Pass(
      { record: weaker, attributions: [projection] },
      { record: other, attributions: [attribute(other, 'cost', 'figure', 3)] },
    ), v3, witnesses(witness(weaker, [projection])));
    expect(report.assessments.map(({ runSelection }) => runSelection)).toEqual([
      { run: 'run-a', countsForSubject: false, subjectVerdict: 'loss' }, { run: 'run-z', countsForSubject: true, subjectVerdict: 'loss' },
    ]);
    expect(report.losses.filter(({ dimension }) => dimension === 'cost').map(({ runSelection }) => runSelection)).toEqual([
      { run: 'run-a', countsForSubject: false, subjectVerdict: 'loss' }, { run: 'run-z', countsForSubject: true, subjectVerdict: 'loss' },
    ]);
    expect(report.selected.map(({ cause, largestLoss, candidates }) =>
      [cause, largestLoss, candidates.map(({ runSelection }) => runSelection?.run)])).toEqual([
      ['coverage', 0.666667, ['run-z']],
    ]);
  });

  it('keeps unprojected losses and absent maintainer depth visible and creates no repair packets', () => {
    const report = reportBenchmarkLosses(v3Pass({ record: v3Record('run-a', 2) }, { record: v3Record('run-z', 3) }), v3);
    expect(report.losses.filter(({ runSelection }) => runSelection?.countsForSubject).map(({ dimension, attribution }) => (
      [dimension, attribution]
    ))).toEqual([
      ['answer-economy', { state: 'Unknown', why: 'no item attribution was recorded' }],
      ['comprehension', { state: 'Unknown', why: 'no item attribution was recorded' }],
      ['depth', { state: 'Unknown', why: 'no item attribution was recorded' }],
      ['cost', { state: 'Unknown', why: 'no item attribution was recorded' }],
    ]);
    expect(report.assessments.map(({ maintainerDepth }) => maintainerDepth)).toEqual([
      { state: 'Unknown', why: 'the frozen protocol does not define a maintainer-depth margin' },
      { state: 'Unknown', why: 'the frozen protocol does not define a maintainer-depth margin' },
    ]);
    expect(report.selected).toEqual([]);
  });

  it('reports single-run losses with an unresolved subject and no repair packets', () => {
    const run = v3Record('run-a', 2);
    const report = reportBenchmarkLosses(v3Pass({ record: run, attributions: [attribute(run, 'cost', 'figure', 3)] }), v3);
    expect(report.assessments[0]).toMatchObject({
      verdict: 'loss', runSelection: { run: 'run-a', countsForSubject: false, subjectVerdict: 'unresolved',
        why: "a subject's verdict rests on at least 2 dossier runs; 1 given" },
    });
    expect(report.losses.map(({ dimension }) => dimension)).toEqual(['answer-economy', 'comprehension', 'depth', 'cost']);
    expect(report.selected).toEqual([]);
  });

  it('rejects pass zero and duplicate or mixed protocol run identities, and refuses to echo an unexpected model ID', () => {
    const run = v3Record('run-a', 2);
    const another = v3Record('run-z', 3);
    expect(() => reportBenchmarkLosses({ ...v3Pass({ record: run }, { record: another }), pass: 0 }, v3)).toThrow('positive corpus pass');
    expect(() => reportBenchmarkLosses(v3Pass({ record: run }, { record: run }), v3)).toThrow('a run is named twice');
    expect(() => reportBenchmarkLosses(v3Pass({ record: run }, { record: { ...another, protocolSha256: digest } }), v3))
      .toThrow('$.protocolSha256');
    const model = 'must-never-appear-in-refusal';
    const malformed = { ...run, models: { ...run.models, opponent: [model] } };
    expect(() => reportBenchmarkLosses(v3Pass({ record: malformed }), v3)).toThrow(
      /^records\[0\]: the frozen benchmark rule refused these fields: \$\.models\.opponent$/u,
    );
  });
});
