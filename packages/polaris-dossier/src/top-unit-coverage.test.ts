import { describe, expect, it } from 'vitest';
import type { LocalPage } from '@syzygy/polaris-generation-core/live';
import type { Salience } from './salience.js';
import { topUnitAdvice, topUnitCoverage, topUnitCoverageGroup, withTopUnitCoverage } from './top-unit-coverage.js';

// REQ-polaris-generation-034 version 2.84 (syzygy-5dhm.78): rule `top-unit-coverage` version 1. Expected values are literals written from
// the specification, never read from the module under test.

type Row = readonly [unit: string, score: number, inbound: number | null, files: number | null, tests: number | null];
const ranking = (rows: readonly Row[], over: Partial<Extract<Salience, { state: 'derived' }>> = {}): Salience => ({
  format: 'polaris-dossier-salience/1', state: 'derived',
  rule: { rule: 'salience-rank', ruleVersion: 1 }, unitRule: { rule: 'top-level-unit', ruleVersion: 1 }, label: 'inferred',
  formula: 'f', tieBreak: 't', weights: { inbound: 4, files: 1, tests: 2 },
  terms: { inbound: { state: 'partial', importFactsSha256: 'a'.repeat(64) }, files: { state: 'complete' }, tests: { state: 'complete' } },
  units: rows.map(([unit, score, inbound, files, tests], index) => ({ rank: index + 1, unit, score, inbound, files, tests })),
  unitsNotListed: 0, ...over,
});
const cite = (path: string) => ({ path, startLine: 1, endLine: 1 });
const block = (id: string, ...paths: string[]) => ({ id, citations: paths.map(cite) });
const draft = (over: Record<string, unknown> = {}) => ({
  introduction: block('intro'), sections: [{ id: 's1', paragraphs: [block('p1')] }], deepDives: [],
  discovery: { inspected: [], selected: [], excluded: [], unresolved: [], deferred: [], stoppingReason: 'done' }, ...over,
});

describe('top-unit coverage: rule top-unit-coverage version 1', () => {
  it('is Unknown with the ranking\'s reason, never a count of zero', () => {
    expect(topUnitCoverage(draft(), { format: 'polaris-dossier-salience/1', state: 'unknown', why: 'the derived structure is missing at this render' }))
      .toEqual({ state: 'unknown', why: 'the salience ranking is Unknown (the derived structure is missing at this render)' });
  });

  it('covers a unit from any reading part, never from the author\'s ledger, an open question or a root path', () => {
    const doc = draft({
      introduction: block('intro', 'README.md'),
      sections: [{ id: 's1', paragraphs: [block('p1', 'core/a.ts')] }],
      deepDives: [{ id: 'd1', paragraphs: [{ id: 'd1p', children: [block('d1c', 'cli/main.ts')] }] }],
      diagrams: [{ id: 'g1', edges: [block('e1', 'web/app.ts')] }],
      taskRoutes: [{ id: 't1', steps: [block('t1s', 'ops/run.sh')] }],
      understanding: { choices: [block('u1', 'lib/x.ts')] },
      unresolved: [block('q1', 'tools/y.ts')],
      clarifications: [{ id: 'c1', evidence: [cite('vendor/z.c')] }],
    });
    const salience = ranking(['core', 'cli', 'web', 'ops', 'lib', 'tools', 'vendor'].map((unit) => [unit, 1, 0, 1, 0] as const));
    // A path at the root names no unit, even one spelled as a unit's name (code mutant root-path-names-unit).
    const rooted = topUnitCoverage(draft({ sections: [{ id: 's1', paragraphs: [block('p1', 'lib')] }] }), ranking([['lib', 1, 0, 1, 0]]));
    expect(rooted.state === 'derived' && rooted.units.map((unit) => unit.state)).toEqual(['uncovered']);
    const coverage = topUnitCoverage(doc, salience);
    expect(coverage.state === 'derived' && coverage.units.map((unit) => [unit.unit, unit.state])).toEqual([
      ['core', 'covered'], ['cli', 'covered'], ['web', 'covered'], ['ops', 'covered'], ['lib', 'uncovered'], ['tools', 'uncovered'], ['vendor', 'uncovered'],
    ]);
  });

  it('takes the first ten units only, and declines a unit by discovery\'s excluded or deferred path with a reason', () => {
    const rows = Array.from({ length: 12 }, (_, i): Row => [`u${String(i).padStart(2, '0')}`, 30 - i, 1, 4, 2]);
    const doc = draft({
      sections: [{ id: 's1', paragraphs: [block('p1', 'u00/a.ts')] }],
      discovery: { inspected: [], selected: [], unresolved: [], stoppingReason: 'done',
        excluded: [{ path: 'u01', reason: 'Generated code.' }, { path: 'u02', reason: '  ' }, { path: 'u00', reason: 'Cited anyway.' }],
        deferred: [{ path: 'u03/', reason: 'A later revision.' }, { path: 'u01', reason: 'Listed twice.' }] },
    });
    const coverage = topUnitCoverage(doc, ranking(rows));
    expect(coverage).toMatchObject({ state: 'derived', limit: 10, counts: { top: 10, covered: 1, declined: 2, uncovered: 7, unknown: 0 } });
    expect(coverage.state === 'derived' && coverage.units.slice(0, 4).map(({ unit, state, declinedIn }) => [unit, state, declinedIn])).toEqual([
      ['u00', 'covered', null], ['u01', 'declined', 'excluded'], ['u02', 'uncovered', null], ['u03', 'declined', 'deferred'],
    ]);
    expect(coverage.state === 'derived' && coverage.units.map((unit) => unit.unit).includes('u10')).toBe(false);
  });

  it('never counts covered a top unit the ranking measured no term of, even where a citation names it', () => {
    const doc = draft({ sections: [{ id: 's1', paragraphs: [block('p1', 'dark/a.ts', 'lit/b.ts')] }] });
    const coverage = topUnitCoverage(doc, ranking([['lit', 3, 0, 2, 1], ['dark', 0, null, null, null]]));
    expect(coverage).toMatchObject({ state: 'derived', counts: { top: 2, covered: 1, declined: 0, uncovered: 0, unknown: 1 } });
    expect(coverage.state === 'derived' && coverage.units.map(({ unit, state }) => [unit, state])).toEqual([['lit', 'covered'], ['dark', 'unknown']]);
  });

  // R-TOPUNIT-1 F4: rule `salience-rank` version 1 never gives inbound the state `complete`, so the `complete` terms below are a synthetic
  // input that pins the predicate; every ranking a render or check derives today has the caution.
  it('marks the terms incomplete wherever one is partial or Unknown, and carries the units not listed', () => {
    const complete = { inbound: { state: 'complete' as const, importFactsSha256: null }, files: { state: 'complete' as const }, tests: { state: 'complete' as const } };
    expect(topUnitCoverage(draft(), ranking([['a', 1, 0, 1, 0]], { terms: complete }))).toMatchObject({ termsIncomplete: false, unitsNotListed: 0 });
    expect(topUnitCoverage(draft(), ranking([['a', 1, 0, 1, 0]], { terms: { ...complete, tests: { state: 'unknown' } }, unitsNotListed: 3 })))
      .toMatchObject({ termsIncomplete: true, unitsNotListed: 3 });
  });
});

describe('top-unit coverage: check\'s advice', () => {
  it('advises each uncovered top unit by name, never a declined or an Unknown one', () => {
    const doc = draft({ discovery: { inspected: [], selected: [], unresolved: [], deferred: [], stoppingReason: 'done', excluded: [{ path: 'b', reason: 'Fixtures.' }] } });
    const advice = topUnitAdvice(doc, ranking([['a', 9, 2, 1, 0], ['b', 5, 1, 1, 0], ['c', 0, null, null, null]]));
    expect(advice).toMatchObject({ state: 'derived', counts: { top: 3, covered: 0, declined: 1, uncovered: 1, unknown: 1 }, unknownUnits: ['c'],
      terms: { inbound: 'partial', files: 'complete', tests: 'complete' } });
    expect(advice.state === 'derived' && advice.advisories).toEqual([{ unit: 'a', rank: 1,
      detail: 'the unit `a`, rank 1 of the salience ranking (score 9), is cited nowhere in the dossier\'s reading content: where the dossier should explain it, cite a file under it; where it should not, list `a` among discovery\'s excluded paths with the reason' }]);
  });

  it('is Unknown with the error\'s name, never a throw, where the coverage cannot be computed (R-TOPUNIT-1 F5)', () => {
    const throwing = { ...ranking([['a', 1, 0, 1, 0]]), get units(): never { throw new RangeError('x'); } } as Salience;
    expect(topUnitCoverage(draft(), throwing)).toEqual({ state: 'unknown', why: 'the top-unit coverage could not be computed (RangeError)' });
    expect(topUnitAdvice(draft(), throwing)).toMatchObject({ state: 'unknown', why: 'the top-unit coverage could not be computed (RangeError)' });
  });

  it('is Unknown where the ranking is', () => {
    expect(topUnitAdvice(draft(), { format: 'polaris-dossier-salience/1', state: 'unknown', why: 'the pinned tree could not be listed at this check' }))
      .toMatchObject({ state: 'unknown', why: 'the salience ranking is Unknown (the pinned tree could not be listed at this check)' });
  });
});

describe('top-unit coverage: the review page\'s count', () => {
  it('states the count, one line per top unit, and the two cautions', () => {
    const doc = draft({ sections: [{ id: 's1', paragraphs: [block('p1', 'a/x.ts')] }],
      discovery: { inspected: [], selected: [], unresolved: [], excluded: [], stoppingReason: 'done', deferred: [{ path: 'b', reason: 'Later.' }] } });
    const group = topUnitCoverageGroup(topUnitCoverage(doc, ranking([['a', 9, 2, 1, 0], ['b', 5, 1, 1, 0], ['c', 2, 0, 3, 0]], { unitsNotListed: 1 })));
    expect(group).toEqual({ id: 'review-top-units', heading: 'Coverage of the top-ranked units', empty: 'None.',
      note: 'By rule `top-unit-coverage` version 1, over the first 10 units of the salience ranking on the salience reference page; Inferred, as the ranking is.',
      items: [{ id: 'review/top-units/count', marking: 'inferred', unknownReason: null, title: 'Top-unit coverage', sourceIds: [],
        text: '1 of the 3 ranked units, fewer than 10, is cited by the dossier\'s reading content; 1 declined by the author, 1 cited nowhere, 0 Unknown.',
        details: ['1. a: cited by the reading content', '2. b: declined by the author, among discovery\'s deferred paths', '3. c: cited nowhere in the reading content',
          '1 top-level directory was not listed, so the ranking could not place it',
          'A term of the ranking is partial or Unknown here, so a unit may rank lower than its full measure would put it'] }] });
  });

  it('says "the 10 top-ranked units" when the ranking holds ten or more', () => {
    const group = topUnitCoverageGroup(topUnitCoverage(draft(), ranking(Array.from({ length: 11 }, (_, i): Row => [`u${i}`, 20 - i, 0, 1, 0]))));
    expect(group.items[0]!.text).toBe('0 of the 10 top-ranked units are cited by the dossier\'s reading content; 0 declined by the author, 10 cited nowhere, 0 Unknown.');
  });

  it('is an Unknown item with the reason where the ranking is Unknown', () => {
    expect(topUnitCoverageGroup(topUnitCoverage(draft(), { format: 'polaris-dossier-salience/1', state: 'unknown', why: 'no listing' })).items).toEqual([{
      id: 'review/top-units/unknown', marking: 'unknown', unknownReason: 'missing-evidence', title: 'Top-unit coverage', details: [], sourceIds: [],
      text: 'Which top-ranked units this dossier cites is Unknown at this render: the salience ranking is Unknown (no listing).' }]);
  });

  it('places the group on the review page after the fidelity review and touches no other page', () => {
    const group = (id: string) => ({ id, heading: id, note: '', items: [], empty: '' });
    const pages: LocalPage[] = [
      { path: 'discovery.html', title: 'Discovery', intro: '', groups: [group('review-fidelity')] },
      { path: 'review.html', title: 'Review', intro: '', groups: [group('review-fidelity'), group('review-design')] },
    ];
    const out = withTopUnitCoverage(pages, topUnitCoverage(draft(), ranking([['a', 1, 0, 1, 0]])));
    expect(out[0]).toBe(pages[0]);
    expect(out[1]!.groups.map((g) => g.id)).toEqual(['review-fidelity', 'review-top-units', 'review-design']);
  });
});
