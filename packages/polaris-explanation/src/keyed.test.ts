// The keyed helpers (syzygy-x0j4.12): the only place the core reads or writes by a key not written as a literal. Each is pinned
// against the key a type lie can hand it at run time, so the placement guard's allowlist of their two reads stays safe.
//
// Observable: what each helper returns or leaves on the value, for an own key, an inherited one and a non-index.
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

describe('keyed writes: an own data property, never a setter or the prototype', () => {
  it('put() defines an own enumerable member, even under __proto__, and leaves the prototype alone', () => {
    const record: Record<string, unknown> = {};
    put(record, '__proto__', { polluted: true });
    put(record, 'plain', 1);
    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
    expect(Object.hasOwn(record, '__proto__')).toBe(true);
    expect(Object.keys(record)).toEqual(['__proto__', 'plain']);
    expect((record as { polluted?: unknown }).polluted).toBe(undefined);
    put(record, 'plain', 2);
    expect(record['plain']).toBe(2);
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
