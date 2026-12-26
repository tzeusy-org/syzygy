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
  options: { readonly singleQuotes?: boolean; readonly backticks?: boolean } = {},
): string {
  if (src.indexOf('//') === -1 && src.indexOf('/*') === -1) return src;
  const allowSingle = options.singleQuotes ?? false;
  const allowBacktick = options.backticks ?? false;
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
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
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

/** Phase A: extract Rust `mod` declarations, `use` trees, and crate-qualified test refs. */
export function extractRustImportSpecs(src: string): RustImportSpecs {
  const cleaned = stripCStyleComments(src, { singleQuotes: false, backticks: false });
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

/**
 * Phase A: extract TypeScript / JavaScript static & dynamic import/export/require specifiers
 * (single-line AND multi-line `import { ... } from '...'`, relative `./`/`../`, workspace `@scope/pkg`,
 * and `tsconfig` aliases like `@/...`).
 * Uses strict non-backtracking grammar splits so multi-megabyte generated files (`export interface ...`)
 * reject non-import exports in O(1).
 */
export function extractTsImportSpecifiers(src: string): readonly string[] {
  const cleaned = stripCStyleComments(src, { singleQuotes: true, backticks: true });
  const specs = new Set<string>();
  // Re-exports: `export [type] (* [as ns] | { ... }) from 'spec'` — never backtracks on `export interface/const/function`
  for (const m of cleaned.matchAll(
    /\bexport(?:\s+type\b)?\s*(?:\*(?:\s+as\s+[\w$]+)?|\{[^};=()]*\})\s*from\s*['"]([^'"\n]+)['"]/gu,
  )) {
    const spec = m[1]?.trim();
    if (spec) specs.add(spec);
  }
  // Static imports: `import [type] (default [, (* as ns | { ... })] | * as ns | { ... }) from 'spec'`
  for (const m of cleaned.matchAll(
    /\bimport(?:\s+type\b)?(?:\s+[\w$]+(?:\s*,\s*(?:\*\s+as\s+[\w$]+|\{[^};=()]*\}))?|\s*\*\s+as\s+[\w$]+|\s*\{[^};=()]*\})\s*from\s*['"]([^'"\n]+)['"]/gu,
  )) {
    const spec = m[1]?.trim();
    if (spec) specs.add(spec);
  }
  // Bare side-effect `import 'spec'`
  for (const m of cleaned.matchAll(/\bimport\s*['"]([^'"\n]+)['"]/gu)) {
    const spec = m[1]?.trim();
    if (spec) specs.add(spec);
  }
  // `require('spec')` and dynamic `import('spec')`
  for (const m of cleaned.matchAll(/\b(?:require|import)\s*\(\s*['"]([^'"\n]+)['"]\s*\)/gu)) {
    const spec = m[1]?.trim();
    if (spec) specs.add(spec);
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
  const cleaned = stripCStyleComments(src, { singleQuotes: false, backticks: true });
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

/** Parse `name` and optional `main`/`exports` entry from a workspace `package.json`. */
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

/** Phase B: resolve Rust `mod` + `use` specs against the tree index. */
export function resolveRustImports(
  filePath: string,
  specs: RustImportSpecs,
  index: ObserverImportIndex,
): readonly string[] {
  const loc = parseRustSourceLocation(filePath);
  if (!loc) return [];
  const { relInsideSrc, srcDir: crateSrcDir } = loc;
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
    const stem = relInsideSrc.replace(/\.rs$/u, '');
    if (stem !== 'lib' && stem !== 'main' && !stem.endsWith('/mod')) {
      const subHit = resolveModInDir(`${crateSrcDir}/${stem}`, modName);
      if (subHit && subHit !== filePath) targets.add(subHit);
    }
  }

  for (const item of specs.uses) {
    const segs = item.split('::').filter(Boolean);
    if (segs.length === 0) continue;
    if (segs[0] === 'crate' && segs.length >= 2) {
      const hit =
        resolveModInDir(crateSrcDir, segs[1]!) ||
        (segs.length >= 3 ? resolveModInDir(`${crateSrcDir}/${segs[1]!}`, segs[2]!) : null);
      if (hit && hit !== filePath) targets.add(hit);
    } else if (segs[0] === 'super' && segs.length >= 2) {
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
