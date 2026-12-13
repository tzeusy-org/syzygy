// The stop-reason table as a literal table of cases (PEX-REQ-051; tasks.md milestone 3: "one per stop reason, with a case in
// which two rows apply and the earlier one is recorded"; syzygy-x0j4.6.2). Each case is a constructed record and what the
// command knows beside it; `decideStop` records the first row that applies. Expected values are literals.
import { describe, expect, it } from 'vitest';
import type { AssessmentRecord } from './assessment.js';
import type { ChargedAttempt } from './loop.js';
import { openRunRecord, type CandidateRecord, type RecordedCheck, type RunRecord } from './run-record.js';
import { decideStop, type StopInputs } from './stop.js';

const KEPT = 'k'.repeat(64);
const PAGES = ['pages/index.html', 'pages/journey.html'];

const candidate = (trustFailures: CandidateRecord['trustFailures'] = []): CandidateRecord => ({
  renderedVisibility: { unknown: 'fixture' },
  identity: KEPT, origin: 'stand-in', provider: { unknown: 'a stand-in' }, authored: [], refused: [], evidenceReferences: [],
  route: [{ kind: 'opening', href: 'pages/index.html#pex-opening-1', label: 'Opening' }, { kind: 'journey', href: 'pages/journey.html#step-1', label: 'Journey' }],
  trustFailures, dimensions: [],
});

const valid = (scope: readonly string[] = PAGES): AssessmentRecord => ({
  candidate: KEPT, attempt: 'coach-1', origin: 'stand-in', sha256: 'a'.repeat(64), valid: true,
  scope: { pages: scope, captures: [] }, dimensions: [],
  relationships: [{ relationship: 'the session wraps the adapter', disposition: 'drawn', figure: 'pages/index.html#layers' }],
  trustFailures: [], repairs: [], question: null,
});

const invalid: AssessmentRecord = {
  candidate: KEPT, attempt: 'coach-1', origin: 'stand-in', sha256: 'b'.repeat(64), valid: false, reasons: ['it names a total'],
  scope: { unknown: 'not read' }, dimensions: [],
};

const check = (result: RecordedCheck['result'], name: RecordedCheck['check'] = 'text-equivalent'): RecordedCheck => ({
  candidate: KEPT, check: name, subject: 'pages/journey.html#flow', result, detail: `${name} ${result}`,
});

/** An attempt charged `amount` output tokens as reported. */
const charged = (attempt: string, amount: number): ChargedAttempt => ({
  attempt, charged: { measure: 'output-tokens', amount, basis: 'reported' },
  usage: { 'input-tokens': 1, 'output-tokens': amount, 'cache-creation-input-tokens': 0, 'cache-read-input-tokens': 0 },
  costUsd: { unknown: 'not reported' },
});

/** A record with a budget of 1000 output tokens and the given parts. */
function record(parts: { readonly kept?: boolean; readonly assessment?: AssessmentRecord; readonly checks?: readonly RecordedCheck[]; readonly attempts?: readonly ChargedAttempt[]; readonly failures?: CandidateRecord['trustFailures'] } = {}): RunRecord {
  const opened = openRunRecord({
    started: '2026-12-09T00:00:00.000Z', clone: '/subject', revision: 'HEAD',
    configuration: { output: '/out', declaration: '/declaration.json', budget: { limit: 1000, measure: 'output-tokens' }, recipe: '/recipe', standIn: null, authorReadsUnscreenedClone: false },
  });
  return {
    ...opened,
    attempts: (parts.attempts ?? []) as RunRecord['attempts'],
    candidates: parts.kept === false ? [] : [candidate(parts.failures)],
    keptCandidate: parts.kept === false ? null : KEPT,
    assessments: parts.assessment === undefined ? [] : [parts.assessment],
    checks: parts.checks ?? [check('passed')],
    // The stop's detail opens with the loop's end as recorded, copied in verbatim (`rounds.ts` decides it).
    loop: { ended: 'no-repairs', detail: 'the fixture loop ended at Decide' },
  };
}

const READY_DETAIL = `the loop ended: the fixture loop ended at Decide; candidate ${KEPT} meets each condition within the inspected scope (pages/index.html, pages/journey.html), which is not a statement that the explanation is complete, correct or verified`;
const FOUND = 'the site holds what neither publication nor the command wrote there, or not as written, left out of the manifest and the record: a.html, b.html';
const OVERRUN = 'the run passed its budget: 1200 output-tokens charged against a budget of 1000 output-tokens, an overrun of 200, after attempt coach-1';
const NOT_STARTED = 'the coach step was not started: its ceiling of 100 output-tokens is more than the 50 left of the budget of 1000 output-tokens (950 charged over 1 attempt)';

describe('decideStop: one stop reason, the first row of the table that applies (PEX-REQ-051)', () => {
  const cases: readonly (readonly [string, RunRecord, StopInputs, { readonly reason: string; readonly detail: string }])[] = [
    // Row 1, evidence or access blocked.
    ['a run blocked for want of an input', record({ kept: false }), { blocked: 'the screening policy cannot be read: absent' },
      { reason: 'evidence or access blocked', detail: 'the screening policy cannot be read: absent' }],
    ['a published candidate with no coach to assess it', record({}), { noCoach: 'the command was given no session launcher' },
      { reason: 'evidence or access blocked', detail: `candidate ${KEPT} was published, and the run had no coach to assess it: the command was given no session launcher; an assessment needs a coach, so the run could not go on` }],
    // Row 2, budget exhausted.
    ['a step whose ceiling did not fit', record({ assessment: valid(), attempts: [charged('author-1', 950)] }), { exhausted: NOT_STARTED },
      { reason: 'budget exhausted', detail: NOT_STARTED }],
    ['an overrun the record shows, though no input says so', record({ assessment: valid(), attempts: [charged('author-1', 600), charged('coach-1', 600)] }), {},
      { reason: 'budget exhausted', detail: OVERRUN }],
    // Row 3, recipe defect.
    ['a site file nobody wrote beside a plateau candidate', record({ assessment: valid(['pages/index.html']) }), { foreign: ['a.html', 'b.html'] }, { reason: 'recipe defect', detail: FOUND }],
    ['a site file nobody wrote beside an invalid assessment', record({ assessment: invalid }), { foreign: ['a.html', 'b.html'] }, { reason: 'recipe defect', detail: FOUND }],
    ['no candidate published', record({ kept: false }), { unpublished: 'the author attempt ended tool-error, so its result is no candidate' },
      { reason: 'recipe defect', detail: 'no candidate was published: the author attempt ended tool-error, so its result is no candidate' }],
    ['a kept candidate no coach attempt assessed', record({}), { unassessed: 'no coach attempt was started: the recipe holds no settings.json' },
      { reason: 'recipe defect', detail: `candidate ${KEPT} was published, but no coach assessed it: no coach attempt was started: the recipe holds no settings.json, so no candidate has a valid assessment` }],
    ['a kept candidate whose assessment is invalid', record({ assessment: invalid }), {},
      { reason: 'recipe defect', detail: `candidate ${KEPT} has no valid assessment: its assessment is invalid (it names a total)` }],
    ['a check on the kept candidate recorded as not run', record({ assessment: valid(), checks: [check('not-run')] }), {},
      { reason: 'recipe defect', detail: `a check on candidate ${KEPT} is recorded as not run: text-equivalent on pages/journey.html#flow` }],
    // Row 4, ready within inspected scope.
    ['a kept candidate meeting every condition', record({ assessment: valid() }), {}, { reason: 'ready within inspected scope', detail: READY_DETAIL }],
    // Row 5, plateau.
    ['a kept candidate whose scope leaves out a route page', record({ assessment: valid(['pages/index.html']) }), {},
      { reason: 'plateau', detail: `the loop ended: the fixture loop ended at Decide; candidate ${KEPT} is not ready: the inspected scope leaves out a page of the primary reading route (pages/journey.html)` }],
    // Two rows apply: the earlier is recorded.
    ['blocked and over budget: blocked', record({ attempts: [charged('author-1', 600), charged('coach-1', 600)] }), { blocked: 'the provider anthropic refused the coach attempt' },
      { reason: 'evidence or access blocked', detail: 'the provider anthropic refused the coach attempt' }],
    ['no coach to assess a published candidate, and a step that did not fit: blocked', record({}), { noCoach: 'the command was given no session launcher', exhausted: NOT_STARTED },
      { reason: 'evidence or access blocked', detail: `candidate ${KEPT} was published, and the run had no coach to assess it: the command was given no session launcher; an assessment needs a coach, so the run could not go on` }],
    ['over budget and nothing published: budget exhausted', record({ kept: false, attempts: [charged('author-1', 1200)] }), { unpublished: 'the author attempt passed the budget' },
      { reason: 'budget exhausted', detail: 'the run passed its budget: 1200 output-tokens charged against a budget of 1000 output-tokens, an overrun of 200, after attempt author-1' }],
    ['blocked and failed shell admission: blocked', record({ checks: [check('failed', 'shell-constructs')] }), { blocked: 'unavailable' },
      { reason: 'evidence or access blocked', detail: 'unavailable' }],
    ['budget and failed shell admission: budget', record({ checks: [check('failed', 'shell-constructs')] }), { exhausted: NOT_STARTED },
      { reason: 'budget exhausted', detail: NOT_STARTED }],
    ['a site file nobody wrote beside a ready candidate: recipe defect', record({ assessment: valid() }), { foreign: ['a.html', 'b.html'] },
      { reason: 'recipe defect', detail: FOUND }],
    ['a site file nobody wrote beside a blocked run: blocked, naming the paths', record({ kept: false }), { blocked: 'before', foreign: ['a.html', 'b.html'] },
      { reason: 'evidence or access blocked', detail: `before; ${FOUND}` }],
    ['a site file nobody wrote beside an exhausted budget: budget exhausted, naming the paths', record({ kept: false }), { exhausted: NOT_STARTED, foreign: ['a.html', 'b.html'] },
      { reason: 'budget exhausted', detail: `${NOT_STARTED}; ${FOUND}` }],
  ];

  it.each(cases)('%s', (_name, given, inputs, expected) => {
    expect(decideStop(given, inputs)).toEqual(expected);
  });

  it('stops a run within its budget, at exactly its budget, by the rows below budget exhausted', () => {
    expect(decideStop(record({ assessment: valid(), attempts: [charged('author-1', 900), charged('coach-1', 100)] }), {}).reason).toBe('ready within inspected scope');
  });

  it('never records ready with a trust failure a check found, wherever it is', () => {
    const failure = { class: 'reference' as const, foundBy: 'check:reference', subject: 'pages/notes.html', detail: 'path-absent' };
    expect(decideStop(record({ assessment: valid(), failures: [failure] }), {})).toEqual({
      reason: 'plateau',
      detail: `the loop ended: the fixture loop ended at Decide; candidate ${KEPT} is not ready: trust failures are known: 1 found by the capability's checks and 0 reported by the coach`,
    });
  });
});
