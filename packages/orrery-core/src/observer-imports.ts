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
  readonly workspacePackages?: readonly WorkspacePackageDecl[];
  readonly tsPathAliases?: readonly TsPathAlias[];
  readonly goModules?: readonly GoModuleDecl[];
}

export interface ObserverImportIndex {
  readonly allPathSet: ReadonlySet<string>;
  readonly crateRootByName: ReadonlyMap<string, string>;
  readonly tsWorkspaceEntryByName: ReadonlyMap<string, string>;
  readonly tsWorkspaceDirByName: ReadonlyMap<string, string>;
  readonly tsPathAliases: readonly TsPathAlias[];
  readonly pyModuleToPath: ReadonlyMap<string, string>;
  readonly goModules: readonly GoModuleDecl[];
  readonly goPackageEntryByDir: ReadonlyMap<string, string>;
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
export function stripCStyleComments(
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

/** Expand Rust `use a::{b, c::{d, e}, self}` trees into flat `::` paths. */
export function expandRustUseTree(prefix: string, body: string): string[] {
  const results: string[] = [];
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
  const parts: string[] = [];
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
 * Strips Rust comments (`//`, `/* ... *\/`) AND string/raw-string literals (`"..."`, `r"..."`, `r#"..."#`,
 * `b"..."`, `br#"..."#`) while preserving newlines so line numbers stay exact and documentary examples
 * never trigger false-positive `use`/`mod`/`#[cfg(test)]` matches (`Codex E10`).
 */
export function stripRustCommentsAndStrings(src: string): string {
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
    // Rust raw string literal: r"...", r#"..."#, br"...", br#"..."#
    if (
      (ch === 'r' || (ch === 'b' && i + 1 < len && src[i + 1] === 'r')) &&
      (i === 0 || !/[A-Za-z0-9_]/u.test(src[i - 1]!))
    ) {
      let j = ch === 'b' ? i + 2 : i + 1;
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

function scanBalancedDelim(src: string, start: number, openCh: string, closeCh: string): number {
  if (src[start] !== openCh) return -1;
  let depth = 0;
  for (let i = start; i < src.length; i += 1) {
    if (src[i] === openCh) depth += 1;
    else if (src[i] === closeCh) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Returns exact 1-indexed bounded `{ startLine, endLine }` ranges of active inline Rust test
 * functions (`#[test]`, `#[tokio::test]`, `#[rstest]`, `#[test_case(...)]`, `#[wasm_bindgen_test]`,
 * `#[quickcheck]`, including inside `#[cfg(test)]` / `#[cfg(all(test, ...))]` modules) outside
 * comments/strings (`Codex E2`, `agy R4-5 / R5 E-3`, `Claude R5 Eng A3`).
 *
 * Empty `#[cfg(test)] mod empty {}`, bare `#[cfg(test)] use ...;`, test-only helpers without
 * a test attribute, and production functions placed after a test block are NEVER included!
 */
export function findRustInlineTestRanges(src: string): readonly RustInlineTestRange[] {
  if (!src.includes('test') && !src.includes('quickcheck')) return [];
  const cleaned = stripRustCommentsAndStrings(src);
  const lineStarts = buildLineOffsetTable(cleaned);
  const ranges: RustInlineTestRange[] = [];
  const len = cleaned.length;

  const scanBlock = (start: number, end: number): void => {
    let i = start;
    while (i < end) {
      i = skipRustWs(cleaned, i);
      if (i >= end) break;
      if (cleaned[i] === '#' && i + 1 < end && cleaned[i + 1] === '[') {
        const firstAttrStart = i;
        let hasDirectTestAttr = false;
        while (i < end && cleaned[i] === '#' && i + 1 < end && cleaned[i + 1] === '[') {
          const closeBracket = scanBalancedDelim(cleaned, i + 1, '[', ']');
          if (closeBracket === -1 || closeBracket >= end) {
            i = end;
            break;
          }
          const attrText = cleaned.slice(i, closeBracket + 1);
          if (RUST_DIRECT_TEST_ATTR_HEAD_RE.test(attrText)) hasDirectTestAttr = true;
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
              const closeP = scanBalancedDelim(cleaned, p, '(', ')');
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
          // Find the function body `{ ... }` or trailing `;` (tracking parens, angles, AND brackets so `[u8; 32]` never breaks early; `agy R5 E-3`)
          let j = i;
          let parenDepth = 0;
          let angleDepth = 0;
          let bracketDepth = 0;
          let bodyOpen = -1;
          while (j < end) {
            const c = cleaned[j]!;
            if (c === '(') parenDepth += 1;
            else if (c === ')' && parenDepth > 0) parenDepth -= 1;
            else if (c === '[') bracketDepth += 1;
            else if (c === ']' && bracketDepth > 0) bracketDepth -= 1;
            else if (c === '<' && parenDepth === 0 && bracketDepth === 0) angleDepth += 1;
            else if (c === '>' && parenDepth === 0 && bracketDepth === 0 && angleDepth > 0) angleDepth -= 1;
            else if (c === ';' && parenDepth === 0 && bracketDepth === 0) break;
            else if (c === '{' && parenDepth === 0 && bracketDepth === 0) {
              bodyOpen = j;
              break;
            }
            j += 1;
          }
          if (bodyOpen !== -1) {
            const bodyClose = scanBalancedDelim(cleaned, bodyOpen, '{', '}');
            const itemEnd = bodyClose !== -1 && bodyClose < end ? bodyClose : end - 1;
            if (hasDirectTestAttr) {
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
          // Find `mod foo { ... }` vs `mod foo;`
          let j = i;
          while (j < end && cleaned[j] !== '{' && cleaned[j] !== ';') j += 1;
          if (j < end && cleaned[j] === '{') {
            const modClose = scanBalancedDelim(cleaned, j, '{', '}');
            const modEnd = modClose !== -1 && modClose < end ? modClose : end - 1;
            // Recurse into inline `mod` bodies (whether #[cfg(test)] or nested sub-mod) to emit exact #[test] fn ranges!
            scanBlock(j + 1, modEnd);
            i = modEnd + 1;
          } else {
            i = j + 1;
          }
          continue;
        }

        continue;
      }

      // Recurse into unattributed inline `mod name { ... }` blocks too so `#[test]` inside ordinary modules is found.
      if (
        cleaned.startsWith('mod', i) &&
        (i === start || !/[A-Za-z0-9_]/u.test(cleaned[i - 1]!)) &&
        (i + 3 >= end || !/[A-Za-z0-9_]/u.test(cleaned[i + 3]!))
      ) {
        let j = i + 3;
        while (j < end && cleaned[j] !== '{' && cleaned[j] !== ';') j += 1;
        if (j < end && cleaned[j] === '{') {
          const modClose = scanBalancedDelim(cleaned, j, '{', '}');
          const modEnd = modClose !== -1 && modClose < end ? modClose : end - 1;
          scanBlock(j + 1, modEnd);
          i = modEnd + 1;
          continue;
        }
      }

      i += 1;
    }
  };

  scanBlock(0, len);
  return ranges;
}

/**
 * Returns true iff Rust source contains at least one active inline test function (`#[test]`,
 * `#[tokio::test]`, `#[rstest]`, `#[test_case::test_case(...)]`, etc.) outside comments/strings
 * (`Codex E2`, `Codex E9`, `agy R4-5`).
 */
export function hasRustInlineTests(src: string): boolean {
  return findRustInlineTestRanges(src).length > 0;
}

/** Returns 1-indexed line number of the first active inline Rust test item, or null. */
export function findRustInlineTestLine(src: string): number | null {
  return findRustInlineTestRanges(src)[0]?.startLine ?? null;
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

function readJsStringLiteral(src: string, start: number): { value: string; next: number } | null {
  const quote = src[start];
  if (quote !== "'" && quote !== '"') return null;
  let i = start + 1;
  let esc = false;
  while (i < src.length) {
    const ch = src[i]!;
    if (esc) {
      esc = false;
    } else if (ch === '\\') {
      esc = true;
    } else if (ch === '\n' || ch === '\r') {
      return null;
    } else if (ch === quote) {
      return { value: src.slice(start + 1, i), next: i + 1 };
    }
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

function skipJsRegexLiteral(src: string, start: number): number | null {
  const len = src.length;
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

function isJsxTagIdentStart(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code === 36;
}

function isJsxTagNameChar(code: number): boolean {
  return (
    isJsxTagIdentStart(code) ||
    (code >= 48 && code <= 57) ||
    code === 45 || // '-'
    code === 46 || // '.'
    code === 58    // ':'
  );
}

/**
 * Phase A: extract TypeScript / JavaScript static & dynamic import/export/require specifiers
 * via a single-pass O(N) lexer that ignores comments, string literals, regex literals (including
 * after control-statement `if (...) /.../`), JSX text (apostrophes, backticks, prose `import` text),
 * and template text while still scanning executable `${...}` / JSX `{...}` expressions and
 * two-argument dynamic `import('./mod', { with: ... })` (`agy R3-4`, `Claude R4 A1`, `Codex E5`).
 */
export function extractTsImportSpecifiers(src: string): readonly string[] {
  const specs = new Set<string>();
  const len = src.length;
  // Memoize failed `<` offsets so nested unclosed tags like `x = <a><a>...` stay strictly O(N) (`Claude R5 B2` DoS fix)!
  const failedJsxStarts = new Set<number>();

  const scanJsxElement = (startIdx: number, depth: number): number | null => {
    if (depth > 32 || startIdx >= len || src[startIdx] !== '<' || failedJsxStarts.has(startIdx)) return null;
    const fail = (): null => {
      failedJsxStarts.add(startIdx);
      return null;
    };
    let j = startIdx + 1;
    let tagName = '';
    if (j < len && src[j] === '>') {
      // Fragment `<>...</>`
      j += 1;
      if (src.indexOf('</>', j) === -1) return fail();
    } else {
      if (j >= len || !isJsxTagIdentStart(src.charCodeAt(j))) return fail();
      const nameStart = j;
      while (j < len && isJsxTagNameChar(src.charCodeAt(j))) j += 1;
      tagName = src.slice(nameStart, j);
      // Optional TSX generic type argument list immediately after component name: `<List<Item> ...>` (`agy R5 E-3`)
      if (j < len && src[j] === '<') {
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
        else return fail();
      }
      // Scan opening tag attributes until `>` or `/>`; reject TS generic syntax (`,`, `:`, `;`, `extends` without `=`).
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
          j = scanRange(j + 1, true);
          continue;
        }
        if (c === '"' || c === "'") {
          const lit = readJsStringLiteral(src, j);
          if (!lit) return fail();
          j = lit.next;
          continue;
        }
        if (isJsxTagIdentStart(src.charCodeAt(j))) {
          const attrStart = j;
          while (j < len && isJsxTagNameChar(src.charCodeAt(j))) j += 1;
          const attrWord = src.slice(attrStart, j);
          const afterAttr = skipWsAndComments(src, j);
          if (attrWord === 'extends' && (afterAttr >= len || src[afterAttr] !== '=')) return fail();
          if (afterAttr < len && src[afterAttr] === '=') {
            const valPos = skipWsAndComments(src, afterAttr + 1);
            if (valPos >= len) return fail();
            if (src[valPos] === '"' || src[valPos] === "'") {
              const lit = readJsStringLiteral(src, valPos);
              if (!lit) return fail();
              j = lit.next;
            } else if (src[valPos] === '{') {
              j = scanRange(valPos + 1, true);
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
      // Fast O(1) guard: if no matching closing tag exists later in the file, this was a TS type cast `<Type>expr`.
      if (src.indexOf(`</${tagName}`, j) === -1) return fail();
    }

    // Scan JSX children: ignore raw JSX text (apostrophes, backticks, prose words), recurse on `{...}` and nested `<...>`.
    const closePrefix = `</${tagName}`;
    while (j < len) {
      const c = src[j]!;
      if (c === '{') {
        j = scanRange(j + 1, true);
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

  const scanRange = (startIdx: number, stopOnCloseBrace: boolean): number => {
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
          const regexEnd = skipJsRegexLiteral(src, i);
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
        const jsxEnd = scanJsxElement(i, 0);
        if (jsxEnd !== null) {
          i = jsxEnd;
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
      // Scan template literals: ignore template text, recursively lex `${...}` expressions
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
            j = scanRange(j + 2, true);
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
            const lit = readJsStringLiteral(src, p2);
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
          // Dynamic import('spec') or import('spec', { with: { type: 'json' } })
          if (word === 'import' && src[p1] === '(') {
            const p2 = skipWsAndComments(src, p1 + 1);
            const lit = readJsStringLiteral(src, p2);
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
          // Scan clause tokens up to `from` (rejecting `;`, `=`, `(`, `)`, string/template literals)
          let clauseBraceDepth = 0;
          while (cur < len) {
            cur = skipWsAndComments(src, cur);
            if (cur >= len) break;
            const c = src[cur]!;
            if (c === ';' || c === '=' || c === '(' || c === ')' || c === "'" || c === '"' || c === '`') {
              break;
            }
            if (c === '{') {
              clauseBraceDepth += 1;
              cur += 1;
              continue;
            }
            if (c === '}') {
              clauseBraceDepth -= 1;
              cur += 1;
              if (clauseBraceDepth < 0) break;
              continue;
            }
            if (c === '*' || c === ',') {
              cur += 1;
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
                }
                break;
              }
              continue;
            }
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

  scanRange(0, false);
  return [...specs];
}

/**
 * Phase A: extract Python `import ...` and `from ... import (...)` statements (including multi-line).
 * Ignores `#` comments safely while remaining fast and linear-time.
 */
export function extractPythonImportSpecs(src: string): readonly PythonImportSpec[] {
  const results: PythonImportSpec[] = [];
  const lines = src.split(/\r?\n/u);
  let i = 0;
  let inTriple: '"' | "'" | null = null;

  while (i < lines.length) {
    let rawLine = lines[i] ?? '';
    i += 1;

    // Fast skip over triple-quoted docstrings so doc examples aren't parsed as imports.
    if (inTriple !== null) {
      const marker = inTriple === '"' ? '"""' : "'''";
      if (rawLine.includes(marker)) {
        const count = rawLine.split(marker).length - 1;
        if (count % 2 === 1) inTriple = null;
      }
      continue;
    }
    const trimmedStart = rawLine.trimStart();
    if (trimmedStart.startsWith('"""') || trimmedStart.startsWith("'''")) {
      const q = trimmedStart[0] as '"' | "'";
      const marker = q === '"' ? '"""' : "'''";
      const count = trimmedStart.split(marker).length - 1;
      if (count % 2 === 1) inTriple = q;
      continue;
    }

    // Strip inline `#` comment outside quotes (fast path when no `#`).
    const hashIdx = rawLine.indexOf('#');
    if (hashIdx >= 0) {
      rawLine = rawLine.slice(0, hashIdx);
    }
    let line = rawLine.trim();
    if (!line) continue;

    // Join explicit Python backslash line continuations (`from pkg import \\\n a, b`).
    while (line.endsWith('\\') && i < lines.length) {
      let cont = lines[i] ?? '';
      i += 1;
      const ch = cont.indexOf('#');
      if (ch >= 0) cont = cont.slice(0, ch);
      line = `${line.slice(0, -1).trimEnd()} ${cont.trim()}`.trim();
    }

    // Handle `from <dots><module> import <names>` (including multi-line parenthesized imports).
    const fromMatch = /^from\s+(\.*)([A-Za-z0-9_.]*)\s+import\s+(.+)$/u.exec(line);
    if (fromMatch) {
      const level = fromMatch[1]!.length;
      const mod = fromMatch[2] ?? '';
      let rest = fromMatch[3]!.trim();
      if (rest.startsWith('(') && !rest.includes(')')) {
        const buf = [rest];
        while (i < lines.length) {
          let cont = lines[i] ?? '';
          i += 1;
          const ch = cont.indexOf('#');
          if (ch >= 0) cont = cont.slice(0, ch);
          buf.push(cont.trim());
          if (cont.includes(')')) break;
        }
        rest = buf.join(' ');
      }
      const cleanedRest = rest.replace(/[()]/gu, ' ').trim();
      const names: string[] = [];
      for (const part of cleanedRest.split(',')) {
        const seg = part.trim().replace(/\s+as\s+[A-Za-z0-9_]+$/u, '').trim();
        if (seg && seg !== '*' && /^[A-Za-z_][A-Za-z0-9_]*$/u.test(seg)) {
          names.push(seg);
        }
      }
      if (level > 0 || mod.length > 0) {
        results.push({ level, module: mod, names });
      }
      continue;
    }

    // Handle `import a.b, c.d as e`
    const impMatch = /^import\s+(.+)$/u.exec(line);
    if (impMatch) {
      for (const part of impMatch[1]!.split(',')) {
        const mod = part.trim().replace(/\s+as\s+[A-Za-z0-9_]+$/u, '').trim();
        if (mod && /^[A-Za-z_][A-Za-z0-9_.]*$/u.test(mod)) {
          results.push({ level: 0, module: mod, names: [] });
        }
      }
    }
  }
  return results;
}

/** Phase A: extract Go import paths from single-line and parenthesized `import (...)` blocks. */
export function extractGoImportPaths(src: string): readonly string[] {
  const cleaned = stripCStyleComments(src, { singleQuotes: false, backticks: true, rawBackticks: true });
  const paths = new Set<string>();
  for (const block of cleaned.matchAll(/\bimport\s*\(([\s\S]*?)\)/gu)) {
    for (const m of (block[1] ?? '').matchAll(/"([^"\n]+)"/gu)) {
      if (m[1]) paths.add(m[1].trim());
    }
  }
  for (const single of cleaned.matchAll(/\bimport\s+(?:[A-Za-z0-9_.]+\s+)?"([^"\n]+)"/gu)) {
    if (single[1]) paths.add(single[1].trim());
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

function resolveTsCandidate(baseNoExtOrPath: string, allPathSet: ReadonlySet<string>): string | null {
  if (allPathSet.has(baseNoExtOrPath)) return baseNoExtOrPath;
  const stripped = baseNoExtOrPath.replace(/\.(?:js|mjs|cjs|ts|tsx|jsx)$/u, '');
  for (const ext of TS_EXTENSIONS) {
    const direct = `${stripped}${ext}`;
    if (allPathSet.has(direct)) return direct;
  }
  for (const ext of TS_EXTENSIONS) {
    const idx = `${stripped}/index${ext}`;
    if (allPathSet.has(idx)) return idx;
  }
  return null;
}

const PY_SOURCE_ROOT_RE = /^(?:src|lib|app|backend|scripts|roster\/[^/]+)\/(.+)$/u;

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
      const registerPy = (rel: string) => {
        const noExt = rel.slice(0, -3);
        const mod = noExt.endsWith('/__init__')
          ? noExt.slice(0, -'/__init__'.length).replaceAll('/', '.')
          : noExt.replaceAll('/', '.');
        if (mod && !pyModuleToPath.has(mod)) {
          pyModuleToPath.set(mod, p);
        }
      };
      // Register stripped source-root form first (e.g. `src/butlers/daemon.py` -> `butlers.daemon`),
      // then also full repo-relative dotted path (`src.butlers.daemon`).
      const rootMatch = PY_SOURCE_ROOT_RE.exec(p);
      if (rootMatch?.[1]) registerPy(rootMatch[1]);
      registerPy(p);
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

  // Resolve workspace package entry points (`@scope/pkg` -> `packages/pkg/src/index.ts`).
  const tsWorkspaceEntryByName = new Map<string, string>();
  const tsWorkspaceDirByName = new Map<string, string>();
  for (const pkg of manifests.workspacePackages ?? []) {
    if (!pkg.dir) continue;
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
    tsWorkspaceEntryByName,
    tsWorkspaceDirByName,
    tsPathAliases,
    pyModuleToPath,
    goModules,
    goPackageEntryByDir,
  };
}

/** Phase B: resolve Rust `mod` + `use` specs against the tree index (supports both `src/` and `tests/` files). */
export function resolveRustImports(
  filePath: string,
  specs: RustImportSpecs,
  index: ObserverImportIndex,
): readonly string[] {
  const loc = parseRustSourceLocation(filePath);
  const relInsideSrc = loc?.relInsideSrc ?? null;
  const crateSrcDir = loc?.srcDir ?? null;
  const curDir = dirnamePosix(filePath);
  const targets = new Set<string>();

  const resolveModInDir = (baseDir: string, modName: string): string | null => {
    const direct = `${baseDir}/${modName}.rs`;
    if (index.allPathSet.has(direct)) return direct;
    const nested = `${baseDir}/${modName}/mod.rs`;
    if (index.allPathSet.has(nested)) return nested;
    return null;
  };

  for (const modName of specs.mods) {
    const hit = resolveModInDir(curDir, modName);
    if (hit && hit !== filePath) targets.add(hit);
    if (relInsideSrc && crateSrcDir) {
      const stem = relInsideSrc.replace(/\.rs$/u, '');
      if (stem !== 'lib' && stem !== 'main' && !stem.endsWith('/mod')) {
        const subHit = resolveModInDir(`${crateSrcDir}/${stem}`, modName);
        if (subHit && subHit !== filePath) targets.add(subHit);
      }
    }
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
      const hit =
        resolveModInDir(parentDir, segs[1]!) ||
        resolveModInDir(curDir, segs[1]!) ||
        (index.allPathSet.has(`${parentDir}/lib.rs`) ? `${parentDir}/lib.rs` : null);
      if (hit && hit !== filePath) targets.add(hit);
    } else if (index.crateRootByName.has(segs[0]!)) {
      const targetCrateDir = index.crateRootByName.get(segs[0]!)!;
      let hit = segs.length >= 2 ? resolveModInDir(targetCrateDir, segs[1]!) : null;
      if (hit === null && index.allPathSet.has(`${targetCrateDir}/lib.rs`)) {
        hit = `${targetCrateDir}/lib.rs`;
      }
      if (hit && hit !== filePath) targets.add(hit);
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
  if (specifiers.length === 0) return [];
  const baseDir = dirnamePosix(filePath);
  const targets = new Set<string>();

  for (const spec of specifiers) {
    if (spec.startsWith('.')) {
      const rel = normalizePosixJoin(baseDir, spec);
      const hit = resolveTsCandidate(rel, index.allPathSet);
      if (hit && hit !== filePath) targets.add(hit);
      continue;
    }

    // 1. Direct workspace package hit (`@syzygy/orrery-core`)
    const directWs = index.tsWorkspaceEntryByName.get(spec);
    if (directWs && directWs !== filePath) {
      targets.add(directWs);
      continue;
    }

    // 2. Workspace package subpath (`@syzygy/orrery-core/foo` or `pkg/sub`)
    const slashIdx = spec.startsWith('@') ? spec.indexOf('/', spec.indexOf('/') + 1) : spec.indexOf('/');
    if (slashIdx > 0) {
      const pkgName = spec.slice(0, slashIdx);
      const subPath = spec.slice(slashIdx + 1);
      const wsDir = index.tsWorkspaceDirByName.get(pkgName);
      if (wsDir && subPath) {
        const hit =
          resolveTsCandidate(`${wsDir}/src/${subPath}`, index.allPathSet) ??
          resolveTsCandidate(`${wsDir}/${subPath}`, index.allPathSet);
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
        const hit = resolveTsCandidate(candidate, index.allPathSet);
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

/** Phase B: resolve Python absolute & relative imports against the repo module index. */
export function resolvePythonImports(
  filePath: string,
  specs: readonly PythonImportSpec[],
  index: ObserverImportIndex,
): readonly string[] {
  if (specs.length === 0) return [];
  const targets = new Set<string>();
  const curDir = dirnamePosix(filePath);

  const tryModule = (modPath: string): string | null => {
    if (!modPath) return null;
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
        if (index.allPathSet.has(direct) && direct !== filePath) return direct;
        const init = `${joined}/__init__.py`;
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

/** Phase B: resolve internal Go module imports against `go.mod` declarations. */
export function resolveGoImports(
  filePath: string,
  importPaths: readonly string[],
  index: ObserverImportIndex,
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
      const entry = index.goPackageEntryByDir.get(targetDir);
      if (entry && entry !== filePath) {
        targets.add(entry);
      }
      break;
    }
  }

  return [...targets].sort(cmp);
}

/**
 * Languages whose static test linkage is actively observed (`VIS-2` honesty:
 * unsupported languages return `'unknown'` / `hasPairedTest: null` rather than fabricating `'none'`).
 */
export function isTestLinkageObservedLanguage(language: string): boolean {
  return language === 'rust' || language === 'typescript' || language === 'javascript' || language === 'python' || language === 'go';
}
