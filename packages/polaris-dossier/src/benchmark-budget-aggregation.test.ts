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
  type BudgetMatchedTrackerState,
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

const PINNED_PARENT_PROTOCOL_SHA256 = '1b5d29ef3733a25f7091c7f07a06f9c09d4e8498d8f6503a359d9da97885693b';
const PINNED_PARENT_FREEZE_SHA256 = '0fb0a498ce51cb3686a8403b152fa1fd95220048e680bdf4e55becbcf6e63b34';
const PINNED_ADDENDUM_SHA256 = '7aa3b2c9927f633de6756ebab41ea14361cb22ee1966ddf9707af53b6982998a';
const PINNED_MODULE_SHA256 = '906c622b3e084ebb01e09e19cbfeac06eea2b1d6938b6a508151b44f5cca718d';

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
  options: {
    comprehensionAwarded?: number | null;
    polarisClaimErrors?: number;
    opponentClaimErrors?: number;
    claimsNull?: boolean;
    protocolSha256?: string;
    commitOverride?: string;
  } = {},
): BenchmarkVerdictV4 {
  const proto = options.protocolSha256 ?? PROTOCOL_SHA;
  const polErr = options.polarisClaimErrors ?? 0;
  const oppErr = options.opponentClaimErrors ?? 0;
  const passTally = { sampled: 80, supported: 80 - polErr, partly: 0, contradicted: polErr, notFound: 0, derivedShown: 0 };
  const oppPassTally = { sampled: 80, supported: 80 - oppErr, partly: 0, contradicted: oppErr, notFound: 0, derivedShown: 0 };
  const truthLossTally = { sampled: 80, supported: 60, partly: 0, contradicted: 20, notFound: 0, derivedShown: 0 };
  const truthOpenTally = { sampled: 40, supported: 40, partly: 0, contradicted: 0, notFound: 0, derivedShown: 0 };
  const compShare = options.comprehensionAwarded === null
    ? null
    : { awarded: options.comprehensionAwarded ?? 10, possible: 10 };
  const fullShare = { awarded: 10, possible: 10 };
  const alone = { comprehension: compShare, depth: fullShare, tasks: fullShare, notStated: 0, words: 500 };
  const asking = { comprehension: fullShare, depth: fullShare, correct: 10, tokens: 1000, seconds: 60 };
  const zeroCorrectAsking = { comprehension: fullShare, depth: fullShare, correct: 0, tokens: 1000, seconds: 60 };

  const scored = scoreBenchmarkV4({
    format: BENCHMARK_RECORD_FORMAT_V4,
    protocolSha256: proto,
    subject: { repository: entry.repository, commit: options.commitOverride ?? entry.commit },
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
    claims: options.claimsNull
      ? { polaris: null, opponent: oppPassTally }
      : {
        polaris: kind === 'truth-loss' ? truthLossTally : kind === 'truth-unresolved' ? truthOpenTally : passTally,
        opponent: oppPassTally,
      },
    cost: {
      polarisTokens: kind === 'cost-loss' ? 50_000 : 5_000,
      opponentTokens: 2_000,
    },
    reportedCost: { polarisSeconds: 120, opponentSeconds: 60, polarisOperatorMinutes: 0, opponentOperatorMinutes: 0 },
    withAsking: kind === 'economy-unresolved'
      ? { polaris: zeroCorrectAsking, sourceReader: zeroCorrectAsking }
      : { polaris: asking, sourceReader: asking },
  }, proto);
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

  it('derives the exact ceiling from valid dossier sessionUsage and fails closed on Unknown, omitted fields, extra keys, or non-plain objects (VIS-2)', () => {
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

    // Omitted component token field MUST fail closed (Finding 1)
    for (const omitted of ['input', 'output', 'cacheCreation', 'cacheRead'] as const) {
      const partial = makeSessionUsage(1_000_000, 600_000);
      delete (partial.total.tokens as Record<string, unknown>)[omitted];
      const res = deriveBudgetFromSessionUsage(partial);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.why).toContain(`${omitted} is missing`);
    }

    // Extra / typo keys on tokens, Count, Span, total, and sessionUsage MUST fail closed (Findings 1 & 4)
    const extraTokenKey = makeSessionUsage(1_000_000, 600_000);
    (extraTokenKey.total.tokens as Record<string, unknown>)['bonus'] = { state: 'counted', value: 0 };
    expect(deriveBudgetFromSessionUsage(extraTokenKey).ok).toBe(false);

    const extraCountKey = makeSessionUsage(1_000_000, 600_000);
    (extraCountKey.total.tokens.total as Record<string, unknown>)['extra'] = 1;
    expect(deriveBudgetFromSessionUsage(extraCountKey).ok).toBe(false);

    const extraSpanKey = makeSessionUsage(1_000_000, 600_000);
    (extraSpanKey.total.spanMs as Record<string, unknown>)['extra'] = 1;
    expect(deriveBudgetFromSessionUsage(extraSpanKey).ok).toBe(false);

    const extraTopKey = { ...makeSessionUsage(1_000_000, 600_000), unexpected: true };
    expect(deriveBudgetFromSessionUsage(extraTopKey).ok).toBe(false);

    // Non-plain / prototype-inherited sessionUsage rejected (Finding 4)
    const inheritedUsage = Object.create(makeSessionUsage(1_000_000, 600_000)) as unknown;
    expect(deriveBudgetFromSessionUsage(inheritedUsage).ok).toBe(false);
    expect(deriveBudgetFromSessionUsage(new Map()).ok).toBe(false);
  });

  it('enforces turn-by-turn, cumulative, typo-key, and forged-tracker-state invariants without overrun', () => {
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

    // Typo / extra keys or non-plain objects in projected refused (Finding 4)
    const typoProjected = canDispatchNextTurn(init.state, { token: 999_999 } as unknown as { tokens?: number });
    expect(typoProjected.allow).toBe(false);
    if (!typoProjected.allow) expect(typoProjected.why).toContain('unexpected key(s): token');

    const inheritedProjected = Object.create({ tokens: 100 }) as { tokens?: number };
    expect(canDispatchNextTurn(init.state, inheritedProjected).allow).toBe(false);

    const t0 = admitBudgetMatchedTurn(init.state, { turnIndex: 0, kind: 'initial', tokens: 600, wallMs: 300 });
    expect(t0.ok).toBe(true);
    if (!t0.ok) return;

    // Follow-up exceeding token or wall-time ceiling refused
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 401, wallMs: 100 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 100, wallMs: 201 }).ok).toBe(false);

    // Forged / non-positive / NaN / wrong-order / wrong-kind / extra-key turns refused
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 0, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: -5, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: Number.NaN, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'initial', tokens: 100, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 2, kind: 'follow-up', tokens: 100, wallMs: 10 }).ok).toBe(false);
    expect(admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 100, wallMs: 10, extra: 1 }).ok).toBe(false);

    // Forged / desynchronized tracker state refused by BOTH canDispatchNextTurn and admitBudgetMatchedTurn (Finding 2)
    const forgedEmptyTurns: BudgetMatchedTrackerState = {
      ceiling: derived.ceiling,
      turns: [],
      cumulativeTokens: 100,
      cumulativeWallMs: 50,
      remainingTokens: 900,
      remainingWallMs: 450,
    };
    expect(canDispatchNextTurn(forgedEmptyTurns).allow).toBe(false);
    expect(admitBudgetMatchedTurn(forgedEmptyTurns, { turnIndex: 0, kind: 'initial', tokens: 100, wallMs: 50 }).ok).toBe(false);

    const forgedUnderstatedSum: BudgetMatchedTrackerState = {
      ceiling: derived.ceiling,
      turns: [{ turnIndex: 0, kind: 'initial', tokens: 900, wallMs: 400 }],
      cumulativeTokens: 100,
      cumulativeWallMs: 50,
      remainingTokens: 900,
      remainingWallMs: 450,
    };
    const dispatchForged = canDispatchNextTurn(forgedUnderstatedSum);
    expect(dispatchForged.allow).toBe(false);
    if (!dispatchForged.allow) expect(dispatchForged.why).toContain('disagrees with sum of turns');
    expect(admitBudgetMatchedTurn(forgedUnderstatedSum, { turnIndex: 1, kind: 'follow-up', tokens: 200, wallMs: 100 }).ok).toBe(false);

    const forgedTurnElement: BudgetMatchedTrackerState = {
      ceiling: derived.ceiling,
      turns: [{ turnIndex: 0, kind: 'follow-up', tokens: 100, wallMs: 50 }],
      cumulativeTokens: 100,
      cumulativeWallMs: 50,
      remainingTokens: 900,
      remainingWallMs: 450,
    };
    expect(canDispatchNextTurn(forgedTurnElement).allow).toBe(false);

    const extraStateKey = { ...t0.state, bonus: 1 } as unknown as BudgetMatchedTrackerState;
    expect(canDispatchNextTurn(extraStateKey).allow).toBe(false);

    // Exact ceiling match is admitted, and then any further dispatch is refused
    const t1 = admitBudgetMatchedTurn(t0.state, { turnIndex: 1, kind: 'follow-up', tokens: 400, wallMs: 200 });
    expect(t1.ok).toBe(true);
    if (!t1.ok) return;
    expect(t1.state.remainingTokens).toBe(0);
    expect(t1.state.remainingWallMs).toBe(0);
    expect(canDispatchNextTurn(t1.state).allow).toBe(false);
  });

  it('validates complete budget-matched records, requires corpus, freezes returned clones, and refuses overruns or forged fields', () => {
    const good = makeBudgetMatchedRecord();
    const res = validateBudgetMatchedRecord(good, { corpus: CORPUS_V2 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.totals).toEqual({ tokens: 1_000_000, wallMs: 600_000, turns: 3 });

    // Returned record, ceiling, and totals are deepFrozen clones immune to caller post-validation mutation (Finding 3)
    expect(Object.isFrozen(res.record)).toBe(true);
    expect(Object.isFrozen(res.record.turns)).toBe(true);
    expect(Object.isFrozen(res.record.turns[0])).toBe(true);
    expect(Object.isFrozen(res.record.totals)).toBe(true);
    expect(Object.isFrozen(res.totals)).toBe(true);
    expect(res.record).not.toBe(good);
    (good.totals as { tokens: number }).tokens = 999_999_999;
    (good.turns[0] as { tokens: number }).tokens = 999_999_999;
    expect(res.record.totals.tokens).toBe(1_000_000);
    expect(res.record.turns[0]!.tokens).toBe(400_000);

    const fresh = makeBudgetMatchedRecord();

    // Omitted corpus MUST fail closed (Finding 3)
    const missingCorpus1 = validateBudgetMatchedRecord(fresh, undefined as unknown as { corpus: Corpus });
    expect(missingCorpus1.ok).toBe(false);
    const missingCorpus2 = budgetMatchedRecordRefusals(fresh, {} as unknown as { corpus: Corpus });
    expect(missingCorpus2.join('\n')).toContain('options.corpus: required sealed corpus');
    const extraOpt = budgetMatchedRecordRefusals(fresh, { corpus: CORPUS_V2, extra: true } as unknown as { corpus: Corpus });
    expect(extraOpt.join('\n')).toContain('options: unexpected key(s): extra');

    // Wrong arm (conflating with full-reach or equal-reach) refused
    expect(budgetMatchedRecordRefusals({ ...fresh, arm: 'full-reach' }, { corpus: CORPUS_V2 }).join('\n')).toContain('budget-matched');
    expect(budgetMatchedRecordRefusals({ ...fresh, arm: 'equal-reach' }, { corpus: CORPUS_V2 }).join('\n')).toContain('budget-matched');

    // Synthetic corpus entry C14 refused
    const syntheticEntry = CORPUS_V2.entries.find((e) => e.id === 'C14')!;
    const syntheticRec = { ...fresh, subject: { repository: syntheticEntry.repository, commit: syntheticEntry.commit } };
    expect(budgetMatchedRecordRefusals(syntheticRec, { corpus: CORPUS_V2 }).join('\n')).toContain('public corpus repositories only');

    // Missing fullReachManifest refused
    expect(budgetMatchedRecordRefusals({ ...fresh, fullReachManifest: null }, { corpus: CORPUS_V2 }).join('\n')).toContain('fullReachManifest');

    // Mismatched fullReachManifest.subject refused (Finding 7)
    const wrongManifestRec = { ...fresh, fullReachManifest: makeFullReachManifest(PUBLIC_ENTRIES[0]!) };
    expect(budgetMatchedRecordRefusals(wrongManifestRec, { corpus: CORPUS_V2 }).join('\n')).toContain('fullReachManifest.subject: must match record subject');

    // Forged budgetCeiling disagreeing with dossierSessionUsage refused (Finding 7)
    const forgedCeiling = {
      ...fresh,
      budgetCeiling: { ...fresh.budgetCeiling, maxTokens: 2_000_000, maxWallMs: 900_000 },
    };
    const forgedCeilingRefusals = budgetMatchedRecordRefusals(forgedCeiling, { corpus: CORPUS_V2 }).join('\n');
    expect(forgedCeilingRefusals).toContain('budgetCeiling.maxTokens');
    expect(forgedCeilingRefusals).toContain('budgetCeiling.maxWallMs');

    // Over-budget token turn refused
    const overBudgetTokens = {
      ...fresh,
      turns: [
        { turnIndex: 0, kind: 'initial', tokens: 600_000, wallMs: 300_000 },
        { turnIndex: 1, kind: 'follow-up', tokens: 400_001, wallMs: 200_000 },
      ],
      totals: { tokens: 1_000_001, wallMs: 500_000 },
    };
    expect(budgetMatchedRecordRefusals(overBudgetTokens, { corpus: CORPUS_V2 }).join('\n')).toContain('exceeds token ceiling');

    // Over-budget wall-time turn refused (Finding 7)
    const overBudgetWall = {
      ...fresh,
      turns: [
        { turnIndex: 0, kind: 'initial', tokens: 400_000, wallMs: 350_000 },
        { turnIndex: 1, kind: 'follow-up', tokens: 400_000, wallMs: 250_001 },
      ],
      totals: { tokens: 800_000, wallMs: 600_001 },
    };
    expect(budgetMatchedRecordRefusals(overBudgetWall, { corpus: CORPUS_V2 }).join('\n')).toContain('exceeds wall-time ceiling');

    // Forged totals refused
    const forgedTotals = { ...fresh, totals: { tokens: 500_000, wallMs: 600_000 } };
    expect(budgetMatchedRecordRefusals(forgedTotals, { corpus: CORPUS_V2 }).join('\n')).toContain('totals.tokens');

    // Unexpected keys on record, subject, totals, and non-plain record refused (Finding 4)
    expect(budgetMatchedRecordRefusals({ ...fresh, extraKey: 1 }, { corpus: CORPUS_V2 }).join('\n')).toContain('unexpected key(s): extraKey');
    expect(budgetMatchedRecordRefusals({ ...fresh, subject: { ...fresh.subject, branch: 'main' } }, { corpus: CORPUS_V2 }).join('\n')).toContain('subject: unexpected key(s): branch');
    expect(budgetMatchedRecordRefusals({ ...fresh, totals: { ...fresh.totals, cost: 0 } }, { corpus: CORPUS_V2 }).join('\n')).toContain('totals: unexpected key(s): cost');
    expect(budgetMatchedRecordRefusals(Object.create(fresh), { corpus: CORPUS_V2 }).join('\n')).toContain('plain JSON object');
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

  it('scores the 13-shape public corpus of dossier-corpus-v2.json deterministically, including single-run loss behavior', () => {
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

    // Single-run repository loss stands immediately: 5/13 single-run cost losses make 2/3 unreachable -> corpus loss (Finding 5)
    const fiveSingleRunLosses = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry, runIdx) => {
        if (['C09', 'C10', 'C11', 'C12', 'C13'].includes(entry.id)) {
          return runIdx === 1 ? 'cost-loss' : null;
        }
        return 'win';
      }),
    });
    expect(fiveSingleRunLosses.ok).toBe(true);
    if (fiveSingleRunLosses.ok) {
      expect(fiveSingleRunLosses.aggregation.verdict).toBe('loss');
      expect(fiveSingleRunLosses.aggregation.counts.shapesWon).toBe(8);
      expect(fiveSingleRunLosses.aggregation.counts.shapesLost).toBe(5);
      expect(fiveSingleRunLosses.aggregation.counts.shapesUnresolved).toBe(0);
      expect(fiveSingleRunLosses.aggregation.threshold.requiredShareStillReachable).toBe(false);
      expect(fiveSingleRunLosses.aggregation.missingOrUnderRunRepositories).toEqual(['C09', 'C10', 'C11', 'C12', 'C13']);
      const c09 = fiveSingleRunLosses.aggregation.repositories.find((r) => r.corpusId === 'C09')!;
      expect(c09.outcome).toBe('loss');
      expect(c09.weakerRun).toBe('C09-r1');
      expect(c09.truthLost).toBe(false);
      expect(c09.truthOpen).toBe(true);
    }

    // Single-run truth loss: consistent repository loss + truthLost + corpus loss (Finding 5)
    const singleRunTruthLoss = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: buildPublicPassVerdicts(BUDGET_MATCHED_ARM, (entry, runIdx) => {
        if (entry.id === 'C01') return runIdx === 1 ? 'truth-loss' : null;
        return 'win';
      }),
    });
    expect(singleRunTruthLoss.ok).toBe(true);
    if (singleRunTruthLoss.ok) {
      expect(singleRunTruthLoss.aggregation.verdict).toBe('loss');
      expect(singleRunTruthLoss.aggregation.truthLossRepositories).toEqual(['C01']);
      expect(singleRunTruthLoss.aggregation.missingOrUnderRunRepositories).toEqual(['C01']);
      const c01 = singleRunTruthLoss.aggregation.repositories.find((r) => r.corpusId === 'C01')!;
      expect(c01.outcome).toBe('loss');
      expect(c01.weakerRun).toBe('C01-r1');
      expect(c01.truthLost).toBe(true);
      expect(c01.truthOpen).toBe(false);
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

    // 9/13 shapes won, 4 repos have only 1 winning run -> unresolved (single run is one draw; weakerRun null)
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
      const c10 = fourSingleRun.aggregation.repositories.find((r) => r.corpusId === 'C10')!;
      expect(c10.outcome).toBe('unresolved');
      expect(c10.weakerRun).toBeNull();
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

  it('applies weaker-run tie-breaking (verdict, comprehension, null/Unknown, claim error rate, order-independent run ID) and exact 2/3 shape threshold', () => {
    // 1. Verdict rank, comprehension tie-break, claim-error-rate tie-break, null comprehension, null claim error rate, and order-independent run ID (Finding 7)
    const tiebreak = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: 'equal-reach',
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'] },
      verdicts: [
        // C01: 1 win + 1 cost-loss -> r2 weaker (loss)
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', 'equal-reach', 'win', { comprehensionAwarded: 10 }),
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r2', 'equal-reach', 'cost-loss', { comprehensionAwarded: 10 }),
        // C02: 1 win + 1 economy-unresolved -> r2 weaker (unresolved)
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r1', 'equal-reach', 'win', { comprehensionAwarded: 10 }),
        makeVerdict(PUBLIC_ENTRIES[1]!, 'r2', 'equal-reach', 'economy-unresolved', { comprehensionAwarded: 10 }),
        // C03: both win, equal comprehension, r2 has higher claim error rate (1/80 vs 0/80, opponent 1/80 so both pass truth) -> r2 weaker
        makeVerdict(PUBLIC_ENTRIES[2]!, 'r1', 'equal-reach', 'win', { comprehensionAwarded: 10, polarisClaimErrors: 0, opponentClaimErrors: 1 }),
        makeVerdict(PUBLIC_ENTRIES[2]!, 'r2', 'equal-reach', 'win', { comprehensionAwarded: 10, polarisClaimErrors: 1, opponentClaimErrors: 1 }),
        // C04: both win, r2 has null/Unknown comprehension vs 7/10 -> r2 weaker
        makeVerdict(PUBLIC_ENTRIES[3]!, 'r1', 'equal-reach', 'win', { comprehensionAwarded: 7 }),
        makeVerdict(PUBLIC_ENTRIES[3]!, 'r2', 'equal-reach', 'win', { comprehensionAwarded: null }),
        // C05: both unresolved (null claims vs sampled 40), equal comprehension -> null claimErrorRate (r2) weaker than 0 (r1)
        makeVerdict(PUBLIC_ENTRIES[4]!, 'r1', 'equal-reach', 'truth-unresolved', { comprehensionAwarded: 8 }),
        makeVerdict(PUBLIC_ENTRIES[4]!, 'r2', 'equal-reach', 'win', { comprehensionAwarded: 8, claimsNull: true }),
        // C06: identical wins supplied in reverse order [r2, r1] -> lower run ID r1 wins tiebreak regardless of input order
        makeVerdict(PUBLIC_ENTRIES[5]!, 'r2', 'equal-reach', 'win', { comprehensionAwarded: 9 }),
        makeVerdict(PUBLIC_ENTRIES[5]!, 'r1', 'equal-reach', 'win', { comprehensionAwarded: 9 }),
      ],
    });
    expect(tiebreak.ok).toBe(true);
    if (!tiebreak.ok) return;
    expect(tiebreak.aggregation.repositories.map((r) => [r.corpusId, r.outcome, r.weakerRun])).toEqual([
      ['C01', 'loss', 'r2'],
      ['C02', 'unresolved', 'r2'],
      ['C03', 'win', 'r2'],
      ['C04', 'win', 'r2'],
      ['C05', 'unresolved', 'r2'],
      ['C06', 'win', 'r1'],
    ]);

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

  it('refuses single-repository passes, duplicate runs, mixed arms, forged verdicts, mismatched protocol/commit, typo keys, and non-plain objects', () => {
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

    // Mismatched protocolSha256 on a per-run verdict refused (Finding 7)
    const wrongProto = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', BUDGET_MATCHED_ARM, 'win', { protocolSha256: 'f'.repeat(64) }),
      ],
    });
    expect(wrongProto.ok).toBe(false);
    if (!wrongProto.ok) expect(wrongProto.refusals.join('\n')).toContain('protocolSha256: must match aggregation protocolSha256');

    // Mismatched commit hash on a known corpus repository refused (Finding 7)
    const wrongCommit = evaluateCorpusPass({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'] },
      verdicts: [
        makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', BUDGET_MATCHED_ARM, 'win', { commitOverride: '0'.repeat(40) }),
      ],
    });
    expect(wrongCommit.ok).toBe(false);
    if (!wrongCommit.ok) expect(wrongCommit.refusals.join('\n')).toContain('not in the declared corpus pass scope');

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

    // Typo / unexpected keys and non-plain objects refused (Finding 4)
    const typoInput = scoreCorpusAggregation({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scopes: 'full-corpus',
      verdicts: [],
    });
    expect(typoInput.ok).toBe(false);
    if (!typoInput.ok) expect(typoInput.refusals.join('\n')).toContain('unexpected key(s): scopes');

    const extraScopeKey = scoreCorpusAggregation({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'], extra: true },
      verdicts: [],
    });
    expect(extraScopeKey.ok).toBe(false);
    if (!extraScopeKey.ok) expect(extraScopeKey.refusals.join('\n')).toContain('scope: unexpected key(s): extra');

    const extraVerdictKey = scoreCorpusAggregation({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'] },
      verdicts: [{ ...makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', BUDGET_MATCHED_ARM, 'win'), extra: 1 }],
    });
    expect(extraVerdictKey.ok).toBe(false);
    if (!extraVerdictKey.ok) expect(extraVerdictKey.refusals.join('\n')).toContain('verdicts[0]: unexpected key(s): extra');

    const baseVerdict = makeVerdict(PUBLIC_ENTRIES[0]!, 'r1', BUDGET_MATCHED_ARM, 'win');
    const extraTermKey = scoreCorpusAggregation({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      scope: { kind: 'declared-subset', corpusIds: ['C01', 'C02'] },
      verdicts: [{
        ...baseVerdict,
        terms: { ...baseVerdict.terms, truth: { ...baseVerdict.terms.truth, extra: 1 } },
      }],
    });
    expect(extraTermKey.ok).toBe(false);
    if (!extraTermKey.ok) expect(extraTermKey.refusals.join('\n')).toContain('terms.truth: unexpected key(s): extra');

    const inheritedInput = Object.create({
      corpus: CORPUS_V2,
      opponent: BUDGET_MATCHED_ARM,
      protocolSha256: PROTOCOL_SHA,
      verdicts: [],
    }) as unknown;
    expect(scoreCorpusAggregation(inheritedInput).ok).toBe(false);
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

    // Verify parent protocol v4 and its freeze record remain intact and match pinned digests.
    expect(freeze.parentProtocol.protocolPath).toBe(PARENT_PROTOCOL_PATH);
    expect(freeze.parentProtocol.freezePath).toBe(PARENT_FREEZE_PATH);
    expect(freeze.parentProtocol.protocolSha256).toBe(PINNED_PARENT_PROTOCOL_SHA256);
    expect(freeze.parentProtocol.freezeSha256).toBe(PINNED_PARENT_FREEZE_SHA256);
    expect(sha256(fs.readFileSync(path.join(ROOT, PARENT_PROTOCOL_PATH)))).toBe(PINNED_PARENT_PROTOCOL_SHA256);
    expect(sha256(fs.readFileSync(path.join(ROOT, PARENT_FREEZE_PATH)))).toBe(PINNED_PARENT_FREEZE_SHA256);

    // Verify every frozen part of the budget-and-aggregation addendum matches both the freeze record and pinned SHA-256 digests.
    expect(freeze.parts.map((part) => part.path)).toEqual([ADDENDUM_PATH, MODULE_PATH]);
    const addendumPart = freeze.parts.find((part) => part.path === ADDENDUM_PATH);
    const modulePart = freeze.parts.find((part) => part.path === MODULE_PATH);
    expect(addendumPart?.sha256).toBe(PINNED_ADDENDUM_SHA256);
    expect(modulePart?.sha256).toBe(PINNED_MODULE_SHA256);
    expect(sha256(fs.readFileSync(path.join(ROOT, ADDENDUM_PATH)))).toBe(PINNED_ADDENDUM_SHA256);
    expect(sha256(fs.readFileSync(path.join(ROOT, MODULE_PATH)))).toBe(PINNED_MODULE_SHA256);
  });
});
