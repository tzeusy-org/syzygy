// Every read or write the core makes by a key that is not written as a literal goes through this module (the placement guard,
// `tasks.md` AC-9, refuses one anywhere else). The guard does not trust what the checker says a key holds: a type predicate,
// an assertion function or a cast can type a key as a literal it does not hold at run time. So nothing here relies on the
// key's type. A read takes only a member the value owns, so an inherited one (`constructor`, `__proto__`) is never reached;
// a write defines an own data property, so it never runs a setter or replaces the prototype; and an index is taken only when
// it is a whole number of at least zero, through the list's own `at`, which converts whatever it is given to a number.

/** The value a record owns under `key`, or undefined when it owns none. */
export function own<V>(record: Readonly<Record<string, V>>, key: string): V | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

/** The entry of a table that holds every key of `K`. A key the table does not own is a defect in the caller, and throws. */
export function entry<K extends string, V>(table: Readonly<Record<K, V>>, key: K): V {
  if (!Object.hasOwn(table, key)) throw new Error(`the table holds no entry ${JSON.stringify(key)}`);
  return table[key];
}

/** Defines `key` on `record` as an own, enumerable, writable data property holding `value`. */
export function put<V>(record: Record<string, V>, key: string, value: V): void {
  Object.defineProperty(record, key, { value, writable: true, enumerable: true, configurable: true });
}

/** The item of a list, or the character of a string, at a whole index of at least zero; undefined past either end. */
export function at(list: string, index: number): string | undefined;
export function at<T>(list: readonly T[], index: number): T | undefined;
export function at<T>(list: string | readonly T[], index: number): string | T | undefined {
  return Number.isInteger(index) && index >= 0 ? list.at(index) : undefined;
}
