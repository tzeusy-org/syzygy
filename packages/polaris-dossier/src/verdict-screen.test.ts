import { describe, expect, it } from 'vitest';
import { WITHHELD_VERDICT_BYTES, detectorsOnly, withheldVerdictSubmission, withheldVerdictText, withheldVerdictValues } from './verdict-screen.js';

// syzygy-3efd.96 (review R96): the screen of every string and member name of a verdict. Expected values are literals.

describe('the verdict screen (syzygy-3efd.96)', () => {
  it('asks the detectors alone, and withholds where they throw', () => {
    const asked: string[] = [];
    const admits = detectorsOnly({ screenBody: (value) => { asked.push(value); if (value === 'boom') throw new Error('x'); return value === 'hit' ? 'secret-detector-match' : undefined; } });
    expect([admits('fine'), admits('hit'), admits('boom')]).toEqual(['admitted', 'matched', 'undecided']);
    expect(asked).toEqual(['fine', 'hit', 'boom']);
  });

  it('screens every string, prose and enum members and unknown members included, and every member name, in document order, each once', () => {
    let calls = 0;
    const admits = (value: string): 'admitted' | 'matched' | 'undecided' => { calls += 1; return value === 'x2' ? 'undecided' : value.startsWith('x') ? 'matched' : 'admitted'; };
    const doc = { sessionId: 'x1', reason: 'x-prose', readiness: 'x-enum', rows: [{ blockId: 'ok', spanIds: ['x2', 'ok', 'x1'], x3: { deep: 'x4' }, notes: { message: 'x2' } }] };
    const { problems, values } = withheldVerdictValues(doc, admits);
    expect(problems.map((problem) => problem.at)).toEqual(['$.sessionId', '$.reason', '$.readiness', '$.rows[0]', '$.rows[0].spanIds[0]', '$.rows[0].spanIds[2]', '$.rows[0].notes.message']);
    expect(problems.map((problem) => problem.detail)).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => (i === 3
      ? 'carries a member name a secret detector matches; the name is withheld under source screening'
      : 'is withheld under source screening: a secret detector matches it, so the verdict cannot name it')));
    expect(problems.every((problem) => problem.kind === 'schema')).toBe(true);
    // The value under a withheld member name is not read: `x4` is never asked.
    expect([...values].sort(([a], [b]) => (a < b ? -1 : 1))).toEqual([['x-enum', 'matched'], ['x-prose', 'matched'], ['x1', 'matched'], ['x2', 'undecided'], ['x3', 'matched']]);
    // Distinct strings asked: the nine member names (sessionId, reason, readiness, rows, blockId, spanIds, x3, notes, message) and the
    // five values x1, x-prose, x-enum, ok, x2.
    expect(calls).toBe(14);
  });

  it('freezes a fixed document in place of a withheld verdict, carrying none of its bytes', () => {
    expect(new TextDecoder().decode(WITHHELD_VERDICT_BYTES)).toBe('{\n  "withheldVerdict": "the verdict carries a string or member name a secret detector matches, or that screening cannot decide; Syzygy keeps none of its bytes"\n}\n');
  });

  it('screens a verdict that is not one bounded JSON object as text, whole, and withholds bytes that are not UTF-8 (review R-VERDICTSCR-SPEC-1)', () => {
    const asked: string[] = [];
    const admits = (value: string): 'admitted' | 'matched' | 'undecided' => { asked.push(value); return value.includes('x1') ? 'matched' : value.includes('x2') ? 'undecided' : 'admitted'; };
    const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
    const problem = [{ kind: 'schema', at: '$', detail: 'the verdict is not one bounded JSON object, and its text is withheld under source screening: a secret detector matches it, or screening cannot decide' }];
    expect(withheldVerdictText(enc('{"a": "x1", oops'), admits)).toEqual(problem);
    expect(withheldVerdictText(enc('{"a": "x2"'), admits)).toEqual(problem);
    expect(withheldVerdictText(enc('{"a": "ok"'), admits)).toEqual([]);
    expect(withheldVerdictText(new Uint8Array([0x7b, 0xff]), admits)).toEqual(problem);
    // The text is asked whole, once per call; bytes that are not UTF-8 are never asked.
    expect(asked).toEqual(['{"a": "x1", oops', '{"a": "x2"', '{"a": "ok"']);
  });

  it('withholds a submission on standard input by its text whole or by any string or member name', () => {
    const admits = (value: string): 'admitted' | 'matched' | 'undecided' => (value === 'x1' || value.includes('"x9"') ? 'matched' : 'admitted');
    const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
    expect(withheldVerdictSubmission(enc('{"a":"ok"}'), { a: 'ok' }, admits)).toBe(false);
    expect(withheldVerdictSubmission(enc('{"a":"x1"}'), { a: 'x1' }, admits)).toBe(true);
    expect(withheldVerdictSubmission(enc('{"x1":0}'), { x1: 0 }, admits)).toBe(true);
    expect(withheldVerdictSubmission(enc('{"a":"x9"}'), { a: 'ok' }, admits)).toBe(true);
  });
});
