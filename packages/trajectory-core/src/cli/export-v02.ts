import { createHash } from 'node:crypto';
import { buildDependencyIndex, isClosed, type DependencyIndex } from '../core/graph.js';
import { compareText, isTrackerUnavailable, prioritySortKey, type TrajectorySnapshot, type WorkItem } from '../core/types.js';
import { createScreener, type Screener } from './screen.js';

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
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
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
 * - Uses display-name-independent issuer identity when repoUrl is present, durable `nativeKind`
 *   ('beads-item' / 'issue' / 'pr'), and slice-bound capture IRI + sourceRevision so different
 *   `--max-items` slices or repeated captures never collide.
 */
export function exportProfile02(
  snapshot: TrajectorySnapshot,
  options?: { maxItems?: number; index?: DependencyIndex },
): Profile02Export {
  const screener = createScreener();
  const limit = Math.max(1, Math.min(MAX_ITEMS, options?.maxItems ?? 50));

  const parsedAt = Date.parse(snapshot.at);
  if (!Number.isFinite(parsedAt)) {
    throw new Error('Invalid snapshot.at timestamp for Profile 0.2 export.');
  }
  const observedAt = new Date(parsedAt).toISOString();

  // Prioritize live blockers/decisions, then other live items, then recently closed items.
  const index = options?.index ?? buildDependencyIndex(snapshot.items);
  const liveOrder = new Map<string, number>();
  index.queue.forEach((item, idx) => liveOrder.set(item.id, idx));
  const ranked: WorkItem[] = [...snapshot.items].sort((a, b) => {
    const aClosed = isClosed(a) ? 1 : 0;
    const bClosed = isClosed(b) ? 1 : 0;
    if (aClosed !== bClosed) return aClosed - bClosed;
    if (!aClosed) {
      const qa = liveOrder.get(a.id) ?? 1e9;
      const qb = liveOrder.get(b.id) ?? 1e9;
      if (qa !== qb) return qa - qb;
      return prioritySortKey(a.priority) - prioritySortKey(b.priority) || compareText(a.id, b.id);
    }
    return compareText(b.closed ?? b.created ?? '', a.closed ?? a.created ?? '') || compareText(a.id, b.id);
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
    const validPrio = item.priority !== null && Number.isInteger(item.priority) && item.priority >= 0 && item.priority <= 9999;
    const itemTriples = validPrio ? 12 : 11;
    const cost = itemTriples + addedEdges * 6;
    if (tripleBudget + cost > MAX_TRIPLES) break;
    selected.push(item);
    selectedSet.add(item.id);
    tripleBudget += cost;
  }

  const tracker = safeSlug(snapshot.project.tracker, 'tracker', screener, 24);
  // Stable issuer & scope: derive from repoUrl + tracker when repoUrl exists so display-name renames never shift canonical IDs.
  const issuerSeed = snapshot.project.repoUrl
    ? `url\0${snapshot.project.repoUrl}\0${snapshot.project.tracker}`
    : `name\0${snapshot.project.name}\0${snapshot.project.tracker}`;
  const issuerHash = createHash('sha256').update(issuerSeed).digest('hex').slice(0, 16);
  const sliceHash = createHash('sha256').update(selected.map((i) => i.id).join('\0')).digest('hex').slice(0, 8);
  const captureHash = createHash('sha256')
    .update(`${issuerSeed}\0${snapshot.digest ?? ''}\0${observedAt}\0${selected.length}\0${sliceHash}`)
    .digest('hex')
    .slice(0, 16);

  const capture = `${BASE}/captures/${tracker}-${issuerHash}/${captureHash}`;
  const activity = `${capture}/activity`;
  const scope = `${BASE}/scopes/${tracker}/${issuerHash}`;
  const issuer = `${BASE}/issuers/${tracker}/${issuerHash}`;
  const identity = safeLiteral(`${tracker}-${issuerHash}`, `${tracker}-${issuerHash}`, screener, 80);
  const revBase = safeSlug(snapshot.sha || snapshot.digest || 'unknown', 'unknown', screener, 40);
  const sliceSuffix = selected.length < snapshot.items.length ? `#s${selected.length}-${sliceHash}` : '';
  const revision = safeLiteral(`${revBase}@${observedAt}${sliceSuffix}`, `rev-${captureHash}`, screener, 140);

  const trackerUnavailable = isTrackerUnavailable(snapshot.coverage.trackerStatus);
  const coverage: Profile02Export['coverage'] = trackerUnavailable
    ? 'Unknown'
    : snapshot.coverage.populationComplete &&
        snapshot.coverage.unresolvedRequiresCount === 0 &&
        selected.length === snapshot.items.length
      ? 'Complete'
      : 'Partial';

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

  const handleById = new Map<string, string>();
  const usedBindings = new Set<string>();
  selected.forEach((item, idx) => {
    const itemHandle = `${capture}/item/${idx + 1}`;
    const obsHandle = `${capture}/obs/${idx + 1}`;
    handleById.set(item.id, itemHandle);

    const defaultNative = snapshot.project.tracker === 'beads' ? 'beads-item' : item.kind;
    const nativeKind = safeLiteral(item.nativeKind ?? defaultNative, 'work-item', screener, 64);
    let nativeId = safeLiteral(item.id, `item-${idx + 1}`, screener, 128);
    // Guarantee unique (nativeKind, nativeId) binding even after fallback/whitespace normalization.
    let bindKey = `${nativeKind}\0${nativeId}`;
    if (usedBindings.has(bindKey)) {
      const suffix = createHash('sha256').update(`${idx}:${item.id}`).digest('hex').slice(0, 8);
      nativeId = `${nativeId.slice(0, 118)}-${suffix}`;
      bindKey = `${nativeKind}\0${nativeId}`;
    }
    usedBindings.add(bindKey);

    const title = item.titleWithheld ? 'Title withheld' : safeLiteral(item.name, 'Title withheld', screener, 320);
    const statusSlug = safeSlug(item.status || 'unknown', 'unknown', screener, 32);

    iri(itemHandle, RDF_TYPE, `${W}WorkItem`);
    iri(itemHandle, `${W}issuer`, issuer);
    lit(itemHandle, `${W}nativeId`, nativeId);
    lit(itemHandle, `${W}nativeKind`, nativeKind);

    iri(obsHandle, RDF_TYPE, `${W}Observation`);
    iri(obsHandle, `${W}snapshot`, capture);
    iri(obsHandle, `${W}context`, scope);
    iri(obsHandle, `${W}subject`, itemHandle);
    lit(obsHandle, RDFS_LABEL, title);
    lit(obsHandle, `${W}displayKey`, nativeId);
    iri(obsHandle, `${W}status`, `${BASE}/options/status/${statusSlug}`);
    if (item.priority !== null && Number.isInteger(item.priority) && item.priority >= 0 && item.priority <= 9999) {
      iri(obsHandle, `${W}priority`, `${BASE}/options/priority/P${item.priority}`);
    }
  });

  let relSeq = 0;
  for (const item of selected) {
    const from = handleById.get(item.id)!;
    for (const reqId of new Set(item.requires)) {
      if (reqId === item.id) continue;
      const to = handleById.get(reqId);
      if (!to) continue;
      const relHandle = `${capture}/rel/${++relSeq}`;
      iri(relHandle, RDF_TYPE, `${W}Relation`);
      iri(relHandle, `${W}snapshot`, capture);
      iri(relHandle, `${W}context`, scope);
      iri(relHandle, `${W}from`, from);
      iri(relHandle, `${W}to`, to);
      iri(relHandle, `${W}kind`, `${W}Requires`);
    }
  }

  const ntriples = lines.join('\n') + '\n';
  if (ntriples.length > MAX_CHARS) {
    throw new Error(`Profile 0.2 export exceeded wire size limit (${ntriples.length} > ${MAX_CHARS} characters). Reduce --max-items.`);
  }

  return {
    ntriples,
    authority: { capture, identity, issuers: [issuer] },
    includedItems: selected.length,
    totalItems: snapshot.items.length,
    tripleCount: lines.length,
    coverage,
  };
}
