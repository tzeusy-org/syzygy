import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BUTLERS_POC_SEEDS, buildPocModel, PWB_RESOURCE_LIMITS, STATUS_TO_COLUMN, UNMARKED_RECORD_REASON, workerChangeVerificationId, type PocModel, type TestArtifactRecord } from '@syzygy/three-surface-poc-core';

import { renderTrajectoryPage, renderTrajectoryRoute, TRAJECTORY_HUMAN_PATH, TRAJECTORY_TAILNET_PATH } from './trajectory.js';
import { pocRoutes } from './routes.js';
import { buildFixtureModel, fixtureRepoWithGit, fixtureWorkItemRow, fixtureWorkItemQuery, FIXTURE_DOLT_REVISION } from './test-model-fixture.js';

function git(root: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function writeWorkerChangeSeam(root: string, sourceContents: string): void {
  for (const [path, contents] of [
    ['src/butlers/connectors/whatsapp_user_client.py', sourceContents],
    ['tests/connectors/test_whatsapp_user_client.py', 'def test_normalization(): pass\n'],
  ] as const) {
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents, 'utf8');
  }
}

const cleanups: string[] = [];
afterEach(() => {
  for (const directory of cleanups.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function cardBody(html: string, id: string): string {
  const match = new RegExp(`data-work-item-id="${id}">([\\s\\S]*?)</li>`).exec(html);
  if (match?.[1] === undefined) {
    throw new Error(`card not found: ${id}`);
  }
  return match[1];
}

function trajectoryView(model: PocModel, query: string): string {
  const html = renderTrajectoryRoute(model, '', undefined, new URLSearchParams(query));
  if (typeof html !== 'string') throw new Error(`refused: ${query}`);
  return html;
}

describe('Trajectory dependency eligibility (POC-REQ-062)', () => {
  const revision = '0123456789abcdefghijklmnopqrstuv';
  const witness = { revision, issue_id: null, depends_on_issue_id: null, type: null, has_external: null, has_wisp: null };
  const instant = '2026-08-01T00:00:00Z';
  const item = (id: string, status: string) => ({
    ...fixtureWorkItemRow(id, status, instant, instant, status === 'closed' ? instant : null), id, revision,
  });
  const edge = (issue_id: string, depends_on_issue_id: string, type = 'blocks', has_external = 0, has_wisp = 0) =>
    ({ issue_id, depends_on_issue_id, type, has_external, has_wisp, revision: null });
  const knownBlocker = { id: 'bu-z-blocker', page: 1 };

  it('lists the ready items by priority, then oldest created, then id, and at most ten (syzygy-oj20.13)', () => {
    const ready = (id: string, priority: number, created_at: string, status = 'open') => ({ ...item(id, status), priority, created_at });
    const rows = [
      ready('bu-r-late', 1, '2026-08-05T00:00:00Z'), ready('bu-r-low', 2, '2026-08-01T00:00:00Z'),
      ready('bu-r-tie-b', 1, '2026-08-02T00:00:00Z'), ready('bu-r-tie-a', 1, '2026-08-02T00:00:00Z'),
      ready('bu-r-zoneless', 1, '2026-08-01 00:00:00'), ready('bu-r-top', 0, '2026-08-09T00:00:00Z'),
      ready('bu-r-working', 0, '2026-08-01T00:00:00Z', 'in_progress'), ready('bu-r-closed', 0, '2026-08-01T00:00:00Z', 'closed'),
      ready('bu-r-held', 0, '2026-08-01T00:00:00Z'), ready('bu-z-blocker', 3, '2026-08-01T00:00:00Z'),
    ];
    const edges = [witness, edge('bu-r-held', 'bu-z-blocker')];
    const model = buildFixtureModel(cleanups, { workItemRows: rows, runDependencyQuery: () => JSON.stringify(edges) });
    const html = renderTrajectoryPage(model);
    // A blocked, claimed or closed item is not ready; an unreadable created instant ranks last in its priority.
    expect([...html.matchAll(/<li data-ready-id="([^"]+)"/g)].map((match) => match[1]))
      .toEqual(['bu-r-top', 'bu-r-tie-a', 'bu-r-tie-b', 'bu-r-late', 'bu-r-zoneless', 'bu-r-low', 'bu-z-blocker']);
    expect(html).toContain('<p data-ready-order="priority-created-id">Ready items in order, the first 7 of 7: by tracker priority (lowest number first), then oldest created, then id.');
    expect(html).toContain("The tracker's assignee is not read, so an item listed here may already be assigned to someone. An order, not a recommendation.");
    expect(html).toMatch(/<li data-ready-id="bu-r-top"><span class="wi-ref" data-title-of="bu-r-top"><a href="\/trajectory\?page=1#workitem-bu-r-top"><code>bu-r-top<\/code><\/a> [^]*?<\/span> · priority 0 · created <time datetime="2026-08-09T00:00:00Z">2026-08-09T00:00:00Z<\/time><\/li>/);

    const many = Array.from({ length: 12 }, (_, index) => ready(`bu-m-${String(index).padStart(2, '0')}`, 1, '2026-08-01T00:00:00Z'));
    const capped = renderTrajectoryPage(buildFixtureModel(cleanups, { workItemRows: many, runDependencyQuery: () => JSON.stringify([witness]) }));
    expect([...capped.matchAll(/<li data-ready-id="/g)]).toHaveLength(10);
    expect(capped).toContain('Ready items in order, the first 10 of 12:');

    // Nothing ready: no list, and no claim of an order.
    const idle = renderTrajectoryPage(buildFixtureModel(cleanups, { workItemRows: [ready('bu-r-working', 0, '2026-08-01T00:00:00Z', 'in_progress')], runDependencyQuery: () => JSON.stringify([witness]) }));
    expect(idle).not.toContain('data-ready-order');
  });

  it('reconciles all classifications, reasoned states and an independently established mixed cause across both channels', async () => {
    const rows = [
      item('bu-a-ready', 'open'), item('bu-b-blocked', 'open'), item('bu-c-tracker-blocked', 'blocked'),
      item('bu-d-deferred', 'deferred'), item('bu-e-unlisted', 'open'), item('bu-f-foreign', 'open'),
      item('bu-g-external', 'open'), item('bu-h-wisp', 'open'), item('bu-i-unobserved', 'open'),
      item('bu-j-mixed', 'blocked'), item('bu-k-working', 'in_progress'), item('bu-l-pinned', 'pinned'),
      item('bu-m-hooked', 'hooked'), item('bu-n-closed', 'closed'), item('bu-z-blocker', 'open'),
    ];
    const edges = [
      witness, edge('bu-a-ready', 'bu-n-closed'), edge('bu-b-blocked', 'bu-z-blocker'), edge('bu-b-blocked', 'bu-z-blocker'),
      edge('bu-e-unlisted', 'bu-z-blocker', 'unclassified-fixture-type'), edge('bu-f-foreign', 'elsewhere-fixture-target'),
      edge('bu-g-external', 'bu-c-tracker-blocked', 'blocks', 1), edge('bu-h-wisp', 'bu-c-tracker-blocked', 'blocks', 0, 1),
      edge('bu-i-unobserved', 'bu-unobserved-fixture-target'), edge('bu-j-mixed', 'bu-z-blocker'),
      edge('bu-j-mixed', 'bu-c-tracker-blocked', 'blocks', 1), edge('bu-d-deferred', 'bu-z-blocker', 'parent-child'),
      edge('bu-d-deferred', 'bu-z-blocker', 'discovered-from'), edge('bu-d-deferred', 'bu-z-blocker', 'related'),
      edge('bu-d-deferred', 'bu-z-blocker', 'relates-to'), edge('bu-d-deferred', 'bu-z-blocker', 'tracks'),
    ];
    const runDependencyQuery = () => JSON.stringify(edges);
    const repo = fixtureRepoWithGit(cleanups);
    const model = buildFixtureModel(cleanups, { fixtureRepo: repo, workItemRows: rows, runDependencyQuery });
    if (model.trajectory.kind !== 'observed') throw new Error('expected observed trajectory');
    const expected = {
      served: 14,
      counts: { ready: 2, planned: 1, blocked: 2, 'eligibility-undetermined': 6, absent: 3 },
      feed: { kind: 'observed', counts: {
        total: 15, byType: { blocks: 9, 'parent-child': 1, 'discovered-from': 1, related: 1, 'relates-to': 1, tracks: 1 },
        unlisted: 1, external: 2, wisp: 1, outOfPrefix: 1,
      } },
      items: {
        'bu-a-ready': { state: 'ready', reasons: [] },
        'bu-b-blocked': { state: 'blocked', reasons: [], block: { causes: ['dependency'], blockers: [knownBlocker] } },
        'bu-c-tracker-blocked': { state: 'blocked', reasons: [], block: { causes: [], blockers: [] } },
        'bu-d-deferred': { state: 'planned', reasons: ['tracker-deferred'] },
        'bu-e-unlisted': { state: 'eligibility-undetermined', reasons: ['unlisted-edge-type'] },
        'bu-f-foreign': { state: 'eligibility-undetermined', reasons: ['out-of-prefix-blocker'] },
        'bu-g-external': { state: 'eligibility-undetermined', reasons: ['external-blocker'] },
        'bu-h-wisp': { state: 'eligibility-undetermined', reasons: ['wisp-blocker'] },
        'bu-i-unobserved': { state: 'eligibility-undetermined', reasons: ['unobserved-blocker'] },
        'bu-j-mixed': { state: 'eligibility-undetermined', reasons: ['external-blocker'], block: { causes: ['dependency'], blockers: [knownBlocker] } },
        'bu-z-blocker': { state: 'ready', reasons: [] },
      },
    };
    const machineRoute = pocRoutes(() => model).find((route) => route.path === '/api/poc')!;
    const response = await machineRoute.handle({ request: { method: 'GET', path: '/api/poc', query: new URLSearchParams(), headers: {} } });
    expect(response.status).toBe(200);
    const machine = JSON.parse(response.body as string) as PocModel;
    if (machine.trajectory.kind !== 'observed') throw new Error('expected observed machine trajectory');
    expect(machine.trajectory.eligibility).toEqual(expected);

    const html = renderTrajectoryPage(model);
    for (const [id, expectation] of Object.entries(expected.items)) {
      const card = cardBody(html, id);
      expect(card).toContain(`data-trajectory-eligibility="${expectation.state}"`);
      expect([...card.matchAll(/data-eligibility-reason="([^"]+)"/g)].map((match) => match[1])).toEqual(expectation.reasons);
      expect([...card.matchAll(/data-blocker-id="([^"]+)"/g)].map((match) => match[1])).toEqual(
        'block' in expectation ? expectation.block.blockers.map(({ id: blocker }) => blocker) : [],
      );
      expect([...card.matchAll(/data-blocked-cause="([^"]+)"/g)].map((match) => match[1])).toEqual(
        'block' in expectation ? [expectation.block.causes[0] ?? 'unknown'] : [],
      );
    }
    for (const id of ['bu-k-working', 'bu-l-pinned', 'bu-m-hooked']) {
      expect(cardBody(html, id)).not.toContain('data-trajectory-eligibility');
    }
    expect(cardBody(trajectoryView(model, 'status=closed'), 'bu-n-closed')).not.toContain('data-trajectory-eligibility');
    expect(Object.fromEntries([...html.matchAll(/data-eligibility-count="([^"]+)">[^<]+ (\d+)<\/span>/g)]
      .map(([, label, value]) => [label, Number(value)]))).toEqual({
      'served non-closed': 14, ...expected.counts, rows: 15, ...expected.feed.counts.byType, unlisted: 1, external: 2, wisp: 1, 'out-of-prefix': 1,
    });
    for (const withheld of ['unclassified-fixture-type', 'elsewhere-fixture-target', 'bu-unobserved-fixture-target']) {
      expect(html).not.toContain(withheld);
      expect(response.body).not.toContain(withheld);
    }

    const nextRevision = '1123456789abcdefghijklmnopqrstuv';
    const afterClose = buildFixtureModel(cleanups, {
      fixtureRepo: repo,
      workItemRows: rows.map((row) => ({ ...(row.id === 'bu-z-blocker' ? item('bu-z-blocker', 'closed') : row), revision: nextRevision })),
      runDependencyQuery: () => JSON.stringify([{ ...witness, revision: nextRevision }, ...edges.slice(1)]),
    });
    if (afterClose.trajectory.kind !== 'observed') throw new Error('expected observed next snapshot');
    expect(afterClose.trajectory.eligibility.items['bu-b-blocked']).toEqual({ state: 'ready', reasons: [] });
    expect(cardBody(renderTrajectoryPage(afterClose), 'bu-b-blocked')).not.toContain('data-blocker-id');
  });

  const linkedIds = (card: string, relation: 'prerequisite' | 'deferred-dependent') =>
    [...card.matchAll(new RegExp(`<a [^>]*data-${relation}-id="([^"]+)"`, 'g'))].map((match) => match[1]);

  it('reveals five deferred edges in both directions without implying blocked or ready work', async () => {
    const rows = ['bu-d', 'bu-b', 'bu-c', 'bu-a'].map((id) => item(id, 'deferred'));
    const edges = [
      witness, edge('bu-d', 'bu-c'), edge('bu-c', 'bu-b'), edge('bu-d', 'bu-a'),
      edge('bu-d', 'bu-b'), edge('bu-c', 'bu-a'), edge('bu-d', 'bu-b'),
    ];
    const model = buildFixtureModel(cleanups, { workItemRows: rows, runDependencyQuery: () => JSON.stringify(edges) });
    const route = pocRoutes(() => model).find((entry) => entry.path === '/api/poc')!;
    const response = await route.handle({ request: { method: 'GET', path: route.path, query: new URLSearchParams(), headers: {} } });
    expect(response.status).toBe(200);
    const { trajectory } = JSON.parse(response.body as string) as PocModel;
    if (trajectory.kind !== 'observed') throw new Error('expected observed trajectory');
    const a = { id: 'bu-a', page: 1 }, b = { id: 'bu-b', page: 1 };
    const c = { id: 'bu-c', page: 1 }, d = { id: 'bu-d', page: 1 };
    const expected = {
      'bu-a': { prerequisites: [], dependents: [c, d] },
      'bu-b': { prerequisites: [], dependents: [c, d] },
      'bu-c': { prerequisites: [a, b], dependents: [d] },
      'bu-d': { prerequisites: [a, b, c], dependents: [] },
    };
    expect(trajectory.eligibility.deferredLinks).toEqual(expected);
    expect(trajectory.eligibility.counts).toEqual({ planned: 4, blocked: 0, ready: 0, absent: 0, 'eligibility-undetermined': 0 });
    const html = renderTrajectoryPage(model);
    for (const [id, { prerequisites, dependents }] of Object.entries(expected)) {
      expect(trajectory.eligibility.items[id]).toEqual({ state: 'planned', reasons: ['tracker-deferred'] });
      const card = cardBody(html, id);
      expect(card).toContain('data-trajectory-eligibility="planned"');
      expect(card).toContain('data-eligibility-reason="tracker-deferred"');
      expect(card).not.toMatch(/data-blocked-cause|data-blocker-id/);
      expect(linkedIds(card, 'prerequisite')).toEqual(prerequisites.map((link) => link.id));
      expect(linkedIds(card, 'deferred-dependent')).toEqual(dependents.map((link) => link.id));
    }
  });

  it('keeps only known links when a deferred item has unresolved edges and a working prerequisite', () => {
    const rows = [
      item('bu-source', 'deferred'), { ...item('bu-working', 'in_progress'), title: null },
      item('bu-closed', 'closed'), item('bu-other', 'open'),
    ];
    const edges = [
      witness, edge('bu-source', 'bu-working'), edge('bu-source', 'bu-other', 'blocks', 1),
      edge('bu-source', 'bu-closed'), edge('bu-source', 'bu-other', 'related'), edge('bu-other', 'bu-working'),
    ];
    const model = buildFixtureModel(cleanups, { workItemRows: rows, runDependencyQuery: () => JSON.stringify(edges) });
    if (model.trajectory.kind !== 'observed') throw new Error('expected observed trajectory');
    const { eligibility } = model.trajectory;
    expect(eligibility.items['bu-source']).toEqual({ state: 'eligibility-undetermined', reasons: ['external-blocker'] });
    expect(eligibility.items['bu-working']).toBeUndefined();
    expect(eligibility.deferredLinks).toEqual({
      'bu-source': { prerequisites: [{ id: 'bu-working', page: 1 }], dependents: [] },
      'bu-working': { prerequisites: [], dependents: [{ id: 'bu-source', page: 1 }] },
    });
    const html = renderTrajectoryPage(model);
    const source = cardBody(html, 'bu-source');
    expect(linkedIds(source, 'prerequisite')).toEqual(['bu-working']);
    expect(source).toContain('data-eligibility-reason="external-blocker"');
    expect(source).not.toContain('data-blocked-cause');
    expect(source).toContain('Title: withheld (unclassifiable)');
    const working = cardBody(html, 'bu-working');
    expect(linkedIds(working, 'deferred-dependent')).toEqual(['bu-source']);
    expect(working).toContain('data-title-of="bu-source"');
  });

  it('caps each direction independently on the card and preserves the full sorted sets on the wire', () => {
    const before = ['bu-p4', 'bu-p3', 'bu-p2', 'bu-p1'];
    const after = ['bu-d5', 'bu-d4', 'bu-d3', 'bu-d2', 'bu-d1'];
    const rows = [...before, 'bu-hub', ...after].map((id) => item(id, 'deferred'));
    const edges = [witness, ...before.map((id) => edge('bu-hub', id)), ...after.map((id) => edge(id, 'bu-hub'))];
    const model = buildFixtureModel(cleanups, { workItemRows: rows, runDependencyQuery: () => JSON.stringify(edges) });
    if (model.trajectory.kind !== 'observed') throw new Error('expected observed trajectory');
    const hub = model.trajectory.eligibility.deferredLinks?.['bu-hub'];
    expect(hub?.prerequisites.map((link) => link.id)).toEqual(['bu-p1', 'bu-p2', 'bu-p3', 'bu-p4']);
    expect(hub?.dependents.map((link) => link.id)).toEqual(['bu-d1', 'bu-d2', 'bu-d3', 'bu-d4', 'bu-d5']);
    const html = trajectoryView(model, 'status=deferred');
    const card = cardBody(html, 'bu-hub');
    // The fourth dependent can reach the hub, but falls outside its card prefix.
    expect(linkedIds(cardBody(html, 'bu-d4'), 'prerequisite')).toEqual(['bu-hub']);
    expect(model.trajectory.eligibility.deferredLinks?.['bu-d4']?.prerequisites).toEqual([{ id: 'bu-hub', page: 1 }]);
    expect(linkedIds(card, 'prerequisite')).toEqual(['bu-p1', 'bu-p2', 'bu-p3']);
    expect(linkedIds(card, 'deferred-dependent')).toEqual(['bu-d1', 'bu-d2', 'bu-d3']);
    expect(card).toContain('1 more');
    expect(card).toContain('2 more');
  });

  it('retains the observed statuses when the dependency feed is unavailable', () => {
    const statuses = ['open', 'blocked', 'deferred', 'in_progress', 'pinned', 'hooked', 'closed'];
    const rows = statuses.map((status) => item(`bu-status-${status}`, status));
    const model = buildFixtureModel(cleanups, { workItemRows: rows, runDependencyQuery: () => '[]' });
    if (model.trajectory.kind !== 'observed' || model.workItems.kind !== 'observed') throw new Error('expected observed work');
    expect(model.workItems.items.map(({ status }) => status)).toEqual(statuses);
    expect(model.trajectory.eligibility.feed).toEqual({ kind: 'unknown', reason: 'dependency-revision-unverified' });
    expect(model.trajectory.eligibility.counts).toEqual({ ready: 0, planned: 0, blocked: 0, 'eligibility-undetermined': 6, absent: 0 });
    const html = renderTrajectoryPage(model);
    expect(html).toContain('data-dependency-feed="unknown">Dependency rows. Unknown.');
    expect(html).not.toContain('data-eligibility-count="rows"');
    expect(model.trajectory.eligibility).not.toHaveProperty('deferredLinks');
    expect(html).not.toMatch(/data-prerequisite-id|data-deferred-dependent-id/);
    for (const status of statuses.slice(0, -1)) {
      const card = cardBody(html, `bu-status-${status}`);
      expect(card).toContain(`data-parity-field="work-item-status">${status}<`);
      expect(card).toContain('data-eligibility-reason="dependency-revision-unverified"');
    }
    expect(cardBody(trajectoryView(model, 'status=closed'), 'bu-status-closed')).not.toContain('data-trajectory-eligibility');
  });

  it('follows every fixture blocker destination across pages, direct and tailnet, and measures the largest response', async () => {
    const starts = ['bu-0000', 'bu-0001'];
    const ends = ['bu-0399', 'bu-0639'];
    const rows = Array.from({ length: 640 }, (_, i) => {
      const id = `bu-${String(i).padStart(4, '0')}`;
      return item(id, starts.includes(id) ? 'blocked' : 'open');
    });
    const model = buildFixtureModel(cleanups, {
      workItemRows: rows, runDependencyQuery: () => JSON.stringify([witness, edge(starts[0]!, ends[0]!), edge(starts[1]!, ends[1]!)]),
    });
    const routes = pocRoutes(() => model);
    const sizes: number[] = [];
    for (const prefix of ['', '/butlers-syzygy']) {
      const route = routes.find((entry) => entry.path === `${prefix}/trajectory`)!;
      const headers = { host: prefix === '' ? '127.0.0.1:7478' : 'tzeusy.parrot-hen.ts.net' };
      const get = async (query: string) => {
        const response = await route.handle({ request: { method: 'GET', path: route.path, query: new URLSearchParams(query), headers } });
        expect(response.status).toBe(200);
        return response.body as string;
      };
      for (const sourceQuery of ['', 'status=blocked&page=1', 'page=1']) {
        const html = await get(sourceQuery);
        for (const [index, id] of starts.entries()) {
          const link = /data-blocker-id="([^"]+)" href="([^"]+)"/.exec(cardBody(html, id));
          expect(link?.[1]).toBe(ends[index]);
          const url = new URL(link![2]!, 'http://example.invalid');
          expect(url.pathname).toBe(`${prefix}/trajectory`);
          expect(url.search).toBe(`?page=${index + 2}`);
          expect(url.hash).toBe(`#workitem-${ends[index]}`);
          expect(await get(url.search.slice(1))).toContain(`id="${url.hash.slice(1)}"`);
        }
      }
      const queries = ['', 'page=1', 'page=2', 'page=3'];
      const statuses = ['open', 'in_progress', 'blocked', 'deferred', 'pinned', 'hooked', 'closed'];
      for (const intent of ['', 'governing-intent=unknown&']) {
        for (const status of statuses) {
          for (let page = 1; page <= (status === 'open' ? 3 : 1); page++) {
            queries.push(`status=${status}&${intent}page=${page}`);
          }
        }
      }
      queries.push('governing-intent=unknown&page=1', 'governing-intent=unknown&page=2', 'governing-intent=unknown&page=3');
      for (const query of queries) {
        sizes.push(Buffer.byteLength(await get(query), 'utf8'));
      }
    }
    const largest = Math.max(...sizes);
    process.stdout.write(`[T4 S1 dependency fixture page bytes] ${JSON.stringify({ largest, measured: sizes.length, sizes })}\n`);
    expect(largest).toBeLessThan(2_097_152);
  });
});

describe('Trajectory', () => {
  it('places every rendered item in the column its declared status mapping assigns (POC-REQ-040)', () => {
    const model = buildFixtureModel(cleanups);
    const html = trajectoryView(model, 'selection=recent');
    if (model.workItems.kind !== 'observed') throw new Error('unreachable');

    for (const item of model.workItems.items) {
      const card = cardBody(html, item.id);
      const columnMatch = new RegExp(
        `<h2>${STATUS_TO_COLUMN[item.status]}[\\s\\S]*?</section>`,
      );
      // the card's own status text is the oracle-independent check: its
      // rendered status must equal the declared mapping's input status
      expect(card).toContain(`data-parity-field="work-item-status">${item.status}<`);
      expect(columnMatch.exec(html)?.[0]).toContain(`data-work-item-id="${item.id}"`);
    }
  });

  it('serves the full machine population and reconciles the default outline and capped recent work (POC-REQ-042)', async () => {
    const instant = '2026-08-01T00:00:00Z';
    const statuses = ['open', 'in_progress', 'blocked', 'deferred', 'pinned', 'hooked'];
    const rows = [
      ...Array.from({ length: 201 }, (_, i) => fixtureWorkItemRow(`bu-current-${String(i).padStart(3, '0')}`, statuses[i % 6]!, instant, instant, null)),
      ...Array.from({ length: 51 }, (_, i) => fixtureWorkItemRow(`bu-closed-${String(i).padStart(3, '0')}`, 'closed', instant, instant, instant)),
    ];
    const model = buildFixtureModel(cleanups, { workItemRows: rows });
    const html = renderTrajectoryPage(model);
    const machineRoute = pocRoutes(() => model).find((route) => route.path === '/api/poc')!;
    const response = await machineRoute.handle({ request: { method: 'GET', path: '/api/poc', query: new URLSearchParams(), headers: {} } });
    expect(response.status).toBe(200);
    const served = JSON.parse(response.body) as PocModel;
    if (served.workItems.kind !== 'observed' || served.trajectory.kind !== 'observed') throw new Error('unreachable');
    expect(served.workItems.items.map((item) => item.id)).toEqual(rows.map((row) => row.id));
    expect(served.workItems.items).toHaveLength(252);
    expect(served.trajectory).toMatchObject({ totalCount: 252, renderedCount: 201, excludedCount: 51, grouping: { positions: 201 } });
    const cardIds = [...html.matchAll(/data-work-item-id="([^"]+)"/g)].map((match) => match[1]);
    const expected = rows.slice(0, 201).map((row) => row.id);
    expect(cardIds).toEqual(expected);
    expect(served.trajectory.rendered.map((item) => item.id)).toEqual(expected);
    expect(html).toContain('Rendering 201 of 252 observed work items (page 1 of 1 of the 201 observed items with a status other than closed, grouped by parent: 201 positions');
    expect(html).toContain('data-parity-field="trajectory-excluded-count">51</span> items are outside this selection');

    const recent = trajectoryView(model, 'selection=recent');
    const recentIds = [...recent.matchAll(/data-work-item-id="([^"]+)"/g)].map((match) => match[1]).sort();
    expect(recentIds).toEqual([...rows.slice(0, 200), ...rows.slice(201, 251)].map((row) => row.id).sort());
    expect(recent).toContain('Rendering 250 of 252 observed work items (up to 200 most recently updated non-closed items, plus up to 50 most recently closed items; missing, invalid or timezone-less times last, timestamp ties and card order by ascending item id)');
    expect(recent).toContain('data-parity-field="trajectory-excluded-count">2</span> items are outside this selection');
  });

  // POC-REQ-063 (syzygy-t3jk.23): a card shows its title when the title
  // policy admits it, escaped; a withheld title is a mark naming its reason
  // that refers to the board's one disclosure, and the board states the
  // policy and counts once. Literals typed here.
  it('shows each admitted title on its card and states the title policy once (POC-REQ-063)', async () => {
    const model = buildFixtureModel(cleanups);
    const html = renderTrajectoryPage(model);
    if (model.trajectory.kind !== 'observed') throw new Error('unreachable');
    const ids = model.trajectory.rendered.map((item) => item.id);
    expect(ids).toEqual(['bu-blocked1', 'bu-open1', 'bu-progress1']);
    for (const id of ids) {
      const card = cardBody(html, id);
      expect(card).toContain(`<a class="wi-title" href="#workitem-${id}" data-parity-field="work-item-id">${id}</a>`);
      expect(card).toContain(`<bdi class="wi-name" data-parity-field="work-item-title">fixture item ${id}</bdi>`);
      expect(card.split('data-parity-field="work-item-title"').length - 1, id).toBe(1);
    }
    const notice = /<p class="titles-notice notice" id="n-titles" data-parity-field="work-item-titles">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? '';
    expect(notice.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).toBe(
      'Titles: shown for 5 of 5 observed work items, each screened by the title policy work-item-title 1.0.0 (its secret detectors and its scan for markup and scripts).',
    );
    expect(html).not.toContain('data-unknown-disclosure="region:work-item-titles"');
    expect(model.unknownSubjects.some((subject) => subject.id === 'region:work-item-titles')).toBe(false);
    const served = await servedAnswer(model);
    if (served.workItems.kind !== 'observed') throw new Error('unreachable');
    expect(served.workItems.items.map((item) => [item.id, item.title]).sort(([a], [b]) => String(a).localeCompare(String(b)))).toEqual([
      ['bu-blocked1', { text: 'fixture item bu-blocked1' }],
      ['bu-closed-old', { text: 'fixture item bu-closed-old' }],
      ['bu-closed-recent', { text: 'fixture item bu-closed-recent' }],
      ['bu-open1', { text: 'fixture item bu-open1' }],
      ['bu-progress1', { text: 'fixture item bu-progress1' }],
    ]);
  });

  it('withholds a screened-out title on both channels, escapes an admitted one, and routes the withheld count once (POC-REQ-063)', async () => {
    const at = '2026-08-01T00:00:00Z';
    const rows = [
      { ...fixtureWorkItemRow('bu-a1', 'open', at, at, null), title: 'Tom & Jerry say "hi" it\'s fine' },
      { ...fixtureWorkItemRow('bu-a2', 'open', at, at, null), title: 'Set password: qz5hunter2qz5' },
      { ...fixtureWorkItemRow('bu-a3', 'open', at, at, null), title: 'Fix <script>qz6x</script>' },
      { ...fixtureWorkItemRow('bu-a4', 'open', at, at, null), title: null },
    ];
    const model = buildFixtureModel(cleanups, { workItemRows: rows });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    const body = JSON.stringify(served);
    for (const text of ['qz5hunter2qz5', 'qz6x', 'password:']) {
      expect(html).not.toContain(text);
      expect(body).not.toContain(text);
    }
    expect(cardBody(html, 'bu-a1')).toContain('<bdi class="wi-name" data-parity-field="work-item-title">Tom &amp; Jerry say &quot;hi&quot; it&#39;s fine</bdi>');
    const mark = (reason: string) => `<span class="epistemic epistemic-unknown" data-parity-field="work-item-title" data-unknown-ref="region:work-item-titles" data-unknown-reason="excluded-content">Title: withheld (${reason}) <a class="mark-ref" href="#n-titles" aria-describedby="n-titles">reason and route</a></span>`;
    expect(cardBody(html, 'bu-a2')).toContain(mark('secret-matched'));
    expect(cardBody(html, 'bu-a3')).toContain(mark('active-content'));
    expect(cardBody(html, 'bu-a4')).toContain(mark('unclassifiable'));
    const route = 'Route: <span data-unknown-route="excluded-content" data-route-actor="owner" data-route-verb="decide" data-route-target="policy">Policy change by the owner, or accept the exclusion</span>.';
    expect(html.split(route).length - 1).toBe(1);
    const notice = /<p class="titles-notice notice" id="n-titles" data-parity-field="work-item-titles" data-unknown-disclosure="region:work-item-titles" data-unknown-reason="excluded-content">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? '';
    expect(notice.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()).toBe(
      'Titles: shown for 1 of 4 observed work items, screened by the title policy work-item-title 1.0.0; Unknown for 3. 3 of 4 work-item titles are withheld under the work-item-title policy 1.0.0 (1 secret-matched, 1 active-content, 1 unclassifiable): a title that matches a secret detector, carries active content the scan finds or cannot be screened is never served, and its item is named by its identifier. Reason: excluded-content. Route: Policy change by the owner, or accept the exclusion.',
    );
    if (served.workItems.kind !== 'observed') throw new Error('unreachable');
    expect(served.workItems.items.map((item) => item.title)).toEqual([
      { text: 'Tom & Jerry say "hi" it\'s fine' },
      { withheld: 'secret-matched', redactionClass: 'excluded-artifact', digest: '1576ee2d4319dfec7a0f0e4f70e853b614c98adaf66a809bf982be892603ba7a' },
      { withheld: 'active-content', redactionClass: 'excluded-artifact', digest: 'a5e1254256353bed59d20ae465f60420abef8288e26896c2f2141c665e53109a' },
      { withheld: 'unclassifiable', redactionClass: 'unclassifiable-excluded', digest: null },
    ]);
    expect(served.unknownSubjects.find((subject) => subject.id === 'region:work-item-titles')?.epistemic.closedReason).toBe('excluded-content');
  });

  // POC-REQ-063: the largest title page. A full page of cards whose titles
  // are the longest admitted (500 code units) and escape to the most bytes
  // (each `"` becomes `&quot;`) stays under 60% of the human ceiling
  // (1,190,306 of 2,097,152 bytes when written, 57%; 500 `"` escape to 3,000
  // bytes, the most any admitted title can); a typical title adds
  // a fraction of that.
  it('keeps a full page of longest, most-escaped titles under 60% of the human response ceiling (POC-REQ-063)', () => {
    const at = '2026-08-01T00:00:00Z';
    const title = '"'.repeat(500);
    const rows = Array.from({ length: 260 }, (_, i) => ({ ...fixtureWorkItemRow(`bu-long-${String(i).padStart(3, '0')}`, 'open', at, at, null), title }));
    const model = buildFixtureModel(cleanups, { workItemRows: rows });
    if (model.workItems.kind !== 'observed') throw new Error('unreachable');
    expect(model.workItems.titles.admitted).toBe(260);
    const html = renderTrajectoryPage(model);
    const bytes = Buffer.byteLength(html, 'utf8');
    console.info(`POC-REQ-063 largest title page: ${bytes} bytes of ${PWB_RESOURCE_LIMITS.maxHumanResponseBytes}`);
    expect(html.split('&quot;'.repeat(500)).length - 1).toBe(250);
    expect(bytes).toBeLessThan(PWB_RESOURCE_LIMITS.maxHumanResponseBytes * 0.6);
  });

  it('never renders closure/activity as verification satisfaction (POC-REQ-043)', () => {
    const model = buildFixtureModel(cleanups);
    const html = trajectoryView(model, 'status=closed');
    const closedCard = cardBody(html, 'bu-closed-recent');
    expect(closedCard).toContain('data-parity-field="work-item-status">closed<');
    expect(closedCard).toContain('data-parity-field="work-item-verification"');
    expect(closedCard).toContain('Verification: Unknown');
    expect(closedCard).not.toMatch(/verified|satisfied/i);
  });

  it('renders the Unknown state distinctly from observed empty and refuses intrinsically invalid Recent pages', async () => {
    const { repoRoot, revision } = fixtureRepoWithGit(cleanups);
    const unknownModel = buildPocModel({
      seeds: BUTLERS_POC_SEEDS,
      repoRoot,
      repositoryRevision: revision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@unreachable', asOf: '2026-08-30T12:00:00Z' },
      runWorkItemQuery: () => {
        throw new Error('connection refused');
      },
    });
    expect(unknownModel.trajectory.kind).toBe('unknown');
    const unknownHtml = renderTrajectoryPage(unknownModel);
    expect(unknownHtml).toContain('data-unknown-disclosure="region:work-items"');
    expect(unknownHtml).not.toContain('class="outline"');
    for (const [path, host] of [[TRAJECTORY_HUMAN_PATH, '127.0.0.1:7478'], [TRAJECTORY_TAILNET_PATH, 'tzeusy.parrot-hen.ts.net']] as const) {
      const route = pocRoutes(() => unknownModel).find((candidate) => candidate.path === path && candidate.method === 'GET')!;
      for (const query of ['selection=recent&page=1', 'page=2']) {
        const response = await route.handle({ request: { method: 'GET', path, query: new URLSearchParams(query), headers: { host } } });
        expect(response.status, query).toBe(200);
        expect(response.body, query).toContain('data-unknown-disclosure="region:work-items"');
      }
      const refused = await route.handle({ request: { method: 'GET', path, query: new URLSearchParams('selection=recent&page=2'), headers: { host } } });
      expect(refused.status).toBe(400);
      expect(JSON.parse(refused.body)).toEqual({ refused: 'trajectory-view-parameter', parameter: 'page', reason: 'page-past-end', allowed: ['1 to 1'] });
    }

    const emptyObservedModel = buildPocModel({
      seeds: BUTLERS_POC_SEEDS,
      repoRoot,
      repositoryRevision: revision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@empty', asOf: '2026-08-30T12:00:00Z' },
      runWorkItemQuery: fixtureWorkItemQuery([]),
    });
    expect(emptyObservedModel.trajectory.kind).toBe('observed');
    const emptyHtml = renderTrajectoryPage(emptyObservedModel);
    expect(emptyHtml).toContain('class="outline"');
    expect(emptyHtml).toContain('No matching work items.');
    expect(emptyHtml).not.toContain('data-unknown-disclosure="region:work-items"');
    expect(emptyHtml).not.toBe(unknownHtml);

    // C3-4: the board's <section> columns are not listitems, so the
    // wrapper must not claim role="list" (invalid required-owned-elements
    // ARIA); role="group" keeps the accessible name valid.
    const emptyStatusBoard = trajectoryView(emptyObservedModel, 'page=1');
    expect(emptyStatusBoard).toContain('class="board" role="group"');
    expect(emptyStatusBoard).not.toContain('role="list"');
  });

  it('renders the observed worker-change lifecycle state on the matching card, never as verified (AC3/AC4)', () => {
    const { repoRoot, revision } = fixtureRepoWithGit(cleanups);
    writeWorkerChangeSeam(repoRoot, 'x = 1\n');
    git(repoRoot, ['add', '-A']);
    git(repoRoot, ['commit', '-qm', 'fix(whatsapp): normalize single-event sender [bu-worker-change-1]']);
    const changedRevision = git(repoRoot, ['rev-parse', 'HEAD']);
    git(repoRoot, ['update-ref', 'refs/remotes/origin/main', changedRevision]);
    git(repoRoot, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main']);

    const materializationRecord = {
      beadId: 'bu-worker-change-1',
      externalRef: 'syzygy-poc:work:whatsapp-single-event-normalization',
      targetRepoRoot: repoRoot,
      createdAt: '2026-08-30T00:00:00Z',
      doltRevisionAtCreation: 'dolt-rev-1',
      attribution: 'test-actor',
    } as const;
    const rows = [
      {
        revision: FIXTURE_DOLT_REVISION,
        id: 'bu-worker-change-1',
        title: 'Materialized work item',
        status: 'in_progress',
        issue_type: 'task',
        priority: 2,
        created_at: '2026-08-30T00:00:00Z',
        updated_at: '2026-08-30T00:00:00Z',
        closed_at: null,
      },
    ];

    const model = buildPocModel({
      seeds: BUTLERS_POC_SEEDS,
      repoRoot,
      repositoryRevision: changedRevision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@worker-change', asOf: '2026-08-30T12:00:00Z' },
      materializationRecord,
      runWorkItemQuery: fixtureWorkItemQuery(rows),
    });
    expect(model.workerChange.kind).toBe('observed');
    if (model.workerChange.kind !== 'observed') throw new Error('unreachable');
    expect(model.workerChange.state).toBe('changed-or-merged');

    // T3 (POC-REQ-044): the merged materialized item is the reconciliation
    // chain's one member; the Unknown-provenance count is unchanged from the
    // same rows with nothing materialized.
    const unmaterialized = buildPocModel({
      seeds: BUTLERS_POC_SEEDS,
      repoRoot,
      repositoryRevision: changedRevision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@worker-change', asOf: '2026-08-30T12:00:00Z' },
      runWorkItemQuery: fixtureWorkItemQuery(rows),
    });
    const intentOf = (m: PocModel) => m.trajectory.answers.find((answer) => answer.id === 'intent');
    expect(intentOf(model)).toMatchObject({ unknownProvenance: { count: 1, served: 1 }, reconciliationChain: { members: 1, materialized: 1 } });
    expect(intentOf(unmaterialized)).toMatchObject({ unknownProvenance: { count: 1, served: 1 }, reconciliationChain: { members: 0, materialized: 0 } });
    expect(/data-parity-field="answer-intent-chain-members">(\d+)</.exec(renderTrajectoryPage(model))?.[1]).toBe('1');
    expect(/data-parity-field="answer-intent-unknown-provenance">(\d+)</.exec(renderTrajectoryPage(model))?.[1]).toBe('1');

    const html = renderTrajectoryPage(model);
    const card = cardBody(html, 'bu-worker-change-1');
    expect(card).toContain('data-parity-field="worker-change-state"');
    expect(card).toContain('External worker: Commit on the default branch');

    // T1 (review R-T1-CLOSURE-WORDING-1 finding 1): each observed state's
    // label, rendered on the same card, says what git showed and passes the
    // closure-wording sweep with its worker-label arm non-empty.
    const observed = model.workerChange;
    for (const [state, label] of [
      ['planned', 'No commit observed'],
      ['active', 'Commit observed, not on the default branch'],
      ['changed-or-merged', 'Commit on the default branch'],
    ] as const) {
      const variant = { ...model, workerChange: { ...observed, state } } as PocModel;
      const variantHtml = renderTrajectoryPage(variant);
      expect(cardBody(variantHtml, 'bu-worker-change-1')).toContain(`<span class="worker-change-label">External worker: ${label}</span>`);
      const labels = [...variantHtml.matchAll(/<span class="worker-change-label">([\s\S]*?)<\/span>/g)];
      expect(labels).toHaveLength(1);
      expect(closureWordingPopulation(variantHtml, variant).filter((text) => CLOSURE_AS_COMPLETION.test(text))).toEqual([]);
    }
    expect(card).toContain('data-parity-field="worker-change-verification"');
    expect(card).toContain('Verification: Not verified');
    expect(card).not.toContain('Verification: Verified');
  });

  it.each(['REQ-alternate-governing-intent-007', 'REQ-alternate-governing-intent-008'] as const)(
    'renders a matching operator-reported run as report-fact and an unmarked record as Not verified, never Verified, for governing intent %s (AC3/AC4, syzygy-0r9, syzygy-4mbu)',
    (workerChangeIntentId) => {
    const { repoRoot, revision } = fixtureRepoWithGit(cleanups);
    writeWorkerChangeSeam(repoRoot, 'x = 1\n');
    git(repoRoot, ['add', '-A']);
    git(repoRoot, ['commit', '-qm', 'fix(whatsapp): normalize single-event sender [bu-verified-1]']);
    const changedRevision = git(repoRoot, ['rev-parse', 'HEAD']);
    const changedCommitAuthoredAt = git(repoRoot, ['log', '-1', '--format=%aI', changedRevision]);
    git(repoRoot, ['update-ref', 'refs/remotes/origin/main', changedRevision]);
    git(repoRoot, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main']);

    const materializationRecord = {
      beadId: 'bu-verified-1',
      externalRef: 'syzygy-poc:work:whatsapp-single-event-normalization',
      targetRepoRoot: repoRoot,
      createdAt: '2026-08-30T00:00:00Z',
      doltRevisionAtCreation: 'dolt-rev-1',
      attribution: 'test-actor',
    } as const;
    const rows = [
      {
        revision: FIXTURE_DOLT_REVISION,
        id: 'bu-verified-1',
        title: 'Materialized work item',
        status: 'in_progress',
        issue_type: 'task',
        priority: 2,
        created_at: '2026-08-30T00:00:00Z',
        updated_at: '2026-08-30T00:00:00Z',
        closed_at: null,
      },
    ];
    const capturedAt = new Date(Date.parse(changedCommitAuthoredAt) + 60 * 60 * 1000).toISOString();
    const evaluationAsOf = new Date(Date.parse(capturedAt) + 60 * 60 * 1000).toISOString();
    const alternateSeeds = {
      ...BUTLERS_POC_SEEDS,
      project: { ...BUTLERS_POC_SEEDS.project, displayName: 'Alternate project' },
      workerChangeIntentId,
    } as const;

    const passing = {
      command: ['python3', '-m', 'pytest', 'tests/connectors/test_whatsapp_user_client.py', '-q'],
      exitCode: 0,
      repositoryCommit: changedRevision,
      scope: 'tests/connectors/test_whatsapp_user_client.py',
      digest: 'sha256:' + '2'.repeat(64),
      summary: '4 passed, 0 failed, 0 errored, 0 skipped in 0.5s',
    };
    const reported: TestArtifactRecord = { ...passing, provenance: 'operator-reported', ingestedAt: capturedAt };
    const build = (seeds: typeof BUTLERS_POC_SEEDS, testArtifactRecord: TestArtifactRecord = reported) => buildPocModel({
      seeds,
      repoRoot,
      repositoryRevision: changedRevision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@verified', asOf: evaluationAsOf },
      materializationRecord,
      runWorkItemQuery: fixtureWorkItemQuery(rows),
      testArtifactRecord,
    });
    // Round-2 note 2: a passing, binding record with no provenance (the
    // retired spawning capture's shape, or a hand-written file) fails closed.
    const unmarkedModel = build(alternateSeeds, { ...passing, capturedAt });
    expect(unmarkedModel.testArtifactVerification).toEqual({ kind: 'unknown', reason: UNMARKED_RECORD_REASON });
    const unmarkedCard = cardBody(renderTrajectoryPage(unmarkedModel), 'bu-verified-1');
    expect(unmarkedCard).toContain('Verification: Not verified.');
    expect(unmarkedCard).not.toContain('Verification: Verified');
    expect(unmarkedCard).not.toContain('4 passed, 0 failed, 0 errored, 0 skipped in 0.5s');
    expect(unmarkedModel.unknownSubjects.find((subject) => subject.id === workerChangeVerificationId('bu-verified-1'))?.epistemic.label).toBe('Unknown');

    // Built, not spread: the verification Unknown and its route are model
    // facts under the disclosure's id (M4 slice 1).
    const missingIdentityModel = build({ ...alternateSeeds, workerChangeIntentId: '' });
    expect(missingIdentityModel.governingIntentId).toBeNull();
    const missingIdentityHtml = renderTrajectoryPage(missingIdentityModel);
    const missingIdentityCard = cardBody(missingIdentityHtml, 'bu-verified-1');
    expect(missingIdentityCard).toContain('Verification: Unknown — governing intent identity unavailable');
    expect(missingIdentityCard).not.toContain('Verification: Verified');
    expect(missingIdentityCard).not.toContain(BUTLERS_POC_SEEDS.workerChangeIntentId);

    // Round-1 finding 1: the same passing run, reported by the operator,
    // caps at report-fact (RFC5-19). It renders with the declared Unknown
    // encoding and its disclosure, never Observed and never "Verified".
    const reportedModel = build(alternateSeeds);
    expect(reportedModel.testArtifactVerification.kind).toBe('reported');
    const reportedSubject = reportedModel.unknownSubjects.find((subject) => subject.id === workerChangeVerificationId('bu-verified-1'));
    expect(reportedSubject?.epistemic.label).toBe('Unknown');
    // Round-2 note 4: present but not believed, because the run that would
    // count (one Syzygy launches under a profile) does not launch (RFC5-18).
    expect(reportedSubject?.epistemic.closedReason).toBe('execution-blocked');
    const reportedCard = cardBody(renderTrajectoryPage(reportedModel), 'bu-verified-1');
    const badge = /<span class="epistemic [^"]*" data-parity-field="worker-change-verification"[^>]*>/.exec(reportedCard)?.[0] ?? '';
    expect(badge).toContain('class="epistemic epistemic-unknown"');
    // #383 round 3, note 4: report-fact is a tier of Observed (RFC2-25), so
    // the Unknown element never carries it as its own tier.
    expect(badge).not.toContain('data-evidence-tier');
    expect(reportedCard).not.toContain('data-evidence-tier');
    expect(reportedCard).toContain('Verification: Not verified by Syzygy — operator-reported (report-fact): 4 passed, 0 failed, 0 errored, 0 skipped in 0.5s.');
    expect(reportedCard).toContain('That the tests ran, at this commit, on a clean working tree, with exit status 0, is the operator&#39;s report');
    expect(reportedCard).not.toContain('Verification: Verified');
    expect(reportedCard).not.toContain('epistemic-observed" data-parity-field="worker-change-verification"');

    // With 250 earlier identifiers the worker-change bead falls beyond the
    // first outline page. A status-filtered page that
    // holds it renders its card, badge and disclosure route, on both paths.
    const crowded = [...rows, ...Array.from({ length: 250 }, (_, i) => ({
      ...rows[0]!, id: `bu-newer-${String(i).padStart(3, '0')}`, status: 'open', updated_at: '2026-08-31T00:00:00Z',
    }))];
    const crowdedModel = buildPocModel({
      seeds: alternateSeeds, repoRoot, repositoryRevision: changedRevision, observerRevision: revision,
      evaluation: { snapshot: 'butlers@verified', asOf: evaluationAsOf }, materializationRecord,
      runWorkItemQuery: fixtureWorkItemQuery(crowded),
      testArtifactRecord: reported,
    });
    if (crowdedModel.trajectory.kind !== 'observed') throw new Error('unreachable');
    expect(crowdedModel.trajectory.rendered.some((item) => item.id === 'bu-verified-1')).toBe(false);
    for (const prefix of ['', '/butlers-syzygy']) {
      const html = renderTrajectoryRoute(crowdedModel, prefix, undefined, new URLSearchParams('status=in_progress&page=1'));
      if (typeof html !== 'string') throw new Error('refused');
      const card = cardBody(html, 'bu-verified-1');
      expect(card).toContain('Verification: Not verified by Syzygy — operator-reported (report-fact)');
      expect(card).toContain(`data-unknown-disclosure="${workerChangeVerificationId('bu-verified-1')}" data-unknown-reason="execution-blocked"`);
      expect(card).toContain('data-unknown-route="');
    }
    },
  );

  it('calls out and highlights the demonstrated item, and separates Bead status from worker-change state (PRF-2, PRF-3)', () => {
    const { repoRoot, revision } = fixtureRepoWithGit(cleanups);
    writeWorkerChangeSeam(repoRoot, 'x = 1\n');
    git(repoRoot, ['add', '-A']);
    git(repoRoot, ['commit', '-qm', 'fix(whatsapp): normalize single-event sender [bu-demo-1]']);
    const changedRevision = git(repoRoot, ['rev-parse', 'HEAD']);
    git(repoRoot, ['update-ref', 'refs/remotes/origin/main', changedRevision]);
    git(repoRoot, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main']);

    const rows = [
      {
        revision: FIXTURE_DOLT_REVISION,
        id: 'bu-demo-1',
        title: 'Materialized work item',
        status: 'in_progress',
        issue_type: 'task',
        priority: 2,
        created_at: '2026-08-30T00:00:00Z',
        updated_at: '2026-08-30T00:00:00Z',
        closed_at: null,
      },
      {
        revision: FIXTURE_DOLT_REVISION,
        id: 'bu-unrelated-1',
        title: 'Unrelated backlog item',
        status: 'open',
        issue_type: 'task',
        priority: 3,
        created_at: '2026-08-30T00:00:00Z',
        updated_at: '2026-08-30T00:00:00Z',
        closed_at: null,
      },
    ];
    const model = buildPocModel({
      seeds: BUTLERS_POC_SEEDS,
      repoRoot,
      repositoryRevision: changedRevision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@demo', asOf: '2026-08-30T12:00:00Z' },
      materializationRecord: {
        beadId: 'bu-demo-1',
        externalRef: 'syzygy-poc:work:whatsapp-single-event-normalization',
        targetRepoRoot: repoRoot,
        createdAt: '2026-08-30T00:00:00Z',
        doltRevisionAtCreation: 'dolt-rev-1',
        attribution: 'test-actor',
        origin: 'created',
      },
      runWorkItemQuery: fixtureWorkItemQuery(rows),
    });
    const html = renderTrajectoryPage(model);

    // PRF-3: intro line names and links the demonstrated item; only its
    // card is highlighted and badged
    expect(html).toContain('The demonstrated item is <a href="#workitem-bu-demo-1">');
    const demoCard = cardBody(html, 'bu-demo-1');
    const unrelatedCard = cardBody(html, 'bu-unrelated-1');
    expect(demoCard).toContain('Demonstrated item');
    expect(html).toMatch(/wi-card wi-card-demonstrated" id="workitem-bu-demo-1"/);
    expect(unrelatedCard).not.toContain('Demonstrated item');
    expect(html).not.toMatch(/wi-card-demonstrated" id="workitem-bu-unrelated-1"/);

    // PRF-2: the dual-badge card states the two fields are independent
    expect(demoCard).toContain('Independent of the Bead status above');
    expect(unrelatedCard).not.toContain('Independent of the Bead status above');

    // N-2: the demonstrated id comes from the typed model field
    expect(model.materializedBeadId).toBe('bu-demo-1');

    // N-3: the external-worker label carries its own class, visually
    // distinct from the Bead-status field
    expect(demoCard).toContain('class="worker-change-label">External worker:');
    expect(demoCard).not.toContain('class="wi-status">External worker:');

    // no demonstrated item: neither callout variant renders
    const noneModel = buildPocModel({
      seeds: BUTLERS_POC_SEEDS,
      repoRoot,
      repositoryRevision: changedRevision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@demo-none', asOf: '2026-08-30T12:00:00Z' },
      runWorkItemQuery: fixtureWorkItemQuery(rows),
    });
    const noneHtml = renderTrajectoryPage(noneModel);
    expect(noneHtml).not.toContain('class="demo-callout');
    expect(noneHtml).not.toContain('Demonstrated item');
  });

  it.each(['closed', 'open'] as const)('discloses a demonstrated %s item excluded from the first outline page (N-1)', (status) => {
    const { repoRoot, revision } = fixtureRepoWithGit(cleanups);
    const old = '2026-01-01T00:00:00Z';
    const newer = '2026-08-01T00:00:00Z';
    const rows = [
      fixtureWorkItemRow('bu-z-excluded-demo', status, old, old, status === 'closed' ? old : null),
      ...Array.from({ length: status === 'closed' ? 50 : 250 }, (_, i) =>
        fixtureWorkItemRow(`bu-newer-${String(i).padStart(3, '0')}`, status, newer, newer, status === 'closed' ? newer : null)),
    ];
    const model = buildPocModel({
      seeds: BUTLERS_POC_SEEDS,
      repoRoot,
      repositoryRevision: revision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@excluded', asOf: '2026-08-30T12:00:00Z' },
      materializationRecord: {
        beadId: 'bu-z-excluded-demo',
        externalRef: 'syzygy-poc:work:whatsapp-single-event-normalization',
        targetRepoRoot: repoRoot,
        createdAt: old,
        doltRevisionAtCreation: 'dolt-rev-1',
        attribution: 'test-actor',
        origin: 'created',
      },
      runWorkItemQuery: fixtureWorkItemQuery(rows),
    });
    expect(model.materializedBeadId).toBe('bu-z-excluded-demo');
    if (model.trajectory.kind !== 'observed') throw new Error('unreachable');
    expect(model.trajectory.rendered.some((item) => item.id === 'bu-z-excluded-demo')).toBe(false);
    const html = renderTrajectoryPage(model);
    expect(html).toContain(
      'The demonstrated item <code>bu-z-excluded-demo</code> was materialized by this POC but falls outside the current board selection',
    );
    expect(html).not.toContain('data-work-item-id="bu-z-excluded-demo"');
    expect(html).not.toContain('The demonstrated item is <a');
  });

  describe('footer: composite evaluation identity and substrate revision (N4)', () => {
    it('prints the same composite evaluation identity Polaris renders, plus what this surface\'s revision is a revision of', () => {
      const model = buildFixtureModel(cleanups);
      if (model.trajectory.kind !== 'observed') throw new Error('unreachable');
      const html = renderTrajectoryPage(model);

      // The identity is Polaris's own line — model.evaluation.snapshot / asOf
      // — never a value this renderer computes independently.
      expect(html).toContain(`Evaluation <code>${model.evaluation.snapshot}</code>`);
      expect(html).toContain(`as of <code>${model.evaluation.asOf}</code>`);
      expect(html).toContain(
        `<code data-parity-field="surface-substrate-revision">${model.trajectory.doltRevision}</code>`,
      );
      expect(html).toContain('is a revision of the observed Beads work-item database (Dolt)');
      // No skew in the default fixture (workItems.capturedAt === evaluation.asOf).
      expect(html).not.toContain('data-parity-field="evaluation-skew"');
    });

    it('renders an explicit Skew line when the work-item capture instant answers at a different evaluation (mutation check)', () => {
      const model = buildFixtureModel(cleanups);
      if (model.workItems.kind !== 'observed') throw new Error('unreachable');
      const skewed = {
        ...model,
        workItems: { ...model.workItems, capturedAt: '2020-01-01T00:00:00Z' },
      };
      const html = renderTrajectoryPage(skewed);
      expect(html).toContain('<strong data-parity-field="evaluation-skew">Skew</strong>');
      expect(html).toContain('this surface&#39;s work-item capture instant');
      expect(html).toContain('<code>2020-01-01T00:00:00Z</code>');
      expect(html).toContain(`not <code>${model.evaluation.asOf}</code>`);
    });

    it('names the substrate Unknown, never a fabricated revision, when trajectory is unobserved', () => {
      const { repoRoot, revision } = fixtureRepoWithGit(cleanups);
      const model = buildPocModel({
        seeds: BUTLERS_POC_SEEDS,
        repoRoot,
        repositoryRevision: revision,
        observerRevision: revision,
        evaluation: { snapshot: 'butlers@unreachable', asOf: '2026-08-30T12:00:00Z' },
        runWorkItemQuery: () => {
          throw new Error('connection refused');
        },
      });
      const html = renderTrajectoryPage(model);
      expect(html).toContain('Unknown — this surface has no observed substrate revision to name.');
      expect(html).not.toContain('data-parity-field="surface-substrate-revision"');
    });
  });

  it('never produces an observed item count on the Unknown projection, over every seed and work-item read (syzygy-j67q)', () => {
    const { repoRoot, revision } = fixtureRepoWithGit(cleanups);
    const reads: Record<string, (root: string, sql: string) => string> = {
      throws: () => {
        throw new Error('refused');
      },
      junk: () => 'not json',
      empty: fixtureWorkItemQuery([]),
      rows: fixtureWorkItemQuery([fixtureWorkItemRow('bu-open1', 'open', '2026-08-01T00:00:00Z', '2026-08-02T00:00:00Z', null)]),
    };
    const seedSets = { butlers: BUTLERS_POC_SEEDS, badPrefix: { ...BUTLERS_POC_SEEDS, beadPrefix: 'Bad Prefix!' } };
    const kinds = new Set<string>();
    for (const seeds of Object.values(seedSets)) {
      for (const run of Object.values(reads)) {
        const model = buildPocModel({
          seeds,
          repoRoot,
          repositoryRevision: revision,
          observerRevision: revision,
          evaluation: { snapshot: 'butlers@matrix', asOf: '2026-08-30T12:00:00Z' },
          runWorkItemQuery: run,
        });
        kinds.add(model.trajectory.kind);
        if (model.trajectory.kind === 'unknown') {
          expect(Object.keys(model.trajectory).sort()).toEqual(['answers', 'kind', 'reason']);
          // POC-REQ-044: all five answers still render, each Unknown under
          // the work-items disclosure, and none carries a count.
          expect(model.trajectory.answers).toEqual(['remains', 'running', 'changed', 'cost', 'intent'].map((id) => ({ id, state: 'unknown', disclosure: 'region:work-items' })));
          expect(renderTrajectoryPage(model).match(/data-parity-field="trajectory-answer" data-answer-id="[a-z]+"/g)).toHaveLength(5);
          expect(renderTrajectoryPage(model)).toContain(
            'Independently observed work-item denominator: Unknown (work items were not independently observed).',
          );
        } else {
          expect(Object.keys(model.trajectory)).not.toContain('observedItemCount');
        }
      }
    }
    expect([...kinds].sort()).toEqual(['observed', 'unknown']);
  });
});

// T1 (syzygy-t3jk.14; RFC8-2(b), RFC8-15, RFC8-30; POC-REQ-043 wording limb):
// no heading, count label, worker-row label or notice on the page, and no
// column value on the machine answer, presents tracker closure as completion
// or a tracker claim as observed activity.
//
// Population (stated, and printed): the page h1 and lede; the text of every
// h2 and every aria-label inside the board or outline; every `.worker-change-label`; every
// `.notice` in the Trajectory body; and, on the machine answer, every
// `trajectory.rendered[].column` and every STATUS_TO_COLUMN value. The card's
// own `work-item-status` text and `workerChange.state` are outside the
// population by rule: they are the tracker's and the observer's identifiers.
// Predicate: case-folded, word-bounded, exactly this regex.
const CLOSURE_AS_COMPLETION = /\b(?:done|complete|completed|finished|resolved|satisfied|in[ _-]progress|active)\b/i;

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function closureWordingPopulation(html: string, served: PocModel): string[] {
  const texts: string[] = [];
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html);
  if (h1?.[1] === undefined) throw new Error('page h1 missing');
  texts.push(stripTags(h1[1]));
  const lede = /<p class="lede"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  if (lede?.[1] === undefined) throw new Error('page lede missing');
  texts.push(stripTags(lede[1]));
  const boardStart = html.search(/<(?:div class="board"|section class="outline")/);
  if (boardStart < 0) throw new Error('board or outline missing');
  const board = html.slice(boardStart, html.indexOf('</main>', boardStart));
  for (const m of board.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)) texts.push(stripTags(m[1]!));
  for (const m of board.matchAll(/aria-label="([^"]*)"/g)) texts.push(m[1]!);
  for (const m of html.matchAll(/<span class="worker-change-label">([\s\S]*?)<\/span>/g)) texts.push(stripTags(m[1]!));
  for (const m of html.matchAll(/<p class="[^"]*\bnotice\b[^"]*"[^>]*>([\s\S]*?)<\/p>/g)) texts.push(stripTags(m[1]!));
  if (served.trajectory.kind !== 'observed') throw new Error('unreachable');
  for (const item of served.trajectory.rendered) texts.push(item.column);
  texts.push(...Object.values(STATUS_TO_COLUMN));
  return texts;
}

async function servedAnswer(model: PocModel): Promise<PocModel> {
  const machineRoute = pocRoutes(() => model).find((route) => route.path === '/api/poc')!;
  const response = await machineRoute.handle({ request: { method: 'GET', path: '/api/poc', query: new URLSearchParams(), headers: {} } });
  expect(response.status).toBe(200);
  return JSON.parse(response.body) as PocModel;
}

function closureRows() {
  const instant = '2026-08-01T00:00:00Z';
  const statuses = ['open', 'in_progress', 'blocked', 'deferred', 'pinned', 'hooked'];
  return [
    ...Array.from({ length: 201 }, (_, i) => fixtureWorkItemRow(`bu-current-${String(i).padStart(3, '0')}`, statuses[i % 6]!, instant, instant, null)),
    ...Array.from({ length: 51 }, (_, i) => fixtureWorkItemRow(`bu-closed-${String(i).padStart(3, '0')}`, 'closed', instant, instant, instant)),
  ];
}

describe('Trajectory closure wording (T1)', () => {
  it.each([
    ['default fixture', undefined],
    ['252-row fixture', 'rows'],
  ] as const)('finds no completion word over the stated population on the %s', async (_name, which) => {
    const model = buildFixtureModel(cleanups, which === 'rows' ? { workItemRows: closureRows() } : undefined);
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    const population = closureWordingPopulation(html, served);
    console.info(`T1 closure-wording sweep (${_name}): population ${population.length} texts`);
    expect(population.length).toBeGreaterThan(Object.keys(STATUS_TO_COLUMN).length);
    expect(population.filter((text) => CLOSURE_AS_COMPLETION.test(text))).toEqual([]);

    // Rule 6: 'Done' restored on the page, and on the answer, each fails.
    const mutatedPage = html.replace('Work items grouped by parent</h2>', 'Work items done</h2>');
    expect(mutatedPage).not.toBe(html);
    expect(closureWordingPopulation(mutatedPage, served).some((text) => CLOSURE_AS_COMPLETION.test(text))).toBe(true);
    if (served.trajectory.kind !== 'observed') throw new Error('unreachable');
    const mutatedAnswer = structuredClone(served) as PocModel & { trajectory: { rendered: { column: string }[] } };
    mutatedAnswer.trajectory.rendered[0]!.column = 'Done';
    expect(closureWordingPopulation(html, mutatedAnswer).some((text) => CLOSURE_AS_COMPLETION.test(text))).toBe(true);
  });

  it('heads the closed and claimed columns Closed and Claimed, page and answer alike', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = trajectoryView(model, 'selection=recent');
    const served = await servedAnswer(model);
    if (served.trajectory.kind !== 'observed') throw new Error('unreachable');
    expect(html).toContain('<h2>Closed <span class="count">(50)</span></h2>');
    expect(html).toMatch(/<h2>Claimed <span class="count">\(\d+\)<\/span><\/h2>/);
    expect(served.trajectory.rendered.filter((item) => item.status === 'closed')).toEqual([]);
    expect(new Set(served.trajectory.rendered.filter((item) => item.status === 'in_progress').map((item) => item.column))).toEqual(new Set(['Claimed']));
  });

  it('states once, above the board, how many rendered items are closed and that their verification is Unknown', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = trajectoryView(model, 'status=closed');
    const closed = [...html.matchAll(/data-parity-field="work-item-status">closed</g)];
    const unverified = [...html.matchAll(/data-parity-field="work-item-verification"[^>]*>Verification: Unknown/g)];
    expect(closed).toHaveLength(51);
    expect(unverified).toHaveLength(closed.length);
    expect(html.match(/data-parity-field="trajectory-closure-notice"/g)).toHaveLength(1);
    expect(html.indexOf('trajectory-closure-notice')).toBeLessThan(html.indexOf('<div class="board"'));
    expect(html).toContain(`data-parity-field="trajectory-closed-count">${closed.length}</span> of these items are closed in the tracker. Closed is the tracker's word, not a verification`);
    expect(html).toContain(`data-parity-field="trajectory-closed-unverified-count">${unverified.length}</span> of them, because no test evidence is ingested for a work item, and a commit that names an item shows where it landed, not that it works`);
  });
});


// T2 (syzygy-t3jk.15; RFC2-24 aggregation, POC-REQ-014, POC-REQ-040,
// POC-REQ-043): each Unknown a card marks is stated once per board, with
// its count, reason and route; the card carries a short mark per Unknown
// and its own facts as text. Literals typed here.
describe('Trajectory board-level Unknowns and card facts (T2)', () => {
  // Each route occurs once per board disclosure carrying its reason:
  // excluded-content (titles); source-uncaptured-or-unreachable (governing
  // intent, and the changed, cost and orphaned-work answer parts,
  // syzygy-t3jk.16); missing-evidence (verification). The running
  // answer's liveness is the state-local activity-undetermined (RFC8-16),
  // which carries no reason and so no route.
  const ROUTE_COUNTS: readonly (readonly [string, number])[] = [
    ['Route: <span data-unknown-route="excluded-content" data-route-actor="owner" data-route-verb="decide" data-route-target="policy">Policy change by the owner, or accept the exclusion</span>.', 1],
    ['Route: <span data-unknown-route="source-uncaptured-or-unreachable" data-route-actor="operator" data-route-verb="repair" data-route-target="evaluation">Repair the observer/source; new snapshot</span>.', 4],
    // Verification, and the unnamed closed items' landing (POC-REQ-065).
    ['Route: <span data-unknown-route="missing-evidence" data-route-actor="operator" data-route-verb="capture" data-route-target="evaluation">Produce or capture evidence</span>.', 2],
  ];
  const ROUTES = ROUTE_COUNTS.map(([literal]) => literal);
  const BASES = [
    '7 of 252 work-item titles are withheld under the work-item-title policy 1.0.0 (7 unclassifiable)',
    'Activity is not verification: no test evidence has been ingested for any work item.',
    'No governing intent was captured for any work item: the observation reads no link from an item to the intent that warrants it, and none is taken from its title.',
  ];

  it('states each route and basis sentence once on the 252-row board, never on a card', () => {
    // Every 40th row's title is absent, so the withheld-title disclosure renders (POC-REQ-063).
    const rows = closureRows().map((row, i) => (i % 40 === 0 ? { ...row, title: null } : row));
    const model = buildFixtureModel(cleanups, { workItemRows: rows });
    const html = renderTrajectoryPage(model);
    if (model.trajectory.kind !== 'observed') throw new Error('unreachable');
    const cards = [...html.matchAll(/<li class="wi-card[^"]*"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]!);
    expect(cards).toHaveLength(201);
    for (const [literal, count] of [...ROUTE_COUNTS, ...BASES.map((basis) => [basis, 1] as const)]) {
      expect(html.split(literal).length - 1, literal).toBe(count);
      expect(cards.filter((card) => card.includes(literal)), literal).toEqual([]);
    }
    for (const card of cards) {
      for (const field of ['work-item-title', 'work-item-governed-by', 'work-item-verification']) {
        expect(card.split(`data-parity-field="${field}"`).length - 1, field).toBe(1);
      }
      expect(card).not.toContain('data-unknown-disclosure=');
      expect(card).not.toContain('Route:');
    }
  });

  it('states the verification Unknown once, with served, inside and outside counts equal to the machine answer', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    if (served.trajectory.kind !== 'observed' || served.workItems.kind !== 'observed') throw new Error('unreachable');
    expect(served.trajectory.verificationUnknown).toEqual({ served: 252, inside: 201, outside: 51 });
    expect(served.workItems.items).toHaveLength(252);
    const notice = /<p class="verification-count notice" id="n-verification" data-parity-field="work-item-verification-count" data-unknown-disclosure="region:work-item-verification" data-unknown-reason="missing-evidence">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? '';
    expect(notice).toContain('data-parity-field="verification-unknown-count">252</span> of 252 observed work items');
    expect(notice).toContain('data-parity-field="verification-unknown-inside">201</span> are in this selection');
    expect(notice).toContain('data-parity-field="verification-unknown-outside">51</span> are outside it');
    const words = notice.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    expect(words).toContain('Reason: missing-evidence. Route: Produce or capture evidence.');
    expect(served.unknownSubjects.find((subject) => subject.id === 'region:work-item-verification')?.epistemic.closedReason).toBe('missing-evidence');
    expect(served.unknownSubjects.filter((subject) => subject.id.startsWith('work-item:'))).toEqual([]);
  });

  it('shows each card\'s priority and recorded instants as text, equal to the machine answer', async () => {
    const instant = (day: number): string => `2026-08-${String(day).padStart(2, '0')}T09:30:00Z`;
    const rows = [
      { ...fixtureWorkItemRow('bu-facts-open', 'open', instant(1), instant(2), null), priority: 0 },
      { ...fixtureWorkItemRow('bu-facts-closed', 'closed', instant(3), instant(4), instant(5)), priority: 3 },
    ];
    const model = buildFixtureModel(cleanups, { workItemRows: rows });
    const html = trajectoryView(model, 'page=1');
    const served = await servedAnswer(model);
    if (served.workItems.kind !== 'observed') throw new Error('unreachable');
    expect(served.workItems.items.map((item) => [item.id, item.priority])).toEqual([['bu-facts-open', 0], ['bu-facts-closed', 3]]);
    for (const item of served.workItems.items) {
      const card = cardBody(html, item.id);
      expect(card).toContain(`data-parity-field="work-item-priority">${item.priority}</span>`);
      expect(card).toContain(`<time data-parity-field="work-item-created" datetime="${item.createdAt}">${item.createdAt}</time>`);
      expect(card).toContain(`<time data-parity-field="work-item-updated" datetime="${item.updatedAt}">${item.updatedAt}</time>`);
      if (item.closedAt === null) expect(card).not.toContain('work-item-closed');
      else expect(card).toContain(`<time data-parity-field="work-item-closed" datetime="${item.closedAt}">${item.closedAt}</time>`);
    }
    expect(cardBody(html, 'bu-facts-closed')).toContain('2026-08-05T09:30:00Z');
  });
});

/** The answers region and one answer's `<dd>` body. */
function answersRegion(html: string): string {
  return /<section class="answers"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
}
function answerBody(html: string, id: string): string {
  return new RegExp(`data-answer-id="${id}"><dt>[^<]*</dt><dd>([\\s\\S]*?)</dd></div>`).exec(answersRegion(html))?.[1] ?? '';
}

describe('Trajectory opens with its five answers (T3, POC-REQ-044)', () => {
  const QUESTIONS = ['What remains?', 'What is running?', 'What changed?', 'What did it cost?', 'Has the result been verified against intent?'];

  it('renders the five answers first, in order, with the machine answer carrying the same five', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    if (served.trajectory.kind !== 'observed') throw new Error('unreachable');
    expect([...answersRegion(html).matchAll(/<dt>([^<]*)<\/dt>/g)].map((m) => m[1])).toEqual(QUESTIONS);
    expect(served.trajectory.answers.map((answer) => answer.id)).toEqual(['remains', 'running', 'changed', 'cost', 'intent']);
    const order = ['class="answers"', 'data-parity-field="trajectory-scope"', 'data-parity-field="trajectory-closure-notice"', 'class="outline"'].map((marker) => html.indexOf(marker));
    expect(order.every((position) => position >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const main = html.slice(html.indexOf('<main'));
    expect(main.indexOf('class="answers"')).toBeLessThan(main.indexOf('class="notice') === -1 ? Infinity : main.indexOf('class="notice'));
  });

  it('counts what remains over every served item, including closed items outside the outline', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    const remains = served.trajectory.answers[0]!;
    // 201 current items cycle over six statuses (34, 34, 34, 33, 33, 33) and 51 are closed.
    expect(remains).toEqual({
      id: 'remains', state: 'observed', served: 252, byStatus: { open: 34, in_progress: 34, blocked: 34, deferred: 33, pinned: 33, hooked: 33, closed: 51 },
      // The fixture repository's one commit names no item (POC-REQ-065).
      closedLanding: { state: 'observed', closed: 51, mergedByConvention: 0, noNamingCommitRead: 51, basis: 'naming-convention', fidelity: 'reduced-fidelity', commitsRead: 1, historyTruncated: false },
    });
    const body = answerBody(html, 'remains');
    const counts = Object.fromEntries([...body.matchAll(/data-parity-field="answer-remains-([a-z_]+)">(\d+)</g)].map((m) => [m[1], Number(m[2])]));
    expect(counts).toEqual({ served: 252, open: 34, in_progress: 34, blocked: 34, deferred: 33, pinned: 33, hooked: 33, closed: 51 });
    expect(34 + 34 + 34 + 33 + 33 + 33 + 51).toBe(252);
    expect(html.match(/data-work-item-id=/g)).toHaveLength(201);
    expect(html).not.toContain('data-parity-field="work-item-status">closed<');
  });

  it('states the running count as a tracker claim with its liveness the state-local activity-undetermined (RFC8-16)', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const served = await servedAnswer(model);
    expect(served.trajectory.answers[1]).toEqual({ id: 'running', state: 'observed', claimed: 34, served: 252, liveness: 'activity-undetermined' });
    const body = answerBody(renderTrajectoryPage(model), 'running');
    const words = body.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    expect(words).toContain("34 of 252 served work items are claimed in the tracker (status in_progress), which is the tracker's claim.");
    expect(words).toContain('Liveness: activity-undetermined. No staleness bound is declared for claims, so no claimed item can be shown as active; declaring the bound in quality policy resolves it.');
    // State-local: no Unknown encoding, no RFC2-24 reason, no machine Unknown.
    expect(body).not.toContain('data-unknown-');
    expect(body).not.toContain('epistemic');
    expect(served.unknownSubjects.some((subject) => subject.id.includes('liveness'))).toBe(false);
    expect(body).toContain('data-parity-field="answer-running-served">252<');
  });

  it('renders what changed (history unread) and what it cost as Unknown with a closed reason and a route', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    for (const [id, subject] of [['changed', 'region:trajectory-changed'], ['cost', 'region:trajectory-cost']] as const) {
      const body = answerBody(html, id);
      expect(body).toContain(`data-unknown-disclosure="${subject}" data-unknown-reason="source-uncaptured-or-unreachable"`);
      expect(body.replace(/<[^>]+>/g, '')).toContain('Reason: source-uncaptured-or-unreachable. Route: Repair the observer/source; new snapshot.');
      expect(served.unknownSubjects.some((entry) => entry.id === subject)).toBe(true);
    }
    expect(served.trajectory.answers.find((answer) => answer.id === 'cost')).toEqual({ id: 'cost', state: 'unknown', disclosure: 'region:trajectory-cost' });
    // syzygy-t3jk.21: the fixture's history read fails, so each window is Unknown with its reason.
    expect(served.trajectory.answers.find((answer) => answer.id === 'changed')).toEqual({ id: 'changed', state: 'observed', windows: [
      { window: 'day', kind: 'unknown', reason: 'history-read-failed', disclosure: 'region:trajectory-changed' },
      { window: 'week', kind: 'unknown', reason: 'history-read-failed', disclosure: 'region:trajectory-changed' },
      { window: 'since-last', kind: 'unknown', reason: 'no-previous-evaluation-recorded', disclosure: 'region:trajectory-changed' },
    ] });
    expect(answerBody(html, 'changed')).toContain('Last day: Unknown, because the tracker history read failed (<code data-parity-field="answer-changed-reason">history-read-failed</code>); never a zero.');
    expect(answerBody(html, 'cost')).toContain('never zero');
  });

  it('answers the fifth question with three labelled counts, never summed, and never names "verified" as a state', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    if (served.workItems.kind !== 'observed') throw new Error('unreachable');
    expect(served.trajectory.answers[4]).toEqual({
      id: 'intent',
      state: 'observed',
      unknownProvenance: { count: 252, served: 252, disclosure: 'region:work-item-governing-intent' },
      reconciliationChain: { members: 0, materialized: 0, memberEvidence: 'reconciliation-evidence-absent' },
      orphanedWork: { state: 'unknown', disclosure: 'region:trajectory-orphaned-work', served: 252 },
    });
    expect(served.workItems.governedByUnknownCount).toBe(252);
    const body = answerBody(html, 'intent');
    const words = body.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    expect(words).toContain('Unknown-provenance: 252 of 252 served work items have no traceable warrant.');
    expect(body).toContain('data-unknown-ref="region:work-item-governing-intent" data-unknown-reason="source-uncaptured-or-unreachable"');
    expect(words).toContain('Reconciliation chain: 0 of 0 materialized work items whose change is on the default branch.');
    // The chain state is a fact of the render, not an RFC2-24 Unknown.
    const chain = /<span class="chain-state" data-parity-field="answer-intent-chain-evidence">([^<]*)<\/span>/.exec(body);
    expect(chain?.[1]).toBe('reconciliation evidence absent / Unknown');
    expect(words).toContain('running a reconciliation evaluation resolves it');
    expect(words).toContain('Orphaned work, of 252 served work items: not checked. Count: Unknown.');
    expect(body).toContain('data-unknown-disclosure="region:trajectory-orphaned-work" data-unknown-reason="source-uncaptured-or-unreachable"');
    expect(words).not.toMatch(/not checked\. Count: 0/);
    expect(words).toContain('The three counts are separate and never added together.');
    expect(body).toContain('href="#n-verification"');
    // No element carries a sum of two counts (252 + 0 = 252 is ambiguous,
    // so the oracle is structural: exactly three count elements, no total).
    expect([...body.matchAll(/data-parity-field="answer-intent-[a-z-]+"/g)].map((m) => m[0])).toEqual([
      'data-parity-field="answer-intent-unknown-provenance"',
      'data-parity-field="answer-intent-unknown-provenance-served"',
      'data-parity-field="answer-intent-unknown-provenance-mark"',
      'data-parity-field="answer-intent-chain-members"',
      'data-parity-field="answer-intent-chain-materialized"',
      'data-parity-field="answer-intent-chain-evidence"',
      'data-parity-field="answer-intent-orphaned-served"',
      'data-parity-field="answer-intent-orphaned"',
    ]);
    // "verified" occurs in the answers only as the question's verb.
    expect(answersRegion(html).replace(/<[^>]+>/g, '').match(/verified/gi)).toEqual(['verified']);
  });

  it('every Unknown answer part has its machine twin, and the answers carry no count the page lacks', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    const disclosed = [...answersRegion(html).matchAll(/data-unknown-disclosure="([^"]*)"/g)].map((m) => m[1]);
    expect(disclosed).toEqual(['region:trajectory-landing-unnamed', 'region:trajectory-changed', 'region:trajectory-cost', 'region:trajectory-orphaned-work']);
    for (const id of disclosed) expect(served.unknownSubjects.some((subject) => subject.id === id), id).toBe(true);
  });

  it('renders the chain count Unknown, with reason and route, when the materialized item\'s worker change is unobserved', () => {
    const { repoRoot, revision } = fixtureRepoWithGit(cleanups);
    const rows = [{ revision: FIXTURE_DOLT_REVISION, id: 'bu-unobserved-1', title: 'Materialized work item', status: 'open', issue_type: 'task', priority: 2, created_at: '2026-08-30T00:00:00Z', updated_at: '2026-08-30T00:00:00Z', closed_at: null }];
    const model = buildPocModel({
      seeds: BUTLERS_POC_SEEDS,
      repoRoot,
      repositoryRevision: revision,
      observerRevision: revision,
      evaluation: { snapshot: 'butlers@chain-unknown', asOf: '2026-08-30T12:00:00Z' },
      materializationRecord: { beadId: 'bu-unobserved-1', externalRef: 'syzygy-poc:work:whatsapp-single-event-normalization', targetRepoRoot: repoRoot, createdAt: '2026-08-30T00:00:00Z', doltRevisionAtCreation: 'dolt-rev-1', attribution: 'test-actor' },
      runWorkItemQuery: fixtureWorkItemQuery(rows),
    });
    expect(model.workerChange.kind).toBe('unknown');
    expect(model.trajectory.answers.find((answer) => answer.id === 'intent')).toMatchObject({ reconciliationChain: { members: { state: 'unknown', disclosure: 'region:trajectory-chain-membership' } } });
    expect(model.unknownSubjects.find((subject) => subject.id === 'region:trajectory-chain-membership')?.epistemic.closedReason).toBe('source-uncaptured-or-unreachable');
    const body = answerBody(renderTrajectoryPage(model), 'intent');
    expect(body).toContain('data-parity-field="answer-intent-chain-members" data-unknown-disclosure="region:trajectory-chain-membership" data-unknown-reason="source-uncaptured-or-unreachable"');
    expect(body.replace(/<[^>]+>/g, '')).toContain('Members: Unknown.');
    expect(body).not.toMatch(/data-parity-field="answer-intent-chain-members">0</);
  });

  it('fails the oracles when a count drifts from the answer or an answer is dropped (rule 6)', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: closureRows() });
    const html = renderTrajectoryPage(model);
    const drifted = html.replace('data-parity-field="answer-remains-closed">51<', 'data-parity-field="answer-remains-closed">50<');
    expect(drifted).not.toBe(html);
    expect(Object.fromEntries([...answerBody(drifted, 'remains').matchAll(/data-parity-field="answer-remains-([a-z_]+)">(\d+)</g)].map((m) => [m[1], Number(m[2])])).closed).not.toBe(51);
    const dropped = html.replace(/<div class="answer" data-parity-field="trajectory-answer" data-answer-id="cost">[\s\S]*?<\/dd><\/div>/, '');
    expect(dropped).not.toBe(html);
    expect([...answersRegion(dropped).matchAll(/<dt>([^<]*)<\/dt>/g)].map((m) => m[1])).not.toEqual(QUESTIONS);
  });
});

/** The elapsed-time region and its parity cells, by field, in page order. */
function timeRegion(html: string): string {
  return /<section class="time-measures"[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? '';
}
function timeCells(html: string): Record<string, string[]> {
  const cells: Record<string, string[]> = {};
  for (const m of timeRegion(html).matchAll(/data-parity-field="(time-[a-z0-9-]+)"[^>]*>([^<]*)</g)) (cells[m[1]!] ??= []).push(m[2]!);
  return cells;
}
/** Every mismatch between the page's time cells and the machine measures. */
function timeParityMismatches(html: string, served: PocModel): string[] {
  if (served.trajectory.kind !== 'observed') return ['not observed'];
  const t = served.trajectory.timeMeasures;
  const hours = (v: number | null, total: number): string => (v === null ? `Unknown: 0 of ${total} covered` : String(v));
  const expected: Record<string, string[]> = {
    'time-measured-at': [t.measuredAt],
    'time-source': [t.source],
    'time-evidence-class': [t.evidenceClass],
    'time-lead-covered': [String(t.leadTime.covered)],
    'time-lead-total': [String(t.leadTime.total)],
    'time-lead-median': [hours(t.leadTime.medianHours, t.leadTime.total)],
    'time-lead-p90': [hours(t.leadTime.p90Hours, t.leadTime.total)],
    'time-age-covered': [String(t.age.covered)],
    'time-age-total': [String(t.age.total)],
    'time-age-median': [hours(t.age.medianHours, t.age.total)],
    'time-age-p90': [hours(t.age.p90Hours, t.age.total)],
    'time-arrivals-covered': [String(t.arrivals.covered)],
    'time-arrivals-total': [String(t.arrivals.total)],
    'time-closures-covered': [String(t.closures.covered)],
    'time-closures-total': [String(t.closures.total)],
    'time-week-arrivals': t.weeks.map((w) => String(w.arrivals)),
    'time-week-closures': t.weeks.map((w) => String(w.closures)),
    'time-earlier-arrivals': [String(t.earlier.arrivals)],
    'time-earlier-closures': [String(t.earlier.closures)],
  };
  const actual = timeCells(html);
  return [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
    .filter((field) => JSON.stringify(actual[field] ?? []) !== JSON.stringify(expected[field] ?? []))
    .map((field) => `${field}: page ${JSON.stringify(actual[field] ?? [])}, machine ${JSON.stringify(expected[field] ?? [])}`);
}

/** Every mismatch between the charts' marks and the machine measures: bar
 * titles, weekly hover titles, and each line's point heights, which must
 * order exactly as the machine values do (higher count, higher point). */
function chartMismatches(html: string, served: PocModel): string[] {
  if (served.trajectory.kind !== 'observed') return ['not observed'];
  const t = served.trajectory.timeMeasures;
  const region = timeRegion(html);
  const out: string[] = [];
  const bars = [...region.matchAll(/<rect class="tc-bar"[^>]*><title>([^<]*): (\d+) hours<\/title><\/rect><text class="tc-label"[^>]*>(\d+) h</g)];
  const pageBars = bars.map((m) => `${m[1]}: ${m[2]}`);
  const labels = bars.map((m) => `${m[1]}: ${m[3]}`);
  const machineBars = ([['Lead time, median', t.leadTime.medianHours], ['Lead time, 90th percentile', t.leadTime.p90Hours], ['Age, median', t.age.medianHours], ['Age, 90th percentile', t.age.p90Hours]] as const)
    .filter(([, v]) => v !== null)
    .map(([label, v]) => `${label}: ${v}`);
  if (JSON.stringify(pageBars) !== JSON.stringify(machineBars)) out.push(`bars: page ${JSON.stringify(pageBars)}, machine ${JSON.stringify(machineBars)}`);
  if (JSON.stringify(labels) !== JSON.stringify(machineBars)) out.push(`bar labels: page ${JSON.stringify(labels)}, machine ${JSON.stringify(machineBars)}`);
  const hits = [...region.matchAll(/<rect class="tc-hit"[^>]*><title>([^<]*)<\/title>/g)].map((m) => m[1]);
  const machineHits = t.weeks.map((w) => `${w.week}: ${w.arrivals} arrived, ${w.closures} closed`);
  if (JSON.stringify(hits) !== JSON.stringify(machineHits)) out.push(`weekly titles: page ${JSON.stringify(hits)}, machine ${JSON.stringify(machineHits)}`);
  for (const key of ['arrivals', 'closures'] as const) {
    const pts = new RegExp(`data-parity-field="trajectory-time-chart-${key}"[^>]*points="([^"]*)"`).exec(region)?.[1] ?? '';
    const ys = pts.split(' ').map((p) => Number(p.split(',')[1]));
    const values = t.weeks.map((w) => w[key]);
    const ordered = ys.length === values.length && values.every((a, i) => values.every((b, j) => Math.sign(b - a) === Math.sign(ys[i]! - ys[j]!)));
    if (!ordered) out.push(`${key} line: point heights do not order as the machine values`);
  }
  return out;
}

describe('Trajectory elapsed-time measures (T9, POC-REQ-045)', () => {
  // As of 2026-08-30T12:00:00Z (the fixture evaluation). Hand-computed:
  // lead time over t1 (48 h) and t2 (12 h); t3 has a timezone-less created
  // instant and t4 closes before it was created, so 2 of 4 are covered.
  // Age: t5 48 h, t6 12 h. ISO weeks: 08-01 W31, 08-03..08-05 W32, 08-28 and 08-30 W35.
  const rows = () => [
    fixtureWorkItemRow('bu-t1', 'closed', '2026-08-01T00:00:00Z', '2026-08-03T00:00:00Z', '2026-08-03T00:00:00Z'),
    fixtureWorkItemRow('bu-t2', 'closed', '2026-08-01T00:00:00Z', '2026-08-01T12:00:00Z', '2026-08-01T12:00:00Z'),
    fixtureWorkItemRow('bu-t3', 'closed', '2026-08-02T00:00:00', '2026-08-05T00:00:00Z', '2026-08-05T00:00:00Z'),
    fixtureWorkItemRow('bu-t4', 'closed', '2026-08-05T00:00:00Z', '2026-08-05T00:00:00Z', '2026-08-04T00:00:00Z'),
    fixtureWorkItemRow('bu-t5', 'open', '2026-08-28T12:00:00Z', '2026-08-28T12:00:00Z', null),
    fixtureWorkItemRow('bu-t6', 'in_progress', '2026-08-30T00:00:00Z', '2026-08-30T00:00:00Z', null),
  ];

  it('serves the four measures with their coverage, literal by hand', async () => {
    const served = await servedAnswer(buildFixtureModel(cleanups, { workItemRows: rows() }));
    if (served.trajectory.kind !== 'observed') throw new Error('unreachable');
    expect(served.trajectory.timeMeasures).toEqual({
      source: 'tracker-recorded-instants',
      evidenceClass: 'observed',
      measuredAt: '2026-08-30T12:00:00Z',
      leadTime: { covered: 2, total: 4, medianHours: 12, p90Hours: 48 },
      age: { covered: 2, total: 2, medianHours: 12, p90Hours: 48 },
      arrivals: { covered: 5, total: 6 },
      closures: { covered: 2, total: 4 },
      weeks: [
        { week: '2026-W31', arrivals: 2, closures: 1 },
        { week: '2026-W32', arrivals: 1, closures: 1 },
        { week: '2026-W33', arrivals: 0, closures: 0 },
        { week: '2026-W34', arrivals: 0, closures: 0 },
        { week: '2026-W35', arrivals: 2, closures: 0 },
      ],
      earlier: { arrivals: 0, closures: 0 },
    });
  });

  it('gives every number in a table cell equal to the machine answer, and a mutated cell fails (rule 6)', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: rows() });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    expect(timeParityMismatches(html, served)).toEqual([]);
    expect(timeCells(html)['time-lead-median']).toEqual(['12']);
    expect(timeCells(html)['time-week-arrivals']).toEqual(['2', '1', '0', '0', '2']);
    const mutated = html.replace('data-parity-field="time-age-p90">48<', 'data-parity-field="time-age-p90">47<');
    expect(mutated).not.toBe(html);
    expect(timeParityMismatches(mutated, served)).toEqual(['time-age-p90: page ["47"], machine ["48"]']);
  });

  it('draws two titled charts with labelled axes and a text alternative, no script, and no per-card time bar', () => {
    const html = renderTrajectoryPage(buildFixtureModel(cleanups, { workItemRows: rows() }));
    const region = timeRegion(html);
    expect([...region.matchAll(/<svg class="time-chart"[^>]*role="img"[^>]*aria-labelledby="([^"]+)"/g)].map((m) => m[1])).toEqual(['tc-weekly-title tc-weekly-desc', 'tc-hours-title tc-hours-desc']);
    for (const text of ['Work items arriving and closing per ISO week (UTC)', 'Lead time of closed items and age of open items, in hours', 'ISO week (UTC)', 'Items per week', '>Hours<', '>Arrivals<', '>Closures<']) {
      expect(region, text).toContain(text);
    }
    expect(region).toContain('<desc id="tc-weekly-desc">5 weeks from 2026-W31 to 2026-W35, counted over 5 of 6 items with a usable created instant and 2 of 4 closed items with a usable closed instant;');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toContain('time-lane');
    expect(html).not.toContain('lane-bar');
    // The cost answer points at the measures, while staying Unknown.
    expect(answerBody(html, 'cost')).toContain('<a href="#time-measures">lead time and age</a>');
    expect(answerBody(html, 'cost')).toContain('Reason: <code>source-uncaptured-or-unreachable</code>');
  });

  it('draws every chart mark from the machine answer, and a mutated mark fails (rule 6)', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: rows() });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    expect(chartMismatches(html, served)).toEqual([]);
    const bar = html.replace('Lead time, median: 12 hours</title></rect><text class="tc-label"', 'Lead time, median: 13 hours</title></rect><text class="tc-label"');
    expect(bar).not.toBe(html);
    expect(chartMismatches(bar, served)).toEqual(['bars: page ["Lead time, median: 13","Lead time, 90th percentile: 48","Age, median: 12","Age, 90th percentile: 48"], machine ["Lead time, median: 12","Lead time, 90th percentile: 48","Age, median: 12","Age, 90th percentile: 48"]']);
    // The closures line drawn from the arrivals values.
    const points = (key: string): string => /data-parity-field="trajectory-time-chart-(?:arrivals|closures)"[^>]*points="([^"]*)"/g.exec(html.slice(html.indexOf(`trajectory-time-chart-${key}`) - 40))![1]!;
    const swapped = html.replace(`points="${points('closures')}"`, `points="${points('arrivals')}"`);
    expect(swapped).not.toBe(html);
    expect(chartMismatches(swapped, served)).toContain('closures line: point heights do not order as the machine values');
  });

  it('states a measure with no covered item Unknown, never 0, on the page (RFC8-19)', async () => {
    const reversed = [fixtureWorkItemRow('bu-r1', 'closed', '2026-08-05T00:00:00Z', '2026-08-05T00:00:00Z', '2026-08-04T00:00:00Z')];
    const model = buildFixtureModel(cleanups, { workItemRows: reversed });
    const html = renderTrajectoryPage(model);
    const served = await servedAnswer(model);
    expect(timeParityMismatches(html, served)).toEqual([]);
    expect(timeCells(html)['time-lead-median']).toEqual(['Unknown: 0 of 1 covered']);
    expect(timeCells(html)['time-lead-p90']).toEqual(['Unknown: 0 of 1 covered']);
    expect(timeCells(html)['time-age-median']).toEqual(['Unknown: 0 of 0 covered']);
    expect(timeRegion(html)).toContain('>Unknown: 0 of 1 covered</text>');
    for (const field of ['time-lead-median', 'time-lead-p90', 'time-age-median', 'time-age-p90']) expect(timeCells(html)[field]).not.toContain('0');
  });

  it('renders one observation byte-equal at two wall-clock times (POC-REQ-041)', () => {
    const model = buildFixtureModel(cleanups, { workItemRows: rows() });
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-08-30T12:00:00Z'));
      const first = renderTrajectoryPage(model);
      vi.setSystemTime(new Date('2031-01-01T00:00:00Z'));
      const second = renderTrajectoryPage(model);
      expect(second).toBe(first);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Trajectory views: every served item reachable, by state and page (T8, POC-REQ-042)', () => {
  const STATUSES = ['open', 'in_progress', 'blocked', 'deferred', 'pinned', 'hooked', 'closed'];
  const ids = Array.from({ length: 640 }, (_, i) => `bu-v${String(i).padStart(4, '0')}`);
  const viewRows = () => ids.map((id, i) => fixtureWorkItemRow(id, STATUSES[i % 7]!, '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z', i % 7 === 6 ? '2026-08-02T00:00:00Z' : null));
  const DIRECT_HOST = '127.0.0.1:7478';
  const TAILNET_HOST_NAME = 'tzeusy.parrot-hen.ts.net';

  async function get(model: PocModel, path: string, query: string, host = DIRECT_HOST) {
    const route = pocRoutes(() => model).find((candidate) => candidate.path === path && candidate.method === 'GET')!;
    return route.handle({ request: { method: 'GET', path, query: new URLSearchParams(query), headers: { host } } });
  }
  /** Card ids on a page, sorted (the board groups cards by column). */
  const cardIds = (html: string): string[] => [...html.matchAll(/<li class="wi-card[^"]*" id="workitem-([^"]+)"/g)].map((m) => m[1]!).sort();
  const scope = (html: string) => {
    const m = /Rendering (\d+) of (\d+) observed work items \(([^)]*)\);\s*<span data-parity-field="trajectory-excluded-count">(\d+)<\/span>/.exec(html);
    return m === null ? null : { rendered: Number(m[1]), total: Number(m[2]), rule: m[3], excluded: Number(m[4]) };
  };

  it('puts every served item on exactly one page of the unnarrowed view and of its status view (640 items, 3 pages)', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: viewRows() });
    const seen: string[] = [];
    for (const page of [1, 2, 3]) {
      const response = await get(model, TRAJECTORY_HUMAN_PATH, `page=${page}`);
      expect(response.status).toBe(200);
      const s = scope(response.body)!;
      expect(s.rendered + s.excluded).toBe(s.total);
      expect(s.total).toBe(640);
      seen.push(...cardIds(response.body));
    }
    expect(seen).toHaveLength(640);
    expect([...seen].sort()).toEqual(ids);
    for (const [index, status] of STATUSES.entries()) {
      const response = await get(model, TRAJECTORY_HUMAN_PATH, `status=${status}`);
      expect(response.status).toBe(200);
      expect(cardIds(response.body), status).toEqual(ids.filter((_, i) => i % 7 === index));
    }
    const intent = await get(model, TRAJECTORY_HUMAN_PATH, 'governing-intent=unknown&page=3');
    expect(intent.status).toBe(200);
    expect(cardIds(intent.body)).toEqual(ids.slice(500));
  });

  it('reproduces a narrowed page from the machine answer by the test\'s own formula, item for item and count for count', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: viewRows() });
    const served = await servedAnswer(model);
    if (served.workItems.kind !== 'observed' || served.trajectory.kind !== 'observed') throw new Error('unreachable');
    expect(served.trajectory.narrowing).toEqual({
      parameters: { status: STATUSES, 'governing-intent': ['unknown'], group: ['parent'], selection: ['recent'], changed: ['day', 'week', 'since-last'], page: 'positive integer' },
      defaultSelection: 'grouped-by-parent',
      recentLimits: { nonClosedLimit: 200, recentClosedWindow: 50 },
      changedDefault: 'day',
      pageSize: 250,
      order: 'ascending item id',
      groupedOrder: 'parent groups by ascending parent id, then parent-outside-tracker, parent-unobserved, no-parent and parent-unknown; items by ascending id within a group',
      groupedPageUnit: 'position',
      view: { status: null, governingIntent: null, group: 'parent', changed: null, page: 1, matching: 549, pageCount: 3 },
    });
    const pageSize = served.trajectory.narrowing.pageSize;
    for (const [query, filter, page] of [['status=open&page=1', (s: string) => s === 'open', 1], ['page=2', () => true, 2]] as const) {
      const expected = served.workItems.items.filter((item) => filter(item.status)).map((item) => item.id).sort().slice((page - 1) * pageSize, page * pageSize);
      const html = (await get(model, TRAJECTORY_HUMAN_PATH, query)).body;
      expect(cardIds(html), query).toEqual(expected);
      const s = scope(html)!;
      expect([s.rendered, s.excluded, s.total], query).toEqual([expected.length, served.workItems.items.length - expected.length, served.workItems.items.length]);
    }
  });

  it('refuses a parameter outside the declared set with HTTP 400 and its reason; no parameter gives the default selection', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: viewRows() });
    const cases: readonly (readonly [string, string, string])[] = [
      ['type=bug', 'type', 'unknown-parameter'],
      ['status=open&status=closed', 'status', 'repeated-parameter'],
      ['status=done', 'status', 'unknown-value'],
      ['page=0', 'page', 'not-a-positive-integer'],
      ['page=1.5', 'page', 'not-a-positive-integer'],
      ['page=4', 'page', 'page-past-end'],
      ['selection=latest', 'selection', 'unknown-value'],
      ['selection=recent&group=parent', 'selection', 'incompatible-parameter'],
      ['selection=recent&page=2', 'page', 'page-past-end'],
    ];
    for (const [query, parameter, reason] of cases) {
      const response = await get(model, TRAJECTORY_HUMAN_PATH, query);
      expect(response.status, query).toBe(400);
      expect(JSON.parse(response.body), query).toMatchObject({ refused: 'trajectory-view-parameter', parameter, reason });
    }
    const plain = await get(model, TRAJECTORY_HUMAN_PATH, '');
    expect(plain.status).toBe(200);
    expect(plain.body).toMatch(/class="lede"[^>]*>[^<]*selected work items grouped by parent/);
    expect(plain.body).toContain('<li><a href="/trajectory" aria-current="page">Non-closed items grouped by parent');
    expect(scope(plain.body)!.rule).toMatch(/^page 1 of 3 of the 549 observed items with a status other than closed, grouped by parent: 549 positions/);
    expect(plain.body).toContain('rel="next" href="/trajectory?group=parent&amp;page=2"');
    const recent = await get(model, TRAJECTORY_HUMAN_PATH, 'selection=recent&changed=week');
    expect(recent.status).toBe(200);
    expect(recent.body).toMatch(/class="lede"[^>]*>[^<]*selected work items in tracker status columns/);
    expect(recent.body).toContain('href="/trajectory?selection=recent&amp;changed=week" aria-current="page">Recent work');
    expect(recent.body).toContain('class="board"');
    expect(recent.body).not.toContain('class="outline"');
  });

  it('links each view with its count, and the neighbours, on the direct and the tailnet path, outside any details element', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: viewRows() });
    for (const [path, host, prefix] of [[TRAJECTORY_HUMAN_PATH, DIRECT_HOST, ''], [TRAJECTORY_TAILNET_PATH, TAILNET_HOST_NAME, '/butlers-syzygy']] as const) {
      const page1 = (await get(model, path, 'page=1', host)).body;
      const nav = /<nav class="view-nav"[\s\S]*?<\/nav>/.exec(page1)![0];
      const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replaceAll('&amp;', '&'));
      expect(hrefs).toEqual([
        `${prefix}/trajectory`,
        `${prefix}/trajectory?selection=recent`,
        `${prefix}/trajectory?page=1`,
        ...STATUSES.map((status) => `${prefix}/trajectory?status=${status}&page=1`),
        `${prefix}/trajectory?governing-intent=unknown&page=1`,
        `${prefix}/trajectory?page=2`,
      ]);
      expect([...nav.matchAll(/data-status="([a-z_]+)">(\d+)</g)].map((m) => `${m[1]}=${m[2]}`)).toEqual(['open=92', 'in_progress=92', 'blocked=92', 'deferred=91', 'pinned=91', 'hooked=91', 'closed=91']);
      expect(nav).not.toContain('<details');
      expect(page1.slice(0, page1.indexOf('<nav class="view-nav"')).lastIndexOf('<details')).toBeLessThan(page1.slice(0, page1.indexOf('<nav class="view-nav"')).lastIndexOf('</details>') + 1);
      // Following the next link serves page 2; page 2 links back and forward.
      const next = new URL(hrefs.at(-1)!, 'http://x');
      const page2 = await get(model, path, next.search.slice(1), host);
      expect(page2.status).toBe(200);
      expect(page2.body).toContain(`rel="prev" href="${prefix}/trajectory?page=1"`);
      expect(page2.body).toContain(`rel="next" href="${prefix}/trajectory?page=3"`);
    }
  });

  it('keeps the largest page under half the human response ceiling', async () => {
    const model = buildFixtureModel(cleanups, { workItemRows: viewRows() });
    const sizes = await Promise.all([1, 2, 3].map(async (page) => Buffer.byteLength((await get(model, TRAJECTORY_HUMAN_PATH, `page=${page}`)).body, 'utf8')));
    const empty = Buffer.byteLength((await get(model, TRAJECTORY_HUMAN_PATH, 'status=open&governing-intent=unknown&page=1')).body, 'utf8');
    process.stdout.write(`[T8 page bytes] ${JSON.stringify({ sizes, perCard: Math.round((sizes[0]! - sizes[2]!) / (250 - 140)) })}\n`);
    expect(Math.max(...sizes)).toBeLessThan(2_097_152 / 2);
    expect(empty).toBeGreaterThan(0);
  });

  it('measures the owner-scale default page and counts distinct items at both mounts', async () => {
    // The retained owner-scale census measured 954 non-closed and 8,240
    // closed items. This synthetic fixture reproduces those sizes.
    const revision = FIXTURE_DOLT_REVISION;
    const instant = '2026-08-01T00:00:00Z';
    const openIds = Array.from({ length: 954 }, (_, index) => `bu-open-${String(index).padStart(4, '0')}`);
    const closedIds = Array.from({ length: 8240 }, (_, index) => `bu-parent-${String(index).padStart(4, '0')}`);
    const rows = [
      ...openIds.map((id) => ({ ...fixtureWorkItemRow(id, 'open', instant, instant, null), revision })),
      ...closedIds.map((id) => ({ ...fixtureWorkItemRow(id, 'closed', instant, instant, instant), revision })),
    ];
    const parentIds = closedIds.slice(0, 16);
    const groups = parentIds.map((parent, group) => ({
      parent,
      children: openIds.filter((_, index) => index % 16 === group || (index % 5 === 0 && (index + 1) % 16 === group)),
    }));
    const model = buildFixtureModel(cleanups, {
      workItemRows: rows,
      runDependencyQuery: () => JSON.stringify([
        { revision, issue_id: null, depends_on_issue_id: null, type: null, has_external: null, has_wisp: null },
        ...groups.flatMap(({ parent, children }) => children.map((id) => ({
          revision: null, issue_id: id, depends_on_issue_id: parent, type: 'parent-child', has_external: 0, has_wisp: 0,
        }))),
      ]),
    });
    const positions = groups.flatMap((group) => group.children);
    expect(positions).toHaveLength(1145);
    const sizes: { mount: string; page: number; bytes: number }[] = [];
    for (const [path, host] of [[TRAJECTORY_HUMAN_PATH, DIRECT_HOST], [TRAJECTORY_TAILNET_PATH, TAILNET_HOST_NAME]] as const) {
      for (let page = 1; page <= 5; page += 1) {
        const response = await get(model, path, page === 1 ? '' : `group=parent&page=${page}`, host);
        expect(response.status).toBe(200);
        const expected = positions.slice((page - 1) * 250, page * 250);
        const distinct = new Set(expected).size;
        expect([...response.body.matchAll(/data-work-item-id="([^"]+)"/g)].map((match) => match[1])).toEqual(expected);
        expect(scope(response.body)).toMatchObject({ rendered: distinct, excluded: 9194 - distinct, total: 9194 });
        const bytes = Buffer.byteLength(response.body, 'utf8');
        expect(bytes).toBeLessThan(2_097_152);
        sizes.push({ mount: path, page, bytes });
      }
    }
    process.stdout.write(`[T8 grouped-default owner-scale fixture bytes] ${JSON.stringify(sizes)}\n`);
  });
});

describe('Trajectory grouped by parent (T4 S2, syzygy-t3jk.20)', () => {
  const revision = '0123456789abcdefghijklmnopqrstuv';
  const witness = { revision, issue_id: null, depends_on_issue_id: null, type: null, has_external: null, has_wisp: null };
  const instant = '2026-08-01T00:00:00Z';
  const item = (id: string, status: string) => ({
    ...fixtureWorkItemRow(id, status, instant, instant, status === 'closed' ? instant : null), id, revision,
  });
  const parentEdge = (child: string, parent: string) =>
    ({ issue_id: child, depends_on_issue_id: parent, type: 'parent-child', has_external: 0, has_wisp: 0, revision: null });
  // bu-epic (closed) > bu-mid > bu-leaf; bu-twin under bu-epic and bu-mid; bu-cy1 and bu-cy2 are
  // each other's parent; bu-far's parent is in another tracker; bu-alone has none.
  const rows = [
    item('bu-epic', 'closed'), item('bu-mid', 'open'), item('bu-leaf', 'open'), item('bu-twin', 'blocked'),
    item('bu-alone', 'open'), item('bu-far', 'open'), item('bu-cy1', 'open'), item('bu-cy2', 'open'),
  ];
  const edges = [
    witness, parentEdge('bu-mid', 'bu-epic'), parentEdge('bu-leaf', 'bu-mid'), parentEdge('bu-twin', 'bu-epic'),
    parentEdge('bu-twin', 'bu-mid'), parentEdge('bu-far', 'elsewhere-fixture-parent'),
    parentEdge('bu-cy1', 'bu-cy2'), parentEdge('bu-cy2', 'bu-cy1'),
  ];
  const model = () => buildFixtureModel(cleanups, { workItemRows: rows, runDependencyQuery: () => JSON.stringify(edges) });

  function grouped(page: PocModel, prefix = '', query = 'group=parent'): string {
    const html = renderTrajectoryRoute(page, prefix, undefined, new URLSearchParams(query));
    if (typeof html !== 'string') throw new Error('refused');
    return html;
  }
  const groupOrder = (html: string) => [...html.matchAll(/data-group="([^"]+)"/g)].map((match) => match[1]);

  it('renders one region per group, in order, each card once per parent and anchored once', () => {
    const html = grouped(model());
    expect(groupOrder(html)).toEqual(['group-p-bu-cy1', 'group-p-bu-cy2', 'group-p-bu-epic', 'group-p-bu-mid', 'group-parent-outside-tracker', 'group-no-parent']);
    expect(html.match(/data-work-item-id="bu-twin"/g)).toHaveLength(2);
    expect(html.match(/id="workitem-bu-twin"/g)).toHaveLength(1);
    expect(html).toContain('<span data-parity-field="trajectory-outline-positions">8</span>');
    expect(html).not.toContain('elsewhere-fixture-parent');
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
    expect(ids.length).toBe(new Set(ids).size);
  });

  it('renders the same bytes for two renders of one observation', () => {
    const page = model();
    expect(grouped(page)).toBe(grouped(page));
    expect(grouped(JSON.parse(JSON.stringify(page)) as PocModel)).toBe(grouped(page));
  });

  it('names each parent with its recorded status, what it sits under, and never a verdict about it', () => {
    const html = grouped(model());
    expect(html).toContain('Parent <span class="wi-ref" data-title-of="bu-epic"><a data-group-parent="bu-epic" href="/trajectory?page=1#workitem-bu-epic">bu-epic</a> <bdi class="wi-ref-name" data-parity-field="work-item-ref-title">fixture item bu-epic</bdi></span>, tracker status <code data-group-parent-status>closed</code>');
    expect(html).toContain('The parent is closed in the tracker and its items keep their own statuses');
    expect(html).toContain('The parent sits under <span class="wi-ref" data-title-of="bu-epic"><a data-group-under="bu-epic" href="/trajectory?group=parent&amp;page=1#group-p-bu-epic">bu-epic</a> <bdi class="wi-ref-name" data-parity-field="work-item-ref-title">fixture item bu-epic</bdi></span>.');
    const outline = /<section class="outline"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
    // The population: every group region's own text (heading, counts and notes), outside its cards.
    const regions = [...outline.matchAll(/<li class="outline-group"[\s\S]*?<ol class="wi-list">/g)].map((match) => match[0]);
    expect(regions).toHaveLength(6);
    for (const region of regions) expect(region).not.toMatch(/\b(done|complete|completed|finished|resolved|satisfied|verified|progress)\b|%/i);
  });

  it('states a parent-child cycle once, in its first member\'s group, and points to it from the other', () => {
    const html = grouped(model());
    expect(html.match(/data-group-cycle="/g)).toHaveLength(1);
    expect(html).toContain('<span data-group-cycle="bu-cy1 bu-cy2">Parent-child cycle among <span class="wi-ref" data-title-of="bu-cy1"><code>bu-cy1</code> <bdi class="wi-ref-name" data-parity-field="work-item-ref-title">fixture item bu-cy1</bdi></span>, <span class="wi-ref" data-title-of="bu-cy2"><code>bu-cy2</code> <bdi class="wi-ref-name" data-parity-field="work-item-ref-title">fixture item bu-cy2</bdi></span>: stated here once and not followed further.</span>');
    expect(html).toContain('<span data-group-cycle-ref="bu-cy1">The parent is in a parent-child cycle, stated under <span class="wi-ref" data-title-of="bu-cy1"><a href="/trajectory?group=parent&amp;page=1#group-p-bu-cy1">bu-cy1</a> <bdi class="wi-ref-name" data-parity-field="work-item-ref-title">fixture item bu-cy1</bdi></span>.</span>');
  });

  it('marks a group split across pages, with its counts, on the page', () => {
    const many = [item('bu-p', 'open'), ...Array.from({ length: 260 }, (_, i) => item(`bu-c${String(i).padStart(3, '0')}`, 'open'))];
    const manyEdges = [witness, ...many.slice(1).map((row) => parentEdge(row.id as string, 'bu-p'))];
    const page = buildFixtureModel(cleanups, { workItemRows: many, runDependencyQuery: () => JSON.stringify(manyEdges) });
    const first = grouped(page, '', 'group=parent&page=1');
    const second = grouped(page, '', 'group=parent&page=2');
    expect(first).toContain('<span data-group-total>260</span> items in this group, <span data-group-on-page>250</span> on this page. Continues on <a data-group-continues="next" href="/trajectory?group=parent&amp;page=2#group-p-bu-p">page 2</a>.');
    expect(second).toContain('<span data-group-total>260</span> items in this group, <span data-group-on-page>10</span> on this page. Continued from <a data-group-continues="prev" href="/trajectory?group=parent&amp;page=1#group-p-bu-p">page 1</a>.');
  });

  it('reproduces the grouping from the served machine answer by the test\'s own formula', async () => {
    const page = model();
    const machine = await servedAnswer(page);
    if (machine.trajectory.kind !== 'observed' || machine.trajectory.outline.kind !== 'observed' || machine.workItems.kind !== 'observed') throw new Error('unreachable');
    const outline = machine.trajectory.outline;
    const expected = new Map<string, string[]>();
    for (const served of [...machine.workItems.items].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      if (served.status === 'closed') continue;
      const keys = [
        ...(outline.parents[served.id] ?? []).map((id) => `group-p-${id}`),
        ...(outline.outsideTracker.includes(served.id) ? ['group-parent-outside-tracker'] : []),
        ...(outline.unobserved.includes(served.id) ? ['group-parent-unobserved'] : []),
      ];
      for (const key of keys.length === 0 ? ['group-no-parent'] : keys) expected.set(key, [...(expected.get(key) ?? []), served.id]);
    }
    const classes = ['group-parent-outside-tracker', 'group-parent-unobserved', 'group-no-parent'];
    const order = [...expected.keys()].sort((a, b) => {
      const [ra, rb] = [classes.indexOf(a), classes.indexOf(b)];
      return ra - rb || (a < b ? -1 : a > b ? 1 : 0);
    });
    const html = renderTrajectoryPage(page);
    const positions = [...expected.values()].flat();
    expect(positions).toHaveLength(8);
    expect(new Set(positions).size).toBe(7);
    expect(machine.trajectory.grouping?.positions).toBe(positions.length);
    expect(machine.trajectory.renderedCount).toBe(new Set(positions).size);
    expect(machine.trajectory.renderedCount + machine.trajectory.excludedCount).toBe(machine.workItems.items.length);
    expect(machine.trajectory.grouping?.groups.map((group) => [group.anchor, group.onPage])).toEqual(order.map((anchor) => [anchor, expected.get(anchor)]));
    expect(groupOrder(html)).toEqual(order);
    for (const [anchor, ids] of expected) {
      const region = new RegExp(`data-group="${anchor}">([\\s\\S]*?)</li>\\s*</ol>\\s*</li>`).exec(html)?.[1] ?? '';
      expect([...region.matchAll(/data-work-item-id="([^"]+)"/g)].map((match) => match[1]), anchor).toEqual(ids);
    }
    expect(grouped(page, '', 'group=parent&page=1')).toEqual(html);
  });

  it('links the grouped view with its count from the navigation, on the direct and the tailnet path', () => {
    const page = model();
    for (const prefix of ['', '/butlers-syzygy']) {
      const html = renderTrajectoryPage(page, prefix);
      expect(html).toContain(`href="${prefix}/trajectory" aria-current="page">Non-closed items grouped by parent <span data-parity-field="trajectory-view-grouped-count">7</span></a>`);
      expect(grouped(page, prefix)).toContain(`href="${prefix}/trajectory?group=parent&amp;page=1#group-p-bu-epic"`);
    }
  });

  it('puts every item under one Unknown group with its reason when the rows are unread', () => {
    const unread = buildFixtureModel(cleanups, { workItemRows: rows, runDependencyQuery: () => { throw new Error('down'); } });
    const html = grouped(unread);
    expect(groupOrder(html)).toEqual(['group-parent-unknown']);
    expect(html).toContain('<span data-group-reason="dependency-read-failed">The dependency rows were not read. The dependency read failed.</span>');
  });
});

describe('Trajectory answers what changed between two named revisions (T6 S1, syzygy-t3jk.21)', () => {
  const DAY_FROM = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const WEEK_FROM = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const mounts = [
    { path: TRAJECTORY_HUMAN_PATH, host: '127.0.0.1:7478', prefix: '' },
    { path: TRAJECTORY_HUMAN_PATH, host: 'tzeusy.parrot-hen.ts.net', prefix: '/butlers-syzygy' },
    { path: TRAJECTORY_TAILNET_PATH, host: 'tzeusy.parrot-hen.ts.net', prefix: '/butlers-syzygy' },
  ] as const;
  const getChanged = (model: PocModel, { path, host }: (typeof mounts)[number], query: string) => {
    const route = pocRoutes(() => model).find((candidate) => candidate.path === path && candidate.method === 'GET')!;
    return route.handle({ request: { method: 'GET', path, query: new URLSearchParams(query), headers: { host } } });
  };
  const diffRow = (w: string, diff_type: string, from_id: string | null, to_id: string | null, from_status: string | null, to_status: string | null) =>
    ({ w, diff_type, from_id, to_id, from_status, to_status, n: null });
  const tally = (w: string, diff_type: string, n: number) => ({ w, diff_type, from_id: null, to_id: null, from_status: null, to_status: null, n });
  const outside = (w: string, n: number) => [tally(w, 'outside-prefix', n), tally(w, 'merges', 0), tally(w, 'inverted', 0)];
  function history(dayRows: readonly Record<string, unknown>[], weekRows: readonly Record<string, unknown>[] = outside('week', 0)) {
    return (sql: string): string => sql.includes('dolt_diff(')
      ? JSON.stringify([...dayRows, ...weekRows])
      : JSON.stringify([{
        revision: FIXTURE_DOLT_REVISION, revision_at: '2026-08-30T11:58:00.000Z',
        day_from: DAY_FROM, day_at: '2026-08-29T10:00:00.000Z', week_from: WEEK_FROM, week_at: '2026-08-23T10:00:00.000Z',
      }]);
  }
  const DAY = [
    diffRow('day', 'modified', 'bu-closed-recent', 'bu-closed-recent', 'open', 'closed'),
    diffRow('day', 'added', null, 'bu-open1', null, 'open'),
    diffRow('day', 'removed', 'bu-gone', null, 'blocked', null),
    diffRow('day', 'modified', 'bu-progress1', 'bu-progress1', 'in_progress', 'in_progress'),
    ...outside('day', 2),
  ];
  const model = () => buildFixtureModel(cleanups, { runHistoryQuery: history(DAY) });
  const route = (page: PocModel, query: string, prefix = ''): string => {
    const html = renderTrajectoryRoute(page, prefix, undefined, new URLSearchParams(query));
    if (typeof html !== 'string') throw new Error(`refused: ${JSON.stringify(html)}`);
    return html;
  };

  it('states the day window by default: both revisions, counts per kind, and each changed item', () => {
    const body = answerBody(renderTrajectoryPage(model()), 'changed');
    expect(body).toContain(`revision <code data-parity-field="answer-changed-from" data-revision="${DAY_FROM}">aaaaaaaa</code> (<time datetime="2026-08-29T10:00:00.000Z">2026-08-29T10:00:00.000Z</time>)`);
    expect(body).toContain(`the observed revision <code data-parity-field="answer-changed-to" data-revision="${FIXTURE_DOLT_REVISION}">12345678</code>`);
    expect(body).toContain('<span data-parity-field="answer-changed-total">3</span> items changed state (<span data-parity-field="answer-changed-added">1</span> added, <span data-parity-field="answer-changed-closed">1</span> closed, <span data-parity-field="answer-changed-reopened">0</span> reopened, <span data-parity-field="answer-changed-re-stated">0</span> re-stated, <span data-parity-field="answer-changed-removed">1</span> removed).');
    expect(body).toContain('<span data-parity-field="answer-changed-updated-only">1</span> more were updated without a status change, and <span data-parity-field="answer-changed-outside-prefix">2</span> changed rows are outside');
    expect([...body.matchAll(/data-change-id="([^"]+)"/g)].map((match) => match[1])).toEqual(['bu-closed-recent', 'bu-gone', 'bu-open1']);
    // A served item links to its card; a removed one is named, never linked.
    expect(body).toContain('<li data-change-kind="closed" data-change-id="bu-closed-recent"><span class="wi-ref" data-title-of="bu-closed-recent"><a href="/trajectory?page=1#workitem-bu-closed-recent"><code>bu-closed-recent</code></a> <bdi class="wi-ref-name" data-parity-field="work-item-ref-title">fixture item bu-closed-recent</bdi></span> closed (<code>open</code> → <code>closed</code>) · closed <time datetime="2026-08-07T00:00:00Z">2026-08-07T00:00:00Z</time> · Landing: Unknown, no commit names it</li>');
    // syzygy-oj20.13: an item that did not end closed carries its last update.
    expect(body).toContain('added (— → <code>open</code>) · updated <time datetime="2026-08-02T00:00:00Z">2026-08-02T00:00:00Z</time></li>');
    expect(body).toContain('<li data-change-kind="removed" data-change-id="bu-gone"><code>bu-gone</code> removed (<code>blocked</code> → —)</li>');
    expect(body).not.toMatch(/\b(velocity|per day|progress|done|productivity)\b|%/i);
    // syzygy-oj20.13: the period in the reader's terms, and what ended closed.
    expect(body).toContain('<span data-change-period="day">This is the change over the 24 hours ending at the observation instant <time datetime="2026-08-30T12:00:00Z">2026-08-30T12:00:00Z</time>: the start revision is the tracker\'s newest at or before <time datetime="2026-08-29T12:00:00.000Z">2026-08-29T12:00:00.000Z</time>, so the tracker did not change between that revision and the start of the period.</span>');
    expect(body).toContain('<span data-change-ended-closed="1">1 of the changed items ended <code>closed</code>: 1 closed and 0 added already closed. A commit names 0 of them (naming convention); where the other 1 landed is Unknown.</span>');
  });

  it('states the week window as 7 days, counts an item added already closed, and says nothing of a period it cannot bound (syzygy-oj20.13)', () => {
    const WEEK = [
      diffRow('week', 'added', null, 'bu-closed-recent', null, 'closed'),
      diffRow('week', 'modified', 'bu-closed-old', 'bu-closed-old', 'open', 'closed'),
      ...outside('week', 0),
    ];
    const page = buildFixtureModel(cleanups, { runHistoryQuery: history(DAY, WEEK) });
    const week = answerBody(route(page, 'changed=week'), 'changed');
    expect(week).toContain('<span data-change-period="week">This is the change over the 7 days ending at the observation instant <time datetime="2026-08-30T12:00:00Z">2026-08-30T12:00:00Z</time>: the start revision is the tracker\'s newest at or before <time datetime="2026-08-23T12:00:00.000Z">');
    expect(week).toContain('<span data-change-ended-closed="2">2 of the changed items ended <code>closed</code>: 1 closed and 1 added already closed.');
    expect(week).toContain('added (— → <code>closed</code>) · closed <time datetime="2026-08-07T00:00:00Z">');
    // The since-last window is Unknown here, and an Unknown window states no period.
    expect(answerBody(route(page, 'changed=since-last'), 'changed')).not.toContain('data-change-period');
    // A window where nothing ended closed says nothing about closures.
    const none = buildFixtureModel(cleanups, { runHistoryQuery: history([diffRow('day', 'added', null, 'bu-open1', null, 'open'), ...outside('day', 0)]) });
    expect(answerBody(renderTrajectoryPage(none), 'changed')).not.toContain('data-change-ended-closed');
  });

  it('matches the served machine answer count for count and item for item', async () => {
    const page = model();
    const served = await servedAnswer(page);
    const changed = served.trajectory.answers.find((answer) => answer.id === 'changed');
    if (changed === undefined || !('windows' in changed) || changed.windows[0]?.kind !== 'observed') throw new Error('unreachable');
    const day = changed.windows[0];
    const body = answerBody(renderTrajectoryPage(page), 'changed');
    const field = (name: string) => /data-parity-field="([^"]+)"[^>]*>([^<]*)</g;
    const values = new Map([...body.matchAll(field(''))].map((match) => [match[1], match[2]]));
    expect(Number(values.get('answer-changed-total'))).toBe(day.facts.length);
    for (const kind of ['added', 'closed', 'reopened', 're-stated', 'removed'] as const) expect(Number(values.get(`answer-changed-${kind}`)), kind).toBe(day.counts[kind]);
    expect(Number(values.get('answer-changed-updated-only'))).toBe(day.updatedWithoutStatusChange);
    expect(Number(values.get('answer-changed-outside-prefix'))).toBe(day.outsidePrefix);
    // R-T6S1-CHANGES-1 F3: both revisions and instants, and every window's link figure.
    for (const [field, point] of [['answer-changed-from', day.from], ['answer-changed-to', day.to]] as const) {
      expect(body).toContain(`data-parity-field="${field}" data-revision="${point.revision}">${point.revision.slice(0, 8)}</code> (<time datetime="${point.at}">`);
    }
    const figures = new Map([...body.matchAll(/data-parity-field="answer-changed-([a-z-]+)-count">([^<]*(?:<code>[^<]*<\/code>)?)/g)].map((match) => [match[1], match[2]]));
    expect([...figures]).toEqual(changed.windows.map((window) => [window.window, window.kind === 'observed' ? `${window.facts.length} changed` : `Unknown: <code>${window.reason}</code>`]));
    const facts = [...body.matchAll(/<li data-change-kind="([^"]+)" data-change-id="([^"]+)">([^]*?)<\/li>/g)]
      .map(([, kind, id, item]) => {
        // The transition, then where the item stands now (syzygy-oj20.13).
        const statuses = /\((?:<code>([^<]+)<\/code>|—) → (?:<code>([^<]+)<\/code>|—)\)(?: · [^]*)?$/.exec(item!);
        if (statuses === null) throw new Error(`missing status transition for ${id}`);
        return { id, kind, from: statuses[1] ?? null, to: statuses[2] ?? null };
      });
    expect(facts).toEqual(day.facts);
    expect(served.unknownSubjects.find((entry) => entry.id === 'region:trajectory-changed')?.epistemic).toMatchObject({
      label: 'Unknown',
      reason: "What changed is answered from the tracker's own history between two named revisions, where it can be read; the since-last-evaluation window is Unknown because no previous evaluation's work-item revision is recorded, so there is no start to diff from. An Unknown window is never a zero.",
    });
  });

  it('switches window by the changed parameter, keeping the default selection, and links each window', () => {
    const page = model();
    const week = route(page, 'changed=week');
    expect(answerBody(week, 'changed')).toContain(`data-revision="${WEEK_FROM}"`);
    expect(answerBody(week, 'changed')).toContain('<span data-parity-field="answer-changed-total">0</span> items changed state');
    expect(answerBody(week, 'changed')).toContain('No item changed state between these revisions: an observed zero.');
    // A changed window by itself keeps the default outline.
    expect(week).toContain(renderTrajectoryPage(page).match(/<p class="scope-statement[\s\S]*?<\/p>/)![0]);
    const links = [...answerBody(renderTrajectoryPage(page), 'changed').matchAll(/<a data-change-window-link="([^"]+)" href="([^"]+)"/g)].map((match) => [match[1], match[2]]);
    expect(links).toEqual([['week', '/trajectory?changed=week#answers-heading'], ['since-last', '/trajectory?changed=since-last#answers-heading']]);
    // With a view, the window link keeps it.
    expect(answerBody(route(page, 'status=open&changed=week'), 'changed')).toContain('href="/trajectory?status=open&amp;changed=day&amp;page=1#answers-heading"');
    expect(answerBody(route(page, 'changed=week', '/butlers-syzygy'), 'changed')).toContain('href="/butlers-syzygy/trajectory?changed=day#answers-heading"');
  });

  it('keeps every Unknown window\'s reason and route on a page showing an observed window (R-T6S1-CHANGES-1 F2)', () => {
    const body = answerBody(renderTrajectoryPage(model()), 'changed');
    expect(body).toContain('Since the last evaluation (<span data-parity-field="answer-changed-since-last-count">Unknown: <code>no-previous-evaluation-recorded</code></span>)');
    expect(body).toContain('data-parity-field="answer-changed-disclosure" data-unknown-disclosure="region:trajectory-changed" data-unknown-reason="source-uncaptured-or-unreachable"');
    expect(body.replace(/<[^>]+>/g, '')).toContain('Route: Repair the observer/source; new snapshot.');
  });

  it('renders an Unknown window with its reason and the disclosure, never a zero', () => {
    const body = answerBody(route(model(), 'changed=since-last'), 'changed');
    expect(body).toContain('Since the last evaluation: Unknown, because no previous evaluation&#39;s work-item revision is recorded, so there is no start to diff from (<code data-parity-field="answer-changed-reason">no-previous-evaluation-recorded</code>); never a zero.');
    expect(body).toContain('data-unknown-disclosure="region:trajectory-changed"');
    expect(body).toContain('Since the last evaluation (<span data-parity-field="answer-changed-since-last-count">Unknown: <code>no-previous-evaluation-recorded</code></span>)');
  });

  it('reads the history once per observation, never per render (R-T6S1-CHANGES-1 note 5)', () => {
    const calls: string[] = [];
    const read = history(DAY);
    const page = buildFixtureModel(cleanups, { runHistoryQuery: (sql) => { calls.push(sql); return read(sql); } });
    expect(calls).toHaveLength(2);
    for (const query of ['', 'changed=week', 'changed=since-last', 'status=open&changed=day']) route(page, query);
    expect(calls).toHaveLength(2);
  });

  it('serves the changed-window links and typed HTTP 400 on each mount', async () => {
    const page = model();
    for (const mount of mounts) {
      const invalid = await getChanged(page, mount, 'changed=month');
      expect(invalid.status).toBe(400);
      expect(JSON.parse(invalid.body)).toEqual({
        refused: 'trajectory-view-parameter', parameter: 'changed', reason: 'unknown-value', allowed: ['day', 'week', 'since-last'],
      });
      const week = await getChanged(page, mount, 'changed=week');
      expect(week.status).toBe(200);
      expect(answerBody(week.body, 'changed')).toContain(`href="${mount.prefix}/trajectory?changed=day#answers-heading"`);
    }
  });

  it('lists at most 250 changed items and measures complete served pages below half the byte ceiling', async () => {
    const ids = Array.from({ length: 260 }, (_, i) => `bu-n${String(i).padStart(3, '0')}`);
    const many = (window: string) => ids.map((id) => diffRow(window, 'added', null, id, null, 'open'));
    const page = buildFixtureModel(cleanups, {
      workItemRows: ids.map((id) => fixtureWorkItemRow(id, 'open', '2026-08-29T12:00:00Z', '2026-08-29T12:00:00Z', null)),
      runHistoryQuery: history([...many('day'), ...outside('day', 0)], [...many('week'), ...outside('week', 0)]),
    });
    const body = answerBody(renderTrajectoryPage(page), 'changed');
    expect(body.match(/data-change-id=/g)).toHaveLength(250);
    expect(body).toContain('<span data-parity-field="answer-changed-unlisted">10</span> more changed items are not listed here; the machine answer lists every one.');
    const changed = page.trajectory.kind === 'observed' ? page.trajectory.answers.find((answer) => answer.id === 'changed') : undefined;
    if (changed === undefined || !('windows' in changed) || changed.windows[0]?.kind !== 'observed') throw new Error('unreachable');
    expect(changed.windows[0].facts.length - 250).toBe(10);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const earlier = Date.parse('2026-11-24T17:00:00Z');
      const later = Date.parse('2027-01-01T00:00:00Z');
      vi.setSystemTime(earlier);
      expect(Date.now()).toBe(earlier);
      const first = await getChanged(page, mounts[0], 'changed=day');
      vi.setSystemTime(later);
      expect(Date.now()).toBe(later);
      const second = await getChanged(page, mounts[0], 'changed=day');
      expect(first.status).toBe(200);
      expect(second).toEqual(first);
    } finally {
      vi.useRealTimers();
    }
    const bytes: number[] = [];
    for (const mount of mounts) {
      for (const window of ['day', 'week', 'since-last']) {
        const selections = [`changed=${window}`, `page=1&changed=${window}`];
        for (const selection of selections) {
          const response = await getChanged(page, mount, selection);
          expect(response.status).toBe(200);
          bytes.push(Buffer.byteLength(response.body, 'utf8'));
        }
      }
    }
    const largest = Math.max(...bytes);
    expect(bytes).toHaveLength(18);
    expect(largest).toBeLessThan(PWB_RESOURCE_LIMITS.maxHumanResponseBytes / 2);
    console.info(`Trajectory change fixture served ${bytes.length} pages, largest ${largest} UTF-8 bytes`);
  });
});

// POC-REQ-063 (syzygy-t3jk.24): every Trajectory list that names a served
// item names it with its title as the policy served it, through one helper.
describe('Every Trajectory list names an item with its screened title (POC-REQ-063, syzygy-t3jk.24)', () => {
  const instant = '2026-08-29T12:00:00Z';
  const revision = FIXTURE_DOLT_REVISION;
  const SECRET = 'password=LISTMARKERsecret1';
  const ACTIVE = '<script>LISTMARKERactive2</script>';
  // The 60th code unit is the high half of U+1F600, so the clip ends at 59.
  const PAIR = `${'L'.repeat(59)}\u{1F600} LISTTAILpair3`;
  const LONG = `&${'M'.repeat(59)}LISTTAILlong4`;
  const MARKERS = ['LISTMARKERsecret1', 'LISTMARKERactive2', 'LISTTAILpair3', 'LISTTAILlong4'];
  const row = (id: string, title: unknown) => ({ ...fixtureWorkItemRow(id, 'open', instant, instant, null), title });
  const rows = [
    row('bu-epic', 'Epic & "plan" \'one\''), row('bu-mid', SECRET), row('bu-twin', PAIR),
    row('bu-blocked', 'Blocked one'), row('bu-act', ACTIVE), row('bu-long', LONG), row('bu-none', null),
  ];
  const parentEdge = (child: string, parent: string) =>
    ({ issue_id: child, depends_on_issue_id: parent, type: 'parent-child', has_external: 0, has_wisp: 0, revision: null });
  const blockEdge = (blocked: string, blocker: string) =>
    ({ issue_id: blocked, depends_on_issue_id: blocker, type: 'blocks', has_external: 0, has_wisp: 0, revision: null });
  const edges = [
    { revision, issue_id: null, depends_on_issue_id: null, type: null, has_external: null, has_wisp: null },
    parentEdge('bu-mid', 'bu-epic'), parentEdge('bu-twin', 'bu-epic'), parentEdge('bu-twin', 'bu-mid'),
    blockEdge('bu-blocked', 'bu-act'), blockEdge('bu-blocked', 'bu-long'), blockEdge('bu-blocked', 'bu-none'), blockEdge('bu-blocked', 'bu-twin'),
  ];
  const diffRow = (diff_type: string, from_id: string | null, to_id: string | null, from_status: string | null, to_status: string | null) =>
    ({ w: 'day', diff_type, from_id, to_id, from_status, to_status, n: null });
  const tallies = (w: string) => ['outside-prefix', 'merges', 'inverted'].map((diff_type) =>
    ({ w, diff_type, from_id: null, to_id: null, from_status: null, to_status: null, n: 0 }));
  const historyOf = (day: readonly Record<string, unknown>[]) => (sql: string): string => sql.includes('dolt_diff(')
    ? JSON.stringify([...day, ...tallies('day'), ...tallies('week')])
    : JSON.stringify([{
      revision, revision_at: '2026-08-30T11:58:00.000Z',
      day_from: 'a'.repeat(32), day_at: '2026-08-29T10:00:00.000Z', week_from: 'b'.repeat(32), week_at: '2026-08-23T10:00:00.000Z',
    }]);
  const DAY = [
    diffRow('added', null, 'bu-mid', null, 'open'), diffRow('added', null, 'bu-twin', null, 'open'),
    diffRow('added', null, 'bu-epic', null, 'open'), diffRow('removed', 'bu-gone', null, 'open', null),
  ];
  const model = () => buildFixtureModel(cleanups, {
    workItemRows: rows, runDependencyQuery: () => JSON.stringify(edges), runHistoryQuery: historyOf(DAY),
  });
  const machine = async (page: PocModel): Promise<string> => {
    const route = pocRoutes(() => page).find((candidate) => candidate.path === '/api/poc')!;
    const response = await route.handle({ request: { method: 'GET', path: '/api/poc', query: new URLSearchParams(), headers: {} } });
    expect(response.status).toBe(200);
    return response.body as string;
  };
  // Each list reference: the item it names and what its title part renders.
  const REF = /data-title-of="([^"]+)">(?:(?!data-title-of=)[\s\S])*?(?:<bdi class="wi-ref-name" data-parity-field="work-item-ref-title"( data-title-clipped="60")?>([^<]*)<\/bdi>(…?)|data-parity-field="work-item-ref-title" data-unknown-ref="region:work-item-titles" data-unknown-reason="excluded-content">Title: withheld \(([a-z-]+)\) <a class="mark-ref" href="#n-titles")/g;
  const refs = (html: string) => [...html.matchAll(REF)].map((match) => ({
    id: match[1], shown: match[3] === undefined ? `withheld ${match[5]}` : `${match[3]}${match[4]}`, clipped: match[2] !== undefined,
  }));
  // Typed by hand: the escaped admitted text (clipped where long) or the reason.
  const EXPECTED: Record<string, { shown: string; clipped: boolean }> = {
    'bu-epic': { shown: 'Epic &amp; &quot;plan&quot; &#39;one&#39;', clipped: false },
    'bu-mid': { shown: 'withheld secret-matched', clipped: false },
    'bu-twin': { shown: `${'L'.repeat(59)}…`, clipped: true },
    'bu-blocked': { shown: 'Blocked one', clipped: false },
    'bu-act': { shown: 'withheld active-content', clipped: false },
    'bu-long': { shown: `&amp;${'M'.repeat(59)}…`, clipped: true },
    'bu-none': { shown: 'withheld unclassifiable', clipped: false },
  };
  const pages = (page: PocModel) => [renderTrajectoryPage(page), trajectoryView(page, 'group=parent')];

  it('names every served item each list mentions with its title as served, on the default and grouped pages', () => {
    const [plain, grouped] = pages(model());
    // The default page is the grouped outline: the changed list (bu-epic,
    // bu-mid, bu-twin; bu-gone is removed), the two parent headings, what
    // bu-mid sits under, then the blocked card's four blockers. Between the
    // changed list and the headings sits the ready order (syzygy-oj20.13):
    // six ready items of one priority and one created instant, so by id.
    const order = ['bu-epic', 'bu-mid', 'bu-twin', 'bu-act', 'bu-epic', 'bu-long', 'bu-mid', 'bu-none', 'bu-twin', 'bu-epic', 'bu-mid', 'bu-epic', 'bu-act', 'bu-long', 'bu-none', 'bu-twin'];
    expect(refs(plain!).map((ref) => ref.id)).toEqual(order);
    expect(refs(grouped!).map((ref) => ref.id)).toEqual(order);
    for (const html of [plain!, grouped!]) {
      for (const ref of refs(html)) expect({ shown: ref.shown, clipped: ref.clipped }).toEqual(EXPECTED[ref.id!]);
      // No list names a served item by its identifier alone.
      for (const attribute of ['data-blocker-id', 'data-group-parent', 'data-group-under']) {
        const named = [...html.matchAll(new RegExp(`<a ${attribute}="([^"]+)"`, 'g'))].map((match) => match[1]);
        const titled = [...html.matchAll(new RegExp(`data-title-of="([^"]+)"><a ${attribute}="\\1"`, 'g'))].map((match) => match[1]);
        expect(titled).toEqual(named);
      }
    }
    expect(grouped).toContain('Parent <span class="wi-ref" data-title-of="bu-epic"><a data-group-parent="bu-epic"');
    expect(grouped).toContain('The parent sits under <span class="wi-ref" data-title-of="bu-epic"><a data-group-under="bu-epic"');
  });

  it('names a removed item in the changed list by its identifier alone', () => {
    const [plain] = pages(model());
    expect(answerBody(plain!, 'changed')).toContain('<li data-change-kind="removed" data-change-id="bu-gone"><code>bu-gone</code> removed (<code>open</code> → —)</li>');
    expect(plain).not.toContain('data-title-of="bu-gone"');
  });

  it('serves the same titles in the machine answer, and no withheld text on either channel', async () => {
    const page = model();
    const body = await machine(page);
    const served = JSON.parse(body) as PocModel;
    if (served.workItems.kind !== 'observed') throw new Error('expected observed work items');
    const titles = Object.fromEntries(served.workItems.items.map((item) => [item.id, item.title]));
    expect(titles['bu-epic']).toEqual({ text: 'Epic & "plan" \'one\'' });
    expect(titles['bu-twin']).toEqual({ text: PAIR });
    expect(titles['bu-long']).toEqual({ text: LONG });
    expect(titles['bu-blocked']).toEqual({ text: 'Blocked one' });
    expect([titles['bu-mid'], titles['bu-act'], titles['bu-none']].map((title) => title && 'withheld' in title ? title.withheld : null))
      .toEqual(['secret-matched', 'active-content', 'unclassifiable']);
    for (const marker of MARKERS.slice(0, 2)) expect(body).not.toContain(marker);
    for (const html of pages(page)) {
      for (const marker of MARKERS.slice(0, 2)) expect(html).not.toContain(marker);
    }
  });

  it('clips a long title in a list at 60 code units, never inside a surrogate pair, and shows it whole on its card', () => {
    for (const html of pages(model())) {
      expect(cardBody(html, 'bu-twin')).toContain(`<bdi class="wi-name" data-parity-field="work-item-title">${PAIR}</bdi>`);
      expect(cardBody(html, 'bu-long')).toContain(`<bdi class="wi-name" data-parity-field="work-item-title">&amp;${LONG.slice(1)}</bdi>`);
      // The tails appear only on the cards, never in a list.
      expect(html.split('LISTTAILpair3').length - 1).toBe(html.split('data-work-item-id="bu-twin"').length - 1);
      expect(html.split('LISTTAILlong4').length - 1).toBe(html.split('data-work-item-id="bu-long"').length - 1);
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(html)).toBe(false);
    }
  });

  it('states a withheld title in a list as its Unknown, referring to the one titles disclosure', () => {
    const [plain] = pages(model());
    const blockers = cardBody(plain!, 'bu-blocked');
    expect(blockers).toContain('<span class="wi-ref" data-title-of="bu-act"><a data-blocker-id="bu-act"');
    expect(blockers).toContain('Title: withheld (active-content) <a class="mark-ref" href="#n-titles" aria-describedby="n-titles">reason and route</a>');
    expect(plain).toContain('<span data-parity-field="titles-unknown-count">3</span>');
  });

  // Review note 6 of R-T5S1-TITLES-1: a grouped page repeats the card of an
  // item under two parents. This fixture gives every title the most bytes
  // escaping can make (500 `"`), every item two parents and three blockers,
  // and a full changed list. It measures that fan-in, not a bound: blockers
  // per card are unbounded (syzygy-262m). Since syzygy-t3jk.26 every card
  // also lists its three-commit cap and a remainder: 1,917,287 bytes at most
  // (91.4%), 130 KB more than without commits.
  it('keeps a page of most-escaped titles with two parents, three blockers and three commits per item under 95% of the human response ceiling', async () => {
    const worst = '"'.repeat(500);
    const ids = Array.from({ length: 260 }, (_, index) => `bu-w${String(index).padStart(3, '0')}`);
    const parents = ids.slice(0, 10);
    const children = ids.slice(10);
    const dependencyRows = [
      { revision, issue_id: null, depends_on_issue_id: null, type: null, has_external: null, has_wisp: null },
      ...children.flatMap((id, index) => [
        parentEdge(id, parents[index % 10]!), parentEdge(id, parents[(index + 1) % 10]!),
        blockEdge(id, ids[(index + 11) % 260]!), blockEdge(id, ids[(index + 12) % 260]!), blockEdge(id, ids[(index + 13) % 260]!),
      ]),
    ];
    // syzygy-t3jk.26: four commits name every item, so every card lists
    // its three-commit cap and a remainder (POC-REQ-065).
    const repo = fixtureRepoWithGit(cleanups);
    for (let index = 0; index < 4; index += 1) {
      execFileSync('git', ['-C', repo.repoRoot, 'commit', '-q', '--allow-empty', '-m', ids.join(' ')]);
    }
    const head = execFileSync('git', ['-C', repo.repoRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const page = buildFixtureModel(cleanups, {
      fixtureRepo: { repoRoot: repo.repoRoot, revision: head },
      workItemRows: ids.map((id) => row(id, worst)),
      runDependencyQuery: () => JSON.stringify(dependencyRows),
      runHistoryQuery: historyOf(ids.map((id) => diffRow('added', null, id, null, 'open'))),
    });
    const sizes: Record<string, number> = {};
    for (const query of ['', 'group=parent', 'group=parent&page=2', 'page=1', 'page=2']) {
      const route = pocRoutes(() => page).find((candidate) => candidate.path === TRAJECTORY_HUMAN_PATH && candidate.method === 'GET')!;
      const response = await route.handle({ request: { method: 'GET', path: TRAJECTORY_HUMAN_PATH, query: new URLSearchParams(query), headers: { host: '127.0.0.1:7478' } } });
      expect(response.status).toBe(200);
      sizes[query === '' ? 'default' : query] = Buffer.byteLength(response.body as string, 'utf8');
    }
    process.stdout.write(`[T5 S2 + T10 S2 worst list-title page bytes] ${JSON.stringify(sizes)}\n`);
    expect(page.commitJoins.kind === 'observed' && page.commitJoins.items.length).toBe(260);
    expect(Math.max(...Object.values(sizes))).toBeLessThan(PWB_RESOURCE_LIMITS.maxHumanResponseBytes * 0.95);
  });
});

// POC-REQ-064 (syzygy-t3jk.25): the observation joins served items to the
// observed repository's commits by exact identifier tokens, read from the
// observed revision in the same pass; the machine answer keeps no subject.
describe('Commit joins in the observation (POC-REQ-064, syzygy-t3jk.25)', () => {
  it('serves the commits that name a served item, read from a real repository at the observed revision', async () => {
    const repo = fixtureRepoWithGit(cleanups);
    const git = (...args: string[]) => execFileSync('git', ['-C', repo.repoRoot, ...args], { encoding: 'utf8' }).trim();
    git('commit', '-q', '--allow-empty', '-m', 'Land the card [bu-open1] JOINMARKERone');
    const named = git('rev-parse', 'HEAD');
    git('commit', '-q', '--allow-empty', '-m', 'Unrelated chore JOINMARKERtwo');
    const revision = git('rev-parse', 'HEAD');
    // A commit after the observed revision is never read.
    git('commit', '-q', '--allow-empty', '-m', 'Later work [bu-progress1] JOINMARKERthree');
    const model = buildFixtureModel(cleanups, { fixtureRepo: { repoRoot: repo.repoRoot, revision } });
    const route = pocRoutes(() => model).find((candidate) => candidate.path === '/api/poc')!;
    const response = await route.handle({ request: { method: 'GET', path: '/api/poc', query: new URLSearchParams(), headers: {} } });
    expect(response.status).toBe(200);
    const body = response.body as string;
    const joins = (JSON.parse(body) as PocModel).commitJoins;
    if (joins.kind !== 'observed') throw new Error(`expected observed joins, got ${JSON.stringify(joins)}`);
    expect([joins.revision, joins.read, joins.joined, joins.unjoined, joins.truncated]).toEqual([revision, 3, 1, 2, false]);
    expect(joins.items).toHaveLength(1);
    expect(joins.items[0]!.id).toBe('bu-open1');
    expect(joins.items[0]!.commits.map((commit) => commit.hash)).toEqual([named]);
    expect(body).not.toContain('JOINMARKER');
    expect(body).not.toContain('Land the card');
    expect(renderTrajectoryPage(model)).not.toContain('JOINMARKER');
  });
});

// POC-REQ-065 (syzygy-t3jk.26): closed work that landed reads apart from
// closed work with no landing, by the commit join (POC-REQ-064) alone.
describe('Closed items by landing (POC-REQ-065, syzygy-t3jk.26)', () => {
  const VERDICT = /\b(?:done|complete|completed|shipped|delivered)\b/i;

  function namingRepo() {
    const repo = fixtureRepoWithGit(cleanups);
    const git = (...args: string[]) => execFileSync('git', ['-C', repo.repoRoot, ...args], { encoding: 'utf8' }).trim();
    git('commit', '-q', '--allow-empty', '-m', 'Land the recent closure [bu-closed-recent] LANDMARKERone');
    const closedHash = git('rev-parse', 'HEAD');
    git('commit', '-q', '--allow-empty', '-m', 'Progress on bu-open1 LANDMARKERtwo');
    const openHash = git('rev-parse', 'HEAD');
    return { repo, git, closedHash, openHash, revision: openHash };
  }

  async function machine(model: PocModel): Promise<PocModel> {
    const route = pocRoutes(() => model).find((candidate) => candidate.path === '/api/poc')!;
    const response = await route.handle({ request: { method: 'GET', path: '/api/poc', query: new URLSearchParams(), headers: {} } });
    return JSON.parse(response.body as string) as PocModel;
  }

  function card(html: string, id: string): string {
    const start = html.indexOf(`data-work-item-id="${id}"`);
    if (start === -1) throw new Error(`no card for ${id}`);
    return html.slice(start, html.indexOf('</li>', start));
  }

  it('shows, for an item that ended closed in the window, the newest commit that names it (syzygy-oj20.13)', () => {
    const { repo, git } = namingRepo();
    git('commit', '-q', '--allow-empty', '-m', 'Follow up the recent closure [bu-closed-recent]');
    const closedHash = git('rev-parse', 'HEAD');
    const revision = closedHash;
    const tally = (diff_type: string) => ({ w: 'day', diff_type, from_id: null, to_id: null, from_status: null, to_status: null, n: 0 });
    const closedIn = (id: string) => ({ w: 'day', diff_type: 'modified', from_id: id, to_id: id, from_status: 'open', to_status: 'closed', n: null });
    const runHistoryQuery = (sql: string): string => sql.includes('dolt_diff(')
      ? JSON.stringify([closedIn('bu-closed-recent'), closedIn('bu-closed-old'), tally('outside-prefix'), tally('merges'), tally('inverted')])
      : JSON.stringify([{ revision: FIXTURE_DOLT_REVISION, revision_at: '2026-08-30T11:58:00.000Z', day_from: 'a'.repeat(32), day_at: '2026-08-29T10:00:00.000Z', week_from: null, week_at: null }]);
    const model = buildFixtureModel(cleanups, { fixtureRepo: { repoRoot: repo.repoRoot, revision }, runHistoryQuery });
    const body = answerBody(renderTrajectoryPage(model), 'changed');
    expect(body).toContain('2 of the changed items ended <code>closed</code>: 2 closed and 0 added already closed. A commit names 1 of them (naming convention); where the other 1 landed is Unknown.');
    expect(body).toMatch(new RegExp(`data-change-id="bu-closed-recent">[^]*?</span> closed \\(<code>open</code> → <code>closed</code>\\) · closed <time [^>]*>[^<]*</time> · named by commit <code>${closedHash.slice(0, 12)}</code> [^<]+ \\(naming convention\\)</li>`));
    expect(body).toMatch(/data-change-id="bu-closed-old">[^]*? · Landing: Unknown, no commit names it<\/li>/);
    expect(body).not.toMatch(VERDICT);
  });

  it('counts closed items merged by naming convention apart from closed items no commit names, on both channels', async () => {
    const { repo, closedHash, revision } = namingRepo();
    const model = buildFixtureModel(cleanups, { fixtureRepo: { repoRoot: repo.repoRoot, revision } });
    const served = await machine(model);
    const remains = served.trajectory.answers.find((answer) => answer.id === 'remains');
    expect(remains && 'closedLanding' in remains ? remains.closedLanding : null).toEqual({
      state: 'observed', closed: 2, mergedByConvention: 1, noNamingCommitRead: 1,
      basis: 'naming-convention', fidelity: 'reduced-fidelity', commitsRead: 3, historyTruncated: false,
    });
    const html = trajectoryView(model, 'status=closed');
    expect(html).toContain('data-parity-field="answer-remains-closed-landing-closed">2</span> closed items, <span data-parity-field="answer-remains-closed-landing-merged">1</span> are merged by naming convention');
    expect(html).toContain('data-parity-field="answer-remains-closed-landing-none">1</span> are closed with no commit that names them, so where they landed is Unknown.');
    expect(html).toContain('id="n-landing-unnamed"');
    const subject = served.unknownSubjects.find((entry) => entry.id === 'region:trajectory-landing-unnamed');
    expect([subject?.epistemic.closedReason, subject?.epistemic.reason]).toEqual(['missing-evidence', "1 closed items have no commit that names them, so where each landed is Unknown: no commit subject carries the item's identifier as an exact token, and the join is never fuzzy-matched (RFC4-22); the observed revision's whole history (3 commits) was read. A commit that names the item resolves it."]);
    expect(html).toContain("The observed revision's whole history was read (<span data-parity-field=\"answer-remains-closed-landing-read\">3</span> commits).");
    const merged = card(html, 'bu-closed-recent');
    expect(merged).toContain('data-landing="merged-by-convention">Merged (by naming convention, reduced fidelity)</span>');
    expect(merged).toContain(`<code data-parity-field="work-item-commit">${closedHash.slice(0, 12)}</code>`);
    expect(merged).toContain('data-parity-field="work-item-commit-count">1</span> commits name it (naming convention), newest first:');
    const unnamed = card(html, 'bu-closed-old');
    expect(unnamed).toContain('class="epistemic epistemic-unknown wi-landing" data-parity-field="work-item-landing" data-landing="no-naming-commit-read" data-unknown-ref="region:trajectory-landing-unnamed" data-unknown-reason="missing-evidence">Landing: Unknown, no commit names it <a class="mark-ref" href="#n-landing-unnamed"');
    expect(html).not.toContain('LANDMARKER');
    expect(JSON.stringify(served)).not.toContain('LANDMARKER');
  });

  it('lists an open item\'s naming commits without a landing, and never a bare "merged" or a verdict word', async () => {
    const { repo, openHash, revision } = namingRepo();
    const model = buildFixtureModel(cleanups, { fixtureRepo: { repoRoot: repo.repoRoot, revision } });
    const open = card(renderTrajectoryPage(model), 'bu-open1');
    const html = trajectoryView(model, 'status=closed');
    expect(open).toContain(`<code data-parity-field="work-item-commit">${openHash.slice(0, 12)}</code>`);
    expect(open).not.toContain('data-parity-field="work-item-landing"');
    const landings = [...html.matchAll(/data-parity-field="work-item-landing"[^>]*>([^<]*)</g)].map((match) => match[1]!);
    expect(landings.length).toBeGreaterThan(0);
    for (const text of landings) {
      expect(text).not.toMatch(VERDICT);
      if (/merged/i.test(text)) expect(text).toBe('Merged (by naming convention, reduced fidelity)');
    }
    const from = html.indexOf('answer-remains-closed-landing-closed');
    const answer = html.slice(from, html.indexOf('</dd>', from)).replace(/<[^>]*>/g, '');
    expect(answer).not.toMatch(VERDICT);
    expect(answer.match(/merged/gi)).toEqual(['merged']);
    expect(answer).toContain('merged by naming convention');
  });

  it('renders every card\'s landing as the machine answer\'s join and status give it', async () => {
    const { repo, revision } = namingRepo();
    const model = buildFixtureModel(cleanups, { fixtureRepo: { repoRoot: repo.repoRoot, revision } });
    const served = await machine(model);
    if (served.commitJoins.kind !== 'observed' || served.workItems.kind !== 'observed') throw new Error('expected observed');
    const joined = new Set(served.commitJoins.items.map((entry) => entry.id));
    const pages = [renderTrajectoryPage(model), trajectoryView(model, 'status=closed')];
    const cards = pages.flatMap((html) => [...html.matchAll(/data-work-item-id="([^"]+)"/g)].map((match) => [html, match[1]!] as const));
    expect(new Set(cards.map(([, id]) => id)).size).toBe(served.workItems.items.length);
    for (const [html, id] of cards) {
      const item = served.workItems.items.find((entry) => entry.id === id)!;
      const expected = item.status !== 'closed' ? null : joined.has(id) ? 'merged-by-convention' : 'no-naming-commit-read';
      const landing = /data-landing="([^"]+)"/.exec(card(html, id))?.[1] ?? null;
      expect([id, landing]).toEqual([id, expected]);
    }
  });

  it('says a closed item without a naming commit was checked only against the commits read when older history was not read', async () => {
    const { repo, revision } = namingRepo();
    const copy = JSON.parse(JSON.stringify(buildFixtureModel(cleanups, { fixtureRepo: { repoRoot: repo.repoRoot, revision } }))) as PocModel;
    if (copy.commitJoins.kind !== 'observed') throw new Error('expected observed');
    Object.assign(copy.commitJoins, { truncated: true, read: 5000 });
    const remains = copy.trajectory.answers.find((answer) => answer.id === 'remains');
    if (remains === undefined || !('closedLanding' in remains) || remains.closedLanding.state !== 'observed') throw new Error('expected observed');
    Object.assign(remains.closedLanding, { historyTruncated: true, commitsRead: 5000 });
    const html = trajectoryView(copy, 'status=closed');
    expect(card(html, 'bu-closed-old')).toContain('data-landing="no-naming-commit-read" data-unknown-ref="region:trajectory-landing-unnamed" data-unknown-reason="missing-evidence">Landing: Unknown, no commit among the newest 5000 read names it <a');
    expect(html).toContain('Only the newest <span data-parity-field="answer-remains-closed-landing-read">5000</span> commits were read; a commit in older history may name an item counted here as having none.');
    expect(html).not.toContain("whole history was read");
  });

  it('lists at most three of an item\'s naming commits, newest first with their instants, and counts the rest', async () => {
    const repo = fixtureRepoWithGit(cleanups);
    const git = (env: Record<string, string>, ...args: string[]) => execFileSync('git', ['-C', repo.repoRoot, ...args], { encoding: 'utf8', env: { ...process.env, ...env } }).trim();
    const hashes: string[] = [];
    for (let index = 1; index <= 4; index += 1) {
      git({ GIT_COMMITTER_DATE: `2026-11-2${index}T10:00:00Z` }, 'commit', '-q', '--allow-empty', '-m', `Step ${index} [bu-open1]`);
      hashes.unshift(git({}, 'rev-parse', 'HEAD'));
    }
    const model = buildFixtureModel(cleanups, { fixtureRepo: { repoRoot: repo.repoRoot, revision: hashes[0]! } });
    const open = card(renderTrajectoryPage(model), 'bu-open1');
    const listed = [...open.matchAll(/<code data-parity-field="work-item-commit">([0-9a-f]+)<\/code> ([0-9TZ:-]+)/g)].map((match) => [match[1], match[2]]);
    expect(listed).toEqual([
      [hashes[0]!.slice(0, 12), '2026-11-24T10:00:00Z'],
      [hashes[1]!.slice(0, 12), '2026-11-23T10:00:00Z'],
      [hashes[2]!.slice(0, 12), '2026-11-22T10:00:00Z'],
    ]);
    expect(open).toContain('data-parity-field="work-item-commit-count">4</span> commits name it (naming convention), newest first:');
    expect(open).toContain('<span data-parity-field="work-item-commits-unlisted">1</span> more in the machine answer');
  });

  it('is Unknown with its reason and route, never counted, when the history cannot be read', async () => {
    const { repo, git, revision } = namingRepo();
    // Remove the root commit's object: the history walk fails past the tip.
    const root = git('rev-list', '--max-parents=0', 'HEAD');
    rmSync(join(repo.repoRoot, '.git', 'objects', root.slice(0, 2), root.slice(2)));
    const model = buildFixtureModel(cleanups, { fixtureRepo: { repoRoot: repo.repoRoot, revision } });
    const served = await machine(model);
    expect(served.commitJoins).toEqual({ kind: 'unknown', reason: 'commit-history-read-failed' });
    const remains = served.trajectory.answers.find((answer) => answer.id === 'remains');
    expect(remains && 'closedLanding' in remains ? remains.closedLanding : null).toEqual({ state: 'unknown', disclosure: 'region:trajectory-commit-joins', closed: 2 });
    const subject = served.unknownSubjects.find((entry) => entry.id === 'region:trajectory-commit-joins');
    expect(subject?.epistemic.reason).toContain("the observed repository's history could not be read (commit join commit-history-read-failed)");
    const html = trajectoryView(model, 'status=closed');
    expect(html).toContain('id="n-commit-joins"');
    expect(html).toContain('data-parity-field="answer-remains-closed-landing"');
    expect(html).not.toContain('answer-remains-closed-landing-merged');
    const text = html.slice(html.indexOf('answer-remains-closed-landing-closed'), html.indexOf('</dd>', html.indexOf('answer-remains-closed-landing-closed'))).replace(/<[^>]*>/g, '');
    expect(text).not.toMatch(VERDICT);
    for (const said of text.match(/merged[^.]*/gi) ?? []) expect(said).toContain('naming convention');
    // Every card on the default and closed views: closed ones marked and
    // linked to a target on the same page, others unmarked.
    for (const page of [renderTrajectoryPage(model), html]) {
      expect(page).toContain('id="n-commit-joins"');
      const ids = new Set([...page.matchAll(/data-work-item-id="([^"]+)"/g)].map((match) => match[1]!));
      for (const id of ids) {
        const body = card(page, id);
        const status = served.workItems.kind === 'observed' ? served.workItems.items.find((entry) => entry.id === id)!.status : null;
        if (status === 'closed') {
          expect(body).toContain('data-unknown-ref="region:trajectory-commit-joins"');
          expect(body).toContain('Landing: Unknown <a class="mark-ref" href="#n-commit-joins"');
        } else {
          expect(body).not.toContain('Landing');
        }
      }
    }
  });
});
