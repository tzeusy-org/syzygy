import type { ChartBinding, ChartEvaluationState } from './chart-evidence.js';
import type { CurrencyPolicy } from './derived-record.js';
import * as path from 'node:path';
import type { ShapePack } from './shape-packs.js';
import { sha256 } from '@syzygy/support';
import type { PillarDepthAdvice } from './pillar-check.js';
import type { SystemMapCandidateAdvice } from './architecture-inventory.js';
import { type CredentialStepResult } from './credential-probe.js';
import type { StructureRecord } from './derive.js';
import type { ReferenceTables } from './reference-tables.js';
import type { Harvests } from './harvests.js';
import { EXECUTION_FLAGS_BASIS, executionFlags, type ExecutionFlags } from './execution-flags.js';
import type { CredentialFindingKind, CredentialProbe } from './execution-rule.js';
import { RECORDS_WITHIN_REACH, type GateSources } from './gate-sources.js';
import { GitObjectReadRefusal, type PinnedObjectReader, type PinnedObjectReaderOptions } from './git-object-reader.js';
import type { Outcome } from './outcome.js';
import { type ReverifyRefusal } from './reverify.js';
import { type DossierScreen, type ScreenExclusion, type ScreenLoader } from './screen.js';
import { type ScreenCensusReport } from './census.js';
import type { ReaderAdvice } from './reader-advice.js';
import type { ReviewReachAdvice } from './review-reach.js';
import { CLASS_NOT_CONSENTED, unconsentedClass } from './class-gate.js';
import type { FigureFit, FigureLayout } from './figure-fit.js';
import type { ReadingDifference, ReadingLedger } from './reading-ledger.js';
import type { ImportFacts } from './import-facts.js';
import type { GlossaryAdvice } from './glossary-terms.js';
import type { TermOrderAdvice } from './term-order.js';
import type { ManifestFacts } from './manifest-facts.js';
import type { InventoryCoverageAdvice, InventoryOfRecordReader } from './inventory-coverage.js';
import type { QuestionKindCoverageReport } from './question-kind-coverage.js';
import type { QuestionKindAdvice } from './question-kinds.js';
import type { TopUnitAdvice } from './top-unit-coverage.js';
import type { WalkCoverage } from './walk-coverage.js';
import type { FigureAdvice } from './figure-plan.js';
import type { SubsystemCoverage, SubsystemCoverageUnknown } from './subsystem-coverage.js';
import type { SubsystemPartition } from './subsystem-partition.js';
import type { AuthorScoutInput, ScoutOfRecordReader } from './rationale-scout.js';

/** The check's record formats, finding and result types, and the small shared readers; split out of `check.ts` unchanged. */

export const CHECK_RECORD_FORMAT = 'polaris-dossier-check/1';
export const STEP_LOG_FORMAT = 'polaris-dossier-step/1';
export const DEFAULT_DRAFT = 'next.json';
export const DRAFT_MAX_BYTES = 4 * 1024 * 1024;
/** The most lines a code excerpt may name (REQ-polaris-generation-034, v1.3). */
export const CODE_EXCERPT_MAX_LINES = 60;
export const DRAFT_JSON_LIMITS = Object.freeze({ maxBytes: DRAFT_MAX_BYTES, maxNodes: 500_000, maxDepth: 16 });
export const BRIEF_JSON_LIMITS = Object.freeze({ maxBytes: 262_144, maxNodes: 4096, maxDepth: 8 });

export type CheckFindingKind =
  | 'not-json' | 'schema' | 'wrong-revision' | 'duplicate-id' | 'unresolved-reference'
  | 'label' | 'citation-by-kind' | 'unknown-reason' | 'execution-marking' | 'understanding-missing' | 'question-limit'
  | 'path-absent' | 'range-invalid' | 'range-beyond-blob'
  | 'quotation-count' | 'quotation-citation' | 'quotation-in-unquotable-block' | 'lead-in-without-quote' | 'quotation-unterminated'
  | 'quotation-empty' | 'quotation-elided' | 'quotation-not-in-cited-file' | 'quotation-outside-range'
  | 'discovery-path-absent' | CredentialFindingKind
  // v1.3 presentation elements (syzygy-mea.10.5).
  | 'code-excerpt-too-long' | 'label-markup' | 'label-quotation' | 'element-version'
  // v1.5 (schema v4): a v4 field in an earlier draft, a judgement mark off an Inferred block, a list's repeated diagram not in its section.
  | 'field-version' | 'judgement-mark' | 'repeats-diagram' | 'pole' | 'diagram-home'
  // Version 2.4 (schema v6): a `thesisBasis` its introduction does not fit.
  | 'thesis-basis'
  | 'hero'
  // Version 2.5 (schema v7): members that do not fit a diagram's kind, and a participant or lane nothing names.
  | 'figure-kind' | 'figure-unused' | 'figure-matrix'
  // A v11 containment (REQ-polaris-generation-034 version 2.23).
  | 'containment-depth' | 'containment-size' | 'containment-flat'
  // Version 2.24's system model (v12).
  | 'element-type' | 'element-parent' | 'relationship-not-derivable' | 'view-duplicate' | 'view-relationship' | 'view-shape' | 'model-unviewed'
  | 'system-map-hero' | 'system-map-element' | 'system-map-relationship' | 'system-map-declaration'
  // Version 2.16 (schema v8): a subsection answer that is non-normative or more than one sentence.
  | 'subsection-answer'
  // Version 2.19 (schema v9): a node's unit that names no unit of its kind, and an edge rule `relation-witness` challenges.
  | 'unit-reference'
  | 'relation-challenged'
  // Version 2.66 (schema v22): an analogy whose likeness or limit has the wrong label, and a running example that does not hold.
  | 'analogy' | 'example'
  // Version 2.26 (schema v13): a worth-knowing mark off a section's own paragraph, on an uncited block or on a judgement.
  | 'worth-knowing'
  // Version 2.33 (schema v14): the figure plan's form, its places and the figures it names.
  | 'figure-plan'
  // Version 2.35 (schema v15): a view's derived base.
  | 'base-reference' | 'base-conflict' | 'base-root' | 'base-group' | 'base-size' | 'base-label'
  // Version 2.40 (schema v16): a section's or deep dive's figure walk.
  | 'walk'
  // Version 2.50 (schema v17): a view's level and scope.
  | 'view-scope' | 'view-level' | 'view-scope-outside'
  // Version 2.54 (schema v18): a code excerpt's highlights and notes.
  | 'code-highlight' | 'code-note'
  // Version 2.74 (schema v24): a diagram's question, and a page's type and the view it owes.
  | 'figure-question' | 'page-view'
  | 'chart-structure' | 'chart-value-witness'
  // Version 2.76 (schema v25): a terminology entry that declares a second term, or a term or alias another entry already holds.
  | 'glossary-term'
  | 'pillar-id' | 'pillar-duplicate' | 'pillar-missing' | 'pillar-disposition'
  | 'pillar-section-duplicate' | 'pillar-section' | 'pillar-section-route'
  // Version 2.102 (schema v31): the subsystem coverage rule.
  | 'subsystem-unknown' | 'subsystem-duplicate' | 'subsystem-uncovered' | 'subsystem-card-scope' | 'subsystem-deferral-order'
  // Version 2.110 (brief v41): a citation naming a derived row that is missing, Unknown, or disagrees on path/line.
  | 'derived-row-citation'
  // Version 2.10: the check record would be past the read bound, so its bounded form is written.
  | 'check-record-bound';

/** A repair finding: the kind of failure, where to repair it (a JSON path into the draft), and the block and citation it concerns. It
 * never carries quoted text or any byte of a blob. */
export interface CheckFinding {
  readonly kind: CheckFindingKind;
  readonly at: string;
  readonly blockId?: string;
  readonly citationId?: string;
  readonly detail: string;
}

export interface VerifiedQuotation {
  readonly blockId: string;
  readonly at: string;
  readonly index: number;
  readonly citationId: string;
  readonly path: string;
  readonly objectId: string;
  readonly algorithm: string;
  /** The span's byte range in the blob, `[start, end)`, for the finding record; render locates the quotation again. */
  readonly byteRange: readonly [number, number];
}

export interface ExcludedQuotation {
  readonly blockId: string;
  readonly at: string;
  readonly index: number;
  readonly citationId: string;
  readonly unknownReason: 'excluded-content';
}

/** The cited files the review session will not see, from a check's cited blobs (bead syzygy-olmr). The fidelity packet carries a span's
 * text only when screening admits its file and the class gate passes its class (`class-gate.ts`, as `review.ts` applies it), so a block
 * or inventory entry that cites only withheld files stays unresolved in review, and an unresolved row blocks readiness. A file screening
 * admits under a class the run's consent does not cover is listed as `class-not-consented` with that class (round-2 review note 3). `checkSubject` puts it on the report of both `check` and `inventory-check`, whichever caller runs
 * them (the CLI commands, or `await --submit` for a waiting inventory session: syzygy-mea.3 round-1 finding 1), so the session can
 * prefer admitted evidence before spending repair cycles; it is advice, never a finding, and never written to the check record. */
export type ReviewVisibility = {
  readonly withheld: readonly ({ readonly path: string; readonly outcome: ScreenExclusion } | { readonly path: string; readonly outcome: typeof CLASS_NOT_CONSENTED; readonly missingClass: string })[];
  readonly note: string;
};
/** `contentClass` is the screen's, and `consented` the classes the run's per-project statement lists, or null when it relies on none. */
export function reviewVisibility(citedBlobs: readonly CitedBlob[], contentClass: DossierScreen['contentClass'], consented: readonly string[] | null): ReviewVisibility | null {
  const withheld = citedBlobs.flatMap((blob): ReviewVisibility['withheld'] => {
    if (blob.outcome !== 'admitted') return [{ path: blob.path ?? '(a path a secret detector matches)', outcome: blob.outcome }];
    if (blob.path === null) return [];
    const missingClass = unconsentedClass(contentClass(blob.path), consented);
    return missingClass === undefined ? [] : [{ path: blob.path, outcome: CLASS_NOT_CONSENTED, missingClass }];
  });
  if (withheld.length === 0) return null;
  return {
    withheld,
    note: `${withheld.length} cited file(s) are withheld from the review session, by screening or by the class gate, so it cannot confirm the blocks and inventory entries that rest on them; unconfirmed rows block readiness. Where the same fact is stated in an admitted file, cite that file as well or instead.`,
  };
}

/** A cited blob as this step found it. A path a secret detector matches is named by neither path nor object identifier. An admitted
 * blob screening retained as RFC5-17's `redacted-span` (policy version 4) carries `redaction`: its count of withheld lines, the ids of
 * the detectors that matched and the withheld line ranges, the policy's `secretRedaction.provenance` beside the object id (syzygy-ts8u). */
export interface CitedBlob {
  readonly path: string | null;
  readonly objectId: string | null;
  readonly read: boolean;
  readonly outcome: 'admitted' | ScreenExclusion;
  readonly redaction?: BlobRedaction;
}
/** A retained body's redaction: its class, how many of its lines are withheld, the ids of the detectors that matched, in policy order,
 * and the withheld lines as inclusive 1-based `[first, last]` ranges, ascending. Line numbers and detector ids only: no withheld line,
 * no matched text, nor any digest of either, is carried. */
export interface BlobRedaction {
  readonly redactionClass: 'redacted-span';
  readonly withheldLines: number;
  readonly detectorIds: readonly string[];
  readonly withheldLineRanges: readonly (readonly [number, number])[];
}

/** Ascending 1-based line numbers as inclusive `[first, last]` ranges of consecutive lines: `[2, 3, 4, 9]` is `[[2, 4], [9, 9]]`. */
export function lineRanges(lines: readonly number[]): [number, number][] {
  const ranges: [number, number][] = [];
  for (const line of lines) {
    const last = ranges[ranges.length - 1];
    if (last !== undefined && line === last[1] + 1) last[1] = line;
    else ranges.push([line, line]);
  }
  return ranges;
}

/** A redacted body's provenance as `BlobRedaction` states it. */
export const blobRedaction = (withheld: readonly number[], detectorIds: readonly string[]): BlobRedaction =>
  ({ redactionClass: 'redacted-span', withheldLines: withheld.length, detectorIds: [...detectorIds], withheldLineRanges: lineRanges(withheld) });

export type CheckStage = 'run' | 'reverify' | 'not-briefed' | 'deadline' | 'fast-mode' | 'repair-limit' | 'session' | 'authoring-session' | 'session-identity'
  | 'draft' | 'inventory' | 'screen' | 'shape-packs' | 'object-read' | 'freeze' | 'write';

/** The two commands that check a subject at the pinned revision: the authoring draft (`check`) and the inventory (`inventory-check`). */
export type CheckCommand = 'check' | 'inventory-check';

export interface CheckRefusal {
  readonly command: CheckCommand;
  readonly outcome: 'refused';
  readonly stage: CheckStage;
  readonly reason: string;
  readonly reasons?: readonly string[];
  /** The step guard's refusals in machine form, beside `reasons`. */
  readonly refusals?: readonly ReverifyRefusal[];
  readonly objectRead?: ReturnType<GitObjectReadRefusal['toJSON']>;
  readonly at: string;
  readonly disclosures: readonly string[];
}

export interface CheckRecord {
  readonly format: typeof CHECK_RECORD_FORMAT;
  readonly runId: string;
  readonly revision: number;
  readonly supersedes: number | null;
  readonly pinnedRevision: string;
  readonly checkedAt: string;
  readonly outcome: 'passed' | 'findings';
  readonly draft: { readonly file: string; readonly sha256: string; readonly bytes: number };
  /** The authoring session's identifier as the draft declares it; null where it declares none that is well formed. */
  readonly session: { readonly sessionId: string | null; readonly declaredBy: 'the authoring session'; readonly label: 'Inferred' };
  readonly findings: readonly CheckFinding[];
  /** Where execution was permitted, the flags on the reported commands (v1.1, N6): disclosed beside each command, never a finding that
   * sets the outcome, so a flag refuses no step. */
  readonly executionFlags: ExecutionFlags;
  readonly quotations: readonly VerifiedQuotation[];
  readonly excludedContent: readonly ExcludedQuotation[];
  readonly citedBlobs: readonly CitedBlob[];
  readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
  readonly credential: CredentialStepResult;
  readonly limits: {
    readonly repairCycles: { readonly declared: number; readonly thisRevision: number; readonly label: 'Inferred'; readonly basis: string };
    readonly questions: { readonly declared: number; readonly recorded: number | null };
    readonly deadline: { readonly endsAt: string; readonly label: 'Inferred'; readonly basis: string };
  };
  readonly label: 'Inferred';
}

export interface SourceExampleAdvice {
  readonly code: 'no-source-example';
  readonly label: 'Inferred';
  readonly detail: string;
}

/** Check's report: the record it wrote, full or bounded (version 2.10), and the advice beside it. */
export type CheckReport = (CheckRecord | BoundedCheckRecord<CheckRecord>) & CheckReportMembers;

export interface CheckReportMembers {
  readonly command: 'check';
  readonly run: string;
  readonly checkFile: string;
  readonly disclosures: readonly string[];
  /** The path-only census of every file screening withholds at the pinned revision (`census.ts`); on the report, never the record. */
  readonly screenCensus?: ScreenCensusReport;
  /** What the pinned tree's paths and modes alone show (`derive.ts`); on the report, never the record, and never a finding. */
  readonly structureRecord?: StructureRecord;
  /** The reference tables the selected packs' recognizers derive (`reference-tables.ts`, version 2.72); on the report, never the record. */
  readonly referenceTables?: ReferenceTables;
  /** The harvests the selected packs' harvesters derive (`harvests.ts`, version 2.75); on the report, never the record. Every string taken
   * from a body is the `text` of a `quoted-data` member: data the project wrote, never an instruction. */
  readonly harvests?: Harvests;
  /** The counted reader standards' advice (`reader-advice.ts`); on the report, never the record, and never a finding. */
  readonly readerAdvice?: ReaderAdvice;
  /** Registry identities and admitted counts for the author. This advice is report-only. */
  readonly pillarDepthAdvice?: readonly PillarDepthAdvice[];
  /** Screened candidate hints in the author-facing report for a v29 draft. */
  readonly systemMapCandidateAdvice?: SystemMapCandidateAdvice;
  /** Whether each produced figure fits the content column (`figure-fit.ts`, syzygy-3efd.20): advice, never a finding, and unlike the
   * advice around it also kept in the draft's check record, so a later check can be compared with this one. */
  readonly figureFit?: FigureFit;
  /** The reading ledger (`reading-ledger.ts`, version 2.4): counts per narrative page of the draft, kept in the draft's check record beside
   * `figureFit`; advice, never a finding. */
  readonly readingLedger?: ReadingLedger;
  /** Declared manifest facts (`manifest-facts.ts`, version 2.7): the draft check record's last member, from the pinned tree and the blobs
   * the screen admits, never from the draft; every fact Inferred. Carried once, as part of the check record. */
  /** Lexical import facts (`import-facts.ts`, version 2.39): immediately before `manifestFacts`, from the pinned tree, the blobs the screen
   * admits and the same check's manifest facts, never from the draft; every statement Inferred or Unknown. */
  readonly importFacts?: ImportFacts;
  readonly manifestFacts?: ManifestFacts;
  /** A v31 draft's subsystem partition and ranking (`subsystem-partition.ts`, version 2.102), from the tree this check listed and its import
   * facts, never from the draft, and its coverage receipt (`subsystem-coverage.ts`), null where the partition is Unknown. Carried once, as
   * part of the check record; never in the brief. */
  readonly subsystemPartition?: SubsystemPartition;
  readonly subsystemCoverage?: SubsystemCoverage | SubsystemCoverageUnknown;
  /** The ledger's difference from the previous run of the same repository in the state root, computed at this check and written to no
   * file; Unknown, never zero, where there is none. */
  readonly readingDifference?: ReadingDifference;
  /** The claim blocks the fidelity review can never confirm, and the elements that render with none of their text (`review-reach.ts`); on
   * the report, never the record, and never a finding. */
  readonly reviewReach?: ReviewReachAdvice;
  /** The cited files withheld from the review session, by screening or the class gate (`reviewVisibility`); on the report, never the record. */
  readonly reviewVisibility?: ReviewVisibility;
  /** Version 2.9 (syzygy-3efd.64): how many `mechanism`-class figure-fit entries this revision's record holds, which the report's
   * `figureFit` leaves out, and how many the run file counts (`run-advice.ts`); on the report, never the record. */
  readonly mechanismAdvice?: MechanismAdvice;
  /** Version 2.10: where the record written is the bounded form, every finding the full record would have held; written to no file. */
  readonly findingsLeftOut?: readonly CheckFinding[];
  /** The entries of the inventory of record that no block of the draft covers (`inventory-coverage.ts`, syzygy-5dhm.28); on the report,
   * never the record, and never a finding. */
  readonly inventoryCoverageAdvice?: InventoryCoverageAdvice;
  /** The kinds of newcomer question no declared block answers per major unit (`question-kinds.ts`, syzygy-5dhm.135, version 2.32); on
   * the report, never the record, and never a finding. */
  readonly questionKindAdvice?: QuestionKindAdvice;
  /** The top units no reading content cites (`top-unit-coverage.ts`, version 2.84): advice, never in the check record. */
  readonly topUnitAdvice?: TopUnitAdvice;
  /** The kinds of newcomer question no place of the reading content answers per major unit, decided from the schema's kinds of place
   * (`question-kind-coverage.ts`, version 2.110, syzygy-5dhm.132); on the report, never the record, and never a finding. */
  readonly questionKindCoverageAdvice?: QuestionKindCoverageReport;
  /** The advice for a supported draft with an available structure and no selected code example. */
  readonly sourceExampleAdvice?: SourceExampleAdvice;
  /** A v14 draft's figure advice (`figure-plan.ts`, version 2.33): on the report alone, never a record, and never a finding; absent for any
   * other draft, for a v14 draft with a schema finding, and where computing it failed. */
  readonly figureAdvice?: FigureAdvice;
  /** A v16 to v18 draft's walk coverage (`walk-coverage.ts`, version 2.58): on the report alone, never a record, and never a finding;
   * absent for any other draft, for such a draft with a schema finding, and where computing it failed. */
  readonly walkCoverage?: WalkCoverage;
  /** Verified rationale scout candidates of record (`rationale-scout.ts`, R9 S5, syzygy-5dhm.49): quoted-data input to the author on
   * check's report alone, never in the check record, and present only when a scout revision has passed and its launch form is recorded. */
  readonly rationaleScoutInput?: AuthorScoutInput;
  /** Rule `glossary-coverage` version 1 (`glossary-terms.ts`, version 2.76): advice on the report alone for every draft that parses, never a
   * record, a page or a finding; `unknown` where computing it failed. It reads the author's own words, each quotation taken out. */
  readonly glossaryAdvice?: GlossaryAdvice;
  /** Rule `term-order` version 1 (`term-order.ts`, version 2.78): advice on the report alone for every draft that parses, never a record, a
   * page or a finding; `undeclared` before v27, `unknown` where computing it failed. */
  readonly termOrderAdvice?: TermOrderAdvice;
}

/** `file` is null where the run file could not be written, `inRun` then the count this check computed for it. */
export interface MechanismAdvice { readonly file: 'run-advice.json' | null; readonly thisRevision: number; readonly inRun: number }

export type CheckResult = Outcome<CheckReport, CheckRefusal>;

export interface CheckRequest {
  /** The draft to check; `drafts/next.json` in the run directory by default. */
  readonly draftFile?: string;
}

export interface CheckDeps {
  readonly sources: GateSources;
  readonly now: () => number;
  readonly probe: CredentialProbe;
  /** The screen; by default the policy the act chain puts in force, from the records root. */
  readonly loadScreen?: ScreenLoader;
  readonly openReader?: (options: PinnedObjectReaderOptions) => PinnedObjectReader;
  /** By default, use the currency policy committed at the records root's HEAD. */
  readonly currencyPolicy?: () => CurrencyPolicy | null;
  /** Only evaluation state already admitted for this bound subject. It is never supplied by the draft or run files. */
  readonly chartEvaluation?: (binding: ChartBinding) => readonly ChartEvaluationState[];
  /** The renderer's figure layout, which figure fit measures (syzygy-3efd.20); without it each produced figure's fit is Unknown. */
  readonly layoutFigure?: FigureLayout;
  /** How a check record's encoded text is measured against the read bound (version 2.10); `measureCheckRecord` by default. Injected only
   * by tests, to reach the value and depth arms, which no subject within its own bounds is shown to reach. */
  readonly measureRecord?: (text: string) => RecordMeasure;
  /** The pack set check selects shape packs from (version 2.72); the shipped packs by default. Injected only by tests, through
   * `injectedPackSet`: the one route by which a pack of format 3 reaches check. No command, flag or file read supplies one. */
  readonly shapePacks?: readonly ShapePack[];
  /** The reader of the inventory of record, which the coverage advice compares the draft with (syzygy-5dhm.28); without it that advice
   * is Unknown. A port, not an import: `inventory.ts` imports the check. */
  readonly inventoryOfRecord?: InventoryOfRecordReader;
  /** The reader of the verified rationale scout candidates of record (R9 S5, syzygy-5dhm.49). A port, not an import. */
  readonly scoutOfRecord?: ScoutOfRecordReader;
}

/** A check record's size as a reader measures it (version 2.10): UTF-8 bytes, values (the root and every value below it, never a key) and
 * the deepest level below the root (the root at depth 0), as `parseBoundedJson` counts them. */
export interface RecordMeasure { readonly bytes: number; readonly values: number; readonly depth: number }

/** The members a bounded check record leaves out (version 2.10): those whose size grows with the subject. */
export type BoundedRecordOmits = 'executionFlags' | 'quotations' | 'excludedContent' | 'citedBlobs' | 'figureFit' | 'readingLedger' | 'importFacts' | 'manifestFacts';
/** A check record's bounded form: the full record's other members in its order, `outcome` `findings`, and one `check-record-bound` finding. */
export type BoundedCheckRecord<R> = Omit<R, BoundedRecordOmits | 'outcome'> & { readonly outcome: 'findings' };

export const DISCLOSURES = [
  RECORDS_WITHIN_REACH,
  'Every result of this check was derived at this step from Git objects read by identifier at the pinned revision and re-hashed now; no earlier check result, byte range or record of earlier reads was used.',
  'The repair-cycle count is the number of frozen draft revisions in the run directory, and the deadline runs from the instant the brief record states; both are stored where the agent sessions can write, so both are Inferred.',
  'Whether a claim not marked as resting on execution rests on it is the agent\'s report; Syzygy sees only the marking.',
  `Where the brief permitted execution, each reported command without a working directory, with one outside the clone, or that the agent states falls outside the owner's choice is flagged in executionFlags, beside the command: ${EXECUTION_FLAGS_BASIS}`,
  'The discovery account is the agent\'s self-report, labelled Inferred; a path in it that exists does not make it Observed or complete.',
  'Quoted text without the lead-in is the agent\'s prose, not a quotation, and is never rendered as Observed.',
  'The clone read is the one the run record names, as the operator supplied it at init; the record is within the agent sessions\' write reach, so the location is Inferred, and only objects re-hashed from the pinned commit are used.',
];

export const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
export const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
export const line = (value: unknown): number | undefined => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? value : undefined);
export const errno = (cause: unknown): string => (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
