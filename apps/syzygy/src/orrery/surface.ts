/**
 * Consolidated Orrery Map Surface built on Syzygy's shared `@syzygy/http-host` kernel
 * (proposal.md:16, REQ-orrery-map-surface-010..014, RFC5-2..5, RFC5-8..17, RFC5-25, RFC9-45..57).
 *
 * Serves all Orrery HTTP, SSE, and MCP-backing routes directly through `@syzygy/http-host`'s
 * `createDaemon` using `'browser-session'` admission + closed unauthenticated shell routes
 * (zero parallel raw `http.createServer` daemon, zero CAP1/POC `'human-open'` regressions).
 */
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import type * as http from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  authorizeStateWrite,
  CREDENTIAL_FILE_MODE,
  CREDENTIAL_FILE_NAME,
  createDaemon,
  STATE_DIR_MODE,
  type CredentialClass,
  type DaemonOptions,
  type Route,
  type RouteContext,
  type RouteRequest,
  type RouteResponse,
  type RunningDaemon,
} from '@syzygy/http-host';
import {
  applyDeclaredNarrowingToProjection,
  applyDeterministicClassifier,
  buildClassifierTabularRows,
  buildDeclaredHistoryScope,
  buildHistoricalLayoutBaseline,
  buildSampleOntologicalOtlpTrace,
  buildSampleOntologicalPrDiff,
  buildSampleOntologicalPrLcov,
  buildScreenedCommitProvenance,
  buildSecAuditRecord,
  compileOtlpTrace,
  compilePullRequestDiff,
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
  GIT_HISTORY_FIDELITIES,
  isCommittedOwnerDecisionFilename,
  isDeltaTimelapseDataset,
  isSecretExcludedPath,
  isTailnetCgnatIpv4,
  matchPathGlob,
  normalizeMinClassificationBar,
  normalizeRepoPath,
  parseOwnedRepositoriesMarkdown,
  parseStoryShorthand,
  projectCity,
  projectWithHistoricalBaseline,
  readBoundedResponseText,
  reconstructTimelapseFrameSnapshot,
  RESOURCE_KINDS,
  resolveSourceCoordinate,
  revisionsMatchStrict,
  safeBoundaryEcho,
  sanitizeOtlpPayloadAtIngest,
  sanitizePullRequestInput,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
  sha256Hex,
  suggestStarterRulesForGaps,
  validateBrowserSession,
  validateDomainClassifierSpec,
  validateNetworkExposurePolicy,
  validateProposedWorkInput,
  validateTempoBaseUrl,
  type BrowserSessionRecord,
  type ClassificationCoverageReport,
  type CompiledOtlpTrace,
  type CompiledPullRequestDiff,
  type DeclaredEgressProvider,
  type DomainClassifierSpec,
  type OrrerySnapshot,
  type OwnerWriteConsentRecord,
  type PrCoverageArtifactInput,
  type ProposedWorkInput,
  type PrTargetRevisionStatus,
  type PullRequestInput,
  type ResourceKind,
  type SecAuditRecord,
  type StoryInput,
  type TimelapseCommitMeta,
  type ViewId,
} from '@syzygy/orrery-core';
import { ORRERY_MCP_RESOURCES, ORRERY_MCP_SERVER_INFO, ORRERY_MCP_TOOLS } from './mcp-schema.js';
import { listGitRefsForPr, observeGitPullRequest } from './pr-observer.js';
import { ONTOLOGICAL_PRESET_PROPOSALS, ONTOLOGICAL_PRESET_STORIES } from './presets.js';
import { SourceExcerptProvider } from './source-excerpt.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = resolve(__dirname, '../../../..');
const DEFAULT_STUDY_DIR = resolve(DEFAULT_REPO_ROOT, 'apps/orrery-study');

const VALID_VIEWS = new Set<string>([
  'home-capability',
  'lines-of-code',
  'code-maturity',
  'dependency-cluster',
  'directory-anatomy',
  'component-architecture',
]);
type LensId = 'architecture' | 'verification' | 'maturity';
const VALID_LENSES = new Set<string>(['architecture', 'verification', 'maturity']);
const MAX_BODY_BYTES = 64 * 1024;
const MAX_SNAPSHOT_BODY_BYTES = 4 * 1024 * 1024;
const MAX_PR_TRACE_BODY_BYTES = 8 * 1024 * 1024;
const MAX_TEMPO_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_STORED_TRACES = 32;
const MAX_STORED_PRS = 32;
const MAX_STORED_STORIES = 64;
const MAX_STORED_PROPOSALS = 64;
const MAX_STORED_HISTORICAL = 64;
const MAX_STORED_PERSISTED_ARTIFACTS = 64;
const MAX_ANNOTATION_REFS = 256;
const MAX_ANNOTATIONS_PER_REF = 50;
const MAX_SSE_BUFFERED_BYTES = 512 * 1024;
const MAX_TIMELAPSE_CACHE = 64;
const MAX_SESSIONS = 256;
const MAX_STEPS = 100;
const DEFAULT_SESSION_MAX_LIFETIME_MS = 8 * 60 * 60 * 1000;
const BOOTSTRAP_TOKEN_FILE_NAME = 'browser-bootstrap.token';

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
  'content-security-policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'",
};

function singleHeader(value: string | readonly string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function stripPort(host: string): string {
  const lower = host.trim().toLowerCase();
  if (lower.startsWith('[')) {
    const close = lower.indexOf(']');
    return close > 0 ? lower.slice(0, close + 1) : lower;
  }
  return lower.replace(/:\d+$/u, '');
}

function safeDecodeSegment(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function normalizePathPrefix(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/u, '');
  if (!trimmed || trimmed === '/') return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function isLoopbackRemoteAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  const clean = addr.trim().toLowerCase();
  return clean === '127.0.0.1' || clean === '::1' || clean === '::ffff:127.0.0.1';
}

function parseBoolParam(val: string | null, fallback: boolean): boolean {
  if (val === null) return fallback;
  if (val === '1' || val === 'true') return true;
  if (val === '0' || val === 'false') return false;
  return fallback;
}

function parseStrictIntParam(
  raw: string | null,
): { readonly present: false; readonly ok: true; readonly value: undefined }
  | { readonly present: true; readonly ok: false; readonly value: number }
  | { readonly present: true; readonly ok: true; readonly value: number } {
  if (raw === null) return { present: false, ok: true, value: undefined };
  const s = raw.trim();
  if (!/^-?\d+$/u.test(s)) return { present: true, ok: false, value: Number.NaN };
  const n = Number.parseInt(s, 10);
  if (!Number.isSafeInteger(n)) return { present: true, ok: false, value: Number.NaN };
  return { present: true, ok: true, value: n };
}

function jsonResponse(
  status: number,
  payload: unknown,
  extraHeaders?: Readonly<Record<string, string | readonly string[]>>,
): RouteResponse {
  return {
    status,
    contentType: 'application/json; charset=utf-8',
    headers: extraHeaders ? { ...SECURITY_HEADERS, ...extraHeaders } : SECURITY_HEADERS,
    body: JSON.stringify(payload),
  };
}

function textResponse(
  status: number,
  contentType: string,
  body: string,
  extraHeaders?: Readonly<Record<string, string | readonly string[]>>,
): RouteResponse {
  return {
    status,
    contentType,
    headers: extraHeaders ? { ...SECURITY_HEADERS, ...extraHeaders } : SECURITY_HEADERS,
    body,
  };
}

export function loadRecordedAdoptionsFromDecisions(repoRoot = DEFAULT_REPO_ROOT): readonly string[] {
  try {
    const adoptionsPath = resolve(repoRoot, '.syzygy/governance/decisions/AGENT-ADOPTIONS.md');
    if (!existsSync(adoptionsPath)) return [];
    const text = readFileSync(adoptionsPath, 'utf8');
    const ids = new Set<string>();
    for (const m of text.matchAll(/\|\s*(A-\d+)\s*\|/gu)) {
      if (m[1]) ids.add(m[1]);
    }
    return [...ids];
  } catch {
    return [];
  }
}

export function loadOwnedRepositoriesFromDecisions(repoRoot = DEFAULT_REPO_ROOT): readonly string[] {
  try {
    const ownedPath = resolve(repoRoot, '.syzygy/governance/decisions/OWNED-REPOSITORIES.md');
    if (!existsSync(ownedPath)) return [];
    const text = readFileSync(ownedPath, 'utf8');
    return parseOwnedRepositoriesMarkdown(text);
  } catch {
    return [];
  }
}

export function loadCommittedOwnerDecisionRefsFromDir(decisionsDir: string): readonly string[] {
  try {
    if (!existsSync(decisionsDir)) return [];
    const refs = new Set<string>();
    for (const name of readdirSync(decisionsDir)) {
      if (!isCommittedOwnerDecisionFilename(name)) continue;
      refs.add(name.slice(0, -'.md'.length));
      const text = readFileSync(resolve(decisionsDir, name), 'utf8');
      for (const m of text.matchAll(/^Decision ID:\s*`([^`]+)`/gmu)) {
        if (m[1]) refs.add(m[1].trim());
      }
    }
    return [...refs].sort();
  } catch {
    return [];
  }
}

export function loadCommittedOwnerDecisionRefs(repoRoot = DEFAULT_REPO_ROOT): readonly string[] {
  return loadCommittedOwnerDecisionRefsFromDir(resolve(repoRoot, '.syzygy/governance/decisions'));
}

interface TimelapseFrameLike extends TimelapseCommitMeta {
  readonly frameIndex: number;
  readonly codeFilesCount?: number;
  readonly codeLoc?: number;
  readonly specCount?: number;
  readonly isDayEnd?: boolean;
  readonly isLatest?: boolean;
  readonly supersededBy?: string | null;
  readonly sealedSecretCount?: number | null;
  readonly sealedSecretSuppressed?: boolean;
  readonly capsRemove?: readonly string[];
  readonly capsUpsert?: readonly Record<string, unknown>[];
  readonly removes?: readonly string[];
  readonly upserts?: readonly Record<string, unknown>[];
  readonly snapshot?: OrrerySnapshot;
}

interface TimelapseDatasetLike {
  readonly schemaVersion: string;
  readonly projectId?: string;
  readonly projectName?: string;
  readonly repoWebUrl?: string | null;
  readonly headRevision?: string | null;
  readonly frames: readonly TimelapseFrameLike[];
  readonly [key: string]: unknown;
}

function sanitizeStoryInputForStorage(
  rawInput: StoryInput,
  rendered: ReturnType<typeof compileStory>,
): StoryInput & { readonly id: string } {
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
            (e) =>
              e &&
              typeof e.from === 'string' &&
              typeof e.to === 'string' &&
              screenTextFailClosed(e.from).ok &&
              screenTextFailClosed(e.to).ok,
          ),
        }
      : {}),
  };
}

function sanitizeProposalInputForStorage(
  rawInput: ProposedWorkInput,
  rendered: ReturnType<typeof compileProposedWork>,
  boundSnap: OrrerySnapshot,
): ProposedWorkInput & { readonly id: string } {
  const safeItems: ProposedWorkInput['items'][number][] = [];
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
        ...(rawP ? { path: normalizeRepoPath(rawP) ?? undefined } : {}),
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

const VALID_RESOURCE_KINDS = new Set<string>(RESOURCE_KINDS);
const VALID_FRESHNESS_STATES = new Set<string>(['fresh', 'stale', 'broken', 'superseded']);
const VALID_HISTORY_FIDELITY = new Set<string>(GIT_HISTORY_FIDELITIES);
const VALID_TEST_LINKAGE = new Set<string>(['inline', 'direct-import', 'stem-paired', 'crate-tested', 'none', 'unknown']);
const VALID_MAPPING_SOURCE = new Set<string>([
  'declared-map',
  'declared-only',
  'deterministic-classifier',
  'header-citation',
  'llm-draft',
  'unmapped',
]);
const HEX_DIGEST_RE = /^[0-9a-f]{16,128}$/iu;
const REDOS_NESTED_QUANTIFIER_RE = /\([^)]*[+*?][^)]*\)\s*(?:[+*]|\{\d+,)/u;

const SECRET_PROBE_PATHS: readonly string[] = [
  '.env',
  '.env.production',
  '.env.local',
  'config/.env',
  'secrets/prod.yaml',
  'id_rsa',
  '.ssh/id_ed25519',
  'certs/server.pem',
  'keys/private.key',
  'credentials.json',
  'secrets.yaml',
];

const SECRET_PREFIX_SEGMENT_RE =
  /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.ssh(?:\/|$)|secrets?(?:\/|\.|$)|credentials?(?:\/|\.|$)|id_(?:rsa|ed25519|ecdsa|dsa)(?:$|\.)|[^/]+\.(?:pem|key|p12|pfx|jks|kdbx)|\.npmrc|\.netrc)/iu;

function ruleMatcherTargetsSecretPath(rule: {
  readonly pathGlob?: string;
  readonly pathPrefix?: string;
  readonly pathRegex?: string;
}): boolean {
  if (rule.pathPrefix !== undefined) {
    const norm = String(rule.pathPrefix).replaceAll('\\', '/').replace(/^\.\//u, '').replace(/^\/+/u, '');
    if (isSecretExcludedPath(norm) || SECRET_PREFIX_SEGMENT_RE.test(norm)) return true;
  }
  if (rule.pathGlob !== undefined) {
    const rawGlob = String(rule.pathGlob);
    const stripped = rawGlob.replaceAll('*', '').replaceAll('?', '');
    if (isSecretExcludedPath(rawGlob) || (stripped.length > 0 && isSecretExcludedPath(stripped))) return true;
    if (SECRET_PROBE_PATHS.some((p) => matchPathGlob(p, rawGlob))) return true;
  }
  if (rule.pathRegex !== undefined) {
    const rawRe = String(rule.pathRegex);
    if (rawRe.length > 200 || REDOS_NESTED_QUANTIFIER_RE.test(rawRe)) return true;
    try {
      const re = new RegExp(rawRe, 'u');
      if (SECRET_PROBE_PATHS.some((p) => re.test(p))) return true;
    } catch {
      return true;
    }
  }
  return false;
}

function containsUnscreenedString(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || value === undefined) return false;
  if (typeof value === 'string') return !screenTextFailClosed(value).ok;
  if (Array.isArray(value)) return value.some((item) => containsUnscreenedString(item, depth + 1));
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!screenTextFailClosed(k).ok || containsUnscreenedString(v, depth + 1)) return true;
    }
  }
  return false;
}

function sanitizeRepoWebUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const normalized = parsed.toString().replace(/\/+$/u, '');
    return screenTextFailClosed(normalized).ok ? normalized : null;
  } catch {
    return null;
  }
}

function screenDeclaredBy(raw: unknown, snapCtx?: OrrerySnapshot): string {
  const s = String(raw ?? '');
  if (isSecretExcludedPath(s, snapCtx)) return SEC5_WITHHELD_PLACEHOLDER;
  return safeBoundaryEcho(s);
}

function isConfinedPath(candidate: string, rootDir: string): boolean {
  try {
    const realRoot = realpathSync(resolve(rootDir));
    const realCand = realpathSync(resolve(candidate));
    const rel = relative(realRoot, realCand);
    return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
  } catch {
    return false;
  }
}

/**
 * Validates and SEC-5-screens caller-supplied `spanMapRules` BEFORE compilation or storage (`agy R3-1`, `Codex M3`).
 * Rejects/drops empty strings, malformed shapes, and any rule matching secret paths or secret content fail-closed.
 */
function sanitizeSpanMapRules(
  rawRules: unknown,
  boundSnap: OrrerySnapshot,
): readonly { readonly match: string; readonly path: string; readonly line?: number }[] | undefined {
  if (!Array.isArray(rawRules)) return undefined;
  const clean: { readonly match: string; readonly path: string; readonly line?: number }[] = [];
  for (const item of rawRules.slice(0, 128)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawMatch = typeof rec['match'] === 'string' ? rec['match'].trim() : '';
    const rawPath = typeof rec['path'] === 'string' ? rec['path'].trim() : '';
    if (!rawMatch || !rawPath) continue;
    if (isSecretExcludedPath(rawPath, boundSnap)) continue;
    if (!screenTextFailClosed(rawMatch).ok || !screenTextFailClosed(rawPath).ok) continue;
    const lineNum =
      typeof rec['line'] === 'number' && Number.isInteger(rec['line']) && rec['line'] > 0
        ? rec['line']
        : undefined;
    clean.push(lineNum !== undefined ? { match: rawMatch, path: rawPath, line: lineNum } : { match: rawMatch, path: rawPath });
  }
  return clean.length > 0 ? clean : undefined;
}

export function screenSnapshotAtIngest(candSnap: OrrerySnapshot): OrrerySnapshot {
  const rawSe = candSnap.secretExclusions;
  const minThreshold =
    typeof rawSe?.minimumAggregationThreshold === 'number' &&
    Number.isFinite(rawSe.minimumAggregationThreshold) &&
    rawSe.minimumAggregationThreshold >= 3
      ? Math.floor(rawSe.minimumAggregationThreshold)
      : 3;
  const rawSealedCount =
    typeof rawSe?.sealedZoneCount === 'number' && Number.isFinite(rawSe.sealedZoneCount) && rawSe.sealedZoneCount >= 0
      ? Math.floor(rawSe.sealedZoneCount)
      : 0;
  const suppressedBelowThreshold =
    Boolean(rawSe?.suppressedBelowThreshold) || (rawSealedCount > 0 && rawSealedCount < minThreshold);
  const safeSecretExclusions: OrrerySnapshot['secretExclusions'] = {
    sealedZoneCount: rawSealedCount >= minThreshold ? rawSealedCount : 0,
    minimumAggregationThreshold: minThreshold,
    suppressedBelowThreshold,
    ...(typeof rawSe?.excludedPathSalt === 'string'
      ? { excludedPathSalt: safeBoundaryEcho(rawSe.excludedPathSalt) }
      : {}),
    excludedPathDigests: Array.isArray(rawSe?.excludedPathDigests)
      ? rawSe.excludedPathDigests.filter(
          (d): d is string => typeof d === 'string' && HEX_DIGEST_RE.test(d) && screenTextFailClosed(d).ok,
        )
      : [],
  };
  const snapWithSafeExclusions: OrrerySnapshot = {
    schemaVersion: candSnap.schemaVersion === 'orrery-snapshot/1.0' ? 'orrery-snapshot/1.0' : 'map-snapshot/1.0',
    projectId: safeBoundaryEcho(String(candSnap.projectId || 'project')),
    projectName: safeBoundaryEcho(String(candSnap.projectName || candSnap.projectId || 'project')),
    selfObservation: Boolean(candSnap.selfObservation),
    evaluation: {
      snapshotRevision: safeBoundaryEcho(String(candSnap.evaluation?.snapshotRevision ?? '')),
      ...(typeof candSnap.evaluation?.snapshotFullSha === 'string' &&
      /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/iu.test(candSnap.evaluation.snapshotFullSha.trim())
        ? { snapshotFullSha: candSnap.evaluation.snapshotFullSha.trim().toLowerCase() }
        : {}),
      capturedAt: safeBoundaryEcho(String(candSnap.evaluation?.capturedAt ?? '')),
      asOfInstant: safeBoundaryEcho(String(candSnap.evaluation?.asOfInstant ?? '')),
      sourceLabel: safeBoundaryEcho(String(candSnap.evaluation?.sourceLabel ?? '')),
      freshness: (VALID_FRESHNESS_STATES.has(String(candSnap.evaluation?.freshness))
        ? candSnap.evaluation.freshness
        : 'stale') as OrrerySnapshot['evaluation']['freshness'],
      ...(candSnap.evaluation?.gitHistoryFidelity !== undefined &&
      VALID_HISTORY_FIDELITY.has(String(candSnap.evaluation.gitHistoryFidelity))
        ? { gitHistoryFidelity: candSnap.evaluation.gitHistoryFidelity }
        : {}),
    },
    capabilities: [],
    files: [],
    secretExclusions: safeSecretExclusions,
  };

  const safeFiles: OrrerySnapshot['files'][number][] = (candSnap.files || [])
    .filter(
      (f) =>
        f &&
        typeof f.path === 'string' &&
        !isSecretExcludedPath(f.path, snapWithSafeExclusions) &&
        screenTextFailClosed(f.path).ok,
    )
    .map((f) => ({
      id: safeBoundaryEcho(String(f.id ?? f.path)),
      path: f.path,
      resourceKind: (VALID_RESOURCE_KINDS.has(String(f.resourceKind))
        ? f.resourceKind
        : 'code') as OrrerySnapshot['files'][number]['resourceKind'],
      language: safeBoundaryEcho(String(f.language ?? 'unknown')),
      lineCount: typeof f.lineCount === 'number' && Number.isFinite(f.lineCount) ? f.lineCount : null,
      sizeBytes: typeof f.sizeBytes === 'number' && Number.isFinite(f.sizeBytes) ? f.sizeBytes : null,
      commitCount: typeof f.commitCount === 'number' && Number.isFinite(f.commitCount) ? f.commitCount : null,
      lastCommitDaysAgo:
        typeof f.lastCommitDaysAgo === 'number' && Number.isFinite(f.lastCommitDaysAgo) ? f.lastCommitDaysAgo : null,
      hasPairedTest: typeof f.hasPairedTest === 'boolean' ? f.hasPairedTest : null,
      testFileCount: typeof f.testFileCount === 'number' && Number.isFinite(f.testFileCount) ? f.testFileCount : null,
      ...(f.testLinkage !== undefined && VALID_TEST_LINKAGE.has(String(f.testLinkage))
        ? { testLinkage: f.testLinkage }
        : {}),
      imports: Array.isArray(f.imports)
        ? f.imports.filter(
            (imp) =>
              typeof imp === 'string' &&
              !isSecretExcludedPath(imp, snapWithSafeExclusions) &&
              screenTextFailClosed(imp).ok,
          )
        : [],
      ...(Array.isArray(f.structurallyRelatedTo)
        ? {
            structurallyRelatedTo: f.structurallyRelatedTo.filter(
              (rel) =>
                typeof rel === 'string' &&
                !isSecretExcludedPath(rel, snapWithSafeExclusions) &&
                screenTextFailClosed(rel).ok,
            ),
          }
        : {}),
      ...(Array.isArray(f.executionDependsOn)
        ? { executionDependsOn: f.executionDependsOn.map((dep) => safeBoundaryEcho(String(dep))) }
        : {}),
      capabilityIds: Array.isArray(f.capabilityIds) ? f.capabilityIds.map((cid) => safeBoundaryEcho(String(cid))) : [],
      ...(f.componentBlockId !== undefined ? { componentBlockId: safeBoundaryEcho(String(f.componentBlockId)) } : {}),
      ...(f.repositoryId !== undefined ? { repositoryId: safeBoundaryEcho(String(f.repositoryId)) } : {}),
      ...(Array.isArray(f.inferredCapabilityHints)
        ? {
            inferredCapabilityHints: f.inferredCapabilityHints.map((hint) => ({
              capabilityId: safeBoundaryEcho(String(hint.capabilityId)),
              provenance: safeBoundaryEcho(String(hint.provenance)),
            })),
          }
        : {}),
      ...(Array.isArray(f.declaredPlacements)
        ? { declaredPlacements: f.declaredPlacements.map((p) => safeBoundaryEcho(String(p))) }
        : {}),
      ...(f.mappingSource !== undefined && VALID_MAPPING_SOURCE.has(String(f.mappingSource))
        ? { mappingSource: f.mappingSource }
        : {}),
      ...(f.matchedClassifierRuleId !== undefined
        ? { matchedClassifierRuleId: safeBoundaryEcho(String(f.matchedClassifierRuleId)) }
        : {}),
      ...(Array.isArray(f.specCitations)
        ? { specCitations: f.specCitations.map((cit) => safeBoundaryEcho(String(cit))) }
        : {}),
      ...(f.parseFailed === true ? { parseFailed: true } : {}),
      ...(f.crateOrGroup !== undefined ? { crateOrGroup: safeBoundaryEcho(String(f.crateOrGroup)) } : {}),
      ...(typeof f.vaultMemberCount === 'number' && Number.isFinite(f.vaultMemberCount)
        ? { vaultMemberCount: f.vaultMemberCount }
        : {}),
      ...(f.vaultCategory !== undefined ? { vaultCategory: safeBoundaryEcho(String(f.vaultCategory)) } : {}),
      ...(f.verificationRecord
        ? {
            verificationRecord: {
              executed: Boolean(f.verificationRecord.executed),
              status:
                f.verificationRecord.status === 'passed' || f.verificationRecord.status === 'failed'
                  ? f.verificationRecord.status
                  : 'unknown',
              evidenceRef: safeBoundaryEcho(String(f.verificationRecord.evidenceRef)),
            },
          }
        : {}),
      ...(Array.isArray(f.challenges)
        ? {
            challenges: f.challenges.map((ch) => ({
              challengeId: safeBoundaryEcho(String(ch.challengeId)),
              lifecycle: ch.lifecycle === 'admitted' ? 'admitted' : 'submitted',
              deterministicBasis: safeBoundaryEcho(String(ch.deterministicBasis)),
            })),
          }
        : {}),
      ...(Array.isArray(f.secondaryUnknownReasons)
        ? {
            secondaryUnknownReasons: f.secondaryUnknownReasons.filter(
              (r) => typeof r === 'string' && screenTextFailClosed(r).ok,
            ),
          }
        : {}),
      ...(f.workState
        ? {
            workState: {
              workId: safeBoundaryEcho(String(f.workState.workId)),
              normalizedWorkState:
                f.workState.normalizedWorkState === 'in-progress' ||
                f.workState.normalizedWorkState === 'merged' ||
                f.workState.normalizedWorkState === 'closed-unmerged'
                  ? f.workState.normalizedWorkState
                  : 'state-undetermined',
              reconciliationChainState: (screenTextFailClosed(String(f.workState.reconciliationChainState)).ok
                ? f.workState.reconciliationChainState
                : 'Unknown(excluded-content)') as NonNullable<
                OrrerySnapshot['files'][number]['workState']
              >['reconciliationChainState'],
            },
          }
        : {}),
    }));

  const safeCapabilities: OrrerySnapshot['capabilities'][number][] = (candSnap.capabilities || []).map((cap) => ({
    id: safeBoundaryEcho(String(cap.id ?? '')),
    name: safeBoundaryEcho(String(cap.name ?? '')),
    ...(cap.description !== undefined ? { description: safeBoundaryEcho(String(cap.description)) } : {}),
    declaredBy: screenDeclaredBy(cap.declaredBy, snapWithSafeExclusions),
    ...(Array.isArray(cap.dependsOn) ? { dependsOn: cap.dependsOn.map((d) => safeBoundaryEcho(String(d))) } : {}),
    ...(typeof cap.unbuilt === 'boolean' ? { unbuilt: cap.unbuilt } : {}),
    ...(cap.adoptionState === 'adopted' || cap.adoptionState === 'unadopted-draft'
      ? { adoptionState: cap.adoptionState }
      : {}),
    ...(cap.adoptionRef !== undefined ? { adoptionRef: safeBoundaryEcho(String(cap.adoptionRef)) } : {}),
    ...(cap.lifecycle === 'active' || cap.lifecycle === 'retired' ? { lifecycle: cap.lifecycle } : {}),
    ...(Array.isArray(cap.succeeds) ? { succeeds: cap.succeeds.map((s) => safeBoundaryEcho(String(s))) } : {}),
    ...(Array.isArray(cap.componentBlocks)
      ? {
          componentBlocks: cap.componentBlocks.map((b) => ({
            id: safeBoundaryEcho(String(b.id)),
            name: safeBoundaryEcho(String(b.name)),
          })),
        }
      : {}),
    ...(cap.mappingCoverageRecord
      ? {
          mappingCoverageRecord: {
            executed: Boolean(cap.mappingCoverageRecord.executed),
            emptyConfirmed: Boolean(cap.mappingCoverageRecord.emptyConfirmed),
            recordRef: safeBoundaryEcho(String(cap.mappingCoverageRecord.recordRef)),
          },
        }
      : {}),
  }));

  const safeRepositories = Array.isArray(candSnap.repositories)
    ? candSnap.repositories.map((repo) => ({
        id: safeBoundaryEcho(String(repo.id)),
        label: safeBoundaryEcho(String(repo.label)),
        availability:
          repo.availability === 'available' || repo.availability === 'unavailable' || repo.availability === 'unconsented'
            ? repo.availability
            : ('unavailable' as const),
        ...(repo.resolutionRoute !== undefined ? { resolutionRoute: safeBoundaryEcho(String(repo.resolutionRoute)) } : {}),
      }))
    : undefined;

  const safeAuthorityBoundaries = candSnap.authorityBoundaries
    ? {
        governanceRoot: safeBoundaryEcho(String(candSnap.authorityBoundaries.governanceRoot)),
        ...(Array.isArray(candSnap.authorityBoundaries.directWriteNamespaces)
          ? {
              directWriteNamespaces: candSnap.authorityBoundaries.directWriteNamespaces.map((ns) =>
                safeBoundaryEcho(String(ns)),
              ),
            }
          : {}),
        adapters: (candSnap.authorityBoundaries.adapters || []).map((ad) => ({
          id: safeBoundaryEcho(String(ad.id)),
          kind: safeBoundaryEcho(String(ad.kind)),
          authorizationState:
            ad.authorizationState === 'authorized' ||
            ad.authorizationState === 'unconsented' ||
            ad.authorizationState === 'revoked'
              ? ad.authorizationState
              : ('unknown' as const),
        })),
        declaredEgressProviders: (candSnap.authorityBoundaries.declaredEgressProviders || []).map((ep) => ({
          id: safeBoundaryEcho(String(ep.id)),
          label: safeBoundaryEcho(String(ep.label)),
          declaredBy: screenDeclaredBy(ep.declaredBy, snapWithSafeExclusions),
        })),
        executionProfiles: (candSnap.authorityBoundaries.executionProfiles || []).map((pr) => ({
          id: safeBoundaryEcho(String(pr.id)),
          mode:
            pr.mode === 'daemon-never-executes' || pr.mode === 'sandboxed-agent' || pr.mode === 'attended-owner'
              ? pr.mode
              : ('daemon-never-executes' as const),
          isolationClass: safeBoundaryEcho(String(pr.isolationClass)),
        })),
      }
    : undefined;

  return {
    ...snapWithSafeExclusions,
    ...(candSnap.surfaceName === 'map' ? { surfaceName: 'map' as const } : {}),
    capabilities: safeCapabilities,
    files: safeFiles,
    ...(safeRepositories !== undefined ? { repositories: safeRepositories } : {}),
    ...(safeAuthorityBoundaries !== undefined ? { authorityBoundaries: safeAuthorityBoundaries } : {}),
  };
}

const KNOWN_CLASSIFIER_SPEC_KEYS = new Set([
  'schemaVersion',
  'id',
  'name',
  'kind',
  'version',
  'adoptionRef',
  'author',
  'sourceFile',
  'minClassificationBar',
  'rules',
]);

const KNOWN_CLASSIFIER_RULE_KEYS = new Set([
  'id',
  'description',
  'pathGlob',
  'pathPrefix',
  'pathRegex',
  'crateOrGroup',
  'language',
  'capabilityIds',
  'placement',
  'overrideExisting',
]);

export function screenClassifierSpecAtIngest(spec: DomainClassifierSpec): {
  readonly spec: DomainClassifierSpec;
  readonly hadSecretRedaction: boolean;
} {
  let hadSecretRedaction = false;
  const screenField = (val: string): string => {
    const res = screenTextFailClosed(val);
    if (!res.ok) {
      hadSecretRedaction = true;
      return SEC5_WITHHELD_PLACEHOLDER;
    }
    return res.text;
  };
  const isCleanMatcher = (val: string | undefined, checkPathExclusion = false): boolean => {
    if (val === undefined) return true;
    const str = String(val);
    if (!screenTextFailClosed(str).ok) return false;
    if (checkPathExclusion && isSecretExcludedPath(str)) return false;
    return true;
  };

  // Detect any secret embedded inside unknown/extra top-level properties (and drop unknown keys via allowlisting).
  for (const [k, v] of Object.entries(spec as unknown as Record<string, unknown>)) {
    if (!KNOWN_CLASSIFIER_SPEC_KEYS.has(k) && (!screenTextFailClosed(k).ok || containsUnscreenedString(v))) {
      hadSecretRedaction = true;
    }
  }

  const screenedRules: DomainClassifierSpec['rules'][number][] = [];
  const rawRules = Array.isArray(spec.rules) ? spec.rules.slice(0, 250) : [];
  for (const rule of rawRules) {
    if (!rule || typeof rule !== 'object') {
      hadSecretRedaction = true;
      continue;
    }
    for (const [k, v] of Object.entries(rule as unknown as Record<string, unknown>)) {
      if (!KNOWN_CLASSIFIER_RULE_KEYS.has(k) && (!screenTextFailClosed(k).ok || containsUnscreenedString(v))) {
        hadSecretRedaction = true;
      }
    }
    const matcherClean =
      isCleanMatcher(rule.pathGlob, true) &&
      isCleanMatcher(rule.pathPrefix, true) &&
      isCleanMatcher(rule.pathRegex, false) &&
      isCleanMatcher(rule.crateOrGroup, false) &&
      isCleanMatcher(rule.language, false) &&
      isCleanMatcher(rule.placement, false) &&
      !ruleMatcherTargetsSecretPath(rule) &&
      Array.isArray(rule.capabilityIds) &&
      rule.capabilityIds.every((cid: unknown) => typeof cid === 'string' && screenTextFailClosed(cid).ok);
    if (!matcherClean) {
      // Fail-closed: drop any rule whose matcher targets a secret-excluded path/glob/regex or carries a secret.
      hadSecretRedaction = true;
      continue;
    }
    screenedRules.push({
      id: screenField(String(rule.id ?? '')),
      ...(rule.description !== undefined ? { description: screenField(String(rule.description)) } : {}),
      ...(rule.pathGlob !== undefined ? { pathGlob: String(rule.pathGlob) } : {}),
      ...(rule.pathPrefix !== undefined ? { pathPrefix: String(rule.pathPrefix) } : {}),
      ...(rule.pathRegex !== undefined ? { pathRegex: String(rule.pathRegex) } : {}),
      ...(rule.crateOrGroup !== undefined ? { crateOrGroup: String(rule.crateOrGroup) } : {}),
      ...(rule.language !== undefined ? { language: String(rule.language) } : {}),
      capabilityIds: rule.capabilityIds.map((cid: unknown) => String(cid)),
      ...(rule.placement !== undefined ? { placement: String(rule.placement) } : {}),
      ...(typeof rule.overrideExisting === 'boolean' ? { overrideExisting: rule.overrideExisting } : {}),
    });
  }

  return {
    hadSecretRedaction,
    spec: {
      schemaVersion: spec.schemaVersion === 'orrery-domain-classifier/1.0' ? 'orrery-domain-classifier/1.0' : 'map-classifier-rules/1.0',
      id: screenField(String(spec.id ?? '')),
      name: screenField(String(spec.name ?? '')),
      kind: 'deterministic-rules',
      ...(spec.version !== undefined ? { version: screenField(String(spec.version)) } : {}),
      ...(spec.adoptionRef !== undefined ? { adoptionRef: screenField(String(spec.adoptionRef)) } : {}),
      ...(spec.author !== undefined ? { author: screenField(String(spec.author)) } : {}),
      ...(spec.sourceFile !== undefined ? { sourceFile: screenField(String(spec.sourceFile)) } : {}),
      ...(typeof spec.minClassificationBar === 'number' && Number.isFinite(spec.minClassificationBar)
        ? { minClassificationBar: spec.minClassificationBar }
        : {}),
      rules: screenedRules,
    },
  };
}

function screenTimelapseUpsertPatch(
  patch: Record<string, unknown>,
  droppedSecretFileIds: Set<string>,
): Record<string, unknown> | null {
  const rawId = typeof patch['id'] === 'string' ? patch['id'] : '';
  const rawPath = typeof patch['path'] === 'string' ? patch['path'] : undefined;
  if (rawPath !== undefined && (isSecretExcludedPath(rawPath) || !screenTextFailClosed(rawPath).ok)) {
    if (rawId) droppedSecretFileIds.add(rawId);
    return null;
  }
  if (!rawId || droppedSecretFileIds.has(rawId) || !screenTextFailClosed(rawId).ok) {
    if (rawId) droppedSecretFileIds.add(rawId);
    return null;
  }
  const safePatch: Record<string, unknown> = { id: rawId };
  if (rawPath !== undefined) safePatch['path'] = rawPath;
  if (patch['resourceKind'] !== undefined && VALID_RESOURCE_KINDS.has(String(patch['resourceKind']))) {
    safePatch['resourceKind'] = patch['resourceKind'];
  }
  if (patch['language'] !== undefined) safePatch['language'] = safeBoundaryEcho(String(patch['language']));
  if (typeof patch['lineCount'] === 'number' || patch['lineCount'] === null) safePatch['lineCount'] = patch['lineCount'];
  if (typeof patch['sizeBytes'] === 'number' || patch['sizeBytes'] === null) safePatch['sizeBytes'] = patch['sizeBytes'];
  if (typeof patch['commitCount'] === 'number' || patch['commitCount'] === null) safePatch['commitCount'] = patch['commitCount'];
  if (typeof patch['lastEpoch'] === 'number') safePatch['lastEpoch'] = patch['lastEpoch'];
  if (typeof patch['lastCommitDaysAgo'] === 'number' || patch['lastCommitDaysAgo'] === null) {
    safePatch['lastCommitDaysAgo'] = patch['lastCommitDaysAgo'];
  }
  if (typeof patch['hasPairedTest'] === 'boolean' || patch['hasPairedTest'] === null) {
    safePatch['hasPairedTest'] = patch['hasPairedTest'];
  }
  if (typeof patch['testFileCount'] === 'number' || patch['testFileCount'] === null) {
    safePatch['testFileCount'] = patch['testFileCount'];
  }
  if (patch['testLinkage'] !== undefined && VALID_TEST_LINKAGE.has(String(patch['testLinkage']))) {
    safePatch['testLinkage'] = patch['testLinkage'];
  }
  if (Array.isArray(patch['imports'])) {
    safePatch['imports'] = patch['imports'].filter(
      (imp) => typeof imp === 'string' && !isSecretExcludedPath(imp) && screenTextFailClosed(imp).ok,
    );
  }
  if (Array.isArray(patch['structurallyRelatedTo'])) {
    safePatch['structurallyRelatedTo'] = patch['structurallyRelatedTo'].filter(
      (rel) => typeof rel === 'string' && !isSecretExcludedPath(rel) && screenTextFailClosed(rel).ok,
    );
  }
  if (Array.isArray(patch['capabilityIds'])) {
    safePatch['capabilityIds'] = patch['capabilityIds'].map((cid) => safeBoundaryEcho(String(cid)));
  }
  if (patch['declaredPlacements'] === null) {
    safePatch['declaredPlacements'] = null;
  } else if (Array.isArray(patch['declaredPlacements'])) {
    safePatch['declaredPlacements'] = patch['declaredPlacements'].map((p) => safeBoundaryEcho(String(p)));
  }
  if (patch['mappingSource'] !== undefined && VALID_MAPPING_SOURCE.has(String(patch['mappingSource']))) {
    safePatch['mappingSource'] = patch['mappingSource'];
  }
  if (patch['specCitations'] === null) {
    safePatch['specCitations'] = null;
  } else if (Array.isArray(patch['specCitations'])) {
    safePatch['specCitations'] = patch['specCitations'].map((cit) => safeBoundaryEcho(String(cit)));
  }
  if (patch['parseFailed'] === true || patch['parseFailed'] === null) {
    safePatch['parseFailed'] = patch['parseFailed'];
  }
  if (patch['crateOrGroup'] !== undefined) safePatch['crateOrGroup'] = safeBoundaryEcho(String(patch['crateOrGroup']));
  if (typeof patch['vaultMemberCount'] === 'number') safePatch['vaultMemberCount'] = patch['vaultMemberCount'];
  if (patch['vaultCategory'] !== undefined) safePatch['vaultCategory'] = safeBoundaryEcho(String(patch['vaultCategory']));
  return safePatch;
}

function screenTimelapseCapUpsert(cap: Record<string, unknown>): Record<string, unknown> {
  const safeCap: Record<string, unknown> = {
    id: safeBoundaryEcho(String(cap['id'] ?? '')),
    name: safeBoundaryEcho(String(cap['name'] ?? '')),
    declaredBy: screenDeclaredBy(cap['declaredBy']),
  };
  if (cap['description'] !== undefined) safeCap['description'] = safeBoundaryEcho(String(cap['description']));
  if (Array.isArray(cap['dependsOn'])) {
    safeCap['dependsOn'] = cap['dependsOn'].map((d) => safeBoundaryEcho(String(d)));
  }
  if (typeof cap['unbuilt'] === 'boolean') safeCap['unbuilt'] = cap['unbuilt'];
  if (cap['adoptionRef'] !== undefined) safeCap['adoptionRef'] = safeBoundaryEcho(String(cap['adoptionRef']));
  if (Array.isArray(cap['succeeds'])) {
    safeCap['succeeds'] = cap['succeeds'].map((s) => safeBoundaryEcho(String(s)));
  }
  return safeCap;
}

export function screenTimelapseAtIngest(tl: TimelapseDatasetLike): TimelapseDatasetLike {
  const droppedSecretFileIds = new Set<string>();
  const safeRepoWebUrl = sanitizeRepoWebUrl(tl.repoWebUrl);
  const safeHeadRevision =
    typeof tl.headRevision === 'string' && tl.headRevision.trim() ? safeBoundaryEcho(tl.headRevision.trim()) : null;

  const safeFrames: TimelapseFrameLike[] = (tl.frames || []).map((frame) => {
    const safeUpserts = Array.isArray(frame.upserts)
      ? frame.upserts
          .map((patch) =>
            patch && typeof patch === 'object' ? screenTimelapseUpsertPatch(patch, droppedSecretFileIds) : null,
          )
          .filter((p): p is Record<string, unknown> => p !== null)
      : undefined;
    const safeRemoves = Array.isArray(frame.removes)
      ? frame.removes
          .filter((rid) => typeof rid === 'string' && !droppedSecretFileIds.has(rid) && screenTextFailClosed(rid).ok)
      : undefined;
    const safeCapsUpsert = Array.isArray(frame.capsUpsert)
      ? frame.capsUpsert
          .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
          .map((c) => screenTimelapseCapUpsert(c))
      : undefined;
    const safeCapsRemove = Array.isArray(frame.capsRemove)
      ? frame.capsRemove.map((cid) => safeBoundaryEcho(String(cid)))
      : undefined;

    const rawFrame = frame as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = {
      frameIndex: typeof frame.frameIndex === 'number' ? frame.frameIndex : 0,
      commitNumber: typeof frame.commitNumber === 'number' ? frame.commitNumber : 0,
      sha: safeBoundaryEcho(String(frame.sha ?? '')),
      shortSha: safeBoundaryEcho(String(frame.shortSha ?? '')),
      iso: safeBoundaryEcho(String(frame.iso ?? '')),
      day: safeBoundaryEcho(String(frame.day ?? '')),
      author: safeBoundaryEcho(String(frame.author ?? '')),
      subject: safeBoundaryEcho(String(frame.subject ?? '')),
    };
    for (const numKey of [
      'epoch',
      'insertions',
      'deletions',
      'filesTouched',
      'codeFilesCount',
      'codeLoc',
      'specCount',
    ]) {
      if (typeof rawFrame[numKey] === 'number' && Number.isFinite(rawFrame[numKey])) {
        out[numKey] = rawFrame[numKey];
      }
    }
    // RFC6-27 / RFC9-29: suppress sub-threshold sealedSecretCount (1..2) so individual secret files are never countable!
    const rawSealedFrame = rawFrame['sealedSecretCount'];
    const hasSealedNum = typeof rawSealedFrame === 'number' && Number.isFinite(rawSealedFrame) && rawSealedFrame >= 0;
    const sealedNum = hasSealedNum ? Math.floor(rawSealedFrame) : null;
    if (sealedNum !== null && sealedNum > 0 && sealedNum < 3) {
      out['sealedSecretCount'] = null;
      out['sealedSecretSuppressed'] = true;
    } else if (sealedNum !== null) {
      out['sealedSecretCount'] = sealedNum;
      if (rawFrame['sealedSecretSuppressed'] === true) out['sealedSecretSuppressed'] = true;
    } else if (rawFrame['sealedSecretSuppressed'] === true) {
      out['sealedSecretCount'] = null;
      out['sealedSecretSuppressed'] = true;
    }
    if (typeof frame.isDayEnd === 'boolean') out['isDayEnd'] = frame.isDayEnd;
    if (typeof frame.isLatest === 'boolean') out['isLatest'] = frame.isLatest;
    if (frame.supersededBy !== undefined) {
      out['supersededBy'] = frame.supersededBy === null ? null : safeBoundaryEcho(String(frame.supersededBy));
    }
    if (Array.isArray(rawFrame['tags'])) {
      const safeTags = rawFrame['tags']
        .map((t) => screenTextFailClosed(String(t)))
        .filter((r) => r.ok)
        .map((r) => r.text);
      if (safeTags.length > 0) out['tags'] = safeTags;
    }
    if (safeCapsRemove !== undefined) out['capsRemove'] = safeCapsRemove;
    if (safeCapsUpsert !== undefined) out['capsUpsert'] = safeCapsUpsert;
    if (safeRemoves !== undefined) out['removes'] = safeRemoves;
    if (safeUpserts !== undefined) out['upserts'] = safeUpserts;
    if (frame.snapshot) out['snapshot'] = screenSnapshotAtIngest(frame.snapshot);
    return out as unknown as TimelapseFrameLike;
  });

  const rawTl = tl as unknown as Record<string, unknown>;
  const safeTop: Record<string, unknown> = {
    schemaVersion:
      tl.schemaVersion === 'map-timelapse/2.0' || tl.schemaVersion === 'orrery-timelapse/2.0'
        ? tl.schemaVersion
        : 'map-timelapse/1.0',
    ...(rawTl['surfaceName'] === 'map' ? { surfaceName: 'map' } : {}),
    ...(tl.projectId !== undefined ? { projectId: safeBoundaryEcho(String(tl.projectId)) } : {}),
    ...(tl.projectName !== undefined ? { projectName: safeBoundaryEcho(String(tl.projectName)) } : {}),
    repoWebUrl: safeRepoWebUrl,
    headRevision: safeHeadRevision,
    ...(typeof rawTl['headFullSha'] === 'string' && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(rawTl['headFullSha'])
      ? { headFullSha: rawTl['headFullSha'] }
      : {}),
    ...(typeof rawTl['gitHistoryFidelity'] === 'string' && VALID_HISTORY_FIDELITY.has(rawTl['gitHistoryFidelity'])
      ? { gitHistoryFidelity: rawTl['gitHistoryFidelity'] }
      : {}),
    ...(rawTl['lineDeltaBasis'] === 'net-file-growth-shrinkage' || rawTl['lineDeltaBasis'] === 'git-diff-lines'
      ? { lineDeltaBasis: rawTl['lineDeltaBasis'] }
      : {}),
    ...(typeof rawTl['observationPolicyVersion'] === 'string' && screenTextFailClosed(rawTl['observationPolicyVersion']).ok
      ? { observationPolicyVersion: rawTl['observationPolicyVersion'] }
      : {}),
    ...(rawTl['hasUnmeasuredVaultSizes'] === true ? { hasUnmeasuredVaultSizes: true } : {}),
    frames: safeFrames,
  };
  for (const numKey of [
    'totalCommits',
    'capturedCommits',
    'dayMilestoneCount',
    'uniqueBlobsParsed',
    'totalDeltaUpserts',
    'totalDeltaRemoves',
    'generatedMs',
  ]) {
    if (typeof rawTl[numKey] === 'number' && Number.isFinite(rawTl[numKey])) {
      safeTop[numKey] = rawTl[numKey];
    }
  }
  // Preserve validated RFC9-49 / RFC9-57 declaredCommitRange narrowing metadata (never silently drop!).
  const rawRange = rawTl['declaredCommitRange'];
  if (rawRange && typeof rawRange === 'object') {
    const r = rawRange as Record<string, unknown>;
    if (
      r['scope'] === 'declared-commit-range' &&
      typeof r['maxCommits'] === 'number' &&
      Number.isInteger(r['maxCommits']) &&
      r['maxCommits'] >= 1 &&
      typeof r['totalAvailableCommits'] === 'number' &&
      Number.isInteger(r['totalAvailableCommits']) &&
      r['totalAvailableCommits'] >= 1 &&
      typeof r['capturedCommits'] === 'number' &&
      Number.isInteger(r['capturedCommits']) &&
      r['capturedCommits'] >= 0 &&
      typeof r['omittedOlderCommits'] === 'number' &&
      Number.isInteger(r['omittedOlderCommits']) &&
      r['omittedOlderCommits'] >= 0
    ) {
      safeTop['declaredCommitRange'] = {
        scope: 'declared-commit-range',
        maxCommits: r['maxCommits'],
        totalAvailableCommits: r['totalAvailableCommits'],
        capturedCommits: r['capturedCommits'],
        omittedOlderCommits: r['omittedOlderCommits'],
      };
    }
  }
  return safeTop as unknown as TimelapseDatasetLike;
}

export interface OrrerySurfaceOptions {
  readonly bindHost?: string;
  /** Explicit local development mode (syzygy-ebpy.9): skips app-level authn ceremony on loopback or Tailscale CGNAT IP (`100.64.0.0/10`) while preserving Host/Origin, SEC-5 secret screening, and SEC-3 zero-exec observation. Defaults strictly false. */
  readonly devNoAuth?: boolean;
  readonly tailnetHost?: string | null;
  readonly tailnetTlsVerified?: boolean;
  readonly authenticatedTailnet?: boolean;
  readonly trustedTlsProxy?: boolean;
  readonly tailnetOwnerActRef?: string | null;
  readonly verifiedTailnetOwnerActRefs?: readonly string[];
  /** Optional explicit host-verified WireGuard Tailscale IPv4 list (defaults to live `detectLocalTailscaleIpv4s()`; D19). */
  readonly verifiedTailscaleIpv4s?: readonly string[];
  /** Optional opaque per-process daemon nonce echoed via X-Orrery-Daemon-Nonce on /api/liveness (zero portfolio data; Codex M5). */
  readonly daemonNonce?: string;
  readonly authToken?: string;
  readonly bootstrapToken?: string;
  /** Optional verifier checking if a candidate token equals the active machine Bearer token (RFC5-2 separation). */
  readonly isMachineToken?: (candidate: string) => boolean;
  readonly governanceRoot?: string;
  readonly snapshotPath?: string;
  readonly timelapsePath?: string;
  readonly classifierPath?: string;
  readonly targetRepo?: string;
  readonly instanceName?: string;
  readonly instanceSlug?: string;
  readonly instanceHostname?: string;
  readonly instanceManifestPath?: string;
  /** Optional startup broken-freshness override (e.g. when editable classifier.json is missing/corrupt on disk while serving committed last-good classifier; `Codex R2-1 M6`). */
  readonly initialBrokenReason?: string;
  readonly distDir?: string;
  /** Tailnet mount prefix (e.g. `/orrery`), applied ONLY when Host matches `tailnetHost` (`tailnet.ts` parity). */
  readonly basePath?: string;
  /** Optional local route prefix when co-mounted inside a shared daemon alongside CAP1 routes (e.g. `/map`). */
  readonly routePrefix?: string;
  readonly sessionMaxLifetimeMs?: number;
  readonly declaredProviders?: readonly DeclaredEgressProvider[];
  readonly recordedAdoptionRefs?: readonly string[];
  readonly recordedOwnerConsents?: readonly OwnerWriteConsentRecord[];
  /** Explicit override for owned repositories; omitted defaults fail-closed to `.syzygy/governance/decisions/OWNED-REPOSITORIES.md`. */
  readonly ownedRepositories?: readonly string[];
  readonly historicalSnapshots?: readonly OrrerySnapshot[];
  readonly minClassificationBar?: number;
  readonly onAuditRecord?: (entry: SecAuditRecord) => void;
}

export interface OrrerySurface {
  /** Closed unauthenticated shell routes (`human-open`, guarded by `preRouteGate`). */
  readonly routes: readonly Route[];
  /** Authenticated Orrery data, mutation, and SSE routes (`browser-session`, admitted by `browserSessionGate`). */
  readonly browserSessionRoutes: readonly Route<'browser-session'>[];
  readonly normalizePath: NonNullable<DaemonOptions['normalizePath']>;
  readonly preRouteGate: NonNullable<DaemonOptions['preRouteGate']>;
  readonly browserSessionGate: NonNullable<DaemonOptions['browserSessionGate']>;
  readonly bootstrapToken: string;
  readonly daemonNonce: string;
  readonly bindHost: string;
  readonly devNoAuth: boolean;
  readonly exposureMode: 'loopback-only' | 'authenticated-tailnet-tls' | 'dev-local-no-auth';
  readonly getAuditLog: () => SecAuditRecord[];
  readonly close: () => void;
  /** Internal binder letting `createConsolidatedOrreryDaemon` attach `@syzygy/http-host`'s provisioned machine token checker. */
  readonly setMachineTokenMatcher: (matcher: (candidate: string) => boolean) => void;
}

/**
 * Enumerates all local Tailscale CGNAT IPv4 addresses (`100.64.0.0/10`) strictly from
 * WireGuard Tailscale tunnel interfaces (`tailscale*` / `utun*`). Non-Tailscale interfaces
 * (e.g. carrier-grade NAT on `eth0`) are ignored fail-closed (D19 / Codex M3).
 */
export function detectLocalTailscaleIpv4s(
  interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces(),
): readonly string[] {
  const candidates: Array<{ name: string; address: string }> = [];
  for (const [name, addrs] of Object.entries(interfaces || {})) {
    if (!/^(?:tailscale|utun)\d*$/iu.test(name)) continue;
    if (!Array.isArray(addrs)) continue;
    for (const addr of addrs) {
      if (!addr || addr.internal) continue;
      if (addr.family !== 'IPv4' && (addr.family as unknown) !== 4) continue;
      if (!isTailnetCgnatIpv4(addr.address)) continue;
      candidates.push({ name, address: addr.address });
    }
  }
  candidates.sort((a, b) => {
    const aTailscale = /^tailscale/iu.test(a.name);
    const bTailscale = /^tailscale/iu.test(b.name);
    if (aTailscale !== bTailscale) return aTailscale ? -1 : 1;
    if (a.name !== b.name) return a.name < b.name ? -1 : 1;
    return a.address < b.address ? -1 : a.address > b.address ? 1 : 0;
  });
  return [...new Set(candidates.map((c) => c.address))];
}

/**
 * Detects the host's primary local Tailscale CGNAT IPv4 address (`100.64.0.0/10`) strictly from
 * Tailscale tunnel interfaces (`tailscale*` / `utun*`). Returns `null` when absent.
 */
export function detectLocalTailscaleIpv4(
  interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces(),
): string | null {
  return detectLocalTailscaleIpv4s(interfaces)[0] ?? null;
}

/**
 * Validates SEC-1 / RFC5-8..10 network exposure policy synchronously without loading
 * snapshot or timelapse files (used both by `createOrrerySurface` and thin CLI facades).
 */
export function validateOrreryExposurePolicy(options: OrrerySurfaceOptions = {}) {
  const governanceRoot = options.governanceRoot ?? DEFAULT_REPO_ROOT;
  const rawDevNoAuthEnv = (process.env['ORRERY_DEV_NO_AUTH'] ?? '').trim().toLowerCase();
  const devNoAuth =
    options.devNoAuth !== undefined
      ? options.devNoAuth === true
      : rawDevNoAuthEnv === '1' || rawDevNoAuthEnv === 'true';
  const rawBindInput = (options.bindHost ?? (process.env['ORRERY_BIND_HOST']?.trim() || undefined) ?? '127.0.0.1').trim();
  const normalizedBind = rawBindInput.toLowerCase() === 'loopback' ? '127.0.0.1' : rawBindInput;
  const verifiedTailscaleIpv4s = Array.isArray(options.verifiedTailscaleIpv4s)
    ? [...options.verifiedTailscaleIpv4s]
    : [...detectLocalTailscaleIpv4s()];
  let bindHost = normalizedBind;
  if (devNoAuth && normalizedBind.toLowerCase() === 'tailnet') {
    const detected = verifiedTailscaleIpv4s[0] ?? null;
    if (!detected) {
      throw new Error(
        'SEC-1 fail-closed: --bind tailnet requested with --dev-no-auth, but no local Tailscale interface (tailscale*/utun* in 100.64.0.0/10) was detected; refusing silent loopback fallback.',
      );
    }
    bindHost = detected;
  }
  const tailnetHost = (options.tailnetHost ?? process.env['ORRERY_TAILNET_HOST'] ?? '').trim().toLowerCase();
  const trustedTlsProxy =
    options.trustedTlsProxy === true || process.env['ORRERY_TRUSTED_TLS_PROXY'] === '1';
  const tailnetOwnerActRef =
    (options.tailnetOwnerActRef ?? process.env['ORRERY_TAILNET_OWNER_ACT_REF'] ?? '').trim() || null;
  const verifiedTailnetOwnerActRefs = Array.isArray(options.verifiedTailnetOwnerActRefs)
    ? [...options.verifiedTailnetOwnerActRefs]
    : loadCommittedOwnerDecisionRefs(governanceRoot);
  const authenticatedTailnet = Boolean(
    tailnetHost && (options.authenticatedTailnet === true || process.env['ORRERY_AUTHENTICATED_TAILNET'] === '1'),
  );
  const tailnetTlsVerified = Boolean(
    tailnetHost && (trustedTlsProxy || options.tailnetTlsVerified === true),
  );
  const effectiveMachineTokenForPolicy =
    options.authToken !== undefined ? options.authToken : (process.env['ORRERY_AUTH_TOKEN'] ?? 'http-host-state-dir-credential');

  const exposurePolicy = validateNetworkExposurePolicy({
    bindHost,
    devNoAuth,
    verifiedTailscaleIpv4s,
    tailnetHost: tailnetHost || null,
    tailnetTlsVerified,
    authenticatedTailnet,
    tailnetOwnerActRef,
    verifiedTailnetOwnerActRefs,
    machineAuthToken: effectiveMachineTokenForPolicy,
  });
  if (!exposurePolicy.ok) {
    throw new Error(exposurePolicy.reason);
  }
  return {
    governanceRoot,
    bindHost: exposurePolicy.bindHost,
    devNoAuth,
    tailnetHost,
    trustedTlsProxy,
    exposurePolicy,
  };
}

export function createOrrerySurface(options: OrrerySurfaceOptions = {}): OrrerySurface {
  const { governanceRoot, bindHost, devNoAuth, tailnetHost, trustedTlsProxy, exposurePolicy } = validateOrreryExposurePolicy(options);

  const bootstrapToken =
    (options.bootstrapToken ?? process.env['ORRERY_BOOTSTRAP_TOKEN'] ?? '').trim() || randomBytes(24).toString('hex');
  const daemonNonce =
    (options.daemonNonce ?? '').trim() || randomBytes(16).toString('hex');
  let machineTokenMatcher: (candidate: string) => boolean =
    options.isMachineToken ??
    ((candidate: string) => {
      const configured = (options.authToken ?? process.env['ORRERY_AUTH_TOKEN'] ?? '').trim();
      return configured.length > 0 && constantTimeEquals(candidate, configured);
    });

  // Only default timelapse/classifier/presets/targetRepo to the Ontological study bundle when no explicit snapshotPath was supplied!
  const configuredSnapshotPath = (options.snapshotPath ?? process.env['ORRERY_SNAPSHOT_PATH'] ?? '').trim();
  const configuredTimelapsePath = (options.timelapsePath ?? process.env['ORRERY_TIMELAPSE_PATH'] ?? '').trim();
  const configuredClassifierPath = (options.classifierPath ?? process.env['ORRERY_CLASSIFIER_PATH'] ?? '').trim();
  const configuredTargetRepo = (options.targetRepo ?? process.env['ORRERY_TARGET_REPO'] ?? '').trim();

  const usingDefaultStudySnapshot = !configuredSnapshotPath;
  let snapshotPath = configuredSnapshotPath || resolve(DEFAULT_STUDY_DIR, 'snapshots/ontological.json');
  let timelapsePath: string | undefined =
    configuredTimelapsePath || (usingDefaultStudySnapshot ? resolve(DEFAULT_STUDY_DIR, 'snapshots/ontological-timelapse.json') : undefined);
  let classifierPath: string | undefined =
    configuredClassifierPath || (usingDefaultStudySnapshot ? resolve(DEFAULT_STUDY_DIR, 'classifiers/ontological.classifier.json') : undefined);
  const initialTargetRepo = configuredTargetRepo || '';
  let activeTargetRepo = initialTargetRepo;
  const distDir = options.distDir || resolve(DEFAULT_STUDY_DIR, 'dist');
  const tailnetBasePath = normalizePathPrefix(options.basePath ?? process.env['ORRERY_BASE_PATH']);
  const routePrefix = normalizePathPrefix(options.routePrefix);
  const sessionMaxLifetimeMs =
    typeof options.sessionMaxLifetimeMs === 'number' && options.sessionMaxLifetimeMs > 0
      ? options.sessionMaxLifetimeMs
      : DEFAULT_SESSION_MAX_LIFETIME_MS;

  const declaredProviders: DeclaredEgressProvider[] = Array.isArray(options.declaredProviders)
    ? [...options.declaredProviders]
    : [];
  const recordedAdoptionRefs: string[] = Array.isArray(options.recordedAdoptionRefs)
    ? [...options.recordedAdoptionRefs]
    : [...loadRecordedAdoptionsFromDecisions(governanceRoot)];
  const recordedOwnerConsents: OwnerWriteConsentRecord[] = Array.isArray(options.recordedOwnerConsents)
    ? [...options.recordedOwnerConsents]
    : [];
  // SEC-4 fail-closed: default strictly from committed OWNED-REPOSITORIES.md (NEVER [rawSnapshot.projectId]!).
  const ownedRepositories: string[] = Array.isArray(options.ownedRepositories)
    ? [...options.ownedRepositories]
    : [...loadOwnedRepositoriesFromDecisions(governanceRoot)];

  const auditLog: SecAuditRecord[] = [];
  const recordAudit = (entry: SecAuditRecord): void => {
    auditLog.push(entry);
    if (auditLog.length > 2000) auditLog.shift();
    if (typeof options.onAuditRecord === 'function') {
      try {
        options.onAuditRecord(entry);
      } catch {
        // Ignore observer errors so audit failure never weakens enforcement.
      }
    }
  };

  // Host-aware mount helpers matching apps/three-surface-poc/src/tailnet.ts:3-33.
  const isTailnetHostRequest = (headers: Readonly<Record<string, string | string[] | undefined>>): boolean => {
    if (!tailnetHost) return false;
    const rawHost = singleHeader(headers['host']);
    if (!rawHost) return false;
    return stripPort(rawHost) === tailnetHost;
  };

  const effectiveBasePathForRequest = (headers: Readonly<Record<string, string | string[] | undefined>>): string => {
    if (isTailnetHostRequest(headers) && tailnetBasePath) {
      return `${tailnetBasePath}${routePrefix}`;
    }
    return routePrefix;
  };

  const cookiePathForRequest = (headers: Readonly<Record<string, string | string[] | undefined>>): string => {
    return effectiveBasePathForRequest(headers) || '/';
  };

  const computeIsTlsTerminated = (request: RouteRequest): boolean => {
    const forwardedProto = (singleHeader(request.headers['x-forwarded-proto']) ?? '').trim().toLowerCase();
    return (
      request.socketEncrypted === true ||
      (trustedTlsProxy && isLoopbackRemoteAddress(request.remoteAddress) && forwardedProto === 'https')
    );
  };

  const isOwnedPath = (pathname: string): boolean => {
    if (!routePrefix) return true;
    return pathname === routePrefix || pathname.startsWith(`${routePrefix}/`);
  };

  const toLogicalPath = (pathname: string): string => {
    if (!routePrefix) return pathname;
    if (pathname === routePrefix) return '/';
    if (pathname.startsWith(`${routePrefix}/`)) return pathname.slice(routePrefix.length) || '/';
    return pathname;
  };

  const routePath = (subPath: string): string => {
    if (!routePrefix) return subPath;
    if (subPath === '/') return `${routePrefix}/`;
    return `${routePrefix}${subPath}`;
  };

  const sessions = new Map<string, BrowserSessionRecord>();
  const sseClients = new Map<http.ServerResponse, string | null>();
  const closeSseStreamsForSession = (sessionId: string): void => {
    for (const [res, boundSid] of sseClients.entries()) {
      if (boundSid === sessionId) {
        sseClients.delete(res);
        try {
          res.end();
        } catch {
          // Ignore already-closed stream
        }
      }
    }
  };
  const mintBrowserSession = (
    ownerAttendedRef: string,
    cookiePath: string,
    isSecure: boolean,
  ): { readonly record: BrowserSessionRecord; readonly setCookie: string } => {
    const now = Date.now();
    // Prune expired or revoked sessions, closing bound SSE streams and bounding map size (`Codex M7`).
    for (const [sid, existing] of sessions.entries()) {
      if (existing.revoked || now >= existing.expiresAtMs) {
        sessions.delete(sid);
        closeSseStreamsForSession(sid);
      }
    }
    while (sessions.size >= MAX_SESSIONS) {
      const oldestSid = sessions.keys().next().value;
      if (oldestSid === undefined) break;
      sessions.delete(oldestSid);
      closeSseStreamsForSession(oldestSid);
    }
    const sessionId = randomBytes(24).toString('hex');
    const csrfToken = randomBytes(24).toString('hex');
    const record: BrowserSessionRecord = {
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
      `Path=${cookiePath}`,
      `Max-Age=${Math.floor(sessionMaxLifetimeMs / 1000)}`,
    ];
    if (isSecure) cookieParts.push('Secure');
    return { record, setCookie: cookieParts.join('; ') };
  };

  let rawSnapshot = screenSnapshotAtIngest(JSON.parse(readFileSync(snapshotPath, 'utf8')) as OrrerySnapshot);
  const initialProjectId = rawSnapshot.projectId;
  const initialRawTimelapse: TimelapseDatasetLike | null =
    timelapsePath && (Boolean(configuredTimelapsePath) || existsSync(timelapsePath))
      ? screenTimelapseAtIngest(JSON.parse(readFileSync(timelapsePath, 'utf8')) as TimelapseDatasetLike)
      : null;
  const initialDefaultClassifierSpec: DomainClassifierSpec | null = (() => {
    if (!classifierPath) return null;
    if (!configuredClassifierPath && !existsSync(classifierPath)) return null;
    const rawDiskSpec = JSON.parse(readFileSync(classifierPath, 'utf8')) as DomainClassifierSpec;
    if (
      !rawDiskSpec ||
      typeof rawDiskSpec !== 'object' ||
      (rawDiskSpec.kind !== undefined && rawDiskSpec.kind !== 'deterministic-rules')
    ) {
      throw new Error('RFC9-55 fail-closed: startup classifier must declare kind "deterministic-rules".');
    }
    return screenClassifierSpecAtIngest(rawDiskSpec).spec;
  })();
  const instanceName =
    (options.instanceName ?? process.env['ORRERY_INSTANCE_NAME'] ?? '').trim() ||
    `orrery-${rawSnapshot.projectId}`;
  const instanceSlug =
    (options.instanceSlug ?? process.env['ORRERY_INSTANCE_SLUG'] ?? '').trim() ||
    rawSnapshot.projectId;
  const instanceHostname =
    (options.instanceHostname ?? process.env['ORRERY_INSTANCE_HOSTNAME'] ?? '').trim() ||
    `${instanceName}.local`;
  const instanceManifestPath = (options.instanceManifestPath ?? process.env['ORRERY_INSTANCE_MANIFEST_PATH'] ?? '').trim() || null;
  let loadedGenerationId: string | null = (() => {
    if (!instanceManifestPath || !existsSync(instanceManifestPath)) return null;
    try {
      const mf = JSON.parse(readFileSync(instanceManifestPath, 'utf8')) as { generationId?: string | null };
      return typeof mf.generationId === 'string' && mf.generationId.trim() ? mf.generationId.trim() : null;
    } catch {
      return null;
    }
  })();

  function applyManifestFreshness(snap: OrrerySnapshot): OrrerySnapshot {
    if (!instanceManifestPath || !existsSync(instanceManifestPath)) return snap;
    try {
      const mf = JSON.parse(readFileSync(instanceManifestPath, 'utf8')) as {
        freshness?: 'fresh' | 'stale' | 'broken' | 'superseded';
        freshnessReason?: string | null;
      };
      if (mf.freshness === 'broken' || mf.freshness === 'stale') {
        return {
          ...snap,
          evaluation: {
            ...snap.evaluation,
            freshness: mf.freshness,
            ...(mf.freshnessReason ? { sourceLabel: safeBoundaryEcho(`${snap.evaluation.sourceLabel} (${mf.freshnessReason})`) } : {}),
          },
        };
      }
    } catch {
      // Fall back to snapshot freshness cleanly
    }
    return snap;
  }

  const initialBaseSourceLabel = rawSnapshot.evaluation.sourceLabel;
  let instanceBaseSourceLabel = initialBaseSourceLabel;
  rawSnapshot = applyManifestFreshness(rawSnapshot);
  if (typeof options.initialBrokenReason === 'string' && options.initialBrokenReason.trim() && rawSnapshot.evaluation.freshness !== 'broken') {
    const safeReason = safeBoundaryEcho(options.initialBrokenReason.trim());
    rawSnapshot = {
      ...rawSnapshot,
      evaluation: {
        ...rawSnapshot.evaluation,
        freshness: 'broken',
        sourceLabel: safeBoundaryEcho(`${initialBaseSourceLabel} (${safeReason})`),
      },
    };
  }
  let rawTimelapse: TimelapseDatasetLike | null = initialRawTimelapse;
  let defaultClassifierSpec: DomainClassifierSpec | null = initialDefaultClassifierSpec;
  let loadedFromInstanceDisk = true;
  // Track latest committed instance context (updated on every committed refresh-notify) so A -> B -> A
  // restores the latest committed history/classifier instead of stale startup state (`Codex R2-1 D3`, `Claude R2-1`)!
  let committedInstanceTimelapse: TimelapseDatasetLike | null = initialRawTimelapse;
  let committedInstanceDefaultClassifier: DomainClassifierSpec | null = initialDefaultClassifierSpec;
  let contextVersion = 1;
  let overlayVersion = 0;
  const bumpOverlayVersion = (): number => {
    overlayVersion += 1;
    return overlayVersion;
  };
  const activeInstanceName = (): string | null => (snapshot.projectId === initialProjectId ? instanceName : null);
  const authoritativeRevisionFor = (snap: OrrerySnapshot): string =>
    (typeof snap.evaluation?.snapshotFullSha === 'string' && snap.evaluation.snapshotFullSha.trim()) ||
    (snap.evaluation?.snapshotRevision || '').trim();
  const ctxJson = (status: number, payload: unknown): RouteResponse =>
    jsonResponse(status, payload, {
      'x-orrery-context-version': String(contextVersion),
      'x-orrery-daemon-nonce': daemonNonce,
    });
  const persistedArtifacts = new Map<
    string,
    { digest: string; storageScope: string; adoptionRef: string | null; actor: string; payload: unknown }
  >();
  // REQ-orrery-map-surface-018: OpenTelemetry OTLP trace registry & active trace overlay
  // SEC-5: retain ONLY compiled/screened trace records + screened minimal OTLP envelope (never raw unscreened payloads!).
  const tracesById = new Map<
    string,
    {
      compiled: CompiledOtlpTrace;
      screenedOtlp?: Record<string, unknown>;
      ingestSec5WithheldCount?: number;
      compileOpts?: {
        readonly traceId?: string;
        readonly title?: string;
        readonly sourceLabel?: string;
        readonly syntheticSample?: boolean;
        readonly spanMapRules?: readonly { readonly match: string; readonly path: string; readonly line?: number }[];
      };
      builtInSample?: boolean;
    }
  >();
  let activeTraceId: string | null = null;

  // REQ-orrery-map-surface-019: Pull Request diff registry & active PR overlay
  // SEC-5: retain ONLY screened PR inputs + compiled records (never raw unscreened payloads!).
  // `baseScreenedInput` omits coverage so replacing coverage never accumulates previous coverage withholdings (`Claude R5 Eng A5`).
  const prsById = new Map<
    string,
    { compiled: CompiledPullRequestDiff; screenedInput: PullRequestInput; baseScreenedInput: PullRequestInput }
  >();
  let activePrId: string | null = null;

  function setBoundedTrace(
    id: string,
    entry: {
      compiled: CompiledOtlpTrace;
      screenedOtlp?: Record<string, unknown>;
      ingestSec5WithheldCount?: number;
      compileOpts?: {
        readonly traceId?: string;
        readonly title?: string;
        readonly sourceLabel?: string;
        readonly syntheticSample?: boolean;
        readonly spanMapRules?: readonly { readonly match: string; readonly path: string; readonly line?: number }[];
      };
      builtInSample?: boolean;
    },
  ): void {
    if (tracesById.has(id)) {
      tracesById.delete(id);
    } else if (tracesById.size >= MAX_STORED_TRACES) {
      for (const key of tracesById.keys()) {
        if (key !== 'sample-ontological-commit') {
          tracesById.delete(key);
          break;
        }
      }
    }
    tracesById.set(id, entry);
  }

  function setBoundedHistorical(rev: string, snap: OrrerySnapshot): void {
    if (!rev) return;
    if (injectedHistoricalByRev.has(rev)) injectedHistoricalByRev.delete(rev);
    while (injectedHistoricalByRev.size >= MAX_STORED_HISTORICAL) {
      const oldest = injectedHistoricalByRev.keys().next().value;
      if (oldest === undefined) break;
      injectedHistoricalByRev.delete(oldest);
    }
    injectedHistoricalByRev.set(rev, snap);
  }

  function setBoundedPersistedArtifact(
    key: string,
    entry: { digest: string; storageScope: string; adoptionRef: string | null; actor: string; payload: unknown },
  ): void {
    if (persistedArtifacts.has(key)) persistedArtifacts.delete(key);
    while (persistedArtifacts.size >= MAX_STORED_PERSISTED_ARTIFACTS) {
      const oldest = persistedArtifacts.keys().next().value;
      if (oldest === undefined) break;
      persistedArtifacts.delete(oldest);
    }
    persistedArtifacts.set(key, entry);
  }

  function setBoundedPr(
    id: string,
    entry: { compiled: CompiledPullRequestDiff; screenedInput: PullRequestInput; baseScreenedInput: PullRequestInput },
  ): void {
    if (prsById.has(id)) {
      prsById.delete(id);
    } else if (prsById.size >= MAX_STORED_PRS) {
      for (const key of prsById.keys()) {
        if (key !== 'sample-pr-42') {
          prsById.delete(key);
          break;
        }
      }
    }
    prsById.set(id, entry);
  }

  const initialHistoricalByRev = new Map<string, OrrerySnapshot>();
  const injectedHistoricalByRev = new Map<string, OrrerySnapshot>();
  if (Array.isArray(options.historicalSnapshots)) {
    for (const hs of options.historicalSnapshots) {
      const revKey = hs ? authoritativeRevisionFor(hs) : '';
      if (revKey) {
        const screenedHs = screenSnapshotAtIngest(hs);
        const screenedKey = authoritativeRevisionFor(screenedHs) || revKey;
        initialHistoricalByRev.set(screenedKey, screenedHs);
        injectedHistoricalByRev.set(screenedKey, screenedHs);
      }
    }
  }
  const reconstructedTimelapseCache = new Map<string, OrrerySnapshot>();

  let minClassificationBar = normalizeMinClassificationBar(
    options.minClassificationBar ??
      (process.env['ORRERY_MIN_CLASSIFICATION_BAR']
        ? Number(process.env['ORRERY_MIN_CLASSIFICATION_BAR'])
        : DEFAULT_MIN_CLASSIFICATION_BAR),
  );
  let activeClassifierSpec: DomainClassifierSpec | null = defaultClassifierSpec;
  let snapshot: OrrerySnapshot = rawSnapshot;
  let timelapse: TimelapseDatasetLike | null = rawTimelapse;
  let classificationCoverage: ClassificationCoverageReport = evaluateClassificationCoverage(rawSnapshot, minClassificationBar);
  let classifierWarnings: string[] = [];

  function rebuildClassifiedState(): void {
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
        timelapse = isDeltaTimelapseDataset(rawTimelapse)
          ? rawTimelapse
          : {
              ...rawTimelapse,
              frames: rawTimelapse.frames.map((frame) => ({
                ...frame,
                ...(frame.snapshot
                  ? {
                      snapshot: applyDeterministicClassifier(frame.snapshot, activeClassifierSpec!, {
                        minBar: minClassificationBar,
                        enforceBar: false,
                      }).snapshot,
                    }
                  : {}),
              })),
            };
      } else {
        // Always clear derived timelapse when rawTimelapse is disabled/null (`Codex R2-1 M4`)!
        timelapse = null;
      }
    } else {
      snapshot = rawSnapshot;
      timelapse = rawTimelapse;
      classificationCoverage = evaluateClassificationCoverage(rawSnapshot, minClassificationBar);
      classifierWarnings = [];
    }
  }
  rebuildClassifiedState();

  const initialSourceProvider: SourceExcerptProvider | null = initialTargetRepo
    ? new SourceExcerptProvider(initialTargetRepo, rawSnapshot)
    : null;
  let committedInstanceSourceProvider: SourceExcerptProvider | null = initialSourceProvider;
  let sourceProvider: SourceExcerptProvider | null = initialSourceProvider;
  const annotationsByRef = new Map<string, Array<{ id: string; ref: string; author: string; text: string; createdAt: string }>>();

  const presetIds = new Set<string>();
  const storiesById = new Map<
    string,
    { input: StoryInput & { readonly id: string }; boundRevision: string | null; boundAsOfInstant: string | null }
  >();
  const presetProposalIds = new Set<string>();
  const proposalsById = new Map<
    string,
    {
      input: ProposedWorkInput & { readonly id: string };
      boundRevision: string | null;
      boundAsOfInstant: string | null;
      storageScope: 'session-local' | 'governed-map';
    }
  >();
  function recompileTraceEntry(
    id: string,
    entry: {
      compiled: CompiledOtlpTrace;
      screenedOtlp?: Record<string, unknown>;
      ingestSec5WithheldCount?: number;
      compileOpts?: {
        readonly traceId?: string;
        readonly title?: string;
        readonly sourceLabel?: string;
        readonly syntheticSample?: boolean;
        readonly spanMapRules?: readonly { readonly match: string; readonly path: string; readonly line?: number }[];
      };
      builtInSample?: boolean;
    },
    proj = currentProjection(),
  ): CompiledOtlpTrace {
    if (entry.builtInSample) {
      try {
        return {
          ...compileOtlpTrace(snapshot, proj, buildSampleOntologicalOtlpTrace(), {
            title: 'Sample OTLP Trace: Engine::commit → SQLite → Outbox → Projection',
            sourceLabel: 'Synthetic OTLP sample trace (demonstration)',
            syntheticSample: true,
          }),
          id,
        };
      } catch {
        return entry.compiled;
      }
    }
    if (entry.screenedOtlp) {
      try {
        return {
          ...compileOtlpTrace(snapshot, proj, entry.screenedOtlp, {
            ...entry.compileOpts,
            preSanitizedWithheldCount: entry.ingestSec5WithheldCount ?? 0,
          }),
          id,
        };
      } catch {
        return entry.compiled;
      }
    }
    return entry.compiled;
  }

  function respondAndBroadcastPr(
    prId: string,
    compiled: CompiledPullRequestDiff,
    baseCtx: ReturnType<typeof resolvePrBaseContext>,
  ): RouteResponse {
    activePrId = prId;
    const nextOverlayVersion = bumpOverlayVersion();
    const payload = {
      contextVersion,
      overlayVersion: nextOverlayVersion,
      projectId: snapshot.projectId,
      activePrId,
      pr: compiled,
      targetRevisionMatch: baseCtx.targetRevisionMatch,
      targetRevisionStatus: baseCtx.targetRevisionStatus,
      ...(baseCtx.targetRevisionNote ? { targetRevisionNote: baseCtx.targetRevisionNote } : {}),
    };
    broadcastSse('pr-diff', payload);
    return ctxJson(200, { ok: true, ...payload });
  }

  /**
   * Single centralized classified-state publisher (`Codex R2-2 M7`, `agy R2-2 M2/S2`):
   * advances `contextVersion` on EVERY observable classifier or classification-bar change,
   * rebuilds derived state, and broadcasts consistent SSE classifier metadata.
   */
  function publishClassifiedState(
    nextSpec: DomainClassifierSpec | null,
    opts?: { readonly minBar?: number; readonly warnings?: readonly string[]; readonly adoptionRef?: string | null },
  ): void {
    activeClassifierSpec = nextSpec;
    if (opts?.minBar !== undefined) {
      minClassificationBar = opts.minBar;
    }
    contextVersion += 1;
    rebuildClassifiedState();
    if (opts?.warnings) {
      classifierWarnings = [...opts.warnings];
    }
    broadcastSse('classifier', {
      contextVersion,
      projectId: snapshot.projectId,
      instanceName: activeInstanceName(),
      minClassificationBar,
      ...(opts?.adoptionRef ? { adoptionRef: opts.adoptionRef } : {}),
      classifier: activeClassifierSpec,
      hasDefaultClassifier: Boolean(defaultClassifierSpec),
      coverage: classificationCoverage,
      tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
      warnings: classifierWarnings,
    });
  }

  function setBoundedStory(
    id: string,
    entry: { input: StoryInput & { readonly id: string }; boundRevision: string | null; boundAsOfInstant: string | null },
  ): void {
    if (storiesById.has(id)) storiesById.delete(id);
    else if (storiesById.size >= MAX_STORED_STORIES) {
      for (const key of storiesById.keys()) {
        if (!presetIds.has(key)) {
          storiesById.delete(key);
          break;
        }
      }
    }
    storiesById.set(id, entry);
  }
  function setBoundedProposal(
    id: string,
    entry: {
      input: ProposedWorkInput & { readonly id: string };
      boundRevision: string | null;
      boundAsOfInstant: string | null;
      storageScope: 'session-local' | 'governed-map';
    },
  ): void {
    if (proposalsById.has(id)) proposalsById.delete(id);
    else if (proposalsById.size >= MAX_STORED_PROPOSALS) {
      for (const key of proposalsById.keys()) {
        if (!presetProposalIds.has(key)) {
          proposalsById.delete(key);
          break;
        }
      }
    }
    proposalsById.set(id, entry);
  }
  let activeStoryId: string | null = null;
  let activeProposalId: string | null = null;

  function seedPresetsForProject(projectId: string): void {
    if (projectId !== 'ontological') return;
    for (const preset of ONTOLOGICAL_PRESET_STORIES) {
      presetIds.add(preset.id);
      storiesById.set(preset.id, { input: preset, boundRevision: null, boundAsOfInstant: null });
    }
    for (const preset of ONTOLOGICAL_PRESET_PROPOSALS) {
      presetProposalIds.add(preset.id);
      proposalsById.set(preset.id, { input: preset, boundRevision: null, boundAsOfInstant: null, storageScope: 'session-local' });
    }
    const sampleTrace = compileOtlpTrace(snapshot, projectCity(snapshot, { viewId: 'home-capability', lensId: 'architecture', includeDocs: true, includeVaults: true }), buildSampleOntologicalOtlpTrace(), {
      title: 'Sample OTLP Trace: Engine::commit → SQLite → Outbox → Projection',
      sourceLabel: 'Synthetic OTLP sample trace (demonstration)',
      syntheticSample: true,
    });
    setBoundedTrace('sample-ontological-commit', { compiled: { ...sampleTrace, id: 'sample-ontological-commit' }, builtInSample: true });
    const samplePrInput = buildSampleOntologicalPrDiff(snapshot);
    const samplePrCompiled = compilePullRequestDiff(
      snapshot,
      projectCity(snapshot, { viewId: 'home-capability', lensId: 'architecture', includeDocs: true, includeVaults: true }),
      samplePrInput,
      { classifier: activeClassifierSpec },
    );
    const samplePrId = samplePrInput.metadata.id ?? 'sample-pr-42';
    const screenedSample = sanitizePullRequestInput(samplePrInput, { ...samplePrCompiled, id: samplePrId }, snapshot);
    setBoundedPr(samplePrId, {
      compiled: { ...samplePrCompiled, id: samplePrId },
      screenedInput: screenedSample,
      baseScreenedInput: screenedSample,
    });
  }

  function resetProjectContextForSwitch(nextProjectId: string): void {
    const restoringInitial = nextProjectId === initialProjectId;
    reconstructedTimelapseCache.clear();
    injectedHistoricalByRev.clear();
    annotationsByRef.clear();
    storiesById.clear();
    presetIds.clear();
    proposalsById.clear();
    presetProposalIds.clear();
    tracesById.clear();
    prsById.clear();
    activeStoryId = null;
    activeProposalId = null;
    activeTraceId = null;
    activePrId = null;
    if (restoringInitial) {
      for (const [rev, hs] of initialHistoricalByRev.entries()) {
        injectedHistoricalByRev.set(rev, hs);
      }
      rawTimelapse = committedInstanceTimelapse;
      defaultClassifierSpec = committedInstanceDefaultClassifier;
      sourceProvider = committedInstanceSourceProvider;
      activeTargetRepo = initialTargetRepo;
    } else {
      rawTimelapse = null;
      timelapse = null;
      defaultClassifierSpec = null;
      sourceProvider = null;
      activeTargetRepo = '';
    }
  }

  /**
   * Single unified project-context transition shared by `POST /api/snapshots` and
   * `POST /api/instances/refresh-notify` (`Codex Simplification #5`, `Codex M2 / D3 / S3`):
   * resets foreign project overlays on project switch, updates snapshot/timelapse/classifier/sourceProvider
   * as one unit, bumps `contextVersion`, seeds presets after `snapshot` is live, records authoritative
   * full revision history, and broadcasts clear events.
   */
  function commitProjectContextTransition(next: {
    readonly rawSnapshot: OrrerySnapshot;
    readonly activeClassifierSpec: DomainClassifierSpec | null;
    readonly effectiveSnapshotOverride?: OrrerySnapshot;
    readonly snapshotPath?: string;
    readonly timelapsePath?: string | undefined;
    readonly updateTimelapse?: boolean;
    readonly rawTimelapse?: TimelapseDatasetLike | null;
    readonly updateDefaultClassifier?: boolean;
    readonly restoreInitialTargetRepo?: boolean;
    readonly updateCommittedInstance?: boolean;
    readonly fromInstanceDisk?: boolean;
  }): boolean {
    const projectChanged = next.rawSnapshot.projectId !== rawSnapshot.projectId;
    if (projectChanged) {
      resetProjectContextForSwitch(next.rawSnapshot.projectId);
    }
    if (next.snapshotPath !== undefined) snapshotPath = next.snapshotPath;
    if (next.updateTimelapse) {
      timelapsePath = next.timelapsePath;
      rawTimelapse = next.rawTimelapse ?? null;
    } else if (rawTimelapse) {
      // Clear mismatched timelapse unconditionally (including across A -> B -> A injected revision; `Codex M4`).
      const nextRev = authoritativeRevisionFor(next.rawSnapshot);
      const tlHead =
        (typeof rawTimelapse['headFullSha'] === 'string' && String(rawTimelapse['headFullSha']).trim()) ||
        (typeof rawTimelapse.headRevision === 'string' && rawTimelapse.headRevision.trim()) ||
        '';
      if (tlHead && nextRev && !revisionsMatchStrict(nextRev, tlHead)) {
        rawTimelapse = null;
      }
    }
    if (next.fromInstanceDisk !== undefined) {
      loadedFromInstanceDisk = next.fromInstanceDisk;
    }
    rawSnapshot = next.rawSnapshot;
    activeClassifierSpec = next.activeClassifierSpec;
    if (next.updateDefaultClassifier) {
      defaultClassifierSpec = next.activeClassifierSpec;
    }
    if (next.restoreInitialTargetRepo) {
      activeTargetRepo = initialTargetRepo;
    }
    rebuildClassifiedState();
    if (next.effectiveSnapshotOverride) {
      snapshot = next.effectiveSnapshotOverride;
    }
    if (next.restoreInitialTargetRepo && activeTargetRepo) {
      sourceProvider = new SourceExcerptProvider(activeTargetRepo, snapshot);
    }
    if (next.updateCommittedInstance) {
      committedInstanceTimelapse = rawTimelapse;
      committedInstanceDefaultClassifier = defaultClassifierSpec;
      committedInstanceSourceProvider = sourceProvider;
    }
    if (projectChanged && next.rawSnapshot.projectId === initialProjectId) {
      seedPresetsForProject(snapshot.projectId);
    }
    contextVersion += 1;
    // Register historical snapshot under its authoritative FULL SHA whenever unambiguously known (`Codex R2-1 M1`, `Codex R5 F1`),
    // never promoting an ambiguous short abbreviation to the latest timelapse frame!
    const latestTlFrame =
      timelapse && Array.isArray(timelapse.frames) && timelapse.frames.length > 0
        ? timelapse.frames[timelapse.frames.length - 1]
        : null;
    const rawSnapRev = (snapshot.evaluation?.snapshotRevision || '').trim();
    const matchingTlShas =
      rawSnapRev && timelapse && Array.isArray(timelapse.frames)
        ? new Set(
            timelapse.frames
              .map((fr) => (typeof fr.sha === 'string' ? fr.sha.trim().toLowerCase() : ''))
              .filter((sha) => sha.length >= 40 && revisionsMatchStrict(rawSnapRev, sha)),
          )
        : new Set<string>();
    const snapRevKey =
      (typeof snapshot.evaluation?.snapshotFullSha === 'string' && snapshot.evaluation.snapshotFullSha.trim()) ||
      (latestTlFrame?.sha &&
      matchingTlShas.size === 1 &&
      revisionsMatchStrict(rawSnapRev, latestTlFrame.sha)
        ? latestTlFrame.sha
        : rawSnapRev);
    if (snapRevKey) {
      setBoundedHistorical(snapRevKey, snapshot);
    }
    if (projectChanged) {
      const nextOv = bumpOverlayVersion();
      const clearMeta = { contextVersion, overlayVersion: nextOv, projectId: snapshot.projectId };
      broadcastSse('story-cleared', { ...clearMeta, activeStoryId: null });
      broadcastSse('proposal-cleared', { ...clearMeta, activeProposalId: null });
      broadcastSse('trace-cleared', { ...clearMeta, activeTraceId: null });
      broadcastSse('pr-diff-cleared', { ...clearMeta, activePrId: null });
    }
    return projectChanged;
  }

  seedPresetsForProject(rawSnapshot.projectId);
  let activeView: { viewId: ViewId; lensId: LensId; includeDocs: boolean; includeTests: boolean; includeVaults: boolean } = {
    viewId: 'home-capability',
    lensId: 'architecture',
    includeDocs: true,
    includeTests: false,
    includeVaults: true,
  };

  function reconstructTimelapseFrameAtIndex(targetIdx: number): OrrerySnapshot | null {
    if (!timelapse || !Array.isArray(timelapse.frames) || targetIdx < 0 || targetIdx >= timelapse.frames.length) {
      return null;
    }
    const fr = timelapse.frames[targetIdx]!;
    const rawReconstructed = reconstructTimelapseFrameSnapshot(timelapse, targetIdx, {
      projectId: snapshot.projectId,
      projectName: snapshot.projectName,
    });
    if (!rawReconstructed) return null;
    const baseSnap = screenSnapshotAtIngest(rawReconstructed);
    const classified = activeClassifierSpec
      ? applyDeterministicClassifier(baseSnap, activeClassifierSpec, { minBar: minClassificationBar, enforceBar: false }).snapshot
      : baseSnap;
    const activeRev = (snapshot.evaluation.snapshotFullSha || snapshot.evaluation.snapshotRevision || '').trim();
    const isCurrentLatest = Boolean(fr.isLatest && fr.sha && revisionsMatchStrict(activeRev, fr.sha));
    return {
      ...classified,
      evaluation: {
        ...classified.evaluation,
        ...(typeof fr.sha === 'string' && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/iu.test(fr.sha) ? { snapshotFullSha: fr.sha.toLowerCase() } : {}),
        freshness: isCurrentLatest ? snapshot.evaluation.freshness : 'superseded',
      },
    };
  }

  /**
   * Single unified revision resolver across active snapshot, timelapse history, and injected
   * historical snapshots (`Codex R5 M1 / R2-1 M1 / M2 / S2`, `agy R2-1 M-4 / S-5`):
   * - Authoritative source rank: (1) active snapshot, (2) timelapse frame (always carrying full SHA &
   *   superseded freshness relative to current active revision), (3) injected historical snapshot (derived
   *   `superseded` when not active, and skipped if a known full SHA already disproves a short alias!).
   * - Refuses ambiguous abbreviations matching > 1 distinct revision across ANY source!
   */
  function resolveSnapshotForRequest(revOrEvalId?: string): OrrerySnapshot | null {
    const clean = (revOrEvalId || '').trim();
    if (!clean) return snapshot;
    const atIdx = clean.indexOf('@');
    const revOnly = atIdx >= 0 ? clean.slice(0, atIdx).trim() : clean;
    const expectedAsOf = atIdx >= 0 ? clean.slice(atIdx + 1).trim() : null;

    const verifyAsOf = (candidate: OrrerySnapshot | null | undefined): OrrerySnapshot | null => {
      if (!candidate) return null;
      if (expectedAsOf && candidate.evaluation?.asOfInstant !== expectedAsOf) return null;
      return candidate;
    };

    // An unproven shorter revision abbreviation can NEVER satisfy a longer requested SHA (`Codex R5 F1`):
    // require candidate length >= requested length unless exact equality holds!
    const revMatchesCandidate = (candidateFullOrShort: string | null | undefined): boolean => {
      const c = (candidateFullOrShort || '').trim();
      if (!c) return false;
      if (c === revOnly || c.toLowerCase() === revOnly.toLowerCase()) return true;
      if (revOnly.length > c.length) return false;
      return revisionsMatchStrict(c, revOnly);
    };

    // Collect known authoritative full SHAs across active snapshot, timelapse, and injected history FIRST
    // so an abbreviated active revision is NEVER promoted to the latest frame when multiple full commits
    // share its prefix (`Codex R5 F1`, `Codex R2-1 M1`)!
    const activeRev = (snapshot.evaluation.snapshotRevision || '').trim();
    const activeFullSha =
      typeof snapshot.evaluation.snapshotFullSha === 'string' && snapshot.evaluation.snapshotFullSha.trim().length >= 40
        ? snapshot.evaluation.snapshotFullSha.trim()
        : '';
    const latestFrame =
      timelapse && Array.isArray(timelapse.frames) && timelapse.frames.length > 0
        ? timelapse.frames[timelapse.frames.length - 1]
        : null;

    const knownFullShaSet = new Set<string>();
    if (activeFullSha) knownFullShaSet.add(activeFullSha.toLowerCase());
    if (activeRev.length >= 40) knownFullShaSet.add(activeRev.toLowerCase());
    if (timelapse && Array.isArray(timelapse.frames)) {
      for (const fr of timelapse.frames) {
        if (typeof fr.sha === 'string' && fr.sha.trim().length >= 40) {
          knownFullShaSet.add(fr.sha.trim().toLowerCase());
        }
      }
    }
    for (const [hRev, hSnap] of injectedHistoricalByRev.entries()) {
      const fullCand =
        (typeof hSnap.evaluation?.snapshotFullSha === 'string' && hSnap.evaluation.snapshotFullSha.trim()) || hRev.trim();
      if (fullCand.length >= 40) knownFullShaSet.add(fullCand.toLowerCase());
    }
    const knownFullShas = [...knownFullShaSet];

    const matchingFullShasForPrefix = (abbrRev: string): string[] =>
      knownFullShas.filter((full) => revisionsMatchStrict(full, abbrRev));

    const activeRevMatchingFullShas =
      !activeFullSha && activeRev.length < 40 ? matchingFullShasForPrefix(activeRev) : [];
    const activeEffectiveRev =
      activeFullSha ||
      (latestFrame?.sha &&
      latestFrame.sha.trim().length >= 40 &&
      activeRevMatchingFullShas.length === 1 &&
      revisionsMatchStrict(activeRev, latestFrame.sha)
        ? latestFrame.sha.trim()
        : activeRev);

    // Determine whether the active snapshot's revision is unambiguously bound when abbreviated (`Codex M1`, `Codex R5 F1`).
    const activeMatchingFullShas =
      activeEffectiveRev.length < 40 ? matchingFullShasForPrefix(activeEffectiveRev) : [activeEffectiveRev.toLowerCase()];
    const activeAbbrevIsAmbiguous = activeEffectiveRev.length < 40 && activeMatchingFullShas.length > 1;
    const activeAbbrevDisprovenByQuery =
      activeEffectiveRev.length < 40 &&
      activeMatchingFullShas.length === 1 &&
      !revMatchesCandidate(activeMatchingFullShas[0]!);

    interface MatchedRevisionSource {
      readonly canonicalId: string;
      readonly priority: number; // 1 = active, 2 = timelapse, 3 = injected
      readonly getSnap: () => OrrerySnapshot | null;
    }
    const matchedSources: MatchedRevisionSource[] = [];
    const registerSource = (canonicalId: string, priority: number, getSnap: () => OrrerySnapshot | null): void => {
      const norm = canonicalId.trim().toLowerCase();
      if (!norm) return;
      const existingIdx = matchedSources.findIndex(
        (m) => m.canonicalId === norm || revisionsMatchStrict(m.canonicalId, norm),
      );
      if (existingIdx >= 0) {
        const cur = matchedSources[existingIdx]!;
        const bestId = norm.length > cur.canonicalId.length ? norm : cur.canonicalId;
        const bestPriority = Math.min(cur.priority, priority);
        const curIsAbbrevUpgradedToFull = cur.canonicalId.length < 40 && norm.length >= 40;
        const curAbbrevAmbiguous = curIsAbbrevUpgradedToFull && matchingFullShasForPrefix(cur.canonicalId).length > 1;
        // Prefer higher-authority priority UNLESS the higher-priority source was an ambiguous abbreviated SHA
        // upgraded by an exact full SHA, and at equal priority prefer the longer canonical SHA (`Codex M1`)!
        const preferNew =
          curAbbrevAmbiguous ||
          priority < cur.priority ||
          (priority === cur.priority && norm.length > cur.canonicalId.length);
        const bestGetter = preferNew ? getSnap : cur.getSnap;
        matchedSources[existingIdx] = { canonicalId: bestId, priority: bestPriority, getSnap: bestGetter };
        return;
      }
      matchedSources.push({ canonicalId: norm, priority, getSnap });
    };

    // 1. Active snapshot (priority 1 — check `expectedAsOf` eligibility BEFORE ranking so a newer evaluation
    // never masks a historical copy matching the requested `asOfInstant`, and refuse unproven shorter prefixes; `Codex R5 F1`!)
    const activeAsOfOk = !expectedAsOf || snapshot.evaluation?.asOfInstant === expectedAsOf;
    const activeEligibleForQuery =
      activeAsOfOk &&
      revMatchesCandidate(activeEffectiveRev) &&
      !activeAbbrevDisprovenByQuery &&
      !(activeAbbrevIsAmbiguous && revOnly.length > activeEffectiveRev.length);
    if (activeEligibleForQuery) {
      registerSource(activeEffectiveRev, 1, () => snapshot);
    }

    // 2. Timelapse frames (priority 2 — authoritative full SHA + derived freshness)
    if (timelapse && Array.isArray(timelapse.frames)) {
      for (let idx = 0; idx < timelapse.frames.length; idx += 1) {
        const fr = timelapse.frames[idx]!;
        const authoritativeRev =
          (typeof fr.sha === 'string' && fr.sha.trim()) ||
          (typeof fr.snapshot?.evaluation?.snapshotFullSha === 'string' && fr.snapshot.evaluation.snapshotFullSha.trim()) ||
          (typeof fr.snapshot?.evaluation?.snapshotRevision === 'string' && fr.snapshot.evaluation.snapshotRevision.trim()) ||
          (typeof fr.shortSha === 'string' && fr.shortSha.trim()) ||
          '';
        if (!authoritativeRev) continue;
        const frameAsOf = fr.snapshot?.evaluation?.asOfInstant ?? fr.iso ?? null;
        if (expectedAsOf && frameAsOf !== expectedAsOf) continue;
        if (revMatchesCandidate(authoritativeRev)) {
          const frameIdx = idx;
          const cacheKey = `${authoritativeRev.toLowerCase()}:${contextVersion}`;
          registerSource(authoritativeRev, 2, () => {
            if (reconstructedTimelapseCache.has(cacheKey)) {
              const hit = reconstructedTimelapseCache.get(cacheKey)!;
              reconstructedTimelapseCache.delete(cacheKey);
              reconstructedTimelapseCache.set(cacheKey, hit);
              return hit;
            }
            const built = reconstructTimelapseFrameAtIndex(frameIdx);
            if (built) {
              if (reconstructedTimelapseCache.size >= MAX_TIMELAPSE_CACHE) {
                const oldestKey = reconstructedTimelapseCache.keys().next().value;
                if (oldestKey !== undefined) reconstructedTimelapseCache.delete(oldestKey);
              }
              reconstructedTimelapseCache.set(cacheKey, built);
            }
            return built;
          });
        }
      }
    }

    // 3. Injected historical snapshots (priority 3 — check `expectedAsOf` eligibility BEFORE ranking,
    // skip abbreviated keys whose known full SHA contradicts `revOnly`, and mark non-active copies `superseded`)
    for (const [hRev, hSnap] of injectedHistoricalByRev.entries()) {
      if (expectedAsOf && hSnap.evaluation?.asOfInstant !== expectedAsOf) continue;
      const effectiveHRev =
        (typeof hSnap.evaluation?.snapshotFullSha === 'string' && hSnap.evaluation.snapshotFullSha.trim()) || hRev;
      if (effectiveHRev.length < 40) {
        const matchingKnownFull = knownFullShas.filter((full) => revisionsMatchStrict(full, effectiveHRev));
        if (matchingKnownFull.length > 0 && !matchingKnownFull.some((full) => revMatchesCandidate(full))) {
          continue;
        }
      }
      if (revMatchesCandidate(effectiveHRev)) {
        const isCurrentActive =
          activeAsOfOk &&
          !activeAbbrevIsAmbiguous &&
          !activeAbbrevDisprovenByQuery &&
          (activeEffectiveRev.length >= 40
            ? revisionsMatchStrict(effectiveHRev, activeEffectiveRev) || effectiveHRev === activeEffectiveRev
            : effectiveHRev.length < 40 && effectiveHRev === activeEffectiveRev);
        registerSource(effectiveHRev, 3, () => {
          if (isCurrentActive) return snapshot;
          if (hSnap.evaluation.freshness === 'fresh') {
            return { ...hSnap, evaluation: { ...hSnap.evaluation, freshness: 'superseded' } };
          }
          return hSnap;
        });
      }
    }

    // Fail-closed: require EXACTLY ONE unique matching revision across all sources (`Codex R5 M1 / R2-1 M1`)!
    if (matchedSources.length !== 1) return null;
    return verifyAsOf(matchedSources[0]!.getSnap());
  }

  /**
   * Single unified PR target-revision resolver shared by GET /api/prs, POST /api/prs,
   * POST /api/prs/:id/activate, and POST /api/prs/:id/coverage (`Codex M2`, `Codex S1`, `Codex D2`).
   * Never matches conflicting SHAs on a 7-char prefix and always surfaces honest mismatch status.
   */
  function resolvePrBaseContext(prInput: PullRequestInput): {
    readonly boundSnap: OrrerySnapshot;
    readonly boundProj: ReturnType<typeof currentProjection>;
    readonly targetRevisionStatus: PrTargetRevisionStatus;
    readonly targetRevisionMatch: boolean;
    readonly targetRevisionNote: string | null;
  } {
    const requestedTargetRev = (prInput.metadata.mergeBaseSha || prInput.metadata.baseSha || '').trim();
    if (!requestedTargetRev) {
      return {
        boundSnap: snapshot,
        boundProj: currentProjection(),
        targetRevisionStatus: 'unspecified',
        targetRevisionMatch: false,
        targetRevisionNote: `PR omitted mergeBaseSha/baseSha; compiled against active snapshot (${safeBoundaryEcho(snapshot.evaluation.snapshotRevision)}).`,
      };
    }
    const matchedTargetSnap = resolveSnapshotForRequest(requestedTargetRev);
    if (matchedTargetSnap) {
      const boundProj =
        matchedTargetSnap === snapshot ? currentProjection() : currentProjection(undefined, matchedTargetSnap);
      return {
        boundSnap: matchedTargetSnap,
        boundProj,
        targetRevisionStatus: 'matched',
        targetRevisionMatch: true,
        targetRevisionNote: null,
      };
    }
    const safeTargetRevDisplay =
      requestedTargetRev === SEC5_WITHHELD_PLACEHOLDER
        ? SEC5_WITHHELD_PLACEHOLDER
        : safeBoundaryEcho(requestedTargetRev.slice(0, 12));
    return {
      boundSnap: snapshot,
      boundProj: currentProjection(),
      targetRevisionStatus: 'mismatch',
      targetRevisionMatch: false,
      targetRevisionNote: `PR target merge-base (${safeTargetRevDisplay}) was not found in loaded snapshot or timelapse history; compiled against active snapshot (${safeBoundaryEcho(snapshot.evaluation.snapshotRevision)}) with target-branch blast-radius marked Unknown.`,
    };
  }

  function resolveEntrySnapshot(entry: { boundRevision: string | null; boundAsOfInstant: string | null }): OrrerySnapshot | null {
    if (!entry.boundRevision) return snapshot;
    const key = entry.boundAsOfInstant ? `${entry.boundRevision}@${entry.boundAsOfInstant}` : entry.boundRevision;
    return resolveSnapshotForRequest(key);
  }

  function currentProjection(
    viewOverride?: { viewId: ViewId; lensId: LensId; includeDocs: boolean; includeTests: boolean; includeVaults: boolean },
    targetSnap?: OrrerySnapshot,
  ) {
    const cfg = viewOverride || activeView;
    return projectCity(targetSnap || snapshot, {
      viewId: cfg.viewId,
      lensId: cfg.lensId,
      includeDocs: cfg.includeDocs,
      includeTests: cfg.includeTests,
      includeVaults: cfg.includeVaults,
    });
  }

  function broadcastSse(eventName: string, data: unknown): void {
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    const now = Date.now();
    for (const [res, boundSid] of sseClients.entries()) {
      if (boundSid) {
        const sess = sessions.get(boundSid);
        if (!sess || sess.revoked || now >= sess.expiresAtMs) {
          sseClients.delete(res);
          if (sess) sessions.delete(boundSid);
          try {
            res.end();
          } catch {
            // ignore
          }
          continue;
        }
      }
      if (res.writableEnded || res.destroyed || res.writableLength > MAX_SSE_BUFFERED_BYTES) {
        sseClients.delete(res);
        try {
          res.end();
        } catch {
          // ignore
        }
        continue;
      }
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const [res, boundSid] of sseClients.entries()) {
      if (boundSid) {
        const sess = sessions.get(boundSid);
        if (!sess || sess.revoked || now >= sess.expiresAtMs) {
          sseClients.delete(res);
          if (sess) sessions.delete(boundSid);
          try {
            res.end();
          } catch {
            // ignore
          }
          continue;
        }
      }
      if (res.writableEnded || res.destroyed || res.writableLength > MAX_SSE_BUFFERED_BYTES) {
        sseClients.delete(res);
        try {
          res.end();
        } catch {
          // ignore
        }
        continue;
      }
      try {
        res.write(': heartbeat\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25_000);
  heartbeat.unref();

  /**
   * Strict unique timelapse frame lookup (`Codex R2-1 M3 / S2`, `agy R2-1 M-4 / S-5`, `Claude R2-1`):
   * - Hex selectors (`>= 7` hex chars) use `revisionsMatchStrict` against full `fr.sha` and fail closed
   *   (`null`) on ambiguous prefixes (including all-digit 7+ char SHA prefixes!).
   * - Exact base-10 commit numbers resolve explicitly when no hex SHA matched.
   */
  const findTimelapseFrame = (refStr: string): TimelapseFrameLike | null => {
    if (!timelapse || !Array.isArray(timelapse.frames)) return null;
    const clean = String(refStr || '').trim();
    if (!clean) return null;
    if (/^[0-9a-f]{7,64}$/iu.test(clean)) {
      const hexMatches = timelapse.frames.filter((fr) => {
        const authRev = (typeof fr.sha === 'string' && fr.sha.trim()) || (typeof fr.shortSha === 'string' && fr.shortSha.trim()) || '';
        return authRev !== '' && revisionsMatchStrict(authRev, clean);
      });
      if (hexMatches.length === 1) return hexMatches[0]!;
      if (hexMatches.length > 1) return null;
    }
    if (/^[1-9]\d*$/u.test(clean)) {
      const num = Number.parseInt(clean, 10);
      return timelapse.frames.find((fr) => fr.commitNumber === num) ?? null;
    }
    return null;
  };

  // Host-aware path normalization (only strips tailnetBasePath on requests carrying Host === tailnetHost).
  const normalizePath: NonNullable<DaemonOptions['normalizePath']> = (pathname, headers) => {
    if (tailnetBasePath && isTailnetHostRequest(headers)) {
      if (pathname === tailnetBasePath) return '/';
      if (pathname.startsWith(`${tailnetBasePath}/`)) {
        return pathname.slice(tailnetBasePath.length) || '/';
      }
    }
    return pathname;
  };

  // Pre-route transport gate enforcing SEC-1 Host / tailnet TLS / cross-site / Origin checks across all Orrery paths.
  const preRouteGate: NonNullable<DaemonOptions['preRouteGate']> = ({ request }) => {
    if (!isOwnedPath(request.path)) return undefined;
    const logicalPath = toLogicalPath(request.path);
    const isTlsTerminated = computeIsTlsTerminated(request);
    const probe = evaluateSec1RequestBoundary({
      method: request.method,
      pathname: logicalPath,
      hostHeader: singleHeader(request.headers['host']),
      originHeader: singleHeader(request.headers['origin']),
      secFetchSiteHeader: singleHeader(request.headers['sec-fetch-site']),
      secFetchModeHeader: singleHeader(request.headers['sec-fetch-mode']),
      tailnetHost,
      isTlsTerminated,
      devNoAuth,
      devBindHost: bindHost,
    });
    if (!probe.ok && probe.status === 403) {
      recordAudit(
        buildSecAuditRecord({
          eventClass: 'auth-denial',
          outcome: 'denied',
          code: probe.code,
          actor: 'unauthenticated-caller',
          targetPathDigest: sha256Hex(logicalPath),
        }),
      );
      return jsonResponse(probe.status, { ok: false, code: probe.code, error: probe.reason });
    }
    return undefined;
  };

  // Browser-session & machine Bearer admission gate enforced by @syzygy/http-host BEFORE body read or handler execution!
  const browserSessionGate: NonNullable<DaemonOptions['browserSessionGate']> = ({ request, machineAdmission }) => {
    const logicalPath = toLogicalPath(request.path);
    const isTlsTerminated = computeIsTlsTerminated(request);
    const authenticatedSession = validateBrowserSession(singleHeader(request.headers['cookie']), sessions);
    const rawAuth = singleHeader(request.headers['authorization']);
    const hasAuth = Boolean(rawAuth && rawAuth.trim().length > 0);

    // Delegate the exact token match to @syzygy/http-host's `verifyCredential` result (`machineAdmission`)
    // while keeping every SEC-1/RFC5-3..5/RFC5-8..10 policy decision inside `evaluateSec1RequestBoundary`.
    const syntheticMachineToken = 'verified-by-http-host';
    const syntheticAuthHeader = hasAuth
      ? machineAdmission?.admitted
        ? `Bearer ${syntheticMachineToken}`
        : 'Bearer refused-by-http-host'
      : undefined;

    const sec1 = evaluateSec1RequestBoundary({
      method: request.method,
      pathname: logicalPath,
      hostHeader: singleHeader(request.headers['host']),
      originHeader: singleHeader(request.headers['origin']),
      secFetchSiteHeader: singleHeader(request.headers['sec-fetch-site']),
      secFetchModeHeader: singleHeader(request.headers['sec-fetch-mode']),
      authorizationHeader: syntheticAuthHeader,
      csrfTokenHeader: singleHeader(request.headers['x-orrery-csrf']),
      configuredMachineToken: syntheticMachineToken,
      authenticatedSession,
      tailnetHost,
      isTlsTerminated,
      devNoAuth,
      devBindHost: bindHost,
    });
    if (!sec1.ok) {
      recordAudit(
        buildSecAuditRecord({
          eventClass: 'auth-denial',
          outcome: 'denied',
          code: sec1.code,
          actor: 'unauthenticated-caller',
          targetPathDigest: sha256Hex(logicalPath),
        }),
      );
      return {
        admitted: false,
        response: jsonResponse(sec1.status, { ok: false, code: sec1.code, error: sec1.reason }),
      };
    }
    // RFC5-2 / RFC5-3 strict client-class separation: never expose browser session state on machine-authenticated requests!
    const resolvedClass = sec1.callerClass === 'machine-authenticated' ? 'machine-authenticated' : 'browser-session';
    return {
      admitted: true,
      callerClass: resolvedClass,
      session: resolvedClass === 'browser-session' ? (authenticatedSession ?? undefined) : undefined,
    };
  };

  const callerActor = (ctx: RouteContext): string => ctx.callerClass ?? 'browser-session';
  const sessionOf = (ctx: RouteContext): BrowserSessionRecord | null =>
    (ctx.browserSession as BrowserSessionRecord | undefined) ?? null;

  const renderShellHtml = (ctx: RouteContext): RouteResponse => {
    // Defect (e) closed: NEVER mint browser sessions from query-string ?bootstrap=...
    if (ctx.request.query.has('bootstrap')) {
      recordAudit(
        buildSecAuditRecord({
          eventClass: 'auth-denial',
          outcome: 'denied',
          code: 'rfc5-4-bootstrap-query-forbidden',
          actor: 'browser-launch-url',
        }),
      );
      return jsonResponse(400, {
        ok: false,
        code: 'sec1-bootstrap-query-forbidden',
        error:
          'SEC-1 / RFC5-4 fail-closed: query-string ?bootstrap= session minting is forbidden; submit bootstrapToken via POST /api/auth/session.',
      });
    }
    const htmlPath = resolve(distDir, 'live.html');
    if (!existsSync(htmlPath)) {
      return jsonResponse(503, { error: 'Study UI not built yet. Run: node apps/orrery-study/build-study.mjs' });
    }
    let html = readFileSync(htmlPath, 'utf8');
    // Defect (f) closed: Host-aware mount-prefix rewriting matching apps/three-surface-poc/src/tailnet.ts.
    const effBase = effectiveBasePathForRequest(ctx.request.headers);
    if (effBase) {
      html = html
        .replace('data-orrery-mode="live"', `data-orrery-mode="live" data-orrery-base="${effBase}"`)
        .replace('href="/favicon.ico"', `href="${effBase}/favicon.ico"`)
        .replace('src="/app.js"', `src="${effBase}/app.js"`);
    }
    return textResponse(200, 'text/html; charset=utf-8', html);
  };

  const handlePostStory = (ctx: RouteContext): RouteResponse => {
    const rawBody = ctx.request.rawBody ?? '';
    const logicalPath = toLogicalPath(ctx.request.path);
    const contentType = (singleHeader(ctx.request.headers['content-type']) ?? '').toLowerCase();
    let storyInput: StoryInput;
    let hasProviderGateTrigger = false;
    let requestedProviderId: string | null = null;
    let requestedEndpointUrl: string | null = null;
    let requestedRev = ctx.request.query.get('rev') || ctx.request.query.get('evaluationId') || undefined;

    if (logicalPath === '/api/stories/shorthand' || contentType.startsWith('text/plain')) {
      if (contentType.includes('application/json')) {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawBody || '{}') as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        const hasProvKey = Object.prototype.hasOwnProperty.call(parsed, 'providerId');
        requestedProviderId = typeof parsed['providerId'] === 'string' ? parsed['providerId'] : null;
        requestedEndpointUrl = typeof parsed['endpointUrl'] === 'string' ? parsed['endpointUrl'] : null;
        hasProviderGateTrigger =
          hasProvKey ||
          parsed['requireProvider'] === true ||
          Boolean(requestedEndpointUrl) ||
          Boolean(typeof parsed['model'] === 'string' && parsed['model'].trim());
        if (typeof parsed['evaluationId'] === 'string' || typeof parsed['rev'] === 'string') {
          requestedRev = String(parsed['evaluationId'] || parsed['rev']);
        }
        storyInput = parseStoryShorthand(String(parsed['text'] || ''), {
          title: typeof parsed['title'] === 'string' ? parsed['title'] : undefined,
          summary: typeof parsed['summary'] === 'string' ? parsed['summary'] : undefined,
          author: typeof parsed['author'] === 'string' ? parsed['author'] : undefined,
          model: typeof parsed['model'] === 'string' ? parsed['model'] : undefined,
          baseRevision: typeof parsed['baseRevision'] === 'string' ? parsed['baseRevision'] : undefined,
        });
      } else {
        const hasProvParam = ctx.request.query.has('providerId');
        requestedProviderId = ctx.request.query.get('providerId');
        requestedEndpointUrl = ctx.request.query.get('endpointUrl');
        const modelParam = ctx.request.query.get('model') || undefined;
        hasProviderGateTrigger =
          hasProvParam ||
          ctx.request.query.get('requireProvider') === 'true' ||
          Boolean(requestedEndpointUrl) ||
          Boolean(modelParam && modelParam.trim());
        storyInput = parseStoryShorthand(rawBody, {
          title: ctx.request.query.get('title') || undefined,
          summary: ctx.request.query.get('summary') || undefined,
          author: ctx.request.query.get('author') || undefined,
          model: modelParam,
          baseRevision: ctx.request.query.get('baseRevision') || undefined,
        });
      }
    } else {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawBody || '{}') as Record<string, unknown>;
      } catch {
        return jsonResponse(400, { error: 'Invalid JSON payload' });
      }
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed['steps'])) {
        return jsonResponse(400, { error: 'Story JSON must provide a steps[] array of file:line_number entries.' });
      }
      const hasProvKey = Object.prototype.hasOwnProperty.call(parsed, 'providerId');
      requestedProviderId = typeof parsed['providerId'] === 'string' ? parsed['providerId'] : null;
      requestedEndpointUrl = typeof parsed['endpointUrl'] === 'string' ? parsed['endpointUrl'] : null;
      hasProviderGateTrigger =
        hasProvKey ||
        parsed['requireProvider'] === true ||
        Boolean(requestedEndpointUrl) ||
        Boolean(typeof parsed['model'] === 'string' && parsed['model'].trim());
      if (typeof parsed['evaluationId'] === 'string' || typeof parsed['rev'] === 'string') {
        requestedRev = String(parsed['evaluationId'] || parsed['rev']);
      }
      if (Array.isArray(parsed['steps']) && (parsed['steps'] as unknown[]).length > MAX_STEPS) {
        return jsonResponse(400, { error: `Story exceeds maximum of ${MAX_STEPS} steps.` });
      }
      storyInput = {
        id: typeof parsed['id'] === 'string' ? parsed['id'] : undefined,
        title: typeof parsed['title'] === 'string' && parsed['title'].trim() ? parsed['title'].trim() : 'LLM Source Story',
        summary: typeof parsed['summary'] === 'string' ? parsed['summary'] : undefined,
        author: typeof parsed['author'] === 'string' ? parsed['author'] : 'llm-agent',
        model: typeof parsed['model'] === 'string' ? parsed['model'] : undefined,
        baseRevision: typeof parsed['baseRevision'] === 'string' ? parsed['baseRevision'] : undefined,
        steps: parsed['steps'] as StoryInput['steps'],
        edges: Array.isArray(parsed['edges']) ? (parsed['edges'] as StoryInput['edges']) : undefined,
      };
    }

    if (hasProviderGateTrigger) {
      const sec2 = evaluateSec2EgressBoundary(
        {
          providerId: requestedProviderId,
          endpointUrl: requestedEndpointUrl,
          purpose: 'story-inference',
          contentClass: 'story-prompt',
          payloadText: rawBody,
          projectId: snapshot.projectId,
          actor: callerActor(ctx),
        },
        declaredProviders,
      );
      recordAudit(sec2.auditRecord);
      if (!sec2.ok) {
        return jsonResponse(sec2.status, {
          ok: false,
          code: sec2.code,
          epistemicLabel: sec2.epistemicLabel,
          unknownReason: sec2.unknownReason,
          error: sec2.reason,
        });
      }
    }

    if (!storyInput.steps || storyInput.steps.length === 0) {
      return jsonResponse(400, { error: 'Story contained zero parseable file:line_number steps.' });
    }
    if (storyInput.steps.length > MAX_STEPS) {
      return jsonResponse(400, { error: `Story exceeds maximum of ${MAX_STEPS} steps.` });
    }

    const boundSnap = resolveSnapshotForRequest(requestedRev);
    if (!boundSnap) {
      return jsonResponse(404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD (RFC9-53).' });
    }
    const proj = currentProjection(undefined, boundSnap);
    const rendered = compileStory(boundSnap, proj, storyInput);
    const sanitizedInput = sanitizeStoryInputForStorage(storyInput, rendered);
    setBoundedStory(rendered.id, {
      input: sanitizedInput,
      boundRevision: requestedRev ? authoritativeRevisionFor(boundSnap) : null,
      boundAsOfInstant: requestedRev ? boundSnap.evaluation.asOfInstant : null,
    });
    activeStoryId = rendered.id;
    const nextOv = bumpOverlayVersion();
    broadcastSse('story', {
      contextVersion,
      overlayVersion: nextOv,
      projectId: snapshot.projectId,
      activeStoryId,
      input: sanitizedInput,
      rendered,
    });
    return ctxJson(201, { ok: true, contextVersion, overlayVersion: nextOv, activeStoryId, rendered });
  };

  const allRoutes: Route<CredentialClass>[] = [
    // --- Closed unauthenticated surface (RFC5-5; Host/TLS/Origin enforced by preRouteGate) ---
    // Body stays strictly closed (zero portfolio data); opaque per-process nonce header prevents cross-instance port confusion (`Codex M5`).
    {
      method: 'GET',
      path: routePath('/api/liveness'),
      credentialClass: 'human-open',
      handle: () =>
        jsonResponse(200, { ok: true, service: 'syzygy-map-surface' }, { 'x-orrery-daemon-nonce': daemonNonce }),
    },
    {
      method: 'POST',
      path: routePath('/api/auth/session'),
      credentialClass: 'human-open',
      maxBodyBytes: 4 * 1024,
      handle: (ctx) => {
        // Defect (d) closed (RFC5-2): machine Bearer credentials NEVER mint browser sessions!
        const authHdr = singleHeader(ctx.request.headers['authorization'])?.trim() ?? '';
        if (authHdr.length > 0) {
          recordAudit(
            buildSecAuditRecord({
              eventClass: 'auth-denial',
              outcome: 'denied',
              code: 'rfc5-2-machine-credential-cannot-mint-session',
              actor: 'session-bootstrap-caller',
            }),
          );
          return jsonResponse(401, {
            ok: false,
            code: 'sec1-invalid-bootstrap',
            error: 'SEC-1 / RFC5-2 fail-closed: machine Authorization credentials cannot mint browser sessions.',
          });
        }
        const rawBody = ctx.request.rawBody ?? '';
        let parsed: Record<string, unknown> = {};
        if (rawBody.trim()) {
          try {
            parsed = JSON.parse(rawBody) as Record<string, unknown>;
          } catch {
            return jsonResponse(400, { ok: false, error: 'Invalid JSON payload.' });
          }
        }
        const candidateToken = typeof parsed['bootstrapToken'] === 'string' ? parsed['bootstrapToken'].trim() : '';
        if (candidateToken.length > 0 && machineTokenMatcher(candidateToken)) {
          recordAudit(
            buildSecAuditRecord({
              eventClass: 'auth-denial',
              outcome: 'denied',
              code: 'rfc5-2-machine-credential-cannot-mint-session',
              actor: 'session-bootstrap-caller',
            }),
          );
          return jsonResponse(401, {
            ok: false,
            code: 'sec1-invalid-bootstrap',
            error: 'SEC-1 / RFC5-2 fail-closed: machine auth token cannot be used as a browser session bootstrap token.',
          });
        }
        const validBootstrap = candidateToken.length > 0 && constantTimeEquals(candidateToken, bootstrapToken);
        if (!validBootstrap) {
          recordAudit(
            buildSecAuditRecord({
              eventClass: 'auth-denial',
              outcome: 'denied',
              code: 'rfc5-4-invalid-bootstrap-token',
              actor: 'session-bootstrap-caller',
            }),
          );
          return jsonResponse(401, {
            ok: false,
            code: 'sec1-invalid-bootstrap',
            error: 'Invalid owner session bootstrap credential.',
          });
        }
        // Defect (a) closed: Host-aware mount-scoped cookie Path & Secure on HTTPS/TLS!
        const cookiePath = cookiePathForRequest(ctx.request.headers);
        const isSecure = computeIsTlsTerminated(ctx.request);
        const minted = mintBrowserSession('owner-attended-bootstrap', cookiePath, isSecure);
        return jsonResponse(
          200,
          {
            ok: true,
            authenticated: true,
            csrfToken: minted.record.csrfToken,
            expiresAt: new Date(minted.record.expiresAtMs).toISOString(),
          },
          { 'set-cookie': minted.setCookie },
        );
      },
    },
    ...(routePrefix
      ? [
          {
            method: 'GET' as const,
            path: routePrefix,
            credentialClass: 'human-open' as const,
            handle: renderShellHtml,
          },
        ]
      : []),
    {
      method: 'GET',
      path: routePath('/'),
      credentialClass: 'human-open',
      handle: renderShellHtml,
    },
    {
      method: 'GET',
      path: routePath('/index.html'),
      credentialClass: 'human-open',
      handle: renderShellHtml,
    },
    {
      method: 'GET',
      path: routePath('/favicon.ico'),
      credentialClass: 'human-open',
      handle: () =>
        textResponse(
          200,
          'image/svg+xml; charset=utf-8',
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#27688a"/><path d="M8 22V12l8-4 8 4v10l-8 4z" fill="#f2efe9"/></svg>`,
        ),
    },
    {
      method: 'GET',
      path: routePath('/app.js'),
      credentialClass: 'human-open',
      handle: () => {
        const jsPath = resolve(distDir, 'app.js');
        if (!existsSync(jsPath)) {
          return jsonResponse(404, { error: 'app.js not found' });
        }
        return textResponse(200, 'application/javascript; charset=utf-8', readFileSync(jsPath, 'utf8'));
      },
    },

    // --- Authenticated routes (strictly browser-session cookie OR machine Bearer via @syzygy/http-host) ---
    {
      method: 'GET',
      path: routePath('/api/auth/session'),
      credentialClass: 'browser-session',
      handle: (ctx) => {
        const sess = sessionOf(ctx);
        if (sess) {
          return jsonResponse(200, {
            ok: true,
            authenticated: true,
            callerClass: 'browser-session',
            csrfToken: sess.csrfToken,
            expiresAt: new Date(sess.expiresAtMs).toISOString(),
          });
        }
        return jsonResponse(200, {
          ok: true,
          authenticated: true,
          ...(devNoAuth ? { devNoAuth: true } : {}),
          callerClass: callerActor(ctx),
        });
      },
    },
    {
      method: 'DELETE',
      path: routePath('/api/auth/session'),
      credentialClass: 'browser-session',
      handle: (ctx) => {
        const sess = sessionOf(ctx);
        const revokedIds = new Set<string>();
        let revokedCount = 0;
        if (sess) {
          sessions.set(sess.sessionId, { ...sess, revoked: true });
          revokedIds.add(sess.sessionId);
          revokedCount += 1;
        } else {
          for (const [sid, rec] of sessions.entries()) {
            if (!rec.revoked) {
              sessions.set(sid, { ...rec, revoked: true });
              revokedIds.add(sid);
              revokedCount += 1;
            }
          }
        }
        // Terminate any active SSE streams bound to revoked browser sessions immediately (SEC-1 / RFC5-4).
        for (const [res, boundSid] of sseClients.entries()) {
          if (boundSid && revokedIds.has(boundSid)) {
            sseClients.delete(res);
            try {
              res.end();
            } catch {
              // Ignore write-after-close
            }
          }
        }
        recordAudit(
          buildSecAuditRecord({
            eventClass: 'session-revoke',
            outcome: 'allowed',
            code: 'rfc5-4-session-revoked',
            actor: callerActor(ctx),
          }),
        );
        // Defect (a) closed: Host-aware mount-scoped cookie Path + Secure on revoke matching mint!
        const cookiePath = cookiePathForRequest(ctx.request.headers);
        const isSecure = computeIsTlsTerminated(ctx.request);
        const clearParts = ['orrery_session=', 'HttpOnly', 'SameSite=Strict', `Path=${cookiePath}`, 'Max-Age=0'];
        if (isSecure) clearParts.push('Secure');
        return jsonResponse(200, { ok: true, revoked: true, revokedCount }, { 'set-cookie': clearParts.join('; ') });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/health'),
      credentialClass: 'browser-session',
      handle: () =>
        jsonResponse(200, {
          ok: true,
          instanceName,
          instanceSlug,
          instanceHostname,
          projectId: snapshot.projectId,
          projectName: snapshot.projectName,
          snapshotRevision: snapshot.evaluation.snapshotRevision,
          asOfInstant: snapshot.evaluation.asOfInstant,
          exposureMode: exposurePolicy.mode,
          devNoAuth,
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
        }),
    },
    {
      method: 'POST',
      path: routePath('/api/instances/refresh-notify'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_BODY_BYTES,
      handle: (ctx) => {
        const actor = callerActor(ctx);
        // Verify optional caller-declared instanceName / instanceSlug matches THIS daemon before reloading (`Codex M5`).
        let parsedReqBody: Record<string, unknown> | null = null;
        if (ctx.request.rawBody && ctx.request.rawBody.trim()) {
          try {
            const reqBody = JSON.parse(ctx.request.rawBody) as Record<string, unknown>;
            parsedReqBody = reqBody;
            const expectedName = typeof reqBody['instanceName'] === 'string' ? reqBody['instanceName'].trim() : '';
            const expectedSlug = typeof reqBody['instanceSlug'] === 'string' ? reqBody['instanceSlug'].trim() : '';
            if ((expectedName && expectedName !== instanceName) || (expectedSlug && expectedSlug !== instanceSlug)) {
              return jsonResponse(409, {
                ok: false,
                code: 'instance-identity-mismatch',
                error: `Refresh notification rejected: caller targeted "${safeBoundaryEcho(expectedName || expectedSlug)}", but this daemon serves "${safeBoundaryEcho(instanceName)}".`,
              });
            }
          } catch {
            // Allow empty/non-JSON notify bodies for backwards compatibility with simple curl triggers
          }
        }
        const backupSnapshotPath = snapshotPath;
        const backupRawSnap = rawSnapshot;
        const backupRawTl = rawTimelapse;
        const backupTimelapsePath = timelapsePath;
        const backupClassifierPath = classifierPath;
        const backupLoadedGenerationId = loadedGenerationId;
        const backupLoadedFromInstanceDisk = loadedFromInstanceDisk;
        const backupActiveCls = activeClassifierSpec;
        const backupDefaultCls = defaultClassifierSpec;
        const backupSourceProvider = sourceProvider;
        const backupActiveTargetRepo = activeTargetRepo;
        try {
          // Reload atomic generation snapshotPath, timelapsePath, AND classifierPath as a single unit from instanceManifestPath
          // (`Codex M4 + Simpl #2`, `Claude`).
          let effectiveSnapPath = snapshotPath;
          let effectiveTlPath = timelapsePath;
          let effectiveClassifierPath = classifierPath;
          let effectiveCommittedClassifierPath: string | undefined;
          let timelapseExplicitlyDisabled = false;
          let manifestFreshness: 'fresh' | 'stale' | 'broken' | 'superseded' | null = null;
          let manifestFreshnessReason: string | null = null;
          let manifestGenerationId: string | null = null;
          let manifestRequiresClassifier = false;
          if (instanceManifestPath && existsSync(instanceManifestPath)) {
            const manifestDir = dirname(instanceManifestPath);
            const resolveConfinedManifestPath = (rawRel: string, label: string, mustExist: boolean): string => {
              const cand = resolve(manifestDir, rawRel.trim());
              const lexRel = relative(resolve(manifestDir), cand);
              const lexConfined = lexRel === '' || (lexRel !== '..' && !lexRel.startsWith(`..${sep}`) && !isAbsolute(lexRel));
              if (!lexConfined || (existsSync(cand) && !isConfinedPath(cand, manifestDir))) {
                throw new Error(`Manifest ${label} escapes instance directory.`);
              }
              if (mustExist && !existsSync(cand)) {
                throw new Error(`Manifest ${label} is missing.`);
              }
              return cand;
            };
            const mf = JSON.parse(readFileSync(instanceManifestPath, 'utf8')) as {
              snapshotPath?: string;
              timelapsePath?: string;
              classifierPath?: string | null;
              committedClassifierPath?: string | null;
              generationId?: string | null;
              freshness?: 'fresh' | 'stale' | 'broken' | 'superseded';
              freshnessReason?: string | null;
            };
            let manifestExplicitlyClearedClassifier = false;
            if (typeof mf.generationId === 'string' && mf.generationId.trim()) {
              manifestGenerationId = mf.generationId.trim();
            }
            if (typeof mf.classifierPath === 'string' && mf.classifierPath.trim()) {
              manifestRequiresClassifier = true;
              effectiveClassifierPath = resolveConfinedManifestPath(mf.classifierPath, 'classifierPath', false);
            } else if ('classifierPath' in mf) {
              effectiveClassifierPath = undefined;
              if (mf.classifierPath === null || mf.classifierPath === '') {
                manifestExplicitlyClearedClassifier = true;
              }
            }
            if (
              !manifestExplicitlyClearedClassifier &&
              typeof mf.committedClassifierPath === 'string' &&
              mf.committedClassifierPath.trim()
            ) {
              effectiveCommittedClassifierPath = resolveConfinedManifestPath(
                mf.committedClassifierPath,
                'committedClassifierPath',
                false,
              );
            } else if (manifestExplicitlyClearedClassifier) {
              // Explicit `classifierPath: null` clears classification even if a legacy `committedClassifierPath` remained (`Codex R5 F13`)!
              effectiveCommittedClassifierPath = undefined;
            }
            if (mf.freshness && VALID_FRESHNESS_STATES.has(mf.freshness)) {
              manifestFreshness = mf.freshness;
            }
            if (typeof mf.freshnessReason === 'string' && mf.freshnessReason.trim()) {
              manifestFreshnessReason = mf.freshnessReason.trim();
            }
            if (typeof mf.snapshotPath === 'string' && mf.snapshotPath.trim()) {
              effectiveSnapPath = resolveConfinedManifestPath(mf.snapshotPath, 'snapshotPath', true);
            }
            if (typeof mf.timelapsePath === 'string' && mf.timelapsePath.trim()) {
              effectiveTlPath = resolveConfinedManifestPath(mf.timelapsePath, 'timelapsePath', true);
            } else if ('timelapsePath' in mf) {
              effectiveTlPath = undefined;
              timelapseExplicitlyDisabled = true;
            }
          }

          const tryLoadSafeClassifierFromDisk = (clsPath: string | undefined): DomainClassifierSpec | null => {
            if (!clsPath || !existsSync(clsPath)) return null;
            try {
              const rawDiskSpec = JSON.parse(readFileSync(clsPath, 'utf8')) as unknown;
              const checked = validateDomainClassifierSpec(rawDiskSpec);
              if (!checked.ok) return null;
              const screenedCls = screenClassifierSpecAtIngest(checked.spec);
              return screenedCls.hadSecretRedaction ? null : screenedCls.spec;
            } catch {
              return null;
            }
          };

          // Broken-refresh freshness invalidation (`Codex M4`, `Claude`):
          // Reload disk generation whenever a foreign project is active, an injected snapshot replaced disk state
          // (`!loadedFromInstanceDisk`), OR disk generation/paths changed — loading the new generation's
          // `committedClassifierPath` rather than retaining a preceding generation's classifier!
          const bodyMarkedBroken = parsedReqBody?.['freshness'] === 'broken';
          const bodyGenId =
            typeof parsedReqBody?.['generationId'] === 'string' && parsedReqBody['generationId'].trim()
              ? parsedReqBody['generationId'].trim()
              : null;
          const staleDelayedBroken =
            manifestFreshness === 'fresh' &&
            bodyMarkedBroken &&
            Boolean(instanceManifestPath && existsSync(instanceManifestPath)) &&
            (!bodyGenId || (manifestGenerationId !== null && bodyGenId !== manifestGenerationId));
          const bodyBrokenReason =
            typeof parsedReqBody?.['freshnessReason'] === 'string' && parsedReqBody['freshnessReason'].trim()
              ? parsedReqBody['freshnessReason'].trim()
              : null;
          if (manifestFreshness === 'broken' || (bodyMarkedBroken && !staleDelayedBroken)) {
            const brokenReason = manifestFreshnessReason ?? bodyBrokenReason;
            const foreignProjectActive = rawSnapshot.projectId !== initialProjectId;
            const diskGenerationDiffers =
              Boolean(manifestGenerationId && loadedGenerationId && manifestGenerationId !== loadedGenerationId) ||
              effectiveSnapPath !== snapshotPath ||
              effectiveTlPath !== timelapsePath;
            if (foreignProjectActive || !loadedFromInstanceDisk || diskGenerationDiffers) {
              const instanceLastGood = screenSnapshotAtIngest(
                JSON.parse(readFileSync(effectiveSnapPath, 'utf8')) as OrrerySnapshot,
              );
              instanceBaseSourceLabel = instanceLastGood.evaluation.sourceLabel;
              const restoredBrokenSnap: OrrerySnapshot = {
                ...instanceLastGood,
                evaluation: {
                  ...instanceLastGood.evaluation,
                  freshness: 'broken',
                  ...(brokenReason
                    ? { sourceLabel: safeBoundaryEcho(`${instanceBaseSourceLabel} (${brokenReason})`) }
                    : {}),
                },
              };
              const restoredTl: TimelapseDatasetLike | null = timelapseExplicitlyDisabled
                ? null
                : effectiveTlPath && existsSync(effectiveTlPath)
                  ? screenTimelapseAtIngest(JSON.parse(readFileSync(effectiveTlPath, 'utf8')) as TimelapseDatasetLike)
                  : committedInstanceTimelapse;
              // Prefer the target generation's own classifier; NEVER inherit a prior generation's classifier
              // onto a different broken generation when the new generation's committed & editable copies are missing/invalid (`Codex M4`, `Claude`)!
              const restoredFromDisk =
                tryLoadSafeClassifierFromDisk(effectiveCommittedClassifierPath) ??
                tryLoadSafeClassifierFromDisk(effectiveClassifierPath);
              const manifestExplicitlyClearsClassifier =
                Boolean(manifestRequiresClassifier === false && !effectiveClassifierPath && !effectiveCommittedClassifierPath);
              const restoredClassifier =
                restoredFromDisk ??
                (diskGenerationDiffers || manifestRequiresClassifier || manifestExplicitlyClearsClassifier
                  ? null
                  : (defaultClassifierSpec ?? committedInstanceDefaultClassifier));
              classifierPath = effectiveCommittedClassifierPath ?? effectiveClassifierPath;
              commitProjectContextTransition({
                rawSnapshot: restoredBrokenSnap,
                activeClassifierSpec: restoredClassifier,
                snapshotPath: effectiveSnapPath,
                timelapsePath: effectiveTlPath,
                updateTimelapse: true,
                rawTimelapse: restoredTl,
                updateDefaultClassifier: true,
                restoreInitialTargetRepo: true,
                updateCommittedInstance: true,
                fromInstanceDisk: true,
              });
              if (manifestGenerationId) loadedGenerationId = manifestGenerationId;
            } else {
              const brokenRawSnap: OrrerySnapshot = {
                ...rawSnapshot,
                evaluation: {
                  ...rawSnapshot.evaluation,
                  freshness: 'broken',
                  ...(brokenReason
                    ? { sourceLabel: safeBoundaryEcho(`${instanceBaseSourceLabel} (${brokenReason})`) }
                    : { sourceLabel: instanceBaseSourceLabel }),
                },
              };
              rawSnapshot = brokenRawSnap;
              contextVersion += 1;
              rebuildClassifiedState();
              if (manifestGenerationId) loadedGenerationId = manifestGenerationId;
            }
            const refreshedAt = new Date().toISOString();
            recordAudit(
              buildSecAuditRecord({
                eventClass: 'write-allow',
                outcome: 'allowed',
                code: 'req016-instance-refresh-broken-notified',
                actor,
                payloadDigest: sha256Hex(`${instanceName}:broken:${refreshedAt}`),
              }),
            );
            const payload = {
              ok: true,
              contextVersion,
              ...(loadedGenerationId ? { generationId: loadedGenerationId } : {}),
              instanceName,
              instanceSlug,
              projectId: snapshot.projectId,
              snapshotRevision: snapshot.evaluation.snapshotRevision,
              loadedSnapshotRevision: snapshot.evaluation.snapshotRevision,
              loadedSnapshotFullSha: snapshot.evaluation.snapshotFullSha ?? null,
              asOfInstant: snapshot.evaluation.asOfInstant,
              freshness: snapshot.evaluation.freshness,
              freshnessReason: brokenReason ? safeBoundaryEcho(brokenReason) : null,
              gitHistoryFidelity: rawTimelapse?.gitHistoryFidelity ?? snapshot.evaluation.gitHistoryFidelity ?? null,
              capturedCommits: rawTimelapse?.frames?.length ?? 0,
              totalCommits: rawTimelapse?.totalCommits ?? rawTimelapse?.frames?.length ?? 0,
              refreshedAt,
            };
            broadcastSse('snapshot-refreshed', payload);
            return ctxJson(200, payload);
          }

          const rawDiskSnap = screenSnapshotAtIngest(JSON.parse(readFileSync(effectiveSnapPath, 'utf8')) as OrrerySnapshot);
          instanceBaseSourceLabel = rawDiskSnap.evaluation.sourceLabel;
          const nextRawSnap = applyManifestFreshness(rawDiskSnap);
          const nextRawTimelapse: TimelapseDatasetLike | null = timelapseExplicitlyDisabled
            ? null
            : effectiveTlPath && existsSync(effectiveTlPath)
              ? screenTimelapseAtIngest(JSON.parse(readFileSync(effectiveTlPath, 'utf8')) as TimelapseDatasetLike)
              : null;
          let nextClassifier: DomainClassifierSpec | null = activeClassifierSpec;
          if (effectiveClassifierPath && existsSync(effectiveClassifierPath)) {
            const rawDiskSpec = JSON.parse(readFileSync(effectiveClassifierPath, 'utf8')) as unknown;
            const checked = validateDomainClassifierSpec(rawDiskSpec);
            if (!checked.ok) {
              recordAudit(
                buildSecAuditRecord({
                  eventClass: 'write-denial',
                  outcome: 'denied',
                  code: 'req016-instance-refresh-invalid-classifier',
                  actor,
                  payloadDigest: sha256Hex(`${instanceName}:invalid-classifier`),
                }),
              );
              return jsonResponse(400, {
                ok: false,
                error: safeBoundaryEcho(`RFC9-55 fail-closed: ${checked.error}`),
              });
            }
            const screenedCls = screenClassifierSpecAtIngest(checked.spec);
            if (screenedCls.hadSecretRedaction) {
              recordAudit(
                buildSecAuditRecord({
                  eventClass: 'write-denial',
                  outcome: 'denied',
                  code: 'sec5-classifier-secret-blocked',
                  actor,
                  payloadDigest: sha256Hex(`${instanceName}:secret-classifier`),
                }),
              );
              return jsonResponse(400, {
                ok: false,
                code: 'sec5-classifier-secret-blocked',
                error: 'SEC-5 fail-closed: refreshed classifier specification failed secret screening.',
              });
            }
            nextClassifier = screenedCls.spec;
          } else if (effectiveClassifierPath && manifestRequiresClassifier) {
            // Required classifier referenced by manifest is missing on disk (`Codex R2-1 M6`) -> fail closed!
            return jsonResponse(400, {
              ok: false,
              code: 'req016-missing-required-classifier',
              error: 'RFC9-55 fail-closed: required instance classifier file is missing on disk.',
            });
          } else if (!effectiveClassifierPath && !effectiveCommittedClassifierPath) {
            // Manifest explicitly cleared `classifierPath: null` -> do not silently retain prior classifier (`agy R4 note`).
            nextClassifier = null;
          }
          // Transactional project-context transition (`Codex M2 / D3`, `Codex Simplification #5`, `agy R2-2 M1`)
          classifierPath = effectiveClassifierPath;
          if (manifestGenerationId) loadedGenerationId = manifestGenerationId;
          commitProjectContextTransition({
            rawSnapshot: nextRawSnap,
            activeClassifierSpec: nextClassifier,
            snapshotPath: effectiveSnapPath,
            timelapsePath: effectiveTlPath,
            updateTimelapse: true,
            rawTimelapse: nextRawTimelapse,
            updateDefaultClassifier: true,
            restoreInitialTargetRepo: true,
            updateCommittedInstance: true,
            fromInstanceDisk: true,
          });
          const refreshedAt = new Date().toISOString();
          recordAudit(
            buildSecAuditRecord({
              eventClass: 'write-allow',
              outcome: 'allowed',
              code: 'req016-instance-refresh-notified',
              actor,
              payloadDigest: sha256Hex(`${instanceName}:${snapshot.evaluation.snapshotRevision}:${refreshedAt}`),
            }),
          );
          const payload = {
            ok: true,
            contextVersion,
            ...(loadedGenerationId ? { generationId: loadedGenerationId } : {}),
            instanceName,
            instanceSlug,
            projectId: snapshot.projectId,
            snapshotRevision: snapshot.evaluation.snapshotRevision,
            loadedSnapshotRevision: snapshot.evaluation.snapshotRevision,
            loadedSnapshotFullSha: snapshot.evaluation.snapshotFullSha ?? null,
            asOfInstant: snapshot.evaluation.asOfInstant,
            freshness: snapshot.evaluation.freshness,
            gitHistoryFidelity: rawTimelapse?.gitHistoryFidelity ?? snapshot.evaluation.gitHistoryFidelity ?? null,
            capturedCommits: rawTimelapse?.frames?.length ?? 0,
            totalCommits: rawTimelapse?.totalCommits ?? rawTimelapse?.frames?.length ?? 0,
            refreshedAt,
          };
          broadcastSse('snapshot-refreshed', payload);
          return ctxJson(200, payload);
        } catch (err) {
          snapshotPath = backupSnapshotPath;
          timelapsePath = backupTimelapsePath;
          classifierPath = backupClassifierPath;
          loadedGenerationId = backupLoadedGenerationId;
          loadedFromInstanceDisk = backupLoadedFromInstanceDisk;
          rawSnapshot = backupRawSnap;
          rawTimelapse = backupRawTl;
          activeClassifierSpec = backupActiveCls;
          defaultClassifierSpec = backupDefaultCls;
          sourceProvider = backupSourceProvider;
          activeTargetRepo = backupActiveTargetRepo;
          try {
            rebuildClassifiedState();
          } catch {
            // Backup state preserved
          }
          recordAudit(
            buildSecAuditRecord({
              eventClass: 'write-denial',
              outcome: 'denied',
              code: 'req016-instance-refresh-failed',
              actor,
              payloadDigest: sha256Hex(`${instanceName}:refresh-error`),
            }),
          );
          return jsonResponse(500, {
            ok: false,
            error: safeBoundaryEcho(
              `Instance refresh reload failed (last-good state preserved): ${err instanceof Error ? err.message : 'reload error'}`,
            ),
          });
        }
      },
    },
    {
      method: 'GET',
      path: routePath('/api/authority'),
      credentialClass: 'browser-session',
      handle: () =>
        jsonResponse(200, {
          ok: true,
          exposureMode: exposurePolicy.mode,
          devNoAuth,
          declaredProviders,
          ownedRepositories,
          storageBoundaries: {
            sessionLocal: '.syzygy/local/',
            governedMap: '.syzygy/map/',
          },
        }),
    },
    {
      method: 'GET',
      path: routePath('/api/snapshot'),
      credentialClass: 'browser-session',
      handle: () => ctxJson(200, snapshot),
    },
    {
      method: 'POST',
      path: routePath('/api/snapshots'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_SNAPSHOT_BODY_BYTES,
      handle: (ctx) => {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(ctx.request.rawBody || '{}') as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        const rawCand = (parsed['snapshot'] ?? parsed) as Partial<OrrerySnapshot>;
        if (!rawCand || typeof rawCand !== 'object' || !Array.isArray(rawCand.files) || !Array.isArray(rawCand.capabilities)) {
          return jsonResponse(400, { error: 'Snapshot payload must include files[] and capabilities[].' });
        }
        const candSnap = screenSnapshotAtIngest(rawCand as OrrerySnapshot);
        let effectiveSnap = candSnap;
        let candClassifier: DomainClassifierSpec | null = null;
        let candDigest: string | null = null;
        let candWarnings: string[] = [];
        if (parsed['classifier']) {
          const checked = validateDomainClassifierSpec(parsed['classifier']);
          if (!checked.ok) {
            return jsonResponse(400, {
              ok: false,
              ...(checked.error.includes('SEC-5') ? { code: 'sec5-classifier-secret-blocked' } : {}),
              error: checked.error,
              guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
            });
          }
          const screenedCls = screenClassifierSpecAtIngest(checked.spec);
          if (screenedCls.hadSecretRedaction) {
            return jsonResponse(400, {
              ok: false,
              code: 'sec5-classifier-secret-blocked',
              error: 'SEC-5 fail-closed: classifier specification failed secret screening.',
              guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
            });
          }
          const applied = applyDeterministicClassifier(candSnap, screenedCls.spec, {
            minBar: minClassificationBar,
            enforceBar: true,
          });
          if (!applied.ok) {
            return jsonResponse(422, {
              ok: false,
              error: applied.error,
              guidance: applied.guidance,
              coverage: applied.coverage,
              tabularRows: buildClassifierTabularRows(applied.coverage, screenedCls.spec),
              warnings: [...checked.warnings, ...applied.warnings],
              starterRuleSuggestions: applied.starterRuleSuggestions,
            });
          }
          effectiveSnap = applied.snapshot;
          candClassifier = screenedCls.spec;
          candDigest = applied.coverage.classifierDigest;
          candWarnings = [...checked.warnings, ...applied.warnings];
        }
        commitProjectContextTransition({
          rawSnapshot: candSnap,
          activeClassifierSpec: candClassifier,
          effectiveSnapshotOverride: effectiveSnap,
          fromInstanceDisk: false,
        });
        classificationCoverage = evaluateClassificationCoverage(
          snapshot,
          minClassificationBar,
          candClassifier ? { id: candClassifier.id, kind: candClassifier.kind, digest: candDigest } : undefined,
        );
        classifierWarnings = candWarnings;
        broadcastSse('classifier', {
          contextVersion,
          projectId: snapshot.projectId,
          instanceName: activeInstanceName(),
          minClassificationBar,
          classifier: activeClassifierSpec,
          hasDefaultClassifier: Boolean(defaultClassifierSpec),
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
        });
        return ctxJson(201, {
          ok: true,
          contextVersion,
          projectId: snapshot.projectId,
          snapshotRevision: snapshot.evaluation?.snapshotRevision,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
        });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/classifier'),
      credentialClass: 'browser-session',
      handle: () =>
        ctxJson(200, {
          contextVersion,
          minClassificationBar,
          classifier: activeClassifierSpec,
          hasDefaultClassifier: Boolean(defaultClassifierSpec),
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
          guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
          starterRuleSuggestions: classificationCoverage.meetsBar ? [] : suggestStarterRulesForGaps(classificationCoverage),
        }),
    },
    {
      method: 'PUT',
      path: routePath('/api/settings/classification-bar'),
      credentialClass: 'browser-session',
      maxBodyBytes: 4 * 1024,
      handle: (ctx) => {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(ctx.request.rawBody || '{}') as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        const rawVal = parsed['minBar'] ?? parsed['minClassificationBar'];
        const barCheck = evaluateVis4CoverageBarUpdate({
          currentMinBar: minClassificationBar,
          requestedMinBar: rawVal,
          adoptionRef: typeof parsed['adoptionRef'] === 'string' ? parsed['adoptionRef'] : null,
          recordedAdoptionRefs: recordedAdoptionRefs.length > 0 ? recordedAdoptionRefs : undefined,
        });
        if (!barCheck.ok) {
          recordAudit(
            buildSecAuditRecord({
              eventClass: 'write-denial',
              outcome: 'denied',
              code: barCheck.code,
              actor: callerActor(ctx),
            }),
          );
          return jsonResponse(barCheck.status, {
            ok: false,
            code: barCheck.code,
            error: barCheck.reason,
            minClassificationBar: barCheck.retainedMinBar,
          });
        }
        publishClassifiedState(activeClassifierSpec, {
          minBar: barCheck.nextMinBar,
          adoptionRef: barCheck.adoptionRef,
        });
        recordAudit(
          buildSecAuditRecord({
            eventClass: 'write-allow',
            outcome: 'allowed',
            code: 'vis4-coverage-bar-updated',
            actor: callerActor(ctx),
            payloadDigest: sha256Hex(`${barCheck.adoptionRef}:${minClassificationBar}`),
          }),
        );
        return ctxJson(200, {
          ok: true,
          contextVersion,
          minClassificationBar,
          adoptionRef: barCheck.adoptionRef,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
        });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/classifier'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_BODY_BYTES,
      handle: (ctx) => {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(ctx.request.rawBody || '{}') as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        if (parsed['mode'] === 'header-only') {
          publishClassifiedState(null);
          return ctxJson(200, {
            ok: true,
            contextVersion,
            mode: 'header-only',
            minClassificationBar,
            coverage: classificationCoverage,
            tabularRows: buildClassifierTabularRows(classificationCoverage, null),
            guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
            starterRuleSuggestions: classificationCoverage.meetsBar ? [] : suggestStarterRulesForGaps(classificationCoverage),
          });
        }
        if (parsed['mode'] === 'default-rules' && defaultClassifierSpec) {
          publishClassifiedState(defaultClassifierSpec);
          return ctxJson(200, {
            ok: true,
            contextVersion,
            mode: 'default-rules',
            minClassificationBar,
            classifier: activeClassifierSpec,
            coverage: classificationCoverage,
            tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
            warnings: classifierWarnings,
          });
        }

        const checked = validateDomainClassifierSpec(parsed);
        if (!checked.ok) {
          return jsonResponse(400, {
            ok: false,
            ...(checked.error.includes('SEC-5') ? { code: 'sec5-classifier-secret-blocked' } : {}),
            error: checked.error,
            guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
          });
        }
        const screenedCls = screenClassifierSpecAtIngest(checked.spec);
        if (screenedCls.hadSecretRedaction) {
          return jsonResponse(400, {
            ok: false,
            code: 'sec5-classifier-secret-blocked',
            error: 'SEC-5 fail-closed: classifier specification failed secret screening.',
            guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
          });
        }
        const applied = applyDeterministicClassifier(rawSnapshot, screenedCls.spec, {
          minBar: minClassificationBar,
          enforceBar: true,
        });
        const allWarnings = [...checked.warnings, ...applied.warnings];
        if (!applied.ok) {
          return jsonResponse(422, {
            ok: false,
            error: applied.error,
            guidance: applied.guidance,
            coverage: applied.coverage,
            tabularRows: buildClassifierTabularRows(applied.coverage, screenedCls.spec),
            warnings: allWarnings,
            starterRuleSuggestions: applied.starterRuleSuggestions,
          });
        }

        let persistenceReceipt: Record<string, unknown> | null = null;
        if (parsed['persist'] && typeof parsed['persist'] === 'object') {
          const p = parsed['persist'] as Record<string, unknown>;
          if (p['storageScope'] !== undefined && p['storageScope'] !== 'governed-map') {
            return jsonResponse(403, {
              ok: false,
              code: 'vis6-storage-boundary-violation',
              targetUnchanged: true,
              error: 'VIS-5 / RFC9-55 fail-closed: governed classifier packages may only persist under governed-map (.syzygy/map/**).',
            });
          }
          const targetRepoId =
            typeof p['targetRepoId'] === 'string' && p['targetRepoId'].trim() ? p['targetRepoId'].trim() : snapshot.projectId;
          const targetPath =
            typeof p['targetPath'] === 'string' ? p['targetPath'] : `.syzygy/map/classifiers/${screenedCls.spec.id}.json`;
          const canonicalLookup = normalizeRepoPath(targetPath);
          const lookupKey = canonicalLookup ? `${targetRepoId}:${canonicalLookup}` : null;
          const existing = lookupKey ? (persistedArtifacts.get(lookupKey) ?? null) : null;
          const sec4 = evaluateSec4WriteBoundary({
            targetRepoId,
            targetPath,
            ownedRepositories,
            storageScope: 'governed-map',
            actor:
              typeof p['actor'] === 'string' && p['actor'].trim()
                ? p['actor'].trim()
                : screenedCls.spec.author || 'classifier-submitter',
            ownerConsentRef: typeof p['ownerConsentRef'] === 'string' ? p['ownerConsentRef'] : null,
            recordedOwnerConsents,
            adoptionRef: typeof p['adoptionRef'] === 'string' ? p['adoptionRef'] : (screenedCls.spec.adoptionRef ?? null),
            recordedAdoptionRefs: recordedAdoptionRefs.length > 0 ? recordedAdoptionRefs : undefined,
            expectedExistingDigest: typeof p['expectedExistingDigest'] === 'string' ? p['expectedExistingDigest'] : null,
            actualExistingDigest: existing ? existing.digest : null,
          });
          recordAudit(sec4.auditRecord);
          if (!sec4.ok) {
            return jsonResponse(sec4.status, {
              ok: false,
              code: sec4.code,
              targetUnchanged: true,
              attribution: sec4.attribution,
              error: sec4.reason,
            });
          }
          const nextDigest = sha256Hex(JSON.stringify(screenedCls.spec));
          persistedArtifacts.set(`${targetRepoId}:${sec4.normalizedPath}`, {
            digest: nextDigest,
            storageScope: sec4.storageNamespace,
            adoptionRef: typeof p['adoptionRef'] === 'string' ? p['adoptionRef'] : (screenedCls.spec.adoptionRef ?? null),
            actor: sec4.attribution,
            payload: screenedCls.spec,
          });
          persistenceReceipt = {
            targetRepoId: safeBoundaryEcho(targetRepoId),
            path: sec4.normalizedPath,
            storageNamespace: sec4.storageNamespace,
            digest: nextDigest,
            attribution: sec4.attribution,
          };
        }

        publishClassifiedState(screenedCls.spec, { warnings: allWarnings });
        return ctxJson(201, {
          ok: true,
          contextVersion,
          minClassificationBar,
          classifier: activeClassifierSpec,
          coverage: classificationCoverage,
          tabularRows: buildClassifierTabularRows(classificationCoverage, activeClassifierSpec),
          warnings: classifierWarnings,
          guidance: DETERMINISTIC_CLASSIFIER_GUIDANCE,
          ...(persistenceReceipt ? { persisted: persistenceReceipt } : {}),
        });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/timelapse'),
      credentialClass: 'browser-session',
      handle: (ctx) => {
        if (!timelapse) {
          return ctxJson(404, { error: 'Timelapse dataset not built. Run: node apps/orrery-study/observe-timelapse.mjs' });
        }
        const framesList = Array.isArray(timelapse.frames) ? timelapse.frames : [];
        const minCapturedCommit = framesList.length > 0 ? framesList[0]!.commitNumber : 1;
        const maxCapturedCommit = framesList.length > 0 ? framesList[framesList.length - 1]!.commitNumber : framesList.length;
        const rawTotalCommits =
          typeof timelapse['totalCommits'] === 'number' && Number.isInteger(timelapse['totalCommits'])
            ? (timelapse['totalCommits'] as number)
            : framesList.length;
        const branchTotal = Math.max(rawTotalCommits, maxCapturedCommit, framesList.length);

        const fromParsed = parseStrictIntParam(ctx.request.query.get('fromCommit'));
        const toParsed = parseStrictIntParam(ctx.request.query.get('toCommit'));
        const strideParsed = parseStrictIntParam(ctx.request.query.get('stride'));
        if (!fromParsed.ok || !toParsed.ok || !strideParsed.ok) {
          return jsonResponse(400, {
            ok: false,
            code: 'invalid-history-scope',
            error: 'fromCommit, toCommit, and stride must be exact base-10 integers.',
          });
        }
        // Fail closed if caller requests commits older than the declared captured window (RFC9-49 / RFC9-57).
        if (
          (fromParsed.present && (fromParsed.value < minCapturedCommit || fromParsed.value > maxCapturedCommit)) ||
          (toParsed.present && (toParsed.value < minCapturedCommit || toParsed.value > maxCapturedCommit))
        ) {
          return jsonResponse(400, {
            ok: false,
            code: 'invalid-history-scope',
            error: `Requested commit range lies outside declared captured window [#${minCapturedCommit}..#${maxCapturedCommit}] of ${branchTotal} branch commits.`,
          });
        }
        const effectiveFrom = fromParsed.present ? fromParsed.value : minCapturedCommit;
        const effectiveTo = toParsed.present ? toParsed.value : maxCapturedCommit;
        const rawChangedOnly = ctx.request.query.get('changedOnly');
        const changedOnly = rawChangedOnly !== null ? parseBoolParam(rawChangedOnly, false) : false;
        const hasScopeParams = fromParsed.present || toParsed.present || strideParsed.present || rawChangedOnly !== null;
        const changedCommitNumbers = changedOnly
          ? framesList
              .filter((fr) => (fr.upserts?.length || 0) + (fr.removes?.length || 0) > 0 || fr.isLatest)
              .map((fr) => fr.commitNumber)
          : undefined;
        const scopeRes = buildDeclaredHistoryScope(
          branchTotal,
          {
            fromCommit: effectiveFrom,
            toCommit: effectiveTo,
            ...(strideParsed.present ? { stride: strideParsed.value } : {}),
            ...(rawChangedOnly !== null ? { changedOnly } : {}),
          },
          changedCommitNumbers,
        );
        if (!scopeRes.ok) {
          return jsonResponse(400, { ok: false, code: scopeRes.code, error: scopeRes.error });
        }
        if (!hasScopeParams) {
          const screenedFrames = framesList.map((fr) => {
            const prov = buildScreenedCommitProvenance(fr, {
              repoWebUrl: timelapse!.repoWebUrl ?? null,
              headRevision: timelapse!.headRevision ?? null,
              latestFreshness: snapshot.evaluation.freshness,
            });
            return { ...fr, author: prov.author, subject: prov.subject };
          });
          return ctxJson(200, {
            ...timelapse,
            freshness: snapshot.evaluation.freshness,
            frames: screenedFrames,
            declaredScope: scopeRes.scope,
          });
        }
        const selectedSet = new Set(scopeRes.scope.selectedCommitIndices);
        const selectedFrames = framesList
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
              repoWebUrl: timelapse!.repoWebUrl ?? null,
              headRevision: timelapse!.headRevision ?? null,
              latestFreshness: snapshot.evaluation.freshness,
            }),
          }));
        return ctxJson(200, {
          schemaVersion: timelapse.schemaVersion,
          surfaceName: 'map',
          projectId: timelapse.projectId,
          projectName: timelapse.projectName,
          freshness: snapshot.evaluation.freshness,
          repoWebUrl: timelapse.repoWebUrl ?? null,
          headRevision: timelapse.headRevision,
          ...(timelapse.gitHistoryFidelity ? { gitHistoryFidelity: timelapse.gitHistoryFidelity } : {}),
          ...(timelapse['lineDeltaBasis'] ? { lineDeltaBasis: timelapse['lineDeltaBasis'] } : {}),
          totalCommits: branchTotal,
          capturedCommits: framesList.length,
          ...(timelapse['declaredCommitRange'] ? { declaredCommitRange: timelapse['declaredCommitRange'] } : {}),
          declaredScope: scopeRes.scope,
          selectedFrames,
        });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/timelapse/diff'),
      credentialClass: 'browser-session',
      handle: (ctx) => {
        if (!timelapse || !Array.isArray(timelapse.frames) || timelapse.frames.length === 0) {
          return jsonResponse(404, { error: 'Timelapse dataset unavailable.' });
        }
        const frameA = findTimelapseFrame(ctx.request.query.get('a') || '');
        const frameB = findTimelapseFrame(ctx.request.query.get('b') || '');
        if (!frameA || !frameB) {
          return jsonResponse(404, { error: 'Commit A or B not found in declared timelapse history (refusing silent HEAD fallback).' });
        }
        const viewId = ctx.request.query.get('view') || 'home-capability';
        if (!VALID_VIEWS.has(viewId)) {
          return jsonResponse(400, { error: `Unknown view "${safeBoundaryEcho(viewId)}"` });
        }
        const lensRaw = ctx.request.query.get('lens') || 'architecture';
        const lensId = (VALID_LENSES.has(lensRaw) ? lensRaw : 'architecture') as LensId;
        const includeDocs = parseBoolParam(ctx.request.query.get('docs'), true);
        const includeTests = parseBoolParam(ctx.request.query.get('tests'), false);
        const includeVaults = parseBoolParam(ctx.request.query.get('vaults'), true);

        // Reconstruct resolved frames directly by full SHA / frameIndex (NEVER passing shortSha before sha; `agy R2-1 M-4`, `Claude R2-1`)!
        const snapA =
          resolveSnapshotForRequest(frameA.sha || frameA.shortSha) ?? reconstructTimelapseFrameAtIndex(frameA.frameIndex);
        const snapB =
          resolveSnapshotForRequest(frameB.sha || frameB.shortSha) ?? reconstructTimelapseFrameAtIndex(frameB.frameIndex);
        if (!snapA || !snapB) {
          return jsonResponse(404, { error: 'Historical snapshots for commits A/B could not be reconstructed.' });
        }
        const projOpts = { viewId: viewId as ViewId, lensId, includeDocs, includeTests, includeVaults };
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
          latestFreshness: snapshot.evaluation.freshness,
        });
        const provenanceB = buildScreenedCommitProvenance(frameB, {
          repoWebUrl: timelapse.repoWebUrl ?? null,
          compareBaseSha: frameA.sha,
          headRevision: timelapse.headRevision ?? null,
          latestFreshness: snapshot.evaluation.freshness,
        });
        const retParsed = parseStrictIntParam(ctx.request.query.get('retentionDays'));
        if (!retParsed.ok || (retParsed.present && retParsed.value < 0)) {
          return jsonResponse(400, { ok: false, error: 'retentionDays must be a non-negative integer.' });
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
        return jsonResponse(200, {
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
      },
    },
    {
      method: 'GET',
      path: routePath('/api/timelapse/provenance'),
      credentialClass: 'browser-session',
      handle: (ctx) => {
        if (!timelapse || !Array.isArray(timelapse.frames)) {
          return jsonResponse(404, { error: 'Timelapse dataset unavailable.' });
        }
        const frame = findTimelapseFrame(ctx.request.query.get('rev') || '');
        if (!frame) {
          return jsonResponse(404, { error: 'Requested commit not found in timelapse history.' });
        }
        const baseRevParam = (ctx.request.query.get('baseRev') || '').trim();
        const baseFrame = baseRevParam ? findTimelapseFrame(baseRevParam) : null;
        if (baseRevParam && !baseFrame) {
          return jsonResponse(404, {
            ok: false,
            error: 'Requested comparison baseRev not found in timelapse history.',
          });
        }
        const retParsed = parseStrictIntParam(ctx.request.query.get('retentionDays'));
        if (!retParsed.ok || (retParsed.present && retParsed.value < 0)) {
          return jsonResponse(400, { ok: false, error: 'retentionDays must be a non-negative integer.' });
        }
        const retentionDays = retParsed.present ? retParsed.value : 365;
        const provenance = buildScreenedCommitProvenance(frame, {
          repoWebUrl: timelapse.repoWebUrl ?? null,
          compareBaseSha: baseFrame?.sha ?? null,
          headRevision: timelapse.headRevision ?? null,
          latestFreshness: snapshot.evaluation.freshness,
        });
        const drawerAccess = evaluateHistoryRetentionAndSupersededDrawer({
          evaluationRevision: frame.shortSha,
          evaluationCapturedAt: frame.iso,
          freshness: frame.isLatest ? snapshot.evaluation.freshness : 'superseded',
          supersededBy: frame.isLatest ? null : (frame.supersededBy ?? timelapse.headRevision ?? null),
          retentionPolicy: {
            retentionWindowDays: retentionDays,
            asOfInstant: snapshot.evaluation.asOfInstant,
            policyRef: 'RFC9-41/default-retention',
          },
        });
        return jsonResponse(200, { ok: true, provenance, drawerAccess });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/source'),
      credentialClass: 'browser-session',
      handle: (ctx) => {
        const rawPath = ctx.request.query.get('path') || '';
        const lineParam = Number.parseInt(ctx.request.query.get('line') || '1', 10);
        const rawEnd = ctx.request.query.get('endLine');
        const endLineParam = rawEnd !== null && rawEnd !== '' ? Number.parseInt(rawEnd, 10) : undefined;
        const revParam = ctx.request.query.get('rev') || ctx.request.query.get('evaluationId') || undefined;
        const boundSnap = resolveSnapshotForRequest(revParam);
        if (!boundSnap) {
          return jsonResponse(404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD (RFC9-53).' });
        }
        if (!sourceProvider) {
          return jsonResponse(404, { error: 'Source repository is not configured for the active snapshot.' });
        }
        const result = sourceProvider.getExcerpt(rawPath, lineParam, authoritativeRevisionFor(boundSnap), endLineParam, boundSnap);
        if (!result.ok) {
          return jsonResponse(result.status, { error: result.error });
        }
        return jsonResponse(200, result.excerpt);
      },
    },
    {
      method: 'GET',
      path: routePath('/api/annotations'),
      credentialClass: 'browser-session',
      handle: () => {
        const obj: Record<string, unknown> = {};
        for (const [k, v] of annotationsByRef.entries()) obj[k] = v;
        return ctxJson(200, { contextVersion, overlayVersion, annotations: obj });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/annotations'),
      credentialClass: 'browser-session',
      maxBodyBytes: 8 * 1024,
      handle: (ctx) => {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(ctx.request.rawBody || '{}') as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        const refKey = typeof parsed['ref'] === 'string' ? parsed['ref'].trim() : '';
        const noteText = typeof parsed['text'] === 'string' ? parsed['text'].trim().slice(0, 600) : '';
        const author =
          typeof parsed['author'] === 'string' && parsed['author'].trim() ? parsed['author'].trim().slice(0, 60) : 'user';
        if (!refKey || !noteText) {
          return jsonResponse(400, { error: 'Annotation requires non-empty ref and text.' });
        }
        const refBase = refKey.split(/[:#]/u)[0] || '';
        if (isSecretExcludedPath(refBase, snapshot) || !screenTextFailClosed(refKey).ok) {
          return jsonResponse(403, { error: 'Sealed secret-excluded path (SEC-5 / RFC9-29): annotation refused.' });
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
        while (list.length > MAX_ANNOTATIONS_PER_REF) list.shift();
        if (annotationsByRef.has(refKey)) annotationsByRef.delete(refKey);
        while (annotationsByRef.size >= MAX_ANNOTATION_REFS) {
          const oldestRef = annotationsByRef.keys().next().value;
          if (oldestRef === undefined) break;
          annotationsByRef.delete(oldestRef);
        }
        annotationsByRef.set(refKey, list);
        const nextOv = bumpOverlayVersion();
        broadcastSse('annotation', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          ref: refKey,
          entries: list,
        });
        return ctxJson(201, { ok: true, contextVersion, overlayVersion: nextOv, ref: refKey, entry, entries: list });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/views/:viewId'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/views\/([a-z0-9-]+)$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const viewMatch = /^\/api\/views\/([a-z0-9-]+)$/u.exec(toLogicalPath(ctx.request.path));
        const viewId = viewMatch?.[1] ?? '';
        if (!VALID_VIEWS.has(viewId)) {
          return jsonResponse(400, {
            error: `Unknown viewId "${safeBoundaryEcho(viewId)}". Expected one of: ${[...VALID_VIEWS].join(', ')}`,
          });
        }
        const lensRaw = ctx.request.query.get('lens') || 'architecture';
        const lensId = (VALID_LENSES.has(lensRaw) ? lensRaw : 'architecture') as LensId;
        const includeDocs = parseBoolParam(ctx.request.query.get('docs'), true);
        const includeTests = parseBoolParam(ctx.request.query.get('tests'), false);
        const includeVaults = parseBoolParam(ctx.request.query.get('vaults'), true);
        const revParam = ctx.request.query.get('rev') || ctx.request.query.get('evaluationId') || undefined;
        const boundSnap = resolveSnapshotForRequest(revParam);
        if (!boundSnap) {
          return jsonResponse(404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD.' });
        }
        const projection = currentProjection({ viewId: viewId as ViewId, lensId, includeDocs, includeTests, includeVaults }, boundSnap);
        const narrowingKind = ctx.request.query.get('narrowingKind');
        if (narrowingKind) {
          const capIdsParam = ctx.request.query.get('capabilityIds');
          const resKindsParam = ctx.request.query.get('resourceKinds');
          const maxDepthParsed = parseStrictIntParam(ctx.request.query.get('maxDepth'));
          const topKParsed = parseStrictIntParam(ctx.request.query.get('topK'));
          if (!maxDepthParsed.ok || !topKParsed.ok) {
            return jsonResponse(400, {
              ok: false,
              code: 'rfc9-49-invalid-narrowing-params',
              error: 'maxDepth and topK must be exact base-10 integers.',
            });
          }
          const sceneClass =
            ctx.request.query.get('sceneClass') || (projection.isHomeGeography ? 'home-geography' : 'multi-topology-analytical');
          const narrowed = applyDeclaredNarrowingToProjection(projection, {
            sceneClass: sceneClass as Parameters<typeof applyDeclaredNarrowingToProjection>[1]['sceneClass'],
            narrowingKind: narrowingKind as Parameters<typeof applyDeclaredNarrowingToProjection>[1]['narrowingKind'],
            ...(capIdsParam ? { capabilityIds: capIdsParam.split(',').map((s) => s.trim()).filter(Boolean) } : {}),
            ...(resKindsParam
              ? { resourceKinds: resKindsParam.split(',').map((s) => s.trim()).filter(Boolean) as ResourceKind[] }
              : {}),
            ...(maxDepthParsed.present ? { maxDepth: maxDepthParsed.value } : {}),
            ...(topKParsed.present ? { topK: topKParsed.value } : {}),
            deviceImprovised: parseBoolParam(ctx.request.query.get('deviceImprovised'), false),
            silentDecimation: parseBoolParam(ctx.request.query.get('silentDecimation'), false),
            silentCommitDownsampling: parseBoolParam(ctx.request.query.get('silentCommitDownsampling'), false),
            stripEpistemicCarriers: parseBoolParam(ctx.request.query.get('stripEpistemicCarriers'), false),
          });
          if (!narrowed.ok) {
            return jsonResponse(400, { ok: false, code: narrowed.code, error: narrowed.reason });
          }
          return jsonResponse(200, {
            ...narrowed.projection,
            declaredNarrowing: narrowed.envelope,
            remainderAggregate: narrowed.remainderAggregate,
          });
        }
        return jsonResponse(200, projection);
      },
    },
    {
      method: 'GET',
      path: routePath('/api/resolve'),
      credentialClass: 'browser-session',
      handle: (ctx) => {
        const ref = ctx.request.query.get('ref') || '';
        const viewId = ctx.request.query.get('view') || activeView.viewId;
        if (!VALID_VIEWS.has(viewId)) {
          return jsonResponse(400, { error: `Unknown view "${safeBoundaryEcho(viewId)}"` });
        }
        const revParam = ctx.request.query.get('rev') || ctx.request.query.get('evaluationId') || undefined;
        const targetSnap = resolveSnapshotForRequest(revParam);
        if (!targetSnap) {
          return jsonResponse(404, { error: 'Requested evaluation snapshot not found; refusing silent fallback to HEAD (RFC9-53).' });
        }
        const lensRaw = ctx.request.query.get('lens') || activeView.lensId;
        const lensId = (VALID_LENSES.has(lensRaw) ? lensRaw : 'architecture') as LensId;
        const includeDocs = parseBoolParam(ctx.request.query.get('docs'), activeView.includeDocs);
        const includeTests = parseBoolParam(ctx.request.query.get('tests'), activeView.includeTests);
        const includeVaults = parseBoolParam(ctx.request.query.get('vaults'), activeView.includeVaults);
        const proj = currentProjection({ viewId: viewId as ViewId, lensId, includeDocs, includeTests, includeVaults }, targetSnap);
        const resolution = resolveSourceCoordinate(targetSnap, proj, ref);
        return jsonResponse(200, {
          snapshotRevision: targetSnap.evaluation.snapshotRevision,
          asOfInstant: targetSnap.evaluation.asOfInstant,
          viewId,
          resolution,
        });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/stories'),
      credentialClass: 'browser-session',
      handle: () => {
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
        return ctxJson(200, {
          contextVersion,
          overlayVersion,
          activeStoryId,
          snapshotRevision: snapshot.evaluation.snapshotRevision,
          stories: compiled,
        });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/stories'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_BODY_BYTES,
      handle: handlePostStory,
    },
    {
      method: 'POST',
      path: routePath('/api/stories/shorthand'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_BODY_BYTES,
      handle: handlePostStory,
    },
    {
      method: 'POST',
      path: routePath('/api/stories/:id/activate'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/stories\/([^/]+)\/activate$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/stories\/([^/]+)\/activate$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) {
          return jsonResponse(400, { error: 'Malformed percent-encoded story identifier.' });
        }
        const entry = storiesById.get(id);
        if (!entry) {
          return jsonResponse(404, { error: `Story "${safeBoundaryEcho(id)}" not found` });
        }
        const boundSnap = resolveEntrySnapshot(entry);
        if (!boundSnap) {
          return jsonResponse(404, { error: 'Story bound evaluation snapshot is no longer available; refusing fallback to HEAD.' });
        }
        activeStoryId = id;
        const rendered = compileStory(boundSnap, currentProjection(undefined, boundSnap), entry.input);
        const nextOv = bumpOverlayVersion();
        broadcastSse('story', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeStoryId,
          input: entry.input,
          rendered,
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeStoryId, rendered });
      },
    },
    {
      method: 'DELETE',
      path: routePath('/api/stories/:id'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/stories\/([^/]+)$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/stories\/([^/]+)$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) {
          return jsonResponse(400, { error: 'Malformed percent-encoded story identifier.' });
        }
        if (id === 'active') {
          activeStoryId = null;
          const nextOv = bumpOverlayVersion();
          broadcastSse('story-cleared', { contextVersion, overlayVersion: nextOv, projectId: snapshot.projectId, activeStoryId: null });
          return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeStoryId: null });
        }
        if (!storiesById.has(id)) {
          return jsonResponse(404, { error: `Story "${safeBoundaryEcho(id)}" not found` });
        }
        if (!presetIds.has(id)) storiesById.delete(id);
        if (activeStoryId === id) activeStoryId = null;
        const nextOv = bumpOverlayVersion();
        broadcastSse('story-cleared', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeStoryId,
          deletedId: safeBoundaryEcho(id),
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeStoryId, deletedId: safeBoundaryEcho(id) });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/traces'),
      credentialClass: 'browser-session',
      handle: () => {
        const proj = currentProjection();
        const compiled: CompiledOtlpTrace[] = [];
        for (const [id, entry] of tracesById.entries()) {
          compiled.push(recompileTraceEntry(id, entry, proj));
        }
        const activeTrace = activeTraceId ? compiled.find((t) => t.id === activeTraceId) ?? null : null;
        return ctxJson(200, { contextVersion, overlayVersion, activeTraceId, activeTrace, traces: compiled });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/traces/otlp'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_PR_TRACE_BODY_BYTES,
      handle: (ctx) => {
        let body: unknown;
        try {
          body = JSON.parse(ctx.request.rawBody || '{}');
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        const rawPayload =
          body && typeof body === 'object' && ('resourceSpans' in body || 'batches' in body)
            ? body
            : body && typeof body === 'object' && 'trace' in body
              ? (body as Record<string, unknown>)['trace']
              : null;
        if (!rawPayload) {
          return jsonResponse(400, {
            error: 'Request body must be an OTLP JSON object ({ resourceSpans | batches }) or { trace, title?, sourceLabel?, spanMapRules? }.',
          });
        }
        const optsObj = body as Record<string, unknown>;
        const requestedTraceId =
          typeof optsObj['traceId'] === 'string' && optsObj['traceId'].trim() ? optsObj['traceId'].trim() : undefined;
        const title = typeof optsObj['title'] === 'string' ? optsObj['title'] : undefined;
        const sourceLabel = typeof optsObj['sourceLabel'] === 'string' ? optsObj['sourceLabel'] : undefined;
        const syntheticSample = optsObj['syntheticSample'] === true;
        const spanMapRules = sanitizeSpanMapRules(optsObj['spanMapRules'], snapshot);
        const sanitized = sanitizeOtlpPayloadAtIngest(rawPayload);
        const compileOpts = {
          ...(requestedTraceId ? { traceId: requestedTraceId } : {}),
          ...(title ? { title } : {}),
          ...(sourceLabel ? { sourceLabel } : {}),
          ...(syntheticSample ? { syntheticSample: true } : {}),
          ...(spanMapRules ? { spanMapRules } : {}),
          preSanitizedWithheldCount: sanitized.withheldCount,
        };
        let compiled: CompiledOtlpTrace;
        try {
          compiled = compileOtlpTrace(snapshot, currentProjection(), sanitized.payload, compileOpts);
        } catch (err) {
          return jsonResponse(400, { error: err instanceof Error ? err.message : String(err) });
        }
        setBoundedTrace(compiled.id, {
          compiled,
          screenedOtlp: sanitized.payload,
          ingestSec5WithheldCount: compiled.sec5WithheldCount,
          compileOpts: {
            ...(requestedTraceId ? { traceId: requestedTraceId } : {}),
            title: compiled.title,
            sourceLabel: compiled.sourceLabel,
            ...(compiled.syntheticSample ? { syntheticSample: true } : {}),
            ...(spanMapRules ? { spanMapRules } : {}),
          },
        });
        activeTraceId = compiled.id;
        const nextOv = bumpOverlayVersion();
        broadcastSse('trace', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeTraceId,
          trace: compiled,
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeTraceId, trace: compiled });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/traces/tempo'),
      credentialClass: 'browser-session',
      maxBodyBytes: 64 * 1024,
      handle: async (ctx) => {
        let body: Record<string, unknown>;
        try {
          const parsedVal = JSON.parse(ctx.request.rawBody || '{}');
          if (!parsedVal || typeof parsedVal !== 'object' || Array.isArray(parsedVal)) {
            return jsonResponse(400, { error: 'Request body must be a JSON object.' });
          }
          body = parsedVal as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        const traceId = typeof body['traceId'] === 'string' ? body['traceId'].trim() : '';
        if (!/^[0-9a-fA-F]{16,64}$/u.test(traceId)) {
          return jsonResponse(400, { error: 'traceId must be a 16–64 character hex string.' });
        }
        const rawTempoUrl =
          typeof body['tempoUrl'] === 'string' && body['tempoUrl'].trim()
            ? body['tempoUrl'].trim()
            : (process.env['ORRERY_TEMPO_URL'] || '').trim();
        const tempoCheck = validateTempoBaseUrl(rawTempoUrl);
        if (!tempoCheck.ok) {
          return jsonResponse(403, { error: tempoCheck.reason });
        }
        // Snapshot context BEFORE awaiting remote Tempo response so a mid-flight project switch or
        // refresh NEVER compiles/attaches Project A's Tempo trace onto Project B (`Codex R2-2 D2`)!
        const startContextVersion = contextVersion;
        const startProjectId = snapshot.projectId;
        const fetchUrl = `${tempoCheck.url}/api/traces/${encodeURIComponent(traceId)}`;
        let otlpJson: unknown;
        try {
          const resp = await fetch(fetchUrl, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            redirect: 'error',
            signal: AbortSignal.timeout(10_000),
          });
          if (!resp.ok) {
            return jsonResponse(resp.status === 404 ? 404 : 502, {
              error: `Tempo returned HTTP ${resp.status} for trace ${safeBoundaryEcho(traceId)}.`,
            });
          }
          const rawText = await readBoundedResponseText(resp, MAX_TEMPO_RESPONSE_BYTES);
          otlpJson = JSON.parse(rawText);
        } catch (err) {
          return jsonResponse(502, {
            error: `Tempo fetch failed: ${safeBoundaryEcho(err instanceof Error ? err.message : String(err))}`,
          });
        }
        if (contextVersion !== startContextVersion || snapshot.projectId !== startProjectId) {
          return jsonResponse(409, {
            ok: false,
            code: 'context-changed-during-fetch',
            error: 'Active project or context changed while fetching Tempo trace; retry against the current snapshot.',
          });
        }
        const title = typeof body['title'] === 'string' ? body['title'] : undefined;
        const spanMapRules = sanitizeSpanMapRules(body['spanMapRules'], snapshot);
        const sanitized = sanitizeOtlpPayloadAtIngest(otlpJson);
        let compiled: CompiledOtlpTrace;
        try {
          compiled = compileOtlpTrace(snapshot, currentProjection(), sanitized.payload, {
            // Pass requested traceId explicitly so multi-trace Tempo responses select the exact requested trace (`Codex R2-2 T1`)!
            traceId,
            ...(title ? { title } : {}),
            sourceLabel: `Tempo (${new URL(tempoCheck.url).host})`,
            ...(spanMapRules ? { spanMapRules } : {}),
            preSanitizedWithheldCount: sanitized.withheldCount,
          });
        } catch (err) {
          return jsonResponse(400, { error: err instanceof Error ? err.message : String(err) });
        }
        setBoundedTrace(compiled.id, {
          compiled,
          screenedOtlp: sanitized.payload,
          ingestSec5WithheldCount: compiled.sec5WithheldCount,
          compileOpts: {
            traceId,
            title: compiled.title,
            sourceLabel: compiled.sourceLabel,
            ...(spanMapRules ? { spanMapRules } : {}),
          },
        });
        activeTraceId = compiled.id;
        const nextOv = bumpOverlayVersion();
        broadcastSse('trace', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeTraceId,
          trace: compiled,
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeTraceId, trace: compiled });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/traces/:id/activate'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/traces\/([^/]+)\/activate$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/traces\/([^/]+)\/activate$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) return jsonResponse(400, { error: 'Malformed trace identifier.' });
        const entry = tracesById.get(id);
        if (!entry) return jsonResponse(404, { error: `Trace "${safeBoundaryEcho(id)}" not found` });
        const compiled = recompileTraceEntry(id, entry);
        activeTraceId = id;
        const nextOv = bumpOverlayVersion();
        broadcastSse('trace', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeTraceId,
          trace: compiled,
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeTraceId, trace: compiled });
      },
    },
    {
      method: 'DELETE',
      path: routePath('/api/traces/:id'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/traces\/([^/]+)$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/traces\/([^/]+)$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) return jsonResponse(400, { error: 'Malformed trace identifier.' });
        if (id === 'active') {
          activeTraceId = null;
          const nextOv = bumpOverlayVersion();
          broadcastSse('trace-cleared', { contextVersion, overlayVersion: nextOv, projectId: snapshot.projectId, activeTraceId: null });
          return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeTraceId: null });
        }
        if (!tracesById.has(id)) return jsonResponse(404, { error: `Trace "${safeBoundaryEcho(id)}" not found` });
        if (id !== 'sample-ontological-commit') tracesById.delete(id);
        if (activeTraceId === id) activeTraceId = null;
        const nextOv = bumpOverlayVersion();
        broadcastSse('trace-cleared', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeTraceId,
          deletedId: safeBoundaryEcho(id),
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeTraceId, deletedId: safeBoundaryEcho(id) });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/prs'),
      credentialClass: 'browser-session',
      handle: () => {
        const compiled: CompiledPullRequestDiff[] = [];
        for (const [id, entry] of prsById.entries()) {
          try {
            const baseCtx = resolvePrBaseContext(entry.screenedInput);
            const c = compilePullRequestDiff(baseCtx.boundSnap, baseCtx.boundProj, entry.screenedInput, {
              classifier: activeClassifierSpec,
              targetRevisionStatus: baseCtx.targetRevisionStatus,
              targetRevisionNote: baseCtx.targetRevisionNote,
            });
            compiled.push({ ...c, id });
          } catch {
            compiled.push(entry.compiled);
          }
        }
        const activePr = activePrId ? compiled.find((p) => p.id === activePrId) ?? null : null;
        const gitRefs = activeTargetRepo ? listGitRefsForPr(activeTargetRepo) : [];
        return ctxJson(200, {
          contextVersion,
          overlayVersion,
          activePrId,
          activePr,
          prs: compiled,
          gitRefs,
          hasTargetRepo: Boolean(activeTargetRepo),
        });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/prs'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_PR_TRACE_BODY_BYTES,
      handle: (ctx) => {
        let body: Record<string, unknown>;
        try {
          const parsedVal = JSON.parse(ctx.request.rawBody || '{}');
          if (!parsedVal || typeof parsedVal !== 'object' || Array.isArray(parsedVal)) {
            return jsonResponse(400, { error: 'Request body must be a JSON object.' });
          }
          body = parsedVal as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload.' });
        }

        // Parse optional LCOV / JSON coverage attached alongside PR submission.
        // Force `gateVerified: false` on public HTTP submissions (`Claude ASR-R3 B4`, `Codex D1`)
        // so untrusted caller text can never spoof `#3a7d5c` verification green!
        let coverage: PrCoverageArtifactInput | undefined;
        if (typeof body['lcov'] === 'string' && body['lcov'].trim() !== '') {
          coverage = {
            format: 'lcov',
            rawLcov: body['lcov'],
            ...(typeof body['coverageSourceLabel'] === 'string' ? { sourceLabel: body['coverageSourceLabel'] } : {}),
            ...(typeof body['coverageEvidenceRef'] === 'string' ? { evidenceRef: body['coverageEvidenceRef'] } : {}),
            ...(typeof body['boundRevision'] === 'string' ? { boundRevision: body['boundRevision'] } : {}),
            gateVerified: false,
          };
        } else if (body['coverage'] && typeof body['coverage'] === 'object') {
          coverage = { ...(body['coverage'] as PrCoverageArtifactInput), gateVerified: false };
        }

        let prInput: PullRequestInput;
        if (Array.isArray(body['files'])) {
          const rawMeta =
            body['metadata'] && typeof body['metadata'] === 'object'
              ? (body['metadata'] as Record<string, unknown>)
              : body;
          const title = typeof rawMeta['title'] === 'string' && rawMeta['title'].trim() ? rawMeta['title'].trim() : 'Pull Request';
          const baseRef = typeof rawMeta['baseRef'] === 'string' && rawMeta['baseRef'].trim() ? rawMeta['baseRef'].trim() : 'main';
          const headRef = typeof rawMeta['headRef'] === 'string' && rawMeta['headRef'].trim() ? rawMeta['headRef'].trim() : 'HEAD';
          // Strict fail-closed validation of untrusted `body.files` (`Claude R2-1`, `Claude R2-2`):
          // NEVER silently drop malformed rows or coerce `"500"` -> `0` (and NEVER echo raw secret strings)!
          const validatedFiles: PullRequestInput['files'][number][] = [];
          const rawFilesArr = body['files'] as unknown[];
          for (let fi = 0; fi < rawFilesArr.length; fi += 1) {
            const rawItem = rawFilesArr[fi];
            if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
              return jsonResponse(400, {
                ok: false,
                code: 'malformed-pr-file-entry',
                error: `Malformed files[${fi}]: expected a JSON object with a non-empty string path.`,
              });
            }
            const rec = rawItem as Record<string, unknown>;
            if (typeof rec['path'] !== 'string' || !rec['path'].trim()) {
              return jsonResponse(400, {
                ok: false,
                code: 'malformed-pr-file-entry',
                error: `Malformed files[${fi}]: path must be a non-empty string.`,
              });
            }
            const parseStrictNonNegInt = (
              fieldName: string,
              v: unknown,
              opts: { required: boolean; allowNull: boolean },
            ): { ok: true; value: number | undefined } | { ok: false; res: RouteResponse } => {
              if (v === undefined) {
                if (!opts.required) return { ok: true, value: undefined };
                return {
                  ok: false,
                  res: jsonResponse(400, {
                    ok: false,
                    code: 'malformed-pr-file-entry',
                    error: `Malformed files[${fi}].${fieldName}: required non-negative integer.`,
                  }),
                };
              }
              if (opts.allowNull && v === null) return { ok: true, value: undefined };
              if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return { ok: true, value: v };
              return {
                ok: false,
                res: jsonResponse(400, {
                  ok: false,
                  code: 'malformed-pr-file-entry',
                  error: `Malformed files[${fi}].${fieldName}: expected a non-negative integer.`,
                }),
              };
            };
            const VALID_PR_FILE_STATUSES = new Set(['added', 'modified', 'deleted', 'renamed']);
            if (typeof rec['status'] !== 'string' || !VALID_PR_FILE_STATUSES.has(rec['status'])) {
              return jsonResponse(400, {
                ok: false,
                code: 'malformed-pr-file-entry',
                error: `Malformed files[${fi}].status: expected one of added, modified, deleted, renamed.`,
              });
            }
            const addRes = parseStrictNonNegInt('additions', rec['additions'], { required: true, allowNull: false });
            if (!addRes.ok) return addRes.res;
            const delRes = parseStrictNonNegInt('deletions', rec['deletions'], { required: true, allowNull: false });
            if (!delRes.ok) return delRes.res;
            const locRes = parseStrictNonNegInt('lineCount', rec['lineCount'], { required: false, allowNull: true });
            if (!locRes.ok) return locRes.res;
            let addedLines: number[] | undefined;
            if (rec['addedLines'] !== undefined) {
              if (!Array.isArray(rec['addedLines'])) {
                return jsonResponse(400, {
                  ok: false,
                  code: 'malformed-pr-file-entry',
                  error: `Malformed files[${fi}].addedLines: expected an array of positive integers.`,
                });
              }
              addedLines = [];
              for (const n of rec['addedLines'] as unknown[]) {
                if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
                  return jsonResponse(400, {
                    ok: false,
                    code: 'malformed-pr-file-entry',
                    error: `Malformed files[${fi}].addedLines: all entries must be positive integers.`,
                  });
                }
                addedLines.push(n);
              }
            }
            validatedFiles.push({
              path: rec['path'],
              ...(typeof rec['previousPath'] === 'string' ? { previousPath: rec['previousPath'] } : {}),
              status: rec['status'] as PullRequestInput['files'][number]['status'],
              additions: addRes.value!,
              deletions: delRes.value!,
              ...(addedLines ? { addedLines } : {}),
              ...(rec['addedLinesInvalid'] === true ? { addedLinesInvalid: true } : {}),
              ...(locRes.value !== undefined ? { lineCount: locRes.value } : {}),
              ...(typeof rec['resourceKind'] === 'string'
                ? { resourceKind: rec['resourceKind'] as PullRequestInput['files'][number]['resourceKind'] }
                : {}),
              ...(typeof rec['language'] === 'string' ? { language: rec['language'] } : {}),
              ...(Array.isArray(rec['imports'])
                ? { imports: rec['imports'].filter((s): s is string => typeof s === 'string') }
                : {}),
              ...(rec['hasInlineTests'] === true ? { hasInlineTests: true } : {}),
              ...(rec['inlineTestsChanged'] === true ? { inlineTestsChanged: true } : {}),
              ...(rec['parseFailed'] === true ? { parseFailed: true } : {}),
              ...(Array.isArray(rec['capabilityIds'])
                ? { capabilityIds: rec['capabilityIds'].filter((s): s is string => typeof s === 'string') }
                : {}),
              ...(typeof rec['patchExcerpt'] === 'string' ? { patchExcerpt: rec['patchExcerpt'] } : {}),
            });
          }
          const incomingWithheld =
            typeof body['sec5WithheldTextCount'] === 'number' &&
            Number.isFinite(body['sec5WithheldTextCount']) &&
            body['sec5WithheldTextCount'] > 0
              ? Math.floor(body['sec5WithheldTextCount'])
              : 0;
          const totalIncomingWithheld = incomingWithheld;
          prInput = {
            metadata: {
              ...(typeof rawMeta['id'] === 'string' && rawMeta['id'].trim() ? { id: rawMeta['id'].trim() } : {}),
              ...(typeof rawMeta['number'] === 'number' && Number.isFinite(rawMeta['number']) ? { number: Math.floor(rawMeta['number']) } : {}),
              title,
              ...(typeof rawMeta['author'] === 'string' ? { author: rawMeta['author'] } : {}),
              baseRef,
              headRef,
              ...(typeof rawMeta['baseSha'] === 'string' ? { baseSha: rawMeta['baseSha'] } : {}),
              ...(typeof rawMeta['headSha'] === 'string' ? { headSha: rawMeta['headSha'] } : {}),
              ...(typeof rawMeta['mergeBaseSha'] === 'string' ? { mergeBaseSha: rawMeta['mergeBaseSha'] } : {}),
              ...(typeof rawMeta['externalUrl'] === 'string' ? { externalUrl: rawMeta['externalUrl'] } : {}),
              ...(typeof rawMeta['forgeProvider'] === 'string' ? { forgeProvider: rawMeta['forgeProvider'] } : {}),
              ...(typeof rawMeta['createdAt'] === 'string' ? { createdAt: rawMeta['createdAt'] } : {}),
              ...(typeof rawMeta['updatedAt'] === 'string' ? { updatedAt: rawMeta['updatedAt'] } : {}),
              ...(rawMeta['state'] === 'open' || rawMeta['state'] === 'merged' || rawMeta['state'] === 'closed' || rawMeta['state'] === 'draft'
                ? { state: rawMeta['state'] }
                : {}),
              ...(rawMeta['syntheticSample'] === true ? { syntheticSample: true } : {}),
            },
            files: validatedFiles,
            ...(typeof body['sec5ExcludedPathCount'] === 'number' && Number.isFinite(body['sec5ExcludedPathCount']) && body['sec5ExcludedPathCount'] > 0
              ? { sec5ExcludedPathCount: Math.floor(body['sec5ExcludedPathCount']) }
              : {}),
            ...(body['sec5ExcludedSuppressed'] === true ? { sec5ExcludedSuppressed: true } : {}),
            ...(totalIncomingWithheld > 0 ? { sec5WithheldTextCount: totalIncomingWithheld } : {}),
            ...(body['sec5WithheldTextSuppressed'] === true ? { sec5WithheldTextSuppressed: true } : {}),
            ...(typeof body['unscreenedExcludedCount'] === 'number' && Number.isFinite(body['unscreenedExcludedCount']) && body['unscreenedExcludedCount'] > 0
              ? { unscreenedExcludedCount: Math.floor(body['unscreenedExcludedCount']) }
              : {}),
            ...(body['unscreenedExcludedSuppressed'] === true ? { unscreenedExcludedSuppressed: true } : {}),
            ...(typeof body['parseFailureCount'] === 'number' && Number.isInteger(body['parseFailureCount']) && body['parseFailureCount'] > 0
              ? { parseFailureCount: body['parseFailureCount'] }
              : {}),
            ...(coverage ? { coverage } : {}),
          };
        } else if (typeof body['baseRef'] === 'string' && typeof body['headRef'] === 'string') {
          if (!activeTargetRepo) {
            return jsonResponse(400, {
              error: 'No local target repository configured for the active project on this daemon. Submit a structured { metadata, files } PR payload instead.',
            });
          }
          try {
            prInput = observeGitPullRequest(activeTargetRepo, {
              baseRef: body['baseRef'],
              headRef: body['headRef'],
              ...(typeof body['number'] === 'number' && Number.isFinite(body['number']) ? { number: Math.floor(body['number']) } : {}),
              ...(typeof body['title'] === 'string' ? { title: body['title'] } : {}),
              ...(typeof body['author'] === 'string' ? { author: body['author'] } : {}),
              ...(typeof body['externalUrl'] === 'string' ? { externalUrl: body['externalUrl'] } : {}),
              ...(typeof body['forgeProvider'] === 'string' ? { forgeProvider: body['forgeProvider'] } : {}),
              ...(body['state'] === 'open' || body['state'] === 'merged' || body['state'] === 'closed' || body['state'] === 'draft'
                ? { state: body['state'] }
                : {}),
              ...(coverage ? { coverage } : {}),
            });
          } catch (err) {
            return jsonResponse(400, { error: err instanceof Error ? err.message : String(err) });
          }
        } else {
          return jsonResponse(400, {
            error: 'Request body must provide either { baseRef, headRef } (local Git PR diff) or { metadata, files } (structured PR diff).',
          });
        }

        // Bind PR diff against the matching target revision snapshot via single unified resolver (`Codex M2`, `Codex S1`)
        const baseCtx = resolvePrBaseContext(prInput);

        let compiled: CompiledPullRequestDiff;
        try {
          compiled = compilePullRequestDiff(baseCtx.boundSnap, baseCtx.boundProj, prInput, {
            classifier: activeClassifierSpec,
            targetRevisionStatus: baseCtx.targetRevisionStatus,
            targetRevisionNote: baseCtx.targetRevisionNote,
          });
        } catch (err) {
          return jsonResponse(400, { error: safeBoundaryEcho(err instanceof Error ? err.message : String(err)) });
        }
        // Unified HTTP 409 coverage-revision conflict check matching `POST /api/prs/:id/coverage` BEFORE mutating state (`Codex R2-2 P6`, `agy R2-2 M3`)!
        if (compiled.summary.coverageRevisionMismatch) {
          return jsonResponse(409, {
            ok: false,
            code: 'coverage-revision-mismatch',
            error: compiled.summary.coverageRevisionNote || 'Coverage boundRevision conflicts with PR headSha.',
          });
        }
        const screenedInput = sanitizePullRequestInput(prInput, compiled, baseCtx.boundSnap);
        // Compute baseScreenedInput (without coverage) so replacing coverage never accumulates previous coverage withholdings (`Claude R5 Eng A5`).
        let baseScreenedInput = screenedInput;
        if (prInput.coverage) {
          const { coverage: _dropCov, ...prWithoutCov } = prInput;
          const baseCompiled = compilePullRequestDiff(baseCtx.boundSnap, baseCtx.boundProj, prWithoutCov, {
            classifier: activeClassifierSpec,
            targetRevisionStatus: baseCtx.targetRevisionStatus,
            targetRevisionNote: baseCtx.targetRevisionNote,
          });
          baseScreenedInput = sanitizePullRequestInput(prWithoutCov, { ...baseCompiled, id: compiled.id }, baseCtx.boundSnap);
        }
        setBoundedPr(compiled.id, { compiled, screenedInput, baseScreenedInput });
        return respondAndBroadcastPr(compiled.id, compiled, baseCtx);
      },
    },
    {
      method: 'POST',
      path: routePath('/api/prs/:id/activate'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/prs\/([^/]+)\/activate$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/prs\/([^/]+)\/activate$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) return jsonResponse(400, { error: 'Malformed PR identifier.' });
        const entry = prsById.get(id);
        if (!entry) return jsonResponse(404, { error: `PR "${safeBoundaryEcho(id)}" not found.` });
        const baseCtx = resolvePrBaseContext(entry.screenedInput);
        const compiled = {
          ...compilePullRequestDiff(baseCtx.boundSnap, baseCtx.boundProj, entry.screenedInput, {
            classifier: activeClassifierSpec,
            targetRevisionStatus: baseCtx.targetRevisionStatus,
            targetRevisionNote: baseCtx.targetRevisionNote,
          }),
          id,
        };
        return respondAndBroadcastPr(id, compiled, baseCtx);
      },
    },
    {
      method: 'POST',
      path: routePath('/api/prs/:id/coverage'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_PR_TRACE_BODY_BYTES,
      matchPath: (pathname) => /^\/api\/prs\/([^/]+)\/coverage$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/prs\/([^/]+)\/coverage$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) return jsonResponse(400, { error: 'Malformed PR identifier.' });
        const entry = prsById.get(id);
        if (!entry) return jsonResponse(404, { error: `PR "${safeBoundaryEcho(id)}" not found.` });
        let body: Record<string, unknown>;
        try {
          const parsedVal = JSON.parse(ctx.request.rawBody || '{}');
          if (!parsedVal || typeof parsedVal !== 'object' || Array.isArray(parsedVal)) {
            return jsonResponse(400, { error: 'Coverage payload must be a JSON object.' });
          }
          body = parsedVal as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload.' });
        }

        let coverage: PrCoverageArtifactInput | undefined;
        if (body['clear'] === true) {
          coverage = undefined;
        } else if (body['syntheticSample'] === true) {
          coverage = {
            format: 'lcov',
            rawLcov: buildSampleOntologicalPrLcov(snapshot),
            sourceLabel: 'Synthetic sample LCOV (demonstration)',
            evidenceRef: 'synthetic-sample-pr-42',
            gateVerified: false,
          };
        } else if (typeof body['rawLcov'] === 'string' || typeof body['lcov'] === 'string') {
          const rawLcov = typeof body['rawLcov'] === 'string' ? body['rawLcov'] : String(body['lcov']);
          coverage = {
            format: 'lcov',
            rawLcov,
            ...(typeof body['sourceLabel'] === 'string' ? { sourceLabel: body['sourceLabel'] } : {}),
            ...(typeof body['evidenceRef'] === 'string' ? { evidenceRef: body['evidenceRef'] } : {}),
            ...(typeof body['boundRevision'] === 'string' ? { boundRevision: body['boundRevision'] } : {}),
            gateVerified: false,
          };
        } else if (body['files'] && typeof body['files'] === 'object') {
          coverage = {
            format: 'json',
            files: body['files'] as PrCoverageArtifactInput['files'],
            ...(Array.isArray(body['ambiguousPaths'])
              ? { ambiguousPaths: body['ambiguousPaths'].filter((s): s is string => typeof s === 'string') }
              : {}),
            ...(typeof body['sourceLabel'] === 'string' ? { sourceLabel: body['sourceLabel'] } : {}),
            ...(typeof body['evidenceRef'] === 'string' ? { evidenceRef: body['evidenceRef'] } : {}),
            ...(typeof body['boundRevision'] === 'string' ? { boundRevision: body['boundRevision'] } : {}),
            gateVerified: false,
          };
        } else {
          return jsonResponse(400, {
            error: 'Provide { rawLcov | lcov }, { format: "json", files }, { syntheticSample: true }, or { clear: true }.',
          });
        }

        // Start from `entry.baseScreenedInput` (without previous coverage's withholdings) so repeated coverage uploads stay idempotent (`Claude R5 Eng A5`)!
        const prBase = entry.baseScreenedInput;
        const updated: PullRequestInput = coverage ? { ...prBase, coverage } : { ...prBase };
        const baseCtx = resolvePrBaseContext(updated);
        // Compile & validate BEFORE mutating prsById or activePrId!
        let compiled: CompiledPullRequestDiff;
        try {
          compiled = {
            ...compilePullRequestDiff(baseCtx.boundSnap, baseCtx.boundProj, updated, {
              classifier: activeClassifierSpec,
              targetRevisionStatus: baseCtx.targetRevisionStatus,
              targetRevisionNote: baseCtx.targetRevisionNote,
            }),
            id,
          };
        } catch (err) {
          return jsonResponse(400, { error: safeBoundaryEcho(err instanceof Error ? err.message : String(err)) });
        }
        // Fail closed with HTTP 409 when caller explicitly binds coverage to a conflicting commit SHA (`Codex R2-1 P1`, `agy R2-1 M-3`)!
        if (compiled.summary.coverageRevisionMismatch) {
          return jsonResponse(409, {
            ok: false,
            code: 'coverage-revision-mismatch',
            error: compiled.summary.coverageRevisionNote || 'Coverage boundRevision conflicts with PR headSha.',
          });
        }
        setBoundedPr(id, {
          compiled,
          screenedInput: sanitizePullRequestInput(updated, compiled, baseCtx.boundSnap),
          baseScreenedInput: prBase,
        });
        return respondAndBroadcastPr(id, compiled, baseCtx);
      },
    },
    {
      method: 'DELETE',
      path: routePath('/api/prs'),
      credentialClass: 'browser-session',
      handle: () => {
        activePrId = null;
        const nextOv = bumpOverlayVersion();
        broadcastSse('pr-diff-cleared', { contextVersion, overlayVersion: nextOv, projectId: snapshot.projectId, activePrId: null });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activePrId: null });
      },
    },
    {
      method: 'DELETE',
      path: routePath('/api/prs/:id'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/prs\/([^/]+)$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/prs\/([^/]+)$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) return jsonResponse(400, { error: 'Malformed PR identifier.' });
        if (id === 'active') {
          activePrId = null;
          const nextOv = bumpOverlayVersion();
          broadcastSse('pr-diff-cleared', { contextVersion, overlayVersion: nextOv, projectId: snapshot.projectId, activePrId: null });
          return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activePrId: null });
        }
        if (!prsById.has(id)) return jsonResponse(404, { error: `PR "${safeBoundaryEcho(id)}" not found.` });
        if (id !== 'sample-pr-42') prsById.delete(id);
        if (activePrId === id) activePrId = null;
        const nextOv = bumpOverlayVersion();
        broadcastSse('pr-diff-cleared', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activePrId,
          deletedId: safeBoundaryEcho(id),
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activePrId, deletedId: safeBoundaryEcho(id) });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/mcp/tools'),
      credentialClass: 'browser-session',
      handle: () =>
        jsonResponse(200, {
          server: ORRERY_MCP_SERVER_INFO,
          stdioCommand: ['node', 'apps/orrery-study/mcp-server.mjs'],
          tools: ORRERY_MCP_TOOLS,
          resources: ORRERY_MCP_RESOURCES,
        }),
    },
    {
      method: 'GET',
      path: routePath('/api/proposals'),
      credentialClass: 'browser-session',
      handle: () => {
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
        return ctxJson(200, {
          contextVersion,
          overlayVersion,
          activeProposalId,
          snapshotRevision: snapshot.evaluation.snapshotRevision,
          proposals: compiled,
        });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/proposals'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_BODY_BYTES,
      handle: (ctx) => {
        const rawBody = ctx.request.rawBody ?? '';
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawBody || '{}') as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        const hasProvKey = parsed && typeof parsed === 'object' && Object.prototype.hasOwnProperty.call(parsed, 'providerId');
        const hasEndpoint = typeof parsed['endpointUrl'] === 'string' && parsed['endpointUrl'].trim().length > 0;
        const hasModel = typeof parsed['model'] === 'string' && parsed['model'].trim().length > 0;
        if (hasProvKey || parsed['requireProvider'] === true || hasEndpoint || hasModel) {
          const sec2 = evaluateSec2EgressBoundary(
            {
              providerId: typeof parsed['providerId'] === 'string' ? parsed['providerId'] : null,
              endpointUrl: hasEndpoint ? String(parsed['endpointUrl']) : null,
              purpose: 'speculative-work-estimation',
              contentClass: 'estimate-prompt',
              payloadText: rawBody,
              projectId: snapshot.projectId,
              actor: callerActor(ctx),
            },
            declaredProviders,
          );
          recordAudit(sec2.auditRecord);
          if (!sec2.ok) {
            return jsonResponse(sec2.status, {
              ok: false,
              code: sec2.code,
              epistemicLabel: sec2.epistemicLabel,
              unknownReason: sec2.unknownReason,
              error: sec2.reason,
            });
          }
        }

        const checked = validateProposedWorkInput(parsed);
        if (!checked.ok) {
          return jsonResponse(400, { error: checked.error });
        }
        const requestedRev =
          typeof parsed['evaluationId'] === 'string'
            ? parsed['evaluationId']
            : typeof parsed['rev'] === 'string'
              ? parsed['rev']
              : undefined;
        const boundSnap = resolveSnapshotForRequest(requestedRev);
        if (!boundSnap) {
          return jsonResponse(404, { error: 'Requested evaluation revision not found; refusing silent fallback to HEAD.' });
        }
        const persistObj =
          parsed['persist'] && typeof parsed['persist'] === 'object' ? (parsed['persist'] as Record<string, unknown>) : null;
        const storageScope: 'session-local' | 'governed-map' =
          persistObj && persistObj['storageScope'] === 'governed-map' ? 'governed-map' : 'session-local';
        const proj = currentProjection(undefined, boundSnap);
        const rendered = compileProposedWork(boundSnap, proj, checked.input, { storageScope });

        let persistenceReceipt: Record<string, unknown> | null = null;
        if (persistObj) {
          const targetRepoId =
            typeof persistObj['targetRepoId'] === 'string' && persistObj['targetRepoId'].trim()
              ? persistObj['targetRepoId'].trim()
              : boundSnap.projectId;
          const defaultPath =
            storageScope === 'governed-map'
              ? `.syzygy/map/proposals/${rendered.id.replace(/[^a-z0-9_-]+/giu, '-')}.json`
              : `.syzygy/local/proposals/${rendered.id.replace(/[^a-z0-9_-]+/giu, '-')}.json`;
          const targetPath = typeof persistObj['targetPath'] === 'string' ? persistObj['targetPath'] : defaultPath;
          const canonicalLookup = normalizeRepoPath(targetPath);
          const lookupKey = canonicalLookup ? `${targetRepoId}:${canonicalLookup}` : null;
          const existing = lookupKey ? (persistedArtifacts.get(lookupKey) ?? null) : null;
          const sec4 = evaluateSec4WriteBoundary({
            targetRepoId,
            targetPath,
            ownedRepositories,
            storageScope,
            actor:
              typeof persistObj['actor'] === 'string' && persistObj['actor'].trim()
                ? persistObj['actor'].trim()
                : rendered.provenance.author,
            ownerConsentRef: typeof persistObj['ownerConsentRef'] === 'string' ? persistObj['ownerConsentRef'] : null,
            recordedOwnerConsents,
            adoptionRef: typeof persistObj['adoptionRef'] === 'string' ? persistObj['adoptionRef'] : null,
            recordedAdoptionRefs: recordedAdoptionRefs.length > 0 ? recordedAdoptionRefs : undefined,
            expectedExistingDigest:
              typeof persistObj['expectedExistingDigest'] === 'string' ? persistObj['expectedExistingDigest'] : null,
            actualExistingDigest: existing ? existing.digest : null,
          });
          recordAudit(sec4.auditRecord);
          if (!sec4.ok) {
            return jsonResponse(sec4.status, {
              ok: false,
              code: sec4.code,
              targetUnchanged: true,
              attribution: sec4.attribution,
              error: sec4.reason,
            });
          }
          const nextDigest = sha256Hex(JSON.stringify(rendered));
          setBoundedPersistedArtifact(`${targetRepoId}:${sec4.normalizedPath}`, {
            digest: nextDigest,
            storageScope: sec4.storageNamespace,
            adoptionRef: typeof persistObj['adoptionRef'] === 'string' ? persistObj['adoptionRef'] : null,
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

        const sanitizedInput = sanitizeProposalInputForStorage(checked.input, rendered, boundSnap);
        setBoundedProposal(rendered.id, {
          input: sanitizedInput,
          boundRevision: requestedRev ? authoritativeRevisionFor(boundSnap) : null,
          boundAsOfInstant: requestedRev ? boundSnap.evaluation.asOfInstant : null,
          storageScope,
        });
        activeProposalId = rendered.id;
        const nextOv = bumpOverlayVersion();
        broadcastSse('proposal', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeProposalId,
          input: sanitizedInput,
          rendered,
        });
        return ctxJson(201, {
          ok: true,
          contextVersion,
          overlayVersion: nextOv,
          activeProposalId,
          rendered,
          ...(persistenceReceipt ? { persisted: persistenceReceipt } : {}),
        });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/proposals/compose'),
      credentialClass: 'browser-session',
      maxBodyBytes: MAX_BODY_BYTES,
      handle: (ctx) => {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(ctx.request.rawBody || '{}') as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        const ids = Array.isArray(parsed['proposalIds'])
          ? (parsed['proposalIds'] as unknown[]).filter((x): x is string => typeof x === 'string' && x.trim() !== '')
          : [];
        if (ids.length === 0) {
          return jsonResponse(400, { error: 'proposalIds[] must contain at least one registered proposal ID.' });
        }
        const compatMap =
          parsed['compatibilityMap'] && typeof parsed['compatibilityMap'] === 'object'
            ? (parsed['compatibilityMap'] as Record<string, unknown>)
            : {};
        const entries = [];
        for (const pid of ids) {
          const entry = proposalsById.get(pid);
          if (!entry) {
            return jsonResponse(404, { error: `Proposal "${safeBoundaryEcho(pid)}" not found.` });
          }
          const boundSnap = resolveEntrySnapshot(entry);
          if (!boundSnap) {
            return jsonResponse(404, { error: 'Proposal bound snapshot unavailable; refusing fallback to HEAD.' });
          }
          const rendered = compileProposedWork(boundSnap, currentProjection(undefined, boundSnap), entry.input, {
            storageScope: entry.storageScope,
          });
          const rawCompat = compatMap[pid];
          const compat = Array.isArray(rawCompat) ? rawCompat.filter((c): c is string => typeof c === 'string') : [];
          entries.push({ proposal: rendered, compatibleWith: compat });
        }
        const composed = composeProposalScenario(snapshot, entries);
        if (!composed.ok) {
          return jsonResponse(409, composed);
        }
        return jsonResponse(200, composed);
      },
    },
    {
      method: 'POST',
      path: routePath('/api/proposals/:id/activate'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/proposals\/([^/]+)\/activate$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/proposals\/([^/]+)\/activate$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) {
          return jsonResponse(400, { error: 'Malformed percent-encoded proposal identifier.' });
        }
        const entry = proposalsById.get(id);
        if (!entry) {
          return jsonResponse(404, { error: `Proposal "${safeBoundaryEcho(id)}" not found` });
        }
        const boundSnap = resolveEntrySnapshot(entry);
        if (!boundSnap) {
          return jsonResponse(404, { error: 'Proposal bound evaluation snapshot unavailable; refusing fallback to HEAD.' });
        }
        activeProposalId = id;
        const rendered = compileProposedWork(boundSnap, currentProjection(undefined, boundSnap), entry.input, {
          storageScope: entry.storageScope,
        });
        const nextOv = bumpOverlayVersion();
        broadcastSse('proposal', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeProposalId,
          input: entry.input,
          rendered,
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeProposalId, rendered });
      },
    },
    {
      method: 'DELETE',
      path: routePath('/api/proposals/:id'),
      credentialClass: 'browser-session',
      matchPath: (pathname) => /^\/api\/proposals\/([^/]+)$/u.test(toLogicalPath(pathname)) && isOwnedPath(pathname),
      handle: (ctx) => {
        const m = /^\/api\/proposals\/([^/]+)$/u.exec(toLogicalPath(ctx.request.path));
        const id = safeDecodeSegment(m?.[1]);
        if (id === null) {
          return jsonResponse(400, { error: 'Malformed percent-encoded proposal identifier.' });
        }
        if (id === 'active') {
          activeProposalId = null;
          const nextOv = bumpOverlayVersion();
          broadcastSse('proposal-cleared', { contextVersion, overlayVersion: nextOv, projectId: snapshot.projectId, activeProposalId: null });
          return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeProposalId: null });
        }
        if (!proposalsById.has(id)) {
          return jsonResponse(404, { error: `Proposal "${safeBoundaryEcho(id)}" not found` });
        }
        if (!presetProposalIds.has(id)) proposalsById.delete(id);
        if (activeProposalId === id) activeProposalId = null;
        const nextOv = bumpOverlayVersion();
        broadcastSse('proposal-cleared', {
          contextVersion,
          overlayVersion: nextOv,
          projectId: snapshot.projectId,
          activeProposalId,
          deletedId: safeBoundaryEcho(id),
        });
        return ctxJson(200, { ok: true, contextVersion, overlayVersion: nextOv, activeProposalId, deletedId: safeBoundaryEcho(id) });
      },
    },
    {
      method: 'POST',
      path: routePath('/api/view'),
      credentialClass: 'browser-session',
      maxBodyBytes: 8 * 1024,
      handle: (ctx) => {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(ctx.request.rawBody || '{}') as Record<string, unknown>;
        } catch {
          return jsonResponse(400, { error: 'Invalid JSON payload' });
        }
        if (parsed['viewId'] && !VALID_VIEWS.has(String(parsed['viewId']))) {
          return jsonResponse(400, { error: `Unknown viewId "${safeBoundaryEcho(String(parsed['viewId']))}"` });
        }
        activeView = {
          viewId:
            typeof parsed['viewId'] === 'string' && VALID_VIEWS.has(parsed['viewId'])
              ? (parsed['viewId'] as ViewId)
              : activeView.viewId,
          lensId:
            typeof parsed['lensId'] === 'string' && VALID_LENSES.has(parsed['lensId'])
              ? (parsed['lensId'] as LensId)
              : activeView.lensId,
          includeDocs: typeof parsed['includeDocs'] === 'boolean' ? parsed['includeDocs'] : activeView.includeDocs,
          includeTests: typeof parsed['includeTests'] === 'boolean' ? parsed['includeTests'] : activeView.includeTests,
          includeVaults: typeof parsed['includeVaults'] === 'boolean' ? parsed['includeVaults'] : activeView.includeVaults,
        };
        broadcastSse('view', activeView);
        return jsonResponse(200, { ok: true, activeView });
      },
    },
    {
      method: 'GET',
      path: routePath('/api/events'),
      credentialClass: 'browser-session',
      handle: (ctx) => {
        const boundSessionId = sessionOf(ctx)?.sessionId ?? null;
        return {
          status: 200,
          contentType: 'text/event-stream; charset=utf-8',
          body: '',
          stream: (req, res) => {
            res.writeHead(200, {
              'content-type': 'text/event-stream; charset=utf-8',
              'cache-control': 'no-cache',
              connection: 'keep-alive',
              'x-accel-buffering': 'no',
              'x-content-type-options': 'nosniff',
            });
            sseClients.set(res, boundSessionId);
            const activeStoryEntry = activeStoryId ? storiesById.get(activeStoryId) : null;
            const activePropEntry = activeProposalId ? proposalsById.get(activeProposalId) : null;
            const activeStorySnap = activeStoryEntry ? resolveEntrySnapshot(activeStoryEntry) : null;
            const activePropSnap = activePropEntry ? resolveEntrySnapshot(activePropEntry) : null;
            res.write(
              `event: state-sync\ndata: ${JSON.stringify({
                daemonNonce,
                contextVersion,
                overlayVersion,
                instanceName: activeInstanceName(),
                hasDefaultClassifier: Boolean(defaultClassifierSpec),
                projectId: snapshot.projectId,
                snapshotRevision: snapshot.evaluation.snapshotRevision,
                freshness: snapshot.evaluation.freshness,
                activeStoryId,
                activeProposalId,
                activeTraceId,
                activePrId,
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
          },
        };
      },
    },
  ];

  const close = (): void => {
    clearInterval(heartbeat);
    for (const res of sseClients.keys()) {
      try {
        res.end();
      } catch {
        // Ignore teardown write errors.
      }
    }
    sseClients.clear();
  };

  const routes: Route[] = allRoutes.filter((r): r is Route => r.credentialClass !== 'browser-session');
  const browserSessionRoutes: Route<'browser-session'>[] = allRoutes.filter(
    (r): r is Route<'browser-session'> => r.credentialClass === 'browser-session',
  );

  return {
    routes,
    browserSessionRoutes,
    normalizePath,
    preRouteGate,
    browserSessionGate,
    bootstrapToken,
    daemonNonce,
    bindHost,
    devNoAuth,
    exposureMode: exposurePolicy.mode,
    getAuditLog: () => [...auditLog],
    close,
    setMachineTokenMatcher: (matcher) => {
      machineTokenMatcher = matcher;
    },
  };
}

function assertRegularFileOrAbsent(targetPath: string, label: string): void {
  try {
    const st = lstatSync(targetPath);
    if (st.isSymbolicLink()) {
      throw new Error(`${label} is a symbolic link; refusing to write secret through it`);
    }
    if (!st.isFile()) {
      throw new Error(`${label} exists and is not a regular file`);
    }
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return;
    throw cause;
  }
}

/**
 * Persist the owner-attended browser bootstrap token under `<stateDir>/browser-bootstrap.token`
 * with mode 0600, routed strictly through `@syzygy/http-host`'s `authorizeStateWrite` plus
 * `lstatSync` dangling-symlink refusal. Never prints the token value.
 */
export function persistBootstrapTokenFile(stateDir: string, token: string): string {
  const writeAuth = authorizeStateWrite(stateDir, BOOTSTRAP_TOKEN_FILE_NAME);
  if (!writeAuth.authorized) {
    throw new Error(`bootstrap token path refused (${writeAuth.refusedBy}): ${writeAuth.detail}`);
  }
  assertRegularFileOrAbsent(writeAuth.absolutePath, 'browser bootstrap token file');
  mkdirSync(resolve(stateDir), { recursive: true, mode: STATE_DIR_MODE });
  writeFileSync(writeAuth.absolutePath, token, { encoding: 'utf8', mode: CREDENTIAL_FILE_MODE });
  chmodSync(writeAuth.absolutePath, CREDENTIAL_FILE_MODE);
  return writeAuth.absolutePath;
}

export interface ConsolidatedOrreryDaemonOptions extends OrrerySurfaceOptions {
  readonly stateDir?: string;
  readonly port?: number;
  /** Optional extra routes (e.g. CAP1 routes) mounted on the SAME `@syzygy/http-host` daemon. */
  readonly extraRoutes?: readonly Route[];
}

export interface ConsolidatedOrreryDaemon {
  readonly daemon: RunningDaemon;
  readonly surface: OrrerySurface;
  readonly bootstrapTokenPath: string;
  readonly credentialPath: string;
  readonly getAuditLog: () => SecAuditRecord[];
  close(): Promise<void>;
}

/**
 * Starts ONE consolidated `@syzygy/http-host` daemon hosting Orrery Map Surface routes
 * (optionally co-mounted with CAP1 routes via `extraRoutes` + `routePrefix: '/map'`).
 * Provisions `<stateDir>/machine-credential.token` (0600) and `<stateDir>/browser-bootstrap.token` (0600)
 * and never prints secret token values to stdout.
 */
export async function createConsolidatedOrreryDaemon(
  options: ConsolidatedOrreryDaemonOptions = {},
): Promise<ConsolidatedOrreryDaemon> {
  const surface = createOrrerySurface(options);
  let ephemeralStateDir: string | null = null;
  let stateDir = options.stateDir;
  if (!stateDir) {
    ephemeralStateDir = mkdtempSync(join(tmpdir(), 'syzygy-orrery-state-'));
    chmodSync(ephemeralStateDir, STATE_DIR_MODE);
    stateDir = ephemeralStateDir;
  }

  const cleanupEphemeral = (): void => {
    if (ephemeralStateDir) {
      rmSync(ephemeralStateDir, { recursive: true, force: true });
      ephemeralStateDir = null;
    }
  };

  try {
    const explicitMachineToken = (options.authToken ?? process.env['ORRERY_AUTH_TOKEN'] ?? '').trim();
    if (explicitMachineToken.length > 0) {
      const authWrite = authorizeStateWrite(stateDir, CREDENTIAL_FILE_NAME);
      if (!authWrite.authorized) {
        throw new Error(`machine credential path refused (${authWrite.refusedBy}): ${authWrite.detail}`);
      }
      // lstatSync rejects dangling symlinks BEFORE checking existence/writing!
      let alreadyExists = false;
      try {
        const st = lstatSync(authWrite.absolutePath);
        if (st.isSymbolicLink() || !st.isFile()) {
          throw new Error('machine credential path is a symbolic link or non-regular file');
        }
        alreadyExists = true;
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException | undefined)?.code !== 'ENOENT') throw cause;
      }
      mkdirSync(resolve(stateDir), { recursive: true, mode: STATE_DIR_MODE });
      if (!alreadyExists) {
        writeFileSync(authWrite.absolutePath, explicitMachineToken, { encoding: 'utf8', mode: CREDENTIAL_FILE_MODE });
        chmodSync(authWrite.absolutePath, CREDENTIAL_FILE_MODE);
      }
    }
  } catch (cause) {
    surface.close();
    cleanupEphemeral();
    throw cause;
  }

  const start = await createDaemon({
    stateDir,
    host: surface.bindHost,
    port: options.port ?? 0,
    routes: [...(options.extraRoutes ?? []), ...surface.routes],
    browserSessionRoutes: surface.browserSessionRoutes,
    normalizePath: surface.normalizePath,
    preRouteGate: surface.preRouteGate,
    browserSessionGate: surface.browserSessionGate,
    onClose: surface.close,
  });
  if (!start.started) {
    surface.close();
    cleanupEphemeral();
    throw new Error(`syzygy orrery daemon failed to start (${start.failure.kind}): ${start.failure.detail}`);
  }

  try {
    const activeMachineToken = readFileSync(start.daemon.credentialPath, 'utf8').trim();
    surface.setMachineTokenMatcher(
      (candidate) => activeMachineToken.length > 0 && constantTimeEquals(candidate, activeMachineToken),
    );
    const bootstrapTokenPath = persistBootstrapTokenFile(stateDir, surface.bootstrapToken);
    return {
      daemon: start.daemon,
      surface,
      bootstrapTokenPath,
      credentialPath: start.daemon.credentialPath,
      getAuditLog: surface.getAuditLog,
      close: async () => {
        try {
          await start.daemon.close();
        } finally {
          cleanupEphemeral();
        }
      },
    };
  } catch (cause) {
    await start.daemon.close().catch(() => undefined);
    cleanupEphemeral();
    throw cause;
  }
}
