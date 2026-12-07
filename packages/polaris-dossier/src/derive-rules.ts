/** The rules the structure record (`derive.ts`) applies to the pinned tree's paths, as data (syzygy-3efd.16, pursuit 2026-11-21 Q2 slice 1).
 * Each rule has an id and a version; a change to what a rule matches is a new version, so a record names exactly the rule that matched.
 * A rule matches path text only: it never reads a blob, a size or an object id. */

export interface DeriveRuleId { readonly id: string; readonly version: number }

/** A path segment (a directory name anywhere in the path) that marks the tree under it as another project's code kept here. */
export const VENDORED_PATH = {
  id: 'vendored-path', version: 1,
  segments: ['vendor', 'vendored', 'third_party', 'third-party', 'thirdparty', 'node_modules', 'deps', 'external', 'extern', 'bower_components'],
} as const;

/** What marks a file as produced by a tool: a directory segment, an exact basename (lock files), or a basename suffix. */
export const GENERATED_PATH = {
  id: 'generated-path', version: 1,
  segments: ['dist', 'build', 'target', '__generated__', 'generated'],
  basenames: ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'Cargo.lock', 'poetry.lock', 'uv.lock', 'Pipfile.lock', 'go.sum', 'composer.lock', 'Gemfile.lock'],
  suffixes: ['.min.js', '.min.css', '.map', '.pb.go', '_pb2.py', '_pb2.pyi', '.generated.ts', '.g.dart'],
} as const;

/** A language by a basename's last extension, compared without case. A basename with no extension in the table counts as unrecognized. */
export const LANGUAGE_BY_EXTENSION = {
  id: 'language-by-extension', version: 1,
  table: {
    '.c': 'C', '.h': 'C or C++ header', '.cc': 'C++', '.cpp': 'C++', '.cxx': 'C++', '.hpp': 'C++', '.cs': 'C#', '.go': 'Go', '.java': 'Java',
    '.kt': 'Kotlin', '.kts': 'Kotlin', '.scala': 'Scala', '.swift': 'Swift', '.m': 'Objective-C', '.rs': 'Rust', '.zig': 'Zig',
    '.py': 'Python', '.pyi': 'Python', '.ipynb': 'Jupyter notebook', '.rb': 'Ruby', '.php': 'PHP', '.pl': 'Perl', '.lua': 'Lua', '.tcl': 'Tcl',
    '.r': 'R', '.jl': 'Julia', '.ex': 'Elixir', '.exs': 'Elixir', '.erl': 'Erlang', '.hs': 'Haskell', '.ml': 'OCaml', '.clj': 'Clojure',
    '.js': 'JavaScript', '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.jsx': 'JavaScript', '.ts': 'TypeScript', '.mts': 'TypeScript',
    '.cts': 'TypeScript', '.tsx': 'TypeScript', '.vue': 'Vue', '.svelte': 'Svelte', '.html': 'HTML', '.css': 'CSS', '.scss': 'SCSS',
    '.sh': 'Shell', '.bash': 'Shell', '.zsh': 'Shell', '.ps1': 'PowerShell', '.sql': 'SQL', '.tf': 'Terraform', '.hcl': 'HCL', '.nix': 'Nix',
    '.dart': 'Dart', '.proto': 'Protocol Buffers', '.graphql': 'GraphQL',
    '.md': 'Markdown', '.markdown': 'Markdown', '.rst': 'reStructuredText', '.adoc': 'AsciiDoc', '.txt': 'Plain text',
    '.json': 'JSON', '.yaml': 'YAML', '.yml': 'YAML', '.toml': 'TOML', '.xml': 'XML', '.ini': 'INI', '.cfg': 'INI',
  } as Readonly<Record<string, string>>,
} as const;

/** A top-level directory whose name marks a documentation tree. */
export const DOCS_TREE = { id: 'docs-tree', version: 1, topLevel: ['docs', 'doc', 'documentation'] } as const;

const TEST_DIRECTORIES = ['test', 'tests'] as const;
const JS_TEST_DIRECTORY = '__tests__';

/** A test path: a directory segment, a basename prefix or a basename suffix. */
export const TESTS_PATH = {
  id: 'tests-path', version: 1,
  segments: [...TEST_DIRECTORIES, JS_TEST_DIRECTORY, 'spec', 'specs', 'testdata', 'testing'],
  prefixes: ['test_'],
  suffixes: ['_test.go', '_test.py', '_test.rs', '_spec.rb', '.test.ts', '.test.tsx', '.test.js', '.test.mjs', '.spec.ts', '.spec.js', 'Test.java', 'Tests.cs'],
} as const;

/** A package manifest by its exact basename, outside vendored, generated and test paths. Exactly one directory holding one (wherever it
 * is) is a single package; more than one is a workspace; none is no package manifest. */
export const MANIFEST_NAMES = {
  id: 'manifest-names', version: 1,
  basenames: ['package.json', 'Cargo.toml', 'pyproject.toml', 'setup.py', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'Gemfile', 'composer.json', 'mix.exs', 'Package.swift'],
} as const;

/** A top-level unit (REQ-polaris-generation-034 version 2.3, syzygy-3efd.27): over the blob entries (modes 100644, 100755, 120000) whose
 * path and every directory prefix no secret detector matches, a path of one segment is a file at the root and a path of two or more
 * belongs to the top-level directory its first segment names. Its facts are the only derived facts a dossier renders: `tree-root`,
 * `top-level-unit` and `contains`, the containment the path itself states. */
export const TOP_LEVEL_UNIT = { id: 'top-level-unit', version: 1 } as const;

/** The salience ranking (REQ-polaris-generation-034 version 2.80, syzygy-5dhm.77): every top-level unit of the derived structure scored by
 * one published formula over three signals Syzygy computes from the pinned tree alone, and ranked by that score. Its weights and its
 * tie-break are part of the rule, and the formula's words are rendered with the table. A rank states where the formula puts a unit, never
 * that a unit matters or does not. */
export const SALIENCE_RANK = {
  id: 'salience-rank', version: 1,
  weights: { inbound: 4, files: 1, tests: 2 },
} as const;

/** First-party bytes (REQ-polaris-generation-034 version 2.70, syzygy-3efd.47): the regular blobs (modes 100644, 100755) that rules
 * `vendored-path` and `generated-path` do not set apart, each sized as the object store's header records it, no body read, and each placed
 * in one coverage band: `withheld` where the run's screen excludes its path, `deep-read` where the discovery account lists it as inspected,
 * `derived-only` otherwise. A private repository's withheld file is counted, never sized. */
export const FIRST_PARTY_BYTES = { id: 'first-party-bytes', version: 1 } as const;

/** The size tier (version 2.70): the first tier whose byte bound and unit bound both hold. The bounds are Inferred until measured, and at
 * this version the tier chooses nothing. */
export const SIZE_TIER = {
  id: 'size-tier', version: 1,
  tiers: [
    { tier: 'whole', bytes: 1_000_000, units: 12 },
    { tier: 'partitioned', bytes: 8_000_000, units: 60 },
    { tier: 'ranked', bytes: 40_000_000, units: 300 },
  ],
  otherwise: 'atlas',
  words: 'whole: B <= 1000000 bytes and U <= 12; partitioned: B <= 8000000 bytes and U <= 60; ranked: B <= 40000000 bytes and U <= 300; atlas: otherwise',
} as const;

/** The partition (version 2.70): parts of at most `bound` first-party bytes where the tree's directories allow, at most `listed` listed. */
export const SIZE_PARTITION = { id: 'size-partition', version: 1, bound: 1_000_000, listed: 500 } as const;

/** The atlas trigger (REQ-polaris-generation-034 version 2.73, syzygy-3efd.48): three conditions, each holding, false or undecided, over
 * the size tier, the top-level unit count and the manifest unit count; the trigger holds where any holds, is false where all are false,
 * and is otherwise Unknown, never false. The 300s are the ranked tier's unit bound, Inferred until measured. */
export const ATLAS_TRIGGER = {
  id: 'atlas-trigger', version: 1, bound: 300,
  words: 'atlas: the size tier is atlas or at least atlas; or more than 300 top-level units; or more than 300 manifest units',
} as const;

/** The atlas cards (version 2.73): one card per manifest unit, found by path alone, that no deep-read file belongs to, 50 to a page and
 * at most 2,000 listed; the units read in depth are listed to the same bound. */
export const ATLAS_CARDS = { id: 'atlas-cards', version: 1, perPage: 50, listed: 2_000 } as const;

/** A server entry (REQ-polaris-generation-034 version 2.4, syzygy-3efd.43): a blob whose basename is one of these, compared exactly,
 * outside vendored, generated and test paths and with no example, sample or demo directory segment. A heuristic over names, like every
 * rule here: it states what matched, never that the project is a server. It selects the server shape pack. */
export const SERVER_ENTRY = {
  id: 'server-entry', version: 1,
  basenames: ['server.c', 'server.cc', 'server.cpp', 'server.go', 'server.rs', 'server.py', 'server.rb', 'server.js', 'server.mjs', 'server.ts', 'server.java',
    'server.ex', 'server.php', 'Procfile', 'openapi.json', 'openapi.yaml', 'openapi.yml', 'swagger.json', 'swagger.yaml', 'swagger.yml'],
  exampleSegments: ['example', 'examples', 'sample', 'samples', 'demo', 'demos'],
} as const;

/** A program entry (REQ-polaris-generation-034 version 2.69, syzygy-3efd.44), over the paths `server-entry` reads, every name compared
 * exactly: a `main.rs` whose parent directory is `src`; a `.rs` file directly in a `bin` directory directly in a `src` directory; a
 * `main.rs` one directory below such a `bin`; a `__main__.py`; a top-level `main.go`; or a `main.go` one directory below a `cmd`. It
 * selects the command-line shape pack, and states what matched, never that the project is a command-line tool. */
export const CLI_ENTRY = { id: 'cli-entry', version: 1 } as const;

/** A library entry (REQ-polaris-generation-034 version 2.69, syzygy-3efd.44), over the paths `server-entry` reads: a `lib.rs` whose parent
 * directory is `src`, or an `__init__.py` whose parent directory lies directly in a directory named `src` (the `src` layout). It
 * selects the library shape pack, and states what matched, never that the project is a library. */
export const LIBRARY_ENTRY = { id: 'library-entry', version: 1 } as const;

/** An entry point, as check can test one for a `code-reading` thesis (REQ-polaris-generation-034 version 2.4, syzygy-3efd.56): a cited path
 * whose language by extension is none of these, outside vendored, generated, test and docs-tree paths, with no example, sample or demo
 * directory segment. A heuristic over the path alone: it never says the file is where a user or a program enters the project. */
export const ENTRY_POINT = {
  notCode: ['Markdown', 'reStructuredText', 'AsciiDoc', 'Plain text', 'JSON', 'YAML', 'TOML', 'XML', 'INI', 'HTML', 'CSS', 'SCSS', 'C or C++ header', 'SQL',
    'Protocol Buffers', 'GraphQL'],
  exampleSegments: ['example', 'examples', 'sample', 'samples', 'demo', 'demos'],
} as const;

/** The manifest recognizers (REQ-polaris-generation-034 version 2.7, syzygy-3efd.25), each version 1: what one admitted manifest body
 * declares, read by `manifest-*.ts`. They read bodies, so they are not structure-record rules and are not in `DERIVE_RULES`: the
 * structure record's `rules` list keeps its bytes. The forms each reader refuses as `beyond-reader` are part of its rule (stated in its
 * module); a change to that set is a new version. */
export const NPM_PACKAGE_MANIFEST = { id: 'npm-package-manifest', version: 1 } as const;
export const CARGO_MANIFEST = { id: 'cargo-manifest', version: 1 } as const;
export const PYTHON_PROJECT_MANIFEST = { id: 'python-project-manifest', version: 1 } as const;
export const GO_MODULE_MANIFEST = { id: 'go-module-manifest', version: 1 } as const;
export const GITHUB_ACTIONS_WORKFLOW = { id: 'github-actions-workflow', version: 1 } as const;

/** The infrastructure recognizers (REQ-polaris-generation-034, infrastructure recognizers, syzygy-3efd.26), each version 1: what one admitted
 * Compose file, Kubernetes manifest, Terraform configuration, makefile or CMake list declares, read by `manifest-compose.ts`,
 * `manifest-kubernetes.ts`, `manifest-terraform.ts`, `manifest-make.ts` and `manifest-cmake.ts`. Outside `DERIVE_RULES`, as the five above. */
export const COMPOSE_FILE = { id: 'compose-file', version: 1 } as const;
export const KUBERNETES_MANIFEST = { id: 'kubernetes-manifest', version: 1 } as const;
export const TERRAFORM_CONFIGURATION = { id: 'terraform-configuration', version: 1 } as const;
export const MAKEFILE = { id: 'makefile', version: 1 } as const;
export const CMAKE_LISTS = { id: 'cmake-lists', version: 1 } as const;

/** The test-name recognizers (REQ-polaris-generation-034, syzygy-5dhm.45): the names one admitted test file
 * declares, read lexically by `test-names-*.ts` with its comments and string interiors blanked first, so a name inside a comment or a
 * string is never one. They read bodies, so they are outside `DERIVE_RULES`, as the manifest recognizers are. A change to a path rule or to
 * what a recognizer matches is a new version. */
export const PYTEST_TEST_NAME = {
  id: 'pytest-test-name', version: 1,
  /** A candidate: a basename `test_*.py` or `*_test.py`. */
  prefixes: ['test_'], suffixes: ['_test.py'], extension: '.py',
} as const;
export const JS_TEST_CALL = {
  id: 'js-test-call', version: 2,
  /** This reader uses the shared test directory names only at the top level, with `__tests__` at any depth. */
  extensions: ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts'], stemSuffixes: ['.test', '.spec'],
  stems: TEST_DIRECTORIES, topLevelDirectories: TEST_DIRECTORIES, directory: JS_TEST_DIRECTORY,
  /** The calls read: a suite and a test, each optionally followed by one of the listed modifiers. */
  suites: ['describe', 'fdescribe', 'xdescribe', 'context', 'suite'], tests: ['it', 'test', 'fit', 'xit', 'specify'],
  modifiers: ['only', 'skip', 'todo', 'concurrent', 'fails', 'sequential'],
} as const;
export const GO_TEST_FUNCTION = { id: 'go-test-function', version: 1, suffixes: ['_test.go'] } as const;
export const JUNIT_TEST_METHOD = {
  id: 'junit-test-method', version: 1,
  /** A candidate: a `.java` basename whose stem starts `Test` or ends `Test` or `Tests`. */
  extension: '.java', stemPrefixes: ['Test'], stemSuffixes: ['Test', 'Tests'],
  annotations: ['Test', 'ParameterizedTest', 'RepeatedTest', 'TestFactory', 'TestTemplate'],
} as const;

/** The rough-edge marker recognizer (REQ-polaris-generation-034 version 2.43, syzygy-5dhm.46), version 1: the TODO, FIXME and HACK
 * markers, the deprecation markers and the issue references one admitted source file writes, read lexically by `rough-edges-*.ts` through
 * the test-name lexer, so a marker is read only where the listed form says (a comment, or for two deprecation forms the code text) and
 * never in a string. It reads bodies, so it is outside `DERIVE_RULES`. A change to a candidate extension or a pattern is a new version. */
export const ROUGH_EDGE_MARKER = {
  id: 'rough-edge-marker', version: 1,
  /** A candidate: a basename ending one of these extensions, read by the lexer of its language. */
  languages: {
    python: ['.py'],
    javascript: ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts'],
    go: ['.go'],
    java: ['.java'],
  },
  kinds: ['todo', 'fixme', 'hack', 'deprecation', 'issue-reference'],
} as const;

/** The document-reference recognizer (REQ-polaris-generation-034 version 2.48, syzygy-5dhm.119), version 1: the paths and identifiers an
 * admitted Markdown document names in its inline code spans and the relative targets of its inline links, each resolved against the
 * pinned tree (`doc-references-*.ts`). A path resolves against the tree listing; an identifier against the identifier tokens of the code
 * files read. It reads bodies, so it is outside `DERIVE_RULES`. A change to a form, a list here or a resolution rule is a new version. */
export const DOC_REFERENCE = {
  id: 'doc-reference', version: 1,
  /** A document: a basename longer than one of these extensions, compared without case. */
  documentExtensions: ['.md', '.markdown'],
  /** A bare name (no slash) in a code span is a path when its last extension, compared without case, is one of these. */
  bareExtensions: ['c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh', 'md', 'markdown', 'txt', 'rst', 'conf', 'cfg', 'ini', 'json', 'yaml', 'yml',
    'toml', 'xml', 'py', 'pyi', 'tcl', 'mjs', 'cjs', 'mts', 'cts', 'tsx', 'jsx', 'rs', 'go', 'java', 'kt', 'rb', 'php', 'sh', 'bash', 'lua',
    'mk', 'cmake', 'html', 'css', 'scss', 'sql', 'proto', 'lock', 'gradle', 'swift', 'cs', 'env'],
  /** A bare name with one of these extensions is as often a name in prose (`Node.js`) as a file: it resolves or is Unknown, never
   * document-only. */
  weakExtensions: ['js', 'ts', 'in'],
  /** The languages (rule `language-by-extension`) whose files are searched for identifiers: every language in its table but these. */
  notSearched: ['Markdown', 'reStructuredText', 'AsciiDoc', 'Plain text', 'JSON', 'YAML', 'TOML', 'XML', 'INI'],
  outcomes: ['resolves', 'document-only', 'unknown'],
} as const;

/** The configuration-key and default recognizer and reconciler (syzygy-5dhm.120, pursuit move R24 slice 2), version 1: documented
 * configuration keys and their stated literal defaults read lexically from Markdown pipe tables and inline default cues outside fenced
 * code (`doc-config-recognize.ts`), reconciled in both directions against the limits-and-defaults harvest of rule `limit-default` v1
 * (`doc-config.ts`). It reads bodies, so it is outside `DERIVE_RULES`. A change to a form, value comparison or outcome rule is a new
 * version. */
export const DOC_DEFAULT = {
  id: 'doc-default', version: 1,
  written: ['table', 'inline'],
  outcomes: ['disagrees', 'agrees', 'document-only', 'code-only', 'unknown'],
} as const;

/** The CLI command and flag recognizer and reconciler (syzygy-5dhm.121, pursuit move R24 slice 3), version 1: documented CLI
 * commands/subcommands and `--flag` / `-f` options read lexically from Markdown pipe tables, inline cues and inline code spans outside
 * fenced code (`doc-commands-recognize.ts`), reconciled in both directions against CLI definitions harvested lexically from admitted
 * source files (`doc-commands.ts`). Outside `DERIVE_RULES`. A change to a candidate extension, lexical pattern or outcome rule is a new
 * version. */
export const DOC_COMMAND_FLAG = {
  id: 'doc-command-flag', version: 1,
  written: ['table', 'inline', 'code-span'],
  kinds: ['command', 'flag'],
  outcomes: ['disagrees', 'agrees', 'resolves', 'document-only', 'code-only', 'unknown'],
  languages: {
    javascript: ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts'],
    python: ['.py'],
    go: ['.go'],
    rust: ['.rs'],
  },
} as const;

/** The limits-and-defaults recognizer (REQ-polaris-generation-034 version 2.62, syzygy-5dhm.116), version 1: the named limit constants one
 * admitted source file defines with a literal value, read lexically through the test-name lexer's code text (so a definition in a comment or
 * a string is never one), and the entries one admitted configuration file sets (`limits-*.ts`). It reads bodies, so it is outside
 * `DERIVE_RULES`. A change to a candidate, a name pattern, a definition form or a value form is a new version. */
export const LIMIT_DEFAULT = {
  id: 'limit-default', version: 1,
  /** A source candidate: a basename longer than, and ending, one of these extensions. C and C++ are read by the lexer with no option. */
  languages: {
    python: ['.py'],
    javascript: ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts'],
    go: ['.go'],
    java: ['.java'],
    c: ['.c', '.h', '.cc', '.cpp', '.cxx', '.hpp', '.hh'],
  },
  /** A configuration candidate, by basename: an `ini` form ends one of `ini`; a `yaml` form is one of `yamlNames` or starts
   * `config.example.` and ends one of `yamlExtensions`. */
  configuration: { ini: ['.conf', '.cfg', '.ini'], yamlNames: ['values.yaml', 'values.yml'], yamlPrefix: 'config.example.', yamlExtensions: ['.yaml', '.yml'] },
  /** A constant's kind: the first whose name pattern matches, in this order. */
  kinds: ['timeout', 'threshold', 'limit', 'max', 'default'],
  valueTypes: ['integer', 'decimal', 'boolean', 'string', 'expression', 'null', 'text'],
} as const;

/** The changelog heading recognizer (REQ-polaris-generation-034 version 2.61, syzygy-5dhm.47), version 1: the version headings one admitted
 * changelog or release-notes file writes, read by `changelog-*.ts` line by line in the form its extension names, so an entry is a heading
 * whose whole text is a version heading and never a line of an entry's body. It reads bodies, so it is outside `DERIVE_RULES`. A change to
 * a candidate name, an extension or the heading grammar is a new version. */
export const CHANGELOG_HEADING = {
  id: 'changelog-heading', version: 1,
  /** A candidate: a basename that is one of these names, compared without case, followed by one extension of a form. */
  names: ['CHANGELOG', 'CHANGES', 'HISTORY', 'NEWS', 'RELEASES', 'RELEASE-NOTES', 'RELEASE_NOTES', 'RELEASENOTES'],
  /** Each form's extensions; the empty extension is a basename that is the name alone. */
  forms: {
    markdown: ['.md', '.markdown'],
    rst: ['.rst'],
    text: ['', '.txt'],
  },
} as const;

/** The committed-profile flamegraph recognizer (REQ-polaris-generation-034 version 2.99, syzygy-ea4w.10), version 1: committed profile
 * blobs (collapsed stacks, pprof text output, speedscope JSON) read through the bound screening policy (SEC-5) and bounded parsers at
 * render time, never by executing observed code. Outside `DERIVE_RULES`. A change to a candidate suffix or parser grammar is a new version. */
export const COMMITTED_PROFILE = {
  id: 'committed-profile', version: 1,
  forms: {
    'collapsed-stacks': ['.folded.txt', '.collapsed.txt', '.stacks.txt', '.folded', '.collapsed', '.stacks'],
    'pprof-text': ['.pprof.txt', '.pprof'],
    'speedscope-json': ['.speedscope.json'],
  },
} as const;

/** Source-language extensions shared by the operating-envelope assertion and failure-string recognizers (syzygy-5dhm.117). */
const ENVELOPE_LANGUAGE_EXTENSIONS = {
  python: ['.py'],
  javascript: ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts'],
  go: ['.go'],
  java: ['.java'],
  c: ['.c', '.h', '.cc', '.cpp', '.cxx', '.hpp', '.hh'],
  rust: ['.rs'],
  kotlin: ['.kt', '.kts'],
  swift: ['.swift'],
  csharp: ['.cs'],
} as const;

/** The assertion-call recognizer (syzygy-5dhm.117, R23 S2), version 1: assertion calls and statements matched lexically in the code text
 * of admitted source files from closed, versioned per-language call-name lists (plus the explicit `*assert*` project-macro call-name rule
 * for C and C++). A call name outside its language's closed list (and outside `*assert*` on C/C++) yields nothing. Outside `DERIVE_RULES`.
 * A change to a candidate extension, call list or pattern is a new version. */
export const ASSERTION_CALL = {
  id: 'assertion-call', version: 1,
  languages: {
    python: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.python, keywords: ['assert'], calls: ['invariant'], memberCalls: [], macros: [], allowAssertPattern: false },
    javascript: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.javascript, keywords: [], calls: ['assert', 'invariant'], memberCalls: ['console.assert', 'assert.ok', 'assert.strictEqual', 'assert.deepStrictEqual'], macros: [], allowAssertPattern: false },
    go: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.go, keywords: [], calls: ['assert', 'invariant'], memberCalls: [], macros: [], allowAssertPattern: false },
    java: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.java, keywords: ['assert'], calls: ['invariant'], memberCalls: ['Objects.requireNonNull', 'Preconditions.checkState', 'Preconditions.checkArgument', 'Preconditions.checkNotNull'], macros: [], allowAssertPattern: false },
    c: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.c, keywords: [], calls: ['assert', 'static_assert', '_Static_assert', 'invariant'], memberCalls: [], macros: [], allowAssertPattern: true },
    rust: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.rust, keywords: [], calls: [], memberCalls: [], macros: ['assert!', 'assert_eq!', 'assert_ne!', 'debug_assert!', 'debug_assert_eq!', 'debug_assert_ne!'], allowAssertPattern: false },
    kotlin: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.kotlin, keywords: [], calls: ['assert', 'require', 'requireNotNull', 'check', 'checkNotNull', 'invariant'], memberCalls: [], macros: [], allowAssertPattern: false },
    swift: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.swift, keywords: [], calls: ['assert', 'assertionFailure', 'precondition', 'preconditionFailure', 'invariant'], memberCalls: [], macros: [], allowAssertPattern: false },
    csharp: { extensions: ENVELOPE_LANGUAGE_EXTENSIONS.csharp, keywords: [], calls: ['invariant'], memberCalls: ['Debug.Assert', 'Trace.Assert', 'Contract.Assert', 'Contract.Requires', 'Contract.Ensures'], macros: [], allowAssertPattern: false },
  },
  matchRules: ['closed-list', 'assert-name-pattern'],
} as const;

/** The failure-string recognizer (syzygy-5dhm.117, R23 S2), version 1: plain string literals passed directly to closed, versioned per-language
 * error-returning, panic and error/warn log calls, plus members of error-code enums, read lexically from admitted source files. A call name
 * outside its language's closed list yields nothing. Outside `DERIVE_RULES`. A change to a candidate extension, call list or enum pattern
 * is a new version. */
export const FAILURE_STRING = {
  id: 'failure-string', version: 1,
  kinds: ['error', 'panic', 'log', 'error-enum'],
  languages: {
    python: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.python,
      error: ['ValueError', 'TypeError', 'RuntimeError', 'KeyError', 'IndexError', 'OSError', 'IOError', 'PermissionError', 'TimeoutError', 'NotImplementedError', 'FileNotFoundError', 'ConnectionError', 'AttributeError', 'Exception'],
      panic: ['sys.exit', 'os._exit'],
      log: ['logging.error', 'logging.warning', 'logging.warn', 'logging.critical', 'logging.exception', 'logger.error', 'logger.warning', 'logger.warn', 'logger.critical', 'logger.exception', 'log.error', 'log.warning', 'log.warn', 'log.critical', 'log.exception', 'warnings.warn'],
    },
    javascript: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.javascript,
      error: ['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'URIError', 'AggregateError'],
      panic: ['assert.fail'],
      log: ['console.error', 'console.warn', 'logger.error', 'logger.warn', 'logger.fatal', 'log.error', 'log.warn', 'log.fatal'],
    },
    go: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.go,
      error: ['errors.New', 'fmt.Errorf'],
      panic: ['panic', 'log.Fatal', 'log.Fatalf', 'log.Fatalln', 'log.Panic', 'log.Panicf', 'log.Panicln'],
      log: ['slog.Error', 'slog.Warn', 'log.Error', 'log.Warn', 'logger.Error', 'logger.Warn', 'logger.Errorf', 'logger.Warnf'],
    },
    java: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.java,
      error: ['IllegalArgumentException', 'IllegalStateException', 'UnsupportedOperationException', 'NullPointerException', 'IOException', 'RuntimeException', 'SecurityException', 'TimeoutException', 'Exception'],
      panic: ['AssertionError', 'InternalError'],
      log: ['logger.error', 'logger.warn', 'log.error', 'log.warn', 'LOG.error', 'LOG.warn', 'LOGGER.error', 'LOGGER.warn', 'logger.severe', 'logger.warning'],
    },
    c: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.c,
      error: ['perror', 'std::runtime_error', 'std::invalid_argument', 'std::logic_error', 'std::out_of_range', 'std::overflow_error'],
      panic: ['serverPanic', 'panic', 'fatal', 'die', 'err', 'errx'],
      log: ['warn', 'warnx', 'log_error', 'log_warn', 'LOG_ERROR', 'LOG_WARN'],
    },
    rust: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.rust,
      error: ['Err', 'anyhow!', 'bail!', 'format_err!'],
      panic: ['panic!', 'unreachable!', 'unimplemented!'],
      log: ['log::error!', 'log::warn!', 'tracing::error!', 'tracing::warn!', 'error!', 'warn!'],
    },
    kotlin: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.kotlin,
      error: ['error', 'IllegalArgumentException', 'IllegalStateException', 'UnsupportedOperationException', 'IOException', 'RuntimeException'],
      panic: ['AssertionError'],
      log: ['logger.error', 'logger.warn', 'log.error', 'log.warn'],
    },
    swift: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.swift,
      error: ['NSError'],
      panic: ['fatalError', 'preconditionFailure', 'assertionFailure'],
      log: ['logger.error', 'logger.fault', 'logger.warning', 'logger.critical'],
    },
    csharp: {
      extensions: ENVELOPE_LANGUAGE_EXTENSIONS.csharp,
      error: ['InvalidOperationException', 'ArgumentException', 'ArgumentNullException', 'ArgumentOutOfRangeException', 'NotSupportedException', 'NotImplementedException', 'IOException', 'TimeoutException', 'Exception'],
      panic: ['Environment.FailFast'],
      log: ['logger.LogError', 'logger.LogWarning', 'logger.LogCritical', '_logger.LogError', '_logger.LogWarning', '_logger.LogCritical', 'Trace.TraceError', 'Trace.TraceWarning'],
    },
  },
} as const;

export const DERIVE_RULES: readonly DeriveRuleId[] = [VENDORED_PATH, GENERATED_PATH, LANGUAGE_BY_EXTENSION, DOCS_TREE, TESTS_PATH, MANIFEST_NAMES, TOP_LEVEL_UNIT, SERVER_ENTRY, CLI_ENTRY, LIBRARY_ENTRY]
  .map(({ id, version }) => ({ id, version }));
