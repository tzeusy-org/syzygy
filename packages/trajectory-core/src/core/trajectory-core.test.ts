import { describe, expect, it } from 'vitest';
import {
  assignAreas,
  buildDependencyIndex,
  compileSafePattern,
  computeWindowSummary,
  defaultEffortHoursFor,
  dependencyCoverageState,
  deriveDayAxis,
  hasReadinessConflict,
  hasUnresolvedDependency,
  isBlocked,
  isOpenWork,
  isReadyToStart,
  isStrictIsoTimestamp,
  parseStrictIsoTimestamp,
  prioritySortKey,
  renderTrajectoryHtml,
  resolveBets,
  sortCommitRefsCanonical,
  subtractDaysStrictIso,
  toSiteContract,
  TRAJECTORY_SCHEMA,
  validateSnapshot,
  type TrajectorySnapshot,
  type WorkDetail,
  type WorkItem,
} from './index.js';
import { TRAJECTORY_CLIENT_JS } from './client-source.js';

function makeFixture(): TrajectorySnapshot {
  const items: WorkItem[] = [
    {
      id: 'app-e1',
      uri: 'urn:app/e1',
      name: 'Live streaming track',
      kind: 'epic',
      nativeKind: 'beads-item',
      status: 'open',
      trackerState: 'open',
      priority: 1,
      created: '2026-12-01T01:00:00.000Z',
      ready: true,
      requires: [],
      area: 0,
      refs: [],
      tracker: 'beads',
    },
    {
      id: 'app-d1',
      uri: 'urn:app/d1',
      name: 'Choose auth boundary',
      kind: 'decision',
      nativeKind: 'beads-item',
      status: 'blocked',
      trackerState: 'blocked',
      priority: 2,
      created: '2026-12-02T01:00:00.000Z',
      ready: false,
      parent: 'app-e1',
      requires: [],
      area: 0,
      refs: [],
      tracker: 'beads',
    },
    {
      id: 'app-t1',
      uri: 'urn:app/t1',
      name: 'Serve SSE endpoint',
      kind: 'task',
      nativeKind: 'beads-item',
      status: 'blocked',
      trackerState: 'blocked',
      priority: 2,
      created: '2026-12-03T01:00:00.000Z',
      ready: false,
      parent: 'app-e1',
      requires: ['app-d1'],
      area: 0,
      refs: [],
      tracker: 'beads',
    },
    {
      id: 'app-t2',
      uri: 'urn:app/t2',
      name: 'Connect browser stream </script><script>alert(1)</script>',
      kind: 'feature',
      nativeKind: 'beads-item',
      status: 'open',
      trackerState: 'open',
      priority: 3,
      created: '2026-12-04T01:00:00.000Z',
      ready: false,
      parent: 'app-e1',
      requires: ['app-t1'],
      area: 0,
      refs: [],
      tracker: 'beads',
    },
    {
      id: 'app-t3',
      uri: 'urn:app/t3',
      name: 'Unlinked blocked task',
      kind: 'task',
      nativeKind: 'beads-item',
      status: 'blocked',
      trackerState: 'blocked',
      priority: 2,
      created: '2026-12-05T01:00:00.000Z',
      ready: false,
      requires: [],
      area: 0,
      refs: [],
      tracker: 'beads',
    },
    {
      id: 'app-def',
      uri: 'urn:app/def',
      name: 'Deferred low-priority cleanup',
      kind: 'chore',
      nativeKind: 'beads-item',
      status: 'deferred',
      trackerState: 'deferred',
      priority: null,
      created: '2026-12-05T02:00:00.000Z',
      ready: false,
      requires: [],
      area: 0,
      refs: [],
      tracker: 'beads',
    },
    {
      id: 'app-done',
      uri: 'urn:app/done',
      name: 'Baseline journal framing',
      kind: 'task',
      nativeKind: 'beads-item',
      status: 'closed',
      trackerState: 'closed',
      priority: 2,
      created: '2026-12-01T00:00:00.000Z',
      updated: '2026-12-06T03:00:00.000Z',
      closed: '2026-12-06T02:00:00.000Z',
      ready: false,
      parent: 'app-e1',
      requires: [],
      area: 0,
      refs: ['a'.repeat(40)],
      tracker: 'beads',
    },
    {
      id: 'app-old-closed',
      uri: 'urn:app/old-closed',
      name: 'Ancient closed item',
      kind: 'task',
      nativeKind: 'beads-item',
      status: 'closed',
      trackerState: 'closed',
      priority: 3,
      created: '2026-09-01T00:00:00.000Z',
      closed: '2026-09-02T00:00:00.000Z',
      ready: false,
      requires: [],
      area: 0,
      refs: [],
      tracker: 'beads',
    },
  ];
  const details: Record<string, WorkDetail> = Object.fromEntries(
    items.map((item) => [
      item.id,
      {
        description: item.id === 'app-t1' ? null : `Description for ${item.id}`,
        labels: item.id === 'app-d1' ? ['owner-input'] : ['streaming'],
        comments: [],
        events: [{ type: 'created', time: item.created!, actor: 'author' }],
      },
    ]),
  );
  return {
    schema: TRAJECTORY_SCHEMA,
    project: { name: 'demo-app', repoUrl: 'https://github.com/example/demo', tracker: 'beads' },
    sha: 'b'.repeat(40),
    at: '2026-12-10T04:00:00.000Z',
    previous: '2026-12-05T00:00:00.000Z',
    areas: [],
    areaSource: 'auto-derived',
    items,
    details,
    gitrefs: {
      ['a'.repeat(40)]: { time: '2026-12-06T01:30:00.000Z', subject: 'Implement app-done framing', inRevision: true },
    },
    coverage: {
      trackerStatus: 'read',
      populationComplete: true,
      dependenciesCollected: true,
      gitStatus: 'read',
      totalCommitsScanned: 12,
      commitsMatchingItems: 1,
      itemsWithCommits: 1,
      totalItems: items.length,
      withheldFields: 1,
      withheldTitles: 0,
      unresolvedRequiresCount: 0,
      historyCollected: true,
    },
  };
}

describe('@syzygy/trajectory-core pure core', () => {
  it('assigns areas order-independently across nested epics, cycles, and overlay rules', () => {
    const snap = makeFixture();
    const auto = assignAreas(snap.items, snap.details);
    expect(auto.areaSource).toBe('auto-derived');
    expect(auto.areas.length).toBeGreaterThanOrEqual(1);
    expect(snap.items.every((i) => i.area >= 0 && i.area < auto.areas.length)).toBe(true);

    // Order independence regression (R2-19): non-epic parent -> nested epic -> child yields identical areas in all 6 orders.
    const makeNested = (): { items: WorkItem[]; details: Record<string, WorkDetail> } => {
      const base: WorkItem[] = [
        { id: 'n-parent', uri: 'u:p', name: 'Wrapper task', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
        { id: 'n-epic', uri: 'u:e', name: 'Nested Storage Epic', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, parent: 'n-parent', requires: [], area: 0, refs: [] },
        { id: 'n-child', uri: 'u:c', name: 'Leaf item', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, parent: 'n-epic', requires: [], area: 0, refs: [] },
      ];
      const det: Record<string, WorkDetail> = Object.fromEntries(base.map((i) => [i.id, { labels: [], comments: [], events: [] }]));
      return { items: base, details: det };
    };
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    const results = perms.map((p) => {
      const { items, details } = makeNested();
      const ordered = p.map((idx) => items[idx]!);
      const res = assignAreas(ordered, details);
      return {
        areas: res.areas,
        map: Object.fromEntries(ordered.map((i) => [i.id, res.areas[i.area]])),
      };
    });
    for (const r of results) {
      expect(r.areas).toEqual(results[0]!.areas);
      expect(r.map).toEqual(results[0]!.map);
      expect(r.map['n-child']).toBe('Nested Storage Epic');
    }

    // Cyclic epic parentage determinism (R3-11): all 6 orderings resolve to the lexicographically smallest epic ID in the cycle.
    const makeCyclicEpics = (): { items: WorkItem[]; details: Record<string, WorkDetail> } => {
      const base: WorkItem[] = [
        { id: 'cyc-b', uri: 'u:b', name: 'Beta Cycle Epic', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, parent: 'cyc-a', requires: [], area: 0, refs: [] },
        { id: 'cyc-a', uri: 'u:a', name: 'Alpha Cycle Epic', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, parent: 'cyc-b', requires: [], area: 0, refs: [] },
        { id: 'cyc-leaf', uri: 'u:l', name: 'Cycle Leaf', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, parent: 'cyc-b', requires: [], area: 0, refs: [] },
      ];
      const det: Record<string, WorkDetail> = Object.fromEntries(base.map((i) => [i.id, { labels: [], comments: [], events: [] }]));
      return { items: base, details: det };
    };
    const cycResults = perms.map((p) => {
      const { items, details } = makeCyclicEpics();
      const ordered = p.map((idx) => items[idx]!);
      const res = assignAreas(ordered, details);
      return Object.fromEntries(ordered.map((i) => [i.id, res.areas[i.area]]));
    });
    for (const r of cycResults) {
      expect(r['cyc-a']).toBe('Alpha Cycle Epic');
      expect(r['cyc-b']).toBe('Alpha Cycle Epic');
      expect(r['cyc-leaf']).toBe('Alpha Cycle Epic');
    }

    // Non-epic parent cycle with an outside epic whose parent enters the cycle (Neon #3 / R4-12):
    // cycle nodes n1/n2 must NEVER inherit the outside epic regardless of enumeration order!
    const makeNonEpicCycle = (): { items: WorkItem[]; details: Record<string, WorkDetail> } => {
      const base: WorkItem[] = [
        { id: 'n1', uri: 'u:n1', name: 'Cycle Task 1', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, parent: 'n2', requires: [], area: 0, refs: [] },
        { id: 'n2', uri: 'u:n2', name: 'Cycle Task 2', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, parent: 'n1', requires: [], area: 0, refs: [] },
        { id: 'e1', uri: 'u:e1', name: 'Outside Epic', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, parent: 'n1', requires: [], area: 0, refs: [] },
        { id: 'ch', uri: 'u:ch', name: 'Outside Child', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, parent: 'e1', requires: [], area: 0, refs: [] },
      ];
      const det: Record<string, WorkDetail> = Object.fromEntries(base.map((i) => [i.id, { labels: [], comments: [], events: [] }]));
      return { items: base, details: det };
    };
    for (const order of [[0, 1, 2, 3], [2, 3, 0, 1], [3, 2, 1, 0], [1, 2, 0, 3]]) {
      const { items, details } = makeNonEpicCycle();
      const ordered = order.map((idx) => items[idx]!);
      const res = assignAreas(ordered, details);
      const map = Object.fromEntries(ordered.map((i) => [i.id, res.areas[i.area]]));
      expect(map['n1']).toBe('Other work');
      expect(map['n2']).toBe('Other work');
      expect(map['e1']).toBe('Outside Epic');
      expect(map['ch']).toBe('Outside Epic');
    }

    // Reversing equally-applicable labels produces the exact same auto-derived area (VIS-7, R1-05 / Claude Med #4).
    const makeLabelOrderCase = (labelsForMixed: string[]): { items: WorkItem[]; details: Record<string, WorkDetail> } => {
      const base: WorkItem[] = [
        { id: 'l-1', uri: 'u:1', name: 'One', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
        { id: 'l-2', uri: 'u:2', name: 'Two', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
        { id: 'l-3', uri: 'u:3', name: 'Three', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      ];
      const det: Record<string, WorkDetail> = {
        'l-1': { labels: ['alpha'], comments: [], events: [] },
        'l-2': { labels: ['beta'], comments: [], events: [] },
        'l-3': { labels: labelsForMixed, comments: [], events: [] },
      };
      return { items: base, details: det };
    };
    const lCaseA = makeLabelOrderCase(['alpha', 'beta']);
    const lCaseB = makeLabelOrderCase(['beta', 'alpha']);
    const lResA = assignAreas(lCaseA.items, lCaseA.details);
    const lResB = assignAreas(lCaseB.items, lCaseB.details);
    expect(lResA.areas).toEqual(lResB.areas);
    expect(lCaseA.items.find((i) => i.id === 'l-3')?.area).toBe(lCaseB.items.find((i) => i.id === 'l-3')?.area);
  });

  it('rejects unsafe regex patterns in compileSafePattern and overlay area rules', () => {
    const snap = makeFixture();
    // Shared constrained pattern compiler rejects lookarounds, backreferences, quantified groups, alternation cascades, >2 unbounded quantifiers, and long patterns (R4-13 / Claude #4 / Neon F-01).
    expect(compileSafePattern('C[0-9]+')).not.toBeNull();
    expect(compileSafePattern('\\bC[0-9]{2}\\b')).not.toBeNull();
    expect(compileSafePattern('\\bC[0-9]{1,2}\\b')).not.toBeNull();
    expect(compileSafePattern('(?:auth|oauth|login|sso)')).not.toBeNull();
    expect(compileSafePattern('(a+)+$')).toBeNull();
    expect(compileSafePattern('((a+))+$')).toBeNull();
    expect(compileSafePattern('(a+b?)+$')).toBeNull();
    expect(compileSafePattern('((a|a))*$')).toBeNull();
    expect(compileSafePattern('(a|aa)+')).toBeNull();
    expect(compileSafePattern(`${'(|a)'.repeat(10)}b`)).toBeNull();
    expect(compileSafePattern(`${'(a|aa)'.repeat(8)}b`)).toBeNull();
    expect(compileSafePattern('a*a*a*a*a*a*b')).toBeNull();
    expect(compileSafePattern('a+b+c+')).toBeNull();
    // Cubic/multiplicative backtracking & wide-branch amplification rejected (Neon F-1 / Claude #5 / Neon R2-F4).
    expect(compileSafePattern('foo.*bar')).not.toBeNull();
    expect(compileSafePattern('.*.*z')).toBeNull();
    expect(compileSafePattern('a{1,200}a{1,200}z')).toBeNull();
    expect(compileSafePattern('.*.*a?a?a?a?z')).toBeNull();
    expect(compileSafePattern('.*a?a?z')).toBeNull();
    expect(compileSafePattern(Array(13).fill('.*a?a?z').join('|'))).toBeNull();
    expect(compileSafePattern('.*a|.*b|.*c')).toBeNull();
    expect(compileSafePattern('.*a?a?a?a?a?z')).toBeNull();
    expect(compileSafePattern('.*.*.?.?.?.?x')).toBeNull();
    expect(compileSafePattern('a{0,16}a{0,16}a{0,16}a{0,16}x')).toBeNull();
    expect(compileSafePattern('(?i:foo)')).toBeNull();
    expect(compileSafePattern('(?=foo)bar')).toBeNull();
    expect(compileSafePattern('(a)\\1')).toBeNull();
    expect(compileSafePattern('a'.repeat(121))).toBeNull();

    // Bounded overlay regex safety: catastrophic backtracking / oversized patterns never hang or throw.
    const custom = assignAreas(snap.items, snap.details, [
      { name: 'Auth', pattern: 'auth' },
      { name: 'UnsafeNested', pattern: '(a+)+$' },
      { name: 'TooLong', pattern: 'a'.repeat(200) },
    ]);
    expect(custom.areaSource).toBe('overlay');
    expect(custom.areas).toEqual(['Auth', 'UnsafeNested', 'TooLong', 'Other work']);
    expect(snap.items.find((i) => i.id === 'app-d1')?.area).toBe(0);
    expect(snap.items.find((i) => i.id === 'app-t1')?.area).toBe(3);
  });

  it('computes SCC-bitset dependency reach, waiting-leaf queue inclusion, priority ordering, cycles, and sparse fast path', () => {
    // Null priority sorts strictly after any explicit numeric priority (R3-12).
    expect(prioritySortKey(null)).toBeGreaterThan(prioritySortKey(9999));
    expect(prioritySortKey(0)).toBeLessThan(prioritySortKey(1));

    const snap = makeFixture();
    const idx = buildDependencyIndex(snap.items);
    expect(idx.clearsById.get('app-d1')).toBe(1);
    expect(idx.reachCountById.get('app-d1')).toBe(2);
    expect(idx.unlinkedBlocked.map((t) => t.id).sort()).toEqual(['app-d1', 'app-t3']);
    expect(idx.cycleCount).toBe(0);

    // Open waiting leaf (app-t2 waiting on app-t1) is blocked AND included in Dependency lab queue (R3-02).
    const appT2 = snap.items.find((i) => i.id === 'app-t2')!;
    expect(isBlocked(appT2, idx)).toBe(true);
    expect(idx.queue.map((t) => t.id)).toContain('app-t2');

    // Open leaf with ONLY unresolved external prereq is NOT labeled confirmed blocked (R2-10),
    // yet stays queued, has hasUnresolvedDependency=true, and prevents direct clearance (R2-11 / R3-02).
    const withUnres = makeFixture();
    withUnres.items.find((i) => i.id === 'app-t1')!.unresolvedRequires = 1;
    withUnres.items.push({
      id: 'app-ext-wait',
      uri: 'urn:app/ext-wait',
      name: 'Waiting on missing external blocker',
      kind: 'task',
      status: 'open',
      priority: 2,
      created: '2026-12-05T03:00:00.000Z',
      ready: true,
      requires: [],
      unresolvedRequires: 1,
      area: 0,
      refs: [],
    });
    const uIdx = buildDependencyIndex(withUnres.items);
    expect(uIdx.clearsById.get('app-d1')).toBe(0);
    const extWait = withUnres.items.find((i) => i.id === 'app-ext-wait')!;
    expect(isBlocked(extWait, uIdx)).toBe(false);
    expect(hasUnresolvedDependency(extWait, uIdx)).toBe(true);
    expect(isReadyToStart(extWait, uIdx, 'complete')).toBe(false);
    expect(hasReadinessConflict(extWait, uIdx, 'complete')).toBe(true);
    expect(uIdx.queue.map((t) => t.id)).toContain('app-ext-wait');

    // Local prerequisite with unknown tracker status stays visible without claiming confirmed blocking or direct clearance (R3-10).
    const unkPrereqItems: WorkItem[] = [
      { id: 'u-x', uri: 'u:x', name: 'Unknown status prereq', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T00:00:00Z', ready: null, requires: [], area: 0, refs: [] },
      { id: 'u-y', uri: 'u:y', name: 'Open dependent', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T01:00:00Z', ready: true, requires: ['u-x'], area: 0, refs: [] },
      { id: 'u-p', uri: 'u:p', name: 'Proposed ready', kind: 'task', status: 'proposed', priority: 2, created: '2026-12-01T02:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'u-ok', uri: 'u:ok', name: 'Truly ready open', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T03:00:00Z', ready: true, requires: [], area: 0, refs: [] },
    ];
    const unkIdx = buildDependencyIndex(unkPrereqItems);
    expect(isBlocked(unkPrereqItems[1]!, unkIdx)).toBe(false);
    expect(hasUnresolvedDependency(unkPrereqItems[1]!, unkIdx)).toBe(true);
    expect(unkIdx.clearsById.get('u-x')).toBe(0);
    expect(unkIdx.unknownPendingById.get('u-y')?.map((i) => i.id)).toEqual(['u-x']);
    expect(unkIdx.queue.map((i) => i.id)).toContain('u-x');
    expect(unkIdx.queue.map((i) => i.id)).toContain('u-y');
    // Centralized readiness across status, unresolved prereqs, and coverage completeness (R3-08 / S-05).
    expect(isReadyToStart(unkPrereqItems[1]!, unkIdx, 'complete')).toBe(false);
    expect(isReadyToStart(unkPrereqItems[2]!, unkIdx, 'complete')).toBe(false);
    expect(isReadyToStart(unkPrereqItems[3]!, unkIdx, 'complete')).toBe(true);
    expect(isReadyToStart(unkPrereqItems[3]!, unkIdx, 'partial')).toBe(false);
    expect(hasReadinessConflict(unkPrereqItems[2]!, unkIdx, 'complete')).toBe(true);
    expect(hasReadinessConflict(unkPrereqItems[3]!, unkIdx, 'partial')).toBe(true);

    // Unknown-status DEPENDENT does not inflate confirmed direct unlocks or reach, while mixed known+unknown dependents clear only the known one (R4-06).
    // Transitive unknown downstream (`c unknown -> b open -> a open`) propagates `unknownDownstreamIds` across the chain (R5-09 / Claude Low #1).
    const unkDepItems: WorkItem[] = [
      { id: 'd-ready', uri: 'u:dr', name: 'Ready enabler', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'd-unk-child', uri: 'u:duc', name: 'Unknown dependent', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T01:00:00Z', ready: null, requires: ['d-ready'], area: 0, refs: [] },
    ];
    const unkDepIdx = buildDependencyIndex(unkDepItems);
    expect(unkDepIdx.clearsById.get('d-ready')).toBe(0);
    expect(unkDepIdx.reachCountById.get('d-ready')).toBe(0);
    expect(unkDepIdx.unknownChildrenById.get('d-ready')?.map((i) => i.id)).toEqual(['d-unk-child']);
    expect(unkDepIdx.unknownDownstreamIds.has('d-ready')).toBe(true);
    const unkOnlyBets = resolveBets(unkDepItems);
    expect(unkOnlyBets[0]?.why).toMatch(/downstream impact unknown/i);
    expect(unkOnlyBets[0]?.why).not.toContain('0 direct unlocks, 0 downstream');
    const mixedDepItems: WorkItem[] = [
      ...unkDepItems,
      { id: 'd-open-child', uri: 'u:doc', name: 'Open dependent', kind: 'task', status: 'blocked', priority: 2, created: '2026-12-01T02:00:00Z', ready: false, requires: ['d-ready'], area: 0, refs: [] },
    ];
    const mixedDepIdx = buildDependencyIndex(mixedDepItems);
    expect(mixedDepIdx.clearsById.get('d-ready')).toBe(1);
    expect(mixedDepIdx.reachCountById.get('d-ready')).toBe(1);
    expect(mixedDepIdx.unknownChildrenById.get('d-ready')?.map((i) => i.id)).toEqual(['d-unk-child']);
    expect(mixedDepIdx.unknownDownstreamIds.has('d-ready')).toBe(true);
    const transitiveUnkItems: WorkItem[] = [
      { id: 'tu-a', uri: 'u:tua', name: 'Root open', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'tu-b', uri: 'u:tub', name: 'Mid open', kind: 'task', status: 'blocked', priority: 2, created: '2026-12-01T01:00:00Z', ready: false, requires: ['tu-a'], area: 0, refs: [] },
      { id: 'tu-c', uri: 'u:tuc', name: 'Leaf unknown', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T02:00:00Z', ready: null, requires: ['tu-b'], area: 0, refs: [] },
    ];
    const tuIdx = buildDependencyIndex(transitiveUnkItems);
    expect(tuIdx.clearsById.get('tu-a')).toBe(1);
    expect(tuIdx.reachCountById.get('tu-a')).toBe(1);
    expect(tuIdx.unknownChildrenById.get('tu-a')).toEqual([]);
    expect(tuIdx.unknownDownstreamIds.has('tu-a')).toBe(true);
    expect(tuIdx.unknownDownstreamIds.has('tu-b')).toBe(true);

    // Deferred dependent separation (R5-10): deferred-only dependent yields 0 open clears/reach while preserved in childrenById,
    // and open work transitively behind a deferred link is counted in reach without inflating clears.
    const defDepItems: WorkItem[] = [
      { id: 'dd-x', uri: 'u:ddx', name: 'Open prereq', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'dd-d', uri: 'u:ddd', name: 'Deferred child', kind: 'task', status: 'deferred', priority: 2, created: '2026-12-01T01:00:00Z', ready: false, requires: ['dd-x'], area: 0, refs: [] },
    ];
    const defDepIdx = buildDependencyIndex(defDepItems);
    expect(defDepIdx.clearsById.get('dd-x')).toBe(0);
    expect(defDepIdx.reachCountById.get('dd-x')).toBe(0);
    expect(defDepIdx.childrenById.get('dd-x')?.map((i) => i.id)).toEqual(['dd-d']);
    const defDepBets = resolveBets(defDepItems);
    expect(defDepBets[0]?.next).toEqual([]);
    expect(defDepBets[0]?.why).toContain('1 deferred dependent');
    const mixedDefChain: WorkItem[] = [
      ...defDepItems,
      { id: 'dd-y', uri: 'u:ddy', name: 'Open waiting on deferred', kind: 'task', status: 'blocked', priority: 2, created: '2026-12-01T02:00:00Z', ready: false, requires: ['dd-d'], area: 0, refs: [] },
    ];
    const mixedDefIdx = buildDependencyIndex(mixedDefChain);
    expect(mixedDefIdx.clearsById.get('dd-x')).toBe(0);
    expect(mixedDefIdx.reachCountById.get('dd-x')).toBe(1);
    expect(mixedDefIdx.reachCountById.get('dd-d')).toBe(1);
    expect(isBlocked(mixedDefChain[2]!, mixedDefIdx)).toBe(true);

    // Self-loop is ignored cleanly in graph math (R2-E5).
    const selfLoop = makeFixture();
    selfLoop.items.find((i) => i.id === 'app-t3')!.requires.push('app-t3');
    const sIdx = buildDependencyIndex(selfLoop.items);
    expect(sIdx.clearsById.get('app-t3')).toBe(0);
    expect(sIdx.reachCountById.get('app-t3')).toBe(0);
    expect(sIdx.pendingById.get('app-t3')).toEqual([]);

    // Cycle between app-t1 and app-t2: reach AND cycleCount stay invariant even when input items are reversed (R1-05).
    const cyclic = makeFixture();
    cyclic.items.find((i) => i.id === 'app-t1')!.requires.push('app-t2');
    const cIdx = buildDependencyIndex(cyclic.items);
    const cIdxRev = buildDependencyIndex([...cyclic.items].reverse());
    expect(cIdx.cycleCount).toBeGreaterThanOrEqual(1);
    expect(cIdxRev.cycleCount).toBe(cIdx.cycleCount);
    expect(cIdx.reachCountById.get('app-d1')).toBe(2);
    expect(cIdx.reachCountById.get('app-t1')).toBe(1);
    expect(cIdx.reachCountById.get('app-t2')).toBe(1);
    // 3-node multi-cycle graph preserves identical cycleCount regardless of input enumeration order (Codex R1-05).
    const triCycle: WorkItem[] = [
      { id: 'm-1', uri: 'u:m1', name: 'M1', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: false, requires: ['m-2', 'm-3'], area: 0, refs: [] },
      { id: 'm-2', uri: 'u:m2', name: 'M2', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: false, requires: ['m-1', 'm-3'], area: 0, refs: [] },
      { id: 'm-3', uri: 'u:m3', name: 'M3', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: false, requires: ['m-1'], area: 0, refs: [] },
    ];
    expect(buildDependencyIndex(triCycle).cycleCount).toBe(buildDependencyIndex([...triCycle].reverse()).cycleCount);

    // Public core helpers classify unmapped statuses as unknown (never open) (ASR-05).
    const unmappedCore: WorkItem[] = [
      { id: 'um-1', uri: 'u:um1', name: 'Unmapped raw status', kind: 'task', status: 'new_state', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'um-2', uri: 'u:um2', name: 'Open waiting on unmapped', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T01:00:00Z', ready: true, requires: ['um-1'], area: 0, refs: [] },
    ];
    expect(isOpenWork(unmappedCore[0]!)).toBe(false);
    const umIdx = buildDependencyIndex(unmappedCore);
    expect(umIdx.clearsById.get('um-1')).toBe(0);
    expect(umIdx.unknownPendingById.get('um-2')?.map((i) => i.id)).toEqual(['um-1']);
    expect(isBlocked(unmappedCore[1]!, umIdx)).toBe(false);
    expect(hasUnresolvedDependency(unmappedCore[1]!, umIdx)).toBe(true);
  });

  it('scales cleanly across 1,000-node chains and sparse or edgeless dependency graphs', () => {
    // 1,000-node live chain must compute exact transitive reach cleanly without recursion overflow.
    const chain: WorkItem[] = Array.from({ length: 1000 }, (_, i) => ({
      id: `c-${String(i).padStart(4, '0')}`,
      uri: `urn:chain/${i}`,
      name: `Node ${i}`,
      kind: 'task',
      status: i === 0 ? 'open' : 'blocked',
      priority: 2,
      created: '2026-12-01T00:00:00.000Z',
      ready: i === 0,
      requires: i > 0 ? [`c-${String(i - 1).padStart(4, '0')}`] : [],
      area: 0,
      refs: [],
    }));
    const chainIdx = buildDependencyIndex(chain);
    expect(chainIdx.reachCountById.get('c-0000')).toBe(999);
    expect(chainIdx.reachCountById.get('c-0500')).toBe(499);
    expect(chainIdx.reachCountById.get('c-0999')).toBe(0);

    // Sparse active-vertex compaction: 1,000 live items with only 3 connected vertices computes exact reach.
    const sparse = chain.map((c, i) => ({
      ...c,
      requires: i === 1 ? ['c-0000'] : i === 2 ? ['c-0001'] : [],
    }));
    const spIdx = buildDependencyIndex(sparse);
    expect(spIdx.reachCountById.get('c-0000')).toBe(2);
    expect(spIdx.reachCountById.get('c-0001')).toBe(1);
    expect(spIdx.reachCountById.get('c-0002')).toBe(0);
    expect(spIdx.reachCountById.get('c-0500')).toBe(0);

    // Edgeless sparse graph fast path returns zero reach cleanly.
    const edgeless = chain.map((c) => ({ ...c, requires: [] }));
    const eIdx = buildDependencyIndex(edgeless);
    expect(eIdx.reachCountById.get('c-0000')).toBe(0);
  });

  it('computes bounded (previousAt, captureAt] window delta, separates undated closures, and derives UTC day axis', () => {
    const snap = makeFixture();
    for (const item of snap.items) item.old = item.id === 'app-old-closed' ? 'closed' : 'open';
    // Add an undated closure since prior capture AND a future-dated item past snap.at (R3-13, R3-26).
    snap.items.push(
      {
        id: 'app-closed-undated',
        uri: 'urn:app/closed-undated',
        name: 'Closed without timestamp',
        kind: 'task',
        status: 'closed',
        old: 'open',
        priority: 2,
        created: '2026-12-01T00:00:00.000Z',
        ready: false,
        requires: [],
        area: 0,
        refs: [],
      },
      {
        id: 'app-future',
        uri: 'urn:app/future',
        name: 'Future-dated item past captureAt',
        kind: 'task',
        status: 'closed',
        priority: 2,
        created: '2026-12-12T00:00:00.000Z',
        closed: '2026-12-13T00:00:00.000Z',
        ready: false,
        requires: [],
        area: 0,
        refs: [],
      },
    );
    // Simulate app-d1 having been reopened since prior capture (priorUnfinishedCount = 5: 4 prior + app-closed-undated -> otherDelta = 1).
    const win = computeWindowSummary(snap.items, snap.previous, 5, snap.at, 'confirmed-live-v2');
    expect(win.priorUnfinishedBasisKnown).toBe(true);
    expect(win.created.map((t) => t.id)).toEqual(['app-t3', 'app-def']);
    expect(win.closed.map((t) => t.id)).toEqual(['app-done']);
    expect(win.closedUndated.map((t) => t.id)).toEqual(['app-closed-undated']);
    expect(win.createdAndClosed).toEqual([]);
    expect(
      win.earlierUnfinishedCount! + win.created.length - win.closed.length - win.closedUndated.length + win.otherDelta!,
    ).toBe(win.unfinishedNow.length);
    expect(win.otherDelta).toBe(1);

    // Undated items must not be counted in Created, AND future timestamps past captureAt are excluded even without a prior snapshot (R4-18).
    const withUndated = makeFixture();
    withUndated.items[0]!.created = null;
    withUndated.items.push({
      id: 'app-all-future',
      uri: 'urn:app/all-future',
      name: 'Future item without prior',
      kind: 'task',
      status: 'closed',
      priority: 2,
      created: '2026-12-12T00:00:00.000Z',
      closed: '2026-12-13T00:00:00.000Z',
      ready: false,
      requires: [],
      area: 0,
      refs: [],
    });
    const allWin = computeWindowSummary(withUndated.items, undefined, undefined, withUndated.at);
    expect(allWin.created).toHaveLength(withUndated.items.length - 2);
    expect(allWin.closed.some((t) => t.id === 'app-all-future')).toBe(false);
    // Disjoint closed vs closedUndated when previousAt is omitted (Neon F-8 / S-4).
    const undatedAllItems: WorkItem[] = [
      { id: 'c-dated', uri: 'u:cd', name: 'Dated closed', kind: 'task', status: 'closed', priority: 2, created: '2026-12-01T00:00:00.000Z', closed: '2026-12-05T00:00:00.000Z', ready: false, requires: [], area: 0, refs: [] },
      { id: 'c-nodate', uri: 'u:cn', name: 'Undated closed', kind: 'task', status: 'closed', priority: 2, created: '2026-12-01T00:00:00.000Z', ready: false, requires: [], area: 0, refs: [] },
    ];
    const disjointWin = computeWindowSummary(undatedAllItems, undefined, undefined, '2026-12-10T00:00:00.000Z');
    expect(disjointWin.closed.map((t) => t.id)).toEqual(['c-dated']);
    expect(disjointWin.closedUndated.map((t) => t.id)).toEqual(['c-nodate']);

    // Prior unknown status + undated closure stays indeterminate (never asserted as -1 net closure),
    // and unknown-status live items stay distinct from confirmed unfinishedNow (ASR-03).
    const unkPriorItems: WorkItem[] = [
      { id: 'up-1', uri: 'u:up1', name: 'Unknown prior now undated closed', kind: 'task', status: 'closed', old: 'unknown', priority: 2, created: '2026-12-01T00:00:00.000Z', ready: false, requires: [], area: 0, refs: [] },
      { id: 'up-2', uri: 'u:up2', name: 'Still unknown status', kind: 'task', status: 'unknown', old: 'unknown', priority: 2, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
    ];
    const unkPriorWin = computeWindowSummary(unkPriorItems, '2026-12-05T00:00:00.000Z', 0, '2026-12-10T00:00:00.000Z', 'confirmed-live-v2');
    expect(unkPriorWin.closedUndated).toEqual([]);
    expect(unkPriorWin.closedUndatedUnknownPrior.map((t) => t.id)).toEqual(['up-1']);
    expect(unkPriorWin.unfinishedNow).toEqual([]);
    expect(unkPriorWin.unknownStatusNow.map((t) => t.id)).toEqual(['up-2']);
    expect(unkPriorWin.netDelta).toBe(0);

    // Pre-A-546 historical snapshot lacking `priorUnfinishedBasis` retains dated activity while keeping earlier confirmed count / net delta unknown (Codex R3-03).
    const legacyBasisItems: WorkItem[] = [
      { id: 'lb-u', uri: 'u:lbu', name: 'Unchanged unknown', kind: 'task', status: 'unknown', old: 'unknown', priority: 2, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
      { id: 'lb-c', uri: 'u:lbc', name: 'Closed in window', kind: 'task', status: 'closed', old: 'open', priority: 2, created: '2026-12-01T00:00:00.000Z', closed: '2026-12-07T00:00:00.000Z', ready: false, requires: [], area: 0, refs: [] },
    ];
    const legacyBasisWin = computeWindowSummary(legacyBasisItems, '2026-12-05T00:00:00.000Z', 2, '2026-12-10T00:00:00.000Z');
    expect(legacyBasisWin.priorUnfinishedBasisKnown).toBe(false);
    expect(legacyBasisWin.earlierUnfinishedCount).toBeNull();
    expect(legacyBasisWin.rawPriorUnfinishedCount).toBe(2);
    expect(legacyBasisWin.netDelta).toBeNull();
    expect(legacyBasisWin.otherDelta).toBeNull();
    expect(legacyBasisWin.closed.map((t) => t.id)).toEqual(['lb-c']);

    // Default effort rate map includes `pr: 2` only when PR records exist.
    expect(defaultEffortHoursFor(snap.items)['pr']).toBeUndefined();
    const prOnly: WorkItem[] = [{ ...snap.items[0]!, id: 'pr-1', kind: 'pr' }];
    expect(defaultEffortHoursFor(prOnly)['pr']).toBe(2);

    // Sub-millisecond window boundaries compare identically across validation and Change review (R3-04).
    const subWinItems: WorkItem[] = [
      { id: 'sm-1', uri: 'u:sm1', name: 'Created inside same ms', kind: 'task', status: 'closed', priority: 2, created: '2026-12-10T04:00:00.000500Z', closed: '2026-12-10T04:00:00.000700Z', ready: false, requires: [], area: 0, refs: [] },
    ];
    const subWin = computeWindowSummary(subWinItems, '2026-12-10T04:00:00.000100Z', 0, '2026-12-10T04:00:00.000900Z', 'confirmed-live-v2');
    expect(subWin.created.map((t) => t.id)).toEqual(['sm-1']);
    expect(subWin.closed.map((t) => t.id)).toEqual(['sm-1']);

    const days = deriveDayAxis(snap.items, snap.at, 10);
    expect(days).toHaveLength(10);
    expect(days.at(-1)).toBe('2026-12-10');
  });

  it('enforces strict ISO-8601 timestamps and cross-field snapshot validation invariants', () => {
    const snap = makeFixture();
    const { areas, areaSource } = assignAreas(snap.items, snap.details);
    snap.areas = areas;
    snap.areaSource = areaSource;
    expect(validateSnapshot(snap)).toEqual([]);

    // Undated closed item is valid (VIS-2: never force invented closed dates).
    const undatedClosed = makeFixture();
    const uAreas = assignAreas(undatedClosed.items, undatedClosed.details);
    undatedClosed.areas = uAreas.areas;
    undatedClosed.areaSource = uAreas.areaSource;
    delete undatedClosed.items.find((i) => i.id === 'app-done')!.closed;
    expect(validateSnapshot(undatedClosed)).toEqual([]);

    // Strict ISO-8601 timestamp parsing rejects zone-less strings and calendar rollovers while preserving sub-ms UTC precision (R5-11 / R3-04).
    expect(parseStrictIsoTimestamp('2026-12-01T00:00:00Z')).toBe('2026-12-01T00:00:00.000Z');
    expect(parseStrictIsoTimestamp('2026-12-13T13:53:22.123456+08:00')).toBe('2026-12-13T05:53:22.123456Z');
    expect(parseStrictIsoTimestamp('2026-12-13T13:53:22.123000+08:00')).toBe('2026-12-13T05:53:22.123Z');
    expect(parseStrictIsoTimestamp('2024-02-29T12:00:00Z')).toBe('2024-02-29T12:00:00.000Z');
    expect(isStrictIsoTimestamp('2026-12-01T00:00:00')).toBe(false);
    expect(isStrictIsoTimestamp('2026-12-01')).toBe(false);
    expect(isStrictIsoTimestamp('2026-02-30T00:00:00Z')).toBe(false);
    expect(isStrictIsoTimestamp('2025-02-29T00:00:00Z')).toBe(false);
    expect(isStrictIsoTimestamp('2026-04-31T00:00:00Z')).toBe(false);
    expect(isStrictIsoTimestamp('2026-12-01T24:00:00Z')).toBe(false);
    expect(isStrictIsoTimestamp('2026-12-01T00:00:00+25:00')).toBe(false);
    expect(isStrictIsoTimestamp('0000-01-01T00:00:00+08:00')).toBe(false);

    // validateSnapshot enforces strict timezone/calendar timestamps, sub-ms ordering, unavailable-tracker item emptiness, and non-empty event types (R5-11 / R1-04 / R1-12).
    const badTsSnap = makeFixture();
    const btsAreas = assignAreas(badTsSnap.items, badTsSnap.details);
    badTsSnap.areas = btsAreas.areas;
    badTsSnap.areaSource = btsAreas.areaSource;
    badTsSnap.at = '2026-12-10T04:00:00';
    badTsSnap.items[0]!.created = '2026-02-30T00:00:00Z';
    const tsIssues = validateSnapshot(badTsSnap);
    expect(tsIssues.some((i) => i.code === 'CAPTURE_TIME')).toBe(true);
    expect(tsIssues.some((i) => i.code === 'ITEM_CREATED')).toBe(true);

    const subMsSnap = makeFixture();
    subMsSnap.areas = btsAreas.areas;
    subMsSnap.at = '2026-12-10T04:00:00.000100Z';
    subMsSnap.previous = '2026-12-10T04:00:00.000900Z';
    expect(validateSnapshot(subMsSnap).some((i) => i.code === 'PREVIOUS_AFTER_CAPTURE')).toBe(true);

    const unreadableWithItems = makeFixture();
    unreadableWithItems.areas = btsAreas.areas;
    unreadableWithItems.coverage.trackerStatus = 'unreadable';
    unreadableWithItems.coverage.populationComplete = false;
    expect(validateSnapshot(unreadableWithItems).some((i) => i.code === 'COVERAGE_CONTRADICTION')).toBe(true);

    const blankEventSnap = makeFixture();
    blankEventSnap.areas = btsAreas.areas;
    blankEventSnap.details['app-d1']!.events = [{ type: '', time: '2026-12-02T01:00:00.000Z' }];
    expect(validateSnapshot(blankEventSnap).some((i) => i.code === 'DETAIL_EVENTS')).toBe(true);

    const bad = makeFixture();
    const badAreas = assignAreas(bad.items, bad.details);
    bad.areas = badAreas.areas;
    bad.areaSource = badAreas.areaSource;
    bad.sha = 'not-hex-sha';
    bad.priorHead = 'bad-prior-head';
    bad.project.id = 'not-64-hex';
    bad.items[0]!.requires.push('does-not-exist', bad.items[0]!.id); // dangling + self-requires
    bad.items[0]!.unresolvedRequires = 2;
    bad.items[1]!.closed = '2026-12-06T00:00:00.000Z'; // open item with closed date -> CLOSED_STATUS_MISMATCH
    bad.items[1]!.defer = 'not-a-date';
    bad.items[2]!.area = Number.NaN;
    bad.items[2]!.titleWithheld = true; // non-canonical name alongside titleWithheld -> TITLE_WITHHELD_TEXT
    bad.items[3]!.parent = bad.items[3]!.id; // self-parent
    bad.items[3]!.priority = 1e21; // excessive priority -> ITEM_PRIORITY
    bad.items[4]!.refs.push('deadbeef'.repeat(5)); // dangling gitref -> DANGLING_GITREF
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (bad.details['app-t1']!.comments as any).push(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (bad.gitrefs as any)['bad-key'] = { time: 'bad', subject: 'x' };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    bad.recentCommits = [null as any];
    bad.items.push({ ...bad.items[4]!, id: 'toString', uri: 'urn:app/toString', parent: undefined, requires: [], refs: [] });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (bad.project as any).repoUrl = 12345;
    bad.digest = 'not-a-sha256';
    bad.previous = '2026-12-15T00:00:00.000Z'; // previous > at -> PREVIOUS_AFTER_CAPTURE
    bad.coverage.totalItems = 999;
    bad.coverage.trackerStatus = 'withheld';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (bad.coverage as any).historyCollected = 'api_key=sk-history_leak';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (bad.coverage as any).historySkippedReason = 'api_key=sk-reason_leak';
    const issues = validateSnapshot(bad);
    expect(issues.some((i) => i.code === 'SHA')).toBe(true);
    expect(issues.some((i) => i.code === 'PRIOR_HEAD')).toBe(true);
    expect(issues.some((i) => i.code === 'PREVIOUS_AFTER_CAPTURE')).toBe(true);
    expect(issues.some((i) => i.code === 'PROJECT_ID')).toBe(true);
    expect(issues.some((i) => i.code === 'DANGLING_REQUIRES')).toBe(true);
    expect(issues.some((i) => i.code === 'SELF_REQUIRES')).toBe(true);
    expect(issues.some((i) => i.code === 'CLOSED_STATUS_MISMATCH')).toBe(true);
    expect(issues.some((i) => i.code === 'ITEM_DEFER')).toBe(true);
    expect(issues.some((i) => i.code === 'TITLE_WITHHELD_TEXT')).toBe(true);
    expect(issues.some((i) => i.code === 'AREA_RANGE')).toBe(true);
    expect(issues.some((i) => i.code === 'SELF_PARENT')).toBe(true);
    expect(issues.some((i) => i.code === 'ITEM_PRIORITY')).toBe(true);
    expect(issues.some((i) => i.code === 'DANGLING_GITREF')).toBe(true);
    expect(issues.some((i) => i.code === 'GITREF_SHA')).toBe(true);
    expect(issues.some((i) => i.code === 'RECENT_COMMIT_SHAPE')).toBe(true);
    expect(issues.some((i) => i.code === 'DETAIL_COMMENTS')).toBe(true);
    expect(issues.some((i) => i.code === 'MISSING_DETAIL' && i.itemId === 'toString')).toBe(true);
    expect(issues.some((i) => i.code === 'PROJECT_REPO_URL')).toBe(true);
    expect(issues.some((i) => i.code === 'DIGEST')).toBe(true);
    expect(issues.some((i) => i.code === 'COVERAGE_TOTAL_MISMATCH')).toBe(true);
    expect(issues.some((i) => i.code === 'COVERAGE_UNRESOLVED_MISMATCH')).toBe(true);
    expect(issues.some((i) => i.code === 'COVERAGE_CONTRADICTION')).toBe(true);
    expect(issues.some((i) => i.code === 'COVERAGE_HISTORY')).toBe(true);
    // Exact unresolvedRequiresCount reconciliation also rejects inflated aggregate > sum (R4-06).
    const inflatedUnres = makeFixture();
    const infAreas = assignAreas(inflatedUnres.items, inflatedUnres.details);
    inflatedUnres.areas = infAreas.areas;
    inflatedUnres.areaSource = infAreas.areaSource;
    inflatedUnres.coverage.unresolvedRequiresCount = 3;
    expect(validateSnapshot(inflatedUnres).some((i) => i.code === 'COVERAGE_UNRESOLVED_MISMATCH')).toBe(true);
    // priorUnfinishedBasis accepts 'confirmed-live-v2' and rejects invalid strings (Codex R2-03).
    const basisSnap = makeFixture();
    basisSnap.areas = infAreas.areas;
    basisSnap.areaSource = infAreas.areaSource;
    basisSnap.priorUnfinishedBasis = 'confirmed-live-v2';
    expect(validateSnapshot(basisSnap)).toEqual([]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (basisSnap as any).priorUnfinishedBasis = 'legacy-v1';
    expect(validateSnapshot(basisSnap).some((i) => i.code === 'PRIOR_UNFINISHED_BASIS')).toBe(true);
    expect(validateSnapshot({} as TrajectorySnapshot).some((i) => i.code === 'SCHEMA')).toBe(true);
  });

  it('resolves auto-derived and editorial bets with core-computed counts and explicit dependency coverage states', () => {
    expect(dependencyCoverageState('beads', { trackerStatus: 'read', populationComplete: true, dependenciesCollected: true })).toBe('complete');
    // Incomplete inventory qualifies dependency coverage as partial even when retained rows had valid deps (R2-11).
    expect(dependencyCoverageState('beads', { trackerStatus: 'partial', populationComplete: false, dependenciesCollected: true })).toBe('partial');
    expect(dependencyCoverageState('beads', { trackerStatus: 'partial', populationComplete: true, dependenciesCollected: false })).toBe('partial');
    expect(dependencyCoverageState('github', { trackerStatus: 'read', populationComplete: true, dependenciesCollected: false })).toBe('unsupported');
    expect(dependencyCoverageState('git-only', { trackerStatus: 'absent', populationComplete: false, dependenciesCollected: false })).toBe('unavailable');

    const snap = makeFixture();
    const { areas, areaSource } = assignAreas(snap.items, snap.details);
    snap.areas = areas;
    snap.areaSource = areaSource;
    const bets = resolveBets(snap.items);
    expect(bets.length).toBe(1);
    expect(bets[0]?.origin).toBe('auto');
    expect(bets[0]?.epic).toBe('app-e1');
    // Both app-d1 (blocked), app-t1 (blocked), and app-t2 (waiting on app-t1) count as blocked -> next colTotal is 0 (Neon F-03)!
    expect(bets[0]?.counts).toEqual({
      closed: 1,
      open: 3,
      active: 0,
      blocked: 3,
      deferred: 0,
      unknown: 0,
      nonClosedWas: 0,
      colTotals: { was: 1, next: 0, risk: 3 },
    });

    // Autonomous bet child selection is invariant to input item enumeration order (R2-06).
    const orderItems: WorkItem[] = [
      { id: 'ep-1', uri: 'u:ep', name: 'Epic', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'ch-b', uri: 'u:b', name: 'Child B', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, parent: 'ep-1', requires: [], area: 0, refs: [] },
      { id: 'ch-a', uri: 'u:a', name: 'Child A', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T00:00:00Z', ready: true, parent: 'ep-1', requires: [], area: 0, refs: [] },
    ];
    const orderBets1 = resolveBets(orderItems);
    const orderBets2 = resolveBets([...orderItems].reverse());
    expect(orderBets1).toEqual(orderBets2);
    expect(orderBets1[0]?.focus).toBe('ch-a');
    expect(orderBets1[0]?.next).toEqual(['ch-a', 'ch-b']);

    // When blocking dependencies are unsupported vs partial, fallback bet copy distinguishes both AND includes focus item in counts (R3-25 / R5-18 / R1-14 / S-02).
    const noEpicItems = snap.items.filter((i) => i.kind !== 'epic').map((i) => ({ ...i, parent: undefined, requires: [] }));
    const noDepBets = resolveBets(noEpicItems, undefined, { depCoverage: 'unsupported' });
    expect(noDepBets[0]?.why).toMatch(/dependencies not collected/i);
    expect(noDepBets[0]?.why).not.toContain('0 direct unlocks');
    expect(noDepBets[0]?.cost).toMatch(/dependencies were not collected/i);
    expect(noDepBets[0]?.counts?.open).toBeGreaterThanOrEqual(1);
    const partialDepsBets = resolveBets(noEpicItems, undefined, { depCoverage: 'partial' });
    expect(partialDepsBets[0]?.why).toMatch(/dependency coverage is partial/i);
    expect(partialDepsBets[0]?.cost).toMatch(/dependency coverage is partial/i);

    // Auto-bets keep unresolved-prerequisite items out of work-to-pursue and disclose them in risk (Claude Low #2).
    const unresEpicItems: WorkItem[] = [
      { id: 'ue-1', uri: 'u:ue1', name: 'Epic with unresolved child', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'ue-c', uri: 'u:uec', name: 'Unresolved child', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T01:00:00Z', ready: true, parent: 'ue-1', requires: [], unresolvedRequires: 1, area: 0, refs: [] },
    ];
    const unresEpicBets = resolveBets(unresEpicItems);
    expect(unresEpicBets[0]?.next).toEqual([]);
    expect(unresEpicBets[0]?.risk).toEqual(['ue-c']);
    const unresSoloItems: WorkItem[] = [
      { id: 'us-1', uri: 'u:us1', name: 'Standalone unresolved', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], unresolvedRequires: 1, area: 0, refs: [] },
    ];
    const unresSoloBets = resolveBets(unresSoloItems);
    expect(unresSoloBets[0]?.risk).toEqual(['us-1']);
    // Non-epic queue fallback applies the same unresolved-risk partition to dependents (R4-08).
    const fallbackUnresDep: WorkItem[] = [
      { id: 'fa', uri: 'u:fa', name: 'Focus enabler', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'fb', uri: 'u:fb', name: 'Dependent with external prereq', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T01:00:00Z', ready: false, requires: ['fa'], unresolvedRequires: 1, area: 0, refs: [] },
    ];
    const fbBets = resolveBets(fallbackUnresDep);
    expect(fbBets[0]?.focus).toBe('fa');
    expect(fbBets[0]?.next).toEqual([]);
    expect(fbBets[0]?.risk).toEqual(['fb']);
    expect(fbBets[0]?.counts?.colTotals).toEqual({ next: 0, risk: 1 });

    // Unknown editorial focus falls back cleanly without throwing.
    const missingFocusBets = resolveBets(snap.items, {
      bets: [{ focus: 'missing-id', title: 'Typo', why: 'w', goal: 'g', was: [], next: [], risk: [], test: 't', cost: 'c' }],
    });
    expect(missingFocusBets[0]?.origin).toBe('auto');

    // Title-withheld epic must render canonical 'Title withheld' in derived bets even if raw name was tampered.
    const withheldEpicSnap = makeFixture();
    withheldEpicSnap.items.find((i) => i.id === 'app-e1')!.titleWithheld = true;
    withheldEpicSnap.items.find((i) => i.id === 'app-e1')!.name = 'Tampered epic title';
    const withheldBets = resolveBets(withheldEpicSnap.items);
    expect(withheldBets[0]?.title).toBe('Title withheld');

    // Defensive overlay bet missing was/next/risk arrays must not throw TypeError, deduplicates IDs, and precomputes core counts (R5-17 / R1-15).
    const partialOverlay = {
      bets: [
        { focus: 'app-d1', title: 'Short Title', goal: 'Distinct authored outcome' },
        { focus: 'app-d1', title: 'Dedup Bet', goal: 'Outcome', was: ['app-done', 'app-done', 'app-t1'], next: ['app-t1', 'app-t1', 'app-def'], risk: ['app-d1', 'app-d1'] },
      ],
    } as unknown as Parameters<typeof resolveBets>[1];
    const overlayBets = resolveBets(snap.items, partialOverlay);
    expect(overlayBets).toHaveLength(2);
    expect(overlayBets[0]?.origin).toBe('editorial');
    expect(overlayBets[0]?.goal).toBe('Distinct authored outcome');
    expect(overlayBets[0]?.was).toEqual([]);
    expect(overlayBets[0]?.counts).toEqual({ closed: 0, open: 1, active: 0, blocked: 1, deferred: 0, unknown: 0, nonClosedWas: 0 });
    expect(overlayBets[1]?.was).toEqual(['app-done', 'app-t1']);
    expect(overlayBets[1]?.next).toEqual(['app-t1', 'app-def']);
    expect(overlayBets[1]?.risk).toEqual(['app-d1']);
    expect(overlayBets[1]?.counts).toEqual({ closed: 1, open: 2, active: 0, blocked: 2, deferred: 1, unknown: 0, nonClosedWas: 1 });

    // Deferred-bridge transitive unknown downstream (`A <- D (deferred) <- U1..U3 (unknown)`) never fabricates "cited by 1",
    // and BetProposal.counts.unknown tracks unknown-status items explicitly (ASR-11 / Neon F-2 / F-9a).
    const bridgeItems: WorkItem[] = [
      { id: 'br-a', uri: 'u:bra', name: 'Bridge root', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'br-d', uri: 'u:brd', name: 'Deferred bridge', kind: 'task', status: 'deferred', priority: 2, created: '2026-12-01T01:00:00Z', ready: false, requires: ['br-a'], area: 0, refs: [] },
      { id: 'br-u1', uri: 'u:bru1', name: 'Unknown leaf 1', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T02:00:00Z', ready: null, requires: ['br-d'], area: 0, refs: [] },
      { id: 'br-u2', uri: 'u:bru2', name: 'Unknown leaf 2', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T03:00:00Z', ready: null, requires: ['br-d'], area: 0, refs: [] },
    ];
    const brBets = resolveBets(bridgeItems);
    expect(brBets[0]?.focus).toBe('br-a');
    expect(brBets[0]?.why).not.toContain('cited by 1');
    expect(brBets[0]?.why).toMatch(/downstream impact unknown.*further downstream/i);
    const brEditorial = resolveBets(bridgeItems, {
      bets: [{ focus: 'br-a', title: 'Track with unknown', why: 'w', goal: 'g', was: [], next: ['br-a'], risk: ['br-u1'], test: 't', cost: 'c' }],
    });
    expect(brEditorial[0]?.counts?.unknown).toBe(1);

    // Public resolveBets builds a fresh matching index per call so dependency mutations, status changes, and item replacements
    // always reflect current items cleanly (Neon R2-F3 / Codex R2-04 / R4-04).
    const rawActiveItems: WorkItem[] = [
      { id: 'ra-e', uri: 'u:rae', name: 'Original Epic', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'ra-1', uri: 'u:ra1', name: 'Active child', kind: 'task', status: ' IN_PROGRESS ', priority: 2, created: '2026-12-01T01:00:00Z', ready: true, parent: 'ra-e', requires: [], area: 0, refs: [] },
    ];
    const raBets = resolveBets(rawActiveItems);
    expect(raBets[0]?.next).toEqual(['ra-1']);
    expect(raBets[0]?.counts?.active).toBe(1);
    const replacedTitleItems: WorkItem[] = [
      { ...rawActiveItems[0]!, name: 'Renamed Epic' },
      rawActiveItems[1]!,
    ];
    expect(resolveBets(replacedTitleItems)[0]?.title).toBe('Renamed Epic');
    const depMutItems: WorkItem[] = [
      { id: 'dm-a', uri: 'u:dma', name: 'Task A', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'dm-b', uri: 'u:dmb', name: 'Task B', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T01:00:00Z', ready: false, requires: ['dm-a'], area: 0, refs: [] },
    ];
    const staleIdx = buildDependencyIndex(depMutItems);
    expect(resolveBets(depMutItems)[0]?.next).toEqual(['dm-b']);
    // Codex R5-01: Deprecated 4-arg JS calling convention `(items, index, overlay, options)` discards the supplied index,
    // forwards editorial overlay + options, and reflects post-index mutations cleanly.
    const editorialTrack: Parameters<typeof resolveBets>[1] = {
      bets: [{ focus: 'dm-a', title: 'Editorial', why: 'Authored reason', goal: 'Authored goal', was: [], next: ['dm-b'], risk: [], test: 't', cost: 'c' }],
    };
    const legacyEditorial = resolveBets(depMutItems, staleIdx, editorialTrack, { depCoverage: 'partial' });
    expect(legacyEditorial).toHaveLength(1);
    expect(legacyEditorial[0]?.origin).toBe('editorial');
    expect(legacyEditorial[0]?.title).toBe('Editorial');
    const legacyPartialAuto = resolveBets(depMutItems, staleIdx, undefined, { depCoverage: 'partial' });
    expect(legacyPartialAuto[0]?.why).toMatch(/dependency coverage is partial/i);
    depMutItems[1]!.requires = [];
    expect(resolveBets(depMutItems)).toEqual([]);
    expect(resolveBets(depMutItems, staleIdx)).toEqual([]);
    expect(resolveBets(depMutItems, staleIdx, editorialTrack)[0]?.counts?.blocked).toBe(0);

    // Codex R5-02: Auto-derived epic explanations qualify blocked counts on partial and unsupported dependency coverage (VIS-2).
    const epicDepItems: WorkItem[] = [
      { id: 'ep-cov', uri: 'u:epcov', name: 'Coverage Epic', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'ep-ch1', uri: 'u:epch1', name: 'Open Child', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T01:00:00Z', ready: true, parent: 'ep-cov', requires: [], area: 0, refs: [] },
    ];
    const completeEpicBet = resolveBets(epicDepItems, undefined, { depCoverage: 'complete' })[0]!;
    expect(completeEpicBet.why).toBe('Auto-grouped from active epic ep-cov (1 open, 0 blocked).');
    const partialEpicBet = resolveBets(epicDepItems, undefined, { depCoverage: 'partial' })[0]!;
    expect(partialEpicBet.why).toBe('Auto-grouped from active epic ep-cov (1 open, 0 blocked on recorded links). Dependency coverage is partial.');
    const unsupEpicBet = resolveBets(epicDepItems, undefined, { depCoverage: 'unsupported' })[0]!;
    expect(unsupEpicBet.why).toBe('Auto-grouped from active epic ep-cov (1 open, 0 tracker-marked blocked). Structured blocking dependencies were not collected.');
  });

  it('exports faithful site-contract v1 across complete, partial, withheld, unreadable, and git-only coverage', () => {
    const snap = makeFixture();
    const { areas, areaSource } = assignAreas(snap.items, snap.details);
    snap.areas = areas;
    snap.areaSource = areaSource;
    snap.items.find((i) => i.id === 'app-t1')!.requires.push('app-d1'); // duplicate edge
    snap.items.find((i) => i.id === 'app-t1')!.titleWithheld = true;
    snap.items.find((i) => i.id === 'app-t1')!.name = 'Tampered title that must not leak';
    snap.details['app-done']!.description = '# Heading to skip\n\n1. Support odd inputs, e.g. tabs vs. spaces. Second sentence should stop.';
    const site = toSiteContract(snap, { closedWindowDays: 30 });
    expect(site.contract).toBe(1);
    expect(site.surface).toBe('trajectory');
    expect(site.coverage.total).toBe(snap.items.length);
    expect(site.coverage.shown).toBe(snap.items.length - 1);
    expect(site.coverage.leftOut[0]?.what).toBe('1 items');
    expect(site.entities.every((e) => e.facts.cost === 'unknown' && e.facts.verified === 'unknown' && e.facts.inRevision === 'unknown')).toBe(true);
    // Title-withheld entity forces canonical 'Title withheld' even if input name was tampered.
    expect(site.entities.find((e) => e.id === 'work:bd/app-t1')?.title).toBe('Title withheld');
    // Facts include reason (skipping Markdown headings), waitsOn, changed, and 'git' source for items with commit mentions.
    const doneEntity = site.entities.find((e) => e.id === 'work:bd/app-done');
    expect(doneEntity?.facts.changed).toBe('2026-12-06T03:00:00.000Z');
    expect(doneEntity?.facts.reason).toBe('Support odd inputs, e.g. tabs vs. spaces.');
    expect(doneEntity?.facts.waitsOn).toBe('unknown');
    expect(doneEntity?.sources).toContain('git');
    // app-t2 has open prerequisite app-t1 -> state must be 'blocked' per trajectory/SKILL.md (even when foreign index was passed).
    expect(site.entities.find((e) => e.id === 'work:bd/app-t2')?.facts.state).toBe('blocked');
    // app-def has null priority -> 'unknown', and deferred is excluded from openCount in headline (5 open, not 6).
    expect(site.entities.find((e) => e.id === 'work:bd/app-def')?.facts.priority).toBe('unknown');
    expect(site.headline.text).toMatch(/^5 open items/);
    expect(site.entities.find((e) => e.id === 'work:bd/app-t1')?.reason).toMatch(/withheld/i);
    expect(site.sources.some((s) => s.status === 'withheld')).toBe(true);
    expect(site.unknowns.every((u) => typeof u.question === 'string' && typeof u.reason === 'string')).toBe(true);
    expect(site.disagreements).toEqual([]);
    expect(site.links.filter((l) => l.from === 'work:bd/app-t1' && l.to === 'work:bd/app-d1')).toHaveLength(1);

    // Withheld commit subjects -> items with 0 matched commits report commitMentions: 'unknown', headline inferred propagation, no duplicate gitReason sentence.
    const withheldCommitsSnap: TrajectorySnapshot = {
      ...snap,
      items: snap.items.map((i) => (i.id === 'app-d1' ? { ...i, statusInferred: true } : i)),
      coverage: {
        ...snap.coverage,
        trackerStatus: 'partial',
        trackerReason: '1 historical record(s) excluded by SEC-5 screening.',
        gitStatus: 'partial',
        gitReason: '2 matching commit subject(s) withheld by SEC-5 screening.',
        withheldCommitSubjects: 2,
        unresolvedRequiresCount: 1,
        dependenciesCollected: false,
      },
    };
    const wcSite = toSiteContract(withheldCommitsSnap);
    expect(wcSite.entities.find((e) => e.id === 'work:bd/app-t3')?.facts.commitMentions).toBe('unknown');
    expect(wcSite.entities.find((e) => e.id === 'work:bd/app-done')?.facts.commitMentions).toBe(1);
    expect(wcSite.headline.label).toBe('inferred');
    // Historical SEC-5 wording is translated to reader-facing content screening across exported prose while keeping stable source id 'sec5-screening' (Claude R3-5 / Codex R3-07).
    expect(wcSite.sources.find((s) => s.id === 'git')?.reason).toBe('2 matching commit subject(s) withheld by content screening.');
    expect(wcSite.sources.find((s) => s.id === 'tracker')?.reason).toBe('1 historical record(s) excluded by content screening.');
    expect(wcSite.sources.find((s) => s.id === 'sec5-screening')?.locator).toBe('Content screening policy');
    expect(JSON.stringify(wcSite)).not.toContain('SEC-5');
    expect(wcSite.unknowns.some((u) => /withheld/i.test(u.question) && /commit/i.test(u.question) && /excluded fail-closed by content screening/i.test(u.reason))).toBe(true);
    expect(wcSite.unknowns.some((u) => /unresolved/i.test(u.question))).toBe(true);
    expect(wcSite.unknowns.some((u) => /Beads blocking dependency coverage is partial/i.test(u.reason))).toBe(true);
    // When trackerReason is absent on partial Beads deps, neutral unmodeled wording is emitted (Neon R2-F2 / Codex R2-07).
    const noReasonPartialSite = toSiteContract({
      ...snap,
      coverage: { ...snap.coverage, dependenciesCollected: false, trackerReason: undefined },
    });
    expect(noReasonPartialSite.unknowns.some((u) => /malformed or unmodeled/i.test(u.reason))).toBe(true);
    // Beads conditional-blocks/waits-for partial dependency reason surfaces trackerReason without misreporting malformed entries (Neon R2-F2 / Codex R2-07).
    const condBlocksSite = toSiteContract({
      ...snap,
      coverage: {
        ...snap.coverage,
        trackerStatus: 'partial',
        dependenciesCollected: false,
        trackerReason: '1 item(s) had conditional-blocks/waits-for dependency links not modeled as unconditional blocks.',
      },
    });
    const depUnknown = condBlocksSite.unknowns.find((u) => /blocking dependencies/i.test(u.question));
    expect(depUnknown?.reason).toContain('conditional-blocks/waits-for');
    expect(depUnknown?.reason).not.toMatch(/malformed/i);
    // Partial Beads deps (even WITH clears > 0!) preserves Beads partial caveat; deferred top enabler is never foregrounded in headline (R5-18 / R1-11 / Neon F-05).
    const partialBeadsWithClears: TrajectorySnapshot = {
      ...snap,
      coverage: { ...snap.coverage, dependenciesCollected: false },
    };
    expect(toSiteContract(partialBeadsWithClears).headline.text).toMatch(/Beads dependency coverage partial/i);
    const deferredTopSnap = makeFixture();
    deferredTopSnap.areas = snap.areas;
    deferredTopSnap.items.find((i) => i.id === 'app-d1')!.status = 'deferred';
    expect(toSiteContract(deferredTopSnap).headline.text).not.toContain('app-d1 clears');
    // Capped/partial Git scan (with 0 withheldCommitSubjects) still reports commitMentions: 'unknown' for 0-mention items (R1-08).
    const cappedGitSnap: TrajectorySnapshot = {
      ...snap,
      coverage: { ...snap.coverage, gitStatus: 'partial', gitReason: 'Commit scan capped at 10 commits.' },
    };
    expect(toSiteContract(cappedGitSnap).entities.find((e) => e.id === 'work:bd/app-t3')?.facts.commitMentions).toBe('unknown');
    expect(toSiteContract(cappedGitSnap).entities.find((e) => e.id === 'work:bd/app-done')?.facts.commitMentions).toBe(1);

    // Inferred deferred exclusion (both mixed and deferred-only) MUST stamp headline.label='inferred' (R2-08 / R2-F2).
    const inferredDefOnly: TrajectorySnapshot = {
      ...snap,
      project: { name: 'gh-def', tracker: 'github' },
      items: [{
        id: 'gh-1', uri: 'u:gh1', name: 'Deferred via label', kind: 'issue', status: 'deferred', statusInferred: true,
        trackerState: 'OPEN', priority: null, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [], tracker: 'github',
      }],
      details: { 'gh-1': { labels: ['later'], comments: [], events: [] } },
      gitrefs: {},
      coverage: { ...snap.coverage, totalItems: 1, commitsMatchingItems: 0, itemsWithCommits: 0, dependenciesCollected: false },
    };
    const defOnlySite = toSiteContract(inferredDefOnly);
    expect(defOnlySite.headline.label).toBe('inferred');
    expect(defOnlySite.headline.text).toMatch(/inferred deferred items excluded/i);
    const mixedDefSnap: TrajectorySnapshot = {
      ...inferredDefOnly,
      items: [
        ...inferredDefOnly.items,
        { id: 'gh-2', uri: 'u:gh2', name: 'Plain open issue', kind: 'issue', status: 'open', trackerState: 'OPEN', priority: null, created: '2026-12-02T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [], tracker: 'github' },
      ],
      details: { ...inferredDefOnly.details, 'gh-2': { labels: [], comments: [], events: [] } },
      coverage: { ...inferredDefOnly.coverage, totalItems: 2 },
    };
    expect(toSiteContract(mixedDefSnap).headline.label).toBe('inferred');

    // Open task with ONLY unresolved external prerequisite exports state='unknown' and is NOT counted as confirmed blocked (R2-10).
    const unresOnlySnap: TrajectorySnapshot = {
      ...snap,
      items: [{
        id: 'app-u1', uri: 'u:u1', name: 'Open with unresolved prereq', kind: 'task', status: 'open',
        priority: 2, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], unresolvedRequires: 1, area: 0, refs: [], tracker: 'beads',
      }],
      details: { 'app-u1': { labels: [], comments: [], events: [] } },
      gitrefs: {},
      coverage: { ...snap.coverage, totalItems: 1, commitsMatchingItems: 0, itemsWithCommits: 0, unresolvedRequiresCount: 1 },
    };
    const uSite = toSiteContract(unresOnlySnap);
    expect(uSite.entities[0]?.facts.state).toBe('unknown');
    expect(uSite.headline.text).toContain('0 blocked; 1 with unresolved links');

    // Local unknown-status prerequisite does NOT make dependent confirmed blocked or claim direct clearance (R3-10),
    // and partial GitHub inventory qualifies blocked totals as marked blocked with dependencies not collected (R3-11).
    const unkDepSite = toSiteContract({
      ...snap,
      items: [
        { id: 'x', uri: 'u:x', name: 'Unknown prereq', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [], tracker: 'beads' },
        { id: 'y', uri: 'u:y', name: 'Dependent open', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T01:00:00.000Z', ready: true, requires: ['x'], area: 0, refs: [], tracker: 'beads' },
      ],
      details: { x: { labels: [], comments: [], events: [] }, y: { labels: [], comments: [], events: [] } },
      gitrefs: {},
      coverage: { ...snap.coverage, totalItems: 2, commitsMatchingItems: 0, itemsWithCommits: 0 },
    });
    expect(unkDepSite.entities.find((e) => e.id === 'work:bd/x')?.facts.state).toBe('unknown');
    expect(unkDepSite.entities.find((e) => e.id === 'work:bd/y')?.facts.state).toBe('unknown');
    expect(unkDepSite.links.some((l) => l.from === 'work:bd/y' && l.to === 'work:bd/x')).toBe(true);
    expect(unkDepSite.headline.label).toBe('unknown');
    expect(unkDepSite.headline.text).not.toContain('x clears 1');
    expect(unkDepSite.headline.text).toContain('1 confirmed open item');

    // Unknown-status-only snapshot never claims definitive "0 open items" (R5-15), deferred-only dependent does not claim clearance (R5-10),
    // missing historySkippedReason uses explicit unspecified-reason fallback (R5-13), and firstSentence avoids splitting emoji surrogates (R5-16).
    const unkOnlySite = toSiteContract({
      ...snap,
      items: [{ id: 'u1', uri: 'u:u1', name: 'Unknown state only', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [], tracker: 'beads' }],
      details: { u1: { description: `${'a'.repeat(178)}🚀 trailing text.`, labels: [], comments: [], events: [] } },
      gitrefs: {},
      coverage: { ...snap.coverage, totalItems: 1, commitsMatchingItems: 0, itemsWithCommits: 0, historyCollected: false, historySkippedReason: undefined },
    });
    expect(unkOnlySite.headline.label).toBe('unknown');
    expect(unkOnlySite.headline.text).toContain('Open work total unknown (0 confirmed open; 1 with unknown status)');
    expect(unkOnlySite.headline.text).not.toContain('0 open items');
    const emojiReason = unkOnlySite.entities[0]?.facts.reason ?? '';
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(emojiReason)).toBe(false);
    expect((emojiReason as string & { isWellFormed(): boolean }).isWellFormed()).toBe(true);
    expect(emojiReason).toBe(`${'a'.repeat(178)}…`);
    expect(unkOnlySite.unknowns.some((u) => /reason unspecified/i.test(u.reason))).toBe(true);
    expect(unkOnlySite.unknowns.some((u) => /adapter does not fetch/i.test(u.reason))).toBe(false);

    const defOnlyDependentSite = toSiteContract({
      ...snap,
      items: [
        { id: 'x', uri: 'u:x', name: 'Open prereq', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], area: 0, refs: [], tracker: 'beads' },
        { id: 'd', uri: 'u:d', name: 'Deferred child', kind: 'task', status: 'deferred', priority: 2, created: '2026-12-01T01:00:00.000Z', ready: false, requires: ['x'], area: 0, refs: [], tracker: 'beads' },
      ],
      details: { x: { labels: [], comments: [], events: [] }, d: { labels: [], comments: [], events: [] } },
      gitrefs: {},
      coverage: { ...snap.coverage, totalItems: 2, commitsMatchingItems: 0, itemsWithCommits: 0 },
    });
    expect(defOnlyDependentSite.headline.text).not.toContain('x clears 1');

    const partialGhSite = toSiteContract({
      ...inferredDefOnly,
      items: [{ id: 'gh-1', uri: 'u:gh1', name: 'Open GH issue', kind: 'issue', status: 'open', trackerState: 'OPEN', priority: null, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [], tracker: 'github' }],
      details: { 'gh-1': { labels: [], comments: [], events: [] } },
      coverage: { ...inferredDefOnly.coverage, trackerStatus: 'partial', populationComplete: false, dependenciesCollected: false, totalItems: 1 },
    });
    expect(partialGhSite.headline.label).toBe('unknown');
    expect(partialGhSite.headline.text).toContain('0 marked blocked; blocking dependencies not collected');

    // Sub-millisecond lower 30-day closure boundary in site export and compaction (R4-10).
    expect(subtractDaysStrictIso('2026-12-15T00:00:00.0009Z', 30)).toBe('2026-11-15T00:00:00.0009Z');
    const lowerBoundarySnap: TrajectorySnapshot = {
      ...snap,
      at: '2026-12-15T00:00:00.0009Z',
      items: [
        { id: 'lb-before', uri: 'u:lbb', name: 'Closed 800us before 30d boundary', kind: 'task', status: 'closed', priority: 2, created: '2026-11-01T00:00:00.000Z', closed: '2026-11-15T00:00:00.0001Z', ready: false, requires: [], area: 0, refs: [], tracker: 'beads' },
        { id: 'lb-exact', uri: 'u:lbe', name: 'Closed exactly at 30d boundary', kind: 'task', status: 'closed', priority: 2, created: '2026-11-01T00:00:00.000Z', closed: '2026-11-15T00:00:00.0009Z', ready: false, requires: [], area: 0, refs: [], tracker: 'beads' },
      ],
      details: {
        'lb-before': { description: 'prose-before-boundary', labels: [], comments: [], events: [] },
        'lb-exact': { description: 'prose-at-boundary', labels: [], comments: [], events: [] },
      },
      gitrefs: {},
      coverage: { ...snap.coverage, totalItems: 2, commitsMatchingItems: 0, itemsWithCommits: 0 },
    };
    const lbSite = toSiteContract(lowerBoundarySnap, { closedWindowDays: 30 });
    expect(lbSite.entities.map((e) => e.id)).toEqual(['work:bd/lb-exact']);
    const lbHtml = renderTrajectoryHtml(lowerBoundarySnap, { compactClosedDays: 30 });
    expect(lbHtml).not.toContain('prose-before-boundary');
    expect(lbHtml).toContain('prose-at-boundary');

    // Reversing item/requires enumeration produces byte-identical site-contract JSON (VIS-7, R1-05).
    const reversedSnap: TrajectorySnapshot = {
      ...snap,
      items: [...snap.items].reverse().map((i) => ({ ...i, requires: [...i.requires].reverse() })),
    };
    expect(JSON.stringify(toSiteContract(reversedSnap))).toBe(JSON.stringify(toSiteContract(snap)));

    // Unreadable Git sets commitMentions to 'unknown' (never numeric 0).
    const unreadableGit: TrajectorySnapshot = {
      ...snap,
      coverage: { ...snap.coverage, gitStatus: 'unreadable', gitReason: 'Git missing' },
    };
    expect(toSiteContract(unreadableGit).entities.every((e) => e.facts.commitMentions === 'unknown')).toBe(true);

    // git-only absent tracker reports total: null, unknown headline, source id 'tracker'.
    const gitOnly: TrajectorySnapshot = {
      ...snap,
      project: { ...snap.project, tracker: 'git-only' },
      items: [],
      details: {},
      gitrefs: {},
      recentCommits: [{ sha: 'c'.repeat(40), time: '2026-12-09T12:00:00.000Z', subject: 'chore: bootstrap repo' }],
      coverage: {
        ...snap.coverage,
        trackerStatus: 'absent',
        trackerReason: 'No Beads database (.beads) or GitHub remote detected in this repository.',
        populationComplete: false,
        dependenciesCollected: false,
        totalItems: 0,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
      },
    };
    const goSite = toSiteContract(gitOnly);
    expect(goSite.coverage.total).toBeNull();
    expect(goSite.headline.label).toBe('unknown');
    expect(goSite.sources.find((s) => s.id === 'tracker')?.status).toBe('absent');
    expect(goSite.sources.find((s) => s.id === 'git')?.status).toBe('read');

    // GitHub workEntityId preserves `work:gh/41` continuity for both raw-only `41` and prefixed `gh-41`, fails closed if both collide in one snapshot,
    // and mutated reused index is rebuilt automatically (ASR-06 / ASR-09 / Codex R2-09 / Claude F6).
    const ghRawOnlySnap: TrajectorySnapshot = {
      ...snap,
      project: { name: 'gh-raw-id', tracker: 'github' },
      items: [
        { id: '41', uri: 'u:raw41', name: 'Raw numeric ID', kind: 'issue', status: 'open', trackerState: 'OPEN', priority: null, created: '2026-12-02T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [], tracker: 'github' },
      ],
      details: { '41': { labels: [], comments: [], events: [] } },
      gitrefs: {},
      coverage: { ...snap.coverage, totalItems: 1, commitsMatchingItems: 0, itemsWithCommits: 0, dependenciesCollected: false },
    };
    expect(toSiteContract(ghRawOnlySnap).entities.map((e) => e.id)).toEqual(['work:gh/41']);
    const ghCollisionSnap: TrajectorySnapshot = {
      ...snap,
      project: { name: 'gh-id-test', tracker: 'github' },
      items: [
        { id: 'gh-41', uri: 'u:gh41', name: 'Prefixed issue', kind: 'issue', status: 'open', trackerState: 'OPEN', priority: null, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [], tracker: 'github' },
        { id: '41', uri: 'u:raw41', name: 'Raw numeric ID', kind: 'issue', status: 'open', trackerState: 'OPEN', priority: null, created: '2026-12-02T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [], tracker: 'github' },
      ],
      details: { 'gh-41': { labels: [], comments: [], events: [] }, '41': { labels: [], comments: [], events: [] } },
      gitrefs: {},
      coverage: { ...snap.coverage, totalItems: 2, commitsMatchingItems: 0, itemsWithCommits: 0, dependenciesCollected: false },
    };
    expect(() => toSiteContract(ghCollisionSnap)).toThrow(/Duplicate site-contract entity ID/i);

    // Cloning, mutating original items, or changing provenance (`statusInferred`) always reflects the current input snapshot cleanly (Claude R3-3 / Codex R3-02).
    const mutSnap = makeFixture();
    mutSnap.areas = snap.areas;
    mutSnap.areaSource = snap.areaSource;
    const clonedSnap: TrajectorySnapshot = structuredClone(mutSnap);
    expect(toSiteContract(mutSnap).entities.find((e) => e.id === 'work:bd/app-t2')?.facts.state).toBe('blocked');
    mutSnap.items.find((i) => i.id === 'app-t1')!.status = 'closed';
    mutSnap.items.find((i) => i.id === 'app-t1')!.closed = '2026-12-09T00:00:00.000Z';
    mutSnap.items.find((i) => i.id === 'app-t2')!.ready = true;
    expect(toSiteContract(mutSnap).entities.find((e) => e.id === 'work:bd/app-t2')?.facts.state).toBe('ready');
    expect(toSiteContract(clonedSnap).entities.find((e) => e.id === 'work:bd/app-t2')?.facts.state).toBe('blocked');
    const inferredClone: TrajectorySnapshot = structuredClone(clonedSnap);
    inferredClone.items.find((i) => i.id === 'app-def')!.statusInferred = true;
    expect(toSiteContract(clonedSnap).headline.label).toBe('observed');
    expect(toSiteContract(inferredClone).headline.label).toBe('inferred');
  });

  it('renders deterministic, XSS-safe, compact offline HTML with verified client contracts', () => {
    // Embedded client JS must parse cleanly, never compile arbitrary overlay RegExps, and retain intact markers.
    expect(() => new Function(TRAJECTORY_CLIENT_JS)).not.toThrow();
    expect(TRAJECTORY_CLIENT_JS).not.toContain('new RegExp');
    expect(TRAJECTORY_CLIENT_JS).toContain('/^https?:\\/\\//i');
    expect(TRAJECTORY_CLIENT_JS).toContain('betOutcomeHtml');
    expect(TRAJECTORY_CLIENT_JS).toContain('qOpenOnly');
    expect(TRAJECTORY_CLIENT_JS).toContain('Exclude deferred');
    expect(TRAJECTORY_CLIENT_JS).toContain('prior not closed');
    expect(TRAJECTORY_CLIENT_JS).toContain('Partial dependency coverage');
    expect(TRAJECTORY_CLIENT_JS).toContain('Stronger cell contrast indicates more records');
    expect(TRAJECTORY_CLIENT_JS).toContain('X-Trajectory-Token');

    const snap = makeFixture();
    const { areas, areaSource } = assignAreas(snap.items, snap.details);
    snap.areas = areas;
    snap.areaSource = areaSource;

    // Reversing item AND multi-element `requires` enumeration produces byte-identical offline HTML (VIS-7, R1-05, R2-05).
    const multiReqSnap = makeFixture();
    multiReqSnap.areas = areas;
    multiReqSnap.areaSource = areaSource;
    multiReqSnap.items.find((i) => i.id === 'app-t2')!.requires = ['app-d1', 'app-t1'];
    const reversedSnap: TrajectorySnapshot = {
      ...multiReqSnap,
      items: [...multiReqSnap.items].reverse().map((i) => ({ ...i, requires: [...i.requires].reverse() })),
    };
    expect(renderTrajectoryHtml(reversedSnap)).toBe(renderTrajectoryHtml(multiReqSnap));
    // Reversing object property insertion order on WorkItem & WorkDetail produces byte-identical HTML (R4-13).
    const keyPermSnap: TrajectorySnapshot = {
      ...multiReqSnap,
      items: multiReqSnap.items.map((it) => Object.fromEntries(Object.entries(it).reverse()) as unknown as WorkItem),
      details: Object.fromEntries(
        Object.entries(multiReqSnap.details).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).reverse()) as unknown as WorkDetail]),
      ),
    };
    expect(renderTrajectoryHtml(keyPermSnap)).toBe(renderTrajectoryHtml(multiReqSnap));

    // Shuffling unordered overlay dictionaries (`guidance`, `capability.names`, `syntheticUsage.rates`) and reversing case-equivalent
    // `capability.names` keys produces byte-identical HTML (VIS-7 / R5-14).
    const ovOrderA = {
      guidance: {
        'app-d1': { title: 'Auth choice', ask: 'Choose auth', after: 'Unblocks SSE' },
        'app-t1': { title: 'SSE work', ask: 'Build SSE', after: 'Unblocks UI' },
      },
      capability: { pattern: 'cap-[0-9]+', names: { c1: 'Lower', C1: 'Upper', 'cap-2': 'Second' } },
      syntheticUsage: {
        label: 'Synthetic',
        note: 'Illustrative',
        rates: { 'model-b': [2, 8, 0.2, 1] as [number, number, number, number], 'model-a': [1, 4, 0.1, 0.5] as [number, number, number, number] },
        events: [{ kind: 'model' as const, model: 'model-a', input: 100, output: 20 }],
      },
    };
    const ovOrderB = {
      guidance: {
        'app-t1': { after: 'Unblocks UI', ask: 'Build SSE', title: 'SSE work' },
        'app-d1': { after: 'Unblocks SSE', ask: 'Choose auth', title: 'Auth choice' },
      },
      capability: { pattern: 'cap-[0-9]+', names: { 'cap-2': 'Second', C1: 'Upper', c1: 'Lower' } },
      syntheticUsage: {
        label: 'Synthetic',
        note: 'Illustrative',
        rates: { 'model-a': [1, 4, 0.1, 0.5] as [number, number, number, number], 'model-b': [2, 8, 0.2, 1] as [number, number, number, number] },
        events: [{ output: 20, input: 100, model: 'model-a', kind: 'model' as const }],
      },
    };
    const ovHtmlA = renderTrajectoryHtml(multiReqSnap, { overlay: ovOrderA });
    const ovHtmlB = renderTrajectoryHtml(multiReqSnap, { overlay: ovOrderB });
    expect(ovHtmlA).toBe(ovHtmlB);
    expect(ovHtmlA).toContain('"C1":"Upper"');

    // Whitespace-colliding syntheticUsage.rates keys ("Model A" vs "Model  A") resolve deterministically regardless of insertion order (ASR-04 / Neon F-4).
    const ratesColA = renderTrajectoryHtml(multiReqSnap, {
      overlay: {
        syntheticUsage: {
          label: 'Synthetic',
          note: 'Illustrative',
          rates: { 'Model A': [1, 2, 0.1, 0.2], 'Model  A': [9, 9, 0.9, 0.9] },
          events: [],
        },
      },
    });
    const ratesColB = renderTrajectoryHtml(multiReqSnap, {
      overlay: {
        syntheticUsage: {
          label: 'Synthetic',
          note: 'Illustrative',
          rates: { 'Model  A': [9, 9, 0.9, 0.9], 'Model A': [1, 2, 0.1, 0.2] },
          events: [],
        },
      },
    });
    expect(ratesColA).toBe(ratesColB);
    expect(ratesColA).toContain('"Model A":[9,9,0.9,0.9]');

    // Direct rendering of a pre-A-546 snapshot without priorUnfinishedBasis marks earlier confirmed total unknown (Codex R3-03),
    // and title replacements always appear cleanly in rendered HTML (Codex R3-02).
    const renderTitleSnap = makeFixture();
    renderTitleSnap.areas = areas;
    renderTitleSnap.areaSource = areaSource;
    renderTitleSnap.priorUnfinishedCount = 4;
    renderTitleSnap.items[0] = { ...renderTitleSnap.items[0]!, name: 'Replaced Epic Heading' };
    const legacyRenderedHtml = renderTrajectoryHtml(renderTitleSnap);
    expect(legacyRenderedHtml).toContain('Replaced Epic Heading');
    expect(legacyRenderedHtml).toContain('"priorUnfinishedBasisKnown":false');
    expect(legacyRenderedHtml).toContain('"earlierUnfinishedCount":null');

    // Render with tampered titleWithheld epic must canonicalize title BEFORE bet derivation (R3-04 / R3-24).
    const tamperedEpic = makeFixture();
    const tAreas = assignAreas(tamperedEpic.items, tamperedEpic.details);
    tamperedEpic.areas = tAreas.areas;
    tamperedEpic.areaSource = tAreas.areaSource;
    tamperedEpic.items.find((i) => i.id === 'app-e1')!.titleWithheld = true;
    tamperedEpic.items.find((i) => i.id === 'app-e1')!.name = 'TAMPERED_EPIC_SECRET_MUST_NOT_APPEAR';
    const safeHtml = renderTrajectoryHtml(tamperedEpic, {
      overlay: { capability: { pattern: 'cap-[0-9]+', names: { 'cap-1': 'Core' } } },
    });
    expect(safeHtml).not.toContain('TAMPERED_EPIC_SECRET_MUST_NOT_APPEAR');

    // Multi-capability match and lowercase capability key normalization (R5-15 / Claude #3).
    const capSnap = makeFixture();
    const capAreas = assignAreas(capSnap.items, capSnap.details);
    capSnap.areas = capAreas.areas;
    capSnap.areaSource = capAreas.areaSource;
    capSnap.items[0]!.name = 'CAP-1 and CAP-2 shared foundation';
    capSnap.items[1]!.name = 'cap-1 auth decision';
    const capHtml = renderTrajectoryHtml(capSnap, {
      overlay: { capability: { pattern: 'cap-[0-9]+', names: { 'cap-1': 'Core' } } },
    });
    expect(capHtml).toContain(`"${capSnap.items[0]!.id}":"__MULTI__"`);
    expect(capHtml).toContain(`"${capSnap.items[1]!.id}":"CAP-1"`);
    expect(capHtml).toContain('"CAP-1":"Core"');

    // git-only offline HTML renders recent commits and Unknown work item total cleanly.
    const gitOnly: TrajectorySnapshot = {
      ...snap,
      project: { ...snap.project, tracker: 'git-only' },
      items: [],
      details: {},
      gitrefs: {},
      recentCommits: [{ sha: 'c'.repeat(40), time: '2026-12-09T12:00:00.000Z', subject: 'chore: bootstrap repo' }],
      coverage: {
        ...snap.coverage,
        trackerStatus: 'absent',
        trackerReason: 'No Beads database (.beads) or GitHub remote detected in this repository.',
        populationComplete: false,
        dependenciesCollected: false,
        totalItems: 0,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
      },
    };
    const goHtml = renderTrajectoryHtml(gitOnly, { enableFeedback: false });
    expect(goHtml).toContain('chore: bootstrap repo');
    expect(goHtml).toContain('<noscript>');
    expect(goHtml).toContain('Work item total is Unknown');
    expect(goHtml).toContain('"depCoverage":"unavailable"');

    // Unsafe repoUrl scheme must not emit an anchor href; raw overlay.projectName must never override screened snapshot.project.name.
    snap.details['app-t2']!.labels = [null];
    snap.details['app-t2']!.assignee = null;
    const unsafe = { ...snap, project: { ...snap.project, repoUrl: 'javascript:alert(1)' } };
    const html = renderTrajectoryHtml(unsafe, {
      enableFeedback: false,
      feedbackToken: 'tok-must-not-embed-offline',
      overlay: { projectName: 'api_key=sk-must-not-leak-in-html' },
    });
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Trajectory · demo-app');
    expect(html).not.toContain('sk-must-not-leak-in-html');
    expect(html).not.toContain('"feedbackToken"');
    expect(html).not.toContain('tok-must-not-embed-offline');
    const liveHtml = renderTrajectoryHtml(unsafe, { enableFeedback: true, feedbackToken: 'tok-live-only-123' });
    expect(liveHtml).toContain('"feedbackToken":"tok-live-only-123"');
    expect(html).toContain('\\u003c/script\\u003e');
    expect((html.match(/<\/script>/gi) ?? []).length).toBe(2);
    expect(html).not.toMatch(/previous\.html|Ontological|ont-ilfj|Atlas Pro|Asia\/Singapore|Completed work/);
    expect(html).not.toMatch(/(?:src|href)=["']https?:\/\//i);
    expect(html).not.toContain('javascript:alert(1)"');
    expect(html).toContain('esc(v.id)');
    expect(html).toContain('"queueIds"');
    expect(html).toContain('"createdAndClosedIds"');
    expect(html).not.toContain('"createdAndClosedCount"');
    expect(html).not.toContain('"priorHead"');
    expect(html).toContain('.night button:focus-visible,.night a:focus-visible{outline-color:var(--night-act)}');

    // Compact mode strips old closed prose while preserving open prose, individual assignees (incl. withheld nulls), and withheld markers (R3-F1 / R3-07 / S-04).
    const oldItem = snap.items.find((i) => i.id === 'app-old-closed')!;
    snap.details[oldItem.id]!.assignee = 'alex, sam (+1 withheld)';
    snap.details[oldItem.id]!.assignees = ['alex', 'sam', null];
    snap.details[oldItem.id]!.comments = [{ time: oldItem.created!, actor: null, text: 'kept because actor withheld' }];
    snap.details[oldItem.id]!.events = [{ type: 'closed', time: oldItem.closed!, actor: null }];
    // Multi-commit item displays commits newest-first (not arbitrary lexical SHA order, Claude R3 Med #1).
    const shaOld = '1'.repeat(40);
    const shaNew = 'f'.repeat(40);
    snap.gitrefs[shaOld] = { time: '2026-12-05T01:00:00.000Z', subject: 'Earlier commit for app-done' };
    snap.gitrefs[shaNew] = { time: '2026-12-06T03:00:00.000Z', subject: 'Newest commit for app-done' };
    snap.items.find((i) => i.id === 'app-done')!.refs = [shaOld, shaNew];
    expect(sortCommitRefsCanonical([shaOld, shaNew], snap.gitrefs)).toEqual([shaNew, shaOld]);
    const compact = renderTrajectoryHtml(snap, { compactClosedDays: 30 });
    expect(compact).toContain('Description for app-e1');
    expect(compact).not.toContain('Description for app-old-closed');
    expect(compact).toContain('"description":null');
    expect(compact).toContain('"assignees":["alex","sam",null]');
    expect(compact).toContain('"compacted":true');
    expect(compact).toContain('kept because actor withheld');
    expect(compact).toContain('"actor":null');
    expect(compact).toContain(`"refs":["${shaNew}","${shaOld}"]`);
  });
});
