#!/usr/bin/env node
/**
 * Reproducible headless Chromium E2E verifier for @syzygy/trajectory-core.
 *
 * Verifies generated sites across desktop (1440x900) and mobile (390x844):
 * - Zero console/page errors, zero external network requests
 * - Zero horizontal overflow on ALL 4 tabs at BOTH desktop and mobile widths
 * - Real commit link hrefs matching the exact snapshot repoUrl + commit SHA
 * - Dark mode toggle + persistence across reload, keyboard tab focus restoration on ALL 4 tabs, "/" Browse modal
 * - Live --serve unauthenticated 401 gate, tokenized URL bootstrap (token stripped from address bar),
 *   and dropped-confirmation feedback retry idempotency + reload
 *
 * Prerequisites:
 *   playwright-core resolvable on NODE_PATH or via PLAYWRIGHT_CORE_PATH,
 *   and Chromium under ~/.cache/ms-playwright or CHROMIUM_PATH.
 *
 * Usage:
 *   node packages/trajectory-core/scripts/verify-browser.mjs <repo1> [repo2 ...]
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(pkgRoot, 'bin', 'trajectory.mjs');

function findChromium() {
  if (process.env['CHROMIUM_PATH'] && existsSync(process.env['CHROMIUM_PATH'])) return process.env['CHROMIUM_PATH'];
  const base = join(homedir(), '.cache', 'ms-playwright');
  if (!existsSync(base)) throw new Error(`Playwright browser cache not found at ${base}; set CHROMIUM_PATH`);
  const dirs = readdirSync(base).filter((d) => d.startsWith('chromium-')).sort().reverse();
  for (const d of dirs) {
    for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const p = join(base, d, sub);
      if (existsSync(p)) return p;
    }
  }
  throw new Error('Chromium binary not found under ~/.cache/ms-playwright; set CHROMIUM_PATH');
}

function loadPlaywright() {
  const candidates = [process.env['PLAYWRIGHT_CORE_PATH'], 'playwright-core'].filter(Boolean);
  for (const cand of candidates) {
    try {
      return require(cand);
    } catch {
      // try next
    }
  }
  throw new Error('playwright-core not found; install playwright-core or set PLAYWRIGHT_CORE_PATH');
}

function stopChild(proc) {
  return new Promise((res) => {
    if (!proc || proc.exitCode !== null || proc.killed) {
      res();
      return;
    }
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      res();
    }, 5_000);
    proc.once('exit', () => { clearTimeout(timer); res(); });
    proc.kill('SIGTERM');
  });
}

const repoArgs = process.argv.slice(2);
if (repoArgs.length === 0) {
  process.stderr.write('Usage: node verify-browser.mjs <repo1> [repo2 ...]\n');
  process.exit(1);
}

const { chromium } = loadPlaywright();
const tmp = mkdtempSync(join(tmpdir(), 'traj-browser-e2e-'));
const targets = [
  ...repoArgs.map((r, idx) => ({
    name: basename(resolve(r)),
    dirName: `${idx}-${basename(resolve(r))}`,
    repo: resolve(r),
    extra: ['--no-history'],
  })),
  {
    name: `${basename(resolve(repoArgs[0]))}-git-only`,
    dirName: `git-only-${basename(resolve(repoArgs[0]))}`,
    repo: resolve(repoArgs[0]),
    extra: ['--tracker', 'git-only', '--no-history'],
  },
];

const results = [];
let browser = null;
let serveProc = null;
let serveProc2 = null;

async function spawnServe(repo, outDir) {
  const proc = spawn('node', [cli, 'open', repo, '--out', outDir, '--no-history', '--host', '127.0.0.1', '--port', '0'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const authUrl = await new Promise((res, rej) => {
    let buf = '';
    const timer = setTimeout(() => rej(new Error(`timeout waiting for serve URL: ${buf}`)), 60_000);
    proc.stdout.on('data', (d) => {
      buf += d.toString();
      const m = /serving:\s+(http:\/\/[^\s]+)/.exec(buf);
      if (m) { clearTimeout(timer); res(m[1]); }
    });
    proc.stderr.on('data', (d) => { buf += d.toString(); });
    proc.on('exit', (code) => { clearTimeout(timer); rej(new Error(`serve exited ${code}: ${buf}`)); });
  });
  return { proc, authUrl };
}

try {
  for (const t of targets) {
    const out = join(tmp, t.dirName);
    execFileSync('node', [cli, t.repo, '--out', out, ...t.extra], { encoding: 'utf8' });
  }

  browser = await chromium.launch({ executablePath: findChromium(), headless: true });

  let feedbackRepo = null;
  for (const t of targets) {
    const outDir = join(tmp, t.dirName);
    const htmlPath = join(outDir, 'index.html');
    const snap = JSON.parse(readFileSync(join(outDir, 'snapshot.json'), 'utf8'));
    const trackerUnavailable = ['absent', 'unreadable', 'not-attempted', 'withheld'].includes(snap.coverage?.trackerStatus);
    const repoUrl = typeof snap.project?.repoUrl === 'string' && /^https?:\/\//i.test(snap.project.repoUrl) ? snap.project.repoUrl : '';
    const closedWithRefs = Array.isArray(snap.items)
      ? snap.items.some((i) => (Boolean(i.closed) || i.status === 'closed') && Array.isArray(i.refs) && i.refs.length > 0)
      : false;
    const expectsCommitLinks = Boolean(repoUrl) && (trackerUnavailable ? (snap.recentCommits?.length || 0) > 0 : closedWithRefs);

    // Select first repo whose actual constraint queue (decisions, blocked/waiting, or has dependents) is non-empty.
    if (!feedbackRepo && !trackerUnavailable && Array.isArray(snap.items)) {
      const liveIds = new Set(snap.items.filter((i) => !i.closed && i.status !== 'closed').map((i) => i.id));
      const hasQueueItem = snap.items.some(
        (i) =>
          liveIds.has(i.id) &&
          (i.kind === 'decision' ||
            i.status === 'blocked' ||
            (i.unresolvedRequires || 0) > 0 ||
            (Array.isArray(i.requires) && i.requires.some((r) => liveIds.has(r)))),
      );
      if (hasQueueItem) feedbackRepo = t.repo;
    }

    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    const extReqs = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', (r) => { const u = r.url(); if (/^https?:\/\//i.test(u)) extReqs.push(u); });

    const t0 = Date.now();
    await page.goto(`file://${htmlPath}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#app nav.tabs');
    const loadMs = Date.now() - t0;

    // Verify Bets posture -> Dependency lab destination count AND item-ID membership parity using authoritative core predicates (R5-16 / R1-25 / R4-F3 / R4-07).
    let postureParityOk = trackerUnavailable ? null : true;
    if (!trackerUnavailable) {
      const { isOpenWork } = await import(join(pkgRoot, 'dist', 'core', 'types.js'));
      const { buildDependencyIndex, isBlocked } = await import(join(pkgRoot, 'dist', 'core', 'graph.js'));
      const coreIndex = buildDependencyIndex(snap.items || []);
      const queueHasNonOpen = coreIndex.queue.some((i) => !isOpenWork(i));

      for (const target of ['decisions', 'blocked']) {
        await page.evaluate(() => { location.hash = 'bets'; });
        await page.waitForSelector(`[data-goto-queue="${target}"]`);
        const btn = page.locator(`[data-goto-queue="${target}"]`);
        const expectedCount = Number.parseInt((await btn.locator('b').textContent()) || '-1', 10);
        const expectedIds = coreIndex.live
          .filter((i) => isOpenWork(i) && (target === 'decisions' ? i.kind === 'decision' : i.kind !== 'decision' && isBlocked(i, coreIndex)))
          .map((i) => i.id)
          .sort();
        const expectedIdSet = new Set(expectedIds);
        await btn.click();
        await page.waitForSelector('#qHeadTitle');
        const headText = (await page.locator('#qHeadTitle').textContent()) || '';
        const actualCount = Number.parseInt(headText, 10);
        const renderedIds = await page.evaluate(() => [...document.querySelectorAll('.qr[data-select]')].map((el) => el.dataset.select));
        const hasOpenOnlyCtrl = (await page.locator('#qOpenOnly').count()) > 0;
        if (hasOpenOnlyCtrl !== queueHasNonOpen) {
          postureParityOk = false;
          errors.push(`Open-only queue filter control presence (${hasOpenOnlyCtrl}) disagreed with queueHasNonOpen (${queueHasNonOpen})`);
        }
        if (actualCount !== expectedCount || expectedCount !== expectedIds.length) {
          postureParityOk = false;
          errors.push(`Bets posture ${target} count (${expectedCount}) disagreed with Dependency lab (${headText}) or expected (${expectedIds.length})`);
        } else if (expectedIds.length <= 250) {
          const sortedRendered = [...renderedIds].sort();
          if (JSON.stringify(sortedRendered) !== JSON.stringify(expectedIds)) {
            postureParityOk = false;
            errors.push(`Bets posture ${target} item IDs disagreed with Dependency lab rows`);
          }
        } else if (
          renderedIds.length !== 250 ||
          new Set(renderedIds).size !== renderedIds.length ||
          !renderedIds.every((id) => expectedIdSet.has(id))
        ) {
          postureParityOk = false;
          errors.push(`Bets posture ${target} paginated rows (${renderedIds.length}, unique ${new Set(renderedIds).size}) did not match expected set`);
        }
      }
      await page.evaluate(() => { location.hash = 'bets'; });
      await page.waitForSelector('.posture');
    }

    // Measure desktop overflow AND genuine keyboard tab activation + focus restoration across ALL 4 tabs (R2-21).
    let desktopOverflow = false;
    let tabFocusOk = true;
    for (const hash of ['mix', 'gates', 'changes', 'bets']) {
      const tabLink = page.locator(`.tabs a[href="#${hash}"]`);
      await tabLink.focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction((h) => document.querySelector('.tabs a.active')?.getAttribute('href') === `#${h}`, hash);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (ov) desktopOverflow = true;
      const focusedActive = await page.evaluate(() => Boolean(document.activeElement?.matches('.tabs a.active')));
      if (!focusedActive) tabFocusOk = false;
    }

    // Check commit hrefs against exact expected SHA sets for BOTH a commit-bearing record AND an empty-ref record (R5-19 / R1-25 / R2-21 / R3-16).
    let expectedShas = trackerUnavailable ? (snap.recentCommits || []).slice(0, 15).map((c) => c.sha) : [];
    let inspectedCommitRecord = trackerUnavailable ? true : null;
    await page.evaluate((h) => { location.hash = h; }, trackerUnavailable ? 'bets' : 'changes');
    await page.waitForFunction((h) => document.querySelector('.tabs a.active')?.getAttribute('href') === `#${h}`, trackerUnavailable ? 'bets' : 'changes');
    if (!trackerUnavailable) {
      const refMetric = page.locator('.metricbar button', { hasText: /With (?:admitted )?commit/ });
      if ((await refMetric.count()) > 0) {
        await refMetric.click();
        const firstRec = page.locator('#modal .results .record').first();
        if ((await firstRec.count()) > 0) {
          const itemId = await firstRec.getAttribute('data-item');
          const matchedItem = (snap.items || []).find((i) => i.id === itemId);
          expectedShas = Array.isArray(matchedItem?.refs) ? matchedItem.refs : [];
          inspectedCommitRecord = true;
          await firstRec.click();
          await page.waitForSelector('.detailTabs [data-pane="Evidence"]');
          await page.click('.detailTabs [data-pane="Evidence"]');
          await page.waitForFunction(() => document.querySelector('.detailTabs [data-pane="Evidence"]')?.getAttribute('aria-pressed') === 'true');
        }
      }
    }
    const commitCheck = await page.evaluate(({ expectedPrefix, allowedShas, checkExactSet }) => {
      const links = [...document.querySelectorAll('a.commit')].map((a) => a.getAttribute('href') ?? '');
      const renderedShas = [];
      for (const h of links) {
        if (!expectedPrefix || !h || !h.startsWith(expectedPrefix + '/commit/')) {
          return { count: links.length, bad: h || '<empty>' };
        }
        renderedShas.push(h.slice((expectedPrefix + '/commit/').length));
      }
      if (expectedPrefix && checkExactSet) {
        const expSorted = [...new Set(allowedShas)].sort();
        const gotSorted = [...new Set(renderedShas)].sort();
        if (JSON.stringify(expSorted) !== JSON.stringify(gotSorted)) {
          return { count: links.length, bad: `SHA set mismatch: expected ${expSorted.length}, got ${gotSorted.length}` };
        }
      }
      return { count: links.length, bad: null };
    }, { expectedPrefix: repoUrl, allowedShas: expectedShas, checkExactSet: inspectedCommitRecord === true });
    const checkedCommitLinks = commitCheck.count;
    let badCommitHref = commitCheck.bad;
    await page.keyboard.press('Escape');

    // Explicitly exercise a zero-reference item when present and require exact empty SHA set equality (R3-16).
    const emptyRefItem = !trackerUnavailable ? (snap.items || []).find((i) => Array.isArray(i.refs) && i.refs.length === 0) : null;
    if (emptyRefItem) {
      await page.evaluate((id) => { location.hash = `work/${encodeURIComponent(id)}`; }, emptyRefItem.id);
      await page.waitForSelector('.detailTabs [data-pane="Evidence"]');
      await page.click('.detailTabs [data-pane="Evidence"]');
      await page.waitForFunction(() => document.querySelector('.detailTabs [data-pane="Evidence"]')?.getAttribute('aria-pressed') === 'true');
      const emptyRefCount = await page.evaluate(() => document.querySelectorAll('a.commit').length);
      if (emptyRefCount !== 0) {
        badCommitHref = `Expected 0 commit links on empty-ref item ${emptyRefItem.id}, got ${emptyRefCount}`;
      }
      await page.keyboard.press('Escape');
    }

    // Verify dark mode toggle AND persistence across page reload (R3-27).
    await page.selectOption('[data-theme-choice]', 'dark');
    const isDarkNow = await page.evaluate(() => document.documentElement.hasAttribute('data-dark'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#app nav.tabs');
    const isDarkAfterReload = await page.evaluate(() => document.documentElement.hasAttribute('data-dark'));
    const isDark = isDarkNow && isDarkAfterReload;

    if (!trackerUnavailable) {
      await page.keyboard.press('/');
      await page.waitForFunction(() => Boolean(document.getElementById('modal')?.open));
      await page.keyboard.press('Escape');
    } else {
      const gitOnlyText = await page.evaluate(() => document.getElementById('app').textContent || '');
      if (gitOnlyText.includes('Browse 0 records')) errors.push('git-only leaked "Browse 0 records"');
    }

    // Measure mobile overflow on ALL 4 tabs + Work Detail dialog's own scroll container (Claude Low #3 / R2-21 / R3-16).
    // Initialize unmeasured check to null so skipping the dialog probe fails rather than silently passing.
    await page.setViewportSize({ width: 390, height: 844 });
    let mobileOverflow = false;
    let mobileModalOverflow = null;
    for (const hash of ['bets', 'mix', 'gates', 'changes']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForFunction((h) => document.querySelector('.tabs a.active')?.getAttribute('href') === `#${h}`, hash);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (ov) mobileOverflow = true;
    }
    const hasItems = !trackerUnavailable && (snap.items || []).length > 0;
    if (hasItems) {
      const firstMobileItem = page.locator('[data-item]').first();
      if ((await firstMobileItem.count()) > 0) {
        await firstMobileItem.click();
        await page.waitForSelector('#modal .workDetail');
        const ovModal = await page.evaluate(() => {
          const dlg = document.getElementById('modal');
          return (
            document.documentElement.scrollWidth > window.innerWidth + 1 ||
            Boolean(dlg && dlg.scrollWidth > dlg.clientWidth + 1)
          );
        });
        mobileModalOverflow = ovModal;
        if (ovModal) mobileOverflow = true;
        await page.keyboard.press('Escape');
      }
    }

    results.push({
      name: t.name,
      loadMs,
      errors,
      extReqs,
      trackerUnavailable,
      hasItems,
      expectsCommitLinks,
      inspectedCommitRecord,
      checkedCommitLinks,
      badCommitHref,
      desktopOverflow,
      mobileOverflow,
      mobileModalOverflow,
      isDark,
      tabFocusOk,
      postureParityOk,
    });
    await page.close();
  }

  // Live --serve: origin-scoped zero-cookie auth, 2 concurrent previews in 1 browser context, & retry idempotency (R4-01 / R4-24).
  if (!feedbackRepo) {
    results.push({ name: 'live-serve-retry-idempotency', serveErrors: ['No repository with non-empty constraint queue found for live feedback test'], idempotent: false });
  } else {
    const serveOut1 = join(tmp, 'live-serve-1');
    const serveOut2 = join(tmp, 'live-serve-2');
    const s1 = await spawnServe(feedbackRepo, serveOut1);
    serveProc = s1.proc;
    const s2 = await spawnServe(feedbackRepo, serveOut2);
    serveProc2 = s2.proc;

    const liveSnap1 = JSON.parse(readFileSync(join(serveOut1, 'snapshot.json'), 'utf8'));
    const projectMarker = liveSnap1.project?.name || '';
    const firstItemMarker = liveSnap1.items?.[0]?.id || '';
    const baseUrl1 = s1.authUrl.split('#')[0];

    // Verify unauthenticated GET / has zero project markers and zero cookies, and GET /app returns 403/401 (R4-01 / R4-24).
    const shellRes = await fetch(baseUrl1);
    const shellText = await shellRes.text();
    const unauthAppRes = await fetch(`${baseUrl1}app`, { headers: { 'X-Trajectory': 'page-v1' } });
    const unauthBlocked =
      shellRes.status === 200 &&
      !shellRes.headers.get('set-cookie') &&
      !shellText.includes('feedbackToken') &&
      !shellText.includes('trajectory-data') &&
      (!projectMarker || !shellText.includes(projectMarker)) &&
      (!firstItemMarker || !shellText.includes(firstItemMarker)) &&
      unauthAppRes.status === 401;

    // Open BOTH concurrent previews in ONE browser context to prove zero cross-port credential collision (R4-01 / Claude #4).
    const sharedCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page1 = await sharedCtx.newPage();
    const page2 = await sharedCtx.newPage();
    const serveErrors = [];
    if (!unauthBlocked) serveErrors.push(`Unauthenticated gate failed: shell=${shellRes.status}, app=${unauthAppRes.status}`);
    page1.on('pageerror', (e) => serveErrors.push(`p1: ${String(e)}`));
    page2.on('pageerror', (e) => serveErrors.push(`p2: ${String(e)}`));
    let expectAbortErr = false;
    page1.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (expectAbortErr && m.text().includes('ERR_FAILED')) {
        expectAbortErr = false;
        return;
      }
      serveErrors.push(`p1: ${m.text()}`);
    });
    page2.on('console', (m) => {
      if (m.type() === 'error') serveErrors.push(`p2: ${m.text()}`);
    });

    const seenRequestIds = [];
    let droppedOnce = false;
    await page1.route('**/feedback', async (route) => {
      const req = route.request();
      if (req.method() === 'POST') {
        const body = JSON.parse(req.postData() || '{}');
        seenRequestIds.push(body.request);
        if (!droppedOnce) {
          droppedOnce = true;
          expectAbortErr = true;
          await route.fetch();
          await route.abort('failed');
          return;
        }
      }
      await route.continue();
    });

    // Open preview 1, then open preview 2 in the SAME context, then reload BOTH -> zero cookie clash!
    await page1.goto(`${s1.authUrl}&gates`, { waitUntil: 'networkidle' });
    await page1.waitForSelector('#app nav.tabs');
    await page2.goto(`${s2.authUrl}&gates`, { waitUntil: 'networkidle' });
    await page2.waitForSelector('#app nav.tabs');

    const urlStripped = await page1.evaluate(() => location.search === '' && !location.hash.includes('auth='));
    const noCookies = (await sharedCtx.cookies()).length === 0;
    if (!urlStripped) serveErrors.push('Bootstrap #auth= token was not stripped from address bar');
    if (!noCookies) serveErrors.push('Unexpected browser cookie set by loopback preview');

    // Reload preview 1 AFTER preview 2 authenticated -> must stay authenticated cleanly!
    await page1.reload({ waitUntil: 'networkidle' });
    await page1.waitForSelector('#app nav.tabs');
    await page2.reload({ waitUntil: 'networkidle' });
    await page2.waitForSelector('#app nav.tabs');
    const dualPortIsolated =
      (await page1.locator('#app nav.tabs').count()) === 1 &&
      (await page2.locator('#app nav.tabs').count()) === 1 &&
      noCookies;

    await page1.click('[data-queue="all"]');
    await page1.waitForSelector('[data-fb-text]');
    await page1.fill('[data-fb-text]', 'Playwright retry idempotency check.');
    await page1.click('[data-fb-submit]');
    await page1.waitForFunction(() => (document.querySelector('[data-fb-status]')?.textContent || '').includes('Save unconfirmed'));
    await page1.click('[data-fb-submit]');
    await page1.waitForFunction(() => (document.querySelector('[data-fb-status]')?.textContent || '').includes('Saved locally'));
    await page1.reload({ waitUntil: 'networkidle' });
    await page1.waitForSelector('#app nav.tabs');
    await page1.click('[data-queue="all"]');
    const persistedCount = await page1.locator('[data-fb-history] .past').count();

    // Verify "Open link ↗" in Work Detail modal opens authenticated across primary click, Ctrl+click, middle-click, and keyboard Enter with #auth= stripped (Neon #2 / R5-13 / R1-18).
    await page1.click('#question [data-item]');
    await page1.waitForSelector('#modal .directLink');
    let openLinkOk = true;
    const openActions = [
      () => page1.click('#modal .directLink'),
      () => page1.click('#modal .directLink', { modifiers: ['Control'] }),
      () => page1.click('#modal .directLink', { button: 'middle' }),
      async () => {
        await page1.focus('#modal .directLink');
        await page1.keyboard.press('Enter');
      },
    ];
    for (const act of openActions) {
      const [popup] = await Promise.all([
        sharedCtx.waitForEvent('page'),
        act(),
      ]);
      await popup.waitForSelector('#modal .workDetail');
      const ok = await popup.evaluate(() =>
        Boolean(document.querySelector('#modal .workDetail')) &&
        !(document.body.textContent || '').includes('401 Authentication required') &&
        !location.hash.includes('auth=') &&
        location.hash.startsWith('#work/'),
      );
      await popup.close();
      if (!ok) openLinkOk = false;
    }
    if (!openLinkOk) serveErrors.push('Open link ↗ in served mode failed to authenticate or strip #auth=');

    const idempotent =
      unauthBlocked &&
      urlStripped &&
      dualPortIsolated &&
      openLinkOk &&
      seenRequestIds.length === 2 &&
      seenRequestIds[0] === seenRequestIds[1] &&
      persistedCount === 1;
    results.push({
      name: 'live-serve-retry-idempotency',
      serveErrors,
      unauthBlocked,
      urlStripped,
      dualPortIsolated,
      noCookies,
      openLinkOk,
      idempotent,
      seenRequestIds,
      persistedCount,
    });
    await sharedCtx.close();
  }

  // Deterministic synthetic Chromium UI-contract probe covering edge states (R1-03, R1-15..17, Neon F-03..F-05):
  // deferred enabler, partial-Beads enabler, all-blocked epic denominator, editorial deferred/reopened reconciliation,
  // unresolved relationship count, Work mix deferred separation, and Exclude deferred focus preservation.
  {
    const { renderTrajectoryHtml } = await import(join(pkgRoot, 'dist', 'core', 'render.js'));
    const edgeErrors = [];
    const makeEdgeSnap = (depsCollected) => ({
      schema: 'trajectory-snapshot/v1',
      project: { id: '1'.repeat(64), name: 'edge-ui', tracker: 'beads' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.000Z',
      areas: ['Core'],
      areaSource: 'auto-derived',
      items: [
        { id: 'e-epic', uri: 'u:e', name: 'Blocked Track', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
        { id: 'e-def', uri: 'u:def', name: 'Deferred prereq', kind: 'task', status: 'deferred', priority: 2, created: '2026-12-02T00:00:00.000Z', ready: false, parent: 'e-epic', requires: ['e-unready'], area: 0, refs: [] },
        { id: 'e-unready', uri: 'u:ur', name: 'Open unready enabler', kind: 'task', status: 'open', priority: 2, created: '2026-12-02T01:00:00.000Z', ready: false, requires: [], area: 0, refs: [] },
        { id: 'e-unknown-ready', uri: 'u:unk', name: 'Unknown readiness enabler', kind: 'task', status: 'open', priority: 2, created: '2026-12-02T02:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
        { id: 'e-proposed', uri: 'u:prop', name: 'Proposed enabler', kind: 'task', status: 'proposed', priority: 2, created: '2026-12-02T03:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
        { id: 'e-ready', uri: 'u:rdy', name: 'Explicitly ready enabler', kind: 'task', status: 'open', priority: 1, created: '2026-12-02T04:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
        { id: 'e-dep-ready', uri: 'u:dr', name: 'Child of ready enabler', kind: 'task', status: 'blocked', priority: 2, created: '2026-12-02T05:00:00.000Z', ready: false, parent: 'e-epic', requires: ['e-ready'], area: 0, refs: [] },
        { id: 'e-dep-prop', uri: 'u:dp', name: 'Child of proposed & unknown', kind: 'task', status: 'blocked', priority: 2, created: '2026-12-02T06:00:00.000Z', ready: false, requires: ['e-proposed', 'e-unknown-ready'], area: 0, refs: [] },
        { id: 'e-wait', uri: 'u:w', name: 'Waiting child', kind: 'task', status: 'blocked', priority: 2, created: '2026-12-03T00:00:00.000Z', ready: false, parent: 'e-epic', requires: ['e-def'], unresolvedRequires: 1, area: 0, refs: [] },
        { id: 'e-unres-only', uri: 'u:uo', name: 'Only unresolved prereq', kind: 'task', status: 'open', priority: 2, created: '2026-12-03T01:00:00.000Z', ready: true, requires: [], unresolvedRequires: 1, area: 0, refs: [] },
        { id: 'e-reopened', uri: 'u:ro', name: 'Reopened prior item', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T01:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
        { id: 'e-unk-status', uri: 'u:us', name: 'Unknown-status prereq', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T02:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
        { id: 'e-dep-unk', uri: 'u:du', name: 'Depends on unknown-status item', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T03:00:00.000Z', ready: true, requires: ['e-unk-status'], area: 0, refs: [] },
      ],
      details: {
        'e-epic': { labels: [], comments: [], events: [] },
        'e-def': { labels: [], comments: [], events: [] },
        'e-unready': { labels: [], comments: [], events: [] },
        'e-unknown-ready': { labels: [], comments: [], events: [] },
        'e-proposed': { labels: [], comments: [], events: [] },
        'e-ready': { labels: [], comments: [], events: [] },
        'e-dep-ready': { labels: [], comments: [], events: [] },
        'e-dep-prop': { labels: [], comments: [], events: [] },
        'e-wait': { labels: [], comments: [], events: [] },
        'e-unres-only': { labels: [], comments: [], events: [] },
        'e-reopened': { labels: [], comments: [], events: [] },
        'e-unk-status': { labels: [], comments: [], events: [] },
        'e-dep-unk': { labels: [], comments: [], events: [] },
      },
      gitrefs: {},
      coverage: {
        trackerStatus: depsCollected ? 'read' : 'partial',
        populationComplete: true,
        dependenciesCollected: depsCollected,
        gitStatus: 'read',
        totalCommitsScanned: 1,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: 13,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 2,
        historyCollected: true,
      },
    });

    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.on('pageerror', (e) => edgeErrors.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error') edgeErrors.push(m.text()); });

    // 1) Complete deps + all-blocked auto-epic + deferred/proposed/unready/unknown/ready enablers + unresolved/unknown-status prereqs + Exclude deferred focus check
    const f1 = join(tmp, 'edge-complete.html');
    writeFileSync(f1, renderTrajectoryHtml(makeEdgeSnap(true), { enableFeedback: false }));
    await p.goto(`file://${f1}`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#app nav.tabs');
    const deltaText = await p.locator('.delta').textContent();
    if (!deltaText.includes('Work to pursue · 0') || /Work to pursue · 0 of \d/.test(deltaText)) {
      edgeErrors.push(`Auto-epic Work to pursue header wrong: ${deltaText}`);
    }
    // Ready posture excludes e-proposed (proposed), e-unres-only (unresolved), and e-dep-unk (unknown-status prereq): only e-ready + e-reopened = 2 (R3-08 / ASR-12 / Claude).
    const readyPostureText = await p.locator('.posture button', { hasText: 'Ready to start (non-epic)' }).textContent();
    if (!readyPostureText.includes('2')) {
      edgeErrors.push(`Ready to start posture did not exclude unresolved/proposed/unknown-prereq items: ${readyPostureText}`);
    }
    const blockedPostureText = await p.locator('.posture button[data-goto-queue="blocked"]').textContent();
    if (!blockedPostureText.includes('Excludes decisions')) {
      edgeErrors.push(`Blocked posture did not disclose Excludes decisions: ${blockedPostureText}`);
    }
    await p.click('[data-goto-queue="blocked"]');
    await p.waitForSelector('#qOpenOnly');
    // Verify #qHeadTitle is an inner span inside <h3> (preserving heading semantics + live region, Claude Low #2).
    const headingRoleOk = await p.evaluate(() => {
      const el = document.getElementById('qHeadTitle');
      return Boolean(el && el.tagName === 'SPAN' && el.parentElement?.tagName === 'H3' && !el.parentElement.hasAttribute('role'));
    });
    if (!headingRoleOk) edgeErrors.push('#qHeadTitle did not preserve <h3> heading semantics');
    await p.focus('#qOpenOnly');
    await p.keyboard.press('Space');
    await p.waitForFunction(() => document.getElementById('qOpenOnly')?.checked === false);
    const focusKept = await p.evaluate(() => document.activeElement?.id === 'qOpenOnly');
    if (!focusKept) edgeErrors.push('Toggling #qOpenOnly dropped keyboard focus');
    // Has pending prereq (`linked`) MUST exclude unresolved-only (`e-unres-only`) & unknown-status-prereq (`e-dep-unk`) items (R3-F2 / R3-09 / R5-10).
    await p.selectOption('#qBlock', 'linked');
    const linkedLabel = await p.locator('#qBlock option[value="linked"]').textContent();
    const unlocksLabel = await p.locator('#qBlock option[value="unlocks"]').textContent();
    if (linkedLabel !== 'Has pending prereq' || unlocksLabel !== 'Has downstream dependents') {
      edgeErrors.push(`Queue filter labels wrong: linked=${linkedLabel} unlocks=${unlocksLabel}`);
    }
    const linkedIds = await p.locator('#queue-list .qr[data-select]').evaluateAll((els) => els.map((e) => e.getAttribute('data-select')));
    if (linkedIds.includes('e-unres-only') || linkedIds.includes('e-dep-unk')) {
      edgeErrors.push(`Has pending prereq included unresolved/unknown-status items: ${linkedIds.join(',')}`);
    }
    await p.selectOption('#qBlock', 'unresolved');
    const unresIds = await p.locator('#queue-list .qr[data-select]').evaluateAll((els) => els.map((e) => e.getAttribute('data-select')));
    if (!unresIds.includes('e-unres-only') || !unresIds.includes('e-dep-unk')) {
      edgeErrors.push(`Unresolved links filter missed unresolved/unknown-status items: ${unresIds.join(',')}`);
    }
    await p.selectOption('#qBlock', 'all');
    await p.waitForSelector('[data-select="e-unready"]');
    await p.click('[data-select="e-def"]');
    const defAsk = await p.locator('#question .intro').textContent();
    if (defAsk.includes('Ready to execute') || !defAsk.includes('Currently deferred')) edgeErrors.push(`Deferred enabler guidance wrong: ${defAsk}`);
    await p.click('[data-select="e-unready"]');
    const urAsk = await p.locator('#question .intro').textContent();
    if (urAsk.includes('Ready to execute')) edgeErrors.push(`Unready enabler falsely called Ready to execute: ${urAsk}`);
    await p.click('[data-select="e-unknown-ready"]');
    const unkAsk = await p.locator('#question .intro').textContent();
    if (unkAsk.includes('Ready to execute')) edgeErrors.push(`Unknown-readiness enabler falsely called Ready to execute: ${unkAsk}`);
    await p.click('[data-select="e-proposed"]');
    const propAsk = await p.locator('#question .intro').textContent();
    if (propAsk.includes('Ready to execute') || !propAsk.includes('Currently proposed')) edgeErrors.push(`Proposed enabler guidance wrong: ${propAsk}`);
    await p.click('[data-select="e-ready"]');
    const rdyAsk = await p.locator('#question .intro').textContent();
    if (!rdyAsk.includes('Ready to execute')) edgeErrors.push(`Explicitly ready enabler missing positive guidance: ${rdyAsk}`);
    await p.click('[data-select="e-unres-only"]');
    const unresBadge = await p.locator('#question .impacts .badge').first().textContent();
    const unresPanelText = await p.locator('#question').textContent();
    if (unresBadge !== 'Unknown readiness' || !unresPanelText.includes('Tracker readiness note')) {
      edgeErrors.push(`Unresolved-only item badge/readiness note wrong: badge=${unresBadge}`);
    }
    await p.click('[data-select="e-unk-status"]');
    const unkStatusPanel = await p.locator('#question').textContent();
    const unkDepRowCount = await p.locator('#question [data-item="e-dep-unk"]').count();
    if (
      !unkStatusPanel.includes('Clears Unknown') ||
      !unkStatusPanel.includes('Reach Unknown') ||
      unkDepRowCount < 1 ||
      unkStatusPanel.includes('No unfinished items cite this record') ||
      unkStatusPanel.includes('record(s) with uncertain/unknown status') ||
      !unkStatusPanel.includes('live record(s) cite this item')
    ) {
      edgeErrors.push(`Unknown-status prereq displayed contradictory impact: ${unkStatusPanel}`);
    }
    const qCheckLabel = await p.locator('label.qcheck').textContent();
    if (!qCheckLabel.includes('Exclude deferred & unknown')) {
      edgeErrors.push(`Mixed deferred+unknown queue checkbox mislabeled: ${qCheckLabel}`);
    }
    await p.click('[data-select="e-unres-only"]');
    await p.click('#question [data-item="e-unres-only"]');
    await p.waitForSelector('.detailTabs [data-pane="Relationships"]');
    const ovText = await p.locator('#modal .tabContent').textContent();
    if (!ovText.includes('Tracker readiness')) {
      edgeErrors.push('Work detail Overview omitted raw Tracker readiness conflict observation');
    }
    await p.click('.detailTabs [data-pane="Relationships"]');
    const reqSectionText = await p.locator('#modal .tabContent section', { hasText: 'Requires' }).textContent();
    const relTabText = await p.locator('.detailTabs [data-pane="Relationships"]').textContent();
    // e-unres-only has 0 local links + 1 unresolved link -> Relationships 1, Requires shows unresolved explanation (never "No recorded links").
    if (!relTabText.includes('1') || !reqSectionText.includes('+1 unresolved') || reqSectionText.includes('No recorded links')) {
      edgeErrors.push(`Unresolved relationship display wrong: tab=${relTabText} req=${reqSectionText}`);
    }
    await p.keyboard.press('Escape');
    await p.evaluate(() => { location.hash = 'mix'; });
    await p.waitForSelector('#mix-results');
    const mixSide = await p.locator('#mix-results .side').textContent();
    if (!mixSide.includes('deferred') || !mixSide.includes('unknown status')) {
      edgeErrors.push(`Work mix Still open failed to separate deferred & unknown-status counts: ${mixSide}`);
    }

    // 2) Partial Beads deps + editorial bet referencing deferred blocked & reopened prior item
    const f2 = join(tmp, 'edge-partial.html');
    const partialOverlay = {
      bets: [{
        title: 'Editorial check',
        why: 'Verify deferred & reopened reconciliation',
        goal: 'Honest counts',
        focus: 'e-def',
        was: ['e-reopened'],
        next: ['e-def'],
        risk: ['e-def'],
        test: 't',
        cost: 'c',
      }],
    };
    writeFileSync(f2, renderTrajectoryHtml(makeEdgeSnap(false), { enableFeedback: false, overlay: partialOverlay }));
    await p.goto(`file://${f2}`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.betMeta');
    const betMetaText = await p.locator('.betMeta').textContent();
    if (!betMetaText.includes('0 blocked') || !betMetaText.includes('1 deferred') || !betMetaText.includes('1 prior not closed')) {
      edgeErrors.push(`Editorial bet reconciliation wrong: ${betMetaText}`);
    }
    await p.evaluate(() => { location.hash = 'gates'; });
    await p.waitForSelector('[data-select="e-ready"]');
    await p.click('[data-select="e-ready"]');
    const partialAsk = await p.locator('#question .intro').textContent();
    const partialTodo = await p.locator('#question .todo').textContent();
    if (partialAsk.includes('Ready to execute') || !partialAsk.includes('partial')) {
      edgeErrors.push(`Partial-Beads ready enabler guidance wrong: ${partialAsk}`);
    }
    if (partialTodo.includes('Directly unblocks')) {
      edgeErrors.push(`Partial-Beads What follows still claimed direct unblocking: ${partialTodo}`);
    }

    // 3) Incomplete inventory with dependenciesCollected=true still qualifies readiness (R2-11),
    //    multi-assignee individual filtering works (R2-14), and epic-only Next bets matches open count (R2-09).
    const f3 = join(tmp, 'edge-partial-pop.html');
    const partialPopSnap = makeEdgeSnap(true);
    partialPopSnap.coverage.populationComplete = false;
    partialPopSnap.coverage.trackerStatus = 'partial';
    partialPopSnap.details['e-ready'].assignee = 'alex, sam';
    partialPopSnap.details['e-ready'].assignees = ['alex', 'sam'];
    partialPopSnap.details['e-reopened'].assignee = 'alex';
    partialPopSnap.details['e-reopened'].assignees = ['alex'];
    writeFileSync(f3, renderTrajectoryHtml(partialPopSnap, { enableFeedback: false }));
    await p.goto(`file://${f3}#gates`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('[data-select="e-ready"]');
    await p.click('[data-select="e-ready"]');
    const partialPopAsk = await p.locator('#question .intro').textContent();
    if (partialPopAsk.includes('Ready to execute')) {
      edgeErrors.push(`Incomplete-inventory ready enabler falsely claimed Ready to execute: ${partialPopAsk}`);
    }
    await p.evaluate(() => { location.hash = 'mix'; });
    await p.waitForSelector('#mixAssignee');
    await p.click('[data-metric="created"]');
    await p.selectOption('#mixAssignee', 'v:alex');
    await p.waitForFunction(() => (document.querySelector('#mixFilterSummary')?.textContent || '').includes('2 created total'));

    const f4 = join(tmp, 'edge-epic-only.html');
    const epicOnlySnap = {
      schema: 'trajectory-snapshot/v1',
      project: { id: '2'.repeat(64), name: 'epic-only', tracker: 'github' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.000Z',
      areas: ['Core'],
      areaSource: 'auto-derived',
      items: [
        { id: 'gh-1', uri: 'u:gh1', name: 'Solo open epic', kind: 'epic', status: 'open', priority: null, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
        { id: 'gh-old', uri: 'u:ghold', name: 'Old closed multi-assignee', kind: 'issue', status: 'closed', priority: null, created: '2026-09-01T00:00:00.000Z', closed: '2026-09-02T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
      ],
      details: {
        'gh-1': { labels: ['epic'], comments: [], events: [] },
        'gh-old': { assignee: 'alex, sam', assignees: ['alex', 'sam'], labels: [], comments: [], events: [] },
      },
      gitrefs: {},
      coverage: {
        trackerStatus: 'read',
        populationComplete: true,
        dependenciesCollected: false,
        gitStatus: 'read',
        totalCommitsScanned: 1,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: 2,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 0,
        historyCollected: false,
        historySkippedReason: 'tracker-unsupported',
      },
    };
    const synthOverlay = {
      syntheticUsage: {
        label: 'Illustrative usage',
        note: 'Synthetic test data.',
        rates: { 'priced-model': [3, 15, 0.3, 3.75] },
        events: [
          { kind: 'model', model: 'priced-model', input: 1000, output: 200 },
          { kind: 'model', model: 'unpriced-model', input: 500, output: 100, cacheRead: 250, cacheWrite: 0 },
          { kind: 'tool', tool: null, outcome: 'succeeded' },
          { kind: 'tool', outcome: 'failed' },
          { kind: 'tool', tool: 'read_file', outcome: 'succeeded' },
        ],
      },
    };
    writeFileSync(f4, renderTrajectoryHtml(epicOnlySnap, { enableFeedback: false, compactClosedDays: 30, overlay: synthOverlay }));
    await p.goto(`file://${f4}#bets`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.posture');
    const epicOnlyText = await p.locator('#app').textContent();
    if (!epicOnlyText.includes('1Open items') && !epicOnlyText.includes('1 Open items')) {
      edgeErrors.push(`Epic-only posture open count disagreed with Open work · 1`);
    }
    if (!epicOnlyText.includes('Marked blocked')) {
      edgeErrors.push('GitHub unsupported-dependency posture did not label blocked count as Marked blocked');
    }
    if (epicOnlyText.includes('no epics, blocking dependencies')) {
      edgeErrors.push(`Epic-only empty state falsely claimed no epics exist`);
    }
    // Compact HTML (>30d closed item) MUST retain individual assignees in #mixAssignee (R3-F1 / R3-07).
    await p.evaluate(() => { location.hash = 'mix'; });
    await p.waitForSelector('#mixAssignee');
    const compactAssigneeOpts = await p.locator('#mixAssignee option').evaluateAll((els) => els.map((e) => e.getAttribute('value')));
    if (!compactAssigneeOpts.includes('v:alex') || !compactAssigneeOpts.includes('v:sam')) {
      edgeErrors.push(`Compact HTML dropped individual assignees: ${compactAssigneeOpts.join(',')}`);
    }
    // Synthetic usage renders unpriced models and shows Unknown cache % when cacheRead is missing (R3-12).
    await p.evaluate(() => { location.hash = 'changes'; });
    await p.waitForSelector('[data-do="sample"]');
    await p.click('[data-do="sample"]');
    await p.waitForSelector('.demo table');
    const modelRows = await p.locator('.demo table').first().locator('tbody tr').evaluateAll((rows) =>
      rows.map((tr) => [...tr.querySelectorAll('th,td')].map((c) => c.textContent?.trim() || '')),
    );
    const pricedRow = modelRows.find((r) => r[0] === 'priced-model');
    const unpricedRow = modelRows.find((r) => r[0] === 'unpriced-model');
    if (!pricedRow || pricedRow[4] !== 'Unknown' || pricedRow[5] !== 'Unknown') {
      edgeErrors.push(`Synthetic usage fabricated 0/0% for missing cacheRead on priced-model: ${JSON.stringify(pricedRow)}`);
    }
    if (!unpricedRow || unpricedRow[5] !== '50%' || unpricedRow[7] !== 'Unknown (unpriced)') {
      edgeErrors.push(`Synthetic usage omitted or miscalculated unpriced-model: ${JSON.stringify(unpricedRow)}`);
    }
    const toolTableText = await p.locator('.demo table').nth(1).textContent();
    if (toolTableText.includes('undefined') || !toolTableText.includes('Withheld by screening') || !toolTableText.includes('Unknown tool')) {
      edgeErrors.push(`Synthetic tool table rendered undefined or missed withheld/unknown labels: ${toolTableText}`);
    }
    // Unmodeled-only effort formula must say "No modeled records", never "0 h · 1 unmodeled record" (ASR-14).
    await p.click('#loe');
    await p.waitForSelector('#effortFormula');
    const effortText = await p.locator('#effortFormula').textContent();
    if (!effortText.includes('No modeled records') || effortText.startsWith('0 h')) {
      edgeErrors.push(`Unmodeled-only effort formula falsely printed 0 h: ${effortText}`);
    }

    // 4) Unknown-status-only snapshot NEVER claims "Only deferred work remains" / "Deferred items", AND sub-ms closure/timeline precision (R4-04 / R4-09 / R4-F1).
    const f5 = join(tmp, 'edge-unknown-and-subms.html');
    const unkAndSubMsSnap = {
      schema: 'trajectory-snapshot/v1',
      project: { id: '3'.repeat(64), name: 'unk-subms', tracker: 'beads' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.0009Z',
      areas: ['Core'],
      areaSource: 'auto-derived',
      items: [
        { id: 'u-1', uri: 'u:u1', name: 'Status unknown item', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
        { id: 'c-in', uri: 'u:cin', name: 'Closed within capture ms', kind: 'task', status: 'closed', priority: 2, created: '2026-12-01T00:00:00.000Z', closed: '2026-12-20T00:00:00.0005Z', ready: false, requires: [], area: 0, refs: [] },
        { id: 'c-after', uri: 'u:caft', name: 'Closed past capture sub-ms', kind: 'task', status: 'closed', priority: 2, created: '2026-12-01T00:00:00.000Z', closed: '2026-12-20T00:00:00.000999Z', ready: false, requires: [], area: 0, refs: [] },
      ],
      details: {
        'u-1': {
          labels: [],
          comments: [
            { actor: 'alice', time: '2026-12-20T00:00:00.0001Z', text: 'older sub-ms comment' },
            { actor: 'bob', time: '2026-12-20T00:00:00.0008Z', text: 'newer sub-ms comment' },
          ],
          events: [{ type: 'dependency_added', time: '2026-12-20T00:00:00.0002Z', actor: 'alice', related: 'missing-outside-9' }],
        },
        'c-in': { labels: [], comments: [], events: [] },
        'c-after': { labels: [], comments: [], events: [] },
      },
      gitrefs: {},
      coverage: {
        trackerStatus: 'read',
        populationComplete: true,
        dependenciesCollected: true,
        gitStatus: 'read',
        totalCommitsScanned: 1,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: 3,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 0,
        historyCollected: true,
      },
    };
    writeFileSync(f5, renderTrajectoryHtml(unkAndSubMsSnap, { enableFeedback: false }));
    await p.goto(`file://${f5}#bets`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.posture');
    const unkBetsText = await p.locator('#app').textContent();
    if (unkBetsText.includes('Only deferred work') || unkBetsText.includes('Deferred items') || !unkBetsText.includes('Unknown-status items · 1')) {
      edgeErrors.push(`Unknown-only Next bets mislabeled unknown items as deferred: ${unkBetsText}`);
    }
    await p.evaluate(() => { location.hash = 'changes'; });
    await p.waitForSelector('.metricbar');
    const closedMetricText = await p.locator('.metricbar button', { hasText: 'Closed records' }).textContent();
    if (!closedMetricText.includes('1Closed records') && !closedMetricText.includes('1 Closed records')) {
      edgeErrors.push(`Sub-ms all-history Change review included post-capture .000999Z closure: ${closedMetricText}`);
    }
    // Unknown-status-only snapshot must NOT render "1 Unfinished now" (ASR-03).
    const unfinMetricText = await p.locator('.metricbar button', { hasText: 'Unfinished now' }).textContent();
    if (!unfinMetricText.includes('0') || !unfinMetricText.includes('+1 unknown')) {
      edgeErrors.push(`Unknown-status-only Change review miscounted Unfinished now: ${unfinMetricText}`);
    }
    await p.evaluate(() => { location.hash = 'work/u-1'; });
    await p.waitForSelector('.detailTabs [data-pane="Timeline"]');
    await p.click('.detailTabs [data-pane="Timeline"]');
    await p.waitForSelector('ol.events li');
    const timelineItems = await p.locator('ol.events li').evaluateAll((els) => els.map((e) => e.textContent || ''));
    if (timelineItems.length < 2 || !timelineItems[0].includes('newer sub-ms comment')) {
      edgeErrors.push(`Work Detail Timeline sorted .0001Z before .0008Z: ${JSON.stringify(timelineItems)}`);
    }
    // Dangling event.related renders as non-clickable text (never a dead data-item button, ASR-07).
    const danglingBtnCount = await p.locator('ol.events button[data-item="missing-outside-9"]').count();
    const timelineText = await p.locator('ol.events').textContent();
    if (danglingBtnCount !== 0 || !timelineText.includes('outside capture')) {
      edgeErrors.push(`Dangling event.related rendered dead button or missed outside-capture note: count=${danglingBtnCount}`);
    }
    // Mobile viewport keeps .directLink (Open link ↗) visible in Work Detail sticky header (ASR-15).
    await p.setViewportSize({ width: 390, height: 844 });
    const mobileDirectVisible = await p.locator('#modal .directLink').isVisible();
    if (!mobileDirectVisible) {
      edgeErrors.push('Work Detail .directLink (Open link) was hidden on mobile viewport');
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.keyboard.press('Escape');
    // Verify no internal governance codes (VIS-2 / SEC-5) appear in user-facing Sources modal (Neon F-9b).
    await p.click('button[data-do="sources"]');
    await p.waitForSelector('#modal .proposal');
    const sourcesText = await p.locator('#modal .proposal').textContent();
    if (sourcesText.includes('VIS-2') || sourcesText.includes('SEC-5')) {
      edgeErrors.push(`Sources modal exposed internal governance code: ${sourcesText}`);
    }
    await p.keyboard.press('Escape');

    // 5) R5-07..R5-13 & R5-19 cross-surface checks: Evidence closure text (unknown/deferred/open), Work mix filter separation
    //    (Unknown status vs Unknown readiness vs Open), known prereq cited only by unknown dependent + transitive unknown chain,
    //    deferred-only dependent alignment, >60 unknown-dependent Browse all expansion, and unspecified-reason history fallback.
    const f6 = join(tmp, 'edge-r5-contracts.html');
    const manyUnkKids = Array.from({ length: 61 }, (_, i) => ({
      id: `uk-${String(i + 1).padStart(2, '0')}`,
      uri: `u:uk${i + 1}`,
      name: `Unknown dependent ${i + 1}`,
      kind: 'task',
      status: 'unknown',
      priority: 2,
      created: '2026-12-05T00:00:00.000Z',
      ready: null,
      requires: ['known-only-unk'],
      area: 0,
      refs: [],
    }));
    const r5Items = [
      { id: 'known-only-unk', uri: 'u:kou', name: 'Known prereq cited only by unknown', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
      ...manyUnkKids,
      { id: 'chain-root', uri: 'u:cr', name: 'Chain root open', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T01:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'chain-mid', uri: 'u:cm', name: 'Chain mid open', kind: 'task', status: 'blocked', priority: 2, created: '2026-12-01T02:00:00.000Z', ready: false, requires: ['chain-root'], area: 0, refs: [] },
      { id: 'chain-leaf-unk', uri: 'u:clu', name: 'Chain leaf unknown', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T03:00:00.000Z', ready: null, requires: ['chain-mid'], area: 0, refs: [] },
      { id: 'def-prereq', uri: 'u:dp', name: 'Open prereq for deferred only', kind: 'task', status: 'open', priority: 2, created: '2026-12-02T00:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'def-only-kid', uri: 'u:dok', name: 'Deferred dependent', kind: 'task', status: 'deferred', priority: 3, created: '2026-12-02T01:00:00.000Z', ready: false, requires: ['def-prereq'], area: 0, refs: [] },
      { id: 'def-bridge-root', uri: 'u:dbr', name: 'Deferred-bridge root', kind: 'task', status: 'open', priority: 1, created: '2026-12-02T02:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'def-bridge-mid', uri: 'u:dbm', name: 'Deferred bridge mid', kind: 'task', status: 'deferred', priority: 2, created: '2026-12-02T02:01:00.000Z', ready: false, requires: ['def-bridge-root'], area: 0, refs: [] },
      { id: 'def-bridge-u1', uri: 'u:dbu1', name: 'Unknown behind deferred', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-02T02:02:00.000Z', ready: null, requires: ['def-bridge-mid'], area: 0, refs: [] },
      { id: 'big-epic', uri: 'u:bige', name: 'Large parent epic', kind: 'epic', status: 'open', priority: 3, created: '2026-12-02T03:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
      ...Array.from({ length: 301 }, (_, i) => ({
        id: `big-ch-${String(i + 1).padStart(3, '0')}`,
        uri: `u:bc${i + 1}`,
        name: `Epic child ${i + 1}`,
        kind: 'task',
        status: 'closed',
        priority: 3,
        created: '2026-12-02T04:00:00.000Z',
        closed: '2026-12-03T04:00:00.000Z',
        parent: 'big-epic',
        ready: false,
        requires: [],
        area: 0,
        refs: [],
      })),
      { id: 'open-unres', uri: 'u:ou', name: 'Open with unresolved prereq', kind: 'task', status: 'open', priority: 2, created: '2026-12-03T00:00:00.000Z', ready: true, requires: [], unresolvedRequires: 1, area: 0, refs: [] },
    ];
    const r5Snap = {
      schema: 'trajectory-snapshot/v1',
      project: { id: '4'.repeat(64), name: 'r5-contracts', tracker: 'beads' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.000Z',
      areas: ['Core'],
      areaSource: 'auto-derived',
      items: r5Items,
      details: Object.fromEntries(r5Items.map((it) => [it.id, { labels: [], comments: [], events: [] }])),
      gitrefs: {},
      coverage: {
        trackerStatus: 'read',
        populationComplete: true,
        dependenciesCollected: true,
        gitStatus: 'read',
        totalCommitsScanned: 1,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: r5Items.length,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 1,
        historyCollected: false,
      },
    };
    writeFileSync(f6, renderTrajectoryHtml(r5Snap, { enableFeedback: false }));
    await p.goto(`file://${f6}#gates`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('[data-select="known-only-unk"]');
    // Queue row for known-only-unk shows — / —, and chain-root shows 1 / 1+ (R5-09 / Claude Low #1).
    const kouRowCols = await p.locator('[data-select="known-only-unk"] strong').allTextContents();
    const crRowCols = await p.locator('[data-select="chain-root"] strong').allTextContents();
    if (JSON.stringify(kouRowCols) !== JSON.stringify(['—', '—'])) {
      edgeErrors.push(`known-only-unk queue row did not show — / —: ${JSON.stringify(kouRowCols)}`);
    }
    if (JSON.stringify(crRowCols) !== JSON.stringify(['1', '1+'])) {
      edgeErrors.push(`chain-root queue row did not show 1 / 1+: ${JSON.stringify(crRowCols)}`);
    }
    // `Has downstream dependents` (`unlocks`) includes known-only-unk, chain-root, and def-prereq!
    await p.selectOption('#qBlock', 'unlocks');
    const downIds = await p.locator('#queue-list .qr[data-select]').evaluateAll((els) => els.map((e) => e.getAttribute('data-select')));
    if (!downIds.includes('known-only-unk') || !downIds.includes('chain-root') || !downIds.includes('def-prereq')) {
      edgeErrors.push(`Has downstream dependents missed expected items: ${downIds.join(',')}`);
    }
    await p.selectOption('#qBlock', 'all');
    // Select known-only-unk: pills show Clears Unknown & Reach Unknown, and >60 unknown dependents expose Browse all 61 ↗ (R5-09 / R5-12).
    await p.click('[data-select="known-only-unk"]');
    const kouDetail = await p.locator('#question').textContent();
    if (!kouDetail.includes('Clears Unknown') || !kouDetail.includes('Reach Unknown') || !kouDetail.includes('Browse all 61')) {
      edgeErrors.push(`known-only-unk detail missing Unknown pills or Browse all 61: ${kouDetail}`);
    }
    const browseUnkBtn = p.locator('#question button', { hasText: 'Browse all 61' });
    await browseUnkBtn.focus();
    await p.keyboard.press('Enter');
    await p.waitForSelector('#modal #shown');
    const modalShown = await p.locator('#modal #shown').textContent();
    if (!modalShown.includes('61 of 61')) {
      edgeErrors.push(`Browse all unknown dependents modal count wrong: ${modalShown}`);
    }
    await p.keyboard.press('Escape');
    // Select chain-root: pill shows +unknown downstream.
    await p.click('[data-select="chain-root"]');
    const crDetail = await p.locator('#question').textContent();
    if (!crDetail.includes('+unknown downstream')) {
      edgeErrors.push(`chain-root detail omitted +unknown downstream note: ${crDetail}`);
    }
    // Select def-prereq: 0 open clears, 1 deferred downstream, excluded from open unblocking counts (R5-10).
    await p.click('[data-select="def-prereq"]');
    const dpDetail = await p.locator('#question').textContent();
    if (!dpDetail.includes('Clears 0 directly') || !dpDetail.includes('1 deferred downstream') || !dpDetail.includes('excluded from open unblocking counts')) {
      edgeErrors.push(`def-prereq deferred-dependent alignment wrong: ${dpDetail}`);
    }
    // Deferred-bridge transitive unknown (`def-bridge-root <- def-bridge-mid (deferred) <- def-bridge-u1 (unknown)`) agrees across queue (0 / —) and detail (Clears 0 directly + Reach Unknown) (ASR-11 / Neon F-2).
    const dbrCols = await p.locator('[data-select="def-bridge-root"] strong').allTextContents();
    if (JSON.stringify(dbrCols) !== JSON.stringify(['0', '—'])) {
      edgeErrors.push(`def-bridge-root queue cells wrong: ${JSON.stringify(dbrCols)}`);
    }
    await p.click('[data-select="def-bridge-root"]');
    const dbrDetail = await p.locator('#question').textContent();
    if (!dbrDetail.includes('Clears 0 directly') || !dbrDetail.includes('Reach Unknown') || !dbrDetail.includes('1 deferred downstream')) {
      edgeErrors.push(`def-bridge-root detail pills disagreed with queue row: ${dbrDetail}`);
    }
    // Work Detail Relationships >300 children exposes Browse all 301 expansion (ASR-13).
    await p.evaluate(() => { location.hash = 'work/big-epic'; });
    await p.waitForSelector('.detailTabs [data-pane="Relationships"]');
    await p.click('.detailTabs [data-pane="Relationships"]');
    const relBrowseBtn = p.locator('#modal .tabContent button', { hasText: 'Browse all 301' });
    if ((await relBrowseBtn.count()) !== 1) {
      edgeErrors.push('Work Detail Relationships omitted Browse all 301 expansion for >300 children');
    } else {
      await relBrowseBtn.click();
      await p.waitForSelector('#modal #shown');
      const relShown = await p.locator('#modal #shown').textContent();
      if (!relShown.includes('301 of 301')) {
        edgeErrors.push(`Relationships Browse all modal count wrong: ${relShown}`);
      }
      await p.keyboard.press('Escape');
    }
    // Work Detail Evidence closure explanation (R5-07) & unspecified historySkippedReason fallback (R5-13):
    for (const [id, expectedClosure] of [
      ['uk-01', 'Closure status was unknown at capture.'],
      ['def-only-kid', 'Work was deferred at capture.'],
      ['def-prereq', 'Work was still open at capture.'],
    ]) {
      await p.evaluate((targetId) => { location.hash = `work/${targetId}`; }, id);
      await p.waitForSelector('.detailTabs [data-pane="Evidence"]');
      await p.click('.detailTabs [data-pane="Evidence"]');
      const evText = await p.locator('#modal .tabContent').textContent();
      if (!evText.includes(expectedClosure)) {
        edgeErrors.push(`Evidence closure copy wrong for ${id}: expected "${expectedClosure}", got ${evText}`);
      }
    }
    await p.click('.detailTabs [data-pane="Timeline"]');
    const unspecTimeline = await p.locator('#modal .tabContent').textContent();
    if (!unspecTimeline.includes('reason unspecified') || unspecTimeline.includes('No tracker events recorded at capture')) {
      edgeErrors.push(`Missing historySkippedReason fabricated empty history: ${unspecTimeline}`);
    }
    await p.keyboard.press('Escape');
    // Work mix status filter separates raw Unknown status from Unknown readiness (R5-08),
    // and Unfinished aligns with Change review (excluding unknown-status) while Non-closed (incl. unknown) includes them (Codex R2-05):
    await p.evaluate(() => { location.hash = 'mix'; });
    await p.waitForSelector('#mixStatus');
    await p.click('[data-metric="created"]');
    await p.selectOption('#mixStatus', 'Unknown status');
    const mixUnkStatusSide = await p.locator('#mix-results .side').textContent();
    const mixUnkStatusSum = await p.locator('#mixFilterSummary').textContent();
    if (!mixUnkStatusSide.includes('0 open · 63 unknown status') || !mixUnkStatusSum.includes('63 created total')) {
      edgeErrors.push(`Work mix Unknown status filter leaked open unresolved item: side=${mixUnkStatusSide} sum=${mixUnkStatusSum}`);
    }
    await p.selectOption('#mixStatus', 'Unknown readiness');
    const mixUnkReadySide = await p.locator('#mix-results .side').textContent();
    const mixUnkReadySum = await p.locator('#mixFilterSummary').textContent();
    if (!mixUnkReadySide.includes('1 open') || mixUnkReadySide.includes('unknown status') || !mixUnkReadySum.includes('1 created total')) {
      edgeErrors.push(`Work mix Unknown readiness filter mixed unknown status items: side=${mixUnkReadySide} sum=${mixUnkReadySum}`);
    }
    await p.selectOption('#mixStatus', 'Unfinished');
    const mixUnfSide = await p.locator('#mix-results .side').textContent();
    const mixUnfSum = await p.locator('#mixFilterSummary').textContent();
    if (mixUnfSide.includes('unknown status') || !mixUnfSum.includes('9 created total')) {
      edgeErrors.push(`Work mix Unfinished filter did not exclude unknown-status items: side=${mixUnfSide} sum=${mixUnfSum}`);
    }
    await p.selectOption('#mixStatus', 'Non-closed (incl. unknown)');
    const mixNonClosedSide = await p.locator('#mix-results .side').textContent();
    const mixNonClosedSum = await p.locator('#mixFilterSummary').textContent();
    if (!mixNonClosedSide.includes('63 unknown status') || !mixNonClosedSum.includes('72 created total')) {
      edgeErrors.push(`Work mix Non-closed (incl. unknown) filter missed unknown-status items: side=${mixNonClosedSide} sum=${mixNonClosedSum}`);
    }

    // 6) Round 2 ASR browser contracts:
    //    - Codex R2-06: Next bets readiness over openNonEpic only (ready epic + ready:null non-epic -> Open items; mixed non-epic -> partial disclosure)
    //    - Neon R2-F2 / Codex R2-07: Beads conditional-blocks partial dependency reason surfaced without blaming malformed entries
    //    - Neon R2-F5: mixed direct + transitive unknown downstream pill shows (+unknown downstream), never (+1 unknown)
    //    - Codex R2-13: Sources modal contains zero SEC-5/VIS-2 internal codes even with withheld commit/tracker reasons
    const f7 = join(tmp, 'edge-r2-readiness-and-mixed-unk.html');
    const r2Items = [
      { id: 'r2-epic', uri: 'u:r2e', name: 'Ready epic only', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
      { id: 'r2-root', uri: 'u:r2r', name: 'Mixed unknown root', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T01:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
      { id: 'r2-u1', uri: 'u:r2u1', name: 'Direct unknown dep', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T02:00:00.000Z', ready: null, requires: ['r2-root'], area: 0, refs: [] },
      { id: 'r2-b', uri: 'u:r2b', name: 'Blocked bridge', kind: 'task', status: 'blocked', priority: 2, created: '2026-12-01T03:00:00.000Z', ready: null, requires: ['r2-root'], area: 0, refs: [] },
      { id: 'r2-u2', uri: 'u:r2u2', name: 'Transitive unknown 1', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T04:00:00.000Z', ready: null, requires: ['r2-b'], area: 0, refs: [] },
      { id: 'r2-u3', uri: 'u:r2u3', name: 'Transitive unknown 2', kind: 'task', status: 'unknown', priority: 2, created: '2026-12-01T05:00:00.000Z', ready: null, requires: ['r2-b'], area: 0, refs: [] },
    ];
    const r2BaseSnap = {
      schema: 'trajectory-snapshot/v1',
      project: { id: '5'.repeat(64), name: 'r2-contracts', tracker: 'beads' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.000Z',
      areas: ['Core'],
      areaSource: 'auto-derived',
      items: r2Items,
      details: Object.fromEntries(r2Items.map((it) => [it.id, { labels: [], comments: [], events: [] }])),
      gitrefs: {},
      coverage: {
        trackerStatus: 'read',
        populationComplete: true,
        dependenciesCollected: true,
        gitStatus: 'partial',
        gitReason: '1 matching commit subject(s) withheld by SEC-5 screening.',
        withheldCommitSubjects: 1,
        totalCommitsScanned: 3,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: r2Items.length,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 0,
        historyCollected: true,
      },
    };
    writeFileSync(f7, renderTrajectoryHtml(r2BaseSnap, { enableFeedback: false }));
    await p.goto(`file://${f7}#bets`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.posture');
    const r2PostureAllNull = await p.locator('.posture').textContent();
    if (!r2PostureAllNull.includes('Open items') || r2PostureAllNull.includes('Ready to start (non-epic)')) {
      edgeErrors.push(`Next bets falsely rendered Ready to start when all open non-epic items had ready:null: ${r2PostureAllNull}`);
    }
    await p.evaluate(() => { location.hash = 'gates'; });
    await p.waitForSelector('[data-select="r2-root"]');
    await p.click('[data-select="r2-root"]');
    const r2RootDetail = await p.locator('#question').textContent();
    if (!r2RootDetail.includes('Clears 1 directly (+1 unknown)') || !r2RootDetail.includes('Reach 1 (+unknown downstream)') || r2RootDetail.includes('Reach 1 (+1 unknown)')) {
      edgeErrors.push(`Mixed direct+transitive unknown downstream pills wrong: ${r2RootDetail}`);
    }
    // Historical collector SEC-5 wording is translated at presentation boundary in Sources modal AND Evidence tab (Codex R3-07).
    await p.click('button[data-do="sources"]');
    await p.waitForSelector('#modal .proposal');
    const r2SourcesText = await p.locator('#modal .proposal').textContent();
    if (r2SourcesText.includes('SEC-5') || r2SourcesText.includes('VIS-2') || !r2SourcesText.includes('content screening')) {
      edgeErrors.push(`Sources modal leaked internal governance code or missed translation: ${r2SourcesText}`);
    }
    await p.keyboard.press('Escape');
    await p.evaluate(() => { location.hash = 'work/r2-root'; });
    await p.waitForSelector('.detailTabs [data-pane="Evidence"]');
    await p.click('.detailTabs [data-pane="Evidence"]');
    const r2EvText = await p.locator('#modal .tabContent').textContent();
    if (r2EvText.includes('SEC-5') || r2EvText.includes('VIS-2')) {
      edgeErrors.push(`Evidence tab leaked internal governance code: ${r2EvText}`);
    }
    await p.keyboard.press('Escape');

    // Unified unknown-readiness membership across Next bets, Work mix, Browse, and Badges (Codex R2-06 / R3-04):
    // r2-open-null (open, ready:null) MUST be the sole Unknown readiness item; r2-b (blocked, ready:null) is Blocked, never Unknown readiness!
    const f7b = join(tmp, 'edge-r2-mixed-ready-and-cond.html');
    const r2MixedItems = [
      ...r2Items.map((it) => (it.id === 'r2-root' ? { ...it, ready: true } : it)),
      { id: 'r2-open-null', uri: 'u:r2on', name: 'Open without readiness', kind: 'task', status: 'open', priority: 2, created: '2026-12-01T06:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
    ];
    const r2MixedSnap = {
      ...r2BaseSnap,
      items: r2MixedItems,
      details: Object.fromEntries(r2MixedItems.map((it) => [it.id, { labels: [], comments: [], events: [] }])),
      coverage: { ...r2BaseSnap.coverage, totalItems: r2MixedItems.length },
    };
    writeFileSync(f7b, renderTrajectoryHtml(r2MixedSnap, { enableFeedback: false }));
    await p.goto(`file://${f7b}#bets`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.posture');
    const r2MixedPosture = await p.locator('.posture').textContent();
    if (!r2MixedPosture.includes('Ready to start (non-epic)') || !r2MixedPosture.includes('1 open non-epic item(s) have unknown readiness')) {
      edgeErrors.push(`Mixed non-epic readiness omitted or miscounted unknown-readiness disclosure: ${r2MixedPosture}`);
    }
    await p.evaluate(() => { location.hash = 'mix'; });
    await p.waitForSelector('#mixStatus');
    await p.click('[data-metric="created"]');
    await p.selectOption('#mixStatus', 'Unknown readiness');
    const r2MixUnkReadySum = await p.locator('#mixFilterSummary').textContent();
    if (!r2MixUnkReadySum.includes('1 created total')) {
      edgeErrors.push(`Work mix Unknown readiness disagreed with Next bets (expected 1): ${r2MixUnkReadySum}`);
    }
    await p.click('button[data-do="all"]');
    await p.waitForSelector('#modal #filter');
    await p.selectOption('#modal #filter', 'Unknown readiness');
    const browseUnkReadyIds = await p.locator('#modal .results .record').evaluateAll((els) => els.map((e) => e.getAttribute('data-item')));
    if (JSON.stringify(browseUnkReadyIds) !== JSON.stringify(['r2-open-null'])) {
      edgeErrors.push(`Browse Unknown readiness IDs disagreed with Next bets: ${JSON.stringify(browseUnkReadyIds)}`);
    }
    const openNullBadge = await p.locator('#modal .results .record[data-item="r2-open-null"] .badge').textContent();
    if (openNullBadge !== 'Unknown readiness') {
      edgeErrors.push(`Null-readiness unblocked item badge wrong: ${openNullBadge}`);
    }
    await p.selectOption('#modal #filter', 'Blocked');
    const blockedBadge = await p.locator('#modal .results .record[data-item="r2-b"] .badge').textContent();
    if (blockedBadge !== 'Blocked') {
      edgeErrors.push(`Blocked null-readiness item badge wrong: ${blockedBadge}`);
    }
    await p.keyboard.press('Escape');

    // Direct render of historical snapshot lacking `priorUnfinishedBasis` (both pre-A-546 and A-546-shaped):
    // Change review must NOT fabricate "moved from X to Y" or "reopened/adjusted" and uses neutral basis wording (Codex R3-03 / R4-05)!
    const f7d = join(tmp, 'edge-r3-legacy-basis.html');
    const legacyBasisSnap = {
      schema: 'trajectory-snapshot/v1',
      project: { id: '6'.repeat(64), name: 'legacy-basis', tracker: 'beads' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.000Z',
      previous: '2026-12-10T00:00:00.000Z',
      priorUnfinishedCount: 1,
      areas: ['Core'],
      areaSource: 'auto-derived',
      items: [
        { id: 'leg-u', uri: 'u:lu', name: 'Unchanged unknown item', kind: 'task', status: 'unknown', old: 'unknown', priority: 2, created: '2026-12-01T00:00:00.000Z', ready: null, requires: [], area: 0, refs: [] },
        { id: 'leg-c', uri: 'u:lc', name: 'Dated window closure', kind: 'task', status: 'closed', old: 'open', priority: 2, created: '2026-12-01T00:00:00.000Z', closed: '2026-12-15T00:00:00.000Z', ready: false, requires: [], area: 0, refs: [] },
      ],
      details: { 'leg-u': { labels: [], comments: [], events: [] }, 'leg-c': { labels: [], comments: [], events: [] } },
      gitrefs: {},
      coverage: {
        trackerStatus: 'read',
        populationComplete: true,
        dependenciesCollected: true,
        gitStatus: 'read',
        totalCommitsScanned: 1,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: 2,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 0,
        historyCollected: true,
      },
    };
    writeFileSync(f7d, renderTrajectoryHtml(legacyBasisSnap, { enableFeedback: false }));
    await p.goto(`file://${f7d}#changes`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.flowNote');
    const legacyChangesText = await p.locator('#app').textContent();
    if (
      !legacyChangesText.includes('Earlier confirmed unfinished count and net movement are Unknown') ||
      !legacyChangesText.includes('the earlier snapshot does not establish how unfinished work was counted') ||
      !legacyChangesText.includes('stored historical count: 1') ||
      legacyChangesText.includes('predates confirmed-live') ||
      legacyChangesText.includes('raw historical non-closed count') ||
      legacyChangesText.includes('moved from 1 to 0') ||
      legacyChangesText.includes('reopened/adjusted')
    ) {
      edgeErrors.push(`Direct render of historical snapshot without basis manufactured movement or overstated era: ${legacyChangesText}`);
    }

    const f7c = join(tmp, 'edge-r2-cond-blocks.html');
    const r2CondSnap = {
      ...r2BaseSnap,
      coverage: {
        ...r2BaseSnap.coverage,
        trackerStatus: 'partial',
        dependenciesCollected: false,
        trackerReason: '1 item(s) had conditional-blocks/waits-for dependency links not modeled as unconditional blocks.',
      },
    };
    writeFileSync(f7c, renderTrajectoryHtml(r2CondSnap, { enableFeedback: false }));
    await p.goto(`file://${f7c}#gates`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#queue-list .proof');
    const condProof = await p.locator('#queue-list .proof').textContent();
    if (!condProof.includes('conditional-blocks/waits-for') || condProof.includes('malformed and skipped')) {
      edgeErrors.push(`Beads conditional-blocks partial dep wording blamed malformed entries: ${condProof}`);
    }

    // 7) Windowed queue pagination + O(1) queue row rendering on live-chain-4000 & 2,000-unknown-dependent fan-out (Codex R2-08 / R2-10 / R3-06 / Claude F5):
    const { buildSyntheticSnapshot } = await import(join(pkgRoot, 'dist', 'cli', 'benchmark.js'));
    const f8 = join(tmp, 'edge-chain-4000.html');
    const chainSnap = buildSyntheticSnapshot(4000, { liveChain: true });
    chainSnap.areas = ['Core'];
    writeFileSync(f8, renderTrajectoryHtml(chainSnap, { enableFeedback: false }));
    const chainT0 = Date.now();
    await p.goto(`file://${f8}#work/chain-03999`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#modal [data-jump="chain-03999"]');
    await p.click('#modal [data-jump="chain-03999"]');
    await p.waitForSelector('#queue-list .qr[data-select="chain-03999"][aria-pressed="true"]');
    const chainJumpMs = Date.now() - chainT0;
    const pageSummary = await p.locator('#queue-list').textContent();
    if (!pageSummary.includes('Showing items 3751–4000 of 4000')) {
      edgeErrors.push(`Jump to chain-03999 did not render windowed page 3751–4000: ${pageSummary.slice(-200)}`);
    }
    if (chainJumpMs > 10_000) {
      edgeErrors.push(`live-chain-4000 queue render took too long (${chainJumpMs}ms)`);
    }
    await p.click('#queue-list button[data-qpage="chain-03500"]');
    await p.waitForSelector('#queue-list .qr[data-select="chain-03500"][aria-pressed="true"]');
    const prevPageSummary = await p.locator('#queue-list').textContent();
    if (!prevPageSummary.includes('Showing items 3501–3750 of 4000')) {
      edgeErrors.push(`Previous 250 pagination failed: ${prevPageSummary.slice(-200)}`);
    }

    const f8b = join(tmp, 'edge-fanout-2000.html');
    const fanItems = [
      { id: 'fan-root', uri: 'u:fr', name: 'High fan-out root', kind: 'task', status: 'open', priority: 1, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
      ...Array.from({ length: 2000 }, (_, i) => ({
        id: `fan-u-${String(i + 1).padStart(4, '0')}`,
        uri: `u:fu${i + 1}`,
        name: `Unknown fan-out ${i + 1}`,
        kind: 'task',
        status: 'unknown',
        priority: 2,
        created: '2026-12-02T00:00:00.000Z',
        ready: null,
        requires: ['fan-root'],
        area: 0,
        refs: [],
      })),
    ];
    const fanSnap = {
      schema: 'trajectory-snapshot/v1',
      project: { id: '7'.repeat(64), name: 'fanout-2000', tracker: 'beads' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.000Z',
      areas: ['Core'],
      areaSource: 'auto-derived',
      items: fanItems,
      details: Object.fromEntries(fanItems.map((it) => [it.id, { labels: [], comments: [], events: [] }])),
      gitrefs: {},
      coverage: {
        trackerStatus: 'read',
        populationComplete: true,
        dependenciesCollected: true,
        gitStatus: 'read',
        totalCommitsScanned: 1,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: fanItems.length,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 0,
        historyCollected: true,
      },
    };
    writeFileSync(f8b, renderTrajectoryHtml(fanSnap, { enableFeedback: false }));
    await p.goto(`file://${f8b}#gates`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#queue-list .qr[data-select="fan-root"]');
    const fanDetail = await p.locator('#question').textContent();
    if (!fanDetail.includes('Clears Unknown') || !fanDetail.includes('Reach Unknown') || !fanDetail.includes('Browse all 2000')) {
      edgeErrors.push(`High unknown-dependent fan-out rendering wrong: ${fanDetail.slice(0, 250)}`);
    }

    // 8) Auto-derived epic Next bets explanation consistency across complete, partial, and unsupported dependency coverage (Codex R5-02):
    const makeEpicCovSnap = (mode) => ({
      schema: 'trajectory-snapshot/v1',
      project: { id: '8'.repeat(64), name: `epic-cov-${mode}`, tracker: mode === 'unsupported' ? 'github' : 'beads' },
      sha: 'a'.repeat(40),
      at: '2026-12-20T00:00:00.000Z',
      areas: ['Core'],
      areaSource: 'auto-derived',
      items: [
        { id: 'ec-1', uri: 'u:ec1', name: 'Active Epic', kind: 'epic', status: 'open', priority: 1, created: '2026-12-01T00:00:00.000Z', ready: true, requires: [], area: 0, refs: [] },
        { id: 'ec-2', uri: 'u:ec2', name: 'Open Child', kind: 'task', status: 'open', priority: 2, created: '2026-12-02T00:00:00.000Z', ready: true, parent: 'ec-1', requires: [], area: 0, refs: [] },
      ],
      details: {
        'ec-1': { labels: [], comments: [], events: [] },
        'ec-2': { labels: [], comments: [], events: [] },
      },
      gitrefs: {},
      coverage: {
        trackerStatus: mode === 'partial' ? 'partial' : 'read',
        populationComplete: true,
        dependenciesCollected: mode === 'complete',
        ...(mode === 'partial' ? { trackerReason: '1 item(s) had conditional-blocks/waits-for dependency links not modeled as unconditional blocks.' } : {}),
        gitStatus: 'read',
        totalCommitsScanned: 1,
        commitsMatchingItems: 0,
        itemsWithCommits: 0,
        totalItems: 2,
        withheldFields: 0,
        withheldTitles: 0,
        unresolvedRequiresCount: 0,
        historyCollected: true,
      },
    });
    for (const [mode, expWhy, expMeta] of [
      ['complete', '(1 open, 0 blocked).', '0 blocked'],
      ['partial', '(1 open, 0 blocked on recorded links). Dependency coverage is partial.', '0 blocked (partial)'],
      ['unsupported', '(1 open, 0 tracker-marked blocked). Structured blocking dependencies were not collected.', '0 marked blocked'],
    ]) {
      const f9 = join(tmp, `edge-epic-cov-${mode}.html`);
      writeFileSync(f9, renderTrajectoryHtml(makeEpicCovSnap(mode), { enableFeedback: false }));
      await p.goto(`file://${f9}#bets`, { waitUntil: 'domcontentloaded' });
      await p.waitForSelector('.options [data-bet="0"] .explain');
      const explain = await p.locator('.options [data-bet="0"] .explain').textContent();
      const meta = await p.locator('.options [data-bet="0"] .betMeta').textContent();
      if (!explain?.includes(expWhy) || !meta?.includes(expMeta)) {
        edgeErrors.push(`Epic ${mode} dep-coverage mismatch: explain=${explain}, meta=${meta}`);
      }
    }

    await p.close();
    results.push({ name: 'synthetic-edge-ui-contracts', errors: edgeErrors });
  }
} finally {
  await stopChild(serveProc);
  await stopChild(serveProc2);
  if (browser) await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}

process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
const failed = results.filter(
  (r) =>
    (r.errors?.length || 0) > 0 ||
    (r.extReqs?.length || 0) > 0 ||
    Boolean(r.badCommitHref) ||
    (r.expectsCommitLinks && (r.inspectedCommitRecord !== true || r.checkedCommitLinks === 0)) ||
    r.desktopOverflow ||
    r.mobileOverflow ||
    (r.hasItems && r.mobileModalOverflow !== false) ||
    r.isDark === false ||
    r.tabFocusOk === false ||
    r.postureParityOk === false ||
    (r.serveErrors?.length || 0) > 0 ||
    r.idempotent === false,
);
if (failed.length > 0) process.exit(1);
