// The run record's shape (PEX-REQ-052, tasks 1.14 and 3.5): what a run names, written as the run goes. The command
// writes it after every step; until a stop is recorded its `state` is `incomplete` and it holds no `stop`, so the record of a run
// whose process ended between two steps reads as incomplete. A stopped record holds the content digest of the manifest and of
// every published file. Every value not reached is Unknown with its reason, never empty and never zero (VIS-2): an empty list
// in a stopped record is an observed absence.
//
// Every session attempt (author, coach, escalation, repair) is recorded in `attempts` with how it was launched, how it ended and
// the usage as reported (tasks 1.17 and 1.18). Each published result records its candidate and check results (syzygy-x0j4.4.3,
// tasks 1.6 to 1.9), and its one assessment, valid or invalid (syzygy-x0j4.5.1, tasks 2.1 to 2.3, `assessment.ts`). Each repair
// round is recorded as it goes, with the comparison that decided whether its candidate was kept, and the loop's end with why
// (PEX-REQ-050, 051; `rounds.ts`). A stopped record totals every attempt's usage, each measure apart and saying how many attempts
// it covers, and what the run spent against its budget (PEX-REQ-052, `loop.ts`). A stopped record says, for every candidate, the
// disposition of each required relationship on the run's list (PEX-REQ-032, `relationships.ts`).
import type { AssessmentRecord, DimensionValue } from './assessment.js';
import type { CaptureOutcome, EscalationRecord } from './coach.js';
import type { Declaration } from './declaration.js';
import { usageTotals, type UsageTotals } from './loop.js';
import { relationshipRecords, type RelationshipRecord } from './relationships.js';
import type { LoopRecord, RoundRecord } from './rounds.js';
import type { CheckResult, EvidenceReference, RefusedFile, RouteStop, TrustFailure } from './publication.js';
import { discloseRawRead, type Disclosure } from './disclosure.js';
import type { SendRecord, Withdrawal } from './egress.js';
import type { AttemptRecord, StepRole } from './session.js';
import type { AdmittedFile, ExcludedFile } from './source-preparation.js';
import { isUnknown, unknownBecause, type StopReason, type Unknown, type UnreadReason } from './vocabulary.js';

export const RUN_RECORD_FORMAT = 'polaris-explanation/run-record/1';

/** The operator's inputs, as resolved by the command at the start. */
export interface RunConfiguration {
  readonly output: string;
  readonly declaration: string;
  readonly budget: { readonly limit: number; readonly measure: string };
  readonly recipe: string;
  readonly standIn: string | null;
  /** Whether an author session is given the unscreened clone (PEX-REQ-004): a live author is, as PEX-REQ-003's author's view, unless
   * the operator passed `--admitted-only`; a stand-in author is when its recorded configuration says so (0.2.10, syzygy-x0j4.10). */
  readonly authorReadsUnscreenedClone: boolean;
  /** With a stand-in, the steps that start real sessions all the same (`--live`); absent when none does. */
  readonly live?: readonly StepRole[];
}

/** A generated item withheld whole: a file's body (kept as the withheld marker alone, where it stood) or its name (the file not
 * kept), from what a session handed back or the run built to hand over (PEX-REQ-002). No span is redacted. */
export interface GeneratedRedaction {
  readonly attempt: string;
  /** Where the item stood: the file's path under the attempt's directory, or the withheld marker when the name is the item. */
  readonly file: string;
  readonly item: 'body' | 'name';
  readonly class: 'excluded-artifact' | 'unclassifiable-excluded';
  /** The whole file's content digest, never a digest of a matched part or of a name alone. */
  readonly sha256: string;
  /** The ids of the declared policy's detectors that matched the item (the policy's `matchAction.retainedFields` keeps
   * `detectorId`); empty when the item was withheld because it could not be screened. Never the matched text or its place. */
  readonly detectors: readonly string[];
  /** Present when the item was withheld without being read (x0j4.16): why. Its digest is then '' (no byte of it was read). */
  readonly unread?: UnreadReason;
}

/** Where a published candidate's result came from (task 1.17): a stand-in's recorded result, or a session started on the
 * installed agent tool. */
export type CandidateOrigin = 'stand-in' | 'author-session';

/** A candidate the run published (PEX-REQ-010, 011): its identity, where its authored files came from, what publication refused,
 * its evidence references, the stops of its primary reading route and every trust failure a check found in it. */
export interface CandidateRecord {
  readonly identity: string;
  /** Where the published result came from: a stand-in's recorded result, or an author session's kept result. */
  readonly origin: CandidateOrigin;
  /** The provider the authorship statement names (PEX-REQ-033), or Unknown with the reason. */
  readonly provider: string | Unknown;
  readonly authored: readonly { readonly path: string; readonly sha256: string }[];
  readonly refused: readonly RefusedFile[];
  readonly evidenceReferences: readonly EvidenceReference[];
  readonly route: readonly RouteStop[];
  readonly trustFailures: readonly TrustFailure[];
  /** Its six dimensions: from its one valid assessment, else each unobserved with why (PEX-REQ-041); Unknown when the recipe's
   * settings name no dimensions. Never another candidate's scores. */
  readonly dimensions: readonly DimensionValue[] | Unknown;
}

/** One check's result about one candidate (PEX-REQ-012, 013). */
export interface RecordedCheck extends CheckResult {
  readonly candidate: string;
}

/** The captures made for one coach attempt (syzygy-x0j4.35): each view the candidate's route named, with the file it was handed
 * to the coach as, or Unknown with why there is none (a view a capture check refused among them); or the whole list Unknown, with
 * why no capture was made. Kept here because the attempt's working directory, which held them, is removed after intake. Every
 * page, fragment and reason passed the run's generated-text screen (PEX-REQ-002). */
export interface CaptureRecord {
  readonly attempt: string;
  readonly candidate: string;
  readonly outcomes: readonly CaptureOutcome[] | Unknown;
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
  /** Fixed before the first send. A pre-0.2.14 record without this field supplies no limit. */
  readonly repairLimit: number | Unknown;
  readonly screeningPolicy: { readonly identity: string | Unknown };
  /** The policy that classifies content into the seven classes (PEX-REQ-003). */
  readonly classificationPolicy: { readonly identity: string | Unknown };
  readonly disclosure: Disclosure;
  readonly admitted: readonly AdmittedFile[] | Unknown;
  readonly excluded: readonly ExcludedFile[] | Unknown;
  /** Every send the run built, sent or refused, before any process it starts; never its content (PEX-REQ-003). */
  readonly sends: readonly SendRecord[];
  readonly withdrawals: readonly Withdrawal[];
  readonly redactions: readonly GeneratedRedaction[];
  /** Every session attempt, failed and abandoned ones included, in the order they started (PEX-REQ-052). */
  readonly attempts: readonly AttemptRecord[];
  readonly candidates: readonly CandidateRecord[];
  readonly checks: readonly RecordedCheck[];
  /** Every assessment taken in, valid or invalid, each of one candidate (PEX-REQ-040, 041). */
  readonly assessments: readonly AssessmentRecord[];
  /** The run's escalation, at most one: the question a valid assessment named and the answer as kept (PEX-REQ-050). */
  readonly escalations: readonly EscalationRecord[];
  /** The captures made for each coach attempt, in the order the attempts started. */
  readonly captures: readonly CaptureRecord[];
  /** The kept candidate's identity: the first published one until the loop's comparison replaces it (PEX-REQ-051), or null
   * while none is published. */
  readonly keptCandidate: string | null;
  /** Every repair round, in order: the kept candidate it started from, the repairs handed, its candidate and the comparison
   * (PEX-REQ-051). */
  readonly rounds: readonly RoundRecord[];
  /** Why the loop ended, or null while it has not (or never ran). */
  readonly loop: LoopRecord | null;
  /** Each candidate's disposition of every required relationship on the run's list (PEX-REQ-032). Present once stopped. */
  readonly relationships?: readonly RelationshipRecord[];
  /** Every attempt's usage totalled, each measure apart with what it covers, and the spend against the budget (PEX-REQ-052).
   * Present once stopped. */
  readonly usage?: UsageTotals;
  readonly stop?: RunStop;
  /** Path under the output directory to SHA-256, for the manifest and every file under `site/`. Present once stopped. */
  readonly files?: Readonly<Record<string, string>>;
}

const NOT_REACHED = 'the run had not reached this step';
/** Why an in-progress round has no candidate yet, while its escalation or repair runs; `closeUnreached` closes it at the stop. */
export const ROUND_OPEN = 'the round had not reached its candidate';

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
    repairLimit: unknownBecause(NOT_REACHED),
    screeningPolicy: { identity: unknownBecause(NOT_REACHED) },
    classificationPolicy: { identity: unknownBecause(NOT_REACHED) },
    disclosure: discloseRawRead(input.configuration.authorReadsUnscreenedClone, unknownBecause(NOT_REACHED)),
    admitted: unknownBecause(NOT_REACHED),
    excluded: unknownBecause(NOT_REACHED),
    sends: [],
    withdrawals: [],
    redactions: [],
    attempts: [],
    candidates: [],
    checks: [],
    assessments: [],
    escalations: [],
    captures: [],
    keptCandidate: null,
    rounds: [],
    loop: null,
  };
}

/** The record stopped: each candidate's relationship dispositions, the one stop reason and the digest of every file the run
 * published. */
export function stopRunRecord(record: RunRecord, stop: RunStop, files: Readonly<Record<string, string>>): RunRecord {
  const relationships = relationshipRecords(record.candidates.map((candidate) => candidate.identity), record.assessments);
  return { ...record, state: 'stopped', relationships, usage: usageTotals(record.configuration.budget, record.attempts), stop, files };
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
    repairLimit: close(record.repairLimit),
    screeningPolicy: { identity: close(record.screeningPolicy.identity) },
    classificationPolicy: { identity: close(record.classificationPolicy.identity) },
    disclosure: isUnknown(record.disclosure.providers) && record.disclosure.providers.unknown === NOT_REACHED
      ? discloseRawRead(record.disclosure.unscreenedCloneRead, unknownBecause(reason))
      : record.disclosure,
    admitted: close(record.admitted),
    excluded: close(record.excluded),
    rounds: record.rounds.map((entry) => (isUnknown(entry.candidate) && entry.candidate.unknown === ROUND_OPEN
      ? { ...entry, candidate: unknownBecause(reason) }
      : entry)),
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
    repairLimit: record.repairLimit,
    screeningPolicy: record.screeningPolicy,
    classificationPolicy: record.classificationPolicy,
    disclosure: record.disclosure,
    admitted: record.admitted,
    excluded: record.excluded,
    sends: record.sends,
    withdrawals: record.withdrawals,
    redactions: record.redactions,
    attempts: record.attempts,
    candidates: record.candidates,
    checks: record.checks,
    assessments: record.assessments,
    escalations: record.escalations,
    captures: record.captures,
    keptCandidate: record.keptCandidate,
    rounds: record.rounds,
    loop: record.loop,
    ...(record.relationships === undefined ? {} : { relationships: record.relationships }),
    ...(record.usage === undefined ? {} : { usage: record.usage }),
    ...(record.stop === undefined ? {} : { stop: record.stop }),
    ...(record.files === undefined ? {} : { files: record.files }),
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
