// POC-REQ-014: the reader narrows the Trajectory board to the items marked
// with the governing-intent Unknown. Driven in Chrome over the served page:
// the checker enumerates the visible cards before and after checking the
// toggle. Every card carries the Unknown, so the narrowed board equals the
// un-narrowed one; a card this test injects without the mark proves the
// toggle narrows at all (a no-op toggle would pass the first half alone).
import { once } from 'node:events';
import { rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { tempDir } from '@syzygy/test-kit';

import { findBrowserExecutable, launchBrowser, type Browser, type BrowserPage } from './cdp-browser.js';
import { buildFixtureModel, fixtureWorkItemRow } from './test-model-fixture.js';
import { renderTrajectoryPage, renderTrajectoryRoute } from './trajectory.js';

const executable = findBrowserExecutable();
const cleanups: string[] = [];

afterEach(() => {
  for (const directory of cleanups.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const VISIBLE_CARDS = `Array.from(document.querySelectorAll('li.wi-card')).filter(card => getComputedStyle(card).display !== 'none').map(card => card.dataset.workItemId)`;

describe.skipIf(executable === undefined)('Trajectory narrowing to the governing-intent Unknown (POC-REQ-014)', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await launchBrowser(executable as string);
  });

  afterAll(async () => {
    await browser?.close();
  });

  it('the narrowed board lists exactly the cards the board renders, and hides an unmarked one', async () => {
    const model = buildFixtureModel(cleanups);
    const directory = tempDir('syzygy-trajectory-narrowing-');
    const file = join(directory, 'trajectory.html');
    writeFileSync(file, renderTrajectoryPage(model));
    const page = await browser.newPage();
    try {
      await page.navigate(pathToFileURL(file).href);
      const before = await page.evaluate<readonly string[]>(VISIBLE_CARDS);
      expect(before).toEqual(['bu-blocked1', 'bu-open1', 'bu-progress1']);
      await page.evaluate(`(() => {
        const unmarked = document.querySelector('li.wi-card').cloneNode(true);
        unmarked.removeAttribute('data-governed-by');
        unmarked.dataset.workItemId = 'injected-unmarked';
        document.querySelector('ol.wi-list').appendChild(unmarked);
      })()`);
      expect(await page.evaluate<readonly string[]>(VISIBLE_CARDS)).toContain('injected-unmarked');
      await page.evaluate(`document.querySelector('label[for="narrow-governing-intent-unknown"]').click()`);
      expect(await page.evaluate<boolean>(`document.getElementById('narrow-governing-intent-unknown').checked`)).toBe(true);
      expect(await page.evaluate<readonly string[]>(VISIBLE_CARDS)).toEqual(before);
    } finally {
      await page.close();
    }
  });

  it('with items outside the selection, Space on the focused toggle keeps exactly the inside figure\'s cards', async () => {
    // Two non-closed items render and 52 closed items fall outside the outline.
    const rows = [
      fixtureWorkItemRow('bu-open1', 'open', '2026-08-01T00:00:00Z', '2026-08-02T00:00:00Z', null),
      fixtureWorkItemRow('bu-open2', 'in_progress', '2026-08-03T00:00:00Z', '2026-08-04T00:00:00Z', null),
      ...Array.from({ length: 52 }, (_, index) => {
        const day = index + 1;
        const instant = `2026-07-${String(Math.ceil(day / 2)).padStart(2, '0')}T${day % 2 === 0 ? '12' : '00'}:00:00Z`;
        return fixtureWorkItemRow(`bu-closed${String(day).padStart(2, '0')}`, 'closed', '2026-06-01T00:00:00Z', instant, instant);
      }),
    ];
    const model = buildFixtureModel(cleanups, { workItemRows: rows });
    const directory = tempDir('syzygy-trajectory-narrowing-');
    const file = join(directory, 'trajectory.html');
    writeFileSync(file, renderTrajectoryPage(model));
    const page = await browser.newPage();
    try {
      await page.navigate(pathToFileURL(file).href);
      const before = await page.evaluate<readonly string[]>(VISIBLE_CARDS);
      expect(before).toEqual(['bu-open1', 'bu-open2']);
      const figures = await page.evaluate<readonly string[]>(`['governed-by-unknown-count', 'governed-by-unknown-inside', 'governed-by-unknown-outside'].map(field => document.querySelector('[data-parity-field="' + field + '"]').textContent)`);
      expect(figures).toEqual(['54', '2', '52']);
      await page.evaluate(`document.getElementById('narrow-governing-intent-unknown').focus()`);
      await page.press('Space');
      expect(await page.evaluate<boolean>(`document.getElementById('narrow-governing-intent-unknown').checked`)).toBe(true);
      const after = await page.evaluate<readonly string[]>(VISIBLE_CARDS);
      expect(after).toEqual(before);
      expect(after).toHaveLength(Number(figures[1]));
    } finally {
      await page.close();
    }
  });

  // At 1440 px the seven status headings share one row. The outline and
  // the recent-work page both fit the document width at each viewport.
  it.each([1440, 390])('at %i px the outline and recent board fit the viewport', async (width) => {
    const instant = '2026-08-01T00:00:00Z';
    const statuses = ['open', 'in_progress', 'blocked', 'deferred', 'pinned', 'hooked'];
    const rows = [
      ...Array.from({ length: 201 }, (_, i) => fixtureWorkItemRow(`bu-current-${String(i).padStart(3, '0')}`, statuses[i % 6]!, instant, instant, null)),
      ...Array.from({ length: 51 }, (_, i) => fixtureWorkItemRow(`bu-closed-${String(i).padStart(3, '0')}`, 'closed', instant, instant, instant)),
    ];
    const model = buildFixtureModel(cleanups, { workItemRows: rows });
    const directory = tempDir('syzygy-trajectory-layout-');
    const file = join(directory, 'trajectory.html');
    const outline = join(directory, 'outline.html');
    const recent = renderTrajectoryRoute(model, '', undefined, new URLSearchParams('selection=recent'));
    if (typeof recent !== 'string') throw new Error('refused');
    writeFileSync(file, recent);
    writeFileSync(outline, renderTrajectoryPage(model));
    const page = await browser.newPage();
    try {
      await page.setViewport(width, 1000);
      await page.navigate(pathToFileURL(file).href);
      const measured = await page.evaluate<{ scrollWidth: number; viewport: number; tops: number[]; widest: string }>(`(() => {
        const tops = Array.from(document.querySelectorAll('.board-column h2')).map(h => Math.round(h.getBoundingClientRect().top));
        let widest = '';
        let right = 0;
        for (const el of document.body.querySelectorAll('*')) {
          const r = el.getBoundingClientRect().right;
          if (r > right) { right = r; widest = el.tagName + '.' + el.className; }
        }
        return { scrollWidth: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth, tops, widest: widest + ' ' + Array.from(document.body.querySelectorAll('*')).sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0].textContent.slice(0, 80) };
      })()`);
      process.stdout.write(`[T2 layout] ${JSON.stringify({ width, ...measured })}\n`);
      expect(measured.tops).toHaveLength(7);
      expect(measured.scrollWidth, measured.widest).toBeLessThanOrEqual(measured.viewport);
      if (width === 1440) expect(new Set(measured.tops).size).toBe(1);
      await page.navigate(pathToFileURL(outline).href);
      const grouped = await page.evaluate<{ scrollWidth: number; viewport: number; groups: number }>(`({
        scrollWidth: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
        groups: document.querySelectorAll('.outline-group').length,
      })`);
      expect(grouped.groups).toBe(1);
      expect(grouped.scrollWidth).toBeLessThanOrEqual(grouped.viewport);
    } finally {
      await page.close();
    }
  });

  // syzygy-t3jk.18 (POC-REQ-042): every view link is reached by Tab alone,
  // visible, outside any details element, in document order.
  it.each(['', '/butlers-syzygy'])('reaches every view and paging link by keyboard (mount prefix %j)', async (prefix) => {
    const statuses = ['open', 'in_progress', 'blocked', 'deferred', 'pinned', 'hooked', 'closed'];
    const rows = Array.from({ length: 640 }, (_, i) => fixtureWorkItemRow(`bu-v${String(i).padStart(4, '0')}`, statuses[i % 7]!, '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z', i % 7 === 6 ? '2026-08-02T00:00:00Z' : null));
    const model = buildFixtureModel(cleanups, { workItemRows: rows });
    const html = renderTrajectoryRoute(model, prefix, undefined, new URLSearchParams('page=2'));
    if (typeof html !== 'string') throw new Error('refused');
    const directory = tempDir('syzygy-trajectory-views-');
    const file = join(directory, 'trajectory.html');
    writeFileSync(file, html);
    const page = await browser.newPage();
    try {
      await page.navigate(pathToFileURL(file).href);
      const expected = await page.evaluate<readonly string[]>(`Array.from(document.querySelectorAll('nav.view-nav a')).map(a => a.getAttribute('href'))`);
      expect(expected).toEqual([
        '/trajectory', '/trajectory?selection=recent', '/trajectory?page=1',
        ...statuses.map((status) => `/trajectory?status=${status}&page=1`),
        '/trajectory?governing-intent=unknown&page=1', '/trajectory?page=1', '/trajectory?page=3',
      ].map((href) => `${prefix}${href}`));
      const reached: string[] = [];
      for (let press = 0; press < 400 && reached.length < expected.length; press += 1) {
        await page.press('Tab');
        const focused = await page.evaluate<{ href: string | null; inNav: boolean; visible: boolean; inDetails: boolean }>(`(() => {
          const el = document.activeElement;
          const r = el.getBoundingClientRect();
          return { href: el.getAttribute('href'), inNav: !!el.closest('nav.view-nav'), visible: r.width > 0 && r.height > 0, inDetails: !!el.closest('details') };
        })()`);
        if (!focused.inNav) continue;
        expect(focused.visible, focused.href ?? '').toBe(true);
        expect(focused.inDetails, focused.href ?? '').toBe(false);
        reached.push(focused.href!);
      }
      expect(reached).toEqual(expected);
    } finally {
      await page.close();
    }
  });

  it.each(['', '/butlers-syzygy'])('follows a blocker and round-trips a deferred link across pages without scripts (mount prefix %j)', async (prefix) => {
    const revision = '0123456789abcdefghijklmnopqrstuv';
    const rows = Array.from({ length: 251 }, (_, index) => ({
      ...fixtureWorkItemRow(`bu-${String(index).padStart(3, '0')}`, index === 0 ? 'blocked' : index === 1 ? 'deferred' : 'open', '2026-08-01T00:00:00Z', '2026-08-01T00:00:00Z', null),
      revision,
    }));
    const model = buildFixtureModel(cleanups, {
      workItemRows: rows,
      runDependencyQuery: () => JSON.stringify([
        { revision, issue_id: null, depends_on_issue_id: null, type: null, has_external: null, has_wisp: null },
        { revision: null, issue_id: 'bu-000', depends_on_issue_id: 'bu-250', type: 'blocks', has_external: 0, has_wisp: 0 },
        { revision: null, issue_id: 'bu-001', depends_on_issue_id: 'bu-250', type: 'blocks', has_external: 0, has_wisp: 0 },
      ]),
    });
    if (model.trajectory.kind !== 'observed') throw new Error('expected observed trajectory');
    expect(model.trajectory.eligibility.deferredLinks).toEqual({
      'bu-001': { prerequisites: [{ id: 'bu-250', page: 2 }], dependents: [] },
      'bu-250': { prerequisites: [], dependents: [{ id: 'bu-001', page: 1 }] },
    });
    const policy = "script-src 'none'";
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== `${prefix}/trajectory`) { response.writeHead(404).end(); return; }
      const html = renderTrajectoryRoute(model, prefix, undefined, url.searchParams);
      if (typeof html !== 'string') { response.writeHead(400).end(); return; }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': policy }).end(html);
    });
    const listening = once(server, 'listening');
    server.listen(0, '127.0.0.1');
    await listening;
    let page: BrowserPage | undefined;
    try {
      page = await browser.newPage();
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const start = `${base}${prefix}/trajectory?status=blocked&page=1`;
      expect((await fetch(start)).headers.get('content-security-policy')).toBe(policy);
      const follow = async (tab: BrowserPage, selector: string, id: string, targetPage: number) => {
        const fragment = `#workitem-${id}`;
        const search = `?page=${targetPage}`;
        expect(await tab.evaluate(`(() => {
          const link = document.querySelector(${JSON.stringify(selector)});
          link.focus();
          return [link.getAttribute('href'), link.closest('details') === null, document.activeElement === link];
        })()`)).toEqual([`${prefix}/trajectory${search}${fragment}`, true, true]);
        await tab.press('Enter');
        for (let attempt = 0; attempt < 50; attempt++) {
          if (await tab.evaluate(`location.hash === '${fragment}' && document.readyState === 'complete'`)) break;
          await setTimeout(20);
        }
        expect(await tab.evaluate(`(() => {
          const target = document.querySelector(':target');
          return [location.pathname, location.search, target?.id, target?.closest('details') === null];
        })()`)).toEqual([`${prefix}/trajectory`, search, `workitem-${id}`, true]);
      };
      await page.navigate(start);
      await follow(page, 'a[data-blocker-id="bu-250"]', 'bu-250', 2);
      await page.navigate(`${base}${prefix}/trajectory?status=deferred&page=1`);
      await follow(page, 'a[data-prerequisite-id="bu-250"]', 'bu-250', 2);
      await follow(page, ':target a[data-deferred-dependent-id="bu-001"]', 'bu-001', 1);
    } finally {
      try {
        await page?.close();
      } finally {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => error === undefined ? resolve() : reject(error));
          // The browser assertions are complete. Drain the fixture's remaining HTTP connections.
          server.closeAllConnections();
        });
      }
    }
  });

  it.each(['', '/butlers-syzygy'])('follows a split group and a parent link in the grouped view by keyboard (mount prefix %j)', async (prefix) => {
    // syzygy-t3jk.20: 260 children under bu-p, so the group continues on page 2; bu-p sits under
    // bu-root, whose group follows bu-p's by parent id and so starts on page 2.
    const revision = '0123456789abcdefghijklmnopqrstuv';
    const instant = '2026-08-01T00:00:00Z';
    const rows = [
      { ...fixtureWorkItemRow('bu-p', 'open', instant, instant, null), revision },
      { ...fixtureWorkItemRow('bu-root', 'open', instant, instant, null), revision },
      ...Array.from({ length: 260 }, (_, index) => ({ ...fixtureWorkItemRow(`bu-c${String(index).padStart(3, '0')}`, 'open', instant, instant, null), revision })),
    ];
    const edge = (child: string, parent: string) => ({ revision: null, issue_id: child, depends_on_issue_id: parent, type: 'parent-child', has_external: 0, has_wisp: 0 });
    const model = buildFixtureModel(cleanups, {
      workItemRows: rows,
      runDependencyQuery: () => JSON.stringify([
        { revision, issue_id: null, depends_on_issue_id: null, type: null, has_external: null, has_wisp: null },
        edge('bu-p', 'bu-root'),
        ...Array.from({ length: 260 }, (_, index) => edge(`bu-c${String(index).padStart(3, '0')}`, 'bu-p')),
      ]),
    });
    const policy = "script-src 'none'";
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== `${prefix}/trajectory`) { response.writeHead(404).end(); return; }
      const html = renderTrajectoryRoute(model, prefix, undefined, url.searchParams);
      if (typeof html !== 'string') { response.writeHead(400).end(); return; }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': policy }).end(html);
    });
    const listening = once(server, 'listening');
    server.listen(0, '127.0.0.1');
    await listening;
    let page: BrowserPage | undefined;
    // Reach the link with Tab from where the page stands, never by script focus.
    const follow = async (selector: string, hash: string): Promise<unknown> => {
      let href: unknown = null;
      for (let press = 0; press < 600; press += 1) {
        await page!.press('Tab');
        href = await page!.evaluate(`(() => {
          const link = document.activeElement;
          return link.matches('${selector}') ? [link.getAttribute('href'), link.closest('details') === null, true] : null;
        })()`);
        if (href !== null) break;
      }
      await page!.press('Enter');
      for (let attempt = 0; attempt < 50; attempt++) {
        if (await page!.evaluate(`location.hash === '${hash}' && document.readyState === 'complete'`)) break;
        await setTimeout(20);
      }
      return href;
    };
    try {
      page = await browser.newPage();
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      await page.navigate(`${base}${prefix}/trajectory?group=parent&page=1`);
      expect(await follow('a[data-group-continues="next"]', '#group-p-bu-p'))
        .toEqual([`${prefix}/trajectory?group=parent&page=2#group-p-bu-p`, true, true]);
      expect(await page.evaluate(`(() => {
        const target = document.querySelector(':target');
        return [location.search, target?.id, target?.closest('details') === null];
      })()`)).toEqual(['?group=parent&page=2', 'group-p-bu-p', true]);
      expect(await follow('a[data-group-under="bu-root"]', '#group-p-bu-root'))
        .toEqual([`${prefix}/trajectory?group=parent&page=2#group-p-bu-root`, true, true]);
      expect(await page.evaluate(`[location.search, document.querySelector(':target')?.id]`)).toEqual(['?group=parent&page=2', 'group-p-bu-root']);
    } finally {
      try {
        await page?.close();
      } finally {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => error === undefined ? resolve() : reject(error));
          server.closeAllConnections();
        });
      }
    }
  });
});
