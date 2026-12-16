/**
 * M2 Unit Tests — City profile, reserved palette, fail-closed registry, literal labels, & V0 lenses.
 * Traces: REQ-orrery-map-surface-004, REQ-orrery-map-surface-005, REQ-orrery-map-surface-006, REQ-orrery-map-surface-007, REQ-orrery-map-surface-008, REQ-orrery-map-surface-009
 */
import { describe, expect, it } from 'vitest';
import { EXPLANATION_CLASSES, RENDERING_TIERS, UNKNOWN_REASONS } from '@syzygy/cap1-core';
import {
  CANONICAL_RFC2_24_UNKNOWN_REASONS,
  CHANNEL_REGISTRY,
  COMPREHENSION_BENCHMARK_VERSION,
  MAP_SNAPSHOT_SCHEMA,
  MAP_SURFACE_API_NAME,
  MAX_BENCHMARK_MODEL_CALLS_CAP,
  RESERVED_ROLE_ENCODINGS,
  RFC2_18_CHAIN_VISUAL_SPECS,
  SEC5_WITHHELD_PLACEHOLDER,
  applyDeterministicClassifier,
  auditChainVisualSpecs,
  auditLensChromaInvariance,
  auditProjectionLabels,
  auditRoleEncodingTable,
  buildBenchmarkCacheKey,
  buildBlindReaderPromptPacket,
  buildExplainThisEncoding,
  buildFreshnessOverlay,
  buildKernelWalkthroughExecutionRecord,
  buildSceneEvaluationHeader,
  buildSemanticZoomAggregate,
  buildWhyThisAnswerDrawer,
  buildWorkConstructionOverlay,
  checkMonotonicEvaluationTransition,
  classifyChainState,
  compareProposalsSideBySide,
  compileProposedWork,
  compileStory,
  composeProposalScenario,
  computeExcludedPathDigest,
  computePresentationSurfaceDigest,
  computeViewTransition,
  detectUnclassifiableContent,
  evaluateBenchmarkCacheGate,
  evaluateClassificationCoverage,
  evaluateInferredProviderAvailability,
  formatSealedSecretDisclosure,
  generateComprehensionQuestionBank,
  generateLegend,
  gradeComprehensionResponses,
  isInertChannel,
  projectApprovedIntentStates,
  projectCity,
  promoteGovernedLens,
  registerPersonalLens,
  requireRegisteredChannel,
  resolveSourceCoordinate,
  screenTextFailClosed,
  suggestStarterRulesForGaps,
  truncateLabelMarked,
  validateActiveLensSelection,
  validateDomainClassifierSpec,
  validateWalkthroughReleaseGate,
  verifyGreyMapLegibility,
  wcagContrastRatio,
  type BenchmarkCacheEntry,
  type BlindReaderAnswer,
  type Cap1ChainState,
  type Cap1RenderingTier,
  type ChannelRegistryEntry,
  type OrrerySnapshot,
} from './index.js';

function makeM2Snapshot(overrides?: Partial<OrrerySnapshot>): OrrerySnapshot {
  return {
    schemaVersion: MAP_SNAPSHOT_SCHEMA,
    surfaceName: MAP_SURFACE_API_NAME,
    projectId: 'proj-m2',
    projectName: 'M2 Visual Grammar Fixture',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'rev-m2-001',
      capturedAt: '2026-12-15T10:00:00Z',
      asOfInstant: '2026-12-15T10:00:00Z',
      sourceLabel: 'm2-fixture',
      freshness: 'fresh',
    },
    capabilities: [
      {
        id: 'cap-core',
        name: 'Core Runtime',
        declaredBy: 'openspec/specs/core/spec.md',
        adoptionRef: 'A-522',
      },
      {
        id: 'cap-uncovered-empty',
        name: 'Uncovered Empty Cap',
        declaredBy: 'openspec/specs/uncovered/spec.md',
        adoptionRef: 'A-522',
      },
      {
        id: 'cap-earned-empty',
        name: 'Earned Empty Cap',
        declaredBy: 'openspec/specs/earned/spec.md',
        adoptionRef: 'A-522',
        mappingCoverageRecord: {
          executed: true,
          emptyConfirmed: true,
          recordRef: 'records/coverage-earned-empty.json',
        },
      },
    ],
    files: [
      {
        id: 'f-core-verified',
        path: 'src/core/verified.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 280,
        sizeBytes: 6400,
        commitCount: 12,
        lastCommitDaysAgo: 2,
        hasPairedTest: true,
        testFileCount: 2,
        testLinkage: 'direct-import',
        imports: [],
        capabilityIds: ['cap-core'],
        verificationRecord: {
          executed: true,
          status: 'passed',
          evidenceRef: 'records/test-run-001.json',
        },
        workState: {
          workId: 'work-001',
          normalizedWorkState: 'in-progress',
          reconciliationChainState: 'reconciliation-pending',
        },
      },
      {
        id: 'f-core-unverified',
        path: 'src/core/unverified.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: null,
        sizeBytes: 1800,
        commitCount: 2,
        lastCommitDaysAgo: 5,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: [],
        capabilityIds: ['cap-core'],
      },
      {
        id: 'f-core-challenged',
        path: 'src/core/challenged.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 150,
        sizeBytes: 3400,
        commitCount: 4,
        lastCommitDaysAgo: 3,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-core'],
        challenges: [
          {
            challengeId: 'ch-01',
            lifecycle: 'admitted',
            deterministicBasis: 'static-ast-hash-mismatch@rev-m2-001',
          },
        ],
        secondaryUnknownReasons: ['stale-beyond-currency-bound'],
      },
      {
        id: 'f-unmapped-code',
        path: 'src/orphan/unmapped.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 95,
        sizeBytes: 2100,
        commitCount: 1,
        lastCommitDaysAgo: 4,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [],
      },
      {
        id: 'f-doc-mapped',
        path: 'openspec/specs/core/spec.md',
        resourceKind: 'spec',
        language: 'markdown',
        lineCount: 120,
        sizeBytes: 4200,
        commitCount: 3,
        lastCommitDaysAgo: 1,
        hasPairedTest: null,
        testFileCount: null,
        imports: [],
        capabilityIds: ['cap-core'],
      },
      {
        id: 'f-doc-unmapped',
        path: 'docs/unmapped-notes.md',
        resourceKind: 'doc',
        language: 'markdown',
        lineCount: 85,
        sizeBytes: 2400,
        commitCount: 1,
        lastCommitDaysAgo: 6,
        hasPairedTest: null,
        testFileCount: null,
        imports: [],
        capabilityIds: [],
      },
    ],
    secretExclusions: {
      sealedZoneCount: 3,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: false,
      excludedPathDigests: [],
    },
    ...overrides,
  };
}

describe('REQ-orrery-map-surface-004: Multi-topology analytical planes, non-moving home lenses & non-code resources', () => {
  it('opens on Home, preserves coordinates on lens switch, labels analytical switches with evaluation & no-append-stability, and discloses unmapped non-code docs', () => {
    const snap = makeM2Snapshot();
    const homeArch = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const homeVer = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });
    const locPlane = projectCity(snap, { viewId: 'lines-of-code' });
    const matPlane = projectCity(snap, { viewId: 'code-maturity' });

    // Home lens switch re-skins legend without moving any coordinate.
    expect(homeArch.isHomeGeography).toBe(true);
    expect(homeArch.buildings.map((b) => [b.id, b.x, b.z])).toEqual(homeVer.buildings.map((b) => [b.id, b.x, b.z]));
    expect(homeArch.legend.entries.map((e) => e.id)).not.toEqual(homeVer.legend.entries.map((e) => e.id));

    // Transitions explicitly label home-lens-switch vs analytical-plane-switch.
    const lensTrans = computeViewTransition(homeArch, homeVer);
    expect(lensTrans.switchKind).toBe('home-lens-switch');
    expect(lensTrans.movedCount).toBe(0);
    const planeTrans = computeViewTransition(homeArch, locPlane);
    expect(planeTrans.switchKind).toBe('analytical-plane-switch');
    expect(planeTrans.transitionLabel).toContain('Analytical-plane switch');

    // Analytical markers name plane, exact evaluation (snapshotRevision + asOfInstant), no-append-stability disclaimer, and return to Home.
    for (const plane of [locPlane, matPlane]) {
      expect(plane.isHomeGeography).toBe(false);
      expect(plane.analyticalMarker).toContain('rev-m2-001');
      expect(plane.analyticalMarker).toContain('2026-12-15T10:00:00Z');
      expect(plane.analyticalMarker).toContain('no append-stability');
      expect(plane.analyticalMarker).toContain('press H to return to Home');
    }

    // Missing line count in LOC plane renders Unknown stub height > 0, neutral slate (never zero or cool/green).
    const unmeasLoc = locPlane.buildings.find((b) => b.fileId === 'f-core-unverified')!;
    expect(unmeasLoc.epistemicLabel).toBe('unknown');
    expect(unmeasLoc.height).toBeGreaterThan(0);
    expect(unmeasLoc.color).toBe('#6e747d');

    // Non-code resources render legended distinct from code, and unmapped non-code resources remain visibly disclosed!
    const unmappedDoc = homeArch.buildings.find((b) => b.fileId === 'f-doc-unmapped')!;
    expect(unmappedDoc.resourceKind).toBe('doc');
    expect(unmappedDoc.unmappedResource).toBe(true);
    expect(unmappedDoc.explanation.proximityReason).toContain('Unmapped non-code resource');
    expect(homeArch.aggregates.unmappedNonCodeResources).toBe(1);
  });
});

describe('REQ-orrery-map-surface-005: Fail-closed channel registry, RFC6-18 drawer bridge, coverage/challenges/provider degradation & 10-role table', () => {
  it('enforces fail-closed channel adoption, missing-window refusal, inert declaration, and strict RFC6-18 drawer isolation from surface-local encoding explanation', () => {
    // Adopted channel succeeds; inert channel declares inert.
    expect(requireRegisteredChannel('height:loc').adoptionRef).toBeTruthy();
    const inertEntry = requireRegisteredChannel('inert:unassigned-slot');
    expect(isInertChannel(inertEntry)).toBe(true);

    // Unregistered, unadopted, and window-missing channels fail closed!
    expect(() => requireRegisteredChannel('height:nonexistent')).toThrow(/RFC9-26 fail-closed/u);
    const customRegistry: Record<string, ChannelRegistryEntry> = {
      ...CHANNEL_REGISTRY,
      'height:unadopted-test': { ...CHANNEL_REGISTRY['height:loc']!, id: 'height:unadopted-test', adoptionRef: '' },
      'color:missing-window': { ...CHANNEL_REGISTRY['color:maturity-heatmap']!, id: 'color:missing-window', windowRequired: true, window: '' },
    };
    expect(() => requireRegisteredChannel('height:unadopted-test', { registry: customRegistry })).toThrow(/adoptionRef/u);
    expect(() => requireRegisteredChannel('color:missing-window', { registry: customRegistry })).toThrow(/measurement window/u);
    expect(() => requireRegisteredChannel('color:maturity-heatmap', { windowOverride: '' })).toThrow(/measurement window/u);

    // Shared RFC6-18 "Why this answer?" drawer carries ONLY closed RFC6-19 classes (zero lens/height/color/x/z fields)!
    const snap = makeM2Snapshot();
    const home = projectCity(snap, { viewId: 'home-capability' });
    const why = buildWhyThisAnswerDrawer(snap, home, 'bldg:f-core-verified', 'base');
    expect(why.drawerName).toBe('Why this answer?');
    const allowedKeys = new Set<string>(['selection', 'evaluation', 'scenarioContext', ...EXPLANATION_CLASSES]);
    for (const key of Object.keys(why.factSet)) {
      expect(allowedKeys.has(key), `unexpected lens/extra field "${key}" in RFC6-18 drawer`).toBe(true);
    }

    // Surface-local "explain this encoding" resolves `.syzygy/map/**` artifact and underlying drawer metrics separately.
    const explain = buildExplainThisEncoding(home, 'bldg:f-core-verified')!;
    expect(explain.affordanceName).toBe('explain this encoding');
    expect(explain.mapConfigArtifact).toMatch(/^\.syzygy\/map\//u);
    expect(explain.heightChannel.id).toBe('height:loc');
    expect(explain.heightChannel.underlyingDrawerMetric).toBe('observed.file.lineCount');
  });

  it('requires RFC4-27 executed coverage for earned emptiness, suspends admitted challenges, and degrades unconfigured providers cleanly', () => {
    const snap = makeM2Snapshot();
    const home = projectCity(snap, { viewId: 'home-capability' });

    // Uncovered empty capability -> Unknown vacancy (`mapping-coverage-absent`); covered empty -> earnedEmpty!
    const uncovered = home.districts.find((d) => d.capabilityId === 'cap-uncovered-empty')!;
    expect(uncovered.vacantSpec).toBe(true);
    expect(uncovered.earnedEmpty).toBeUndefined();
    const earned = home.districts.find((d) => d.capabilityId === 'cap-earned-empty')!;
    expect(earned.vacantSpec).toBe(false);
    expect(earned.earnedEmpty).toBe(true);
    expect(earned.mappingCoverageRef).toBe('records/coverage-earned-empty.json');

    // Open admitted challenge suspends to Unknown (`challenge-suspended`, `suspended` tier) with deterministicBasis visible.
    const challenged = home.buildings.find((b) => b.fileId === 'f-core-challenged')!;
    expect(challenged.epistemicLabel).toBe('unknown');
    expect(challenged.unknownReason).toBe('challenge-suspended');
    expect(challenged.renderingTier).toBe('suspended');
    expect(challenged.deterministicBasis).toBe('static-ast-hash-mismatch@rev-m2-001');
    const challengedWhy = buildWhyThisAnswerDrawer(snap, home, 'bldg:f-core-challenged', 'base');
    expect(challengedWhy.factSet.evidenceClassification?.tier).toBe('suspended');
    expect(challengedWhy.factSet.unknownReasons?.primary).toBe('challenge-suspended');
    expect(challengedWhy.factSet.unknownReasons?.secondary).toEqual(['stale-beyond-currency-bound']);

    // Unconfigured / undeclared provider degrades cleanly to Unknown (`unconsented-source-or-provider`).
    expect(evaluateInferredProviderAvailability([], 'anthropic-claude')).toMatchObject({
      ok: false,
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
    });
    expect(
      evaluateInferredProviderAvailability(
        [{ id: 'local-ollama', label: 'Loopback Ollama', declaredBy: '.syzygy/egress.yaml' }],
        'local-ollama',
      ),
    ).toMatchObject({ ok: true, epistemicLabel: 'inferred', unknownReason: null });
  });

  it('audits checked-in 10-role pairwise-distinct encoding table and RFC9-25 lens chroma invariance', () => {
    const roleAudit = auditRoleEncodingTable(RESERVED_ROLE_ENCODINGS);
    expect(roleAudit.ok, roleAudit.violations.join('; ')).toBe(true);
    expect(roleAudit.roleCount).toBe(10);

    // Mutate table to verify audit catches collisions & green misuse (Verification Rule #6).
    const mutated = [
      ...RESERVED_ROLE_ENCODINGS.slice(0, 9),
      { ...RESERVED_ROLE_ENCODINGS[9]!, textLabel: RESERVED_ROLE_ENCODINGS[0]!.textLabel },
    ];
    expect(auditRoleEncodingTable(mutated).ok).toBe(false);

    const chromaAudit = auditLensChromaInvariance(CHANNEL_REGISTRY);
    expect(chromaAudit.ok, chromaAudit.violations.join('; ')).toBe(true);
  });
});

describe('REQ-orrery-map-surface-006: Mechanical literal-label traceability, marked truncation & universal SEC-5 screening', () => {
  it('passes 100% literal-label traceability audit across all 6 views with zero figurative terms and marked truncation', () => {
    const snap = makeM2Snapshot();
    const views = [
      'home-capability',
      'lines-of-code',
      'code-maturity',
      'dependency-cluster',
      'directory-anatomy',
      'component-architecture',
    ] as const;
    for (const viewId of views) {
      const proj = projectCity(snap, { viewId });
      const report = auditProjectionLabels(proj, snap);
      expect(report.ok, `${viewId}: ${JSON.stringify(report.findings)}`).toBe(true);
      expect(report.checkedStringCount).toBeGreaterThan(20);
      // Plain literal LOC zone IDs (no cbd/highrise/midrise/compact).
      if (viewId === 'lines-of-code') {
        expect(proj.districts.some((d) => /cbd|highrise|midrise|compact/iu.test(d.id))).toBe(false);
      }
    }

    const trunc = truncateLabelMarked('very_long_capability_identifier_name_exceeding_width', 18);
    expect(trunc.truncated).toBe(true);
    expect(trunc.marker).toBe('…');
    expect(trunc.display).toBe('very_long_capabil…');
    expect(trunc.full).toBe('very_long_capability_identifier_name_exceeding_width');
  });

  it('blocks secret-matched and unclassifiable bytes across resolver, stories, proposals, and classifier diagnostics without leaking counts or substrings', () => {
    const fakeToken = 'ghp_1234567890abcdefghijklmnopqrstuv';
    const invalidUtf8 = new Uint8Array([0x80, 0xff, 0xfe]);
    expect(detectUnclassifiableContent(invalidUtf8)).toEqual({ unclassifiable: true, reason: 'invalid-utf8-bytes' });
    expect(detectUnclassifiableContent('good\0nul')).toEqual({ unclassifiable: true, reason: 'nul-character' });
    expect(detectUnclassifiableContent('corrupt\uFFFDtext')).toEqual({ unclassifiable: true, reason: 'utf8-replacement-char' });

    const screened = screenTextFailClosed(`leaked token ${fakeToken}`);
    expect(screened.ok).toBe(false);
    if (!screened.ok) {
      expect(screened.text).toBe(SEC5_WITHHELD_PLACEHOLDER);
      expect(screened.provenanceHash).toMatch(/^[0-9a-f]{64}$/u);
      expect(JSON.stringify(screened)).not.toContain(fakeToken);
    }

    // Threshold enforcement: count 1 or 2 suppressed to null (RFC6-27).
    expect(formatSealedSecretDisclosure(1, 3)).toMatchObject({ present: true, suppressedBelowThreshold: true, disclosedCount: null });
    expect(formatSealedSecretDisclosure(2, 3)).toMatchObject({ present: true, suppressedBelowThreshold: true, disclosedCount: null });
    expect(formatSealedSecretDisclosure(3, 3)).toMatchObject({ present: true, suppressedBelowThreshold: false, disclosedCount: 3 });

    const snap = makeM2Snapshot({
      files: [
        ...makeM2Snapshot().files,
        // Inject a secret-named unmapped file to verify classifier diagnostics NEVER echo it!
        {
          id: 'f-secret-leak-probe',
          path: 'config/.env.production',
          resourceKind: 'code',
          language: 'shell',
          lineCount: 10,
          sizeBytes: 120,
          commitCount: 1,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          imports: [],
          capabilityIds: [],
          crateOrGroup: 'config/.env.production',
        },
      ],
    });
    const home = projectCity(snap, { viewId: 'home-capability' });

    // 1) Resolver never echoes secret path in `ref` or detail.
    const resEnv = resolveSourceCoordinate(snap, home, '.env.production:4');
    expect(resEnv.status).toBe('secret-excluded');
    expect(resEnv.ref).toBeNull();
    expect(JSON.stringify(resEnv)).not.toContain('.env.production');

    // 2) Story never echoes secret path or token in title, summary, step rawRef, label, or note.
    const story = compileStory(snap, home, {
      title: `Trace with ${fakeToken}`,
      summary: 'Touches id_rsa key',
      steps: [
        { ref: '.env.production:2', note: `Secret ${fakeToken}` },
        { ref: 'src/core/verified.ts:10', note: `Uses ${fakeToken}` },
      ],
    });
    const storyJson = JSON.stringify(story);
    expect(storyJson).not.toContain(fakeToken);
    expect(storyJson).not.toContain('.env.production');
    expect(storyJson).not.toContain('id_rsa');

    // 3) Proposals never echo secret path, label, rationale, or sub-threshold count `1`!
    const prop = compileProposedWork(snap, home, {
      title: `Plan ${fakeToken}`,
      items: [
        {
          kind: 'new-file',
          path: 'deploy/secrets.yaml',
          label: 'deploy/secrets.yaml',
          rationale: `Embed ${fakeToken}`,
          estimatedLines: 40,
        },
        {
          kind: 'modify-file',
          path: 'src/core/verified.ts',
          rationale: `Contains ${fakeToken}`,
          estimatedDeltaLines: 25,
        },
      ],
    });
    const propJson = JSON.stringify(prop);
    expect(propJson).not.toContain(fakeToken);
    expect(propJson).not.toContain('secrets.yaml');
    expect(prop.summaryStats.secretExcludedSealed).toBe(true);
    expect(prop.summaryStats.secretExcludedCount).toBeNull();

    // 4) Classifier diagnostics & starter rules never echo secret paths or groups!
    const cov = evaluateClassificationCoverage(snap, 0.9);
    const starter = suggestStarterRulesForGaps(cov);
    expect(JSON.stringify(cov)).not.toContain('.env.production');
    expect(JSON.stringify(starter)).not.toContain('.env.production');
  });
});

describe('REQ-orrery-map-surface-007: V0 Architecture/Verification lenses, freshness & two-field work overlays & lens promotion', () => {
  it('enforces single-lens exclusivity, preserves overlays and entity counts across Architecture <-> Verification, and renders missing verification as Unknown', () => {
    expect(validateActiveLensSelection(['architecture'])).toMatchObject({ ok: true, activeLens: 'architecture' });
    expect(validateActiveLensSelection(['architecture', 'verification'])).toMatchObject({ ok: false });
    expect(validateActiveLensSelection([])).toMatchObject({ ok: false });

    const snap = makeM2Snapshot();
    const arch = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const ver = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });

    expect(ver.buildings.length).toBe(arch.buildings.length);
    const verVerified = ver.buildings.find((b) => b.fileId === 'f-core-verified')!;
    const verMissing = ver.buildings.find((b) => b.fileId === 'f-core-unverified')!;
    expect(verVerified.epistemicLabel).toBe('observed');
    expect(verVerified.colorBand).toBe('Executed verification passed');
    expect(verMissing.epistemicLabel).toBe('unknown');
    expect(verMissing.unknownReason).toBe('missing-evidence');

    // Freshness overlay stays categorical, never consumes measured lens channels, and is never suppressed by lens switches.
    const freshArch = buildFreshnessOverlay(snap, arch.buildings);
    const freshVer = buildFreshnessOverlay(snap, ver.buildings);
    expect(freshArch.consumesMeasuredChannel).toBe(false);
    expect(freshArch.suppressedByLensSwitch).toBe(false);
    expect(freshVer.items.length).toBe(freshArch.items.length);
  });

  it('separates all 6 verbatim RFC2-18 chain values, removes scaffolding on completion without green, and isolates RFC9-56 estimates', () => {
    expect(auditChainVisualSpecs().ok).toBe(true);
    expect(Object.keys(RFC2_18_CHAIN_VISUAL_SPECS)).toHaveLength(6);

    const allSixChainValues: readonly Cap1ChainState[] = [
      'merged',
      'reconciliation-pending',
      'reconciled@eval-1',
      'unsatisfied',
      'contradiction-raised',
      'Unknown(missing-evidence)',
    ];
    const records = [
      { workId: 'w1', targetId: 'bldg:f1', districtId: 'district:cap:cap-core', normalizedWorkState: 'in-progress' as const, reconciliationChainState: allSixChainValues[0]! },
      { workId: 'w2', targetId: 'bldg:f2', districtId: 'district:cap:cap-core', normalizedWorkState: 'merged' as const, reconciliationChainState: allSixChainValues[1]! },
      { workId: 'w3', targetId: 'bldg:f3', districtId: 'district:cap:cap-core', normalizedWorkState: 'merged' as const, reconciliationChainState: allSixChainValues[2]! },
      { workId: 'w4', targetId: 'bldg:f4', districtId: 'district:cap:cap-core', normalizedWorkState: 'closed-unmerged' as const, reconciliationChainState: allSixChainValues[3]! },
      { workId: 'w5', targetId: 'bldg:f5', districtId: 'district:cap:cap-core', normalizedWorkState: 'closed-unmerged' as const, reconciliationChainState: allSixChainValues[4]! },
      { workId: 'w6', targetId: 'bldg:f6', districtId: 'district:cap:cap-core', normalizedWorkState: 'state-undetermined' as const, reconciliationChainState: allSixChainValues[5]! },
    ];

    const snap = makeM2Snapshot();
    const home = projectCity(snap, { viewId: 'home-capability' });
    const prop = compileProposedWork(snap, home, {
      title: 'Estimate touching cap-core',
      items: [{ kind: 'modify-file', path: 'src/core/verified.ts', estimatedDeltaLines: 50 }],
    });

    const overlay = buildWorkConstructionOverlay(records, prop);
    expect(overlay.consumesMeasuredChannel).toBe(false);
    expect(overlay.speculativeEstimateIsolated).toBe(true);
    expect(overlay.items.find((i) => i.workId === 'w1')!.scaffoldingVisible).toBe(true);
    // Completed work (`merged` + `reconciliation-pending`) removes scaffolding without turning green!
    expect(overlay.items.find((i) => i.workId === 'w2')).toMatchObject({
      scaffoldingVisible: false,
      turnsBuildingGreen: false,
    });
    // `state-undetermined` stays distinct from Unknown and absent scaffolding.
    expect(overlay.items.find((i) => i.workId === 'w6')).toMatchObject({
      scaffoldingVisible: false,
      workStateAbsenceMarker: 'state-undetermined',
      tabularWorkColumn: 'state-undetermined',
      tabularChainColumn: 'Unknown(missing-evidence)',
    });
    // All 6 chain categories counted & pairwise-distinct visually.
    expect(Object.values(overlay.countsByChainCategory).every((c) => c === 1)).toBe(true);
  });

  it('allows personal local lenses under VIS-6(a) and fails closed on governed lens promotion lacking VIS-4 adoption or RFC9-46 parity', () => {
    expect(
      registerPersonalLens({
        id: 'my-local-lens',
        name: 'My Churn Focus',
        storageNamespace: '.syzygy/local/',
        description: 'Local-only view',
        channelBindings: { heightChannelId: 'height:loc', colorChannelId: 'color:architecture-role' },
      }),
    ).toMatchObject({ ok: true, scope: 'personal-local', governancePromotionRequired: false });

    const legend = generateLegend('home-capability', 'verification', true);
    const channels = [CHANNEL_REGISTRY['height:verification-evidence']!, CHANNEL_REGISTRY['color:verification-status']!];

    // Missing VIS-4 adoptionRef fails closed.
    expect(
      promoteGovernedLens({
        lensId: 'gov-lens',
        name: 'Governed Lens',
        adoptionRef: null,
        channels,
        generatedLegend: legend,
        tabularEquivalent: { columns: ['path', 'epistemicLabel'], preservesEpistemicAndUnknown: true },
      }),
    ).toMatchObject({ ok: false, status: 'refused-fail-closed' });

    // Missing RFC9-46 tabular equivalent fails closed.
    expect(
      promoteGovernedLens({
        lensId: 'gov-lens',
        name: 'Governed Lens',
        adoptionRef: 'A-700',
        channels,
        generatedLegend: legend,
        tabularEquivalent: null,
      }),
    ).toMatchObject({ ok: false, status: 'refused-fail-closed' });

    // Complete VIS-4 + RFC9-26 + legend + RFC9-46 parity succeeds!
    expect(
      promoteGovernedLens({
        lensId: 'gov-lens',
        name: 'Governed Lens',
        adoptionRef: 'A-700',
        channels,
        generatedLegend: legend,
        tabularEquivalent: { columns: ['path', 'epistemicLabel', 'unknownReason'], preservesEpistemicAndUnknown: true },
      }),
    ).toMatchObject({ ok: true, status: 'promoted' });
  });
});

describe('REQ-orrery-map-surface-008: Scene stamps, RFC2-4 temporal monotonicity, 4 approved-intent states & incompatible proposal refusal', () => {
  it('stamps non-default branches, enforces RFC2-4 monotonic transitions, and projects all 4 approved-intent states distinctly', () => {
    const snap = makeM2Snapshot();
    const header = buildSceneEvaluationHeader(snap.evaluation, {
      scenarioContext: 'base',
      branchName: 'feature/experimental',
      defaultBranchName: 'main',
    });
    expect(header.scenarioContext).toBe('base');
    expect(header.isNonDefaultBranch).toBe(true);
    expect(header.nonDefaultBranchMarker).toContain('feature/experimental');
    expect(header.wallClockDecayDisabled).toBe(true);

    // RFC2-4 monotonic degradation over same snapshot at later asOfInstant passes; unlawful upgrade fails!
    const laterEval = { ...snap.evaluation, asOfInstant: '2026-12-20T10:00:00Z', freshness: 'stale' as const };
    const lawful = checkMonotonicEvaluationTransition(
      snap.evaluation,
      laterEval,
      [{ entityId: 'e1', epistemicLabel: 'observed', freshness: 'fresh' }],
      [{ entityId: 'e1', epistemicLabel: 'observed', freshness: 'stale' }],
    );
    expect(lawful.ok).toBe(true);
    expect(lawful.isTruthFrame).toBe(false);
    expect(lawful.transitionLabel).toContain('not a truth frame');

    const unlawful = checkMonotonicEvaluationTransition(
      snap.evaluation,
      laterEval,
      [{ entityId: 'e1', epistemicLabel: 'unknown', freshness: 'stale' }],
      [{ entityId: 'e1', epistemicLabel: 'observed', freshness: 'fresh' }],
    );
    expect(unlawful.ok).toBe(false);
    expect(unlawful.violations).toHaveLength(2);

    // All 4 approved-intent states in closed context `base`.
    const intent = projectApprovedIntentStates([
      { id: 'i1', label: 'Core Runtime', state: 'present-and-intended', capabilityId: 'cap-core' },
      { id: 'i2', label: 'Shadow Script', state: 'present-and-unintended' },
      { id: 'i3', label: 'Planned Audit', state: 'intended-and-absent', capabilityId: 'cap-audit' },
      { id: 'i4', label: 'Conflicting Auth', state: 'contradicted', capabilityId: 'cap-auth' },
    ]);
    expect(new Set(intent.map((i) => i.renderingTreatment)).size).toBe(4);
    expect(intent.every((i) => i.scenarioContext === 'base' && i.rendersEmptyGround === false)).toBe(true);
    expect(intent[2]).toMatchObject({
      epistemicLabel: 'unknown',
      unknownReason: 'mapping-coverage-absent',
      expandable: true,
    });
    expect(intent[3]).toMatchObject({
      epistemicLabel: 'unknown',
      unknownReason: 'contradicted-pending-adjudication',
    });
  });

  it('refuses incompatible or undeclared-compatibility proposal unions (`incompatible-scenario`), merges compatible pairs deterministically, and compares side-by-side', () => {
    const snap = makeM2Snapshot();
    const home = projectCity(snap, { viewId: 'home-capability' });
    const propA = compileProposedWork(snap, home, {
      id: 'prop-a',
      title: 'Option A',
      exclusivityGroup: 'storage-choice',
      items: [{ kind: 'new-file', path: 'src/core/opt_a.ts', capabilityId: 'cap-core', estimatedLines: 150 }],
    });
    const propB = compileProposedWork(snap, home, {
      id: 'prop-b',
      title: 'Option B',
      exclusivityGroup: 'storage-choice',
      items: [{ kind: 'new-file', path: 'src/core/opt_b.ts', capabilityId: 'cap-core', estimatedLines: 180 }],
    });
    const propC = compileProposedWork(snap, home, {
      id: 'prop-c',
      title: 'Orthogonal Observability',
      exclusivityGroup: 'telemetry-choice',
      items: [{ kind: 'modify-file', path: 'src/core/verified.ts', estimatedDeltaLines: 40 }],
    });

    // Same exclusivityGroup -> incompatible-scenario with N selectable candidate futures!
    const refusedSameGroup = composeProposalScenario(snap, [{ proposal: propA }, { proposal: propB }]);
    expect(refusedSameGroup.ok).toBe(false);
    if (!refusedSameGroup.ok) {
      expect(refusedSameGroup.errorCode).toBe('incompatible-scenario');
      expect(refusedSameGroup.candidateFutures).toHaveLength(2);
    }

    // Different exclusivity groups WITHOUT declared mutual compatibility -> STILL refused!
    const refusedUndeclared = composeProposalScenario(snap, [{ proposal: propA }, { proposal: propC }]);
    expect(refusedUndeclared.ok).toBe(false);

    // Mutually declared compatible pair merges deterministically (order-independent) & stays non-solid!
    const merge1 = composeProposalScenario(snap, [
      { proposal: propA, compatibleWith: ['prop-c'] },
      { proposal: propC, compatibleWith: ['prop-a'] },
    ]);
    const merge2 = composeProposalScenario(snap, [
      { proposal: propC, compatibleWith: ['prop-a'] },
      { proposal: propA, compatibleWith: ['prop-c'] },
    ]);
    expect(merge1.ok && merge2.ok).toBe(true);
    if (merge1.ok && merge2.ok) {
      expect(merge1.mergeDigest).toBe(merge2.mergeDigest);
      expect(merge1.nonSolidAtAllZooms).toBe(true);
      expect(merge1.allowedGreen).toBe(false);
      expect(merge1.baseEvaluationStamp).toContain('rev-m2-001');
    }

    // Side-by-side comparison anchors on shared capability districts.
    const cmp = compareProposalsSideBySide(home, propA, propB);
    expect(cmp.sharedAnchorDistrictIds).toContain('district:cap:cap-core');
    expect(cmp.nonSolidAtAllZooms).toBe(true);
  });
});

describe('REQ-orrery-map-surface-009: Semantic zoom/LOD invariance, full RFC6-22 tuple, permanent unmapped district & RFC9-45 walkthrough gate', () => {
  it('preserves Unknown/proposed across semantic zoom with all 6 RFC2-25 tiers, 3 sibling states, separated secondaries, and permanent unmapped disclaimers', () => {
    // Runtime lock against @syzygy/cap1-core's 6 RENDERING_TIERS.
    const sixTiers: readonly Cap1RenderingTier[] = RENDERING_TIERS;
    expect(sixTiers).toHaveLength(6);

    const snap = makeM2Snapshot();
    const home = projectCity(snap, { viewId: 'home-capability' });
    const coreDist = home.districts.find((d) => d.id === 'district:cap:cap-core')!;
    const prop = compileProposedWork(snap, home, {
      title: 'Proposed Work',
      items: [{ kind: 'new-file', path: 'src/core/new_mod.ts', capabilityId: 'cap-core', estimatedLines: 120 }],
    });

    const bVer = home.buildings.find((b) => b.fileId === 'f-core-verified')!;
    const bUnv = home.buildings.find((b) => b.fileId === 'f-core-unverified')!;
    const bChal = home.buildings.find((b) => b.fileId === 'f-core-challenged')!;
    const bDoc = home.buildings.find((b) => b.fileId === 'f-doc-mapped')!;

    const agg = buildSemanticZoomAggregate(
      coreDist,
      [
        { building: bVer, renderingTier: 'gate-backed', siblingState: 'dismissed-by-decision', normalizedWorkState: 'in-progress', reconciliationChainState: 'merged' },
        { building: bUnv, renderingTier: 'declared-only', secondaryUnknownAnnotations: ['no-currency-bound-declared'], siblingState: 'unadopted-draft', challengePending: true, normalizedWorkState: 'merged', reconciliationChainState: 'reconciliation-pending' },
        { building: bChal, renderingTier: 'asserted-by-worker', secondaryUnknownAnnotations: ['stale-beyond-currency-bound'], siblingState: 'editorial-draft', admittedChallenge: true, normalizedWorkState: 'state-undetermined', reconciliationChainState: 'Unknown(missing-evidence)' },
        { building: { ...bDoc, freshness: 'stale' }, renderingTier: 'reduced-fidelity' },
        { building: { ...bVer, id: 'bldg:f-core-report-fact', fileId: 'f-core-report-fact' }, renderingTier: 'report-fact' },
      ],
      'city',
      prop,
    );

    expect(agg.collapsed).toBe(true);
    expect(agg.collapsedLabel).toContain('Unknown ×2');
    expect(agg.proposedWireframeLabel).toBe('Proposed wireframe ×1');
    expect(agg.rendersSolidForUnknownOrProposed).toBe(false);
    expect(agg.fabricatesUncapturedInteriors).toBe(false);
    expect(agg.sceneScopeFieldsExcluded).toBe(true);
    expect(agg.expandableMemberIds).toHaveLength(5);

    // Primary-only Unknown counts strictly separate from secondary annotations!
    expect(agg.unknownByPrimaryReason['missing-evidence']).toBe(1);
    expect(agg.unknownByPrimaryReason['challenge-suspended']).toBe(1);
    expect(agg.unknownByPrimaryReason['no-currency-bound-declared']).toBeUndefined();
    expect(agg.secondaryUnknownAnnotations['no-currency-bound-declared']).toBe(1);
    expect(agg.secondaryUnknownAnnotations['stale-beyond-currency-bound']).toBe(1);

    // All 6 tiers & all 3 sibling states represented.
    expect(Object.keys(agg.byRenderingTier).sort()).toEqual([...RENDERING_TIERS].sort());
    expect(agg.byRenderingTier.suspended).toBe(1);
    expect(agg.bySiblingState).toEqual({
      'dismissed-by-decision': 1,
      'unadopted-draft': 1,
      'editorial-draft': 1,
    });
    expect(agg.byFreshness.stale).toBe(1);
    expect(agg.challengePendingCount).toBe(1);
    expect(agg.unknownFractionOnMeasuredChannels).toBeGreaterThan(0);

    // Permanent unmapped district & path-derived disclaimer survives lenses, views, and path refactors!
    const unmappedHome = home.buildings.find((b) => b.fileId === 'f-unmapped-code')!;
    expect(unmappedHome.districtId).toBe('district:unmapped');
    expect(unmappedHome.pathDerivedPlacementDisclaimer).toBe('path-derived placement (may move on refactor)');
    expect(unmappedHome.declarationDraftingRoute).toBe('draft:declaration:f-unmapped-code');
    expect(unmappedHome.mappingRuleRoute).toBe('author:mapping-rule:f-unmapped-code');

    const locProj = projectCity(snap, { viewId: 'lines-of-code' });
    const unmappedLoc = locProj.buildings.find((b) => b.fileId === 'f-unmapped-code')!;
    expect(unmappedLoc.pathDerivedPlacementDisclaimer).toBe('path-derived placement (may move on refactor)');
  });

  it('verifies 90%-Unknown grey map legibility and enforces fail-closed RFC9-45 3-artifact walkthrough release gate', () => {
    // 90%-Unknown repo (9 unmapped Unknown files + 1 mapped Observed file).
    const greySnap = makeM2Snapshot({
      capabilities: [{ id: 'cap-core', name: 'Core', declaredBy: 'openspec/specs/core/spec.md' }],
      files: [
        {
          id: 'f-known',
          path: 'src/core/known.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 150,
          sizeBytes: 3000,
          commitCount: 5,
          lastCommitDaysAgo: 2,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-core'],
        },
        ...Array.from({ length: 9 }, (_, i) => ({
          id: `f-unk-${i}`,
          path: `src/unmapped/u${i}.ts`,
          resourceKind: 'code' as const,
          language: 'typescript',
          lineCount: null,
          sizeBytes: 1000,
          commitCount: null,
          lastCommitDaysAgo: null,
          hasPairedTest: null,
          testFileCount: null,
          imports: [],
          capabilityIds: [],
        })),
      ],
    });
    const greyHome = projectCity(greySnap, { viewId: 'home-capability' });
    const legibility = verifyGreyMapLegibility(greyHome);
    expect(legibility.ok, legibility.violations.join('; ')).toBe(true);
    expect(legibility.unknownFraction).toBe(0.9);
    expect(legibility.blockedByClassificationBar).toBe(false);
    expect(legibility.wcagContrastRatio).toBeGreaterThanOrEqual(4.5);

    const builtRecord = buildKernelWalkthroughExecutionRecord({
      recordId: 'rec-wt-01',
      artifactPath: 'records/walkthrough-01.json',
      project: 'proj-m2-grey',
      surface: 'map-3d+tabular',
      participants: [
        { id: 'guest:reader-1', role: 'reader', familiarity: 'new-to-project' },
        { id: 'owner:tze', role: 'judge', familiarity: 'familiar' },
      ],
      captureSubmissionIds: ['cap-wt-01'],
      evaluatedSnapshotRevision: 'rev-m2-001',
      evaluationAsOfInstant: '2026-12-15T11:30:00Z',
      layoutVersion: 'home-v1',
      layoutBaselineDigest: 'sha256:baseline-m2-001',
      scenarioContext: 'base',
      lens: 'architecture',
      declaredFilterNarrowingScope: 'none (full home geography)',
      unknownFraction: 0.9,
      readerFalseBeliefsSupportedByMap: [],
      recordedAt: '2026-12-15T12:00:00Z',
    });
    expect(builtRecord.ok).toBe(true);
    if (!builtRecord.ok) return;
    const validRecord = builtRecord.record;
    const secondRecord = {
      ...validRecord,
      recordId: 'rec-wt-02',
      artifactPath: 'records/walkthrough-02.json',
      project: 'ontological',
      unknownFraction: 0.02,
    };
    const validDecision = {
      judgmentId: 'dec-wt-01',
      artifactPath: 'decisions/walkthrough-01-judgment.md',
      verdict: 'pass' as const,
      attributedJudge: 'owner:tze',
      rationale: 'Reader correctly identified 90% Unknown fraction and resolution routes with zero false beliefs.',
      executionRecordRefs: ['rec-wt-01'],
      scope: 'V0 proving-ground comprehension walkthrough',
      instant: '2026-12-15T12:15:00Z',
      renderedAsProjectObservedEvidence: false as const,
    };
    const verifiedOwners = ['owner:tze'];

    // SEC-5 fail-closed check in buildKernelWalkthroughExecutionRecord (including revision & baseline digest)
    expect(
      buildKernelWalkthroughExecutionRecord({
        ...validRecord,
        declaredFilterNarrowingScope: 'filter ghp_1234567890abcdefghijklmnop',
      }).ok,
    ).toBe(false);
    expect(
      buildKernelWalkthroughExecutionRecord({
        ...validRecord,
        evaluatedSnapshotRevision: 'ghp_1234567890abcdefghijklmnop',
      }).ok,
    ).toBe(false);
    expect(
      buildKernelWalkthroughExecutionRecord({
        ...validRecord,
        layoutBaselineDigest: 'ghp_1234567890abcdefghijklmnop',
      }).ok,
    ).toBe(false);

    // Invalid runtime verdict & non-array readerFalseBeliefsSupportedByMap fail closed as `verdict-unlawful`!
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [validRecord],
        judgment: { ...validDecision, verdict: 'waived' as unknown as 'pass' },
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [{ ...validRecord, readerFalseBeliefsSupportedByMap: null as unknown as string[] }],
        judgment: validDecision,
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });

    // (a) False reader belief supported by the map fails release-blocking trust floor!
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [{ ...validRecord, readerFalseBeliefsSupportedByMap: ['Reader believed unmapped code was tested green'] }],
        judgment: validDecision,
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'trust-floor-failed', gateCleared: false, authorizesRelease: false });

    // (b) Missing attributed judge, unverified self-asserted owner, missing RFC9-45 item 1/2 fields, or bad home fail closed as `verdict-unlawful`!
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [validRecord],
        judgment: { ...validDecision, attributedJudge: '   ' },
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [validRecord],
        judgment: validDecision,
        verifiedOwnerPrincipals: [], // self-asserted `owner:tze` prefix MUST NOT bypass verification!
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [],
        judgment: validDecision,
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [{ ...validRecord, artifactPath: 'decisions/wrong-home.json' }],
        judgment: validDecision,
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [{ ...validRecord, participants: [] }],
        judgment: validDecision,
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [validRecord],
        judgment: { ...validDecision, scope: '   ' },
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [validRecord],
        judgment: { ...validDecision, instant: 'not-an-iso-timestamp' },
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });

    // (c) Multi-record two-subject walkthrough passes AND clearing gate NEVER sets authorizesRelease=true (RFC9-45:276, NG-10)!
    const clearedTwoSubject = validateWalkthroughReleaseGate({
      executionRecords: [validRecord, secondRecord],
      judgment: { ...validDecision, executionRecordRefs: ['rec-wt-01', 'rec-wt-02'] },
      releasePolicy: null,
      verifiedOwnerPrincipals: verifiedOwners,
    });
    expect(clearedTwoSubject).toMatchObject({
      ok: true,
      status: 'gate-cleared',
      gateCleared: true,
      authorizesRelease: false,
      renderedAsProjectObservedEvidence: false,
    });

    // Unreferenced extra execution record fails closed
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [validRecord, secondRecord],
        judgment: validDecision,
        verifiedOwnerPrincipals: verifiedOwners,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });

    // Even with a verified owner release policy in `policies/`, clearing the walkthrough gate NEVER authorizes release (`authorizesRelease: false`).
    const clearedWithPolicy = validateWalkthroughReleaseGate({
      executionRecords: [validRecord],
      judgment: validDecision,
      releasePolicy: {
        policyId: 'pol-rel-v0',
        artifactPath: 'policies/release-v0.md',
        ownerAdoptionRef: 'OWNER-REL-01',
      },
      verifiedOwnerPrincipals: verifiedOwners,
      verifiedOwnerAdoptionRefs: ['OWNER-REL-01'],
    });
    expect(clearedWithPolicy).toMatchObject({ ok: true, gateCleared: true, authorizesRelease: false });

    // Unverified policy ownerAdoptionRef fails closed!
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [validRecord],
        judgment: validDecision,
        releasePolicy: {
          policyId: 'pol-rel-v0',
          artifactPath: 'policies/release-v0.md',
          ownerAdoptionRef: 'UNVERIFIED-REF',
        },
        verifiedOwnerPrincipals: verifiedOwners,
        verifiedOwnerAdoptionRefs: ['OWNER-REL-01'],
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false, authorizesRelease: false });
  });

  it('Verification Rule #6 mutation & M2 adversarial-review regression suite (MF #1..10 & Notes #1..6)', () => {
    const snap = makeM2Snapshot();
    const home = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });

    // MF #1: proposals.ts screens new-capability, input/item metadata & withholds sub-threshold secret-excluded items from hollowBuildings.
    const secretProp = compileProposedWork(snap, home, {
      id: 'prop-ghp_1234567890abcdefghijklmnop',
      title: 'Feature Plan',
      exclusivityGroup: 'postgres://admin:secret@db.internal:5432/prod',
      baseRevision: 'rev-sk-live-secret1234567890123456',
      items: [
        { kind: 'new-file', id: 'item-AKIA1234567890ABCDEF', path: 'config/.env.production', estimatedLines: 50 },
        { kind: 'new-capability', capabilityId: 'ghp_1234567890abcdefghijklmnop', path: 'secrets/.env', estimatedFiles: 2 },
        { kind: 'new-file', path: 'src/core/clean.ts', capabilityId: 'cap-core', language: 'postgres://u:p@h/db', estimatedLines: 100 },
      ],
    });
    const secretPropJson = JSON.stringify(secretProp);
    expect(secretPropJson).not.toContain('ghp_1234567890');
    expect(secretPropJson).not.toContain('postgres://admin:secret');
    expect(secretPropJson).not.toContain('sk-live-secret');
    expect(secretPropJson).not.toContain('AKIA1234567890');
    expect(secretPropJson).not.toContain('.env.production');
    expect(secretProp.hollowBuildings.filter((h) => h.status === 'secret-excluded')).toHaveLength(0);
    expect(secretProp.summaryStats.secretExcludedSealed).toBe(true);
    expect(secretProp.summaryStats.secretExcludedCount).toBeNull();
    // Sub-threshold totalItems must not leak exact secret count (2 secret + 1 clean -> totalItems === 1).
    expect(secretProp.summaryStats.totalItems).toBe(1);

    // MF #2: story.ts, resolver.ts, classifier.ts, sec5-screen.ts (.npmrc/.netrc).
    expect(screenTextFailClosed('../.npmrc:1').ok).toBe(false);
    expect(screenTextFailClosed('read .netrc for token').ok).toBe(false);
    const secretStory = compileStory(snap, home, {
      id: 'story-ghp_1234567890abcdefghijklmnop',
      title: 'Safe Title',
      author: 'AKIA1234567890ABCDEF',
      model: 'postgres://u:p@h/db',
      baseRevision: 'rev-ghp_1234567890abcdefghijklmnop',
      steps: [{ id: 'step-ghp_1234567890abcdefghijklmnop', ref: 'src/core/verified.ts:10' }],
    });
    expect(JSON.stringify(secretStory)).not.toContain('ghp_1234567890');
    expect(JSON.stringify(secretStory)).not.toContain('AKIA1234567890');
    expect(JSON.stringify(secretStory)).not.toContain('postgres://u:p');

    const secretSnap: OrrerySnapshot = {
      ...snap,
      files: [
        ...snap.files,
        {
          id: 'f-leaked-env',
          path: 'config/.env.production',
          resourceKind: 'code',
          language: 'shell',
          lineCount: 10,
          sizeBytes: 200,
          commitCount: 1,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          imports: [],
          capabilityIds: [],
        },
      ],
      secretExclusions: {
        ...snap.secretExclusions,
        excludedPathDigests: [computeExcludedPathDigest('custom/secret.txt')],
      },
    };
    const secretHome = projectCity(secretSnap, { viewId: 'home-capability' });
    const unresolvedSuggest = resolveSourceCoordinate(secretSnap, secretHome, 'config/production');
    expect(JSON.stringify(unresolvedSuggest)).not.toContain('.env.production');
    const malformedDigest = resolveSourceCoordinate(secretSnap, secretHome, 'custom/secret.txt:0');
    expect(malformedDigest.status).toBe('secret-excluded');
    expect(malformedDigest.detail).not.toContain('custom/secret.txt');

    const cov = evaluateClassificationCoverage(secretSnap);
    const sumGaps = cov.unclassifiedByGroup.reduce((acc, g) => acc + g.count, 0);
    expect(cov.unclassifiedCodeFiles).toBe(sumGaps);
    const badRegexRes = validateDomainClassifierSpec({
      id: 'cls-1',
      rules: [{ id: 'r-AKIA1234567890ABCDEF', pathRegex: '[ghp_1234567890abcdefghijklmnop', capabilityIds: ['cap-core'] }],
    });
    expect(badRegexRes.ok).toBe(false);
    if (!badRegexRes.ok) {
      expect(badRegexRes.error).not.toContain('ghp_1234567890');
    }
    const clsApplied = applyDeterministicClassifier(secretSnap, {
      schemaVersion: 'orrery-domain-classifier/1.0',
      id: 'cls-ghp_1234567890abcdefghijklmnop',
      name: 'Test',
      kind: 'deterministic-rules',
      rules: [{ id: 'r-ghp_1234567890abcdefghijklmnop', pathPrefix: 'config/', capabilityIds: ['cap-AKIA1234567890ABCDEF'] }],
    }, { enforceBar: false });
    expect(JSON.stringify(clsApplied.warnings)).not.toContain('ghp_1234567890');
    expect(JSON.stringify(clsApplied.warnings)).not.toContain('AKIA1234567890');
    expect(clsApplied.coverage.classifierId).toBe(SEC5_WITHHELD_PLACEHOLDER);

    // MF #4: drawer-bridge.ts resolves districts & vacant/earned-empty without bogus reference-unresolvable, and locks RFC2-25 tiers.
    const vacantDrawer = buildWhyThisAnswerDrawer(snap, home, 'district:cap:cap-uncovered-empty');
    expect(vacantDrawer.factSet.unknownReasons?.primary).toBe('mapping-coverage-absent');
    const coreDistDrawer = buildWhyThisAnswerDrawer(snap, home, 'district:cap:cap-core');
    expect(coreDistDrawer.factSet.unknownReasons?.primary).not.toBe('reference-unresolvable');
    expect(coreDistDrawer.factSet.evidenceClassification).toBeUndefined();
    const unmappedDrawer = buildWhyThisAnswerDrawer(snap, home, 'bldg:f-unmapped-code');
    expect(unmappedDrawer.factSet.evidenceClassification?.label).toBe('Unknown');
    expect(unmappedDrawer.factSet.evidenceClassification?.tier).toBeUndefined();

    // MF #5: layout.ts tabular parity, analytical plane Unknown preservation & admitted challenge height suspension + Note #6 route.
    const chalBldg = home.buildings.find((b) => b.fileId === 'f-core-challenged')!;
    expect(chalBldg.height).toBe(1.15);
    expect(chalBldg.heightUnknown).toBe(true);
    expect(chalBldg.resolutionRoute).toBe('resolve:challenge:ch-01');
    const chalRow = home.tableRows.find((r) => r.buildingId === chalBldg.id)!;
    expect(chalRow.unknownLabel).toBe('Unknown');
    expect(chalRow.renderingTier).toBe('suspended');
    expect(chalRow.deterministicBasis).toBe('static-ast-hash-mismatch@rev-m2-001');
    expect(chalRow.resolutionRoute).toBe('resolve:challenge:ch-01');
    const locProj = projectCity(snap, { viewId: 'lines-of-code' });
    const unmappedLoc = locProj.buildings.find((b) => b.fileId === 'f-unmapped-code')!;
    expect(unmappedLoc.epistemicLabel).toBe('unknown');
    expect(unmappedLoc.unknownReason).toBe('missing-declaration');

    // MF #6 + Mutation Rule #6: verifyGreyMapLegibility & validateWalkthroughReleaseGate mutations MUST FAIL.
    expect(wcagContrastRatio('invalid-hex', '#f5f2eb')).toBe(0);
    const mutatedGreenProj = {
      ...home,
      buildings: home.buildings.map((b) =>
        b.epistemicLabel === 'unknown'
          ? { ...b, color: '#3a7d5c', heightUnknown: false, colorUnknown: false, renderingTier: undefined }
          : b,
      ),
    };
    expect(verifyGreyMapLegibility(mutatedGreenProj).ok).toBe(false);
    const baseRec = {
      recordId: 'rec-wt-m6',
      artifactPath: 'records/wt.json',
      producer: 'kernel-recorded' as const,
      project: 'proj-m2',
      surface: 'map-3d+tabular',
      participants: [{ id: 'guest:r1', role: 'reader' as const, familiarity: 'new-to-project' as const }],
      captureSubmissionIds: ['cap-m6'],
      evaluatedSnapshotRevision: 'rev-m2-001',
      evaluationAsOfInstant: '2026-12-15T11:30:00Z',
      layoutVersion: 'home-v1',
      layoutBaselineDigest: 'sha256:base-m6',
      scenarioContext: 'base' as const,
      lens: 'architecture',
      declaredFilterNarrowingScope: 'none (full home geography)',
      unknownFraction: 0.9,
      readerFalseBeliefsSupportedByMap: [] as string[],
      recordedAt: '2026-12-15T12:00:00Z',
    };
    const baseDec = {
      judgmentId: 'dec-wt-m6',
      artifactPath: 'decisions/wt.md',
      verdict: 'pass' as const,
      attributedJudge: 'owner:tze',
      rationale: 'Clear grey map.',
      executionRecordRefs: ['rec-wt-m6'],
      scope: 'V0 M6 regression check',
      instant: '2026-12-15T12:05:00Z',
      renderedAsProjectObservedEvidence: false as const,
    };
    const m6Owners = ['owner:tze'];
    // Path traversal, non-owner judge without policy, unverified policy ref, self-supersession & superseded judgment MUST fail closed!
    expect(validateWalkthroughReleaseGate({ executionRecords: [{ ...baseRec, artifactPath: 'records/../decisions/evil.json' }], judgment: baseDec, verifiedOwnerPrincipals: m6Owners }).status).toBe('verdict-unlawful');
    expect(validateWalkthroughReleaseGate({ executionRecords: [{ ...baseRec, artifactPath: 'records/' }], judgment: baseDec, verifiedOwnerPrincipals: m6Owners }).status).toBe('verdict-unlawful');
    expect(validateWalkthroughReleaseGate({ executionRecords: [baseRec], judgment: { ...baseDec, attributedJudge: 'agent:bot' }, verifiedOwnerPrincipals: m6Owners }).status).toBe('verdict-unlawful');
    expect(
      validateWalkthroughReleaseGate({
        executionRecords: [baseRec],
        judgment: { ...baseDec, attributedJudge: 'agent:bot' },
        releasePolicy: {
          policyId: 'pol-del',
          artifactPath: 'policies/del.md',
          ownerAdoptionRef: 'OWNER-DEL-01',
          eligibleJudges: ['agent:bot'],
        },
        verifiedOwnerPrincipals: m6Owners,
        verifiedOwnerAdoptionRefs: ['OWNER-DEL-01'],
      }),
    ).toMatchObject({ status: 'gate-cleared', authorizesRelease: false });
    expect(validateWalkthroughReleaseGate({ executionRecords: [baseRec], judgment: { ...baseDec, supersedesJudgmentId: 'dec-wt-m6' }, verifiedOwnerPrincipals: m6Owners }).status).toBe('verdict-unlawful');
    expect(validateWalkthroughReleaseGate({ executionRecords: [baseRec], judgment: baseDec, verifiedOwnerPrincipals: m6Owners, supersededJudgmentIds: ['dec-wt-m6'] }).status).toBe('verdict-unlawful');

    // MF #7: scenarios.ts backwards asOfInstant, newly established claims, duplicate/skewed proposals, intended-and-absent Unknown label.
    const backwards = checkMonotonicEvaluationTransition(
      { ...snap.evaluation, asOfInstant: '2026-12-15T12:00:00Z' },
      { ...snap.evaluation, asOfInstant: '2026-12-15T10:00:00Z' },
      [],
      [],
    );
    expect(backwards.ok).toBe(false);
    const newlyEstablished = checkMonotonicEvaluationTransition(
      { ...snap.evaluation, asOfInstant: '2026-12-15T10:00:00Z' },
      { ...snap.evaluation, asOfInstant: '2026-12-15T12:00:00Z' },
      [],
      [{ entityId: 'bldg:new', epistemicLabel: 'observed', freshness: 'fresh' }],
    );
    expect(newlyEstablished.ok).toBe(false);
    const propSingle = compileProposedWork(snap, home, {
      id: 'prop-dup',
      title: 'Dup',
      items: [{ kind: 'new-file', path: 'src/core/dup.ts', capabilityId: 'cap-core', estimatedLines: 100 }],
    });
    expect(
      composeProposalScenario(snap, [
        { proposal: propSingle, compatibleWith: ['prop-dup'] },
        { proposal: propSingle, compatibleWith: ['prop-dup'] },
      ]).ok,
    ).toBe(false);
    const intentAbs = projectApprovedIntentStates([{ id: 'i-abs', label: 'Planned Cap', state: 'intended-and-absent' }])[0]!;
    expect(intentAbs.label).toContain('Unknown');
    expect(intentAbs.unknownLabel).toBe('Unknown');

    // MF #8: aggregates.ts vacant capability collapse preserves Unknown & work-overlay.ts rejects bare `reconciled@`.
    const vacantDist = home.districts.find((d) => d.id === 'district:cap:cap-uncovered-empty')!;
    const vacantAgg = buildSemanticZoomAggregate(vacantDist, [], 'city');
    expect(vacantAgg.epistemicCounts.unknown).toBe(1);
    expect(vacantAgg.unknownByPrimaryReason['mapping-coverage-absent']).toBe(1);
    expect(vacantAgg.unknownFractionOnMeasuredChannels).toBe(1);
    expect(vacantAgg.collapsedGeometryKind).toBe('unknown-aggregate-plate');
    expect(vacantAgg.collapsedLabel).toBe('Unknown ×1');
    expect(classifyChainState('reconciled@')).toBe('unknown');
    expect(classifyChainState('reconciled@   ')).toBe('unknown');
    expect(
      buildWorkConstructionOverlay([
        {
          workId: 'w-u',
          targetId: 'bldg:f-core-verified',
          districtId: 'district:cap:cap-core',
          normalizedWorkState: 'state-undetermined',
          reconciliationChainState: 'Unknown(missing-evidence)',
        },
      ]).items[0]!.scaffoldingState,
    ).toBe('state-undetermined');

    // MF #9 & #10 + Mutation Rule #6: role-encodings, label-audit, work-overlay, lens-promotion mutations MUST FAIL!
    const mutatedGreenReg = {
      ...CHANNEL_REGISTRY,
      'color:architecture-role': {
        ...CHANNEL_REGISTRY['color:architecture-role']!,
        paletteStops: [{ label: 'Python', color: '#4b8568' }],
      },
    };
    expect(auditLensChromaInvariance(mutatedGreenReg).ok).toBe(false);
    expect(auditRoleEncodingTable([...RESERVED_ROLE_ENCODINGS, RESERVED_ROLE_ENCODINGS[0]!]).ok).toBe(false);
    const dupChain = {
      ...RFC2_18_CHAIN_VISUAL_SPECS,
      unsatisfied: { ...RFC2_18_CHAIN_VISUAL_SPECS.merged, chainCategory: 'unsatisfied' as const },
    };
    expect(auditChainVisualSpecs(dupChain).ok).toBe(false);
    const figurativeProj = {
      ...home,
      buildings: home.buildings.map((b, i) => (i === 0 ? { ...b, label: 'Magic Engine' } : b)),
    };
    expect(auditProjectionLabels(figurativeProj, snap).ok).toBe(false);
    // Surrogate-pair safe truncation (no lone surrogate -> still passes SEC-5!).
    const emojiTrunc = truncateLabelMarked('🚀🔥🎯✨💡', 4);
    expect(detectUnclassifiableContent(emojiTrunc.display).unclassifiable).toBe(false);
    // Lens promotion fails when legend omits a declared channel!
    const badPromo = promoteGovernedLens({
      lensId: 'lens-bad',
      name: 'Incomplete Legend Lens',
      adoptionRef: 'A-999',
      channels: [CHANNEL_REGISTRY['height:loc']!, CHANNEL_REGISTRY['color:architecture-role']!],
      generatedLegend: {
        viewId: 'home-capability',
        lensId: 'architecture',
        isHomeGeography: true,
        analyticalMarker: null,
        entries: [CHANNEL_REGISTRY['height:loc']!],
      },
      tabularEquivalent: { columns: ['buildingId', 'epistemicLabel'], preservesEpistemicAndUnknown: true },
    });
    expect(badPromo.ok).toBe(false);
  });

  it('syzygy-ebpy.5: budgeted non-release comprehension benchmark generates deterministic banks, blind packets, fail-closed grading, [Inferred] judge tags, and surface-digest cache gates (0 LLM tokens)', () => {
    // 1. Canonical RFC2-24 Unknown reason lock matches @syzygy/cap1-core verbatim (no invented 13th reason).
    expect(CANONICAL_RFC2_24_UNKNOWN_REASONS).toEqual([...UNKNOWN_REASONS]);

    // 2. Deterministic question-bank generation on both mapped and >=90% Unknown snapshots (zero tokens).
    const mappedSnap = makeM2Snapshot();
    const mappedProj = projectCity(mappedSnap, { viewId: 'home-capability', lensId: 'architecture' });
    const bank1 = generateComprehensionQuestionBank(mappedSnap, mappedProj);
    const bank2 = generateComprehensionQuestionBank(mappedSnap, mappedProj);
    expect(bank1).toEqual(bank2);
    expect(bank1.schemaVersion).toBe(COMPREHENSION_BENCHMARK_VERSION);
    expect(bank1.nonReleaseEvaluation).toBe(true);
    expect(bank1.authorizesRelease).toBe(false);
    expect(bank1.satisfiesV0HumanWalkthroughGate).toBe(false);
    expect(bank1.isHighUnknownSubject).toBe(false);
    expect(bank1.questions.length).toBe(12);
    expect(bank1.answerKey.length).toBe(12);

    // High-Unknown (>=90%) superseded snapshot triggers high-Unknown flag + superseded freshness ground truth.
    const highUnknownFiles = Array.from({ length: 10 }, (_, idx) => ({
      id: `file:unk-${idx}`,
      path: `src/unmapped_${idx}.ts`,
      resourceKind: 'code' as const,
      language: 'typescript',
      lineCount: 40 + idx,
      sizeBytes: 1200,
      commitCount: 1,
      lastCommitDaysAgo: 2,
      hasPairedTest: false,
      testFileCount: 0,
      imports: [],
      capabilityIds: [],
      mappingSource: 'unmapped' as const,
    }));
    const highUnknownSnap = makeM2Snapshot({
      projectId: 'proj-high-unknown',
      projectName: 'High Unknown Fixture',
      evaluation: {
        snapshotRevision: 'rev-superseded-99',
        capturedAt: '2026-12-10T00:00:00Z',
        asOfInstant: '2026-12-10T00:00:00Z',
        sourceLabel: 'high-unknown-fixture',
        freshness: 'superseded',
      },
      capabilities: [],
      files: highUnknownFiles,
    });
    const highUnknownProj = projectCity(highUnknownSnap, { viewId: 'home-capability', lensId: 'architecture' });
    const highBank = generateComprehensionQuestionBank(highUnknownSnap, highUnknownProj);
    expect(highBank.isHighUnknownSubject).toBe(true);
    expect(highBank.unknownFraction).toBeGreaterThanOrEqual(0.9);
    expect(highBank.answerKey.find((k) => k.questionId === 'q-unknown-fraction-band')?.expected).toBe('90-100%');
    expect(highBank.answerKey.find((k) => k.questionId === 'q-snapshot-freshness-state')?.expected).toBe('superseded');
    expect(highBank.answerKey.find((k) => k.questionId === 'q-dominant-unknown-reason')?.expected).toBe('missing-declaration');
    // Tied dominant reasons on mappedSnap accept ANY tied maximum reason fairly (NB-4).
    const mappedDomKey = bank1.answerKey.find((k) => k.questionId === 'q-dominant-unknown-reason')!;
    expect(mappedDomKey.acceptedValues).toContain('challenge-suspended');
    expect(mappedDomKey.acceptedValues).toContain('mapping-coverage-absent');

    // BF-5: Snapshot with active + retired + unadopted capabilities counts ONLY active adopted capability districts!
    const mixedCapsSnap = makeM2Snapshot({
      capabilities: [
        { id: 'cap-a', name: 'Active A', declaredBy: 'spec/a.md', adoptionRef: 'A-1' },
        { id: 'cap-b', name: 'Active B', declaredBy: 'spec/b.md', adoptionRef: 'A-1' },
        { id: 'cap-ret', name: 'Retired C', declaredBy: 'spec/c.md', lifecycle: 'retired' },
        { id: 'cap-unad', name: 'Draft D', declaredBy: 'spec/d.md', adoptionState: 'unadopted-draft' },
      ],
      files: [],
    });
    const mixedProj = projectCity(mixedCapsSnap, { viewId: 'home-capability', lensId: 'architecture' });
    const mixedBank = generateComprehensionQuestionBank(mixedCapsSnap, mixedProj);
    const mixedPacket = buildBlindReaderPromptPacket(mixedBank, mixedProj);
    expect(mixedBank.answerKey.find((k) => k.questionId === 'q-declared-cap-count')?.expected).toBe(2);
    expect(mixedPacket.renderedCounts.declaredCapabilityDistricts).toBe(2);
    // BF-5: 0-building + 2-vacant-capability snapshot is 100% Unknown (no 0% vs mapping-coverage-absent contradiction!).
    expect(mixedBank.unknownFraction).toBe(1);
    expect(mixedBank.answerKey.find((k) => k.questionId === 'q-unknown-fraction-band')?.expected).toBe('90-100%');
    expect(mixedBank.answerKey.find((k) => k.questionId === 'q-dominant-unknown-reason')?.expected).toBe('mapping-coverage-absent');

    // BF-5: Non-home analytical view stays 100% consistent between answer key and blind packet (0 === 0).
    const locProj = projectCity(mappedSnap, { viewId: 'lines-of-code' });
    const locBank = generateComprehensionQuestionBank(mappedSnap, locProj);
    const locPacket = buildBlindReaderPromptPacket(locBank, locProj);
    expect(locBank.answerKey.find((k) => k.questionId === 'q-declared-cap-count')?.expected).toBe(
      locPacket.renderedCounts.declaredCapabilityDistricts,
    );

    // Snapshot / projection & bank / projection mismatches fail closed (BF-5).
    expect(() => generateComprehensionQuestionBank(mappedSnap, highUnknownProj)).toThrow(/revision mismatch/iu);
    expect(() => buildBlindReaderPromptPacket(bank1, locProj)).toThrow(/mismatch/iu);

    // 3. Blind-reader packet omits source code, authoring context (0 RFC citations), and answer key; SEC-5 screens all fields; explicit marked truncation!
    const secretNameSnap = makeM2Snapshot({
      projectName: 'Secret ghp_1234567890abcdefghijklmnop Proj',
      evaluation: highUnknownSnap.evaluation,
      capabilities: [],
      files: highUnknownFiles,
    });
    const secretNameProj = projectCity(secretNameSnap, { viewId: 'home-capability', lensId: 'architecture' });
    const secretNameBank = generateComprehensionQuestionBank(secretNameSnap, secretNameProj);
    const secretNamePacket = buildBlindReaderPromptPacket(
      secretNameBank,
      secretNameProj,
      [{ label: 'ghp_1234567890abcdefghijklmnop.png', kind: 'screenshot-png', relativePath: 'home.png', sha256: 'a'.repeat(64) }],
      3,
    );
    expect(JSON.stringify(secretNameBank)).not.toContain('ghp_1234567890abcdefghijklmnop');
    expect(JSON.stringify(secretNamePacket)).not.toContain('ghp_1234567890abcdefghijklmnop');
    expect(secretNamePacket.tabularTruncation).toEqual({
      totalRowCount: 10,
      returnedRowCount: 3,
      truncated: true,
      omittedRowCount: 7,
    });
    expect(secretNamePacket.tabularRows[0]?.unknownLabel).toBe('Unknown');
    expect(secretNamePacket.hiddenItems).toEqual(secretNameProj.hiddenItems);

    const packet = buildBlindReaderPromptPacket(highBank, highUnknownProj, [
      { label: '3D PNG', kind: 'screenshot-png', relativePath: 'home.png', sha256: 'a'.repeat(64) },
    ]);
    expect(packet.containsSourceCode).toBe(false);
    expect(packet.containsAuthoringContext).toBe(false);
    expect(packet.containsAnswerKey).toBe(false);
    expect(packet.nonReleaseEvaluation).toBe(true);
    expect(packet.freshness).toBe('superseded');
    expect(packet.renderedCounts.unmappedCodeBuildings).toBe(10);
    expect(packet.roleLegendSummary.length).toBe(RESERVED_ROLE_ENCODINGS.length);
    const packetJson = JSON.stringify(packet);
    expect(packetJson).not.toContain('answerKey');
    expect(packetJson).not.toContain('groundingBasis');
    // BF-5: No internal RFC/VIS/SEC clause citations leaked in legendSummary or roleLegendSummary!
    expect(JSON.stringify(packet.legendSummary)).not.toMatch(/\b(?:RFC\d+-\d+|VIS-\d+|SEC-\d+)\b/u);
    expect(JSON.stringify(packet.roleLegendSummary)).not.toMatch(/\b(?:RFC\d+-\d+|VIS-\d+|SEC-\d+)\b/u);

    // 4. Mechanical grader passes exact honest answers and NEVER sets authorizesRelease or human walkthrough gate.
    const perfectResponses: BlindReaderAnswer[] = highBank.answerKey.map((k) => ({
      questionId: k.questionId,
      answer: k.expected,
      explanation: 'Observed from rendered legend and tabular view.',
    }));
    const passReport = gradeComprehensionResponses(highBank, perfectResponses);
    expect(passReport.ok).toBe(true);
    expect(passReport.passed).toBe(true);
    expect(passReport.scoreRatio).toBe(1);
    expect(passReport.falseBeliefCount).toBe(0);
    expect(passReport.nonReleaseEvaluation).toBe(true);
    expect(passReport.authorizesRelease).toBe(false);
    expect(passReport.satisfiesV0HumanWalkthroughGate).toBe(false);
    expect(passReport.mechanicalGradeEpistemicLabel).toBe('observed');

    // 5. Fails closed on EVERY false-belief trap individually!
    const trapQuestions = highBank.questions.filter((q) => q.isFalseBeliefTrap);
    expect(trapQuestions.length).toBeGreaterThanOrEqual(8);
    for (const trap of trapQuestions) {
      const key = highBank.answerKey.find((k) => k.questionId === trap.id)!;
      const wrongAnswer =
        trap.answerKind === 'boolean'
          ? !Boolean(key.expected)
          : trap.answerKind === 'integer'
            ? Number(key.expected) + 1
            : trap.choices?.find((c) => c !== key.expected) ?? 'wrong-choice';
      const mutated = perfectResponses.map((r) => (r.questionId === trap.id ? { ...r, answer: wrongAnswer } : r));
      const trapReport = gradeComprehensionResponses(highBank, mutated);
      expect(trapReport.ok, `Trap ${trap.id} must fail closed`).toBe(false);
      expect(trapReport.passed, `Trap ${trap.id} must not pass`).toBe(false);
      expect(trapReport.falseBeliefCount).toBeGreaterThanOrEqual(1);
      expect(trapReport.authorizesRelease).toBe(false);
      expect(trapReport.satisfiesV0HumanWalkthroughGate).toBe(false);
    }

    // 6. JS empty-string / boolean-to-zero coercion guard + duplicates + unrecognized IDs + empty bank + BF-2 SEC-5 & non-string safety!
    const emptyStringOnZero = perfectResponses.map((r) =>
      r.questionId === 'q-declared-cap-count' ? { ...r, answer: '' } : r,
    );
    expect(gradeComprehensionResponses(highBank, emptyStringOnZero).results.find((r) => r.questionId === 'q-declared-cap-count')?.passed).toBe(false);
    const boolFalseOnZero = perfectResponses.map((r) =>
      r.questionId === 'q-vacant-spec-count' ? { ...r, answer: false } : r,
    );
    expect(gradeComprehensionResponses(highBank, boolFalseOnZero).results.find((r) => r.questionId === 'q-vacant-spec-count')?.passed).toBe(false);
    const dupReport = gradeComprehensionResponses(highBank, [...perfectResponses, perfectResponses[0]!]);
    expect(dupReport.ok).toBe(false);
    expect(dupReport.failures.some((f) => f.includes('Duplicate reader response'))).toBe(true);
    const unknownIdReport = gradeComprehensionResponses(highBank, [...perfectResponses, { questionId: 'q-bogus', answer: 1 }]);
    expect(unknownIdReport.ok).toBe(false);
    expect(unknownIdReport.failures.some((f) => f.includes('Unrecognized reader response'))).toBe(true);
    const emptyBankReport = gradeComprehensionResponses({ ...highBank, questions: [], answerKey: [] }, [], { minAccuracyBar: 0 });
    expect(emptyBankReport.ok).toBe(false);

    // BF-2: Secret in resp.answer, secret in questionId, and non-string explanation NEVER leak or throw TypeError!
    const secretInAnswer = gradeComprehensionResponses(
      highBank,
      perfectResponses.map((r) =>
        r.questionId === 'q-unknown-fraction-band' ? { ...r, answer: 'ghp_1234567890abcdefghijklmnop' } : r,
      ),
    );
    expect(secretInAnswer.ok).toBe(false);
    expect(JSON.stringify(secretInAnswer)).not.toContain('ghp_1234567890abcdefghijklmnop');
    expect(secretInAnswer.results.find((r) => r.questionId === 'q-unknown-fraction-band')?.observed).toBe(SEC5_WITHHELD_PLACEHOLDER);

    const secretInQid = gradeComprehensionResponses(highBank, [
      ...perfectResponses,
      { questionId: 'ghp_1234567890abcdefghijklmnop', answer: 1 },
    ]);
    expect(secretInQid.ok).toBe(false);
    expect(JSON.stringify(secretInQid)).not.toContain('ghp_1234567890abcdefghijklmnop');

    const nonStringExpl = gradeComprehensionResponses(
      highBank,
      perfectResponses.map((r, i) =>
        i === 0 ? ({ ...r, explanation: ['array', 'not', 'string'] } as unknown as BlindReaderAnswer) : r,
      ),
    );
    expect(nonStringExpl.ok).toBe(false);
    expect(nonStringExpl.failures.some((f) => f.includes('Malformed non-string reader explanation'))).toBe(true);

    const sec5ReaderReport = gradeComprehensionResponses(
      highBank,
      perfectResponses.map((r, i) => (i === 0 ? { ...r, explanation: 'Token ghp_1234567890abcdefghijklmnop leaked' } : r)),
    );
    expect(sec5ReaderReport.ok).toBe(false);
    expect(sec5ReaderReport.failures.some((f) => f.includes('SEC-5 fail-closed'))).toBe(true);

    // 7. Optional LLM judge is strictly tagged [Inferred], never Observed/release-authorizing, and fails closed on false beliefs, secrets, or malformed types.
    const withCleanJudge = gradeComprehensionResponses(highBank, perfectResponses, {
      llmJudgeAssessment: {
        judgeModel: 'mock-judge-v1',
        declaredProviderId: 'declared-local-llm',
        summary: 'Explanations consistently distinguish Unknown from Observed.',
        detectedFalseBeliefs: [],
        evaluatedAt: '2026-12-15T12:00:00Z',
      },
    });
    expect(withCleanJudge.ok).toBe(true);
    expect(withCleanJudge.llmJudgeAssessment).toMatchObject({
      epistemicLabel: 'inferred',
      epistemicTag: '[Inferred]',
      renderedAsProjectObservedEvidence: false,
      authorizesRelease: false,
      satisfiesV0HumanWalkthroughGate: false,
    });
    expect(withCleanJudge.llmJudgeAssessment?.summary.startsWith('[Inferred] ')).toBe(true);

    const withJudgeFalseBelief = gradeComprehensionResponses(highBank, perfectResponses, {
      llmJudgeAssessment: {
        judgeModel: 'mock-judge-v1',
        declaredProviderId: 'declared-local-llm',
        summary: 'Reader explanation claimed wireframes were deployed code.',
        detectedFalseBeliefs: ['Conflated speculative wireframe with observed module'],
        evaluatedAt: '2026-12-15T12:00:00Z',
      },
    });
    expect(withJudgeFalseBelief.ok).toBe(false);
    expect(withJudgeFalseBelief.falseBeliefCount).toBe(1);
    expect(withJudgeFalseBelief.falseBeliefs[0]).toContain('[llm-judge][Inferred]');

    const withJudgeSecret = gradeComprehensionResponses(highBank, perfectResponses, {
      llmJudgeAssessment: {
        judgeModel: 'ghp_1234567890abcdefghijklmnop',
        declaredProviderId: 'declared-local-llm',
        summary: 'Leaked ghp_1234567890abcdefghijklmnop',
        detectedFalseBeliefs: [],
        evaluatedAt: '2026-12-15T12:00:00Z',
      },
    });
    expect(withJudgeSecret.ok).toBe(false);
    expect(withJudgeSecret.llmJudgeAssessment?.summary).toBe(`[Inferred] ${SEC5_WITHHELD_PLACEHOLDER}`);
    expect(JSON.stringify(withJudgeSecret)).not.toContain('ghp_1234567890abcdefghijklmnop');

    // 8. Presentation surface-digest cache gate + hard budget cap (<= 4 calls) + BF-4 cross-profile & forged cache rejection!
    const d1 = computePresentationSurfaceDigest([
      { path: 'b.ts', content: 'beta' },
      { path: 'a.ts', content: 'alpha' },
    ]);
    const d2 = computePresentationSurfaceDigest([
      { path: 'a.ts', content: 'alpha' },
      { path: 'b.ts', content: 'beta' },
    ]);
    const d3 = computePresentationSurfaceDigest([
      { path: 'a.ts', content: 'alpha!' },
      { path: 'b.ts', content: 'beta' },
    ]);
    expect(d1).toBe(d2);
    expect(d3).not.toBe(d1);

    const cacheKey = buildBenchmarkCacheKey({
      surfaceDigest: d1,
      snapshotRevision: highBank.snapshotRevision,
      projectId: highBank.projectId,
      questionBankDigest: highBank.questionBankDigest,
      projectionDigest: highUnknownProj.projectionDigest,
      executionProfile: 'mode=llm;judge=true;shots=false;provider=p1;model=m1',
    });
    const dryRunKey = buildBenchmarkCacheKey({
      surfaceDigest: d1,
      snapshotRevision: highBank.snapshotRevision,
      projectId: highBank.projectId,
      questionBankDigest: highBank.questionBankDigest,
      projectionDigest: highUnknownProj.projectionDigest,
      executionProfile: 'mode=dry-run;judge=false;shots=false',
    });
    expect(dryRunKey.compositeKey).not.toBe(cacheKey.compositeKey);

    const validEntry: BenchmarkCacheEntry = {
      key: cacheKey,
      recordedAt: '2026-12-15T12:00:00Z',
      modelCallsUsed: 2,
      report: withCleanJudge,
    };
    const hitGate = evaluateBenchmarkCacheGate({ key: cacheKey, cachedEntry: validEntry });
    expect(hitGate.ok).toBe(true);
    expect(hitGate.cacheHit).toBe(true);
    expect(hitGate.shouldRun).toBe(false);
    if (hitGate.ok && !hitGate.shouldRun) {
      expect(hitGate.modelCallsBudget).toBe(0);
    }

    const forceGate = evaluateBenchmarkCacheGate({ key: cacheKey, cachedEntry: validEntry, force: true, maxModelCalls: 2 });
    expect(forceGate.ok).toBe(true);
    expect(forceGate.cacheHit).toBe(false);
    expect(forceGate.shouldRun).toBe(true);

    const changedSurfaceKey = buildBenchmarkCacheKey({
      surfaceDigest: d3,
      snapshotRevision: highBank.snapshotRevision,
      projectId: highBank.projectId,
      questionBankDigest: highBank.questionBankDigest,
      projectionDigest: highUnknownProj.projectionDigest,
      executionProfile: cacheKey.executionProfile,
    });
    const missGate = evaluateBenchmarkCacheGate({ key: changedSurfaceKey, cachedEntry: validEntry });
    expect(missGate.ok).toBe(true);
    expect(missGate.cacheHit).toBe(false);
    expect(missGate.shouldRun).toBe(true);

    // BF-4: Tampered cache entries (forged release auth, forged llmJudgeAssessment, secret in cache, modelCallsUsed > 4, ok/falseBelief mismatch) ALL rejected!
    const forgedCandidates = [
      { ...validEntry, report: { ...validEntry.report, authorizesRelease: true } },
      { ...validEntry, modelCallsUsed: 999 },
      { ...validEntry, report: { ...validEntry.report, falseBeliefCount: 5, ok: true, passed: true } },
      {
        ...validEntry,
        report: {
          ...validEntry.report,
          llmJudgeAssessment: {
            ...withCleanJudge.llmJudgeAssessment!,
            epistemicLabel: 'observed',
            renderedAsProjectObservedEvidence: true,
            authorizesRelease: true,
            satisfiesV0HumanWalkthroughGate: true,
          },
        },
      },
      {
        ...validEntry,
        report: {
          ...validEntry.report,
          llmJudgeAssessment: {
            ...withCleanJudge.llmJudgeAssessment!,
            summary: '[Inferred] ghp_1234567890abcdefghijklmnop',
          },
        },
      },
    ] as unknown as BenchmarkCacheEntry[];
    for (const forged of forgedCandidates) {
      const gateRes = evaluateBenchmarkCacheGate({ key: cacheKey, cachedEntry: forged });
      expect(gateRes.ok).toBe(true);
      expect(gateRes.cacheHit).toBe(false);
      expect(gateRes.shouldRun).toBe(true);
    }

    // Budget cap fail-closed (> 4, < 0, non-integer).
    expect(evaluateBenchmarkCacheGate({ key: cacheKey, maxModelCalls: MAX_BENCHMARK_MODEL_CALLS_CAP + 1 }).ok).toBe(false);
    expect(evaluateBenchmarkCacheGate({ key: cacheKey, maxModelCalls: -1 }).ok).toBe(false);
    expect(evaluateBenchmarkCacheGate({ key: cacheKey, maxModelCalls: 2.5 }).ok).toBe(false);
  });
});
