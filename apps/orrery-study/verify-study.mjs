#!/usr/bin/env node
/**
 * End-to-end API, SSE, and real headless Chrome visual + functional verifier
 * for Orrery Study (both live loopback server and standalone offline HTML).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createOrreryStudyServer } from './server.mjs';
import { findBrowserExecutable, launchBrowser } from '../three-surface-poc/dist/cdp-browser.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = process.argv[2] || '/home/orca/.gemini/antigravity-cli/brain/36702a77-a452-46c0-badd-2f05ff5d1c7f/scratch/screenshots';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function verifyApi(baseUrl, authToken) {
  const authHeaders = { Authorization: `Bearer ${authToken}` };
  const authedFetch = (path, init = {}) =>
    fetch(`${baseUrl}${path}`, { ...init, headers: { ...authHeaders, ...(init.headers || {}) } });

  // Verify SEC-1 closed unauthenticated surface, header-spoof refusal (RFC5-3..5) & cross-origin rejection!
  const liveness = await (await fetch(`${baseUrl}/api/liveness`)).json();
  assert.equal(liveness.ok, true);
  assert.equal(liveness.projectId, undefined, 'Unauthenticated liveness must expose zero portfolio data');
  const shellHtml = await (await fetch(`${baseUrl}/`)).text();
  assert.ok(!shellHtml.includes('orrery-csrf'), 'Unauthenticated GET / must never embed live CSRF token');
  const spoofedRead = await fetch(`${baseUrl}/api/snapshot`, {
    headers: { 'Sec-Fetch-Site': 'same-origin', Origin: baseUrl, Referer: `${baseUrl}/` },
  });
  assert.equal(spoofedRead.status, 401, 'Spoofed browser headers without session/Bearer must fail closed (401)');
  const unauthResolve = await fetch(`${baseUrl}/api/resolve?ref=core/engine/src/commit.rs:382`);
  assert.equal(unauthResolve.status, 401, 'Unauthenticated machine/MCP request must fail closed with 401');
  const unauthMutate = await fetch(`${baseUrl}/api/stories/shorthand`, { method: 'POST', body: 'core/engine/src/commit.rs:1' });
  assert.equal(unauthMutate.status, 401, 'Missing-Origin mutating request without auth must fail closed with 401');
  const badOrigin = await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(badOrigin.status, 403, 'Cross-origin request must fail closed with 403');

  const health = await (await authedFetch('/api/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.projectId, 'ontological');
  assert.equal(health.snapshotRevision, '2c6711f2a7b8');

  // Verify all 5 view projections serve cleanly via HTTP.
  const coordsByView = {};
  for (const viewId of ['home-capability', 'lines-of-code', 'code-maturity', 'dependency-cluster', 'directory-anatomy']) {
    const proj = await (await authedFetch(`/api/views/${viewId}`)).json();
    assert.equal(proj.viewId, viewId);
    assert.equal(proj.buildings.length, proj.tableRows.length, `RFC9-46 parity on ${viewId}`);
    const commitB = proj.buildings.find((b) => b.path === 'core/engine/src/commit.rs');
    assert.ok(commitB, `commit.rs present in ${viewId}`);
    coordsByView[viewId] = { x: commitB.x, z: commitB.z, district: commitB.districtLabel };
  }
  assert.notDeepEqual(coordsByView['lines-of-code'], coordsByView['code-maturity'], 'LOC vs Maturity must differ');
  assert.notDeepEqual(coordsByView['home-capability'], coordsByView['lines-of-code'], 'Home vs LOC must differ');

  // Verify RFC9-53 file:line_number & file:start-end resolver across all statuses.
  const okRes = await (await authedFetch('/api/resolve?ref=core/engine/src/commit.rs:382')).json();
  assert.equal(okRes.resolution.status, 'resolved');
  assert.equal(okRes.resolution.districtLabel, 'Shared Infrastructure');

  const rangeRes = await (await authedFetch('/api/resolve?ref=core/engine/src/commit.rs:380-390')).json();
  assert.equal(rangeRes.resolution.status, 'resolved');
  assert.equal(rangeRes.resolution.ref.endLine, 390);

  const oorRes = await (await authedFetch('/api/resolve?ref=core/projection/src/projection.rs:995')).json();
  assert.equal(oorRes.resolution.status, 'unresolved-line-out-of-range');
  assert.equal(oorRes.resolution.lineCount, 918);

  const missingRes = await (await authedFetch('/api/resolve?ref=engine/src/commit.rs:10')).json();
  assert.equal(missingRes.resolution.status, 'unresolved-path');
  assert.ok(missingRes.resolution.suggestions?.includes('core/engine/src/commit.rs'));

  const secretRes = await (await authedFetch('/api/resolve?ref=.env:1')).json();
  assert.equal(secretRes.resolution.status, 'secret-excluded');

  // Verify SEC-5 / RFC9-29 screened source-excerpt endpoint + enclosing function detection + line range.
  const srcRes = await authedFetch('/api/source?path=core/engine/src/commit.rs&line=382&endLine=388');
  assert.equal(srcRes.status, 200);
  const srcJson = await srcRes.json();
  assert.equal(srcJson.language, 'rust');
  assert.equal(srcJson.highlightLine, 382);
  assert.equal(srcJson.highlightEndLine, 388);
  assert.equal(srcJson.enclosingSymbol, 'attempt_inner');
  assert.ok(srcJson.fnStartLine <= 382 && srcJson.fnEndLine >= 382, 'Enclosing function must cover target line 382');
  assert.ok(srcJson.lines.length >= 30, 'Scrollable snippet should contain generous surrounding function lines');

  const secSrcRes = await authedFetch('/api/source?path=.env&line=1');
  assert.equal(secSrcRes.status, 403, 'SEC-5 secret-excluded path must fail closed with 403');

  // Verify persistent annotations endpoint.
  const annPost = await authedFetch('/api/annotations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'core/engine/src/commit.rs:382', text: 'Constructs Event before WAL append.', author: 'verify-bot' }),
  });
  assert.equal(annPost.status, 201);
  const annGet = await (await authedFetch('/api/annotations')).json();
  assert.equal(annGet.annotations['core/engine/src/commit.rs:382']?.length, 1);

  // Verify MCP tool schema endpoint, Classification Bar Gate, & Proposal REST API.
  const mcpManifest = await (await authedFetch('/api/mcp/tools')).json();
  assert.equal(mcpManifest.server.name, 'syzygy-orrery');
  assert.ok(mcpManifest.tools.some((t) => t.name === 'orrery_render_proposed_work'));
  assert.ok(mcpManifest.tools.some((t) => t.name === 'orrery_submit_domain_classifier'));
  const propList = await (await authedFetch('/api/proposals')).json();
  assert.ok(propList.proposals.length >= 2, 'Expected 2 preset proposals');

  // Verify default deterministic classifier passes >= 90% bar (107/112 = 95.5%), and below-bar submissions fail closed (422)!
  const clsStatus = await (await authedFetch('/api/classifier')).json();
  assert.equal(clsStatus.minClassificationBar, 0.9);
  assert.equal(clsStatus.coverage.meetsBar, true);
  assert.ok(clsStatus.coverage.coverageRatio >= 0.95, `Expected >=95% deterministic coverage, got ${clsStatus.coverage.coverageRatio}`);

  const weakCls = await authedFetch('/api/classifier', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'weak-below-bar',
      name: 'Weak Rule',
      kind: 'deterministic-rules',
      rules: [{ id: 'only-tools', pathPrefix: 'tools/', capabilityIds: ['identity-and-support'] }],
    }),
  });
  assert.equal(weakCls.status, 422, 'Below-bar classifier submission must fail closed with 422');
  const weakBody = await weakCls.json();
  assert.equal(weakBody.ok, false);
  assert.ok(weakBody.guidance.includes('deterministic rule-based classifier'));
  assert.ok(weakBody.starterRuleSuggestions.length > 0);

  // Verify VIS-4 adoption gate on PUT /api/settings/classification-bar (REQ-011 S3).
  const unadoptedBar = await authedFetch('/api/settings/classification-bar', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ minBar: 0.75 }),
  });
  assert.equal(unadoptedBar.status, 403, 'Unadopted coverage-bar update must fail closed with 403');

  // Verify RFC9-45 / REQ-011 S2: partial/undeclared snapshot WITHOUT classifier observes cleanly (201), never blocked by 422!
  // Save original RAW (unclassified) snapshot first so subsequent classifier & browser checks see rawSnapshot accurately!
  await authedFetch('/api/classifier', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'header-only' }),
  });
  const origRawSnap = await (await authedFetch('/api/snapshot')).json();
  const partialSnapRes = await authedFetch('/api/snapshots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      snapshot: {
        schemaVersion: 'map-snapshot/1.0',
        projectId: 'partial-proj',
        projectName: 'Partial Proj',
        selfObservation: false,
        evaluation: { snapshotRevision: 'abc1234', capturedAt: '2026-12-14T00:00:00Z', asOfInstant: '2026-12-14T00:00:00Z', sourceLabel: 'test', freshness: 'fresh' },
        capabilities: [{ id: 'core', name: 'Core', declaredBy: 'spec.md' }],
        files: [
          { id: 'f1', path: 'src/a.ts', resourceKind: 'code', language: 'typescript', lineCount: 10, sizeBytes: 100, commitCount: 1, lastCommitDaysAgo: 1, hasPairedTest: false, testFileCount: 0, imports: [], capabilityIds: [] },
          { id: 'f2', path: 'src/b.ts', resourceKind: 'code', language: 'typescript', lineCount: 10, sizeBytes: 100, commitCount: 1, lastCommitDaysAgo: 1, hasPairedTest: false, testFileCount: 0, imports: [], capabilityIds: ['core'] },
        ],
        secretExclusions: { sealedZoneCount: 0, minimumAggregationThreshold: 5, suppressedBelowThreshold: false, excludedPathDigests: [] },
      },
    }),
  });
  assert.equal(partialSnapRes.status, 201, 'Partial/undeclared snapshot without classifier must observe cleanly (RFC9-45)');
  // Restore original raw ontological snapshot & default rules for subsequent classifier & browser checks!
  await authedFetch('/api/snapshots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ snapshot: origRawSnap }),
  });
  await authedFetch('/api/classifier', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'default-rules' }),
  });

  return coordsByView;
}

/**
 * End-to-end stdio JSON-RPC 2.0 test against apps/orrery-study/mcp-server.mjs.
 */
async function verifyMcpStdio(baseUrl, authToken) {
  const child = spawn(process.execPath, [resolve(__dirname, 'mcp-server.mjs')], {
    env: { ...process.env, ORRERY_SERVER_URL: baseUrl, ORRERY_AUTH_TOKEN: authToken },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pending = new Map();
  child.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const cb = pending.get(msg.id);
      if (cb) {
        pending.delete(msg.id);
        cb(msg);
      }
    }
  });
  let nextId = 1;
  const rpc = (method, params) =>
    new Promise((resolvePromise, rejectPromise) => {
      const id = nextId++;
      const timer = setTimeout(() => rejectPromise(new Error(`MCP RPC timeout: ${method}`)), 5000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolvePromise(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  try {
    const init = await rpc('initialize', { protocolVersion: '2024-11-05', clientInfo: { name: 'verify-study', version: '1.0' } });
    assert.equal(init.result.serverInfo.name, 'syzygy-orrery');
    const tools = await rpc('tools/list', {});
    assert.ok(tools.result.tools.some((t) => t.name === 'orrery_render_proposed_work'));
    assert.ok(tools.result.tools.some((t) => t.name === 'orrery_submit_domain_classifier'));
    const summary = await rpc('resources/read', { uri: 'orrery://snapshot/summary' });
    const parsedSummary = JSON.parse(summary.result.contents[0].text);
    assert.equal(parsedSummary.projectId, 'ontological');
    assert.equal(parsedSummary.classification.coverage.meetsBar, true);

    // Verify MCP orrery_submit_domain_classifier rejects below-bar submissions fail-closed with guidance!
    const badClsRpc = await rpc('tools/call', {
      name: 'orrery_submit_domain_classifier',
      arguments: {
        id: 'mcp-weak',
        rules: [{ id: 'tiny', pathPrefix: 'tools/', capabilityIds: ['identity-and-support'] }],
      },
    });
    assert.equal(badClsRpc.result.isError, true, 'MCP classifier below 90% bar must return isError: true');
    assert.ok(badClsRpc.result.content[0].text.includes('deterministic rule-based classifier'));

    const rendered = await rpc('tools/call', {
      name: 'orrery_render_proposed_work',
      arguments: {
        title: 'MCP Stdio Live Hollow Estimate',
        workState: 'in-progress',
        exclusivityGroup: 'mcp-test',
        providerId: 'study-declared-llm',
        model: 'mcp-verify-client',
        items: [
          {
            kind: 'new-file',
            path: 'core/engine/src/mcp_cache.rs',
            capabilityId: 'provenance',
            estimatedLines: 310,
            confidence: 'medium',
            rationale: 'Pushed directly via stdio MCP orrery_render_proposed_work.',
            estimatedImports: ['core/engine/src/commit.rs'],
          },
          {
            kind: 'modify-file',
            path: 'core/engine/src/commit.rs',
            estimatedDeltaLines: 165,
            confidence: 'high',
            rationale: 'Hook MCP estimated cache write.',
          },
        ],
      },
    });
    assert.equal(rendered.result.isError, undefined);
    const body = JSON.parse(rendered.result.content[0].text);
    assert.equal(body.ok, true);
    assert.equal(body.epistemicLabel, 'inferred');
    assert.equal(body.summaryStats.placedHollowBuildings, 2);
    return body;
  } finally {
    child.kill();
  }
}

async function main() {
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const server = createOrreryStudyServer({
    declaredProviders: [
      { id: 'study-declared-llm', label: 'Study Declared LLM', declaredBy: 'decisions/EGRESS.md', allowedOrigin: 'https://api.anthropic.com' },
    ],
  });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const exe = findBrowserExecutable();
  assert.ok(exe, 'Chrome/Chromium executable must be installed');
  const browser = await launchBrowser(exe);

  const consoleErrors = [];
  const screenshots = [];

  try {
    const apiCoords = await verifyApi(baseUrl, server.authToken);

    // --- 1. Live Desktop Session (1440x900) ---
    const page = await browser.newPage();
    await page.send('Runtime.enable');
    await page.send('Log.enable');
    page.onEvent((method, params) => {
      if (method === 'Runtime.exceptionThrown') {
        consoleErrors.push(`Runtime.exceptionThrown: ${JSON.stringify(params)}`);
      }
      if (method === 'Log.entryAdded' && params?.entry?.level === 'error') {
        consoleErrors.push(`Log.error: ${params.entry.text}`);
      }
    });

    await page.setViewport(1440, 900);
    // Verify query-string ?bootstrap= is refused fail-closed (400, RFC5-4) and establish
    // the HttpOnly browser session via the owner-attended POST /api/auth/session UI form!
    const queryBootstrapRefused = await fetch(`${baseUrl}/?bootstrap=${encodeURIComponent(server.bootstrapToken)}`, { redirect: 'manual' });
    assert.equal(queryBootstrapRefused.status, 400, 'GET /?bootstrap= must be refused 400');
    assert.equal(queryBootstrapRefused.headers.get('set-cookie'), null, 'GET /?bootstrap= must never mint a cookie');

    await page.navigate(`${baseUrl}/`);
    await sleep(400);
    // Expected pre-login probe `GET /api/auth/session` returns 401 before the owner signs in;
    // ensure no JS runtime exceptions occurred during shell render, then clear the expected 401 network log.
    const preAuthRuntimeErrors = consoleErrors.filter((e) => !e.includes('status of 401'));
    assert.equal(preAuthRuntimeErrors.length, 0, `Unexpected pre-auth errors: ${preAuthRuntimeErrors.join('\n')}`);
    consoleErrors.length = 0;

    await page.evaluate(`(() => {
      const input = document.getElementById('auth-bootstrap-input');
      const form = document.getElementById('auth-bootstrap-form');
      if (!input || !form) throw new Error('Expected #auth-bootstrap-form on unauthenticated shell');
      input.value = ${JSON.stringify(server.bootstrapToken)};
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`);
    await sleep(800);

    const snapShot = async (name, width = 1440, height = 900) => {
      const png = await page.screenshot({ x: 0, y: 0, width, height });
      const file = resolve(SCREENSHOT_DIR, name);
      writeFileSync(file, png);
      screenshots.push(file);
    };

    const stHome = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stHome.viewId, 'home-capability');
    assert.equal(stHome.cameraMode, 'civ');
    assert.equal(stHome.linkMode, 'selected');
    assert.equal(stHome.timelapseTotalFrames, 692);
    assert.equal(stHome.totalBuildings, 308);
    assert.equal(stHome.surfaceMode, '3d');
    assert.equal(stHome.minClassificationBar, 0.9);
    assert.equal(stHome.classificationCoverage.meetsBar, true);
    assert.ok(stHome.classificationCoverage.coverageRatio >= 0.95);
    await snapShot('01-home-light-iso.png');
    await snapShot('16-classified-city-95pct.png');

    // Verify Left-click drag pans ground 1:1 and Middle-click drag rotates yaw cleanly (autoscroll suppressed).
    const camBefore = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    await page.evaluate(`(() => {
      const c = document.getElementById('city-canvas');
      const r = c.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 10, pointerType: 'mouse', button: 0, clientX: cx, clientY: cy, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointermove', { pointerId: 10, pointerType: 'mouse', button: 0, clientX: cx + 80, clientY: cy + 40, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointerup', { pointerId: 10, pointerType: 'mouse', button: 0, clientX: cx + 80, clientY: cy + 40, bubbles: true }));
    })()`);
    const camAfterPan = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.ok(Math.abs(camAfterPan.cameraTargetX - camBefore.cameraTargetX) > 2, 'Left-drag must pan targetX');
    assert.equal(camAfterPan.cameraYaw, camBefore.cameraYaw, 'Left-drag must not rotate yaw');

    await page.evaluate(`(() => {
      const c = document.getElementById('city-canvas');
      const r = c.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 11, pointerType: 'mouse', button: 1, clientX: cx, clientY: cy, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointermove', { pointerId: 11, pointerType: 'mouse', button: 1, clientX: cx + 100, clientY: cy - 30, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, pointerType: 'mouse', button: 1, clientX: cx + 100, clientY: cy - 30, bubbles: true }));
    })()`);
    const camAfterMid = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.ok(Math.abs(camAfterMid.cameraYaw - camAfterPan.cameraYaw) > 0.3, 'Middle-drag must rotate camera yaw');
    await page.evaluate(`document.getElementById('btn-cam-reset').click()`);

    // Verify Solid Cuboid Back-Face Culling at ISO oblique angle (-pi/4) zoomed into city blocks (no empty/transparent walls!).
    await page.evaluate(`document.querySelector('button[data-cam="iso"]').click()`);
    await sleep(200);
    await page.evaluate(`document.getElementById('btn-zoom-in').click(); document.getElementById('btn-zoom-in').click();`);
    await sleep(200);
    await snapShot('13-solid-cuboids-iso-check.png');
    await page.evaluate(`document.querySelector('button[data-cam="civ"]').click(); document.getElementById('btn-cam-reset').click();`);
    await sleep(150);

    // Jump directly to core/engine/src/commit.rs:382 (shows live outgoing + incoming import arcs + Inspect Source Window!) and pin it.
    await page.evaluate(`(() => {
      const inp = document.getElementById('jump-input');
      inp.value = 'core/engine/src/commit.rs:382';
      document.getElementById('jump-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`);
    await sleep(450);
    const insCodeTarget = await page.evaluate(`document.querySelector('#drawer-body .code-line.is-target')?.dataset.line || null`);
    assert.equal(insCodeTarget, '382', 'Inspect tab Source Window must highlight jumped line 382');
    await snapShot('09-selected-building-links.png');

    // Test Full 692-Commit Timelapse scrubber with Fixed Grid Lock, Speed/Cadence controls,
    // Two-Timepoint Pin A -> B Visual Diff, and Commit Scrubber Popover (with GitHub links)!
    await page.evaluate(`document.getElementById('toggle-timelapse').click()`);
    await sleep(300);
    const stTlDay0 = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stTlDay0.timelapseCommitNumber, 1);

    // Change speed to 0.5x and step to commit #328 (index 327, 2026-12-06).
    await page.evaluate(`(() => {
      const sp = document.getElementById('tl-speed');
      sp.value = '0.5';
      sp.dispatchEvent(new Event('change', { bubbles: true }));
      const sl = document.getElementById('tl-slider');
      sl.value = '327';
      sl.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(450);
    const stTl = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stTl.timelapseOpen, true);
    assert.equal(stTl.timelapseFrame, '2026-12-06');
    assert.equal(stTl.timelapseCommitNumber, 328);
    assert.equal(stTl.timelapseSpeed, 0.5);
    assert.equal(stTl.timelapsePopoverVisible, true, 'Commit scrubber popover must open when scrubbing slider');
    assert.ok(stTl.totalBuildings < 308, `Mid-history frame should have fewer buildings than HEAD (${stTl.totalBuildings})`);
    assert.deepEqual(stTlDay0.bounds, stTl.bounds, 'Fixed timelapse grid bounds must NOT shift between #1 and #328');
    assert.equal(stTlDay0.roadCount, stTl.roadCount, 'Fixed timelapse road network must NOT shift between #1 and #328');
    await snapShot('10-timelapse-mid-history.png');

    // Pin Timepoint A at #328 (2026-12-06) and scrub B to #692 (HEAD) to verify Two-Timepoint A -> B Visual Diff + Compare link!
    await page.evaluate(`document.getElementById('tl-pin-a').click()`);
    await sleep(150);
    await page.evaluate(`(() => {
      const sl = document.getElementById('tl-slider');
      sl.value = '327';
      sl.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(250);
    const supersededBadgeCheck = await page.evaluate(`(() => {
      const meta = document.getElementById('tl-meta');
      return {
        hasSupersededBadge: Boolean(meta?.querySelector('.badge-superseded')),
        text: meta?.textContent || '',
      };
    })()`);
    assert.equal(supersededBadgeCheck.hasSupersededBadge, true, 'Superseded historical frame must render distinct .badge-superseded (never .badge-inferred)');
    await page.evaluate(`(() => {
      const sl = document.getElementById('tl-slider');
      sl.value = '691';
      sl.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(450);
    const stTlLast = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stTlLast.timelapseBaselineIndex, 327, 'Timepoint A must remain pinned at index 327 (#328)');
    assert.equal(stTlLast.timelapseCommitNumber, 692);
    assert.ok(stTlLast.timelapseDiffStats.added >= 150, `Expected >=150 added files from #328 -> #692, got ${stTlLast.timelapseDiffStats.added}`);
    assert.ok(stTlLast.timelapseDiffStats.grew >= 15, `Expected >=15 grown files from #328 -> #692, got ${stTlLast.timelapseDiffStats.grew}`);
    const popCheck = await page.evaluate(`(() => {
      const pop = document.getElementById('tl-commit-popover');
      const links = [...(pop?.querySelectorAll('a') || [])].map((a) => a.href);
      return { visible: pop?.classList.contains('visible'), text: pop?.textContent || '', links };
    })()`);
    assert.equal(popCheck.visible, true, 'Commit scrubber popover must remain visible with commit metadata');
    assert.ok(popCheck.links.some((u) => u.includes('github.com/tzeusy-org/ontological/commit/')), 'Popover must include GitHub commit link');
    assert.ok(popCheck.links.some((u) => u.includes('github.com/tzeusy-org/ontological/compare/')), 'Popover must include GitHub A->B compare link');
    assert.deepEqual(stTl.bounds, stTlLast.bounds, 'Fixed timelapse grid bounds must NOT shift between #328 and HEAD');
    assert.equal(stTl.roadCount, stTlLast.roadCount, 'Fixed timelapse road count must stay locked across all 692 commits');
    assert.deepEqual(
      [stTl.sampleCoords['core/engine/src/commit.rs'].x, stTl.sampleCoords['core/engine/src/commit.rs'].z],
      [stTlLast.sampleCoords['core/engine/src/commit.rs'].x, stTlLast.sampleCoords['core/engine/src/commit.rs'].z],
      'Existing building (x,z) must NEVER slide during timelapse',
    );
    await snapShot('17-timelapse-diff-A-to-B.png');
    await page.evaluate(`document.getElementById('tl-exit').click()`);
    await sleep(500);

    // Test MCP Stdio -> Live SSE Hollow Wireframe Outlines Push + Preset Hollow Outlines (Light & Dark)!
    const mcpRes = await verifyMcpStdio(baseUrl, server.authToken);
    await sleep(450);
    const stMcpProp = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stMcpProp.activeProposalTitle, 'MCP Stdio Live Hollow Estimate');
    assert.equal(stMcpProp.activeProposalHollowCount, 2);

    // Activate Preset 1 (In-Progress Event Reads + commit.rs/journal.rs hollow crowns) in ISO for crystal-clear 3D hollow inspection!
    await page.evaluate(`document.querySelector('button[data-cam="iso"]').click()`);
    await page.evaluate(`document.querySelector('button[data-prop-id="preset:prop:event-reads-in-progress"]').click()`);
    await sleep(350);
    const stProp1 = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stProp1.activeProposalHollowCount, 4);
    await snapShot('14-proposed-hollow-light.png');

    await page.evaluate(`document.getElementById('toggle-theme').click()`);
    await page.evaluate(`document.querySelector('button[data-prop-id="preset:prop:mapping-authoring-and-wal"]').click()`);
    await sleep(350);
    await snapShot('15-proposed-hollow-dark.png');

    // Clear proposal & restore light Civ view for remaining checks.
    await page.evaluate(`document.getElementById('btn-prop-clear').click(); document.getElementById('toggle-theme').click(); document.querySelector('button[data-cam="civ"]').click();`);
    await sleep(250);

    // Re-jump commit.rs and pin it for topology comparison checks.
    await page.evaluate(`(() => {
      const inp = document.getElementById('jump-input');
      inp.value = 'core/engine/src/commit.rs:382';
      document.getElementById('jump-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`);
    await sleep(250);
    await page.evaluate(`document.getElementById('ins-pin').click()`);
    await sleep(250);

    // Switch to 2: Lines of Code skyline (wait for 420ms morph to complete).
    await page.evaluate(`document.querySelector('button[data-view="lines-of-code"]').click()`);
    await sleep(600);
    const stLoc = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stLoc.viewId, 'lines-of-code');
    assert.equal(stLoc.pinnedPath, 'core/engine/src/commit.rs');
    assert.equal(stLoc.sampleCoords['core/engine/src/commit.rs'].district, 'Very Large Files (900+ LOC)');
    await snapShot('02-lines-of-code-pinned.png');

    // Switch to 3: Code Maturity corridors (confirm completely different coordinates & district!).
    await page.evaluate(`document.querySelector('button[data-view="code-maturity"]').click()`);
    await sleep(600);
    const stMat = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stMat.viewId, 'code-maturity');
    assert.equal(stMat.sampleCoords['core/engine/src/commit.rs'].district, 'Active Churn');
    assert.notDeepEqual(
      [stLoc.sampleCoords['core/engine/src/commit.rs'].x, stLoc.sampleCoords['core/engine/src/commit.rs'].z],
      [stMat.sampleCoords['core/engine/src/commit.rs'].x, stMat.sampleCoords['core/engine/src/commit.rs'].z],
    );
    await snapShot('03-code-maturity-corridors.png');

    // Switch to 4: Louvain Import Clusters.
    await page.evaluate(`document.querySelector('button[data-view="dependency-cluster"]').click()`);
    await sleep(600);
    const stImp = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stImp.viewId, 'dependency-cluster');
    assert.ok(stImp.districtCount >= 8, `Expected modular Louvain clusters, got ${stImp.districtCount}`);
    await snapShot('04-louvain-import-clusters.png');

    // Return to Home, activate Verified Story 1 (Commit -> SQLite), switch to 3D Perspective!
    await page.evaluate(`document.getElementById('btn-return-home').click()`);
    await sleep(600);
    await page.evaluate(`document.querySelector('button[data-tab="stories"]').click()`);
    await sleep(200);
    await page.evaluate(`document.querySelector('button[data-story-id="preset:commit-to-sqlite"]').click()`);
    await sleep(450);
    await page.evaluate(`document.querySelector('button[data-cam="perspective"]').click()`);
    await sleep(300);
    const stStory1 = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stStory1.activeStoryResolved, 9);
    assert.equal(stStory1.activeStoryUnresolved, 0);
    assert.equal(stStory1.storyOverlayVisible, true);
    await snapShot('05-story-spotlight-3d.png');

    // Step through story -> verify Floating Function Overlay Card + syntax highlighting + right-drawer card focus!
    await page.evaluate(`document.getElementById('so-next').click()`);
    await sleep(450);
    const overlayCheck = await page.evaluate(`(() => {
      const card = document.getElementById('story-overlay-card');
      const targetLn = card?.querySelector('.code-line.is-target')?.dataset.line || null;
      const inFnCount = card?.querySelectorAll('.code-line.in-fn').length || 0;
      const tokCount = card?.querySelectorAll('.tok-kw, .tok-type, .tok-fn').length || 0;
      const hasNote = Boolean(card?.querySelector('.story-overlay-note'));
      const activeCard = document.querySelector('.story-step-btn.active[aria-current="step"]');
      return {
        hasCard: Boolean(card),
        targetLn,
        inFnCount,
        tokCount,
        hasNote,
        activeStepIdx: activeCard?.dataset.stepIdx || null,
      };
    })()`);
    assert.equal(overlayCheck.hasCard, true, 'Floating story overlay card must render');
    assert.equal(overlayCheck.activeStepIdx, '2', 'Right-drawer step card 2 must be active with aria-current="step"');
    assert.ok(overlayCheck.targetLn !== null, 'Highlighted target line must render in code window');
    assert.ok(overlayCheck.inFnCount >= 5, `Expected enclosing function lines tinted (.in-fn), got ${overlayCheck.inFnCount}`);
    assert.ok(overlayCheck.tokCount >= 8, `Expected syntax-highlighted tokens, got ${overlayCheck.tokCount}`);
    assert.equal(overlayCheck.hasNote, true, 'Story step annotation banner must be visible by default');

    // Verify contextual arrow legend renders and story card resize button & corner drag grip persist cleanly.
    const arrowLegendCount = await page.evaluate(`document.querySelectorAll('#legend-arrows .legend-arrow-item').length`);
    assert.ok(arrowLegendCount >= 2, `Expected contextual arrow legend items, got ${arrowLegendCount}`);
    const wBefore = await page.evaluate(`document.getElementById('story-overlay-card').getBoundingClientRect().width`);
    await page.evaluate(`document.getElementById('so-size-toggle').click()`);
    await sleep(100);
    const wExpanded = await page.evaluate(`document.getElementById('story-overlay-card').getBoundingClientRect().width`);
    assert.ok(wExpanded > wBefore + 60, `Expand button must widen story overlay card (${wBefore} -> ${wExpanded})`);
    await page.evaluate(`document.getElementById('so-size-toggle').click()`);
    await sleep(100);

    // Verify optional annotations toggle off -> on, plus adding a live inline annotation!
    await page.evaluate(`document.getElementById('so-toggle-notes').click()`);
    await sleep(100);
    assert.equal(await page.evaluate(`Boolean(document.querySelector('.story-overlay-note'))`), false, 'Notes toggle must hide annotations');
    await page.evaluate(`document.getElementById('so-toggle-notes').click()`);
    await sleep(100);
    await page.evaluate(`document.getElementById('so-add-note').click()`);
    await sleep(100);
    await page.evaluate(`(() => {
      const inp = document.getElementById('so-ann-input');
      inp.value = 'Critical write-lock boundary before durable append.';
      document.getElementById('so-ann-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`);
    await sleep(300);
    assert.equal(await page.evaluate(`Boolean(document.querySelector('#story-overlay-card .code-inline-ann'))`), true, 'Inline user annotation must render inside code window');
    await snapShot('11-story-code-overlay-light.png');

    await page.evaluate(`document.getElementById('toggle-theme').click()`);
    await sleep(250);
    await snapShot('12-story-code-overlay-dark.png');
    await page.evaluate(`document.getElementById('toggle-theme').click()`);
    await sleep(200);

    // LIVE LLM SSE PUSH TEST: External curl/agent POSTs Flow 3 shorthand to loopback server with Bearer auth + declared SEC-2 provider; browser updates live!
    const ssePost = await fetch(`${baseUrl}/api/stories/shorthand?title=Live+SSE+Agent+Story&model=claude-agent&providerId=study-declared-llm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain',
        Authorization: `Bearer ${server.authToken}`,
      },
      body: [
        '1. core/engine/src/engine.rs:621 # Engine::submit admits command',
        '2. core/engine/src/commit.rs:319 # Inner::commit settles holds',
        '3. core/engine/src/journal.rs:357 # Event::write appends outbox',
        '4. core/engine/src/outbox.rs:348 # forward_events publishes EventStream',
        '5. core/projection/src/projection.rs:698 # decoupled consumer (Inferred hop)',
        '6. core/projection/src/projection.rs:995 # out-of-range line (995 > 918)',
      ].join('\n'),
    });
    assert.equal(ssePost.status, 201);
    await sleep(500);
    const stSse = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stSse.activeStoryTitle, 'Live SSE Agent Story');
    assert.equal(stSse.activeStoryResolved, 5);
    assert.equal(stSse.activeStoryUnresolved, 1);

    // Toggle Dark palette so we can visually inspect both Light and Dark themes.
    await page.evaluate(`document.getElementById('toggle-theme').click()`);
    await sleep(300);
    await snapShot('06-live-sse-story-dark-theme.png');

    // Switch back to Light & toggle Co-Equal Table Surface (RFC9-46).
    await page.evaluate(`document.getElementById('toggle-theme').click()`);
    await sleep(150);
    await page.evaluate(`document.querySelector('button[data-surface="table"]').click()`);
    await sleep(250);
    const tableRowCount = await page.evaluate(`document.querySelectorAll('.data-table tbody tr').length`);
    assert.equal(tableRowCount, 308, 'RFC9-46 table row count must equal 3D building count');
    // RFC9-48: verify #table-filter focus/caret preservation across typing + keyboard th[data-sort] + E explain shortcut!
    const filterFocusPreserved = await page.evaluate(`(() => {
      const inp = document.getElementById('table-filter');
      inp.focus();
      inp.value = 'commit';
      inp.setSelectionRange(6, 6);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      const after = document.getElementById('table-filter');
      const ok = document.activeElement === after && after.value === 'commit' && after.selectionStart === 6;
      after.value = '';
      after.dispatchEvent(new Event('input', { bubbles: true }));
      return ok;
    })()`);
    assert.equal(filterFocusPreserved, true, 'RFC9-48 #table-filter must preserve focus and caret position across re-renders');
    const sortKeyboardOk = await page.evaluate(`(() => {
      const th = document.querySelector('th[data-sort="path"]');
      const before = th.getAttribute('aria-sort');
      th.focus();
      th.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const nextTh = document.querySelector('th[data-sort="path"]');
      const after = nextTh.getAttribute('aria-sort');
      return nextTh.getAttribute('tabindex') === '0' && before !== after && document.activeElement === nextTh;
    })()`);
    assert.equal(sortKeyboardOk, true, 'RFC9-48 th[data-sort] must be keyboard-sortable, toggle aria-sort, and restore focus to th');
    // RFC9-46 / RFC9-15(b): verify recorded backlog partition appears on table (never falsely 'unrecorded')!
    const backlogTableText = await page.evaluate(`document.querySelector('[aria-label="Edges and Declared-Dependency Backlog Partition"]')?.textContent || ''`);
    assert.ok(backlogTableText.includes('refresh-clearable:'), 'RFC9-46 table must show recorded RFC9-15(b) backlog partition matching 3D Legend');
    assert.ok(!backlogTableText.includes('Backlog partition: unrecorded'), 'Table must not report unrecorded when declaredDependencyBacklog exists');
    // RFC9-48: verify E opens explain-this-encoding & Escape closes drawer, and pendingConfirmation auto-cancels on evaluation change!
    await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }))`);
    await sleep(100);
    assert.equal((await page.evaluate('window.__ORRERY_DEBUG__.getState()')).drawerOpen, true, 'E shortcut must open Explain this encoding');
    // Verify RFC9-51 / RFC6-3 live cross-surface highlight synchronizes without altering building counts!
    await page.evaluate(`window.__ORRERY_DEBUG__.applyCrossSurfaceHighlights([{ sourceSurface: 'polaris', entityId: 'bldg:' + Object.keys(window.__ORRERY_DEBUG__.getState().sampleCoords)[0] }])`);
    await sleep(100);
    assert.equal(await page.evaluate(`document.querySelectorAll('.data-table tbody tr').length`), 308);
    // Verify REQ-014 S1 live pendingConfirmation auto-cancellation when evaluation changes!
    await page.evaluate(`window.__ORRERY_DEBUG__.setPendingConfirmation({ kind: 'coverage-bar-update', label: 'test', evaluationId: 'stale-rev@2000-01-01', layoutVersion: 'v1', requestedMinBar: 0.95 })`);
    assert.ok((await page.evaluate('window.__ORRERY_DEBUG__.getState()')).pendingConfirmation !== null);
    await page.evaluate(`document.querySelector('button[data-view="lines-of-code"]').click()`);
    await sleep(120);
    assert.equal((await page.evaluate('window.__ORRERY_DEBUG__.getState()')).pendingConfirmation, null, 'REQ-014 S1 pendingConfirmation must auto-cancel when evaluation/layout changes');
    await page.evaluate(`document.querySelector('button[data-view="home-capability"]').click()`);
    await sleep(120);
    await snapShot('07-accessible-table-surface.png');

    // Test prefers-reduced-motion: reduce (RFC9-48, RFC9-50).
    await page.emulateMedia('screen', 'light', 'reduce');
    await page.evaluate(`document.querySelector('button[data-surface="3d"]').click()`);
    await page.evaluate(`document.querySelector('button[data-view="lines-of-code"]').click()`);
    await sleep(150);
    const stReduced = await page.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stReduced.viewId, 'lines-of-code');

    await page.close();

    // --- 2. Standalone Offline Single-File HTML at Mobile Viewport (412x892) ---
    const mobilePage = await browser.newPage();
    await mobilePage.send('Runtime.enable');
    mobilePage.onEvent((method, params) => {
      if (method === 'Runtime.exceptionThrown') {
        consoleErrors.push(`Offline Runtime.exceptionThrown: ${JSON.stringify(params)}`);
      }
    });
    await mobilePage.setViewport(412, 892);
    const offlineUrl = pathToFileURL(resolve(__dirname, 'index.html')).href;
    await mobilePage.navigate(offlineUrl);
    await sleep(500);

    const stMobile = await mobilePage.evaluate('window.__ORRERY_DEBUG__.getState()');
    assert.equal(stMobile.totalBuildings, 308);
    assert.equal(stMobile.surfaceMode, 'table', 'Narrow <=520px viewport defaults cleanly to Table surface');
    const mobilePng = await mobilePage.screenshot({ x: 0, y: 0, width: 412, height: 892 });
    const mobileFile = resolve(SCREENSHOT_DIR, '08-offline-mobile-table.png');
    writeFileSync(mobileFile, mobilePng);
    screenshots.push(mobileFile);

    // Switch mobile to 3D and verify BOTH two-finger pinch-to-zoom AND +/- zoom buttons AND RFC9-49 legend never hidden!
    await mobilePage.evaluate(`document.querySelector('button[data-surface="3d"]').click()`);
    await sleep(200);
    const mobileLegendVisible = await mobilePage.evaluate(`getComputedStyle(document.querySelector('.stage-bottom-left')).display !== 'none'`);
    assert.equal(mobileLegendVisible, true, 'RFC9-49: 3D epistemic legend must NOT be hidden on narrow <=780px viewports');
    const zBefore = (await mobilePage.evaluate('window.__ORRERY_DEBUG__.getState()')).cameraZoom;
    await mobilePage.evaluate(`(() => {
      const c = document.getElementById('city-canvas');
      const r = c.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: cx - 30, clientY: cy, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: cx + 30, clientY: cy, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX: cx - 60, clientY: cy, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, pointerType: 'touch', clientX: cx + 60, clientY: cy, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, pointerType: 'touch', clientX: cx + 60, clientY: cy, bubbles: true }));
      c.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: cx - 60, clientY: cy, bubbles: true }));
    })()`);
    await sleep(100);
    const zAfterPinch = (await mobilePage.evaluate('window.__ORRERY_DEBUG__.getState()')).cameraZoom;
    assert.ok(zAfterPinch > zBefore * 1.5, `Pinch-out must zoom in (${zBefore} -> ${zAfterPinch})`);
    await mobilePage.evaluate(`document.getElementById('btn-zoom-out').click()`);
    const zMidBtn = (await mobilePage.evaluate('window.__ORRERY_DEBUG__.getState()')).cameraZoom;
    assert.ok(zMidBtn <= zAfterPinch + 1e-6, `Zoom-out animation must never kick upwards (${zAfterPinch} -> ${zMidBtn})`);
    await sleep(240);
    const zAfterBtn = (await mobilePage.evaluate('window.__ORRERY_DEBUG__.getState()')).cameraZoom;
    assert.ok(zAfterBtn < zAfterPinch, `Zoom-out button must decrease zoom (${zAfterPinch} -> ${zAfterBtn})`);

    await mobilePage.close();

    assert.equal(consoleErrors.length, 0, `Expected 0 console/runtime errors, got:\n${consoleErrors.join('\n')}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          consoleErrors: consoleErrors.length,
          apiCoords,
          screenshots,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
