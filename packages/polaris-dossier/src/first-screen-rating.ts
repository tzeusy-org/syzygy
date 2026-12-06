import { isRecord } from '@syzygy/support';

/** The blind first-screen rating and recall record and its scorer (pursuit 2026-11-21b R17 slice 1, syzygy-5dhm.76). The protocol a
 * response follows is `docs/polaris-generation/FIRST-SCREEN-RATING-PROTOCOL.md`; this module only checks a record and scores it. Pure: it
 * reads no file, starts no process and calls no model. A screenshot is named only by the SHA-256 of its bytes, so nothing here sees an
 * image, a path or a project name, and the scorer cannot leak a label to a reader.
 *
 * Shape of a record: the subjects (one first-screen screenshot, an optional full-page one, the arm and the answer key it is scored
 * against), the answer keys (thesis terms and the Pole list, written before any response is read), and the responses (one fresh reader
 * session per subject, its recall answers and its two ratings, and the two calibration checks beside them).
 *
 * Epistemic rule: a model reader's ratings and recall are `Inferred` wherever the score shows them, and are never pooled with a human
 * reader's; a group with no response is `Unknown` with a reason, never zero (VIS-2). A model group is `calibrated` only when every one of
 * its responses has both checks run (the owner's specimen pick and the human panel); otherwise it is shown as uncalibrated. */

export const RATING_RECORD_FORMAT = 'polaris-first-screen-ratings/1';
export const RATING_SCORE_FORMAT = 'polaris-first-screen-score/1';
/** The protocol a record's responses followed; a record naming another protocol is refused, never scored. */
export const RATING_PROTOCOL = 'polaris-first-screen-protocol/1';
export const ARMS = ['dossier', 'plain', 'reference'] as const;
export const READERS = ['model', 'human'] as const;
export const CALIBRATION_CHECKS = ['not-run', 'agrees', 'disagrees'] as const;
/** The human reader's exposure to the first screen before the recall questions, in milliseconds. */
export const HUMAN_EXPOSURE_MS = 10_000;
/** The five-point scale; a rating outside it is refused. */
export const SCALE_MIN = 1;
export const SCALE_MAX = 5;
/** A reason is asked for as one sentence and recorded as one line of at most this many characters; the sentence count is not checked. */
export const REASON_MAX = 300;

export type Arm = (typeof ARMS)[number];
export type Reader = (typeof READERS)[number];
export type CalibrationCheck = (typeof CALIBRATION_CHECKS)[number];

export interface RatingSubject {
  readonly id: string;
  readonly arm: Arm;
  /** SHA-256 of the first-screen screenshot's bytes. */
  readonly firstScreen: string;
  /** SHA-256 of the full-page screenshot's bytes, or null when only the first screen is rated. */
  readonly fullPage: string | null;
  readonly answerKey: string;
  /** Where a later slice stores scores per token set and per mechanism version; null when not recorded. */
  readonly tokenSet: string | null;
  readonly mechanismVersion: string | null;
}
export interface PoleKey { readonly name: string; readonly aliases: readonly string[] }
export interface AnswerKey { readonly id: string; readonly thesis: readonly string[]; readonly poles: readonly PoleKey[] }
export interface Rating { readonly score: number; readonly reason: string }
export type Exposure = { readonly kind: 'timed'; readonly milliseconds: number } | { readonly kind: 'single-view' };
export interface RecallAnswer { readonly exposure: Exposure; readonly whatIsIt: string; readonly parts: readonly string[] }
export interface RatingResponse {
  readonly session: { readonly id: string; readonly reader: Reader; readonly model: string | null };
  readonly subject: string;
  /** Null when the session gave no recall answer; that response's recall is Unknown, never zero. */
  readonly recall: RecallAnswer | null;
  readonly ratings: { readonly trust: Rating; readonly clarity: Rating };
  readonly calibration: { readonly ownerSpecimen: CalibrationCheck; readonly humanPanel: CalibrationCheck };
}
export interface RatingRecord {
  readonly format: typeof RATING_RECORD_FORMAT;
  readonly protocol: typeof RATING_PROTOCOL;
  readonly subjects: readonly RatingSubject[];
  readonly answerKeys: readonly AnswerKey[];
  readonly responses: readonly RatingResponse[];
}

const SHA256 = /^[0-9a-f]{64}$/u;
const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/u;
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
/** A key term must hold a word, or it could never be recalled and would only lower a score. */
const isTermList = (value: unknown): value is string[] => isTextList(value) && value.every((term) => words(term).size > 0);
const keysAre = (value: Record<string, unknown>, keys: readonly string[]): boolean => {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
};
const includes = <T extends string>(list: readonly T[], value: unknown): value is T => (list as readonly unknown[]).includes(value);

function ratingRefusal(value: unknown): string | undefined {
  if (!isRecord(value) || !keysAre(value, ['score', 'reason'])) return 'is an object of score and reason';
  const score = value['score'];
  if (typeof score !== 'number' || !Number.isInteger(score) || score < SCALE_MIN || score > SCALE_MAX) return `score is an integer from ${SCALE_MIN} to ${SCALE_MAX}`;
  const reason = value['reason'];
  if (!isText(reason) || reason.length > REASON_MAX || /[\r\n]/u.test(reason)) return `reason is one line of at most ${REASON_MAX} characters`;
  return undefined;
}

function recallRefusal(value: unknown, reader: unknown): string | undefined {
  if (value === null) return undefined;
  if (!isRecord(value) || !keysAre(value, ['exposure', 'whatIsIt', 'parts'])) return 'is null or an object of exposure, whatIsIt and parts';
  const exposure = value['exposure'];
  if (!isRecord(exposure)) return 'exposure is an object';
  if (reader === 'human') {
    if (!keysAre(exposure, ['kind', 'milliseconds']) || exposure['kind'] !== 'timed' || exposure['milliseconds'] !== HUMAN_EXPOSURE_MS) return `a human reader's exposure is timed at ${HUMAN_EXPOSURE_MS} milliseconds`;
  } else if (!keysAre(exposure, ['kind']) || exposure['kind'] !== 'single-view') return "a model reader's exposure is a single view";
  if (typeof value['whatIsIt'] !== 'string') return 'whatIsIt is text (empty when the reader could not say)';
  if (!Array.isArray(value['parts']) || !value['parts'].every((part) => typeof part === 'string')) return 'parts is a list of text';
  return undefined;
}

/** Every reason the parsed document is not a rating record of this format, in a fixed order; empty when it is one. */
export function ratingRecordRefusals(value: unknown): string[] {
  if (!isRecord(value)) return ['the record is a JSON object'];
  const out: string[] = [];
  if (!keysAre(value, ['format', 'protocol', 'subjects', 'answerKeys', 'responses'])) out.push('the record holds exactly format, protocol, subjects, answerKeys and responses');
  if (value['format'] !== RATING_RECORD_FORMAT) out.push(`format is ${RATING_RECORD_FORMAT}`);
  if (value['protocol'] !== RATING_PROTOCOL) out.push(`protocol is ${RATING_PROTOCOL}`);
  const keyIds = new Set<string>();
  const answerKeys = value['answerKeys'];
  if (!Array.isArray(answerKeys)) out.push('answerKeys is a list');
  else answerKeys.forEach((key: unknown, index) => {
    const at = `answer key ${index + 1}`;
    if (!isRecord(key) || !keysAre(key, ['id', 'thesis', 'poles'])) { out.push(`${at} is an object of id, thesis and poles`); return; }
    if (typeof key['id'] !== 'string' || !ID.test(key['id'])) out.push(`${at}: id is a lower-case name`);
    else if (keyIds.has(key['id'])) out.push(`${at}: id ${key['id']} is already used`);
    else keyIds.add(key['id']);
    if (!isTermList(key['thesis']) || key['thesis'].length === 0) out.push(`${at}: thesis is a non-empty list of terms, each with a letter or digit`);
    const poles = key['poles'];
    if (!Array.isArray(poles) || poles.length === 0) out.push(`${at}: poles is a non-empty list`);
    else {
      const names = new Set<string>();
      poles.forEach((pole: unknown, poleIndex) => {
        if (!isRecord(pole) || !keysAre(pole, ['name', 'aliases']) || !isTermList([pole['name']]) || !isTermList(pole['aliases'])) {
          out.push(`${at}: pole ${poleIndex + 1} is an object of a name and a list of aliases, each with a letter or digit`);
          return;
        }
        const name = [...words(pole['name'] as string)].join(' ');
        if (names.has(name)) out.push(`${at}: pole ${poleIndex + 1} repeats the Pole ${String(pole['name'])}`);
        names.add(name);
      });
    }
  });
  const subjects = value['subjects'];
  const subjectIds = new Map<string, boolean>();
  const digests = new Set<string>();
  if (!Array.isArray(subjects)) out.push('subjects is a list');
  else subjects.forEach((subject: unknown, index) => {
    const at = `subject ${index + 1}`;
    if (!isRecord(subject) || !keysAre(subject, ['id', 'arm', 'firstScreen', 'fullPage', 'answerKey', 'tokenSet', 'mechanismVersion'])) {
      out.push(`${at} is an object of id, arm, firstScreen, fullPage, answerKey, tokenSet and mechanismVersion`);
      return;
    }
    const id = subject['id'];
    if (typeof id !== 'string' || !ID.test(id)) out.push(`${at}: id is a lower-case name`);
    else if (subjectIds.has(id)) out.push(`${at}: id ${id} is already used`);
    if (!includes(ARMS, subject['arm'])) out.push(`${at}: arm is one of ${ARMS.join(', ')}`);
    const firstScreen = subject['firstScreen'], fullPage = subject['fullPage'];
    if (typeof firstScreen !== 'string' || !SHA256.test(firstScreen)) out.push(`${at}: firstScreen is the SHA-256 of the screenshot's bytes`);
    if (fullPage !== null && (typeof fullPage !== 'string' || !SHA256.test(fullPage))) out.push(`${at}: fullPage is null or the SHA-256 of the screenshot's bytes`);
    for (const digest of [firstScreen, fullPage]) {
      if (typeof digest !== 'string') continue;
      if (digests.has(digest)) out.push(`${at}: screenshot ${digest} is already named by a subject`);
      digests.add(digest);
    }
    if (typeof subject['answerKey'] !== 'string' || !keyIds.has(subject['answerKey'])) out.push(`${at}: answerKey names an answer key`);
    for (const member of ['tokenSet', 'mechanismVersion']) if (subject[member] !== null && !isText(subject[member])) out.push(`${at}: ${member} is null or a name`);
    if (typeof id === 'string' && ID.test(id)) subjectIds.set(id, true);
  });
  const responses = value['responses'];
  const sessions = new Set<string>();
  if (!Array.isArray(responses)) out.push('responses is a list');
  else responses.forEach((response: unknown, index) => {
    const at = `response ${index + 1}`;
    if (!isRecord(response) || !keysAre(response, ['session', 'subject', 'recall', 'ratings', 'calibration'])) {
      out.push(`${at} is an object of session, subject, recall, ratings and calibration`);
      return;
    }
    const session = response['session'];
    if (!isRecord(session) || !keysAre(session, ['id', 'reader', 'model']) || !isText(session['id']) || !includes(READERS, session['reader'])) {
      out.push(`${at}: session is an object of an id, a reader (${READERS.join(' or ')}) and a model`);
    } else {
      if (sessions.has(session['id'])) out.push(`${at}: session ${session['id']} already rated a subject; each subject needs a fresh session`);
      sessions.add(session['id']);
      if (session['reader'] === 'model' ? !isText(session['model']) : session['model'] !== null) out.push(`${at}: a model reader names its model and a human reader names none`);
    }
    if (typeof response['subject'] !== 'string' || !subjectIds.has(response['subject'])) out.push(`${at}: subject names a subject`);
    const recallWhy = recallRefusal(response['recall'], isRecord(session) ? session['reader'] : undefined);
    if (recallWhy !== undefined) out.push(`${at}: recall ${recallWhy}`);
    const ratings = response['ratings'];
    if (!isRecord(ratings) || !keysAre(ratings, ['trust', 'clarity'])) out.push(`${at}: ratings is an object of trust and clarity`);
    else for (const name of ['trust', 'clarity']) {
      const why = ratingRefusal(ratings[name]);
      if (why !== undefined) out.push(`${at}: ${name} ${why}`);
    }
    const calibration = response['calibration'];
    if (!isRecord(calibration) || !keysAre(calibration, ['ownerSpecimen', 'humanPanel'])
      || !includes(CALIBRATION_CHECKS, calibration['ownerSpecimen']) || !includes(CALIBRATION_CHECKS, calibration['humanPanel'])) {
      out.push(`${at}: calibration holds ownerSpecimen and humanPanel, each one of ${CALIBRATION_CHECKS.join(', ')}`);
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// Recall by set overlap. Text is NFKC-folded, lower-cased and split at every character that is not a letter or a digit; a term (or a
// Pole name or alias) is recalled when every one of its words is in the answer's word set. Order, inflection and synonyms beyond the
// listed aliases do not count: the scorer is exact so two runs over one record agree, and a looser match is a new answer key.

/** The word set of a text. */
export const words = (text: string): ReadonlySet<string> => new Set(text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 0));
const termIn = (term: string, answer: ReadonlySet<string>): boolean => {
  const termWords = [...words(term)];
  return termWords.length > 0 && termWords.every((word) => answer.has(word));
};
const poleIn = (pole: PoleKey, answer: ReadonlySet<string>): boolean => [pole.name, ...pole.aliases].some((name) => termIn(name, answer));

export interface RecallScore {
  /** Thesis terms recalled in the what-is-it answer, of all thesis terms. */
  readonly thesis: { readonly recalled: number; readonly of: number };
  /** Poles named by at least one part, read part by part, of all Poles. */
  readonly poles: { readonly recalled: number; readonly of: number };
  /** Parts that name at least one Pole, of all parts the reader gave (0 of 0 when the reader gave none). */
  readonly partsOnKey: { readonly matched: number; readonly of: number };
}

export function scoreRecall(recall: RecallAnswer, key: AnswerKey): RecallScore {
  const what = words(recall.whatIsIt);
  const parts = recall.parts.map(words);
  return {
    thesis: { recalled: key.thesis.filter((term) => termIn(term, what)).length, of: key.thesis.length },
    poles: { recalled: key.poles.filter((pole) => parts.some((part) => poleIn(pole, part))).length, of: key.poles.length },
    partsOnKey: { matched: parts.filter((part) => key.poles.some((pole) => poleIn(pole, part))).length, of: parts.length },
  };
}

// ---------------------------------------------------------------------------
// The score. Fractions are kept as integer counts and a mean is rounded to three places, so the output is byte-stable.

const round3 = (value: number): number => Math.round(value * 1000) / 1000;
const median = (sorted: readonly number[]): number => {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

export type Unknown = { readonly state: 'unknown'; readonly reason: string };
export interface RatingSummary {
  /** Responses per scale point, from 1 to 5. */
  readonly counts: readonly number[];
  readonly median: number;
  readonly mean: number;
}
export interface RecallSummary {
  readonly answered: number;
  /** Mean per-response fraction of thesis terms recalled. */
  readonly thesis: number;
  readonly poles: number;
  readonly partsOnKey: number | null;
}
export interface CheckCounts { readonly agrees: number; readonly disagrees: number; readonly notRun: number }
export type ReaderGroupScore = Unknown | {
  readonly state: 'measured';
  readonly epistemic: 'Inferred' | 'Observed';
  readonly responses: number;
  readonly sessions: readonly string[];
  /** For a model group: `calibrated` only when every response has both checks run; a human group is the panel and is not calibrated. */
  readonly calibration: 'calibrated' | 'uncalibrated' | 'not-applicable';
  /** Each check's outcome counted over the group's responses, so a calibrated group the panel contradicted reads as such. */
  readonly checks: { readonly ownerSpecimen: CheckCounts; readonly humanPanel: CheckCounts };
  readonly trust: RatingSummary;
  readonly clarity: RatingSummary;
  readonly recall: RecallSummary | Unknown;
};
export interface SubjectScore {
  readonly subject: string;
  readonly arm: Arm;
  readonly firstScreen: string;
  readonly fullPage: string | null;
  readonly tokenSet: string | null;
  readonly mechanismVersion: string | null;
  readonly model: ReaderGroupScore;
  readonly human: ReaderGroupScore;
}
export type RatingScore =
  | { readonly format: typeof RATING_SCORE_FORMAT; readonly state: 'refused'; readonly refusals: readonly string[] }
  | { readonly format: typeof RATING_SCORE_FORMAT; readonly state: 'unknown'; readonly reason: string; readonly subjects: readonly SubjectScore[] }
  | { readonly format: typeof RATING_SCORE_FORMAT; readonly state: 'measured'; readonly subjects: readonly SubjectScore[] };

function summarize(scores: readonly number[]): RatingSummary {
  const sorted = [...scores].sort((a, b) => a - b);
  const counts = Array.from({ length: SCALE_MAX - SCALE_MIN + 1 }, (_, index) => scores.filter((score) => score === SCALE_MIN + index).length);
  return { counts, median: median(sorted), mean: round3(scores.reduce((sum, score) => sum + score, 0) / scores.length) };
}

const checkCounts = (responses: readonly RatingResponse[], check: 'ownerSpecimen' | 'humanPanel'): CheckCounts => ({
  agrees: responses.filter((response) => response.calibration[check] === 'agrees').length,
  disagrees: responses.filter((response) => response.calibration[check] === 'disagrees').length,
  notRun: responses.filter((response) => response.calibration[check] === 'not-run').length,
});

function groupScore(reader: Reader, responses: readonly RatingResponse[], key: AnswerKey): ReaderGroupScore {
  if (responses.length === 0) return { state: 'unknown', reason: `no ${reader} reader has rated this subject` };
  const recalls = responses.flatMap((response) => (response.recall === null ? [] : [scoreRecall(response.recall, key)]));
  const mean = (values: readonly number[]): number => round3(values.reduce((sum, value) => sum + value, 0) / values.length);
  const withParts = recalls.filter((recall) => recall.partsOnKey.of > 0);
  const recall: RecallSummary | Unknown = recalls.length === 0
    ? { state: 'unknown', reason: `no ${reader} reader answered the recall questions` }
    : {
        answered: recalls.length,
        thesis: mean(recalls.map((one) => one.thesis.recalled / one.thesis.of)),
        poles: mean(recalls.map((one) => one.poles.recalled / one.poles.of)),
        partsOnKey: withParts.length === 0 ? null : mean(withParts.map((one) => one.partsOnKey.matched / one.partsOnKey.of)),
      };
  const calibrated = responses.every((response) => response.calibration.ownerSpecimen !== 'not-run' && response.calibration.humanPanel !== 'not-run');
  return {
    state: 'measured',
    epistemic: reader === 'model' ? 'Inferred' : 'Observed',
    responses: responses.length,
    sessions: responses.map((response) => response.session.id),
    calibration: reader === 'human' ? 'not-applicable' : calibrated ? 'calibrated' : 'uncalibrated',
    checks: { ownerSpecimen: checkCounts(responses, 'ownerSpecimen'), humanPanel: checkCounts(responses, 'humanPanel') },
    trust: summarize(responses.map((response) => response.ratings.trust.score)),
    clarity: summarize(responses.map((response) => response.ratings.clarity.score)),
    recall,
  };
}

/** Scores a parsed record: refused with every reason when it is not a record of this format; otherwise one score per subject, in the
 * record's order, each reader kind apart. With no response at all the whole score is Unknown, never zero. */
export function scoreRatings(value: unknown): RatingScore {
  const refusals = ratingRecordRefusals(value);
  if (refusals.length > 0) return { format: RATING_SCORE_FORMAT, state: 'refused', refusals };
  const record = value as RatingRecord;
  const keys = new Map(record.answerKeys.map((key) => [key.id, key]));
  const subjects = record.subjects.map((subject): SubjectScore => {
    const key = keys.get(subject.answerKey)!;
    const mine = record.responses.filter((response) => response.subject === subject.id);
    return {
      subject: subject.id, arm: subject.arm, firstScreen: subject.firstScreen, fullPage: subject.fullPage,
      tokenSet: subject.tokenSet, mechanismVersion: subject.mechanismVersion,
      model: groupScore('model', mine.filter((response) => response.session.reader === 'model'), key),
      human: groupScore('human', mine.filter((response) => response.session.reader === 'human'), key),
    };
  });
  return record.responses.length === 0
    ? { format: RATING_SCORE_FORMAT, state: 'unknown', reason: 'the record holds no response', subjects }
    : { format: RATING_SCORE_FORMAT, state: 'measured', subjects };
}
