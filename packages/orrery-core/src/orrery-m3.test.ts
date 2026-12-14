import { describe, expect, it } from 'vitest';
import {
  MAP_SNAPSHOT_SCHEMA,
  MAP_SURFACE_API_NAME,
  applyDeterministicClassifier,
  buildClassifierTabularRows,
  buildWorkConstructionOverlay,
  compileProposedWork,
  compileStory,
  composeProposalScenario,
  computeExcludedPathDigest,
  evaluateClassificationCoverage,
  evaluateSec1RequestBoundary,
  evaluateSec2EgressBoundary,
  evaluateSec4WriteBoundary,
  evaluateVis4CoverageBarUpdate,
  projectCity,
  resolveSourceCoordinate,
  resolveSourceCoordinateAtEvaluation,
  validateDomainClassifierSpec,
  validateNetworkExposurePolicy,
  validateProposedWorkInput,
  type OrrerySnapshot,
} from './index.js';

function makeM3Snapshot(overrides?: Partial<OrrerySnapshot>): OrrerySnapshot {
  return {
    schemaVersion: MAP_SNAPSHOT_SCHEMA,
    surfaceName: MAP_SURFACE_API_NAME,
    projectId: 'proj-m3',
    projectName: 'M3 Integration Fixture',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'rev-head-200',
      capturedAt: '2026-12-15T12:00:00Z',
      asOfInstant: '2026-12-15T12:00:00Z',
      sourceLabel: 'm3-fixture',
      freshness: 'fresh',
    },
    capabilities: [
      { id: 'cap-engine', name: 'Engine Core', declaredBy: 'openspec/specs/engine/spec.md', adoptionRef: 'A-522' },
      { id: 'cap-storage', name: 'Storage Layer', declaredBy: 'openspec/specs/storage/spec.md', adoptionRef: 'A-522' },
      { id: 'cap-vacant', name: 'Vacant Planned Cap', declaredBy: 'openspec/specs/vacant/spec.md', adoptionRef: 'A-522' },
    ],
    files: [
      {
        id: 'f-eng',
        path: 'src/engine/commit.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 240,
        sizeBytes: 7200,
        commitCount: 14,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 2,
        imports: ['src/storage/wal.ts'],
        capabilityIds: ['cap-engine'],
      },
      {
        id: 'f-wal',
        path: 'src/storage/wal.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 180,
        sizeBytes: 5100,
        commitCount: 9,
        lastCommitDaysAgo: 2,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-storage'],
      },
      {
        id: 'f-shared',
        path: 'src/shared/codec.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 110,
        sizeBytes: 3100,
        commitCount: 6,
        lastCommitDaysAgo: 4,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-engine', 'cap-storage'],
        declaredPlacements: ['shared-infrastructure'],
      },
      {
        id: 'f-unmapped',
        path: 'src/unmapped/helper.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 90,
        sizeBytes: 2200,
        commitCount: 2,
        lastCommitDaysAgo: 3,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [],
      },
      {
        id: 'f-spec',
        path: 'openspec/specs/engine/spec.md',
        resourceKind: 'spec',
        language: 'markdown',
        lineCount: 65,
        sizeBytes: 2000,
        commitCount: 3,
        lastCommitDaysAgo: 5,
        hasPairedTest: null,
        testFileCount: null,
        imports: [],
        capabilityIds: ['cap-engine'],
      },
    ],
    secretExclusions: {
      sealedZoneCount: 1,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: true,
      excludedPathDigests: [computeExcludedPathDigest('secrets/custom-key.txt')],
    },
    ...overrides,
  };
}

describe('REQ-orrery-map-surface-010: Source-coordinate resolution, LLM stories & SEC-1/SEC-2 boundaries', () => {
  it('S1: resolves file:line, bare paths, file:start-end ranges, docs, historical out-of-range without HEAD fallback, and SEC-5 exclusions', () => {
    const headSnap = makeM3Snapshot();
    const histSnap = makeM3Snapshot({
      evaluation: {
        snapshotRevision: 'rev-hist-100',
        capturedAt: '2026-12-01T12:00:00Z',
        asOfInstant: '2026-12-01T12:00:00Z',
        sourceLabel: 'm3-hist',
        freshness: 'superseded',
      },
      files: headSnap.files.map((f) =>
        f.path === 'src/engine/commit.ts' ? { ...f, lineCount: 120 } : f,
      ),
    });
    const snapshotsByRev = new Map<string, OrrerySnapshot>([
      [headSnap.evaluation.snapshotRevision, headSnap],
      [histSnap.evaluation.snapshotRevision, histSnap],
    ]);
    const projFn = (s: OrrerySnapshot) => projectCity(s, { viewId: 'home-capability' });

    // (1) file:line on capability-mapped file
    const r1 = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'src/engine/commit.ts:200');
    expect(r1.status).toBe('resolved');
    expect(r1.snapshotRevision).toBe('rev-head-200');
    expect(r1.buildingId).toBe('bldg:f-eng');

    // (2) bare path on shared component
    const r2 = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'src/shared/codec.ts');
    expect(r2.status).toBe('resolved');
    expect(r2.placementKind).toBe('shared-infrastructure');

    // (3) file:start-end line range on unmapped file
    const r3 = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'src/unmapped/helper.ts:10-45');
    expect(r3.status).toBe('resolved');
    expect(r3.ref?.line).toBe(10);
    expect(r3.ref?.endLine).toBe(45);
    expect(r3.placementKind).toBe('unmapped-path-derived');

    // (4) non-code spec/doc path
    const r4 = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'openspec/specs/engine/spec.md');
    expect(r4.status).toBe('resolved');
    expect(r4.resourceKind).toBe('spec');

    // (5) Line 200 valid on HEAD (240 lines) MUST fail closed on historical snapshot (120 lines), NEVER snapping to HEAD!
    const rHistOor = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-hist-100', projFn, 'src/engine/commit.ts:200');
    expect(rHistOor.status).toBe('unresolved-line-out-of-range');
    expect(rHistOor.lineCount).toBe(120);
    expect(rHistOor.snapshotRevision).toBe('rev-hist-100');
    expect(rHistOor.detail).toContain('rev-hist-100');

    // Unknown revision refuses silent fallback to HEAD!
    const rMissingRev = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-unknown-999', projFn, 'src/engine/commit.ts:10');
    expect(rMissingRev.status).toBe('unresolved-path');
    expect(rMissingRev.detail).toContain('refusing silent fallback to HEAD');

    // (6) SEC-5 excluded path returns only sealed disclosure
    const rSecret = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'secrets/custom-key.txt:1');
    expect(rSecret.status).toBe('secret-excluded');
    expect(rSecret.ref).toBeNull();
    expect(rSecret.detail).not.toContain('custom-key.txt');
  });

  it('S2: compiles LLM story separating Observed static imports, Inferred unbacked hops, unmeasured runtime flows, and tabular parity without mutating truth', () => {
    const snap = makeM3Snapshot();
    const homeBefore = projectCity(snap, { viewId: 'home-capability' });
    const story = compileStory(snap, homeBefore, {
      title: 'Commit Propagation',
      author: 'llm-agent',
      model: 'gemini-test',
      steps: [
        { ref: 'src/engine/commit.ts:42', note: 'Starts commit transaction' },
        { ref: 'src/storage/wal.ts:15-30', note: 'Appends WAL record' },
        { ref: 'src/unmapped/helper.ts:20', note: 'Decoupled downstream helper (no static import)' },
        { ref: 'src/engine/commit.ts:999', note: 'Out-of-range line stays visible in sequence' },
      ],
    });

    expect(story.altersObservedTruth).toBe(false);
    expect(story.personalHighlightLegend).toContain('non-truth-bearing');
    expect(story.baseEvaluationId).toBe('rev-head-200@2026-12-15T12:00:00Z');
    expect(story.steps).toHaveLength(4);
    expect(story.resolvedStepCount).toBe(3);
    expect(story.unresolvedStepCount).toBe(1);

    // Edge 1: commit.ts -> wal.ts (static import Observed, runtime flow explicitly unmeasured)
    expect(story.edges[0]).toMatchObject({
      basis: 'observed-file-import',
      epistemicLabel: 'observed',
      fileImportObserved: true,
      runtimeFlowStatus: 'unmeasured-runtime-flow',
    });
    // Edge 2: wal.ts -> helper.ts (unbacked hop Inferred, runtime flow unmeasured)
    expect(story.edges[1]).toMatchObject({
      basis: 'inferred',
      epistemicLabel: 'inferred',
      fileImportObserved: false,
      runtimeFlowStatus: 'unmeasured-runtime-flow',
    });
    // Edge 3: unresolved endpoint stays visible
    expect(story.edges[2]).toMatchObject({
      basis: 'unresolved-endpoint',
      epistemicLabel: 'unknown',
      runtimeFlowStatus: 'unmeasured-runtime-flow',
    });

    // Commentary is strictly Inferred; tabularRows match steps 1:1
    expect(story.steps[0]!.commentaryEpistemic).toBe('inferred');
    expect(story.tabularRows).toHaveLength(4);
    expect(story.tabularRows[1]!.incomingEdgeBasis).toBe('observed-file-import');
    expect(story.tabularRows[1]!.runtimeFlowStatus).toBe('unmeasured-runtime-flow');
    expect(story.tabularRows[2]!.incomingEdgeEpistemic).toBe('inferred');

    // Compiling a story never alters home coordinates or observed counts
    const homeAfter = projectCity(snap, { viewId: 'home-capability' });
    expect(homeAfter.projectionDigest).toBe(homeBefore.projectionDigest);
  });

  it('S3: enforces SEC-1 loopback origin/CSRF, machine Bearer auth, tailnet TLS exposure policy, and SEC-2 single egress choke point', () => {
    const machineToken = 'tok-machine-secret-12345678';
    const csrfToken = 'csrf-session-token-87654321';

    // Cross-origin & DNS-rebinding rejected (403)
    expect(
      evaluateSec1RequestBoundary({
        method: 'GET',
        pathname: '/api/resolve',
        hostHeader: 'evil.example:4173',
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-forbidden-host' });

    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        originHeader: 'https://evil.example',
        configuredMachineToken: machineToken,
        configuredBrowserCsrfToken: csrfToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-cross-origin-refused' });

    // Cross-port loopback Origin rejected (403)
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        originHeader: 'http://127.0.0.1:9999',
        csrfTokenHeader: csrfToken,
        configuredMachineToken: machineToken,
        configuredBrowserCsrfToken: csrfToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-cross-origin-refused' });

    // Missing Origin is NEVER treated as trusted browser consent (RFC5-4 -> 401)
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        configuredMachineToken: machineToken,
        configuredBrowserCsrfToken: csrfToken,
      }),
    ).toMatchObject({ ok: false, status: 401, code: 'sec1-auth-or-origin-required' });

    // Unauthenticated machine/MCP read call refused (RFC5-5 -> 401)
    expect(
      evaluateSec1RequestBoundary({
        method: 'GET',
        pathname: '/api/resolve',
        hostHeader: '127.0.0.1:4173',
        configuredMachineToken: machineToken,
        configuredBrowserCsrfToken: csrfToken,
      }),
    ).toMatchObject({ ok: false, status: 401, code: 'sec1-auth-or-origin-required' });

    // Valid Bearer machine auth succeeds; valid same-origin browser + CSRF succeeds
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        authorizationHeader: `Bearer ${machineToken}`,
        configuredMachineToken: machineToken,
      }),
    ).toEqual({ ok: true, callerClass: 'machine-authenticated' });

    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        originHeader: 'http://127.0.0.1:4173',
        csrfTokenHeader: csrfToken,
        configuredMachineToken: machineToken,
        configuredBrowserCsrfToken: csrfToken,
      }),
    ).toEqual({ ok: true, callerClass: 'browser-same-origin' });

    // Network exposure policy (RFC5-8..10)
    expect(validateNetworkExposurePolicy({ bindHost: '127.0.0.1' })).toMatchObject({ ok: true, mode: 'loopback-only' });
    expect(validateNetworkExposurePolicy({ bindHost: '0.0.0.0' })).toMatchObject({ ok: false, code: 'sec1-exposure-refused' });
    expect(
      validateNetworkExposurePolicy({
        bindHost: '127.0.0.1',
        tailnetHost: 'public.example.com',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        machineAuthToken: machineToken,
      }),
    ).toMatchObject({ ok: false, code: 'sec1-exposure-refused' });
    expect(
      validateNetworkExposurePolicy({
        bindHost: '127.0.0.1',
        tailnetHost: 'box.tail.ts.net',
        tailnetTlsVerified: false,
        authenticatedTailnet: true,
        machineAuthToken: machineToken,
      }),
    ).toMatchObject({ ok: false, code: 'sec1-tailnet-auth-tls-required' });
    expect(
      validateNetworkExposurePolicy({
        bindHost: '127.0.0.1',
        tailnetHost: 'box.tail.ts.net',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        machineAuthToken: machineToken,
      }),
    ).toMatchObject({ ok: true, mode: 'authenticated-tailnet-tls' });

    // SEC-2 single egress choke point (RFC5-14/15)
    const declared = [
      { id: 'anthropic-main', label: 'Anthropic API', declaredBy: 'decisions/EGRESS.md', allowedOrigin: 'https://api.anthropic.com' },
    ];
    expect(evaluateSec2EgressBoundary({ providerId: 'rogue-llm', purpose: 'story' }, declared)).toMatchObject({
      ok: false,
      code: 'sec2-undeclared-provider-refused',
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
    });
    expect(evaluateSec2EgressBoundary({ providerId: null, purpose: 'story' }, [])).toMatchObject({
      ok: false,
      code: 'unconsented-source-or-provider',
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
    });
    expect(
      evaluateSec2EgressBoundary(
        { providerId: 'anthropic-main', endpointUrl: 'https://api.anthropic.com/v1/messages', purpose: 'story' },
        declared,
      ),
    ).toMatchObject({
      ok: true,
      onSurfaceDisclosure: 'Declared egress provider: Anthropic API (decisions/EGRESS.md)',
    });
  });
});

describe('REQ-orrery-map-surface-011: Deterministic classifier rule packages, partial-repo observability, SEC-4 & VIS-4 gates', () => {
  it('S1 & S2: fails closed below 90% and on ad-hoc-per-commit, preserves multi-cap placement-undeclared, and never blocks partial repos', () => {
    // 11 in-scope non-secret code files + 1 secret-matched unmapped code file:
    // 9 mapped (9/11 = 81.8% < 90%) -> fails closed with screened diagnostics & zero secret leakage!
    const files = [
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `f-ok-${i}`,
        path: `src/engine/m${i}.ts`,
        resourceKind: 'code' as const,
        language: 'typescript',
        lineCount: 50,
        sizeBytes: 1000,
        commitCount: 2,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: [] as string[],
      })),
      {
        id: 'f-miss-1',
        path: 'src/orphan/a.ts',
        resourceKind: 'code' as const,
        language: 'typescript',
        lineCount: 40,
        sizeBytes: 800,
        commitCount: 1,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [] as string[],
      },
      {
        id: 'f-miss-2',
        path: 'src/orphan/b.ts',
        resourceKind: 'code' as const,
        language: 'typescript',
        lineCount: 40,
        sizeBytes: 800,
        commitCount: 1,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [] as string[],
      },
      {
        id: 'f-secret-unmapped',
        path: 'config/.env.secret',
        resourceKind: 'code' as const,
        language: 'shell',
        lineCount: 12,
        sizeBytes: 200,
        commitCount: 1,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [] as string[],
      },
    ];
    const snap = makeM3Snapshot({ files });

    // Refuse kind='ad-hoc-per-commit' fail-closed!
    expect(
      validateDomainClassifierSpec({
        id: 'bad-adhoc',
        kind: 'ad-hoc-per-commit',
        rules: [{ id: 'r1', pathPrefix: 'src/', capabilityIds: ['cap-engine'] }],
      }).ok,
    ).toBe(false);

    // 81.8% (< 90%) fails closed with SEC-5 screened diagnostics & tabular parity
    const belowSpec = validateDomainClassifierSpec({
      id: 'cls-82pct',
      version: '1.0.0',
      adoptionRef: 'A-522',
      rules: [{ id: 'r-engine', pathPrefix: 'src/engine/', capabilityIds: ['cap-engine'] }],
    });
    expect(belowSpec.ok).toBe(true);
    if (!belowSpec.ok) return;
    const belowRes = applyDeterministicClassifier(snap, belowSpec.spec, { minBar: 0.9, enforceBar: true });
    expect(belowRes.ok).toBe(false);
    expect(belowRes.coverage.totalCodeFiles).toBe(11); // Secret file excluded BEFORE denominator!
    expect(belowRes.coverage.classifiedCodeFiles).toBe(9);
    expect(belowRes.coverage.unclassifiedCodeFiles).toBe(2);
    expect(JSON.stringify(belowRes)).not.toContain('.env.secret');
    const tabRows = buildClassifierTabularRows(belowRes.coverage, belowSpec.spec);
    expect(tabRows[0]!.totalCodeFiles).toBe(11);
    expect(tabRows[0]!.meetsBar).toBe(false);
    expect(tabRows.some((r) => r.group === 'src')).toBe(true);

    // Passing >= 90% deterministic rule package + multi-cap rule WITHOUT placement does NOT silently inject shared-infrastructure!
    const passSpec = validateDomainClassifierSpec({
      id: 'cls-100pct',
      version: '1.1.0',
      adoptionRef: 'A-522',
      rules: [
        { id: 'r-engine', pathPrefix: 'src/engine/', capabilityIds: ['cap-engine'] },
        { id: 'r-orphan-multi', pathPrefix: 'src/orphan/', capabilityIds: ['cap-engine', 'cap-storage'] },
      ],
    });
    expect(passSpec.ok).toBe(true);
    if (!passSpec.ok) return;
    const passRes = applyDeterministicClassifier(snap, passSpec.spec, { minBar: 0.9, enforceBar: true });
    expect(passRes.ok).toBe(true);
    expect(passRes.coverage.coverageRatio).toBe(1);
    const orphanA = passRes.snapshot.files.find((f) => f.path === 'src/orphan/a.ts')!;
    expect(orphanA.declaredPlacements).toBeUndefined();
    const homeAfter = projectCity(passRes.snapshot, { viewId: 'home-capability' });
    const orphanBldg = homeAfter.buildings.find((b) => b.path === 'src/orphan/a.ts')!;
    expect(orphanBldg.placementKind).toBe('placement-undeclared');
    expect(orphanBldg.epistemicLabel).toBe('unknown');

    // Separately, a 40%-mapped partial repo observes and projects cleanly (RFC9-45)!
    const partialSnap = makeM3Snapshot({
      files: files.slice(0, 5).map((f, i) => ({ ...f, capabilityIds: i < 2 ? ['cap-engine'] : [] })),
    });
    const partialCov = evaluateClassificationCoverage(partialSnap, 0.9);
    expect(partialCov.coverageRatio).toBe(0.4);
    const partialProj = projectCity(partialSnap, { viewId: 'home-capability' });
    expect(partialProj.aggregates.unmappedBuildings).toBe(3);
  });

  it('S3: enforces SEC-4 unowned-repo consent, atomic no-silent-overwrite, .syzygy/map/** namespace, and VIS-4 coverage-bar gate', () => {
    // Unowned repository without ownerConsentRef refuses (403)
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'external-unowned-repo',
        targetPath: '.syzygy/map/classifiers/rules.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-522',
        actor: 'agent:worker',
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec4-unowned-repo-refused', targetUnchanged: true });

    // Silent overwrite with digest mismatch refuses atomically (409)
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: '.syzygy/map/classifiers/rules.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-522',
        actor: 'agent:worker',
        expectedExistingDigest: 'old-digest',
        actualExistingDigest: 'newer-digest-on-disk',
      }),
    ).toMatchObject({ ok: false, status: 409, code: 'sec4-conflict-no-silent-overwrite', targetUnchanged: true });

    // Writing outside .syzygy/map/** into observed source tree refuses (403)
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: 'src/engine/commit.ts',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-522',
        actor: 'agent:worker',
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'vis6-storage-boundary-violation', targetUnchanged: true });

    // VIS-4 coverage bar gate refuses unadopted changes and retains last adopted bar
    const unadopted = evaluateVis4CoverageBarUpdate({
      currentMinBar: 0.9,
      requestedMinBar: 0.75,
      adoptionRef: '',
    });
    expect(unadopted).toMatchObject({ ok: false, status: 403, code: 'vis4-adoption-required', retainedMinBar: 0.9 });

    const adopted = evaluateVis4CoverageBarUpdate({
      currentMinBar: 0.9,
      requestedMinBar: 0.95,
      adoptionRef: 'A-523',
    });
    expect(adopted).toMatchObject({ ok: true, status: 200, nextMinBar: 0.95, adoptionRef: 'A-523' });
  });
});

describe('REQ-orrery-map-surface-012: Typed speculative work estimates, exclusivity refusal & VIS-6 storage boundaries', () => {
  it('S1 & S2: compiles modify-file, new-file, and non-anchoring new-capability estimates with tabular parity, exclusivity refusal, and VIS-6 boundaries', () => {
    const snap = makeM3Snapshot();
    const homeBefore = projectCity(snap, { viewId: 'home-capability' });
    const execOverlayBefore = buildWorkConstructionOverlay([
      {
        workId: 'w-1',
        targetId: 'bldg:f-eng',
        districtId: 'district:cap:cap-engine',
        normalizedWorkState: 'in-progress',
        reconciliationChainState: 'reconciliation-pending',
      },
    ]);

    const validated = validateProposedWorkInput({
      id: 'prop-arch-a',
      title: 'Cache & Sync Plan A',
      exclusivityGroup: 'cache-strategy',
      author: 'mcp-agent',
      model: 'claude-sonnet',
      items: [
        { kind: 'modify-file', path: 'src/engine/commit.ts', statusTag: 'in-progress', estimatedDeltaLines: 120 },
        { kind: 'new-file', path: 'src/storage/cache.ts', capabilityId: 'cap-storage', statusTag: 'proposed', estimatedLines: 210 },
        { kind: 'new-capability', capabilityId: 'cap-sync-draft', label: 'Sync Draft', statusTag: 'proposed', estimatedFiles: 2, estimatedLines: 300 },
      ],
    });
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;

    const propA = compileProposedWork(snap, homeBefore, validated.input);
    expect(propA.scenarioContext).toBe('proposed'); // Closed RFC6-24 context
    expect(propA.baseEvaluationId).toBe('rev-head-200@2026-12-15T12:00:00Z');
    expect(propA.rendersSolid).toBe(false);
    expect(propA.allowedGreen).toBe(false);
    expect(propA.altersObservedTruth).toBe(false);
    expect(propA.anchorsHomeGeography).toBe(false);
    expect(propA.mutatesExecutionState).toBe(false);

    // All 3 estimate kinds compile to hollow outlines & co-equal non-solid Inferred tabularRows
    expect(propA.hollowBuildings.some((h) => h.kind === 'modify-file' && h.workState === 'in-progress' && h.estimatedDeltaLines === 120)).toBe(true);
    expect(propA.hollowBuildings.some((h) => h.kind === 'new-file' && h.workState === 'proposed')).toBe(true);
    expect(propA.hollowBuildings.some((h) => h.kind === 'new-capability' && h.workState === 'proposed')).toBe(true);
    expect(propA.wireframeDistricts.some((w) => w.capabilityId === 'cap-sync-draft')).toBe(true);
    expect(propA.tabularRows.length).toBeGreaterThanOrEqual(5);
    expect(propA.tabularRows.every((r) => r.epistemicLabel === 'inferred' && r.rendersSolid === false && r.baseEvaluationId === propA.baseEvaluationId)).toBe(true);

    // Zero mutation of observed counts, home geography, or RFC 0008 Execution overlay
    const homeAfter = projectCity(snap, { viewId: 'home-capability' });
    expect(homeAfter.projectionDigest).toBe(homeBefore.projectionDigest);
    expect(homeAfter.districts.some((d) => d.capabilityId === 'cap-sync-draft')).toBe(false);
    const execOverlayAfter = buildWorkConstructionOverlay(
      [
        {
          workId: 'w-1',
          targetId: 'bldg:f-eng',
          districtId: 'district:cap:cap-engine',
          normalizedWorkState: 'in-progress',
          reconciliationChainState: 'reconciliation-pending',
        },
      ],
      propA,
    );
    expect(execOverlayAfter.items).toEqual(execOverlayBefore.items);

    // Exclusivity group collision returns incompatible-scenario with selectable candidate futures
    const propB = compileProposedWork(snap, homeBefore, {
      id: 'prop-arch-b',
      title: 'Cache Plan B',
      exclusivityGroup: 'cache-strategy',
      items: [{ kind: 'new-file', path: 'src/storage/cache_b.ts', capabilityId: 'cap-storage', estimatedLines: 190 }],
    });
    const composed = composeProposalScenario(snap, [{ proposal: propA }, { proposal: propB }]);
    expect(composed.ok).toBe(false);
    if (!composed.ok) {
      expect(composed.errorCode).toBe('incompatible-scenario');
      expect(composed.candidateFutures.map((c) => c.proposalId)).toEqual(['prop-arch-a', 'prop-arch-b']);
    }

    // VIS-6 storage split: ephemeral session under .syzygy/local/ vs governed proposal under .syzygy/map/**
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: '.syzygy/local/proposals/prop-arch-a.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'session-local',
        actor: 'mcp-agent',
      }),
    ).toMatchObject({ ok: true, storageNamespace: '.syzygy/local/' });

    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: '.syzygy/map/proposals/prop-arch-a.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-524',
        actor: 'mcp-agent',
      }),
    ).toMatchObject({ ok: true, storageNamespace: '.syzygy/map/' });

    // Governed proposal into unowned repository without owner consent refuses!
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'unowned-repo',
        targetPath: '.syzygy/map/proposals/prop-arch-a.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-524',
        actor: 'mcp-agent',
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec4-unowned-repo-refused', targetUnchanged: true });
  });
});
