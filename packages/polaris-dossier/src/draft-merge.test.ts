import { describe, expect, it } from 'vitest';
import { mergeDrafts } from './draft-merge.js';

const COMMIT = '498ecd0d6d007db11ddb3aea9428552598a78622';

const makeBlock = (
  id: string,
  text: string,
  citations: readonly { path: string; startLine: number; endLine: number }[],
  label = 'inferred',
) => ({ id, label, text, citations });

const makeDraft = (
  sections: readonly { id: string; title: string; paragraphs: readonly unknown[] }[],
  options: {
    commit?: string;
    intro?: unknown;
    proposition?: readonly unknown[];
    unresolved?: readonly unknown[];
  } = {},
) => ({
  schemaVersion: 'polaris-dossier-local-draft-v4',
  pinnedRevision: options.commit ?? COMMIT,
  title: 'Fixture Dossier',
  ...(options.intro !== undefined ? { introduction: options.intro } : {}),
  ...(options.proposition !== undefined ? { understanding: { proposition: options.proposition } } : {}),
  sections,
  diagrams: [],
  deepDives: [],
  unresolved: options.unresolved ?? [],
});

describe('mergeDrafts (offline deterministic two-author merge)', () => {
  it('aligns overlapping spans, keeps the union under one outline, and lists conflicts without silently picking either side', () => {
    const draftA = makeDraft([
      {
        id: 'sec-loop',
        title: 'Event Loop',
        paragraphs: [
          makeBlock('a-shared', 'The event loop polls epoll and dispatches readable sockets.', [
            { path: 'src/ae.c', startLine: 10, endLine: 20 },
          ]),
          makeBlock('a-conflict-same', 'Commands execute strictly on the main thread.', [
            { path: 'src/server.c', startLine: 100, endLine: 120 },
          ]),
          makeBlock('a-conflict-diff-ev', 'Persistence flushes AOF synchronously on every command.', [
            { path: 'src/aof.c', startLine: 50, endLine: 70 },
          ]),
          makeBlock('a-only', 'Time events run after file events in each tick.', [
            { path: 'src/ae.c', startLine: 80, endLine: 95 },
          ]),
        ],
      },
    ]);

    const draftB = makeDraft([
      {
        id: 'sec-runtime',
        title: 'Runtime Architecture',
        paragraphs: [
          // Identical claim on overlapping span -> deduplicated cleanly
          makeBlock('b-shared', 'The event loop polls epoll and dispatches readable sockets.', [
            { path: 'src/ae.c', startLine: 10, endLine: 25 },
          ]),
          // Exact same span, conflicting claim -> same-span-divergent-claim
          makeBlock('b-conflict-same', 'Socket I/O reads and writes can be offloaded to I/O threads.', [
            { path: 'src/server.c', startLine: 100, endLine: 120 },
          ]),
          // Overlapping span with additional distinct evidence -> overlapping-span-different-evidence
          makeBlock('b-conflict-diff-ev', 'AOF fsync policy defaults to everysec rather than always.', [
            { path: 'src/aof.c', startLine: 60, endLine: 85 },
            { path: 'src/config.c', startLine: 200, endLine: 210 },
          ]),
          // Disjoint span on a path already in sec-loop -> placed in sec-loop
          makeBlock('b-only-same-path', 'aeDeleteFileEvent removes the mask from the multiplexer.', [
            { path: 'src/ae.c', startLine: 150, endLine: 160 },
          ]),
          // Disjoint span on a brand-new path -> placed in secondary additions
          makeBlock('b-only-new-path', 'Hash tables rehash incrementally across dict operations.', [
            { path: 'src/dict.c', startLine: 1, endLine: 30 },
          ]),
        ],
      },
    ]);

    const result = mergeDrafts(draftA, draftB, {
      pooledCeiling: {
        distinctPaths: 6,
        distinctCitedLines: 200,
        clustersAny: 10,
        clustersStrict: 10,
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Draft B has more distinct cited lines (16+21+26+11+11+30 = 115 vs 11+21+21+16 = 69), so B's outline is chosen when no inventory is passed.
    expect(result.outlineChoice.chosen).toBe('B');
    expect(result.outlineChoice.basis).toBe('cited-lines');

    // Both conflicts are explicitly listed, never silently dropped.
    expect(result.conflicts).toHaveLength(2);
    const sameSpanConflict = result.conflicts.find((c) => !c.differentEvidence);
    const diffEvConflict = result.conflicts.find((c) => c.differentEvidence);
    expect(sameSpanConflict).toBeDefined();
    expect(sameSpanConflict?.kind).toBe('same-span-divergent-claim');
    expect(sameSpanConflict?.resolution).toBe('unresolved-for-editor');
    expect(diffEvConflict).toBeDefined();
    expect(diffEvConflict?.kind).toBe('overlapping-span-different-evidence');
    expect(diffEvConflict?.resolution).toBe('unresolved-for-editor');
    expect(diffEvConflict?.overlap.sharedSpans).toEqual([{ path: 'src/aof.c', startLine: 60, endLine: 70 }]);

    // Both sides of each conflict remain in merged blocks, plus the deduplicated block and disjoint additions.
    expect(result.coverage.blocks.identicalDeduplicated).toBe(1);
    expect(result.coverage.blocks.conflictingPairs).toBe(2);
    expect(result.coverage.blocks.secondaryOnly).toBe(1); // a-only
    expect(result.coverage.blocks.totalMergedBlocks).toBe(8); // 5 primary + 2 conflicting secondary + 1 secondary-only

    // Union of cited paths covers all 5 distinct paths (ae.c, server.c, aof.c, config.c, dict.c)
    expect(result.coverage.distinctPaths.merged).toBe(5);
    expect(result.coverage.distinctPaths.pooledCeiling).toBe(6);
    expect(result.coverage.distinctPaths.mergedShareOfCeiling).toBe(0.833);

    // Secondary adds strictly positive cited lines and clusters over primary.
    expect(result.coverage.distinctCitedLines.gainOverPrimary).toBeGreaterThan(0);
    expect(result.coverage.clusters.any.secondaryAddsClusters).toBe(1);
    expect(result.coverage.clusters.strict.secondaryAddsClusters).toBeGreaterThanOrEqual(1);
  });

  it('chooses the outline whose thesis the inventory supports better (coverage count, not model judgement)', () => {
    const inventory = {
      entries: [
        { id: 'inv-1', citations: [{ path: 'src/server.c', startLine: 1, endLine: 50 }] },
        { id: 'inv-2', citations: [{ path: 'src/ae.c', startLine: 1, endLine: 40 }] },
        { id: 'inv-3', citations: [{ path: 'src/dict.c', startLine: 1, endLine: 40 }] },
      ],
    };

    const draftA = makeDraft(
      [
        {
          id: 'a-sec',
          title: 'Outline A',
          paragraphs: [
            makeBlock('a-1', 'Large body block covering many lines.', [{ path: 'src/other.c', startLine: 1, endLine: 500 }]),
          ],
        },
      ],
      {
        intro: makeBlock('a-intro', 'Thesis A covers one entry.', [{ path: 'src/server.c', startLine: 5, endLine: 10 }]),
      },
    );

    const draftB = makeDraft(
      [
        {
          id: 'b-sec',
          title: 'Outline B',
          paragraphs: [
            makeBlock('b-1', 'Smaller body block.', [{ path: 'src/dict.c', startLine: 5, endLine: 15 }]),
          ],
        },
      ],
      {
        intro: makeBlock('b-intro', 'Thesis B covers two entries.', [
          { path: 'src/server.c', startLine: 10, endLine: 20 },
          { path: 'src/ae.c', startLine: 10, endLine: 20 },
        ]),
      },
    );

    const result = mergeDrafts(draftA, draftB, { inventory });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.outlineChoice.chosen).toBe('B');
    expect(result.outlineChoice.basis).toBe('inventory-thesis-coverage');
    expect(result.outlineChoice.scores.A.thesisInventoryCovered).toBe(1);
    expect(result.outlineChoice.scores.B.thesisInventoryCovered).toBe(2);
    expect(result.outline.some((s) => s.id === 'b-sec')).toBe(true);
  });

  it('is byte-for-byte deterministic across repeated invocations', () => {
    const draftA = makeDraft([
      {
        id: 'sec-1',
        title: 'One',
        paragraphs: [
          makeBlock('a-1', 'Claim A1', [{ path: 'src/x.c', startLine: 1, endLine: 10 }]),
          makeBlock('a-2', 'Claim A2', [{ path: 'src/y.c', startLine: 1, endLine: 10 }]),
        ],
      },
    ]);
    const draftB = makeDraft([
      {
        id: 'sec-2',
        title: 'Two',
        paragraphs: [
          makeBlock('b-1', 'Claim B1 differs', [{ path: 'src/x.c', startLine: 5, endLine: 15 }]),
          makeBlock('b-2', 'Claim B2 disjoint', [{ path: 'src/z.c', startLine: 1, endLine: 10 }]),
        ],
      },
    ]);

    const first = JSON.stringify(mergeDrafts(draftA, draftB));
    const second = JSON.stringify(mergeDrafts(draftA, draftB));
    expect(second).toBe(first);
  });

  it('handles edge cases: commit mismatch, empty drafts, disjoint drafts, and identical drafts', () => {
    // 1. Commit mismatch is refused fail-fast.
    const mismatch = mergeDrafts(
      makeDraft([], { commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
      makeDraft([], { commit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' }),
    );
    expect(mismatch.ok).toBe(false);

    // 2. Empty drafts produce an empty merge with zero conflicts.
    const empty = mergeDrafts(makeDraft([]), makeDraft([]));
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.blocks).toEqual([]);
      expect(empty.conflicts).toEqual([]);
      expect(empty.coverage.distinctPaths.merged).toBe(0);
    }

    // 3. Disjoint drafts produce a pure union with zero conflicts.
    const disjoint = mergeDrafts(
      makeDraft([{ id: 's1', title: 'S1', paragraphs: [makeBlock('a1', 'Alpha', [{ path: 'src/a.c', startLine: 1, endLine: 10 }])] }]),
      makeDraft([{ id: 's2', title: 'S2', paragraphs: [makeBlock('b1', 'Beta', [{ path: 'src/b.c', startLine: 1, endLine: 10 }])] }]),
    );
    expect(disjoint.ok).toBe(true);
    if (disjoint.ok) {
      expect(disjoint.conflicts).toEqual([]);
      expect(disjoint.coverage.blocks.totalMergedBlocks).toBe(2);
      expect(disjoint.coverage.distinctPaths.merged).toBe(2);
      expect(disjoint.coverage.clusters.any.secondaryAddsClusters).toBe(1);
      expect(disjoint.coverage.clusters.strict.secondaryAddsClusters).toBe(1);
    }

    // 4. Identical drafts deduplicate with zero conflicts and zero coverage gain.
    const single = makeDraft([
      { id: 's1', title: 'S1', paragraphs: [makeBlock('x1', 'Exact same claim', [{ path: 'src/a.c', startLine: 1, endLine: 10 }])] },
    ]);
    const identical = mergeDrafts(single, single);
    expect(identical.ok).toBe(true);
    if (identical.ok) {
      expect(identical.conflicts).toEqual([]);
      expect(identical.coverage.blocks.identicalDeduplicated).toBe(1);
      expect(identical.coverage.blocks.totalMergedBlocks).toBe(1);
      expect(identical.coverage.distinctCitedLines.gainOverPrimary).toBe(0);
      expect(identical.coverage.clusters.any.secondaryAddsClusters).toBe(0);
    }
  });
});
