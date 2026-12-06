import { describe, expect, it } from 'vitest';
import { claimsNeeded, fisherOneSided, recordRefusals, scoreBenchmark } from './benchmark-win-rule.js';

// Pursuit 2026-11-21b R1 slice 3 (syzygy-5dhm.83): the benchmark win rule applied to fixture arm records with literal outcomes, a
// published loss among them. Expected values are literals (CC-TEST-3), never computed by the module.
// Tier: unit (unlisted in vitest.tiers.ts). It reads no file and starts no process.

const DIGEST = 'f'.repeat(64);
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const alone = (comprehension: number, depth: number): Json => ({
  comprehension: { awarded: comprehension, possible: 40 }, depth: { awarded: depth, possible: 30 }, tasks: { awarded: 3, possible: 5 }, notStated: 4, words: 8000,
});
const tally = (sampled: number, contradicted: number, notFound: number, partly = 0): Json => ({ sampled, supported: sampled - contradicted - notFound - partly, partly, contradicted, notFound });
const asking = (comprehension: number, depth: number, correct: number, tokens: number, seconds: number): Json => ({
  comprehension: { awarded: comprehension, possible: 40 }, depth: { awarded: depth, possible: 30 }, correct, tokens, seconds,
});
const WINNING: Json = {
  format: 'polaris-benchmark-record/1', protocolSha256: DIGEST, subject: { repository: 'github.com/example/kestrel', commit: 'a'.repeat(40) },
  pass: 1, opponent: 'full-reach',
  artifactAlone: { polaris: alone(20, 12), opponent: alone(22, 10) },
  claims: { polaris: tally(40, 1, 0, 2), opponent: tally(40, 2, 1) },
  cost: { polarisTokens: 900_000, opponentTokens: 150_000 },
  withAsking: { polaris: asking(37, 27, 30, 200_000, 900), sourceReader: asking(38, 28, 30, 400_000, 1800) },
};
const edit = (change: (record: Json) => void): Json => { const record = structuredClone(WINNING); change(record); return record; };
const verdictOf = (record: Json) => {
  const result = scoreBenchmark(record, DIGEST);
  if (!result.ok) throw new Error(result.refusals.join('; '));
  return result.verdict;
};

describe('the benchmark win rule', () => {
  it('declares a win only when every term passes', () => {
    const verdict = verdictOf(WINNING);
    expect(verdict.verdict).toBe('win');
    expect(verdict.lost).toEqual([]);
    expect(verdict.open).toEqual([]);
    expect(verdict.terms.truth.why).toBe('claim error rate 1/40 is no higher than 3/40');
    expect(verdict.reported.label).toBe('Inferred');
  });

  it('publishes a loss naming the dimension, even when other terms are unknown', () => {
    const verdict = verdictOf(edit((record) => { record.claims.polaris = tally(40, 9, 3); record.cost.polarisTokens = null; }));
    expect(verdict.verdict).toBe('loss');
    expect(verdict.lost).toEqual(['truth']);
    expect(verdict.open).toEqual(['cost']);
    expect(verdict.terms.truth.outcome).toBe('loss');
    expect(verdict.terms.truth.why).toContain('12/40 is higher than 3/40');
    expect(verdict.terms.cost).toEqual({ outcome: 'unknown', why: 'a token total was not recorded (polaris Unknown, opponent 150000)', against: 'full-reach' });
  });

  it('names every lost dimension: answer economy, comprehension and cost', () => {
    const verdict = verdictOf(edit((record) => {
      record.withAsking.polaris = asking(30, 27, 30, 500_000, 900);
      record.cost.polarisTokens = 1_500_001;
    }));
    expect(verdict.verdict).toBe('loss');
    expect(verdict.lost).toEqual(['answer-economy', 'comprehension', 'cost']);
    expect(verdict.terms.comprehension.why).toBe('comprehension share 0.750 against 0.950, tolerance 0.9');
  });

  it('leaves a higher error rate the sample cannot resolve unresolved, never a loss or a pass', () => {
    const verdict = verdictOf(edit((record) => { record.claims.polaris = tally(40, 4, 1); }));
    expect(verdict.terms.truth.outcome).toBe('unresolved');
    expect(verdict.verdict).toBe('unresolved');
    expect(verdict.open).toEqual(['truth']);
    expect(verdict.reported.claimsNeededPerArm).toBe(445);
  });

  it('passes truth at equal error rates, none included', () => {
    expect(verdictOf(edit((record) => { record.claims.polaris = tally(40, 0, 0); record.claims.opponent = tally(40, 0, 0, 3); })).terms.truth)
      .toEqual({ outcome: 'pass', why: 'claim error rate 0/40 is no higher than 0/40', against: 'full-reach' });
  });

  it('holds a sample under the floor unresolved, and a missing sample unknown', () => {
    // The opponent errs more, which would pass, but its sample is under the floor.
    expect(verdictOf(edit((record) => { record.claims.opponent = tally(39, 5, 0); })).terms.truth).toEqual({ outcome: 'unresolved', why: 'a claim sample is under the floor of 40 (polaris 40, opponent 39)', against: 'full-reach' });
    expect(verdictOf(edit((record) => { record.claims.polaris = null; })).terms.truth.outcome).toBe('unknown');
  });

  it('never wins a calibration that ran no source reader', () => {
    const verdict = verdictOf(edit((record) => { record.pass = 0; record.opponent = 'equal-reach'; record.withAsking = null; }));
    expect(verdict.verdict).toBe('unresolved');
    expect(verdict.open).toEqual(['answer-economy', 'comprehension', 'depth']);
    expect(verdict.terms['answer-economy'].against).toBe('source-reader');
  });

  it('tightens the tolerance on R18\'s schedule', () => {
    const near = (pass: number) => verdictOf(edit((record) => { record.pass = pass; record.withAsking.polaris = asking(36, 27, 30, 200_000, 900); }));
    expect(near(2).terms.comprehension.outcome).toBe('pass');
    expect(near(3).terms.comprehension.outcome).toBe('loss');
    const equal = (pass: number) => verdictOf(edit((record) => { record.pass = pass; record.withAsking.polaris = asking(38, 28, 30, 200_000, 900); }));
    expect(equal(4).verdict).toBe('win');
    expect(equal(5).lost).toEqual(['comprehension', 'depth']);
    expect(verdictOf(edit((record) => { record.pass = 5; record.withAsking.polaris = asking(38, 29, 30, 200_000, 900); })).verdict).toBe('win');
  });

  it('never reads a missing figure as zero', () => {
    const verdict = verdictOf(edit((record) => { record.withAsking.polaris.tokens = null; record.artifactAlone.opponent.comprehension = null; }));
    expect(verdict.terms['answer-economy'].outcome).toBe('unknown');
    expect(verdict.reported.artifactAlone.opponent.comprehension).toBeNull();
  });
});

describe('the record', () => {
  it('is refused under another protocol digest, and with counts that do not add up', () => {
    expect(recordRefusals(WINNING, 'e'.repeat(64))).toEqual(['$.protocolSha256: the record was not scored under this protocol\'s frozen digest']);
    expect(recordRefusals(edit((record) => { record.claims.polaris.supported += 1; }), DIGEST)).toEqual(['$.claims.polaris: counts that sum to sampled']);
    expect(recordRefusals(edit((record) => { record.artifactAlone.polaris.depth = { awarded: 31, possible: 30 }; }), DIGEST))
      .toEqual(['$.artifactAlone.polaris.depth: a share is { awarded, possible } with 0 <= awarded <= possible']);
    expect(scoreBenchmark(edit((record) => { record.opponent = 'source-reader'; }), DIGEST)).toEqual({ ok: false, refusals: ['$.opponent: equal-reach, full-reach or budget-matched'] });
  });
});

describe('the statistics', () => {
  it('gives the one-sided Fisher exact p', () => {
    expect(fisherOneSided(12, 40, 3, 40)).toBeCloseTo(0.0099, 4);
    expect(fisherOneSided(5, 40, 3, 40)).toBeCloseTo(0.3559, 4);
    expect(fisherOneSided(0, 40, 0, 40)).toBe(1);
  });

  it('sizes the claim count from the observed rates, never under the floor', () => {
    expect(claimsNeeded(0.1, 0.05)).toBe(343);
    expect(claimsNeeded(0.3, 0.05)).toBe(40);
    expect(claimsNeeded(0.05, 0.1)).toBe(40);
    expect(claimsNeeded(null, 0.1)).toBeNull();
  });
});
