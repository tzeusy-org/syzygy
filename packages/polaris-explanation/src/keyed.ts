// Every read or write the core makes by a key that is not written as a literal goes through this module (the placement guard,
// `tasks.md` AC-9, refuses one anywhere else). The guard does not trust what the checker says a key holds: a type predicate,
// an assertion function or a cast can type a key as a literal it does not hold at run time. So nothing here relies on the
// key's type. A read takes only a member the value owns, so an inherited one (`constructor`, `__proto__`) is never reached;
// a write defines an own data property, so it never runs a setter or replaces the prototype; and an index is taken only when
// it is a whole number of at least zero, through the list's own `at`, which converts whatever it is given to a number.
//
// A reflective name is refused whatever the value (syzygy-x0j4.22, the #1215 review's S1): the guard refuses one written as a
// literal, but a key passed as a value reaches these helpers unseen, and a function or a prototype owns such members
// (`String` owns `prototype`, a prototype owns `constructor`). A read by one finds nothing, and a read or write of a table by one
// is a defect, thrown. A write lands only on a plain record, one whose prototype is the plain object's or none and that owns no
// `constructor`: never on a global, a constructor or a prototype, so the core cannot change what other code inherits
// (`String.prototype`) or how errors are traced (`Error.prepareStackTrace`).

/** Member names that reach a constructor, a prototype or an accessor table rather than data: the placement guard's list. */
const REFLECTIVE: ReadonlySet<string> = new Set([
  'constructor', 'prototype', '__proto__', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
]);

/** The prototype of a plain object, read from a new one rather than named. */
const PLAIN = Object.getPrototypeOf({});

const reflective = (key: string): boolean => REFLECTIVE.has(String(key));

/** The value a record owns under `key`, or undefined when it owns none or `key` is a reflective name. */
export function own<V>(record: Readonly<Record<string, V>>, key: string): V | undefined {
  return !reflective(key) && Object.hasOwn(record, key) ? record[key] : undefined;
}

/** The entry of a table that holds every key of `K`. A key the table does not own, or a reflective name, is a defect in the
 * caller, and throws. */
export function entry<K extends string, V>(table: Readonly<Record<K, V>>, key: K): V {
  if (reflective(key) || !Object.hasOwn(table, key)) throw new Error(`the table holds no entry ${JSON.stringify(key)}`);
  return table[key];
}

/** Defines `key` on `record` as an own, enumerable, writable data property holding `value`. A reflective name, or a record that
 * is not plain (a function, a prototype, a global, an instance of a class, a list, or any object that owns a `constructor`), is
 * a defect in the caller, and throws. */
export function put<V>(record: Record<string, V>, key: string, value: V): void {
  if (reflective(key)) throw new Error(`no member may be written under the reflective name ${JSON.stringify(key)}`);
  // A built-in prototype inherits from the plain prototype, or from none (`String.prototype`, `Object.prototype`), so the
  // prototype alone does not tell a record from one; but every prototype owns its constructor, and a record the core builds
  // does not.
  const prototype = typeof record === 'object' && record !== null ? Object.getPrototypeOf(record) : undefined;
  if ((prototype !== PLAIN && prototype !== null) || Object.hasOwn(record, 'constructor')) throw new Error('a member may be written only on a plain record');
  Object.defineProperty(record, key, { value, writable: true, enumerable: true, configurable: true });
}

/** The item of a list, or the character of a string, at a whole index of at least zero; undefined past either end. */
export function at(list: string, index: number): string | undefined;
export function at<T>(list: readonly T[], index: number): T | undefined;
export function at<T>(list: string | readonly T[], index: number): string | T | undefined {
  return Number.isInteger(index) && index >= 0 ? list.at(index) : undefined;
}
