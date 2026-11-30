import { describe, expect, it } from 'vitest';
import { stageSchema } from '@syzygy/polaris-generation-core';
import { leadInQuotations } from '@syzygy/polaris-generation-core/live';
import { glossaryAdvice, glossaryTermFindings, namesOf, ownPieces, termFieldVersionFindings } from './glossary-terms.js';

// Rule `glossary-coverage` version 1 and the `glossary-term` findings (REQ-polaris-generation-034 version 2.76, syzygy-ea4w.8), pure.
// Every expected value is a literal written from the requirement's text; check-glossary wiring is in glossary-terms-check.test.ts.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const V23 = 'polaris-dossier-local-draft-v23', V25 = 'polaris-dossier-local-draft-v25';
const RULE = { id: 'glossary-coverage', version: 1 };
const ADMIT = () => 'admitted' as const;
const item = (id: string, over: Doc = {}): Doc => ({ id, label: 'inferred', statement: 'A statement.', scope: 'The server.', citations: [], ...over });
/** A draft of `version` with `terminology`, an introduction and one section whose paragraphs hold `texts`, and `dives` deep dives. */
const draft = (terminology: Doc[], texts: readonly string[] = [], version = V25, over: Doc = {}): Doc => ({
  schemaVersion: version, understanding: { terminology }, introduction: { id: 'intro', text: '' },
  sections: [{ id: 's1', paragraphs: texts.map((text, k) => ({ id: `p${k}`, text, children: [] })) }], deepDives: [], ...over,
});

describe('glossary-term findings (version 2.76)', () => {
  it('names the first bold span in the statement, then the scope, that is neither the term nor an alias, folding case and white space', () => {
    expect(glossaryTermFindings(draft([item('aof', { term: 'AOF', aliases: ['append-only file'], statement: 'The **AOF**, or **append-only file**, logs writes; a **fsync policy** decides when.' })]))).toEqual([
      { kind: 'glossary-term', at: '$.understanding.terminology[0].statement', detail: 'the term "AOF": its statement declares a second term "fsync policy"; give each term its own entry, or list another spelling of the same term in `aliases`' },
    ]);
    expect(glossaryTermFindings(draft([item('aof', { term: 'AOF', aliases: ['append-only file'], statement: 'The **AOF**, or **Append-Only\u00a0 File**, logs writes.', scope: 'Applies to the **WAL**.' })]))).toEqual([
      { kind: 'glossary-term', at: '$.understanding.terminology[0].scope', detail: 'the term "AOF": its scope declares a second term "WAL"; give each term its own entry, or list another spelling of the same term in `aliases`' },
    ]);
    // A line break ends no span: LF, CR, U+2028 and U+2029 each break the pair, so nothing is declared.
    for (const brk of ['\n', '\r', '\u2028', '\u2029']) expect(glossaryTermFindings(draft([item('a', { term: 'AOF', statement: `**fsync${brk}policy**` })]))).toEqual([]);
    // At most one per item, the statement read first.
    expect(glossaryTermFindings(draft([item('a', { term: 'AOF', statement: '**X** and **Y**', scope: '**Z**' })])).map((f) => f.at)).toEqual(['$.understanding.terminology[0].statement']);
  });

  it('names the earlier entry holding a term or alias, or the item itself, in item order and term before aliases', () => {
    expect(glossaryTermFindings(draft([item('aof', { term: 'AOF' }), item('log', { term: 'Append-only file', aliases: ['aof'] })]))).toEqual([
      { kind: 'glossary-term', at: '$.understanding.terminology[1].aliases[0]', detail: 'the term "Append-only file": "aof" is already a term of the entry `aof`' },
    ]);
    expect(glossaryTermFindings(draft([item('aof', { term: 'AOF', aliases: ['aof'] })]))).toEqual([
      { kind: 'glossary-term', at: '$.understanding.terminology[0].aliases[0]', detail: 'the term "AOF": "aof" is already a term of the entry `aof`' },
    ]);
    expect(glossaryTermFindings(draft([item('one', { term: 'I/O' }), item('two', { term: 'I/o' })])).map((f) => f.at)).toEqual(['$.understanding.terminology[1].term']);
  });

  it('reports nothing for a draft of an earlier schema, and the field-version findings there instead', () => {
    const doc = draft([item('aof', { term: 'AOF', aliases: ['**x**'] }), item('b'), item('c', { aliases: [] })], [], V23);
    expect(glossaryTermFindings(doc)).toEqual([]);
    expect(termFieldVersionFindings(doc)).toEqual([
      { kind: 'field-version', at: '$.understanding.terminology[0].term', detail: '`term` needs draft schema polaris-dossier-local-draft-v25' },
      { kind: 'field-version', at: '$.understanding.terminology[0].aliases', detail: '`aliases` needs draft schema polaris-dossier-local-draft-v25' },
      { kind: 'field-version', at: '$.understanding.terminology[2].aliases', detail: '`aliases` needs draft schema polaris-dossier-local-draft-v25' },
    ]);
    expect(termFieldVersionFindings(draft([item('a', { term: 'A' })], [], 'polaris-dossier-local-draft-v24'))).toEqual([
      { kind: 'field-version', at: '$.understanding.terminology[0].term', detail: '`term` needs draft schema polaris-dossier-local-draft-v25' },
    ]);
    // A draft of an unknown schema keeps its schema finding, never a field-version one.
    expect(termFieldVersionFindings(draft([item('a', { term: 'A' })], [], 'polaris-dossier-local-draft-v26'))).toEqual([]);
    expect(termFieldVersionFindings(draft([item('a', { term: 'A' })]))).toEqual([]);
  });
});

describe('rule glossary-coverage version 1 (version 2.76)', () => {
  it('says an earlier draft is termless, or empty, and nothing more', () => {
    expect(glossaryAdvice(draft([item('a'), item('b')], ['`x` `x` `x`'], V23), ADMIT)).toEqual({ rule: RULE, state: 'termless', entries: 2 });
    expect(glossaryAdvice(draft([], [], V23), ADMIT)).toEqual({ rule: RULE, state: 'empty' });
  });

  it('counts the floor and lists frequent undefined names, dropping a sentence\'s first word and a defined name\'s plural', () => {
    const texts = [
      'Many Shape Packs load. Two Shape Packs run. The Shape Packs wait, and Shape Packs end.',
      'It calls `derive_rules`, then `derive_rules` and `derive_rules`; `readMe` and `readMe` read.',
      'We run the Fidelity Review; then the Fidelity Review; and the Fidelity Review.',
      'Fidelity Review runs. Fidelity Review ends.',
    ];
    expect(glossaryAdvice(draft([item('sp', { term: 'Shape Pack' })], texts, V25, { deepDives: [{ id: 'd1' }] }), ADMIT)).toEqual({
      rule: RULE, state: 'derived', entries: 1, contentPages: 2, floor: 4, belowFloor: true,
      undefinedTerms: [{ name: 'derive_rules', kind: 'code', uses: 3 }, { name: 'Fidelity Review', kind: 'phrase', uses: 3 }], undefinedNotListed: 0, undefinedWithheld: 0,
    });
  });

  it('is below the floor only under twice the content pages', () => {
    const two = glossaryAdvice(draft([item('a', { term: 'A' }), item('b', { term: 'B' })]), ADMIT);
    expect(two).toMatchObject({ entries: 2, contentPages: 1, floor: 2, belowFloor: false });
    expect(glossaryAdvice(draft([item('a', { term: 'A' })], [], V25, { poles: [{}] }), ADMIT)).toMatchObject({ contentPages: 2, floor: 4, belowFloor: true });
  });

  it('reads no quotation, and no name across one', () => {
    const quoted = 'As built, The project states: "the Build Graph is rebuilt" and more.';
    const advice = glossaryAdvice(draft([item('a', { term: 'A' })], [quoted, quoted, quoted]), ADMIT);
    expect(advice).toMatchObject({ state: 'derived', undefinedTerms: [] });
    expect(ownPieces('Before The project states: "Big Name" After')).toEqual(['Before The project states: ', ' After']);
    // An unterminated quotation is taken out to the next lead-in; a lead-in with no quote takes out nothing.
    expect(ownPieces('A The project states: "open Big Name The project states: "x" B')).toEqual(['A The project states: ', 'The project states: ', ' B']);
    expect(ownPieces('A The project states: no quote')).toEqual(['A The project states: no quote']);
  });

  it('takes out exactly the quotations check reads, by its own scanner (R-EA8 code review note 5)', () => {
    const texts = ['a The project states: "x" b The project states: "y" c', 'The project states: no quote', 'The project states: "open and on',
      'one The project states: "q1" two The project states: "un The project states: "q3" end', 'plain'];
    for (const text of texts) {
      const pieces = ownPieces(text);
      const terminated = leadInQuotations(text).flatMap((found) => (found.terminated ? [found.inner] : []));
      // Every terminated quotation's inner text is gone from the pieces, and the pieces with the quotations rebuild the text in order.
      for (const inner of terminated) expect(pieces.some((piece) => piece.includes(`"${inner}"`)), text).toBe(false);
      expect(pieces.length, text).toBe(leadInQuotations(text).filter((found) => found.terminated || found.kind === 'quotation-unterminated').length + 1);
    }
  });

  it('reads code names and capitalised names by the rule\'s grammar', () => {
    expect(namesOf('Use `a` `ab` `_x1` `true` `id` `src/a.ts` `1abc` and ``.')).toEqual([{ name: 'ab', kind: 'code' }, { name: '_x1', kind: 'code' }]);
    expect(namesOf('Then The Event Loop And Its run. In Big Red Car. A Very Long Run Of Words.')).toEqual([{ name: 'Event Loop And Its', kind: 'phrase' }, { name: 'Big Red Car', kind: 'phrase' }]);
    expect(namesOf('the Event  Loop, the Event Loop: Redis Cluster')).toEqual([{ name: 'Event Loop', kind: 'phrase' }]);
  });

  it('withholds a name the screen does not admit, or cannot decide, before the list is cut at 20', () => {
    const names = Array.from({ length: 22 }, (_, k) => `name_${String(k).padStart(2, '0')}`);
    const text = names.map((name) => `\`${name}\``).join(' ');
    const admit = (value: string) => (value === 'name_03' ? 'withheld' as const : value === 'name_04' ? (() => { throw new Error('undecided'); })() : 'admitted' as const);
    const advice = glossaryAdvice(draft([item('a', { term: 'A' })], [text, text, text]), admit) as Doc;
    expect(advice['undefinedWithheld']).toBe(2);
    expect(advice['undefinedTerms'].map((entry: Doc) => entry.name)).toEqual(names.filter((name) => name !== 'name_03' && name !== 'name_04'));
    expect(advice['undefinedNotListed']).toBe(0);
    const more = Array.from({ length: 23 }, (_, k) => `n_${String(k).padStart(2, '0')}`).map((name) => `\`${name}\``).join(' ');
    const cut = glossaryAdvice(draft([item('a', { term: 'A' })], [more, more, more]), (value) => (value === 'n_00' ? 'withheld' : 'admitted')) as Doc;
    expect([cut['undefinedTerms'].length, cut['undefinedTerms'][0].name, cut['undefinedNotListed'], cut['undefinedWithheld']]).toEqual([20, 'n_01', 2, 1]);
  });

  it('leaves the provider stages\' closed schemas without `term` or `aliases`, each at its version', () => {
    const stages = ['inventory', 'plan', 'author', 'edit', 'repair', 'fidelity', 'discovery-map', 'discovery-reduce'] as const;
    expect(stages.map((stage) => stageSchema(stage).version)).toEqual(['polaris-provider-inventory-v1', 'polaris-provider-plan-v1', 'polaris-provider-author-v2',
      'polaris-provider-edit-v3', 'polaris-provider-repair-v3', 'polaris-provider-fidelity-v1', 'polaris-provider-discovery-map-v1', 'polaris-provider-discovery-reduce-v1']);
    const members = new Set<string>();
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) { value.forEach(walk); return; }
      if (value === null || typeof value !== 'object') return;
      for (const [key, member] of Object.entries(value)) {
        if (key === 'properties' && member !== null && typeof member === 'object') for (const name of Object.keys(member)) members.add(name);
        walk(member);
      }
    };
    for (const stage of stages) walk(stageSchema(stage).schema);
    expect(members.size).toBeGreaterThan(10);
    expect([members.has('term'), members.has('aliases')]).toEqual([false, false]);
  });

  it('is Unknown, never absent, where the computation throws', () => {
    const doc = draft([item('a', { term: 'A' })]);
    Object.defineProperty(doc, 'sections', { get: () => { throw new Error('unreadable'); }, enumerable: true });
    expect(glossaryAdvice(doc, ADMIT)).toEqual({ rule: RULE, state: 'unknown', reason: 'computation-failed' });
  });
});
