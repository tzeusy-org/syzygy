import { createHash } from 'node:crypto';
import { buildDependencyIndex, isClosed, isDependencyIndexFresh, type DependencyIndex } from '../core/graph.js';
import {
  compareStrictIsoTimestamps,
  compareText,
  isTrackerUnavailable,
  parseStrictIsoTimestamp,
  prioritySortKey,
  type TrajectorySnapshot,
  type WorkItem,
} from '../core/types.js';
import { computeProjectId } from './paths.js';
import { createScreener, sliceCodeUnitsSafe, type Screener } from './screen.js';

const W = 'https://ontological.tze.how/namespaces/syzygy/work#';
const OP = 'https://ontological.tze.how/namespaces/core/provenance#';
const PROV = 'http://www.w3.org/ns/prov#';
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const XSD_DATETIME = 'http://www.w3.org/2001/XMLSchema#dateTime';
const BASE = 'https://trajectory.syzygy.local';
const MAX_TRIPLES = 890; // Profile 0.2 wire limit is 900 triples.
const MAX_CHARS = 490_000; // Profile 0.2 wire limit is 500,000 characters.
const MAX_ITEMS = 65;

export interface Profile02Export {
  ntriples: string;
  authority: {
    capture: string;
    identity: string;
    issuers: string[];
  };
  includedItems: number;
  totalItems: number;
  tripleCount: number;
  coverage: 'Complete' | 'Partial' | 'Unknown';
}

function safeSlug(raw: string, fallback: string, screener: Screener, maxLen = 40): string {
  const screened = screener.short(raw);
  if (typeof screened !== 'string' || !screened) return fallback;
  const slug = screened
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/^-+|-+$/g, '');
  if (!slug) return fallback;
  const rechecked = screener.short(slug);
  return typeof rechecked === 'string' && rechecked.length > 0 ? slug : fallback;
}

function escapeNtLiteral(raw: string): string {
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"');
}

function safeLiteral(raw: string, fallback: string, screener: Screener, maxLen = 460): string {
  const cleaned = sliceCodeUnitsSafe(raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim(), maxLen);
  if (!cleaned) return fallback;
  const screened = screener.short(cleaned);
  return typeof screened === 'string' && screened.length > 0 ? screened : fallback;
}

/**
 * Export a TrajectorySnapshot to a Profile 0.2 native N-Triples slice compatible with
 * `apps/trajectory-study/v02/input.mjs` (`native`, `resolve`) and `project.mjs` (`project02`).
 *
 * Guarantees:
 * - Every IRI and literal passes SEC-5 screening and stays well under the 500-char term limit.
 * - Enforces <= 900 triples, <= 100 items, and <= 500,000 chars wire bounds.
 * - Uses stable project identity (`repoUrl` or `project.id`) for display-name-independent issuers.
 * - Derives BOTH capture IRI and `sourceRevision` directly from canonical exported facts + coverage
 *   (independent of optional snapshot.digest), so any change in coverage, facts, or slice gets distinct identity (R3-09).
 */
export function exportProfile02(
  snapshot: TrajectorySnapshot,
  options?: { maxItems?: number; index?: DependencyIndex },
): Profile02Export {
  const screener = createScreener();
  const limit = Math.max(1, Math.min(MAX_ITEMS, options?.maxItems ?? 50));

  const observedAt = parseStrictIsoTimestamp(snapshot.at);
  if (!observedAt) {
    throw new Error('Invalid snapshot.at timestamp for Profile 0.2 export.');
  }

  // Only reuse caller-provided DependencyIndex when reference, length, and structural graph fingerprint match (R3-14 / ASR-09).
  const index = isDependencyIndexFresh(options?.index, snapshot.items)
    ? options.index
    : buildDependencyIndex(snapshot.items);
  const liveOrder = new Map<string, number>();
  index.queue.forEach((item, idx) => liveOrder.set(item.id, idx));
  const ranked: WorkItem[] = [...snapshot.items].sort((a, b) => {
    const aClosed = isClosed(a) ? 1 : 0;
    const bClosed = isClosed(b) ? 1 : 0;
    if (aClosed !== bClosed) return aClosed - bClosed;
    if (!aClosed) {
      const qa = liveOrder.get(a.id) ?? Number.POSITIVE_INFINITY;
      const qb = liveOrder.get(b.id) ?? Number.POSITIVE_INFINITY;
      if (qa !== qb) return qa - qb;
      return prioritySortKey(a.priority) - prioritySortKey(b.priority) || compareText(a.id, b.id);
    }
    // Rank closures with recorded closed timestamps strictly ahead of undated closures,
    // then order undated closures by creation timestamp (newest first) and ID (R4-11 / R5-17).
    if (a.closed && b.closed) {
      const cmp = compareStrictIsoTimestamps(b.closed, a.closed);
      if (cmp !== 0) return cmp;
    } else if (a.closed || b.closed) {
      return a.closed ? -1 : 1;
    } else if (a.created && b.created) {
      const cmp = compareStrictIsoTimestamps(b.created, a.created);
      if (cmp !== 0) return cmp;
    } else if (a.created || b.created) {
      return a.created ? -1 : 1;
    }
    return compareText(a.id, b.id);
  });

  // 9 header triples + 11..12 triples per item + 6 triples per included Requires relation.
  const selected: WorkItem[] = [];
  const selectedSet = new Set<string>();
  let tripleBudget = 9;
  for (const item of ranked) {
    if (selected.length >= limit) break;
    let addedEdges = 0;
    for (const r of new Set(item.requires)) {
      if (r !== item.id && selectedSet.has(r)) addedEdges++;
    }
    for (const prev of selected) {
      if (prev.requires.includes(item.id) && prev.id !== item.id) addedEdges++;
    }
    const validPrio =
      !item.priorityInferred &&
      item.priority !== null &&
      Number.isInteger(item.priority) &&
      item.priority >= 0 &&
      item.priority <= 9999;
    const itemTriples = validPrio ? 12 : 11;
    const cost = itemTriples + addedEdges * 6;
    if (tripleBudget + cost > MAX_TRIPLES) break;
    selected.push(item);
    selectedSet.add(item.id);
    tripleBudget += cost;
  }

  const trackerUnavailable = isTrackerUnavailable(snapshot.coverage.trackerStatus);
  const hasAnyUnresolved =
    snapshot.coverage.unresolvedRequiresCount > 0 ||
    snapshot.items.some((i) => (i.unresolvedRequires ?? 0) > 0);
  const coverage: Profile02Export['coverage'] = trackerUnavailable
    ? 'Unknown'
    : snapshot.coverage.populationComplete &&
        snapshot.coverage.dependenciesCollected &&
        !hasAnyUnresolved &&
        selected.length === snapshot.items.length
      ? 'Complete'
      : 'Partial';

  const tracker = safeSlug(snapshot.project.tracker, 'tracker', screener, 24);
  let fullProjectId: string;
  if (snapshot.project.repoUrl) {
    // Always derive canonical issuer from repoUrl + tracker when repoUrl is present (R5-10).
    fullProjectId = computeProjectId({
      repoUrl: snapshot.project.repoUrl,
      tracker: snapshot.project.tracker,
    });
  } else if (snapshot.project.id && /^[0-9a-f]{64}$/.test(snapshot.project.id)) {
    fullProjectId = snapshot.project.id;
  } else {
    throw new Error(
      'Profile 0.2 export requires a canonical project identity (project.repoUrl or 64-hex project.id); refusing ambiguous display-name-only issuer.',
    );
  }
  const issuerHash = fullProjectId.slice(0, 16);

  const scope = `${BASE}/scopes/${tracker}/${issuerHash}`;
  const issuer = `${BASE}/issuers/${tracker}/${issuerHash}`;
  const identity = safeLiteral(`${tracker}-${issuerHash}`, `${tracker}-${issuerHash}`, screener, 80);

  // Prepare canonical exported item facts + relations FIRST so capture IRI & sourceRevision hash exact exported content (R3-09).
  const usedBindings = new Set<string>();
  const preparedItems = selected.map((item, idx) => {
    const defaultNative = snapshot.project.tracker === 'beads' ? 'beads-item' : item.kind;
    const nativeKind = safeLiteral(item.nativeKind ?? defaultNative, 'work-item', screener, 64);
    let nativeId = safeLiteral(item.id, `item-${idx + 1}`, screener, 128);
    let bindKey = `${nativeKind}\0${nativeId}`;
    if (usedBindings.has(bindKey)) {
      const suffix = createHash('sha256').update(`${idx}:${item.id}`).digest('hex').slice(0, 8);
      nativeId = `${nativeId.slice(0, 118)}-${suffix}`;
      bindKey = `${nativeKind}\0${nativeId}`;
    }
    usedBindings.add(bindKey);

    const title = item.titleWithheld ? 'Title withheld' : safeLiteral(item.name, 'Title withheld', screener, 320);
    // Preserve observed provenance in Profile 0.2: never export label-inferred status/priority as observed tracker facts (R1-09).
    const observedStatusRaw = item.statusInferred
      ? (typeof item.trackerState === 'string' && item.trackerState.trim() ? item.trackerState.trim().toLowerCase() : 'unknown')
      : (item.status || 'unknown');
    const statusSlug = safeSlug(observedStatusRaw, 'unknown', screener, 32);
    const priority =
      !item.priorityInferred &&
      item.priority !== null &&
      Number.isInteger(item.priority) &&
      item.priority >= 0 &&
      item.priority <= 9999
        ? item.priority
        : null;
    return { origId: item.id, idx, nativeKind, nativeId, title, statusSlug, priority };
  });

  const idxByOrigId = new Map(preparedItems.map((p) => [p.origId, p.idx]));
  const preparedRels: Array<{ fromIdx: number; toIdx: number }> = [];
  for (const item of selected) {
    const fromIdx = idxByOrigId.get(item.id)!;
    for (const reqId of [...new Set(item.requires)].sort(compareText)) {
      if (reqId === item.id) continue;
      const toIdx = idxByOrigId.get(reqId);
      if (toIdx !== undefined) preparedRels.push({ fromIdx, toIdx });
    }
  }

  const fullRev = snapshot.sha && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(snapshot.sha) ? snapshot.sha : 'nohead';
  const contentHash = createHash('sha256')
    .update(JSON.stringify({ issuer, rev: fullRev, observedAt, coverage, items: preparedItems, rels: preparedRels }))
    .digest('hex');
  const captureHash = contentHash.slice(0, 16);
  const capture = `${BASE}/captures/${tracker}-${issuerHash}/${captureHash}`;
  const activity = `${capture}/activity`;
  const revBase = safeSlug(fullRev, 'nohead', screener, 64);
  const revision = safeLiteral(`${revBase}@${observedAt}#${contentHash.slice(0, 10)}`, `rev-${captureHash}`, screener, 140);

  const lines: string[] = [];
  const iri = (s: string, p: string, o: string) => lines.push(`<${s}> <${p}> <${o}> .`);
  const lit = (s: string, p: string, o: string, dt?: string) =>
    lines.push(`<${s}> <${p}> "${escapeNtLiteral(o)}"${dt ? `^^<${dt}>` : ''} .`);

  // Snapshot + Activity header (9 triples)
  iri(capture, RDF_TYPE, `${W}Snapshot`);
  lit(capture, `${W}profile`, '0.2');
  iri(capture, `${W}scope`, scope);
  iri(capture, `${W}coverage`, `${W}${coverage}`);
  lit(capture, `${W}observedAt`, observedAt, XSD_DATETIME);
  iri(capture, `${PROV}wasGeneratedBy`, activity);

  iri(activity, RDF_TYPE, `${PROV}Activity`);
  lit(activity, `${OP}sourceIdentity`, identity);
  lit(activity, `${OP}sourceRevision`, revision);

  for (const p of preparedItems) {
    const itemHandle = `${capture}/item/${p.idx + 1}`;
    const obsHandle = `${capture}/obs/${p.idx + 1}`;

    iri(itemHandle, RDF_TYPE, `${W}WorkItem`);
    iri(itemHandle, `${W}issuer`, issuer);
    lit(itemHandle, `${W}nativeId`, p.nativeId);
    lit(itemHandle, `${W}nativeKind`, p.nativeKind);

    iri(obsHandle, RDF_TYPE, `${W}Observation`);
    iri(obsHandle, `${W}snapshot`, capture);
    iri(obsHandle, `${W}context`, scope);
    iri(obsHandle, `${W}subject`, itemHandle);
    lit(obsHandle, RDFS_LABEL, p.title);
    lit(obsHandle, `${W}displayKey`, p.nativeId);
    iri(obsHandle, `${W}status`, `${BASE}/options/status/${p.statusSlug}`);
    if (p.priority !== null) {
      iri(obsHandle, `${W}priority`, `${BASE}/options/priority/P${p.priority}`);
    }
  }

  let relSeq = 0;
  for (const rel of preparedRels) {
    const relHandle = `${capture}/rel/${++relSeq}`;
    iri(relHandle, RDF_TYPE, `${W}Relation`);
    iri(relHandle, `${W}snapshot`, capture);
    iri(relHandle, `${W}context`, scope);
    iri(relHandle, `${W}from`, `${capture}/item/${rel.fromIdx + 1}`);
    iri(relHandle, `${W}to`, `${capture}/item/${rel.toIdx + 1}`);
    iri(relHandle, `${W}kind`, `${W}Requires`);
  }

  const ntriples = lines.join('\n') + '\n';
  if (ntriples.length > MAX_CHARS) {
    throw new Error(`Profile 0.2 export exceeded wire size limit (${ntriples.length} > ${MAX_CHARS} characters). Reduce --max-items.`);
  }

  return {
    ntriples,
    authority: { capture, identity, issuers: [issuer] },
    includedItems: preparedItems.length,
    totalItems: snapshot.items.length,
    tripleCount: lines.length,
    coverage,
  };
}
