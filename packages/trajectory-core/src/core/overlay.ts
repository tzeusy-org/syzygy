import { isBlocked, isClosed, type DependencyIndex } from './graph.js';
import {
  compareText,
  isOpenWork,
  prioritySortKey,
  type BetProposal,
  type DependencyCoverageState,
  type EditorialOverlay,
  type WorkItem,
} from './types.js';

function safeItemTitle(item: WorkItem): string {
  return item.titleWithheld ? 'Title withheld' : item.name;
}

/**
 * Resolve Next Bets proposals:
 * - Uses valid editorial bets from the overlay when present (defensively filtering unknown/malformed fields
 *   and precomputing reconciled counts in core).
 * - Otherwise auto-derives up to 3 candidate proposals from non-deferred active epics or top-leverage blockers,
 *   using unified `isOpenWork`, `isBlocked`, and explicit dependency coverage states.
 */
export function resolveBets(
  items: WorkItem[],
  index: DependencyIndex,
  overlay?: EditorialOverlay,
  options?: {
    dependenciesCollected?: boolean;
    tracker?: string;
    depCoverage?: DependencyCoverageState;
    onWarning?: (message: string) => void;
  },
): BetProposal[] {
  const depState: DependencyCoverageState =
    options?.depCoverage ??
    (options?.dependenciesCollected === false
      ? options?.tracker === 'beads'
        ? 'partial'
        : 'unsupported'
      : 'complete');

  if (overlay && Array.isArray(overlay.bets) && overlay.bets.length > 0) {
    const valid: BetProposal[] = [];
    let droppedBets = 0;
    for (const b of overlay.bets) {
      if (!b || typeof b !== 'object' || typeof b.focus !== 'string' || !index.byId.has(b.focus)) {
        droppedBets++;
        continue;
      }
      const focusItem = index.byId.get(b.focus)!;
      const filterIds = (raw: unknown): string[] =>
        Array.isArray(raw) ? [...new Set(raw.filter((id): id is string => typeof id === 'string' && index.byId.has(id)))] : [];
      const was = filterIds(b.was);
      const next = filterIds(b.next);
      const risk = filterIds(b.risk);
      const wasItems = was.map((id) => index.byId.get(id)!);
      const refMap = new Map<string, WorkItem>([[focusItem.id, focusItem]]);
      for (const id of [...was, ...next, ...risk]) {
        const it = index.byId.get(id);
        if (it) refMap.set(it.id, it);
      }
      const allRef = [...refMap.values()];
      valid.push({
        title: typeof b.title === 'string' && b.title.trim() ? b.title : safeItemTitle(focusItem),
        why: typeof b.why === 'string' ? b.why : '',
        goal: typeof b.goal === 'string' && b.goal.trim() ? b.goal : safeItemTitle(focusItem),
        ...(typeof b.epic === 'string' && index.byId.has(b.epic) ? { epic: b.epic } : {}),
        ...(typeof b.area === 'number' && Number.isInteger(b.area) && b.area >= 0 ? { area: b.area } : {}),
        was,
        next,
        risk,
        counts: {
          closed: allRef.filter(isClosed).length,
          open: allRef.filter(isOpenWork).length,
          active: allRef.filter((t) => t.status === 'in_progress').length,
          blocked: allRef.filter((t) => isOpenWork(t) && isBlocked(t, index)).length,
          deferred: allRef.filter((t) => !isClosed(t) && t.status === 'deferred').length,
          nonClosedWas: wasItems.filter((t) => !isClosed(t)).length,
        },
        focus: b.focus,
        test: typeof b.test === 'string' ? b.test : '',
        cost: typeof b.cost === 'string' ? b.cost : '',
        origin: 'editorial',
      });
    }
    if (droppedBets > 0) {
      options?.onWarning?.(
        `${droppedBets} editorial bet(s) skipped because their focus item ID was not found in this snapshot.`,
      );
    }
    if (valid.length > 0) return valid;
  }

  // Cold-run fallback: derive up to 3 honest candidate tracks from non-deferred active epics.
  const childrenByParent = new Map<string, WorkItem[]>();
  for (const item of items) {
    if (!item.parent) continue;
    const list = childrenByParent.get(item.parent) ?? [];
    list.push(item);
    childrenByParent.set(item.parent, list);
  }

  const activeEpics = index.live
    .filter((t) => t.kind === 'epic' && isOpenWork(t))
    .map((epic) => {
      const kids = childrenByParent.get(epic.id) ?? [];
      const openKids = kids.filter(isOpenWork);
      const blockedKids = openKids.filter((k) => isBlocked(k, index));
      const activeKids = openKids.filter((k) => k.status === 'in_progress');
      const score = activeKids.length * 10 + blockedKids.length * 4 + openKids.length;
      return { epic, kids, openKids, blockedKids, activeKids, score };
    })
    .filter((e) => e.openKids.length > 0)
    .sort((a, b) =>
      b.score - a.score ||
      prioritySortKey(a.epic.priority) - prioritySortKey(b.epic.priority) ||
      compareText(a.epic.id, b.epic.id),
    )
    .slice(0, 3);

  if (activeEpics.length > 0) {
    return activeEpics.map(({ epic, kids, openKids, blockedKids, activeKids }) => {
      const closedKids = kids.filter((k) => isClosed(k));
      const deferredKids = kids.filter((k) => !isClosed(k) && k.status === 'deferred');
      const nextPool = [...activeKids, ...openKids.filter((k) => !isBlocked(k, index) && k.status !== 'in_progress')];
      const was = closedKids.slice(0, 3).map((k) => k.id);
      const next = nextPool.slice(0, 3).map((k) => k.id);
      const risk = blockedKids.slice(0, 3).map((k) => k.id);
      const focusItem = blockedKids[0] ?? activeKids[0] ?? openKids[0] ?? epic;
      const epicTitle = safeItemTitle(epic);
      return {
        title: epicTitle,
        why: `Auto-grouped from active epic ${epic.id} (${openKids.length} open, ${blockedKids.length} blocked).`,
        goal: epicTitle,
        epic: epic.id,
        area: epic.area,
        was,
        next,
        risk,
        counts: {
          closed: closedKids.length,
          open: openKids.length,
          active: activeKids.length,
          blocked: blockedKids.length,
          deferred: deferredKids.length,
          nonClosedWas: 0,
          colTotals: { was: closedKids.length, next: nextPool.length, risk: blockedKids.length },
        },
        focus: focusItem.id,
        test: 'Acceptance criteria not supplied in an editorial overlay. Inspect the underlying items before committing.',
        cost: 'Effort, priority trade-offs, and external constraints are unknown without an editorial overlay.',
        origin: 'auto' as const,
      };
    });
  }

  // Fallback when there are no open epics: surface top-leverage non-deferred queue items (include focus in counts, R1-14).
  return index.queue.filter(isOpenWork).slice(0, 3).map((item) => {
    const directOpen = (index.childrenById.get(item.id) ?? []).filter(isOpenWork);
    const direct = directOpen.slice(0, 3).map((c) => c.id);
    const candidateSet = new Map<string, WorkItem>([[item.id, item]]);
    for (const c of directOpen) candidateSet.set(c.id, c);
    const allOpen = [...candidateSet.values()];
    const activeN = allOpen.filter((t) => t.status === 'in_progress').length;
    const blockedN = allOpen.filter((t) => isBlocked(t, index)).length;
    const title = safeItemTitle(item);
    return {
      title,
      why:
        depState === 'complete'
          ? `Auto-selected from Dependency lab (${index.clearsById.get(item.id) ?? 0} direct unlocks, ${index.reachCountById.get(item.id) ?? 0} downstream).`
          : depState === 'partial'
            ? 'Auto-selected from Dependency lab (Beads dependency coverage is partial; retained links shown).'
            : 'Auto-selected from Dependency lab (structured blocking dependencies not collected).',
      goal: title,
      area: item.area,
      was: [],
      next: direct,
      risk: isBlocked(item, index) ? [item.id] : [],
      counts: {
        closed: 0,
        open: allOpen.length,
        active: activeN,
        blocked: blockedN,
        deferred: 0,
        nonClosedWas: 0,
        colTotals: { next: directOpen.length },
      },
      focus: item.id,
      test: 'Review the item and its dependent chain in Dependency lab.',
      cost:
        depState === 'complete'
          ? 'Auto-ranked by explicit blocking edges only. Unrecorded constraints may remain.'
          : depState === 'partial'
            ? 'Beads dependency coverage is partial; unrecorded or skipped constraints may remain.'
            : 'Structured blocking dependencies were not collected; unrecorded constraints may remain.',
      origin: 'auto' as const,
    };
  });
}
