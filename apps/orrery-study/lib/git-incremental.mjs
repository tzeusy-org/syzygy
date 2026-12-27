/**
 * Shared read-only O(new commits) Git incremental-refresh & shallow-boundary helpers
 * for `observe.mjs`, `observe-timelapse.mjs`, and `orrery-cli.mjs`
 * (`REQ-orrery-map-surface-016`, `Codex E3`, `Codex E4`, `Claude Eng A4`, `SEC-3`, `SEC-5`).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

export const HISTORY_CACHE_SCHEMA = 'orrery-history-cache/1.1';
export const HISTORY_CACHE_PARSER_VERSION = '2026-12-27-v2';

/**
 * Inspects shallow repository status AND computes a fast O(1) content digest of `$GIT_DIR/shallow`
 * so shallow-clone deepening (depth 2 -> depth 4 while remaining shallow!) and unshallowing
 * (`shallow` -> `full`) are always detected deterministically without walking commit history.
 */
export function inspectShallowBoundary(repo, gitTextFn) {
  let isShallow = false;
  try {
    isShallow = gitTextFn(repo, ['rev-parse', '--is-shallow-repository']).trim() === 'true';
  } catch {
    isShallow = false;
  }
  if (!isShallow) {
    return { isShallow: false, shallowDigest: 'none' };
  }
  try {
    const rawPath = gitTextFn(repo, ['rev-parse', '--git-path', 'shallow']).trim();
    const absPath = isAbsolute(rawPath) ? rawPath : resolve(repo, rawPath);
    if (existsSync(absPath)) {
      const bytes = readFileSync(absPath);
      return {
        isShallow: true,
        shallowDigest: createHash('sha256').update(bytes).digest('hex').slice(0, 16),
      };
    }
  } catch {
    // Fall back to marker indicating shallow without readable shallow file
  }
  return { isShallow: true, shallowDigest: 'shallow-unreadable' };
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

export function readHistoryCache(cachePath) {
  if (!cachePath || !existsSync(cachePath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(cachePath, 'utf8'));
    if (
      !parsed ||
      parsed.schemaVersion !== HISTORY_CACHE_SCHEMA ||
      parsed.parserVersion !== HISTORY_CACHE_PARSER_VERSION ||
      typeof parsed.headFullSha !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeHistoryCacheAtomic(cachePath, payload) {
  if (!cachePath) return;
  mkdirSync(dirname(cachePath), { recursive: true });
  const tmpPath = `${cachePath}.tmp.${process.pid}.${Date.now()}`;
  try {
    writeFileSync(
      tmpPath,
      JSON.stringify({
        schemaVersion: HISTORY_CACHE_SCHEMA,
        parserVersion: HISTORY_CACHE_PARSER_VERSION,
        ...payload,
      }),
      'utf8',
    );
    renameSync(tmpPath, cachePath);
  } catch {
    try { rmSync(tmpPath, { force: true }); } catch { /* ignore */ }
  }
}
