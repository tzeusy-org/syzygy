import { encodeCanonicalJson } from '@syzygy/polaris-generation-core/live';
import { isRecord, sha256 } from '@syzygy/support';
import { collectBlocks, collectCitations } from './check.js';
import type { PacketSpan } from './review-model.js';
import { list, text } from './review-model.js';
import { isUncitedJudgement, isWithheldItem, type SpanStanding } from './withheld-items.js';

/** Changed-block fidelity packets, canonical block/entry digests, carried verdict provenance, and third-round full re-review cadence
 * (REQ-polaris-generation-035; pursuit 2026-11-21b move R5 slice 2, syzygy-5dhm.32).
 *
 * Pure and deterministic: reads only parsed frozen subjects, spans, and validated prior verdicts. Every digest uses canonical JSON
 * (`encodeCanonicalJson`) + SHA-256 over every claim-bearing field and resolved span bytes (excluding ephemeral `span-N` indices so
 * adding an unrelated block never perturbs an unchanged block's digest, while any 1-character change in text, citations, label,
 * quotations, pinned span bytes or screening outcome always changes the digest). */

export const FIDELITY_DELTA_PACKET_FORMAT = 'polaris-dossier-fidelity-packet/2';
export const BLOCK_DIGEST_FORMAT = 'polaris-dossier-block-digest/1';
export const INVENTORY_ENTRY_DIGEST_FORMAT = 'polaris-dossier-inventory-entry-digest/1';
/** Every third fidelity review round (rounds 3, 6, 9, ...) forces a full re-review so carried verdicts cannot drift. */
export const FULL_REVIEW_CADENCE = 3;

export type FidelityPacketMode = 'full' | 'changed-blocks';
export type FidelityPacketReason =
  | 'first-round'
  | 'third-round-full'
  | 'requested-full'
  | 'prior-verdict-unavailable'
  | 'inventory-changed'
  | 'changed-blocks';

export type ReviewBlockReason = 'new' | 'changed' | 'open-finding' | 'full-review';
export type OpenInventoryReason =
  | 'new'
  | 'changed'
  | 'open-coverage'
  | 'open-accuracy'
  | 'open-finding'
  | 'covering-block-changed'
  | 'omission-changed'
  | 'full-review';

export interface CarriedRowProvenance {
  readonly fromRound: number;
  readonly fromVerdictNumber: number;
  readonly contentSha256: string;
}

export interface BaseVerdictSummary {
  readonly number: number;
  readonly round: number;
  readonly verdictSha256: string;
  readonly packetSha256: string;
  readonly draftRevision: number;
  readonly inventoryRevision: number;
}

export interface ReviewBlockEntry {
  readonly blockId: string;
  readonly contentSha256: string;
  readonly reason: ReviewBlockReason;
  readonly block?: Readonly<Record<string, unknown>>;
  readonly context?: Readonly<Record<string, unknown>>;
}

export interface CarriedBlockEntry {
  readonly blockId: string;
  readonly contentSha256: string;
  readonly fromVerdictNumber: number;
  readonly fromRound: number;
  readonly priorVerdict: 'supported';
}

export interface OpenInventoryEntry {
  readonly entryId: string;
  readonly contentSha256: string;
  readonly reason: OpenInventoryReason;
  readonly entry?: Readonly<Record<string, unknown>>;
}

export interface CarriedInventoryEntry {
  readonly entryId: string;
  readonly contentSha256: string;
  readonly fromVerdictNumber: number;
  readonly fromRound: number;
  readonly priorDisposition: 'represented' | 'justified-omission' | 'withheld';
  readonly priorBlockIds: readonly string[];
  readonly priorAccuracy: 'accurate' | 'withheld';
}

export interface PreviousOpenFinding {
  readonly severity: 'blocking' | 'advisory';
  readonly subject: string;
  readonly target: string;
  readonly message: string;
}

export interface FidelityReviewScope {
  readonly mode: FidelityPacketMode;
  readonly round: number;
  readonly reason: FidelityPacketReason;
  readonly baseVerdict: BaseVerdictSummary | null;
  readonly reviewBlocks: readonly ReviewBlockEntry[];
  readonly carriedBlocks: readonly CarriedBlockEntry[];
  readonly openInventoryEntries: readonly OpenInventoryEntry[];
  readonly carriedInventoryEntries: readonly CarriedInventoryEntry[];
  readonly previousOpenFindings: readonly PreviousOpenFinding[];
}

export interface ThirdRoundDrift {
  readonly baseVerdictNumber: number;
  readonly baseRound: number;
  readonly carriedEvaluated: number;
  readonly disagreedCount: number;
  readonly disagreedBlockIds: readonly string[];
  readonly rate: number | null;
  readonly label: 'Inferred';
}

const CANONICAL_LIMITS = Object.freeze({ maxBytes: 4 * 1024 * 1024, maxNodes: 500_000, maxDepth: 64 });
const canonical = (value: unknown): string => encodeCanonicalJson(value, CANONICAL_LIMITS);

/** Whether `round` (1-indexed) requires a full fidelity review: round 1 has no prior verdict, and every third round (3, 6, 9, ...)
 * forces a full re-review so carried verdicts cannot drift. */
export function isForcedFullRound(round: number): boolean {
  return round <= 1 || round % FULL_REVIEW_CADENCE === 0;
}

/** A resolved span without its ephemeral `span-N` index or `citedBy` list, keyed by the citation that resolved to it. */
function canonicalSpanEntry(citationId: string, span: PacketSpan): Record<string, unknown> {
  const base: Record<string, unknown> = {
    citationId,
    path: span.path,
    startLine: span.startLine,
    endLine: span.endLine,
    objectId: span.objectId,
    outcome: span.outcome,
  };
  if (span.outcome === 'admitted') {
    base['text'] = span.text;
    if (span.redaction !== undefined) base['redaction'] = span.redaction;
  } else if (span.outcome === 'redacted-span') {
    base['redaction'] = span.redaction;
  } else if ('missingClass' in span) {
    base['missingClass'] = span.missingClass;
  }
  return base;
}

/** Map from citationId -> canonical resolved span entry for a subject (`draft` or `inventory`). */
function spansByCitation(spans: readonly PacketSpan[], subject: 'draft' | 'inventory'): ReadonlyMap<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  for (const span of spans) {
    for (const ref of span.citedBy) {
      if (ref.subject === subject) {
        map.set(ref.citationId, canonicalSpanEntry(ref.citationId, span));
      }
    }
  }
  return map;
}

/** Copy a claim block without nested `children` (which are independent claim blocks with their own `blockId`s). */
export function blockOwnFields(block: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(block)) {
    if (key === 'children') continue;
    out[key] = value;
  }
  return out;
}

/** Contextual wrapper fields for blocks whose support criterion depends on surrounding element fields:
 * - table cells: `caption`, `rowHeaders`, `column` header, and `rowHeader` (`row.cells[0]` when `rowHeaders === true && colIndex > 0`)
 * - definitions: `term` bound to `entry.definition.id`
 * - cards: `label` bound to `item.body.id`
 * - subsystem cards (v31+): `subsystem` bound to `summary.id` and each `responsibilities[k].id`
 * - pillars (v28+): parent `pillarId` bound to `notApplicable.id`
 * - analogy (v22+): `likeness` bound to `limit.id`
 * - model claims (v28+): endpoint element summaries (`from`/`to` `id`, `label`, `type`) for relationships, and parent summary + matching
 *   `systemMapDeclarations` entries for elements. */
function blockContexts(
  doc: Readonly<Record<string, unknown>>,
  modelClaims?: readonly Readonly<Record<string, unknown>>[],
): ReadonlyMap<string, Readonly<Record<string, unknown>>> {
  const contexts = new Map<string, Readonly<Record<string, unknown>>>();
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) { for (const item of value) walk(item); return; }
    if (!isRecord(value)) return;
    if (value['kind'] === 'table') {
      const caption = value['caption'] ?? null;
      const rowHeaders = value['rowHeaders'] === true;
      const columns = list(value['columns']);
      list(value['rows']).forEach((row) => {
        if (!isRecord(row)) return;
        const cells = list(row['cells']);
        const firstCell = cells[0];
        const rowHeaderCell = rowHeaders && isRecord(firstCell) && firstCell['kind'] !== 'empty'
          ? blockOwnFields(firstCell)
          : null;
        cells.forEach((cell, colIndex) => {
          if (isRecord(cell) && cell['kind'] !== 'empty') {
            const id = text(cell['id']);
            if (id !== undefined) {
              contexts.set(id, {
                kind: 'table-cell',
                caption,
                rowHeaders,
                column: columns[colIndex] ?? null,
                rowHeader: colIndex > 0 ? rowHeaderCell : null,
              });
            }
          }
        });
      });
    } else if (value['kind'] === 'definitions') {
      list(value['entries']).forEach((entry) => {
        if (!isRecord(entry) || !isRecord(entry['definition'])) return;
        const defId = text(entry['definition']['id']);
        if (defId !== undefined) {
          contexts.set(defId, { kind: 'definition', term: entry['term'] ?? null });
        }
      });
    } else if (value['kind'] === 'cards') {
      list(value['items']).forEach((item) => {
        if (!isRecord(item) || !isRecord(item['body'])) return;
        const bodyId = text(item['body']['id']);
        if (bodyId !== undefined) {
          contexts.set(bodyId, { kind: 'card', label: item['label'] ?? null });
        }
      });
    } else if (value['kind'] === 'analogy' && isRecord(value['likeness']) && isRecord(value['limit'])) {
      const limitId = text(value['limit']['id']);
      if (limitId !== undefined) {
        contexts.set(limitId, { kind: 'analogy-limit', likeness: blockOwnFields(value['likeness']) });
      }
    }
    for (const child of Object.values(value)) walk(child);
  };
  walk(doc);

  // Pillars (v28+): bind parent pillar id to each `notApplicable` claim block.
  for (const pillar of list(doc['pillars'])) {
    if (!isRecord(pillar) || !isRecord(pillar['notApplicable'])) continue;
    const naId = text(pillar['notApplicable']['id']);
    if (naId !== undefined) {
      contexts.set(naId, { kind: 'pillar-not-applicable', pillarId: pillar['id'] ?? null });
    }
  }

  // Subsystems cards (v31+): bind subsystem handle to summary and responsibility blocks.
  if (isRecord(doc['subsystems'])) {
    for (const card of list(doc['subsystems']['cards'])) {
      if (!isRecord(card)) continue;
      const subsystem = card['subsystem'] ?? null;
      if (isRecord(card['summary'])) {
        const sumId = text(card['summary']['id']);
        if (sumId !== undefined) contexts.set(sumId, { kind: 'subsystem-card', subsystem });
      }
      for (const resp of list(card['responsibilities'])) {
        if (!isRecord(resp)) continue;
        const respId = text(resp['id']);
        if (respId !== undefined) contexts.set(respId, { kind: 'subsystem-card', subsystem });
      }
    }
  }

  // Model claims (v28+): bind endpoint summaries to relationships and parent + systemMapDeclarations to elements.
  if (modelClaims !== undefined && modelClaims.length > 0) {
    const model = isRecord(doc['model']) ? doc['model'] : undefined;
    const elementById = new Map<string, Readonly<Record<string, unknown>>>();
    for (const el of list(model?.['elements'])) {
      if (!isRecord(el)) continue;
      const id = text(el['id']);
      if (id === undefined || elementById.has(id)) continue;
      elementById.set(id, {
        id,
        label: el['label'] ?? null,
        type: el['type'] ?? null,
        parent: el['parent'] ?? null,
      });
    }
    const declarationsByElement = new Map<string, Readonly<Record<string, unknown>>[]>();
    for (const decl of list(doc['systemMapDeclarations'])) {
      if (!isRecord(decl)) continue;
      const elId = text(decl['element']);
      if (elId === undefined) continue;
      const bucket = declarationsByElement.get(elId) ?? [];
      bucket.push(decl);
      declarationsByElement.set(elId, bucket);
    }
    const endpointSummary = (end: unknown): unknown => {
      if (typeof end === 'string') return elementById.get(end) ?? { id: end };
      return end ?? null;
    };
    for (const claim of modelClaims) {
      const claimId = text(claim['id']);
      if (claimId === undefined) continue;
      if (Object.hasOwn(claim, 'from') || Object.hasOwn(claim, 'to') || Object.hasOwn(claim, 'relation')) {
        contexts.set(claimId, {
          kind: 'model-relationship',
          from: endpointSummary(claim['from']),
          to: endpointSummary(claim['to']),
        });
      } else {
        const parentId = text(claim['parent']);
        const declarations = [...(declarationsByElement.get(claimId) ?? [])]
          .sort((a, b) => canonical(a).localeCompare(canonical(b)));
        contexts.set(claimId, {
          kind: 'model-element',
          parent: parentId === undefined ? null : (elementById.get(parentId) ?? { id: parentId }),
          declarations,
        });
      }
    }
  }

  return contexts;
}

export interface ClaimBlockRecord {
  readonly blockId: string;
  readonly block: Readonly<Record<string, unknown>>;
  readonly ownFields: Readonly<Record<string, unknown>>;
  readonly context?: Readonly<Record<string, unknown>>;
  readonly citationIds: readonly string[];
  readonly contentSha256: string;
}

export interface BlockDigestInput {
  readonly draftDoc: Readonly<Record<string, unknown>>;
  readonly modelClaims?: readonly Readonly<Record<string, unknown>>[];
  readonly spans: readonly PacketSpan[];
  readonly pinnedRevision: string;
  readonly screeningPolicySha256: string;
  readonly draftStanding: (citationId: string) => SpanStanding;
  readonly withheldPillarBlocks?: ReadonlySet<string>;
  readonly withheldModelLabels?: ReadonlySet<string>;
}

/** Compute the canonical deterministic block content digest for one claim block. Any 1-character change to text, citations,
 * quotations, label, basis, judgement, unknown reason, model endpoints, context, withheld status, or cited span bytes changes the digest. */
export function blockContentDigest(input: {
  readonly blockId: string;
  readonly ownFields: Readonly<Record<string, unknown>>;
  readonly context?: Readonly<Record<string, unknown>>;
  readonly citedSpans: readonly Record<string, unknown>[];
  readonly pinnedRevision: string;
  readonly screeningPolicySha256: string;
  readonly withheld: boolean;
  readonly uncitedJudgement: boolean;
}): string {
  // Pre-hash each resolved span individually so a block citing many large spans never exceeds `CANONICAL_LIMITS.maxBytes`.
  const citedSpanDigests = input.citedSpans.map((span) => sha256(canonical(span)));
  return sha256(canonical({
    format: BLOCK_DIGEST_FORMAT,
    blockId: input.blockId,
    pinnedRevision: input.pinnedRevision,
    screeningPolicySha256: input.screeningPolicySha256,
    withheld: input.withheld,
    uncitedJudgement: input.uncitedJudgement,
    block: input.ownFields,
    ...(input.context === undefined ? {} : { context: input.context }),
    citedSpanDigests,
  }));
}

/** Extract all claim blocks (matching `validateVerdict`'s exact population) with their canonical content digests and cited citation ids. */
export function computeClaimBlocks(input: BlockDigestInput): readonly ClaimBlockRecord[] {
  const claimBlocks: readonly Readonly<Record<string, unknown>>[] = [
    ...collectBlocks(input.draftDoc).filter((block) => block.textKey === 'text').map((block) => block.value),
    ...(input.modelClaims ?? []),
  ];
  const contexts = blockContexts(input.draftDoc, input.modelClaims);
  const byCitation = spansByCitation(input.spans, 'draft');
  const out: ClaimBlockRecord[] = [];
  for (const block of claimBlocks) {
    const blockId = text(block['id']);
    if (blockId === undefined) continue;
    const ownFields = blockOwnFields(block);
    const citationIds = collectCitations(ownFields)
      .flatMap(({ value }) => { const cid = text(value['id']); return cid === undefined ? [] : [cid]; })
      .sort();
    const citedSpans = citationIds
      .flatMap((cid) => { const found = byCitation.get(cid); return found === undefined ? [] : [found]; });
    const context = contexts.get(blockId);
    const withheld = isWithheldItem(block, input.draftStanding)
      || (input.withheldPillarBlocks?.has(blockId) ?? false)
      || (input.withheldModelLabels?.has(blockId) ?? false);
    const uncitedJudgement = isUncitedJudgement(block);
    const contentSha256 = blockContentDigest({
      blockId,
      ownFields,
      ...(context === undefined ? {} : { context }),
      citedSpans,
      pinnedRevision: input.pinnedRevision,
      screeningPolicySha256: input.screeningPolicySha256,
      withheld,
      uncitedJudgement,
    });
    out.push({
      blockId,
      block,
      ownFields,
      ...(context === undefined ? {} : { context }),
      citationIds,
      contentSha256,
    });
  }
  return out;
}

export interface InventoryEntryRecord {
  readonly entryId: string;
  readonly entry: Readonly<Record<string, unknown>>;
  readonly citationIds: readonly string[];
  readonly contentSha256: string;
  readonly omissionReason: string | null;
}

export interface InventoryDigestInput {
  readonly inventoryDoc: Readonly<Record<string, unknown>>;
  readonly draftDoc: Readonly<Record<string, unknown>>;
  readonly spans: readonly PacketSpan[];
  readonly pinnedRevision: string;
  readonly screeningPolicySha256: string;
  readonly inventoryStanding: (citationId: string) => SpanStanding;
}

/** Map of entryId -> author's `inventoryOmissions` reason from a draft (v5+), if present. */
function draftOmissionReasons(draftDoc: Readonly<Record<string, unknown>>): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  const omissions = draftDoc['inventoryOmissions'];
  if (Array.isArray(omissions)) {
    for (const row of omissions) {
      if (!isRecord(row)) continue;
      const id = text(row['entryId']);
      const reason = text(row['reason']);
      if (id !== undefined && reason !== undefined) map.set(id, reason);
    }
  } else if (isRecord(omissions)) {
    for (const [id, reason] of Object.entries(omissions)) {
      if (typeof reason === 'string') map.set(id, reason);
    }
  }
  return map;
}

/** Compute the canonical deterministic content digest for one inventory entry. */
export function inventoryEntryDigest(input: {
  readonly entryId: string;
  readonly entry: Readonly<Record<string, unknown>>;
  readonly citedSpans: readonly Record<string, unknown>[];
  readonly pinnedRevision: string;
  readonly screeningPolicySha256: string;
  readonly withheld: boolean;
}): string {
  const citedSpanDigests = input.citedSpans.map((span) => sha256(canonical(span)));
  return sha256(canonical({
    format: INVENTORY_ENTRY_DIGEST_FORMAT,
    entryId: input.entryId,
    pinnedRevision: input.pinnedRevision,
    screeningPolicySha256: input.screeningPolicySha256,
    withheld: input.withheld,
    entry: input.entry,
    citedSpanDigests,
  }));
}

/** Extract all inventory entries with their canonical content digests and cited citation ids. */
export function computeInventoryEntries(input: InventoryDigestInput): readonly InventoryEntryRecord[] {
  const byCitation = spansByCitation(input.spans, 'inventory');
  const omissions = draftOmissionReasons(input.draftDoc);
  const out: InventoryEntryRecord[] = [];
  for (const entry of list(input.inventoryDoc['entries']).filter(isRecord)) {
    const entryId = text(entry['id']);
    if (entryId === undefined) continue;
    const citationIds = collectCitations(entry)
      .flatMap(({ value }) => { const cid = text(value['id']); return cid === undefined ? [] : [cid]; })
      .sort();
    const citedSpans = citationIds
      .flatMap((cid) => { const found = byCitation.get(cid); return found === undefined ? [] : [found]; });
    const withheld = isWithheldItem(entry, input.inventoryStanding);
    const contentSha256 = inventoryEntryDigest({
      entryId,
      entry,
      citedSpans,
      pinnedRevision: input.pinnedRevision,
      screeningPolicySha256: input.screeningPolicySha256,
      withheld,
    });
    out.push({
      entryId,
      entry,
      citationIds,
      contentSha256,
      omissionReason: omissions.get(entryId) ?? null,
    });
  }
  return out;
}

const SHA256_HEX = /^[0-9a-f]{64}$/u;

/** Extract validated `carried` provenance from a verdict row, or null when absent/malformed. */
export function parseCarriedProvenance(row: Readonly<Record<string, unknown>>): CarriedRowProvenance | null {
  const raw = row['carried'];
  if (!isRecord(raw)) return null;
  const fromRound = raw['fromRound'];
  const fromVerdictNumber = raw['fromVerdictNumber'];
  const contentSha256 = raw['contentSha256'];
  if (typeof fromRound !== 'number' || !Number.isSafeInteger(fromRound) || fromRound < 1) return null;
  if (typeof fromVerdictNumber !== 'number' || !Number.isSafeInteger(fromVerdictNumber) || fromVerdictNumber < 0) return null;
  if (typeof contentSha256 !== 'string' || !SHA256_HEX.test(contentSha256)) return null;
  return { fromRound, fromVerdictNumber, contentSha256 };
}

/** One validated historical verdict in a run, used to verify transitive carry chains fail-closed. */
export interface PriorValidatedVerdict {
  readonly number: number;
  readonly round: number;
  readonly verdictSha256: string;
  readonly packetSha256: string;
  readonly draftRevision: number;
  readonly inventoryRevision: number;
  readonly verdict: Readonly<Record<string, unknown>>;
}

/** Verify whether a block's row in `base` (either freshly reviewed or carried from an earlier round in `history`) has valid provenance
 * back to a freshly reviewed `'supported'` row with no findings targeting it. */
function resolveBlockCarryOrigin(
  blockId: string,
  baseRow: Readonly<Record<string, unknown>>,
  baseDigest: string,
  base: PriorValidatedVerdict,
  historyByNumber: ReadonlyMap<number, PriorValidatedVerdict>,
): { readonly fromVerdictNumber: number; readonly fromRound: number } | null {
  if (baseRow['verdict'] !== 'supported') return null;
  const carried = parseCarriedProvenance(baseRow);
  if (carried === null) {
    // Reject a row that has an own `carried` key that failed parsing.
    if (Object.hasOwn(baseRow, 'carried')) return null;
    return { fromVerdictNumber: base.number, fromRound: base.round };
  }
  if (carried.contentSha256 !== baseDigest) return null;
  const origin = historyByNumber.get(carried.fromVerdictNumber);
  if (origin === undefined || origin.round !== carried.fromRound || origin.number >= base.number) return null;
  const originFindings = list(origin.verdict['findings']).filter(isRecord);
  if (originFindings.some((f) => f['target'] === blockId)) return null;
  const originRow = list(origin.verdict['blockSupport']).filter(isRecord).find((r) => r['blockId'] === blockId);
  if (originRow === undefined || originRow['verdict'] !== 'supported' || Object.hasOwn(originRow, 'carried')) return null;
  return { fromVerdictNumber: origin.number, fromRound: origin.round };
}

/** Verify whether an inventory entry's coverage + accuracy rows in `base` have valid provenance back to freshly reviewed resolved rows. */
function resolveInventoryCarryOrigin(
  entryId: string,
  covRow: Readonly<Record<string, unknown>>,
  accRow: Readonly<Record<string, unknown>>,
  baseDigest: string,
  base: PriorValidatedVerdict,
  historyByNumber: ReadonlyMap<number, PriorValidatedVerdict>,
): {
  readonly fromVerdictNumber: number;
  readonly fromRound: number;
  readonly priorDisposition: 'represented' | 'justified-omission' | 'withheld';
  readonly priorBlockIds: readonly string[];
  readonly priorAccuracy: 'accurate' | 'withheld';
} | null {
  const disp = covRow['disposition'];
  const acc = accRow['accuracy'];
  if (disp !== 'represented' && disp !== 'justified-omission' && disp !== 'withheld') return null;
  if (acc !== 'accurate' && acc !== 'withheld') return null;
  const blockIds = list(covRow['blockIds']).filter((id): id is string => typeof id === 'string');
  const covCarried = parseCarriedProvenance(covRow);
  const accCarried = parseCarriedProvenance(accRow);
  if (Object.hasOwn(covRow, 'carried') !== (covCarried !== null)) return null;
  if (Object.hasOwn(accRow, 'carried') !== (accCarried !== null)) return null;
  if (covCarried === null && accCarried === null) {
    return { fromVerdictNumber: base.number, fromRound: base.round, priorDisposition: disp, priorBlockIds: blockIds, priorAccuracy: acc };
  }
  if (covCarried === null || accCarried === null) return null;
  if (
    covCarried.contentSha256 !== baseDigest
    || accCarried.contentSha256 !== baseDigest
    || covCarried.fromVerdictNumber !== accCarried.fromVerdictNumber
    || covCarried.fromRound !== accCarried.fromRound
  ) return null;
  const origin = historyByNumber.get(covCarried.fromVerdictNumber);
  if (origin === undefined || origin.round !== covCarried.fromRound || origin.number >= base.number) return null;
  if (list(origin.verdict['findings']).filter(isRecord).some((f) => f['target'] === entryId)) return null;
  const originCov = list(origin.verdict['inventoryCoverage']).filter(isRecord).find((r) => r['entryId'] === entryId);
  const originAcc = list(origin.verdict['inventoryAccuracy']).filter(isRecord).find((r) => r['entryId'] === entryId);
  if (originCov === undefined || originAcc === undefined) return null;
  if (Object.hasOwn(originCov, 'carried') || Object.hasOwn(originAcc, 'carried')) return null;
  if (originCov['disposition'] !== disp || originAcc['accuracy'] !== acc) return null;
  const originBlockIds = list(originCov['blockIds']).filter((id): id is string => typeof id === 'string');
  if ([...originBlockIds].sort().join('\u0000') !== [...blockIds].sort().join('\u0000')) return null;
  return { fromVerdictNumber: origin.number, fromRound: origin.round, priorDisposition: disp, priorBlockIds: blockIds, priorAccuracy: acc };
}

/** Extract previous open findings from a base verdict for changed-block packet context. */
export function extractPreviousOpenFindings(verdict: Readonly<Record<string, unknown>>): readonly PreviousOpenFinding[] {
  return list(verdict['findings'])
    .filter(isRecord)
    .flatMap((row): PreviousOpenFinding[] => {
      const severity = row['severity'];
      const subject = text(row['subject']);
      const target = text(row['target']);
      const message = text(row['message']);
      if ((severity !== 'blocking' && severity !== 'advisory') || subject === undefined || target === undefined || message === undefined) {
        return [];
      }
      return [{ severity, subject, target, message }];
    });
}

export interface SelectFidelityDeltaInput {
  readonly round: number;
  readonly currentBlocks: readonly ClaimBlockRecord[];
  readonly currentEntries: readonly InventoryEntryRecord[];
  readonly baseBlocks: readonly ClaimBlockRecord[];
  readonly baseEntries: readonly InventoryEntryRecord[];
  readonly base: PriorValidatedVerdict;
  readonly history: readonly PriorValidatedVerdict[];
}

/** Compute the exact changed-block packet membership:
 * - `carriedBlocks`: ONLY blocks present in `base` with byte-identical canonical `contentSha256`, prior `'supported'` verdict, no open
 *   finding targeting them, and valid provenance back to a freshly reviewed supported verdict.
 * - `reviewBlocks`: every new, changed, or open-finding / non-supported block (with full block object + context).
 * - `carriedInventoryEntries`: ONLY entries present in `base` with byte-identical `contentSha256`, resolved coverage + accurate/withheld
 *   accuracy, no open finding, unchanged omission reason, and (when `represented`) every covering block still unchanged and carried.
 * - `openInventoryEntries`: every new, changed, open, flagged, omission-changed, or covering-block-changed entry.
 * - `previousOpenFindings`: the findings recorded in `base.verdict`. */
export function selectFidelityDelta(input: SelectFidelityDeltaInput): FidelityReviewScope {
  const { round, currentBlocks, currentEntries, baseBlocks, baseEntries, base, history } = input;
  const historyByNumber = new Map(history.map((v) => [v.number, v]));
  const baseBlockById = new Map(baseBlocks.map((b) => [b.blockId, b]));
  const baseEntryById = new Map(baseEntries.map((e) => [e.entryId, e]));
  const baseSupportById = new Map(
    list(base.verdict['blockSupport']).filter(isRecord).flatMap((row) => {
      const id = text(row['blockId']);
      return id === undefined ? [] : [[id, row] as const];
    }),
  );
  const baseCovById = new Map(
    list(base.verdict['inventoryCoverage']).filter(isRecord).flatMap((row) => {
      const id = text(row['entryId']);
      return id === undefined ? [] : [[id, row] as const];
    }),
  );
  const baseAccById = new Map(
    list(base.verdict['inventoryAccuracy']).filter(isRecord).flatMap((row) => {
      const id = text(row['entryId']);
      return id === undefined ? [] : [[id, row] as const];
    }),
  );
  const previousOpenFindings = extractPreviousOpenFindings(base.verdict);
  const flaggedTargets = new Set(previousOpenFindings.map((f) => f.target));

  const reviewBlocks: ReviewBlockEntry[] = [];
  const carriedBlocks: CarriedBlockEntry[] = [];
  const carriedBlockIdSet = new Set<string>();

  for (const current of currentBlocks) {
    const priorBlock = baseBlockById.get(current.blockId);
    const priorRow = baseSupportById.get(current.blockId);
    if (priorBlock === undefined || priorRow === undefined) {
      reviewBlocks.push({
        blockId: current.blockId,
        contentSha256: current.contentSha256,
        reason: 'new',
        block: current.ownFields,
        ...(current.context === undefined ? {} : { context: current.context }),
      });
      continue;
    }
    if (current.contentSha256 !== priorBlock.contentSha256) {
      reviewBlocks.push({
        blockId: current.blockId,
        contentSha256: current.contentSha256,
        reason: 'changed',
        block: current.ownFields,
        ...(current.context === undefined ? {} : { context: current.context }),
      });
      continue;
    }
    if (flaggedTargets.has(current.blockId) || priorRow['verdict'] !== 'supported') {
      reviewBlocks.push({
        blockId: current.blockId,
        contentSha256: current.contentSha256,
        reason: 'open-finding',
        block: current.ownFields,
        ...(current.context === undefined ? {} : { context: current.context }),
      });
      continue;
    }
    const origin = resolveBlockCarryOrigin(current.blockId, priorRow, priorBlock.contentSha256, base, historyByNumber);
    if (origin === null) {
      reviewBlocks.push({
        blockId: current.blockId,
        contentSha256: current.contentSha256,
        reason: 'open-finding',
        block: current.ownFields,
        ...(current.context === undefined ? {} : { context: current.context }),
      });
      continue;
    }
    carriedBlocks.push({
      blockId: current.blockId,
      contentSha256: current.contentSha256,
      fromVerdictNumber: origin.fromVerdictNumber,
      fromRound: origin.fromRound,
      priorVerdict: 'supported',
    });
    carriedBlockIdSet.add(current.blockId);
  }

  const openInventoryEntries: OpenInventoryEntry[] = [];
  const carriedInventoryEntries: CarriedInventoryEntry[] = [];

  for (const current of currentEntries) {
    const priorEntry = baseEntryById.get(current.entryId);
    const covRow = baseCovById.get(current.entryId);
    const accRow = baseAccById.get(current.entryId);
    if (priorEntry === undefined || covRow === undefined || accRow === undefined) {
      openInventoryEntries.push({ entryId: current.entryId, contentSha256: current.contentSha256, reason: 'new', entry: current.entry });
      continue;
    }
    if (current.contentSha256 !== priorEntry.contentSha256) {
      openInventoryEntries.push({ entryId: current.entryId, contentSha256: current.contentSha256, reason: 'changed', entry: current.entry });
      continue;
    }
    if (flaggedTargets.has(current.entryId)) {
      openInventoryEntries.push({ entryId: current.entryId, contentSha256: current.contentSha256, reason: 'open-finding', entry: current.entry });
      continue;
    }
    const disp = covRow['disposition'];
    if (disp !== 'represented' && disp !== 'justified-omission' && disp !== 'withheld') {
      openInventoryEntries.push({ entryId: current.entryId, contentSha256: current.contentSha256, reason: 'open-coverage', entry: current.entry });
      continue;
    }
    const acc = accRow['accuracy'];
    if (acc !== 'accurate' && acc !== 'withheld') {
      openInventoryEntries.push({ entryId: current.entryId, contentSha256: current.contentSha256, reason: 'open-accuracy', entry: current.entry });
      continue;
    }
    if (disp === 'justified-omission' && current.omissionReason !== priorEntry.omissionReason) {
      openInventoryEntries.push({ entryId: current.entryId, contentSha256: current.contentSha256, reason: 'omission-changed', entry: current.entry });
      continue;
    }
    const origin = resolveInventoryCarryOrigin(current.entryId, covRow, accRow, priorEntry.contentSha256, base, historyByNumber);
    if (origin === null) {
      openInventoryEntries.push({ entryId: current.entryId, contentSha256: current.contentSha256, reason: 'open-finding', entry: current.entry });
      continue;
    }
    if (origin.priorDisposition === 'represented' && origin.priorBlockIds.some((id) => !carriedBlockIdSet.has(id))) {
      openInventoryEntries.push({ entryId: current.entryId, contentSha256: current.contentSha256, reason: 'covering-block-changed', entry: current.entry });
      continue;
    }
    carriedInventoryEntries.push({
      entryId: current.entryId,
      contentSha256: current.contentSha256,
      fromVerdictNumber: origin.fromVerdictNumber,
      fromRound: origin.fromRound,
      priorDisposition: origin.priorDisposition,
      priorBlockIds: origin.priorBlockIds,
      priorAccuracy: origin.priorAccuracy,
    });
  }

  return {
    mode: 'changed-blocks',
    round,
    reason: 'changed-blocks',
    baseVerdict: {
      number: base.number,
      round: base.round,
      verdictSha256: base.verdictSha256,
      packetSha256: base.packetSha256,
      draftRevision: base.draftRevision,
      inventoryRevision: base.inventoryRevision,
    },
    reviewBlocks,
    carriedBlocks,
    openInventoryEntries,
    carriedInventoryEntries,
    previousOpenFindings,
  };
}

/** Build the `FidelityReviewScope` for a full-review round (round 1, third-round full, requested full, or fail-closed fallback). */
export function fullReviewScope(input: {
  readonly round: number;
  readonly reason: Exclude<FidelityPacketReason, 'changed-blocks'>;
  readonly base: PriorValidatedVerdict | null;
  readonly currentBlocks: readonly ClaimBlockRecord[];
  readonly currentEntries: readonly InventoryEntryRecord[];
}): FidelityReviewScope {
  const { round, reason, base, currentBlocks, currentEntries } = input;
  return {
    mode: 'full',
    round,
    reason,
    baseVerdict: base === null ? null : {
      number: base.number,
      round: base.round,
      verdictSha256: base.verdictSha256,
      packetSha256: base.packetSha256,
      draftRevision: base.draftRevision,
      inventoryRevision: base.inventoryRevision,
    },
    reviewBlocks: currentBlocks.map((b) => ({ blockId: b.blockId, contentSha256: b.contentSha256, reason: 'full-review' })),
    carriedBlocks: [],
    openInventoryEntries: currentEntries.map((e) => ({ entryId: e.entryId, contentSha256: e.contentSha256, reason: 'full-review' })),
    carriedInventoryEntries: [],
    previousOpenFindings: base === null ? [] : extractPreviousOpenFindings(base.verdict),
  };
}

/** On a third-round full re-review, compute how often the fresh full verdict disagreed with rows that the previous round carried over
 * the exact same block content digest (R5 drift figure). */
export function computeThirdRoundDrift(input: {
  readonly base: PriorValidatedVerdict;
  readonly currentVerdict: Readonly<Record<string, unknown>>;
  readonly currentBlockDigests: ReadonlyMap<string, string>;
}): ThirdRoundDrift {
  const { base, currentVerdict, currentBlockDigests } = input;
  const currentSupport = new Map(
    list(currentVerdict['blockSupport']).filter(isRecord).flatMap((row) => {
      const id = text(row['blockId']);
      return id === undefined ? [] : [[id, row] as const];
    }),
  );
  const currentFindingTargets = new Set(
    list(currentVerdict['findings']).filter(isRecord).flatMap((row) => {
      const target = text(row['target']);
      return target === undefined ? [] : [target];
    }),
  );
  let carriedEvaluated = 0;
  const disagreedBlockIds: string[] = [];
  for (const priorRow of list(base.verdict['blockSupport']).filter(isRecord)) {
    const blockId = text(priorRow['blockId']);
    if (blockId === undefined) continue;
    const carried = parseCarriedProvenance(priorRow);
    if (carried === null) continue;
    if (currentBlockDigests.get(blockId) !== carried.contentSha256) continue;
    const freshRow = currentSupport.get(blockId);
    if (freshRow === undefined) continue;
    carriedEvaluated += 1;
    if (freshRow['verdict'] !== priorRow['verdict'] || currentFindingTargets.has(blockId)) {
      disagreedBlockIds.push(blockId);
    }
  }
  return {
    baseVerdictNumber: base.number,
    baseRound: base.round,
    carriedEvaluated,
    disagreedCount: disagreedBlockIds.length,
    disagreedBlockIds,
    rate: carriedEvaluated === 0 ? null : disagreedBlockIds.length / carriedEvaluated,
    label: 'Inferred',
  };
}
