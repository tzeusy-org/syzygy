import { describe, expect, it } from 'vitest';
import { deriveSubsystemPartition, subsystemOf, subsystemsInRankOrder, type DerivedSubsystemPartition, type SubsystemImports } from './subsystem-partition.js';

// syzygy-fnry.10 with syzygy-3efd.49 (REQ-polaris-generation-034 version 2.99): rules subsystem-partition and subsystem-centrality version
// 1. Every expected basis, identity, path, rule, centrality and rank is a literal from the specification's scenarios or worked by hand
// before the code ran.

const WORDS = 'manifest: 2 to 500 outer unit directories; top-level: otherwise, more than 2000 blobs and 2 to 500 top-level directories; whole: otherwise';
const blob = (path: string, mode = '100644'): { path: string; mode: string } => ({ path, mode });
const NO_SECRET = (): boolean => false;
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

describe('rule subsystem-partition version 1', () => {
  it('partitions a workspace monorepo into its packages, the nested one inside its outer package, the rest in the root', () => {
    const p = derived(deriveSubsystemPartition(MONOREPO, NO_SECRET, NO_IMPORTS));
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
    const p = derived(deriveSubsystemPartition(['package.json', 'README.md', 'index.js', 'test.js'].map((x) => blob(x)), NO_SECRET, NO_IMPORTS));
    expect(p.basis).toBe('whole');
    expect(p.subsystems.map((s) => [s.id, s.path])).toEqual([['subsystem-1', '.']]);
  });

  it('needs two outer unit directories: one package directory is the whole tree', () => {
    const p = derived(deriveSubsystemPartition(['libs/a/package.json', 'libs/a/index.ts', 'README.md'].map((x) => blob(x)), NO_SECRET, NO_IMPORTS));
    expect(p.basis).toBe('whole');
    expect(p.subsystems.map((s) => s.path)).toEqual(['.']);
  });

  it('has no root subsystem where every blob lies in a unit directory', () => {
    const p = derived(deriveSubsystemPartition(['a/package.json', 'b/Cargo.toml', 'b/package.json'].map((x) => blob(x)), NO_SECRET, NO_IMPORTS));
    expect(p.subsystems.map((s) => [s.id, s.path, s.rules])).toEqual([
      ['subsystem-1', 'a', ['npm-package-manifest']],
      ['subsystem-2', 'b', ['npm-package-manifest', 'cargo-manifest']],
    ]);
  });

  it('falls to top-level directories past 2000 blobs with fewer than two unit directories', () => {
    const tree = [...Array.from({ length: 1999 }, (_, i) => blob(`src/f${i}.c`)), blob('lib/x.c'), blob('Makefile')];
    const p = derived(deriveSubsystemPartition(tree, NO_SECRET, NO_IMPORTS));
    expect(p.basis).toBe('top-level');
    expect(p.subsystems.map((s) => [s.id, s.path, s.rules])).toEqual([['subsystem-1', '.', []], ['subsystem-2', 'lib', []], ['subsystem-3', 'src', []]]);
    // At exactly 2000 blobs the bound does not hold.
    expect(derived(deriveSubsystemPartition(tree.slice(1), NO_SECRET, NO_IMPORTS)).basis).toBe('whole');
  });

  it('takes 500 outer unit directories under manifest and 501 under another basis', () => {
    const dirs = (n: number) => Array.from({ length: n }, (_, i) => blob(`p${String(i).padStart(3, '0')}/package.json`));
    expect(derived(deriveSubsystemPartition(dirs(500), NO_SECRET, NO_IMPORTS)).basis).toBe('manifest');
    expect(derived(deriveSubsystemPartition(dirs(500), NO_SECRET, NO_IMPORTS)).subsystems.length).toBe(500);
    expect(derived(deriveSubsystemPartition(dirs(501), NO_SECRET, NO_IMPORTS)).basis).toBe('whole');
  });

  it('leaves out and counts a unit a secret detector matches, naming it nowhere', () => {
    const tree = ['a/package.json', 'b/package.json', 'secrets/package.json'].map((x) => blob(x));
    const p = derived(deriveSubsystemPartition(tree, (path) => path === 'secrets', NO_IMPORTS));
    expect(p.leftOut).toBe(1);
    expect(p.subsystems.map((s) => s.path)).toEqual(['.', 'a', 'b']);
    expect(JSON.stringify(p)).not.toContain('secrets');
  });

  it('is Unknown where the tree cannot be listed', () => {
    const p = deriveSubsystemPartition(null, NO_SECRET, GRAPH, 'the pinned tree could not be listed (missing-object)');
    expect(p).toEqual({ format: 'polaris-dossier-subsystem-partition/1', state: 'unknown', rules: [{ rule: 'subsystem-partition', ruleVersion: 1 }, { rule: 'subsystem-centrality', ruleVersion: 1 }], why: 'the pinned tree could not be listed (missing-object)' });
  });
});

describe('rule subsystem-centrality version 1', () => {
  it('ranks the fixture graph with literal centralities and ranks', () => {
    const p = derived(deriveSubsystemPartition(MONOREPO, NO_SECRET, GRAPH));
    expect(p.ranking).toBe('derived');
    expect(p.subsystems.map((s) => [s.path, s.centrality, s.rank])).toEqual([['.', 0, 3], ['libs/cli', 1, 2], ['libs/core', 2, 1], ['libs/web', 0, 4]]);
    expect(subsystemsInRankOrder(p).map((s) => s.path)).toEqual(['libs/core', 'libs/cli', '.', 'libs/web']);
  });

  it('counts distinct importing subsystems, never an edge within one subsystem', () => {
    const edges = [...(GRAPH as Extract<SubsystemImports, { state: 'derived' }>).edges,
      { from: 'libs/web/package.json', to: 'libs/core/package.json' }, { from: 'libs/core/package.json', to: 'libs/core/package.json' },
      { from: 'libs/core/examples/demo/package.json', to: 'libs/core/package.json' }];
    const p = derived(deriveSubsystemPartition(MONOREPO, NO_SECRET, { state: 'derived', scanned: 6, edges }));
    expect(p.subsystems.map((s) => s.centrality)).toEqual([0, 1, 2, 0]);
  });

  it('is Unknown, never 0, without import facts or with none scanned', () => {
    for (const imports of [NO_IMPORTS, { state: 'derived', scanned: 0, edges: [] } as SubsystemImports]) {
      const p = derived(deriveSubsystemPartition(MONOREPO, NO_SECRET, imports));
      expect(p.ranking).toBe('unknown');
      expect(p.subsystems.map((s) => [s.centrality, s.rank])).toEqual([[null, null], [null, null], [null, null], [null, null]]);
      expect(subsystemsInRankOrder(p).map((s) => s.path)).toEqual(['.', 'libs/cli', 'libs/core', 'libs/web']);
    }
  });
});
