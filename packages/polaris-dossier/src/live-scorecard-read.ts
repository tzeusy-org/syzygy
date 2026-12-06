import * as path from 'node:path';
import { parseBoundedJson } from '@syzygy/polaris-generation-core/live';
import { decodeUtf8, isRecord } from '@syzygy/support';
import { readBoundedFile } from './check-record-read.js';
import { CLOSE_RECORD_JSON_LIMITS } from './close.js';
import { readQuestions, scoreLiveCorpus } from './live-scorecard.js';
import { RUN_LAYOUT } from './state-directory.js';

/** The live scorecard's file reads (syzygy-3efd.57): bounded, strict UTF-8, no symbolic link followed at the file itself. A record path
 * must end `<run id>/record.json`, its directory named for the run the record names; a path through a `run-*.agents` or
 * `run-*.sessions` directory is refused before anything is opened. Nothing is written. */

export const QUESTIONS_LIMITS = { maxBytes: 262_144, maxNodes: 20_000, maxDepth: 8 } as const;
export const GRADE_LIMITS = { maxBytes: 65_536, maxNodes: 2_000, maxDepth: 4 } as const;
const PRIVATE_DIRECTORY = /^run-.*\.(?:agents|sessions)$/u;

const readJson = (file: string, limits: { maxBytes: number; maxNodes: number; maxDepth: number }): { bytes: Buffer; doc: unknown } => {
  const bytes = readBoundedFile(file, limits.maxBytes, { followLink: false, refuseGrowth: true });
  const decoded = decodeUtf8(bytes);
  if (decoded === undefined) throw new TypeError('not strict UTF-8');
  return { bytes, doc: parseBoundedJson(decoded, limits) };
};

const describe = (cause: unknown): string => (cause instanceof Error ? cause.name : 'unreadable');

export function scoreFiles(questionsFile: string, recordFiles: readonly string[], gradeFiles: readonly string[]):
  ReturnType<typeof scoreLiveCorpus> {
  const refusals: string[] = [];
  let questionsRead: { bytes: Buffer; doc: unknown } | undefined;
  try { questionsRead = readJson(questionsFile, QUESTIONS_LIMITS); } catch (cause) { refusals.push(`questions: ${describe(cause)}`); }
  const records: unknown[] = [];
  recordFiles.forEach((file, index) => {
    const parts = path.resolve(file).split(path.sep);
    if (parts.some((part) => PRIVATE_DIRECTORY.test(part))) { refusals.push(`record ${index + 1}: path-through-private-directory`); return; }
    if (path.basename(file) !== RUN_LAYOUT.record) { refusals.push(`record ${index + 1}: not-a-record-json`); return; }
    try {
      const { doc } = readJson(file, CLOSE_RECORD_JSON_LIMITS);
      if (isRecord(doc) && doc['runId'] !== path.basename(path.dirname(path.resolve(file)))) {
        refusals.push(`record ${index + 1}: run-directory-differs-from-record`);
        return;
      }
      records.push(doc);
    } catch (cause) { refusals.push(`record ${index + 1}: ${describe(cause)}`); }
  });
  const grades: unknown[] = [];
  gradeFiles.forEach((file, index) => {
    try { grades.push(readJson(file, GRADE_LIMITS).doc); } catch (cause) { refusals.push(`grade ${index + 1}: ${describe(cause)}`); }
  });
  if (questionsRead === undefined || refusals.length > 0) return { ok: false, refusals };
  const questions = readQuestions(questionsRead.bytes, questionsRead.doc);
  if (!questions.ok) return { ok: false, refusals: questions.faults.map((fault) => `questions: ${fault}`) };
  return scoreLiveCorpus(questions.questions, records, grades);
}
