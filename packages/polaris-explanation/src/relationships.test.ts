// The dispositions of required relationships over constructed records (PEX-REQ-032; PEX-REQ-040's second scenario as amended
// in 0.2.5). A run of this version publishes one candidate, so the case of two candidates, where a repaired candidate's
// assessment is invalid after its predecessor's listed a relationship, is reached here on a constructed record; the command
// reaches it once the loop repairs a candidate (syzygy-x0j4.6.2). Expected values are literals.
import { describe, expect, it } from 'vitest';
import type { AssessmentRecord, RelationshipDisposition } from './assessment.js';
import { candidateRelationships, relationshipRecords, requiredRelationships } from './relationships.js';
import type { RunRecord } from './run-record.js';
import { stopAfterAssessment } from './stop.js';

const valid = (candidate: string, relationships: readonly RelationshipDisposition[]): AssessmentRecord => ({
  candidate, attempt: `coach-${candidate}`, origin: 'stand-in', sha256: 'b'.repeat(64), valid: true,
  scope: { pages: ['pages/index.html'], captures: [] }, dimensions: [], relationships, trustFailures: [], repairs: [], question: null,
});
const invalid = (candidate: string): AssessmentRecord => ({
  candidate, attempt: `coach-${candidate}`, origin: 'stand-in', sha256: 'c'.repeat(64), valid: false,
  reasons: ['visual explanation is marked not-applicable, but the run lists 1 required relationship'], scope: { unknown: 'not read' }, dimensions: [],
});

describe('requiredRelationships: the union of every valid assessment\'s list, or Unknown until one exists', () => {
  it('is Unknown, not empty, with no assessment or only invalid ones', () => {
    const none = { unknown: 'no valid assessment is recorded in this run, so its list of required relationships is Unknown, not empty' };
    expect(requiredRelationships([])).toEqual(none);
    expect(requiredRelationships([invalid('c-1')])).toEqual(none);
    expect(candidateRelationships([invalid('c-1')], 'c-1')).toEqual(none);
  });

  it('lists each relationship once, in the order it first appears, across candidates', () => {
    expect(requiredRelationships([
      valid('c-1', [{ relationship: 'the session wraps the adapter', disposition: 'missing' }, { relationship: 'a redirect re-sends', disposition: 'drawn', figure: 'pages/flow.html#redirect' }]),
      valid('c-2', [{ relationship: 'a redirect re-sends', disposition: 'missing' }, { relationship: 'a timeout ends the call', disposition: 'missing' }]),
    ])).toEqual(['the session wraps the adapter', 'a redirect re-sends', 'a timeout ends the call']);
    expect(requiredRelationships([valid('c-1', [])])).toEqual([]);
  });
});

describe('candidateRelationships: drawn with its figure, missing, or Unknown not assessed for this candidate', () => {
  it('gives every listed relationship a disposition for the candidate a valid assessment judged', () => {
    expect(candidateRelationships([valid('c-1', [
      { relationship: 'the session wraps the adapter', disposition: 'drawn', figure: 'pages/index.html#layers' },
      { relationship: 'a redirect re-sends', disposition: 'missing' },
    ])], 'c-1')).toEqual([
      { relationship: 'the session wraps the adapter', disposition: 'drawn', figure: 'pages/index.html#layers' },
      { relationship: 'a redirect re-sends', disposition: 'missing' },
    ]);
  });

  it('records a repaired candidate whose assessment is invalid as Unknown for every listed relationship, never as drawn (PEX-REQ-040, second scenario)', () => {
    const assessments = [
      valid('c-1', [{ relationship: 'a redirect re-sends', disposition: 'drawn', figure: 'pages/flow.html#redirect' }]),
      invalid('c-2'),
    ];
    expect(candidateRelationships(assessments, 'c-2')).toEqual([
      { relationship: 'a redirect re-sends', disposition: { unknown: 'not assessed for this candidate' } },
    ]);
    expect(relationshipRecords(['c-1', 'c-2'], assessments)).toEqual([
      { candidate: 'c-1', relationships: [{ relationship: 'a redirect re-sends', disposition: 'drawn', figure: 'pages/flow.html#redirect' }] },
      { candidate: 'c-2', relationships: [{ relationship: 'a redirect re-sends', disposition: { unknown: 'not assessed for this candidate' } }] },
    ]);
  });

  it('records a relationship only another candidate\'s assessment listed as Unknown for this one, and a candidate with no assessment likewise', () => {
    const assessments = [
      valid('c-1', [{ relationship: 'a redirect re-sends', disposition: 'missing' }]),
      valid('c-2', [{ relationship: 'a timeout ends the call', disposition: 'drawn', figure: 'pages/fail.html#timeout' }]),
    ];
    expect(relationshipRecords(['c-1', 'c-2', 'c-3'], assessments)).toEqual([
      { candidate: 'c-1', relationships: [
        { relationship: 'a redirect re-sends', disposition: 'missing' },
        { relationship: 'a timeout ends the call', disposition: { unknown: 'not assessed for this candidate' } },
      ] },
      { candidate: 'c-2', relationships: [
        { relationship: 'a redirect re-sends', disposition: { unknown: 'not assessed for this candidate' } },
        { relationship: 'a timeout ends the call', disposition: 'drawn', figure: 'pages/fail.html#timeout' },
      ] },
      { candidate: 'c-3', relationships: [
        { relationship: 'a redirect re-sends', disposition: { unknown: 'not assessed for this candidate' } },
        { relationship: 'a timeout ends the call', disposition: { unknown: 'not assessed for this candidate' } },
      ] },
    ]);
  });
});

describe('the stop reads a relationship Unknown for the candidate as not drawn (PEX-REQ-032)', () => {
  it('stops a candidate whose own valid assessment leaves out a relationship another listed at plateau, naming it Unknown', () => {
    const record = {
      assessments: [
        valid('c-1', [{ relationship: 'a redirect re-sends', disposition: 'drawn', figure: 'pages/flow.html#redirect' }]),
        valid('c-2', []),
      ],
      candidates: [{ identity: 'c-2', route: [{ kind: 'opening', href: 'pages/index.html#pex-opening-1' }], trustFailures: [] }],
      checks: [],
      escalations: [],
      loop: { ended: 'no-repairs', detail: 'the valid assessment of the kept candidate c-2 names no repair' },
    } as unknown as RunRecord;
    const stop = stopAfterAssessment(record, 'c-2');
    expect(stop.reason).toBe('plateau');
    expect(stop.detail).toContain('a required relationship is not drawn (a redirect re-sends, Unknown: not assessed for this candidate)');
  });
});
