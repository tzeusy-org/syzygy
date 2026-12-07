import { describe, expect, it } from 'vitest';
import type { LocalDerivedStructure, LocalDocCommandsAndFlags, LocalDocConfigDefaults, LocalDocsAndCode } from '@syzygy/polaris-generation-core/live';
import {
  POLE_DISAGREEMENTS_CSS,
  POLE_DISAGREEMENTS_LIMIT,
  POLE_DISAGREEMENTS_RULE,
  POLE_DISAGREEMENTS_RULE_VERSION,
  renderPoleDisagreementsCallout,
  selectPoleDisagreements,
} from './dossier-pole-disagreements.js';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

const REV = 'c'.repeat(40);
const BLOB = 'b'.repeat(40);
const POLICY = { policyId: 'POLARIS-DOSSIER-SCREENING-POLICY', policyVersion: '2.0.0', sha256: 'a'.repeat(64) };

const DERIVED_STRUCTURE: LocalDerivedStructure = {
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-12-07T00:00:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
};

const DOCS_AND_CODE: LocalDocsAndCode = {
  format: 'polaris-dossier-docs-and-code/1',
  state: 'derived',
  screeningPolicy: POLICY,
  rule: { rule: 'doc-reference', ruleVersion: 1 },
  documents: { candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 0, files: [], filesNotListed: 0, spansNotChecked: 0, linksNotChecked: 0, valuesLeftOut: 0 },
  code: { read: false, candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 0, unknown: 0, files: [], filesNotListed: 0 },
  counts: { resolves: 0, documentOnly: 0, unknown: 0 },
  rows: [],
  rowsNotListed: 0,
  configurationDefaults: {
    state: 'derived',
    rule: { rule: 'doc-default', ruleVersion: 1 },
    codeRule: { rule: 'limit-default', ruleVersion: 1 },
    docsComplete: true,
    codeComplete: true,
    tableRowsNotChecked: 0,
    inlineCuesNotChecked: 0,
    valuesLeftOut: 0,
    counts: { agrees: 1, disagrees: 2, documentOnly: 0, codeOnly: 0, unknown: 0 },
    rows: [
      {
        id: '_docdef-1', key: 'MAX_BATCH', outcome: 'disagrees', epistemic: 'observed', unknownReason: null,
        doc: { document: 'docs/config.md', line: 5, written: 'table', value: '250', valueType: 'integer', quote: '| MAX_BATCH | 250 | <doc>', quoteExcerpt: false },
        code: { source: 'code', kind: 'max', path: 'src/server.ts', line: 12, blob: BLOB, value: '100', valueType: 'integer', quote: 'const MAX_BATCH = 100; // <code>' },
      },
      {
        id: '_docdef-2', key: 'OTHER_LIMIT', outcome: 'disagrees', epistemic: 'observed', unknownReason: null,
        doc: { document: 'docs/other.md', line: 9, written: 'table', value: '50', valueType: 'integer', quote: '| OTHER_LIMIT | 50 |', quoteExcerpt: false },
        code: { source: 'code', kind: 'limit', path: 'unrelated/mod.ts', line: 3, blob: BLOB, value: '10', valueType: 'integer', quote: 'const OTHER_LIMIT = 10;' },
      },
      {
        id: '_docdef-3', key: 'OK_TIMEOUT', outcome: 'agrees', epistemic: 'observed', unknownReason: null,
        doc: { document: 'docs/config.md', line: 6, written: 'table', value: '30', valueType: 'integer', quote: '| OK_TIMEOUT | 30 |', quoteExcerpt: false },
        code: { source: 'code', kind: 'timeout', path: 'src/server.ts', line: 2, blob: BLOB, value: '30', valueType: 'integer', quote: 'const OK_TIMEOUT = 30;' },
      },
    ],
    rowsNotListed: 0,
  },
  commandsAndFlags: {
    state: 'derived',
    rule: { rule: 'doc-command-flag', ruleVersion: 1 },
    docsComplete: true,
    codeComplete: true,
    codeFilesRead: 1,
    codeFilesUnknown: 0,
    unsupportedCodeFiles: 0,
    tableRowsNotChecked: 0,
    inlineCuesNotChecked: 0,
    valuesLeftOut: 0,
    counts: { disagrees: 1, agrees: 0, resolves: 0, documentOnly: 0, codeOnly: 0, unknown: 0 },
    rows: [
      {
        id: '_doccmd-1', kind: 'flag', name: '--port', outcome: 'disagrees', epistemic: 'observed', unknownReason: null,
        doc: { document: 'docs/cli.md', line: 10, written: 'table', value: '9000', valueType: 'integer', quote: '| `--port` | `9000` |', quoteExcerpt: false },
        code: { language: 'javascript', path: 'src/cli.ts', line: 4, blob: BLOB, value: '8080', valueType: 'integer', quote: 'program.option("--port <n>", "Port", 8080);' },
      },
    ],
    rowsNotListed: 0,
  },
};

describe('dossier-pole-disagreements: selection and rendering (R24 S3, syzygy-5dhm.121)', () => {
  it('selects disagrees rows by exact path, top-level unit, and glossary term overlap in ranked order, ignoring agrees', () => {
    const sel = selectPoleDisagreements(
      DOCS_AND_CODE,
      new Set(['src/server.ts']),
      [{ id: 'other-limit', forms: ['other limit'] }],
    );
    expect(sel.totalMatches).toBe(3);
    expect(sel.moreCount).toBe(0);
    expect(sel.items.map((i) => [i.id, i.source, i.matchedBy, i.matchTier])).toEqual([
      ['_docdef-1', 'config-default', 'exact-path', 3],
      ['_doccmd-1', 'command-flag', 'unit', 2],
      ['_docdef-2', 'config-default', 'glossary', 1],
    ]);

    const html = renderPoleDisagreementsCallout(sel, REV, '../reference/docs-and-code.html');
    expect(html).toContain('id="docs-and-code-disagreements"');
    expect(html).toContain(`data-callout-rule="${POLE_DISAGREEMENTS_RULE}" data-callout-rule-version="${POLE_DISAGREEMENTS_RULE_VERSION}"`);
    expect(html).toContain('data-epistemic="observed"');
    expect(html).toContain('&lt;doc&gt;');
    expect(html).toContain('&lt;code&gt;');
    expect(html).not.toContain('<doc>');
    expect(html).not.toContain('<code>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<details');
    expect(html).toContain('href="../reference/docs-and-code.html"');
    expect(html).toContain('document docs/config.md line 5 states 250');
    expect(html).toContain('while src/server.ts line 12 sets 100');
    expect(html).toContain('document docs/cli.md line 10 states 9000');
    expect(html).toContain('while src/cli.ts line 4 sets 8080');

    // Same-tier tie-break (B5): `config-default` MUST sort before `command-flag` when both match at tier 3 (`exact-path`).
    const sameTier = selectPoleDisagreements(
      DOCS_AND_CODE,
      new Set(['src/server.ts', 'src/cli.ts']),
      [],
    );
    expect(sameTier.items.map((i) => [i.id, i.source, i.matchTier])).toEqual([
      ['_docdef-1', 'config-default', 3],
      ['_doccmd-1', 'command-flag', 3],
    ]);
  });

  it('caps items at POLE_DISAGREEMENTS_LIMIT and returns empty string when zero disagreements match', () => {
    const manyRows = Array.from({ length: POLE_DISAGREEMENTS_LIMIT + 3 }, (_, i) => ({
      id: `_doccmd-${i + 1}`, kind: 'flag' as const, name: `--opt-${i}`, outcome: 'disagrees' as const, epistemic: 'observed' as const, unknownReason: null,
      doc: { document: 'docs/cli.md', line: i + 1, written: 'table' as const, value: '1', valueType: 'integer', quote: 'doc', quoteExcerpt: false },
      code: { language: 'javascript', path: 'src/cli.ts', line: i + 1, blob: BLOB, value: '2', valueType: 'integer', quote: 'code' },
    }));
    const many: LocalDocsAndCode = {
      ...DOCS_AND_CODE,
      configurationDefaults: undefined,
      commandsAndFlags: { ...(DOCS_AND_CODE.commandsAndFlags as Extract<LocalDocCommandsAndFlags, { state: 'derived' }>), rows: manyRows },
    };
    const sel = selectPoleDisagreements(many, new Set(['src/cli.ts']), []);
    expect(sel.items).toHaveLength(POLE_DISAGREEMENTS_LIMIT);
    expect(sel.moreCount).toBe(3);
    expect(renderPoleDisagreementsCallout(sel, REV, '../reference/docs-and-code.html')).toContain('3 more matching disagreements on');

    const empty = selectPoleDisagreements(DOCS_AND_CODE, new Set(['other/file.ts']), []);
    expect(empty.items).toEqual([]);
    expect(renderPoleDisagreementsCallout(empty, REV, '../reference/docs-and-code.html')).toBe('');
  });

  it('renders the callout on covering Pole pages in renderLocalDossier and keeps non-disagreement Pole pages byte-identical', () => {
    const base = readingInput();
    const firstSourcePath = base.sources[0]!.path;
    const baseWithStructure = {
      ...base,
      local: {
        ...base.local,
        derivedStructure: DERIVED_STRUCTURE,
        poles: {
          whySection: 'one',
          poles: [
            { label: 'Why', sections: ['one', 'three', 'five', 'six', 'seven', 'nine', 'eight'] },
            { label: 'Replication', sections: ['two'] },
            { label: 'Near', sections: ['four'] },
          ],
        },
      },
    };
    // Render with NO disagreements: Pole page bytes must be identical with or without empty docsAndCode disagreements.
    const noDisagreeDocs: LocalDocsAndCode = {
      ...DOCS_AND_CODE,
      configurationDefaults: { ...(DOCS_AND_CODE.configurationDefaults as Extract<LocalDocConfigDefaults, { state: 'derived' }>), counts: { agrees: 0, disagrees: 0, documentOnly: 0, codeOnly: 0, unknown: 0 }, rows: [] },
      commandsAndFlags: { ...(DOCS_AND_CODE.commandsAndFlags as Extract<LocalDocCommandsAndFlags, { state: 'derived' }>), counts: { disagrees: 0, agrees: 0, resolves: 0, documentOnly: 0, codeOnly: 0, unknown: 0 }, rows: [] },
    };
    const withoutDocs = renderLocalDossier(baseWithStructure).files;
    const withEmptyDisagree = renderLocalDossier({
      ...baseWithStructure,
      local: { ...baseWithStructure.local, docsAndCode: noDisagreeDocs },
    }).files;
    // Notice the nav gains a link to docs-and-code when docsAndCode is present, so compare the Pole's <section id="pole"> body & CSS!
    const poleSection = (html: string) => html.slice(html.indexOf('<section id="pole"'), html.indexOf('</section>') + '</section>'.length);
    expect(poleSection(withEmptyDisagree.get('poles/2.html')!)).toBe(poleSection(withoutDocs.get('poles/2.html')!));
    expect(withEmptyDisagree.get('poles/2.html')).not.toContain(POLE_DISAGREEMENTS_CSS);

    // Now plant a disagreement on `firstSourcePath` (which Pole 2 cites!).
    const matchingDocs: LocalDocsAndCode = {
      ...DOCS_AND_CODE,
      commandsAndFlags: {
        ...(DOCS_AND_CODE.commandsAndFlags as Extract<LocalDocCommandsAndFlags, { state: 'derived' }>),
        rows: [{
          id: '_doccmd-1', kind: 'flag', name: '--port', outcome: 'disagrees', epistemic: 'observed', unknownReason: null,
          doc: { document: 'docs/cli.md', line: 10, written: 'table', value: '9000', valueType: 'integer', quote: '| `--port` | `9000` |', quoteExcerpt: false },
          code: { language: 'javascript', path: firstSourcePath, line: 1, blob: BLOB, value: '8080', valueType: 'integer', quote: 'program.option("--port <n>", "Port", 8080);' },
        }],
      },
    };
    const withDisagree = renderLocalDossier({
      ...baseWithStructure,
      local: { ...baseWithStructure.local, docsAndCode: matchingDocs },
    }).files;
    const pole2 = withDisagree.get('poles/2.html')!;
    expect(pole2).toContain('id="docs-and-code-disagreements"');
    expect(pole2).toContain('data-disagreement-name="--port"');
    expect(pole2).toContain('href="../reference/docs-and-code.html"');
    expect(pole2).toContain(POLE_DISAGREEMENTS_CSS);
    expect(pole2).not.toContain('<script');
  });
});
