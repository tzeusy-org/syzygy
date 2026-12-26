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
    // Rust char literal ('a', '\'', '"') without misclassifying lifetimes ('static)
    if (ch === "'") {
      if (i + 3 < len && src[i + 1] === '\\' && src[i + 3] === "'") {
        i += 3;
        continue;
      }
      if (i + 2 < len && src[i + 1] !== '\\' && src[i + 1] !== '\n' && src[i + 2] === "'") {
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

const RUST_CFG_TEST_RE = /#\[\s*cfg\s*\(\s*test\s*\)\s*\]/u;

/** Returns true iff Rust source contains an active `#[cfg(test)]` attribute outside comments/strings. */
export function hasRustInlineTests(src: string): boolean {
  if (!src.includes('cfg')) return false;
  return RUST_CFG_TEST_RE.test(stripRustCommentsAndStrings(src));
}

/** Returns 1-indexed line number of the first active `#[cfg(test)]` attribute, or null. */
export function findRustInlineTestLine(src: string): number | null {
  if (!src.includes('cfg')) return null;
  const cleaned = stripRustCommentsAndStrings(src);
  const m = RUST_CFG_TEST_RE.exec(cleaned);
  if (!m) return null;
  let line = 1;
  for (let i = 0; i < m.index; i += 1) {
    if (cleaned[i] === '\n') line += 1;
  }
  return line;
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

/**
 * Phase A: extract TypeScript / JavaScript static & dynamic import/export/require specifiers
 * via a single-pass O(N) lexer that ignores comments, string literals, and template literals so
 * example code inside strings (e.g. `const s = "import x from './fake'"`) NEVER creates fake
 * dependency edges (`Codex E10`).
 */
export function extractTsImportSpecifiers(src: string): readonly string[] {
  const specs = new Set<string>();
  const len = src.length;
  let i = 0;

  while (i < len) {
    const ch = src[i]!;
    // Skip whitespace
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }
    // Skip comments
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
    }
    // Skip string literals
    if (ch === "'" || ch === '"') {
      let j = i + 1;
      let esc = false;
      while (j < len) {
        const c = src[j]!;
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      i = j;
      continue;
    }
    // Skip template literals (including nested ${...} safely via brace depth)
    if (ch === '`') {
      let j = i + 1;
      let esc = false;
      let exprDepth = 0;
      while (j < len) {
        const c = src[j]!;
        if (esc) {
          esc = false;
        } else if (c === '\\') {
          esc = true;
        } else if (exprDepth === 0 && c === '`') {
          j += 1;
          break;
        } else if (exprDepth === 0 && c === '$' && j + 1 < len && src[j + 1] === '{') {
          exprDepth = 1;
          j += 1;
        } else if (exprDepth > 0) {
          if (c === '{') exprDepth += 1;
          else if (c === '}') exprDepth -= 1;
        }
        j += 1;
      }
      i = j;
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
      if (precededByDot) continue;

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
              continue;
            }
          }
        }
        continue;
      }

      if (word === 'import' || word === 'export') {
        const p1 = skipWsAndComments(src, i);
        if (p1 >= len) break;
        // Dynamic import('spec')
        if (word === 'import' && src[p1] === '(') {
          const p2 = skipWsAndComments(src, p1 + 1);
          const lit = readJsStringLiteral(src, p2);
          if (lit) {
            const p3 = skipWsAndComments(src, lit.next);
            if (p3 < len && src[p3] === ')') {
              const trimmed = lit.value.trim();
              if (trimmed) specs.add(trimmed);
              i = p3 + 1;
              continue;
            }
          }
          continue;
        }
        // Bare side-effect import 'spec'
        if (word === 'import' && (src[p1] === "'" || src[p1] === '"')) {
          const lit = readJsStringLiteral(src, p1);
          if (lit) {
            const trimmed = lit.value.trim();
            if (trimmed) specs.add(trimmed);
            i = lit.next;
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
              continue;
            }
          } else if (src[cur] !== '*' && src[cur] !== '{') {
            continue;
          }
        }
        // Scan clause tokens up to `from` (rejecting `;`, `=`, `(`, `)`, string/template literals)
        let braceDepth = 0;
        while (cur < len) {
          cur = skipWsAndComments(src, cur);
          if (cur >= len) break;
          const c = src[cur]!;
          if (c === ';' || c === '=' || c === '(' || c === ')' || c === "'" || c === '"' || c === '`') {
            break;
          }
          if (c === '{') {
            braceDepth += 1;
            cur += 1;
            continue;
          }
          if (c === '}') {
            braceDepth -= 1;
            cur += 1;
            if (braceDepth < 0) break;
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
            if (braceDepth === 0 && tok === 'from') {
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
      }
      continue;
    }
    i += 1;
  }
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
