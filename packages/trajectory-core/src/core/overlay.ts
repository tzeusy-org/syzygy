import { buildDependencyIndex, hasUnresolvedDependency, isBlocked, isClosed, type DependencyIndex } from './graph.js';
import {
  compareText,
  isOpenWork,
  isUnknownStatus,
  normalizeWorkStatus,
  prioritySortKey,
  type BetProposal,
  type DependencyCoverageState,
  type EditorialOverlay,
  type WorkItem,
} from './types.js';

function safeItemTitle(item: WorkItem): string {
  return item.titleWithheld ? 'Title withheld' : item.name;
}

function sortDerivedCandidates(items: WorkItem[]): WorkItem[] {
  return [...items].sort((a, b) => prioritySortKey(a.priority) - prioritySortKey(b.priority) || compareText(a.id, b.id));
}

/**
 * Internal indexed bet resolver used by callers (such as `renderTrajectoryHtml`) that have just built a fresh
 * `DependencyIndex` from `items`. Not exported from the public core barrel so external callers cannot pass a stale index
 * (Codex R4-04 / Claude simplification).
 */
export function resolveBetsWithIndex(
  items: WorkItem[],
  index: DependencyIndex,
  overlay?: EditorialOverlay,
  options?: { depCoverage?: DependencyCoverageState },
): BetProposal[] {
  const depState: DependencyCoverageState = options?.depCoverage ?? 'complete';
  const itemById = index.byId;

  if (overlay && Array.isArray(overlay.bets) && overlay.bets.length > 0) {
    const valid: BetProposal[] = [];
    for (const b of overlay.bets) {
      if (!b || typeof b !== 'object' || typeof b.focus !== 'string' || !itemById.has(b.focus)) {
        continue;
      }
      const focusItem = itemById.get(b.focus)!;
      const filterIds = (raw: unknown): string[] =>
        Array.isArray(raw) ? [...new Set(raw.filter((id): id is string => typeof id === 'string' && itemById.has(id)))] : [];
      const was = filterIds(b.was);
      const next = filterIds(b.next);
      const risk = filterIds(b.risk);
      const wasItems = was.map((id) => itemById.get(id)!);
      const refMap = new Map<string, WorkItem>([[focusItem.id, focusItem]]);
      for (const id of [...was, ...next, ...risk]) {
        const it = itemById.get(id);
        if (it) refMap.set(it.id, it);
      }
      const allRef = [...refMap.values()];
      valid.push({
        title: typeof b.title === 'string' && b.title.trim() ? b.title : safeItemTitle(focusItem),
        why: typeof b.why === 'string' ? b.why : '',
        goal: typeof b.goal === 'string' && b.goal.trim() ? b.goal : safeItemTitle(focusItem),
        ...(typeof b.epic === 'string' && itemById.has(b.epic) ? { epic: b.epic } : {}),
        ...(typeof b.area === 'number' && Number.isInteger(b.area) && b.area >= 0 ? { area: b.area } : {}),
        was,
        next,
        risk,
        counts: {
          closed: allRef.filter(isClosed).length,
          open: allRef.filter(isOpenWork).length,
          active: allRef.filter((t) => normalizeWorkStatus(t.status) === 'in_progress').length,
          blocked: allRef.filter((t) => isOpenWork(t) && isBlocked(t, index)).length,
          deferred: allRef.filter((t) => !isClosed(t) && normalizeWorkStatus(t.status) === 'deferred').length,
          unknown: allRef.filter((t) => !isClosed(t) && isUnknownStatus(t)).length,
          nonClosedWas: wasItems.filter((t) => !isClosed(t)).length,
        },
        focus: b.focus,
        test: typeof b.test === 'string' ? b.test : '',
        cost: typeof b.cost === 'string' ? b.cost : '',
        origin: 'editorial',
      });
    }
    if (valid.length > 0) return valid;
  }

  // Cold-run fallback: derive up to 3 honest, input-order-independent candidate tracks from non-deferred active epics (R2-06).
  const childrenByParent = new Map<string, WorkItem[]>();
  for (const item of items) {
    if (!item.parent) continue;
    const list = childrenByParent.get(item.parent) ?? [];
    list.push(item);
    childrenByParent.set(item.parent, list);
  }

  const activeEpics = items
    .filter((t) => !isClosed(t) && t.kind === 'epic' && isOpenWork(t))
    .map((epic) => {
      const kids = sortDerivedCandidates(childrenByParent.get(epic.id) ?? []);
      const openKids = kids.filter(isOpenWork);
      const blockedKids = openKids.filter((k) => isBlocked(k, index));
      const activeKids = openKids.filter((k) => normalizeWorkStatus(k.status) === 'in_progress');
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
      const deferredKids = kids.filter((k) => !isClosed(k) && normalizeWorkStatus(k.status) === 'deferred');
      const unknownKids = kids.filter((k) => !isClosed(k) && isUnknownStatus(k));
      const unresolvedKids = openKids.filter((k) => !isBlocked(k, index) && hasUnresolvedDependency(k, index));
      const riskKids = openKids.filter((k) => isBlocked(k, index) || hasUnresolvedDependency(k, index));
      // Keep items with unresolved/unknown prerequisites out of unqualified work-to-pursue and surface them under risk (Claude Low #2).
      const nextPool = [
        ...activeKids.filter((k) => !isBlocked(k, index) && !hasUnresolvedDependency(k, index)),
        ...openKids.filter((k) => !isBlocked(k, index) && !hasUnresolvedDependency(k, index) && normalizeWorkStatus(k.status) !== 'in_progress'),
      ];
      const was = closedKids.slice(0, 3).map((k) => k.id);
      const next = nextPool.slice(0, 3).map((k) => k.id);
      const risk = riskKids.slice(0, 3).map((k) => k.id);
      const focusItem = blockedKids[0] ?? unresolvedKids[0] ?? activeKids[0] ?? openKids[0] ?? epic;
      const epicTitle = safeItemTitle(epic);
      const blockedClause =
        depState === 'complete'
          ? `${blockedKids.length} blocked`
          : depState === 'partial'
            ? `${blockedKids.length} blocked on recorded links`
            : `${blockedKids.length} tracker-marked blocked`;
      const depSuffix =
        depState === 'partial'
          ? ' Dependency coverage is partial.'
          : depState === 'unsupported'
            ? ' Structured blocking dependencies were not collected.'
            : '';
      return {
        title: epicTitle,
        why: `Auto-grouped from active epic ${epic.id} (${openKids.length} open, ${blockedClause}${unresolvedKids.length ? `, ${unresolvedKids.length} with unresolved prerequisites` : ''}${unknownKids.length ? `, ${unknownKids.length} unknown status` : ''}).${depSuffix}`,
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
          unknown: unknownKids.length,
          nonClosedWas: 0,
          colTotals: { was: closedKids.length, next: nextPool.length, risk: riskKids.length },
        },
        focus: focusItem.id,
        test: 'Acceptance criteria not supplied in an editorial overlay. Inspect the underlying items before committing.',
        cost: 'Effort, priority trade-offs, and external constraints are unknown without an editorial overlay.',
        origin: 'auto' as const,
      };
    });
  }

  // Fallback when there are no open epics: surface top-leverage non-deferred queue items with the same unresolved-risk partition (R1-14 / R4-08).
  const queueItems = index.queue.filter(isOpenWork).slice(0, 3);
  return queueItems.map((item) => {
    const directChildren = index.childrenById.get(item.id) ?? [];
    const directOpen = sortDerivedCandidates(directChildren.filter(isOpenWork));
    // Only promote direct dependents whose sole open prerequisite is `item` and that carry no unresolved/unknown prerequisites (R4-08).
    const directClear = directOpen.filter(
      (c) => !hasUnresolvedDependency(c, index) && (index.pendingById.get(c.id)?.length ?? 0) <= 1,
    );
    const directRisk = directOpen.filter(
      (c) => hasUnresolvedDependency(c, index) || (index.pendingById.get(c.id)?.length ?? 0) > 1,
    );
    const direct = directClear.slice(0, 3).map((c) => c.id);
    const candidateSet = new Map<string, WorkItem>([[item.id, item]]);
    for (const c of directOpen) candidateSet.set(c.id, c);
    const allOpen = [...candidateSet.values()];
    const activeN = allOpen.filter((t) => normalizeWorkStatus(t.status) === 'in_progress').length;
    const blockedN = allOpen.filter((t) => isBlocked(t, index)).length;
    const riskPool: WorkItem[] = [];
    if (isBlocked(item, index) || hasUnresolvedDependency(item, index)) riskPool.push(item);
    for (const c of directRisk) {
      if (c.id !== item.id) riskPool.push(c);
    }
    const title = safeItemTitle(item);
    const clearsN = index.clearsById.get(item.id) ?? 0;
    const reachN = index.reachCountById.get(item.id) ?? 0;
    const directDeferredN = directChildren.filter((c) => normalizeWorkStatus(c.status) === 'deferred').length;
    const directUnknownN = index.unknownChildrenById.get(item.id)?.length ?? 0;
    const hasUnknownDownstream = index.unknownDownstreamIds.has(item.id);
    // Distinguish direct unknown-status citations from transitive unknown-status downstream without fabricating counts (ASR-11 / Neon F-2).
    const unknownDownstreamClause =
      directUnknownN > 0
        ? `cited by ${directUnknownN} unknown-status record(s)`
        : 'unknown-status record(s) appear further downstream';
    const completeWhy = hasUnknownDownstream
      ? clearsN === 0 && reachN === 0
        ? `Auto-selected from Dependency lab (downstream impact unknown — ${unknownDownstreamClause}${directDeferredN ? `; ${directDeferredN} deferred dependent(s)` : ''}).`
        : `Auto-selected from Dependency lab (${clearsN} confirmed direct unlocks, ${reachN} confirmed downstream; additional unknown-status downstream records${directDeferredN ? `; ${directDeferredN} deferred dependent(s)` : ''}).`
      : clearsN === 0 && reachN === 0 && directDeferredN > 0
        ? `Auto-selected from Dependency lab (0 open unlocks; ${directDeferredN} deferred dependent(s) cite this item).`
        : `Auto-selected from Dependency lab (${clearsN} direct unlocks, ${reachN} downstream${directDeferredN ? `; ${directDeferredN} deferred dependent(s)` : ''}).`;
    return {
      title,
      why:
        depState === 'complete'
          ? completeWhy
          : depState === 'partial'
            ? 'Auto-selected from Dependency lab (dependency coverage is partial; retained links shown).'
            : 'Auto-selected from Dependency lab (structured blocking dependencies not collected).',
      goal: title,
      area: item.area,
      was: [],
      next: direct,
      risk: riskPool.slice(0, 3).map((c) => c.id),
      counts: {
        closed: 0,
        open: allOpen.length,
        active: activeN,
        blocked: blockedN,
        deferred: directDeferredN,
        unknown: directUnknownN,
        nonClosedWas: 0,
        colTotals: { next: directClear.length, risk: riskPool.length },
      },
      focus: item.id,
      test: 'Review the item and its dependent chain in Dependency lab.',
      cost:
        depState === 'complete'
          ? 'Auto-ranked by explicit blocking edges only. Unrecorded constraints may remain.'
          : depState === 'partial'
            ? 'Dependency coverage is partial; unrecorded, truncated, or skipped constraints may remain.'
            : 'Structured blocking dependencies were not collected; unrecorded constraints may remain.',
      origin: 'auto' as const,
    };
  });
}

function isDependencyIndexLike(value: unknown): value is DependencyIndex {
  return (
    typeof value === 'object' &&
    value !== null &&
    'byId' in value &&
    (value as { byId?: unknown }).byId instanceof Map &&
    'pendingById' in value &&
    (value as { pendingById?: unknown }).pendingById instanceof Map &&
    'queue' in value &&
    Array.isArray((value as { queue?: unknown }).queue)
  );
}

/**
 * Resolve Next Bets proposals from current `items` using a freshly built `DependencyIndex` (Codex R4-04 / R5-01):
 * - Uses valid editorial bets from the overlay when present (defensively filtering unknown/malformed fields
 *   and precomputing reconciled counts in core, preserving intentional editorial order).
 * - Otherwise auto-derives up to 3 deterministic candidate proposals from non-deferred active epics or top-leverage
 *   blockers, using unified `isOpenWork`, `isBlocked`, and explicit `DependencyCoverageState`.
 * - Retains a deprecated 4-argument compatibility overload that ignores any supplied `DependencyIndex` and still
 *   builds a fresh index from `items` so legacy JavaScript callers never silently drop overlays or options.
 */
/** @deprecated Pass `(items, overlay?, options?)`; any supplied `DependencyIndex` is ignored and rebuilt fresh from `items`. */
export function resolveBets(
  items: WorkItem[],
  ignoredIndex: DependencyIndex,
  overlay?: EditorialOverlay,
  options?: { depCoverage?: DependencyCoverageState },
): BetProposal[];
export function resolveBets(
  items: WorkItem[],
  overlay?: EditorialOverlay,
  options?: { depCoverage?: DependencyCoverageState },
): BetProposal[];
export function resolveBets(
  items: WorkItem[],
  overlayOrIndex?: EditorialOverlay | DependencyIndex,
  optionsOrOverlay?: { depCoverage?: DependencyCoverageState } | EditorialOverlay,
  legacyOptions?: { depCoverage?: DependencyCoverageState },
): BetProposal[] {
  const isLegacy = isDependencyIndexLike(overlayOrIndex);
  const overlay = isLegacy ? (optionsOrOverlay as EditorialOverlay | undefined) : (overlayOrIndex as EditorialOverlay | undefined);
  const options = isLegacy ? legacyOptions : (optionsOrOverlay as { depCoverage?: DependencyCoverageState } | undefined);
  return resolveBetsWithIndex(items, buildDependencyIndex(items), overlay, options);
}
