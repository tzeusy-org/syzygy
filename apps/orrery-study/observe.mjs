#!/usr/bin/env node
/**
 * Read-only, zero-execution Git snapshot observer for Orrery (SEC-3, SEC-4, SEC-5, VIS-2, VIS-7).
 *
 * Uses isolated Git commands (`ls-tree -r -z -l`, `cat-file --batch`,
 * `git log -m --first-parent --no-renames -z --name-only`) so the target repository
 * is NEVER mutated, hooks/config NEVER execute, and metrics are strictly pinned
 * to `evaluation.asOfInstant` (never wall-clock Date.now()).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  gitText,
  parseGitHistoryNoRenames,
  parseLsTreeEntries,
  safeExtractSourceImportAndTestFacts,
  streamGitBlobsBatch,
} from './lib/observer-common.mjs';

import {
  buildCanonicalObserverManifests,
  buildObserverImportIndex,
  classifyObservedFileRole,
  countLines,
  deriveObservedCrateOrGroup,
  detectUnclassifiableContent,
  formatSealedSecretDisclosure,
  hasSecretContent as coreHasSecretContent,
  isIgnoredObserverPath,
  isSecretExcludedPath,
  isTestLinkageObservedLanguage,
  languageForObservedPath,
  parseRustSourceLocation,
  resolveGoImports,
  resolvePythonImports,
  resolveRustImports,
  resolveTsImports,
  screenTextFailClosed,
  vaultGroupForObservedPath,
} from '../../packages/orrery-core/dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseObserveCliArgs(argv) {
  const pos = [];
  let rev = 'HEAD';
  let historyCachePath = null;
  let writeHistoryCachePath = null;
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--rev' && argv[i + 1]) {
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
    } else {
      pos.push(a);
    }
  }
  const targetRepo = pos[0] || (process.env.ORRERY_TARGET_REPO || '').trim();
  if (!targetRepo) {
    throw new Error('Usage: observe.mjs <repoPath> [outFile] [projectId] [projectName] [--rev <sha>] [--history-cache <path>] [--write-history-cache <path>] (or set ORRERY_TARGET_REPO).');
  }
  const wt = inspectGitWorkTree(targetRepo);
  const derivedName = basename(wt.realToplevel || resolve(targetRepo)) || 'repository';
  const derivedSlug = derivedName.toLowerCase().replace(/[^a-z0-9-]+/gu, '-').replace(/^-+|-+$/gu, '') || 'repository';
  return {
    targetRepo,
    outFile: pos[1] || resolve(__dirname, `snapshots/${derivedSlug}.json`),
    projectId: pos[2] || derivedSlug,
    projectName: pos[3] || derivedName,
    rev,
    historyCachePath,
    writeHistoryCachePath,
  };
}

const CLI = parseObserveCliArgs(process.argv);
const TARGET_REPO = CLI.targetRepo;
const OUT_FILE = CLI.outFile;
const PROJECT_ID = CLI.projectId;
const PROJECT_NAME = CLI.projectName;
const TARGET_REV = CLI.rev;
const HISTORY_CACHE_PATH = CLI.historyCachePath;
const WRITE_HISTORY_CACHE_PATH = CLI.writeHistoryCachePath;

// SEC-4 fail-closed containment: direct observer invocations must never write inside the target Git repo (`Codex E3`).
assertOutsideGitWorkTree(OUT_FILE, TARGET_REPO, 'observe.mjs');
if (WRITE_HISTORY_CACHE_PATH) {
  assertOutsideGitWorkTree(WRITE_HISTORY_CACHE_PATH, TARGET_REPO, 'observe.mjs');
}

// SEC-5 fail-closed screening for caller-supplied snapshot identity metadata before any repo read or file write.
if (!screenTextFailClosed(PROJECT_ID).ok || !screenTextFailClosed(PROJECT_NAME).ok) {
  console.error(
    JSON.stringify({
      ok: false,
      code: 'sec5-observer-metadata-secret-blocked',
      error: 'SEC-5 fail-closed: projectId or projectName failed secret screening.',
    }),
  );
  process.exit(1);
}

const MANIFEST_PATH_RE = /(?:^|\/)(?:Cargo\.toml|go\.mod|package\.json|tsconfig(?:\.[^/]+)?\.json)$/u;

function sha256(str) {
  return createHash('sha256').update(str, 'utf8').digest('hex');
}

// SEC-5 fail-closed path and content screening shared verbatim with @syzygy/orrery-core.
function isSecretPath(path) {
  return isSecretExcludedPath(path) || !screenTextFailClosed(path).ok;
}

function hasSecretContent(text) {
  return detectUnclassifiableContent(text).unclassifiable || coreHasSecretContent(text);
}

function isManifestPath(path) {
  return !isIgnoredObserverPath(path) && vaultGroupForObservedPath(path) === null && MANIFEST_PATH_RE.test(path);
}

function needsBlobRead(path) {
  if (isSecretPath(path)) return false;
  if (path === '.syzygy/map/file-identities.json' || path === 'openspec/unbuilt') return true;
  if (isIgnoredObserverPath(path)) return false;
  if (vaultGroupForObservedPath(path) !== null) return false;
  return classifyObservedFileRole(path) !== null || MANIFEST_PATH_RE.test(path);
}

function parseLsTree(repo, rev) {
  const entries = [];
  for (const [path, meta] of parseLsTreeEntries(repo, rev).entries()) {
    entries.push({ mode: meta.mode, oid: meta.oid, size: meta.size, path });
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return entries;
}

function readBlobsBatch(repo, entries, maxEntriesPerChunk = 1500) {
  const map = new Map();
  streamGitBlobsBatch(
    repo,
    entries,
    (entry, body) => {
      if (body !== null) map.set(entry.path, body);
    },
    maxEntriesPerChunk,
  );
  return map;
}

function decodeSafeUtf8(buf) {
  if (!buf || buf.includes(0)) return null;
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return null;
  }
  if (hasSecretContent(text)) return null;
  return text;
}

function parseSourceFileFacts(path, role, lang, text) {
  const topLines = extractTopHeaderLines(text, 50);
  const headerSpecs = [...new Set([...topLines.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)].map((m) => m[1]))].sort();
  const reqCitations = [...new Set([...text.matchAll(/\bREQ-[a-z0-9-]+-\d+\b/gu)].map((m) => m[0]))].slice(0, 8);
  const parsed = safeExtractSourceImportAndTestFacts(path, role, lang, text);
  return {
    binaryOrSecret: false,
    lineCount: countLines(text),
    headerSpecs,
    reqCitations,
    ...parsed,
  };
}

function main() {
  const t0 = Date.now();
  const fullRev = gitText(TARGET_REPO, ['rev-parse', '--verify', `${TARGET_REV}^{commit}`]).trim();
  const shortRev = fullRev.slice(0, 12);
  const asOfInstant = gitText(TARGET_REPO, ['show', '-s', '--no-show-signature', '--format=%cI', fullRev]).trim();
  const asOfEpoch = Number.parseInt(gitText(TARGET_REPO, ['show', '-s', '--no-show-signature', '--format=%ct', fullRev]).trim(), 10);
  const shallowBoundary = inspectShallowBoundary(TARGET_REPO, gitText);
  const isShallow = shallowBoundary.ok ? shallowBoundary.isShallow : null;
  const shallowDigest = shallowBoundary.ok ? shallowBoundary.shallowDigest : null;
  const treeEntries = parseLsTree(TARGET_REPO, fullRev);

  const prevCache = HISTORY_CACHE_PATH ? readHistoryCache(HISTORY_CACHE_PATH) : null;
  let incremental = false;
  let history;
  let historyWalkedCommits = 0;
  let totalCommits = 0;
  const cachedFactsByKey = new Map();

  if (
    shallowBoundary.ok &&
    prevCache &&
    Array.isArray(prevCache.historyEntries) &&
    prevCache.isShallow === isShallow &&
    prevCache.shallowDigest === shallowDigest &&
    typeof prevCache.totalCommits === 'number'
  ) {
    const seedHistory = new Map();
    for (const entry of prevCache.historyEntries) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && Number.isFinite(entry[1]) && Number.isFinite(entry[2])) {
        seedHistory.set(entry[0], { commits: entry[1], lastEpoch: entry[2] });
      }
    }
    if (prevCache.headFullSha === fullRev) {
      if (validateHistoryCacheCompleteness(seedHistory, treeEntries.map((e) => e.path), isSecretPath, prevCache.totalCommits)) {
        incremental = true;
        history = seedHistory;
        historyWalkedCommits = 0;
        totalCommits = prevCache.totalCommits;
      }
    } else {
      const adv = checkFirstParentAdvance(TARGET_REPO, prevCache.headFullSha, fullRev, gitText);
      if (adv.onFirstParent) {
        // Validate cached seed history against the SEED HEAD tree BEFORE merging the new delta
        // so a missing entry for a file touched in the next commit cannot slip through (`Codex R2-2 E2`)!
        let seedTreeValid = false;
        try {
          const seedTree = parseLsTreeEntries(TARGET_REPO, prevCache.headFullSha);
          seedTreeValid = validateHistoryCacheCompleteness(seedHistory, seedTree.keys(), isSecretPath, prevCache.totalCommits);
        } catch {
          seedTreeValid = false;
        }
        if (seedTreeValid) {
          const inc = parseGitHistoryNoRenames(TARGET_REPO, `${prevCache.headFullSha}..${fullRev}`, seedHistory);
          const nextTotal = prevCache.totalCommits + adv.newCommitCount;
          if (validateHistoryCacheCompleteness(inc.stats, treeEntries.map((e) => e.path), isSecretPath, nextTotal)) {
            incremental = true;
            history = inc.stats;
            historyWalkedCommits = inc.commitsWalked;
            totalCommits = nextTotal;
          }
        }
      }
    }
    if (incremental && prevCache.blobFactsByKey && typeof prevCache.blobFactsByKey === 'object') {
      for (const [k, v] of Object.entries(prevCache.blobFactsByKey)) {
        cachedFactsByKey.set(k, v);
      }
    }
  }

  if (!incremental) {
    const full = parseGitHistoryNoRenames(TARGET_REPO, fullRev);
    history = full.stats;
    historyWalkedCommits = full.commitsWalked;
    totalCommits = Number.parseInt(gitText(TARGET_REPO, ['rev-list', '--first-parent', '--count', fullRev]).trim(), 10);
  }
  const needsAlwaysRead = (p) =>
    p === '.syzygy/map/file-identities.json' ||
    p === 'openspec/unbuilt' ||
    /^openspec\/specs\/([^/]+)\/spec\.md$/u.test(p) ||
    isManifestPath(p);
  // Include JSX parse mode in the blob-fact cache key so identical bytes at `.ts` and `.tsx` paths
  // never alias incompatible parse results (`Codex R2-2 E4`).
  const factCacheKey = (entry, role, lang) => `${entry.oid}:${role}:${lang}:${/\.[jt]sx$/iu.test(entry.path) ? 1 : 0}`;

  const entriesToRead = [];
  for (const entry of treeEntries) {
    if (!needsBlobRead(entry.path)) continue;
    if (needsAlwaysRead(entry.path)) {
      entriesToRead.push(entry);
      continue;
    }
    const role = classifyObservedFileRole(entry.path);
    const lang = languageForObservedPath(entry.path);
    const key = role ? factCacheKey(entry, role, lang) : null;
    if (!key || !cachedFactsByKey.has(key)) {
      entriesToRead.push(entry);
    }
  }
  const blobMap = readBlobsBatch(TARGET_REPO, entriesToRead);
  const blobsReadCount = entriesToRead.length;

  // Discover Cargo crates, Go modules, workspace package.json entries, and tsconfig.json path aliases
  // through ONE shared canonical manifest normalizer (strict lexical order, declared names win over slugs, collisions omitted; `Codex E1 + Simpl #1`).
  const manifestSourceEntries = [];
  for (const entry of treeEntries) {
    if (!isManifestPath(entry.path)) continue;
    const text = decodeSafeUtf8(blobMap.get(entry.path));
    if (text === null) continue;
    if (/(?:^|\/)Cargo\.toml$/u.test(entry.path)) manifestSourceEntries.push({ path: entry.path, cargoRaw: text });
    else if (/(?:^|\/)go\.mod$/u.test(entry.path)) manifestSourceEntries.push({ path: entry.path, goModRaw: text });
    else if (/(?:^|\/)package\.json$/u.test(entry.path)) manifestSourceEntries.push({ path: entry.path, pkgRaw: text });
    else if (/(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(entry.path)) manifestSourceEntries.push({ path: entry.path, tsConfigRaw: text });
  }
  const canonicalManifests = buildCanonicalObserverManifests(manifestSourceEntries, PROJECT_ID);

  // Optional refactor-stable adapter identity map (`.syzygy/map/file-identities.json`) via shared collision-free allocator (`Codex E2`, `RFC9-17`).
  const idMapText = decodeSafeUtf8(blobMap.get('.syzygy/map/file-identities.json'));
  const fileIdAllocator = createFileIdAllocator(idMapText, isSecretPath, hasSecretContent);

  // Read openspec/unbuilt list if present.
  const unbuiltSlugs = new Set();
  const unbuiltBuf = blobMap.get('openspec/unbuilt');
  if (unbuiltBuf) {
    for (const line of unbuiltBuf.toString('utf8').split(/\r?\n/u)) {
      const cleaned = line.trim().replace(/^#.*$/u, '').trim();
      if (!cleaned) continue;
      const slug = cleaned.split(/\s+/u)[0].replace(/^openspec\/specs\//u, '').replace(/\/.*$/u, '');
      if (slug) unbuiltSlugs.add(slug);
    }
  }

  // Discover capabilities from openspec/specs/<slug>/spec.md (SEC-5 fail-closed).
  const capabilities = [];
  const capSlugs = new Set();
  const validSpecTexts = new Map();
  for (const entry of treeEntries) {
    const m = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(entry.path);
    if (!m) continue;
    const specPath = entry.path;
    if (isSecretPath(specPath)) continue;
    const text = decodeSafeUtf8(blobMap.get(specPath));
    if (text === null) continue;
    capSlugs.add(m[1]);
    validSpecTexts.set(m[1], text);
  }
  for (const slug of [...capSlugs].sort()) {
    const specPath = `openspec/specs/${slug}/spec.md`;
    const text = validSpecTexts.get(slug) ?? '';
    const titleMatch = /^#\s+(.+)$/mu.exec(text);
    const rawTitle = titleMatch ? titleMatch[1].replace(/\s+Specification$/iu, '').trim() : slug;
    const screenedTitle = screenTextFailClosed(rawTitle);
    const screenedSlug = screenTextFailClosed(slug);
    if (!screenedTitle.ok && !screenedSlug.ok) continue;
    const safeName = screenedTitle.ok ? screenedTitle.text : screenedSlug.text;
    const deps = new Set();
    for (const ref of text.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)) {
      if (ref[1] !== slug && capSlugs.has(ref[1])) deps.add(ref[1]);
    }
    capabilities.push({
      id: slug,
      name: safeName,
      declaredBy: specPath,
      ...(deps.size > 0 ? { dependsOn: [...deps].sort() } : {}),
      ...(unbuiltSlugs.has(slug) ? { unbuilt: true } : {}),
    });
  }

  // Screen & classify every tracked file first so import & test indexes operate strictly over non-secret paths.
  const secretExcludedPaths = [];
  const vaultBuckets = new Map();
  const keptEntries = [];
  const allCodePathSet = new Set();
  const nextFactsByKey = Object.create(null);

  for (const entry of treeEntries) {
    if (isSecretPath(entry.path)) {
      secretExcludedPaths.push(entry.path);
      continue;
    }

    const vault = vaultGroupForObservedPath(entry.path);
    if (vault !== null) {
      const hist = history.get(entry.path);
      const cur = vaultBuckets.get(vault.id);
      if (cur === undefined) {
        vaultBuckets.set(vault.id, {
          ...vault,
          count: 1,
          sizeBytes: entry.size,
          commits: hist?.commits ?? 0,
          lastEpoch: hist?.lastEpoch ?? asOfEpoch,
        });
      } else {
        cur.count += 1;
        cur.sizeBytes += entry.size;
        cur.commits = Math.max(cur.commits, hist?.commits ?? 0);
        if (hist && hist.lastEpoch > cur.lastEpoch) cur.lastEpoch = hist.lastEpoch;
      }
      continue;
    }

    const role = classifyObservedFileRole(entry.path);
    if (role === null) continue;

    const lang = languageForObservedPath(entry.path);
    const cacheKey = factCacheKey(entry, role, lang);
    let facts = cachedFactsByKey.get(cacheKey);
    if (!facts) {
      const text = decodeSafeUtf8(blobMap.get(entry.path));
      if (text === null) {
        // SEC-5 hygiene (`Claude R5 Writing A2`): never persist withheld/binary-or-secret OIDs to disk cache!
        secretExcludedPaths.push(entry.path);
        continue;
      }
      facts = parseSourceFileFacts(entry.path, role, lang, text);
    }
    if (facts.binaryOrSecret) {
      secretExcludedPaths.push(entry.path);
      continue;
    }
    nextFactsByKey[cacheKey] = facts;

    keptEntries.push({ entry, role, lang, facts });
    if (role === 'code' || role === 'test') allCodePathSet.add(entry.path);
  }

  // Build unified multi-language O(1) import index across Rust, TS/JS, Python, and Go.
  const importIndex = buildObserverImportIndex(allCodePathSet, canonicalManifests);

  // Build repo-agnostic multi-level static test linkage index across Rust, TS/JS, Python, and Go.
  const crateTestCount = new Map();
  const directTestImportStems = new Map();
  const testFileStems = new Map();
  const tsJsDirectImporterCountByPath = new Map();
  const tsJsTestStemsByGroup = new Map();
  const tsJsTestCountByGroup = new Map();
  const pyDirectImporterCountByPath = new Map();
  const pyTestStemsByGroup = new Map();
  const pyTestCountByGroup = new Map();
  const goTestStemsByDir = new Map();
  const goTestCountByDir = new Map();

  for (const { entry, role, facts } of keptEntries) {
    if (role !== 'test') continue;
    const p = entry.path;

    if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(p)) {
      const grp = deriveObservedCrateOrGroup(p);
      tsJsTestCountByGroup.set(grp, (tsJsTestCountByGroup.get(grp) ?? 0) + 1);
      const base = p.split('/').pop() ?? '';
      const stem = base
        .replace(/\.(?:test|spec|bench)\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '')
        .replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '')
        .toLowerCase();
      if (stem) {
        if (!tsJsTestStemsByGroup.has(grp)) tsJsTestStemsByGroup.set(grp, new Set());
        tsJsTestStemsByGroup.get(grp).add(stem);
      }
      if (facts.tsSpecifiers) {
        for (const target of resolveTsImports(p, facts.tsSpecifiers, importIndex)) {
          tsJsDirectImporterCountByPath.set(target, (tsJsDirectImporterCountByPath.get(target) ?? 0) + 1);
        }
      }
      continue;
    }

    if (/\.py$/iu.test(p)) {
      const grp = deriveObservedCrateOrGroup(p);
      pyTestCountByGroup.set(grp, (pyTestCountByGroup.get(grp) ?? 0) + 1);
      const base = (p.split('/').pop() ?? '').replace(/\.py$/iu, '').toLowerCase();
      const stem = base.replace(/^test_/u, '').replace(/_test$/u, '');
      if (stem && stem !== 'conftest') {
        if (!pyTestStemsByGroup.has(grp)) pyTestStemsByGroup.set(grp, new Set());
        pyTestStemsByGroup.get(grp).add(stem);
      }
      if (facts.pySpecs) {
        for (const target of resolvePythonImports(p, facts.pySpecs, importIndex)) {
          pyDirectImporterCountByPath.set(target, (pyDirectImporterCountByPath.get(target) ?? 0) + 1);
        }
      }
      continue;
    }

    if (p.endsWith('_test.go')) {
      const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
      const stem = (p.split('/').pop() ?? '').slice(0, -'_test.go'.length);
      goTestCountByDir.set(dir, (goTestCountByDir.get(dir) ?? 0) + 1);
      if (!goTestStemsByDir.has(dir)) goTestStemsByDir.set(dir, new Set());
      if (stem) goTestStemsByDir.get(dir).add(stem);
      continue;
    }

    const tm = /^(?:(.+)\/)?tests\/(.+)\.rs$/u.exec(p);
    if (!tm) continue;
    const crateDir = tm[1] ?? '';
    const declaredCrateKey = importIndex.rustDeclaredNameByDir?.get(crateDir) ?? null;
    const fallbackSlug = (crateDir ? crateDir.split('/').pop() : PROJECT_ID)?.replaceAll('-', '_') ?? null;
    const crateKey = declaredCrateKey || fallbackSlug;
    const stem = tm[2].split('/').pop();
    crateTestCount.set(crateDir, (crateTestCount.get(crateDir) ?? 0) + 1);
    if (!testFileStems.has(crateDir)) testFileStems.set(crateDir, new Set());
    testFileStems.get(crateDir).add(stem);
    if (!directTestImportStems.has(crateDir)) directTestImportStems.set(crateDir, new Set());
    if (crateKey && facts.rustSpecs) {
      const prefix = `${crateKey}::`;
      for (const q of facts.rustSpecs.testQualifiedUses) {
        if (q.startsWith(prefix)) {
          directTestImportStems.get(crateDir).add(q.slice(prefix.length));
        }
      }
    }
  }

  const files = [];
  const allocatedIdsByPath = fileIdAllocator.allocateIdsForPaths(keptEntries.map((k) => k.entry.path));

  for (const { entry, role, lang, facts } of keptEntries) {
    const p = entry.path;
    const hist = history.get(p);
    const commitCount = hist?.commits ?? null;
    const lastCommitDaysAgo =
      hist !== undefined ? Math.max(0, Math.round((asOfEpoch - hist.lastEpoch) / 86400)) : null;

    // Extract deterministic openspec/specs/<slug> header citations (top 50 lines) + REQ-* IDs.
    const headerSpecs = new Set();
    for (const slug of facts.headerSpecs) {
      if (capSlugs.has(slug)) headerSpecs.add(slug);
    }
    const ownSpec = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(p);
    if (ownSpec && capSlugs.has(ownSpec[1])) {
      headerSpecs.add(ownSpec[1]);
    }

    const capIds = [...headerSpecs].sort();
    const specCitations = [...new Set([...capIds.map((s) => `openspec/specs/${s}`), ...facts.reqCitations])];
    const crateOrGroup = deriveObservedCrateOrGroup(p);

    // Multi-level static test linkage across Rust, TS/JS, Python, and Go; VIS-2 honest 'unknown' on parser failure or unsupported languages.
    let testLinkage = 'unknown';
    let hasPairedTest = null;
    let testFileCount = null;
    const rustLoc = parseRustSourceLocation(p);
    if (role === 'code') {
      if (facts.parseFailed === true) {
        testLinkage = 'unknown';
        hasPairedTest = null;
        testFileCount = null;
      } else if (rustLoc) {
        const crateDir = rustLoc.crateDir;
        const relInside = rustLoc.relInsideSrc;
        const stem = relInside.split('/').pop().replace(/\.rs$/u, '');
        // `demo::foo` strictly identifies top-level crate module `src/foo.rs` or `src/foo/mod.rs`,
        // NEVER an unrelated nested `src/bar/foo.rs` (`Codex E6`)!
        const topLevelModMatch = /^([^/]+)(?:\/mod)?\.rs$/u.exec(relInside);
        const topLevelMod = topLevelModMatch ? topLevelModMatch[1] : null;
        const crateTests = crateTestCount.get(crateDir) ?? 0;
        const hasInline = facts.hasInlineTest;
        const isDirectImport = Boolean(topLevelMod && directTestImportStems.get(crateDir)?.has(topLevelMod));
        const isStemPaired = testFileStems.get(crateDir)?.has(stem) ?? false;

        if (hasInline) {
          testLinkage = 'inline';
          hasPairedTest = true;
          testFileCount = Math.max(1, crateTests);
        } else if (isDirectImport) {
          testLinkage = 'direct-import';
          hasPairedTest = true;
          testFileCount = crateTests;
        } else if (isStemPaired) {
          testLinkage = 'stem-paired';
          hasPairedTest = true;
          testFileCount = crateTests;
        } else if (crateTests > 0) {
          testLinkage = 'crate-tested';
          hasPairedTest = true;
          testFileCount = crateTests;
        } else {
          testLinkage = 'none';
          hasPairedTest = false;
          testFileCount = 0;
        }
      } else if (lang === 'typescript' || lang === 'javascript') {
        const grpTestCount = tsJsTestCountByGroup.get(crateOrGroup) ?? 0;
        const directImporters = tsJsDirectImporterCountByPath.get(p) ?? 0;
        const stem = p.split('/').pop().replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').toLowerCase();
        if (directImporters > 0) {
          testLinkage = 'direct-import';
          hasPairedTest = true;
          testFileCount = Math.max(directImporters, grpTestCount);
        } else if (tsJsTestStemsByGroup.get(crateOrGroup)?.has(stem)) {
          testLinkage = 'stem-paired';
          hasPairedTest = true;
          testFileCount = Math.max(1, grpTestCount);
        } else if (grpTestCount > 0) {
          testLinkage = 'crate-tested';
          hasPairedTest = true;
          testFileCount = grpTestCount;
        } else {
          testLinkage = 'none';
          hasPairedTest = false;
          testFileCount = 0;
        }
      } else if (lang === 'python') {
        const stem = p.split('/').pop().replace(/\.py$/iu, '').toLowerCase();
        const grpTests = pyTestCountByGroup.get(crateOrGroup) ?? 0;
        const directImporters = pyDirectImporterCountByPath.get(p) ?? 0;
        if (directImporters > 0) {
          // Count distinct directly importing Python tests (never unrelated repo-wide tests; `Codex R2-2 E7`)!
          testLinkage = 'direct-import';
          hasPairedTest = true;
          testFileCount = Math.max(directImporters, grpTests);
        } else if (pyTestStemsByGroup.get(crateOrGroup)?.has(stem)) {
          testLinkage = 'stem-paired';
          hasPairedTest = true;
          testFileCount = Math.max(1, grpTests);
        } else if (grpTests > 0) {
          testLinkage = 'crate-tested';
          hasPairedTest = true;
          testFileCount = grpTests;
        } else {
          testLinkage = 'none';
          hasPairedTest = false;
          testFileCount = 0;
        }
      } else if (lang === 'go') {
        const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
        const stem = (p.split('/').pop() ?? '').replace(/\.go$/iu, '');
        const dirTests = goTestCountByDir.get(dir) ?? 0;
        if (goTestStemsByDir.get(dir)?.has(stem)) {
          testLinkage = 'stem-paired';
          hasPairedTest = true;
          testFileCount = Math.max(1, dirTests);
        } else if (dirTests > 0) {
          testLinkage = 'crate-tested';
          hasPairedTest = true;
          testFileCount = dirTests;
        } else {
          testLinkage = 'none';
          hasPairedTest = false;
          testFileCount = 0;
        }
      } else if (isTestLinkageObservedLanguage(lang)) {
        testLinkage = 'none';
        hasPairedTest = false;
        testFileCount = 0;
      } else {
        // VIS-2: unsupported test-convention language reports Unknown rather than fabricating untested ('none').
        testLinkage = 'unknown';
        hasPairedTest = null;
        testFileCount = null;
      }
    }

    // Unified static imports across Rust, TS/JS (relative + workspace + tsconfig aliases), Python, and Go.
    let imports = [];
    if (role === 'code') {
      if (lang === 'rust' && facts.rustSpecs) {
        imports = resolveRustImports(p, facts.rustSpecs, importIndex);
      } else if ((lang === 'typescript' || lang === 'javascript') && facts.tsSpecifiers) {
        imports = resolveTsImports(p, facts.tsSpecifiers, importIndex);
      } else if (lang === 'python' && facts.pySpecs) {
        imports = resolvePythonImports(p, facts.pySpecs, importIndex);
      } else if (lang === 'go' && facts.goImports) {
        imports = resolveGoImports(p, facts.goImports, importIndex);
      }
    }

    let declaredPlacements;
    if (PROJECT_ID === 'ontological' && capIds.length > 1) {
      const infraNames = new Set(['lib.rs', 'graph.rs', 'journal.rs', 'store.rs', 'commit.rs', 'engine.rs']);
      const base = p.split('/').pop();
      if (infraNames.has(base)) declaredPlacements = ['shared-infrastructure'];
    }

    files.push({
      id: allocatedIdsByPath.get(p) ?? fileIdAllocator.idForPath(p),
      path: p,
      resourceKind: role,
      language: lang,
      lineCount: facts.lineCount,
      sizeBytes: entry.size,
      commitCount,
      lastCommitDaysAgo,
      hasPairedTest,
      testFileCount,
      testLinkage,
      imports,
      capabilityIds: capIds,
      ...(declaredPlacements ? { declaredPlacements } : {}),
      ...(facts.parseFailed === true ? { parseFailed: true } : {}),
      mappingSource: ownSpec ? 'declared-map' : capIds.length > 0 ? 'header-citation' : 'unmapped',
      ...(specCitations.length > 0 ? { specCitations } : {}),
      crateOrGroup,
    });
  }

  // Emit collapsed Vault Parcels (RFC9-42/43).
  for (const vault of [...vaultBuckets.values()].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    files.push({
      id: vault.id,
      path: vault.path,
      resourceKind: 'vault',
      language: vault.language,
      lineCount: null,
      sizeBytes: vault.sizeBytes,
      commitCount: vault.commits,
      lastCommitDaysAgo: Math.max(0, Math.round((asOfEpoch - vault.lastEpoch) / 86400)),
      hasPairedTest: null,
      testFileCount: null,
      testLinkage: 'unknown',
      imports: [],
      capabilityIds: [],
      mappingSource: 'unmapped',
      crateOrGroup: vault.crateOrGroup,
      vaultMemberCount: vault.count,
      vaultCategory: vault.category,
    });
  }

  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const minThreshold = 3;
  const suppressedBelow = secretExcludedPaths.length > 0 && secretExcludedPaths.length < minThreshold;
  const salt = `orrery-eval-${shortRev}`;

  const snapshot = {
    schemaVersion: 'map-snapshot/1.0',
    surfaceName: 'map',
    projectId: PROJECT_ID,
    projectName: PROJECT_NAME,
    selfObservation: false,
    evaluation: {
      snapshotRevision: shortRev,
      snapshotFullSha: fullRev,
      capturedAt: asOfInstant,
      asOfInstant,
      sourceLabel: `read-only git snapshot (${PROJECT_ID}@${shortRev})`,
      freshness: 'fresh',
      gitHistoryFidelity: shallowBoundary.ok ? (isShallow ? 'shallow' : 'first-parent-no-renames') : 'unknown',
    },
    capabilities,
    files,
    secretExclusions: {
      sealedZoneCount: suppressedBelow ? 0 : secretExcludedPaths.length,
      minimumAggregationThreshold: minThreshold,
      suppressedBelowThreshold: suppressedBelow,
      excludedPathSalt: salt,
      excludedPathDigests: [],
    },
  };

  mkdirSync(dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');

  if (WRITE_HISTORY_CACHE_PATH && shallowBoundary.ok) {
    // SEC-5: exclude any secret path before persisting reusable O(newCommits) history counters!
    const safeHistoryEntries = [];
    for (const [p, h] of history.entries()) {
      if (isSecretPath(p)) continue;
      safeHistoryEntries.push([p, h.commits, h.lastEpoch]);
    }
    writeHistoryCacheAtomic(WRITE_HISTORY_CACHE_PATH, {
      headFullSha: fullRev,
      isShallow,
      shallowDigest,
      totalCommits,
      historyEntries: safeHistoryEntries,
      blobFactsByKey: nextFactsByKey,
    });
  }

  const codeCount = files.filter((f) => f.resourceKind === 'code').length;
  const testCount = files.filter((f) => f.resourceKind === 'test').length;
  const civicCount = files.filter((f) => f.resourceKind === 'spec' || f.resourceKind === 'ontology' || f.resourceKind === 'doc').length;
  const vaultCount = files.filter((f) => f.resourceKind === 'vault').length;
  const vaultTotal = files.reduce((s, f) => s + (f.vaultMemberCount ?? 0), 0);
  const importEdgeCount = files.reduce((s, f) => s + f.imports.length, 0);
  const parseFailureCount = files.filter((f) => f.parseFailed === true).length;

  console.log(
    JSON.stringify(
      {
        ok: true,
        repo: TARGET_REPO,
        revision: shortRev,
        observationPolicyVersion: OBSERVATION_POLICY_VERSION,
        headFullSha: fullRev,
        incremental,
        historyWalkedCommits,
        blobsReadCount,
        totalCommits,
        isShallow,
        shallowDigest,
        shallowUnavailable: !shallowBoundary.ok,
        asOfInstant,
        elapsedMs: Date.now() - t0,
        outFile: OUT_FILE,
        capabilities: capabilities.length,
        codeFiles: codeCount,
        testFiles: testCount,
        civicAnnexes: civicCount,
        vaultParcels: vaultCount,
        vaultCollapsedFiles: vaultTotal,
        staticImportEdges: importEdgeCount,
        parseFailureCount,
        secretDisclosure: formatSealedSecretDisclosure(secretExcludedPaths.length, minThreshold),
      },
      null,
      2,
    ),
  );
}

main();
