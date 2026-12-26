import { describe, expect, it } from 'vitest';
import {
  assignAreas,
  buildDependencyIndex,
  computeModeledEffort,
  computeWindowSummary,
  deriveDayAxis,
  renderTrajectoryHtml,
  resolveBets,
  simulateResolution,
  toSiteContract,
  TRAJECTORY_SCHEMA,
  validateSnapshot,
  type TrajectorySnapshot,
  type WorkDetail,
  type WorkItem,
} from './index.js';

function makeFixture(): TrajectorySnapshot {
  const items: WorkItem[] = [
    {
      id: 'app-e1',
      uri: 'urn:app/e1',
      name: 'Live streaming track',
      kind: 'epic',
      status: 'open',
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
      status: 'blocked',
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
      status: 'blocked',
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
      status: 'open',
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
      status: 'blocked',
      priority: 2,
      created: '2026-12-05T01:00:00.000Z',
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
      status: 'closed',
      priority: 2,
      created: '2026-12-01T00:00:00.000Z',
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
      status: 'closed',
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
        events: [{ type: 'created', time: item.created, actor: 'author' }],
      },
    ]),
  );
  return {
    schema: TRAJECTORY_SCHEMA,
    project: { name: 'demo-app', repoUrl: 'https://github.com/example/demo', idPrefixes: ['app-'], tracker: 'beads' },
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
    lost: [],
    coverage: {
      totalCommitsScanned: 12,
      commitsMatchingItems: 1,
      totalItems: items.length,
      withheldFields: 1,
      withheldTitles: 0,
      reconstructedItems: 0,
      missingHistoryItems: 0,
      effortReported: false,
      usageReported: false,
    },
  };
}

describe('@syzygy/trajectory-core pure core', () => {
  it('assigns areas via auto-derivation and respects overlay rules', () => {
    const snap = makeFixture();
    const auto = assignAreas(snap.items, snap.details);
    expect(auto.areaSource).toBe('auto-derived');
    expect(auto.areas.length).toBeGreaterThanOrEqual(1);
    expect(snap.items.every((i) => i.area >= 0 && i.area < auto.areas.length)).toBe(true);

    const custom = assignAreas(snap.items, snap.details, [{ name: 'Auth', pattern: 'auth' }]);
    expect(custom.areaSource).toBe('overlay');
    expect(custom.areas).toEqual(['Auth', 'Other work']);
    expect(snap.items.find((i) => i.id === 'app-d1')?.area).toBe(0);
    expect(snap.items.find((i) => i.id === 'app-t1')?.area).toBe(1);
  });

  it('computes dependency leverage, distinct reach, unlinked blocked, cycles, and what-if simulation', () => {
    const snap = makeFixture();
    const idx = buildDependencyIndex(snap.items);
    expect(idx.clearsById.get('app-d1')).toBe(1);
    expect(idx.reachCountById.get('app-d1')).toBe(2);
    expect(idx.unlinkedBlocked.map((t) => t.id).sort()).toEqual(['app-d1', 'app-t3']);
    expect(idx.cycleCount).toBe(0);

    const sim = simulateResolution(idx, new Set(['app-d1']));
    expect(sim.released.map((t) => t.id)).toEqual(['app-t1']);
    expect(sim.remainingById['app-t2']).toEqual(['app-t1']);

    // Inject a cycle between app-t1 and app-t2 and verify termination + cycle detection.
    const cyclic = makeFixture();
    cyclic.items.find((i) => i.id === 'app-t1')!.requires.push('app-t2');
    const cIdx = buildDependencyIndex(cyclic.items);
    expect(cIdx.cycleCount).toBeGreaterThanOrEqual(1);
    expect(cIdx.reachCountById.get('app-d1')).toBe(2);
  });

  it('computes window delta, modeled effort excluding epics, and dynamic day axis', () => {
    const snap = makeFixture();
    for (const item of snap.items) item.old = item.id === 'app-old-closed' ? 'closed' : 'open';
    const win = computeWindowSummary(snap.items, snap.previous);
    expect(win.created.map((t) => t.id)).toEqual(['app-t3']);
    expect(win.closed.map((t) => t.id)).toEqual(['app-done']);
    expect(win.createdAndClosed).toEqual([]);

    const eff = computeModeledEffort(snap.items);
    expect(eff.excludedEpics).toBe(1);
    expect(eff.formula).toContain('1 epic excluded');
    expect(eff.hours).toBe(8.5);

    const days = deriveDayAxis(snap.items, snap.at, 10);
    expect(days).toHaveLength(10);
    expect(days.at(-1)).toBe('2026-12-10');
  });

  it('validates invariants, rejects malformed/dangling snapshots, and auto-derives bets safely', () => {
    const snap = makeFixture();
    const { areas, areaSource } = assignAreas(snap.items, snap.details);
    snap.areas = areas;
    snap.areaSource = areaSource;
    expect(validateSnapshot(snap)).toEqual([]);

    const idx = buildDependencyIndex(snap.items);
    const bets = resolveBets(snap.items, idx);
    expect(bets.length).toBe(1);
    expect(bets[0]?.origin).toBe('auto');
    expect(bets[0]?.epic).toBe('app-e1');

    const bad = makeFixture();
    const badAreas = assignAreas(bad.items, bad.details);
    bad.areas = badAreas.areas;
    bad.areaSource = badAreas.areaSource;
    bad.items[0]!.requires.push('does-not-exist');
    bad.items[1]!.status = 'closed';
    bad.items[2]!.area = Number.NaN;
    bad.items.push({ ...bad.items[3]!, id: 'toString', uri: 'urn:app/toString', parent: undefined, requires: [] });
    const issues = validateSnapshot(bad);
    expect(issues.some((i) => i.code === 'DANGLING_REQUIRES')).toBe(true);
    expect(issues.some((i) => i.code === 'CLOSED_STATUS_MISMATCH')).toBe(true);
    expect(issues.some((i) => i.code === 'AREA_RANGE')).toBe(true);
    expect(issues.some((i) => i.code === 'MISSING_DETAIL' && i.itemId === 'toString')).toBe(true);
    expect(validateSnapshot({} as TrajectorySnapshot).some((i) => i.code === 'SCHEMA')).toBe(true);
  });

  it('exports site-contract v1 with honest unknowns and renders XSS-safe offline HTML', () => {
    const snap = makeFixture();
    const { areas, areaSource } = assignAreas(snap.items, snap.details);
    snap.areas = areas;
    snap.areaSource = areaSource;
    snap.items.find((i) => i.id === 'app-t1')!.requires.push('app-d1'); // duplicate edge
    snap.items.find((i) => i.id === 'app-t1')!.titleWithheld = true;
    const site = toSiteContract(snap, { closedWindowDays: 30 });
    expect(site.contract).toBe(1);
    expect(site.surface).toBe('trajectory');
    expect(site.coverage.total).toBe(snap.items.length);
    expect(site.coverage.shown).toBe(snap.items.length - 1);
    expect(site.coverage.leftOut[0]?.what).toBe('1 items');
    expect(site.entities.every((e) => e.facts.cost === 'unknown' && e.facts.verified === 'unknown')).toBe(true);
    expect(site.entities.find((e) => e.id === 'work:bd/app-t1')?.reason).toMatch(/withheld/i);
    expect(site.sources.some((s) => s.status === 'withheld')).toBe(true);
    expect(site.unknowns.length).toBeGreaterThanOrEqual(2);
    expect(site.disagreements).toEqual([]);
    expect(site.links.filter((l) => l.from === 'work:bd/app-t1' && l.to === 'work:bd/app-d1')).toHaveLength(1);

    // git-only absent tracker reports total: null, unknown headline, and renders observed recent commits honestly.
    const gitOnly: TrajectorySnapshot = {
      ...snap,
      project: { ...snap.project, tracker: 'git-only' },
      items: [],
      details: {},
      recentCommits: [{ sha: 'c'.repeat(40), time: '2026-12-09T12:00:00.000Z', subject: 'chore: bootstrap repo' }],
    };
    const goSite = toSiteContract(gitOnly);
    expect(goSite.coverage.total).toBeNull();
    expect(goSite.headline.label).toBe('unknown');
    expect(goSite.headline.reason).toBeTruthy();
    const goHtml = renderTrajectoryHtml(gitOnly, { enableFeedback: false });
    expect(goHtml).toContain('chore: bootstrap repo');
    expect(goHtml).not.toContain('Asia/Singapore');

    // Unsafe repoUrl scheme must not emit an anchor href, and withheld facets stay distinct from missing.
    snap.details['app-t2']!.labels = [null];
    snap.details['app-t2']!.assignee = null;
    const unsafe = { ...snap, project: { ...snap.project, repoUrl: 'javascript:alert(1)' } };
    const html = renderTrajectoryHtml(unsafe, { enableFeedback: false });
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Trajectory · demo-app');
    expect(html).toContain('\\u003c/script\\u003e');
    expect((html.match(/<\/script>/gi) ?? []).length).toBe(2);
    expect(html).not.toMatch(/previous\.html|Ontological|ont-ilfj|Atlas Pro|Asia\/Singapore/);
    expect(html).not.toMatch(/(?:src|href)=["']https?:\/\//i);
    expect(html).not.toContain('javascript:alert(1)"');
    expect(html).toContain('hasWithheldLabel');
    expect(html).toContain('hasWithheldAssignee');
    expect(html).toContain('titleDisplay');

    // Compact mode strips old closed prose while preserving open prose and withheld markers (including comments/events).
    const oldItem = snap.items.find((i) => i.id === 'app-old-closed')!;
    snap.details[oldItem.id]!.comments = [{ time: oldItem.created, actor: null, text: 'kept because actor withheld' }];
    snap.details[oldItem.id]!.events = [{ type: 'closed', time: oldItem.closed!, actor: null }];
    const compact = renderTrajectoryHtml(snap, { compactClosedDays: 30 });
    expect(compact).toContain('Description for app-e1');
    expect(compact).not.toContain('Description for app-old-closed');
    expect(compact).toContain('"description":null');
    expect(compact).toContain('"compacted":true');
    expect(compact).toContain('kept because actor withheld');
    expect(compact).toContain('"actor":null');
  });
});
