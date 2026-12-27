import {
  compareText,
  isOpenWork,
  isUnknownStatus,
  normalizeWorkStatus,
  prioritySortKey,
  type DependencyCoverageState,
  type WorkItem,
} from './types.js';

export function isClosed(item: Pick<WorkItem, 'closed' | 'status'>): boolean {
  return Boolean(item.closed) || normalizeWorkStatus(item.status) === 'closed';
}

function mixHash(h: number, text: string): number {
  let out = h;
  for (let i = 0; i < text.length; i++) {
    out ^= text.charCodeAt(i);
    out = Math.imul(out, 16777619) >>> 0;
  }
  out ^= 0xff;
  return Math.imul(out, 16777619) >>> 0;
}

/** Fast fingerprint over graph & presentation fields so reused indexes detect in-place mutations and object replacement (ASR-09 / Codex R2-04). */
function computeGraphFingerprint(items: readonly WorkItem[]): number {
  let h = 2166136261 >>> 0;
  h = mixHash(h, String(items.length));
  for (const item of items) {
    h = mixHash(h, item.id);
    h = mixHash(h, normalizeWorkStatus(item.status));
    h = mixHash(h, item.closed ?? '');
    h = mixHash(h, item.kind);
    h = mixHash(h, item.titleWithheld ? '\x01W' : item.titleMissing ? '\x01M' : item.name);
    h = mixHash(h, item.parent ?? '');
    h = mixHash(h, String(item.area));
    h = mixHash(h, String(item.ready));
    h = mixHash(h, String(item.priority ?? ''));
    h = mixHash(h, String(item.unresolvedRequires ?? 0));
    h = mixHash(h, String(item.requires.length));
    for (const r of item.requires) h = mixHash(h, r);
  }
  return h;
}

export interface DependencyIndex {
  /** Bound snapshot items reference and structural fingerprint preventing stale reuse after in-place mutation (ASR-09). */
  readonly itemsRef: readonly WorkItem[];
  readonly itemCount: number;
  readonly fingerprint: number;
  byId: Map<string, WorkItem>;
  live: WorkItem[];
  closed: WorkItem[];
  /** Live direct dependents of each confirmed non-closed, non-unknown live item ID (includes deferred dependents for inspection). */
  childrenById: Map<string, WorkItem[]>;
  /** Confirmed live (non-closed, non-unknown) direct prerequisites of each live item ID (includes deferred prerequisites). */
  pendingById: Map<string, WorkItem[]>;
  /** Local direct prerequisites whose tracker status is unknown (uncertain risk, distinct from confirmed blocking; R3-10). */
  unknownPendingById: Map<string, WorkItem[]>;
  /** Live items citing a local unknown-status item as a prerequisite, or unknown-status items citing a known item (R3-10 / R4-06). */
  unknownChildrenById: Map<string, WorkItem[]>;
  /** Live item IDs with >= 1 direct or transitive unknown-status downstream record (or citing record of an unknown-status item; R5-09 / Claude Low #1). */
  unknownDownstreamIds: Set<string>;
  /** Count of confirmed open (non-deferred, non-unknown) direct dependents whose sole prerequisite is this item ID (R5-10). */
  clearsById: Map<string, number>;
  /** Count of distinct transitive confirmed open (non-deferred, non-unknown) dependents of each live item ID (cycle-safe; R5-10). */
  reachCountById: Map<string, number>;
  /** Sorted queue: decisions, blocked/waiting/unresolved items, or items with at least one live dependent. */
  queue: WorkItem[];
  /** Blocked live items with zero confirmed live local prerequisites and zero unresolved/unknown links. */
  unlinkedBlocked: WorkItem[];
  /** Total detected back-edges among confirmed live blocking edges. */
  cycleCount: number;
}

/**
 * True when a live item cites >= 1 blocking prerequisite outside the loaded capture OR a local prerequisite
 * whose tracker status is unknown (uncertain risk, distinct from confirmed blocking; R2-10 / R3-10).
 */
export function hasUnresolvedDependency(
  item: Pick<WorkItem, 'id' | 'closed' | 'status' | 'unresolvedRequires'>,
  index?: Pick<DependencyIndex, 'unknownPendingById'>,
): boolean {
  return (
    !isClosed(item) &&
    ((item.unresolvedRequires ?? 0) > 0 || (index?.unknownPendingById.get(item.id)?.length ?? 0) > 0)
  );
}

/** Verify a caller-supplied `DependencyIndex` matches `items` by length and current graph+presentation fingerprint (ASR-09 / Codex R2-04). */
export function isDependencyIndexFresh(
  index: DependencyIndex | undefined,
  items: readonly WorkItem[],
): index is DependencyIndex {
  return Boolean(
    index &&
    index.itemCount === items.length &&
    index.fingerprint === computeGraphFingerprint(items),
  );
}

/**
 * Single authoritative confirmed-blocking predicate matching trajectory/SKILL.md:
 * blocked iff the tracker marks it blocked OR at least one required local item is confirmed live/open (non-unknown).
 * Unresolved external links and unknown-status prerequisites stay separate (`hasUnresolvedDependency`, R2-10 / R3-10 / ASR-05).
 */
export function isBlocked(item: WorkItem, index: Pick<DependencyIndex, 'pendingById'>): boolean {
  const s = normalizeWorkStatus(item.status);
  return (
    !isClosed(item) &&
    s !== 'unknown' &&
    (s === 'blocked' || (index.pendingById.get(item.id)?.length ?? 0) > 0)
  );
}

/**
 * Single authoritative readiness predicate matching trajectory/SKILL.md ("Accepted, and nothing recorded stands in its way", R3-08 / S-03 / S-05).
 * Requires complete inventory + dependency coverage, tracker `ready === true`, accepted `open` status, and zero confirmed or uncertain prerequisites.
 */
export function isReadyToStart(
  item: WorkItem,
  index: Pick<DependencyIndex, 'pendingById' | 'unknownPendingById'>,
  depCoverage: DependencyCoverageState = 'complete',
): boolean {
  if (depCoverage !== 'complete') return false;
  if (item.ready !== true) return false;
  if (normalizeWorkStatus(item.status) !== 'open') return false;
  return !isBlocked(item, index) && !hasUnresolvedDependency(item, index);
}

/**
 * True when the raw tracker marked a non-epic item `ready: true`, yet recorded constraints, status,
 * or incomplete dependency/inventory coverage disqualify it from being ready to start (R3-08 / S-03).
 */
export function hasReadinessConflict(
  item: WorkItem,
  index: Pick<DependencyIndex, 'pendingById' | 'unknownPendingById'>,
  depCoverage: DependencyCoverageState = 'complete',
): boolean {
  if (isClosed(item) || item.kind === 'epic' || item.ready !== true) return false;
  const s = normalizeWorkStatus(item.status);
  if (s === 'in_progress' || s === 'review') return false;
  return !isReadyToStart(item, index, depCoverage);
}

function popcount32(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/**
 * Exact transitive reach counts over any directed graph (cyclic or acyclic) via
 * iterative Tarjan SCC condensation + striped 32-bit bitset DP restricted to active
 * vertices participating in >= 1 edge (so large mostly isolated graphs stay O(V_active)).
 */
function computeReachCounts(liveCount: number, adj: number[][], countedMask: Uint8Array): Int32Array {
  const reach = new Int32Array(liveCount);
  if (liveCount === 0) return reach;

  // Compact to only vertices with in-degree > 0 or out-degree > 0.
  const activeFlag = new Uint8Array(liveCount);
  for (let v = 0; v < liveCount; v++) {
    const edges = adj[v]!;
    if (edges.length > 0) {
      activeFlag[v] = 1;
      for (const w of edges) activeFlag[w] = 1;
    }
  }
  const activeOrig: number[] = [];
  const origToCompact = new Int32Array(liveCount).fill(-1);
  for (let v = 0; v < liveCount; v++) {
    if (activeFlag[v]) {
      origToCompact[v] = activeOrig.length;
      activeOrig.push(v);
    }
  }
  const n = activeOrig.length;
  if (n === 0) return reach;

  const cAdj: number[][] = Array.from({ length: n }, (_, ci) => adj[activeOrig[ci]!]!.map((w) => origToCompact[w]!));

  // Iterative Tarjan SCC algorithm (emits SCCs in reverse topological order: sinks first).
  const index = new Int32Array(n).fill(-1);
  const lowlink = new Int32Array(n);
  const onStack = new Uint8Array(n);
  const tarjanStack: number[] = [];
  const sccOf = new Int32Array(n).fill(-1);
  let nextIndex = 0;
  let sccCount = 0;

  const callNode: number[] = [];
  const callEdge: number[] = [];

  for (let start = 0; start < n; start++) {
    if (index[start] !== -1) continue;
    index[start] = lowlink[start] = nextIndex++;
    tarjanStack.push(start);
    onStack[start] = 1;
    callNode.push(start);
    callEdge.push(0);

    while (callNode.length > 0) {
      const depth = callNode.length - 1;
      const v = callNode[depth]!;
      const ei = callEdge[depth]!;
      const edges = cAdj[v]!;
      if (ei < edges.length) {
        callEdge[depth] = ei + 1;
        const w = edges[ei]!;
        if (index[w] === -1) {
          index[w] = lowlink[w] = nextIndex++;
          tarjanStack.push(w);
          onStack[w] = 1;
          callNode.push(w);
          callEdge.push(0);
        } else if (onStack[w]) {
          if (index[w]! < lowlink[v]!) lowlink[v] = index[w]!;
        }
      } else {
        callNode.pop();
        callEdge.pop();
        if (callNode.length > 0) {
          const parent = callNode[callNode.length - 1]!;
          if (lowlink[v]! < lowlink[parent]!) lowlink[parent] = lowlink[v]!;
        }
        if (lowlink[v] === index[v]) {
          while (true) {
            const w = tarjanStack.pop()!;
            onStack[w] = 0;
            sccOf[w] = sccCount;
            if (w === v) break;
          }
          sccCount++;
        }
      }
    }
  }

  // Condensed DAG adjacency (deduplicated per SCC). Because Tarjan emits sinks first,
  // every edge c -> d in the condensed DAG satisfies d < c.
  const sccNodes: number[][] = Array.from({ length: sccCount }, () => []);
  const sccAdj: number[][] = Array.from({ length: sccCount }, () => []);
  for (let v = 0; v < n; v++) sccNodes[sccOf[v]!]!.push(v);

  const seenTarget = new Int32Array(sccCount).fill(-1);
  for (let c = 0; c < sccCount; c++) {
    const out = sccAdj[c]!;
    for (const v of sccNodes[c]!) {
      for (const w of cAdj[v]!) {
        const d = sccOf[w]!;
        if (d !== c && seenTarget[d] !== c) {
          seenTarget[d] = c;
          out.push(d);
        }
      }
    }
  }

  // Striped bitset DP across chunks of STRIPE_BITS active nodes to bound RAM while staying fast.
  // Only vertices with `countedMask[orig] === 1` (confirmed open items) set bits so deferred nodes
  // can transitively relay reach to open descendants without inflating reach themselves (R5-10).
  const STRIPE_BITS = 2048;
  const sccReachTotal = new Int32Array(sccCount);
  for (let stripeStart = 0; stripeStart < n; stripeStart += STRIPE_BITS) {
    const stripeLen = Math.min(STRIPE_BITS, n - stripeStart);
    const words = (stripeLen + 31) >>> 5;
    const bits = new Uint32Array(sccCount * words);

    for (let c = 0; c < sccCount; c++) {
      const base = c * words;
      for (const v of sccNodes[c]!) {
        if (v >= stripeStart && v < stripeStart + stripeLen && countedMask[activeOrig[v]!] === 1) {
          const bit = v - stripeStart;
          bits[base + (bit >>> 5)]! |= 1 << (bit & 31);
        }
      }
      for (const d of sccAdj[c]!) {
        const dBase = d * words;
        for (let w = 0; w < words; w++) {
          bits[base + w]! |= bits[dBase + w]!;
        }
      }
      let cnt = 0;
      for (let w = 0; w < words; w++) {
        const val = bits[base + w]!;
        if (val !== 0) cnt += popcount32(val);
      }
      sccReachTotal[c] = (sccReachTotal[c] ?? 0) + cnt;
    }
  }

  for (let cv = 0; cv < n; cv++) {
    const orig = activeOrig[cv]!;
    const selfCount = countedMask[orig] === 1 ? 1 : 0;
    reach[orig] = Math.max(0, (sccReachTotal[sccOf[cv]!] ?? 0) - selfCount);
  }
  return reach;
}

/**
 * Compute dependency index with iterative cycle detection and active-vertex SCC-bitset transitive reach.
 */
export function buildDependencyIndex(items: WorkItem[]): DependencyIndex {
  const byId = new Map<string, WorkItem>();
  const live: WorkItem[] = [];
  const closed: WorkItem[] = [];
  for (const item of items) {
    byId.set(item.id, item);
    if (isClosed(item)) closed.push(item);
    else live.push(item);
  }
  // Canonicalize vertex enumeration order so cycleCount, adjacency, and queue stay invariant to input item order (VIS-7, R1-05).
  live.sort((a, b) => compareText(a.id, b.id));
  closed.sort((a, b) => compareText(a.id, b.id));

  const liveIdx = new Map<string, number>();
  const childrenById = new Map<string, WorkItem[]>();
  const pendingById = new Map<string, WorkItem[]>();
  const unknownPendingById = new Map<string, WorkItem[]>();
  const unknownChildrenById = new Map<string, WorkItem[]>();
  const adj: number[][] = Array.from({ length: live.length }, () => []);
  for (let i = 0; i < live.length; i++) {
    const item = live[i]!;
    liveIdx.set(item.id, i);
    childrenById.set(item.id, []);
    pendingById.set(item.id, []);
    unknownPendingById.set(item.id, []);
    unknownChildrenById.set(item.id, []);
  }

  let edgeCount = 0;
  for (let i = 0; i < live.length; i++) {
    const item = live[i]!;
    const seen = new Set<string>();
    const pending = pendingById.get(item.id)!;
    const unknownPending = unknownPendingById.get(item.id)!;
    const sortedReq = [...item.requires].sort(compareText);
    for (const reqId of sortedReq) {
      if (reqId === item.id || seen.has(reqId)) continue;
      seen.add(reqId);
      const target = byId.get(reqId);
      if (target && !isClosed(target)) {
        if (isUnknownStatus(target) || isUnknownStatus(item)) {
          // Retain edges involving unknown-status endpoints separately so neither unknown prerequisites nor unknown dependents
          // produce confirmed blocking, direct clearance, or reach claims (R3-10 / R4-06 / ASR-05).
          if (isUnknownStatus(target) && !isUnknownStatus(item)) {
            unknownPending.push(target);
          }
          unknownChildrenById.get(target.id)!.push(item);
        } else {
          pending.push(target);
          childrenById.get(target.id)!.push(item);
          const tIdx = liveIdx.get(target.id)!;
          adj[tIdx]!.push(i);
          edgeCount++;
        }
      }
    }
  }

  // Iterative 3-color DFS back-edge counter on live items.
  let cycleCount = 0;
  if (edgeCount > 0) {
    const color = new Uint8Array(live.length);
    for (let start = 0; start < live.length; start++) {
      if (color[start] !== 0 || adj[start]!.length === 0) continue;
      const stackNode = [start];
      const stackEdge = [0];
      color[start] = 1;
      while (stackNode.length > 0) {
        const d = stackNode.length - 1;
        const v = stackNode[d]!;
        const ei = stackEdge[d]!;
        const edges = adj[v]!;
        if (ei >= edges.length) {
          color[v] = 2;
          stackNode.pop();
          stackEdge.pop();
          continue;
        }
        stackEdge[d] = ei + 1;
        const w = edges[ei]!;
        if (color[w] === 1) cycleCount++;
        else if (color[w] === 0) {
          color[w] = 1;
          stackNode.push(w);
          stackEdge.push(0);
        }
      }
    }
  }

  const countedOpenMask = new Uint8Array(live.length);
  for (let i = 0; i < live.length; i++) {
    if (isOpenWork(live[i]!)) countedOpenMask[i] = 1;
  }
  const reachArr = edgeCount === 0 ? new Int32Array(live.length) : computeReachCounts(live.length, adj, countedOpenMask);
  // Propagate unknown downstream uncertainty backwards along confirmed prerequisites in O(V+E) (R5-09 / Claude Low #1).
  const unknownDownstreamIds = new Set<string>();
  const unkQueue: string[] = [];
  for (const item of live) {
    if ((unknownChildrenById.get(item.id)?.length ?? 0) > 0) {
      unknownDownstreamIds.add(item.id);
      unkQueue.push(item.id);
    }
  }
  for (let qHead = 0; qHead < unkQueue.length; qHead++) {
    const curId = unkQueue[qHead]!;
    for (const prereq of pendingById.get(curId) ?? []) {
      if (!unknownDownstreamIds.has(prereq.id)) {
        unknownDownstreamIds.add(prereq.id);
        unkQueue.push(prereq.id);
      }
    }
  }

  const clearsById = new Map<string, number>();
  const reachCountById = new Map<string, number>();
  const unlinkedBlocked: WorkItem[] = [];

  const idxRef = { unknownPendingById };
  for (let i = 0; i < live.length; i++) {
    const item = live[i]!;
    const kids = childrenById.get(item.id)!;
    const pending = pendingById.get(item.id)!;
    let clears = 0;
    for (const child of kids) {
      // Only count a confirmed open (non-deferred, non-unknown) child as directly cleared when this is its sole prerequisite
      // AND it has no unresolved/unknown prerequisites (R5-10).
      if (isOpenWork(child) && (pendingById.get(child.id)?.length ?? 0) === 1 && !hasUnresolvedDependency(child, idxRef)) {
        clears++;
      }
    }
    clearsById.set(item.id, clears);
    reachCountById.set(item.id, reachArr[i]!);
    if (normalizeWorkStatus(item.status) === 'blocked' && pending.length === 0 && !hasUnresolvedDependency(item, idxRef)) {
      unlinkedBlocked.push(item);
    }
  }

  // Include every decision, every blocked/waiting/unresolved item, and every item cited by >= 1 live dependent.
  const queue = live
    .filter(
      (t) =>
        t.kind === 'decision' ||
        normalizeWorkStatus(t.status) === 'blocked' ||
        (pendingById.get(t.id)?.length ?? 0) > 0 ||
        hasUnresolvedDependency(t, idxRef) ||
        (childrenById.get(t.id)?.length ?? 0) > 0 ||
        (unknownChildrenById.get(t.id)?.length ?? 0) > 0,
    )
    .sort((a, b) =>
      (clearsById.get(b.id) ?? 0) - (clearsById.get(a.id) ?? 0) ||
      (reachCountById.get(b.id) ?? 0) - (reachCountById.get(a.id) ?? 0) ||
      prioritySortKey(a.priority) - prioritySortKey(b.priority) ||
      compareText(a.id, b.id),
    );

  return {
    itemsRef: items,
    itemCount: items.length,
    fingerprint: computeGraphFingerprint(items),
    byId,
    live,
    closed,
    childrenById,
    pendingById,
    unknownPendingById,
    unknownChildrenById,
    unknownDownstreamIds,
    clearsById,
    reachCountById,
    queue,
    unlinkedBlocked,
    cycleCount,
  };
}
