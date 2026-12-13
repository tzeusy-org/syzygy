// PEX-REQ-041 — An assessment names what it inspected and belongs to one candidate. The scope is every assessment in a run
// record and every place a score is shown; the counterexample is a score shown for a candidate other than the one inspected, or
// a score for a part outside the inspected scope.
//
// Oracle: the assessment names the candidate's identity, which the checker recomputes from the candidate's files, and the two
// pages it inspected; the stop it leads to claims only that scope. A part outside the scope (a page, a capture, a drawn figure
// or a repair) makes the assessment invalid, and so does a visual explanation score above 0 when the scope names no capture
// handed to the coach, or none that shows a figure: the drawing was not looked at (syzygy-x0j4.29, syzygy-x0j4.33). The repair
// round of the requirement's case runs through the command's loop (syzygy-x0j4.6.2): a stand-in repair yields a second candidate
// and the stand-in records no coach for it, so its identity differs, the checker recomputes both, and the record shows its six
// dimensions as unobserved; nothing attaches the first assessment's scores to it. The denominator is every candidate and
// assessment of the record.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stopAfterAssessment, takeInAssessment, type RunRecord } from '@syzygy/polaris-explanation';
import { CANDIDATE, SETTINGS, UNLABELLED, asText, fixtureRepair, recordWithCandidates, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { runCoached } from './coach-fixtures.testkit.js';
import { checkerGit, sha256Hex } from './fixtures.testkit.js';

const TWO_PAGES = { pages: ['pages/index.html', 'pages/journey.html'], captures: [] };
const NOT_ASSESSED = 'no assessment of this candidate is recorded';
const SIX = ['orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use'];

/** The checker's own candidate identity: the digest over the pinned commit, the recipe identity and each authored file's digest. */
function checkerIdentity(commit: string, recipe: string, files: Readonly<Record<string, string>>): string {
  const lines = Object.keys(files).sort().map((name) => `${sha256Hex(files[name]!)}  ${name}\n`).join('');
  return createHash('sha256').update(`polaris-explanation/candidate/1\n${commit}\n${recipe}\n${lines}`).digest('hex');
}

const reasonsOf = (record: Record<string, unknown>): unknown => (record['assessments'] as Record<string, unknown>[])[0]!['reasons'];
/** The reason for a visual score above 0 that rests on no capture handed over (syzygy-x0j4.29). It names the dimension and the
 * kind of defect, never the score or the coach's words. */
const VISUAL_WITHOUT_CAPTURE = '"visual explanation" is scored above 0, but its scope names no capture handed to the coach: a score above 0 rests on a layout capture, and without one the dimension is unobserved';
const visual = (value: Record<string, unknown>, entry: unknown): void => { (value['dimensions'] as Record<string, unknown>)['visual explanation'] = entry; };

describe('PEX-REQ-041: an assessment names what it inspected and belongs to one candidate', () => {
  it('names the inspected candidate, recomputed by the checker, and the two pages inspected; the stop claims only that scope', async () => {
    const value = wellFormed();
    value['scope'] = TWO_PAGES;
    const run = await runAssessed(asText(value));
    const commit = checkerGit(run.subject, 'rev-parse', 'HEAD~1').trim();
    const identity = checkerIdentity(commit, String((run.record['recipe'] as Record<string, unknown>)['identity']), CANDIDATE);
    const assessments = run.record['assessments'] as Record<string, unknown>[];
    expect(assessments.map((entry) => [entry['candidate'], entry['valid'], entry['scope']])).toEqual([[identity, true, TWO_PAGES]]);
    expect((run.record['candidates'] as Record<string, unknown>[]).map((candidate) => candidate['identity'])).toEqual([identity]);
    expect(run.record['stop']).toEqual({
      reason: 'plateau',
      detail: `the loop ended: the valid assessment of the kept candidate ${identity} names no repair; candidate ${identity} is not ready: the inspected scope leaves out a page of the primary reading route (evidence.html)`,
      instant: '2026-12-08T00:00:00.000Z',
    });
    // The candidate's kept authored files are the files the checker hashed.
    for (const [name, text] of Object.entries(CANDIDATE)) {
      expect(readFileSync(join(run.out, 'candidates', identity, 'authored', name), 'utf8')).toBe(text);
    }
  });

  it('stops ready within inspected scope, saying so, only when the scope holds every page of the reading route', async () => {
    const value = wellFormed();
    value['scope'] = { pages: ['evidence.html', 'pages/index.html', 'pages/journey.html'], captures: [] };
    const run = await runAssessed(asText(value));
    const identity = String((run.record['candidates'] as Record<string, unknown>[])[0]!['identity']);
    expect(run.record['stop']).toEqual({
      reason: 'ready within inspected scope',
      detail: `the loop ended: the valid assessment of the kept candidate ${identity} names no repair; candidate ${identity} meets each condition within the inspected scope (evidence.html, pages/index.html, pages/journey.html), which is not a statement that the explanation is complete, correct or verified`,
      instant: '2026-12-08T00:00:00.000Z',
    });
  });

  it('records an assessment that names no scope as invalid, its scope Unknown', async () => {
    const value = wellFormed();
    delete value['scope'];
    const run = await runAssessed(asText(value));
    const assessment = (run.record['assessments'] as Record<string, unknown>[])[0]!;
    expect([assessment['valid'], assessment['reasons'], assessment['scope']]).toEqual([
      false, ['it names no inspected scope'], { unknown: 'the assessment names no well-formed inspected scope' },
    ]);
  });

  it('accepts a trust failure naming an inspected figure by its generated identifier', async () => {
    const value = { ...wellFormed(), trustFailures: [{ class: 'text-equivalent', subject: 'pages/notes.html#pex-figure-1', detail: 'Missing step.' }] };
    const run = await runAssessed(asText(value), { candidate: UNLABELLED });
    expect(run.record['assessments']).toMatchObject([{ valid: true, trustFailures: value.trustFailures }]);
  });

  it('accepts a real unwrapped drawing as a defect location but never as a drawn relationship', async () => {
    const candidate = { ...CANDIDATE, 'notes.html': CANDIDATE['notes.html']!.replace('</main>',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><text x="1" y="15">Step</text></svg></main>') };
    const figure = 'pages/notes.html#pex-drawing-1';
    const value = { ...wellFormed(), trustFailures: [{ class: 'text-equivalent', subject: figure, detail: 'Missing equivalent.' }] };
    const run = await runAssessed(asText(value), { candidate });
    expect(run.record['assessments']).toMatchObject([{ valid: true, trustFailures: value.trustFailures }]);
    const claim = { ...value, relationships: [{ relationship: 'one step', disposition: 'drawn', figure }] };
    expect(reasonsOf((await runAssessed(asText(claim), { candidate })).record)).toEqual([
      'relationship 1 is marked drawn but names no figure the candidate holds',
    ]);
  });

  const outside: readonly (readonly [string, (value: Record<string, unknown>) => void, readonly string[]])[] = [
    ['a trust failure outside its scope', (value) => {
      value['scope'] = TWO_PAGES;
      value['trustFailures'] = [{ class: 'reference', subject: 'pages/notes.html', detail: 'Unsupported.' }];
    }, ['trust failure 1 is not on a page in its scope']],
    ['a fabricated drawing', (value) => {
      value['trustFailures'] = [{ class: 'reference', subject: 'pages/journey.html#pex-drawing-1', detail: 'Missing edge.' }];
    }, ['trust failure 1 names no figure of this candidate']],
    ['a fabricated figure reference', (value) => {
      value['trustFailures'] = [{ class: 'reference', subject: 'pages/journey.html#pex-figure-7', detail: 'Unsupported edge.' }];
    }, ['trust failure 1 names no figure of this candidate']],
    ['a missing figure for a text equivalent', (value) => {
      value['trustFailures'] = [{ class: 'text-equivalent', subject: 'pages/journey.html#missing', detail: 'Missing step.' }];
    }, ['trust failure 1 names no figure of this candidate']],
    ['a page the candidate does not have', (value) => { value['scope'] = { pages: ['pages/index.html', 'pages/other.html'], captures: [] }; },
      ['its scope\'s page 2 is not a page of the candidate']],
    ['a capture outside its scope', (value) => { value['scope'] = { ...TWO_PAGES, captures: ['pages/notes.html'] }; },
      ['its scope\'s capture 1 is not a capture handed to the coach', 'its scope\'s capture 1 is not on a page in its scope']],
    ['a drawn figure outside its scope', (value) => {
      value['scope'] = TWO_PAGES;
      value['relationships'] = [{ relationship: 'a note explains the run', disposition: 'drawn', figure: 'pages/notes.html#figure' }];
    }, ['relationship 1 names a figure that is not on a page in its scope']],
    ['a repair outside its scope', (value) => {
      value['scope'] = TWO_PAGES;
      value['repairs'] = [{
        task: 'what the subject is for', where: 'pages/notes.html#top', criterion: 'states a purpose', evidence: 'the notes say nothing',
        consequence: 'a reader learns nothing there', change: 'say what the notes are for', check: 'the notes name a purpose',
      }];
    }, ['repair 1 applies to a place that is not on a page in its scope']],
    // A visual score above 0 with no capture: the drawing it rests on is outside what the coach saw (syzygy-x0j4.29, VIS-2).
    ['a visual explanation score above 0 with no capture', (value) => {
      value['scope'] = TWO_PAGES;
      visual(value, { score: 3, why: 'the figure reads well' });
    }, [VISUAL_WITHOUT_CAPTURE]],
  ];

  // A 0 needs no capture: the markup alone can show that no required relationship is drawn, or that a figure contradicts its
  // page (design profile version 2). Null, unobserved, is what no capture otherwise leaves.
  const withoutCapture: readonly (readonly [string, unknown])[] = [
    ['a visual explanation score of 0', { score: 0, why: 'no page draws a required relationship' }],
    ['visual explanation unobserved', { score: null, reason: 'unobserved', why: 'no capture was handed over' }],
  ];
  for (const [name, entry] of withoutCapture) {
    it(`records an assessment with ${name} and no capture as given`, async () => {
      const value = wellFormed();
      value['scope'] = TWO_PAGES;
      visual(value, entry);
      const run = await runAssessed(asText(value));
      const assessment = (run.record['assessments'] as Record<string, unknown>[])[0]!;
      expect([assessment['valid'], assessment['reasons']]).toEqual([true, undefined]);
      expect((assessment['dimensions'] as Record<string, unknown>[]).find((value) => value['dimension'] === 'visual explanation')).toEqual({ dimension: 'visual explanation', ...(entry as object) });
    });
  }

  for (const [name, change, reasons] of outside) {
    it(`records an assessment naming ${name} as invalid`, async () => {
      const value = wellFormed();
      change(value);
      const run = await runAssessed(asText(value));
      expect(reasonsOf(run.record)).toEqual(reasons);
    });
  }
});

describe('PEX-REQ-041: a repaired candidate starts unassessed, through the loop', () => {
  it('shows the repaired candidate\'s six dimensions unobserved, the first assessment\'s scores only on the first, and stops blocked', async () => {
    const repaired = { ...CANDIDATE, 'notes.html': CANDIDATE['notes.html']!.replace('These notes add nothing about the subject.', 'The repaired notes.') };
    // The first coach's result is recorded for coach-1 alone, so the stand-in holds no coach for the repaired candidate.
    const run = await runCoached({
      attempts: { 'coach-1/out/assessment.json': asText({ ...wellFormed(), scope: TWO_PAGES, repairs: [fixtureRepair(1)] }) },
      repair: repaired,
    });
    const commit = checkerGit(run.subject, 'rev-parse', 'HEAD~1').trim();
    const recipe = String((run.record['recipe'] as Record<string, unknown>)['identity']);
    const [first, second] = [checkerIdentity(commit, recipe, CANDIDATE), checkerIdentity(commit, recipe, repaired)];
    expect(run.seen.map((seen) => seen.attempt)).toEqual(['author-1', 'coach-1', 'repair-1']);
    expect((run.record['assessments'] as Record<string, unknown>[]).map((entry) => [entry['candidate'], entry['valid'], entry['scope']])).toEqual([[first, true, TWO_PAGES]]);
    expect((run.record['candidates'] as Record<string, unknown>[]).map((candidate) => [candidate['identity'], candidate['dimensions']])).toEqual([
      [first, [
        { dimension: 'orientation', score: 3, why: 'the opening says what the fixture is for' },
        { dimension: 'explanation and useful depth', score: 2 },
        { dimension: 'information structure', score: 3 },
        { dimension: 'navigation and evidence access', score: 4 },
        { dimension: 'visual explanation', score: null, reason: 'not-applicable', why: 'one print call has no relationship a figure explains better' },
        { dimension: 'accessible use', score: null, reason: 'unobserved', why: 'no keyboard pass was made' },
      ]],
      [second, SIX.map((dimension) => ({ dimension, score: null, reason: 'unobserved', why: NOT_ASSESSED }))],
    ]);
    expect(run.record['stop']).toMatchObject({
      reason: 'evidence or access blocked',
      detail: `candidate ${second} was published, and the run had no coach to assess it: the stand-in records no coach-2 result (no coach-2/ or coach/ directory) and no coach attempt was started; an assessment needs a coach, so the run could not go on`,
    });
  });
});

describe('PEX-REQ-041: a repaired candidate starts unassessed, in the core', () => {
  const FIRST = 'c'.repeat(64);
  const SECOND = 'd'.repeat(64);
  const intake = (candidate: string) => ({
    candidate,
    attempt: 'stand-in-coach',
    origin: 'stand-in' as const,
    pages: ['index.html', 'evidence.html', 'pages/index.html', 'pages/journey.html', 'pages/notes.html'],
    figures: [],
    settings: SETTINGS,
    captures: [],
    drawings: [],
    returned: { bytes: new TextEncoder().encode(asText({ ...wellFormed(), scope: TWO_PAGES })) },
  });

  it('shows the second candidate\'s six dimensions unobserved, and the first assessment\'s scores only against the first', () => {
    const result = takeInAssessment(recordWithCandidates([FIRST, SECOND]), intake(FIRST));
    if ('fault' in result) throw new Error(result.fault);
    const record = result.record;
    expect(record.assessments.map((entry) => [entry.candidate, entry.valid, entry.scope])).toEqual([[FIRST, true, TWO_PAGES]]);
    expect(record.candidates.map((candidate) => [candidate.identity, candidate.dimensions])).toEqual([
      [FIRST, [
        { dimension: 'orientation', score: 3, why: 'the opening says what the fixture is for' },
        { dimension: 'explanation and useful depth', score: 2 },
        { dimension: 'information structure', score: 3 },
        { dimension: 'navigation and evidence access', score: 4 },
        { dimension: 'visual explanation', score: null, reason: 'not-applicable', why: 'one print call has no relationship a figure explains better' },
        { dimension: 'accessible use', score: null, reason: 'unobserved', why: 'no keyboard pass was made' },
      ]],
      [SECOND, SIX.map((dimension) => ({ dimension, score: null, reason: 'unobserved', why: NOT_ASSESSED }))],
    ]);
  });

  it('takes no second assessment of a candidate, and none of a candidate the record does not hold', () => {
    const once = takeInAssessment(recordWithCandidates([FIRST]), intake(FIRST));
    if ('fault' in once) throw new Error(once.fault);
    expect(takeInAssessment(once.record, intake(FIRST))).toEqual({ fault: `candidate ${'c'.repeat(64)} already has its one assessment` });
    expect(takeInAssessment(once.record, intake(SECOND))).toEqual({ fault: `no candidate ${'d'.repeat(64)} is recorded, so none can be assessed` });
  });
});

describe('PEX-REQ-041: a visual explanation score above 0 rests on a handed capture that shows a figure (syzygy-x0j4.33)', () => {
  // A capture shows a figure when its view names the figure's fragment or its elements hold a drawing in view; a capture of the
  // opening, or of a page with its figure out of view, does not (design profile version 3 on). The denominator is every capture
  // the scope names: each is handed or not, and each handed one shows a figure or not.
  const ONLY = 'f'.repeat(64);
  const FIGURE = 'pages/journey.html#pex-figure-1';
  const TEXT = 'pages/journey.html#pex-text-1';
  const OPENING = 'pages/index.html#pex-opening-1';
  const WHOLE = 'pages/journey.html';
  const FIGURELESS = (kinds: string): string => `"visual explanation" is scored above 0, but no capture its scope names shows a figure (${kinds}): a score above 0 rests on a capture of a figure's own view, and without one the dimension is unobserved`;
  const NO_DRAWING = 'is of a fragment that names no figure and holds no drawing in view';
  const taken = (score: number, named: readonly string[], handed: readonly string[], drawings: readonly string[]): unknown => {
    const value = wellFormed();
    value['scope'] = { ...TWO_PAGES, captures: named };
    visual(value, { score, why: 'the captured figure' });
    const result = takeInAssessment(recordWithCandidates([ONLY]), {
      candidate: ONLY, attempt: 'stand-in-coach', origin: 'stand-in', pages: ['pages/index.html', 'pages/journey.html'],
      figures: [FIGURE, 'pages/journey.html#flow'], settings: SETTINGS, captures: handed, drawings,
      returned: { bytes: new TextEncoder().encode(asText(value)) },
    });
    if ('fault' in result) throw new Error(result.fault);
    const entry = result.record.assessments[0]!;
    return entry.valid ? true : entry.reasons;
  };
  const rows: readonly (readonly [string, number, readonly string[], readonly string[], readonly string[], unknown])[] = [
    ['a capture whose view names a figure\'s fragment', 3, [FIGURE], [FIGURE], [], true],
    ['a capture whose view names the figure by its authored id', 2, ['pages/journey.html#flow'], ['pages/journey.html#flow'], [], true],
    ['a capture of the text equivalent that holds the drawing in view', 3, [TEXT], [TEXT], [TEXT], true],
    ['a capture of the opening and one of a figure', 4, [OPENING, FIGURE], [OPENING, FIGURE], [], true],
    ['a capture of the opening alone', 3, [OPENING], [OPENING], [], [FIGURELESS(`capture 1 ${NO_DRAWING}`)]],
    ['a capture of the text equivalent with the drawing out of view', 1, [TEXT], [TEXT], [], [FIGURELESS(`capture 1 ${NO_DRAWING}`)]],
    ['a capture of a whole page with no drawing in view', 3, [WHOLE], [WHOLE], [], [FIGURELESS('capture 1 is of a whole page and holds no drawing in view')]],
    ['two captures, neither showing a figure', 2, [OPENING, TEXT], [OPENING, TEXT], [], [FIGURELESS(`capture 1 ${NO_DRAWING}; capture 2 ${NO_DRAWING}`)]],
    ['a drawing only in a capture that was not handed over', 3, [OPENING, TEXT], [OPENING], [TEXT], [
      'its scope\'s capture 2 is not a capture handed to the coach', FIGURELESS(`capture 1 ${NO_DRAWING}`),
    ]],
    ['a capture of the opening named second, after one that was not handed over: its position is the scope\'s', 3, [TEXT, OPENING], [OPENING], [], [
      'its scope\'s capture 1 is not a capture handed to the coach', FIGURELESS(`capture 2 ${NO_DRAWING}`),
    ]],
    ['a score of 0 on a capture of the opening alone', 0, [OPENING], [OPENING], [], true],
  ];
  for (const [name, score, named, handed, drawings, expected] of rows) {
    it(`takes in a visual score with ${name} ${expected === true ? 'as given' : 'as invalid'}`, () => {
      expect(taken(score, named, handed, drawings)).toEqual(expected);
    });
  }
});

describe('PEX-REQ-041: the stop is ready only when no check on the candidate failed or went unrun', () => {
  // #1214 review S2. The record's candidate has an empty route and the assessment lists no relationship and no trust failure,
  // so the checks alone decide between ready and the other stops.
  const ONLY = 'e'.repeat(64);
  const assessed = (checks: RunRecord['checks']): RunRecord => {
    const result = takeInAssessment({ ...recordWithCandidates([ONLY]), checks }, {
      candidate: ONLY, attempt: 'stand-in-coach', origin: 'stand-in', pages: ['pages/index.html', 'pages/journey.html'], figures: [], settings: SETTINGS, captures: [], drawings: [],
      returned: { bytes: new TextEncoder().encode(asText({ ...wellFormed(), scope: TWO_PAGES })) },
    });
    if ('fault' in result) throw new Error(result.fault);
    return { ...result.record, loop: { ended: 'no-repairs', detail: `the valid assessment of the kept candidate ${ONLY} names no repair` } };
  };
  const check = (name: 'shell-constructs' | 'text-equivalent', result: 'passed' | 'failed', subject: string) => ({
    candidate: ONLY, check: name, subject, result, detail: `${name} ${result}`,
  });
  const ENDED = `the loop ended: the valid assessment of the kept candidate ${ONLY} names no repair`;

  it('stops ready when every check on the candidate passed', () => {
    expect(stopAfterAssessment(assessed([check('shell-constructs', 'passed', 'index.html'), check('text-equivalent', 'passed', 'pages/journey.html#flow')]), ONLY)).toEqual({
      reason: 'ready within inspected scope',
      detail: `${ENDED}; candidate ${ONLY} meets each condition within the inspected scope (pages/index.html, pages/journey.html), which is not a statement that the explanation is complete, correct or verified`,
    });
  });

  it('stops recipe defect, not ready, when the shell\'s own check failed', () => {
    expect(stopAfterAssessment(assessed([check('shell-constructs', 'failed', 'index.html'), check('text-equivalent', 'passed', 'pages/journey.html#flow')]), ONLY)).toEqual({
      reason: 'recipe defect',
      detail: `shell-constructs failed, so publication withheld index.html on candidate ${ONLY}`,
    });
  });

  // syzygy-x0j4.20 item 12: a link outside the site is marked external and never fetched (PEX-REQ-021). Its check result is
  // `external`, not a check that did not run, so a candidate whose only outside link is marked can still stop ready.
  it('stops ready when the candidate\'s one outside link is recorded external', () => {
    const external = { candidate: ONLY, check: 'link' as const, subject: 'pages/index.html: https://example.org/', result: 'external' as const, detail: 'a link outside the site: marked as external, and neither fetched nor resolved' };
    expect(stopAfterAssessment(assessed([check('shell-constructs', 'passed', 'index.html'), external]), ONLY).reason).toBe('ready within inspected scope');
  });

  it('stops plateau, not ready, when another check on the candidate failed, naming it', () => {
    expect(stopAfterAssessment(assessed([check('shell-constructs', 'passed', 'index.html'), check('text-equivalent', 'failed', 'pages/journey.html#flow')]), ONLY)).toEqual({
      reason: 'plateau',
      detail: `${ENDED}; candidate ${ONLY} is not ready: a check on the candidate failed (text-equivalent on pages/journey.html#flow)`,
    });
  });
});
