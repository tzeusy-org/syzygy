/**
 * Read-only, SEC-3 / SEC-5 screened source-excerpt extractor for Orrery Study.
 *
 * Reads exact file bytes from a pinned Git revision via isolated Git (`git show`),
 * detects the enclosing function/method/block around a target `file:line_number`,
 * and returns a bounded scrollable snippet (never touching the working tree and
 * refusing any secret-excluded or binary path).
 */
import { execFileSync } from 'node:child_process';
import {
  detectUnclassifiableContent,
  hasSecretContent,
  isSecretExcludedPath,
  normalizeRepoPath,
  screenTextFailClosed,
} from '../../packages/orrery-core/dist/index.js';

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

function languageForPath(path) {
  if (path.endsWith('.rs')) return 'rust';
  if (path.endsWith('.ts') || path.endsWith('.tsx')) return 'typescript';
  if (path.endsWith('.js') || path.endsWith('.mjs') || path.endsWith('.cjs')) return 'javascript';
  if (path.endsWith('.py')) return 'python';
  if (path.endsWith('.sh') || path.startsWith('tools/')) return 'shell';
  if (path.endsWith('.md')) return 'markdown';
  if (path.endsWith('.ttl') || path.endsWith('.nt')) return 'turtle';
  return 'text';
}

/**
 * Brace- and indentation-aware enclosing function/symbol finder (zero-exec, fast).
 * Returns 1-indexed { fnStartLine, fnEndLine, enclosingSymbol } around `targetLine`.
 */
export function detectEnclosingFunction(lines, targetLine, language) {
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

    // Scan upward from targetLine to find the nearest enclosing `fn` (or trait/impl/class) whose body covers targetLine.
    let bestStart = null;
    let bestEnd = null;
    let bestName = null;

    for (let i = clamped - 1; i >= Math.max(0, clamped - 240); i -= 1) {
      const line = lines[i];
      const fm = fnRe.exec(line);
      const bm = fm ? null : blockRe.exec(line);
      if (!fm && !bm) continue;
      const name = fm ? (fm[1] || fm[2] || '').trim() : (bm[1] || '').trim();
      // Find opening brace within 12 lines of signature and track brace balance to closing brace.
      let depth = 0;
      let sawOpen = false;
      let endIdx = i;
      for (let j = i; j < Math.min(total, i + 420); j += 1) {
        const s = lines[j];
        // Strip quoted strings & line comments roughly for brace counting.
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
      // Accept if this function/block encloses `clamped` (or is a trait signature right at `clamped`).
      if ((sawOpen && endIdx + 1 >= clamped) || (!sawOpen && Math.abs(i + 1 - clamped) <= 3)) {
        bestStart = i + 1;
        bestEnd = sawOpen ? endIdx + 1 : Math.min(total, i + 5);
        bestName = name || null;
        if (fm) break; // Prefer nearest enclosing `fn` over outer `impl`/`trait`.
      }
    }

    if (bestStart !== null) {
      return { fnStartLine: bestStart, fnEndLine: bestEnd, enclosingSymbol: bestName };
    }
  } else if (language === 'python') {
    const defRe = /^(\s*)(?:async\s+)?(?:def|class)\s+([A-Za-z0-9_]+)/u;
    for (let i = clamped - 1; i >= Math.max(0, clamped - 200); i -= 1) {
      const m = defRe.exec(lines[i]);
      if (!m) continue;
      const indent = m[1].length;
      let endIdx = i;
      for (let j = i + 1; j < Math.min(total, i + 260); j += 1) {
        const t = lines[j];
        if (t.trim() === '') {
          endIdx = j;
          continue;
        }
        const curIndent = /^(\s*)/u.exec(t)[1].length;
        if (curIndent <= indent) break;
        endIdx = j;
      }
      if (endIdx + 1 >= clamped) {
        return { fnStartLine: i + 1, fnEndLine: endIdx + 1, enclosingSymbol: m[2] };
      }
    }
  }

  return {
    fnStartLine: Math.max(1, clamped - 6),
    fnEndLine: Math.min(total, clamped + 18),
    enclosingSymbol: null,
  };
}

export class SourceExcerptProvider {
  constructor(repoPath, snapshot) {
    this.repoPath = repoPath;
    this.snapshot = snapshot;
    this.fileCache = new Map(); // `${rev}:${path}` -> string[] | null
  }

  readFileLines(rev, normalizedPath) {
    const key = `${rev}:${normalizedPath}`;
    if (this.fileCache.has(key)) return this.fileCache.get(key);
    try {
      const buf = execFileSync(
        'git',
        [...ISOLATED_GIT_ARGS, '-C', this.repoPath, 'show', `${rev}:${normalizedPath}`],
        { env: SANITIZED_ENV, maxBuffer: 8 * 1024 * 1024 },
      );
      if (buf.includes(0)) {
        this.fileCache.set(key, null);
        return null;
      }
      // SEC-5 fail-closed: fatal UTF-8 decoder catches unclassifiable byte sequences.
      let text;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch {
        this.fileCache.set(key, null);
        return null;
      }
      if (detectUnclassifiableContent(text).unclassifiable || hasSecretContent(text)) {
        this.fileCache.set(key, null);
        return null;
      }
      const lines = text.split(/\r?\n/u);
      if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
      this.fileCache.set(key, lines);
      return lines;
    } catch {
      this.fileCache.set(key, null);
      return null;
    }
  }

  getExcerpt(rawPath, lineInput, revOverride, endLineInput, snapshotOverride) {
    const activeSnap = snapshotOverride || this.snapshot;
    const normalized = normalizeRepoPath(rawPath || '');
    if (!normalized) {
      return { ok: false, status: 400, error: 'Invalid repository path.' };
    }
    // Fail-closed SEC-5 / RFC9-29 check against the active/selected snapshot before touching git objects.
    if (isSecretExcludedPath(normalized, activeSnap) || !screenTextFailClosed(normalized).ok) {
      return { ok: false, status: 403, error: 'Sealed secret-excluded path (SEC-5 / RFC9-29): source content withheld.' };
    }
    const rev = (revOverride || activeSnap.evaluation.snapshotRevision).trim();
    if (!/^[0-9a-f]{7,40}$/iu.test(rev)) {
      return { ok: false, status: 400, error: 'Invalid pinned revision.' };
    }

    const lines = this.readFileLines(rev, normalized);
    if (!lines) {
      // SEC-5: never echo potentially secret-matched or unclassifiable path on failure.
      return { ok: false, status: 404, error: `Source unavailable or withheld at revision ${rev}.` };
    }

    const totalLines = lines.length;
    const requestedLine = Number.isFinite(lineInput) && lineInput >= 1 ? Math.floor(lineInput) : 1;
    const requestedEndLine =
      endLineInput !== undefined && endLineInput !== null && Number.isFinite(endLineInput) && endLineInput >= 1
        ? Math.floor(endLineInput)
        : null;
    if (requestedEndLine !== null && requestedEndLine < requestedLine) {
      return { ok: false, status: 400, error: 'Invalid line range: endLine must be >= line.' };
    }
    const effectiveEnd = requestedEndLine ?? requestedLine;
    const outOfRange = requestedLine > totalLines || effectiveEnd > totalLines;
    const language = languageForPath(normalized);

    // REQ-orrery-map-surface-010 S1 (RFC9-53): NEVER snap out-of-range lines to HEAD or trailing lines/functions!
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

    // Return a generous scrollable window (~120 lines max) centered around the enclosing function & target line/range.
    const MAX_WINDOW = 120;
    let startLine = Math.max(1, Math.min(fnStartLine - 4, highlightLine - 20));
    let endLine = Math.min(totalLines, Math.max(fnEndLine + 4, highlightEndLine + 28));
    if (endLine - startLine + 1 > MAX_WINDOW) {
      startLine = Math.max(1, highlightLine - 36);
      endLine = Math.min(totalLines, startLine + MAX_WINDOW - 1);
    }

    const slice = [];
    for (let n = startLine; n <= endLine; n += 1) {
      slice.push({ num: n, text: lines[n - 1] });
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
