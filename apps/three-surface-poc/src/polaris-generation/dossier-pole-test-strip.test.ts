import { describe, expect, it } from 'vitest';
import { generationAnchorId, gitBlobObjectId } from '@syzygy/polaris-generation-core';
import type { LocalDerivedStructure, LocalPageItem, LocalTestName, LocalTestNames } from '@syzygy/polaris-generation-core/live';
import { READING_SOURCE, readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';
import {
  POLE_TEST_STRIP_LIMIT,
  poleGlossaryTerms,
  renderPoleTestStrip,
  selectPoleTestStrip,
  stripTokens,
} from './dossier-pole-test-strip.js';

const testName = (id: string, name: string, path: string, line: number): LocalTestName => ({
  id, name, kind: 'test', rule: 'js-test-call', ruleVersion: 1, path, line, unit: path.split('/')[0] ?? null, epistemic: 'inferred',
});

const derivedNames = (names: readonly LocalTestName[]): LocalTestNames => ({
  format: 'polaris-dossier-test-names/1',
  state: 'derived',
  screeningPolicy: { policyId: 'declared-source', policyVersion: '2.0.0', sha256: '0'.repeat(64) },
  unitRule: { rule: 'top-level-unit', ruleVersion: 1 },
  recognizers: [],
  units: [],
  unitsNotListed: 0,
  names,
  namesNotListed: 0,
});

const glossaryItem = (id: string, term: string, aliases?: readonly string[], marking: LocalPageItem['marking'] = 'inferred'): LocalPageItem => ({
  id,
  title: term,
  term,
  ...(aliases === undefined ? {} : { aliases }),
  text: `Definition of ${term}.`,
  marking,
  unknownReason: marking === 'unknown' ? 'missing-evidence' : null,
  sourceIds: [],
  details: [],
});

describe('pole-test-strip v1: literal strip membership by glossary-term overlap', () => {
  it('tokenizes camelCase, acronyms, snake_case, and Unicode NFKC deterministically', () => {
    expect([...stripTokens('testOrderSubmit')]).toEqual(['test', 'order', 'submit']);
    expect([...stripTokens('HTTPServer_rate_limit')]).toEqual(['http', 'server', 'rate', 'limit']);
    expect([...stripTokens('token-bucket (v2)')]).toEqual(['token', 'bucket', 'v2']);
  });

  it('selects literal strip membership for a fixture, ranking by overlapScore desc then path, line, name, id asc', () => {
    const glossary: readonly LocalPageItem[] = [
      glossaryItem('g-bucket', 'token bucket', ['bucket']),
      glossaryItem('g-rate', 'rate limit'),
      glossaryItem('g-unknown', 'secret vault', undefined, 'unknown'),
      glossaryItem('g-unlinked', 'billing ledger'),
    ];
    const linked = new Set(['g-bucket', 'g-rate', 'g-unknown']);
    const poleTerms = poleGlossaryTerms(glossary, linked);
    expect(poleTerms).toEqual([
      { id: 'g-bucket', forms: ['token bucket', 'bucket'] },
      { id: 'g-rate', forms: ['rate limit'] },
    ]);

    const fixtureNames: readonly LocalTestName[] = [
      testName('_test-name-1', 'enforces max limit on queue', 'tests/queue.test.ts', 10), // only "limit", NOT "rate limit" -> excluded
      testName('_test-name-2', 'refills token bucket on tick', 'tests/bucket.test.ts', 22), // matches g-bucket (score 1)
      testName('_test-name-3', 'rateLimitWithBucketRejectsBurst', 'tests/burst.test.ts', 14), // matches g-bucket AND g-rate (score 2)
      testName('_test-name-4', 'test_rate_limit_header', 'tests/a-rate.test.ts', 5), // matches g-rate (score 1), earlier path
      testName('_test-name-5', 'checks secret vault rotation', 'tests/vault.test.ts', 8), // Unknown term -> excluded
      testName('_test-name-6', 'appends billing ledger row', 'tests/ledger.test.ts', 30), // Unlinked term -> excluded
    ];

    const selection = selectPoleTestStrip(derivedNames(fixtureNames), poleTerms);
    expect(selection.totalMatches).toBe(3);
    expect(selection.moreCount).toBe(0);
    expect(selection.items.map(i => [i.test.id, i.overlapScore, i.matchedTermIds])).toEqual([
      ['_test-name-3', 2, ['g-bucket', 'g-rate']],
      ['_test-name-4', 1, ['g-rate']],
      ['_test-name-2', 1, ['g-bucket']],
    ]);
  });

  it('caps at 8 items, discloses remainder, escapes HTML, emits no script, and links to source or test-names anchor', () => {
    const terms = [{ id: 'g-cache', forms: ['cache'] }];
    const names = Array.from({ length: POLE_TEST_STRIP_LIMIT + 3 }, (_, idx) =>
      testName(`_test-name-${idx + 1}`, `cache <case> & ${idx + 1}`, `tests/cache-${String(idx + 1).padStart(2, '0')}.test.ts`, 10 + idx));
    const selection = selectPoleTestStrip(derivedNames(names), terms);
    expect(selection.items).toHaveLength(POLE_TEST_STRIP_LIMIT);
    expect(selection.moreCount).toBe(3);

    const html = renderPoleTestStrip(
      selection,
      'a'.repeat(40),
      t => (t.id === '_test-name-1' ? '../sources/cache-01.html#L10' : `../reference/test-names.html#test-name-${t.id}`),
      '../reference/test-names.html',
    );
    expect(html).toContain('id="what-the-tests-pin-down"');
    expect(html).toContain('data-strip-rule="pole-test-strip"');
    expect(html).toContain('data-strip-rule-version="1"');
    expect(html).toContain('href="../sources/cache-01.html#L10"');
    expect(html).toContain('href="../reference/test-names.html#test-name-_test-name-2"');
    expect(html).toContain('cache &lt;case&gt; &amp; 1');
    expect(html).toContain('3 more matching tests on <a href="../reference/test-names.html">the test names page</a>.');
    expect(html).not.toContain('<script');
  });

  it('omits the strip when zero tests match or testNames is Unknown', () => {
    const terms = [{ id: 'g-cache', forms: ['cache'] }];
    const empty = selectPoleTestStrip(derivedNames([testName('_test-name-1', 'renders footer', 'tests/ui.test.ts', 4)]), terms);
    expect(empty.items).toEqual([]);
    expect(renderPoleTestStrip(empty, 'a'.repeat(40), () => '#', '../reference/test-names.html')).toBe('');

    const unknown = selectPoleTestStrip({ format: 'polaris-dossier-test-names/1', state: 'unknown', why: 'unlisted' }, terms);
    expect(unknown.items).toEqual([]);
  });

  it('renders What the tests pin down on a Pole page whose linked glossary terms overlap testNames, and omits it on non-matching Poles', () => {
    const input = readingInput();
    const rev = 'c'.repeat(40);
    const derivedStructure: LocalDerivedStructure = {
      state: 'derived', revision: rev, recordRevision: rev, capturedAt: '2026-11-22T09:30:00.000Z',
      recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
      facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
      tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
    };
    const testNames = derivedNames([
      testName('_test-name-1', 'replicaEventLoopSync', 'tests/sync.test.ts', 12),
      testName('_test-name-2', 'test_aof_append', 'tests/aof.test.ts', 44),
      testName('_test-name-3', 'unrelated_billing_check', 'tests/billing.test.ts', 7),
    ]);
    const site = renderLocalDossier({
      ...input,
      local: {
        ...input.local,
        derivedStructure,
        testNames,
        poles: {
          whySection: 'one',
          poles: [
            { label: 'Why', sections: ['one', 'three', 'five', 'six', 'seven', 'nine', 'eight'] },
            { label: 'Replication', sections: ['two'] },
            { label: 'Near', sections: ['four'] },
          ],
        },
      },
    });
    const pole2 = site.files.get('poles/2.html')!;
    expect(pole2).toContain('id="what-the-tests-pin-down"');
    expect(pole2).toContain('data-test-name-id="_test-name-1"');
    expect(pole2).toContain('data-test-name-id="_test-name-2"');
    expect(pole2).not.toContain('_test-name-3');
    expect(pole2).toContain('href="../reference/test-names.html#test-name-_test-name-1"');
    expect(pole2).toContain('<code>tests/sync.test.ts:12</code>');
    expect(pole2).not.toContain('<script');

    // Pole 3 (section 'four') links no glossary terms, so the strip is omitted cleanly.
    const pole3 = site.files.get('poles/3.html')!;
    expect(pole3).not.toContain('id="what-the-tests-pin-down"');
    expect(pole3).not.toContain('.pole-test-strip');
  });

  it('links segmented source files to the exact segment holding the line and falls back when no rendered leaf holds the line (Finding #3)', () => {
    const input = readingInput();
    const rev = 'c'.repeat(40);
    const derivedStructure: LocalDerivedStructure = {
      state: 'derived', revision: rev, recordRevision: rev, capturedAt: '2026-11-22T09:30:00.000Z',
      recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
      facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
      tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
    };
    const body = 'line1\nline2\nline3\nline4\nline5\n';
    const bytes = Buffer.from(body);
    const splitAt = Buffer.from('line1\nline2\n').length;
    const base = { ...READING_SOURCE, path: 'tests/sync.test.ts', objectId: gitBlobObjectId(body) };
    const seg0 = {
      ...base, sourceId: 'src-111111111111111111111111', body: bytes.subarray(0, splitAt).toString('utf8'),
      segment: { index: 0, count: 2, start: 0, end: splitAt, blobBytes: bytes.length },
      spans: [{ anchorId: generationAnchorId(base, 0, splitAt), start: 0, end: splitAt, text: bytes.subarray(0, splitAt).toString('utf8') }],
    };
    const seg1 = {
      ...base, sourceId: 'src-222222222222222222222222', body: bytes.subarray(splitAt).toString('utf8'),
      segment: { index: 1, count: 2, start: splitAt, end: bytes.length, blobBytes: bytes.length },
      spans: [{ anchorId: generationAnchorId(base, splitAt, bytes.length), start: 0, end: bytes.length - splitAt, text: bytes.subarray(splitAt).toString('utf8') }],
    };
    const anchor = input.local.sourceAnchors.get(READING_SOURCE.sourceId)!;
    const sourceAnchors = new Map([
      ...input.local.sourceAnchors,
      [seg0.sourceId, { ...anchor, pathLabel: seg0.path }],
      [seg1.sourceId, { ...anchor, pathLabel: seg1.path }],
    ]);
    const testNames = derivedNames([
      testName('_test-name-1', 'replicaOnSeg0', 'tests/sync.test.ts', 2), // line 2 is on seg0 (NOT seg1!)
      testName('_test-name-2', 'replicaOnSeg1', 'tests/sync.test.ts', 4), // line 4 is on seg1
      testName('_test-name-3', 'replicaMissingLine', 'tests/sync.test.ts', 99), // line 99 is in no rendered leaf
    ]);
    const site = renderLocalDossier({
      sources: [...input.sources, seg0, seg1],
      local: {
        ...input.local,
        sourceAnchors,
        derivedStructure,
        testNames,
        poles: {
          whySection: 'one',
          poles: [
            { label: 'Why', sections: ['one', 'three', 'five', 'six', 'seven', 'nine', 'eight'] },
            { label: 'Replication', sections: ['two', 'four'] },
          ],
        },
      },
    });
    const pole2 = site.files.get('poles/2.html')!;
    const machine = JSON.parse(site.files.get('machine.json')!) as { sources: { sourceId: string; page: string }[] };
    const seg0Route = machine.sources.find(s => s.sourceId === seg0.sourceId)?.page;
    const seg1Route = machine.sources.find(s => s.sourceId === seg1.sourceId)?.page;
    expect(seg0Route).toBeDefined();
    expect(seg1Route).toBeDefined();
    expect(seg0Route).not.toBe(seg1Route);
    expect(pole2).toContain(`href="../${seg0Route}#L2"`);
    expect(pole2).toContain(`href="../${seg1Route}#L4"`);
    expect(pole2).toContain('href="../reference/test-names.html#test-name-_test-name-3"');
    expect(pole2).not.toContain('#L99');
  });
});
