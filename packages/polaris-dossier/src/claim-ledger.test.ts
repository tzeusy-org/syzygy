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

  it('one figure element: a node label', () => {
    expect(diff((d) => { d.diagrams[0].nodes[0].label = 'Caller'; }).map((found) => [found.container, found.field, found.change])).toEqual([
      ['diagrams', 'figure', 'changed'],
    ]);
  });

  it('one figure element: a node marking, reported with its values', () => {
    // The node is counted on its own and inside its diagram, so both are reported in the one figure difference.
    const found = diff((d) => { d.diagrams[0].nodes[0].epistemic = 'unknown'; });
    expect(found.map((entry) => [entry.container, entry.field, entry.change, entry.before.length, entry.after.length])).toEqual([['diagrams', 'figure', 'changed', 2, 2]]);
    expect(found[0]!.before).toContain('{"citations":["{\\"endLine\\":2,\\"path\\":\\"src/kestrel.c\\",\\"startLine\\":1}"],"epistemic":"inferred","id":"n1","label":"Client"}');
    expect(found[0]!.after).toContain('{"citations":["{\\"endLine\\":2,\\"path\\":\\"src/kestrel.c\\",\\"startLine\\":1}"],"epistemic":"unknown","id":"n1","label":"Client"}');
  });

  it('one code excerpt, reported with its values in its section', () => {
    expect(diff((d) => { core(d)[3].citation.endLine = 10; })).toEqual([
      { container: 'sections/core', field: 'excerpt', change: 'changed', citation: null,
        before: ['{"citation":{"endLine":9,"path":"src/kestrel.c","startLine":6},"kind":"code"}'],
        after: ['{"citation":{"endLine":10,"path":"src/kestrel.c","startLine":6},"kind":"code"}'] },
    ]);
  });

  it('a code excerpt moved to another section', () => {
    expect(diff((d) => { d.sections[1].paragraphs.push(core(d)[3]); core(d).splice(3, 1); }).map((found) => [found.container, found.field, found.change])).toEqual([
      ['sections/core', 'excerpt', 'removed'],
      ['sections/storage', 'excerpt', 'added'],
    ]);
  });

  it('one section disposition', () => {
    const base = edit((d) => { d.sections[1].disposition = { kind: 'unresolved', reason: 'No source names the store.', citations: [cite('c-d', 'src/store.c', 1, 1)] }; });
    const kind = structuredClone(base);
    kind.sections[1].disposition.kind = 'omitted';
    const dropped = structuredClone(base);
    dropped.sections[1].disposition.citations = [];
    expect([kind, dropped].map((revision) => claimLedgerDifferences(base, revision).map((found) => [found.container, found.field, found.change]))).toEqual([
      [['sections/storage', 'disposition', 'changed']],
      [['sections/storage', 'disposition', 'changed']],
    ]);
  });

  it('one unresolved question: deleted, or its citation changed', () => {
    const base = edit((d) => { d.unresolved = [{ id: 'q1', question: 'How do keys expire?', reason: 'No source says.', citations: [cite('c-q', 'src/kestrel.c', 7, 7)] }]; });
    const gone = structuredClone(base);
    gone.unresolved = [];
    const moved = structuredClone(base);
    moved.unresolved[0].citations[0].startLine = 6;
    const reworded = structuredClone(base);
    reworded.unresolved[0].question = 'When do keys expire?';
    reworded.unresolved[0].id = 'q-renamed';
    expect([gone, moved, reworded].map((revision) => claimLedgerDifferences(base, revision).map((found) => [found.container, found.field, found.change]))).toEqual([
      [['unresolved', 'unresolved', 'removed']],
      [['unresolved', 'unresolved', 'changed']],
      [],
    ]);
  });

  it('one clarification: its evidence added', () => {
    const base = edit((d) => { d.clarifications = [{ id: 'k1', question: 'Which store?', evidence: [], consequence: 'Scope.', options: [], answer: 'The memory store.', answerKind: 'free-text', attribution: 'operator' }]; });
    const cited = structuredClone(base);
    cited.clarifications[0].evidence = [cite('c-k', 'src/store.c', 1, 1)];
    expect(claimLedgerDifferences(base, cited).map((found) => [found.container, found.field, found.change])).toEqual([['clarifications', 'clarification', 'changed']]);
  });

  it('one of two alike uncited Unknowns deleted', () => {
    const base = edit((d) => { core(d).push({ id: 'p4', label: 'unknown', reason: 'missing-evidence', text: 'No source says how snapshots rotate.', citations: [] }); });
    const deleted = structuredClone(base);
    deleted.sections[0].paragraphs.pop();
    expect(claimLedgerDifferences(base, deleted)).toEqual([
      { container: 'sections/core', field: 'unknown', change: 'removed', citation: null,
        before: ['{"basis":null,"judgement":false,"label":"unknown","unknown":"missing-evidence"}'], after: [] },
    ]);
  });

  it('one of two alike uncited judgements deleted', () => {
    const base = edit((d) => { core(d).push({ id: 'p5', label: 'inferred', basis: 'source', judgement: true, text: 'The code is tidy.', citations: [] }); });
    const deleted = structuredClone(base);
    deleted.sections[0].paragraphs.pop();
    expect(claimLedgerDifferences(base, deleted).map((found) => [found.field, found.change])).toEqual([['judgement', 'removed']]);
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

describe('containers, quotation pairing and identities', () => {
  const heroDraft = (): Draft => ({
    ...draft(), schemaVersion: 'polaris-dossier-local-draft-v10',
    hero: { omitted: { id: 'h1', label: 'unknown', reason: 'missing-evidence', text: 'No figure fits.', citations: [] } },
    taskRoutes: [
      { id: 'r1', title: 'Build it', steps: [{ id: 'st1', label: 'inferred', basis: 'source', text: 'Run make.', citations: [cite('c-st1', 'Makefile', 1, 2)], quotations: [] }] },
      { id: 'r2', title: 'Run it', steps: [{ id: 'st2', label: 'inferred', basis: 'source', text: 'Start the server.', citations: [cite('c-st2', 'src/main.c', 1, 2)], quotations: [] }] },
    ],
    understanding: {
      purpose: [{ id: 'u1', label: 'inferred', statement: 'It stores keys.', scope: 'The server.', citations: [cite('u-c1', 'src/kestrel.c', 1, 5)] }],
      beneficiary: [{ id: 'u2', label: 'inferred', statement: 'Operators.', scope: 'The docs.', citations: [cite('u-c2', 'docs/notes.txt', 1, 1)] }],
    },
  });
  const heroDiff = (change: (d: Draft) => void): string[][] => {
    const after = structuredClone(heroDraft());
    change(after);
    return claimLedgerDifferences(heroDraft(), after).map((found) => [found.container, found.field, found.change]);
  };

  it('keys the hero omission as the hero', () => {
    expect(heroDiff((d) => { d.hero.omitted.reason = 'not-applicable'; })).toEqual([['hero', 'unknown', 'changed']]);
  });

  it('keys a hero figure as the hero', () => {
    const figure = (d: Draft): void => { d.hero = { figure: 'd1' }; };
    const before = structuredClone(heroDraft());
    figure(before);
    const after = structuredClone(before);
    after.hero.figure = 'd2';
    expect(claimLedgerDifferences(before, after).map((found) => [found.container, found.field, found.change, found.before, found.after])).toEqual([
      ['hero', 'figure', 'changed', ['"d1"'], ['"d2"']],
    ]);
  });

  it('keys each task route by its id', () => {
    expect(heroDiff((d) => { d.taskRoutes[1].steps.push(d.taskRoutes[0].steps.pop()); })).toEqual([
      ['taskRoutes/r1', 'citation', 'removed'],
      ['taskRoutes/r2', 'citation', 'added'],
    ]);
  });

  it('keys each understanding item by its name', () => {
    expect(heroDiff((d) => { d.understanding.beneficiary.push(d.understanding.purpose[0]); d.understanding.purpose = [d.understanding.beneficiary[0]]; })).toEqual([
      ['understanding/beneficiary', 'citation', 'added'],
      ['understanding/purpose', 'citation', 'added'],
      ['understanding/purpose', 'citation', 'removed'],
    ]);
  });

  it('pairs quotations as check does: a lead-in with no quote after it names nothing', () => {
    const bare = edit((d) => { core(d)[0].text = 'The project states: so. The project states: "Each command runs to completion." So commands never interleave.'; });
    expect(claimLedgerDifferences(draft(), bare)).toEqual([]);
  });

  it('keeps an unclosed quotation by its place', () => {
    const unclosed = edit((d) => { core(d)[0].text = 'The project states: "Each command runs to completion. So commands never interleave.'; });
    expect(claimLedgerDifferences(draft(), unclosed)).toEqual([
      { container: 'sections/core', field: 'quotation', change: 'changed', citation: null,
        before: [`["Each command runs to completion.",${C1}]`], after: [`[{"unterminated":0},${C1}]`] },
    ]);
  });

  it('leaves out a code excerpt\'s id and language and every citation id inside a figure', () => {
    expect(diff((d) => {
      core(d)[3].id = 'x-renamed';
      core(d)[3].language = 'text';
      core(d)[3].citation.id = 'c-x-renamed';
      d.diagrams[0].nodes[0].citations[0].id = 'c-n-renamed';
    })).toEqual([]);
  });

  it('reports in container order, claim atoms before quotations before counted fields', () => {
    const many = diff((d) => {
      core(d)[0].text = 'The project states: "Each command runs to completion!" So commands never interleave.';
      core(d)[1].label = 'unknown';
      core(d)[3].citation.endLine = 10;
      d.introduction.judgement = true;
      d.diagrams[0].title = 'Flow of a command';
    });
    expect(many.map((found) => [found.container, found.field])).toEqual([
      ['diagrams', 'figure'],
      ['introduction', 'judgement'],
      ['sections/core', 'label'],
      ['sections/core', 'quotation'],
      ['sections/core', 'excerpt'],
    ]);
  });
});

