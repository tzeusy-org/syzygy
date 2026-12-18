import { describe, expect, it } from 'vitest';
import {
  auditLensChromaInvariance,
  buildSampleOntologicalPrDiff,
  buildSampleOntologicalPrLcov,
  CHANNEL_REGISTRY,
  compilePullRequestDiff,
  MAP_PR_DIFF_SCHEMA,
  parseLcovCoverage,
  parseUnifiedDiffAddedLines,
  projectCity,
  SEC5_WITHHELD_PLACEHOLDER,
  type OrrerySnapshot,
} from './index.js';

function makeBaseSnapshot(): OrrerySnapshot {
  return {
    schemaVersion: 'map-snapshot/1.0',
    projectId: 'demo-repo',
    projectName: 'Demo Repo',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'abc1234',
      capturedAt: '2026-12-18T10:00:00Z',
      asOfInstant: '2026-12-18T10:00:00Z',
      sourceLabel: 'main',
      freshness: 'fresh',
    },
    capabilities: [
      { id: 'engine', name: 'Engine Core', declaredBy: 'openspec/specs/engine/spec.md' },
      { id: 'api', name: 'HTTP API', declaredBy: 'openspec/specs/api/spec.md' },
    ],
    files: [
      {
        id: 'f:commit',
        path: 'src/engine/commit.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 220,
        sizeBytes: 6400,
        commitCount: 18,
        lastCommitDaysAgo: 3,
        hasPairedTest: true,
        testFileCount: 2,
        testLinkage: 'direct-import',
        imports: [],
        capabilityIds: ['engine'],
        crateOrGroup: 'src/engine',
      },
      {
        id: 'f:handler',
        path: 'src/api/handler.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 150,
        sizeBytes: 4200,
        commitCount: 5,
        lastCommitDaysAgo: 20,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'stem-paired',
        imports: ['src/engine/commit.ts'],
        capabilityIds: ['api'],
        crateOrGroup: 'src/api',
      },
      {
        id: 'f:legacy',
        path: 'src/engine/legacy.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 95,
        sizeBytes: 2500,
        commitCount: 2,
        lastCommitDaysAgo: 90,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: [],
        capabilityIds: ['engine'],
        crateOrGroup: 'src/engine',
      },
      {
        id: 'f:untested-mod',
        path: 'src/api/auth.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 110,
        sizeBytes: 3100,
        commitCount: 4,
        lastCommitDaysAgo: 12,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: ['src/engine/commit.ts'],
        capabilityIds: ['api'],
        crateOrGroup: 'src/api',
      },
    ],
    secretExclusions: {
      sealedZoneCount: 0,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: false,
      excludedPathDigests: [],
    },
  };
}

describe('REQ-orrery-map-surface-019: PR diff rendering, layered test delta & lens-aware overlays', () => {
  it('keeps CHANNEL_REGISTRY palette chroma/green invariance intact with PR channels', () => {
    const audit = auditLensChromaInvariance(CHANNEL_REGISTRY);
    expect(audit.ok).toBe(true);
    expect(audit.violations).toEqual([]);
    expect(CHANNEL_REGISTRY['color:pr-diff-status']?.adoptionRef).toBe('RFC-0009/A-527');
    expect(CHANNEL_REGISTRY['color:pr-test-delta']?.adoptionRef).toBe('RFC-0009/A-527');
    expect(CHANNEL_REGISTRY['diorama-pr-diff-overlay']?.adoptionRef).toBe('RFC-0009/A-527');
  });

  it('parses LCOV line hits and unified diff added line ranges deterministically', () => {
    const lcov = [
      'TN:test',
      'SF:/workspace/repo/src/engine/commit.ts',
      'DA:10,3',
      'DA:11,0',
      'DA:12,5',
      'end_of_record',
      'SF:.env.production',
      'DA:1,1',
      'end_of_record',
    ].join('\n');
    const parsed = parseLcovCoverage(lcov);
    expect(parsed['src/engine/commit.ts']).toEqual({
      coveredLines: [10, 12],
      uncoveredLines: [11],
    });
    // Secret-excluded paths are dropped fail-closed!
    expect(parsed['.env.production']).toBeUndefined();

    const unified = [
      'diff --git a/src/engine/commit.ts b/src/engine/commit.ts',
      '--- a/src/engine/commit.ts',
      '+++ b/src/engine/commit.ts',
      '@@ -9,0 +10,3 @@ export function commit() {',
      '+const a = 1;',
      '+const b = 2;',
      '+const c = 3;',
      '@@ -40,2 +45 @@',
      '+return a + b + c;',
    ].join('\n');
    const added = parseUnifiedDiffAddedLines(unified);
    expect(added['src/engine/commit.ts']).toEqual([10, 11, 12, 45]);
  });

  it('computes shaded diff buildings, static test deltas, blast radius, and Unknown verification when LCOV is absent', () => {
    const snap = makeBaseSnapshot();
    const baseProj = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const baseDigestBefore = baseProj.projectionDigest;

    const compiled = compilePullRequestDiff(snap, baseProj, {
      metadata: {
        number: 108,
        title: 'Add batching and refactor commit path',
        author: 'alice',
        baseRef: 'main',
        headRef: 'feat/batching',
        baseSha: 'abc1234',
        headSha: 'def5678',
        mergeBaseSha: 'abc1234',
        externalUrl: 'https://github.com/org/demo-repo/pull/108',
      },
      files: [
        {
          path: 'src/engine/commit.ts',
          status: 'modified',
          additions: 40,
          deletions: 8,
          addedLines: [10, 11, 12, 13, 14],
        },
        {
          path: 'src/engine/commit.test.ts',
          status: 'added',
          additions: 65,
          deletions: 0,
          imports: ['src/engine/commit.ts'],
          capabilityIds: ['engine'],
        },
        {
          path: 'src/api/handler.ts',
          status: 'modified',
          additions: 18,
          deletions: 2,
          addedLines: [30, 31, 32, 33],
        },
        {
          path: 'src/api/new-route.ts',
          status: 'added',
          additions: 55,
          deletions: 0,
          addedLines: [1, 2, 3, 4],
          capabilityIds: ['api'],
        },
        {
          path: 'src/engine/legacy.ts',
          status: 'deleted',
          additions: 0,
          deletions: 95,
        },
      ],
    });

    expect(compiled.schemaVersion).toBe(MAP_PR_DIFF_SCHEMA);
    expect(compiled.scenarioContext).toBe('base');
    expect(compiled.altersTargetBranchTruth).toBe(false);
    expect(compiled.altersHomeCoordinates).toBe(false);
    expect(baseProj.projectionDigest).toBe(baseDigestBefore);

    // External URL is non-authoritative provenance
    expect(compiled.metadata.externalUrl?.authoritative).toBe(false);
    expect(compiled.metadata.externalUrl?.provider).toBe('github');

    // Static test-delta classification:
    // commit.ts -> tested-in-pr-direct (commit.test.ts imports + stem-matches it)
    // handler.ts -> existing-test-only (base had stem-paired test, PR touched no test in src/api)
    // new-route.ts -> untested-in-pr (new file with no test linkage -> Unknown!)
    // commit.test.ts -> test-file-delta
    // legacy.ts -> deleted (non-code / excluded from new-code denominator)
    expect(compiled.byPath['src/engine/commit.ts']?.staticTestDelta).toBe('tested-in-pr-direct');
    expect(compiled.byPath['src/engine/commit.ts']?.linkedPrTestPaths).toEqual(['src/engine/commit.test.ts']);
    expect(compiled.byPath['src/api/handler.ts']?.staticTestDelta).toBe('existing-test-only');
    expect(compiled.byPath['src/api/new-route.ts']?.staticTestDelta).toBe('untested-in-pr');
    expect(compiled.byPath['src/api/new-route.ts']?.epistemicLabel).toBe('unknown');
    expect(compiled.byPath['src/api/new-route.ts']?.unknownReason).toBe('missing-evidence');
    expect(compiled.byPath['src/engine/commit.test.ts']?.staticTestDelta).toBe('test-file-delta');

    // Summary denominators: 1/3 changed code files tested in PR (33.3%), 40 / (40+18+55) = 35.4% added code lines
    expect(compiled.summary.changedCodeFiles).toBe(3);
    expect(compiled.summary.changedTestFiles).toBe(1);
    expect(compiled.summary.testedDirectFiles).toBe(1);
    expect(compiled.summary.existingTestOnlyFiles).toBe(1);
    expect(compiled.summary.untestedFiles).toBe(1);
    expect(compiled.summary.staticTestedFilePct).toBe(33.3);
    expect(compiled.summary.staticTestedLinePct).toBe(35.4);

    // Without LCOV artifact, Verification lens MUST report Unknown (never 0% or green!)
    expect(compiled.summary.coverageAttached).toBe(false);
    expect(compiled.summary.executedDiffCoveragePct).toBeNull();
    expect(compiled.byPath['src/engine/commit.ts']?.lensShading.verification.epistemicLabel).toBe('unknown');
    expect(compiled.byPath['src/engine/commit.ts']?.lensShading.verification.unknownReason).toBe('missing-evidence');

    // Added buildings get non-overlapping preview placements; deleted building tracked in deletedBuildings
    expect(compiled.addedBuildings.map((b) => b.path).sort()).toEqual([
      'src/api/new-route.ts',
      'src/engine/commit.test.ts',
    ]);
    expect(compiled.deletedBuildings.map((b) => b.path)).toEqual(['src/engine/legacy.ts']);

    // Test-linkage arc connects commit.test.ts -> commit.ts
    expect(compiled.testLinkageArcs).toHaveLength(1);
    expect(compiled.testLinkageArcs[0]?.fromPath).toBe('src/engine/commit.test.ts');
    expect(compiled.testLinkageArcs[0]?.toPath).toBe('src/engine/commit.ts');

    // Blast radius: src/api/auth.ts is UNCHANGED in PR and imports PR-modified src/engine/commit.ts!
    // (src/api/handler.ts also imports commit.ts, but handler.ts is itself in the PR so excluded from unchanged blast radius)
    expect(compiled.blastRadiusCallers.map((c) => c.path)).toEqual(['src/api/auth.ts']);
    expect(compiled.summary.impactedCallerCount).toBe(1);

    // Tabular parity matches file entries 1:1
    expect(compiled.tabularRows).toHaveLength(compiled.files.length);
  });

  it('intersects LCOV coverage strictly over PR added lines and reserves verification green exclusively for executed coverage', () => {
    const snap = makeBaseSnapshot();
    const baseProj = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });

    const lcov = [
      'SF:src/engine/commit.ts',
      'DA:10,5',
      'DA:11,2',
      'DA:12,4',
      'DA:13,1',
      'DA:14,0',
      'DA:99,0', // unchanged line outside PR addedLines — MUST NOT count in diff coverage!
      'end_of_record',
      'SF:src/api/handler.ts',
      'DA:30,1',
      'DA:31,0',
      'end_of_record',
      'SF:src/api/new-route.ts',
      'DA:1,0',
      'DA:2,0',
      'end_of_record',
    ].join('\n');

    const compiled = compilePullRequestDiff(snap, baseProj, {
      metadata: {
        number: 109,
        title: 'PR with LCOV diff coverage',
        baseRef: 'main',
        headRef: 'feat/lcov',
      },
      files: [
        { path: 'src/engine/commit.ts', status: 'modified', additions: 5, deletions: 0, addedLines: [10, 11, 12, 13, 14] },
        { path: 'src/api/handler.ts', status: 'modified', additions: 2, deletions: 0, addedLines: [30, 31] },
        { path: 'src/api/new-route.ts', status: 'added', additions: 2, deletions: 0, addedLines: [1, 2] },
      ],
      coverage: {
        format: 'lcov',
        rawLcov: lcov,
        sourceLabel: 'CI Vitest LCOV',
        evidenceRef: 'ci-run-42',
      },
    });

    // commit.ts: 4/5 = 80.0% -> covered-high (green #3a7d5c)
    expect(compiled.byPath['src/engine/commit.ts']?.executedCoverage).toEqual({
      status: 'covered-high',
      changedExecutableLines: 5,
      coveredChangedLines: 4,
      uncoveredChangedLines: 1,
      diffCoveragePct: 80,
    });
    expect(compiled.byPath['src/engine/commit.ts']?.lensShading.verification.color).toBe('#3a7d5c');

    // handler.ts: 1/2 = 50.0% -> covered-partial (amber)
    expect(compiled.byPath['src/api/handler.ts']?.executedCoverage.status).toBe('covered-partial');
    expect(compiled.byPath['src/api/handler.ts']?.executedCoverage.diffCoveragePct).toBe(50);

    // new-route.ts: 0/2 = 0% -> uncovered (red)
    expect(compiled.byPath['src/api/new-route.ts']?.executedCoverage.status).toBe('uncovered');
    expect(compiled.byPath['src/api/new-route.ts']?.executedCoverage.diffCoveragePct).toBe(0);

    // Overall PR executed diff-line coverage: (4 + 1 + 0) / (5 + 2 + 2) = 5/9 = 55.6%
    expect(compiled.summary.coverageAttached).toBe(true);
    expect(compiled.summary.totalChangedExecutableLines).toBe(9);
    expect(compiled.summary.totalCoveredChangedLines).toBe(5);
    expect(compiled.summary.executedDiffCoveragePct).toBe(55.6);
  });

  it('enforces SEC-5 fail-closed screening on secret paths, titles, and patch excerpts', () => {
    const snap = makeBaseSnapshot();
    const baseProj = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const fakeToken = 'ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD';

    const compiled = compilePullRequestDiff(snap, baseProj, {
      metadata: {
        title: `Rotate ${fakeToken} in config`,
        author: 'bob',
        baseRef: 'main',
        headRef: 'fix/token',
      },
      files: [
        { path: '.env.local', status: 'modified', additions: 2, deletions: 1 },
        {
          path: 'src/engine/commit.ts',
          status: 'modified',
          additions: 3,
          deletions: 0,
          patchExcerpt: `+const secret = "${fakeToken}";`,
        },
      ],
    });

    expect(compiled.metadata.title).toBe(SEC5_WITHHELD_PLACEHOLDER);
    expect(compiled.byPath['.env.local']).toBeUndefined();
    expect(compiled.summary.sec5ExcludedPathCount).toBe(1);
    expect(compiled.byPath['src/engine/commit.ts']?.patchExcerpt).toBe(SEC5_WITHHELD_PLACEHOLDER);
    expect(JSON.stringify(compiled)).not.toContain(fakeToken);
    expect(JSON.stringify(compiled)).not.toContain('.env.local');
  });

  it('builds a deterministic explicitly-labeled synthetic sample PR and matching LCOV', () => {
    const snap = makeBaseSnapshot();
    const baseProj = projectCity(snap, { viewId: 'home-capability', lensId: 'maturity' });
    const samplePr = buildSampleOntologicalPrDiff(snap);
    const sampleLcov = buildSampleOntologicalPrLcov(snap);

    const compiled = compilePullRequestDiff(snap, baseProj, {
      ...samplePr,
      coverage: { format: 'lcov', rawLcov: sampleLcov, sourceLabel: 'Synthetic sample LCOV' },
    });

    expect(compiled.syntheticSample).toBe(true);
    expect(compiled.files.length).toBeGreaterThanOrEqual(4);
    expect(compiled.summary.coverageAttached).toBe(true);
    expect(compiled.summary.executedDiffCoveragePct).not.toBeNull();
  });
});
