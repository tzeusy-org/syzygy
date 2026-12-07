import * as fs from 'node:fs';
import * as path from 'node:path';
import { encodeCanonicalJson } from '@syzygy/polaris-generation-core/live';
import { isRecord, sha256 } from '@syzygy/support';
import { architectureFidelityClaims } from './architecture-map.js';
import { readBoundedFile } from './check-record-read.js';
import {
  FULL_REVIEW_CADENCE, computeClaimBlocks, computeInventoryEntries, fullReviewScope, isForcedFullRound, selectFidelityDelta,
  type ClaimBlockRecord, type FidelityPacketMode, type FidelityPacketReason, type FidelityReviewScope,
  type InventoryEntryRecord, type OpenInventoryReason, type PriorValidatedVerdict, type ReviewBlockReason,
} from './fidelity-delta.js';
import { COVERAGE_RULE, compareInventoryCoverage } from './inventory-coverage.js';
import { pillarRows } from './pillar-check.js';
import { APPLICABILITY_UNRESOLVED } from './pillar-review.js';
import { FIDELITY_PACKET_FORMAT, type PacketSpan } from './review-model.js';
import {
  assembleFidelityDeltaPacket, assembleFidelityFullPacket, fidelityCriteriaOf, scopeCriterion,
  type FidelityPacketAssemblyInput,
} from './review-packet.js';
import { standingBySubject } from './review-verdict.js';

/** Read-only replay engine for pursuit 2026-11-21b move R27 slice 2 (syzygy-5dhm.128):
 * - Replay (c): real R4 S1 coverage pre-check (`compareInventoryCoverage`) against each run's first validated fidelity verdict
 *   (recall on reviewer `unsupported` entries and noise on reviewer-accepted entries).
 * - Replay (d): real R5 S1 (unchanged-packet stop) and R5 S2 (`computeClaimBlocks`, `computeInventoryEntries`, `selectFidelityDelta`,
 *   `fullReviewScope`, `isForcedFullRound`, `filterSpansForDelta`, `assembleFidelityDeltaPacket`, `assembleFidelityFullPacket`)
 *   across multi-round stored runs (rounds saved, bytes saved, carried vs reviewed blocks).
 *
 * Strictly read-only. Only opens directories matching `^run-[0-9a-f]{32}$` (never symlinks, never `run-*.agents/` or
 * `run-*.sessions/`). Emits counts, byte totals, run/revision/round identities, and SHA-256 digests only — never observed
 * repository paths, claim text, entry identifiers, or secrets. Any missing, corrupted, or unreplayable run/round is disclosed
 * explicitly as `state: 'unknown'` with its reason (VIS-2). */

export const REPLAY_FORMAT = 'syzygy-dossier-stored-run-replays/1';
export const R27_PINNED_SIX_RUNS: readonly string[] = Object.freeze([
  'run-2ecdcab0c77e228f6ad9d3e0acfa1414',
  'run-36df95faf04a4c98eabbb32a18a4e833',
  'run-4465d22f5ce1829ca49059a5b8451bb0',
  'run-658f2f90470f73eea1dc1d90209c5ef7',
  'run-d9411d26ca55ebe0250e2e9b94dc0e32',
  'run-ffe579c77dc21d9f6dd87ca6e2bc9301',
]);

const RUN_DIR_RE = /^run-[0-9a-f]{32}$/u;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/u;
const DELIVERY_FILE_RE = /^(fidelity|design|newcomer)-session-([1-9][0-9]*)\.delivery-([1-9][0-9]*)\.json$/u;
const CANONICAL_LIMITS = Object.freeze({ maxBytes: 16 * 1024 * 1024, maxNodes: 1_000_000, maxDepth: 64 });
/** Maximum single-file read bound for replay inputs (matches `RUN_TREE_BOUNDS.log` / `CHECK_RECORD_LIMITS.maxBytes`). */
const MAX_REPLAY_FILE_BYTES = 16 * 1024 * 1024;

const DISPOSITIONS = ['unsupported', 'represented', 'justified-omission', 'unresolved', 'withheld'] as const;
type KnownDisposition = (typeof DISPOSITIONS)[number];

export interface InputDigest {
  readonly name: string;
  readonly sha256: string;
  readonly bytes: number;
}

export interface FractionMetric {
  readonly numerator: number;
  readonly denominator: number;
  readonly rate: number | null;
}

export interface DispositionCounts {
  readonly unsupported: number;
  readonly represented: number;
  readonly 'justified-omission': number;
  readonly unresolved: number;
  readonly withheld: number;
  readonly noDisposition: number;
}

export type CoverageReplayRun =
  | {
    readonly state: 'replayed';
    readonly runId: string;
    readonly pinnedRevision: string;
    readonly firstValidatedVerdict: string;
    readonly packetSha256: string;
    readonly draft: { readonly revision: number; readonly sha256: string; readonly schemaVersion: string | null };
    readonly inventory: { readonly revision: number; readonly sha256: string };
    readonly entries: number;
    readonly covered: number;
    readonly omitted: number;
    readonly listed: number;
    readonly omissionRows: number;
    readonly listedCitingNothing: number;
    readonly reviewer: DispositionCounts;
    readonly listedBy: DispositionCounts;
    readonly recall: FractionMetric;
    readonly noiseRepresented: FractionMetric;
    readonly noiseNonUnsupported: FractionMetric;
    readonly precisionUnsupported: FractionMetric;
  }
  | {
    readonly state: 'unknown';
    readonly runId: string;
    readonly why: string;
  };

export interface CoverageReplayPool {
  readonly runIds: readonly string[];
  readonly replayedRuns: number;
  readonly unknownRuns: number;
  readonly unknownRunIds: readonly string[];
  readonly entries: number;
  readonly covered: number;
  readonly omitted: number;
  readonly listed: number;
  readonly omissionRows: number;
  readonly listedCitingNothing: number;
  readonly reviewer: DispositionCounts;
  readonly listedBy: DispositionCounts;
  readonly recall: FractionMetric;
  readonly noiseRepresented: FractionMetric;
  readonly noiseNonUnsupported: FractionMetric;
  readonly precisionUnsupported: FractionMetric;
  readonly decisionRule: {
    readonly recallThreshold: 0.6;
    readonly noiseThreshold: 0.3;
    readonly recallMeetsThreshold: boolean;
    readonly noiseRepresentedUnderThreshold: boolean;
    readonly noiseNonUnsupportedUnderThreshold: boolean;
    readonly meetsDefaultStepCriteria: boolean;
  };
}

export type DeltaRoundReason = 'unchanged-packet-stop' | FidelityPacketReason;

export interface RoundByteSummary {
  readonly storedFile: number;
  readonly storedCanonical: number;
  readonly rebuiltFullFile: number;
  readonly rebuiltFullCanonical: number;
  readonly replayedFile: number;
  readonly replayedCanonical: number;
  readonly savedVsRebuiltFullFile: number;
  readonly savedVsRebuiltFullCanonical: number;
  readonly savedVsStoredFile: number;
  readonly savedVsStoredCanonical: number;
}

export type DeltaReplayRound =
  | {
    readonly state: 'replayed';
    readonly deliveryIndex: number;
    readonly session: number | null;
    readonly deliveryRound: number | null;
    readonly effectiveRound: number;
    readonly packetSha256: string;
    readonly draftRevision: number;
    readonly inventoryRevision: number;
    readonly schemaVersion: string | null;
    readonly verdictOutcome: 'validated' | 'refused-or-none';
    readonly validatedVerdictNumber: number | null;
    readonly unchangedPacketStop: boolean;
    readonly sameAsPreviousDelivery: boolean;
    readonly mode: 'stopped' | FidelityPacketMode;
    readonly reason: DeltaRoundReason;
    readonly blocks: {
      readonly total: number;
      readonly reviewed: number;
      readonly carried: number;
      readonly byReason: Readonly<Record<ReviewBlockReason, number>>;
    };
    readonly inventoryEntries: {
      readonly total: number;
      readonly open: number;
      readonly carried: number;
      readonly byReason: Readonly<Record<OpenInventoryReason, number>>;
    };
    readonly spans: {
      readonly total: number;
      readonly retained: number;
    };
    readonly previousOpenFindings: number;
    readonly bytes: RoundByteSummary;
  }
  | {
    readonly state: 'unknown';
    readonly deliveryIndex: number;
    readonly session: number | null;
    readonly deliveryRound: number | null;
    readonly packetSha256: string | null;
    readonly why: string;
  };

export interface AuxiliaryKindStopSummary {
  readonly deliveries: number;
  readonly laterDeliveries: number;
  readonly unchangedPacketStops: number;
  readonly sameAsPreviousDelivery: number;
  readonly unknownDeliveries: number;
}

export interface DeltaBytesPool {
  readonly rounds: number;
  readonly blocks: {
    readonly total: number;
    readonly reviewed: number;
    readonly carried: number;
    readonly carriedShare: FractionMetric;
  };
  readonly inventoryEntries: {
    readonly total: number;
    readonly open: number;
    readonly carried: number;
    readonly carriedShare: FractionMetric;
  };
  readonly spans: {
    readonly total: number;
    readonly retained: number;
    readonly droppedShare: FractionMetric;
  };
  readonly fileBytes: {
    readonly stored: number;
    readonly rebuiltFull: number;
    readonly replayed: number;
    readonly savedVsRebuiltFull: number;
    readonly savedVsRebuiltFullRate: FractionMetric;
    readonly savedVsStored: number;
    readonly savedVsStoredRate: FractionMetric;
  };
  readonly canonicalBytes: {
    readonly stored: number;
    readonly rebuiltFull: number;
    readonly replayed: number;
    readonly savedVsRebuiltFull: number;
    readonly savedVsRebuiltFullRate: FractionMetric;
    readonly savedVsStored: number;
    readonly savedVsStoredRate: FractionMetric;
  };
}

export type DeltaReplayRun =
  | {
    readonly state: 'replayed';
    readonly runId: string;
    readonly sequenceBasis: 'deliveries' | 'validated-verdicts';
    readonly totalDeliveries: number;
    readonly replayedDeliveries: number;
    readonly unknownDeliveries: number;
    readonly laterDeliveries: number;
    readonly unchangedPacketStops: number;
    readonly laterByReason: Readonly<Record<DeltaRoundReason, number>>;
    readonly allLaterRounds: DeltaBytesPool;
    readonly changedBlocksRoundsOnly: DeltaBytesPool;
    readonly rounds: readonly DeltaReplayRound[];
    readonly design: AuxiliaryKindStopSummary;
    readonly newcomer: AuxiliaryKindStopSummary;
  }
  | {
    readonly state: 'unknown';
    readonly runId: string;
    readonly why: string;
  };

export interface DeltaReplayPool {
  readonly runIds: readonly string[];
  readonly replayedRuns: number;
  readonly multiRoundReplayedRuns: number;
  readonly unknownRuns: number;
  readonly unknownRunIds: readonly string[];
  readonly fidelity: {
    readonly totalDeliveries: number;
    readonly replayedDeliveries: number;
    readonly unknownDeliveries: number;
    readonly laterDeliveries: number;
    readonly unchangedPacketStops: FractionMetric;
    readonly sameAsPreviousDelivery: FractionMetric;
    readonly laterByReason: Readonly<Record<DeltaRoundReason, number>>;
    readonly allLaterRounds: DeltaBytesPool;
    readonly changedBlocksRoundsOnly: DeltaBytesPool;
  };
  readonly design: AuxiliaryKindStopSummary & { readonly runsWithDeliveries: number };
  readonly newcomer: AuxiliaryKindStopSummary & { readonly runsWithDeliveries: number };
  readonly decisionRule: {
    readonly byteSavingsThreshold: 0.3;
    readonly allLaterRebuiltFullFileRate: number | null;
    readonly allLaterRebuiltFullCanonicalRate: number | null;
    readonly allLaterStoredFileRate: number | null;
    readonly allLaterStoredCanonicalRate: number | null;
    readonly changedBlocksEligibleRebuiltFullFileRate: number | null;
    readonly changedBlocksEligibleRebuiltFullCanonicalRate: number | null;
    readonly meetsDefaultThresholdOnAllLaterFileBytes: boolean;
    readonly meetsDefaultThresholdOnAllLaterCanonicalBytes: boolean;
  };
}

export interface StoredRunReplaysResult {
  readonly format: typeof REPLAY_FORMAT;
  readonly bead: 'syzygy-5dhm.128';
  readonly label: 'Observed';
  readonly coverageRule: typeof COVERAGE_RULE;
  readonly fullReviewCadence: typeof FULL_REVIEW_CADENCE;
  readonly c_r4_replay: {
    readonly pooled: CoverageReplayPool;
    readonly pinned?: CoverageReplayPool;
    readonly runs: readonly CoverageReplayRun[];
  };
  readonly d_r5_replay: {
    readonly pooled: DeltaReplayPool;
    readonly pinned?: DeltaReplayPool;
    readonly runs: readonly DeltaReplayRun[];
  };
  readonly inputs: readonly InputDigest[];
}

interface ReadTracker {
  readonly readBytes: (relativeToRoot: string) => Uint8Array | null;
  readonly listInputs: () => readonly InputDigest[];
}

/** Walk every intermediate directory component under `stateRoot` via `lstatSync` (rejecting symlinks, absolute paths, and
 * empty/`.`/`..` segments) before returning the normalized relative path and joined leaf path. */
function resolveNoSymlinkPath(stateRoot: string, relativeToRoot: string): { readonly fullPath: string; readonly normalized: string } | null {
  if (relativeToRoot === '' || path.isAbsolute(relativeToRoot)) return null;
  const segments = relativeToRoot.split(/[\\/]/u);
  if (segments.length === 0 || segments.some((seg) => seg === '' || seg === '.' || seg === '..')) return null;
  let cur = stateRoot;
  for (let i = 0; i < segments.length - 1; i++) {
    cur = path.join(cur, segments[i]!);
    try {
      const stat = fs.lstatSync(cur);
      if (!stat.isDirectory()) return null;
    } catch {
      return null;
    }
  }
  return { fullPath: path.join(cur, segments[segments.length - 1]!), normalized: segments.join('/') };
}

function createReadTracker(stateRoot: string): ReadTracker {
  const seen = new Map<string, InputDigest>();
  return {
    readBytes(relativeToRoot: string): Uint8Array | null {
      const resolved = resolveNoSymlinkPath(stateRoot, relativeToRoot);
      if (resolved === null) return null;
      try {
        const bytes = new Uint8Array(readBoundedFile(resolved.fullPath, MAX_REPLAY_FILE_BYTES, { followLink: false }));
        if (!seen.has(resolved.normalized)) {
          seen.set(resolved.normalized, { name: resolved.normalized, sha256: sha256(bytes), bytes: bytes.byteLength });
        }
        return bytes;
      } catch {
        return null;
      }
    },
    listInputs(): readonly InputDigest[] {
      return [...seen.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    },
  };
}

function decodeJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return undefined;
  }
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : Math.round((numerator / denominator) * 10000) / 10000;
}

function fraction(numerator: number, denominator: number): FractionMetric {
  return { numerator, denominator, rate: ratio(numerator, denominator) };
}

function emptyDispositions(): { -readonly [K in keyof DispositionCounts]: number } {
  return { unsupported: 0, represented: 0, 'justified-omission': 0, unresolved: 0, withheld: 0, noDisposition: 0 };
}

function isKnownDisposition(value: unknown): value is KnownDisposition {
  return typeof value === 'string' && (DISPOSITIONS as readonly string[]).includes(value);
}

function emptyReviewBlockReasons(): { -readonly [K in ReviewBlockReason]: number } {
  return { new: 0, changed: 0, 'open-finding': 0, 'full-review': 0 };
}

function emptyOpenInventoryReasons(): { -readonly [K in OpenInventoryReason]: number } {
  return {
    new: 0, changed: 0, 'open-coverage': 0, 'open-accuracy': 0,
    'open-finding': 0, 'covering-block-changed': 0, 'omission-changed': 0, 'full-review': 0,
  };
}

function emptyDeltaRoundReasons(): { -readonly [K in DeltaRoundReason]: number } {
  return {
    'unchanged-packet-stop': 0,
    'first-round': 0,
    'third-round-full': 0,
    'requested-full': 0,
    'prior-verdict-unavailable': 0,
    'inventory-changed': 0,
    'changed-blocks': 0,
  };
}

function parseSteps(bytes: Uint8Array): readonly Readonly<Record<string, unknown>>[] | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const out: Readonly<Record<string, unknown>>[] = [];
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (trimmed === '') continue;
      const parsed: unknown = JSON.parse(trimmed);
      if (!isRecord(parsed)) return null;
      out.push(parsed);
    }
    return out;
  } catch {
    return null;
  }
}

interface ParsedStoredPacket {
  readonly rawBytes: Uint8Array;
  readonly packet: Readonly<Record<string, unknown>>;
  readonly format: string;
  readonly runId: string;
  readonly pinnedRevision: string;
  readonly draftRevision: number;
  readonly draftSha256: string;
  readonly draftDoc: Readonly<Record<string, unknown>>;
  readonly draftWithheldCitationPaths: number;
  readonly draftWithheldDiagramUnits: number;
  readonly inventoryRevision: number;
  readonly inventorySha256: string;
  readonly inventoryDoc: Readonly<Record<string, unknown>>;
  readonly inventoryWithheldCitationPaths: number;
  readonly inventoryCoverage?: Readonly<Record<string, unknown>>;
  readonly spans: readonly PacketSpan[];
  readonly modelClaimIds?: readonly unknown[];
  readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
  readonly criteria: readonly string[];
}

function parseStoredFidelityPacket(rawBytes: Uint8Array, expectedSha256: string): { readonly ok: true; readonly value: ParsedStoredPacket } | { readonly ok: false; readonly why: string } {
  if (sha256(rawBytes) !== expectedSha256) {
    return { ok: false, why: 'stored fidelity packet digest does not match its packetSha256' };
  }
  const packet = decodeJson(rawBytes);
  if (!isRecord(packet)) return { ok: false, why: 'stored fidelity packet is not a JSON object' };
  const format = typeof packet['format'] === 'string' ? packet['format'] : null;
  if (format !== FIDELITY_PACKET_FORMAT) {
    return { ok: false, why: `stored fidelity packet format is ${format ?? 'missing'} (expected ${FIDELITY_PACKET_FORMAT} carrying full draft and inventory)` };
  }
  const runId = typeof packet['runId'] === 'string' ? packet['runId'] : null;
  const pinnedRevision = typeof packet['pinnedRevision'] === 'string' ? packet['pinnedRevision'] : null;
  const draft = isRecord(packet['draft']) ? packet['draft'] : null;
  const inventory = isRecord(packet['inventory']) ? packet['inventory'] : null;
  const policy = isRecord(packet['screeningPolicy']) ? packet['screeningPolicy'] : null;
  if (runId === null || pinnedRevision === null || draft === null || inventory === null || policy === null) {
    return { ok: false, why: 'stored fidelity packet is missing runId, pinnedRevision, draft, inventory, or screeningPolicy' };
  }
  const draftDoc = isRecord(draft['document']) ? draft['document'] : null;
  const inventoryDoc = isRecord(inventory['document']) ? inventory['document'] : null;
  const draftRevision = draft['revision'];
  const draftSha256 = draft['sha256'];
  const inventoryRevision = inventory['revision'];
  const inventorySha256 = inventory['sha256'];
  const policyId = policy['policyId'];
  const policyVersion = policy['policyVersion'];
  const policySha256 = policy['sha256'];
  if (
    draftDoc === null || inventoryDoc === null
    || typeof draftRevision !== 'number' || !Number.isSafeInteger(draftRevision)
    || typeof draftSha256 !== 'string'
    || typeof inventoryRevision !== 'number' || !Number.isSafeInteger(inventoryRevision)
    || typeof inventorySha256 !== 'string'
    || typeof policyId !== 'string' || typeof policyVersion !== 'string' || typeof policySha256 !== 'string'
    || !Array.isArray(packet['spans'])
  ) {
    return { ok: false, why: 'stored fidelity packet has malformed draft, inventory, spans, or screeningPolicy fields' };
  }
  const rawCriteria = Array.isArray(packet['criteria']) && packet['criteria'].every((c): c is string => typeof c === 'string')
    ? packet['criteria']
    : fidelityCriteriaOf(runId, draftDoc);
  // Post-R5 full packets embed `reviewScope` and append `scopeCriterion(reviewScope)` to `criteria`; strip that trailing
  // sentence here so re-assembly via `assembleFidelityFullPacket` / `assembleFidelityDeltaPacket` never double-appends it.
  let criteria = rawCriteria;
  if (Object.hasOwn(packet, 'reviewScope') && isRecord(packet['reviewScope']) && rawCriteria.length > 0) {
    const existingExtra = scopeCriterion(packet['reviewScope'] as unknown as FidelityReviewScope);
    if (existingExtra !== null && rawCriteria[rawCriteria.length - 1] === existingExtra) {
      criteria = rawCriteria.slice(0, -1);
    }
  }
  return {
    ok: true,
    value: {
      rawBytes,
      packet,
      format,
      runId,
      pinnedRevision,
      draftRevision,
      draftSha256,
      draftDoc,
      draftWithheldCitationPaths: typeof draft['withheldCitationPaths'] === 'number' ? draft['withheldCitationPaths'] : 0,
      draftWithheldDiagramUnits: typeof draft['withheldDiagramUnits'] === 'number' ? draft['withheldDiagramUnits'] : 0,
      inventoryRevision,
      inventorySha256,
      inventoryDoc,
      inventoryWithheldCitationPaths: typeof inventory['withheldCitationPaths'] === 'number' ? inventory['withheldCitationPaths'] : 0,
      ...(isRecord(inventory['coverage']) ? { inventoryCoverage: inventory['coverage'] } : {}),
      spans: packet['spans'] as readonly PacketSpan[],
      ...(Array.isArray(packet['modelClaims']) ? { modelClaimIds: packet['modelClaims'] } : {}),
      screeningPolicy: { policyId, policyVersion, sha256: policySha256 },
      criteria,
    },
  };
}

interface PreparedStoredSubject {
  readonly claimBlocks: readonly ClaimBlockRecord[];
  readonly inventoryEntries: readonly InventoryEntryRecord[];
}

/** Compute canonical claim-block and inventory-entry digests from a stored screened fidelity packet using the real `fidelity-delta.ts`
 * functions (`computeClaimBlocks` and `computeInventoryEntries`). */
function prepareStoredSubject(parsed: ParsedStoredPacket): PreparedStoredSubject {
  const standing = standingBySubject(parsed.spans);
  const modelClaimIdSet = parsed.modelClaimIds === undefined
    ? null
    : new Set(parsed.modelClaimIds.filter((id): id is string => typeof id === 'string'));
  const modelClaims = modelClaimIdSet === null
    ? undefined
    : architectureFidelityClaims(parsed.draftDoc).filter((claim) => typeof claim['id'] === 'string' && modelClaimIdSet.has(claim['id']));
  const withheldModelLabels = new Set(
    (modelClaims ?? []).flatMap((claim) => (claim['label'] === 'Withheld item' && typeof claim['id'] === 'string' ? [claim['id']] : [])),
  );
  const withheldPillarBlocks = new Set<string>();
  for (const { value } of pillarRows(parsed.draftDoc)) {
    const na = value['notApplicable'];
    if (!isRecord(na)) continue;
    const id = typeof na['id'] === 'string' ? na['id'] : null;
    const citations = Array.isArray(na['citations']) ? na['citations'] : [];
    if (id !== null && citations.length === 0 && na['text'] === APPLICABILITY_UNRESOLVED) {
      withheldPillarBlocks.add(id);
    }
  }
  const claimBlocks = computeClaimBlocks({
    draftDoc: parsed.draftDoc,
    ...(modelClaims === undefined ? {} : { modelClaims }),
    spans: parsed.spans,
    pinnedRevision: parsed.pinnedRevision,
    screeningPolicySha256: parsed.screeningPolicy.sha256,
    draftStanding: standing.draft,
    ...(withheldPillarBlocks.size === 0 ? {} : { withheldPillarBlocks }),
    ...(withheldModelLabels.size === 0 ? {} : { withheldModelLabels }),
  });
  const inventoryEntries = computeInventoryEntries({
    inventoryDoc: parsed.inventoryDoc,
    draftDoc: parsed.draftDoc,
    spans: parsed.spans,
    pinnedRevision: parsed.pinnedRevision,
    screeningPolicySha256: parsed.screeningPolicy.sha256,
    inventoryStanding: standing.inventory,
  });
  return { claimBlocks, inventoryEntries };
}

function replayCoverageForRun(runId: string, tracker: ReadTracker): CoverageReplayRun {
  const stepsBytes = tracker.readBytes(path.join(runId, 'steps.jsonl'));
  if (stepsBytes === null) return { state: 'unknown', runId, why: 'steps.jsonl is absent or unreadable' };
  const steps = parseSteps(stepsBytes);
  if (steps === null) return { state: 'unknown', runId, why: 'steps.jsonl could not be parsed as JSON lines' };

  const validatedNumbers = steps
    .filter((s) => s['step'] === 'review-check' && s['kind'] === 'fidelity' && s['outcome'] === 'validated' && typeof s['number'] === 'number' && Number.isSafeInteger(s['number']) && s['number'] >= 0)
    .map((s) => s['number'] as number);
  if (validatedNumbers.length === 0) return { state: 'unknown', runId, why: 'no validated fidelity verdict recorded in steps.jsonl' };

  const firstNumber = Math.min(...validatedNumbers);
  const verdictName = `fidelity-verdict-${firstNumber}.json`;
  const verdictBytes = tracker.readBytes(path.join(runId, 'reviews', verdictName));
  if (verdictBytes === null) return { state: 'unknown', runId, why: `first validated verdict reviews/${verdictName} is absent or unreadable` };
  const verdict = decodeJson(verdictBytes);
  if (!isRecord(verdict)) return { state: 'unknown', runId, why: `reviews/${verdictName} is not a JSON object` };
  const packetSha256 = verdict['packetSha256'];
  if (typeof packetSha256 !== 'string' || !SHA256_HEX_RE.test(packetSha256)) {
    return { state: 'unknown', runId, why: `reviews/${verdictName} does not carry a valid packetSha256` };
  }
  const verdictSha256 = sha256(verdictBytes);
  const checkBytes = tracker.readBytes(path.join(runId, 'reviews', 'checks', verdictName));
  if (checkBytes !== null) {
    const check = decodeJson(checkBytes);
    if (!isRecord(check) || check['outcome'] !== 'validated') {
      return { state: 'unknown', runId, why: `reviews/checks/${verdictName} is malformed or does not confirm validated outcome` };
    }
    if (isRecord(check['verdict']) && typeof check['verdict']['sha256'] === 'string' && check['verdict']['sha256'] !== verdictSha256) {
      return { state: 'unknown', runId, why: `reviews/${verdictName} digest does not match reviews/checks/${verdictName}` };
    }
    if (isRecord(check['packet']) && typeof check['packet']['sha256'] === 'string' && check['packet']['sha256'] !== packetSha256) {
      return { state: 'unknown', runId, why: `reviews/${verdictName} packetSha256 does not match reviews/checks/${verdictName}` };
    }
  }
  if (!Array.isArray(verdict['inventoryCoverage'])) {
    return { state: 'unknown', runId, why: `reviews/${verdictName} has no inventoryCoverage array` };
  }

  const packetBytes = tracker.readBytes(path.join(runId, 'reviews', `fidelity-packet-${packetSha256}`, 'packet.json'));
  if (packetBytes === null) return { state: 'unknown', runId, why: `fidelity packet for ${packetSha256.slice(0, 12)} is absent or unreadable` };
  const parsed = parseStoredFidelityPacket(packetBytes, packetSha256);
  if (!parsed.ok) return { state: 'unknown', runId, why: parsed.why };

  const { draftDoc, inventoryDoc } = parsed.value;
  if (!Array.isArray(inventoryDoc['entries'])) {
    return { state: 'unknown', runId, why: 'packet inventory.document has no entries array' };
  }

  // Real shipped R4 S1 rule (`compareInventoryCoverage` from packages/polaris-dossier/src/inventory-coverage.ts).
  // No path is printed or persisted in the replay record; passing `() => false` keeps secret-detector paths counted identically.
  const compared = compareInventoryCoverage(draftDoc, inventoryDoc, () => false);
  const inventoryEntryIds = new Set(
    inventoryDoc['entries'].filter(isRecord).flatMap((entry) => (typeof entry['id'] === 'string' ? [entry['id']] : [])),
  );
  const dispositionOf = new Map<string, KnownDisposition>();
  for (const row of verdict['inventoryCoverage']) {
    if (!isRecord(row)) continue;
    const entryId = row['entryId'];
    const disposition = row['disposition'];
    if (typeof entryId === 'string' && isKnownDisposition(disposition)) {
      dispositionOf.set(entryId, disposition);
    }
  }

  const reviewer = emptyDispositions();
  for (const entryId of inventoryEntryIds) {
    const disp = dispositionOf.get(entryId);
    if (disp === undefined) reviewer.noDisposition += 1;
    else reviewer[disp] += 1;
  }

  const listedBy = emptyDispositions();
  let listedCitingNothing = 0;
  for (const uncovered of compared.uncovered) {
    const disp = uncovered.entryId === null ? undefined : dispositionOf.get(uncovered.entryId);
    if (disp === undefined) listedBy.noDisposition += 1;
    else listedBy[disp] += 1;
    if (uncovered.paths.length === 0 && uncovered.unnamedPaths === 0) listedCitingNothing += 1;
  }

  const listed = compared.counts.uncovered;
  return {
    state: 'replayed',
    runId,
    pinnedRevision: parsed.value.pinnedRevision,
    firstValidatedVerdict: verdictName,
    packetSha256,
    draft: {
      revision: parsed.value.draftRevision,
      sha256: parsed.value.draftSha256,
      schemaVersion: typeof draftDoc['schemaVersion'] === 'string' ? draftDoc['schemaVersion'] : null,
    },
    inventory: {
      revision: parsed.value.inventoryRevision,
      sha256: parsed.value.inventorySha256,
    },
    entries: compared.counts.entries,
    covered: compared.counts.covered,
    omitted: compared.counts.omitted,
    listed,
    omissionRows: compared.omissions.rows,
    listedCitingNothing,
    reviewer,
    listedBy,
    recall: fraction(listedBy.unsupported, reviewer.unsupported),
    noiseRepresented: fraction(listedBy.represented, listed),
    noiseNonUnsupported: fraction(listed - listedBy.unsupported, listed),
    precisionUnsupported: fraction(listedBy.unsupported, listed),
  };
}

function poolCoverageRuns(runs: readonly CoverageReplayRun[]): CoverageReplayPool {
  const replayed = runs.filter((r): r is Extract<CoverageReplayRun, { state: 'replayed' }> => r.state === 'replayed');
  const unknown = runs.filter((r): r is Extract<CoverageReplayRun, { state: 'unknown' }> => r.state === 'unknown');
  const reviewer = emptyDispositions();
  const listedBy = emptyDispositions();
  let entries = 0, covered = 0, omitted = 0, listed = 0, omissionRows = 0, listedCitingNothing = 0;
  for (const r of replayed) {
    entries += r.entries;
    covered += r.covered;
    omitted += r.omitted;
    listed += r.listed;
    omissionRows += r.omissionRows;
    listedCitingNothing += r.listedCitingNothing;
    for (const key of [...DISPOSITIONS, 'noDisposition'] as const) {
      reviewer[key] += r.reviewer[key];
      listedBy[key] += r.listedBy[key];
    }
  }
  const recall = fraction(listedBy.unsupported, reviewer.unsupported);
  const noiseRepresented = fraction(listedBy.represented, listed);
  const noiseNonUnsupported = fraction(listed - listedBy.unsupported, listed);
  const precisionUnsupported = fraction(listedBy.unsupported, listed);
  const recallMeetsThreshold = recall.rate !== null && recall.rate >= 0.6;
  const noiseRepresentedUnderThreshold = noiseRepresented.rate !== null && noiseRepresented.rate < 0.3;
  const noiseNonUnsupportedUnderThreshold = noiseNonUnsupported.rate !== null && noiseNonUnsupported.rate < 0.3;
  return {
    runIds: runs.map((r) => r.runId),
    replayedRuns: replayed.length,
    unknownRuns: unknown.length,
    unknownRunIds: unknown.map((r) => r.runId),
    entries,
    covered,
    omitted,
    listed,
    omissionRows,
    listedCitingNothing,
    reviewer,
    listedBy,
    recall,
    noiseRepresented,
    noiseNonUnsupported,
    precisionUnsupported,
    decisionRule: {
      recallThreshold: 0.6,
      noiseThreshold: 0.3,
      recallMeetsThreshold,
      noiseRepresentedUnderThreshold,
      noiseNonUnsupportedUnderThreshold,
      meetsDefaultStepCriteria: recallMeetsThreshold && noiseRepresentedUnderThreshold,
    },
  };
}

interface DeliveryDescriptor {
  readonly kind: 'fidelity' | 'design' | 'newcomer';
  readonly session: number;
  readonly round: number;
  readonly file: string;
}

function parseIsoMs(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function listDeliveries(stateRoot: string, runId: string): readonly DeliveryDescriptor[] {
  const runDir = path.join(stateRoot, runId);
  const revDir = path.join(runDir, 'reviews');
  let names: string[];
  try {
    if (!fs.lstatSync(runDir).isDirectory()) return [];
    if (!fs.lstatSync(revDir).isDirectory()) return [];
    names = fs.readdirSync(revDir);
  } catch {
    return [];
  }
  const out: DeliveryDescriptor[] = [];
  for (const name of names) {
    const match = DELIVERY_FILE_RE.exec(name);
    if (match === null) continue;
    out.push({
      kind: match[1] as 'fidelity' | 'design' | 'newcomer',
      session: Number(match[2]),
      round: Number(match[3]),
      file: name,
    });
  }
  return out.sort((a, b) => (a.kind !== b.kind ? (a.kind < b.kind ? -1 : 1) : a.session - b.session || a.round - b.round));
}

interface StoredValidatedVerdict {
  readonly number: number;
  readonly verdictSha256: string;
  readonly packetSha256: string;
  readonly sessionNumber: number | null;
  readonly verdict: Readonly<Record<string, unknown>>;
}

interface StoredCheckedVerdict {
  readonly number: number;
  readonly outcome: 'validated' | 'refused';
  readonly stepIndex: number;
  readonly checkedAtMs: number | null;
  readonly sessionNumber: number | null;
  readonly packetSha256: string | null;
  readonly validated: StoredValidatedVerdict | null;
}

function loadCheckedVerdicts(
  runId: string,
  kind: 'fidelity' | 'design' | 'newcomer',
  steps: readonly Readonly<Record<string, unknown>>[],
  tracker: ReadTracker,
): readonly StoredCheckedVerdict[] {
  const byNumber = new Map<number, { readonly outcome: 'validated' | 'refused'; readonly stepIndex: number; readonly stepAtMs: number | null }>();
  steps.forEach((s, stepIndex) => {
    if (s['step'] !== 'review-check' || s['kind'] !== kind) return;
    const outcome = s['outcome'];
    if (outcome !== 'validated' && outcome !== 'refused') return;
    const num = s['number'];
    if (typeof num !== 'number' || !Number.isSafeInteger(num) || num < 0) return;
    byNumber.set(num, { outcome, stepIndex, stepAtMs: parseIsoMs(s['at']) });
  });
  const numbers = [...byNumber.keys()].sort((a, b) => a - b);
  const out: StoredCheckedVerdict[] = [];
  for (const number of numbers) {
    const meta = byNumber.get(number)!;
    const checkBytes = tracker.readBytes(path.join(runId, 'reviews', 'checks', `${kind}-verdict-${number}.json`));
    const check = checkBytes === null ? undefined : decodeJson(checkBytes);
    const checkRecord = isRecord(check) ? check : null;
    const checkedAtMs = parseIsoMs(checkRecord?.['checkedAt']) ?? meta.stepAtMs;
    const sessionObj = isRecord(checkRecord?.['session']) ? checkRecord['session'] : null;
    const sessionRaw = sessionObj?.['number'];
    const sessionNumber = typeof sessionRaw === 'number' && Number.isSafeInteger(sessionRaw) && sessionRaw >= 1 ? sessionRaw : null;
    const checkPacketRaw = isRecord(checkRecord?.['packet']) ? checkRecord['packet']['sha256'] : undefined;
    const checkPacketSha = typeof checkPacketRaw === 'string' && SHA256_HEX_RE.test(checkPacketRaw) ? checkPacketRaw : null;

    if (meta.outcome === 'refused') {
      out.push({
        number,
        outcome: 'refused',
        stepIndex: meta.stepIndex,
        checkedAtMs,
        sessionNumber,
        packetSha256: checkPacketSha,
        validated: null,
      });
      continue;
    }

    const verdictBytes = tracker.readBytes(path.join(runId, 'reviews', `${kind}-verdict-${number}.json`));
    if (verdictBytes === null) continue;
    const verdict = decodeJson(verdictBytes);
    if (!isRecord(verdict)) continue;
    const packetSha256 = verdict['packetSha256'];
    if (typeof packetSha256 !== 'string' || !SHA256_HEX_RE.test(packetSha256)) continue;
    const verdictSha256 = sha256(verdictBytes);
    // Cross-check against reviews/checks/<kind>-verdict-<n>.json when present (fail closed on digest tampering).
    if (checkRecord !== null) {
      if (checkRecord['outcome'] !== 'validated') continue;
      if (isRecord(checkRecord['verdict']) && typeof checkRecord['verdict']['sha256'] === 'string' && checkRecord['verdict']['sha256'] !== verdictSha256) {
        continue;
      }
      if (checkPacketSha !== null && checkPacketSha !== packetSha256) {
        continue;
      }
    }
    const validated: StoredValidatedVerdict = { number, verdictSha256, packetSha256, sessionNumber, verdict };
    out.push({
      number,
      outcome: 'validated',
      stepIndex: meta.stepIndex,
      checkedAtMs,
      sessionNumber,
      packetSha256,
      validated,
    });
  }
  return out;
}

interface DeliveryQueueItem {
  readonly session: number | null;
  readonly deliveryRound: number | null;
  readonly packetSha256: string | null;
  readonly deliveredAtMs: number | null;
  readonly stepIndex: number | null;
  readonly why?: string;
}

interface DeliveryVerdictBinding {
  /** Latest validated verdict produced for this delivery (feeds R5 S2 `history`). */
  readonly latestValidated: StoredValidatedVerdict | null;
  /** Standing validated verdict at the end of this delivery (null if refused or superseded by a later refusal; feeds R5 S1). */
  readonly standingVerdict: StoredValidatedVerdict | null;
}

function findDeliveryStepIndices(
  kind: 'fidelity' | 'design' | 'newcomer',
  steps: readonly Readonly<Record<string, unknown>>[],
): ReadonlyMap<string, number> {
  const map = new Map<string, number>();
  steps.forEach((s, idx) => {
    if (s['step'] !== 'session-prompt' || s['kind'] !== kind || s['outcome'] !== 'delivered') return;
    const session = s['session'];
    const round = s['round'];
    if (typeof session !== 'number' || typeof round !== 'number') return;
    const key = `${session}/${round}`;
    if (!map.has(key)) map.set(key, idx);
  });
  return map;
}

/** Chronologically bind checked verdicts to deliveries without ever looking ahead into a later delivery's verdicts.
 * Uses `steps.jsonl` delivery-to-check ordering when present, then ISO timestamps (`deliveredAt` / `checkedAt`), and finally
 * monotonic consumption that halts on a refusal whenever a subsequent retry delivery carries the same packet digest. */
function bindVerdictsToDeliveries(
  queue: readonly DeliveryQueueItem[],
  checkedVerdicts: readonly StoredCheckedVerdict[],
): readonly DeliveryVerdictBinding[] {
  const consumed = new Set<number>();
  const bindings: DeliveryVerdictBinding[] = [];
  const sessionMatches = (itemSession: number | null, verdictSession: number | null): boolean =>
    itemSession === null || verdictSession === null || itemSession === verdictSession;

  for (let idx = 0; idx < queue.length; idx++) {
    const item = queue[idx]!;
    if (item.packetSha256 === null) {
      bindings.push({ latestValidated: null, standingVerdict: null });
      continue;
    }
    const window: StoredCheckedVerdict[] = [];

    if (item.stepIndex !== null) {
      let nextStepIndex: number | null = null;
      for (let j = idx + 1; j < queue.length; j++) {
        if (queue[j]!.stepIndex !== null) { nextStepIndex = queue[j]!.stepIndex; break; }
      }
      for (const v of checkedVerdicts) {
        if (consumed.has(v.number)) continue;
        if (v.stepIndex <= item.stepIndex) continue;
        if (nextStepIndex !== null && v.stepIndex >= nextStepIndex) continue;
        if (!sessionMatches(item.session, v.sessionNumber)) continue;
        consumed.add(v.number);
        window.push(v);
      }
    } else if (item.deliveredAtMs !== null && checkedVerdicts.some((v) => !consumed.has(v.number) && v.checkedAtMs !== null)) {
      let nextDeliveredAtMs: number | null = null;
      for (let j = idx + 1; j < queue.length; j++) {
        if (queue[j]!.deliveredAtMs !== null) { nextDeliveredAtMs = queue[j]!.deliveredAtMs; break; }
      }
      for (const v of checkedVerdicts) {
        if (consumed.has(v.number)) continue;
        if (v.checkedAtMs === null || v.checkedAtMs < item.deliveredAtMs) continue;
        if (nextDeliveredAtMs !== null && v.checkedAtMs >= nextDeliveredAtMs) continue;
        if (!sessionMatches(item.session, v.sessionNumber)) continue;
        consumed.add(v.number);
        window.push(v);
      }
    } else {
      const next = queue[idx + 1];
      const nextIsSamePacketRetry = next !== undefined
        && next.packetSha256 === item.packetSha256
        && sessionMatches(item.session, next.session);
      for (const v of checkedVerdicts) {
        if (consumed.has(v.number)) continue;
        if (!sessionMatches(item.session, v.sessionNumber)) continue;
        if (v.packetSha256 !== null && v.packetSha256 !== item.packetSha256) break;
        consumed.add(v.number);
        window.push(v);
        if (v.outcome === 'validated') break;
        if (v.outcome === 'refused' && nextIsSamePacketRetry) break;
      }
    }

    const matchingValidated = window.filter((v) => v.validated !== null && v.packetSha256 === item.packetSha256);
    const latestValidated = matchingValidated.length === 0 ? null : matchingValidated[matchingValidated.length - 1]!.validated;
    const lastChecked = window.length === 0 ? null : window[window.length - 1]!;
    const standingVerdict = lastChecked !== null && lastChecked.validated !== null && lastChecked.packetSha256 === item.packetSha256
      ? lastChecked.validated
      : null;
    bindings.push({ latestValidated, standingVerdict });
  }
  return bindings;
}

function summarizeAuxiliaryDeliveries(
  runId: string,
  kind: 'design' | 'newcomer',
  deliveries: readonly DeliveryDescriptor[],
  checkedVerdicts: readonly StoredCheckedVerdict[],
  steps: readonly Readonly<Record<string, unknown>>[],
  tracker: ReadTracker,
): AuxiliaryKindStopSummary {
  const stepBySessionRound = findDeliveryStepIndices(kind, steps);
  const queue: DeliveryQueueItem[] = deliveries.map((del) => {
    const raw = tracker.readBytes(path.join(runId, 'reviews', del.file));
    const parsed = raw === null ? undefined : decodeJson(raw);
    const psha = isRecord(parsed) && typeof parsed['packetSha256'] === 'string' && SHA256_HEX_RE.test(parsed['packetSha256'])
      ? parsed['packetSha256']
      : null;
    return {
      session: del.session,
      deliveryRound: del.round,
      packetSha256: psha,
      deliveredAtMs: isRecord(parsed) ? parseIsoMs(parsed['deliveredAt']) : null,
      stepIndex: stepBySessionRound.get(`${del.session}/${del.round}`) ?? null,
    };
  });
  const bindings = bindVerdictsToDeliveries(queue, checkedVerdicts);

  let laterDeliveries = 0;
  let unchangedPacketStops = 0;
  let sameAsPreviousDelivery = 0;
  let unknownDeliveries = 0;
  let prevDeliveryPacket: string | null = null;
  let prevDeliverySession: number | null = null;
  let latestStanding: StoredValidatedVerdict | null = null;
  queue.forEach((item, idx) => {
    const psha = item.packetSha256;
    if (psha === null) {
      unknownDeliveries += 1;
      prevDeliveryPacket = null;
      prevDeliverySession = null;
      latestStanding = null;
      return;
    }
    let stopped = false;
    if (idx > 0) {
      laterDeliveries += 1;
      const samePacket = psha === prevDeliveryPacket;
      if (samePacket) sameAsPreviousDelivery += 1;
      const sameSession = item.session === prevDeliverySession
        && (latestStanding === null || latestStanding.sessionNumber === null || item.session === null || latestStanding.sessionNumber === item.session);
      if (samePacket && sameSession && latestStanding !== null && latestStanding.packetSha256 === psha) {
        unchangedPacketStops += 1;
        stopped = true;
      }
    }
    prevDeliveryPacket = psha;
    prevDeliverySession = item.session;
    if (!stopped) {
      latestStanding = bindings[idx]!.standingVerdict;
    }
  });
  return { deliveries: deliveries.length, laterDeliveries, unchangedPacketStops, sameAsPreviousDelivery, unknownDeliveries };
}

function summarizeDeltaBytesPool(rounds: readonly Extract<DeltaReplayRound, { state: 'replayed' }>[]): DeltaBytesPool {
  let totalBlocks = 0, reviewedBlocks = 0, carriedBlocks = 0;
  let totalEntries = 0, openEntries = 0, carriedEntries = 0;
  let totalSpans = 0, retainedSpans = 0;
  let storedFile = 0, rebuiltFullFile = 0, replayedFile = 0, savedVsRebuiltFullFile = 0, savedVsStoredFile = 0;
  let storedCanonical = 0, rebuiltFullCanonical = 0, replayedCanonical = 0, savedVsRebuiltFullCanonical = 0, savedVsStoredCanonical = 0;
  for (const r of rounds) {
    totalBlocks += r.blocks.total;
    reviewedBlocks += r.blocks.reviewed;
    carriedBlocks += r.blocks.carried;
    totalEntries += r.inventoryEntries.total;
    openEntries += r.inventoryEntries.open;
    carriedEntries += r.inventoryEntries.carried;
    totalSpans += r.spans.total;
    retainedSpans += r.spans.retained;
    storedFile += r.bytes.storedFile;
    rebuiltFullFile += r.bytes.rebuiltFullFile;
    replayedFile += r.bytes.replayedFile;
    savedVsRebuiltFullFile += r.bytes.savedVsRebuiltFullFile;
    savedVsStoredFile += r.bytes.savedVsStoredFile;
    storedCanonical += r.bytes.storedCanonical;
    rebuiltFullCanonical += r.bytes.rebuiltFullCanonical;
    replayedCanonical += r.bytes.replayedCanonical;
    savedVsRebuiltFullCanonical += r.bytes.savedVsRebuiltFullCanonical;
    savedVsStoredCanonical += r.bytes.savedVsStoredCanonical;
  }
  return {
    rounds: rounds.length,
    blocks: {
      total: totalBlocks,
      reviewed: reviewedBlocks,
      carried: carriedBlocks,
      carriedShare: fraction(carriedBlocks, totalBlocks),
    },
    inventoryEntries: {
      total: totalEntries,
      open: openEntries,
      carried: carriedEntries,
      carriedShare: fraction(carriedEntries, totalEntries),
    },
    spans: {
      total: totalSpans,
      retained: retainedSpans,
      droppedShare: fraction(totalSpans - retainedSpans, totalSpans),
    },
    fileBytes: {
      stored: storedFile,
      rebuiltFull: rebuiltFullFile,
      replayed: replayedFile,
      savedVsRebuiltFull: savedVsRebuiltFullFile,
      savedVsRebuiltFullRate: fraction(savedVsRebuiltFullFile, rebuiltFullFile),
      savedVsStored: savedVsStoredFile,
      savedVsStoredRate: fraction(savedVsStoredFile, storedFile),
    },
    canonicalBytes: {
      stored: storedCanonical,
      rebuiltFull: rebuiltFullCanonical,
      replayed: replayedCanonical,
      savedVsRebuiltFull: savedVsRebuiltFullCanonical,
      savedVsRebuiltFullRate: fraction(savedVsRebuiltFullCanonical, rebuiltFullCanonical),
      savedVsStored: savedVsStoredCanonical,
      savedVsStoredRate: fraction(savedVsStoredCanonical, storedCanonical),
    },
  };
}

function replayDeltaForRun(stateRoot: string, runId: string, tracker: ReadTracker): DeltaReplayRun {
  const stepsBytes = tracker.readBytes(path.join(runId, 'steps.jsonl'));
  if (stepsBytes === null) return { state: 'unknown', runId, why: 'steps.jsonl is absent or unreadable' };
  const steps = parseSteps(stepsBytes);
  if (steps === null) return { state: 'unknown', runId, why: 'steps.jsonl could not be parsed as JSON lines' };

  const allDeliveries = listDeliveries(stateRoot, runId);
  const fidelityDeliveries = allDeliveries.filter((d) => d.kind === 'fidelity');
  const designDeliveries = allDeliveries.filter((d) => d.kind === 'design');
  const newcomerDeliveries = allDeliveries.filter((d) => d.kind === 'newcomer');

  const checkedFidelity = loadCheckedVerdicts(runId, 'fidelity', steps, tracker);
  const checkedDesign = loadCheckedVerdicts(runId, 'design', steps, tracker);
  const checkedNewcomer = loadCheckedVerdicts(runId, 'newcomer', steps, tracker);
  const validatedFidelity = checkedFidelity.flatMap((v) => (v.validated === null ? [] : [v.validated]));

  const designSummary = summarizeAuxiliaryDeliveries(runId, 'design', designDeliveries, checkedDesign, steps, tracker);
  const newcomerSummary = summarizeAuxiliaryDeliveries(runId, 'newcomer', newcomerDeliveries, checkedNewcomer, steps, tracker);

  if (fidelityDeliveries.length === 0 && validatedFidelity.length === 0) {
    return { state: 'unknown', runId, why: 'no fidelity deliveries or validated fidelity verdicts recorded' };
  }

  // Build chronological delivery queue: delivery records when present, else validated verdicts in verdict-number order.
  const sequenceBasis: 'deliveries' | 'validated-verdicts' = fidelityDeliveries.length > 0 ? 'deliveries' : 'validated-verdicts';
  const stepBySessionRound = findDeliveryStepIndices('fidelity', steps);
  const queue: DeliveryQueueItem[] = [];
  if (sequenceBasis === 'deliveries') {
    for (const del of fidelityDeliveries) {
      const raw = tracker.readBytes(path.join(runId, 'reviews', del.file));
      const parsed = raw === null ? undefined : decodeJson(raw);
      const psha = isRecord(parsed) && typeof parsed['packetSha256'] === 'string' && SHA256_HEX_RE.test(parsed['packetSha256'])
        ? parsed['packetSha256']
        : null;
      queue.push({
        session: del.session,
        deliveryRound: del.round,
        packetSha256: psha,
        deliveredAtMs: isRecord(parsed) ? parseIsoMs(parsed['deliveredAt']) : null,
        stepIndex: stepBySessionRound.get(`${del.session}/${del.round}`) ?? null,
        ...(psha === null ? { why: `delivery record reviews/${del.file} is unreadable or missing packetSha256` } : {}),
      });
    }
  } else {
    for (const v of validatedFidelity) {
      queue.push({ session: v.sessionNumber, deliveryRound: null, packetSha256: v.packetSha256, deliveredAtMs: null, stepIndex: null });
    }
  }

  // Chronologically bind checked verdicts to each delivery (never looking ahead past a subsequent delivery).
  const verdictBindings = bindVerdictsToDeliveries(queue, checkedFidelity);

  const rounds: DeltaReplayRound[] = [];
  const pairOrder: string[] = [];
  const historyByPair = new Map<string, PriorValidatedVerdict>();
  const subjectByPair = new Map<string, PreparedStoredSubject>();
  let prevDeliveryPacketSha256: string | null = null;
  let prevDeliverySession: number | null = null;
  let latestStandingVerdict: StoredValidatedVerdict | null = null;
  let priorCorrupted = false;

  for (let idx = 0; idx < queue.length; idx++) {
    const item = queue[idx]!;
    const binding = verdictBindings[idx]!;
    const deliveryIndex = idx + 1;
    if (item.packetSha256 === null) {
      rounds.push({
        state: 'unknown',
        deliveryIndex,
        session: item.session,
        deliveryRound: item.deliveryRound,
        packetSha256: null,
        why: item.why ?? 'missing packetSha256',
      });
      prevDeliveryPacketSha256 = null;
      prevDeliverySession = null;
      latestStandingVerdict = null;
      continue;
    }
    const packetSha256 = item.packetSha256;
    const rawPacketBytes = tracker.readBytes(path.join(runId, 'reviews', `fidelity-packet-${packetSha256}`, 'packet.json'));
    if (rawPacketBytes === null) {
      rounds.push({
        state: 'unknown',
        deliveryIndex,
        session: item.session,
        deliveryRound: item.deliveryRound,
        packetSha256,
        why: `fidelity packet for ${packetSha256.slice(0, 12)} is absent or unreadable`,
      });
      if (binding.latestValidated !== null) priorCorrupted = true;
      prevDeliveryPacketSha256 = packetSha256;
      prevDeliverySession = item.session;
      latestStandingVerdict = null;
      continue;
    }
    const parsedPacket = parseStoredFidelityPacket(rawPacketBytes, packetSha256);
    if (!parsedPacket.ok) {
      rounds.push({
        state: 'unknown',
        deliveryIndex,
        session: item.session,
        deliveryRound: item.deliveryRound,
        packetSha256,
        why: parsedPacket.why,
      });
      if (binding.latestValidated !== null) priorCorrupted = true;
      prevDeliveryPacketSha256 = packetSha256;
      prevDeliverySession = item.session;
      latestStandingVerdict = null;
      continue;
    }
    const p = parsedPacket.value;
    const currentSubject = prepareStoredSubject(p);
    const pairKey = `${p.draftRevision}/${p.inventoryRevision}`;

    // Strictly earlier revision pairs in validated history (matches `priorCountedFidelityVerdicts` in review-packet.ts).
    const priorHistory = pairOrder.filter((key) => key !== pairKey).map((key) => historyByPair.get(key)!);
    const effectiveRound = priorHistory.length + 1;
    const base = priorHistory.length === 0 ? null : priorHistory[priorHistory.length - 1]!;
    const basePairKey = base === null ? null : `${base.draftRevision}/${base.inventoryRevision}`;
    const baseSubject = basePairKey === null ? undefined : subjectByPair.get(basePairKey);

    const sameAsPreviousDelivery = deliveryIndex > 1 && prevDeliveryPacketSha256 === packetSha256;
    const sameSession = item.session === prevDeliverySession
      && (latestStandingVerdict === null || latestStandingVerdict.sessionNumber === null || item.session === null || latestStandingVerdict.sessionNumber === item.session);
    const unchangedPacketStop = sameAsPreviousDelivery && sameSession && latestStandingVerdict !== null && latestStandingVerdict.packetSha256 === packetSha256;

    // Exact decision tree matching `buildFidelityPacket` in packages/polaris-dossier/src/review-packet.ts.
    let reviewScope: FidelityReviewScope;
    if (priorCorrupted) {
      reviewScope = fullReviewScope({
        round: effectiveRound,
        reason: 'prior-verdict-unavailable',
        base: null,
        currentBlocks: currentSubject.claimBlocks,
        currentEntries: currentSubject.inventoryEntries,
      });
    } else if (effectiveRound === 1) {
      reviewScope = fullReviewScope({
        round: 1,
        reason: 'first-round',
        base: null,
        currentBlocks: currentSubject.claimBlocks,
        currentEntries: currentSubject.inventoryEntries,
      });
    } else if (isForcedFullRound(effectiveRound)) {
      reviewScope = fullReviewScope({
        round: effectiveRound,
        reason: 'third-round-full',
        base,
        currentBlocks: currentSubject.claimBlocks,
        currentEntries: currentSubject.inventoryEntries,
      });
    } else if (base === null || baseSubject === undefined) {
      reviewScope = fullReviewScope({
        round: effectiveRound,
        reason: 'prior-verdict-unavailable',
        base: null,
        currentBlocks: currentSubject.claimBlocks,
        currentEntries: currentSubject.inventoryEntries,
      });
    } else if (p.inventoryRevision !== base.inventoryRevision) {
      reviewScope = fullReviewScope({
        round: effectiveRound,
        reason: 'inventory-changed',
        base,
        currentBlocks: currentSubject.claimBlocks,
        currentEntries: currentSubject.inventoryEntries,
      });
    } else {
      reviewScope = selectFidelityDelta({
        round: effectiveRound,
        currentBlocks: currentSubject.claimBlocks,
        currentEntries: currentSubject.inventoryEntries,
        baseBlocks: baseSubject.claimBlocks,
        baseEntries: baseSubject.inventoryEntries,
        base,
        history: priorHistory,
      });
    }

    const baseAssembly: Omit<FidelityPacketAssemblyInput, 'reviewScope'> = {
      runId: p.runId,
      pinnedRevision: p.pinnedRevision,
      draft: {
        revision: p.draftRevision,
        sha256: p.draftSha256,
        withheldCitationPaths: p.draftWithheldCitationPaths,
        withheldDiagramUnits: p.draftWithheldDiagramUnits,
        document: p.draftDoc,
      },
      inventory: {
        revision: p.inventoryRevision,
        sha256: p.inventorySha256,
        withheldCitationPaths: p.inventoryWithheldCitationPaths,
        ...(p.inventoryCoverage === undefined ? {} : { coverage: p.inventoryCoverage }),
        document: p.inventoryDoc,
      },
      spans: p.spans,
      claimBlocks: currentSubject.claimBlocks,
      inventoryEntries: currentSubject.inventoryEntries,
      ...(p.modelClaimIds === undefined ? {} : { modelClaimIds: p.modelClaimIds }),
      screeningPolicy: p.screeningPolicy,
      baseCriteria: p.criteria,
    };

    // Baseline full packet assembled by the real `assembleFidelityFullPacket` under the current schema.
    const fullBaselineScope: FidelityReviewScope = reviewScope.mode === 'full'
      ? reviewScope
      : fullReviewScope({
        round: effectiveRound,
        reason: 'requested-full',
        base,
        currentBlocks: currentSubject.claimBlocks,
        currentEntries: currentSubject.inventoryEntries,
      });
    const rebuiltFullObj = assembleFidelityFullPacket({ ...baseAssembly, reviewScope: fullBaselineScope });
    const rebuiltFullFile = Buffer.byteLength(`${JSON.stringify(rebuiltFullObj, null, 2)}\n`, 'utf8');
    const rebuiltFullCanonical = Buffer.byteLength(encodeCanonicalJson(rebuiltFullObj, CANONICAL_LIMITS), 'utf8');
    const storedFile = rawPacketBytes.byteLength;
    const storedCanonical = Buffer.byteLength(encodeCanonicalJson(p.packet, CANONICAL_LIMITS), 'utf8');

    let replayedFile: number;
    let replayedCanonical: number;
    let retainedSpans: number;
    let mode: 'stopped' | FidelityPacketMode;
    let reason: DeltaRoundReason;

    if (unchangedPacketStop) {
      mode = 'stopped';
      reason = 'unchanged-packet-stop';
      replayedFile = 0;
      replayedCanonical = 0;
      retainedSpans = 0;
    } else if (reviewScope.mode === 'changed-blocks') {
      const assembled = assembleFidelityDeltaPacket({ ...baseAssembly, reviewScope });
      mode = 'changed-blocks';
      reason = 'changed-blocks';
      replayedFile = Buffer.byteLength(`${JSON.stringify(assembled.packet, null, 2)}\n`, 'utf8');
      replayedCanonical = Buffer.byteLength(encodeCanonicalJson(assembled.packet, CANONICAL_LIMITS), 'utf8');
      retainedSpans = assembled.spans.length;
    } else {
      mode = 'full';
      reason = reviewScope.reason;
      replayedFile = rebuiltFullFile;
      replayedCanonical = rebuiltFullCanonical;
      retainedSpans = p.spans.length;
    }

    const blockReasons = emptyReviewBlockReasons();
    const entryReasons = emptyOpenInventoryReasons();
    if (mode !== 'stopped') {
      for (const b of reviewScope.reviewBlocks) blockReasons[b.reason] += 1;
      for (const e of reviewScope.openInventoryEntries) entryReasons[e.reason] += 1;
    }

    const latestMatched: StoredValidatedVerdict | null = binding.latestValidated;

    rounds.push({
      state: 'replayed',
      deliveryIndex,
      session: item.session,
      deliveryRound: item.deliveryRound,
      effectiveRound,
      packetSha256,
      draftRevision: p.draftRevision,
      inventoryRevision: p.inventoryRevision,
      schemaVersion: typeof p.draftDoc['schemaVersion'] === 'string' ? p.draftDoc['schemaVersion'] : null,
      verdictOutcome: latestMatched === null ? 'refused-or-none' : 'validated',
      validatedVerdictNumber: latestMatched === null ? null : latestMatched.number,
      unchangedPacketStop,
      sameAsPreviousDelivery,
      mode,
      reason,
      blocks: {
        total: currentSubject.claimBlocks.length,
        reviewed: mode === 'stopped' ? 0 : reviewScope.reviewBlocks.length,
        carried: mode === 'stopped' ? currentSubject.claimBlocks.length : reviewScope.carriedBlocks.length,
        byReason: blockReasons,
      },
      inventoryEntries: {
        total: currentSubject.inventoryEntries.length,
        open: mode === 'stopped' ? 0 : reviewScope.openInventoryEntries.length,
        carried: mode === 'stopped' ? currentSubject.inventoryEntries.length : reviewScope.carriedInventoryEntries.length,
        byReason: entryReasons,
      },
      spans: {
        total: p.spans.length,
        retained: retainedSpans,
      },
      previousOpenFindings: mode === 'stopped' ? 0 : reviewScope.previousOpenFindings.length,
      bytes: {
        storedFile,
        storedCanonical,
        rebuiltFullFile,
        rebuiltFullCanonical,
        replayedFile,
        replayedCanonical,
        savedVsRebuiltFullFile: rebuiltFullFile - replayedFile,
        savedVsRebuiltFullCanonical: rebuiltFullCanonical - replayedCanonical,
        savedVsStoredFile: storedFile - replayedFile,
        savedVsStoredCanonical: storedCanonical - replayedCanonical,
      },
    });

    prevDeliveryPacketSha256 = packetSha256;
    prevDeliverySession = item.session;
    if (latestMatched !== null) {
      if (!historyByPair.has(pairKey)) pairOrder.push(pairKey);
      const historyRound = pairOrder.indexOf(pairKey) + 1;
      historyByPair.set(pairKey, {
        number: latestMatched.number,
        round: historyRound,
        verdictSha256: latestMatched.verdictSha256,
        packetSha256: latestMatched.packetSha256,
        draftRevision: p.draftRevision,
        inventoryRevision: p.inventoryRevision,
        verdict: latestMatched.verdict,
      });
      subjectByPair.set(pairKey, currentSubject);
    }
    if (!unchangedPacketStop) {
      latestStandingVerdict = binding.standingVerdict;
    }
  }

  const replayedRounds = rounds.filter((r): r is Extract<DeltaReplayRound, { state: 'replayed' }> => r.state === 'replayed');
  const unknownRounds = rounds.filter((r) => r.state === 'unknown');
  const laterReplayed = replayedRounds.filter((r) => r.deliveryIndex > 1);
  const changedBlocksOnly = laterReplayed.filter((r) => r.mode === 'changed-blocks');
  const laterByReason = emptyDeltaRoundReasons();
  for (const r of laterReplayed) laterByReason[r.reason] += 1;

  return {
    state: 'replayed',
    runId,
    sequenceBasis,
    totalDeliveries: rounds.length,
    replayedDeliveries: replayedRounds.length,
    unknownDeliveries: unknownRounds.length,
    laterDeliveries: laterReplayed.length,
    unchangedPacketStops: laterReplayed.filter((r) => r.unchangedPacketStop).length,
    laterByReason,
    allLaterRounds: summarizeDeltaBytesPool(laterReplayed),
    changedBlocksRoundsOnly: summarizeDeltaBytesPool(changedBlocksOnly),
    rounds,
    design: designSummary,
    newcomer: newcomerSummary,
  };
}

function poolDeltaRuns(runs: readonly DeltaReplayRun[]): DeltaReplayPool {
  const replayed = runs.filter((r): r is Extract<DeltaReplayRun, { state: 'replayed' }> => r.state === 'replayed');
  const unknown = runs.filter((r): r is Extract<DeltaReplayRun, { state: 'unknown' }> => r.state === 'unknown');
  const allLaterReplayed: Extract<DeltaReplayRound, { state: 'replayed' }>[] = [];
  const changedBlocksOnly: Extract<DeltaReplayRound, { state: 'replayed' }>[] = [];
  const laterByReason = emptyDeltaRoundReasons();
  let totalDeliveries = 0, replayedDeliveries = 0, unknownDeliveries = 0;
  let unchangedPacketStops = 0, sameAsPreviousDelivery = 0;
  const design = { runsWithDeliveries: 0, deliveries: 0, laterDeliveries: 0, unchangedPacketStops: 0, sameAsPreviousDelivery: 0, unknownDeliveries: 0 };
  const newcomer = { runsWithDeliveries: 0, deliveries: 0, laterDeliveries: 0, unchangedPacketStops: 0, sameAsPreviousDelivery: 0, unknownDeliveries: 0 };

  for (const r of replayed) {
    totalDeliveries += r.totalDeliveries;
    replayedDeliveries += r.replayedDeliveries;
    unknownDeliveries += r.unknownDeliveries;
    for (const round of r.rounds) {
      if (round.state === 'replayed' && round.deliveryIndex > 1) {
        allLaterReplayed.push(round);
        laterByReason[round.reason] += 1;
        if (round.unchangedPacketStop) unchangedPacketStops += 1;
        if (round.sameAsPreviousDelivery) sameAsPreviousDelivery += 1;
        if (round.mode === 'changed-blocks') changedBlocksOnly.push(round);
      }
    }
    if (r.design.deliveries > 0) design.runsWithDeliveries += 1;
    design.deliveries += r.design.deliveries;
    design.laterDeliveries += r.design.laterDeliveries;
    design.unchangedPacketStops += r.design.unchangedPacketStops;
    design.sameAsPreviousDelivery += r.design.sameAsPreviousDelivery;
    design.unknownDeliveries += r.design.unknownDeliveries;
    if (r.newcomer.deliveries > 0) newcomer.runsWithDeliveries += 1;
    newcomer.deliveries += r.newcomer.deliveries;
    newcomer.laterDeliveries += r.newcomer.laterDeliveries;
    newcomer.unchangedPacketStops += r.newcomer.unchangedPacketStops;
    newcomer.sameAsPreviousDelivery += r.newcomer.sameAsPreviousDelivery;
    newcomer.unknownDeliveries += r.newcomer.unknownDeliveries;
  }

  const allLaterPool = summarizeDeltaBytesPool(allLaterReplayed);
  const changedOnlyPool = summarizeDeltaBytesPool(changedBlocksOnly);
  const allLaterRebuiltFullFileRate = allLaterPool.fileBytes.savedVsRebuiltFullRate.rate;
  const allLaterRebuiltFullCanonicalRate = allLaterPool.canonicalBytes.savedVsRebuiltFullRate.rate;
  return {
    runIds: runs.map((r) => r.runId),
    replayedRuns: replayed.length,
    multiRoundReplayedRuns: replayed.filter((r) => r.laterDeliveries > 0).length,
    unknownRuns: unknown.length,
    unknownRunIds: unknown.map((r) => r.runId),
    fidelity: {
      totalDeliveries,
      replayedDeliveries,
      unknownDeliveries,
      laterDeliveries: allLaterReplayed.length,
      unchangedPacketStops: fraction(unchangedPacketStops, allLaterReplayed.length),
      sameAsPreviousDelivery: fraction(sameAsPreviousDelivery, allLaterReplayed.length),
      laterByReason,
      allLaterRounds: allLaterPool,
      changedBlocksRoundsOnly: changedOnlyPool,
    },
    design,
    newcomer,
    decisionRule: {
      byteSavingsThreshold: 0.3,
      allLaterRebuiltFullFileRate,
      allLaterRebuiltFullCanonicalRate,
      allLaterStoredFileRate: allLaterPool.fileBytes.savedVsStoredRate.rate,
      allLaterStoredCanonicalRate: allLaterPool.canonicalBytes.savedVsStoredRate.rate,
      changedBlocksEligibleRebuiltFullFileRate: changedOnlyPool.fileBytes.savedVsRebuiltFullRate.rate,
      changedBlocksEligibleRebuiltFullCanonicalRate: changedOnlyPool.canonicalBytes.savedVsRebuiltFullRate.rate,
      meetsDefaultThresholdOnAllLaterFileBytes: allLaterRebuiltFullFileRate !== null && allLaterRebuiltFullFileRate >= 0.3,
      meetsDefaultThresholdOnAllLaterCanonicalBytes: allLaterRebuiltFullCanonicalRate !== null && allLaterRebuiltFullCanonicalRate >= 0.3,
    },
  };
}

/** Replay (c) and (d) over every `^run-[0-9a-f]{32}$` directory under `stateRoot`, strictly read-only. */
export function runStoredRunReplays(
  stateRoot: string,
  options: { readonly pinnedRunIds?: readonly string[] } = {},
): StoredRunReplaysResult {
  const resolvedRoot = path.resolve(stateRoot);
  const tracker = createReadTracker(resolvedRoot);
  const runIds = fs
    .readdirSync(resolvedRoot)
    .sort()
    .filter((name) => {
      if (!RUN_DIR_RE.test(name)) return false;
      try {
        return fs.lstatSync(path.join(resolvedRoot, name)).isDirectory();
      } catch {
        return false;
      }
    });

  const coverageRuns: CoverageReplayRun[] = [];
  const deltaRuns: DeltaReplayRun[] = [];
  for (const runId of runIds) {
    coverageRuns.push(replayCoverageForRun(runId, tracker));
    deltaRuns.push(replayDeltaForRun(resolvedRoot, runId, tracker));
  }

  const pinned = options.pinnedRunIds?.filter((id) => id !== '') ?? [];
  if (pinned.length > 0) {
    const missing = pinned.filter((id) => !runIds.includes(id));
    if (missing.length > 0) {
      throw new Error(`pinned run(s) absent from state root: ${missing.join(', ')}`);
    }
  }
  const pinnedSet = new Set(pinned);

  return {
    format: REPLAY_FORMAT,
    bead: 'syzygy-5dhm.128',
    label: 'Observed',
    coverageRule: COVERAGE_RULE,
    fullReviewCadence: FULL_REVIEW_CADENCE,
    c_r4_replay: {
      pooled: poolCoverageRuns(coverageRuns),
      ...(pinned.length === 0 ? {} : { pinned: poolCoverageRuns(coverageRuns.filter((r) => pinnedSet.has(r.runId))) }),
      runs: coverageRuns,
    },
    d_r5_replay: {
      pooled: poolDeltaRuns(deltaRuns),
      ...(pinned.length === 0 ? {} : { pinned: poolDeltaRuns(deltaRuns.filter((r) => pinnedSet.has(r.runId))) }),
      runs: deltaRuns,
    },
    inputs: tracker.listInputs(),
  };
}
