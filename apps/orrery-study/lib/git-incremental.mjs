/**
 * Shared read-only O(new commits) Git incremental-refresh & shallow-boundary helpers
 * for `observe.mjs`, `observe-timelapse.mjs`, and `orrery-cli.mjs`
 * (`REQ-orrery-map-surface-016`, `Codex E3`, `Codex E4`, `Claude Eng A4`, `SEC-3`, `SEC-5`).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { SECRET_POLICY_DIGEST } from '../../../packages/orrery-core/dist/index.js';

export const HISTORY_CACHE_SCHEMA = 'orrery-history-cache/1.1';
export const HISTORY_CACHE_PARSER_VERSION = '2026-12-27-v7';
/**
 * Automatically combines parser version with `@syzygy/orrery-core`'s live `SECRET_POLICY_DIGEST`
 * so any secret-pattern tightening invalidates BOTH history caches AND persisted artifacts
 * even on unchanged HEAD (`Claude R2-1`, `Codex R2-1 E5`, `agy R2-1`).
 */
export const OBSERVATION_POLICY_VERSION = `${HISTORY_CACHE_PARSER_VERSION}:${SECRET_POLICY_DIGEST}`;

/**
 * Inspects shallow repository status AND computes a fast O(1) content digest of `$GIT_DIR/shallow`
 * so shallow-clone deepening (depth 2 -> depth 4 while remaining shallow!) and unshallowing
 * (`shallow` -> `full`) are always detected deterministically without walking commit history.
 *
 * Fail-closed (`Codex E3`, `VIS-2`): NEVER turns a failed Git probe into `{ isShallow: false, shallowDigest: 'none' }`
 * or matching repeated `'shallow-unreadable'` tokens. Callers MUST check `ok === true` before authorizing reuse!
 */
export function inspectShallowBoundary(repo, gitTextFn) {
  let isShallow = false;
  try {
    const out = gitTextFn(repo, ['rev-parse', '--is-shallow-repository']).trim();
    if (out !== 'true' && out !== 'false') {
      return { ok: false, isShallow: null, shallowDigest: null, error: `unexpected --is-shallow-repository output: ${out}` };
    }
    isShallow = out === 'true';
  } catch (err) {
    return {
      ok: false,
      isShallow: null,
      shallowDigest: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  if (!isShallow) {
    return { ok: true, isShallow: false, shallowDigest: 'none' };
  }
  try {
    const rawPath = gitTextFn(repo, ['rev-parse', '--git-path', 'shallow']).trim();
    if (!rawPath) {
      return { ok: false, isShallow: true, shallowDigest: null, error: 'empty --git-path shallow' };
    }
    const absPath = isAbsolute(rawPath) ? rawPath : resolve(repo, rawPath);
    if (!existsSync(absPath)) {
      return { ok: false, isShallow: true, shallowDigest: null, error: 'shallow boundary file missing on disk' };
    }
    const bytes = readFileSync(absPath);
    return {
      ok: true,
      isShallow: true,
      shallowDigest: createHash('sha256').update(bytes).digest('hex').slice(0, 16),
    };
  } catch (err) {
    return {
      ok: false,
      isShallow: true,
      shallowDigest: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Verifies in O(newCommits) whether `prevHeadSha` lies strictly on the first-parent chain
 * of `nextHeadSha` WITHOUT ever walking commits at or before `prevHeadSha` (`Codex E3`, `REQ-016`).
 *
 * Returns `{ onFirstParent: true, newCommitCount }` iff `prevHeadSha` is an ancestor of `nextHeadSha`
 * and the oldest commit in `--first-parent prevHeadSha..nextHeadSha` has `prevHeadSha` as its first parent.
 */
export function checkFirstParentAdvance(repo, prevHeadSha, nextHeadSha, gitTextFn) {
  if (!prevHeadSha || !nextHeadSha || prevHeadSha === nextHeadSha) {
    return { onFirstParent: false, newCommitCount: 0 };
  }
  try {
    gitTextFn(repo, ['merge-base', '--is-ancestor', prevHeadSha, nextHeadSha]);
  } catch {
    return { onFirstParent: false, newCommitCount: 0 };
  }
  try {
    const out = gitTextFn(repo, [
      'log',
      '--no-show-signature',
      '--first-parent',
      '--format=%H%x00%P',
      `${prevHeadSha}..${nextHeadSha}`,
    ]);
    const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return { onFirstParent: false, newCommitCount: 0 };
    const oldestLine = lines[lines.length - 1];
    const parts = oldestLine.split('\0');
    const firstParent = (parts[1] || '').trim().split(/\s+/u)[0] || '';
    if (firstParent !== prevHeadSha) {
      return { onFirstParent: false, newCommitCount: 0 };
    }
    return { onFirstParent: true, newCommitCount: lines.length };
  } catch {
    return { onFirstParent: false, newCommitCount: 0 };
  }
}

function canonicalizeObjectKeys(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = {};
  for (const k of Object.keys(obj).sort()) out[k] = obj[k];
  return out;
}

/**
 * Computes a deterministic SHA-256 integrity receipt over the ENTIRE serialized history cache
 * (including deleted-path `historyEntries`, `totalCommits`, `headFullSha`, `shallowDigest`, and
 * cached OID facts) so tampering or truncation of deleted-path history is caught fail-closed (`Codex E2`).
 */
export function computeHistoryCacheIntegritySha256(record) {
  const entries = Array.isArray(record.historyEntries)
    ? [...record.historyEntries]
        .filter((e) => Array.isArray(e) && typeof e[0] === 'string' && Number.isInteger(e[1]) && e[1] >= 1 && Number.isFinite(e[2]))
        .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    : [];
  const envelope = {
    schemaVersion: record.schemaVersion ?? HISTORY_CACHE_SCHEMA,
    parserVersion: record.parserVersion ?? HISTORY_CACHE_PARSER_VERSION,
    observationPolicyVersion: record.observationPolicyVersion ?? OBSERVATION_POLICY_VERSION,
    headFullSha: record.headFullSha ?? '',
    isShallow: record.isShallow === true,
    shallowDigest: record.shallowDigest ?? '',
    totalCommits: Number.isInteger(record.totalCommits) ? record.totalCommits : -1,
    historyEntries: entries,
    blobFactsByKey: canonicalizeObjectKeys(record.blobFactsByKey),
    timelapseFactsByOid: canonicalizeObjectKeys(record.timelapseFactsByOid),
  };
  return createHash('sha256').update(JSON.stringify(envelope)).digest('hex');
}

export function readHistoryCache(cachePath) {
  if (!cachePath || !existsSync(cachePath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(cachePath, 'utf8'));
    if (
      !parsed ||
      parsed.schemaVersion !== HISTORY_CACHE_SCHEMA ||
      parsed.parserVersion !== HISTORY_CACHE_PARSER_VERSION ||
      parsed.observationPolicyVersion !== OBSERVATION_POLICY_VERSION ||
      typeof parsed.headFullSha !== 'string' ||
      typeof parsed.integritySha256 !== 'string' ||
      !Array.isArray(parsed.historyEntries)
    ) {
      return null;
    }
    if (parsed.integritySha256 !== computeHistoryCacheIntegritySha256(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Validates that a cached `seedHistory` map is structurally complete against the live non-secret
 * tree at the cached HEAD (`Codex R2-1 E3b`, `Codex R2-2 E3`): rejects truncated, impossible
 * (`totalCommits === 0` on a populated repo), or out-of-range (`commits > totalCommits`) caches
 * so damaged caches NEVER silently publish `commitCount: null` or undercounted history!
 */
export function validateHistoryCacheCompleteness(seedHistory, livePaths, isSecretPathFn, totalCommits) {
  if (!(seedHistory instanceof Map)) return false;
  if (typeof totalCommits !== 'number' || !Number.isInteger(totalCommits) || totalCommits < 0) return false;
  let nonSecretCount = 0;
  for (const p of livePaths) {
    if (isSecretPathFn(p)) continue;
    nonSecretCount += 1;
    if (totalCommits === 0) return false;
    const h = seedHistory.get(p);
    if (
      !h ||
      !Number.isInteger(h.commits) ||
      h.commits < 1 ||
      h.commits > totalCommits ||
      !Number.isFinite(h.lastEpoch)
    ) {
      return false;
    }
  }
  return totalCommits === 0 ? nonSecretCount === 0 : true;
}

export function writeHistoryCacheAtomic(cachePath, payload) {
  if (!cachePath) return;
  mkdirSync(dirname(cachePath), { recursive: true });
  const tmpPath = `${cachePath}.tmp.${process.pid}.${Date.now()}`;
  try {
    const normalizedEntries = Array.isArray(payload.historyEntries)
      ? [...payload.historyEntries].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      : [];
    const baseDoc = {
      schemaVersion: HISTORY_CACHE_SCHEMA,
      parserVersion: HISTORY_CACHE_PARSER_VERSION,
      observationPolicyVersion: OBSERVATION_POLICY_VERSION,
      ...payload,
      historyEntries: normalizedEntries,
    };
    const integritySha256 = computeHistoryCacheIntegritySha256(baseDoc);
    writeFileSync(tmpPath, JSON.stringify({ ...baseDoc, integritySha256 }), 'utf8');
    renameSync(tmpPath, cachePath);
  } catch {
    try { rmSync(tmpPath, { force: true }); } catch { /* ignore */ }
  }
}
