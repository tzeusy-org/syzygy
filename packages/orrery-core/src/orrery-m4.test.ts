/**
 * M4 Unit Tests — Deterministic commit history, A -> B diff, non-3D parity, & release gates.
 * Traces: REQ-orrery-map-surface-013, REQ-orrery-map-surface-014
 */
import { describe, expect, it } from 'vitest';
import {
  CANONICAL_RFC9_CLAUSES,
  CLOSED_NARROWING_CATALOG,
  DEFAULT_RFC9_CLAUSE_REGISTRY,
  MAP_SNAPSHOT_SCHEMA,
  MAP_SURFACE_API_NAME,
  REQUIRED_CRAFT_AND_CARE_POLICIES,
  applyDeclaredNarrowingToProjection,
  buildDeclaredHistoryScope,
  buildHistoricalLayoutBaseline,
  buildScreenedCommitProvenance,
  buildTransitionFrameDisclosure,
  captureLayoutBaseline,
  checkRfc9RegistryCompleteness,
  compileProposedWork,
  compileStory,
  computeHistoricalDiff,
  computeWcagContrastRatio,
  evaluateClassificationCoverage,
  evaluateHistoryRetentionAndSupersededDrawer,
  evaluateIdleMotionPolicy,
  evaluatePersonalHighlightState,
  projectCity,
  projectWithHistoricalBaseline,
  runRfc9ReleaseGates,
  validateDeclaredNarrowing,
  verifyCrossSurfaceEquivalence,
  type OrrerySnapshot,
  type SurfaceEquivalenceTuple,
} from './index.js';

function makeM4Snapshot(overrides?: Partial<OrrerySnapshot>): OrrerySnapshot {
  return {
    schemaVersion: MAP_SNAPSHOT_SCHEMA,
    surfaceName: MAP_SURFACE_API_NAME,
    projectId: 'proj-m4',
    projectName: 'M4 History & Parity Fixture',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'rev-b-0692',
      capturedAt: '2026-12-15T12:00:00Z',
      asOfInstant: '2026-12-15T12:00:00Z',
      sourceLabel: 'm4-fixture',
      freshness: 'fresh',
      gitHistoryFidelity: 'first-parent-no-renames',
    },
    capabilities: [
      { id: 'cap-core', name: 'Core Engine', declaredBy: 'openspec/specs/core/spec.md', adoptionRef: 'A-522', dependsOn: ['cap-store'] },
      { id: 'cap-store', name: 'Storage', declaredBy: 'openspec/specs/store/spec.md', adoptionRef: 'A-522' },
    ],
    files: [
      {
        id: 'f-grow',
        path: 'src/core/engine.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 240,
        sizeBytes: 6000,
        commitCount: 12,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 2,
        imports: ['src/store/wal.ts'],
        capabilityIds: ['cap-core'],
        workState: { workId: 'w-10', normalizedWorkState: 'in-progress', reconciliationChainState: 'reconciliation-pending' },
      },
      {
        id: 'f-shrink',
        path: 'src/store/wal.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 140,
        sizeBytes: 3800,
        commitCount: 8,
        lastCommitDaysAgo: 2,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-store'],
      },
      {
        id: 'f-touch',
        path: 'src/core/dispatch.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 100,
        sizeBytes: 2600,
        commitCount: 6,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-core'],
      },
      {
        id: 'f-added',
        path: 'src/core/query_cache.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 95,
        sizeBytes: 2400,
        commitCount: 1,
        lastCommitDaysAgo: 0,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-core'],
      },
      {
        id: 'f-unmapped',
        path: 'src/misc/util.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 60,
        sizeBytes: 1500,
        commitCount: 2,
        lastCommitDaysAgo: 4,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [],
      },
    ],
    secretExclusions: {
      sealedZoneCount: 0,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: false,
      excludedPathDigests: [],
    },
    ...overrides,
  };
}

describe('REQ-orrery-map-surface-013: Deterministic commit history, grid continuity, A -> B diff, retention & external forge provenance', () => {
  it('S1: enforces full declared 692-commit range with zero silent downsampling, explicit stride/changed-only narrowing, and non-mutating range-scoped historical layout baseline', () => {
    const fullScope = buildDeclaredHistoryScope(692);
    expect(fullScope.ok).toBe(true);
    if (!fullScope.ok) return;
    expect(fullScope.scope.mode).toBe('full-range');
    expect(fullScope.scope.stride).toBe(1);
    expect(fullScope.scope.selectedCommitIndices).toHaveLength(692);
    expect(fullScope.scope.omittedCommitCount).toBe(0);
    expect(fullScope.scope.silentDownsampling).toBe(false);
    expect(fullScope.scope.envelopeDisclosure).toContain('RFC6-16');

    const strideScope = buildDeclaredHistoryScope(692, { stride: 5 });
    expect(strideScope.ok).toBe(true);
    if (!strideScope.ok) return;
    expect(strideScope.scope.mode).toBe('declared-commit-stride');
    expect(strideScope.scope.stride).toBe(5);
    expect(strideScope.scope.selectedCommitIndices[0]).toBe(1);
    expect(strideScope.scope.selectedCommitIndices[strideScope.scope.selectedCommitIndices.length - 1]).toBe(692);
    expect(strideScope.scope.omittedCommitCount).toBe(692 - strideScope.scope.selectedCommitIndices.length);
    expect(strideScope.scope.silentDownsampling).toBe(false);

    // Declared changedOnly narrows strictly to changed commits + terminal commit
    const changedScope = buildDeclaredHistoryScope(10, { changedOnly: true }, [2, 5]);
    expect(changedScope.ok).toBe(true);
    if (changedScope.ok) {
      expect(changedScope.scope.mode).toBe('diff-changed-only-focus');
      expect(changedScope.scope.selectedCommitIndices).toEqual([2, 5, 10]);
      expect(changedScope.scope.omittedCommitCount).toBe(7);
    }

    // Out-of-bounds / invalid stride fails closed
    expect(buildDeclaredHistoryScope(692, { fromCommit: 0, toCommit: 10 }).ok).toBe(false);
    expect(buildDeclaredHistoryScope(692, { fromCommit: 20, toCommit: 10 }).ok).toBe(false);
    expect(buildDeclaredHistoryScope(692, { stride: 0 }).ok).toBe(false);

    // Range-scoped historical layout baseline preserves existing district/lot coordinates across commits
    // WITHOUT altering single-snapshot observation records, governed home baselines, or home layout versions!
    const snapHead = makeM4Snapshot();
    const snapHeadJsonBefore = JSON.stringify(snapHead);
    const governedHomeBaseline = captureLayoutBaseline(projectCity(snapHead, { viewId: 'home-capability', layoutVersion: 'v1.0' }), {
      adoptionRef: 'A-522',
    });
    const governedBaselineJsonBefore = JSON.stringify(governedHomeBaseline);

    const snapA = makeM4Snapshot({
      evaluation: {
        snapshotRevision: 'rev-a-0190',
        capturedAt: '2026-12-01T12:00:00Z',
        asOfInstant: '2026-12-01T12:00:00Z',
        sourceLabel: 'hist-190',
        freshness: 'superseded',
        gitHistoryFidelity: 'first-parent-no-renames',
      },
      files: [
        { ...snapHead.files[0]!, lineCount: 160, commitCount: 8 },
        { ...snapHead.files[1]!, lineCount: 200, commitCount: 7 },
        { ...snapHead.files[2]!, lineCount: 100, commitCount: 4 },
        {
          id: 'f-deleted',
          path: 'src/store/legacy.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 75,
          sizeBytes: 1900,
          commitCount: 3,
          lastCommitDaysAgo: 10,
          hasPairedTest: false,
          testFileCount: 0,
          imports: [],
          capabilityIds: ['cap-store'],
        },
        snapHead.files[4]!,
      ],
    });

    const histBaseline = buildHistoricalLayoutBaseline([snapA, snapHead], { viewId: 'home-capability' });
    expect(histBaseline.kind).toBe('range-scoped-historical-baseline');
    expect(histBaseline.altersGovernedHomeBaseline).toBe(false);
    expect(histBaseline.altersSingleSnapshotRecord).toBe(false);
    expect(histBaseline.altersHomeLayoutVersion).toBe(false);

    const projA = projectWithHistoricalBaseline(snapA, { viewId: 'home-capability' }, histBaseline);
    const projB = projectWithHistoricalBaseline(snapHead, { viewId: 'home-capability' }, histBaseline);

    const engA = projA.buildings.find((b) => b.fileId === 'f-grow')!;
    const engB = projB.buildings.find((b) => b.fileId === 'f-grow')!;
    expect(engA.x).toBe(engB.x);
    expect(engA.z).toBe(engB.z);
    const distCoreA = projA.districts.find((d) => d.capabilityId === 'cap-core')!;
    const distCoreB = projB.districts.find((d) => d.capabilityId === 'cap-core')!;
    expect(distCoreA.x).toBe(distCoreB.x);
    expect(distCoreA.z).toBe(distCoreB.z);

    // Governed home baseline and single-snapshot observation record remain byte-identical!
    expect(JSON.stringify(snapHead)).toBe(snapHeadJsonBefore);
    expect(JSON.stringify(governedHomeBaseline)).toBe(governedBaselineJsonBefore);
  });

  it('S2: computes A -> B diff with closed RFC6-24 historical context, preserves Unknown epistemic/null LOC without 0 coercion, enforces VIS-6(b) retention, non-truth transitions & SEC-5 forge provenance', () => {
    const snapB = makeM4Snapshot({
      evaluation: {
        snapshotRevision: 'bbbbbbbbbbbb',
        capturedAt: '2026-12-10T12:00:00Z',
        asOfInstant: '2026-12-10T12:00:00Z',
        sourceLabel: 'hist-500',
        freshness: 'superseded',
      },
      files: [
        ...makeM4Snapshot().files.slice(0, 4),
        // Unmapped file with Unknown lineCount: null (MUST NOT coerce to 0 or overwrite epistemicLabel to observed!)
        { ...makeM4Snapshot().files[4]!, lineCount: null, commitCount: 3 },
      ],
    });
    const snapA = makeM4Snapshot({
      evaluation: {
        snapshotRevision: 'aaaaaaaaaaaa',
        capturedAt: '2026-11-01T12:00:00Z',
        asOfInstant: '2026-11-01T12:00:00Z',
        sourceLabel: 'hist-100',
        freshness: 'superseded',
      },
      files: [
        { ...snapB.files[0]!, lineCount: 180, commitCount: 9 }, // grew: 180 -> 240
        { ...snapB.files[1]!, lineCount: 190, commitCount: 8 }, // shrunk: 190 -> 140
        { ...snapB.files[2]!, lineCount: 100, commitCount: 5 }, // touched: same 100 LOC, commitCount 5 -> 6
        {
          id: 'f-del',
          path: 'src/store/old_index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 80,
          sizeBytes: 2000,
          commitCount: 3,
          lastCommitDaysAgo: 9,
          hasPairedTest: false,
          testFileCount: 0,
          imports: [],
          capabilityIds: ['cap-store'],
        }, // deleted in B
        { ...snapB.files[4]!, lineCount: 60, commitCount: 2 }, // 60 -> null: MUST be touched (deltaLoc: null), NEVER shrunk -60!
      ],
    });

    const histBaseline = buildHistoricalLayoutBaseline([snapA, snapB], { viewId: 'home-capability' });
    const projA = projectWithHistoricalBaseline(snapA, { viewId: 'home-capability' }, histBaseline);
    const projB = projectWithHistoricalBaseline(snapB, { viewId: 'home-capability' }, histBaseline);

    const diff = computeHistoricalDiff(projA, projB, {
      baseCommitNumber: 100,
      targetCommitNumber: 500,
      supersededBy: '2c6711f2a7b8',
    });

    // RFC6-24: superseded evaluations MUST use closed context 'historical' (NEVER 'base'!)
    expect(diff.scenarioContext).toBe('historical');
    expect(diff.freshness).toBe('superseded');
    expect(diff.supersededBy).toBe('2c6711f2a7b8');
    expect(diff.stats).toMatchObject({
      added: 1,
      grew: 1,
      shrunk: 1,
      deleted: 1,
      touched: 2, // f-touch + f-unmapped (60 -> null is NOT fabricated as shrunk!)
      unchanged: 0,
      unknownLocDiffCount: 1,
    });
    const unmappedDiff = diff.byFileId['f-unmapped']!;
    expect(unmappedDiff.kind).toBe('touched');
    expect(unmappedDiff.deltaLoc).toBeNull();
    expect(unmappedDiff.epistemicLabel).toBe('unknown'); // NEVER stamped 'observed'!
    expect(unmappedDiff.unknownReason).toBe('missing-declaration');

    expect(diff.deletedBuildings).toHaveLength(1);
    expect(diff.tabularRows).toHaveLength(6);
    expect(diff.visualAntiConflation).toMatchObject({
      distinctFromSupersededFraming: true,
      distinctFromSpeculativeWireframe: true,
      distinctFromExecutionScaffolding: true,
    });

    // VIS-6(b) superseded drawer access + RFC9-41 retention policy (within vs expired vs invalid negative window)
    const withinRetention = evaluateHistoryRetentionAndSupersededDrawer({
      evaluationRevision: 'bbbbbbbbbbbb',
      evaluationCapturedAt: '2026-12-10T12:00:00Z',
      freshness: 'superseded',
      supersededBy: '2c6711f2a7b8',
      retentionPolicy: { retentionWindowDays: 30, asOfInstant: '2026-12-15T12:00:00Z', policyRef: 'RFC9-41/30d' },
    });
    expect(withinRetention).toMatchObject({
      drawerAccessPermitted: true,
      authorityBasis: 'VIS-6(b)',
      scenarioContext: 'historical',
      retentionStatus: 'within-retention',
      evidenceBodyAvailable: true,
      epistemicLabel: 'observed',
    });

    const expiredRetention = evaluateHistoryRetentionAndSupersededDrawer({
      evaluationRevision: 'aaaaaaaaaaaa',
      evaluationCapturedAt: '2026-11-01T12:00:00Z',
      freshness: 'superseded',
      supersededBy: '2c6711f2a7b8',
      retentionPolicy: { retentionWindowDays: 30, asOfInstant: '2026-12-15T12:00:00Z', policyRef: 'RFC9-41/30d' },
    });
    expect(expiredRetention).toMatchObject({
      drawerAccessPermitted: true,
      authorityBasis: 'VIS-6(b)',
      scenarioContext: 'historical',
      retentionStatus: 'expired-retained-metadata-only',
      evidenceBodyAvailable: false,
      epistemicLabel: 'unknown',
      unknownReason: 'missing-evidence',
    });

    // Non-truth transition frames & prefers-reduced-motion discrete stepping (RFC9-38, RFC9-50)
    expect(buildTransitionFrameDisclosure(100, 500, false)).toMatchObject({
      isTruthClaim: false,
      interpolated: true,
      steppingMode: 'interpolated-transition',
    });
    expect(buildTransitionFrameDisclosure(100, 500, true)).toMatchObject({
      isTruthClaim: false,
      interpolated: false,
      steppingMode: 'discrete',
    });

    // SEC-5-screened commit provenance + explicitly typed external forge URLs (unreachability NEVER falsifies internal graph!)
    const prov = buildScreenedCommitProvenance(
      {
        commitNumber: 500,
        sha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        shortSha: 'bbbbbbbbbbbb',
        epoch: 1796904000,
        iso: '2026-12-10T12:00:00Z',
        day: '2026-12-10',
        author: 'alice',
        subject: 'fix token ghp_1234567890abcdefghijklmnopqrstuvwxyz1234 leak',
        insertions: 155,
        deletions: 130,
        filesTouched: 5,
      },
      {
        repoWebUrl: 'https://github.com/tzeusy-org/ontological',
        compareBaseSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        headRevision: '2c6711f2a7b8',
        reachabilityState: 'unreachable',
      },
    );
    expect(prov.subject).not.toContain('ghp_1234567890');
    expect(prov.epistemicLabel).toBe('observed');
    expect(prov.freshness).toBe('superseded');
    expect(prov.scenarioContext).toBe('historical');
    expect(prov.supersededBy).toBe('2c6711f2a7b8');
    expect(prov.commitLink).toMatchObject({
      kind: 'external-forge-url',
      relation: 'commit',
      reachabilityState: 'unreachable',
      unreachabilityNeverFalsifiesGraph: true,
    });
    expect(prov.compareLink).toMatchObject({
      kind: 'external-forge-url',
      relation: 'compare',
      url: 'https://github.com/tzeusy-org/ontological/compare/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa...bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      reachabilityState: 'unreachable',
      unreachabilityNeverFalsifiesGraph: true,
    });
    expect(prov.tabularRow.externalCommitUrl).toBe(prov.commitLink?.url);
    expect(prov.tabularRow.externalCompareUrl).toBe(prov.compareLink?.url);
  });
});

describe('REQ-orrery-map-surface-014: Co-equal parity, declared scene-class narrowing, personal highlights, zero ambient motion & RFC9-47 release gates', () => {
  it('S1: verifies complete RFC9-46 equivalence (including RFC6-24 historical context, per-surface RFC6-23 isolation & non-contradiction) and fails closed on every mutation', () => {
    const snap = makeM4Snapshot();
    const proj = projectCity(snap, { viewId: 'home-capability' });
    const story = compileStory(snap, proj, {
      title: 'Parity Story',
      steps: [{ ref: 'src/core/engine.ts:20', note: 'step 1' }],
    });
    const cov = evaluateClassificationCoverage(snap, 0.9);
    const prop = compileProposedWork(snap, proj, {
      id: 'prop-m4',
      title: 'Parity Proposal',
      items: [{ kind: 'new-file', path: 'src/core/new_mod.ts', capabilityId: 'cap-core', estimatedLines: 80 }],
    });
    const diff = computeHistoricalDiff(null, proj, { targetCommitNumber: 1 });

    const baseEntities = [
      {
        entityId: 'bldg:f-grow',
        epistemicLabel: 'observed' as const,
        renderingTier: 'report-fact' as const,
        unknownReason: null,
        freshness: 'fresh' as const,
        siblingStates: [] as const,
        challengePending: false,
        evidenceLinks: ['openspec/specs/core/spec.md'],
        normalizedWorkState: 'in-progress' as const,
        reconciliationChainState: 'reconciliation-pending' as const,
      },
      {
        entityId: 'district:unmapped',
        epistemicLabel: 'unknown' as const,
        renderingTier: null,
        unknownReason: 'missing-declaration' as const,
        freshness: 'fresh' as const,
        siblingStates: [] as const,
        challengePending: false,
        evidenceLinks: [],
        normalizedWorkState: null,
        reconciliationChainState: null,
      },
    ];
    const baseEdges = proj.edges.map((e) => ({
      id: e.id,
      kind: e.relation,
      fromId: e.fromId,
      toId: e.toId,
      positionalState: e.positionalState,
    }));

    const makeTuple = (
      surfaceName: SurfaceEquivalenceTuple['surfaceName'],
      scenarioContext: SurfaceEquivalenceTuple['scenarioContext'] = 'base',
    ): SurfaceEquivalenceTuple => ({
      surfaceName,
      evaluationId: 'rev-b-0692@2026-12-15T12:00:00Z',
      diffPair: { baseRevision: '(initial)', targetRevision: 'rev-b-0692' },
      scenarioContext,
      lensId: 'architecture',
      declaredScopeDisclosure: 'Declared history scope: full-range',
      entities: baseEntities,
      edges: baseEdges,
      counts: { total: 2, observed: 1, inferred: 0, unknown: 1 },
      backlogPartition: { recorded: true, refreshClearableCount: 0, structurallyUnhonorableCount: 0 },
      activeStoryDigest: story.baseEvaluationId,
      classifierCoverageDigest: `${cov.classifiedCodeFiles}/${cov.totalCodeFiles}`,
      speculativeEstimateDigest: prop.id,
      historicalDiffDigest: `${diff.stats.added}`,
    });

    // Lawful RFC6-24 'historical' scenario context MUST pass!
    expect(verifyCrossSurfaceEquivalence([makeTuple('3d', 'historical'), makeTuple('tabular', 'historical')]).ok).toBe(true);

    // Illegal 4th scenario context 'what-if' MUST fail closed!
    expect(
      verifyCrossSurfaceEquivalence([
        makeTuple('3d', 'what-if' as unknown as SurfaceEquivalenceTuple['scenarioContext']),
        makeTuple('tabular', 'what-if' as unknown as SurfaceEquivalenceTuple['scenarioContext']),
      ]).ok,
    ).toBe(false);

    // Tabular exposes disclosed finer detail (RFC6-23) expanding district:unmapped -> bldg:f-unmapped without contradicting 3D!
    const tabularWithFiner: SurfaceEquivalenceTuple = {
      ...makeTuple('tabular'),
      entities: [
        baseEntities[0]!,
        {
          entityId: 'bldg:f-unmapped',
          epistemicLabel: 'unknown',
          renderingTier: null,
          unknownReason: 'missing-declaration',
          freshness: 'fresh',
          siblingStates: [],
          challengePending: false,
          evidenceLinks: [],
          normalizedWorkState: null,
          reconciliationChainState: null,
        },
      ],
      disclosedFinerDetail: {
        aggregated3dEntityIds: ['district:unmapped'],
        expandedMemberEntityIds: ['bldg:f-unmapped'],
        disclosure: 'RFC6-23: Tabular surface expands aggregated 3D district:unmapped into its 1 member parcel without contradicting 3D.',
      },
    };

    const okReport = verifyCrossSurfaceEquivalence([
      makeTuple('3d'),
      tabularWithFiner,
      makeTuple('keyboard'),
      makeTuple('machine'),
    ]);
    expect(okReport.ok).toBe(true);
    expect(okReport.disclosedFinerDetailVerified).toBe(true);
    expect(okReport.disagreements).toHaveLength(0);

    // Mutation 1 (Finding #3): later surface (`machine`) with EMPTY disclosure MUST NOT piggyback on tabular's valid flag!
    const piggybackBypass = verifyCrossSurfaceEquivalence([
      makeTuple('3d'),
      tabularWithFiner,
      {
        ...tabularWithFiner,
        surfaceName: 'machine',
        disclosedFinerDetail: {
          aggregated3dEntityIds: ['district:unmapped'],
          expandedMemberEntityIds: ['bldg:f-unmapped'],
          disclosure: '',
        },
      },
    ]);
    expect(piggybackBypass.ok).toBe(false);

    // Mutation 2 (RFC6-23 non-contradiction): expanded Unknown member claiming freshness 'stale' against 'fresh' 3D aggregate fails closed!
    const contradictingFiner = verifyCrossSurfaceEquivalence([
      makeTuple('3d'),
      {
        ...tabularWithFiner,
        entities: [
          baseEntities[0]!,
          { ...tabularWithFiner.entities[1]!, freshness: 'stale' },
        ],
      },
    ]);
    expect(contradictingFiner.ok).toBe(false);

    // Mutation 3: mutate work-state on tabular -> MUST fail closed!
    const mutatedWork = verifyCrossSurfaceEquivalence([
      makeTuple('3d'),
      {
        ...makeTuple('tabular'),
        entities: [
          { ...baseEntities[0]!, normalizedWorkState: 'merged' },
          baseEntities[1]!,
        ],
      },
    ]);
    expect(mutatedWork.ok).toBe(false);

    // Mutation 4: fabricate 0 for unrecorded RFC9-15(b) backlog -> MUST fail closed!
    const fabricatedBacklog = verifyCrossSurfaceEquivalence([
      { ...makeTuple('3d'), backlogPartition: { recorded: false, refreshClearableCount: 0, structurallyUnhonorableCount: 0 } },
      { ...makeTuple('tabular'), backlogPartition: { recorded: false, refreshClearableCount: 0, structurallyUnhonorableCount: 0 } },
    ]);
    expect(fabricatedBacklog.ok).toBe(false);
    expect(fabricatedBacklog.disagreements.some((d) => d.includes('fabricated numeric counts'))).toBe(true);

    // Mutation 5: duplicate entityId fails closed!
    const dupEntity = verifyCrossSurfaceEquivalence([
      makeTuple('3d'),
      { ...makeTuple('tabular'), entities: [baseEntities[0]!, baseEntities[0]!] },
    ]);
    expect(dupEntity.ok).toBe(false);
  });

  it('S2: enforces closed 4-scene-class RFC9-49 narrowing catalog, zero ambient motion (RFC9-50), real styles.mjs WCAG AA contrast, and all 14 RFC9-47 / 66-clause / 16-policy RFC9-47(a) gates', () => {
    expect(Object.keys(CLOSED_NARROWING_CATALOG).sort()).toEqual([
      'historical-timeline-diff',
      'home-geography',
      'multi-topology-analytical',
      'portfolio',
    ]);
    expect(validateDeclaredNarrowing({ sceneClass: 'home-geography', narrowingKind: 'capability-district-subset', capabilityIds: ['cap-core'] }).ok).toBe(true);
    expect(validateDeclaredNarrowing({ sceneClass: 'home-geography', narrowingKind: 'hierarchy-depth-cap', maxDepth: 1 }).ok).toBe(true);
    expect(validateDeclaredNarrowing({ sceneClass: 'multi-topology-analytical', narrowingKind: 'top-k-ranked-parcels-with-remainder-aggregate', topK: 2 }).ok).toBe(true);
    expect(validateDeclaredNarrowing({ sceneClass: 'multi-topology-analytical', narrowingKind: 'resource-kind-filter', resourceKinds: ['code'] }).ok).toBe(true);
    expect(validateDeclaredNarrowing({ sceneClass: 'portfolio', narrowingKind: 'workspace-project-subset', projectIds: ['proj-m4'] }).ok).toBe(true);
    expect(validateDeclaredNarrowing({ sceneClass: 'portfolio', narrowingKind: 'project-aggregate-only' }).ok).toBe(true);
    expect(validateDeclaredNarrowing({ sceneClass: 'historical-timeline-diff', narrowingKind: 'declared-commit-stride', stride: 5 }).ok).toBe(true);
    expect(validateDeclaredNarrowing({ sceneClass: 'historical-timeline-diff', narrowingKind: 'declared-commit-range', fromCommit: 10, toCommit: 50 }).ok).toBe(true);

    // Fail-closed parameter & policy mutations (Finding #8):
    expect(validateDeclaredNarrowing({ sceneClass: 'historical-timeline-diff', narrowingKind: 'declared-commit-stride', stride: -5 }).ok).toBe(false);
    expect(validateDeclaredNarrowing({ sceneClass: 'historical-timeline-diff', narrowingKind: 'declared-commit-range', fromCommit: 99, toCommit: 10 }).ok).toBe(false);
    expect(
      validateDeclaredNarrowing({
        sceneClass: 'multi-topology-analytical',
        narrowingKind: 'resource-kind-filter',
        resourceKinds: ['bogus-kind' as unknown as 'code'],
      }).ok,
    ).toBe(false);
    expect(
      validateDeclaredNarrowing({ sceneClass: 'home-geography', narrowingKind: 'random-lod-cull' }),
    ).toMatchObject({ ok: false, code: 'rfc9-49-undeclared-narrowing-refused' });
    expect(
      validateDeclaredNarrowing({
        sceneClass: 'home-geography',
        narrowingKind: 'capability-district-subset',
        capabilityIds: ['cap-core'],
        deviceImprovised: true,
      }),
    ).toMatchObject({ ok: false, code: 'rfc9-49-device-improvisation-forbidden' });
    expect(
      validateDeclaredNarrowing({
        sceneClass: 'multi-topology-analytical',
        narrowingKind: 'top-k-ranked-parcels-with-remainder-aggregate',
        topK: 2,
        stripEpistemicCarriers: true,
      }),
    ).toMatchObject({ ok: false, code: 'rfc9-49-silent-degradation-forbidden' });

    // Applying declared narrowing recomputes aggregates & digest, preserves unmapped & declared-dependency edges,
    // rejects mismatched sceneClass ('historical-timeline-diff'), and keeps district summary rows on hierarchy-depth-cap!
    const snap = makeM4Snapshot();
    const homeProj = projectCity(snap, { viewId: 'home-capability' });
    expect(
      applyDeclaredNarrowingToProjection(homeProj, {
        sceneClass: 'historical-timeline-diff',
        narrowingKind: 'declared-commit-stride',
        stride: 5,
      }).ok,
    ).toBe(false);

    const depthCapHome = applyDeclaredNarrowingToProjection(homeProj, {
      sceneClass: 'home-geography',
      narrowingKind: 'hierarchy-depth-cap',
      maxDepth: 1,
    });
    expect(depthCapHome.ok).toBe(true);
    if (depthCapHome.ok) {
      expect(depthCapHome.projection.tableRows.length).toBe(depthCapHome.projection.districts.length);
      expect(depthCapHome.projection.aggregates.totalBuildings).toBe(0);
      expect(depthCapHome.projection.projectionDigest).not.toBe(homeProj.projectionDigest);
    }

    const locProj = projectCity(snap, { viewId: 'lines-of-code' });
    const narrowedTopK = applyDeclaredNarrowingToProjection(locProj, {
      sceneClass: 'multi-topology-analytical',
      narrowingKind: 'top-k-ranked-parcels-with-remainder-aggregate',
      topK: 2,
    });
    expect(narrowedTopK.ok).toBe(true);
    if (narrowedTopK.ok) {
      expect(narrowedTopK.projection.buildings).toHaveLength(2);
      expect(narrowedTopK.projection.aggregates.totalBuildings).toBe(2);
      expect(narrowedTopK.remainderAggregate?.count).toBe(3);
      expect(narrowedTopK.remainderAggregate?.byFreshness.fresh).toBe(3);
    }

    // RFC9-50 zero ambient motion at V0
    expect(
      evaluateIdleMotionPolicy({
        activeStoryFlow: false,
        userHistoricalPlayback: false,
        labelledTransitionActive: false,
        cameraMoving: false,
        ambientAnimationsRunning: 0,
        prefersReducedMotion: false,
      }),
    ).toMatchObject({ ok: true, isIdle: true, ambientMotionAllowed: false, activeMotionCount: 0 });
    expect(
      evaluateIdleMotionPolicy({
        activeStoryFlow: false,
        userHistoricalPlayback: false,
        labelledTransitionActive: false,
        cameraMoving: false,
        ambientAnimationsRunning: 1,
        prefersReducedMotion: false,
      }),
    ).toMatchObject({ ok: false, code: 'rfc9-50-ambient-motion-forbidden' });

    // RFC9-47(a) registry-completeness over ALL 66 clauses & ALL 16 craft-and-care policies + strict mutation tests!
    expect(CANONICAL_RFC9_CLAUSES).toHaveLength(66);
    expect(REQUIRED_CRAFT_AND_CARE_POLICIES).toHaveLength(16);
    const fullCompleteness = checkRfc9RegistryCompleteness();
    expect(fullCompleteness).toMatchObject({ ok: true, totalCanonicalClauses: 66, mappedCount: 66 });

    // Verify RFC9-53..57 include REQ-006 (and RFC9-56 includes REQ-007) matching CONTRACT-COVERAGE.md 66/66!
    for (const cid of ['RFC9-53', 'RFC9-54', 'RFC9-55', 'RFC9-56', 'RFC9-57'] as const) {
      expect(DEFAULT_RFC9_CLAUSE_REGISTRY.find((r) => r.clause === cid)?.requirements).toContain('REQ-orrery-map-surface-006');
    }
    expect(DEFAULT_RFC9_CLAUSE_REGISTRY.find((r) => r.clause === 'RFC9-56')?.requirements).toContain('REQ-orrery-map-surface-007');

    // Mutation 1: remove RFC9-57 -> fails closed!
    expect(
      checkRfc9RegistryCompleteness(DEFAULT_RFC9_CLAUSE_REGISTRY.filter((r) => r.clause !== 'RFC9-57')).ok,
    ).toBe(false);
    // Mutation 2: mark enforced clause RFC9-57 as reviewed-na -> fails closed!
    expect(
      checkRfc9RegistryCompleteness(
        DEFAULT_RFC9_CLAUSE_REGISTRY.map((r) =>
          r.clause === 'RFC9-57' ? { ...r, disposition: 'reviewed-na' as const, requirements: [], gateId: null } : r,
        ),
      ).ok,
    ).toBe(false);
    // Mutation 3: omit CC-TEST-3 policy sync -> fails closed!
    expect(
      checkRfc9RegistryCompleteness(
        DEFAULT_RFC9_CLAUSE_REGISTRY,
        REQUIRED_CRAFT_AND_CARE_POLICIES.filter((p) => p !== 'CC-TEST-3'),
      ).ok,
    ).toBe(false);

    // Real apps/orrery-study/ui/styles.mjs WCAG AA contrast pairs (including all 4 repaired pairs >= 4.5:1!)
    const realStylesPairs = [
      { name: 'light-ink-on-bg', fg: '#1b2228', bg: '#f2efe9' },
      { name: 'light-muted-on-surface', fg: '#53606b', bg: '#faf8f4' },
      { name: 'light-accent-fg-on-accent', fg: '#ffffff', bg: '#27688a' },
      { name: 'light-loc-plus-on-surface', fg: '#0b7552', bg: '#faf8f4' },
      { name: 'light-tok-com-on-code-bg', fg: '#59606d', bg: '#f6f3ec' },
      { name: 'dark-ink-on-bg', fg: '#dfe9e7', bg: '#071012' },
      { name: 'dark-accent-fg-on-accent', fg: '#ffffff', bg: '#2a6d8e' },
      { name: 'dark-link-accent-on-surface2', fg: '#6ec4ec', bg: '#102126' },
    ];
    for (const pair of realStylesPairs) {
      expect(computeWcagContrastRatio(pair.fg, pair.bg)).toBeGreaterThanOrEqual(4.5);
    }

    const gatesOk = runRfc9ReleaseGates({
      equivalence: { ok: true, checkedSurfaces: ['3d', 'tabular', 'keyboard', 'machine'], disagreements: [], disclosedFinerDetailVerified: true },
      accessibilityChecks: {
        keyboardTraversalOk: true,
        focusRestorationOk: true,
        textualEpistemicLabelsOk: true,
        reducedMotionDiscreteOk: true,
        pendingConfirmationCancelledOnContextChangeOk: true,
        contrastPairs: realStylesPairs,
      },
      layoutDeterminismStabilityOk: true,
      proximityBacklogOk: true,
      paletteLegendsUnknownsAggregatesOk: true,
      antiConflationOk: true,
      labelsSec5Ok: true,
      motionWalkthroughOk: true,
      multiTopologyViewsOk: true,
      sourceStoriesOk: true,
      deterministicClassifiersOk: true,
      speculativeEstimatesOk: true,
      historicalDiffOk: true,
    });
    expect(gatesOk.ok).toBe(true);
    expect(gatesOk.gates).toHaveLength(14);

    // Mutation tests on runRfc9ReleaseGates: empty contrastPairs[] OR sub-AA contrast pair MUST fail closed!
    const emptyContrast = runRfc9ReleaseGates({
      equivalence: { ok: true, checkedSurfaces: ['3d', 'tabular'], disagreements: [], disclosedFinerDetailVerified: false },
      accessibilityChecks: {
        keyboardTraversalOk: true,
        focusRestorationOk: true,
        textualEpistemicLabelsOk: true,
        reducedMotionDiscreteOk: true,
        pendingConfirmationCancelledOnContextChangeOk: true,
        contrastPairs: [],
      },
      layoutDeterminismStabilityOk: true,
      proximityBacklogOk: true,
      paletteLegendsUnknownsAggregatesOk: true,
      antiConflationOk: true,
      labelsSec5Ok: true,
      motionWalkthroughOk: true,
      multiTopologyViewsOk: true,
      sourceStoriesOk: true,
      deterministicClassifiersOk: true,
      speculativeEstimatesOk: true,
      historicalDiffOk: true,
    });
    expect(emptyContrast.ok).toBe(false);
    expect(emptyContrast.failedGateIds).toContain('gate-accessibility');

    const badContrastWithLowMin = runRfc9ReleaseGates({
      equivalence: { ok: true, checkedSurfaces: ['3d', 'tabular'], disagreements: [], disclosedFinerDetailVerified: false },
      accessibilityChecks: {
        keyboardTraversalOk: true,
        focusRestorationOk: true,
        textualEpistemicLabelsOk: true,
        reducedMotionDiscreteOk: true,
        pendingConfirmationCancelledOnContextChangeOk: true,
        contrastPairs: [{ name: 'bypass-floor-attempt', fg: '#ffffff', bg: '#3583a8', minRatio: 1.0 }],
      },
      layoutDeterminismStabilityOk: true,
      proximityBacklogOk: true,
      paletteLegendsUnknownsAggregatesOk: true,
      antiConflationOk: true,
      labelsSec5Ok: true,
      motionWalkthroughOk: true,
      multiTopologyViewsOk: true,
      sourceStoriesOk: true,
      deterministicClassifiersOk: true,
      speculativeEstimatesOk: true,
      historicalDiffOk: true,
    });
    expect(badContrastWithLowMin.ok).toBe(false);
    expect(badContrastWithLowMin.failedGateIds).toContain('gate-accessibility');
  });

  it('S3: synchronizes selection, 3-file search matches, and Polaris/Trajectory RFC6-3 highlights strictly as non-truth-bearing personal state (RFC9-51)', () => {
    const snap = makeM4Snapshot();
    const proj = projectCity(snap, { viewId: 'home-capability' });
    const snapshotOfTruthBefore = JSON.stringify({
      aggregates: proj.aggregates,
      epistemic: proj.buildings.map((b) => [b.id, b.epistemicLabel, b.freshness, b.unknownReason]),
    });

    const hl = evaluatePersonalHighlightState(proj, {
      selectedEntityIds: ['cap-core'],
      searchQuery: 'src/core/',
      crossSurfaceHighlights: [
        { sourceSurface: 'polaris', entityId: 'bldg:f-shrink', label: 'Polaris focus' },
        { sourceSurface: 'trajectory', entityId: 'cap-store', label: 'Trajectory highlight' },
      ],
    });

    expect(hl.legendLabel).toContain('non-truth-bearing');
    expect(hl.altersTruthEncodings).toBe(false);
    expect(hl.altersEpistemicLabels).toBe(false);
    expect(hl.altersFreshness).toBe(false);
    expect(hl.altersCounts).toBe(false);
    expect(hl.synchronizedAcrossSurfaces).toBe(true);
    expect(hl.searchMatchBuildingIds).toHaveLength(3);
    expect(hl.highlightedBuildingIds).toContain('bldg:f-shrink');
    expect(hl.highlightedDistrictIds).toContain('district:cap:cap-core');
    expect(hl.highlightedDistrictIds).toContain('district:cap:cap-store');

    const snapshotOfTruthAfter = JSON.stringify({
      aggregates: proj.aggregates,
      epistemic: proj.buildings.map((b) => [b.id, b.epistemicLabel, b.freshness, b.unknownReason]),
    });
    expect(snapshotOfTruthAfter).toBe(snapshotOfTruthBefore);
  });
});
