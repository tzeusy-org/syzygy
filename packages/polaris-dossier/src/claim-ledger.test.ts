import { describe, expect, it } from 'vitest';
import { claimLedgerDifferences, type ClaimLedgerDifference } from './check.js';

// syzygy-5dhm.35 (REQ-polaris-generation-034 version 2.83): an editor may change how a draft's claims read, never what they claim.
// Every expected value below is a literal.

type Draft = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const cite = (id: string, file: string, startLine: number, endLine: number) => ({ id, path: file, startLine, endLine });
const C1 = '{"endLine":3,"path":"src/kestrel.c","startLine":2}';
const C2 = '{"endLine":2,"path":"docs/notes.txt","startLine":2}';

const draft = (): Draft => ({
  schemaVersion: 'polaris-dossier-local-draft-v4',
  title: 'Kestrel',
  introduction: { id: 'intro', label: 'inferred', basis: 'source', text: 'Kestrel is a key-value server.', citations: [cite('c-intro', 'src/kestrel.c', 1, 1)], quotations: [] },
  understanding: { purpose: [{ id: 'u-purpose', label: 'inferred', statement: 'It stores keys.', scope: 'The server.', citations: [cite('u-c', 'src/kestrel.c', 1, 5)] }] },
  sections: [{
    id: 'core', title: 'Core ideas',
    paragraphs: [
      { id: 'p1', label: 'inferred', basis: 'source', text: 'The project states: "Each command runs to completion." So commands never interleave.',
        citations: [cite('c-p1', 'src/kestrel.c', 2, 3)], quotations: ['c-p1'], children: [
          { id: 'p1a', label: 'unknown', reason: 'missing-evidence', text: 'No source says how keys expire.', citations: [] },
          { id: 'p1b', label: 'non-normative', text: 'Read on.' },
          { id: 'p1c', label: 'inferred', basis: 'execution', executionIds: ['e1'], text: 'The build passes.', citations: [cite('c-p1c', 'src/kestrel.c', 4, 4)], quotations: [] },
        ] },
      { id: 'p2', label: 'inferred', basis: 'source', text: 'Snapshots are written to disk.', citations: [cite('c-p2', 'docs/notes.txt', 2, 2)], quotations: [] },
      { id: 'p3', label: 'inferred', basis: 'source', judgement: true, text: 'The design is easy to follow.', citations: [] },
      { kind: 'code', id: 'x1', language: 'C', citation: cite('c-x1', 'src/kestrel.c', 6, 9) },
    ],
  }, {
    id: 'storage', title: 'Storage',
    paragraphs: [{ id: 's1', label: 'inferred', basis: 'source', text: 'Keys live in memory.', citations: [cite('c-s1', 'src/store.c', 1, 4)], quotations: [] }],
  }],
  diagrams: [{ id: 'd1', home: 'core', kind: 'graph', title: 'Flow', nodes: [{ id: 'n1', label: 'Client', epistemic: 'inferred', citations: [cite('c-n1', 'src/kestrel.c', 1, 2)] }], edges: [] }],
  executions: [{ id: 'e1', command: 'make', workingDirectory: '.', purpose: 'Build.' }],
});
const edit = (change: (d: Draft) => void): Draft => { const d = structuredClone(draft()); change(d); return d; };
const core = (d: Draft): any[] => d.sections[0].paragraphs; // eslint-disable-line @typescript-eslint/no-explicit-any
const diff = (change: (d: Draft) => void): ClaimLedgerDifference[] => claimLedgerDifferences(draft(), edit(change));
const fields = (change: (d: Draft) => void): string[] => diff(change).map((found) => found.field);

describe('the claim ledger compares equal across a change of how claims read', () => {
  it.each<[string, (d: Draft) => void]>([
    ['the same draft', () => {}],
    ['a pure rewording of a block outside its quotation', (d) => { core(d)[0].text = 'The project states: "Each command runs to completion." Commands therefore never interleave.'; }],
    ['a reworded understanding statement and dossier title', (d) => { d.understanding.purpose[0].statement = 'Its job is storing keys.'; d.title = 'Kestrel, read closely'; }],
    ['a reordering of blocks inside a section', (d) => { d.sections[0].paragraphs = [core(d)[2], core(d)[1], core(d)[3], core(d)[0]]; }],
    ['renamed block and citation identities', (d) => { core(d)[0].id = 'q1'; core(d)[0].citations[0].id = 'k1'; core(d)[0].quotations = ['k1']; }],
    ['a merge of two blocks into one', (d) => {
      const [p1, p2] = core(d);
      p1.text = `${p1.text} Snapshots are written to disk.`;
      p1.citations = [...p1.citations, p2.citations[0]];
      d.sections[0].paragraphs = [p1, ...core(d).slice(2)];
    }],
  ])('%s', (_name, change) => {
    expect(diff(change)).toEqual([]);
  });

  it('keeps a split whose halves each carry their own citations equal to the whole', () => {
    const whole = edit((d) => { core(d)[1].citations.push(cite('c-p2b', 'src/store.c', 1, 4)); d.sections[1].paragraphs = []; });
    const halves = edit((d) => {
      d.sections[1].paragraphs = [];
      core(d).splice(2, 0, { id: 'p2b', label: 'inferred', basis: 'source', text: 'Keys are kept in memory.', citations: [cite('c-x', 'src/store.c', 1, 4)], quotations: [] });
    });
    expect(claimLedgerDifferences(whole, halves)).toEqual([]);
  });
});

describe('each ledger field has its own mutation, each reported', () => {
  it('one citation: a changed line range', () => {
    expect(diff((d) => { core(d)[1].citations[0].endLine = 3; })).toEqual([
      { container: 'sections/core', field: 'citation', change: 'removed', citation: C2,
        before: ['{"basis":{"basis":"source","executionIds":[]},"judgement":false,"label":"inferred","unknown":null}'], after: [] },
      { container: 'sections/core', field: 'citation', change: 'added', citation: '{"endLine":3,"path":"docs/notes.txt","startLine":2}', before: [],
        after: ['{"basis":{"basis":"source","executionIds":[]},"judgement":false,"label":"inferred","unknown":null}'] },
    ]);
  });

  it('one citation: dropped from a block', () => {
    expect(diff((d) => { d.introduction.citations = []; })).toEqual([
      { container: 'introduction', field: 'citation', change: 'added', citation: null, before: [],
        after: ['{"basis":{"basis":"source","executionIds":[]},"judgement":false,"label":"inferred","unknown":null}'] },
      { container: 'introduction', field: 'citation', change: 'removed', citation: '{"endLine":1,"path":"src/kestrel.c","startLine":1}',
        before: ['{"basis":{"basis":"source","executionIds":[]},"judgement":false,"label":"inferred","unknown":null}'], after: [] },
    ]);
  });

  it('one label', () => {
    expect(diff((d) => { core(d)[1].label = 'unknown'; })).toEqual([
      { container: 'sections/core', field: 'label', change: 'changed', citation: C2, before: ['"inferred"'], after: ['"unknown"'] },
    ]);
  });

  it('one quotation character', () => {
    expect(diff((d) => { core(d)[0].text = 'The project states: "Each command runs to completion!" So commands never interleave.'; })).toEqual([
      { container: 'sections/core', field: 'quotation', change: 'changed', citation: null,
        before: [`["Each command runs to completion.",${C1}]`], after: [`["Each command runs to completion!",${C1}]`] },
    ]);
  });

  it('one quotation named to another citation of its block', () => {
    // The added citation is one another block of the section already carries with the same marking, so only the quotation moves.
    expect(diff((d) => { core(d)[0].citations.push(cite('c-other', 'docs/notes.txt', 2, 2)); core(d)[0].quotations = ['c-other']; })).toEqual([
      { container: 'sections/core', field: 'quotation', change: 'changed', citation: null,
        before: [`["Each command runs to completion.",${C1}]`], after: [`["Each command runs to completion.",${C2}]`] },
    ]);
  });

  it('one judgement mark', () => {
    expect(diff((d) => { core(d)[1].judgement = true; })).toEqual([
      { container: 'sections/core', field: 'judgement', change: 'changed', citation: C2, before: ['false'], after: ['true'] },
    ]);
  });

  it('one Unknown reason', () => {
    expect(diff((d) => { core(d)[0].children[0].reason = 'not-applicable'; })).toEqual([
      { container: 'sections/core', field: 'unknown', change: 'changed', citation: null, before: ['"missing-evidence"', 'null'], after: ['"not-applicable"', 'null'] },
    ]);
  });

  it('one basis: the commands an execution claim rests on', () => {
    expect(diff((d) => { core(d)[0].children[2].executionIds = ['e2']; })).toEqual([
      { container: 'sections/core', field: 'basis', change: 'changed', citation: '{"endLine":4,"path":"src/kestrel.c","startLine":4}',
        before: ['{"basis":"execution","executionIds":["e1"]}'], after: ['{"basis":"execution","executionIds":["e2"]}'] },
    ]);
  });

  it('one figure element', () => {
    expect(fields((d) => { d.diagrams[0].nodes[0].label = 'Caller'; })).toEqual(['figure']);
  });

  it('one code excerpt', () => {
    expect(fields((d) => { core(d)[3].citation.endLine = 10; })).toEqual(['excerpt']);
  });

  it('a claim moved to another section', () => {
    const moved = diff((d) => { d.sections[1].paragraphs.push(core(d)[1]); core(d).splice(1, 1); });
    expect(moved.map((found) => [found.container, found.field, found.change, found.citation])).toEqual([
      ['sections/core', 'citation', 'removed', C2],
      ['sections/storage', 'citation', 'added', C2],
    ]);
  });

  it('two markings that trade a member', () => {
    const shared = cite('c-shared', 'src/shared.c', 1, 2);
    const base = edit((d) => {
      core(d).push({ id: 'm1', label: 'inferred', basis: 'source', text: 'One.', citations: [shared], quotations: [] });
      core(d).push({ id: 'm2', label: 'inferred', basis: 'execution', executionIds: ['e1'], judgement: true, text: 'Two.', citations: [{ ...shared, id: 'c-s2' }], quotations: [] });
    });
    const traded = structuredClone(base);
    traded.sections[0].paragraphs[4].judgement = true;
    delete traded.sections[0].paragraphs[5].judgement;
    expect(claimLedgerDifferences(base, traded).map((found) => found.field)).toEqual(['marking']);
  });
});
