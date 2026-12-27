// Site contract types, runtime validators, gap computation, and atomic symlink-contained file I/O
// implementing `.agents/skills/syzygy/references/site-contract.md` (contract: 1).
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import {
  computeVisibleText,
  extractUnconditionalCssHidingRules,
  scanHeaderMeta,
  type CompiledHidingRule,
} from './css-html-scan.js';
import { screenDiagnostic } from './screen.js';

export const SITE_CONTRACT_VERSION = 1 as const;
export const SURFACES = ['polaris', 'orrery', 'trajectory'] as const;
export const LABELS = ['observed', 'inferred', 'unknown'] as const;
export const SOURCE_STATUSES = ['read', 'partial', 'absent', 'unreadable', 'withheld', 'not-attempted'] as const;
export const OWNER_RULING_TRACKED_READS = 'OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25';
export const NON_TRACKER_SOURCE_IDS: ReadonlySet<string> = new Set(['git-log', 'git-diff-tree', 'sec5-screening']);
export const INCOMPLETE_TRACKER_STATUSES: ReadonlySet<string> = new Set([
  'partial',
  'unreadable',
  'withheld',
  'not-attempted',
]);

export type SurfaceName = (typeof SURFACES)[number];
export type EpistemicLabel = (typeof LABELS)[number];
type SourceStatus = (typeof SOURCE_STATUSES)[number];

export interface CaptureRecord {
  readonly contract: 1;
  readonly project: {
    readonly name: string;
    readonly path: string;
    readonly kind: 'git' | 'folder';
  };
  readonly revision: string | null;
  readonly uncommitted: number | null;
  readonly behindRemote: number | 'unknown' | null;
  readonly capturedAt: string;
  readonly captureId: string;
  readonly madeBy: {
    readonly tool: string;
    readonly provider: string;
  };
}

export interface SurfaceSource {
  readonly id: string;
  readonly locator: string;
  readonly status: SourceStatus | string;
  readonly reason?: string;
  readonly readAt?: string;
  readonly sha256?: string;
}

interface SurfaceHeadline {
  readonly text: string;
  readonly label: EpistemicLabel | string;
  readonly sources?: readonly string[];
  readonly reason?: string;
}

interface SurfaceCoverage {
  readonly shown: number;
  readonly total: number | null;
  readonly rule: string;
  readonly leftOut?: readonly { readonly what: string; readonly why: string }[];
}

export interface SurfaceEntity {
  readonly id: string;
  readonly title: string;
  readonly label: EpistemicLabel | string;
  readonly sources?: readonly string[];
  readonly reason?: string;
  readonly facts: Readonly<Record<string, unknown>>;
}

export interface SurfaceLink {
  readonly from: string;
  readonly relation: string;
  readonly to: string;
  readonly label: EpistemicLabel | string;
  readonly sources?: readonly string[];
  readonly why?: string;
  readonly reason?: string;
}

interface SurfaceDisagreement {
  readonly text: string;
  readonly sources: readonly string[];
}

interface SurfaceUnknown {
  readonly question: string;
  readonly reason: string;
}

export interface SurfaceRecord {
  readonly contract: 1;
  readonly surface: SurfaceName;
  readonly revision: string | null;
  readonly captureId: string;
  readonly headline: SurfaceHeadline;
  readonly sources: readonly SurfaceSource[];
  readonly coverage: SurfaceCoverage;
  readonly entities: readonly SurfaceEntity[];
  readonly links: readonly SurfaceLink[];
  readonly disagreements: readonly SurfaceDisagreement[];
  readonly unknowns: readonly SurfaceUnknown[];
}

export type EvidenceAvailability =
  | { readonly kind: 'complete' }
  | { readonly kind: 'none-read'; readonly reason: string }
  | { readonly kind: 'incomplete'; readonly reason: string }
  | { readonly kind: 'unaligned'; readonly reason: string }
  | { readonly kind: 'page-missing'; readonly reason: string };

export type SurfaceRecordReadResult =
  | { readonly status: 'ok'; readonly record: SurfaceRecord; readonly rawData: unknown }
  | { readonly status: 'missing'; readonly reason: string }
  | { readonly status: 'invalid'; readonly reason: string; readonly rawData?: unknown }
  | { readonly status: 'revision-mismatch'; readonly reason: string; readonly record: SurfaceRecord; readonly rawData: unknown }
  | { readonly status: 'capture-mismatch'; readonly reason: string; readonly record: SurfaceRecord; readonly rawData: unknown };

export type GapKey =
  | 'goals-without-parts'
  | 'goals-without-open-work'
  | 'parts-without-goals'
  | 'open-work-without-goals';

interface GapItem {
  readonly id: string;
  readonly title: string;
  readonly surface: SurfaceName;
}

export interface GapMetric {
  readonly key: GapKey;
  readonly label: string;
  readonly count: number | 'unknown';
  readonly total: number | 'unknown';
  readonly share: number | null;
  readonly unknownReason?: string;
  readonly listedApartCount: number;
  readonly listedApartNote: string;
  readonly items: readonly GapItem[];
}

export interface ContractCheckItem {
  readonly id: number;
  readonly name: string;
  readonly passed: boolean;
  readonly checked: number;
  readonly detail: string;
  readonly failures: readonly string[];
}

export interface ContractCheckResult {
  readonly passed: boolean;
  readonly outDir: string;
  readonly checks: readonly ContractCheckItem[];
}

type LoadedSiteCaptureResult =
  | { readonly ok: true; readonly outReal: string; readonly capture: CaptureRecord }
  | { readonly ok: false; readonly exitCode: 2; readonly error: string };

type SiteWriteAuthFailureCode =
  | 'invalid-out-path'
  | 'out-inside-project'
  | 'out-contains-project'
  | 'out-inside-git-repo';

type AuthorizeSiteWriteRootResult =
  | { readonly ok: true; readonly outReal: string }
  | {
      readonly ok: false;
      readonly exitCode: 2;
      readonly code: SiteWriteAuthFailureCode;
      readonly error: string;
    };

interface LoadSiteCaptureOptions {
  readonly requireWritable?: boolean;
}

interface ComputeGapsOptions {
  readonly pagesPresent?: Partial<Record<SurfaceName, boolean>>;
}

type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] };

const COMMIT_HEX = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const SHA256_HEX = /^[0-9a-f]{64}$/u;
const CAPTURE_ID_RE = /^[A-Za-z0-9._:-]+$/u;
const MAX_CAPTURE_ID_LEN = 128;
const ISO_INSTANT_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u;
const GITHUB_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/u;
const GITHUB_REPO_RE = /^[A-Za-z0-9._-]+$/u;
const ACTIVE_GOAL_KINDS = new Set(['outcome', 'capability']);
const PRODUCT_PART_KINDS = new Set(['app', 'package', 'service']);
const CLOSED_WORK_STATES = new Set(['closed', 'deferred']);
const SAFE_ID_CHAR_RE = /^[A-Za-z0-9._~/:-]$/u;
const DEFAULT_MAX_FILE_BYTES = 32 * 1024 * 1024;
const READ_CHUNK_BYTES = 64 * 1024;

function isValidCaptureId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_CAPTURE_ID_LEN && CAPTURE_ID_RE.test(value);
}

/** Deterministic comparator for surface links ordered by `from`, then `relation`, then `to`. */
export function compareLinks(
  a: { readonly from: string; readonly relation: string; readonly to: string },
  b: { readonly from: string; readonly relation: string; readonly to: string },
): number {
  if (a.from !== b.from) return a.from < b.from ? -1 : 1;
  if (a.relation !== b.relation) return a.relation < b.relation ? -1 : 1;
  return a.to < b.to ? -1 : a.to > b.to ? 1 : 0;
}

/** Return a well-formed UTF-16 string, replacing unpaired surrogates with U+FFFD. */
export function toWellFormedString(raw: string): string {
  const maybe = (raw as string & { toWellFormed?: () => string }).toWellFormed;
  if (typeof maybe === 'function') return maybe.call(raw);
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < raw.length ? raw.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += raw[i]! + raw[i + 1]!;
        i += 1;
      } else {
        out += '\uFFFD';
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      out += '\uFFFD';
    } else {
      out += raw[i]!;
    }
  }
  return out;
}

/** Percent-encode characters outside `[A-Za-z0-9._~/:-]` with surrogate-safe well-formedness per site-contract.md. */
export function encodeContractSegment(raw: string): string {
  const wellFormed = toWellFormedString(raw);
  let out = '';
  for (const ch of wellFormed) {
    if (SAFE_ID_CHAR_RE.test(ch)) {
      out += ch;
    } else {
      out += encodeURIComponent(ch).replace(
        /[!'()*]/gu,
        (reserved) => `%${reserved.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
      );
    }
  }
  return out;
}

/** Return the trimmed string when `value` is a non-empty string, otherwise `undefined`. */
export function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Escape regex metacharacters in `text` for safe literal matching inside `new RegExp(...)`. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * Calendar-validated ISO-8601 UTC/offset instant parser returning epoch milliseconds or `null`.
 * Rejects impossible calendar dates (such as Feb 29 on non-leap years) and date-only strings.
 */
export function parseIsoInstant(value: string): number | null {
  const match = ISO_INSTANT_RE.exec(value);
  if (match === null) return null;
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  const hour = Number.parseInt(match[4]!, 10);
  const minute = Number.parseInt(match[5]!, 10);
  const second = Number.parseInt(match[6]!, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parse a GitHub remote URL into `{ owner, repo }` using strict GitHub owner/repo grammar
 * that rejects `.` and `..` traversal segments, credentials, queries, and fragments.
 */
export function parseGitHubRepo(
  remoteUrl: string,
): { readonly owner: string; readonly repo: string } | null {
  const trimmed = remoteUrl.trim();
  const match =
    /(?:^https?:\/\/github\.com\/|^ssh:\/\/git@github\.com\/|^git@github\.com:)([^/\s]+)\/([^/\s]+)$/iu.exec(
      trimmed,
    );
  if (match === null) return null;
  const owner = match[1]!;
  const rawRepo = match[2]!;
  const repo = rawRepo.endsWith('.git') ? rawRepo.slice(0, -4) : rawRepo;
  if (!GITHUB_OWNER_RE.test(owner)) return null;
  if (repo === '.' || repo === '..' || !GITHUB_REPO_RE.test(repo)) return null;
  return { owner, repo };
}

function isValidIsoInstant(value: string): boolean {
  return parseIsoInstant(value) !== null;
}

type PathProbe = 'absent' | 'directory' | 'file' | 'symlink' | 'other' | { readonly unreadable: string };

function probePath(target: string): PathProbe {
  try {
    const stats = fs.lstatSync(target);
    if (stats.isSymbolicLink()) return 'symlink';
    return stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : 'other';
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
    return code === 'ENOENT' || code === 'ENOTDIR' ? 'absent' : { unreadable: `${target} (${code})` };
  }
}

function isBareGitDirectory(directory: string): boolean | { readonly unreadable: string } {
  const head = probePath(path.join(directory, 'HEAD'));
  if (typeof head === 'object') return head;
  if (head !== 'file') return false;
  const objects = probePath(path.join(directory, 'objects'));
  const refs = probePath(path.join(directory, 'refs'));
  const commondir = probePath(path.join(directory, 'commondir'));
  for (const item of [objects, refs, commondir]) {
    if (typeof item === 'object') return item;
  }
  return (objects === 'directory' && refs === 'directory') || commondir === 'file';
}

/**
 * Walk upward from `realPath` to detect any enclosing Git repository (standard `.git` directory,
 * linked-worktree `.git` file, or bare repository). Fails closed on unreadable ancestors.
 */
export function findEnclosingGitRepo(realPath: string): string | undefined | { readonly unreadable: string } {
  let current = realPath;
  for (;;) {
    const here = probePath(current);
    if (typeof here === 'object') return here;
    if (here === 'directory') {
      const dotGit = probePath(path.join(current, '.git'));
      if (typeof dotGit === 'object') return dotGit;
      if (dotGit !== 'absent') return current;
      const bare = isBareGitDirectory(current);
      if (typeof bare === 'object') return bare;
      if (bare) return current;
    }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

/**
 * Single writable-site authorization boundary: resolves `outDir`, refuses any path inside
 * an enclosing Git repository, and (when `projectPathHint` is supplied) refuses any path
 * inside or containing `projectPathHint`.
 */
export function authorizeSiteWriteRoot(
  outDir: string,
  projectPathHint?: string,
): AuthorizeSiteWriteRootResult {
  const outIntent = resolvePathIntent(path.resolve(outDir));
  if (!outIntent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-out-path',
      error: `Output path cannot be resolved (${outIntent.reason}): ${outIntent.detail}`,
    };
  }
  const outReal = outIntent.realPath;

  if (projectPathHint !== undefined) {
    const projIntent = resolvePathIntent(path.resolve(projectPathHint));
    if (!projIntent.resolved) {
      return {
        ok: false,
        exitCode: 2,
        code: 'invalid-out-path',
        error: `Project path cannot be resolved (${projIntent.reason}): ${projIntent.detail}`,
      };
    }
    const projectReal = projIntent.realPath;
    if (isWithinPath(projectReal, outReal)) {
      return {
        ok: false,
        exitCode: 2,
        code: 'out-inside-project',
        error: `Output directory ${outReal} lies inside project ${projectReal}; choose a directory outside the project`,
      };
    }
    if (isWithinPath(outReal, projectReal)) {
      return {
        ok: false,
        exitCode: 2,
        code: 'out-contains-project',
        error: `Output directory ${outReal} contains project ${projectReal}; choose a directory outside the project hierarchy`,
      };
    }
  }

  const enclosing = findEnclosingGitRepo(outReal);
  if (typeof enclosing === 'object') {
    return {
      ok: false,
      exitCode: 2,
      code: 'invalid-out-path',
      error: `Output path cannot be inspected: ${enclosing.unreadable}`,
    };
  }
  if (enclosing !== undefined) {
    return {
      ok: false,
      exitCode: 2,
      code: 'out-inside-git-repo',
      error: `Output directory ${outReal} lies inside Git repository ${enclosing}; choose a directory outside every repository`,
    };
  }

  return { ok: true, outReal };
}

/**
 * Read a UTF-8 regular file bounded at `maxBytes` (default 32 MiB), validating symlink resolution,
 * optional containment within `containedRoot`, `lstatSync`/`statSync` regular-file status, and size before reading.
 */
export function readBoundedRegularFile(
  filePath: string,
  maxBytes = DEFAULT_MAX_FILE_BYTES,
  containedRoot?: string,
): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string } {
  const absPath = path.resolve(filePath);
  const intent = resolvePathIntent(absPath);
  if (!intent.resolved) {
    return {
      ok: false,
      error: `cannot resolve ${filePath} (${intent.reason}): ${intent.detail}`,
    };
  }
  if (containedRoot !== undefined) {
    const rootIntent = resolvePathIntent(path.resolve(containedRoot));
    if (!rootIntent.resolved) {
      return {
        ok: false,
        error: `cannot resolve root ${containedRoot} (${rootIntent.reason}): ${rootIntent.detail}`,
      };
    }
    if (!isWithinPath(rootIntent.realPath, intent.realPath)) {
      return {
        ok: false,
        error: `${filePath} escapes ${rootIntent.realPath}`,
      };
    }
  }
  try {
    fs.lstatSync(absPath);
  } catch (cause) {
    return {
      ok: false,
      error: `cannot inspect ${filePath} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`,
    };
  }
  let stats: fs.Stats;
  try {
    stats = fs.statSync(intent.realPath);
  } catch (cause) {
    return {
      ok: false,
      error: `cannot inspect ${filePath} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`,
    };
  }
  if (!stats.isFile()) {
    return { ok: false, error: `${filePath} is not a regular file` };
  }
  if (stats.size > maxBytes) {
    return { ok: false, error: `${filePath} exceeds the ${maxBytes} byte read limit` };
  }
  let fd: number;
  try {
    fd = fs.openSync(intent.realPath, 'r');
  } catch (cause) {
    return {
      ok: false,
      error: `cannot open ${filePath} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`,
    };
  }
  try {
    const fstats = fs.fstatSync(fd);
    if (!fstats.isFile()) {
      return { ok: false, error: `${filePath} is not a regular file` };
    }
    if (fstats.size > maxBytes) {
      return { ok: false, error: `${filePath} exceeds the ${maxBytes} byte read limit` };
    }
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const scratch = Buffer.allocUnsafe(Math.min(READ_CHUNK_BYTES, Math.max(1, maxBytes + 1)));
    for (;;) {
      const read = fs.readSync(fd, scratch, 0, scratch.length, null);
      if (read === 0) break;
      totalBytes += read;
      if (totalBytes > maxBytes) {
        return { ok: false, error: `${filePath} exceeds the ${maxBytes} byte read limit` };
      }
      chunks.push(Buffer.from(scratch.subarray(0, read)));
    }
    return { ok: true, text: Buffer.concat(chunks, totalBytes).toString('utf8') };
  } catch (cause) {
    return {
      ok: false,
      error: `cannot read ${filePath} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`,
    };
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // Ignore close error on already-failed read.
    }
  }
}

/** Read and parse a regular JSON file up to `maxBytes` (default 32 MiB) without echoing raw secret fragments on parse error. */
export function readBoundedJsonFile(
  filePath: string,
  maxBytes = DEFAULT_MAX_FILE_BYTES,
  containedRoot?: string,
): { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string } {
  const read = readBoundedRegularFile(filePath, maxBytes, containedRoot);
  if (!read.ok) return read;
  try {
    return { ok: true, data: JSON.parse(read.text) };
  } catch (cause) {
    const rawMsg = cause instanceof Error ? cause.message : String(cause);
    // Strip Node's quoted input excerpt (", \"...\" is not valid JSON") before SEC-5 screening so secret fragments never leak.
    const sanitized = rawMsg.replace(/,\s*"[\s\S]*"\s+is not valid JSON/u, ' (invalid JSON syntax)');
    const safeMsg = screenDiagnostic(sanitized, 'invalid JSON syntax');
    return { ok: false, error: `invalid JSON in ${filePath}: ${safeMsg}` };
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

/** Whether `inner`, a resolved path, equals `outer` or lies inside it (correctly allowing sibling names like `..site`). */
export function isWithinPath(outer: string, inner: string): boolean {
  const rel = path.relative(outer, inner);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/** Unwrap a fact that may be either a bare value or `{ value, label, sources }` per site-contract.md. */
export function unwrapFact(value: unknown): unknown {
  if (isRecord(value) && 'value' in value) return value.value;
  return value;
}

/** Active goal: kind `outcome` or `capability`, standing !== `retired`. */
export function isActiveGoal(entity: SurfaceEntity): boolean {
  const kind = unwrapFact(entity.facts['kind']);
  const standing = unwrapFact(entity.facts['standing']);
  return typeof kind === 'string' && ACTIVE_GOAL_KINDS.has(kind) && standing !== 'retired';
}

function isProductPart(entity: SurfaceEntity): boolean {
  const kind = unwrapFact(entity.facts['kind']);
  return typeof kind === 'string' && PRODUCT_PART_KINDS.has(kind);
}

function isOpenWork(entity: SurfaceEntity): boolean {
  const state = unwrapFact(entity.facts['state']);
  return !(typeof state === 'string' && CLOSED_WORK_STATES.has(state));
}

/** Validate `capture.json` against contract version 1. */
export function validateCaptureRecord(raw: unknown): ValidationResult<CaptureRecord> {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ['capture.json must be a JSON object'] };
  if (raw['contract'] !== SITE_CONTRACT_VERSION) errors.push(`capture.contract must be ${SITE_CONTRACT_VERSION}`);
  const project = raw['project'];
  let kind: 'git' | 'folder' | undefined;
  if (!isRecord(project)) {
    errors.push('capture.project must be an object');
  } else {
    if (!isNonEmptyString(project['name'])) errors.push('capture.project.name must be a non-empty string');
    if (!isNonEmptyString(project['path'])) errors.push('capture.project.path must be a non-empty string');
    if (project['kind'] !== 'git' && project['kind'] !== 'folder') {
      errors.push('capture.project.kind must be "git" or "folder"');
    } else {
      kind = project['kind'];
    }
  }
  const revision = raw['revision'];
  const uncommitted = raw['uncommitted'];
  const behindRemote = raw['behindRemote'];
  if (kind === 'folder') {
    if (revision !== null) errors.push('capture.revision must be null for kind "folder"');
    if (uncommitted !== null) errors.push('capture.uncommitted must be null for kind "folder"');
    if (behindRemote !== null) errors.push('capture.behindRemote must be null for kind "folder"');
  } else if (kind === 'git') {
    if (typeof revision !== 'string' || !COMMIT_HEX.test(revision)) {
      errors.push('capture.revision must be a full 40-hex (or 64-hex) Git commit SHA');
    }
    if (uncommitted !== null && !isNonNegativeInt(uncommitted)) {
      errors.push('capture.uncommitted must be a non-negative integer or null for kind "git"');
    }
    if (behindRemote !== 'unknown' && !isNonNegativeInt(behindRemote)) {
      errors.push('capture.behindRemote must be a non-negative integer or "unknown" for kind "git"');
    }
  }
  const capturedAt = raw['capturedAt'];
  if (!isNonEmptyString(capturedAt) || !isValidIsoInstant(capturedAt)) {
    errors.push('capture.capturedAt must be a valid ISO-8601 UTC or offset date-time string');
  }
  if (!isValidCaptureId(raw['captureId'])) {
    errors.push(`capture.captureId must be a non-empty string (<= ${MAX_CAPTURE_ID_LEN} chars) matching /^[A-Za-z0-9._:-]+$/`);
  }
  const madeBy = raw['madeBy'];
  if (!isRecord(madeBy)) {
    errors.push('capture.madeBy must be an object');
  } else {
    if (!isNonEmptyString(madeBy['tool'])) errors.push('capture.madeBy.tool must be a non-empty string');
    if (!isNonEmptyString(madeBy['provider'])) errors.push('capture.madeBy.provider must be a non-empty string');
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: raw as unknown as CaptureRecord };
}

/** Validate the structural contract of a surface JSON file (`polaris.json`, `orrery.json`, `trajectory.json`).
 * Epistemic label companion fields, source-ref resolution, and cross-surface link semantics are checked
 * separately by Check 2 and Check 5 so each check reports its own failures cleanly. */
export function validateSurfaceRecord(raw: unknown, expectedSurface?: SurfaceName): ValidationResult<SurfaceRecord> {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ['surface record must be a JSON object'] };
  if (raw['contract'] !== SITE_CONTRACT_VERSION) errors.push(`surface.contract must be ${SITE_CONTRACT_VERSION}`);
  const surface = raw['surface'];
  if (typeof surface !== 'string' || !(SURFACES as readonly string[]).includes(surface)) {
    errors.push(`surface.surface must be one of ${SURFACES.join(', ')}`);
  } else if (expectedSurface !== undefined && surface !== expectedSurface) {
    errors.push(`surface.surface must be ${JSON.stringify(expectedSurface)}, got ${JSON.stringify(surface)}`);
  }
  const revision = raw['revision'];
  if (revision !== null && !isNonEmptyString(revision)) {
    errors.push('surface.revision must be null or a non-empty commit string');
  }
  if (!isValidCaptureId(raw['captureId'])) {
    errors.push(`surface.captureId must be a non-empty string (<= ${MAX_CAPTURE_ID_LEN} chars) matching /^[A-Za-z0-9._:-]+$/`);
  }
  const headline = raw['headline'];
  if (!isRecord(headline)) {
    errors.push('surface.headline must be an object');
  } else {
    if (!isNonEmptyString(headline['text'])) errors.push('surface.headline.text must be a non-empty string');
    if (typeof headline['label'] !== 'string') errors.push('surface.headline.label must be a string');
    if (headline['sources'] !== undefined && !isStringArray(headline['sources'])) {
      errors.push('surface.headline.sources must be an array of strings when present');
    }
  }
  const sources = raw['sources'];
  if (!Array.isArray(sources)) {
    errors.push('surface.sources must be an array');
  } else {
    sources.forEach((entry, index) => {
      if (!isRecord(entry)) {
        errors.push(`surface.sources[${index}] must be an object`);
        return;
      }
      if (!isNonEmptyString(entry['id'])) errors.push(`surface.sources[${index}].id must be a non-empty string`);
      if (!isNonEmptyString(entry['locator'])) errors.push(`surface.sources[${index}].locator must be a non-empty string`);
      if (typeof entry['status'] !== 'string') errors.push(`surface.sources[${index}].status must be a string`);
      if (entry['readAt'] !== undefined && (typeof entry['readAt'] !== 'string' || parseIsoInstant(entry['readAt']) === null)) {
        errors.push(`surface.sources[${index}].readAt must be a valid ISO-8601 UTC or offset date-time string when present`);
      }
      if (entry['sha256'] !== undefined && (typeof entry['sha256'] !== 'string' || !SHA256_HEX.test(entry['sha256']))) {
        errors.push(`surface.sources[${index}].sha256 must be a lowercase 64-hex SHA-256 digest when present`);
      }
    });
  }
  const coverage = raw['coverage'];
  if (!isRecord(coverage)) {
    errors.push('surface.coverage must be an object');
  } else {
    const shownValid = isNonNegativeInt(coverage['shown']);
    if (!shownValid) errors.push('surface.coverage.shown must be a non-negative integer');
    const totalValid = coverage['total'] === null || isNonNegativeInt(coverage['total']);
    if (!totalValid) {
      errors.push('surface.coverage.total must be null or a non-negative integer');
    }
    if (shownValid && typeof coverage['total'] === 'number' && isNonNegativeInt(coverage['total']) && (coverage['shown'] as number) > coverage['total']) {
      errors.push(`surface.coverage.shown (${String(coverage['shown'])}) must not exceed surface.coverage.total (${String(coverage['total'])})`);
    }
    if (!isNonEmptyString(coverage['rule'])) errors.push('surface.coverage.rule must be a non-empty string');
    if (coverage['leftOut'] !== undefined) {
      if (!Array.isArray(coverage['leftOut'])) {
        errors.push('surface.coverage.leftOut must be an array when present');
      } else {
        coverage['leftOut'].forEach((item, index) => {
          if (!isRecord(item) || !isNonEmptyString(item['what']) || !isNonEmptyString(item['why'])) {
            errors.push(`surface.coverage.leftOut[${index}] must have non-empty string "what" and "why"`);
          }
        });
      }
    }
  }
  const entities = raw['entities'];
  if (!Array.isArray(entities)) {
    errors.push('surface.entities must be an array');
  } else {
    entities.forEach((entity, index) => {
      if (!isRecord(entity)) {
        errors.push(`surface.entities[${index}] must be an object`);
        return;
      }
      if (!isNonEmptyString(entity['id'])) errors.push(`surface.entities[${index}].id must be a non-empty string`);
      if (!isNonEmptyString(entity['title'])) errors.push(`surface.entities[${index}].title must be a non-empty string`);
      if (typeof entity['label'] !== 'string') errors.push(`surface.entities[${index}].label must be a string`);
      if (entity['sources'] !== undefined && !isStringArray(entity['sources'])) {
        errors.push(`surface.entities[${index}].sources must be an array of strings when present`);
      }
      if (!isRecord(entity['facts'])) errors.push(`surface.entities[${index}].facts must be an object`);
    });
  }
  const links = raw['links'];
  if (!Array.isArray(links)) {
    errors.push('surface.links must be an array');
  } else {
    links.forEach((link, index) => {
      if (!isRecord(link)) {
        errors.push(`surface.links[${index}] must be an object`);
        return;
      }
      if (!isNonEmptyString(link['from'])) errors.push(`surface.links[${index}].from must be a non-empty string`);
      if (!isNonEmptyString(link['relation'])) errors.push(`surface.links[${index}].relation must be a non-empty string`);
      if (!isNonEmptyString(link['to'])) errors.push(`surface.links[${index}].to must be a non-empty string`);
      if (typeof link['label'] !== 'string') errors.push(`surface.links[${index}].label must be a string`);
      if (link['sources'] !== undefined && !isStringArray(link['sources'])) {
        errors.push(`surface.links[${index}].sources must be an array of strings when present`);
      }
    });
  }
  const disagreements = raw['disagreements'];
  if (!Array.isArray(disagreements)) {
    errors.push('surface.disagreements must be an array');
  } else {
    disagreements.forEach((item, index) => {
      if (!isRecord(item) || !isNonEmptyString(item['text']) || !isStringArray(item['sources'])) {
        errors.push(`surface.disagreements[${index}] must have non-empty "text" and string[] "sources"`);
      }
    });
  }
  const unknowns = raw['unknowns'];
  if (!Array.isArray(unknowns)) {
    errors.push('surface.unknowns must be an array');
  } else {
    unknowns.forEach((item, index) => {
      if (!isRecord(item) || !isNonEmptyString(item['question']) || !isNonEmptyString(item['reason'])) {
        errors.push(`surface.unknowns[${index}] must have non-empty "question" and "reason"`);
      }
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: raw as unknown as SurfaceRecord };
}

/** Whether a surface record has at least one `read` or `partial` source. */
export function hasReadSource(record: SurfaceRecord | null): boolean {
  return record !== null && record.sources.some((source) => source.status === 'read' || source.status === 'partial');
}

const SUPERSEDED_MANIFEST_FALLBACK_IDS: ReadonlySet<string> = new Set([
  'package-json',
  'pyproject-toml',
  'cargo-toml',
  'go-mod',
]);

function isNonGoalPopulationPolarisSource(source: SurfaceSource): boolean {
  if (NON_TRACKER_SOURCE_IDS.has(source.id)) return true;
  if (source.status === 'withheld' && source.id.startsWith('withheld-')) return true;
  if (
    source.status === 'not-attempted' &&
    SUPERSEDED_MANIFEST_FALLBACK_IDS.has(source.id) &&
    /fallback skipped/iu.test(source.reason ?? '')
  ) {
    return true;
  }
  return false;
}

/**
 * Assess Polaris evidence completeness for gap computation and sibling pages.
 * Excludes non-goal-population bookkeeping (`sec5-screening`, withheld credential paths,
 * superseded manifest fallbacks) and flags any incomplete goal source (`partial`, `unreadable`,
 * `withheld`, `not-attempted`) or null `coverage.total` as `incomplete`.
 * A 100%-read repo with active goals and no overall `purpose` paragraph (or whose purpose headline
 * alone hit SEC-5) keeps `{ kind: 'complete' }` so numeric Overview gaps stay intact.
 */
export function assessPolarisEvidence(
  polaris: SurfaceRecord | null,
  pagePresent = true,
): EvidenceAvailability {
  if (!pagePresent) {
    return { kind: 'page-missing', reason: 'polaris/index.html was not generated or is stale for this capture.' };
  }
  if (polaris === null) {
    return { kind: 'none-read', reason: 'Polaris had no read or partial sources.' };
  }
  const goalSources = polaris.sources.filter((source) => !isNonGoalPopulationPolarisSource(source));
  const anyGoalSourceReadOrPartial = goalSources.some(
    (source) => source.status === 'read' || source.status === 'partial',
  );
  if (!anyGoalSourceReadOrPartial) {
    return { kind: 'none-read', reason: 'Polaris had no read or partial sources.' };
  }
  const incompleteGoalSources = goalSources.filter((source) => INCOMPLETE_TRACKER_STATUSES.has(source.status));
  if (incompleteGoalSources.length > 0 || polaris.coverage.total === null) {
    const reason =
      incompleteGoalSources.length > 0
        ? `Polaris goal source coverage is incomplete (${incompleteGoalSources.map((s) => `${s.id}: ${s.status}`).join(', ')}).`
        : 'Polaris goal source coverage is incomplete (total population is unknown).';
    return { kind: 'incomplete', reason };
  }
  return { kind: 'complete' };
}

/**
 * Assess Orrery evidence completeness for gap computation and sibling pages.
 * Distinguishes `unaligned` (`orrery-snapshot` with `status: 'partial'`) and `incomplete`
 * (any incomplete inventory source such as partial folder walk, null `coverage.total`, or `unknown` headline)
 * so neither produces numerical pinned-revision gaps.
 */
export function assessOrreryEvidence(
  orrery: SurfaceRecord | null,
  pagePresent = true,
): EvidenceAvailability {
  if (!pagePresent) {
    return { kind: 'page-missing', reason: 'orrery/index.html was not generated or is stale for this capture.' };
  }
  if (orrery === null) {
    return { kind: 'none-read', reason: 'Orrery had no read or partial sources.' };
  }
  const invSources = orrery.sources.filter(
    (source) => !NON_TRACKER_SOURCE_IDS.has(source.id) && !(source.id === 'credential-paths' && source.status === 'withheld'),
  );
  const anyInvReadOrPartial = invSources.some(
    (source) => source.status === 'read' || source.status === 'partial',
  );
  if (!anyInvReadOrPartial) {
    return { kind: 'none-read', reason: 'Orrery had no read or partial sources.' };
  }
  const partialSnapshot = invSources.find((s) => s.id === 'orrery-snapshot' && s.status === 'partial');
  if (partialSnapshot !== undefined) {
    const reason =
      asNonEmptyString(orrery.headline.reason) ??
      asNonEmptyString(partialSnapshot.reason) ??
      'Orrery snapshot is not aligned with the pinned revision.';
    return { kind: 'unaligned', reason };
  }
  const incompleteInvSources = invSources.filter((source) => INCOMPLETE_TRACKER_STATUSES.has(source.status));
  if (incompleteInvSources.length > 0 || orrery.coverage.total === null || orrery.headline.label === 'unknown') {
    let reason: string;
    if (incompleteInvSources.length > 0) {
      const detail = incompleteInvSources.map((s) => `${s.id}: ${s.status}`).join(', ');
      reason = `Orrery inventory coverage is incomplete (${detail}).`;
    } else if (orrery.coverage.total === null) {
      reason = 'Orrery inventory coverage is incomplete (total population is unknown).';
    } else {
      reason =
        asNonEmptyString(orrery.headline.reason) ??
        'Orrery inventory coverage is incomplete (headline is unknown).';
    }
    return { kind: 'incomplete', reason };
  }
  return { kind: 'complete' };
}

/**
 * Assess Trajectory open-work evidence completeness for gap computation and page copy.
 * Distinguishes `none-read` (zero read/partial trackers) from `incomplete` (at least one tracker read/partial,
 * but another tracker was partial/unreadable/withheld/not-attempted, or `coverage.total === null`, or `headline.label === 'unknown'`).
 */
export function assessTrajectoryOpenWorkEvidence(
  trajectory: SurfaceRecord | null,
  pagePresent = true,
): EvidenceAvailability {
  if (!pagePresent) {
    return { kind: 'page-missing', reason: 'trajectory/index.html was not generated or is stale for this capture.' };
  }
  if (trajectory === null) {
    return { kind: 'none-read', reason: 'No open-work tracker was read.' };
  }
  const trackerSources = trajectory.sources.filter((source) => !NON_TRACKER_SOURCE_IDS.has(source.id));
  const anyTrackerReadOrPartial = trackerSources.some(
    (source) => source.status === 'read' || source.status === 'partial',
  );
  if (!anyTrackerReadOrPartial) {
    return { kind: 'none-read', reason: 'No open-work tracker was read.' };
  }
  const incompleteTrackers = trackerSources.filter((source) => INCOMPLETE_TRACKER_STATUSES.has(source.status));
  if (incompleteTrackers.length > 0 || trajectory.coverage.total === null || trajectory.headline.label === 'unknown') {
    let reason: string;
    if (incompleteTrackers.length > 0) {
      const detail = incompleteTrackers.map((s) => `${s.id}: ${s.status}`).join(', ');
      reason = `Open-work tracker coverage is incomplete (${detail}).`;
    } else if (trajectory.coverage.total === null) {
      reason = 'Open-work tracker coverage is incomplete (total population is unknown).';
    } else {
      reason =
        asNonEmptyString(trajectory.headline.reason) ??
        'Open-work tracker coverage is incomplete (headline is unknown).';
    }
    return { kind: 'incomplete', reason };
  }
  return { kind: 'complete' };
}

/** Test seam: whether a trajectory surface record has complete open-work tracker evidence. */
export function hasOpenWorkEvidence(trajectory: SurfaceRecord | null): boolean {
  return assessTrajectoryOpenWorkEvidence(trajectory).kind === 'complete';
}

interface GapContributorStatus {
  readonly surface: SurfaceName;
  readonly availability: EvidenceAvailability;
}

/** Compute the four site-contract gap metrics from the three surface records. */
export function computeGaps(
  polaris: SurfaceRecord,
  orrery: SurfaceRecord,
  trajectory: SurfaceRecord,
  options?: ComputeGapsOptions,
): readonly GapMetric[] {
  const pagesPresent = options?.pagesPresent;
  const polarisPagePresent = pagesPresent?.polaris !== false;
  const orreryPagePresent = pagesPresent?.orrery !== false;
  const trajectoryPagePresent = pagesPresent?.trajectory !== false;

  const polarisAvailability = assessPolarisEvidence(polaris, polarisPagePresent);
  const orreryAvailability = assessOrreryEvidence(orrery, orreryPagePresent);
  const trajectoryAvailability = assessTrajectoryOpenWorkEvidence(trajectory, trajectoryPagePresent);

  const polarisReady = polarisAvailability.kind === 'complete';
  const orreryReady = orreryAvailability.kind === 'complete';
  const trajectoryReady = trajectoryAvailability.kind === 'complete';

  const polarisStatus: GapContributorStatus = { surface: 'polaris', availability: polarisAvailability };
  const orreryStatus: GapContributorStatus = { surface: 'orrery', availability: orreryAvailability };
  const trajectoryStatus: GapContributorStatus = { surface: 'trajectory', availability: trajectoryAvailability };

  const activeGoals = polaris.entities.filter(isActiveGoal);
  const activeGoalIds = new Set(activeGoals.map((goal) => goal.id));
  const nonActiveGoalsCount = polaris.entities.length - activeGoals.length;

  const productParts = orrery.entities.filter(isProductPart);
  const allPartIds = new Set(orrery.entities.map((part) => part.id));
  const nonProductPartsCount = orrery.entities.length - productParts.length;

  const openWork = trajectory.entities.filter(isOpenWork);
  const openWorkIds = new Set(openWork.map((work) => work.id));
  const deferredWorkCount = trajectory.entities.filter((work) => unwrapFact(work.facts['state']) === 'deferred').length;
  const closedWorkCount = trajectory.entities.filter((work) => unwrapFact(work.facts['state']) === 'closed').length;

  // Goals realized by at least one recorded part.
  const realizedGoals = new Set<string>();
  const partsRealizingActiveGoal = new Set<string>();
  for (const link of orrery.links) {
    if (link.relation !== 'realizes') continue;
    if (allPartIds.has(link.from) && activeGoalIds.has(link.to)) {
      realizedGoals.add(link.to);
      partsRealizingActiveGoal.add(link.from);
    }
  }

  // Goals served by at least one open work item, and open work items serving an active goal.
  const servedGoals = new Set<string>();
  const openWorkServingActiveGoal = new Set<string>();
  for (const link of trajectory.links) {
    if (link.relation !== 'serves') continue;
    if (openWorkIds.has(link.from) && activeGoalIds.has(link.to)) {
      servedGoals.add(link.to);
      openWorkServingActiveGoal.add(link.from);
    }
  }

  const goalsWithoutParts = activeGoals.filter((goal) => !realizedGoals.has(goal.id));
  const goalsWithoutOpenWork = activeGoals.filter((goal) => !servedGoals.has(goal.id));
  const partsWithoutGoals = productParts.filter((part) => !partsRealizingActiveGoal.has(part.id));
  const openWorkWithoutGoals = openWork.filter((work) => !openWorkServingActiveGoal.has(work.id));

  const share = (count: number, total: number): number => (total === 0 ? 0 : count / total);

  const workApartNote = closedWorkCount > 0
    ? `${deferredWorkCount} deferred listed apart; ${closedWorkCount} closed (historical)`
    : `${deferredWorkCount} deferred listed apart`;

  const makeMetric = (params: {
    readonly key: GapKey;
    readonly label: string;
    readonly universeRead: boolean;
    readonly contributors: readonly GapContributorStatus[];
    readonly items: readonly GapItem[];
    readonly total: number;
    readonly listedApartCount: number;
    readonly listedApartNote: string;
  }): GapMetric => {
    const missing = params.contributors.filter(
      (c): c is { readonly surface: SurfaceName; readonly availability: Exclude<EvidenceAvailability, { readonly kind: 'complete' }> } =>
        c.availability.kind !== 'complete',
    );
    if (missing.length > 0) {
      const reasons = missing.map((m) => m.availability.reason.replace(/\.+$/u, ''));
      return {
        key: params.key,
        label: params.label,
        count: 'unknown',
        total: params.universeRead ? params.total : 'unknown',
        share: null,
        unknownReason: `Gap count is unknown: ${reasons.join('; ')}.`,
        listedApartCount: params.listedApartCount,
        listedApartNote: params.listedApartNote,
        items: [],
      };
    }
    return {
      key: params.key,
      label: params.label,
      count: params.items.length,
      total: params.total,
      share: share(params.items.length, params.total),
      listedApartCount: params.listedApartCount,
      listedApartNote: params.listedApartNote,
      items: params.items,
    };
  };

  return [
    makeMetric({
      key: 'goals-without-parts',
      label: 'Active goals with no part realizing them',
      universeRead: polarisReady,
      contributors: [polarisStatus, orreryStatus],
      items: goalsWithoutParts.map((goal) => ({ id: goal.id, title: goal.title, surface: 'polaris' })),
      total: activeGoals.length,
      listedApartCount: nonActiveGoalsCount,
      listedApartNote: `${nonActiveGoalsCount} non-active goal(s) listed apart (purpose, limit, or retired)`,
    }),
    makeMetric({
      key: 'goals-without-open-work',
      label: 'Active goals with no open work serving them',
      universeRead: polarisReady,
      contributors: [polarisStatus, trajectoryStatus],
      items: goalsWithoutOpenWork.map((goal) => ({ id: goal.id, title: goal.title, surface: 'polaris' })),
      total: activeGoals.length,
      listedApartCount: nonActiveGoalsCount,
      listedApartNote: `${nonActiveGoalsCount} non-active goal(s) listed apart (purpose, limit, or retired)`,
    }),
    makeMetric({
      key: 'parts-without-goals',
      label: 'Product parts realizing no goal',
      universeRead: orreryReady,
      contributors: [orreryStatus, polarisStatus],
      items: partsWithoutGoals.map((part) => ({ id: part.id, title: part.title, surface: 'orrery' })),
      total: productParts.length,
      listedApartCount: nonProductPartsCount,
      listedApartNote: `${nonProductPartsCount} non-product part(s) listed apart`,
    }),
    makeMetric({
      key: 'open-work-without-goals',
      label: 'Open work serving no goal',
      universeRead: trajectoryReady,
      contributors: [trajectoryStatus, polarisStatus],
      items: openWorkWithoutGoals.map((work) => ({ id: work.id, title: work.title, surface: 'trajectory' })),
      total: openWork.length,
      listedApartCount: deferredWorkCount,
      listedApartNote: workApartNote,
    }),
  ];
}

function isSameGitRepoSubdir(repoRootReal: string, candidateReal: string): boolean {
  if (!isWithinPath(repoRootReal, candidateReal)) return false;
  let current = candidateReal;
  while (current !== repoRootReal) {
    try {
      fs.lstatSync(path.join(current, '.git'));
      // Intervening nested Git repository / submodule boundary.
      return false;
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') return false;
    }
    const parent = path.dirname(current);
    if (parent === current) return false;
    current = parent;
  }
  return true;
}

/**
 * Unified bounded capture loader validating `<outDir>/data/capture.json` within `outReal`,
 * enforcing `authorizeSiteWriteRoot` by default (`requireWritable: true` for all writing stages,
 * `false` for read-only `check`/`diff`), and optionally verifying `expectedProjectPath`
 * (accepting subdirectories within the same Git repo, requiring exact canonical match for plain folders).
 */
export function loadValidatedSiteCapture(
  outDir: string,
  expectedProjectPath?: string,
  options?: LoadSiteCaptureOptions,
): LoadedSiteCaptureResult {
  const requireWritable = options?.requireWritable ?? true;
  let outReal: string;

  if (requireWritable) {
    const auth = authorizeSiteWriteRoot(outDir, expectedProjectPath);
    if (!auth.ok) {
      return { ok: false, exitCode: 2, error: auth.error };
    }
    outReal = auth.outReal;
  } else {
    const outIntent = resolvePathIntent(path.resolve(outDir));
    if (!outIntent.resolved) {
      return {
        ok: false,
        exitCode: 2,
        error: `output directory cannot be resolved (${outIntent.reason}): ${outIntent.detail}`,
      };
    }
    outReal = outIntent.realPath;
  }

  const captureRaw = readBoundedJsonFile(path.join(outReal, 'data', 'capture.json'), DEFAULT_MAX_FILE_BYTES, outReal);
  if (!captureRaw.ok) {
    return { ok: false, exitCode: 2, error: captureRaw.error };
  }
  const validated = validateCaptureRecord(captureRaw.data);
  if (!validated.ok) {
    return { ok: false, exitCode: 2, error: `capture.json invalid: ${validated.errors.join('; ')}` };
  }
  const capture = validated.value;

  if (requireWritable) {
    const authAgainstCapture = authorizeSiteWriteRoot(outReal, capture.project.path);
    if (!authAgainstCapture.ok) {
      return { ok: false, exitCode: 2, error: authAgainstCapture.error };
    }
  }

  if (expectedProjectPath !== undefined) {
    const projectIntent = resolvePathIntent(path.resolve(expectedProjectPath));
    if (!projectIntent.resolved) {
      return {
        ok: false,
        exitCode: 2,
        error: `project path cannot be resolved (${projectIntent.reason}): ${projectIntent.detail}`,
      };
    }
    const captureProjIntent = resolvePathIntent(path.resolve(capture.project.path));
    if (!captureProjIntent.resolved) {
      return {
        ok: false,
        exitCode: 2,
        error: `capture.project.path cannot be resolved (${captureProjIntent.reason}): ${captureProjIntent.detail}`,
      };
    }
    const exactMatch = projectIntent.realPath === captureProjIntent.realPath;
    const gitSubdirMatch =
      !exactMatch &&
      capture.project.kind === 'git' &&
      isSameGitRepoSubdir(captureProjIntent.realPath, projectIntent.realPath);
    if (!exactMatch && !gitSubdirMatch) {
      return {
        ok: false,
        exitCode: 2,
        error: `project path ${projectIntent.realPath} does not match capture.project.path ${captureProjIntent.realPath}`,
      };
    }
  }

  return { ok: true, outReal, capture };
}

interface VerifyHeaderMetaFreshnessOptions {
  readonly pageRel?: string;
  readonly linkedCssRules?: readonly CompiledHidingRule[];
  readonly cssRuleCache?: Map<string, readonly CompiledHidingRule[]>;
}

interface HeaderMetaFreshnessResult {
  readonly ok: boolean;
  readonly metaBarText: string | null;
  readonly failures: readonly string[];
}

function hasExactDelimitedToken(text: string, token: string): boolean {
  if (token.length === 0) return false;
  const re = new RegExp(`(?<![A-Za-z0-9._:+-])${escapeRegExp(token)}(?![A-Za-z0-9._:+-])`, 'u');
  return re.test(text);
}

/**
 * Resolve all linked local `<link rel="stylesheet" href="...">` files under `outReal` relative to
 * `pageRel` and compile their unconditional CSS hiding rules (shared by `verifyHeaderMetaFreshness`
 * and `check.ts` so Check 1, Join, and Diff apply identical stylesheet hiding rules).
 */
export function loadLinkedStylesheetHidingRules(
  outReal: string,
  pageRel: string,
  stylesheetHrefs: readonly string[],
  cssRuleCache?: Map<string, readonly CompiledHidingRule[]>,
): readonly CompiledHidingRule[] {
  const rules: CompiledHidingRule[] = [];
  const pageDir = path.dirname(path.join(outReal, pageRel));
  for (const href of stylesheetHrefs) {
    const trimmed = href.trim();
    if (trimmed.length === 0) continue;
    const cleaned = trimmed.replace(/[\u0000-\u001f\u007f]+/gu, '');
    if (/^(?:https?:|ftp:|wss?:|\/\/|data:|mailto:|tel:)/iu.test(cleaned)) continue;
    const rawPath = trimmed.split('#')[0]!.split('?')[0]!;
    if (
      rawPath === '' ||
      rawPath.startsWith('/') ||
      path.isAbsolute(rawPath) ||
      /^[a-z][a-z0-9+.-]*:/iu.test(rawPath)
    ) {
      continue;
    }
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      continue;
    }
    if (decodedPath.startsWith('/') || path.isAbsolute(decodedPath)) continue;
    const candidate = path.resolve(pageDir, decodedPath);
    const intent = resolvePathIntent(candidate);
    if (!intent.resolved || !isWithinPath(outReal, intent.realPath)) continue;
    let cached = cssRuleCache?.get(intent.realPath);
    if (cached === undefined) {
      const cssRel = path.relative(outReal, intent.realPath).split(path.sep).join('/');
      const read = readBoundedRegularFile(intent.realPath, undefined, outReal);
      cached = read.ok ? extractUnconditionalCssHidingRules(read.text, cssRel) : [];
      cssRuleCache?.set(intent.realPath, cached);
    }
    for (const rule of cached) {
      rules.push(rule);
    }
  }
  return rules;
}

/**
 * Shared header-meta freshness validator used by BOTH `detectSurfacePagesPresent` (Join & Diff)
 * AND Check 1 (`check.ts`):
 * - Requires visible text strictly inside an element carrying class `meta-bar` inside
 *   `<header class="site-header-meta">`.
 * - Applies inline `<style>` hiding rules AND every linked local stylesheet inside `outReal`.
 * - Matches `capture.capturedAt`, `capture.captureId`, and (for Git) `capture.revision.slice(0, 12)`
 *   (or exact full `capture.revision`) as exact delimited tokens rather than bare substrings.
 */
export function verifyHeaderMetaFreshness(
  outReal: string,
  html: string,
  capture: Pick<CaptureRecord, 'capturedAt' | 'captureId' | 'revision' | 'project'>,
  linkedCssRulesOrOptions?: readonly CompiledHidingRule[] | VerifyHeaderMetaFreshnessOptions,
): HeaderMetaFreshnessResult {
  const opts: VerifyHeaderMetaFreshnessOptions = Array.isArray(linkedCssRulesOrOptions)
    ? { linkedCssRules: linkedCssRulesOrOptions }
    : ((linkedCssRulesOrOptions as VerifyHeaderMetaFreshnessOptions | undefined) ?? {});
  const pageRel = opts.pageRel ?? 'index.html';
  const scanned = scanHeaderMeta(html);
  if (scanned.metaBarSegmentGroups.length === 0) {
    return {
      ok: false,
      metaBarText: null,
      failures: ['missing visible .meta-bar inside <header class="site-header-meta">'],
    };
  }

  const linkedRules =
    opts.linkedCssRules !== undefined
      ? opts.linkedCssRules
      : loadLinkedStylesheetHidingRules(outReal, pageRel, scanned.stylesheetHrefs, opts.cssRuleCache);
  const allRules =
    linkedRules.length === 0
      ? scanned.inlineRules
      : scanned.inlineRules.length === 0
        ? linkedRules
        : [...scanned.inlineRules, ...linkedRules];

  const visibleTexts = scanned.metaBarSegmentGroups
    .map((segs) => computeVisibleText(segs, allRules))
    .filter((t) => t.length > 0);
  if (visibleTexts.length === 0) {
    return {
      ok: false,
      metaBarText: null,
      failures: ['missing visible .meta-bar inside <header class="site-header-meta">'],
    };
  }

  const metaBarText = visibleTexts.join(' ');
  const failures: string[] = [];
  if (!hasExactDelimitedToken(metaBarText, capture.capturedAt)) {
    failures.push(
      `.meta-bar inside <header class="site-header-meta"> does not contain visible exact capture.capturedAt ${JSON.stringify(capture.capturedAt)} (page may be stale)`,
    );
  }
  if (capture.project.kind === 'git' && capture.revision !== null) {
    const shortRev = capture.revision.slice(0, 12);
    if (
      !hasExactDelimitedToken(metaBarText, shortRev) &&
      !hasExactDelimitedToken(metaBarText, capture.revision)
    ) {
      failures.push(
        `.meta-bar inside <header class="site-header-meta"> does not contain visible exact pinned revision ${JSON.stringify(shortRev)} (page may be stale)`,
      );
    }
  }
  if (!hasExactDelimitedToken(metaBarText, capture.captureId)) {
    failures.push(
      `.meta-bar inside <header class="site-header-meta"> does not contain visible exact capture.captureId ${JSON.stringify(capture.captureId)} (page may be stale)`,
    );
  }

  return {
    ok: failures.length === 0,
    metaBarText,
    failures,
  };
}

/**
 * Check which of the three surface HTML pages exist, are non-empty inside `outReal`,
 * AND are fresh for `capture` via `verifyHeaderMetaFreshness` (visible `.meta-bar` inside
 * `<header class="site-header-meta">`, applying all linked local stylesheets and exact delimited
 * token matching for `capture.capturedAt`, `capture.captureId`, and pinned Git revision).
 */
export function detectSurfacePagesPresent(
  outReal: string,
  capture: Pick<CaptureRecord, 'capturedAt' | 'captureId' | 'revision' | 'project'>,
): Readonly<Record<SurfaceName, boolean>> {
  const cssRuleCache = new Map<string, readonly CompiledHidingRule[]>();

  const present = (surface: SurfaceName): boolean => {
    const pageRel = `${surface}/index.html`;
    const read = readBoundedRegularFile(path.join(outReal, pageRel), undefined, outReal);
    if (!read.ok || read.text.trim().length === 0) return false;
    return verifyHeaderMetaFreshness(outReal, read.text, capture, { pageRel, cssRuleCache }).ok;
  };
  return {
    polaris: present('polaris'),
    orrery: present('orrery'),
    trajectory: present('trajectory'),
  };
}

/**
 * Shared bounded surface-record reader enforcing symlink containment, structural contract validation,
 * revision match (`record.revision === capture.revision`), and strict required capture-generation match
 * (`record.captureId === capture.captureId`, else `'capture-mismatch'`).
 */
export function readValidatedSurfaceRecord(
  outReal: string,
  surface: SurfaceName,
  capture: Pick<CaptureRecord, 'revision' | 'captureId'>,
): SurfaceRecordReadResult {
  const filePath = path.join(outReal, 'data', `${surface}.json`);
  const intent = resolvePathIntent(path.resolve(filePath));
  if (!intent.resolved) {
    return {
      status: 'invalid',
      reason: `data/${surface}.json cannot be resolved (${intent.reason}): ${intent.detail}`,
    };
  }
  if (!isWithinPath(outReal, intent.realPath)) {
    return {
      status: 'invalid',
      reason: `data/${surface}.json escapes the site output directory.`,
    };
  }
  try {
    const lstats = fs.lstatSync(filePath);
    if (lstats.isSymbolicLink()) {
      return {
        status: 'invalid',
        reason: `data/${surface}.json is a symbolic link and was refused.`,
      };
    }
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return {
        status: 'missing',
        reason: `data/${surface}.json has not been generated yet.`,
      };
    }
    return {
      status: 'invalid',
      reason: `data/${surface}.json cannot be inspected (${code ?? 'unknown-error'}).`,
    };
  }

  const raw = readBoundedJsonFile(filePath, DEFAULT_MAX_FILE_BYTES, outReal);
  if (!raw.ok) {
    return { status: 'invalid', reason: raw.error };
  }
  const validated = validateSurfaceRecord(raw.data, surface);
  if (!validated.ok) {
    return {
      status: 'invalid',
      reason: `${surface}.json invalid: ${validated.errors.join('; ')}`,
      rawData: raw.data,
    };
  }
  if (validated.value.revision !== capture.revision) {
    return {
      status: 'revision-mismatch',
      reason: `${surface}.json revision (${validated.value.revision ?? 'none'}) does not match capture revision (${capture.revision ?? 'none'}).`,
      record: validated.value,
      rawData: raw.data,
    };
  }
  if (!isValidCaptureId(capture.captureId) || validated.value.captureId !== capture.captureId) {
    return {
      status: 'capture-mismatch',
      reason: `${surface}.json captureId (${validated.value.captureId}) does not match capture.captureId (${capture.captureId || 'missing'}).`,
      record: validated.value,
      rawData: raw.data,
    };
  }
  return { status: 'ok', record: validated.value, rawData: raw.data };
}

function writeAtomicInDir(dir: string, fileName: string, content: string): void {
  const targetPath = path.join(dir, fileName);
  const tempPath = path.join(dir, `.${fileName}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    const fd = fs.openSync(tempPath, 'wx');
    try {
      fs.writeFileSync(fd, content, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tempPath, targetPath);
  } catch (error) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      // Ignore secondary cleanup failures.
    }
    throw error;
  }
}

/** Test seam: write UTF-8 text atomically via sibling temp file + fsync + rename (used by site test fixtures). */
export function writeFileAtomic(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  writeAtomicInDir(dir, path.basename(filePath), content);
}

/** Test seam: serialize and write JSON atomically with trailing newline (used by site test fixtures). */
export function writeJsonAtomic(filePath: string, value: unknown): void {
  writeFileAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * Symlink-contained atomic writer for site output files under `outRoot`.
 * Validates `relPath` has no traversal/absolute prefix, walks every parent directory verifying
 * no segment is a symlink, verifies the target is not a symlink or directory and remains within
 * `outReal`, then writes via sibling exclusive temp file + fsync + rename.
 */
export function writeSiteFileAtomic(outRoot: string, relPath: string, content: string): void {
  const outIntent = resolvePathIntent(path.resolve(outRoot));
  if (!outIntent.resolved) {
    throw new Error(`Output root cannot be resolved (${outIntent.reason}): ${outIntent.detail}`);
  }
  const outReal = outIntent.realPath;
  if (
    relPath.length === 0 ||
    relPath.includes('\0') ||
    relPath.includes('\\') ||
    relPath.startsWith('/') ||
    path.isAbsolute(relPath)
  ) {
    throw new Error(`Refused to write invalid site relative path ${JSON.stringify(relPath)}`);
  }
  const segments = relPath.split('/');
  for (const seg of segments) {
    if (seg === '' || seg === '.' || seg === '..') {
      throw new Error(`Refused to write unsafe site relative path ${JSON.stringify(relPath)}`);
    }
  }

  // Ensure outReal exists as a real directory.
  try {
    const rootStats = fs.lstatSync(outReal);
    if (rootStats.isSymbolicLink() || !rootStats.isDirectory()) {
      throw new Error(`Output root ${outReal} is not a real directory`);
    }
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      fs.mkdirSync(outReal, { recursive: true });
    } else {
      throw cause;
    }
  }

  // Walk every parent directory segment and refuse any symbolic link or non-directory.
  let currentDir = outReal;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i]!;
    currentDir = path.join(currentDir, seg);
    let created = false;
    try {
      const stats = fs.lstatSync(currentDir);
      if (stats.isSymbolicLink()) {
        throw new Error(`Refused to write ${relPath}: parent directory ${seg} is a symbolic link`);
      }
      if (!stats.isDirectory()) {
        throw new Error(`Refused to write ${relPath}: parent path ${seg} is not a directory`);
      }
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        fs.mkdirSync(currentDir);
        created = true;
      } else {
        throw cause;
      }
    }
    if (!created) {
      const dirIntent = resolvePathIntent(currentDir);
      if (!dirIntent.resolved || !isWithinPath(outReal, dirIntent.realPath)) {
        throw new Error(`Refused to write ${relPath}: parent directory escapes ${outReal}`);
      }
    }
  }

  const fileName = segments[segments.length - 1]!;
  const targetPath = path.join(currentDir, fileName);
  try {
    const targetStats = fs.lstatSync(targetPath);
    if (targetStats.isSymbolicLink()) {
      throw new Error(`Refused to write ${relPath}: target file is a symbolic link`);
    }
    if (!targetStats.isFile()) {
      throw new Error(`Refused to write ${relPath}: target path exists and is not a regular file`);
    }
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') throw cause;
  }

  const targetIntent = resolvePathIntent(targetPath);
  if (!targetIntent.resolved || !isWithinPath(outReal, targetIntent.realPath)) {
    throw new Error(`Refused to write ${relPath}: target path escapes ${outReal}`);
  }

  writeAtomicInDir(currentDir, fileName, content);
}

/** Symlink-contained atomic JSON writer for site output files under `outRoot`. */
export function writeSiteJsonAtomic(outRoot: string, relPath: string, value: unknown): void {
  writeSiteFileAtomic(outRoot, relPath, `${JSON.stringify(value, null, 2)}\n`);
}
