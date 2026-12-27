/**
 * Single canonical read-only Git & source-fact helper layer shared by `observe.mjs`,
 * `observe-timelapse.mjs`, and `orrery-cli.mjs` (`Codex R2-1 S1/E3a/E7`, `agy R2-1 S-2`, `Claude R2-1`).
 * Guarantees identical Git isolation, structural NUL-framed pathname preservation (never stripping
 * filename-owned leading newlines or splitting on `\x1e`), identical 50-line header extraction,
 * and exception-safe per-file parsing across snapshot and timelapse observers.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  extractGoImportPaths,
  extractPythonImportSpecs,
  extractRustImportSpecs,
  extractTsImportSpecifiers,
  hasRustInlineTests,
  ISOLATED_GIT_CONFIG_ARGS,
  ISOLATED_GIT_ENV_OVERRIDES,
} from '../../../packages/orrery-core/dist/index.js';

export const SANITIZED_GIT_ENV = {
  PATH: process.env.PATH || '/usr/bin:/bin',
  ...ISOLATED_GIT_ENV_OVERRIDES,
};

export function safeDirectoryArgs(repo) {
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

export function gitBuf(repo, args, input) {
  return execFileSync('git', [...ISOLATED_GIT_CONFIG_ARGS, ...safeDirectoryArgs(repo), '-C', repo, ...args], {
    env: SANITIZED_GIT_ENV,
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
}

export function gitText(repo, args, input) {
  return gitBuf(repo, args, input).toString('utf8');
}

const RAW_DIFF_ENTRY_RE = /^:(\d{6}) (\d{6}) ([0-9a-f]{40}(?:[0-9a-f]{24})?) ([0-9a-f]{40}(?:[0-9a-f]{24})?) ([A-Z]+)$/u;
const SHA_EPOCH_HEADER_RE = /^([0-9a-f]{40}(?:[0-9a-f]{24})?) (\d+)$/u;
const COMMIT_SHA_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export const MAX_CAT_FILE_BATCH_BYTES = 48 * 1024 * 1024;
export const MAX_SINGLE_BLOB_BYTES = 32 * 1024 * 1024;

/**
 * Splits a raw NUL-delimited Git stdout buffer into Buffer slices without lossy UTF-8 replacement
 * (`Codex R2-2 E6`), so invalid UTF-8 pathname bytes never collide onto `\uFFFD`.
 */
function splitBufferByNul(buf) {
  const out = [];
  let start = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0) {
      out.push(buf.subarray(start, i));
      start = i + 1;
    }
  }
  if (start < buf.length) out.push(buf.subarray(start));
  return out;
}

/**
 * Decodes a raw Git pathname byte slice strictly as UTF-8 (`Codex R2-2 E6`).
 * Returns `null` for non-UTF-8 byte sequences so distinct invalid byte paths fail closed
 * instead of silently collapsing into identical `\uFFFD` filenames.
 */
export function decodeStrictUtf8Path(slice) {
  if (!slice || slice.length === 0) return null;
  try {
    return UTF8_FATAL_DECODER.decode(slice);
  } catch {
    return null;
  }
}

/**
 * Canonical `git ls-tree -r -z -l` reader shared by `observe.mjs` and `observe-timelapse.mjs`
 * (`Claude R2-2 Simpl`, `Codex R2-2 E6`).
 * Drops gitlinks (`160000`), symlinks (`120000`), and non-UTF-8 pathnames fail-closed.
 */
export function parseLsTreeEntries(repo, rev) {
  const buf = gitBuf(repo, ['ls-tree', '-r', '-z', '-l', rev]);
  const map = new Map();
  let start = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] !== 0) continue;
    const recBuf = buf.subarray(start, i);
    start = i + 1;
    if (recBuf.length === 0) continue;
    const tabIdx = recBuf.indexOf(0x09);
    if (tabIdx < 0) continue;
    const path = decodeStrictUtf8Path(recBuf.subarray(tabIdx + 1));
    if (!path) continue;
    const meta = recBuf.subarray(0, tabIdx).toString('utf8').trim().split(/\s+/u);
    const mode = meta[0];
    const type = meta[1];
    const oid = meta[2];
    const size = meta[3] === '-' ? 0 : (Number.parseInt(meta[3], 10) || 0);
    if (type !== 'blob' || (mode !== '100644' && mode !== '100755')) continue;
    map.set(path, { oid, mode, size });
  }
  return map;
}

/**
 * Shared byte-budgeted `git cat-file --batch` reader (`Claude R2-2 Simpl`).
 * Invokes `onBlob(req, bodyBuf | null)` for each `{ oid, size }` request; skips oversize (`>32 MiB`)
 * or missing blobs fail-closed with `null`.
 */
export function streamGitBlobsBatch(repo, requests, onBlob, maxEntriesPerChunk = 1500) {
  if (!requests || requests.length === 0) return;
  let chunk = [];
  let chunkBytes = 0;

  const flushChunk = () => {
    if (chunk.length === 0) return;
    const input = `${chunk.map((r) => r.oid).join('\n')}\n`;
    const out = gitBuf(repo, ['cat-file', '--batch'], input);
    let offset = 0;
    for (const req of chunk) {
      const nl = out.indexOf(0x0a, offset);
      if (nl === -1) {
        onBlob(req, null);
        continue;
      }
      const header = out.subarray(offset, nl).toString('utf8');
      offset = nl + 1;
      const parts = header.split(' ');
      if (parts[1] === 'missing' || parts.length < 3) {
        onBlob(req, null);
        continue;
      }
      const size = Number.parseInt(parts[2], 10);
      if (!Number.isFinite(size) || size < 0) {
        onBlob(req, null);
        continue;
      }
      const body = out.subarray(offset, offset + size);
      offset += size + 1;
      onBlob(req, body);
    }
    chunk = [];
    chunkBytes = 0;
  };

  for (const req of requests) {
    const sz = typeof req.size === 'number' && Number.isFinite(req.size) ? req.size : -1;
    if (sz < 0 || sz > MAX_SINGLE_BLOB_BYTES) {
      onBlob(req, null);
      continue;
    }
    const est = sz + 96;
    if (chunk.length > 0 && (chunk.length >= maxEntriesPerChunk || chunkBytes + est > MAX_CAT_FILE_BATCH_BYTES)) {
      flushChunk();
    }
    chunk.push(req);
    chunkBytes += est;
  }
  flushChunk();
}

/**
 * Strips AT MOST ONE leading Git framing newline from a metadata token (NEVER from a filename token!).
 */
function stripSingleFramingNewline(tok) {
  if (tok.startsWith('\r\n')) return tok.slice(2);
  if (tok.startsWith('\n')) return tok.slice(1);
  return tok;
}

/**
 * Structural NUL-framed first-parent Git history counter (`--raw --no-abbrev -z`, tree-only, zero blob diffs).
 * Consumes filenames strictly as the raw NUL-delimited byte slice immediately following `:mode mode oid oid status`,
 * preserving valid UTF-8 filenames (including leading `\n`, spaces, `\x1e`, emoji, literal `\`) while failing
 * closed on non-UTF-8 pathname byte sequences (`Codex R2-1 E3a`, `Codex R2-2 E6`).
 */
export function parseGitHistoryNoRenames(repo, revSpec, seedHistory = null) {
  const buf = gitBuf(repo, [
    'log',
    '--no-show-signature',
    '-m',
    '--first-parent',
    '--no-renames',
    '-z',
    '--raw',
    '--no-abbrev',
    '--format=%H %ct',
    revSpec,
  ]);
  const stats = seedHistory
    ? new Map([...seedHistory.entries()].map(([k, v]) => [k, { commits: v.commits, lastEpoch: v.lastEpoch }]))
    : new Map();
  let commitsWalked = 0;
  let currentSha = '';
  let currentEpoch = Number.NaN;
  let seenInCommit = new Set();

  const tokenBufs = splitBufferByNul(buf);
  for (let i = 0; i < tokenBufs.length; i += 1) {
    const rawSlice = tokenBufs[i];
    if (!rawSlice || rawSlice.length === 0) continue;
    const metaCandidate = stripSingleFramingNewline(rawSlice.toString('utf8'));
    const diffMatch = RAW_DIFF_ENTRY_RE.exec(metaCandidate);
    if (diffMatch) {
      const filePath = decodeStrictUtf8Path(tokenBufs[i + 1]);
      i += 1;
      if (filePath && Number.isFinite(currentEpoch) && !seenInCommit.has(filePath)) {
        seenInCommit.add(filePath);
        const cur = stats.get(filePath);
        if (cur === undefined) {
          stats.set(filePath, { commits: 1, lastEpoch: currentEpoch });
        } else {
          cur.commits += 1;
          if (currentEpoch > cur.lastEpoch) cur.lastEpoch = currentEpoch;
        }
      }
      continue;
    }
    const hdrMatch = SHA_EPOCH_HEADER_RE.exec(metaCandidate.trim());
    if (hdrMatch) {
      const sha = hdrMatch[1];
      const epoch = Number.parseInt(hdrMatch[2], 10);
      if (Number.isFinite(epoch)) {
        if (sha !== currentSha) {
          currentSha = sha;
          currentEpoch = epoch;
          seenInCommit = new Set();
          commitsWalked += 1;
        }
      }
    }
  }
  return { stats, commitsWalked };
}

/**
 * Structural NUL-framed parser for `git log --reverse --raw --no-abbrev -z --format=%H%x00%ct%x00%cI%x00%cs%x00%an%x00%s`
 * (zero `\x1e` splitting, strict UTF-8 filename decoding; `Codex R2-1 E3a`, `Codex R2-2 E6`).
 */
export function parseRawTimelapseCommits(rawBuf, screenCommitHeader) {
  const tokenBufs = splitBufferByNul(rawBuf);
  const commits = [];
  let cur = null;

  for (let i = 0; i < tokenBufs.length; i += 1) {
    const rawSlice = tokenBufs[i];
    if (rawSlice === undefined) break;
    const metaCandidate = stripSingleFramingNewline(rawSlice.toString('utf8'));
    const diffMatch = RAW_DIFF_ENTRY_RE.exec(metaCandidate);
    if (diffMatch) {
      const path = decodeStrictUtf8Path(tokenBufs[i + 1]);
      i += 1;
      if (cur && path) {
        cur.rawChanges.push({
          newMode: diffMatch[2],
          oldOid: diffMatch[3],
          newOid: diffMatch[4],
          status: diffMatch[5],
          path,
        });
      }
      continue;
    }
    const shaCandidate = metaCandidate.trim();
    if (COMMIT_SHA_RE.test(shaCandidate) && i + 5 < tokenBufs.length) {
      const epoch = Number.parseInt((tokenBufs[i + 1]?.toString('utf8') || '').trim(), 10);
      if (Number.isFinite(epoch)) {
        const iso = (tokenBufs[i + 2]?.toString('utf8') || '').trim();
        const day = (tokenBufs[i + 3]?.toString('utf8') || '').trim();
        const author = screenCommitHeader((tokenBufs[i + 4]?.toString('utf8') || '').trim());
        const subject = screenCommitHeader((tokenBufs[i + 5]?.toString('utf8') || '').trim());
        i += 5;
        if (cur && cur.sha === shaCandidate) {
          continue;
        }
        cur = {
          sha: shaCandidate,
          shortSha: shaCandidate.slice(0, 12),
          epoch,
          iso,
          day,
          author,
          subject,
          rawChanges: [],
        };
        commits.push(cur);
      }
    }
  }
  return commits;
}

/**
 * Shared top-of-file header extractor used identically by `observe.mjs` and `observe-timelapse.mjs`
 * (exact first `maxLines` lines with no arbitrary 4,096-byte cutoff; `Codex R2-1 E7`).
 */
export function extractTopHeaderLines(text, maxLines = 50) {
  if (!text) return '';
  let idx = 0;
  let seen = 0;
  while (seen < maxLines) {
    const nl = text.indexOf('\n', idx);
    if (nl === -1) return text;
    idx = nl + 1;
    seen += 1;
  }
  return text.slice(0, idx);
}

/**
 * Exception-safe per-file import & inline-test fact extractor (`Claude R2-1`, `Claude R2-2`, `agy R2-1 E-2`).
 * Passes `allowJsx: /\.[jt]sx$/iu.test(path)` so `.ts` generic arrow functions never trigger JSX scanning,
 * and surfaces `parseFailed: true` explicitly whenever an exception occurs so missing evidence degrades to
 * `Unknown` instead of masquerading as measured absence (`VIS-2`).
 */
export function safeExtractSourceImportAndTestFacts(path, role, lang, text) {
  let hasInlineTest = false;
  let rustSpecs = null;
  let tsSpecifiers = null;
  let pySpecs = null;
  let goImports = null;
  let parseFailed = false;
  const allowJsx = /\.[jt]sx$/iu.test(path || '');
  try {
    if (lang === 'rust') {
      if (role === 'code') hasInlineTest = hasRustInlineTests(text);
      if (role === 'code' || role === 'test') rustSpecs = extractRustImportSpecs(text);
    } else if ((lang === 'typescript' || lang === 'javascript') && (role === 'code' || role === 'test')) {
      tsSpecifiers = extractTsImportSpecifiers(text, { allowJsx });
    } else if (lang === 'python' && (role === 'code' || role === 'test')) {
      pySpecs = extractPythonImportSpecs(text);
    } else if (lang === 'go' && role === 'code') {
      goImports = extractGoImportPaths(text);
    }
  } catch {
    parseFailed = true;
    hasInlineTest = false;
    rustSpecs = null;
    tsSpecifiers = null;
    pySpecs = null;
    goImports = null;
  }
  return { hasInlineTest, rustSpecs, tsSpecifiers, pySpecs, goImports, parseFailed };
}

/**
 * Single deterministic, collision-free file-ID allocator shared by `observe.mjs` and
 * `observe-timelapse.mjs` (`Codex E2 + Simpl #2`, `Claude R5 #6`, `Codex R5 F11`, `RFC9-17`):
 * - Parses optional `.syzygy/map/file-identities.json` sorted by path (explicit-vs-explicit
 *   duplicates resolved deterministically by first sorted path; `v:` vault namespace reserved).
 * - `allocateIdsForPaths(paths)` reserves explicit IDs ONLY for explicit owners present in `paths`,
 *   preserving `RFC9-17` rename continuity for predecessor paths across earlier frames while
 *   disambiguating co-existing explicit OR generated collisions deterministically in lexical order.
 */
export function createFileIdAllocator(idMapRawText, isSecretPathFn, hasSecretContentFn, options = {}) {
  const explicitIdByPath = new Map();
  const explicitOwnerById = new Map();

  if (typeof idMapRawText === 'string' && idMapRawText.trim()) {
    try {
      const parsed = JSON.parse(idMapRawText);
      const entries = parsed && typeof parsed === 'object' ? (parsed.byPath ?? parsed) : null;
      if (entries && typeof entries === 'object') {
        const pairs = Object.entries(entries).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
        for (const [p, fid] of pairs) {
          if (typeof p !== 'string' || typeof fid !== 'string') continue;
          const trimmedId = fid.trim();
          if (
            !trimmedId ||
            trimmedId.startsWith('v:') ||
            isSecretPathFn(p) ||
            hasSecretContentFn(p) ||
            hasSecretContentFn(trimmedId)
          ) {
            continue;
          }
          if (explicitOwnerById.has(trimmedId)) continue;
          explicitIdByPath.set(p, trimmedId);
          explicitOwnerById.set(trimmedId, p);
        }
      }
    } catch {
      // Malformed optional identity map falls back cleanly to path-hash IDs.
    }
  }

  const hashHex =
    typeof options?.hashHex === 'function'
      ? options.hashHex
      : (s) => createHash('sha256').update(s, 'utf8').digest('hex');

  const baseHashCache = new Map();
  const baseIdForPath = (path) => {
    let base = baseHashCache.get(path);
    if (base === undefined) {
      base = `f:${hashHex(path).slice(0, 10)}`;
      baseHashCache.set(path, base);
    }
    return base;
  };

  const allocateIdsForPaths = (paths) => {
    const sorted = [...new Set(paths)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const idByPath = new Map();
    const usedIds = new Set();

    for (const p of sorted) {
      const explicit = explicitIdByPath.get(p);
      if (explicit !== undefined && !usedIds.has(explicit)) {
        idByPath.set(p, explicit);
        usedIds.add(explicit);
      }
    }

    for (const p of sorted) {
      if (idByPath.has(p)) continue;
      const base = baseIdForPath(p);
      if (!usedIds.has(base)) {
        idByPath.set(p, base);
        usedIds.add(base);
        continue;
      }
      let salt = 0;
      while (true) {
        const cand = `f:${hashHex(`collision:${salt}:${p}`).slice(0, 12)}`;
        if (!usedIds.has(cand)) {
          idByPath.set(p, cand);
          usedIds.add(cand);
          break;
        }
        salt += 1;
      }
    }
    return idByPath;
  };

  const assignedByPath = new Map();
  const generatedOwnerById = new Map();
  const idForPath = (path) => {
    const cached = assignedByPath.get(path);
    if (cached !== undefined) return cached;
    const explicit = explicitIdByPath.get(path);
    if (explicit !== undefined) {
      assignedByPath.set(path, explicit);
      return explicit;
    }
    const base = baseIdForPath(path);
    if (!explicitOwnerById.has(base) && (!generatedOwnerById.has(base) || generatedOwnerById.get(base) === path)) {
      assignedByPath.set(path, base);
      generatedOwnerById.set(base, path);
      return base;
    }
    let salt = 0;
    while (true) {
      const cand = `f:${hashHex(`collision:${salt}:${path}`).slice(0, 12)}`;
      if (!explicitOwnerById.has(cand) && (!generatedOwnerById.has(cand) || generatedOwnerById.get(cand) === path)) {
        assignedByPath.set(path, cand);
        generatedOwnerById.set(cand, path);
        return cand;
      }
      salt += 1;
    }
  };

  return { explicitIdByPath, explicitOwnerById, baseIdForPath, allocateIdsForPaths, idForPath };
}
