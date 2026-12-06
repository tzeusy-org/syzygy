import { isRecord } from '@syzygy/support';
import { claimErrorRate, claimErrors, fisherOneSided, mustBeBetter, tolerance, type ArtifactAlone, type AskingReader, type ClaimTally, type Dimension, type Opponent, type Share, type Term, DIMENSIONS } from './benchmark-win-rule.js';

/** The Polaris benchmark's win rule, protocol version 4 (pursuit 2026-11-21b R1 slice 5, syzygy-5dhm.144), as
 * `docs/polaris-generation/BENCHMARK-v4.md` fixes it before any key is written. Version 3 (`benchmark-win-rule-v3.ts`) stays as it was
 * frozen. This module keeps version 3's terms, bounds and weaker-run rule, and changes two things:
 * - a claim tally carries `derivedShown`: a sentence the checker marked not-found from the shared clone, but whose kept basis shows its
 *   derivation (a rule and its version, the shared clone's revision, and only paths that exist in it; the sampler decides it, by the same
 *   rule for every arm). It is counted among the sampled claims and is neither supported nor an error, and the verdict reports it per arm.
 *   A contradicted sentence stays an error whatever its basis;
 * - a record may carry a `sensitivity` arm (the plain session's text after its first turn alone), reported beside the verdict and never
 *   judged;
 * - the verdict reports `truthIfDerivedCounted`: the truth term as it would be with every derived-shown claim counted as an error, never
 *   judged, so a reader sees how much the derived-shown rule moved the judged term.
 * Pure: it reads no file and calls no model. Every model-graded figure stays Inferred however it is totalled, and a missing figure is
 * Unknown, never zero (VIS-2). */

export const BENCHMARK_RECORD_FORMAT_V4 = 'polaris-benchmark-record/4';
export const BENCHMARK_VERDICT_FORMAT_V4 = 'polaris-benchmark-verdict/4';
/** Counted claims each arm's sample must reach before truth is judged. */
export const CLAIM_COUNT = 80;
export const TRUTH_ALPHA = 0.05;
/** The non-inferiority margin on the claim error rate, as an absolute difference. */
export const TRUTH_MARGIN = 0.05;
export const COST_MULTIPLE = 10;
/** A subject's verdict rests on at least this many dossier runs (a single run is one draw). */
export const RUNS_PER_SUBJECT = 2;
/** The one model every session of a record uses. */
export const PROTOCOL_MODEL = 'claude-opus-5-5';

const Z_ONE_SIDED = 1.6448536269514722;

/** The model each side's sessions ran under: the dossier run's sessions, the opponent's author, the may-ask reader, the source reader, and
 * every other session of the record (key, artifact-alone readers, grader, claim checker). */
export interface Models {
  readonly polaris: readonly string[]; readonly opponent: readonly string[]; readonly mayAsk: readonly string[]; readonly sourceReader: readonly string[];
  readonly others: readonly string[];
}
/** Reported beside the terms and never judged: wall seconds and operator minutes per side, each a count or null. */
export interface ReportedCost {
  readonly polarisSeconds: number | null; readonly opponentSeconds: number | null;
  readonly polarisOperatorMinutes: number | null; readonly opponentOperatorMinutes: number | null;
}

/** Version 3's tally with the derived-shown count: supported + partly + contradicted + notFound + derivedShown = sampled. */
export interface ClaimTallyV4 extends ClaimTally { readonly derivedShown: number }
/** The plain session's first-turn text, read and checked as the plain text is; reported, never judged. */
export interface SensitivityArm { readonly artifactAlone: ArtifactAlone; readonly claims: ClaimTallyV4 | null }

export interface BenchmarkRecordV4 {
  readonly format: typeof BENCHMARK_RECORD_FORMAT_V4;
  readonly protocolSha256: string;
  readonly subject: { readonly repository: string; readonly commit: string };
  /** The dossier run this record scores. */
  readonly run: string;
  /** 0 for a calibration, else the corpus pass number, which sets R18's tolerance. */
  readonly pass: number;
  readonly opponent: Opponent;
  /** Every model the record's sessions used, per side; each list non-empty, and all of them one model. */
  readonly models: Models;
  readonly artifactAlone: { readonly polaris: ArtifactAlone; readonly opponent: ArtifactAlone };
  readonly claims: { readonly polaris: ClaimTallyV4 | null; readonly opponent: ClaimTallyV4 | null };
  readonly cost: { readonly polarisTokens: number | null; readonly opponentTokens: number | null };
  readonly reportedCost: ReportedCost;
  readonly withAsking: { readonly polaris: AskingReader; readonly sourceReader: AskingReader } | null;
  /** Optional; null or absent when the record carries none. */
  readonly sensitivity?: SensitivityArm | null;
}

export interface BenchmarkVerdictV4 {
  readonly format: typeof BENCHMARK_VERDICT_FORMAT_V4;
  readonly protocolSha256: string;
  readonly subject: BenchmarkRecordV4['subject'];
  readonly run: string;
  readonly opponent: Opponent;
  readonly verdict: 'win' | 'loss' | 'unresolved';
  readonly lost: readonly Dimension[];
  readonly open: readonly Dimension[];
  readonly terms: Readonly<Record<Dimension, Term>>;
  readonly reported: {
    readonly artifactAlone: Readonly<Record<'polaris' | 'opponent', { comprehension: number | null; depth: number | null; tasks: number | null; notStated: number | null; words: number | null }>>;
    readonly claimErrorRate: Readonly<Record<'polaris' | 'opponent', number | null>>;
    readonly derivedShown: Readonly<Record<'polaris' | 'opponent', number | null>>;
    readonly truthIfDerivedCounted: Term;
    readonly sensitivity: { readonly artifactAlone: ReturnType<typeof reportedAlone>; readonly claimErrorRate: number | null; readonly derivedShown: number | null } | null;
    readonly truthUpperBound: number | null;
    readonly claimsForMargin: number | null;
    readonly cost: ReportedCost;
    readonly label: 'Inferred';
  };
}

export type ScoreResultV4 = { readonly ok: true; readonly verdict: BenchmarkVerdictV4 } | { readonly ok: false; readonly refusals: readonly string[] };

const share = (value: Share | null): number | null => (value === null || value.possible <= 0 ? null : value.awarded / value.possible);

/** Wilson score interval for x successes of n at the one-sided 95% level. */
export function wilson(x: number, n: number): { lower: number; upper: number } {
  const p = x / n, z2 = Z_ONE_SIDED * Z_ONE_SIDED;
  const denominator = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denominator;
  const half = (Z_ONE_SIDED * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denominator;
  return { lower: Math.max(0, centre - half), upper: Math.min(1, centre + half) };
}

/** Newcombe's hybrid score upper bound, one-sided 95%, of the first rate minus the second (x1 of n1 against x2 of n2). */
export function newcombeUpper(x1: number, n1: number, x2: number, n2: number): number {
  const p1 = x1 / n1, p2 = x2 / n2;
  const first = wilson(x1, n1), second = wilson(x2, n2);
  return p1 - p2 + Math.sqrt((first.upper - p1) ** 2 + (p2 - second.lower) ** 2);
}

/** The smallest equal claim count per arm, from the fixed count up to 5,000, at which the observed rates would put the upper bound at or
 * under the margin; null when a rate is missing or no count up to 5,000 does. */
export function claimsForMargin(polarisRate: number | null, opponentRate: number | null): number | null {
  if (polarisRate === null || opponentRate === null) return null;
  for (let n = CLAIM_COUNT; n <= 5000; n += 1) {
    if (newcombeUpper(polarisRate * n, n, opponentRate * n, n) <= TRUTH_MARGIN) return n;
  }
  return null;
}

function truthTerm(record: BenchmarkRecordV4): Term {
  const against = record.opponent;
  const { polaris, opponent } = record.claims;
  if (polaris === null || opponent === null) return { outcome: 'unknown', why: 'a claim sample was not taken', against };
  if (polaris.sampled !== CLAIM_COUNT || opponent.sampled !== CLAIM_COUNT) {
    return { outcome: 'unresolved', why: `a claim sample is under the count of ${CLAIM_COUNT} (polaris ${polaris.sampled}, opponent ${opponent.sampled})`, against };
  }
  const a = claimErrors(polaris), b = claimErrors(opponent);
  const rates = `claim error rate ${a}/${polaris.sampled} against ${b}/${opponent.sampled}`;
  const fisher = fisherOneSided(a, polaris.sampled, b, opponent.sampled);
  if (a / polaris.sampled > b / opponent.sampled && fisher <= TRUTH_ALPHA) return { outcome: 'loss', why: `${rates}, higher at one-sided Fisher p ${fisher.toFixed(4)}`, against };
  const upper = newcombeUpper(a, polaris.sampled, b, opponent.sampled);
  return upper <= TRUTH_MARGIN
    ? { outcome: 'pass', why: `${rates}; the upper bound of the difference, ${upper.toFixed(4)}, is within the margin of ${TRUTH_MARGIN}`, against }
    : { outcome: 'unresolved', why: `${rates}; the upper bound of the difference, ${upper.toFixed(4)}, exceeds the margin of ${TRUTH_MARGIN}, and no loss is shown (one-sided Fisher p ${fisher.toFixed(4)})`, against };
}

function economyTerm(record: BenchmarkRecordV4): Term {
  const against = 'source-reader';
  if (record.withAsking === null) return { outcome: 'unknown', why: 'no reader who may ask and no source reader were run', against };
  const { polaris, sourceReader } = record.withAsking;
  const figures = [polaris.correct, polaris.tokens, polaris.seconds, sourceReader.correct, sourceReader.tokens, sourceReader.seconds];
  if (figures.some((figure) => figure === null)) return { outcome: 'unknown', why: 'a token, time or correct-answer figure was not recorded', against };
  if ([polaris.tokens, polaris.seconds, sourceReader.tokens, sourceReader.seconds].some((figure) => figure === 0)) {
    return { outcome: 'unknown', why: 'a token or seconds figure of zero is not a measurement of a session that ran', against };
  }
  if (polaris.correct === 0 && sourceReader.correct === 0) return { outcome: 'unresolved', why: 'neither reader gave a correct answer', against };
  if (polaris.correct === 0) return { outcome: 'loss', why: 'the reader starting from the dossier gave no correct answer', against };
  if (sourceReader.correct === 0) return { outcome: 'pass', why: 'the source reader gave no correct answer', against };
  const tokens = polaris.tokens! / polaris.correct!, otherTokens = sourceReader.tokens! / sourceReader.correct!;
  const seconds = polaris.seconds! / polaris.correct!, otherSeconds = sourceReader.seconds! / sourceReader.correct!;
  const words = `${tokens.toFixed(0)} tokens and ${seconds.toFixed(0)} s per correct answer against ${otherTokens.toFixed(0)} and ${otherSeconds.toFixed(0)}`;
  return tokens <= otherTokens && seconds <= otherSeconds ? { outcome: 'pass', why: words, against } : { outcome: 'loss', why: words, against };
}

function askingTerm(record: BenchmarkRecordV4, which: 'comprehension' | 'depth'): Term {
  const against = 'source-reader';
  if (record.withAsking === null) return { outcome: 'unknown', why: 'no reader who may ask and no source reader were run', against };
  const mine = share(record.withAsking.polaris[which]), theirs = share(record.withAsking.sourceReader[which]);
  if (mine === null || theirs === null) return { outcome: 'unknown', why: `a ${which} share was not recorded`, against };
  const factor = tolerance(record.pass);
  const words = `${which} share ${mine.toFixed(3)} against ${theirs.toFixed(3)}, tolerance ${factor}`;
  return mine >= factor * theirs ? { outcome: 'pass', why: words, against } : { outcome: 'loss', why: words, against };
}

function costTerm(record: BenchmarkRecordV4): Term {
  const against = record.opponent;
  const { polarisTokens, opponentTokens } = record.cost;
  if (polarisTokens === null || opponentTokens === null) return { outcome: 'unknown', why: `a token total was not recorded (polaris ${polarisTokens ?? 'Unknown'}, opponent ${opponentTokens ?? 'Unknown'})`, against };
  if (polarisTokens === 0 || opponentTokens === 0) return { outcome: 'unknown', why: `a token total of zero is not a measurement of a session that ran (polaris ${polarisTokens}, opponent ${opponentTokens})`, against };
  const words = `${polarisTokens} tokens against ${opponentTokens}, at most ${COST_MULTIPLE} times`;
  return polarisTokens <= COST_MULTIPLE * opponentTokens ? { outcome: 'pass', why: words, against } : { outcome: 'loss', why: words, against };
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isCountOrNull = (value: unknown): boolean => value === null || isCount(value);
function shareRefusals(value: unknown, at: string): string[] {
  if (value === null) return [];
  if (!isRecord(value) || typeof value['awarded'] !== 'number' || !isCount(value['possible']) || value['awarded'] < 0 || value['awarded'] > value['possible']) return [`${at}: a share is { awarded, possible } with 0 <= awarded <= possible`];
  return [];
}

const TALLY_KEYS = ['sampled', 'supported', 'partly', 'contradicted', 'notFound', 'derivedShown'] as const;
function tallyRefusals(tally: unknown, at: string): string[] {
  if (!isRecord(tally) || !TALLY_KEYS.every((key) => isCount(tally[key]))
    || (tally['supported'] as number) + (tally['partly'] as number) + (tally['contradicted'] as number) + (tally['notFound'] as number) + (tally['derivedShown'] as number) !== tally['sampled']) {
    return [`${at}: counts that sum to sampled, derivedShown among them`];
  }
  if ((tally['sampled'] as number) > CLAIM_COUNT) return [`${at}: at most ${CLAIM_COUNT} counted claims; the tally counts the first ${CLAIM_COUNT}`];
  return [];
}

function modelRefusals(value: unknown, asking: unknown): string[] {
  if (!isRecord(value)) return ['$.models: polaris, opponent, mayAsk, sourceReader and others, each a list of model ids'];
  const out: string[] = [];
  const required = ['polaris', 'opponent', 'others', ...(asking === null ? [] : ['mayAsk', 'sourceReader'])];
  for (const side of ['polaris', 'opponent', 'mayAsk', 'sourceReader', 'others']) {
    const list = value[side];
    if (!Array.isArray(list) || !list.every((model) => typeof model === 'string' && model.length > 0)) { out.push(`$.models.${side}: a list of model ids`); continue; }
    if (required.includes(side) && list.length === 0) out.push(`$.models.${side}: at least one model for a side that ran`);
    const other = (list as string[]).filter((model) => model !== PROTOCOL_MODEL);
    if (other.length > 0) out.push(`$.models.${side}: every session must use ${PROTOCOL_MODEL}, and this names ${[...new Set(other)].sort().join(', ')}`);
  }
  return out;
}

/** Every reason a version 4 record is refused; empty when it is scored. */
export function recordRefusalsV4(value: unknown, protocolSha256: string): string[] {
  if (!isRecord(value)) return ['$: the record is not a JSON object'];
  const out: string[] = [];
  if (value['format'] !== BENCHMARK_RECORD_FORMAT_V4) out.push(`$.format: not ${BENCHMARK_RECORD_FORMAT_V4}`);
  if (value['protocolSha256'] !== protocolSha256) out.push('$.protocolSha256: the record was not scored under this protocol\'s frozen digest');
  if (!isRecord(value['subject']) || typeof value['subject']['repository'] !== 'string' || typeof value['subject']['commit'] !== 'string') out.push('$.subject: a repository and a commit');
  if (typeof value['run'] !== 'string' || value['run'].length === 0) out.push('$.run: the dossier run this record scores');
  if (!isCount(value['pass'])) out.push('$.pass: a count, 0 for a calibration');
  if (!['equal-reach', 'full-reach', 'budget-matched'].includes(value['opponent'] as string)) out.push('$.opponent: equal-reach, full-reach or budget-matched');
  out.push(...modelRefusals(value['models'], value['withAsking'] ?? null));
  const alone = value['artifactAlone'];
  if (!isRecord(alone)) out.push('$.artifactAlone: polaris and opponent');
  else for (const arm of ['polaris', 'opponent']) {
    const one = alone[arm];
    if (!isRecord(one)) { out.push(`$.artifactAlone.${arm}: missing`); continue; }
    for (const key of ['comprehension', 'depth', 'tasks']) out.push(...shareRefusals(one[key] ?? null, `$.artifactAlone.${arm}.${key}`));
    if (!isCountOrNull(one['notStated']) || !isCountOrNull(one['words'])) out.push(`$.artifactAlone.${arm}: notStated and words are counts or null`);
  }
  const claims = value['claims'];
  if (!isRecord(claims)) out.push('$.claims: polaris and opponent');
  else for (const arm of ['polaris', 'opponent']) {
    const tally = claims[arm];
    if (tally === null) continue;
    out.push(...tallyRefusals(tally, `$.claims.${arm}`));
  }
  const sensitivity = value['sensitivity'];
  if (sensitivity !== undefined && sensitivity !== null) {
    if (!isRecord(sensitivity) || !isRecord(sensitivity['artifactAlone'])) out.push('$.sensitivity: null, or artifactAlone and claims');
    else {
      const one = sensitivity['artifactAlone'];
      for (const key of ['comprehension', 'depth', 'tasks']) out.push(...shareRefusals(one[key] ?? null, `$.sensitivity.artifactAlone.${key}`));
      if (!isCountOrNull(one['notStated']) || !isCountOrNull(one['words'])) out.push('$.sensitivity.artifactAlone: notStated and words are counts or null');
      if (sensitivity['claims'] !== null) out.push(...tallyRefusals(sensitivity['claims'], '$.sensitivity.claims'));
    }
  }
  const cost = value['cost'];
  if (!isRecord(cost) || !isCountOrNull(cost['polarisTokens']) || !isCountOrNull(cost['opponentTokens'])) out.push('$.cost: polarisTokens and opponentTokens, counts or null');
  const reported = value['reportedCost'];
  if (!isRecord(reported) || !['polarisSeconds', 'opponentSeconds', 'polarisOperatorMinutes', 'opponentOperatorMinutes'].every((key) => isCountOrNull(reported[key]))) {
    out.push('$.reportedCost: polarisSeconds, opponentSeconds, polarisOperatorMinutes and opponentOperatorMinutes, counts or null');
  }
  const asking = value['withAsking'];
  if (asking !== null) {
    if (!isRecord(asking)) out.push('$.withAsking: null or polaris and sourceReader');
    else for (const arm of ['polaris', 'sourceReader']) {
      const one = asking[arm];
      if (!isRecord(one)) { out.push(`$.withAsking.${arm}: missing`); continue; }
      for (const key of ['comprehension', 'depth']) out.push(...shareRefusals(one[key] ?? null, `$.withAsking.${arm}.${key}`));
      if (!['correct', 'tokens', 'seconds'].every((key) => isCountOrNull(one[key]))) out.push(`$.withAsking.${arm}: correct, tokens and seconds are counts or null`);
    }
  }
  return out;
}

/** A tally with every derived-shown claim moved to not-found. */
const asErrors = (tally: ClaimTallyV4 | null): ClaimTallyV4 | null => (tally === null ? null : { ...tally, notFound: tally.notFound + tally.derivedShown, derivedShown: 0 });

const reportedAlone = (one: ArtifactAlone) => ({ comprehension: share(one.comprehension), depth: share(one.depth), tasks: share(one.tasks), notStated: one.notStated, words: one.words });

/** Apply the version 4 win rule to one record (one dossier run against one opponent), under the protocol digest the caller holds frozen. */
export function scoreBenchmarkV4(value: unknown, protocolSha256: string): ScoreResultV4 {
  const refusals = recordRefusalsV4(value, protocolSha256);
  if (refusals.length > 0) return { ok: false, refusals };
  const record = value as BenchmarkRecordV4;
  const terms: Record<Dimension, Term> = {
    truth: truthTerm(record),
    'answer-economy': economyTerm(record),
    comprehension: askingTerm(record, 'comprehension'),
    depth: askingTerm(record, 'depth'),
    cost: costTerm(record),
  };
  if (mustBeBetter(record.pass) && terms.comprehension.outcome === 'pass' && terms.depth.outcome === 'pass' && record.withAsking !== null) {
    const better = (['comprehension', 'depth'] as const).some((which) => share(record.withAsking!.polaris[which])! > share(record.withAsking!.sourceReader[which])!);
    if (!better) {
      terms.comprehension = { ...terms.comprehension, outcome: 'loss', why: `${terms.comprehension.why}; from pass 5 the dossier must be strictly better on comprehension or depth, and is on neither` };
      terms.depth = { ...terms.depth, outcome: 'loss', why: `${terms.depth.why}; from pass 5 the dossier must be strictly better on comprehension or depth, and is on neither` };
    }
  }
  const lost = DIMENSIONS.filter((dimension) => terms[dimension].outcome === 'loss');
  const open = DIMENSIONS.filter((dimension) => terms[dimension].outcome === 'unresolved' || terms[dimension].outcome === 'unknown');
  const verdict = lost.length > 0 ? 'loss' : open.length > 0 ? 'unresolved' : 'win';
  const polarisRate = claimErrorRate(record.claims.polaris), opponentRate = claimErrorRate(record.claims.opponent);
  const { polaris, opponent } = record.claims;
  return { ok: true, verdict: {
    format: BENCHMARK_VERDICT_FORMAT_V4, protocolSha256, subject: record.subject, run: record.run, opponent: record.opponent, verdict, lost, open, terms,
    reported: {
      artifactAlone: { polaris: reportedAlone(record.artifactAlone.polaris), opponent: reportedAlone(record.artifactAlone.opponent) },
      claimErrorRate: { polaris: polarisRate, opponent: opponentRate },
      derivedShown: { polaris: polaris?.derivedShown ?? null, opponent: opponent?.derivedShown ?? null },
      truthIfDerivedCounted: truthTerm({ ...record, claims: { polaris: asErrors(polaris), opponent: asErrors(opponent) } }),
      sensitivity: record.sensitivity === undefined || record.sensitivity === null ? null : {
        artifactAlone: reportedAlone(record.sensitivity.artifactAlone),
        claimErrorRate: claimErrorRate(record.sensitivity.claims), derivedShown: record.sensitivity.claims?.derivedShown ?? null,
      },
      truthUpperBound: polaris !== null && opponent !== null && polaris.sampled > 0 && opponent.sampled > 0 ? newcombeUpper(claimErrors(polaris), polaris.sampled, claimErrors(opponent), opponent.sampled) : null,
      claimsForMargin: claimsForMargin(polarisRate, opponentRate),
      cost: record.reportedCost,
      label: 'Inferred',
    },
  } };
}

const VERDICT_RANK = { loss: 0, unresolved: 1, win: 2 } as const;
/** Lower is weaker; an Unknown figure is never the stronger one. */
const orNegative = (value: number | null): number => (value === null ? -1 : value);
const orTwo = (value: number | null): number => (value === null ? 2 : value);

export type SubjectResult =
  | { readonly ok: true; readonly weaker: string; readonly verdict: BenchmarkVerdictV4; readonly runs: readonly string[] }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** A subject's verdict: the weaker of its dossier runs' verdicts against one opponent. Weaker is, in order: the worse verdict (loss, then
 * unresolved, then win); the lower artifact-alone comprehension share; the higher claim error rate; the lower run id. Refused under
 * two runs, for runs of different subjects, opponents or protocol digests, or for a run named twice. */
export function subjectVerdict(verdicts: readonly BenchmarkVerdictV4[]): SubjectResult {
  if (verdicts.length < RUNS_PER_SUBJECT) return { ok: false, refusals: [`a subject's verdict rests on at least ${RUNS_PER_SUBJECT} dossier runs; ${verdicts.length} given`] };
  const sorted = [...verdicts].sort((a, b) => (a.run < b.run ? -1 : a.run > b.run ? 1 : 0));
  const first = sorted[0]!;
  const refusals: string[] = [];
  if (verdicts.some((v) => v.subject.repository !== first.subject.repository || v.subject.commit !== first.subject.commit)) refusals.push('the runs are of different subjects');
  if (verdicts.some((v) => v.opponent !== first.opponent)) refusals.push('the runs are scored against different opponents');
  if (verdicts.some((v) => v.protocolSha256 !== first.protocolSha256)) refusals.push('the runs are scored under different protocol digests');
  if (new Set(verdicts.map((v) => v.run)).size !== verdicts.length) refusals.push('a run is named twice');
  if (refusals.length > 0) return { ok: false, refusals };
  let weakest = first;
  for (const candidate of sorted.slice(1)) {
    const byVerdict = VERDICT_RANK[candidate.verdict] - VERDICT_RANK[weakest.verdict];
    const byComprehension = orNegative(candidate.reported.artifactAlone.polaris.comprehension) - orNegative(weakest.reported.artifactAlone.polaris.comprehension);
    const byErrors = orTwo(candidate.reported.claimErrorRate.polaris) - orTwo(weakest.reported.claimErrorRate.polaris);
    if (byVerdict < 0 || (byVerdict === 0 && (byComprehension < 0 || (byComprehension === 0 && byErrors > 0)))) weakest = candidate;
  }
  return { ok: true, weaker: weakest.run, verdict: weakest, runs: sorted.map((v) => v.run) };
}
