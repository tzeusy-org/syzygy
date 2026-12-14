#!/usr/bin/env node
/**
 * Loopback-only LLM-friendly Orrery Story & Projection Server (SEC-1, D15, D16, RFC9-53, RFC9-54).
 *
 * Binds strictly to 127.0.0.1 (never 0.0.0.0), enforces Host/Origin allowlists,
 * accepts zero-friction `file:line_number` chains via JSON or `text/plain`
 * shorthand, and pushes live highlights to connected browsers over SSE.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyDeterministicClassifier,
  buildClassifierTabularRows,
  compileProposedWork,
  compileStory,
  composeProposalScenario,
  DEFAULT_MIN_CLASSIFICATION_BAR,
  DETERMINISTIC_CLASSIFIER_GUIDANCE,
  evaluateClassificationCoverage,
  evaluateSec1RequestBoundary,
  evaluateSec2EgressBoundary,
  evaluateSec4WriteBoundary,
  evaluateVis4CoverageBarUpdate,
  isSecretExcludedPath,
  normalizeMinClassificationBar,
  parseStoryShorthand,
  projectCity,
  resolveSourceCoordinate,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
  sha256Hex,
  suggestStarterRulesForGaps,
  validateDomainClassifierSpec,
  validateNetworkExposurePolicy,
  validateProposedWorkInput,
} from '../../packages/orrery-core/dist/index.js';
import { ONTOLOGICAL_PRESET_PROPOSALS, ONTOLOGICAL_PRESET_STORIES } from './presets.mjs';
import { ORRERY_MCP_RESOURCES, ORRERY_MCP_SERVER_INFO, ORRERY_MCP_TOOLS } from './mcp-schema.mjs';
import { SourceExcerptProvider } from './source-excerpt.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const VALID_VIEWS = new Set([
  'home-capability',
  'lines-of-code',
  'code-maturity',
  'dependency-cluster',
  'directory-anatomy',
  'component-architecture',
]);
const VALID_LENSES = new Set(['architecture', 'verification', 'maturity']);
const MAX_BODY_BYTES = 64 * 1024;
const MAX_STEPS = 100;

function readBodyBounded(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        rejectPromise(Object.assign(new Error(`Request body exceeds ${maxBytes} bytes`), { statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')));
    req.on('error', rejectPromise);
  });
}

function setSecurityHeaders(res, contentType) {
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'");
}

function sendJson(res, statusCode, payload) {
  setSecurityHeaders(res, 'application/json; charset=utf-8');
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function parseBoolParam(val, fallback) {
  if (val === null) return fallback;
  if (val === '1' || val === 'true') return true;
  if (val === '0' || val === 'false') return false;
  return fallback;
}

export function createOrreryStudyServer(options = {}) {
  const snapshotPath = options.snapshotPath || resolve(__dirname, 'snapshots/ontological.json');
  const timelapsePath = options.timelapsePath || resolve(__dirname, 'snapshots/ontological-timelapse.json');
  const classifierPath = options.classifierPath || resolve(__dirname, 'classifiers/ontological.classifier.json');
  const targetRepo = options.targetRepo || process.env.ORRERY_TARGET_REPO || '/home/orca/orca/projects/ontological/ontological';
  const distDir = options.distDir || resolve(__dirname, 'dist');
  const tailnetHost = (options.tailnetHost ?? process.env.ORRERY_TAILNET_HOST ?? '').trim().toLowerCase();
  const rawBase = (options.basePath ?? process.env.ORRERY_BASE_PATH ?? '').trim().replace(/\/+$/u, '');
  const basePath = rawBase && rawBase !== '/' ? (rawBase.startsWith('/') ? rawBase : `/${rawBase}`) : '';
  const machineAuthToken =
    (options.authToken ?? process.env.ORRERY_AUTH_TOKEN ?? '').trim() || randomBytes(24).toString('hex');
  const browserCsrfToken =
    (options.browserCsrfToken ?? '').trim() || randomBytes(24).toString('hex');
  const declaredProviders = Array.isArray(options.declaredProviders) ? [...options.declaredProviders] : [];
  let rawSnapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const ownedRepositories = Array.isArray(options.ownedRepositories)
    ? [...options.ownedRepositories]
    : [rawSnapshot.projectId];
  const persistedArtifacts = new Map(); // `${repoId}:${normalizedPath}` -> { digest, storageScope, adoptionRef, actor, payload }
  const historicalSnapshotsByRev = new Map();
  if (Array.isArray(options.historicalSnapshots)) {
    for (const hs of options.historicalSnapshots) {
      if (hs?.evaluation?.snapshotRevision) {
        historicalSnapshotsByRev.set(hs.evaluation.snapshotRevision, hs);
      }
    }
  }
  const rawTimelapse = existsSync(timelapsePath) ? JSON.parse(readFileSync(timelapsePath, 'utf8')) : null;
  const defaultClassifierSpec = existsSync(classifierPath) ? JSON.parse(readFileSync(classifierPath, 'utf8')) : null;
  let minClassificationBar = normalizeMinClassificationBar(
    options.minClassificationBar ?? (process.env.ORRERY_MIN_CLASSIFICATION_BAR ? Number(process.env.ORRERY_MIN_CLASSIFICATION_BAR) : DEFAULT_MIN_CLASSIFICATION_BAR),
  );
  let activeClassifierSpec = defaultClassifierSpec;
  let snapshot = rawSnapshot;
  let timelapse = rawTimelapse;
  let classificationCoverage = evaluateClassificationCoverage(rawSnapshot, minClassificationBar);
  let classifierWarnings = [];

  function rebuildClassifiedState() {
    if (activeClassifierSpec) {
      const applied = applyDeterministicClassifier(rawSnapshot, activeClassifierSpec, {
        minBar: minClassificationBar,
        enforceBar: false,
      });
      snapshot = applied.snapshot;
      classificationCoverage = applied.coverage;
      classifierWarnings = [...applied.warnings];
      if (rawTimelapse) {
        timelapse = rawTimelapse.schemaVersion === 'orrery-timelapse/2.0'
          ? rawTimelapse
          : {
              ...rawTimelapse,
              frames: rawTimelapse.frames.map((frame) => ({
                ...frame,
                snapshot: applyDeterministicClassifier(frame.snapshot, activeClassifierSpec, {
                  minBar: minClassificationBar,
                  enforceBar: false,
                }).snapshot,
              })),
            };
      }
    } else {
      snapshot = rawSnapshot;
      timelapse = rawTimelapse;
      classificationCoverage = evaluateClassificationCoverage(rawSnapshot, minClassificationBar);
      classifierWarnings = [];
    }
  }
  rebuildClassifiedState();

  const sourceProvider = new SourceExcerptProvider(targetRepo, rawSnapshot);
  const annotationsByRef = new Map(); // normalized `path:line` -> Array<{ id, author, text, createdAt }>

  const presetIds = new Set(ONTOLOGICAL_PRESET_STORIES.map((s) => s.id));
  const storiesById = new Map();
  for (const preset of ONTOLOGICAL_PRESET_STORIES) {
    storiesById.set(preset.id, preset);
  }
  const presetProposalIds = new Set(ONTOLOGICAL_PRESET_PROPOSALS.map((p) => p.id));
  const proposalsById = new Map();
  for (const preset of ONTOLOGICAL_PRESET_PROPOSALS) {
    proposalsById.set(preset.id, preset);
  }
  let activeStoryId = null;
  let activeProposalId = null;
  let activeView = { viewId: 'home-capability', lensId: 'architecture', includeDocs: true, includeTests: false, includeVaults: true };
  const sseClients = new Set();

  function reconstructTimelapseRev(targetRev) {
    if (!timelapse || !Array.isArray(timelapse.frames)) return null;
    const rev = targetRev.trim();
    if (timelapse.schemaVersion !== 'orrery-timelapse/2.0') {
      const f = timelapse.frames.find(
        (fr) =>
          fr.snapshot?.evaluation?.snapshotRevision === rev ||
          fr.sha === rev ||
          fr.shortSha === rev,
      );
      return f?.snapshot ?? null;
    }
    const targetIdx = timelapse.frames.findIndex((fr) => fr.sha === rev || fr.shortSha === rev);
    if (targetIdx < 0) return null;
    const caps = new Map();
    const files = new Map();
    for (let i = 0; i <= targetIdx; i += 1) {
      const fr = timelapse.frames[i];
      for (const cid of fr.capsRemove || []) caps.delete(cid);
      for (const c of fr.capsUpsert || []) caps.set(c.id, c);
      for (const fid of fr.removes || []) files.delete(fid);
      for (const patch of fr.upserts || []) {
        const prev = files.get(patch.id);
        const merged = prev ? { ...prev, ...patch } : { ...patch };
        if (merged.declaredPlacements === null) delete merged.declaredPlacements;
        files.set(patch.id, merged);
      }
    }
    const fr = timelapse.frames[targetIdx];
    const baseSnap = {
      schemaVersion: 'orrery-snapshot/1.0',
      projectId: timelapse.projectId || snapshot.projectId,
      projectName: timelapse.projectName || snapshot.projectName,
      selfObservation: false,
      evaluation: {
        snapshotRevision: fr.shortSha || fr.sha.slice(0, 12),
        capturedAt: fr.iso,
        asOfInstant: fr.iso,
        sourceLabel: `git-first-parent@${fr.shortSha || fr.sha.slice(0, 12)}`,
        freshness: targetIdx === timelapse.frames.length - 1 ? 'fresh' : 'superseded',
        gitHistoryFidelity: 'first-parent-no-renames',
      },
      capabilities: [...caps.values()],
      files: [...files.values()],
      secretExclusions: snapshot.secretExclusions,
    };
    return activeClassifierSpec
      ? applyDeterministicClassifier(baseSnap, activeClassifierSpec, { minBar: minClassificationBar, enforceBar: false }).snapshot
      : baseSnap;
  }

  /**
   * Snapshot-bound evaluation lookup (REQ-orrery-map-surface-010 S1):
   * resolves strictly to the requested revision/evaluationId and NEVER silently falls back to HEAD!
   */
  function resolveSnapshotForRequest(revParam) {
    const clean = (revParam || '').trim();
    if (!clean) return snapshot;
    const revOnly = clean.includes('@') ? clean.split('@')[0].trim() : clean;
    if (
      revOnly === snapshot.evaluation.snapshotRevision ||
      snapshot.evaluation.snapshotRevision.startsWith(revOnly) && revOnly.length >= 7
    ) {
      return snapshot;
    }
    if (historicalSnapshotsByRev.has(revOnly)) {
      return historicalSnapshotsByRev.get(revOnly);
    }
    const fromTl = reconstructTimelapseRev(revOnly);
    if (fromTl) {
      historicalSnapshotsByRev.set(revOnly, fromTl);
      return fromTl;
    }
    return null;
  }

  function currentProjection(viewOverride, targetSnap) {
    const cfg = viewOverride || activeView;
    return projectCity(targetSnap || snapshot, {
      viewId: cfg.viewId,
      lensId: cfg.lensId,
      includeDocs: cfg.includeDocs,
      includeTests: cfg.includeTests,
      includeVaults: cfg.includeVaults,
    });
  }

  function broadcastSse(eventName, data) {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  const heartbeat = setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25_000);
  heartbeat.unref();

  const server = createServer(async (req, res) => {
    try {
      const hostRaw = String(req.headers.host || '');
      const url = new URL(req.url || '/', `http://${hostRaw || '127.0.0.1'}`);
      let pathname = url.pathname;
      if (basePath && (pathname === basePath || pathname.startsWith(`${basePath}/`))) {
        pathname = pathname.slice(basePath.length) || '/';
      }
      const method = (req.method || 'GET').toUpperCase();

      // SEC-1 single admission gate: DNS-rebinding Host, cross-origin Origin/Sec-Fetch-Site,
      // tailnet TLS, browser CSRF/same-origin (never trusting missing Origin), and machine Bearer auth (RFC5-4/5/8..10).
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').trim().toLowerCase();
      const isTlsTerminated = forwardedProto ? forwardedProto === 'https' : true;
      const sec1 = evaluateSec1RequestBoundary({
        method,
        pathname,
        hostHeader: req.headers.host,
        originHeader: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
        refererHeader: typeof req.headers.referer === 'string' ? req.headers.referer : undefined,
        secFetchSiteHeader: typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : undefined,
        authorizationHeader: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
        csrfTokenHeader: typeof req.headers['x-orrery-csrf'] === 'string' ? req.headers['x-orrery-csrf'] : undefined,
        configuredMachineToken: machineAuthToken,
        configuredBrowserCsrfToken: browserCsrfToken,
        tailnetHost,
        isTlsTerminated,
      });
      if (!sec1.ok) {
        sendJson(res, sec1.status, { ok: false, code: sec1.code, error: sec1.reason });
        return;
      }

      // Static UI shell (built by build-study.mjs).
      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const htmlPath = resolve(distDir, 'live.html');
        if (!existsSync(htmlPath)) {
          sendJson(res, 503, { error: 'Study UI not built yet. Run: node apps/orrery-study/build-study.mjs' });
          return;
        }
        let html = readFileSync(htmlPath, 'utf8');
        const csrfMeta = `<meta name="orrery-csrf" content="${browserCsrfToken}">`;
        html = html.includes('</head>') ? html.replace('</head>', `${csrfMeta}</head>`) : `${csrfMeta}${html}`;
        if (basePath) {
          html = html
            .replace('data-orrery-mode="live"', `data-orrery-mode="live" data-orrery-base="${basePath}"`)
            .replace('href="/favicon.ico"', `href="${basePath}/favicon.ico"`)
            .replace('src="/app.js"', `src="${basePath}/app.js"`);
        }
        setSecurityHeaders(res, 'text/html; charset=utf-8');
        res.statusCode = 200;
        res.end(html);
        return;
      }

      if (method === 'GET' && pathname === '/favicon.ico') {
        setSecurityHeaders(res, 'image/svg+xml; charset=utf-8');
        res.statusCode = 200;
        res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#27688a"/><path d="M8 22V12l8-4 8 4v10l-8 4z" fill="#f2efe9"/></svg>`);
        return;
      }

      if (method === 'GET' && pathname === '/app.js') {
        const jsPath = resolve(distDir, 'app.js');
        if (!existsSync(jsPath)) {
          sendJson(res, 404, { error: 'app.js not found' });
          return;
        }
        setSecurityHeaders(res, 'application/javascript; charset=utf-8');
        res.statusCode = 200;
        res.end(readFileSync(jsPath, 'utf8'));
        return;
      }

      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          projectId: snapshot.projectId,
          projectName: snapshot.projectName,
          snapshotRevision: snapshot.evaluation.snapshotRevision,
          asOfInstant: snapshot.evaluation.asOfInstant,
          activeView,
          activeStoryId,
          activeProposalId,
          storyCount: storiesById.size,
          proposalCount: proposalsById.size,
          minClassificationBar,
          classificationCoverage,
          declaredProviders,
          ownedRepositories,
          sseClients: sseClients.size,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/authority') {
        sendJson(res, 200, {
          ok: true,
          exposureMode: tailnetHost ? 'authenticated-tailnet-tls' : 'loopback-only',
          declaredProviders,
          ownedRepositories,
          storageBoundaries: {
            sessionLocal: '.syzygy/local/',
            governedMap: '.syzygy/map/',
          },
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/snapshot') {
        sendJson(res, 200, snapshot);
        return;
      }

      if (method === 'POST' && pathname === '/api/snapshots') {
        const rawBody = await readBodyBounded(req, 4 * 1024 * 1024);
        let parsed;
        try {
          parsed = JSON.parse(rawBody || '{}');
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON payload' });
          return;
        }
        const candSnap = parsed?.snapshot ?? parsed;
        if (!candSnap || typeof candSnap !== 'object' || !Array.isArray(candSnap.files) || !Array.isArray(candSnap.capabilities)) {
          sendJson(res, 400, { error: 'Snapshot payload must include files[] and capabilities[].' });
          return;
        }
        let effectiveSnap = candSnap;
        let candClassifier = null;
        let candWarnings = [];
        if (parsed?.classifier) {
          const checked = validateDomainClassifierSpec(parsed.classifier);
          if (!checked.ok) {
            sendJson(res, 400, { ok: false, error: checked.error, guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE });
            return;
          }
          const applied = applyDeterministicClassifier(candSnap, checked.spec, {
            minBar: minClassificationBar,
            enforceBar: true,
          });
          if (!applied.ok) {
            sendJson(res, 422, {
              ok: false,
              error: applied.error,
              guidance: applied.guidance,
              coverage: applied.coverage,
              tabularRows: buildClassifierTabularRows(applied.coverage, checked.spec),
              warnings: [...checked.warnings, ...applied.warnings],
              starterRuleSuggestions: applied.starterRuleSuggestions,
            });
            return;
          }
          effectiveSnap = applied.snapshot;
          candClassifier = checked.spec;
          candWarnings = [...checked.warnings, ...applied.warnings];
        }
        // REQ-orrery-map-surface-011 S2 (RFC9-45): Observing an undeclared or partially mapped
        // repository without submitting a classifier package MUST succeed cleanly and render its
        // honest unmapped district (NEVER blocked by 422)!
        rawSnapshot = candSnap;
        activeClassifierSpec = candClassifier;
        snapshot = effectiveSnap;
        if (snapshot.evaluation?.snapshotRevision) {
          historicalSnapshotsByRev.set(snapshot.evaluation.snapshotRevision, snapshot);
        }
        classificationCoverage = evaluateClassificationCoverage(
          snapshot,
          minClassificationBar,
          candClassifier ? { id: candClassifier.id, kind: candClassifier.kind, digest: null } : undefined,
        );
        classifierWarnings = candWarnings;
        broadcastSse('classifier', {
          minClassificationBar,
          classifier: activeClassifierSpec,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
        });
        sendJson(res, 201, {
          ok: true,
          projectId: snapshot.projectId,
          snapshotRevision: snapshot.evaluation?.snapshotRevision,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/classifier') {
        sendJson(res, 200, {
          minClassificationBar,
          classifier: activeClassifierSpec,
          hasDefaultClassifier: Boolean(defaultClassifierSpec),
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
          guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
          starterRuleSuggestions: classificationCoverage.meetsBar ? [] : suggestStarterRulesForGaps(classificationCoverage),
        });
        return;
      }

      if (method === 'PUT' && pathname === '/api/settings/classification-bar') {
        const rawBody = await readBodyBounded(req, 4 * 1024);
        let parsed;
        try {
          parsed = JSON.parse(rawBody || '{}');
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON payload' });
          return;
        }
        const rawVal = parsed?.minBar ?? parsed?.minClassificationBar;
        // REQ-orrery-map-surface-011 S3 (VIS-4): changing the coverage bar requires a recorded adoptionRef!
        const barCheck = evaluateVis4CoverageBarUpdate({
          currentMinBar: minClassificationBar,
          requestedMinBar: rawVal,
          adoptionRef: typeof parsed?.adoptionRef === 'string' ? parsed.adoptionRef : null,
        });
        if (!barCheck.ok) {
          sendJson(res, barCheck.status, {
            ok: false,
            code: barCheck.code,
            error: barCheck.reason,
            minClassificationBar: barCheck.retainedMinBar,
          });
          return;
        }
        minClassificationBar = barCheck.nextMinBar;
        rebuildClassifiedState();
        broadcastSse('classifier', {
          minClassificationBar,
          adoptionRef: barCheck.adoptionRef,
          classifier: activeClassifierSpec,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
        });
        sendJson(res, 200, {
          ok: true,
          minClassificationBar,
          adoptionRef: barCheck.adoptionRef,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/classifier') {
        const rawBody = await readBodyBounded(req, MAX_BODY_BYTES);
        let parsed;
        try {
          parsed = JSON.parse(rawBody || '{}');
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON payload' });
          return;
        }
        // Diagnostic toggle modes for comparing raw header-only vs checked-in deterministic rules.
        if (parsed?.mode === 'header-only') {
          activeClassifierSpec = null;
          rebuildClassifiedState();
          broadcastSse('classifier', {
            minClassificationBar,
            classifier: null,
            coverage: classificationCoverage,
            warnings: classifierWarnings,
          });
          sendJson(res, 200, {
            ok: true,
            mode: 'header-only',
            minClassificationBar,
            coverage: classificationCoverage,
            guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
            starterRuleSuggestions: classificationCoverage.meetsBar ? [] : suggestStarterRulesForGaps(classificationCoverage),
          });
          return;
        }
        if (parsed?.mode === 'default-rules' && defaultClassifierSpec) {
          activeClassifierSpec = defaultClassifierSpec;
          rebuildClassifiedState();
          broadcastSse('classifier', {
            minClassificationBar,
            classifier: activeClassifierSpec,
            coverage: classificationCoverage,
            warnings: classifierWarnings,
          });
          sendJson(res, 200, {
            ok: true,
            mode: 'default-rules',
            minClassificationBar,
            classifier: activeClassifierSpec,
            coverage: classificationCoverage,
            warnings: classifierWarnings,
          });
          return;
        }

        const checked = validateDomainClassifierSpec(parsed);
        if (!checked.ok) {
          sendJson(res, 400, { error: checked.error, guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE });
          return;
        }
        const effectiveBar =
          checked.spec.minClassificationBar !== undefined ? checked.spec.minClassificationBar : minClassificationBar;
        const applied = applyDeterministicClassifier(rawSnapshot, checked.spec, {
          minBar: effectiveBar,
          enforceBar: true,
        });
        const allWarnings = [...checked.warnings, ...applied.warnings];
        if (!applied.ok) {
          sendJson(res, 422, {
            ok: false,
            error: applied.error,
            guidance: applied.guidance,
            coverage: applied.coverage,
            tabularRows: buildClassifierTabularRows(applied.coverage, checked.spec),
            warnings: allWarnings,
            starterRuleSuggestions: applied.starterRuleSuggestions,
          });
          return;
        }
        // REQ-orrery-map-surface-011 S3 (SEC-4 / VIS-5): enforce owned-repo consent, .syzygy/map/** namespace,
        // and atomic no-silent-overwrite conflict check when persisting a governed classifier package!
        let persistenceReceipt = null;
        if (parsed?.persist && typeof parsed.persist === 'object') {
          const p = parsed.persist;
          const targetRepoId = typeof p.targetRepoId === 'string' && p.targetRepoId.trim() ? p.targetRepoId.trim() : snapshot.projectId;
          const targetPath = typeof p.targetPath === 'string' ? p.targetPath : `.syzygy/map/classifiers/${checked.spec.id}.json`;
          const key = `${targetRepoId}:${targetPath.replace(/^\.\//u, '').replace(/^\/+/u, '')}`;
          const existing = persistedArtifacts.get(key) ?? null;
          const sec4 = evaluateSec4WriteBoundary({
            targetRepoId,
            targetPath,
            ownedRepositories,
            storageScope: p.storageScope === 'session-local' ? 'session-local' : 'governed-map',
            actor: typeof p.actor === 'string' && p.actor.trim() ? p.actor.trim() : (checked.spec.author || 'classifier-submitter'),
            ownerConsentRef: typeof p.ownerConsentRef === 'string' ? p.ownerConsentRef : null,
            adoptionRef: typeof p.adoptionRef === 'string' ? p.adoptionRef : (checked.spec.adoptionRef ?? null),
            expectedExistingDigest: typeof p.expectedExistingDigest === 'string' ? p.expectedExistingDigest : null,
            actualExistingDigest: existing ? existing.digest : null,
          });
          if (!sec4.ok) {
            sendJson(res, sec4.status, {
              ok: false,
              code: sec4.code,
              targetUnchanged: true,
              attribution: sec4.attribution,
              error: sec4.reason,
            });
            return;
          }
          const nextDigest = sha256Hex(JSON.stringify(checked.spec));
          persistedArtifacts.set(`${targetRepoId}:${sec4.normalizedPath}`, {
            digest: nextDigest,
            storageScope: sec4.storageNamespace,
            adoptionRef: typeof p.adoptionRef === 'string' ? p.adoptionRef : (checked.spec.adoptionRef ?? null),
            actor: sec4.attribution,
            payload: checked.spec,
          });
          persistenceReceipt = {
            targetRepoId,
            path: sec4.normalizedPath,
            storageNamespace: sec4.storageNamespace,
            digest: nextDigest,
            attribution: sec4.attribution,
          };
        }
        if (checked.spec.minClassificationBar !== undefined) {
          minClassificationBar = checked.spec.minClassificationBar;
        }
        activeClassifierSpec = checked.spec;
        rebuildClassifiedState();
        classifierWarnings = allWarnings;
        broadcastSse('classifier', {
          minClassificationBar,
          classifier: activeClassifierSpec,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
        });
        sendJson(res, 201, {
          ok: true,
          minClassificationBar,
          classifier: activeClassifierSpec,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
          guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
          ...(persistenceReceipt ? { persisted: persistenceReceipt } : {}),
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/timelapse') {
        if (!timelapse) {
          sendJson(res, 404, { error: 'Timelapse dataset not built. Run: node apps/orrery-study/observe-timelapse.mjs' });
          return;
        }
        sendJson(res, 200, timelapse);
        return;
      }

      if (method === 'GET' && pathname === '/api/source') {
        const rawPath = url.searchParams.get('path') || '';
        const lineParam = Number.parseInt(url.searchParams.get('line') || '1', 10);
        const rawEnd = url.searchParams.get('endLine');
        const endLineParam = rawEnd !== null && rawEnd !== '' ? Number.parseInt(rawEnd, 10) : undefined;
        const revParam = url.searchParams.get('rev') || url.searchParams.get('evaluationId') || undefined;
        const boundSnap = resolveSnapshotForRequest(revParam);
        if (!boundSnap) {
          sendJson(res, 404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD (RFC9-53).' });
          return;
        }
        const result = sourceProvider.getExcerpt(rawPath, lineParam, boundSnap.evaluation.snapshotRevision, endLineParam);
        if (!result.ok) {
          sendJson(res, result.status, { error: result.error });
          return;
        }
        sendJson(res, 200, result.excerpt);
        return;
      }

      if (method === 'GET' && pathname === '/api/annotations') {
        const obj = {};
        for (const [k, v] of annotationsByRef.entries()) obj[k] = v;
        sendJson(res, 200, { annotations: obj });
        return;
      }

      if (method === 'POST' && pathname === '/api/annotations') {
        const rawBody = await readBodyBounded(req, 8 * 1024);
        let parsed;
        try {
          parsed = JSON.parse(rawBody || '{}');
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON payload' });
          return;
        }
        const refKey = typeof parsed.ref === 'string' ? parsed.ref.trim() : '';
        const noteText = typeof parsed.text === 'string' ? parsed.text.trim().slice(0, 600) : '';
        const author = typeof parsed.author === 'string' && parsed.author.trim() ? parsed.author.trim().slice(0, 60) : 'user';
        if (!refKey || !noteText) {
          sendJson(res, 400, { error: 'Annotation requires non-empty ref and text.' });
          return;
        }
        const refBase = refKey.split(/[:#]/u)[0] || '';
        if (isSecretExcludedPath(refBase, snapshot) || !screenTextFailClosed(refKey).ok) {
          sendJson(res, 403, { error: 'Sealed secret-excluded path (SEC-5 / RFC9-29): annotation refused.' });
          return;
        }
        const screenedText = screenTextFailClosed(noteText);
        const screenedAuthor = screenTextFailClosed(author);
        const entry = {
          id: `ann:${Date.now().toString(36)}`,
          ref: refKey,
          author: screenedAuthor.ok ? screenedAuthor.text : SEC5_WITHHELD_PLACEHOLDER,
          text: screenedText.ok ? screenedText.text : SEC5_WITHHELD_PLACEHOLDER,
          createdAt: new Date().toISOString(),
        };
        const list = annotationsByRef.get(refKey) || [];
        list.push(entry);
        annotationsByRef.set(refKey, list);
        broadcastSse('annotation', { ref: refKey, entries: list });
        sendJson(res, 201, { ok: true, ref: refKey, entry, entries: list });
        return;
      }

      const viewMatch = /^\/api\/views\/([a-z0-9-]+)$/u.exec(pathname);
      if (method === 'GET' && viewMatch) {
        const viewId = viewMatch[1];
        if (!VALID_VIEWS.has(viewId)) {
          sendJson(res, 400, { error: `Unknown viewId "${viewId}". Expected one of: ${[...VALID_VIEWS].join(', ')}` });
          return;
        }
        const lensRaw = url.searchParams.get('lens') || 'architecture';
        const lensId = VALID_LENSES.has(lensRaw) ? lensRaw : 'architecture';
        const includeDocs = parseBoolParam(url.searchParams.get('docs'), true);
        const includeTests = parseBoolParam(url.searchParams.get('tests'), false);
        const includeVaults = parseBoolParam(url.searchParams.get('vaults'), true);
        const projection = currentProjection({ viewId, lensId, includeDocs, includeTests, includeVaults });
        sendJson(res, 200, projection);
        return;
      }

      if (method === 'GET' && pathname === '/api/resolve') {
        const ref = url.searchParams.get('ref') || '';
        const viewId = url.searchParams.get('view') || activeView.viewId;
        if (!VALID_VIEWS.has(viewId)) {
          sendJson(res, 400, { error: `Unknown view "${viewId}"` });
          return;
        }
        const revParam = url.searchParams.get('rev') || url.searchParams.get('evaluationId') || undefined;
        const targetSnap = resolveSnapshotForRequest(revParam);
        if (!targetSnap) {
          sendJson(res, 404, { error: 'Requested evaluation snapshot not found; refusing silent fallback to HEAD (RFC9-53).' });
          return;
        }
        const lensRaw = url.searchParams.get('lens') || activeView.lensId;
        const lensId = VALID_LENSES.has(lensRaw) ? lensRaw : 'architecture';
        const includeDocs = parseBoolParam(url.searchParams.get('docs'), activeView.includeDocs);
        const includeTests = parseBoolParam(url.searchParams.get('tests'), activeView.includeTests);
        const includeVaults = parseBoolParam(url.searchParams.get('vaults'), activeView.includeVaults);
        const proj = currentProjection({ viewId, lensId, includeDocs, includeTests, includeVaults }, targetSnap);
        const resolution = resolveSourceCoordinate(targetSnap, proj, ref);
        sendJson(res, 200, {
          snapshotRevision: targetSnap.evaluation.snapshotRevision,
          asOfInstant: targetSnap.evaluation.asOfInstant,
          viewId,
          resolution,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/stories') {
        const proj = currentProjection();
        const compiled = [...storiesById.values()].map((input) => ({
          preset: presetIds.has(input.id),
          input,
          rendered: compileStory(snapshot, proj, input),
        }));
        sendJson(res, 200, {
          activeStoryId,
          snapshotRevision: snapshot.evaluation.snapshotRevision,
          stories: compiled,
        });
        return;
      }

      if (method === 'POST' && (pathname === '/api/stories' || pathname === '/api/stories/shorthand')) {
        const rawBody = await readBodyBounded(req);
        const contentType = (req.headers['content-type'] || '').toLowerCase();
        let storyInput;
        let requestedProviderId;
        let requestedRev = url.searchParams.get('rev') || url.searchParams.get('evaluationId') || undefined;

        if (pathname === '/api/stories/shorthand' || contentType.startsWith('text/plain')) {
          if (contentType.includes('application/json')) {
            const parsed = JSON.parse(rawBody || '{}');
            requestedProviderId = typeof parsed.providerId === 'string' ? parsed.providerId : undefined;
            if (typeof parsed.evaluationId === 'string' || typeof parsed.rev === 'string') {
              requestedRev = parsed.evaluationId || parsed.rev;
            }
            storyInput = parseStoryShorthand(String(parsed.text || ''), {
              title: parsed.title,
              summary: parsed.summary,
              author: parsed.author,
              model: parsed.model,
              baseRevision: parsed.baseRevision,
            });
          } else {
            requestedProviderId = url.searchParams.get('providerId') || undefined;
            storyInput = parseStoryShorthand(rawBody, {
              title: url.searchParams.get('title') || undefined,
              summary: url.searchParams.get('summary') || undefined,
              author: url.searchParams.get('author') || undefined,
              model: url.searchParams.get('model') || undefined,
              baseRevision: url.searchParams.get('baseRevision') || undefined,
            });
          }
        } else {
          let parsed;
          try {
            parsed = JSON.parse(rawBody || '{}');
          } catch {
            sendJson(res, 400, { error: 'Invalid JSON payload' });
            return;
          }
          if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.steps)) {
            sendJson(res, 400, { error: 'Story JSON must provide a steps[] array of file:line_number entries.' });
            return;
          }
          requestedProviderId = typeof parsed.providerId === 'string' ? parsed.providerId : undefined;
          if (typeof parsed.evaluationId === 'string' || typeof parsed.rev === 'string') {
            requestedRev = parsed.evaluationId || parsed.rev;
          }
          storyInput = {
            id: typeof parsed.id === 'string' ? parsed.id : undefined,
            title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : 'LLM Source Story',
            summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
            author: typeof parsed.author === 'string' ? parsed.author : 'llm-agent',
            model: typeof parsed.model === 'string' ? parsed.model : undefined,
            baseRevision: typeof parsed.baseRevision === 'string' ? parsed.baseRevision : undefined,
            steps: parsed.steps.slice(0, MAX_STEPS),
            edges: Array.isArray(parsed.edges) ? parsed.edges : undefined,
          };
        }

        // SEC-2 / RFC5-14..15 single egress choke point when a caller invokes an LLM provider.
        if (requestedProviderId !== undefined) {
          const sec2 = evaluateSec2EgressBoundary(
            { providerId: requestedProviderId, purpose: 'story-inference' },
            declaredProviders,
          );
          if (!sec2.ok) {
            sendJson(res, sec2.status, {
              ok: false,
              code: sec2.code,
              epistemicLabel: sec2.epistemicLabel,
              unknownReason: sec2.unknownReason,
              error: sec2.reason,
            });
            return;
          }
        }

        if (!storyInput.steps || storyInput.steps.length === 0) {
          sendJson(res, 400, { error: 'Story contained zero parseable file:line_number steps.' });
          return;
        }
        if (storyInput.steps.length > MAX_STEPS) {
          sendJson(res, 400, { error: `Story exceeds maximum of ${MAX_STEPS} steps.` });
          return;
        }

        const boundSnap = resolveSnapshotForRequest(requestedRev);
        if (!boundSnap) {
          sendJson(res, 404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD (RFC9-53).' });
          return;
        }
        const proj = currentProjection(undefined, boundSnap);
        const rendered = compileStory(boundSnap, proj, storyInput);
        const storedInput = { ...storyInput, id: rendered.id };
        storiesById.set(rendered.id, storedInput);
        activeStoryId = rendered.id;

        broadcastSse('story', {
          activeStoryId,
          input: storedInput,
          rendered,
        });

        sendJson(res, 201, {
          ok: true,
          activeStoryId,
          rendered,
        });
        return;
      }

      const activateMatch = /^\/api\/stories\/([^/]+)\/activate$/u.exec(pathname);
      if (method === 'POST' && activateMatch) {
        const id = decodeURIComponent(activateMatch[1]);
        const input = storiesById.get(id);
        if (!input) {
          sendJson(res, 404, { error: `Story "${id}" not found` });
          return;
        }
        activeStoryId = id;
        const rendered = compileStory(snapshot, currentProjection(), input);
        broadcastSse('story', { activeStoryId, input, rendered });
        sendJson(res, 200, { ok: true, activeStoryId, rendered });
        return;
      }

      const deleteMatch = /^\/api\/stories\/([^/]+)$/u.exec(pathname);
      if (method === 'DELETE' && deleteMatch) {
        const id = decodeURIComponent(deleteMatch[1]);
        if (id === 'active') {
          activeStoryId = null;
          broadcastSse('story-cleared', { activeStoryId: null });
          sendJson(res, 200, { ok: true, activeStoryId: null });
          return;
        }
        if (!storiesById.has(id)) {
          sendJson(res, 404, { error: `Story "${id}" not found` });
          return;
        }
        if (!presetIds.has(id)) {
          storiesById.delete(id);
        }
        if (activeStoryId === id) {
          activeStoryId = null;
        }
        broadcastSse('story-cleared', { activeStoryId, deletedId: id });
        sendJson(res, 200, { ok: true, activeStoryId, deletedId: id });
        return;
      }

      if (method === 'GET' && pathname === '/api/mcp/tools') {
        sendJson(res, 200, {
          server: ORRERY_MCP_SERVER_INFO,
          stdioCommand: ['node', 'apps/orrery-study/mcp-server.mjs'],
          tools: ORRERY_MCP_TOOLS,
          resources: ORRERY_MCP_RESOURCES,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/proposals') {
        const proj = currentProjection();
        const compiled = [...proposalsById.values()].map((input) => ({
          preset: presetProposalIds.has(input.id),
          input,
          rendered: compileProposedWork(snapshot, proj, input),
        }));
        sendJson(res, 200, {
          activeProposalId,
          snapshotRevision: snapshot.evaluation.snapshotRevision,
          proposals: compiled,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/proposals') {
        const rawBody = await readBodyBounded(req, MAX_BODY_BYTES);
        let parsed;
        try {
          parsed = JSON.parse(rawBody || '{}');
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON payload' });
          return;
        }
        // SEC-2 / RFC5-14..15 single egress choke point when proposal names an LLM provider.
        if (parsed?.providerId !== undefined || parsed?.requireProvider === true) {
          const sec2 = evaluateSec2EgressBoundary(
            { providerId: typeof parsed.providerId === 'string' ? parsed.providerId : null, purpose: 'speculative-work-estimation' },
            declaredProviders,
          );
          if (!sec2.ok) {
            sendJson(res, sec2.status, {
              ok: false,
              code: sec2.code,
              epistemicLabel: sec2.epistemicLabel,
              unknownReason: sec2.unknownReason,
              error: sec2.reason,
            });
            return;
          }
        }
        const checked = validateProposedWorkInput(parsed);
        if (!checked.ok) {
          sendJson(res, 400, { error: checked.error });
          return;
        }
        const boundSnap = resolveSnapshotForRequest(parsed?.evaluationId || parsed?.rev || undefined);
        if (!boundSnap) {
          sendJson(res, 404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD.' });
          return;
        }
        const proj = currentProjection(undefined, boundSnap);
        const rendered = compileProposedWork(boundSnap, proj, checked.input);

        // VIS-6 / SEC-4 storage boundary enforcement (.syzygy/local/ session vs .syzygy/map/** governed).
        let persistenceReceipt = null;
        if (parsed?.persist && typeof parsed.persist === 'object') {
          const p = parsed.persist;
          const targetRepoId = typeof p.targetRepoId === 'string' && p.targetRepoId.trim() ? p.targetRepoId.trim() : boundSnap.projectId;
          const storageScope = p.storageScope === 'governed-map' ? 'governed-map' : 'session-local';
          const defaultPath =
            storageScope === 'governed-map'
              ? `.syzygy/map/proposals/${rendered.id.replace(/[^a-z0-9_-]+/giu, '-')}.json`
              : `.syzygy/local/proposals/${rendered.id.replace(/[^a-z0-9_-]+/giu, '-')}.json`;
          const targetPath = typeof p.targetPath === 'string' ? p.targetPath : defaultPath;
          const key = `${targetRepoId}:${targetPath.replace(/^\.\//u, '').replace(/^\/+/u, '')}`;
          const existing = persistedArtifacts.get(key) ?? null;
          const sec4 = evaluateSec4WriteBoundary({
            targetRepoId,
            targetPath,
            ownedRepositories,
            storageScope,
            actor: typeof p.actor === 'string' && p.actor.trim() ? p.actor.trim() : rendered.provenance.author,
            ownerConsentRef: typeof p.ownerConsentRef === 'string' ? p.ownerConsentRef : null,
            adoptionRef: typeof p.adoptionRef === 'string' ? p.adoptionRef : null,
            expectedExistingDigest: typeof p.expectedExistingDigest === 'string' ? p.expectedExistingDigest : null,
            actualExistingDigest: existing ? existing.digest : null,
          });
          if (!sec4.ok) {
            sendJson(res, sec4.status, {
              ok: false,
              code: sec4.code,
              targetUnchanged: true,
              attribution: sec4.attribution,
              error: sec4.reason,
            });
            return;
          }
          const nextDigest = sha256Hex(JSON.stringify(rendered));
          persistedArtifacts.set(`${targetRepoId}:${sec4.normalizedPath}`, {
            digest: nextDigest,
            storageScope: sec4.storageNamespace,
            adoptionRef: typeof p.adoptionRef === 'string' ? p.adoptionRef : null,
            actor: sec4.attribution,
            payload: rendered,
          });
          persistenceReceipt = {
            targetRepoId,
            path: sec4.normalizedPath,
            storageNamespace: sec4.storageNamespace,
            digest: nextDigest,
            attribution: sec4.attribution,
          };
        }

        const storedInput = { ...checked.input, id: rendered.id };
        proposalsById.set(rendered.id, storedInput);
        // RFC9-40: activating a proposal selects it cleanly as the single active future (never unions exclusive futures).
        activeProposalId = rendered.id;
        broadcastSse('proposal', {
          activeProposalId,
          input: storedInput,
          rendered,
        });
        sendJson(res, 201, {
          ok: true,
          activeProposalId,
          rendered,
          ...(persistenceReceipt ? { persisted: persistenceReceipt } : {}),
        });
        return;
      }

      // REQ-orrery-map-surface-012 S2 (RFC9-40): multi-proposal composition / exclusivity refusal endpoint.
      if (method === 'POST' && pathname === '/api/proposals/compose') {
        const rawBody = await readBodyBounded(req, MAX_BODY_BYTES);
        let parsed;
        try {
          parsed = JSON.parse(rawBody || '{}');
        } catch {
          sendJson(res, 400, { error: 'Invalid JSON payload' });
          return;
        }
        const ids = Array.isArray(parsed?.proposalIds)
          ? parsed.proposalIds.filter((x) => typeof x === 'string' && x.trim() !== '')
          : [];
        if (ids.length === 0) {
          sendJson(res, 400, { error: 'proposalIds[] must contain at least one registered proposal ID.' });
          return;
        }
        const compatMap = parsed?.compatibilityMap && typeof parsed.compatibilityMap === 'object' ? parsed.compatibilityMap : {};
        const proj = currentProjection();
        const entries = [];
        for (const pid of ids) {
          const inp = proposalsById.get(pid);
          if (!inp) {
            sendJson(res, 404, { error: `Proposal "${pid}" not found.` });
            return;
          }
          const rendered = compileProposedWork(snapshot, proj, inp);
          const compat = Array.isArray(compatMap[pid]) ? compatMap[pid].filter((c) => typeof c === 'string') : [];
          entries.push({ proposal: rendered, compatibleWith: compat });
        }
        const composed = composeProposalScenario(snapshot, entries);
        if (!composed.ok) {
          sendJson(res, 409, composed);
          return;
        }
        sendJson(res, 200, composed);
        return;
      }

      const activatePropMatch = /^\/api\/proposals\/([^/]+)\/activate$/u.exec(pathname);
      if (method === 'POST' && activatePropMatch) {
        const id = decodeURIComponent(activatePropMatch[1]);
        const input = proposalsById.get(id);
        if (!input) {
          sendJson(res, 404, { error: `Proposal "${id}" not found` });
          return;
        }
        activeProposalId = id;
        const rendered = compileProposedWork(snapshot, currentProjection(), input);
        broadcastSse('proposal', { activeProposalId, input, rendered });
        sendJson(res, 200, { ok: true, activeProposalId, rendered });
        return;
      }

      const deletePropMatch = /^\/api\/proposals\/([^/]+)$/u.exec(pathname);
      if (method === 'DELETE' && deletePropMatch) {
        const id = decodeURIComponent(deletePropMatch[1]);
        if (id === 'active') {
          activeProposalId = null;
          broadcastSse('proposal-cleared', { activeProposalId: null });
          sendJson(res, 200, { ok: true, activeProposalId: null });
          return;
        }
        if (!proposalsById.has(id)) {
          sendJson(res, 404, { error: `Proposal "${id}" not found` });
          return;
        }
        if (!presetProposalIds.has(id)) {
          proposalsById.delete(id);
        }
        if (activeProposalId === id) {
          activeProposalId = null;
        }
        broadcastSse('proposal-cleared', { activeProposalId, deletedId: id });
        sendJson(res, 200, { ok: true, activeProposalId, deletedId: id });
        return;
      }

      if (method === 'POST' && pathname === '/api/view') {
        const rawBody = await readBodyBounded(req, 8 * 1024);
        const parsed = JSON.parse(rawBody || '{}');
        if (parsed.viewId && !VALID_VIEWS.has(parsed.viewId)) {
          sendJson(res, 400, { error: `Unknown viewId "${parsed.viewId}"` });
          return;
        }
        activeView = {
          viewId: parsed.viewId && VALID_VIEWS.has(parsed.viewId) ? parsed.viewId : activeView.viewId,
          lensId: parsed.lensId && VALID_LENSES.has(parsed.lensId) ? parsed.lensId : activeView.lensId,
          includeDocs: typeof parsed.includeDocs === 'boolean' ? parsed.includeDocs : activeView.includeDocs,
          includeTests: typeof parsed.includeTests === 'boolean' ? parsed.includeTests : activeView.includeTests,
          includeVaults: typeof parsed.includeVaults === 'boolean' ? parsed.includeVaults : activeView.includeVaults,
        };
        broadcastSse('view', activeView);
        sendJson(res, 200, { ok: true, activeView });
        return;
      }

      if (method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
          'X-Content-Type-Options': 'nosniff',
        });
        sseClients.add(res);
        const proj = currentProjection();
        const activeInput = activeStoryId ? storiesById.get(activeStoryId) : null;
        const activePropInput = activeProposalId ? proposalsById.get(activeProposalId) : null;
        res.write(
          `event: state-sync\ndata: ${JSON.stringify({
            activeStoryId,
            activeProposalId,
            activeView,
            stories: [...storiesById.values()],
            proposals: [...proposalsById.values()],
            activeRendered: activeInput ? compileStory(snapshot, proj, activeInput) : null,
            activeProposalRendered: activePropInput ? compileProposedWork(snapshot, proj, activePropInput) : null,
          })}\n\n`,
        );
        req.on('close', () => {
          sseClients.delete(res);
        });
        return;
      }

      sendJson(res, 404, { error: `Not found: ${method} ${pathname}` });
    } catch (err) {
      const status = err && typeof err.statusCode === 'number' ? err.statusCode : 500;
      sendJson(res, status, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  server.on('close', () => clearInterval(heartbeat));
  server.authToken = machineAuthToken;
  server.browserCsrfToken = browserCsrfToken;
  return server;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const bindHost = (process.env.ORRERY_BIND_HOST || '127.0.0.1').trim();
  const tailnetHost = (process.env.ORRERY_TAILNET_HOST || '').trim();
  const authToken = (process.env.ORRERY_AUTH_TOKEN || '').trim() || randomBytes(24).toString('hex');
  const exposure = validateNetworkExposurePolicy({
    bindHost,
    tailnetHost: tailnetHost || null,
    tailnetTlsVerified: Boolean(tailnetHost),
    authenticatedTailnet: Boolean(tailnetHost),
    machineAuthToken: authToken,
  });
  if (!exposure.ok) {
    console.error(exposure.reason);
    process.exit(1);
  }
  const port = Number.parseInt(process.env.ORRERY_PORT || '4173', 10);
  const server = createOrreryStudyServer({ authToken });
  server.listen(port, exposure.bindHost, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`Orrery Study server listening on http://${exposure.bindHost}:${actualPort} (${exposure.mode}; SEC-1)`);
  });
}
