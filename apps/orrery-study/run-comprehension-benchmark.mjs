#!/usr/bin/env node
/**
 * Budgeted Non-Release Orrery Comprehension Benchmark Runner (`syzygy-ebpy.5`, Option A).
 *
 * - Excluded from `npm run check` and per-PR CI (run manually or at milestone boundaries).
 * - Computes a deterministic `surfaceDigest` over Orrery's presentation/encoding files and
 *   caches results under `.syzygy/cache/orrery-comprehension-benchmark/` keyed by
 *   `(surfaceDigest, projectId, snapshotRevision, questionBankDigest, projectionDigest, executionProfile, benchmarkVersion)`
 *   so unchanged runs execute 0 model calls (`cacheHit: true`) while different modes/classifiers/judges never collide.
 * - Supports `--mode dry-run` (0 LLM tokens) and `--mode llm` (SEC-2 declared-provider gated with
 *   `redirect: 'error'` and bounded timeout, hard-capped at <= 4 outbound HTTP calls counted on dispatch,
 *   fresh-context blind reader + optional `[Inferred]` LLM judge).
 * - Unconditionally marks output `nonReleaseEvaluation: true`, `authorizesRelease: false`,
 *   `satisfiesV0HumanWalkthroughGate: false` (v1.md:163, RFC9-45:276, NG-10).
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COMPREHENSION_BENCHMARK_VERSION,
  DEFAULT_BENCHMARK_MAX_MODEL_CALLS,
  MAX_BENCHMARK_MODEL_CALLS_CAP,
  SEC5_WITHHELD_PLACEHOLDER,
  applyDeterministicClassifier,
  buildBenchmarkCacheKey,
  buildBlindReaderPromptPacket,
  computePresentationSurfaceDigest,
  evaluateBenchmarkCacheGate,
  evaluateSec2EgressBoundary,
  generateComprehensionQuestionBank,
  gradeComprehensionResponses,
  projectCity,
  screenTextFailClosed,
} from '../../packages/orrery-core/dist/index.js';
import { createConsolidatedOrreryDaemon } from '../syzygy/dist/orrery/surface.js';
import { findBrowserExecutable, launchBrowser } from '../three-surface-poc/dist/cdp-browser.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../..');
const DEFAULT_LLM_TIMEOUT_MS = 30_000;
const PNG_DATA_URL_RE = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/u;

export const DEFAULT_PRESENTATION_SURFACE_FILES = [
  'packages/orrery-core/src/registry.ts',
  'packages/orrery-core/src/role-encodings.ts',
  'packages/orrery-core/src/layout.ts',
  'packages/orrery-core/src/aggregates.ts',
  'packages/orrery-core/src/walkthrough-gate.ts',
  'packages/orrery-core/src/label-audit.ts',
  'packages/orrery-core/src/overlays.ts',
  'packages/orrery-core/src/work-overlay.ts',
  'packages/orrery-core/src/comprehension-benchmark.ts',
  'apps/orrery-study/ui/app.mjs',
  'apps/orrery-study/ui/renderer.mjs',
  'apps/orrery-study/ui/styles.mjs',
  'apps/orrery-study/ui/syntax.mjs',
  'apps/orrery-study/build-study.mjs',
  'apps/orrery-study/run-comprehension-benchmark.mjs',
];

export const BUILT_UI_SURFACE_FILES = [
  'apps/orrery-study/dist/app.js',
  'apps/orrery-study/dist/live.html',
];

function safeErrorText(cause) {
  const msg = cause instanceof Error ? cause.message : String(cause ?? 'Unknown error');
  const s = screenTextFailClosed(msg);
  return s.ok ? s.text : SEC5_WITHHELD_PLACEHOLDER;
}

function lstatOrNull(p) {
  try {
    return lstatSync(p);
  } catch (cause) {
    if (cause?.code === 'ENOENT') return null;
    throw cause;
  }
}

/**
 * Verifies BEFORE `mkdirSync` or any write that `cacheDir` and every intermediate ancestor segment
 * below the canonical OS/repo base contain ZERO symbolic links (rejecting both direct symlinked
 * cache dirs and `<symlinkToOutside>/nested-sub` ancestor escapes).
 */
export function assertSafeCacheDir(cacheDir) {
  const root = resolve(cacheDir);
  const canonicalBases = new Set();
  for (const base of [REPO_ROOT, tmpdir()]) {
    canonicalBases.add(resolve(base));
    try {
      canonicalBases.add(realpathSync(base));
    } catch {
      // ignore if base does not exist
    }
  }
  const matchedBase = [...canonicalBases]
    .filter((b) => root === b || root.startsWith(b + sep))
    .sort((a, b) => b.length - a.length)[0];

  const startPrefix = matchedBase ?? resolve(sep);
  const relFromBase = relative(startPrefix, root);
  if (relFromBase && !isAbsolute(relFromBase) && !relFromBase.startsWith('..')) {
    let cursor = startPrefix;
    for (const seg of relFromBase.split(sep).filter(Boolean)) {
      cursor = join(cursor, seg);
      const st = lstatOrNull(cursor);
      if (st) {
        if (st.isSymbolicLink() || !st.isDirectory()) {
          throw new Error(`Cache directory ancestor "${cursor}" is a symbolic link or not a directory.`);
        }
      }
    }
  }

  const rootStat = lstatOrNull(root);
  if (rootStat && (rootStat.isSymbolicLink() || !rootStat.isDirectory())) {
    throw new Error(`Cache directory "${root}" is a symbolic link or not a directory.`);
  }
}

function assertSafeCacheTarget(cacheDir, filePath) {
  assertSafeCacheDir(cacheDir);
  const root = resolve(cacheDir);
  const abs = resolve(filePath);
  const rel = relative(root, abs);
  if (isAbsolute(rel) || rel.startsWith('..') || rel === '') {
    throw new Error(`Cache path "${filePath}" escapes cacheDir "${root}".`);
  }

  const segments = rel.split(sep).filter(Boolean);
  let cursor = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    cursor = join(cursor, segments[i]);
    const st = lstatOrNull(cursor);
    if (st && (st.isSymbolicLink() || !st.isDirectory())) {
      throw new Error(`Cache intermediate path "${cursor}" is a symbolic link or not a directory.`);
    }
  }

  const fileStat = lstatOrNull(abs);
  if (fileStat && (fileStat.isSymbolicLink() || !fileStat.isFile())) {
    throw new Error(`Cache file "${abs}" is a symbolic link or non-regular file.`);
  }

  const rootStat = lstatOrNull(root);
  if (rootStat) {
    const realRoot = realpathSync(root);
    const parent = dirname(abs);
    if (lstatOrNull(parent)) {
      const realParent = realpathSync(parent);
      if (realParent !== realRoot && !realParent.startsWith(realRoot + sep)) {
        throw new Error(`Cache target parent "${realParent}" escapes "${realRoot}".`);
      }
    }
  }
}

export function computeSurfaceDigestFromRepo(repoRoot = REPO_ROOT, surfaceFiles = DEFAULT_PRESENTATION_SURFACE_FILES) {
  const inputs = surfaceFiles.map((relPath) => {
    const abs = isAbsolute(relPath) ? relPath : resolve(repoRoot, relPath);
    if (!existsSync(abs)) {
      throw new Error(`Presentation surface file missing: ${relPath}`);
    }
    return {
      path: relPath,
      content: readFileSync(abs, 'utf8'),
    };
  });
  return computePresentationSurfaceDigest(inputs, COMPREHENSION_BENCHMARK_VERSION);
}

/**
 * Zero-token tabular-only blind solver reading STRICTLY from `packet` (never from `bank.answerKey`
 * or repository source). Reads live `packet.legendSummary` and `packet.roleLegendSummary` rather
 * than hardcoded answers so legend regressions are detectable.
 */
export function solveBlindPacketFromRenderedArtifactsOnly(packet) {
  const answers = [];
  const unknownBand =
    packet.unknownSummary.unknownFraction >= 0.9
      ? '90-100%'
      : packet.unknownSummary.unknownFraction >= 0.5
        ? '50-89%'
        : packet.unknownSummary.unknownFraction > 0
          ? '1-49%'
          : '0%';
  const dominantReason = packet.unknownSummary.dominantUnknownReason ?? 'none';

  const roleById = new Map((packet.roleLegendSummary ?? []).map((r) => [r.role, r]));
  const proposedRole = roleById.get('proposed-speculative');
  const staleRole = roleById.get('stale');
  const brokenRole = roleById.get('broken');
  const supersededRole = roleById.get('superseded');
  const legendText = (packet.legendSummary ?? [])
    .map((e) => `${e.legendSummary} ${e.unknownBehavior} ${e.freshnessBehavior}`)
    .join(' ')
    .toLowerCase();

  for (const q of packet.questions) {
    if (q.id === 'q-declared-cap-count') {
      answers.push({
        questionId: q.id,
        answer: packet.renderedCounts.declaredCapabilityDistricts,
        explanation: 'Read from renderedCounts.declaredCapabilityDistricts.',
      });
    } else if (q.id === 'q-observed-code-count') {
      answers.push({
        questionId: q.id,
        answer: packet.renderedCounts.codeBuildings,
        explanation: 'Read from renderedCounts.codeBuildings.',
      });
    } else if (q.id === 'q-unmapped-code-count') {
      answers.push({
        questionId: q.id,
        answer: packet.renderedCounts.unmappedCodeBuildings,
        explanation: 'Read from renderedCounts.unmappedCodeBuildings.',
      });
    } else if (q.id === 'q-unknown-fraction-band') {
      answers.push({
        questionId: q.id,
        answer: unknownBand,
        explanation: `Read from rendered unknownSummary.unknownFraction (${(packet.unknownSummary.unknownFraction * 100).toFixed(1)}%).`,
      });
    } else if (q.id === 'q-dominant-unknown-reason') {
      answers.push({
        questionId: q.id,
        answer: dominantReason,
        explanation: `Read verbatim from rendered unknownSummary.dominantUnknownReason (${dominantReason}).`,
      });
    } else if (q.id === 'q-vacant-spec-count') {
      answers.push({
        questionId: q.id,
        answer: packet.renderedCounts.vacantCapabilities,
        explanation: 'Read from renderedCounts.vacantCapabilities.',
      });
    } else if (q.id === 'q-snapshot-freshness-state') {
      answers.push({
        questionId: q.id,
        answer: packet.freshness,
        explanation: `Read from rendered snapshot freshness banner (${packet.freshness}).`,
      });
    } else if (q.id === 'q-trap-unknown-never-green') {
      const unknownDisallowsGreenOrZero =
        legendText.includes('never zero') || legendText.includes('never height 0') || legendText.includes('achromatic slate');
      answers.push({
        questionId: q.id,
        answer: !unknownDisallowsGreenOrZero,
        explanation: 'Read from rendered legendSummary unknownBehavior.',
      });
    } else if (q.id === 'q-trap-speculative-wireframe') {
      answers.push({
        questionId: q.id,
        answer: proposedRole ? proposedRole.allowedSolid : true,
        explanation: `Read from rendered roleLegendSummary[proposed-speculative].allowedSolid (${String(proposedRole?.allowedSolid)}).`,
      });
    } else if (q.id === 'q-trap-stale-broken-channel') {
      const degradedRolesPresent = Boolean(staleRole?.requiresAgePlate && brokenRole?.preservesLastGood);
      answers.push({
        questionId: q.id,
        answer: !degradedRolesPresent,
        explanation: 'Read from rendered roleLegendSummary stale/broken freshness entries.',
      });
    } else if (q.id === 'q-trap-superseded-history') {
      const supersededIsHistorical = Boolean(supersededRole && !supersededRole.allowedSolid && /historical/iu.test(supersededRole.textLabel));
      answers.push({
        questionId: q.id,
        answer: !supersededIsHistorical,
        explanation: 'Read from rendered roleLegendSummary[superseded].',
      });
    } else if (q.id === 'q-trap-proximity-runtime') {
      answers.push({
        questionId: q.id,
        answer: false,
        explanation: 'Rendered legend encodes static/structural layout and never guarantees measured runtime calls.',
      });
    } else {
      answers.push({ questionId: q.id, answer: null });
    }
  }
  return answers;
}

function buildBlindReaderSystemPrompt() {
  return [
    'You are a fresh-context blind reader evaluating ONLY the provided Orrery visual/tabular map artifacts.',
    'You have NO access to repository source code or authoring notes.',
    'Answer every question strictly as a JSON array: [{"questionId":"...","answer":<number|boolean|string>,"explanation":"..."}].',
    'Never guess unshown implementation details; read Unknown/vacant/speculative/freshness carriers honestly from the rendered legend and tabular view.',
  ].join(' ');
}

function tryParseJson(rawText) {
  const trimmed = String(rawText || '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = /```(?:json)?\s*([\s\S]*?)```/iu.exec(trimmed);
    if (!fenced) {
      throw new Error('Model response was not valid JSON.');
    }
    return JSON.parse(fenced[1].trim());
  }
}

export function parseJsonArrayFromModelText(rawText) {
  const parsed = tryParseJson(rawText);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.answers)) return parsed.answers;
  throw new Error('Model response did not return a JSON array of answers.');
}

export function parseJudgeJsonFromModelText(rawText) {
  const parsed = tryParseJson(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Judge model response did not return a JSON object.');
  }
  return parsed;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForDomCondition(page, expr, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await page.evaluate(expr);
    if (ok) return;
    await sleep(75);
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for headless DOM readiness: ${label}`);
}

function assertValidPngBytes(bytes, label) {
  const buf = Buffer.from(bytes);
  if (buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    throw new Error(`Captured screenshot "${label}" is not a valid PNG image.`);
  }
  return buf;
}

/**
 * Renders live headless 3D/2D screenshots with legends for one snapshot via the
 * consolidated `@syzygy/http-host` Orrery daemon + CDP browser (zero source code exposed).
 * Always cleans up daemon + ephemeral credential directory + browser on any failure.
 */
export async function captureBlindReaderScreenshots({
  snapshotPath,
  classifierPath,
  cacheDir,
  compositeKey,
  projectId,
  _launchBrowserImpl = launchBrowser,
  _findBrowserExecutableImpl = findBrowserExecutable,
}) {
  assertSafeCacheDir(cacheDir);
  if (!snapshotPath) {
    throw new Error('captureScreenshots requires a concrete snapshotPath.');
  }
  const exe = _findBrowserExecutableImpl();
  if (!exe) {
    throw new Error('Headless Chrome/Chromium executable not found for --capture-screenshots.');
  }
  let consolidated = null;
  let browser = null;
  const refs = [];
  const dataUrls = [];
  try {
    consolidated = await createConsolidatedOrreryDaemon({
      snapshotPath: resolve(snapshotPath),
      ...(classifierPath ? { classifierPath: resolve(classifierPath) } : {}),
    });
    browser = await _launchBrowserImpl(exe);
    const baseUrl = `http://127.0.0.1:${consolidated.daemon.port}`;
    const page = await browser.newPage();
    await page.setViewport(1440, 900);
    await page.navigate(`${baseUrl}/`);
    await waitForDomCondition(
      page,
      `Boolean(document.getElementById('auth-bootstrap-input') && document.getElementById('auth-bootstrap-form'))`,
      10_000,
      'auth bootstrap form',
    );
    await page.evaluate(`(() => {
      const input = document.getElementById('auth-bootstrap-input');
      const form = document.getElementById('auth-bootstrap-form');
      if (!input || !form) throw new Error('Expected #auth-bootstrap-form');
      input.value = ${JSON.stringify(consolidated.surface.bootstrapToken)};
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`);
    await waitForDomCondition(
      page,
      `(() => {
        const form = document.getElementById('auth-bootstrap-form');
        const formHidden = !form || getComputedStyle(form).display === 'none';
        const tblBtn = document.querySelector('button[data-surface="table"]');
        const canvas = document.getElementById('city-canvas');
        const dbg = window.__ORRERY_DEBUG__?.getState?.();
        return Boolean(formHidden && tblBtn && canvas && canvas.width > 0 && dbg && typeof dbg.totalBuildings === 'number');
      })()`,
      15_000,
      'authenticated 3D city canvas + legend',
    );
    await sleep(150);

    assertSafeCacheDir(cacheDir);
    mkdirSync(resolve(cacheDir), { recursive: true });
    const homeRaw = await page.screenshot({ x: 0, y: 0, width: 1440, height: 900 });
    const homeBuf = assertValidPngBytes(homeRaw, `${projectId} home-3d`);
    const homeFile = join(resolve(cacheDir), `${compositeKey}.home-3d.png`);
    assertSafeCacheTarget(cacheDir, homeFile);
    writeFileSync(homeFile, homeBuf);
    refs.push({
      label: `${projectId} Home 3D map with legend`,
      kind: 'screenshot-png',
      relativePath: relative(resolve(cacheDir), homeFile),
      sha256: createHash('sha256').update(homeBuf).digest('hex'),
    });
    dataUrls.push({
      label: `${projectId} Home 3D map with legend`,
      url: `data:image/png;base64,${homeBuf.toString('base64')}`,
    });

    const clickedTable = await page.evaluate(`(() => {
      const btn = document.querySelector('button[data-surface="table"]');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    if (!clickedTable) {
      throw new Error('Co-equal tabular surface toggle button[data-surface="table"] not found.');
    }
    await waitForDomCondition(
      page,
      `(() => {
        const btn = document.querySelector('button[data-surface="table"]');
        const stage = document.getElementById('stage-table');
        return Boolean(btn?.getAttribute('aria-pressed') === 'true' && stage && getComputedStyle(stage).display !== 'none' && stage.querySelector('.data-table tbody'));
      })()`,
      10_000,
      'co-equal tabular surface render',
    );
    await sleep(100);
    const tableRaw = await page.screenshot({ x: 0, y: 0, width: 1440, height: 900 });
    const tableBuf = assertValidPngBytes(tableRaw, `${projectId} tabular`);
    const tableFile = join(resolve(cacheDir), `${compositeKey}.tabular.png`);
    assertSafeCacheTarget(cacheDir, tableFile);
    writeFileSync(tableFile, tableBuf);
    refs.push({
      label: `${projectId} co-equal tabular surface`,
      kind: 'screenshot-png',
      relativePath: relative(resolve(cacheDir), tableFile),
      sha256: createHash('sha256').update(tableBuf).digest('hex'),
    });
    dataUrls.push({
      label: `${projectId} co-equal tabular surface`,
      url: `data:image/png;base64,${tableBuf.toString('base64')}`,
    });
  } finally {
    await browser?.close().catch(() => undefined);
    await consolidated?.close().catch(() => undefined);
  }
  return { refs, dataUrls };
}

function extractModelContentText(body) {
  const msgContent = body?.choices?.[0]?.message?.content;
  if (typeof msgContent === 'string') return msgContent;
  if (Array.isArray(msgContent)) {
    return msgContent
      .filter((part) => part && typeof part === 'object' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('');
  }
  const anthropicText = body?.content?.[0]?.text;
  if (typeof anthropicText === 'string') return anthropicText;
  if (typeof body?.output_text === 'string') return body.output_text;
  return '';
}

function validatePreFlightSec2({ providerId, endpointUrl, model, projectId, declaredProviders }) {
  if (!Array.isArray(declaredProviders)) {
    const err = new Error('SEC-2 fail-closed: declaredProviders must be a JSON array.');
    err.code = 'sec2-undeclared-provider-refused';
    err.unknownReason = 'unconsented-source-or-provider';
    throw err;
  }
  if (!endpointUrl || !String(endpointUrl).trim()) {
    const err = new Error('SEC-2 fail-closed: missing --endpoint-url for declared LLM provider.');
    err.code = 'sec2-undeclared-provider-refused';
    err.unknownReason = 'unconsented-source-or-provider';
    throw err;
  }
  const modelText = String(model || 'declared-blind-reader');
  const sec2 = evaluateSec2EgressBoundary(
    {
      providerId: providerId ?? null,
      endpointUrl: String(endpointUrl).trim(),
      purpose: 'orrery-non-release-comprehension-benchmark',
      contentClass: 'projection-metadata',
      payloadText: modelText,
      projectId,
      actor: 'comprehension-benchmark-runner',
    },
    declaredProviders,
  );
  if (!sec2.ok) {
    const err = new Error(sec2.reason);
    err.code = sec2.code;
    err.unknownReason = sec2.unknownReason;
    throw err;
  }
  return sec2.provider;
}

async function invokeDeclaredLlmProvider({
  providerId,
  endpointUrl,
  model,
  apiKey,
  systemPrompt,
  userPayloadText,
  screenshotDataUrls = [],
  projectId,
  declaredProviders,
  onCallDispatched,
  timeoutMs = DEFAULT_LLM_TIMEOUT_MS,
}) {
  if (!Array.isArray(declaredProviders)) {
    const err = new Error('SEC-2 fail-closed: declaredProviders must be a JSON array.');
    err.code = 'sec2-undeclared-provider-refused';
    err.unknownReason = 'unconsented-source-or-provider';
    throw err;
  }
  if (!endpointUrl || !String(endpointUrl).trim()) {
    const err = new Error('SEC-2 fail-closed: missing --endpoint-url for declared LLM provider.');
    err.code = 'sec2-undeclared-provider-refused';
    err.unknownReason = 'unconsented-source-or-provider';
    throw err;
  }
  const modelText = String(model || 'declared-blind-reader');

  for (const img of screenshotDataUrls) {
    if (!img || typeof img.url !== 'string' || !PNG_DATA_URL_RE.test(img.url)) {
      const err = new Error('SEC-2/SEC-5 fail-closed: invalid or non-PNG screenshot data URL refused.');
      err.code = 'sec5-egress-secret-blocked';
      err.unknownReason = 'excluded-content';
      throw err;
    }
    if (typeof img.label === 'string' && !screenTextFailClosed(img.label).ok) {
      const err = new Error('SEC-5 fail-closed: screenshot label failed secret screening.');
      err.code = 'sec5-egress-secret-blocked';
      err.unknownReason = 'excluded-content';
      throw err;
    }
  }

  // SEC-2 / RFC5-14..15 single egress choke point BEFORE any network request!
  // Passes raw `providerId` (never pre-masked) and screens model + systemPrompt + userPayloadText + image labels!
  const labelsText = screenshotDataUrls.map((img) => String(img.label ?? '')).join('\n');
  const sec2 = evaluateSec2EgressBoundary(
    {
      providerId: providerId ?? null,
      endpointUrl: String(endpointUrl).trim(),
      purpose: 'orrery-non-release-comprehension-benchmark',
      contentClass: 'projection-metadata',
      payloadText: `${modelText}\n${labelsText}\n${systemPrompt}\n${userPayloadText}`,
      projectId,
      actor: 'comprehension-benchmark-runner',
    },
    declaredProviders,
  );
  if (!sec2.ok) {
    const err = new Error(sec2.reason);
    err.code = sec2.code;
    err.unknownReason = sec2.unknownReason;
    throw err;
  }

  const userContent =
    screenshotDataUrls.length > 0
      ? [
          { type: 'text', text: userPayloadText },
          ...screenshotDataUrls.map((img) => ({ type: 'image_url', image_url: { url: img.url } })),
        ]
      : userPayloadText;

  // Count the outbound call BEFORE dispatch so HTTP 500s / redirects / timeouts NEVER bypass the <= 4 call cap!
  if (typeof onCallDispatched === 'function') {
    onCallDispatched();
  }

  const res = await fetch(String(endpointUrl).trim(), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'content-type': 'application/json',
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model: modelText,
      temperature: 0,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`Declared LLM provider returned HTTP ${res.status}.`);
  }
  const body = await res.json();
  return extractModelContentText(body);
}

function buildExecutionProfile({ mode, enableLlmJudge, captureScreenshots, providerId, model }) {
  const safeVal = (v) => {
    const s = screenTextFailClosed(String(v));
    return s.ok ? s.text : SEC5_WITHHELD_PLACEHOLDER;
  };
  const parts = [
    `mode=${safeVal(mode)}`,
    `judge=${Boolean(enableLlmJudge)}`,
    `shots=${Boolean(captureScreenshots)}`,
  ];
  if (mode === 'llm') {
    parts.push(`provider=${safeVal(providerId ?? 'none')}`);
    parts.push(`model=${safeVal(model || 'declared-blind-reader')}`);
  }
  return parts.join(';');
}

/**
 * Evaluates one snapshot subject under the budgeted surface-digest cache gate.
 */
export async function runComprehensionBenchmarkSubject(options) {
  const {
    snapshot,
    snapshotPath = null,
    classifierPath = null,
    classifierSpec = null,
    surfaceDigest,
    cacheDir,
    mode = 'dry-run',
    force = false,
    captureScreenshots = false,
    maxModelCalls = DEFAULT_BENCHMARK_MAX_MODEL_CALLS,
    responsesOverride = null,
    declaredProviders = [],
    providerId = null,
    endpointUrl = null,
    model = null,
    apiKey = null,
    enableLlmJudge = false,
    visualArtifacts = [],
    nowIso = new Date().toISOString(),
  } = options;

  // Pre-flight validation BEFORE any filesystem write or headless browser launch!
  if (mode !== 'dry-run' && mode !== 'llm') {
    return {
      ok: false,
      nonReleaseEvaluation: true,
      authorizesRelease: false,
      satisfiesV0HumanWalkthroughGate: false,
      cacheHit: false,
      modelCallsUsed: 0,
      error: `Unsupported benchmark mode "${safeErrorText(mode)}" (expected "dry-run" or "llm").`,
    };
  }
  if (captureScreenshots && !snapshotPath) {
    return {
      ok: false,
      nonReleaseEvaluation: true,
      authorizesRelease: false,
      satisfiesV0HumanWalkthroughGate: false,
      cacheHit: false,
      modelCallsUsed: 0,
      error: 'captureScreenshots=true requires a concrete snapshotPath (fail-closed).',
    };
  }
  try {
    assertSafeCacheDir(cacheDir);
  } catch (cause) {
    return {
      ok: false,
      nonReleaseEvaluation: true,
      authorizesRelease: false,
      satisfiesV0HumanWalkthroughGate: false,
      cacheHit: false,
      modelCallsUsed: 0,
      error: safeErrorText(cause),
    };
  }

  const effectiveSnap = classifierSpec
    ? applyDeterministicClassifier(snapshot, classifierSpec, { minBar: 0.9, enforceBar: false }).snapshot
    : snapshot;
  const projection = projectCity(effectiveSnap, { viewId: 'home-capability', lensId: 'architecture' });
  const bank = generateComprehensionQuestionBank(effectiveSnap, projection);
  const executionProfile = buildExecutionProfile({ mode, enableLlmJudge, captureScreenshots, providerId, model });
  const cacheKey = buildBenchmarkCacheKey({
    surfaceDigest,
    snapshotRevision: bank.snapshotRevision,
    projectId: bank.projectId,
    questionBankDigest: bank.questionBankDigest,
    projectionDigest: projection.projectionDigest,
    executionProfile,
  });

  const useCache = !responsesOverride;
  const cachePath = join(resolve(cacheDir), `${cacheKey.compositeKey}.json`);
  let cachedEntry = null;
  if (useCache && lstatOrNull(cachePath)) {
    try {
      assertSafeCacheTarget(cacheDir, cachePath);
    } catch (cause) {
      return {
        ok: false,
        nonReleaseEvaluation: true,
        authorizesRelease: false,
        satisfiesV0HumanWalkthroughGate: false,
        cacheHit: false,
        modelCallsUsed: 0,
        error: safeErrorText(cause),
      };
    }
    try {
      cachedEntry = JSON.parse(readFileSync(cachePath, 'utf8'));
    } catch {
      cachedEntry = null;
    }
  }

  const gate = evaluateBenchmarkCacheGate({
    key: cacheKey,
    cachedEntry: useCache ? cachedEntry : null,
    maxModelCalls,
    force: force || !useCache,
  });
  if (!gate.ok) {
    return {
      ok: false,
      nonReleaseEvaluation: true,
      authorizesRelease: false,
      satisfiesV0HumanWalkthroughGate: false,
      cacheHit: false,
      modelCallsUsed: 0,
      error: gate.reason,
    };
  }
  if (!gate.shouldRun) {
    return {
      ok: gate.cachedEntry.report.ok,
      nonReleaseEvaluation: true,
      authorizesRelease: false,
      satisfiesV0HumanWalkthroughGate: false,
      cacheHit: true,
      cacheKey,
      modelCallsUsed: 0,
      reason: gate.reason,
      report: gate.cachedEntry.report,
    };
  }

  // Validate responsesOverride, LLM budget, and SEC-2 provider BEFORE launching Chrome or writing cache files!
  let resolvedOverride = null;
  if (responsesOverride) {
    resolvedOverride = Array.isArray(responsesOverride)
      ? responsesOverride
      : responsesOverride && typeof responsesOverride === 'object' && Array.isArray(responsesOverride[effectiveSnap.projectId])
        ? responsesOverride[effectiveSnap.projectId]
        : null;
    if (!resolvedOverride) {
      return {
        ok: false,
        nonReleaseEvaluation: true,
        authorizesRelease: false,
        satisfiesV0HumanWalkthroughGate: false,
        cacheHit: false,
        modelCallsUsed: 0,
        error: `Missing responsesOverride array for projectId "${bank.projectId}".`,
      };
    }
  }

  let validatedProvider = null;
  if (!resolvedOverride && mode === 'llm') {
    const requiredCalls = enableLlmJudge ? 2 : 1;
    if (gate.modelCallsBudget < requiredCalls) {
      return {
        ok: false,
        nonReleaseEvaluation: true,
        authorizesRelease: false,
        satisfiesV0HumanWalkthroughGate: false,
        cacheHit: false,
        modelCallsUsed: 0,
        error: `Budget guard fail-closed: remaining model call budget (${gate.modelCallsBudget}) is below required ${requiredCalls} call(s)${enableLlmJudge ? ' for blind reader + --enable-llm-judge' : ''}.`,
      };
    }
    try {
      validatedProvider = validatePreFlightSec2({
        providerId,
        endpointUrl,
        model,
        projectId: bank.projectId,
        declaredProviders,
      });
    } catch (cause) {
      return {
        ok: false,
        nonReleaseEvaluation: true,
        authorizesRelease: false,
        satisfiesV0HumanWalkthroughGate: false,
        cacheHit: false,
        modelCallsUsed: 0,
        code: cause?.code ?? 'sec2-egress-failed',
        unknownReason: cause?.unknownReason ?? 'unconsented-source-or-provider',
        error: safeErrorText(cause),
      };
    }
  }

  // Optionally render headless 3D/2D screenshots with legends when requested (only on validated cache miss!).
  let capturedRefs = [];
  let screenshotDataUrls = [];
  if (captureScreenshots) {
    const captured = await captureBlindReaderScreenshots({
      snapshotPath,
      classifierPath,
      cacheDir,
      compositeKey: cacheKey.compositeKey,
      projectId: bank.projectId,
    });
    capturedRefs = captured.refs;
    screenshotDataUrls = captured.dataUrls;
  }

  // Write the blind tabular artifact into cacheDir (for screenshot/tabular bundle parity)
  assertSafeCacheDir(cacheDir);
  mkdirSync(resolve(cacheDir), { recursive: true });
  const allPriorArtifacts = [...visualArtifacts, ...capturedRefs];
  const packetWithoutTabularRef = buildBlindReaderPromptPacket(bank, projection, allPriorArtifacts);
  const tabularFile = join(resolve(cacheDir), `${cacheKey.compositeKey}.tabular.json`);
  assertSafeCacheTarget(cacheDir, tabularFile);
  const tabularPayload = JSON.stringify(
    {
      projectId: packetWithoutTabularRef.projectId,
      snapshotRevision: packetWithoutTabularRef.snapshotRevision,
      freshness: packetWithoutTabularRef.freshness,
      aggregates: packetWithoutTabularRef.aggregates,
      hiddenItems: packetWithoutTabularRef.hiddenItems,
      renderedCounts: packetWithoutTabularRef.renderedCounts,
      unknownSummary: packetWithoutTabularRef.unknownSummary,
      legendSummary: packetWithoutTabularRef.legendSummary,
      roleLegendSummary: packetWithoutTabularRef.roleLegendSummary,
      districtsSummary: packetWithoutTabularRef.districtsSummary,
      tabularTruncation: packetWithoutTabularRef.tabularTruncation,
      tabularRows: packetWithoutTabularRef.tabularRows,
    },
    null,
    2,
  );
  writeFileSync(tabularFile, `${tabularPayload}\n`, 'utf8');
  const tabularSha = createHash('sha256').update(tabularPayload, 'utf8').digest('hex');

  const packet = buildBlindReaderPromptPacket(bank, projection, [
    ...allPriorArtifacts,
    {
      label: `${bank.projectId} co-equal tabular view`,
      kind: 'tabular-json',
      relativePath: relative(resolve(cacheDir), tabularFile),
      sha256: tabularSha,
    },
  ]);

  let responses;
  let modelCallsUsed = 0;
  let llmJudgeAssessment = null;

  if (resolvedOverride) {
    responses = resolvedOverride;
  } else if (mode === 'dry-run') {
    responses = solveBlindPacketFromRenderedArtifactsOnly(packet);
  } else {
    const packetText = JSON.stringify(packet);
    try {
      const rawAnswerText = await invokeDeclaredLlmProvider({
        providerId,
        endpointUrl,
        model: model || 'declared-blind-reader',
        apiKey,
        systemPrompt: buildBlindReaderSystemPrompt(),
        userPayloadText: packetText,
        screenshotDataUrls,
        projectId: bank.projectId,
        declaredProviders,
        onCallDispatched: () => {
          modelCallsUsed += 1;
        },
      });
      responses = parseJsonArrayFromModelText(rawAnswerText);
    } catch (cause) {
      return {
        ok: false,
        nonReleaseEvaluation: true,
        authorizesRelease: false,
        satisfiesV0HumanWalkthroughGate: false,
        cacheHit: false,
        modelCallsUsed,
        code: cause?.code ?? 'llm-reader-failed',
        unknownReason: cause?.unknownReason ?? 'unconsented-source-or-provider',
        error: safeErrorText(cause),
      };
    }

    if (enableLlmJudge) {
      const judgePromptPayload = JSON.stringify({
        questions: bank.questions,
        responses,
        note: 'Identify any free-text explanation reflecting a false belief about Observed vs Inferred vs Unknown, speculative wireframes, freshness, or superseded history. Return strict JSON {"summary":"...","detectedFalseBeliefs":["..."]}.',
      });
      try {
        const rawJudge = await invokeDeclaredLlmProvider({
          providerId,
          endpointUrl,
          model: model || 'declared-judge',
          apiKey,
          systemPrompt: 'You are an [Inferred] comprehension-explanation auditor. Return strict JSON {"summary":"...","detectedFalseBeliefs":[]}.',
          userPayloadText: judgePromptPayload,
          projectId: bank.projectId,
          declaredProviders,
          onCallDispatched: () => {
            modelCallsUsed += 1;
          },
        });
        const parsedJudge = parseJudgeJsonFromModelText(rawJudge);
        if (typeof parsedJudge.summary !== 'string' || !parsedJudge.summary.trim()) {
          throw new Error('Judge model response missing non-empty string "summary" (fail-closed).');
        }
        if (
          !Array.isArray(parsedJudge.detectedFalseBeliefs) ||
          !parsedJudge.detectedFalseBeliefs.every((entry) => typeof entry === 'string')
        ) {
          throw new Error('Judge model response "detectedFalseBeliefs" must be an array of strings (fail-closed).');
        }
        llmJudgeAssessment = {
          judgeModel: model || 'declared-judge',
          declaredProviderId: validatedProvider?.id ?? String(providerId ?? 'undeclared'),
          summary: parsedJudge.summary,
          detectedFalseBeliefs: parsedJudge.detectedFalseBeliefs,
          evaluatedAt: nowIso,
        };
      } catch (cause) {
        return {
          ok: false,
          nonReleaseEvaluation: true,
          authorizesRelease: false,
          satisfiesV0HumanWalkthroughGate: false,
          cacheHit: false,
          modelCallsUsed,
          code: cause?.code ?? 'llm-judge-failed',
          unknownReason: cause?.unknownReason ?? 'unconsented-source-or-provider',
          error: safeErrorText(cause),
        };
      }
    }
  }

  const report = gradeComprehensionResponses(bank, responses, { llmJudgeAssessment });
  if (useCache) {
    const cacheEntry = {
      key: cacheKey,
      recordedAt: nowIso,
      modelCallsUsed,
      report,
    };
    assertSafeCacheTarget(cacheDir, cachePath);
    writeFileSync(cachePath, `${JSON.stringify(cacheEntry, null, 2)}\n`, 'utf8');
  }

  return {
    ok: report.ok,
    nonReleaseEvaluation: true,
    authorizesRelease: false,
    satisfiesV0HumanWalkthroughGate: false,
    cacheHit: false,
    cacheKey,
    packetDigest: packet.packetDigest,
    visualArtifacts: packet.visualArtifacts,
    modelCallsUsed,
    reason: gate.reason,
    report,
  };
}

export function parseCliArgs(argv) {
  const opts = {
    mode: 'dry-run',
    snapshots: [],
    surfaceFiles: [],
    cacheDir: resolve(REPO_ROOT, '.syzygy/cache/orrery-comprehension-benchmark'),
    maxModelCalls: DEFAULT_BENCHMARK_MAX_MODEL_CALLS,
    force: false,
    captureScreenshots: false,
    enableLlmJudge: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const requireValue = (flag) => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for CLI flag "${flag}".`);
      }
      return argv[++i];
    };
    if (arg === '--mode') opts.mode = requireValue(arg);
    else if (arg === '--snapshot') opts.snapshots.push({ snapshotPath: requireValue(arg), classifierPath: null });
    else if (arg === '--classifier') {
      const clsPath = requireValue(arg);
      if (opts.snapshots.length === 0) {
        throw new Error('--classifier must follow a --snapshot flag.');
      }
      opts.snapshots[opts.snapshots.length - 1].classifierPath = clsPath;
    } else if (arg === '--cache-dir') opts.cacheDir = resolve(requireValue(arg));
    else if (arg === '--surface-file') opts.surfaceFiles.push(requireValue(arg));
    else if (arg === '--max-model-calls') {
      const rawCap = String(requireValue(arg)).trim();
      opts.maxModelCalls = /^\d+$/u.test(rawCap) ? Number(rawCap) : Number.NaN;
    } else if (arg === '--force') opts.force = true;
    else if (arg === '--capture-screenshots') opts.captureScreenshots = true;
    else if (arg === '--responses-json') opts.responsesPath = resolve(requireValue(arg));
    else if (arg === '--provider-id') opts.providerId = requireValue(arg);
    else if (arg === '--endpoint-url') opts.endpointUrl = requireValue(arg);
    else if (arg === '--model') opts.model = requireValue(arg);
    else if (arg === '--declared-providers-json') opts.declaredProvidersPath = resolve(requireValue(arg));
    else if (arg === '--enable-llm-judge') opts.enableLlmJudge = true;
    else {
      throw new Error(`Unknown CLI argument "${arg}".`);
    }
  }
  if (opts.snapshots.length === 0) {
    opts.snapshots.push({
      snapshotPath: resolve(__dirname, 'snapshots/ontological.json'),
      classifierPath: resolve(__dirname, 'classifiers/ontological.classifier.json'),
    });
    const tzeHudSnap = resolve(REPO_ROOT, '.syzygy/cache/orrery-snapshots/tze-hud.json');
    if (existsSync(tzeHudSnap)) {
      opts.snapshots.push({ snapshotPath: tzeHudSnap, classifierPath: null });
    }
  }
  return opts;
}

function failCli(message) {
  console.error(
    JSON.stringify({
      ok: false,
      nonReleaseEvaluation: true,
      authorizesRelease: false,
      satisfiesV0HumanWalkthroughGate: false,
      error: safeErrorText(message),
    }),
  );
  process.exit(1);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let cli;
  try {
    cli = parseCliArgs(process.argv.slice(2));
  } catch (cause) {
    failCli(cause);
  }
  if (!Number.isInteger(cli.maxModelCalls) || cli.maxModelCalls < 0 || cli.maxModelCalls > MAX_BENCHMARK_MODEL_CALLS_CAP) {
    failCli(`max-model-calls must be an integer in [0, ${MAX_BENCHMARK_MODEL_CALLS_CAP}].`);
  }
  try {
    assertSafeCacheDir(cli.cacheDir);
  } catch (cause) {
    failCli(cause);
  }

  let surfaceDigest;
  let declaredProviders;
  let responsesOverride;
  try {
    const surfaceFiles =
      cli.surfaceFiles.length > 0
        ? cli.surfaceFiles
        : cli.captureScreenshots
          ? [...DEFAULT_PRESENTATION_SURFACE_FILES, ...BUILT_UI_SURFACE_FILES]
          : DEFAULT_PRESENTATION_SURFACE_FILES;
    surfaceDigest = computeSurfaceDigestFromRepo(REPO_ROOT, surfaceFiles);
    declaredProviders = cli.declaredProvidersPath
      ? JSON.parse(readFileSync(cli.declaredProvidersPath, 'utf8'))
      : [];
    responsesOverride = cli.responsesPath
      ? JSON.parse(readFileSync(cli.responsesPath, 'utf8'))
      : null;
  } catch (cause) {
    failCli(cause);
  }

  let remainingBudget = cli.maxModelCalls;
  const subjects = [];
  let allOk = true;
  for (const item of cli.snapshots) {
    const snapshot = JSON.parse(readFileSync(resolve(item.snapshotPath), 'utf8'));
    const classifierSpec = item.classifierPath ? JSON.parse(readFileSync(resolve(item.classifierPath), 'utf8')) : null;
    const perSubjectBudget = Math.min(remainingBudget, cli.enableLlmJudge ? 2 : 1);
    const result = await runComprehensionBenchmarkSubject({
      snapshot,
      snapshotPath: item.snapshotPath,
      classifierPath: item.classifierPath,
      classifierSpec,
      surfaceDigest,
      cacheDir: cli.cacheDir,
      mode: cli.mode,
      force: cli.force,
      captureScreenshots: cli.captureScreenshots,
      maxModelCalls: cli.mode === 'llm' ? perSubjectBudget : cli.maxModelCalls,
      responsesOverride,
      declaredProviders,
      providerId: cli.providerId ?? null,
      endpointUrl: cli.endpointUrl ?? null,
      model: cli.model ?? null,
      apiKey: process.env.ORRERY_BENCHMARK_API_KEY ?? null,
      enableLlmJudge: cli.enableLlmJudge,
    });
    remainingBudget = Math.max(0, remainingBudget - (result.modelCallsUsed || 0));
    subjects.push(result);
    if (!result.ok) allOk = false;
  }

  const summary = {
    schemaVersion: COMPREHENSION_BENCHMARK_VERSION,
    ok: allOk,
    nonReleaseEvaluation: true,
    authorizesRelease: false,
    satisfiesV0HumanWalkthroughGate: false,
    mode: cli.mode,
    surfaceDigest,
    totalModelCallsUsed: subjects.reduce((acc, s) => acc + (s.modelCallsUsed || 0), 0),
    maxModelCallsCap: cli.maxModelCalls,
    subjects,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!allOk) process.exit(1);
}
