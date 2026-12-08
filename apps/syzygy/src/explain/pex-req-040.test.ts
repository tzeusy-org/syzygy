// PEX-REQ-040 — The scorecard has six dimensions, each a whole number or a reasoned null, and no total. A checker supplies stand-in
// coach outputs: one well formed; one with a seventh dimension; one with a score of 5; one with a null and no reason; one with a
// total; and one marking visual explanation not-applicable after a required figure was deleted from a candidate whose
// predecessor scored that dimension.
//
// Oracle: the first is recorded as given; each of the other five is recorded as invalid with a reason naming the defect, and
// contributes no score. A search of the run record and the site finds no cross-dimension figure. Bounded by six stand-in outputs.
// The stand-ins and their expected verdicts are the checker's, fixed before the run.
//
// The first five each go through the command as a stand-in coach's `out/assessment.json`. The sixth needs two candidates in one
// run, and the loop that makes a second candidate arrives with task 3 (`tasks.md`), so it is taken in by the core over a record
// holding both, the earlier one assessed: the same intake the command calls, observed on the record it returns.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { takeInAssessment, type RunRecord } from '@syzygy/polaris-explanation';
import { SETTINGS, asText, recordWithCandidates, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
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
      ['it holds a seventh dimension, "humour", which the recipe does not name']],
    ['a score of 5', (value) => { (value['dimensions'] as Record<string, unknown>)['orientation'] = { score: 5 }; },
      ['"orientation" is scored 5, which is not a whole number from 0 to 4']],
    ['a null and no reason', (value) => { (value['dimensions'] as Record<string, unknown>)['accessible use'] = { score: null }; },
      ['"accessible use" is null with no reason: a null needs the reason unobserved or not-applicable']],
    ['a total', (value) => { value['total'] = 12; },
      ['it holds "total", which is not a field of an assessment: no total, average or other figure across dimensions is accepted']],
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
    // MERGE-MAIN: #1213 adds detectors to a redaction entry; this becomes a whole literal once main holds it.
    expect(run.record['redactions']).toMatchObject([
      { attempt: 'stand-in-coach', file: 'assessment.json', item: 'body', class: 'excluded-artifact', sha256: sha256Hex(text) },
    ]);
    expect((run.record['redactions'] as unknown[]).length).toBe(1);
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
    candidate, attempt: 'stand-in-coach', origin: 'stand-in' as const, pages: PAGES, settings: SETTINGS, returned: { bytes: bytes(value) },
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
      '"visual explanation" is marked not-applicable, but the run lists required relationships: "a request becomes a retry"',
    ]);
    expect(later.dimensions).toEqual(UNOBSERVED_SIX);
    expect(second.candidates.map((candidate) => candidate.dimensions)).toEqual([
      [
        { dimension: 'orientation', score: 3 }, { dimension: 'explanation and useful depth', score: 3 }, { dimension: 'information structure', score: 2 },
        { dimension: 'navigation and evidence access', score: 3 }, { dimension: 'visual explanation', score: 3 }, { dimension: 'accessible use', score: 2 },
      ],
      UNOBSERVED_SIX,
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
      '"visual explanation" is marked not-applicable, but the run lists required relationships: "a request becomes a retry"',
    ]);
  });

  it('accepts not-applicable where no earlier assessment scored the dimension and no relationship is listed', () => {
    const only = taken(recordWithCandidates([EARLIER]), EARLIER, scored({ score: null, reason: 'not-applicable' }, [])).assessments[0]!;
    expect(only.valid).toBe(true);
  });
});
