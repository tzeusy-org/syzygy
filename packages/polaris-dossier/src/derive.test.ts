import { describe, expect, it } from 'vitest';
import { deriveStructure, isEntryPoint, isPremisePath, premiseHeldPaths, structureUnknown } from './derive.js';

// syzygy-3efd.16: the structure record from paths and modes alone. Expected values are literals (CC-TEST-3).
const blob = (path: string, mode = '100644') => ({ path, mode });
const NO_SECRET = (): boolean => false;
const RULES = ['vendored-path@1', 'generated-path@1', 'language-by-extension@1', 'docs-tree@1', 'tests-path@1', 'manifest-names@1', 'top-level-unit@1', 'server-entry@1', 'cli-entry@1', 'library-entry@1'];
const NOTE_START = 'Derived by Syzygy from the paths and modes of the pinned tree alone';

/** A tree entry that refuses every read but its path and mode: a blob body, size or object id read through it fails the test. */
const pathOnly = (path: string, mode = '100644') => new Proxy({ path, mode }, {
  get(target, key) {
    if (key === 'path' || key === 'mode') return target[key];
    throw new Error(`the structure record read ${String(key)} of ${path}`);
  },
});

describe('deriveStructure (syzygy-3efd.16)', () => {
  it('a single package: one manifest at the root, a docs tree, tests and languages by extension', () => {
    const record = deriveStructure([
      blob('Cargo.toml'), blob('README.md'), blob('src/main.rs'), blob('src/lib.rs'), blob('tests/cli_test.rs'), blob('docs/guide.md'),
      blob('scripts/release.sh', '100755'), blob('.gitignore'), blob('LICENSE'),
    ], NO_SECRET);
    expect(record).toEqual({
      state: 'derived', rules: RULES, files: 9, secretPathsLeftOut: 0, submodules: 0,
      units: [{ unit: '"docs"', files: 1 }, { unit: '"scripts"', files: 1 }, { unit: '"src"', files: 2 }, { unit: '"tests"', files: 1 }],
      unitsNotListed: 0, rootFiles: 4,
      vendored: { rule: 'vendored-path@1', files: 0, listed: [], notListed: 0 },
      generated: { rule: 'generated-path@1', files: 0, listed: [], notListed: 0 },
      languages: { rule: 'language-by-extension@1', counts: [{ language: 'Rust', files: 3 }, { language: 'Markdown', files: 2 }, { language: 'Shell', files: 1 }, { language: 'TOML', files: 1 }], unrecognized: 2 },
      traits: {
        docsTree: { rule: 'docs-tree@1', matched: true, listed: ['"docs"'], notListed: 0 },
        tests: { rule: 'tests-path@1', files: 1 },
        packages: { rule: 'manifest-names@1', shape: 'single-package', listed: ['"."'], notListed: 0 },
        serverEntry: { rule: 'server-entry@1', holds: false, listed: [], notListed: 0 },
        cliEntry: { rule: 'cli-entry@1', holds: true, listed: ['"src/main.rs"'], notListed: 0 },
        libraryEntry: { rule: 'library-entry@1', holds: true, listed: ['"src/lib.rs"'], notListed: 0 },
      },
      note: expect.stringContaining(NOTE_START),
    });
  });

  it('a workspace: manifests in more than one directory, a test fixture manifest not counted', () => {
    const record = deriveStructure([
      blob('package.json'), blob('packages/core/package.json'), blob('packages/core/src/index.ts'), blob('packages/core/src/index.test.ts'),
      blob('packages/ui/package.json'), blob('packages/ui/src/App.tsx'), blob('tests/fixtures/package.json'),
      // A docs directory below the top level is no docs tree; a test_ basename is a test, its directory none.
      blob('packages/core/docs/api.md'), blob('scripts/test_build.py'),
    ], NO_SECRET);
    if (record.state !== 'derived') throw new Error('expected a derived record');
    expect(record.units).toEqual([{ unit: '"packages"', files: 6 }, { unit: '"scripts"', files: 1 }, { unit: '"tests"', files: 1 }]);
    expect(record.traits).toEqual({
      docsTree: { rule: 'docs-tree@1', matched: false, listed: [], notListed: 0 },
      tests: { rule: 'tests-path@1', files: 3 },
      packages: { rule: 'manifest-names@1', shape: 'workspace', listed: ['"."', '"packages/core"', '"packages/ui"'], notListed: 0 },
      serverEntry: { rule: 'server-entry@1', holds: false, listed: [], notListed: 0 },
      cliEntry: { rule: 'cli-entry@1', holds: false, listed: [], notListed: 0 },
      libraryEntry: { rule: 'library-entry@1', holds: false, listed: [], notListed: 0 },
    });
    expect(record.languages.counts).toEqual([{ language: 'JSON', files: 4 }, { language: 'TypeScript', files: 3 }, { language: 'Markdown', files: 1 }, { language: 'Python', files: 1 }]);
  });

  it('sets vendored paths apart first and generated ones next, and leaves both out of languages, traits and manifests', () => {
    const record = deriveStructure([
      blob('go.mod'), blob('go.sum'), blob('main.go'), blob('vendor/github.com/x/y/y.go'), blob('vendor/github.com/x/y/go.mod'),
      blob('third_party/zlib/dist/zlib.c'), blob('web/dist/app.js'), blob('web/app.min.js'), blob('web/src/app.ts'), blob('docs/build/index.html'),
      blob('api/api.pb.go'),
      // A file named like a generated segment is no directory; an extension compares without case; a leading dot alone is no extension.
      blob('scripts/build'), blob('web/src/Legacy.TS'), blob('.json'),
    ], NO_SECRET);
    if (record.state !== 'derived') throw new Error('expected a derived record');
    expect(record.vendored).toEqual({ rule: 'vendored-path@1', files: 3, listed: ['"third_party"', '"vendor"'], notListed: 0 });
    expect(record.generated).toEqual({ rule: 'generated-path@1', files: 5, listed: ['"api/api.pb.go"', '"docs/build"', '"go.sum"', '"web/app.min.js"', '"web/dist"'], notListed: 0 });
    expect(record.languages).toEqual({ rule: 'language-by-extension@1', counts: [{ language: 'TypeScript', files: 2 }, { language: 'Go', files: 1 }], unrecognized: 3 });
    // docs/build/index.html is generated, so no file of the docs tree is left to match.
    expect(record.traits.docsTree.matched).toBe(false);
    expect(record.traits.packages).toEqual({ rule: 'manifest-names@1', shape: 'single-package', listed: ['"."'], notListed: 0 });
  });

  it('an empty tree is derived, not Unknown: the listing is complete, so every count is an observed zero', () => {
    expect(deriveStructure([], NO_SECRET)).toEqual({
      state: 'derived', rules: RULES, files: 0, secretPathsLeftOut: 0, submodules: 0, units: [], unitsNotListed: 0, rootFiles: 0,
      vendored: { rule: 'vendored-path@1', files: 0, listed: [], notListed: 0 },
      generated: { rule: 'generated-path@1', files: 0, listed: [], notListed: 0 },
      languages: { rule: 'language-by-extension@1', counts: [], unrecognized: 0 },
      traits: {
        docsTree: { rule: 'docs-tree@1', matched: false, listed: [], notListed: 0 },
        tests: { rule: 'tests-path@1', files: 0 },
        packages: { rule: 'manifest-names@1', shape: 'no-package-manifest', listed: [], notListed: 0 },
        serverEntry: { rule: 'server-entry@1', holds: false, listed: [], notListed: 0 },
        cliEntry: { rule: 'cli-entry@1', holds: false, listed: [], notListed: 0 },
        libraryEntry: { rule: 'library-entry@1', holds: false, listed: [], notListed: 0 },
      },
      note: expect.stringContaining(NOTE_START),
    });
  });

  it('a tree that could not be listed is Unknown, with its reason, and states no count', () => {
    expect(structureUnknown('the pinned tree could not be listed (object-missing)')).toEqual({
      state: 'unknown', why: 'the pinned tree could not be listed (object-missing)', note: expect.stringContaining('is Unknown at this check'),
    });
  });

  it('counts a secret path once and names it nowhere; counts submodules and skips trees', () => {
    const secret = 'config/AKIAABCDEFGHIJKLMNOP.json';
    const record = deriveStructure([blob(secret), blob('config/app.json'), { path: 'libs/sub', mode: '160000' }, { path: 'src', mode: '040000' }], (p) => p === secret);
    expect(record).toMatchObject({ files: 2, secretPathsLeftOut: 1, submodules: 1, units: [{ unit: '"config"', files: 1 }] });
    expect(JSON.stringify(record)).not.toContain('AKIA');
  });

  it('leaves out a path whose directory prefix alone the secret predicate matches, so no directory name can leak', () => {
    const record = deriveStructure([blob('hidden/a.c'), blob('hidden/deeper/b.c'), blob('open/hidden/c.c')], (p) => p === 'hidden' || p === 'open/hidden');
    expect(record).toMatchObject({ files: 3, secretPathsLeftOut: 3, units: [], rootFiles: 0 });
  });

  it('a Redis-shaped tree: deps/ is vendored, a nested tests directory counts, a single manifest anywhere is one package', () => {
    const record = deriveStructure([
      blob('deps/jemalloc/src/arena.c'), blob('deps/hiredis/hiredis.c'), blob('src/server.c'), blob('src/modules/tests/run.c'),
      blob('web/app.js.map'), blob('tools/sub/package.json'),
    ], NO_SECRET);
    if (record.state !== 'derived') throw new Error('expected a derived record');
    expect(record.vendored).toEqual({ rule: 'vendored-path@1', files: 2, listed: ['"deps"'], notListed: 0 });
    expect(record.generated).toEqual({ rule: 'generated-path@1', files: 1, listed: ['"web/app.js.map"'], notListed: 0 });
    expect(record.traits.tests).toEqual({ rule: 'tests-path@1', files: 1 });
    expect(record.traits.packages).toEqual({ rule: 'manifest-names@1', shape: 'single-package', listed: ['"tools/sub"'], notListed: 0 });
  });

  it('writes each name as the census does: a JSON string, control characters escaped', () => {
    const record = deriveStructure([blob('we\nird/a.c')], NO_SECRET);
    if (record.state !== 'derived') throw new Error('expected a derived record');
    expect(record.units).toEqual([{ unit: '"we\\nird"', files: 1 }]);
  });

  it('is deterministic: a shuffled listing gives byte-identical output', () => {
    const tree = [
      blob('b/x.py'), blob('a/y.py'), blob('vendor/z/z.c'), blob('node_modules/q/index.js'), blob('docs/a.md'), blob('doc/b.rst'),
      blob('pyproject.toml'), blob('a/pyproject.toml'), blob('build/out.o'), blob('yarn.lock'), blob('test_one.py'), blob('Makefile'),
    ];
    const once = JSON.stringify(deriveStructure(tree, NO_SECRET));
    for (const seed of [1, 2, 3, 4, 5]) {
      const shuffled = [...tree].sort((a, b) => ((a.path.length * seed) % 7) - ((b.path.length * seed) % 7) || (seed % 2 === 0 ? 1 : -1) * a.path.localeCompare(b.path));
      expect(JSON.stringify(deriveStructure(shuffled, NO_SECRET))).toBe(once);
    }
    expect(JSON.parse(once).traits.docsTree.listed).toEqual(['"doc"', '"docs"']);
  });

  it('reads nothing of an entry but its path and mode', () => {
    expect(() => deriveStructure([pathOnly('src/a.ts'), pathOnly('package.json'), pathOnly('vendor/x.c')], NO_SECRET)).not.toThrow();
    // The double does fail on any other read.
    expect(() => (pathOnly('src/a.ts') as unknown as { oid: string }).oid).toThrow('the structure record read oid of src/a.ts');
  });

  it('caps every listed set at 250 and counts the rest', () => {
    const record = deriveStructure(Array.from({ length: 260 }, (_, i) => blob(`u${String(i).padStart(3, '0')}/vendor/f.c`)), NO_SECRET);
    if (record.state !== 'derived') throw new Error('expected a derived record');
    expect([record.units.length, record.unitsNotListed, record.units[249]]).toEqual([250, 10, { unit: '"u249"', files: 1 }]);
    expect([record.vendored.files, record.vendored.listed.length, record.vendored.notListed, record.vendored.listed[249]]).toEqual([260, 250, 10, '"u249/vendor"']);
  });
});

// REQ-polaris-generation-034 version 2.4 (syzygy-3efd.43): rule `server-entry` v1, the trait that selects the server shape pack.
describe('deriveStructure: the server-entry trait', () => {
  const BASENAMES = ['server.c', 'server.cc', 'server.cpp', 'server.go', 'server.rs', 'server.py', 'server.rb', 'server.js', 'server.mjs', 'server.ts', 'server.java',
    'server.ex', 'server.php', 'Procfile', 'openapi.json', 'openapi.yaml', 'openapi.yml', 'swagger.json', 'swagger.yaml', 'swagger.yml'];
  const trait = (paths: readonly string[], secret: (p: string) => boolean = NO_SECRET) => {
    const record = deriveStructure(paths.map((p) => blob(p)), secret);
    if (record.state !== 'derived') throw new Error('expected a derived record');
    return record.traits.serverEntry;
  };

  it.each(BASENAMES)('holds for %s, compared exactly', (basename) => {
    expect(trait([`app/${basename}`])).toEqual({ rule: 'server-entry@1', holds: true, listed: [`"app/${basename}"`], notListed: 0 });
  });

  it('lists the matched paths in code-unit order and leaves out every exclusion ground', () => {
    expect(trait([
      'src/server.c', 'cmd/api/server.go', 'Procfile', 'api/openapi.yaml',
      'vendor/x/server.go', 'build/server.js', 'tests/server.py', 'pkg/server_test.go', 'examples/server.ts', 'docs/sample/server.rb', 'demos/server.rs',
      'a/samples/Procfile', 'a/demo/swagger.yml', 'a/example/openapi.json', 'src/Server.c', 'src/server.cxx', 'src/myserver.c', 'server.c.orig', 'src/server.test.ts',
    ])).toEqual({ rule: 'server-entry@1', holds: true, listed: ['"Procfile"', '"api/openapi.yaml"', '"cmd/api/server.go"', '"src/server.c"'], notListed: 0 });
  });

  it('does not hold when every match is excluded, or for an empty tree', () => {
    expect(trait(['vendor/x/server.go', 'dist/server.js', 'test/server.c', 'examples/Procfile'])).toEqual({ rule: 'server-entry@1', holds: false, listed: [], notListed: 0 });
    expect(trait([])).toEqual({ rule: 'server-entry@1', holds: false, listed: [], notListed: 0 });
  });

  it('never names or counts a path a secret detector matches, or one under a matched directory, and such a path alone does not make it hold', () => {
    const secret = (p: string): boolean => p.startsWith('ghp_');
    expect(trait(['ghp_token/server.go', 'ghp_server.py'], secret)).toEqual({ rule: 'server-entry@1', holds: false, listed: [], notListed: 0 });
  });
});

// REQ-polaris-generation-034 version 2.69 (syzygy-3efd.44): rules `cli-entry` v1 and `library-entry` v1, the traits that select the
// command-line and library packs.
describe('deriveStructure: the cli-entry and library-entry traits', () => {
  const traits = (paths: readonly string[], secret: (p: string) => boolean = NO_SECRET) => {
    const record = deriveStructure(paths.map((p) => blob(p)), secret);
    if (record.state !== 'derived') throw new Error('expected a derived record');
    return { cli: record.traits.cliEntry, library: record.traits.libraryEntry };
  };
  const CANDIDATES = [
    'src/main.rs', 'crates/seek/src/main.rs', 'src/bin/seek.rs', 'tools/src/bin/other.rs', 'src/bin/seek/main.rs', 'src/bin/main.rs', 'seek/__main__.py', '__main__.py',
    'main.go', 'cmd/seek/main.go', 'tools/cmd/x/main.go', 'src/lib.rs', 'crates/core/src/lib.rs', 'src/routekit/__init__.py',
    'packages/foo/src/foo/__init__.py',
    // Not entries: a main or lib outside a src directory, a binary outside src/bin or two below it, a package outside a src directory,
    // nested or in src itself, a main.go neither top-level nor one below cmd, other names and cases.
    'main.rs', 'app/main.rs', 'lib.rs', 'src/bin/sub/x.rs', 'bin/x.rs', 'src/bin/x.py', 'src/bin/a/b/main.rs', 'bin/x/main.rs', 'src/bin/.rs',
    'src/routekit/sub/__init__.py', 'a/b/__init__.py', 'routekit/__init__.py', '__init__.py', 'src/__init__.py', 'lib/routekit/__init__.py',
    'src/Main.rs', 'src/main.rs.orig', '__main__.pyc', 'src/__init__.pyi', 'cmd/main.go', 'cmd/a/b/main.go', 'app/main.go', 'src/main.go',
  ];

  it('matches exactly the stated forms, every name compared exactly, and lists them in code-unit order', () => {
    expect(traits(CANDIDATES)).toEqual({
      cli: { rule: 'cli-entry@1', holds: true, listed: ['"__main__.py"', '"cmd/seek/main.go"', '"crates/seek/src/main.rs"', '"main.go"', '"seek/__main__.py"', '"src/bin/main.rs"', '"src/bin/seek.rs"', '"src/bin/seek/main.rs"', '"src/main.rs"', '"tools/cmd/x/main.go"', '"tools/src/bin/other.rs"'], notListed: 0 },
      library: { rule: 'library-entry@1', holds: true, listed: ['"crates/core/src/lib.rs"', '"packages/foo/src/foo/__init__.py"', '"src/lib.rs"', '"src/routekit/__init__.py"'], notListed: 0 },
    });
  });

  it('leaves out vendored, generated, test and example paths, and a secret-matching one, so neither holds', () => {
    const none = { cli: { rule: 'cli-entry@1', holds: false, listed: [], notListed: 0 }, library: { rule: 'library-entry@1', holds: false, listed: [], notListed: 0 } };
    expect(traits(['vendor/lib/src/lib.rs', 'node_modules/x/__main__.py', 'build/src/main.rs', 'tests/fixtures/__main__.py', 'tests/src/lib.rs',
      'examples/demo/src/main.rs', 'samples/src/pkg/__init__.py', 'demo/src/lib.rs', 'target/package/seek-0.1.0/src/main.rs', 'vendor/cmd/x/main.go',
      'dist/src/pkg/__init__.py'])).toEqual(none);
    expect(traits(['ghp_x/src/main.rs', 'ghp_x/src/pkg/__init__.py', 'ghp_y/main.go'], (p) => p.startsWith('ghp_'))).toEqual(none);
    expect(traits([])).toEqual(none);
  });
});

// REQ-polaris-generation-034 version 2.4 (syzygy-3efd.56): an entry point, as check tests one for a `code-reading` thesis.
describe('isEntryPoint', () => {
  it.each(['cmd/server/main.go', 'src/kestrel.c', 'lib/index.ts', 'app.py', 'src/server.rs'])('holds for a code file, %s', (path) => {
    expect(isEntryPoint(path)).toBe(true);
  });

  it.each([
    ['a Markdown file', 'README.md'], ['a header', 'src/kestrel.h'], ['JSON', 'package.json'], ['YAML', 'config/app.yaml'], ['SQL', 'db/schema.sql'],
    ['an unrecognized extension', 'Makefile'], ['a vendored file', 'vendor/lib/x.go'], ['a generated file', 'dist/app.js'], ['a generated basename', 'src/types.pb.go'],
    ['a test file', 'internal/handler/handler_test.go'], ['a file under a test directory', 'tests/cli.rs'], ['code under a docs tree', 'docs/conf.py'],
    ['an example', 'examples/basic/main.go'], ['a sample', 'pkg/sample/run.py'], ['a demo', 'demo/app.ts'],
  ])('does not hold for %s', (_name, path) => {
    expect(isEntryPoint(path)).toBe(false);
  });
});

// REQ-polaris-generation-034 version 2.71 (syzygy-3efd.55): a premise file, by the cited path alone. Each class is written by hand from the
// requirement's words: not vendored or generated, and a test path, an example segment, a docs-tree path or a documentation language.
describe('isPremisePath', () => {
  it.each([
    ['tests/save.c', true], ['src/note_test.go', true], ['test_save.py', true], ['src/note.test.ts', true], ['a/spec/x.rb', true],
    ['examples/save/main.c', true], ['a/demo/b.go', true], ['samples/x', true],
    ['doc/saving.html', true], ['docs/x.go', true], ['documentation/a/b', true],
    ['README.md', true], ['guide/intro.rst', true], ['GUIDE.adoc', true],
    ['src/note.c', false], ['notes.txt', false], ['docs', false], ['examples.ts', false], ['srcexamples/a.ts', false], ['src/docs/x.go', false],
    ['vendor/lib/tests/save.c', false], ['node_modules/x/README.md', false], ['build/examples/save.c', false], ['dist/README.md', false],
    ['tests/x.min.js', false], ['examples/package-lock.json', false],
  ] as const)('%s is a premise file: %s', (cited, expected) => {
    expect(isPremisePath(cited, new Set([cited]))).toBe(expected);
  });

  it('is false for any path the structure record does not hold, whatever its class', () => {
    for (const cited of ['tests/save.c', 'README.md', 'examples/save/main.c', 'doc/saving.html']) expect(isPremisePath(cited, new Set()), cited).toBe(false);
  });
});

// The lead's agent ruling on review finding 2 (version 2.71, fail closed): the record holds a cited path only where check found it a blob
// that screening admitted, under no path or directory a secret detector matches.
describe('premiseHeldPaths', () => {
  const secret = (p: string): boolean => p === 'tests/keys' || p === 'id_rsa';
  it('holds an admitted, named blob and nothing screening excluded, a secret detector matched or under a secret directory', () => {
    const held = premiseHeldPaths([
      { path: 'tests/save.c', outcome: 'admitted' },
      { path: 'tests/.env', outcome: 'denied-path' },
      { path: 'tests/secret.c', outcome: 'secret-detector-match' },
      { path: 'doc/x.bin', outcome: 'not-utf8-text' },
      { path: null, outcome: 'secret-detector-match' },
      { path: null, outcome: 'admitted' },
      { path: 'tests/keys/a.c', outcome: 'admitted' },
      { path: 'id_rsa', outcome: 'admitted' },
    ], secret);
    expect([...held]).toEqual(['tests/save.c']);
  });
});
