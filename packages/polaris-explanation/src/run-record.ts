// The run record's shape (PEX-REQ-052, the minimal record of task 1.14): what a run names, written as the run goes. The command
// writes it after every step; until a stop is recorded its `state` is `incomplete` and it holds no `stop`, so the record of a run
// whose process ended between two steps reads as incomplete. A stopped record holds the content digest of the manifest and of
// every published file. Every value not reached is Unknown with its reason, never empty and never zero (VIS-2): an empty list
// in a stopped record is an observed absence.
//
// This is the record of a run with no loop: no session attempt or assessment exists in it, and the kept candidate is none. A run
// handed a stand-in author's result publishes it and records the candidate and its check results (syzygy-x0j4.4.3, tasks 1.6
// to 1.9); a run without one has those lists empty too. Attempts, assessments, usage and its totals arrive with the steps that
// make them (milestones 1 and 3 of `tasks.md`).
import type { Declaration } from './declaration.js';
import type { CheckResult, EvidenceReference, RefusedFile, RouteStop, TrustFailure } from './publication.js';
import type { AdmittedFile, ExcludedFile } from './source-preparation.js';
import { unknownBecause, type StopReason, type Unknown } from './vocabulary.js';

export const RUN_RECORD_FORMAT = 'polaris-explanation/run-record/1';

/** The operator's inputs, as resolved by the command at the start. */
export interface RunConfiguration {
  readonly output: string;
  readonly declaration: string;
  readonly budget: { readonly limit: number; readonly measure: string };
  readonly recipe: string;
  readonly standIn: string | null;
}

/** A candidate the run published (PEX-REQ-010, 011): its identity, where its authored files came from, what publication refused,
 * its evidence references, the stops of its primary reading route and every trust failure a check found in it. */
export interface CandidateRecord {
  readonly identity: string;
  /** `stand-in`: a recorded author result handed to the command (`--stand-in`), in place of an author session. */
  readonly origin: 'stand-in';
  /** The provider the authorship statement names (PEX-REQ-033), or Unknown with the reason. */
  readonly provider: string | Unknown;
  readonly authored: readonly { readonly path: string; readonly sha256: string }[];
  readonly refused: readonly RefusedFile[];
  readonly evidenceReferences: readonly EvidenceReference[];
  readonly route: readonly RouteStop[];
  readonly trustFailures: readonly TrustFailure[];
}

/** One check's result about one candidate (PEX-REQ-012, 013). */
export interface RecordedCheck extends CheckResult {
  readonly candidate: string;
}

export interface RunStop {
  readonly reason: StopReason;
  readonly detail: string;
  readonly instant: string;
}

export interface RunRecord {
  readonly format: typeof RUN_RECORD_FORMAT;
  readonly state: 'incomplete' | 'stopped';
  readonly started: string;
  readonly subject: { readonly clone: string; readonly revision: string; readonly commit: string | Unknown };
  readonly configuration: RunConfiguration;
  readonly declaration: Declaration | Unknown;
  readonly recipe: { readonly identity: string | Unknown };
  readonly screeningPolicy: { readonly identity: string | Unknown };
  readonly admitted: readonly AdmittedFile[] | Unknown;
  readonly excluded: readonly ExcludedFile[] | Unknown;
  readonly attempts: readonly never[];
  readonly candidates: readonly CandidateRecord[];
  readonly checks: readonly RecordedCheck[];
  readonly assessments: readonly never[];
  readonly keptCandidate: null;
  readonly stop?: RunStop;
  /** Path under the output directory to SHA-256, for the manifest and every file under `site/`. Present once stopped. */
  readonly files?: Readonly<Record<string, string>>;
}

const NOT_REACHED = 'the run had not reached this step';

/** The record a run writes first, before it reads any input but its arguments. */
export function openRunRecord(input: {
  readonly started: string;
  readonly clone: string;
  readonly revision: string;
  readonly configuration: RunConfiguration;
}): RunRecord {
  return {
    format: RUN_RECORD_FORMAT,
    state: 'incomplete',
    started: input.started,
    subject: { clone: input.clone, revision: input.revision, commit: unknownBecause(NOT_REACHED) },
    configuration: input.configuration,
    declaration: unknownBecause(NOT_REACHED),
    recipe: { identity: unknownBecause(NOT_REACHED) },
    screeningPolicy: { identity: unknownBecause(NOT_REACHED) },
    admitted: unknownBecause(NOT_REACHED),
    excluded: unknownBecause(NOT_REACHED),
    attempts: [],
    candidates: [],
    checks: [],
    assessments: [],
    keptCandidate: null,
  };
}

/** The record stopped: the one stop reason and the digest of every file the run published. */
export function stopRunRecord(record: RunRecord, stop: RunStop, files: Readonly<Record<string, string>>): RunRecord {
  return { ...record, state: 'stopped', stop, files };
}

/** An Unknown left in a record that stopped says the run stopped first, and why. */
export function closeUnreached(record: RunRecord, why: string): RunRecord {
  const reason = `not reached: the run stopped first (${why})`;
  const close = <T>(value: T | Unknown): T | Unknown =>
    typeof value === 'object' && value !== null && (value as Unknown).unknown === NOT_REACHED ? unknownBecause(reason) : value;
  return {
    ...record,
    subject: { ...record.subject, commit: close(record.subject.commit) },
    declaration: close(record.declaration),
    recipe: { identity: close(record.recipe.identity) },
    screeningPolicy: { identity: close(record.screeningPolicy.identity) },
    admitted: close(record.admitted),
    excluded: close(record.excluded),
  };
}

/** The record's bytes as written: its keys in the order above, two-space indented, ending in a line feed. */
export function serializeRunRecord(record: RunRecord): string {
  const ordered = {
    format: record.format,
    state: record.state,
    started: record.started,
    subject: record.subject,
    configuration: record.configuration,
    declaration: record.declaration,
    recipe: record.recipe,
    screeningPolicy: record.screeningPolicy,
    admitted: record.admitted,
    excluded: record.excluded,
    attempts: record.attempts,
    candidates: record.candidates,
    checks: record.checks,
    assessments: record.assessments,
    keptCandidate: record.keptCandidate,
    ...(record.stop === undefined ? {} : { stop: record.stop }),
    ...(record.files === undefined ? {} : { files: record.files }),
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
