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

    const custom = assignAreas(snap.items, snap.details, [{ name: 'Auth', pattern: 'auth' }]);
    expect(custom.areaSource).toBe('overlay');
    expect(custom.areas).toEqual(['Auth', 'Other work']);
    expect(snap.items.find((i) => i.id === 'app-d1')?.area).toBe(0);
    expect(snap.items.find((i) => i.id === 'app-t1')?.area).toBe(1);
  });

  it('computes SCC-bitset dependency reach, deep chains, cycles, self-loops, unresolved prereqs, and edgeless fast path', () => {
    const snap = makeFixture();
    const idx = buildDependencyIndex(snap.items);
    expect(idx.clearsById.get('app-d1')).toBe(1);
    expect(idx.reachCountById.get('app-d1')).toBe(2);
    expect(idx.unlinkedBlocked.map((t) => t.id).sort()).toEqual(['app-d1', 'app-t3']);
    expect(idx.cycleCount).toBe(0);

    const sim = simulateResolution(idx, new Set(['app-d1']));
    expect(sim.released.map((t) => t.id)).toEqual(['app-t1']);
    expect(sim.remainingById['app-t2']).toEqual(['app-t1']);

    // Unresolved external prerequisite prevents claiming direct clearance or simulation release (R2-11).
    const withUnres = makeFixture();
    withUnres.items.find((i) => i.id === 'app-t1')!.unresolvedRequires = 1;
    const uIdx = buildDependencyIndex(withUnres.items);
    expect(uIdx.clearsById.get('app-d1')).toBe(0);
    expect(simulateResolution(uIdx, new Set(['app-d1'])).released).toEqual([]);

    // Self-loop is ignored cleanly in graph math (R2-E5).
    const selfLoop = makeFixture();
    selfLoop.items.find((i) => i.id === 'app-t3')!.requires.push('app-t3');
    const sIdx = buildDependencyIndex(selfLoop.items);
    expect(sIdx.clearsById.get('app-t3')).toBe(0);
    expect(sIdx.reachCountById.get('app-t3')).toBe(0);
    expect(sIdx.pendingById.get('app-t3')).toEqual([]);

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

    // Edgeless sparse graph fast path returns zero reach cleanly.
    const edgeless = chain.map((c) => ({ ...c, requires: [] }));
    const eIdx = buildDependencyIndex(edgeless);
    expect(eIdx.reachCountById.get('c-0000')).toBe(0);
  });

  it('computes window delta with undated exclusion, PR-aware modeled effort, and UTC day axis', () => {
    const snap = makeFixture();
    for (const item of snap.items) item.old = item.id === 'app-old-closed' ? 'closed' : 'open';
    // Simulate app-d1 having been reopened since prior capture (priorUnfinishedCount = 4 instead of 5).
    const win = computeWindowSummary(snap.items, snap.previous, 4);
    expect(win.created.map((t) => t.id)).toEqual(['app-t3', 'app-def']);
    expect(win.closed.map((t) => t.id)).toEqual(['app-done']);
    expect(win.createdAndClosed).toEqual([]);
    expect(win.earlierUnfinishedCount + win.created.length - win.closed.length + win.otherDelta).toBe(win.unfinishedNow.length);
    expect(win.otherDelta).toBe(1);

    // Undated items must not be counted in Created when viewing all work without a prior snapshot.
    const withUndated = makeFixture();
    withUndated.items[0]!.created = null;
    expect(computeWindowSummary(withUndated.items).created).toHaveLength(withUndated.items.length - 1);

    const eff = computeModeledEffort(snap.items);
    expect(eff.excludedEpics).toBe(1);
    expect(eff.unmodeledCount).toBe(1); // app-def has kind 'chore'
    expect(eff.formula).toContain('1 epic excluded');
    expect(eff.formula).toContain('1 unmodeled');
    expect(eff.hours).toBe(8.5);

    // PR-only fixture uses default pr: 2 rate automatically (matches defaultEffortHoursFor).
    const prOnly: WorkItem[] = [{ ...snap.items[0]!, id: 'pr-1', kind: 'pr' }];
    expect(computeModeledEffort(prOnly).hours).toBe(2);

    const days = deriveDayAxis(snap.items, snap.at, 10);
    expect(days).toHaveLength(10);
    expect(days.at(-1)).toBe('2026-12-10');
  });

  it('validates cross-field invariants (allowing undated closures) and resolves overlay/auto bets with full counts', () => {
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

    const idx = buildDependencyIndex(snap.items);
    const bets = resolveBets(snap.items, idx);
    expect(bets.length).toBe(1);
    expect(bets[0]?.origin).toBe('auto');
    expect(bets[0]?.epic).toBe('app-e1');
    expect(bets[0]?.counts).toEqual({ closed: 1, open: 3, active: 0, blocked: 2 });

    // Defensive overlay bet missing was/next/risk arrays must not throw TypeError.
    const partialOverlay = { bets: [{ focus: 'app-d1', title: 'Short Title', goal: 'Distinct authored outcome' }] } as unknown as Parameters<typeof resolveBets>[2];
    const overlayBets = resolveBets(snap.items, idx, partialOverlay);
    expect(overlayBets).toHaveLength(1);
    expect(overlayBets[0]?.origin).toBe('editorial');
    expect(overlayBets[0]?.goal).toBe('Distinct authored outcome');
    expect(overlayBets[0]?.was).toEqual([]);

    const bad = makeFixture();
    const badAreas = assignAreas(bad.items, bad.details);
    bad.areas = badAreas.areas;
    bad.areaSource = badAreas.areaSource;
    bad.items[0]!.requires.push('does-not-exist', bad.items[0]!.id); // dangling + self-requires
    bad.items[1]!.closed = '2026-12-06T00:00:00.000Z'; // open item with closed date -> CLOSED_STATUS_MISMATCH
    bad.items[2]!.area = Number.NaN;
    bad.items[2]!.titleWithheld = true; // non-canonical name alongside titleWithheld -> TITLE_WITHHELD_TEXT
    bad.items[3]!.parent = bad.items[3]!.id; // self-parent
    bad.items[3]!.priority = 1e21; // excessive priority -> ITEM_PRIORITY
    bad.items[4]!.refs.push('deadbeef'.repeat(5)); // dangling gitref -> DANGLING_GITREF
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (bad.details['app-t1']!.comments as any).push(null);
    bad.items.push({ ...bad.items[4]!, id: 'toString', uri: 'urn:app/toString', parent: undefined, requires: [], refs: [] });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (bad.project as any).repoUrl = 12345;
    bad.digest = 'not-a-sha256';
    bad.coverage.totalItems = 999;
    const issues = validateSnapshot(bad);
    expect(issues.some((i) => i.code === 'DANGLING_REQUIRES')).toBe(true);
    expect(issues.some((i) => i.code === 'SELF_REQUIRES')).toBe(true);
    expect(issues.some((i) => i.code === 'CLOSED_STATUS_MISMATCH')).toBe(true);
    expect(issues.some((i) => i.code === 'TITLE_WITHHELD_TEXT')).toBe(true);
    expect(issues.some((i) => i.code === 'AREA_RANGE')).toBe(true);
    expect(issues.some((i) => i.code === 'SELF_PARENT')).toBe(true);
    expect(issues.some((i) => i.code === 'ITEM_PRIORITY')).toBe(true);
    expect(issues.some((i) => i.code === 'DANGLING_GITREF')).toBe(true);
    expect(issues.some((i) => i.code === 'DETAIL_COMMENTS')).toBe(true);
    expect(issues.some((i) => i.code === 'MISSING_DETAIL' && i.itemId === 'toString')).toBe(true);
    expect(issues.some((i) => i.code === 'PROJECT_REPO_URL')).toBe(true);
    expect(issues.some((i) => i.code === 'DIGEST')).toBe(true);
    expect(issues.some((i) => i.code === 'COVERAGE_TOTAL_MISMATCH')).toBe(true);
    expect(validateSnapshot({} as TrajectorySnapshot).some((i) => i.code === 'SCHEMA')).toBe(true);
  });

  it('exports faithful site-contract v1 and renders syntax-valid XSS-safe offline HTML', () => {
    // Embedded client JS must parse cleanly and retain intact /^https?:\/\//i regex + editorial goal + facet prefix.
    expect(() => new Function(TRAJECTORY_CLIENT_JS)).not.toThrow();
    expect(TRAJECTORY_CLIENT_JS).toContain('/^https?:\\/\\//i');
    expect(TRAJECTORY_CLIENT_JS).toContain('betOutcomeHtml');
    expect(TRAJECTORY_CLIENT_JS).toContain('Stronger cell contrast indicates more records');
    expect(TRAJECTORY_CLIENT_JS).toContain('X-Trajectory-Token');

    const snap = makeFixture();
    const { areas, areaSource } = assignAreas(snap.items, snap.details);
    snap.areas = areas;
    snap.areaSource = areaSource;
    snap.items.find((i) => i.id === 'app-t1')!.requires.push('app-d1'); // duplicate edge
    snap.items.find((i) => i.id === 'app-t1')!.titleWithheld = true;
    snap.items.find((i) => i.id === 'app-t1')!.name = 'Tampered title that must not leak';
    const site = toSiteContract(snap, { closedWindowDays: 30 });
    expect(site.contract).toBe(1);
    expect(site.surface).toBe('trajectory');
    expect(site.coverage.total).toBe(snap.items.length);
    expect(site.coverage.shown).toBe(snap.items.length - 1);
    expect(site.coverage.leftOut[0]?.what).toBe('1 items');
    expect(site.entities.every((e) => e.facts.cost === 'unknown' && e.facts.verified === 'unknown' && e.facts.inRevision === 'unknown')).toBe(true);
    // Title-withheld entity forces canonical 'Title withheld' even if input name was tampered.
    expect(site.entities.find((e) => e.id === 'work:bd/app-t1')?.title).toBe('Title withheld');
    // Facts include reason, waitsOn, changed, and 'git' source for items with commit mentions.
    const doneEntity = site.entities.find((e) => e.id === 'work:bd/app-done');
    expect(doneEntity?.facts.changed).toBe('2026-12-06T03:00:00.000Z');
    expect(doneEntity?.facts.reason).toBe('Description for app-done');
    expect(doneEntity?.facts.waitsOn).toBe('unknown');
    expect(doneEntity?.sources).toContain('git');
    // app-t2 has open prerequisite app-t1 -> state must be 'blocked' per trajectory/SKILL.md.
    expect(site.entities.find((e) => e.id === 'work:bd/app-t2')?.facts.state).toBe('blocked');
    // app-def has null priority -> 'unknown', and deferred is excluded from openCount in headline (5 open, not 6).
    expect(site.entities.find((e) => e.id === 'work:bd/app-def')?.facts.priority).toBe('unknown');
    expect(site.headline.text).toMatch(/^5 open items/);
    expect(site.entities.find((e) => e.id === 'work:bd/app-t1')?.reason).toMatch(/withheld/i);
    expect(site.sources.some((s) => s.status === 'withheld')).toBe(true);
    expect(site.unknowns.every((u) => typeof u.question === 'string' && typeof u.reason === 'string')).toBe(true);
    expect(site.disagreements).toEqual([]);
    expect(site.links.filter((l) => l.from === 'work:bd/app-t1' && l.to === 'work:bd/app-d1')).toHaveLength(1);

    // Unreadable Git sets commitMentions to 'unknown' (never numeric 0).
    const unreadableGit: TrajectorySnapshot = {
      ...snap,
      coverage: { ...snap.coverage, gitStatus: 'unreadable', gitReason: 'Git missing' },
    };
    expect(toSiteContract(unreadableGit).entities.every((e) => e.facts.commitMentions === 'unknown')).toBe(true);

    // git-only absent tracker reports total: null, unknown headline, source id 'tracker', and renders observed recent commits honestly.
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
    const goHtml = renderTrajectoryHtml(gitOnly, { enableFeedback: false });
    expect(goHtml).toContain('chore: bootstrap repo');
    expect(goHtml).toContain('<noscript>');
    expect(goHtml).toContain('Work item total is Unknown');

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
