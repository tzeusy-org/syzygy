import { describe, expect, it } from 'vitest';
import type { LocalDerivedStructure, LocalDocCommandsAndFlags, LocalDocConfigDefaults, LocalDocsAndCode } from '@syzygy/polaris-generation-core/live';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// syzygy-5dhm.119 (REQ-polaris-generation-034 version 2.48): the docs-and-code reference page and its machine member. Inputs are built here;
// every expected string and count is a literal written from the requirement's words before the renderer ran.

const REV = 'c'.repeat(40);
// Version 2.101 (syzygy-5dhm.146): each row ends with its basis marker, linking to the table's basis note.
const BASIS = '<td class="row-basis"><a href="#basis-docs-and-code">doc-reference 1 · ccccccc · admitted documents read</a></td>';
const BLOB = 'b'.repeat(40);
const POLICY = { policyId: 'POLARIS-DOSSIER-SCREENING-POLICY', policyVersion: '2.0.0', sha256: 'a'.repeat(64) };
const PAGE = 'reference/docs-and-code.html';

const derived: LocalDerivedStructure = {
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-22T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
};
const row = (id: string, line: number, value: string, form: 'path' | 'identifier', outcome: 'resolves' | 'document-only' | 'unknown', unknownReason: string | null, resolution: NonNullable<LocalDocsAndCode & { state: 'derived' }>['rows'][number]['resolution']) => ({
  id, document: 'README.md', line, quote: `Use \`${value}\` <here>`, quoteExcerpt: line === 3, written: 'code-span' as const, value, form, outcome, epistemic: outcome === 'unknown' ? 'unknown' as const : 'observed' as const, unknownReason, resolution,
});
const MEMBER: LocalDocsAndCode = {
  format: 'polaris-dossier-docs-and-code/1', state: 'derived', screeningPolicy: POLICY, rule: { rule: 'doc-reference', ruleVersion: 1 },
  documents: {
    candidates: 3, secretPathsLeftOut: 0, setApart: 1, observed: 1, unknown: 1, spansNotChecked: 2, linksNotChecked: 1, valuesLeftOut: 0,
    files: [
      { path: 'README.md', epistemic: 'observed', unknownReason: null, parseFault: null, resolves: 2, documentOnly: 1, unknown: 1, valuesLeftOut: 0 },
      { path: 'docs/open.md', epistemic: 'unknown', unknownReason: 'unparsed', parseFault: 'unclosed-fence', resolves: null, documentOnly: null, unknown: null, valuesLeftOut: null },
    ],
    filesNotListed: 0,
  },
  code: { read: true, candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 0, files: [], filesNotListed: 0 },
  counts: { resolves: 2, documentOnly: 1, unknown: 1 },
  rows: [
    row('_docref-1', 1, 'src/app.py', 'path', 'resolves', null, { entry: 'file', path: 'src/app.py' }),
    row('_docref-2', 2, 'src/gone.py', 'path', 'document-only', null, null),
    row('_docref-3', 3, 'runApp()', 'identifier', 'resolves', null, { entry: 'identifier', path: 'src/app.py', line: 4, blob: BLOB, searched: 'code-text' }),
    row('_docref-4', 4, 'Node.js', 'path', 'unknown', 'ambiguous-form', null),
  ],
  rowsNotListed: 0,
};
const site = (docsAndCode: LocalDocsAndCode | undefined, structure: LocalDerivedStructure | null = derived) => {
  const input = readingInput();
  return renderLocalDossier({ ...input, local: { ...input.local, ...(structure === null ? {} : { derivedStructure: structure }), ...(docsAndCode === undefined ? {} : { docsAndCode }) } }).files;
};

describe('the docs-and-code reference page (version 2.48)', () => {
  it('renders the class counts, the per-document table, each row with its evidence, and the Unknown files', () => {
    const page = site(MEMBER).get(PAGE)!;
    expect(page).toContain('<p class="basis-note" id="basis-docs-and-code" data-basis-population="docs">Basis of each count below: computed by Syzygy by rule doc-reference version 1, '
      + `at revision ${REV}, over only the documents the run&#39;s screen admits and the rule read whole; a path they name is resolved against every path the pinned tree lists, files the run&#39;s screen withholds included, and an identifier against the code files read.</p>`);
    expect(page).toContain('<thead><tr><th scope="col">Class</th><th scope="col">Rows</th><th scope="col">Basis</th></tr></thead>');
    expect(page).toContain('<thead><tr><th scope="col">Document</th><th scope="col">Resolves</th><th scope="col">Document only</th><th scope="col">Unknown</th><th scope="col">Basis</th></tr></thead>');
    expect(page).toContain('<tr data-epistemic="observed"><th scope="row">Resolves</th><td>2</td>' + BASIS + '</tr><tr data-epistemic="observed"><th scope="row">Document only</th><td>1</td>' + BASIS + '</tr><tr data-epistemic="unknown"><th scope="row">Unknown</th><td>1</td>' + BASIS + '</tr>');
    expect(page).toContain('<tr data-docs-document="README.md" data-epistemic="observed"><th scope="row">README.md</th><td>2</td><td>1</td><td>1</td>' + BASIS + '</tr>');
    expect(page).toContain('<li data-doc-row-id="_docref-2" data-epistemic="observed" data-doc-outcome="document-only" data-doc-path="README.md" data-doc-line="2">'
      + 'Path src/gone.py, a code span in README.md at line 2: <q>Use `src/gone.py` &lt;here&gt;</q> Document only. <span class="derived-mark">Derived by Syzygy</span><span class="visually-hidden ev"> '
      + `Evidence: label Observed; the pinned tree lists no file or directory at the path it names; read by Syzygy by rule doc-reference version 1 at revision ${REV}.</span></li>`);
    expect(page).not.toContain('<here>');
    expect(page).toContain(`Identifier runApp(), a code span in README.md at line 3: <q>Use \`runApp()\` &lt;here&gt;</q> (an exact excerpt of the line) Resolves. <span class="derived-mark">Derived by Syzygy</span><span class="visually-hidden ev"> Evidence: label Observed; the identifier token occurs in the code text (comments and strings blanked) of src/app.py at line 4, blob ${BLOB}; read by Syzygy by rule doc-reference version 1 at revision ${REV}.</span>`);
    expect(page).toContain('Evidence: label Observed; the pinned tree lists a file at src/app.py;');
    expect(page).toContain('<li data-doc-row-id="_docref-4" data-epistemic="unknown" data-doc-outcome="unknown" data-doc-path="README.md" data-doc-line="4" data-unknown-reason="mapping-coverage-absent">Path Node.js, a code span in README.md at line 4: <q>Use `Node.js` &lt;here&gt;</q> <span class="not-established">Not established.</span> Whether the tree holds what it names is Unknown: its form is as often a name in prose as a path, and the tree lists no file or directory it names.</li>');
    const documentOnly = page.slice(page.indexOf('<h2>Document only</h2>'), page.indexOf('<h2>Unknown</h2>'));
    expect([documentOnly.includes('_docref-2'), documentOnly.includes('_docref-1'), documentOnly.includes('_docref-4')]).toEqual([true, false, false]);
    expect(page.slice(page.indexOf('<h2>Resolves</h2>'))).toContain('_docref-3');
    expect(page).toContain('<li data-epistemic="unknown" data-unknown-reason="mapping-coverage-absent" data-docs-path="docs/open.md" data-docs-file-reason="unparsed, unclosed-fence"><span class="not-established">Not established.</span> docs/open.md: what it names is Unknown (unparsed, unclosed-fence).</li>');
    expect(page).toContain('Documents: 3 candidates; 1 read, 1 Unknown; 0 left out and not named, because a secret detector matches their path; 1 set apart as vendored or generated paths; 2 code spans and 1 link of a form the rule does not read; 0 rows left out because the value checks refuse it. Code files searched for identifiers: 1 candidate; 1 read, 0 Unknown; 0 left out and not named; 0 set apart and not searched.');
    expect(page).toContain('<span class="not-established">Not established.</span> What 1 document that was not read names is in no row, so each count is of the documents read and never a total.</p>');
    expect(page).toContain('no stated value is compared, so no row agrees or disagrees');
    expect(page).toContain('Show the evidence view');
    expect(page).not.toContain('<script');
    expect(page).not.toContain('<a href="src/');
  });

  it('links the page from the persistent navigation after the rough-edges page, and names the member in the machine view', () => {
    const input = readingInput();
    const roughEdges = { format: 'polaris-dossier-rough-edges/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' } as const;
    const files = renderLocalDossier({ ...input, local: { ...input.local, derivedStructure: derived, roughEdges, docsAndCode: MEMBER } }).files;
    expect(files.get('index.html')).toContain(`<li><a href="reference/rough-edges.html">Rough edges</a></li><li><a href="${PAGE}">Docs and code</a></li>`);
    expect(site(MEMBER).get('index.html')).toContain(`<li><a href="sources/index.html">Sources</a></li><li><a href="${PAGE}">Docs and code</a></li>`);
    const machine = JSON.parse(files.get('machine.json')!) as { docsAndCode: { page: string; state: string; rows: unknown[] } };
    expect([machine.docsAndCode.page, machine.docsAndCode.state, machine.docsAndCode.rows.length]).toEqual([PAGE, 'derived', 4]);
  });

  it('says no code file was read where no row is an identifier, and refuses a reason it does not name', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const page = site({ ...MEMBER, code: { ...MEMBER.code, read: false, observed: 0 } }).get(PAGE)!;
    expect(page).toContain('No row is an identifier, so no code file was read (1 candidate).');
    const secretOnly = site({ ...MEMBER, documents: { ...MEMBER.documents, unknown: 0, secretPathsLeftOut: 1, files: [MEMBER.documents.files[0]!] } }).get(PAGE)!;
    expect(secretOnly).toContain('What 1 document that was not read names is in no row');
    expect(() => site({ ...MEMBER, rows: [{ ...MEMBER.rows[3]!, unknownReason: 'guessed' }] })).toThrow('docs and code: a row reason this version does not name');
  });

  it('words a symbolic-link Unknown and a name found only in a comment or a string (R-DOCS-AND-CODE-1 F1, F2)', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const page = site({ ...MEMBER, rows: [
      { ...MEMBER.rows[3]!, value: 'docs/guide.md', unknownReason: 'symbolic-link' },
      { ...MEMBER.rows[2]!, resolution: { entry: 'identifier', path: 'src/app.py', line: 9, blob: BLOB, searched: 'comment-or-string' } },
    ] }).get(PAGE)!;
    expect(page).toContain('data-unknown-reason="source-uncaptured-or-unreachable">Path docs/guide.md, a code span in README.md at line 4: <q>Use `Node.js` &lt;here&gt;</q> <span class="not-established">Not established.</span> Whether the tree holds what it names is Unknown: it lies at or under a symbolic link, which the rule does not follow.</li>');
    expect(page).toContain(`Evidence: label Observed; the identifier token occurs in a comment or a string, not the code text, of src/app.py at line 9, blob ${BLOB};`);
  });

  it('states the member Unknown in words when the tree could not be listed', () => {
    const page = site({ format: 'polaris-dossier-docs-and-code/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' }).get(PAGE)!;
    expect(page).toContain(`<p class="derived-unknown" data-epistemic="unknown" data-unknown-reason="source-uncaptured-or-unreachable"><span class="not-established">Not established.</span> Which paths and identifiers the documents at revision ${REV} name, and what the tree holds of them, is Unknown at this render: the pinned tree could not be listed.</p>`);
  });

  it('renders no page, link or member without the docs-and-code member or a derived record, keeping those sites\' bytes', () => {
    const before = site(undefined);
    for (const files of [before, site(MEMBER, null)]) {
      expect(files.has(PAGE)).toBe(false);
      for (const [, text] of files) expect(text).not.toContain('docs-and-code');
    }
    expect([...site(undefined)]).toEqual([...before]);
  });
});

const CFG_DERIVED: LocalDocConfigDefaults = {
  state: 'derived',
  rule: { rule: 'doc-default', ruleVersion: 1 },
  codeRule: { rule: 'limit-default', ruleVersion: 1 },
  docsComplete: true,
  codeComplete: true,
  tableRowsNotChecked: 1,
  inlineCuesNotChecked: 2,
  valuesLeftOut: 0,
  counts: { agrees: 1, disagrees: 1, documentOnly: 1, codeOnly: 1, unknown: 1 },
  rows: [
    {
      id: '_docdef-1', key: 'service.port', outcome: 'disagrees', epistemic: 'observed', unknownReason: null,
      doc: { document: 'README.md', line: 5, written: 'table', value: '9090', valueType: 'integer', quote: '| `service.port` | `9090` | <doc> |', quoteExcerpt: false },
      code: { source: 'config', kind: 'entry', path: 'charts/app/values.yaml', line: 3, blob: BLOB, value: '8080', valueType: 'integer', quote: 'port: 8080 # <code>' },
    },
    {
      id: '_docdef-2', key: 'MAX_UNLISTED', outcome: 'code-only', epistemic: 'observed', unknownReason: null,
      doc: null,
      code: { source: 'code', kind: 'max', path: 'src/net.py', line: 8, blob: BLOB, value: '99', valueType: 'integer', quote: 'MAX_UNLISTED = 99' },
    },
    {
      id: '_docdef-3', key: 'GHOST_KEY', outcome: 'document-only', epistemic: 'observed', unknownReason: null,
      doc: { document: 'README.md', line: 7, written: 'inline', value: '42', valueType: 'integer', quote: '`GHOST_KEY` (default: `42`)', quoteExcerpt: true },
      code: null,
    },
    {
      id: '_docdef-4', key: 'MAX_SIZE', outcome: 'unknown', epistemic: 'unknown', unknownReason: 'code-value-not-literal',
      doc: { document: 'README.md', line: 9, written: 'inline', value: '1024', valueType: 'integer', quote: '`MAX_SIZE` (default: `1024`)', quoteExcerpt: false },
      code: { source: 'code', kind: 'max', path: 'src/net.py', line: 3, blob: BLOB, value: null, valueType: null, quote: 'MAX_SIZE = size_of()' },
    },
    {
      id: '_docdef-5', key: 'replicaCount', outcome: 'agrees', epistemic: 'observed', unknownReason: null,
      doc: { document: 'README.md', line: 6, written: 'table', value: '2', valueType: 'integer', quote: '| `replicaCount` | `2` |', quoteExcerpt: false },
      code: { source: 'config', kind: 'entry', path: 'charts/app/values.yaml', line: 1, blob: BLOB, value: '2', valueType: 'integer', quote: 'replicaCount: 2' },
    },
  ],
  rowsNotListed: 0,
};

describe('the docs-and-code reference page: configuration keys and defaults (R24 S2, syzygy-5dhm.120)', () => {
  it('renders disagrees with BOTH document line and code line, code-only, agrees, document-only, Unknown, and both basis notes', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const files = site({ ...MEMBER, configurationDefaults: CFG_DERIVED });
    const page = files.get(PAGE)!;

    // Both basis notes exist outside <details> with unique ids and every basis href resolves.
    expect(page).toContain('id="basis-docs-and-code"');
    expect(page).toContain('id="basis-docs-and-code-defaults"');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="disagrees"><th scope="row">Disagrees</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="agrees"><th scope="row">Agrees</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="code-only"><th scope="row">Code only</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="default-document-only"><th scope="row">Document only (configuration defaults)</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="unknown" data-doc-class="default-unknown"><th scope="row">Unknown (configuration defaults)</th><td>1</td>');

    // Disagrees section comes first and carries BOTH document line and code line, HTML-escaped.
    const disagreesSlice = page.slice(page.indexOf('<h2>Disagrees</h2>'), page.indexOf('<h2>Code only</h2>'));
    expect(disagreesSlice).toContain('data-doc-default-id="_docdef-1" data-epistemic="observed" data-doc-default-outcome="disagrees" data-doc-default-key="service.port" data-doc-path="README.md" data-doc-line="5" data-code-path="charts/app/values.yaml" data-code-line="3"');
    expect(disagreesSlice).toContain('Document (table row) README.md at line 5 states 9090: <q>| `service.port` | `9090` | &lt;doc&gt; |</q>');
    expect(disagreesSlice).toContain('Code (config, entry) charts/app/values.yaml at line 3 sets 8080: <q>port: 8080 # &lt;code&gt;</q>');
    expect(disagreesSlice).toContain('Disagrees. <span class="derived-mark">Derived by Syzygy</span>');
    expect(disagreesSlice).toContain(`document README.md line 5 states 9090 while charts/app/values.yaml line 3 (blob ${BLOB}) sets 8080;`);
    expect(page).not.toContain('<doc>');
    expect(page).not.toContain('<code>');

    // Code-only, document-only, Unknown, and Agrees sections render their rows.
    const codeOnlySlice = page.slice(page.indexOf('<h2>Code only</h2>'), page.indexOf('<h2>Document only</h2>'));
    expect(codeOnlySlice).toContain('data-doc-default-id="_docdef-2"');
    expect(codeOnlySlice).toContain('Code only.');
    const docOnlySlice = page.slice(page.indexOf('<h2>Document only</h2>'), page.indexOf('<h2>Unknown</h2>'));
    expect(docOnlySlice).toContain('data-doc-default-id="_docdef-3"');
    expect(docOnlySlice).toContain('(an exact excerpt of the line)');
    const unknownSlice = page.slice(page.indexOf('<h2>Unknown</h2>'), page.indexOf('<h2>Agrees</h2>'));
    expect(unknownSlice).toContain('data-doc-default-id="_docdef-4"');
    expect(unknownSlice).toContain('the code or configuration default is not a literal value rule limit-default version 1 reads');
    const agreesSlice = page.slice(page.indexOf('<h2>Agrees</h2>'), page.indexOf('<h2>Resolves</h2>'));
    expect(agreesSlice).toContain('data-doc-default-id="_docdef-5"');
    expect(agreesSlice).toContain('Agrees.');

    // No script, no value links, machine view preserves configurationDefaults.
    expect(page).not.toContain('<script');
    expect(page).toContain('no disagreement can be hidden by the author');
    const machine = JSON.parse(files.get('machine.json')!) as { docsAndCode: { configurationDefaults: LocalDocConfigDefaults } };
    expect(machine.docsAndCode.configurationDefaults).toEqual(CFG_DERIVED);
  });

  it('renders partial-coverage floor, unknown configurationDefaults block, and refuses unknown default row reasons', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const partial = site({ ...MEMBER, configurationDefaults: { ...CFG_DERIVED, docsComplete: false, codeComplete: false } }).get(PAGE)!;
    expect(partial).toContain('class="docs-and-code-defaults-floor"');
    expect(partial).toContain('not every candidate document was read; not every code or configuration candidate was read whole');

    const unknownCfg = site({ ...MEMBER, configurationDefaults: { state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' } }).get(PAGE)!;
    expect(unknownCfg).toContain(`Configuration keys and defaults at revision ${REV} are Unknown at this render: the pinned tree could not be listed (corrupt-object).`);

    expect(() => site({
      ...MEMBER,
      configurationDefaults: { ...CFG_DERIVED, rows: [{ ...CFG_DERIVED.rows[3]!, unknownReason: 'invented' }] },
    })).toThrow('docs and code: a default row reason this version does not name');
  });

  it('cannot be hidden by author draft edits: different drafts yield identical disagreements on reference/docs-and-code.html', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const inputA = readingInput();
    const inputB = readingInput();
    // Author B rewrites the draft introduction and title to claim there are zero configuration mismatches.
    const editedB = {
      ...inputB,
      local: {
        ...inputB.local,
        draft: { ...inputB.local.draft, title: 'Everything agrees — no mismatches' },
        derivedStructure: derived,
        docsAndCode: { ...MEMBER, configurationDefaults: CFG_DERIVED },
      },
    };
    const renderedA = renderLocalDossier({ ...inputA, local: { ...inputA.local, derivedStructure: derived, docsAndCode: { ...MEMBER, configurationDefaults: CFG_DERIVED } } }).files;
    const renderedB = renderLocalDossier(editedB).files;

    const sectionOf = (html: string) => html.slice(html.indexOf('<section id="docs-and-code"'), html.indexOf('</section>') + '</section>'.length);
    expect(sectionOf(renderedB.get(PAGE)!)).toBe(sectionOf(renderedA.get(PAGE)!));
    expect(sectionOf(renderedB.get(PAGE)!)).toContain('data-doc-default-outcome="disagrees"');
    expect(JSON.parse(renderedB.get('machine.json')!).docsAndCode.configurationDefaults)
      .toEqual(JSON.parse(renderedA.get('machine.json')!).docsAndCode.configurationDefaults);
  });
});

const CMD_DERIVED: LocalDocCommandsAndFlags = {
  state: 'derived',
  rule: { rule: 'doc-command-flag', ruleVersion: 1 },
  docsComplete: true,
  codeComplete: true,
  codeFilesRead: 1,
  codeFilesUnknown: 0,
  unsupportedCodeFiles: 0,
  tableRowsNotChecked: 1,
  inlineCuesNotChecked: 0,
  valuesLeftOut: 0,
  counts: { disagrees: 1, agrees: 1, resolves: 1, documentOnly: 1, codeOnly: 1, unknown: 1 },
  rows: [
    {
      id: '_doccmd-1', kind: 'flag', name: '--port', outcome: 'disagrees', epistemic: 'observed', unknownReason: null,
      doc: { document: 'docs/cli.md', line: 8, written: 'table', value: '9000', valueType: 'integer', quote: '| `--port` | `9000` | <doc>', quoteExcerpt: false },
      code: { language: 'javascript', path: 'src/cli.ts', line: 5, blob: BLOB, value: '8080', valueType: 'integer', quote: 'program.option("--port", "Port", 8080); // <code>' },
    },
    {
      id: '_doccmd-2', kind: 'command', name: 'reindex', outcome: 'code-only', epistemic: 'observed', unknownReason: null,
      doc: null,
      code: { language: 'javascript', path: 'src/cli.ts', line: 3, blob: BLOB, value: null, valueType: null, quote: 'program.command("reindex");' },
    },
    {
      id: '_doccmd-3', kind: 'flag', name: '--legacy-mode', outcome: 'document-only', epistemic: 'observed', unknownReason: null,
      doc: { document: 'docs/cli.md', line: 10, written: 'code-span', value: null, valueType: null, quote: 'Use `--legacy-mode`', quoteExcerpt: true },
      code: null,
    },
    {
      id: '_doccmd-4', kind: 'flag', name: '--dyn', outcome: 'unknown', epistemic: 'unknown', unknownReason: 'code-default-not-stated',
      doc: { document: 'docs/cli.md', line: 11, written: 'inline', value: '5', valueType: 'integer', quote: '`--dyn` (default: `5`)', quoteExcerpt: false },
      code: { language: 'javascript', path: 'src/cli.ts', line: 6, blob: BLOB, value: null, valueType: null, quote: 'program.option("--dyn <n>", "Dyn");' },
    },
    {
      id: '_doccmd-5', kind: 'flag', name: '--host', outcome: 'agrees', epistemic: 'observed', unknownReason: null,
      doc: { document: 'docs/cli.md', line: 7, written: 'table', value: '"127.0.0.1"', valueType: 'string', quote: '| `--host` | `"127.0.0.1"` |', quoteExcerpt: false },
      code: { language: 'javascript', path: 'src/cli.ts', line: 4, blob: BLOB, value: '"127.0.0.1"', valueType: 'string', quote: 'program.option("--host", "Host", "127.0.0.1");' },
    },
    {
      id: '_doccmd-6', kind: 'command', name: 'serve', outcome: 'resolves', epistemic: 'observed', unknownReason: null,
      doc: { document: 'docs/cli.md', line: 4, written: 'table', value: null, valueType: null, quote: '| `serve` | Start |', quoteExcerpt: false },
      code: { language: 'javascript', path: 'src/cli.ts', line: 2, blob: BLOB, value: null, valueType: null, quote: 'program.command("serve");' },
    },
  ],
  rowsNotListed: 0,
};

describe('the docs-and-code reference page: CLI commands and flags (R24 S3, syzygy-5dhm.121)', () => {
  it('renders all 6 command/flag classes, escapes quotes, publishes machine.json, and renders partial-coverage and unknown blocks', () => {
    if (MEMBER.state !== 'derived') throw new Error('fixture');
    const files = site({ ...MEMBER, configurationDefaults: CFG_DERIVED, commandsAndFlags: CMD_DERIVED });
    const page = files.get(PAGE)!;

    expect(page).toContain('id="basis-docs-and-code-commands"');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="cmd-disagrees"><th scope="row">Disagrees (commands and flags)</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="cmd-agrees"><th scope="row">Agrees (commands and flags)</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="cmd-resolves"><th scope="row">Resolves (commands and flags)</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="cmd-document-only"><th scope="row">Document only (commands and flags)</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="observed" data-doc-class="cmd-code-only"><th scope="row">Code only (commands and flags)</th><td>1</td>');
    expect(page).toContain('<tr data-epistemic="unknown" data-doc-class="cmd-unknown"><th scope="row">Unknown (commands and flags)</th><td>1</td>');

    expect(page).toContain('data-doc-cmd-id="_doccmd-1" data-epistemic="observed" data-doc-cmd-outcome="disagrees" data-doc-cmd-kind="flag" data-doc-cmd-name="--port"');
    expect(page).toContain('Document (table row) docs/cli.md at line 8 states default 9000: <q>| `--port` | `9000` | &lt;doc&gt;</q>');
    expect(page).toContain('Code (javascript) src/cli.ts at line 5 sets default 8080: <q>program.option(&quot;--port&quot;, &quot;Port&quot;, 8080); // &lt;code&gt;</q>');
    expect(page).toContain('data-doc-cmd-id="_doccmd-2"');
    expect(page).toContain('data-doc-cmd-id="_doccmd-3"');
    expect(page).toContain('data-doc-cmd-id="_doccmd-4"');
    expect(page).toContain('data-doc-cmd-id="_doccmd-5"');
    expect(page).toContain('data-doc-cmd-id="_doccmd-6"');
    expect(page).not.toContain('<doc>');
    expect(page).not.toContain('<code>');
    expect(page).not.toContain('<script');

    const machine = JSON.parse(files.get('machine.json')!) as { docsAndCode: { commandsAndFlags: LocalDocCommandsAndFlags } };
    expect(machine.docsAndCode.commandsAndFlags).toEqual(CMD_DERIVED);

    const partial = site({ ...MEMBER, commandsAndFlags: { ...CMD_DERIVED, codeComplete: false, unsupportedCodeFiles: 2 } }).get(PAGE)!;
    expect(partial).toContain('class="docs-and-code-commands-floor"');
    expect(partial).toContain('2 code files use a language outside rule doc-command-flag version 1');

    const unknownCmd = site({ ...MEMBER, commandsAndFlags: { state: 'unknown', why: 'corrupt-object' } }).get(PAGE)!;
    expect(unknownCmd).toContain(`CLI commands and flags at revision ${REV} are Unknown at this render: corrupt-object.`);

    expect(() => site({
      ...MEMBER,
      commandsAndFlags: { ...CMD_DERIVED, rows: [{ ...CMD_DERIVED.rows[3]!, unknownReason: 'invented' }] },
    })).toThrow('docs and code: a command row reason this version does not name');
  });
});
