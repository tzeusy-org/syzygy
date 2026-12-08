// The placement of polaris-explanation 0.2.0 (`design.md`, "Where it lives"; `tasks.md`, AC-9), pinned in the manner of
// packages/test-kit/src/workspace-reach.test.ts and packages/support/src/support-purity.test.ts:
//
//   - the core (this package) imports @syzygy/support and its own modules only, and uses no file, network, clock or process:
//     every global it names is on an allowlist, and it uses no meta-property;
//   - nothing imports the core but the explain command (apps/syzygy/src/explain/), so Capability 1, the Three-Surface POC, the
//     PWB pipeline and http-host do not;
//   - the command reaches nothing of the daemon (apps/syzygy/src/daemon.ts, cap1-*, http-host) nor of the POC but the one entry
//     `@syzygy/three-surface-poc-core/screening`, through which it supplies the maintained secret detectors (design A-445),
//     named by one module (apps/syzygy/src/explain/screening-policy.ts) and read past only as that entry; and the daemon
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

/** Whether an identifier is a name rather than a reference: a member name, a declared property or method, a property key of a
 * binding, the source side of an import or export specifier, a re-export from another module, a label, or `meta` of
 * `import.meta`. */
function isNameNotReference(node: ts.Identifier): boolean {
  const parent = node.parent;
  return (ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isQualifiedName(parent) && parent.right === node)
    || ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent)
      || ts.isMethodSignature(parent) || ts.isGetAccessor(parent) || ts.isSetAccessor(parent) || ts.isEnumMember(parent)) && parent.name === node)
    || (ts.isBindingElement(parent) && parent.propertyName === node)
    || ((ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent)) && parent.propertyName === node)
    || (ts.isExportSpecifier(parent) && ts.isExportDeclaration(parent.parent.parent) && parent.parent.parent.moduleSpecifier !== undefined)
    || ts.isMetaProperty(parent) || ts.isLabeledStatement(parent) || ts.isBreakOrContinueStatement(parent);
}

const GUARD_ROOT = '/pex-guard/';

/**
 * Every global a set of modules uses in a value position, resolved by the TypeScript checker scope by scope, and every
 * meta-property (`import.meta`, `new.target`) they use. A global is a reference whose symbol is declared in none of the modules
 * (an import is a declaration of its module, checked by the import rule instead), or that resolves to nothing. A global used as
 * the object of a member access is reported with the member (`Math.max`); with a computed member, as `Name[]`; otherwise by
 * itself (`Set` of `new Set()`). A shorthand property (`{ process }`) is resolved as the value it reads. Type positions are not
 * values: they erase, so they are not reported.
 */
function globalUsesOf(sources: ReadonlyMap<string, string>): { readonly uses: string[]; readonly metaProperties: string[] } {
  const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, noResolve: true, noEmit: true, types: [], strict: true };
  const host = ts.createCompilerHost(options, true);
  const files = new Map([...sources].map(([name, text]) => [`${GUARD_ROOT}${name}`, text]));
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreate) => {
    const text = files.get(fileName);
    return text === undefined ? getSourceFile(fileName, languageVersion, onError, shouldCreate) : ts.createSourceFile(fileName, text, languageVersion, true);
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (fileName) => files.has(fileName) || fileExists(fileName);
  const program = ts.createProgram([...files.keys()], options, host);
  const checker = program.getTypeChecker();
  const uses = new Set<string>();
  const metaProperties: string[] = [];
  for (const fileName of files.keys()) {
    const file = program.getSourceFile(fileName);
    if (file === undefined) throw new Error(`the guard's program lost ${fileName}`);
    const module = fileName.slice(GUARD_ROOT.length);
    const visit = (node: ts.Node): void => {
      if (ts.isMetaProperty(node)) metaProperties.push(`${module}: ${node.getText(file)}`);
      if (ts.isIdentifier(node) && !isNameNotReference(node) && !ts.isPartOfTypeNode(node)) {
        const symbol = ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node
          ? checker.getShorthandAssignmentValueSymbol(node.parent)
          : checker.getSymbolAtLocation(node);
        const local = symbol !== undefined && (symbol.declarations ?? []).some((declaration) => files.has(declaration.getSourceFile().fileName));
        if (!local) {
          const parent = node.parent;
          const use = ts.isPropertyAccessExpression(parent) && parent.expression === node ? `${node.text}.${parent.name.text}`
            : ts.isElementAccessExpression(parent) && parent.expression === node ? `${node.text}[]` : node.text;
          uses.add(`${module}: ${use}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return { uses: [...uses].sort(), metaProperties };
}

const coreModules = (): string[] => productModules().filter((module) => module.startsWith(`${CORE}/`));

/** The core's own modules, by path, with their text. */
const coreSources = (): Map<string, string> => new Map(coreModules().map((module) => [module, readModule(module)]));

/**
 * The only globals the core may use as values, in the manner of support-purity.test.ts's allowlist, each in the form it is
 * used: a pure constructor or conversion by itself, a namespace only by the member named. `Math.random`, a bare `Math` or
 * `Math[...]`, the clock (`Date`), the process (`process`, `global`, `globalThis`, `self`, `window`), a loader (`require`,
 * `eval`, `Function`), the network (`fetch`, `WebSocket`), a timer, `crypto`, `Buffer`, `console` and `performance` are not on
 * it. Type names are not listed: types erase. A new entry is a reviewed edit of this list.
 */
const ALLOWED_GLOBALS = new Set([
  'Boolean', 'Map', 'Set', 'String', 'undefined',
  'Array.isArray', 'JSON.parse', 'JSON.stringify', 'Math.max', 'Number.isInteger', 'Object.fromEntries', 'Object.keys',
  // Publication's reader and admission (syzygy-x0j4.4.3): pure parsing and conversion.
  'Number.parseFloat', 'Number.parseInt', 'Object.entries', 'String.fromCodePoint', 'Uint8Array.from',
]);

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

  it('uses no global outside its allowlist: no clock, process, network, loader, timer, random source or global object', () => {
    const used = globalUsesOf(coreSources()).uses.filter((use) => !ALLOWED_GLOBALS.has(use.slice(use.indexOf(': ') + 2)));
    expect(used).toEqual([]);
  });

  it('lists no global the core does not use, so the allowlist stays the reviewed minimum', () => {
    const used = new Set(globalUsesOf(coreSources()).uses.map((use) => use.slice(use.indexOf(': ') + 2)));
    expect([...ALLOWED_GLOBALS].filter((name) => !used.has(name))).toEqual([]);
  });

  it('uses no meta-property (import.meta, new.target)', () => {
    expect(globalUsesOf(coreSources()).metaProperties).toEqual([]);
  });

  it('resolves names scope by scope: a local shadows a global only where it is in scope', () => {
    const scan = globalUsesOf(new Map([
      ['a.ts', "import { b } from './b.js';\nexport { c } from './c.js';\nconst d = (e: number) => b(e).global + d.length;\n"
        + "export const leak = () => (global as unknown as Record<string, unknown>)['pro' + 'cess'];\nexport const where = import.meta.url;\n"
        + "export const shadow = (process: string) => process.length;\nexport const reads = () => process.env;\n"
        + "export const roll = (): number => Math.random() + Math.max(1, 2);\nexport const bare = Math;\nexport const computed = JSON['parse'];\n"
        + "export const short = () => ({ process }).process;\nexport const made = new Set<string>();\n"],
      ['b.ts', 'export const b = (n: number) => ({ global: n });\n'],
    ]));
    expect(scan).toEqual({
      uses: ['a.ts: JSON[]', 'a.ts: Math', 'a.ts: Math.max', 'a.ts: Math.random', 'a.ts: Set', 'a.ts: global', 'a.ts: process', 'a.ts: process.env'],
      metaProperties: ['a.ts: import.meta'],
    });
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

  const SCREENING_ENTRY = '@syzygy/three-surface-poc-core/screening';
  /** The command's references, with the screening entry taken as a leaf: what lies past it is the POC's, not the command's. */
  const commandSpecifiers = (module: string): string[] =>
    module.startsWith('packages/three-surface-poc-core/') ? [] : specifiersOf(module);

  it('names the POC only by its screening entry, from the one policy module', () => {
    const naming = productModules()
      .filter((module) => module.startsWith(`${COMMAND}/`))
      .flatMap((module) => specifiersOf(module).filter((specifier) => specifier.startsWith('@syzygy/three-surface-poc-core')).map((specifier) => `${module} ${specifier}`));
    expect(naming).toEqual([`${COMMAND}/screening-policy.ts ${SCREENING_ENTRY}`]);
    expect(resolve(`${COMMAND}/screening-policy.ts`, SCREENING_ENTRY)).toBe('packages/three-surface-poc-core/src/screening.ts');
  });

  it("the command's reach holds the core and nothing of the daemon, Capability 1, http-host or the POC past the screening entry", () => {
    const { reachable, unresolved } = reach(COMMAND_ENTRY, commandSpecifiers);
    expect(reachable).toContain('packages/three-surface-poc-core/src/screening.ts');
    expect(unresolved).toEqual([]);
    expect(reachable).toEqual(expect.arrayContaining([`${CORE}/index.ts`, `${COMMAND}/command.ts`]));
    expect(reachable.filter((module) => module === DAEMON_ENTRY || module === DISPATCHER || (OLDER.test(module) && module !== 'packages/three-surface-poc-core/src/screening.ts'))).toEqual([]);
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
