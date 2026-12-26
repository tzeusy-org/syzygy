/**
 * Pure, isomorphic, repo-agnostic file-role classification for zero-exec Git observers
 * (`SEC-3`, `VIS-1`, `RFC9-42`, `RFC9-43`, `syzygy-ebpy.1`).
 *
 * Shared between snapshot (`apps/orrery-study/observe.mjs`) and timelapse
 * (`apps/orrery-study/observe-timelapse.mjs`) observers so non-`ontological`
 * repositories (Rust `crates/`/`app/`, Python `src/`/`roster/`/`tests/`, TS/JS
 * monorepos, Go, etc.) never silently drop code files.
 */

export type ObservedFileRole = 'spec' | 'ontology' | 'code' | 'test' | 'doc';

export interface ObservedVaultMeta {
  readonly id: string;
  readonly path: string;
  readonly category: string;
  readonly language: string;
  readonly crateOrGroup: string;
}

const CODE_EXTENSION_RE =
  /\.(?:rs|py|ts|tsx|js|jsx|mjs|cjs|go|sh|bash|zsh|c|cc|cpp|cxx|h|hpp|java|kt|kts|rb|php|cs|swift|scala|zig|ex|exs|lua|sql)$/iu;

const TEST_DIR_SEGMENT_RE = /(?:^|\/)(?:tests?|__tests__|benches|benchmarks|e2e)\//iu;

const TEST_FILENAME_RE =
  /(?:^|\/)(?:test_[^/]+\.py|conftest\.py|[^/]+_test\.(?:go|py|rs|ts|tsx|js|jsx)|[^/]+\.(?:test|spec|bench)\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|rb))$/iu;

const BENCH_EXAMPLE_RE = /(?:^|\/)examples\/[^/]*_bench(?:\.[a-z0-9]+|\/.+)$/iu;

const IGNORED_DIRECTORY_SEGMENTS = new Set([
  'node_modules',
  'target',
  'dist',
  'build',
  '__pycache__',
  'venv',
]);

function normalizePath(rawPath: string): string {
  return rawPath.replace(/\\/gu, '/').replace(/^\/+/u, '').trim();
}

/**
 * Returns true when `path` belongs to hidden harness/VCS/editor dot-directories
 * or build/dependency output trees that are never repository source files.
 */
export function isIgnoredObserverPath(rawPath: string): boolean {
  const path = normalizePath(rawPath);
  if (!path) return true;
  const segments = path.split('/');
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    if (!seg || seg === '.' || seg === '..') return true;
    // Any hidden dot-directory (e.g. .claude/, .codex/, .beads/, .github/, .git/, .venv/)
    if (i < segments.length - 1 && seg.startsWith('.')) return true;
    // Root-level hidden dotfiles (e.g. .gitignore, .cargo)
    if (i === segments.length - 1 && seg.startsWith('.')) return true;
    if (i < segments.length - 1 && IGNORED_DIRECTORY_SEGMENTS.has(seg)) return true;
  }
  return false;
}

/**
 * Collapses bulk vendored registries, conformance suites, archived experiments,
 * and corpus datasets into honest Vault Parcels (`RFC9-42`, `RFC9-43`).
 */
export function vaultGroupForObservedPath(rawPath: string): ObservedVaultMeta | null {
  const path = normalizePath(rawPath);
  if (!path || isIgnoredObserverPath(path)) return null;
  if (path.startsWith('core/registry/')) {
    return {
      id: 'vault:cargo-registry',
      path: 'core/registry',
      category: 'Vendored Cargo registry crates & index',
      language: 'text',
      crateOrGroup: 'core/registry',
    };
  }
  if (path.startsWith('core/mapper/conformance/')) {
    return {
      id: 'vault:w3c-turtle-conformance',
      path: 'core/mapper/conformance',
      category: 'W3C Turtle / N-Triples conformance fixtures',
      language: 'turtle',
      crateOrGroup: 'core/mapper',
    };
  }
  if (path.startsWith('about/legends-and-lore/archive/')) {
    return {
      id: 'vault:archived-experiments',
      path: 'about/legends-and-lore/archive',
      category: 'Archived prototypes & historical notes',
      language: 'markdown',
      crateOrGroup: 'about/archive',
    };
  }
  if (path.startsWith('core/valuefunctions/') && (path.endsWith('.txt') || path.endsWith('.jsonl'))) {
    return {
      id: 'vault:unicode-tables',
      path: 'core/valuefunctions/data',
      category: 'Unicode 17.0 tables & normalization datasets',
      language: 'text',
      crateOrGroup: 'core/valuefunctions',
    };
  }
  const vendorMatch = /^((?:[^/]+\/)*?(?:vendor|third_party))\//iu.exec(path);
  if (vendorMatch?.[1]) {
    const dir = vendorMatch[1];
    return {
      id: `vault:vendored:${dir}`,
      path: dir,
      category: 'Vendored third-party libraries',
      language: 'text',
      crateOrGroup: dir,
    };
  }
  const testdataMatch = /^((?:[^/]+\/)*?(?:testdata|__snapshots__))\//iu.exec(path);
  if (testdataMatch?.[1]) {
    const dir = testdataMatch[1];
    return {
      id: `vault:fixtures:${dir}`,
      path: dir,
      category: 'Testdata & snapshot fixtures',
      language: 'text',
      crateOrGroup: dir,
    };
  }
  const fixtureDataMatch = /^((?:[^/]+\/)*?fixtures)\//iu.exec(path);
  if (fixtureDataMatch?.[1] && !CODE_EXTENSION_RE.test(path)) {
    const dir = fixtureDataMatch[1];
    return {
      id: `vault:fixtures:${dir}`,
      path: dir,
      category: 'Testdata & fixture corpora',
      language: 'text',
      crateOrGroup: dir,
    };
  }
  if (path.endsWith('.jsonl') || (path.endsWith('.txt') && path.includes('data/'))) {
    const dir = path.split('/').slice(0, 2).join('/');
    return {
      id: `vault:corpus:${dir}`,
      path: dir,
      category: 'Data & benchmark corpus files',
      language: 'json',
      crateOrGroup: dir,
    };
  }
  return null;
}

/**
 * Deterministic, repo-agnostic role classifier used by both snapshot and timelapse observers.
 * Returns `null` for ignored harness directories, vaults, configs/lockfiles, binaries,
 * and `openspec/changes/**` proposals; never silently drops standard code/test/spec/doc files.
 */
export function classifyObservedFileRole(rawPath: string): ObservedFileRole | null {
  const path = normalizePath(rawPath);
  if (isIgnoredObserverPath(path)) return null;
  if (vaultGroupForObservedPath(path) !== null) return null;

  if (/^openspec\/specs\/[^/]+\/spec\.md$/u.test(path)) return 'spec';
  if (path.startsWith('openspec/')) return null;

  if (/\.(?:ttl|nt|owl|rdf)$/iu.test(path)) return 'ontology';

  const isCodeExt = CODE_EXTENSION_RE.test(path);
  if (isCodeExt) {
    if (TEST_DIR_SEGMENT_RE.test(path) || TEST_FILENAME_RE.test(path) || BENCH_EXAMPLE_RE.test(path)) {
      return 'test';
    }
    return 'code';
  }

  // Extensionless executable scripts under tools/, scripts/, or bin/ (e.g. tools/check-spec)
  if (/^(?:tools|scripts|bin)\/[^/]+$/u.test(path)) {
    const base = path.split('/').pop() ?? '';
    if (!base.includes('.')) return 'code';
  }

  // Documentation files (READMEs, docs/, about/, top-level markdown docs)
  if (/\.(?:md|mdx|rst|adoc)$/iu.test(path)) {
    if (
      /^[^/]+\.(?:md|mdx|rst|adoc)$/iu.test(path) ||
      /(?:^|\/)README\.(?:md|mdx|rst|adoc)$/iu.test(path) ||
      path.startsWith('docs/') ||
      path.startsWith('about/')
    ) {
      return 'doc';
    }
  }

  return null;
}

/** Deterministic language label for an observed repository path. */
export function languageForObservedPath(rawPath: string): string {
  const path = normalizePath(rawPath).toLowerCase();
  if (path.endsWith('.rs')) return 'rust';
  if (path.endsWith('.ts') || path.endsWith('.tsx')) return 'typescript';
  if (path.endsWith('.js') || path.endsWith('.jsx') || path.endsWith('.mjs') || path.endsWith('.cjs')) {
    return 'javascript';
  }
  if (path.endsWith('.py')) return 'python';
  if (path.endsWith('.go')) return 'go';
  if (path.endsWith('.sh') || path.endsWith('.bash') || path.endsWith('.zsh') || /^(?:tools|scripts|bin)\/[^/.]+$/u.test(path)) {
    return 'shell';
  }
  if (path.endsWith('.c') || path.endsWith('.h')) return 'c';
  if (path.endsWith('.cc') || path.endsWith('.cpp') || path.endsWith('.cxx') || path.endsWith('.hpp')) return 'cpp';
  if (path.endsWith('.java')) return 'java';
  if (path.endsWith('.kt') || path.endsWith('.kts')) return 'kotlin';
  if (path.endsWith('.rb')) return 'ruby';
  if (path.endsWith('.php')) return 'php';
  if (path.endsWith('.cs')) return 'csharp';
  if (path.endsWith('.swift')) return 'swift';
  if (path.endsWith('.scala')) return 'scala';
  if (path.endsWith('.zig')) return 'zig';
  if (path.endsWith('.ex') || path.endsWith('.exs')) return 'elixir';
  if (path.endsWith('.lua')) return 'lua';
  if (path.endsWith('.sql')) return 'sql';
  if (path.endsWith('.md') || path.endsWith('.mdx') || path.endsWith('.rst') || path.endsWith('.adoc')) return 'markdown';
  if (path.endsWith('.ttl') || path.endsWith('.nt') || path.endsWith('.owl') || path.endsWith('.rdf')) return 'turtle';
  if (path.endsWith('.toml')) return 'toml';
  if (path.endsWith('.json') || path.endsWith('.jsonl')) return 'json';
  return 'text';
}

/**
 * Derives a stable, repo-agnostic module/crate/package group label for any layout
 * (`core/<x>`, `crates/<x>`, `packages/<x>`, `apps/<x>`, `app/<x>`, `services/<x>`,
 * `roster/<x>`, `src/<pkg>`, `openspec/specs`, `ontology/notes`, or top-level dir).
 */
export function deriveObservedCrateOrGroup(rawPath: string): string {
  const path = normalizePath(rawPath);
  const twoSeg = /^(core|crates|packages|apps|app|services|roster|alembic|examples)\/([^/]+)\//u.exec(path);
  if (twoSeg) return `${twoSeg[1]}/${twoSeg[2]}`;
  const srcPkg = /^src\/([^/]+)\//u.exec(path);
  if (srcPkg) return `src/${srcPkg[1]}`;
  if (path.startsWith('openspec/')) return 'openspec/specs';
  if (path.startsWith('ontology/notes/')) return 'ontology/notes';
  if (path.startsWith('ontology/')) return 'ontology';
  if (path.includes('/')) return path.split('/')[0]!;
  return '(root)';
}

/**
 * Extracts Rust package/crate root metadata from any standard Cargo layout
 * (`core/<x>/src/...`, `crates/<x>/src/...`, `app/<x>/src/...`, or root `src/...`).
 */
export function parseRustSourceLocation(rawPath: string): {
  readonly crateDir: string;
  readonly crateKey: string;
  readonly srcDir: string;
  readonly relInsideSrc: string;
} | null {
  const path = normalizePath(rawPath);
  const nested = /^(.+)\/src\/(.+\.rs)$/u.exec(path);
  if (nested) {
    const crateDir = nested[1]!;
    const crateKey = crateDir.split('/').pop() ?? crateDir;
    return { crateDir, crateKey, srcDir: `${crateDir}/src`, relInsideSrc: nested[2]! };
  }
  const rootSrc = /^src\/(.+\.rs)$/u.exec(path);
  if (rootSrc) {
    return { crateDir: '', crateKey: '(root)', srcDir: 'src', relInsideSrc: rootSrc[1]! };
  }
  return null;
}
