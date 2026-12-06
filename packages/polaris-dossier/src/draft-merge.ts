import { isRecord } from '@syzygy/support';
import { compareInventoryCoverage } from './inventory-coverage.js';

/** Offline, deterministic merge of two independent dossier drafts of the same commit
 * (syzygy-5dhm.130, pursuit 2026-11-21b move R28 slice 1).
 *
 * Aligns claim blocks by cited-span overlap and keeps the union under one deterministic
 * outline chosen by inventory coverage count (never a model judgement). Overlapping blocks
 * with differing claims are never silently resolved: every conflict is recorded explicitly
 * for editor reconciliation, and both sides' claims are retained in the merged output. */

export type DraftSide = 'A' | 'B';

export type BlockRoot = 'introduction' | 'sections' | 'diagrams' | 'deepDives' | 'unresolved';

export const MERGE_BLOCK_ROOTS: readonly BlockRoot[] = Object.freeze([
  'introduction',
  'sections',
  'diagrams',
  'deepDives',
  'unresolved',
]);

export interface CitedSpan {
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
}

export interface ExtractedBlock {
  readonly draft: DraftSide;
  readonly blockId: string;
  readonly at: string;
  readonly root: BlockRoot;
  readonly sectionId: string | null;
  readonly sectionTitle: string | null;
  readonly label: string | null;
  readonly text: string;
  readonly citations: readonly CitedSpan[];
}

export interface OutlineScore {
  readonly thesisInventoryCovered: number | null;
  readonly totalInventoryCovered: number | null;
  readonly distinctCitedLines: number;
  readonly blockCount: number;
}

export type OutlineChoiceBasis =
  | 'inventory-thesis-coverage'
  | 'inventory-total-coverage'
  | 'cited-lines'
  | 'block-count'
  | 'tie-first';

export interface OutlineChoice {
  readonly chosen: DraftSide;
  readonly secondary: DraftSide;
  readonly basis: OutlineChoiceBasis;
  readonly scores: { readonly A: OutlineScore; readonly B: OutlineScore };
}

export type ConflictKind = 'same-span-divergent-claim' | 'overlapping-span-different-evidence';

export interface ConflictSide {
  readonly draft: DraftSide;
  readonly blockId: string;
  readonly at: string;
  readonly sectionId: string | null;
  readonly label: string | null;
  readonly text: string;
  readonly citations: readonly CitedSpan[];
}

export interface MergeConflict {
  readonly id: string;
  readonly kind: ConflictKind;
  readonly differentEvidence: boolean;
  readonly overlap: {
    readonly sharedLines: number;
    readonly jaccard: number;
    readonly sharedSpans: readonly CitedSpan[];
  };
  readonly primary: ConflictSide;
  readonly secondary: ConflictSide;
  readonly resolution: 'unresolved-for-editor';
}

export type MergedBlockOrigin =
  | 'primary-only'
  | 'secondary-only'
  | 'identical-deduplicated'
  | 'conflicting-primary'
  | 'conflicting-secondary';

export interface MergedBlock {
  readonly id: string;
  readonly origin: MergedBlockOrigin;
  readonly draft: DraftSide;
  readonly sourceBlockId: string;
  readonly deduplicatedWith: string | null;
  readonly conflictIds: readonly string[];
  readonly root: BlockRoot;
  readonly sectionId: string | null;
  readonly label: string | null;
  readonly text: string;
  readonly citations: readonly CitedSpan[];
}

export interface MergedOutlineSection {
  readonly id: string;
  readonly title: string;
  readonly origin: 'primary-outline' | 'secondary-addition';
  readonly blocks: readonly MergedBlock[];
}

export interface ClusterCoverage {
  readonly threshold: 'any' | 0.5;
  readonly primaryClusters: number;
  readonly secondaryClusters: number;
  readonly mergedClusters: number;
  readonly secondaryAddsClusters: number;
  readonly secondaryAddsShareOfPrimary: number | null;
  readonly pooledCeilingClusters: number | null;
  readonly primaryShareOfCeiling: number | null;
  readonly secondaryShareOfCeiling: number | null;
  readonly mergedShareOfCeiling: number | null;
  readonly gainOverPrimaryShareOfCeiling: number | null;
}

export interface ScalarCoverage {
  readonly primary: number;
  readonly secondary: number;
  readonly merged: number;
  readonly gainOverPrimary: number;
  readonly gainOverPrimaryShare: number | null;
  readonly pooledCeiling: number | null;
  readonly primaryShareOfCeiling: number | null;
  readonly secondaryShareOfCeiling: number | null;
  readonly mergedShareOfCeiling: number | null;
  readonly gainOverPrimaryShareOfCeiling: number | null;
}

export interface MergeCoverageReport {
  readonly distinctPaths: ScalarCoverage;
  readonly distinctCitedLines: ScalarCoverage;
  readonly clusters: {
    readonly any: ClusterCoverage;
    readonly strict: ClusterCoverage;
  };
  readonly blocks: {
    readonly primary: number;
    readonly secondary: number;
    readonly primaryOnly: number;
    readonly secondaryOnly: number;
    readonly identicalDeduplicated: number;
    readonly conflictingPairs: number;
    readonly conflictDifferentEvidence: number;
    readonly conflictSameEvidence: number;
    readonly totalMergedBlocks: number;
  };
}

export interface PooledCeilingReference {
  readonly distinctPaths?: number;
  readonly distinctCitedLines?: number;
  readonly clustersAny?: number;
  readonly clustersStrict?: number;
}

export interface MergeDraftsOptions {
  /** Independent inventory used to choose the primary outline by coverage count (R4). */
  readonly inventory?: unknown;
  /** Optional filter restricting draft A's blocks to those verified as supported. */
  readonly supportedBlockIdsA?: ReadonlySet<string>;
  /** Optional filter restricting draft B's blocks to those verified as supported. */
  readonly supportedBlockIdsB?: ReadonlySet<string>;
  /** Optional multi-run pooled ceiling figures (e.g. from R27) for ceiling-share reporting. */
  readonly pooledCeiling?: PooledCeilingReference;
}

export type DraftMergeResult =
  | { readonly ok: false; readonly reason: string }
  | {
      readonly ok: true;
      readonly commit: string | null;
      readonly outlineChoice: OutlineChoice;
      readonly outline: readonly MergedOutlineSection[];
      readonly blocks: readonly MergedBlock[];
      readonly conflicts: readonly MergeConflict[];
      readonly coverage: MergeCoverageReport;
    };

type Interval = readonly [number, number];
type IntervalMap = ReadonlyMap<string, readonly Interval[]>;

const compareCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

const safeRatio = (numerator: number, denominator: number | null): number | null =>
  denominator === null || denominator <= 0 ? null : round3(numerator / denominator);

const stringField = (record: Readonly<Record<string, unknown>>, key: string): string | null => {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
};

const positiveInt = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : null;

/** Normalize a citations array into deterministic, sorted closed spans. */
export function normalizeCitations(raw: unknown): CitedSpan[] {
  if (!Array.isArray(raw)) return [];
  const spans: CitedSpan[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const citedPath = stringField(item, 'path');
    if (citedPath === null) continue;
    const start = positiveInt(item['startLine']);
    const end = positiveInt(item['endLine']) ?? start;
    if (start === null || end === null || end < start) continue;
    spans.push({ path: citedPath, startLine: start, endLine: end });
  }
  spans.sort((a, b) =>
    compareCodeUnit(a.path, b.path) || (a.startLine - b.startLine) || (a.endLine - b.endLine),
  );
  const deduped: CitedSpan[] = [];
  for (const span of spans) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.path === span.path && prev.startLine === span.startLine && prev.endLine === span.endLine) {
      continue;
    }
    deduped.push(span);
  }
  return deduped;
}

/** Merge sorted closed spans per path into disjoint closed intervals. */
function buildIntervalMap(spans: readonly CitedSpan[]): IntervalMap {
  const byPath = new Map<string, Interval[]>();
  for (const span of spans) {
    let list = byPath.get(span.path);
    if (!list) {
      list = [];
      byPath.set(span.path, list);
    }
    list.push([span.startLine, span.endLine]);
  }
  const merged = new Map<string, readonly Interval[]>();
  for (const [citedPath, list] of byPath) {
    list.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    const out: [number, number][] = [];
    for (const [start, end] of list) {
      const last = out[out.length - 1];
      if (last && start <= last[1] + 1) {
        if (end > last[1]) last[1] = end;
      } else {
        out.push([start, end]);
      }
    }
    merged.set(citedPath, out);
  }
  return merged;
}

function countIntervalLines(map: IntervalMap): number {
  let total = 0;
  for (const intervals of map.values()) {
    for (const [start, end] of intervals) {
      total += end - start + 1;
    }
  }
  return total;
}

function intersectIntervals(a: IntervalMap, b: IntervalMap): { sharedLines: number; sharedSpans: CitedSpan[] } {
  let sharedLines = 0;
  const sharedSpans: CitedSpan[] = [];
  const paths = [...a.keys()].filter((p) => b.has(p)).sort(compareCodeUnit);
  for (const citedPath of paths) {
    const listA = a.get(citedPath)!;
    const listB = b.get(citedPath)!;
    let i = 0;
    let j = 0;
    while (i < listA.length && j < listB.length) {
      const start = Math.max(listA[i]![0], listB[j]![0]);
      const end = Math.min(listA[i]![1], listB[j]![1]);
      if (start <= end) {
        sharedLines += end - start + 1;
        sharedSpans.push({ path: citedPath, startLine: start, endLine: end });
      }
      if (listA[i]![1] < listB[j]![1]) i++;
      else j++;
    }
  }
  return { sharedLines, sharedSpans };
}

function intervalMapsEqual(a: IntervalMap, b: IntervalMap): boolean {
  if (a.size !== b.size) return false;
  for (const [citedPath, listA] of a) {
    const listB = b.get(citedPath);
    if (!listB || listA.length !== listB.length) return false;
    for (let i = 0; i < listA.length; i++) {
      if (listA[i]![0] !== listB[i]![0] || listA[i]![1] !== listB[i]![1]) return false;
    }
  }
  return true;
}

function citedLineJaccard(a: IntervalMap, linesA: number, b: IntervalMap, linesB: number): {
  sharedLines: number;
  jaccard: number;
  sharedSpans: CitedSpan[];
} {
  const { sharedLines, sharedSpans } = intersectIntervals(a, b);
  const unionLines = linesA + linesB - sharedLines;
  return {
    sharedLines,
    jaccard: unionLines === 0 ? 0 : round3(sharedLines / unionLines),
    sharedSpans,
  };
}

function extractBlockText(node: Readonly<Record<string, unknown>>): string {
  const parts: string[] = [];
  for (const key of ['text', 'statement', 'question', 'caption', 'title'] as const) {
    const value = stringField(node, key);
    if (value !== null) parts.push(value.trim());
  }
  return parts.join(' ').replace(/\s+/gu, ' ').trim();
}

function normalizeClaimText(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ').trim();
}

function commitOf(draft: unknown): string | null {
  if (!isRecord(draft)) return null;
  const pinned = draft['pinnedRevision'];
  if (typeof pinned === 'string' && pinned.length > 0) return pinned;
  if (isRecord(pinned)) return stringField(pinned, 'commit');
  return null;
}

/** Extract every cited claim block under the five reading roots in deterministic traversal order. */
export function extractCitedBlocks(
  draft: unknown,
  side: DraftSide,
  supportedBlockIds?: ReadonlySet<string>,
): ExtractedBlock[] {
  if (!isRecord(draft)) return [];
  const out: ExtractedBlock[] = [];
  let syntheticCounter = 0;

  const walk = (
    node: unknown,
    root: BlockRoot,
    at: string,
    sectionId: string | null,
    sectionTitle: string | null,
  ): void => {
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], root, `${at}[${i}]`, sectionId, sectionTitle);
      }
      return;
    }
    if (!isRecord(node)) return;

    let currentSectionId = sectionId;
    let currentSectionTitle = sectionTitle;
    if ((root === 'sections' || root === 'deepDives') && at.split('.').length === 2 && at.includes('[')) {
      currentSectionId = stringField(node, 'id') ?? sectionId;
      currentSectionTitle = stringField(node, 'title') ?? sectionTitle;
    } else if (root === 'diagrams' && currentSectionId === null) {
      currentSectionId = stringField(node, 'sectionId') ?? stringField(node, 'home') ?? null;
    }

    const citations = normalizeCitations(node['citations']);
    if (citations.length > 0) {
      const explicitId = stringField(node, 'id');
      const blockId = explicitId ?? `${side.toLowerCase()}-${root}-${++syntheticCounter}`;
      if (supportedBlockIds === undefined || (explicitId !== null && supportedBlockIds.has(explicitId))) {
        out.push({
          draft: side,
          blockId,
          at,
          root,
          sectionId: currentSectionId,
          sectionTitle: currentSectionTitle,
          label: stringField(node, 'label'),
          text: extractBlockText(node),
          citations,
        });
      }
    }

    for (const key of Object.keys(node).sort(compareCodeUnit)) {
      if (key === 'citations') continue;
      walk(node[key], root, `${at}.${key}`, currentSectionId, currentSectionTitle);
    }
  };

  for (const root of MERGE_BLOCK_ROOTS) {
    if (root in draft) {
      walk(draft[root], root, `$.${root}`, null, null);
    }
  }

  return out;
}

/** Build a thesis-only projection of a draft (introduction + understanding.proposition) for R4 inventory coverage scoring. */
function thesisProjection(draft: unknown): Record<string, unknown> {
  if (!isRecord(draft)) return {};
  const introBlocks: unknown[] = [];
  if (draft['introduction'] !== undefined) {
    introBlocks.push(draft['introduction']);
  }
  const understanding = draft['understanding'];
  if (isRecord(understanding) && Array.isArray(understanding['proposition'])) {
    for (const prop of understanding['proposition']) {
      if (isRecord(prop)) {
        introBlocks.push({
          id: prop['id'],
          text: prop['statement'] ?? prop['text'] ?? '',
          citations: prop['citations'] ?? [],
        });
      }
    }
  }
  return { introduction: introBlocks };
}

function chooseOutline(
  draftA: unknown,
  draftB: unknown,
  blocksA: readonly ExtractedBlock[],
  blocksB: readonly ExtractedBlock[],
  linesA: number,
  linesB: number,
  inventory: unknown,
): OutlineChoice {
  const hasInventory = isRecord(inventory) && Array.isArray(inventory['entries']);
  const thesisA = hasInventory ? compareInventoryCoverage(thesisProjection(draftA), inventory, () => false).counts.covered : null;
  const thesisB = hasInventory ? compareInventoryCoverage(thesisProjection(draftB), inventory, () => false).counts.covered : null;
  const totalA = hasInventory ? compareInventoryCoverage(draftA, inventory, () => false).counts.covered : null;
  const totalB = hasInventory ? compareInventoryCoverage(draftB, inventory, () => false).counts.covered : null;

  const scores = {
    A: {
      thesisInventoryCovered: thesisA,
      totalInventoryCovered: totalA,
      distinctCitedLines: linesA,
      blockCount: blocksA.length,
    },
    B: {
      thesisInventoryCovered: thesisB,
      totalInventoryCovered: totalB,
      distinctCitedLines: linesB,
      blockCount: blocksB.length,
    },
  };

  let chosen: DraftSide = 'A';
  let basis: OutlineChoiceBasis = 'tie-first';
  if (thesisA !== null && thesisB !== null && thesisA !== thesisB) {
    chosen = thesisA > thesisB ? 'A' : 'B';
    basis = 'inventory-thesis-coverage';
  } else if (totalA !== null && totalB !== null && totalA !== totalB) {
    chosen = totalA > totalB ? 'A' : 'B';
    basis = 'inventory-total-coverage';
  } else if (linesA !== linesB) {
    chosen = linesA > linesB ? 'A' : 'B';
    basis = 'cited-lines';
  } else if (blocksA.length !== blocksB.length) {
    chosen = blocksA.length > blocksB.length ? 'A' : 'B';
    basis = 'block-count';
  }

  return {
    chosen,
    secondary: chosen === 'A' ? 'B' : 'A',
    basis,
    scores,
  };
}

interface IndexedBlock {
  readonly block: ExtractedBlock;
  readonly intervals: IntervalMap;
  readonly lineCount: number;
  readonly paths: ReadonlySet<string>;
}

function indexBlock(block: ExtractedBlock): IndexedBlock {
  const intervals = buildIntervalMap(block.citations);
  return {
    block,
    intervals,
    lineCount: countIntervalLines(intervals),
    paths: new Set(intervals.keys()),
  };
}

/** R27-compatible union-find clustering across two drafts at threshold 'any' or 0.5.
 * Items of the same draft never join directly; items of different drafts join when their
 * cited-line overlap meets the threshold. */
function computeClusterCoverage(
  primary: readonly IndexedBlock[],
  secondary: readonly IndexedBlock[],
  threshold: 'any' | 0.5,
  pooledCeilingClusters: number | null,
): ClusterCoverage {
  const flat: readonly { readonly side: 'primary' | 'secondary'; readonly item: IndexedBlock }[] = [
    ...primary.map((item) => ({ side: 'primary' as const, item })),
    ...secondary.map((item) => ({ side: 'secondary' as const, item })),
  ];
  const parent = flat.map((_, idx) => idx);
  const find = (i: number): number => {
    let cur = i;
    while (parent[cur] !== cur) {
      parent[cur] = parent[parent[cur]!]!;
      cur = parent[cur]!;
    }
    return cur;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  // Pre-index primary blocks by cited path to avoid O(N*M) full scan on disjoint paths.
  const primaryByPath = new Map<string, number[]>();
  for (let i = 0; i < primary.length; i++) {
    for (const citedPath of primary[i]!.paths) {
      let bucket = primaryByPath.get(citedPath);
      if (!bucket) {
        bucket = [];
        primaryByPath.set(citedPath, bucket);
      }
      bucket.push(i);
    }
  }

  for (let j = 0; j < secondary.length; j++) {
    const sec = secondary[j]!;
    const candidates = new Set<number>();
    for (const citedPath of sec.paths) {
      const bucket = primaryByPath.get(citedPath);
      if (bucket) {
        for (const i of bucket) candidates.add(i);
      }
    }
    for (const i of candidates) {
      const pri = primary[i]!;
      const { sharedLines } = intersectIntervals(pri.intervals, sec.intervals);
      if (sharedLines === 0) continue;
      if (threshold === 'any') {
        union(i, primary.length + j);
      } else {
        const unionLines = pri.lineCount + sec.lineCount - sharedLines;
        if (unionLines > 0 && sharedLines / unionLines >= threshold) {
          union(i, primary.length + j);
        }
      }
    }
  }

  const allClusters = new Set<number>();
  const primaryClusterSet = new Set<number>();
  const secondaryClusterSet = new Set<number>();
  for (let idx = 0; idx < flat.length; idx++) {
    const root = find(idx);
    allClusters.add(root);
    if (flat[idx]!.side === 'primary') primaryClusterSet.add(root);
    else secondaryClusterSet.add(root);
  }

  const primaryClusters = primaryClusterSet.size;
  const secondaryClusters = secondaryClusterSet.size;
  const mergedClusters = allClusters.size;
  const secondaryAddsClusters = mergedClusters - primaryClusters;

  const primaryShare = safeRatio(primaryClusters, pooledCeilingClusters);
  const secondaryShare = safeRatio(secondaryClusters, pooledCeilingClusters);
  const mergedShare = safeRatio(mergedClusters, pooledCeilingClusters);

  return {
    threshold,
    primaryClusters,
    secondaryClusters,
    mergedClusters,
    secondaryAddsClusters,
    secondaryAddsShareOfPrimary: safeRatio(secondaryAddsClusters, primaryClusters),
    pooledCeilingClusters,
    primaryShareOfCeiling: primaryShare,
    secondaryShareOfCeiling: secondaryShare,
    mergedShareOfCeiling: mergedShare,
    gainOverPrimaryShareOfCeiling:
      primaryShare !== null && mergedShare !== null ? round3(mergedShare - primaryShare) : null,
  };
}

function computeScalarCoverage(
  primary: number,
  secondary: number,
  merged: number,
  pooledCeiling: number | null,
): ScalarCoverage {
  const gain = merged - primary;
  const primaryShare = safeRatio(primary, pooledCeiling);
  const secondaryShare = safeRatio(secondary, pooledCeiling);
  const mergedShare = safeRatio(merged, pooledCeiling);
  return {
    primary,
    secondary,
    merged,
    gainOverPrimary: gain,
    gainOverPrimaryShare: safeRatio(gain, primary),
    pooledCeiling,
    primaryShareOfCeiling: primaryShare,
    secondaryShareOfCeiling: secondaryShare,
    mergedShareOfCeiling: mergedShare,
    gainOverPrimaryShareOfCeiling:
      primaryShare !== null && mergedShare !== null ? round3(mergedShare - primaryShare) : null,
  };
}

function collectAllCitedSpans(blocks: readonly ExtractedBlock[]): CitedSpan[] {
  const out: CitedSpan[] = [];
  for (const block of blocks) {
    for (const span of block.citations) out.push(span);
  }
  return out;
}

function extractPrimarySections(draft: unknown): { readonly id: string; readonly title: string }[] {
  if (!isRecord(draft) || !Array.isArray(draft['sections'])) return [];
  const out: { readonly id: string; readonly title: string }[] = [];
  for (let i = 0; i < draft['sections'].length; i++) {
    const sec = draft['sections'][i];
    if (!isRecord(sec)) continue;
    const id = stringField(sec, 'id') ?? `section-${i + 1}`;
    const title = stringField(sec, 'title') ?? id;
    out.push({ id, title });
  }
  return out;
}

/** Merge two independent drafts of the same commit deterministically. */
export function mergeDrafts(
  draftA: unknown,
  draftB: unknown,
  options: MergeDraftsOptions = {},
): DraftMergeResult {
  if (!isRecord(draftA) || !isRecord(draftB)) {
    return { ok: false, reason: 'both drafts must be JSON objects' };
  }

  const commitA = commitOf(draftA);
  const commitB = commitOf(draftB);
  if (commitA !== null && commitB !== null && commitA !== commitB) {
    return {
      ok: false,
      reason: `drafts target different commits (${commitA} vs ${commitB}); offline merge requires the same commit`,
    };
  }
  const commit = commitA ?? commitB;

  const blocksA = extractCitedBlocks(draftA, 'A', options.supportedBlockIdsA);
  const blocksB = extractCitedBlocks(draftB, 'B', options.supportedBlockIdsB);

  const linesMapA = buildIntervalMap(collectAllCitedSpans(blocksA));
  const linesMapB = buildIntervalMap(collectAllCitedSpans(blocksB));
  const distinctLinesA = countIntervalLines(linesMapA);
  const distinctLinesB = countIntervalLines(linesMapB);

  const outlineChoice = chooseOutline(draftA, draftB, blocksA, blocksB, distinctLinesA, distinctLinesB, options.inventory);
  const primaryDraft = outlineChoice.chosen === 'A' ? draftA : draftB;
  const primaryBlocks = outlineChoice.chosen === 'A' ? blocksA : blocksB;
  const secondaryBlocks = outlineChoice.chosen === 'A' ? blocksB : blocksA;

  const indexedPrimary = primaryBlocks.map(indexBlock);
  const indexedSecondary = secondaryBlocks.map(indexBlock);

  // Pre-index primary blocks by cited path for fast overlap lookup.
  const primaryByPath = new Map<string, number[]>();
  for (let i = 0; i < indexedPrimary.length; i++) {
    for (const citedPath of indexedPrimary[i]!.paths) {
      let bucket = primaryByPath.get(citedPath);
      if (!bucket) {
        bucket = [];
        primaryByPath.set(citedPath, bucket);
      }
      bucket.push(i);
    }
  }

  // Track which primary blocks are deduplicated or involved in conflicts.
  const primaryDeduplicatedWith = new Map<number, string[]>();
  const primaryDeduplicatedCitations = new Map<number, CitedSpan[]>();
  const primaryConflictIds = new Map<number, string[]>();
  const conflicts: MergeConflict[] = [];
  const secondaryOnlyBlocks: ExtractedBlock[] = [];
  const conflictingSecondaryBlocks: { readonly block: ExtractedBlock; readonly primaryIndex: number; readonly conflictId: string }[] = [];

  for (const sec of indexedSecondary) {
    const candidateIndices = new Set<number>();
    for (const citedPath of sec.paths) {
      const bucket = primaryByPath.get(citedPath);
      if (bucket) {
        for (const idx of bucket) candidateIndices.add(idx);
      }
    }

    let bestIndex = -1;
    let bestOverlap = { sharedLines: 0, jaccard: 0, sharedSpans: [] as CitedSpan[] };
    const sortedCandidates = [...candidateIndices].sort((a, b) => a - b);
    for (const idx of sortedCandidates) {
      const pri = indexedPrimary[idx]!;
      const overlap = citedLineJaccard(pri.intervals, pri.lineCount, sec.intervals, sec.lineCount);
      if (overlap.sharedLines === 0) continue;
      if (
        bestIndex === -1
        || overlap.jaccard > bestOverlap.jaccard
        || (overlap.jaccard === bestOverlap.jaccard && overlap.sharedLines > bestOverlap.sharedLines)
      ) {
        bestIndex = idx;
        bestOverlap = overlap;
      }
    }

    if (bestIndex === -1) {
      secondaryOnlyBlocks.push(sec.block);
      continue;
    }

    const pri = indexedPrimary[bestIndex]!;
    const sameText = normalizeClaimText(pri.block.text) === normalizeClaimText(sec.block.text);
    const sameLabel = pri.block.label === sec.block.label;
    const sameEvidence = intervalMapsEqual(pri.intervals, sec.intervals);

    if (sameText && sameLabel) {
      const list = primaryDeduplicatedWith.get(bestIndex) ?? [];
      list.push(sec.block.blockId);
      primaryDeduplicatedWith.set(bestIndex, list);
      const extraCites = primaryDeduplicatedCitations.get(bestIndex) ?? [];
      for (const span of sec.block.citations) extraCites.push(span);
      primaryDeduplicatedCitations.set(bestIndex, extraCites);
      continue;
    }

    // Divergent claim over overlapping spans: record explicit conflict and keep both sides.
    const conflictId = `conflict-${conflicts.length + 1}`;
    const differentEvidence = !sameEvidence;
    const kind: ConflictKind = differentEvidence
      ? 'overlapping-span-different-evidence'
      : 'same-span-divergent-claim';

    conflicts.push({
      id: conflictId,
      kind,
      differentEvidence,
      overlap: bestOverlap,
      primary: {
        draft: pri.block.draft,
        blockId: pri.block.blockId,
        at: pri.block.at,
        sectionId: pri.block.sectionId,
        label: pri.block.label,
        text: pri.block.text,
        citations: pri.block.citations,
      },
      secondary: {
        draft: sec.block.draft,
        blockId: sec.block.blockId,
        at: sec.block.at,
        sectionId: sec.block.sectionId,
        label: sec.block.label,
        text: sec.block.text,
        citations: sec.block.citations,
      },
      resolution: 'unresolved-for-editor',
    });

    const pConflicts = primaryConflictIds.get(bestIndex) ?? [];
    pConflicts.push(conflictId);
    primaryConflictIds.set(bestIndex, pConflicts);
    conflictingSecondaryBlocks.push({ block: sec.block, primaryIndex: bestIndex, conflictId });
  }

  // Assemble merged blocks under the primary outline.
  const primarySectionDefs = extractPrimarySections(primaryDraft);
  const sectionOrder: { id: string; title: string; origin: 'primary-outline' | 'secondary-addition'; blocks: MergedBlock[] }[] = [
    { id: '__introduction__', title: 'Introduction', origin: 'primary-outline', blocks: [] },
    ...primarySectionDefs.map((s) => ({ id: s.id, title: s.title, origin: 'primary-outline' as const, blocks: [] })),
    { id: '__unresolved__', title: 'Unresolved', origin: 'primary-outline', blocks: [] },
  ];
  const sectionById = new Map(sectionOrder.map((s) => [s.id, s]));

  // Track which cited paths each primary section covers, for placing secondary-only blocks.
  const sectionPaths = new Map<string, Set<string>>();
  for (const s of sectionOrder) sectionPaths.set(s.id, new Set());

  const placeInSection = (targetSectionId: string, mergedBlock: MergedBlock): void => {
    const bucket = sectionById.get(targetSectionId);
    if (bucket) {
      bucket.blocks.push(mergedBlock);
      return;
    }
    let fallback = sectionById.get('__secondary_additions__');
    if (!fallback) {
      fallback = {
        id: '__secondary_additions__',
        title: 'Additional Supported Claims (Secondary Draft)',
        origin: 'secondary-addition',
        blocks: [],
      };
      sectionOrder.push(fallback);
      sectionById.set(fallback.id, fallback);
    }
    fallback.blocks.push(mergedBlock);
  };

  const resolvePrimaryBucketId = (block: ExtractedBlock): string => {
    if (block.root === 'introduction') return '__introduction__';
    if (block.root === 'unresolved') return '__unresolved__';
    if (block.sectionId !== null && sectionById.has(block.sectionId)) return block.sectionId;
    return primarySectionDefs[0]?.id ?? '__introduction__';
  };

  const allMergedBlocks: MergedBlock[] = [];
  let primaryOnlyCount = 0;
  let identicalDeduplicatedCount = 0;

  for (let i = 0; i < primaryBlocks.length; i++) {
    const pri = primaryBlocks[i]!;
    const dedup = primaryDeduplicatedWith.get(i);
    const conflictIds = primaryConflictIds.get(i) ?? [];
    let origin: MergedBlockOrigin = 'primary-only';
    if (conflictIds.length > 0) {
      origin = 'conflicting-primary';
    } else if (dedup && dedup.length > 0) {
      origin = 'identical-deduplicated';
      identicalDeduplicatedCount += dedup.length;
    } else {
      primaryOnlyCount++;
    }

    const bucketId = resolvePrimaryBucketId(pri);
    const extraCites = primaryDeduplicatedCitations.get(i);
    const mergedCitations = extraCites && extraCites.length > 0
      ? normalizeCitations([...pri.citations, ...extraCites])
      : pri.citations;
    const mergedBlock: MergedBlock = {
      id: `${pri.draft.toLowerCase()}:${pri.blockId}`,
      origin,
      draft: pri.draft,
      sourceBlockId: pri.blockId,
      deduplicatedWith: dedup && dedup.length > 0 ? dedup.join(',') : null,
      conflictIds,
      root: pri.root,
      sectionId: pri.sectionId,
      label: pri.label,
      text: pri.text,
      citations: mergedCitations,
    };
    allMergedBlocks.push(mergedBlock);
    placeInSection(bucketId, mergedBlock);

    const pathSet = sectionPaths.get(bucketId);
    if (pathSet) {
      for (const span of pri.citations) pathSet.add(span.path);
    }
  }

  // Place conflicting secondary blocks right beside their conflicting primary block's section.
  for (const item of conflictingSecondaryBlocks) {
    const primaryBucketId = resolvePrimaryBucketId(primaryBlocks[item.primaryIndex]!);
    const mergedBlock: MergedBlock = {
      id: `${item.block.draft.toLowerCase()}:${item.block.blockId}`,
      origin: 'conflicting-secondary',
      draft: item.block.draft,
      sourceBlockId: item.block.blockId,
      deduplicatedWith: null,
      conflictIds: [item.conflictId],
      root: item.block.root,
      sectionId: primaryBucketId.startsWith('__') ? item.block.sectionId : primaryBucketId,
      label: item.block.label,
      text: item.block.text,
      citations: item.block.citations,
    };
    allMergedBlocks.push(mergedBlock);
    placeInSection(primaryBucketId, mergedBlock);
  }

  // Place secondary-only blocks into the primary section with highest cited-path overlap, or secondary additions.
  for (const secBlock of secondaryOnlyBlocks) {
    let targetBucketId = '__secondary_additions__';
    if (secBlock.root === 'unresolved') {
      targetBucketId = '__unresolved__';
    } else {
      let bestShared = 0;
      const blockPaths = new Set(secBlock.citations.map((c) => c.path));
      for (const sec of primarySectionDefs) {
        const paths = sectionPaths.get(sec.id);
        if (!paths) continue;
        let shared = 0;
        for (const p of blockPaths) {
          if (paths.has(p)) shared++;
        }
        if (shared > bestShared) {
          bestShared = shared;
          targetBucketId = sec.id;
        }
      }
    }

    const mergedBlock: MergedBlock = {
      id: `${secBlock.draft.toLowerCase()}:${secBlock.blockId}`,
      origin: 'secondary-only',
      draft: secBlock.draft,
      sourceBlockId: secBlock.blockId,
      deduplicatedWith: null,
      conflictIds: [],
      root: secBlock.root,
      sectionId: targetBucketId.startsWith('__') ? secBlock.sectionId : targetBucketId,
      label: secBlock.label,
      text: secBlock.text,
      citations: secBlock.citations,
    };
    allMergedBlocks.push(mergedBlock);
    placeInSection(targetBucketId, mergedBlock);
  }

  const outline: MergedOutlineSection[] = sectionOrder.filter((s) => s.blocks.length > 0);

  // Coverage report
  const primaryIntervalMap = buildIntervalMap(collectAllCitedSpans(primaryBlocks));
  const secondaryIntervalMap = buildIntervalMap(collectAllCitedSpans(secondaryBlocks));
  const mergedIntervalMap = buildIntervalMap(collectAllCitedSpans([...primaryBlocks, ...secondaryBlocks]));

  const ceiling = options.pooledCeiling ?? {};
  const distinctPaths = computeScalarCoverage(
    primaryIntervalMap.size,
    secondaryIntervalMap.size,
    mergedIntervalMap.size,
    ceiling.distinctPaths ?? null,
  );
  const distinctCitedLines = computeScalarCoverage(
    countIntervalLines(primaryIntervalMap),
    countIntervalLines(secondaryIntervalMap),
    countIntervalLines(mergedIntervalMap),
    ceiling.distinctCitedLines ?? null,
  );

  const clustersAny = computeClusterCoverage(indexedPrimary, indexedSecondary, 'any', ceiling.clustersAny ?? null);
  const clustersStrict = computeClusterCoverage(indexedPrimary, indexedSecondary, 0.5, ceiling.clustersStrict ?? null);

  const conflictDifferentEvidence = conflicts.filter((c) => c.differentEvidence).length;
  const conflictSameEvidence = conflicts.length - conflictDifferentEvidence;

  return {
    ok: true,
    commit,
    outlineChoice,
    outline,
    blocks: allMergedBlocks,
    conflicts,
    coverage: {
      distinctPaths,
      distinctCitedLines,
      clusters: { any: clustersAny, strict: clustersStrict },
      blocks: {
        primary: primaryBlocks.length,
        secondary: secondaryBlocks.length,
        primaryOnly: primaryOnlyCount,
        secondaryOnly: secondaryOnlyBlocks.length,
        identicalDeduplicated: identicalDeduplicatedCount,
        conflictingPairs: conflicts.length,
        conflictDifferentEvidence,
        conflictSameEvidence,
        totalMergedBlocks: allMergedBlocks.length,
      },
    },
  };
}
