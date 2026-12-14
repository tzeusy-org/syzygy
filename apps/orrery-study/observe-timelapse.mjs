#!/usr/bin/env node
/**
 * Deterministic, zero-LLM historical timelapse generator for Orrery Study
 * (SEC-3, SEC-4, VIS-7, RFC9-38, RFC9-41).
 *
 * Uses content-addressed Git blob-OID memoization + a single chronological
 * `git log -m --first-parent --no-renames --reverse --numstat` pass so
 * every unique blob version is read and parsed ONCE across the entire timeline.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TARGET_REPO = process.argv[2] || '/home/orca/orca/projects/ontological/ontological';
const OUT_FILE = process.argv[3] || resolve(__dirname, 'snapshots/ontological-timelapse.json');
const PROJECT_ID = process.argv[4] || 'ontological';
const PROJECT_NAME = process.argv[5] || 'Ontological';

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
  return execFileSync('git', [...ISOLATED_GIT_ARGS, '-C', repo, ...args], {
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

const SECRET_PATH_RE = [
  /(?:^|\/)\.env(?:\.[^/]+)?$/iu,
  /(?:^|\/)id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$/iu,
  /\.(?:pem|key|p12|pfx|jks|kdbx)$/iu,
  /(?:^|\/)(?:secrets?|credentials?)\.(?:json|ya?ml|toml|txt|env)$/iu,
];

const SECRET_CONTENT_RE = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/u,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /\bsk-(?:live|proj|ant-api)[A-Za-z0-9_-]{20,}\b/u,
];

function isSecretPath(path) {
  return SECRET_PATH_RE.some((re) => re.test(path));
}

function hasSecretContent(text) {
  return SECRET_CONTENT_RE.some((re) => re.test(text));
}

function countLines(text) {
  if (!text) return 0;
  const lines = text.split(/\r?\n/u);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

function languageForPath(path) {
  if (path.endsWith('.rs')) return 'rust';
  if (path.endsWith('.ts') || path.endsWith('.tsx')) return 'typescript';
  if (path.endsWith('.js') || path.endsWith('.mjs')) return 'javascript';
  if (path.endsWith('.py')) return 'python';
  if (path.endsWith('.sh') || path.startsWith('tools/')) return 'shell';
  if (path.endsWith('.md')) return 'markdown';
  if (path.endsWith('.ttl') || path.endsWith('.nt')) return 'turtle';
  return 'text';
}

function vaultGroupForPath(path) {
  if (path.startsWith('core/registry/')) {
    return { id: 'vault:cargo-registry', path: 'core/registry', category: 'Vendored Cargo registry crates & index', language: 'text', crateOrGroup: 'core/registry' };
  }
  if (path.startsWith('core/mapper/conformance/')) {
    return { id: 'vault:w3c-turtle-conformance', path: 'core/mapper/conformance', category: 'W3C Turtle / N-Triples conformance fixtures', language: 'turtle', crateOrGroup: 'core/mapper' };
  }
  if (path.startsWith('about/legends-and-lore/archive/')) {
    return { id: 'vault:archived-experiments', path: 'about/legends-and-lore/archive', category: 'Archived prototypes & historical notes', language: 'markdown', crateOrGroup: 'about/archive' };
  }
  if (path.startsWith('core/valuefunctions/') && (path.endsWith('.txt') || path.endsWith('.jsonl'))) {
    return { id: 'vault:unicode-tables', path: 'core/valuefunctions/data', category: 'Unicode 17.0 tables & normalization datasets', language: 'text', crateOrGroup: 'core/valuefunctions' };
  }
  if (path.endsWith('.jsonl') || (path.endsWith('.txt') && path.includes('data/'))) {
    const dir = path.split('/').slice(0, 2).join('/');
    return { id: `vault:corpus:${dir}`, path: dir, category: 'Data & benchmark corpus files', language: 'json', crateOrGroup: dir };
  }
  return null;
}

function classifyRole(path) {
  if (/^openspec\/specs\/[^/]+\/spec\.md$/u.test(path)) return 'spec';
  if (/^ontology\/notes\/[^/]+\.ttl$/u.test(path)) return 'ontology';
  if (/^core\/[^/]+\/src\/.+\.rs$/u.test(path)) return 'code';
  if (/^core\/[^/]+\/(?:tests|benches)\/.+\.rs$/u.test(path)) return 'test';
  if (/^tests\/.+\.sh$/u.test(path)) return 'test';
  if (/^frontend\/src\/.+\.(?:ts|tsx|js|jsx)$/u.test(path)) return 'code';
  if (/^frontend\/test\/.+\.(?:ts|tsx|js|jsx|mjs)$/u.test(path)) return 'test';
  if (/^tools\/[^/]+$/u.test(path) && !path.endsWith('.md')) return 'code';
  if (
    path === 'README.md' ||
    path === 'core/README.md' ||
    path === 'frontend/README.md' ||
    path === 'ontology/README.md' ||
    /^about\/lay-and-land\/verticals\/[^/]+\.md$/u.test(path) ||
    /^docs\/[^/]+\.md$/u.test(path)
  ) {
    return 'doc';
  }
  return null;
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

/**
 * Memoizable per-blob static feature extraction (keyed purely by blob OID!).
 * Runs ONCE per unique content hash across the entire repository history.
 */
function parseBlobFacts(oid, buf) {
  if (!buf || buf.includes(0)) return { binaryOrSecret: true };
  const text = buf.toString('utf8');
  if (hasSecretContent(text)) return { binaryOrSecret: true };

  const lineCount = countLines(text);
  const lines = text.split(/\r?\n/u);
  const topLines = lines.slice(0, 50).join('\n');
  const titleMatch = /^#\s+(.+)$/mu.exec(topLines);
  const title = titleMatch ? titleMatch[1].replace(/\s+Specification$/iu, '').trim() : null;
  const headerSpecs = [...new Set([...topLines.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)].map((m) => m[1]))].sort();
  const allSpecs = [...new Set([...text.matchAll(/openspec\/specs\/([a-z0-9-]+)/gu)].map((m) => m[1]))].sort();
  const reqCitations = [...new Set([...text.matchAll(/\bREQ-[a-z0-9-]+-\d+\b/gu)].map((m) => m[0]))].slice(0, 8);
  const hasInlineTest = /#\[cfg\(test\)\]/u.test(text);
  const cargoNameMatch = /^\s*name\s*=\s*"([^"]+)"/mu.exec(topLines);
  const cargoName = cargoNameMatch ? cargoNameMatch[1] : null;

  // Raw Rust mod/use stems (resolved against each frame's path set in O(imports)).
  const cleaned = stripRustComments(text);
  const rustMods = [...cleaned.matchAll(/\b(?:pub(?:\([^)]*\))?\s+)?mod\s+([a-zA-Z0-9_]+)\s*;/gu)].map((m) => m[1]);
  const rustUses = [];
  for (const um of cleaned.matchAll(/\b(?:pub(?:\([^)]*\))?\s+)?use\s+([\s\S]*?);/gu)) {
    const rawTree = um[1].replace(/\s+/gu, ' ').trim();
    for (const item of expandRustUseTree('', rawTree)) {
      rustUses.push(item);
    }
  }
  // Raw crate::mod stems for test-import detection + relative TS/JS import specifiers.
  const testImportMatches = [...text.matchAll(/\b([a-zA-Z0-9_]+)\s*::\s*([a-zA-Z0-9_]+)/gu)].map((m) => `${m[1]}::${m[2]}`);
  const tsSpecifiers = [...new Set([...cleaned.matchAll(/\b(?:import|export)\s+(?:[^'"\n]*?\s+from\s+)?['"](\.[^'"]+)['"]/gu)].map((m) => m[1]))];

  return {
    binaryOrSecret: false,
    lineCount,
    title,
    headerSpecs,
    allSpecs,
    reqCitations,
    hasInlineTest,
    cargoName,
    rustMods,
    rustUses,
    testImportMatches,
    tsSpecifiers,
    rawText: lines.length <= 200 ? text : null, // Only kept for tiny files like openspec/unbuilt.
  };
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

function resolveRustImportsFromFacts(filePath, facts, allCodePathSet, crateRootByName) {
  const m = /^core\/([^/]+)\/src\/(.+)$/u.exec(filePath);
  if (!m) return [];
  const crateName = m[1];
  const relInsideSrc = m[2];
  const crateSrcDir = `core/${crateName}/src`;
  const curDir = filePath.slice(0, filePath.lastIndexOf('/'));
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
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) continue;
    entries.push({ mode, oid, size, path });
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return entries;
}

function readBlobsByOid(repo, oids) {
  if (oids.length === 0) return new Map();
  const input = oids.join('\n') + '\n';
  const out = gitBuf(repo, ['cat-file', '--batch'], input);
  const map = new Map();
  let offset = 0;
  for (const oid of oids) {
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
  return map;
}

function main() {
  const t0 = Date.now();
  const headFull = gitText(TARGET_REPO, ['rev-parse', 'HEAD']).trim();
  const headShort = headFull.slice(0, 12);

  // 1. Collect all first-parent commits chronologically and pick the last commit of each calendar day.
  const logHeaderRaw = gitText(TARGET_REPO, [
    'log', '-m', '--first-parent', '--reverse', '--format=%H\t%ct\t%cI\t%cs\t%s', 'HEAD',
  ]);
  const commits = logHeaderRaw
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line, idx) => {
      const [sha, ct, iso, day, ...rest] = line.split('\t');
      return {
        index: idx + 1,
        sha,
        shortSha: sha.slice(0, 12),
        epoch: Number.parseInt(ct, 10),
        iso,
        day,
        subject: rest.join('\t'),
      };
    });

  const dayMap = new Map();
  for (const c of commits) {
    dayMap.set(c.day, c); // Last commit of each calendar day
  }
  const keyframes = [...dayMap.values()].sort((a, b) => a.epoch - b.epoch);
  const keyframeSet = new Set(keyframes.map((k) => k.sha));

  // 2. Single chronological `--no-renames` git log pass computing exact cumulative history at every keyframe!
  const histBuf = gitBuf(TARGET_REPO, [
    'log', '-m', '--first-parent', '--no-renames', '--reverse', '-z', '--numstat', '--format=%x1e%H%x00%ct%x00', 'HEAD',
  ]);
  const histChunks = histBuf.toString('utf8').split('\x1e');
  const runningHistory = new Map(); // path -> { commits, lastEpoch }
  const historyAtKeyframe = new Map(); // sha -> Map<path, { commits, lastEpoch }>
  const commitCountsByDay = new Map();

  for (const chunk of histChunks) {
    if (!chunk) continue;
    const tokens = chunk.split('\0');
    const sha = tokens[0].trim();
    const epoch = Number.parseInt((tokens[1] || '').trim(), 10);
    if (!sha || !Number.isFinite(epoch)) continue;
    const seen = new Set();
    for (let i = 2; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!tok) continue;
      const cleaned = tok.replace(/^\r?\n+/u, '');
      const m = /^(\d+|-)\t(\d+|-)\t(.+)$/u.exec(cleaned);
      if (!m) continue;
      const filePath = m[3];
      if (seen.has(filePath)) continue;
      seen.add(filePath);
      const cur = runningHistory.get(filePath);
      if (cur === undefined) runningHistory.set(filePath, { commits: 1, lastEpoch: epoch });
      else runningHistory.set(filePath, { commits: cur.commits + 1, lastEpoch: Math.max(cur.lastEpoch, epoch) });
    }
    if (keyframeSet.has(sha)) {
      const snapMap = new Map();
      for (const [p, v] of runningHistory.entries()) snapMap.set(p, { ...v });
      historyAtKeyframe.set(sha, snapMap);
    }
  }

  for (const c of commits) {
    commitCountsByDay.set(c.day, (commitCountsByDay.get(c.day) ?? 0) + 1);
  }

  // 3. List trees for every keyframe & gather the deduplicated set of unique blob OIDs to read/parse ONCE!
  const frameTrees = new Map();
  const uniqueOidsToRead = new Set();
  let totalEntries = 0;

  for (const kf of keyframes) {
    const entries = parseLsTree(TARGET_REPO, kf.sha);
    frameTrees.set(kf.sha, entries);
    totalEntries += entries.length;
    for (const e of entries) {
      if (isSecretPath(e.path)) continue;
      if (vaultGroupForPath(e.path) !== null) continue;
      if (
        classifyRole(e.path) !== null ||
        /^core\/[^/]+\/Cargo\.toml$/u.test(e.path) ||
        e.path === 'openspec/unbuilt'
      ) {
        uniqueOidsToRead.add(e.oid);
      }
    }
  }

  // 4. Single batched `git cat-file --batch` + content-addressed parse cache!
  const uniqueOidList = [...uniqueOidsToRead].sort();
  const blobBuffers = readBlobsByOid(TARGET_REPO, uniqueOidList);
  const parsedCache = new Map(); // oid -> parsed facts
  for (const oid of uniqueOidList) {
    parsedCache.set(oid, parseBlobFacts(oid, blobBuffers.get(oid)));
  }

  // 5. Assemble each lightweight deterministic keyframe snapshot (code + civic annexes + vaults; tests summarized via linkage).
  const frames = [];
  for (let fi = 0; fi < keyframes.length; fi += 1) {
    const kf = keyframes[fi];
    const entries = frameTrees.get(kf.sha);
    const hist = historyAtKeyframe.get(kf.sha) || new Map();

    const crateRootByName = new Map();
    const unbuiltSlugs = new Set();
    const capSlugs = new Set();
    const crateTestCount = new Map();
    const directTestImportStems = new Map();
    const testFileStems = new Map();
    let frontendTestCount = 0;
    const frontendDirectImportedPaths = new Set();
    const frontendTestStems = new Set();
    const frontendSrcPathSet = new Set(
      entries.filter((e) => /^frontend\/src\/.+\.(?:ts|tsx|js|jsx)$/u.test(e.path)).map((e) => e.path),
    );

    for (const e of entries) {
      const ftm = /^frontend\/test\/(.+)\.(?:ts|tsx|js|jsx|mjs)$/u.exec(e.path);
      if (ftm) {
        frontendTestCount += 1;
        frontendTestStems.add(ftm[1].split('/').pop().replace(/\.test$/u, '').toLowerCase());
        const f = parsedCache.get(e.oid);
        if (f && !f.binaryOrSecret) {
          for (const target of resolveTsImportsFromFacts(e.path, f.tsSpecifiers, frontendSrcPathSet)) {
            frontendDirectImportedPaths.add(target);
          }
        }
      }
      const cm = /^core\/([^/]+)\/Cargo\.toml$/u.exec(e.path);
      if (cm) {
        const f = parsedCache.get(e.oid);
        const cname = (f?.cargoName || cm[1]).replaceAll('-', '_');
        crateRootByName.set(cname, `core/${cm[1]}/src`);
        crateRootByName.set(cm[1], `core/${cm[1]}/src`);
      }
      if (e.path === 'openspec/unbuilt') {
        const f = parsedCache.get(e.oid);
        if (f?.rawText) {
          for (const line of f.rawText.split(/\r?\n/u)) {
            const cl = line.trim().replace(/^#.*$/u, '').trim();
            if (!cl) continue;
            const slug = cl.split(/\s+/u)[0].replace(/^openspec\/specs\//u, '').replace(/\/.*$/u, '');
            if (slug) unbuiltSlugs.add(slug);
          }
        }
      }
      const sm = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(e.path);
      if (sm) capSlugs.add(sm[1]);

      const tm = /^core\/([^/]+)\/tests\/(.+)\.rs$/u.exec(e.path);
      if (tm) {
        const crate = tm[1];
        const stem = tm[2].split('/').pop();
        crateTestCount.set(crate, (crateTestCount.get(crate) ?? 0) + 1);
        if (!testFileStems.has(crate)) testFileStems.set(crate, new Set());
        testFileStems.get(crate).add(stem);
        if (!directTestImportStems.has(crate)) directTestImportStems.set(crate, new Set());
        const f = parsedCache.get(e.oid);
        if (f && !f.binaryOrSecret) {
          const prefix = `${crate.replaceAll('-', '_')}::`;
          for (const imp of f.testImportMatches) {
            if (imp.startsWith(prefix)) directTestImportStems.get(crate).add(imp.slice(prefix.length));
          }
        }
      }
    }

    const capabilities = [];
    for (const slug of [...capSlugs].sort()) {
      const specPath = `openspec/specs/${slug}/spec.md`;
      const entry = entries.find((x) => x.path === specPath);
      const f = entry ? parsedCache.get(entry.oid) : null;
      const deps = (f?.allSpecs || []).filter((s) => s !== slug && capSlugs.has(s));
      capabilities.push({
        id: slug,
        name: f?.title || slug,
        declaredBy: specPath,
        ...(deps.length > 0 ? { dependsOn: deps } : {}),
        ...(unbuiltSlugs.has(slug) ? { unbuilt: true } : {}),
      });
    }

    const allCodePathSet = new Set();
    const vaultBuckets = new Map();
    const kept = [];
    let secretCount = 0;

    for (const e of entries) {
      if (isSecretPath(e.path)) {
        secretCount += 1;
        continue;
      }
      const vault = vaultGroupForPath(e.path);
      if (vault !== null) {
        const h = hist.get(e.path);
        const cur = vaultBuckets.get(vault.id);
        if (!cur) {
          vaultBuckets.set(vault.id, { ...vault, count: 1, sizeBytes: e.size, commits: h?.commits ?? 0, lastEpoch: h?.lastEpoch ?? kf.epoch });
        } else {
          cur.count += 1;
          cur.sizeBytes += e.size;
          cur.commits = Math.max(cur.commits, h?.commits ?? 0);
          if (h && h.lastEpoch > cur.lastEpoch) cur.lastEpoch = h.lastEpoch;
        }
        continue;
      }
      const role = classifyRole(e.path);
      if (role === null || role === 'test') continue; // Timelapse renders code, civic annexes, and vaults cleanly.
      const f = parsedCache.get(e.oid);
      if (!f || f.binaryOrSecret) {
        secretCount += 1;
        continue;
      }
      kept.push({ entry: e, role, facts: f });
      if (role === 'code') allCodePathSet.add(e.path);
    }

    const files = [];
    for (const { entry, role, facts } of kept) {
      const h = hist.get(entry.path);
      const commitCount = h?.commits ?? null;
      const lastCommitDaysAgo = h !== undefined ? Math.max(0, Math.round((kf.epoch - h.lastEpoch) / 86400)) : null;

      const ownSpec = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(entry.path);
      const capIds = [...new Set([...facts.headerSpecs.filter((s) => capSlugs.has(s)), ...(ownSpec && capSlugs.has(ownSpec[1]) ? [ownSpec[1]] : [])])].sort();

      let testLinkage = 'unknown';
      let hasPairedTest = null;
      let testFileCount = null;
      const coreMatch = /^core\/([^/]+)\/src\/(.+)\.rs$/u.exec(entry.path);
      if (coreMatch) {
        const crate = coreMatch[1];
        const stem = coreMatch[2].split('/').pop();
        const ct = crateTestCount.get(crate) ?? 0;
        if (facts.hasInlineTest) { testLinkage = 'inline'; hasPairedTest = true; testFileCount = Math.max(1, ct); }
        else if (directTestImportStems.get(crate)?.has(stem)) { testLinkage = 'direct-import'; hasPairedTest = true; testFileCount = ct; }
        else if (testFileStems.get(crate)?.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = ct; }
        else if (ct > 0) { testLinkage = 'crate-tested'; hasPairedTest = true; testFileCount = ct; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (/^frontend\/src\/.+\.(?:ts|tsx|js|jsx)$/u.test(entry.path)) {
        const stem = entry.path.split('/').pop().replace(/\.(?:ts|tsx|js|jsx)$/u, '').toLowerCase();
        if (frontendDirectImportedPaths.has(entry.path)) { testLinkage = 'direct-import'; hasPairedTest = true; testFileCount = frontendTestCount; }
        else if (frontendTestStems.has(stem)) { testLinkage = 'stem-paired'; hasPairedTest = true; testFileCount = frontendTestCount; }
        else if (frontendTestCount > 0) { testLinkage = 'crate-tested'; hasPairedTest = true; testFileCount = frontendTestCount; }
        else { testLinkage = 'none'; hasPairedTest = false; testFileCount = 0; }
      } else if (role === 'code') {
        testLinkage = 'none'; hasPairedTest = false; testFileCount = 0;
      }

      const imports = entry.path.endsWith('.rs') && role === 'code'
        ? resolveRustImportsFromFacts(entry.path, facts, allCodePathSet, crateRootByName)
        : /\.(?:ts|tsx|js|jsx)$/u.test(entry.path) && role === 'code'
          ? resolveTsImportsFromFacts(entry.path, facts.tsSpecifiers, allCodePathSet)
          : [];

      const crateOrGroup = coreMatch
        ? `core/${coreMatch[1]}`
        : entry.path.startsWith('openspec/') ? 'openspec/specs'
        : entry.path.startsWith('ontology/') ? 'ontology/notes'
        : entry.path.includes('/') ? entry.path.split('/')[0] : '(root)';

      let declaredPlacements;
      if (capIds.length > 1) {
        const infraNames = new Set(['lib.rs', 'graph.rs', 'journal.rs', 'store.rs', 'commit.rs', 'engine.rs']);
        if (infraNames.has(entry.path.split('/').pop())) declaredPlacements = ['shared-infrastructure'];
      }

      files.push({
        id: `f:${sha256(entry.path).slice(0, 10)}`,
        path: entry.path,
        resourceKind: role,
        language: languageForPath(entry.path),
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
        mappingSource: ownSpec ? 'declared-map' : capIds.length > 0 ? 'header-citation' : 'unmapped',
        crateOrGroup,
      });
    }

    for (const vault of [...vaultBuckets.values()].sort((a, b) => (a.path < b.path ? -1 : 1))) {
      files.push({
        id: vault.id,
        path: vault.path,
        resourceKind: 'vault',
        language: vault.language,
        lineCount: null,
        sizeBytes: vault.sizeBytes,
        commitCount: vault.commits,
        lastCommitDaysAgo: Math.max(0, Math.round((kf.epoch - vault.lastEpoch) / 86400)),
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

    const isLatest = fi === keyframes.length - 1;
    const codeLoc = files.filter((f) => f.resourceKind === 'code').reduce((s, f) => s + (f.lineCount || 0), 0);
    const codeFilesCount = files.filter((f) => f.resourceKind === 'code').length;

    frames.push({
      frameIndex: fi,
      day: kf.day,
      commitNumber: kf.index,
      commitsOnDay: commitCountsByDay.get(kf.day) ?? 1,
      subject: kf.subject,
      codeFilesCount,
      codeLoc,
      isLatest,
      supersededBy: isLatest ? null : headShort,
      snapshot: {
        schemaVersion: 'orrery-snapshot/1.0',
        projectId: PROJECT_ID,
        projectName: PROJECT_NAME,
        selfObservation: false,
        evaluation: {
          snapshotRevision: kf.shortSha,
          capturedAt: kf.iso,
          asOfInstant: kf.iso,
          sourceLabel: isLatest
            ? `read-only git snapshot (${PROJECT_ID}@${kf.shortSha})`
            : `historical keyframe (${kf.day} · Superseded by ${headShort})`,
          freshness: isLatest ? 'fresh' : 'superseded',
          gitHistoryFidelity: 'first-parent-no-renames',
        },
        capabilities,
        files,
        secretExclusions: {
          sealedZoneCount: secretCount >= 3 ? secretCount : 0,
          minimumAggregationThreshold: 3,
          suppressedBelowThreshold: secretCount > 0 && secretCount < 3,
          excludedPathDigests: [],
        },
      },
    });
  }

  const output = {
    schemaVersion: 'orrery-timelapse/1.0',
    projectId: PROJECT_ID,
    projectName: PROJECT_NAME,
    headRevision: headShort,
    totalCommits: commits.length,
    uniqueBlobsParsed: uniqueOidList.length,
    totalTreeEntries: totalEntries,
    generatedMs: Date.now() - t0,
    frames,
  };

  mkdirSync(dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, JSON.stringify(output), 'utf8');

  const outBytes = Buffer.byteLength(JSON.stringify(output), 'utf8');
  console.log(
    JSON.stringify(
      {
        ok: true,
        frames: frames.length,
        totalCommits: commits.length,
        totalTreeEntries: totalEntries,
        uniqueBlobsParsed: uniqueOidList.length,
        elapsedMs: output.generatedMs,
        bytes: outBytes,
        summary: frames.map((f) => `${f.day} (#${f.commitNumber} ${f.snapshot.evaluation.snapshotRevision.slice(0, 7)}): ${f.codeFilesCount} code, ${f.codeLoc} LOC, ${f.snapshot.capabilities.length} specs`),
      },
      null,
      2,
    ),
  );
}

main();
