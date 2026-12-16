/**
 * M1 Unit Tests — Home geography, pure layout determinism, & shared components.
 * Traces: REQ-orrery-map-surface-001, REQ-orrery-map-surface-002, REQ-orrery-map-surface-003
 */
import { describe, expect, it } from 'vitest';
import { UNKNOWN_REASONS } from '@syzygy/cap1-core';
import {
  CHANNEL_REGISTRY,
  MAP_CLASSIFIER_SCHEMA,
  MAP_PORTFOLIO_SCHEMA,
  MAP_SNAPSHOT_SCHEMA,
  MAP_SURFACE_API_NAME,
  MAP_TIMELAPSE_SCHEMA,
  PORTFOLIO_PROFILE_RELATION_REGISTRY,
  captureLayoutBaseline,
  generateLegend,
  projectCity,
  projectPortfolio,
  requestLayoutRegeneration,
  requestPortfolioRelay,
  resolveEntityReference,
  restoreCameraBookmark,
  stampCameraBookmark,
  validateLayoutRegistryEntry,
  type OrrerySnapshot,
  type PortfolioWorkspaceInput,
  type UnknownReason,
} from './index.js';

function makeM1Snapshot(overrides?: Partial<OrrerySnapshot>): OrrerySnapshot {
  return {
    schemaVersion: MAP_SNAPSHOT_SCHEMA,
    surfaceName: MAP_SURFACE_API_NAME,
    projectId: 'proj-m1',
    projectName: 'M1 Fixture Project',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'rev-m1-001',
      capturedAt: '2026-12-15T00:00:00Z',
      asOfInstant: '2026-12-15T00:00:00Z',
      sourceLabel: 'm1-fixture',
      freshness: 'fresh',
    },
    capabilities: [
      {
        id: 'cap-a',
        name: 'Capability Alpha',
        declaredBy: 'openspec/specs/alpha/spec.md',
        dependsOn: ['cap-b'],
        adoptionState: 'adopted',
        adoptionRef: 'A-100',
        componentBlocks: [
          { id: 'blk-ingress', name: 'Ingress Block' },
          { id: 'blk-core', name: 'Core Block' },
        ],
      },
      {
        id: 'cap-b',
        name: 'Capability Beta',
        declaredBy: 'openspec/specs/beta/spec.md',
        adoptionState: 'adopted',
        adoptionRef: 'A-101',
      },
      {
        id: 'cap-c',
        name: 'Capability Gamma',
        declaredBy: 'openspec/specs/gamma/spec.md',
        adoptionState: 'adopted',
        adoptionRef: 'A-102',
      },
      {
        id: 'cap-draft',
        name: 'Drafted Capability',
        declaredBy: 'openspec/changes/draft/spec.md',
        adoptionState: 'unadopted-draft',
      },
    ],
    files: [
      {
        id: 'f-a1',
        path: 'src/alpha/ingress.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 140,
        sizeBytes: 3400,
        commitCount: 5,
        lastCommitDaysAgo: 2,
        hasPairedTest: true,
        testFileCount: 1,
        imports: ['src/beta/worker.ts'],
        structurallyRelatedTo: ['src/gamma/helper.ts'],
        executionDependsOn: ['src/beta/worker.ts'],
        capabilityIds: ['cap-a'],
        componentBlockId: 'blk-ingress',
        mappingSource: 'deterministic-classifier',
        matchedClassifierRuleId: 'rule-alpha-ingress',
        specCitations: ['openspec/specs/alpha/spec.md#L12-L24'],
        repositoryId: 'repo-main',
      },
      {
        id: 'f-a2-decl-only',
        path: 'src/alpha/declared_only.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 60,
        sizeBytes: 1200,
        commitCount: 2,
        lastCommitDaysAgo: 4,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-a'],
        componentBlockId: 'blk-core',
        mappingSource: 'declared-only',
        repositoryId: 'repo-main',
      },
      {
        id: 'f-b1',
        path: 'src/beta/worker.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 210,
        sizeBytes: 5400,
        commitCount: 9,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 2,
        imports: [],
        capabilityIds: ['cap-b'],
        mappingSource: 'declared-map',
        repositoryId: 'repo-main',
      },
      {
        id: 'f-c1',
        path: 'src/gamma/helper.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 95,
        sizeBytes: 2100,
        commitCount: 3,
        lastCommitDaysAgo: 8,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-c'],
        mappingSource: 'declared-map',
        repositoryId: 'repo-secondary',
      },
      {
        id: 'f-inferred-hint',
        path: 'src/unmapped/hinted.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 80,
        sizeBytes: 1800,
        commitCount: 1,
        lastCommitDaysAgo: 3,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: ['cap-a'],
        mappingSource: 'llm-draft',
        inferredCapabilityHints: [{ capabilityId: 'cap-b', provenance: 'llm-session-42' }],
        repositoryId: 'repo-main',
      },
      {
        id: 'f-unmapped-plain',
        path: 'src/unmapped/raw.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 45,
        sizeBytes: 900,
        commitCount: 1,
        lastCommitDaysAgo: 6,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [],
        repositoryId: 'repo-main',
      },
      {
        id: 'f-draft-target',
        path: 'src/draft/experimental.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 50,
        sizeBytes: 1100,
        commitCount: 1,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: ['cap-draft'],
        repositoryId: 'repo-main',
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

describe('REQ-orrery-map-surface-001: Capability-anchored home geography, literal APIs, identity events & portfolio fail-closed', () => {
  it('locks UnknownReason vocabulary to @syzygy/cap1-core and uses literal non-codename API/schema identifiers (RFC9-1)', () => {
    expect(MAP_SURFACE_API_NAME).toBe('map');
    expect(MAP_SNAPSHOT_SCHEMA).toBe('map-snapshot/1.0');
    expect(MAP_CLASSIFIER_SCHEMA).toBe('map-classifier-rules/1.0');
    expect(MAP_TIMELAPSE_SCHEMA).toBe('map-timelapse/2.0');
    expect(MAP_PORTFOLIO_SCHEMA).toBe('map-portfolio/1.0');

    const twelve: readonly UnknownReason[] = UNKNOWN_REASONS;
    expect(twelve).toHaveLength(12);
    expect(twelve).toContain('missing-declaration');
    expect(twelve).toContain('contradicted-pending-adjudication');
    expect(twelve).toContain('unconsented-source-or-provider');
    expect(twelve).toContain('mapping-coverage-absent');
  });

  it('anchors home geography solely to adopted declarations/rules and prevents unadopted drafts from perturbing adopted coordinates, edges, or baselines (RFC9-4, RFC9-5, RFC9-14(a))', () => {
    const snapWithoutDraft = makeM1Snapshot({
      capabilities: makeM1Snapshot().capabilities.filter((c) => c.id !== 'cap-draft'),
      files: makeM1Snapshot().files.filter((f) => f.id !== 'f-draft-target'),
    });
    const snapWithDraft = makeM1Snapshot({
      capabilities: [
        ...snapWithoutDraft.capabilities,
        {
          id: 'cap-draft',
          name: 'Drafted Capability',
          declaredBy: 'openspec/changes/draft/spec.md',
          adoptionState: 'unadopted-draft',
          dependsOn: ['cap-c'],
        },
      ],
      files: snapWithoutDraft.files,
    });

    const projNoDraft = projectCity(snapWithoutDraft, { viewId: 'home-capability' });
    const projWithDraft = projectCity(snapWithDraft, { viewId: 'home-capability' });
    const baseNoDraft = captureLayoutBaseline(projNoDraft);
    const baseWithDraft = captureLayoutBaseline(projWithDraft);

    // Unadopted draft with `dependsOn: ['cap-c']` MUST NOT shift ANY adopted/perimeter district, emit declared-dependency edges, or pollute baseline!
    for (const d of projNoDraft.districts) {
      const after = projWithDraft.districts.find((x) => x.id === d.id)!;
      expect([after.x, after.z, after.width, after.depth], d.id).toEqual([d.x, d.z, d.width, d.depth]);
    }
    expect(projWithDraft.edges.some((e) => e.fromId.includes('cap-draft') || e.toId.includes('cap-draft'))).toBe(false);
    expect(baseWithDraft.districts.some((d) => d.districtId.includes('unadopted'))).toBe(false);
    expect(baseWithDraft.baselineDigest).toBe(baseNoDraft.baselineDigest);
    expect(baseWithDraft.declarationsDigest).toBe(baseNoDraft.declarationsDigest);
    expect(baseWithDraft.frontierNextZ).toBe(baseNoDraft.frontierNextZ);

    // Full fixture anchoring assertions (component blocks, declared-only, unadopted, llm-draft, unmapped).
    const proj = projectCity(makeM1Snapshot(), { viewId: 'home-capability' });
    expect(proj.surfaceName).toBe('map');
    const alphaDist = proj.districts.find((d) => d.id === 'district:cap:cap-a')!;
    expect(alphaDist.componentBlocks).toEqual([
      { id: 'blk-ingress', name: 'Ingress Block', buildingIds: ['bldg:f-a1'] },
      { id: 'blk-core', name: 'Core Block', buildingIds: ['bldg:f-a2-decl-only'] },
    ]);
    const ingressB = proj.buildings.find((b) => b.fileId === 'f-a1')!;
    expect(ingressB.specCitations).toEqual(['openspec/specs/alpha/spec.md#L12-L24']);
    expect(proj.buildings.some((b) => b.path.includes('#L12'))).toBe(false);

    const declOnly = proj.buildings.find((b) => b.fileId === 'f-a2-decl-only')!;
    expect(declOnly.districtId).toBe('district:cap:cap-a');
    expect(declOnly.epistemicLabel).toBe('unknown');
    expect(declOnly.unknownReason).toBe('missing-evidence');
    expect(declOnly.resolutionRoute).toBe('verify:declared-only:f-a2-decl-only');

    const draftDist = proj.districts.find((d) => d.capabilityId === 'cap-draft')!;
    expect(draftDist.kind).toBe('unadopted-draft');
    expect(draftDist.unadopted).toBe(true);
    expect(draftDist.label).toContain('unadopted');
    expect(draftDist.buildingCount).toBe(0);
    expect(proj.buildings.find((b) => b.fileId === 'f-draft-target')!.districtId).toBe('district:unmapped');

    const hinted = proj.buildings.find((b) => b.fileId === 'f-inferred-hint')!;
    expect(hinted.districtId).toBe('district:unmapped');
    expect(hinted.epistemicLabel).toBe('unknown');
    expect(hinted.inferredHints?.every((h) => h.hatched && h.provenance.length > 0)).toBe(true);
    expect(proj.buildings.find((b) => b.fileId === 'f-unmapped-plain')!.districtId).toBe('district:unmapped');
  });

  it('preserves coordinates on rename, connects splits/merges with explicit succeeds edges, and resolves bldg:*, unadopted, and retired IDs stably (RFC9-6, RFC6-11)', () => {
    const snap1 = makeM1Snapshot({
      capabilities: [
        { id: 'cap-rename', name: 'Original Name', declaredBy: 'openspec/specs/rename/spec.md' },
        { id: 'cap-old-split', name: 'Monolith', declaredBy: 'openspec/specs/mono/spec.md' },
        { id: 'cap-merge-1', name: 'Part 1', declaredBy: 'openspec/specs/p1/spec.md' },
        { id: 'cap-merge-2', name: 'Part 2', declaredBy: 'openspec/specs/p2/spec.md' },
        { id: 'cap-retire', name: 'Legacy Auth', declaredBy: 'openspec/specs/legacy/spec.md' },
      ],
      files: [makeM1Snapshot().files[0]!],
    });
    const proj1 = projectCity(snap1, { viewId: 'home-capability' });
    const baseline = captureLayoutBaseline(proj1);
    const beforeRename = proj1.districts.find((d) => d.id === 'district:cap:cap-rename')!;
    const beforeRetire = proj1.districts.find((d) => d.id === 'district:cap:cap-retire')!;

    const snap2 = makeM1Snapshot({
      capabilities: [
        { id: 'cap-rename', name: 'Renamed Capability', declaredBy: 'openspec/specs/rename/spec.md' },
        { id: 'cap-old-split', name: 'Monolith', declaredBy: 'openspec/specs/mono/spec.md', lifecycle: 'retired' },
        { id: 'cap-split-a', name: 'Split A', declaredBy: 'openspec/specs/split-a/spec.md', succeeds: ['cap-old-split'] },
        { id: 'cap-split-b', name: 'Split B', declaredBy: 'openspec/specs/split-b/spec.md', succeeds: ['cap-old-split'] },
        { id: 'cap-merge-1', name: 'Part 1', declaredBy: 'openspec/specs/p1/spec.md', lifecycle: 'retired' },
        { id: 'cap-merge-2', name: 'Part 2', declaredBy: 'openspec/specs/p2/spec.md', lifecycle: 'retired' },
        { id: 'cap-merged', name: 'Unified', declaredBy: 'openspec/specs/unified/spec.md', succeeds: ['cap-merge-1', 'cap-merge-2'] },
        { id: 'cap-retire', name: 'Legacy Auth', declaredBy: 'openspec/specs/legacy/spec.md', lifecycle: 'retired' },
        { id: 'cap-draft', name: 'Unadopted Idea', declaredBy: 'openspec/changes/idea/spec.md', adoptionState: 'unadopted-draft' },
      ],
      files: [makeM1Snapshot().files[0]!],
    });
    const proj2 = projectCity(snap2, { viewId: 'home-capability', layoutBaseline: baseline });

    const afterRename = proj2.districts.find((d) => d.id === 'district:cap:cap-rename')!;
    expect(afterRename.label).toBe('Renamed Capability');
    expect([afterRename.x, afterRename.z]).toEqual([beforeRename.x, beforeRename.z]);

    const succeedsIds = proj2.edges.filter((e) => e.relation === 'succeeds').map((e) => `${e.fromId}->${e.toId}`).sort();
    expect(succeedsIds).toEqual([
      'district:cap:cap-merged->district:cap:cap-merge-1',
      'district:cap:cap-merged->district:cap:cap-merge-2',
      'district:cap:cap-split-a->district:cap:cap-old-split',
      'district:cap:cap-split-b->district:cap:cap-old-split',
    ]);

    const afterRetire = proj2.districts.find((d) => d.id === 'district:cap:cap-retire')!;
    expect(afterRetire.kind).toBe('retired-ghost');
    expect(afterRetire.retired).toBe(true);
    expect([afterRetire.x, afterRetire.z]).toEqual([beforeRetire.x, beforeRetire.z]);

    // Resolving retired, building `bldg:*`, unadopted, and annex selection IDs stably without 404 or redirect.
    const base2 = captureLayoutBaseline(proj2);
    expect(resolveEntityReference(snap2, 'district:cap:cap-retire', base2)).toMatchObject({
      outcome: 'retired',
      httpStatus: 200,
      autoRedirected: false,
      ghosted: true,
    });
    expect(resolveEntityReference(snap2, 'cap-old-split')).toMatchObject({
      outcome: 'retired',
      successorIds: ['cap-split-a', 'cap-split-b'],
    });
    expect(resolveEntityReference(snap2, 'bldg:f-a1')).toMatchObject({
      outcome: 'resolved',
      entityKind: 'file',
      label: 'src/alpha/ingress.ts',
    });
    expect(resolveEntityReference(snap2, 'district:unadopted:cap-draft')).toMatchObject({
      outcome: 'resolved',
      entityKind: 'capability',
      districtId: 'district:unadopted:cap-draft',
    });
    expect(resolveEntityReference(snap2, 'cap-draft').districtId).toBe('district:unadopted:cap-draft');
    expect(resolveEntityReference(snap2, 'district:cap:cap-rename#annex-1').districtId).toBe('district:cap:cap-rename');

    // Retired district IDs persist across subsequent baseline captures even if omitted from future snapshots.
    const snap3 = makeM1Snapshot({ capabilities: snap2.capabilities.filter((c) => c.id !== 'cap-retire'), files: [] });
    const proj3 = projectCity(snap3, { viewId: 'home-capability', layoutBaseline: base2 });
    const base3 = captureLayoutBaseline(proj3, { previousBaseline: base2 });
    expect(resolveEntityReference(snap3, 'cap-retire', base3)).toMatchObject({ outcome: 'retired', ghosted: true });
  });

  it('projects portfolio append-stably, refuses local/manifest baselines and whitespace adoptions, and fails closed on unregistered relations (RFC9-8, RFC9-8(a), RFC9-9)', () => {
    const workspace: PortfolioWorkspaceInput = {
      workspaceId: 'ws-main',
      manifestGroups: ['core', 'apps'],
      projects: [
        { projectId: 'proj-web', name: 'Web App', group: 'apps', order: 1 },
        { projectId: 'proj-kernel', name: 'Kernel', group: 'core', order: 1 },
        { projectId: 'proj-cli', name: 'CLI', group: 'apps', order: 2 },
      ],
      relations: [
        { fromProjectId: 'proj-web', toProjectId: 'proj-kernel', relation: 'depends-on', origin: 'declared-mutual' },
        { fromProjectId: 'proj-cli', toProjectId: 'proj-kernel', relation: 'depends-on', origin: 'declared-one-sided' },
        { fromProjectId: 'proj-web', toProjectId: 'proj-cli', relation: 'unregistered-custom-link', origin: 'declared-mutual' },
        { fromProjectId: 'proj-cli', toProjectId: 'proj-web', relation: 'depends-on', origin: 'inferred', provenance: 'llm-guess' },
      ],
      workspaceGovernanceStore: null,
    };

    const p1 = projectPortfolio(workspace);
    expect(p1.schemaVersion).toBe('map-portfolio/1.0');
    expect(p1.surfaceName).toBe('map');
    expect(p1.proximityDisclaimer).toContain('no declared-relatedness reading');
    expect(p1.legendEntries).toEqual([PORTFOLIO_PROFILE_RELATION_REGISTRY['depends-on']]);

    expect(p1.edges).toHaveLength(2);
    expect(p1.edges.find((e) => e.fromId === 'project:proj-web')?.confirmationState).toBe('declared');
    const oneSided = p1.edges.find((e) => e.fromId === 'project:proj-cli')!;
    expect(oneSided.confirmationState).toBe('unconfirmed-asymmetric');
    expect(oneSided.epistemicLabel).toBe('unknown');
    expect(oneSided.unknownReason).toBe('missing-declaration');
    expect(p1.rejectedProfileRelations).toHaveLength(1);
    expect(p1.nonAnchoringInferredRelations).toHaveLength(1);

    // Illicit baseline from `.syzygy/local/` or `workspace-manifest` is refused (ignored), NEVER applied!
    const illicitBaseline = [{ projectId: 'proj-kernel', x: 999, z: 999, width: 18, depth: 14 }];
    const pLocalIgnored = projectPortfolio({
      ...workspace,
      baseline: illicitBaseline,
      workspaceGovernanceStore: { adopted: true, adoptionRef: 'A-199', storeLocation: 'local' },
    });
    expect(pLocalIgnored.projects.find((p) => p.projectId === 'proj-kernel')!.x).not.toBe(999);

    // Adopted workspace-governance-store baseline preserves coordinates append-stably when appending a 4th project.
    const p2 = projectPortfolio({
      ...workspace,
      workspaceGovernanceStore: { adopted: true, adoptionRef: 'A-199', storeLocation: 'workspace-governance-store' },
      baseline: p1.projects.map((p) => ({ projectId: p.projectId, x: p.x, z: p.z, width: p.width, depth: p.depth })),
      projects: [...workspace.projects, { projectId: 'proj-docs', name: 'Docs', group: 'core', order: 0 }],
    });
    for (const orig of p1.projects) {
      const next = p2.projects.find((p) => p.projectId === orig.projectId)!;
      expect([next.x, next.z]).toEqual([orig.x, orig.z]);
    }

    // Portfolio re-lay refuses missing store, manifest/local stores, AND whitespace-only adoptionRef.
    expect(requestPortfolioRelay(workspace, 'A-200')).toMatchObject({ ok: false, status: 'refused-fail-closed', coordinatesChanged: false });
    expect(
      requestPortfolioRelay(
        { ...workspace, workspaceGovernanceStore: { adopted: true, adoptionRef: '   ', storeLocation: 'workspace-governance-store' } },
        'A-200',
      ),
    ).toMatchObject({ ok: false, status: 'refused-fail-closed', coordinatesChanged: false });
    expect(
      requestPortfolioRelay(
        { ...workspace, workspaceGovernanceStore: { adopted: true, adoptionRef: 'A-199', storeLocation: 'workspace-governance-store' } },
        '   ',
      ),
    ).toMatchObject({ ok: false, status: 'refused-fail-closed', coordinatesChanged: false });
    expect(
      requestPortfolioRelay(
        { ...workspace, workspaceGovernanceStore: { adopted: true, adoptionRef: 'A-199', storeLocation: 'workspace-manifest' } },
        'A-200',
      ),
    ).toMatchObject({ ok: false, status: 'refused-fail-closed', coordinatesChanged: false });
    expect(
      requestPortfolioRelay(
        { ...workspace, workspaceGovernanceStore: { adopted: true, adoptionRef: 'A-199', storeLocation: 'workspace-governance-store' } },
        'A-200',
      ),
    ).toMatchObject({ ok: true, status: 'admitted', coordinatesChanged: true });
  });
});

describe('REQ-orrery-map-surface-002: Deterministic home layout, append-stability, edge preservation, governed relocation & stamped bookmarks', () => {
  it('is permutation-invariant (with and without baseline), invariant to observed/structural/execution edges, preserves sparse slots on relocate/delete, and partitions both backlog buckets > 0', () => {
    // K5 complete graph (5 mutually dependent capabilities) guarantees genuine structurally-unhonorable edges (> 0),
    // while appending a 6th capability on a baseline depending on an interior cap guarantees refresh-clearable > 0.
    const k5Ids = ['cap-1', 'cap-2', 'cap-3', 'cap-4', 'cap-5'] as const;
    const k5Snap = makeM1Snapshot({
      capabilities: k5Ids.map((id) => ({
        id,
        name: `Cap ${id}`,
        declaredBy: `openspec/specs/${id}/spec.md`,
        dependsOn: [...k5Ids.filter((other) => other !== id), ...(id === 'cap-1' ? ['cap-missing-target'] : [])],
      })),
      files: [
        {
          id: 'f-1a',
          path: 'src/c1/a.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 100,
          sizeBytes: 2000,
          commitCount: 3,
          lastCommitDaysAgo: 2,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-1'],
        },
        {
          id: 'f-1b',
          path: 'src/c1/b.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 100,
          sizeBytes: 2000,
          commitCount: 3,
          lastCommitDaysAgo: 2,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-1'],
        },
        {
          id: 'f-2a',
          path: 'src/c2/a.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 100,
          sizeBytes: 2000,
          commitCount: 3,
          lastCommitDaysAgo: 2,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-2'],
        },
      ],
    });

    const run1 = projectCity(k5Snap, { viewId: 'home-capability' });
    const run2 = projectCity(k5Snap, { viewId: 'home-capability' });
    expect(run1.projectionDigest).toBe(run2.projectionDigest);

    // Mutating observed imports, structurallyRelatedTo, and executionDependsOn MUST NOT move a single Home coordinate!
    const withEdgesSnap = makeM1Snapshot({
      ...k5Snap,
      files: k5Snap.files.map((f) =>
        f.id === 'f-1a'
          ? { ...f, imports: ['src/c2/a.ts'], structurallyRelatedTo: ['src/c1/b.ts'], executionDependsOn: ['src/c2/a.ts'] }
          : f,
      ),
    });
    const runWithEdges = projectCity(withEdgesSnap, { viewId: 'home-capability' });
    expect(runWithEdges.buildings.map((b) => [b.id, b.x, b.z])).toEqual(run1.buildings.map((b) => [b.id, b.x, b.z]));
    expect(runWithEdges.edges.some((e) => e.relation === 'observed-import' && e.nonPositionalOnly)).toBe(true);
    expect(runWithEdges.edges.some((e) => e.relation === 'structurally-related' && e.nonPositionalOnly)).toBe(true);
    expect(runWithEdges.edges.some((e) => e.relation === 'execution-depends-on' && e.nonPositionalOnly)).toBe(true);

    // Baseline append + RFC9-16(c) relocation of f-1a out of cap-1 into cap-2 MUST NOT reflow surviving neighbor f-1b!
    const baseline = captureLayoutBaseline(run1, { adoptionRef: 'A-522' });
    const origF1b = run1.buildings.find((b) => b.fileId === 'f-1b')!;

    const appendedSnap = makeM1Snapshot({
      ...k5Snap,
      evaluation: { ...k5Snap.evaluation, asOfInstant: '2026-12-20T00:00:00Z', snapshotRevision: 'rev-m1-002' },
      capabilities: [
        ...k5Snap.capabilities,
        { id: 'cap-6-new', name: 'Cap 6', declaredBy: 'openspec/specs/cap-6/spec.md', dependsOn: ['cap-1'] },
      ],
      files: [
        // Relocate f-1a to cap-2 (RFC9-16(c)); refactor f-1b path + grow LOC from 100 -> 1450 (footprint band change).
        { ...k5Snap.files[0]!, capabilityIds: ['cap-2'] },
        { ...k5Snap.files[1]!, path: 'src/c1/renamed_b.ts', lineCount: 1450, commitCount: 80 },
        k5Snap.files[2]!,
        // Overflow cap-2 into multiple annexes (#annex-1, #annex-2).
        ...Array.from({ length: 30 }, (_, i) => ({
          id: `f-2-extra-${String(i).padStart(2, '0')}`,
          path: `src/c2/extra_${i}.ts`,
          resourceKind: 'code' as const,
          language: 'typescript',
          lineCount: 120,
          sizeBytes: 2500,
          commitCount: 1,
          lastCommitDaysAgo: 1,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-2'],
        })),
      ],
    });
    const appendedPermuted = makeM1Snapshot({
      ...appendedSnap,
      capabilities: [...appendedSnap.capabilities].reverse(),
      files: [...appendedSnap.files].reverse(),
    });

    const projAppend = projectCity(appendedSnap, { viewId: 'home-capability', layoutBaseline: baseline });
    const projAppendPerm = projectCity(appendedPermuted, { viewId: 'home-capability', layoutBaseline: baseline });
    // Permutation invariance WITH layoutBaseline!
    expect(projAppendPerm.projectionDigest).toBe(projAppend.projectionDigest);

    // Surviving neighbor f-1b keeps EXACT (x, z) even after sibling f-1a relocated out of slot 0!
    const afterF1b = projAppend.buildings.find((b) => b.fileId === 'f-1b')!;
    expect([afterF1b.x, afterF1b.z]).toEqual([origF1b.x, origF1b.z]);

    // Unbounded annex overflow (#annex-1 and #annex-2).
    expect(projAppend.districts.some((d) => d.id === 'district:cap:cap-2#annex-1')).toBe(true);
    expect(projAppend.districts.some((d) => d.id === 'district:cap:cap-2#annex-2')).toBe(true);

    // Dual evidence paths on honored edges, `missing-declaration` on unknown, AND BOTH backlog buckets > 0!
    const honoredDep = projAppend.edges.find((e) => e.relation === 'declared-dependency' && e.positionalState === 'honored')!;
    expect(honoredDep.evidencePaths).toHaveLength(2);
    expect(honoredDep.evidencePaths![1]).toContain('layout:orrery-grid-v2:');
    const missingDep = projAppend.edges.find((e) => e.id === 'edge:dep:cap-1->cap-missing-target')!;
    expect(missingDep.positionalState).toBe('unknown');
    expect(missingDep.unknownReason).toBe('missing-declaration');
    expect(missingDep.backlogCategory).toBeNull();
    expect(projAppend.aggregates.declaredDependencyBacklog.honored).toBeGreaterThan(0);
    expect(projAppend.aggregates.declaredDependencyBacklog.refreshClearable).toBeGreaterThan(0);
    expect(projAppend.aggregates.declaredDependencyBacklog.structurallyUnhonorable).toBeGreaterThan(0);
    expect(projAppend.aggregates.declaredDependencyBacklog.unknown).toBe(1);
  });

  it('registers the RFC9-9(b) edge positional-state channel and switches proximity line 3 ONLY on explicit suppression (RFC9-9(a))', () => {
    expect(CHANNEL_REGISTRY['edge:declared-dependency-state']).toBeDefined();
    const defaultLegend = generateLegend('home-capability', 'architecture', true);
    expect(defaultLegend.entries.some((e) => e.id === 'edge:declared-dependency-state')).toBe(true);
    const prox = defaultLegend.entries.find((e) => e.id === 'proximity:capability-home')!;
    expect(prox.legendSummary).toContain('Declared containment');
    expect(prox.legendSummary).toContain('Declared relatedness, best-effort');
    expect(prox.legendSummary).toContain('Residual adjacency — carries no meaning');
    expect(prox.legendSummary).not.toContain('undecidable at this fidelity');

    const suppressedProj = projectCity(makeM1Snapshot(), {
      viewId: 'home-capability',
      suppressDeclaredDependencyRegions: ['district:cap:cap-a'],
    });
    expect(suppressedProj.legend.entries.find((e) => e.id === 'proximity:capability-home')!.legendSummary).toContain(
      'undecidable at this fidelity',
    );
  });

  it('keeps coordinates and district truth invariant under activeFilters (RFC9-13), gates relocation strictly, and re-resolves moved bookmarks on Home only (RFC9-11, RFC9-13(a))', () => {
    const snap = makeM1Snapshot();
    const unfiltered = projectCity(snap, { viewId: 'home-capability' });
    const filtered = projectCity(snap, {
      viewId: 'home-capability',
      activeFilters: { excludePathPrefixes: ['src/unmapped/', 'src/draft/', 'src/gamma/'] },
    });
    expect(filtered.hiddenItems.hiddenCount).toBe(4);
    expect(filtered.hiddenItems.persistentBanner).toContain('4 hidden');

    // RFC9-13 / RFC9-17: hiding src/gamma/helper.ts MUST NOT flip cap-c to vacantSpec or shift ANY district/building coordinate!
    expect(filtered.districts.map((d) => [d.id, d.x, d.z, d.vacantSpec, d.memberCount, d.unknownCount])).toEqual(
      unfiltered.districts.map((d) => [d.id, d.x, d.z, d.vacantSpec, d.memberCount, d.unknownCount]),
    );
    for (const b of filtered.buildings) {
      const orig = unfiltered.buildings.find((x) => x.id === b.id)!;
      expect([b.x, b.z, b.height, b.color, b.epistemicLabel, b.importCount, b.importedByCount]).toEqual([
        orig.x,
        orig.z,
        orig.height,
        orig.color,
        orig.epistemicLabel,
        orig.importCount,
        orig.importedByCount,
      ]);
    }

    // Excluding actual placed district IDs works cleanly and never mis-hides llm-draft files in district:unmapped.
    const filterAlphaOnly = projectCity(snap, {
      viewId: 'home-capability',
      activeFilters: { excludeDistrictIds: ['district:cap:cap-a'] },
    });
    expect(filterAlphaOnly.hiddenItems.hiddenCount).toBe(2);
    expect(filterAlphaOnly.buildings.some((b) => b.fileId === 'f-inferred-hint')).toBe(true);

    // RFC9-18: fail-closed layout registry validation (blank version/digest, wrong namespace, or missing adoptionRef).
    expect(validateLayoutRegistryEntry({ layoutVersion: ' ', baselineDigest: 'abc', adoptionRef: 'A-1', storageNamespace: '.syzygy/map/**' })).toMatchObject({ valid: false, epistemicLabel: 'unknown' });
    expect(validateLayoutRegistryEntry({ layoutVersion: 'v2', baselineDigest: 'abc', adoptionRef: null, storageNamespace: '.syzygy/map/**' })).toMatchObject({ valid: false, epistemicLabel: 'unknown' });
    expect(validateLayoutRegistryEntry({ layoutVersion: 'v2', baselineDigest: 'abc', adoptionRef: 'A-1', storageNamespace: '.syzygy/local/' })).toMatchObject({ valid: false, epistemicLabel: 'unknown' });
    expect(validateLayoutRegistryEntry({ layoutVersion: 'v2', baselineDigest: 'abc', adoptionRef: 'A-1', storageNamespace: '.syzygy/map/**' })).toMatchObject({ valid: true, epistemicLabel: 'observed' });

    // RFC9-15(b), RFC9-16(c), RFC9-16(d): version guards + partial refusal + equivalence carve-out + full reorg event.
    expect(requestLayoutRegeneration({ scope: 'full', trigger: 'declared-placement-change', oldVersion: 'v2', newVersion: 'v3', governingLink: 'decisions/A-600', beforeProjectionDigest: 'd1', afterProjectionDigest: 'd2' })).toMatchObject({ ok: false, status: 'refused-fail-closed' });
    expect(requestLayoutRegeneration({ scope: 'full', trigger: 'layout-version-change', oldVersion: 'v2', newVersion: 'v2', adoptionRef: 'A-600', rationale: 'same version', beforeProjectionDigest: 'd1', afterProjectionDigest: 'd2' })).toMatchObject({ ok: false, status: 'refused-fail-closed' });
    expect(requestLayoutRegeneration({ scope: 'full', trigger: 'declared-placement-change', oldVersion: 'v2', newVersion: 'v2', governingLink: 'decisions/A-600', beforeProjectionDigest: 'd1', afterProjectionDigest: 'd2' })).toMatchObject({ ok: true, status: 'relocated-by-declaration' });
    expect(requestLayoutRegeneration({ scope: 'partial-zone', trigger: 'layout-version-change', oldVersion: 'v2', newVersion: 'v3', adoptionRef: 'A-601', rationale: 'partial', beforeProjectionDigest: 'd1', afterProjectionDigest: 'd2' })).toMatchObject({ ok: false, status: 'refused-fail-closed' });
    expect(requestLayoutRegeneration({ scope: 'full', trigger: 'layout-version-change', oldVersion: 'v2', newVersion: 'v2.1', assertedEquivalenceWithoutCheck: true, beforeProjectionDigest: 'd1', afterProjectionDigest: 'd1' })).toMatchObject({ ok: false, status: 'refused-fail-closed' });
    expect(requestLayoutRegeneration({
      scope: 'full',
      trigger: 'layout-version-change',
      oldVersion: 'v2',
      newVersion: 'v2.1',
      equivalenceCheck: { checkId: 'eq-01', oldVersion: 'v2', newVersion: 'v2.1', inputSpaceSummary: 'all-home-fixtures', identicalCoordinatesVerified: true, recordedAt: '2026-12-15T00:00:00Z' },
      beforeProjectionDigest: 'd1',
      afterProjectionDigest: 'd1',
    })).toMatchObject({ ok: true, status: 'carve-out-equivalent', event: null });

    const fullReorg = requestLayoutRegeneration({
      scope: 'full',
      trigger: 'layout-version-change',
      oldVersion: 'orrery-grid-v2',
      newVersion: 'orrery-grid-v3',
      adoptionRef: 'A-602',
      rationale: 'Adopt v3 denser block packing',
      beforeProjectionDigest: unfiltered.projectionDigest,
      afterProjectionDigest: 'after-digest-v3',
    });
    expect(fullReorg.ok).toBe(true);

    // RFC9-11 & RFC9-13(a): bookmark refuses analytical planes AND re-resolves entity at NEW coordinates after full reorg!
    const baseV2 = captureLayoutBaseline(unfiltered);
    const bookmark = stampCameraBookmark({
      bookmarkId: 'bm-gamma',
      projection: unfiltered,
      baseline: baseV2,
      entityId: 'district:cap:cap-c',
      coordinates: { x: 1, z: 1, zoom: 18 },
      savedAt: '2026-12-15T00:00:00Z',
    });
    const locProj = projectCity(snap, { viewId: 'lines-of-code' });
    expect(restoreCameraBookmark(bookmark, locProj, { explicitUserConfirmation: true })).toMatchObject({
      status: 'stale-layout-refused',
      rawCoordinatesApplied: false,
    });

    // Reorder dependencies under v3 so cap-c genuinely moves to different coordinates on full reorganisation.
    const snapV3 = makeM1Snapshot({
      capabilities: [
        { id: 'cap-c', name: 'Capability Gamma', declaredBy: 'openspec/specs/gamma/spec.md', dependsOn: ['cap-a', 'cap-b'] },
        { id: 'cap-a', name: 'Capability Alpha', declaredBy: 'openspec/specs/alpha/spec.md', dependsOn: ['cap-c'] },
        { id: 'cap-b', name: 'Capability Beta', declaredBy: 'openspec/specs/beta/spec.md' },
      ],
    });
    const projV3 = projectCity(snapV3, { viewId: 'home-capability', layoutVersion: 'orrery-grid-v3' });
    const baseV3 = captureLayoutBaseline(projV3);
    const movedC = projV3.districts.find((d) => d.id === 'district:cap:cap-c')!;
    const oldC = unfiltered.districts.find((d) => d.id === 'district:cap:cap-c')!;
    expect([movedC.x, movedC.z]).not.toEqual([oldC.x, oldC.z]);

    const refused = restoreCameraBookmark(bookmark, projV3, {
      currentBaseline: baseV3,
      reorganisationEventRef: fullReorg.event!.eventId,
    });
    expect(refused.status).toBe('stale-layout-refused');
    expect(refused.rawCoordinatesApplied).toBe(false);
    expect(refused.resolvedEntityAnchor).toMatchObject({
      entityId: 'district:cap:cap-c',
      x: movedC.x + movedC.width / 2,
      z: movedC.z + movedC.depth / 2,
    });

    const confirmed = restoreCameraBookmark(bookmark, projV3, {
      currentBaseline: baseV3,
      reorganisationEventRef: fullReorg.event!.eventId,
      explicitUserConfirmation: true,
    });
    expect(confirmed.status).toBe('stale-layout-raw-override');
    expect(confirmed.rawCoordinatesApplied).toBe(true);
    expect(confirmed.appliedCoordinates).toEqual(bookmark.coordinates);
  });
});

describe('REQ-orrery-map-surface-003: Shared components, RFC9-19(a) component plane, identity counting & repository/authority overlays', () => {
  it('handles all multi-cap placements, out-of-membership rejection, single-cap contradictions, shared-only non-vacancy, sharedDisclosure on shared districts, and llm-draft safety on component-architecture', () => {
    const snap = makeM1Snapshot({
      capabilities: [
        { id: 'cap-a', name: 'Alpha', declaredBy: 'openspec/specs/alpha/spec.md' },
        { id: 'cap-b', name: 'Beta', declaredBy: 'openspec/specs/beta/spec.md' },
        { id: 'cap-c', name: 'Gamma', declaredBy: 'openspec/specs/gamma/spec.md' },
      ],
      files: [
        ...['u1', 'u2', 'u3'].map((k) => ({
          id: `f-a-${k}`,
          path: `src/a/${k}.ts`,
          resourceKind: 'code' as const,
          language: 'typescript',
          lineCount: 100,
          sizeBytes: 2000,
          commitCount: 2,
          lastCommitDaysAgo: 2,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-a'],
        })),
        ...['u1', 'u2', 'u3'].map((k) => ({
          id: `f-b-${k}`,
          path: `src/b/${k}.ts`,
          resourceKind: 'code' as const,
          language: 'typescript',
          lineCount: 100,
          sizeBytes: 2000,
          commitCount: 2,
          lastCommitDaysAgo: 2,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-b'],
        })),
        {
          id: 'f-shared-infra',
          path: 'src/shared/infra.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 120,
          sizeBytes: 2800,
          commitCount: 5,
          lastCommitDaysAgo: 3,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-a', 'cap-b'],
          declaredPlacements: ['shared-infrastructure'],
        },
        {
          id: 'f-shared-primary',
          path: 'src/shared/primary.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 110,
          sizeBytes: 2400,
          commitCount: 4,
          lastCommitDaysAgo: 4,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-a', 'cap-b', 'cap-c'],
          declaredPlacements: ['cap-a'],
        },
        {
          id: 'f-shared-undecl',
          path: 'src/shared/undecl.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 70,
          sizeBytes: 1500,
          commitCount: 2,
          lastCommitDaysAgo: 5,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-b', 'cap-c'],
        },
        {
          id: 'f-shared-out-of-member',
          path: 'src/shared/bad_place.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 60,
          sizeBytes: 1300,
          commitCount: 1,
          lastCommitDaysAgo: 5,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-a', 'cap-b'],
          // Points outside its own declaredCaps! Must route to placement-undeclared, never housed in cap-c.
          declaredPlacements: ['cap-c'],
        },
        {
          id: 'f-shared-conflict',
          path: 'src/shared/conflict.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 65,
          sizeBytes: 1400,
          commitCount: 1,
          lastCommitDaysAgo: 6,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-a', 'cap-b'],
          declaredPlacements: ['cap-a', 'cap-b'],
        },
        {
          id: 'f-single-cap-conflict',
          path: 'src/a/single_conflict.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 50,
          sizeBytes: 1100,
          commitCount: 1,
          lastCommitDaysAgo: 4,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-a'],
          declaredPlacements: ['cap-a', 'cap-b'],
        },
        {
          id: 'f-llm-draft',
          path: 'src/unmapped/llm_guess.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 40,
          sizeBytes: 900,
          commitCount: 1,
          lastCommitDaysAgo: 1,
          hasPairedTest: true,
          testFileCount: 1,
          imports: [],
          capabilityIds: ['cap-a', 'cap-b'],
          mappingSource: 'llm-draft',
        },
      ],
    });

    const home = projectCity(snap, { viewId: 'home-capability' });
    expect(home.buildings.find((b) => b.fileId === 'f-shared-infra')!.districtId).toBe('district:shared-infrastructure');
    const primaryB = home.buildings.find((b) => b.fileId === 'f-shared-primary')!;
    expect(primaryB.districtId).toBe('district:cap:cap-a');
    expect(primaryB.presenceLinks).toEqual([
      { capabilityId: 'cap-b', districtId: 'district:cap:cap-b', kernelSelectionId: 'bldg:f-shared-primary', nonClone: true },
      { capabilityId: 'cap-c', districtId: 'district:cap:cap-c', kernelSelectionId: 'bldg:f-shared-primary', nonClone: true },
    ]);
    expect(home.buildings.filter((b) => b.fileId === 'f-shared-primary')).toHaveLength(1);

    // Out-of-membership placement target NEVER houses the file in cap-c!
    expect(home.buildings.find((b) => b.fileId === 'f-shared-out-of-member')!.districtId).toBe('district:placement-undeclared');
    // Competing placements on BOTH multi-cap and single-cap files route to Contradiction (counted in neither candidate).
    expect(home.buildings.find((b) => b.fileId === 'f-shared-conflict')!.districtId).toBe('district:unknown-placed-contradictions');
    expect(home.buildings.find((b) => b.fileId === 'f-single-cap-conflict')!.districtId).toBe('district:unknown-placed-contradictions');

    // cap-c has 2 valid shared code contributors (primary + undecl) -> NOT falsely marked vacantSpec!
    const distC = home.districts.find((d) => d.capabilityId === 'cap-c')!;
    expect(distC.vacantSpec).toBe(false);
    expect(distC.memberCount).toBe(2);
    expect(distC.sharedDisclosure).toBe('2 shared, counted once at project scope');

    // RFC9-21: EVERY including rendered aggregate discloses shared contributions, including shared-infrastructure & placement-undeclared!
    expect(home.districts.find((d) => d.id === 'district:shared-infrastructure')!.sharedDisclosure).toBe(
      '1 shared, counted once at project scope',
    );
    expect(home.districts.find((d) => d.id === 'district:placement-undeclared')!.sharedDisclosure).toBe(
      '2 shared, counted once at project scope',
    );

    // Pure 3+3+2 REQ-003 S2 scenario: 5 + 5 districts -> 8 distinct project identities.
    const s2Snap = makeM1Snapshot({
      capabilities: [
        { id: 'cap-a', name: 'Alpha', declaredBy: 'openspec/specs/alpha/spec.md' },
        { id: 'cap-b', name: 'Beta', declaredBy: 'openspec/specs/beta/spec.md' },
      ],
      files: [
        ...snap.files.filter((f) => f.id.startsWith('f-a-') || f.id.startsWith('f-b-')),
        { ...snap.files.find((f) => f.id === 'f-shared-infra')!, id: 'f-s1', path: 'src/shared/s1.ts' },
        { ...snap.files.find((f) => f.id === 'f-shared-infra')!, id: 'f-s2', path: 'src/shared/s2.ts' },
      ],
    });
    const s2Home = projectCity(s2Snap, { viewId: 'home-capability' });
    expect(s2Home.districts.find((d) => d.capabilityId === 'cap-a')!.memberCount).toBe(5);
    expect(s2Home.districts.find((d) => d.capabilityId === 'cap-a')!.sharedDisclosure).toBe('2 shared, counted once at project scope');
    expect(s2Home.districts.find((d) => d.capabilityId === 'cap-b')!.memberCount).toBe(5);
    expect(s2Home.aggregates.totalBuildings).toBe(8);

    // RFC9-19(a): Component / architecture analytical plane keeps llm-draft unmapped/Unknown AND renders full multi-cap edges!
    const compPlane = projectCity(snap, { viewId: 'component-architecture' });
    expect(compPlane.isHomeGeography).toBe(false);
    expect(compPlane.analyticalMarker).toContain('not Home Geography');
    const llmComp = compPlane.buildings.find((b) => b.fileId === 'f-llm-draft')!;
    expect(llmComp.districtId).toBe('zone:component:unmapped');
    expect(llmComp.epistemicLabel).toBe('unknown');
    expect(compPlane.edges.some((e) => e.fromId === 'bldg:f-llm-draft')).toBe(false);
    expect(compPlane.buildings.find((b) => b.fileId === 'f-shared-out-of-member')!.epistemicLabel).toBe('unknown');
    for (const fid of ['f-shared-infra', 'f-shared-primary', 'f-shared-undecl', 'f-shared-conflict']) {
      const capEdges = compPlane.edges.filter((e) => e.relation === 'multi-capability-presence' && e.fromId === `bldg:${fid}`);
      expect(capEdges.length, fid).toBeGreaterThanOrEqual(2);
    }
  });

  it('enforces SEC-5 sub-threshold suppression, closed VIS-5 write-roots, and walled RFC6-26 repo zones without splitting capabilities (RFC9-22, RFC9-23)', () => {
    const snap = makeM1Snapshot({
      repositories: [
        { id: 'repo-main', label: 'Primary Repo', availability: 'available' },
        { id: 'repo-secondary', label: 'Partner Repo', availability: 'available' },
        { id: 'repo-secondary', label: 'Partner Repo', availability: 'unconsented' }, // duplicate -> strictest policy wins
        { id: 'repo-offline', label: 'Offline Mirror', availability: 'unavailable' },
      ],
      authorityBoundaries: {
        governanceRoot: '.syzygy/',
        // Attempted widening beyond VIS-5 MUST be clamped to ['.syzygy/**', 'openspec/**'].
        directWriteNamespaces: ['.syzygy/**', 'openspec/**', 'src/**'],
        adapters: [
          { id: 'adapter-git', kind: 'read-only-git', authorizationState: 'authorized' },
          { id: 'adapter-ci', kind: 'forge-ci', authorizationState: 'unconsented' },
        ],
        declaredEgressProviders: [
          { id: 'egress-local', label: 'Loopback Ollama', declaredBy: '.syzygy/governance/egress.yaml' },
        ],
        executionProfiles: [
          { id: 'profile-daemon', mode: 'daemon-never-executes', isolationClass: 'read-only' },
        ],
      },
      // Caller sets suppressedBelowThreshold: false with sealedZoneCount: 1 < threshold 3 -> MUST STILL suppress count (SEC-5)!
      secretExclusions: {
        sealedZoneCount: 1,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: false,
        excludedPathDigests: [],
      },
    });

    const withoutOverlays = projectCity(snap, { viewId: 'home-capability' });
    const withOverlays = projectCity(snap, {
      viewId: 'home-capability',
      overlays: { repositoryMembership: true, authorityBoundaries: true },
    });

    expect(withOverlays.districts.map((d) => [d.id, d.x, d.z])).toEqual(withoutOverlays.districts.map((d) => [d.id, d.x, d.z]));
    expect(withOverlays.buildings.map((b) => [b.id, b.x, b.z])).toEqual(withoutOverlays.buildings.map((b) => [b.id, b.x, b.z]));

    const repoZones = withOverlays.overlays!.repositoryMembership!;
    expect(repoZones.filter((r) => r.repositoryId === 'repo-secondary')).toHaveLength(1);
    expect(repoZones.find((r) => r.repositoryId === 'repo-secondary')).toMatchObject({
      walledUnknownZone: true,
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
      splitsCapabilities: false,
    });
    expect(repoZones.find((r) => r.repositoryId === 'repo-offline')).toMatchObject({
      walledUnknownZone: true,
      epistemicLabel: 'unknown',
      unknownReason: 'source-uncaptured-or-unreachable',
      splitsCapabilities: false,
    });

    // VIS-5 closed write-root set + SEC-5 derived sub-threshold suppression in BOTH authority overlay and projection disclosure!
    const auth = withOverlays.overlays!.authorityBoundaries!;
    expect(auth.governanceRoot.soleDirectProjectContentWriteRoot).toBe(true);
    expect(auth.governanceRoot.directWriteNamespaces).toEqual(['.syzygy/**', 'openspec/**']);
    expect(auth.secretZones.sealedMarker).toBe(true);
    expect(auth.secretZones.disclosedCount).toBeNull();
    expect(auth.secretZones.disclosureLabel).not.toContain('1 sealed');
    expect(withOverlays.secretDisclosure.present).toBe(true);
    expect(withOverlays.secretDisclosure.label).not.toContain('1 sealed');
  });
});
