import type { WorkItem } from './types.js';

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
  /** Total detected back-edges / cycle memberships among live items. */
  cycleCount: number;
}

/**
 * Compute dependency index in near-linear time using adjacency maps (safe for 5,000+ items and cyclic graphs).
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

  const childrenById = new Map<string, WorkItem[]>();
  const pendingById = new Map<string, WorkItem[]>();
  for (const item of live) {
    childrenById.set(item.id, []);
    pendingById.set(item.id, []);
  }

  for (const item of live) {
    const seen = new Set<string>();
    const pending = pendingById.get(item.id)!;
    for (const reqId of item.requires) {
      if (seen.has(reqId)) continue;
      seen.add(reqId);
      const target = byId.get(reqId);
      if (target && !isClosed(target)) {
        pending.push(target);
        childrenById.get(target.id)!.push(item);
      }
    }
  }

  const clearsById = new Map<string, number>();
  const reachCountById = new Map<string, number>();
  const unlinkedBlocked: WorkItem[] = [];
  let cycleCount = 0;

  // Iterative 3-color DFS cycle detection on live items (avoids call-stack overflow on deep chains).
  const color = new Map<string, 0 | 1 | 2>();
  for (const start of live) {
    if ((color.get(start.id) ?? 0) !== 0) continue;
    const stack: Array<{ id: string; nextIdx: number }> = [{ id: start.id, nextIdx: 0 }];
    color.set(start.id, 1);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      const kids = childrenById.get(frame.id) ?? [];
      if (frame.nextIdx >= kids.length) {
        color.set(frame.id, 2);
        stack.pop();
        continue;
      }
      const childId = kids[frame.nextIdx++]!.id;
      const c = color.get(childId) ?? 0;
      if (c === 1) cycleCount++;
      else if (c === 0) {
        color.set(childId, 1);
        stack.push({ id: childId, nextIdx: 0 });
      }
    }
  }

  // Distinct transitive reach using timestamped visited array (zero Set allocations per node).
  const stamp = new Map<string, number>();
  let epoch = 0;
  const computeReach = (rootId: string): number => {
    const kids = childrenById.get(rootId);
    if (!kids || kids.length === 0) return 0;
    epoch++;
    stamp.set(rootId, epoch);
    const stack: string[] = [];
    for (const child of kids) {
      if (stamp.get(child.id) !== epoch) {
        stamp.set(child.id, epoch);
        stack.push(child.id);
      }
    }
    let count = 0;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      count++;
      const nextKids = childrenById.get(cur);
      if (!nextKids) continue;
      for (const next of nextKids) {
        if (stamp.get(next.id) !== epoch) {
          stamp.set(next.id, epoch);
          stack.push(next.id);
        }
      }
    }
    return count;
  };

  for (const item of live) {
    const kids = childrenById.get(item.id)!;
    const pending = pendingById.get(item.id)!;
    let clears = 0;
    for (const child of kids) {
      if ((pendingById.get(child.id)?.length ?? 0) === 1) clears++;
    }
    clearsById.set(item.id, clears);
    reachCountById.set(item.id, computeReach(item.id));
    if (item.status === 'blocked' && pending.length === 0) unlinkedBlocked.push(item);
  }

  const queue = live
    .filter((t) => t.kind === 'decision' || t.status === 'blocked' || (childrenById.get(t.id)?.length ?? 0) > 0)
    .sort((a, b) =>
      (clearsById.get(b.id) ?? 0) - (clearsById.get(a.id) ?? 0) ||
      (reachCountById.get(b.id) ?? 0) - (reachCountById.get(a.id) ?? 0) ||
      a.priority - b.priority ||
      a.id.localeCompare(b.id),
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
    if (remaining.length === 0) released.push(item);
  }
  return { released, remainingById };
}
