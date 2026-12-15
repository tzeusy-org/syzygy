#!/usr/bin/env node
/**
 * Read-only, zero-execution Git snapshot observer for Orrery Study (SEC-3, SEC-4, SEC-5, VIS-7).
 *
 * Uses isolated Git commands (`ls-tree -r -z -l`, `cat-file --batch`,
 * `git log -m --first-parent --no-renames -z --numstat`) so the target repository
 * is NEVER mutated, hooks/config NEVER execute, and metrics are strictly pinned
 * to `evaluation.asOfInstant` (never wall-clock Date.now()).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  classifyObservedFileRole,
  deriveObservedCrateOrGroup,
  detectUnclassifiableContent,
  hasSecretContent as coreHasSecretContent,
  isIgnoredObserverPath,
  isSecretExcludedPath,
  languageForObservedPath,
  parseRustSourceLocation,
  screenTextFailClosed,
  vaultGroupForObservedPath,
} from '../../packages/orrery-core/dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const TARGET_REPO = process.argv[2] || '/home/orca/orca/projects/ontological/ontological';
const OUT_FILE = process.argv[3] || resolve(__dirname, 'snapshots/ontological.json');
const PROJECT_ID = process.argv[4] || 'ontological';
const PROJECT_NAME = process.argv[5] || 'Ontological';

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

const ISOLATED_GIT_ARGS = [
  '-c', 'core.fsmonitor=false',
  '-c', 'core.hooksPath=/dev/null',
  '-c', 'protocol.file.allow=never',
  '--no-optional-locks',
  '--no-replace-objects',
];

const SANITIZED_ENV = {
  PATH: process.env.PATH || '/usr/bin:/bin',
  HOME: '/nonexistent',
  LANG: 'C.UTF-8',
  LC_ALL: 'C.UTF-8',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
};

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
  return execFileSync('git', [...ISOLATED_GIT_ARGS, ...safeDirectoryArgs(repo), '-C', repo, ...args], {
    env: SANITIZED_ENV,
    input,
    maxBuffer: 128 * 1024 * 1024,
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

function needsBlobRead(path) {
  if (isSecretPath(path)) return false;
  if (path === '.syzygy/map/file-identities.json' || path === 'openspec/unbuilt') return true;
  if (isIgnoredObserverPath(path)) return false;
  if (vaultGroupForObservedPath(path) !== null) return false;
  return classifyObservedFileRole(path) !== null || /(?:^|\/)Cargo\.toml$/u.test(path);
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

function readBlobsBatch(repo, entries, chunkSize = 2000) {
  if (entries.length === 0) return new Map();
  const map = new Map();
  for (let start = 0; start < entries.length; start += chunkSize) {
    const chunk = entries.slice(start, start + chunkSize);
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
  }
  return map;
}

function parseGitHistoryNoRenames(repo, rev) {
  // V1 verified: `--no-renames` prevents 132/1,098 files from falsely reporting 0 commits.
  const buf = gitBuf(repo, ['log', '-m', '--first-parent', '--no-renames', '-z', '--numstat', '--format=%x1e%ct%x00', rev]);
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
      const tok = tokens[i];
      if (!tok) continue;
      // Numstat line: "<added>\t<deleted>\t<path>" (leading \n possible on first entry)
      const cleaned = tok.replace(/^\r?\n+/u, '');
      const m = /^(\d+|-)\t(\d+|-)\t(.+)$/u.exec(cleaned);
      if (!m) continue;
      const filePath = m[3];
      if (seenInCommit.has(filePath)) continue;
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
  // Match standard editor/wc line count (if trailing newline, drop last empty element).
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

function languageForPath(path) {
  return languageForObservedPath(path);
}

function vaultGroupForPath(path) {
  return vaultGroupForObservedPath(path);
}

function classifyRole(path) {
  return classifyObservedFileRole(path);
}

function stripRustComments(src) {
  // Strip line comments & block comments so commented-out `use` lines aren't counted.
  return src
    .replace(/\/\*[\s\S]*?\*\//gu, ' ')
    .replace(/\/\/[^\n]*/gu, ' ');
}

function expandRustUseTree(prefix, body) {
  // Expands simple nested `use a::{b, c::{d, e}, self}` into normalized module paths.
  const results = [];
  const trimmed = body.trim();
  const braceStart = trimmed.indexOf('{');
  if (braceStart === -1) {
    const clean = trimmed.replace(/\s+as\s+[A-Za-z0-9_]+$/u, '').trim();
    if (clean && clean !== '*') results.push(prefix ? `${prefix}::${clean}` : clean);
    return results;
  }
  const head = trimmed.slice(0, braceStart).replace(/::\s*$/u, '').trim();
  const fullPrefix = head ? (prefix ? `${prefix}::${head}` : head) : prefix;
  const braceEnd = trimmed.lastIndexOf('}');
  const inner = braceEnd > braceStart ? trimmed.slice(braceStart + 1, braceEnd) : trimmed.slice(braceStart + 1);
  // Split top-level commas respecting nested braces.
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(inner.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(inner.slice(start));
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    if (p === 'self') {
      if (fullPrefix) results.push(fullPrefix);
    } else if (p.includes('{')) {
      results.push(...expandRustUseTree(fullPrefix, p));
    } else {
      const clean = p.replace(/\s+as\s+[A-Za-z0-9_]+$/u, '').trim();
      if (clean && clean !== '*') results.push(fullPrefix ? `${fullPrefix}::${clean}` : clean);
    }
  }
  return results;
}

function extractRustImports(filePath, src, allPathSet, crateRootByName) {
  const loc = parseRustSourceLocation(filePath);
  if (!loc) return [];
  const relInsideSrc = loc.relInsideSrc;
  const crateSrcDir = loc.srcDir;
  const curDir = filePath.includes('/') ? filePath.slice(0, filePath.lastIndexOf('/')) : '';
  const cleaned = stripRustComments(src);
  const targets = new Set();

  const resolveModInDir = (baseDir, modName) => {
    const direct = `${baseDir}/${modName}.rs`;
    if (allPathSet.has(direct)) return direct;
    const nested = `${baseDir}/${modName}/mod.rs`;
    if (allPathSet.has(nested)) return nested;
    return null;
  };

  // 1. `mod foo;` declarations
  for (const modMatch of cleaned.matchAll(/\b(?:pub(?:\([^)]*\))?\s+)?mod\s+([a-zA-Z0-9_]+)\s*;/gu)) {
    const modName = modMatch[1];
    const hit = resolveModInDir(curDir, modName);
    if (hit && hit !== filePath) targets.add(hit);
    // Also check <stem>/<modName>.rs for non-mod.rs submodules
    const stem = relInsideSrc.replace(/\.rs$/u, '');
    if (stem !== 'lib' && stem !== 'main' && !stem.endsWith('/mod')) {
      const subHit = resolveModInDir(`${crateSrcDir}/${stem}`, modName);
      if (subHit && subHit !== filePath) targets.add(subHit);
    }
  }

  // 2. `use ...;` statements (including multi-line braces)
  for (const useMatch of cleaned.matchAll(/\b(?:pub(?:\([^)]*\))?\s+)?use\s+([\s\S]*?);/gu)) {
    const rawTree = useMatch[1].replace(/\s+/gu, ' ').trim();
    const expanded = expandRustUseTree('', rawTree);
    for (const item of expanded) {
      const segs = item.split('::').filter(Boolean);
      if (segs.length === 0) continue;
      if (segs[0] === 'crate' && segs.length >= 2) {
        const hit =
          resolveModInDir(crateSrcDir, segs[1]) ||
          (segs.length >= 3 ? resolveModInDir(`${crateSrcDir}/${segs[1]}`, segs[2]) : null);
        if (hit && hit !== filePath) targets.add(hit);
      } else if (segs[0] === 'super' && segs.length >= 2) {
        const parentDir = curDir.includes('/') ? curDir.slice(0, curDir.lastIndexOf('/')) : curDir;
        const hit =
          resolveModInDir(parentDir, segs[1]) ||
          resolveModInDir(curDir, segs[1]) ||
          (allPathSet.has(`${parentDir}/lib.rs`) ? `${parentDir}/lib.rs` : null);
        if (hit && hit !== filePath) targets.add(hit);
      } else if (crateRootByName.has(segs[0])) {
        const targetCrateDir = crateRootByName.get(segs[0]);
        let hit = null;
        if (segs.length >= 2) {
          hit = resolveModInDir(targetCrateDir, segs[1]);
        }
        if (hit === null && allPathSet.has(`${targetCrateDir}/lib.rs`)) {
          hit = `${targetCrateDir}/lib.rs`;
        }
        if (hit && hit !== filePath) targets.add(hit);
      }
    }
  }

  return [...targets].sort();
}

function extractTsRelativeSpecifiers(src) {
  const cleaned = stripRustComments(src);
  const specs = new Set();
  for (const m of cleaned.matchAll(/\b(?:import|export)\s+(?:[^'"\n]*?\s+from\s+)?['"](\.[^'"]+)['"]/gu)) {
    specs.add(m[1]);
  }
  return [...specs];
}

function resolveTsRelativeImports(filePath, specifiers, allPathSet) {
  const baseDir = filePath.includes('/') ? filePath.slice(0, filePath.lastIndexOf('/')) : '';
  const targets = new Set();
  for (const spec of specifiers) {
    const parts = (baseDir ? `${baseDir}/${spec}` : spec).split('/');
    const norm = [];
    for (const seg of parts) {
      if (!seg || seg === '.') continue;
      if (seg === '..') norm.pop();
      else norm.push(seg);
    }
    const rel = norm.join('/');
    const stripped = rel.replace(/\.(?:js|mjs|cjs|ts|tsx|jsx)$/u, '');
    const candidates = [
      rel,
      `${stripped}.ts`,
      `${stripped}.tsx`,
      `${stripped}.js`,
      `${stripped}.jsx`,
      `${stripped}/index.ts`,
      `${stripped}/index.tsx`,
      `${stripped}/index.js`,
    ];
    for (const cand of candidates) {
      if (cand !== filePath && allPathSet.has(cand)) {
        targets.add(cand);
        break;
      }
    }
  }
  return [...targets].sort();
}

function main() {
  const t0 = Date.now();
  const fullRev = gitText(TARGET_REPO, ['rev-parse', 'HEAD']).trim();
  const shortRev = fullRev.slice(0, 12);
  const asOfInstant = gitText(TARGET_REPO, ['show', '-s', '--format=%cI', 'HEAD']).trim();
  const asOfEpoch = Number.parseInt(gitText(TARGET_REPO, ['show', '-s', '--format=%ct', 'HEAD']).trim(), 10);

  const treeEntries = parseLsTree(TARGET_REPO, 'HEAD');
  const blobMap = readBlobsBatch(
    TARGET_REPO,
    treeEntries.filter((e) => needsBlobRead(e.path)),
  );
  const history = parseGitHistoryNoRenames(TARGET_REPO, 'HEAD');

  // Discover Cargo workspace crates under any Cargo.toml (core/*, crates/*, app/*, root).
  const crateRootByName = new Map();
  for (const entry of treeEntries) {
    if (isIgnoredObserverPath(entry.path) || !/(?:^|\/)Cargo\.toml$/u.test(entry.path)) continue;
    const crateDir = entry.path === 'Cargo.toml' ? '' : entry.path.slice(0, -'/Cargo.toml'.length);
    const dirSlug = crateDir ? crateDir.split('/').pop() : PROJECT_ID;
    const srcDir = crateDir ? `${crateDir}/src` : 'src';
    const text = (blobMap.get(entry.path) ?? Buffer.alloc(0)).toString('utf8');
    const nameMatch = /^\s*name\s*=\s*"([^"]+)"/mu.exec(text);
    const crateName = (nameMatch ? nameMatch[1] : dirSlug).replaceAll('-', '_');
    crateRootByName.set(crateName, srcDir);
    if (dirSlug) crateRootByName.set(dirSlug.replaceAll('-', '_'), srcDir);
  }

  // Optional refactor-stable adapter identity map (`.syzygy/map/file-identities.json`) so path renames preserve file.id (RFC9-17).
  // SEC-5: fail closed on NUL/binary bytes, secret content, secret paths, or duplicate IDs across paths.
  const stableIdByPath = new Map();
  const idMapBuf = blobMap.get('.syzygy/map/file-identities.json');
  if (idMapBuf && !idMapBuf.includes(0)) {
    const rawIdText = idMapBuf.toString('utf8');
    if (!hasSecretContent(rawIdText)) {
      try {
        const parsed = JSON.parse(rawIdText);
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

  // Discover capabilities from openspec/specs/<slug>/spec.md (SEC-5 fail-closed: secret/unclassifiable specs are excluded).
  const capabilities = [];
  const capSlugs = new Set();
  const validSpecTexts = new Map();
  for (const entry of treeEntries) {
    const m = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(entry.path);
    if (!m) continue;
    const specPath = entry.path;
    if (isSecretPath(specPath) || !screenTextFailClosed(specPath).ok) continue;
    const buf = blobMap.get(specPath);
    if (!buf || buf.includes(0)) continue;
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      continue;
    }
    if (detectUnclassifiableContent(text).unclassifiable || hasSecretContent(text)) continue;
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
    // Extract direct cross-spec citations as declared dependencies (only referencing surviving non-secret specs).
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

  // Build repo-agnostic test linkage index across Rust crates, TS/JS suites, and Python tests (V1 multi-level static linkage).
  const crateTestCount = new Map(); // crateDir -> number
  const directTestImportStems = new Map(); // crateDir -> Set<moduleStem>
  const testFileStems = new Map(); // crateDir -> Set<stem>
  const tsJsCodePathSet = new Set(
    treeEntries
      .filter((e) => classifyRole(e.path) === 'code' && /\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(e.path))
      .map((e) => e.path),
  );
  const tsJsDirectImportedPaths = new Set();
  const tsJsTestStems = new Set();
  const tsJsTestCountByDir = new Map();
  const pyTestStems = new Set();
  let pyTotalTestCount = 0;

  for (const entry of treeEntries) {
    if (classifyRole(entry.path) !== 'test') continue;
    const buf = blobMap.get(entry.path);
    if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(entry.path)) {
      const topDir = entry.path.includes('/') ? entry.path.split('/')[0] : '(root)';
      tsJsTestCountByDir.set(topDir, (tsJsTestCountByDir.get(topDir) ?? 0) + 1);
      const base = entry.path.split('/').pop() ?? '';
      const stem = base.replace(/\.(?:test|spec|bench)\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').toLowerCase();
      if (stem) tsJsTestStems.add(stem);
      if (buf && !buf.includes(0)) {
        const specs = extractTsRelativeSpecifiers(buf.toString('utf8'));
        for (const target of resolveTsRelativeImports(entry.path, specs, tsJsCodePathSet)) {
          tsJsDirectImportedPaths.add(target);
        }
      }
      continue;
    }
    if (/\.py$/iu.test(entry.path)) {
      pyTotalTestCount += 1;
      const base = (entry.path.split('/').pop() ?? '').replace(/\.py$/iu, '').toLowerCase();
      const stem = base.replace(/^test_/u, '').replace(/_test$/u, '');
      if (stem && stem !== 'conftest') pyTestStems.add(stem);
      continue;
    }
    const tm = /^(?:(.+)\/)?(?:tests|benches)\/(.+)\.rs$/u.exec(entry.path);
    if (!tm) continue;
    const crateDir = tm[1] ?? '';
    const crateKey = crateDir ? crateDir.split('/').pop() : PROJECT_ID;
    const stem = tm[2].split('/').pop();
    crateTestCount.set(crateDir, (crateTestCount.get(crateDir) ?? 0) + 1);
    if (!testFileStems.has(crateDir)) testFileStems.set(crateDir, new Set());
    testFileStems.get(crateDir).add(stem);
    if (!directTestImportStems.has(crateDir)) directTestImportStems.set(crateDir, new Set());
    if (buf && !buf.includes(0) && crateKey) {
      const txt = buf.toString('utf8');
      const escapedCrate = crateKey.replaceAll('-', '_').replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      const importRe = new RegExp(`\\b${escapedCrate}\\s*::\\s*([a-zA-Z0-9_]+)`, 'gu');
      for (const im of txt.matchAll(importRe)) {
        directTestImportStems.get(crateDir).add(im[1]);
      }
      const braceRe = new RegExp(`\\b${escapedCrate}\\s*::\\s*\\{([^}]+)\\}`, 'gu');
      for (const bm of txt.matchAll(braceRe)) {
        for (const item of bm[1].split(',')) {
          const seg = item.trim().split('::')[0].trim();
          if (seg) directTestImportStems.get(crateDir).add(seg);
        }
      }
    }
  }

  // Screen & classify every tracked file.
  const secretExcludedPaths = [];
  const vaultBuckets = new Map(); // vaultId -> { meta, count, sizeBytes, commits, lastEpoch }
  const keptEntries = [];
  const allCodePathSet = new Set();

  for (const entry of treeEntries) {
    const buf = blobMap.get(entry.path);
    if (isSecretPath(entry.path)) {
      secretExcludedPaths.push(entry.path);
      continue;
    }

    const vault = vaultGroupForPath(entry.path);
    if (vault !== null) {
      // Collapse bulk fixtures / archives / Unicode datasets into honest Vault Parcels (RFC9-42/43).
      // NUL-bearing conformance fixtures register metadata-only without body indexing (V1).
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

    const role = classifyRole(entry.path);
    if (role === null) continue;

    // SEC-5 fail-closed check before parsing text.
    if (!buf || buf.includes(0)) {
      secretExcludedPaths.push(entry.path);
      continue;
    }
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      secretExcludedPaths.push(entry.path);
      continue;
    }
    if (hasSecretContent(text)) {
      secretExcludedPaths.push(entry.path);
      continue;
    }

    keptEntries.push({ entry, role, text });
    if (role === 'code' || role === 'test') allCodePathSet.add(entry.path);
  }

  const files = [];

  for (const { entry, role, text } of keptEntries) {
    const hist = history.get(entry.path);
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
    // Spec files themselves belong to their own capability district as Civic Annexes.
    const ownSpec = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(entry.path);
    if (ownSpec && capSlugs.has(ownSpec[1])) {
      headerSpecs.add(ownSpec[1]);
    }

    const capIds = [...headerSpecs].sort();
    const specCitations = [...new Set([...capIds.map((s) => `openspec/specs/${s}`), ...[...reqCitations].slice(0, 8)])];

    // Multi-level static test linkage across Rust, TS/JS, and Python modules (V1).
    let testLinkage = 'unknown';
    let hasPairedTest = null;
    let testFileCount = null;
    const rustLoc = parseRustSourceLocation(entry.path);
    if (rustLoc && role === 'code') {
      const crateDir = rustLoc.crateDir;
      const stem = rustLoc.relInsideSrc.split('/').pop().replace(/\.rs$/u, '');
      const crateTests = crateTestCount.get(crateDir) ?? 0;
      const hasInline = /#\[cfg\(test\)\]/u.test(text);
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
    } else if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(entry.path) && role === 'code') {
      const topDir = entry.path.includes('/') ? entry.path.split('/')[0] : '(root)';
      const dirTestCount = tsJsTestCountByDir.get(topDir) ?? 0;
      const stem = entry.path.split('/').pop().replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').toLowerCase();
      if (tsJsDirectImportedPaths.has(entry.path)) {
        testLinkage = 'direct-import';
        hasPairedTest = true;
        testFileCount = Math.max(1, dirTestCount);
      } else if (tsJsTestStems.has(stem)) {
        testLinkage = 'stem-paired';
        hasPairedTest = true;
        testFileCount = Math.max(1, dirTestCount);
      } else if (dirTestCount > 0) {
        testLinkage = 'crate-tested';
        hasPairedTest = true;
        testFileCount = dirTestCount;
      } else {
        testLinkage = 'none';
        hasPairedTest = false;
        testFileCount = 0;
      }
    } else if (/\.py$/iu.test(entry.path) && role === 'code') {
      const stem = entry.path.split('/').pop().replace(/\.py$/iu, '').toLowerCase();
      if (pyTestStems.has(stem)) {
        testLinkage = 'stem-paired';
        hasPairedTest = true;
        testFileCount = pyTotalTestCount;
      } else {
        testLinkage = 'none';
        hasPairedTest = false;
        testFileCount = 0;
      }
    } else if (role === 'code') {
      testLinkage = 'none';
      hasPairedTest = false;
      testFileCount = 0;
    }

    // Static Rust and TypeScript/JS imports.
    const imports =
      entry.path.endsWith('.rs') && role === 'code'
        ? extractRustImports(entry.path, text, allCodePathSet, crateRootByName)
        : /\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(entry.path) && role === 'code'
          ? resolveTsRelativeImports(entry.path, extractTsRelativeSpecifiers(text), allCodePathSet)
          : [];

    const crateOrGroup = deriveObservedCrateOrGroup(entry.path);

    // Multi-capability files with >=2 header citations are explicitly marked `shared-infrastructure`
    // ONLY when they sit in core infrastructure modules (`commit.rs`, `graph.rs`, `journal.rs`, `store.rs`, `lib.rs`);
    // otherwise left undeclared so `placement-undeclared` Unknown handling is genuinely visible too!
    let declaredPlacements;
    if (capIds.length > 1) {
      const infraNames = new Set(['lib.rs', 'graph.rs', 'journal.rs', 'store.rs', 'commit.rs', 'engine.rs']);
      const base = entry.path.split('/').pop();
      if (infraNames.has(base)) declaredPlacements = ['shared-infrastructure'];
    }

    files.push({
      id: stableIdByPath.get(entry.path) ?? `f:${sha256(entry.path).slice(0, 10)}`,
      path: entry.path,
      resourceKind: role,
      language: languageForPath(entry.path),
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
      gitHistoryFidelity: 'first-parent-no-renames',
    },
    capabilities,
    files,
    secretExclusions: {
      sealedZoneCount: suppressedBelow ? 0 : secretExcludedPaths.length,
      minimumAggregationThreshold: minThreshold,
      suppressedBelowThreshold: suppressedBelow,
      excludedPathSalt: salt,
      // Client-safe snapshot withholds unsalted path digests (V1/V4 RFC9-29 hardening).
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
        secretExcluded: secretExcludedPaths.length,
      },
      null,
      2,
    ),
  );
}

main();
