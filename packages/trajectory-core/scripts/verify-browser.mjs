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
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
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

    // Verify Bets posture -> Dependency lab destination count parity (R5-16).
    let postureParityOk = true;
    if (!trackerUnavailable) {
      for (const target of ['decisions', 'blocked']) {
        await page.evaluate(() => { location.hash = 'bets'; });
        await page.waitForTimeout(40);
        const btn = page.locator(`[data-goto-queue="${target}"]`);
        const expectedCount = Number.parseInt((await btn.locator('b').textContent()) || '-1', 10);
        await btn.click();
        await page.waitForTimeout(40);
        const headText = (await page.locator('#qHeadTitle').textContent()) || '';
        const actualCount = Number.parseInt(headText, 10);
        if (actualCount !== expectedCount) {
          postureParityOk = false;
          errors.push(`Bets posture ${target} count (${expectedCount}) disagreed with Dependency lab (${headText})`);
        }
      }
      await page.evaluate(() => { location.hash = 'bets'; });
      await page.waitForTimeout(40);
    }

    // Measure desktop overflow AND keyboard tab focus restoration across ALL 4 tabs (including return to #bets).
    let desktopOverflow = false;
    let tabFocusOk = true;
    for (const hash of ['mix', 'gates', 'changes', 'bets']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(40);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (ov) desktopOverflow = true;
      const focusedActive = await page.evaluate(() => Boolean(document.activeElement?.matches('.tabs a.active')));
      if (!focusedActive) tabFocusOk = false;
    }

    // Check commit hrefs against the displayed record's exact expected SHA set (R5-19).
    let expectedShas = trackerUnavailable ? (snap.recentCommits || []).map((c) => c.sha) : [];
    await page.evaluate((h) => { location.hash = h; }, trackerUnavailable ? 'bets' : 'changes');
    await page.waitForTimeout(40);
    if (!trackerUnavailable) {
      const refMetric = page.locator('.metricbar button', { hasText: /With (?:admitted )?commit/ });
      if ((await refMetric.count()) > 0) {
        await refMetric.click();
        const firstRec = page.locator('#modal .results .record').first();
        if ((await firstRec.count()) > 0) {
          const itemId = await firstRec.getAttribute('data-item');
          const matchedItem = (snap.items || []).find((i) => i.id === itemId);
          expectedShas = Array.isArray(matchedItem?.refs) ? matchedItem.refs : [];
          await firstRec.click();
          await page.click('.detailTabs [data-pane="Evidence"]');
          await page.waitForTimeout(30);
        }
      }
    }
    const commitCheck = await page.evaluate(({ expectedPrefix, allowedShas }) => {
      const allowed = new Set(allowedShas);
      const links = [...document.querySelectorAll('a.commit')].map((a) => a.getAttribute('href') ?? '');
      const badIdx = links.findIndex((h) => {
        if (!expectedPrefix || !h) return true;
        if (!h.startsWith(expectedPrefix + '/commit/')) return true;
        const sha = h.slice((expectedPrefix + '/commit/').length);
        return !allowed.has(sha);
      });
      return { count: links.length, bad: badIdx >= 0 ? (links[badIdx] || '<empty>') : null };
    }, { expectedPrefix: repoUrl, allowedShas: expectedShas });
    const checkedCommitLinks = commitCheck.count;
    const badCommitHref = commitCheck.bad;
    await page.keyboard.press('Escape');

    // Verify dark mode toggle AND persistence across page reload (R3-27).
    await page.selectOption('[data-theme-choice]', 'dark');
    const isDarkNow = await page.evaluate(() => document.documentElement.hasAttribute('data-dark'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#app nav.tabs');
    const isDarkAfterReload = await page.evaluate(() => document.documentElement.hasAttribute('data-dark'));
    const isDark = isDarkNow && isDarkAfterReload;

    if (!trackerUnavailable) {
      await page.keyboard.press('/');
      const modalOpen = await page.evaluate(() => document.getElementById('modal').open);
      if (!modalOpen) errors.push('Browse shortcut / did not open modal');
      await page.keyboard.press('Escape');
    } else {
      const gitOnlyText = await page.evaluate(() => document.getElementById('app').textContent || '');
      if (gitOnlyText.includes('Browse 0 records')) errors.push('git-only leaked "Browse 0 records"');
    }

    // Measure mobile overflow on ALL 4 tabs!
    await page.setViewportSize({ width: 390, height: 844 });
    let mobileOverflow = false;
    for (const hash of ['bets', 'mix', 'gates', 'changes']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(40);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (ov) mobileOverflow = true;
    }

    results.push({
      name: t.name,
      loadMs,
      errors,
      extReqs,
      expectsCommitLinks,
      checkedCommitLinks,
      badCommitHref,
      desktopOverflow,
      mobileOverflow,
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

    // Verify "Open link ↗" in Work Detail modal opens authenticated in a new tab with #auth= stripped (Neon #2 / R5-13).
    await page1.click('#question [data-item]');
    await page1.waitForSelector('#modal a.directLink');
    const [popup] = await Promise.all([
      sharedCtx.waitForEvent('page'),
      page1.click('#modal a.directLink'),
    ]);
    await popup.waitForSelector('#modal .workDetail');
    const openLinkOk = await popup.evaluate(() =>
      Boolean(document.querySelector('#modal .workDetail')) &&
      !(document.body.textContent || '').includes('401 Authentication required') &&
      !location.hash.includes('auth=') &&
      location.hash.startsWith('#work/'),
    );
    await popup.close();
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
    (r.expectsCommitLinks && r.checkedCommitLinks === 0) ||
    r.desktopOverflow ||
    r.mobileOverflow ||
    r.isDark === false ||
    r.tabFocusOk === false ||
    r.postureParityOk === false ||
    (r.serveErrors?.length || 0) > 0 ||
    r.idempotent === false,
);
if (failed.length > 0) process.exit(1);
