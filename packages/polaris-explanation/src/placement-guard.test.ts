// The placement of polaris-explanation 0.2.0 (`design.md`, "Where it lives"; `tasks.md`, AC-9), pinned in the manner of
// packages/test-kit/src/workspace-reach.test.ts and packages/support/src/support-purity.test.ts:
//
//   - the core (this package) imports @syzygy/support and its own modules only, and uses no file, network, clock or process:
//     every global it names is on an allowlist, and it uses no meta-property;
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

/** The names a source text refers to but does not declare, by the parser, so a comment, a string, a property name or a
 * re-export never counts; and every meta-property (`import.meta`, `new.target`) it uses. A free name is a global or a binding of
 * the host: the core may use only those on its allowlist below. */
function freeNamesOf(name: string, text: string): { readonly free: string[]; readonly metaProperties: string[] } {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
  const declared = new Set<string>();
  const referenced = new Set<string>();
  const metaProperties: string[] = [];
  const bind = (node: ts.Node | undefined): void => {
    if (node === undefined) return;
    if (ts.isIdentifier(node)) declared.add(node.text);
    else if (ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node)) {
      for (const element of node.elements) if (!ts.isOmittedExpression(element)) bind(element.name);
    }
  };
  const visit = (node: ts.Node): void => {
    if (ts.isMetaProperty(node)) metaProperties.push(node.getText(file));
    if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node)) bind(node.name);
    if ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node)
      || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node) || ts.isTypeParameterDeclaration(node)
      || ts.isImportClause(node) || ts.isImportSpecifier(node) || ts.isNamespaceImport(node) || ts.isImportEqualsDeclaration(node)) && node.name !== undefined) {
      bind(node.name);
    }
    if (ts.isIdentifier(node)) {
      const parent = node.parent;
      const named = (ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isQualifiedName(parent) && parent.right === node)
        || ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent)
          || ts.isMethodSignature(parent) || ts.isGetAccessor(parent) || ts.isSetAccessor(parent) || ts.isEnumMember(parent)) && parent.name === node)
        || (ts.isBindingElement(parent) && parent.propertyName === node)
        || ((ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)) && parent.propertyName === node)
        || (ts.isExportSpecifier(parent) && ts.isExportDeclaration(parent.parent.parent) && parent.parent.parent.moduleSpecifier !== undefined)
        || ts.isMetaProperty(parent) || ts.isLabeledStatement(parent) || ts.isBreakOrContinueStatement(parent);
      if (!named) referenced.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { free: [...referenced].filter((free) => !declared.has(free)).sort(), metaProperties };
}

const coreModules = (): string[] => productModules().filter((module) => module.startsWith(`${CORE}/`));

/** The only globals the core may name, in the manner of support-purity.test.ts's allowlist: pure built-in values (`Array`,
 * `Boolean`, `JSON`, `Map`, `Math`, `Number`, `Object`, `Set`, `String`, `Uint8Array`, `undefined`) and type-level names
 * (`Exclude`, `Generator`, `Iterable`, `Pick`, `Readonly`, `ReadonlyMap`, `ReadonlySet`, `Record`, `RegExpExecArray`, `ReturnType`, and `const`
 * of `as const`). Any other free name — the clock (`Date`), the process
 * (`process`, `global`, `globalThis`, `self`, `window`), a loader (`require`, `eval`, `Function`), the network (`fetch`,
 * `WebSocket`), a timer, `crypto`, `Buffer`, `console`, `performance` — is not on it. */
const ALLOWED_GLOBALS = new Set(['Array', 'Boolean', 'Exclude', 'Iterable', 'JSON', 'Map', 'Math', 'Number', 'Object', 'Readonly', 'Record',
  'Set', 'String', 'Uint8Array', 'const', 'undefined',
  // Type names only, erased at build: publication's reader and admission (syzygy-x0j4.4.3).
  'Generator', 'Pick', 'ReadonlyMap', 'ReadonlySet', 'RegExpExecArray', 'ReturnType']);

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

  it('names no global outside its allowlist: no clock, process, network, loader, timer or global object', () => {
    const used = coreModules().flatMap((module) => freeNamesOf(module, readModule(module)).free.filter((name) => !ALLOWED_GLOBALS.has(name)).map((name) => `${module}: ${name}`));
    expect(used).toEqual([]);
  });

  it('uses no meta-property (import.meta, new.target)', () => {
    expect(coreModules().flatMap((module) => freeNamesOf(module, readModule(module)).metaProperties.map((meta) => `${module}: ${meta}`))).toEqual([]);
  });

  it('reads a free name as free, and a property name, a re-export or a local as not', () => {
    const scan = freeNamesOf('probe.ts', "import { a } from './a.js';\nexport { b } from './b.js';\nconst c = (d: number) => a(d).global + c.length;\nexport const leak = () => (global as unknown as Record<string, unknown>)['pro' + 'cess'];\nexport const where = import.meta.url;\n");
    expect(scan).toEqual({ free: ['Record', 'global'], metaProperties: ['import.meta'] });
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
