import { sha256Hex } from './hash.js';
import { buildAuthorityOverlay, buildRepositoryOverlay } from './overlays.js';
import { generateLegend, requireRegisteredChannel, resolveViewChannels } from './registry.js';
import {
  MAP_SURFACE_API_NAME,
  type ActiveFilterOptions,
  type BuildingTransition,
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
  if (file.language === 'python') return { color: '#4b8568', band: 'Python', unknown: false };
  return { color: '#34789c', band: 'TypeScript / JS', unknown: false };
}

function locHeatmapColor(file: OrrerySnapshotFile): { readonly color: string; readonly band: string; readonly unknown: boolean } {
  if (file.resourceKind === 'vault') return { color: '#697a86', band: 'Collapsed Vaults', unknown: false };
  if (isCivicKind(file.resourceKind)) return { color: '#a2814c', band: 'Docs / Specs / Ontologies', unknown: false };
  if (file.lineCount === null) return { color: '#6e747d', band: 'Unmeasured (Unknown)', unknown: true };
  if (file.lineCount >= 900) return { color: '#bf5a46', band: 'Very Large (900+ LOC)', unknown: false };
  if (file.lineCount >= 400) return { color: '#c28d38', band: 'Large (400–899 LOC)', unknown: false };
  if (file.lineCount >= 120) return { color: '#4c8b78', band: 'Medium (120–399 LOC)', unknown: false };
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
    return {
      color: '#6e747d',
      band: selfObservation ? 'Self-observed uncertified (Unknown)' : 'Verification / linkage absent (Unknown)',
      unknown: true,
    };
  }
  if (band === 'active-churn') return { color: '#c48836', band: 'Active churn (>=6 commits, <=14d)', unknown: false };
  if (band === 'direct-stable') return { color: '#3b73a3', band: 'Direct test-linked & stable', unknown: false };
  return { color: '#53829e', band: 'Crate test-linked & stable', unknown: false };
}

const CLUSTER_COLORS = ['#34789c', '#b55d47', '#4b8568', '#8366a8', '#ba8439', '#3f8a8c', '#a35f78', '#688547'] as const;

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
}

interface DistrictSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: CityDistrict['kind'];
  readonly capabilityId: string | null;
  readonly annexOf: string | null;
  readonly vacantSpec: boolean;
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

function applyPersonalFilters(
  files: readonly OrrerySnapshotFile[],
  activeFilters?: ActiveFilterOptions,
): { readonly files: readonly OrrerySnapshotFile[]; readonly hiddenItems: HiddenItemsDisclosure } {
  if (!activeFilters) {
    return {
      files,
      hiddenItems: { hiddenCount: 0, byFilter: {}, persistentBanner: null },
    };
  }
  const excludedKinds = new Set(activeFilters.excludeResourceKinds ?? []);
  const excludedDistricts = new Set(activeFilters.excludeDistrictIds ?? []);
  const excludedPrefixes = [...(activeFilters.excludePathPrefixes ?? [])].filter((p) => p.length > 0).sort(cmp);

  if (excludedKinds.size === 0 && excludedDistricts.size === 0 && excludedPrefixes.length === 0) {
    return {
      files,
      hiddenItems: { hiddenCount: 0, byFilter: {}, persistentBanner: null },
    };
  }

  const visible: OrrerySnapshotFile[] = [];
  const byFilter: Record<string, number> = {};
  let hiddenCount = 0;

  for (const file of files) {
    let hidden = false;
    if (excludedKinds.has(file.resourceKind)) {
      const key = `resourceKind:${file.resourceKind}`;
      byFilter[key] = (byFilter[key] ?? 0) + 1;
      hidden = true;
    }
    if (excludedDistricts.size > 0) {
      const capDistricts =
        file.capabilityIds.length > 0 ? file.capabilityIds.map((id) => `district:cap:${id}`) : ['district:unmapped'];
      for (const did of capDistricts) {
        if (excludedDistricts.has(did)) {
          const key = `district:${did}`;
          byFilter[key] = (byFilter[key] ?? 0) + 1;
          hidden = true;
          break;
        }
      }
    }
    for (const prefix of excludedPrefixes) {
      if (file.path.startsWith(prefix)) {
        const key = `pathPrefix:${prefix}`;
        byFilter[key] = (byFilter[key] ?? 0) + 1;
        hidden = true;
        break;
      }
    }
    if (hidden) {
      hiddenCount += 1;
    } else {
      visible.push(file);
    }
  }

  return {
    files: visible,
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
  const sharedMembersByCap = new Map<string, Set<string>>();
  for (const cap of activeAdoptedCaps) {
    buckets.set(`district:cap:${cap.id}`, []);
    distinctMembersByCap.set(cap.id, new Set());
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

    if (declaredCaps.length === 0) {
      if (isCivicKind(file.resourceKind)) {
        docMembers.push({
          file,
          placementKind: 'resource-civic',
          mappingSource,
          epistemicLabel: 'observed',
          unknownReason: null,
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

    if (declaredCaps.length === 1) {
      const capId = declaredCaps[0]!;
      distinctMembersByCap.get(capId)!.add(file.id);
      buckets.get(`district:cap:${capId}`)!.push({
        file,
        placementKind: isCivicKind(file.resourceKind) ? 'resource-civic' : 'capability-home',
        mappingSource,
        epistemicLabel: anchoredEpistemic,
        unknownReason: anchoredReason,
        ...(combinedHints.length > 0 ? { inferredHints: combinedHints } : {}),
        ...(isDeclaredOnly ? { resolutionRoute: `verify:declared-only:${file.id}` } : {}),
      });
      continue;
    }

    // RFC9-20: Competing `placed_in` declarations render as Contradiction (Unknown-placed)
    // and are counted in NEITHER candidate district!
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

    // Valid multi-capability membership (RFC9-19, RFC9-21): record distinct contribution in every participating capability.
    for (const capId of declaredCaps) {
      distinctMembersByCap.get(capId)!.add(file.id);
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
      });
    } else if (activeCapById.has(placements[0]!)) {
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
    const codeMemberCount = members.filter((m) => m.file.resourceKind === 'code').length;
    const vacantSpec = codeMemberCount === 0;
    specs.push({
      id,
      label: cap.name,
      kind: 'capability',
      capabilityId: cap.id,
      annexOf: null,
      vacantSpec,
      ...(cap.componentBlocks ? { componentBlockDecls: cap.componentBlocks } : {}),
      placementNote: vacantSpec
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
      label: 'Docs & Ontologies',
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

function buildLocDistricts(files: readonly OrrerySnapshotFile[]): readonly DistrictSpec[] {
  const landmarks: DistrictMember[] = [];
  const highrise: DistrictMember[] = [];
  const midrise: DistrictMember[] = [];
  const compact: DistrictMember[] = [];
  const unmeasured: DistrictMember[] = [];
  const docs: DistrictMember[] = [];
  const vaults: DistrictMember[] = [];

  for (const file of files) {
    if (file.resourceKind === 'vault') {
      vaults.push({ file, placementKind: 'vault-corpus', mappingSource: file.mappingSource ?? 'unmapped', epistemicLabel: 'observed', unknownReason: null });
    } else if (isCivicKind(file.resourceKind)) {
      docs.push({ file, placementKind: 'resource-civic', mappingSource: file.mappingSource ?? 'unmapped', epistemicLabel: 'observed', unknownReason: null });
    } else if (file.lineCount === null) {
      unmeasured.push({ file, placementKind: 'analytical-cluster', mappingSource: file.mappingSource ?? 'unmapped', epistemicLabel: 'unknown', unknownReason: 'missing-evidence' });
    } else if (file.lineCount >= 900) {
      landmarks.push({ file, placementKind: 'analytical-cluster', mappingSource: file.mappingSource ?? 'unmapped', epistemicLabel: 'observed', unknownReason: null });
    } else if (file.lineCount >= 400) {
      highrise.push({ file, placementKind: 'analytical-cluster', mappingSource: file.mappingSource ?? 'unmapped', epistemicLabel: 'observed', unknownReason: null });
    } else if (file.lineCount >= 120) {
      midrise.push({ file, placementKind: 'analytical-cluster', mappingSource: file.mappingSource ?? 'unmapped', epistemicLabel: 'observed', unknownReason: null });
    } else {
      compact.push({ file, placementKind: 'analytical-cluster', mappingSource: file.mappingSource ?? 'unmapped', epistemicLabel: 'observed', unknownReason: null });
    }
  }

  const sortByLocDesc = (list: DistrictMember[]) =>
    [...list].sort((a, b) => (b.file.lineCount ?? -1) - (a.file.lineCount ?? -1) || cmp(a.file.path, b.file.path));

  const zones: DistrictSpec[] = [];
  if (landmarks.length > 0) {
    zones.push({
      id: 'zone:loc:cbd',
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
      id: 'zone:loc:highrise',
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
      id: 'zone:loc:midrise',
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
      id: 'zone:loc:compact',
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
      label: 'Docs & Ontologies',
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

function buildMaturityDistricts(files: readonly OrrerySnapshotFile[], selfObservation: boolean): readonly DistrictSpec[] {
  const directStable: DistrictMember[] = [];
  const crateStable: DistrictMember[] = [];
  const active: DistrictMember[] = [];
  const untested: DistrictMember[] = [];
  const docs: DistrictMember[] = [];
  const vaults: DistrictMember[] = [];

  for (const file of files) {
    const band = classifyMaturityBand(file, selfObservation);
    const ms = file.mappingSource ?? 'unmapped';
    if (band === 'vault-corpus') {
      vaults.push({ file, placementKind: 'vault-corpus', mappingSource: ms, epistemicLabel: 'observed', unknownReason: null });
    } else if (band === 'civic-docs') {
      docs.push({ file, placementKind: 'resource-civic', mappingSource: ms, epistemicLabel: 'observed', unknownReason: null });
    } else if (band === 'direct-stable') {
      directStable.push({ file, placementKind: 'analytical-cluster', mappingSource: ms, epistemicLabel: 'observed', unknownReason: null });
    } else if (band === 'crate-stable') {
      crateStable.push({ file, placementKind: 'analytical-cluster', mappingSource: ms, epistemicLabel: 'observed', unknownReason: null });
    } else if (band === 'active-churn') {
      active.push({ file, placementKind: 'analytical-cluster', mappingSource: ms, epistemicLabel: 'observed', unknownReason: null });
    } else {
      untested.push({ file, placementKind: 'analytical-cluster', mappingSource: ms, epistemicLabel: 'unknown', unknownReason: 'missing-evidence' });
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
      label: 'Docs & Ontologies',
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
        members: compFiles.map((file) => ({
          file,
          placementKind: 'analytical-cluster' as const,
          mappingSource: file.mappingSource ?? 'unmapped',
          epistemicLabel: 'observed' as const,
          unknownReason: null,
          clusterRank: idx,
        })),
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
      members: overflowFiles.map((file) => ({
        file,
        placementKind: 'analytical-cluster' as const,
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed' as const,
        unknownReason: null,
        clusterRank: MAX_NAMED_CLUSTERS,
      })),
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
      members: isolated.sort((a, b) => cmp(a.path, b.path)).map((file) => ({
        file,
        placementKind: 'analytical-cluster' as const,
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed' as const,
        unknownReason: null,
        clusterRank: 99,
      })),
    });
  }
  if (docs.length > 0) {
    zones.push({
      id: 'zone:cluster:docs',
      label: 'Docs & Ontologies',
      kind: 'docs',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Optional non-code documentation files (RFC9-11(a)).',
      members: docs.sort((a, b) => cmp(a.path, b.path)).map((file) => ({
        file,
        placementKind: 'resource-civic' as const,
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed' as const,
        unknownReason: null,
        clusterRank: 99,
      })),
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

function buildDirectoryAnatomyDistricts(files: readonly OrrerySnapshotFile[]): readonly DistrictSpec[] {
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
      .map((file) => ({
        file,
        placementKind: 'analytical-cluster' as const,
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed' as const,
        unknownReason: null,
        clusterRank: idx,
      })),
  }));

  if (docs.length > 0) {
    zones.push({
      id: 'zone:dir:docs',
      label: 'Docs & Ontologies',
      kind: 'docs',
      capabilityId: null,
      annexOf: null,
      vacantSpec: false,
      placementNote: 'Optional non-code documentation files (RFC9-11(a)).',
      members: docs.sort((a, b) => cmp(a.path, b.path)).map((file) => ({
        file,
        placementKind: 'resource-civic' as const,
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed' as const,
        unknownReason: null,
        clusterRank: 99,
      })),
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
    if (file.resourceKind === 'vault') {
      vaults.push({
        file,
        placementKind: 'vault-corpus',
        mappingSource: file.mappingSource ?? 'unmapped',
        epistemicLabel: 'observed',
        unknownReason: null,
      });
      continue;
    }
    const caps = [...new Set(file.capabilityIds)].filter((id) => capById.has(id)).sort(cmp);
    const placements = [...new Set(file.declaredPlacements ?? [])].sort(cmp);
    const mappingSource = file.mappingSource ?? (caps.length > 0 ? 'declared-map' : 'unmapped');

    if (caps.length > 1) {
      const isConflict = placements.length > 1;
      const isUndeclared = placements.length === 0;
      multiCapMembers.push({
        file,
        placementKind: isConflict
          ? 'unknown-placed-contradiction'
          : isUndeclared
            ? 'placement-undeclared'
            : 'analytical-cluster',
        mappingSource,
        epistemicLabel: isConflict || isUndeclared ? 'unknown' : 'observed',
        unknownReason: isConflict
          ? 'contradicted-pending-adjudication'
          : isUndeclared
            ? 'missing-declaration'
            : null,
        conflictMarker: isConflict,
        adjudicationRoute: isConflict ? `adjudicate:placement:${file.id}` : null,
      });
      continue;
    }

    if (caps.length === 1) {
      buckets.get(`district:cap:${caps[0]!}`)!.push({
        file,
        placementKind: 'analytical-cluster',
        mappingSource,
        epistemicLabel: mappingSource === 'declared-only' ? 'unknown' : 'observed',
        unknownReason: mappingSource === 'declared-only' ? 'missing-evidence' : null,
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
      });
    } else {
      unmapped.push({
        file,
        placementKind: 'unmapped-path-derived',
        mappingSource: 'unmapped',
        epistemicLabel: 'unknown',
        unknownReason: 'missing-declaration',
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
      label: 'Docs & Ontologies',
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
  for (const cap of capabilities) {
    for (const dep of cap.dependsOn ?? []) {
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

function placeHomeDistricts(
  specs: readonly DistrictSpec[],
  capabilities: readonly OrreryCapability[],
  baseline?: LayoutBaseline,
): readonly PlacedDistrict[] {
  if (baseline === undefined) {
    const capSpecs = specs.filter((s) => s.kind === 'capability' || s.kind === 'retired-ghost');
    const perimeterSpecs = specs.filter((s) => s.kind !== 'capability' && s.kind !== 'retired-ghost');
    const orderedCaps = orderCapabilitiesByDependency(capSpecs, capabilities);
    const placedCaps = packShelfDistricts(orderedCaps, true, 0);
    const capMaxZ = placedCaps.reduce((m, d) => Math.max(m, d.z + d.depth), 0);
    const capMaxX = Math.max(UNIT_STRIDE * 3, placedCaps.reduce((m, d) => Math.max(m, d.x + d.width), 0));
    const perimeterStartZ = placedCaps.length > 0 ? round3(capMaxZ + AVENUE_GAP) : 0;
    const placedPerimeter = packShelfDistricts(perimeterSpecs, true, perimeterStartZ, capMaxX);
    return [...placedCaps, ...placedPerimeter];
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

  for (const spec of specs) {
    const pinned = baselineById.get(spec.id);
    if (pinned === undefined) {
      frontierQueue.push(spec);
      continue;
    }

    const existingAnnexes = annexesByParent.get(spec.id) ?? [];
    const memberById = new Map(spec.members.map((m) => [m.file.id, m]));
    const used = new Set<string>();

    // First, place baseline-pinned files into their exact pinned main district & existing pinned annexes.
    const mainCap = capacityForPinnedEntry(pinned);
    const mainOrdered: DistrictMember[] = [];
    for (const fid of pinned.parcelOrder) {
      const m = memberById.get(fid);
      if (m !== undefined) {
        mainOrdered.push(m);
        used.add(fid);
      }
    }

    const annexOrderedList: { readonly index: number; readonly entry: LayoutBaselineEntry; readonly members: DistrictMember[]; readonly fitRows: number; readonly capacity: number }[] = [];
    for (const ax of existingAnnexes) {
      const axCap = capacityForPinnedEntry(ax.entry);
      const axMembers: DistrictMember[] = [];
      for (const fid of ax.entry.parcelOrder) {
        const m = memberById.get(fid);
        if (m !== undefined && !used.has(fid)) {
          axMembers.push(m);
          used.add(fid);
        }
      }
      annexOrderedList.push({
        index: ax.index,
        entry: ax.entry,
        members: axMembers,
        fitRows: axCap.fitRows,
        capacity: axCap.capacity,
      });
    }

    // Newly added files sort strictly by stable file.id (refactor-proof; RFC9-15/17).
    const added = spec.members.filter((m) => !used.has(m.file.id)).sort((a, b) => cmp(a.file.id, b.file.id));
    let remaining = [...added];

    // Fill free slots in the pinned main district, then existing pinned annexes.
    const mainFree = Math.max(0, mainCap.capacity - mainOrdered.length);
    if (mainFree > 0 && remaining.length > 0) {
      mainOrdered.push(...remaining.slice(0, mainFree));
      remaining = remaining.slice(mainFree);
    }

    placed.push({
      spec: { ...spec, members: mainOrdered },
      cols: pinned.cols,
      rows: mainCap.fitRows,
      width: pinned.reservedWidth,
      depth: pinned.reservedDepth,
      x: pinned.x,
      z: pinned.z,
      orderedMembers: mainOrdered,
    });

    for (const ax of annexOrderedList) {
      const free = Math.max(0, ax.capacity - ax.members.length);
      if (free > 0 && remaining.length > 0) {
        ax.members.push(...remaining.slice(0, free));
        remaining = remaining.slice(free);
      }
      placed.push({
        spec: {
          ...spec,
          id: ax.entry.districtId,
          label: `${spec.label} (Annex ${ax.index})`,
          annexOf: spec.id,
          vacantSpec: false,
          placementNote: `Outer-frontier Annex Block ${ax.index} for ${spec.label} (RFC9-17): preserves existing neighbor coordinates within layout version.`,
          members: ax.members,
        },
        cols: ax.entry.cols,
        rows: ax.fitRows,
        width: ax.entry.reservedWidth,
        depth: ax.entry.reservedDepth,
        x: ax.entry.x,
        z: ax.entry.z,
        orderedMembers: ax.members,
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
    // Canonical sort ensures permutation order-independence (RFC9-15(b)(3)).
    frontierQueue.sort((a, b) => cmp(a.id, b.id));
    const frontierStartZ = round3(Math.max(maxPinnedZ + AVENUE_GAP * 1.4, baseline.frontierNextZ ?? 0));
    const frontierPlaced = packShelfDistricts(frontierQueue, true, frontierStartZ, maxPinnedX);
    placed.push(...frontierPlaced);
  }

  return placed;
}

/**
 * Distinct analytical morphology 1: Concentric CBD-to-Suburb Skyline for Lines of Code (V3).
 */
function placeConcentricLocDistricts(specs: readonly DistrictSpec[]): readonly PlacedDistrict[] {
  const byId = new Map(specs.map((s) => [s.id, s]));
  const placed: PlacedDistrict[] = [];
  const make = (spec: DistrictSpec, x: number, z: number): PlacedDistrict => {
    const fp = districtFootprintFor(spec.members.length, false);
    return { spec, cols: fp.cols, rows: fp.rows, width: fp.width, depth: fp.depth, x: round3(x), z: round3(z), orderedMembers: spec.members };
  };

  // Place CBD Landmark downtown at center (0, 0).
  const cbd = byId.get('zone:loc:cbd');
  let coreW = 0;
  let coreD = 0;
  if (cbd !== undefined) {
    const p = make(cbd, 0, 0);
    placed.push(p);
    coreW = p.width;
    coreD = p.depth;
  }

  // Ring 1: High-rise right beside CBD to the East; Midtown directly South of CBD.
  const highrise = byId.get('zone:loc:highrise');
  let eastX = coreW > 0 ? round3(coreW + AVENUE_GAP) : 0;
  let topBandMaxD = coreD;
  if (highrise !== undefined) {
    const p = make(highrise, eastX, 0);
    placed.push(p);
    eastX = round3(p.x + p.width + AVENUE_GAP);
    topBandMaxD = Math.max(topBandMaxD, p.depth);
  }

  const midrise = byId.get('zone:loc:midrise');
  let southZ = topBandMaxD > 0 ? round3(topBandMaxD + AVENUE_GAP) : 0;
  let midRowMaxD = 0;
  let midRowX = 0;
  if (midrise !== undefined) {
    const p = make(midrise, 0, southZ);
    placed.push(p);
    midRowX = round3(p.width + AVENUE_GAP);
    midRowMaxD = Math.max(midRowMaxD, p.depth);
  }

  const compact = byId.get('zone:loc:compact');
  if (compact !== undefined) {
    const p = make(compact, midRowX, southZ);
    placed.push(p);
    midRowMaxD = Math.max(midRowMaxD, p.depth);
  }

  // East Parkway for Civic Docs & Vaults; West/South perimeter for Unmeasured Unknown Lot.
  const parkwayX = Math.max(eastX, midRowX + (compact ? districtFootprintFor(compact.members.length, false).width + AVENUE_GAP : 0));
  let parkwayZ = 0;
  for (const id of ['zone:loc:docs', 'zone:loc:vaults']) {
    const spec = byId.get(id);
    if (spec !== undefined) {
      const p = make(spec, parkwayX, parkwayZ);
      placed.push(p);
      parkwayZ = round3(p.z + p.depth + AVENUE_GAP);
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

export function captureLayoutBaseline(
  projection: CityProjection,
  meta?: { readonly adoptionRef?: string },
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
  const districts: LayoutBaselineEntry[] = [...projection.districts]
    .sort((a, b) => cmp(a.id, b.id))
    .map((d) => {
      const members = (buildingsByDistrict.get(d.id) ?? []).sort(
        (a, b) => a.z - b.z || a.x - b.x || cmp(a.fileId, b.fileId),
      );
      return {
        districtId: d.id,
        x: d.x,
        z: d.z,
        reservedWidth: d.width,
        reservedDepth: d.depth,
        cols: d.cols,
        parcelOrder: members.map((m) => m.fileId),
      };
    });
  const retiredDistrictIds = projection.districts
    .filter((d) => d.retired === true)
    .map((d) => d.id)
    .sort(cmp);
  const frontierNextZ = round3(projection.districts.reduce((m, d) => Math.max(m, d.z + d.depth), 0) + AVENUE_GAP * 1.4);
  const baselineDigest = sha256Hex(JSON.stringify({ layoutVersion: projection.layoutVersion, districts }));
  const declarationsDigest = sha256Hex(
    JSON.stringify(
      projection.districts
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

  return {
    fromViewId: from.viewId,
    toViewId: to.viewId,
    transitions,
    movedCount,
    pinnedSummary,
  };
}

export function projectCity(snapshot: OrrerySnapshot, options: ProjectionOptions): CityProjection {
  const viewId: ViewId = options.viewId;
  const lensId: HomeLensId | null = viewId === 'home-capability' ? (options.lensId ?? 'architecture') : null;
  const includeDocs = options.includeDocs ?? true;
  const includeTests = options.includeTests ?? false;
  const includeVaults = options.includeVaults ?? true;
  const layoutVersion = options.layoutVersion ?? 'orrery-grid-v2';
  const suppressedDeclaredDependencyRegions = [...new Set(options.suppressDeclaredDependencyRegions ?? [])].sort(cmp);

  const channelSpec = resolveViewChannels(viewId, lensId ?? 'architecture');
  const heightEntry = requireRegisteredChannel(channelSpec.heightChannelId);
  const colorEntry = requireRegisteredChannel(channelSpec.colorChannelId);
  const proximityEntry = requireRegisteredChannel(channelSpec.proximityChannelId);
  const legend = generateLegend(viewId, lensId, includeDocs || includeVaults, {
    suppressDeclaredDependencyRegions: suppressedDeclaredDependencyRegions,
  });

  const structuralFiles = selectStructuralFiles(snapshot, includeDocs, includeTests, includeVaults);
  // RFC9-13: compute import degrees before personal filters so active personal filters never alter visible truth encodings.
  const { outCount, inCount, adjacency } = buildImportDegreeMaps(structuralFiles);
  const { files, hiddenItems } = applyPersonalFilters(structuralFiles, options.activeFilters);

  let distinctMembersByCap: ReadonlyMap<string, ReadonlySet<string>> = new Map();
  let sharedContributionByCap: ReadonlyMap<string, number> = new Map();
  let districtSpecs: readonly DistrictSpec[];
  if (viewId === 'home-capability') {
    const home = buildHomeDistricts(snapshot.capabilities, files);
    districtSpecs = home.specs;
    distinctMembersByCap = home.distinctMembersByCap;
    sharedContributionByCap = home.sharedContributionByCap;
  } else if (viewId === 'lines-of-code') {
    districtSpecs = buildLocDistricts(files);
  } else if (viewId === 'code-maturity') {
    districtSpecs = buildMaturityDistricts(files, snapshot.selfObservation);
  } else if (viewId === 'directory-anatomy') {
    districtSpecs = buildDirectoryAnatomyDistricts(files);
  } else if (viewId === 'component-architecture') {
    districtSpecs = buildComponentArchitectureDistricts(snapshot.capabilities, files);
  } else {
    districtSpecs = buildImportClusterDistricts(files, adjacency);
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
        let cellIdx = lockedSlotByFileId !== null ? fallbackCursor : index;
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

      const degree = (outCount.get(member.file.path) ?? 0) + (inCount.get(member.file.path) ?? 0);

      const heightResult =
        channelSpec.heightChannelId === 'height:loc'
          ? scaleLocHeight(member.file)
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
      } else if (channelSpec.colorChannelId === 'color:loc-heatmap') {
        colorResult = locHeatmapColor(member.file);
      } else if (channelSpec.colorChannelId === 'color:maturity-heatmap') {
        colorResult = maturityHeatmapColor(member.file, snapshot.selfObservation);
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
        ...(member.resolutionRoute !== undefined ? { resolutionRoute: member.resolutionRoute } : {}),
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
                : channelSpec.heightChannelId === 'height:maturity-depth'
                  ? `${member.file.commitCount ?? 0} commits, linkage=${testLinkage} -> ${heightResult.height}u`
                  : `${degree} static import edges -> ${heightResult.height}u`,
          colorChannelId: colorEntry.id,
          colorReason: `${colorEntry.title}: ${colorResult.band}`,
          proximityChannelId: proximityEntry.id,
          proximityReason: member.file.matchedClassifierRuleId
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

    const capSharedCount =
      pd.spec.capabilityId !== null && pd.spec.annexOf === null
        ? (sharedContributionByCap.get(pd.spec.capabilityId) ?? 0)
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

    for (const cap of [...snapshot.capabilities].sort((a, b) => cmp(a.id, b.id))) {
      for (const depId of [...new Set(cap.dependsOn ?? [])].sort(cmp)) {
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
    const capDistrictIds = new Set(districts.filter((d) => d.capabilityId !== null).map((d) => d.id));
    for (const b of buildings) {
      if (b.capabilityIds.length > 1) {
        for (const capId of b.capabilityIds) {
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

  // Optional RFC9-22 repository membership & RFC9-23 trust-authority overlays (never split capabilities).
  let overlays: ProjectionOverlays | undefined;
  if (options.overlays?.repositoryMembership || options.overlays?.authorityBoundaries) {
    overlays = {
      ...(options.overlays.repositoryMembership
        ? { repositoryMembership: buildRepositoryOverlay(snapshot, buildings) }
        : {}),
      ...(options.overlays.authorityBoundaries ? { authorityBoundaries: buildAuthorityOverlay(snapshot) } : {}),
    };
  }

  // Co-equal tabular rows (RFC9-46) & exact aggregates.
  const unknownByPrimaryReason: Record<string, number> = {};
  for (const b of buildings) {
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
    totalBuildings: buildings.length,
    observedBuildings: buildings.filter((b) => b.epistemicLabel === 'observed').length,
    unknownBuildings: buildings.filter((b) => b.epistemicLabel === 'unknown').length,
    docBuildings: buildings.filter((b) => isCivicKind(b.resourceKind)).length,
    vaultBuildings: buildings.filter((b) => b.resourceKind === 'vault').length,
    vaultCollapsedFiles: buildings.reduce((sum, b) => sum + (b.vaultMemberCount ?? 0), 0),
    unmappedBuildings: buildings.filter((b) => b.placementKind === 'unmapped-path-derived').length,
    sharedBuildings: buildings.filter(
      (b) => b.placementKind === 'shared-infrastructure' || b.placementKind === 'placement-undeclared',
    ).length,
    contradictedBuildings: buildings.filter((b) => b.placementKind === 'unknown-placed-contradiction').length,
    vacantCapabilities,
    unknownByPrimaryReason,
    declaredDependencyBacklog: {
      honored: depHonored,
      refreshClearable: depRefreshClearable,
      structurallyUnhonorable: depStructurallyUnhonorable,
      unknown: depUnknown,
    },
  };

  const tableRows: CityTableRow[] = buildings.map((b) => ({
    buildingId: b.id,
    path: b.path,
    districtLabel: b.districtLabel,
    resourceKind: b.resourceKind,
    placementKind: b.placementKind,
    epistemicLabel: b.epistemicLabel,
    unknownReason: b.unknownReason,
    freshness: b.freshness,
    lineCount: b.lineCount,
    commitCount: b.commitCount,
    hasPairedTest: b.hasPairedTest,
    testLinkage: b.testLinkage,
    vaultMemberCount: b.vaultMemberCount,
    heightMetric: b.explanation.heightReason,
    colorBand: b.colorBand,
  }));

  const secretDisclosure = snapshot.secretExclusions.suppressedBelowThreshold
    ? {
        present: true,
        label: `Sealed secret-excluded zone(s) present (count suppressed below threshold ${snapshot.secretExclusions.minimumAggregationThreshold}; SEC-5 / RFC9-29).`,
      }
    : snapshot.secretExclusions.sealedZoneCount > 0
      ? {
          present: true,
          label: `${snapshot.secretExclusions.sealedZoneCount} sealed secret-excluded artifact(s) withheld (SEC-5 / RFC9-29).`,
        }
      : { present: false, label: 'No secret-excluded artifacts reported in this snapshot.' };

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
    buildings,
    edges,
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
