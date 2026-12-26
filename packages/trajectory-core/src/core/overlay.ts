import { isClosed, type DependencyIndex } from './graph.js';
import { compareText, prioritySortKey, type BetProposal, type EditorialOverlay, type WorkItem } from './types.js';

/**
 * Resolve Next Bets proposals:
 * - Uses valid editorial bets from the overlay when present (defensively filtering unknown/malformed fields).
 * - Otherwise auto-derives up to 3 candidate proposals from active epics and top-leverage blockers,
 *   explicitly marked `origin: 'auto'` so the UI never presents them as owner commitments.
 */
export function resolveBets(
  items: WorkItem[],
  index: DependencyIndex,
  overlay?: EditorialOverlay,
): BetProposal[] {
  if (overlay && Array.isArray(overlay.bets) && overlay.bets.length > 0) {
    const valid: BetProposal[] = [];
    for (const b of overlay.bets) {
      if (!b || typeof b !== 'object' || typeof b.focus !== 'string' || !index.byId.has(b.focus)) continue;
      const filterIds = (raw: unknown): string[] =>
        Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string' && index.byId.has(id)) : [];
      valid.push({
        title: typeof b.title === 'string' && b.title.trim() ? b.title : index.byId.get(b.focus)!.name,
        why: typeof b.why === 'string' ? b.why : '',
        goal: typeof b.goal === 'string' && b.goal.trim() ? b.goal : index.byId.get(b.focus)!.name,
        ...(typeof b.epic === 'string' && index.byId.has(b.epic) ? { epic: b.epic } : {}),
        ...(typeof b.area === 'number' && Number.isInteger(b.area) && b.area >= 0 ? { area: b.area } : {}),
        was: filterIds(b.was),
        next: filterIds(b.next),
        risk: filterIds(b.risk),
        focus: b.focus,
        test: typeof b.test === 'string' ? b.test : '',
        cost: typeof b.cost === 'string' ? b.cost : '',
        origin: 'editorial',
      });
    }
    if (valid.length > 0) return valid;
  }

  // Cold-run fallback: derive up to 3 honest candidate tracks from active epics or top-leverage items.
  const childrenByParent = new Map<string, WorkItem[]>();
  for (const item of items) {
    if (!item.parent) continue;
    const list = childrenByParent.get(item.parent) ?? [];
    list.push(item);
    childrenByParent.set(item.parent, list);
  }

  const activeEpics = index.live
    .filter((t) => t.kind === 'epic')
    .map((epic) => {
      const kids = childrenByParent.get(epic.id) ?? [];
      const openKids = kids.filter((k) => !isClosed(k));
      const blockedKids = openKids.filter((k) => k.status === 'blocked');
      const activeKids = openKids.filter((k) => k.status === 'in_progress');
      const score = activeKids.length * 10 + blockedKids.length * 4 + openKids.length;
      return { epic, kids, openKids, blockedKids, activeKids, score };
    })
    .filter((e) => e.openKids.length > 0 || e.kids.length > 0)
    .sort((a, b) =>
      b.score - a.score ||
      prioritySortKey(a.epic.priority) - prioritySortKey(b.epic.priority) ||
      compareText(a.epic.id, b.epic.id),
    )
    .slice(0, 3);

  if (activeEpics.length > 0) {
    return activeEpics.map(({ epic, kids, openKids, blockedKids, activeKids }) => {
      const closedKids = kids.filter((k) => isClosed(k));
      const was = closedKids.slice(0, 3).map((k) => k.id);
      const next = [...activeKids, ...openKids.filter((k) => k.status !== 'blocked' && k.status !== 'in_progress')]
        .slice(0, 3)
        .map((k) => k.id);
      const risk = blockedKids.slice(0, 3).map((k) => k.id);
      const focusItem = blockedKids[0] ?? activeKids[0] ?? openKids[0] ?? epic;
      return {
        title: epic.name,
        why: `Auto-grouped from active epic ${epic.id} (${openKids.length} open, ${blockedKids.length} blocked).`,
        goal: epic.name,
        epic: epic.id,
        area: epic.area,
        was,
        next,
        risk,
        counts: { closed: closedKids.length, open: openKids.length, active: activeKids.length, blocked: blockedKids.length },
        focus: focusItem.id,
        test: 'Acceptance criteria not supplied in an editorial overlay. Inspect the underlying items before committing.',
        cost: 'Effort, priority trade-offs, and external constraints are unknown without an editorial overlay.',
        origin: 'auto' as const,
      };
    });
  }

  // Fallback when there are no epics: surface top-leverage queue items.
  return index.queue.slice(0, 3).map((item) => {
    const direct = (index.childrenById.get(item.id) ?? []).slice(0, 3).map((c) => c.id);
    return {
      title: item.name,
      why: `Auto-selected from Dependency lab (${index.clearsById.get(item.id) ?? 0} direct unlocks, ${index.reachCountById.get(item.id) ?? 0} downstream).`,
      goal: item.name,
      area: item.area,
      was: [],
      next: direct,
      risk: item.status === 'blocked' ? [item.id] : [],
      focus: item.id,
      test: 'Review the item and its dependent chain in Dependency lab.',
      cost: 'Auto-ranked by explicit blocking edges only. Unrecorded constraints may remain.',
      origin: 'auto' as const,
    };
  });
}
