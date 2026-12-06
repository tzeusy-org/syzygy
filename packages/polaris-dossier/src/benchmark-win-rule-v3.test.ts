import { describe, expect, it } from 'vitest';
import { claimsForMargin, newcombeUpper, recordRefusalsV3, scoreBenchmarkV3, subjectVerdict, type BenchmarkVerdictV3 } from './benchmark-win-rule-v3.js';

// Expected values are literals computed independently (Python, math.comb and the Wilson formula), never from this module.
const DIGEST = 'f'.repeat(64);
const M = 'claude-opus-5-5';
const tally = (errors: number, sampled = 80) => ({ sampled, supported: sampled - errors, partly: 0, contradicted: errors, notFound: 0 });
const alone = (awarded = 10) => ({ comprehension: { awarded, possible: 20 }, depth: { awarded: 5, possible: 10 }, tasks: { awarded: 2, possible: 5 }, notStated: 1, words: 1000 });
const asking = (correct: number, tokens: number, seconds: number, awarded = 15) => ({ comprehension: { awarded, possible: 20 }, depth: { awarded: 8, possible: 10 }, correct, tokens, seconds });
function record(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'polaris-benchmark-record/3', protocolSha256: DIGEST, subject: { repository: 'r', commit: 'c' }, run: 'run-a', pass: 0, opponent: 'equal-reach',
    models: { polaris: [M], opponent: [M], mayAsk: [M], sourceReader: [M], others: [M] },
    reportedCost: { polarisSeconds: 600, opponentSeconds: 240, polarisOperatorMinutes: 0, opponentOperatorMinutes: 0 },
    artifactAlone: { polaris: alone(), opponent: alone() },
    claims: { polaris: tally(0), opponent: tally(0) },
    cost: { polarisTokens: 1000, opponentTokens: 200 },
    withAsking: { polaris: asking(20, 1000, 100), sourceReader: asking(20, 2000, 200) },
    ...overrides,
  };
}
const score = (overrides: Record<string, unknown> = {}) => {
  const result = scoreBenchmarkV3(record(overrides), DIGEST);
  if (!result.ok) throw new Error(result.refusals.join('; '));
  return result.verdict;
};

describe('benchmark win rule v3', () => {
  it('computes the one-sided Newcombe upper bound', () => {
    expect(newcombeUpper(0, 40, 0, 40)).toBeCloseTo(0.063353, 5);
    expect(newcombeUpper(0, 80, 0, 80)).toBeCloseTo(0.032713, 5);
    expect(newcombeUpper(1, 80, 0, 80)).toBeCloseTo(0.054102, 5);
    expect(newcombeUpper(2, 80, 2, 80)).toBeCloseTo(0.050602, 5);
    expect(newcombeUpper(8, 80, 1, 80)).toBeCloseTo(0.157081, 5);
  });

  it('passes truth only within the margin, and loses it only at Fisher p <= 0.05', () => {
    expect(score().terms.truth.outcome).toBe('pass');
    expect(score({ claims: { polaris: tally(1), opponent: tally(0) } }).terms.truth.outcome).toBe('unresolved');
    expect(score({ claims: { polaris: tally(2), opponent: tally(2) } }).terms.truth.outcome).toBe('unresolved');
    expect(score({ claims: { polaris: tally(4), opponent: tally(0) } }).terms.truth.outcome).toBe('unresolved'); // Fisher 0.0601
    expect(score({ claims: { polaris: tally(5), opponent: tally(0) } }).terms.truth.outcome).toBe('loss'); // Fisher 0.0293
    expect(score({ claims: { polaris: tally(8), opponent: tally(1) } }).terms.truth.why).toContain('0.0169');
    expect(score({ claims: { polaris: tally(0, 79), opponent: tally(0) } }).terms.truth.outcome).toBe('unresolved');
    expect(score({ claims: { polaris: tally(0), opponent: tally(0, 79) } }).terms.truth.outcome).toBe('unresolved');
    expect(score({ claims: { polaris: null, opponent: tally(0) } }).terms.truth.outcome).toBe('unknown');
  });

  it('reports the claim count the observed rates would need', () => {
    expect(claimsForMargin(0, 0)).toBe(80);
    expect(claimsForMargin(0.025, 0)).toBe(206);
    expect(claimsForMargin(0.1, 0)).toBeNull();
    expect(claimsForMargin(null, 0)).toBeNull();
  });

  it('leaves answer economy unresolved when neither reader is correct', () => {
    expect(score({ withAsking: { polaris: asking(0, 10, 10), sourceReader: asking(0, 10, 10) } }).terms['answer-economy'].outcome).toBe('unresolved');
    expect(score({ withAsking: { polaris: asking(0, 10, 10), sourceReader: asking(1, 10, 10) } }).terms['answer-economy'].outcome).toBe('loss');
    expect(score({ withAsking: { polaris: asking(1, 10, 10), sourceReader: asking(0, 10, 10) } }).terms['answer-economy'].outcome).toBe('pass');
    expect(score({ withAsking: { polaris: asking(20, 1000, 300), sourceReader: asking(20, 2000, 200) } }).terms['answer-economy'].outcome).toBe('loss');
    expect(score({ withAsking: { polaris: asking(20, 1000, 100), sourceReader: { ...asking(20, 2000, 200), tokens: null } } }).terms['answer-economy'].outcome).toBe('unknown');
    expect(score({ withAsking: { polaris: asking(20, 0, 100), sourceReader: asking(20, 2000, 200) } }).terms['answer-economy'].outcome).toBe('unknown');
    expect(score({ withAsking: { polaris: asking(20, 1000, 0), sourceReader: asking(20, 2000, 200) } }).terms['answer-economy'].outcome).toBe('unknown');
    expect(score({ withAsking: { polaris: asking(20, 1000, 100), sourceReader: asking(20, 0, 200) } }).terms['answer-economy'].outcome).toBe('unknown');
  });

  it('treats a zero token total as no measurement', () => {
    expect(score({ cost: { polarisTokens: 1000, opponentTokens: 0 } }).terms.cost.outcome).toBe('unknown');
    expect(score({ cost: { polarisTokens: 0, opponentTokens: 100 } }).terms.cost.outcome).toBe('unknown');
    expect(score({ cost: { polarisTokens: 2000, opponentTokens: 200 } }).terms.cost.outcome).toBe('pass');
    expect(score({ cost: { polarisTokens: 2001, opponentTokens: 200 } }).terms.cost.outcome).toBe('loss');
  });

  it('wins only when every term passes, and names every loss', () => {
    expect(score().verdict).toBe('win');
    const lost = score({ cost: { polarisTokens: 9999, opponentTokens: 1 }, claims: { polaris: tally(5), opponent: tally(0) } });
    expect(lost.verdict).toBe('loss');
    expect(lost.lost).toEqual(['truth', 'cost']);
    expect(score({ withAsking: null }).verdict).toBe('unresolved');
  });

  it('refuses a record whose sessions are not all the protocol model, or a side that ran with no model', () => {
    const models = (overrides: Record<string, unknown>) => ({ polaris: [M], opponent: [M], mayAsk: [M], sourceReader: [M], others: [M], ...overrides });
    expect(recordRefusalsV3(record({ models: models({ opponent: ['claude-sonnet-5-5'] }) }), DIGEST).join()).toContain('must use claude-opus-5-5');
    expect(recordRefusalsV3(record({ models: models({ others: [M, 'claude-haiku-5-5'] }) }), DIGEST).join()).toContain('$.models.others');
    expect(recordRefusalsV3(record({ models: models({ polaris: [] }) }), DIGEST).join()).toContain('$.models.polaris: at least one model');
    expect(recordRefusalsV3(record({ models: models({ mayAsk: [] }) }), DIGEST).join()).toContain('$.models.mayAsk: at least one model');
    expect(recordRefusalsV3(record({ models: models({ mayAsk: [], sourceReader: [] }), withAsking: null }), DIGEST)).toEqual([]);
    expect(recordRefusalsV3(record({ models: models({ others: [] }) }), DIGEST).join()).toContain('$.models.others: at least one model');
    expect(recordRefusalsV3(record(), DIGEST)).toEqual([]);
    expect(recordRefusalsV3(record({ protocolSha256: 'e'.repeat(64) }), DIGEST).join()).toContain('frozen digest');
    expect(recordRefusalsV3(record({ format: 'polaris-benchmark-record/2' }), DIGEST).join()).toContain('polaris-benchmark-record/3');
    expect(recordRefusalsV3(record({ run: '' }), DIGEST).join()).toContain('$.run');
    expect(recordRefusalsV3(record({ claims: { polaris: tally(0, 81), opponent: tally(0) } }), DIGEST).join()).toContain('at most 80');
    expect(recordRefusalsV3(record({ reportedCost: { polarisSeconds: -1, opponentSeconds: 1, polarisOperatorMinutes: 0, opponentOperatorMinutes: null } }), DIGEST).join()).toContain('$.reportedCost');
  });

  it('takes the weaker of at least two runs', () => {
    const won = { ...score(), run: 'run-a' } as BenchmarkVerdictV3;
    const lostRun = { ...score({ run: 'run-b', claims: { polaris: tally(5), opponent: tally(0) } }) } as BenchmarkVerdictV3;
    expect(subjectVerdict([won]).ok).toBe(false);
    const result = subjectVerdict([won, lostRun]);
    expect(result.ok && result.weaker).toBe('run-b');
    const lower = { ...score({ run: 'run-c', artifactAlone: { polaris: alone(4), opponent: alone() } }) } as BenchmarkVerdictV3;
    const byShare = subjectVerdict([won, lower]);
    expect(byShare.ok && byShare.weaker).toBe('run-c');
    // The run with more errors has the later id, so only the error-rate step can choose it.
    const lessErrors = { ...score({ run: 'run-f', claims: { polaris: tally(0), opponent: tally(1) } }) } as BenchmarkVerdictV3;
    const moreErrors = { ...score({ run: 'run-g', claims: { polaris: tally(1), opponent: tally(1) } }) } as BenchmarkVerdictV3;
    expect(moreErrors.verdict).toBe(lessErrors.verdict);
    const byErrors = subjectVerdict([lessErrors, moreErrors]);
    expect(byErrors.ok && byErrors.weaker).toBe('run-g');
    const tie = subjectVerdict([{ ...won, run: 'run-d' }, won]);
    expect(tie.ok && tie.weaker).toBe('run-a');
    expect(tie.ok && tie.runs).toEqual(['run-a', 'run-d']);
    expect(subjectVerdict([won, { ...won }]).ok).toBe(false);
    expect(subjectVerdict([won, { ...won, run: 'run-e', opponent: 'full-reach' }]).ok).toBe(false);
  });
});
