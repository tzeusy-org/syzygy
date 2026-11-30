import { describe, expect, it } from 'vitest';
import { withoutPageScaffolding } from './page-views.js';
import { packetDraftView } from './review-packet.js';
import { introductionFieldVersionFindings, termOrderAdvice } from './term-order.js';

// Term order (REQ-polaris-generation-034 version 2.78, syzygy-3efd.52): rule `term-order` version 1 over a draft alone. Every expected
// member is a literal written from the requirement's text and the scenario, never imported from the module under test.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const V25 = 'polaris-dossier-local-draft-v25', V27 = 'polaris-dossier-local-draft-v27';
const RULE = { id: 'term-order', version: 1 };
const NONE = () => false;

const block = (id: string, text: string, over: Doc = {}): Doc => ({ id, label: 'inferred', basis: 'source', text, citations: [], quotations: [], children: [], ...over });
const section = (id: string, paragraphs: Doc[], over: Doc = {}): Doc => ({ id, title: id, paragraphs, disposition: { kind: 'produced', assetIds: [id] }, ...over });
const item = (id: string, over: Doc = {}): Doc => ({ id, label: 'inferred', term: id, statement: 'A term.', scope: 'The server.', citations: [], ...over });
const AOF = (over: Doc = {}): Doc => item('aof', { term: 'append-only file', aliases: ['AOF'], introducedIn: 'p-store', ...over });
const draft = (terminology: Doc[], sections: Doc[], over: Doc = {}): Doc => ({
  schemaVersion: V27, introduction: { id: 'intro', label: 'non-normative', text: 'A tour.' }, understanding: { terminology }, sections, deepDives: [], ...over,
});
/** The scenario's draft: `s1` with `p-start`, then `s2` with `p-store` and the second block `p-more`. */
const scenario = (start: string, more = 'Nothing else.', terminology: Doc[] = [AOF()]): Doc => draft(terminology, [
  section('s1', [block('p-start', start)]),
  section('s2', [block('p-store', 'The append-only file logs each write.'), block('p-more', more)]),
]);
const derived = (over: Doc = {}): Doc => ({ rule: RULE, state: 'derived', entries: 1, declared: 1, withheld: 0, notLinked: 0, unresolved: [], unresolvedNotListed: 0,
  unused: [], unusedNotListed: 0, early: [], earlyNotListed: 0, ...over });
const BEFORE = { entry: 'aof', introducedIn: 'p-store', block: 'p-start', page: 'index.html', depth: 1, reason: 'before' };

describe('term order: the scenarios (version 2.78)', () => {
  it('advises a term used before the block that introduces it', () => {
    expect(termOrderAdvice(scenario('Writes go to the AOF.'), NONE)).toEqual(derived({ early: [BEFORE] }));
  });

  it('gives no early use after the introduction, at its depth or deeper', () => {
    expect(termOrderAdvice(scenario('Writes go to the log.', 'The AOF is rewritten in the background.'), NONE)).toEqual(derived());
  });

  it('takes a near-miss form for no use', () => {
    expect(termOrderAdvice(scenario('Writes go to the aof file and the AOFX buffer; the append-only filesystem is separate.'), NONE)).toEqual(derived());
  });

  it('reads a shorter term inside a longer one as the longer one\'s use, as the render links it', () => {
    const doc = scenario('Writes go to the append-only file.', 'Nothing else.', [AOF(), item('file', { introducedIn: 'p-store' })]);
    expect(termOrderAdvice(doc, NONE)).toEqual(derived({ entries: 2, declared: 2, unused: ['file'], early: [BEFORE] }));
    // Where the longer entry is not given, `file` is matched in both blocks.
    const alone = scenario('Writes go to the append-only file.', 'Nothing else.', [item('file', { introducedIn: 'p-store' })]);
    expect(termOrderAdvice(alone, NONE)).toEqual(derived({ early: [{ ...BEFORE, entry: 'file' }] }));
  });

  it('reads no use inside a quotation or a code span', () => {
    expect(termOrderAdvice(scenario('The project states: "the AOF is fsynced", and the field is `AOF`.'), NONE)).toEqual(derived());
    // The same words outside both are a use.
    expect(termOrderAdvice(scenario('The project states: "the log is fsynced", and the field is AOF.'), NONE)).toEqual(derived({ early: [BEFORE] }));
  });

  it('advises a use at a shallower depth than the introduction, and none where the ledger lifts the introduction', () => {
    const doc = (detail: Doc): Doc => draft([AOF({ introducedIn: 'p-detail' })], [
      section('s1', [block('p-lead', 'The server writes.'), { ...block('p-detail', 'The AOF is a log.'), ...detail }]),
      section('s2', [block('p-next', 'Each AOF rewrite forks.')]),
    ]);
    expect(termOrderAdvice(doc({}), NONE)).toEqual(derived({ early: [{ entry: 'aof', introducedIn: 'p-detail', block: 'p-next', page: 'index.html', depth: 1, reason: 'shallower' }] }));
    expect(termOrderAdvice(doc({ label: 'unknown', reason: 'missing-evidence' }), NONE)).toEqual(derived());
    // A child labelled Unknown lifts its block too, and so does the worth-knowing mark (version 2.65).
    expect(termOrderAdvice(doc({ children: [{ id: 'k1', label: 'unknown', reason: 'missing-evidence', text: 'Unsure.' }] }), NONE)).toEqual(derived());
    expect(termOrderAdvice(doc({ worthKnowing: true }), NONE)).toEqual(derived());
  });

  it('lists an introduction that names no block, and one whose block never uses the term', () => {
    const doc = scenario('Writes go to the log.', 'Nothing else.', [AOF({ introducedIn: 'p-gone' }), item('rdb', { term: 'RDB', introducedIn: 'p-start' })]);
    expect(termOrderAdvice(doc, NONE)).toEqual(derived({ entries: 2, declared: 2, unresolved: ['aof'], unused: ['rdb'] }));
  });

  it('withholds an entry whose term or alias the screen holds, or for which it throws, and matches none of its forms', () => {
    const held = (value: string): boolean => value === 'AOF';
    expect(termOrderAdvice(scenario('Writes go to the AOF.'), held)).toEqual(derived({ withheld: 1 }));
    const throws = (value: string): boolean => { if (value === 'append-only file') throw new Error('screen failed'); return false; };
    expect(termOrderAdvice(scenario('Writes go to the AOF.'), throws)).toEqual(derived({ withheld: 1 }));
    // A withheld entry that declares nothing links nothing either: the form it would have owned, given first, is the next entry's.
    const doc = scenario('Writes go to the AOFs.', 'Nothing else.', [item('secret', { term: 'AOFs' }), AOF()]);
    expect(termOrderAdvice(doc, (value) => value === 'AOFs')).toEqual(derived({ entries: 2, early: [BEFORE] }));
    expect(termOrderAdvice(doc, NONE)).toEqual(derived({ entries: 2 }));
  });

  it('counts a declared Unknown item in notLinked and reads it no further', () => {
    const doc = scenario('Writes go to the AOF.', 'Nothing else.', [AOF({ label: 'unknown', reason: 'missing-evidence', introducedIn: 'p-gone' })]);
    expect(termOrderAdvice(doc, NONE)).toEqual(derived({ notLinked: 1 }));
  });

  it('says an earlier draft cannot declare introductions, and gives its introducedIn field-version findings in item order', () => {
    const earlier = { ...scenario('Writes go to the AOF.'), schemaVersion: V25 };
    expect(termOrderAdvice(earlier, NONE)).toEqual({ rule: RULE, state: 'undeclared' });
    expect(termOrderAdvice({ ...earlier, schemaVersion: 'polaris-dossier-local-draft-v26' }, NONE)).toEqual({ rule: RULE, state: 'undeclared' });
    expect(termOrderAdvice([1, 2], NONE)).toEqual({ rule: RULE, state: 'undeclared' });
    expect(introductionFieldVersionFindings(earlier)).toEqual([{ kind: 'field-version', at: '$.understanding.terminology[0].introducedIn', detail: '`introducedIn` needs draft schema polaris-dossier-local-draft-v27' }]);
    expect(introductionFieldVersionFindings(scenario('x'))).toEqual([]);
    expect(introductionFieldVersionFindings({ ...earlier, schemaVersion: 'polaris-dossier-local-draft-v26' })).toEqual([]);
  });

  it('is unknown where computing it fails', () => {
    const doc = scenario('Writes go to the AOF.');
    Object.defineProperty(doc, 'understanding', { get: () => { throw new Error('unreadable'); }, enumerable: true });
    expect(termOrderAdvice(doc, NONE)).toEqual({ rule: RULE, state: 'unknown', reason: 'computation-failed' });
  });
});

describe('term order: blocks, places and depths (version 2.78)', () => {
  it('resolves a nested block to itself, at its top-level block\'s place and depth, and never calls that block an early use', () => {
    const child = { id: 'k-aof', label: 'inferred', basis: 'source', text: 'The append-only file logs each write.', citations: [], quotations: [] };
    const doc = draft([AOF({ introducedIn: 'k-aof' })], [
      section('s1', [block('p-start', 'Writes go to the AOF.'), block('p-holder', 'The AOF, below.', { children: [child] })]),
    ]);
    // p-start comes before p-holder, at depth 1 against p-holder's 2; p-holder holds the introduction and is no early use.
    expect(termOrderAdvice(doc, NONE)).toEqual(derived({ early: [{ ...BEFORE, introducedIn: 'k-aof' }] }));
    // `unused` reads the nested block's own words alone, never its holder's.
    const quiet = draft([AOF({ introducedIn: 'k-aof' })], [section('s1', [block('p-holder', 'The AOF, below.', { children: [{ ...child, text: 'A log.' }] })])]);
    expect(termOrderAdvice(quiet, NONE)).toEqual(derived({ unused: ['aof'] }));
  });

  it('reads a subsection\'s answer at depth 1 and its other blocks at depth 3, after the section\'s own blocks', () => {
    const doc = draft([AOF({ introducedIn: 'a-1' })], [section('s1', [block('p-start', 'The server writes.'), block('p-two', 'Each AOF write.')], {
      subsections: [{ id: 'q1', question: 'How?', answer: block('a-1', 'The append-only file logs each write.'), paragraphs: [block('p-deep', 'The AOF again.')] }],
    })]);
    // p-two comes first in the reading order (depth 2); p-deep after it at depth 3, deeper than the answer.
    expect(termOrderAdvice(doc, NONE)).toEqual(derived({ early: [{ entry: 'aof', introducedIn: 'a-1', block: 'p-two', page: 'index.html', depth: 2, reason: 'before' }] }));
  });

  it('reads the ledger\'s pages in order: the landing page, each Pole\'s, then each deep dive\'s at depth 1', () => {
    const doc = draft([AOF({ introducedIn: 'p-store' })], [
      section('why', [block('p-why', 'Why the AOF.')]),
      section('s2', [block('p-store', 'The append-only file logs each write.')]),
    ], {
      whySection: 'why', poles: [{ id: 'pole-1', sections: ['why', 's2'] }],
      deepDives: [{ id: 'dd one', title: 'Deep', paragraphs: [block('d-1', 'The AOF in depth.')], disposition: { kind: 'produced', assetIds: ['dd'] } }],
    });
    // The why section is on the landing page, before the Pole's page; the deep dive's block comes after both, at depth 1, as the
    // introduction is: no early use.
    expect(termOrderAdvice(doc, NONE)).toEqual(derived({ early: [{ entry: 'aof', introducedIn: 'p-store', block: 'p-why', page: 'index.html', depth: 1, reason: 'before' }] }));
    const unplaced = { ...doc, sections: [...doc['sections'], section('s3', [block('p-lost', 'The AOF.')])] };
    // A section no Pole lists lays out on no page and is not read.
    expect(termOrderAdvice(unplaced, NONE)).toEqual(termOrderAdvice(doc, NONE));
  });

  it('reads no words inside a table or a non-normative block, as the render links none there', () => {
    const table = { kind: 'table', id: 't1', caption: 'AOF', columns: ['AOF'], rows: [{ id: 'r1', cells: [block('c-1', 'The AOF.')] }] };
    expect(termOrderAdvice(draft([AOF()], [section('s1', [table, block('p-store', 'The append-only file logs each write.')])]), NONE)).toEqual(derived());
    expect(termOrderAdvice(draft([AOF()], [section('s1', [block('p-n', 'The AOF.', { label: 'non-normative' }), block('p-store', 'The append-only file.')])]), NONE)).toEqual(derived());
    // A callout's blocks are read.
    const callout = { kind: 'callout', id: 'co', tone: 'note', title: 'Note', children: [block('c-2', 'The AOF.')] };
    expect(termOrderAdvice(draft([AOF()], [section('s1', [callout, block('p-store', 'The append-only file.')])]), NONE))
      .toEqual(derived({ early: [{ ...BEFORE, block: 'co' }] }));
    // An introduction named in a table cell resolves, and its words are never read.
    expect(termOrderAdvice(draft([AOF({ introducedIn: 'c-1' })], [section('s1', [table])]), NONE)).toEqual(derived({ unused: ['aof'] }));
  });

  it('bounds each list at 50 and counts the rest', () => {
    const items = Array.from({ length: 52 }, (_, k) => item(`t${k}`, { term: `term${k}`, introducedIn: 'p-gone' }));
    const advice = termOrderAdvice(scenario('Nothing.', 'Nothing else.', items), NONE) as Doc;
    expect([advice['unresolved'].length, advice['unresolved'][49], advice['unresolvedNotListed']]).toEqual([50, 't49', 2]);
    const unused = termOrderAdvice(scenario('Nothing.', 'Nothing else.', items.map((entry) => ({ ...entry, introducedIn: 'p-start' }))), NONE) as Doc;
    expect([unused['unused'].length, unused['unusedNotListed']]).toEqual([50, 2]);
    const blocks = Array.from({ length: 51 }, (_, k) => block(`b${k}`, 'The AOF.'));
    const early = termOrderAdvice(draft([AOF()], [section('s1', blocks), section('s2', [block('p-store', 'The append-only file.')])]), NONE) as Doc;
    expect([early['early'].length, early['early'][49].block, early['earlyNotListed']]).toEqual([50, 'b49', 1]);
  });

  it('orders early uses by the using block, then by item order', () => {
    const doc = scenario('Writes go to the AOF and the RDB.', 'Nothing else.', [item('rdb', { term: 'RDB', introducedIn: 'p-store' }), AOF()]);
    const early = (termOrderAdvice(doc, NONE) as Doc)['early'] as Doc[];
    expect(early.map((use) => use['entry'])).toEqual(['rdb', 'aof']);
  });
});

describe('term order: the member is the author\'s scaffolding (version 2.78)', () => {
  it('hands every other reader, the review packet among them, a v27 draft without a string introducedIn, and keeps any other member', () => {
    const doc = scenario('Writes go to the AOF.', 'Nothing else.', [AOF({ introducedIn: 'SENTINEL-INTRODUCTION' }), item('io', { term: 'I/O', introducedIn: 7 }), item('rdb', { term: 'RDB' })]);
    const stripped = withoutPageScaffolding(doc) as Doc;
    expect(stripped['understanding'].terminology).toEqual([
      { id: 'aof', label: 'inferred', term: 'append-only file', statement: 'A term.', scope: 'The server.', citations: [], aliases: ['AOF'] },
      { id: 'io', label: 'inferred', term: 'I/O', statement: 'A term.', scope: 'The server.', citations: [], introducedIn: 7 },
      { id: 'rdb', label: 'inferred', term: 'RDB', statement: 'A term.', scope: 'The server.', citations: [] },
    ]);
    expect(JSON.stringify(packetDraftView(doc))).not.toContain('SENTINEL');
    // A v25 draft keeps the member, for its field-version finding.
    expect((withoutPageScaffolding({ ...doc, schemaVersion: V25 }) as Doc)['understanding'].terminology[0].introducedIn).toBe('SENTINEL-INTRODUCTION');
    // The draft itself is not changed.
    expect(doc['understanding'].terminology[0].introducedIn).toBe('SENTINEL-INTRODUCTION');
  });
});
