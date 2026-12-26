import { compareText, prioritySortKey, type WorkItem } from './types.js';

export function isClosed(item: Pick<WorkItem, 'closed' | 'status'>): boolean {
  return Boolean(item.closed) || item.status === 'closed';
}

export interface DependencyIndex {
  byId: Map<string, WorkItem>;
  live: WorkItem[];
  closed: WorkItem[];
  /** Live direct dependents of each live item ID. */
  childrenById: Map<string, WorkItem[]>;
  /** Live direct prerequisites of each live item ID. */
  pendingById: Map<string, WorkItem[]>;
  /** Count of direct dependents whose only live prerequisite is this item ID. */
  clearsById: Map<string, number>;
  /** Count of distinct transitive live dependents of each live item ID (cycle-safe). */
  reachCountById: Map<string, number>;
  /** Sorted queue: decisions, blocked items, or items with at least one live dependent. */
  queue: WorkItem[];
  /** Blocked live items with zero live local prerequisites. */
  unlinkedBlocked: WorkItem[];
  /** Total detected back-edges among live items. */
  cycleCount: number;
}

function popcount32(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/**
 * Exact transitive reach counts over any directed graph (cyclic or acyclic) via
 * iterative Tarjan SCC condensation + striped 32-bit bitset DP.
 *
 * Complexity: O((V + E) * ceil(V / 32)) bit operations with bounded peak RAM
 * (at most 2,048 nodes = 256 bytes/SCC per stripe), avoiding both recursion limits
 * and O(V * (V + E)) traversal on deep chains.
 */
function computeReachCounts(liveCount: number, adj: number[][]): Int32Array {
  const reach = new Int32Array(liveCount);
  if (liveCount === 0) return reach;

  // Iterative Tarjan SCC algorithm (emits SCCs in reverse topological order: sinks first).
  const index = new Int32Array(liveCount).fill(-1);
  const lowlink = new Int32Array(liveCount);
  const onStack = new Uint8Array(liveCount);
  const tarjanStack: number[] = [];
  const sccOf = new Int32Array(liveCount).fill(-1);
  let nextIndex = 0;
  let sccCount = 0;

  const callNode: number[] = [];
  const callEdge: number[] = [];

  for (let start = 0; start < liveCount; start++) {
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
      const edges = adj[v]!;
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
  for (let v = 0; v < liveCount; v++) sccNodes[sccOf[v]!]!.push(v);

  const seenTarget = new Int32Array(sccCount).fill(-1);
  for (let c = 0; c < sccCount; c++) {
    const out = sccAdj[c]!;
    for (const v of sccNodes[c]!) {
      for (const w of adj[v]!) {
        const d = sccOf[w]!;
        if (d !== c && seenTarget[d] !== c) {
          seenTarget[d] = c;
          out.push(d);
        }
      }
    }
  }

  // Striped bitset DP across chunks of STRIPE_BITS nodes to bound RAM while staying fast.
  const STRIPE_BITS = 2048;
  const sccReachTotal = new Int32Array(sccCount);
  for (let stripeStart = 0; stripeStart < liveCount; stripeStart += STRIPE_BITS) {
    const stripeLen = Math.min(STRIPE_BITS, liveCount - stripeStart);
    const words = (stripeLen + 31) >>> 5;
    const bits = new Uint32Array(sccCount * words);

    for (let c = 0; c < sccCount; c++) {
      const base = c * words;
      for (const v of sccNodes[c]!) {
        if (v >= stripeStart && v < stripeStart + stripeLen) {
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

  for (let v = 0; v < liveCount; v++) {
    // Subtract 1 to exclude v itself (handles both acyclic nodes and multi-node cycles accurately).
    reach[v] = Math.max(0, (sccReachTotal[sccOf[v]!] ?? 1) - 1);
  }
  return reach;
}

/**
 * Compute dependency index with iterative cycle detection and SCC-bitset transitive reach.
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

  const liveIdx = new Map<string, number>();
  const childrenById = new Map<string, WorkItem[]>();
  const pendingById = new Map<string, WorkItem[]>();
  const adj: number[][] = Array.from({ length: live.length }, () => []);
  for (let i = 0; i < live.length; i++) {
    const item = live[i]!;
    liveIdx.set(item.id, i);
    childrenById.set(item.id, []);
    pendingById.set(item.id, []);
  }

  let edgeCount = 0;
  for (let i = 0; i < live.length; i++) {
    const item = live[i]!;
    const seen = new Set<string>();
    const pending = pendingById.get(item.id)!;
    for (const reqId of item.requires) {
      if (reqId === item.id || seen.has(reqId)) continue;
      seen.add(reqId);
      const target = byId.get(reqId);
      if (target && !isClosed(target)) {
        pending.push(target);
        childrenById.get(target.id)!.push(item);
        const tIdx = liveIdx.get(target.id)!;
        adj[tIdx]!.push(i);
        edgeCount++;
      }
    }
  }

  // Iterative 3-color DFS back-edge counter on live items.
  let cycleCount = 0;
  const color = new Uint8Array(live.length);
  for (let start = 0; start < live.length; start++) {
    if (color[start] !== 0) continue;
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

  const reachArr = edgeCount === 0 ? new Int32Array(live.length) : computeReachCounts(live.length, adj);
  const clearsById = new Map<string, number>();
  const reachCountById = new Map<string, number>();
  const unlinkedBlocked: WorkItem[] = [];

  for (let i = 0; i < live.length; i++) {
    const item = live[i]!;
    const kids = childrenById.get(item.id)!;
    const pending = pendingById.get(item.id)!;
    let clears = 0;
    for (const child of kids) {
      // Only count a child as directly cleared when this is its sole open prerequisite AND it has no unresolved external links.
      if ((pendingById.get(child.id)?.length ?? 0) === 1 && !(child.unresolvedRequires && child.unresolvedRequires > 0)) {
        clears++;
      }
    }
    clearsById.set(item.id, clears);
    reachCountById.set(item.id, reachArr[i]!);
    if (item.status === 'blocked' && pending.length === 0 && !(item.unresolvedRequires && item.unresolvedRequires > 0)) {
      unlinkedBlocked.push(item);
    }
  }

  const queue = live
    .filter((t) => t.kind === 'decision' || t.status === 'blocked' || (childrenById.get(t.id)?.length ?? 0) > 0)
    .sort((a, b) =>
      (clearsById.get(b.id) ?? 0) - (clearsById.get(a.id) ?? 0) ||
      (reachCountById.get(b.id) ?? 0) - (reachCountById.get(a.id) ?? 0) ||
      prioritySortKey(a.priority) - prioritySortKey(b.priority) ||
      compareText(a.id, b.id),
    );

  return { byId, live, closed, childrenById, pendingById, clearsById, reachCountById, queue, unlinkedBlocked, cycleCount };
}

export function reachItems(index: DependencyIndex, rootId: string): WorkItem[] {
  const visited = new Set<string>([rootId]);
  const out: WorkItem[] = [];
  const queue: string[] = [rootId];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    for (const child of index.childrenById.get(cur) ?? []) {
      if (!visited.has(child.id)) {
        visited.add(child.id);
        out.push(child);
        queue.push(child.id);
      }
    }
  }
  return out;
}

/**
 * Pure what-if simulation: returns items losing their last open local prerequisite
 * if every ID in `assumedResolved` were completed. Does not mutate source items.
 */
export function simulateResolution(index: DependencyIndex, assumedResolved: ReadonlySet<string>): {
  released: WorkItem[];
  remainingById: Record<string, string[]>;
} {
  const released: WorkItem[] = [];
  const remainingById: Record<string, string[]> = {};
  for (const item of index.live) {
    if (assumedResolved.has(item.id)) continue;
    const pending = index.pendingById.get(item.id) ?? [];
    if (pending.length === 0) continue;
    const remaining = pending.filter((p) => !assumedResolved.has(p.id)).map((p) => p.id);
    remainingById[item.id] = remaining;
    if (remaining.length === 0 && !(item.unresolvedRequires && item.unresolvedRequires > 0)) released.push(item);
  }
  return { released, remainingById };
}
