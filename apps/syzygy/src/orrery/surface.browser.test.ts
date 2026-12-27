// Real Chromium E2E browser verification of the compiled Orrery Map Surface UI
// (`apps/orrery-study/dist/app.js` + `live.html`) served by the consolidated `@syzygy/http-host`
// daemon (`REQ-orrery-map-surface-016..019`, `RFC9-46`, `RFC9-48`, `RFC9-50`, `SEC-1`).
// Drives headless Chrome over CDP using Syzygy's shared browser testkit with zero console errors
// and zero uncaught page exceptions.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import type { OrrerySnapshot } from '@syzygy/orrery-core';
import { createConsolidatedOrreryDaemon } from './surface.js';
import { browserForRows, launchBrowser, type Browser } from '../explain/site-browser.testkit.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../../..');
const ORRERY_DIST_DIR = resolve(REPO_ROOT, 'apps/orrery-study/dist');

const executable = browserForRows('REQ-orrery-map-surface-017/018/019');

function makeBrowserFixtureSnapshot(): OrrerySnapshot {
  return {
    schemaVersion: 'map-snapshot/1.0',
    projectId: 'orrery-browser-fixture',
    projectName: 'Orrery Browser Fixture',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'feedface1234',
      capturedAt: '2026-12-27T00:00:00Z',
      asOfInstant: '2026-12-27T00:00:00Z',
      sourceLabel: 'git-shallow@feedface1234',
      freshness: 'fresh',
      gitHistoryFidelity: 'shallow',
    },
    capabilities: [
      { id: 'engine-core', name: 'Engine Core', declaredBy: 'openspec/specs/engine/spec.md' },
      { id: 'http-edge', name: 'HTTP Edge', declaredBy: 'openspec/specs/http/spec.md' },
    ],
    files: [
      {
        id: 'f-commit',
        path: 'src/engine/commit.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 240,
        sizeBytes: 6800,
        commitCount: 16,
        lastCommitDaysAgo: 2,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'direct-import',
        imports: [],
        capabilityIds: ['engine-core'],
        crateOrGroup: 'src/engine',
      },
      {
        id: 'f-router',
        path: 'src/http/router.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 160,
        sizeBytes: 4200,
        commitCount: 8,
        lastCommitDaysAgo: 12,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: ['src/engine/commit.ts'],
        capabilityIds: ['http-edge'],
        crateOrGroup: 'src/http',
      },
      {
        id: 'f-spec',
        path: 'openspec/specs/engine/spec.md',
        resourceKind: 'doc',
        language: 'markdown',
        lineCount: 90,
        sizeBytes: 2800,
        commitCount: 4,
        lastCommitDaysAgo: 5,
        hasPairedTest: null,
        testFileCount: null,
        testLinkage: 'unknown',
        imports: [],
        capabilityIds: ['engine-core'],
        crateOrGroup: 'openspec/specs',
      },
    ],
    secretExclusions: {
      sealedZoneCount: 0,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: false,
      excludedPathDigests: [],
    },
  };
}

function makeBrowserFixtureTimelapse(snap: OrrerySnapshot): Record<string, unknown> {
  return {
    schemaVersion: 'map-timelapse/2.0',
    projectId: snap.projectId,
    projectName: snap.projectName,
    headRevision: 'feedface1234',
    headFullSha: 'feedface12340000000000000000000000000000',
    totalCommits: 2,
    gitHistoryFidelity: 'shallow',
    lineDeltaBasis: 'net-file-growth-shrinkage',
    frames: [
      {
        frameIndex: 0,
        commitNumber: 1,
        sha: '1111111111110000000000000000000000000000',
        shortSha: '111111111111',
        epoch: 1_798_000_000,
        iso: '2026-12-20T00:00:00Z',
        day: '2026-12-20',
        author: 'alice',
        subject: 'Initial engine core',
        filesTouched: 1,
        insertions: 180,
        deletions: 0,
        codeFilesCount: 1,
        codeLoc: 180,
        specCount: 1,
        isDayEnd: true,
        isLatest: false,
        supersededBy: 'feedface1234',
        capsUpsert: snap.capabilities,
        upserts: [
          {
            ...snap.files[0],
            lineCount: 180,
            lastEpoch: 1_798_000_000,
          },
          {
            ...snap.files[2],
            lastEpoch: 1_798_000_000,
          },
        ],
      },
      {
        frameIndex: 1,
        commitNumber: 2,
        sha: 'feedface12340000000000000000000000000000',
        shortSha: 'feedface1234',
        epoch: 1_798_500_000,
        iso: '2026-12-26T00:00:00Z',
        day: '2026-12-26',
        author: 'bob',
        subject: 'Add HTTP router',
        tags: ['v1.0.0'],
        filesTouched: 2,
        insertions: 220,
        deletions: 0,
        codeFilesCount: 2,
        codeLoc: 400,
        specCount: 1,
        isDayEnd: true,
        isLatest: true,
        supersededBy: null,
        upserts: [
          { ...snap.files[0], lastEpoch: 1_798_500_000 },
          { ...snap.files[1], lastEpoch: 1_798_500_000 },
        ],
      },
    ],
  };
}

async function waitForSelector(
  evaluate: <T>(expr: string) => Promise<T>,
  selector: string,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = await evaluate<boolean>(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);
    if (found) return;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for selector ${selector}`);
}

describe.skipIf(executable === undefined)('Orrery live browser E2E usability, parity, and auth bootstrap', () => {
  let browser: Browser;

  beforeAll(async () => {
    expect(existsSync(join(ORRERY_DIST_DIR, 'app.js'))).toBe(true);
    expect(existsSync(join(ORRERY_DIST_DIR, 'live.html'))).toBe(true);
    browser = await launchBrowser(executable as string, { commandTimeoutMs: 60_000 });
  }, 90_000);

  afterAll(async () => {
    await browser?.close();
  }, 30_000);

  it('renders interactive canvas (reporting data-renderer honestly), switches all 5 lenses/theme/schematic mode, exercises timelapse + OTLP flamegraph + PR mismatch/tabular parity, and clears stale state on project switch A->B->A with 0 console/page errors', async () => {
    const work = tempDir('orrery-browser-e2e-');
    const snap = makeBrowserFixtureSnapshot();
    const snapPath = join(work, 'snapshot.json');
    const tlPath = join(work, 'timelapse.json');
    const clsPath = join(work, 'classifier.json');
    const stateDir = join(work, 'state');
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(snapPath, JSON.stringify(snap), 'utf8');
    writeFileSync(tlPath, JSON.stringify(makeBrowserFixtureTimelapse(snap)), 'utf8');
    writeFileSync(
      clsPath,
      JSON.stringify({
        schemaVersion: 'map-classifier-rules/1.0',
        id: 'browser-fixture-cls',
        name: 'Browser Fixture Classifier',
        kind: 'deterministic-rules',
        rules: [
          { id: 'r-engine', pathPrefix: 'src/engine/', capabilityIds: ['engine'] },
          { id: 'r-http', pathPrefix: 'src/http/', capabilityIds: ['http'] },
        ],
      }),
      'utf8',
    );

    const daemon = await createConsolidatedOrreryDaemon({
      port: 0,
      bindHost: '127.0.0.1',
      devNoAuth: true,
      stateDir,
      distDir: ORRERY_DIST_DIR,
      snapshotPath: snapPath,
      timelapsePath: tlPath,
      classifierPath: clsPath,
      instanceName: 'orrery-browser-fixture',
      instanceSlug: 'browser-fixture',
    });

    const page = await browser.newPage();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    await page.send('Runtime.enable');
    const stopEvents = page.onEvent((method, params) => {
      const ev = params as Record<string, unknown>;
      if (method === 'Runtime.exceptionThrown') {
        const details = ev['exceptionDetails'] as Record<string, unknown> | undefined;
        const text = String(details?.['text'] ?? 'exception');
        const desc = String((details?.['exception'] as Record<string, unknown> | undefined)?.['description'] ?? '');
        pageErrors.push(`${text}: ${desc}`);
      } else if (method === 'Runtime.consoleAPICalled' && ev['type'] === 'error') {
        const args = Array.isArray(ev['args']) ? (ev['args'] as Array<{ value?: unknown; description?: string }>) : [];
        consoleErrors.push(args.map((a) => String(a.value ?? a.description ?? '')).join(' '));
      }
    });

    try {
      const base = `http://127.0.0.1:${daemon.daemon.port}`;
      const token = readFileSync(daemon.credentialPath, 'utf8').trim();
      const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

      // Seed an OTLP trace and a PR with unverified HTTP LCOV before loading the UI
      const trRes = await fetch(`${base}/api/traces/otlp`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: 'Browser Trace',
          trace: {
            resourceSpans: [
              {
                resource: { attributes: [{ key: 'service.name', value: { stringValue: 'edge-svc' } }] },
                scopeSpans: [
                  {
                    scope: { name: 'edge-scope' },
                    spans: [
                      {
                        traceId: 'aabbccddeeff00112233445566778899',
                        spanId: '1122334455667788',
                        name: 'handle_commit',
                        kind: 2,
                        startTimeUnixNano: '1700000000000000000',
                        endTimeUnixNano: '1700000000012000000',
                        attributes: [
                          { key: 'code.file.path', value: { stringValue: 'src/engine/commit.ts' } },
                          { key: 'code.line.number', value: { intValue: '10' } },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        }),
      });
      expect(trRes.status).toBe(200);

      const prRes = await fetch(`${base}/api/prs`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          metadata: {
            id: 'pr-browser-1',
            number: 7,
            title: 'Browser PR diff check',
            baseRef: 'main',
            headRef: 'feat/browser-pr',
            mergeBaseSha: 'deadbeef00001111222233334444555566667777',
            headSha: 'abcdef123456',
          },
          files: [
            { path: 'src/engine/commit.ts', status: 'modified', additions: 5, deletions: 1, addedLines: [10, 11, 12, 13, 14] },
            { path: 'src/http/router.ts', status: 'modified', additions: 3, deletions: 0, addedLines: [20, 21, 22] },
          ],
          coverage: {
            format: 'json',
            files: {
              'src/engine/commit.ts': { coveredLines: [10, 11, 12, 13, 14], uncoveredLines: [] },
            },
            evidenceRef: 'local-run-1',
            boundRevision: 'abcdef123456',
          },
        }),
      });
      expect(prRes.status).toBe(200);

      await page.setViewport(1366, 860);
      await page.navigate(`${base}/`);
      await waitForSelector((e) => page.evaluate(e), '#city-canvas[role="img"]');
      await waitForSelector((e) => page.evaluate(e), 'button[data-lens]');

      // 1. Canvas mounts with real dimensions, explicit data-renderer ('webgl2' | 'canvas2d'), and zero errors (`Codex D3`, `Claude Design A1`)
      const canvasBox = await page.evaluate<{ w: number; h: number; role: string | null; renderer: string | null }>(`(() => {
        const el = document.querySelector('#city-canvas');
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height, role: el.getAttribute('role'), renderer: el.dataset.renderer || null };
      })()`);
      expect(canvasBox.w).toBeGreaterThan(200);
      expect(canvasBox.h).toBeGreaterThan(200);
      expect(canvasBox.role).toBe('img');
      expect(['webgl2', 'canvas2d']).toContain(canvasBox.renderer);

      // Verify persistent PR base-revision mismatch warning badge in 3D PR review bar (`Codex D2`)
      const prBarText = await page.evaluate<string>(`(() => {
        const bar = document.querySelector('#pr-review-bar');
        return bar ? bar.textContent || '' : '';
      })()`);
      // Note: trace is also active initially; deactivate trace so PR review bar surfaces cleanly
      await fetch(`${base}/api/traces/active`, { method: 'DELETE', headers });
      await waitForSelector((e) => page.evaluate(e), '.pr-base-mismatch-badge');
      const prBarMismatch = await page.evaluate<string>(`document.querySelector('#pr-review-bar')?.textContent || ''`);
      expect(prBarMismatch).toContain('Base Mismatch');
      expect(prBarMismatch).toContain('Callers Unknown');
      // Switch to Verify lens & open PR drawer to assert agy R5 D-1 unverified-coverage disclosure in 3D view!
      await page.evaluate(`(() => {
        document.querySelector('button[data-lens="verification"]')?.click();
        document.querySelector('#pr-bar-panel')?.click();
      })()`);
      const prVerify3d = await page.evaluate<{ bar: string; drawer: string }>(`(() => ({
        bar: document.querySelector('#pr-review-bar')?.textContent || '',
        drawer: document.querySelector('#drawer-body')?.textContent || '',
      }))()`);
      expect(prVerify3d.bar).toContain('unverified / non-green');
      expect(prVerify3d.drawer).toContain('unverified / non-green');

      // ASR Run 2 (`Claude`, `Codex D7/D9`, `agy D-3`):
      // (a) Pressing Enter on `#pr-bar-focus` MUST preserve keyboard focus across PR bar redraw!
      await page.evaluate(`document.querySelector('#pr-bar-focus')?.focus()`);
      await page.press('Enter');
      const barFocusKept = await page.evaluate<boolean>(`document.activeElement?.id === 'pr-bar-focus'`);
      expect(barFocusKept).toBe(true);

      // (b) Inspecting a PR-modified building MUST show `unverified / non-green` provenance in the Inspector too!
      await page.evaluate(`(() => {
        document.querySelector('#drawer-body button[data-pr-file="src/engine/commit.ts"]')?.click();
        document.querySelector('button[data-tab="inspect"]')?.click();
      })()`);
      const inspectPrText = await page.evaluate<string>(`document.querySelector('#drawer-body')?.textContent || ''`);
      expect(inspectPrText).toContain('unverified / non-green');

      void prBarText;
      // Re-activate trace so tabular trace parity & flamegraph assertions below still exercise both overlays!
      const tracesList = (await (await fetch(`${base}/api/traces`, { headers })).json()) as { traces: Array<{ id: string }> };
      if (tracesList.traces[0]?.id) {
        await fetch(`${base}/api/traces/${encodeURIComponent(tracesList.traces[0].id)}/activate`, { method: 'POST', headers });
      }

      // 2. Click through all 5 metric lenses, Dark/Light theme, and Schematic mode
      const lensCount = await page.evaluate<number>(`(() => {
        const btns = Array.from(document.querySelectorAll('button[data-lens]'));
        for (const b of btns) b.click();
        return btns.length;
      })()`);
      expect(lensCount).toBe(5);

      const themeAfter = await page.evaluate<string>(`(() => {
        document.querySelector('#toggle-theme').click();
        return document.documentElement.getAttribute('data-theme');
      })()`);
      expect(themeAfter).toBe('dark');

      const schematicPressed = await page.evaluate<string | null>(`(() => {
        const b = document.querySelector('#toggle-schematic');
        b.click();
        return document.querySelector('#toggle-schematic').getAttribute('aria-pressed');
      })()`);
      expect(schematicPressed).toBe('true');

      // 3. Open Timelapse bar, start live playback (`Codex R5 D1`), and verify Shallow history honesty
      const tlState = await page.evaluate<{ visible: boolean; text: string }>(`(() => {
        document.querySelector('#toggle-timelapse').click();
        const bar = document.querySelector('#timelapse-bar');
        const slider = bar.querySelector('input[type="range"]');
        if (slider) {
          slider.dispatchEvent(new Event('input', { bubbles: true }));
        }
        document.querySelector('#tl-play')?.click();
        return { visible: getComputedStyle(bar).display !== 'none', text: bar.textContent || '' };
      })()`);
      expect(tlState.visible).toBe(true);
      expect(tlState.text).toContain('Shallow');

      // 4. Jump to a file:line_number coordinate via #jump-form
      await page.evaluate(`(() => {
        const inp = document.querySelector('#jump-input');
        inp.value = 'src/engine/commit.ts:10';
        document.querySelector('#jump-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      })()`);

      // 5. Switch to co-equal Tabular Surface (T) and verify Data, OTLP Trace, and PR parity tables + unverified coverage disclosure
      await page.evaluate(`document.querySelector('button[data-surface="table"]').click()`);
      await waitForSelector((e) => page.evaluate(e), '.data-table');
      await waitForSelector((e) => page.evaluate(e), '.trace-parity-table');
      await waitForSelector((e) => page.evaluate(e), '.pr-parity-table');

      const tableAudit = await page.evaluate<{
        dataRows: number;
        traceText: string;
        prText: string;
      }>(`(() => {
        const dataRows = document.querySelectorAll('.data-table tbody tr').length;
        const traceText = document.querySelector('.trace-parity-table').closest('section').textContent || '';
        const prSection = document.querySelector('.pr-parity-table').closest('section');
        const prText = prSection.textContent || '';
        const firstPrRow = document.querySelector('.pr-parity-table tbody tr[data-pr-path]');
        firstPrRow.focus();
        return { dataRows, traceText, prText };
      })()`);
      // Real keyboard Enter press through Chromium input pipeline verifies RFC9-48 focus preservation!
      await page.press('Enter');
      const focusPreserved = await page.evaluate<boolean>(`(() => {
        const focused = document.activeElement;
        return Boolean(focused && focused.matches && focused.matches('.pr-parity-table tbody tr[data-pr-path]'));
      })()`);

      expect(tableAudit.dataRows).toBeGreaterThanOrEqual(2);
      expect(tableAudit.traceText).toContain('handle_commit');
      expect(tableAudit.prText).toContain('Browser PR diff check');
      expect(tableAudit.prText).toContain('unverified / non-green');
      expect(tableAudit.prText).toContain('Base Revision Mismatch');
      expect(tableAudit.prText).toContain('Unknown (base mismatch)');
      expect(focusPreserved).toBe(true);

      // 6. Verify OTLP floating flamegraph panel mounted cleanly in 3D view
      await page.evaluate(`document.querySelector('button[data-surface="3d"]').click()`);
      const flameVisible = await page.evaluate<boolean>(`(() => {
        const p = document.querySelector('#flamegraph-panel');
        return Boolean(p && getComputedStyle(p).display !== 'none' && (p.textContent || '').includes('handle_commit'));
      })()`);
      expect(flameVisible).toBe(true);

      // 7. Live project switch A (with timelapse OPEN) -> Project B (no timelapse, 404) -> Project A (`Codex D1`)
      //    Must immediately close timelapse and replace Project A's city/PR/trace state with Project B!
      const projectBSnap: OrrerySnapshot = {
        schemaVersion: 'map-snapshot/1.0',
        projectId: 'project-b-switch',
        projectName: 'Project B Switch',
        selfObservation: false,
        evaluation: {
          snapshotRevision: 'bbbbbbbb1234',
          capturedAt: '2026-12-27T01:00:00Z',
          asOfInstant: '2026-12-27T01:00:00Z',
          sourceLabel: 'git@bbbbbbbb1234',
          freshness: 'fresh',
        },
        capabilities: [{ id: 'billing', name: 'Billing', declaredBy: 'openspec/specs/billing/spec.md' }],
        files: [
          {
            id: 'fb-1',
            path: 'src/billing/invoice.ts',
            resourceKind: 'code',
            language: 'typescript',
            lineCount: 95,
            sizeBytes: 2400,
            commitCount: 3,
            lastCommitDaysAgo: 1,
            hasPairedTest: false,
            testFileCount: 0,
            testLinkage: 'none',
            imports: [],
            capabilityIds: ['billing'],
          },
        ],
        secretExclusions: {
          sealedZoneCount: 0,
          minimumAggregationThreshold: 3,
          suppressedBelowThreshold: false,
          excludedPathDigests: [],
        },
      };
      // Re-open timelapse and start live playback right before Project A -> Project B switch (`Codex R5 D1`)!
      // Interval ticks after `this.timelapse = null` MUST be stopped cleanly with zero uncaught errors.
      await page.evaluate(`(() => {
        const bar = document.querySelector('#timelapse-bar');
        if (!bar || getComputedStyle(bar).display === 'none') {
          document.querySelector('#toggle-timelapse')?.click();
        }
        const playBtn = document.querySelector('#tl-play');
        if (playBtn && !(playBtn.textContent || '').includes('Pause')) {
          playBtn.click();
        }
      })()`);

      const switchToB = await fetch(`${base}/api/snapshots`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ snapshot: projectBSnap }),
      });
      expect(switchToB.status).toBe(201);

      // Wait for SSE classifier/context refresh to switch table to Project B, stop playback, and close stale timelapse!
      await page.evaluate(`document.querySelector('button[data-surface="table"]').click()`);
      const deadlineB = Date.now() + 10_000;
      let switchedToB = false;
      while (Date.now() < deadlineB) {
        const stateB = await page.evaluate<{ tableText: string; tlHidden: boolean; hasPrTable: boolean }>(`(() => {
          const tbl = document.querySelector('.data-table')?.textContent || '';
          const bar = document.querySelector('#timelapse-bar');
          const tlHidden = !bar || getComputedStyle(bar).display === 'none';
          const hasPrTable = Boolean(document.querySelector('.pr-parity-table'));
          return { tableText: tbl, tlHidden, hasPrTable };
        })()`);
        if (stateB.tableText.includes('src/billing/invoice.ts') && !stateB.tableText.includes('src/engine/commit.ts') && stateB.tlHidden && !stateB.hasPrTable) {
          switchedToB = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(switchedToB).toBe(true);
      // ASR Run 2 Round 3 (`agy R3-D1/R3-D2`): foreign Project B MUST NOT display Project A's instanceName
      // AND applying a session classifier with `hasDefaultClassifier: false` MUST keep `#btn-toggle-classifier` hidden!
      const foreignBrandCheck = await page.evaluate<{ topbarText: string; hasToggle: boolean }>(`(() => ({
        topbarText: document.querySelector('.topbar')?.textContent || '',
        hasToggle: Boolean(document.querySelector('#btn-toggle-classifier')),
      }))()`);
      expect(foreignBrandCheck.topbarText).not.toContain('orrery-browser-fixture');
      expect(foreignBrandCheck.hasToggle).toBe(false);
      // Let any stray timelapse interval tick fire if playback hadn't been stopped (`Codex R5 D1`)!
      await new Promise((r) => setTimeout(r, 650));

      // Switch back to Project A and verify Project A restores cleanly
      const switchToA = await fetch(`${base}/api/snapshots`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ snapshot: snap }),
      });
      expect(switchToA.status).toBe(201);
      const deadlineA = Date.now() + 10_000;
      let restoredA = false;
      while (Date.now() < deadlineA) {
        const tblA = await page.evaluate<string>(`document.querySelector('.data-table')?.textContent || ''`);
        if (tblA.includes('src/engine/commit.ts') && !tblA.includes('src/billing/invoice.ts')) {
          restoredA = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(restoredA).toBe(true);

      // ASR Run 2 (`agy D-1`, `Codex D4`): Persistent `#freshness-badge` on broken snapshot survives reload & shows BROKEN on timelapse HEAD!
      const brokenSnap: OrrerySnapshot = {
        ...snap,
        evaluation: {
          ...snap.evaluation,
          freshness: 'broken',
          sourceLabel: 'git@111122223333 (classifier validation failed)',
        },
      };
      expect(
        (await fetch(`${base}/api/snapshots`, { method: 'POST', headers, body: JSON.stringify({ snapshot: brokenSnap }) })).status,
      ).toBe(201);
      await waitForSelector((e) => page.evaluate(e), '#freshness-badge');
      const brokenBadgeText = await page.evaluate<string>(`document.querySelector('#freshness-badge')?.textContent || ''`);
      expect(brokenBadgeText).toContain('BROKEN');

      // ASR Run 2 Round 2 (`agy D2`): reload while daemon is in `header-only` mode MUST retain `#btn-toggle-classifier`!
      const headerOnlyRes = await fetch(`${base}/api/classifier`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'header-only' }),
      });
      expect(headerOnlyRes.status).toBe(200);
      await page.navigate(`${base}/`);
      await waitForSelector((e) => page.evaluate(e), '#city-canvas[role="img"]');
      await waitForSelector((e) => page.evaluate(e), '#btn-toggle-classifier');
      const clsToggleText = await page.evaluate<string | null>(`document.querySelector('#btn-toggle-classifier')?.textContent || null`);
      expect(clsToggleText).toContain('Raw headers');

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      stopEvents();
      await page.close();
      await daemon.close();
      rmSync(work, { recursive: true, force: true });
    }
  }, 120_000);

  it('enforces SEC-1 browser bootstrap authentication gate in default authenticated mode before mounting the city', async () => {
    const work = tempDir('orrery-browser-auth-');
    const snap = makeBrowserFixtureSnapshot();
    const snapPath = join(work, 'snapshot.json');
    const stateDir = join(work, 'state');
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(snapPath, JSON.stringify(snap), 'utf8');

    const daemon = await createConsolidatedOrreryDaemon({
      port: 0,
      bindHost: '127.0.0.1',
      stateDir,
      distDir: ORRERY_DIST_DIR,
      snapshotPath: snapPath,
      instanceName: 'orrery-auth-fixture',
      instanceSlug: 'auth-fixture',
    });

    const page = await browser.newPage();
    const pageErrors: string[] = [];
    await page.send('Runtime.enable');
    const stopEvents = page.onEvent((method, params) => {
      if (method === 'Runtime.exceptionThrown') {
        pageErrors.push(JSON.stringify(params));
      }
    });

    try {
      const base = `http://127.0.0.1:${daemon.daemon.port}`;
      const bootstrapToken = readFileSync(daemon.bootstrapTokenPath, 'utf8').trim();
      await page.setViewport(1280, 800);
      await page.navigate(`${base}/`);
      await waitForSelector((e) => page.evaluate(e), '#auth-bootstrap-form');

      // Before authenticating, city canvas MUST NOT be mounted and bootstrap input MUST have an associated label
      const preAuth = await page.evaluate<{ hasCanvas: boolean; hasLabel: boolean }>(`(() => ({
        hasCanvas: Boolean(document.querySelector('#city-canvas')),
        hasLabel: Boolean(document.querySelector('label[for="auth-bootstrap-input"]')),
      }))()`);
      expect(preAuth.hasCanvas).toBe(false);
      expect(preAuth.hasLabel).toBe(true);

      // Submit real browser bootstrap token -> HttpOnly session cookie established -> city mounts!
      await page.evaluate(`(() => {
        const inp = document.querySelector('#auth-bootstrap-input');
        inp.value = ${JSON.stringify(bootstrapToken)};
        document.querySelector('#auth-bootstrap-submit').click();
      })()`);
      await waitForSelector((e) => page.evaluate(e), '#city-canvas[role="img"]');
      expect(pageErrors).toEqual([]);
    } finally {
      stopEvents();
      await page.close();
      await daemon.close();
      rmSync(work, { recursive: true, force: true });
    }
  }, 120_000);
});
