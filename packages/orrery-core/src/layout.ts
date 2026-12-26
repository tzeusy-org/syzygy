import { sha256Hex } from './hash.js';
import { buildAuthorityOverlay, buildRepositoryOverlay } from './overlays.js';
import { generateLegend, requireRegisteredChannel, resolveViewChannels } from './registry.js';
import { formatSnapshotSecretDisclosure } from './sec5-screen.js';
import {
  MAP_SURFACE_API_NAME,
  type ActiveFilterOptions,
  type BuildingTransition,
  type Cap1RenderingTier,
  type CityAggregates,
  type CityBuilding,
  type CityDistrict,
  type CityEdge,
  type CityProjection,
  type CityRoad,
  type CityTableRow,
  type CohortDispersionBucket,
  type DistrictComponentBlock,
  type EpistemicLabel,
  type FixedGridBuildingSlot,
  type FixedGridDistrictSlot,
  type FixedGridLock,
  type HiddenItemsDisclosure,
  type HomeLensId,
  type InferredCapabilityHint,
  type LayoutBaseline,
  type LayoutBaselineEntry,
  type MappingSourceKind,
  type OrreryCapability,
  type OrrerySnapshot,
  type OrrerySnapshotFile,
  type PlacementKind,
  type PresenceLinkMarker,
  type ProjectionOptions,
  type ProjectionOverlays,
  type ResourceKind,
  type TestLinkageKind,
  type UnknownReason,
  type ViewId,
  type ViewTransitionSummary,
} from './types.js';

const PARCEL_SIZE = 1.6;
const PARCEL_GAP = 0.45;
const COLLECTOR_GAP = 1.05;
const BLOCK_PARCELS = 2; // 2x2 buildings per city block (Cities: Skylines grid rhythm)
const DISTRICT_PAD = 1.25;
const AVENUE_GAP = 2.8;
const UNKNOWN_STUB_HEIGHT = 1.15;
const DOC_BASE_HEIGHT = 0.85;
const VAULT_BASE_HEIGHT = 1.25;
const ADJACENCY_EPS = 0.55;

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function shortLabel(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] ?? path;
}

function isCivicKind(kind: ResourceKind): boolean {
  return kind === 'doc' || kind === 'spec' || kind === 'ontology';
}

function deriveCrateOrGroup(file: OrrerySnapshotFile): string {
  if (file.crateOrGroup !== undefined && file.crateOrGroup.trim() !== '') {
    return file.crateOrGroup.trim();
  }
  const parts = file.path.split('/');
  if (parts.length >= 2 && (parts[0] === 'core' || parts[0] === 'packages' || parts[0] === 'apps')) {
    return `${parts[0]}/${parts[1]}`;
  }
  return parts.length > 1 ? parts[0]! : '(root)';
}

function resolveTestLinkage(file: OrrerySnapshotFile): TestLinkageKind {
  if (file.testLinkage !== undefined) return file.testLinkage;
  if (file.hasPairedTest === true) return 'stem-paired';
  if (file.hasPairedTest === false) return 'none';
  return 'unknown';
}

function parcelOffset(index: number): number {
  const blockIndex = Math.floor(index / BLOCK_PARCELS);
  return index * (PARCEL_SIZE + PARCEL_GAP) + blockIndex * (COLLECTOR_GAP - PARCEL_GAP);
}

function gridExtent(count: number): number {
  if (count <= 0) return PARCEL_SIZE;
  return parcelOffset(count - 1) + PARCEL_SIZE;
}

function gridColsFor(count: number): number {
  if (count <= 4) return 2;
  const raw = Math.ceil(Math.sqrt(count * 1.2));
  return raw % 2 === 1 ? raw + 1 : raw;
}

const UNIT_BLOCK_W = round3(gridExtent(2) + DISTRICT_PAD * 2);
const UNIT_STRIDE = round3(UNIT_BLOCK_W + AVENUE_GAP);

function snapMunicipalWidth(rawWidth: number): number {
  const blocks = Math.max(1, Math.ceil((rawWidth + AVENUE_GAP - 0.001) / UNIT_STRIDE));
  return round3(blocks * UNIT_STRIDE - AVENUE_GAP);
}

function districtFootprintFor(count: number, headroom: boolean): { cols: number; rows: number; width: number; depth: number } {
  if (count === 0) {
    return {
      cols: 2,
      rows: 1,
      width: UNIT_BLOCK_W,
      depth: round3(gridExtent(1) + DISTRICT_PAD * 2),
    };
  }
  // Reserve modest 2x2 block headroom at Home regeneration so small appends fit without spawning annexes.
  const targetSlots = headroom ? Math.max(count, Math.ceil(count * 1.25)) : count;
  const cols = gridColsFor(targetSlots);
  const rows = Math.max(1, Math.ceil(targetSlots / cols));
  const rawWidth = round3(gridExtent(cols) + DISTRICT_PAD * 2);
  return {
    cols,
    rows,
    width: snapMunicipalWidth(rawWidth),
    depth: round3(gridExtent(rows) + DISTRICT_PAD * 2),
  };
}

export function scaleLocHeightValue(lineCount: number): number {
  const safe = Math.max(0, Number.isFinite(lineCount) ? lineCount : 0);
  const normalized = Math.log1p(safe) / Math.log1p(1200);
  return round3(1.0 + Math.min(1.35, normalized) * 7.8);
}

function scaleLocHeight(file: OrrerySnapshotFile): { readonly height: number; readonly unknown: boolean } {
  if (file.resourceKind === 'vault') {
    const members = Math.max(1, file.vaultMemberCount ?? 1);
    return { height: round3(VAULT_BASE_HEIGHT + Math.min(1.4, Math.log10(members) * 0.5)), unknown: false };
  }
  if (file.lineCount === null || !Number.isFinite(file.lineCount) || file.lineCount < 0) {
    return { height: UNKNOWN_STUB_HEIGHT, unknown: true };
  }
  if (isCivicKind(file.resourceKind)) {
    const h = DOC_BASE_HEIGHT + Math.min(1.35, Math.log10(Math.max(10, file.lineCount)) * 0.42);
    return { height: round3(h), unknown: false };
  }
  // Log-linear tower heights: 30 LOC ~1.5u, 250 LOC ~4.0u, 1200+ LOC ~9.0u.
  return { height: scaleLocHeightValue(file.lineCount), unknown: false };
}

function scaleMaturityHeight(
  file: OrrerySnapshotFile,
  selfObservation: boolean,
): { readonly height: number; readonly unknown: boolean } {
  if (file.resourceKind === 'vault' || isCivicKind(file.resourceKind)) {
    return scaleLocHeight(file);
  }
  if (selfObservation) {
    // V5: self-observation never certifies Syzygy's own maturity/alignment (trust-and-evidence.md).
    return { height: UNKNOWN_STUB_HEIGHT, unknown: true };
  }
  const linkage = resolveTestLinkage(file);
  if (linkage === 'none' || linkage === 'unknown') {
    return { height: UNKNOWN_STUB_HEIGHT, unknown: true };
  }
  const commits = Math.max(0, file.commitCount ?? 0);
  const tests = Math.max(1, file.testFileCount ?? 1);
  const linkageBonus = linkage === 'direct-import' || linkage === 'inline' ? 1.15 : linkage === 'stem-paired' ? 0.9 : 0.45;
  const score = Math.log1p(commits) * 1.45 + Math.log1p(tests) * 1.65 + linkageBonus;
  return { height: round3(1.5 + Math.min(7.5, score)), unknown: false };
}

function scaleCouplingHeight(degree: number, file: OrrerySnapshotFile): { readonly height: number; readonly unknown: boolean } {
  if (file.resourceKind === 'vault') {
    return scaleLocHeight(file);
  }
  if (isCivicKind(file.resourceKind)) {
    return { height: round3(DOC_BASE_HEIGHT + Math.min(1.2, degree * 0.22)), unknown: false };
  }
  const h = 1.2 + Math.min(8.0, Math.log1p(degree) * 2.55);
  return { height: round3(h), unknown: false };
}

type MaturityBand = 'direct-stable' | 'crate-stable' | 'active-churn' | 'verification-absent' | 'civic-docs' | 'vault-corpus';

function classifyMaturityBand(file: OrrerySnapshotFile, selfObservation: boolean): MaturityBand {
  if (file.resourceKind === 'vault') return 'vault-corpus';
  if (isCivicKind(file.resourceKind)) return 'civic-docs';
  if (selfObservation) return 'verification-absent';
  const linkage = resolveTestLinkage(file);
  if (linkage === 'none' || linkage === 'unknown') return 'verification-absent';
  const recentChurn = (file.commitCount ?? 0) >= 6 && (file.lastCommitDaysAgo ?? 999) <= 14;
  if (recentChurn) return 'active-churn';
  if (linkage === 'direct-import' || linkage === 'stem-paired' || linkage === 'inline') {
    return 'direct-stable';
  }
  return 'crate-stable';
}

function architectureColor(
  file: OrrerySnapshotFile,
  isUnknown: boolean,
): { readonly color: string; readonly band: string; readonly unknown: boolean } {
  if (file.resourceKind === 'vault') return { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
  if (isUnknown) return { color: '#6e747d', band: 'Unknown / Unmapped', unknown: true };
  if (isCivicKind(file.resourceKind)) {
    const label =
      file.resourceKind === 'spec'
        ? 'Spec (OpenSpec)'
        : file.resourceKind === 'ontology'
          ? 'Ontology (TTL)'
          : 'Docs';
    return { color: '#a88346', band: label, unknown: false };
  }
  if (file.resourceKind === 'test' || file.resourceKind === 'config' || file.language === 'shell') {
    return { color: '#7b6aa1', band: 'Shell / Test / Config', unknown: false };
  }
  if (file.language === 'rust') return { color: '#b55d47', band: 'Rust', unknown: false };
  if (file.language === 'python') return { color: '#b06584', band: 'Python', unknown: false };
  return { color: '#34789c', band: 'TypeScript / JS', unknown: false };
}

function churnHotspotColor(
  file: OrrerySnapshotFile,
): { readonly color: string; readonly band: string; readonly unknown: boolean } {
  if (file.resourceKind === 'vault') return { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
  if (isCivicKind(file.resourceKind)) return { color: '#9c8055', band: 'Docs / Specs / Ontologies', unknown: false };
  if (file.commitCount === null) return { color: '#6e747d', band: 'Unmeasured (Unknown)', unknown: true };
  const commits = file.commitCount;
  const recent14 = file.lastCommitDaysAgo !== null && file.lastCommitDaysAgo <= 14;
  const recent30 = file.lastCommitDaysAgo !== null && file.lastCommitDaysAgo <= 30;
  if (commits >= 20 || (commits >= 10 && recent14)) {
    return { color: '#bf5a46', band: 'Hotspot (<=14d & 10+ / 20+)', unknown: false };
  }
  if (commits >= 10 || (commits >= 6 && recent30)) {
    return { color: '#c28d38', band: 'Active (<=30d / 10+)', unknown: false };
  }
  if (commits >= 3) {
    return { color: '#6973a6', band: 'Steady (3–9 commits)', unknown: false };
  }
  return { color: '#387c94', band: 'Dormant / Stable', unknown: false };
}

function couplingDirectionColor(
  inDeg: number,
  outDeg: number,
  file: OrrerySnapshotFile,
  isUnknown: boolean,
): { readonly color: string; readonly band: string; readonly unknown: boolean } {
  if (file.resourceKind === 'vault') return { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
  if (isCivicKind(file.resourceKind)) return { color: '#9c8055', band: 'Docs / Specs / Ontologies', unknown: false };
  if (isUnknown) return { color: '#6e747d', band: 'Unknown', unknown: true };
  const total = inDeg + outDeg;
  if (total <= 1) return { color: '#6973a6', band: 'Leaf / Low (0–1)', unknown: false };
  if (inDeg >= 2 && inDeg > outDeg * 1.5) return { color: '#387c94', band: 'Core (High Fan-In)', unknown: false };
  if (outDeg >= 2 && outDeg > inDeg * 1.5) return { color: '#c28d38', band: 'Orchestrator (High Fan-Out)', unknown: false };
  if (inDeg >= 2 && outDeg >= 2) return { color: '#bf5a46', band: 'Bidirectional Hub', unknown: false };
  if (inDeg > outDeg) return { color: '#387c94', band: 'Core (High Fan-In)', unknown: false };
  return { color: '#c28d38', band: 'Orchestrator (High Fan-Out)', unknown: false };
}

function locHeatmapColor(file: OrrerySnapshotFile): { readonly color: string; readonly band: string; readonly unknown: boolean } {
  if (file.resourceKind === 'vault') return { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
  if (isCivicKind(file.resourceKind)) return { color: '#a2814c', band: 'Docs / Specs / Ontologies', unknown: false };
  if (file.lineCount === null) return { color: '#6e747d', band: 'Unmeasured (Unknown)', unknown: true };
  if (file.lineCount >= 900) return { color: '#bf5a46', band: 'Very Large (900+ LOC)', unknown: false };
  if (file.lineCount >= 400) return { color: '#c28d38', band: 'Large (400–899 LOC)', unknown: false };
  if (file.lineCount >= 120) return { color: '#6973a6', band: 'Medium (120–399 LOC)', unknown: false };
  return { color: '#387c94', band: 'Small (1–119 LOC)', unknown: false };
}

function maturityHeatmapColor(
  file: OrrerySnapshotFile,
  selfObservation: boolean,
): { readonly color: string; readonly band: string; readonly unknown: boolean } {
  const band = classifyMaturityBand(file, selfObservation);
  if (band === 'vault-corpus') return { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
  if (band === 'civic-docs') return { color: '#9c8055', band: 'Docs / Specs / Ontologies', unknown: false };
  if (band === 'verification-absent') {
    const linkage = resolveTestLinkage(file);
    return {
      color: '#6e747d',
      band: selfObservation
        ? 'Self-observed uncertified (Unknown)'
        : linkage === 'unknown'
          ? 'Test linkage unobserved (Unknown language)'
          : 'No static test linkage observed (Unknown)',
      unknown: true,
    };
  }
  if (band === 'active-churn') return { color: '#c48836', band: 'Active churn (>=6 commits, <=14d)', unknown: false };
  if (band === 'direct-stable') return { color: '#3b73a3', band: 'Direct test-linked & stable', unknown: false };
  return { color: '#53829e', band: 'Crate test-linked & stable', unknown: false };
}

function scaleVerificationHeight(
  file: OrrerySnapshotFile,
  selfObservation: boolean,
): { readonly height: number; readonly unknown: boolean } {
  if (file.resourceKind === 'vault' || isCivicKind(file.resourceKind)) {
    return scaleLocHeight(file);
  }
  if (selfObservation || !file.verificationRecord?.executed || file.verificationRecord.status === 'unknown') {
    return { height: UNKNOWN_STUB_HEIGHT, unknown: true };
  }
  return { height: file.verificationRecord.status === 'passed' ? 4.2 : 3.2, unknown: false };
}

function verificationStatusColor(
  file: OrrerySnapshotFile,
  selfObservation: boolean,
): { readonly color: string; readonly band: string; readonly unknown: boolean } {
  if (file.resourceKind === 'vault') return { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
  if (isCivicKind(file.resourceKind)) return { color: '#a2814c', band: 'Docs / Specs / Ontologies', unknown: false };
  if (selfObservation || !file.verificationRecord?.executed || file.verificationRecord.status === 'unknown') {
    return { color: '#6e747d', band: 'Verification evidence absent (Unknown)', unknown: true };
  }
  if (file.verificationRecord.status === 'passed') {
    return { color: '#3a7d5c', band: 'Executed verification passed', unknown: false };
  }
  return { color: '#bf5a46', band: 'Executed verification failed', unknown: false };
}

const CLUSTER_COLORS = ['#34789c', '#b55d47', '#b06584', '#8366a8', '#ba8439', '#3f8a8c', '#a35f78', '#9c6e54'] as const;

interface DistrictMember {
  readonly file: OrrerySnapshotFile;
  readonly placementKind: PlacementKind;
  readonly mappingSource: MappingSourceKind;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  readonly clusterRank?: number;
  readonly inferredHints?: readonly (InferredCapabilityHint & { readonly hatched: true })[];
  readonly presenceLinks?: readonly PresenceLinkMarker[];
  readonly conflictMarker?: boolean;
  readonly adjudicationRoute?: string | null;
  readonly resolutionRoute?: string | null;
  readonly unmappedResource?: boolean;
}

interface DistrictSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: CityDistrict['kind'];
  readonly capabilityId: string | null;
  readonly annexOf: string | null;
  readonly vacantSpec: boolean;
  readonly earnedEmpty?: boolean;
  readonly mappingCoverageRef?: string | null;
  readonly unadopted?: boolean;
  readonly retired?: boolean;
  readonly conflictMarker?: boolean;
  readonly adjudicationRoute?: string | null;
  readonly componentBlockDecls?: readonly { readonly id: string; readonly name: string }[];
  readonly placementNote: string;
  readonly members: readonly DistrictMember[];
}

function selectStructuralFiles(
  snapshot: OrrerySnapshot,
  includeDocs: boolean,
  includeTests: boolean,
  includeVaults: boolean,
): readonly OrrerySnapshotFile[] {
  return [...snapshot.files]
    .filter((file) => {
      if (!includeDocs && isCivicKind(file.resourceKind)) return false;
      if (!includeTests && file.resourceKind === 'test') return false;
      if (!includeVaults && file.resourceKind === 'vault') return false;
      return true;
    })
    .sort((a, b) => cmp(a.path, b.path) || cmp(a.id, b.id));
}

function applyPersonalFiltersToBuildings(
  buildings: readonly CityBuilding[],
  activeFilters?: ActiveFilterOptions,
): {
  readonly visibleBuildings: readonly CityBuilding[];
  readonly hiddenBuildingIds: ReadonlySet<string>;
  readonly hiddenItems: HiddenItemsDisclosure;
} {
  if (!activeFilters) {
    return {
      visibleBuildings: buildings,
      hiddenBuildingIds: new Set(),
      hiddenItems: { hiddenCount: 0, byFilter: {}, persistentBanner: null },
    };
  }
  const excludedKinds = new Set(activeFilters.excludeResourceKinds ?? []);
  const excludedDistricts = new Set(activeFilters.excludeDistrictIds ?? []);
  const excludedPrefixes = [...(activeFilters.excludePathPrefixes ?? [])].filter((p) => p.length > 0).sort(cmp);

  if (excludedKinds.size === 0 && excludedDistricts.size === 0 && excludedPrefixes.length === 0) {
    return {
      visibleBuildings: buildings,
      hiddenBuildingIds: new Set(),
      hiddenItems: { hiddenCount: 0, byFilter: {}, persistentBanner: null },
    };
  }

  const visibleBuildings: CityBuilding[] = [];
  const hiddenBuildingIds = new Set<string>();
  const byFilter: Record<string, number> = {};
  let hiddenCount = 0;

  for (const b of buildings) {
    let hidden = false;
    if (excludedKinds.has(b.resourceKind)) {
      const key = `resourceKind:${b.resourceKind}`;
      byFilter[key] = (byFilter[key] ?? 0) + 1;
      hidden = true;
    }
    if (excludedDistricts.has(b.districtId)) {
      const key = `district:${b.districtId}`;
      byFilter[key] = (byFilter[key] ?? 0) + 1;
      hidden = true;
    }
    for (const prefix of excludedPrefixes) {
      if (b.path.startsWith(prefix)) {
        const key = `pathPrefix:${prefix}`;
        byFilter[key] = (byFilter[key] ?? 0) + 1;
        hidden = true;
        break;
      }
    }
    if (hidden) {
      hiddenCount += 1;
      hiddenBuildingIds.add(b.id);
    } else {
      visibleBuildings.push(b);
    }
  }

  return {
    visibleBuildings,
    hiddenBuildingIds,
    hiddenItems: {
      hiddenCount,
      byFilter,
      persistentBanner:
        hiddenCount > 0
          ? `${hiddenCount} hidden by active personal filter(s) (RFC9-13 — truth encodings unchanged)`
          : null,
    },
  };
}

function buildImportDegreeMaps(files: readonly OrrerySnapshotFile[]): {
  readonly outCount: ReadonlyMap<string, number>;
  readonly inCount: ReadonlyMap<string, number>;
  readonly adjacency: ReadonlyMap<string, ReadonlySet<string>>;
} {
  const pathSet = new Set(files.map((f) => f.path));
  const outCount = new Map<string, number>();
  const inCount = new Map<string, number>();
  const adj = new Map<string, Set<string>>();
  for (const f of files) {
    outCount.set(f.path, 0);
    inCount.set(f.path, 0);
    adj.set(f.path, new Set());
  }
  for (const f of files) {
    const uniqueTargets = [...new Set(f.imports)].filter((target) => target !== f.path && pathSet.has(target)).sort(cmp);
    outCount.set(f.path, uniqueTargets.length);
    for (const target of uniqueTargets) {
      inCount.set(target, (inCount.get(target) ?? 0) + 1);
      adj.get(f.path)!.add(target);
      adj.get(target)!.add(f.path);
    }
  }
  return { outCount, inCount, adjacency: adj };
}

function buildHomeDistricts(
  capabilities: readonly OrreryCapability[],
  files: readonly OrrerySnapshotFile[],
): {
  readonly specs: readonly DistrictSpec[];
  readonly distinctMembersByCap: ReadonlyMap<string, ReadonlySet<string>>;
  readonly sharedContributionByCap: ReadonlyMap<string, number>;
} {
  const sortedCaps = [...capabilities].sort((a, b) => cmp(a.id, b.id));
  const activeAdoptedCaps = sortedCaps.filter(
    (c) => c.adoptionState !== 'unadopted-draft' && c.lifecycle !== 'retired',
  );
  const unadoptedCaps = sortedCaps.filter((c) => c.adoptionState === 'unadopted-draft');
  const retiredCaps = sortedCaps.filter((c) => c.adoptionState !== 'unadopted-draft' && c.lifecycle === 'retired');

  const activeCapById = new Map(activeAdoptedCaps.map((c) => [c.id, c]));
  const unadoptedCapIds = new Set(unadoptedCaps.map((c) => c.id));
  const buckets = new Map<string, DistrictMember[]>();
  const distinctMembersByCap = new Map<string, Set<string>>();
  const codeMembersByCap = new Map<string, Set<string>>();
  const sharedMembersByCap = new Map<string, Set<string>>();
  for (const cap of activeAdoptedCaps) {
    buckets.set(`district:cap:${cap.id}`, []);
    distinctMembersByCap.set(cap.id, new Set());
    codeMembersByCap.set(cap.id, new Set());
    sharedMembersByCap.set(cap.id, new Set());
  }

  const sharedMembers: DistrictMember[] = [];
  const placementUndeclaredMembers: DistrictMember[] = [];
  const contradictionMembers: DistrictMember[] = [];
  const unmappedMembers: DistrictMember[] = [];
  const docMembers: DistrictMember[] = [];
  const vaultMembers: DistrictMember[] = [];

  // Sort by stable file.id (not file.path) so mapping-preserving refactors never reorder Home Geography parcels (RFC9-14/15/17).
  const homeOrderedFiles = [...files].sort((a, b) => cmp(a.id, b.id));

  for (const file of homeOrderedFiles) {
    const baseHints: readonly (InferredCapabilityHint & { readonly hatched: true })[] = [
      ...(file.inferredCapabilityHints ?? []),
    ]
      .sort((a, b) => cmp(a.capabilityId, b.capabilityId) || cmp(a.provenance, b.provenance))
      .map((h) => ({ ...h, hatched: true as const }));

    if (file.resourceKind === 'vault') {
      vaultMembers.push({
        file,
        placementKind: 'vault-corpus',
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed',
        unknownReason: null,
        ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
      });
      continue;
    }

    // RFC9-5: LLM-inferred draft mappings NEVER anchor placement; annotate hatched with provenance in unmapped.
    if (file.mappingSource === 'llm-draft') {
      const llmHints: (InferredCapabilityHint & { readonly hatched: true })[] = [
        ...baseHints,
        ...[...new Set(file.capabilityIds)]
          .sort(cmp)
          .map((cid) => ({ capabilityId: cid, provenance: 'llm-draft (non-anchoring; RFC9-5)', hatched: true as const })),
      ];
      unmappedMembers.push({
        file,
        placementKind: 'unmapped-path-derived',
        mappingSource: 'llm-draft',
        epistemicLabel: 'unknown',
        unknownReason: 'missing-declaration',
        ...(llmHints.length > 0 ? { inferredHints: llmHints } : {}),
        resolutionRoute: `adopt:mapping:${file.id}`,
      });
      continue;
    }

    const declaredCaps = [...new Set(file.capabilityIds)].filter((id) => activeCapById.has(id)).sort(cmp);
    const unadoptedRefs = [...new Set(file.capabilityIds)].filter((id) => unadoptedCapIds.has(id)).sort(cmp);
    const placements = [...new Set(file.declaredPlacements ?? [])].sort(cmp);
    const mappingSource: MappingSourceKind =
      file.mappingSource ?? (declaredCaps.length > 0 ? 'declared-map' : 'unmapped');

    const combinedHints: readonly (InferredCapabilityHint & { readonly hatched: true })[] = [
      ...baseHints,
      ...unadoptedRefs.map((cid) => ({
        capabilityId: cid,
        provenance: 'unadopted-draft capability (non-anchoring until VIS-4 adoption; RFC9-5)',
        hatched: true as const,
      })),
    ];

    // RFC9-20: Competing `placed_in` declarations ALWAYS render as Contradiction (Unknown-placed)
    // and are counted in NEITHER candidate district — even for single-capability files.
    if (placements.length > 1) {
      contradictionMembers.push({
        file,
        placementKind: 'unknown-placed-contradiction',
        mappingSource,
        epistemicLabel: 'unknown',
        unknownReason: 'contradicted-pending-adjudication',
        conflictMarker: true,
        adjudicationRoute: `adjudicate:placement:${file.id}`,
        resolutionRoute: `adjudicate:placement:${file.id}`,
        ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
      });
      continue;
    }

    if (declaredCaps.length === 0) {
      if (isCivicKind(file.resourceKind)) {
        docMembers.push({
          file,
          placementKind: 'resource-civic',
          mappingSource: 'unmapped',
          epistemicLabel: 'observed',
          unknownReason: null,
          unmappedResource: true,
          ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
        });
      } else {
        unmappedMembers.push({
          file,
          placementKind: 'unmapped-path-derived',
          mappingSource: 'unmapped',
          epistemicLabel: 'unknown',
          unknownReason: 'missing-declaration',
          ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
          resolutionRoute: `declare:mapping:${file.id}`,
        });
      }
      continue;
    }

    // RFC9-5: `declared-only` anchors home address while keeping unverified satisfaction marked Unknown.
    const isDeclaredOnly = mappingSource === 'declared-only';
    const anchoredEpistemic: EpistemicLabel = isDeclaredOnly ? 'unknown' : 'observed';
    const anchoredReason: UnknownReason | null = isDeclaredOnly ? 'missing-evidence' : null;
    const declaredOnlyRoute = isDeclaredOnly ? { resolutionRoute: `verify:declared-only:${file.id}` } : {};

    if (declaredCaps.length === 1) {
      const capId = declaredCaps[0]!;
      distinctMembersByCap.get(capId)!.add(file.id);
      if (file.resourceKind === 'code') codeMembersByCap.get(capId)!.add(file.id);
      buckets.get(`district:cap:${capId}`)!.push({
        file,
        placementKind: isCivicKind(file.resourceKind) ? 'resource-civic' : 'capability-home',
        mappingSource,
        epistemicLabel: anchoredEpistemic,
        unknownReason: anchoredReason,
        ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
        ...declaredOnlyRoute,
      });
      continue;
    }

    // Valid multi-capability membership (RFC9-19, RFC9-21): record distinct contribution in every participating capability.
    for (const capId of declaredCaps) {
      distinctMembersByCap.get(capId)!.add(file.id);
      if (file.resourceKind === 'code') codeMembersByCap.get(capId)!.add(file.id);
      sharedMembersByCap.get(capId)!.add(file.id);
    }

    if (placements.length === 0) {
      placementUndeclaredMembers.push({
        file,
        placementKind: 'placement-undeclared',
        mappingSource,
        epistemicLabel: 'unknown',
        unknownReason: 'missing-declaration',
        resolutionRoute: `declare:placement:${file.id}`,
        ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
      });
    } else if (placements[0] === 'shared-infrastructure') {
      sharedMembers.push({
        file,
        placementKind: 'shared-infrastructure',
        mappingSource,
        epistemicLabel: anchoredEpistemic,
        unknownReason: anchoredReason,
        ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
        ...declaredOnlyRoute,
      });
    } else if (declaredCaps.includes(placements[0]!)) {
      const primaryCapId = placements[0]!;
      const presenceLinks: PresenceLinkMarker[] = declaredCaps
        .filter((cid) => cid !== primaryCapId)
        .map((cid) => ({
          capabilityId: cid,
          districtId: `district:cap:${cid}`,
          kernelSelectionId: `bldg:${file.id}`,
          nonClone: true as const,
        }));
      buckets.get(`district:cap:${primaryCapId}`)!.push({
        file,
        placementKind: isCivicKind(file.resourceKind) ? 'resource-civic' : 'capability-home',
        mappingSource,
        epistemicLabel: anchoredEpistemic,
        unknownReason: anchoredReason,
        presenceLinks,
        ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
        ...declaredOnlyRoute,
      });
    } else {
      placementUndeclaredMembers.push({
        file,
        placementKind: 'placement-undeclared',
        mappingSource,
        epistemicLabel: 'unknown',
        unknownReason: 'missing-declaration',
        resolutionRoute: `declare:placement:${file.id}`,
        ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
      });
    }
  }

  const specs: DistrictSpec[] = [];
  for (const cap of activeAdoptedCaps) {
    const id = `district:cap:${cap.id}`;
    const rawMembers = buckets.get(id)!;
    // Order by declared componentBlock order (RFC9-4) then stable file.id.
    const blockOrder = new Map((cap.componentBlocks ?? []).map((blk, i) => [blk.id, i]));
    const members = [...rawMembers].sort((a, b) => {
      const ba = a.file.componentBlockId ? (blockOrder.get(a.file.componentBlockId) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      const bb = b.file.componentBlockId ? (blockOrder.get(b.file.componentBlockId) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      if (ba !== bb) return ba - bb;
      return cmp(a.file.id, b.file.id);
    });
    // Include all valid mapped code contributors (housed + shared) so shared-only capabilities are not falsely vacant.
    const codeMemberCount = codeMembersByCap.get(cap.id)?.size ?? 0;
    // RFC4-27 / REQ-005 S2: empty capability renders earnedEmpty ONLY with an executed negative mapping coverage record.
    const earnedEmpty =
      codeMemberCount === 0 &&
      cap.mappingCoverageRecord?.executed === true &&
      cap.mappingCoverageRecord.emptyConfirmed === true;
    const vacantSpec = codeMemberCount === 0 && !earnedEmpty;
    specs.push({
      id,
      label: cap.name,
      kind: 'capability',
      capabilityId: cap.id,
      annexOf: null,
      vacantSpec,
      ...(earnedEmpty ? { earnedEmpty: true } : {}),
      ...(cap.mappingCoverageRecord ? { mappingCoverageRef: cap.mappingCoverageRecord.recordRef } : {}),
      ...(cap.componentBlocks ? { componentBlockDecls: cap.componentBlocks } : {}),
      placementNote: earnedEmpty
        ? `Declared capability confirmed empty by executed RFC4-27 mapping coverage (${cap.mappingCoverageRecord!.recordRef}).`
        : vacantSpec
          ? `Declared capability with zero mapped code modules (${cap.declaredBy}) — marked Unknown vacancy (mapping-coverage-absent, RFC9-27/39).`
          : `Declared capability district (${cap.declaredBy}).`,
      members,
    });
  }
  for (const cap of retiredCaps) {
    specs.push({
      id: `district:cap:${cap.id}`,
      label: `${cap.name} (Retired)`,
      kind: 'retired-ghost',
      capabilityId: cap.id,
      annexOf: null,
      vacantSpec: false,
      retired: true,
      placementNote: `Retired capability ghost (${cap.declaredBy}; RFC9-6 / RFC6-11).`,
      members: [],
    });
  }
  for (const cap of unadoptedCaps) {
    specs.push({
      id: `district:unadopted:${cap.id}`,
      label: `${cap.name} (unadopted)`,
      kind: 'unadopted-draft',
      capabilityId: cap.id,
      annexOf: null,
      vacantSpec: false,
      unadopted: true,
      placementNote: `Unadopted capability draft (${cap.declaredBy}) — renders proposed with "unadopted" plate and anchors nothing until VIS-4 adoption (RFC9-5).`,
      members: [],
    });
  }
  if (sharedMembers.length > 0) {
    specs.push({
      id: 'district:shared-infrastructure',
      label: 'Shared Infrastructure',
      kind: 'shared',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Multi-capability components explicitly declared in shared-infrastructure (RFC9-19/21).',
      members: sharedMembers,
    });
  }
  if (placementUndeclaredMembers.length > 0) {
    specs.push({
      id: 'district:placement-undeclared',
      label: 'Placement Undeclared (Unknown)',
      kind: 'placement-undeclared',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Multi-capability components lacking an explicit placement declaration (missing-declaration, no heuristic tie-break; RFC9-20).',
      members: placementUndeclaredMembers,
    });
  }
  if (contradictionMembers.length > 0) {
    specs.push({
      id: 'district:unknown-placed-contradictions',
      label: 'Contradictions (Unknown-Placed)',
      kind: 'contradiction',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      conflictMarker: true,
      adjudicationRoute: 'adjudicate:placement-contradictions',
      placementNote: 'Multi-capability components with competing placed_in declarations — Unknown-placed Contradiction counted in neither candidate district (RFC9-20).',
      members: contradictionMembers,
    });
  }
  if (docMembers.length > 0) {
    specs.push({
      id: 'district:civic-docs',
      label: 'Docs & Specifications',
      kind: 'docs',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Optional non-code specs, domain ontologies, and documentation files (RFC9-11(a)).',
      members: docMembers,
    });
  }
  if (vaultMembers.length > 0) {
    specs.push({
      id: 'district:vault-corpora',
      label: 'Collapsed Vaults',
      kind: 'vault',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Bulk test fixtures, datasets, and archived experiments collapsed with exact member counts (RFC9-42/43).',
      members: vaultMembers,
    });
  }
  if (unmappedMembers.length > 0) {
    specs.push({
      id: 'district:unmapped',
      label: 'Unmapped (Unknown)',
      kind: 'unmapped',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Path-derived placement (may move on refactor) — code with no declared capability (RFC9-44).',
      members: unmappedMembers,
    });
  }
  const sharedContributionByCap = new Map<string, number>();
  for (const [capId, set] of sharedMembersByCap.entries()) {
    sharedContributionByCap.set(capId, set.size);
  }
  return { specs, distinctMembersByCap, sharedContributionByCap };
}

function buildAnalyticalMember(
  file: OrrerySnapshotFile,
  activeCapIds: ReadonlySet<string>,
  opts: {
    readonly defaultPlacementKind: PlacementKind;
    readonly channelUnknownReason?: UnknownReason | null;
    readonly clusterRank?: number;
  },
): DistrictMember {
  const baseHints: readonly (InferredCapabilityHint & { readonly hatched: true })[] = [
    ...(file.inferredCapabilityHints ?? []),
  ]
    .sort((a, b) => cmp(a.capabilityId, b.capabilityId) || cmp(a.provenance, b.provenance))
    .map((h) => ({ ...h, hatched: true as const }));
  const ms: MappingSourceKind = file.mappingSource ?? (file.capabilityIds.some((id) => activeCapIds.has(id)) ? 'declared-map' : 'unmapped');

  if (file.resourceKind === 'vault') {
    return {
      file,
      placementKind: 'vault-corpus',
      mappingSource: ms,
      epistemicLabel: 'observed',
      unknownReason: null,
      ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
      ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
    };
  }

  const activeCaps = [...new Set(file.capabilityIds)].filter((id) => activeCapIds.has(id)).sort(cmp);
  const placements = [...new Set(file.declaredPlacements ?? [])].sort(cmp);

  if (isCivicKind(file.resourceKind)) {
    return {
      file,
      placementKind: 'resource-civic',
      mappingSource: ms,
      epistemicLabel: 'observed',
      unknownReason: null,
      ...(activeCaps.length === 0 ? { unmappedResource: true } : {}),
      ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
      ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
    };
  }

  // RFC9-5 / VIS-2: Preserve llm-draft, competing-placement contradictions, unmapped, and declared-only Unknown states across ALL analytical planes!
  if (file.mappingSource === 'llm-draft') {
    const llmHints: (InferredCapabilityHint & { readonly hatched: true })[] = [
      ...baseHints,
      ...[...new Set(file.capabilityIds)]
        .sort(cmp)
        .map((cid) => ({ capabilityId: cid, provenance: 'llm-draft (non-anchoring; RFC9-5)', hatched: true as const })),
    ];
    return {
      file,
      placementKind: 'unmapped-path-derived',
      mappingSource: 'llm-draft',
      epistemicLabel: 'unknown',
      unknownReason: 'missing-declaration',
      resolutionRoute: `adopt:mapping:${file.id}`,
      ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
      ...(llmHints.length > 0 ? { inferredHints: llmHints } : {}),
    };
  }

  if (placements.length > 1) {
    return {
      file,
      placementKind: 'unknown-placed-contradiction',
      mappingSource: ms,
      epistemicLabel: 'unknown',
      unknownReason: 'contradicted-pending-adjudication',
      conflictMarker: true,
      adjudicationRoute: `adjudicate:placement:${file.id}`,
      resolutionRoute: `adjudicate:placement:${file.id}`,
      ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
      ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
    };
  }

  if (activeCaps.length === 0) {
    return {
      file,
      placementKind: 'unmapped-path-derived',
      mappingSource: 'unmapped',
      epistemicLabel: 'unknown',
      unknownReason: 'missing-declaration',
      resolutionRoute: `declare:mapping:${file.id}`,
      ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
      ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
    };
  }

  if (activeCaps.length > 1) {
    const hasValidPlacement =
      placements.length === 1 && (placements[0] === 'shared-infrastructure' || activeCaps.includes(placements[0]!));
    if (!hasValidPlacement) {
      return {
        file,
        placementKind: 'placement-undeclared',
        mappingSource: ms,
        epistemicLabel: 'unknown',
        unknownReason: 'missing-declaration',
        resolutionRoute: `declare:placement:${file.id}`,
        ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
        ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
      };
    }
  }

  if (ms === 'declared-only') {
    return {
      file,
      placementKind: opts.defaultPlacementKind,
      mappingSource: ms,
      epistemicLabel: 'unknown',
      unknownReason: 'missing-evidence',
      resolutionRoute: `verify:declared-only:${file.id}`,
      ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
      ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
    };
  }

  if (opts.channelUnknownReason) {
    return {
      file,
      placementKind: opts.defaultPlacementKind,
      mappingSource: ms,
      epistemicLabel: 'unknown',
      unknownReason: opts.channelUnknownReason,
      ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
      ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
    };
  }

  return {
    file,
    placementKind: opts.defaultPlacementKind,
    mappingSource: ms,
    epistemicLabel: 'observed',
    unknownReason: null,
    ...(opts.clusterRank !== undefined ? { clusterRank: opts.clusterRank } : {}),
    ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
  };
}

function buildLocDistricts(
  files: readonly OrrerySnapshotFile[],
  activeCapIds: ReadonlySet<string>,
): readonly DistrictSpec[] {
  const landmarks: DistrictMember[] = [];
  const highrise: DistrictMember[] = [];
  const midrise: DistrictMember[] = [];
  const compact: DistrictMember[] = [];
  const unmeasured: DistrictMember[] = [];
  const docs: DistrictMember[] = [];
  const vaults: DistrictMember[] = [];

  for (const file of files) {
    if (file.resourceKind === 'vault') {
      vaults.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'vault-corpus' }));
    } else if (isCivicKind(file.resourceKind)) {
      docs.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'resource-civic' }));
    } else if (file.lineCount === null) {
      unmeasured.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster', channelUnknownReason: 'missing-evidence' }));
    } else if (file.lineCount >= 900) {
      landmarks.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster' }));
    } else if (file.lineCount >= 400) {
      highrise.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster' }));
    } else if (file.lineCount >= 120) {
      midrise.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster' }));
    } else {
      compact.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster' }));
    }
  }

  const sortByLocDesc = (list: DistrictMember[]) =>
    [...list].sort((a, b) => (b.file.lineCount ?? -1) - (a.file.lineCount ?? -1) || cmp(a.file.path, b.file.path));

  const zones: DistrictSpec[] = [];
  if (landmarks.length > 0) {
    zones.push({
      id: 'zone:loc:very-large',
      label: 'Very Large Files (900+ LOC)',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Size tier 1: largest observed source files (900+ LOC).',
      members: sortByLocDesc(landmarks),
    });
  }
  if (highrise.length > 0) {
    zones.push({
      id: 'zone:loc:large',
      label: 'Large Files (400–899 LOC)',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Size tier 2: large source modules (400–899 LOC).',
      members: sortByLocDesc(highrise),
    });
  }
  if (midrise.length > 0) {
    zones.push({
      id: 'zone:loc:medium',
      label: 'Medium Files (120–399 LOC)',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Size tier 3: medium-sized source modules (120–399 LOC).',
      members: sortByLocDesc(midrise),
    });
  }
  if (compact.length > 0) {
    zones.push({
      id: 'zone:loc:small',
      label: 'Small Files (1–119 LOC)',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Size tier 4: small utilities and entrypoints (<120 LOC).',
      members: sortByLocDesc(compact),
    });
  }
  if (docs.length > 0) {
    zones.push({
      id: 'zone:loc:docs',
      label: 'Docs & Specifications',
      kind: 'docs',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Optional non-code specs, ontologies, and docs separated from source code (RFC9-11(a)).',
      members: sortByLocDesc(docs),
    });
  }
  if (vaults.length > 0) {
    zones.push({
      id: 'zone:loc:vaults',
      label: 'Collapsed Vaults',
      kind: 'vault',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Collapsed fixture/corpus vaults with exact member counts (RFC9-42/43).',
      members: vaults,
    });
  }
  if (unmeasured.length > 0) {
    zones.push({
      id: 'zone:loc:unknown',
      label: 'Unmeasured (Unknown)',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Files without observed line counts; rendered as hatched stubs, never zero (RFC9-27).',
      members: unmeasured,
    });
  }
  return zones;
}

function buildMaturityDistricts(
  files: readonly OrrerySnapshotFile[],
  selfObservation: boolean,
  activeCapIds: ReadonlySet<string>,
): readonly DistrictSpec[] {
  const directStable: DistrictMember[] = [];
  const crateStable: DistrictMember[] = [];
  const active: DistrictMember[] = [];
  const untested: DistrictMember[] = [];
  const docs: DistrictMember[] = [];
  const vaults: DistrictMember[] = [];

  for (const file of files) {
    const band = classifyMaturityBand(file, selfObservation);
    if (band === 'vault-corpus') {
      vaults.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'vault-corpus' }));
    } else if (band === 'civic-docs') {
      docs.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'resource-civic' }));
    } else if (band === 'direct-stable') {
      directStable.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster' }));
    } else if (band === 'crate-stable') {
      crateStable.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster' }));
    } else if (band === 'active-churn') {
      active.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster' }));
    } else {
      untested.push(buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster', channelUnknownReason: 'missing-evidence' }));
    }
  }

  const sortByCommitsDesc = (list: DistrictMember[]) =>
    [...list].sort((a, b) => (b.file.commitCount ?? -1) - (a.file.commitCount ?? -1) || cmp(a.file.path, b.file.path));

  const zones: DistrictSpec[] = [];
  if (directStable.length > 0) {
    zones.push({
      id: 'zone:maturity:direct',
      label: 'Direct Test-Linked & Stable',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Band 1: directly imported or stem-paired by observed tests without high recent churn (structural signal, not executed pass/fail).',
      members: sortByCommitsDesc(directStable),
    });
  }
  if (crateStable.length > 0) {
    zones.push({
      id: 'zone:maturity:crate',
      label: 'Crate Test-Linked & Stable',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Band 2: lives in a crate with observed integration tests (reduced-fidelity linkage).',
      members: sortByCommitsDesc(crateStable),
    });
  }
  if (active.length > 0) {
    zones.push({
      id: 'zone:maturity:active',
      label: 'Active Churn',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Band 3: test-linked modules with >=6 commits and activity within 14 days of asOfInstant.',
      members: sortByCommitsDesc(active),
    });
  }
  if (untested.length > 0) {
    zones.push({
      id: 'zone:maturity:unknown',
      label: selfObservation ? 'Self-Observed Uncertified (Unknown)' : 'Verification / Test Linkage Absent (Unknown)',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Band 4: no test linkage observed (or self-observation withheld) — rendered Unknown, never green (VIS-2).',
      members: sortByCommitsDesc(untested),
    });
  }
  if (docs.length > 0) {
    zones.push({
      id: 'zone:maturity:docs',
      label: 'Docs & Specifications',
      kind: 'docs',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Optional non-code resources (RFC9-11(a)).',
      members: sortByCommitsDesc(docs),
    });
  }
  if (vaults.length > 0) {
    zones.push({
      id: 'zone:maturity:vaults',
      label: 'Collapsed Vaults',
      kind: 'vault',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Bulk fixtures and datasets collapsed with exact counts (RFC9-42/43).',
      members: vaults,
    });
  }
  return zones;
}

/**
 * Deterministic Louvain phase-1 community detection (V3):
 * Splits dense code import graphs (like ontological's 98/102 connected Rust
 * modules) into modular functional neighborhoods without randomness.
 */
function deterministicLouvainPartition(
  nodes: readonly string[],
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
): readonly (readonly string[])[] {
  const nodeSet = new Set(nodes);
  const sortedNodes = [...nodes].sort(cmp);
  const degree = new Map<string, number>();
  const neighbors = new Map<string, readonly string[]>();
  let totalWeight = 0;

  for (const u of sortedNodes) {
    const nbrs = [...(adjacency.get(u) ?? [])].filter((v) => v !== u && nodeSet.has(v)).sort(cmp);
    neighbors.set(u, nbrs);
    degree.set(u, nbrs.length);
    totalWeight += nbrs.length;
  }

  if (totalWeight === 0) return sortedNodes.map((n) => [n]);
  const twoM = totalWeight;

  // Initial singleton communities keyed by canonical member path.
  const comm = new Map<string, string>();
  const sumTot = new Map<string, number>();
  for (const u of sortedNodes) {
    comm.set(u, u);
    sumTot.set(u, degree.get(u)!);
  }

  const MAX_PASSES = 20;
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let moved = false;
    for (const u of sortedNodes) {
      const kU = degree.get(u)!;
      if (kU === 0) continue;
      const currentComm = comm.get(u)!;
      const nbrs = neighbors.get(u)!;

      // Count edges from u to each neighboring community.
      const kInByComm = new Map<string, number>();
      for (const v of nbrs) {
        const cV = comm.get(v)!;
        kInByComm.set(cV, (kInByComm.get(cV) ?? 0) + 1);
      }

      // Temporarily remove u from currentComm.
      sumTot.set(currentComm, (sumTot.get(currentComm) ?? 0) - kU);
      const currentGain = (kInByComm.get(currentComm) ?? 0) - (sumTot.get(currentComm)! * kU) / twoM;

      let bestComm = currentComm;
      let bestGain = currentGain;
      const candidates = [...kInByComm.keys()].sort(cmp);
      for (const cand of candidates) {
        if (cand === currentComm) continue;
        const gain = kInByComm.get(cand)! - ((sumTot.get(cand) ?? 0) * kU) / twoM;
        if (gain > bestGain + 1e-9 || (Math.abs(gain - bestGain) <= 1e-9 && gain > currentGain + 1e-9 && cmp(cand, bestComm) < 0)) {
          bestGain = gain;
          bestComm = cand;
        }
      }

      comm.set(u, bestComm);
      sumTot.set(bestComm, (sumTot.get(bestComm) ?? 0) + kU);
      if (bestComm !== currentComm) moved = true;
    }
    if (!moved) break;
  }

  const groups = new Map<string, string[]>();
  for (const u of sortedNodes) {
    const c = comm.get(u)!;
    const list = groups.get(c);
    if (list !== undefined) list.push(u);
    else groups.set(c, [u]);
  }
  return [...groups.values()]
    .map((g) => g.sort(cmp))
    .sort((a, b) => b.length - a.length || cmp(a[0]!, b[0]!));
}

/**
 * Reverse Cuthill-McKee ordering inside each cluster so directly importing
 * modules sit right across the collector street (V3).
 */
function orderClusterRcm(
  paths: readonly string[],
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
): readonly string[] {
  const pathSet = new Set(paths);
  const deg = (p: string) => [...(adjacency.get(p) ?? [])].filter((n) => pathSet.has(n)).length;
  const remaining = new Set(paths);
  const ordered: string[] = [];

  while (remaining.size > 0) {
    // Seed from highest-degree hub in this community (tie-break path asc).
    const seed = [...remaining].sort((a, b) => deg(b) - deg(a) || cmp(a, b))[0]!;
    const queue = [seed];
    remaining.delete(seed);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      ordered.push(cur);
      const nbrs = [...(adjacency.get(cur) ?? [])]
        .filter((n) => remaining.has(n))
        .sort((a, b) => deg(b) - deg(a) || cmp(a, b));
      for (const n of nbrs) {
        remaining.delete(n);
        queue.push(n);
      }
    }
  }
  return ordered;
}

function commonClusterName(files: readonly OrrerySnapshotFile[], rank: number): string {
  const counts = new Map<string, number>();
  for (const f of files) {
    const g = deriveCrateOrGroup(f);
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))[0];
  return top !== undefined ? `Cluster ${rank + 1} · ${top[0]}` : `Cluster ${rank + 1}`;
}

function buildImportClusterDistricts(
  files: readonly OrrerySnapshotFile[],
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
  activeCapIds: ReadonlySet<string>,
): readonly DistrictSpec[] {
  const fileByPath = new Map(files.map((f) => [f.path, f]));
  const docs: OrrerySnapshotFile[] = [];
  const vaults: OrrerySnapshotFile[] = [];
  const isolated: OrrerySnapshotFile[] = [];
  const connectedPaths: string[] = [];

  for (const file of files) {
    if (file.resourceKind === 'vault') {
      vaults.push(file);
    } else if (isCivicKind(file.resourceKind)) {
      docs.push(file);
    } else {
      const hasCodeNbr = [...(adjacency.get(file.path) ?? [])].some((p) => {
        const nf = fileByPath.get(p);
        return nf !== undefined && !isCivicKind(nf.resourceKind) && nf.resourceKind !== 'vault';
      });
      if (hasCodeNbr) connectedPaths.push(file.path);
      else isolated.push(file);
    }
  }

  let communities = deterministicLouvainPartition(connectedPaths, adjacency);
  // Recursively split any mega-community > 36 files for readable courtyard blocks (V3).
  const refined: (readonly string[])[] = [];
  for (const comm of communities) {
    if (comm.length > 36) {
      const sub = deterministicLouvainPartition(comm, adjacency);
      if (sub.length > 1) {
        refined.push(...sub);
        continue;
      }
    }
    refined.push(comm);
  }
  communities = refined.sort((a, b) => b.length - a.length || cmp(a[0]!, b[0]!));

  const zones: DistrictSpec[] = [];
  const MAX_NAMED_CLUSTERS = 10;
  const overflow: string[] = [];

  communities.forEach((commPaths, idx) => {
    if (idx < MAX_NAMED_CLUSTERS && commPaths.length >= 2) {
      const rcmPaths = orderClusterRcm(commPaths, adjacency);
      const compFiles = rcmPaths.map((p) => fileByPath.get(p)!);
      zones.push({
        id: `zone:cluster:${idx + 1}`,
        label: commonClusterName(compFiles, idx),
        kind: 'analytical-zone',
        capabilityId: null,
        annexOf: null,
        vacantSpec: false,
        placementNote: `Deterministic Louvain community #${idx + 1}: ${compFiles.length} modules ordered by Reverse Cuthill-McKee.`,
        members: compFiles.map((file) =>
          buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster', clusterRank: idx }),
        ),
      });
    } else {
      overflow.push(...commPaths);
    }
  });

  if (overflow.length > 0) {
    const overflowFiles = overflow.sort(cmp).map((p) => fileByPath.get(p)!);
    zones.push({
      id: 'zone:cluster:smaller',
      label: 'Small Import Groups',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Smaller connected import pairs and triads.',
      members: overflowFiles.map((file) =>
        buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster', clusterRank: MAX_NAMED_CLUSTERS }),
      ),
    });
  }
  if (isolated.length > 0) {
    zones.push({
      id: 'zone:cluster:isolated',
      label: 'Isolated Modules (0 Imports)',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Modules with zero observed intra-snapshot static import links.',
      members: isolated.sort((a, b) => cmp(a.path, b.path)).map((file) =>
        buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster', clusterRank: 99 }),
      ),
    });
  }
  if (docs.length > 0) {
    zones.push({
      id: 'zone:cluster:docs',
      label: 'Docs & Specifications',
      kind: 'docs',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Optional non-code documentation files (RFC9-11(a)).',
      members: docs.sort((a, b) => cmp(a.path, b.path)).map((file) =>
        buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'resource-civic', clusterRank: 99 }),
      ),
    });
  }
  if (vaults.length > 0) {
    zones.push({
      id: 'zone:cluster:vaults',
      label: 'Collapsed Vaults',
      kind: 'vault',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Bulk fixture/corpus vaults with exact member counts (RFC9-42/43).',
      members: vaults.map((file) => ({
        file,
        placementKind: 'vault-corpus' as const,
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed' as const,
        unknownReason: null,
        clusterRank: 99,
      })),
    });
  }
  return zones;
}

function buildDirectoryAnatomyDistricts(
  files: readonly OrrerySnapshotFile[],
  activeCapIds: ReadonlySet<string>,
): readonly DistrictSpec[] {
  const byGroup = new Map<string, OrrerySnapshotFile[]>();
  const docs: OrrerySnapshotFile[] = [];
  const vaults: OrrerySnapshotFile[] = [];

  for (const file of files) {
    if (file.resourceKind === 'vault') {
      vaults.push(file);
    } else if (isCivicKind(file.resourceKind)) {
      docs.push(file);
    } else {
      const group = deriveCrateOrGroup(file);
      const list = byGroup.get(group);
      if (list !== undefined) list.push(file);
      else byGroup.set(group, [file]);
    }
  }

  const sortedGroups = [...byGroup.entries()].sort((a, b) => b[1].length - a[1].length || cmp(a[0], b[0]));
  const zones: DistrictSpec[] = sortedGroups.map(([group, members], idx) => ({
    id: `zone:dir:${group}`,
    label: group,
    kind: 'analytical-zone',
    capabilityId: null,
    annexOf: null,
    vacantSpec: false,
    placementNote: `Physical directory/crate group "${group}" (${members.length} modules; moves on refactor, not Home Geography).`,
    members: members
      .sort((a, b) => (b.lineCount ?? -1) - (a.lineCount ?? -1) || cmp(a.path, b.path))
      .map((file) =>
        buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'analytical-cluster', clusterRank: idx }),
      ),
  }));

  if (docs.length > 0) {
    zones.push({
      id: 'zone:dir:docs',
      label: 'Docs & Specifications',
      kind: 'docs',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Optional non-code documentation files (RFC9-11(a)).',
      members: docs.sort((a, b) => cmp(a.path, b.path)).map((file) =>
        buildAnalyticalMember(file, activeCapIds, { defaultPlacementKind: 'resource-civic', clusterRank: 99 }),
      ),
    });
  }
  if (vaults.length > 0) {
    zones.push({
      id: 'zone:dir:vaults',
      label: 'Collapsed Vaults',
      kind: 'vault',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Bulk fixtures and datasets collapsed with exact counts (RFC9-42/43).',
      members: vaults.map((file) => ({
        file,
        placementKind: 'vault-corpus' as const,
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed' as const,
        unknownReason: null,
        clusterRank: 99,
      })),
    });
  }
  return zones;
}

/**
 * RFC9-19(a): Component / architecture analytical plane projecting every
 * multi-capability component with full multi-capability edges to all
 * participating capabilities, distinct from Home Geography.
 */
function buildComponentArchitectureDistricts(
  capabilities: readonly OrreryCapability[],
  files: readonly OrrerySnapshotFile[],
): readonly DistrictSpec[] {
  const activeCaps = [...capabilities]
    .filter((c) => c.adoptionState !== 'unadopted-draft' && c.lifecycle !== 'retired')
    .sort((a, b) => cmp(a.id, b.id));
  const capById = new Map(activeCaps.map((c) => [c.id, c]));
  const buckets = new Map<string, DistrictMember[]>();
  for (const cap of activeCaps) {
    buckets.set(`district:cap:${cap.id}`, []);
  }

  const multiCapMembers: DistrictMember[] = [];
  const unmapped: DistrictMember[] = [];
  const docs: DistrictMember[] = [];
  const vaults: DistrictMember[] = [];

  for (const file of files) {
    const baseHints: readonly (InferredCapabilityHint & { readonly hatched: true })[] = [
      ...(file.inferredCapabilityHints ?? []),
    ]
      .sort((a, b) => cmp(a.capabilityId, b.capabilityId) || cmp(a.provenance, b.provenance))
      .map((h) => ({ ...h, hatched: true as const }));

    if (file.resourceKind === 'vault') {
      vaults.push({
        file,
        placementKind: 'vault-corpus',
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed',
        unknownReason: null,
        ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
      });
      continue;
    }

    // VIS-2 / RFC9-5: LLM-inferred draft mappings NEVER promote to observed or anchor capability districts.
    if (file.mappingSource === 'llm-draft') {
      const llmHints: (InferredCapabilityHint & { readonly hatched: true })[] = [
        ...baseHints,
        ...[...new Set(file.capabilityIds)]
          .sort(cmp)
          .map((cid) => ({ capabilityId: cid, provenance: 'llm-draft (non-anchoring; RFC9-5)', hatched: true as const })),
      ];
      unmapped.push({
        file,
        placementKind: 'unmapped-path-derived',
        mappingSource: 'llm-draft',
        epistemicLabel: 'unknown',
        unknownReason: 'missing-declaration',
        ...(llmHints.length > 0 ? { inferredHints: llmHints } : {}),
        resolutionRoute: `adopt:mapping:${file.id}`,
      });
      continue;
    }

    const caps = [...new Set(file.capabilityIds)].filter((id) => capById.has(id)).sort(cmp);
    const placements = [...new Set(file.declaredPlacements ?? [])].sort(cmp);
    const mappingSource = file.mappingSource ?? (caps.length > 0 ? 'declared-map' : 'unmapped');

    if (placements.length > 1) {
      multiCapMembers.push({
        file,
        placementKind: 'unknown-placed-contradiction',
        mappingSource,
        epistemicLabel: 'unknown',
        unknownReason: 'contradicted-pending-adjudication',
        conflictMarker: true,
        adjudicationRoute: `adjudicate:placement:${file.id}`,
        resolutionRoute: `adjudicate:placement:${file.id}`,
        ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
      });
      continue;
    }

    if (caps.length > 1) {
      const hasValidPlacement =
        placements.length === 1 && (placements[0] === 'shared-infrastructure' || caps.includes(placements[0]!));
      const isDeclaredOnly = mappingSource === 'declared-only';
      multiCapMembers.push({
        file,
        placementKind: hasValidPlacement ? 'analytical-cluster' : 'placement-undeclared',
        mappingSource,
        epistemicLabel: !hasValidPlacement || isDeclaredOnly ? 'unknown' : 'observed',
        unknownReason: !hasValidPlacement
          ? 'missing-declaration'
          : isDeclaredOnly
            ? 'missing-evidence'
            : null,
        ...(!hasValidPlacement
          ? { resolutionRoute: `declare:placement:${file.id}` }
          : isDeclaredOnly
            ? { resolutionRoute: `verify:declared-only:${file.id}` }
            : {}),
        ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
      });
      continue;
    }

    if (caps.length === 1) {
      const isDeclaredOnly = mappingSource === 'declared-only';
      buckets.get(`district:cap:${caps[0]!}`)!.push({
        file,
        placementKind: 'analytical-cluster',
        mappingSource,
        epistemicLabel: isDeclaredOnly ? 'unknown' : 'observed',
        unknownReason: isDeclaredOnly ? 'missing-evidence' : null,
        ...(isDeclaredOnly ? { resolutionRoute: `verify:declared-only:${file.id}` } : {}),
        ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
      });
      continue;
    }

    if (isCivicKind(file.resourceKind)) {
      docs.push({
        file,
        placementKind: 'resource-civic',
        mappingSource,
        epistemicLabel: 'observed',
        unknownReason: null,
        ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
      });
    } else {
      unmapped.push({
        file,
        placementKind: 'unmapped-path-derived',
        mappingSource: 'unmapped',
        epistemicLabel: 'unknown',
        unknownReason: 'missing-declaration',
        ...(baseHints.length > 0 ? { inferredHints: baseHints } : {}),
      });
    }
  }

  const zones: DistrictSpec[] = [];
  if (multiCapMembers.length > 0) {
    zones.push({
      id: 'zone:component:multi-capability',
      label: 'Multi-Capability Components',
      kind: 'analytical-zone',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Analytical plane (RFC9-19(a)): all multi-capability components with explicit edges to every participating capability.',
      members: multiCapMembers.sort((a, b) => cmp(a.file.id, b.file.id)),
    });
  }
  for (const cap of activeCaps) {
    const members = buckets.get(`district:cap:${cap.id}`)!;
    zones.push({
      id: `district:cap:${cap.id}`,
      label: cap.name,
      kind: 'capability',
      capabilityId: cap.id,
      annexOf: null,
      vacantSpec: members.filter((m) => m.file.resourceKind === 'code').length === 0,
      placementNote: `Component/architecture analytical plane capability group (${cap.declaredBy}).`,
      members: members.sort((a, b) => cmp(a.file.id, b.file.id)),
    });
  }
  if (docs.length > 0) {
    zones.push({
      id: 'zone:component:docs',
      label: 'Docs & Specifications',
      kind: 'docs',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Optional non-code documentation files (RFC9-11(a)).',
      members: docs,
    });
  }
  if (vaults.length > 0) {
    zones.push({
      id: 'zone:component:vaults',
      label: 'Collapsed Vaults',
      kind: 'vault',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Bulk fixtures and datasets collapsed with exact counts (RFC9-42/43).',
      members: vaults,
    });
  }
  if (unmapped.length > 0) {
    zones.push({
      id: 'zone:component:unmapped',
      label: 'Unmapped (Unknown)',
      kind: 'unmapped',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Code modules lacking a declared capability (RFC9-44).',
      members: unmapped,
    });
  }
  return zones;
}

interface PlacedDistrict {
  readonly spec: DistrictSpec;
  readonly cols: number;
  readonly rows: number;
  readonly width: number;
  readonly depth: number;
  readonly x: number;
  readonly z: number;
  readonly orderedMembers: readonly DistrictMember[];
  /** Explicit sparse slot indices preserving pinned positions when a sibling is removed or RFC9-16(c)-relocated. */
  readonly slotIndices?: readonly number[];
  readonly reservedFuture?: boolean;
}

function rectsHaveArterialContact(
  a: { readonly x: number; readonly z: number; readonly width: number; readonly depth: number },
  b: { readonly x: number; readonly z: number; readonly width: number; readonly depth: number },
): boolean {
  const maxGap = AVENUE_GAP + ADJACENCY_EPS;
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapZ = Math.min(a.z + a.depth, b.z + b.depth) - Math.max(a.z, b.z);
  const gapX = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
  const gapZ = Math.max(b.z - (a.z + a.depth), a.z - (b.z + b.depth));
  if (overlapX > 0.25 && gapZ >= -0.01 && gapZ <= maxGap) return true;
  if (overlapZ > 0.25 && gapX >= -0.01 && gapX <= maxGap) return true;
  return false;
}

/**
 * Deterministic greedy ordering of capability districts to maximize shared
 * arterial edges among declared dependencies (RFC9-9, V3).
 */
function orderCapabilitiesByDependency(
  capSpecs: readonly DistrictSpec[],
  capabilities: readonly OrreryCapability[],
): readonly DistrictSpec[] {
  const depWeight = new Map<string, Map<string, number>>();
  const addW = (a: string, b: string, w: number) => {
    if (a === b) return;
    if (!depWeight.has(a)) depWeight.set(a, new Map());
    depWeight.get(a)!.set(b, (depWeight.get(a)!.get(b) ?? 0) + w);
  };
  const activeAdoptedCaps = capabilities.filter(
    (c) => c.adoptionState !== 'unadopted-draft' && c.lifecycle !== 'retired',
  );
  const activeAdoptedCapIds = new Set(activeAdoptedCaps.map((c) => c.id));
  for (const cap of activeAdoptedCaps) {
    for (const dep of new Set(cap.dependsOn ?? [])) {
      if (!activeAdoptedCapIds.has(dep)) continue;
      addW(cap.id, dep, 1);
      addW(dep, cap.id, 1);
    }
  }
  const totalDeg = (capId: string) => {
    let s = 0;
    for (const w of (depWeight.get(capId) ?? new Map()).values()) s += w;
    return s;
  };

  const remaining = new Map(capSpecs.map((s) => [s.capabilityId!, s]));
  const ordered: DistrictSpec[] = [];
  const placedIds: string[] = [];

  while (remaining.size > 0) {
    const candidates = [...remaining.entries()];
    candidates.sort(([idA, sA], [idB, sB]) => {
      if (placedIds.length > 0) {
        const last = placedIds[placedIds.length - 1]!;
        const wLastA = depWeight.get(idA)?.get(last) ?? 0;
        const wLastB = depWeight.get(idB)?.get(last) ?? 0;
        if (wLastA !== wLastB) return wLastB - wLastA;
        let wAllA = 0;
        let wAllB = 0;
        for (const p of placedIds) {
          wAllA += depWeight.get(idA)?.get(p) ?? 0;
          wAllB += depWeight.get(idB)?.get(p) ?? 0;
        }
        if (wAllA !== wAllB) return wAllB - wAllA;
      }
      const dDiff = totalDeg(idB) - totalDeg(idA);
      if (dDiff !== 0) return dDiff;
      const mDiff = sB.members.length - sA.members.length;
      if (mDiff !== 0) return mDiff;
      return cmp(idA, idB);
    });
    const [chosenId, chosenSpec] = candidates[0]!;
    remaining.delete(chosenId);
    ordered.push(chosenSpec);
    placedIds.push(chosenId);
  }
  return ordered;
}

/**
 * Packs variable-footprint districts tightly into urban shelves (eliminating
 * uniform super-grid 50-93% dead space, V3).
 */
function packShelfDistricts(
  specs: readonly DistrictSpec[],
  headroom: boolean,
  startZ = 0,
  targetWidthOverride?: number,
): readonly PlacedDistrict[] {
  const sized = specs.map((spec) => {
    const fp = districtFootprintFor(spec.members.length, headroom);
    return { spec, ...fp };
  });
  const totalArea = sized.reduce((acc, item) => acc + (item.width + AVENUE_GAP) * (item.depth + AVENUE_GAP), 0);
  const maxItemW = Math.max(12, ...sized.map((s) => s.width));
  const targetRowWidth = targetWidthOverride ?? Math.max(maxItemW, Math.sqrt(totalArea * 1.25));

  const placed: PlacedDistrict[] = [];
  let cursorX = 0;
  let cursorZ = startZ;
  let rowMaxDepth = 0;

  for (const item of sized) {
    if (cursorX > 0 && cursorX + item.width > targetRowWidth) {
      cursorX = 0;
      cursorZ = round3(cursorZ + rowMaxDepth + AVENUE_GAP);
      rowMaxDepth = 0;
    }
    placed.push({
      spec: item.spec,
      cols: item.cols,
      rows: item.rows,
      width: item.width,
      depth: item.depth,
      x: round3(cursorX),
      z: round3(cursorZ),
      orderedMembers: item.spec.members,
    });
    cursorX = round3(cursorX + item.width + AVENUE_GAP);
    rowMaxDepth = Math.max(rowMaxDepth, item.depth);
  }
  return placed;
}

/**
 * Places Home Geography districts with strict RFC9-15/RFC9-17 append-stability:
 * - Full regeneration (no baseline): variable-footprint shelf packing ordered by
 *   declared dependency contact, with outer perimeter belt for shared/civic/vault/unmapped.
 * - Baseline present: pins EVERY baseline district's exact (x, z, reservedW, reservedD, cols)
 *   and EVERY existing building's exact slot via parcelOrder; overflowing districts spawn
 *   deterministic outer-frontier Annex Blocks (`districtId#annex-1`), and newly added
 *   districts append on the outer frontier without ever shifting a single existing coordinate.
 */
function capacityForPinnedEntry(entry: LayoutBaselineEntry): { readonly fitRows: number; readonly capacity: number } {
  let fitRows = 1;
  while (round3(gridExtent(fitRows + 1) + DISTRICT_PAD * 2) <= entry.reservedDepth + 0.001) {
    fitRows += 1;
  }
  return { fitRows, capacity: Math.max(1, entry.cols * fitRows) };
}

const ANNEX_MAX_PARCELS = 24;

function cmpDistrictIdNatural(a: string, b: string): number {
  const ma = /^(.+)#annex-(\d+)$/u.exec(a);
  const mb = /^(.+)#annex-(\d+)$/u.exec(b);
  if (ma && mb && ma[1] === mb[1]) {
    return Number.parseInt(ma[2]!, 10) - Number.parseInt(mb[2]!, 10);
  }
  return cmp(a, b);
}

function packSparsePinnedMembers(
  slots: readonly (DistrictMember | null)[],
): { readonly members: readonly DistrictMember[]; readonly slotIndices: readonly number[] } {
  const members: DistrictMember[] = [];
  const slotIndices: number[] = [];
  for (let i = 0; i < slots.length; i += 1) {
    const m = slots[i];
    if (m !== null && m !== undefined) {
      members.push(m);
      slotIndices.push(i);
    }
  }
  return { members, slotIndices };
}

function placeHomeDistricts(
  specs: readonly DistrictSpec[],
  capabilities: readonly OrreryCapability[],
  baseline?: LayoutBaseline,
): readonly PlacedDistrict[] {
  // RFC9-5 / RFC9-14(a): Unadopted capability drafts anchor NOTHING and pack strictly after
  // all adopted & perimeter districts so adding/removing drafts never shifts adopted geography.
  const unadoptedSpecs = specs
    .filter((s) => s.kind === 'unadopted-draft')
    .sort((a, b) => cmpDistrictIdNatural(a.id, b.id));
  const anchoredSpecs = specs.filter((s) => s.kind !== 'unadopted-draft');

  if (baseline === undefined) {
    const capSpecs = anchoredSpecs.filter((s) => s.kind === 'capability' || s.kind === 'retired-ghost');
    const perimeterSpecs = anchoredSpecs.filter((s) => s.kind !== 'capability' && s.kind !== 'retired-ghost');
    const orderedCaps = orderCapabilitiesByDependency(capSpecs, capabilities);
    const placedCaps = packShelfDistricts(orderedCaps, true, 0);
    const capMaxZ = placedCaps.reduce((m, d) => Math.max(m, d.z + d.depth), 0);
    const capMaxX = Math.max(UNIT_STRIDE * 3, placedCaps.reduce((m, d) => Math.max(m, d.x + d.width), 0));
    const perimeterStartZ = placedCaps.length > 0 ? round3(capMaxZ + AVENUE_GAP) : 0;
    const placedPerimeter = packShelfDistricts(perimeterSpecs, true, perimeterStartZ, capMaxX);
    const allAnchored = [...placedCaps, ...placedPerimeter];
    if (unadoptedSpecs.length === 0) return allAnchored;
    const anchoredMaxZ = allAnchored.reduce((m, d) => Math.max(m, d.z + d.depth), 0);
    const unadoptedStartZ = allAnchored.length > 0 ? round3(anchoredMaxZ + AVENUE_GAP * 1.4) : 0;
    const placedUnadopted = packShelfDistricts(unadoptedSpecs, false, unadoptedStartZ, capMaxX);
    return [...allAnchored, ...placedUnadopted];
  }

  const baselineById = new Map(baseline.districts.map((e) => [e.districtId, e]));
  const placed: PlacedDistrict[] = [];
  const frontierQueue: DistrictSpec[] = [];

  // Index existing baseline annexes per parent district (`districtId#annex-N`) so multi-round appends stay pinned.
  const annexesByParent = new Map<string, { readonly index: number; readonly entry: LayoutBaselineEntry }[]>();
  for (const entry of baseline.districts) {
    const m = /^(.+)#annex-(\d+)$/u.exec(entry.districtId);
    if (m) {
      const parentId = m[1]!;
      const idx = Number.parseInt(m[2]!, 10);
      const list = annexesByParent.get(parentId) ?? [];
      list.push({ index: idx, entry });
      annexesByParent.set(parentId, list);
    }
  }
  for (const list of annexesByParent.values()) {
    list.sort((a, b) => a.index - b.index);
  }

  // Compute safe outer-frontier baseline below every pinned/retired district.
  const maxPinnedZ = baseline.districts.reduce((m, e) => Math.max(m, e.z + e.reservedDepth), 0);
  const maxPinnedX = Math.max(24, baseline.districts.reduce((m, e) => Math.max(m, e.x + e.reservedWidth), 0));

  for (const spec of anchoredSpecs) {
    const pinned = baselineById.get(spec.id);
    if (pinned === undefined) {
      frontierQueue.push(spec);
      continue;
    }

    const existingAnnexes = annexesByParent.get(spec.id) ?? [];
    const memberById = new Map(spec.members.map((m) => [m.file.id, m]));
    const used = new Set<string>();

    // Preserve exact sparse slot indices from `pinned.parcelOrder` so hiding, deleting, or
    // RFC9-16(c)-relocating one file NEVER reflows any surviving neighbor.
    const mainCap = capacityForPinnedEntry(pinned);
    const mainSlots: (DistrictMember | null)[] = new Array(mainCap.capacity).fill(null);
    for (let i = 0; i < pinned.parcelOrder.length && i < mainCap.capacity; i += 1) {
      const fid = pinned.parcelOrder[i]!;
      if (fid === '') continue;
      const m = memberById.get(fid);
      if (m !== undefined) {
        mainSlots[i] = m;
        used.add(fid);
      }
    }

    const annexSlotList: {
      readonly index: number;
      readonly entry: LayoutBaselineEntry;
      readonly slots: (DistrictMember | null)[];
      readonly fitRows: number;
      readonly capacity: number;
      readonly reservedTailStart: number;
    }[] = [];
    for (const ax of existingAnnexes) {
      const axCap = capacityForPinnedEntry(ax.entry);
      const axSlots: (DistrictMember | null)[] = new Array(axCap.capacity).fill(null);
      for (let i = 0; i < ax.entry.parcelOrder.length && i < axCap.capacity; i += 1) {
        const fid = ax.entry.parcelOrder[i]!;
        if (fid === '') continue;
        const m = memberById.get(fid);
        if (m !== undefined && !used.has(fid)) {
          axSlots[i] = m;
          used.add(fid);
        }
      }
      annexSlotList.push({
        index: ax.index,
        entry: ax.entry,
        slots: axSlots,
        fitRows: axCap.fitRows,
        capacity: axCap.capacity,
        reservedTailStart: Math.min(axCap.capacity, ax.entry.parcelOrder.length),
      });
    }

    // Newly added files sort strictly by stable file.id (refactor-proof; RFC9-15/17).
    const added = spec.members.filter((m) => !used.has(m.file.id)).sort((a, b) => cmp(a.file.id, b.file.id));
    let remaining = [...added];

    // Append into unused tail slots first (after pinned.parcelOrder.length) so vacated holes stay calm,
    // then reuse any vacated null slot before spawning new outer-frontier Annex Blocks.
    const fillSlots = (slots: (DistrictMember | null)[], tailStart: number) => {
      for (let i = tailStart; i < slots.length && remaining.length > 0; i += 1) {
        if (slots[i] === null) {
          slots[i] = remaining.shift()!;
        }
      }
      for (let i = 0; i < tailStart && remaining.length > 0; i += 1) {
        if (slots[i] === null) {
          slots[i] = remaining.shift()!;
        }
      }
    };

    fillSlots(mainSlots, Math.min(mainCap.capacity, pinned.parcelOrder.length));
    const packedMain = packSparsePinnedMembers(mainSlots);

    placed.push({
      spec: { ...spec, members: packedMain.members },
      cols: pinned.cols,
      rows: mainCap.fitRows,
      width: pinned.reservedWidth,
      depth: pinned.reservedDepth,
      x: pinned.x,
      z: pinned.z,
      orderedMembers: packedMain.members,
      slotIndices: packedMain.slotIndices,
    });

    for (const ax of annexSlotList) {
      fillSlots(ax.slots, ax.reservedTailStart);
      const packedAx = packSparsePinnedMembers(ax.slots);
      placed.push({
        spec: {
          id: ax.entry.districtId,
          label: `${spec.label} (Annex ${ax.index})`,
          kind: spec.kind,
          capabilityId: spec.capabilityId,
          annexOf: spec.id,
          vacantSpec: false,
          placementNote: `Outer-frontier Annex Block ${ax.index} for ${spec.label} (RFC9-17): preserves existing neighbor coordinates within layout version.`,
          members: packedAx.members,
        },
        cols: ax.entry.cols,
        rows: ax.fitRows,
        width: ax.entry.reservedWidth,
        depth: ax.entry.reservedDepth,
        x: ax.entry.x,
        z: ax.entry.z,
        orderedMembers: packedAx.members,
        slotIndices: packedAx.slotIndices,
      });
    }

    // Spawn unbounded outer-frontier Annex Blocks (#annex-N) for any remaining overflow (RFC9-17).
    let nextAnnexIndex = existingAnnexes.length > 0 ? existingAnnexes[existingAnnexes.length - 1]!.index + 1 : 1;
    while (remaining.length > 0) {
      const chunk = remaining.slice(0, ANNEX_MAX_PARCELS);
      remaining = remaining.slice(ANNEX_MAX_PARCELS);
      frontierQueue.push({
        id: `${spec.id}#annex-${nextAnnexIndex}`,
        label: `${spec.label} (Annex ${nextAnnexIndex})`,
        kind: spec.kind,
        capabilityId: spec.capabilityId,
        annexOf: spec.id,
        vacantSpec: false,
        placementNote: `Outer-frontier Annex Block ${nextAnnexIndex} for ${spec.label} (RFC9-17): preserves existing neighbor coordinates within layout version.`,
        members: chunk,
      });
      nextAnnexIndex += 1;
    }
  }

  if (frontierQueue.length > 0) {
    // Canonical natural sort ensures permutation order-independence including #annex-10 > #annex-2 (RFC9-15(b)(3)).
    frontierQueue.sort((a, b) => cmpDistrictIdNatural(a.id, b.id));
    const frontierStartZ = round3(Math.max(maxPinnedZ + AVENUE_GAP * 1.4, baseline.frontierNextZ ?? 0));
    const frontierPlaced = packShelfDistricts(frontierQueue, true, frontierStartZ, maxPinnedX);
    placed.push(...frontierPlaced);
  }

  if (unadoptedSpecs.length > 0) {
    const anchoredMaxZ = placed.reduce((m, d) => Math.max(m, d.z + d.depth), maxPinnedZ);
    const unadoptedStartZ = round3(Math.max(anchoredMaxZ + AVENUE_GAP * 1.4, baseline.frontierNextZ ?? 0));
    placed.push(...packShelfDistricts(unadoptedSpecs, false, unadoptedStartZ, maxPinnedX));
  }

  return placed;
}

/**
 * Concentric size-tier grid placement for the Lines of Code analytical plane.
 */
function placeConcentricLocDistricts(specs: readonly DistrictSpec[]): readonly PlacedDistrict[] {
  const byId = new Map(specs.map((s) => [s.id, s]));
  const placed: PlacedDistrict[] = [];
  const make = (spec: DistrictSpec, x: number, z: number): PlacedDistrict => {
    const fp = districtFootprintFor(spec.members.length, false);
    return { spec, cols: fp.cols, rows: fp.rows, width: fp.width, depth: fp.depth, x: round3(x), z: round3(z), orderedMembers: spec.members };
  };

  // Place Very Large tier at origin (0, 0).
  const veryLarge = byId.get('zone:loc:very-large');
  let coreW = 0;
  let coreD = 0;
  if (veryLarge !== undefined) {
    const p = make(veryLarge, 0, 0);
    placed.push(p);
    coreW = p.width;
    coreD = p.depth;
  }

  // Ring 1: Large tier east of Very Large; Medium tier south of Very Large.
  const large = byId.get('zone:loc:large');
  let eastX = coreW > 0 ? round3(coreW + AVENUE_GAP) : 0;
  let topBandMaxD = coreD;
  if (large !== undefined) {
    const p = make(large, eastX, 0);
    placed.push(p);
    eastX = round3(p.x + p.width + AVENUE_GAP);
    topBandMaxD = Math.max(topBandMaxD, p.depth);
  }

  const medium = byId.get('zone:loc:medium');
  let southZ = topBandMaxD > 0 ? round3(topBandMaxD + AVENUE_GAP) : 0;
  let midRowMaxD = 0;
  let midRowX = 0;
  if (medium !== undefined) {
    const p = make(medium, 0, southZ);
    placed.push(p);
    midRowX = round3(p.width + AVENUE_GAP);
    midRowMaxD = Math.max(midRowMaxD, p.depth);
  }

  const small = byId.get('zone:loc:small');
  if (small !== undefined) {
    const p = make(small, midRowX, southZ);
    placed.push(p);
    midRowMaxD = Math.max(midRowMaxD, p.depth);
  }

  const sideX = Math.max(eastX, midRowX + (small ? districtFootprintFor(small.members.length, false).width + AVENUE_GAP : 0));
  let sideZ = 0;
  for (const id of ['zone:loc:docs', 'zone:loc:vaults']) {
    const spec = byId.get(id);
    if (spec !== undefined) {
      const p = make(spec, sideX, sideZ);
      placed.push(p);
      sideZ = round3(p.z + p.depth + AVENUE_GAP);
    }
  }
  const unknown = byId.get('zone:loc:unknown');
  if (unknown !== undefined) {
    const zPos = round3(southZ + (midRowMaxD > 0 ? midRowMaxD + AVENUE_GAP : 0));
    placed.push(make(unknown, 0, zPos));
  }
  return placed;
}

/**
 * Distinct analytical morphology 2: Parallel Area-Proportional Zoning Corridors for Code Maturity (V3).
 * Equal corridor column width makes each band's depth directly proportional to its codebase share.
 */
function placeCorridorMaturityDistricts(specs: readonly DistrictSpec[]): readonly PlacedDistrict[] {
  const maxMembers = Math.max(1, ...specs.map((s) => s.members.length));
  const sharedCols = Math.min(12, Math.max(4, Math.ceil(Math.sqrt(maxMembers * 2.2))));
  const evenCols = sharedCols % 2 === 1 ? sharedCols + 1 : sharedCols;
  const corridorWidth = round3(gridExtent(evenCols) + DISTRICT_PAD * 2);

  const placed: PlacedDistrict[] = [];
  let cursorZ = 0;
  for (const spec of specs) {
    const rows = Math.max(1, Math.ceil(spec.members.length / evenCols));
    const depth = round3(gridExtent(rows) + DISTRICT_PAD * 2);
    placed.push({
      spec,
      cols: evenCols,
      rows,
      width: corridorWidth,
      depth,
      x: 0,
      z: round3(cursorZ),
      orderedMembers: spec.members,
    });
    cursorZ = round3(cursorZ + depth + AVENUE_GAP);
  }
  return placed;
}

export function captureFixedGridLock(
  projection: CityProjection,
  options?: { readonly lockBuildingSlots?: boolean },
): FixedGridLock {
  const lockBuildingSlots =
    options?.lockBuildingSlots ?? (projection.viewId === 'home-capability' || projection.viewId === 'directory-anatomy');
  const districts: FixedGridDistrictSlot[] = projection.districts.map((d) => {
    let rows = 1;
    while (round3(gridExtent(rows + 1) + DISTRICT_PAD * 2) <= d.depth + 0.001) {
      rows += 1;
    }
    return {
      id: d.id,
      label: d.label,
      kind: d.kind,
      capabilityId: d.capabilityId,
      annexOf: d.annexOf,
      x: d.x,
      z: d.z,
      width: d.width,
      depth: d.depth,
      cols: d.cols,
      rows,
      placementNote: d.placementNote,
    };
  });
  const buildingSlots: FixedGridBuildingSlot[] = lockBuildingSlots
    ? projection.buildings.map((b) => ({
        fileId: b.fileId,
        districtId: b.districtId,
        x: b.x,
        z: b.z,
        width: b.width,
        depth: b.depth,
      }))
    : [];
  return {
    viewId: projection.viewId,
    bounds: { ...projection.bounds },
    districts,
    roads: projection.roads.map((r) => ({ ...r })),
    buildingSlots,
    lockBuildingSlots,
  };
}

/**
 * Computes a single consistent fixed grid lock across an entire historical
 * timelapse sequence so municipal roads, bounds, district parcels, and (for
 * Home & Directory views) building lots NEVER shift while scrubbing across time.
 */
export function captureTimelapseGridLock(
  snapshots: readonly OrrerySnapshot[],
  options: Omit<ProjectionOptions, 'fixedGrid'>,
): FixedGridLock {
  if (snapshots.length === 0) {
    throw new Error('captureTimelapseGridLock requires at least one snapshot');
  }
  const latest = snapshots[snapshots.length - 1]!;
  const viewId = options.viewId;

  if (viewId === 'home-capability' || viewId === 'directory-anatomy') {
    // Union all capabilities and files ever present across the timespan (latest metadata wins)
    // so every district and every file reserves one permanent non-shifting lot.
    const capById = new Map<string, OrreryCapability>();
    const fileById = new Map<string, OrrerySnapshotFile>();
    for (const snap of snapshots) {
      for (const cap of snap.capabilities) capById.set(cap.id, cap);
      for (const file of snap.files) fileById.set(file.id, file);
    }
    const unionSnapshot: OrrerySnapshot = {
      ...latest,
      capabilities: [...capById.values()].sort((a, b) => cmp(a.id, b.id)),
      files: [...fileById.values()].sort((a, b) => cmp(a.path, b.path) || cmp(a.id, b.id)),
    };
    const unionProj = projectCity(unionSnapshot, options);
    return captureFixedGridLock(unionProj, { lockBuildingSlots: true });
  }

  // Analytical views (LOC, Maturity, Imports): buildings legitimately migrate across bands
  // over time, so lock the district boxes, roads, and bounds to the max-population envelope.
  const latestProj = projectCity(latest, options);
  const peakCountByDistrict = new Map<string, number>();
  const sampleDistrictById = new Map<string, CityDistrict>();
  for (const d of latestProj.districts) {
    peakCountByDistrict.set(d.id, d.buildingCount);
    sampleDistrictById.set(d.id, d);
  }
  for (let i = 0; i < snapshots.length - 1; i += 1) {
    const p = projectCity(snapshots[i]!, options);
    for (const d of p.districts) {
      const prev = peakCountByDistrict.get(d.id) ?? 0;
      if (d.buildingCount > prev) peakCountByDistrict.set(d.id, d.buildingCount);
      if (!sampleDistrictById.has(d.id)) sampleDistrictById.set(d.id, d);
    }
  }

  // Re-pack analytical zones once using peak per-district capacities so boxes never resize or overflow.
  const orderedIds = [
    ...latestProj.districts.map((d) => d.id),
    ...[...sampleDistrictById.keys()].filter((id) => !latestProj.districts.some((d) => d.id === id)).sort(cmp),
  ];
  const dummyMember = (idx: number): DistrictMember => ({
    file: {
      id: `slot:${idx}`,
      path: `slot/${idx}`,
      resourceKind: 'code',
      language: 'text',
      lineCount: 1,
      sizeBytes: 1,
      commitCount: 0,
      lastCommitDaysAgo: 0,
      hasPairedTest: null,
      testFileCount: null,
      imports: [],
      capabilityIds: [],
    },
    placementKind: 'analytical-cluster',
    mappingSource: 'unmapped',
    epistemicLabel: 'observed',
    unknownReason: null,
  });
  const envelopeSpecs: DistrictSpec[] = orderedIds.map((id) => {
    const sample = sampleDistrictById.get(id)!;
    const peak = Math.max(1, peakCountByDistrict.get(id) ?? 1);
    const members: DistrictMember[] = [];
    for (let k = 0; k < peak; k += 1) members.push(dummyMember(k));
    return {
      id: sample.id,
      label: sample.label,
      kind: sample.kind,
      capabilityId: sample.capabilityId,
      annexOf: sample.annexOf,
      vacantSpec: false,
      placementNote: sample.placementNote,
      members,
    };
  });
  const placedEnv: readonly PlacedDistrict[] =
    viewId === 'lines-of-code'
      ? placeConcentricLocDistricts(envelopeSpecs)
      : viewId === 'code-maturity'
        ? placeCorridorMaturityDistricts(envelopeSpecs)
        : packShelfDistricts(envelopeSpecs, false, 0);

  const envRoads = buildMunicipalRoads(placedEnv);
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const pd of placedEnv) {
    minX = Math.min(minX, pd.x);
    maxX = Math.max(maxX, pd.x + pd.width);
    minZ = Math.min(minZ, pd.z);
    maxZ = Math.max(maxZ, pd.z + pd.depth);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 10;
    minZ = 0;
    maxZ = 10;
  }
  return {
    viewId,
    bounds: { minX: round3(minX), maxX: round3(maxX), minZ: round3(minZ), maxZ: round3(maxZ) },
    districts: placedEnv.map((pd) => ({
      id: pd.spec.id,
      label: pd.spec.label,
      kind: pd.spec.kind,
      capabilityId: pd.spec.capabilityId,
      annexOf: pd.spec.annexOf,
      x: pd.x,
      z: pd.z,
      width: pd.width,
      depth: pd.depth,
      cols: pd.cols,
      rows: pd.rows,
      placementNote: pd.spec.placementNote,
    })),
    roads: envRoads,
    buildingSlots: [],
    lockBuildingSlots: false,
  };
}

function buildMunicipalRoads(placedDistricts: readonly PlacedDistrict[]): CityRoad[] {
  const roads: CityRoad[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (const pd of placedDistricts) {
    minX = Math.min(minX, pd.x);
    maxX = Math.max(maxX, pd.x + pd.width);
    minZ = Math.min(minZ, pd.z);
    maxZ = Math.max(maxZ, pd.z + pd.depth);

    for (let c = BLOCK_PARCELS; c < pd.cols; c += BLOCK_PARCELS) {
      const roadX = round3(pd.x + DISTRICT_PAD + parcelOffset(c) - COLLECTOR_GAP + 0.12);
      roads.push({
        id: `road:${pd.spec.id}:col:${c}`,
        kind: 'collector',
        x: roadX,
        z: round3(pd.z + 0.4),
        width: round3(COLLECTOR_GAP - 0.24),
        depth: round3(pd.depth - 0.8),
      });
    }
    for (let r = BLOCK_PARCELS; r < pd.rows; r += BLOCK_PARCELS) {
      const roadZ = round3(pd.z + DISTRICT_PAD + parcelOffset(r) - COLLECTOR_GAP + 0.12);
      roads.push({
        id: `road:${pd.spec.id}:row:${r}`,
        kind: 'collector',
        x: round3(pd.x + 0.4),
        z: roadZ,
        width: round3(pd.width - 0.8),
        depth: round3(COLLECTOR_GAP - 0.24),
      });
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 10;
    minZ = 0;
    maxZ = 10;
  }

  const roadW = round3(AVENUE_GAP - 0.7);
  const roadInset = 0.35;
  const overlapsAnyDistrict = (rx: number, rz: number, rw: number, rd: number): boolean =>
    placedDistricts.some(
      (d) => rx + 0.05 < d.x + d.width && rx + rw - 0.05 > d.x && rz + 0.05 < d.z + d.depth && rz + rd - 0.05 > d.z,
    );

  const ringLeft = round3(minX - AVENUE_GAP + roadInset);
  const ringRight = round3(maxX + roadInset);
  const ringTop = round3(minZ - AVENUE_GAP + roadInset);
  const ringBottom = round3(maxZ + roadInset);
  const ringSpanW = round3(ringRight + roadW - ringLeft);
  const ringSpanD = round3(ringBottom + roadW - ringTop);

  roads.push(
    { id: 'road:arterial:ring:n', kind: 'arterial', x: ringLeft, z: ringTop, width: ringSpanW, depth: roadW },
    { id: 'road:arterial:ring:s', kind: 'arterial', x: ringLeft, z: ringBottom, width: ringSpanW, depth: roadW },
    { id: 'road:arterial:ring:w', kind: 'arterial', x: ringLeft, z: ringTop, width: roadW, depth: ringSpanD },
    { id: 'road:arterial:ring:e', kind: 'arterial', x: ringRight, z: ringTop, width: roadW, depth: ringSpanD },
  );

  const shelves = new Map<number, PlacedDistrict[]>();
  for (const d of placedDistricts) {
    const key = round3(d.z);
    const list = shelves.get(key);
    if (list !== undefined) list.push(d);
    else shelves.set(key, [d]);
  }
  const sortedShelfZs = [...shelves.keys()].sort((a, b) => a - b);

  for (let i = 0; i < sortedShelfZs.length; i += 1) {
    const sz = sortedShelfZs[i]!;
    const row = shelves.get(sz)!.sort((a, b) => a.x - b.x);
    const rowMaxBottom = Math.max(...row.map((d) => d.z + d.depth));

    if (i > 0) {
      const hz = round3(sz - AVENUE_GAP + roadInset);
      if (!overlapsAnyDistrict(ringLeft + roadW, hz, ringSpanW - roadW * 2, roadW)) {
        roads.push({
          id: `road:arterial:h:${i}`,
          kind: 'arterial',
          x: round3(ringLeft + roadW),
          z: hz,
          width: round3(ringSpanW - roadW * 2),
          depth: roadW,
        });
      }
    }

    for (let j = 1; j < row.length; j += 1) {
      const prev = row[j - 1]!;
      const cur = row[j]!;
      const gap = cur.x - (prev.x + prev.width);
      if (gap < roadW * 0.5) continue;
      const vx = round3(prev.x + prev.width + (gap - roadW) * 0.5);
      const vz = round3(sz - roadInset);
      const vd = round3(rowMaxBottom - sz + roadInset * 2);
      if (!overlapsAnyDistrict(vx, sz, roadW, rowMaxBottom - sz)) {
        roads.push({
          id: `road:arterial:v:${i}:${j}`,
          kind: 'arterial',
          x: vx,
          z: vz,
          width: roadW,
          depth: vd,
        });
      }
    }
  }

  return roads;
}

function parcelIndexFromOffset(delta: number, limit: number): number {
  for (let i = 0; i < limit; i += 1) {
    if (Math.abs(parcelOffset(i) - delta) <= 0.05) return i;
  }
  return -1;
}

export function captureLayoutBaseline(
  projection: CityProjection,
  meta?: { readonly adoptionRef?: string; readonly previousBaseline?: LayoutBaseline },
): LayoutBaseline {
  if (!projection.isHomeGeography) {
    throw new Error('RFC9-14(a): layout baselines may only be captured from home geography');
  }
  const buildingsByDistrict = new Map<string, CityBuilding[]>();
  for (const b of projection.buildings) {
    const list = buildingsByDistrict.get(b.districtId);
    if (list !== undefined) list.push(b);
    else buildingsByDistrict.set(b.districtId, [b]);
  }
  // RFC9-5 / RFC9-14(a): exclude unadopted drafts from baselines, frontierNextZ, and declarationsDigest.
  const anchoredDistricts = projection.districts.filter((d) => d.unadopted !== true);
  const districts: LayoutBaselineEntry[] = [...anchoredDistricts]
    .sort((a, b) => cmpDistrictIdNatural(a.id, b.id))
    .map((d) => {
      const members = (buildingsByDistrict.get(d.id) ?? []).sort(
        (a, b) => a.z - b.z || a.x - b.x || cmp(a.fileId, b.fileId),
      );
      let fitRows = 1;
      while (round3(gridExtent(fitRows + 1) + DISTRICT_PAD * 2) <= d.depth + 0.001) {
        fitRows += 1;
      }
      const sparseByIdx = new Map<number, string>();
      let maxIdx = -1;
      let allMapped = true;
      for (const m of members) {
        const col = parcelIndexFromOffset(round3(m.x - d.x - DISTRICT_PAD), d.cols);
        const row = parcelIndexFromOffset(round3(m.z - d.z - DISTRICT_PAD), fitRows + 8);
        if (col >= 0 && row >= 0) {
          const idx = row * d.cols + col;
          sparseByIdx.set(idx, m.fileId);
          if (idx > maxIdx) maxIdx = idx;
        } else {
          allMapped = false;
        }
      }
      let parcelOrder: string[];
      if (allMapped && maxIdx >= 0) {
        parcelOrder = [];
        for (let i = 0; i <= maxIdx; i += 1) {
          parcelOrder.push(sparseByIdx.get(i) ?? '');
        }
      } else {
        parcelOrder = members.map((m) => m.fileId);
      }
      return {
        districtId: d.id,
        x: d.x,
        z: d.z,
        reservedWidth: d.width,
        reservedDepth: d.depth,
        cols: d.cols,
        parcelOrder,
      };
    });
  const retiredDistrictIds = [
    ...new Set([
      ...(meta?.previousBaseline?.retiredDistrictIds ?? []),
      ...anchoredDistricts.filter((d) => d.retired === true).map((d) => d.id),
    ]),
  ].sort(cmp);
  const frontierNextZ = round3(anchoredDistricts.reduce((m, d) => Math.max(m, d.z + d.depth), 0) + AVENUE_GAP * 1.4);
  const baselineDigest = sha256Hex(JSON.stringify({ layoutVersion: projection.layoutVersion, districts }));
  const declarationsDigest = sha256Hex(
    JSON.stringify(
      anchoredDistricts
        .filter((d) => d.capabilityId !== null && d.annexOf === null)
        .map((d) => d.capabilityId)
        .sort(),
    ),
  );
  return {
    layoutVersion: projection.layoutVersion,
    baselineDigest,
    declarationsDigest,
    ...(meta?.adoptionRef ? { adoptionRef: meta.adoptionRef } : {}),
    districts,
    ...(retiredDistrictIds.length > 0 ? { retiredDistrictIds } : {}),
    frontierNextZ,
  };
}

/**
 * Computes exact cross-view building movement and home-sibling cohort
 * dispersion when switching topologies (V3, V6: "Don't Lose My Building").
 */
export function computeViewTransition(
  from: CityProjection,
  to: CityProjection,
  pinnedFileId?: string | null,
): ViewTransitionSummary {
  const fromByFile = new Map(from.buildings.map((b) => [b.fileId, b]));
  const toByFile = new Map(to.buildings.map((b) => [b.fileId, b]));
  const transitions: BuildingTransition[] = [];
  let movedCount = 0;

  for (const [fileId, bTo] of toByFile.entries()) {
    const bFrom = fromByFile.get(fileId);
    if (bFrom === undefined) continue;
    const dx = bTo.x - bFrom.x;
    const dz = bTo.z - bFrom.z;
    const dist = round3(Math.hypot(dx, dz));
    if (dist > 0.01) movedCount += 1;
    transitions.push({
      fileId,
      path: bTo.path,
      fromX: bFrom.x,
      fromZ: bFrom.z,
      fromHeight: bFrom.height,
      toX: bTo.x,
      toZ: bTo.z,
      toHeight: bTo.height,
      fromDistrictId: bFrom.districtId,
      fromDistrictLabel: bFrom.districtLabel,
      toDistrictId: bTo.districtId,
      toDistrictLabel: bTo.districtLabel,
      distanceMoved: dist,
    });
  }
  transitions.sort((a, b) => cmp(a.path, b.path));

  let pinnedSummary: ViewTransitionSummary['pinnedSummary'] = null;
  if (pinnedFileId !== undefined && pinnedFileId !== null) {
    const bFrom = fromByFile.get(pinnedFileId);
    const bTo = toByFile.get(pinnedFileId);
    if (bFrom !== undefined && bTo !== undefined) {
      const siblings = from.buildings.filter((b) => b.districtId === bFrom.districtId);
      const bucketMap = new Map<string, { districtId: string; districtLabel: string; count: number }>();
      for (const sib of siblings) {
        const dest = toByFile.get(sib.fileId);
        if (dest === undefined) continue;
        const cur = bucketMap.get(dest.districtId);
        if (cur !== undefined) cur.count += 1;
        else bucketMap.set(dest.districtId, { districtId: dest.districtId, districtLabel: dest.districtLabel, count: 1 });
      }
      const cohortDispersion: CohortDispersionBucket[] = [...bucketMap.values()].sort(
        (a, b) => b.count - a.count || cmp(a.districtLabel, b.districtLabel),
      );
      pinnedSummary = {
        fileId: bTo.fileId,
        path: bTo.path,
        fromDistrictLabel: bFrom.districtLabel,
        toDistrictLabel: bTo.districtLabel,
        distanceMoved: round3(Math.hypot(bTo.x - bFrom.x, bTo.z - bFrom.z)),
        siblingCount: siblings.length,
        cohortDispersion,
      };
    }
  }

  const switchKind: ViewTransitionSummary['switchKind'] =
    from.isHomeGeography && to.isHomeGeography
      ? from.evaluation.snapshotRevision !== to.evaluation.snapshotRevision ||
        from.evaluation.asOfInstant !== to.evaluation.asOfInstant
        ? 'scenario-switch'
        : 'home-lens-switch'
      : 'analytical-plane-switch';
  const transitionLabel =
    switchKind === 'home-lens-switch'
      ? `Home lens switch (${from.lensId ?? 'architecture'} -> ${to.lensId ?? 'architecture'}; coordinates preserved)`
      : switchKind === 'scenario-switch'
        ? `Scenario switch (${from.evaluation.snapshotRevision} -> ${to.evaluation.snapshotRevision})`
        : `Analytical-plane switch (${from.viewId} -> ${to.viewId}; coordinates recomputed, not Home Geography)`;

  return {
    fromViewId: from.viewId,
    toViewId: to.viewId,
    switchKind,
    transitionLabel,
    transitions,
    movedCount,
    pinnedSummary,
  };
}

export function projectCity(snapshot: OrrerySnapshot, options: ProjectionOptions): CityProjection {
  const viewId: ViewId = options.viewId;
  const lensId: HomeLensId | null = viewId === 'home-capability' ? (options.lensId ?? 'architecture') : (options.lensId ?? null);
  const includeDocs = options.includeDocs ?? true;
  const includeTests = options.includeTests ?? false;
  const includeVaults = options.includeVaults ?? true;
  const layoutVersion = options.layoutVersion ?? 'orrery-grid-v2';
  const suppressedDeclaredDependencyRegions = [...new Set(options.suppressDeclaredDependencyRegions ?? [])].sort(cmp);
  const evalStamp = {
    snapshotRevision: snapshot.evaluation.snapshotRevision,
    asOfInstant: snapshot.evaluation.asOfInstant,
  };

  const channelSpec = resolveViewChannels(viewId, lensId, evalStamp);
  const heightEntry = requireRegisteredChannel(channelSpec.heightChannelId);
  const colorEntry = requireRegisteredChannel(channelSpec.colorChannelId);
  const proximityEntry = requireRegisteredChannel(channelSpec.proximityChannelId);
  if (channelSpec.isHomeGeography) {
    // RFC9-9(b) / RFC9-26: declared-dependency positional state channel must be registered.
    requireRegisteredChannel('edge:declared-dependency-state');
  }
  const legend = generateLegend(viewId, lensId, includeDocs || includeVaults, {
    suppressDeclaredDependencyRegions: suppressedDeclaredDependencyRegions,
    evalStamp,
  });

  // RFC9-13 / RFC9-17: compute layout, coordinates, and district truth counts from unfiltered
  // structural files FIRST so personal activeFilters never shift coordinates or flip truth encodings.
  const files = selectStructuralFiles(snapshot, includeDocs, includeTests, includeVaults);
  const { outCount, inCount, adjacency } = buildImportDegreeMaps(files);

  const activeCapIds = new Set(
    snapshot.capabilities
      .filter((c) => c.adoptionState !== 'unadopted-draft' && c.lifecycle !== 'retired')
      .map((c) => c.id),
  );
  let distinctMembersByCap: ReadonlyMap<string, ReadonlySet<string>> = new Map();
  let sharedContributionByCap: ReadonlyMap<string, number> = new Map();
  let districtSpecs: readonly DistrictSpec[];
  if (viewId === 'home-capability') {
    const home = buildHomeDistricts(snapshot.capabilities, files);
    districtSpecs = home.specs;
    distinctMembersByCap = home.distinctMembersByCap;
    sharedContributionByCap = home.sharedContributionByCap;
  } else if (viewId === 'lines-of-code') {
    districtSpecs = buildLocDistricts(files, activeCapIds);
  } else if (viewId === 'code-maturity') {
    districtSpecs = buildMaturityDistricts(files, snapshot.selfObservation, activeCapIds);
  } else if (viewId === 'directory-anatomy') {
    districtSpecs = buildDirectoryAnatomyDistricts(files, activeCapIds);
  } else if (viewId === 'component-architecture') {
    districtSpecs = buildComponentArchitectureDistricts(snapshot.capabilities, files);
  } else {
    districtSpecs = buildImportClusterDistricts(files, adjacency, activeCapIds);
  }

  const activeFixedGrid = options.fixedGrid !== undefined && options.fixedGrid.viewId === viewId ? options.fixedGrid : undefined;
  let placedDistricts: readonly PlacedDistrict[];
  if (activeFixedGrid !== undefined) {
    const specById = new Map(districtSpecs.map((s) => [s.id, s]));
    const lockedPlaced: PlacedDistrict[] = [];
    const consumedIds = new Set<string>();
    for (const slot of activeFixedGrid.districts) {
      const spec = specById.get(slot.id);
      if (spec !== undefined) {
        consumedIds.add(slot.id);
        lockedPlaced.push({
          spec,
          cols: slot.cols,
          rows: slot.rows,
          width: slot.width,
          depth: slot.depth,
          x: slot.x,
          z: slot.z,
          orderedMembers: spec.members,
        });
      } else {
        // Reserve future/unborn district footprint so roads and neighbors never shift across timelapse frames.
        lockedPlaced.push({
          spec: {
            id: slot.id,
            label: slot.label,
            kind: slot.kind,
            capabilityId: slot.capabilityId,
            annexOf: slot.annexOf,
            vacantSpec: false,
            placementNote: `Reserved parcel — not yet created at revision ${snapshot.evaluation.snapshotRevision}.`,
            members: [],
          },
          cols: slot.cols,
          rows: slot.rows,
          width: slot.width,
          depth: slot.depth,
          x: slot.x,
          z: slot.z,
          orderedMembers: [],
          reservedFuture: true,
        });
      }
    }
    const extraSpecs = districtSpecs.filter((s) => !consumedIds.has(s.id));
    if (extraSpecs.length > 0) {
      const startZ = round3(activeFixedGrid.bounds.maxZ + AVENUE_GAP);
      const targetW = Math.max(24, round3(activeFixedGrid.bounds.maxX - activeFixedGrid.bounds.minX));
      lockedPlaced.push(...packShelfDistricts(extraSpecs, false, startZ, targetW));
    }
    placedDistricts = lockedPlaced;
  } else {
    placedDistricts =
      viewId === 'home-capability'
        ? placeHomeDistricts(districtSpecs, snapshot.capabilities, options.layoutBaseline)
        : viewId === 'lines-of-code'
          ? placeConcentricLocDistricts(districtSpecs)
          : viewId === 'code-maturity'
            ? placeCorridorMaturityDistricts(districtSpecs)
            : packShelfDistricts(districtSpecs, false, 0);
  }

  const lockedSlotByFileId =
    activeFixedGrid !== undefined && activeFixedGrid.lockBuildingSlots
      ? new Map(activeFixedGrid.buildingSlots.map((s) => [s.fileId, s]))
      : null;

  const buildings: CityBuilding[] = [];
  const districts: CityDistrict[] = [];
  const buildingByPath = new Map<string, CityBuilding>();

  let minX = activeFixedGrid !== undefined ? activeFixedGrid.bounds.minX : Number.POSITIVE_INFINITY;
  let maxX = activeFixedGrid !== undefined ? activeFixedGrid.bounds.maxX : Number.NEGATIVE_INFINITY;
  let minZ = activeFixedGrid !== undefined ? activeFixedGrid.bounds.minZ : Number.POSITIVE_INFINITY;
  let maxZ = activeFixedGrid !== undefined ? activeFixedGrid.bounds.maxZ : Number.NEGATIVE_INFINITY;

  for (const pd of placedDistricts) {
    minX = Math.min(minX, pd.x);
    maxX = Math.max(maxX, pd.x + pd.width);
    minZ = Math.min(minZ, pd.z);
    maxZ = Math.max(maxZ, pd.z + pd.depth);

    let observedCount = 0;
    let unknownCount = 0;
    let docCount = 0;
    let vaultCount = 0;

    // Pre-mark locked building slot positions inside this district so fallback placements never collide.
    const occupiedCoords = new Set<string>();
    if (lockedSlotByFileId !== null) {
      for (const m of pd.orderedMembers) {
        const slot = lockedSlotByFileId.get(m.file.id);
        if (slot !== undefined && slot.districtId === pd.spec.id) {
          occupiedCoords.add(`${slot.x}:${slot.z}`);
        }
      }
    }
    let fallbackCursor = 0;

    pd.orderedMembers.forEach((member, index) => {
      const isCivic = isCivicKind(member.file.resourceKind);
      const isVault = member.file.resourceKind === 'vault';
      let bx: number;
      let bz: number;
      let bw: number;
      let bd: number;

      const lockedSlot = lockedSlotByFileId?.get(member.file.id);
      if (lockedSlot !== undefined && lockedSlot.districtId === pd.spec.id) {
        bx = lockedSlot.x;
        bz = lockedSlot.z;
        bw = lockedSlot.width;
        bd = lockedSlot.depth;
      } else {
        const pinnedCellIdx = pd.slotIndices !== undefined ? pd.slotIndices[index]! : index;
        let cellIdx = lockedSlotByFileId !== null ? fallbackCursor : pinnedCellIdx;
        let candX = 0;
        let candZ = 0;
        while (true) {
          const row = Math.floor(cellIdx / pd.cols);
          const rawCol = cellIdx % pd.cols;
          const col = viewId === 'dependency-cluster' && row % 2 === 1 ? pd.cols - 1 - rawCol : rawCol;
          candX = round3(pd.x + DISTRICT_PAD + parcelOffset(col));
          candZ = round3(pd.z + DISTRICT_PAD + parcelOffset(row));
          cellIdx += 1;
          if (!occupiedCoords.has(`${candX}:${candZ}`)) break;
        }
        if (lockedSlotByFileId !== null) {
          fallbackCursor = cellIdx;
          occupiedCoords.add(`${candX}:${candZ}`);
        }
        bx = candX;
        bz = candZ;
        bw = isCivic || isVault ? round3(PARCEL_SIZE * 0.96) : round3(PARCEL_SIZE * 0.86);
        bd = isCivic || isVault ? round3(PARCEL_SIZE * 0.96) : round3(PARCEL_SIZE * 0.86);
      }

      const inDeg = inCount.get(member.file.path) ?? 0;
      const outDeg = outCount.get(member.file.path) ?? 0;
      const degree = outDeg + inDeg;

      let heightResult =
        channelSpec.heightChannelId === 'height:loc'
          ? scaleLocHeight(member.file)
          : channelSpec.heightChannelId === 'height:verification-evidence'
            ? scaleVerificationHeight(member.file, snapshot.selfObservation)
            : channelSpec.heightChannelId === 'height:maturity-depth'
              ? scaleMaturityHeight(member.file, snapshot.selfObservation)
              : scaleCouplingHeight(degree, member.file);

      let epistemicLabel: EpistemicLabel = member.epistemicLabel;
      let unknownReason: UnknownReason | null = member.unknownReason;
      if (heightResult.unknown && epistemicLabel !== 'unknown') {
        epistemicLabel = 'unknown';
        unknownReason = 'missing-evidence';
      }

      let colorResult: { readonly color: string; readonly band: string; readonly unknown: boolean };
      if (channelSpec.colorChannelId === 'color:architecture-role') {
        colorResult = architectureColor(member.file, epistemicLabel === 'unknown');
      } else if (channelSpec.colorChannelId === 'color:verification-status') {
        colorResult = verificationStatusColor(member.file, snapshot.selfObservation);
      } else if (channelSpec.colorChannelId === 'color:loc-heatmap') {
        colorResult = locHeatmapColor(member.file);
      } else if (channelSpec.colorChannelId === 'color:churn-hotspot') {
        colorResult = churnHotspotColor(member.file);
      } else if (channelSpec.colorChannelId === 'color:maturity-heatmap') {
        colorResult = maturityHeatmapColor(member.file, snapshot.selfObservation);
      } else if (channelSpec.colorChannelId === 'color:coupling-direction') {
        colorResult = couplingDirectionColor(inDeg, outDeg, member.file, epistemicLabel === 'unknown');
      } else if (channelSpec.colorChannelId === 'color:crate-group') {
        if (isVault) {
          colorResult = { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
        } else if (isCivic) {
          colorResult = { color: '#9c8055', band: 'Docs / Specs / Ontologies', unknown: false };
        } else {
          const rank = member.clusterRank ?? 0;
          colorResult = {
            color: CLUSTER_COLORS[rank % CLUSTER_COLORS.length]!,
            band: deriveCrateOrGroup(member.file),
            unknown: false,
          };
        }
      } else {
        if (isVault) {
          colorResult = { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
        } else if (isCivic) {
          colorResult = { color: '#9c8055', band: 'Docs / Specs / Ontologies', unknown: false };
        } else if (member.clusterRank === undefined || member.clusterRank >= 99) {
          colorResult = { color: '#78808a', band: 'Isolated', unknown: false };
        } else {
          colorResult = {
            color: CLUSTER_COLORS[member.clusterRank % CLUSTER_COLORS.length]!,
            band: `Community ${member.clusterRank + 1}`,
            unknown: false,
          };
        }
      }

      if (colorResult.unknown && epistemicLabel !== 'unknown') {
        epistemicLabel = 'unknown';
        unknownReason = 'missing-evidence';
      }

      // RFC2-13 / RFC2-25 / REQ-005 S2: An admitted challenge suspends the claim to Unknown (`challenge-suspended`, `suspended` tier)
      // — suspending BOTH color AND height to Unknown stub — while keeping its deterministic basis visible.
      const admittedChallenge = (member.file.challenges ?? []).find((c) => c.lifecycle === 'admitted');
      let renderingTier: Cap1RenderingTier | undefined;
      let deterministicBasis: string | null | undefined;
      if (admittedChallenge !== undefined) {
        epistemicLabel = 'unknown';
        unknownReason = 'challenge-suspended';
        renderingTier = 'suspended';
        deterministicBasis = admittedChallenge.deterministicBasis;
        heightResult = { height: UNKNOWN_STUB_HEIGHT, unknown: true };
        colorResult = { color: '#6e747d', band: 'Challenge suspended (Unknown)', unknown: true };
      } else if (epistemicLabel === 'unknown') {
        // RFC2-25 parent-label lock: Unknown claims may carry ONLY `suspended`, `declared-only`, or untiered (`undefined`).
        if (member.placementKind === 'unknown-placed-contradiction' || unknownReason === 'contradicted-pending-adjudication') {
          renderingTier = 'suspended';
        } else if (member.mappingSource === 'declared-only') {
          renderingTier = 'declared-only';
        } else {
          renderingTier = undefined;
        }
      } else if (epistemicLabel === 'inferred') {
        renderingTier = 'asserted-by-worker';
      } else if (member.file.verificationRecord?.executed) {
        renderingTier = 'gate-backed';
      } else if (channelSpec.heightChannelId === 'height:maturity-depth' || channelSpec.colorChannelId === 'color:maturity-heatmap') {
        renderingTier = 'reduced-fidelity';
      } else {
        renderingTier = 'report-fact';
      }

      const activeMemberCaps = member.file.capabilityIds.filter((cid) => activeCapIds.has(cid));
      const isUnmappedCode =
        !isCivic &&
        !isVault &&
        (member.placementKind === 'unmapped-path-derived' ||
          member.mappingSource === 'llm-draft' ||
          activeMemberCaps.length === 0);
      const isUnmappedNonCode = isCivic && (member.unmappedResource === true || activeMemberCaps.length === 0);
      const effectiveResolutionRoute =
        admittedChallenge !== undefined
          ? `resolve:challenge:${admittedChallenge.challengeId}`
          : member.resolutionRoute ??
            member.adjudicationRoute ??
            (epistemicLabel === 'unknown' ? `verify:evidence:${member.file.id}` : null);

      if (epistemicLabel === 'unknown') unknownCount += 1;
      else observedCount += 1;
      if (isCivic) docCount += 1;
      if (isVault) vaultCount += 1;

      const testLinkage = resolveTestLinkage(member.file);
      const building: CityBuilding = {
        id: `bldg:${member.file.id}`,
        fileId: member.file.id,
        path: member.file.path,
        label: shortLabel(member.file.path),
        districtId: pd.spec.id,
        districtLabel: pd.spec.label,
        ...(member.file.componentBlockId !== undefined ? { componentBlockId: member.file.componentBlockId } : {}),
        ...(member.file.repositoryId !== undefined ? { repositoryId: member.file.repositoryId } : {}),
        resourceKind: member.file.resourceKind,
        language: member.file.language,
        placementKind: member.placementKind,
        mappingSource: member.mappingSource,
        capabilityIds: [...new Set(member.file.capabilityIds)].sort(cmp),
        specCitations: [...new Set(member.file.specCitations ?? [])].sort(cmp),
        crateOrGroup: deriveCrateOrGroup(member.file),
        ...(member.inferredHints && member.inferredHints.length > 0 ? { inferredHints: member.inferredHints } : {}),
        ...(member.presenceLinks && member.presenceLinks.length > 0 ? { presenceLinks: member.presenceLinks } : {}),
        ...(member.conflictMarker === true ? { conflictMarker: true } : {}),
        ...(member.adjudicationRoute !== undefined ? { adjudicationRoute: member.adjudicationRoute } : {}),
        ...(effectiveResolutionRoute !== null ? { resolutionRoute: effectiveResolutionRoute } : {}),
        x: bx,
        z: bz,
        width: bw,
        depth: bd,
        height: heightResult.height,
        heightUnknown: heightResult.unknown,
        color: colorResult.color,
        colorBand: colorResult.band,
        colorUnknown: colorResult.unknown,
        epistemicLabel,
        unknownReason,
        unknownLabel: epistemicLabel === 'unknown' ? 'Unknown' : null,
        ...(renderingTier !== undefined ? { renderingTier } : {}),
        ...(deterministicBasis !== undefined ? { deterministicBasis } : {}),
        ...(isUnmappedNonCode ? { unmappedResource: true } : {}),
        ...(isUnmappedCode
          ? {
              pathDerivedPlacementDisclaimer: 'path-derived placement (may move on refactor)',
              declarationDraftingRoute: `draft:declaration:${member.file.id}`,
              mappingRuleRoute: `author:mapping-rule:${member.file.id}`,
            }
          : {}),
        ...(member.file.verificationRecord !== undefined ? { verificationRecord: member.file.verificationRecord } : {}),
        ...(member.file.workState !== undefined ? { workState: member.file.workState } : {}),
        freshness: snapshot.evaluation.freshness,
        lineCount: member.file.lineCount,
        sizeBytes: member.file.sizeBytes,
        commitCount: member.file.commitCount,
        lastCommitDaysAgo: member.file.lastCommitDaysAgo,
        hasPairedTest: member.file.hasPairedTest,
        testLinkage,
        vaultMemberCount: member.file.vaultMemberCount ?? null,
        importCount: outCount.get(member.file.path) ?? 0,
        importedByCount: inCount.get(member.file.path) ?? 0,
        explanation: {
          heightChannelId: heightEntry.id,
          heightReason: isVault
            ? `Collapsed vault parcel (${member.file.vaultMemberCount ?? 1} files -> ${heightResult.height}u)`
            : heightResult.unknown
              ? `${heightEntry.title}: ${heightEntry.unknownBehavior}`
              : channelSpec.heightChannelId === 'height:loc'
                ? `${member.file.lineCount} observed lines -> ${heightResult.height}u`
                : channelSpec.heightChannelId === 'height:verification-evidence'
                  ? `Executed verification (${member.file.verificationRecord?.status ?? 'unknown'}) -> ${heightResult.height}u`
                  : channelSpec.heightChannelId === 'height:maturity-depth'
                    ? `${member.file.commitCount === null ? 'Unknown commits' : `${member.file.commitCount} commits`}, linkage=${testLinkage} -> ${heightResult.height}u`
                    : `${degree} static import edges -> ${heightResult.height}u`,
          colorChannelId: colorEntry.id,
          colorReason: `${colorEntry.title}: ${colorResult.band}`,
          proximityChannelId: proximityEntry.id,
          proximityReason: isUnmappedNonCode
            ? `${pd.spec.label} — Unmapped non-code resource (disclosed; no declared capability)`
            : member.file.matchedClassifierRuleId
              ? `${pd.spec.label} — matched deterministic rule "${member.file.matchedClassifierRuleId}" (${pd.spec.placementNote})`
              : `${pd.spec.label} — ${pd.spec.placementNote}`,
          resourceKindReason: isVault
            ? `Collapsed Vault (${member.file.vaultMemberCount ?? 1} files; RFC9-42/43)`
            : isCivic
              ? `Non-code ${member.file.resourceKind} (low wide plinth, RFC9-11(a))`
              : `Executable ${member.file.resourceKind} (${member.file.language})`,
        },
      };
      buildings.push(building);
      buildingByPath.set(building.path, building);
    });

    const isSharedAggregateDistrict =
      pd.spec.kind === 'shared' || pd.spec.kind === 'placement-undeclared';
    const capSharedCount =
      pd.spec.capabilityId !== null && pd.spec.annexOf === null
        ? (sharedContributionByCap.get(pd.spec.capabilityId) ?? 0)
        : isSharedAggregateDistrict
          ? pd.orderedMembers.length
          : 0;
    const capDistinctCount =
      pd.spec.capabilityId !== null && pd.spec.annexOf === null && distinctMembersByCap.has(pd.spec.capabilityId)
        ? distinctMembersByCap.get(pd.spec.capabilityId)!.size
        : pd.orderedMembers.length;
    const sharedDisclosure =
      capSharedCount > 0 ? `${capSharedCount} shared, counted once at project scope` : null;

    // Build semantic component blocks inside this capability district (RFC9-4).
    let componentBlocks: DistrictComponentBlock[] | undefined;
    if (pd.spec.componentBlockDecls && pd.spec.componentBlockDecls.length > 0) {
      componentBlocks = pd.spec.componentBlockDecls.map((decl) => ({
        id: decl.id,
        name: decl.name,
        buildingIds: pd.orderedMembers
          .filter((m) => m.file.componentBlockId === decl.id)
          .map((m) => `bldg:${m.file.id}`),
      }));
    }

    districts.push({
      id: pd.spec.id,
      label: pd.spec.label,
      kind: pd.spec.kind,
      capabilityId: pd.spec.capabilityId,
      annexOf: pd.spec.annexOf,
      vacantSpec: pd.spec.vacantSpec,
      ...(pd.spec.earnedEmpty === true ? { earnedEmpty: true } : {}),
      ...(pd.spec.mappingCoverageRef !== undefined ? { mappingCoverageRef: pd.spec.mappingCoverageRef } : {}),
      ...(pd.reservedFuture === true ? { reservedFuture: true } : {}),
      ...(pd.spec.unadopted === true ? { unadopted: true } : {}),
      ...(pd.spec.retired === true ? { retired: true } : {}),
      ...(pd.spec.conflictMarker === true ? { conflictMarker: true } : {}),
      ...(pd.spec.adjudicationRoute !== undefined ? { adjudicationRoute: pd.spec.adjudicationRoute } : {}),
      ...(componentBlocks !== undefined ? { componentBlocks } : {}),
      x: pd.x,
      z: pd.z,
      width: pd.width,
      depth: pd.depth,
      cols: pd.cols,
      buildingCount: pd.orderedMembers.length,
      memberCount: capDistinctCount,
      observedCount,
      unknownCount: pd.spec.vacantSpec ? 1 : unknownCount,
      docCount,
      vaultCount,
      sharedContributionCount: capSharedCount,
      sharedDisclosure,
      placementNote: pd.spec.placementNote,
    });
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 10;
    minZ = 0;
    maxZ = 10;
  }

  const roads: CityRoad[] =
    activeFixedGrid !== undefined && placedDistricts.length === activeFixedGrid.districts.length
      ? activeFixedGrid.roads.map((r) => ({ ...r }))
      : buildMunicipalRoads(placedDistricts);

  // Compute declared-dependency edges, succeeds identity edges, multi-capability presence edges,
  // and non-positional observed/execution edges (RFC9-6, RFC9-9, RFC9-9(b), RFC9-15(b)(4), RFC9-19(a)).
  const edges: CityEdge[] = [];
  let depHonored = 0;
  let depRefreshClearable = 0;
  let depStructurallyUnhonorable = 0;
  let depUnknown = 0;
  const baselineRefLabel = options.layoutBaseline?.baselineDigest
    ? `layout:${layoutVersion}:${options.layoutBaseline.baselineDigest.slice(0, 12)}`
    : `layout:${layoutVersion}:fresh`;

  if (viewId === 'home-capability') {
    const primaryDistrictByCap = new Map(
      placedDistricts
        .filter((d) => d.spec.capabilityId !== null && d.spec.annexOf === null && d.spec.kind === 'capability')
        .map((d) => [d.spec.capabilityId!, d]),
    );
    const dryRunDistrictByCap =
      options.layoutBaseline !== undefined
        ? new Map(
            placeHomeDistricts(districtSpecs, snapshot.capabilities, undefined)
              .filter((d) => d.spec.capabilityId !== null && d.spec.annexOf === null && d.spec.kind === 'capability')
              .map((d) => [d.spec.capabilityId!, d]),
          )
        : primaryDistrictByCap;

    const activeAdoptedCaps = [...snapshot.capabilities]
      .filter((c) => c.adoptionState !== 'unadopted-draft' && c.lifecycle !== 'retired')
      .sort((a, b) => cmp(a.id, b.id));
    for (const cap of activeAdoptedCaps) {
      for (const depId of [...new Set(cap.dependsOn ?? [])].sort(cmp)) {
        if (depId === cap.id) continue;
        const from = primaryDistrictByCap.get(cap.id);
        const to = primaryDistrictByCap.get(depId);
        if (from === undefined || to === undefined) {
          depUnknown += 1;
          edges.push({
            id: `edge:dep:${cap.id}->${depId}`,
            fromId: `district:cap:${cap.id}`,
            toId: `district:cap:${depId}`,
            relation: 'declared-dependency',
            epistemicLabel: 'unknown',
            positionalState: 'unknown',
            backlogCategory: null,
            unknownReason: 'missing-declaration',
            evidencePaths: [cap.declaredBy, baselineRefLabel],
          });
          continue;
        }
        const honored = rectsHaveArterialContact(from, to);
        if (honored) {
          depHonored += 1;
          edges.push({
            id: `edge:dep:${cap.id}->${depId}`,
            fromId: from.spec.id,
            toId: to.spec.id,
            relation: 'declared-dependency',
            epistemicLabel: 'observed',
            positionalState: 'honored',
            backlogCategory: null,
            evidencePaths: [cap.declaredBy, baselineRefLabel],
          });
        } else {
          const dryFrom = dryRunDistrictByCap.get(cap.id);
          const dryTo = dryRunDistrictByCap.get(depId);
          const clearableOnRefresh = dryFrom !== undefined && dryTo !== undefined && rectsHaveArterialContact(dryFrom, dryTo);
          if (clearableOnRefresh) depRefreshClearable += 1;
          else depStructurallyUnhonorable += 1;
          edges.push({
            id: `edge:dep:${cap.id}->${depId}`,
            fromId: from.spec.id,
            toId: to.spec.id,
            relation: 'declared-dependency',
            epistemicLabel: 'observed',
            positionalState: 'not-honored',
            backlogCategory: clearableOnRefresh ? 'refresh-clearable' : 'structurally-unhonorable',
            evidencePaths: [cap.declaredBy, baselineRefLabel],
          });
        }
      }
    }

    // RFC9-6: Split and merge predecessor -> successor `succeeds` edges.
    for (const cap of [...snapshot.capabilities].sort((a, b) => cmp(a.id, b.id))) {
      for (const predId of [...new Set(cap.succeeds ?? [])].sort(cmp)) {
        edges.push({
          id: `edge:succeeds:${cap.id}->${predId}`,
          fromId: `district:cap:${cap.id}`,
          toId: `district:cap:${predId}`,
          relation: 'succeeds',
          epistemicLabel: 'observed',
          evidencePaths: [cap.declaredBy],
          nonPositionalOnly: true,
        });
      }
    }

    // RFC9-19: Non-clone presence links from primary-capability shared components to other participating districts.
    for (const b of buildings) {
      for (const link of b.presenceLinks ?? []) {
        edges.push({
          id: `edge:presence:${b.id}->${link.districtId}`,
          fromId: b.id,
          toId: link.districtId,
          relation: 'multi-capability-presence',
          epistemicLabel: 'observed',
          nonPositionalOnly: true,
        });
      }
    }
  }

  // RFC9-19(a): Component / architecture analytical plane emits full multi-capability edges for ALL multi-capability components.
  if (viewId === 'component-architecture') {
    const activeCapIds = new Set(
      snapshot.capabilities
        .filter((c) => c.adoptionState !== 'unadopted-draft' && c.lifecycle !== 'retired')
        .map((c) => c.id),
    );
    const capDistrictIds = new Set(districts.filter((d) => d.capabilityId !== null).map((d) => d.id));
    for (const b of buildings) {
      if (b.mappingSource === 'llm-draft') continue;
      const activeMemberCaps = b.capabilityIds.filter((cid) => activeCapIds.has(cid));
      if (activeMemberCaps.length > 1) {
        for (const capId of activeMemberCaps) {
          const targetDistrictId = `district:cap:${capId}`;
          if (!capDistrictIds.has(targetDistrictId)) continue;
          edges.push({
            id: `edge:component-cap:${b.id}->${targetDistrictId}`,
            fromId: b.id,
            toId: targetDistrictId,
            relation: 'multi-capability-presence',
            epistemicLabel: b.epistemicLabel === 'unknown' ? 'unknown' : 'observed',
            ...(b.unknownReason ? { unknownReason: b.unknownReason } : {}),
            nonPositionalOnly: true,
          });
        }
      }
    }
  }

  for (const file of files) {
    const fromB = buildingByPath.get(file.path);
    if (fromB === undefined) continue;
    for (const targetPath of [...new Set(file.imports)].sort(cmp)) {
      if (targetPath === file.path) continue;
      const toB = buildingByPath.get(targetPath);
      if (toB === undefined) continue;
      edges.push({
        id: `edge:imp:${fromB.id}->${toB.id}`,
        fromId: fromB.id,
        toId: toB.id,
        relation: 'observed-import',
        epistemicLabel: 'observed',
        nonPositionalOnly: true,
      });
    }
    for (const targetPath of [...new Set(file.structurallyRelatedTo ?? [])].sort(cmp)) {
      if (targetPath === file.path) continue;
      const toB = buildingByPath.get(targetPath);
      if (toB === undefined) continue;
      edges.push({
        id: `edge:struct:${fromB.id}->${toB.id}`,
        fromId: fromB.id,
        toId: toB.id,
        relation: 'structurally-related',
        epistemicLabel: 'observed',
        nonPositionalOnly: true,
      });
    }
    for (const targetPath of [...new Set(file.executionDependsOn ?? [])].sort(cmp)) {
      if (targetPath === file.path) continue;
      const toB = buildingByPath.get(targetPath);
      if (toB === undefined) continue;
      edges.push({
        id: `edge:exec:${fromB.id}->${toB.id}`,
        fromId: fromB.id,
        toId: toB.id,
        relation: 'execution-depends-on',
        epistemicLabel: 'observed',
        nonPositionalOnly: true,
      });
    }
  }

  // RFC9-13: Apply personal activeFilters strictly at visibility projection time without
  // mutating coordinates, district truth counts (`vacantSpec`, `memberCount`, `unknownCount`), or visible truth encodings.
  const { visibleBuildings, hiddenBuildingIds, hiddenItems } = applyPersonalFiltersToBuildings(
    buildings,
    options.activeFilters,
  );
  const visibleEdges =
    hiddenBuildingIds.size > 0
      ? edges.filter((e) => !hiddenBuildingIds.has(e.fromId) && !hiddenBuildingIds.has(e.toId))
      : edges;

  // Optional RFC9-22 repository membership & RFC9-23 trust-authority overlays (never split capabilities).
  let overlays: ProjectionOverlays | undefined;
  if (options.overlays?.repositoryMembership || options.overlays?.authorityBoundaries) {
    overlays = {
      ...(options.overlays.repositoryMembership
        ? { repositoryMembership: buildRepositoryOverlay(snapshot, visibleBuildings) }
        : {}),
      ...(options.overlays.authorityBoundaries ? { authorityBoundaries: buildAuthorityOverlay(snapshot) } : {}),
    };
  }

  // Co-equal tabular rows (RFC9-46) & exact aggregates.
  const unknownByPrimaryReason: Record<string, number> = {};
  for (const b of visibleBuildings) {
    if (b.epistemicLabel === 'unknown') {
      const reason = b.unknownReason ?? 'missing-evidence';
      unknownByPrimaryReason[reason] = (unknownByPrimaryReason[reason] ?? 0) + 1;
    }
  }
  const vacantCapabilities = districts.filter((d) => d.vacantSpec).length;
  if (vacantCapabilities > 0) {
    unknownByPrimaryReason['mapping-coverage-absent'] =
      (unknownByPrimaryReason['mapping-coverage-absent'] ?? 0) + vacantCapabilities;
  }

  const aggregates: CityAggregates = {
    totalBuildings: visibleBuildings.length,
    observedBuildings: visibleBuildings.filter((b) => b.epistemicLabel === 'observed').length,
    unknownBuildings: visibleBuildings.filter((b) => b.epistemicLabel === 'unknown').length,
    docBuildings: visibleBuildings.filter((b) => isCivicKind(b.resourceKind)).length,
    vaultBuildings: visibleBuildings.filter((b) => b.resourceKind === 'vault').length,
    vaultCollapsedFiles: visibleBuildings.reduce((sum, b) => sum + (b.vaultMemberCount ?? 0), 0),
    unmappedBuildings: visibleBuildings.filter((b) => b.placementKind === 'unmapped-path-derived').length,
    unmappedNonCodeResources: visibleBuildings.filter((b) => b.unmappedResource === true).length,
    sharedBuildings: visibleBuildings.filter(
      (b) => b.placementKind === 'shared-infrastructure' || b.placementKind === 'placement-undeclared',
    ).length,
    contradictedBuildings: visibleBuildings.filter((b) => b.placementKind === 'unknown-placed-contradiction').length,
    vacantCapabilities,
    unknownByPrimaryReason,
    declaredDependencyBacklog: {
      honored: depHonored,
      refreshClearable: depRefreshClearable,
      structurallyUnhonorable: depStructurallyUnhonorable,
      unknown: depUnknown,
    },
  };

  const tableRows: CityTableRow[] = visibleBuildings.map((b) => ({
    buildingId: b.id,
    path: b.path,
    districtLabel: b.districtLabel,
    resourceKind: b.resourceKind,
    placementKind: b.placementKind,
    epistemicLabel: b.epistemicLabel,
    unknownReason: b.unknownReason,
    unknownLabel: b.unknownLabel ?? (b.epistemicLabel === 'unknown' ? 'Unknown' : null),
    ...(b.renderingTier !== undefined ? { renderingTier: b.renderingTier } : {}),
    ...(b.deterministicBasis !== undefined ? { deterministicBasis: b.deterministicBasis } : {}),
    ...(b.unmappedResource !== undefined ? { unmappedResource: b.unmappedResource } : {}),
    ...(b.pathDerivedPlacementDisclaimer !== undefined
      ? { pathDerivedPlacementDisclaimer: b.pathDerivedPlacementDisclaimer }
      : {}),
    ...(b.declarationDraftingRoute !== undefined ? { declarationDraftingRoute: b.declarationDraftingRoute } : {}),
    ...(b.mappingRuleRoute !== undefined ? { mappingRuleRoute: b.mappingRuleRoute } : {}),
    ...(b.resolutionRoute !== undefined ? { resolutionRoute: b.resolutionRoute } : {}),
    ...(b.adjudicationRoute !== undefined ? { adjudicationRoute: b.adjudicationRoute } : {}),
    ...(b.verificationRecord !== undefined ? { verificationRecord: b.verificationRecord } : {}),
    ...(b.workState !== undefined ? { workState: b.workState } : {}),
    freshness: b.freshness,
    lineCount: b.lineCount,
    commitCount: b.commitCount,
    hasPairedTest: b.hasPairedTest,
    testLinkage: b.testLinkage,
    vaultMemberCount: b.vaultMemberCount,
    heightMetric: b.explanation.heightReason,
    colorBand: b.colorBand,
  }));

  const secretInfo = formatSnapshotSecretDisclosure(snapshot.secretExclusions);
  const secretDisclosure = { present: secretInfo.present, label: secretInfo.label };

  const projectionCore = {
    surfaceName: MAP_SURFACE_API_NAME,
    viewId,
    viewTitle: channelSpec.viewTitle,
    lensId,
    isHomeGeography: channelSpec.isHomeGeography,
    analyticalMarker: channelSpec.analyticalMarker,
    layoutVersion,
    evaluation: snapshot.evaluation,
    selfObservation: snapshot.selfObservation,
    bounds: { minX: round3(minX), maxX: round3(maxX), minZ: round3(minZ), maxZ: round3(maxZ) },
    districts,
    roads,
    buildings: visibleBuildings,
    edges: visibleEdges,
    legend,
    aggregates,
    tableRows,
    hiddenItems,
    suppressedDeclaredDependencyRegions,
    ...(overlays !== undefined ? { overlays } : {}),
    secretDisclosure,
  };

  const projectionDigest = sha256Hex(JSON.stringify(projectionCore));
  return { ...projectionCore, projectionDigest };
}
