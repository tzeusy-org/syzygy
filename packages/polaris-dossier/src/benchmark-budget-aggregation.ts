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

const SESSION_USAGE_KEYS: ReadonlySet<string> = new Set(['format', 'basis', 'money', 'label', 'sessions', 'total', 'why']);
const SESSION_USAGE_TOTAL_KEYS: ReadonlySet<string> = new Set(['responses', 'tokens', 'spanMs', 'model']);
const SESSION_USAGE_TOKENS_KEYS: ReadonlySet<string> = new Set([...TOKEN_FIELDS, 'total']);
const COUNT_COUNTED_KEYS: ReadonlySet<string> = new Set(['state', 'value']);
const SPAN_MEASURED_KEYS: ReadonlySet<string> = new Set(['state', 'ms']);
const CEILING_KEYS: ReadonlySet<string> = new Set(['maxTokens', 'maxWallMs', 'label', 'basis']);
const TRACKER_STATE_KEYS: ReadonlySet<string> = new Set([
  'ceiling',
  'turns',
  'cumulativeTokens',
  'cumulativeWallMs',
  'remainingTokens',
  'remainingWallMs',
]);
const PROJECTED_USAGE_KEYS: ReadonlySet<string> = new Set(['tokens', 'wallMs']);
const TURN_KEYS: ReadonlySet<string> = new Set(['turnIndex', 'kind', 'tokens', 'wallMs']);
const SUBJECT_KEYS: ReadonlySet<string> = new Set(['repository', 'commit']);
const TOTALS_KEYS: ReadonlySet<string> = new Set(['tokens', 'wallMs']);
const RECORD_KEYS: ReadonlySet<string> = new Set([
  'format',
  'arm',
  'subject',
  'dossierRun',
  'dossierSessionUsage',
  'budgetCeiling',
  'fullReachManifest',
  'turns',
  'totals',
]);
const RECORD_OPTIONS_KEYS: ReadonlySet<string> = new Set(['corpus']);
const DECLARED_SUBSET_KEYS: ReadonlySet<string> = new Set(['kind', 'corpusIds']);
const AGGREGATION_INPUT_KEYS: ReadonlySet<string> = new Set(['corpus', 'opponent', 'protocolSha256', 'scope', 'verdicts']);
const VERDICT_V4_KEYS: ReadonlySet<string> = new Set([
  'format',
  'protocolSha256',
  'subject',
  'run',
  'opponent',
  'verdict',
  'lost',
  'open',
  'terms',
  'reported',
]);
const VERDICT_TERM_KEYS: ReadonlySet<string> = new Set(['outcome', 'why', 'against']);
const VERDICT_REPORTED_KEYS: ReadonlySet<string> = new Set([
  'artifactAlone',
  'claimErrorRate',
  'derivedShown',
  'truthIfDerivedCounted',
  'sensitivity',
  'truthUpperBound',
  'claimsForMargin',
  'cost',
  'label',
]);
const ARM_PAIR_KEYS: ReadonlySet<string> = new Set(['polaris', 'opponent']);
const ARTIFACT_ALONE_REPORTED_KEYS: ReadonlySet<string> = new Set(['comprehension', 'depth', 'tasks', 'notStated', 'words']);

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

/** Accepts only plain JSON-like objects (Object.prototype or null prototype), rejecting class instances,
 * Maps, Sets, Dates, RegExps, and custom prototypes. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Reads an own enumerable or non-enumerable property without walking the prototype chain. */
function ownProp(obj: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

/** Returns any own enumerable keys not in `allowed`, sorted in code-unit order. */
function unexpectedKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>): string[] {
  return Object.keys(obj).filter((key) => !allowed.has(key)).sort(compareCodeUnits);
}

/** Deep-clones plain JSON values into fresh objects/arrays so post-validation caller mutations cannot
 * alter validated outputs (TOCTOU defense). */
function clonePlainValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => clonePlainValue(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      copy[key] = clonePlainValue(value[key]);
    }
    return copy as T;
  }
  return value;
}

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
 * non-finite, non-integer, omits any of the four counted token fields, carries unexpected keys, or disagrees
 * with the sum of the four counted token fields (VIS-2). */
export function deriveBudgetFromSessionUsage(sessionUsage: unknown): BudgetDerivationResult {
  const unknown = (why: string): BudgetDerivationResult => ({ ok: false, status: 'unknown', why });
  if (!isPlainObject(sessionUsage)) return unknown('dossier sessionUsage is missing or not a plain JSON object');
  const extraTop = unexpectedKeys(sessionUsage, SESSION_USAGE_KEYS);
  if (extraTop.length > 0) {
    return unknown(`dossier sessionUsage contains unexpected key(s): ${extraTop.join(', ')}`);
  }
  if (ownProp(sessionUsage, 'format') !== SESSION_USAGE_FORMAT) {
    return unknown(`dossier sessionUsage format must be ${SESSION_USAGE_FORMAT}`);
  }
  const label = ownProp(sessionUsage, 'label');
  if (label === 'Unknown') {
    const whyVal = ownProp(sessionUsage, 'why');
    const reason = typeof whyVal === 'string' && whyVal.length > 0 ? whyVal : 'unspecified';
    return unknown(`dossier sessionUsage is Unknown (${reason})`);
  }
  if (label !== 'Inferred') {
    return unknown(`dossier sessionUsage has unsupported label ${String(label)}`);
  }

  const total = ownProp(sessionUsage, 'total');
  if (!isPlainObject(total)) return unknown('dossier sessionUsage.total is missing or not a plain object');
  const extraTotal = unexpectedKeys(total, SESSION_USAGE_TOTAL_KEYS);
  if (extraTotal.length > 0) {
    return unknown(`dossier sessionUsage.total contains unexpected key(s): ${extraTotal.join(', ')}`);
  }

  const tokens = ownProp(total, 'tokens');
  if (!isPlainObject(tokens)) return unknown('dossier sessionUsage.total.tokens is missing or not a plain object');
  const extraTokenKeys = unexpectedKeys(tokens, SESSION_USAGE_TOKENS_KEYS);
  if (extraTokenKeys.length > 0) {
    return unknown(`dossier sessionUsage.total.tokens contains unexpected key(s): ${extraTokenKeys.join(', ')}`);
  }

  const totalTokens = ownProp(tokens, 'total');
  if (!isPlainObject(totalTokens)) return unknown('dossier sessionUsage.total.tokens.total is missing or not a plain object');
  const totalTokenState = ownProp(totalTokens, 'state');
  if (totalTokenState === 'unknown') {
    const whyVal = ownProp(totalTokens, 'why');
    const reason = typeof whyVal === 'string' && whyVal.length > 0 ? whyVal : 'unspecified';
    return unknown(`dossier recorded token total is Unknown (${reason})`);
  }
  if (totalTokenState !== 'counted') {
    return unknown('dossier recorded token total must have state "counted"');
  }
  const extraTotalCountKeys = unexpectedKeys(totalTokens, COUNT_COUNTED_KEYS);
  if (extraTotalCountKeys.length > 0) {
    return unknown(`dossier sessionUsage.total.tokens.total contains unexpected key(s): ${extraTotalCountKeys.join(', ')}`);
  }
  const maxTokens = ownProp(totalTokens, 'value');
  if (!isPositiveSafeInteger(maxTokens)) {
    return unknown('dossier recorded token total must be a counted positive safe integer');
  }

  // Require ALL four component token fields as own properties and reconcile their sum unconditionally.
  let componentSum = 0;
  for (const field of TOKEN_FIELDS) {
    if (!Object.hasOwn(tokens, field)) {
      return unknown(`dossier sessionUsage.total.tokens.${field} is missing`);
    }
    const entry = tokens[field];
    if (!isPlainObject(entry)) {
      return unknown(`dossier sessionUsage.total.tokens.${field} is not a plain object`);
    }
    const state = ownProp(entry, 'state');
    if (state === 'unknown') {
      return unknown(`dossier sessionUsage.total.tokens.${field} is Unknown`);
    }
    if (state !== 'counted') {
      return unknown(`dossier sessionUsage.total.tokens.${field} must have state "counted"`);
    }
    const extraFieldKeys = unexpectedKeys(entry, COUNT_COUNTED_KEYS);
    if (extraFieldKeys.length > 0) {
      return unknown(`dossier sessionUsage.total.tokens.${field} contains unexpected key(s): ${extraFieldKeys.join(', ')}`);
    }
    const fieldVal = ownProp(entry, 'value');
    if (!isNonNegativeSafeInteger(fieldVal)) {
      return unknown(`dossier sessionUsage.total.tokens.${field} must be a counted non-negative safe integer`);
    }
    if (!Number.isSafeInteger(componentSum + fieldVal)) {
      return unknown('dossier component token sum exceeds safe integer range');
    }
    componentSum += fieldVal;
  }
  if (componentSum !== maxTokens) {
    return unknown(`dossier token total (${maxTokens}) disagrees with sum of token fields (${componentSum})`);
  }

  const spanMs = ownProp(total, 'spanMs');
  if (!isPlainObject(spanMs)) return unknown('dossier sessionUsage.total.spanMs is missing or not a plain object');
  const spanState = ownProp(spanMs, 'state');
  if (spanState === 'unknown') {
    const whyVal = ownProp(spanMs, 'why');
    const reason = typeof whyVal === 'string' && whyVal.length > 0 ? whyVal : 'unspecified';
    return unknown(`dossier recorded wall-time span is Unknown (${reason})`);
  }
  if (spanState !== 'measured') {
    return unknown('dossier recorded wall-time span must have state "measured"');
  }
  const extraSpanKeys = unexpectedKeys(spanMs, SPAN_MEASURED_KEYS);
  if (extraSpanKeys.length > 0) {
    return unknown(`dossier sessionUsage.total.spanMs contains unexpected key(s): ${extraSpanKeys.join(', ')}`);
  }
  const maxWallMs = ownProp(spanMs, 'ms');
  if (!isPositiveSafeInteger(maxWallMs)) {
    return unknown('dossier recorded wall-time span must be a measured positive safe integer in milliseconds');
  }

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
  if (!isPlainObject(ceiling)) return 'budget ceiling must be a plain object';
  const extra = unexpectedKeys(ceiling, CEILING_KEYS);
  if (extra.length > 0) return `budget ceiling contains unexpected key(s): ${extra.join(', ')}`;
  if (!isPositiveSafeInteger(ownProp(ceiling, 'maxTokens'))) return 'budget ceiling maxTokens must be a positive safe integer';
  if (!isPositiveSafeInteger(ownProp(ceiling, 'maxWallMs'))) return 'budget ceiling maxWallMs must be a positive safe integer';
  if (ownProp(ceiling, 'label') !== 'Inferred') return 'budget ceiling label must be Inferred';
  if (ownProp(ceiling, 'basis') !== 'dossier-session-usage') return 'budget ceiling basis must be dossier-session-usage';
  return undefined;
}

function turnRefusal(turn: unknown, expectedIndex: number): string | undefined {
  if (!isPlainObject(turn)) return `turn ${expectedIndex} must be a plain JSON object`;
  const extra = unexpectedKeys(turn, TURN_KEYS);
  if (extra.length > 0) return `turn ${expectedIndex} contains unexpected key(s): ${extra.join(', ')}`;
  const expectedKind: BudgetMatchedTurnKind = expectedIndex === 0 ? 'initial' : 'follow-up';
  if (ownProp(turn, 'turnIndex') !== expectedIndex) {
    return `turnIndex must be ${expectedIndex}, got ${String(ownProp(turn, 'turnIndex'))}`;
  }
  if (ownProp(turn, 'kind') !== expectedKind) {
    return `turn ${expectedIndex} kind must be ${expectedKind}, got ${String(ownProp(turn, 'kind'))}`;
  }
  if (!isPositiveSafeInteger(ownProp(turn, 'tokens'))) {
    return `turn ${expectedIndex} tokens must be a positive safe integer`;
  }
  if (!isPositiveSafeInteger(ownProp(turn, 'wallMs'))) {
    return `turn ${expectedIndex} wallMs must be a positive safe integer`;
  }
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
  if (!isPlainObject(state)) return 'tracker state must be a plain object';
  const extra = unexpectedKeys(state, TRACKER_STATE_KEYS);
  if (extra.length > 0) return `tracker state contains unexpected key(s): ${extra.join(', ')}`;

  const ceilingVal = ownProp(state, 'ceiling');
  const cProblem = ceilingRefusal(ceilingVal);
  if (cProblem !== undefined) return cProblem;
  const ceiling = ceilingVal as DossierBudgetCeiling;

  const turnsVal = ownProp(state, 'turns');
  if (!Array.isArray(turnsVal)) return 'tracker state turns must be an array';

  const cumulativeTokens = ownProp(state, 'cumulativeTokens');
  const cumulativeWallMs = ownProp(state, 'cumulativeWallMs');
  if (!isNonNegativeSafeInteger(cumulativeTokens)) return 'tracker cumulativeTokens must be a non-negative safe integer';
  if (!isNonNegativeSafeInteger(cumulativeWallMs)) return 'tracker cumulativeWallMs must be a non-negative safe integer';

  let sumTokens = 0;
  let sumWallMs = 0;
  for (let i = 0; i < turnsVal.length; i += 1) {
    const rawTurn: unknown = turnsVal[i];
    const tProblem = turnRefusal(rawTurn, i);
    if (tProblem !== undefined) return `tracker state turns[${i}]: ${tProblem}`;
    const validTurn = rawTurn as BudgetMatchedTurn;
    if (!Number.isSafeInteger(sumTokens + validTurn.tokens) || sumTokens + validTurn.tokens > ceiling.maxTokens) {
      return `tracker state turns[${i}] exceeds token ceiling`;
    }
    if (!Number.isSafeInteger(sumWallMs + validTurn.wallMs) || sumWallMs + validTurn.wallMs > ceiling.maxWallMs) {
      return `tracker state turns[${i}] exceeds wall-time ceiling`;
    }
    sumTokens += validTurn.tokens;
    sumWallMs += validTurn.wallMs;
  }

  if (cumulativeTokens !== sumTokens) {
    return `tracker cumulativeTokens (${cumulativeTokens}) disagrees with sum of turns (${sumTokens})`;
  }
  if (cumulativeWallMs !== sumWallMs) {
    return `tracker cumulativeWallMs (${cumulativeWallMs}) disagrees with sum of turns (${sumWallMs})`;
  }
  if (ownProp(state, 'remainingTokens') !== ceiling.maxTokens - sumTokens) {
    return 'tracker remainingTokens is inconsistent';
  }
  if (ownProp(state, 'remainingWallMs') !== ceiling.maxWallMs - sumWallMs) {
    return 'tracker remainingWallMs is inconsistent';
  }
  return undefined;
}

/** Checks whether the next turn (initial prompt or free follow-up) may be dispatched without exceeding
 * the dossier's recorded token or wall-time ceiling. Fails closed when state is forged/invalid, when either
 * budget is exhausted, or when an optional projected turn cost has unexpected keys or would exceed either ceiling. */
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
    if (!isPlainObject(projected)) return { allow: false, why: 'projected turn usage must be a plain object' };
    const extraProjected = unexpectedKeys(projected, PROJECTED_USAGE_KEYS);
    if (extraProjected.length > 0) {
      return { allow: false, why: `projected turn usage contains unexpected key(s): ${extraProjected.join(', ')}` };
    }
    if (Object.hasOwn(projected, 'tokens') && projected['tokens'] !== undefined) {
      const projTokens = projected['tokens'];
      if (!isNonNegativeSafeInteger(projTokens)) {
        return { allow: false, why: 'projected tokens must be a non-negative safe integer' };
      }
      if (!Number.isSafeInteger(state.cumulativeTokens + projTokens)
        || state.cumulativeTokens + projTokens > state.ceiling.maxTokens) {
        return {
          allow: false,
          why: `projected tokens (${state.cumulativeTokens} + ${projTokens}) would exceed ceiling (${state.ceiling.maxTokens})`,
        };
      }
    }
    if (Object.hasOwn(projected, 'wallMs') && projected['wallMs'] !== undefined) {
      const projWallMs = projected['wallMs'];
      if (!isNonNegativeSafeInteger(projWallMs)) {
        return { allow: false, why: 'projected wallMs must be a non-negative safe integer' };
      }
      if (!Number.isSafeInteger(state.cumulativeWallMs + projWallMs)
        || state.cumulativeWallMs + projWallMs > state.ceiling.maxWallMs) {
        return {
          allow: false,
          why: `projected wall time (${state.cumulativeWallMs} + ${projWallMs} ms) would exceed ceiling (${state.ceiling.maxWallMs} ms)`,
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
 * Strictly refuses forged state, malformed/non-positive/NaN/missing usage counters, unexpected keys,
 * out-of-order turn indices, wrong turn kinds, or any turn whose cumulative tokens or wall time exceeds the ceiling. */
export function admitBudgetMatchedTurn(
  state: BudgetMatchedTrackerState,
  turn: unknown,
): BudgetTurnAdmissionResult {
  const stateProblem = trackerStateRefusal(state);
  if (stateProblem !== undefined) return { ok: false, why: stateProblem };

  const expectedIndex = state.turns.length;
  const tProblem = turnRefusal(turn, expectedIndex);
  if (tProblem !== undefined) return { ok: false, why: tProblem };

  const validTurn = turn as BudgetMatchedTurn;
  const nextTokens = state.cumulativeTokens + validTurn.tokens;
  const nextWallMs = state.cumulativeWallMs + validTurn.wallMs;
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
    turnIndex: validTurn.turnIndex,
    kind: validTurn.kind,
    tokens: validTurn.tokens,
    wallMs: validTurn.wallMs,
  };
  return {
    ok: true,
    state: deepFreeze({
      ceiling: {
        maxTokens: state.ceiling.maxTokens,
        maxWallMs: state.ceiling.maxWallMs,
        label: 'Inferred',
        basis: 'dossier-session-usage',
      },
      turns: [...state.turns.map((t) => ({ ...t })), admitted],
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

export interface BudgetMatchedValidationOptions {
  readonly corpus: Corpus;
}

export type BudgetMatchedValidationResult =
  | {
    readonly ok: true;
    readonly record: BudgetMatchedArmRecord;
    readonly ceiling: DossierBudgetCeiling;
    readonly totals: { readonly tokens: number; readonly wallMs: number; readonly turns: number };
  }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** Validates a completed `budget-matched` plain-arm session record. Fails closed unless a sealed corpus
 * is supplied via `options.corpus`. Enforces:
 * - plain objects with zero unexpected keys across the record and all nested structures;
 * - explicit `arm: 'budget-matched'` (never conflated with `equal-reach` or `full-reach`);
 * - public corpus subject eligibility (`checkPublicCorpusSubject`) and verified `fullReachManifest` bound to the same subject;
 * - strict budget derivation from `dossierSessionUsage` matching `budgetCeiling`;
 * - cumulative turn-by-turn token and wall-time compliance with zero overruns or forged totals. */
export function budgetMatchedRecordRefusals(
  value: unknown,
  options: BudgetMatchedValidationOptions,
): string[] {
  const out: string[] = [];

  let validatedCorpus: Corpus | undefined;
  if (!isPlainObject(options)) {
    out.push('options: must be a plain object supplying a sealed corpus ({ corpus })');
  } else {
    const extraOpt = unexpectedKeys(options, RECORD_OPTIONS_KEYS);
    if (extraOpt.length > 0) {
      out.push(`options: unexpected key(s): ${extraOpt.join(', ')}`);
    }
    const rawCorpus = ownProp(options, 'corpus');
    if (rawCorpus === undefined) {
      out.push('options.corpus: required sealed corpus document (public corpus eligibility cannot be skipped)');
    } else {
      const cProblems = corpusRefusals(rawCorpus);
      if (cProblems.length > 0) {
        out.push(`options.corpus: ${cProblems[0]}`);
      } else {
        const typed = rawCorpus as Corpus;
        if (typed.seal.sha256 !== corpusSeal(typed)) {
          out.push('options.corpus: corpus seal digest does not match its sealed members');
        } else {
          validatedCorpus = typed;
        }
      }
    }
  }

  if (!isPlainObject(value)) {
    out.push('$: budget-matched record must be a plain JSON object');
    return out;
  }
  const extraRecord = unexpectedKeys(value, RECORD_KEYS);
  if (extraRecord.length > 0) {
    out.push(`$: unexpected key(s): ${extraRecord.join(', ')}`);
  }

  if (ownProp(value, 'format') !== BUDGET_MATCHED_RECORD_FORMAT) {
    out.push(`$.format: expected ${BUDGET_MATCHED_RECORD_FORMAT}`);
  }
  const arm = ownProp(value, 'arm');
  if (arm !== BUDGET_MATCHED_ARM) {
    out.push(`$.arm: expected ${BUDGET_MATCHED_ARM}, got ${String(arm)}; budget-matched arm must not be conflated with other arms`);
  }
  const dossierRun = ownProp(value, 'dossierRun');
  if (typeof dossierRun !== 'string' || dossierRun.length === 0) {
    out.push('$.dossierRun: must be a non-empty dossier run identifier');
  }

  const subject = ownProp(value, 'subject');
  let subjectRepo: string | undefined;
  let subjectCommit: string | undefined;
  if (!isPlainObject(subject)) {
    out.push('$.subject: must be a plain object naming a repository URL and 40-character lower-case hex commit');
  } else {
    const extraSubject = unexpectedKeys(subject, SUBJECT_KEYS);
    if (extraSubject.length > 0) {
      out.push(`$.subject: unexpected key(s): ${extraSubject.join(', ')}`);
    }
    const repo = ownProp(subject, 'repository');
    const commit = ownProp(subject, 'commit');
    if (typeof repo !== 'string' || repo.length === 0 || typeof commit !== 'string' || !HEX40.test(commit)) {
      out.push('$.subject: must name a non-empty repository URL and 40-character lower-case hex commit');
    } else {
      subjectRepo = repo;
      subjectCommit = commit;
      if (validatedCorpus !== undefined) {
        const check = checkPublicCorpusSubject(validatedCorpus, subjectRepo, subjectCommit);
        if (!check.ok) out.push(`$.subject: ${check.why}`);
      }
    }
  }

  const manifest = ownProp(value, 'fullReachManifest');
  if (manifest === undefined || manifest === null) {
    out.push('$.fullReachManifest: required for budget-matched arm (must run on the verified full-reach public-corpus copy)');
  } else if (!isPlainObject(manifest)) {
    out.push('$.fullReachManifest: must be a plain JSON object');
  } else {
    for (const problem of fullReachManifestRefusals(manifest, validatedCorpus)) {
      out.push(`$.fullReachManifest (${problem})`);
    }
    const manifestSubject = ownProp(manifest, 'subject');
    if (isPlainObject(manifestSubject) && subjectRepo !== undefined && subjectCommit !== undefined) {
      if (ownProp(manifestSubject, 'repository') !== subjectRepo || ownProp(manifestSubject, 'commit') !== subjectCommit) {
        out.push('$.fullReachManifest.subject: must match record subject');
      }
    }
  }

  const derived = deriveBudgetFromSessionUsage(ownProp(value, 'dossierSessionUsage'));
  if (!derived.ok) {
    out.push(`$.dossierSessionUsage: ${derived.why}`);
  } else {
    const declared = ownProp(value, 'budgetCeiling');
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

  const turns = ownProp(value, 'turns');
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
        const totals = ownProp(value, 'totals');
        if (!isPlainObject(totals)) {
          out.push('$.totals: must be a plain object with positive safe-integer tokens and wallMs');
        } else {
          const extraTotals = unexpectedKeys(totals, TOTALS_KEYS);
          if (extraTotals.length > 0) {
            out.push(`$.totals: unexpected key(s): ${extraTotals.join(', ')}`);
          }
          const totTokens = ownProp(totals, 'tokens');
          const totWallMs = ownProp(totals, 'wallMs');
          if (!isPositiveSafeInteger(totTokens) || !isPositiveSafeInteger(totWallMs)) {
            out.push('$.totals: tokens and wallMs must be positive safe integers');
          } else {
            if (totTokens !== state.cumulativeTokens) {
              out.push(`$.totals.tokens: expected cumulative turn sum ${state.cumulativeTokens}, got ${totTokens}`);
            }
            if (totWallMs !== state.cumulativeWallMs) {
              out.push(`$.totals.wallMs: expected cumulative wall-time sum ${state.cumulativeWallMs}, got ${totWallMs}`);
            }
          }
        }
      }
    }
  }

  return out;
}

/** Validates a completed `budget-matched` arm record against a required sealed corpus and returns freshly
 * cloned, `deepFreeze`d copies of the record, ceiling, and cumulative totals (immune to post-validation mutation). */
export function validateBudgetMatchedRecord(
  value: unknown,
  options: BudgetMatchedValidationOptions,
): BudgetMatchedValidationResult {
  const refusals = budgetMatchedRecordRefusals(value, options);
  if (refusals.length > 0) return { ok: false, refusals };
  const raw = value as BudgetMatchedArmRecord;
  const derived = deriveBudgetFromSessionUsage(raw.dossierSessionUsage);
  if (!derived.ok) return { ok: false, refusals: [`$.dossierSessionUsage: ${derived.why}`] };

  const frozenRecord: BudgetMatchedArmRecord = deepFreeze({
    format: BUDGET_MATCHED_RECORD_FORMAT,
    arm: BUDGET_MATCHED_ARM,
    subject: {
      repository: raw.subject.repository,
      commit: raw.subject.commit,
    },
    dossierRun: raw.dossierRun,
    dossierSessionUsage: clonePlainValue(raw.dossierSessionUsage),
    budgetCeiling: {
      maxTokens: derived.ceiling.maxTokens,
      maxWallMs: derived.ceiling.maxWallMs,
      label: 'Inferred',
      basis: 'dossier-session-usage',
    },
    fullReachManifest: clonePlainValue(raw.fullReachManifest),
    turns: raw.turns.map((turn) => ({
      turnIndex: turn.turnIndex,
      kind: turn.kind,
      tokens: turn.tokens,
      wallMs: turn.wallMs,
    })),
    totals: {
      tokens: raw.totals.tokens,
      wallMs: raw.totals.wallMs,
    },
  });

  const frozenTotals = deepFreeze({
    tokens: frozenRecord.totals.tokens,
    wallMs: frozenRecord.totals.wallMs,
    turns: frozenRecord.turns.length,
  });

  return {
    ok: true,
    record: frozenRecord,
    ceiling: derived.ceiling,
    totals: frozenTotals,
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
  if (!isPlainObject(verdict)) {
    out.push(`${at}: must be a plain BenchmarkVerdictV4 object`);
    return false;
  }
  const extraVerdict = unexpectedKeys(verdict, VERDICT_V4_KEYS);
  if (extraVerdict.length > 0) {
    out.push(`${at}: unexpected key(s): ${extraVerdict.join(', ')}`);
  }

  if (ownProp(verdict, 'format') !== BENCHMARK_VERDICT_FORMAT_V4) {
    out.push(`${at}.format: expected ${BENCHMARK_VERDICT_FORMAT_V4}`);
  }
  const opponent = ownProp(verdict, 'opponent');
  if (!isPlainOpponent(opponent)) {
    out.push(`${at}.opponent: must be one of ${PLAIN_OPPONENT_ARMS.join(', ')}`);
  } else if (opponent !== expectedOpponent) {
    out.push(`${at}.opponent: mixed opponent arm (${opponent} inside ${expectedOpponent} aggregation)`);
  }
  if (ownProp(verdict, 'protocolSha256') !== expectedProtocolSha256) {
    out.push(`${at}.protocolSha256: must match aggregation protocolSha256`);
  }
  const run = ownProp(verdict, 'run');
  if (typeof run !== 'string' || run.length === 0) {
    out.push(`${at}.run: must be a non-empty run identifier`);
  }
  const subject = ownProp(verdict, 'subject');
  if (!isPlainObject(subject)) {
    out.push(`${at}.subject: must be a plain object naming a repository URL and 40-character lower-case hex commit`);
  } else {
    const extraSubject = unexpectedKeys(subject, SUBJECT_KEYS);
    if (extraSubject.length > 0) {
      out.push(`${at}.subject: unexpected key(s): ${extraSubject.join(', ')}`);
    }
    const repo = ownProp(subject, 'repository');
    const commit = ownProp(subject, 'commit');
    if (typeof repo !== 'string' || repo.length === 0 || typeof commit !== 'string' || !HEX40.test(commit)) {
      out.push(`${at}.subject: must name a repository URL and 40-character lower-case hex commit`);
    }
  }

  const verdictOutcome = ownProp(verdict, 'verdict');
  const validOutcome = verdictOutcome === 'win' || verdictOutcome === 'loss' || verdictOutcome === 'unresolved';
  if (!validOutcome) {
    out.push(`${at}.verdict: must be win, loss, or unresolved`);
  }

  const reported = ownProp(verdict, 'reported');
  if (!isPlainObject(reported)) {
    out.push(`${at}.reported: must be a plain object carrying artifactAlone.polaris and claimErrorRate`);
  } else {
    const extraReported = unexpectedKeys(reported, VERDICT_REPORTED_KEYS);
    if (extraReported.length > 0) {
      out.push(`${at}.reported: unexpected key(s): ${extraReported.join(', ')}`);
    }
    const alone = ownProp(reported, 'artifactAlone');
    const errRate = ownProp(reported, 'claimErrorRate');
    if (!isPlainObject(alone) || !isPlainObject(ownProp(alone, 'polaris')) || !isPlainObject(errRate)) {
      out.push(`${at}.reported: must carry plain artifactAlone.polaris and claimErrorRate objects`);
    } else {
      const extraAlone = unexpectedKeys(alone, ARM_PAIR_KEYS);
      if (extraAlone.length > 0) out.push(`${at}.reported.artifactAlone: unexpected key(s): ${extraAlone.join(', ')}`);
      const polarisAlone = ownProp(alone, 'polaris') as Record<string, unknown>;
      const extraPolAlone = unexpectedKeys(polarisAlone, ARTIFACT_ALONE_REPORTED_KEYS);
      if (extraPolAlone.length > 0) out.push(`${at}.reported.artifactAlone.polaris: unexpected key(s): ${extraPolAlone.join(', ')}`);
      const extraErr = unexpectedKeys(errRate, ARM_PAIR_KEYS);
      if (extraErr.length > 0) out.push(`${at}.reported.claimErrorRate: unexpected key(s): ${extraErr.join(', ')}`);

      const comp = ownProp(polarisAlone, 'comprehension');
      const err = ownProp(errRate, 'polaris');
      if (comp !== null && (typeof comp !== 'number' || !Number.isFinite(comp) || comp < 0 || comp > 1)) {
        out.push(`${at}.reported.artifactAlone.polaris.comprehension: must be a finite number in [0, 1] or null`);
      }
      if (err !== null && (typeof err !== 'number' || !Number.isFinite(err) || err < 0 || err > 1)) {
        out.push(`${at}.reported.claimErrorRate.polaris: must be a finite number in [0, 1] or null`);
      }
    }
  }

  const lost = validateDimensionList(ownProp(verdict, 'lost'), `${at}.lost`, out);
  const open = validateDimensionList(ownProp(verdict, 'open'), `${at}.open`, out);

  const terms = ownProp(verdict, 'terms');
  if (!isPlainObject(terms)) {
    out.push(`${at}.terms: must be a plain object covering all five dimensions`);
    return false;
  }
  const unexpectedDims = Object.keys(terms).filter((key) => !isDimension(key)).sort(compareCodeUnits);
  if (unexpectedDims.length > 0) {
    out.push(`${at}.terms: unexpected dimension(s): ${unexpectedDims.join(', ')}`);
  }

  const outcomes = new Map<Dimension, TermOutcome>();
  let allTermsValid = unexpectedDims.length === 0;
  for (const dimension of DIMENSIONS) {
    const term = ownProp(terms, dimension);
    if (!isPlainObject(term)) {
      out.push(`${at}.terms.${dimension}: missing or not a plain object`);
      allTermsValid = false;
      continue;
    }
    const extraTermKeys = unexpectedKeys(term, VERDICT_TERM_KEYS);
    if (extraTermKeys.length > 0) {
      out.push(`${at}.terms.${dimension}: unexpected key(s): ${extraTermKeys.join(', ')}`);
      allTermsValid = false;
    }
    const outcome = ownProp(term, 'outcome');
    if (!isTermOutcome(outcome)) {
      out.push(`${at}.terms.${dimension}.outcome: must be one of ${TERM_OUTCOMES.join(', ')}`);
      allTermsValid = false;
    } else {
      outcomes.set(dimension, outcome);
    }
    const whyVal = ownProp(term, 'why');
    if (typeof whyVal !== 'string' || whyVal.length === 0) {
      out.push(`${at}.terms.${dimension}.why: must be a non-empty string`);
      allTermsValid = false;
    }
    const expectedAgainst = OPPONENT_DIMENSIONS.has(dimension) ? expectedOpponent : 'source-reader';
    const againstVal = ownProp(term, 'against');
    if (againstVal !== expectedAgainst) {
      out.push(`${at}.terms.${dimension}.against: expected ${expectedAgainst}, got ${String(againstVal)}`);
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
  } else if (isPlainObject(effective) && ownProp(effective, 'kind') === 'declared-subset' && Array.isArray(ownProp(effective, 'corpusIds'))) {
    const extraScope = unexpectedKeys(effective, DECLARED_SUBSET_KEYS);
    if (extraScope.length > 0) {
      out.push(`$.scope: unexpected key(s): ${extraScope.join(', ')}`);
      return undefined;
    }
    kind = 'declared-subset';
    const rawIds = ownProp(effective, 'corpusIds') as readonly unknown[];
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
 * - strict plain-object and unknown-key validation across inputs and per-run verdicts; zero mixed opponent arms,
 *   zero duplicate run IDs, zero unknown subjects;
 * - >=2 distinct dossier runs per repository with the weaker run governing (`subjectVerdict`); a single run that
 *   already lost stands as a repository `loss` (while remaining listed as under-run), whereas 0 runs or 1 non-loss
 *   run stays `unresolved` and can never claim a win (VIS-2);
 * - shape-level aggregation with exact integer cross-multiplication against the frozen 2/3 threshold;
 * - zero truth losses allowed; missing or unscored repositories are never counted as wins (VIS-2). */
export function scoreCorpusAggregation(value: unknown): CorpusAggregationResult {
  if (!isPlainObject(value)) return { ok: false, refusals: ['$: aggregation input must be a plain JSON object'] };
  const refusals: string[] = [];

  const extraInput = unexpectedKeys(value, AGGREGATION_INPUT_KEYS);
  if (extraInput.length > 0) {
    refusals.push(`$: unexpected key(s): ${extraInput.join(', ')}`);
  }

  const corpusRaw = ownProp(value, 'corpus');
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

  const opponentRaw = ownProp(value, 'opponent');
  if (!isPlainOpponent(opponentRaw)) {
    refusals.push(`$.opponent: must be one of ${PLAIN_OPPONENT_ARMS.join(', ')}`);
  }
  const protocolSha256 = ownProp(value, 'protocolSha256');
  if (typeof protocolSha256 !== 'string' || !HEX64.test(protocolSha256)) {
    refusals.push('$.protocolSha256: must be 64 lower-case hex digits');
  }

  const scoped = corpus !== undefined && isPlainOpponent(opponentRaw)
    ? resolveScopedEntries(corpus, opponentRaw, ownProp(value, 'scope'), refusals)
    : undefined;

  const verdictsRaw = ownProp(value, 'verdicts');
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
      if (sortedRuns.length === 1 && sortedRuns[0]!.verdict === 'loss') {
        repositories.push({
          corpusId: entry.id,
          repository: entry.repository,
          commit: entry.commit,
          visibility: entry.visibility,
          shape: entry.shape,
          runCount: 1,
          runs: runIds,
          weakerRun: sortedRuns[0]!.run,
          outcome: 'loss',
          truthLost,
          truthOpen: !truthLost,
          why: `single dossier run ${sortedRuns[0]!.run} lost (1 of at least ${AGGREGATION_RULE.minRunsPerRepository} runs recorded); weaker-run loss stands`,
        });
      } else {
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
      }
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
