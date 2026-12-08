// The fixture of PEX-REQ-020, which PEX-REQ-022 publishes too (syzygy-x0j4.4.4): a subject whose later commit rewrites every
// cited file, and a candidate page with six references, one good, one to a path absent at the pinned commit, one to an excluded
// file, one past the end of a file, one whose quotation differs by a word, and one whose quotation differs only in line wrapping.
// Inputs only; every expected value is a literal in the test that states it.
import { page, type FixtureSubject } from './publication-fixtures.testkit.js';

export const SUBJECT: FixtureSubject = {
  first: {
    'docs/promise.md': '# Promise\nThe tool starts in one command\nand needs no setup.\n\nIt keeps no state between runs.\n',
    'src/run.py': 'import sys\nprint(sys.argv[1])\n',
    'private/notes.txt': 'notes the policy withholds\n',
  },
  later: {
    'docs/promise.md': '# Promise, rewritten\nEverything changed.\n',
    'src/run.py': 'print("later")\n',
  },
  withhold: ['private/notes.txt'],
};

/** Each reference as the page writes it, with the quotation it claims or null. */
export const REFERENCES: readonly (readonly [string, string | null])[] = [
  ['src/run.py#L1-L2', null],
  ['src/missing.py#L1', null],
  ['private/notes.txt#L1', null],
  ['src/run.py#L2-L9', null],
  ['docs/promise.md#L5', 'It keeps some state between runs.'],
  ['docs/promise.md#L2-L3', 'The tool starts in\n   one command and needs no setup.'],
];

export const REFS = page('References', [
  '<main>',
  '<h1 data-pex-framing="">Six references</h1>',
  ...REFERENCES.map(([reference, quotation], index) => (quotation === null
    ? `<p data-pex-kind="implementation" data-pex-ref="${reference}">Statement ${index + 1}.</p>`
    : `<p data-pex-kind="declares">Statement ${index + 1}: <q data-pex-ref="${reference}" data-pex-quote="">${quotation}</q></p>`)),
  '</main>',
].join('\n'));

