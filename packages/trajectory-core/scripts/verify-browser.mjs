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

    // Check commit hrefs against exact snapshot repoUrl + commit SHA.
    await page.evaluate((h) => { location.hash = h; }, trackerUnavailable ? 'bets' : 'changes');
    await page.waitForTimeout(40);
    if (!trackerUnavailable) {
      const refMetric = page.locator('.metricbar button', { hasText: /With (?:admitted )?commit/ });
      if ((await refMetric.count()) > 0) {
        await refMetric.click();
        const firstRec = page.locator('#modal .results .record').first();
        if ((await firstRec.count()) > 0) {
          await firstRec.click();
          await page.click('.detailTabs [data-pane="Evidence"]');
          await page.waitForTimeout(30);
        }
      }
    }
    const commitCheck = await page.evaluate((expectedPrefix) => {
      const links = [...document.querySelectorAll('a.commit')].map((a) => a.getAttribute('href') || '');
      const bad = links.find((h) => {
        if (!expectedPrefix) return true;
        if (!h.startsWith(expectedPrefix + '/commit/')) return true;
        const sha = h.slice((expectedPrefix + '/commit/').length);
        return !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i.test(sha);
      }) || null;
      return { count: links.length, bad };
    }, repoUrl);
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
    });
    await page.close();
  }

  // Live --serve unauthenticated 401 gate + tokenized bootstrap + feedback retry idempotency test.
  if (!feedbackRepo) {
    results.push({ name: 'live-serve-retry-idempotency', serveErrors: ['No repository with non-empty constraint queue found for live feedback test'], idempotent: false });
  } else {
    const serveOut = join(tmp, 'live-serve');
    serveProc = spawn('node', [cli, 'open', feedbackRepo, '--out', serveOut, '--no-history', '--host', '127.0.0.1', '--port', '0'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const authUrl = await new Promise((res, rej) => {
      let buf = '';
      const timer = setTimeout(() => rej(new Error(`timeout waiting for serve URL: ${buf}`)), 60_000);
      serveProc.stdout.on('data', (d) => {
        buf += d.toString();
        const m = /serving:\s+(http:\/\/[^\s]+)/.exec(buf);
        if (m) { clearTimeout(timer); res(m[1]); }
      });
      serveProc.stderr.on('data', (d) => { buf += d.toString(); });
      serveProc.on('exit', (code) => { clearTimeout(timer); rej(new Error(`serve exited ${code}: ${buf}`)); });
    });

    const baseUrl = authUrl.split('?')[0];
    // Verify unauthenticated GET / returns 401 and leaks neither project data nor session token (SEC-1, R3-02).
    const unauthRes = await fetch(baseUrl);
    const unauthText = await unauthRes.text();
    const unauthBlocked = unauthRes.status === 401 && !unauthText.includes('feedbackToken');

    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const serveErrors = [];
    if (!unauthBlocked) serveErrors.push(`Expected unauthenticated GET / -> 401 without token, got ${unauthRes.status}`);
    page.on('pageerror', (e) => serveErrors.push(String(e)));
    let expectAbortErr = false;
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      if (expectAbortErr && m.text().includes('ERR_FAILED')) {
        expectAbortErr = false;
        return;
      }
      serveErrors.push(m.text());
    });

    const seenRequestIds = [];
    let droppedOnce = false;
    await page.route('**/feedback', async (route) => {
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

    await page.goto(`${authUrl}#gates`, { waitUntil: 'networkidle' });
    const urlStripped = await page.evaluate(() => location.search === '');
    if (!urlStripped) serveErrors.push('Bootstrap ?token= query parameter was not stripped from address bar');

    await page.click('[data-queue="all"]');
    await page.waitForSelector('[data-fb-text]');
    await page.fill('[data-fb-text]', 'Playwright retry idempotency check.');
    await page.click('[data-fb-submit]');
    await page.waitForFunction(() => (document.querySelector('[data-fb-status]')?.textContent || '').includes('Save unconfirmed'));
    await page.click('[data-fb-submit]');
    await page.waitForFunction(() => (document.querySelector('[data-fb-status]')?.textContent || '').includes('Saved locally'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('[data-queue="all"]');
    const persistedCount = await page.locator('[data-fb-history] .past').count();
    const idempotent = unauthBlocked && urlStripped && seenRequestIds.length === 2 && seenRequestIds[0] === seenRequestIds[1] && persistedCount === 1;
    results.push({ name: 'live-serve-retry-idempotency', serveErrors, unauthBlocked, urlStripped, idempotent, seenRequestIds, persistedCount });
    await page.close();
  }
} finally {
  await stopChild(serveProc);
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
    (r.serveErrors?.length || 0) > 0 ||
    r.idempotent === false,
);
if (failed.length > 0) process.exit(1);
