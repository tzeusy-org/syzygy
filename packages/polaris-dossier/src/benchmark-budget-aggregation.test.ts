import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '@syzygy/support';
import { describe, expect, it } from 'vitest';
import {
  AGGREGATION_RULE,
  BUDGET_AGGREGATION_FORMAT,
  BUDGET_AGGREGATION_FREEZE_FORMAT,
  BUDGET_MATCHED_ARM,
  BUDGET_MATCHED_RECORD_FORMAT,
  CORPUS_AGGREGATION_VERDICT_FORMAT,
  PUBLIC_ONLY_OPPONENTS,
  admitBudgetMatchedTurn,
  budgetMatchedRecordRefusals,
  canDispatchNextTurn,
  createBudgetMatchedTracker,
  deriveBudgetFromSessionUsage,
  evaluateCorpusPass,
  meetsExactShare,
  scoreCorpusAggregation,
  validateBudgetMatchedRecord,
  type BudgetMatchedArmRecord,
} from './benchmark-budget-aggregation.js';
import {
  FULL_REACH_ARM,
  FULL_REACH_MANIFEST_FORMAT,
  fullReachTreeDigest,
  type FullReachManifest,
} from './benchmark-full-reach.js';
import { type Opponent } from './benchmark-win-rule.js';
import {
  BENCHMARK_RECORD_FORMAT_V4,
  PROTOCOL_MODEL,
  scoreBenchmarkV4,
  type BenchmarkVerdictV4,
} from './benchmark-win-rule-v4.js';
import { corpusSeal, type Corpus, type CorpusEntry } from './corpus.js';
import { DOSSIER_POLICY_PATH } from './policy-snapshot.js';
import { SESSION_USAGE_FORMAT } from './session-usage.js';

// Tier: unit (unlisted in vitest.tiers.ts). Reads only tracked repository files named literally below and starts no process.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FREEZE_PATH = 'docs/evidence/syzygy-5dhm-113/budget-aggregation-freeze-v1.json';
const ADDENDUM_PATH = 'docs/polaris-generation/BENCHMARK-BUDGET-AND-AGGREGATION-v1.md';
const MODULE_PATH = 'packages/polaris-dossier/src/benchmark-budget-aggregation.ts';
const PARENT_FREEZE_PATH = 'docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json';
const PARENT_PROTOCOL_PATH = 'docs/polaris-generation/BENCHMARK-v4.md';
const CORPUS_PATH = 'docs/polaris-generation/dossier-corpus-v2.json';

const CORPUS_V2 = JSON.parse(fs.readFileSync(path.join(ROOT, CORPUS_PATH), 'utf8')) as Corpus;
const POLICY_BYTES = fs.readFileSync(path.join(ROOT, DOSSIER_POLICY_PATH));
const PROTOCOL_SHA = sha256(fs.readFileSync(path.join(ROOT, PARENT_PROTOCOL_PATH)));
const PUBLIC_ENTRIES = CORPUS_V2.entries.filter((entry) => entry.visibility === 'public');

function makeSessionUsage(tokensTotal = 1_000_000, spanMs = 600_000) {
  const input = Math.floor(tokensTotal / 10);
  const output = Math.floor(tokensTotal / 20);
  const cacheCreation = Math.floor(tokensTotal / 20);
  const cacheRead = tokensTotal - input - output - cacheCreation;
  return {
    format: SESSION_USAGE_FORMAT,
    label: 'Inferred',
    total: {
      responses: { state: 'counted', value: 40 },
      tokens: {
        input: { state: 'counted', value: input },
        output: { state: 'counted', value: output },
        cacheCreation: { state: 'counted', value: cacheCreation },
        cacheRead: { state: 'counted', value: cacheRead },
        total: { state: 'counted', value: tokensTotal },
      },
      spanMs: { state: 'measured', ms: spanMs },
      model: { state: 'all-on-declared-model' },
    },
  };
}

function makeFullReachManifest(entry: CorpusEntry = PUBLIC_ENTRIES[1]!): FullReachManifest {
  const secretDigest = sha256('config/secret.env');
  const retained = [{ path: 'README.md', sha256: sha256('# readme\n') }];
  return {
    format: FULL_REACH_MANIFEST_FORMAT,
    arm: FULL_REACH_ARM,
    subject: {
      corpusId: entry.id,
      repository: entry.repository,
      visibility: 'public',
      commit: entry.commit,
    },
    corpus: {
      format: CORPUS_V2.format,
      version: CORPUS_V2.version,
      sealSha256: CORPUS_V2.seal.sha256,
    },
    policy: {
      path: DOSSIER_POLICY_PATH,
      policyId: 'polaris-butlers-project-shape-secrets',
      policyVersion: 'dossier-declared-source/3.0.0',
      sha256: sha256(POLICY_BYTES),
      detectorCounts: { policy: 10, scope: 4, configuration: 5, total: 19 },
    },
    counts: {
      filesInCommit: 2,
      filesRetained: 1,
      retainedBytes: 9,
      filesOmitted: 1,
      omittedByReason: {
        'secret-detector-match': 1,
        'not-utf8-or-binary': 0,
        'not-a-regular-file': 0,
      },
    },
    omittedSecretPathDigests: [secretDigest],
    treeDigest: fullReachTreeDigest(retained),
    outGitMetadataOmitted: true,
  };
}

function makeBudgetMatchedRecord(entry: CorpusEntry = PUBLIC_ENTRIES[1]!): BudgetMatchedArmRecord {
  return {
    format: BUDGET_MATCHED_RECORD_FORMAT,
    arm: BUDGET_MATCHED_ARM,
    subject: { repository: entry.repository, commit: entry.commit },
    dossierRun: 'run-dossier-01',
    dossierSessionUsage: makeSessionUsage(1_000_000, 600_000),
    budgetCeiling: {
      maxTokens: 1_000_000,
      maxWallMs: 600_000,
      label: 'Inferred',
      basis: 'dossier-session-usage',
    },
    fullReachManifest: makeFullReachManifest(entry),
    turns: [
      { turnIndex: 0, kind: 'initial', tokens: 400_000, wallMs: 250_000 },
      { turnIndex: 1, kind: 'follow-up', tokens: 350_000, wallMs: 200_000 },
      { turnIndex: 2, kind: 'follow-up', tokens: 250_000, wallMs: 150_000 },
    ],
    totals: { tokens: 1_000_000, wallMs: 600_000 },
  };
}

type VerdictKind = 'win' | 'cost-loss' | 'truth-loss' | 'economy-unresolved' | 'truth-unresolved';

function makeVerdict(
  entry: CorpusEntry,
  run: string,
  opponent: Opponent = BUDGET_MATCHED_ARM,
  kind: VerdictKind = 'win',
  comprehensionAwarded = 10,
): BenchmarkVerdictV4 {
  const passTally = { sampled: 80, supported: 80, partly: 0, contradicted: 0, notFound: 0, derivedShown: 0 };
  const truthLossTally = { sampled: 80, supported: 60, partly: 0, contradicted: 20, notFound: 0, derivedShown: 0 };
  const truthOpenTally = { sampled: 40, supported: 40, partly: 0, contradicted: 0, notFound: 0, derivedShown: 0 };
  const share = { awarded: comprehensionAwarded, possible: 10 };
  const fullShare = { awarded: 10, possible: 10 };
  const alone = { comprehension: share, depth: fullShare, tasks: fullShare, notStated: 0, words: 500 };
  const asking = { comprehension: fullShare, depth: fullShare, correct: 10, tokens: 1000, seconds: 60 };
  const zeroCorrectAsking = { comprehension: fullShare, depth: fullShare, correct: 0, tokens: 1000, seconds: 60 };

  const scored = scoreBenchmarkV4({
    format: BENCHMARK_RECORD_FORMAT_V4,
    protocolSha256: PROTOCOL_SHA,
    subject: { repository: entry.repository, commit: entry.commit },
    run,
    pass: 1,
    opponent,
    models: {
      polaris: [PROTOCOL_MODEL],
      opponent: [PROTOCOL_MODEL],
      mayAsk: [PROTOCOL_MODEL],
      sourceReader: [PROTOCOL_MODEL],
      others: [PROTOCOL_MODEL],
    },
    artifactAlone: { polaris: alone, opponent: alone },
    claims: {
      polaris: kind === 'truth-loss' ? truthLossTally : kind === 'truth-unresolved' ? truthOpenTally : passTally,
      opponent: passTally,
    },
    cost: {
      polarisTokens: kind === 'cost-loss' ? 50_000 : 5_000,
      opponentTokens: 2_000,
    },
    reportedCost: { polarisSeconds: 120, opponentSeconds: 60, polarisOperatorMinutes: 0, opponentOperatorMinutes: 0 },
    withAsking: kind === 'economy-unresolved'
      ? { polaris: zeroCorrectAsking, sourceReader: zeroCorrectAsking }
      : { polaris: asking, sourceReader: asking },
  }, PROTOCOL_SHA);
  if (!scored.ok) throw new Error(`fixture record refused: ${scored.refusals.join('; ')}`);
  return scored.verdict;
}

function buildPublicPassVerdicts(
  opponent: Opponent,
  kindFor: (entry: CorpusEntry, runIndex: number) => VerdictKind | null,
): BenchmarkVerdictV4[] {
  const out: BenchmarkVerdictV4[] = [];
  for (const entry of PUBLIC_ENTRIES) {
    for (const runIndex of [1, 2]) {
      const kind = kindFor(entry, runIndex);
      if (kind !== null) out.push(makeVerdict(entry, `${entry.id}-r${runIndex}`, opponent, kind));
    }
  }
  return out;
}

describe('benchmark budget-matched plain arm (R1 S8)', () => {
  it('deepFreezes rule constants and opponent lists', () => {
    expect(Object.isFrozen(AGGREGATION_RULE)).toBe(true);
    expect(Object.isFrozen(AGGREGATION_RULE.requiredShapeWinShare)).toBe(true);
    expect(Object.isFrozen(PUBLIC_ONLY_OPPONENTS)).toBe(true);
    expect(AGGREGATION_RULE.minRunsPerRepository).toBe(2);
    expect(AGGREGATION_RULE.minRepositories).toBe(2);
    expect(AGGREGATION_RULE.minDistinctShapes).toBe(2);
    expect(AGGREGATION_RULE.requiredShapeWinShare).toEqual({ numerator: 2, denominator: 3 });
    expect(AGGREGATION_RULE.singleRepositoryClaimAllowed).toBe(false);
    expect(AGGREGATION_RULE.allowTruthLoss).toBe(false);
  });

  it('derives the exact ceiling from valid dossier sessionUsage and fails closed on Unknown or invalid usage (VIS-2)', () => {
    const ok = deriveBudgetFromSessionUsage(makeSessionUsage(1_250_000, 900_000));
    expect(ok).toEqual({
      ok: true,
      ceiling: {
        maxTokens: 1_250_000,
        maxWallMs: 900_000,
        label: 'Inferred',
        basis: 'dossier-session-usage',
      },
    });
    if (ok.ok) expect(Object.isFrozen(ok.ceiling)).toBe(true);

    // Top-level Unknown
    const unknownTop = deriveBudgetFromSessionUsage({
      format: SESSION_USAGE_FORMAT,
      label: 'Unknown',
      why: 'operator-started',
    });
    expect(unknownTop.ok).toBe(false);
    if (!unknownTop.ok) {
      expect(unknownTop.status).toBe('unknown');
      expect(unknownTop.why).toContain('operator-started');
    }

    // Unknown tokens or spanMs
    const unknownTokens = makeSessionUsage();
    (unknownTokens.total.tokens as Record<string, unknown>)['total'] = { state: 'unknown', why: 'session-unknown' };
    expect(deriveBudgetFromSessionUsage(unknownTokens).ok).toBe(false);

    const unknownSpan = makeSessionUsage();
    (unknownSpan.total as Record<string, unknown>)['spanMs'] = { state: 'unknown', why: 'no-instant' };
    expect(deriveBudgetFromSessionUsage(unknownSpan).ok).toBe(false);

    // Zero, negative, NaN, Infinity, non-integer, unsafe integer
    for (const bad of [0, -100, Number.NaN, Number.POSITIVE_INFINITY, 12.5, Number.MAX_SAFE_INTEGER + 1]) {
      const badTok = makeSessionUsage();
      (badTok.total.tokens as Record<string, unknown>)['total'] = { state: 'counted', value: bad };
      expect(deriveBudgetFromSessionUsage(badTok).ok).toBe(false);

      const badSpan = makeSessionUsage();
      (badSpan.total as Record<string, unknown>)['spanMs'] = { state: 'measured', ms: bad };
      expect(deriveBudgetFromSessionUsage(badSpan).ok).toBe(false);
    }

    // Component token sum disagrees with total (forged total)
    const mismatched = makeSessionUsage(1_000_000, 600_000);
    mismatched.total.tokens.input.value = 999_999;
    expect(deriveBudgetFromSessionUsage(mismatched).ok).toBe(false);

    // Component field Unknown
    const unknownComp = makeSessionUsage(1_000_000, 600_000);
    (unknownComp.total.tokens as Record<string, unknown>)['cacheRead'] = { state: 'unknown', why: 'field-unreadable' };
    expect(deriveBudgetFromSessionUsage(unknownComp).ok).toBe(false);
  });

  it('enforces turn-by-turn and cumulative token and wall-time limits without overrun', () => {
    const derived = deriveBudgetFromSessionUsage(makeSessionUsage(1_000, 500));
    expect(derived.ok).toBe(true);
    if (!derived.ok) return;

    const init = createBudgetMatchedTracker(derived.ceiling);
    expect(init.ok).toBe(true);
    if (!init.ok) return;

    // Initial prompt allowed
    const d0 = canDispatchNextTurn(init.state, { tokens: 600, wallMs: 300 });
    expect(d0).toEqual({
      allow: true,
      nextTurnIndex: 0,
      nextKind: 'initial',
      remainingTokens: 1_000,
      remainingWallMs: 500,
    });

    // Projected overrun refused before dispatch
    expect(canDispatchNextTurn(init.state, { tokens: 1_001, wallMs: 100 }).allow).toBe(false);
    expect(canDispatchNextTurn(init.state, { tokens: 100, wallMs: 501 }).allow).toBe(false);

    const t0 = admitBudgetMatchedTurn(init.state, { turnIndex: 0, kind: 'initial', tokens: 600, wallMs: 300 });
    expect(t0.ok).toBe(true);
    if (!t0.ok) return;

    // Follow-up exceeding token ceiling refused
    const overTok = admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 401, wallMs: 100 });
    expect(overTok.ok).toBe(false);

    // Follow-up exceeding wall-time ceiling refused
    const overWall = admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 100, wallMs: 201 });
    expect(overWall.ok).toBe(false);

    // Forged / non-positive / NaN / wrong-order / wrong-kind turns refused
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 0, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: -5, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: Number.NaN, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'initial', tokens: 100, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 2, kind: 'follow-up', tokens: 100, wallMs: 10 }).ok).toBe(false);

    // Exact ceiling match is admitted, and then any further dispatch is refused
    const t1 = admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 400, wallMs: 200 });
    expect(t1.ok).toBe(true);
    if (!t1.ok) return;
    expect(t1.state.remainingTokens).toBe(0);
    expect(t1.state.remainingWallMs).toBe(0);
    expect(canDispatchNextTurn(t1.state).allow).toBe(false);
  });

  it('validates complete budget-matched records and refuses non-public, mixed-arm, or over-budget records', () => {
    const good = makeBudgetMatchedRecord();
    const res = validateBudgetMatchedRecord(good, { corpus: CORPUS_V2 });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.totals).toEqual({ tokens: 1_000_000, wallMs: 600_000, turns: 3 });
    }

    // Wrong arm (conflating with full-reach or equal-reach) refused
    expect(budgetMatchedRecordRefusals({ ...good, arm: 'full-reach' }, { corpus: CORPUS_V2 }).join('\n')).toContain('budget-matched');
    expect(budgetMatchedRecordRefusals({ ...good, arm: 'equal-reach' }, { corpus: CORPUS_V2 }).join('\n')).toContain('budget-matched');

    // Synthetic corpus entry C14 refused
    const syntheticEntry = CORPUS_V2.entries.find((e) => e.id === 'C14')!;
    const syntheticRec = { ...good, subject: { repository: syntheticEntry.repository, commit: syntheticEntry.commit } };
    expect(budgetMatchedRecordRefusals(syntheticRec, { corpus: CORPUS_V2 }).join('\n')).toContain('public corpus repositories only');

    // Missing fullReachManifest refused
    expect(budgetMatchedRecordRefusals({ ...good, fullReachManifest: null }, { corpus: CORPUS_V2 }).join('\n')).toContain('fullReachManifest');

    // Over-budget turn refused
    const overBudget = {
      ...good,
      turns: [
        { turnIndex: 0, kind: 'initial', tokens: 600_000, wallMs: 300_000 },
        { turnIndex: 1, kind: 'follow-up', tokens: 400_001, wallMs: 200_000 },
      ],
      totals: { tokens: 1_000_001, wallMs: 500_000 },
    };
    expect(budgetMatchedRecordRefusals(overBudget, { corpus: CORPUS_V2 }).join('\n')).toContain('exceeds token ceiling');

    // Forged totals refused
    const forgedTotals = { ...good, totals: { tokens: 500_000, wallMs: 600_000 } };
    expect(budgetMatchedRecordRefusals(forgedTotals, { corpus: CORPUS_V2 }).join('\n')).toContain('totals.tokens');
  });
});

describe('benchmark corpus aggregation rule (R1 S8)', () => {
  it('uses exact BigInt rational cross-multiplication with zero float drift', () => {
    expect(meetsExactShare(2, 3)).toBe(true);
    expect(meetsExactShare(1, 3)).toBe(false);
    expect(meetsExactShare(8, 13)).toBe(false);
    expect(meetsExactShare(9, 13)).toBe(true);
    expect(meetsExactShare(66, 99)).toBe(true);
    expect(meetsExactShare(65, 99)).toBe(false);
    expect(() => meetsExactShare(-1, 3)).toThrow(RangeError);
    expect(() => meetsExactShare(4, 3)).toThrow(RangeError);
    expect(() => meetsExactShare(1, 0)).toThrow(RangeError);
  });

  it('scores the 13-shape public corpus of dossier-corpus-v2.json deterministically', () => {
    expect(PUBLIC_ENTRIES).toHaveLength(13);

    // 9/13 shapes won, 4/13 lost on cost (zero truth losses), >=2 runs each -> win
    const nineWins = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry) => (
        ['C10', 'C11', 'C12', 'C13'].includes(entry.id) ? 'cost-loss' : 'win'
      )),
    });
    expect(nineWins.ok).toBe(true);
    if (!nineWins.ok) return;
    expect(nineWins.aggregation.format).toBe(CORPUS_AGGREGATION_VERDICT_FORMAT);
    expect(nineWins.aggregation.verdict).toBe('win');
    expect(nineWins.aggregation.counts.totalShapes).toBe(13);
    expect(nineWins.aggregation.counts.shapesWon).toBe(9);
    expect(nineWins.aggregation.counts.shapesLost).toBe(4);
    expect(nineWins.aggregation.threshold.meetsRequiredShare).toBe(true);

    // 8/13 shapes won, 5/13 lost -> loss (24 < 26)
    const eightWins = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry) => (
        ['C09', 'C10', 'C11', 'C12', 'C13'].includes(entry.id) ? 'cost-loss' : 'win'
      )),
    });
    expect(eightWins.ok).toBe(true);
    if (eightWins.ok) {
      expect(eightWins.aggregation.verdict).toBe('loss');
      expect(eightWins.aggregation.counts.shapesWon).toBe(8);
      expect(eightWins.aggregation.threshold.meetsRequiredShare).toBe(false);
      expect(eightWins.aggregation.threshold.requiredShareStillReachable).toBe(false);
    }

    // 12/13 shapes won, 1 repo loses on truth -> loss (zero truth losses permitted)
    const oneTruthLoss = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry, runIdx) => (
        entry.id === 'C01' && runIdx === 2 ? 'truth-loss' : 'win'
      )),
    });
    expect(oneTruthLoss.ok).toBe(true);
    if (oneTruthLoss.ok) {
      expect(oneTruthLoss.aggregation.verdict).toBe('loss');
      expect(oneTruthLoss.aggregation.truthLossRepositories).toEqual(['C01']);
    }

    // 9/13 shapes won, 4 repos missing (0 runs) -> unresolved (VIS-2: missing repos never silently counted)
    const fourMissing = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry) => (
        ['C10', 'C11', 'C12', 'C13'].includes(entry.id) ? null : 'win'
      )),
    });
    expect(fourMissing.ok).toBe(true);
    if (fourMissing.ok) {
      expect(fourMissing.aggregation.verdict).toBe('unresolved');
      expect(fourMissing.aggregation.missingOrUnderRunRepositories).toEqual(['C10', 'C11', 'C12', 'C13']);
    }

    // 9/13 shapes won, 4 repos have only 1 run -> unresolved (single run is one draw)
    const fourSingleRun = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry, runIdx) => (
        ['C10', 'C11', 'C12', 'C13'].includes(entry.id) && runIdx === 2 ? null : 'win'
      )),
    });
    expect(fourSingleRun.ok).toBe(true);
    if (fourSingleRun.ok) {
      expect(fourSingleRun.aggregation.verdict).toBe('unresolved');
      expect(fourSingleRun.aggregation.missingOrUnderRunRepositories).toEqual(['C10', 'C11', 'C12', 'C13']);
    }

    // 9/13 won, 3 lost (non-truth), 1 unresolved on truth -> unresolved
    const openTruth = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry) => (
        entry.id === 'C13' ? 'truth-unresolved' : ['C10', 'C11', 'C12'].includes(entry.id) ? 'cost-loss' : 'win'
      )),
    });
    expect(openTruth.ok).toBe(true);
    if (openTruth.ok) {
      expect(openTruth.aggregation.verdict).toBe('unresolved');
      expect(openTruth.aggregation.truthOpenRepositories).toEqual(['C13']);
    }

    // 9/13 won, 3 lost (non-truth), 1 unresolved on economy (truth passes) -> win
    const openEconomy = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry) => (
        entry.id === 'C13' ? 'economy-unresolved' : ['C10', 'C11', 'C12'].includes(entry.id) ? 'cost-loss' : 'win'
      )),
    });
    expect(openEconomy.ok).toBe(true);
    if (openEconomy.ok) {
      expect(openEconomy.aggregation.verdict).toBe('win');
    }
  });

  it('applies the weaker-run rule per repository and groups multiple repositories by shape', () => {
    // 1 win + 1 cost-loss on C01 -> C01 is loss; 1 win + 1 economy-unresolved on C02 -> C02 is unresolved
    const subset = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: 'equal-reach',
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02', 'C03'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', 'equal-reach', 'win', 10),
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r2', 'equal-reach', 'cost-loss', 10),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r1', 'equal-reach', 'win', 10),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r2', 'equal-reach', 'economy-unresolved', 10),
        makeVerdict(PUBLIC_ENTRIES[2]!, 'r1', 'equal-reach', 'win', 9),
        makeVerdict(PUBLIC_ENTRIES[2]!, 'r2', 'equal-reach', 'win', 7),
      ],
    });
    expect(subset.ok).toBe(true);
    if (!subset.ok) return;
    expect(subset.aggregation.repositories.map((r) => [r.corpusId, r.outcome, r.weakerRun])).toEqual([
      ['C01', 'loss', 'r2'],
      ['C02', 'unresolved', 'r2'],
      ['C03', 'win', 'r2'],
    ]);
    // 1 won, 1 unresolved, 1 lost -> 2/3 still reachable if C02 wins -> unresolved
    expect(subset.aggregation.verdict).toBe('unresolved');
    expect(subset.aggregation.threshold.requiredShareStillReachable).toBe(true);

    // Exact 2/3 shape-share boundary on a 3-shape declared subset: C01 loses (weaker run), C02 and C03 win -> 2/3 -> win.
    const exactTwoThirds = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: 'full-reach',
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02', 'C03'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', 'full-reach', 'cost-loss'),
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r2', 'full-reach', 'win'),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r1', 'full-reach', 'win'),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r2', 'full-reach', 'win'),
        makeVerdict(PUBLIC_ENTRIES[2]!, 'r1', 'full-reach', 'win'),
        makeVerdict(PUBLIC_ENTRIES[2]!, 'r2', 'full-reach', 'win'),
      ],
    });
    expect(exactTwoThirds.ok).toBe(true);
    if (!exactTwoThirds.ok) return;
    expect(exactTwoThirds.aggregation.counts.totalShapes).toBe(3);
    expect(exactTwoThirds.aggregation.counts.shapesWon).toBe(2);
    expect(exactTwoThirds.aggregation.counts.shapesLost).toBe(1);
    expect(exactTwoThirds.aggregation.verdict).toBe('win');
    expect(exactTwoThirds.aggregation.shapes.map((s) => s.shape)).toEqual(
      [PUBLIC_ENTRIES[0]!.shape, PUBLIC_ENTRIES[1]!.shape, PUBLIC_ENTRIES[2]!.shape].sort(),
    );

    // Tampered corpus seal refused.
    const tamperedCorpus: Corpus = { ...CORPUS_V2, seal: { ...CORPUS_V2.seal, sha256: '0'.repeat(64) } };
    const tamperedRes = evaluateCorpusPass({
      corpus: tamperedCorpus,
      opponent: 'full-reach',
      protocolSha256: PROTOCOL_SHA,
      verdicts: [],
    });
    expect(tamperedRes.ok).toBe(false);
    if (!tamperedRes.ok) expect(tamperedRes.refusals.join('\n')).toContain('seal.sha256');
    expect(corpusSeal(CORPUS_V2)).toBe(CORPUS_V2.seal.sha256);
  });

  it('refuses single-repository passes, duplicate run IDs, mixed opponent arms, forged verdicts, and non-public budget-matched scopes', () => {
    // No single-repository claim
    const singleRepo = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', BUDGET_MATCHED_ARM, 'win'),
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r2', BUDGET_MATCHED_ARM, 'win'),
      ],
    });
    expect(singleRepo.ok).toBe(false);
    if (!singleRepo.ok) expect(singleRepo.refusals.join('\n')).toContain('no single-repository claim');

    // Duplicate run ID for the same repository
    const dupRun = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[0]!, 'same-run', BUDGET_MATCHED_ARM, 'win'),
        makeVerdict(PUBLIC_ENTRIES[0]!, 'same-run', BUDGET_MATCHED_ARM, 'win'),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r1', BUDGET_MATCHED_ARM, 'win'),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r2', BUDGET_MATCHED_ARM, 'win'),
      ],
    });
    expect(dupRun.ok).toBe(false);
    if (!dupRun.ok) expect(dupRun.refusals.join('\n')).toContain('duplicate run id');

    // Mixed opponent arms
    const mixedArms = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', BUDGET_MATCHED_ARM, 'win'),
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r2', 'full-reach', 'win'),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r1', BUDGET_MATCHED_ARM, 'win'),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r2', BUDGET_MATCHED_ARM, 'win'),
      ],
    });
    expect(mixedArms.ok).toBe(false);
    if (!mixedArms.ok) expect(mixedArms.refusals.join('\n')).toContain('mixed opponent arm');

    // Forged verdict (claims win despite cost loss)
    const realLoss = makeVerdict(PUBLIC_ENTRIES[0]!, 'r2', BUDGET_MATCHED_ARM, 'cost-loss');
    const forged: BenchmarkVerdictV4 = { ...realLoss, verdict: 'win', lost: [] };
    const forgedRes = scoreCorpusAggregation({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', BUDGET_MATCHED_ARM, 'win'),
        forged,
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r1', BUDGET_MATCHED_ARM, 'win'),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r2', BUDGET_MATCHED_ARM, 'win'),
      ],
    });
    expect(forgedRes.ok).toBe(false);
    if (!forgedRes.ok) expect(forgedRes.refusals.join('\n')).toContain('expected loss from terms');

    // full-corpus scope with budget-matched (includes synthetic C14) refused
    const fullScopeBudget = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: 'full-corpus',
      verdicts: [],
    });
    expect(fullScopeBudget.ok).toBe(false);
    if (!fullScopeBudget.ok) expect(fullScopeBudget.refusals.join('\n')).toContain('public corpus repositories only');

    // Unknown repository not in declared scope refused
    const unknownSubject = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[2]!, 'r1', BUDGET_MATCHED_ARM, 'win'),
      ],
    });
    expect(unknownSubject.ok).toBe(false);
    if (!unknownSubject.ok) expect(unknownSubject.refusals.join('\n')).toContain('not in the declared corpus pass scope');
  });

  it('pins the frozen SHA-256 digests of the budget-aggregation addendum, module, and parent v4 freeze', () => {
    const freeze = JSON.parse(fs.readFileSync(path.join(ROOT, FREEZE_PATH), 'utf8')) as {
      format: string;
      version: string;
      bead: string;
      moves: string;
      parentProtocol: {
        version: string;
        protocolPath: string;
        protocolSha256: string;
        freezePath: string;
        freezeSha256: string;
      };
      parts: { role: string; path: string; sha256: string }[];
    };

    expect(freeze.format).toBe(BUDGET_AGGREGATION_FREEZE_FORMAT);
    expect(freeze.version).toBe(BUDGET_AGGREGATION_FORMAT);
    expect(freeze.bead).toBe('syzygy-5dhm.113');
    expect(freeze.moves).toBe('syzygy-5dhm.1');

    // Verify parent protocol v4 and its freeze record remain intact.
    expect(freeze.parentProtocol.protocolPath).toBe(PARENT_PROTOCOL_PATH);
    expect(freeze.parentProtocol.freezePath).toBe(PARENT_FREEZE_PATH);
    expect(sha256(fs.readFileSync(path.join(ROOT, PARENT_PROTOCOL_PATH)))).toBe(freeze.parentProtocol.protocolSha256);
    expect(sha256(fs.readFileSync(path.join(ROOT, PARENT_FREEZE_PATH)))).toBe(freeze.parentProtocol.freezeSha256);

    // Verify every frozen part of the budget-and-aggregation addendum matches its committed SHA-256 digest.
    expect(freeze.parts.map((part) => part.path)).toEqual([ADDENDUM_PATH, MODULE_PATH]);
    const addendumPart = freeze.parts.find((part) => part.path === ADDENDUM_PATH);
    const modulePart = freeze.parts.find((part) => part.path === MODULE_PATH);
    expect(addendumPart).toBeDefined();
    expect(modulePart).toBeDefined();
    expect(sha256(fs.readFileSync(path.join(ROOT, ADDENDUM_PATH)))).toBe(addendumPart!.sha256);
    expect(sha256(fs.readFileSync(path.join(ROOT, MODULE_PATH)))).toBe(modulePart!.sha256);
  });
});
