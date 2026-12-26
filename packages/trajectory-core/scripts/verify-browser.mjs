#!/usr/bin/env node
/**
 * Reproducible headless Chromium E2E verifier for @syzygy/trajectory-core.
 *
 * Verifies generated sites across desktop (1440x900) and mobile (390x844):
 * - Zero console/page errors, zero external network requests, zero horizontal overflow
 * - Real commit link hrefs (verifies client JS repoUrl regex & escaping)
 * - Dark mode toggle, "/" Browse modal, all 4 tabs, and live --serve feedback save + retry idempotency + reload
 *
 * Usage:
 *   node packages/trajectory-core/scripts/verify-browser.mjs /path/to/repo1 [/path/to/repo2 ...]
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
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
  if (!existsSync(base)) throw new Error(`Playwright browser cache not found at ${base}`);
  const dirs = readdirSync(base).filter((d) => d.startsWith('chromium-')).sort().reverse();
  for (const d of dirs) {
    for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const p = join(base, d, sub);
      if (existsSync(p)) return p;
    }
  }
  throw new Error('Chromium binary not found under ~/.cache/ms-playwright');
}

function loadPlaywright() {
  const candidates = [
    process.env['PLAYWRIGHT_CORE_PATH'],
    'playwright-core',
    '/home/orca/orca/projects/ontological/frontend/node_modules/playwright-core',
  ].filter(Boolean);
  for (const cand of candidates) {
    try {
      return require(cand);
    } catch {
      // try next
    }
  }
  throw new Error('playwright-core not found; set PLAYWRIGHT_CORE_PATH or install playwright-core');
}

const repoArgs = process.argv.slice(2);
if (repoArgs.length === 0) {
  process.stderr.write('Usage: node verify-browser.mjs <repo1> [repo2 ...]\n');
  process.exit(1);
}

const { chromium } = loadPlaywright();
const tmp = mkdtempSync(join(tmpdir(), 'traj-browser-e2e-'));
const targets = [
  ...repoArgs.map((r) => ({ name: basename(resolve(r)), repo: resolve(r), extra: ['--no-history'] })),
  { name: `${basename(resolve(repoArgs[0]))}-git-only`, repo: resolve(repoArgs[0]), extra: ['--tracker', 'git-only', '--no-history'] },
];

for (const t of targets) {
  const out = join(tmp, t.name);
  execFileSync('node', [cli, t.repo, '--out', out, ...t.extra], { encoding: 'utf8' });
}

const browser = await chromium.launch({ executablePath: findChromium(), headless: true });
const results = [];
try {
  for (const t of targets) {
    const htmlPath = join(tmp, t.name, 'index.html');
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

    for (const hash of ['bets', 'mix', 'gates', 'changes']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(40);
    }
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

    // Check commit hrefs: on git-only check recentCommits on #bets; on tracker repos open an item with commit refs in #changes -> Evidence tab.
    await page.evaluate((h) => { location.hash = h; }, t.name.endsWith('-git-only') ? 'bets' : 'changes');
    await page.waitForTimeout(40);
    let checkedCommitLinks = 0;
    if (!t.name.endsWith('-git-only')) {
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
    checkedCommitLinks = commitCheck.count;
    const badCommitHref = commitCheck.bad;
    await page.keyboard.press('Escape');

    await page.selectOption('[data-theme-choice]', 'dark');
    const isDark = await page.evaluate(() => document.documentElement.hasAttribute('data-dark'));
    if (!t.name.endsWith('-git-only')) {
      await page.keyboard.press('/');
      const modalOpen = await page.evaluate(() => document.getElementById('modal').open);
      if (!modalOpen) errors.push('Browse shortcut / did not open modal');
      await page.keyboard.press('Escape');
    } else {
      const gitOnlyText = await page.evaluate(() => document.getElementById('app').textContent || '');
      if (gitOnlyText.includes('Browse 0 records')) errors.push('git-only leaked "Browse 0 records"');
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(40);
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

    results.push({ name: t.name, loadMs, errors, extReqs, checkedCommitLinks, badCommitHref, desktopOverflow, mobileOverflow, isDark });
    await page.close();
  }

  // Live --serve feedback round-trip + retry idempotency test on first repo
  const serveOut = join(tmp, 'live-serve');
  const proc = spawn('node', [cli, 'open', resolve(repoArgs[0]), '--out', serveOut, '--no-history', '--host', '127.0.0.1', '--port', '0'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = await new Promise((res, rej) => {
    let buf = '';
    const timer = setTimeout(() => rej(new Error(`timeout waiting for serve URL: ${buf}`)), 15_000);
    proc.stdout.on('data', (d) => {
      buf += d.toString();
      const m = /serving:\s+(http:\/\/[^\s]+)/.exec(buf);
      if (m) { clearTimeout(timer); res(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); rej(new Error(`serve exited ${code}: ${buf}`)); });
  });

  try {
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

    // Intercept first POST /feedback to simulate dropped confirmation AFTER server persists -> retry must send SAME request ID!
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
          // Forward to real server so it persists, then abort client confirmation!
          await route.fetch();
          await route.abort('failed');
          return;
        }
      }
      await route.continue();
    });

    await page.goto(`${url}#gates`, { waitUntil: 'networkidle' });
    await page.click('[data-queue="all"]');
    await page.fill('[data-fb-text]', 'Playwright retry idempotency check.');
    await page.click('[data-fb-submit]');
    await page.waitForFunction(() => (document.querySelector('[data-fb-status]')?.textContent || '').includes('Save unconfirmed'));
    // Retry without editing -> must reuse identical request ID and produce exactly 1 persisted note!
    await page.click('[data-fb-submit]');
    await page.waitForFunction(() => (document.querySelector('[data-fb-status]')?.textContent || '').includes('Saved locally'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.click('[data-queue="all"]');
    const persistedCount = await page.locator('[data-fb-history] .past').count();
    const idempotent = seenRequestIds.length === 2 && seenRequestIds[0] === seenRequestIds[1] && persistedCount === 1;
    results.push({ name: 'live-serve-retry-idempotency', serveErrors, idempotent, seenRequestIds, persistedCount });
    await page.close();
  } finally {
    proc.kill('SIGTERM');
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}

process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
const failed = results.filter(
  (r) =>
    (r.errors?.length || 0) > 0 ||
    (r.extReqs?.length || 0) > 0 ||
    Boolean(r.badCommitHref) ||
    r.desktopOverflow ||
    r.mobileOverflow ||
    (r.serveErrors?.length || 0) > 0 ||
    r.idempotent === false,
);
if (failed.length > 0) process.exit(1);
