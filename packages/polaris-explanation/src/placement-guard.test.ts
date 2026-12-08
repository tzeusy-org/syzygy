// The placement of polaris-explanation 0.2.0 (`design.md`, "Where it lives"; `tasks.md`, AC-9), pinned in the manner of
// packages/test-kit/src/workspace-reach.test.ts and packages/support/src/support-purity.test.ts:
//
//   - the core (this package) imports @syzygy/support and its own modules only, and uses no file, network, clock or process;
//   - nothing imports the core but the explain command (apps/syzygy/src/explain/), so Capability 1, the Three-Surface POC, the
//     PWB pipeline and http-host do not;
//   - the command reaches nothing of the daemon (apps/syzygy/src/daemon.ts, cap1-*, http-host) nor of the POC, and the daemon
//     entry reaches nothing of the command or the core; they share a binary, not a code path. The two helpers the binary's
//     entries share, the argument reader (argv.ts) and the link resolver (path-intent.ts), are neither's;
//   - the dispatcher (apps/syzygy/src/main.ts) is the one module that names both, and imports neither statically.
//
// Every module is read from the tree: each import, re-export, `import x = require()` and `import()` by the TypeScript parser,
// each specifier resolved as Node resolves it under the `source` condition (workspace-reach.testkit.ts).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { ROOT, reach, readModule, resolve } from '../../test-kit/src/workspace-reach.testkit.js';

const CORE = 'packages/polaris-explanation/src';
const COMMAND = 'apps/syzygy/src/explain';
const DISPATCHER = 'apps/syzygy/src/main.ts';
const DAEMON_ENTRY = 'apps/syzygy/src/daemon.ts';
const COMMAND_ENTRY = `${COMMAND}/main.ts`;

const isTest = (file: string): boolean => /\.test\.[cm]?tsx?$/u.test(file) || /\.testkit\.[cm]?tsx?$/u.test(file);

/** Every non-test source module under each workspace's src/, as repository-relative paths. */
function productModules(): string[] {
  const found: string[] = [];
  for (const parent of ['apps', 'packages']) {
    for (const name of readdirSync(join(ROOT, parent)).sort()) {
      let files: string[];
      try {
        files = readdirSync(join(ROOT, parent, name, 'src'), { recursive: true, encoding: 'utf8' });
      } catch {
        continue;
      }
      for (const file of files) {
        const path = `${parent}/${name}/src/${file.split('\\').join('/')}`;
        if (/\.[cm]?tsx?$/u.test(path) && !path.endsWith('.d.ts') && !isTest(path)) found.push(path);
      }
    }
  }
  return found.sort();
}

interface Reference { readonly specifier: string; readonly form: 'static' | 'dynamic' }

/** Every module reference of a source text, by the TypeScript parser. */
function referencesOf(name: string, text: string): Reference[] {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
  const found: Reference[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
      found.push({ specifier: node.moduleSpecifier.text, form: 'static' });
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) && ts.isStringLiteral(node.moduleReference.expression)) {
      found.push({ specifier: node.moduleReference.expression.text, form: 'static' });
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      found.push({ specifier: argument !== undefined && ts.isStringLiteralLike(argument) ? argument.text : `<computed: ${node.getText(file)}>`, form: 'dynamic' });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const specifiersOf = (module: string): string[] => referencesOf(module, readModule(module)).map((reference) => reference.specifier);

/** Every identifier of a source text, by the parser, so a comment or a string never counts. */
function identifiersOf(name: string, text: string): Set<string> {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
  const found = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) found.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const coreModules = (): string[] => productModules().filter((module) => module.startsWith(`${CORE}/`));

/** Names a pure module may not use: the clock, the process, the network, a loader, the global object, a timer. */
const IMPURE = ['Date', 'process', 'fetch', 'require', 'eval', 'Function', 'globalThis', 'setTimeout', 'setInterval', 'setImmediate',
  'performance', 'WebSocket', 'XMLHttpRequest', 'crypto', 'Buffer', 'console', 'random'];

describe('the core is pure and imports @syzygy/support alone', () => {
  it('scans every source module of the core, not an empty list', () => {
    expect(coreModules()).toEqual(expect.arrayContaining([`${CORE}/index.ts`, `${CORE}/run-record.ts`, `${CORE}/source-preparation.ts`]));
  });

  it('names no module but @syzygy/support and its own siblings, and loads none dynamically', () => {
    const outside = coreModules().flatMap((module) => referencesOf(module, readModule(module))
      .filter((reference) => reference.form === 'dynamic' || !(reference.specifier === '@syzygy/support' || /^\.\/[a-z0-9-]+\.js$/u.test(reference.specifier)))
      .map((reference) => `${module}: ${reference.form} ${reference.specifier}`));
    expect(outside).toEqual([]);
  });

  it('uses no clock, process, network, loader, timer or global object', () => {
    const used = coreModules().flatMap((module) => [...identifiersOf(module, readModule(module))].filter((name) => IMPURE.includes(name)).map((name) => `${module}: ${name}`));
    expect(used).toEqual([]);
  });

  it('declares @syzygy/support as its one dependency', () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'packages/polaris-explanation/package.json'), 'utf8')) as Record<string, unknown>;
    expect([manifest['dependencies'], manifest['devDependencies'], manifest['peerDependencies'], manifest['optionalDependencies']])
      .toEqual([{ '@syzygy/support': '0.0.0' }, undefined, undefined, undefined]);
  });
});

describe('nothing imports the core but the explain command', () => {
  it('finds the command among the importers, and no module outside the core and the command', () => {
    const importers = productModules().filter((module) => !module.startsWith(`${CORE}/`))
      .filter((module) => specifiersOf(module).some((specifier) => resolve(module, specifier)?.startsWith(`${CORE}/`)));
    expect(importers.length).toBeGreaterThan(0);
    expect(importers.filter((module) => !module.startsWith(`${COMMAND}/`))).toEqual([]);
  });

  it('leaves no workspace specifier of the product modules unresolved, so the census above misses no edge', () => {
    const unresolved = productModules().flatMap((module) => specifiersOf(module)
      .filter((specifier) => resolve(module, specifier) === undefined).map((specifier) => `${module}: ${specifier}`));
    expect(unresolved).toEqual([]);
  });
});

describe('the command and the daemon share a binary, not a code path', () => {
  const OLDER = /^(?:packages\/(?:cap1-[a-z-]+|http-host|three-surface-poc-core)|apps\/three-surface-poc)\//u;

  it("the command's reach holds the core and nothing of the daemon, Capability 1, http-host or the POC", () => {
    const { reachable, unresolved } = reach(COMMAND_ENTRY, specifiersOf);
    expect(unresolved).toEqual([]);
    expect(reachable).toEqual(expect.arrayContaining([`${CORE}/index.ts`, `${COMMAND}/command.ts`]));
    expect(reachable.filter((module) => module === DAEMON_ENTRY || module === DISPATCHER || OLDER.test(module))).toEqual([]);
  });

  it("the daemon entry's reach holds nothing of the command or the core", () => {
    const { reachable, unresolved } = reach(DAEMON_ENTRY, specifiersOf);
    expect(unresolved).toEqual([]);
    expect(reachable).toEqual(expect.arrayContaining(['packages/cap1-daemon/src/index.ts']));
    expect(reachable.filter((module) => module.startsWith(`${COMMAND}/`) || module.startsWith(`${CORE}/`) || module === DISPATCHER)).toEqual([]);
  });

  it('the dispatcher imports neither statically, and loads exactly the two entries by literal name', () => {
    const references = referencesOf(DISPATCHER, readModule(DISPATCHER));
    expect(references).toEqual([
      { specifier: './explain/main.js', form: 'dynamic' },
      { specifier: './daemon.js', form: 'dynamic' },
    ]);
    expect(references.map((reference) => resolve(DISPATCHER, reference.specifier))).toEqual([COMMAND_ENTRY, DAEMON_ENTRY]);
  });
});
