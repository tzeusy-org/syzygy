/**
 * Pure, isomorphic, zero-exec multi-language static import & manifest parser/resolver
 * shared by snapshot (`observe.mjs`) and timelapse (`observe-timelapse.mjs`) observers
 * (`SEC-3`, `VIS-2`, `VIS-7`, `REQ-orrery-map-surface-016`).
 *
 * Two-phase design for content-addressed caching:
 *   Phase A (per-blob, OID-cacheable): `extractRustImportSpecs`, `extractTsImportSpecifiers`,
 *     `extractPythonImportSpecs`, `extractGoImportPaths`, manifest parsers.
 *   Phase B (per-tree, O(1) index lookups): `buildObserverImportIndex`, `resolveRustImports`,
 *     `resolveTsImports`, `resolvePythonImports`, `resolveGoImports`.
 */
import { parseRustSourceLocation } from './observer-classify.js';

export interface RustImportSpecs {
  readonly mods: readonly string[];
  readonly uses: readonly string[];
  readonly testQualifiedUses: readonly string[];
}

export interface PythonImportSpec {
  /** Number of leading dots for relative imports (`0` for absolute, `1` for `.`, `2` for `..`). */
  readonly level: number;
  /** Dotted module path after leading dots (empty string for `from . import foo`). */
  readonly module: string;
  /** Imported member names from `from ... import a, b` (empty for plain `import a.b`). */
  readonly names: readonly string[];
}

export interface TsPathAlias {
  readonly scopeDir: string;
  readonly prefix: string;
  readonly suffix: string;
  readonly hasWildcard: boolean;
  readonly targets: readonly string[];
}

export interface GoModuleDecl {
  readonly modulePath: string;
  readonly rootDir: string;
}

export interface WorkspacePackageDecl {
  readonly name: string;
  readonly dir: string;
  readonly mainRel?: string;
}

export interface ObserverManifestInputs {
  readonly rustCrates?: ReadonlyMap<string, string>;
  readonly rustDeclaredNameByDir?: ReadonlyMap<string, string>;
  readonly workspacePackages?: readonly WorkspacePackageDecl[];
  readonly tsPathAliases?: readonly TsPathAlias[];
  readonly goModules?: readonly GoModuleDecl[];
}

export interface ObserverImportIndex {
  readonly allPathSet: ReadonlySet<string>;
  readonly crateRootByName: ReadonlyMap<string, string>;
  readonly rustDeclaredNameByDir?: ReadonlyMap<string, string>;
  readonly tsWorkspaceEntryByName: ReadonlyMap<string, string>;
  readonly tsWorkspaceDirByName: ReadonlyMap<string, string>;
  readonly tsWorkspaceCandidatesByName?: ReadonlyMap<string, readonly string[]>;
  readonly tsPathAliases: readonly TsPathAlias[];
  readonly pyModuleToPath: ReadonlyMap<string, string>;
  readonly goModules: readonly GoModuleDecl[];
  readonly goPackageEntryByDir: ReadonlyMap<string, string>;
}

export interface CanonicalManifestSourceEntry {
  readonly path: string;
  readonly cargoName?: string | null;
  readonly cargoRaw?: string | null;
  readonly goModPath?: string | null;
  readonly goModRaw?: string | null;
  readonly pkgRaw?: string | null;
  readonly tsConfigRaw?: string | null;
}

export interface FileImportFacts {
  readonly rustSpecs?: RustImportSpecs;
  readonly tsSpecifiers?: readonly string[];
  readonly pySpecs?: readonly PythonImportSpec[];
  readonly goImportPaths?: readonly string[];
}

export interface ResolvedFileImportsWithWatchlist {
  readonly imports: readonly string[];
  readonly watchedPaths: readonly string[];
  readonly watchedPyModules: readonly string[];
  readonly watchedGoDirs: readonly string[];
}

const TS_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'] as const;

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function dirnamePosix(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

function normalizePosixJoin(baseDir: string, rel: string): string {
  const raw = baseDir ? `${baseDir}/${rel}` : rel;
  const parts = raw.split('/');
  const norm: string[] = [];
  for (const seg of parts) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (norm.length > 0) norm.pop();
    } else {
      norm.push(seg);
    }
  }
  return norm.join('/');
}

/**
 * Single-pass string-preserving C-style comment stripper (`//` and `/* ... *\/`).
 * Preserves string literals so glob patterns (`"src/*"`) or URLs (`"https://..."`) never eat subsequent imports.
 * Uses chunk slicing (zero char-by-char string allocation) and an instant fast-path when no comment markers exist.
 * Pass `singleQuotes: false` for Rust/Go so Rust lifetimes (`'a`, `'static`) never open a string state.
 */
function stripCStyleComments(
  src: string,
  options: { readonly singleQuotes?: boolean; readonly backticks?: boolean; readonly rawBackticks?: boolean } = {},
): string {
  if (src.indexOf('//') === -1 && src.indexOf('/*') === -1) return src;
  const allowSingle = options.singleQuotes ?? false;
  const allowBacktick = options.backticks ?? false;
  const rawBackticks = options.rawBackticks ?? false;
  const parts: string[] = [];
  let chunkStart = 0;
  let quote: '"' | "'" | '`' | null = null;
  let esc = false;
  const len = src.length;

  for (let i = 0; i < len; i += 1) {
    const ch = src[i]!;
    if (quote !== null) {
      if (esc) {
        esc = false;
      } else if (ch === '\\' && !(quote === '`' && rawBackticks)) {
        esc = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    // Handle Rust/Go single-character char/rune literals (`'"'`, `'\''`, `'/'`) when singleQuotes is disabled
    // without misclassifying Rust lifetimes (`'a`, `'static`).
    if (!allowSingle && ch === "'") {
      if (i + 3 < len && src[i + 1] === '\\' && src[i + 3] === "'") {
        i += 3;
        continue;
      }
      if (i + 2 < len && src[i + 1] !== '\\' && src[i + 1] !== '\n' && src[i + 2] === "'") {
        i += 2;
        continue;
      }
    }
    if (ch === '"' || (allowSingle && ch === "'") || (allowBacktick && ch === '`')) {
      quote = ch;
      continue;
    }
    if (ch === '/') {
      const next = i + 1 < len ? src[i + 1] : '';
      if (next === '/') {
        if (i > chunkStart) parts.push(src.slice(chunkStart, i));
        const nl = src.indexOf('\n', i + 2);
        if (nl === -1) {
          chunkStart = len;
          break;
        }
        chunkStart = nl;
        i = nl;
        continue;
      }
      if (next === '*') {
        if (i > chunkStart) parts.push(src.slice(chunkStart, i));
        const end = src.indexOf('*/', i + 2);
        if (end === -1) {
          parts.push(' ');
          chunkStart = len;
          break;
        }
        const hadNewline = src.indexOf('\n', i + 2);
        parts.push(hadNewline !== -1 && hadNewline < end ? '\n' : ' ');
        chunkStart = end + 2;
        i = end + 1;
        continue;
      }
    }
  }
  if (chunkStart === 0) return src;
  if (chunkStart < len) parts.push(src.slice(chunkStart));
  return parts.join('');
}

/**
 * Single-pass O(N) Rust `use a::{b, c::{d, e}, self}` expander (`Claude`, `Codex E6`).
 * Stores only per-level path segments (zero nested substring slicing or O(depth^2) prefix concatenation),
 * so 20,000 nested `use a::{` levels stay strictly linear in time and memory.
 */
function expandRustUseTree(prefix: string, body: string): string[] {
  const results: string[] = [];
  const nonEmptySegs: string[] = prefix ? [prefix] : [];
  const pushedNonEmpty: boolean[] = [];
  let segStart = 0;

  const flushLeaf = (rawLeaf: string): void => {
    // Do NOT fabricate a misleading valid-looking path when nesting exceeds cap; leave over-deep paths unresolved (`Codex E6`, `VIS-2`).
    if (nonEmptySegs.length > 64) return;
    const trimmed = rawLeaf.trim();
    if (!trimmed) return;
    const clean = trimmed.replace(/\s+as\s+[A-Za-z0-9_]+$/u, '').trim();
    if (!clean || clean === '*') return;
    const curPrefix = nonEmptySegs.join('::');
    if (clean === 'self') {
      if (curPrefix) results.push(curPrefix);
      return;
    }
    results.push(curPrefix ? `${curPrefix}::${clean}` : clean);
  };

  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]!;
    if (ch === '{') {
      const head = body.slice(segStart, i).replace(/::\s*$/u, '').trim();
      if (head) {
        nonEmptySegs.push(head);
        pushedNonEmpty.push(true);
      } else {
        pushedNonEmpty.push(false);
      }
      segStart = i + 1;
    } else if (ch === ',') {
      flushLeaf(body.slice(segStart, i));
      segStart = i + 1;
    } else if (ch === '}') {
      flushLeaf(body.slice(segStart, i));
      if (pushedNonEmpty.length > 0 && pushedNonEmpty.pop()) {
        nonEmptySegs.pop();
      }
      segStart = i + 1;
    }
  }
  if (segStart < body.length) flushLeaf(body.slice(segStart));
  return results;
}

/**
 * Strips Rust comments (`//`, `/* ... *\/`) AND string/raw-string literals (`"..."`, `r"..."`, `r#"..."#`,
 * `b"..."`, `br#"..."#`) while preserving newlines so line numbers stay exact and documentary examples
 * never trigger false-positive `use`/`mod`/`#[cfg(test)]` matches (`Codex E10`).
 */
function stripRustCommentsAndStrings(src: string): string {
  const parts: string[] = [];
  let chunkStart = 0;
  const len = src.length;
  for (let i = 0; i < len; i += 1) {
    const ch = src[i]!;
    // Line comment
    if (ch === '/' && i + 1 < len && src[i + 1] === '/') {
      if (i > chunkStart) parts.push(src.slice(chunkStart, i));
      const nl = src.indexOf('\n', i + 2);
      if (nl === -1) {
        chunkStart = len;
        break;
      }
      chunkStart = nl;
      i = nl - 1;
      continue;
    }
    // Nested Rust block comment /* ... */
    if (ch === '/' && i + 1 < len && src[i + 1] === '*') {
      if (i > chunkStart) parts.push(src.slice(chunkStart, i));
      let depth = 1;
      let j = i + 2;
      let nls = 0;
      while (j < len && depth > 0) {
        if (src[j] === '/' && j + 1 < len && src[j + 1] === '*') {
          depth += 1;
          j += 2;
        } else if (src[j] === '*' && j + 1 < len && src[j + 1] === '/') {
          depth -= 1;
          j += 2;
        } else {
          if (src[j] === '\n') nls += 1;
          j += 1;
        }
      }
      if (nls > 0) parts.push('\n'.repeat(nls));
      else parts.push(' ');
      chunkStart = j;
      i = j - 1;
      continue;
    }
    // Rust raw string literal: r"...", r#"..."#, br"...", br#"..."#, cr"...", cr#"..."# (Rust 1.77+ C-strings, `agy R2-1 E-3`)
    if (
      (ch === 'r' || ((ch === 'b' || ch === 'c') && i + 1 < len && src[i + 1] === 'r')) &&
      (i === 0 || !/[A-Za-z0-9_]/u.test(src[i - 1]!))
    ) {
      let j = ch === 'b' || ch === 'c' ? i + 2 : i + 1;
      let hashes = 0;
      while (j < len && src[j] === '#') {
        hashes += 1;
        j += 1;
      }
      if (j < len && src[j] === '"') {
        if (i > chunkStart) parts.push(src.slice(chunkStart, i));
        const endDelim = `"${'#'.repeat(hashes)}`;
        const endIdx = src.indexOf(endDelim, j + 1);
        const stop = endIdx === -1 ? len : endIdx + endDelim.length;
        let nls = 0;
        for (let k = j + 1; k < stop; k += 1) {
          if (src[k] === '\n') nls += 1;
        }
        parts.push(nls > 0 ? '\n'.repeat(nls) : ' ');
        chunkStart = stop;
        i = stop - 1;
        continue;
      }
    }
    // Rust char literal ('a', '\'', '{', '"') without misclassifying lifetimes ('static):
    // replace with spaces so `'{'` / `'}'` inside char literals never distort brace depth (`Claude R5 Eng A3`).
    if (ch === "'") {
      if (i + 3 < len && src[i + 1] === '\\' && src[i + 3] === "'") {
        if (i > chunkStart) parts.push(src.slice(chunkStart, i));
        parts.push(' ');
        chunkStart = i + 4;
        i += 3;
        continue;
      }
      if (i + 2 < len && src[i + 1] !== '\\' && src[i + 1] !== '\n' && src[i + 2] === "'") {
        if (i > chunkStart) parts.push(src.slice(chunkStart, i));
        parts.push(' ');
        chunkStart = i + 3;
        i += 2;
        continue;
      }
    }
    // Standard double-quoted string literal
    if (ch === '"') {
      if (i > chunkStart) parts.push(src.slice(chunkStart, i));
      let j = i + 1;
      let esc = false;
      let nls = 0;
      while (j < len) {
        const c = src[j]!;
        if (esc) {
          esc = false;
        } else if (c === '\\') {
          esc = true;
        } else if (c === '"') {
          j += 1;
          break;
        } else if (c === '\n') {
          nls += 1;
        }
        j += 1;
      }
      parts.push(nls > 0 ? '\n'.repeat(nls) : ' ');
      chunkStart = j;
      i = j - 1;
    }
  }
  if (chunkStart < len) parts.push(src.slice(chunkStart));
  return parts.join('');
}

export interface RustInlineTestRange {
  readonly startLine: number;
  readonly endLine: number;
}

// Match direct test attribute head BEFORE optional balanced `(...)` so nested parens
// like `#[test_case(Some(1), vec![2])]` plus `#[wasm_bindgen_test]` and `#[quickcheck]` all match (`agy R5 E-3`, `Claude R5 Eng A3`).
const RUST_DIRECT_TEST_ATTR_HEAD_RE =
  /^#\[\s*(?:[A-Za-z0-9_]+::)*(?:test|rstest|test_case|wasm_bindgen_test|quickcheck)\s*(?:\(|\]$)/u;

function buildLineOffsetTable(src: string): number[] {
  const starts = [0];
  for (let i = 0; i < src.length; i += 1) {
    if (src[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

function lineNumberAtOffset(lineStarts: readonly number[], offset: number): number {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid]! <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(1, lo);
}

function skipRustWs(src: string, start: number): number {
  let i = start;
  while (i < src.length && (src[i] === ' ' || src[i] === '\t' || src[i] === '\n' || src[i] === '\r')) i += 1;
  return i;
}

/**
 * Single O(N) pass precomputing matching delimiter indices for `{ }`, `( )`, `[ ]`
 * so deeply nested Rust modules never trigger O(N^2) overlapping delimiter scans (`Codex R2-2 P3`).
 */
function buildRustDelimMatchTable(src: string): Int32Array {
  const len = src.length;
  const match = new Int32Array(len).fill(-1);
  const stack: Array<{ ch: string; idx: number }> = [];
  for (let i = 0; i < len; i += 1) {
    const c = src[i]!;
    if (c === '{' || c === '(' || c === '[') {
      stack.push({ ch: c, idx: i });
    } else if (c === '}' || c === ')' || c === ']') {
      const want = c === '}' ? '{' : c === ')' ? '(' : '[';
      for (let s = stack.length - 1; s >= 0; s -= 1) {
        if (stack[s]!.ch === want) {
          match[stack[s]!.idx] = i;
          stack.length = s;
          break;
        }
      }
    }
  }
  return match;
}

type RustCfgTruth = 'true' | 'false' | 'unknown';

function splitTopLevelRustArgs(src: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]!;
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if ((c === ')' || c === ']' || c === '}') && depth > 0) depth -= 1;
    else if (c === ',' && depth === 0) {
      args.push(src.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = src.slice(start).trim();
  if (tail) args.push(tail);
  return args;
}

/**
 * Three-valued evaluator for Rust `#[cfg(...)]` / `#[cfg_attr(<cond>, ...)]` boolean predicates under
 * `--test` (`test` = `'true'`, `false`/`any()` = `'false'`, `true`/`all()` = `'true'`, other flags = `'unknown'`),
 * handling arbitrarily nested `all(not(test))`, `any(not(test), any())`, etc. (`Codex E6`).
 */
function evalRustCfgExpr(rawExpr: string, depth = 0): RustCfgTruth {
  if (depth > 16 || rawExpr.length > 4096) return 'unknown';
  const expr = rawExpr.trim();
  if (!expr) return 'unknown';
  if (expr === 'test' || expr === 'true') return 'true';
  if (expr === 'false') return 'false';
  const callMatch = /^(all|any|not)\s*\(([\s\S]*)\)$/u.exec(expr);
  if (!callMatch) return 'unknown';
  const op = callMatch[1]!;
  const args = splitTopLevelRustArgs(callMatch[2]!);
  if (op === 'not') {
    if (args.length !== 1) return 'unknown';
    const inner = evalRustCfgExpr(args[0]!, depth + 1);
    return inner === 'true' ? 'false' : inner === 'false' ? 'true' : 'unknown';
  }
  if (op === 'all') {
    if (args.length === 0) return 'true';
    let hasUnknown = false;
    for (const arg of args) {
      const val = evalRustCfgExpr(arg, depth + 1);
      if (val === 'false') return 'false';
      if (val === 'unknown') hasUnknown = true;
    }
    return hasUnknown ? 'unknown' : 'true';
  }
  // `any(...)`
  if (args.length === 0) return 'false';
  let hasUnknown = false;
  for (const arg of args) {
    const val = evalRustCfgExpr(arg, depth + 1);
    if (val === 'true') return 'true';
    if (val === 'unknown') hasUnknown = true;
  }
  return hasUnknown ? 'unknown' : 'false';
}

function classifyRustAttrForTests(
  attrText: string,
  depth = 0,
): { readonly isDirectTest: boolean; readonly alwaysDisabled: boolean } {
  // Strictly bounded in depth & length so deeply nested `#[cfg_attr(cfg_attr(...))]` is O(1) with zero stack overflow (`Claude`, `Codex E6`).
  if (depth > 16 || attrText.length > 4096) {
    return { isDirectTest: false, alwaysDisabled: false };
  }
  if (RUST_DIRECT_TEST_ATTR_HEAD_RE.test(attrText)) {
    return { isDirectTest: true, alwaysDisabled: false };
  }
  const cfgMatch = /^#\[\s*cfg\s*\(([\s\S]*)\)\s*\]$/u.exec(attrText);
  if (cfgMatch) {
    return { isDirectTest: false, alwaysDisabled: evalRustCfgExpr(cfgMatch[1]!) === 'false' };
  }
  const cfgAttrMatch = /^#\[\s*cfg_attr\s*\(([\s\S]*)\)\s*\]$/u.exec(attrText);
  if (cfgAttrMatch) {
    const args = splitTopLevelRustArgs(cfgAttrMatch[1]!);
    if (args.length >= 2) {
      const condVal = evalRustCfgExpr(args[0]!);
      // VIS-2 fail-closed: unresolved feature flags (`condVal === 'unknown'`) MUST NOT award unconditional inline-test credit (`Codex E6`, `Claude`)!
      if (condVal !== 'true') return { isDirectTest: false, alwaysDisabled: false };
      let isDirectTest = false;
      let alwaysDisabled = false;
      for (let k = 1; k < args.length; k += 1) {
        const inner = classifyRustAttrForTests(`#[${args[k]!}]`, depth + 1);
        if (inner.isDirectTest) isDirectTest = true;
        if (inner.alwaysDisabled) alwaysDisabled = true;
      }
      return { isDirectTest, alwaysDisabled };
    }
  }
  return { isDirectTest: false, alwaysDisabled: false };
}

/**
 * Fail-closed Rust macro allowlist for inline-test scanning (`Codex E6`, `Claude`):
 * ONLY known test-transparent pass-through macros (`proptest!`, `cfg_if!`, `paste!`) have their
 * token trees scanned for `#[test]` items. All other macro invocations (`macro_rules!`, `quote!`,
 * `parse_quote!`, `stringify!`, and arbitrary user-defined discarding macros) are skipped fail-closed.
 */
const RUST_TEST_TRANSPARENT_MACROS = new Set(['proptest', 'cfg_if', 'paste']);

/**
 * Returns exact 1-indexed bounded `{ startLine, endLine }` ranges of active inline Rust test
 * functions (`#[test]`, `#[tokio::test]`, `#[rstest]`, `#[test_case(...)]`, `#[wasm_bindgen_test]`,
 * `#[quickcheck]`, `#[cfg_attr(test, test)]`, including inside `#[cfg(test)]` modules and `proptest!`)
 * outside comments, strings, opaque/quoting macros, and `#[cfg(...)]` blocks disabled in test builds.
 */
export function findRustInlineTestRanges(src: string): readonly RustInlineTestRange[] {
  if (!src.includes('test') && !src.includes('quickcheck')) return [];
  const cleaned = stripRustCommentsAndStrings(src);
  const lineStarts = buildLineOffsetTable(cleaned);
  const delimMatch = buildRustDelimMatchTable(cleaned);
  const ranges: RustInlineTestRange[] = [];
  const len = cleaned.length;

  const workStack: Array<{ start: number; end: number }> = [{ start: 0, end: len }];
  while (workStack.length > 0) {
    const frame = workStack.pop()!;
    const start = frame.start;
    const end = frame.end;
    let i = start;
    while (i < end) {
      i = skipRustWs(cleaned, i);
      if (i >= end) break;

      // Skip ALL non-transparent Rust macros (`macro_rules!`, `quote!`, `parse_quote!`, `stringify!`, user-defined discarding macros)
      // fail-closed while preserving known test-wrapper macros (`proptest!`, `cfg_if!`, `paste!`; `Claude`, `Codex E6`).
      if (/[A-Za-z_]/u.test(cleaned[i]!) && (i === start || !/[A-Za-z0-9_]/u.test(cleaned[i - 1]!))) {
        let wEnd = i;
        while (wEnd < end && /[A-Za-z0-9_]/u.test(cleaned[wEnd]!)) wEnd += 1;
        const identWord = cleaned.slice(i, wEnd);
        const afterWord = skipRustWs(cleaned, wEnd);
        if (afterWord < end && cleaned[afterWord] === '!' && !RUST_TEST_TRANSPARENT_MACROS.has(identWord)) {
          let j = skipRustWs(cleaned, afterWord + 1);
          if (identWord === 'macro_rules') {
            while (j < end && /[A-Za-z0-9_]/u.test(cleaned[j]!)) j += 1;
            j = skipRustWs(cleaned, j);
          }
          if (j < end && (cleaned[j] === '{' || cleaned[j] === '(' || cleaned[j] === '[')) {
            const closeIdx = delimMatch[j]!;
            i = closeIdx !== -1 && closeIdx < end ? closeIdx + 1 : end;
            continue;
          }
        }
        // Unattributed inline `mod name { ... }` block
        if (identWord === 'mod') {
          let j = wEnd;
          while (j < end && cleaned[j] !== '{' && cleaned[j] !== ';') j += 1;
          if (j < end && cleaned[j] === '{') {
            const modClose = delimMatch[j]!;
            const modEnd = modClose !== -1 && modClose < end ? modClose : end - 1;
            workStack.push({ start: j + 1, end: modEnd });
            i = modEnd + 1;
            continue;
          }
        }
      }

      if (cleaned[i] === '#' && i + 1 < end && cleaned[i + 1] === '[') {
        const firstAttrStart = i;
        let hasDirectTestAttr = false;
        let alwaysDisabled = false;
        while (i < end && cleaned[i] === '#' && i + 1 < end && cleaned[i + 1] === '[') {
          const closeBracket = delimMatch[i + 1]!;
          if (closeBracket === -1 || closeBracket >= end) {
            i = end;
            break;
          }
          const attrText = cleaned.slice(i, closeBracket + 1);
          const classified = classifyRustAttrForTests(attrText);
          if (classified.isDirectTest) hasDirectTestAttr = true;
          if (classified.alwaysDisabled) alwaysDisabled = true;
          i = skipRustWs(cleaned, closeBracket + 1);
        }
        if (i >= end) break;

        // Parse optional item qualifiers: pub(...), default, const, async, unsafe, extern "..."
        let kw = '';
        while (i < end) {
          i = skipRustWs(cleaned, i);
          if (i >= end) break;
          const ws = i;
          while (i < end && /[A-Za-z0-9_]/u.test(cleaned[i]!)) i += 1;
          const word = cleaned.slice(ws, i);
          if (!word) break;
          if (word === 'pub') {
            const p = skipRustWs(cleaned, i);
            if (p < end && cleaned[p] === '(') {
              const closeP = delimMatch[p]!;
              if (closeP !== -1 && closeP < end) i = closeP + 1;
            }
            continue;
          }
          if (word === 'async' || word === 'unsafe' || word === 'const' || word === 'default' || word === 'extern') {
            continue;
          }
          kw = word;
          break;
        }

        if (kw === 'fn') {
          let j = i;
          let parenDepth = 0;
          let angleDepth = 0;
          let bracketDepth = 0;
          let bodyOpen = -1;
          while (j < end) {
            const c = cleaned[j]!;
            if (c === '-' && j + 1 < end && cleaned[j + 1] === '>') {
              j += 2;
              continue;
            }
            if (c === '(') parenDepth += 1;
            else if (c === ')' && parenDepth > 0) parenDepth -= 1;
            else if (c === '[') bracketDepth += 1;
            else if (c === ']' && bracketDepth > 0) bracketDepth -= 1;
            else if (c === '<' && parenDepth === 0 && bracketDepth === 0) angleDepth += 1;
            else if (c === '>' && parenDepth === 0 && bracketDepth === 0 && angleDepth > 0) angleDepth -= 1;
            else if (c === ';' && parenDepth === 0 && bracketDepth === 0 && angleDepth === 0) break;
            else if (c === '{' && parenDepth === 0 && bracketDepth === 0 && angleDepth === 0) {
              bodyOpen = j;
              break;
            }
            j += 1;
          }
          if (bodyOpen !== -1) {
            const bodyClose = delimMatch[bodyOpen]!;
            const itemEnd = bodyClose !== -1 && bodyClose < end ? bodyClose : end - 1;
            if (hasDirectTestAttr && !alwaysDisabled) {
              ranges.push({
                startLine: lineNumberAtOffset(lineStarts, firstAttrStart),
                endLine: lineNumberAtOffset(lineStarts, itemEnd),
              });
            }
            i = itemEnd + 1;
          } else {
            i = j + 1;
          }
          continue;
        }

        if (kw === 'mod') {
          let j = i;
          while (j < end && cleaned[j] !== '{' && cleaned[j] !== ';') j += 1;
          if (j < end && cleaned[j] === '{') {
            const modClose = delimMatch[j]!;
            const modEnd = modClose !== -1 && modClose < end ? modClose : end - 1;
            if (!alwaysDisabled) {
              workStack.push({ start: j + 1, end: modEnd });
            }
            i = modEnd + 1;
          } else {
            i = j + 1;
          }
          continue;
        }

        continue;
      }

      i += 1;
    }
  }

  ranges.sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
  return ranges;
}

/** Shared newline counter used across observers (`agy R2-1 S-2`, `Claude R2-1`). */
export function countLines(text: string): number {
  if (!text) return 0;
  let n = 1;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) n += 1;
  }
  return text.endsWith('\n') ? n - 1 : n;
}

/**
 * Shared `[package]`-scoped Cargo.toml crate-name parser used by `observe.mjs`,
 * `observe-timelapse.mjs`, and `pr-observer.ts` so `[dependencies] name = "..."`
 * never overrides `[package] name = "..."` (`agy R2-1 S-2`).
 */
export function parseCargoTomlCrateName(tomlText: string): string | null {
  let inPackage = false;
  for (const rawLine of tomlText.split(/\r?\n/u)) {
    const line = rawLine.replace(/#.*$/u, '').trim();
    if (!line) continue;
    if (line.startsWith('[')) {
      inPackage = line === '[package]';
      continue;
    }
    if (inPackage) {
      const m = /^name\s*=\s*["']([^"']+)["']/u.exec(line);
      if (m?.[1]) return m[1].trim().replace(/-/gu, '_');
    }
  }
  return null;
}

/**
 * Returns true iff Rust source contains at least one active inline test function (`#[test]`,
 * `#[tokio::test]`, `#[rstest]`, `#[test_case::test_case(...)]`, etc.) outside comments/strings
 * (`Codex E2`, `Codex E9`, `agy R4-5`).
 */
export function hasRustInlineTests(src: string): boolean {
  return findRustInlineTestRanges(src).length > 0;
}

/** Phase A: extract Rust `mod` declarations, `use` trees, and crate-qualified test refs. */
export function extractRustImportSpecs(src: string): RustImportSpecs {
  const cleaned = stripRustCommentsAndStrings(src);
  const mods: string[] = [];
  for (const m of cleaned.matchAll(/\b(?:pub(?:\([^)]*\))?\s+)?mod\s+([a-zA-Z0-9_]+)\s*;/gu)) {
    if (m[1]) mods.push(m[1]);
  }
  const uses: string[] = [];
  for (const um of cleaned.matchAll(/\b(?:pub(?:\([^)]*\))?\s+)?use\s+([\s\S]*?);/gu)) {
    const rawTree = (um[1] ?? '').replace(/\s+/gu, ' ').trim();
    for (const item of expandRustUseTree('', rawTree)) {
      uses.push(item);
    }
  }
  const testQualifiedUses = new Set<string>();
  for (const m of cleaned.matchAll(/\b([a-zA-Z0-9_]+)\s*::\s*([a-zA-Z0-9_]+)/gu)) {
    if (m[1] && m[2]) testQualifiedUses.add(`${m[1]}::${m[2]}`);
  }
  for (const item of uses) {
    const segs = item.split('::').filter(Boolean);
    if (segs.length >= 2) testQualifiedUses.add(`${segs[0]}::${segs[1]}`);
  }
  return { mods, uses, testQualifiedUses: [...testQualifiedUses] };
}

function isIdentChar(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 95 ||
    code === 36
  );
}

function skipWsAndComments(src: string, start: number): number {
  const len = src.length;
  let i = start;
  while (i < len) {
    const ch = src[i]!;
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '/' && i + 1 < len && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i + 2);
      i = nl === -1 ? len : nl + 1;
      continue;
    }
    if (ch === '/' && i + 1 < len && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? len : end + 2;
      continue;
    }
    break;
  }
  return i;
}

function decodeJsEscape(src: string, idx: number): { ch: string; next: number } {
  if (idx >= src.length) return { ch: '', next: idx };
  const esc = src[idx]!;
  if (esc === 'x' && idx + 2 < src.length && /^[0-9a-fA-F]{2}$/u.test(src.slice(idx + 1, idx + 3))) {
    return { ch: String.fromCharCode(Number.parseInt(src.slice(idx + 1, idx + 3), 16)), next: idx + 3 };
  }
  if (esc === 'u') {
    if (src[idx + 1] === '{') {
      const close = src.indexOf('}', idx + 2);
      if (close !== -1 && /^[0-9a-fA-F]{1,6}$/u.test(src.slice(idx + 2, close))) {
        const cp = Number.parseInt(src.slice(idx + 2, close), 16);
        if (cp <= 0x10ffff) return { ch: String.fromCodePoint(cp), next: close + 1 };
      }
    } else if (idx + 4 < src.length && /^[0-9a-fA-F]{4}$/u.test(src.slice(idx + 1, idx + 5))) {
      return { ch: String.fromCharCode(Number.parseInt(src.slice(idx + 1, idx + 5), 16)), next: idx + 5 };
    }
  }
  const simple: Record<string, string> = { n: '\n', r: '\r', t: '\t', '\\': '\\', "'": "'", '"': '"', '`': '`', '0': '\0' };
  return { ch: simple[esc] ?? esc, next: idx + 1 };
}

function readJsStringLiteral(src: string, start: number): { value: string; next: number } | null {
  const quote = src[start];
  if (quote !== "'" && quote !== '"') return null;
  let i = start + 1;
  let hasEscape = false;
  let out = '';
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '\\') {
      if (!hasEscape) {
        out = src.slice(start + 1, i);
        hasEscape = true;
      }
      if (i + 1 >= src.length) return null;
      const dec = decodeJsEscape(src, i + 1);
      out += dec.ch;
      i = dec.next;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      return null;
    }
    if (ch === quote) {
      return { value: hasEscape ? out : src.slice(start + 1, i), next: i + 1 };
    }
    if (hasEscape) out += ch;
    i += 1;
  }
  return null;
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'throw',
  'case',
  'yield',
  'await',
  'typeof',
  'void',
  'delete',
  'in',
  'instanceof',
  'of',
  'else',
  'do',
  'new',
  'export',
  'default',
]);

const REGEX_PRECEDING_PUNCT = new Set(['(', '[', '{', ',', ';', '=', ':', '!', '?', '&', '|', '^', '~', '+', '-', '*', '%', '<', '>']);

interface RegexLineHint {
  lineStart: number;
  lineEnd: number;
  lastSlash: number;
  lastCloseBracket: number;
}

function skipJsRegexLiteral(src: string, start: number, hint?: RegexLineHint): number | null {
  const len = src.length;
  if (hint) {
    if (start < hint.lineStart || start >= hint.lineEnd) {
      let ls = start;
      while (ls > 0 && src[ls - 1] !== '\n' && src[ls - 1] !== '\r') ls -= 1;
      let le = start;
      let lastSlash = -1;
      let lastCloseBracket = -1;
      while (le < len) {
        const cc = src[le]!;
        if (cc === '\n' || cc === '\r') break;
        if (cc === '/') lastSlash = le;
        else if (cc === ']') lastCloseBracket = le;
        le += 1;
      }
      hint.lineStart = ls;
      hint.lineEnd = le;
      hint.lastSlash = lastSlash;
      hint.lastCloseBracket = lastCloseBracket;
    }
    // O(1) rejection when no closing `/` exists later on the same line (eliminates O(N^2) on `'=/['.repeat(20_000)`; `Claude`).
    if (hint.lastSlash <= start) return null;
  }
  let j = start + 1;
  let inClass = false;
  let esc = false;
  while (j < len) {
    const c = src[j]!;
    if (c === '\n' || c === '\r') return null;
    if (esc) {
      esc = false;
    } else if (c === '\\') {
      esc = true;
    } else if (inClass) {
      if (c === ']') inClass = false;
    } else if (c === '[') {
      if (hint && hint.lastCloseBracket <= j) return null;
      inClass = true;
    } else if (c === '/') {
      j += 1;
      while (j < len && /[a-z]/iu.test(src[j]!)) j += 1;
      return j;
    }
    j += 1;
  }
  return null;
}

const CONTROL_PAREN_KEYWORDS = new Set(['if', 'while', 'for', 'with']);
const UNICODE_JSX_START_RE = /^[\p{ID_Start}$_]/u;
const UNICODE_JSX_CHAR_RE = /^[\p{ID_Continue}$_.:-]/u;

function isJsxTagIdentStart(src: string, idx: number): boolean {
  const code = src.charCodeAt(idx);
  if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36) return true;
  if (code >= 0x80) {
    const cp = src.codePointAt(idx);
    if (cp !== undefined) return UNICODE_JSX_START_RE.test(String.fromCodePoint(cp));
  }
  return false;
}

function advanceJsxTagName(src: string, start: number): number {
  let j = start;
  const len = src.length;
  while (j < len) {
    const code = src.charCodeAt(j);
    if (
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57) ||
      code === 95 ||
      code === 36 ||
      code === 45 ||
      code === 46 ||
      code === 58
    ) {
      j += 1;
      continue;
    }
    if (code >= 0x80) {
      const cp = src.codePointAt(j)!;
      if (UNICODE_JSX_CHAR_RE.test(String.fromCodePoint(cp))) {
        j += cp > 0xffff ? 2 : 1;
        continue;
      }
    }
    break;
  }
  return j;
}

/**
 * Phase A: extract TypeScript / JavaScript static & dynamic import/export/require specifiers
 * via a single-pass O(N) lexer that ignores comments, string literals, regex literals (including
 * after control-statement `if (...) /.../`), JSX text (apostrophes, backticks, prose `import` text),
 * and template text while still scanning executable `${...}` / JSX `{...}` expressions and
 * two-argument dynamic `import('./mod', { with: ... })` (`agy R3-4`, `Claude R4 A1`, `Codex E5`).
 */
const IMPORT_CLAUSE_STOP_KEYWORDS = new Set([
  'import',
  'export',
  'const',
  'let',
  'var',
  'function',
  'class',
  'return',
  'if',
  'for',
  'while',
  'switch',
  'try',
  'catch',
  'throw',
  'interface',
  'enum',
]);

function readJsStaticTemplateLiteral(src: string, start: number): { value: string; next: number } | null {
  if (src[start] !== '`') return null;
  let j = start + 1;
  let out = '';
  while (j < src.length) {
    const c = src[j]!;
    if (c === '\\') {
      if (j + 1 >= src.length) return null;
      const dec = decodeJsEscape(src, j + 1);
      out += dec.ch;
      j = dec.next;
      continue;
    }
    if (c === '$' && j + 1 < src.length && src[j + 1] === '{') return null; // dynamic interpolation -> not static
    if (c === '`') return { value: out, next: j + 1 };
    out += c;
    j += 1;
  }
  return null;
}

export interface ExtractTsImportOptions {
  /** Enable JSX/TSX scanning. Callers with a path should pass `/\.[jt]sx$/iu.test(path)` (`agy R2-1 E-2`). Defaults to `true`. */
  readonly allowJsx?: boolean;
}

/**
 * Phase A: extract TypeScript / JavaScript static & dynamic import/export/require specifiers
 * via a bounded linear-time lexer (`agy R3-4 / R2-1 E-2 / R2-2 E1`, `Claude R4 A1 / R2-1 / R2-2`, `Codex E5 / T3 / P2`).
 * Pre-indexes every exact `</tagName\s*>` and `</>` in ONE O(N) regex pass (never rescanning per distinct
 * tag name), memoizes failed generic `<...>` boundaries, and enforces monotonic advancement across broken
 * import clauses so crafted `.ts`/`.tsx` inputs stay strictly O(N).
 */
export function extractTsImportSpecifiers(src: string, options?: ExtractTsImportOptions): readonly string[] {
  const specs = new Set<string>();
  const len = src.length;
  const allowJsx = options?.allowJsx !== false;
  const failedJsxStarts = new Set<number>();
  const lastExactCloseTagByName = new Map<string, number>();
  let lastFragmentClose = -1;
  // One single O(N) pass indexing the rightmost exact `</tagName\s*>` (including non-ASCII JSX tags; `Claude`, `Codex E6`).
  if (allowJsx && src.includes('</')) {
    const closeTagRe = /<\/([\p{ID_Start}$_][\p{ID_Continue}$_.:-]*)?[ \t\r\n]*>/gu;
    let m: RegExpExecArray | null;
    while ((m = closeTagRe.exec(src)) !== null) {
      const name = m[1] ?? '';
      if (name) lastExactCloseTagByName.set(name, m.index);
      else lastFragmentClose = m.index;
    }
  }
  const regexLineHint: RegexLineHint = { lineStart: -1, lineEnd: -1, lastSlash: -1, lastCloseBracket: -1 };
  // Track failed TSX generic type-argument spans `[failStart, failEnd)` so `=<a<...` never rescans to EOF (`Claude R2-2`).
  let failedGenericEnd = -1;

  const hasCloseTagAfter = (tagName: string, fromIdx: number): boolean => {
    const last = lastExactCloseTagByName.get(tagName);
    return last !== undefined && last >= fromIdx;
  };

  const hasFragmentCloseAfter = (fromIdx: number): boolean => lastFragmentClose >= fromIdx;

  const scanJsxElement = (startIdx: number, depth: number): number | null => {
    if (!allowJsx || startIdx >= len || src[startIdx] !== '<' || failedJsxStarts.has(startIdx)) return null;
    const fail = (): null => {
      failedJsxStarts.add(startIdx);
      return null;
    };
    if (depth > 32) return fail();
    let j = startIdx + 1;
    let tagName = '';
    if (j < len && src[j] === '>') {
      // Fragment `<>...</>`
      j += 1;
      if (!hasFragmentCloseAfter(j)) return fail();
    } else {
      if (j >= len || !isJsxTagIdentStart(src, j)) return fail();
      const nameStart = j;
      j = advanceJsxTagName(src, j);
      tagName = src.slice(nameStart, j);
      // Optional TSX generic type argument list immediately after component name: `<List<Item> ...>` (`agy R5 E-3`)
      if (j < len && src[j] === '<') {
        if (j < failedGenericEnd) return fail();
        let gDepth = 1;
        let k = j + 1;
        while (k < len && gDepth > 0) {
          const gc = src[k]!;
          if (gc === '\n' || gc === '\r' || gc === ';') break;
          if (gc === '<') gDepth += 1;
          else if (gc === '>') gDepth -= 1;
          k += 1;
        }
        if (gDepth === 0) j = k;
        else {
          if (k > failedGenericEnd) failedGenericEnd = k;
          return fail();
        }
      }
      // Scan opening tag attributes until `>` or `/>`; reject TS generic syntax (`,`, `:`, `;`, `extends` without `=`).
      let hadAttrs = false;
      while (j < len) {
        j = skipWsAndComments(src, j);
        if (j >= len) return fail();
        const c = src[j]!;
        if (c === '/' && j + 1 < len && src[j + 1] === '>') {
          return j + 2; // Self-closing `<Tag ... />`
        }
        if (c === '>') {
          j += 1;
          break;
        }
        if (c === '{') {
          hadAttrs = true;
          const endPos = scanRange(j + 1, true, depth + 1);
          if (endPos >= len) return len; // Unclosed `{` already scanned all remaining tokens to EOF (`Claude R2-2`)!
          j = endPos;
          continue;
        }
        if (c === '"' || c === "'") {
          const lit = readJsStringLiteral(src, j);
          if (!lit) return fail();
          hadAttrs = true;
          j = lit.next;
          continue;
        }
        if (isJsxTagIdentStart(src, j)) {
          const attrStart = j;
          j = advanceJsxTagName(src, j);
          const attrWord = src.slice(attrStart, j);
          const afterAttr = skipWsAndComments(src, j);
          if (attrWord === 'extends' && (afterAttr >= len || src[afterAttr] !== '=')) return fail();
          hadAttrs = true;
          if (afterAttr < len && src[afterAttr] === '=') {
            const valPos = skipWsAndComments(src, afterAttr + 1);
            if (valPos >= len) return fail();
            if (src[valPos] === '"' || src[valPos] === "'") {
              const lit = readJsStringLiteral(src, valPos);
              if (!lit) return fail();
              j = lit.next;
            } else if (src[valPos] === '{') {
              const endPos = scanRange(valPos + 1, true, depth + 1);
              if (endPos >= len) return len;
              j = endPos;
            } else {
              return fail();
            }
          } else {
            j = afterAttr;
          }
          continue;
        }
        // Unexpected generic punctuation (`,`, `:`, `;`, `(`, `)`, etc.) -> not JSX!
        return fail();
      }
      // Reject TS generic arrow functions (single- OR multi-line!) like `const id = <T>(\n x: T\n): T => x;` (`agy R2-2 E1`).
      if (!hadAttrs && j < len && src[j] === '(') {
        let pDepth = 1;
        let k = j + 1;
        let scanned = 0;
        while (k < len && pDepth > 0 && scanned < 2048) {
          const pc = src[k]!;
          if (pc === '(') pDepth += 1;
          else if (pc === ')') pDepth -= 1;
          k += 1;
          scanned += 1;
        }
        if (pDepth === 0) {
          let afterP = skipWsAndComments(src, k);
          // Skip optional return-type annotation `: ...` up to `=>` or `{` or `;`
          if (afterP < len && src[afterP] === ':') {
            let rtScan = 0;
            while (afterP < len && rtScan < 256) {
              if (src[afterP] === '=' && src[afterP + 1] === '>') break;
              if (src[afterP] === ';' || src[afterP] === '{') break;
              afterP += 1;
              rtScan += 1;
            }
          }
          if (afterP + 1 < len && src[afterP] === '=' && src[afterP + 1] === '>') {
            return fail();
          }
        }
      }
      // O(1) memoized exact closing-tag check (requires whitespace or `>` after `</tagName`).
      if (!hasCloseTagAfter(tagName, j)) return fail();
    }

    // Scan JSX children: ignore raw JSX text (apostrophes, backticks, prose words), recurse on `{...}` and nested `<...>`.
    const closePrefix = `</${tagName}`;
    while (j < len) {
      const c = src[j]!;
      if (c === '{') {
        const endPos = scanRange(j + 1, true, depth + 1);
        if (endPos >= len) return len; // Unclosed `{` already scanned all remaining tokens to EOF (`Claude R2-2`)!
        j = endPos;
        continue;
      }
      if (c === '<') {
        if (src.startsWith(closePrefix, j)) {
          let k = j + closePrefix.length;
          while (k < len && (src[k] === ' ' || src[k] === '\t' || src[k] === '\n' || src[k] === '\r')) k += 1;
          if (k < len && src[k] === '>') return k + 1;
        }
        const nestedEnd = scanJsxElement(j, depth + 1);
        if (nestedEnd !== null) {
          j = nestedEnd;
          continue;
        }
      }
      j += 1;
    }
    return fail();
  };

  const scanRange = (startIdx: number, stopOnCloseBrace: boolean, nestingDepth: number): number => {
    let i = startIdx;
    let braceBalance = 0;
    let regexAllowed = true;
    let lastWasControlKeyword = false;
    const parenIsControl: boolean[] = [];

    while (i < len) {
      const ch = src[i]!;
      // Skip whitespace
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        i += 1;
        continue;
      }
      // Skip comments & regex literals
      if (ch === '/' && i + 1 < len) {
        if (src[i + 1] === '/') {
          const nl = src.indexOf('\n', i + 2);
          i = nl === -1 ? len : nl + 1;
          continue;
        }
        if (src[i + 1] === '*') {
          const end = src.indexOf('*/', i + 2);
          i = end === -1 ? len : end + 2;
          continue;
        }
        if (regexAllowed) {
          const regexEnd = skipJsRegexLiteral(src, i, regexLineHint);
          if (regexEnd !== null) {
            i = regexEnd;
            regexAllowed = false;
            lastWasControlKeyword = false;
            continue;
          }
        }
      }
      // JSX element / fragment in expression-leading position (`const x = <div>Don't break</div>; import './real'`)
      if (ch === '<' && regexAllowed) {
        const jsxEnd = scanJsxElement(i, nestingDepth);
        if (jsxEnd !== null) {
          i = jsxEnd;
          regexAllowed = false;
          lastWasControlKeyword = false;
          continue;
        }
        // Failed JSX starting with `</...` (e.g. stray `</ab>; import "./ok"`): do NOT treat the `/` as a regex literal (`agy R2-1 E-2`)!
        if (i + 1 < len && src[i + 1] === '/') {
          i += 2;
          regexAllowed = false;
          lastWasControlKeyword = false;
          continue;
        }
      }
      // Track control-statement parens (`if (ok) /regex/`, `while (ok) /regex/`, `for (...) /regex/`)
      if (ch === '(') {
        parenIsControl.push(lastWasControlKeyword);
        lastWasControlKeyword = false;
        regexAllowed = true;
        i += 1;
        continue;
      }
      if (ch === ')') {
        const wasControl = parenIsControl.length > 0 ? parenIsControl.pop()! : false;
        lastWasControlKeyword = false;
        regexAllowed = wasControl;
        i += 1;
        continue;
      }
      // Skip string literals (JS/TS strings cannot span unescaped newlines)
      if (ch === "'" || ch === '"') {
        let j = i + 1;
        let esc = false;
        let closed = false;
        while (j < len) {
          const c = src[j]!;
          if (esc) {
            esc = false;
          } else if (c === '\\') {
            esc = true;
          } else if (c === '\n' || c === '\r') {
            break;
          } else if (c === ch) {
            j += 1;
            closed = true;
            break;
          }
          j += 1;
        }
        i = closed ? j : i + 1;
        regexAllowed = false;
        lastWasControlKeyword = false;
        continue;
      }
      // Scan template literals: ignore template text, lex `${...}` expressions with bounded stack depth (`Claude R2-1`)!
      if (ch === '`') {
        let j = i + 1;
        let esc = false;
        while (j < len) {
          const c = src[j]!;
          if (esc) {
            esc = false;
            j += 1;
          } else if (c === '\\') {
            esc = true;
            j += 1;
          } else if (c === '`') {
            j += 1;
            break;
          } else if (c === '$' && j + 1 < len && src[j + 1] === '{') {
            if (nestingDepth < 48) {
              j = scanRange(j + 2, true, nestingDepth + 1);
            } else {
              // Iterative balance skip beyond depth 48 so 15KB nested templates never overflow the call stack!
              let bd = 1;
              j += 2;
              while (j < len && bd > 0) {
                if (src[j] === '\\') {
                  j += 2;
                  continue;
                }
                if (src[j] === '{') bd += 1;
                else if (src[j] === '}') bd -= 1;
                j += 1;
              }
            }
          } else {
            j += 1;
          }
        }
        i = j;
        regexAllowed = false;
        lastWasControlKeyword = false;
        continue;
      }
      if (ch === '{') {
        braceBalance += 1;
        regexAllowed = true;
        lastWasControlKeyword = false;
        i += 1;
        continue;
      }
      if (ch === '}') {
        if (stopOnCloseBrace && braceBalance === 0) {
          return i + 1;
        }
        if (braceBalance > 0) braceBalance -= 1;
        regexAllowed = true;
        lastWasControlKeyword = false;
        i += 1;
        continue;
      }
      // Read identifier
      if (isIdentChar(src.charCodeAt(i))) {
        const start = i;
        while (i < len && isIdentChar(src.charCodeAt(i))) i += 1;
        const word = src.slice(start, i);
        // Skip member access `.import(...)` / `.require(...)`
        let prev = start - 1;
        while (prev >= 0 && (src[prev] === ' ' || src[prev] === '\t')) prev -= 1;
        const precededByDot = prev >= 0 && src[prev] === '.';
        if (precededByDot) {
          regexAllowed = false;
          lastWasControlKeyword = false;
          continue;
        }

        if (word === 'require') {
          const p1 = skipWsAndComments(src, i);
          if (p1 < len && src[p1] === '(') {
            const p2 = skipWsAndComments(src, p1 + 1);
            const lit = readJsStringLiteral(src, p2) ?? readJsStaticTemplateLiteral(src, p2);
            if (lit) {
              const p3 = skipWsAndComments(src, lit.next);
              if (p3 < len && src[p3] === ')') {
                const trimmed = lit.value.trim();
                if (trimmed) specs.add(trimmed);
                i = p3 + 1;
                regexAllowed = false;
                lastWasControlKeyword = false;
                continue;
              }
            }
          }
          regexAllowed = false;
          lastWasControlKeyword = false;
          continue;
        }

        if (word === 'import' || word === 'export') {
          const p1 = skipWsAndComments(src, i);
          if (p1 >= len) break;
          // Dynamic import('spec') / import(`spec`) or import('spec', { with: { type: 'json' } }) (`Codex R2-1 T3`)
          if (word === 'import' && src[p1] === '(') {
            const p2 = skipWsAndComments(src, p1 + 1);
            const lit = readJsStringLiteral(src, p2) ?? readJsStaticTemplateLiteral(src, p2);
            if (lit) {
              const p3 = skipWsAndComments(src, lit.next);
              if (p3 < len && (src[p3] === ')' || src[p3] === ',')) {
                const trimmed = lit.value.trim();
                if (trimmed) specs.add(trimmed);
                if (src[p3] === ')') {
                  i = p3 + 1;
                  regexAllowed = false;
                } else {
                  parenIsControl.push(false);
                  i = p3 + 1;
                  regexAllowed = true;
                }
                lastWasControlKeyword = false;
                continue;
              }
            }
            regexAllowed = false;
            lastWasControlKeyword = false;
            continue;
          }
          // Bare side-effect import 'spec'
          if (word === 'import' && (src[p1] === "'" || src[p1] === '"')) {
            const lit = readJsStringLiteral(src, p1);
            if (lit) {
              const trimmed = lit.value.trim();
              if (trimmed) specs.add(trimmed);
              i = lit.next;
              regexAllowed = false;
              lastWasControlKeyword = false;
              continue;
            }
          }
          // Check `export ... from 'spec'` or `import ... from 'spec'`
          // For `export`, only `*` or `{` (after optional `type`) can precede `from`!
          let cur = p1;
          if (word === 'export') {
            if (src.startsWith('type', cur) && !isIdentChar(src.charCodeAt(cur + 4))) {
              const afterType = skipWsAndComments(src, cur + 4);
              if (afterType < len && (src[afterType] === '*' || src[afterType] === '{')) {
                cur = afterType;
              } else {
                regexAllowed = true;
                lastWasControlKeyword = false;
                continue;
              }
            } else if (src[cur] !== '*' && src[cur] !== '{') {
              regexAllowed = true;
              lastWasControlKeyword = false;
              continue;
            }
          }
          // Strictly linear clause scanner up to `from` (zero arbitrary named-specifier cap, zero quadratic backtracking):
          // - Named ES/TS import clauses never nest `{`, so a second `{` aborts immediately.
          // - Bare `import`/`export` inside `{...}` (not preceded by `as`) aborts at that token.
          // - Every abort advances `i` monotonically (rewinding at most 1 token for `require(`/ `import(`),
          //   guaranteeing O(N) time even on `'import {'.repeat(20_000) + '('` (`Claude`).
          let clauseBraceDepth = 0;
          let lastIdentWord = '';
          let lastIdentStart = -1;
          while (cur < len) {
            cur = skipWsAndComments(src, cur);
            if (cur >= len) {
              i = cur;
              break;
            }
            const c = src[cur]!;
            if (c === ';') {
              i = cur + 1;
              break;
            }
            if (c === '(') {
              i = lastIdentWord === 'require' || lastIdentWord === 'import' ? lastIdentStart : cur;
              break;
            }
            if (c === '=' || c === ')' || c === '`') {
              i = cur;
              break;
            }
            if (c === "'" || c === '"') {
              if (clauseBraceDepth > 0) {
                const qLit = readJsStringLiteral(src, cur);
                if (!qLit) {
                  i = cur;
                  break;
                }
                cur = qLit.next;
                lastIdentWord = '';
                lastIdentStart = -1;
                continue;
              }
              i = cur;
              break;
            }
            if (c === '{') {
              if (clauseBraceDepth >= 1) {
                i = cur;
                break;
              }
              clauseBraceDepth = 1;
              cur += 1;
              lastIdentWord = '';
              lastIdentStart = -1;
              continue;
            }
            if (c === '}') {
              if (clauseBraceDepth === 0) {
                i = cur;
                break;
              }
              clauseBraceDepth = 0;
              cur += 1;
              lastIdentWord = '';
              lastIdentStart = -1;
              continue;
            }
            if (c === '*' || c === ',') {
              cur += 1;
              lastIdentWord = '';
              lastIdentStart = -1;
              continue;
            }
            if (isIdentChar(src.charCodeAt(cur))) {
              const ws = cur;
              while (cur < len && isIdentChar(src.charCodeAt(cur))) cur += 1;
              const tok = src.slice(ws, cur);
              if (clauseBraceDepth === 0 && tok === 'from') {
                const pLit = skipWsAndComments(src, cur);
                const lit = readJsStringLiteral(src, pLit);
                if (lit) {
                  const trimmed = lit.value.trim();
                  if (trimmed) specs.add(trimmed);
                  i = lit.next;
                  break;
                }
                lastIdentWord = tok;
                lastIdentStart = ws;
                continue;
              }
              if (clauseBraceDepth === 0 && IMPORT_CLAUSE_STOP_KEYWORDS.has(tok)) {
                i = ws;
                break;
              }
              if (clauseBraceDepth > 0 && (tok === 'import' || tok === 'export') && lastIdentWord !== 'as') {
                // Legal ES `import { import as x } from "./x"` / `export { export as y } from "./y"` (`agy R4-E1`, `Codex E6`, `Claude`).
                const nextPos = skipWsAndComments(src, cur);
                let nextEnd = nextPos;
                while (nextEnd < len && isIdentChar(src.charCodeAt(nextEnd))) nextEnd += 1;
                const nextWord = src.slice(nextPos, nextEnd);
                if (nextWord !== 'as') {
                  i = ws;
                  break;
                }
              }
              lastIdentWord = tok;
              lastIdentStart = ws;
              continue;
            }
            i = cur;
            break;
          }
          regexAllowed = true;
          lastWasControlKeyword = false;
          continue;
        }
        regexAllowed = REGEX_PRECEDING_KEYWORDS.has(word);
        lastWasControlKeyword = CONTROL_PAREN_KEYWORDS.has(word);
        continue;
      }
      regexAllowed = REGEX_PRECEDING_PUNCT.has(ch);
      lastWasControlKeyword = false;
      i += 1;
    }
    return i;
  };

  scanRange(0, false, 0);
  return [...specs];
}

/**
 * Single-pass O(N) Python string and comment stripper (`agy R2-1 E-3`, `Codex R2-1 T3`):
 * strips `#` comments, triple-quoted (`"""..."""`, `'''...'''`), and single/double-quoted
 * string literals (preserving line counts) so multi-line string assignments like
 * `x = """\nimport fake\n"""\nimport real` NEVER invert docstring state or fabricate imports!
 */
function stripPythonStringsAndComments(src: string): string {
  const len = src.length;
  const parts: string[] = [];
  let chunkStart = 0;

  for (let i = 0; i < len; i += 1) {
    const ch = src[i]!;
    if (ch === '#') {
      if (i > chunkStart) parts.push(src.slice(chunkStart, i));
      const nl = src.indexOf('\n', i + 1);
      if (nl === -1) {
        chunkStart = len;
        break;
      }
      chunkStart = nl;
      i = nl - 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      // Check optional raw/byte/format prefix (r/b/f/u, up to 2 chars) strictly to know whether backslash escapes quotes
      let prefixStart = i;
      while (prefixStart > chunkStart && /[rRbBfFuU]/u.test(src[prefixStart - 1]!)) {
        prefixStart -= 1;
      }
      if (prefixStart > 0 && /[A-Za-z0-9_]/u.test(src[prefixStart - 1]!)) {
        prefixStart = i;
      }
      const prefix = src.slice(prefixStart, i).toLowerCase();
      const isRaw = prefix.includes('r');
      const isTriple = i + 2 < len && src[i + 1] === ch && src[i + 2] === ch;
      if (prefixStart > chunkStart) parts.push(src.slice(chunkStart, prefixStart));
      let j = i + (isTriple ? 3 : 1);
      let nls = 0;
      let esc = false;
      while (j < len) {
        const c = src[j]!;
        if (esc) {
          if (c === '\n') nls += 1;
          esc = false;
          j += 1;
          continue;
        }
        if (c === '\\') {
          // In Python's tokenizer, a backslash inside BOTH regular and raw strings escapes the
          // immediately following character (so `\\` does NOT escape a closing quote in `r"""...\\"""`,
          // while `\"` does not close the string; `agy R2-2 E3`)!
          if (isRaw) {
            if (j + 1 < len) {
              if (src[j + 1] === '\n') nls += 1;
              j += 2;
              continue;
            }
          } else {
            esc = true;
            j += 1;
            continue;
          }
        }
        if (isTriple) {
          if (c === ch && j + 2 < len && src[j + 1] === ch && src[j + 2] === ch) {
            j += 3;
            break;
          }
        } else if (c === ch) {
          j += 1;
          break;
        } else if (c === '\n') {
          nls += 1;
          j += 1;
          break;
        }
        if (c === '\n') nls += 1;
        j += 1;
      }
      parts.push(nls > 0 ? `${' '.repeat(1)}${'\n'.repeat(nls)}` : ' ');
      chunkStart = j;
      i = j - 1;
    }
  }
  if (chunkStart < len) parts.push(src.slice(chunkStart));
  return parts.join('');
}

const PYTHON_COMPOUND_SUITE_HEAD_RE =
  /^(?:(?:async\s+)?(?:def|for|with)|if|elif|else|try|except|finally|while|class|case)\b/u;

/**
 * Strips a single-line Python compound header (`if vals[1:]:`, `def f(x: str):`, `while lambda: 0:`, `async def f():`, `case 1:`)
 * by finding the first `:` at bracket/paren/brace depth 0 outside any `lambda ...:` expression (`Codex E6`, `Claude`).
 */
function stripPythonCompoundSuiteHeader(stmt: string): string {
  if (!PYTHON_COMPOUND_SUITE_HEAD_RE.test(stmt)) return stmt;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let lambdaDepth = 0;
  for (let i = 0; i < stmt.length; i += 1) {
    const ch = stmt[i]!;
    if (ch === '(') parenDepth += 1;
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;
    else if (ch === '{') braceDepth += 1;
    else if (ch === '}' && braceDepth > 0) braceDepth -= 1;
    else if (
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      ch === 'l' &&
      stmt.startsWith('lambda', i) &&
      (i === 0 || !/[A-Za-z0-9_]/u.test(stmt[i - 1]!)) &&
      (i + 6 >= stmt.length || !/[A-Za-z0-9_]/u.test(stmt[i + 6]!))
    ) {
      lambdaDepth += 1;
      i += 5;
    } else if (ch === ':' && parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
      if (lambdaDepth > 0) {
        lambdaDepth -= 1;
      } else {
        return stmt.slice(i + 1).trim();
      }
    }
  }
  return stmt;
}

const PY_IDENT_RE = /^[\p{ID_Start}_][\p{ID_Continue}]*$/u;
const PY_DOTTED_IDENT_RE = /^[\p{ID_Start}_][\p{ID_Continue}]*(?:\.[\p{ID_Start}_][\p{ID_Continue}]*)*$/u;

function parsePythonFromHeader(stmt: string): { level: number; module: string; rest: string } | null {
  // Linear zero-backtracking parser replacing overlapping `\.*[\p{ID_Continue}.]*` regex (`Claude`: 1.8s -> <2ms on 20k dots/spaces).
  if (!stmt.startsWith('from')) return null;
  let j = 4;
  const len = stmt.length;
  if (j >= len || (stmt[j] !== ' ' && stmt[j] !== '\t')) return null;
  while (j < len && (stmt[j] === ' ' || stmt[j] === '\t')) j += 1;
  let level = 0;
  while (j < len && stmt[j] === '.') {
    level += 1;
    j += 1;
  }
  const modStart = j;
  while (j < len && stmt[j] !== ' ' && stmt[j] !== '\t') j += 1;
  const mod = stmt.slice(modStart, j);
  if (mod && !PY_DOTTED_IDENT_RE.test(mod)) return null;
  if (level === 0 && !mod) return null;
  if (j >= len || (stmt[j] !== ' ' && stmt[j] !== '\t')) return null;
  while (j < len && (stmt[j] === ' ' || stmt[j] === '\t')) j += 1;
  if (!stmt.startsWith('import', j)) return null;
  j += 6;
  if (j >= len) return null;
  if (stmt[j] !== ' ' && stmt[j] !== '\t' && stmt[j] !== '(') return null;
  const rest = stmt.slice(j).trim();
  if (!rest) return null;
  return { level, module: mod, rest };
}

function stripPythonAliasSuffix(rawPart: string): string {
  const t = rawPart.trim();
  if (!t) return '';
  let end = t.length;
  while (end > 0 && (t[end - 1] === ' ' || t[end - 1] === '\t')) end -= 1;
  let aliasStart = end;
  while (aliasStart > 0 && t[aliasStart - 1] !== ' ' && t[aliasStart - 1] !== '\t') aliasStart -= 1;
  if (aliasStart > 0) {
    let wsBeforeAlias = aliasStart;
    while (wsBeforeAlias > 0 && (t[wsBeforeAlias - 1] === ' ' || t[wsBeforeAlias - 1] === '\t')) wsBeforeAlias -= 1;
    if (
      wsBeforeAlias >= 2 &&
      t.slice(wsBeforeAlias - 2, wsBeforeAlias) === 'as' &&
      (wsBeforeAlias === 2 || t[wsBeforeAlias - 3] === ' ' || t[wsBeforeAlias - 3] === '\t')
    ) {
      const alias = t.slice(aliasStart, end);
      if (PY_IDENT_RE.test(alias)) {
        return t.slice(0, wsBeforeAlias - 2).trim();
      }
    }
  }
  return t;
}

/**
 * Phase A: extract Python `import ...` and `from ... import (...)` statements (including multi-line,
 * Unicode identifiers, compound one-line suites, and semicolon-separated statements). Uses full
 * string/comment stripping so docstrings and multi-line string constants never fabricate imports.
 */
export function extractPythonImportSpecs(src: string): readonly PythonImportSpec[] {
  const results: PythonImportSpec[] = [];
  const stripped = stripPythonStringsAndComments(src);
  const lines = stripped.split(/\r?\n/u);
  let i = 0;

  while (i < lines.length) {
    let line = (lines[i] ?? '').trim();
    i += 1;
    if (!line) continue;

    // Join explicit Python backslash line continuations (`from pkg import \\\n a, b`).
    while (line.endsWith('\\') && i < lines.length) {
      const cont = (lines[i] ?? '').trim();
      i += 1;
      line = `${line.slice(0, -1).trimEnd()} ${cont}`.trim();
    }

    // Handle multi-line parenthesized `from ... import (\n ... \n)` in strictly O(N) time without regex backtracking.
    if (line.includes('from') && line.includes('import') && line.includes('(') && !line.includes(')')) {
      const hasParenFrom = line.split(';').some((seg) => {
        const hdr = parsePythonFromHeader(stripPythonCompoundSuiteHeader(seg.trim()));
        return Boolean(hdr && hdr.rest.startsWith('('));
      });
      if (hasParenFrom) {
        const buf = [line];
        while (i < lines.length) {
          const cont = (lines[i] ?? '').trim();
          i += 1;
          buf.push(cont);
          if (cont.includes(')')) break;
        }
        line = buf.join(' ');
      }
    }

    for (const rawStmt of line.split(';')) {
      let stmt = rawStmt.trim();
      if (!stmt) continue;
      stmt = stripPythonCompoundSuiteHeader(stmt);
      if (!stmt) continue;

      const fromHdr = parsePythonFromHeader(stmt);
      if (fromHdr) {
        const cleanedRest = fromHdr.rest.replace(/[()]/gu, ' ').trim();
        const names: string[] = [];
        for (const part of cleanedRest.split(',')) {
          const seg = stripPythonAliasSuffix(part);
          if (seg && seg !== '*' && PY_IDENT_RE.test(seg)) {
            names.push(seg);
          }
        }
        results.push({ level: fromHdr.level, module: fromHdr.module, names });
        continue;
      }

      if (stmt.startsWith('import') && stmt.length > 6 && (stmt[6] === ' ' || stmt[6] === '\t')) {
        const rest = stmt.slice(7).trim();
        for (const part of rest.split(',')) {
          const mod = stripPythonAliasSuffix(part);
          if (mod && PY_DOTTED_IDENT_RE.test(mod)) {
            results.push({ level: 0, module: mod, names: [] });
          }
        }
      }
    }
  }
  return results;
}

/**
 * Phase A: extract Go import paths from single-line and parenthesized `import (...)` blocks
 * using a single-pass token scanner that skips comments, runes, double-quoted strings, and
 * raw backtick strings outside `import` declarations (`agy R2-1 E-3`, `Codex R2-1 T3`).
 */
export function extractGoImportPaths(src: string): readonly string[] {
  const paths = new Set<string>();
  const len = src.length;

  const skipGoWsAndComments = (start: number): number => {
    let j = start;
    while (j < len) {
      const c = src[j]!;
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
        j += 1;
        continue;
      }
      if (c === '/' && j + 1 < len && src[j + 1] === '/') {
        const nl = src.indexOf('\n', j + 2);
        j = nl === -1 ? len : nl + 1;
        continue;
      }
      if (c === '/' && j + 1 < len && src[j + 1] === '*') {
        const end = src.indexOf('*/', j + 2);
        j = end === -1 ? len : end + 2;
        continue;
      }
      break;
    }
    return j;
  };

  const goUtf8Decoder = new TextDecoder('utf-8', { fatal: false });
  const readGoString = (start: number): { value: string; next: number } | null => {
    const q = src[start];
    if (q === '"') {
      let j = start + 1;
      let val = '';
      const rawBytes: number[] = [];
      const flushRawBytes = () => {
        if (rawBytes.length === 0) return;
        val += goUtf8Decoder.decode(new Uint8Array(rawBytes));
        rawBytes.length = 0;
      };
      while (j < len) {
        const c = src[j]!;
        if (c === '\\') {
          if (j + 1 >= len) return null;
          const esc = src[j + 1]!;
          // Go 3-digit octal byte escape `\000`..`\377` (`Codex E6`)
          if (j + 3 < len && /^[0-7]{3}$/u.test(src.slice(j + 1, j + 4))) {
            const byteVal = Number.parseInt(src.slice(j + 1, j + 4), 8);
            if (byteVal <= 255) rawBytes.push(byteVal);
            j += 4;
            continue;
          }
          if (esc === 'x' && j + 3 < len && /^[0-9a-fA-F]{2}$/u.test(src.slice(j + 2, j + 4))) {
            rawBytes.push(Number.parseInt(src.slice(j + 2, j + 4), 16));
            j += 4;
            continue;
          }
          flushRawBytes();
          if (esc === 'u' && j + 5 < len && /^[0-9a-fA-F]{4}$/u.test(src.slice(j + 2, j + 6))) {
            val += String.fromCharCode(Number.parseInt(src.slice(j + 2, j + 6), 16));
            j += 6;
            continue;
          }
          if (esc === 'U' && j + 9 < len && /^[0-9a-fA-F]{8}$/u.test(src.slice(j + 2, j + 10))) {
            const cp = Number.parseInt(src.slice(j + 2, j + 10), 16);
            if (cp <= 0x10ffff) val += String.fromCodePoint(cp);
            j += 10;
            continue;
          }
          const simpleEsc: Record<string, string> = {
            a: '\x07',
            b: '\b',
            f: '\f',
            n: '\n',
            r: '\r',
            t: '\t',
            v: '\v',
            '\\': '\\',
            '"': '"',
          };
          val += simpleEsc[esc] ?? esc;
          j += 2;
          continue;
        }
        if (c === '"') {
          flushRawBytes();
          return { value: val, next: j + 1 };
        }
        if (c === '\n') return null;
        flushRawBytes();
        val += c;
        j += 1;
      }
      return null;
    }
    if (q === '`') {
      const end = src.indexOf('`', start + 1);
      if (end === -1) return null;
      return { value: src.slice(start + 1, end), next: end + 1 };
    }
    return null;
  };

  let i = 0;
  while (i < len) {
    i = skipGoWsAndComments(i);
    if (i >= len) break;
    const ch = src[i]!;
    // Skip non-import string / raw backtick / rune literals completely!
    if (ch === '"' || ch === '`') {
      const lit = readGoString(i);
      i = lit ? lit.next : i + 1;
      continue;
    }
    if (ch === "'") {
      let j = i + 1;
      while (j < len) {
        if (src[j] === '\\') {
          j += 2;
          continue;
        }
        if (src[j] === "'" || src[j] === '\n') {
          j += 1;
          break;
        }
        j += 1;
      }
      i = j;
      continue;
    }
    if (/[A-Za-z_]/u.test(ch)) {
      const start = i;
      while (i < len && /[A-Za-z0-9_]/u.test(src[i]!)) i += 1;
      const word = src.slice(start, i);
      if (word !== 'import') continue;
      let j = skipGoWsAndComments(i);
      if (j >= len) break;
      if (src[j] === '(') {
        j += 1;
        while (j < len) {
          j = skipGoWsAndComments(j);
          if (j >= len || src[j] === ')') {
            if (j < len) j += 1;
            break;
          }
          // Optional alias / `.` / `_` before import path
          if (src[j] === '.' || /[A-Za-z_]/u.test(src[j]!)) {
            if (src[j] === '.') j += 1;
            else while (j < len && /[A-Za-z0-9_]/u.test(src[j]!)) j += 1;
            j = skipGoWsAndComments(j);
          }
          if (j < len && (src[j] === '"' || src[j] === '`')) {
            const lit = readGoString(j);
            if (lit) {
              const p = lit.value.trim();
              if (p) paths.add(p);
              j = lit.next;
              continue;
            }
          }
          j += 1;
        }
        i = j;
        continue;
      }
      // Single import: `import [alias|.|_] "pkg/path"`
      if (src[j] === '.' || /[A-Za-z_]/u.test(src[j]!)) {
        if (src[j] === '.') j += 1;
        else while (j < len && /[A-Za-z0-9_]/u.test(src[j]!)) j += 1;
        j = skipGoWsAndComments(j);
      }
      if (j < len && (src[j] === '"' || src[j] === '`')) {
        const lit = readGoString(j);
        if (lit) {
          const p = lit.value.trim();
          if (p) paths.add(p);
          i = lit.next;
          continue;
        }
      }
      continue;
    }
    i += 1;
  }
  return [...paths];
}

/** Parse `module <path>` from a `go.mod` file. */
export function parseGoModModulePath(src: string): string | null {
  for (const rawLine of src.split(/\r?\n/u)) {
    const line = rawLine.replace(/\/\/.*$/u, '').trim();
    const m = /^module\s+("[^"]+"|\S+)/u.exec(line);
    if (m?.[1]) return m[1].replace(/^"|"$/gu, '').trim();
  }
  return null;
}

/** Strip JSONC comments and trailing commas gently for `tsconfig.json` parsing. */
function stripJsonc(src: string): string {
  return stripCStyleComments(src, { singleQuotes: false, backticks: false }).replace(/,\s*([}\]])/gu, '$1');
}

/** Parse `compilerOptions.paths` and `baseUrl` from a `tsconfig.json` file. */
export function parseTsConfigAliases(tsconfigPath: string, src: string): readonly TsPathAlias[] {
  try {
    const parsed = JSON.parse(stripJsonc(src)) as {
      compilerOptions?: { baseUrl?: unknown; paths?: Record<string, unknown> };
    };
    const co = parsed?.compilerOptions;
    if (!co || typeof co !== 'object') return [];
    const scopeDir = dirnamePosix(tsconfigPath);
    const baseUrlRaw = typeof co.baseUrl === 'string' ? co.baseUrl.trim() : '.';
    const baseDir = normalizePosixJoin(scopeDir, baseUrlRaw);
    const aliases: TsPathAlias[] = [];
    if (co.paths && typeof co.paths === 'object') {
      for (const [pattern, rawTargets] of Object.entries(co.paths)) {
        if (!Array.isArray(rawTargets)) continue;
        const targets = rawTargets
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => normalizePosixJoin(baseDir, t.trim()));
        if (targets.length === 0) continue;
        const star = pattern.indexOf('*');
        if (star >= 0) {
          aliases.push({
            scopeDir,
            prefix: pattern.slice(0, star),
            suffix: pattern.slice(star + 1),
            hasWildcard: true,
            targets,
          });
        } else {
          aliases.push({ scopeDir, prefix: pattern, suffix: '', hasWildcard: false, targets });
        }
      }
    }
    return aliases;
  } catch {
    return [];
  }
}

function extractPackageExportEntry(exportsField: unknown, depth = 0): string | undefined {
  if (depth > 4) return undefined;
  if (typeof exportsField === 'string' && exportsField.trim()) return exportsField.trim();
  if (!exportsField || typeof exportsField !== 'object' || Array.isArray(exportsField)) return undefined;
  const rec = exportsField as Record<string, unknown>;
  const root = depth === 0 && '.' in rec ? rec['.'] : rec;
  if (typeof root === 'string' && root.trim()) return root.trim();
  if (root && typeof root === 'object' && !Array.isArray(root)) {
    const r = root as Record<string, unknown>;
    for (const key of ['source', 'import', 'default', 'types', 'require']) {
      if (key in r) {
        const resolved = extractPackageExportEntry(r[key], depth + 1);
        if (resolved) return resolved;
      }
    }
  }
  return undefined;
}

/** Parse `name` and optional `main`/`module`/`exports` entry from a workspace `package.json`. */
export function parsePackageJsonDecl(pkgJsonPath: string, src: string): WorkspacePackageDecl | null {
  try {
    const parsed = JSON.parse(src) as {
      name?: unknown;
      main?: unknown;
      module?: unknown;
      exports?: unknown;
    };
    if (typeof parsed?.name !== 'string' || !parsed.name.trim()) return null;
    const dir = dirnamePosix(pkgJsonPath);
    let mainRel: string | undefined;
    if (typeof parsed.main === 'string' && parsed.main.trim()) {
      mainRel = parsed.main.trim();
    } else if (typeof parsed.module === 'string' && parsed.module.trim()) {
      mainRel = parsed.module.trim();
    } else {
      mainRel = extractPackageExportEntry(parsed.exports);
    }
    return { name: parsed.name.trim(), dir, ...(mainRel ? { mainRel } : {}) };
  } catch {
    return null;
  }
}

function resolveTsCandidate(
  baseNoExtOrPath: string,
  allPathSet: ReadonlySet<string>,
  watchedPaths?: Set<string>,
): string | null {
  watchedPaths?.add(baseNoExtOrPath);
  if (allPathSet.has(baseNoExtOrPath)) return baseNoExtOrPath;
  const stripped = baseNoExtOrPath.replace(/\.(?:js|mjs|cjs|ts|tsx|jsx)$/u, '');
  for (const ext of TS_EXTENSIONS) {
    const direct = `${stripped}${ext}`;
    watchedPaths?.add(direct);
    if (allPathSet.has(direct)) return direct;
  }
  for (const ext of TS_EXTENSIONS) {
    const idx = `${stripped}/index${ext}`;
    watchedPaths?.add(idx);
    if (allPathSet.has(idx)) return idx;
  }
  return null;
}

const PY_SOURCE_ROOT_RE = /^(?:src|lib|app|backend|scripts|roster\/[^/]+)\/(.+)$/u;

/**
 * Returns the canonical Python dotted module keys registered by a `.py` repository path
 * (stripped source-root form first, then full repo-relative dotted form), shared by
 * `buildObserverImportIndex` and incremental timelapse invalidation (`Codex E1`, `Claude Simpl #1`).
 */
export function pyModuleKeysForPath(filePath: string): readonly string[] {
  if (!filePath.endsWith('.py')) return [];
  const keys: string[] = [];
  const addKey = (rel: string) => {
    const noExt = rel.slice(0, -3);
    const mod = noExt.endsWith('/__init__')
      ? noExt.slice(0, -'/__init__'.length).replaceAll('/', '.')
      : noExt.replaceAll('/', '.');
    if (mod && !keys.includes(mod)) keys.push(mod);
  };
  const rootMatch = PY_SOURCE_ROOT_RE.exec(filePath);
  if (rootMatch?.[1]) addKey(rootMatch[1]);
  addKey(filePath);
  return keys;
}

/**
 * Single canonical manifest normalizer shared by `observe.mjs`, `observe-timelapse.mjs`,
 * and `pr-observer.ts` (`Codex E1 + E6 + Simpl #1`):
 * - Processes manifests strictly in deterministic lexical path order (never historical insertion order).
 * - Gives declared Cargo `[package] name` strict precedence over inferred directory-slug aliases.
 * - Treats ambiguous duplicate declared crate names, ambiguous duplicate directory slugs (with no declared
 *   winner), and duplicate workspace package names as ambiguous (omitted rather than last-write-wins).
 */
export function buildCanonicalObserverManifests(
  entries: Iterable<CanonicalManifestSourceEntry>,
  projectId: string,
): ObserverManifestInputs {
  const sorted = [...entries].sort((a, b) => cmp(a.path, b.path));
  const declaredCrateDirsByName = new Map<string, Set<string>>();
  const aliasCrateDirsByName = new Map<string, Set<string>>();
  const rustDeclaredNameByDir = new Map<string, string>();
  const goModules: GoModuleDecl[] = [];
  const workspacePackagesRaw: WorkspacePackageDecl[] = [];
  const tsPathAliases: TsPathAlias[] = [];

  for (const entry of sorted) {
    const p = entry.path;
    if (/(?:^|\/)Cargo\.toml$/u.test(p)) {
      const crateDir = p === 'Cargo.toml' ? '' : p.slice(0, -'/Cargo.toml'.length);
      const dirSlug = crateDir ? crateDir.split('/').pop() ?? '' : projectId;
      const srcDir = crateDir ? `${crateDir}/src` : 'src';
      const parsedName =
        entry.cargoName !== undefined
          ? entry.cargoName
          : typeof entry.cargoRaw === 'string'
            ? parseCargoTomlCrateName(entry.cargoRaw)
            : null;
      const declaredNorm = parsedName ? parsedName.replaceAll('-', '_') : null;
      const slugNorm = dirSlug ? dirSlug.replaceAll('-', '_') : null;
      if (declaredNorm) {
        rustDeclaredNameByDir.set(crateDir, declaredNorm);
        let s = declaredCrateDirsByName.get(declaredNorm);
        if (!s) {
          s = new Set<string>();
          declaredCrateDirsByName.set(declaredNorm, s);
        }
        s.add(srcDir);
      }
      if (slugNorm && slugNorm !== declaredNorm) {
        let s = aliasCrateDirsByName.get(slugNorm);
        if (!s) {
          s = new Set<string>();
          aliasCrateDirsByName.set(slugNorm, s);
        }
        s.add(srcDir);
      }
    } else if (/(?:^|\/)go\.mod$/u.test(p)) {
      const modPath =
        entry.goModPath !== undefined
          ? entry.goModPath
          : typeof entry.goModRaw === 'string'
            ? parseGoModModulePath(entry.goModRaw)
            : null;
      if (modPath) {
        const rootDir = p === 'go.mod' ? '' : p.slice(0, -'/go.mod'.length);
        goModules.push({ modulePath: modPath, rootDir });
      }
    } else if (/(?:^|\/)package\.json$/u.test(p) && typeof entry.pkgRaw === 'string') {
      const decl = parsePackageJsonDecl(p, entry.pkgRaw);
      if (decl && decl.dir) workspacePackagesRaw.push(decl);
    } else if (/(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/u.test(p) && typeof entry.tsConfigRaw === 'string') {
      tsPathAliases.push(...parseTsConfigAliases(p, entry.tsConfigRaw));
    }
  }

  const rustCrates = new Map<string, string>();
  for (const [name, dirs] of [...declaredCrateDirsByName.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    if (dirs.size === 1) {
      rustCrates.set(name, [...dirs][0]!);
    }
  }
  for (const [slug, dirs] of [...aliasCrateDirsByName.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    // Declared crate names ALWAYS win over inferred directory slugs; omit colliding aliases as ambiguous.
    if (declaredCrateDirsByName.has(slug)) continue;
    if (dirs.size === 1) {
      rustCrates.set(slug, [...dirs][0]!);
    }
  }

  // Omit ambiguous colliding workspace package names rather than letting insertion order win (`Codex E1`).
  const wsCountByName = new Map<string, number>();
  for (const pkg of workspacePackagesRaw) {
    wsCountByName.set(pkg.name, (wsCountByName.get(pkg.name) ?? 0) + 1);
  }
  const workspacePackages = workspacePackagesRaw
    .filter((pkg) => wsCountByName.get(pkg.name) === 1)
    .sort((a, b) => cmp(a.dir, b.dir) || cmp(a.name, b.name));

  return {
    rustCrates,
    rustDeclaredNameByDir,
    workspacePackages,
    tsPathAliases,
    goModules,
  };
}

/**
 * Phase B: construct O(1) lookup tables over all tracked code/test paths and parsed manifests.
 */
export function buildObserverImportIndex(
  paths: Iterable<string>,
  manifests: ObserverManifestInputs = {},
): ObserverImportIndex {
  const allPathSet = new Set<string>();
  const pyModuleToPath = new Map<string, string>();
  const goFilesByDir = new Map<string, string[]>();

  const sortedPaths = [...paths].sort(cmp);
  for (const p of sortedPaths) {
    allPathSet.add(p);

    if (p.endsWith('.py')) {
      for (const mod of pyModuleKeysForPath(p)) {
        if (!pyModuleToPath.has(mod)) {
          pyModuleToPath.set(mod, p);
        }
      }
    } else if (p.endsWith('.go') && !p.endsWith('_test.go')) {
      const dir = dirnamePosix(p);
      const list = goFilesByDir.get(dir);
      if (list) list.push(p);
      else goFilesByDir.set(dir, [p]);
    }
  }

  // Pick one deterministic canonical entry file per Go package directory (prefer `<pkg>.go`, `main.go`, else first sorted).
  const goPackageEntryByDir = new Map<string, string>();
  for (const [dir, list] of goFilesByDir.entries()) {
    const pkgName = dir ? dir.split('/').pop() ?? '' : '';
    const preferred =
      list.find((f) => f === (dir ? `${dir}/${pkgName}.go` : `${pkgName}.go`)) ??
      list.find((f) => f.endsWith('/main.go') || f === 'main.go') ??
      list[0];
    if (preferred) goPackageEntryByDir.set(dir, preferred);
  }

  // Resolve workspace package entry points (`@scope/pkg` -> `packages/pkg/src/index.ts`),
  // treating duplicate package names as ambiguous (`Codex E1`).
  const tsWorkspaceEntryByName = new Map<string, string>();
  const tsWorkspaceDirByName = new Map<string, string>();
  const tsWorkspaceCandidatesByName = new Map<string, readonly string[]>();
  const wsCounts = new Map<string, number>();
  for (const pkg of manifests.workspacePackages ?? []) {
    if (!pkg.dir) continue;
    wsCounts.set(pkg.name, (wsCounts.get(pkg.name) ?? 0) + 1);
  }
  const sortedWsPkgs = [...(manifests.workspacePackages ?? [])].sort((a, b) => cmp(a.dir, b.dir) || cmp(a.name, b.name));
  for (const pkg of sortedWsPkgs) {
    if (!pkg.dir || wsCounts.get(pkg.name) !== 1) continue;
    tsWorkspaceDirByName.set(pkg.name, pkg.dir);
    const candidates: string[] = [];
    if (pkg.mainRel) {
      const normMain = normalizePosixJoin(pkg.dir, pkg.mainRel);
      candidates.push(normMain);
      // Map compiled `./dist/index.js` back to source `./src/index.ts`.
      if (normMain.includes('/dist/')) {
        candidates.push(normMain.replace('/dist/', '/src/'));
      }
    }
    candidates.push(`${pkg.dir}/src/index`, `${pkg.dir}/index`);
    tsWorkspaceCandidatesByName.set(pkg.name, candidates);
    for (const cand of candidates) {
      const hit = resolveTsCandidate(cand, allPathSet);
      if (hit) {
        tsWorkspaceEntryByName.set(pkg.name, hit);
        break;
      }
    }
  }

  // Sort aliases by longest scopeDir then longest prefix so nested tsconfigs match first.
  const tsPathAliases = [...(manifests.tsPathAliases ?? [])].sort(
    (a, b) => b.scopeDir.length - a.scopeDir.length || b.prefix.length - a.prefix.length || cmp(a.prefix, b.prefix),
  );

  // Sort Go modules by longest modulePath first.
  const goModules = [...(manifests.goModules ?? [])].sort(
    (a, b) => b.modulePath.length - a.modulePath.length || cmp(a.modulePath, b.modulePath),
  );

  return {
    allPathSet,
    crateRootByName: manifests.rustCrates ?? new Map(),
    ...(manifests.rustDeclaredNameByDir ? { rustDeclaredNameByDir: manifests.rustDeclaredNameByDir } : {}),
    tsWorkspaceEntryByName,
    tsWorkspaceDirByName,
    tsWorkspaceCandidatesByName,
    tsPathAliases,
    pyModuleToPath,
    goModules,
    goPackageEntryByDir,
  };
}

interface WatchCollector {
  readonly paths: Set<string>;
  readonly pyModules: Set<string>;
  readonly goDirs: Set<string>;
}

function resolveRustImportsInternal(
  filePath: string,
  specs: RustImportSpecs,
  index: ObserverImportIndex,
  watch?: WatchCollector,
): readonly string[] {
  const loc = parseRustSourceLocation(filePath);
  const relInsideSrc = loc?.relInsideSrc ?? null;
  const crateSrcDir = loc?.srcDir ?? null;
  const curDir = dirnamePosix(filePath);
  const targets = new Set<string>();

  const resolveModInDir = (baseDir: string, modName: string): string | null => {
    const direct = `${baseDir}/${modName}.rs`;
    watch?.paths.add(direct);
    if (index.allPathSet.has(direct)) return direct;
    const nested = `${baseDir}/${modName}/mod.rs`;
    watch?.paths.add(nested);
    if (index.allPathSet.has(nested)) return nested;
    return null;
  };

  for (const modName of specs.mods) {
    // In Rust, non-root files like `src/outer.rs` look ONLY inside `src/outer/<mod>.rs` (or `src/outer/<mod>/mod.rs`),
    // never sibling `src/<mod>.rs`; crate roots (`lib.rs`, `main.rs`, `bin/<name>.rs`, `bin/<name>/main.rs`, and `.../mod.rs`)
    // look in `curDir` (`Codex E6`, `Claude R5 #3`).
    const stem = relInsideSrc ? relInsideSrc.replace(/\.rs$/u, '') : null;
    const isCrateOrDirRoot = Boolean(
      !stem ||
        stem === 'lib' ||
        stem === 'main' ||
        stem.endsWith('/mod') ||
        /^bin\/[^/]+$/u.test(stem) ||
        /^bin\/[^/]+\/main$/u.test(stem),
    );
    const isNonRootModFile = Boolean(stem && crateSrcDir && !isCrateOrDirRoot);
    const searchDir = isNonRootModFile ? `${crateSrcDir}/${stem}` : curDir;
    const hit = resolveModInDir(searchDir, modName);
    if (hit && hit !== filePath) targets.add(hit);
  }

  for (const item of specs.uses) {
    const segs = item.split('::').filter(Boolean);
    if (segs.length === 0) continue;
    if (segs[0] === 'crate' && segs.length >= 2 && crateSrcDir) {
      const hit =
        resolveModInDir(crateSrcDir, segs[1]!) ||
        (segs.length >= 3 ? resolveModInDir(`${crateSrcDir}/${segs[1]!}`, segs[2]!) : null);
      if (hit && hit !== filePath) targets.add(hit);
    } else if (segs[0] === 'super' && segs.length >= 2 && crateSrcDir) {
      const parentDir = dirnamePosix(curDir);
      let hit = resolveModInDir(parentDir, segs[1]!) || resolveModInDir(curDir, segs[1]!);
      if (hit === null) {
        const libPath = `${parentDir}/lib.rs`;
        watch?.paths.add(libPath);
        if (index.allPathSet.has(libPath)) hit = libPath;
      }
      if (hit && hit !== filePath) targets.add(hit);
    } else if (index.crateRootByName.has(segs[0]!)) {
      const targetCrateDir = index.crateRootByName.get(segs[0]!)!;
      let hit = segs.length >= 2 ? resolveModInDir(targetCrateDir, segs[1]!) : null;
      if (hit === null) {
        const libPath = `${targetCrateDir}/lib.rs`;
        watch?.paths.add(libPath);
        if (index.allPathSet.has(libPath)) hit = libPath;
      }
      if (hit && hit !== filePath) targets.add(hit);
    }
  }

  return [...targets].sort(cmp);
}

/** Phase B: resolve Rust `mod` + `use` specs against the tree index (supports both `src/` and `tests/` files). */
export function resolveRustImports(
  filePath: string,
  specs: RustImportSpecs,
  index: ObserverImportIndex,
): readonly string[] {
  return resolveRustImportsInternal(filePath, specs, index);
}

function resolveTsImportsInternal(
  filePath: string,
  specifiers: readonly string[],
  index: ObserverImportIndex,
  watch?: WatchCollector,
): readonly string[] {
  if (specifiers.length === 0) return [];
  const baseDir = dirnamePosix(filePath);
  const targets = new Set<string>();

  for (const spec of specifiers) {
    if (spec.startsWith('.')) {
      const rel = normalizePosixJoin(baseDir, spec);
      const hit = resolveTsCandidate(rel, index.allPathSet, watch?.paths);
      if (hit && hit !== filePath) targets.add(hit);
      continue;
    }

    // 1. Direct workspace package hit (`@syzygy/orrery-core`), evaluating candidates in priority order
    // so adding a higher-priority entry (e.g. `src/index.ts` shadowing `index.ts`) triggers invalidation (`Codex E1`, `Claude`).
    const wsCandidates = index.tsWorkspaceCandidatesByName?.get(spec);
    if (wsCandidates) {
      let hit: string | null = null;
      for (const cand of wsCandidates) {
        hit = resolveTsCandidate(cand, index.allPathSet, watch?.paths);
        if (hit) break;
      }
      if (hit && hit !== filePath) {
        targets.add(hit);
        continue;
      }
    } else {
      const directWs = index.tsWorkspaceEntryByName.get(spec);
      if (directWs) {
        watch?.paths.add(directWs);
        if (directWs !== filePath) {
          targets.add(directWs);
          continue;
        }
      }
    }

    // 2. Workspace package subpath (`@syzygy/orrery-core/foo` or `pkg/sub`)
    const slashIdx = spec.startsWith('@') ? spec.indexOf('/', spec.indexOf('/') + 1) : spec.indexOf('/');
    if (slashIdx > 0) {
      const pkgName = spec.slice(0, slashIdx);
      const subPath = spec.slice(slashIdx + 1);
      const wsDir = index.tsWorkspaceDirByName.get(pkgName);
      if (wsDir && subPath) {
        const hit =
          resolveTsCandidate(`${wsDir}/src/${subPath}`, index.allPathSet, watch?.paths) ??
          resolveTsCandidate(`${wsDir}/${subPath}`, index.allPathSet, watch?.paths);
        if (hit && hit !== filePath) {
          targets.add(hit);
          continue;
        }
      }
    }

    // 3. `tsconfig.json` path aliases scoped to an ancestor directory of `filePath`
    for (const alias of index.tsPathAliases) {
      if (alias.scopeDir && !filePath.startsWith(`${alias.scopeDir}/`)) continue;
      if (!alias.hasWildcard) {
        if (spec !== alias.prefix) continue;
      } else {
        if (!spec.startsWith(alias.prefix)) continue;
        if (alias.suffix && !spec.endsWith(alias.suffix)) continue;
        if (spec.length < alias.prefix.length + alias.suffix.length) continue;
      }
      const wildcard = alias.hasWildcard
        ? spec.slice(alias.prefix.length, alias.suffix ? spec.length - alias.suffix.length : undefined)
        : '';
      let matched = false;
      for (const targetPattern of alias.targets) {
        const candidate = alias.hasWildcard && targetPattern.includes('*')
          ? targetPattern.replace('*', wildcard)
          : targetPattern;
        const hit = resolveTsCandidate(candidate, index.allPathSet, watch?.paths);
        if (hit && hit !== filePath) {
          targets.add(hit);
          matched = true;
          break;
        }
      }
      if (matched) break;
    }
  }

  return [...targets].sort(cmp);
}

/** Phase B: resolve TS/JS relative, workspace-package, and `tsconfig` path-alias imports. */
export function resolveTsImports(
  filePath: string,
  specifiers: readonly string[],
  index: ObserverImportIndex,
): readonly string[] {
  return resolveTsImportsInternal(filePath, specifiers, index);
}

function resolvePythonImportsInternal(
  filePath: string,
  specs: readonly PythonImportSpec[],
  index: ObserverImportIndex,
  watch?: WatchCollector,
): readonly string[] {
  if (specs.length === 0) return [];
  const targets = new Set<string>();
  const curDir = dirnamePosix(filePath);

  const tryModule = (modPath: string): string | null => {
    if (!modPath) return null;
    watch?.pyModules.add(modPath);
    const hit = index.pyModuleToPath.get(modPath);
    if (hit && hit !== filePath) return hit;
    return null;
  };

  for (const spec of specs) {
    if (spec.level > 0) {
      // Relative import: level=1 -> curDir, level=2 -> parent of curDir, etc.
      const dirParts = curDir ? curDir.split('/') : [];
      const ascents = spec.level - 1;
      if (ascents > dirParts.length) continue;
      const anchorParts = dirParts.slice(0, dirParts.length - ascents);
      const baseParts = spec.module ? [...anchorParts, ...spec.module.split('.').filter(Boolean)] : anchorParts;

      const tryRelParts = (parts: readonly string[]): string | null => {
        if (parts.length === 0) return null;
        const joined = parts.join('/');
        const direct = `${joined}.py`;
        watch?.paths.add(direct);
        if (index.allPathSet.has(direct) && direct !== filePath) return direct;
        const init = `${joined}/__init__.py`;
        watch?.paths.add(init);
        if (index.allPathSet.has(init) && init !== filePath) return init;
        return null;
      };

      if (spec.names.length > 0) {
        let resolvedAnyMember = false;
        for (const name of spec.names) {
          const memberHit = tryRelParts([...baseParts, name]);
          if (memberHit) {
            targets.add(memberHit);
            resolvedAnyMember = true;
          }
        }
        if (!resolvedAnyMember) {
          const modHit = tryRelParts(baseParts);
          if (modHit) targets.add(modHit);
        }
      } else {
        const modHit = tryRelParts(baseParts);
        if (modHit) targets.add(modHit);
      }
      continue;
    }

    // Absolute import
    if (spec.names.length > 0) {
      let resolvedAnySubmodule = false;
      for (const name of spec.names) {
        const subHit = tryModule(`${spec.module}.${name}`);
        if (subHit) {
          targets.add(subHit);
          resolvedAnySubmodule = true;
        }
      }
      if (!resolvedAnySubmodule) {
        const modHit = tryModule(spec.module);
        if (modHit) targets.add(modHit);
      }
    } else {
      const modHit = tryModule(spec.module);
      if (modHit) targets.add(modHit);
    }
  }

  return [...targets].sort(cmp);
}

/** Phase B: resolve Python absolute & relative imports against the repo module index. */
export function resolvePythonImports(
  filePath: string,
  specs: readonly PythonImportSpec[],
  index: ObserverImportIndex,
): readonly string[] {
  return resolvePythonImportsInternal(filePath, specs, index);
}

function resolveGoImportsInternal(
  filePath: string,
  importPaths: readonly string[],
  index: ObserverImportIndex,
  watch?: WatchCollector,
): readonly string[] {
  if (importPaths.length === 0 || index.goModules.length === 0) return [];
  const targets = new Set<string>();
  const curDir = dirnamePosix(filePath);

  for (const imp of importPaths) {
    for (const mod of index.goModules) {
      if (imp !== mod.modulePath && !imp.startsWith(`${mod.modulePath}/`)) continue;
      const rel = imp === mod.modulePath ? '' : imp.slice(mod.modulePath.length + 1);
      const targetDir = mod.rootDir ? (rel ? `${mod.rootDir}/${rel}` : mod.rootDir) : rel;
      if (targetDir === curDir) break;
      watch?.goDirs.add(targetDir);
      const entry = index.goPackageEntryByDir.get(targetDir);
      if (entry && entry !== filePath) {
        targets.add(entry);
      }
      break;
    }
  }

  return [...targets].sort(cmp);
}

/** Phase B: resolve internal Go module imports against `go.mod` declarations. */
export function resolveGoImports(
  filePath: string,
  importPaths: readonly string[],
  index: ObserverImportIndex,
): readonly string[] {
  return resolveGoImportsInternal(filePath, importPaths, index);
}

/**
 * Single typed import resolver + candidate-path dependency recorder shared by incremental timelapse
 * observation (`Codex E1`, `Claude Blocker + Simpl #1`). Records EVERY candidate path, Python module
 * key, and Go package directory probed in priority order up to and including the winning match, so
 * later additions/deletions that shadow or uncover a match trigger exact re-resolution.
 */
export function resolveFileImportsWithWatchlist(
  filePath: string,
  language: string,
  facts: FileImportFacts,
  index: ObserverImportIndex,
): ResolvedFileImportsWithWatchlist {
  const watch: WatchCollector = {
    paths: new Set<string>(),
    pyModules: new Set<string>(),
    goDirs: new Set<string>(),
  };
  let imports: readonly string[] = [];
  if (language === 'rust' && facts.rustSpecs) {
    imports = resolveRustImportsInternal(filePath, facts.rustSpecs, index, watch);
  } else if ((language === 'typescript' || language === 'javascript') && facts.tsSpecifiers) {
    imports = resolveTsImportsInternal(filePath, facts.tsSpecifiers, index, watch);
  } else if (language === 'python' && facts.pySpecs) {
    imports = resolvePythonImportsInternal(filePath, facts.pySpecs, index, watch);
  } else if (language === 'go' && facts.goImportPaths) {
    imports = resolveGoImportsInternal(filePath, facts.goImportPaths, index, watch);
  }
  return {
    imports,
    watchedPaths: [...watch.paths],
    watchedPyModules: [...watch.pyModules],
    watchedGoDirs: [...watch.goDirs],
  };
}

/**
 * Languages whose static test linkage is actively observed (`VIS-2` honesty:
 * unsupported languages return `'unknown'` / `hasPairedTest: null` rather than fabricating `'none'`).
 */
export function isTestLinkageObservedLanguage(language: string): boolean {
  return language === 'rust' || language === 'typescript' || language === 'javascript' || language === 'python' || language === 'go';
}
