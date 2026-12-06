import { isRecord } from '@syzygy/support';

/** The Polaris benchmark's win rule (pursuit 2026-11-21b R1 slice 3, syzygy-5dhm.83), as `docs/polaris-generation/BENCHMARK.md` fixes it
 * before any arm is scored. One record is one subject, the `polaris` arm and one named plain opponent, with the source-reader
 * measurement when the pass ran one. Each term is `pass`, `loss`, `unresolved` or `unknown`; the verdict is `loss` when any term is lost
 * (naming every lost dimension), `win` only when every term passes, and `unresolved` otherwise (naming every open term). Unknown is
 * never a pass, and a missing figure is Unknown, never zero (VIS-2). Pure: it reads no file and calls no model; every figure it reads is
 * the record's, and the model-graded ones among them stay Inferred however they are totalled. */

export const BENCHMARK_RECORD_FORMAT = 'polaris-benchmark-record/1';
export const BENCHMARK_VERDICT_FORMAT = 'polaris-benchmark-verdict/1';
/** The claim floor per arm, the truth test's level and the power a calibration sizes the claim count for. */
export const CLAIM_FLOOR = 40;
export const TRUTH_ALPHA = 0.05;
export const CALIBRATION_POWER = 0.8;
/** The dossier run's tokens may be at most this multiple of the plain arm's session tokens. */
export const COST_MULTIPLE = 10;

export type Opponent = 'equal-reach' | 'full-reach' | 'budget-matched';
export type TermOutcome = 'pass' | 'loss' | 'unresolved' | 'unknown';
export type Dimension = 'truth' | 'answer-economy' | 'comprehension' | 'depth' | 'cost';
export const DIMENSIONS: readonly Dimension[] = Object.freeze(['truth', 'answer-economy', 'comprehension', 'depth', 'cost']);

export interface Share { readonly awarded: number; readonly possible: number }
export interface ClaimTally {
  readonly sampled: number; readonly supported: number; readonly partly: number; readonly contradicted: number; readonly notFound: number;
}
export interface ArtifactAlone {
  readonly comprehension: Share | null; readonly depth: Share | null; readonly tasks: Share | null;
  readonly notStated: number | null; readonly words: number | null;
}
export interface AskingReader {
  readonly comprehension: Share | null; readonly depth: Share | null;
  readonly correct: number | null; readonly tokens: number | null; readonly seconds: number | null;
}
export interface BenchmarkRecord {
  readonly format: typeof BENCHMARK_RECORD_FORMAT;
  readonly protocolSha256: string;
  readonly subject: { readonly repository: string; readonly commit: string };
  /** 0 for a calibration, else the corpus pass number, which sets R18's tolerance. */
  readonly pass: number;
  readonly opponent: Opponent;
  readonly artifactAlone: { readonly polaris: ArtifactAlone; readonly opponent: ArtifactAlone };
  readonly claims: { readonly polaris: ClaimTally | null; readonly opponent: ClaimTally | null };
  readonly cost: { readonly polarisTokens: number | null; readonly opponentTokens: number | null };
  /** The reader who starts from the dossier and may ask, and the source reader who may only ask; null when the pass ran neither. */
  readonly withAsking: { readonly polaris: AskingReader; readonly sourceReader: AskingReader } | null;
}

export interface Term { readonly outcome: TermOutcome; readonly why: string; readonly against: Opponent | 'source-reader' }
export interface BenchmarkVerdict {
  readonly format: typeof BENCHMARK_VERDICT_FORMAT;
  readonly protocolSha256: string;
  readonly subject: BenchmarkRecord['subject'];
  readonly opponent: Opponent;
  readonly verdict: 'win' | 'loss' | 'unresolved';
  readonly lost: readonly Dimension[];
  readonly open: readonly Dimension[];
  readonly terms: Readonly<Record<Dimension, Term>>;
  readonly reported: {
    readonly artifactAlone: Readonly<Record<'polaris' | 'opponent', { comprehension: number | null; depth: number | null; tasks: number | null; notStated: number | null; words: number | null }>>;
    readonly claimErrorRate: Readonly<Record<'polaris' | 'opponent', number | null>>;
    readonly claimsNeededPerArm: number | null;
    readonly label: 'Inferred';
  };
}

export type ScoreResult = { readonly ok: true; readonly verdict: BenchmarkVerdict } | { readonly ok: false; readonly refusals: readonly string[] };

const share = (value: Share | null): number | null => (value === null || value.possible <= 0 ? null : value.awarded / value.possible);
export const claimErrors = (tally: ClaimTally): number => tally.contradicted + tally.notFound;
export const claimErrorRate = (tally: ClaimTally | null): number | null => (tally === null || tally.sampled <= 0 ? null : claimErrors(tally) / tally.sampled);

function logChoose(n: number, k: number): number {
  let total = 0;
  for (let i = 1; i <= k; i += 1) total += Math.log(n - k + i) - Math.log(i);
  return total;
}

/** One-sided Fisher exact p that the first arm's error rate exceeds the second's: P(X >= a) under the hypergeometric law with the margins
 * of the 2x2 table (a errors of n1, b errors of n2). */
export function fisherOneSided(a: number, n1: number, b: number, n2: number): number {
  const errors = a + b, total = n1 + n2;
  const denominator = logChoose(total, errors);
  let p = 0;
  for (let x = a; x <= Math.min(n1, errors); x += 1) {
    if (errors - x > n2) continue;
    p += Math.exp(logChoose(n1, x) + logChoose(n2, errors - x) - denominator);
  }
  return Math.min(1, p);
}

const Z_ALPHA = 1.6448536269514722; // one-sided 0.05
const Z_POWER = 0.8416212335729143; // power 0.8
/** The claims per arm a pass needs to resolve the observed difference: the smallest n >= the floor that the normal approximation of a
 * one-sided two-proportion test at level 0.05 and power 0.8 gives, the floor when the dossier's observed rate is no higher, and null when
 * a rate is missing. */
export function claimsNeeded(polarisRate: number | null, opponentRate: number | null): number | null {
  if (polarisRate === null || opponentRate === null) return null;
  if (polarisRate <= opponentRate) return CLAIM_FLOOR;
  const mean = (polarisRate + opponentRate) / 2;
  const root = Z_ALPHA * Math.sqrt(2 * mean * (1 - mean)) + Z_POWER * Math.sqrt(polarisRate * (1 - polarisRate) + opponentRate * (1 - opponentRate));
  return Math.max(CLAIM_FLOOR, Math.ceil((root * root) / ((polarisRate - opponentRate) ** 2)));
}

/** R18's schedule: 0.9 in calibration and corpus passes 1 and 2, 1.0 ("not worse") in passes 3 and 4, and from pass 5 also strictly
 * better on comprehension or depth. */
export const tolerance = (pass: number): number => (pass <= 2 ? 0.9 : 1);
export const mustBeBetter = (pass: number): boolean => pass >= 5;

function truthTerm(record: BenchmarkRecord): Term {
  const against = record.opponent;
  const { polaris, opponent } = record.claims;
  if (polaris === null || opponent === null) return { outcome: 'unknown', why: 'a claim sample was not taken', against };
  if (polaris.sampled < CLAIM_FLOOR || opponent.sampled < CLAIM_FLOOR) {
    return { outcome: 'unresolved', why: `a claim sample is under the floor of ${CLAIM_FLOOR} (polaris ${polaris.sampled}, opponent ${opponent.sampled})`, against };
  }
  const p = claimErrorRate(polaris)!, q = claimErrorRate(opponent)!;
  if (p <= q) return { outcome: 'pass', why: `claim error rate ${claimErrors(polaris)}/${polaris.sampled} is no higher than ${claimErrors(opponent)}/${opponent.sampled}`, against };
  const fisher = fisherOneSided(claimErrors(polaris), polaris.sampled, claimErrors(opponent), opponent.sampled);
  return fisher <= TRUTH_ALPHA
    ? { outcome: 'loss', why: `claim error rate ${claimErrors(polaris)}/${polaris.sampled} is higher than ${claimErrors(opponent)}/${opponent.sampled}, one-sided Fisher p ${fisher.toFixed(4)}`, against }
    : { outcome: 'unresolved', why: `claim error rate ${claimErrors(polaris)}/${polaris.sampled} is higher than ${claimErrors(opponent)}/${opponent.sampled}, but the samples cannot resolve it (one-sided Fisher p ${fisher.toFixed(4)})`, against };
}

function economyTerm(record: BenchmarkRecord): Term {
  const against = 'source-reader';
  if (record.withAsking === null) return { outcome: 'unknown', why: 'no reader who may ask and no source reader were run', against };
  const { polaris, sourceReader } = record.withAsking;
  const figures = [polaris.correct, polaris.tokens, polaris.seconds, sourceReader.correct, sourceReader.tokens, sourceReader.seconds];
  if (figures.some((figure) => figure === null)) return { outcome: 'unknown', why: 'a token, time or correct-answer figure was not recorded', against };
  if (polaris.correct === 0) return { outcome: 'loss', why: 'the reader starting from the dossier gave no correct answer', against };
  if (sourceReader.correct === 0) return { outcome: 'pass', why: 'the source reader gave no correct answer', against };
  const tokens = polaris.tokens! / polaris.correct!, otherTokens = sourceReader.tokens! / sourceReader.correct!;
  const seconds = polaris.seconds! / polaris.correct!, otherSeconds = sourceReader.seconds! / sourceReader.correct!;
  const words = `${tokens.toFixed(0)} tokens and ${seconds.toFixed(0)} s per correct answer against ${otherTokens.toFixed(0)} and ${otherSeconds.toFixed(0)}`;
  return tokens <= otherTokens && seconds <= otherSeconds ? { outcome: 'pass', why: words, against } : { outcome: 'loss', why: words, against };
}

function askingTerm(record: BenchmarkRecord, which: 'comprehension' | 'depth'): Term {
  const against = 'source-reader';
  if (record.withAsking === null) return { outcome: 'unknown', why: 'no reader who may ask and no source reader were run', against };
  const mine = share(record.withAsking.polaris[which]), theirs = share(record.withAsking.sourceReader[which]);
  if (mine === null || theirs === null) return { outcome: 'unknown', why: `a ${which} share was not recorded`, against };
  const factor = tolerance(record.pass);
  const words = `${which} share ${mine.toFixed(3)} against ${theirs.toFixed(3)}, tolerance ${factor}`;
  return mine >= factor * theirs ? { outcome: 'pass', why: words, against } : { outcome: 'loss', why: words, against };
}

function costTerm(record: BenchmarkRecord): Term {
  const against = record.opponent;
  const { polarisTokens, opponentTokens } = record.cost;
  if (polarisTokens === null || opponentTokens === null) return { outcome: 'unknown', why: `a token total was not recorded (polaris ${polarisTokens ?? 'Unknown'}, opponent ${opponentTokens ?? 'Unknown'})`, against };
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

/** Every reason a record is refused; empty when it is scored. */
export function recordRefusals(value: unknown, protocolSha256: string): string[] {
  if (!isRecord(value)) return ['$: the record is not a JSON object'];
  const out: string[] = [];
  if (value['format'] !== BENCHMARK_RECORD_FORMAT) out.push(`$.format: not ${BENCHMARK_RECORD_FORMAT}`);
  if (value['protocolSha256'] !== protocolSha256) out.push('$.protocolSha256: the record was not scored under this protocol\'s frozen digest');
  if (!isRecord(value['subject']) || typeof value['subject']['repository'] !== 'string' || typeof value['subject']['commit'] !== 'string') out.push('$.subject: a repository and a commit');
  if (!isCount(value['pass'])) out.push('$.pass: a count, 0 for a calibration');
  if (!['equal-reach', 'full-reach', 'budget-matched'].includes(value['opponent'] as string)) out.push('$.opponent: equal-reach, full-reach or budget-matched');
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
    if (!isRecord(tally) || !['sampled', 'supported', 'partly', 'contradicted', 'notFound'].every((key) => isCount(tally[key]))
      || (tally['supported'] as number) + (tally['partly'] as number) + (tally['contradicted'] as number) + (tally['notFound'] as number) !== tally['sampled']) {
      out.push(`$.claims.${arm}: counts that sum to sampled`);
    }
  }
  const cost = value['cost'];
  if (!isRecord(cost) || !isCountOrNull(cost['polarisTokens']) || !isCountOrNull(cost['opponentTokens'])) out.push('$.cost: polarisTokens and opponentTokens, counts or null');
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

const reportedAlone = (one: ArtifactAlone) => ({ comprehension: share(one.comprehension), depth: share(one.depth), tasks: share(one.tasks), notStated: one.notStated, words: one.words });

/** Apply the win rule to one record, under the protocol digest the caller holds frozen. */
export function scoreBenchmark(value: unknown, protocolSha256: string): ScoreResult {
  const refusals = recordRefusals(value, protocolSha256);
  if (refusals.length > 0) return { ok: false, refusals };
  const record = value as BenchmarkRecord;
  const terms: Record<Dimension, Term> = {
    truth: truthTerm(record),
    'answer-economy': economyTerm(record),
    comprehension: askingTerm(record, 'comprehension'),
    depth: askingTerm(record, 'depth'),
    cost: costTerm(record),
  };
  // From pass 5 the dossier must also be strictly better on comprehension or depth (R18).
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
  return { ok: true, verdict: {
    format: BENCHMARK_VERDICT_FORMAT, protocolSha256, subject: record.subject, opponent: record.opponent, verdict, lost, open, terms,
    reported: {
      artifactAlone: { polaris: reportedAlone(record.artifactAlone.polaris), opponent: reportedAlone(record.artifactAlone.opponent) },
      claimErrorRate: { polaris: polarisRate, opponent: opponentRate },
      claimsNeededPerArm: claimsNeeded(polarisRate, opponentRate),
      label: 'Inferred',
    },
  } };
}
