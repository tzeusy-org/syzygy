import { describe, expect, it } from 'vitest';
import { admittedDirectories, deriveSubsystemPartition, subsystemOf, subsystemsInRankOrder, type DerivedSubsystemPartition, type PartitionScreen, type SubsystemImports } from './subsystem-partition.js';

// syzygy-fnry.10 with syzygy-3efd.49 (REQ-polaris-generation-034 version 2.101): rules subsystem-partition and subsystem-centrality version
// 1. Every expected basis, identity, path, rule, leftOut, centrality and rank is a literal from the specification's scenarios and case
// bullet, or worked by hand before the code ran.

const WORDS = 'manifest: 2 to 500 outer unit directories; top-level: otherwise, more than 2000 blobs and 2 to 500 top-level directories; whole: otherwise';
const blob = (path: string, mode = '100644'): { path: string; mode: string } => ({ path, mode });
/** A screen that admits every path. */
const ADMIT_ALL: PartitionScreen = { isSecretPath: () => false, screenPath: () => undefined };
const NO_IMPORTS: SubsystemImports = { state: 'unknown' };

/** The specification's monorepo (scenario "A workspace monorepo is partitioned into its packages"). */
const MONOREPO = [
  'package.json', 'README.md', 'guide/intro.rst',
  'libs/core/package.json', 'libs/core/src/index.ts', 'libs/core/examples/demo/package.json',
  'libs/cli/package.json', 'libs/cli/src/main.ts', 'libs/web/package.json', 'libs/web/src/app.ts',
].map((path) => blob(path));
/** The scenario "Centrality ranks the fixture graph": cli imports core, web imports core and cli. */
const GRAPH: SubsystemImports = {
  state: 'derived', scanned: 3, edges: [
    { from: 'libs/cli/package.json', to: 'libs/core/package.json' },
    { from: 'libs/web/package.json', to: 'libs/core/package.json' },
    { from: 'libs/web/package.json', to: 'libs/cli/package.json' },
  ],
};
const derived = (p: ReturnType<typeof deriveSubsystemPartition>): DerivedSubsystemPartition => {
  if (p.state !== 'derived') throw new Error(`expected a derived partition, got ${p.why}`);
  return p;
};
const pad = (n: number): string => String(n).padStart(3, '0');
/** `n` package directories, each with its manifest alone. */
const packages = (n: number) => Array.from({ length: n }, (_, i) => blob(`p${pad(i)}/package.json`));
/** A tree of `files` blobs spread over `dirs` top-level directories, no manifest among them. */
const spread = (dirs: number, files: number) => Array.from({ length: files }, (_, i) => blob(`d${pad(i % dirs)}/f${i}.c`));
/** A screen withholding `libs/web` in one of four ways. */
const withholding = (how: 'path' | 'denied' | 'class'): PartitionScreen => ({
  isSecretPath: (path) => how === 'path' && path === 'libs/web',
  screenPath: (path) => (path.startsWith('libs/web/') ? (how === 'denied' ? 'denied-path' : how === 'class' ? 'unknown-extraction-class' : undefined) : undefined),
});

describe('rule subsystem-partition version 1', () => {
  it('partitions a workspace monorepo into its packages, the nested one inside its outer package, the rest in the root', () => {
    const p = derived(deriveSubsystemPartition(MONOREPO, ADMIT_ALL, NO_IMPORTS));
    expect(p.basis).toBe('manifest');
    expect(p.words).toBe(WORDS);
    expect(p.leftOut).toBe(0);
    expect(p.subsystems.map((s) => [s.id, s.path, s.rules])).toEqual([
      ['subsystem-1', '.', []],
      ['subsystem-2', 'libs/cli', ['npm-package-manifest']],
      ['subsystem-3', 'libs/core', ['npm-package-manifest']],
      ['subsystem-4', 'libs/web', ['npm-package-manifest']],
    ]);
    expect(subsystemOf(p, 'libs/core/examples/demo/package.json')?.id).toBe('subsystem-3');
    for (const path of ['README.md', 'guide/intro.rst', 'package.json']) expect(subsystemOf(p, path)?.id).toBe('subsystem-1');
  });

  it('makes a flat repository one subsystem', () => {
    const p = derived(deriveSubsystemPartition(['package.json', 'README.md', 'index.js', 'test.js'].map((x) => blob(x)), ADMIT_ALL, NO_IMPORTS));
    expect(p.basis).toBe('whole');
    expect(p.subsystems.map((s) => [s.id, s.path])).toEqual([['subsystem-1', '.']]);
  });

  it('has no root subsystem where every blob lies in a unit directory', () => {
    const p = derived(deriveSubsystemPartition(['a/package.json', 'b/Cargo.toml', 'b/package.json'].map((x) => blob(x)), ADMIT_ALL, NO_IMPORTS));
    expect(p.subsystems.map((s) => [s.id, s.path, s.rules])).toEqual([
      ['subsystem-1', 'a', ['npm-package-manifest']],
      ['subsystem-2', 'b', ['npm-package-manifest', 'cargo-manifest']],
    ]);
  });

  it('takes manifest at 2 and 500 outer unit directories, and not at 1 or 501', () => {
    expect(derived(deriveSubsystemPartition(packages(1), ADMIT_ALL, NO_IMPORTS)).basis).toBe('whole');
    expect(derived(deriveSubsystemPartition(packages(2), ADMIT_ALL, NO_IMPORTS)).basis).toBe('manifest');
    const five = derived(deriveSubsystemPartition(packages(500), ADMIT_ALL, NO_IMPORTS));
    expect([five.basis, five.subsystems.length]).toEqual(['manifest', 500]);
    expect(derived(deriveSubsystemPartition(packages(501), ADMIT_ALL, NO_IMPORTS)).basis).toBe('whole');
  });

  it('takes top-level past 2000 blobs, never at exactly 2000', () => {
    const p = derived(deriveSubsystemPartition(spread(2, 2001), ADMIT_ALL, NO_IMPORTS));
    expect(p.basis).toBe('top-level');
    expect(p.subsystems.map((s) => [s.id, s.path, s.rules])).toEqual([['subsystem-1', 'd000', []], ['subsystem-2', 'd001', []]]);
    expect(derived(deriveSubsystemPartition(spread(2, 2000), ADMIT_ALL, NO_IMPORTS)).basis).toBe('whole');
    // A root file gives the root subsystem.
    expect(derived(deriveSubsystemPartition([...spread(2, 2000), blob('Makefile')], ADMIT_ALL, NO_IMPORTS)).subsystems.map((s) => s.path)).toEqual(['.', 'd000', 'd001']);
  });

  it('takes top-level at 2 and 500 top-level directories, and not at 1 or 501', () => {
    expect(derived(deriveSubsystemPartition(spread(1, 2001), ADMIT_ALL, NO_IMPORTS)).basis).toBe('whole');
    expect(derived(deriveSubsystemPartition(spread(500, 2001), ADMIT_ALL, NO_IMPORTS)).basis).toBe('top-level');
    expect(derived(deriveSubsystemPartition(spread(501, 2001), ADMIT_ALL, NO_IMPORTS)).basis).toBe('whole');
  });

  it('counts every blob entry, screened or not, and never a gitlink', () => {
    // 1999 regular files, one link and one gitlink: 2000 blobs, not past the bound.
    const tree = [...spread(2, 1999), blob('d000/link', '120000'), blob('d001/sub', '160000')];
    expect(derived(deriveSubsystemPartition(tree, ADMIT_ALL, NO_IMPORTS)).basis).toBe('whole');
    expect(derived(deriveSubsystemPartition([...tree, blob('d000/held.c')], { ...ADMIT_ALL, screenPath: (p) => (p === 'd000/held.c' ? 'denied-path' : undefined) }, NO_IMPORTS)).basis).toBe('top-level');
  });

  it('leaves out a unit directory the screen withholds by path, by text, by denial or by content class, naming it nowhere', () => {
    for (const how of ['path', 'denied', 'class'] as const) {
      const p = derived(deriveSubsystemPartition(MONOREPO, withholding(how), NO_IMPORTS));
      expect([how, p.basis, p.leftOut, p.subsystems.map((s) => s.path)]).toEqual([how, 'manifest', 1, ['.', 'libs/cli', 'libs/core']]);
      expect(JSON.stringify(p)).not.toContain('libs/web');
      expect(subsystemOf(p, 'libs/web/src/app.ts')?.path).toBe('.');
    }
  });

  it('leaves out a top-level directory the screen withholds, and counts only admitted ones toward the bounds', () => {
    const tree = spread(3, 2001);
    const screen: PartitionScreen = { isSecretPath: (path) => path === 'd002', screenPath: () => undefined };
    const p = derived(deriveSubsystemPartition(tree, screen, NO_IMPORTS));
    expect([p.basis, p.leftOut, p.subsystems.map((s) => s.path)]).toEqual(['top-level', 1, ['.', 'd000', 'd001']]);
    expect(JSON.stringify(p)).not.toContain('d002');
    // Two candidates, one withheld: one admitted directory does not take top-level, and under whole leftOut counts unit directories alone.
    const two = derived(deriveSubsystemPartition(spread(2, 2001), { isSecretPath: (path) => path === 'd001', screenPath: () => undefined }, NO_IMPORTS));
    expect([two.basis, two.leftOut, two.subsystems.map((s) => s.path)]).toEqual(['whole', 0, ['.']]);
  });

  it('admits a directory only where it holds an admitted file and no detector matches it or a leading directory', () => {
    const tree = ['a/x.c', 'b/c/y.c', 'secret/ok/z.c', 'empty/only.bin'].map((x) => blob(x));
    const screen: PartitionScreen = { isSecretPath: (path) => path === 'secret', screenPath: (path) => (path.endsWith('.bin') ? 'unknown-extraction-class' : undefined) };
    const admitted = admittedDirectories(tree, screen);
    expect(['a', 'b', 'b/c', 'secret', 'secret/ok', 'empty', 'missing'].map((dir) => [dir, admitted(dir)])).toEqual([
      ['a', true], ['b', true], ['b/c', true], ['secret', false], ['secret/ok', false], ['empty', false], ['missing', false],
    ]);
  });

  it('leaves out a directory whose only file a detector withholds by a leading directory alone (the file-level test)', () => {
    // `a/s` is secret-shaped, but the screen's own decision on the file's path admits it: `a` holds no admitted file.
    const screen: PartitionScreen = { isSecretPath: (path) => path === 'a/s', screenPath: () => undefined };
    const admitted = admittedDirectories([blob('a/s/x.ts'), blob('b/y.ts')], screen);
    expect(['a', 'a/s', 'b'].map((dir) => [dir, admitted(dir)])).toEqual([['a', false], ['a/s', false], ['b', true]]);
  });

  it('leaves out a directory named like a denied file, or under one, even where it holds admitted files', () => {
    const screen: PartitionScreen = { isSecretPath: () => false, screenPath: (path) => (/(^|\/)(secrets\.json|x\.pem)$/u.test(path) ? 'denied-path' : undefined) };
    const tree = ['secrets.json/package.json', 'x.pem/inner/package.json', 'ok/package.json', 'ok2/package.json'].map((x) => blob(x));
    const admitted = admittedDirectories(tree, screen);
    expect(['secrets.json', 'x.pem', 'x.pem/inner', 'ok'].map((dir) => [dir, admitted(dir)])).toEqual([['secrets.json', false], ['x.pem', false], ['x.pem/inner', false], ['ok', true]]);
    const p = derived(deriveSubsystemPartition(tree, screen, NO_IMPORTS));
    expect([p.basis, p.leftOut, p.subsystems.map((s) => s.path)]).toEqual(['manifest', 2, ['.', 'ok', 'ok2']]);
    expect(JSON.stringify(p)).not.toMatch(/secrets|pem/u);
  });

  it('leaves out a directory whose name holds a C0 or C1 control character or DEL, fail closed', () => {
    const names = ['bell\u0007x', 'nl\nname', 'del\u007fx', 'c1\u0085x', 'esc\u009bx'];
    const tree = [...names.map((n) => blob(`${n}/package.json`)), blob('ok/package.json'), blob('ok2/package.json')];
    const admitted = admittedDirectories(tree, ADMIT_ALL);
    expect(names.map((n) => admitted(n))).toEqual([false, false, false, false, false]);
    expect(admitted('ok')).toBe(true);
    const p = derived(deriveSubsystemPartition(tree, ADMIT_ALL, NO_IMPORTS));
    expect([p.leftOut, p.subsystems.map((s) => s.path)]).toEqual([5, ['.', 'ok', 'ok2']]);
  });

  it('leaves out a unit directory holding a unit atlas-cards version 1 leaves out, though the directory itself is admitted', () => {
    // A detector matches the manifest's own path alone: the unit is left out, and so is its directory, whose other file is admitted.
    const tree = ['a/package.json', 'a/main.c', 'b/package.json', 'c/package.json'].map((x) => blob(x));
    const p = derived(deriveSubsystemPartition(tree, { isSecretPath: (path) => path === 'a/package.json', screenPath: () => undefined }, NO_IMPORTS));
    expect([p.leftOut, p.subsystems.map((s) => s.path)]).toEqual([1, ['.', 'b', 'c']]);
  });

  it('assigns a path to the longest subsystem directory holding it, whatever the list order', () => {
    const nested = { subsystems: [{ id: 'subsystem-1', path: '.', rules: [], centrality: null, rank: null }, { id: 'subsystem-2', path: 'a', rules: [], centrality: null, rank: null },
      { id: 'subsystem-3', path: 'a/b', rules: [], centrality: null, rank: null }] };
    expect(['a/b/x.c', 'a/x.c', 'x.c'].map((path) => subsystemOf(nested, path)?.id)).toEqual(['subsystem-3', 'subsystem-2', 'subsystem-1']);
  });

  it('leaves out a unit a secret detector matches, naming it nowhere', () => {
    const tree = ['a/package.json', 'b/package.json', 'secrets/package.json'].map((x) => blob(x));
    const p = derived(deriveSubsystemPartition(tree, { isSecretPath: (path) => path === 'secrets', screenPath: () => undefined }, NO_IMPORTS));
    expect(p.leftOut).toBe(1);
    expect(p.subsystems.map((s) => s.path)).toEqual(['.', 'a', 'b']);
    expect(JSON.stringify(p)).not.toContain('secrets');
  });

  it('is Unknown where the tree cannot be listed', () => {
    const p = deriveSubsystemPartition(null, ADMIT_ALL, GRAPH, 'the pinned tree could not be listed (missing-object)');
    expect(p).toEqual({ format: 'polaris-dossier-subsystem-partition/1', state: 'unknown', rules: [{ rule: 'subsystem-partition', ruleVersion: 1 }, { rule: 'subsystem-centrality', ruleVersion: 1 }], why: 'the pinned tree could not be listed (missing-object)' });
  });
});

describe('rule subsystem-centrality version 1', () => {
  it('ranks the fixture graph with literal centralities and ranks', () => {
    const p = derived(deriveSubsystemPartition(MONOREPO, ADMIT_ALL, GRAPH));
    expect(p.ranking).toBe('derived');
    expect(p.subsystems.map((s) => [s.path, s.centrality, s.rank])).toEqual([['.', 0, 3], ['libs/cli', 1, 2], ['libs/core', 2, 1], ['libs/web', 0, 4]]);
    expect(subsystemsInRankOrder(p).map((s) => s.path)).toEqual(['libs/core', 'libs/cli', '.', 'libs/web']);
  });

  it('counts distinct importing subsystems, never an edge within one subsystem', () => {
    const edges = [...(GRAPH as Extract<SubsystemImports, { state: 'derived' }>).edges,
      { from: 'libs/web/package.json', to: 'libs/core/package.json' }, { from: 'libs/core/package.json', to: 'libs/core/package.json' },
      { from: 'libs/core/examples/demo/package.json', to: 'libs/core/package.json' }];
    const p = derived(deriveSubsystemPartition(MONOREPO, ADMIT_ALL, { state: 'derived', scanned: 6, edges }));
    expect(p.subsystems.map((s) => s.centrality)).toEqual([0, 1, 2, 0]);
  });

  it('counts no edge with an end under a left-out directory', () => {
    const p = derived(deriveSubsystemPartition(MONOREPO, withholding('path'), GRAPH));
    // web is left out: its two edges are not counted, so core has one dependent (cli) and cli none.
    expect(p.subsystems.map((s) => [s.path, s.centrality, s.rank])).toEqual([['.', 0, 2], ['libs/cli', 0, 3], ['libs/core', 1, 1]]);
  });

  it('is Unknown, never 0, without import facts or with none scanned', () => {
    for (const imports of [NO_IMPORTS, { state: 'derived', scanned: 0, edges: [] } as SubsystemImports]) {
      const p = derived(deriveSubsystemPartition(MONOREPO, ADMIT_ALL, imports));
      expect(p.ranking).toBe('unknown');
      expect(p.subsystems.map((s) => [s.centrality, s.rank])).toEqual([[null, null], [null, null], [null, null], [null, null]]);
      expect(subsystemsInRankOrder(p).map((s) => s.path)).toEqual(['.', 'libs/cli', 'libs/core', 'libs/web']);
    }
  });
});
