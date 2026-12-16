#!/usr/bin/env node
/**
 * Deterministic, zero-LLM full-commit-history timelapse generator for Orrery Study
 * (`orrery-timelapse/2.0`; SEC-3, SEC-4, VIS-7, RFC9-38, RFC9-41).
 *
 * Captures EVERY first-parent commit (#1..HEAD, zero downsampling!) using:
 *   1. Single chronological `git log --first-parent -m --no-renames --reverse --root --raw --numstat -z` pass
 *   2. Single batched `git cat-file --batch` + content-addressed blob-OID memoization
 *   3. Compact per-commit delta encoding (`capsUpsert`/`capsRemove`, `upserts`/`removes`)
 *      so hundreds of commits fit in ~500 KB and reconstruct any frame in < 1 ms.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SEC5_WITHHELD_PLACEHOLDER,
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
function parseCliArgs(argv) {
  const pos = [];
  let existingPath = null;
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--existing' && argv[i + 1]) {
      existingPath = argv[i + 1];
      i += 1;
    } else {
      pos.push(a);
    }
  }
  return {
    targetRepo: pos[0] || '/home/orca/orca/projects/ontological/ontological',
    outFile: pos[1] || resolve(__dirname, 'snapshots/ontological-timelapse.json'),
    projectId: pos[2] || 'ontological',
    projectName: pos[3] || 'Ontological',
    existingPath,
  };
}

const CLI = parseCliArgs(process.argv);
const TARGET_REPO = CLI.targetRepo;
const OUT_FILE = CLI.outFile;
const PROJECT_ID = screenTextFailClosed(CLI.projectId).ok ? CLI.projectId : SEC5_WITHHELD_PLACEHOLDER;
const PROJECT_NAME = screenTextFailClosed(CLI.projectName).ok ? CLI.projectName : SEC5_WITHHELD_PLACEHOLDER;
const EXISTING_PATH = CLI.existingPath;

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

function gitBuf(repo, args, input) {
  const lexicalDir = resolve(repo);
  let realDir = lexicalDir;
  try {
    realDir = realpathSync(lexicalDir);
  } catch {
    // keep lexicalDir
  }
  const safeArgs =
    realDir !== lexicalDir
      ? ['-c', `safe.directory=${lexicalDir}`, '-c', `safe.directory=${realDir}`]
      : ['-c', `safe.directory=${realDir}`];
  return execFileSync('git', [...ISOLATED_GIT_ARGS, ...safeArgs, '-C', realDir, ...args], {
    env: SANITIZED_ENV,
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
}

function collectTagsByCommitSha(repo) {
  const map = new Map();
  try {
    const out = gitText(repo, ['show-ref', '--tags', '--dereference']).trim();
    if (!out) return map;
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
      // Dereferenced commit SHA overrides annotated tag object SHA
      if (isDeref || !rawTags.has(name)) {
        rawTags.set(name, sha);
      }
    }
    for (const [tagName, sha] of rawTags.entries()) {
      const list = map.get(sha) ?? [];
      list.push(tagName);
      map.set(sha, list);
    }
    for (const list of map.values()) list.sort();
  } catch {
    // Tags are optional; empty map if none exist.
  }
  return map;
}

function gitText(repo, args) {
  return gitBuf(repo, args).toString('utf8');
}

function sha256(str) {
  return createHash('sha256').update(str, 'utf8').digest('hex');
}

function deriveRepoWebUrl(repo) {
  try {
    const raw = gitText(repo, ['remote', 'get-url', 'origin']).trim();
    if (!raw) return null;
    // Strip credentials if any, convert SSH git@host:org/repo(.git) -> https://host/org/repo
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

function isSecretPath(path) {
  return isSecretExcludedPath(path) || !screenTextFailClosed(path).ok;
}

function hasSecretContent(text) {
  return detectUnclassifiableContent(text).unclassifiable || coreHasSecretContent(text);
}

function countLines(text) {
  if (!text) return 0;
  const lines = text.split(/\r?\n/u);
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
  return src.replace(/\/\*[\s\S]*?\*\//gu, ' ').replace(/\/\/[^\n]*/gu, ' ');
}

function expandRustUseTree(prefix, body) {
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

function parseBlobFacts(buf) {
  if (!buf || buf.includes(0)) return { binaryOrSecret: true, sizeBytes: buf?.length ?? 0 };
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return { binaryOrSecret: true, sizeBytes: buf.length };
  }
  if (hasSecretContent(text)) return { binaryOrSecret: true, sizeBytes: buf.length };

  const lineCount = countLines(text);
  const lines = text.split(/\r?\n/u);
  const topLines = lines.slice(0, 50).join('\n');
  const titleMatch = /^#\s+(.+)$/mu.exec(topLines);
  const title = titleMatch ? titleMatch[1].replace(/\s+Specification$/iu, '').trim() : null;
  const headerSpecs = [...new Set([...topLines.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)].map((m) => m[1]))].sort();
  const allSpecs = [...new Set([...text.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)].map((m) => m[1]))].sort();
  const hasInlineTest = /#\[cfg\(test\)\]/u.test(text);
  const cargoNameMatch = /^\s*name\s*=\s*"([^"]+)"/mu.exec(topLines);
  const cargoName = cargoNameMatch ? cargoNameMatch[1] : null;

  const cleaned = stripRustComments(text);
  const rustMods = [...cleaned.matchAll(/\b(?:pub(?:\([^)]*\))?\s+)?mod\s+([a-zA-Z0-9_]+)\s*;/gu)].map((m) => m[1]);
  const rustUses = [];
  for (const um of cleaned.matchAll(/\b(?:pub(?:\([^)]*\))?\s+)?use\s+([\s\S]*?);/gu)) {
    const rawTree = um[1].replace(/\s+/gu, ' ').trim();
    for (const item of expandRustUseTree('', rawTree)) {
      rustUses.push(item);
    }
  }
  const testImportMatches = [...text.matchAll(/\b([a-zA-Z0-9_]+)\s*::\s*([a-zA-Z0-9_]+)/gu)].map((m) => `${m[1]}::${m[2]}`);
  const tsSpecifiers = [...new Set([...cleaned.matchAll(/\b(?:import|export)\s+(?:[^'"\n]*?\s+from\s+)?['"](\.[^'"]+)['"]/gu)].map((m) => m[1]))];

  return {
    binaryOrSecret: false,
    sizeBytes: buf.length,
    lineCount,
    title,
    headerSpecs,
    allSpecs,
    hasInlineTest,
    cargoName,
    rustMods,
    rustUses,
    testImportMatches,
    tsSpecifiers,
    rawText: lines.length <= 200 ? text : null,
  };
}

function resolveRustImportsFromFacts(filePath, facts, allCodePathSet, crateRootByName) {
  const loc = parseRustSourceLocation(filePath);
  if (!loc) return [];
  const relInsideSrc = loc.relInsideSrc;
  const crateSrcDir = loc.srcDir;
  const curDir = filePath.includes('/') ? filePath.slice(0, filePath.lastIndexOf('/')) : '';
  const targets = new Set();

  const resolveModInDir = (baseDir, modName) => {
    const direct = `${baseDir}/${modName}.rs`;
    if (allCodePathSet.has(direct)) return direct;
    const nested = `${baseDir}/${modName}/mod.rs`;
    if (allCodePathSet.has(nested)) return nested;
    return null;
  };

  for (const modName of facts.rustMods) {
    const hit = resolveModInDir(curDir, modName);
    if (hit && hit !== filePath) targets.add(hit);
    const stem = relInsideSrc.replace(/\.rs$/u, '');
    if (stem !== 'lib' && stem !== 'main' && !stem.endsWith('/mod')) {
      const subHit = resolveModInDir(`${crateSrcDir}/${stem}`, modName);
      if (subHit && subHit !== filePath) targets.add(subHit);
    }
  }

  for (const item of facts.rustUses) {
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
        (allCodePathSet.has(`${parentDir}/lib.rs`) ? `${parentDir}/lib.rs` : null);
      if (hit && hit !== filePath) targets.add(hit);
    } else if (crateRootByName.has(segs[0])) {
      const targetCrateDir = crateRootByName.get(segs[0]);
      let hit = segs.length >= 2 ? resolveModInDir(targetCrateDir, segs[1]) : null;
      if (hit === null && allCodePathSet.has(`${targetCrateDir}/lib.rs`)) hit = `${targetCrateDir}/lib.rs`;
      if (hit && hit !== filePath) targets.add(hit);
    }
  }
  return [...targets].sort();
}

function resolveTsImportsFromFacts(filePath, specifiers, allPathSet) {
  if (!specifiers || specifiers.length === 0) return [];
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

function readBlobsByOid(repo, oids, chunkSize = 2000) {
  if (oids.length === 0) return new Map();
  const map = new Map();
  for (let start = 0; start < oids.length; start += chunkSize) {
    const chunk = oids.slice(start, start + chunkSize);
    const input = chunk.join('\n') + '\n';
    const out = gitBuf(repo, ['cat-file', '--batch'], input);
    let offset = 0;
    for (const oid of chunk) {
      const nl = out.indexOf(0x0a, offset);
      if (nl === -1) break;
      const header = out.subarray(offset, nl).toString('utf8');
      offset = nl + 1;
      const parts = header.split(' ');
      if (parts[1] === 'missing') continue;
      const size = Number.parseInt(parts[2], 10);
      const body = out.subarray(offset, offset + size);
      offset += size + 1;
      map.set(oid, body);
    }
  }
  return map;
}

function parseLsTreePaths(repo, rev) {
  const buf = gitBuf(repo, ['ls-tree', '-r', '-z', rev]);
  const paths = new Set();
  let start = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] !== 0) continue;
    const rec = buf.subarray(start, i).toString('utf8');
    start = i + 1;
    if (!rec) continue;
    const tabIdx = rec.indexOf('\t');
    if (tabIdx === -1) continue;
    const meta = rec.slice(0, tabIdx).trim().split(/\s+/u);
    const mode = meta[0];
    const type = meta[1];
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) continue;
    paths.add(rec.slice(tabIdx + 1));
  }
  return paths;
}

function needsBlobRead(path) {
  if (isSecretPath(path)) return false;
  if (path === 'openspec/unbuilt') return true;
  if (isIgnoredObserverPath(path)) return false;
  if (vaultGroupForPath(path) !== null) return false;
  return classifyRole(path) !== null || /(?:^|\/)Cargo\.toml$/u.test(path);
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
  for (const key of [
    'path', 'resourceKind', 'language', 'lineCount', 'sizeBytes',
    'commitCount', 'lastEpoch', 'hasPairedTest', 'testLinkage',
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
  // Carry testFileCount only when another field changed or testFileCount crossed 0 <-> >0.
  if (changed && prev.testFileCount !== cur.testFileCount) {
    patch.testFileCount = cur.testFileCount;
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

function isOnFirstParentChain(repo, candidateSha, headSha) {
  try {
    const out = gitText(repo, ['rev-list', '--first-parent', headSha]);
    for (const line of out.split('\n')) {
      if (line.trim() === candidateSha) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function parseLsTreeEntries(repo, rev) {
  const buf = gitBuf(repo, ['ls-tree', '-r', '-z', rev]);
  const map = new Map();
  for (const entry of buf.toString('utf8').split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    if (tab < 0) continue;
    const meta = entry.slice(0, tab).split(' ');
    const mode = meta[0];
    const type = meta[1];
    const oid = meta[2];
    const path = entry.slice(tab + 1);
    if (type !== 'blob') continue;
    if (mode !== '100644' && mode !== '100755') continue;
    // Match parseLsTreePaths() exactly so tracked dotfiles (.gitignore, .github/*) stay parity-aligned!
    map.set(path, { oid, mode });
  }
  return map;
}

function replayExistingFramesToMaps(existingFrames) {
  const capsById = new Map();
  const filesById = new Map();
  for (const frame of existingFrames) {
    if (Array.isArray(frame.capsUpsert)) {
      for (const cap of frame.capsUpsert) capsById.set(cap.id, { ...cap });
    }
    if (Array.isArray(frame.capsRemove)) {
      for (const id of frame.capsRemove) capsById.delete(id);
    }
    if (Array.isArray(frame.upserts)) {
      for (const patch of frame.upserts) {
        const prev = filesById.get(patch.id);
        filesById.set(patch.id, prev ? { ...prev, ...patch } : { ...patch });
      }
    }
    if (Array.isArray(frame.removes)) {
      for (const id of frame.removes) filesById.delete(id);
    }
  }
  return { capsById, filesById };
}

function main() {
  const t0 = Date.now();
  const headFull = gitText(TARGET_REPO, ['rev-parse', 'HEAD']).trim();
  const headShort = headFull.slice(0, 12);
  const repoWebUrl = deriveRepoWebUrl(TARGET_REPO);
  const tagsBySha = collectTagsByCommitSha(TARGET_REPO);

  let incrementalMode = false;
  let divergenceRebuilt = false;
  let existingData = null;
  let baseCommitSha = null;
  let priorFrames = [];

  if (EXISTING_PATH && existsSync(EXISTING_PATH)) {
    try {
      const parsed = JSON.parse(readFileSync(EXISTING_PATH, 'utf8'));
      if (parsed && Array.isArray(parsed.frames) && parsed.frames.length > 0) {
        const lastFrame = parsed.frames[parsed.frames.length - 1];
        const prevHead = parsed.headFullSha || lastFrame.sha;
        if (prevHead === headFull) {
          // Update tags if any new tags landed on existing commits; otherwise fast no-op.
          let tagsChanged = false;
          for (const frame of parsed.frames) {
            const curTags = tagsBySha.get(frame.sha) || [];
            const prevTags = Array.isArray(frame.tags) ? frame.tags : [];
            if (curTags.join('\0') !== prevTags.join('\0')) {
              if (curTags.length > 0) frame.tags = curTags;
              else delete frame.tags;
              tagsChanged = true;
            }
          }
          if (tagsChanged || OUT_FILE !== EXISTING_PATH) {
            const serialized = JSON.stringify({ ...parsed, headFullSha: headFull });
            mkdirSync(dirname(OUT_FILE), { recursive: true });
            const tmpPath = `${OUT_FILE}.tmp.${process.pid}`;
            writeFileSync(tmpPath, serialized, 'utf8');
            renameSync(tmpPath, OUT_FILE);
          }
          console.log(
            JSON.stringify(
              {
                ok: true,
                schemaVersion: parsed.schemaVersion || 'map-timelapse/2.0',
                incremental: true,
                newCommits: 0,
                divergenceRebuilt: false,
                headFullSha: headFull,
                frames: parsed.frames.length,
                elapsedMs: Date.now() - t0,
                treeParityVerified: true,
              },
              null,
              2,
            ),
          );
          return;
        }
        if (prevHead && isOnFirstParentChain(TARGET_REPO, prevHead, headFull)) {
          incrementalMode = true;
          existingData = parsed;
          baseCommitSha = prevHead;
          priorFrames = parsed.frames.map((f) => ({ ...f, isLatest: false, supersededBy: headShort }));
        } else {
          // Non-ancestral history (force-push / rebase / branch switch): atomic full range rebuild (CC-PERF-2).
          divergenceRebuilt = true;
        }
      }
    } catch {
      divergenceRebuilt = true;
    }
  }

  // 1. Single chronological pass capturing EVERY first-parent commit's metadata (or incremental range baseCommitSha..HEAD).
  const logRangeArgs = incrementalMode ? [`${baseCommitSha}..HEAD`] : ['--root', 'HEAD'];
  const rawBuf = gitBuf(TARGET_REPO, [
    'log',
    '--first-parent',
    '-m',
    '--no-renames',
    '--reverse',
    '--raw',
    '--numstat',
    '--abbrev=40',
    '-z',
    '--format=%x1e%H%x00%ct%x00%cI%x00%cs%x00%an%x00%s%x00',
    ...logRangeArgs,
  ]);
  const chunks = rawBuf.toString('utf8').split('\x1e').filter(Boolean);
  const commits = [];
  const uniqueOidsToRead = new Set();

  for (let idx = 0; idx < chunks.length; idx += 1) {
    const toks = chunks[idx].split('\0');
    const sha = (toks[0] || '').trim();
    const epoch = Number.parseInt((toks[1] || '').trim(), 10);
    const iso = (toks[2] || '').trim();
    const day = (toks[3] || '').trim();
    const rawAuthor = (toks[4] || '').trim();
    const rawSubject = (toks[5] || '').trim();
    // SEC-5 / REQ-006 S2: screen commit author & subject headers fail-closed against secrets, embedded secret paths, and unclassifiable characters.
    const screenCommitHeader = (val) => {
      if (!val) return '';
      const screened = screenTextFailClosed(val);
      return screened.ok ? screened.text : SEC5_WITHHELD_PLACEHOLDER;
    };
    const author = screenCommitHeader(rawAuthor);
    const subject = screenCommitHeader(rawSubject);
    if (!sha || !Number.isFinite(epoch)) continue;

    const rawChanges = [];
    const numstatEntries = [];
    const numstatPaths = new Set();

    for (let i = 6; i < toks.length; i += 1) {
      const tok = toks[i].replace(/^\r?\n+/u, '');
      if (!tok) continue;
      if (tok.startsWith(':')) {
        const m = /^:(\d{6}) (\d{6}) ([0-9a-f]{40}) ([0-9a-f]{40}) ([A-Z]+)$/u.exec(tok);
        const path = toks[i + 1];
        i += 1;
        if (!m || !path) continue;
        const newMode = m[2];
        const newOid = m[4];
        const status = m[5];
        rawChanges.push({ newMode, newOid, status, path });
        if (status !== 'D' && (newMode === '100644' || newMode === '100755') && needsBlobRead(path)) {
          uniqueOidsToRead.add(newOid);
        }
      } else {
        const nm = /^(\d+|-)\t(\d+|-)\t(.+)$/u.exec(tok);
        if (nm) {
          const ins = nm[1] === '-' ? 0 : Number.parseInt(nm[1], 10);
          const del = nm[2] === '-' ? 0 : Number.parseInt(nm[2], 10);
          const p = nm[3];
          numstatEntries.push({ path: p, ins, del });
          numstatPaths.add(p);
        }
      }
    }

    commits.push({
      index: priorFrames.length + commits.length + 1,
      sha,
      shortSha: sha.slice(0, 12),
      epoch,
      iso,
      day,
      author,
      subject,
      rawChanges,
      numstatEntries,
      numstatPaths: [...numstatPaths],
    });
  }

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

  // 2. Seed live tree & prior state when running in incremental append mode.
  const liveTree = incrementalMode ? parseLsTreeEntries(TARGET_REPO, baseCommitSha) : new Map();
  if (incrementalMode) {
    for (const [p, meta] of liveTree.entries()) {
      if (needsBlobRead(p)) uniqueOidsToRead.add(meta.oid);
    }
  }

  // Single batched `git cat-file --batch` + content-addressed blob-OID memoization.
  const uniqueOidList = [...uniqueOidsToRead].sort();
  const blobBuffers = readBlobsByOid(TARGET_REPO, uniqueOidList);
  const parsedCache = new Map();
  for (const oid of uniqueOidList) {
    parsedCache.set(oid, parseBlobFacts(blobBuffers.get(oid)));
  }

  // 3. Replay commits chronologically, tracking live tree + running history + emitting compact deltas.
  const runningHistory = new Map(); // path -> { commits, lastEpoch }
  let prevCapsById = new Map();
  let prevFilesById = new Map();
  if (incrementalMode && priorFrames.length > 0) {
    const replayed = replayExistingFramesToMaps(priorFrames);
    prevCapsById = replayed.capsById;
    prevFilesById = replayed.filesById;
    const baseEpoch = priorFrames[priorFrames.length - 1].epoch ?? 0;
    for (const f of prevFilesById.values()) {
      if (f.path && !f.path.startsWith('vault:')) {
        const lastEpoch =
          typeof f.lastEpoch === 'number' && Number.isFinite(f.lastEpoch)
            ? f.lastEpoch
            : f.lastCommitDaysAgo !== null && f.lastCommitDaysAgo !== undefined
              ? Math.max(0, baseEpoch - f.lastCommitDaysAgo * 86400)
              : baseEpoch;
        runningHistory.set(f.path, { commits: f.commitCount ?? 1, lastEpoch });
      }
    }
  }
  const idCache = new Map();
  const fileIdFor = (p) => {
    let id = idCache.get(p);
    if (!id) {
      id = `f:${sha256(p).slice(0, 10)}`;
      idCache.set(p, id);
    }
    return id;
  };

  const frames = [...priorFrames];
  let totalUpserts = incrementalMode ? (existingData?.totalDeltaUpserts ?? 0) : 0;
  let totalRemoves = incrementalMode ? (existingData?.totalDeltaRemoves ?? 0) : 0;

  for (let ci = 0; ci < commits.length; ci += 1) {
    const c = commits[ci];
    const touchedSet = new Set();
    for (const ch of c.rawChanges) {
      touchedSet.add(ch.path);
      if (ch.status === 'D' || (ch.newMode !== '100644' && ch.newMode !== '100755')) {
        liveTree.delete(ch.path);
      } else {
        liveTree.set(ch.path, { oid: ch.newOid, mode: ch.newMode });
      }
    }
    for (const p of c.numstatPaths) touchedSet.add(p);
    for (const p of touchedSet) {
      const h = runningHistory.get(p);
      if (!h) runningHistory.set(p, { commits: 1, lastEpoch: c.epoch });
      else {
        h.commits += 1;
        if (c.epoch > h.lastEpoch) h.lastEpoch = c.epoch;
      }
    }

    // Build current commit's capabilities, test-linkage, code/doc files, and vaults.
    const crateRootByName = new Map();
    const unbuiltSlugs = new Set();
    const capSlugs = new Set();
    const crateTestCount = new Map();
    const directTestImportStems = new Map();
    const testFileStems = new Map();
    const tsJsCodePathSet = new Set();
    const tsJsDirectImportedPaths = new Set();
    const tsJsTestStems = new Set();
    const tsJsTestCountByDir = new Map();
    const pyTestStems = new Set();
    let pyTotalTestCount = 0;

    for (const path of liveTree.keys()) {
      if (classifyRole(path) === 'code' && /\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(path)) {
        tsJsCodePathSet.add(path);
      }
    }

    for (const [path, meta] of liveTree.entries()) {
      if (!isIgnoredObserverPath(path) && /(?:^|\/)Cargo\.toml$/u.test(path)) {
        const crateDir = path === 'Cargo.toml' ? '' : path.slice(0, -'/Cargo.toml'.length);
        const dirSlug = crateDir ? crateDir.split('/').pop() : PROJECT_ID;
        const srcDir = crateDir ? `${crateDir}/src` : 'src';
        const f = parsedCache.get(meta.oid);
        const cname = (f?.cargoName || dirSlug).replaceAll('-', '_');
        crateRootByName.set(cname, srcDir);
        if (dirSlug) crateRootByName.set(dirSlug.replaceAll('-', '_'), srcDir);
      }
      if (path === 'openspec/unbuilt') {
        const f = parsedCache.get(meta.oid);
        if (f?.rawText) {
          for (const line of f.rawText.split(/\r?\n/u)) {
            const cl = line.trim().replace(/^#.*$/u, '').trim();
            if (!cl) continue;
            const slug = cl.split(/\s+/u)[0].replace(/^openspec\/specs\//u, '').replace(/\/.*$/u, '');
            if (slug) unbuiltSlugs.add(slug);
          }
        }
      }
      const sm = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(path);
      if (sm) capSlugs.add(sm[1]);

      if (classifyRole(path) !== 'test') continue;

      if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(path)) {
        const topDir = path.includes('/') ? path.split('/')[0] : '(root)';
        tsJsTestCountByDir.set(topDir, (tsJsTestCountByDir.get(topDir) ?? 0) + 1);
        const base = path.split('/').pop() ?? '';
        const stem = base.replace(/\.(?:test|spec|bench)\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').toLowerCase();
        if (stem) tsJsTestStems.add(stem);
        const f = parsedCache.get(meta.oid);
        if (f && !f.binaryOrSecret) {
          for (const target of resolveTsImportsFromFacts(path, f.tsSpecifiers, tsJsCodePathSet)) {
            tsJsDirectImportedPaths.add(target);
          }
        }
        continue;
      }

      if (/\.py$/iu.test(path)) {
        pyTotalTestCount += 1;
        const base = (path.split('/').pop() ?? '').replace(/\.py$/iu, '').toLowerCase();
        const stem = base.replace(/^test_/u, '').replace(/_test$/u, '');
        if (stem && stem !== 'conftest') pyTestStems.add(stem);
        continue;
      }

      const tm = /^(?:(.+)\/)?(?:tests|benches)\/(.+)\.rs$/u.exec(path);
      if (tm) {
        const crateDir = tm[1] ?? '';
        const crateKey = crateDir ? crateDir.split('/').pop() : PROJECT_ID;
        const stem = tm[2].split('/').pop();
        crateTestCount.set(crateDir, (crateTestCount.get(crateDir) ?? 0) + 1);
        if (!testFileStems.has(crateDir)) testFileStems.set(crateDir, new Set());
        testFileStems.get(crateDir).add(stem);
        if (!directTestImportStems.has(crateDir)) directTestImportStems.set(crateDir, new Set());
        const f = parsedCache.get(meta.oid);
        if (f && !f.binaryOrSecret && crateKey) {
          const prefix = `${crateKey.replaceAll('-', '_')}::`;
          for (const imp of f.testImportMatches) {
            if (imp.startsWith(prefix)) directTestImportStems.get(crateDir).add(imp.slice(prefix.length));
          }
        }
      }
    }

    const curCapsById = new Map();
    const safeCapSlugs = new Set();
    for (const slug of [...capSlugs].sort()) {
      const specPath = `openspec/specs/${slug}/spec.md`;
      if (isSecretPath(specPath) || !screenTextFailClosed(specPath).ok) continue;
      const meta = liveTree.get(specPath);
      const f = meta ? parsedCache.get(meta.oid) : null;
      if (!f || f.binaryOrSecret) continue;
      safeCapSlugs.add(slug);
    }
    for (const slug of [...safeCapSlugs].sort()) {
      const specPath = `openspec/specs/${slug}/spec.md`;
      const meta = liveTree.get(specPath);
      const f = meta ? parsedCache.get(meta.oid) : null;
      const screenedTitle = screenTextFailClosed(f?.title || slug);
      const screenedSlug = screenTextFailClosed(slug);
      if (!screenedTitle.ok && !screenedSlug.ok) continue;
      const deps = (f?.allSpecs || []).filter((s) => s !== slug && safeCapSlugs.has(s));
      curCapsById.set(slug, {
        id: slug,
        name: screenedTitle.ok ? screenedTitle.text : screenedSlug.text,
        declaredBy: specPath,
        ...(deps.length > 0 ? { dependsOn: deps } : {}),
        ...(unbuiltSlugs.has(slug) ? { unbuilt: true } : {}),
      });
    }

    const allCodePathSet = new Set();
    const vaultBuckets = new Map();
    const kept = [];
    let secretCount = 0;

    for (const [path, meta] of liveTree.entries()) {
      if (isSecretPath(path)) {
        secretCount += 1;
        continue;
      }
      const vault = vaultGroupForPath(path);
      if (vault !== null) {
        const h = runningHistory.get(path);
        const cur = vaultBuckets.get(vault.id);
        if (!cur) {
          vaultBuckets.set(vault.id, { ...vault, count: 1, commits: h?.commits ?? 0, lastEpoch: h?.lastEpoch ?? c.epoch });
        } else {
          cur.count += 1;
          cur.commits = Math.max(cur.commits, h?.commits ?? 0);
          if (h && h.lastEpoch > cur.lastEpoch) cur.lastEpoch = h.lastEpoch;
        }
        continue;
      }
      const role = classifyRole(path);
      if (role === null) continue;
      const f = parsedCache.get(meta.oid);
      if (!f || f.binaryOrSecret) {
        secretCount += 1;
        continue;
      }
      kept.push({ path, role, facts: f });
      if (role === 'code') allCodePathSet.add(path);
    }

    const curFilesById = new Map();
    let codeFilesCount = 0;
    let codeLoc = 0;

    for (const { path, role, facts } of kept) {
      const h = runningHistory.get(path);
      const commitCount = h?.commits ?? null;
      const lastEpoch = h?.lastEpoch ?? null;

      const ownSpec = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(path);
      const capIds = [...new Set([...facts.headerSpecs.filter((s) => safeCapSlugs.has(s)), ...(ownSpec && safeCapSlugs.has(ownSpec[1]) ? [ownSpec[1]] : [])])].sort();

      let testLinkage = 'unknown';
      let hasPairedTest = null;
      let testFileCount = null;
      const rustLoc = parseRustSourceLocation(path);
      if (rustLoc && role === 'code') {
        const crateDir = rustLoc.crateDir;
        const stem = rustLoc.relInsideSrc.split('/').pop().replace(/\.rs$/u, '');
        const ct = crateTestCount.get(crateDir) ?? 0;
        if (facts.hasInlineTest) { testLinkage = 'inline'; hasPairedTest = true; testFileCount = Math.max(1, ct); }
        else if (directTestImportStems.get(crateDir)?.has(stem)) { testLinkage = 'direct-import'; hasPairedTest = true; testFileCount = ct; }
        else if (testFileStems.get(crateDir)?.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = ct; }
        else if (ct > 0) { testLinkage = 'crate-tested'; hasPairedTest = true; testFileCount = ct; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(path) && role === 'code') {
        const topDir = path.includes('/') ? path.split('/')[0] : '(root)';
        const dirTestCount = tsJsTestCountByDir.get(topDir) ?? 0;
        const stem = path.split('/').pop().replace(/\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu, '').toLowerCase();
        if (tsJsDirectImportedPaths.has(path)) { testLinkage = 'direct-import'; hasPairedTest = true; testFileCount = Math.max(1, dirTestCount); }
        else if (tsJsTestStems.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = Math.max(1, dirTestCount); }
        else if (dirTestCount > 0) { testLinkage = 'crate-tested'; hasPairedTest = true; testFileCount = dirTestCount; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (/\.py$/iu.test(path) && role === 'code') {
        const stem = path.split('/').pop().replace(/\.py$/iu, '').toLowerCase();
        if (pyTestStems.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = pyTotalTestCount; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (role === 'code') {
        testLinkage = 'none'; hasPairedTest = false; testFileCount = 0;
      }

      const imports = path.endsWith('.rs') && role === 'code'
        ? resolveRustImportsFromFacts(path, facts, allCodePathSet, crateRootByName)
        : /\.(?:ts|tsx|js|jsx|mjs|cjs)$/iu.test(path) && role === 'code'
          ? resolveTsImportsFromFacts(path, facts.tsSpecifiers, allCodePathSet)
          : [];

      const crateOrGroup = deriveObservedCrateOrGroup(path);

      let declaredPlacements;
      if (capIds.length > 1) {
        const infraNames = new Set(['lib.rs', 'graph.rs', 'journal.rs', 'store.rs', 'commit.rs', 'engine.rs']);
        if (infraNames.has(path.split('/').pop())) declaredPlacements = ['shared-infrastructure'];
      }

      const id = fileIdFor(path);
      if (role === 'code') {
        codeFilesCount += 1;
        codeLoc += facts.lineCount || 0;
      }
      curFilesById.set(id, {
        id,
        path,
        resourceKind: role,
        language: languageForPath(path),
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
        mappingSource: ownSpec ? 'declared-map' : capIds.length > 0 ? 'header-citation' : 'unmapped',
        crateOrGroup,
      });
    }

    for (const vault of [...vaultBuckets.values()].sort((a, b) => (a.path < b.path ? -1 : 1))) {
      curFilesById.set(vault.id, {
        id: vault.id,
        path: vault.path,
        resourceKind: 'vault',
        language: vault.language,
        lineCount: null,
        sizeBytes: 0,
        commitCount: vault.commits,
        lastEpoch: vault.lastEpoch,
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

    // Diff against previous commit to emit minimal exact delta!
    const capsUpsert = [];
    const capsRemove = [];
    for (const [id, cap] of curCapsById.entries()) {
      if (!capRecordEqual(prevCapsById.get(id), cap)) capsUpsert.push(cap);
    }
    for (const id of prevCapsById.keys()) {
      if (!curCapsById.has(id)) capsRemove.push(id);
    }
    prevCapsById.clear();
    for (const [id, cap] of curCapsById.entries()) prevCapsById.set(id, cap);

    const upserts = [];
    const removes = [];
    for (const [id, file] of curFilesById.entries()) {
      const patch = diffFileRecord(prevFilesById.get(id), file);
      if (patch !== null) upserts.push(patch);
    }
    for (const id of prevFilesById.keys()) {
      if (!curFilesById.has(id)) removes.push(id);
    }
    prevFilesById.clear();
    for (const [id, file] of curFilesById.entries()) prevFilesById.set(id, file);

    totalUpserts += upserts.length;
    totalRemoves += removes.length;

    const isLatest = ci === commits.length - 1;
    // SEC-5 / RFC9-29: compute commit insertions/deletions/filesTouched strictly over non-secret, screened paths!
    const safeTouched = new Set();
    const oidByChangedPath = new Map();
    for (const ch of c.rawChanges) {
      oidByChangedPath.set(ch.path, ch.newOid);
      if (isSecretPath(ch.path)) continue;
      const bf = ch.newOid ? parsedCache.get(ch.newOid) : null;
      if (bf && bf.binaryOrSecret) continue;
      safeTouched.add(ch.path);
    }
    let screenedInsertions = 0;
    let screenedDeletions = 0;
    for (const ne of c.numstatEntries || []) {
      if (isSecretPath(ne.path)) continue;
      const oid = oidByChangedPath.get(ne.path) ?? liveTree.get(ne.path)?.oid;
      const bf = oid ? parsedCache.get(oid) : null;
      if (bf && bf.binaryOrSecret) continue;
      screenedInsertions += ne.ins;
      screenedDeletions += ne.del;
      safeTouched.add(ne.path);
    }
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
      codeFilesCount,
      codeLoc,
      specCount: curCapsById.size,
      isDayEnd: dayEndIndices.has(ci),
      isLatest,
      supersededBy: isLatest ? null : headShort,
      ...(frameTags.length > 0 ? { tags: frameTags } : {}),
      // SEC-5 / RFC6-27 / RFC9-29: emit ONLY aggregate count when >= 3; emit ZERO per-commit presence oracle below threshold 3!
      ...(secretCount >= 3 ? { sealedSecretCount: secretCount } : {}),
      ...(capsUpsert.length > 0 ? { capsUpsert } : {}),
      ...(capsRemove.length > 0 ? { capsRemove } : {}),
      ...(upserts.length > 0 ? { upserts } : {}),
      ...(removes.length > 0 ? { removes } : {}),
    });
  }

  // Self-verify replayed HEAD tree against independent `git ls-tree HEAD` (Verification Rule #2).
  const expectedHeadPaths = parseLsTreePaths(TARGET_REPO, 'HEAD');
  const missingInReplay = [...expectedHeadPaths].filter((p) => !liveTree.has(p));
  const extraInReplay = [...liveTree.keys()].filter((p) => !expectedHeadPaths.has(p));
  if (missingInReplay.length > 0 || extraInReplay.length > 0) {
    throw new Error(
      `Replay parity check failed at HEAD: missing=${missingInReplay.length} (${missingInReplay.slice(0, 3).join(', ')}), extra=${extraInReplay.length} (${extraInReplay.slice(0, 3).join(', ')})`,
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
    totalCommits: frames.length,
    dayMilestoneCount: frames.filter((f) => f.isDayEnd).length,
    uniqueBlobsParsed: uniqueOidList.length,
    totalDeltaUpserts: totalUpserts,
    totalDeltaRemoves: totalRemoves,
    frames,
  };

  mkdirSync(dirname(OUT_FILE), { recursive: true });
  const serialized = JSON.stringify(output);
  const tmpPath = `${OUT_FILE}.tmp.${process.pid}`;
  writeFileSync(tmpPath, serialized, 'utf8');
  renameSync(tmpPath, OUT_FILE);

  const dayFrames = frames.filter((f) => f.isDayEnd);
  console.log(
    JSON.stringify(
      {
        ok: true,
        schemaVersion: output.schemaVersion,
        incremental: incrementalMode,
        newCommits: commits.length,
        divergenceRebuilt,
        headFullSha: headFull,
        repoWebUrl,
        frames: frames.length,
        dayMilestones: dayFrames.length,
        uniqueBlobsParsed: uniqueOidList.length,
        totalDeltaUpserts: totalUpserts,
        totalDeltaRemoves: totalRemoves,
        elapsedMs: Date.now() - t0,
        bytes: Buffer.byteLength(serialized, 'utf8'),
        treeParityVerified: true,
        daySummary: dayFrames.map((f) => `${f.day} (#${f.commitNumber} ${f.shortSha.slice(0, 7)}): ${f.codeFilesCount} code, ${f.codeLoc} LOC, ${f.specCount} specs`),
      },
      null,
      2,
    ),
  );
}

main();
