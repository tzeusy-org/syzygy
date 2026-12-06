import { describe, expect, it } from 'vitest';
import { claimsForMargin, newcombeUpper, recordRefusalsV2, scoreBenchmarkV2, subjectVerdict, type BenchmarkVerdictV2 } from './benchmark-win-rule-v2.js';

// Expected values are literals computed independently (Python, math.comb and the Wilson formula), never from this module.
const DIGEST = 'f'.repeat(64);
const tally = (errors: number, sampled = 80) => ({ sampled, supported: sampled - errors, partly: 0, contradicted: errors, notFound: 0 });
const alone = (awarded = 10) => ({ comprehension: { awarded, possible: 20 }, depth: { awarded: 5, possible: 10 }, tasks: { awarded: 2, possible: 5 }, notStated: 1, words: 1000 });
const asking = (correct: number, tokens: number, seconds: number, awarded = 15) => ({ comprehension: { awarded, possible: 20 }, depth: { awarded: 8, possible: 10 }, correct, tokens, seconds });
function record(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'polaris-benchmark-record/2', protocolSha256: DIGEST, subject: { repository: 'r', commit: 'c' }, run: 'run-a', pass: 0, opponent: 'equal-reach',
    models: { polaris: ['m'], opponent: ['m'], mayAsk: ['m'], sourceReader: ['m'] },
    artifactAlone: { polaris: alone(), opponent: alone() },
    claims: { polaris: tally(0), opponent: tally(0) },
    cost: { polarisTokens: 1000, opponentTokens: 200 },
    withAsking: { polaris: asking(20, 1000, 100), sourceReader: asking(20, 2000, 200) },
    ...overrides,
  };
}
const score = (overrides: Record<string, unknown> = {}) => {
  const result = scoreBenchmarkV2(record(overrides), DIGEST);
  if (!result.ok) throw new Error(result.refusals.join('; '));
  return result.verdict;
};

describe('benchmark win rule v2', () => {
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

  it('refuses a record whose sessions name different models, or no model', () => {
    expect(recordRefusalsV2(record({ models: { polaris: ['m'], opponent: ['n'], mayAsk: [], sourceReader: [] } }), DIGEST).join()).toContain('same model');
    expect(recordRefusalsV2(record({ models: { polaris: [], opponent: ['m'], mayAsk: [], sourceReader: [] } }), DIGEST).join()).toContain('at least one model');
    expect(recordRefusalsV2(record({ models: { polaris: ['m'], opponent: ['m'], mayAsk: ['m'], sourceReader: ['m'] } }), DIGEST)).toEqual([]);
    expect(recordRefusalsV2(record({ protocolSha256: 'e'.repeat(64) }), DIGEST).join()).toContain('frozen digest');
    expect(recordRefusalsV2(record({ format: 'polaris-benchmark-record/1' }), DIGEST).join()).toContain('polaris-benchmark-record/2');
    expect(recordRefusalsV2(record({ run: '' }), DIGEST).join()).toContain('$.run');
  });

  it('takes the weaker of at least two runs', () => {
    const won = { ...score(), run: 'run-a' } as BenchmarkVerdictV2;
    const lostRun = { ...score({ run: 'run-b', claims: { polaris: tally(5), opponent: tally(0) } }) } as BenchmarkVerdictV2;
    expect(subjectVerdict([won]).ok).toBe(false);
    const result = subjectVerdict([won, lostRun]);
    expect(result.ok && result.weaker).toBe('run-b');
    const lower = { ...score({ run: 'run-c', artifactAlone: { polaris: alone(4), opponent: alone() } }) } as BenchmarkVerdictV2;
    const byShare = subjectVerdict([won, lower]);
    expect(byShare.ok && byShare.weaker).toBe('run-c');
    const moreErrors = { ...score({ run: 'run-f', claims: { polaris: tally(1), opponent: tally(1) } }) } as BenchmarkVerdictV2;
    const lessErrors = { ...score({ run: 'run-g', claims: { polaris: tally(0), opponent: tally(1) } }) } as BenchmarkVerdictV2;
    expect(moreErrors.verdict).toBe(lessErrors.verdict);
    const byErrors = subjectVerdict([lessErrors, moreErrors]);
    expect(byErrors.ok && byErrors.weaker).toBe('run-f');
    const tie = subjectVerdict([won, { ...won, run: 'run-d' }]);
    expect(tie.ok && tie.weaker).toBe('run-a');
    expect(subjectVerdict([won, { ...won }]).ok).toBe(false);
    expect(subjectVerdict([won, { ...won, run: 'run-e', opponent: 'full-reach' }]).ok).toBe(false);
  });
});
