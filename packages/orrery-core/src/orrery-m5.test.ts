/**
 * M5 Unit Tests — Per-codebase generated live-service helpers, deterministic classifier
 * bootstrap, timelapse milestone chapters, and Strict Data-Backed Delight living-city cues.
 *
 * Traces:
 *   REQ-orrery-map-surface-016
 *   REQ-orrery-map-surface-017
 */
import { describe, expect, it } from 'vitest';
import {
  bootstrapDeterministicClassifier,
  buildClassifierRefinementPrompt,
  buildInstanceMcpConfig,
  buildK3sEnvoyAuthentikManifest,
  computeLivingCityCues,
  computeTimelapseMilestones,
  deriveInstanceSlug,
  projectCity,
  requireRegisteredChannel,
  type OrrerySnapshot,
} from './index.js';

function makeFixtureSnapshot(): OrrerySnapshot {
  return {
    schemaVersion: 'map-snapshot/1.0',
    surfaceName: 'map',
    projectId: 'ontological',
    projectName: 'Ontological',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'abc12345',
      capturedAt: '2026-12-16T06:00:00Z',
      asOfInstant: '2026-12-16T06:00:00Z',
      sourceLabel: 'git-test-fixture',
      freshness: 'fresh',
    },
    capabilities: [
      {
        id: 'cap-engine',
        name: 'Graph Commit',
        declaredBy: 'specs/graph-commit.md',
        adoptionState: 'adopted',
      },
    ],
    files: [
      {
        id: 'f-commit',
        path: 'core/engine/src/commit.rs',
        language: 'rust',
        resourceKind: 'code',
        crateOrGroup: 'core/engine',
        capabilityIds: ['cap-engine'],
        specCitations: [],
        lineCount: 420,
        sizeBytes: 14000,
        commitCount: 18,
        lastCommitDaysAgo: 3,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'stem-paired',
        imports: ['core/engine/src/journal.rs'],
        workState: {
          workId: 'work-engine-1',
          normalizedWorkState: 'in-progress',
          reconciliationChainState: 'reconciliation-pending',
        },
      },
      {
        id: 'f-journal',
        path: 'core/engine/src/journal.rs',
        language: 'rust',
        resourceKind: 'code',
        crateOrGroup: 'core/engine',
        capabilityIds: ['cap-engine'],
        specCitations: [],
        lineCount: 310,
        sizeBytes: 10200,
        commitCount: 22,
        lastCommitDaysAgo: 45,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'stem-paired',
        imports: [],
      },
      {
        id: 'f-doc',
        path: 'docs/architecture.md',
        language: 'markdown',
        resourceKind: 'doc',
        crateOrGroup: 'docs',
        capabilityIds: ['cap-engine'],
        specCitations: [],
        lineCount: 150,
        sizeBytes: 5000,
        commitCount: 5,
        lastCommitDaysAgo: 20,
        hasPairedTest: null,
        testFileCount: null,
        testLinkage: 'unknown',
        imports: [],
      },
      {
        id: 'f-unmapped',
        path: 'tools/helper.rs',
        language: 'rust',
        resourceKind: 'code',
        crateOrGroup: 'tools',
        capabilityIds: [],
        specCitations: [],
        lineCount: 95,
        sizeBytes: 3000,
        commitCount: 2,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: [],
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

describe('REQ-orrery-map-surface-016: Per-codebase instance generation & classifier bootstrap', () => {
  it('derives deterministic DNS-safe instance slugs (orrery-<slug>)', () => {
    expect(deriveInstanceSlug('/home/orca/orca/projects/ontological/ontological')).toEqual({
      projectSlug: 'ontological',
      instanceName: 'orrery-ontological',
    });
    expect(deriveInstanceSlug('Tze_HUD.git')).toEqual({
      projectSlug: 'tze-hud',
      instanceName: 'orrery-tze-hud',
    });
    expect(deriveInstanceSlug('orrery-demo')).toEqual({
      projectSlug: 'orrery-demo',
      instanceName: 'orrery-demo',
    });
  });

  it('auto-bootstraps an explicitly unadopted deterministic classifier scaffold and SEC-5-screens refinement prompts', () => {
    const snap = makeFixtureSnapshot();
    const res = bootstrapDeterministicClassifier(snap, { projectSlug: 'ontological', minBar: 0.9 });
    expect(res.classifierSpec.adoptionStatus).toBe('unadopted-scaffold');
    expect(res.classifierSpec.kind).toBe('deterministic-rules');
    expect(res.classifierSpec.rules.length).toBe(1);
    expect(res.coverage.meetsBar).toBe(true);
    expect(res.coverage.coverageRatio).toBe(1);
    expect(res.refinementPrompt).toBeNull();

    // Verify SEC-5 screening on refinement prompts when below bar
    const prompt = buildClassifierRefinementPrompt(
      'demo',
      {
        totalCodeFiles: 10,
        classifiedCodeFiles: 5,
        unclassifiedCodeFiles: 5,
        coverageRatio: 0.5,
        minBar: 0.9,
        meetsBar: false,
        unclassifiedByGroup: [
          {
            group: 'secrets',
            count: 2,
            samplePaths: ['.env.production', 'src/normal.ts'],
          },
        ],
        classifierId: 'demo-bootstrap',
        classifierKind: 'deterministic-rules',
        classifierDigest: 'abc',
      },
      'classifier.json',
    );
    expect(prompt).not.toContain('.env.production');
    expect(prompt).toContain('[SEC-5 withheld]');
    expect(prompt).toContain('src/normal.ts');
  });

  it('generates credential-free .mcp.json and non-deployed D19 k3s Envoy+Authentik manifest', () => {
    const mcp = buildInstanceMcpConfig({
      instanceName: 'orrery-ontological',
      baseUrl: 'http://127.0.0.1:4173',
      mcpServerEntrypoint: '/opt/orrery/mcp-server.mjs',
      credentialPathHint: '/var/lib/orrery/machine.token',
    });
    const text = JSON.stringify(mcp);
    expect(text).toContain('orrery-ontological');
    expect(text).toContain('${ORRERY_AUTH_TOKEN}');
    expect(text).not.toMatch(/[a-f0-9]{32,}/u);

    const k3s = buildK3sEnvoyAuthentikManifest({
      instanceName: 'orrery-ontological',
      projectSlug: 'ontological',
      hostname: 'orrery-ontological.tailnet.internal',
      port: 4173,
    });
    expect(k3s).toContain('ORRERY_BIND_HOST');
    expect(k3s).toContain('127.0.0.1');
    expect(k3s).toContain('envoy-authentik');
    expect(k3s).toContain('does NOT deploy');
  });
});

describe('REQ-orrery-map-surface-017: Deterministic timelapse milestones and Strict Data-Backed Delight cues', () => {
  it('computes reproducible milestone chapters with deterministic tie-breaks and SEC-5 screening', () => {
    const commits = [
      { index: 0, sha: 'aaaa001', date: '2026-01-01', subject: 'init repo', addedLoc: 100, removedLoc: 0 },
      { index: 1, sha: 'bbbb002', date: '2026-01-05', subject: 'add journal', addedLoc: 500, removedLoc: 10, newDistrictIds: ['d-journal'], newDistrictLabels: ['Journal'] },
      { index: 2, sha: 'cccc003', date: '2026-01-10', subject: 'release v0.1', addedLoc: 20, removedLoc: 0, tags: ['v0.1.0'] },
      { index: 3, sha: 'dddd004', date: '2026-01-12', subject: 'large refactor', addedLoc: 1200, removedLoc: 400 },
      { index: 4, sha: 'eeee005', date: '2026-01-15', subject: 'sk-ant-api03-secretvalue123456789012345678901234567890', addedLoc: 10, removedLoc: 0 },
    ];
    const m1 = computeTimelapseMilestones(commits, { maxPeakCommits: 2 });
    const m2 = computeTimelapseMilestones(commits, { maxPeakCommits: 2 });
    expect(m1).toEqual(m2);
    expect(m1.map((m) => m.kind)).toEqual(['first-commit', 'new-district', 'git-tag', 'peak-growth', 'head']);
    expect(m1[2]?.label).toBe('Tag v0.1.0');
    expect(m1[4]?.detail).not.toContain('sk-ant-api03');
  });

  it('enforces Strict Data-Backed Delight: zero greenery, zero cranes, and zero traffic on Unknown/unmapped districts', () => {
    const snap = makeFixtureSnapshot();
    const proj = projectCity(snap, { viewId: 'home-capability', includeDocs: true, includeVaults: false, includeTests: false });
    const cues = computeLivingCityCues(proj, { churnWindowDays: 14 });

    // D-4: workState propagates onto CityBuilding & CityTableRow identically (RFC9-32 / RFC9-46)
    const commitBldg = proj.buildings.find((b) => b.fileId === 'f-commit');
    expect(commitBldg?.workState?.normalizedWorkState).toBe('in-progress');
    const commitRow = proj.tableRows.find((r) => r.buildingId === commitBldg?.id);
    expect(commitRow?.workState?.normalizedWorkState).toBe('in-progress');

    // D-5: all three diorama living-city channels are registered in fail-closed CHANNEL_REGISTRY (RFC9-26)
    expect(requireRegisteredChannel('diorama-recent-churn-crane').adoptionRef).toBe('RFC-0009/A-524');
    expect(requireRegisteredChannel('diorama-static-road-traffic').adoptionRef).toBe('RFC-0009/A-524');
    expect(requireRegisteredChannel('diorama-plaza-maturity-greenery').adoptionRef).toBe('RFC-0009/A-524');

    // bldg:f-commit (3d ago, Observed in cap-engine) gets an activity crane; bldg:f-unmapped (1d ago, Unmapped/Unknown) MUST NOT!
    expect(cues.recentChurnBuildingIds).toContain('bldg:f-commit');
    expect(cues.recentChurnBuildingIds).not.toContain('bldg:f-journal');
    expect(cues.recentChurnBuildingIds).not.toContain('bldg:f-unmapped');

    // cap-engine has paired tests + doc + settled module -> greenery > 0
    const capDistrict = proj.districts.find((d) => d.capabilityId === 'cap-engine');
    expect(capDistrict).toBeDefined();
    expect(cues.districtGreenery[capDistrict!.id]?.greeneryTier).toBeGreaterThan(0);

    // Unmapped district MUST have strictly 0 greenery and 0 trees (VIS-2)
    const unmapped = proj.districts.find((d) => d.kind === 'unmapped');
    expect(unmapped).toBeDefined();
    expect(cues.districtGreenery[unmapped!.id]?.greeneryTier).toBe(0);
    expect(cues.districtGreenery[unmapped!.id]?.treeCount).toBe(0);

    // Static road traffic routes carry explicit non-runtime disclosure and exclude unmapped
    expect(cues.trafficRoutes.length).toBeGreaterThanOrEqual(1);
    for (const route of cues.trafficRoutes) {
      expect(route.channelDisclosure).toBe('static-observed-coupling-not-runtime-trace');
      expect(route.fromDistrictId).not.toBe(unmapped!.id);
      expect(route.toDistrictId).not.toBe(unmapped!.id);
    }
  });

  it('preserves exact building (x, z) coordinates across all 5 metric lenses (Arch, LOC, Maturity, Verify, Coupling) while varying height/color channels', () => {
    const snap = makeFixtureSnapshot();
    const lenses = ['architecture', 'loc', 'maturity', 'verification', 'coupling'] as const;
    const base = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const baseCoords = new Map(base.buildings.map((b) => [b.id, { x: b.x, z: b.z, districtId: b.districtId }]));

    expect(requireRegisteredChannel('color:churn-hotspot').adoptionRef).toBe('RFC-0009/A-524');
    expect(requireRegisteredChannel('color:coupling-direction').adoptionRef).toBe('RFC-0009/A-524');

    const distinctColorChannels = new Set<string>();
    for (const lens of lenses) {
      const p = projectCity(snap, { viewId: 'home-capability', lensId: lens });
      expect(p.isHomeGeography).toBe(true);
      expect(p.lensId).toBe(lens);
      expect(p.buildings.length).toBe(base.buildings.length);
      for (const b of p.buildings) {
        expect({ x: b.x, z: b.z, districtId: b.districtId }).toEqual(baseCoords.get(b.id));
      }
      const colorEntry = p.legend.entries.find((e) => e.channel === 'color');
      expect(colorEntry).toBeDefined();
      distinctColorChannels.add(colorEntry!.id);
    }
    expect(distinctColorChannels.size).toBe(5);

    // Explicit metric lenses also compose cleanly on alternate clustering topologies without changing coordinates
    const dirArch = projectCity(snap, { viewId: 'directory-anatomy', lensId: 'architecture' });
    const dirCoupling = projectCity(snap, { viewId: 'directory-anatomy', lensId: 'coupling' });
    expect(dirCoupling.isHomeGeography).toBe(false);
    expect(dirCoupling.lensId).toBe('coupling');
    expect(dirCoupling.buildings.map((b) => [b.id, b.x, b.z])).toEqual(
      dirArch.buildings.map((b) => [b.id, b.x, b.z]),
    );
  });
});
