/**
 * Read-only, SEC-3 / SEC-5 screened source-excerpt extractor for Orrery.
 *
 * Reads exact file bytes from a pinned Git revision via isolated Git (`git show`),
 * detects the enclosing function/method/block around a target `file:line_number`,
 * and returns a bounded scrollable snippet (never touching the working tree and
 * refusing any secret-excluded or binary path).
 */
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  detectUnclassifiableContent,
  hasSecretContent,
  ISOLATED_GIT_CONFIG_ARGS,
  ISOLATED_GIT_ENV_OVERRIDES,
  isSecretExcludedPath,
  languageForObservedPath,
  normalizeGitRepoPath,
  normalizeRepoPath,
  screenTextFailClosed,
  type OrrerySnapshot,
} from '@syzygy/orrery-core';

const SANITIZED_ENV: NodeJS.ProcessEnv = {
  PATH: process.env['PATH'] || '/usr/bin:/bin',
  ...ISOLATED_GIT_ENV_OVERRIDES,
};

const MAX_FILE_CACHE_ENTRIES = 128;

/**
 * Builds scoped `-c safe.directory=<path>` flags for the configured target repository so
 * cross-user read-only `git show` (e.g. a `tze`-owned daemon reading an `orca`-owned repo)
 * succeeds under Git 2.35.2+ ownership checks without ever passing wildcard `safe.directory=*`.
 */
export function resolveSafeDirectoryArgs(repoPath: string): readonly string[] {
  const trimmed = String(repoPath || '').trim();
  if (!trimmed || trimmed === '*') return [];
  const lexical = resolve(trimmed);
  const dirs = new Set<string>();
  try {
    dirs.add(realpathSync(lexical));
  } catch {
    // Keep lexical path when repoPath cannot be resolved yet (e.g. unit test fixture).
  }
  dirs.add(lexical);
  const args: string[] = [];
  for (const dir of dirs) {
    if (dir && dir !== '*') {
      args.push('-c', `safe.directory=${dir}`);
    }
  }
  return args;
}

/**
 * Returns the full isolated `git` argument list for reading a pinned revision blob without
 * touching hooks, fsmonitor, replace refs, system config, or wildcard `safe.directory`.
 */
export function buildIsolatedGitShowArgs(repoPath: string, rev: string, normalizedPath: string): readonly string[] {
  return [
    ...ISOLATED_GIT_CONFIG_ARGS,
    ...resolveSafeDirectoryArgs(repoPath),
    '-C',
    repoPath,
    'show',
    `${rev}:${normalizedPath}`,
  ];
}

function languageForPath(filePath: string): string {
  return languageForObservedPath(filePath);
}

export interface EnclosingFunctionSpan {
  readonly fnStartLine: number;
  readonly fnEndLine: number;
  readonly enclosingSymbol: string | null;
}

/**
 * Brace- and indentation-aware enclosing function/symbol finder (zero-exec, fast).
 * Returns 1-indexed `{ fnStartLine, fnEndLine, enclosingSymbol }` around `targetLine`.
 */
export function detectEnclosingFunction(
  lines: readonly string[],
  targetLine: number,
  language: string,
): EnclosingFunctionSpan {
  const total = lines.length;
  const clamped = Math.max(1, Math.min(total, targetLine || 1));

  if (language === 'rust' || language === 'typescript' || language === 'javascript') {
    const fnRe =
      language === 'rust'
        ? /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?(?:const\s+)?(?:extern\s+"[^"]+"\s+)?fn\s+([A-Za-z0-9_]+)/u
        : /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s+([A-Za-z0-9_$]+)|(?:public|private|protected|static|readonly|\s)*(?:async\s+)?([A-Za-z0-9_$]+)\s*\([^)]*\)\s*(?::[^{]+)?\{)/u;
    const blockRe =
      language === 'rust'
        ? /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:trait|impl|struct|enum)\s+([A-Za-z0-9_<>: ]+)/u
        : /^\s*(?:export\s+)?(?:class|interface)\s+([A-Za-z0-9_$]+)/u;

    let bestStart: number | null = null;
    let bestEnd: number | null = null;
    let bestName: string | null = null;

    for (let i = clamped - 1; i >= Math.max(0, clamped - 240); i -= 1) {
      const line = lines[i] ?? '';
      const fm = fnRe.exec(line);
      const bm = fm ? null : blockRe.exec(line);
      if (!fm && !bm) continue;
      const name = fm ? (fm[1] || fm[2] || '').trim() : (bm![1] || '').trim();
      let depth = 0;
      let sawOpen = false;
      let endIdx = i;
      for (let j = i; j < Math.min(total, i + 420); j += 1) {
        const s = lines[j] ?? '';
        const clean = s.replace(/\/\/[^\n]*/u, '').replace(/"(?:\\.|[^"\\])*"/gu, '""');
        for (let k = 0; k < clean.length; k += 1) {
          if (clean[k] === '{') {
            depth += 1;
            sawOpen = true;
          } else if (clean[k] === '}') {
            depth -= 1;
          }
        }
        endIdx = j;
        if (sawOpen && depth <= 0) break;
        if (!sawOpen && j - i > 12) break;
      }
      if ((sawOpen && endIdx + 1 >= clamped) || (!sawOpen && Math.abs(i + 1 - clamped) <= 3)) {
        bestStart = i + 1;
        bestEnd = sawOpen ? endIdx + 1 : Math.min(total, i + 5);
        bestName = name || null;
        if (fm) break;
      }
    }

    if (bestStart !== null && bestEnd !== null) {
      return { fnStartLine: bestStart, fnEndLine: bestEnd, enclosingSymbol: bestName };
    }
  } else if (language === 'python') {
    const defRe = /^(\s*)(?:async\s+)?(?:def|class)\s+([A-Za-z0-9_]+)/u;
    for (let i = clamped - 1; i >= Math.max(0, clamped - 200); i -= 1) {
      const m = defRe.exec(lines[i] ?? '');
      if (!m) continue;
      const indent = m[1]!.length;
      let endIdx = i;
      for (let j = i + 1; j < Math.min(total, i + 260); j += 1) {
        const t = lines[j] ?? '';
        if (t.trim() === '') {
          endIdx = j;
          continue;
        }
        const curIndent = /^(\s*)/u.exec(t)![1]!.length;
        if (curIndent <= indent) break;
        endIdx = j;
      }
      if (endIdx + 1 >= clamped) {
        return { fnStartLine: i + 1, fnEndLine: endIdx + 1, enclosingSymbol: m[2] ?? null };
      }
    }
  }

  return {
    fnStartLine: Math.max(1, clamped - 6),
    fnEndLine: Math.min(total, clamped + 18),
    enclosingSymbol: null,
  };
}

export interface SourceExcerptResult {
  readonly ok: boolean;
  readonly status: number;
  readonly error?: string;
  readonly excerpt?: {
    readonly path: string;
    readonly revision: string;
    readonly language: string;
    readonly totalLines: number;
    readonly requestedLine: number;
    readonly requestedEndLine: number | null;
    readonly highlightLine: number | null;
    readonly highlightEndLine: number | null;
    readonly outOfRange: boolean;
    readonly fnStartLine: number | null;
    readonly fnEndLine: number | null;
    readonly enclosingSymbol: string | null;
    readonly startLine: number | null;
    readonly endLine: number | null;
    readonly lines: readonly { readonly num: number; readonly text: string }[];
    readonly detail?: string;
  };
}

export class SourceExcerptProvider {
  readonly repoPath: string;
  readonly snapshot: OrrerySnapshot;
  readonly fileCache = new Map<string, string[] | null>();

  constructor(repoPath: string, snapshot: OrrerySnapshot) {
    this.repoPath = repoPath;
    this.snapshot = snapshot;
  }

  private cacheSet(key: string, value: string[] | null): void {
    if (this.fileCache.has(key)) {
      this.fileCache.delete(key);
    } else if (this.fileCache.size >= MAX_FILE_CACHE_ENTRIES) {
      const oldestKey = this.fileCache.keys().next().value;
      if (oldestKey !== undefined) this.fileCache.delete(oldestKey);
    }
    this.fileCache.set(key, value);
  }

  readFileLines(rev: string, normalizedPath: string): string[] | null {
    if (!this.repoPath || !this.repoPath.trim()) return null;
    const key = `${rev}:${normalizedPath}`;
    if (this.fileCache.has(key)) {
      const hit = this.fileCache.get(key) ?? null;
      this.fileCache.delete(key);
      this.fileCache.set(key, hit);
      return hit;
    }
    try {
      const buf = execFileSync(
        'git',
        buildIsolatedGitShowArgs(this.repoPath, rev, normalizedPath),
        { env: SANITIZED_ENV, maxBuffer: 8 * 1024 * 1024 },
      );
      if (buf.includes(0)) {
        this.cacheSet(key, null);
        return null;
      }
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch {
        this.cacheSet(key, null);
        return null;
      }
      if (detectUnclassifiableContent(text).unclassifiable || hasSecretContent(text)) {
        this.cacheSet(key, null);
        return null;
      }
      const lines = text.split(/\r?\n/u);
      if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
      this.cacheSet(key, lines);
      return lines;
    } catch {
      this.cacheSet(key, null);
      return null;
    }
  }

  getExcerpt(
    rawPath: string,
    lineInput: number,
    revOverride?: string,
    endLineInput?: number,
    snapshotOverride?: OrrerySnapshot,
  ): SourceExcerptResult {
    const activeSnap = snapshotOverride || this.snapshot;
    const normalized = normalizeGitRepoPath(rawPath || '') ?? normalizeRepoPath(rawPath || '');
    if (!normalized) {
      return { ok: false, status: 400, error: 'Invalid repository path.' };
    }
    if (isSecretExcludedPath(normalized, activeSnap) || !screenTextFailClosed(normalized).ok) {
      return { ok: false, status: 403, error: 'Sealed secret-excluded path (SEC-5 / RFC9-29): source content withheld.' };
    }
    const rev = (revOverride || activeSnap.evaluation.snapshotFullSha || activeSnap.evaluation.snapshotRevision).trim();
    if (!/^[0-9a-f]{7,64}$/iu.test(rev)) {
      return { ok: false, status: 400, error: 'Invalid pinned revision.' };
    }

    const lines = this.readFileLines(rev, normalized);
    if (!lines) {
      return { ok: false, status: 404, error: `Source unavailable or withheld at revision ${rev}.` };
    }

    const totalLines = lines.length;
    const requestedLine = Number.isFinite(lineInput) && lineInput >= 1 ? Math.floor(lineInput) : 1;
    const requestedEndLine =
      endLineInput !== undefined && Number.isFinite(endLineInput) && endLineInput >= 1
        ? Math.floor(endLineInput)
        : null;
    if (requestedEndLine !== null && requestedEndLine < requestedLine) {
      return { ok: false, status: 400, error: 'Invalid line range: endLine must be >= line.' };
    }
    const effectiveEnd = requestedEndLine ?? requestedLine;
    const outOfRange = requestedLine > totalLines || effectiveEnd > totalLines;
    const language = languageForPath(normalized);

    if (outOfRange) {
      return {
        ok: true,
        status: 200,
        excerpt: {
          path: normalized,
          revision: rev,
          language,
          totalLines,
          requestedLine,
          requestedEndLine,
          highlightLine: null,
          highlightEndLine: null,
          outOfRange: true,
          fnStartLine: null,
          fnEndLine: null,
          enclosingSymbol: null,
          startLine: null,
          endLine: null,
          lines: [],
          detail: `Line ${effectiveEnd} exceeds observed line count (${totalLines}) for ${normalized} at ${rev}; refusing to snap to HEAD or neighboring lines (RFC9-53).`,
        },
      };
    }

    const highlightLine = requestedLine;
    const highlightEndLine = effectiveEnd;
    const { fnStartLine, fnEndLine, enclosingSymbol } = detectEnclosingFunction(lines, highlightLine, language);

    const MAX_WINDOW = 120;
    let startLine = Math.max(1, Math.min(fnStartLine - 4, highlightLine - 20));
    let endLine = Math.min(totalLines, Math.max(fnEndLine + 4, highlightEndLine + 28));
    if (endLine - startLine + 1 > MAX_WINDOW) {
      startLine = Math.max(1, highlightLine - 36);
      endLine = Math.min(totalLines, startLine + MAX_WINDOW - 1);
    }

    const slice: { num: number; text: string }[] = [];
    for (let n = startLine; n <= endLine; n += 1) {
      slice.push({ num: n, text: lines[n - 1] ?? '' });
    }

    return {
      ok: true,
      status: 200,
      excerpt: {
        path: normalized,
        revision: rev,
        language,
        totalLines,
        requestedLine,
        requestedEndLine,
        highlightLine,
        highlightEndLine,
        outOfRange: false,
        fnStartLine,
        fnEndLine,
        enclosingSymbol,
        startLine,
        endLine,
        lines: slice,
      },
    };
  }
}
