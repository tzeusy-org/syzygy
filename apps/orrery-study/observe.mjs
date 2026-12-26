#!/usr/bin/env node
/**
 * Read-only, zero-execution Git snapshot observer for Orrery (SEC-3, SEC-4, SEC-5, VIS-2, VIS-7).
 *
 * Uses isolated Git commands (`ls-tree -r -z -l`, `cat-file --batch`,
 * `git log -m --first-parent --no-renames -z --name-only`) so the target repository
 * is NEVER mutated, hooks/config NEVER execute, and metrics are strictly pinned
 * to `evaluation.asOfInstant` (never wall-clock Date.now()).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertOutsideGitWorkTree, inspectGitWorkTree } from './lib/path-guards.mjs';

import {
  buildObserverImportIndex,
  classifyObservedFileRole,
  deriveObservedCrateOrGroup,
  detectUnclassifiableContent,
  extractGoImportPaths,
  extractPythonImportSpecs,
  extractRustImportSpecs,
  extractTsImportSpecifiers,
  formatSealedSecretDisclosure,
  hasRustInlineTests,
  hasSecretContent as coreHasSecretContent,
  ISOLATED_GIT_CONFIG_ARGS,
  ISOLATED_GIT_ENV_OVERRIDES,
  isIgnoredObserverPath,
  isSecretExcludedPath,
  isTestLinkageObservedLanguage,
  languageForObservedPath,
  parseGoModModulePath,
  parsePackageJsonDecl,
  parseRustSourceLocation,
  parseTsConfigAliases,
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
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--rev' && argv[i + 1]) {
      rev = argv[i + 1].trim();
      if (!/^[0-9a-f]{7,64}$|^HEAD$/iu.test(rev)) {
        throw new Error(`Invalid --rev "${rev}": expected commit SHA or HEAD.`);
      }
      i += 1;
    } else {
      pos.push(a);
    }
  }
  const targetRepo = pos[0] || (process.env.ORRERY_TARGET_REPO || '').trim();
  if (!targetRepo) {
    throw new Error('Usage: observe.mjs <repoPath> [outFile] [projectId] [projectName] [--rev <sha>] (or set ORRERY_TARGET_REPO).');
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
  };
}

const CLI = parseObserveCliArgs(process.argv);
const TARGET_REPO = CLI.targetRepo;
const OUT_FILE = CLI.outFile;
const PROJECT_ID = CLI.projectId;
const PROJECT_NAME = CLI.projectName;
const TARGET_REV = CLI.rev;

// SEC-4 fail-closed containment: direct observer invocations must never write inside the target Git repo (`Codex E3`).
assertOutsideGitWorkTree(OUT_FILE, TARGET_REPO, 'observe.mjs');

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

const SANITIZED_ENV = {
  PATH: process.env.PATH || '/usr/bin:/bin',
  ...ISOLATED_GIT_ENV_OVERRIDES,
};

const MANIFEST_PATH_RE = /(?:^|\/)(?:Cargo\.toml|go\.mod|package\.json|tsconfig(?:\.[^/]+)?\.json)$/u;

function safeDirectoryArgs(repo) {
  const trimmed = String(repo || '').trim();
  if (!trimmed || trimmed === '*') return [];
  const lexical = resolve(trimmed);
  const dirs = new Set();
  try {
    dirs.add(realpathSync(lexical));
  } catch {
    // Keep lexical path when repo cannot be resolved.
  }
  dirs.add(lexical);
  const args = [];
  for (const dir of dirs) {
    if (dir && dir !== '*') {
      args.push('-c', `safe.directory=${dir}`);
    }
  }
  return args;
}

function gitBuf(repo, args, input) {
  return execFileSync('git', [...ISOLATED_GIT_CONFIG_ARGS, ...safeDirectoryArgs(repo), '-C', repo, ...args], {
    env: SANITIZED_ENV,
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
}

function gitText(repo, args) {
  return gitBuf(repo, args).toString('utf8');
}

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
  const buf = gitBuf(repo, ['ls-tree', '-r', '-z', '-l', rev]);
  const entries = [];
  let start = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] !== 0) continue;
    const rec = buf.subarray(start, i).toString('utf8');
    start = i + 1;
    if (!rec) continue;
    const tabIdx = rec.indexOf('\t');
    if (tabIdx === -1) continue;
    const meta = rec.slice(0, tabIdx).trim().split(/\s+/u);
    const path = rec.slice(tabIdx + 1);
    const mode = meta[0];
    const type = meta[1];
    const oid = meta[2];
    const size = meta[3] === '-' ? 0 : Number.parseInt(meta[3], 10);
    // Drop gitlinks (160000) and symlinks (120000) per SEC-3 / working-tree-free policy.
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) continue;
    entries.push({ mode, oid, size, path });
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return entries;
}

const MAX_CAT_FILE_BATCH_BYTES = 48 * 1024 * 1024;
const MAX_SINGLE_BLOB_BYTES = 32 * 1024 * 1024;

function readBlobsBatch(repo, entries, maxEntriesPerChunk = 1500) {
  if (entries.length === 0) return new Map();
  const map = new Map();
  let chunk = [];
  let chunkBytes = 0;

  const flushChunk = () => {
    if (chunk.length === 0) return;
    const input = chunk.map((e) => e.oid).join('\n') + '\n';
    const out = gitBuf(repo, ['cat-file', '--batch'], input);
    let offset = 0;
    for (const entry of chunk) {
      const nl = out.indexOf(0x0a, offset);
      if (nl === -1) break;
      const header = out.subarray(offset, nl).toString('utf8');
      offset = nl + 1;
      const parts = header.split(' ');
      if (parts[1] === 'missing') continue;
      const size = Number.parseInt(parts[2], 10);
      const body = out.subarray(offset, offset + size);
      offset += size + 1; // trailing newline
      map.set(entry.path, body);
    }
    chunk = [];
    chunkBytes = 0;
  };

  for (const entry of entries) {
    const est = Math.max(0, entry.size || 0) + 96;
    if (entry.size > MAX_SINGLE_BLOB_BYTES) {
      // Fail closed on giant >32 MiB blobs without blowing maxBuffer (treated as unclassifiable/excluded).
      continue;
    }
    if (chunk.length > 0 && (chunk.length >= maxEntriesPerChunk || chunkBytes + est > MAX_CAT_FILE_BATCH_BYTES)) {
      flushChunk();
    }
    chunk.push(entry);
    chunkBytes += est;
  }
  flushChunk();
  return map;
}

function parseGitHistoryNoRenames(repo, rev) {
  // Fast tree-only `--name-only` pass (10-50x faster than `--numstat` with bit-identical commit counts & epochs;
  // `--no-renames` prevents files from falsely reporting 0 commits).
  const buf = gitBuf(repo, ['log', '--no-show-signature', '-m', '--first-parent', '--no-renames', '-z', '--name-only', '--format=%x1e%ct%x00', rev]);
  const text = buf.toString('utf8');
  const stats = new Map(); // path -> { commits, lastEpoch }
  const chunks = text.split('\x1e');
  for (const chunk of chunks) {
    if (!chunk) continue;
    const tokens = chunk.split('\0');
    const epoch = Number.parseInt(tokens[0].trim(), 10);
    if (!Number.isFinite(epoch)) continue;
    const seenInCommit = new Set();
    for (let i = 1; i < tokens.length; i += 1) {
      const filePath = tokens[i].replace(/^\r?\n+/u, '');
      if (!filePath || seenInCommit.has(filePath)) continue;
      seenInCommit.add(filePath);
      const cur = stats.get(filePath);
      if (cur === undefined) {
        stats.set(filePath, { commits: 1, lastEpoch: epoch });
      } else {
        cur.commits += 1;
        if (epoch > cur.lastEpoch) cur.lastEpoch = epoch;
      }
    }
  }
  return stats;
}

function countLines(text) {
  if (!text) return 0;
  const lines = text.split(/\r?\n/u);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.length;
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

function main() {
  const t0 = Date.now();
  const fullRev = gitText(TARGET_REPO, ['rev-parse', '--verify', `${TARGET_REV}^{commit}`]).trim();
  const shortRev = fullRev.slice(0, 12);
  const asOfInstant = gitText(TARGET_REPO, ['show', '-s', '--no-show-signature', '--format=%cI', fullRev]).trim();
  const asOfEpoch = Number.parseInt(gitText(TARGET_REPO, ['show', '-s', '--no-show-signature', '--format=%ct', fullRev]).trim(), 10);
  let isShallow = false;
  try {
    isShallow = gitText(TARGET_REPO, ['rev-parse', '--is-shallow-repository']).trim() === 'true';
  } catch {
    isShallow = false;
  }

  const treeEntries = parseLsTree(TARGET_REPO, fullRev);
  const blobMap = readBlobsBatch(
    TARGET_REPO,
    treeEntries.filter((e) => needsBlobRead(e.path)),
  );
  const history = parseGitHistoryNoRenames(TARGET_REPO, fullRev);

  // Discover Cargo crates, Go modules, workspace package.json entries, and tsconfig.json path aliases (SEC-5 screened).
  const crateRootByName = new Map();
  const goModules = [];
  const workspacePackages = [];
  const tsPathAliases = [];

  for (const entry of treeEntries) {
    if (!isManifestPath(entry.path)) continue;
    const text = decodeSafeUtf8(blobMap.get(entry.path));
    if (text === null) continue;

    if (/(?:^|\/)Cargo\.toml$/u.test(entry.path)) {
      const crateDir = entry.path === 'Cargo.toml' ? '' : entry.path.slice(0, -'/Cargo.toml'.length);
      const dirSlug = crateDir ? crateDir.split('/').pop() : PROJECT_ID;
      const srcDir = crateDir ? `${crateDir}/src` : 'src';
      const nameMatch = /^\s*name\s*=\s*"([^"]+)"/mu.exec(text);
      const crateName = (nameMatch ? nameMatch[1] : dirSlug).replaceAll('-', '_');
      crateRootByName.set(crateName, srcDir);
      if (dirSlug) crateRootByName.set(dirSlug.replaceAll('-', '_'), srcDir);
    } else if (/(?:^|\/)go\.mod$/u.test(entry.path)) {
      const modPath = parseGoModModulePath(text);
      if (modPath) {
        const rootDir = entry.path === 'go.mod' ? '' : entry.path.slice(0, -'/go.mod'.length);
        goModules.push({ modulePath: modPath, rootDir });
      }
    } else if (/(?:^|\/)package\.json$/u.test(entry.path)) {
      const decl = parsePackageJsonDecl(entry.path, text);
      if (decl && decl.dir) workspacePackages.push(decl);
    } else if (/(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(entry.path)) {
      tsPathAliases.push(...parseTsConfigAliases(entry.path, text));
    }
  }

  // Optional refactor-stable adapter identity map (`.syzygy/map/file-identities.json`) so path renames preserve file.id (RFC9-17).
  const stableIdByPath = new Map();
  const idMapText = decodeSafeUtf8(blobMap.get('.syzygy/map/file-identities.json'));
  if (idMapText !== null) {
    try {
      const parsed = JSON.parse(idMapText);
      const entries = parsed && typeof parsed === 'object' ? (parsed.byPath ?? parsed) : null;
      if (entries && typeof entries === 'object') {
        const seenIds = new Set();
        const candidatePairs = Object.entries(entries).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
        for (const [p, fid] of candidatePairs) {
          if (typeof p !== 'string' || typeof fid !== 'string') continue;
          const trimmedId = fid.trim();
          if (!trimmedId || isSecretPath(p) || hasSecretContent(p) || hasSecretContent(trimmedId)) continue;
          if (seenIds.has(trimmedId)) continue;
          seenIds.add(trimmedId);
          stableIdByPath.set(p, trimmedId);
        }
      }
    } catch {
      // Malformed optional identity map falls back cleanly to path-hash IDs.
    }
  }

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

    const text = decodeSafeUtf8(blobMap.get(entry.path));
    if (text === null) {
      secretExcludedPaths.push(entry.path);
      continue;
    }

    keptEntries.push({ entry, role, text });
    if (role === 'code' || role === 'test') allCodePathSet.add(entry.path);
  }

  // Build unified multi-language O(1) import index across Rust, TS/JS, Python, and Go.
  const importIndex = buildObserverImportIndex(allCodePathSet, {
    rustCrates: crateRootByName,
    workspacePackages,
    tsPathAliases,
    goModules,
  });

  // Build repo-agnostic multi-level static test linkage index across Rust, TS/JS, Python, and Go.
  const crateTestCount = new Map();
  const directTestImportStems = new Map();
  const testFileStems = new Map();
  const tsJsDirectImportedPaths = new Set();
  const tsJsTestStemsByGroup = new Map();
  const tsJsTestCountByGroup = new Map();
  const pyDirectImportedPaths = new Set();
  const pyTestStemsByGroup = new Map();
  const pyTestCountByGroup = new Map();
  let pyTotalTestCount = 0;
  const goTestStemsByDir = new Map();
  const goTestCountByDir = new Map();

  for (const { entry, role, text } of keptEntries) {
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
      const specs = extractTsImportSpecifiers(text);
      for (const target of resolveTsImports(p, specs, importIndex)) {
        tsJsDirectImportedPaths.add(target);
      }
      continue;
    }

    if (/\.py$/iu.test(p)) {
      pyTotalTestCount += 1;
      const grp = deriveObservedCrateOrGroup(p);
      pyTestCountByGroup.set(grp, (pyTestCountByGroup.get(grp) ?? 0) + 1);
      const base = (p.split('/').pop() ?? '').replace(/\.py$/iu, '').toLowerCase();
      const stem = base.replace(/^test_/u, '').replace(/_test$/u, '');
      if (stem && stem !== 'conftest') {
        if (!pyTestStemsByGroup.has(grp)) pyTestStemsByGroup.set(grp, new Set());
        pyTestStemsByGroup.get(grp).add(stem);
      }
      const pySpecs = extractPythonImportSpecs(text);
      for (const target of resolvePythonImports(p, pySpecs, importIndex)) {
        pyDirectImportedPaths.add(target);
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
    const crateKey = crateDir ? crateDir.split('/').pop() : PROJECT_ID;
    const stem = tm[2].split('/').pop();
    crateTestCount.set(crateDir, (crateTestCount.get(crateDir) ?? 0) + 1);
    if (!testFileStems.has(crateDir)) testFileStems.set(crateDir, new Set());
    testFileStems.get(crateDir).add(stem);
    if (!directTestImportStems.has(crateDir)) directTestImportStems.set(crateDir, new Set());
    if (crateKey) {
      const rustSpecs = extractRustImportSpecs(text);
      const prefix = `${crateKey.replaceAll('-', '_')}::`;
      for (const q of rustSpecs.testQualifiedUses) {
        if (q.startsWith(prefix)) {
          directTestImportStems.get(crateDir).add(q.slice(prefix.length));
        }
      }
    }
  }

  const files = [];

  for (const { entry, role, text } of keptEntries) {
    const p = entry.path;
    const lang = languageForObservedPath(p);
    const hist = history.get(p);
    const commitCount = hist?.commits ?? null;
    const lastCommitDaysAgo =
      hist !== undefined ? Math.max(0, Math.round((asOfEpoch - hist.lastEpoch) / 86400)) : null;

    // Extract deterministic openspec/specs/<slug> header citations (top 50 lines) + REQ-* IDs.
    const topLines = text.split(/\r?\n/u).slice(0, 50).join('\n');
    const headerSpecs = new Set();
    for (const sm of topLines.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)) {
      if (capSlugs.has(sm[1])) headerSpecs.add(sm[1]);
    }
    const reqCitations = new Set();
    for (const rm of text.matchAll(/\bREQ-[a-z0-9-]+-\d+\b/gu)) {
      reqCitations.add(rm[0]);
    }
    const ownSpec = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(p);
    if (ownSpec && capSlugs.has(ownSpec[1])) {
      headerSpecs.add(ownSpec[1]);
    }

    const capIds = [...headerSpecs].sort();
    const specCitations = [...new Set([...capIds.map((s) => `openspec/specs/${s}`), ...[...reqCitations].slice(0, 8)])];
    const crateOrGroup = deriveObservedCrateOrGroup(p);

    // Multi-level static test linkage across Rust, TS/JS, Python, and Go; VIS-2 honest 'unknown' for unsupported languages.
    let testLinkage = 'unknown';
    let hasPairedTest = null;
    let testFileCount = null;
    const rustLoc = parseRustSourceLocation(p);
    if (role === 'code') {
      if (rustLoc) {
        const crateDir = rustLoc.crateDir;
        const stem = rustLoc.relInsideSrc.split('/').pop().replace(/\.rs$/u, '');
        const crateTests = crateTestCount.get(crateDir) ?? 0;
        const hasInline = hasRustInlineTests(text);
        const isDirectImport = directTestImportStems.get(crateDir)?.has(stem) ?? false;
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
        const stem = p.split('/').pop().replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').toLowerCase();
        if (tsJsDirectImportedPaths.has(p)) {
          testLinkage = 'direct-import';
          hasPairedTest = true;
          testFileCount = Math.max(1, grpTestCount);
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
        if (pyDirectImportedPaths.has(p)) {
          testLinkage = 'direct-import';
          hasPairedTest = true;
          testFileCount = Math.max(1, grpTests || pyTotalTestCount);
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
      if (lang === 'rust') {
        imports = resolveRustImports(p, extractRustImportSpecs(text), importIndex);
      } else if (lang === 'typescript' || lang === 'javascript') {
        imports = resolveTsImports(p, extractTsImportSpecifiers(text), importIndex);
      } else if (lang === 'python') {
        imports = resolvePythonImports(p, extractPythonImportSpecs(text), importIndex);
      } else if (lang === 'go') {
        imports = resolveGoImports(p, extractGoImportPaths(text), importIndex);
      }
    }

    let declaredPlacements;
    if (PROJECT_ID === 'ontological' && capIds.length > 1) {
      const infraNames = new Set(['lib.rs', 'graph.rs', 'journal.rs', 'store.rs', 'commit.rs', 'engine.rs']);
      const base = p.split('/').pop();
      if (infraNames.has(base)) declaredPlacements = ['shared-infrastructure'];
    }

    files.push({
      id: stableIdByPath.get(p) ?? `f:${sha256(p).slice(0, 10)}`,
      path: p,
      resourceKind: role,
      language: lang,
      lineCount: countLines(text),
      sizeBytes: entry.size,
      commitCount,
      lastCommitDaysAgo,
      hasPairedTest,
      testFileCount,
      testLinkage,
      imports,
      capabilityIds: capIds,
      ...(declaredPlacements ? { declaredPlacements } : {}),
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
      capturedAt: asOfInstant,
      asOfInstant,
      sourceLabel: `read-only git snapshot (${PROJECT_ID}@${shortRev})`,
      freshness: 'fresh',
      gitHistoryFidelity: isShallow ? 'shallow' : 'first-parent-no-renames',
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

  const codeCount = files.filter((f) => f.resourceKind === 'code').length;
  const testCount = files.filter((f) => f.resourceKind === 'test').length;
  const civicCount = files.filter((f) => f.resourceKind === 'spec' || f.resourceKind === 'ontology' || f.resourceKind === 'doc').length;
  const vaultCount = files.filter((f) => f.resourceKind === 'vault').length;
  const vaultTotal = files.reduce((s, f) => s + (f.vaultMemberCount ?? 0), 0);
  const importEdgeCount = files.reduce((s, f) => s + f.imports.length, 0);

  console.log(
    JSON.stringify(
      {
        ok: true,
        repo: TARGET_REPO,
        revision: shortRev,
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
        secretDisclosure: formatSealedSecretDisclosure(secretExcludedPaths.length, minThreshold),
      },
      null,
      2,
    ),
  );
}

main();
