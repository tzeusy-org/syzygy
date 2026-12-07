import { isRecord, sha256 } from '@syzygy/support';
import { projectCostLedgerRow } from './cost-ledger.js';
import { readRecordedUrl } from './run-record.js';
import { RUN_ID } from './state-directory.js';

/** The live scorecard (pursuit 2026-11-21 Q13 slice 3, syzygy-3efd.57): numbers for finished dossier runs of a small live corpus,
 * scored against frozen per-shape reader questions. A local tool, not a specification: a score is advice, never a readiness input,
 * verdict or gate. Pure: the caller reads the files (`live-scorecard-read.ts`) and hands over bytes and parsed documents.
 *
 * Inputs: a frozen questions file (version 1 `scripts/dossier_live_scorecard.json` or version 2 `scripts/dossier_live_scorecard-v2.json`,
 * each bound by the SHA-256 of its exact bytes), the closed Execution Record (`record.json`) of each finished run, and at most one grade
 * record per run, which a fresh grader writes as marks only. Output: identifiers, counts and shares; never draft text, question text, quoted source or a clone path.
 *
 * Elapsed time, tokens and paired review rounds are the cost ledger's own projection (`projectCostLedgerRow`), not a second reading. A run
 * is scored only when it binds a policy the questions file admits (syzygy-3efd.24; version 2 leaves out 1.0.0 and 4.0.0); one bound to
 * any other, or a record of a format this module does not read, is listed as not scored. A run pinned to a commit other than its corpus entry's is listed apart (`otherPin`) and left out
 * of every share, so a share never mixes commits. An entry or kind with no graded run is Unknown, never zero (VIS-2), and carries no count
 * beside its Unknown. Refusals name inputs by position, never by their text.
 *
 * Instrument version 2 (`scripts/dossier_live_scorecard-v2.json`, format `polaris-live-scorecard-questions/2`, syzygy-9xau) keeps version 1's
 * questions and corpus, admits a different policy list and is scored apart per admitted policy: its scorecard (`polaris-live-scorecard/2`)
 * carries one set of per-entry, per-kind and corpus figures per admitted policy and no share pooled across policies, because what a run may
 * cite, and what its site discloses, differ between them (the instrument's `policy.comparability` says how). A version 1 instrument is read and scored as before,
 * into `polaris-live-scorecard/1`.
 *
 * These questions are a separate instrument from the question file of syzygy-5dhm.21 (`packages/polaris-generation-core/src/question-file.ts`):
 * that file holds the questions that reach authoring, reader and comparison roles; these are grader-only, per repository shape, and
 * never reach an author. */

export const QUESTIONS_FORMAT = 'polaris-live-scorecard-questions/1';
/** Version 2's format: the admitted policies are distinct by path and by version, and each is scored apart. */
export const QUESTIONS_FORMAT_PARTITIONED = 'polaris-live-scorecard-questions/2';
export const GRADE_FORMAT = 'polaris-live-scorecard-grade/1';
export const SCORECARD_FORMAT = 'polaris-live-scorecard/1';
export const SCORECARD_FORMAT_PARTITIONED = 'polaris-live-scorecard/2';
export const MARKS = ['answered', 'partial', 'missed'] as const;
export type Mark = (typeof MARKS)[number];
export const GRADER_KINDS = ['model-session', 'person'] as const;
const EXECUTION_RECORD_FORMATS: readonly string[] = ['polaris-dossier-execution-record/1', 'polaris-dossier-execution-record/2'];

const ENTRY_ID = /^L[0-9]{1,2}$/u;
const SLUG = /^[a-z][a-z0-9-]{0,63}$/u;
const HEX40 = /^[0-9a-f]{40}$/u;
const HEX64 = /^[0-9a-f]{64}$/u;
const SESSION = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/u;

export interface Question { readonly id: string; readonly kind: string }
export interface CorpusEntry { readonly id: string; readonly repository: string; readonly commit: string; readonly shape: string }
export interface AdmittedPolicy { readonly path: string; readonly policyVersion: string; readonly sha256: string }
export interface Questions {
  readonly sha256: string;
  readonly version: number;
  /** Whether figures are computed per admitted policy (format 2) or pooled over every admitted policy (format 1). */
  readonly partitioned: boolean;
  readonly kinds: readonly string[];
  readonly admitted: readonly AdmittedPolicy[];
  readonly corpus: readonly CorpusEntry[];
  readonly shapes: ReadonlyMap<string, readonly Question[]>;
}

const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= 1024;
const prose = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= 8192;
const keysAre = (value: Readonly<Record<string, unknown>>, keys: readonly string[]): boolean =>
  Object.keys(value).sort().join(',') === [...keys].sort().join(',');

/** The questions file, checked in full; a list of faults otherwise. `doc` is the parse of exactly `bytes`. */
export function readQuestions(bytes: Uint8Array, doc: unknown): { ok: true; questions: Questions } | { ok: false; faults: string[] } {
  const faults: string[] = [];
  const fail = (fault: string) => ({ ok: false as const, faults: [...faults, fault] });
  if (!isRecord(doc) || (doc['format'] !== QUESTIONS_FORMAT && doc['format'] !== QUESTIONS_FORMAT_PARTITIONED)) {
    return fail(`format must be ${QUESTIONS_FORMAT} or ${QUESTIONS_FORMAT_PARTITIONED}`);
  }
  const partitioned = doc['format'] === QUESTIONS_FORMAT_PARTITIONED;
  if (!Number.isSafeInteger(doc['version']) || (doc['version'] as number) < 1) return fail('version must be a positive integer');
  if (!Array.isArray(doc['marks']) || doc['marks'].join(',') !== MARKS.join(',')) return fail(`marks must be exactly ${MARKS.join(', ')}`);
  const kinds = doc['kinds'];
  if (!Array.isArray(kinds) || kinds.length === 0 || !kinds.every((kind) => typeof kind === 'string' && SLUG.test(kind)) || new Set(kinds).size !== kinds.length) {
    return fail('kinds must be a non-empty list of distinct slugs');
  }
  const policy = doc['policy'];
  const admittedRaw = isRecord(policy) ? policy['admitted'] : undefined;
  if (!Array.isArray(admittedRaw) || admittedRaw.length === 0) return fail('policy.admitted must list at least one policy');
  if (partitioned && !prose(isRecord(policy) ? policy['comparability'] : undefined)) return fail('policy.comparability must say why figures are kept apart');
  const admitted: AdmittedPolicy[] = [];
  for (const [index, row] of admittedRaw.entries()) {
    if (!isRecord(row) || !keysAre(row, ['path', 'policyVersion', 'sha256']) || !text(row['path']) || !text(row['policyVersion'])
      || typeof row['sha256'] !== 'string' || !HEX64.test(row['sha256'])) {
      faults.push(`policy.admitted[${index}] must carry exactly a path, policyVersion and SHA-256`);
      continue;
    }
    if (partitioned && admitted.some((other) => other.path === row['path'] || other.policyVersion === row['policyVersion'])) {
      faults.push(`policy.admitted[${index}] repeats a path or a policyVersion`);
      continue;
    }
    admitted.push({ path: row['path'], policyVersion: row['policyVersion'], sha256: row['sha256'] });
  }
  const shapesRaw = doc['shapes'];
  if (!isRecord(shapesRaw) || Object.keys(shapesRaw).length === 0) return fail('shapes must name at least one shape');
  const shapes = new Map<string, readonly Question[]>();
  const questionIds = new Set<string>();
  for (const [shapeIndex, [shape, list]] of Object.entries(shapesRaw).entries()) {
    if (!SLUG.test(shape)) { faults.push(`shapes key ${shapeIndex} is not a slug`); continue; }
    if (!Array.isArray(list) || list.length === 0) { faults.push(`shapes[${shapeIndex}] has no questions`); continue; }
    const questions: Question[] = [];
    for (const [index, row] of list.entries()) {
      if (!isRecord(row) || !keysAre(row, ['id', 'kind', 'text']) || typeof row['id'] !== 'string' || !SLUG.test(row['id'])
        || typeof row['kind'] !== 'string' || !kinds.includes(row['kind']) || !text(row['text'])) {
        faults.push(`shapes[${shapeIndex}][${index}] must carry exactly an id slug, one of the kinds and its text`);
        continue;
      }
      if (questionIds.has(row['id'])) { faults.push(`shapes[${shapeIndex}][${index}] repeats a question id`); continue; }
      questionIds.add(row['id']);
      questions.push({ id: row['id'], kind: row['kind'] });
    }
    shapes.set(shape, questions);
  }
  const corpusRaw = isRecord(doc['corpus']) ? doc['corpus']['entries'] : undefined;
  if (!Array.isArray(corpusRaw) || corpusRaw.length === 0) return fail('corpus.entries must list at least one repository');
  const corpus: CorpusEntry[] = [];
  const seenIds = new Set<string>();
  const seenRepositories = new Set<string>();
  for (const [index, row] of corpusRaw.entries()) {
    const url = isRecord(row) && typeof row['repository'] === 'string' ? readRecordedUrl(row['repository']) : null;
    if (!isRecord(row) || typeof row['id'] !== 'string' || !ENTRY_ID.test(row['id']) || url === null
      || typeof row['commit'] !== 'string' || !HEX40.test(row['commit']) || typeof row['shape'] !== 'string' || !shapes.has(row['shape'])) {
      faults.push(`corpus.entries[${index}] must carry an id, a repository URL, a 40-hex commit and a shape this file defines`);
      continue;
    }
    if (seenIds.has(row['id']) || seenRepositories.has(url)) { faults.push(`corpus.entries[${index}] repeats an id or a repository`); continue; }
    seenIds.add(row['id']);
    seenRepositories.add(url);
    corpus.push({ id: row['id'], repository: url, commit: row['commit'], shape: row['shape'] });
  }
  if (faults.length > 0) return { ok: false, faults };
  return { ok: true, questions: { sha256: sha256(bytes), version: doc['version'] as number, partitioned, kinds, admitted, corpus, shapes } };
}

/** What the scorecard takes from one closed Execution Record. */
export interface RunFacts {
  readonly runId: string;
  readonly repository: string;
  readonly commit: string;
  readonly policy: { readonly path: string; readonly policyVersion: string; readonly sha256: string };
  readonly ledger: ReturnType<typeof projectCostLedgerRow>;
}

/** The facts of one Execution Record; a record of another format with a readable run id is `unread` (listed as not scored); a fault
 * otherwise. A record that names no readable subject cannot be placed in the corpus. */
export function readRunFacts(doc: unknown): RunFacts | { readonly unread: string; readonly why: 'record-format-not-read' } | { readonly fault: string } {
  if (!isRecord(doc) || typeof doc['format'] !== 'string') return { fault: 'not-an-execution-record' };
  if (typeof doc['runId'] !== 'string' || !RUN_ID.test(doc['runId'])) return { fault: 'run-id-malformed' };
  if (!EXECUTION_RECORD_FORMATS.includes(doc['format'])) return { unread: doc['runId'], why: 'record-format-not-read' };
  if (typeof doc['closedAt'] !== 'string') return { fault: 'close-instant-malformed' };
  const subject = doc['subject'];
  const repository = isRecord(subject) && isRecord(subject['repository']) && typeof subject['repository']['url'] === 'string'
    ? readRecordedUrl(subject['repository']['url']) : null;
  const pinned = isRecord(subject) && isRecord(subject['pinnedRevision']) ? subject['pinnedRevision']['commit'] : undefined;
  const policy = isRecord(subject) ? subject['screeningPolicy'] : undefined;
  if (repository === null || typeof pinned !== 'string' || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(pinned)
    || !isRecord(policy) || typeof policy['path'] !== 'string' || typeof policy['policyVersion'] !== 'string' || typeof policy['sha256'] !== 'string') {
    return { fault: 'subject-unreadable' };
  }
  return {
    runId: doc['runId'],
    repository,
    commit: pinned,
    policy: { path: policy['path'], policyVersion: policy['policyVersion'], sha256: policy['sha256'] },
    ledger: projectCostLedgerRow({ runId: doc['runId'], closedAt: doc['closedAt'], ...(Object.hasOwn(doc, 'stepMeasures') ? { stepMeasures: doc['stepMeasures'] } : {}), ...(Object.hasOwn(doc, 'sessionUsage') ? { sessionUsage: doc['sessionUsage'] } : {}) }),
  };
}

export interface Grade {
  readonly runId: string;
  readonly questionsSha256: string;
  readonly grader: (typeof GRADER_KINDS)[number];
  readonly marks: ReadonlyMap<string, Mark>;
}

/** One grade record, checked for form only (its questions are checked against the run's shape when scored); a fault otherwise. */
export function readGrade(doc: unknown): Grade | { readonly fault: string } {
  if (!isRecord(doc) || doc['format'] !== GRADE_FORMAT) return { fault: 'not-a-grade-record' };
  if (!keysAre(doc, ['format', 'runId', 'questionsSha256', 'grader', 'marks'])) return { fault: 'grade-members' };
  if (typeof doc['runId'] !== 'string' || !RUN_ID.test(doc['runId'])) return { fault: 'grade-run-id' };
  if (typeof doc['questionsSha256'] !== 'string' || !HEX64.test(doc['questionsSha256'])) return { fault: 'grade-questions-digest' };
  const grader = doc['grader'];
  if (!isRecord(grader) || !keysAre(grader, ['kind', 'session']) || !GRADER_KINDS.includes(grader['kind'] as never)
    || typeof grader['session'] !== 'string' || !SESSION.test(grader['session'])) return { fault: 'grade-grader' };
  const marksRaw = doc['marks'];
  if (!isRecord(marksRaw) || Object.keys(marksRaw).length === 0) return { fault: 'grade-marks' };
  const marks = new Map<string, Mark>();
  for (const [id, mark] of Object.entries(marksRaw)) {
    if (!SLUG.test(id) || !MARKS.includes(mark as Mark)) return { fault: 'grade-marks' };
    marks.set(id, mark as Mark);
  }
  return { runId: doc['runId'], questionsSha256: doc['questionsSha256'], grader: grader['kind'] as Grade['grader'], marks };
}

export interface Tally { readonly questions: number; readonly answered: number; readonly partial: number; readonly missed: number }
export type Share = { readonly label: 'Inferred'; readonly value: number } | { readonly label: 'Unknown'; readonly why: string };
const EMPTY: Tally = { questions: 0, answered: 0, partial: 0, missed: 0 };
const add = (a: Tally, b: Tally): Tally => ({ questions: a.questions + b.questions, answered: a.answered + b.answered, partial: a.partial + b.partial, missed: a.missed + b.missed });
/** Answered over graded questions, to four decimal places; Unknown with no graded question. */
export const shareOf = (tally: Tally, why: string): Share => (tally.questions === 0
  ? { label: 'Unknown', why } : { label: 'Inferred', value: Math.round((tally.answered * 10_000) / tally.questions) / 10_000 });
/** A tally and its share, or the Unknown share alone: no count stands beside an Unknown, so none can be read as a zero. */
const tallied = (tally: Tally, why: string) => {
  const share = shareOf(tally, why);
  return share.label === 'Unknown' ? { answeredShare: share } : { ...tally, answeredShare: share };
};

type Reader = { readonly state: 'graded'; readonly grader: Grade['grader'] } & Tally | { readonly state: 'unknown'; readonly why: string };

interface ScoredRun { readonly facts: RunFacts; readonly entry: CorpusEntry; readonly reader: Reader; readonly byKind: Map<string, Tally> }
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The per-entry, per-kind and corpus figures over one set of scored runs (every admitted policy's in format 1, one policy's in format 2). */
function figures(questions: Questions, scored: readonly ScoredRun[], otherPin: readonly { readonly entry: string }[]) {
  const entries = questions.corpus.map((entry) => {
    const mine = scored.filter((run) => run.entry.id === entry.id);
    const graded = mine.filter((run) => run.reader.state === 'graded');
    const tally = graded.reduce((sum, run) => add(sum, run.reader as Tally), EMPTY);
    return {
      entry: entry.id, shape: entry.shape, scoredRuns: mine.length, gradedRuns: graded.length,
      otherPinRuns: otherPin.filter((run) => run.entry === entry.id).length,
      ...tallied(tally, mine.length === 0 ? 'no-scored-run' : 'no-graded-run'),
    };
  });
  const byKind = questions.kinds.map((kind) => {
    const contributing = scored.filter((run) => run.byKind.has(kind));
    const tally = contributing.reduce((sum, run) => add(sum, run.byKind.get(kind)!), EMPTY);
    return { kind, gradedRuns: contributing.length, ...tallied(tally, 'no-graded-question-of-this-kind') };
  });
  const total = scored.filter((run) => run.reader.state === 'graded').reduce((sum, run) => add(sum, run.reader as Tally), EMPTY);
  return {
    entries,
    byKind,
    corpus: {
      entries: entries.length,
      entriesScored: entries.filter((entry) => entry.scoredRuns > 0).length,
      entriesGraded: entries.filter((entry) => entry.gradedRuns > 0).length,
      scoredRuns: scored.length,
      gradedRuns: scored.filter((run) => run.reader.state === 'graded').length,
      otherPinRuns: otherPin.length,
      ...tallied(total, 'no-graded-run'),
    },
  };
}

export const SCORECARD_BASIS = 'Computed from the closed Execution Records and grade records supplied; every stored value is Inferred, and a model grader\'s marks are Inferred. Advice only: never a readiness input, verdict or gate.';

export function scoreLiveCorpus(questions: Questions, records: readonly unknown[], grades: readonly unknown[]):
  { ok: true; scorecard: Readonly<Record<string, unknown>> } | { ok: false; refusals: string[] } {
  const refusals: string[] = [];
  const runs: RunFacts[] = [];
  const notScored: { runId: string; why: string }[] = [];
  const positionOf = new Map<string, number>();
  records.forEach((doc, index) => {
    const facts = readRunFacts(doc);
    if ('fault' in facts) { refusals.push(`record ${index + 1}: ${facts.fault}`); return; }
    const runId = 'unread' in facts ? facts.unread : facts.runId;
    const earlier = positionOf.get(runId);
    if (earlier !== undefined) { refusals.push(`record ${index + 1}: the same run as record ${earlier}`); return; }
    positionOf.set(runId, index + 1);
    if ('unread' in facts) notScored.push({ runId, why: facts.why });
    else runs.push(facts);
  });
  const gradeOf = new Map<string, Grade>();
  const gradePositionOf = new Map<string, number>();
  grades.forEach((doc, index) => {
    const grade = readGrade(doc);
    if ('fault' in grade) { refusals.push(`grade ${index + 1}: ${grade.fault}`); return; }
    const earlier = gradePositionOf.get(grade.runId);
    if (earlier !== undefined) { refusals.push(`grade ${index + 1}: grades the same run as grade ${earlier}`); return; }
    if (!positionOf.has(grade.runId)) { refusals.push(`grade ${index + 1}: names no supplied record`); return; }
    gradePositionOf.set(grade.runId, index + 1);
    gradeOf.set(grade.runId, grade);
  });
  if (refusals.length > 0) return { ok: false, refusals };

  const entryOf = new Map(questions.corpus.map((entry) => [entry.repository, entry]));
  const otherPin: { runId: string; entry: string; policyVersion: string }[] = [];
  const scored: ScoredRun[] = [];
  for (const facts of runs) {
    const entry = entryOf.get(facts.repository);
    if (entry === undefined) { notScored.push({ runId: facts.runId, why: 'repository-not-in-corpus' }); continue; }
    const admitted = questions.admitted.some((policy) => policy.path === facts.policy.path
      && policy.policyVersion === facts.policy.policyVersion && policy.sha256 === facts.policy.sha256);
    if (!admitted) { notScored.push({ runId: facts.runId, why: 'policy-not-admitted' }); continue; }
    if (facts.commit !== entry.commit) { otherPin.push({ runId: facts.runId, entry: entry.id, policyVersion: facts.policy.policyVersion }); continue; }
    const shapeQuestions = questions.shapes.get(entry.shape)!;
    const grade = gradeOf.get(facts.runId);
    const byKind = new Map<string, Tally>();
    let reader: Reader;
    if (grade === undefined) reader = { state: 'unknown', why: 'no-grade-record' };
    else if (grade.questionsSha256 !== questions.sha256) reader = { state: 'unknown', why: 'grade-bound-to-other-questions' };
    else if (grade.marks.size !== shapeQuestions.length || !shapeQuestions.every((question) => grade.marks.has(question.id))) {
      reader = { state: 'unknown', why: 'grade-marks-differ-from-shape-questions' };
    } else {
      let tally = EMPTY;
      for (const question of shapeQuestions) {
        const mark = grade.marks.get(question.id)!;
        const one: Tally = { questions: 1, answered: mark === 'answered' ? 1 : 0, partial: mark === 'partial' ? 1 : 0, missed: mark === 'missed' ? 1 : 0 };
        tally = add(tally, one);
        byKind.set(question.kind, add(byKind.get(question.kind) ?? EMPTY, one));
      }
      reader = { state: 'graded', grader: grade.grader, ...tally };
    }
    scored.push({ facts, entry, reader, byKind });
  }

  scored.sort((a, b) => order(a.entry.id, b.entry.id) || order(a.facts.runId, b.facts.runId));
  notScored.sort((a, b) => order(a.runId, b.runId));
  otherPin.sort((a, b) => order(a.entry, b.entry) || order(a.runId, b.runId));
  const scoredIds = new Set(scored.map((run) => run.facts.runId));
  const gradesUnused = [...gradeOf.keys()].filter((runId) => !scoredIds.has(runId)).sort(order);
  const head = {
    label: 'Inferred',
    basis: SCORECARD_BASIS,
    questions: { version: questions.version, sha256: questions.sha256 },
    supplied: { records: records.length, grades: grades.length },
    runs: scored.map(({ facts, entry, reader }) => ({
      runId: facts.runId, entry: entry.id, shape: entry.shape, policyVersion: facts.policy.policyVersion,
      elapsedMs: facts.ledger.elapsedMs, tokens: facts.ledger.tokens, pairedReviewRounds: facts.ledger.pairedReviewRounds, reader,
    })),
  };
  if (!questions.partitioned) {
    return {
      ok: true,
      scorecard: {
        format: SCORECARD_FORMAT,
        ...head,
        otherPin: otherPin.map(({ runId, entry }) => ({ runId, entry })),
        notScored,
        gradesUnused: { count: gradesUnused.length, runIds: gradesUnused },
        ...figures(questions, scored, otherPin),
      },
    };
  }
  return {
    ok: true,
    scorecard: {
      format: SCORECARD_FORMAT_PARTITIONED,
      ...head,
      otherPin,
      notScored,
      gradesUnused: { count: gradesUnused.length, runIds: gradesUnused },
      partitions: questions.admitted.map(({ policyVersion }) => ({
        policyVersion,
        ...figures(questions, scored.filter((run) => run.facts.policy.policyVersion === policyVersion),
          otherPin.filter((run) => run.policyVersion === policyVersion)),
      })),
    },
  };
}
