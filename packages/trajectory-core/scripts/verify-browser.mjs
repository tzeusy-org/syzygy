#!/usr/bin/env node
/**
 * Reproducible headless Chromium E2E verifier for @syzygy/trajectory-core.
 *
 * Verifies generated sites across desktop (1440x900) and mobile (390x844):
 * - Zero console/page errors, zero external network requests
 * - Zero horizontal overflow on ALL 4 tabs at BOTH desktop and mobile widths
 * - Real commit link hrefs (required whenever snapshot has commits + repoUrl)
 * - Dark mode toggle, keyboard tab focus restoration on hashchange, "/" Browse modal
 * - Live --serve feedback save + dropped-confirmation retry idempotency + reload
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
    gitOnly: false,
  })),
  {
    name: `${basename(resolve(repoArgs[0]))}-git-only`,
    dirName: `git-only-${basename(resolve(repoArgs[0]))}`,
    repo: resolve(repoArgs[0]),
    extra: ['--tracker', 'git-only', '--no-history'],
    gitOnly: true,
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
    const hasRepoUrl = typeof snap.project?.repoUrl === 'string' && /^https?:\/\//i.test(snap.project.repoUrl);
    const expectsCommitLinks = hasRepoUrl && (t.gitOnly ? (snap.recentCommits?.length || 0) > 0 : (snap.coverage?.itemsWithCommits || 0) > 0);
    if (!feedbackRepo && !t.gitOnly && Array.isArray(snap.items) && snap.items.some((i) => !i.closed && i.status !== 'closed')) {
      feedbackRepo = t.repo;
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

    // Measure desktop overflow on ALL 4 tabs + check keyboard focus restoration on hashchange.
    let desktopOverflow = false;
    let tabFocusOk = true;
    for (const hash of ['bets', 'mix', 'gates', 'changes']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(40);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (ov) desktopOverflow = true;
      if (hash !== 'bets') {
        const focusedActive = await page.evaluate(() => Boolean(document.activeElement?.matches('.tabs a.active')));
        if (!focusedActive) tabFocusOk = false;
      }
    }

    // Check commit hrefs: on git-only check recentCommits on #bets; on tracker repos open an item with commit refs in #changes -> Evidence tab.
    await page.evaluate((h) => { location.hash = h; }, t.gitOnly ? 'bets' : 'changes');
    await page.waitForTimeout(40);
    if (!t.gitOnly) {
      const refMetric = page.locator('.metricbar button', { hasText: 'With commit references' });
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
    const commitCheck = await page.evaluate(() => {
      const links = [...document.querySelectorAll('a.commit')].map((a) => a.getAttribute('href') || '');
      return { count: links.length, bad: links.find((h) => !/^https?:\/\/[^/]+\/.+\/commit\/[0-9a-f]+/i.test(h)) || null };
    });
    const checkedCommitLinks = commitCheck.count;
    const badCommitHref = commitCheck.bad;
    await page.keyboard.press('Escape');

    await page.selectOption('[data-theme-choice]', 'dark');
    const isDark = await page.evaluate(() => document.documentElement.hasAttribute('data-dark'));
    if (!t.gitOnly) {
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

  // Live --serve feedback round-trip + dropped-confirmation retry idempotency test on first eligible repo
  if (feedbackRepo) {
    const serveOut = join(tmp, 'live-serve');
    serveProc = spawn('node', [cli, 'open', feedbackRepo, '--out', serveOut, '--no-history', '--host', '127.0.0.1', '--port', '0'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const url = await new Promise((res, rej) => {
      let buf = '';
      const timer = setTimeout(() => rej(new Error(`timeout waiting for serve URL: ${buf}`)), 30_000);
      serveProc.stdout.on('data', (d) => {
        buf += d.toString();
        const m = /serving:\s+(http:\/\/[^\s]+)/.exec(buf);
        if (m) { clearTimeout(timer); res(m[1]); }
      });
      serveProc.stderr.on('data', (d) => { buf += d.toString(); });
      serveProc.on('exit', (code) => { clearTimeout(timer); rej(new Error(`serve exited ${code}: ${buf}`)); });
    });

    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const serveErrors = [];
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

    await page.goto(`${url}#gates`, { waitUntil: 'networkidle' });
    await page.click('[data-queue="all"]');
    if ((await page.locator('[data-fb-text]').count()) > 0) {
      await page.fill('[data-fb-text]', 'Playwright retry idempotency check.');
      await page.click('[data-fb-submit]');
      await page.waitForFunction(() => (document.querySelector('[data-fb-status]')?.textContent || '').includes('Save unconfirmed'));
      await page.click('[data-fb-submit]');
      await page.waitForFunction(() => (document.querySelector('[data-fb-status]')?.textContent || '').includes('Saved locally'));
      await page.reload({ waitUntil: 'networkidle' });
      await page.click('[data-queue="all"]');
      const persistedCount = await page.locator('[data-fb-history] .past').count();
      const idempotent = seenRequestIds.length === 2 && seenRequestIds[0] === seenRequestIds[1] && persistedCount === 1;
      results.push({ name: 'live-serve-retry-idempotency', serveErrors, idempotent, seenRequestIds, persistedCount });
    }
    await page.close();
  }
} finally {
  if (serveProc && !serveProc.killed) serveProc.kill('SIGTERM');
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
