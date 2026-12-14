#!/usr/bin/env node
/**
 * SEC-1..5 Hardened Orrery Map Surface HTTP & SSE Server
 * (REQ-orrery-map-surface-010, 011, 012; RFC5-3..5, RFC5-8..17, RFC5-25, RFC9-45, RFC9-53..56).
 *
 * - Binds strictly to loopback (`127.0.0.1`) unless explicitly authorized via recorded RFC5-8 tailnet TLS policy
 * - Enforces two strictly separated client classes (RFC5-3):
 *     (1) Machine/MCP clients via constant-time `Authorization: Bearer <token>` (RFC5-5)
 *     (2) Browser sessions via `HttpOnly; SameSite=Strict` cookie minted via owner-attended bootstrap,
 *         with declared max lifetime, immediate revocation, and per-session CSRF token on mutations (RFC5-4)
 * - Unauthenticated surface is closed to static bootstrap shell (zero tokens/data), `/api/liveness`, and `/api/auth/session`
 * - Enforces SEC-2 single egress choke point, SEC-4 unowned-repo consent + atomic conflict checks,
 *   SEC-5 fail-closed screening at ingest, VIS-4 adoption-gated bar updates, and RFC5-25 digest-only audit records.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyDeclaredNarrowingToProjection,
  applyDeterministicClassifier,
  buildClassifierTabularRows,
  buildDeclaredHistoryScope,
  buildHistoricalLayoutBaseline,
  buildScreenedCommitProvenance,
  buildSecAuditRecord,
  compileProposedWork,
  compileStory,
  composeProposalScenario,
  computeHistoricalDiff,
  constantTimeEquals,
  DEFAULT_MIN_CLASSIFICATION_BAR,
  DETERMINISTIC_CLASSIFIER_GUIDANCE,
  evaluateClassificationCoverage,
  evaluateHistoryRetentionAndSupersededDrawer,
  evaluateSec1RequestBoundary,
  evaluateSec2EgressBoundary,
  evaluateSec4WriteBoundary,
  evaluateVis4CoverageBarUpdate,
  isSecretExcludedPath,
  normalizeMinClassificationBar,
  normalizeRepoPath,
  parseStoryShorthand,
  projectCity,
  projectWithHistoricalBaseline,
  resolveSourceCoordinate,
  safeBoundaryEcho,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
  sha256Hex,
  suggestStarterRulesForGaps,
  validateBrowserSession,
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
const DEFAULT_SESSION_MAX_LIFETIME_MS = 8 * 60 * 60 * 1000;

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

function parseStrictIntParam(raw) {
  if (raw === null) return { present: false, ok: true, value: undefined };
  const s = String(raw).trim();
  if (!/^-?\d+$/u.test(s)) return { present: true, ok: false, value: Number.NaN };
  const n = Number.parseInt(s, 10);
  if (!Number.isSafeInteger(n)) return { present: true, ok: false, value: Number.NaN };
  return { present: true, ok: true, value: n };
}

function isLoopbackRemoteAddress(addr) {
  if (!addr) return false;
  const clean = String(addr).trim().toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === '::ffff:127.0.0.1';
}

function loadDefaultRecordedAdoptions() {
  try {
    const adoptionsPath = resolve(__dirname, '../../.syzygy/governance/decisions/AGENT-ADOPTIONS.md');
    if (!existsSync(adoptionsPath)) return [];
    const text = readFileSync(adoptionsPath, 'utf8');
    const ids = new Set();
    for (const m of text.matchAll(/\|\s*(A-\d+)\s*\|/gu)) {
      ids.add(m[1]);
    }
    return [...ids];
  } catch {
    return [];
  }
}

function isTimelapseV2(tl) {
  return Boolean(tl && (tl.schemaVersion === 'map-timelapse/2.0' || tl.schemaVersion === 'orrery-timelapse/2.0'));
}

/**
 * SEC-5 / RFC5-16 ingest sanitizer for stored story inputs: never retains or broadcasts
 * secret-matched paths, notes, labels, or metadata!
 */
function sanitizeStoryInputForStorage(rawInput, rendered) {
  return {
    id: rendered.id,
    title: rendered.title,
    ...(rendered.summary !== null ? { summary: rendered.summary } : {}),
    author: rendered.provenance.author,
    ...(rendered.provenance.model !== null ? { model: rendered.provenance.model } : {}),
    ...(rawInput.baseRevision && screenTextFailClosed(rawInput.baseRevision).ok
      ? { baseRevision: rawInput.baseRevision.trim() }
      : {}),
    steps: rendered.steps.map((s) => ({
      id: s.stepId,
      ...(s.parentStepId !== null ? { parent: s.parentStepId } : {}),
      ref: s.rawRef,
      ...(s.symbol !== null ? { symbol: s.symbol } : {}),
      label: s.label,
      ...(s.note !== null ? { note: s.note } : {}),
    })),
    ...(Array.isArray(rawInput.edges)
      ? {
          edges: rawInput.edges.filter(
            (e) => e && typeof e.from === 'string' && typeof e.to === 'string' && screenTextFailClosed(e.from).ok && screenTextFailClosed(e.to).ok,
          ),
        }
      : {}),
  };
}

/**
 * SEC-5 / RFC5-16 ingest sanitizer for stored proposal inputs: drops secret-excluded items
 * prior to storage so raw secrets & sub-threshold item counts NEVER enter memory, HTTP, SSE, or MCP!
 */
function sanitizeProposalInputForStorage(rawInput, rendered, boundSnap) {
  const safeItems = [];
  for (const it of rawInput.items) {
    if (it.kind === 'modify-file' || it.kind === 'new-file') {
      const norm = normalizeRepoPath(it.path || '');
      if (!norm || isSecretExcludedPath(norm, boundSnap) || !screenTextFailClosed(norm).ok) continue;
      safeItems.push({
        ...(it.id && screenTextFailClosed(it.id).ok ? { id: it.id } : {}),
        kind: it.kind,
        path: norm,
        ...(it.capabilityId && !isSecretExcludedPath(it.capabilityId, boundSnap) && screenTextFailClosed(it.capabilityId).ok
          ? { capabilityId: it.capabilityId }
          : {}),
        ...(it.label && screenTextFailClosed(it.label).ok ? { label: it.label } : {}),
        ...(it.nearPath && !isSecretExcludedPath(it.nearPath, boundSnap) && screenTextFailClosed(it.nearPath).ok
          ? { nearPath: it.nearPath }
          : {}),
        workState: it.statusTag ?? it.workState ?? rendered.workState,
        ...(it.estimatedLines !== undefined ? { estimatedLines: it.estimatedLines } : {}),
        ...(it.estimatedDeltaLines !== undefined ? { estimatedDeltaLines: it.estimatedDeltaLines } : {}),
        ...(it.language && screenTextFailClosed(it.language).ok ? { language: it.language } : {}),
        ...(it.confidence ? { confidence: it.confidence } : {}),
        ...(it.rationale
          ? { rationale: screenTextFailClosed(it.rationale).ok ? it.rationale : SEC5_WITHHELD_PLACEHOLDER }
          : {}),
        ...(Array.isArray(it.estimatedImports)
          ? {
              estimatedImports: it.estimatedImports.filter((imp) => {
                const n = normalizeRepoPath(imp);
                return Boolean(n && !isSecretExcludedPath(n, boundSnap) && screenTextFailClosed(n).ok);
              }),
            }
          : {}),
      });
    } else {
      const rawP = it.path?.trim();
      if (rawP) {
        const np = normalizeRepoPath(rawP);
        if (!np || isSecretExcludedPath(np, boundSnap) || !screenTextFailClosed(rawP).ok) continue;
      }
      if (it.capabilityId && (isSecretExcludedPath(it.capabilityId, boundSnap) || !screenTextFailClosed(it.capabilityId).ok)) continue;
      if (it.label && !screenTextFailClosed(it.label).ok) continue;
      safeItems.push({
        ...(it.id && screenTextFailClosed(it.id).ok ? { id: it.id } : {}),
        kind: 'new-capability',
        ...(rawP ? { path: normalizeRepoPath(rawP) } : {}),
        ...(it.capabilityId ? { capabilityId: it.capabilityId } : {}),
        ...(it.label ? { label: it.label } : {}),
        workState: it.statusTag ?? it.workState ?? rendered.workState,
        ...(it.estimatedFiles !== undefined ? { estimatedFiles: it.estimatedFiles } : {}),
        ...(it.estimatedLines !== undefined ? { estimatedLines: it.estimatedLines } : {}),
        ...(it.language && screenTextFailClosed(it.language).ok ? { language: it.language } : {}),
        ...(it.confidence ? { confidence: it.confidence } : {}),
        ...(it.rationale
          ? { rationale: screenTextFailClosed(it.rationale).ok ? it.rationale : SEC5_WITHHELD_PLACEHOLDER }
          : {}),
      });
    }
  }
  return {
    id: rendered.id,
    title: rendered.title,
    ...(rendered.summary !== null ? { summary: rendered.summary } : {}),
    workState: rendered.workState,
    ...(rendered.exclusivityGroup !== null ? { exclusivityGroup: rendered.exclusivityGroup } : {}),
    author: rendered.provenance.author,
    ...(rendered.provenance.model !== null ? { model: rendered.provenance.model } : {}),
    baseRevision: rendered.provenance.baseRevision,
    items: safeItems,
  };
}

function screenSnapshotAtIngest(candSnap) {
  const safeFiles = (candSnap.files || []).filter(
    (f) => f && typeof f.path === 'string' && !isSecretExcludedPath(f.path, candSnap) && screenTextFailClosed(f.path).ok,
  );
  return {
    ...candSnap,
    projectName: safeBoundaryEcho(String(candSnap.projectName || candSnap.projectId || 'project')),
    files: safeFiles,
  };
}

export function createOrreryStudyServer(options = {}) {
  const bindHost = (options.bindHost ?? process.env.ORRERY_BIND_HOST ?? '127.0.0.1').trim();
  const tailnetHost = (options.tailnetHost ?? process.env.ORRERY_TAILNET_HOST ?? '').trim().toLowerCase();
  const machineAuthToken =
    (options.authToken ?? process.env.ORRERY_AUTH_TOKEN ?? '').trim() || randomBytes(24).toString('hex');
  const bootstrapToken =
    (options.bootstrapToken ?? process.env.ORRERY_BOOTSTRAP_TOKEN ?? '').trim() || randomBytes(24).toString('hex');
  const trustedTlsProxy =
    options.trustedTlsProxy === true || process.env.ORRERY_TRUSTED_TLS_PROXY === '1';
  const tailnetOwnerActRef =
    (options.tailnetOwnerActRef ?? process.env.ORRERY_TAILNET_OWNER_ACT_REF ?? '').trim() || null;

  // SEC-1 / RFC5-8 fail-closed: validate network exposure policy unconditionally inside createOrreryStudyServer!
  const exposurePolicy = validateNetworkExposurePolicy({
    bindHost,
    tailnetHost: tailnetHost || null,
    tailnetTlsVerified: Boolean(tailnetHost && (trustedTlsProxy || options.tailnetTlsVerified === true)),
    authenticatedTailnet: Boolean(tailnetHost && (options.authenticatedTailnet === true || Boolean(tailnetOwnerActRef))),
    tailnetOwnerActRef,
    machineAuthToken,
  });
  if (!exposurePolicy.ok) {
    throw new Error(exposurePolicy.reason);
  }

  const snapshotPath = options.snapshotPath || resolve(__dirname, 'snapshots/ontological.json');
  const timelapsePath = options.timelapsePath || resolve(__dirname, 'snapshots/ontological-timelapse.json');
  const classifierPath = options.classifierPath || resolve(__dirname, 'classifiers/ontological.classifier.json');
  const targetRepo = options.targetRepo || process.env.ORRERY_TARGET_REPO || '/home/orca/orca/projects/ontological/ontological';
  const distDir = options.distDir || resolve(__dirname, 'dist');
  const rawBase = (options.basePath ?? process.env.ORRERY_BASE_PATH ?? '').trim().replace(/\/+$/u, '');
  const basePath = rawBase && rawBase !== '/' ? (rawBase.startsWith('/') ? rawBase : `/${rawBase}`) : '';
  const sessionMaxLifetimeMs =
    typeof options.sessionMaxLifetimeMs === 'number' && options.sessionMaxLifetimeMs > 0
      ? options.sessionMaxLifetimeMs
      : DEFAULT_SESSION_MAX_LIFETIME_MS;

  const declaredProviders = Array.isArray(options.declaredProviders) ? [...options.declaredProviders] : [];
  const recordedAdoptionRefs = Array.isArray(options.recordedAdoptionRefs)
    ? [...options.recordedAdoptionRefs]
    : loadDefaultRecordedAdoptions();
  const recordedOwnerConsents = Array.isArray(options.recordedOwnerConsents) ? [...options.recordedOwnerConsents] : [];

  // Out-of-tree RFC5-25 audit record sink (never inside `.syzygy/**`).
  const auditLog = [];
  const recordAudit = (entry) => {
    auditLog.push(entry);
    if (auditLog.length > 2000) auditLog.shift();
    if (typeof options.onAuditRecord === 'function') {
      try {
        options.onAuditRecord(entry);
      } catch {
        // Ignore observer errors so audit failure never drops enforcement.
      }
    }
  };

  // RFC5-4 browser session store (HttpOnly; SameSite=Strict cookies with max lifetime & immediate revocation).
  const sessions = new Map();
  const mintBrowserSession = (ownerAttendedRef, isSecure) => {
    const now = Date.now();
    const sessionId = randomBytes(24).toString('hex');
    const csrfToken = randomBytes(24).toString('hex');
    const record = {
      sessionId,
      csrfToken,
      issuedAtMs: now,
      expiresAtMs: now + sessionMaxLifetimeMs,
      revoked: false,
      ownerAttendedRef,
    };
    sessions.set(sessionId, record);
    recordAudit(
      buildSecAuditRecord({
        eventClass: 'session-mint',
        outcome: 'allowed',
        code: 'rfc5-4-session-minted',
        actor: ownerAttendedRef,
        payloadDigest: sha256Hex(sessionId),
      }),
    );
    const cookieParts = [
      `orrery_session=${sessionId}`,
      'HttpOnly',
      'SameSite=Strict',
      'Path=/',
      `Max-Age=${Math.floor(sessionMaxLifetimeMs / 1000)}`,
    ];
    if (isSecure) cookieParts.push('Secure');
    return { record, setCookie: cookieParts.join('; ') };
  };

  let rawSnapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const rawTimelapse = existsSync(timelapsePath) ? JSON.parse(readFileSync(timelapsePath, 'utf8')) : null;
  const defaultClassifierSpec = existsSync(classifierPath) ? JSON.parse(readFileSync(classifierPath, 'utf8')) : null;
  const ownedRepositories = Array.isArray(options.ownedRepositories)
    ? [...options.ownedRepositories]
    : [rawSnapshot.projectId];
  const persistedArtifacts = new Map();

  // Keep explicit injected historical snapshots separate from classifier-reconstructed timelapse cache!
  const injectedHistoricalByRev = new Map();
  if (Array.isArray(options.historicalSnapshots)) {
    for (const hs of options.historicalSnapshots) {
      if (hs?.evaluation?.snapshotRevision) {
        injectedHistoricalByRev.set(hs.evaluation.snapshotRevision, hs);
      }
    }
  }
  const reconstructedTimelapseCache = new Map();

  let minClassificationBar = normalizeMinClassificationBar(
    options.minClassificationBar ??
      (process.env.ORRERY_MIN_CLASSIFICATION_BAR ? Number(process.env.ORRERY_MIN_CLASSIFICATION_BAR) : DEFAULT_MIN_CLASSIFICATION_BAR),
  );
  let activeClassifierSpec = defaultClassifierSpec;
  let snapshot = rawSnapshot;
  let timelapse = rawTimelapse;
  let classificationCoverage = evaluateClassificationCoverage(rawSnapshot, minClassificationBar);
  let classifierWarnings = [];

  function rebuildClassifiedState() {
    reconstructedTimelapseCache.clear();
    if (activeClassifierSpec) {
      const applied = applyDeterministicClassifier(rawSnapshot, activeClassifierSpec, {
        minBar: minClassificationBar,
        enforceBar: false,
      });
      snapshot = applied.snapshot;
      classificationCoverage = applied.coverage;
      classifierWarnings = [...applied.warnings];
      if (rawTimelapse) {
        timelapse = isTimelapseV2(rawTimelapse)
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
  const annotationsByRef = new Map();

  const presetIds = new Set(ONTOLOGICAL_PRESET_STORIES.map((s) => s.id));
  // Each entry stores `{ input, boundRevision, boundAsOfInstant }` so historical stories NEVER silently rebind to HEAD!
  const storiesById = new Map();
  for (const preset of ONTOLOGICAL_PRESET_STORIES) {
    storiesById.set(preset.id, { input: preset, boundRevision: null, boundAsOfInstant: null });
  }
  const presetProposalIds = new Set(ONTOLOGICAL_PRESET_PROPOSALS.map((p) => p.id));
  const proposalsById = new Map();
  for (const preset of ONTOLOGICAL_PRESET_PROPOSALS) {
    proposalsById.set(preset.id, { input: preset, boundRevision: null, boundAsOfInstant: null, storageScope: 'session-local' });
  }
  let activeStoryId = null;
  let activeProposalId = null;
  let activeView = { viewId: 'home-capability', lensId: 'architecture', includeDocs: true, includeTests: false, includeVaults: true };
  const sseClients = new Set();

  function reconstructTimelapseRev(targetRev) {
    if (!timelapse || !Array.isArray(timelapse.frames)) return null;
    const rev = targetRev.trim();
    if (!isTimelapseV2(timelapse)) {
      const f = timelapse.frames.find(
        (fr) => fr.snapshot?.evaluation?.snapshotRevision === rev || fr.sha === rev || fr.shortSha === rev,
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
      schemaVersion: 'map-snapshot/1.0',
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
      // Frame-specific SEC-5 exclusion summary (never copying HEAD's exclusions onto historical snapshots!).
      secretExclusions: {
        sealedZoneCount: typeof fr.sealedSecretCount === 'number' && fr.sealedSecretCount >= 3 ? fr.sealedSecretCount : 0,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: false,
        excludedPathDigests: [],
      },
    };
    return activeClassifierSpec
      ? applyDeterministicClassifier(baseSnap, activeClassifierSpec, { minBar: minClassificationBar, enforceBar: false }).snapshot
      : baseSnap;
  }

  /**
   * Snapshot-bound evaluation lookup (REQ-orrery-map-surface-010 S1):
   * resolves strictly to the requested revision/evaluationId (validating `@asOfInstant` when supplied)
   * and NEVER silently falls back to HEAD!
   */
  function resolveSnapshotForRequest(revOrEvalId) {
    const clean = (revOrEvalId || '').trim();
    if (!clean) return snapshot;
    const atIdx = clean.indexOf('@');
    const revOnly = atIdx >= 0 ? clean.slice(0, atIdx).trim() : clean;
    const expectedAsOf = atIdx >= 0 ? clean.slice(atIdx + 1).trim() : null;

    const verifyAsOf = (candidate) => {
      if (!candidate) return null;
      if (expectedAsOf && candidate.evaluation?.asOfInstant !== expectedAsOf) return null;
      return candidate;
    };

    if (
      revOnly === snapshot.evaluation.snapshotRevision ||
      (snapshot.evaluation.snapshotRevision.startsWith(revOnly) && revOnly.length >= 7)
    ) {
      return verifyAsOf(snapshot);
    }
    if (injectedHistoricalByRev.has(revOnly)) {
      return verifyAsOf(injectedHistoricalByRev.get(revOnly));
    }
    if (reconstructedTimelapseCache.has(revOnly)) {
      return verifyAsOf(reconstructedTimelapseCache.get(revOnly));
    }
    const fromTl = reconstructTimelapseRev(revOnly);
    if (fromTl) {
      reconstructedTimelapseCache.set(revOnly, fromTl);
      return verifyAsOf(fromTl);
    }
    return null;
  }

  function resolveEntrySnapshot(entry) {
    if (!entry.boundRevision) return snapshot;
    const key = entry.boundAsOfInstant ? `${entry.boundRevision}@${entry.boundAsOfInstant}` : entry.boundRevision;
    return resolveSnapshotForRequest(key);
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

      // SEC-1 / RFC5-8..10: derive isTlsTerminated strictly from TLS socket or verified loopback reverse proxy
      // (NEVER fail-open default `true`, NEVER trust raw client X-Forwarded-Proto!).
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').trim().toLowerCase();
      const socketEncrypted = Boolean(req.socket && 'encrypted' in req.socket && req.socket.encrypted === true);
      const isTlsTerminated =
        socketEncrypted ||
        (trustedTlsProxy && isLoopbackRemoteAddress(req.socket?.remoteAddress) && forwardedProto === 'https');

      const authenticatedSession = validateBrowserSession(
        typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined,
        sessions,
      );

      // SEC-1 single request admission gate (RFC5-3..5, RFC5-8..10).
      const sec1 = evaluateSec1RequestBoundary({
        method,
        pathname,
        hostHeader: req.headers.host,
        originHeader: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
        secFetchSiteHeader: typeof req.headers['sec-fetch-site'] === 'string' ? req.headers['sec-fetch-site'] : undefined,
        secFetchModeHeader: typeof req.headers['sec-fetch-mode'] === 'string' ? req.headers['sec-fetch-mode'] : undefined,
        authorizationHeader: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
        csrfTokenHeader: typeof req.headers['x-orrery-csrf'] === 'string' ? req.headers['x-orrery-csrf'] : undefined,
        configuredMachineToken: machineAuthToken,
        authenticatedSession,
        tailnetHost,
        isTlsTerminated,
      });
      if (!sec1.ok) {
        recordAudit(
          buildSecAuditRecord({
            eventClass: 'auth-denial',
            outcome: 'denied',
            code: sec1.code,
            actor: 'unauthenticated-caller',
            targetPathDigest: sha256Hex(pathname),
          }),
        );
        sendJson(res, sec1.status, { ok: false, code: sec1.code, error: sec1.reason });
        return;
      }

      // Closed unauthenticated liveness probe (RFC5-5: ZERO portfolio data!).
      if (method === 'GET' && pathname === '/api/liveness') {
        sendJson(res, 200, { ok: true, service: 'syzygy-map-surface' });
        return;
      }

      // RFC5-4 owner-attended browser session bootstrap (`POST /api/auth/session`).
      if (method === 'POST' && pathname === '/api/auth/session') {
        const rawBody = await readBodyBounded(req, 4 * 1024);
        let parsed = {};
        if (rawBody.trim()) {
          try {
            parsed = JSON.parse(rawBody);
          } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid JSON payload.' });
            return;
          }
        }
        const authHdr = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
        const bearerMatch = /^Bearer\s+(\S+)$/iu.exec(authHdr);
        const candidateToken =
          (typeof parsed.bootstrapToken === 'string' ? parsed.bootstrapToken.trim() : '') ||
          (bearerMatch ? bearerMatch[1] : '');
        const validBootstrap =
          candidateToken.length > 0 &&
          (constantTimeEquals(candidateToken, bootstrapToken) || constantTimeEquals(candidateToken, machineAuthToken));
        if (!validBootstrap) {
          recordAudit(
            buildSecAuditRecord({
              eventClass: 'auth-denial',
              outcome: 'denied',
              code: 'rfc5-4-invalid-bootstrap-token',
              actor: 'session-bootstrap-caller',
            }),
          );
          sendJson(res, 401, { ok: false, code: 'sec1-invalid-bootstrap', error: 'Invalid owner session bootstrap credential.' });
          return;
        }
        const minted = mintBrowserSession('owner-attended-bootstrap', Boolean(tailnetHost && isTlsTerminated));
        res.setHeader('Set-Cookie', minted.setCookie);
        sendJson(res, 200, {
          ok: true,
          authenticated: true,
          csrfToken: minted.record.csrfToken,
          expiresAt: new Date(minted.record.expiresAtMs).toISOString(),
        });
        return;
      }

      // Authenticated browser session inspection (`GET /api/auth/session`).
      if (method === 'GET' && pathname === '/api/auth/session') {
        if (authenticatedSession) {
          sendJson(res, 200, {
            ok: true,
            authenticated: true,
            callerClass: 'browser-session',
            csrfToken: authenticatedSession.csrfToken,
            expiresAt: new Date(authenticatedSession.expiresAtMs).toISOString(),
          });
          return;
        }
        sendJson(res, 200, { ok: true, authenticated: true, callerClass: sec1.callerClass });
        return;
      }

      // Immediate owner-initiated session revocation (`DELETE /api/auth/session`, RFC5-4).
      if (method === 'DELETE' && pathname === '/api/auth/session') {
        let revokedCount = 0;
        if (authenticatedSession) {
          sessions.set(authenticatedSession.sessionId, { ...authenticatedSession, revoked: true });
          revokedCount += 1;
        } else {
          // Machine/owner emergency revoke-all when called with machine Bearer credential.
          for (const [sid, rec] of sessions.entries()) {
            if (!rec.revoked) {
              sessions.set(sid, { ...rec, revoked: true });
              revokedCount += 1;
            }
          }
        }
        recordAudit(
          buildSecAuditRecord({
            eventClass: 'session-revoke',
            outcome: 'allowed',
            code: 'rfc5-4-session-revoked',
            actor: sec1.callerClass,
          }),
        );
        res.setHeader('Set-Cookie', 'orrery_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
        sendJson(res, 200, { ok: true, revoked: true, revokedCount });
        return;
      }

      // Static UI shell (ZERO embedded CSRF token, ZERO portfolio data; optional `?bootstrap=` owner launch URL).
      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const bootParam = (url.searchParams.get('bootstrap') || '').trim();
        if (bootParam.length > 0) {
          if (!constantTimeEquals(bootParam, bootstrapToken)) {
            recordAudit(
              buildSecAuditRecord({
                eventClass: 'auth-denial',
                outcome: 'denied',
                code: 'rfc5-4-invalid-launch-bootstrap',
                actor: 'browser-launch-url',
              }),
            );
            sendJson(res, 401, { ok: false, error: 'Invalid owner launch bootstrap token.' });
            return;
          }
          const minted = mintBrowserSession('owner-launch-url', Boolean(tailnetHost && isTlsTerminated));
          res.statusCode = 302;
          res.setHeader('Set-Cookie', minted.setCookie);
          res.setHeader('Location', basePath ? `${basePath}/` : '/');
          res.setHeader('Cache-Control', 'no-store');
          res.end();
          return;
        }
        const htmlPath = resolve(distDir, 'live.html');
        if (!existsSync(htmlPath)) {
          sendJson(res, 503, { error: 'Study UI not built yet. Run: node apps/orrery-study/build-study.mjs' });
          return;
        }
        let html = readFileSync(htmlPath, 'utf8');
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

      // Authenticated routes below (strictly machine Bearer OR established browser session cookie).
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
          exposureMode: exposurePolicy.mode,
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
        const rawCand = parsed?.snapshot ?? parsed;
        if (!rawCand || typeof rawCand !== 'object' || !Array.isArray(rawCand.files) || !Array.isArray(rawCand.capabilities)) {
          sendJson(res, 400, { error: 'Snapshot payload must include files[] and capabilities[].' });
          return;
        }
        // SEC-5 / RFC5-16: screen snapshot files & metadata at ingest before storing!
        const candSnap = screenSnapshotAtIngest(rawCand);
        let effectiveSnap = candSnap;
        let candClassifier = null;
        let candDigest = null;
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
          candDigest = applied.coverage.classifierDigest;
          candWarnings = [...checked.warnings, ...applied.warnings];
        }
        // REQ-orrery-map-surface-011 S2 (RFC9-45): Observing an undeclared or partially mapped
        // repository without submitting a classifier package succeeds cleanly (NEVER 422)!
        rawSnapshot = candSnap;
        activeClassifierSpec = candClassifier;
        snapshot = effectiveSnap;
        if (snapshot.evaluation?.snapshotRevision) {
          injectedHistoricalByRev.set(snapshot.evaluation.snapshotRevision, snapshot);
        }
        classificationCoverage = evaluateClassificationCoverage(
          snapshot,
          minClassificationBar,
          candClassifier ? { id: candClassifier.id, kind: candClassifier.kind, digest: candDigest } : undefined,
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
        // REQ-orrery-map-surface-011 S3 (VIS-4): changing coverage bar requires verified recorded adoptionRef!
        const barCheck = evaluateVis4CoverageBarUpdate({
          currentMinBar: minClassificationBar,
          requestedMinBar: rawVal,
          adoptionRef: typeof parsed?.adoptionRef === 'string' ? parsed.adoptionRef : null,
          recordedAdoptionRefs: recordedAdoptionRefs.length > 0 ? recordedAdoptionRefs : undefined,
        });
        if (!barCheck.ok) {
          recordAudit(
            buildSecAuditRecord({
              eventClass: 'write-denial',
              outcome: 'denied',
              code: barCheck.code,
              actor: sec1.callerClass,
            }),
          );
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
        recordAudit(
          buildSecAuditRecord({
            eventClass: 'write-allow',
            outcome: 'allowed',
            code: 'vis4-coverage-bar-updated',
            actor: sec1.callerClass,
            payloadDigest: sha256Hex(`${barCheck.adoptionRef}:${minClassificationBar}`),
          }),
        );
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
        if (parsed?.mode === 'header-only') {
          activeClassifierSpec = null;
          rebuildClassifiedState();
          broadcastSse('classifier', {
            minClassificationBar,
            classifier: null,
            coverage: classificationCoverage,
            tabularRows: buildClassifierTabularRows(classificationCoverage, null),
            warnings: classifierWarnings,
          });
          sendJson(res, 200, {
            ok: true,
            mode: 'header-only',
            minClassificationBar,
            coverage: classificationCoverage,
            tabularRows: buildClassifierTabularRows(classificationCoverage, null),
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
            tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
            warnings: classifierWarnings,
          });
          sendJson(res, 200, {
            ok: true,
            mode: 'default-rules',
            minClassificationBar,
            classifier: activeClassifierSpec,
            coverage: classificationCoverage,
            tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
            warnings: classifierWarnings,
          });
          return;
        }

        const checked = validateDomainClassifierSpec(parsed);
        if (!checked.ok) {
          sendJson(res, 400, { ok: false, error: checked.error, guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE });
          return;
        }
        // REQ-orrery-map-surface-011 S1/S3: ALWAYS enforce server's adopted `minClassificationBar`!
        // NEVER let a caller lower or overwrite `minClassificationBar` via `POST /api/classifier`!
        const applied = applyDeterministicClassifier(rawSnapshot, checked.spec, {
          minBar: minClassificationBar,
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

        // REQ-orrery-map-surface-011 S3 (SEC-4 / VIS-5): governed classifier packages MUST persist
        // strictly under `.syzygy/map/**` (storageScope forced to 'governed-map'), using canonical normalized path key!
        let persistenceReceipt = null;
        if (parsed?.persist && typeof parsed.persist === 'object') {
          const p = parsed.persist;
          if (p.storageScope !== undefined && p.storageScope !== 'governed-map') {
            sendJson(res, 403, {
              ok: false,
              code: 'vis6-storage-boundary-violation',
              targetUnchanged: true,
              error: 'VIS-5 / RFC9-55 fail-closed: governed classifier packages may only persist under governed-map (.syzygy/map/**).',
            });
            return;
          }
          const targetRepoId = typeof p.targetRepoId === 'string' && p.targetRepoId.trim() ? p.targetRepoId.trim() : snapshot.projectId;
          const targetPath = typeof p.targetPath === 'string' ? p.targetPath : `.syzygy/map/classifiers/${checked.spec.id}.json`;
          const canonicalLookup = normalizeRepoPath(targetPath);
          const lookupKey = canonicalLookup ? `${targetRepoId}:${canonicalLookup}` : null;
          const existing = lookupKey ? (persistedArtifacts.get(lookupKey) ?? null) : null;
          const sec4 = evaluateSec4WriteBoundary({
            targetRepoId,
            targetPath,
            ownedRepositories,
            storageScope: 'governed-map',
            actor: typeof p.actor === 'string' && p.actor.trim() ? p.actor.trim() : (checked.spec.author || 'classifier-submitter'),
            ownerConsentRef: typeof p.ownerConsentRef === 'string' ? p.ownerConsentRef : null,
            recordedOwnerConsents,
            adoptionRef: typeof p.adoptionRef === 'string' ? p.adoptionRef : (checked.spec.adoptionRef ?? null),
            recordedAdoptionRefs: recordedAdoptionRefs.length > 0 ? recordedAdoptionRefs : undefined,
            expectedExistingDigest: typeof p.expectedExistingDigest === 'string' ? p.expectedExistingDigest : null,
            actualExistingDigest: existing ? existing.digest : null,
          });
          recordAudit(sec4.auditRecord);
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
            targetRepoId: safeBoundaryEcho(targetRepoId),
            path: sec4.normalizedPath,
            storageNamespace: sec4.storageNamespace,
            digest: nextDigest,
            attribution: sec4.attribution,
          };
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

      const findTimelapseFrame = (refStr) => {
        if (!timelapse || !Array.isArray(timelapse.frames)) return null;
        const clean = String(refStr || '').trim();
        if (!clean) return null;
        if (/^\d+$/u.test(clean)) {
          const num = Number.parseInt(clean, 10);
          return timelapse.frames.find((fr) => fr.commitNumber === num) ?? null;
        }
        return timelapse.frames.find((fr) => fr.sha === clean || fr.shortSha === clean || fr.sha?.startsWith(clean)) ?? null;
      };

      if (method === 'GET' && pathname === '/api/timelapse') {
        if (!timelapse) {
          sendJson(res, 404, { error: 'Timelapse dataset not built. Run: node apps/orrery-study/observe-timelapse.mjs' });
          return;
        }
        const total = Array.isArray(timelapse.frames) ? timelapse.frames.length : 0;
        const fromParsed = parseStrictIntParam(url.searchParams.get('fromCommit'));
        const toParsed = parseStrictIntParam(url.searchParams.get('toCommit'));
        const strideParsed = parseStrictIntParam(url.searchParams.get('stride'));
        if (!fromParsed.ok || !toParsed.ok || !strideParsed.ok) {
          sendJson(res, 400, { ok: false, code: 'invalid-history-scope', error: 'fromCommit, toCommit, and stride must be exact base-10 integers.' });
          return;
        }
        const rawChangedOnly = url.searchParams.get('changedOnly');
        const changedOnly = rawChangedOnly !== null ? parseBoolParam(rawChangedOnly, false) : false;
        const hasScopeParams = fromParsed.present || toParsed.present || strideParsed.present || rawChangedOnly !== null;
        const changedCommitNumbers = changedOnly
          ? timelapse.frames
              .filter((fr) => (fr.upserts?.length || 0) + (fr.removes?.length || 0) > 0 || fr.isLatest)
              .map((fr) => fr.commitNumber)
          : undefined;
        const scopeRes = buildDeclaredHistoryScope(
          total,
          {
            ...(fromParsed.present ? { fromCommit: fromParsed.value } : {}),
            ...(toParsed.present ? { toCommit: toParsed.value } : {}),
            ...(strideParsed.present ? { stride: strideParsed.value } : {}),
            ...(rawChangedOnly !== null ? { changedOnly } : {}),
          },
          changedCommitNumbers,
        );
        if (!scopeRes.ok) {
          sendJson(res, 400, { ok: false, code: scopeRes.code, error: scopeRes.error });
          return;
        }
        // SEC-5 / RFC9-29: screen every frame's author/subject & URL provenance even on default full-range responses!
        if (!hasScopeParams) {
          const screenedFrames = timelapse.frames.map((fr) => {
            const prov = buildScreenedCommitProvenance(fr, {
              repoWebUrl: timelapse.repoWebUrl ?? null,
              headRevision: timelapse.headRevision ?? null,
            });
            return {
              ...fr,
              author: prov.author,
              subject: prov.subject,
            };
          });
          sendJson(res, 200, { ...timelapse, frames: screenedFrames, declaredScope: scopeRes.scope });
          return;
        }
        const selectedSet = new Set(scopeRes.scope.selectedCommitIndices);
        const selectedFrames = timelapse.frames
          .filter((fr) => selectedSet.has(fr.commitNumber))
          .map((fr) => ({
            frameIndex: fr.frameIndex,
            commitNumber: fr.commitNumber,
            sha: fr.sha,
            shortSha: fr.shortSha,
            iso: fr.iso,
            day: fr.day,
            codeFilesCount: fr.codeFilesCount,
            codeLoc: fr.codeLoc,
            specCount: fr.specCount,
            isDayEnd: fr.isDayEnd,
            isLatest: fr.isLatest,
            supersededBy: fr.supersededBy ?? null,
            provenance: buildScreenedCommitProvenance(fr, {
              repoWebUrl: timelapse.repoWebUrl ?? null,
              headRevision: timelapse.headRevision ?? null,
            }),
          }));
        sendJson(res, 200, {
          schemaVersion: timelapse.schemaVersion,
          surfaceName: 'map',
          projectId: timelapse.projectId,
          projectName: timelapse.projectName,
          repoWebUrl: timelapse.repoWebUrl ?? null,
          headRevision: timelapse.headRevision,
          totalCommits: total,
          declaredScope: scopeRes.scope,
          selectedFrames,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/timelapse/diff') {
        if (!timelapse || !Array.isArray(timelapse.frames) || timelapse.frames.length === 0) {
          sendJson(res, 404, { error: 'Timelapse dataset unavailable.' });
          return;
        }
        const refA = url.searchParams.get('a') || '';
        const refB = url.searchParams.get('b') || '';
        const frameA = findTimelapseFrame(refA);
        const frameB = findTimelapseFrame(refB);
        if (!frameA || !frameB) {
          sendJson(res, 404, { error: 'Commit A or B not found in declared timelapse history (refusing silent HEAD fallback).' });
          return;
        }
        const viewId = url.searchParams.get('view') || 'home-capability';
        if (!VALID_VIEWS.has(viewId)) {
          sendJson(res, 400, { error: `Unknown view "${safeBoundaryEcho(viewId)}"` });
          return;
        }
        const lensRaw = url.searchParams.get('lens') || 'architecture';
        const lensId = VALID_LENSES.has(lensRaw) ? lensRaw : 'architecture';
        const includeDocs = parseBoolParam(url.searchParams.get('docs'), true);
        const includeTests = parseBoolParam(url.searchParams.get('tests'), false);
        const includeVaults = parseBoolParam(url.searchParams.get('vaults'), true);

        const snapA = resolveSnapshotForRequest(frameA.shortSha || frameA.sha);
        const snapB = resolveSnapshotForRequest(frameB.shortSha || frameB.sha);
        if (!snapA || !snapB) {
          sendJson(res, 404, { error: 'Historical snapshots for commits A/B could not be reconstructed.' });
          return;
        }
        const projOpts = { viewId, lensId, includeDocs, includeTests, includeVaults };
        const historicalBaseline = buildHistoricalLayoutBaseline([snapA, snapB], projOpts);
        const projA = projectWithHistoricalBaseline(snapA, projOpts, historicalBaseline);
        const projB = projectWithHistoricalBaseline(snapB, projOpts, historicalBaseline);
        const diff = computeHistoricalDiff(projA, projB, {
          baseCommitNumber: frameA.commitNumber,
          targetCommitNumber: frameB.commitNumber,
          supersededBy: frameB.isLatest ? null : (frameB.supersededBy ?? timelapse.headRevision ?? null),
        });
        const provenanceA = buildScreenedCommitProvenance(frameA, {
          repoWebUrl: timelapse.repoWebUrl ?? null,
          headRevision: timelapse.headRevision ?? null,
        });
        const provenanceB = buildScreenedCommitProvenance(frameB, {
          repoWebUrl: timelapse.repoWebUrl ?? null,
          compareBaseSha: frameA.sha,
          headRevision: timelapse.headRevision ?? null,
        });
        const retParsed = parseStrictIntParam(url.searchParams.get('retentionDays'));
        if (!retParsed.ok || (retParsed.present && retParsed.value < 0)) {
          sendJson(res, 400, { ok: false, error: 'retentionDays must be a non-negative integer.' });
          return;
        }
        const retentionDays = retParsed.present ? retParsed.value : 365;
        const drawerAccessA = evaluateHistoryRetentionAndSupersededDrawer({
          evaluationRevision: snapA.evaluation.snapshotRevision,
          evaluationCapturedAt: snapA.evaluation.capturedAt,
          freshness: snapA.evaluation.freshness,
          supersededBy: frameA.isLatest ? null : (frameA.supersededBy ?? timelapse.headRevision ?? null),
          retentionPolicy: {
            retentionWindowDays: retentionDays,
            asOfInstant: snapshot.evaluation.asOfInstant,
            policyRef: 'RFC9-41/default-retention',
          },
        });
        sendJson(res, 200, {
          ok: true,
          viewId,
          lensId,
          historicalBaseline: {
            kind: historicalBaseline.kind,
            rangeStartRevision: historicalBaseline.rangeStartRevision,
            rangeEndRevision: historicalBaseline.rangeEndRevision,
            altersGovernedHomeBaseline: historicalBaseline.altersGovernedHomeBaseline,
            altersSingleSnapshotRecord: historicalBaseline.altersSingleSnapshotRecord,
            altersHomeLayoutVersion: historicalBaseline.altersHomeLayoutVersion,
          },
          diff,
          provenanceA,
          provenanceB,
          drawerAccessA,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/timelapse/provenance') {
        if (!timelapse || !Array.isArray(timelapse.frames)) {
          sendJson(res, 404, { error: 'Timelapse dataset unavailable.' });
          return;
        }
        const revParam = url.searchParams.get('rev') || '';
        const baseRevParam = url.searchParams.get('baseRev') || '';
        const frame = findTimelapseFrame(revParam);
        if (!frame) {
          sendJson(res, 404, { error: 'Requested commit not found in timelapse history.' });
          return;
        }
        const baseFrame = baseRevParam ? findTimelapseFrame(baseRevParam) : null;
        const retParsed = parseStrictIntParam(url.searchParams.get('retentionDays'));
        if (!retParsed.ok || (retParsed.present && retParsed.value < 0)) {
          sendJson(res, 400, { ok: false, error: 'retentionDays must be a non-negative integer.' });
          return;
        }
        const retentionDays = retParsed.present ? retParsed.value : 365;
        const provenance = buildScreenedCommitProvenance(frame, {
          repoWebUrl: timelapse.repoWebUrl ?? null,
          compareBaseSha: baseFrame?.sha ?? null,
          headRevision: timelapse.headRevision ?? null,
        });
        const drawerAccess = evaluateHistoryRetentionAndSupersededDrawer({
          evaluationRevision: frame.shortSha,
          evaluationCapturedAt: frame.iso,
          freshness: frame.isLatest ? 'fresh' : 'superseded',
          supersededBy: frame.isLatest ? null : (frame.supersededBy ?? timelapse.headRevision ?? null),
          retentionPolicy: {
            retentionWindowDays: retentionDays,
            asOfInstant: snapshot.evaluation.asOfInstant,
            policyRef: 'RFC9-41/default-retention',
          },
        });
        sendJson(res, 200, { ok: true, provenance, drawerAccess });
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
        // Pass boundSnap explicitly so newly ingested secretExclusions.excludedPathDigests are always enforced!
        const result = sourceProvider.getExcerpt(rawPath, lineParam, boundSnap.evaluation.snapshotRevision, endLineParam, boundSnap);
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
          sendJson(res, 400, { error: `Unknown viewId "${safeBoundaryEcho(viewId)}". Expected one of: ${[...VALID_VIEWS].join(', ')}` });
          return;
        }
        const lensRaw = url.searchParams.get('lens') || 'architecture';
        const lensId = VALID_LENSES.has(lensRaw) ? lensRaw : 'architecture';
        const includeDocs = parseBoolParam(url.searchParams.get('docs'), true);
        const includeTests = parseBoolParam(url.searchParams.get('tests'), false);
        const includeVaults = parseBoolParam(url.searchParams.get('vaults'), true);
        const revParam = url.searchParams.get('rev') || url.searchParams.get('evaluationId') || undefined;
        const boundSnap = resolveSnapshotForRequest(revParam);
        if (!boundSnap) {
          sendJson(res, 404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD.' });
          return;
        }
        const projection = currentProjection({ viewId, lensId, includeDocs, includeTests, includeVaults }, boundSnap);
        const narrowingKind = url.searchParams.get('narrowingKind');
        if (narrowingKind) {
          const capIdsParam = url.searchParams.get('capabilityIds');
          const resKindsParam = url.searchParams.get('resourceKinds');
          const maxDepthParsed = parseStrictIntParam(url.searchParams.get('maxDepth'));
          const topKParsed = parseStrictIntParam(url.searchParams.get('topK'));
          if (!maxDepthParsed.ok || !topKParsed.ok) {
            sendJson(res, 400, { ok: false, code: 'rfc9-49-invalid-narrowing-params', error: 'maxDepth and topK must be exact base-10 integers.' });
            return;
          }
          const sceneClass = url.searchParams.get('sceneClass') || (projection.isHomeGeography ? 'home-geography' : 'multi-topology-analytical');
          const narrowed = applyDeclaredNarrowingToProjection(projection, {
            sceneClass,
            narrowingKind,
            ...(capIdsParam ? { capabilityIds: capIdsParam.split(',').map((s) => s.trim()).filter(Boolean) } : {}),
            ...(resKindsParam ? { resourceKinds: resKindsParam.split(',').map((s) => s.trim()).filter(Boolean) } : {}),
            ...(maxDepthParsed.present ? { maxDepth: maxDepthParsed.value } : {}),
            ...(topKParsed.present ? { topK: topKParsed.value } : {}),
            deviceImprovised: parseBoolParam(url.searchParams.get('deviceImprovised'), false),
            silentDecimation: parseBoolParam(url.searchParams.get('silentDecimation'), false),
            silentCommitDownsampling: parseBoolParam(url.searchParams.get('silentCommitDownsampling'), false),
            stripEpistemicCarriers: parseBoolParam(url.searchParams.get('stripEpistemicCarriers'), false),
          });
          if (!narrowed.ok) {
            sendJson(res, 400, { ok: false, code: narrowed.code, error: narrowed.reason });
            return;
          }
          sendJson(res, 200, {
            ...narrowed.projection,
            declaredNarrowing: narrowed.envelope,
            remainderAggregate: narrowed.remainderAggregate,
          });
          return;
        }
        sendJson(res, 200, projection);
        return;
      }

      if (method === 'GET' && pathname === '/api/resolve') {
        const ref = url.searchParams.get('ref') || '';
        const viewId = url.searchParams.get('view') || activeView.viewId;
        if (!VALID_VIEWS.has(viewId)) {
          sendJson(res, 400, { error: `Unknown view "${safeBoundaryEcho(viewId)}"` });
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
        const compiled = [];
        for (const entry of storiesById.values()) {
          const boundSnap = resolveEntrySnapshot(entry);
          if (!boundSnap) continue;
          const proj = currentProjection(undefined, boundSnap);
          compiled.push({
            preset: presetIds.has(entry.input.id),
            boundRevision: entry.boundRevision ?? boundSnap.evaluation.snapshotRevision,
            input: entry.input,
            rendered: compileStory(boundSnap, proj, entry.input),
          });
        }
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
        let hasProviderGateTrigger = false;
        let requestedProviderId = null;
        let requestedEndpointUrl = null;
        let requestedRev = url.searchParams.get('rev') || url.searchParams.get('evaluationId') || undefined;

        if (pathname === '/api/stories/shorthand' || contentType.startsWith('text/plain')) {
          if (contentType.includes('application/json')) {
            let parsed;
            try {
              parsed = JSON.parse(rawBody || '{}');
            } catch {
              sendJson(res, 400, { error: 'Invalid JSON payload' });
              return;
            }
            const hasProvKey = Object.prototype.hasOwnProperty.call(parsed, 'providerId');
            requestedProviderId = typeof parsed.providerId === 'string' ? parsed.providerId : null;
            requestedEndpointUrl = typeof parsed.endpointUrl === 'string' ? parsed.endpointUrl : null;
            hasProviderGateTrigger =
              hasProvKey ||
              parsed.requireProvider === true ||
              Boolean(requestedEndpointUrl) ||
              Boolean(typeof parsed.model === 'string' && parsed.model.trim());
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
            const hasProvParam = url.searchParams.has('providerId');
            requestedProviderId = url.searchParams.get('providerId');
            requestedEndpointUrl = url.searchParams.get('endpointUrl');
            const modelParam = url.searchParams.get('model') || undefined;
            hasProviderGateTrigger =
              hasProvParam ||
              url.searchParams.get('requireProvider') === 'true' ||
              Boolean(requestedEndpointUrl) ||
              Boolean(modelParam && modelParam.trim());
            storyInput = parseStoryShorthand(rawBody, {
              title: url.searchParams.get('title') || undefined,
              summary: url.searchParams.get('summary') || undefined,
              author: url.searchParams.get('author') || undefined,
              model: modelParam,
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
          const hasProvKey = Object.prototype.hasOwnProperty.call(parsed, 'providerId');
          requestedProviderId = typeof parsed.providerId === 'string' ? parsed.providerId : null;
          requestedEndpointUrl = typeof parsed.endpointUrl === 'string' ? parsed.endpointUrl : null;
          hasProviderGateTrigger =
            hasProvKey ||
            parsed.requireProvider === true ||
            Boolean(requestedEndpointUrl) ||
            Boolean(typeof parsed.model === 'string' && parsed.model.trim());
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

        // SEC-2 / RFC5-14..15 single egress choke point (UNCONDITIONAL whenever provider/model/endpoint is used!).
        if (hasProviderGateTrigger) {
          const sec2 = evaluateSec2EgressBoundary(
            {
              providerId: requestedProviderId,
              endpointUrl: requestedEndpointUrl,
              purpose: 'story-inference',
              contentClass: 'story-prompt',
              payloadText: rawBody,
              projectId: snapshot.projectId,
              actor: sec1.callerClass,
            },
            declaredProviders,
          );
          recordAudit(sec2.auditRecord);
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
        // SEC-5 / RFC5-16: sanitize before storing or broadcasting!
        const sanitizedInput = sanitizeStoryInputForStorage(storyInput, rendered);
        storiesById.set(rendered.id, {
          input: sanitizedInput,
          boundRevision: requestedRev ? boundSnap.evaluation.snapshotRevision : null,
          boundAsOfInstant: requestedRev ? boundSnap.evaluation.asOfInstant : null,
        });
        activeStoryId = rendered.id;

        broadcastSse('story', {
          activeStoryId,
          input: sanitizedInput,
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
        const entry = storiesById.get(id);
        if (!entry) {
          sendJson(res, 404, { error: `Story "${safeBoundaryEcho(id)}" not found` });
          return;
        }
        const boundSnap = resolveEntrySnapshot(entry);
        if (!boundSnap) {
          sendJson(res, 404, { error: 'Story bound evaluation snapshot is no longer available; refusing fallback to HEAD.' });
          return;
        }
        activeStoryId = id;
        const rendered = compileStory(boundSnap, currentProjection(undefined, boundSnap), entry.input);
        broadcastSse('story', { activeStoryId, input: entry.input, rendered });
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
          sendJson(res, 404, { error: `Story "${safeBoundaryEcho(id)}" not found` });
          return;
        }
        if (!presetIds.has(id)) {
          storiesById.delete(id);
        }
        if (activeStoryId === id) {
          activeStoryId = null;
        }
        broadcastSse('story-cleared', { activeStoryId, deletedId: safeBoundaryEcho(id) });
        sendJson(res, 200, { ok: true, activeStoryId, deletedId: safeBoundaryEcho(id) });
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
        const compiled = [];
        for (const entry of proposalsById.values()) {
          const boundSnap = resolveEntrySnapshot(entry);
          if (!boundSnap) continue;
          const proj = currentProjection(undefined, boundSnap);
          compiled.push({
            preset: presetProposalIds.has(entry.input.id),
            boundRevision: entry.boundRevision ?? boundSnap.evaluation.snapshotRevision,
            storageScope: entry.storageScope,
            input: entry.input,
            rendered: compileProposedWork(boundSnap, proj, entry.input, { storageScope: entry.storageScope }),
          });
        }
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
        // SEC-2 / RFC5-14..15 single egress choke point (UNCONDITIONAL whenever provider/model/endpoint is present!).
        const hasProvKey = parsed && typeof parsed === 'object' && Object.prototype.hasOwnProperty.call(parsed, 'providerId');
        const hasEndpoint = typeof parsed?.endpointUrl === 'string' && parsed.endpointUrl.trim().length > 0;
        const hasModel = typeof parsed?.model === 'string' && parsed.model.trim().length > 0;
        if (hasProvKey || parsed?.requireProvider === true || hasEndpoint || hasModel) {
          const sec2 = evaluateSec2EgressBoundary(
            {
              providerId: typeof parsed.providerId === 'string' ? parsed.providerId : null,
              endpointUrl: hasEndpoint ? parsed.endpointUrl : null,
              purpose: 'speculative-work-estimation',
              contentClass: 'estimate-prompt',
              payloadText: rawBody,
              projectId: snapshot.projectId,
              actor: sec1.callerClass,
            },
            declaredProviders,
          );
          recordAudit(sec2.auditRecord);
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
        const requestedRev = parsed?.evaluationId || parsed?.rev || undefined;
        const boundSnap = resolveSnapshotForRequest(requestedRev);
        if (!boundSnap) {
          sendJson(res, 404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD.' });
          return;
        }
        const storageScope =
          parsed?.persist && typeof parsed.persist === 'object' && parsed.persist.storageScope === 'governed-map'
            ? 'governed-map'
            : 'session-local';
        const proj = currentProjection(undefined, boundSnap);
        const rendered = compileProposedWork(boundSnap, proj, checked.input, { storageScope });

        // VIS-6 / SEC-4 storage boundary enforcement (.syzygy/local/ session vs .syzygy/map/** governed).
        let persistenceReceipt = null;
        if (parsed?.persist && typeof parsed.persist === 'object') {
          const p = parsed.persist;
          const targetRepoId = typeof p.targetRepoId === 'string' && p.targetRepoId.trim() ? p.targetRepoId.trim() : boundSnap.projectId;
          const defaultPath =
            storageScope === 'governed-map'
              ? `.syzygy/map/proposals/${rendered.id.replace(/[^a-z0-9_-]+/giu, '-')}.json`
              : `.syzygy/local/proposals/${rendered.id.replace(/[^a-z0-9_-]+/giu, '-')}.json`;
          const targetPath = typeof p.targetPath === 'string' ? p.targetPath : defaultPath;
          // Canonicalize via normalizeRepoPath BEFORE lookup so `//`, `/./`, `././`, whitespace NEVER bypass overwrite protection!
          const canonicalLookup = normalizeRepoPath(targetPath);
          const lookupKey = canonicalLookup ? `${targetRepoId}:${canonicalLookup}` : null;
          const existing = lookupKey ? (persistedArtifacts.get(lookupKey) ?? null) : null;
          const sec4 = evaluateSec4WriteBoundary({
            targetRepoId,
            targetPath,
            ownedRepositories,
            storageScope,
            actor: typeof p.actor === 'string' && p.actor.trim() ? p.actor.trim() : rendered.provenance.author,
            ownerConsentRef: typeof p.ownerConsentRef === 'string' ? p.ownerConsentRef : null,
            recordedOwnerConsents,
            adoptionRef: typeof p.adoptionRef === 'string' ? p.adoptionRef : null,
            recordedAdoptionRefs: recordedAdoptionRefs.length > 0 ? recordedAdoptionRefs : undefined,
            expectedExistingDigest: typeof p.expectedExistingDigest === 'string' ? p.expectedExistingDigest : null,
            actualExistingDigest: existing ? existing.digest : null,
          });
          recordAudit(sec4.auditRecord);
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
            targetRepoId: safeBoundaryEcho(targetRepoId),
            path: sec4.normalizedPath,
            storageNamespace: sec4.storageNamespace,
            digest: nextDigest,
            attribution: sec4.attribution,
          };
        }

        // SEC-5 / RFC5-16: store ONLY sanitized input + bound evaluation revision!
        const sanitizedInput = sanitizeProposalInputForStorage(checked.input, rendered, boundSnap);
        proposalsById.set(rendered.id, {
          input: sanitizedInput,
          boundRevision: requestedRev ? boundSnap.evaluation.snapshotRevision : null,
          boundAsOfInstant: requestedRev ? boundSnap.evaluation.asOfInstant : null,
          storageScope,
        });
        activeProposalId = rendered.id;
        broadcastSse('proposal', {
          activeProposalId,
          input: sanitizedInput,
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
        const entries = [];
        for (const pid of ids) {
          const entry = proposalsById.get(pid);
          if (!entry) {
            sendJson(res, 404, { error: `Proposal "${safeBoundaryEcho(pid)}" not found.` });
            return;
          }
          const boundSnap = resolveEntrySnapshot(entry);
          if (!boundSnap) {
            sendJson(res, 404, { error: 'Proposal bound snapshot unavailable; refusing fallback to HEAD.' });
            return;
          }
          const rendered = compileProposedWork(boundSnap, currentProjection(undefined, boundSnap), entry.input, {
            storageScope: entry.storageScope,
          });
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
        const entry = proposalsById.get(id);
        if (!entry) {
          sendJson(res, 404, { error: `Proposal "${safeBoundaryEcho(id)}" not found` });
          return;
        }
        const boundSnap = resolveEntrySnapshot(entry);
        if (!boundSnap) {
          sendJson(res, 404, { error: 'Proposal bound evaluation snapshot unavailable; refusing fallback to HEAD.' });
          return;
        }
        activeProposalId = id;
        const rendered = compileProposedWork(boundSnap, currentProjection(undefined, boundSnap), entry.input, {
          storageScope: entry.storageScope,
        });
        broadcastSse('proposal', { activeProposalId, input: entry.input, rendered });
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
          sendJson(res, 404, { error: `Proposal "${safeBoundaryEcho(id)}" not found` });
          return;
        }
        if (!presetProposalIds.has(id)) {
          proposalsById.delete(id);
        }
        if (activeProposalId === id) {
          activeProposalId = null;
        }
        broadcastSse('proposal-cleared', { activeProposalId, deletedId: safeBoundaryEcho(id) });
        sendJson(res, 200, { ok: true, activeProposalId, deletedId: safeBoundaryEcho(id) });
        return;
      }

      if (method === 'POST' && pathname === '/api/view') {
        const rawBody = await readBodyBounded(req, 8 * 1024);
        const parsed = JSON.parse(rawBody || '{}');
        if (parsed.viewId && !VALID_VIEWS.has(parsed.viewId)) {
          sendJson(res, 400, { error: `Unknown viewId "${safeBoundaryEcho(String(parsed.viewId))}"` });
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
        const activeStoryEntry = activeStoryId ? storiesById.get(activeStoryId) : null;
        const activePropEntry = activeProposalId ? proposalsById.get(activeProposalId) : null;
        const activeStorySnap = activeStoryEntry ? resolveEntrySnapshot(activeStoryEntry) : null;
        const activePropSnap = activePropEntry ? resolveEntrySnapshot(activePropEntry) : null;
        res.write(
          `event: state-sync\ndata: ${JSON.stringify({
            activeStoryId,
            activeProposalId,
            activeView,
            stories: [...storiesById.values()].map((e) => e.input),
            proposals: [...proposalsById.values()].map((e) => e.input),
            activeRendered:
              activeStoryEntry && activeStorySnap
                ? compileStory(activeStorySnap, currentProjection(undefined, activeStorySnap), activeStoryEntry.input)
                : null,
            activeProposalRendered:
              activePropEntry && activePropSnap
                ? compileProposedWork(activePropSnap, currentProjection(undefined, activePropSnap), activePropEntry.input, {
                    storageScope: activePropEntry.storageScope,
                  })
                : null,
          })}\n\n`,
        );
        req.on('close', () => {
          sseClients.delete(res);
        });
        return;
      }

      sendJson(res, 404, { error: `Not found: ${method} ${safeBoundaryEcho(pathname)}` });
    } catch (err) {
      const status = err && typeof err.statusCode === 'number' ? err.statusCode : 500;
      const msg = err instanceof Error ? safeBoundaryEcho(err.message) : 'Internal server error';
      sendJson(res, status, { error: msg });
    }
  });

  server.on('close', () => clearInterval(heartbeat));
  server.authToken = machineAuthToken;
  server.bootstrapToken = bootstrapToken;
  server.getAuditLog = () => [...auditLog];
  return server;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number.parseInt(process.env.ORRERY_PORT || '4173', 10);
  const server = createOrreryStudyServer();
  const bindHost = (process.env.ORRERY_BIND_HOST || '127.0.0.1').trim();
  server.listen(port, bindHost, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`Orrery Study server listening on http://${bindHost}:${actualPort} (SEC-1)`);
    console.log(`Owner launch URL: http://${bindHost}:${actualPort}/?bootstrap=${server.bootstrapToken}`);
  });
}
