import { deepFreeze, isRecord } from '@syzygy/support';
import {
  FULL_REACH_ARM,
  PLAIN_OPPONENT_ARMS,
  checkPublicCorpusSubject,
  fullReachManifestRefusals,
  type FullReachManifest,
} from './benchmark-full-reach.js';
import { DIMENSIONS, type Dimension, type Opponent, type TermOutcome } from './benchmark-win-rule.js';
import {
  BENCHMARK_VERDICT_FORMAT_V4,
  RUNS_PER_SUBJECT,
  subjectVerdict,
  type BenchmarkVerdictV4,
} from './benchmark-win-rule-v4.js';
import { corpusRefusals, corpusSeal, type Corpus, type CorpusEntry } from './corpus.js';
import { SESSION_USAGE_FORMAT } from './session-usage.js';

/** Pure, frozen module for pursuit 2026-11-21b R1 slice 8 (`syzygy-5dhm.113`, moving `syzygy-5dhm.1`):
 * 1. The `budget-matched` plain arm: runs over the verified full-reach copy of a public corpus repository
 *    with free follow-ups strictly bounded by the matched dossier run's recorded token budget and wall-time
 *    span (failing closed as Unknown when either dossier figure is missing, Unknown, or invalid — VIS-2).
 * 2. The corpus aggregation rule: frozen before the first corpus pass and enforced deterministically with
 *    exact integer/rational arithmetic (zero IEEE-754 float drift), requiring >=2 distinct dossier runs per
 *    repository (weaker run governs), refusing single-repository claims, grouping outcomes by repository shape,
 *    requiring at least 2/3 of shapes won with zero truth losses, and never counting missing or unscored
 *    repositories as wins (VIS-2).
 *
 * Additive over `BENCHMARK-v4.md` and `benchmark-win-rule-v4.ts`; reads no file, starts no process, and calls
 * no model. */

export const BUDGET_MATCHED_ARM = 'budget-matched' as const;
export const BUDGET_AGGREGATION_FORMAT = 'polaris-benchmark-budget-aggregation/1' as const;
export const BUDGET_AGGREGATION_FREEZE_FORMAT = 'polaris-benchmark-budget-aggregation-freeze/1' as const;
export const BUDGET_MATCHED_RECORD_FORMAT = 'polaris-benchmark-budget-matched-record/1' as const;
export const CORPUS_AGGREGATION_VERDICT_FORMAT = 'polaris-benchmark-corpus-aggregation/1' as const;

export const AGGREGATION_RULE = deepFreeze({
  format: BUDGET_AGGREGATION_FORMAT,
  minRunsPerRepository: RUNS_PER_SUBJECT,
  minRepositories: 2,
  minDistinctShapes: 2,
  requiredShapeWinShare: {
    numerator: 2,
    denominator: 3,
  },
  allowTruthLoss: false,
  singleRepositoryClaimAllowed: false,
} as const);

export const PUBLIC_ONLY_OPPONENTS: readonly Opponent[] = deepFreeze([
  FULL_REACH_ARM,
  BUDGET_MATCHED_ARM,
]);

const HEX40 = /^[0-9a-f]{40}$/u;
const HEX64 = /^[0-9a-f]{64}$/u;
const TOKEN_FIELDS = ['input', 'output', 'cacheCreation', 'cacheRead'] as const;
const TERM_OUTCOMES: readonly TermOutcome[] = deepFreeze(['pass', 'loss', 'unresolved', 'unknown']);
const OPPONENT_DIMENSIONS: ReadonlySet<Dimension> = new Set(['truth', 'cost']);

const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const isNonNegativeSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const isPlainOpponent = (value: unknown): value is Opponent =>
  typeof value === 'string' && (PLAIN_OPPONENT_ARMS as readonly string[]).includes(value);
const isDimension = (value: unknown): value is Dimension =>
  typeof value === 'string' && (DIMENSIONS as readonly string[]).includes(value);
const isTermOutcome = (value: unknown): value is TermOutcome =>
  typeof value === 'string' && (TERM_OUTCOMES as readonly string[]).includes(value);

// ---- Part 1: Budget-matched plain arm ----

export interface DossierBudgetCeiling {
  readonly maxTokens: number;
  readonly maxWallMs: number;
  readonly label: 'Inferred';
  readonly basis: 'dossier-session-usage';
}

export type BudgetDerivationResult =
  | { readonly ok: true; readonly ceiling: DossierBudgetCeiling }
  | { readonly ok: false; readonly status: 'unknown'; readonly why: string };

/** Strictly derives the token and wall-time ceiling for the `budget-matched` plain arm from a dossier run's
 * recorded `sessionUsage`. Fails closed as `unknown` whenever either figure is Unknown, missing, zero, negative,
 * non-finite, non-integer, or inconsistent with the four counted token fields (VIS-2). */
export function deriveBudgetFromSessionUsage(sessionUsage: unknown): BudgetDerivationResult {
  const unknown = (why: string): BudgetDerivationResult => ({ ok: false, status: 'unknown', why });
  if (!isRecord(sessionUsage)) return unknown('dossier sessionUsage is missing or not a JSON object');
  if (sessionUsage['format'] !== SESSION_USAGE_FORMAT) {
    return unknown(`dossier sessionUsage format must be ${SESSION_USAGE_FORMAT}`);
  }
  if (sessionUsage['label'] === 'Unknown') {
    const reason = typeof sessionUsage['why'] === 'string' && sessionUsage['why'].length > 0
      ? sessionUsage['why']
      : 'unspecified';
    return unknown(`dossier sessionUsage is Unknown (${reason})`);
  }
  if (sessionUsage['label'] !== 'Inferred') {
    return unknown(`dossier sessionUsage has unsupported label ${String(sessionUsage['label'])}`);
  }

  const total = sessionUsage['total'];
  if (!isRecord(total)) return unknown('dossier sessionUsage.total is missing or not an object');

  const tokens = total['tokens'];
  if (!isRecord(tokens)) return unknown('dossier sessionUsage.total.tokens is missing or not an object');

  const totalTokens = tokens['total'];
  if (!isRecord(totalTokens)) return unknown('dossier sessionUsage.total.tokens.total is missing or not an object');
  if (totalTokens['state'] === 'unknown') {
    const reason = typeof totalTokens['why'] === 'string' && totalTokens['why'].length > 0
      ? totalTokens['why']
      : 'unspecified';
    return unknown(`dossier recorded token total is Unknown (${reason})`);
  }
  if (totalTokens['state'] !== 'counted' || !isPositiveSafeInteger(totalTokens['value'])) {
    return unknown('dossier recorded token total must be a counted positive safe integer');
  }
  const maxTokens = totalTokens['value'];

  // When the four component token fields are present, verify none is Unknown and their sum matches total.
  let componentSum = 0;
  let presentComponents = 0;
  for (const field of TOKEN_FIELDS) {
    const entry = tokens[field];
    if (entry === undefined) continue;
    presentComponents += 1;
    if (!isRecord(entry)) {
      return unknown(`dossier sessionUsage.total.tokens.${field} is not an object`);
    }
    if (entry['state'] === 'unknown') {
      return unknown(`dossier sessionUsage.total.tokens.${field} is Unknown`);
    }
    if (entry['state'] !== 'counted' || !isNonNegativeSafeInteger(entry['value'])) {
      return unknown(`dossier sessionUsage.total.tokens.${field} must be a counted non-negative safe integer`);
    }
    if (!Number.isSafeInteger(componentSum + entry['value'])) {
      return unknown('dossier component token sum exceeds safe integer range');
    }
    componentSum += entry['value'];
  }
  if (presentComponents === TOKEN_FIELDS.length && componentSum !== maxTokens) {
    return unknown(`dossier token total (${maxTokens}) disagrees with sum of token fields (${componentSum})`);
  }

  const spanMs = total['spanMs'];
  if (!isRecord(spanMs)) return unknown('dossier sessionUsage.total.spanMs is missing or not an object');
  if (spanMs['state'] === 'unknown') {
    const reason = typeof spanMs['why'] === 'string' && spanMs['why'].length > 0
      ? spanMs['why']
      : 'unspecified';
    return unknown(`dossier recorded wall-time span is Unknown (${reason})`);
  }
  if (spanMs['state'] !== 'measured' || !isPositiveSafeInteger(spanMs['ms'])) {
    return unknown('dossier recorded wall-time span must be a measured positive safe integer in milliseconds');
  }
  const maxWallMs = spanMs['ms'];

  return {
    ok: true,
    ceiling: deepFreeze({
      maxTokens,
      maxWallMs,
      label: 'Inferred',
      basis: 'dossier-session-usage',
    }),
  };
}

export type BudgetMatchedTurnKind = 'initial' | 'follow-up';

export interface BudgetMatchedTurn {
  readonly turnIndex: number;
  readonly kind: BudgetMatchedTurnKind;
  readonly tokens: number;
  readonly wallMs: number;
}

export interface BudgetMatchedTrackerState {
  readonly ceiling: DossierBudgetCeiling;
  readonly turns: readonly BudgetMatchedTurn[];
  readonly cumulativeTokens: number;
  readonly cumulativeWallMs: number;
  readonly remainingTokens: number;
  readonly remainingWallMs: number;
}

export type BudgetTrackerInitResult =
  | { readonly ok: true; readonly state: BudgetMatchedTrackerState }
  | { readonly ok: false; readonly why: string };

export type BudgetDispatchDecision =
  | {
    readonly allow: true;
    readonly nextTurnIndex: number;
    readonly nextKind: BudgetMatchedTurnKind;
    readonly remainingTokens: number;
    readonly remainingWallMs: number;
  }
  | { readonly allow: false; readonly why: string };

export type BudgetTurnAdmissionResult =
  | { readonly ok: true; readonly state: BudgetMatchedTrackerState }
  | { readonly ok: false; readonly why: string };

function ceilingRefusal(ceiling: unknown): string | undefined {
  if (!isRecord(ceiling)) return 'budget ceiling must be an object';
  if (!isPositiveSafeInteger(ceiling['maxTokens'])) return 'budget ceiling maxTokens must be a positive safe integer';
  if (!isPositiveSafeInteger(ceiling['maxWallMs'])) return 'budget ceiling maxWallMs must be a positive safe integer';
  if (ceiling['label'] !== 'Inferred') return 'budget ceiling label must be Inferred';
  if (ceiling['basis'] !== 'dossier-session-usage') return 'budget ceiling basis must be dossier-session-usage';
  return undefined;
}

/** Creates an immutable budget tracker starting at zero spend against a verified dossier ceiling. */
export function createBudgetMatchedTracker(ceiling: unknown): BudgetTrackerInitResult {
  const problem = ceilingRefusal(ceiling);
  if (problem !== undefined) return { ok: false, why: problem };
  const valid = ceiling as DossierBudgetCeiling;
  return {
    ok: true,
    state: deepFreeze({
      ceiling: {
        maxTokens: valid.maxTokens,
        maxWallMs: valid.maxWallMs,
        label: 'Inferred',
        basis: 'dossier-session-usage',
      },
      turns: [],
      cumulativeTokens: 0,
      cumulativeWallMs: 0,
      remainingTokens: valid.maxTokens,
      remainingWallMs: valid.maxWallMs,
    }),
  };
}

function trackerStateRefusal(state: unknown): string | undefined {
  if (!isRecord(state)) return 'tracker state must be an object';
  const cProblem = ceilingRefusal(state['ceiling']);
  if (cProblem !== undefined) return cProblem;
  const ceiling = state['ceiling'] as DossierBudgetCeiling;
  if (!Array.isArray(state['turns'])) return 'tracker state turns must be an array';
  if (!isNonNegativeSafeInteger(state['cumulativeTokens'])) return 'tracker cumulativeTokens must be a non-negative safe integer';
  if (!isNonNegativeSafeInteger(state['cumulativeWallMs'])) return 'tracker cumulativeWallMs must be a non-negative safe integer';
  if (state['cumulativeTokens'] > ceiling.maxTokens) return 'tracker cumulativeTokens already exceeds ceiling';
  if (state['cumulativeWallMs'] > ceiling.maxWallMs) return 'tracker cumulativeWallMs already exceeds ceiling';
  if (state['remainingTokens'] !== ceiling.maxTokens - state['cumulativeTokens']) return 'tracker remainingTokens is inconsistent';
  if (state['remainingWallMs'] !== ceiling.maxWallMs - state['cumulativeWallMs']) return 'tracker remainingWallMs is inconsistent';
  return undefined;
}

/** Checks whether the next turn (initial prompt or free follow-up) may be dispatched without exceeding
 * the dossier's recorded token or wall-time ceiling. Fails closed when either budget is exhausted or
 * when an optional projected turn cost would exceed either ceiling. */
export function canDispatchNextTurn(
  state: BudgetMatchedTrackerState,
  projected?: { readonly tokens?: number; readonly wallMs?: number },
): BudgetDispatchDecision {
  const stateProblem = trackerStateRefusal(state);
  if (stateProblem !== undefined) return { allow: false, why: stateProblem };

  if (state.cumulativeTokens >= state.ceiling.maxTokens) {
    return {
      allow: false,
      why: `token budget exhausted (${state.cumulativeTokens} of ${state.ceiling.maxTokens} tokens used)`,
    };
  }
  if (state.cumulativeWallMs >= state.ceiling.maxWallMs) {
    return {
      allow: false,
      why: `wall-time budget exhausted (${state.cumulativeWallMs} of ${state.ceiling.maxWallMs} ms used)`,
    };
  }
  if (projected !== undefined) {
    if (!isRecord(projected)) return { allow: false, why: 'projected turn usage must be an object' };
    if (projected['tokens'] !== undefined) {
      if (!isNonNegativeSafeInteger(projected['tokens'])) {
        return { allow: false, why: 'projected tokens must be a non-negative safe integer' };
      }
      if (!Number.isSafeInteger(state.cumulativeTokens + projected['tokens'])
        || state.cumulativeTokens + projected['tokens'] > state.ceiling.maxTokens) {
        return {
          allow: false,
          why: `projected tokens (${state.cumulativeTokens} + ${projected['tokens']}) would exceed ceiling (${state.ceiling.maxTokens})`,
        };
      }
    }
    if (projected['wallMs'] !== undefined) {
      if (!isNonNegativeSafeInteger(projected['wallMs'])) {
        return { allow: false, why: 'projected wallMs must be a non-negative safe integer' };
      }
      if (!Number.isSafeInteger(state.cumulativeWallMs + projected['wallMs'])
        || state.cumulativeWallMs + projected['wallMs'] > state.ceiling.maxWallMs) {
        return {
          allow: false,
          why: `projected wall time (${state.cumulativeWallMs} + ${projected['wallMs']} ms) would exceed ceiling (${state.ceiling.maxWallMs} ms)`,
        };
      }
    }
  }
  const nextTurnIndex = state.turns.length;
  return {
    allow: true,
    nextTurnIndex,
    nextKind: nextTurnIndex === 0 ? 'initial' : 'follow-up',
    remainingTokens: state.remainingTokens,
    remainingWallMs: state.remainingWallMs,
  };
}

/** Admits one completed turn (initial prompt or free follow-up) into the budget-matched tracker.
 * Strictly refuses malformed/non-positive/NaN/missing usage counters, out-of-order turn indices,
 * wrong turn kinds, or any turn whose cumulative tokens or cumulative wall time exceeds the ceiling. */
export function admitBudgetMatchedTurn(
  state: BudgetMatchedTrackerState,
  turn: unknown,
): BudgetTurnAdmissionResult {
  const stateProblem = trackerStateRefusal(state);
  if (stateProblem !== undefined) return { ok: false, why: stateProblem };
  if (!isRecord(turn)) return { ok: false, why: 'turn must be a JSON object' };

  const expectedIndex = state.turns.length;
  const expectedKind: BudgetMatchedTurnKind = expectedIndex === 0 ? 'initial' : 'follow-up';
  if (turn['turnIndex'] !== expectedIndex) {
    return { ok: false, why: `turnIndex must be ${expectedIndex}, got ${String(turn['turnIndex'])}` };
  }
  if (turn['kind'] !== expectedKind) {
    return { ok: false, why: `turn ${expectedIndex} kind must be ${expectedKind}, got ${String(turn['kind'])}` };
  }
  if (!isPositiveSafeInteger(turn['tokens'])) {
    return { ok: false, why: `turn ${expectedIndex} tokens must be a positive safe integer` };
  }
  if (!isPositiveSafeInteger(turn['wallMs'])) {
    return { ok: false, why: `turn ${expectedIndex} wallMs must be a positive safe integer` };
  }

  const nextTokens = state.cumulativeTokens + turn['tokens'];
  const nextWallMs = state.cumulativeWallMs + turn['wallMs'];
  if (!Number.isSafeInteger(nextTokens) || nextTokens > state.ceiling.maxTokens) {
    return {
      ok: false,
      why: `turn ${expectedIndex} exceeds token ceiling (${nextTokens} > ${state.ceiling.maxTokens})`,
    };
  }
  if (!Number.isSafeInteger(nextWallMs) || nextWallMs > state.ceiling.maxWallMs) {
    return {
      ok: false,
      why: `turn ${expectedIndex} exceeds wall-time ceiling (${nextWallMs} ms > ${state.ceiling.maxWallMs} ms)`,
    };
  }

  const admitted: BudgetMatchedTurn = {
    turnIndex: expectedIndex,
    kind: expectedKind,
    tokens: turn['tokens'],
    wallMs: turn['wallMs'],
  };
  return {
    ok: true,
    state: deepFreeze({
      ceiling: state.ceiling,
      turns: [...state.turns, admitted],
      cumulativeTokens: nextTokens,
      cumulativeWallMs: nextWallMs,
      remainingTokens: state.ceiling.maxTokens - nextTokens,
      remainingWallMs: state.ceiling.maxWallMs - nextWallMs,
    }),
  };
}

export interface BudgetMatchedArmRecord {
  readonly format: typeof BUDGET_MATCHED_RECORD_FORMAT;
  readonly arm: typeof BUDGET_MATCHED_ARM;
  readonly subject: { readonly repository: string; readonly commit: string };
  readonly dossierRun: string;
  readonly dossierSessionUsage: unknown;
  readonly budgetCeiling: DossierBudgetCeiling;
  readonly fullReachManifest: FullReachManifest;
  readonly turns: readonly BudgetMatchedTurn[];
  readonly totals: { readonly tokens: number; readonly wallMs: number };
}

export type BudgetMatchedValidationResult =
  | {
    readonly ok: true;
    readonly record: BudgetMatchedArmRecord;
    readonly ceiling: DossierBudgetCeiling;
    readonly totals: { readonly tokens: number; readonly wallMs: number; readonly turns: number };
  }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** Validates a completed `budget-matched` plain-arm session record. Enforces:
 * - explicit `arm: 'budget-matched'` (never conflated with `equal-reach` or `full-reach`);
 * - public corpus subject eligibility and verified `fullReachManifest` bound to the same subject;
 * - strict budget derivation from `dossierSessionUsage` matching `budgetCeiling`;
 * - cumulative turn-by-turn token and wall-time compliance with zero overruns or forged totals. */
export function budgetMatchedRecordRefusals(
  value: unknown,
  options: { readonly corpus?: Corpus } = {},
): string[] {
  if (!isRecord(value)) return ['$: budget-matched record must be a JSON object'];
  const out: string[] = [];

  if (value['format'] !== BUDGET_MATCHED_RECORD_FORMAT) {
    out.push(`$.format: expected ${BUDGET_MATCHED_RECORD_FORMAT}`);
  }
  if (value['arm'] !== BUDGET_MATCHED_ARM) {
    out.push(`$.arm: expected ${BUDGET_MATCHED_ARM}, got ${String(value['arm'])}; budget-matched arm must not be conflated with other arms`);
  }
  if (typeof value['dossierRun'] !== 'string' || value['dossierRun'].length === 0) {
    out.push('$.dossierRun: must be a non-empty dossier run identifier');
  }

  const subject = value['subject'];
  let subjectRepo: string | undefined;
  let subjectCommit: string | undefined;
  if (!isRecord(subject) || typeof subject['repository'] !== 'string' || subject['repository'].length === 0
    || typeof subject['commit'] !== 'string' || !HEX40.test(subject['commit'])) {
    out.push('$.subject: must name a non-empty repository URL and 40-character lower-case hex commit');
  } else {
    subjectRepo = subject['repository'];
    subjectCommit = subject['commit'];
    if (options.corpus !== undefined) {
      const check = checkPublicCorpusSubject(options.corpus, subjectRepo, subjectCommit);
      if (!check.ok) out.push(`$.subject: ${check.why}`);
    }
  }

  const manifest = value['fullReachManifest'];
  if (manifest === undefined || manifest === null) {
    out.push('$.fullReachManifest: required for budget-matched arm (must run on the verified full-reach public-corpus copy)');
  } else {
    for (const problem of fullReachManifestRefusals(manifest, options.corpus)) {
      out.push(`$.fullReachManifest (${problem})`);
    }
    if (isRecord(manifest) && isRecord(manifest['subject']) && subjectRepo !== undefined && subjectCommit !== undefined) {
      if (manifest['subject']['repository'] !== subjectRepo || manifest['subject']['commit'] !== subjectCommit) {
        out.push('$.fullReachManifest.subject: must match record subject');
      }
    }
  }

  const derived = deriveBudgetFromSessionUsage(value['dossierSessionUsage']);
  if (!derived.ok) {
    out.push(`$.dossierSessionUsage: ${derived.why}`);
  } else {
    const declared = value['budgetCeiling'];
    const cProblem = ceilingRefusal(declared);
    if (cProblem !== undefined) {
      out.push(`$.budgetCeiling: ${cProblem}`);
    } else {
      const typedCeiling = declared as DossierBudgetCeiling;
      if (typedCeiling.maxTokens !== derived.ceiling.maxTokens) {
        out.push(`$.budgetCeiling.maxTokens: expected ${derived.ceiling.maxTokens} from dossierSessionUsage, got ${typedCeiling.maxTokens}`);
      }
      if (typedCeiling.maxWallMs !== derived.ceiling.maxWallMs) {
        out.push(`$.budgetCeiling.maxWallMs: expected ${derived.ceiling.maxWallMs} from dossierSessionUsage, got ${typedCeiling.maxWallMs}`);
      }
    }
  }

  const turns = value['turns'];
  if (!Array.isArray(turns) || turns.length === 0) {
    out.push('$.turns: must be a non-empty list of turns starting with the initial prompt');
  } else if (derived.ok) {
    const init = createBudgetMatchedTracker(derived.ceiling);
    if (!init.ok) {
      out.push(`$.budgetCeiling: ${init.why}`);
    } else {
      let state = init.state;
      let replayOk = true;
      for (let i = 0; i < turns.length; i += 1) {
        const admitted = admitBudgetMatchedTurn(state, turns[i]);
        if (!admitted.ok) {
          out.push(`$.turns[${i}]: ${admitted.why}`);
          replayOk = false;
          break;
        }
        state = admitted.state;
      }
      if (replayOk) {
        const totals = value['totals'];
        if (!isRecord(totals) || !isPositiveSafeInteger(totals['tokens']) || !isPositiveSafeInteger(totals['wallMs'])) {
          out.push('$.totals: tokens and wallMs must be positive safe integers');
        } else {
          if (totals['tokens'] !== state.cumulativeTokens) {
            out.push(`$.totals.tokens: expected cumulative turn sum ${state.cumulativeTokens}, got ${totals['tokens']}`);
          }
          if (totals['wallMs'] !== state.cumulativeWallMs) {
            out.push(`$.totals.wallMs: expected cumulative wall-time sum ${state.cumulativeWallMs}, got ${totals['wallMs']}`);
          }
        }
      }
    }
  }

  return out;
}

/** Validates a completed `budget-matched` arm record and returns its verified ceiling and cumulative totals. */
export function validateBudgetMatchedRecord(
  value: unknown,
  options: { readonly corpus?: Corpus } = {},
): BudgetMatchedValidationResult {
  const refusals = budgetMatchedRecordRefusals(value, options);
  if (refusals.length > 0) return { ok: false, refusals };
  const record = value as BudgetMatchedArmRecord;
  const derived = deriveBudgetFromSessionUsage(record.dossierSessionUsage);
  if (!derived.ok) return { ok: false, refusals: [`$.dossierSessionUsage: ${derived.why}`] };
  return {
    ok: true,
    record,
    ceiling: derived.ceiling,
    totals: {
      tokens: record.totals.tokens,
      wallMs: record.totals.wallMs,
      turns: record.turns.length,
    },
  };
}

// ---- Part 2: Corpus aggregation rule and deterministic scorer ----

export type CorpusPassScope =
  | 'public-corpus'
  | 'full-corpus'
  | { readonly kind: 'declared-subset'; readonly corpusIds: readonly string[] };

export interface CorpusAggregationInput {
  readonly corpus: Corpus;
  readonly opponent: Opponent;
  readonly protocolSha256: string;
  /** Defaults to `'public-corpus'` when omitted. */
  readonly scope?: CorpusPassScope;
  readonly verdicts: readonly BenchmarkVerdictV4[];
}

export type AggregationOutcome = 'win' | 'loss' | 'unresolved';

export interface RepositoryAggregationEntry {
  readonly corpusId: string;
  readonly repository: string;
  readonly commit: string;
  readonly visibility: CorpusEntry['visibility'];
  readonly shape: string;
  readonly runCount: number;
  readonly runs: readonly string[];
  readonly weakerRun: string | null;
  readonly outcome: AggregationOutcome;
  readonly truthLost: boolean;
  readonly truthOpen: boolean;
  readonly why: string;
}

export interface ShapeAggregationEntry {
  readonly shape: string;
  readonly corpusIds: readonly string[];
  readonly outcome: AggregationOutcome;
  readonly repositoriesWon: number;
  readonly repositoriesLost: number;
  readonly repositoriesUnresolved: number;
}

export interface CorpusAggregationVerdict {
  readonly format: typeof CORPUS_AGGREGATION_VERDICT_FORMAT;
  readonly ruleFormat: typeof BUDGET_AGGREGATION_FORMAT;
  readonly protocolSha256: string;
  readonly opponent: Opponent;
  readonly corpus: {
    readonly format: Corpus['format'];
    readonly version: number;
    readonly sealSha256: string;
  };
  readonly scopeKind: 'public-corpus' | 'full-corpus' | 'declared-subset';
  readonly verdict: AggregationOutcome;
  readonly why: string;
  readonly counts: {
    readonly repositoriesInScope: number;
    readonly repositoriesWithAtLeastTwoRuns: number;
    readonly repositoriesMissingOrUnderRun: number;
    readonly repositoriesWon: number;
    readonly repositoriesLost: number;
    readonly repositoriesUnresolved: number;
    readonly totalShapes: number;
    readonly shapesWon: number;
    readonly shapesLost: number;
    readonly shapesUnresolved: number;
  };
  readonly threshold: {
    readonly requiredNumerator: number;
    readonly requiredDenominator: number;
    readonly meetsRequiredShare: boolean;
    readonly requiredShareStillReachable: boolean;
  };
  readonly truthLossRepositories: readonly string[];
  readonly truthOpenRepositories: readonly string[];
  readonly missingOrUnderRunRepositories: readonly string[];
  readonly repositories: readonly RepositoryAggregationEntry[];
  readonly shapes: readonly ShapeAggregationEntry[];
}

export type CorpusAggregationResult =
  | { readonly ok: true; readonly aggregation: CorpusAggregationVerdict }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** Exact rational comparison `won / total >= numerator / denominator` using BigInt cross-multiplication
 * so exact fractions (such as 2/3) never suffer IEEE-754 floating-point drift. */
export function meetsExactShare(
  won: number,
  total: number,
  numerator = AGGREGATION_RULE.requiredShapeWinShare.numerator,
  denominator = AGGREGATION_RULE.requiredShapeWinShare.denominator,
): boolean {
  if (!isNonNegativeSafeInteger(won)) throw new RangeError(`won must be a non-negative safe integer; received ${String(won)}`);
  if (!isPositiveSafeInteger(total)) throw new RangeError(`total must be a positive safe integer; received ${String(total)}`);
  if (won > total) throw new RangeError(`won (${won}) cannot exceed total (${total})`);
  if (!isPositiveSafeInteger(numerator)) throw new RangeError(`numerator must be a positive safe integer; received ${String(numerator)}`);
  if (!isPositiveSafeInteger(denominator)) throw new RangeError(`denominator must be a positive safe integer; received ${String(denominator)}`);
  return BigInt(won) * BigInt(denominator) >= BigInt(numerator) * BigInt(total);
}

function validateDimensionList(value: unknown, at: string, out: string[]): Dimension[] | undefined {
  if (!Array.isArray(value) || !value.every(isDimension)) {
    out.push(`${at}: must be an array of valid dimensions (${DIMENSIONS.join(', ')})`);
    return undefined;
  }
  if (new Set(value).size !== value.length) {
    out.push(`${at}: must not contain duplicate dimensions`);
    return undefined;
  }
  return value;
}

function sameDimensionSet(actual: readonly Dimension[], expected: readonly Dimension[]): boolean {
  return actual.length === expected.length && expected.every((dim) => actual.includes(dim));
}

function validatePerRunVerdict(
  verdict: unknown,
  expectedOpponent: Opponent,
  expectedProtocolSha256: string,
  at: string,
  out: string[],
): boolean {
  const before = out.length;
  if (!isRecord(verdict)) {
    out.push(`${at}: must be a BenchmarkVerdictV4 object`);
    return false;
  }
  if (verdict['format'] !== BENCHMARK_VERDICT_FORMAT_V4) {
    out.push(`${at}.format: expected ${BENCHMARK_VERDICT_FORMAT_V4}`);
  }
  if (!isPlainOpponent(verdict['opponent'])) {
    out.push(`${at}.opponent: must be one of ${PLAIN_OPPONENT_ARMS.join(', ')}`);
  } else if (verdict['opponent'] !== expectedOpponent) {
    out.push(`${at}.opponent: mixed opponent arm (${verdict['opponent']} inside ${expectedOpponent} aggregation)`);
  }
  if (verdict['protocolSha256'] !== expectedProtocolSha256) {
    out.push(`${at}.protocolSha256: must match aggregation protocolSha256`);
  }
  if (typeof verdict['run'] !== 'string' || verdict['run'].length === 0) {
    out.push(`${at}.run: must be a non-empty run identifier`);
  }
  const subject = verdict['subject'];
  if (!isRecord(subject) || typeof subject['repository'] !== 'string' || subject['repository'].length === 0
    || typeof subject['commit'] !== 'string' || !HEX40.test(subject['commit'])) {
    out.push(`${at}.subject: must name a repository URL and 40-character lower-case hex commit`);
  }

  const verdictOutcome = verdict['verdict'];
  const validOutcome = verdictOutcome === 'win' || verdictOutcome === 'loss' || verdictOutcome === 'unresolved';
  if (!validOutcome) {
    out.push(`${at}.verdict: must be win, loss, or unresolved`);
  }

  const reported = verdict['reported'];
  if (!isRecord(reported) || !isRecord(reported['artifactAlone']) || !isRecord(reported['artifactAlone']['polaris'])
    || !isRecord(reported['claimErrorRate'])) {
    out.push(`${at}.reported: must carry artifactAlone.polaris and claimErrorRate`);
  } else {
    const comp = reported['artifactAlone']['polaris']['comprehension'];
    const err = reported['claimErrorRate']['polaris'];
    if (comp !== null && (typeof comp !== 'number' || !Number.isFinite(comp) || comp < 0 || comp > 1)) {
      out.push(`${at}.reported.artifactAlone.polaris.comprehension: must be a finite number in [0, 1] or null`);
    }
    if (err !== null && (typeof err !== 'number' || !Number.isFinite(err) || err < 0 || err > 1)) {
      out.push(`${at}.reported.claimErrorRate.polaris: must be a finite number in [0, 1] or null`);
    }
  }

  const lost = validateDimensionList(verdict['lost'], `${at}.lost`, out);
  const open = validateDimensionList(verdict['open'], `${at}.open`, out);

  const terms = verdict['terms'];
  if (!isRecord(terms)) {
    out.push(`${at}.terms: must be an object covering all five dimensions`);
    return false;
  }
  const unexpected = Object.keys(terms).filter((key) => !isDimension(key));
  if (unexpected.length > 0) {
    out.push(`${at}.terms: unexpected dimension(s): ${unexpected.sort().join(', ')}`);
  }

  const outcomes = new Map<Dimension, TermOutcome>();
  let allTermsValid = unexpected.length === 0;
  for (const dimension of DIMENSIONS) {
    const term = terms[dimension];
    if (!isRecord(term)) {
      out.push(`${at}.terms.${dimension}: missing or not an object`);
      allTermsValid = false;
      continue;
    }
    if (!isTermOutcome(term['outcome'])) {
      out.push(`${at}.terms.${dimension}.outcome: must be one of ${TERM_OUTCOMES.join(', ')}`);
      allTermsValid = false;
    } else {
      outcomes.set(dimension, term['outcome']);
    }
    if (typeof term['why'] !== 'string' || term['why'].length === 0) {
      out.push(`${at}.terms.${dimension}.why: must be a non-empty string`);
      allTermsValid = false;
    }
    const expectedAgainst = OPPONENT_DIMENSIONS.has(dimension) ? expectedOpponent : 'source-reader';
    if (term['against'] !== expectedAgainst) {
      out.push(`${at}.terms.${dimension}.against: expected ${expectedAgainst}, got ${String(term['against'])}`);
      allTermsValid = false;
    }
  }

  if (allTermsValid) {
    const expectedLost = DIMENSIONS.filter((dimension) => outcomes.get(dimension) === 'loss');
    const expectedOpen = DIMENSIONS.filter((dimension) => {
      const o = outcomes.get(dimension);
      return o === 'unresolved' || o === 'unknown';
    });
    if (lost !== undefined && !sameDimensionSet(lost, expectedLost)) {
      out.push(`${at}.lost: must match dimensions with outcome loss (${expectedLost.join(', ') || 'none'})`);
    }
    if (open !== undefined && !sameDimensionSet(open, expectedOpen)) {
      out.push(`${at}.open: must match dimensions with outcome unresolved or unknown (${expectedOpen.join(', ') || 'none'})`);
    }
    const expectedVerdict: AggregationOutcome =
      expectedLost.length > 0 ? 'loss' : expectedOpen.length > 0 ? 'unresolved' : 'win';
    if (validOutcome && verdictOutcome !== expectedVerdict) {
      out.push(`${at}.verdict: expected ${expectedVerdict} from terms, got ${String(verdictOutcome)}`);
    }
  }

  return out.length === before;
}

function resolveScopedEntries(
  corpus: Corpus,
  opponent: Opponent,
  scope: unknown,
  out: string[],
): { readonly kind: 'public-corpus' | 'full-corpus' | 'declared-subset'; readonly entries: readonly CorpusEntry[] } | undefined {
  const effective = scope === undefined ? 'public-corpus' : scope;
  const publicOnly = (PUBLIC_ONLY_OPPONENTS as readonly string[]).includes(opponent);

  let kind: 'public-corpus' | 'full-corpus' | 'declared-subset';
  let selected: CorpusEntry[];

  if (effective === 'public-corpus') {
    kind = 'public-corpus';
    selected = corpus.entries.filter((entry) => entry.visibility === 'public');
  } else if (effective === 'full-corpus') {
    kind = 'full-corpus';
    selected = [...corpus.entries];
  } else if (isRecord(effective) && effective['kind'] === 'declared-subset' && Array.isArray(effective['corpusIds'])) {
    kind = 'declared-subset';
    const rawIds = effective['corpusIds'] as readonly unknown[];
    const seen = new Set<string>();
    const byId = new Map(corpus.entries.map((entry) => [entry.id, entry]));
    selected = [];
    for (let i = 0; i < rawIds.length; i += 1) {
      const id = rawIds[i];
      if (typeof id !== 'string' || id.length === 0) {
        out.push(`$.scope.corpusIds[${i}]: must be a non-empty corpus entry id`);
        continue;
      }
      if (seen.has(id)) {
        out.push(`$.scope.corpusIds[${i}]: duplicate corpus id ${id}`);
        continue;
      }
      seen.add(id);
      const entry = byId.get(id);
      if (entry === undefined) {
        out.push(`$.scope.corpusIds[${i}]: unknown corpus id ${id}`);
        continue;
      }
      selected.push(entry);
    }
    // Keep deterministic corpus order.
    const order = new Map(corpus.entries.map((entry, idx) => [entry.id, idx]));
    selected.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  } else {
    out.push('$.scope: must be "public-corpus", "full-corpus", or { kind: "declared-subset", corpusIds }');
    return undefined;
  }

  if (publicOnly) {
    const nonPublic = selected.filter((entry) => entry.visibility !== 'public');
    if (nonPublic.length > 0) {
      out.push(`$.scope: opponent ${opponent} permits public corpus repositories only; non-public entries in scope: ${nonPublic.map((e) => e.id).join(', ')}`);
    }
  }

  if (selected.length < AGGREGATION_RULE.minRepositories) {
    out.push(`$.scope: no single-repository claim allowed; a corpus pass requires at least ${AGGREGATION_RULE.minRepositories} repositories (${selected.length} in scope)`);
  }

  const distinctShapes = new Set(selected.map((entry) => entry.shape));
  if (distinctShapes.size < AGGREGATION_RULE.minDistinctShapes) {
    out.push(`$.scope: a corpus pass requires at least ${AGGREGATION_RULE.minDistinctShapes} distinct repository shapes (${distinctShapes.size} in scope)`);
  }

  return { kind, entries: selected };
}

/** Deterministic corpus-level benchmark aggregation scorer. Enforces every clause of R1's frozen
 * aggregation rule:
 * - committed sealed corpus binding and public-only scope enforcement for `full-reach` / `budget-matched`;
 * - no single-repository claim (refused if <2 repositories or <2 distinct shapes in scope);
 * - strict per-run verdict validation, zero mixed opponent arms, zero duplicate run IDs, zero unknown subjects;
 * - >=2 distinct dossier runs per repository with the weaker run governing (`subjectVerdict`);
 * - shape-level aggregation with exact integer cross-multiplication against the frozen 2/3 threshold;
 * - zero truth losses allowed; missing or unscored repositories stay `unresolved` and are never counted as wins (VIS-2). */
export function scoreCorpusAggregation(value: unknown): CorpusAggregationResult {
  if (!isRecord(value)) return { ok: false, refusals: ['$: aggregation input must be a JSON object'] };
  const refusals: string[] = [];

  const corpusRaw = value['corpus'];
  const cProblems = corpusRefusals(corpusRaw);
  let corpus: Corpus | undefined;
  if (cProblems.length > 0) {
    refusals.push(`$.corpus: ${cProblems[0]}`);
  } else {
    const typed = corpusRaw as Corpus;
    if (typed.seal.sha256 !== corpusSeal(typed)) {
      refusals.push('$.corpus: corpus seal digest does not match its sealed members');
    } else {
      corpus = typed;
    }
  }

  const opponentRaw = value['opponent'];
  if (!isPlainOpponent(opponentRaw)) {
    refusals.push(`$.opponent: must be one of ${PLAIN_OPPONENT_ARMS.join(', ')}`);
  }
  const protocolSha256 = value['protocolSha256'];
  if (typeof protocolSha256 !== 'string' || !HEX64.test(protocolSha256)) {
    refusals.push('$.protocolSha256: must be 64 lower-case hex digits');
  }

  const scoped = corpus !== undefined && isPlainOpponent(opponentRaw)
    ? resolveScopedEntries(corpus, opponentRaw, value['scope'], refusals)
    : undefined;

  const verdictsRaw = value['verdicts'];
  if (!Array.isArray(verdictsRaw)) {
    refusals.push('$.verdicts: must be an array of BenchmarkVerdictV4 records');
  }

  if (refusals.length > 0 || corpus === undefined || scoped === undefined || !isPlainOpponent(opponentRaw) || typeof protocolSha256 !== 'string' || !Array.isArray(verdictsRaw)) {
    return { ok: false, refusals };
  }

  const bySubjectKey = new Map<string, CorpusEntry>();
  for (const entry of scoped.entries) {
    bySubjectKey.set(`${entry.repository}\0${entry.commit}`, entry);
  }

  const verdictsByCorpusId = new Map<string, BenchmarkVerdictV4[]>();
  const seenRunKeys = new Set<string>();

  for (let i = 0; i < verdictsRaw.length; i += 1) {
    const item = verdictsRaw[i];
    const at = `$.verdicts[${i}]`;
    const ok = validatePerRunVerdict(item, opponentRaw, protocolSha256, at, refusals);
    if (!ok) continue;
    const typed = item as BenchmarkVerdictV4;
    const subjectKey = `${typed.subject.repository}\0${typed.subject.commit}`;
    const entry = bySubjectKey.get(subjectKey);
    if (entry === undefined) {
      refusals.push(`${at}.subject: ${typed.subject.repository}@${typed.subject.commit} is not in the declared corpus pass scope`);
      continue;
    }
    const runKey = `${entry.id}\0${typed.run}`;
    if (seenRunKeys.has(runKey)) {
      refusals.push(`${at}.run: duplicate run id ${typed.run} for corpus entry ${entry.id}`);
      continue;
    }
    seenRunKeys.add(runKey);
    const list = verdictsByCorpusId.get(entry.id) ?? [];
    list.push(typed);
    verdictsByCorpusId.set(entry.id, list);
  }

  if (refusals.length > 0) return { ok: false, refusals };

  const repositories: RepositoryAggregationEntry[] = [];
  for (const entry of scoped.entries) {
    const list = verdictsByCorpusId.get(entry.id) ?? [];
    const sortedRuns = [...list].sort((a, b) => compareCodeUnits(a.run, b.run));
    const runIds = sortedRuns.map((v) => v.run);
    const truthLost = sortedRuns.some((v) => v.terms.truth.outcome === 'loss');

    if (sortedRuns.length < AGGREGATION_RULE.minRunsPerRepository) {
      repositories.push({
        corpusId: entry.id,
        repository: entry.repository,
        commit: entry.commit,
        visibility: entry.visibility,
        shape: entry.shape,
        runCount: sortedRuns.length,
        runs: runIds,
        weakerRun: null,
        outcome: 'unresolved',
        truthLost,
        truthOpen: !truthLost,
        why: sortedRuns.length === 0
          ? `no dossier runs recorded (0 of at least ${AGGREGATION_RULE.minRunsPerRepository} required)`
          : `fewer than ${AGGREGATION_RULE.minRunsPerRepository} distinct dossier runs recorded (${sortedRuns.length}); a single run is one draw`,
      });
      continue;
    }

    const sub = subjectVerdict(sortedRuns);
    if (!sub.ok) {
      return { ok: false, refusals: sub.refusals.map((r) => `${entry.id}: ${r}`) };
    }
    const truthOpen = !truthLost && sortedRuns.some(
      (v) => v.terms.truth.outcome === 'unknown' || v.terms.truth.outcome === 'unresolved',
    );
    repositories.push({
      corpusId: entry.id,
      repository: entry.repository,
      commit: entry.commit,
      visibility: entry.visibility,
      shape: entry.shape,
      runCount: sortedRuns.length,
      runs: sub.runs,
      weakerRun: sub.weaker,
      outcome: sub.verdict.verdict,
      truthLost,
      truthOpen,
      why: `weaker of ${sortedRuns.length} runs is ${sub.weaker} (${sub.verdict.verdict})`,
    });
  }

  // Group repository outcomes by shape in deterministic code-unit order.
  const byShape = new Map<string, RepositoryAggregationEntry[]>();
  for (const repo of repositories) {
    const list = byShape.get(repo.shape) ?? [];
    list.push(repo);
    byShape.set(repo.shape, list);
  }
  const sortedShapeNames = [...byShape.keys()].sort(compareCodeUnits);
  const shapes: ShapeAggregationEntry[] = sortedShapeNames.map((shape) => {
    const members = byShape.get(shape)!;
    const repositoriesWon = members.filter((m) => m.outcome === 'win').length;
    const repositoriesLost = members.filter((m) => m.outcome === 'loss').length;
    const repositoriesUnresolved = members.filter((m) => m.outcome === 'unresolved').length;
    const outcome: AggregationOutcome =
      repositoriesLost > 0 ? 'loss' : repositoriesUnresolved > 0 ? 'unresolved' : 'win';
    return {
      shape,
      corpusIds: members.map((m) => m.corpusId),
      outcome,
      repositoriesWon,
      repositoriesLost,
      repositoriesUnresolved,
    };
  });

  const totalShapes = shapes.length;
  const shapesWon = shapes.filter((s) => s.outcome === 'win').length;
  const shapesLost = shapes.filter((s) => s.outcome === 'loss').length;
  const shapesUnresolved = shapes.filter((s) => s.outcome === 'unresolved').length;

  const { numerator, denominator } = AGGREGATION_RULE.requiredShapeWinShare;
  const meetsRequiredShare = meetsExactShare(shapesWon, totalShapes, numerator, denominator);
  const requiredShareStillReachable = meetsExactShare(shapesWon + shapesUnresolved, totalShapes, numerator, denominator);

  const truthLossRepositories = repositories.filter((r) => r.truthLost).map((r) => r.corpusId);
  const truthOpenRepositories = repositories.filter((r) => r.truthOpen).map((r) => r.corpusId);
  const missingOrUnderRunRepositories = repositories
    .filter((r) => r.runCount < AGGREGATION_RULE.minRunsPerRepository)
    .map((r) => r.corpusId);

  let verdict: AggregationOutcome;
  let why: string;
  if (truthLossRepositories.length > 0) {
    verdict = 'loss';
    why = `truth term lost on ${truthLossRepositories.length} repository(ies): ${truthLossRepositories.join(', ')}`;
  } else if (!requiredShareStillReachable) {
    verdict = 'loss';
    why = `at most ${shapesWon + shapesUnresolved}/${totalShapes} shapes can win (${shapesLost} lost), below required ${numerator}/${denominator}`;
  } else if (missingOrUnderRunRepositories.length > 0) {
    verdict = 'unresolved';
    why = `${missingOrUnderRunRepositories.length} repository(ies) have fewer than ${AGGREGATION_RULE.minRunsPerRepository} runs (${missingOrUnderRunRepositories.join(', ')}); missing or single-run repositories are never counted as wins`;
  } else if (truthOpenRepositories.length > 0) {
    verdict = 'unresolved';
    why = `truth term is unresolved or unknown on ${truthOpenRepositories.length} repository(ies): ${truthOpenRepositories.join(', ')}`;
  } else if (meetsRequiredShare) {
    verdict = 'win';
    why = `won ${shapesWon}/${totalShapes} shapes (>= ${numerator}/${denominator}) across ${repositories.length} repositories with >=${AGGREGATION_RULE.minRunsPerRepository} runs each and zero truth losses`;
  } else {
    verdict = 'unresolved';
    why = `won ${shapesWon}/${totalShapes} shapes (below required ${numerator}/${denominator}, with ${shapesUnresolved} shape(s) still unresolved)`;
  }

  return {
    ok: true,
    aggregation: {
      format: CORPUS_AGGREGATION_VERDICT_FORMAT,
      ruleFormat: BUDGET_AGGREGATION_FORMAT,
      protocolSha256,
      opponent: opponentRaw,
      corpus: {
        format: corpus.format,
        version: corpus.version,
        sealSha256: corpus.seal.sha256,
      },
      scopeKind: scoped.kind,
      verdict,
      why,
      counts: {
        repositoriesInScope: repositories.length,
        repositoriesWithAtLeastTwoRuns: repositories.length - missingOrUnderRunRepositories.length,
        repositoriesMissingOrUnderRun: missingOrUnderRunRepositories.length,
        repositoriesWon: repositories.filter((r) => r.outcome === 'win').length,
        repositoriesLost: repositories.filter((r) => r.outcome === 'loss').length,
        repositoriesUnresolved: repositories.filter((r) => r.outcome === 'unresolved').length,
        totalShapes,
        shapesWon,
        shapesLost,
        shapesUnresolved,
      },
      threshold: {
        requiredNumerator: numerator,
        requiredDenominator: denominator,
        meetsRequiredShare,
        requiredShareStillReachable,
      },
      truthLossRepositories,
      truthOpenRepositories,
      missingOrUnderRunRepositories,
      repositories,
      shapes,
    },
  };
}

/** Typed convenience entry point for evaluating a corpus pass under the frozen aggregation rule. */
export function evaluateCorpusPass(input: CorpusAggregationInput): CorpusAggregationResult {
  return scoreCorpusAggregation(input);
}
