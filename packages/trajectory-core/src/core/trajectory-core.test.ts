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
import { TRAJECTORY_CLIENT_JS } from './client-source.js';

function makeFixture(): TrajectorySnapshot {
  const items: WorkItem[] = [
    {
      id: 'app-e1',
      uri: 'urn:app/e1',
      name: 'Live streaming track',
      kind: 'epic',
      nativeKind: 'epic',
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
      nativeKind: 'decision',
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
      nativeKind: 'task',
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
      nativeKind: 'feature',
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
      nativeKind: 'task',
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
      nativeKind: 'chore',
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
      nativeKind: 'task',
      status: 'closed',
      trackerState: 'closed',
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
      nativeKind: 'task',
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
    coverage: {
      trackerStatus: 'read',
      populationComplete: true,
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

  it('computes SCC-bitset dependency reach, deep chains, cycles, unlinked blocked, and simulation', () => {
    const snap = makeFixture();
    const idx = buildDependencyIndex(snap.items);
    expect(idx.clearsById.get('app-d1')).toBe(1);
    expect(idx.reachCountById.get('app-d1')).toBe(2);
    expect(idx.unlinkedBlocked.map((t) => t.id).sort()).toEqual(['app-d1', 'app-t3']);
    expect(idx.cycleCount).toBe(0);

    const sim = simulateResolution(idx, new Set(['app-d1']));
    expect(sim.released.map((t) => t.id)).toEqual(['app-t1']);
    expect(sim.remainingById['app-t2']).toEqual(['app-t1']);

    // Cycle between app-t1 and app-t2: reach must handle multi-node SCCs accurately.
    const cyclic = makeFixture();
    cyclic.items.find((i) => i.id === 'app-t1')!.requires.push('app-t2');
    const cIdx = buildDependencyIndex(cyclic.items);
    expect(cIdx.cycleCount).toBeGreaterThanOrEqual(1);
    expect(cIdx.reachCountById.get('app-d1')).toBe(2);
    expect(cIdx.reachCountById.get('app-t1')).toBe(1);
    expect(cIdx.reachCountById.get('app-t2')).toBe(1);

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
  });

  it('computes window delta with reopened balance, modeled effort with unmodeled disclosure, and UTC day axis', () => {
    const snap = makeFixture();
    for (const item of snap.items) item.old = item.id === 'app-old-closed' ? 'closed' : 'open';
    // Simulate app-d1 having been reopened since prior capture (priorUnfinishedCount = 4 instead of 5).
    const win = computeWindowSummary(snap.items, snap.previous, 4);
    expect(win.created.map((t) => t.id)).toEqual(['app-t3', 'app-def']);
    expect(win.closed.map((t) => t.id)).toEqual(['app-done']);
    expect(win.createdAndClosed).toEqual([]);
    // 4 earlier + 2 created - 1 closed + otherDelta === 6 unfinished now => otherDelta === 1.
    expect(win.earlierUnfinishedCount + win.created.length - win.closed.length + win.otherDelta).toBe(win.unfinishedNow.length);
    expect(win.otherDelta).toBe(1);

    const eff = computeModeledEffort(snap.items);
    expect(eff.excludedEpics).toBe(1);
    expect(eff.unmodeledCount).toBe(1); // app-def has kind 'chore'
    expect(eff.formula).toContain('1 epic excluded');
    expect(eff.formula).toContain('1 unmodeled');
    expect(eff.hours).toBe(8.5);

    const days = deriveDayAxis(snap.items, snap.at, 10);
    expect(days).toHaveLength(10);
    expect(days.at(-1)).toBe('2026-12-10');
  });

  it('validates full structural invariants and resolves overlay bets defensively', () => {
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

    // Defensive overlay bet missing was/next/risk arrays must not throw TypeError.
    const partialOverlay = { bets: [{ focus: 'app-d1' }] } as unknown as Parameters<typeof resolveBets>[2];
    const overlayBets = resolveBets(snap.items, idx, partialOverlay);
    expect(overlayBets).toHaveLength(1);
    expect(overlayBets[0]?.origin).toBe('editorial');
    expect(overlayBets[0]?.was).toEqual([]);

    const bad = makeFixture();
    const badAreas = assignAreas(bad.items, bad.details);
    bad.areas = badAreas.areas;
    bad.areaSource = badAreas.areaSource;
    bad.items[0]!.requires.push('does-not-exist');
    bad.items[1]!.status = 'closed';
    bad.items[2]!.area = Number.NaN;
    bad.items[3]!.parent = bad.items[3]!.id; // self-parent
    bad.items.push({ ...bad.items[4]!, id: 'toString', uri: 'urn:app/toString', parent: undefined, requires: [] });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (bad as any).coverage;
    const issues = validateSnapshot(bad);
    expect(issues.some((i) => i.code === 'DANGLING_REQUIRES')).toBe(true);
    expect(issues.some((i) => i.code === 'CLOSED_STATUS_MISMATCH')).toBe(true);
    expect(issues.some((i) => i.code === 'AREA_RANGE')).toBe(true);
    expect(issues.some((i) => i.code === 'SELF_PARENT')).toBe(true);
    expect(issues.some((i) => i.code === 'MISSING_DETAIL' && i.itemId === 'toString')).toBe(true);
    expect(issues.some((i) => i.code === 'COVERAGE')).toBe(true);
    expect(validateSnapshot({} as TrajectorySnapshot).some((i) => i.code === 'SCHEMA')).toBe(true);
  });

  it('exports faithful site-contract v1 and renders syntax-valid XSS-safe offline HTML', () => {
    // Embedded client JS must parse cleanly and retain intact /^https?:\/\//i regex (regression for template backslash bug).
    expect(() => new Function(TRAJECTORY_CLIENT_JS)).not.toThrow();
    expect(TRAJECTORY_CLIENT_JS).toContain('/^https?:\\/\\//i');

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
    expect(site.entities.every((e) => e.facts.cost === 'unknown' && e.facts.verified === 'unknown' && e.facts.inRevision === 'unknown')).toBe(true);
    // app-t2 has open prerequisite app-t1 -> state must be 'blocked' per trajectory/SKILL.md.
    expect(site.entities.find((e) => e.id === 'work:bd/app-t2')?.facts.state).toBe('blocked');
    // app-def has null priority -> 'unknown', and deferred is excluded from openCount in headline (5 open, not 6).
    expect(site.entities.find((e) => e.id === 'work:bd/app-def')?.facts.priority).toBe('unknown');
    expect(site.headline.text).toMatch(/^5 open items/);
    expect(site.entities.find((e) => e.id === 'work:bd/app-t1')?.reason).toMatch(/withheld/i);
    expect(site.sources.some((s) => s.status === 'withheld')).toBe(true);
    // Exact contract v1 keys: unknowns[].question and disagreements[].text.
    expect(site.unknowns.every((u) => typeof u.question === 'string' && typeof u.reason === 'string')).toBe(true);
    expect(site.disagreements).toEqual([]);
    expect(site.links.filter((l) => l.from === 'work:bd/app-t1' && l.to === 'work:bd/app-d1')).toHaveLength(1);

    // git-only absent tracker reports total: null, unknown headline, source id 'tracker' (not 'git-log'), and renders observed recent commits honestly.
    const gitOnly: TrajectorySnapshot = {
      ...snap,
      project: { ...snap.project, tracker: 'git-only' },
      items: [],
      details: {},
      recentCommits: [{ sha: 'c'.repeat(40), time: '2026-12-09T12:00:00.000Z', subject: 'chore: bootstrap repo' }],
      coverage: {
        ...snap.coverage,
        trackerStatus: 'absent',
        trackerReason: 'No Beads database (.beads) or GitHub remote detected in this repository.',
        populationComplete: false,
        totalItems: 0,
      },
    };
    const goSite = toSiteContract(gitOnly);
    expect(goSite.coverage.total).toBeNull();
    expect(goSite.headline.label).toBe('unknown');
    expect(goSite.sources.find((s) => s.id === 'tracker')?.status).toBe('absent');
    expect(goSite.sources.find((s) => s.id === 'git')?.status).toBe('read');
    const goHtml = renderTrajectoryHtml(gitOnly, { enableFeedback: false });
    expect(goHtml).toContain('chore: bootstrap repo');
    expect(goHtml).toContain('<noscript>');
    expect(goHtml).toContain('Work item total is Unknown');

    // Unsafe repoUrl scheme must not emit an anchor href, and withheld facets stay distinct from missing.
    snap.details['app-t2']!.labels = [null];
    snap.details['app-t2']!.assignee = null;
    const unsafe = { ...snap, project: { ...snap.project, repoUrl: 'javascript:alert(1)' } };
    const html = renderTrajectoryHtml(unsafe, { enableFeedback: false });
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Trajectory · demo-app');
    expect(html).toContain('\\u003c/script\\u003e');
    expect((html.match(/<\/script>/gi) ?? []).length).toBe(2);
    expect(html).not.toMatch(/previous\.html|Ontological|ont-ilfj|Atlas Pro|Asia\/Singapore|Completed work/);
    expect(html).not.toMatch(/(?:src|href)=["']https?:\/\//i);
    expect(html).not.toContain('javascript:alert(1)"');
    expect(html).toContain('esc(v.id)');
    expect(html).toContain('"queueIds"');

    // Compact mode strips old closed prose while preserving open prose and withheld markers (including comments/events).
    const oldItem = snap.items.find((i) => i.id === 'app-old-closed')!;
    snap.details[oldItem.id]!.comments = [{ time: oldItem.created!, actor: null, text: 'kept because actor withheld' }];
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
