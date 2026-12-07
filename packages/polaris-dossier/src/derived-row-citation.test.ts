import { describe, expect, it } from 'vitest';
import type { ChangelogTimeline } from './changelog-timeline.js';
import { derivedRowCitationFindings, neededDerivedRowTables } from './derived-row-citation.js';
import type { RoughEdges } from './rough-edges.js';
import type { TestNames } from './test-names.js';

const POLICY = { policyId: 'declared-source', policyVersion: '2.0.0', sha256: '0'.repeat(64) };
const UNIT_RULE = { rule: 'top-level-unit', ruleVersion: 1 };

const TEST_NAMES: TestNames = {
  format: 'polaris-dossier-test-names/1',
  state: 'derived',
  screeningPolicy: POLICY,
  unitRule: UNIT_RULE,
  recognizers: [],
  units: [],
  unitsNotListed: 0,
  names: [
    { id: '_test-name-1', name: 'rejects expired token', kind: 'test', rule: 'js-test-call', ruleVersion: 1, path: 'tests/auth.test.ts', line: 18, unit: 'tests', epistemic: 'inferred' },
  ],
  namesNotListed: 0,
};

const ROUGH_EDGES: RoughEdges = {
  format: 'polaris-dossier-rough-edges/1',
  state: 'derived',
  screeningPolicy: POLICY,
  unitRule: UNIT_RULE,
  recognizer: { rule: 'rough-edge-marker', ruleVersion: 1, label: 'observed', candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 0, valuesLeftOut: 0, markers: 1, files: [], filesNotListed: 0 },
  units: [],
  unitsNotListed: 0,
  markers: [
    { id: '_marker-1', kind: 'todo', marker: 'TODO', path: 'src/cache.ts', line: 42, unit: 'src', blob: 'b'.repeat(40), quote: '// TODO: cap entries', epistemic: 'observed', referenceContent: null },
  ],
  markersNotListed: 0,
};

const CHANGELOG: ChangelogTimeline = {
  format: 'polaris-dossier-changelog-timeline/1',
  state: 'derived',
  screeningPolicy: POLICY,
  recognizer: { rule: 'changelog-heading', ruleVersion: 1, label: 'observed', candidates: 1, secretPathsLeftOut: 0, setApart: 0, observed: 1, unknown: 0, valuesLeftOut: 0, entries: 1, files: [], filesNotListed: 0 },
  timelines: [
    {
      path: 'CHANGELOG.md', form: 'markdown', blob: 'c'.repeat(40), entries: 1, dated: 1, earliest: '2026-01-10', latest: '2026-01-10',
      listed: [{ id: '_release-1', version: '2.0.0', writtenDate: '2026-01-10', date: '2026-01-10', line: 3, quote: '## [2.0.0] - 2026-01-10', epistemic: 'observed' }],
      entriesNotListed: 0, valuesLeftOut: 0,
    },
  ],
  rationaleCards: [
    { id: '_rationale-1', releaseId: '_release-1', version: '2.0.0', date: '2026-01-10', path: 'CHANGELOG.md', line: 4, blob: 'c'.repeat(40), quote: 'Why: switched to bounded buffers to prevent OOM', epistemic: 'observed' },
  ],
};

describe('derived-row-citation: check verifies derivedRow resolves to its exact verified file and line', () => {
  it('accepts citations whose derivedRow resolves to exact path and line across test-name, marker, release, and rationale rows', () => {
    const citations = [
      { at: '$.sections[0].paragraphs[0].citations[0]', value: { id: 'c1', path: 'tests/auth.test.ts', startLine: 18, endLine: 18, derivedRow: '_test-name-1' } },
      { at: '$.sections[0].paragraphs[0].citations[1]', value: { id: 'c2', path: 'src/cache.ts', startLine: 42, endLine: 42, derivedRow: '_marker-1' } },
      { at: '$.sections[0].paragraphs[0].citations[2]', value: { id: 'c3', path: 'CHANGELOG.md', startLine: 3, endLine: 3, derivedRow: '_release-1' } },
      { at: '$.sections[0].paragraphs[0].citations[3]', value: { id: 'c4', path: 'CHANGELOG.md', startLine: 4, endLine: 4, derivedRow: '_rationale-1' } },
      { at: '$.sections[0].paragraphs[0].citations[4]', value: { id: 'c5', path: 'src/app.ts', startLine: 1, endLine: 10 } },
    ];
    expect(neededDerivedRowTables(citations)).toEqual({ testNames: true, roughEdges: true, changelogTimeline: true });
    expect(derivedRowCitationFindings(citations, { testNames: TEST_NAMES, roughEdges: ROUGH_EDGES, changelogTimeline: CHANGELOG })).toEqual([]);
  });

  it('reports derived-row-citation when line or path mismatches, row is absent, table is Unknown, or id is malformed', () => {
    const citations = [
      { at: '$.c[0]', value: { id: 'c1', path: 'tests/auth.test.ts', startLine: 18, endLine: 19, derivedRow: '_test-name-1' } },
      { at: '$.c[1]', value: { id: 'c2', path: 'tests/other.test.ts', startLine: 18, endLine: 18, derivedRow: '_test-name-1' } },
      { at: '$.c[2]', value: { id: 'c3', path: 'tests/auth.test.ts', startLine: 18, endLine: 18, derivedRow: '_test-name-99' } },
      { at: '$.c[3]', value: { id: 'c4', path: 'src/cache.ts', startLine: 42, endLine: 42, derivedRow: '_marker-1' } },
      { at: '$.c[4]', value: { id: 'c5', path: 'CHANGELOG.md', startLine: 4, endLine: 4, derivedRow: 'bad-id' } },
    ];
    const findings = derivedRowCitationFindings(citations, {
      testNames: TEST_NAMES,
      roughEdges: { format: 'polaris-dossier-rough-edges/1', state: 'unknown', why: 'unlisted' },
      changelogTimeline: CHANGELOG,
    });
    expect(findings.map(f => [f.kind, f.at, f.citationId])).toEqual([
      ['derived-row-citation', '$.c[0]', 'c1'],
      ['derived-row-citation', '$.c[1]', 'c2'],
      ['derived-row-citation', '$.c[2].derivedRow', 'c3'],
      ['derived-row-citation', '$.c[3].derivedRow', 'c4'],
      ['derived-row-citation', '$.c[4].derivedRow', 'c5'],
    ]);
    expect(findings[0]!.detail).toContain('tests/auth.test.ts line 18');
    expect(findings[3]!.detail).toContain('roughEdges is Unknown');
  });

  it('never echoes untrusted or denied citation paths, handles null-prototype paths safely, and ignores inherited derivedRow properties', () => {
    const nullProtoPath = Object.create(null);
    const inherited = Object.create({ derivedRow: '_marker-1' }) as Record<string, unknown>;
    inherited['id'] = 'c-inh';
    inherited['path'] = 'src/app.ts';
    inherited['startLine'] = 1;
    inherited['endLine'] = 1;
    expect(neededDerivedRowTables([{ at: '$.inh', value: inherited }])).toEqual({
      testNames: false, roughEdges: false, changelogTimeline: false,
    });

    const findings = derivedRowCitationFindings(
      [
        { at: '$.c[0]', value: { id: 'c-env', path: '.env', startLine: 1, endLine: 1, derivedRow: '_test-name-1' } },
        { at: '$.c[1]', value: { id: 'c-key', path: 'keys/server.pem', startLine: 1, endLine: 1, derivedRow: '_test-name-1' } },
        { at: '$.c[2]', value: { id: 'c-np', path: nullProtoPath, startLine: 1, endLine: 1, derivedRow: '_test-name-1' } },
        { at: '$.inh', value: inherited },
      ],
      { testNames: TEST_NAMES, roughEdges: ROUGH_EDGES, changelogTimeline: CHANGELOG },
    );
    expect(findings).toHaveLength(3);
    for (const f of findings) {
      expect(f.kind).toBe('derived-row-citation');
      expect(f.detail).not.toContain('.env');
      expect(f.detail).not.toContain('server.pem');
      expect(f.detail).toContain('tests/auth.test.ts line 18');
    }
  });
});
