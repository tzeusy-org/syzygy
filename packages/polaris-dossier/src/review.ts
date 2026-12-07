import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord, sha256 } from '@syzygy/support';
import { coverageRefusal, type CoverageRevisionPair } from './coverage-hold.js';
import { isoOf } from './iso-of.js';
import { expectedLaunch, launchFormRefusal, launchedMarkerState } from './launched.js';
import { declaredSessionId, nextRevision } from './check.js';
import { hasPillarForm, LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION } from './draft-schema.js';
import { RECORDS_WITHIN_REACH } from './gate-sources.js';
import { INVENTORY_CHECKS, INVENTORY_INFERRED, authoringSessionIds, errno, logStep, openRun, readRecord, type OpenedRun } from './inventory.js';
import { designBlocking, validateDesignVerdict, type DesignPacketBuild } from './design-review.js';
import type { Outcome } from './outcome.js';
import type { ReverifyRefusal } from './reverify.js';
import { recheckSessionStatement, type SessionStatementOfRecord } from './session-statement.js';
import { REVISION_FILE, RUN_LAYOUT } from './state-directory.js';
import { REVIEW_CHECKS, REVIEW_CHECK_FORMAT, SUBJECT_JSON_LIMITS, UNCHANGED_PACKET_RECORD_LINE, type FidelityPacketOptions, type LatestDeliveryState, type PacketBuild, type ReviewCheckRecord, type ReviewCheckResult, type ReviewDeps, type ReviewInferred, type ReviewKind, type ReviewObserved, type ReviewProblem, type StandingVerdict, type UnchangedPacketCheck, VERDICT_FILE, VERDICT_MAX_BYTES, isReviewKind, latestReviewSession, list, reviewLaunchRecordName, reviewPromptRecordName, reviewSessionDirectory, verdictFileName } from './review-model.js';
import { DESIGN_PACKET_DISCLOSURES, NEWCOMER_PACKET_DISCLOSURES, PACKET_DISCLOSURES, buildFidelityPacket, buildStoredDesignPacket, buildStoredNewcomerPacket, parseSubject, writePacket } from './review-packet.js';
import { answersOfRecord, newcomerBlocking, validateNewcomerAnswers, type NewcomerPacketBuild, type NewcomerProbeState } from './newcomer-probe.js';
import { pillarSupportOf, type PillarSupport } from './pillar-review.js';
import { countCarriedRows, derivedBlocking, nextVerdictNumber, standingBySubject, validateVerdict } from './review-verdict.js';
import {
  FIDELITY_DELTA_PACKET_FORMAT, FULL_REVIEW_CADENCE, blockContentDigest, computeThirdRoundDrift, inventoryEntryDigest, isForcedFullRound, selectFidelityDelta,
  type FidelityPacketMode, type FidelityPacketReason, type FidelityReviewScope, type ThirdRoundDrift,
} from './fidelity-delta.js';
import { placementSubjectOf, screenLoaderOf } from './screen.js';
import { withoutWithheldIdentities, type WithheldReason } from './identity-screen.js';
import { WITHHELD_VERDICT_BYTES, detectorsOnly, withheldVerdictText, withheldVerdictValues } from './verdict-screen.js';
import { isWithheldItem } from './withheld-items.js';
import { BoundedJsonError, parseBoundedJson } from '@syzygy/polaris-generation-core/live';
import { NotARegularFileError, readBoundedFile } from './check-record-read.js';
import { RUN_TREE_BOUNDS, readCause } from './run-tree-read.js';
export { FIDELITY_PACKET_FORMAT, REVIEW_CHECK_FORMAT, UNCHANGED_PACKET_RECORD_LINE, PACKET_FILE, PACKET_DIGEST_FILE, VERDICT_FILE, REVIEW_KINDS, isReviewKind, REVIEW_CHECKS, packetDirName, verdictFileName, reviewSessionDirName, reviewPromptRecordName, reviewLaunchRecordName, reviewSessionDirectory, latestReviewSession } from './review-model.js';
export type { ReviewKind, PacketSpan, SpanRedaction, SpanCitation, PacketBuild, FidelityPacketOptions, ReviewDeps, ReviewProblemKind, ReviewProblem, ReviewCheckRecord, ReviewCheckResult, ReviewObserved, ReviewInferred, LatestDeliveryState, StandingVerdict, UnchangedPacketCheck } from './review-model.js';
export { fidelityCriteria, latestPassedDraft, buildFidelityPacket, writePacket, buildStoredDesignPacket, buildStoredNewcomerPacket } from './review-packet.js';
export { countCarriedRows, validateVerdict } from './review-verdict.js';
export { FIDELITY_DELTA_PACKET_FORMAT, FULL_REVIEW_CADENCE, blockContentDigest, computeThirdRoundDrift, inventoryEntryDigest, isForcedFullRound, selectFidelityDelta };
export type { FidelityPacketMode, FidelityPacketReason, FidelityReviewScope, ThirdRoundDrift };

/** `syzygy dossier review-packet` and `syzygy dossier review-check` (REQ-polaris-generation-035, 006; design decision 5).
 *
 * Syzygy builds the fidelity packet itself, from the latest frozen draft revision (which must have passed its check) and the inventory
 * of record: the draft with its understanding record and without its read account (`discovery`), the frozen inventory as the criterion
 * coverage is measured against, every span the draft and the inventory cite as Syzygy read it now at the pinned revision (screening-
 * admitted, in a content class the run's statement lists, only; any other span is listed without a byte), Syzygy's criteria, the verdict schema and the pinned revision. Its digest
 * is the SHA-256 of `packet.json`, written beside it in `packet.sha256` so the review session can re-hash the packet before reading it.
 *
 * `review-check` rebuilds the packet from the current frozen subject and validates the verdict against it: schema, packet digest,
 * pinned revision, session identifier distinct from the authoring and inventory sessions', an entry for every inventory entry and claim
 * block, the accuracy of every inventory entry, every quotation it relies on, and no declared readiness beside a blocking finding. Every
 * verdict is frozen and its result recorded, refused or validated; a validated verdict counts only while the packet rebuilt then still
 * has the digest it names and its session's launch form is recorded (`reviewOfRecord`). A new draft or inventory revision changes the
 * packet, so it retires the verdicts bound to the old one.
 *
 * The rendered-design review (`--kind design`) works the same way over the latest rendered site: its packet is the rendered pages
 * excluding the one named review-status region (`design-review.ts`), its verdict judges every page, and `render` decides the design review
 * of record by building the packet from the pages it has just rendered, so a render that changes anything outside the region retires the
 * review while one that changes only the region keeps it counted. */

type ReviewPacketRefusal = { readonly command: 'review-packet'; readonly outcome: 'refused'; readonly stage: string; readonly reason: string; readonly reasons?: readonly string[]; readonly refusals?: readonly ReverifyRefusal[]; readonly coverage?: CoverageRevisionPair; readonly disclosures: readonly string[] };
/** One outcome per packet kind: two `ok: true` variants, as before Outcome; one variant with a union report is wider (syzygy-bpyt.8.32). */
export type ReviewPacketResult =
  | Outcome<{
    readonly command: 'review-packet'; readonly outcome: 'built'; readonly run: string; readonly kind: 'fidelity'; readonly packetSha256: string; readonly directory: string;
    readonly draftRevision: number; readonly inventoryRevision: number; readonly spans: { readonly admitted: number; readonly excluded: number };
    readonly mode?: FidelityPacketMode; readonly round?: number; readonly reason?: FidelityPacketReason;
    readonly reviewBlocks?: number; readonly carriedBlocks?: number;
    readonly label: 'Observed'; readonly disclosures: readonly string[];
  }, ReviewPacketRefusal>
  | Outcome<{ readonly command: 'review-packet'; readonly outcome: 'built'; readonly run: string; readonly kind: 'design' | 'newcomer'; readonly packetSha256: string; readonly directory: string; readonly site: number; readonly pages: number; readonly label: 'Observed'; readonly disclosures: readonly string[] }, ReviewPacketRefusal>;

/** `syzygy dossier review-packet <run> --kind fidelity|design|newcomer [--full-packet]`. */
export async function reviewPacket(runDir: string, request: { readonly kind: string; readonly fullPacket?: boolean }, deps: ReviewDeps): Promise<ReviewPacketResult> {
  const now = deps.now();
  const disclosures = request.kind === 'design' ? DESIGN_PACKET_DISCLOSURES : request.kind === 'newcomer' ? NEWCOMER_PACKET_DISCLOSURES : PACKET_DISCLOSURES;
  const refuse = (stage: string, reason: string, reasons?: readonly string[], run?: string, refusals?: readonly ReverifyRefusal[]): ReviewPacketResult => {
    if (run !== undefined) logStep(run, 'review-packet', now, { outcome: 'refused', stage, reason });
    return { ok: false, refusal: { command: 'review-packet', outcome: 'refused', stage, reason, ...(reasons ? { reasons } : {}), ...(refusals ? { refusals } : {}), disclosures } };
  };
  if (!isReviewKind(request.kind)) return refuse('kind', `--kind must be fidelity, design or newcomer, not ${JSON.stringify(request.kind)}`);
  if (request.fullPacket === true && request.kind !== 'fidelity') return refuse('kind', '--full-packet applies to a fidelity review packet only');
  const opened = await openRun(runDir, deps.sources, now, 'no review packet is built', deps.openReader ? { openReader: deps.openReader } : {});
  if (!opened.ok) return refuse(opened.stage, opened.reason, opened.reasons, undefined, opened.refusals);
  if (opened.fast === true) return refuse('fast-mode', 'this run is marked fast (unreviewed draft): no review packet may be built, and there is no promotion path — start a new full run instead', undefined, opened.run);
  if (request.kind === 'design' || request.kind === 'newcomer') {
    const kind = request.kind;
    const site = kind === 'design' ? buildStoredDesignPacket(opened) : buildStoredNewcomerPacket(opened);
    if (!site.ok) return refuse(site.stage, site.reason, undefined, opened.run);
    let directory: string;
    try { directory = writePacket(opened.run, kind, site); } catch (cause) { return refuse('write', `the packet could not be written (${errno(cause)})`, undefined, opened.run); }
    logStep(opened.run, 'review-packet', now, { outcome: 'built', kind, packetSha256: site.sha256, site: site.site });
    return { ok: true, report: {
      command: 'review-packet', outcome: 'built', run: opened.run, kind, packetSha256: site.sha256, directory, site: site.site!, pages: site.pages.length,
      label: 'Observed', disclosures,
    } };
  }
  const built = await buildFidelityPacket(opened, deps, request.fullPacket === true ? { fullPacket: true } : {});
  if (!built.ok) return refuse(built.stage, built.reason, undefined, opened.run);
  // The review waits until every listed inventory entry has an outcome (version 2.28): nothing is written.
  if (built.coverageHold !== undefined) {
    const fields = coverageRefusal(built.coverageHold);
    logStep(opened.run, 'review-packet', now, { outcome: 'refused', stage: fields.stage, reason: fields.reason });
    return { ok: false, refusal: { command: 'review-packet', outcome: 'refused', ...fields, disclosures } };
  }
  let directory: string;
  try { directory = writePacket(opened.run, 'fidelity', built); } catch (cause) { return refuse('write', `the packet could not be written (${errno(cause)})`, undefined, opened.run); }
  const scope = built.reviewScope;
  logStep(opened.run, 'review-packet', now, {
    outcome: 'built', kind: 'fidelity', packetSha256: built.sha256,
    ...(scope === undefined ? {} : { mode: scope.mode, round: scope.round, reason: scope.reason }),
  });
  const admitted = built.spans.filter((span) => span.outcome === 'admitted').length;
  return { ok: true, report: {
    command: 'review-packet', outcome: 'built', run: opened.run, kind: 'fidelity', packetSha256: built.sha256, directory,
    draftRevision: built.draft.revision, inventoryRevision: built.inventory.revision, spans: { admitted, excluded: built.spans.length - admitted },
    ...(scope === undefined ? {} : {
      mode: scope.mode, round: scope.round, reason: scope.reason,
      reviewBlocks: scope.reviewBlocks.length, carriedBlocks: scope.carriedBlocks.length,
    }),
    label: 'Observed', disclosures: PACKET_DISCLOSURES,
  } };
}

export const REVIEW_INFERRED: readonly string[] = Object.freeze([
  'the reviewer\'s reading of the emitted packet: every judgement, finding and readiness the verdict declares, which Syzygy checks for shape, completeness, quotation and consistency and never for truth',
  'that the review session read the packet Syzygy emitted, unaltered',
  'that each session was a top-level session the operator started, in the launch form declared, and not a subagent or process of the authoring session',
  'that each context was fresh, that the review session saw nothing beyond its packet and that the inventory session did not see the draft',
  'that the verdict and the inventory were written by the sessions declared for them, and the session identifiers themselves',
  INVENTORY_INFERRED.completeness,
]);

const CHECK_DISCLOSURES = [
  RECORDS_WITHIN_REACH,
  'Syzygy rebuilt the packet at this step from the current frozen draft, the inventory of record and Git objects read by identifier at the pinned revision; the rebuilt packet, its digest and whether the verdict names it are Observed. Everything else about the review is Inferred, as listed.',
  'A verdict counts only while the packet rebuilt then has the digest it names and once the launch form of its session is recorded with `syzygy dossier launch-form`; passing this check does not make it count.',
];

/** What stays Inferred about a rendered-design review however its verdict validates. */
export const DESIGN_REVIEW_INFERRED: readonly string[] = Object.freeze([
  'the reviewer\'s reading of the emitted packet: every judgement, finding and readiness the verdict declares, which Syzygy checks for shape, completeness and consistency and never for truth',
  'that the review session read the packet Syzygy emitted, unaltered',
  'that the session was a top-level session the operator started, in the launch form declared, and not a subagent or process of the authoring session',
  'that its context was fresh and that it saw nothing beyond its packet',
  'that the verdict was written by the session declared for it, and the session identifier itself',
]);

/** What stays Inferred about a newcomer probe however its answers validate (versions 2.82 and 2.98). */
export const NEWCOMER_INFERRED: readonly string[] = Object.freeze([
  'every answer, and every "cannot answer", is the newcomer session\'s own: Syzygy checks the answers for shape and completeness, and that each cited location is a section of a packet page (Observed, as reported), never for truth, and grades none of them',
  'that the newcomer session read the packet Syzygy emitted, unaltered, and nothing else: not the repository, the drafts or any knowledge of the project, and that it is no session of this run under another identifier',
  'that the session was a top-level session the operator started, in the launch form declared, and not a subagent or process of the authoring session',
  'that the answers were written by the session declared for them, and the session identifier itself',
  'that the reader answered each question from its own read (30 seconds, 5 minutes or everything) and nothing deeper: Syzygy checks only that a shorter-read citation names a section that read shows (Observed, as reported) (version 2.98)',
]);

/** The sessions a newcomer must differ from (version 2.82): every session of the run that has seen the project. */
export const NEWCOMER_DISTINCT_FROM = 'the authoring session\'s identifiers declared by the frozen draft revisions, the inventory session\'s declared by every frozen inventory revision, and every fidelity and rendered-design review session\'s recorded by a review check';

/** Every session identifier the run records for a session that has seen the project, with the words naming that session: the authoring
 * session (frozen draft revisions), the inventory session (frozen inventory revisions) and every fidelity and rendered-design review
 * session (their review check records, which hold the identifier as screened). Each file is read under its bound; one that cannot be read
 * declares nothing. */
export function seenSessionIds(run: string): ReadonlyMap<string, string> {
  const seen = new Map<string, string>();
  for (const id of authoringSessionIds(run).ids) seen.set(id, 'the authoring session');
  const names = (dir: string): string[] => { try { return fs.readdirSync(path.join(run, dir)).sort(); } catch { return []; } };
  for (const name of names(RUN_LAYOUT.inventory)) {
    if (!REVISION_FILE.test(name)) continue;
    try {
      const id = declaredSessionId(parseBoundedJson(readBoundedFile(path.join(run, RUN_LAYOUT.inventory, name), RUN_TREE_BOUNDS.inventory).toString('utf8'), SUBJECT_JSON_LIMITS));
      if (id !== null && !seen.has(id)) seen.set(id, 'the inventory session');
    } catch { /* an unreadable revision declares nothing */ }
  }
  for (const name of names(REVIEW_CHECKS)) {
    const match = /^(fidelity|design)-verdict-(?:0|[1-9][0-9]*)\.json$/u.exec(name);
    if (match === null) continue;
    const record = readRecord(path.join(run, REVIEW_CHECKS, name));
    const id = record !== undefined && isRecord(record['session']) ? record['session']['sessionId'] : undefined;
    if (typeof id === 'string' && !seen.has(id)) seen.set(id, `a ${match[1] === 'design' ? 'rendered-design' : 'fidelity'} review session`);
  }
  return seen;
}

const NEWCOMER_CHECK_DISCLOSURES = [
  RECORDS_WITHIN_REACH,
  'Syzygy rebuilt the packet at this step from the reading pages of the latest rendered site as it read them now, with the review-status region removed; the rebuilt packet, its digest, whether the answers name it and whether every citation names a section of a packet page are Observed. Everything else about the probe is Inferred, as listed.',
  'Newcomer answers count only once the launch form of their session is recorded with `syzygy dossier launch-form`, and only while a render, at that render, builds from the pages it has just rendered a packet with the digest the answers name. They are advice: they never block the run and never make it ready.',
];

const DESIGN_CHECK_DISCLOSURES = [
  RECORDS_WITHIN_REACH,
  'Syzygy rebuilt the packet at this step from the files of the latest rendered site as it read them now, with the review-status region removed; the rebuilt packet, its digest and whether the verdict names it are Observed. Everything else about the review is Inferred, as listed.',
  'A design verdict counts only once the launch form of its session is recorded with `syzygy dossier launch-form`, and only while a render, at that render, builds from the pages it has just rendered a packet with the digest the verdict names; passing this check does not make it count.',
];

/** `syzygy dossier review-check <run> [--kind fidelity|design] [--verdict <file>]`: validate the latest session's verdict of the kind
 * (fidelity by default) against the packet rebuilt now, freeze it as `reviews/<kind>-verdict-N.json` and record the result in
 * `reviews/checks/`. A verdict that fails validation is recorded and does not count. */
export async function reviewCheck(runDir: string, request: { readonly verdictFile?: string; readonly kind?: string; readonly fullPacket?: boolean }, deps: ReviewDeps): Promise<ReviewCheckResult> {
  const now = deps.now();
  const kind = request.kind ?? 'fidelity';
  const disclosures = kind === 'design' ? DESIGN_CHECK_DISCLOSURES : kind === 'newcomer' ? NEWCOMER_CHECK_DISCLOSURES : CHECK_DISCLOSURES;
  const refuse = (stage: string, reason: string, reasons?: readonly string[], run?: string, refusals?: readonly ReverifyRefusal[]): ReviewCheckResult => {
    if (run !== undefined) logStep(run, 'review-check', now, { outcome: 'refused', stage, reason });
    return { ok: false, refusal: { command: 'review-check', outcome: 'refused', stage, reason, ...(reasons ? { reasons } : {}), ...(refusals ? { refusals } : {}), disclosures } };
  };
  if (!isReviewKind(kind)) return refuse('kind', `--kind must be fidelity, design or newcomer, not ${JSON.stringify(kind)}`);
  const opened = await openRun(runDir, deps.sources, now, 'no verdict is checked', deps.openReader ? { openReader: deps.openReader } : {});
  if (!opened.ok) return refuse(opened.stage, opened.reason, opened.reasons, undefined, opened.refusals);
  const { run, runId } = opened;
  if (opened.fast === true) return refuse('fast-mode', 'this run is marked fast (unreviewed draft): no review verdict may be checked, and there is no promotion path — start a new full run instead', undefined, run);
  const session = latestReviewSession(run, kind);
  if (session === 0) return refuse('session', `no ${kind} review session has been handed over: the operator starts it from \`syzygy dossier session-prompt ${run} review --kind ${kind}\`, and a verdict from any other session is not checked`, undefined, run);

  const file = request.verdictFile === undefined ? path.join(reviewSessionDirectory(run, kind, session), VERDICT_FILE) : path.resolve(request.verdictFile);
  let bytes: Uint8Array;
  try {
    // The reader rule (REQ-polaris-generation-035 version 2.18): one non-blocking open, a regular file only, at most one byte past the
    // bound read; a verdict past the bound by its size or by bytes read after its size was taken gets the same words.
    bytes = new Uint8Array(readBoundedFile(file, VERDICT_MAX_BYTES));
  } catch (cause) {
    if (cause instanceof NotARegularFileError) return refuse('verdict', `${file} is not a regular file`, undefined, run);
    if (cause instanceof BoundedJsonError && cause.code === 'byte-limit') return refuse('verdict', `${file} is larger than the ${VERDICT_MAX_BYTES}-byte verdict bound`, undefined, run);
    return refuse('verdict', `the verdict ${file} cannot be read (${errno(cause)})`, undefined, run);
  }

  const verdict = parseSubject(bytes);
  const notJson: ReviewProblem[] = [{ kind: 'not-json', at: '$', detail: 'the verdict is not one bounded UTF-8 JSON object' }];
  let problems: ReviewProblem[], blockingOf: (doc: Readonly<Record<string, unknown>>) => boolean;
  let packet: ReviewCheckRecord['packet'], distinctFrom: string, basis: string, counts: string;
  let fidelityBuilt: Extract<PacketBuild, { ok: true }> | undefined;
  if (kind === 'newcomer') {
    const built = buildStoredNewcomerPacket(opened);
    if (!built.ok) return refuse(built.stage, `the packet cannot be rebuilt, so no answers are checked: ${built.reason}`, undefined, run);
    problems = verdict === undefined ? notJson : validateNewcomerAnswers(verdict, built, seenSessionIds(run));
    blockingOf = newcomerBlocking;
    packet = { sha256: built.sha256, site: built.site! };
    distinctFrom = NEWCOMER_DISTINCT_FROM;
    basis = 'none: a newcomer probe is advice, so it never blocks the run and never makes it ready';
    counts = `only once the launch form of newcomer session ${session} is recorded, and only while a render builds from the pages it has just rendered a packet with the digest these answers name; as advice, never as a readiness condition`;
  } else if (kind === 'design') {
    const built = buildStoredDesignPacket(opened);
    if (!built.ok) return refuse(built.stage, `the packet cannot be rebuilt, so no verdict is checked: ${built.reason}`, undefined, run);
    problems = verdict === undefined ? notJson : validateDesignVerdict(verdict, built, opened.subject.pinnedRevision.commit, authoringSessionIds(run).ids);
    blockingOf = designBlocking;
    packet = { sha256: built.sha256, site: built.site! };
    distinctFrom = 'the authoring session\'s identifiers declared by the frozen draft revisions';
    basis = 'the verdict\'s own rows: a blocking finding or a page not acceptable';
    counts = `only once the launch form of design session ${session} is recorded, and only while a render builds from the pages it has just rendered a packet with the digest this verdict names`;
  } else {
    let built = await buildFidelityPacket(opened, deps, request.fullPacket === true ? { fullPacket: true } : {});
    if (!built.ok) return refuse(built.stage, `the packet cannot be rebuilt, so no verdict is checked: ${built.reason}`, undefined, run);
    // If the default packet for this round is changed-blocks but the session reviewed a requested full packet (strictly stronger: zero
    // carried rows, every block freshly judged), rebuild with `fullPacket: true` when its digest matches what the verdict names.
    if (request.fullPacket !== true && built.reviewScope?.mode === 'changed-blocks' && verdict !== undefined && verdict['packetSha256'] !== built.sha256) {
      const fullCandidate = await buildFidelityPacket(opened, deps, { fullPacket: true });
      if (fullCandidate.ok && verdict['packetSha256'] === fullCandidate.sha256) {
        built = fullCandidate;
      }
    }
    fidelityBuilt = built;
    problems = verdict === undefined ? notJson : validateVerdict(verdict, built, authoringSessionIds(run).ids);
    blockingOf = derivedBlocking;
    const scope = built.reviewScope;
    const includeScopeMeta = scope !== undefined && (scope.round > 1 || scope.reason === 'requested-full' || scope.reason === 'prior-verdict-unavailable');
    packet = {
      sha256: built.sha256, draftRevision: built.draft.revision, inventoryRevision: built.inventory.revision,
      ...(includeScopeMeta ? { mode: scope.mode, round: scope.round, reason: scope.reason } : {}),
    };
    distinctFrom = `the authoring session's identifiers declared by the frozen draft revisions, and the inventory session's of inventory revision ${built.inventory.revision}`;
    basis = 'the verdict\'s own rows: a blocking finding, an entry neither represented nor justifiably omitted, an entry not accurate, or a block not supported';
    counts = `only once the launch form of fidelity session ${session} is recorded, and only while the packet rebuilt then has the digest this verdict names`;
  }
  // After every other problem (syzygy-3efd.96, review R96): every string of the verdict and every member name that a secret detector
  // matches, or that screening cannot decide, is a `schema` problem naming no value. The screen is the run's own, the one the packet was
  // built under, asked through its detectors alone.
  const screenLoad = await screenLoaderOf(deps.loadScreen, deps.sources.recordsRoot, now)(placementSubjectOf(opened.subject));
  if (!screenLoad.ok) return refuse('screen', `the screen cannot be loaded, so no verdict is checked: ${screenLoad.why}`, undefined, run);
  // A verdict that is not one bounded JSON object is screened as text, whole (review R-VERDICTSCR-SPEC-1 finding 1).
  const admit = detectorsOnly(screenLoad.screen);
  const screened = verdict === undefined ? { problems: withheldVerdictText(bytes, admit), values: new Map<string, WithheldReason>() } : withheldVerdictValues(verdict, admit);
  for (const problem of screened.problems) problems.push(problem);
  const withheld = screened.values;
  const textWithheld = verdict === undefined && screened.problems.length > 0;
  // Only the values the record takes from the verdict are scrubbed, never the record's own member names: each problem's path and detail,
  // with fixed words in each withheld value's place, and the declared identifiers, `null` where withheld (a reader comparing them never
  // takes the fixed words for one). An identifier under a withheld member name was never read, so it is withheld too.
  const kept = (member: string, value: string | null): string | null => (value === null || withheld.has(value) || withheld.has(member) ? null : value);
  const shown = withheld.size === 0 ? problems : problems.map((problem) => ({ ...problem, at: withoutWithheldIdentities(problem.at, withheld), detail: withoutWithheldIdentities(problem.detail, withheld) }));
  const named = kept('packetSha256', verdict !== undefined && typeof verdict['packetSha256'] === 'string' ? verdict['packetSha256'] : null);
  const blocking = verdict === undefined || problems.some((problem) => problem.kind === 'schema') ? null : blockingOf(verdict);
  const declared = verdict !== undefined && (verdict['readiness'] === 'ready' || verdict['readiness'] === 'not-ready') ? verdict['readiness'] : null;

  const reviews = path.join(run, RUN_LAYOUT.reviews), checks = path.join(run, REVIEW_CHECKS);
  const number = nextVerdictNumber(reviews, kind);
  const frozen = path.join(RUN_LAYOUT.reviews, verdictFileName(kind, number));
  const checkFile = path.join(run, REVIEW_CHECKS, verdictFileName(kind, number));
  const outcome = problems.length === 0 ? 'validated' : 'refused';
  let carried: ReviewCheckRecord['carried'];
  let drift: ThirdRoundDrift | undefined;
  if (outcome === 'validated' && verdict !== undefined && fidelityBuilt !== undefined) {
    const scope = fidelityBuilt.reviewScope;
    if (scope?.mode === 'changed-blocks' && scope.baseVerdict !== null) {
      const carriedCounts = countCarriedRows(verdict);
      if (carriedCounts.blocks > 0 || carriedCounts.inventoryEntries > 0) {
        carried = {
          blocks: carriedCounts.blocks,
          inventoryEntries: carriedCounts.inventoryEntries,
          baseVerdictNumber: scope.baseVerdict.number,
          baseRound: scope.baseVerdict.round,
        };
      }
    } else if (scope?.reason === 'third-round-full' && fidelityBuilt.priorBaseVerdict !== undefined && fidelityBuilt.blockDigests !== undefined) {
      drift = computeThirdRoundDrift({
        base: fidelityBuilt.priorBaseVerdict,
        currentVerdict: verdict,
        currentBlockDigests: fidelityBuilt.blockDigests,
      });
    }
  }
  // A verdict with a withheld value is frozen as a fixed document carrying none of its bytes, and the record names those bytes.
  const frozenBytes = withheld.size === 0 && !textWithheld ? bytes : WITHHELD_VERDICT_BYTES;
  const record: ReviewCheckRecord = {
    format: REVIEW_CHECK_FORMAT,
    runId,
    kind,
    number,
    checkedAt: isoOf(now),
    outcome,
    verdict: { file: frozen, sha256: sha256(frozenBytes), bytes: frozenBytes.byteLength, packetSha256Named: named },
    packet,
    session: {
      number: session, sessionId: verdict === undefined ? null : kept('sessionId', declaredSessionId(verdict)), declaredBy: 'the review session', label: 'Inferred',
      distinctFrom,
    },
    problems: shown,
    readiness: { declared, blocking, basis, declaredBy: 'the review session', label: 'Inferred' },
    ...(carried === undefined ? {} : { carried }),
    ...(drift === undefined ? {} : { drift }),
    counts: outcome === 'validated' ? counts : 'never: the verdict failed validation',
    label: 'Inferred',
  };
  try {
    fs.mkdirSync(checks, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(run, frozen), frozenBytes, { mode: 0o600, flag: 'wx' });
    fs.writeFileSync(checkFile, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  } catch (cause) {
    return refuse('write', `verdict ${number} could not be frozen or its result written (${errno(cause)})`, undefined, run);
  }
  logStep(run, 'review-check', now, { outcome, kind, number, problems: problems.length });
  return { ok: true, report: {
    command: 'review-check', run, checkFile, ...record,
    observed: {
      packetSha256: packet.sha256, verdictNamesPacket: named === packet.sha256,
      ...(kind === 'newcomer' ? { citationsResolve: record.problems.some((problem) => problem.kind === 'unresolved-reference') ? false : record.outcome === 'validated' ? true : null } : {}),
      label: 'Observed',
    },
    inferred: { basis: kind === 'design' ? DESIGN_REVIEW_INFERRED : kind === 'newcomer' ? NEWCOMER_INFERRED : REVIEW_INFERRED, label: 'Inferred' },
    disclosures,
  } };
}

export type ReviewOfRecord =
  | {
    readonly counts: true; readonly kind: 'fidelity'; readonly number: number; readonly session: number; readonly packetSha256: string;
    /** The verdict's content: its readiness, whether it blocks, and its support judgement of each claim block, by block id. */
    readonly verdict: {
      readonly readiness: 'ready' | 'not-ready'; readonly blocking: boolean;
      readonly findingCount: number;
      readonly blockSupport: Readonly<Record<string, 'supported' | 'anchor-does-not-support' | 'unresolved' | 'withheld' | 'advisory'>>;
      readonly declaredBy: 'the review session'; readonly label: 'Inferred';
    };
    /** Inventory entries that cite at least one span, every one withheld (dossier spec v1.5), counted from the packet rebuilt now and never
     * from the verdict. They render nowhere; the appendix and the machine form count them. */
    readonly withheldInventoryEntries: number;
    readonly pillarSupport?: PillarSupport;
    readonly sessionId: { readonly value: string; readonly declaredBy: 'the review session'; readonly label: 'Inferred' };
    readonly launchForm: { readonly value: 'terminal' | 'bang' | 'syzygy-launched'; readonly declaredBy: 'operator' | 'syzygy'; readonly label: 'Inferred' | 'Observed' };
    /** The per-project statement the review session's work stands on now; null when the run relies on none. */
    readonly providerStatement: SessionStatementOfRecord | null;
    /** Carried verdict summary when this review validated over a changed-blocks packet (R5 S2). */
    readonly carried?: { readonly blocks: number; readonly inventoryEntries: number; readonly round: number; readonly baseVerdictNumber: number; readonly baseRound: number };
    /** Third-round full re-review drift figure against the prior round's carried rows (R5 S2). */
    readonly drift?: ThirdRoundDrift;
    readonly observed: ReviewObserved; readonly inferred: ReviewInferred; readonly label: 'Inferred';
  }
  | { readonly counts: false; readonly why: string; readonly retainedChartClaims?: ReadonlySet<string> };

type CheckedVerdict =
  | {
    readonly ok: true; readonly number: number; readonly session: number; readonly verdict: Readonly<Record<string, unknown>>; readonly verdictSha256: string;
    readonly checkPacketSha256: string | null; readonly form: 'terminal' | 'bang' | 'syzygy-launched';
    readonly providerStatement: SessionStatementOfRecord | null;
  }
  | { readonly ok: false; readonly why: string };

const SHA256_HEX = /^[0-9a-f]{64}$/u;

/** The latest checked verdict of a kind, validated, its frozen bytes unchanged, written in a session whose launch form is recorded against
 * that session's prompt and whose cited per-project statement still governs the session's pair at `now` (`recheckSessionStatement`).
 * Whether it still names the packet rebuilt now is the caller's. */
async function latestCheckedVerdict(
  run: string, kind: ReviewKind, packetCheck: (verdict: Readonly<Record<string, unknown>>, number: number) => string | undefined, recheck: Pick<ReviewDeps, 'sources' | 'now'>,
): Promise<CheckedVerdict> {
  const no = (why: string): CheckedVerdict => ({ ok: false, why });
  const number = nextVerdictNumber(path.join(run, RUN_LAYOUT.reviews), kind) - 1;
  if (number < 0) return no(`no ${kind} verdict has been checked`);
  const check = readRecord(path.join(run, REVIEW_CHECKS, verdictFileName(kind, number)));
  if (check === undefined || check['format'] !== REVIEW_CHECK_FORMAT || check['kind'] !== kind || check['number'] !== number) return no(`the result of ${kind} verdict ${number} cannot be read`);
  if (check['outcome'] !== 'validated') return no(`${kind} verdict ${number} failed validation`);
  const frozen = path.join(RUN_LAYOUT.reviews, verdictFileName(kind, number));
  let bytes: Uint8Array;
  try { bytes = new Uint8Array(readBoundedFile(path.join(run, frozen), RUN_TREE_BOUNDS.verdict)); } catch (cause) { return no(`the frozen verdict ${frozen} cannot be read (${readCause(cause, RUN_TREE_BOUNDS.verdict)})`); }
  const recorded = isRecord(check['verdict']) ? check['verdict'] : {};
  const verdictSha256 = sha256(bytes);
  if (recorded['file'] !== frozen || recorded['sha256'] !== verdictSha256) return no(`the frozen verdict ${frozen} is not the bytes its check recorded`);
  const verdict = parseSubject(bytes);
  if (verdict === undefined) return no(`the frozen verdict ${frozen} is not one bounded JSON object`);
  const stale = packetCheck(verdict, number);
  if (stale !== undefined) return no(stale);
  const sessionRecord = isRecord(check['session']) ? check['session'] : {};
  const session = sessionRecord['number'];
  if (typeof session !== 'number' || !Number.isSafeInteger(session) || session < 1) return no(`the result of ${kind} verdict ${number} names no session`);
  const prompt = readRecord(path.join(run, RUN_LAYOUT.reviews, reviewPromptRecordName(kind, session)));
  const promptSha = prompt !== undefined && typeof prompt['prompt'] === 'string' ? sha256(prompt['prompt']) : undefined;
  if (promptSha === undefined || prompt!['promptSha256'] !== promptSha) return no(`the prompt record of ${kind} session ${session} cannot be read or does not match its own digest`);
  const launch = readRecord(path.join(run, RUN_LAYOUT.reviews, reviewLaunchRecordName(kind, session)));
  if (launch === undefined) return no(`no launch form is recorded for ${kind} session ${session}: run \`syzygy dossier launch-form ${run} review terminal|bang${kind === 'fidelity' ? '' : ` --kind ${kind}`}\` with the operator's answer`);
  const form = isRecord(launch['form']) ? launch['form'] : {};
  const formRefusal = launchFormRefusal(run, form);
  if (formRefusal !== null || launch['role'] !== 'review' || launch['kind'] !== kind || launch['session'] !== session || launch['promptSha256'] !== promptSha) {
    return no(`the launch-form record of ${kind} session ${session} is not ${expectedLaunch(launchedMarkerState(run))} of that session's prompt`);
  }
  const statement = await recheckSessionStatement(run, `${kind} session ${session}`, prompt!, recheck.sources, recheck.now());
  if (!statement.ok) return no(statement.why);
  const checkPacket = isRecord(check['packet']) ? check['packet'] : {};
  const checkPacketSha256 = typeof checkPacket['sha256'] === 'string' && SHA256_HEX.test(checkPacket['sha256']) ? checkPacket['sha256'] : null;
  return { ok: true, number, session, verdict, verdictSha256, checkPacketSha256, form: form['value'] as 'terminal' | 'bang' | 'syzygy-launched', providerStatement: statement.statement };
}

/** How many of the rebuilt packet's inventory entries are withheld items. */
function withheldInventoryEntries(built: Extract<Awaited<ReturnType<typeof buildFidelityPacket>>, { ok: true }>): number {
  const standing = standingBySubject(built.allSpans ?? built.spans);
  return list(built.inventory.doc['entries']).filter(isRecord).filter((entry) => isWithheldItem(entry, standing.inventory)).length;
}

/** Determine the round-rebuild options for the latest fidelity verdict already on disk, so `reviewOfRecord` rebuilds the packet in
 * that verdict's own round context (`beforeVerdictNumber` and whether it was a requested full packet). Never downgrades a required full round. */
export function latestFidelityRoundOptions(run: string): FidelityPacketOptions | null {
  const latest = nextVerdictNumber(path.join(run, RUN_LAYOUT.reviews), 'fidelity') - 1;
  if (latest < 0) return null;
  const check = readRecord(path.join(run, REVIEW_CHECKS, verdictFileName('fidelity', latest)));
  const packet = check !== undefined && isRecord(check['packet']) ? check['packet'] : undefined;
  const requestedFull = packet?.['reason'] === 'requested-full';
  return { beforeVerdictNumber: latest, ...(requestedFull ? { fullPacket: true } : {}) };
}

/** Short-circuit R5 S1 standing-packet rebuilds when the latest checked fidelity verdict is not validated or was checked against a
 * different `(draftRevision, inventoryRevision)` pair than the current latest revisions on disk. */
export function standingFidelityRoundOptions(run: string): FidelityPacketOptions | null {
  const latest = nextVerdictNumber(path.join(run, RUN_LAYOUT.reviews), 'fidelity') - 1;
  if (latest < 0) return null;
  const check = readRecord(path.join(run, REVIEW_CHECKS, verdictFileName('fidelity', latest)));
  if (check === undefined || check['outcome'] !== 'validated') return null;
  const packet = isRecord(check['packet']) ? check['packet'] : undefined;
  const currentDraftRev = nextRevision(path.join(run, RUN_LAYOUT.checks)) - 1;
  const currentInvRev = nextRevision(path.join(run, INVENTORY_CHECKS)) - 1;
  if (packet?.['draftRevision'] !== currentDraftRev || packet?.['inventoryRevision'] !== currentInvRev) return null;
  const requestedFull = packet?.['reason'] === 'requested-full';
  return { beforeVerdictNumber: latest, ...(requestedFull ? { fullPacket: true } : {}) };
}

/** The fidelity review that counts, if any: the latest checked verdict, validated, its frozen bytes unchanged, naming the packet Syzygy
 * rebuilds now from the current frozen subject, under an identifier neither the authoring nor the inventory session declares, written in
 * a session whose launch form is recorded against that session's prompt. */
export async function reviewOfRecord(opened: Extract<OpenedRun, { ok: true }>, deps: ReviewDeps): Promise<ReviewOfRecord> {
  if (opened.fast === true) return { counts: false, why: 'fast mode: no fidelity review is run or counted for a fast draft' };
  const { run } = opened;
  const roundOptions = latestFidelityRoundOptions(run);
  if (roundOptions === null) return { counts: false, why: 'no fidelity verdict has been checked' };
  const built = await buildFidelityPacket(opened, deps, roundOptions);
  let retiredForCounts: string | undefined;
  const checked = await latestCheckedVerdict(run, 'fidelity', (verdict, number) => {
    if (!built.ok) return `the packet cannot be rebuilt now: ${built.reason}`;
    const problems = validateVerdict(verdict, built, authoringSessionIds(run).ids);
    if (problems.length === 0) return undefined;
    const why = `fidelity verdict ${number} no longer validates against the packet rebuilt now (${problems.map((problem) => problem.kind).join(', ')}); a revision of the draft or the inventory retires it`;
    // The alternative digest must reproduce the old review subject exactly. Continue checking the same
    // launch and statement gates, then retain only independent claim standing with the whole verdict retired.
    if (problems.length === 1 && problems[0]!.kind === 'stale-packet'
      && built.beforeCountLossSha256 !== undefined && built.beforeCountLossSha256 === verdict['packetSha256']) {
      retiredForCounts = why;
      return undefined;
    }
    return why;
  }, deps);
  if (!checked.ok || !built.ok) return { counts: false, why: checked.ok ? 'the packet cannot be rebuilt now' : checked.why };
  const { number, session, verdict, form, providerStatement } = checked;
  if (retiredForCounts !== undefined) {
    const retainedChartClaims = new Set(list(verdict['blockSupport']).filter(isRecord).flatMap((row) =>
      typeof row['blockId'] === 'string' && (row['verdict'] === 'supported' || row['verdict'] === 'advisory') ? [row['blockId']] : []));
    return { counts: false, why: retiredForCounts, retainedChartClaims };
  }
  const scope = built.reviewScope;
  const carriedCounts = scope?.mode === 'changed-blocks' ? countCarriedRows(verdict) : null;
  const carried = scope?.mode === 'changed-blocks' && scope.baseVerdict !== null && carriedCounts !== null && (carriedCounts.blocks > 0 || carriedCounts.inventoryEntries > 0)
    ? { blocks: carriedCounts.blocks, inventoryEntries: carriedCounts.inventoryEntries, round: scope.round, baseVerdictNumber: scope.baseVerdict.number, baseRound: scope.baseVerdict.round }
    : undefined;
  const drift = scope?.reason === 'third-round-full' && built.priorBaseVerdict !== undefined && built.blockDigests !== undefined
    ? computeThirdRoundDrift({ base: built.priorBaseVerdict, currentVerdict: verdict, currentBlockDigests: built.blockDigests })
    : undefined;
  return {
    counts: true, kind: 'fidelity', number, session, packetSha256: built.sha256,
    verdict: {
      readiness: verdict['readiness'] as 'ready' | 'not-ready', blocking: derivedBlocking(verdict),
      findingCount: list(verdict['findings']).length,
      blockSupport: Object.fromEntries(list(verdict['blockSupport']).filter(isRecord).map((row) => [row['blockId'] as string, row['verdict'] as 'supported' | 'anchor-does-not-support' | 'unresolved' | 'withheld' | 'advisory'])),
      declaredBy: 'the review session', label: 'Inferred',
    },
    withheldInventoryEntries: withheldInventoryEntries(built),
    ...(hasPillarForm(built.draft.doc['schemaVersion']) ? {
      pillarSupport: pillarSupportOf(built.draft.doc, built.spans, verdict, opened.subject.pinnedRevision.commit, built.carriedPillarSupport),
    } : {}),
    sessionId: { value: declaredSessionId(verdict)!, declaredBy: 'the review session', label: 'Inferred' },
    launchForm: form === 'syzygy-launched' ? { value: form, declaredBy: 'syzygy', label: 'Observed' } : { value: form, declaredBy: 'operator', label: 'Inferred' },
    providerStatement,
    ...(carried === undefined ? {} : { carried }),
    ...(drift === undefined ? {} : { drift }),
    observed: { packetSha256: built.sha256, verdictNamesPacket: true, label: 'Observed' },
    inferred: { basis: REVIEW_INFERRED, label: 'Inferred' },
    label: 'Inferred',
  };
}

export type DesignReviewOfRecord =
  | {
    readonly counts: true; readonly kind: 'design'; readonly number: number; readonly session: number; readonly packetSha256: string;
    readonly verdict: { readonly readiness: 'ready' | 'not-ready'; readonly blocking: boolean; readonly declaredBy: 'the review session'; readonly label: 'Inferred' };
    readonly sessionId: { readonly value: string; readonly declaredBy: 'the review session'; readonly label: 'Inferred' };
    readonly launchForm: { readonly value: 'terminal' | 'bang' | 'syzygy-launched'; readonly declaredBy: 'operator' | 'syzygy'; readonly label: 'Inferred' | 'Observed' };
    readonly providerStatement: SessionStatementOfRecord | null;
    readonly observed: ReviewObserved; readonly inferred: ReviewInferred; readonly label: 'Inferred';
  }
  | { readonly counts: false; readonly why: string };

/** The rendered-design review that counts for `built`, the design packet of the pages a render has just produced: the latest checked
 * design verdict, validated, its frozen bytes unchanged, still valid against that packet (so naming its digest), under an identifier the
 * authoring session does not declare, written in a session whose launch form is recorded. Any change to the pages outside the
 * review-status region changes the packet, so it retires the review; so does the withdrawal of the statement the session was handed over
 * under (`recheckSessionStatement`). */
export async function designReviewOfRecord(
  opened: Extract<OpenedRun, { ok: true }>, built: Extract<DesignPacketBuild, { ok: true }>, recheck: Pick<ReviewDeps, 'sources' | 'now'>,
): Promise<DesignReviewOfRecord> {
  if (opened.fast === true) return { counts: false, why: 'fast mode: no rendered-design review is run or counted for a fast draft' };
  const { run } = opened;
  const checked = await latestCheckedVerdict(run, 'design', (verdict, number) => {
    const problems = validateDesignVerdict(verdict, built, opened.subject.pinnedRevision.commit, authoringSessionIds(run).ids);
    return problems.length === 0 ? undefined : `design verdict ${number} no longer validates against the packet built from these pages (${problems.map((problem) => problem.kind).join(', ')}); a change to the pages outside the review-status region retires it`;
  }, recheck);
  if (!checked.ok) return { counts: false, why: checked.why };
  const { number, session, verdict, form, providerStatement } = checked;
  return {
    counts: true, kind: 'design', number, session, packetSha256: built.sha256,
    verdict: { readiness: verdict['readiness'] as 'ready' | 'not-ready', blocking: designBlocking(verdict), declaredBy: 'the review session', label: 'Inferred' },
    sessionId: { value: declaredSessionId(verdict)!, declaredBy: 'the review session', label: 'Inferred' },
    launchForm: form === 'syzygy-launched' ? { value: form, declaredBy: 'syzygy', label: 'Observed' } : { value: form, declaredBy: 'operator', label: 'Inferred' },
    providerStatement,
    observed: { packetSha256: built.sha256, verdictNamesPacket: true, label: 'Observed' },
    inferred: { basis: DESIGN_REVIEW_INFERRED, label: 'Inferred' },
    label: 'Inferred',
  };
}

/** The newcomer probe that counts for `built`, the newcomer packet of the pages a render has just produced (version 2.82): the latest
 * checked answers, validated, their frozen bytes unchanged, still valid against that packet, under an identifier the authoring session
 * does not declare, written in a session whose launch form is recorded. A change to the pages outside the region retires them. */
export async function newcomerProbeOfRecord(
  opened: Extract<OpenedRun, { ok: true }>, built: Extract<NewcomerPacketBuild, { ok: true }>, recheck: Pick<ReviewDeps, 'sources' | 'now'>,
): Promise<NewcomerProbeState> {
  if (opened.fast === true) return { counts: false, why: 'fast mode: no newcomer probe is run or counted for a fast draft' };
  const { run } = opened;
  if (nextVerdictNumber(path.join(run, RUN_LAYOUT.reviews), 'newcomer') === 0) return { counts: false, why: 'no newcomer answers have been checked' };
  const checked = await latestCheckedVerdict(run, 'newcomer', (answers, number) => {
    const problems = validateNewcomerAnswers(answers, built, seenSessionIds(run));
    return problems.length === 0 ? undefined : `newcomer answers ${number} no longer validate against the packet built from these pages (${problems.map((problem) => problem.kind).join(', ')}); a change to the pages outside the review-status region retires them`;
  }, recheck);
  if (!checked.ok) return { counts: false, why: checked.why };
  return { counts: true, number: checked.number, session: checked.session, packetSha256: built.sha256, answers: answersOfRecord(checked.verdict), depthMarked: built.depthMarked };
}

export type BuiltReviewPacket =
  | { readonly kind: 'fidelity'; readonly built: Extract<PacketBuild, { ok: true }> }
  | { readonly kind: 'design'; readonly built: Extract<DesignPacketBuild, { ok: true }> }
  | { readonly kind: 'newcomer'; readonly built: Extract<NewcomerPacketBuild, { ok: true }> };

/** The unchanged-packet stop (syzygy-5dhm.31, R5 S1): before dispatching a review, check whether the latest completed verdict of the
 * same review kind already validates against the exact rebuilt packet bytes (matching SHA-256 in both the check record and the frozen
 * verdict, intact frozen bytes, valid launch form, prompt record and session statement, no newer session of the same kind, and no
 * later or unreadable waiting-session delivery naming another digest). When it stands, dispatch nothing and record
 * `'unchanged, previous verdict stands'`; any failure, mismatch or missing provenance returns `{ unchanged: false }` so a fresh review
 * dispatches. */
export async function unchangedPacketVerdict(
  opened: Extract<OpenedRun, { ok: true }>,
  subject: BuiltReviewPacket,
  deps: Pick<ReviewDeps, 'sources' | 'now'> & { readonly latestDelivery?: LatestDeliveryState },
): Promise<UnchangedPacketCheck> {
  const { run } = opened;
  const { kind, built } = subject;
  if (!SHA256_HEX.test(built.sha256)) return { unchanged: false, why: 'the built packet has no valid SHA-256 digest' };
  const latestSession = latestReviewSession(run, kind);
  if (latestSession === 0) return { unchanged: false, why: `no ${kind} review session has been handed over` };
  const checked = await latestCheckedVerdict(run, kind, (verdict, number) => {
    const problems = subject.kind === 'fidelity'
      ? validateVerdict(verdict, subject.built, authoringSessionIds(run).ids)
      : subject.kind === 'design'
        ? validateDesignVerdict(verdict, subject.built, opened.subject.pinnedRevision.commit, authoringSessionIds(run).ids)
        : validateNewcomerAnswers(verdict, subject.built, seenSessionIds(run));
    return problems.length === 0 ? undefined : `${kind} verdict ${number} does not validate against the current packet (${problems.map((problem) => problem.kind).join(', ')})`;
  }, deps);
  if (!checked.ok) return { unchanged: false, why: checked.why };
  if (checked.checkPacketSha256 !== built.sha256) {
    return { unchanged: false, why: `${kind} verdict ${checked.number}'s check record does not name the current packet digest` };
  }
  if (latestSession !== checked.session) {
    return { unchanged: false, why: `a newer ${kind} review session (${latestSession}) was handed over after verdict ${checked.number}'s session (${checked.session})` };
  }
  let round: number | null = null;
  if (deps.latestDelivery !== undefined) {
    if (deps.latestDelivery.state === 'unreadable') {
      return { unchanged: false, why: `the latest delivery record (round ${deps.latestDelivery.round}) of ${kind} session ${checked.session} cannot be read` };
    }
    if (deps.latestDelivery.state === 'recorded') {
      if (deps.latestDelivery.packetSha256 !== built.sha256) {
        return { unchanged: false, why: `the latest delivered ${kind} round (${deps.latestDelivery.round}) named another packet digest` };
      }
      round = deps.latestDelivery.round;
    }
  }
  const sessionId = declaredSessionId(checked.verdict);
  if (sessionId === null) return { unchanged: false, why: `${kind} verdict ${checked.number} declares no session identifier` };
  const previous: StandingVerdict = {
    kind,
    number: checked.number,
    file: path.join(RUN_LAYOUT.reviews, verdictFileName(kind, checked.number)),
    sha256: checked.verdictSha256,
    session: checked.session,
    round,
    packetSha256: built.sha256,
    sessionId: { value: sessionId, declaredBy: 'the review session', label: 'Inferred' },
    launchForm: checked.form === 'syzygy-launched'
      ? { value: checked.form, declaredBy: 'syzygy', label: 'Observed' }
      : { value: checked.form, declaredBy: 'operator', label: 'Inferred' },
    readiness: kind === 'newcomer' ? null : (checked.verdict['readiness'] as 'ready' | 'not-ready'),
    blocking: kind === 'newcomer' ? null : kind === 'design' ? designBlocking(checked.verdict) : derivedBlocking(checked.verdict),
    providerStatement: checked.providerStatement,
    label: 'Inferred',
  };
  return { unchanged: true, recordLine: UNCHANGED_PACKET_RECORD_LINE, previous };
}

export { LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION };
