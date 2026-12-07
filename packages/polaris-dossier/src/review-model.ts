import type { ChartBinding, ChartEvaluationState } from './chart-evidence.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { sha256 } from '@syzygy/support';
import { type GateSources } from './gate-sources.js';
import { GitObjectReadRefusal, type PinnedObjectReader, type PinnedObjectReaderOptions } from './git-object-reader.js';
import { sessionsRoot } from './inventory.js';
import type { CoverageHold } from './coverage-hold.js';
import type { FidelityPacketMode, FidelityPacketReason, FidelityReviewScope, PriorValidatedVerdict, ThirdRoundDrift } from './fidelity-delta.js';
import type { ReviewedPillarCitation } from './pillar-review.js';
import type { CurrencyPolicy } from './derived-record.js';
import type { Outcome } from './outcome.js';
import type { ReverifyRefusal } from './reverify.js';
import { CLASS_NOT_CONSENTED } from './class-gate.js';
import { type ScreenExclusion, type ScreenLoader } from './screen.js';
import { RUN_LAYOUT } from './state-directory.js';
import { RUN_TREE_BOUNDS } from './run-tree-read.js';
import type { SessionStatementOfRecord } from './session-statement.js';

/** The review step's formats, file naming, packet, problem and check-result types; split out of `review.ts` unchanged. */

export const FIDELITY_PACKET_FORMAT = 'polaris-dossier-fidelity-packet/1';
export const REVIEW_CHECK_FORMAT = 'polaris-dossier-review-check/1';
/** The one record line written when a review packet's digest equals the standing previous round's for the same review kind (R5 S1). */
export const UNCHANGED_PACKET_RECORD_LINE = 'unchanged, previous verdict stands' as const;
export const PACKET_FILE = 'packet.json';
export const PACKET_DIGEST_FILE = 'packet.sha256';
export const VERDICT_FILE = 'verdict.json';
export const REVIEW_KINDS = Object.freeze(['fidelity', 'design', 'newcomer'] as const);
export type ReviewKind = (typeof REVIEW_KINDS)[number];
export const isReviewKind = (value: unknown): value is ReviewKind => (REVIEW_KINDS as readonly unknown[]).includes(value);
/** Within `reviews/`: the verdicts' results. */
export const REVIEW_CHECKS = path.join(RUN_LAYOUT.reviews, 'checks');
export const packetDirName = (kind: ReviewKind, sha: string): string => `${kind}-packet-${sha}`;
export const verdictFileName = (kind: ReviewKind, n: number): string => `${kind}-verdict-${n}.json`;
/** A review session's directory under the sessions root, and its prompt and launch-form records within `reviews/`. */
export const reviewSessionDirName = (kind: ReviewKind, n: number): string => `${kind}-${n}`;
export const reviewPromptRecordName = (kind: ReviewKind, n: number): string => `${kind}-session-${n}.json`;
export const reviewLaunchRecordName = (kind: ReviewKind, n: number): string => `${kind}-session-${n}.launch.json`;
export const reviewSessionDirectory = (run: string, kind: ReviewKind, n: number): string => path.join(sessionsRoot(run), reviewSessionDirName(kind, n));

export const SUBJECT_JSON_LIMITS = Object.freeze({ maxBytes: 4 * 1024 * 1024, maxNodes: 500_000, maxDepth: 16 });
/** The verdict bound has one home, version 2.18's table (`RUN_TREE_BOUNDS.verdict`, 4,194,304 bytes). */
export const VERDICT_MAX_BYTES = RUN_TREE_BOUNDS.verdict;
export const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
export const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** The highest review session number of a kind with a prompt record, or 0. */
export function latestReviewSession(run: string, kind: ReviewKind): number {
  let names: string[];
  try { names = fs.readdirSync(path.join(run, RUN_LAYOUT.reviews)); } catch { return 0; }
  const pattern = new RegExp(`^${kind}-session-([1-9][0-9]*)\\.json$`, 'u');
  const numbers = names.flatMap((name) => { const match = pattern.exec(name); return match === null ? [] : [Number(match[1])]; });
  return numbers.length === 0 ? 0 : Math.max(...numbers);
}

/** One cited span as Syzygy read it at the pinned revision. An excluded span carries no byte; one whose path a secret detector matches
 * is named by neither path nor object identifier. A span screening admitted under a content class the run's consent does not list is
 * withheld, carrying no byte and naming that class (`class-gate.ts`). In a body screening retained as `redacted-span` (policy version
 * 4), a span that includes a withheld line is withheld whole (`redacted-span`, no byte), and an admitted span carries the body's
 * redaction count beside its text. */
export type PacketSpan =
  | { readonly id: string; readonly path: string; readonly startLine: number; readonly endLine: number; readonly objectId: string; readonly outcome: 'admitted'; readonly text: string; readonly redaction?: SpanRedaction; readonly citedBy: readonly SpanCitation[] }
  | { readonly id: string; readonly path: string; readonly startLine: number; readonly endLine: number; readonly objectId: string; readonly outcome: typeof CLASS_NOT_CONSENTED; readonly missingClass: string; readonly citedBy: readonly SpanCitation[] }
  | { readonly id: string; readonly path: string; readonly startLine: number; readonly endLine: number; readonly objectId: string; readonly outcome: 'redacted-span'; readonly redaction: SpanRedaction; readonly citedBy: readonly SpanCitation[] }
  | { readonly id: string; readonly path: string | null; readonly startLine: number; readonly endLine: number; readonly objectId: string | null; readonly outcome: ScreenExclusion | 'absent' | 'beyond-blob'; readonly citedBy: readonly SpanCitation[] };
/** The redaction of the body a span is in: its class and the body's total count of withheld lines (RFC5-17's disclosed count). */
export interface SpanRedaction { readonly redactionClass: 'redacted-span'; readonly withheldLines: number }
export interface SpanCitation { readonly subject: 'draft' | 'inventory'; readonly citationId: string }

export type PacketBuild =
  | {
    readonly ok: true; readonly bytes: string; readonly sha256: string; readonly spans: readonly PacketSpan[];
    readonly draft: { readonly revision: number; readonly sha256: string; readonly doc: Readonly<Record<string, unknown>>; readonly sessionId: string | null };
    readonly inventory: { readonly revision: number; readonly sha256: string; readonly doc: Readonly<Record<string, unknown>>; readonly sessionId: string; readonly session: number };
    /** The raw text of every admitted blob a span reads, by path, for verifying the verdict's quotations; for a body retained as
     * `redacted-span`, its retained text, every withheld line emptied. */
    readonly blobs: ReadonlyMap<string, string>;
    readonly withheldPillarBlocks?: ReadonlySet<string>;
    /** Internal comparison only. This digest represents the packet with the proved count states at check. */
    readonly beforeCountLossSha256?: string;
    readonly modelClaims?: readonly Readonly<Record<string, unknown>>[];
    readonly withheldModelLabels?: ReadonlySet<string>;
    /** Why the packet may not be issued yet: inventory entries with no outcome in the draft (`coverage-hold.ts`, version 2.28). Absent
     * when it may. It never changes the packet's bytes; `review-check` and the review of record ignore it. */
    readonly coverageHold?: CoverageHold;
    /** Changed-block review scope and round metadata (R5 S2, syzygy-5dhm.32). */
    readonly reviewScope?: FidelityReviewScope;
    /** Full resolved spans over the whole draft and inventory before changed-blocks filtering (used for withheld standing & pillar support). */
    readonly allSpans?: readonly PacketSpan[];
    /** Canonical content digest per claim block in the current draft (R5 S2). */
    readonly blockDigests?: ReadonlyMap<string, string>;
    /** The immediate prior counted fidelity verdict when `reviewScope.baseVerdict` is non-null (used for third-round drift calculation). */
    readonly priorBaseVerdict?: PriorValidatedVerdict;
    /** Verified originating citation spans for carried pillar `notApplicable` blocks on a changed-blocks packet (R5 S2). */
    readonly carriedPillarSupport?: ReadonlyMap<string, readonly ReviewedPillarCitation[]>;
  }
  | { readonly ok: false; readonly stage: 'draft' | 'inventory' | 'screen' | 'object-read'; readonly reason: string; readonly objectRead?: ReturnType<GitObjectReadRefusal['toJSON']> };

/** Options for building a fidelity review packet (R5 S2, syzygy-5dhm.32). */
export interface FidelityPacketOptions {
  /** Force a full fidelity packet even on a non-third round. */
  readonly fullPacket?: boolean;
  /** Consider only prior validated fidelity verdicts strictly below this verdict number (used when rebuilding an existing verdict's own round). */
  readonly beforeVerdictNumber?: number;
}

export interface ReviewDeps {
  readonly sources: GateSources;
  readonly now: () => number;
  readonly loadScreen?: ScreenLoader;
  readonly openReader?: (options: PinnedObjectReaderOptions) => PinnedObjectReader;
  /** By default, the derived-fact currency policy committed at the records root's HEAD. */
  readonly currencyPolicy?: () => CurrencyPolicy | null;
  /** Only evaluation state already admitted for this bound subject. It is never supplied by a packet or run files. */
  readonly chartEvaluation?: (binding: ChartBinding) => readonly ChartEvaluationState[];
}

export type ReviewProblemKind =
  | 'not-json' | 'schema' | 'stale-packet' | 'session-identity' | 'coverage-incomplete' | 'accuracy-incomplete' | 'support-incomplete'
  | 'page-review-incomplete' | 'duplicate-entry' | 'unresolved-reference' | 'quotation-count' | 'quotation-span' | 'quotation-unverified' | 'inconsistent'
  // v1.5: a `withheld` or `advisory` row on an entry it does not fit, or such an entry marked accurate or supported.
  | 'withheld-entry' | 'advisory-entry'
  // 2.82: a newcomer question with no answer.
  | 'answer-incomplete'
  // R5 S2 (syzygy-5dhm.32): a carried row on a full packet, for a changed/open block or entry, or with mismatched provenance/digest.
  | 'invalid-carried-row';

/** Why a verdict does not count. It never carries quoted text or any byte of a blob. */
export interface ReviewProblem { readonly kind: ReviewProblemKind; readonly at: string; readonly detail: string }

export interface ReviewCheckRecord {
  readonly format: typeof REVIEW_CHECK_FORMAT;
  readonly runId: string;
  readonly kind: ReviewKind;
  readonly number: number;
  readonly checkedAt: string;
  readonly outcome: 'validated' | 'refused';
  readonly verdict: { readonly file: string; readonly sha256: string; readonly bytes: number; readonly packetSha256Named: string | null };
  /** The packet rebuilt at the check: from the frozen draft and inventory (fidelity), or from the latest site (design). */
  readonly packet:
    | { readonly sha256: string; readonly draftRevision: number; readonly inventoryRevision: number; readonly mode?: FidelityPacketMode; readonly round?: number; readonly reason?: FidelityPacketReason }
    | { readonly sha256: string; readonly site: number };
  readonly session: {
    readonly number: number; readonly sessionId: string | null; readonly declaredBy: 'the review session'; readonly label: 'Inferred';
    readonly distinctFrom: string;
  };
  readonly problems: readonly ReviewProblem[];
  readonly readiness: { readonly declared: 'ready' | 'not-ready' | null; readonly blocking: boolean | null; readonly basis: string; readonly declaredBy: 'the review session'; readonly label: 'Inferred' };
  /** Summary of carried verdict rows when a changed-blocks fidelity verdict validates (R5 S2). */
  readonly carried?: { readonly blocks: number; readonly inventoryEntries: number; readonly baseVerdictNumber: number; readonly baseRound: number };
  /** Drift reported by a third-round full re-review against the prior round's carried verdicts (R5 S2). */
  readonly drift?: ThirdRoundDrift;
  readonly counts: string;
  readonly label: 'Inferred';
}

export type ReviewCheckResult = Outcome<
  ReviewCheckRecord & { readonly command: 'review-check'; readonly run: string; readonly checkFile: string; readonly observed: ReviewObserved; readonly inferred: ReviewInferred; readonly disclosures: readonly string[] },
  { readonly command: 'review-check'; readonly outcome: 'refused'; readonly stage: string; readonly reason: string; readonly reasons?: readonly string[]; readonly refusals?: readonly ReverifyRefusal[]; readonly disclosures: readonly string[] }
>;

/** What this step observed: the packet Syzygy rebuilt, its digest and whether the verdict names it. */
export interface ReviewObserved {
  readonly packetSha256: string; readonly verdictNamesPacket: boolean;
  /** A newcomer check alone (version 2.82): true when the answers validate, every citation then naming a section of a packet page; false
   * when a citation or attempted path names no such page or section; null (Unknown) when other problems leave that undecided. */
  readonly citationsResolve?: boolean | null;
  readonly label: 'Observed';
}
/** What stays Inferred however the verdict validates (REQ-polaris-generation-035). */
export interface ReviewInferred { readonly basis: readonly string[]; readonly label: 'Inferred' }

/** The latest delivery record of a waiting review session, fail-closed when the highest round's record cannot be read. */
export type LatestDeliveryState =
  | { readonly state: 'none' }
  | { readonly state: 'unreadable'; readonly round: number }
  | { readonly state: 'recorded'; readonly round: number; readonly packetSha256: string };

/** A previous round's completed, validated verdict that still stands for an unchanged packet digest of the same review kind (R5 S1). */
export interface StandingVerdict {
  readonly kind: ReviewKind;
  readonly number: number;
  readonly file: string;
  readonly sha256: string;
  readonly session: number;
  readonly round: number | null;
  readonly packetSha256: string;
  readonly sessionId: { readonly value: string; readonly declaredBy: 'the review session'; readonly label: 'Inferred' };
  readonly launchForm: { readonly value: 'terminal' | 'bang' | 'syzygy-launched'; readonly declaredBy: 'operator' | 'syzygy'; readonly label: 'Inferred' | 'Observed' };
  readonly readiness: 'ready' | 'not-ready' | null;
  readonly blocking: boolean | null;
  readonly providerStatement: SessionStatementOfRecord | null;
  readonly label: 'Inferred';
}

export type UnchangedPacketCheck =
  | { readonly unchanged: true; readonly recordLine: typeof UNCHANGED_PACKET_RECORD_LINE; readonly previous: StandingVerdict }
  | { readonly unchanged: false; readonly why: string };
