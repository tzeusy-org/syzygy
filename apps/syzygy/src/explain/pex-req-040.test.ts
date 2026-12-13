// PEX-REQ-040 — The scorecard has six dimensions, each a whole number or a reasoned null, and no total. A checker supplies stand-in
// coach outputs: one well formed; one with a seventh dimension; one with a score of 5; one with a null and no reason; one with a
// total; and one marking visual explanation not-applicable after a required figure was deleted from a candidate whose
// predecessor scored that dimension.
//
// Oracle: the first is recorded as given; each of the other five is recorded as invalid with a reason naming the defect, and
// contributes no score. A search of the run record and the site finds no cross-dimension figure. Bounded by six stand-in outputs.
// The stand-ins and their expected verdicts are the checker's, fixed before the run.
//
// The first five each go through the command as a stand-in coach's `out/assessment.json`. The sixth goes through the command's
// loop (syzygy-x0j4.6.2): the first candidate holds a figure its coach scores; a stand-in repair returns the candidate with the
// figure deleted; the second coach marks visual explanation not-applicable. The core-level cases beside it, over a record that
// holds both candidates, keep the narrower variants (any dimension, a relationship alone).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stopRunRecord, takeInAssessment, type RunRecord } from '@syzygy/polaris-explanation';
import { CANDIDATE, SETTINGS, asText, fixtureRepair, recordWithCandidates, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { runCoached, standInCapturer, standInDrawingLayout } from './coach-fixtures.testkit.js';
import { PLANTED_ASSIGNMENT } from './sessions.testkit.js';
import { sha256Hex } from './fixtures.testkit.js';

const INVALID_WHY = 'the assessment of this candidate is invalid, so this dimension counts as unobserved';
const UNOBSERVED_SIX = [
  'orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use',
].map((dimension) => ({ dimension, score: null, reason: 'unobserved', why: INVALID_WHY }));

const SCOPE = { pages: ['pages/index.html', 'pages/journey.html', 'pages/notes.html'], captures: [] };

/** Every number anywhere in a JSON value, with where it stands. */
function numbersIn(value: unknown, at = ''): string[] {
  if (typeof value === 'number') return [`${at}=${value}`];
  if (Array.isArray(value)) return value.flatMap((entry, index) => numbersIn(entry, `${at}[${index}]`));
  if (typeof value === 'object' && value !== null) return Object.entries(value).flatMap(([key, entry]) => numbersIn(entry, `${at}.${key}`));
  return [];
}

/** Every key anywhere in a JSON value. */
function keysIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap((entry) => keysIn(entry));
  if (typeof value === 'object' && value !== null) return Object.entries(value).flatMap(([key, entry]) => [key, ...keysIn(entry)]);
  return [];
}

function siteText(site: string): string {
  const parts: string[] = [];
  const visit = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const full = join(directory, name);
      if (statSync(full).isDirectory()) visit(full);
      else parts.push(readFileSync(full, 'utf8'));
    }
  };
  visit(site);
  return parts.join('\n');
}

const assessmentsOf = (record: Record<string, unknown>): Record<string, unknown>[] => record['assessments'] as Record<string, unknown>[];
const candidateOf = (record: Record<string, unknown>): Record<string, unknown> => (record['candidates'] as Record<string, unknown>[])[0]!;

describe('PEX-REQ-040: the scorecard has six dimensions, each a whole number or a reasoned null, and no total', () => {
  it('records a well-formed assessment as given, and its scores against its candidate', async () => {
    const text = asText(wellFormed());
    const run = await runAssessed(text);
    const identity = String(candidateOf(run.record)['identity']);
    const six = [
      { dimension: 'orientation', score: 3, why: 'the opening says what the fixture is for' },
      { dimension: 'explanation and useful depth', score: 2 },
      { dimension: 'information structure', score: 3 },
      { dimension: 'navigation and evidence access', score: 4 },
      { dimension: 'visual explanation', score: null, reason: 'not-applicable', why: 'one print call has no relationship a figure explains better' },
      { dimension: 'accessible use', score: null, reason: 'unobserved', why: 'no keyboard pass was made' },
    ];
    expect(assessmentsOf(run.record)).toEqual([{
      candidate: identity,
      attempt: 'stand-in-coach',
      origin: 'stand-in',
      sha256: sha256Hex(text),
      valid: true,
      scope: SCOPE,
      dimensions: six,
      relationships: [],
      trustFailures: [],
      repairs: [],
      question: null,
    }]);
    expect(candidateOf(run.record)['dimensions']).toEqual(six);
    expect((run.record['stop'] as Record<string, unknown>)['reason']).toBe('plateau');
  });

  const cases: readonly (readonly [string, (value: Record<string, unknown>) => void, readonly string[]])[] = [
    ['a seventh dimension', (value) => { (value['dimensions'] as Record<string, unknown>)['humour'] = { score: 2 }; },
      ['it holds one dimension the recipe does not name']],
    ...[5, -1, 2.5, '3'].map((score) => [
      `a score of ${JSON.stringify(score)}`,
      (value: Record<string, unknown>) => { (value['dimensions'] as Record<string, unknown>)['orientation'] = { score }; },
      ['"orientation" is scored with a value that is not a whole number from 0 to 4'],
    ] as const),
    ['a null and no reason', (value) => { (value['dimensions'] as Record<string, unknown>)['accessible use'] = { score: null }; },
      ['"accessible use" is null with no reason: a null needs the reason unobserved or not-applicable']],
    ['a total', (value) => { value['total'] = 12; },
      ['it holds one field that is not an assessment\'s: no total, average or other figure across dimensions is accepted']],
  ];

  for (const [name, change, reasons] of cases) {
    it(`records an assessment with ${name} as invalid, with the reason, and takes no score from it`, async () => {
      const value = wellFormed();
      change(value);
      const text = asText(value);
      const run = await runAssessed(text);
      const identity = String(candidateOf(run.record)['identity']);
      expect(assessmentsOf(run.record)).toEqual([{
        candidate: identity, attempt: 'stand-in-coach', origin: 'stand-in', sha256: sha256Hex(text), valid: false, reasons, scope: SCOPE, dimensions: UNOBSERVED_SIX,
      }]);
      expect(candidateOf(run.record)['dimensions']).toEqual(UNOBSERVED_SIX);
      // No score from it anywhere: no number stands under any assessment or under the candidate's dimensions.
      expect(numbersIn(run.record['assessments'])).toEqual([]);
      expect(numbersIn(candidateOf(run.record)['dimensions'])).toEqual([]);
      expect(run.record['stop']).toEqual({
        reason: 'recipe defect',
        detail: `candidate ${identity} has no valid assessment: its assessment is invalid (${reasons.join('; ')})`,
        instant: '2026-12-08T00:00:00.000Z',
      });
    });
  }

  it('finds no cross-dimension figure in the run record or the site, though the coach returned one', async () => {
    const value = wellFormed();
    value['total'] = 12;
    const run = await runAssessed(asText(value));
    const keys = keysIn(run.record).map((key) => key.toLowerCase());
    expect(keys.filter((key) => ['total', 'sum', 'average', 'mean', 'overall', 'weighted'].includes(key))).toEqual([]);
    expect(numbersIn(run.record).filter((entry) => entry.endsWith('=12'))).toEqual([]);
    const site = siteText(run.site);
    expect(site.match(/\b(?:total|average|weighted)\b/giu)).toBeNull();
    expect(site.match(/\b12\b/gu)).toBeNull();
  });

  it('names the coach\'s own text in no reason, so a total spelled into a name, a score or a reason reaches neither record nor output', async () => {
    // #1214 review B1: each defect is named by its position and kind; only names of the capability's own (the six dimensions,
    // the fields) are quoted.
    const SPELLED = 'TOTAL-SEVENTEEN';
    const value = wellFormed();
    value[`${SPELLED}=17`] = true;
    const dimensions = value['dimensions'] as Record<string, unknown>;
    dimensions[`${SPELLED} dimension`] = { score: 1 };
    dimensions['orientation'] = { score: `${SPELLED}: the sum of six is 17` };
    dimensions['accessible use'] = { score: null, reason: `${SPELLED} 17` };
    value['relationships'] = [{ relationship: `${SPELLED} 17`, disposition: 'summed' }];
    value['repairs'] = [{
      task: 'what the subject is for', where: 'pages/index.html#top', criterion: 'states a purpose', evidence: 'none',
      consequence: 'a reader learns nothing', change: 'say what it is for', check: 'it names a purpose', [`${SPELLED} 17`]: 17,
    }];
    const run = await runAssessed(asText(value));
    const reasons = [
      'it holds one field that is not an assessment\'s: no total, average or other figure across dimensions is accepted',
      'it holds one dimension the recipe does not name',
      '"orientation" is scored with a value that is not a whole number from 0 to 4',
      '"accessible use" is null with a reason that is neither unobserved nor not-applicable',
      'relationship 1 has no disposition of drawn, with its figure, or missing',
      'repair 1 holds one part a repair does not have',
    ];
    expect(assessmentsOf(run.record)[0]!['reasons']).toEqual(reasons);
    expect(readFileSync(join(run.out, 'run-record.json'), 'utf8')).not.toContain(SPELLED);
    expect(run.result.stdout).not.toContain(SPELLED);
    expect(run.result.stderr).not.toContain(SPELLED);
  });

  // #1214 review S1: JSON.parse keeps the last of two members of one name, which would correct an assessment silently (CC-OBS-2).
  const REPAIR = {
    task: 'what the subject is for', where: 'pages/index.html#top', criterion: 'states a purpose', evidence: 'none',
    consequence: 'a reader learns nothing', change: 'say what it is for', check: 'it names a purpose',
  };
  const twice: readonly (readonly [string, (text: string) => string])[] = [
    ['a dimension', (text) => text.replace('"dimensions": {', '"dimensions": {\n    "orientation": { "score": 1 },')],
    ['a dimension spelled with an escape', (text) => text.replace('"dimensions": {', '"dimensions": {\n    "orient\\u0061tion": { "score": 1 },')],
    ['the repairs, four and then none', (text) => text.replace('"repairs": []', `"repairs": ${JSON.stringify([REPAIR, REPAIR, REPAIR, REPAIR])},\n  "repairs": []`)],
    ['the dimensions, the first hiding a total', (text) => text.replace('"dimensions": {', '"dimensions": { "total": { "score": 17 } },\n  "dimensions": {')],
  ];
  for (const [name, change] of twice) {
    it(`records an assessment naming ${name} twice as invalid, rather than keeping the last`, async () => {
      const text = change(asText(wellFormed()));
      expect(text).not.toBe(asText(wellFormed()));
      expect(() => JSON.parse(text) as unknown).not.toThrow();
      const run = await runAssessed(text);
      expect(assessmentsOf(run.record)[0]!['valid']).toBe(false);
      expect(assessmentsOf(run.record)[0]!['reasons']).toEqual(['it names a member twice in one object']);
    });
  }

  it('accepts one member name in two different objects, and a name that only appears inside a string', async () => {
    const value = wellFormed();
    value['repairs'] = [REPAIR, { ...REPAIR, task: 'the "task": "twice" text is a string' }];
    const run = await runAssessed(asText(value));
    expect(assessmentsOf(run.record)[0]!['valid']).toBe(true);
  });

  it('records a coach directory with no assessment as invalid, with every dimension unobserved (Unknown path)', async () => {
    const run = await runAssessed(null);
    const identity = String(candidateOf(run.record)['identity']);
    expect(assessmentsOf(run.record)).toEqual([{
      candidate: identity,
      attempt: 'stand-in-coach',
      origin: 'stand-in',
      sha256: { unknown: "the stand-in's recorded coach result holds no out/assessment.json (ENOENT)" },
      valid: false,
      reasons: ["no assessment was read: the stand-in's recorded coach result holds no out/assessment.json (ENOENT)"],
      scope: { unknown: 'the assessment names no well-formed inspected scope' },
      dimensions: UNOBSERVED_SIX,
    }]);
  });

  it('screens the assessment as generated text, and records a withheld one as invalid without reading it (PEX-REQ-002)', async () => {
    const value = wellFormed();
    (value['dimensions'] as Record<string, Record<string, unknown>>)['orientation']!['why'] = PLANTED_ASSIGNMENT;
    const text = asText(value);
    const run = await runAssessed(text);
    expect(run.record['redactions']).toEqual([
      { attempt: 'stand-in-coach', file: 'assessment.json', item: 'body', class: 'excluded-artifact', sha256: sha256Hex(text), detectors: ['credential-assignment'] },
    ]);
    expect(assessmentsOf(run.record)).toEqual([{
      candidate: String(candidateOf(run.record)['identity']),
      attempt: 'stand-in-coach',
      origin: 'stand-in',
      sha256: sha256Hex(text),
      valid: false,
      reasons: ['the assessment was withheld by screening before it was read: it matched the secret-detection policy'],
      scope: { unknown: 'the assessment names no well-formed inspected scope' },
      dimensions: UNOBSERVED_SIX,
    }]);
    expect(readFileSync(join(run.out, 'run-record.json'), 'utf8')).not.toContain('PEXSYNTHETICnotasecret');
  });

  it('shows every dimension unobserved, with why, for a candidate no coach assessed (Unknown path)', async () => {
    const run = await runAssessed(undefined);
    expect(run.record['assessments']).toEqual([]);
    expect(candidateOf(run.record)['dimensions']).toEqual([
      'orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use',
    ].map((dimension) => ({ dimension, score: null, reason: 'unobserved', why: 'no assessment of this candidate is recorded' })));
  });
});

describe('PEX-REQ-040: not-applicable is refused where the run already scored the dimension or lists a required relationship', () => {
  const EARLIER = 'a'.repeat(64);
  const LATER = 'b'.repeat(64);
  const PAGES = ['index.html', 'evidence.html', 'pages/index.html', 'pages/journey.html'];
  const bytes = (value: unknown): Uint8Array => new TextEncoder().encode(asText(value));
  const intake = (candidate: string, value: unknown) => ({
    candidate, attempt: 'stand-in-coach', origin: 'stand-in' as const, pages: PAGES, figures: ['pages/journey.html#flow'], settings: SETTINGS, captures: ['pages/journey.html#flow'], drawings: [], returned: { bytes: bytes(value) },
  });
  const scored = (visual: unknown, relationships: unknown[]): Record<string, unknown> => ({
    format: 'polaris-explanation/assessment/1',
    scope: { pages: ['pages/index.html', 'pages/journey.html'], captures: ['pages/journey.html#flow'] },
    dimensions: {
      orientation: { score: 3 }, 'explanation and useful depth': { score: 3 }, 'information structure': { score: 2 },
      'navigation and evidence access': { score: 3 }, 'visual explanation': visual, 'accessible use': { score: 2 },
    },
    relationships,
    trustFailures: [],
    repairs: [],
    question: null,
  });
  const taken = (record: RunRecord, candidate: string, value: unknown): RunRecord => {
    const result = takeInAssessment(record, intake(candidate, value));
    if ('fault' in result) throw new Error(result.fault);
    return result.record;
  };

  it('records the later candidate\'s assessment as invalid when it marks visual explanation not-applicable after the figure was deleted', () => {
    // The earlier candidate draws the required relationship and its valid assessment scores visual explanation 3.
    const first = taken(recordWithCandidates([EARLIER, LATER]), EARLIER,
      scored({ score: 3 }, [{ relationship: 'a request becomes a retry', disposition: 'drawn', figure: 'pages/journey.html#flow' }]));
    // The later candidate deleted the figure; its coach lists the relationship missing and marks the dimension not-applicable.
    const second = taken(first, LATER, scored({ score: null, reason: 'not-applicable' }, [{ relationship: 'a request becomes a retry', disposition: 'missing' }]));
    const later = second.assessments[1]!;
    expect(later.valid).toBe(false);
    expect(later.candidate).toBe(LATER);
    expect('reasons' in later ? later.reasons : undefined).toEqual([
      `"visual explanation" is marked not-applicable, but an earlier valid assessment of this run, of candidate ${'a'.repeat(64)}, scored it 3`,
      '"visual explanation" is marked not-applicable, but the run lists one required relationship',
    ]);
    expect(later.dimensions).toEqual(UNOBSERVED_SIX);
    expect(second.candidates.map((candidate) => candidate.dimensions)).toEqual([
      [
        { dimension: 'orientation', score: 3 }, { dimension: 'explanation and useful depth', score: 3 }, { dimension: 'information structure', score: 2 },
        { dimension: 'navigation and evidence access', score: 3 }, { dimension: 'visual explanation', score: 3 }, { dimension: 'accessible use', score: 2 },
      ],
      UNOBSERVED_SIX,
    ]);
    // The relationship is not recorded as drawn for the later candidate: no valid assessment of it judged the relationship, so it
    // is Unknown, not assessed for this candidate (0.2.5). The earlier candidate keeps its figure.
    expect(stopRunRecord(second, { reason: 'plateau', detail: 'fixture stop', instant: '2026-12-08T00:00:00.000Z' }, {}).relationships).toEqual([
      { candidate: EARLIER, relationships: [{ relationship: 'a request becomes a retry', disposition: 'drawn', figure: 'pages/journey.html#flow' }] },
      { candidate: LATER, relationships: [{ relationship: 'a request becomes a retry', disposition: { unknown: 'not assessed for this candidate' } }] },
    ]);
  });

  it('refuses not-applicable for a dimension an earlier valid assessment scored, whatever the dimension', () => {
    const first = taken(recordWithCandidates([EARLIER, LATER]), EARLIER, scored({ score: 2 }, []));
    const value = scored({ score: 2 }, []);
    (value['dimensions'] as Record<string, unknown>)['accessible use'] = { score: null, reason: 'not-applicable' };
    const later = taken(first, LATER, value).assessments[1]!;
    expect('reasons' in later ? later.reasons : undefined).toEqual([
      `"accessible use" is marked not-applicable, but an earlier valid assessment of this run, of candidate ${'a'.repeat(64)}, scored it 2`,
    ]);
  });

  it('refuses visual explanation not-applicable in an assessment that itself lists a required relationship', () => {
    const only = taken(recordWithCandidates([EARLIER]), EARLIER,
      scored({ score: null, reason: 'not-applicable' }, [{ relationship: 'a request becomes a retry', disposition: 'missing' }])).assessments[0]!;
    expect('reasons' in only ? only.reasons : undefined).toEqual([
      '"visual explanation" is marked not-applicable, but the run lists one required relationship',
    ]);
  });

  it('finds visual explanation by its name, whatever order the settings list the six in', () => {
    // #1214 review S3: the settings may list the six in any order.
    const reordered = { ...SETTINGS, dimensions: [...SETTINGS.dimensions].reverse() };
    expect(reordered.dimensions[4]).not.toBe('visual explanation');
    const value = scored({ score: null, reason: 'not-applicable' }, [{ relationship: 'a request becomes a retry', disposition: 'missing' }]);
    const result = takeInAssessment(recordWithCandidates([EARLIER]), { ...intake(EARLIER, value), settings: reordered });
    if ('fault' in result) throw new Error(result.fault);
    const only = result.record.assessments[0]!;
    expect('reasons' in only ? only.reasons : undefined).toEqual([
      '"visual explanation" is marked not-applicable, but the run lists one required relationship',
    ]);
  });

  it('accepts not-applicable where no earlier assessment scored the dimension and no relationship is listed', () => {
    const only = taken(recordWithCandidates([EARLIER]), EARLIER, scored({ score: null, reason: 'not-applicable' }, [])).assessments[0]!;
    expect(only.valid).toBe(true);
  });
});

describe('PEX-REQ-040: through the loop, a repair that deletes a scored figure cannot be marked not-applicable (case 6, scenario 2)', () => {
  const RELATIONSHIP = 'the script reaches print';
  const FIGURE = [
    '<figure id="flow" data-pex-figure="" data-pex-kind="implementation">',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="10" y="20" data-pex-ref="src/main.py#L1">print</text></svg>',
    '<figcaption>The script calls print</figcaption>',
    '<div data-pex-text-equivalent=""><p>The script calls print once.</p></div>',
    '</figure>',
  ].join('\n');
  const WITH_FIGURE = { ...CANDIDATE, 'notes.html': CANDIDATE['notes.html']!.replace('</main>', `${FIGURE}\n</main>`) };
  const assessed = (visual: unknown, relationship: unknown, repairs: number): string => {
    const value = wellFormed();
    value['scope'] = { pages: ['pages/index.html', 'pages/journey.html', 'pages/notes.html'], captures: ['pages/index.html#pex-opening-1'] };
    (value['dimensions'] as Record<string, unknown>)['visual explanation'] = visual;
    value['relationships'] = [relationship];
    value['repairs'] = Array.from({ length: repairs }, (_unused, at) => fixtureRepair(at + 1));
    return asText(value);
  };

  it('records the repaired candidate\'s assessment invalid, its relationship Unknown, and keeps the first by the assessed step', async () => {
    const run = await runCoached({
      // Every capture shows a drawing in view, so the visual score rests on one (syzygy-x0j4.33).
      capture: standInCapturer([], (request) => request.targets.map((target) => ({ target, text: standInDrawingLayout(target) }))),
      candidate: WITH_FIGURE,
      coach: assessed({ score: 3 }, { relationship: RELATIONSHIP, disposition: 'drawn', figure: 'pages/notes.html#flow' }, 1),
      repair: CANDIDATE,
      attempts: { 'coach-2/out/assessment.json': assessed({ score: null, reason: 'not-applicable' }, { relationship: RELATIONSHIP, disposition: 'missing' }, 0) },
    });
    const [first, second] = (run.record['candidates'] as { identity: string }[]).map((entry) => entry.identity);
    expect(run.seen.map((seen) => seen.attempt)).toEqual(['author-1', 'coach-1', 'repair-1', 'coach-2']);
    const assessments = run.record['assessments'] as { candidate: string; attempt: string; valid: boolean; reasons?: string[]; dimensions: unknown }[];
    expect(assessments.map(({ candidate, attempt, valid }) => [candidate, attempt, valid])).toEqual([[first, 'coach-1', true], [second, 'coach-2', false]]);
    expect(assessments[1]!.reasons).toEqual([
      `"visual explanation" is marked not-applicable, but an earlier valid assessment of this run, of candidate ${first}, scored it 3`,
      '"visual explanation" is marked not-applicable, but the run lists one required relationship',
    ]);
    expect(assessments[1]!.dimensions).toEqual(UNOBSERVED_SIX);
    expect(run.record['relationships']).toEqual([
      { candidate: first, relationships: [{ relationship: RELATIONSHIP, disposition: 'drawn', figure: 'pages/notes.html#flow' }] },
      { candidate: second, relationships: [{ relationship: RELATIONSHIP, disposition: { unknown: 'not assessed for this candidate' } }] },
    ]);
    const [round] = run.record['rounds'] as { candidate: string; comparison: { decidedBy: string; laterKept: boolean } }[];
    expect([round!.candidate, round!.comparison.decidedBy, round!.comparison.laterKept, run.record['keptCandidate']]).toEqual([second, 'assessed', false, first]);
  });
});
