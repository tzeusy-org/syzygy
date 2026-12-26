import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  applyDeterministicClassifier,
  captureLayoutBaseline,
  captureTimelapseGridLock,
  classifyObservedFileRole,
  compileProposedWork,
  compileStory,
  computeExcludedPathDigest,
  computeViewTransition,
  deriveObservedCrateOrGroup,
  evaluateClassificationCoverage,
  generateLegend,
  isIgnoredObserverPath,
  languageForObservedPath,
  matchPathGlob,
  parseRustSourceLocation,
  parseSourceRef,
  parseStoryShorthand,
  projectCity,
  requireRegisteredChannel,
  resolveSourceCoordinate,
  sha256Hex,
  validateDomainClassifierSpec,
  validateProposedWorkInput,
  vaultGroupForObservedPath,
  type OrrerySnapshot,
} from './index.js';

const TEST_SALT = 'eval-salt-abc1234';

function makeSnapshot(overrides?: Partial<OrrerySnapshot>): OrrerySnapshot {
  return {
    schemaVersion: 'orrery-snapshot/1.0',
    projectId: 'demo-proj',
    projectName: 'Demo Project',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'abc1234',
      capturedAt: '2026-12-14T00:00:00Z',
      asOfInstant: '2026-12-14T00:00:00Z',
      sourceLabel: 'synthetic-fixture',
      freshness: 'fresh',
      gitHistoryFidelity: 'first-parent-no-renames',
    },
    capabilities: [
      { id: 'cap-auth', name: 'Authentication', declaredBy: 'openspec/specs/auth/spec.md', dependsOn: ['cap-core'] },
      { id: 'cap-core', name: 'Core Engine', declaredBy: 'openspec/specs/core/spec.md' },
      { id: 'cap-billing', name: 'Billing', declaredBy: 'openspec/specs/billing/spec.md', dependsOn: ['cap-auth'] },
      { id: 'cap-vacant', name: 'Unbuilt Search', declaredBy: 'openspec/specs/search/spec.md', unbuilt: true },
    ],
    files: [
      {
        id: 'f-auth-entry',
        path: 'src/auth/login.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 240,
        sizeBytes: 7200,
        commitCount: 14,
        lastCommitDaysAgo: 3,
        hasPairedTest: true,
        testFileCount: 2,
        testLinkage: 'direct-import',
        imports: ['src/core/session.ts', 'src/shared/logger.ts'],
        capabilityIds: ['cap-auth'],
        crateOrGroup: 'src/auth',
      },
      {
        id: 'f-core-session',
        path: 'src/core/session.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 960,
        sizeBytes: 28400,
        commitCount: 22,
        lastCommitDaysAgo: 45,
        hasPairedTest: true,
        testFileCount: 3,
        testLinkage: 'direct-import',
        imports: ['src/shared/logger.ts'],
        capabilityIds: ['cap-core'],
        crateOrGroup: 'src/core',
      },
      {
        id: 'f-billing-inv',
        path: 'src/billing/invoice.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 85,
        sizeBytes: 2500,
        commitCount: 2,
        lastCommitDaysAgo: 10,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: ['src/auth/login.ts'],
        capabilityIds: ['cap-billing'],
        crateOrGroup: 'src/billing',
      },
      {
        id: 'f-shared-log',
        path: 'src/shared/logger.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 110,
        sizeBytes: 3100,
        commitCount: 8,
        lastCommitDaysAgo: 60,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'crate-tested',
        imports: [],
        capabilityIds: ['cap-auth', 'cap-core'],
        declaredPlacements: ['shared-infrastructure'],
        crateOrGroup: 'src/shared',
      },
      {
        id: 'f-shared-undecl',
        path: 'src/shared/format.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 55,
        sizeBytes: 1500,
        commitCount: 3,
        lastCommitDaysAgo: 20,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'stem-paired',
        imports: [],
        capabilityIds: ['cap-auth', 'cap-billing'],
        crateOrGroup: 'src/shared',
      },
      {
        id: 'f-shared-conflict',
        path: 'src/shared/conflict.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 70,
        sizeBytes: 1900,
        commitCount: 1,
        lastCommitDaysAgo: 12,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: [],
        capabilityIds: ['cap-auth', 'cap-core'],
        declaredPlacements: ['cap-auth', 'cap-core'],
        crateOrGroup: 'src/shared',
      },
      {
        id: 'f-unmapped',
        path: 'src/legacy/orphan.py',
        resourceKind: 'code',
        language: 'python',
        lineCount: null,
        sizeBytes: 980,
        commitCount: null,
        lastCommitDaysAgo: null,
        hasPairedTest: null,
        testFileCount: null,
        testLinkage: 'unknown',
        imports: [],
        capabilityIds: [],
        crateOrGroup: 'src/legacy',
      },
      {
        id: 'f-doc',
        path: 'docs/architecture.md',
        resourceKind: 'doc',
        language: 'markdown',
        lineCount: 190,
        sizeBytes: 6100,
        commitCount: 5,
        lastCommitDaysAgo: 7,
        hasPairedTest: null,
        testFileCount: null,
        imports: [],
        capabilityIds: [],
        crateOrGroup: 'docs',
      },
      {
        id: 'f-vault',
        path: 'fixtures/w3c-conformance',
        resourceKind: 'vault',
        language: 'turtle',
        lineCount: null,
        sizeBytes: 164000,
        commitCount: 1,
        lastCommitDaysAgo: 10,
        hasPairedTest: null,
        testFileCount: null,
        imports: [],
        capabilityIds: [],
        vaultMemberCount: 431,
        vaultCategory: 'conformance-fixtures',
        crateOrGroup: 'fixtures',
      },
    ],
    secretExclusions: {
      sealedZoneCount: 3,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: false,
      excludedPathSalt: TEST_SALT,
      excludedPathDigests: [computeExcludedPathDigest('config/private-token.txt', TEST_SALT)],
    },
    ...overrides,
  };
}

describe('@syzygy/orrery-core pure invariants', () => {
  it('matches node:crypto SHA-256 across empty, ASCII, multi-block, and UTF-8 inputs', () => {
    for (const sample of ['', 'abc', 'a'.repeat(200), 'Orrery — 3D city 🌍 file:line_number']) {
      const expected = createHash('sha256').update(sample, 'utf8').digest('hex');
      expect(sha256Hex(sample)).toBe(expected);
    }
  });

  it('fails closed on unregistered channels and generates complete registry legends (RFC9-26)', () => {
    expect(() => requireRegisteredChannel('height:unregistered')).toThrow(/RFC9-26 fail-closed/u);
    const homeLegend = generateLegend('home-capability', 'architecture', true);
    expect(homeLegend.isHomeGeography).toBe(true);
    expect(homeLegend.analyticalMarker).toBeNull();
    expect(homeLegend.entries.map((e) => e.channel)).toEqual([
      'height',
      'color',
      'proximity',
      'edge-positional-state',
      'resource-kind',
      'unknown',
    ]);

    const locLegend = generateLegend('lines-of-code', null, false);
    expect(locLegend.isHomeGeography).toBe(false);
    expect(locLegend.analyticalMarker).toContain('Analytical plane');
    expect(locLegend.entries.map((e) => e.id)).not.toContain('resource-kind:civic-docs');
  });

  it('produces identical coordinates and projectionDigest regardless of declaration/file input order (RFC9-14, RFC9-15(b))', () => {
    const snapA = makeSnapshot();
    const snapB = makeSnapshot({
      capabilities: [...snapA.capabilities].reverse(),
      files: [...snapA.files].reverse().map((f) => ({
        ...f,
        imports: [...f.imports].reverse(),
        capabilityIds: [...f.capabilityIds].reverse(),
      })),
    });

    for (const viewId of ['home-capability', 'lines-of-code', 'code-maturity', 'dependency-cluster', 'directory-anatomy'] as const) {
      const projA = projectCity(snapA, { viewId });
      const projB = projectCity(snapB, { viewId });
      expect(projA.projectionDigest).toBe(projB.projectionDigest);
      expect(projA.buildings.map((b) => [b.id, b.x, b.z, b.height, b.color])).toEqual(
        projB.buildings.map((b) => [b.id, b.x, b.z, b.height, b.color]),
      );
    }
  });

  it('preserves EVERY baseline district & building coordinate under large appends, earlier-sorting intra-district inserts, and Annex overflow (RFC9-15, RFC9-17, V3)', () => {
    const snap1 = makeSnapshot();
    const proj1 = projectCity(snap1, { viewId: 'home-capability' });
    const baseline = captureLayoutBaseline(proj1);

    // Append (a) a huge 14-file new capability (would have blown old global maxWidth pitch!),
    // (b) 4 new files into cap-auth sorting alphabetically BEFORE login.ts (would have reflowed + overflowed old layout!).
    const extraAuthFiles = Array.from({ length: 4 }, (_, i) => ({
      id: `f-auth-aaa-${i}`,
      path: `src/auth/aaa_${i}.ts`,
      resourceKind: 'code' as const,
      language: 'typescript',
      lineCount: 90 + i * 20,
      sizeBytes: 2400,
      commitCount: 3,
      lastCommitDaysAgo: 2,
      hasPairedTest: true,
      testFileCount: 1,
      imports: [],
      capabilityIds: ['cap-auth'],
    }));
    const bigAnalyticsFiles = Array.from({ length: 14 }, (_, i) => ({
      id: `f-analytics-${i}`,
      path: `src/analytics/mod_${String(i).padStart(2, '0')}.ts`,
      resourceKind: 'code' as const,
      language: 'typescript',
      lineCount: 150,
      sizeBytes: 4000,
      commitCount: 2,
      lastCommitDaysAgo: 4,
      hasPairedTest: true,
      testFileCount: 1,
      imports: [],
      capabilityIds: ['cap-00-analytics'],
    }));

    const snap2 = makeSnapshot({
      capabilities: [
        { id: 'cap-00-analytics', name: 'Big Analytics', declaredBy: 'openspec/specs/analytics/spec.md' },
        ...snap1.capabilities,
      ],
      files: [...extraAuthFiles, ...snap1.files, ...bigAnalyticsFiles],
    });
    const proj2 = projectCity(snap2, { viewId: 'home-capability', layoutBaseline: baseline });

    // Every single building from proj1 MUST remain at exact (x, z)!
    const beforeCoords = new Map(proj1.buildings.map((b) => [b.id, [b.x, b.z]]));
    for (const [id, [x, z]] of beforeCoords) {
      const after = proj2.buildings.find((b) => b.id === id);
      expect(after, id).toBeDefined();
      expect([after!.x, after!.z], id).toEqual([x, z]);
    }
    // Overflow of cap-auth spawns an outer-frontier Annex Block without moving any neighbor (RFC9-17).
    expect(proj2.districts.some((d) => d.id === 'district:cap:cap-auth#annex-1' && d.annexOf === 'district:cap:cap-auth')).toBe(true);
    expect(proj2.buildings.filter((b) => b.capabilityIds.includes('cap-00-analytics'))).toHaveLength(14);
  });

  it('re-skins height and color on lens switch in Home Geography without moving any building and uses non-green structural maturity (RFC9-12, VIS-2, V5)', () => {
    const snap = makeSnapshot();
    const arch = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const maturity = projectCity(snap, { viewId: 'home-capability', lensId: 'maturity' });

    expect(arch.buildings.map((b) => [b.id, b.x, b.z, b.width, b.depth])).toEqual(
      maturity.buildings.map((b) => [b.id, b.x, b.z, b.width, b.depth]),
    );
    const billingMaturity = maturity.buildings.find((b) => b.path === 'src/billing/invoice.ts')!;
    expect(billingMaturity.epistemicLabel).toBe('unknown');
    expect(billingMaturity.unknownReason).toBe('missing-evidence');
    expect(billingMaturity.heightUnknown).toBe(true);
    expect(billingMaturity.height).toBeGreaterThan(0);
    expect(billingMaturity.color).toBe('#6e747d');

    // V5: structural maturity uses cobalt/steel-blue (#3b73a3), never green (#2f8a6e).
    const sessionMat = maturity.buildings.find((b) => b.path === 'src/core/session.ts')!;
    expect(sessionMat.color).toBe('#3b73a3');

    // V5: selfObservation renders maturity Unknown for all code buildings.
    const selfSnap = makeSnapshot({ selfObservation: true });
    const selfMat = projectCity(selfSnap, { viewId: 'code-maturity' });
    const selfSession = selfMat.buildings.find((b) => b.path === 'src/core/session.ts')!;
    expect(selfSession.epistemicLabel).toBe('unknown');
    expect(selfSession.color).toBe('#6e747d');
  });

  it('projects 5 distinct topologies, honors RFC9-21 shared counts, RFC9-39 vacant specs, and co-equal table parity (D15, RFC9-11(a), RFC9-46)', () => {
    const snap = makeSnapshot();
    const home = projectCity(snap, { viewId: 'home-capability' });
    const loc = projectCity(snap, { viewId: 'lines-of-code' });
    const maturity = projectCity(snap, { viewId: 'code-maturity' });
    const cluster = projectCity(snap, { viewId: 'dependency-cluster' });
    const crates = projectCity(snap, { viewId: 'directory-anatomy' });

    expect(home.isHomeGeography).toBe(true);
    for (const analytical of [loc, maturity, cluster, crates]) {
      expect(analytical.isHomeGeography).toBe(false);
      expect(analytical.analyticalMarker).not.toBeNull();
    }

    const sessionHome = home.buildings.find((b) => b.path === 'src/core/session.ts')!;
    const sessionLoc = loc.buildings.find((b) => b.path === 'src/core/session.ts')!;
    const sessionMaturity = maturity.buildings.find((b) => b.path === 'src/core/session.ts')!;
    const sessionCrate = crates.buildings.find((b) => b.path === 'src/core/session.ts')!;
    expect(sessionHome.districtLabel).toBe('Core Engine');
    expect(sessionLoc.districtLabel).toBe('Very Large Files (900+ LOC)');
    expect(sessionMaturity.districtLabel).toBe('Direct Test-Linked & Stable');
    expect(sessionCrate.districtLabel).toBe('src/core');

    // RFC9-20 / RFC9-21: cap-auth has 2 valid shared multi-cap files (logger, format); conflict is a Contradiction counted in NEITHER candidate district.
    const authDistrict = home.districts.find((d) => d.capabilityId === 'cap-auth')!;
    expect(authDistrict.sharedContributionCount).toBe(2);
    expect(authDistrict.memberCount).toBe(3);
    expect(authDistrict.sharedDisclosure).toBe('2 shared, counted once at project scope');

    // RFC9-39: vacant unbuilt capability renders as marked vacancy (mapping-coverage-absent).
    const vacantDistrict = home.districts.find((d) => d.capabilityId === 'cap-vacant')!;
    expect(vacantDistrict.vacantSpec).toBe(true);
    expect(home.aggregates.vacantCapabilities).toBe(1);
    expect(home.aggregates.unknownByPrimaryReason['mapping-coverage-absent']).toBe(1);

    // Vault collapse accounting (RFC9-42/43).
    expect(home.aggregates.vaultBuildings).toBe(1);
    expect(home.aggregates.vaultCollapsedFiles).toBe(431);

    // Contradiction uses canonical RFC2-24 spelling.
    expect(home.buildings.find((b) => b.path === 'src/shared/conflict.ts')?.unknownReason).toBe(
      'contradicted-pending-adjudication',
    );

    // Cross-view transition summary tracks movement & sibling cohort dispersion (V3).
    const diff = computeViewTransition(home, loc, 'f-core-session');
    expect(diff.pinnedSummary).not.toBeNull();
    expect(diff.pinnedSummary!.fromDistrictLabel).toBe('Core Engine');
    expect(diff.pinnedSummary!.toDistrictLabel).toBe('Very Large Files (900+ LOC)');

    // Co-equal 3D/tabular parity (RFC9-46) and clean non-overlapping municipal arterial roads.
    for (const proj of [home, loc, maturity, cluster, crates]) {
      expect(proj.tableRows).toHaveLength(proj.buildings.length);
      expect(proj.aggregates.totalBuildings).toBe(proj.buildings.length);
      expect(proj.aggregates.observedBuildings + proj.aggregates.unknownBuildings).toBe(proj.buildings.length);
      for (const road of proj.roads) {
        if (road.kind !== 'arterial') continue;
        for (const d of proj.districts) {
          const overlaps =
            road.x + 0.1 < d.x + d.width &&
            road.x + road.width - 0.1 > d.x &&
            road.z + 0.1 < d.z + d.depth &&
            road.z + road.depth - 0.1 > d.z;
          expect(overlaps, `${proj.viewId} ${road.id} must not slice through ${d.id}`).toBe(false);
        }
      }
    }
  });

  it('splits a bridged two-clique import graph into 2 deterministic Louvain communities instead of 1 BFS mega-cluster (V3)', () => {
    const cliqueA = ['a1.rs', 'a2.rs', 'a3.rs', 'a4.rs', 'a5.rs'];
    const cliqueB = ['b1.rs', 'b2.rs', 'b3.rs', 'b4.rs', 'b5.rs'];
    const files = [
      ...cliqueA.map((p, i) => ({
        id: `id-${p}`,
        path: `core/alpha/${p}`,
        resourceKind: 'code' as const,
        language: 'rust',
        lineCount: 200,
        sizeBytes: 5000,
        commitCount: 5,
        lastCommitDaysAgo: 3,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [
          ...cliqueA.filter((q) => q !== p).map((q) => `core/alpha/${q}`),
          ...(i === 0 ? ['core/beta/b1.rs'] : []), // single weak bridge between dense cliques
        ],
        capabilityIds: [],
        crateOrGroup: 'core/alpha',
      })),
      ...cliqueB.map((p) => ({
        id: `id-${p}`,
        path: `core/beta/${p}`,
        resourceKind: 'code' as const,
        language: 'rust',
        lineCount: 200,
        sizeBytes: 5000,
        commitCount: 5,
        lastCommitDaysAgo: 3,
        hasPairedTest: true,
        testFileCount: 1,
        imports: cliqueB.filter((q) => q !== p).map((q) => `core/beta/${q}`),
        capabilityIds: [],
        crateOrGroup: 'core/beta',
      })),
    ];

    const snap = makeSnapshot({ capabilities: [], files });
    const cluster = projectCity(snap, { viewId: 'dependency-cluster' });
    const namedClusters = cluster.districts.filter((d) => d.id.startsWith('zone:cluster:') && !d.id.endsWith('isolated'));
    expect(namedClusters).toHaveLength(2);
    expect(namedClusters.map((d) => d.buildingCount).sort()).toEqual([5, 5]);
  });

  it('resolves file:line_number coordinates with salted SEC-5 refusal, line-unmeasured check, and non-secret suggestions (D16, RFC9-53, V4)', () => {
    const snap = makeSnapshot();
    const home = projectCity(snap, { viewId: 'home-capability', includeDocs: true });
    const noDocs = projectCity(snap, { viewId: 'home-capability', includeDocs: false });

    expect(parseSourceRef('./src/auth/login.ts:42-55')).toEqual({
      raw: './src/auth/login.ts:42-55',
      path: 'src/auth/login.ts',
      line: 42,
      endLine: 55,
    });
    expect(parseSourceRef('docs/architecture.md#L12')).toEqual({
      raw: 'docs/architecture.md#L12',
      path: 'docs/architecture.md',
      line: 12,
      endLine: null,
    });
    expect(parseSourceRef('../outside.ts:1')).toBeNull();

    const okAuth = resolveSourceCoordinate(snap, home, 'src/auth/login.ts:120');
    expect(okAuth.status).toBe('resolved');
    expect(okAuth.lineRatio).toBe(0.5);
    expect(okAuth.districtLabel).toBe('Authentication');

    const hiddenDoc = resolveSourceCoordinate(snap, noDocs, 'docs/architecture.md:20');
    expect(hiddenDoc.status).toBe('excluded-by-filter');

    const outOfRange = resolveSourceCoordinate(snap, home, 'src/auth/login.ts:999');
    expect(outOfRange.status).toBe('unresolved-line-out-of-range');

    // V4 fix: file with lineCount === null refuses arbitrary line numbers as unresolved-line-unmeasured.
    const unmeasuredLine = resolveSourceCoordinate(snap, home, 'src/legacy/orphan.py:999');
    expect(unmeasuredLine.status).toBe('unresolved-line-unmeasured');

    // V4: helpful non-secret path suggestions.
    const missing = resolveSourceCoordinate(snap, home, 'auth/login.ts:10');
    expect(missing.status).toBe('unresolved-path');
    expect(missing.suggestions).toContain('src/auth/login.ts');

    // SEC-5 salted digest + pattern refusal with zero leak.
    const envSecret = resolveSourceCoordinate(snap, home, '.env:3');
    expect(envSecret.status).toBe('secret-excluded');
    const digestSecret = resolveSourceCoordinate(snap, home, 'config/private-token.txt:1');
    expect(digestSecret.status).toBe('secret-excluded');
    expect(digestSecret.detail).not.toContain('private-token');
  });

  it('compiles LLM shorthand with #L anchors, same-file jumps, DAG branches, and preserved broken edges (D15, RFC9-54, V4)', () => {
    const snap = makeSnapshot();
    const home = projectCity(snap, { viewId: 'home-capability' });
    const digestBefore = home.projectionDigest;

    const input = parseStoryShorthand(
      [
        '1. src/billing/invoice.ts:12 # starts invoice validation',
        '2. src/auth/login.ts:45 -> checks active user token',
        '3. src/auth/login.ts:180 # same-file helper continuation',
        '4. src/core/session.ts:110 # validates session store',
        '@s2 -> docs/architecture.md#L15 # preserves #L anchor & branches from step 2',
        '6. src/missing/phantom.ts:8 # broken LLM hallucination',
      ].join('\n'),
      { title: 'Invoice auth call tree', model: 'claude-sonnet', baseRevision: 'dirty-local' },
    );

    const story = compileStory(snap, home, input);
    expect(home.projectionDigest).toBe(digestBefore);
    expect(story.provenance.overlayClass).toBe('non-authoritative-story-overlay');
    expect(story.revisionSkewWarning).toContain('dirty-local');
    expect(story.resolvedStepCount).toBe(5);
    expect(story.unresolvedStepCount).toBe(1);
    expect(story.steps[4]!.resolution.ref?.line).toBe(15); // #L15 preserved!
    expect(story.steps[4]!.parentStepId).toBe('s2');
    expect(story.steps[5]!.resolution.status).toBe('unresolved-path');

    expect(story.edges.map((e) => [e.fromStep, e.toStep, e.basis, e.epistemicLabel])).toEqual([
      [1, 2, 'observed-file-import', 'observed'],
      [2, 3, 'same-file-jump', 'inferred'],
      [3, 4, 'observed-file-import', 'observed'],
      [2, 5, 'inferred', 'inferred'],
      [5, 6, 'unresolved-endpoint', 'unknown'],
    ]);
    expect(story.unresolvedEdgeCount).toBe(1);
  });

  it('locks timelapse bounds, roads, district envelopes, and Home building lots across all timespans with zero shift', () => {
    const fullSnap = makeSnapshot();
    const earlySnap = makeSnapshot({
      evaluation: { ...fullSnap.evaluation, snapshotRevision: 'early01', asOfInstant: '2026-11-22T00:00:00Z' },
      capabilities: fullSnap.capabilities.slice(0, 2), // cap-billing & cap-vacant do not exist yet
      files: fullSnap.files.filter((f) => f.id === 'f-auth-login' || f.id === 'f-core-session'),
    });

    // Home Geography: bounds, roads, districts, AND existing building (x,z) stay bit-for-bit identical.
    const homeLock = captureTimelapseGridLock([earlySnap, fullSnap], { viewId: 'home-capability' });
    const homeEarly = projectCity(earlySnap, { viewId: 'home-capability', fixedGrid: homeLock });
    const homeFull = projectCity(fullSnap, { viewId: 'home-capability', fixedGrid: homeLock });

    expect(homeEarly.bounds).toEqual(homeFull.bounds);
    expect(homeEarly.roads).toEqual(homeFull.roads);
    expect(homeEarly.districts.map((d) => [d.id, d.x, d.z, d.width, d.depth])).toEqual(
      homeFull.districts.map((d) => [d.id, d.x, d.z, d.width, d.depth]),
    );
    expect(homeEarly.districts.some((d) => d.reservedFuture === true)).toBe(true);
    for (const bEarly of homeEarly.buildings) {
      const bFull = homeFull.buildings.find((b) => b.fileId === bEarly.fileId)!;
      expect([bEarly.x, bEarly.z]).toEqual([bFull.x, bFull.z]);
    }

    // Analytical LOC view: bounds, roads, and zone boxes stay bit-for-bit identical across frames.
    const locLock = captureTimelapseGridLock([earlySnap, fullSnap], { viewId: 'lines-of-code' });
    const locEarly = projectCity(earlySnap, { viewId: 'lines-of-code', fixedGrid: locLock });
    const locFull = projectCity(fullSnap, { viewId: 'lines-of-code', fixedGrid: locLock });
    expect(locEarly.bounds).toEqual(locFull.bounds);
    expect(locEarly.roads).toEqual(locFull.roads);
    expect(locEarly.districts.map((d) => [d.id, d.x, d.z, d.width, d.depth])).toEqual(
      locFull.districts.map((d) => [d.id, d.x, d.z, d.width, d.depth]),
    );
  });

  it('compiles proposed/in-progress hollow work outlines (new-file, modify-file, new-capability) with SEC-5 refusal and zero observed overlap (RFC9-40, RFC9-42)', () => {
    const snap = makeSnapshot();
    const home = projectCity(snap, { viewId: 'home-capability' });
    const digestBefore = home.projectionDigest;

    const checked = validateProposedWorkInput({
      title: 'MCP Estimated Milestone',
      workState: 'in-progress',
      exclusivityGroup: 'milestone-a',
      model: 'claude-mcp',
      items: [
        {
          id: 'mod-login',
          kind: 'modify-file',
          path: 'src/auth/login.ts',
          estimatedDeltaLines: 210,
          confidence: 'high',
          rationale: 'Add WebAuthn assertion path',
        },
        {
          id: 'new-auth',
          kind: 'new-file',
          path: 'src/auth/webauthn.ts',
          capabilityId: 'cap-auth',
          estimatedLines: 320,
          estimatedImports: ['src/auth/login.ts'],
        },
        {
          id: 'fill-vacant',
          kind: 'new-capability',
          capabilityId: 'cap-vacant',
          estimatedFiles: 2,
          estimatedLines: 500,
        },
        {
          id: 'brand-new-cap',
          kind: 'new-capability',
          capabilityId: 'cap-audit',
          label: 'Audit Stream',
          estimatedFiles: 2,
          estimatedLines: 400,
        },
        {
          id: 'secret-attempt',
          kind: 'new-file',
          path: '.env',
          estimatedLines: 40,
        },
      ],
    });
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;

    const rendered = compileProposedWork(snap, home, checked.input);
    expect(home.projectionDigest).toBe(digestBefore); // Never mutates observed city!
    expect(rendered.provenance.epistemicLabel).toBe('inferred');
    // SEC-5 / RFC6-27: single excluded item is below minimum aggregation threshold (3) -> sealed without leaking exact count 1!
    expect(rendered.summaryStats.secretExcludedSealed).toBe(true);
    expect(rendered.summaryStats.secretExcludedCount).toBeNull();
    expect(rendered.summaryStats.sealedSecretDisclosure).toContain('withheld below minimum aggregation threshold');
    expect(rendered.summaryStats.modifiedFiles).toBe(1);
    expect(rendered.summaryStats.newCapabilities).toBe(2);

    // modify-file sits directly atop observed src/auth/login.ts
    const loginObs = home.buildings.find((b) => b.path === 'src/auth/login.ts')!;
    const loginCrown = rendered.hollowBuildings.find((h) => h.itemId === 'mod-login')!;
    expect(loginCrown.status).toBe('placed');
    expect(loginCrown.x).toBe(loginObs.x);
    expect(loginCrown.z).toBe(loginObs.z);
    expect(loginCrown.baseY).toBeCloseTo(loginObs.height + 0.05, 3);
    expect(loginCrown.topY).toBeGreaterThan(loginCrown.baseY);

    // Standalone new hollow buildings never overlap any observed building on the ground
    const standalone = rendered.hollowBuildings.filter((h) => h.status === 'placed' && h.kind !== 'modify-file');
    expect(standalone.length).toBeGreaterThanOrEqual(5);
    for (const hb of standalone) {
      for (const ob of home.buildings) {
        const overlaps =
          hb.x + 0.08 < ob.x + ob.width &&
          hb.x + hb.width - 0.08 > ob.x &&
          hb.z + 0.08 < ob.z + ob.depth &&
          hb.z + hb.depth - 0.08 > ob.z;
        expect(overlaps, `${hb.id} must not overlap observed ${ob.path}`).toBe(false);
      }
    }

    // Estimated blueprint links resolve cleanly
    expect(rendered.estimatedLinks).toHaveLength(1);
    expect(rendered.estimatedLinks[0]!.epistemicLabel).toBe('inferred');
    // Outer-frontier wireframe district created for brand-new capability
    expect(rendered.wireframeDistricts.some((w) => w.capabilityId === 'cap-audit' && !w.isExistingVacant)).toBe(true);
    // Existing vacant capability wrapped in wireframe district
    expect(rendered.wireframeDistricts.some((w) => w.capabilityId === 'cap-vacant' && w.isExistingVacant)).toBe(true);
  });

  it('enforces the configurable minimum classification bar (>=90% default) and steers away from ad-hoc per-commit LLM maps', () => {
    expect(matchPathGlob('core/runfile/src/run/binding.rs', 'core/runfile/src/**/*.rs')).toBe(true);
    expect(matchPathGlob('core/engine/src/commit.rs', 'core/runfile/src/**/*.rs')).toBe(false);

    const snap = makeSnapshot();
    const rawCov = evaluateClassificationCoverage(snap, 0.9);
    // In makeSnapshot(), 1 of 7 code files (src/legacy/orphan.py) is unmapped -> 6/7 = 85.7% < 90%.
    expect(rawCov.totalCodeFiles).toBe(7);
    expect(rawCov.classifiedCodeFiles).toBe(6);
    expect(rawCov.meetsBar).toBe(false);
    expect(rawCov.unclassifiedByGroup[0]?.group).toBe('src/legacy');

    // Submitting a weak rule that misses src/legacy/orphan.py fails closed below 90%.
    const weakSpec = validateDomainClassifierSpec({
      id: 'weak-v1',
      name: 'Weak Rules',
      kind: 'deterministic-rules',
      rules: [{ id: 'noop', pathPrefix: 'nonexistent/', capabilityIds: ['cap-core'] }],
    });
    expect(weakSpec.ok).toBe(true);
    if (!weakSpec.ok) return;
    const weakRes = applyDeterministicClassifier(snap, weakSpec.spec, { minBar: 0.9, enforceBar: true });
    expect(weakRes.ok).toBe(false);
    expect(weakRes.error).toContain('below the required minimum bar of 90%');
    expect(weakRes.guidance).toContain('deterministic rule-based classifier');
    expect(weakRes.starterRuleSuggestions?.length).toBeGreaterThan(0);

    // Submitting a deterministic glob rule classifying src/legacy/** passes 100% >= 90%.
    const goodSpec = validateDomainClassifierSpec({
      id: 'good-v1',
      name: 'Deterministic Rules',
      kind: 'deterministic-rules',
      rules: [{ id: 'legacy-glob', pathGlob: 'src/legacy/**', capabilityIds: ['cap-core'] }],
    });
    expect(goodSpec.ok).toBe(true);
    if (!goodSpec.ok) return;
    const goodRes = applyDeterministicClassifier(snap, goodSpec.spec, { minBar: 0.9, enforceBar: true });
    expect(goodRes.ok).toBe(true);
    expect(goodRes.coverage.coverageRatio).toBe(1);
    expect(goodRes.coverage.meetsBar).toBe(true);
    const orphan = goodRes.snapshot.files.find((f) => f.path === 'src/legacy/orphan.py')!;
    expect(orphan.mappingSource).toBe('deterministic-classifier');
    expect(orphan.matchedClassifierRuleId).toBe('legacy-glob');

    // Anti-ad-hoc-LLM check (RFC9-55 / REQ-011): refuses kind='ad-hoc-per-commit' fail-closed
    // and warns when a deterministic-rules spec consists mostly of 1-to-1 exact file rules.
    const adHocRefused = validateDomainClassifierSpec({
      id: 'adhoc-v1',
      name: 'Ad-hoc LLM Dump',
      kind: 'ad-hoc-per-commit',
      rules: [{ id: 'f-0', pathGlob: 'src/file_0.ts', capabilityIds: ['cap-core'] }],
    });
    expect(adHocRefused.ok).toBe(false);
    if (!adHocRefused.ok) {
      expect(adHocRefused.error).toContain('ad-hoc-per-commit');
    }
    const exactFileHeavy = validateDomainClassifierSpec({
      id: 'exact-heavy-v1',
      name: 'Exact File List',
      kind: 'deterministic-rules',
      rules: Array.from({ length: 12 }, (_, i) => ({
        id: `f-${i}`,
        pathGlob: `src/file_${i}.ts`,
        capabilityIds: ['cap-core'],
      })),
    });
    expect(exactFileHeavy.ok).toBe(true);
    if (!exactFileHeavy.ok) return;
    expect(exactFileHeavy.warnings.some((w) => w.includes('exact single-file rules'))).toBe(true);
  });

  it('classifies repo-agnostic file roles, groups, vaults, and Rust locations without silently dropping non-ontological code (syzygy-ebpy.1)', () => {
    // Ontological layout preserved
    expect(classifyObservedFileRole('openspec/specs/graph-commit/spec.md')).toBe('spec');
    expect(classifyObservedFileRole('ontology/notes/core.ttl')).toBe('ontology');
    expect(classifyObservedFileRole('core/engine/src/commit.rs')).toBe('code');
    expect(classifyObservedFileRole('core/engine/tests/commit.rs')).toBe('test');
    expect(classifyObservedFileRole('core/engine/examples/admission_bench.rs')).toBe('test');
    expect(classifyObservedFileRole('frontend/src/App.tsx')).toBe('code');
    expect(classifyObservedFileRole('frontend/test/app.test.ts')).toBe('test');
    expect(classifyObservedFileRole('tools/check-spec')).toBe('code');
    expect(classifyObservedFileRole('README.md')).toBe('doc');
    expect(vaultGroupForObservedPath('core/registry/index/crate.txt')?.id).toBe('vault:cargo-registry');
    expect(classifyObservedFileRole('core/registry/index/crate.txt')).toBeNull();

    // Non-ontological Rust (tze-hud style: crates/, app/, examples/) & Python/TS (butlers style: src/, roster/, alembic/, tests/)
    expect(classifyObservedFileRole('crates/hud-core/src/render.rs')).toBe('code');
    expect(classifyObservedFileRole('app/desktop/src/main.rs')).toBe('code');
    expect(classifyObservedFileRole('examples/minimal_demo.rs')).toBe('code');
    expect(classifyObservedFileRole('src/butlers/daemon.py')).toBe('code');
    expect(classifyObservedFileRole('roster/health/tools.py')).toBe('code');
    expect(classifyObservedFileRole('roster/health/tests/test_tools.py')).toBe('test');
    expect(classifyObservedFileRole('tests/test_daemon.py')).toBe('test');
    expect(classifyObservedFileRole('tests/conftest.py')).toBe('test');
    expect(classifyObservedFileRole('cmd/server/main.go')).toBe('code');
    expect(classifyObservedFileRole('cmd/server/main_test.go')).toBe('test');
    expect(classifyObservedFileRole('scripts/deploy.sh')).toBe('code');
    expect(classifyObservedFileRole('docs/architecture.md')).toBe('doc');

    // Ignored harness dot-dirs, build outputs, traversal, and openspec/changes proposals stay null
    expect(isIgnoredObserverPath('.claude/skills/foo/script.py')).toBe(true);
    expect(classifyObservedFileRole('.claude/skills/foo/script.py')).toBeNull();
    expect(classifyObservedFileRole('.github/workflows/ci.yml')).toBeNull();
    expect(classifyObservedFileRole('node_modules/pkg/index.js')).toBeNull();
    expect(classifyObservedFileRole('../escape.rs')).toBeNull();
    expect(classifyObservedFileRole('openspec/changes/foo/proposal.md')).toBeNull();

    // Language, crate/group, and Rust source location helpers
    expect(languageForObservedPath('cmd/server/main.go')).toBe('go');
    expect(languageForObservedPath('scripts/run')).toBe('shell');
    expect(deriveObservedCrateOrGroup('crates/hud-core/src/render.rs')).toBe('crates/hud-core');
    expect(deriveObservedCrateOrGroup('roster/health/tools.py')).toBe('roster/health');
    expect(deriveObservedCrateOrGroup('src/butlers/daemon.py')).toBe('src/butlers');
    expect(parseRustSourceLocation('crates/hud-core/src/ui/panel.rs')).toEqual({
      crateDir: 'crates/hud-core',
      crateKey: 'hud-core',
      srcDir: 'crates/hud-core/src',
      relInsideSrc: 'ui/panel.rs',
    });
    expect(parseRustSourceLocation('src/lib.rs')).toEqual({
      crateDir: '',
      crateKey: '(root)',
      srcDir: 'src',
      relInsideSrc: 'lib.rs',
    });
  });
});
