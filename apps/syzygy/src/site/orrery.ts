// `syzygy site orrery record` & `syzygy site orrery link`:
// Deterministic Orrery extractor (Mode A: `map-snapshot/1.0` consumer; Mode B: built-in
// Git-tree / plain-folder fallback) and cross-surface linker (`realizes` -> active Polaris goals).
// Enforces async child processes only, zero working-tree code reads in Git mode,
// exact partition of tracked files (`sum(files) === trackedTotal`), and fail-closed SEC-5 screening.
import * as path from 'node:path';
import { decodeUtf8, isRecord, sha256 } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import {
  SITE_CONTRACT_VERSION,
  asNonEmptyString,
  assessOrreryEvidence,
  compareLinks,
  encodeContractSegment,
  isActiveGoal,
  loadValidatedSiteCapture,
  parseIsoInstant,
  readBoundedRegularFile,
  readValidatedSurfaceRecord,
  unwrapFact,
  validateSurfaceRecord,
  writeSiteJsonAtomic,
  type CaptureRecord,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
  type SurfaceSource,
} from './contract.js';
import { readSiblingSurface } from './page-shared.js';
import {
  isCredentialPath,
  listFolderFiles,
  listTrackedFiles,
  readGitBlobsBatch,
  readProjectFile,
  runGit,
} from './project-read.js';
import {
  containsSecret,
  sanitizeErrorOutput,
  screenDiagnostic,
  screenPublishedId,
  screenPublishedText,
  screenSurfaceRecord,
} from './screen.js';

export interface RecordOrreryOptions {
  readonly snapshotFile?: string;
}

export type RecordOrreryResult =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly dataPath: string;
      readonly record: SurfaceRecord;
      readonly mode: 'snapshot' | 'git' | 'folder';
    }
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly error: string;
    };

export interface LinkOrreryOptions {
  readonly snapshotFile?: string;
}

export type LinkOrreryResult =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly dataPath: string;
      readonly record: SurfaceRecord;
      readonly linkedRealizes: number;
      readonly preservedDependsOn: number;
    }
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly error: string;
    };

type PartKind =
  | 'app'
  | 'package'
  | 'service'
  | 'docs'
  | 'config'
  | 'tests'
  | 'examples'
  | 'assets'
  | 'tooling'
  | 'other';

interface ValidatedSnapshotFile {
  readonly id: string;
  readonly path: string;
  readonly resourceKind: string;
  readonly language: string;
  readonly lineCount: number | null;
  readonly lastCommitDaysAgo: number | null;
  readonly hasPairedTest: boolean | null;
  readonly testFileCount: number | null;
  readonly testLinkage: string;
  readonly imports: readonly string[];
  readonly capabilityIds: readonly string[];
  readonly mappingSource: string;
  readonly vaultMemberCount?: number;
  readonly vaultCategory?: string;
}

interface ValidatedSnapshotCapability {
  readonly id: string;
  readonly name: string;
  readonly declaredBy?: string;
  readonly unbuilt?: boolean;
}

interface ValidatedSnapshot {
  readonly filePath: string;
  readonly sha256: string;
  readonly snapshotRevision: string | null;
  readonly asOfInstant: string | null;
  readonly capturedAt: string | null;
  readonly files: readonly ValidatedSnapshotFile[];
  readonly capabilities: readonly ValidatedSnapshotCapability[];
  readonly secretExclusions: {
    readonly sealedZoneCount: number;
    readonly suppressedBelowThreshold: boolean;
  } | null;
}

const MAX_SNAPSHOT_BYTES = 32 * 1024 * 1024;
const MAX_LINE_COUNT_BYTES = 2 * 1024 * 1024;
const GIT_LOG_MAX_COMMITS = 500;

const UNIT_CONTAINERS = new Set([
  'apps',
  'packages',
  'services',
  'crates',
  'roster',
  'libs',
  'modules',
  'plugins',
  'cmd',
]);

const PRODUCT_PART_KINDS = new Set<PartKind>(['app', 'package', 'service']);
const NON_GOAL_PART_KINDS = new Set<string>(['docs', 'tests', 'examples', 'config', 'assets']);

const DOCS_DIRS = new Set(['docs', 'doc', 'openspec', 'adr', 'adrs', 'rfcs', 'about', 'documentation']);
const TESTS_DIRS = new Set(['tests', 'test', '__tests__', 'e2e', 'integration-tests', 'specs']);
const EXAMPLES_DIRS = new Set(['examples', 'example', 'samples', 'sample', 'demo', 'demos']);
const ASSETS_DIRS = new Set(['assets', 'static', 'public', 'media', 'images', 'img', 'fonts', 'fixtures']);
const TOOLING_DIRS = new Set([
  'scripts',
  'tools',
  'tooling',
  'ci',
  'bin',
  'hack',
  'build',
  '.github',
  '.agents',
  '.claude',
  '.codex',
  '.circleci',
  '.gitlab',
]);
const CONFIG_DIRS = new Set(['config', 'configs', 'infra', 'deploy', 'deployment', '.syzygy', '.vscode', '.devcontainer']);

const CODE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts',
  '.js', '.jsx', '.mjs', '.cjs',
  '.py', '.rs', '.go', '.java', '.kt', '.kts',
  '.c', '.cc', '.cpp', '.cxx', '.h', '.hpp',
  '.cs', '.rb', '.php', '.swift', '.scala',
  '.ex', '.exs', '.sh', '.bash', '.zsh',
  '.lua', '.zig', '.hs', '.ml', '.mli', '.clj',
  '.vue', '.svelte', '.sql',
]);

const DOC_EXTENSIONS = new Set(['.md', '.mdx', '.rst', '.txt', '.adoc', '.org']);
const CONFIG_EXTENSIONS = new Set(['.json', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.xml', '.env', '.lock', '.editorconfig']);
const JS_TS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);

const LANGUAGE_BY_EXT: Readonly<Record<string, string>> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.mts': 'TypeScript',
  '.cts': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.py': 'Python',
  '.rs': 'Rust',
  '.go': 'Go',
  '.java': 'Java',
  '.kt': 'Kotlin',
  '.c': 'C',
  '.cpp': 'C++',
  '.cs': 'C#',
  '.rb': 'Ruby',
  '.php': 'PHP',
  '.swift': 'Swift',
  '.sh': 'Shell',
};

const GOAL_TARGET_RE_BY_KIND: Readonly<Record<string, RegExp>> = {
  docs: /\b(?:doc|docs|documentation|readme|guide|manual)\b/iu,
  tests: /\b(?:test|tests|testing|verification|conformance|harness|benchmark|qa)\b/iu,
  config: /\b(?:config|configuration|manifest|settings|governance|policy|ci|pipeline)\b/iu,
  examples: /\b(?:example|examples|sample|samples|demo|demos|walkthrough|tutorial)\b/iu,
  assets: /\b(?:asset|assets|icon|image|media|style|theme|static)\b/iu,
};

const WITHHELD_ROLE_PLACEHOLDER = 'Role withheld by SEC-5 secret screening.';
const WITHHELD_PART_TITLE = 'Withheld part (SEC-5)';
const SNAPSHOT_REV_HEX_RE = /^[0-9a-f]{7,64}$/iu;
const PY_LINE_REL_IMPORT_RE = /^[ \t]*from[ \t]+(\.{1,4}[A-Za-z0-9_.]*)[ \t]+import\b/u;

function normalizePosixPath(raw: string): string {
  return raw
    .replaceAll('\\', '/')
    .replace(/^(?:\.\/)+/u, '')
    .replace(/^\/+/u, '')
    .replace(/\/+$/u, '');
}

/**
 * Strictly validate and normalize a relative path from untrusted snapshot input.
 * Converts `\` to `/`, strips repeated `./` and redundant `/./`, and rejects
 * empty paths, NUL bytes, leading `/`, or any `..` traversal segment.
 */
function validateSnapshotRelativePath(raw: string): string | null {
  if (raw.length === 0 || raw.includes('\0')) return null;
  const unix = raw.replaceAll('\\', '/');
  if (unix.startsWith('/')) return null;
  const rawSegs = unix.split('/');
  const clean: string[] = [];
  for (let i = 0; i < rawSegs.length; i += 1) {
    const seg = rawSegs[i]!;
    if (seg === '' || seg === '.') continue;
    if (seg === '..') return null;
    clean.push(seg);
  }
  return clean.length === 0 ? null : clean.join('/');
}

/**
 * Partition any normalized relative path into its coarse Orrery part key.
 * Every tracked file maps to exactly one part key:
 * - unit dirs under apps/, packages/, services/, crates/, roster/, libs/, modules/, plugins/, cmd/ -> `<container>/<unit>`
 * - files directly inside a container dir -> `<container>`
 * - vault parcels directly naming `<container>/<unit>` -> `<container>/<unit>`
 * - other top-level directories -> `<top-dir>`
 * - root files -> `.`
 */
function partitionPathToPartKey(relPath: string, isVaultDirectory = false): string {
  const norm = normalizePosixPath(relPath);
  if (norm.length === 0) return '.';
  const segs = norm.split('/').filter((s) => s.length > 0 && s !== '.');
  if (segs.length === 0) return '.';
  const top = segs[0]!;
  if (segs.length === 1) {
    return isVaultDirectory ? top : '.';
  }
  if (UNIT_CONTAINERS.has(top)) {
    if (segs.length >= 3 || (isVaultDirectory && segs.length === 2)) {
      return `${top}/${segs[1]!}`;
    }
    return top;
  }
  return top;
}

/** Format a part key into a contract-valid `part:<path>` ID with percent-encoding outside `[A-Za-z0-9._~/:-]`. */
function formatPartId(partKey: string): string {
  if (partKey === '.') return 'part:.';
  const encoded = partKey
    .split('/')
    .map((segment) => encodeContractSegment(segment))
    .join('/');
  return `part:${encoded}`;
}

/** Format a part identity with SEC-5 path screening so secret directory names never leak into IDs or titles. */
function formatScreenedPartIdentity(partKey: string): {
  readonly id: string;
  readonly title: string;
  readonly withheld: boolean;
} {
  if (partKey === '.') return { id: 'part:.', title: 'Project root', withheld: false };
  const rawCheck = screenPublishedId(partKey, 'part:');
  const formatted = formatPartId(partKey);
  const formattedCheck = screenPublishedId(formatted, 'part:');
  if (rawCheck.withheld || formattedCheck.withheld) {
    return {
      id: rawCheck.withheld ? rawCheck.id : formattedCheck.id,
      title: WITHHELD_PART_TITLE,
      withheld: true,
    };
  }
  return { id: formatted, title: partKey, withheld: false };
}

function decodePartRelPath(partId: string): string {
  const raw = partId.startsWith('part:') ? partId.slice('part:'.length) : partId;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function isTestFilePath(relPath: string): boolean {
  const norm = normalizePosixPath(relPath).toLowerCase();
  if (norm.startsWith('openspec/')) return false;
  if (/(?:^|\/)(?:__tests__|tests?)\//u.test(norm)) return true;
  const slash = norm.lastIndexOf('/');
  const base = slash >= 0 ? norm.slice(slash + 1) : norm;
  return /^test_[^/]+$/u.test(base) || /(?:\.test|\.spec|_test)\.[^/.]+$/u.test(base);
}

function isCodeFilePath(relPath: string): boolean {
  const ext = path.posix.extname(relPath).toLowerCase();
  return CODE_EXTENSIONS.has(ext);
}

function isDocFilePath(relPath: string): boolean {
  const norm = normalizePosixPath(relPath).toLowerCase();
  const base = path.posix.basename(norm);
  if (base === 'license' || base === 'copying' || base === 'notice' || base === 'authors' || base === 'changelog') {
    return true;
  }
  return DOC_EXTENSIONS.has(path.posix.extname(norm));
}

function isConfigFilePath(relPath: string): boolean {
  const norm = normalizePosixPath(relPath).toLowerCase();
  const base = path.posix.basename(norm);
  if (base.startsWith('.') || base === 'makefile' || base === 'dockerfile' || base === 'justfile') return true;
  return CONFIG_EXTENSIONS.has(path.posix.extname(norm));
}

function countTextLines(text: string): number {
  if (text.length === 0) return 0;
  let newlines = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 0x0a) newlines += 1;
  }
  if (newlines === 0) {
    // Handle rare CR-only files cleanly.
    let crs = 0;
    for (let i = 0; i < text.length; i += 1) {
      if (text.charCodeAt(i) === 0x0d) crs += 1;
    }
    if (crs === 0) return 1;
    return text.endsWith('\r') ? crs : crs + 1;
  }
  return text.endsWith('\n') ? newlines : newlines + 1;
}

function classifyPartKind(params: {
  readonly partKey: string;
  readonly hasCodeFiles: boolean;
  readonly hasManifest: boolean;
  readonly allDocs: boolean;
  readonly allTests: boolean;
  readonly allConfig: boolean;
  readonly allVault: boolean;
}): PartKind {
  const { partKey, hasCodeFiles, hasManifest, allDocs, allTests, allConfig, allVault } = params;
  const lower = partKey.toLowerCase();
  if (lower === '.') {
    if (allDocs) return 'docs';
    if (allConfig) return 'config';
    return 'other';
  }
  if (lower.startsWith('apps/') || lower === 'app' || lower.startsWith('cmd/') || lower === 'cmd') {
    return 'app';
  }
  if (lower.startsWith('services/') || lower === 'service' || lower.startsWith('roster/')) {
    return 'service';
  }
  if (
    lower.startsWith('packages/') ||
    lower.startsWith('crates/') ||
    lower.startsWith('libs/') ||
    lower.startsWith('modules/') ||
    lower.startsWith('plugins/')
  ) {
    return 'package';
  }
  if (UNIT_CONTAINERS.has(lower)) {
    if (allDocs) return 'docs';
    if (allConfig) return 'config';
    return 'other';
  }
  if (DOCS_DIRS.has(lower) || allDocs) return 'docs';
  if (TESTS_DIRS.has(lower) || allTests) return 'tests';
  if (EXAMPLES_DIRS.has(lower)) return 'examples';
  if (ASSETS_DIRS.has(lower)) return 'assets';
  if (TOOLING_DIRS.has(lower)) return 'tooling';
  if (CONFIG_DIRS.has(lower) || lower.startsWith('.') || allConfig) return 'config';
  if (allVault) return 'other';
  if ((lower === 'src' || lower === 'lib' || lower === 'core') && hasCodeFiles) return 'package';
  if (hasCodeFiles && hasManifest) return 'package';
  return 'other';
}

function isSnapshotRevisionAligned(snapshotRevision: string | null, captureRevision: string | null): boolean {
  if (snapshotRevision === null || captureRevision === null) return false;
  if (!SNAPSHOT_REV_HEX_RE.test(snapshotRevision)) return false;
  const capNorm = captureRevision.toLowerCase();
  const snapNorm = snapshotRevision.toLowerCase();
  return snapNorm.length <= capNorm.length && capNorm.startsWith(snapNorm);
}

function loadValidatedSnapshot(
  snapshotFile: string,
  capture: CaptureRecord,
): { readonly ok: true; readonly snapshot: ValidatedSnapshot } | { readonly ok: false; readonly exitCode: 2; readonly error: string } {
  const fail = (message: string): { readonly ok: false; readonly exitCode: 2; readonly error: string } => ({
    ok: false,
    exitCode: 2,
    error: sanitizeErrorOutput(message, 'Invalid snapshot input (detail withheld under SEC-5 secret screening).'),
  });

  if (isCredentialPath(snapshotFile)) {
    return fail(
      `Snapshot path ${screenDiagnostic(snapshotFile, '<withheld>')} is withheld without opening under site-contract secret rules.`,
    );
  }
  const intent = resolvePathIntent(path.resolve(snapshotFile));
  if (!intent.resolved) {
    return fail(
      `Snapshot path cannot be resolved (${intent.reason}): ${screenDiagnostic(intent.detail, 'path error')}`,
    );
  }
  if (isCredentialPath(intent.realPath)) {
    return fail('Snapshot target path is withheld without opening under site-contract secret rules.');
  }
  const rawRead = readBoundedRegularFile(intent.realPath, MAX_SNAPSHOT_BYTES);
  if (!rawRead.ok) {
    return fail(rawRead.error);
  }
  const snapshotSha256 = sha256(rawRead.text);
  let data: unknown;
  try {
    data = JSON.parse(rawRead.text);
  } catch (cause) {
    const rawMsg = cause instanceof Error ? cause.message : String(cause);
    const sanitized = rawMsg.replace(/,\s*"[\s\S]*"\s+is not valid JSON/u, ' (invalid JSON syntax)');
    const safeMsg = screenDiagnostic(sanitized, 'invalid JSON syntax');
    return fail(`invalid JSON in ${intent.realPath}: ${safeMsg}`);
  }
  if (!isRecord(data)) {
    return fail('Snapshot file must contain a JSON object.');
  }
  if (data['schemaVersion'] !== 'map-snapshot/1.0') {
    const safeVer = screenDiagnostic(String(data['schemaVersion']), '<withheld>');
    return fail(`Unsupported snapshot schemaVersion ${JSON.stringify(safeVer)} (expected "map-snapshot/1.0").`);
  }
  if (!Array.isArray(data['files'])) {
    return fail('Snapshot file is missing a "files" array.');
  }

  let snapshotRevision: string | null = null;
  let asOfInstant: string | null = null;
  let capturedAt: string | null = null;
  if (isRecord(data['evaluation'])) {
    snapshotRevision = asNonEmptyString(data['evaluation']['snapshotRevision']) ?? null;
    asOfInstant = asNonEmptyString(data['evaluation']['asOfInstant']) ?? null;
    capturedAt = asNonEmptyString(data['evaluation']['capturedAt']) ?? null;
  }

  // Enforce revision alignment when both capture.revision and snapshot.evaluation.snapshotRevision are present.
  // Reject reverse-prefix snapshot revisions (snapshotRevision must equal or be a prefix of capture.revision, never longer).
  if (capture.revision !== null && snapshotRevision !== null) {
    if (!SNAPSHOT_REV_HEX_RE.test(snapshotRevision)) {
      const safeRev = screenDiagnostic(snapshotRevision, '<withheld>');
      return fail(
        `Invalid snapshot revision ${JSON.stringify(safeRev)} (must be a 7-64 character hex commit SHA or prefix).`,
      );
    }
    if (!isSnapshotRevisionAligned(snapshotRevision, capture.revision)) {
      return fail(
        `Snapshot revision ${JSON.stringify(snapshotRevision)} does not match pinned capture revision ${JSON.stringify(capture.revision)}.`,
      );
    }
  }

  const files: ValidatedSnapshotFile[] = [];
  const seenNormalizedPaths = new Set<string>();
  const seenFileIds = new Set<string>();
  for (let i = 0; i < data['files'].length; i += 1) {
    const item = data['files'][i];
    if (!isRecord(item)) {
      return fail(`Snapshot files[${i}] must be a JSON object.`);
    }
    const rawPath = item['path'];
    if (typeof rawPath !== 'string') {
      return fail(`Snapshot files[${i}].path must be a non-empty relative path string.`);
    }
    const cleanPath = validateSnapshotRelativePath(rawPath.trim());
    if (cleanPath === null) {
      return fail(
        `Invalid snapshot file path at files[${i}]: must be a relative path without leading "/" or ".." segments.`,
      );
    }
    if (seenNormalizedPaths.has(cleanPath)) {
      return fail(
        `Snapshot contains duplicate normalized file path at files[${i}] (${screenDiagnostic(cleanPath, '<withheld>')}).`,
      );
    }
    seenNormalizedPaths.add(cleanPath);
    const id = asNonEmptyString(item['id']) ?? cleanPath;
    if (seenFileIds.has(id)) {
      return fail(
        `Snapshot contains duplicate file id at files[${i}] (${screenDiagnostic(id, '<withheld>')}).`,
      );
    }
    seenFileIds.add(id);
    const resourceKind = asNonEmptyString(item['resourceKind']) ?? 'code';
    const language = asNonEmptyString(item['language']) ?? 'unknown';
    const rawLineCount = item['lineCount'];
    const lineCount =
      typeof rawLineCount === 'number' && Number.isSafeInteger(rawLineCount) && rawLineCount >= 0
        ? rawLineCount
        : null;
    const rawDays = item['lastCommitDaysAgo'];
    const lastCommitDaysAgo =
      typeof rawDays === 'number' && Number.isFinite(rawDays) && rawDays >= 0 ? rawDays : null;
    const hasPairedTest = typeof item['hasPairedTest'] === 'boolean' ? item['hasPairedTest'] : null;
    const rawTestCount = item['testFileCount'];
    const testFileCount =
      typeof rawTestCount === 'number' && Number.isSafeInteger(rawTestCount) && rawTestCount >= 0
        ? rawTestCount
        : null;
    const testLinkage = asNonEmptyString(item['testLinkage']) ?? 'unknown';
    const imports: string[] = [];
    if (Array.isArray(item['imports'])) {
      for (let j = 0; j < item['imports'].length; j += 1) {
        const entry = item['imports'][j];
        if (typeof entry !== 'string') continue;
        const trimmedImp = entry.trim();
        if (trimmedImp.length === 0) continue;
        const unixImp = trimmedImp.replaceAll('\\', '/');
        // Drop any traversal or absolute import path cleanly.
        if (unixImp.startsWith('/') || unixImp.split('/').includes('..')) continue;
        if (unixImp.includes('/')) {
          const cleanImp = validateSnapshotRelativePath(trimmedImp);
          if (cleanImp !== null) imports.push(cleanImp);
        } else {
          // Single-segment root filename or opaque file ID (e.g. `f:1`).
          imports.push(trimmedImp);
        }
      }
    }
    const capabilityIds = Array.isArray(item['capabilityIds'])
      ? item['capabilityIds'].filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
      : [];
    const mappingSource = asNonEmptyString(item['mappingSource']) ?? 'unmapped';
    const rawVaultCount = item['vaultMemberCount'];
    const vaultMemberCount =
      typeof rawVaultCount === 'number' && Number.isSafeInteger(rawVaultCount) && rawVaultCount > 0
        ? rawVaultCount
        : undefined;
    const vaultCategory = asNonEmptyString(item['vaultCategory']);

    files.push({
      id,
      path: cleanPath,
      resourceKind,
      language,
      lineCount,
      lastCommitDaysAgo,
      hasPairedTest,
      testFileCount,
      testLinkage,
      imports,
      capabilityIds,
      mappingSource,
      vaultMemberCount,
      vaultCategory,
    });
  }

  const capabilities: ValidatedSnapshotCapability[] = [];
  if (Array.isArray(data['capabilities'])) {
    for (let i = 0; i < data['capabilities'].length; i += 1) {
      const cap = data['capabilities'][i];
      if (!isRecord(cap)) continue;
      const id = asNonEmptyString(cap['id']);
      if (id === undefined) continue;
      capabilities.push({
        id,
        name: asNonEmptyString(cap['name']) ?? id,
        declaredBy: asNonEmptyString(cap['declaredBy']),
        unbuilt: cap['unbuilt'] === true,
      });
    }
  }

  let secretExclusions: ValidatedSnapshot['secretExclusions'] = null;
  if (isRecord(data['secretExclusions'])) {
    const rawCount = data['secretExclusions']['sealedZoneCount'];
    const sealedZoneCount =
      typeof rawCount === 'number' && Number.isSafeInteger(rawCount) && rawCount >= 0 ? rawCount : 0;
    const suppressedBelowThreshold = data['secretExclusions']['suppressedBelowThreshold'] === true;
    secretExclusions = { sealedZoneCount, suppressedBelowThreshold };
  }

  return {
    ok: true,
    snapshot: {
      filePath: snapshotFile,
      sha256: snapshotSha256,
      snapshotRevision,
      asOfInstant,
      capturedAt,
      files,
      capabilities,
      secretExclusions,
    },
  };
}

function isoDateFromAnchorAndDays(anchorIso: string | null, daysAgo: number | null): string {
  if (anchorIso === null || daysAgo === null) return 'unknown';
  if (!Number.isFinite(daysAgo) || daysAgo < 0) return 'unknown';
  const baseMs = parseIsoInstant(anchorIso);
  if (baseMs === null) return 'unknown';
  const ms = baseMs - Math.round(daysAgo) * 86_400_000;
  if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return 'unknown';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return d.toISOString().slice(0, 10);
}

function isoDateFromTimestamp(timestamp: string): string | null {
  const trimmed = timestamp.trim();
  if (trimmed.length === 0) return null;
  const parsed = parseIsoInstant(trimmed);
  if (parsed !== null) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  const prefix = /^(\d{4}-\d{2}-\d{2})/u.exec(trimmed);
  return prefix !== null ? prefix[1]! : null;
}

/** Linear O(N) stripping of `[text](url)` inside README lead paragraphs. */
function stripInlineLinksLinear(input: string): string {
  if (!input.includes('[')) return input;
  const out: string[] = [];
  let i = 0;
  const len = input.length;
  while (i < len) {
    const open = input.indexOf('[', i);
    if (open < 0) {
      out.push(input.slice(i));
      break;
    }
    const rb = input.indexOf(']', open + 1);
    if (rb < 0) {
      out.push(input.slice(i));
      break;
    }
    if (rb + 1 >= len || input.charCodeAt(rb + 1) !== 0x28 || rb === open + 1) {
      out.push(input.slice(i, rb + 1));
      i = rb + 1;
      continue;
    }
    const rp = input.indexOf(')', rb + 2);
    if (rp < 0) {
      out.push(input.slice(i));
      break;
    }
    if (open > i) out.push(input.slice(i, open));
    out.push(input.slice(open + 1, rb));
    i = rp + 1;
  }
  return out.join('');
}

function extractFirstReadmeSentence(markdown: string): { readonly text: string; readonly withheld: boolean } | undefined {
  const lines = markdown.split(/\r?\n/u);
  let inFence = false;
  let inFrontmatter = false;
  let startIdx = 0;
  if (lines[0]?.trim() === '---') {
    inFrontmatter = true;
    for (let i = 1; i < lines.length && i < 60; i += 1) {
      if (lines[i]!.trim() === '---') {
        startIdx = i + 1;
        inFrontmatter = false;
        break;
      }
    }
    if (inFrontmatter) startIdx = 0;
  }

  const para: string[] = [];
  for (let i = startIdx; i < lines.length; i += 1) {
    const raw = lines[i]!;
    const trimmed = raw.trim();
    if (/^ {0,3}(?:`{3,}|~{3,})/u.test(raw)) {
      inFence = !inFence;
      if (para.length > 0) break;
      continue;
    }
    if (inFence) continue;
    if (trimmed.length === 0) {
      if (para.length > 0) break;
      continue;
    }
    if (
      trimmed.startsWith('#') ||
      trimmed.startsWith('|') ||
      trimmed.startsWith('![') ||
      trimmed.startsWith('[![') ||
      trimmed.startsWith('<') ||
      /^[-*_]{3,}$/u.test(trimmed) ||
      /^[-*+]\s+/u.test(trimmed)
    ) {
      if (para.length > 0) break;
      continue;
    }
    para.push(trimmed.replace(/^>\s?/u, ''));
  }

  if (para.length === 0) return undefined;
  const rawParagraph = para.join(' ');
  const joined = stripInlineLinksLinear(rawParagraph)
    .replace(/`([^`]+)`/gu, '$1')
    .replace(/\*\*([^*]+)\*\*/gu, '$1')
    .replace(/\*([^*]+)\*/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(joined)) return undefined;

  // Screen FULL untruncated README lead paragraph/sentence BEFORE any truncation at 217 chars (SEC-5).
  const rawCheck = screenPublishedText(rawParagraph, WITHHELD_ROLE_PLACEHOLDER);
  if (rawCheck.withheld) {
    return { text: WITHHELD_ROLE_PLACEHOLDER, withheld: true };
  }
  const joinedCheck = screenPublishedText(joined, WITHHELD_ROLE_PLACEHOLDER);
  if (joinedCheck.withheld) {
    return { text: WITHHELD_ROLE_PLACEHOLDER, withheld: true };
  }

  // Extract first sentence splitting only on `[.!?]` followed by whitespace or end-of-string.
  let sentenceEnd = joined.length;
  for (let i = 0; i < joined.length; i += 1) {
    const ch = joined.charCodeAt(i);
    if (ch === 0x2e || ch === 0x21 || ch === 0x3f) {
      let j = i;
      while (j + 1 < joined.length) {
        const next = joined.charCodeAt(j + 1);
        if (next === 0x2e || next === 0x21 || next === 0x3f) j += 1;
        else break;
      }
      if (j + 1 === joined.length || joined.charCodeAt(j + 1) === 0x20) {
        sentenceEnd = j + 1;
        break;
      }
      i = j;
    }
  }
  const sentence = joined.slice(0, sentenceEnd).trim();
  const truncated = sentence.length <= 220 ? sentence : `${sentence.slice(0, 217).trimEnd()}...`;
  const finalCheck = screenPublishedText(truncated, WITHHELD_ROLE_PLACEHOLDER);
  return { text: finalCheck.text, withheld: finalCheck.withheld };
}

function parseCargoTomlSummary(content: string): {
  readonly name?: string;
  readonly description?: string;
  readonly pathDeps: readonly string[];
} {
  const lines = content.split(/\r?\n/u);
  let section = '';
  let name: string | undefined;
  let description: string | undefined;
  const pathDeps: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const stripped = lines[i]!.replace(/#.*$/u, '').trim();
    if (stripped.length === 0) continue;
    const secMatch = /^\[([^\]]+)\]$/u.exec(stripped);
    if (secMatch !== null) {
      section = secMatch[1]!.trim().toLowerCase();
      continue;
    }
    if (section === 'package') {
      const nameMatch = /^name\s*=\s*["']([^"']+)["']/u.exec(stripped);
      if (nameMatch !== null && name === undefined) name = nameMatch[1]!.trim();
      const descMatch = /^description\s*=\s*["']([^"']+)["']/u.exec(stripped);
      if (descMatch !== null && description === undefined) description = descMatch[1]!.trim();
    }
    if (section.includes('dependencies')) {
      const pathMatch = /\bpath\s*=\s*["']([^"']+)["']/u.exec(stripped);
      if (pathMatch !== null) pathDeps.push(pathMatch[1]!.trim());
    }
  }
  return { name, description, pathDeps };
}

function parsePyprojectTomlSummary(content: string): {
  readonly name?: string;
  readonly description?: string;
  readonly depNames: readonly string[];
} {
  const lines = content.split(/\r?\n/u);
  let section = '';
  let name: string | undefined;
  let description: string | undefined;
  const depNames: string[] = [];
  let inDepsArray = false;

  const extractPkgName = (rawSpec: string): string | undefined => {
    const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)/u.exec(rawSpec.trim());
    return m !== null ? m[1]!.toLowerCase().replaceAll('_', '-') : undefined;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const stripped = lines[i]!.replace(/#.*$/u, '').trim();
    if (stripped.length === 0) continue;
    const secMatch = /^\[([^\]]+)\]$/u.exec(stripped);
    if (secMatch !== null) {
      section = secMatch[1]!.trim().toLowerCase();
      inDepsArray = false;
      continue;
    }
    if (section === 'project' || section === 'tool.poetry') {
      const nameMatch = /^name\s*=\s*["']([^"']+)["']/u.exec(stripped);
      if (nameMatch !== null && name === undefined) name = nameMatch[1]!.trim();
      const descMatch = /^description\s*=\s*["']([^"']+)["']/u.exec(stripped);
      if (descMatch !== null && description === undefined) description = descMatch[1]!.trim();
    }
    if (section === 'project') {
      if (/^dependencies\s*=\s*\[/u.test(stripped)) {
        inDepsArray = !stripped.includes(']');
        for (const q of stripped.matchAll(/["']([^"']+)["']/gu)) {
          const dep = extractPkgName(q[1]!);
          if (dep !== undefined) depNames.push(dep);
        }
        continue;
      }
      if (inDepsArray) {
        for (const q of stripped.matchAll(/["']([^"']+)["']/gu)) {
          const dep = extractPkgName(q[1]!);
          if (dep !== undefined) depNames.push(dep);
        }
        if (stripped.includes(']')) inDepsArray = false;
      }
    } else if (section === 'tool.poetry.dependencies' || section === 'tool.poetry.dev-dependencies') {
      const keyMatch = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/u.exec(stripped);
      if (keyMatch !== null && keyMatch[1]!.toLowerCase() !== 'python') {
        depNames.push(keyMatch[1]!.toLowerCase().replaceAll('_', '-'));
      }
    }
  }
  return { name, description, depNames };
}

type JsTokenKind = 'ident' | 'string' | 'number' | 'regex' | 'template' | 'punct';

interface JsToken {
  readonly kind: JsTokenKind;
  readonly value: string;
  readonly allowRegexAfter?: boolean;
}

const REGEX_PRECEDING_PUNCT = new Set([
  '=', '(', '[', '{', ',', ';', ':', '!', '?', '&', '|', '^', '~', '+', '-', '*', '%', '<', '>', '${', '=>',
]);

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return', 'case', 'throw', 'in', 'of', 'typeof', 'void', 'delete', 'await', 'yield', 'else', 'do',
]);

const EXPR_BEFORE_BRACE_PUNCT = new Set([
  '=', '(', '[', ',', '?', '=>', '${', '!', '~', '+', '-', '*', '/', '%', '&', '|', '^', '<', '>',
]);

const EXPR_BEFORE_BRACE_KEYWORDS = new Set([
  'return', 'yield', 'await', 'throw', 'typeof', 'void', 'delete', 'in', 'of', 'instanceof', 'new',
]);

const JSX_PRECEDING_PUNCT = new Set([
  '=', '(', '[', '{', ',', ';', ':', '?', '!', '&', '|', '=>', '${', '+', '-',
]);

const JSX_PRECEDING_KEYWORDS = new Set([
  'return', 'yield', 'await', 'throw', 'case', 'default', 'else', 'do',
]);

const CONTROL_FLOW_PAREN_KEYWORDS = new Set(['if', 'while', 'for', 'with']);

type BraceContextKind = 'block' | 'expr' | 'template' | 'jsx-expr';
interface JsxFrame {
  kind: 'tag' | 'text' | 'expr';
  readonly tagName: string;
}

function isJsIdentStart(code: number): boolean {
  return (
    (code >= 0x41 && code <= 0x5a) || // A-Z
    (code >= 0x61 && code <= 0x7a) || // a-z
    code === 0x5f || // _
    code === 0x24 // $
  );
}

function isJsIdentPart(code: number): boolean {
  return isJsIdentStart(code) || (code >= 0x30 && code <= 0x39);
}

function isJsDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

function isJsWhitespace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d || code === 0x0b || code === 0x0c;
}

function canStartRegexLiteral(prev: JsToken | undefined, sawNewline: boolean): boolean {
  if (prev === undefined) return true;
  if (prev.allowRegexAfter === true) return true;
  if (sawNewline && prev.kind === 'punct' && prev.value === '}') return true;
  if (prev.kind === 'punct') return REGEX_PRECEDING_PUNCT.has(prev.value);
  if (prev.kind === 'ident') return REGEX_PRECEDING_KEYWORDS.has(prev.value);
  return false;
}

function isStatementBlockBrace(
  prev: JsToken | undefined,
  braceStack: readonly BraceContextKind[],
  parenDepth: number,
): boolean {
  if (prev === undefined) return true;
  if (prev.kind === 'punct') {
    if (prev.value === ':') {
      const topBrace = braceStack.length > 0 ? braceStack[braceStack.length - 1] : undefined;
      return (topBrace === undefined || topBrace === 'block') && parenDepth === 0;
    }
    return !EXPR_BEFORE_BRACE_PUNCT.has(prev.value);
  }
  if (prev.kind === 'ident') {
    return !EXPR_BEFORE_BRACE_KEYWORDS.has(prev.value);
  }
  return false;
}

function canStartJsxElement(prev: JsToken | undefined): boolean {
  if (prev === undefined) return true;
  if (prev.kind === 'punct') return JSX_PRECEDING_PUNCT.has(prev.value);
  if (prev.kind === 'ident') return JSX_PRECEDING_KEYWORDS.has(prev.value);
  return false;
}

/**
 * Strictly O(1)-lookahead check for `<TagName` at `ltPos` in JSX/TSX, rejecting TypeScript
 * generic arrow-function heads (`<T,>`, `<T extends ...>`, `<T = ...>`, `<const T ...>`).
 */
function matchJsxOpeningHead(
  source: string,
  ltPos: number,
): { readonly tagName: string; readonly nextIndex: number } | null {
  const len = source.length;
  const start = ltPos + 1;
  if (start >= len || !isJsIdentStart(source.charCodeAt(start))) return null;
  let p = start + 1;
  while (p < len) {
    const c = source.charCodeAt(p);
    if (isJsIdentPart(c)) {
      p += 1;
    } else if ((c === 0x2e || c === 0x2d || c === 0x3a) && p + 1 < len && isJsIdentStart(source.charCodeAt(p + 1))) {
      p += 1;
    } else {
      break;
    }
  }
  const tagName = source.slice(start, p);
  if (p >= len) return null;
  const after = source.charCodeAt(p);
  if (after === 0x3e) {
    return { tagName, nextIndex: p };
  }
  if (after === 0x2f && p + 1 < len && source.charCodeAt(p + 1) === 0x3e) {
    return { tagName, nextIndex: p };
  }
  if (!isJsWhitespace(after)) return null;

  // Peek past whitespace to distinguish TS generics (`<T,>`, `<T extends Foo>`, `<T = Bar>`, `<const T>`).
  let q = p;
  while (q < len && isJsWhitespace(source.charCodeAt(q))) q += 1;
  if (q >= len) return null;
  const nextChar = source.charCodeAt(q);
  if (nextChar === 0x2c || nextChar === 0x3d || nextChar === 0x3c) return null;
  if (tagName === 'const' && isJsIdentStart(nextChar)) return null;
  if (isJsIdentStart(nextChar)) {
    let wEnd = q + 1;
    while (wEnd < len && isJsIdentPart(source.charCodeAt(wEnd))) wEnd += 1;
    if (source.slice(q, wEnd) === 'extends') {
      let afterWord = wEnd;
      while (afterWord < len && isJsWhitespace(source.charCodeAt(afterWord))) afterWord += 1;
      if (afterWord >= len || source.charCodeAt(afterWord) !== 0x3d) return null;
    }
  }
  return { tagName, nextIndex: p };
}

function matchJsxClosingTag(
  source: string,
  ltPos: number,
): { readonly tagName: string; readonly endIndex: number } | null {
  const len = source.length;
  if (ltPos + 2 >= len || source.charCodeAt(ltPos + 1) !== 0x2f) return null;
  let p = ltPos + 2;
  while (p < len && isJsWhitespace(source.charCodeAt(p))) p += 1;
  let tagName = '';
  if (p < len && isJsIdentStart(source.charCodeAt(p))) {
    const start = p;
    p += 1;
    while (p < len) {
      const c = source.charCodeAt(p);
      if (isJsIdentPart(c) || c === 0x2e || c === 0x2d || c === 0x3a) p += 1;
      else break;
    }
    tagName = source.slice(start, p);
  }
  while (p < len && isJsWhitespace(source.charCodeAt(p))) p += 1;
  if (p < len && source.charCodeAt(p) === 0x3e) {
    return { tagName, endIndex: p + 1 };
  }
  return null;
}

/**
 * Strictly linear O(N) JS/TS/JSX/TSX tokenizer skipping comments (`//`, `/*...*\/`), single-line regex
 * literals (`/.../` with `[...]` character classes, including after control-flow parens and completed
 * statement blocks / ASI newlines after `}`), nested template literal chunks (`${ ... }`), and JSX text
 * bodies in `.jsx`/`.tsx` files so stray backticks in JSX text never swallow following imports.
 */
function tokenizeJsTsLinear(source: string, filePath?: string): readonly JsToken[] {
  const tokens: JsToken[] = [];
  const braceStack: BraceContextKind[] = [];
  const parenIsControlFlow: boolean[] = [];
  const jsxStack: JsxFrame[] = [];
  const isJsxFile = filePath !== undefined && /\.(?:jsx|tsx)$/iu.test(filePath);
  const len = source.length;
  let i = 0;
  let noRegexCloseUntil = -1;
  let noCharClassCloseUntil = -1;
  let sawNewlineBeforeToken = false;

  const pushToken = (tok: JsToken): void => {
    tokens.push(tok);
    sawNewlineBeforeToken = false;
  };

  const scanTemplateChunk = (): void => {
    while (i < len) {
      const cur = source.charCodeAt(i);
      if (cur === 0x5c && i + 1 < len) {
        i += 2;
        continue;
      }
      if (cur === 0x60) {
        i += 1;
        pushToken({ kind: 'template', value: '`' });
        return;
      }
      if (cur === 0x24 && i + 1 < len && source.charCodeAt(i + 1) === 0x7b) {
        i += 2;
        braceStack.push('template');
        pushToken({ kind: 'punct', value: '${' });
        return;
      }
      i += 1;
    }
    pushToken({ kind: 'template', value: '`' });
  };

  while (i < len) {
    const jsxTop = jsxStack.length > 0 ? jsxStack[jsxStack.length - 1] : undefined;

    // JSX text mode (between `>` and `<` or `{`): skip literal text, including unpaired backticks/quotes.
    if (jsxTop !== undefined && jsxTop.kind === 'text') {
      const code = source.charCodeAt(i);
      if (code === 0x7b) {
        braceStack.push('jsx-expr');
        jsxStack.push({ kind: 'expr', tagName: '' });
        pushToken({ kind: 'punct', value: '{' });
        i += 1;
        continue;
      }
      if (code === 0x3c) {
        // Closing JSX tag `</Tag>` or `</>`
        const closing = matchJsxClosingTag(source, i);
        if (closing !== null) {
          i = closing.endIndex;
          // Pop matching open JSX text frame (bounded to top 4 frames for strict O(N) guarantee)
          // without crossing an enclosing `expr` boundary.
          let matchIdx = -1;
          const minIdx = Math.max(0, jsxStack.length - 4);
          for (let k = jsxStack.length - 1; k >= minIdx; k -= 1) {
            if (jsxStack[k]!.kind === 'expr') break;
            if (jsxStack[k]!.kind === 'text' && jsxStack[k]!.tagName === closing.tagName) {
              matchIdx = k;
              break;
            }
          }
          if (matchIdx >= 0) {
            jsxStack.length = matchIdx;
          } else {
            jsxStack.pop();
          }
          const nextTop = jsxStack.length > 0 ? jsxStack[jsxStack.length - 1] : undefined;
          if (nextTop === undefined || nextTop.kind === 'expr') {
            pushToken({ kind: 'template', value: '<jsx/>' });
          }
          continue;
        }
        // Nested fragment `<>`
        if (i + 1 < len && source.charCodeAt(i + 1) === 0x3e) {
          i += 2;
          jsxStack.push({ kind: 'text', tagName: '' });
          continue;
        }
        // Nested opening tag `<Tag ...>`
        const opening = matchJsxOpeningHead(source, i);
        if (opening !== null) {
          i = opening.nextIndex;
          jsxStack.push({ kind: 'tag', tagName: opening.tagName });
          continue;
        }
        i += 1;
        continue;
      }
      if (code === 0x0a || code === 0x0d) sawNewlineBeforeToken = true;
      i += 1;
      continue;
    }

    // JSX opening-tag attribute mode (`<Tag attr="val" onClick={...}>` or `<Tag />`).
    if (jsxTop !== undefined && jsxTop.kind === 'tag') {
      const code = source.charCodeAt(i);
      if (isJsWhitespace(code)) {
        if (code === 0x0a || code === 0x0d) sawNewlineBeforeToken = true;
        i += 1;
        continue;
      }
      if (code === 0x2f && i + 1 < len && source.charCodeAt(i + 1) === 0x3e) {
        i += 2;
        jsxStack.pop();
        const nextTop = jsxStack.length > 0 ? jsxStack[jsxStack.length - 1] : undefined;
        if (nextTop === undefined || nextTop.kind === 'expr') {
          pushToken({ kind: 'template', value: '<jsx/>' });
        }
        continue;
      }
      if (code === 0x3e) {
        i += 1;
        jsxTop.kind = 'text';
        continue;
      }
      if (code === 0x7b) {
        braceStack.push('jsx-expr');
        jsxStack.push({ kind: 'expr', tagName: '' });
        pushToken({ kind: 'punct', value: '{' });
        i += 1;
        continue;
      }
      if (code === 0x22 || code === 0x27) {
        const quote = code;
        i += 1;
        while (i < len && source.charCodeAt(i) !== quote) {
          if (source.charCodeAt(i) === 0x0a || source.charCodeAt(i) === 0x0d) sawNewlineBeforeToken = true;
          i += 1;
        }
        if (i < len) i += 1;
        continue;
      }
      if (code === 0x2f && i + 1 < len && source.charCodeAt(i + 1) === 0x2f) {
        i += 2;
        while (i < len && source.charCodeAt(i) !== 0x0a) i += 1;
        continue;
      }
      if (code === 0x2f && i + 1 < len && source.charCodeAt(i + 1) === 0x2a) {
        i += 2;
        while (i < len) {
          if (source.charCodeAt(i) === 0x0a || source.charCodeAt(i) === 0x0d) sawNewlineBeforeToken = true;
          if (source.charCodeAt(i) === 0x2a && i + 1 < len && source.charCodeAt(i + 1) === 0x2f) {
            i += 2;
            break;
          }
          i += 1;
        }
        continue;
      }
      if (code === 0x3b) {
        // Semicolon cannot appear unbraced/unquoted inside a valid JSX opening tag: recover cleanly.
        jsxStack.pop();
        pushToken({ kind: 'punct', value: ';' });
        i += 1;
        continue;
      }
      i += 1;
      continue;
    }

    const code = source.charCodeAt(i);
    if (isJsWhitespace(code)) {
      if (code === 0x0a || code === 0x0d) sawNewlineBeforeToken = true;
      i += 1;
      continue;
    }

    // Line comment `// ...`
    if (code === 0x2f && i + 1 < len && source.charCodeAt(i + 1) === 0x2f) {
      i += 2;
      while (i < len && source.charCodeAt(i) !== 0x0a) i += 1;
      continue;
    }

    // Block comment `/* ... */`
    if (code === 0x2f && i + 1 < len && source.charCodeAt(i + 1) === 0x2a) {
      i += 2;
      while (i < len) {
        if (source.charCodeAt(i) === 0x0a || source.charCodeAt(i) === 0x0d) sawNewlineBeforeToken = true;
        if (source.charCodeAt(i) === 0x2a && i + 1 < len && source.charCodeAt(i + 1) === 0x2f) {
          i += 2;
          break;
        }
        i += 1;
      }
      continue;
    }

    // JSX opening tag or fragment in `.jsx`/`.tsx` expression-start context.
    if (isJsxFile && code === 0x3c && canStartJsxElement(tokens[tokens.length - 1])) {
      if (i + 1 < len && source.charCodeAt(i + 1) === 0x3e) {
        i += 2;
        jsxStack.push({ kind: 'text', tagName: '' });
        continue;
      }
      const opening = matchJsxOpeningHead(source, i);
      if (opening !== null) {
        i = opening.nextIndex;
        jsxStack.push({ kind: 'tag', tagName: opening.tagName });
        continue;
      }
    }

    // Single-line regex literal `/.../[flags]` when previous token (or ASI newline after `}`) allows regex-start context.
    if (code === 0x2f && i > noRegexCloseUntil && canStartRegexLiteral(tokens[tokens.length - 1], sawNewlineBeforeToken)) {
      let j = i + 1;
      let inCharClass = false;
      let closed = false;
      let abortedOnCharClass = false;
      while (j < len) {
        const cur = source.charCodeAt(j);
        if (cur === 0x0a || cur === 0x0d) break;
        if (cur === 0x5c && j + 1 < len) {
          const next = source.charCodeAt(j + 1);
          if (next === 0x0a || next === 0x0d) break;
          j += 2;
          continue;
        }
        if (cur === 0x5b && !inCharClass) {
          if (j <= noCharClassCloseUntil) {
            abortedOnCharClass = true;
            break;
          }
          inCharClass = true;
          j += 1;
          continue;
        }
        if (cur === 0x5d && inCharClass) {
          inCharClass = false;
          j += 1;
          continue;
        }
        if (cur === 0x2f && !inCharClass) {
          j += 1;
          while (j < len) {
            const fc = source.charCodeAt(j);
            if ((fc >= 0x41 && fc <= 0x5a) || (fc >= 0x61 && fc <= 0x7a)) j += 1;
            else break;
          }
          closed = true;
          break;
        }
        j += 1;
      }
      if (closed) {
        i = j;
        pushToken({ kind: 'regex', value: '/regex/' });
        continue;
      }
      if (!abortedOnCharClass) {
        if (inCharClass) {
          noCharClassCloseUntil = Math.max(noCharClassCloseUntil, j);
        } else {
          noRegexCloseUntil = Math.max(noRegexCloseUntil, j);
        }
      }
    }

    // Single- or double-quoted string literal (does not scan interior as code; stops at newline).
    if (code === 0x27 || code === 0x22) {
      const quote = code;
      i += 1;
      let val = '';
      let closed = false;
      while (i < len) {
        const cur = source.charCodeAt(i);
        if (cur === 0x5c && i + 1 < len) {
          val += source[i + 1]!;
          i += 2;
          continue;
        }
        if (cur === 0x0a || cur === 0x0d) {
          break;
        }
        if (cur === quote) {
          closed = true;
          i += 1;
          break;
        }
        val += source[i]!;
        i += 1;
      }
      if (closed) {
        pushToken({ kind: 'string', value: val });
      }
      continue;
    }

    // Template literal `` `...` `` with nested `${ ... }` brace tracking.
    if (code === 0x60) {
      i += 1;
      scanTemplateChunk();
      continue;
    }

    // Track `{` / `}` for statement blocks (allow regex after `}`), object/expression literals,
    // template literal `${ ... }` interpolations, and JSX `{ ... }` expressions.
    if (code === 0x7b) {
      const isBlock = isStatementBlockBrace(tokens[tokens.length - 1], braceStack, parenIsControlFlow.length);
      braceStack.push(isBlock ? 'block' : 'expr');
      pushToken({ kind: 'punct', value: '{' });
      i += 1;
      continue;
    }
    if (code === 0x7d) {
      const closedKind = braceStack.pop();
      if (closedKind === 'template') {
        i += 1;
        scanTemplateChunk();
        continue;
      }
      if (closedKind === 'jsx-expr') {
        if (jsxStack.length > 0 && jsxStack[jsxStack.length - 1]!.kind === 'expr') {
          jsxStack.pop();
        }
        pushToken({ kind: 'punct', value: '}' });
        i += 1;
        continue;
      }
      pushToken(
        closedKind === 'block'
          ? { kind: 'punct', value: '}', allowRegexAfter: true }
          : { kind: 'punct', value: '}' },
      );
      i += 1;
      continue;
    }

    // Numeric literal (keeps `10 / 2` from being treated as regex start).
    if (isJsDigit(code)) {
      const start = i;
      i += 1;
      while (i < len && (isJsIdentPart(source.charCodeAt(i)) || source.charCodeAt(i) === 0x2e)) i += 1;
      pushToken({ kind: 'number', value: source.slice(start, i) });
      continue;
    }

    // Identifier / keyword
    if (isJsIdentStart(code)) {
      const start = i;
      i += 1;
      while (i < len && isJsIdentPart(source.charCodeAt(i))) i += 1;
      pushToken({ kind: 'ident', value: source.slice(start, i) });
      continue;
    }

    // Track `(` / `)` to allow regex literals immediately after `if`/`while`/`for`/`with` conditions
    // while keeping `(a + b) / c` tokenized as division.
    if (code === 0x28) {
      const prev = tokens[tokens.length - 1];
      const prevPrev = tokens[tokens.length - 2];
      const prevIsProp = prevPrev?.kind === 'punct' && prevPrev.value === '.';
      const isForAwait =
        prev?.kind === 'ident' &&
        prev.value === 'await' &&
        prevPrev?.kind === 'ident' &&
        prevPrev.value === 'for' &&
        !(tokens[tokens.length - 3]?.kind === 'punct' && tokens[tokens.length - 3]?.value === '.');
      const isCtrlParen =
        (!prevIsProp && prev?.kind === 'ident' && CONTROL_FLOW_PAREN_KEYWORDS.has(prev.value)) || isForAwait;
      parenIsControlFlow.push(isCtrlParen);
      pushToken({ kind: 'punct', value: '(' });
      i += 1;
      continue;
    }
    if (code === 0x29) {
      const wasControlFlow = parenIsControlFlow.pop() ?? false;
      pushToken(wasControlFlow ? { kind: 'punct', value: ')', allowRegexAfter: true } : { kind: 'punct', value: ')' });
      i += 1;
      continue;
    }

    // `=>` arrow token so arrow bodies `{ ... }` distinguish from statement blocks cleanly.
    if (code === 0x3d && i + 1 < len && source.charCodeAt(i + 1) === 0x3e) {
      pushToken({ kind: 'punct', value: '=>' });
      i += 2;
      continue;
    }

    // `++` and `--` as single punctuation tokens so `i++ / 2` stays division.
    if ((code === 0x2b || code === 0x2d) && i + 1 < len && source.charCodeAt(i + 1) === code) {
      pushToken({ kind: 'punct', value: code === 0x2b ? '++' : '--' });
      i += 2;
      continue;
    }

    // Punctuation token
    pushToken({ kind: 'punct', value: source[i]! });
    i += 1;
  }

  return tokens;
}

const CLAUSE_ABORT_KEYWORDS = new Set([
  'const',
  'let',
  'var',
  'function',
  'class',
  'return',
  'if',
  'for',
  'while',
  'switch',
  'throw',
  'try',
  'interface',
  'enum',
  'declare',
]);

function isRelativeSpecifier(spec: string): boolean {
  return spec.startsWith('./') || spec.startsWith('../');
}

/**
 * Strictly linear O(N) relative-import extractor for JS/TS and Python.
 * Zero backtracking on pathological whitespace/blank-line inputs and zero false matches inside comments or string literals.
 */
function extractStaticRelativeImports(relPath: string, content: string): readonly string[] {
  const ext = path.posix.extname(relPath).toLowerCase();
  const out: string[] = [];

  if (JS_TS_EXTENSIONS.has(ext)) {
    const tokens = tokenizeJsTsLinear(content, relPath);
    let inImportOrExportClause = false;
    let braceDepth = 0;

    for (let idx = 0; idx < tokens.length; idx += 1) {
      const tok = tokens[idx]!;
      const prev = idx > 0 ? tokens[idx - 1] : undefined;
      const precededByDot = prev?.kind === 'punct' && prev.value === '.';

      if (inImportOrExportClause) {
        if (tok.kind === 'punct') {
          if (tok.value === '{') {
            braceDepth += 1;
          } else if (tok.value === '}') {
            if (braceDepth > 0) braceDepth -= 1;
          } else if (tok.value === ';') {
            inImportOrExportClause = false;
            braceDepth = 0;
          }
        } else if (braceDepth === 0 && tok.kind === 'ident') {
          if (tok.value === 'from') {
            const next = tokens[idx + 1];
            if (next?.kind === 'string') {
              if (isRelativeSpecifier(next.value)) out.push(next.value);
              idx += 1;
              inImportOrExportClause = false;
              braceDepth = 0;
              continue;
            }
          } else if (CLAUSE_ABORT_KEYWORDS.has(tok.value)) {
            inImportOrExportClause = false;
            braceDepth = 0;
          }
        }
      }

      if (precededByDot || tok.kind !== 'ident') continue;

      if (tok.value === 'import') {
        const next = tokens[idx + 1];
        if (next?.kind === 'string') {
          // Side-effect import with string specifier.
          if (isRelativeSpecifier(next.value)) out.push(next.value);
          idx += 1;
          inImportOrExportClause = false;
          braceDepth = 0;
          continue;
        }
        if (next?.kind === 'punct' && next.value === '(') {
          // Dynamic import expression with single or two-argument call form.
          const arg = tokens[idx + 2];
          const afterArg = tokens[idx + 3];
          if (
            arg?.kind === 'string' &&
            afterArg?.kind === 'punct' &&
            (afterArg.value === ')' || afterArg.value === ',')
          ) {
            if (isRelativeSpecifier(arg.value)) out.push(arg.value);
            idx += 3;
          }
          continue;
        }
        inImportOrExportClause = true;
        braceDepth = 0;
        continue;
      }

      if (tok.value === 'export') {
        const next = tokens[idx + 1];
        const next2 = tokens[idx + 2];
        const canReexport =
          (next?.kind === 'punct' && (next.value === '*' || next.value === '{')) ||
          (next?.kind === 'ident' &&
            next.value === 'type' &&
            next2?.kind === 'punct' &&
            (next2.value === '*' || next2.value === '{'));
        if (canReexport) {
          inImportOrExportClause = true;
          braceDepth = 0;
        }
        continue;
      }

      if (tok.value === 'require') {
        const open = tokens[idx + 1];
        const arg = tokens[idx + 2];
        const close = tokens[idx + 3];
        if (
          open?.kind === 'punct' &&
          open.value === '(' &&
          arg?.kind === 'string' &&
          close?.kind === 'punct' &&
          close.value === ')'
        ) {
          if (isRelativeSpecifier(arg.value)) out.push(arg.value);
          idx += 3;
        }
      }
    }
  } else if (ext === '.py') {
    let start = 0;
    const len = content.length;
    let activeTriple: '"""' | "'''" | null = null;
    while (start <= len) {
      const nl = content.indexOf('\n', start);
      const end = nl < 0 ? len : nl;
      if (end > start) {
        const line = content.slice(start, end);
        if (activeTriple === null) {
          const match = PY_LINE_REL_IMPORT_RE.exec(line);
          if (match !== null && match[1] !== undefined) {
            out.push(`py:${match[1]}`);
          }
        }
        // Scan line in O(line.length) to track Python triple-quoted docstrings (`"""` / `'''`).
        let p = 0;
        const lineLen = line.length;
        while (p < lineLen) {
          if (activeTriple !== null) {
            const ch = line.charCodeAt(p);
            if (ch === 0x5c) {
              p += 2;
              continue;
            }
            if (line.startsWith(activeTriple, p)) {
              activeTriple = null;
              p += 3;
              continue;
            }
            p += 1;
            continue;
          }
          const ch = line.charCodeAt(p);
          if (ch === 0x23) break; // '#' comment outside strings
          if (ch === 0x22 || ch === 0x27) {
            const q = line[p]!;
            const triple = q === '"' ? '"""' : "'''";
            if (line.startsWith(triple, p)) {
              activeTriple = triple;
              p += 3;
              continue;
            }
            // Skip single-line string literal so `'"""'` does not toggle docstring state.
            p += 1;
            while (p < lineLen) {
              const sc = line.charCodeAt(p);
              if (sc === 0x5c) {
                p += 2;
                continue;
              }
              if (sc === ch) {
                p += 1;
                break;
              }
              p += 1;
            }
            continue;
          }
          p += 1;
        }
      }
      if (nl < 0) break;
      start = nl + 1;
    }
  }

  return out;
}

function resolveRelativeImportTarget(
  fromFile: string,
  spec: string,
  trackedSet: ReadonlySet<string>,
): string | null {
  const baseDir = path.posix.dirname(fromFile);
  if (spec.startsWith('py:')) {
    const raw = spec.slice(3);
    const dotMatch = /^(\.+)(.*)$/u.exec(raw);
    if (dotMatch === null) return null;
    const ups = dotMatch[1]!.length - 1;
    const modPath = dotMatch[2]!.replaceAll('.', '/');
    let dir = baseDir;
    for (let i = 0; i < ups; i += 1) {
      dir = path.posix.dirname(dir);
    }
    const candidateBase = modPath.length > 0 ? path.posix.normalize(path.posix.join(dir, modPath)) : dir;
    const candidates = [`${candidateBase}.py`, `${candidateBase}/__init__.py`];
    for (const cand of candidates) {
      const clean = normalizePosixPath(cand);
      if (trackedSet.has(clean)) return clean;
    }
    return null;
  }

  const joined = normalizePosixPath(path.posix.normalize(path.posix.join(baseDir, spec)));
  if (joined.startsWith('..')) return null;
  if (trackedSet.has(joined)) return joined;

  // Handle TypeScript NodeNext `.js` -> `.ts`/`.tsx`/`.mts` specifier mapping.
  const withoutJs = joined.replace(/\.(?:js|mjs|cjs|jsx)$/u, '');
  const candidates: string[] = [];
  if (withoutJs !== joined) {
    candidates.push(
      `${withoutJs}.ts`,
      `${withoutJs}.tsx`,
      `${withoutJs}.mts`,
      `${withoutJs}.cts`,
      `${withoutJs}.js`,
      `${withoutJs}.mjs`,
      `${withoutJs}.cjs`,
    );
  } else {
    candidates.push(
      `${joined}.ts`,
      `${joined}.tsx`,
      `${joined}.mts`,
      `${joined}.js`,
      `${joined}.mjs`,
      `${joined}.cjs`,
      `${joined}/index.ts`,
      `${joined}/index.tsx`,
      `${joined}/index.js`,
      `${joined}/index.mjs`,
    );
  }
  for (const cand of candidates) {
    if (trackedSet.has(cand)) return cand;
  }
  return null;
}

function dominantLanguageLabel(langCounts: ReadonlyMap<string, number>): string | null {
  let bestLang: string | null = null;
  let bestCount = 0;
  for (const [lang, count] of langCounts) {
    if (count > bestCount || (count === bestCount && bestLang !== null && lang < bestLang)) {
      bestLang = lang;
      bestCount = count;
    }
  }
  return bestLang;
}

function buildStructuralRole(params: {
  readonly partKey: string;
  readonly kind: PartKind;
  readonly fileCount: number;
  readonly langCounts: ReadonlyMap<string, number>;
  readonly vaultCategories?: readonly string[];
}): string {
  const { partKey, kind, fileCount, langCounts, vaultCategories } = params;
  const noun = fileCount === 1 ? 'file' : 'files';
  if (vaultCategories !== undefined && vaultCategories.length > 0 && langCounts.size === 0) {
    return `Collapsed vault archive (${vaultCategories.slice(0, 2).join(', ')}) containing ${fileCount} ${noun}.`;
  }
  if (partKey === '.') {
    return `Root project files containing ${fileCount} ${noun}.`;
  }
  const topLang = dominantLanguageLabel(langCounts);
  if (kind === 'docs') return `Documentation directory containing ${fileCount} ${noun}.`;
  if (kind === 'tests') return `Test suite directory containing ${fileCount} ${noun}.`;
  if (kind === 'config') return `Configuration directory containing ${fileCount} ${noun}.`;
  if (kind === 'tooling') return `Tooling and scripts directory containing ${fileCount} ${noun}.`;
  if (kind === 'examples') return `Examples directory containing ${fileCount} ${noun}.`;
  if (kind === 'assets') return `Static assets directory containing ${fileCount} ${noun}.`;
  if (topLang !== null) {
    const kindWord = kind === 'other' ? 'component' : kind;
    return `${topLang} ${kindWord} containing ${fileCount} ${noun}.`;
  }
  return `Project ${kind === 'other' ? 'directory' : kind} containing ${fileCount} ${noun}.`;
}

function screenRole(
  rawRole: string,
  partId: string,
  withheldRefs: string[],
): string {
  if (containsSecret(rawRole)) {
    withheldRefs.push(partId);
    return WITHHELD_ROLE_PLACEHOLDER;
  }
  return rawRole;
}

function recordFromSnapshot(
  capture: CaptureRecord,
  snapshot: ValidatedSnapshot,
): SurfaceRecord {
  const unalignedGitSnapshot =
    capture.project.kind === 'git' &&
    capture.revision !== null &&
    !isSnapshotRevisionAligned(snapshot.snapshotRevision, capture.revision);
  const unalignedEntityReason =
    capture.revision !== null
      ? `Snapshot did not establish alignment with pinned revision ${capture.revision.slice(0, 12)}.`
      : 'Snapshot did not establish alignment with the pinned Git revision.';
  const unalignedReason =
    snapshot.snapshotRevision === null
      ? `Snapshot evaluation omitted snapshotRevision, so revision alignment against pinned revision ${capture.revision?.slice(0, 12) ?? 'unknown'} could not be verified.`
      : unalignedEntityReason;

  const snapshotSha = capture.project.kind === 'folder' ? { sha256: snapshot.sha256 } : {};
  const sources: SurfaceSource[] = [
    unalignedGitSnapshot
      ? {
          id: 'orrery-snapshot',
          locator: snapshot.filePath,
          status: 'partial',
          reason: unalignedReason,
          ...snapshotSha,
        }
      : {
          id: 'orrery-snapshot',
          locator: snapshot.filePath,
          status: 'read',
          ...snapshotSha,
        },
  ];
  const unknowns: { readonly question: string; readonly reason: string }[] = [];
  const leftOut: { readonly what: string; readonly why: string }[] = [];

  let coverageTotalUnknown = false;
  if (snapshot.secretExclusions !== null) {
    const { sealedZoneCount, suppressedBelowThreshold } = snapshot.secretExclusions;
    if (sealedZoneCount > 0 || suppressedBelowThreshold) {
      const reason = suppressedBelowThreshold
        ? 'Snapshot reported secret-excluded paths below the minimum aggregation threshold; exact excluded count and paths are withheld.'
        : `Snapshot withheld ${sealedZoneCount} secret-excluded path(s) under SEC-5 without exposing paths or bodies.`;
      sources.push({
        id: 'orrery-secret-exclusions',
        locator: 'map-snapshot secretExclusions',
        status: 'withheld',
        reason,
      });
      unknowns.push({
        question: 'Which paths were excluded by snapshot secret screening?',
        reason,
      });
      leftOut.push({
        what: suppressedBelowThreshold
          ? 'secret-excluded file(s) (count suppressed below threshold)'
          : `${sealedZoneCount} secret-excluded file(s)`,
        why: 'Withheld by snapshot secret exclusions.',
      });
      if (suppressedBelowThreshold) {
        coverageTotalUnknown = true;
      }
    }
  }

  interface SnapPartAcc {
    readonly partKey: string;
    readonly partId: string;
    readonly partTitle: string;
    readonly pathWithheld: boolean;
    fileCount: number;
    lineSum: number;
    hasUnknownLines: boolean;
    hasCodeFiles: boolean;
    allDocs: boolean;
    allTests: boolean;
    allConfig: boolean;
    allVault: boolean;
    hasTestTrue: boolean;
    hasTestUnknown: boolean;
    minDaysAgo: number | null;
    readonly langCounts: Map<string, number>;
    readonly vaultCategories: Set<string>;
    readonly capabilitySources: Map<string, string>;
  }

  const parts = new Map<string, SnapPartAcc>();
  const filePathToPartId = new Map<string, string>();
  const fileIdToPartId = new Map<string, string>();
  const withheldPathPartIds = new Set<string>();

  const ensurePart = (partKey: string): SnapPartAcc => {
    const ident = formatScreenedPartIdentity(partKey);
    let acc = parts.get(ident.id);
    if (acc === undefined) {
      if (ident.withheld) withheldPathPartIds.add(ident.id);
      acc = {
        partKey,
        partId: ident.id,
        partTitle: ident.title,
        pathWithheld: ident.withheld,
        fileCount: 0,
        lineSum: 0,
        hasUnknownLines: false,
        hasCodeFiles: false,
        allDocs: true,
        allTests: true,
        allConfig: true,
        allVault: true,
        hasTestTrue: false,
        hasTestUnknown: false,
        minDaysAgo: null,
        langCounts: new Map(),
        vaultCategories: new Set(),
        capabilitySources: new Map(),
      };
      parts.set(ident.id, acc);
    }
    return acc;
  };

  for (let i = 0; i < snapshot.files.length; i += 1) {
    const file = snapshot.files[i]!;
    const isVault = file.resourceKind === 'vault';
    const partKey = partitionPathToPartKey(file.path, isVault);
    const acc = ensurePart(partKey);

    filePathToPartId.set(file.path, acc.partId);
    fileIdToPartId.set(file.id, acc.partId);

    const memberCount = isVault ? (file.vaultMemberCount ?? 1) : 1;
    acc.fileCount += memberCount;

    // Collapsed vault parcels always hold unmeasured line counts (even if lineCount is 0).
    if (isVault || file.lineCount === null) {
      acc.hasUnknownLines = true;
    } else {
      acc.lineSum += file.lineCount;
    }

    if (isVault) {
      if (file.vaultCategory !== undefined) acc.vaultCategories.add(file.vaultCategory);
    } else {
      acc.allVault = false;
    }

    const rk = file.resourceKind;
    if (rk === 'code') {
      acc.hasCodeFiles = true;
      acc.allDocs = false;
      acc.allTests = false;
      acc.allConfig = false;
      if (file.language !== 'unknown') {
        const pretty = file.language.charAt(0).toUpperCase() + file.language.slice(1);
        acc.langCounts.set(pretty, (acc.langCounts.get(pretty) ?? 0) + 1);
      }
    } else if (rk === 'test') {
      acc.hasTestTrue = true;
      acc.allDocs = false;
      acc.allConfig = false;
    } else if (rk === 'doc' || rk === 'spec' || rk === 'ontology') {
      acc.allTests = false;
      acc.allConfig = false;
    } else if (rk === 'config') {
      acc.allDocs = false;
      acc.allTests = false;
    } else {
      acc.allDocs = false;
      acc.allTests = false;
      acc.allConfig = false;
    }

    if (
      rk === 'test' ||
      file.hasPairedTest === true ||
      (file.testFileCount !== null && file.testFileCount > 0)
    ) {
      acc.hasTestTrue = true;
    } else if (rk === 'code' && (file.hasPairedTest === null || file.testLinkage === 'unknown')) {
      acc.hasTestUnknown = true;
    }

    if (file.lastCommitDaysAgo !== null) {
      if (acc.minDaysAgo === null || file.lastCommitDaysAgo < acc.minDaysAgo) {
        acc.minDaysAgo = file.lastCommitDaysAgo;
      }
    }

    if (file.mappingSource !== 'unmapped') {
      for (const capId of file.capabilityIds) {
        const prev = acc.capabilitySources.get(capId);
        if (prev === undefined || (file.mappingSource === 'declared-map' && prev !== 'declared-map')) {
          acc.capabilitySources.set(capId, file.mappingSource);
        }
      }
    }
  }

  const anchorIso = snapshot.asOfInstant ?? snapshot.capturedAt ?? capture.capturedAt;
  const sortedParts = [...parts.values()].sort((a, b) => (a.partId < b.partId ? -1 : a.partId > b.partId ? 1 : 0));

  const withheldRoleParts: string[] = [];
  const entities: SurfaceEntity[] = [];
  let totalFilesCounted = 0;
  let productPartCount = 0;
  let unknownLinePartCount = 0;

  for (const acc of sortedParts) {
    const kind = classifyPartKind({
      partKey: acc.partKey,
      hasCodeFiles: acc.hasCodeFiles,
      hasManifest: false,
      allDocs: acc.allDocs,
      allTests: acc.allTests,
      allConfig: acc.allConfig,
      allVault: acc.allVault,
    });
    if (PRODUCT_PART_KINDS.has(kind)) productPartCount += 1;
    totalFilesCounted += acc.fileCount;

    const lines: number | 'unknown' = acc.hasUnknownLines ? 'unknown' : acc.lineSum;
    if (lines === 'unknown') unknownLinePartCount += 1;

    const tests: boolean | 'unknown' = acc.hasTestTrue
      ? true
      : acc.hasCodeFiles && !acc.hasTestUnknown
        ? false
        : 'unknown';

    const lastChanged = isoDateFromAnchorAndDays(anchorIso, acc.minDaysAgo);
    const rawRole = buildStructuralRole({
      partKey: acc.partKey,
      kind,
      fileCount: acc.fileCount,
      langCounts: acc.langCounts,
      vaultCategories: [...acc.vaultCategories].sort(),
    });
    const role = screenRole(rawRole, acc.partId, withheldRoleParts);

    const safeCaps: string[] = [];
    const safeCapSources: Record<string, string> = {};
    for (const [capId, mapSrc] of [...acc.capabilitySources.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      if (containsSecret(capId) || containsSecret(mapSrc)) continue;
      safeCaps.push(capId);
      safeCapSources[capId] = mapSrc;
    }
    const facts: Record<string, unknown> = {
      kind,
      role,
      files: acc.fileCount,
      lines,
      tests,
      lastChanged,
    };
    if (safeCaps.length > 0) {
      facts['snapshotCapabilities'] = safeCaps;
      facts['snapshotCapabilitySources'] = safeCapSources;
    }

    entities.push(
      unalignedGitSnapshot
        ? {
            id: acc.partId,
            title: acc.partTitle,
            label: 'unknown',
            reason: unalignedEntityReason,
            sources: ['orrery-snapshot'],
            facts,
          }
        : {
            id: acc.partId,
            title: acc.partTitle,
            label: 'observed',
            sources: ['orrery-snapshot'],
            facts,
          },
    );
  }

  // Project file-level imports[] into deduplicated part-to-part `depends-on` links (`from !== to`).
  const linkKeySet = new Set<string>();
  const links: SurfaceLink[] = [];
  for (let i = 0; i < snapshot.files.length; i += 1) {
    const file = snapshot.files[i]!;
    const fromPartId = filePathToPartId.get(file.path);
    if (fromPartId === undefined) continue;
    for (let j = 0; j < file.imports.length; j += 1) {
      const imp = file.imports[j]!;
      const cleanImp = validateSnapshotRelativePath(imp);
      const toPartId = (cleanImp !== null ? filePathToPartId.get(cleanImp) : undefined) ?? fileIdToPartId.get(imp);
      if (toPartId === undefined || toPartId === fromPartId) continue;
      const key = `${fromPartId}\0${toPartId}`;
      if (linkKeySet.has(key)) continue;
      linkKeySet.add(key);
      links.push(
        unalignedGitSnapshot
          ? {
              from: fromPartId,
              relation: 'depends-on',
              to: toPartId,
              label: 'unknown',
              reason: unalignedEntityReason,
              sources: ['orrery-snapshot'],
            }
          : {
              from: fromPartId,
              relation: 'depends-on',
              to: toPartId,
              label: 'observed',
              sources: ['orrery-snapshot'],
            },
      );
    }
  }
  links.sort((a, b) => (a.from !== b.from ? (a.from < b.from ? -1 : 1) : a.to < b.to ? -1 : a.to > b.to ? 1 : 0));

  if (withheldRoleParts.length > 0 || withheldPathPartIds.size > 0) {
    const notes: string[] = [];
    if (withheldPathPartIds.size > 0) {
      notes.push(`Withheld ${withheldPathPartIds.size} secret-bearing part path identity/title(s).`);
    }
    if (withheldRoleParts.length > 0) {
      notes.push(`Withheld role descriptions for ${withheldRoleParts.length} part(s) matching SEC-5 secret detectors.`);
    }
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 secret screening',
      status: 'withheld',
      reason: notes.join(' '),
    });
    unknowns.push({
      question: 'Which part identities or role descriptions were withheld?',
      reason: notes.join(' '),
    });
  }

  if (unknownLinePartCount > 0) {
    unknowns.push({
      question: 'What are the exact line counts for parts marked unknown?',
      reason: `${unknownLinePartCount} part(s) contained snapshot entries with null line counts (such as collapsed vault parcels or unmeasured files); null is never treated as zero.`,
    });
  }

  if (unalignedGitSnapshot) {
    unknowns.push({
      question: 'Does the snapshot match the pinned Git revision?',
      reason: unalignedReason,
    });
  }

  const allUnbuiltCaps = snapshot.capabilities.filter((cap) => cap.unbuilt === true).map((cap) => cap.id);
  if (allUnbuiltCaps.length > 0) {
    const safeUnbuiltCaps = allUnbuiltCaps.filter((capId) => !containsSecret(capId));
    const withheldUnbuiltCount = allUnbuiltCaps.length - safeUnbuiltCaps.length;
    const sampleText = safeUnbuiltCaps.length > 0 ? ` (${safeUnbuiltCaps.slice(0, 5).join(', ')})` : '';
    const withheldText = withheldUnbuiltCount > 0 ? `; ${withheldUnbuiltCount} identifier(s) withheld by SEC-5 screening` : '';
    unknowns.push({
      question: 'Are declared snapshot capabilities marked unbuilt realized elsewhere?',
      reason: `Snapshot marked ${allUnbuiltCaps.length} capability(ies) as unbuilt${sampleText}${withheldText}.`,
    });
  }

  unknowns.push({
    question: 'Do the recorded test files pass?',
    reason: 'Orrery only observes whether test files or test linkages exist; Syzygy does not execute observed project code or test suites.',
  });

  const headlineText = coverageTotalUnknown
    ? `${entities.length} part(s) across ${totalFilesCounted} snapshot file(s) (${productPartCount} product part(s)); some secret-excluded files were suppressed below threshold.`
    : `${entities.length} part(s) across ${totalFilesCounted} snapshot file(s) (${productPartCount} product part(s)).`;

  const headline = containsSecret(headlineText)
    ? {
        text: 'Observed part summary withheld by SEC-5 secret screening.',
        label: 'unknown' as const,
        reason: 'A secret pattern was detected in snapshot summary text.',
      }
    : unalignedGitSnapshot
      ? {
          text: headlineText,
          label: 'unknown' as const,
          reason: unalignedReason,
          sources: ['orrery-snapshot'],
        }
      : {
          text: headlineText,
          label: 'observed' as const,
          sources: ['orrery-snapshot'],
        };

  return {
    contract: SITE_CONTRACT_VERSION,
    surface: 'orrery',
    revision: capture.revision,
    captureId: capture.captureId,
    headline,
    sources,
    coverage: {
      shown: entities.length,
      total: coverageTotalUnknown ? null : entities.length,
      rule: 'all parts partitioned from map-snapshot/1.0 entries',
      ...(leftOut.length > 0 ? { leftOut } : {}),
    },
    entities,
    links,
    disagreements: [],
    unknowns,
  };
}

async function readGitPartLastChanged(
  projectPath: string,
  revision: string,
): Promise<{ readonly ok: true; readonly byPart: ReadonlyMap<string, string>; readonly truncated: boolean } | { readonly ok: false; readonly reason: string }> {
  const res = await runGit(
    projectPath,
    ['log', '-n', String(GIT_LOG_MAX_COMMITS), '--format=%x1e%aI', '--name-only', '-z', revision],
    30_000,
  );
  if (res.code !== 0) {
    return {
      ok: false,
      reason: screenDiagnostic(res.stderr, `git log exited with code ${String(res.code)}`),
    };
  }

  const bestMsByPart = new Map<string, number>();
  const bestDateByPart = new Map<string, string>();
  const chunks = res.stdout.split('\x1e');
  let commitCount = 0;

  for (let i = 1; i < chunks.length; i += 1) {
    const chunk = chunks[i]!;
    if (chunk.length === 0) continue;
    commitCount += 1;
    const tokens = chunk.split('\0');
    const rawIso = tokens[0]?.trim() ?? '';
    const dateStr = isoDateFromTimestamp(rawIso);
    if (dateStr === null) continue;
    const parsedMs = Date.parse(rawIso);
    const ms = Number.isNaN(parsedMs) ? 0 : parsedMs;

    for (let j = 1; j < tokens.length; j += 1) {
      const rawFile = tokens[j]!;
      const cleaned = rawFile.startsWith('\n') ? rawFile.slice(1) : rawFile;
      if (cleaned.length === 0) continue;
      const partId = formatScreenedPartIdentity(partitionPathToPartKey(cleaned, false)).id;
      const prevMs = bestMsByPart.get(partId);
      if (prevMs === undefined || ms > prevMs) {
        bestMsByPart.set(partId, ms);
        bestDateByPart.set(partId, dateStr);
      }
    }
  }

  return { ok: true, byPart: bestDateByPart, truncated: commitCount >= GIT_LOG_MAX_COMMITS };
}

interface TreePartAcc {
  readonly partKey: string;
  readonly partId: string;
  readonly partTitle: string;
  readonly pathWithheld: boolean;
  readonly files: string[];
  lineSum: number;
  textFileCount: number;
  binaryFileCount: number;
  hasUncountedText: boolean;
  hasUnreadableSubdir: boolean;
  hasCodeFiles: boolean;
  hasTestFiles: boolean;
  hasManifest: boolean;
  allDocs: boolean;
  allTests: boolean;
  allConfig: boolean;
  readonly langCounts: Map<string, number>;
  packageJsonDescription?: string;
  cargoDescription?: string;
  pyprojectDescription?: string;
  readmeDescription?: string;
  readmeDescriptionWithheld?: boolean;
  readonly manifestSourceIds: Set<string>;
}

async function recordFromTree(
  capture: CaptureRecord,
): Promise<{ readonly ok: true; readonly record: SurfaceRecord; readonly mode: 'git' | 'folder' } | { readonly ok: false; readonly exitCode: 1 | 2; readonly error: string }> {
  const isGit = capture.project.kind === 'git';
  const sources: SurfaceSource[] = [];
  const unknowns: { readonly question: string; readonly reason: string }[] = [];
  const leftOut: { readonly what: string; readonly why: string }[] = [];

  let allRegularFiles: readonly string[] = [];
  let withheldCredentialPaths: string[] = [];
  let symlinks: readonly string[] = [];
  let submodules: readonly string[] = [];
  let blobOids: ReadonlyMap<string, string> = new Map();
  let folderUnreadableDirs: readonly { readonly path: string; readonly reason: string }[] = [];
  let listComplete = true;

  if (isGit) {
    if (capture.revision === null) {
      return { ok: false, exitCode: 2, error: 'Git capture record has null revision.' };
    }
    const listed = await listTrackedFiles(capture.project.path, capture.revision);
    if (!listed.ok) {
      return { ok: false, exitCode: 2, error: listed.error };
    }
    allRegularFiles = listed.files;
    symlinks = listed.symlinks ?? [];
    submodules = listed.submodules ?? [];
    blobOids = listed.blobOids ?? new Map();
    sources.push({
      id: 'git-tree',
      locator: `git ls-tree (${capture.revision.slice(0, 12)})`,
      status: 'read',
    });
    if (symlinks.length > 0) {
      leftOut.push({
        what: `${symlinks.length} tracked symbolic link(s) (mode 120000)`,
        why: 'Symbolic links are not read as regular text blobs.',
      });
      unknowns.push({
        question: 'What content do tracked symbolic links resolve to?',
        reason: `${symlinks.length} tracked symlink(s) (mode 120000) were skipped without dereferencing.`,
      });
    }
    if (submodules.length > 0) {
      leftOut.push({
        what: `${submodules.length} Git submodule gitlink(s) (mode 160000)`,
        why: 'Submodule trees are external repositories not walked at this revision.',
      });
      unknowns.push({
        question: 'What files exist inside tracked Git submodules?',
        reason: `${submodules.length} Git submodule entry(ies) (mode 160000) were left unwalked.`,
      });
    }
  } else {
    const listed = listFolderFiles(capture.project.path);
    if (!listed.ok) {
      return { ok: false, exitCode: 2, error: listed.error };
    }
    const regularNonCred = listed.files;
    const folderWithheld = listed.withheldFiles ?? [];
    const folderSkippedDirs = listed.skippedDirs ?? [];
    folderUnreadableDirs = listed.unreadableDirs ?? [];
    listComplete = listed.complete;

    // Combine regular files and counted credential files (credential files are never opened).
    const combined: string[] = [];
    for (let i = 0; i < regularNonCred.length; i += 1) combined.push(regularNonCred[i]!);
    for (let i = 0; i < folderWithheld.length; i += 1) combined.push(folderWithheld[i]!);
    combined.sort();
    allRegularFiles = combined;
    withheldCredentialPaths = [...folderWithheld];

    sources.push({
      id: 'folder-tree',
      locator: capture.project.path,
      status: listComplete ? 'read' : 'partial',
      ...(listComplete ? {} : { reason: `${folderUnreadableDirs.length} directory or entry(ies) could not be read.` }),
    });
    if (folderSkippedDirs.length > 0) {
      const preview = folderSkippedDirs.slice(0, 8).join(', ');
      const more = folderSkippedDirs.length > 8 ? `, and ${folderSkippedDirs.length - 8} more` : '';
      leftOut.push({
        what: `${folderSkippedDirs.length} skipped build/VCS/dependency director${folderSkippedDirs.length === 1 ? 'y' : 'ies'} (${preview}${more})`,
        why: 'Plain-folder traversal skips .git, node_modules, and dist directories.',
      });
    }
    if (!listComplete) {
      leftOut.push({
        what: `${folderUnreadableDirs.length} unreadable folder entry(ies)`,
        why: folderUnreadableDirs.slice(0, 3).map((d) => d.reason).join(' '),
      });
      unknowns.push({
        question: 'What files exist inside unreadable directories?',
        reason: `${folderUnreadableDirs.length} directory or path entry(ies) in the plain folder could not be read; total part coverage is unknown.`,
      });
    }
  }

  const primarySourceId = isGit ? 'git-tree' : 'folder-tree';
  const trackedSet = new Set<string>(allRegularFiles);

  // Partition every tracked/folder regular file into exactly one part.
  const parts = new Map<string, TreePartAcc>();
  const withheldPathPartIds = new Set<string>();
  const ensurePart = (partKey: string): TreePartAcc => {
    const ident = formatScreenedPartIdentity(partKey);
    let acc = parts.get(ident.id);
    if (acc === undefined) {
      if (ident.withheld) withheldPathPartIds.add(ident.id);
      acc = {
        partKey,
        partId: ident.id,
        partTitle: ident.title,
        pathWithheld: ident.withheld,
        files: [],
        lineSum: 0,
        textFileCount: 0,
        binaryFileCount: 0,
        hasUncountedText: false,
        hasUnreadableSubdir: false,
        hasCodeFiles: false,
        hasTestFiles: false,
        hasManifest: false,
        allDocs: true,
        allTests: true,
        allConfig: true,
        langCounts: new Map(),
        manifestSourceIds: new Set(),
      };
      parts.set(ident.id, acc);
    }
    return acc;
  };

  const fileToPart = new Map<string, TreePartAcc>();
  const credentialSet = new Set<string>(withheldCredentialPaths);
  for (let i = 0; i < allRegularFiles.length; i += 1) {
    const relPath = allRegularFiles[i]!;
    const partKey = partitionPathToPartKey(relPath, false);
    const acc = ensurePart(partKey);
    acc.files.push(relPath);
    fileToPart.set(relPath, acc);

    if (isCredentialPath(relPath)) {
      credentialSet.add(relPath);
      acc.hasUncountedText = true;
    }

    const base = path.posix.basename(relPath).toLowerCase();
    if (base === 'package.json' || base === 'cargo.toml' || base === 'pyproject.toml' || base === 'go.mod') {
      acc.hasManifest = true;
    }
    const isTest = isTestFilePath(relPath);
    const isCode = isCodeFilePath(relPath);
    const isDoc = isDocFilePath(relPath);
    const isConfig = isConfigFilePath(relPath);

    if (isTest) acc.hasTestFiles = true;
    if (isCode) {
      acc.hasCodeFiles = true;
      const ext = path.posix.extname(relPath).toLowerCase();
      const lang = LANGUAGE_BY_EXT[ext];
      if (lang !== undefined) {
        acc.langCounts.set(lang, (acc.langCounts.get(lang) ?? 0) + 1);
      }
    }
    if (!isDoc) acc.allDocs = false;
    if (!isTest) acc.allTests = false;
    if (!isConfig) acc.allConfig = false;
  }

  // Dependency extraction accumulators (populated while streaming file contents).
  const npmNameToPart = new Map<string, string>();
  const npmDepsByPart = new Map<string, { readonly sourceId: string; readonly deps: string[] }>();
  const cargoPathDepsByPart = new Map<string, { readonly sourceId: string; readonly manifestDir: string; readonly paths: string[] }>();
  const pyNameToPart = new Map<string, string>();
  const pyDepsByPart = new Map<string, { readonly sourceId: string; readonly deps: string[] }>();
  const relativeImports: { readonly fromFile: string; readonly fromPartId: string; readonly spec: string }[] = [];

  let oversizedFileCount = 0;
  let binaryFileCount = 0;
  let unreadableFileCount = 0;
  const manifestSourceIdsSeen = new Set<string>();

  const registerManifestSource = (relPath: string, sha256?: string): string => {
    const idCheck = screenPublishedId(relPath, 'manifest:');
    const id = idCheck.withheld ? idCheck.id : `manifest:${encodeContractSegment(relPath)}`;
    const locatorCheck = screenPublishedText(relPath, 'withheld locator (SEC-5)');
    if (idCheck.withheld || locatorCheck.withheld) {
      withheldPathPartIds.add(id);
    }
    if (!manifestSourceIdsSeen.has(id)) {
      manifestSourceIdsSeen.add(id);
      sources.push({
        id,
        locator: locatorCheck.text,
        status: 'read',
        ...(sha256 !== undefined ? { sha256 } : {}),
      });
    }
    return id;
  };

  const inspectTextFile = (relPath: string, text: string, sha256?: string): void => {
    const acc = fileToPart.get(relPath);
    if (acc === undefined) return;
    acc.textFileCount += 1;
    acc.lineSum += countTextLines(text);

    const partPrefix = acc.partKey === '.' ? '' : `${acc.partKey}/`;
    const withinPart = partPrefix === '' ? relPath : relPath.startsWith(partPrefix) ? relPath.slice(partPrefix.length) : relPath;
    const withinLower = withinPart.toLowerCase();

    if (withinLower === 'package.json') {
      try {
        const parsed = JSON.parse(text) as unknown;
        if (isRecord(parsed)) {
          const pkgName = asNonEmptyString(parsed['name']);
          if (pkgName !== undefined) npmNameToPart.set(pkgName, acc.partId);
          const desc = asNonEmptyString(parsed['description']);
          if (desc !== undefined) acc.packageJsonDescription = desc;
          const depNames: string[] = [];
          for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
            const block = parsed[field];
            if (!isRecord(block)) continue;
            for (const depName of Object.keys(block)) {
              depNames.push(depName);
            }
          }
          const manifestId = registerManifestSource(relPath, sha256);
          acc.manifestSourceIds.add(manifestId);
          if (depNames.length > 0) {
            npmDepsByPart.set(acc.partId, { sourceId: manifestId, deps: depNames });
          }
        }
      } catch {
        // Ignore malformed package.json during optional metadata/dependency parse.
      }
    } else if (withinLower === 'cargo.toml') {
      const summary = parseCargoTomlSummary(text);
      if (summary.description !== undefined) acc.cargoDescription = summary.description;
      const manifestId = registerManifestSource(relPath, sha256);
      acc.manifestSourceIds.add(manifestId);
      if (summary.pathDeps.length > 0) {
        cargoPathDepsByPart.set(acc.partId, {
          sourceId: manifestId,
          manifestDir: path.posix.dirname(relPath),
          paths: [...summary.pathDeps],
        });
      }
    } else if (withinLower === 'pyproject.toml') {
      const summary = parsePyprojectTomlSummary(text);
      if (summary.name !== undefined) {
        pyNameToPart.set(summary.name.toLowerCase().replaceAll('_', '-'), acc.partId);
      }
      if (summary.description !== undefined) acc.pyprojectDescription = summary.description;
      const manifestId = registerManifestSource(relPath, sha256);
      acc.manifestSourceIds.add(manifestId);
      if (summary.depNames.length > 0) {
        pyDepsByPart.set(acc.partId, { sourceId: manifestId, deps: [...summary.depNames] });
      }
    } else if (withinLower === 'readme.md' || withinLower === 'readme.txt') {
      const sentence = extractFirstReadmeSentence(text);
      if (sentence !== undefined) {
        acc.readmeDescription = sentence.text;
        acc.readmeDescriptionWithheld = sentence.withheld;
        const manifestId = registerManifestSource(relPath, sha256);
        acc.manifestSourceIds.add(manifestId);
      }
    }

    if (isCodeFilePath(relPath)) {
      const specs = extractStaticRelativeImports(relPath, text);
      for (let i = 0; i < specs.length; i += 1) {
        relativeImports.push({ fromFile: relPath, fromPartId: acc.partId, spec: specs[i]! });
      }
    }
  };

  if (isGit) {
    // Group non-credential files by unique Git blob OID and stream through one `git cat-file --batch`.
    const pathsByOid = new Map<string, string[]>();
    const uniqueOids: string[] = [];
    for (let i = 0; i < allRegularFiles.length; i += 1) {
      const relPath = allRegularFiles[i]!;
      if (credentialSet.has(relPath)) continue;
      const oid = blobOids.get(relPath);
      if (oid === undefined) {
        const acc = fileToPart.get(relPath);
        if (acc !== undefined) acc.hasUncountedText = true;
        unreadableFileCount += 1;
        continue;
      }
      let list = pathsByOid.get(oid);
      if (list === undefined) {
        list = [];
        pathsByOid.set(oid, list);
        uniqueOids.push(oid);
      }
      list.push(relPath);
    }

    const batchRes = await readGitBlobsBatch(
      capture.project.path,
      uniqueOids,
      MAX_LINE_COUNT_BYTES,
      (entry) => {
        const mappedPaths = pathsByOid.get(entry.oid);
        if (mappedPaths === undefined) return;
        if (entry.status === 'too-large') {
          for (let i = 0; i < mappedPaths.length; i += 1) {
            const acc = fileToPart.get(mappedPaths[i]!);
            if (acc !== undefined) acc.hasUncountedText = true;
            oversizedFileCount += 1;
          }
          return;
        }
        if (entry.status === 'missing') {
          for (let i = 0; i < mappedPaths.length; i += 1) {
            const acc = fileToPart.get(mappedPaths[i]!);
            if (acc !== undefined) acc.hasUncountedText = true;
            unreadableFileCount += 1;
          }
          return;
        }
        if (entry.data.includes(0)) {
          for (let i = 0; i < mappedPaths.length; i += 1) {
            const acc = fileToPart.get(mappedPaths[i]!);
            if (acc !== undefined) acc.binaryFileCount += 1;
            binaryFileCount += 1;
          }
          return;
        }
        const decoded = decodeUtf8(entry.data);
        if (decoded === undefined) {
          for (let i = 0; i < mappedPaths.length; i += 1) {
            const acc = fileToPart.get(mappedPaths[i]!);
            if (acc !== undefined) acc.binaryFileCount += 1;
            binaryFileCount += 1;
          }
          return;
        }
        for (let i = 0; i < mappedPaths.length; i += 1) {
          inspectTextFile(mappedPaths[i]!, decoded);
        }
      },
    );
    if (!batchRes.ok) {
      return { ok: false, exitCode: 2, error: batchRes.error };
    }
    if (batchRes.count !== uniqueOids.length) {
      return {
        ok: false,
        exitCode: 2,
        error: `git cat-file --batch returned ${batchRes.count} of ${uniqueOids.length} requested blob(s).`,
      };
    }
  } else {
    // Plain-folder mode: read non-credential files via `readProjectFile` (containment + sha256).
    for (let i = 0; i < allRegularFiles.length; i += 1) {
      const relPath = allRegularFiles[i]!;
      if (credentialSet.has(relPath)) continue;
      const acc = fileToPart.get(relPath);
      if (acc === undefined) continue;
      const read = await readProjectFile(capture, relPath);
      if (read.status === 'withheld') {
        credentialSet.add(relPath);
        acc.hasUncountedText = true;
      } else if (read.status === 'read') {
        if (Buffer.byteLength(read.content, 'utf8') > MAX_LINE_COUNT_BYTES) {
          acc.hasUncountedText = true;
          oversizedFileCount += 1;
        } else {
          inspectTextFile(relPath, read.content, read.sha256);
        }
      } else if (read.status === 'absent') {
        acc.hasUncountedText = true;
        unreadableFileCount += 1;
      } else if (read.status === 'unreadable') {
        if (read.reason.includes('binary') || read.reason.includes('UTF-8')) {
          acc.binaryFileCount += 1;
          binaryFileCount += 1;
        } else if (read.reason.includes('read limit')) {
          acc.hasUncountedText = true;
          oversizedFileCount += 1;
        } else {
          acc.hasUncountedText = true;
          unreadableFileCount += 1;
        }
      }
    }
  }

  // Record withheld credential paths without opening any of them.
  if (credentialSet.size > 0) {
    sources.push({
      id: 'credential-paths',
      locator: 'credential-bearing paths',
      status: 'withheld',
      reason: `Withheld ${credentialSet.size} credential-bearing file(s) without opening them under site-contract secret rules.`,
    });
    unknowns.push({
      question: 'What are the contents and line counts of credential-bearing files?',
      reason: `${credentialSet.size} credential-bearing file(s) were counted by path only and never opened under site-contract secret rules.`,
    });
  }

  // Single batched `git log` for per-part `lastChanged` in Git mode.
  let lastChangedByPart: ReadonlyMap<string, string> = new Map();
  if (isGit && capture.revision !== null) {
    const logRes = await readGitPartLastChanged(capture.project.path, capture.revision);
    if (logRes.ok) {
      lastChangedByPart = logRes.byPart;
      sources.push({
        id: 'git-log',
        locator: `git log -n ${GIT_LOG_MAX_COMMITS} (${capture.revision.slice(0, 12)})`,
        status: 'read',
      });
      if (logRes.truncated) {
        unknowns.push({
          question: 'When were parts untouched in the last 500 commits last changed?',
          reason: `Last-change dates were scanned over the most recent ${GIT_LOG_MAX_COMMITS} commits; older parts report unknown.`,
        });
      }
    } else {
      sources.push({
        id: 'git-log',
        locator: `git log (${capture.revision.slice(0, 12)})`,
        status: 'unreadable',
        reason: logRes.reason,
      });
      unknowns.push({
        question: 'When was each part last changed?',
        reason: `Git log could not be read: ${logRes.reason}`,
      });
    }
  } else {
    unknowns.push({
      question: 'When was each part last changed?',
      reason: 'Plain-folder capture has no Git commit history.',
    });
  }

  // Mark any part containing an unreadable folder subdirectory so its counts are honestly unknown.
  if (!isGit && folderUnreadableDirs.length > 0) {
    for (const dirEntry of folderUnreadableDirs) {
      const normDir = normalizePosixPath(dirEntry.path);
      if (normDir.length === 0) continue;
      for (const acc of parts.values()) {
        if (acc.partKey === '.') {
          if (normDir === '.') acc.hasUnreadableSubdir = true;
        } else if (normDir === acc.partKey || normDir.startsWith(`${acc.partKey}/`)) {
          acc.hasUnreadableSubdir = true;
        }
      }
    }
  }

  // Build sorted entities.
  const sortedParts = [...parts.values()].sort((a, b) => (a.partId < b.partId ? -1 : a.partId > b.partId ? 1 : 0));
  const withheldRoleParts: string[] = [];
  const entities: SurfaceEntity[] = [];
  let productPartCount = 0;

  for (const acc of sortedParts) {
    const kind = classifyPartKind({
      partKey: acc.partKey,
      hasCodeFiles: acc.hasCodeFiles,
      hasManifest: acc.hasManifest,
      allDocs: acc.allDocs,
      allTests: acc.allTests,
      allConfig: acc.allConfig,
      allVault: false,
    });
    if (PRODUCT_PART_KINDS.has(kind)) productPartCount += 1;

    const onlyBinary = acc.textFileCount === 0 && acc.binaryFileCount > 0;
    const files: number | 'unknown' = acc.hasUnreadableSubdir ? 'unknown' : acc.files.length;
    const lines: number | 'unknown' = acc.hasUnreadableSubdir || acc.hasUncountedText || onlyBinary ? 'unknown' : acc.lineSum;
    const tests: boolean | 'unknown' = acc.hasUnreadableSubdir
      ? 'unknown'
      : acc.hasTestFiles
        ? true
        : acc.hasCodeFiles
          ? false
          : 'unknown';
    const lastChanged = isGit ? (lastChangedByPart.get(acc.partId) ?? 'unknown') : 'unknown';

    const manifestRole = acc.packageJsonDescription ?? acc.cargoDescription ?? acc.pyprojectDescription;
    let role: string;
    if (manifestRole !== undefined) {
      role = screenRole(manifestRole, acc.partId, withheldRoleParts);
    } else if (acc.readmeDescription !== undefined) {
      if (acc.readmeDescriptionWithheld === true) {
        withheldRoleParts.push(acc.partId);
        role = WITHHELD_ROLE_PLACEHOLDER;
      } else {
        role = screenRole(acc.readmeDescription, acc.partId, withheldRoleParts);
      }
    } else {
      role = screenRole(
        buildStructuralRole({
          partKey: acc.partKey,
          kind,
          fileCount: acc.files.length,
          langCounts: acc.langCounts,
        }),
        acc.partId,
        withheldRoleParts,
      );
    }

    const entitySources: string[] = [primarySourceId];
    for (const ms of [...acc.manifestSourceIds].sort()) {
      entitySources.push(ms);
    }

    entities.push({
      id: acc.partId,
      title: acc.partTitle,
      label: 'observed',
      sources: entitySources,
      facts: {
        kind,
        role,
        files,
        lines,
        tests,
        lastChanged,
      },
    });
  }

  // Build deduplicated `depends-on` links from manifests + static relative imports.
  const partIdSet = new Set(entities.map((e) => e.id));
  const depKeys = new Set<string>();
  const links: SurfaceLink[] = [];
  const addDep = (from: string, to: string, sourceId: string): void => {
    if (from === to || !partIdSet.has(from) || !partIdSet.has(to)) return;
    const key = `${from}\0${to}`;
    if (depKeys.has(key)) return;
    depKeys.add(key);
    links.push({
      from,
      relation: 'depends-on',
      to,
      label: 'observed',
      sources: [sourceId],
    });
  };

  for (const [fromPartId, entry] of npmDepsByPart) {
    for (const depName of entry.deps) {
      const target = npmNameToPart.get(depName);
      if (target !== undefined) addDep(fromPartId, target, entry.sourceId);
    }
  }
  for (const [fromPartId, entry] of cargoPathDepsByPart) {
    for (const relTarget of entry.paths) {
      const resolvedDir = normalizePosixPath(path.posix.normalize(path.posix.join(entry.manifestDir, relTarget)));
      if (resolvedDir.startsWith('..')) continue;
      const targetPartId = formatScreenedPartIdentity(partitionPathToPartKey(`${resolvedDir}/Cargo.toml`, false)).id;
      addDep(fromPartId, targetPartId, entry.sourceId);
    }
  }
  for (const [fromPartId, entry] of pyDepsByPart) {
    for (const depName of entry.deps) {
      const target = pyNameToPart.get(depName);
      if (target !== undefined) addDep(fromPartId, target, entry.sourceId);
    }
  }
  for (let i = 0; i < relativeImports.length; i += 1) {
    const item = relativeImports[i]!;
    const resolvedFile = resolveRelativeImportTarget(item.fromFile, item.spec, trackedSet);
    if (resolvedFile === null) continue;
    const targetPart = fileToPart.get(resolvedFile);
    if (targetPart !== undefined) {
      addDep(item.fromPartId, targetPart.partId, primarySourceId);
    }
  }
  links.sort((a, b) => (a.from !== b.from ? (a.from < b.from ? -1 : 1) : a.to < b.to ? -1 : a.to > b.to ? 1 : 0));

  if (withheldRoleParts.length > 0 || withheldPathPartIds.size > 0) {
    const notes: string[] = [];
    if (withheldPathPartIds.size > 0) {
      notes.push(`Withheld ${withheldPathPartIds.size} secret-bearing part/manifest path identity(ies).`);
    }
    if (withheldRoleParts.length > 0) {
      notes.push(`Withheld role descriptions for ${withheldRoleParts.length} part(s) matching SEC-5 secret detectors.`);
    }
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 secret screening',
      status: 'withheld',
      reason: notes.join(' '),
    });
    unknowns.push({
      question: 'Which part identities or role descriptions were withheld?',
      reason: notes.join(' '),
    });
  }

  if (oversizedFileCount > 0) {
    unknowns.push({
      question: 'What are the line counts of files exceeding 2 MiB?',
      reason: `${oversizedFileCount} file(s) exceeded the 2 MiB line-counting limit; affected parts report unknown lines rather than estimates.`,
    });
  }
  if (binaryFileCount > 0) {
    unknowns.push({
      question: 'How are binary files represented in line counts?',
      reason: `${binaryFileCount} binary or non-UTF-8 file(s) were counted in file totals and excluded from text line counts.`,
    });
  }
  if (unreadableFileCount > 0) {
    unknowns.push({
      question: 'What are the line counts of unreadable files?',
      reason: `${unreadableFileCount} file(s) could not be read; affected parts report unknown lines.`,
    });
  }

  unknowns.push({
    question: 'Do the recorded test files pass?',
    reason: 'Orrery only observes whether test files are present; Syzygy does not execute observed project code or test suites.',
  });

  const fileWord = allRegularFiles.length === 1 ? 'file' : 'files';
  const kindWord = isGit ? 'tracked' : 'folder';
  const incompleteReason = `${folderUnreadableDirs.length} directory or entry(ies) in the plain folder could not be read, so the part inventory is incomplete.`;
  const headlineText = listComplete
    ? `${entities.length} part(s) across ${allRegularFiles.length} ${kindWord} ${fileWord} (${productPartCount} product part(s)).`
    : `Part inventory is incomplete (${entities.length} part(s) across ${allRegularFiles.length} readable ${kindWord} ${fileWord}; ${folderUnreadableDirs.length} directory or entry(ies) could not be listed).`;

  const headline = containsSecret(headlineText)
    ? {
        text: 'Observed part summary withheld by SEC-5 secret screening.',
        label: 'unknown' as const,
        reason: 'A secret pattern was detected in summary text.',
      }
    : !listComplete
      ? {
          text: headlineText,
          label: 'unknown' as const,
          reason: incompleteReason,
          sources: [primarySourceId],
        }
      : {
          text: headlineText,
          label: 'observed' as const,
          sources: [primarySourceId],
        };

  const record: SurfaceRecord = {
    contract: SITE_CONTRACT_VERSION,
    surface: 'orrery',
    revision: capture.revision,
    captureId: capture.captureId,
    headline,
    sources,
    coverage: {
      shown: entities.length,
      total: listComplete ? entities.length : null,
      rule: isGit
        ? 'all tracked regular blobs partitioned into coarse parts at the pinned revision'
        : 'all regular files in the pinned folder partitioned into coarse parts',
      ...(leftOut.length > 0 ? { leftOut } : {}),
    },
    entities,
    links,
    disagreements: [],
    unknowns,
  };

  return { ok: true, record, mode: isGit ? 'git' : 'folder' };
}

/**
 * Record Orrery parts and internal `depends-on` links into `<out>/data/orrery.json`.
 * Uses Mode A (`map-snapshot/1.0`) when `options.snapshotFile` is passed, else Mode B
 * (deterministic Git-tree or plain-folder fallback).
 */
export async function recordOrrery(
  projectPath: string,
  outDir: string,
  options?: RecordOrreryOptions,
): Promise<RecordOrreryResult> {
  const loaded = loadValidatedSiteCapture(outDir, projectPath);
  if (!loaded.ok) return loaded;
  const { outReal, capture } = loaded;

  let rawRecord: SurfaceRecord;
  let mode: 'snapshot' | 'git' | 'folder';

  if (options?.snapshotFile !== undefined) {
    const snapRes = loadValidatedSnapshot(options.snapshotFile, capture);
    if (!snapRes.ok) return snapRes;
    rawRecord = recordFromSnapshot(capture, snapRes.snapshot);
    mode = 'snapshot';
  } else {
    const treeRes = await recordFromTree(capture);
    if (!treeRes.ok) return treeRes;
    rawRecord = treeRes.record;
    mode = treeRes.mode;
  }

  // Final defense-in-depth SEC-5 sweep before validation and atomic write.
  const { record } = screenSurfaceRecord(rawRecord);

  const validated = validateSurfaceRecord(record, 'orrery');
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 1,
      error: `generated orrery.json failed contract validation: ${validated.errors.join('; ')}`,
    };
  }

  const dataPath = path.join(outReal, 'data', 'orrery.json');
  writeSiteJsonAtomic(outReal, 'data/orrery.json', validated.value);
  return {
    ok: true,
    outDir: outReal,
    dataPath,
    record: validated.value,
    mode,
  };
}

function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
}

function partEligibleForGoal(partKind: string, goal: SurfaceEntity): boolean {
  if (!NON_GOAL_PART_KINDS.has(partKind)) return true;
  const targetRe = GOAL_TARGET_RE_BY_KIND[partKind];
  if (targetRe === undefined) return false;
  const statement = unwrapFact(goal.facts['statement']);
  const goalText = `${goal.id} ${goal.title} ${typeof statement === 'string' ? statement : ''}`;
  return targetRe.test(goalText);
}

/**
 * Link Orrery parts to active Polaris goals (`realizes`) idempotently from affirmative declared evidence only:
 * 1. Snapshot capability mappings (`declared-map` -> `observed`; `header-citation` -> `inferred`; `unmapped` ignored).
 * 2. Explicit in-part declarations (`observed`): goal source locator inside the part's own directory.
 * Preserves existing internal `depends-on` links and replaces any prior `realizes` links.
 */
export async function linkOrrery(
  projectPath: string,
  outDir: string,
  options?: LinkOrreryOptions,
): Promise<LinkOrreryResult> {
  const loaded = loadValidatedSiteCapture(outDir, projectPath);
  if (!loaded.ok) return loaded;
  const { outReal, capture } = loaded;

  let snapshot: ValidatedSnapshot | null = null;
  if (options?.snapshotFile !== undefined) {
    const snapRes = loadValidatedSnapshot(options.snapshotFile, capture);
    if (!snapRes.ok) return snapRes;
    snapshot = snapRes.snapshot;
  }

  const dataPath = path.join(outReal, 'data', 'orrery.json');
  const loadedOrrery = readValidatedSurfaceRecord(outReal, 'orrery', capture);
  if (loadedOrrery.status !== 'ok') {
    return { ok: false, exitCode: 2, error: loadedOrrery.reason };
  }
  const orrery = loadedOrrery.record;

  const partById = new Map<string, SurfaceEntity>(orrery.entities.map((e) => [e.id, e]));
  const preservedDependsOn = orrery.links.filter(
    (link) => link.relation === 'depends-on' && link.from !== link.to && partById.has(link.from) && partById.has(link.to),
  );

  const SNAPSHOT_ALIGNMENT_QUESTION = 'Does the snapshot match the pinned Git revision?';
  const recordedFromTree = orrery.sources.some((s) => s.id === 'git-tree' || s.id === 'folder-tree');
  const snapshotUnaligned =
    snapshot !== null &&
    capture.project.kind === 'git' &&
    capture.revision !== null &&
    !isSnapshotRevisionAligned(snapshot.snapshotRevision, capture.revision);
  const orreryUnaligned = !recordedFromTree && assessOrreryEvidence(orrery).kind === 'unaligned';
  const unalignedLinking = snapshotUnaligned || orreryUnaligned;
  const unalignedReason =
    capture.revision !== null
      ? `Snapshot did not establish alignment with pinned revision ${capture.revision.slice(0, 12)}.`
      : 'Snapshot did not establish alignment with the pinned Git revision.';

  const sources: SurfaceSource[] = recordedFromTree
    ? orrery.sources.filter((s) => s.id !== 'orrery-snapshot')
    : [...orrery.sources];
  const fallbackSources = sources
    .filter((s) => s.status === 'read' || s.status === 'partial')
    .map((s) => s.id);
  const sourcesForPart = (part: SurfaceEntity): readonly string[] => {
    if (part.sources !== undefined && part.sources.length > 0) return part.sources;
    return fallbackSources.length > 0 ? [fallbackSources[0]!] : [];
  };

  const goalsState = readSiblingSurface(outReal, 'polaris', capture);
  const goalsSurface = goalsState.record;
  const realizesLinks: SurfaceLink[] = [];
  const realizesKeySet = new Set<string>();
  let linkWithheldCount = 0;
  let usedSnapshotSource = false;

  if (goalsSurface !== null) {
    const activeGoals = goalsSurface.entities.filter(isActiveGoal);
    const goalSourceLocators = new Map<string, string>(goalsSurface.sources.map((s) => [s.id, s.locator]));

    const goalInfo = activeGoals.map((goal) => {
      const rawSlug = goal.id.startsWith('goal:') ? goal.id.slice('goal:'.length) : goal.id;
      const slug = normalizeSlug(rawSlug);
      const titleSlug = normalizeSlug(goal.title);
      const locators: string[] = [];
      for (const ref of goal.sources ?? []) {
        const base = ref.split('#')[0] ?? '';
        const loc = goalSourceLocators.get(base);
        if (loc !== undefined) {
          locators.push(normalizePosixPath(loc));
        }
      }
      return {
        goal,
        slug,
        titleSlug,
        locators,
      };
    });

    // Evidence 1a: Snapshot capability mappings when --snapshot is passed.
    if (snapshot !== null) {
      const capById = new Map(snapshot.capabilities.map((cap) => [cap.id, cap]));
      const goalsByCapId = new Map<string, SurfaceEntity[]>();
      const allCapIds = new Set<string>(snapshot.capabilities.map((c) => c.id));
      for (const file of snapshot.files) {
        if (file.mappingSource === 'unmapped') continue;
        for (const cid of file.capabilityIds) allCapIds.add(cid);
      }

      for (const capId of allCapIds) {
        const cap = capById.get(capId);
        const capSlug = normalizeSlug(capId);
        const capNameSlug = cap !== undefined ? normalizeSlug(cap.name) : '';
        const capDeclaredBy = cap?.declaredBy !== undefined ? normalizePosixPath(cap.declaredBy) : null;
        const matched: SurfaceEntity[] = [];
        for (const info of goalInfo) {
          const slugMatch = capSlug.length > 0 && (info.slug === capSlug || info.titleSlug === capSlug);
          const nameMatch = capNameSlug.length > 0 && (info.titleSlug === capNameSlug || info.slug === capNameSlug);
          const locatorMatch = capDeclaredBy !== null && info.locators.some((loc) => loc === capDeclaredBy);
          if (slugMatch || nameMatch || locatorMatch) {
            matched.push(info.goal);
          }
        }
        if (matched.length > 0) {
          goalsByCapId.set(capId, matched);
        }
      }

      // Aggregate per (partId, capId): ignore `unmapped`; `declared-map` beats `header-citation`.
      const partCapMapping = new Map<
        string,
        { readonly partId: string; readonly capId: string; declaredMap: boolean; mappingSource: string; sampleFile: string }
      >();

      for (let i = 0; i < snapshot.files.length; i += 1) {
        const file = snapshot.files[i]!;
        if (file.mappingSource === 'unmapped' || file.capabilityIds.length === 0) continue;
        const partId = formatScreenedPartIdentity(partitionPathToPartKey(file.path, file.resourceKind === 'vault')).id;
        if (!partById.has(partId)) continue;
        for (const capId of file.capabilityIds) {
          const key = `${partId}\0${capId}`;
          const existing = partCapMapping.get(key);
          const isDeclared = file.mappingSource === 'declared-map';
          if (existing === undefined) {
            partCapMapping.set(key, {
              partId,
              capId,
              declaredMap: isDeclared,
              mappingSource: file.mappingSource,
              sampleFile: file.path,
            });
          } else if (isDeclared && !existing.declaredMap) {
            existing.declaredMap = true;
            existing.mappingSource = 'declared-map';
            existing.sampleFile = file.path;
          }
        }
      }

      for (const mapping of partCapMapping.values()) {
        const part = partById.get(mapping.partId);
        if (part === undefined) continue;
        const partKind = String(unwrapFact(part.facts['kind']) ?? 'other');
        const matchedGoals = goalsByCapId.get(mapping.capId) ?? [];
        for (const goal of matchedGoals) {
          if (!partEligibleForGoal(partKind, goal)) continue;
          const pairKey = `${part.id}\0${goal.id}`;
          if (realizesKeySet.has(pairKey)) continue;
          if (unalignedLinking) {
            realizesKeySet.add(pairKey);
            usedSnapshotSource = true;
            realizesLinks.push({
              from: part.id,
              relation: 'realizes',
              to: goal.id,
              label: 'unknown',
              reason: unalignedReason,
              sources: ['orrery-snapshot'],
            });
          } else if (mapping.declaredMap) {
            realizesKeySet.add(pairKey);
            usedSnapshotSource = true;
            realizesLinks.push({
              from: part.id,
              relation: 'realizes',
              to: goal.id,
              label: 'observed',
              sources: ['orrery-snapshot'],
            });
          } else {
            const why = `Snapshot maps ${part.id} (${mapping.sampleFile}) to capability "${mapping.capId}" via ${mapping.mappingSource}, corresponding to goal "${goal.title}".`;
            if (containsSecret(why)) {
              linkWithheldCount += 1;
              continue;
            }
            realizesKeySet.add(pairKey);
            usedSnapshotSource = true;
            realizesLinks.push({
              from: part.id,
              relation: 'realizes',
              to: goal.id,
              label: 'inferred',
              sources: ['orrery-snapshot'],
              why,
            });
          }
        }
      }
    }

    // Evidence 1b (recorded snapshot capability mappings when --snapshot was not re-passed)
    // and Evidence 2 (explicit in-part declaration: goal source locator inside part directory
    // or declared spec/goal explicitly naming the part's path).
    for (const part of orrery.entities) {
      const partKind = String(unwrapFact(part.facts['kind']) ?? 'other');
      const partSources = sourcesForPart(part);
      if (partSources.length === 0) continue;

      const partRelPath = decodePartRelPath(part.id);
      const isWithheldPart = part.id.startsWith('part:withheld-');

      // Evidence 1b: Consume recorded facts.snapshotCapabilities + facts.snapshotCapabilitySources.
      if (snapshot === null) {
        const recordedCaps = unwrapFact(part.facts['snapshotCapabilities']);
        const recordedCapSourcesRaw = unwrapFact(part.facts['snapshotCapabilitySources']);
        const recordedCapSources = isRecord(recordedCapSourcesRaw) ? recordedCapSourcesRaw : null;
        if (Array.isArray(recordedCaps)) {
          for (const rawCap of recordedCaps) {
            if (typeof rawCap !== 'string' || rawCap.trim().length === 0) continue;
            const capId = rawCap.trim();
            const mapSrc =
              recordedCapSources !== null && typeof recordedCapSources[capId] === 'string'
                ? recordedCapSources[capId]
                : 'header-citation';
            if (mapSrc === 'unmapped') continue;
            const capSlug = normalizeSlug(capId);
            if (capSlug.length === 0) continue;
            for (const info of goalInfo) {
              if (!partEligibleForGoal(partKind, info.goal)) continue;
              if (info.slug !== capSlug && info.titleSlug !== capSlug) continue;
              const pairKey = `${part.id}\0${info.goal.id}`;
              if (realizesKeySet.has(pairKey)) continue;
              if (unalignedLinking) {
                realizesKeySet.add(pairKey);
                realizesLinks.push({
                  from: part.id,
                  relation: 'realizes',
                  to: info.goal.id,
                  label: 'unknown',
                  reason: unalignedReason,
                  sources: partSources,
                });
              } else if (mapSrc === 'declared-map') {
                realizesKeySet.add(pairKey);
                realizesLinks.push({
                  from: part.id,
                  relation: 'realizes',
                  to: info.goal.id,
                  label: 'observed',
                  sources: partSources,
                });
              } else {
                const why = `Part ${part.id} recorded snapshot capability "${capId}" via ${mapSrc}, corresponding to active goal "${info.goal.title}".`;
                if (containsSecret(why)) {
                  linkWithheldCount += 1;
                  continue;
                }
                realizesKeySet.add(pairKey);
                realizesLinks.push({
                  from: part.id,
                  relation: 'realizes',
                  to: info.goal.id,
                  label: 'inferred',
                  sources: partSources,
                  why,
                });
              }
            }
          }
        }
      }

      // Evidence 2: Explicit in-part declaration (`observed`, or `unknown` when unaligned) strictly from
      // goal source locators living inside the part's own directory (never free-text prose path mentions or equal-slug alone).
      if (!isWithheldPart && partRelPath !== '.') {
        for (const info of goalInfo) {
          if (!partEligibleForGoal(partKind, info.goal)) continue;
          const pairKey = `${part.id}\0${info.goal.id}`;
          if (realizesKeySet.has(pairKey)) continue;

          const locatorInPart = info.locators.some(
            (loc) => loc === partRelPath || loc.startsWith(`${partRelPath}/`),
          );

          if (locatorInPart) {
            realizesKeySet.add(pairKey);
            realizesLinks.push(
              unalignedLinking
                ? {
                    from: part.id,
                    relation: 'realizes',
                    to: info.goal.id,
                    label: 'unknown',
                    reason: unalignedReason,
                    sources: partSources,
                  }
                : {
                    from: part.id,
                    relation: 'realizes',
                    to: info.goal.id,
                    label: 'observed',
                    sources: partSources,
                  },
            );
          }
        }
      }
    }
  }

  if (snapshot !== null && (usedSnapshotSource || snapshotUnaligned)) {
    const existingIdx = sources.findIndex((s) => s.id === 'orrery-snapshot');
    const snapshotSha = capture.project.kind === 'folder' ? { sha256: snapshot.sha256 } : {};
    const snapSource: SurfaceSource = snapshotUnaligned
      ? {
          id: 'orrery-snapshot',
          locator: snapshot.filePath,
          status: 'partial',
          reason: unalignedReason,
          ...snapshotSha,
        }
      : {
          id: 'orrery-snapshot',
          locator: snapshot.filePath,
          status: 'read',
          ...snapshotSha,
        };
    if (existingIdx < 0) {
      sources.push(snapSource);
    } else if (snapshotUnaligned) {
      sources[existingIdx] = snapSource;
    }
  }

  const allLinks = [...preservedDependsOn, ...realizesLinks];
  allLinks.sort(compareLinks);

  const unknowns = recordedFromTree
    ? orrery.unknowns.filter((u) => u.question !== SNAPSHOT_ALIGNMENT_QUESTION)
    : [...orrery.unknowns];
  if (snapshotUnaligned && !unknowns.some((u) => u.question === SNAPSHOT_ALIGNMENT_QUESTION)) {
    unknowns.push({
      question: SNAPSHOT_ALIGNMENT_QUESTION,
      reason: unalignedReason,
    });
  }
  if (linkWithheldCount > 0) {
    if (!sources.some((s) => s.id === 'sec5-screening')) {
      sources.push({
        id: 'sec5-screening',
        locator: 'SEC-5 secret screening',
        status: 'withheld',
        reason: `Withheld ${linkWithheldCount} inferred realizes rationale(s) matching SEC-5 secret detectors.`,
      });
    }
    const alreadyDisclosed = unknowns.some(
      (u) => u.question === 'Which realizes link rationales were withheld during linking?',
    );
    if (!alreadyDisclosed) {
      unknowns.push({
        question: 'Which realizes link rationales were withheld during linking?',
        reason: `${linkWithheldCount} inferred realizes link rationale(s) matched SEC-5 secret detectors and were withheld without emitting secret values.`,
      });
    }
  }

  const rawUpdated: SurfaceRecord = {
    ...orrery,
    captureId: capture.captureId,
    sources,
    links: allLinks,
    unknowns,
  };

  // Final defense-in-depth SEC-5 sweep before validation and atomic write.
  const { record: updated } = screenSurfaceRecord(rawUpdated);

  const validated = validateSurfaceRecord(updated, 'orrery');
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 1,
      error: `linked orrery.json failed contract validation: ${validated.errors.join('; ')}`,
    };
  }

  writeSiteJsonAtomic(outReal, 'data/orrery.json', validated.value);
  return {
    ok: true,
    outDir: outReal,
    dataPath,
    record: validated.value,
    linkedRealizes: realizesLinks.length,
    preservedDependsOn: preservedDependsOn.length,
  };
}
