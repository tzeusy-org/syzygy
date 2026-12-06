import { describe, expect, it } from 'vitest';
import {
  extractCitedBlocks,
  mergeDrafts,
  normalizeCitations,
  projectRunsOntoPooledClusters,
} from './draft-merge.js';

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
    diagrams?: readonly unknown[];
    deepDives?: readonly unknown[];
    unresolved?: readonly unknown[];
  } = {},
) => ({
  schemaVersion: 'polaris-dossier-local-draft-v4',
  pinnedRevision: options.commit ?? COMMIT,
  title: 'Fixture Dossier',
  ...(options.intro !== undefined ? { introduction: options.intro } : {}),
  ...(options.proposition !== undefined ? { understanding: { proposition: options.proposition } } : {}),
  sections,
  diagrams: options.diagrams ?? [],
  deepDives: options.deepDives ?? [],
  unresolved: options.unresolved ?? [],
});

describe('mergeDrafts (offline deterministic two-author merge)', () => {
  it('aligns overlapping spans, keeps the union under one outline, lists conflicts, and preserves block conservation when a primary block has both a conflict and a dedup', () => {
    const draftA = makeDraft([
      {
        id: 'sec-loop',
        title: 'Event Loop',
        paragraphs: [
          makeBlock('a-shared', 'The event loop polls epoll and dispatches readable sockets.', [
            { path: 'src/ae.c', startLine: 10, endLine: 20 },
          ]),
          // Matches b-shared (identical text/label) AND conflicts with b-shared-conflict on same primary block!
          makeBlock('a-shared-alt', 'The event loop polls epoll and dispatches readable sockets.', [
            { path: 'src/ae.c', startLine: 10, endLine: 25 },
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
          makeBlock('b-only-same-path', 'aeDeleteFileEvent removes the mask from the multiplexer.', [
            { path: 'src/ae.c', startLine: 150, endLine: 160 },
          ]),
          makeBlock('b-only-new-path', 'Hash tables rehash incrementally across dict operations.', [
            { path: 'src/dict.c', startLine: 1, endLine: 30 },
          ]),
        ],
      },
    ]);

    // Also add a secondary block that conflicts with b-shared so b-shared has BOTH dedups and a conflict.
    (draftA.sections[0]!.paragraphs as unknown[]).push(
      makeBlock('a-conflict-on-shared', 'The event loop delegates socket polling to worker threads.', [
        { path: 'src/ae.c', startLine: 10, endLine: 25 },
      ]),
    );

    const result = mergeDrafts(draftA, draftB, {
      pooledCeiling: {
        distinctPaths: 6,
        distinctCitedLines: 200,
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Draft B has 115 distinct cited lines vs Draft A's 74 -> B's outline is chosen.
    expect(result.outlineChoice.chosen).toBe('B');
    expect(result.outlineChoice.basis).toBe('cited-lines');

    // All 3 conflicts are explicitly listed, never silently dropped:
    // 1) a-conflict-on-shared vs b-shared (same span, divergent claim)
    // 2) a-conflict-same vs b-conflict-same (same span, divergent claim)
    // 3) a-conflict-diff-ev vs b-conflict-diff-ev (overlapping span, different evidence)
    expect(result.conflicts).toHaveLength(3);
    expect(result.conflicts.filter((c) => c.kind === 'same-span-divergent-claim')).toHaveLength(2);
    expect(result.conflicts.filter((c) => c.kind === 'overlapping-span-different-evidence')).toHaveLength(1);
    for (const conflict of result.conflicts) {
      expect(conflict.resolution).toBe('unresolved-for-editor');
    }
    const diffEvConflict = result.conflicts.find((c) => c.differentEvidence);
    expect(diffEvConflict?.overlap.sharedSpans).toEqual([{ path: 'src/aof.c', startLine: 60, endLine: 70 }]);

    // Exact block accounting & conservation invariants (even though b-shared had BOTH 2 dedups AND 1 conflict!):
    const b = result.coverage.blocks;
    expect(b.primary).toBe(5);
    expect(b.secondary).toBe(6);
    expect(b.identicalDeduplicated).toBe(2);
    expect(b.conflictingPairs).toBe(3);
    expect(b.secondaryOnly).toBe(1);
    expect(b.secondaryOnly + b.conflictingPairs + b.identicalDeduplicated).toBe(b.secondary);
    expect(b.totalMergedBlocks).toBe(9);
    expect(b.primary + b.secondaryOnly + b.conflictingPairs).toBe(b.totalMergedBlocks);

    // Exact additive set-union coverage literals:
    expect(result.coverage.distinctPaths.primary).toBe(5);
    expect(result.coverage.distinctPaths.secondary).toBe(3);
    expect(result.coverage.distinctPaths.merged).toBe(5);
    expect(result.coverage.distinctPaths.pooledCeiling).toBe(6);
    expect(result.coverage.distinctPaths.mergedShareOfCeiling).toBe(0.833);

    // Primary lines = 16+21+26+11+11+30 = 115; secondary adds aof.c:50..59 (10) + ae.c:80..95 (16) = 26 -> 141
    expect(result.coverage.distinctCitedLines.primary).toBe(115);
    expect(result.coverage.distinctCitedLines.secondary).toBe(74);
    expect(result.coverage.distinctCitedLines.merged).toBe(141);
    expect(result.coverage.distinctCitedLines.gainOverPrimary).toBe(26);
    expect(result.coverage.distinctCitedLines.mergedShareOfCeiling).toBe(0.705);

    // Exact 2-run cluster counts:
    // At 'any': 5 primary clusters, secondary adds 1 disjoint cluster (a-only) -> 6 merged.
    expect(result.coverage.clusters.any).toEqual({
      threshold: 'any',
      primaryClusters: 5,
      secondaryClusters: 4,
      mergedClusters: 6,
      secondaryAddsClusters: 1,
      secondaryAddsShareOfPrimary: 0.2,
    });
    // At strict 0.5: a-conflict-diff-ev (21 lines) vs b-conflict-diff-ev (37 lines) has 11/47 = 0.234 < 0.5 -> adds 1 more cluster!
    expect(result.coverage.clusters.strict).toEqual({
      threshold: 0.5,
      primaryClusters: 5,
      secondaryClusters: 4,
      mergedClusters: 7,
      secondaryAddsClusters: 2,
      secondaryAddsShareOfPrimary: 0.4,
    });
  });

  it('chooses the outline whose thesis the inventory supports better and preserves deepDives as dedicated outline buckets', () => {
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
        deepDives: [
          {
            id: 'dd-persistence',
            title: 'Persistence Deep Dive',
            sectionId: 'b-sec',
            paragraphs: [
              makeBlock('b-dd-1', 'RDB snapshots fork a child process.', [{ path: 'src/rdb.c', startLine: 10, endLine: 25 }]),
            ],
          },
        ],
      },
    );

    const result = mergeDrafts(draftA, draftB, { inventory });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.outlineChoice.chosen).toBe('B');
    expect(result.outlineChoice.basis).toBe('inventory-thesis-coverage');
    expect(result.outlineChoice.scores.A.thesisInventoryCovered).toBe(1);
    expect(result.outlineChoice.scores.B.thesisInventoryCovered).toBe(2);
    expect(result.outline.map((s) => s.id)).toEqual([
      '__introduction__',
      'b-sec',
      'dd-persistence',
      '__secondary_additions__',
    ]);
    const ddBucket = result.outline.find((s) => s.id === 'dd-persistence');
    expect(ddBucket?.origin).toBe('primary-outline');
    expect(ddBucket?.blocks.map((blk) => blk.sourceBlockId)).toEqual(['b-dd-1']);
  });

  it('parses diagram epistemic/label/from/to and unresolved reasons, refusing silent deduplication of distinct diagram edges or empty-text blocks', () => {
    const draftA = makeDraft([], {
      diagrams: [
        {
          id: 'd-flow',
          kind: 'dataflow',
          title: 'Command Flow',
          sectionId: 'sec-1',
          nodes: [
            {
              id: 'w-read',
              label: 'Read query buffer',
              epistemic: 'inferred',
              citations: [{ path: 'src/networking.c', startLine: 10, endLine: 20 }],
            },
          ],
          edges: [
            {
              id: 'we2',
              from: 'w-read',
              to: 'w-parse',
              label: 'parse command',
              epistemic: 'inferred',
              citations: [{ path: 'src/networking.c', startLine: 30, endLine: 45 }],
            },
          ],
        },
      ],
      unresolved: [
        {
          id: 'u-1',
          question: 'How does module X behave?',
          reason: 'Module X is absent from this clone.',
          citations: [{ path: 'modules/README.md', startLine: 1, endLine: 10 }],
        },
      ],
    });

    const draftB = makeDraft([], {
      diagrams: [
        {
          id: 'd-flow-b',
          kind: 'dataflow',
          title: 'Command Flow B',
          sectionId: 'sec-2',
          nodes: [
            {
              // Identical display text and epistemic label -> deduplicated
              id: 'n-read',
              label: 'Read query buffer',
              epistemic: 'inferred',
              citations: [{ path: 'src/networking.c', startLine: 10, endLine: 20 }],
            },
          ],
          edges: [
            {
              // Same display label, DIFFERENT endpoints (n-read -> n-parse vs w-read -> w-parse) -> CONFLICT!
              id: 'f3',
              from: 'n-read',
              to: 'n-parse',
              label: 'parse command',
              epistemic: 'inferred',
              citations: [{ path: 'src/networking.c', startLine: 30, endLine: 45 }],
            },
          ],
        },
      ],
      unresolved: [
        {
          // Same question, DIFFERENT reason -> CONFLICT!
          id: 'u-2',
          question: 'How does module X behave?',
          reason: 'Module X requires a build step outside the sandbox.',
          citations: [{ path: 'modules/README.md', startLine: 1, endLine: 10 }],
        },
      ],
    });

    const result = mergeDrafts(draftA, draftB);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.coverage.blocks.identicalDeduplicated).toBe(1); // node 'Read query buffer'
    expect(result.conflicts).toHaveLength(2); // edge endpoints conflict + unresolved reason conflict
    const edgeConflict = result.conflicts.find((c) => c.primary.blockId === 'we2');
    expect(edgeConflict).toBeDefined();
    expect(edgeConflict?.primary.label).toBe('inferred');
    expect(edgeConflict?.primary.text).toBe('w-read -> w-parse parse command');
    expect(edgeConflict?.secondary.text).toBe('n-read -> n-parse parse command');

    // Empty-text blocks with no semantic fields must never silently deduplicate.
    const bareA = makeDraft([{ id: 's1', title: 'S1', paragraphs: [{ id: 'p1', citations: [{ path: 'a.c', startLine: 1, endLine: 5 }] }] }]);
    const bareB = makeDraft([{ id: 's2', title: 'S2', paragraphs: [{ id: 'p2', citations: [{ path: 'a.c', startLine: 1, endLine: 5 }] }] }]);
    const bareMerge = mergeDrafts(bareA, bareB);
    expect(bareMerge.ok).toBe(true);
    if (bareMerge.ok) {
      expect(bareMerge.coverage.blocks.identicalDeduplicated).toBe(0);
      expect(bareMerge.conflicts).toHaveLength(1);
    }
  });

  it('is byte-for-byte deterministic and symmetric under argument swap (A, B) vs (B, A)', () => {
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
          makeBlock('b-2', 'Claim B2 disjoint', [{ path: 'src/z.c', startLine: 1, endLine: 25 }]),
        ],
      },
    ]);

    const ab1 = mergeDrafts(draftA, draftB);
    const ab2 = mergeDrafts(draftA, draftB);
    expect(JSON.stringify(ab2)).toBe(JSON.stringify(ab1));

    const ba = mergeDrafts(draftB, draftA);
    expect(ab1.ok && ba.ok).toBe(true);
    if (!ab1.ok || !ba.ok) return;

    // Draft B has 36 cited lines vs Draft A's 20, so B wins as primary in both orientations.
    expect(ab1.outlineChoice.chosen).toBe('B');
    expect(ba.outlineChoice.chosen).toBe('A');
    expect(ab1.outlineChoice.basis).toBe(ba.outlineChoice.basis);
    expect(ab1.conflicts).toHaveLength(ba.conflicts.length);
    expect(ab1.coverage).toEqual(ba.coverage);
    expect(ab1.outline.map((s) => s.id)).toEqual(ba.outline.map((s) => s.id));
  });

  it('validates citations strictly, handles empty/disjoint/identical/mismatch edge cases, and projects pairs onto N-run pooled clusters', () => {
    // 1. normalizeCitations accepts omitted endLine (undefined) and rejects malformed endLine values.
    expect(normalizeCitations([
      { path: 'src/ok.c', startLine: 5 },
      { path: 'src/bad-zero.c', startLine: 5, endLine: 0 },
      { path: 'src/bad-neg.c', startLine: 5, endLine: -1 },
      { path: 'src/bad-str.c', startLine: 5, endLine: 'bad' },
      { path: 'src/bad-null.c', startLine: 5, endLine: null },
      { path: 'src/bad-order.c', startLine: 10, endLine: 5 },
    ])).toEqual([{ path: 'src/ok.c', startLine: 5, endLine: 5 }]);

    // 2. Commit mismatch refused fail-fast.
    const mismatch = mergeDrafts(
      makeDraft([], { commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
      makeDraft([], { commit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' }),
    );
    expect(mismatch.ok).toBe(false);

    // 3. Empty drafts produce an empty merge with zero conflicts.
    const empty = mergeDrafts(makeDraft([]), makeDraft([]));
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.blocks).toEqual([]);
      expect(empty.conflicts).toEqual([]);
      expect(empty.coverage.distinctPaths.merged).toBe(0);
    }

    // 4. Disjoint drafts produce a pure union with zero conflicts.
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

    // 5. Identical drafts deduplicate with zero conflicts and zero coverage gain.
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

    // 6. N-run cluster projection: run C bridges two disjoint blocks in run A and run B,
    // collapsing the 3-run partition to 1 cluster (so mergedShareOfCeiling is 1.0, never 2/1 = 2.0!).
    const runA = extractCitedBlocks(makeDraft([{ id: 's', title: 'S', paragraphs: [makeBlock('a1', 'A', [{ path: 'f.c', startLine: 1, endLine: 5 }])] }]), 'A');
    const runB = extractCitedBlocks(makeDraft([{ id: 's', title: 'S', paragraphs: [makeBlock('b1', 'B', [{ path: 'f.c', startLine: 10, endLine: 15 }])] }]), 'A');
    const runC = extractCitedBlocks(makeDraft([{ id: 's', title: 'S', paragraphs: [makeBlock('c1', 'C', [{ path: 'f.c', startLine: 1, endLine: 15 }])] }]), 'A');
    const proj = projectRunsOntoPooledClusters({ runA, runB, runC }, 'runA', 'runB', 'any');
    expect(proj).toEqual({
      threshold: 'any',
      cohortRuns: 3,
      pooledCeilingClusters: 1,
      primaryRunId: 'runA',
      secondaryRunId: 'runB',
      primaryClustersInPool: 1,
      secondaryClustersInPool: 1,
      mergedClustersInPool: 1,
      secondaryAddsClustersInPool: 0,
      primaryShareOfCeiling: 1,
      secondaryShareOfCeiling: 1,
      mergedShareOfCeiling: 1,
      gainOverPrimaryShareOfCeiling: 0,
    });
  });
});
