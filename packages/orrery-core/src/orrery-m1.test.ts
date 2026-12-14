import { describe, expect, it } from 'vitest';
import { UNKNOWN_REASONS } from '@syzygy/cap1-core';
import {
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

    // Runtime compile/value verification against @syzygy/cap1-core's closed 12 Unknown reasons.
    const twelve: readonly UnknownReason[] = UNKNOWN_REASONS;
    expect(twelve).toHaveLength(12);
    expect(twelve).toContain('missing-declaration');
    expect(twelve).toContain('contradicted-pending-adjudication');
    expect(twelve).toContain('unconsented-source-or-provider');
    expect(twelve).toContain('mapping-coverage-absent');
  });

  it('anchors home geography solely to adopted capabilities, deterministic rules, and declared-only addresses while keeping drafts/inferred hints non-anchoring (RFC9-4, RFC9-5)', () => {
    const proj = projectCity(makeM1Snapshot(), { viewId: 'home-capability' });
    expect(proj.surfaceName).toBe('map');

    // Adopted capability + component blocks + sub-evidence stays as evidence listing (`specCitations`), not separate geometry.
    const alphaDist = proj.districts.find((d) => d.id === 'district:cap:cap-a')!;
    expect(alphaDist.componentBlocks).toEqual([
      { id: 'blk-ingress', name: 'Ingress Block', buildingIds: ['bldg:f-a1'] },
      { id: 'blk-core', name: 'Core Block', buildingIds: ['bldg:f-a2-decl-only'] },
    ]);
    const ingressB = proj.buildings.find((b) => b.fileId === 'f-a1')!;
    expect(ingressB.districtId).toBe('district:cap:cap-a');
    expect(ingressB.specCitations).toEqual(['openspec/specs/alpha/spec.md#L12-L24']);
    expect(proj.buildings.some((b) => b.path.includes('#L12'))).toBe(false);

    // `declared-only` anchors home district/plot with unverified satisfaction marked Unknown (`missing-evidence`).
    const declOnly = proj.buildings.find((b) => b.fileId === 'f-a2-decl-only')!;
    expect(declOnly.districtId).toBe('district:cap:cap-a');
    expect(declOnly.epistemicLabel).toBe('unknown');
    expect(declOnly.unknownReason).toBe('missing-evidence');

    // Unadopted capability renders proposed with `"unadopted"` plate and anchors NOTHING.
    const draftDist = proj.districts.find((d) => d.capabilityId === 'cap-draft')!;
    expect(draftDist.kind).toBe('unadopted-draft');
    expect(draftDist.unadopted).toBe(true);
    expect(draftDist.label).toContain('unadopted');
    expect(draftDist.buildingCount).toBe(0);
    const draftTarget = proj.buildings.find((b) => b.fileId === 'f-draft-target')!;
    expect(draftTarget.districtId).toBe('district:unmapped');
    expect(draftTarget.inferredHints?.some((h) => h.capabilityId === 'cap-draft' && h.hatched)).toBe(true);

    // Inferred (`llm-draft`) mapping annotates hatched with provenance without placing the building in cap-a.
    const hinted = proj.buildings.find((b) => b.fileId === 'f-inferred-hint')!;
    expect(hinted.districtId).toBe('district:unmapped');
    expect(hinted.epistemicLabel).toBe('unknown');
    expect(hinted.inferredHints?.every((h) => h.hatched && h.provenance.length > 0)).toBe(true);
    expect(hinted.inferredHints?.map((h) => h.capabilityId)).toEqual(['cap-b', 'cap-a']);

    // Plain unmapped stays in unmapped district.
    expect(proj.buildings.find((b) => b.fileId === 'f-unmapped-plain')!.districtId).toBe('district:unmapped');
  });

  it('preserves coordinates on rename, connects splits/merges with explicit succeeds edges, and resolves retired IDs without 404 or redirect (RFC9-6, RFC6-11)', () => {
    const snap1 = makeM1Snapshot({
      capabilities: [
        { id: 'cap-rename', name: 'Original Name', declaredBy: 'openspec/specs/rename/spec.md' },
        { id: 'cap-old-split', name: 'Monolith', declaredBy: 'openspec/specs/mono/spec.md' },
        { id: 'cap-merge-1', name: 'Part 1', declaredBy: 'openspec/specs/p1/spec.md' },
        { id: 'cap-merge-2', name: 'Part 2', declaredBy: 'openspec/specs/p2/spec.md' },
        { id: 'cap-retire', name: 'Legacy Auth', declaredBy: 'openspec/specs/legacy/spec.md' },
      ],
      files: [],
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
      ],
      files: [],
    });
    const proj2 = projectCity(snap2, { viewId: 'home-capability', layoutBaseline: baseline });

    // Rename keeps exact coordinates while updating label.
    const afterRename = proj2.districts.find((d) => d.id === 'district:cap:cap-rename')!;
    expect(afterRename.label).toBe('Renamed Capability');
    expect([afterRename.x, afterRename.z]).toEqual([beforeRename.x, beforeRename.z]);

    // Split and merge emit explicit `succeeds` edges.
    const succeedsIds = proj2.edges.filter((e) => e.relation === 'succeeds').map((e) => `${e.fromId}->${e.toId}`).sort();
    expect(succeedsIds).toEqual([
      'district:cap:cap-merged->district:cap:cap-merge-1',
      'district:cap:cap-merged->district:cap:cap-merge-2',
      'district:cap:cap-split-a->district:cap:cap-old-split',
      'district:cap:cap-split-b->district:cap:cap-old-split',
    ]);

    // Retired district ghosts in place and resolves stably per RFC6-11 without 404 or redirect.
    const afterRetire = proj2.districts.find((d) => d.id === 'district:cap:cap-retire')!;
    expect(afterRetire.kind).toBe('retired-ghost');
    expect(afterRetire.retired).toBe(true);
    expect([afterRetire.x, afterRetire.z]).toEqual([beforeRetire.x, beforeRetire.z]);

    const resolvedRetire = resolveEntityReference(snap2, 'district:cap:cap-retire', captureLayoutBaseline(proj2));
    expect(resolvedRetire.outcome).toBe('retired');
    expect(resolvedRetire.httpStatus).toBe(200);
    expect(resolvedRetire.autoRedirected).toBe(false);
    expect(resolvedRetire.ghosted).toBe(true);

    const resolvedSplitPred = resolveEntityReference(snap2, 'cap-old-split');
    expect(resolvedSplitPred.outcome).toBe('retired');
    expect(resolvedSplitPred.successorIds).toEqual(['cap-split-a', 'cap-split-b']);
  });

  it('projects portfolio append-stably, fails closed on unregistered profile relations and missing workspace governance store (RFC9-8, RFC9-8(a), RFC9-9)', () => {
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

    // Registered mutual renders declared; one-sided renders unconfirmed-asymmetric; unregistered fails closed; inferred stays non-anchoring.
    expect(p1.edges).toHaveLength(2);
    expect(p1.edges.find((e) => e.fromId === 'project:proj-web')?.confirmationState).toBe('declared');
    expect(p1.edges.find((e) => e.fromId === 'project:proj-cli')?.confirmationState).toBe('unconfirmed-asymmetric');
    expect(p1.rejectedProfileRelations).toHaveLength(1);
    expect(p1.rejectedProfileRelations[0]!.relation).toBe('unregistered-custom-link');
    expect(p1.nonAnchoringInferredRelations).toHaveLength(1);

    // Appending a 4th project preserves existing project coordinates append-stably.
    const p2 = projectPortfolio({
      ...workspace,
      baseline: p1.projects.map((p) => ({ projectId: p.projectId, x: p.x, z: p.z, width: p.width, depth: p.depth })),
      projects: [...workspace.projects, { projectId: 'proj-docs', name: 'Docs', group: 'core', order: 0 }],
    });
    for (const orig of p1.projects) {
      const next = p2.projects.find((p) => p.projectId === orig.projectId)!;
      expect([next.x, next.z]).toEqual([orig.x, orig.z]);
    }

    // Portfolio re-lay fails closed without adopted workspace governance store, or if stored in workspace-manifest / local.
    expect(requestPortfolioRelay(workspace, 'A-200')).toMatchObject({ ok: false, status: 'refused-fail-closed', coordinatesChanged: false });
    expect(
      requestPortfolioRelay(
        { ...workspace, workspaceGovernanceStore: { adopted: true, adoptionRef: 'A-199', storeLocation: 'workspace-manifest' } },
        'A-200',
      ),
    ).toMatchObject({ ok: false, status: 'refused-fail-closed', coordinatesChanged: false });
    expect(
      requestPortfolioRelay(
        { ...workspace, workspaceGovernanceStore: { adopted: true, adoptionRef: 'A-199', storeLocation: 'local' } },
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
  it('is order-independent, append-stable across refactor/metrics/as-of/lens/extent growth, and separates edge channels with RFC9-9(b) dual evidence & backlog partition', () => {
    const baseSnap = makeM1Snapshot({
      capabilities: [
        { id: 'cap-a', name: 'Alpha', declaredBy: 'openspec/specs/alpha/spec.md', dependsOn: ['cap-b', 'cap-ghost-missing'] },
        { id: 'cap-b', name: 'Beta', declaredBy: 'openspec/specs/beta/spec.md' },
        { id: 'cap-c', name: 'Gamma', declaredBy: 'openspec/specs/gamma/spec.md' },
      ],
    });

    const run1 = projectCity(baseSnap, { viewId: 'home-capability' });
    const run2 = projectCity(baseSnap, { viewId: 'home-capability' });
    expect(run1.projectionDigest).toBe(run2.projectionDigest);

    // Permute declaration + file order -> identical coordinates & digest.
    const permuted = makeM1Snapshot({
      capabilities: [...baseSnap.capabilities].reverse(),
      files: [...baseSnap.files].reverse(),
    });
    const runPerm = projectCity(permuted, { viewId: 'home-capability' });
    expect(runPerm.projectionDigest).toBe(run1.projectionDigest);

    // Forbidden-churn events: mapping-preserving path refactor (same file.id), metric & footprint-band jump, new asOfInstant, lens switch.
    const baseline = captureLayoutBaseline(run1, { adoptionRef: 'A-522' });
    const churnedSnap = makeM1Snapshot({
      evaluation: { ...baseSnap.evaluation, asOfInstant: '2026-12-20T00:00:00Z', snapshotRevision: 'rev-m1-002' },
      capabilities: [
        ...baseSnap.capabilities,
        { id: 'cap-d', name: 'Delta', declaredBy: 'openspec/specs/delta/spec.md', dependsOn: ['cap-a'] },
      ],
      files: [
        ...baseSnap.files.map((f) =>
          f.id === 'f-a1'
            ? { ...f, path: 'src/renamed_alpha/moved_ingress.ts', lineCount: 1450, commitCount: 99 }
            : f,
        ),
        // Overflow cap-a past initial extent (and beyond one annex cap to test unbounded #annex-N).
        ...Array.from({ length: 30 }, (_, i) => ({
          id: `f-a-extra-${String(i).padStart(2, '0')}`,
          path: `src/alpha/extra_${i}.ts`,
          resourceKind: 'code' as const,
          language: 'typescript',
          lineCount: 120,
          sizeBytes: 2500,
          commitCount: 1,
          lastCommitDaysAgo: 1,
          hasPairedTest: true,
          testFileCount: 1,
          imports: ['src/beta/worker.ts'],
          structurallyRelatedTo: ['src/gamma/helper.ts'],
          executionDependsOn: ['src/beta/worker.ts'],
          capabilityIds: ['cap-a'],
          mappingSource: 'declared-map' as const,
        })),
      ],
    });

    const churnedArch = projectCity(churnedSnap, { viewId: 'home-capability', lensId: 'architecture', layoutBaseline: baseline });
    const churnedMat = projectCity(churnedSnap, { viewId: 'home-capability', lensId: 'maturity', layoutBaseline: baseline });

    for (const orig of run1.buildings) {
      const afterArch = churnedArch.buildings.find((b) => b.fileId === orig.fileId)!;
      const afterMat = churnedMat.buildings.find((b) => b.fileId === orig.fileId)!;
      expect([afterArch.x, afterArch.z], orig.fileId).toEqual([orig.x, orig.z]);
      expect([afterMat.x, afterMat.z], orig.fileId).toEqual([orig.x, orig.z]);
    }
    // Unbounded annex overflow (#annex-1 and #annex-2).
    expect(churnedArch.districts.some((d) => d.id === 'district:cap:cap-a#annex-1')).toBe(true);
    expect(churnedArch.districts.some((d) => d.id === 'district:cap:cap-a#annex-2')).toBe(true);

    // Observed, structural, and execution edges render strictly on the edge channel (nonPositionalOnly: true).
    expect(churnedArch.edges.some((e) => e.relation === 'observed-import' && e.nonPositionalOnly)).toBe(true);
    expect(churnedArch.edges.some((e) => e.relation === 'structurally-related' && e.nonPositionalOnly)).toBe(true);
    expect(churnedArch.edges.some((e) => e.relation === 'execution-depends-on' && e.nonPositionalOnly)).toBe(true);

    // Honored edge has dual evidence paths; unplaced endpoint is `unknown` (`missing-declaration`, excluded from backlog);
    // backlog is partitioned into refreshClearable and structurallyUnhonorable.
    const honoredDep = churnedArch.edges.find((e) => e.id === 'edge:dep:cap-a->cap-b')!;
    expect(honoredDep.positionalState).toBe('honored');
    expect(honoredDep.evidencePaths).toHaveLength(2);
    expect(honoredDep.evidencePaths![0]).toBe('openspec/specs/alpha/spec.md');
    expect(honoredDep.evidencePaths![1]).toContain('layout:orrery-grid-v2:');

    const missingDep = churnedArch.edges.find((e) => e.id === 'edge:dep:cap-a->cap-ghost-missing')!;
    expect(missingDep.positionalState).toBe('unknown');
    expect(missingDep.unknownReason).toBe('missing-declaration');
    expect(missingDep.backlogCategory).toBeNull();
    expect(churnedArch.aggregates.declaredDependencyBacklog.unknown).toBe(1);
    const totalNotHonored =
      churnedArch.aggregates.declaredDependencyBacklog.refreshClearable +
      churnedArch.aggregates.declaredDependencyBacklog.structurallyUnhonorable;
    expect(totalNotHonored).toBe(
      churnedArch.edges.filter((e) => e.relation === 'declared-dependency' && e.positionalState === 'not-honored').length,
    );
  });

  it('emits 3-line proximity legend by default and switches line 3 to "undecidable at this fidelity" ONLY on explicit region suppression (RFC9-9(a))', () => {
    const defaultLegend = generateLegend('home-capability', 'architecture', true);
    const prox = defaultLegend.entries.find((e) => e.id === 'proximity:capability-home')!;
    expect(prox.legendSummary).toContain('Declared containment');
    expect(prox.legendSummary).toContain('Declared relatedness, best-effort');
    expect(prox.legendSummary).toContain('Residual adjacency — carries no meaning');
    expect(prox.legendSummary).not.toContain('undecidable at this fidelity');

    const suppressedProj = projectCity(makeM1Snapshot(), {
      viewId: 'home-capability',
      suppressDeclaredDependencyRegions: ['district:cap:cap-a'],
    });
    const suppProx = suppressedProj.legend.entries.find((e) => e.id === 'proximity:capability-home')!;
    expect(suppProx.legendSummary).toContain('undecidable at this fidelity');
    expect(suppressedProj.suppressedDeclaredDependencyRegions).toEqual(['district:cap:cap-a']);
  });

  it('enforces RFC9-13 hidden counts without altering visible truth, RFC9-15(b)/16(c)/(d)/18 governed relocation, and RFC9-13(a) stamped camera restoration', () => {
    const snap = makeM1Snapshot();
    const unfiltered = projectCity(snap, { viewId: 'home-capability' });
    const filtered = projectCity(snap, {
      viewId: 'home-capability',
      activeFilters: { excludePathPrefixes: ['src/unmapped/', 'src/draft/', 'src/gamma/'] },
    });
    expect(filtered.hiddenItems.hiddenCount).toBe(4);
    expect(filtered.hiddenItems.persistentBanner).toContain('4 hidden');
    // Visible buildings keep identical truth encodings (height, color, epistemicLabel, import counts).
    for (const b of filtered.buildings) {
      const orig = unfiltered.buildings.find((x) => x.id === b.id)!;
      expect([b.height, b.color, b.epistemicLabel, b.importCount, b.importedByCount]).toEqual([
        orig.height,
        orig.color,
        orig.epistemicLabel,
        orig.importCount,
        orig.importedByCount,
      ]);
    }

    // RFC9-18: layout registry validation fails closed if outside `.syzygy/map/**` or lacking adoptionRef.
    expect(
      validateLayoutRegistryEntry({
        layoutVersion: 'orrery-grid-v2',
        baselineDigest: 'abc',
        adoptionRef: null,
        storageNamespace: '.syzygy/map/**',
      }),
    ).toMatchObject({ valid: false, epistemicLabel: 'unknown' });
    expect(
      validateLayoutRegistryEntry({
        layoutVersion: 'orrery-grid-v2',
        baselineDigest: 'abc',
        adoptionRef: 'A-522',
        storageNamespace: '.syzygy/local/',
      }),
    ).toMatchObject({ valid: false, epistemicLabel: 'unknown' });
    expect(
      validateLayoutRegistryEntry({
        layoutVersion: 'orrery-grid-v2',
        baselineDigest: 'abc',
        adoptionRef: 'A-522',
        storageNamespace: '.syzygy/map/**',
      }),
    ).toMatchObject({ valid: true, epistemicLabel: 'observed' });

    // RFC9-15(b), RFC9-16(c), RFC9-16(d): governed relocation gate.
    expect(
      requestLayoutRegeneration({
        scope: 'full',
        trigger: 'declared-placement-change',
        oldVersion: 'v2',
        newVersion: 'v2',
        governingLink: 'decisions/A-600',
        beforeProjectionDigest: 'd1',
        afterProjectionDigest: 'd2',
      }),
    ).toMatchObject({ ok: true, status: 'relocated-by-declaration' });

    expect(
      requestLayoutRegeneration({
        scope: 'partial-zone',
        trigger: 'layout-version-change',
        oldVersion: 'v2',
        newVersion: 'v3',
        adoptionRef: 'A-601',
        rationale: 'partial attempt',
        beforeProjectionDigest: 'd1',
        afterProjectionDigest: 'd2',
      }),
    ).toMatchObject({ ok: false, status: 'refused-fail-closed' });

    expect(
      requestLayoutRegeneration({
        scope: 'full',
        trigger: 'layout-version-change',
        oldVersion: 'v2',
        newVersion: 'v2.1',
        assertedEquivalenceWithoutCheck: true,
        beforeProjectionDigest: 'd1',
        afterProjectionDigest: 'd1',
      }),
    ).toMatchObject({ ok: false, status: 'refused-fail-closed' });

    expect(
      requestLayoutRegeneration({
        scope: 'full',
        trigger: 'layout-version-change',
        oldVersion: 'v2',
        newVersion: 'v2.1',
        equivalenceCheck: {
          checkId: 'eq-check-01',
          oldVersion: 'v2',
          newVersion: 'v2.1',
          inputSpaceSummary: 'all-home-fixtures-2026-12-15',
          identicalCoordinatesVerified: true,
          recordedAt: '2026-12-15T00:00:00Z',
        },
        beforeProjectionDigest: 'd1',
        afterProjectionDigest: 'd1',
      }),
    ).toMatchObject({ ok: true, status: 'carve-out-equivalent', event: null });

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
    expect(fullReorg.status).toBe('reorganised-full');
    expect(fullReorg.event).toMatchObject({
      oldVersion: 'orrery-grid-v2',
      newVersion: 'orrery-grid-v3',
      adoptionRef: 'A-602',
      scope: 'full',
    });

    // RFC9-13(a): Stamped camera bookmark restoration & stale-layout refusal until explicit user confirmation.
    const baseV2 = captureLayoutBaseline(unfiltered);
    const bookmark = stampCameraBookmark({
      bookmarkId: 'bm-alpha',
      projection: unfiltered,
      baseline: baseV2,
      entityId: 'district:cap:cap-a',
      coordinates: { x: 10, z: 5, zoom: 18 },
      savedAt: '2026-12-15T00:00:00Z',
    });
    expect(bookmark.storageNamespace).toBe('.syzygy/local/');
    expect(restoreCameraBookmark(bookmark, unfiltered, { currentBaseline: baseV2 }).status).toBe('restored-exact');

    const projV3 = projectCity(snap, { viewId: 'home-capability', layoutVersion: 'orrery-grid-v3' });
    const baseV3 = captureLayoutBaseline(projV3);
    const refused = restoreCameraBookmark(bookmark, projV3, {
      currentBaseline: baseV3,
      reorganisationEventRef: fullReorg.event!.eventId,
    });
    expect(refused.status).toBe('stale-layout-refused');
    expect(refused.savedVersion).toBe('orrery-grid-v2');
    expect(refused.currentVersion).toBe('orrery-grid-v3');
    expect(refused.reorganisationEventRef).toBe(fullReorg.event!.eventId);
    expect(refused.rawCoordinatesApplied).toBe(false);
    expect(refused.resolvedEntityAnchor?.entityId).toBe('district:cap:cap-a');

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
  it('handles all 4 multi-capability placement cases, RFC9-19(a) analytical plane, and RFC9-21 identity counting without double-counting', () => {
    const snap = makeM1Snapshot({
      capabilities: [
        { id: 'cap-a', name: 'Alpha', declaredBy: 'openspec/specs/alpha/spec.md' },
        { id: 'cap-b', name: 'Beta', declaredBy: 'openspec/specs/beta/spec.md' },
        { id: 'cap-c', name: 'Gamma', declaredBy: 'openspec/specs/gamma/spec.md' },
      ],
      files: [
        // 3 unique in cap-a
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
        // 3 unique in cap-b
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
        // 1) Shared infrastructure declaration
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
        // 2) Primary capability with non-clone presence links to cap-b & cap-c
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
        // 3) Placement undeclared (missing-declaration, no heuristic tie-break)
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
        // 4) Competing placements -> Contradiction (Unknown-placed), counted in NEITHER candidate district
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
      ],
    });

    const home = projectCity(snap, { viewId: 'home-capability' });
    const infraB = home.buildings.find((b) => b.fileId === 'f-shared-infra')!;
    const primaryB = home.buildings.find((b) => b.fileId === 'f-shared-primary')!;
    const undeclB = home.buildings.find((b) => b.fileId === 'f-shared-undecl')!;
    const conflictB = home.buildings.find((b) => b.fileId === 'f-shared-conflict')!;

    expect(infraB.districtId).toBe('district:shared-infrastructure');
    expect(primaryB.districtId).toBe('district:cap:cap-a');
    expect(primaryB.presenceLinks).toEqual([
      { capabilityId: 'cap-b', districtId: 'district:cap:cap-b', kernelSelectionId: 'bldg:f-shared-primary', nonClone: true },
      { capabilityId: 'cap-c', districtId: 'district:cap:cap-c', kernelSelectionId: 'bldg:f-shared-primary', nonClone: true },
    ]);
    // Single building identity — zero clones.
    expect(home.buildings.filter((b) => b.fileId === 'f-shared-primary')).toHaveLength(1);

    expect(undeclB.districtId).toBe('district:placement-undeclared');
    expect(undeclB.unknownReason).toBe('missing-declaration');

    expect(conflictB.districtId).toBe('district:unknown-placed-contradictions');
    expect(conflictB.unknownReason).toBe('contradicted-pending-adjudication');
    expect(conflictB.conflictMarker).toBe(true);
    expect(conflictB.adjudicationRoute).toBe('adjudicate:placement:f-shared-conflict');

    // RFC9-21 identity-based counting: cap-a has 3 unique + 2 valid shared (infra + primary; NOT conflict!) = 5 members.
    const distA = home.districts.find((d) => d.capabilityId === 'cap-a')!;
    expect(distA.memberCount).toBe(5);
    expect(distA.sharedContributionCount).toBe(2);
    expect(distA.sharedDisclosure).toBe('2 shared, counted once at project scope');

    // cap-b has 3 unique + 3 valid shared (infra + primary + undecl; NOT conflict!) = 6 members.
    const distB = home.districts.find((d) => d.capabilityId === 'cap-b')!;
    expect(distB.memberCount).toBe(6);
    expect(distB.sharedContributionCount).toBe(3);
    expect(distB.sharedDisclosure).toBe('3 shared, counted once at project scope');

    // Project total counts 10 distinct identities (3 + 3 + 4), never summing districts.
    expect(home.aggregates.totalBuildings).toBe(10);

    // Pure 3+3+2 scenario from REQ-003 S2: 5 + 5 districts -> 8 distinct project identities.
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
    expect(s2Home.districts.find((d) => d.capabilityId === 'cap-a')!.sharedDisclosure).toBe(
      '2 shared, counted once at project scope',
    );
    expect(s2Home.districts.find((d) => d.capabilityId === 'cap-b')!.memberCount).toBe(5);
    expect(s2Home.aggregates.totalBuildings).toBe(8);

    // RFC9-19(a): Component / architecture analytical plane renders full multi-capability edges for ALL 4 shared components.
    const compPlane = projectCity(snap, { viewId: 'component-architecture' });
    expect(compPlane.isHomeGeography).toBe(false);
    expect(compPlane.analyticalMarker).toContain('not Home Geography');
    for (const fid of ['f-shared-infra', 'f-shared-primary', 'f-shared-undecl', 'f-shared-conflict']) {
      const capEdges = compPlane.edges.filter((e) => e.relation === 'multi-capability-presence' && e.fromId === `bldg:${fid}`);
      expect(capEdges.length, fid).toBeGreaterThanOrEqual(2);
    }
  });

  it('renders toggleable repository and trust-authority overlays without splitting capability districts (RFC9-22, RFC9-23, RFC6-26)', () => {
    const snap = makeM1Snapshot({
      repositories: [
        { id: 'repo-main', label: 'Primary Repo', availability: 'available' },
        { id: 'repo-secondary', label: 'Partner Repo', availability: 'unconsented' },
        { id: 'repo-offline', label: 'Offline Mirror', availability: 'unavailable' },
      ],
      authorityBoundaries: {
        governanceRoot: '.syzygy/',
        directWriteNamespaces: ['.syzygy/**', 'openspec/**'],
        adapters: [
          { id: 'adapter-git', kind: 'read-only-git', authorizationState: 'authorized' },
          { id: 'adapter-ci', kind: 'forge-ci', authorizationState: 'unconsented' },
        ],
        declaredEgressProviders: [
          { id: 'egress-local', label: 'Loopback Ollama', declaredBy: '.syzygy/governance/egress.yaml' },
        ],
        executionProfiles: [
          { id: 'profile-daemon', mode: 'daemon-never-executes', isolationClass: 'read-only' },
          { id: 'profile-agent', mode: 'sandboxed-agent', isolationClass: 'container-sandbox' },
        ],
      },
      secretExclusions: {
        sealedZoneCount: 0,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: true,
        excludedPathDigests: [],
      },
    });

    const withoutOverlays = projectCity(snap, { viewId: 'home-capability' });
    const withOverlays = projectCity(snap, {
      viewId: 'home-capability',
      overlays: { repositoryMembership: true, authorityBoundaries: true },
    });

    // Toggling overlays NEVER splits capability districts or moves buildings.
    expect(withOverlays.districts.map((d) => [d.id, d.x, d.z])).toEqual(
      withoutOverlays.districts.map((d) => [d.id, d.x, d.z]),
    );
    expect(withOverlays.buildings.map((b) => [b.id, b.x, b.z])).toEqual(
      withoutOverlays.buildings.map((b) => [b.id, b.x, b.z]),
    );

    // Unavailable / unconsented repositories render as walled Unknown-filled policy zones (RFC6-26).
    const repoZones = withOverlays.overlays!.repositoryMembership!;
    const unconsented = repoZones.find((r) => r.repositoryId === 'repo-secondary')!;
    expect(unconsented).toMatchObject({
      walledUnknownZone: true,
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
      policyState: 'policy-zone',
      splitsCapabilities: false,
    });
    const unavailable = repoZones.find((r) => r.repositoryId === 'repo-offline')!;
    expect(unavailable).toMatchObject({
      walledUnknownZone: true,
      epistemicLabel: 'unknown',
      unknownReason: 'source-uncaptured-or-unreachable',
      policyState: 'policy-zone',
      splitsCapabilities: false,
    });

    // Authority overlay surfaces VIS-5 governance root, adapters, SEC-2 egress, SEC-3 execution profiles, SEC-5 sealed secrets.
    const auth = withOverlays.overlays!.authorityBoundaries!;
    expect(auth.governanceRoot.soleDirectProjectContentWriteRoot).toBe(true);
    expect(auth.adapters).toHaveLength(2);
    expect(auth.declaredEgressProviders).toHaveLength(1);
    expect(auth.executionProfiles.some((p) => p.mode === 'daemon-never-executes')).toBe(true);
    expect(auth.secretZones.sealedMarker).toBe(true);
    expect(auth.secretZones.disclosedCount).toBeNull();
    expect(auth.secretZones.minimumAggregationThreshold).toBe(3);
  });
});
