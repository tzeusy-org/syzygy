import { describe, expect, it } from 'vitest';
import { designVerdictSchemaDocument, verdictSchemaDocument } from './draft-schema.js';
import { VERDICT_IDENTITY_MEMBERS, detectorsOnly, spelledForms, withheldVerdictValues } from './verdict-screen.js';

// syzygy-3efd.96: the screen of a verdict's names. Expected values are literals.

type Json = Record<string, unknown>;
/** Every member name of `schema` whose value is a free string, or a list of free strings: no `enum`, no `const`. */
function freeStringMembers(doc: Json): Set<string> {
  const defs = (doc['$defs'] ?? doc['definitions'] ?? {}) as Record<string, Json>;
  const resolve = (s: Json): Json => (typeof s['$ref'] === 'string' ? resolve(defs[(s['$ref'] as string).split('/').pop()!]!) : s);
  const free = (s: Json): boolean => { const r = resolve(s); return r['type'] === 'string' && r['enum'] === undefined && r['const'] === undefined; };
  const out = new Set<string>();
  const walk = (raw: Json): void => {
    const s = resolve(raw);
    for (const arm of [...((s['oneOf'] ?? []) as Json[]), ...((s['anyOf'] ?? []) as Json[])]) walk(arm);
    if (s['type'] === 'array' && s['items'] !== undefined) walk(s['items'] as Json);
    for (const [key, member] of Object.entries((s['properties'] ?? {}) as Record<string, Json>)) {
      const r = resolve(member);
      if (free(r) || (r['type'] === 'array' && r['items'] !== undefined && free(r['items'] as Json))) out.add(key);
      walk(r);
    }
  };
  walk(doc);
  return out;
}

describe('the verdict screen (syzygy-3efd.96)', () => {
  it('screens every free-string member of both issued verdict schemas but the prose of a reason or a message', () => {
    const found = new Set([...freeStringMembers(verdictSchemaDocument({ pinnedRevision: 'a'.repeat(40) })), ...freeStringMembers(designVerdictSchemaDocument({ pinnedRevision: 'a'.repeat(40) }))]);
    expect([...found].sort()).toEqual(['blockId', 'blockIds', 'entryId', 'message', 'packetSha256', 'page', 'quotations', 'reason', 'sessionId', 'spanIds', 'target']);
    // A member a later schema adds is a free string the list does not name, and this fails.
    expect([...VERDICT_IDENTITY_MEMBERS].sort()).toEqual([...found].filter((key) => key !== 'reason' && key !== 'message').sort());
  });

  it('asks the detectors alone, and withholds where they throw', () => {
    const asked: string[] = [];
    const admits = detectorsOnly({ screenBody: (value) => { asked.push(value); if (value === 'boom') throw new Error('x'); return value === 'hit' ? 'secret-detector-match' : undefined; } });
    expect([admits('fine'), admits('hit'), admits('boom')]).toEqual(['admitted', 'matched', 'undecided']);
    expect(asked).toEqual(['fine', 'hit', 'boom']);
  });

  it('finds values at identity members in document order, at any depth, and member names anywhere, screening each value once', () => {
    let calls = 0;
    const admits = (value: string): 'admitted' | 'matched' | 'undecided' => { calls += 1; return value === 'x2' ? 'undecided' : value.startsWith('x') ? 'matched' : 'admitted'; };
    const doc = { sessionId: 'x1', reason: 'x-prose', rows: [{ blockId: 'ok', spanIds: ['x2', 'ok', 'x1'], x3: 'v', nested: { target: 'x2' } }] };
    const { problems, values } = withheldVerdictValues(doc, admits);
    expect(problems.map((problem) => problem.at)).toEqual(['$.sessionId', '$.rows[0]', '$.rows[0].spanIds[0]', '$.rows[0].spanIds[2]', '$.rows[0].nested.target']);
    expect(problems.every((problem) => problem.kind === 'schema')).toBe(true);
    // A withheld member name is withheld as a path spells it, too.
    expect([...values].sort(([a], [b]) => (a < b ? -1 : 1))).toEqual([['.x3', 'matched'], ['x1', 'matched'], ['x2', 'undecided'], ['x3', 'matched']]);
    // Distinct strings asked: the eight member names, and the three values at identity members (x1, ok, x2); the prose is never asked.
    expect(calls).toBe(11);
  });

  it('spells each value as written, under its reason, and as a detail quotes it, as matched', () => {
    expect([...spelledForms(new Map([['a"b\\c', 'matched'], ['id', 'undecided']]))]).toEqual([['a"b\\c', 'matched'], ['"a\\"b\\\\c"', 'matched'], ['id', 'undecided'], ['"id"', 'matched']]);
  });
});
