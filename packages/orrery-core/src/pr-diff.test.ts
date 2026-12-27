import { describe, expect, it } from 'vitest';
import {
  auditLensChromaInvariance,
  buildSampleOntologicalPrDiff,
  buildSampleOntologicalPrLcov,
  buildTimelapseSnapshotEnvelope,
  CHANNEL_REGISTRY,
  compilePullRequestDiff,
  hasSecretContent,
  MAP_PR_DIFF_SCHEMA,
  parseLcovCoverage,
  parseUnifiedDiffAddedLines,
  projectCity,
  reconstructTimelapseFrameSnapshot,
  SEC5_WITHHELD_PLACEHOLDER,
  unquoteGitPath,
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
    expect(CHANNEL_REGISTRY['color:pr-diff-status']?.adoptionRef).toBe('RFC-0009/A-550');
    expect(CHANNEL_REGISTRY['color:pr-test-delta']?.adoptionRef).toBe('RFC-0009/A-550');
    expect(CHANNEL_REGISTRY['diorama-pr-diff-overlay']?.adoptionRef).toBe('RFC-0009/A-550');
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
        headSha: 'def567890123',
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
        boundRevision: 'def567890123',
        gateVerified: true,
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
    // RFC6-27 / RFC9-29: 1 excluded secret file is suppressed below threshold (null), never disclosed as exact count 1!
    expect(compiled.summary.sec5ExcludedPathCount).toBeNull();
    expect(compiled.summary.sec5SuppressedBelowThreshold).toBe(true);
    expect(compiled.byPath['src/engine/commit.ts']?.patchExcerpt).toBe(SEC5_WITHHELD_PLACEHOLDER);
    expect(JSON.stringify(compiled)).not.toContain(fakeToken);
    expect(JSON.stringify(compiled)).not.toContain('.env.local');

    // When >= 3 secret paths are excluded, aggregate count IS disclosed cleanly
    const compiled3 = compilePullRequestDiff(snap, baseProj, {
      metadata: { title: 'Three secrets', author: 'bob', baseRef: 'main', headRef: 'fix/3' },
      files: [
        { path: '.env', status: 'modified', additions: 1, deletions: 0 },
        { path: '.env.local', status: 'modified', additions: 1, deletions: 0 },
        { path: 'certs/server.pem', status: 'modified', additions: 1, deletions: 0 },
      ],
    });
    expect(compiled3.summary.sec5ExcludedPathCount).toBe(3);
    expect(compiled3.summary.sec5SuppressedBelowThreshold).toBe(false);

    // Ambiguous duplicate-basename LCOV suffix must stay unknown rather than attributing coverage to the wrong file
    const ambSnap: OrrerySnapshot = {
      ...snap,
      files: [
        ...snap.files,
        {
          id: 'f-dup-a',
          path: 'packages/a/src/utils.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 20,
          sizeBytes: 300,
          commitCount: 1,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['graph-commit'],
        },
        {
          id: 'f-dup-b',
          path: 'packages/b/src/utils.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 20,
          sizeBytes: 300,
          commitCount: 1,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['graph-commit'],
        },
      ],
    };
    const ambProj = projectCity(ambSnap, { viewId: 'home-capability', lensId: 'verification' });
    const ambCompiled = compilePullRequestDiff(ambSnap, ambProj, {
      metadata: { title: 'Dup basename', author: 'bob', baseRef: 'main', headRef: 'fix/dup' },
      files: [
        { path: 'packages/a/src/utils.ts', status: 'modified', additions: 2, deletions: 0, addedLines: [1, 2], resourceKind: 'code', language: 'typescript' },
      ],
      coverage: {
        format: 'lcov',
        rawLcov: 'SF:src/utils.ts\nDA:1,1\nDA:2,1\nend_of_record\n',
        sourceLabel: 'ambiguous-lcov',
      },
    });
    expect(ambCompiled.byPath['packages/a/src/utils.ts']?.executedCoverage.status).toBe('unknown');
    expect(ambCompiled.byPath['packages/a/src/utils.ts']?.executedCoverage.diffCoveragePct).toBeNull();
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

  it('ASR Cycle 2 regressions: reserves verification green for gate-backed unrounded >=80% coverage, validates closed enums, excludes structural edges from blast radius, and preserves suppressed SEC-5 state', () => {
    const snap = makeBaseSnapshot();
    const baseProj = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });

    // 1. Unverified LCOV (no evidenceRef) MUST NOT earn verification green #3a7d5c even at 100% (Codex D1)
    const unverified = compilePullRequestDiff(snap, baseProj, {
      metadata: { title: 'Unverified LCOV', baseRef: 'main', headRef: 'feat/unverified', forgeProvider: '.env.secret' },
      files: [
        {
          path: 'src/engine/commit.ts',
          status: '.env.secret' as unknown as 'modified',
          additions: 1,
          deletions: 0,
          addedLines: [10],
        },
      ],
      coverage: {
        format: 'lcov',
        rawLcov: 'SF:src/engine/commit.ts\nDA:10,5\nend_of_record\n',
        sourceLabel: 'local-unverified-lcov',
      },
      sec5ExcludedSuppressed: true,
    });
    expect(unverified.summary.coverageAttached).toBe(true);
    expect(unverified.summary.coverageGateBacked).toBe(false);
    expect(unverified.byPath['src/engine/commit.ts']?.lensShading.verification.color).not.toBe('#3a7d5c');
    expect(unverified.byPath['src/engine/commit.ts']?.lensShading.verification.badge).toContain('UNVERIFIED');
    // Closed runtime enum validation (Codex M1): untrusted status & forgeProvider never echoed!
    expect(unverified.byPath['src/engine/commit.ts']?.status).toBe('modified');
    expect(JSON.stringify(unverified)).not.toContain('.env.secret');
    // Persistent suppression below minimum aggregation threshold (Claude Blocker 6 / Codex M2)
    expect(unverified.summary.sec5SuppressedBelowThreshold).toBe(true);
    expect(unverified.summary.sec5ExcludedPathCount).toBeNull();

    // 2. Unrounded 80% threshold: 803/1004 (79.98%, rounds to 80.0%) MUST NOT be promoted to covered-high green (Codex D1)!
    const covered803 = Array.from({ length: 803 }, (_, i) => i + 1);
    const uncovered201 = Array.from({ length: 201 }, (_, i) => 804 + i);
    const below80 = compilePullRequestDiff(snap, baseProj, {
      metadata: { title: 'Just under 80%', baseRef: 'main', headRef: 'feat/7998', headSha: 'deadbeef1234' },
      files: [
        {
          path: 'src/engine/commit.ts',
          status: 'modified',
          additions: 1004,
          deletions: 0,
          addedLines: [...covered803, ...uncovered201],
        },
      ],
      coverage: {
        format: 'json',
        files: { 'src/engine/commit.ts': { coveredLines: covered803, uncoveredLines: uncovered201 } },
        evidenceRef: 'gate-run-99',
        boundRevision: 'deadbeef1234',
        gateVerified: true,
      },
    });
    expect(below80.summary.coverageGateBacked).toBe(true);
    expect(below80.byPath['src/engine/commit.ts']?.executedCoverage.status).toBe('covered-partial');
    expect(below80.byPath['src/engine/commit.ts']?.lensShading.verification.color).not.toBe('#3a7d5c');

    // 3. Revision-mismatched gate artifact loses gateBacked provenance
    const mismatchedRev = compilePullRequestDiff(snap, baseProj, {
      metadata: { title: 'Rev mismatch', baseRef: 'main', headRef: 'feat/mismatch', headSha: 'aaaa1111bbbb' },
      files: [{ path: 'src/engine/commit.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [10] }],
      coverage: {
        format: 'json',
        files: { 'src/engine/commit.ts': { coveredLines: [10], uncoveredLines: [] } },
        evidenceRef: 'gate-run-100',
        boundRevision: 'cccc9999dddd',
      },
    });
    expect(mismatchedRev.summary.coverageGateBacked).toBe(false);
    expect(mismatchedRev.byPath['src/engine/commit.ts']?.lensShading.verification.color).not.toBe('#3a7d5c');

    // 4. `structurally-related` edges do NOT contribute to PR blast radius callers (Codex E8)
    const projWithStructOnly = {
      ...baseProj,
      edges: [
        {
          id: 'e-struct',
          fromId: baseProj.buildings.find((b) => b.path === 'src/api/auth.ts')!.id,
          toId: baseProj.buildings.find((b) => b.path === 'src/engine/commit.ts')!.id,
          relation: 'structurally-related' as const,
          epistemicLabel: 'inferred' as const,
          nonPositionalOnly: true,
        },
      ],
    };
    const structPr = compilePullRequestDiff(snap, projWithStructOnly, {
      metadata: { title: 'Struct only', baseRef: 'main', headRef: 'feat/struct' },
      files: [{ path: 'src/engine/commit.ts', status: 'modified', additions: 2, deletions: 0 }],
    });
    expect(structPr.blastRadiusCallers).toEqual([]);
  });

  it('ASR Cycle 3 regressions: enforces closed gateVerified provenance, resourceKind validation, Git-quoted UTF-8 paths, boundary-free SEC-5 token screening, tabular verification parity, and shared timelapse recency', () => {
    const snap = makeBaseSnapshot();
    const baseProj = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });

    // 1a. Arbitrary caller `evidenceRef: "abc"` WITHOUT `gateVerified: true` or withheld placeholder
    //     on a matching revision stays unverified-executed (NEVER green #3a7d5c; `Claude B4`, `Codex D1`)!
    const unverifiedCases = [
      { evidenceRef: 'abc', boundRevision: 'deadbeef1234', gateVerified: undefined },
      { evidenceRef: SEC5_WITHHELD_PLACEHOLDER, boundRevision: 'deadbeef1234', gateVerified: true },
    ] as const;
    for (const c of unverifiedCases) {
      const compiled = compilePullRequestDiff(snap, baseProj, {
        metadata: { title: 'Coverage gate check', baseRef: 'main', headRef: 'feat/cov', baseSha: 'abc1234', headSha: 'deadbeef1234' },
        files: [{ path: 'src/engine/commit.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [10] }],
        coverage: {
          format: 'json',
          files: { 'src/engine/commit.ts': { coveredLines: [10], uncoveredLines: [] } },
          evidenceRef: c.evidenceRef,
          boundRevision: c.boundRevision,
          ...(c.gateVerified !== undefined ? { gateVerified: c.gateVerified } : {}),
        },
      });
      expect(compiled.summary.coverageGateBacked).toBe(false);
      expect(compiled.summary.coverageRevisionMismatch).toBeFalsy();
      expect(compiled.byPath['src/engine/commit.ts']?.lensShading.verification.color).not.toBe('#3a7d5c');
      const row = compiled.tabularRows.find((r) => r.path === 'src/engine/commit.ts');
      expect(row?.coverageProvenance).toBe('unverified-executed');
      expect(row?.verificationEpistemicLabel).toBe('inferred');
    }

    // 1b. Explicitly conflicting or short ambiguous `boundRevision` (`d` or base-only `abc1234` vs `headSha: deadbeef1234`)
    //     fails closed to Unknown with `coverageRevisionMismatch: true` (`Codex R2-1 P1`, `agy R2-1 M-3`)!
    const mismatchCases = [
      { evidenceRef: 'ci-run-1', boundRevision: 'd', gateVerified: true },
      { evidenceRef: 'ci-run-1', boundRevision: 'abc1234', gateVerified: true },
    ] as const;
    for (const c of mismatchCases) {
      const compiled = compilePullRequestDiff(snap, baseProj, {
        metadata: { title: 'Coverage mismatch check', baseRef: 'main', headRef: 'feat/cov', baseSha: 'abc1234', headSha: 'deadbeef1234' },
        files: [{ path: 'src/engine/commit.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [10] }],
        coverage: {
          format: 'json',
          files: { 'src/engine/commit.ts': { coveredLines: [10], uncoveredLines: [] } },
          evidenceRef: c.evidenceRef,
          boundRevision: c.boundRevision,
          gateVerified: c.gateVerified,
        },
      });
      expect(compiled.summary.coverageGateBacked).toBe(false);
      expect(compiled.summary.coverageRevisionMismatch).toBe(true);
      expect(compiled.summary.coverageAttached).toBe(false);
      expect(compiled.summary.executedDiffCoveragePct).toBeNull();
      expect(compiled.byPath['src/engine/commit.ts']?.lensShading.verification.color).not.toBe('#3a7d5c');
      const row = compiled.tabularRows.find((r) => r.path === 'src/engine/commit.ts');
      expect(row?.coverageProvenance).toBe('unknown');
      expect(row?.verificationEpistemicLabel).toBe('unknown');
    }

    // 2. Closed runtime validation for `resourceKind` blocks untrusted secret-like strings (`Codex M1`)
    const badKind = compilePullRequestDiff(snap, baseProj, {
      metadata: { title: 'Bad kind', baseRef: 'main', headRef: 'feat/kind' },
      files: [
        {
          path: 'src/engine/commit.ts',
          status: 'modified',
          additions: 1,
          deletions: 0,
          resourceKind: '.env.secret' as unknown as 'code',
        },
      ],
    });
    expect(badKind.byPath['src/engine/commit.ts']?.resourceKind).toBe('code');
    expect(JSON.stringify(badKind)).not.toContain('.env.secret');

    // 3. Git C-quoted UTF-8 pathnames decode accurately in `unquoteGitPath` & `parseUnifiedDiffAddedLines` (`Codex E7`)
    expect(unquoteGitPath('"b/src/caf\\303\\251.ts"')).toBe('b/src/café.ts');
    const quotedDiff = [
      'diff --git "a/src/caf\\303\\251.ts" "b/src/caf\\303\\251.ts"',
      '--- "a/src/caf\\303\\251.ts"',
      '+++ "b/src/caf\\303\\251.ts"',
      '@@ -1,0 +2,2 @@',
      '+export const a = 1;',
      '+export const b = 2;',
    ].join('\n');
    expect(parseUnifiedDiffAddedLines(quotedDiff)['src/café.ts']).toEqual([2, 3]);

    // 4. Boundary-free canonical token detection catches tokens adjacent to letters/underscores/escapes (`Claude B1`)
    expect(hasSecretContent('\\nghp_1234567890abcdefghijklmnopQRSTUV')).toBe(true);
    expect(hasSecretContent('prefix_AKIAIOSFODNN7EXAMPLE_suffix')).toBe(true);
    expect(hasSecretContent('xoxb-1234567890-abcdef123456')).toBe(true);
    expect(hasSecretContent('_xoxp-1234567890-abcdef123456_')).toBe(true);

    // 5. Shared timelapse finalizer computes identical `lastCommitDaysAgo` without fabricating fidelity (`Codex D2`, `Codex D4`, `agy R3-3`)
    const tl = {
      schemaVersion: 'map-timelapse/2.0',
      projectId: 'demo',
      projectName: 'Demo',
      frames: [
        {
          frameIndex: 0,
          commitNumber: 1,
          sha: '1111111111111111111111111111111111111111',
          shortSha: '111111111111',
          epoch: 1_700_000_000,
          iso: '2026-01-01T00:00:00Z',
          day: '2026-01-01',
          upserts: [{ id: 'f1', path: 'src/a.ts', resourceKind: 'code', language: 'typescript', lineCount: 10, lastEpoch: 1_700_000_000 - 3 * 86400 }],
        },
      ],
    };
    const recon = reconstructTimelapseFrameSnapshot(tl, 0);
    const direct = buildTimelapseSnapshotEnvelope(tl, tl.frames[0]!, 0, [], tl.frames[0]!.upserts!);
    expect(recon?.files[0]?.lastCommitDaysAgo).toBe(3);
    expect(direct.files[0]?.lastCommitDaysAgo).toBe(3);
    expect(recon?.evaluation.gitHistoryFidelity).toBeUndefined();
    expect(direct.evaluation.gitHistoryFidelity).toBeUndefined();
  });
});
