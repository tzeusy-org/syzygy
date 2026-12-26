// `syzygy site orrery record` & `syzygy site orrery link`:
// Deterministic Orrery extractor (Mode A: `map-snapshot/1.0` consumer; Mode B: built-in
// Git-tree / plain-folder fallback) and cross-surface linker (`realizes` -> active Polaris goals).
// Enforces async child processes only, zero working-tree code reads in Git mode,
// exact partition of tracked files (`sum(files) === trackedTotal`), and fail-closed SEC-5 screening.
import * as path from 'node:path';
import { decodeUtf8, isRecord } from '@syzygy/support';
import { PWB_SECRET_POLICY, compileDetectors, detectSecrets } from '@syzygy/three-surface-poc-core';
import { resolvePathIntent } from '../path-intent.js';
import {
  SITE_CONTRACT_VERSION,
  encodeContractSegment,
  hasReadSource,
  isActiveGoal,
  readBoundedJsonFile,
  unwrapFact,
  validateCaptureRecord,
  validateSurfaceRecord,
  writeJsonAtomic,
  type CaptureRecord,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
  type SurfaceSource,
} from './contract.js';
import {
  isCredentialPath,
  listFolderFiles,
  listTrackedFiles,
  readGitBlobsBatch,
  readProjectFile,
  runGit,
} from './project-read.js';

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

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'each', 'every',
  'for', 'from', 'get', 'has', 'have', 'in', 'into', 'is', 'it', 'its', 'make', 'may',
  'more', 'must', 'new', 'no', 'not', 'of', 'on', 'only', 'or', 'out', 'over', 'run',
  'set', 'shall', 'should', 'that', 'the', 'their', 'this', 'to', 'under', 'use', 'via',
  'we', 'when', 'will', 'with', 'without', 'all', 'any', 'app', 'apps', 'package',
  'packages', 'service', 'services', 'module', 'modules', 'library', 'lib', 'libs',
  'crate', 'crates', 'code', 'file', 'files', 'tracked', 'containing', 'part', 'parts',
  'project', 'system', 'goal', 'goals', 'directory', 'folder', 'root', 'typescript',
  'javascript', 'python', 'rust', 'source', 'src', 'core',
]);

const GOAL_TARGET_RE_BY_KIND: Readonly<Record<string, RegExp>> = {
  docs: /\b(?:doc|docs|documentation|readme|guide|manual)\b/iu,
  tests: /\b(?:test|tests|testing|verification|conformance|harness|benchmark|qa)\b/iu,
  config: /\b(?:config|configuration|manifest|settings|governance|policy|ci|pipeline)\b/iu,
  examples: /\b(?:example|examples|sample|samples|demo|demos|walkthrough|tutorial)\b/iu,
  assets: /\b(?:asset|assets|icon|image|media|style|theme|static)\b/iu,
};

const WITHHELD_ROLE_PLACEHOLDER = 'Role withheld by SEC-5 secret screening.';
const SNAPSHOT_REV_HEX_RE = /^[0-9a-f]{7,64}$/iu;

const FROM_IMPORT_RE =
  /\b(?:import|export)\s+(?:type\s+)?[^;'"`\n]*(?:\n[^;'"`\n]*){0,30}?\s+from\s+['"](\.\.?\/[^'"\n]+)['"]/gu;
const SIDE_EFFECT_IMPORT_RE = /\bimport\s+['"](\.\.?\/[^'"\n]+)['"]/gu;
const REQUIRE_IMPORT_RE = /\brequire\s*\(\s*['"](\.\.?\/[^'"\n]+)['"]\s*\)/gu;
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*['"](\.\.?\/[^'"\n]+)['"]\s*\)/gu;
const PY_REL_IMPORT_RE = /^\s*from\s+(\.{1,4}[A-Za-z0-9_.]*)\s+import\b/gmu;

let compiledSecretDetectors: ReturnType<typeof compileDetectors> | undefined;

/** Fail-closed SEC-5 detector check over extracted text (roles, descriptions, link rationales). */
function containsSecret(text: string): boolean {
  try {
    compiledSecretDetectors ??= compileDetectors(PWB_SECRET_POLICY);
    return detectSecrets(compiledSecretDetectors, text) !== undefined;
  } catch {
    return true;
  }
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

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

function loadValidatedCapture(
  projectPath: string,
  outDir: string,
): { readonly ok: true; readonly outReal: string; readonly capture: CaptureRecord } | { readonly ok: false; readonly exitCode: 1 | 2; readonly error: string } {
  const outIntent = resolvePathIntent(path.resolve(outDir));
  if (!outIntent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      error: `output directory cannot be resolved (${outIntent.reason}): ${outIntent.detail}`,
    };
  }
  const outReal = outIntent.realPath;
  const captureRaw = readBoundedJsonFile(path.join(outReal, 'data', 'capture.json'));
  if (!captureRaw.ok) {
    return { ok: false, exitCode: 2, error: captureRaw.error };
  }
  const validated = validateCaptureRecord(captureRaw.data);
  if (!validated.ok) {
    return { ok: false, exitCode: 2, error: `capture.json invalid: ${validated.errors.join('; ')}` };
  }
  const capture = validated.value;
  const projectIntent = resolvePathIntent(path.resolve(projectPath));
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
  if (projectIntent.realPath !== captureProjIntent.realPath) {
    return {
      ok: false,
      exitCode: 2,
      error: `project path ${projectIntent.realPath} does not match capture.project.path ${captureProjIntent.realPath}`,
    };
  }
  return { ok: true, outReal, capture };
}

function loadValidatedSnapshot(
  snapshotFile: string,
  capture: CaptureRecord,
): { readonly ok: true; readonly snapshot: ValidatedSnapshot } | { readonly ok: false; readonly exitCode: 2; readonly error: string } {
  if (isCredentialPath(snapshotFile)) {
    return {
      ok: false,
      exitCode: 2,
      error: `Snapshot path ${snapshotFile} is withheld without opening under site-contract secret rules.`,
    };
  }
  const intent = resolvePathIntent(path.resolve(snapshotFile));
  if (!intent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      error: `Snapshot path cannot be resolved (${intent.reason}): ${intent.detail}`,
    };
  }
  if (isCredentialPath(intent.realPath)) {
    return {
      ok: false,
      exitCode: 2,
      error: `Snapshot target path is withheld without opening under site-contract secret rules.`,
    };
  }
  const raw = readBoundedJsonFile(intent.realPath, MAX_SNAPSHOT_BYTES);
  if (!raw.ok) {
    return { ok: false, exitCode: 2, error: raw.error };
  }
  const data = raw.data;
  if (!isRecord(data)) {
    return { ok: false, exitCode: 2, error: 'Snapshot file must contain a JSON object.' };
  }
  if (data['schemaVersion'] !== 'map-snapshot/1.0') {
    return {
      ok: false,
      exitCode: 2,
      error: `Unsupported snapshot schemaVersion ${JSON.stringify(data['schemaVersion'])} (expected "map-snapshot/1.0").`,
    };
  }
  if (!Array.isArray(data['files'])) {
    return { ok: false, exitCode: 2, error: 'Snapshot file is missing a "files" array.' };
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
  if (capture.revision !== null && snapshotRevision !== null) {
    if (!SNAPSHOT_REV_HEX_RE.test(snapshotRevision)) {
      return {
        ok: false,
        exitCode: 2,
        error: `Invalid snapshot revision ${JSON.stringify(snapshotRevision)} (must be a 7-64 character hex commit SHA or prefix).`,
      };
    }
    const capNorm = capture.revision.toLowerCase();
    const snapNorm = snapshotRevision.toLowerCase();
    const aligned = capNorm.startsWith(snapNorm) || snapNorm.startsWith(capNorm);
    if (!aligned) {
      return {
        ok: false,
        exitCode: 2,
        error: `Snapshot revision ${JSON.stringify(snapshotRevision)} does not match pinned capture revision ${JSON.stringify(capture.revision)}.`,
      };
    }
  }

  const files: ValidatedSnapshotFile[] = [];
  for (let i = 0; i < data['files'].length; i += 1) {
    const item = data['files'][i];
    if (!isRecord(item)) continue;
    const rawPath = item['path'];
    if (typeof rawPath !== 'string') {
      return {
        ok: false,
        exitCode: 2,
        error: `Snapshot files[${i}].path must be a non-empty relative path string.`,
      };
    }
    const cleanPath = validateSnapshotRelativePath(rawPath.trim());
    if (cleanPath === null) {
      return {
        ok: false,
        exitCode: 2,
        error: `Invalid snapshot file path ${JSON.stringify(rawPath)}: must be a relative path without leading "/" or ".." segments.`,
      };
    }
    const id = asNonEmptyString(item['id']) ?? cleanPath;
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
  const anchorMs = Date.parse(anchorIso);
  if (Number.isNaN(anchorMs)) return 'unknown';
  const dateMs = anchorMs - Math.round(daysAgo) * 86_400_000;
  return new Date(dateMs).toISOString().slice(0, 10);
}

function isoDateFromTimestamp(timestamp: string): string | null {
  const trimmed = timestamp.trim();
  if (trimmed.length === 0) return null;
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  const prefix = /^(\d{4}-\d{2}-\d{2})/u.exec(trimmed);
  return prefix !== null ? prefix[1]! : null;
}

function extractFirstReadmeSentence(markdown: string): string | undefined {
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
  const joined = para
    .join(' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
    .replace(/`([^`]+)`/gu, '$1')
    .replace(/\*\*([^*]+)\*\*/gu, '$1')
    .replace(/\*([^*]+)\*/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(joined)) return undefined;
  const sentenceMatch = /^(.+?[.!?])(?:\s|$)/u.exec(joined);
  const sentence = sentenceMatch !== null ? sentenceMatch[1]! : joined;
  if (sentence.length <= 220) return sentence;
  return `${sentence.slice(0, 217).trimEnd()}...`;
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

/** Linear O(N) comment stripper for JS/TS preserving string literals and newlines. */
function stripJsComments(source: string): string {
  const chars: string[] = [];
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i]!;
    if (ch === "'" || ch === '"') {
      const quote = ch;
      chars.push(ch);
      i += 1;
      while (i < len) {
        const cur = source[i]!;
        chars.push(cur);
        i += 1;
        if (cur === '\\' && i < len) {
          chars.push(source[i]!);
          i += 1;
          continue;
        }
        if (cur === quote || cur === '\n') break;
      }
      continue;
    }
    if (ch === '`') {
      chars.push(ch);
      i += 1;
      while (i < len) {
        const cur = source[i]!;
        chars.push(cur);
        i += 1;
        if (cur === '\\' && i < len) {
          chars.push(source[i]!);
          i += 1;
          continue;
        }
        if (cur === '`') break;
      }
      continue;
    }
    if (ch === '/' && i + 1 < len && source[i + 1] === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') {
        i += 1;
      }
      chars.push(' ');
      continue;
    }
    if (ch === '/' && i + 1 < len && source[i + 1] === '*') {
      i += 2;
      chars.push(' ');
      while (i < len) {
        if (source[i] === '*' && i + 1 < len && source[i + 1] === '/') {
          i += 2;
          break;
        }
        if (source[i] === '\n') chars.push('\n');
        i += 1;
      }
      continue;
    }
    chars.push(ch);
    i += 1;
  }
  return chars.join('');
}

function extractStaticRelativeImports(relPath: string, content: string): readonly string[] {
  const ext = path.posix.extname(relPath).toLowerCase();
  const out: string[] = [];
  if (JS_TS_EXTENSIONS.has(ext)) {
    const stripped = stripJsComments(content);
    for (const pattern of [FROM_IMPORT_RE, SIDE_EFFECT_IMPORT_RE, REQUIRE_IMPORT_RE, DYNAMIC_IMPORT_RE] as const) {
      for (const match of stripped.matchAll(pattern)) {
        const spec = match[1];
        if (spec !== undefined) out.push(spec);
      }
    }
  } else if (ext === '.py') {
    for (const match of content.matchAll(PY_REL_IMPORT_RE)) {
      const spec = match[1];
      if (spec !== undefined) out.push(`py:${spec}`);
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
  const sources: SurfaceSource[] = [
    {
      id: 'orrery-snapshot',
      locator: snapshot.filePath,
      status: 'read',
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
    readonly capabilities: Set<string>;
  }

  const parts = new Map<string, SnapPartAcc>();
  const filePathToPartId = new Map<string, string>();
  const fileIdToPartId = new Map<string, string>();

  const ensurePart = (partKey: string): SnapPartAcc => {
    const partId = formatPartId(partKey);
    let acc = parts.get(partId);
    if (acc === undefined) {
      acc = {
        partKey,
        partId,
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
        capabilities: new Set(),
      };
      parts.set(partId, acc);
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

    for (const capId of file.capabilityIds) {
      acc.capabilities.add(capId);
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

    const safeCaps = [...acc.capabilities].sort().filter((cap) => !containsSecret(cap));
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
    }

    entities.push({
      id: acc.partId,
      title: acc.partKey === '.' ? 'Project root' : acc.partKey,
      label: 'observed',
      sources: ['orrery-snapshot'],
      facts,
    });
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
      links.push({
        from: fromPartId,
        relation: 'depends-on',
        to: toPartId,
        label: 'observed',
        sources: ['orrery-snapshot'],
      });
    }
  }
  links.sort((a, b) => (a.from !== b.from ? (a.from < b.from ? -1 : 1) : a.to < b.to ? -1 : a.to > b.to ? 1 : 0));

  if (withheldRoleParts.length > 0) {
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 secret screening',
      status: 'withheld',
      reason: `Withheld role descriptions for ${withheldRoleParts.length} part(s) matching SEC-5 secret detectors.`,
    });
    unknowns.push({
      question: 'Which part role descriptions were withheld?',
      reason: `${withheldRoleParts.length} part role description(s) matched SEC-5 secret detectors and were withheld.`,
    });
  }

  if (unknownLinePartCount > 0) {
    unknowns.push({
      question: 'What are the exact line counts for parts marked unknown?',
      reason: `${unknownLinePartCount} part(s) contained snapshot entries with null line counts (such as collapsed vault parcels or unmeasured files); null is never treated as zero.`,
    });
  }

  if (capture.project.kind === 'git' && capture.revision !== null && snapshot.snapshotRevision === null) {
    unknowns.push({
      question: 'Does the snapshot match the pinned Git revision?',
      reason: 'Snapshot evaluation omitted snapshotRevision, so revision alignment against the pinned Git commit could not be verified.',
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
    : {
        text: headlineText,
        label: 'observed' as const,
        sources: ['orrery-snapshot'],
      };

  return {
    contract: SITE_CONTRACT_VERSION,
    surface: 'orrery',
    revision: capture.revision,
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
    return { ok: false, reason: res.stderr || `git log exited with code ${String(res.code)}` };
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
      const partId = formatPartId(partitionPathToPartKey(cleaned, false));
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
  readonly files: string[];
  lineSum: number;
  textFileCount: number;
  binaryFileCount: number;
  hasUncountedText: boolean;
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
  const ensurePart = (partKey: string): TreePartAcc => {
    const partId = formatPartId(partKey);
    let acc = parts.get(partId);
    if (acc === undefined) {
      acc = {
        partKey,
        partId,
        files: [],
        lineSum: 0,
        textFileCount: 0,
        binaryFileCount: 0,
        hasUncountedText: false,
        hasCodeFiles: false,
        hasTestFiles: false,
        hasManifest: false,
        allDocs: true,
        allTests: true,
        allConfig: true,
        langCounts: new Map(),
        manifestSourceIds: new Set(),
      };
      parts.set(partId, acc);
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
    const id = `manifest:${encodeContractSegment(relPath)}`;
    if (!manifestSourceIdsSeen.has(id)) {
      manifestSourceIdsSeen.add(id);
      sources.push({
        id,
        locator: relPath,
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
        acc.readmeDescription = sentence;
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
    const lines: number | 'unknown' = acc.hasUncountedText || onlyBinary ? 'unknown' : acc.lineSum;
    const tests: boolean | 'unknown' = acc.hasTestFiles
      ? true
      : acc.hasCodeFiles
        ? false
        : 'unknown';
    const lastChanged = isGit ? (lastChangedByPart.get(acc.partId) ?? 'unknown') : 'unknown';

    const rawRole =
      acc.packageJsonDescription ??
      acc.cargoDescription ??
      acc.pyprojectDescription ??
      acc.readmeDescription ??
      buildStructuralRole({
        partKey: acc.partKey,
        kind,
        fileCount: acc.files.length,
        langCounts: acc.langCounts,
      });
    const role = screenRole(rawRole, acc.partId, withheldRoleParts);

    const entitySources: string[] = [primarySourceId];
    for (const ms of [...acc.manifestSourceIds].sort()) {
      entitySources.push(ms);
    }

    entities.push({
      id: acc.partId,
      title: acc.partKey === '.' ? 'Project root' : acc.partKey,
      label: 'observed',
      sources: entitySources,
      facts: {
        kind,
        role,
        files: acc.files.length,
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
      const targetPartId = formatPartId(partitionPathToPartKey(`${resolvedDir}/Cargo.toml`, false));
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

  if (withheldRoleParts.length > 0) {
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 secret screening',
      status: 'withheld',
      reason: `Withheld role descriptions for ${withheldRoleParts.length} part(s) matching SEC-5 secret detectors.`,
    });
    unknowns.push({
      question: 'Which part role descriptions were withheld?',
      reason: `${withheldRoleParts.length} part role description(s) matched SEC-5 secret detectors and were withheld.`,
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
  const headlineText = listComplete
    ? `${entities.length} part(s) across ${allRegularFiles.length} ${kindWord} ${fileWord} (${productPartCount} product part(s)).`
    : `${entities.length} part(s) across ${allRegularFiles.length} readable ${kindWord} ${fileWord}; ${folderUnreadableDirs.length} directory or entry(ies) could not be listed.`;

  const headline = containsSecret(headlineText)
    ? {
        text: 'Observed part summary withheld by SEC-5 secret screening.',
        label: 'unknown' as const,
        reason: 'A secret pattern was detected in summary text.',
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
  const loaded = loadValidatedCapture(projectPath, outDir);
  if (!loaded.ok) return loaded;
  const { outReal, capture } = loaded;

  let record: SurfaceRecord;
  let mode: 'snapshot' | 'git' | 'folder';

  if (options?.snapshotFile !== undefined) {
    const snapRes = loadValidatedSnapshot(options.snapshotFile, capture);
    if (!snapRes.ok) return snapRes;
    record = recordFromSnapshot(capture, snapRes.snapshot);
    mode = 'snapshot';
  } else {
    const treeRes = await recordFromTree(capture);
    if (!treeRes.ok) return treeRes;
    record = treeRes.record;
    mode = treeRes.mode;
  }

  const validated = validateSurfaceRecord(record, 'orrery');
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 1,
      error: `generated orrery.json failed contract validation: ${validated.errors.join('; ')}`,
    };
  }

  const dataPath = path.join(outReal, 'data', 'orrery.json');
  writeJsonAtomic(dataPath, validated.value);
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

function stemToken(token: string): string {
  if (token.length >= 5 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length >= 5 && token.endsWith('es') && !token.endsWith('ses') && !token.endsWith('zes')) {
    return token.slice(0, -2);
  }
  if (token.length >= 5 && token.endsWith('s') && !token.endsWith('ss') && !token.endsWith('us') && !token.endsWith('is')) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenizeDistinctive(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/u)) {
    if (raw.length < 3 || /^\d+$/u.test(raw)) continue;
    const stemmed = stemToken(raw);
    if (STOP_WORDS.has(raw) || STOP_WORDS.has(stemmed)) continue;
    tokens.add(stemmed);
  }
  return tokens;
}

function partEligibleForGoal(partKind: string, goal: SurfaceEntity): boolean {
  if (!NON_GOAL_PART_KINDS.has(partKind)) return true;
  const targetRe = GOAL_TARGET_RE_BY_KIND[partKind];
  if (targetRe === undefined) return false;
  const statement = unwrapFact(goal.facts['statement']);
  const goalText = `${goal.id} ${goal.title} ${typeof statement === 'string' ? statement : ''}`;
  return targetRe.test(goalText);
}

function extractUnitSlug(partRelPath: string): string | null {
  if (partRelPath === '.') return null;
  const segs = partRelPath.split('/').filter((s) => s.length > 0);
  if (segs.length >= 2 && UNIT_CONTAINERS.has(segs[0]!.toLowerCase())) {
    return normalizeSlug(segs[1]!);
  }
  if (segs.length === 1 && !UNIT_CONTAINERS.has(segs[0]!.toLowerCase())) {
    return normalizeSlug(segs[0]!);
  }
  return null;
}

function readOptionalGoalsSurface(
  outReal: string,
  expectedRevision: string | null,
): SurfaceRecord | null {
  const raw = readBoundedJsonFile(path.join(outReal, 'data', 'polaris.json'));
  if (!raw.ok) return null;
  const validated = validateSurfaceRecord(raw.data, 'polaris');
  if (!validated.ok) return null;
  if (validated.value.revision !== expectedRevision) return null;
  return hasReadSource(validated.value) ? validated.value : null;
}

/**
 * Link Orrery parts to active Polaris goals (`realizes`) idempotently.
 * Preserves existing internal `depends-on` links and replaces any prior `realizes` links.
 */
export async function linkOrrery(
  projectPath: string,
  outDir: string,
  options?: LinkOrreryOptions,
): Promise<LinkOrreryResult> {
  const loaded = loadValidatedCapture(projectPath, outDir);
  if (!loaded.ok) return loaded;
  const { outReal, capture } = loaded;

  let snapshot: ValidatedSnapshot | null = null;
  if (options?.snapshotFile !== undefined) {
    const snapRes = loadValidatedSnapshot(options.snapshotFile, capture);
    if (!snapRes.ok) return snapRes;
    snapshot = snapRes.snapshot;
  }

  const dataPath = path.join(outReal, 'data', 'orrery.json');
  const orreryRaw = readBoundedJsonFile(dataPath);
  if (!orreryRaw.ok) return { ok: false, exitCode: 2, error: orreryRaw.error };
  const orreryValidated = validateSurfaceRecord(orreryRaw.data, 'orrery');
  if (!orreryValidated.ok) {
    return { ok: false, exitCode: 2, error: `orrery.json invalid: ${orreryValidated.errors.join('; ')}` };
  }
  const orrery = orreryValidated.value;
  if (orrery.revision !== capture.revision) {
    return {
      ok: false,
      exitCode: 2,
      error: `orrery.json revision ${JSON.stringify(orrery.revision)} does not match capture.revision ${JSON.stringify(capture.revision)}`,
    };
  }

  const partById = new Map<string, SurfaceEntity>(orrery.entities.map((e) => [e.id, e]));
  const preservedDependsOn = orrery.links.filter(
    (link) => link.relation === 'depends-on' && link.from !== link.to && partById.has(link.from) && partById.has(link.to),
  );

  const sources: SurfaceSource[] = [...orrery.sources];
  const fallbackSources = sources
    .filter((s) => s.status === 'read' || s.status === 'partial')
    .map((s) => s.id);
  const sourcesForPart = (part: SurfaceEntity): readonly string[] => {
    if (part.sources !== undefined && part.sources.length > 0) return part.sources;
    return fallbackSources.length > 0 ? [fallbackSources[0]!] : [];
  };

  const goalsSurface = readOptionalGoalsSurface(outReal, capture.revision);
  const realizesLinks: SurfaceLink[] = [];
  const realizesKeySet = new Set<string>();
  let linkWithheldCount = 0;

  if (goalsSurface !== null) {
    const activeGoals = goalsSurface.entities.filter(isActiveGoal);
    const goalSourceLocators = new Map<string, string>(goalsSurface.sources.map((s) => [s.id, s.locator]));

    // Build lookup helpers per active goal.
    const goalInfo = activeGoals.map((goal) => {
      const rawSlug = goal.id.startsWith('goal:') ? goal.id.slice('goal:'.length) : goal.id;
      const slug = normalizeSlug(rawSlug);
      const titleSlug = normalizeSlug(goal.title);
      const locators: string[] = [];
      for (const ref of goal.sources ?? []) {
        const base = ref.split('#')[0] ?? '';
        const loc = goalSourceLocators.get(base);
        if (loc !== undefined) locators.push(normalizePosixPath(loc));
      }
      const tokens = tokenizeDistinctive(`${goal.title} ${rawSlug}`);
      return { goal, slug, titleSlug, locators, tokens };
    });

    // Priority 1: Snapshot capability mappings when --snapshot is passed.
    if (snapshot !== null) {
      const capById = new Map(snapshot.capabilities.map((cap) => [cap.id, cap]));
      // Map each snapshot capability ID to matching active goals.
      const goalsByCapId = new Map<string, SurfaceEntity[]>();
      const allCapIds = new Set<string>(snapshot.capabilities.map((c) => c.id));
      for (const file of snapshot.files) {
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

      // Aggregate per (partId, capId): declared-map beats header-citation.
      const partCapMapping = new Map<
        string,
        { readonly partId: string; readonly capId: string; declaredMap: boolean; mappingSource: string; sampleFile: string }
      >();

      for (let i = 0; i < snapshot.files.length; i += 1) {
        const file = snapshot.files[i]!;
        if (file.capabilityIds.length === 0) continue;
        const partId = formatPartId(partitionPathToPartKey(file.path, file.resourceKind === 'vault'));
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

      let usedSnapshotSource = false;
      for (const mapping of partCapMapping.values()) {
        const part = partById.get(mapping.partId);
        if (part === undefined) continue;
        const partKind = String(unwrapFact(part.facts['kind']) ?? 'other');
        const matchedGoals = goalsByCapId.get(mapping.capId) ?? [];
        for (const goal of matchedGoals) {
          if (!partEligibleForGoal(partKind, goal)) continue;
          const pairKey = `${part.id}\0${goal.id}`;
          if (realizesKeySet.has(pairKey)) continue;
          if (mapping.declaredMap) {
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

      if (usedSnapshotSource && !sources.some((s) => s.id === 'orrery-snapshot')) {
        sources.push({
          id: 'orrery-snapshot',
          locator: snapshot.filePath,
          status: 'read',
        });
      }
    }

    // Priority 2 & 3: Exact declared capability slug / directory-locator match (observed),
    // then distinctive multi-token overlap for product parts (inferred).
    for (const part of orrery.entities) {
      const partKind = String(unwrapFact(part.facts['kind']) ?? 'other');
      const partSources = sourcesForPart(part);
      if (partSources.length === 0) continue;

      const partRelPath = decodePartRelPath(part.id);
      const unitSlug = extractUnitSlug(partRelPath);
      const roleVal = unwrapFact(part.facts['role']);
      const partRole =
        typeof roleVal === 'string' && roleVal !== 'unknown' && roleVal !== WITHHELD_ROLE_PLACEHOLDER
          ? roleVal
          : '';
      const partTokens = tokenizeDistinctive(`${partRelPath} ${part.title} ${partRole}`);

      // Priority 2: Exact declared capability slug or goal source locator inside part directory.
      for (const info of goalInfo) {
        if (!partEligibleForGoal(partKind, info.goal)) continue;
        const pairKey = `${part.id}\0${info.goal.id}`;
        if (realizesKeySet.has(pairKey)) continue;

        const exactSlug = unitSlug !== null && unitSlug.length >= 3 && unitSlug === info.slug;
        const locatorInPart =
          partRelPath !== '.' &&
          info.locators.some((loc) => loc === partRelPath || loc.startsWith(`${partRelPath}/`));

        if (exactSlug || locatorInPart) {
          realizesKeySet.add(pairKey);
          realizesLinks.push({
            from: part.id,
            relation: 'realizes',
            to: info.goal.id,
            label: 'observed',
            sources: partSources,
          });
        }
      }

      // Priority 2b: When --snapshot was not re-passed to link, consume recorded facts.snapshotCapabilities.
      if (snapshot === null) {
        const recordedCaps = unwrapFact(part.facts['snapshotCapabilities']);
        if (Array.isArray(recordedCaps)) {
          for (const rawCap of recordedCaps) {
            if (typeof rawCap !== 'string' || rawCap.trim().length === 0) continue;
            const capId = rawCap.trim();
            const capSlug = normalizeSlug(capId);
            if (capSlug.length === 0) continue;
            for (const info of goalInfo) {
              if (!partEligibleForGoal(partKind, info.goal)) continue;
              if (info.slug !== capSlug && info.titleSlug !== capSlug) continue;
              const pairKey = `${part.id}\0${info.goal.id}`;
              if (realizesKeySet.has(pairKey)) continue;
              const why = `Part ${part.id} recorded snapshot capability "${capId}", corresponding to active goal "${info.goal.title}".`;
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

      // Priority 3: Distinctive multi-token overlap (>= 2 tokens) for product parts only.
      if (!PRODUCT_PART_KINDS.has(partKind as PartKind)) continue;
      for (const info of goalInfo) {
        const pairKey = `${part.id}\0${info.goal.id}`;
        if (realizesKeySet.has(pairKey)) continue;

        const shared: string[] = [];
        for (const tok of partTokens) {
          if (info.tokens.has(tok)) shared.push(tok);
        }
        shared.sort();
        if (shared.length >= 2) {
          const roleSnippet = partRole.length > 0 ? ` ("${partRole.slice(0, 80)}")` : '';
          const why = `Part ${part.id}${roleSnippet} shares distinctive terms (${shared.slice(0, 4).join(', ')}) with active goal "${info.goal.title}".`;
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

  const allLinks = [...preservedDependsOn, ...realizesLinks];
  allLinks.sort((a, b) =>
    a.from !== b.from
      ? a.from < b.from
        ? -1
        : 1
      : a.relation !== b.relation
        ? a.relation < b.relation
          ? -1
          : 1
        : a.to < b.to
          ? -1
          : a.to > b.to
            ? 1
            : 0,
  );

  const unknowns = [...orrery.unknowns];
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

  const updated: SurfaceRecord = {
    ...orrery,
    sources,
    links: allLinks,
    unknowns,
  };

  const validated = validateSurfaceRecord(updated, 'orrery');
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 1,
      error: `linked orrery.json failed contract validation: ${validated.errors.join('; ')}`,
    };
  }

  writeJsonAtomic(dataPath, validated.value);
  return {
    ok: true,
    outDir: outReal,
    dataPath,
    record: validated.value,
    linkedRealizes: realizesLinks.length,
    preservedDependsOn: preservedDependsOn.length,
  };
}
