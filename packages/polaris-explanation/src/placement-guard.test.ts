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
import { createHash } from 'node:crypto';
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
function globalUsesOf(sources: ReadonlyMap<string, string>): {
  readonly uses: string[];
  readonly metaProperties: string[];
  readonly reflective: string[];
  /** Each allowlisted site the scan met, with how many times. */
  readonly keyed: ReadonlyMap<string, number>;
} {
  const options: ts.CompilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, noEmit: true, types: [], strict: true };
  const host = ts.createCompilerHost(options, true);
  const files = new Map([...sources].map(([name, text]) => [`${GUARD_ROOT}${name}`, text]));
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreate) => {
    const text = files.get(fileName);
    return text === undefined ? getSourceFile(fileName, languageVersion, onError, shouldCreate) : ts.createSourceFile(fileName, text, languageVersion, true);
  };
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (fileName) => files.has(fileName) || fileExists(fileName);
  // A sibling (`./name.js`) resolves to the scanned module, so the checker types what crosses module lines; any other
  // specifier resolves to nothing and reads as `any`, which the reflective rule treats as open.
  host.resolveModuleNames = (specifiers, containingFile) => specifiers.map((specifier) => {
    const candidate = `${containingFile.slice(0, containingFile.lastIndexOf('/') + 1)}${specifier.replace(/^\.\//u, '').replace(/\.js$/u, '.ts')}`;
    return specifier.startsWith('./') && files.has(candidate) ? { resolvedFileName: candidate, extension: ts.Extension.Ts } : undefined;
  });
  const program = ts.createProgram([...files.keys()], options, host);
  const checker = program.getTypeChecker();
  const uses = new Set<string>();
  const metaProperties: string[] = [];
  const reflective: string[] = [];
  // The global `Function` type has no call signature, yet a value of it can be called: it is callable too.
  const callable = (type: ts.Type): boolean => (type.isUnion() ? type.types : [type])
    .some((part) => part.getCallSignatures().length > 0 || part.getConstructSignatures().length > 0
      || part.getSymbol()?.getName() === 'Function');
  /** A key written as a literal: the only key the guard reads, since a type predicate, an assertion function or a cast can
   * type any other key as a literal it does not hold at run time (four review rounds found such routes). */
  const literalKey = (key: ts.Expression): key is ts.StringLiteralLike | ts.NumericLiteral => ts.isStringLiteralLike(key) || ts.isNumericLiteral(key);
  const allowed = new Map<string, number>();
  for (const fileName of files.keys()) {
    const file = program.getSourceFile(fileName);
    if (file === undefined) throw new Error(`the guard's program lost ${fileName}`);
    const module = fileName.slice(GUARD_ROOT.length);
    /** Refuses a read by a key not written as a literal, unless the site is on the reviewed allowlist (by module and text). */
    const refuse = (node: ts.Node, shown: string): void => {
      const site = `${module}: ${node.getText(file)}`;
      if (KEYED_SITES.has(site)) allowed.set(site, (allowed.get(site) ?? 0) + 1);
      else reflective.push(`${module}: ${shown} (a key not written as a literal)`);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isMetaProperty(node)) metaProperties.push(`${module}: ${node.getText(file)}`);
      // A reflective member reaches a constructor or a prototype, and through it the global object or a loader, whatever the
      // expression it is read from: `(() => 0).constructor('return process')()`. So may any key not written as a literal.
      if (ts.isPropertyAccessExpression(node) && REFLECTIVE_MEMBERS.has(node.name.text)) reflective.push(`${module}: .${node.name.text}`);
      // A member named in an object literal or a binding pattern reads or writes that member when the literal is an assignment's
      // target, or the pattern destructures: `({ constructor: F } = f)`, `const { 'constructor': F } = f`, `({ constructor }) => …`.
      const name = ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node) ? node.name
        : ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent) ? node.propertyName ?? (ts.isIdentifier(node.name) ? node.name : undefined)
          : undefined;
      if (name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) && REFLECTIVE_MEMBERS.has(name.text)) {
        reflective.push(`${module}: { ${name.text} }`);
      }
      // A computed name is read only when written as a literal, and never a reflective one: `{ [k]: F } = f`, in a pattern or an
      // assignment target, reads whatever `k` holds at run time.
      if (ts.isComputedPropertyName(node)) {
        const key = node.expression;
        if (!literalKey(key)) refuse(node, `{ [${key.getText(file)}] }`);
        else if (REFLECTIVE_MEMBERS.has(key.text)) reflective.push(`${module}: { [${JSON.stringify(key.text)}] }`);
      }
      // An element is read only by a key written as a literal, and never a reflective one, whatever the receiver: a number key
      // can hold a string at run time as well as any other (`(f as unknown as Function[])[k]`).
      if (ts.isElementAccessExpression(node)) {
        const key = node.argumentExpression;
        if (!literalKey(key)) refuse(node, `[${key.getText(file)}]`);
        else if (REFLECTIVE_MEMBERS.has(key.text)) reflective.push(`${module}: [${JSON.stringify(key.text)}]`);
      }
      // A keyed helper called with a reflective name written as a literal (x0j4.22): the helper refuses one at run time, and the
      // guard refuses it in the text too, so no such read stands in the tree as if reviewed. The callee is resolved to its
      // declaration, so an alias or a namespace import of keyed.ts is found and a local function of the same name is not.
      if (ts.isCallExpression(node) && node.arguments.length >= 2) {
        const callee = node.expression;
        const named = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
        const symbol = checker.getSymbolAtLocation(named);
        const target = symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0 ? checker.getAliasedSymbol(symbol) : symbol;
        const declared = target?.declarations?.[0]?.getSourceFile().fileName;
        const key = node.arguments[1]!;
        if (declared === `${GUARD_ROOT}${KEYED_MODULE}` && KEYED_HELPERS.has(target!.getName()) && literalKey(key) && REFLECTIVE_MEMBERS.has(key.text)) {
          reflective.push(`${module}: ${callee.getText(file)}(…, ${JSON.stringify(key.text)})`);
        }
      }
      // A cast to a callable type would let such a read be called after all.
      if ((ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) && callable(checker.getTypeFromTypeNode(node.type))) {
        reflective.push(`${module}: as ${node.type.getText(file)}`);
      }
      // A cast to a string-literal type makes the checker bound a key it does not hold: `('constr' + 'uctor') as 'x'` is typed
      // `'x'` and reads `constructor`. Such a cast is allowed only where the operand's own type is already one of the literals.
      if ((ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) && !ts.isConstTypeReference(node.type)) {
        const target = checker.getTypeFromTypeNode(node.type);
        const literals = new Set((target.isUnion() ? target.types : [target]).filter((part) => part.isStringLiteral()).map((part) => (part as ts.StringLiteralType).value));
        if (literals.size > 0) {
          const operand = checker.getTypeAtLocation(node.expression);
          const parts = operand.isUnion() ? operand.types : [operand];
          if (!parts.every((part) => part.isStringLiteral() && literals.has(part.value))) reflective.push(`${module}: as ${node.type.getText(file)}`);
        }
      }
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
  return { uses: [...uses].sort(), metaProperties, reflective: reflective.sort(), keyed: allowed };
}

/** Member names that reach a constructor, a prototype or an accessor table rather than data. */
const REFLECTIVE_MEMBERS: ReadonlySet<string> = new Set([
  'constructor', 'prototype', '__proto__', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
]);

/** The module every keyed read and write goes through, and its helpers that take a key. */
const KEYED_MODULE = `${CORE}/keyed.ts`;
const KEYED_HELPERS: ReadonlySet<string> = new Set(['own', 'entry', 'put']);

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
  'Array.isArray', 'JSON.parse', 'JSON.stringify', 'Object.fromEntries', 'Object.keys',
  // The session reader (syzygy-x0j4.4.5): a count is an integer.
  'Number.isInteger',
  // Publication's reader and admission (syzygy-x0j4.4.3): pure parsing and conversion.
  'Number.parseFloat', 'Number.parseInt', 'Object.entries', 'String.fromCodePoint', 'Uint8Array.from',
  // Evidence references, links and admission's value rules (syzygy-x0j4.4.4): a line number's conversion, an own-key test of a
  // literal table, and the magnitude of a skew angle.
  'Number', 'Object.hasOwn', 'Math.abs',
  // keyed.ts (syzygy-x0j4.12): a write defines an own data property, never running a setter or replacing the prototype; and an
  // exhaustive table that lacks a key its type promises is a defect, thrown.
  'Object.defineProperty', 'Error',
  // keyed.ts (syzygy-x0j4.22): a write lands only on a record whose prototype is the plain object's or none. Keyed.ts only, as
  // MODULE_GLOBALS says.
  'Object.getPrototypeOf',
  // keyed.ts (the #1226 review's N1): a write lands only on a record that owns no symbol, so never on a namespace (`JSON`,
  // `Math`) or the global object, each of which owns its `Symbol.toStringTag`. Keyed.ts only, as MODULE_GLOBALS says.
  'Object.getOwnPropertySymbols',
]);

/** Globals on the allowlist above that one module alone may use, with that module: a prototype read, or a property defined by
 * key, anywhere else would let the core reach or change what other code inherits (syzygy-x0j4.22, the #1215 review's S1). */
const MODULE_GLOBALS: ReadonlyMap<string, string> = new Map([
  ['Object.defineProperty', KEYED_MODULE],
  ['Object.getPrototypeOf', KEYED_MODULE],
  ['Object.getOwnPropertySymbols', KEYED_MODULE],
]);

/** keyed.ts's SHA-256. KEYED_SITES binds the text of its two reads, not what the module does around them, so any change to the
 * module fails the guard until a reviewed edit sets the new digest here (syzygy-x0j4.22). */
const KEYED_MODULE_SHA256 = '9d60836f7b55872fa448e5aec743169a03f681b114a9dbe9c0d403951e074c3b';

/** The reviewed sites that read by a key not written as a literal, by module and exact text, each with why it is safe: all
 * of them in keyed.ts, each reading a member only once `Object.hasOwn` has found it the value's own, so whatever the key holds at
 * run time, no inherited member (`constructor`, `__proto__`) is reached. Every other module goes through keyed.ts. */
const KEYED_SITES: ReadonlyMap<string, string> = new Map([
  [`${CORE}/keyed.ts: record[key]`, 'own(): reads the member only when Object.hasOwn(record, key)'],
  [`${CORE}/keyed.ts: table[key]`, 'entry(): reads the member only when Object.hasOwn(table, key), and throws otherwise'],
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

  it('reads no reflective member, and no member by a key not written as a literal outside its reviewed sites', () => {
    expect(globalUsesOf(coreSources()).reflective).toEqual([]);
  });

  it('uses a module-bound global only in its module (x0j4.22)', () => {
    const misplaced = globalUsesOf(coreSources()).uses.filter((use) => {
      const [module, name] = use.split(': ') as [string, string];
      return MODULE_GLOBALS.has(name) && MODULE_GLOBALS.get(name) !== module;
    });
    expect(misplaced).toEqual([]);
    expect(globalUsesOf(coreSources()).uses.filter((use) => MODULE_GLOBALS.has(use.slice(use.indexOf(': ') + 2))))
      .toEqual([...MODULE_GLOBALS].map(([name, module]) => `${module}: ${name}`).sort());
  });

  it('pins keyed.ts by its digest, so a change to it is a reviewed edit of this file (x0j4.22)', () => {
    expect(createHash('sha256').update(readModule(KEYED_MODULE)).digest('hex')).toBe(KEYED_MODULE_SHA256);
  });

  it('refuses a keyed helper called with a reflective name written as a literal, by alias or namespace too (x0j4.22)', () => {
    const scan = globalUsesOf(new Map([
      [KEYED_MODULE, 'export const own = (r: Record<string, unknown>, k: string) => (Object.hasOwn(r, k) ? r[k] : undefined);\n'
        + 'export const entry = own;\nexport const put = (r: Record<string, unknown>, k: string, v: unknown) => { void r; void k; void v; };\n'],
      [`${CORE}/user.ts`, "import { own, put as write } from './keyed.js';\nimport * as keyed from './keyed.js';\n"
        + "export const a = () => own(String as unknown as Record<string, unknown>, 'prototype');\n"
        + "export const b = (r: Record<string, unknown>) => write(r, '__proto__', 1);\n"
        + "export const c = (r: Record<string, unknown>) => keyed.entry(r, 'constructor');\n"
        + "export const d = (r: Record<string, unknown>, k: string) => [own(r, 'plain'), own(r, k), write(r, 'x', 1)];\n"
        + "const local = (r: unknown, k: string) => [r, k];\nexport const e = () => local(0, 'constructor');\n"],
    ]));
    expect(scan.reflective).toEqual([
      `${CORE}/keyed.ts: [k] (a key not written as a literal)`,
      `${CORE}/user.ts: keyed.entry(…, "constructor")`, `${CORE}/user.ts: own(…, "prototype")`, `${CORE}/user.ts: write(…, "__proto__")`,
    ]);
  });

  it('meets each reviewed keyed site exactly once, so the allowlist stays the reviewed minimum (x0j4.12)', () => {
    expect([...globalUsesOf(coreSources()).keyed].sort()).toEqual([...KEYED_SITES.keys()].sort().map((site) => [site, 1]));
  });

  it('allows a keyed site by its module and its exact text only: the same module reading by another key is refused (x0j4.12)', () => {
    const scan = globalUsesOf(new Map([[`${CORE}/keyed.ts`,
      'export const own = (record: Record<string, unknown>, key: string) => (Object.hasOwn(record, key) ? record[key] : undefined);\n'
      + 'export const table = (table: Record<string, unknown>, key: string) => (Object.hasOwn(table, key) ? table[key] : undefined);\n'
      + 'export const other = (record: Record<string, unknown>, other: string) => record[other];\n']]));
    expect(scan.reflective).toEqual([`${CORE}/keyed.ts: [other] (a key not written as a literal)`]);
    expect([...scan.keyed].sort()).toEqual([[`${CORE}/keyed.ts: record[key]`, 1], [`${CORE}/keyed.ts: table[key]`, 1]]);
  });

  it('finds every reflective route to the global object, by dot, by literal key, by unbounded key and by literal (review S3), by the key of an assignment pattern and by a cast to a literal key (recheck), by a key a predicate, an assertion or never types (M1-E review S2), and by computed destructuring, an assignment pattern and a number key (x0j4.12): every key not written as a literal', () => {
    const scan = globalUsesOf(new Map([
      ['r.ts', "export const a = () => (() => 0).constructor('return process')();\n"
        + "export const b = () => ({}).constructor.constructor('return globalThis')();\n"
        + "export const c = () => ''.constructor.constructor('return 1')();\n"
        + "export const d = (o: object) => (o as Record<string, unknown>)['__proto__'];\n"
        + "export const e = (o: Record<string, unknown>, k: string) => o[k];\n"
        + "export const f = { __proto__: null };\n"
        + "export const g = (list: number[], i: number) => list[i];\n"
        + "export const h = (o: Record<'x' | 'y', number>, k: 'x' | 'y') => o[k];\n"
        + "export const i = (o: Record<string, number>) => o['plain'];\n"
        + "export const j = (o: object) => (o as { prototype: unknown }).prototype;\n"
        + "export const k = (o: Record<string, () => void>, key: string) => o[key]();\n"
        + "export const l = (o: Record<string, unknown>, key: string) => o[key];\n"
        + "export const m = (o: Record<string, string>, key: string) => (o[key] as unknown as (s: string) => unknown)('x');\n"
        + "export const n = () => { const { constructor: F } = (() => 0); return F('return process')(); };\n"
        + "export const o = () => { const { constructor } = (() => 0); return constructor('return process')(); };\n"
        + "export const p = () => { const key = 'constructor' as const; return (() => 0)[key]('return process')(); };\n"
        + "export const q = () => { const [F] = [(() => 0)['constr' + 'uctor' as 'constructor']]; return F('return process')(); };\n"
        + "export const s = ({ constructor: F }: { constructor: unknown }) => F;\n"
        + "export const t = (key: string) => { const { [key]: F } = { a: 1 } as Record<string, unknown>; return F; };\n"
        + "export const u = (f: Function) => f;\n"
        + "export const v = (o: Record<string, Function>, k: string) => o[k];\n"
        + "export const w = () => { let F: Function | undefined; ({ 'constructor': F } = (() => 0)); return F!('return process')(); };\n"
        + "export const x = () => { let F: Function | undefined; ({ ['constructor']: F } = (() => 0)); return F!('return process')(); };\n"
        + "export const y = () => ((() => 0) as unknown as { x: Function })[('constr' + 'uctor') as 'x']!('return process')();\n"
        + "export const z = (key: string) => { let F: unknown; ({ [key]: F } = { a: 1 } as Record<string, unknown>); return F; };\n"
        + "export const aa = (kind: 'a' | 'b') => ({ x: 'a' as 'a' | 'b', y: kind as 'a' | 'b' | 'c', z: { plain: 1 } });\n"
        + "const isX = (v: string): v is 'x' => v.length > 0;\n"
        + "function assertX(v: string): asserts v is 'x' { void v; }\n"
        + "export const ab = () => { const k: string = 'constr' + 'uctor'; if (isX(k)) return ((() => 0) as unknown as { x: Function })[k]!('return process')(); return 0; };\n"
        + "export const ac = () => { const k: string = 'constr' + 'uctor'; assertX(k); return ((() => 0) as unknown as { x: Function })[k]!('return process')(); };\n"
        + "export const ad = () => { const k: 'x' = ('constr' + 'uctor') as never; return ((() => 0) as unknown as { x: Function })[k]('return process')(); };\n"
        // Honest or not, any key not written as a literal is refused (o[k], list[i]); a literal is not (o['f'], o[0]).
        + "export const ae = (o: { f: () => number; n: number }, k: 'n', i: number, list: Array<() => number>) => [o['f'], o[k], list[i], list[0]];\n"
        // Round four (review of #1208): computed destructuring and an assignment pattern by a key a predicate typed, and a number
        // key that holds a string at run time.
        + "const wrap = (f: () => number) => f as unknown as { x: Function };\n"
        + "export const af = () => { const k: string = 'constr' + 'uctor'; if (!isX(k)) return 0; const { [k]: F } = wrap(() => 0); return F('return process')(); };\n"
        + "export const ag = () => { const k: string = 'constr' + 'uctor'; let F: Function = () => 0; if (isX(k)) ({ [k]: F } = wrap(() => 0)); return F('return process')(); };\n"
        + "const isNumber = (v: unknown): v is number => v !== undefined;\n"
        + "export const ah = (fn: () => number) => { const k: unknown = 'constr' + 'uctor'; return isNumber(k) ? (fn as unknown as Function[])[k]!('return process')() : 0; };\n"
        // A computed name written as a literal is allowed, unless it is reflective.
        + "export const ai = () => ({ ['plain']: 1, [0]: 2 });\n"
        + "export const aj = () => ({ ['__proto__']: null });\n"],
    ]));
    expect(scan.reflective).toEqual([
      'r.ts: .constructor', 'r.ts: .constructor', 'r.ts: .constructor', 'r.ts: .constructor', 'r.ts: .constructor', 'r.ts: .prototype',
      'r.ts: ["__proto__"]', "r.ts: ['constr' + 'uctor' as 'constructor'] (a key not written as a literal)",
      "r.ts: [('constr' + 'uctor') as 'x'] (a key not written as a literal)", 'r.ts: [i] (a key not written as a literal)',
      'r.ts: [i] (a key not written as a literal)', 'r.ts: [k] (a key not written as a literal)',
      'r.ts: [k] (a key not written as a literal)', 'r.ts: [k] (a key not written as a literal)',
      'r.ts: [k] (a key not written as a literal)', 'r.ts: [k] (a key not written as a literal)',
      'r.ts: [k] (a key not written as a literal)', 'r.ts: [k] (a key not written as a literal)',
      'r.ts: [k] (a key not written as a literal)', 'r.ts: [key] (a key not written as a literal)',
      'r.ts: [key] (a key not written as a literal)', 'r.ts: [key] (a key not written as a literal)',
      'r.ts: [key] (a key not written as a literal)', "r.ts: as 'constructor'", "r.ts: as 'x'", 'r.ts: as (s: string) => unknown',
      'r.ts: { ["__proto__"] }', 'r.ts: { ["constructor"] }', 'r.ts: { [k] } (a key not written as a literal)',
      'r.ts: { [k] } (a key not written as a literal)', 'r.ts: { [key] } (a key not written as a literal)',
      'r.ts: { [key] } (a key not written as a literal)', 'r.ts: { __proto__ }', 'r.ts: { constructor }', 'r.ts: { constructor }',
      'r.ts: { constructor }', 'r.ts: { constructor }',
    ]);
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
      reflective: ["a.ts: ['pro' + 'cess'] (a key not written as a literal)"],
      keyed: new Map(),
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

  it('the dispatcher imports none statically, and loads only the literal subcommand entries', () => {
    const references = referencesOf(DISPATCHER, readModule(DISPATCHER));
    expect(references).toEqual([
      { specifier: './explain/main.js', form: 'dynamic' },
      { specifier: './site/main.js', form: 'dynamic' },
      { specifier: './daemon.js', form: 'dynamic' },
    ]);
    expect(references.map((reference) => resolve(DISPATCHER, reference.specifier))).toEqual([
      COMMAND_ENTRY,
      'apps/syzygy/src/site/main.ts',
      DAEMON_ENTRY,
    ]);
  });
});
