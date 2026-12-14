import { describe, expect, it } from 'vitest';
import { EXPLANATION_CLASSES, RENDERING_TIERS } from '@syzygy/cap1-core';
import {
  CHANNEL_REGISTRY,
  MAP_SNAPSHOT_SCHEMA,
  MAP_SURFACE_API_NAME,
  RESERVED_ROLE_ENCODINGS,
  RFC2_18_CHAIN_VISUAL_SPECS,
  SEC5_WITHHELD_PLACEHOLDER,
  auditChainVisualSpecs,
  auditLensChromaInvariance,
  auditProjectionLabels,
  auditRoleEncodingTable,
  buildExplainThisEncoding,
  buildFreshnessOverlay,
  buildSceneEvaluationHeader,
  buildSemanticZoomAggregate,
  buildWhyThisAnswerDrawer,
  buildWorkConstructionOverlay,
  checkMonotonicEvaluationTransition,
  compareProposalsSideBySide,
  compileProposedWork,
  compileStory,
  composeProposalScenario,
  computeViewTransition,
  detectUnclassifiableContent,
  evaluateClassificationCoverage,
  evaluateInferredProviderAvailability,
  formatSealedSecretDisclosure,
  generateLegend,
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
  validateWalkthroughReleaseGate,
  verifyGreyMapLegibility,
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
        { building: bVer, renderingTier: 'report-fact' },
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

    const validRecord = {
      recordId: 'rec-wt-01',
      artifactPath: 'records/walkthrough-01.json',
      producer: 'kernel-recorded' as const,
      evaluatedSnapshotRevision: 'rev-m2-001',
      unknownFraction: 0.9,
      readerFalseBeliefsSupportedByMap: [] as string[],
      recordedAt: '2026-12-15T12:00:00Z',
    };
    const validDecision = {
      judgmentId: 'dec-wt-01',
      artifactPath: 'decisions/walkthrough-01-judgment.md',
      verdict: 'pass' as const,
      attributedJudge: 'owner:tze',
      rationale: 'Reader correctly identified 90% Unknown fraction and resolution routes with zero false beliefs.',
      executionRecordRef: 'rec-wt-01',
      renderedAsProjectObservedEvidence: false as const,
    };

    // (a) False reader belief supported by the map fails release-blocking trust floor!
    expect(
      validateWalkthroughReleaseGate({
        executionRecord: { ...validRecord, readerFalseBeliefsSupportedByMap: ['Reader believed unmapped code was tested green'] },
        judgment: validDecision,
      }),
    ).toMatchObject({ ok: false, status: 'trust-floor-failed', gateCleared: false, authorizesRelease: false });

    // (b) Missing attributed judge, rationale, or execution record fails closed as `verdict-unlawful`!
    expect(
      validateWalkthroughReleaseGate({
        executionRecord: validRecord,
        judgment: { ...validDecision, attributedJudge: '   ' },
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecord: null,
        judgment: validDecision,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false });
    expect(
      validateWalkthroughReleaseGate({
        executionRecord: { ...validRecord, artifactPath: 'decisions/wrong-home.json' },
        judgment: validDecision,
      }),
    ).toMatchObject({ ok: false, status: 'verdict-unlawful', gateCleared: false });

    // (c) Lawful pass clears gate WITHOUT self-authorizing release absent owner VIS-4 Class-4 policy in `policies/`.
    const clearedNoRelease = validateWalkthroughReleaseGate({
      executionRecord: validRecord,
      judgment: validDecision,
      releasePolicy: null,
    });
    expect(clearedNoRelease).toMatchObject({
      ok: true,
      status: 'gate-cleared',
      gateCleared: true,
      authorizesRelease: false,
      renderedAsProjectObservedEvidence: false,
    });

    // With explicit owner VIS-4 Class-4 release policy in `policies/`:
    const clearedWithPolicy = validateWalkthroughReleaseGate({
      executionRecord: validRecord,
      judgment: validDecision,
      releasePolicy: {
        policyId: 'pol-rel-v0',
        artifactPath: 'policies/release-v0.md',
        ownerAuthorizedRelease: true,
        ownerAdoptionRef: 'OWNER-REL-01',
      },
    });
    expect(clearedWithPolicy).toMatchObject({ ok: true, gateCleared: true, authorizesRelease: true });
  });
});
