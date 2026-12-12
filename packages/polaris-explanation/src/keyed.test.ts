// The keyed helpers (syzygy-x0j4.12): the only place the core reads or writes by a key not written as a literal. Each is pinned
// against the key a type lie can hand it at run time, so the placement guard's allowlist of their two reads stays safe.
//
// Observable: what each helper returns or leaves on the value, for an own key, an inherited one, a reflective name, a value that
// is not a plain record, and a non-index.
import { describe, expect, it } from 'vitest';
import { at, entry, own, put } from './keyed.js';

const lie = <T>(value: unknown): T => value as T;

describe('keyed reads: an own member only, whatever the key holds', () => {
  it('own() reads an own member and nothing inherited', () => {
    const record: Record<string, string> = { plain: 'p' };
    expect(own(record, 'plain')).toBe('p');
    expect([own(record, 'constructor'), own(record, '__proto__'), own(record, 'toString'), own(record, 'absent')]).toEqual([undefined, undefined, undefined, undefined]);
    expect(own(lie<Record<string, unknown>>(() => 0), 'constructor')).toBe(undefined);
  });

  it('entry() reads an own entry and throws for a key the table does not own, inherited ones included', () => {
    const table: Readonly<Record<'a', number>> = { a: 1 };
    expect(entry(table, 'a')).toBe(1);
    expect(() => entry(table, lie<'a'>('constructor'))).toThrow('the table holds no entry "constructor"');
    expect(() => entry(table, lie<'a'>('b'))).toThrow('the table holds no entry "b"');
  });
});

describe('keyed reads by a reflective name: nothing, whatever the value owns (x0j4.22, the #1215 review S1)', () => {
  const REFLECTIVE = ['constructor', 'prototype', '__proto__', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__'];

  it('own() finds nothing under a reflective name, on a function, a prototype or a record that owns one', () => {
    const owning = JSON.parse('{"constructor":1,"prototype":2,"__proto__":3}') as Record<string, unknown>;
    expect(Object.keys(owning)).toEqual(['constructor', 'prototype', '__proto__']);
    for (const key of REFLECTIVE) {
      expect([key, own(lie<Record<string, unknown>>(String), key), own(lie<Record<string, unknown>>(Map.prototype), key), own(owning, key)]).toEqual([key, undefined, undefined, undefined]);
    }
    // The route the review took: Map's prototype, then its constructor; and String's prototype, to pollute it.
    expect(own(lie<Record<string, unknown>>(Map), 'prototype')).toBe(undefined);
    expect(own(lie<Record<string, unknown>>(String), 'prototype')).toBe(undefined);
  });

  it('entry() throws for a reflective name even where the table owns it', () => {
    const owning = JSON.parse('{"constructor":1,"a":2}') as Record<'constructor' | 'a', number>;
    expect(entry(owning, 'a')).toBe(2);
    expect(() => entry(owning, 'constructor')).toThrow('the table holds no entry "constructor"');
    expect(() => entry(lie<Record<'prototype', unknown>>(String), 'prototype')).toThrow('the table holds no entry "prototype"');
  });
});

describe('keyed reads and writes by a key that is not a string: refused before anything converts it (x0j4.22, the #1226 review S1)', () => {
  /** A key whose `toString` answers `first` once and `then` ever after: the review's stateful key. A check that converted it
   * once, and an index that converted it again, saw two names. */
  const stateful = (first: string, then: string): string => {
    let asked = 0;
    return lie<string>({ toString: () => (asked++ === 0 ? first : then) });
  };

  it('own() finds nothing by a key that is not a string, however its toString answers', () => {
    expect(own(lie<Record<string, unknown>>(Map.prototype), stateful('size', 'constructor'))).toBe(undefined);
    expect(own(lie<Record<string, unknown>>(String), stateful('length', 'prototype'))).toBe(undefined);
    expect(own({ plain: 'p' }, stateful('plain', 'plain'))).toBe(undefined);
    expect([own({ 1: 'one' }, lie<string>(1)), own({ plain: 'p' }, lie<string>(['plain']))]).toEqual([undefined, undefined]);
  });

  it('entry() throws for a key that is not a string, and never asks it its name', () => {
    let asked = 0;
    const counting = lie<'a'>({ toString: () => { asked += 1; return 'a'; } });
    expect(() => entry({ a: 1 }, counting)).toThrow('a key must be a string');
    expect(() => entry(lie<Record<'constructor', unknown>>(Map.prototype), lie<'constructor'>(stateful('size', 'constructor')))).toThrow('a key must be a string');
    expect(asked).toBe(0);
  });

  it('put() throws for a key that is not a string, and writes nothing', () => {
    const record: Record<string, unknown> = {};
    expect(() => put(record, stateful('plain', '__proto__'), { polluted: true })).toThrow('a key must be a string');
    expect(() => put(record, lie<string>(1), 1)).toThrow('a key must be a string');
    expect(Object.getOwnPropertyNames(record)).toEqual([]);
    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
  });
});

describe('keyed writes: an own data property on a plain record, never a setter, the prototype, a namespace or a global', () => {
  it('put() defines an own enumerable member and leaves the prototype alone', () => {
    const record: Record<string, unknown> = {};
    put(record, 'plain', 1);
    put(record, 'toString', 't');
    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
    expect(Object.keys(record)).toEqual(['plain', 'toString']);
    put(record, 'plain', 2);
    expect(record['plain']).toBe(2);
    const bare = Object.create(null) as Record<string, unknown>;
    put(bare, 'plain', 1);
    expect(Object.keys(bare)).toEqual(['plain']);
  });

  it('put() refuses a reflective name, and writes nothing (x0j4.22)', () => {
    const record: Record<string, unknown> = {};
    for (const key of ['__proto__', 'constructor', 'prototype', '__defineGetter__']) {
      expect(() => put(record, key, { polluted: true })).toThrow(`no member may be written under the reflective name ${JSON.stringify(key)}`);
    }
    expect(Object.getOwnPropertyNames(record)).toEqual([]);
    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
  });

  it('put() refuses a record that is not plain: a constructor, a prototype, a namespace, the global object, an instance, a list; and writes nothing (x0j4.22)', () => {
    const targets: readonly [string, unknown][] = [
      ['String', String], ['Error', Error], ['String.prototype', String.prototype], ['Object.prototype', Object.prototype],
      ['Map.prototype', Map.prototype], ['Function.prototype', Function.prototype], ['a Map', new Map()], ['a list', []],
      ['a string', 'text'], ['null', null], ['a record that owns a constructor', JSON.parse('{"constructor":1}')],
      // Namespaces and the global object (the #1226 review's N1): each inherits from the plain prototype or the global's own,
      // owns no constructor, and owns its Symbol.toStringTag.
      ['JSON', JSON], ['Math', Math], ['Reflect', Reflect], ['Atomics', Atomics], ['Intl', Intl], ['globalThis', globalThis],
    ];
    for (const [name, target] of targets) {
      expect(() => put(lie<Record<string, unknown>>(target), 'pexPolluted', 1), name).toThrow('a member may be written only on a plain record');
    }
    // The test runner may install its own Error.prepareStackTrace; what matters is that put() leaves it as it was.
    const traced = Object.getOwnPropertyDescriptor(Error, 'prepareStackTrace');
    expect(() => put(lie<Record<string, unknown>>(Error), 'prepareStackTrace', () => 'x')).toThrow('a member may be written only on a plain record');
    expect(Object.getOwnPropertyDescriptor(Error, 'prepareStackTrace')).toEqual(traced);
    expect([Object.hasOwn(String.prototype, 'pexPolluted'), Object.hasOwn(Object.prototype, 'pexPolluted'), Object.hasOwn(Map.prototype, 'pexPolluted')]).toEqual([false, false, false]);
    // The review's route: replacing JSON.parse for every module that shares the realm.
    const parse = JSON.parse;
    expect(() => put(lie<Record<string, unknown>>(JSON), 'parse', () => 'x')).toThrow('a member may be written only on a plain record');
    expect(JSON.parse).toBe(parse);
    expect([JSON, Math, Reflect, Atomics, Intl, globalThis].map((target) => Object.hasOwn(target, 'pexPolluted'))).toEqual([false, false, false, false, false, false]);
  });
});

describe('keyed indexes: a whole index of at least zero, never a member named by the index', () => {
  it('at() reads the item or character at a whole, non-negative index, and undefined past either end', () => {
    expect([at(['a', 'b'], 0), at(['a', 'b'], 1), at(['a', 'b'], 2), at(['a', 'b'], -1)]).toEqual(['a', 'b', undefined, undefined]);
    expect([at('ab', 0), at('ab', 1), at('ab', 2), at('ab', -1)]).toEqual(['a', 'b', undefined, undefined]);
  });

  it('at() reads nothing for an index that is not a whole number, a string a type lie passed as one included', () => {
    expect([at(['a', 'b'], 0.5), at('ab', 1.5), at(['a'], Number.NaN)]).toEqual([undefined, undefined, undefined]);
    expect([at(lie<Array<() => number>>([() => 0]), lie<number>('constructor')), at('ab', lie<number>('length'))]).toEqual([undefined, undefined]);
  });
});
