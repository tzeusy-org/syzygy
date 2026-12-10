// The loop controller's budget and usage arithmetic over constructed attempts (PEX-REQ-050, PEX-REQ-052; syzygy-x0j4.6.2).
// The command's conformance tests reach the same paths through runs; these pin each branch. Expected values are literals.
import { describe, expect, it } from 'vitest';
import { overrun, stepFits, usageTotals, type ChargedAttempt } from './loop.js';
import type { RecipeSettings } from './session.js';

const UNREPORTED = { unknown: "the session tool's result reported no usage" };

/** An attempt that reported every measure, charged the output tokens it reported. */
const reported = (attempt: string, output: number, cost = 0.25): ChargedAttempt => ({
  attempt,
  charged: { measure: 'output-tokens', amount: output, basis: 'reported' },
  usage: { 'input-tokens': 10, 'output-tokens': output, 'cache-creation-input-tokens': 100, 'cache-read-input-tokens': 1000 },
  costUsd: { value: cost, label: 'Inferred', how: "the session tool's total_cost_usd" },
});

/** An attempt that reported nothing, charged at its step's ceiling. */
const unreported = (attempt: string, ceiling: number): ChargedAttempt => ({
  attempt,
  charged: { measure: 'output-tokens', amount: ceiling, basis: 'ceiling' },
  usage: { 'input-tokens': UNREPORTED, 'output-tokens': UNREPORTED, 'cache-creation-input-tokens': UNREPORTED, 'cache-read-input-tokens': UNREPORTED },
  costUsd: UNREPORTED,
});

const CEILINGS: Pick<RecipeSettings, 'ceilings'> = {
  ceilings: { measure: 'output-tokens', steps: { author: 600, repair: 300, coach: 100, escalation: 50 } },
};
const BUDGET = { limit: 1000, measure: 'output-tokens' };

describe('stepFits: a step starts only when its ceiling fits in what remains of the budget (PEX-REQ-050)', () => {
  it('lets the first step start when its ceiling is within the budget', () => {
    expect(stepFits(BUDGET, [], CEILINGS, 'author')).toBeUndefined();
  });

  it('lets a step start whose ceiling equals what remains', () => {
    expect(stepFits(BUDGET, [reported('author-1', 900)], CEILINGS, 'coach')).toBeUndefined();
  });

  it('refuses a step whose ceiling is more than what remains, as budget exhausted, saying the figures', () => {
    expect(stepFits(BUDGET, [reported('author-1', 901)], CEILINGS, 'coach')).toEqual({
      exhausted: 'the coach step was not started: its ceiling of 100 output-tokens is more than the 99 left of the budget of 1000 output-tokens (901 charged over 1 attempt)',
    });
  });

  it('with a step after it, lets the step start only when both ceilings fit together, a sum equal to what remains fitting', () => {
    expect(stepFits(BUDGET, [reported('author-1', 650)], CEILINGS, 'escalation', 'repair')).toBeUndefined();
    expect(stepFits(BUDGET, [reported('author-1', 651)], CEILINGS, 'escalation', 'repair')).toEqual({
      exhausted: "the escalation step was not started: its ceiling of 50 and the repair step's after it of 300, 350 output-tokens together, are more than the 349 left of the budget of 1000 output-tokens (651 charged over 1 attempt)",
    });
    expect(stepFits(BUDGET, [reported('author-1', 651)], CEILINGS, 'escalation')).toBeUndefined();
  });

  it('counts an unreported attempt at the ceiling it was charged, so a missing report never frees budget', () => {
    expect(stepFits(BUDGET, [unreported('author-1', 600), reported('coach-1', 120)], CEILINGS, 'repair')).toEqual({
      exhausted: 'the repair step was not started: its ceiling of 300 output-tokens is more than the 280 left of the budget of 1000 output-tokens (720 charged over 2 attempts)',
    });
  });

  it('refuses every step when the recipe\'s ceilings are in another measure than the budget\'s', () => {
    expect(stepFits(BUDGET, [], { ceilings: { ...CEILINGS.ceilings, measure: 'input-tokens' } }, 'author')).toEqual({
      refused: "the recipe's settings give the step ceilings in input-tokens, and the run's budget is in output-tokens, so no step starts",
    });
  });

  it('subtracts nothing from a budget in a name that is no usage measure', () => {
    expect(stepFits({ limit: 10, measure: 'dollars' }, [], CEILINGS, 'author')).toEqual({
      refused: 'the run\'s budget is in "dollars", which is not one of the usage measures the session tool reports (input-tokens, output-tokens, cache-creation-input-tokens, cache-read-input-tokens), so nothing is charged against it',
    });
  });

  it('adds no charge made in another measure than the budget\'s', () => {
    const elsewhere: ChargedAttempt = { ...reported('author-1', 5), charged: { measure: 'input-tokens', amount: 5, basis: 'reported' } };
    expect(stepFits(BUDGET, [elsewhere], CEILINGS, 'coach')).toEqual({
      refused: "attempt author-1 was charged in input-tokens, and the run's budget is in output-tokens, so no sum is made",
    });
  });

  it('charges nothing against a budget that is not a positive figure', () => {
    expect(stepFits({ limit: 0, measure: 'output-tokens' }, [], CEILINGS, 'author')).toEqual({
      refused: "the run's budget of 0 is not a positive figure, so nothing is charged against it",
    });
    expect(stepFits({ limit: Number.NaN, measure: 'output-tokens' }, [], CEILINGS, 'author')).toEqual({
      refused: "the run's budget of NaN is not a positive figure, so nothing is charged against it",
    });
  });
});

describe('overrun: an attempt whose charge takes the run past its budget ends the run (PEX-REQ-050)', () => {
  it('says nothing while the charges are under the budget, or exactly at it', () => {
    expect(overrun(BUDGET, [reported('author-1', 999)])).toBeUndefined();
    expect(overrun(BUDGET, [reported('author-1', 600), reported('coach-1', 400)])).toBeUndefined();
  });

  it('names the overrun and the attempt that passed the budget', () => {
    expect(overrun(BUDGET, [reported('author-1', 640), reported('coach-1', 400)])).toEqual({
      exhausted: 'the run passed its budget: 1040 output-tokens charged against a budget of 1000 output-tokens, an overrun of 40, after attempt coach-1',
    });
  });

  it('passes the budget on one attempt that reports more than its step\'s ceiling', () => {
    expect(overrun({ limit: 100, measure: 'output-tokens' }, [reported('author-1', 640)])).toEqual({
      exhausted: 'the run passed its budget: 640 output-tokens charged against a budget of 100 output-tokens, an overrun of 540, after attempt author-1',
    });
  });

  it('refuses to sum charges in another measure rather than call the run within budget', () => {
    const elsewhere: ChargedAttempt = { ...reported('author-1', 5000), charged: { measure: 'input-tokens', amount: 5000, basis: 'reported' } };
    expect(overrun(BUDGET, [elsewhere])).toEqual({
      refused: "attempt author-1 was charged in input-tokens, and the run's budget is in output-tokens, so no sum is made",
    });
  });
});

describe('usageTotals: every measure apart, each total saying what it covers, Unknown never shown as zero (PEX-REQ-052)', () => {
  it('totals three attempts of which one reported nothing as covering two of three, not complete', () => {
    const failed: ChargedAttempt = reported('repair-1', 250, 0.5);
    expect(usageTotals(BUDGET, [reported('author-1', 400, 0.25), unreported('coach-1', 100), failed])).toEqual({
      attempts: 3,
      measures: [
        { measure: 'input-tokens', amount: 20, covers: 2, of: 3, complete: false },
        { measure: 'output-tokens', amount: 650, covers: 2, of: 3, complete: false },
        { measure: 'cache-creation-input-tokens', amount: 200, covers: 2, of: 3, complete: false },
        { measure: 'cache-read-input-tokens', amount: 2000, covers: 2, of: 3, complete: false },
      ],
      costUsd: {
        value: 0.75, covers: 2, of: 3, complete: false, label: 'Inferred',
        how: "the sum of the session tool's total_cost_usd over the attempts that reported one; the tool works each out from its token counts",
      },
      spend: { measure: 'output-tokens', budget: 1000, charged: 750, chargedAtCeiling: 1, remaining: 250, overrun: null },
    });
  });

  it('gives Unknown with why, never zero, for a measure no attempt reported', () => {
    const totals = usageTotals(BUDGET, [unreported('author-1', 600), unreported('coach-1', 100)]);
    expect(totals.measures[1]).toEqual({
      measure: 'output-tokens', amount: { unknown: "none of the run's 2 attempts reported output-tokens" }, covers: 0, of: 2, complete: false,
    });
    expect(totals.costUsd.value).toEqual({ unknown: "none of the run's 2 attempts reported a cost in US dollars" });
    expect(totals.spend).toEqual({ measure: 'output-tokens', budget: 1000, charged: 700, chargedAtCeiling: 2, remaining: 300, overrun: null });
  });

  it('says a run with no attempt used nothing, over none of none, complete', () => {
    const totals = usageTotals(BUDGET, []);
    expect(totals.attempts).toBe(0);
    expect(totals.measures[0]).toEqual({ measure: 'input-tokens', amount: 0, covers: 0, of: 0, complete: true });
    expect(totals.costUsd.value).toBe(0);
    expect(totals.spend).toEqual({ measure: 'output-tokens', budget: 1000, charged: 0, chargedAtCeiling: 0, remaining: 1000, overrun: null });
  });

  it('records an overrun as one: nothing remaining, and by how much the charges passed the budget', () => {
    expect(usageTotals({ limit: 100, measure: 'output-tokens' }, [reported('author-1', 640, 0.25)]).spend).toEqual({
      measure: 'output-tokens', budget: 100, charged: 640, chargedAtCeiling: 0, remaining: 0, overrun: 540,
    });
  });

  it('keeps the measures apart: one total per measure, each named, and no figure over two of them', () => {
    const totals = usageTotals(BUDGET, [reported('author-1', 400, 0.25)]);
    expect(totals.measures.map((total) => total.measure)).toEqual(['input-tokens', 'output-tokens', 'cache-creation-input-tokens', 'cache-read-input-tokens']);
    expect(Object.keys(totals).sort()).toEqual(['attempts', 'costUsd', 'measures', 'spend']);
    expect(totals.measures.map((total) => total.amount)).toEqual([10, 400, 100, 1000]);
  });

  it('gives the spend as Unknown with why when the charges cannot be summed', () => {
    expect(usageTotals({ limit: 10, measure: 'dollars' }, [reported('author-1', 400, 0.25)]).spend).toEqual({
      unknown: 'the run\'s budget is in "dollars", which is not one of the usage measures the session tool reports (input-tokens, output-tokens, cache-creation-input-tokens, cache-read-input-tokens), so nothing is charged against it',
    });
  });
});
