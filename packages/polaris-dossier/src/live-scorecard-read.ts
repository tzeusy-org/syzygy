import * as fs from 'node:fs';
import * as path from 'node:path';
import { BoundedJsonError, parseBoundedJson } from '@syzygy/polaris-generation-core/live';
import { decodeUtf8, isRecord } from '@syzygy/support';
import { NotARegularFileError, PastBoundError, GrewWhileReadError, readBoundedFile } from './check-record-read.js';
import { CLOSE_RECORD_JSON_LIMITS } from './close.js';
import { readQuestions, scoreLiveCorpus, type Questions } from './live-scorecard.js';
import { RUN_LAYOUT } from './state-directory.js';

/** The live scorecard's file reads (syzygy-3efd.57). One guard (`guardedPath`) stands before every open, of the questions file, each record
 * and each grade alike: a path with a `..` segment is refused; so is one with a `run-*.agents` or `run-*.sessions` component, first as
 * written and then in the real path of its directory (`realpathSync`, which resolves every directory link), so a link cannot lead into
 * a private directory. Only then is the leaf opened, under that real directory, with O_NOFOLLOW: bounded, strict UTF-8 and bounded
 * JSON. A record must lie in a directory named for the run it names. Refusals are fixed reasons with the input's position, never its
 * text or path. Nothing is written. */

export const QUESTIONS_LIMITS = { maxBytes: 262_144, maxNodes: 20_000, maxDepth: 8 } as const;
export const GRADE_LIMITS = { maxBytes: 65_536, maxNodes: 2_000, maxDepth: 4 } as const;
const PRIVATE_DIRECTORY = /^run-.*\.(?:agents|sessions)$/u;
type Limits = { maxBytes: number; maxNodes: number; maxDepth: number };

class NotUtf8Error extends Error {}
class GuardRefusal extends Error {}

/** The real path to open `file` at, or a refusal. Never opens the file itself. */
export function guardedPath(file: string): string {
  if (file.split(/[\\/]/u).includes('..')) throw new GuardRefusal('path-has-dot-dot-segment');
  const lexical = path.resolve(file);
  if (lexical.split(path.sep).some((part) => PRIVATE_DIRECTORY.test(part))) throw new GuardRefusal('path-through-private-directory');
  let directory: string;
  try { directory = fs.realpathSync(path.dirname(lexical)); } catch { throw new GuardRefusal('directory-unresolvable'); }
  if (directory.split(path.sep).some((part) => PRIVATE_DIRECTORY.test(part))) throw new GuardRefusal('path-through-private-directory');
  return path.join(directory, path.basename(lexical));
}

function readJson(file: string, limits: Limits): { bytes: Buffer; doc: unknown; real: string } {
  const real = guardedPath(file);
  const bytes = readBoundedFile(real, limits.maxBytes, { followLink: false, refuseGrowth: true });
  const decoded = decodeUtf8(bytes);
  if (decoded === undefined) throw new NotUtf8Error();
  return { bytes, doc: parseBoundedJson(decoded, limits), real };
}

/** A fixed reason for a failed read: never the error's message, which may carry a path. */
function reasonOf(cause: unknown): string {
  if (cause instanceof GuardRefusal) return cause.message;
  if (cause instanceof NotUtf8Error) return 'not-strict-utf8';
  if (cause instanceof NotARegularFileError) return 'not-a-regular-file';
  if (cause instanceof PastBoundError) return 'over-byte-bound';
  if (cause instanceof GrewWhileReadError) return 'grew-while-read';
  if (cause instanceof BoundedJsonError) return 'json-malformed-or-over-bound';
  return 'unreadable';
}

/** The questions file read and checked; refusals otherwise. */
export function readQuestionsFile(file: string): { ok: true; questions: Questions } | { ok: false; refusals: string[] } {
  let read: { bytes: Buffer; doc: unknown };
  try { read = readJson(file, QUESTIONS_LIMITS); } catch (cause) { return { ok: false, refusals: [`questions: ${reasonOf(cause)}`] }; }
  const questions = readQuestions(read.bytes, read.doc);
  return questions.ok ? questions : { ok: false, refusals: questions.faults.map((fault) => `questions: ${fault}`) };
}

export function scoreFiles(questionsFile: string, recordFiles: readonly string[], gradeFiles: readonly string[]):
  ReturnType<typeof scoreLiveCorpus> {
  const refusals: string[] = [];
  const questions = readQuestionsFile(questionsFile);
  if (!questions.ok) refusals.push(...questions.refusals);
  const records: unknown[] = [];
  recordFiles.forEach((file, index) => {
    if (path.basename(file) !== RUN_LAYOUT.record) { refusals.push(`record ${index + 1}: not-a-record-json`); return; }
    try {
      const { doc, real } = readJson(file, CLOSE_RECORD_JSON_LIMITS);
      if (isRecord(doc) && doc['runId'] !== path.basename(path.dirname(real))) {
        refusals.push(`record ${index + 1}: run-directory-differs-from-record`);
        return;
      }
      records.push(doc);
    } catch (cause) { refusals.push(`record ${index + 1}: ${reasonOf(cause)}`); }
  });
  const grades: unknown[] = [];
  gradeFiles.forEach((file, index) => {
    try { grades.push(readJson(file, GRADE_LIMITS).doc); } catch (cause) { refusals.push(`grade ${index + 1}: ${reasonOf(cause)}`); }
  });
  if (!questions.ok || refusals.length > 0) return { ok: false, refusals };
  return scoreLiveCorpus(questions.questions, records, grades);
}
