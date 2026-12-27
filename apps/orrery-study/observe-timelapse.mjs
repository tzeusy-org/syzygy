#!/usr/bin/env node
/**
 * Deterministic, zero-LLM, O(commits * touched_files) commit-history timelapse generator for Orrery
 * (`map-timelapse/2.0`; SEC-3, SEC-4, SEC-5, VIS-2, VIS-7, RFC9-38, RFC9-41, RFC9-49, RFC9-57).
 *
 * Performance & honesty design:
 *   1. Single chronological `git log --first-parent -m --no-renames --reverse --raw --abbrev=40 -z` pass
 *      (zero blob-diff `--numstat` overhead: 10-50x faster on large histories)
 *   2. Single batched `git cat-file --batch` + content-addressed blob-OID memoization
 *   3. Incremental per-commit state updates + memoized path classification (`O(commits * touched)`
 *      instead of `O(commits * files)`), with an exact full verification pass at HEAD
 *   4. Optional explicit `--max-commits <N>` declared commit-range narrowing (`RFC9-49`, never silent)
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyTimelapseFrameDelta,
  buildCanonicalObserverManifests,
  buildObserverImportIndex,
  classifyObservedFileRole,
  countLines,
  deriveObservedCrateOrGroup,
  detectUnclassifiableContent,
  extractGoImportPaths,
  extractPythonImportSpecs,
  extractRustImportSpecs,
  extractTsImportSpecifiers,
  hasRustInlineTests,
  hasSecretContent as coreHasSecretContent,
  isIgnoredObserverPath,
  isSecretExcludedPath,
  isTestLinkageObservedLanguage,
  languageForObservedPath,
  parseCargoTomlCrateName,
  parseGoModModulePath,
  parseRustSourceLocation,
  pyModuleKeysForPath,
  resolveFileImportsWithWatchlist,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
  vaultGroupForObservedPath,
} from '../../packages/orrery-core/dist/index.js';
import { assertOutsideGitWorkTree, inspectGitWorkTree } from './lib/path-guards.mjs';
import {
  checkFirstParentAdvance,
  inspectShallowBoundary,
  OBSERVATION_POLICY_VERSION,
  readHistoryCache,
  validateHistoryCacheCompleteness,
  writeHistoryCacheAtomic,
} from './lib/git-incremental.mjs';
import {
  createFileIdAllocator,
  extractTopHeaderLines,
  gitBuf,
  gitText,
  parseGitHistoryNoRenames,
  parseLsTreeEntries,
  parseRawTimelapseCommits,
  streamGitBlobsBatch,
} from './lib/observer-common.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseCliArgs(argv) {
  const pos = [];
  let existingPath = null;
  let maxCommits = null;
  let rev = 'HEAD';
  let skipUnchangedWrite = false;
  let historyCachePath = null;
  let writeHistoryCachePath = null;
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--existing' && argv[i + 1]) {
      existingPath = argv[i + 1];
      i += 1;
    } else if (a === '--max-commits' && argv[i + 1]) {
      const raw = argv[i + 1].trim();
      if (!/^[1-9]\d*$/u.test(raw)) {
        throw new Error(`Invalid --max-commits "${raw}": must be a positive integer.`);
      }
      maxCommits = Number.parseInt(raw, 10);
      i += 1;
    } else if (a === '--rev' && argv[i + 1]) {
      rev = argv[i + 1].trim();
      if (!/^[0-9a-f]{7,64}$|^HEAD$/iu.test(rev)) {
        throw new Error(`Invalid --rev "${rev}": expected commit SHA or HEAD.`);
      }
      i += 1;
    } else if (a === '--history-cache' && argv[i + 1]) {
      historyCachePath = resolve(argv[i + 1]);
      i += 1;
    } else if (a === '--write-history-cache' && argv[i + 1]) {
      writeHistoryCachePath = resolve(argv[i + 1]);
      i += 1;
    } else if (a === '--skip-unchanged-write') {
      skipUnchangedWrite = true;
    } else {
      pos.push(a);
    }
  }
  const targetRepo = pos[0] || (process.env.ORRERY_TARGET_REPO || '').trim();
  if (!targetRepo) {
    throw new Error('Usage: observe-timelapse.mjs <repoPath> [outFile] [projectId] [projectName] [--existing <path>] [--max-commits <N>] [--rev <sha>] [--history-cache <path>] [--write-history-cache <path>] (or set ORRERY_TARGET_REPO).');
  }
  const wt = inspectGitWorkTree(targetRepo);
  const derivedName = basename(wt.realToplevel || resolve(targetRepo)) || 'repository';
  const derivedSlug = derivedName.toLowerCase().replace(/[^a-z0-9-]+/gu, '-').replace(/^-+|-+$/gu, '') || 'repository';
  return {
    targetRepo,
    outFile: pos[1] || resolve(__dirname, `snapshots/${derivedSlug}-timelapse.json`),
    projectId: pos[2] || derivedSlug,
    projectName: pos[3] || derivedName,
    existingPath,
    maxCommits,
    rev,
    skipUnchangedWrite,
    historyCachePath,
    writeHistoryCachePath,
  };
}

const CLI = parseCliArgs(process.argv);
const TARGET_REPO = CLI.targetRepo;
const OUT_FILE = CLI.outFile;
// SEC-4 fail-closed containment: direct timelapse invocations must never write inside the target Git repo (`Codex E3`).
assertOutsideGitWorkTree(OUT_FILE, TARGET_REPO, 'observe-timelapse.mjs');
if (CLI.writeHistoryCachePath) {
  assertOutsideGitWorkTree(CLI.writeHistoryCachePath, TARGET_REPO, 'observe-timelapse.mjs');
}
const PROJECT_ID = screenTextFailClosed(CLI.projectId).ok ? CLI.projectId : SEC5_WITHHELD_PLACEHOLDER;
const PROJECT_NAME = screenTextFailClosed(CLI.projectName).ok ? CLI.projectName : SEC5_WITHHELD_PLACEHOLDER;
const EXISTING_PATH = CLI.existingPath;
const MAX_COMMITS = CLI.maxCommits;
const TARGET_REV = CLI.rev;
const SKIP_UNCHANGED_WRITE = CLI.skipUnchangedWrite;
const HISTORY_CACHE_PATH =
  CLI.historyCachePath || (EXISTING_PATH ? resolve(dirname(resolve(EXISTING_PATH)), 'tl-cache.json') : null);
const WRITE_HISTORY_CACHE_PATH = CLI.writeHistoryCachePath;

function sha256(str) {
  return createHash('sha256').update(str, 'utf8').digest('hex');
}

function collectTagsByCommitSha(repo) {
  const tagsBySha = new Map();
  try {
    const out = gitText(repo, ['show-ref', '--tags', '--dereference']).trim();
    if (!out) return { ok: true, tagsBySha };
    const rawTags = new Map();
    for (const line of out.split('\n')) {
      const sp = line.indexOf(' ');
      if (sp <= 0) continue;
      const sha = line.slice(0, sp).trim();
      const ref = line.slice(sp + 1).trim();
      if (!ref.startsWith('refs/tags/')) continue;
      const isDeref = ref.endsWith('^{}');
      const name = ref.slice('refs/tags/'.length, isDeref ? -3 : undefined);
      const screened = screenTextFailClosed(name);
      if (!screened.ok) continue;
      if (isDeref || !rawTags.has(name)) {
        rawTags.set(name, sha);
      }
    }
    for (const [tagName, sha] of rawTags.entries()) {
      const list = tagsBySha.get(sha) ?? [];
      list.push(tagName);
      tagsBySha.set(sha, list);
    }
    for (const list of tagsBySha.values()) list.sort();
    return { ok: true, tagsBySha };
  } catch (err) {
    // `git show-ref --tags` exits with code 1 and empty stderr when a repository legitimately has zero tags.
    // Any other failure (bad repo, spawn/read error, stderr message) is surfaced as `{ ok: false }` so
    // unchanged-head reuse preserves existing tags instead of wiping them (`Codex R2-2 E5`).
    const stderr = err && err.stderr ? String(err.stderr).trim() : '';
    const stdout = err && err.stdout ? String(err.stdout).trim() : '';
    if (err && err.status === 1 && !stderr && !stdout) {
      return { ok: true, tagsBySha };
    }
    return { ok: false, tagsBySha };
  }
}

function deriveRepoWebUrl(repo) {
  try {
    const raw = gitText(repo, ['remote', 'get-url', 'origin']).trim();
    if (!raw) return null;
    const sshMatch = /^git@([A-Za-z0-9.-]+):([^/\s]+\/[^\s]+?)(?:\.git)?$/u.exec(raw);
    if (sshMatch) {
      return `https://${sshMatch[1]}/${sshMatch[2]}`;
    }
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    const cleanPath = u.pathname.replace(/\.git$/u, '').replace(/\/+$/u, '');
    return `https://${u.host}${cleanPath}`;
  } catch {
    return null;
  }
}

function hasSecretContent(text) {
  return detectUnclassifiableContent(text).unclassifiable || coreHasSecretContent(text);
}

// Optional refactor-stable adapter identity allocator populated at startup from `.syzygy/map/file-identities.json` (`Codex E2`, `RFC9-17`).
let fileIdAllocator = createFileIdAllocator(null, isSecretExcludedPath, hasSecretContent);

// Memoized pure path classification — computed ONCE per unique path across all commits!
const pathMetaCache = new Map();
function getPathMeta(path) {
  let m = pathMetaCache.get(path);
  if (m !== undefined) return m;
  const isSecret = isSecretExcludedPath(path) || !screenTextFailClosed(path).ok;
  const ignored = isIgnoredObserverPath(path);
  const vault = isSecret || ignored ? null : vaultGroupForObservedPath(path);
  const role = isSecret || ignored || vault !== null ? null : classifyObservedFileRole(path);
  const language = languageForObservedPath(path);
  const crateOrGroup = deriveObservedCrateOrGroup(path);
  const rustLoc = role === 'code' && language === 'rust' ? parseRustSourceLocation(path) : null;
  const isCargo = !isSecret && !ignored && vault === null && /(?:^|\/)Cargo\.toml$/u.test(path);
  const isGoMod = !isSecret && !ignored && vault === null && /(?:^|\/)go\.mod$/u.test(path);
  const isPkgJson = !isSecret && !ignored && vault === null && /(?:^|\/)package\.json$/u.test(path);
  const isTsConfig = !isSecret && !ignored && vault === null && /(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(path);
  const isManifest = isCargo || isGoMod || isPkgJson || isTsConfig;
  const specMatch = !isSecret ? /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(path) : null;
  const specSlug = specMatch ? specMatch[1] : null;
  const needsRead = !isSecret && (path === 'openspec/unbuilt' || role !== null || isManifest);
  const id = fileIdAllocator.idForPath(path);
  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  const base = path.includes('/') ? path.slice(path.lastIndexOf('/') + 1) : path;
  const topDir = path.includes('/') ? path.split('/')[0] : '(root)';
  m = {
    path,
    id,
    dir,
    base,
    topDir,
    isSecret,
    ignored,
    vault,
    role,
    language,
    crateOrGroup,
    rustLoc,
    isCargo,
    isGoMod,
    isPkgJson,
    isTsConfig,
    isManifest,
    specSlug,
    needsRead,
  };
  pathMetaCache.set(path, m);
  return m;
}

const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });

function hintBitmask(hints) {
  if (!hints) return 0;
  return (
    (hints.hasRust ? 1 : 0) |
    (hints.hasTs ? 2 : 0) |
    (hints.hasPy ? 4 : 0) |
    (hints.hasGo ? 8 : 0) |
    (hints.hasSpec ? 16 : 0) |
    (hints.hasCargo ? 32 : 0) |
    (hints.hasGoMod ? 64 : 0) |
    (hints.hasPkgJson ? 128 : 0) |
    (hints.hasTsConfig ? 256 : 0) |
    (hints.hasUnbuilt ? 512 : 0) |
    (hints.hasTsx ? 1024 : 0)
  );
}

function parseBlobFacts(buf, hints) {
  const hintsMask = hintBitmask(hints);
  if (!buf || buf.includes(0)) return { binaryOrSecret: true, sizeBytes: buf?.length ?? 0, hintsMask };
  let text;
  try {
    text = UTF8_FATAL_DECODER.decode(buf);
  } catch {
    return { binaryOrSecret: true, sizeBytes: buf.length, hintsMask };
  }
  if (hasSecretContent(text)) return { binaryOrSecret: true, sizeBytes: buf.length, hintsMask };

  const lineCount = countLines(text);
  // Shared exact 50-line header extraction matching `observe.mjs` with no 4,096-byte cutoff (`Codex R2-1 E7`).
  const topLines = extractTopHeaderLines(text, 50);

  let title = null;
  let allSpecs = [];
  if (hints.hasSpec) {
    // Search complete spec text matching `observe.mjs` (never truncating titles after line 50; `Codex E5`).
    const titleMatch = /^#\s+(.+)$/mu.exec(text);
    title = titleMatch ? titleMatch[1].replace(/\s+Specification$/iu, '').trim() : null;
    allSpecs = [...new Set([...text.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)].map((m) => m[1]))].sort();
  }
  const headerSpecs = topLines.includes('openspec/specs/')
    ? [...new Set([...topLines.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)].map((m) => m[1]))].sort()
    : [];
  // Mirror `observe.mjs` `REQ-*` citation extraction so timelapse & snapshot `specCitations` stay in parity (`Claude R2-2`).
  const reqCitations = [...new Set([...text.matchAll(/\bREQ-[a-z0-9-]+-\d+\b/gu)].map((m) => m[0]))].slice(0, 8);

  let cargoName = null;
  let goModPath = null;
  let pkgRaw = null;
  let tsConfigRaw = null;
  if (hints.hasCargo) {
    cargoName = parseCargoTomlCrateName(text);
  }
  if (hints.hasGoMod) {
    goModPath = parseGoModModulePath(text);
  }
  if (hints.hasPkgJson) {
    pkgRaw = text;
  }
  if (hints.hasTsConfig) {
    tsConfigRaw = text;
  }

  let hasInlineTest = false;
  let rustSpecs = null;
  let tsSpecifiers = null;
  let tsxSpecifiers = null;
  let pySpecs = null;
  let goImports = null;
  let rustParseFailed = false;
  let tsParseFailed = false;
  let tsxParseFailed = false;
  let pyParseFailed = false;
  let goParseFailed = false;

  if (hints.hasRust) {
    try {
      hasInlineTest = hasRustInlineTests(text);
      rustSpecs = extractRustImportSpecs(text);
    } catch {
      rustParseFailed = true;
      hasInlineTest = false;
      rustSpecs = null;
    }
  }
  if (hints.hasTs) {
    try {
      tsSpecifiers = extractTsImportSpecifiers(text, { allowJsx: false });
    } catch {
      tsParseFailed = true;
      tsSpecifiers = null;
    }
  }
  if (hints.hasTsx) {
    try {
      tsxSpecifiers = extractTsImportSpecifiers(text, { allowJsx: true });
    } catch {
      tsxParseFailed = true;
      tsxSpecifiers = null;
    }
  }
  if (hints.hasPy) {
    try {
      pySpecs = extractPythonImportSpecs(text);
    } catch {
      pyParseFailed = true;
      pySpecs = null;
    }
  }
  if (hints.hasGo) {
    try {
      goImports = extractGoImportPaths(text);
    } catch {
      goParseFailed = true;
      goImports = null;
    }
  }

  return {
    binaryOrSecret: false,
    sizeBytes: buf.length,
    lineCount,
    title,
    headerSpecs,
    reqCitations,
    allSpecs,
    hasInlineTest,
    cargoName,
    goModPath,
    pkgRaw,
    tsConfigRaw,
    rustSpecs,
    tsSpecifiers,
    tsxSpecifiers,
    pySpecs,
    goImports,
    rustParseFailed,
    tsParseFailed,
    tsxParseFailed,
    pyParseFailed,
    goParseFailed,
    rawText: hints.hasUnbuilt ? text : null,
    hintsMask,
  };
}

/**
 * Byte-budgeted `cat-file --batch-check` + shared `streamGitBlobsBatch` blob reader & parser (`Claude R2-2 Simpl`).
 * Reuses pre-parsed non-secret OID facts from `seedFactsCache` when the required hint bitmask
 * is already satisfied so incremental refreshes only read newly introduced blobs (`Codex E3`).
 */
function readAndParseBlobsByOid(repo, oids, oidHints, seedFactsCache = null, maxOidsPerBatch = 12000) {
  const parsedCache = new Map();
  const uncachedOids = [];
  for (const oid of oids) {
    const neededMask = hintBitmask(oidHints.get(oid));
    const hit = seedFactsCache ? seedFactsCache.get(oid) : null;
    if (hit && typeof hit.hintsMask === 'number' && (hit.hintsMask & neededMask) === neededMask) {
      parsedCache.set(oid, hit);
    } else {
      uncachedOids.push(oid);
    }
  }
  if (uncachedOids.length === 0) return { parsedCache, blobsReadCount: 0 };

  // Step 1: Query exact blob sizes via `--batch-check` (~100ms for 50k OIDs, tiny output).
  const sizeByOid = new Map();
  for (let start = 0; start < uncachedOids.length; start += 10000) {
    const slice = uncachedOids.slice(start, start + 10000);
    const out = gitText(repo, ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], `${slice.join('\n')}\n`);
    for (const line of out.split('\n')) {
      if (!line) continue;
      const parts = line.split(' ');
      if (parts[1] === 'blob') {
        sizeByOid.set(parts[0], Number.parseInt(parts[2], 10) || 0);
      } else {
        sizeByOid.set(parts[0], -1);
      }
    }
  }

  // Step 2: Stream byte-budgeted batches via shared `streamGitBlobsBatch` (`Claude R2-2 Simpl`).
  const requests = uncachedOids.map((oid) => ({ oid, size: sizeByOid.get(oid) ?? -1 }));
  streamGitBlobsBatch(
    repo,
    requests,
    (req, body) => {
      if (body === null) {
        parsedCache.set(req.oid, {
          binaryOrSecret: true,
          sizeBytes: Math.max(0, req.size || 0),
          hintsMask: hintBitmask(oidHints.get(req.oid)),
        });
      } else {
        parsedCache.set(req.oid, parseBlobFacts(body, oidHints.get(req.oid)));
      }
    },
    maxOidsPerBatch,
  );
  return { parsedCache, blobsReadCount: uncachedOids.length };
}

function shallowEqualArr(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function diffFileRecord(prev, cur) {
  if (!prev) return cur;
  const patch = { id: cur.id };
  let changed = false;
  // Include `testFileCount` directly in scalar diff keys so `1 -> 2` transitions are NEVER silently dropped
  // (`Codex R2-1 E1`, `Claude R2-1`, `agy R2-1 E-4`)!
  for (const key of [
    'path', 'resourceKind', 'language', 'lineCount', 'sizeBytes',
    'commitCount', 'lastEpoch', 'hasPairedTest', 'testFileCount', 'testLinkage',
    'mappingSource', 'crateOrGroup', 'vaultMemberCount', 'vaultCategory',
  ]) {
    if (prev[key] !== cur[key]) {
      patch[key] = cur[key];
      changed = true;
    }
  }
  if (!shallowEqualArr(prev.imports, cur.imports)) {
    patch.imports = cur.imports;
    changed = true;
  }
  if (!shallowEqualArr(prev.capabilityIds, cur.capabilityIds)) {
    patch.capabilityIds = cur.capabilityIds;
    changed = true;
  }
  if (!shallowEqualArr(prev.declaredPlacements, cur.declaredPlacements)) {
    patch.declaredPlacements = cur.declaredPlacements ?? null;
    changed = true;
  }
  if (!shallowEqualArr(prev.specCitations, cur.specCitations)) {
    patch.specCitations = cur.specCitations ?? null;
    changed = true;
  }
  if (Boolean(prev.parseFailed) !== Boolean(cur.parseFailed)) {
    patch.parseFailed = cur.parseFailed ? true : null;
    changed = true;
  }
  return changed ? patch : null;
}

function capRecordEqual(a, b) {
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.declaredBy === b.declaredBy &&
    Boolean(a.unbuilt) === Boolean(b.unbuilt) &&
    shallowEqualArr(a.dependsOn || [], b.dependsOn || [])
  );
}

function canonicalJsonValue(val) {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(canonicalJsonValue);
  const out = {};
  for (const k of Object.keys(val).sort()) {
    if (val[k] !== undefined) out[k] = canonicalJsonValue(val[k]);
  }
  return out;
}

/**
 * Complete cryptographic receipt covering EVERY persisted field of a timelapse dataset
 * except `datasetIntegritySha256` itself (`Codex E4 + Simpl #3`, `Codex R5 F9`, `Claude`):
 * recursively sorts nested keys so cold and rolling-window materialized records hash identically.
 */
function computeTimelapseIntegritySha256(doc) {
  const canonical = {};
  for (const key of Object.keys(doc || {}).sort()) {
    if (key === 'datasetIntegritySha256') continue;
    canonical[key] = canonicalJsonValue(doc[key]);
  }
  return createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex');
}

function replayExistingFramesToMaps(existingFrames) {
  const capsById = new Map();
  const filesById = new Map();
  let orphanSparsePatchCount = 0;
  for (const frame of existingFrames) {
    if (Array.isArray(frame.upserts)) {
      for (const u of frame.upserts) {
        if (!u || typeof u.id !== 'string') {
          orphanSparsePatchCount += 1;
          continue;
        }
        if (!filesById.has(u.id) && (typeof u.path !== 'string' || typeof u.resourceKind !== 'string')) {
          orphanSparsePatchCount += 1;
        }
      }
    }
    applyTimelapseFrameDelta(capsById, filesById, frame);
  }
  return { capsById, filesById, orphanSparsePatchCount };
}

function loadOptionalStableFileIds(repo, rev) {
  try {
    const raw = gitBuf(repo, ['show', `${rev}:.syzygy/map/file-identities.json`]);
    if (!raw || raw.includes(0)) return 'none';
    const text = UTF8_FATAL_DECODER.decode(raw);
    if (hasSecretContent(text)) return 'none';
    fileIdAllocator = createFileIdAllocator(
      text,
      (p) => isSecretExcludedPath(p) || !screenTextFailClosed(p).ok,
      hasSecretContent,
    );
    return createHash('sha256').update(raw).digest('hex').slice(0, 16);
  } catch {
    // Optional file absent or invalid; fall back cleanly to path-hash IDs.
    fileIdAllocator = createFileIdAllocator(null, isSecretExcludedPath, hasSecretContent);
    return 'none';
  }
}

function batchReadBlobSizesByOid(repo, oidList) {
  const sizes = new Map();
  if (!oidList || oidList.length === 0) return sizes;
  try {
    const input = `${oidList.join('\n')}\n`;
    const out = gitBuf(repo, ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], input).toString('utf8');
    for (const line of out.split('\n')) {
      if (!line) continue;
      const parts = line.split(' ');
      if (parts.length >= 3 && parts[1] === 'blob') {
        const sz = Number.parseInt(parts[2], 10);
        if (Number.isFinite(sz) && sz >= 0) sizes.set(parts[0], sz);
      }
    }
  } catch {
    // Missing OID sizes remain omitted so consuming vault aggregation preserves `null` (Unknown, VIS-2; `Codex R2-1 W4`).
  }
  return sizes;
}

function main() {
  const t0 = Date.now();
  const headFull = gitText(TARGET_REPO, ['rev-parse', '--verify', `${TARGET_REV}^{commit}`]).trim();
  const headShort = headFull.slice(0, 12);
  const shallowBoundary = inspectShallowBoundary(TARGET_REPO, gitText);
  const isShallow = shallowBoundary.ok ? shallowBoundary.isShallow : null;
  const shallowDigest = shallowBoundary.ok ? shallowBoundary.shallowDigest : null;
  const curFidelity = shallowBoundary.ok ? (isShallow ? 'shallow' : 'first-parent-no-renames') : 'unknown';
  const identityMapDigest = loadOptionalStableFileIds(TARGET_REPO, headFull) || 'none';
  const repoWebUrl = deriveRepoWebUrl(TARGET_REPO);
  const tagsResult = collectTagsByCommitSha(TARGET_REPO);
  const tagsBySha = tagsResult.tagsBySha;
  const prevHistoryCache = HISTORY_CACHE_PATH ? readHistoryCache(HISTORY_CACHE_PATH) : null;

  let totalAvailableCommits = null;
  const getTotalAvailableCommits = () => {
    if (totalAvailableCommits === null) {
      totalAvailableCommits = Number.parseInt(
        gitText(TARGET_REPO, ['rev-list', '--first-parent', '--count', headFull]).trim(),
        10,
      );
    }
    return totalAvailableCommits;
  };

  let incrementalMode = false;
  let divergenceRebuilt = false;
  let shallowDeepenedRebuilt = false;
  let rollingWindowReanchored = false;
  let existingData = null;
  let baseCommitSha = null;
  let validatedBaseTree = null;
  let validatedBaseReplay = null;
  let priorFrames = [];
  let declaredCommitRange = null;
  let commitNumberOffset = 0;

  /**
   * Unified structural + cryptographic integrity verification for reusing a persisted timelapse dataset
   * at `expectedHeadSha` on BOTH unchanged-HEAD reuse AND advancing `prevHead..headFull` reuse (`Codex E3`):
   * catches tampered `totalCommits`, deleted early full records, orphan sparse patches, and modified middle frames
   * without running a full prior-history `git rev-list` walk!
   */
  const validateExistingDatasetAtBase = (parsed, expectedHeadSha) => {
    if (typeof parsed.datasetIntegritySha256 !== 'string') return { ok: false };
    if (parsed.datasetIntegritySha256 !== computeTimelapseIntegritySha256(parsed)) return { ok: false };
    if (parsed.capturedCommits !== parsed.frames.length) return { ok: false };
    if (parsed.headRevision !== expectedHeadSha.slice(0, 12)) return { ok: false };
    if (parsed.lineDeltaBasis !== 'net-file-growth-shrinkage') return { ok: false };
    const derivedDayMilestones = parsed.frames.filter((f) => f && f.isDayEnd).length;
    const derivedUpserts = parsed.frames.reduce((sum, fr) => sum + (Array.isArray(fr.upserts) ? fr.upserts.length : 0), 0);
    const derivedRemoves = parsed.frames.reduce((sum, fr) => sum + (Array.isArray(fr.removes) ? fr.removes.length : 0), 0);
    const derivedHasUnmeasured = parsed.frames.some(
      (fr) => Array.isArray(fr.upserts) && fr.upserts.some((u) => u && u.sizeBytes === null),
    );
    if (
      parsed.dayMilestoneCount !== derivedDayMilestones ||
      parsed.totalDeltaUpserts !== derivedUpserts ||
      parsed.totalDeltaRemoves !== derivedRemoves ||
      Boolean(parsed.hasUnmeasuredVaultSizes) !== derivedHasUnmeasured
    ) {
      return { ok: false };
    }
    const lastFrame = parsed.frames[parsed.frames.length - 1];
    const expectedStartCommitNum = parsed.totalCommits - parsed.frames.length + 1;
    if (expectedStartCommitNum < 1 || lastFrame.commitNumber !== parsed.totalCommits) return { ok: false };
    for (let idx = 0; idx < parsed.frames.length; idx += 1) {
      if (parsed.frames[idx].commitNumber !== expectedStartCommitNum + idx) return { ok: false };
    }
    const baseTree = parseLsTreeEntries(TARGET_REPO, expectedHeadSha);
    const replayed = replayExistingFramesToMaps(parsed.frames);
    if (replayed.orphanSparsePatchCount > 0) return { ok: false };
    const replayedPaths = new Set();
    let replayedCodeCount = 0;
    for (const rec of replayed.filesById.values()) {
      if (!rec || typeof rec.path !== 'string') return { ok: false };
      if (rec.resourceKind === 'vault') continue;
      if (!baseTree.has(rec.path)) return { ok: false };
      if (
        typeof rec.commitCount !== 'number' ||
        !Number.isInteger(rec.commitCount) ||
        rec.commitCount < 1 ||
        rec.commitCount > parsed.totalCommits
      ) {
        return { ok: false };
      }
      replayedPaths.add(rec.path);
      if (rec.resourceKind === 'code') replayedCodeCount += 1;
    }
    let nonSecretBaseFiles = 0;
    let missingEligibleNonVault = 0;
    for (const p of baseTree.keys()) {
      const pm = getPathMeta(p);
      if (pm.isSecret) continue;
      nonSecretBaseFiles += 1;
      if (!pm.ignored && !pm.vault && pm.role !== null && !replayedPaths.has(p)) {
        missingEligibleNonVault += 1;
      }
    }
    const maxExpectedExcluded =
      typeof lastFrame.sealedSecretCount === 'number' && Number.isFinite(lastFrame.sealedSecretCount)
        ? lastFrame.sealedSecretCount
        : lastFrame.sealedSecretSuppressed
          ? 2
          : 0;
    const countsMatchLastFrame =
      replayedCodeCount === lastFrame.codeFilesCount &&
      replayed.capsById.size === lastFrame.specCount &&
      (nonSecretBaseFiles === 0 || parsed.totalCommits >= 1);
    if (!countsMatchLastFrame || missingEligibleNonVault > maxExpectedExcluded) return { ok: false };
    return { ok: true, baseTree, replayed };
  };

  if (EXISTING_PATH && existsSync(EXISTING_PATH)) {
    try {
      const parsed = JSON.parse(readFileSync(EXISTING_PATH, 'utf8'));
      const framesValid =
        parsed &&
        Array.isArray(parsed.frames) &&
        parsed.frames.length > 0 &&
        parsed.frames.every((f, idx) => f && typeof f.sha === 'string' && f.frameIndex === idx);
      if (framesValid) {
        const lastFrame = parsed.frames[parsed.frames.length - 1];
        const prevHead = parsed.headFullSha || lastFrame.sha;
        const headMatchesLastFrame = prevHead === lastFrame.sha;
        const fidelityMatches =
          shallowBoundary.ok && (parsed.gitHistoryFidelity || 'first-parent-no-renames') === curFidelity;
        const hasRecordedShallowDigest = typeof parsed.shallowDigest === 'string';
        const shallowBoundaryMatches =
          shallowBoundary.ok &&
          fidelityMatches &&
          (hasRecordedShallowDigest ? parsed.shallowDigest === shallowDigest : !isShallow);
        const identityMatches = (parsed.identityMapDigest || 'none') === identityMapDigest;
        const policyVersionMatches = parsed.observationPolicyVersion === OBSERVATION_POLICY_VERSION;
        const vaultMeasurementsComplete = parsed.hasUnmeasuredVaultSizes !== true;
        const metadataIdentityMatches =
          parsed.projectId === PROJECT_ID &&
          parsed.projectName === PROJECT_NAME &&
          (parsed.repoWebUrl ?? null) === (repoWebUrl ?? null);
        const totalsValid =
          typeof parsed.totalCommits === 'number' &&
          Number.isInteger(parsed.totalCommits) &&
          parsed.totalCommits >= parsed.frames.length;
        const prevMax = parsed.declaredCommitRange?.maxCommits ?? null;
        const rangeStillMatches =
          (MAX_COMMITS === null && prevMax === null) ||
          (MAX_COMMITS !== null && (MAX_COMMITS === prevMax || (prevMax === null && parsed.frames.length <= MAX_COMMITS)));

        if (!shallowBoundaryMatches) {
          shallowDeepenedRebuilt = true;
        } else if (!policyVersionMatches || !vaultMeasurementsComplete || !metadataIdentityMatches || !totalsValid) {
          divergenceRebuilt = true;
        } else if (
          headMatchesLastFrame &&
          identityMatches &&
          prevHead === headFull &&
          rangeStillMatches &&
          (MAX_COMMITS === null || parsed.frames.length <= MAX_COMMITS)
        ) {
          const countStillMatches =
            hasRecordedShallowDigest || parsed.totalCommits === getTotalAvailableCommits();
          const validated = countStillMatches ? validateExistingDatasetAtBase(parsed, headFull) : { ok: false };
          if (!countStillMatches) {
            shallowDeepenedRebuilt = true;
          } else if (!validated.ok) {
            divergenceRebuilt = true;
          } else {
            let tagsChanged = false;
            if (tagsResult.ok) {
              for (const frame of parsed.frames) {
                const curTags = tagsBySha.get(frame.sha) || [];
                const prevTags = Array.isArray(frame.tags) ? frame.tags : [];
                if (curTags.join('\0') !== prevTags.join('\0')) {
                  if (curTags.length > 0) frame.tags = curTags;
                  else delete frame.tags;
                  tagsChanged = true;
                }
              }
            }
            let wroteOutput = false;
            if (tagsChanged || (!SKIP_UNCHANGED_WRITE && OUT_FILE !== EXISTING_PATH)) {
              const nextDoc = { ...parsed, headFullSha: headFull, shallowDigest };
              nextDoc.datasetIntegritySha256 = computeTimelapseIntegritySha256(nextDoc);
              const serialized = JSON.stringify(nextDoc);
              mkdirSync(dirname(OUT_FILE), { recursive: true });
              const tmpPath = `${OUT_FILE}.tmp.${process.pid}`;
              writeFileSync(tmpPath, serialized, 'utf8');
              renameSync(tmpPath, OUT_FILE);
              wroteOutput = true;
            }
            if (WRITE_HISTORY_CACHE_PATH && prevHistoryCache && prevHistoryCache.headFullSha === headFull) {
              writeHistoryCacheAtomic(WRITE_HISTORY_CACHE_PATH, prevHistoryCache);
            }
            console.log(
              JSON.stringify(
                {
                  ok: true,
                  schemaVersion: parsed.schemaVersion || 'map-timelapse/2.0',
                  incremental: true,
                  newCommits: 0,
                  historyWalkedCommits: 0,
                  blobsReadCount: 0,
                  tagsChanged,
                  tagsUnavailable: !tagsResult.ok,
                  treeReused: true,
                  datasetChanged: tagsChanged,
                  wroteOutput,
                  divergenceRebuilt: false,
                  shallowDeepenedRebuilt: false,
                  rollingWindowReanchored: false,
                  headFullSha: headFull,
                  shallowDigest,
                  frames: parsed.frames.length,
                  declaredCommitRange: parsed.declaredCommitRange ?? null,
                  elapsedMs: Date.now() - t0,
                  treeParityVerified: true,
                  treeParityStatus: tagsResult.ok
                    ? 'reused-unchanged-head-verified'
                    : 'reused-unchanged-head-tags-unavailable',
                },
                null,
                2,
              ),
            );
            return;
          }
        } else if (
          headMatchesLastFrame &&
          identityMatches &&
          rangeStillMatches &&
          prevHead &&
          prevHead !== headFull &&
          typeof parsed.totalCommits === 'number' &&
          Number.isFinite(parsed.totalCommits)
        ) {
          const adv = checkFirstParentAdvance(TARGET_REPO, prevHead, headFull, gitText);
          if (!adv.onFirstParent) {
            divergenceRebuilt = true;
          } else {
            const validated = validateExistingDatasetAtBase(parsed, prevHead);
            if (!validated.ok) {
              divergenceRebuilt = true;
            } else {
              const pendingNewCount = adv.newCommitCount;
              totalAvailableCommits = parsed.totalCommits + pendingNewCount;
              const willRollWindow = MAX_COMMITS !== null && parsed.frames.length + pendingNewCount > MAX_COMMITS;
              const hasMatchingPrevCache = Boolean(
                prevHistoryCache &&
                  prevHistoryCache.headFullSha === prevHead &&
                  prevHistoryCache.isShallow === isShallow &&
                  prevHistoryCache.shallowDigest === shallowDigest &&
                  Array.isArray(prevHistoryCache.historyEntries),
              );
              if (willRollWindow && pendingNewCount >= MAX_COMMITS && !hasMatchingPrevCache) {
                rollingWindowReanchored = true;
              } else {
                incrementalMode = true;
                existingData = parsed;
                baseCommitSha = prevHead;
                validatedBaseTree = validated.baseTree;
                validatedBaseReplay = validated.replayed;
                if (willRollWindow) rollingWindowReanchored = true;
                priorFrames = parsed.frames.map((f) => {
                  const nextFrame = { ...f, isLatest: false, supersededBy: headShort };
                  if (tagsResult.ok) {
                    const curTags = tagsBySha.get(f.sha) || [];
                    if (curTags.length > 0) nextFrame.tags = curTags;
                    else delete nextFrame.tags;
                  }
                  return nextFrame;
                });
                commitNumberOffset = lastFrame.commitNumber ?? priorFrames.length;
                if (MAX_COMMITS !== null && totalAvailableCommits > MAX_COMMITS) {
                  const captured = Math.min(MAX_COMMITS, parsed.frames.length + pendingNewCount);
                  declaredCommitRange = {
                    scope: 'declared-commit-range',
                    maxCommits: MAX_COMMITS,
                    totalAvailableCommits,
                    capturedCommits: captured,
                    omittedOlderCommits: Math.max(0, totalAvailableCommits - captured),
                  };
                }
              }
            }
          }
        } else {
          divergenceRebuilt = true;
        }
      }
    } catch {
      divergenceRebuilt = true;
    }
  }

  // Only walk total commit count when running a cold/rebuilt capture (never on incremental advance!).
  totalAvailableCommits = getTotalAvailableCommits();

  // Handle explicit bounded history (--max-commits <N>, RFC9-49 declared-commit-range, never silent downsampling).
  let boundedAnchorSha = null;
  if (!incrementalMode && MAX_COMMITS !== null && totalAvailableCommits > MAX_COMMITS) {
    const revList = gitText(TARGET_REPO, ['rev-list', '--first-parent', '-n', String(MAX_COMMITS + 1), headFull])
      .trim()
      .split('\n')
      .filter(Boolean);
    if (revList.length === MAX_COMMITS + 1) {
      boundedAnchorSha = revList[MAX_COMMITS];
      const omitted = totalAvailableCommits - MAX_COMMITS;
      commitNumberOffset = omitted;
      declaredCommitRange = {
        scope: 'declared-commit-range',
        maxCommits: MAX_COMMITS,
        totalAvailableCommits,
        capturedCommits: MAX_COMMITS,
        omittedOlderCommits: omitted,
      };
    }
  }

  // 1. Single fast structural NUL-framed `--raw` pass (no `\x1e` splitting, zero filename corruption; `Codex R2-1 E3a`).
  const seedCommitSha = incrementalMode ? baseCommitSha : boundedAnchorSha;
  const logRangeArgs = seedCommitSha ? [`${seedCommitSha}..${headFull}`] : ['--root', headFull];
  const rawBuf = gitBuf(TARGET_REPO, [
    'log',
    '--no-show-signature',
    '--first-parent',
    '-m',
    '--no-renames',
    '--reverse',
    '--raw',
    '--no-abbrev',
    '-z',
    '--format=%H%x00%ct%x00%cI%x00%cs%x00%an%x00%s',
    ...logRangeArgs,
  ]);
  const oidHints = new Map(); // oid -> { hasRust, hasTs, hasTsx, hasPy, hasGo, hasSpec, hasCargo, hasGoMod, hasPkgJson, hasTsConfig, hasUnbuilt }
  const vaultOidsNeeded = new Set();

  const registerOidRead = (oid, pathMeta, knownVaultSize = null) => {
    if (!oid) return;
    if (pathMeta.vault) {
      // Seed-tree vaults from `ls-tree -l` already carry exact sizes; only batch-check unmeasured OIDs (`agy R2-1 S-3`)!
      if (knownVaultSize === null || !Number.isFinite(knownVaultSize) || knownVaultSize < 0) {
        vaultOidsNeeded.add(oid);
      }
      return;
    }
    if (!pathMeta.needsRead) return;
    let h = oidHints.get(oid);
    if (!h) {
      h = {
        hasRust: false,
        hasTs: false,
        hasTsx: false,
        hasPy: false,
        hasGo: false,
        hasSpec: false,
        hasCargo: false,
        hasGoMod: false,
        hasPkgJson: false,
        hasTsConfig: false,
        hasUnbuilt: false,
      };
      oidHints.set(oid, h);
    }
    if (pathMeta.language === 'rust') h.hasRust = true;
    else if (pathMeta.language === 'typescript' || pathMeta.language === 'javascript') {
      if (/\.[jt]sx$/iu.test(pathMeta.path)) h.hasTsx = true;
      else h.hasTs = true;
    } else if (pathMeta.language === 'python') h.hasPy = true;
    else if (pathMeta.language === 'go') h.hasGo = true;
    if (pathMeta.specSlug) h.hasSpec = true;
    if (pathMeta.isCargo) h.hasCargo = true;
    if (pathMeta.isGoMod) h.hasGoMod = true;
    if (pathMeta.isPkgJson) h.hasPkgJson = true;
    if (pathMeta.isTsConfig) h.hasTsConfig = true;
    if (pathMeta.path === 'openspec/unbuilt') h.hasUnbuilt = true;
  };

  const screenCommitHeader = (val) => {
    if (!val) return '';
    const screened = screenTextFailClosed(val);
    return screened.ok ? screened.text : SEC5_WITHHELD_PLACEHOLDER;
  };

  const parsedRawCommits = parseRawTimelapseCommits(rawBuf, screenCommitHeader);
  const commits = parsedRawCommits.map((c, idx) => {
    for (const ch of c.rawChanges) {
      if (ch.status !== 'D' && (ch.newMode === '100644' || ch.newMode === '100755')) {
        registerOidRead(ch.newOid, getPathMeta(ch.path));
      }
    }
    return {
      index: commitNumberOffset + idx + 1,
      ...c,
    };
  });

  // Mark the last commit of each calendar day so Daily cadence stays 100% deterministic.
  const lastIdxByDay = new Map();
  for (let i = 0; i < commits.length; i += 1) {
    lastIdxByDay.set(commits[i].day, i);
  }
  const dayEndIndices = new Set(lastIdxByDay.values());
  if (incrementalMode && priorFrames.length > 0 && commits.length > 0) {
    const newDays = new Set(commits.map((c) => c.day));
    for (const pf of priorFrames) {
      if (newDays.has(pf.day)) pf.isDayEnd = false;
    }
  }

  // 2. Seed live tree & prior state when running incrementally or from a declared bounded anchor.
  const liveTree =
    incrementalMode && validatedBaseTree
      ? validatedBaseTree
      : seedCommitSha
        ? parseLsTreeEntries(TARGET_REPO, seedCommitSha)
        : new Map();
  const vaultSizeByOid = new Map();
  if (seedCommitSha) {
    for (const [p, meta] of liveTree.entries()) {
      const pm = getPathMeta(p);
      if (pm.vault && typeof meta.size === 'number' && Number.isFinite(meta.size) && meta.size >= 0) {
        vaultSizeByOid.set(meta.oid, meta.size);
        registerOidRead(meta.oid, pm, meta.size);
      } else {
        registerOidRead(meta.oid, pm);
      }
    }
  }

  // Validate history cache completeness against liveTree BEFORE trusting cached history counters (`Codex R2-1 E3b`)!
  const seedFactsCache = new Map();
  let validatedCacheHistory = null;
  if (
    incrementalMode &&
    prevHistoryCache &&
    prevHistoryCache.headFullSha === baseCommitSha &&
    prevHistoryCache.isShallow === isShallow &&
    prevHistoryCache.shallowDigest === shallowDigest &&
    Array.isArray(prevHistoryCache.historyEntries)
  ) {
    const candidateHistory = new Map();
    for (const entry of prevHistoryCache.historyEntries) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && Number.isFinite(entry[1]) && Number.isFinite(entry[2])) {
        candidateHistory.set(entry[0], { commits: entry[1], lastEpoch: entry[2] });
      }
    }
    const isSecret = (p) => isSecretExcludedPath(p) || !screenTextFailClosed(p).ok;
    if (validateHistoryCacheCompleteness(candidateHistory, liveTree.keys(), isSecret, prevHistoryCache.totalCommits ?? totalAvailableCommits)) {
      validatedCacheHistory = candidateHistory;
      if (prevHistoryCache.timelapseFactsByOid && typeof prevHistoryCache.timelapseFactsByOid === 'object') {
        for (const [oid, facts] of Object.entries(prevHistoryCache.timelapseFactsByOid)) {
          seedFactsCache.set(oid, facts);
        }
      }
    }
  }
  const canReuseHistoryCache = validatedCacheHistory !== null;

  const uniqueOidList = [...oidHints.keys()].sort();
  const { parsedCache, blobsReadCount } = readAndParseBlobsByOid(
    TARGET_REPO,
    uniqueOidList,
    oidHints,
    seedFactsCache.size > 0 ? seedFactsCache : null,
  );
  const missingVaultOids = [...vaultOidsNeeded].filter((oid) => !vaultSizeByOid.has(oid)).sort();
  if (missingVaultOids.length > 0) {
    const fetchedSizes = batchReadBlobSizesByOid(TARGET_REPO, missingVaultOids);
    for (const [oid, sz] of fetchedSizes.entries()) vaultSizeByOid.set(oid, sz);
  }

  // 3. Persistent incremental state across commits (O(commits * touched_files) instead of O(commits * files)!).
  let prevCapsById = new Map();
  let prevFilesById = new Map();

  if (incrementalMode && priorFrames.length > 0) {
    const replayed = validatedBaseReplay ?? replayExistingFramesToMaps(priorFrames);
    prevCapsById = replayed.capsById;
    prevFilesById = replayed.filesById;
  }

  let runningHistory;
  let baselineHistoryWalked = false;
  if (canReuseHistoryCache) {
    runningHistory = validatedCacheHistory;
  } else if (seedCommitSha) {
    runningHistory = parseGitHistoryNoRenames(TARGET_REPO, seedCommitSha).stats;
    baselineHistoryWalked = true;
  } else {
    runningHistory = new Map();
  }

  // Live structural sets + lightweight reverse indexes so intermediate frames stay 100% consistent without deferring updates to HEAD (F-5).
  const liveCodePathSet = new Set();
  const liveTestPaths = new Set();
  const liveManifestPaths = new Set();
  const liveSpecSlugs = new Set();
  const liveVaultMembers = new Map(); // vaultId -> Set<path>
  const vaultMetaById = new Map();
  const liveSecretPaths = new Set();
  const liveKeptCodeAndDoc = new Map(); // path -> { meta, oid, facts }
  const codePathsByBucket = new Map(); // bucketKey -> Set<path>
  const codePathsByStem = new Map(); // stemKey -> Set<path>
  // Unified typed candidate-path invalidation index (`Codex E1 + Simpl #5`, `Claude Blocker + Simpl #1`):
  // every resolved code or test file records every candidate path / Python module key / Go package dir
  // probed up to and including its winning match via `@syzygy/orrery-core`'s `resolveFileImportsWithWatchlist`.
  const watchersByPath = new Map(); // candidatePath -> Set<watcherFilePath>
  const watchersByPyModule = new Map(); // pyModuleKey -> Set<watcherFilePath>
  const watchersByGoDir = new Map(); // goDir -> Set<watcherFilePath>
  const watchStateByFile = new Map(); // watcherFilePath -> { paths, pyModules, goDirs }
  const testImportersByTarget = new Map(); // targetPath -> Set<testPath>
  const pathsByHeaderSpec = new Map(); // specSlug -> Set<path>
  let liveCodeFilesCount = 0;
  let liveCodeLoc = 0;

  const addSetMap = (map, key, val) => {
    let s = map.get(key);
    if (!s) { s = new Set(); map.set(key, s); }
    s.add(val);
  };
  const delSetMap = (map, key, val) => {
    const s = map.get(key);
    if (!s) return;
    s.delete(val);
    if (s.size === 0) map.delete(key);
  };
  const clearFileWatchers = (filePath) => {
    const prev = watchStateByFile.get(filePath);
    if (!prev) return;
    for (const p of prev.paths) delSetMap(watchersByPath, p, filePath);
    for (const m of prev.pyModules) delSetMap(watchersByPyModule, m, filePath);
    for (const d of prev.goDirs) delSetMap(watchersByGoDir, d, filePath);
    watchStateByFile.delete(filePath);
  };
  const setFileWatchers = (filePath, resolved) => {
    clearFileWatchers(filePath);
    if (
      resolved.watchedPaths.length === 0 &&
      resolved.watchedPyModules.length === 0 &&
      resolved.watchedGoDirs.length === 0
    ) {
      return;
    }
    for (const p of resolved.watchedPaths) addSetMap(watchersByPath, p, filePath);
    for (const m of resolved.watchedPyModules) addSetMap(watchersByPyModule, m, filePath);
    for (const d of resolved.watchedGoDirs) addSetMap(watchersByGoDir, d, filePath);
    watchStateByFile.set(filePath, {
      paths: resolved.watchedPaths,
      pyModules: resolved.watchedPyModules,
      goDirs: resolved.watchedGoDirs,
    });
  };
  const triggerWatchersForChangedPath = (changedPath, dirtyCodeOut, dirtyTestOut) => {
    const notify = (set) => {
      if (!set) return;
      for (const watcher of set) {
        if (liveTestPaths.has(watcher)) dirtyTestOut.add(watcher);
        else if (liveKeptCodeAndDoc.has(watcher)) dirtyCodeOut.add(watcher);
      }
    };
    notify(watchersByPath.get(changedPath));
    if (changedPath.endsWith('.py')) {
      for (const mod of pyModuleKeysForPath(changedPath)) {
        notify(watchersByPyModule.get(mod));
      }
    } else if (changedPath.endsWith('.go') && !changedPath.endsWith('_test.go')) {
      const idx = changedPath.lastIndexOf('/');
      const dir = idx === -1 ? '' : changedPath.slice(0, idx);
      notify(watchersByGoDir.get(dir));
    }
  };
  const testBucketKeyFor = (pm) => {
    if (pm.rustLoc) return `rs:${pm.rustLoc.crateDir}`;
    if (pm.language === 'rust') {
      const tm = /^(?:(.+)\/)?tests\/(.+)\.rs$/u.exec(pm.path);
      return tm ? `rs:${tm[1] ?? ''}` : null;
    }
    if (pm.language === 'typescript' || pm.language === 'javascript') return `ts:${pm.crateOrGroup}`;
    if (pm.language === 'python') return `py:${pm.crateOrGroup}`;
    if (pm.language === 'go') return `go:${pm.dir}`;
    return null;
  };
  const codeStemKeysFor = (pm) => {
    if (pm.rustLoc) {
      const rel = pm.rustLoc.relInsideSrc;
      const stem = rel.split('/').pop().replace(/\.rs$/u, '');
      const keys = [`rs:${pm.rustLoc.crateDir}:${stem}`];
      const topModMatch = /^([^/]+)(?:\/mod)?\.rs$/u.exec(rel);
      if (topModMatch) {
        const topKey = `rs:${pm.rustLoc.crateDir}:mod:${topModMatch[1]}`;
        if (!keys.includes(topKey)) keys.push(topKey);
      }
      return keys;
    }
    if (pm.language === 'typescript' || pm.language === 'javascript') {
      const stem = pm.base.replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').toLowerCase();
      return [`ts:${pm.crateOrGroup}:${stem}`];
    }
    if (pm.language === 'python') {
      const stem = pm.base.replace(/\.py$/iu, '').toLowerCase();
      return [`py:${pm.crateOrGroup}:${stem}`];
    }
    if (pm.language === 'go') {
      const stem = pm.base.replace(/\.go$/iu, '');
      return [`go:${pm.dir}:${stem}`];
    }
    return [];
  };
  const getTsSpecifiersFor = (pm, facts) =>
    /\.[jt]sx$/iu.test(pm.path) ? (facts.tsxSpecifiers ?? facts.tsSpecifiers) : facts.tsSpecifiers;
  const isParseFailedFor = (pm, facts) => {
    if (!facts) return false;
    if (pm.language === 'rust') return facts.rustParseFailed === true;
    if (pm.language === 'typescript' || pm.language === 'javascript') {
      return /\.[jt]sx$/iu.test(pm.path) ? facts.tsxParseFailed === true : facts.tsParseFailed === true;
    }
    if (pm.language === 'python') return facts.pyParseFailed === true;
    if (pm.language === 'go') return facts.goParseFailed === true;
    return false;
  };
  const buildFileImportFactsArg = (pm, facts) => ({
    rustSpecs: facts.rustSpecs,
    tsSpecifiers: getTsSpecifiersFor(pm, facts),
    pySpecs: facts.pySpecs,
    goImportPaths: facts.goImports,
  });

  const baseIdOwners = new Map();
  const collidingBaseIds = new Set();
  const trackBaseIdAdd = (path) => {
    const base = fileIdAllocator.baseIdForPath(path);
    let owners = baseIdOwners.get(base);
    if (!owners) {
      owners = new Set();
      baseIdOwners.set(base, owners);
    }
    owners.add(path);
    if (owners.size > 1) collidingBaseIds.add(base);
  };
  const trackBaseIdRemove = (path) => {
    const base = fileIdAllocator.baseIdForPath(path);
    const owners = baseIdOwners.get(base);
    if (!owners) return;
    owners.delete(path);
    if (owners.size <= 1) collidingBaseIds.delete(base);
    if (owners.size === 0) baseIdOwners.delete(base);
  };

  const removePathFromLiveSets = (path) => {
    const pm = getPathMeta(path);
    liveSecretPaths.delete(path);
    if (pm.vault) {
      const members = liveVaultMembers.get(pm.vault.id);
      if (members) {
        members.delete(path);
        if (members.size === 0) liveVaultMembers.delete(pm.vault.id);
      }
    }
    if (pm.isManifest) liveManifestPaths.delete(path);
    if (pm.specSlug) liveSpecSlugs.delete(pm.specSlug);
    if (liveCodePathSet.delete(path)) {
      liveTestPaths.delete(path);
    }
    clearFileWatchers(path);
    const prevKept = liveKeptCodeAndDoc.get(path);
    if (prevKept) {
      if (prevKept.meta.role === 'code') {
        liveCodeFilesCount -= 1;
        liveCodeLoc -= prevKept.facts.lineCount || 0;
        const bk = testBucketKeyFor(prevKept.meta);
        if (bk) delSetMap(codePathsByBucket, bk, path);
        for (const sk of codeStemKeysFor(prevKept.meta)) delSetMap(codePathsByStem, sk, path);
      }
      for (const slug of prevKept.facts.headerSpecs) delSetMap(pathsByHeaderSpec, slug, path);
      liveKeptCodeAndDoc.delete(path);
      trackBaseIdRemove(path);
    }
  };

  const addPathToLiveSets = (path, oid) => {
    const pm = getPathMeta(path);
    if (pm.isSecret) {
      liveSecretPaths.add(path);
      return;
    }
    if (pm.vault) {
      if (!vaultMetaById.has(pm.vault.id)) vaultMetaById.set(pm.vault.id, pm.vault);
      let members = liveVaultMembers.get(pm.vault.id);
      if (!members) {
        members = new Set();
        liveVaultMembers.set(pm.vault.id, members);
      }
      members.add(path);
      return;
    }
    if (pm.isManifest) liveManifestPaths.add(path);
    if (pm.specSlug) liveSpecSlugs.add(pm.specSlug);
    if (pm.role === null) return;
    const facts = parsedCache.get(oid);
    if (!facts || facts.binaryOrSecret) {
      liveSecretPaths.add(path);
      return;
    }
    const keptEntry = { meta: pm, oid, facts };
    liveKeptCodeAndDoc.set(path, keptEntry);
    trackBaseIdAdd(path);
    for (const slug of facts.headerSpecs) addSetMap(pathsByHeaderSpec, slug, path);
    if (pm.role === 'code') {
      liveCodePathSet.add(path);
      liveCodeFilesCount += 1;
      liveCodeLoc += facts.lineCount || 0;
      const bk = testBucketKeyFor(pm);
      if (bk) addSetMap(codePathsByBucket, bk, path);
      for (const sk of codeStemKeysFor(pm)) addSetMap(codePathsByStem, sk, path);
    } else if (pm.role === 'test') {
      liveCodePathSet.add(path);
      liveTestPaths.add(path);
    }
  };

  // Seed live sets from initial liveTree (incremental or bounded anchor).
  for (const [p, entry] of liveTree.entries()) {
    addPathToLiveSets(p, entry.oid);
  }

  let importIndex = null;
  let importIndexDirty = true;
  let testIndexNeedsFullRebuild = true;
  let specsDirty = true;

  let curCapsById = new Map(prevCapsById);
  let safeCapSlugs = new Set(curCapsById.keys());

  // Ref-counted O(1) incremental test-linkage index (avoids scanning thousands of test files on every commit!).
  // Returns true ONLY when the refcount crosses 0 <-> >0 so we only invalidate affected code files on real transitions!
  const incMap = (map, key, delta) => {
    const prev = map.get(key) ?? 0;
    const next = prev + delta;
    if (next <= 0) map.delete(key);
    else map.set(key, next);
    return (prev === 0 && next > 0) || (prev > 0 && next <= 0);
  };
  const incNested = (outer, outerKey, innerKey, delta) => {
    let inner = outer.get(outerKey);
    if (!inner) {
      if (delta <= 0) return false;
      inner = new Map();
      outer.set(outerKey, inner);
    }
    const crossed = incMap(inner, innerKey, delta);
    if (inner.size === 0) outer.delete(outerKey);
    return crossed;
  };
  const markBucketDirty = (bucketKey, dirtyOut) => {
    if (!dirtyOut) return;
    const s = codePathsByBucket.get(bucketKey);
    if (s) for (const cp of s) dirtyOut.add(cp);
  };
  const markStemDirty = (stemKey, dirtyOut) => {
    if (!dirtyOut) return;
    const s = codePathsByStem.get(stemKey);
    if (s) for (const cp of s) dirtyOut.add(cp);
  };

  let testLinkageState = null;
  const testContributionByPath = new Map();
  const dirtyTestPaths = new Set();

  const createEmptyTestLinkageState = () => ({
    crateTestCount: new Map(),
    directTestImportStems: new Map(), // crateDir -> Map<stem, count>
    testFileStems: new Map(), // crateDir -> Map<stem, count>
    tsJsDirectImportedPaths: new Map(), // targetPath -> count
    tsJsTestStemsByGroup: new Map(), // group -> Map<stem, count>
    tsJsTestCountByGroup: new Map(), // group -> count
    pyDirectImportedPaths: new Map(), // targetPath -> count
    pyTestStemsByGroup: new Map(), // group -> Map<stem, count>
    pyTestCountByGroup: new Map(), // group -> count
    goTestStemsByDir: new Map(), // dir -> Map<stem, count>
    goTestCountByDir: new Map(), // dir -> count
  });

  const applyContributionDelta = (contrib, delta, dirtyBucketsOut, dirtyStemsOut, affectedTargets) => {
    if (!contrib || !testLinkageState) return;
    // Coalesce dirty bucket/stem keys once per commit instead of scanning entire buckets per test file (`Codex E6 + Simpl #9`)!
    if (contrib.kind === 'ts') {
      incMap(testLinkageState.tsJsTestCountByGroup, contrib.crateOrGroup, delta);
      if (delta !== 0) dirtyBucketsOut?.add(`ts:${contrib.crateOrGroup}`);
      if (contrib.stem && incNested(testLinkageState.tsJsTestStemsByGroup, contrib.crateOrGroup, contrib.stem, delta)) {
        dirtyStemsOut?.add(`ts:${contrib.crateOrGroup}:${contrib.stem}`);
      }
      for (const target of contrib.directTargets) {
        incMap(testLinkageState.tsJsDirectImportedPaths, target, delta);
        if (delta > 0) addSetMap(testImportersByTarget, target, contrib.path);
        else if (delta < 0) delSetMap(testImportersByTarget, target, contrib.path);
        if (delta !== 0 && affectedTargets) affectedTargets.add(target);
      }
    } else if (contrib.kind === 'py') {
      incMap(testLinkageState.pyTestCountByGroup, contrib.crateOrGroup, delta);
      if (delta !== 0) dirtyBucketsOut?.add(`py:${contrib.crateOrGroup}`);
      if (contrib.stem && incNested(testLinkageState.pyTestStemsByGroup, contrib.crateOrGroup, contrib.stem, delta)) {
        dirtyStemsOut?.add(`py:${contrib.crateOrGroup}:${contrib.stem}`);
      }
      for (const target of contrib.directTargets) {
        incMap(testLinkageState.pyDirectImportedPaths, target, delta);
        if (delta > 0) addSetMap(testImportersByTarget, target, contrib.path);
        else if (delta < 0) delSetMap(testImportersByTarget, target, contrib.path);
        if (delta !== 0 && affectedTargets) affectedTargets.add(target);
      }
    } else if (contrib.kind === 'go') {
      incMap(testLinkageState.goTestCountByDir, contrib.dir, delta);
      if (delta !== 0) dirtyBucketsOut?.add(`go:${contrib.dir}`);
      if (contrib.stem && incNested(testLinkageState.goTestStemsByDir, contrib.dir, contrib.stem, delta)) {
        dirtyStemsOut?.add(`go:${contrib.dir}:${contrib.stem}`);
      }
    } else if (contrib.kind === 'rs') {
      incMap(testLinkageState.crateTestCount, contrib.crateDir, delta);
      if (delta !== 0) dirtyBucketsOut?.add(`rs:${contrib.crateDir}`);
      if (contrib.stem && incNested(testLinkageState.testFileStems, contrib.crateDir, contrib.stem, delta)) {
        dirtyStemsOut?.add(`rs:${contrib.crateDir}:${contrib.stem}`);
      }
      for (const st of contrib.directStems) {
        if (incNested(testLinkageState.directTestImportStems, contrib.crateDir, st, delta)) {
          dirtyStemsOut?.add(`rs:${contrib.crateDir}:mod:${st}`);
        }
      }
    }
  };

  const computeTestContribution = (p, kept) => {
    const { meta: pm, facts } = kept;
    if (pm.language === 'typescript' || pm.language === 'javascript') {
      const stem = pm.base
        .replace(/\.(?:test|spec|bench)\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '')
        .replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '')
        .toLowerCase();
      let directTargets = [];
      if (importIndex && !isParseFailedFor(pm, facts)) {
        const res = resolveFileImportsWithWatchlist(p, pm.language, buildFileImportFactsArg(pm, facts), importIndex);
        directTargets = res.imports;
        setFileWatchers(p, res);
      } else {
        clearFileWatchers(p);
      }
      return { kind: 'ts', path: p, crateOrGroup: pm.crateOrGroup, stem, directTargets };
    }
    if (pm.language === 'python') {
      const rawStem = pm.base.replace(/\.py$/iu, '').toLowerCase().replace(/^test_/u, '').replace(/_test$/u, '');
      const stem = rawStem && rawStem !== 'conftest' ? rawStem : '';
      let directTargets = [];
      if (importIndex && !isParseFailedFor(pm, facts)) {
        const res = resolveFileImportsWithWatchlist(p, pm.language, buildFileImportFactsArg(pm, facts), importIndex);
        directTargets = res.imports;
        setFileWatchers(p, res);
      } else {
        clearFileWatchers(p);
      }
      return { kind: 'py', path: p, crateOrGroup: pm.crateOrGroup, stem, directTargets };
    }
    if (p.endsWith('_test.go')) {
      const stem = pm.base.slice(0, -'_test.go'.length);
      return { kind: 'go', path: p, dir: pm.dir, stem };
    }
    const tm = /^(?:(.+)\/)?tests\/(.+)\.rs$/u.exec(p);
    if (tm) {
      const crateDir = tm[1] ?? '';
      const declaredCrateKey = importIndex?.rustDeclaredNameByDir?.get(crateDir) ?? null;
      const fallbackSlug = (crateDir ? crateDir.split('/').pop() : PROJECT_ID)?.replaceAll('-', '_') ?? null;
      const crateKey = declaredCrateKey || fallbackSlug;
      const stem = tm[2].split('/').pop();
      const directStems = [];
      if (crateKey && facts.rustSpecs) {
        const prefix = `${crateKey}::`;
        for (const q of facts.rustSpecs.testQualifiedUses) {
          if (q.startsWith(prefix)) directStems.push(q.slice(prefix.length));
        }
      }
      return { kind: 'rs', path: p, crateDir, stem, directStems };
    }
    return null;
  };

  const rebuildImportIndex = () => {
    const manifestSourceEntries = [];
    for (const p of liveManifestPaths) {
      const entry = liveTree.get(p);
      if (!entry) continue;
      const f = parsedCache.get(entry.oid);
      if (!f || f.binaryOrSecret) continue;
      const pm = getPathMeta(p);
      if (pm.isCargo) {
        manifestSourceEntries.push({ path: p, cargoName: f.cargoName ?? null });
      } else if (pm.isGoMod && f.goModPath) {
        manifestSourceEntries.push({ path: p, goModPath: f.goModPath });
      } else if (pm.isPkgJson && f.pkgRaw) {
        manifestSourceEntries.push({ path: p, pkgRaw: f.pkgRaw });
      } else if (pm.isTsConfig && f.tsConfigRaw) {
        manifestSourceEntries.push({ path: p, tsConfigRaw: f.tsConfigRaw });
      }
    }

    const canonicalManifests = buildCanonicalObserverManifests(manifestSourceEntries, PROJECT_ID);
    importIndex = buildObserverImportIndex(liveCodePathSet, canonicalManifests);
    importIndexDirty = false;
  };

  const rebuildTestIndexFull = () => {
    if (importIndexDirty || !importIndex) rebuildImportIndex();
    testLinkageState = createEmptyTestLinkageState();
    testContributionByPath.clear();
    testImportersByTarget.clear();
    dirtyTestPaths.clear();
    for (const p of liveTestPaths) {
      const kept = liveKeptCodeAndDoc.get(p);
      if (!kept) continue;
      const contrib = computeTestContribution(p, kept);
      if (contrib) {
        testContributionByPath.set(p, contrib);
        applyContributionDelta(contrib, 1, null, null, null);
      }
    }
    testIndexNeedsFullRebuild = false;
  };

  const syncDirtyTestPaths = (dirtyPathsOut) => {
    if (testIndexNeedsFullRebuild || !testLinkageState) {
      rebuildTestIndexFull();
      return;
    }
    if (dirtyTestPaths.size === 0) return;
    const dirtyBuckets = new Set();
    const dirtyStems = new Set();
    for (const p of dirtyTestPaths) {
      const prev = testContributionByPath.get(p);
      if (prev) {
        applyContributionDelta(prev, -1, dirtyBuckets, dirtyStems, dirtyPathsOut);
        testContributionByPath.delete(p);
      }
      const kept = liveKeptCodeAndDoc.get(p);
      if (kept && kept.meta.role === 'test') {
        const next = computeTestContribution(p, kept);
        if (next) {
          testContributionByPath.set(p, next);
          applyContributionDelta(next, 1, dirtyBuckets, dirtyStems, dirtyPathsOut);
        }
      }
    }
    for (const bk of dirtyBuckets) markBucketDirty(bk, dirtyPathsOut);
    for (const sk of dirtyStems) markStemDirty(sk, dirtyPathsOut);
    dirtyTestPaths.clear();
  };

  const rebuildSpecs = () => {
    const unbuiltSlugs = new Set();
    const unbuiltEntry = liveTree.get('openspec/unbuilt');
    if (unbuiltEntry) {
      const f = parsedCache.get(unbuiltEntry.oid);
      if (f?.rawText) {
        for (const line of f.rawText.split(/\r?\n/u)) {
          const cl = line.trim().replace(/^#.*$/u, '').trim();
          if (!cl) continue;
          const slug = cl.split(/\s+/u)[0].replace(/^openspec\/specs\//u, '').replace(/\/.*$/u, '');
          if (slug) unbuiltSlugs.add(slug);
        }
      }
    }

    const nextSafe = new Set();
    for (const slug of [...liveSpecSlugs].sort()) {
      const specPath = `openspec/specs/${slug}/spec.md`;
      const entry = liveTree.get(specPath);
      const f = entry ? parsedCache.get(entry.oid) : null;
      if (!f || f.binaryOrSecret) continue;
      nextSafe.add(slug);
    }
    const nextCaps = new Map();
    for (const slug of [...nextSafe].sort()) {
      const specPath = `openspec/specs/${slug}/spec.md`;
      const entry = liveTree.get(specPath);
      const f = entry ? parsedCache.get(entry.oid) : null;
      const screenedTitle = screenTextFailClosed(f?.title || slug);
      const screenedSlug = screenTextFailClosed(slug);
      if (!screenedTitle.ok && !screenedSlug.ok) continue;
      const deps = (f?.allSpecs || []).filter((s) => s !== slug && nextSafe.has(s));
      nextCaps.set(slug, {
        id: slug,
        name: screenedTitle.ok ? screenedTitle.text : screenedSlug.text,
        declaredBy: specPath,
        ...(deps.length > 0 ? { dependsOn: deps } : {}),
        ...(unbuiltSlugs.has(slug) ? { unbuilt: true } : {}),
      });
    }
    safeCapSlugs = nextSafe;
    curCapsById = nextCaps;
    specsDirty = false;
  };

  const buildFileRecord = (kept) => {
    const { meta: pm, facts } = kept;
    const path = pm.path;
    const h = runningHistory.get(path);
    const commitCount = h?.commits ?? null;
    const lastEpoch = h?.lastEpoch ?? null;

    const capIds = [
      ...new Set([
        ...facts.headerSpecs.filter((s) => safeCapSlugs.has(s)),
        ...(pm.specSlug && safeCapSlugs.has(pm.specSlug) ? [pm.specSlug] : []),
      ]),
    ].sort();
    const specCitations = [...new Set([...capIds.map((s) => `openspec/specs/${s}`), ...(facts.reqCitations || [])])];
    // Propagate `parseFailed` on BOTH code and test files matching standalone `observe.mjs` (`Codex E5`).
    const parseFailed = (pm.role === 'code' || pm.role === 'test') && isParseFailedFor(pm, facts);

    let testLinkage = 'unknown';
    let hasPairedTest = null;
    let testFileCount = null;
    if (pm.role === 'code' && testLinkageState) {
      if (parseFailed) {
        testLinkage = 'unknown';
        hasPairedTest = null;
        testFileCount = null;
      } else if (pm.rustLoc) {
        const crateDir = pm.rustLoc.crateDir;
        const relInside = pm.rustLoc.relInsideSrc;
        const stem = relInside.split('/').pop().replace(/\.rs$/u, '');
        const topLevelModMatch = /^([^/]+)(?:\/mod)?\.rs$/u.exec(relInside);
        const topLevelMod = topLevelModMatch ? topLevelModMatch[1] : null;
        const ct = testLinkageState.crateTestCount.get(crateDir) ?? 0;
        if (facts.hasInlineTest) { testLinkage = 'inline'; hasPairedTest = true; testFileCount = Math.max(1, ct); }
        else if (topLevelMod && testLinkageState.directTestImportStems.get(crateDir)?.has(topLevelMod)) { testLinkage = 'direct-import'; hasPairedTest = true; testFileCount = ct; }
        else if (testLinkageState.testFileStems.get(crateDir)?.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = ct; }
        else if (ct > 0) { testLinkage = 'crate-tested'; hasPairedTest = true; testFileCount = ct; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (pm.language === 'typescript' || pm.language === 'javascript') {
        const grpTestCount = testLinkageState.tsJsTestCountByGroup.get(pm.crateOrGroup) ?? 0;
        const directImporters = testLinkageState.tsJsDirectImportedPaths.get(path) ?? 0;
        const stem = pm.base.replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').toLowerCase();
        if (directImporters > 0) { testLinkage = 'direct-import'; hasPairedTest = true; testFileCount = Math.max(directImporters, grpTestCount); }
        else if (testLinkageState.tsJsTestStemsByGroup.get(pm.crateOrGroup)?.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = Math.max(1, grpTestCount); }
        else if (grpTestCount > 0) { testLinkage = 'crate-tested'; hasPairedTest = true; testFileCount = grpTestCount; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (pm.language === 'python') {
        const stem = pm.base.replace(/\.py$/iu, '').toLowerCase();
        const grpTests = testLinkageState.pyTestCountByGroup.get(pm.crateOrGroup) ?? 0;
        const directImporters = testLinkageState.pyDirectImportedPaths.get(path) ?? 0;
        if (directImporters > 0) { testLinkage = 'direct-import'; hasPairedTest = true; testFileCount = Math.max(directImporters, grpTests); }
        else if (testLinkageState.pyTestStemsByGroup.get(pm.crateOrGroup)?.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = Math.max(1, grpTests); }
        else if (grpTests > 0) { testLinkage = 'crate-tested'; hasPairedTest = true; testFileCount = grpTests; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (pm.language === 'go') {
        const stem = pm.base.replace(/\.go$/iu, '');
        const dirTests = testLinkageState.goTestCountByDir.get(pm.dir) ?? 0;
        if (testLinkageState.goTestStemsByDir.get(pm.dir)?.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = Math.max(1, dirTests); }
        else if (dirTests > 0) { testLinkage = 'crate-tested'; hasPairedTest = true; testFileCount = dirTests; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (isTestLinkageObservedLanguage(pm.language)) {
        testLinkage = 'none'; hasPairedTest = false; testFileCount = 0;
      } else {
        testLinkage = 'unknown'; hasPairedTest = null; testFileCount = null;
      }
    }

    let imports = [];
    if (pm.role === 'code' && importIndex) {
      if (!parseFailed) {
        const resolved = resolveFileImportsWithWatchlist(
          path,
          pm.language,
          buildFileImportFactsArg(pm, facts),
          importIndex,
        );
        imports = resolved.imports;
        setFileWatchers(path, resolved);
      } else {
        clearFileWatchers(path);
      }
    }

    let declaredPlacements;
    if (PROJECT_ID === 'ontological' && capIds.length > 1) {
      const infraNames = new Set(['lib.rs', 'graph.rs', 'journal.rs', 'store.rs', 'commit.rs', 'engine.rs']);
      if (infraNames.has(pm.base)) declaredPlacements = ['shared-infrastructure'];
    }

    return {
      id: activeIdByPath.get(path) ?? fileIdAllocator.baseIdForPath(path),
      path,
      resourceKind: pm.role,
      language: pm.language,
      lineCount: facts.lineCount,
      sizeBytes: facts.sizeBytes,
      commitCount,
      lastEpoch,
      hasPairedTest,
      testFileCount,
      testLinkage,
      imports,
      capabilityIds: capIds,
      ...(declaredPlacements ? { declaredPlacements } : {}),
      ...(specCitations.length > 0 ? { specCitations } : {}),
      ...(parseFailed ? { parseFailed: true } : {}),
      mappingSource: pm.specSlug ? 'declared-map' : capIds.length > 0 ? 'header-citation' : 'unmapped',
      crateOrGroup: pm.crateOrGroup,
    };
  };

  const buildVaultRecord = (vaultId, fallbackEpoch) => {
    const members = liveVaultMembers.get(vaultId);
    if (!members || members.size === 0) return null;
    const meta = vaultMetaById.get(vaultId);
    let maxCommits = 0;
    let maxEpoch = 0;
    let totalSizeBytes = 0;
    let allSizesMeasured = true;
    for (const p of members) {
      const h = runningHistory.get(p);
      if (h) {
        if (h.commits > maxCommits) maxCommits = h.commits;
        if (h.lastEpoch > maxEpoch) maxEpoch = h.lastEpoch;
      }
      const treeEntry = liveTree.get(p);
      if (treeEntry && typeof treeEntry.size === 'number' && Number.isFinite(treeEntry.size) && treeEntry.size >= 0) {
        totalSizeBytes += treeEntry.size;
      } else {
        allSizesMeasured = false;
      }
    }
    return {
      id: meta.id,
      path: meta.path,
      resourceKind: 'vault',
      language: meta.language,
      lineCount: null,
      sizeBytes: allSizesMeasured ? totalSizeBytes : null,
      commitCount: maxCommits,
      lastEpoch: maxEpoch || fallbackEpoch,
      hasPairedTest: null,
      testFileCount: null,
      testLinkage: 'unknown',
      imports: [],
      capabilityIds: [],
      mappingSource: 'unmapped',
      crateOrGroup: meta.crateOrGroup,
      vaultMemberCount: members.size,
      vaultCategory: meta.category,
    };
  };

  // For bounded anchor mode (no priorFrames yet), materialize the full initial baseline on commit 0.
  let needFullMaterialize = boundedAnchorSha !== null && priorFrames.length === 0;

  // In incremental mode, seed importIndex, testLinkageState, and reverse import graph from the prior tree
  // BEFORE processing the first new commit so intermediate frames (isLatest === false) propagate deletions
  // and test-linkage changes immediately without waiting for HEAD (F-5).
  if (incrementalMode && priorFrames.length > 0) {
    rebuildSpecs();
    rebuildImportIndex();
    rebuildTestIndexFull();
    for (const kept of liveKeptCodeAndDoc.values()) {
      if (kept.meta.role === 'code' && !isParseFailedFor(kept.meta, kept.facts)) {
        const resolved = resolveFileImportsWithWatchlist(
          kept.meta.path,
          kept.meta.language,
          buildFileImportFactsArg(kept.meta, kept.facts),
          importIndex,
        );
        setFileWatchers(kept.meta.path, resolved);
      }
    }
  }

  // Active per-frame path -> ID map (`Claude R5 #6`, `Codex R5 F11`):
  // preserves RFC9-17 rename continuity when an explicit mapping targets a predecessor's natural ID
  // and enforces collision-free generated IDs across every commit frame!
  let activeIdByPath = new Map();
  if (incrementalMode && priorFrames.length > 0) {
    for (const rec of prevFilesById.values()) {
      if (rec && typeof rec.path === 'string' && rec.resourceKind !== 'vault' && typeof rec.id === 'string') {
        activeIdByPath.set(rec.path, rec.id);
      }
    }
  }

  const frames = [...priorFrames];

  for (let ci = 0; ci < commits.length; ci += 1) {
    const c = commits[ci];
    const isLatest = ci === commits.length - 1;
    const dirtyPaths = new Set();
    const dirtyVaultIds = new Set();
    const removedIds = new Set();
    const touchedCodeDocPaths = new Set();
    const safeTouched = new Set();
    let screenedInsertions = 0;
    let screenedDeletions = 0;

    for (const ch of c.rawChanges) {
      const pm = getPathMeta(ch.path);
      const prevKept = liveKeptCodeAndDoc.get(ch.path);
      const prevLines = prevKept?.facts?.lineCount ?? 0;

      // Update live tree & persistent sets incrementally.
      removePathFromLiveSets(ch.path);
      if (ch.status === 'D' || (ch.newMode !== '100644' && ch.newMode !== '100755')) {
        liveTree.delete(ch.path);
        if (prevKept) {
          touchedCodeDocPaths.add(ch.path);
        }
      } else {
        // Keep missing OID sizes as `null` (`Unknown`, VIS-2) instead of coercing unmeasured bytes to `0` (`Codex E10`).
        const knownSize = pm.vault ? (vaultSizeByOid.get(ch.newOid) ?? null) : undefined;
        liveTree.set(ch.path, { oid: ch.newOid, mode: ch.newMode, ...(knownSize !== undefined ? { size: knownSize } : {}) });
        addPathToLiveSets(ch.path, ch.newOid);
        if (prevKept || liveKeptCodeAndDoc.has(ch.path)) {
          touchedCodeDocPaths.add(ch.path);
        }
      }

      const nextKept = liveKeptCodeAndDoc.get(ch.path);
      const nextLines = nextKept?.facts?.lineCount ?? 0;

      // Unified candidate-path watchlist invalidation across ALL code and test additions/deletions
      // (replaces redundant reverse-import map with typed watchlists; `Codex E1 + E6`, `Claude Simpl #1`).
      if (pm.isManifest) {
        importIndexDirty = true;
        testIndexNeedsFullRebuild = true;
      } else if ((pm.role === 'code' || pm.role === 'test') && Boolean(prevKept) !== Boolean(nextKept)) {
        if (pm.language === 'go' && !ch.path.endsWith('_test.go')) {
          importIndexDirty = true;
        } else if (pm.language === 'python') {
          for (const mod of pyModuleKeysForPath(ch.path)) {
            const priorTarget = importIndex?.pyModuleToPath.get(mod);
            if (priorTarget) {
              const revTests = testImportersByTarget.get(priorTarget);
              if (revTests) for (const tp of revTests) dirtyTestPaths.add(tp);
            }
          }
          importIndexDirty = true;
        } else if (importIndex && !importIndexDirty) {
          if (nextKept) importIndex.allPathSet.add(ch.path);
          else importIndex.allPathSet.delete(ch.path);
        } else {
          importIndexDirty = true;
        }

        // Fire exact candidate-path / module / Go-dir watchers (covers both winning targets AND shadowing candidates
        // for code and test files in O(watchers) time).
        triggerWatchersForChangedPath(ch.path, dirtyPaths, dirtyTestPaths);

        const revTestImporters = testImportersByTarget.get(ch.path);
        if (revTestImporters) {
          for (const tp of revTestImporters) dirtyTestPaths.add(tp);
        }
      }
      if (pm.role === 'test') {
        dirtyTestPaths.add(ch.path);
      }
      if (pm.specSlug || ch.path === 'openspec/unbuilt') {
        specsDirty = true;
        if (pm.specSlug) {
          const citing = pathsByHeaderSpec.get(pm.specSlug);
          if (citing) {
            for (const cp of citing) dirtyPaths.add(cp);
          }
        }
      }
      if (pm.vault) {
        dirtyVaultIds.add(pm.vault.id);
      } else if (nextKept) {
        dirtyPaths.add(ch.path);
      } else if (prevKept) {
        removedIds.add(pm.id);
      }

      // Running commit history per touched path.
      const h = runningHistory.get(ch.path);
      if (!h) runningHistory.set(ch.path, { commits: 1, lastEpoch: c.epoch });
      else {
        h.commits += 1;
        if (c.epoch > h.lastEpoch) h.lastEpoch = c.epoch;
      }

      // SEC-5 screened commit provenance stats (zero secret leakage including deleted secret-content blobs; handles 'T' typechanges, F-7).
      if (!pm.isSecret) {
        const isScreenedKept = Boolean(prevKept || nextKept);
        const isNonSecretNonKept =
          !isScreenedKept &&
          pm.role === null &&
          (!ch.newOid || !parsedCache.get(ch.newOid)?.binaryOrSecret) &&
          (!ch.oldOid || !parsedCache.get(ch.oldOid)?.binaryOrSecret);
        if (isScreenedKept || isNonSecretNonKept) {
          safeTouched.add(ch.path);
          if (!prevKept && nextKept) {
            screenedInsertions += nextLines;
          } else if (prevKept && !nextKept) {
            screenedDeletions += prevLines;
          } else if (prevKept && nextKept) {
            const delta = nextLines - prevLines;
            if (delta > 0) screenedInsertions += delta;
            else if (delta < 0) screenedDeletions += -delta;
          }
        }
      }
    }

    // Synchronize frame-scoped file IDs AFTER all path additions/deletions in this commit (`Claude R5 #6`, `Codex R5 F11`):
    // O(touched) fast path when no explicit file-identities map or generated base-hash collision is active;
    // exact sorted 2-pass frame allocation whenever explicit mappings or hash collisions exist!
    if (fileIdAllocator.explicitIdByPath.size > 0 || collidingBaseIds.size > 0 || needFullMaterialize) {
      const nextIds = fileIdAllocator.allocateIdsForPaths(liveKeptCodeAndDoc.keys());
      for (const [p, oldId] of activeIdByPath.entries()) {
        const nextId = nextIds.get(p);
        if (nextId !== oldId) {
          removedIds.add(oldId);
          if (nextId !== undefined) dirtyPaths.add(p);
        }
      }
      for (const [p, nextId] of nextIds.entries()) {
        if (activeIdByPath.get(p) !== nextId) {
          dirtyPaths.add(p);
        }
      }
      activeIdByPath = nextIds;
    } else {
      for (const p of touchedCodeDocPaths) {
        const oldId = activeIdByPath.get(p);
        if (!liveKeptCodeAndDoc.has(p)) {
          if (oldId !== undefined) {
            removedIds.add(oldId);
            activeIdByPath.delete(p);
          }
        } else {
          const nextId = fileIdAllocator.baseIdForPath(p);
          if (oldId !== undefined && oldId !== nextId) {
            removedIds.add(oldId);
            dirtyPaths.add(p);
          }
          activeIdByPath.set(p, nextId);
        }
      }
    }

    // Lazily rebuild indexes only when needed (and always guarantee exactness on HEAD / full materialize).
    const manifestTriggeredFull = testIndexNeedsFullRebuild && !needFullMaterialize && !isLatest;
    if (specsDirty || needFullMaterialize) rebuildSpecs();
    if (importIndexDirty || needFullMaterialize || isLatest) rebuildImportIndex();
    if (needFullMaterialize || isLatest) rebuildTestIndexFull();
    else if (manifestTriggeredFull) {
      rebuildTestIndexFull();
      // Manifest changed (rare) -> refresh all kept code files in this frame so imports/tests stay consistent.
      for (const kp of liveKeptCodeAndDoc.keys()) dirtyPaths.add(kp);
    } else {
      syncDirtyTestPaths(dirtyPaths);
    }

    // Diff capabilities against previous frame.
    const capsUpsert = [];
    const capsRemove = [];
    for (const [id, cap] of curCapsById.entries()) {
      if (!capRecordEqual(prevCapsById.get(id), cap)) capsUpsert.push(cap);
    }
    for (const id of prevCapsById.keys()) {
      if (!curCapsById.has(id)) capsRemove.push(id);
    }
    if (capsUpsert.length > 0 || capsRemove.length > 0) {
      prevCapsById = new Map(curCapsById);
    }

    // Diff files: full exact scan ONLY on initial bounded frame or final HEAD frame; O(touched) on all intermediate commits!
    const upserts = [];
    const removes = [];

    if (needFullMaterialize || isLatest) {
      needFullMaterialize = false;
      const seenIds = new Set();
      for (const kept of liveKeptCodeAndDoc.values()) {
        const rec = buildFileRecord(kept);
        seenIds.add(rec.id);
        const patch = diffFileRecord(prevFilesById.get(rec.id), rec);
        if (patch !== null) {
          upserts.push(patch);
          prevFilesById.set(rec.id, rec);
        }
      }
      for (const vaultId of liveVaultMembers.keys()) {
        const rec = buildVaultRecord(vaultId, c.epoch);
        if (!rec) continue;
        seenIds.add(rec.id);
        const patch = diffFileRecord(prevFilesById.get(rec.id), rec);
        if (patch !== null) {
          upserts.push(patch);
          prevFilesById.set(rec.id, rec);
        }
      }
      for (const id of [...prevFilesById.keys()]) {
        if (!seenIds.has(id)) {
          removes.push(id);
          prevFilesById.delete(id);
        }
      }
    } else {
      const upsertedIds = new Set();
      for (const p of dirtyPaths) {
        const kept = liveKeptCodeAndDoc.get(p);
        if (!kept) continue;
        const rec = buildFileRecord(kept);
        upsertedIds.add(rec.id);
        const patch = diffFileRecord(prevFilesById.get(rec.id), rec);
        if (patch !== null) {
          upserts.push(patch);
          prevFilesById.set(rec.id, rec);
        }
      }
      for (const id of removedIds) {
        // Never remove an ID that transitioned seamlessly to a renamed/new owner in the same commit (`Claude R5 #6`)!
        if (upsertedIds.has(id)) continue;
        if (prevFilesById.has(id)) {
          removes.push(id);
          prevFilesById.delete(id);
        }
      }
      for (const vaultId of dirtyVaultIds) {
        const rec = buildVaultRecord(vaultId, c.epoch);
        if (!rec) {
          if (prevFilesById.has(vaultId)) {
            removes.push(vaultId);
            prevFilesById.delete(vaultId);
          }
        } else {
          const patch = diffFileRecord(prevFilesById.get(vaultId), rec);
          if (patch !== null) {
            upserts.push(patch);
            prevFilesById.set(vaultId, rec);
          }
        }
      }
    }

    // Canonicalize serialized delta ordering (`Codex R2-1 E6`) so cold and incremental frames match byte-for-byte!
    capsUpsert.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    capsRemove.sort();
    upserts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    removes.sort();

    const secretCount = liveSecretPaths.size;
    const frameTags = tagsBySha.get(c.sha) || [];
    frames.push({
      frameIndex: priorFrames.length + ci,
      commitNumber: c.index,
      sha: c.sha,
      shortSha: c.shortSha,
      epoch: c.epoch,
      iso: c.iso,
      day: c.day,
      author: c.author,
      subject: c.subject,
      insertions: screenedInsertions,
      deletions: screenedDeletions,
      filesTouched: safeTouched.size,
      codeFilesCount: liveCodeFilesCount,
      codeLoc: liveCodeLoc,
      specCount: curCapsById.size,
      isDayEnd: dayEndIndices.has(ci),
      isLatest,
      supersededBy: isLatest ? null : headShort,
      ...(frameTags.length > 0 ? { tags: frameTags } : {}),
      // SEC-5 / RFC6-27 / RFC9-29: disclose exact count only when >= 3; emit suppressed flag (never 1 vs 2) below 3 (`Codex D2`).
      ...(secretCount >= 3 ? { sealedSecretCount: secretCount } : secretCount > 0 ? { sealedSecretSuppressed: true } : {}),
      ...(capsUpsert.length > 0 ? { capsUpsert } : {}),
      ...(capsRemove.length > 0 ? { capsRemove } : {}),
      ...(upserts.length > 0 ? { upserts } : {}),
      ...(removes.length > 0 ? { removes } : {}),
    });
  }

  // If incremental advance exceeded `--max-commits`, slice the rolling window IN MEMORY (ZERO prior-history Git walks!; `Codex R5 E2`)
  // by materializing the exact accumulated state at the new window start frame `frames[dropCount]`.
  let finalFrames = frames;
  if (incrementalMode && MAX_COMMITS !== null && frames.length > MAX_COMMITS) {
    const dropCount = frames.length - MAX_COMMITS;
    const baseState = replayExistingFramesToMaps(frames.slice(0, dropCount + 1));
    const materializedCaps = [...baseState.capsById.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const materializedFiles = [...baseState.filesById.values()]
      .map((rec) => {
        const clean = { ...rec };
        if (clean.declaredPlacements === null) delete clean.declaredPlacements;
        return clean;
      })
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const newStartFrame = { ...frames[dropCount] };
    delete newStartFrame.capsRemove;
    delete newStartFrame.removes;
    if (materializedCaps.length > 0) newStartFrame.capsUpsert = materializedCaps;
    else delete newStartFrame.capsUpsert;
    if (materializedFiles.length > 0) newStartFrame.upserts = materializedFiles;
    else delete newStartFrame.upserts;
    finalFrames = [newStartFrame, ...frames.slice(dropCount + 1)].map((fr, idx) => ({
      ...fr,
      frameIndex: idx,
    }));
  }

  // Always derive aggregate upsert/remove counts directly from validated `finalFrames` (`Codex E4 + Simpl #3`).
  const totalUpserts = finalFrames.reduce((sum, fr) => sum + (Array.isArray(fr.upserts) ? fr.upserts.length : 0), 0);
  const totalRemoves = finalFrames.reduce((sum, fr) => sum + (Array.isArray(fr.removes) ? fr.removes.length : 0), 0);

  // Canonical declaredCommitRange rule: emit ONLY when older commits were omitted (`Codex R2-1 E6`).
  if (declaredCommitRange) {
    const omitted = Math.max(0, totalAvailableCommits - finalFrames.length);
    if (omitted > 0) {
      declaredCommitRange = {
        ...declaredCommitRange,
        totalAvailableCommits,
        capturedCommits: finalFrames.length,
        omittedOlderCommits: omitted,
      };
    } else {
      declaredCommitRange = null;
    }
  }

  // Record whether any retained vault had an unmeasured `sizeBytes: null` so a subsequent refresh
  // can converge historical frames once measurement recovers (`Codex R2-1 E4`).
  const hasUnmeasuredVaultSizes = finalFrames.some(
    (fr) => Array.isArray(fr.upserts) && fr.upserts.some((u) => u && u.sizeBytes === null),
  );

  // Self-verify replayed HEAD tree (paths AND exact blob OIDs) against independent `git ls-tree <headFull>` (Verification Rule #2, F-12).
  const expectedHeadEntries = parseLsTreeEntries(TARGET_REPO, headFull);
  const missingInReplay = [...expectedHeadEntries.keys()].filter((p) => !liveTree.has(p));
  const extraInReplay = [...liveTree.keys()].filter((p) => !expectedHeadEntries.has(p));
  const mismatchedOids = [...expectedHeadEntries.entries()]
    .filter(([p, meta]) => liveTree.has(p) && liveTree.get(p).oid !== meta.oid)
    .map(([p]) => p);
  if (missingInReplay.length > 0 || extraInReplay.length > 0 || mismatchedOids.length > 0) {
    throw new Error(
      `Replay parity check failed at HEAD: missing=${missingInReplay.length} (${missingInReplay.slice(0, 3).join(', ')}), extra=${extraInReplay.length} (${extraInReplay.slice(0, 3).join(', ')}), oidMismatch=${mismatchedOids.length} (${mismatchedOids.slice(0, 3).join(', ')})`,
    );
  }

  const output = {
    schemaVersion: 'map-timelapse/2.0',
    surfaceName: 'map',
    projectId: PROJECT_ID,
    projectName: PROJECT_NAME,
    repoWebUrl,
    headRevision: headShort,
    headFullSha: headFull,
    gitHistoryFidelity: curFidelity,
    shallowDigest,
    observationPolicyVersion: OBSERVATION_POLICY_VERSION,
    ...(hasUnmeasuredVaultSizes ? { hasUnmeasuredVaultSizes: true } : {}),
    lineDeltaBasis: 'net-file-growth-shrinkage',
    identityMapDigest,
    totalCommits: totalAvailableCommits,
    capturedCommits: finalFrames.length,
    ...(declaredCommitRange ? { declaredCommitRange } : {}),
    dayMilestoneCount: finalFrames.filter((f) => f.isDayEnd).length,
    totalDeltaUpserts: totalUpserts,
    totalDeltaRemoves: totalRemoves,
    frames: finalFrames,
  };
  output.datasetIntegritySha256 = computeTimelapseIntegritySha256(output);

  mkdirSync(dirname(OUT_FILE), { recursive: true });
  const serialized = JSON.stringify(output);
  const tmpPath = `${OUT_FILE}.tmp.${process.pid}`;
  writeFileSync(tmpPath, serialized, 'utf8');
  renameSync(tmpPath, OUT_FILE);

  if (WRITE_HISTORY_CACHE_PATH && shallowBoundary.ok) {
    // Persist SEC-5-screened history counters + non-secret live-tree OID parsed facts (`Codex E3`, `Claude R5 Writing A2`).
    const safeHistoryEntries = [];
    for (const [p, h] of runningHistory.entries()) {
      if (isSecretExcludedPath(p) || !screenTextFailClosed(p).ok) continue;
      safeHistoryEntries.push([p, h.commits, h.lastEpoch]);
    }
    const liveFactsByOid = Object.create(null);
    for (const entry of liveTree.values()) {
      const f = parsedCache.get(entry.oid);
      if (f && !f.binaryOrSecret) liveFactsByOid[entry.oid] = f;
    }
    writeHistoryCacheAtomic(WRITE_HISTORY_CACHE_PATH, {
      headFullSha: headFull,
      isShallow,
      shallowDigest,
      totalCommits: totalAvailableCommits,
      historyEntries: safeHistoryEntries,
      timelapseFactsByOid: liveFactsByOid,
    });
  }

  const parseFailureCount = [...prevFilesById.values()].filter((r) => r && r.parseFailed === true).length;

  console.log(
    JSON.stringify(
      {
        ok: true,
        schemaVersion: output.schemaVersion,
        incremental: incrementalMode,
        newCommits: commits.length,
        historyWalkedCommits: commits.length,
        baselineHistoryWalked,
        blobsReadCount,
        parseFailureCount,
        tagsUnavailable: !tagsResult.ok,
        shallowUnavailable: !shallowBoundary.ok,
        divergenceRebuilt,
        shallowDeepenedRebuilt,
        rollingWindowReanchored,
        headFullSha: headFull,
        shallowDigest,
        repoWebUrl,
        frames: finalFrames.length,
        totalCommits: totalAvailableCommits,
        declaredCommitRange,
        dayMilestones: output.dayMilestoneCount,
        uniqueBlobsParsed: uniqueOidList.length,
        totalDeltaUpserts: totalUpserts,
        totalDeltaRemoves: totalRemoves,
        elapsedMs: Date.now() - t0,
        bytes: Buffer.byteLength(serialized, 'utf8'),
        treeParityVerified: true,
        treeParityStatus: 'verified-against-ls-tree',
      },
      null,
      2,
    ),
  );
}

main();
